from datetime import date
import logging
import time
import threading
from urllib.parse import quote
from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app.analytics import log_action
from app.auth import verify_firebase_token
from app import content_store, curriculum, library
from app import config
from app.file_storage import StorageError, StorageQuotaError, get_storage
from app.gen_cache import cached
from app.config import ALLOWED_ORIGINS
from app.curriculum import ingest_curriculum_text
from app.export import worksheet_to_docx, worksheet_to_pdf
from app.file_extraction import extract_docx_text, extract_xlsx_text
from app.gemini_client import GeminiUnavailableError, synthesize_speech, transcribe
from app.generators.daily_nugget import get_daily_nugget
from app.generators.hyperlocal import generate_hyperlocal_content
from app.generators.knowledge_base import generate_knowledge_base_answer
from app.generators.lesson_plan import generate_lesson_plan
from app.generators.project_ideas import generate_project_ideas
from app.generators.textbook import describe_material_text, read_material_file, read_textbook_file, read_textbook_text
from app.generators.visual_aid import generate_visual_aid
from app.generators.worksheet import generate_worksheets
from app.review import apply_edit, translate_text
from app.roster import (
    ConflictError,
    NotFoundError,
    add_quiz,
    add_student,
    class_summary,
    delete_attempt,
    delete_quiz,
    delete_student,
    list_attempts_for_student,
    list_quizzes,
    list_students,
    record_attempt,
    update_attempt,
    update_quiz,
    update_student,
)
from app.router import classify_intent
from app.schemas import (
    AnswerSheetResult,
    ParentMessageRequest,
    ParentMessageResult,
    ReadingCheckResult,
    ReadingPassage,
    ReadingPassageRequest,
    Attempt,
    AttemptCreateRequest,
    AttemptUpdateRequest,
    ClassSummary,
    ContentCreateRequest,
    ContentEntry,
    ContentSummary,
    ContentUpdateRequest,
    CurriculumIngestRequest,
    CurriculumIngestResult,
    CurriculumSource,
    DailyNuggetResult,
    EditRequest,
    GradeWorksheet,
    HyperlocalContentRequest,
    HyperlocalContentResult,
    IntentResult,
    KnowledgeBaseRequest,
    KnowledgeBaseResult,
    Language,
    LessonPlanRequest,
    LessonPlanResult,
    ProjectIdeasResult,
    Quiz,
    QuizCreateRequest,
    QuizUpdateRequest,
    ReviewTextResult,
    SimplifyRequest,
    Student,
    StudentCreateRequest,
    StudentUpdateRequest,
    TermPlanRequest,
    TermPlanResult,
    TextbookPageResult,
    TranslateRequest,
    VisualAidRequest,
    VisualAidResult,
    WorksheetRequest,
    WorksheetResult,
)
from app.answer_sheet import mark_answer_sheet
from app.parent_message import write_parent_message
from app.reading_check import check_reading, delete_reading_checks_for, generate_passage, list_reading_checks
from app.simplify import force_simplify
from app.term_plan import build_term_plan
from app.school_calendar import SATURDAY_RULES, public_holidays, saturday_holidays

_MAX_UPLOAD_BYTES = 10 * 1024 * 1024

app = FastAPI(title="Sahayak API")
_log = logging.getLogger("sahayak")


# Registered before CORS so it sits inside it: an unexpected failure still answers with JSON and
# CORS headers. Without this the browser sees a bare 500 with no CORS headers and reports the
# server as "not reachable", which sends teachers looking for the wrong problem.
@app.middleware("http")
async def _readable_errors(request, call_next):
    try:
        return await call_next(request)
    except Exception:
        _log.exception("Unhandled error on %s %s", request.method, request.url.path)
        return JSONResponse(
            status_code=500,
            content={"detail": "Something went wrong while Sahayak was working on this. Please try again."},
        )


app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)


_KEEP_ALIVE_SECONDS = 6 * 3600
_keep_alive = {"last": 0.0, "running": False}
_keep_alive_lock = threading.Lock()


def _touch_file_storage() -> None:
    try:
        get_storage().ping()
    except Exception:
        _log.exception("Keep-alive call to file storage failed")
    finally:
        with _keep_alive_lock:
            _keep_alive["running"] = False


