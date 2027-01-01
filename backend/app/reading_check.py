"""Reading check: a child reads a passage aloud, and we measure accuracy and speed.

Gemini only writes down what the child said. It is NOT shown the passage, so it cannot quietly
"correct" the child's reading towards it. Our own code then lines the two up word by word, counts
the words read correctly, and works out accuracy, correct words per minute and a reading level
(the usual running-record bands: 95%+ independent, 90-94% instructional, below 90% too hard).
"""

import difflib
import re
import time
import unicodedata


from app.firestore_client import db
from app.gemini_client import generate_structured, image_part
from app.readability import is_appropriate
from app.roster import _get_owned_doc
from app.schemas import (
    Language,
    MarkedWord,
    ReadingCheckResult,
    ReadingLevel,
    ReadingPassage,
    ReadingPassageDraft,
    ReadingTranscript,
    WordMiscue,
)
from app.text_validation import is_text_valid

_COLLECTION = "reading_checks"
_MAX_ATTEMPTS = 3

# Roughly how long a passage each grade can read in one sitting.
_WORDS_FOR_GRADE = {1: (20, 30), 2: (30, 45), 3: (50, 70), 4: (70, 90), 5: (80, 110), 6: (100, 130), 7: (110, 140), 8: (120, 150)}

_PASSAGE_INSTRUCTION = """You are Sahayak, writing a short passage for a child in a rural Indian
school to read aloud to the teacher, to check reading fluency.

Rules:
- Write ONLY in the requested language and its usual script.
- Keep to the word count given. Use simple, common words and short sentences for the grade.
- A small story or description about everyday village life, nature or school. No names of real
  people, nothing frightening.
- Plain sentences only: no title inside the text, no questions, no lists, no quotation marks."""

_TRANSCRIBE_INSTRUCTION = """Transcribe this recording of a child reading aloud.

Rules:
- Write exactly the words the child says, in the order said, in the script of the given language.
- Keep the child's mistakes, repeated words and wrong words as they are. Do NOT correct anything
  and do NOT fill in words the child did not say.
- Leave out coughs, noises and the teacher's voice. No punctuation needed.
- If nobody is reading, return an empty transcript."""

_PUNCTUATION = re.compile(r"[\W_]+", re.UNICODE)


def _words(text: str) -> list[str]:
    """Words compared without case, punctuation (including the danda) or Unicode form differences."""
    text = unicodedata.normalize("NFC", text).casefold().replace("।", " ").replace("॥", " ")
    out = []
    for token in text.split():
        # Keep combining marks (matras) that \W would strip from Indic words.
        cleaned = "".join(ch for ch in token if not _PUNCTUATION.fullmatch(ch) or unicodedata.category(ch).startswith("M"))
        if cleaned:
            out.append(cleaned)
    return out


def generate_passage(grade: int, language: Language, topic: str = "") -> ReadingPassage:
    low, high = _WORDS_FOR_GRADE[grade]
    prompt = f"Grade: {grade}\nLanguage: {language.value}\nWords: {low} to {high}"
    if topic:
        prompt += f"\nTopic: {topic}"
    for _ in range(_MAX_ATTEMPTS):
        draft = generate_structured(contents=prompt, system_instruction=_PASSAGE_INSTRUCTION, schema=ReadingPassageDraft)
        if is_text_valid(draft.text, language) and is_appropriate(draft.text, grade):
            break
    text = " ".join(draft.text.split())
    return ReadingPassage(title=draft.title.strip(), text=text, grade=grade, language=language, word_count=len(_words(text)))


def _display_words(text: str) -> list[str]:
    """The passage words as printed (with their punctuation), one for each word in _words(text)."""
    text = unicodedata.normalize("NFC", text).replace("।", "। ").replace("॥", "॥ ")
    return [t for t in text.split() if _words(t)]


