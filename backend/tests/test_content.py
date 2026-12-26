import app.content_store as content_store

STORY = {
    "kind": "hyperlocal",
    "request": {"text": "A story about the monsoon", "language": "Hindi"},
    "result": {"title": "Megha and the banyan tree", "content": "...", "language": "Hindi"},
}
WORKSHEET = {
    "kind": "worksheet",
    "request": {"subject": "Maths", "grades": [3, 5], "language": "English"},
    "result": {"worksheets": [{"grade": 3, "questions": []}]},
}


def test_save_list_and_open(client):
    saved = client.post("/content", json=STORY).json()
    assert saved["title"] == "Megha and the banyan tree"
    assert saved["language"] == "Hindi"

    listing = client.get("/content").json()
    assert [item["id"] for item in listing] == [saved["id"]]
    assert "result" not in listing[0], "the list must stay small: no bodies"

    full = client.get(f"/content/{saved['id']}").json()
    assert full["result"] == STORY["result"]
    assert full["request"] == STORY["request"]


def test_worksheet_title_and_newest_first(client):
    client.post("/content", json={**STORY, "created_at": 1_000})
    sheet = client.post("/content", json={**WORKSHEET, "created_at": 2_000}).json()
    assert sheet["title"] == "Maths worksheet · Grades 3, 5"
    assert [i["kind"] for i in client.get("/content").json()] == ["worksheet", "hyperlocal"]


def test_revise_updates_result_and_title(client):
    saved = client.post("/content", json=STORY).json()
    revised = {**STORY["result"], "title": "Megha (simpler)", "language": "English"}
    r = client.put(f"/content/{saved['id']}", json={"result": revised})
    assert r.json()["title"] == "Megha (simpler)"
    assert r.json()["language"] == "English"
    assert client.get(f"/content/{saved['id']}").json()["result"]["title"] == "Megha (simpler)"


def test_delete_one_and_clear_all(client):
    a = client.post("/content", json=STORY).json()
    client.post("/content", json=WORKSHEET)
    assert client.delete(f"/content/{a['id']}").status_code == 204
    assert len(client.get("/content").json()) == 1
    assert client.delete("/content").status_code == 204
    assert client.get("/content").json() == []


def test_other_teachers_cannot_see_or_change_items(client, as_teacher):
    saved = client.post("/content", json=STORY).json()
    as_teacher("teacher-b")
    assert client.get("/content").json() == []
    assert client.get(f"/content/{saved['id']}").status_code == 404
    assert client.put(f"/content/{saved['id']}", json={"result": {}}).status_code == 404
    assert client.delete(f"/content/{saved['id']}").status_code == 404
    client.delete("/content")  # clearing B's library must not touch A's
    as_teacher("teacher-a")
    assert len(client.get("/content").json()) == 1


def test_rejects_unknown_kind_and_oversized_items(client):
    assert client.post("/content", json={**STORY, "kind": "poem"}).status_code == 422
    huge = {**STORY, "result": {"title": "x", "content": "a" * 1_000_000}}
    assert client.post("/content", json=huge).status_code == 413


def test_library_keeps_only_newest_items(client, monkeypatch):
    monkeypatch.setattr(content_store, "HISTORY_LIMIT", 3)
    for i in range(5):
        client.post("/content", json={**STORY, "created_at": 1_000 + i})
    kept = client.get("/content").json()
    assert [item["created_at"] for item in kept] == [1_004, 1_003, 1_002]