# HEAD too: uptime monitors often check with HEAD, and a 405 would count as "down".
@app.api_route("/health", methods=["GET", "HEAD"])
def health():
    """Instant. Uptime monitors call this every few minutes, which keeps Render awake. A free
    Supabase project pauses after a week without activity, so when files live there this also
    touches Supabase, in the background, at most every few hours."""
    if config.FILE_STORAGE == "supabase":
        with _keep_alive_lock:
            due = not _keep_alive["running"] and time.time() - _keep_alive["last"] > _KEEP_ALIVE_SECONDS
            if due:
                _keep_alive.update(last=time.time(), running=True)
        if due:
            threading.Thread(target=_touch_file_storage, daemon=True).start()
    return {"status": "ok"}


@app.get("/me")
def me(claims: dict = Depends(verify_firebase_token)):
    return {"uid": claims["user_id"], "email": claims.get("email")}


class RouteRequest(BaseModel):
    text: str


@app.post("/route")
def route(
    body: RouteRequest,
    claims: dict = Depends(verify_firebase_token),
) -> IntentResult:
    try:
        return classify_intent(body.text)
    except GeminiUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.post("/generate/hyperlocal")
def generate_hyperlocal(
    body: HyperlocalContentRequest,
    claims: dict = Depends(verify_firebase_token),
) -> HyperlocalContentResult:
    try:
        # Always a new story: teachers asking again want a different one, not a stored copy.
        result = generate_hyperlocal_content(body.text, body.language)
    except GeminiUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    if body.is_regenerate:
        log_action(teacher_uid=claims["user_id"], action="regenerate", content_type="hyperlocal_content")
    return result


@app.post("/generate/knowledge-base")
def generate_knowledge_base(
    body: KnowledgeBaseRequest,
    claims: dict = Depends(verify_firebase_token),
) -> KnowledgeBaseResult:
    try:
        result = generate_knowledge_base_answer(body.text, body.language, teacher_uid=claims["user_id"])
    except GeminiUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    if body.is_regenerate:
        log_action(teacher_uid=claims["user_id"], action="regenerate", content_type="knowledge_base")
    return result


@app.post("/generate/visual-aid")
def generate_visual_aid_endpoint(
    body: VisualAidRequest,
    fresh: bool = Query(default=False),
    claims: dict = Depends(verify_firebase_token),
) -> VisualAidResult:
    try:
        return cached(
            "visual_aid", body.model_dump(), VisualAidResult,
            lambda: generate_visual_aid(body.text, body.language), fresh=fresh,
        )
    except GeminiUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


_DOCX_MIME_TYPES = {"application/vnd.openxmlformats-officedocument.wordprocessingml.document"}
_XLSX_MIME_TYPES = {"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}
_NATIVE_FILE_MIME_TYPES = {"image/jpeg", "image/png", "image/webp", "application/pdf"}


@app.post("/read-textbook-page")
async def read_textbook(
    file: UploadFile = File(...),
    claims: dict = Depends(verify_firebase_token),
) -> TextbookPageResult:
    content_type = file.content_type
    file_bytes = await file.read()
    if len(file_bytes) > _MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=400, detail="File too large (max 10MB).")

    try:
        if content_type in _NATIVE_FILE_MIME_TYPES:
            # The same page photographed again gives the same bytes only if it is the same file,
            # so this mostly helps when a teacher re-uploads a saved page.
            return cached(
                "textbook", {"mime": content_type}, TextbookPageResult,
                lambda: read_textbook_file(file_bytes, content_type), file_bytes=file_bytes,
            )
        if content_type in _DOCX_MIME_TYPES:
            return read_textbook_text(extract_docx_text(file_bytes))
        if content_type in _XLSX_MIME_TYPES:
            return read_textbook_text(extract_xlsx_text(file_bytes))
        raise HTTPException(
            status_code=400,
            detail="Please upload a JPG, PNG, WEBP, PDF, Word (.docx), or Excel (.xlsx) file.",
        )
    except GeminiUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


_TEXT_MIME_TYPES = {"text/plain"}
_PROJECT_IDEAS_PER_GRADE = range(1, 6)


def _parse_grades(raw: str) -> list[int]:
    try:
        grades = sorted({int(g) for g in raw.split(",") if g.strip()})
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Grades must be numbers from 1 to 8.") from exc
    if not grades or any(g < 1 or g > 8 for g in grades):
        raise HTTPException(status_code=400, detail="Choose at least one grade from 1 to 8.")
    return grades


