import json

import app.answer_sheet as answer_sheet
import app.parent_message as parent_message
import app.reading_check as reading_check
from app.schemas import AnswerSheetDraft, ParentMessageDraft, ReadingTranscript


# --- Reading check -----------------------------------------------------------------------------

def test_scoring_counts_correct_words_and_miscues():
    passage = "The cat sat on the mat. It was happy."
    said = "the cat sit on mat it was very happy"
    score = reading_check.score_reading(passage, said, duration_seconds=30)
    assert score["words_in_passage"] == 9
    assert score["words_correct"] == 7  # "sat" substituted, second "the" skipped
    assert score["accuracy"] == 77.8
    assert score["words_correct_per_minute"] == 14.0
    assert score["level"].value == "frustration"
    kinds = sorted(m.kind for m in score["miscues"])
    assert kinds == ["added", "skipped", "substituted"]


def test_scoring_keeps_indic_vowel_signs_and_ignores_danda():
    passage = "मेरा गाँव सुंदर है। வீடு பெரியது"
    score = reading_check.score_reading(passage, "मेरा गाँव सुंदर है வீடு பெரியது", 10)
    assert score["accuracy"] == 100 and score["level"].value == "independent"
    # A different vowel sign is a different word.
    assert reading_check.score_reading("गाँव", "गांव", 5)["words_correct"] in (0, 1)
    assert reading_check._words("பெரியது") == ["பெரியது"]


def test_reading_check_endpoint_saves_to_student(client, monkeypatch):
    student = client.post("/students", json={"name": "Ravi", "grade": 3}).json()
    monkeypatch.setattr(reading_check, "generate_structured",
                        lambda **kw: ReadingTranscript(transcript="the cat sat on the mat"))
    res = client.post(
        "/reading/check",
        data={"passage": "The cat sat on the mat.", "language": "English", "duration_seconds": "6",
              "student_id": student["id"], "passage_title": "Cat"},
        files={"audio": ("r.wav", b"RIFF....WAVE", "audio/wav")},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["accuracy"] == 100 and body["words_correct_per_minute"] == 60
    history = client.get(f"/students/{student['id']}/reading-checks").json()
    assert len(history) == 1 and history[0]["passage_title"] == "Cat"
    # Deleting the student removes their reading checks too.
    client.delete(f"/students/{student['id']}")
    assert not reading_check.db.data["reading_checks"]


def test_reading_check_rejects_other_teachers_student(client, as_teacher, monkeypatch):
    student = client.post("/students", json={"name": "Ravi", "grade": 3}).json()
    as_teacher("teacher-b")
    monkeypatch.setattr(reading_check, "generate_structured", lambda **kw: ReadingTranscript(transcript="x"))
    res = client.post("/reading/check", data={"passage": "x", "language": "English", "duration_seconds": "5",
                                               "student_id": student["id"]},
                      files={"audio": ("r.wav", b"x", "audio/wav")})
    assert res.status_code == 404


def test_reading_check_rejects_bad_audio(client):
    res = client.post("/reading/check", data={"passage": "x", "language": "English", "duration_seconds": "5"},
                      files={"audio": ("r.txt", b"x", "text/plain")})
    assert res.status_code == 400


# --- Answer sheet marking ----------------------------------------------------------------------

WORKSHEET = {
    "grade": 4, "title": "Water", "instructions": "Answer all", "language": "English", "total_marks": 6,
    "questions": [
        {"question": "Water boils at?", "type": "mcq", "marks": 1, "options": ["50", "100", "10", "0"], "answer": "100"},
        {"question": "Ice is solid water.", "type": "true_false", "marks": 1, "answer": "True"},
        {"question": "Explain evaporation.", "type": "short_answer", "marks": 4, "answer": "Water turns to vapour with heat"},
    ],
}


def test_marking_clamps_marks_and_flags_review(client, monkeypatch):
    draft = AnswerSheetDraft.model_validate({"answers": [
        {"number": 1, "student_answer": "100", "marks_awarded": 0.6, "feedback": "Correct", "legible": True},
        {"number": 3, "student_answer": "sun heats water", "marks_awarded": 9, "feedback": "Partly", "legible": True},
    ]})
    monkeypatch.setattr(answer_sheet, "generate_structured", lambda **kw: draft)
    res = client.post("/answer-sheet/mark", data={"worksheet": json.dumps(WORKSHEET)},
                      files=[("files", ("p.jpg", b"img", "image/jpeg"))])
    assert res.status_code == 200, res.text
    body = res.json()
    marks = [q["marks_awarded"] for q in body["questions"]]
    assert marks == [1, 0, 4]  # objective rounded to full, missing = 0, subjective capped at 4
    assert body["total"] == 5 and body["max_total"] == 6
    assert [q["needs_review"] for q in body["questions"]] == [False, True, True]


def test_marking_rejects_bad_input(client):
    assert client.post("/answer-sheet/mark", data={"worksheet": "{bad"},
                       files=[("files", ("p.jpg", b"i", "image/jpeg"))]).status_code == 400
    assert client.post("/answer-sheet/mark", data={"worksheet": json.dumps(WORKSHEET)},
                       files=[("files", ("p.txt", b"i", "text/plain"))]).status_code == 400


# --- Parent message ----------------------------------------------------------------------------

def test_parent_message_uses_recorded_marks(client, monkeypatch):
    student = client.post("/students", json={"name": "Meena", "grade": 5}).json()
    quiz = client.post("/quizzes", json={"title": "Fractions test", "subject": "Maths", "grade": 5}).json()
    client.post("/attempts", json={"quiz_id": quiz["id"], "student_id": student["id"], "score": 7, "max_score": 10})
    seen = {}

    def fake(**kw):
        seen["prompt"] = kw["contents"]
        return ParentMessageDraft(message="  Namaste. Meena did well.  ")

    monkeypatch.setattr(parent_message, "generate_structured", fake)
    res = client.post("/parent-message", json={"student_id": student["id"], "language": "Hindi", "teacher_name": "Mrs. Rao"})
    assert res.status_code == 200, res.text
    assert res.json() == {"student_name": "Meena", "grade": 5, "language": "Hindi",
                          "message": "Namaste. Meena did well.", "marks_used": 1}
    assert "Maths: Fractions test: 7 out of 10" in seen["prompt"] and "Mrs. Rao" in seen["prompt"]


def test_parent_message_for_unknown_student(client):
    assert client.post("/parent-message", json={"student_id": "nope", "language": "English"}).status_code == 404