def score_reading(passage: str, transcript: str, duration_seconds: float) -> dict:
    expected, said = _words(passage), _words(transcript)
    shown = _display_words(passage)
    if len(shown) != len(expected):  # unusual spacing: fall back to the compared form
        shown = expected
    marked: list[MarkedWord] = [MarkedWord(word=w, status="correct") for w in shown]
    matcher = difflib.SequenceMatcher(a=expected, b=said, autojunk=False)
    correct = 0
    miscues: list[WordMiscue] = []
    for op, a1, a2, b1, b2 in matcher.get_opcodes():
        if op == "equal":
            correct += a2 - a1
        elif op == "replace":
            exp, got = expected[a1:a2], said[b1:b2]
            for k in range(a1, a2):
                j = k - a1
                marked[k].status = "substituted" if j < len(got) else "skipped"
                marked[k].said = got[j] if j < len(got) else ""
            for i in range(max(len(exp), len(got))):
                e = exp[i] if i < len(exp) else ""
                s = got[i] if i < len(got) else ""
                miscues.append(WordMiscue(expected=e, said=s, kind="substituted" if e and s else ("skipped" if e else "added")))
        elif op == "delete":
            for k in range(a1, a2):
                marked[k].status = "skipped"
            miscues.extend(WordMiscue(expected=w, said="", kind="skipped") for w in expected[a1:a2])
        elif op == "insert":
            miscues.extend(WordMiscue(expected="", said=w, kind="added") for w in said[b1:b2])

    total = len(expected) or 1
    accuracy = round(100 * correct / total, 1)
    minutes = max(duration_seconds, 1.0) / 60
    level = (
        ReadingLevel.INDEPENDENT if accuracy >= 95 else ReadingLevel.INSTRUCTIONAL if accuracy >= 90 else ReadingLevel.FRUSTRATION
    )
    return {
        "words_in_passage": len(expected),
        "words_correct": correct,
        "accuracy": accuracy,
        "words_correct_per_minute": round(correct / minutes, 1),
        "level": level,
        "miscues": miscues[:60],
        "marked": marked,
    }


def check_reading(
    *,
    audio: bytes,
    mime_type: str,
    passage: str,
    passage_title: str,
    language: Language,
    duration_seconds: float,
    teacher_uid: str,
    student_id: str | None = None,
) -> ReadingCheckResult:
    if student_id:
        _get_owned_doc("students", student_id, teacher_uid)  # only the teacher's own students
    heard = generate_structured(
        contents=[f"Language: {language.value}", image_part(audio, mime_type)],
        system_instruction=_TRANSCRIBE_INSTRUCTION,
        schema=ReadingTranscript,
    )
    transcript = " ".join(heard.transcript.split())
    result = ReadingCheckResult(
        student_id=student_id,
        passage_title=passage_title or "Reading passage",
        transcript=transcript,
        duration_seconds=round(duration_seconds, 1),
        created_at=int(time.time() * 1000),
        **score_reading(passage, transcript, duration_seconds),
    )
    if student_id:
        data = result.model_dump(mode="json", exclude={"id"})
        data["teacher_uid"] = teacher_uid
        result.id = db.collection(_COLLECTION).add(data)[1].id
    return result


def list_reading_checks(student_id: str, teacher_uid: str) -> list[ReadingCheckResult]:
    _get_owned_doc("students", student_id, teacher_uid)
    docs = db.collection(_COLLECTION).where("student_id", "==", student_id).where("teacher_uid", "==", teacher_uid).get()
    checks = []
    for doc in docs:
        data = doc.to_dict()
        data.pop("teacher_uid", None)
        checks.append(ReadingCheckResult(id=doc.id, **data))
    return sorted(checks, key=lambda c: c.created_at or 0, reverse=True)


def delete_reading_checks_for(student_id: str, teacher_uid: str) -> None:
    docs = db.collection(_COLLECTION).where("student_id", "==", student_id).where("teacher_uid", "==", teacher_uid).get()
    for doc in docs:
        doc.reference.delete()