@app.post("/generate/project-ideas")
async def generate_project_ideas_endpoint(
    # Optional at the form level so a missing value gets our plain-language message, not a 422.
    grades: str = Form("", description="Comma-separated grades, e.g. 3,5"),
    language: Language = Form(...),
    topic: str = Form(""),
    subject: str = Form(""),
    notes: str = Form(""),
    ideas_per_grade: int = Form(3),
    fresh: bool = Form(False),
    file: UploadFile | None = File(None),
    claims: dict = Depends(verify_firebase_token),
) -> ProjectIdeasResult:
    """Project ideas for a topic typed by the teacher, or read from a textbook page, PDF, document
    or photo, for each chosen grade, with their materials sorted by where they come from."""
    grade_list = _parse_grades(grades)
    topic, subject, notes = topic.strip()[:300], subject.strip()[:60], notes.strip()[:500]
    if ideas_per_grade not in _PROJECT_IDEAS_PER_GRADE:
        raise HTTPException(status_code=400, detail="Ask for 1 to 5 ideas per grade.")

    file_bytes = mime_type = source_text = None
    if file is not None and file.filename:
        data = await file.read()
        if len(data) > _MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=400, detail="File too large (max 10MB).")
        content_type = file.content_type
        if content_type in _NATIVE_FILE_MIME_TYPES:
            file_bytes, mime_type = data, content_type
        elif content_type in _DOCX_MIME_TYPES:
            source_text = extract_docx_text(data)
        elif content_type in _TEXT_MIME_TYPES:
            source_text = data.decode("utf-8", errors="replace")
        else:
            raise HTTPException(
                status_code=400,
                detail="Please upload a JPG, PNG, WEBP, PDF, Word (.docx) or text (.txt) file.",
            )
        if source_text is not None and not source_text.strip():
            raise HTTPException(status_code=400, detail="No readable text found in this file.")

    if not topic and file_bytes is None and not source_text:
        raise HTTPException(status_code=400, detail="Type a topic, or upload a textbook page, PDF, document or photo.")

    try:
        request = {"topic": topic, "subject": subject, "grades": grade_list, "language": language.value,
                   "ideas_per_grade": ideas_per_grade, "notes": notes, "source_text": source_text}
        return cached(
            "project", request, ProjectIdeasResult,
            lambda: generate_project_ideas(
                topic=topic,
                subject=subject,
                grades=grade_list,
                language=language,
                ideas_per_grade=ideas_per_grade,
                notes=notes,
                file_bytes=file_bytes,
                mime_type=mime_type,
                source_text=source_text,
            ),
            fresh=fresh, file_bytes=file_bytes,
        )
    except GeminiUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.post("/generate/worksheets")
def generate_worksheet_set(
    body: WorksheetRequest,
    fresh: bool = Query(default=False),
    claims: dict = Depends(verify_firebase_token),
) -> WorksheetResult:
    if not body.grades:
        raise HTTPException(status_code=400, detail="Please select at least one grade.")
    if not body.spec:
        raise HTTPException(status_code=400, detail="Please choose at least one question type.")
    try:
        return cached(
            "worksheet", body.model_dump(mode="json"), WorksheetResult,
            lambda: generate_worksheets(body.subject, body.topics, body.summary, body.grades, body.language, body.spec),
            fresh=fresh,
        )
    except GeminiUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.post("/export/worksheet/pdf")
def export_worksheet_pdf(
    body: GradeWorksheet,
    answers: bool = Query(default=False),
    claims: dict = Depends(verify_firebase_token),
):
    pdf_bytes = worksheet_to_pdf(body, include_answers=answers)
    suffix = "answer-key" if answers else "worksheet"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="grade-{body.grade}-{suffix}.pdf"'},
    )


@app.post("/export/worksheet/docx")
def export_worksheet_docx(
    body: GradeWorksheet,
    answers: bool = Query(default=False),
    claims: dict = Depends(verify_firebase_token),
):
    docx_bytes = worksheet_to_docx(body, include_answers=answers)
    suffix = "answer-key" if answers else "worksheet"
    return Response(
        content=docx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": f'attachment; filename="grade-{body.grade}-{suffix}.docx"'},
    )


@app.post("/curriculum/ingest")
def ingest_curriculum(
    body: CurriculumIngestRequest,
    claims: dict = Depends(verify_firebase_token),
) -> CurriculumIngestResult:
    if not body.full_text.strip():
        raise HTTPException(status_code=400, detail="No text to save.")
    source_id, chunks_stored = ingest_curriculum_text(
        body.full_text,
        subject=body.subject,
        language=body.language,
        teacher_uid=claims["user_id"],
        title=body.title,
    )
    return CurriculumIngestResult(chunks_stored=chunks_stored, source_id=source_id)


@app.get("/curriculum/sources")
def get_curriculum_sources(claims: dict = Depends(verify_firebase_token)) -> list[CurriculumSource]:
    return curriculum.list_sources(claims["user_id"])


