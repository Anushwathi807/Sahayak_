from google.cloud.firestore_v1 import SERVER_TIMESTAMP

from app.firestore_client import db
from app.schemas import Attempt, ClassSummary, Quiz, Student

_STUDENTS = "students"
_QUIZZES = "quizzes"
_ATTEMPTS = "attempts"


class NotFoundError(Exception):
    """Raised when a referenced document doesn't exist or doesn't belong to this teacher."""


class ConflictError(Exception):
    """Raised when a change would leave existing records inconsistent."""

# Firestore allows 500 writes per batch; stay well under it.
_BATCH_SIZE = 400


def add_student(name: str, grade: int, teacher_uid: str) -> Student:
    ref = db.collection(_STUDENTS).add({"name": name, "grade": grade, "teacher_uid": teacher_uid})
    doc_id = ref[1].id
    return Student(id=doc_id, name=name, grade=grade)


def list_students(teacher_uid: str, grade: int | None = None) -> list[Student]:
    query = db.collection(_STUDENTS).where("teacher_uid", "==", teacher_uid)
    if grade is not None:
        query = query.where("grade", "==", grade)
    return [Student(id=doc.id, name=doc.get("name"), grade=doc.get("grade")) for doc in query.get()]


def _get_owned_doc(collection: str, doc_id: str, teacher_uid: str):
    doc = db.collection(collection).document(doc_id).get()
    if not doc.exists or doc.get("teacher_uid") != teacher_uid:
        raise NotFoundError(f"{collection[:-1]} not found")
    return doc


def add_quiz(title: str, subject: str, grade: int, teacher_uid: str) -> Quiz:
    ref = db.collection(_QUIZZES).add(
        {"title": title, "subject": subject, "grade": grade, "teacher_uid": teacher_uid}
    )
    doc_id = ref[1].id
    return Quiz(id=doc_id, title=title, subject=subject, grade=grade)


def list_quizzes(teacher_uid: str, grade: int | None = None) -> list[Quiz]:
    query = db.collection(_QUIZZES).where("teacher_uid", "==", teacher_uid)
    if grade is not None:
        query = query.where("grade", "==", grade)
    return [
        Quiz(id=doc.id, title=doc.get("title"), subject=doc.get("subject"), grade=doc.get("grade"))
        for doc in query.get()
    ]


def record_attempt(
    quiz_id: str, student_id: str, score: float, max_score: float, teacher_uid: str
) -> Attempt:
    # Ownership checks: a teacher can only record attempts against their own students/quizzes.
    _get_owned_doc(_QUIZZES, quiz_id, teacher_uid)
    _get_owned_doc(_STUDENTS, student_id, teacher_uid)

    ref = db.collection(_ATTEMPTS).add(
        {
            "quiz_id": quiz_id,
            "student_id": student_id,
            "score": score,
            "max_score": max_score,
            "teacher_uid": teacher_uid,
            "timestamp": SERVER_TIMESTAMP,
        }
    )
    doc_id = ref[1].id
    return Attempt(id=doc_id, quiz_id=quiz_id, student_id=student_id, score=score, max_score=max_score)


def list_attempts_for_student(student_id: str, teacher_uid: str) -> list[Attempt]:
    _get_owned_doc(_STUDENTS, student_id, teacher_uid)
    query = (
        db.collection(_ATTEMPTS)
        .where("student_id", "==", student_id)
        .where("teacher_uid", "==", teacher_uid)
    )
    return [
        Attempt(
            id=doc.id,
            quiz_id=doc.get("quiz_id"),
            student_id=doc.get("student_id"),
            score=doc.get("score"),
            max_score=doc.get("max_score"),
        )
        for doc in query.get()
    ]


def _delete_attempts_where(field: str, value: str, teacher_uid: str) -> int:
    docs = (
        db.collection(_ATTEMPTS)
        .where(field, "==", value)
        .where("teacher_uid", "==", teacher_uid)
        .get()
    )
    for start in range(0, len(docs), _BATCH_SIZE):
        batch = db.batch()
        for doc in docs[start : start + _BATCH_SIZE]:
            batch.delete(doc.reference)
        batch.commit()
    return len(docs)


def update_student(
    student_id: str, teacher_uid: str, *, name: str | None = None, grade: int | None = None
) -> Student:
    doc = _get_owned_doc(_STUDENTS, student_id, teacher_uid)
    changes = {k: v for k, v in {"name": name, "grade": grade}.items() if v is not None}
    if changes:
        doc.reference.update(changes)
    data = {**doc.to_dict(), **changes}
    return Student(id=student_id, name=data["name"], grade=data["grade"])


def delete_student(student_id: str, teacher_uid: str) -> None:
    """Deletes the student and every mark recorded for them. Marks go first, so a failure
    part-way leaves the student in place and the delete can simply be retried."""
    doc = _get_owned_doc(_STUDENTS, student_id, teacher_uid)
    _delete_attempts_where("student_id", student_id, teacher_uid)
    doc.reference.delete()


def update_quiz(
    quiz_id: str,
    teacher_uid: str,
    *,
    title: str | None = None,
    subject: str | None = None,
    grade: int | None = None,
) -> Quiz:
    doc = _get_owned_doc(_QUIZZES, quiz_id, teacher_uid)
    if grade is not None and grade != doc.get("grade"):
        # Marks are entered for the students of the quiz's grade; moving a marked quiz to
        # another grade would attach those marks to the wrong class.
        has_marks = (
            db.collection(_ATTEMPTS)
            .where("quiz_id", "==", quiz_id)
            .where("teacher_uid", "==", teacher_uid)
            .limit(1)
            .get()
        )
        if has_marks:
            raise ConflictError(
                "This quiz already has marks, so its grade cannot change. Delete its marks first."
            )
    changes = {
        k: v for k, v in {"title": title, "subject": subject, "grade": grade}.items() if v is not None
    }
    if changes:
        doc.reference.update(changes)
    data = {**doc.to_dict(), **changes}
    return Quiz(id=quiz_id, title=data["title"], subject=data["subject"], grade=data["grade"])


def delete_quiz(quiz_id: str, teacher_uid: str) -> None:
    """Deletes the quiz and every mark recorded against it (marks first, see delete_student)."""
    doc = _get_owned_doc(_QUIZZES, quiz_id, teacher_uid)
    _delete_attempts_where("quiz_id", quiz_id, teacher_uid)
    doc.reference.delete()


def update_attempt(attempt_id: str, teacher_uid: str, score: float, max_score: float) -> Attempt:
    doc = _get_owned_doc(_ATTEMPTS, attempt_id, teacher_uid)
    doc.reference.update({"score": score, "max_score": max_score})
    return Attempt(
        id=attempt_id,
        quiz_id=doc.get("quiz_id"),
        student_id=doc.get("student_id"),
        score=score,
        max_score=max_score,
    )


def delete_attempt(attempt_id: str, teacher_uid: str) -> None:
    _get_owned_doc(_ATTEMPTS, attempt_id, teacher_uid).reference.delete()


def class_summary(teacher_uid: str) -> ClassSummary:
    """The whole class in three queries, instead of one request per student."""
    students = list_students(teacher_uid)
    quizzes = list_quizzes(teacher_uid)
    attempts = [
        Attempt(
            id=doc.id,
            quiz_id=doc.get("quiz_id"),
            student_id=doc.get("student_id"),
            score=doc.get("score"),
            max_score=doc.get("max_score"),
        )
        for doc in db.collection(_ATTEMPTS).where("teacher_uid", "==", teacher_uid).get()
    ]
    return ClassSummary(students=students, quizzes=quizzes, attempts=attempts)
