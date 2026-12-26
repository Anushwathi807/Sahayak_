"""Marks a student's answer sheet from a photo, against a worksheet's answer key.

Gemini reads the handwriting and suggests marks; our code keeps every mark inside the question's
limit, makes one-answer questions all-or-nothing, and flags anything the teacher should look at.
The teacher always reviews before the mark is saved.
"""

from app.gemini_client import generate_structured, image_part
from app.schemas import AnswerSheetDraft, AnswerSheetResult, GradeWorksheet, QuestionMark, QuestionType

_SYSTEM_INSTRUCTION = """You are Sahayak, helping a teacher in a rural Indian school mark a
student's handwritten answer sheet. You get the answer key and photos of the sheet.

Rules:
- Find the student's answer to every question in the key, by its number. Copy what the student
  wrote exactly as written, in the script they used. If a question was left blank, give "".
- Compare the meaning with the correct answer, not the exact words. Accept small spelling
  mistakes, other scripts or transliteration, and equivalent answers (e.g. "4" and "four").
- Multiple choice, true/false and fill in the blank are right or wrong: full marks or 0.
- Short and long answers may get part marks for the key points present.
- If you cannot read an answer with confidence, set legible to false and give your best guess.
- Feedback is one short line in English for the teacher."""

# One right answer: the mark is all or nothing.
_OBJECTIVE = {QuestionType.MCQ, QuestionType.TRUE_FALSE, QuestionType.FILL_BLANK}
# Worth a second look by the teacher even when legible.
_SUBJECTIVE = {QuestionType.SHORT_ANSWER, QuestionType.LONG_ANSWER, QuestionType.DIAGRAM_BASED}


def _answer_key(worksheet: GradeWorksheet) -> str:
    lines = [f"Worksheet: {worksheet.title} (Grade {worksheet.grade}, {worksheet.language.value})"]
    for i, q in enumerate(worksheet.questions, start=1):
        line = f"{i}. [{q.type.value}, {q.marks} marks] {q.question}"
        if q.options:
            line += " Options: " + " | ".join(q.options)
        line += f"\n   Correct answer: {q.answer}"
        lines.append(line)
    return "\n".join(lines)


def mark_answer_sheet(worksheet: GradeWorksheet, pages: list[tuple[bytes, str]]) -> AnswerSheetResult:
    if not worksheet.questions:
        raise ValueError("This worksheet has no questions to mark.")
    contents = [_answer_key(worksheet), *[image_part(data, mime) for data, mime in pages]]
    draft = generate_structured(contents=contents, system_instruction=_SYSTEM_INSTRUCTION, schema=AnswerSheetDraft)
    found = {a.number: a for a in draft.answers}

    questions = []
    for i, q in enumerate(worksheet.questions, start=1):
        answer = found.get(i)
        if answer is None:
            questions.append(
                QuestionMark(
                    number=i, question=q.question, type=q.type, max_marks=q.marks, correct_answer=q.answer,
                    student_answer="", marks_awarded=0, feedback="Not found on the sheet.", needs_review=True,
                )
            )
            continue
        marks = min(max(answer.marks_awarded, 0.0), float(q.marks))
        if q.type in _OBJECTIVE:
            marks = float(q.marks) if marks >= q.marks / 2 else 0.0
        else:
            marks = round(marks * 2) / 2  # half marks at most
        questions.append(
            QuestionMark(
                number=i,
                question=q.question,
                type=q.type,
                max_marks=q.marks,
                correct_answer=q.answer,
                student_answer=answer.student_answer.strip(),
                marks_awarded=marks,
                feedback=answer.feedback.strip(),
                needs_review=not answer.legible or q.type in _SUBJECTIVE,
            )
        )

    return AnswerSheetResult(
        questions=questions,
        total=sum(q.marks_awarded for q in questions),
        max_total=sum(q.max_marks for q in questions),
        needs_review=sum(q.needs_review for q in questions),
    )
