import random
import re
from datetime import date

from app.config import MARKING_MODEL
from app.firestore_client import db
from app.gemini_client import generate_structured
from app.readability import _visible_len
from app.schemas import DailyNuggetDraft, DailyNuggetResult, Language
from app.text_validation import is_text_valid

_COLLECTION = "daily_nuggets"
_VERSION = "v2"  # bump to replace facts already stored for today after a prompt change
_MAX_ATTEMPTS = 3

_SYSTEM_INSTRUCTION = """You are Sahayak, an AI teaching assistant for multi-grade classrooms in
rural India. Write ONE "fact of the day" a teacher reads to the class at the start of the day.

Rules:
- Write ONLY in the requested language, in its own script, with correct grammar. Use the words a
  child of that grade in that language actually uses; never a word-by-word translation from English.
- The fact must be TRUE and checkable in a school textbook or encyclopedia. No myths, no rounded
  numbers presented as exact, no "scientists believe" guesses. If unsure, choose a different fact.
- It must belong to the given subject and suit the grade's syllabus (NCERT/state board level).
- Prefer things a rural child can see or connect to: plants, animals, farming, weather, the body,
  water, the sky, Indian geography and history, numbers in daily life.
- Write 2-3 complete sentences: the surprising fact, then why it happens or why it matters.
  Every sentence must be finished. Do not end with "..." or cut a sentence short.
- Then give one short question the teacher can ask the class."""

# What the syllabus covers by grade, so facts fit what the class actually studies.
_SUBJECTS_BY_GRADE = {
    1: ["EVS (plants, animals, family, food)", "Maths (numbers and shapes)"],
    2: ["EVS (plants, animals, water, seasons)", "Maths (numbers and measuring)"],
    3: ["EVS (plants, animals, water, food, our body)", "Maths (shapes and patterns)"],
    4: ["EVS (plants, animals, water, travel, our body)", "Maths (measurement and time)"],
    5: ["EVS (plants, animals, water, space, our body)", "Maths (numbers in daily life)"],
    6: ["Science", "Geography", "History", "Maths"],
    7: ["Science", "Geography", "History", "Maths"],
    8: ["Science", "Geography", "History", "Civics", "Maths"],
}
_COMPLETE = re.compile(r"[.!?\u0964\u0965]\s*$")  # . ! ? and the Devanagari dandas


def _is_complete(draft: DailyNuggetDraft, language: Language) -> bool:
    fact = draft.fact.strip()
    return (
        is_text_valid(fact, language)
        and is_text_valid(draft.question, language)
        and bool(_COMPLETE.search(fact))
        and not fact.endswith("...")
        and 60 <= _visible_len(fact) <= 420
    )


def _generate_fact(grade: int, language: Language, day: str) -> DailyNuggetDraft:
    # The subject rotates by day so the class hears about different things across the week.
    subjects = _SUBJECTS_BY_GRADE.get(grade, _SUBJECTS_BY_GRADE[8])
    subject = subjects[date.fromisoformat(day).toordinal() % len(subjects)]
    prompt = (
        f"Grade: {grade}\nLanguage: {language.value}\nSubject: {subject}\n"
        f"Pick a topic within it starting from the letter or sound '{random.choice('ABCDEFGHIKLMNOPRSTW')}' if you can."
    )
    # The stronger model writes noticeably better facts in Hindi, Marathi and Tamil. It is asked
    # once with a time limit (it is often busy); the fast model is the fallback.
    try:
        draft = generate_structured(
            contents=prompt, system_instruction=_SYSTEM_INSTRUCTION, schema=DailyNuggetDraft,
            model=MARKING_MODEL, timeout_seconds=25, fallbacks=False,
        )
        if _is_complete(draft, language):
            return draft
    except Exception:  # busy, slow or timed out: the fast model below still gives today's fact
        pass
    draft = None
    for _ in range(_MAX_ATTEMPTS):
        draft = generate_structured(
            contents=prompt, system_instruction=_SYSTEM_INSTRUCTION, schema=DailyNuggetDraft
        )
        if _is_complete(draft, language):
            return draft
    return draft  # best effort after exhausting retries


def get_daily_nugget(grade: int, language: Language) -> DailyNuggetResult:
    today = date.today().isoformat()
    doc_id = f"{_VERSION}_{today}_{grade}_{language.value}"
    doc_ref = db.collection(_COLLECTION).document(doc_id)

    doc = doc_ref.get()
    if doc.exists:
        data = doc.to_dict()
        return DailyNuggetResult(
            fact=data["fact"], grade=grade, language=language, date=today,
            subject=data.get("subject", ""), question=data.get("question", ""),
        )

    draft = _generate_fact(grade, language, today)
    record = {
        "fact": draft.fact.strip(), "subject": draft.subject.strip(), "question": draft.question.strip(),
        "grade": grade, "language": language.value, "date": today,
    }
    doc_ref.set(record)
    return DailyNuggetResult(
        fact=record["fact"], grade=grade, language=language, date=today,
        subject=record["subject"], question=record["question"],
    )
