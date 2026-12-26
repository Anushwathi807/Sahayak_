import json
import time

from app.firestore_client import db
from app.schemas import ContentEntry, ContentKind, ContentSummary

_COLLECTION = "content"
# Oldest items beyond this are removed when a new one is saved, keeping each teacher's
# library (and the free Firestore quota) bounded.
HISTORY_LIMIT = 100
# Firestore documents max out at 1 MiB; leave room for field names and metadata.
_MAX_DOC_BYTES = 900_000
_BATCH_SIZE = 400
_SUMMARY_FIELDS = ["kind", "title", "language", "created_at"]


class NotFoundError(Exception):
    """Raised when an item doesn't exist or doesn't belong to this teacher."""


class TooLargeError(Exception):
    """Raised when an item is too big to store as one Firestore document."""


def _title_for(kind: ContentKind, request: dict, result: dict) -> str:
    if kind == ContentKind.HYPERLOCAL and result.get("title"):
        return str(result["title"])
    if kind == ContentKind.PROJECT:
        grades = ", ".join(str(g) for g in request.get("grades", []))
        topic = request.get("topic") or result.get("topic_summary") or "a topic"
        return f"Project ideas: {topic}"[:200] + (f" · Grades {grades}" if grades else "")
    if kind == ContentKind.WORKSHEET:
        grades = ", ".join(str(g) for g in request.get("grades", []))
        subject = request.get("subject") or "Worksheet"
        return f"{subject} worksheet" + (f" · Grades {grades}" if grades else "")
    if kind in (ContentKind.TERM_PLAN, ContentKind.READING_PASSAGE) and result.get("title"):
        return str(result["title"])[:200]
    return str(request.get("text") or "Untitled")[:200]


def _language_for(request: dict, result: dict) -> str:
    return str(result.get("language") or request.get("language") or "")


def _check_size(request: dict, result: dict) -> None:
    size = len(json.dumps({"request": request, "result": result}, ensure_ascii=False).encode())
    if size > _MAX_DOC_BYTES:
        raise TooLargeError("This item is too large to save to your library.")


def _summary(doc) -> ContentSummary:
    return ContentSummary(
        id=doc.id,
        kind=doc.get("kind"),
        title=doc.get("title"),
        language=doc.get("language"),
        created_at=doc.get("created_at"),
    )


def _owned(content_id: str, teacher_uid: str):
    doc = db.collection(_COLLECTION).document(content_id).get()
    if not doc.exists or doc.get("teacher_uid") != teacher_uid:
        raise NotFoundError("item not found")
    return doc


def _delete_docs(docs: list) -> None:
    for start in range(0, len(docs), _BATCH_SIZE):
        batch = db.batch()
        for doc in docs[start : start + _BATCH_SIZE]:
            batch.delete(doc.reference)
        batch.commit()


def _teacher_summaries(teacher_uid: str) -> list:
    # Sorted here rather than with order_by, so no extra composite index is needed.
    docs = (
        db.collection(_COLLECTION)
        .where("teacher_uid", "==", teacher_uid)
        .select(_SUMMARY_FIELDS)
        .get()
    )
    return sorted(docs, key=lambda d: d.get("created_at"), reverse=True)


def list_content(teacher_uid: str) -> list[ContentSummary]:
    """Newest first, without the (possibly large) request/result bodies."""
    return [_summary(doc) for doc in _teacher_summaries(teacher_uid)]


def add_content(
    teacher_uid: str, kind: ContentKind, request: dict, result: dict, created_at: int | None = None
) -> ContentSummary:
    _check_size(request, result)
    data = {
        "teacher_uid": teacher_uid,
        "kind": kind.value,
        "title": _title_for(kind, request, result),
        "language": _language_for(request, result),
        "request": request,
        "result": result,
        "created_at": created_at or int(time.time() * 1000),
    }
    _, ref = db.collection(_COLLECTION).add(data)

    overflow = _teacher_summaries(teacher_uid)[HISTORY_LIMIT:]
    if overflow:
        _delete_docs(overflow)

    return ContentSummary(
        id=ref.id, kind=kind, title=data["title"], language=data["language"], created_at=data["created_at"]
    )


def get_content(content_id: str, teacher_uid: str) -> ContentEntry:
    doc = _owned(content_id, teacher_uid)
    return ContentEntry(**_summary(doc).model_dump(), request=doc.get("request"), result=doc.get("result"))


def update_content(content_id: str, teacher_uid: str, result: dict) -> ContentSummary:
    """Replaces the result (a simplify/translate/edit/regenerate revision) in place."""
    doc = _owned(content_id, teacher_uid)
    request = doc.get("request")
    _check_size(request, result)
    kind = ContentKind(doc.get("kind"))
    changes = {"result": result, "title": _title_for(kind, request, result), "language": _language_for(request, result)}
    doc.reference.update(changes)
    return ContentSummary(
        id=content_id, kind=kind, title=changes["title"], language=changes["language"], created_at=doc.get("created_at")
    )


def delete_content(content_id: str, teacher_uid: str) -> None:
    _owned(content_id, teacher_uid).reference.delete()


def clear_content(teacher_uid: str) -> int:
    docs = db.collection(_COLLECTION).where("teacher_uid", "==", teacher_uid).select(["kind"]).get()
    _delete_docs(docs)
    return len(docs)