@app.delete("/curriculum/sources/{source_id}", status_code=204)
def remove_curriculum_source(
    source_id: str,
    claims: dict = Depends(verify_firebase_token),
) -> None:
    try:
        curriculum.delete_source(source_id, claims["user_id"])
    except curriculum.NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/review/simplify")
def review_simplify(
    body: SimplifyRequest,
    claims: dict = Depends(verify_firebase_token),
) -> ReviewTextResult:
    try:
        text = force_simplify(body.text, body.language)
    except GeminiUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    log_action(teacher_uid=claims["user_id"], action="simplify", content_type=body.content_type.value)
    return ReviewTextResult(text=text)


@app.post("/review/translate")
def review_translate(
    body: TranslateRequest,
    claims: dict = Depends(verify_firebase_token),
) -> ReviewTextResult:
    try:
        text = translate_text(body.text, body.target_language)
    except GeminiUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    log_action(teacher_uid=claims["user_id"], action="translate", content_type=body.content_type.value)
    return ReviewTextResult(text=text)


@app.post("/review/edit")
def review_edit(
    body: EditRequest,
    claims: dict = Depends(verify_firebase_token),
) -> ReviewTextResult:
    if not body.instruction.strip():
        raise HTTPException(status_code=400, detail="Please describe the change you want.")
    try:
        text = apply_edit(body.text, body.instruction, body.language)
    except GeminiUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    log_action(teacher_uid=claims["user_id"], action="edit", content_type=body.content_type.value)
    return ReviewTextResult(text=text)


@app.post("/generate/lesson-plan")
def generate_lesson_plan_endpoint(
    body: LessonPlanRequest,
    fresh: bool = Query(default=False),
    claims: dict = Depends(verify_firebase_token),
) -> LessonPlanResult:
    if not any(dp.subjects for dp in body.day_plan):
        raise HTTPException(status_code=400, detail="Please add at least one subject.")
    if not any(st.grades for dp in body.day_plan for st in dp.subjects):
        raise HTTPException(status_code=400, detail="Please select at least one grade for each subject.")
    try:
        return cached(
            "lesson_plan", body.model_dump(mode="json"), LessonPlanResult,
            lambda: generate_lesson_plan(body.day_plan, body.language), fresh=fresh,
        )
    except GeminiUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.post("/students")
def create_student(
    body: StudentCreateRequest,
    claims: dict = Depends(verify_firebase_token),
) -> Student:
    return add_student(body.name, body.grade, claims["user_id"])


@app.get("/students")
def get_students(
    grade: int | None = Query(default=None),
    claims: dict = Depends(verify_firebase_token),
) -> list[Student]:
    return list_students(claims["user_id"], grade)


@app.post("/quizzes")
def create_quiz(
    body: QuizCreateRequest,
    claims: dict = Depends(verify_firebase_token),
) -> Quiz:
    return add_quiz(body.title, body.subject, body.grade, claims["user_id"])


@app.get("/quizzes")
def get_quizzes(
    grade: int | None = Query(default=None),
    claims: dict = Depends(verify_firebase_token),
) -> list[Quiz]:
    return list_quizzes(claims["user_id"], grade)


@app.post("/attempts")
def create_attempt(
    body: AttemptCreateRequest,
    claims: dict = Depends(verify_firebase_token),
) -> Attempt:
    try:
        return record_attempt(
            body.quiz_id, body.student_id, body.score, body.max_score, claims["user_id"]
        )
    except NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/students/{student_id}/attempts")
def get_student_attempts(
    student_id: str,
    claims: dict = Depends(verify_firebase_token),
) -> list[Attempt]:
    try:
        return list_attempts_for_student(student_id, claims["user_id"])
    except NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.patch("/students/{student_id}")
def edit_student(
    student_id: str,
    body: StudentUpdateRequest,
    claims: dict = Depends(verify_firebase_token),
) -> Student:
    try:
        return update_student(student_id, claims["user_id"], name=body.name, grade=body.grade)
    except NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.delete("/students/{student_id}", status_code=204)
def remove_student(
    student_id: str,
    claims: dict = Depends(verify_firebase_token),
) -> None:
    try:
        delete_reading_checks_for(student_id, claims["user_id"])
        delete_student(student_id, claims["user_id"])
    except NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.patch("/quizzes/{quiz_id}")
