"""Marks a student's answer sheet from photos, against a worksheet's answer key.

Gemini reads the handwriting and suggests marks; our code keeps every mark inside the question's
limit, makes one-answer questions all-or-nothing, double-checks objective answers itself, and
flags anything the teacher should look at. The teacher always reviews before the mark is saved.

Long papers (up to 120 questions over several pages) are marked in batches of questions, side by
side: one reply covering 80 answers is slow and the model starts skipping or merging questions,
while batches of 20 stay accurate.
"""

import re
import unicodedata
from concurrent.futures import ThreadPoolExecutor

from app.config import MARKING_MODEL
from app.gemini_client import generate_structured, image_part
from app.schemas import AnswerSheetDraft, AnswerSheetResult, GradeWorksheet, QuestionMark, QuestionType

_SYSTEM_INSTRUCTION = """You are Sahayak, helping a teacher in a rural Indian school mark a
student's handwritten answer sheet. You get the full answer key, the question numbers to mark
now, and photos of every page of the sheet.

Rules:
- Mark ONLY the question numbers you are asked for, and give exactly one entry for each.
- Find each answer by its question number; the sheet may span several pages, in any order.
  Answers may be numbered 1, 1., Q1, (1), १, ௧ and so on.
- Copy what the student wrote exactly as written, in the script they used. If the question was
  left blank or you cannot find it, give "" and 0 marks.
- For multiple choice, copy the letter or option the student chose (e.g. "b" or the option text).
- Compare the meaning with the correct answer, not the exact words. Accept small spelling
  mistakes, other scripts or transliteration, and equivalent answers (e.g. "4" and "four").
- Multiple choice, true/false and fill in the blank are right or wrong: full marks or 0.
- Short and long answers may get part marks for the key points present; say which point is missing.
- If you cannot read an answer with confidence, set legible to false and give your best guess.
- Feedback is one short line in English for the teacher."""

# One right answer: the mark is all or nothing.
_OBJECTIVE = {QuestionType.MCQ, QuestionType.TRUE_FALSE, QuestionType.FILL_BLANK}
# Worth a second look by the teacher even when legible.
_SUBJECTIVE = {QuestionType.SHORT_ANSWER, QuestionType.LONG_ANSWER, QuestionType.DIAGRAM_BASED}

_BATCH = 20

_TRUE_WORDS = {"true", "t", "yes", "correct", "right", "सही", "सत्य", "हाँ", "हां", "बरोबर", "खरे", "सत्य", "சரி", "உண்மை", "ஆம்"}
_FALSE_WORDS = {"false", "f", "no", "wrong", "incorrect", "गलत", "ग़लत", "असत्य", "नहीं", "चूक", "खोटे", "தவறு", "பொய்", "இல்லை"}
_OPTION_LETTERS = {"a": 0, "b": 1, "c": 2, "d": 3, "अ": 0, "ब": 1, "क": 2, "ड": 3, "1": 0, "2": 1, "3": 2, "4": 3}


def _norm(text: str) -> str:
    text = unicodedata.normalize("NFC", text or "").casefold().strip()
    text = re.sub(r"^[\(\[]?([a-d1-4अबकड])[\)\].:-]\s*", r"\1 ", text)  # "(b) ..." -> "b ..."
    return re.sub(r"[\s\.,;:!?'\"।()\[\]-]+", " ", text).strip()


