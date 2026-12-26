import logging
import time

from google.cloud.firestore_v1.base_vector_query import DistanceMeasure
from google.cloud.firestore_v1.vector import Vector

from app.embeddings import chunk_text, embed_text
from app.firestore_client import db
from app.schemas import CurriculumSource, Language

_COLLECTION = "curriculum"  # one document per passage (chunk), with its embedding
_SOURCES = "curriculum_sources"  # one document per saved textbook page
LEGACY_SOURCE_ID = "legacy"
_BATCH_SIZE = 400
# Without the teacher_uid + embedding index, search falls back to a wider unfiltered search and
# keeps only this teacher's passages; this many candidates keeps that fallback useful.
_FALLBACK_CANDIDATES = 50
_logger = logging.getLogger(__name__)


class NotFoundError(Exception):
    """Raised when a saved page doesn't exist or doesn't belong to this teacher."""


def ingest_curriculum_text(
    text: str, *, subject: str, language: Language, teacher_uid: str, title: str = ""
) -> tuple[str, int]:
    """Chunks text, embeds each chunk and stores it under a new saved-page record.
    Returns (source_id, number of chunks stored)."""
    chunks = chunk_text(text)
    # The page record is written first, so a failure part-way still leaves something the
    # teacher can see and delete rather than invisible orphaned passages.
    _, source_ref = db.collection(_SOURCES).add(
        {
            "teacher_uid": teacher_uid,
            "subject": subject,
            "language": language.value,
            "title": title,
            "passages": 0,
            "saved_at": int(time.time() * 1000),
        }
    )
    for stored, chunk in enumerate(chunks, start=1):
        vector = embed_text(chunk, for_query=False)
        db.collection(_COLLECTION).add(
            {
                "text": chunk,
                "subject": subject,
                "language": language.value,
                "teacher_uid": teacher_uid,
                "source_id": source_ref.id,
                "embedding": Vector(vector),
            }
        )
        source_ref.update({"passages": stored})
    return source_ref.id, len(chunks)


def _legacy_passages(teacher_uid: str) -> list:
    """Passages this teacher saved before pages were tracked (they have no source_id)."""
    docs = (
        db.collection(_COLLECTION)
        .where("teacher_uid", "==", teacher_uid)
        .select(["source_id", "subject", "language"])
        .get()
    )
    return [d for d in docs if not (d.to_dict() or {}).get("source_id")]


def list_sources(teacher_uid: str) -> list[CurriculumSource]:
    sources = [
        CurriculumSource(
            id=doc.id,
            subject=doc.get("subject"),
            language=doc.get("language"),
            title=doc.get("title"),
            passages=doc.get("passages"),
            saved_at=doc.get("saved_at"),
        )
        for doc in db.collection(_SOURCES).where("teacher_uid", "==", teacher_uid).get()
    ]
    sources.sort(key=lambda s: s.saved_at or 0, reverse=True)

    legacy = _legacy_passages(teacher_uid)
    if legacy:
        subjects = sorted({(d.to_dict() or {}).get("subject", "") for d in legacy} - {""})
        sources.append(
            CurriculumSource(
                id=LEGACY_SOURCE_ID,
                subject=", ".join(subjects) or "Various",
                language=(legacy[0].to_dict() or {}).get("language", ""),
                title="Pages saved before page tracking",
                passages=len(legacy),
            )
        )
    return sources


def _delete_docs(docs: list) -> None:
    for start in range(0, len(docs), _BATCH_SIZE):
        batch = db.batch()
        for doc in docs[start : start + _BATCH_SIZE]:
            batch.delete(doc.reference)
        batch.commit()


def delete_source(source_id: str, teacher_uid: str) -> None:
    """Deletes a saved page and all its passages (passages first, so a retry can finish it)."""
    if source_id == LEGACY_SOURCE_ID:
        legacy = _legacy_passages(teacher_uid)
        if not legacy:
            raise NotFoundError("saved page not found")
        _delete_docs(legacy)
        return

    source = db.collection(_SOURCES).document(source_id).get()
    if not source.exists or source.get("teacher_uid") != teacher_uid:
        raise NotFoundError("saved page not found")
    passages = (
        db.collection(_COLLECTION)
        .where("source_id", "==", source_id)
        .where("teacher_uid", "==", teacher_uid)
        .select(["source_id"])
        .get()
    )
    _delete_docs(passages)
    source.reference.delete()


def search_curriculum(
    query: str, *, teacher_uid: str, subject: str | None = None, limit: int = 3
) -> list[str]:
    """Returns the most relevant passages from this teacher's own saved pages, or an empty list
    if nothing is stored yet or the search fails for any reason - grounding is best-effort,
    callers should fall back to general knowledge."""
    try:
        query_vector = Vector(embed_text(query, for_query=True))
    except Exception:
        _logger.warning("Curriculum search failed, falling back to no grounding", exc_info=True)
        return []

    collection_ref = db.collection(_COLLECTION)
    base = collection_ref.where("subject", "==", subject) if subject else collection_ref
    try:
        # Needs the composite vector index on (teacher_uid, embedding) - see firestore.indexes.json.
        results = (
            base.where("teacher_uid", "==", teacher_uid)
            .find_nearest(
                vector_field="embedding",
                query_vector=query_vector,
                limit=limit,
                distance_measure=DistanceMeasure.COSINE,
            )
            .get()
        )
        return [doc.get("text") for doc in results]
    except Exception:
        _logger.warning(
            "Teacher-filtered curriculum search failed (index missing?), using fallback",
            exc_info=True,
        )

    try:
        results = base.find_nearest(
            vector_field="embedding",
            query_vector=query_vector,
            limit=_FALLBACK_CANDIDATES,
            distance_measure=DistanceMeasure.COSINE,
        ).get()
        own = [doc for doc in results if (doc.to_dict() or {}).get("teacher_uid") == teacher_uid]
        return [doc.get("text") for doc in own[:limit]]
    except Exception:
        _logger.warning("Curriculum search failed, falling back to no grounding", exc_info=True)
        return []