def edit_quiz(
    quiz_id: str,
    body: QuizUpdateRequest,
    claims: dict = Depends(verify_firebase_token),
) -> Quiz:
    try:
        return update_quiz(
            quiz_id, claims["user_id"], title=body.title, subject=body.subject, grade=body.grade
        )
    except NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@app.delete("/quizzes/{quiz_id}", status_code=204)
def remove_quiz(
    quiz_id: str,
    claims: dict = Depends(verify_firebase_token),
) -> None:
    try:
        delete_quiz(quiz_id, claims["user_id"])
    except NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.patch("/attempts/{attempt_id}")
def edit_attempt(
    attempt_id: str,
    body: AttemptUpdateRequest,
    claims: dict = Depends(verify_firebase_token),
) -> Attempt:
    try:
        return update_attempt(attempt_id, claims["user_id"], body.score, body.max_score)
    except NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.delete("/attempts/{attempt_id}", status_code=204)
def remove_attempt(
    attempt_id: str,
    claims: dict = Depends(verify_firebase_token),
) -> None:
    try:
        delete_attempt(attempt_id, claims["user_id"])
    except NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/class-summary")
def get_class_summary(claims: dict = Depends(verify_firebase_token)) -> ClassSummary:
    return class_summary(claims["user_id"])


@app.get("/content")
def get_content_list(claims: dict = Depends(verify_firebase_token)) -> list[ContentSummary]:
    return content_store.list_content(claims["user_id"])


@app.post("/content")
def create_content(
    body: ContentCreateRequest,
    claims: dict = Depends(verify_firebase_token),
) -> ContentSummary:
    try:
        return content_store.add_content(
            claims["user_id"], body.kind, body.request, body.result, created_at=body.created_at
        )
    except content_store.TooLargeError as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from exc


# Registered before /content/{content_id} so "DELETE /content" is not mistaken for an id.
@app.delete("/content", status_code=204)
def clear_content_list(claims: dict = Depends(verify_firebase_token)) -> None:
    content_store.clear_content(claims["user_id"])


@app.get("/content/{content_id}")
def get_content_entry(
    content_id: str,
    claims: dict = Depends(verify_firebase_token),
) -> ContentEntry:
    try:
        return content_store.get_content(content_id, claims["user_id"])
    except content_store.NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.put("/content/{content_id}")
def revise_content(
    content_id: str,
    body: ContentUpdateRequest,
    claims: dict = Depends(verify_firebase_token),
) -> ContentSummary:
    try:
        return content_store.update_content(content_id, claims["user_id"], body.result)
    except content_store.NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except content_store.TooLargeError as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from exc


@app.delete("/content/{content_id}", status_code=204)
def remove_content(
    content_id: str,
    claims: dict = Depends(verify_firebase_token),
) -> None:
    try:
        content_store.delete_content(content_id, claims["user_id"])
    except content_store.NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


class SpeechRequest(BaseModel):
    text: str = Field(min_length=1, max_length=3000)
    language: Language


@app.post("/speech/tts")
def speech_tts(body: SpeechRequest, claims: dict = Depends(verify_firebase_token)) -> Response:
    """Read-aloud audio for devices with no voice installed for the language (most laptops have
    no Tamil, Marathi or Hindi voice)."""
    try:
        audio, mime = synthesize_speech(body.text, body.language.value)
    except GeminiUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return Response(content=audio, media_type=mime, headers={"Cache-Control": "private, max-age=86400"})


_VOICE_MIME_TYPES = {"audio/wav", "audio/x-wav", "audio/webm", "audio/ogg", "audio/mpeg", "audio/mp4", "audio/aac"}


@app.post("/speech/transcribe")
async def speech_transcribe(
    audio: UploadFile = File(...),
    language: Language = Form(...),
    claims: dict = Depends(verify_firebase_token),
) -> dict:
    """The words of a spoken request, for browsers whose own voice input is missing or fails."""
    mime = (audio.content_type or "").split(";")[0]
    if mime not in _VOICE_MIME_TYPES:
        raise HTTPException(status_code=400, detail="That recording format is not supported.")
    data = await audio.read()
    if not data or len(data) > _MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=400, detail="Record between 1 second and 2 minutes.")
    try:
        text = transcribe(data, "audio/wav" if mime == "audio/x-wav" else mime, language.value)
    except GeminiUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return {"text": text}


# ---- Library: folders and the teacher's own materials ----------------------------------------


