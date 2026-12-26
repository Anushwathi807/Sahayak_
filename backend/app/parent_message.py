"""A short progress note for a student's parents, written from the marks the teacher recorded."""

from app.firestore_client import db
from app.gemini_client import generate_structured
from app.roster import NotFoundError, _get_owned_doc
from app.schemas import Language, ParentMessageDraft, ParentMessageResult

_SYSTEM_INSTRUCTION = """You are Sahayak, helping a teacher in a rural Indian school write a short
progress message to a student's parents. It will be sent on WhatsApp or printed as a slip, and may
be read aloud to parents who cannot read.

Rules:
- Write ONLY in the requested language, in simple, warm, respectful words a parent understands.
- 60 to 110 words. No headings, no bullet points, no emojis.
- Start with a greeting, then: one real strength, one thing to work on, and one simple thing the
  family can do at home that costs nothing and works even if the parents cannot read (for example:
  ask the child to tell them what they learnt today, count things at home together).
- Use ONLY the marks and notes given. Never invent marks, subjects or events. If no marks are
  given, write about the child's participation in general terms and invite the parents to meet.
- Say marks as "7 out of 10", not as percentages or grades.
- End with the teacher's name if given."""


def _marks_lines(student_id: str, teacher_uid: str) -> list[str]:
    attempts = (
        db.collection("attempts").where("student_id", "==", student_id).where("teacher_uid", "==", teacher_uid).get()
    )
    lines = []
    for attempt in attempts:
        quiz = db.collection("quizzes").document(attempt.get("quiz_id")).get()
        if not quiz.exists:
            continue
        score, max_score = attempt.get("score"), attempt.get("max_score")
        lines.append(f"- {quiz.get('subject')}: {quiz.get('title')}: {score:g} out of {max_score:g}")
    return lines


def _reading_line(student_id: str, teacher_uid: str) -> str | None:
    checks = (
        db.collection("reading_checks").where("student_id", "==", student_id).where("teacher_uid", "==", teacher_uid).get()
    )
    if not checks:
        return None
    latest = max(checks, key=lambda c: c.get("created_at"))
    return (
        f"- Reading check: read {latest.get('accuracy'):.0f}% of the words correctly, "
        f"{latest.get('words_correct_per_minute'):.0f} correct words per minute"
    )


def write_parent_message(
    student_id: str, teacher_uid: str, language: Language, teacher_note: str = "", teacher_name: str = ""
) -> ParentMessageResult:
    student = _get_owned_doc("students", student_id, teacher_uid)
    name, grade = student.get("name"), student.get("grade")
    marks = _marks_lines(student_id, teacher_uid)
    reading = _reading_line(student_id, teacher_uid)

    prompt = [f"Student: {name}, Grade {grade}", f"Write in: {language.value}"]
    prompt.append("Recorded marks:\n" + ("\n".join(marks) if marks else "(none recorded yet)"))
    if reading:
        prompt.append(reading)
    if teacher_note:
        prompt.append(f"Teacher's note: {teacher_note}")
    if teacher_name:
        prompt.append(f"Teacher's name: {teacher_name}")

    draft = generate_structured(
        contents="\n".join(prompt), system_instruction=_SYSTEM_INSTRUCTION, schema=ParentMessageDraft
    )
    return ParentMessageResult(
        student_name=name, grade=grade, language=language, message=draft.message.strip(), marks_used=len(marks)
    )


__all__ = ["NotFoundError", "write_parent_message"]
