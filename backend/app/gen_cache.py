"""Reuses a finished result when the exact same request comes in again.

Every Gemini call costs quota, and teachers often ask for the same thing (the same worksheet for
the same grades, the same visual aid). The final result is stored in Firestore under a hash of
what was asked, and served from there until it is CACHE_TTL_DAYS old.

- "Regenerate" (fresh=True) skips the stored copy and replaces it with the new result.
- Results that depend on one teacher's own data (their curriculum) are keyed per teacher.
- A broken cache never breaks generation: any Firestore error just means generating as usual.
"""

import hashlib
import json
import logging
import time
from typing import Callable, TypeVar

from pydantic import BaseModel

from app.config import CACHE_TTL_DAYS
from app.firestore_client import db

logger = logging.getLogger("sahayak.cache")

_COLLECTION = "generation_cache"
# Firestore refuses documents over 1 MiB; leave room for the other fields.
_MAX_STORED_BYTES = 900_000

T = TypeVar("T", bound=BaseModel)


def cache_key(kind: str, request: dict, *, file_bytes: bytes | None = None, owner: str | None = None) -> str:
    """A stable id for a request. Text is compared without case or extra spaces."""

    def normalise(value):
        if isinstance(value, str):
            return " ".join(value.split()).casefold()
        if isinstance(value, dict):
            return {k: normalise(v) for k, v in sorted(value.items())}
        if isinstance(value, (list, tuple)):
            return [normalise(v) for v in value]
        return value

    payload = {"kind": kind, "request": normalise(request), "owner": owner}
    if file_bytes is not None:
        payload["file"] = hashlib.sha256(file_bytes).hexdigest()
    raw = json.dumps(payload, sort_keys=True, ensure_ascii=False, default=str)
    return f"{kind}-{hashlib.sha256(raw.encode()).hexdigest()[:40]}"


def _load(key: str, schema: type[T]) -> T | None:
    try:
        doc = db.collection(_COLLECTION).document(key).get()
        if not doc.exists:
            return None
        data = doc.to_dict()
        if time.time() - data.get("stored_at", 0) > CACHE_TTL_DAYS * 86400:
            return None
        return schema.model_validate_json(data["result"])
    except Exception as exc:  # noqa: BLE001 - the cache must never break generation
        logger.warning("Cache read failed for %s: %s", key, exc)
        return None


def _store(key: str, kind: str, result: BaseModel) -> None:
    try:
        raw = result.model_dump_json()
        if len(raw.encode()) > _MAX_STORED_BYTES:
            return
        db.collection(_COLLECTION).document(key).set({"kind": kind, "result": raw, "stored_at": time.time()})
    except Exception as exc:  # noqa: BLE001
        logger.warning("Cache write failed for %s: %s", key, exc)


def cached(
    kind: str,
    request: dict,
    schema: type[T],
    generate: Callable[[], T],
    *,
    fresh: bool = False,
    file_bytes: bytes | None = None,
    owner: str | None = None,
) -> T:
    """Returns the stored result for this request, or generates, stores and returns a new one."""
    if CACHE_TTL_DAYS <= 0:
        return generate()
    key = cache_key(kind, request, file_bytes=file_bytes, owner=owner)
    if not fresh:
        hit = _load(key, schema)
        if hit is not None:
            logger.info("Cache hit: %s", key)
            return hit
    result = generate()
    _store(key, kind, result)
    return result