class FolderRequest(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    subject: str = Field(default="", max_length=60)


class MaterialRequest(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    text: str = Field(min_length=1, max_length=200_000)
    folder_id: str | None = None
    subject: str = Field(default="", max_length=60)
    language: Language = Language.ENGLISH
    use_in_answers: bool = True


class MaterialUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    text: str | None = Field(default=None, max_length=200_000)
    subject: str | None = Field(default=None, max_length=60)
    folder_id: str | None = None
    move: bool = Field(default=False, description="True when folder_id is being changed (None = out of any folder)")


class WorksheetSourceRequest(BaseModel):
    material_ids: list[str] = Field(default_factory=list, max_length=30)
    folder_id: str | None = None


def _library_errors(fn):
    try:
        return fn()
    except NotFoundError as exc:
        raise HTTPException(status_code=404, detail="That folder or material was not found.") from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


def _ground_answers(teacher_uid: str, material: dict, text: str, language: Language) -> None:
    """Also store the material for Ask Sahayak, so answers follow the teacher's own book.
    Best effort: a failure here never loses the saved material."""
    try:
        ingest_curriculum_text(
            text, subject=material.get("subject") or "General", language=language,
            teacher_uid=teacher_uid, title=material["title"],
        )
    except Exception:
        _log.exception("Could not add material %s to answers", material.get("id"))


@app.get("/library/folders")
def library_folders(claims: dict = Depends(verify_firebase_token)) -> list[dict]:
    return library.list_folders(claims["user_id"])


@app.post("/library/folders")
def library_create_folder(body: FolderRequest, claims: dict = Depends(verify_firebase_token)) -> dict:
    return _library_errors(lambda: library.create_folder(claims["user_id"], body.name, body.subject))


@app.patch("/library/folders/{folder_id}")
def library_rename_folder(folder_id: str, body: FolderRequest, claims: dict = Depends(verify_firebase_token)) -> dict:
    return _library_errors(lambda: library.rename_folder(claims["user_id"], folder_id, body.name))


@app.delete("/library/folders/{folder_id}", status_code=204)
def library_delete_folder(
    folder_id: str, delete_materials: bool = Query(default=False), claims: dict = Depends(verify_firebase_token)
) -> None:
    _library_errors(lambda: library.delete_folder(claims["user_id"], folder_id, delete_materials))


@app.get("/library/materials")
def library_materials(
    folder_id: str | None = None, unfiled: bool = False, claims: dict = Depends(verify_firebase_token)
) -> list[dict]:
    return library.list_materials(claims["user_id"], folder_id=folder_id, unfiled=unfiled)


@app.get("/library/materials/{material_id}")
def library_material(material_id: str, claims: dict = Depends(verify_firebase_token)) -> dict:
    return _library_errors(lambda: library.get_material(claims["user_id"], material_id))


@app.post("/library/materials")
def library_create_material(body: MaterialRequest, claims: dict = Depends(verify_firebase_token)) -> dict:
    uid = claims["user_id"]
    summary, topics, subject = "", [], body.subject
    try:
        reading = describe_material_text(body.text)
        summary, topics, subject = reading.summary, reading.topics, body.subject or reading.subject
    except Exception:  # the description is a convenience; never lose the teacher's text over it
        _log.exception("Could not describe a typed material")
    material = _library_errors(
        lambda: library.create_material(
            uid, title=body.title, text=body.text, folder_id=body.folder_id,
            subject=subject, language=body.language.value, source="text",
            topics=topics, summary=summary,
        )
    )
    if body.use_in_answers:
        _ground_answers(uid, material, body.text, body.language)
    return material


_MAX_MATERIAL_BYTES = 50 * 1024 * 1024
_MATERIAL_TYPES = {"image/jpeg", "image/png", "image/webp", "application/pdf"} | _DOCX_MIME_TYPES | _XLSX_MIME_TYPES | {"text/plain"}


@app.post("/library/materials/upload")
async def library_upload_material(
    file: UploadFile = File(...),
    title: str = Form(default=""),
    folder_id: str = Form(default=""),
    language: Language = Form(default=Language.ENGLISH),
    use_in_answers: bool = Form(default=True),
    claims: dict = Depends(verify_firebase_token),
) -> dict:
    """A photo, PDF, Word, Excel or text file (up to 50 MB) becomes a material. Gemini writes a
    short description of what it contains; the original file is kept so the teacher can open it."""
    uid = claims["user_id"]
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="That file is empty.")
    if len(data) > _MAX_MATERIAL_BYTES:
        raise HTTPException(status_code=400, detail="File too large (max 50MB).")
    mime = file.content_type or ""
    if (file.filename or "").lower().endswith(".txt"):
        mime = "text/plain"
    if mime not in _MATERIAL_TYPES:
        raise HTTPException(status_code=400, detail="Use a photo (JPG, PNG, WEBP), PDF, Word (.docx), Excel (.xlsx) or text file.")
    source = {"application/pdf": "pdf", "text/plain": "text"}.get(mime, "scan" if mime.startswith("image/") else "word" if mime in _DOCX_MIME_TYPES else "excel")

    def read():
        if mime in _NATIVE_FILE_MIME_TYPES:
            return read_material_file(data, mime)
        if mime in _DOCX_MIME_TYPES:
            text = extract_docx_text(data)
        elif mime in _XLSX_MIME_TYPES:
            text = extract_xlsx_text(data)
        else:
            text = data.decode("utf-8", errors="replace")
        return describe_material_text(text)

    try:
        reading = await run_in_threadpool(read)
    except GeminiUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    name = title.strip() or (file.filename or "Material").rsplit(".", 1)[0]
    material = _library_errors(
        lambda: library.create_material(
            uid, title=name, text=reading.full_text or reading.summary, folder_id=folder_id or None,
            subject=reading.subject, language=language.value, source=source,
            topics=reading.topics, summary=reading.summary,
        )
    )
    try:
        await run_in_threadpool(library.save_file, uid, material["id"], data, name=file.filename or name, mime=mime)
    except StorageError:
        # The text and description are safe; only the original copy is missing.
        _log.exception("Could not store the uploaded file for material %s", material["id"])
        return {**material, "file_warning": "Saved the text and description, but the original file could not be stored. Upload it again to keep a copy."}
    if use_in_answers and reading.full_text.strip():
        _ground_answers(uid, material, reading.full_text, language)
    return {**material, "file_name": file.filename or name, "file_type": mime, "file_size": len(data)}


@app.get("/library/materials/{material_id}/file")
def library_material_file(material_id: str, claims: dict = Depends(verify_firebase_token)) -> Response:
    try:
        data, mime, name = _library_errors(lambda: library.material_file(claims["user_id"], material_id))
    except StorageQuotaError as exc:
        raise HTTPException(
            status_code=503,
            detail="Today's free allowance for opening original files is used up. It resets tomorrow; the description and text are still here.",
        ) from exc
    except StorageError as exc:
        raise HTTPException(status_code=503, detail="The file store is not responding. Please try again in a minute.") from exc
    return Response(
        data, media_type=mime,
        headers={
            "Cache-Control": "private, max-age=3600",
            "Content-Disposition": f"inline; filename*=UTF-8''{quote(name)}",
        },
    )


@app.patch("/library/materials/{material_id}")
def library_update_material(material_id: str, body: MaterialUpdate, claims: dict = Depends(verify_firebase_token)) -> dict:
    return _library_errors(
        lambda: library.update_material(
            claims["user_id"], material_id, title=body.title, text=body.text, subject=body.subject,
            folder_id=body.folder_id if body.move else ...,
        )
    )


@app.delete("/library/materials/{material_id}", status_code=204)
def library_delete_material(material_id: str, claims: dict = Depends(verify_firebase_token)) -> None:
    _library_errors(lambda: library.delete_material(claims["user_id"], material_id))


@app.post("/library/worksheet-source")
def library_worksheet_source(body: WorksheetSourceRequest, claims: dict = Depends(verify_firebase_token)) -> dict:
    """What the worksheet page needs to build a worksheet from chosen materials or a folder."""
    return _library_errors(lambda: library.worksheet_source(claims["user_id"], body.material_ids, body.folder_id))


@app.get("/daily-nugget")
def daily_nugget_endpoint(
    grade: int = Query(...),
    language: Language = Query(...),
    claims: dict = Depends(verify_firebase_token),
) -> DailyNuggetResult:
    try:
        return get_daily_nugget(grade, language)
    except GeminiUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.get("/calendar/holidays")
def calendar_holidays(
    start: date,
    end: date,
    saturdays: str = Query(default="none"),
    claims: dict = Depends(verify_firebase_token),
) -> dict:
    """Central Government holidays (gazetted and restricted) and Saturday holidays for a term,
    so the term planner can fill them in. Years with no published list are named, never guessed."""
    if end < start or (end - start).days > 400:
        raise HTTPException(status_code=400, detail="Choose a term of up to one school year.")
    if saturdays not in SATURDAY_RULES:
        raise HTTPException(status_code=400, detail="Unknown Saturday rule.")
    found = public_holidays(start, end)
    found["holidays"] += saturday_holidays(start, end, saturdays)
    found["holidays"].sort(key=lambda h: h["date"])
    return found


@app.post("/term-plan")
def term_plan_endpoint(
    body: TermPlanRequest,
    claims: dict = Depends(verify_firebase_token),
) -> TermPlanResult:
    """Chapters spread over the term's school days, around holidays, exams and revision."""
    return build_term_plan(body)


@app.post("/parent-message")
def parent_message_endpoint(
    body: ParentMessageRequest,
    claims: dict = Depends(verify_firebase_token),
) -> ParentMessageResult:
    """A short progress note for a student's parents, from the marks recorded for them."""
    try:
        return write_parent_message(
            body.student_id, claims["user_id"], body.language, body.teacher_note, body.teacher_name
        )
    except NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except GeminiUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


_MAX_SHEET_PAGES = 12
_MAX_SHEET_BYTES = 40 * 1024 * 1024  # photos are shrunk on the phone first; this is a safety cap
_SHEET_MIME_TYPES = {"image/jpeg", "image/png", "image/webp", "application/pdf"}


@app.post("/answer-sheet/mark")
async def mark_answer_sheet_endpoint(
    worksheet: str = Form(..., description="The GradeWorksheet (with answers) as JSON"),
    files: list[UploadFile] = File(...),
    claims: dict = Depends(verify_firebase_token),
) -> AnswerSheetResult:
    """Suggested marks for a photographed answer sheet; the teacher reviews them before saving."""
    try:
        sheet = GradeWorksheet.model_validate_json(worksheet)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="That worksheet could not be read. Open it again from the Library.") from exc
    if not files or len(files) > _MAX_SHEET_PAGES:
        raise HTTPException(status_code=400, detail=f"Add 1 to {_MAX_SHEET_PAGES} photos of the answer sheet.")
    pages = []
    total = 0
    for f in files:
        if f.content_type not in _SHEET_MIME_TYPES:
            raise HTTPException(status_code=400, detail="Use JPG, PNG or WEBP photos, or a PDF.")
        data = await f.read()
        total += len(data)
        pages.append((data, f.content_type))
    if total > _MAX_SHEET_BYTES:
        raise HTTPException(status_code=400, detail="The photos are too large together (max 40MB).")
    try:
        result = mark_answer_sheet(sheet, pages)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except GeminiUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    log_action(teacher_uid=claims["user_id"], action="mark_answer_sheet", content_type="worksheet")
    return result