def _objective_verdict(qtype: QuestionType, student: str, correct: str, options: list[str] | None) -> bool | None:
    """True/False when our code can tell for certain whether an objective answer is right;
    None when it cannot (then Gemini's judgement stands)."""
    s, c = _norm(student), _norm(correct)
    if not s:
        return False
    if qtype == QuestionType.TRUE_FALSE:
        said = True if s in _TRUE_WORDS else False if s in _FALSE_WORDS else None
        truth = True if c in _TRUE_WORDS else False if c in _FALSE_WORDS else None
        return None if said is None or truth is None else said == truth
    if qtype == QuestionType.MCQ and options:
        normed = [_norm(o) for o in options]
        chosen = None
        first = s.split(" ")[0]
        if first in _OPTION_LETTERS and (len(s) <= 2 or s[len(first):].strip() in ("", *normed)):
            chosen = _OPTION_LETTERS[first]
        elif s in normed:
            chosen = normed.index(s)
        if chosen is None or chosen >= len(normed):
            return None
        return normed[chosen] == c or (c in _OPTION_LETTERS and _OPTION_LETTERS[c] == chosen)
    if qtype == QuestionType.FILL_BLANK and s == c:
        return True
    return None


def _answer_key(worksheet: GradeWorksheet) -> str:
    lines = [f"Worksheet: {worksheet.title} (Grade {worksheet.grade}, {worksheet.language.value})"]
    for i, q in enumerate(worksheet.questions, start=1):
        line = f"{i}. [{q.type.value}, {q.marks} marks] {q.question}"
        if q.options:
            line += " Options: " + " | ".join(f"({chr(97 + j)}) {o}" for j, o in enumerate(q.options))
        if q.match_pairs:
            line += " Pairs: " + "; ".join(f"{p.left} = {p.right}" for p in q.match_pairs)
        line += f"\n   Correct answer: {q.answer}"
        lines.append(line)
    return "\n".join(lines)


def _mark_batch(key: str, images: list, numbers: list[int]) -> dict:
    ask = f"Mark these question numbers now: {', '.join(map(str, numbers))}."
    draft = generate_structured(
        contents=[key, ask, *images],
        system_instruction=_SYSTEM_INSTRUCTION,
        schema=AnswerSheetDraft,
        model=MARKING_MODEL,
    )
    wanted = set(numbers)
    return {a.number: a for a in draft.answers if a.number in wanted}


def mark_answer_sheet(worksheet: GradeWorksheet, pages: list[tuple[bytes, str]]) -> AnswerSheetResult:
    if not worksheet.questions:
        raise ValueError("This worksheet has no questions to mark.")
    key = _answer_key(worksheet)
    images = [image_part(data, mime) for data, mime in pages]
    numbers = list(range(1, len(worksheet.questions) + 1))
    batches = [numbers[i : i + _BATCH] for i in range(0, len(numbers), _BATCH)]

    found: dict = {}
    with ThreadPoolExecutor(max_workers=min(4, len(batches))) as pool:
        for part in pool.map(lambda b: _mark_batch(key, images, b), batches):
            found.update(part)

    # Anything a batch skipped gets one focused second look before it is reported missing.
    missing = [n for n in numbers if n not in found]
    if missing:
        found.update(_mark_batch(key, images, missing))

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
        student = answer.student_answer.strip()
        feedback = answer.feedback.strip()
        marks = min(max(answer.marks_awarded, 0.0), float(q.marks))
        review = not answer.legible or q.type in _SUBJECTIVE
        if q.type in _OBJECTIVE:
            ai_right = marks >= q.marks / 2
            verdict = _objective_verdict(q.type, student, q.answer, q.options)
            right = ai_right if verdict is None else verdict
            if verdict is not None and verdict != ai_right:
                review = True
                feedback = f"Checked against the key: {'correct' if verdict else 'not correct'}. {feedback}".strip()
            marks = float(q.marks) if right else 0.0
        else:
            marks = round(marks * 2) / 2  # half marks at most
        questions.append(
            QuestionMark(
                number=i,
                question=q.question,
                type=q.type,
                max_marks=q.marks,
                correct_answer=q.answer,
                student_answer=student,
                marks_awarded=marks,
                feedback=feedback,
                needs_review=review,
            )
        )

    return AnswerSheetResult(
        questions=questions,
        total=sum(q.marks_awarded for q in questions),
        max_total=sum(q.max_marks for q in questions),
        needs_review=sum(q.needs_review for q in questions),
    )
