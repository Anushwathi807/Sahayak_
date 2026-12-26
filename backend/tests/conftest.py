"""Test setup: an in-memory stand-in for Firestore is installed before the app is imported, so
tests need no Firebase credentials and never touch real data. Gemini is never called."""

import itertools
import os
import sys
import types
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.setdefault("GEMINI_API_KEY", "test-key")


class FakeRef:
    def __init__(self, db, coll, doc_id):
        self.db, self.coll, self.id = db, coll, doc_id

    def get(self):
        return FakeSnap(self, self.db.data[self.coll].get(self.id))

    def update(self, changes):
        self.db.data[self.coll][self.id].update(changes)

    def set(self, data):
        self.db.data[self.coll][self.id] = dict(data)

    def delete(self):
        self.db.data[self.coll].pop(self.id, None)


class FakeSnap:
    def __init__(self, ref, data, fields=None):
        self.reference, self.id = ref, ref.id
        self.exists = data is not None
        if data is not None and fields is not None:
            data = {k: v for k, v in data.items() if k in fields}
        self._data = data

    def get(self, field):
        return self._data[field]  # like Firestore, a missing field raises KeyError

    def to_dict(self):
        return dict(self._data) if self._data is not None else None


class FakeQuery:
    def __init__(self, db, coll, filters=(), limit=None, fields=None):
        self.db, self.coll, self.filters, self._limit, self._fields = db, coll, list(filters), limit, fields

    def _copy(self, **changes):
        state = {"filters": self.filters, "limit": self._limit, "fields": self._fields, **changes}
        return FakeQuery(self.db, self.coll, state["filters"], state["limit"], state["fields"])

    def where(self, field, op, value):
        assert op == "==", "fake only supports equality filters"
        return self._copy(filters=self.filters + [(field, value)])

    def limit(self, n):
        return self._copy(limit=n)

    def select(self, fields):
        return self._copy(fields=list(fields))

    def find_nearest(self, *, vector_field, query_vector, limit, distance_measure):
        if self.db.vector_index_missing and any(f == "teacher_uid" for f, _ in self.filters):
            raise RuntimeError("FAILED_PRECONDITION: missing vector index")
        return self._copy(limit=limit)

    def get(self):
        rows = [
            FakeSnap(FakeRef(self.db, self.coll, doc_id), data, self._fields)
            for doc_id, data in list(self.db.data[self.coll].items())
            if all(data.get(f) == v for f, v in self.filters)
        ]
        return rows[: self._limit] if self._limit else rows


class FakeCollection(FakeQuery):
    def add(self, data):
        doc_id = f"{self.coll}-{next(self.db.ids)}"
        self.db.data[self.coll][doc_id] = {k: v for k, v in data.items() if k != "timestamp"}
        return None, FakeRef(self.db, self.coll, doc_id)

    def document(self, doc_id):
        return FakeRef(self.db, self.coll, doc_id)


class FakeBatch:
    def __init__(self):
        self.refs = []

    def delete(self, ref):
        self.refs.append(ref)

    def commit(self):
        for ref in self.refs:
            ref.delete()


class FakeDB:
    def __init__(self):
        self.data = {}
        self.ids = itertools.count(1)
        self.vector_index_missing = False

    def collection(self, name):
        self.data.setdefault(name, {})
        return FakeCollection(self, name)

    def batch(self):
        return FakeBatch()

    def reset(self):
        self.data.clear()
        self.vector_index_missing = False


FAKE_DB = FakeDB()
_stub = types.ModuleType("app.firestore_client")
_stub.db = FAKE_DB
sys.modules["app.firestore_client"] = _stub

from fastapi.testclient import TestClient  # noqa: E402

from app.auth import verify_firebase_token  # noqa: E402
from app.main import app  # noqa: E402


class Teacher:
    """Which teacher the fake sign-in returns; tests switch it to check ownership rules."""

    uid = "teacher-a"


@pytest.fixture
def db():
    FAKE_DB.reset()
    return FAKE_DB


@pytest.fixture
def client(db):
    Teacher.uid = "teacher-a"
    app.dependency_overrides[verify_firebase_token] = lambda: {"user_id": Teacher.uid}
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def as_teacher():
    def switch(uid):
        Teacher.uid = uid

    return switch


@pytest.fixture
def fake_embeddings(monkeypatch):
    """Embeddings without calling Gemini."""
    import app.curriculum as curriculum

    monkeypatch.setattr(curriculum, "embed_text", lambda text, for_query=False: [0.1, 0.2, 0.3])