@app.post("/reading/passage")
def reading_passage_endpoint(
    body: ReadingPassageRequest,
    claims: dict = Depends(verify_firebase_token),
) -> ReadingPassage:
    try:
        return generate_passage(body.grade, body.language, body.topic)
    except GeminiUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


_AUDIO_MIME_TYPES = {"audio/wav", "audio/x-wav", "audio/wave", "audio/mpeg", "audio/mp3", "audio/ogg", "audio/flac", "audio/aac"}
_MAX_READING_SECONDS = 300


@app.post("/reading/check")
async def reading_check_endpoint(
    audio: UploadFile = File(...),
    passage: str = Form(...),
    passage_title: str = Form(""),
    language: Language = Form(...),
    duration_seconds: float = Form(...),
    student_id: str = Form(""),
    claims: dict = Depends(verify_firebase_token),
) -> ReadingCheckResult:
    """Accuracy and speed of a child reading the passage aloud; saved to the student if given."""
    mime = (audio.content_type or "").split(";")[0].strip()
    if mime not in _AUDIO_MIME_TYPES:
        raise HTTPException(status_code=400, detail="Unsupported recording format. Record again in Sahayak.")
    if not passage.strip():
        raise HTTPException(status_code=400, detail="Choose or write a passage first.")
    if not 1 <= duration_seconds <= _MAX_READING_SECONDS:
        raise HTTPException(status_code=400, detail="Recordings must be between 1 second and 5 minutes.")
    data = await audio.read()
    if len(data) > _MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=400, detail="The recording is too large (max 10MB).")
    if mime in {"audio/x-wav", "audio/wave"}:
        mime = "audio/wav"
    try:
        return check_reading(
            audio=data,
            mime_type=mime,
            passage=passage[:5000],
            passage_title=passage_title.strip()[:120],
            language=language,
            duration_seconds=duration_seconds,
            teacher_uid=claims["user_id"],
            student_id=student_id.strip() or None,
        )
    except NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except GeminiUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.get("/students/{student_id}/reading-checks")
def get_reading_checks(
    student_id: str,
    claims: dict = Depends(verify_firebase_token),
) -> list[ReadingCheckResult]:
    try:
        return list_reading_checks(student_id, claims["user_id"])
    except NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
