from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel

from app.analytics import log_action
from app.auth import verify_firebase_token
from app import content_store, curriculum
from app.gen_cache import cached
from app.config import ALLOWED_ORIGINS
from app.curriculum import ingest_curriculum_text
from app.export import worksheet_to_docx, worksheet_to_pdf
from app.file_extraction import extract_docx_text, extract_xlsx_text
from app.gemini_client import GeminiUnavailableError
from app.generators.daily_nugget import get_daily_nugget
from app.generators.hyperlocal import generate_hyperlocal_content
from app.generators.knowledge_base import generate_knowledge_base_answer
from app.generators.lesson_plan import generate_lesson_plan
from app.generators.project_ideas import generate_project_ideas
from app.generators.textbook import read_textbook_file, read_textbook_text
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

_MAX_UPLOAD_BYTES = 10 * 1024 * 1024

app = FastAPI(title="Sahayak API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health():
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
        result = cached(
            "hyperlocal", body.model_dump(exclude={"is_regenerate"}), HyperlocalContentResult,
            lambda: generate_hyperlocal_content(body.text, body.language), fresh=body.is_regenerate,
        )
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
        # Answers draw on this teacher's own curriculum, so they are kept per teacher.
        result = cached(
            "knowledge_base", body.model_dump(exclude={"is_regenerate"}), KnowledgeBaseResult,
            lambda: generate_knowledge_base_answer(body.text, body.language, teacher_uid=claims["user_id"]),
            fresh=body.is_regenerate, owner=claims["user_id"],
        )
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


_MAX_SHEET_PAGES = 4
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
    if total > _MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=400, detail="The photos are too large together (max 10MB).")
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
