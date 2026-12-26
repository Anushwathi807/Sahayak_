from pydantic import BaseModel

from app import gen_cache


class Out(BaseModel):
    text: str


def test_same_request_is_generated_once(db):
    calls = []
    make = lambda: calls.append(1) or Out(text=f"v{len(calls)}")
    first = gen_cache.cached("demo", {"topic": "Water cycle", "grades": [3]}, Out, make)
    # Case and extra spaces do not make a different request.
    second = gen_cache.cached("demo", {"topic": "  water   CYCLE ", "grades": [3]}, Out, make)
    assert first == second == Out(text="v1")
    assert len(calls) == 1


def test_fresh_regenerates_and_replaces(db):
    n = iter(range(10))
    make = lambda: Out(text=str(next(n)))
    gen_cache.cached("demo", {"t": 1}, Out, make)
    assert gen_cache.cached("demo", {"t": 1}, Out, make, fresh=True).text == "1"
    assert gen_cache.cached("demo", {"t": 1}, Out, make).text == "1"


def test_owner_and_file_change_the_key():
    base = gen_cache.cache_key("k", {"a": 1})
    assert base != gen_cache.cache_key("k", {"a": 1}, owner="teacher-a")
    assert base != gen_cache.cache_key("k", {"a": 1}, file_bytes=b"page")
    assert gen_cache.cache_key("k", {"a": 1}, file_bytes=b"x") != gen_cache.cache_key("k", {"a": 1}, file_bytes=b"y")


def test_expired_entries_are_not_used(db, monkeypatch):
    gen_cache.cached("demo", {"t": 2}, Out, lambda: Out(text="old"))
    monkeypatch.setattr(gen_cache, "CACHE_TTL_DAYS", 0.0000001)
    import time; time.sleep(0.02)
    assert gen_cache.cached("demo", {"t": 2}, Out, lambda: Out(text="new")).text == "new"


def test_broken_cache_still_generates(monkeypatch):
    class Broken:
        def collection(self, name):
            raise RuntimeError("firestore down")
    monkeypatch.setattr(gen_cache, "db", Broken())
    assert gen_cache.cached("demo", {"t": 3}, Out, lambda: Out(text="ok")).text == "ok"


def test_visual_aid_endpoint_reuses_result(client, monkeypatch):
    import app.main as main
    from app.schemas import VisualAidResult
    calls = []

    def fake(text, language):
        calls.append(text)
        return VisualAidResult.model_construct(title="t")

    monkeypatch.setattr(main, "generate_visual_aid", fake)
    monkeypatch.setattr(gen_cache, "_store", lambda key, kind, result: gen_cache.db.collection("generation_cache").document(key).set({"result": '{"title":"t"}', "stored_at": __import__("time").time()}))
    monkeypatch.setattr(gen_cache, "_load", lambda key, schema: (lambda d: VisualAidResult.model_construct(title="t") if d.exists else None)(gen_cache.db.collection("generation_cache").document(key).get()))
    body = {"text": "life cycle of a frog", "language": "English"}
    client.post("/generate/visual-aid", json=body)
    client.post("/generate/visual-aid", json=body)
    client.post("/generate/visual-aid?fresh=true", json=body)
    assert len(calls) == 2
