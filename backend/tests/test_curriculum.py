import app.curriculum as curriculum

PAGE = {
    "subject": "Science",
    "language": "English",
    "title": "Water cycle, Evaporation",
    # Long enough to be split into several passages.
    "full_text": "Water evaporates when the sun heats ponds and rivers. " * 40,
}


def test_save_page_then_list_and_delete(client, db, fake_embeddings):
    saved = client.post("/curriculum/ingest", json=PAGE).json()
    assert saved["chunks_stored"] > 1

    sources = client.get("/curriculum/sources").json()
    assert len(sources) == 1
    assert sources[0]["id"] == saved["source_id"]
    assert sources[0]["title"] == "Water cycle, Evaporation"
    assert sources[0]["passages"] == saved["chunks_stored"]

    assert client.delete(f"/curriculum/sources/{saved['source_id']}").status_code == 204
    assert client.get("/curriculum/sources").json() == []
    assert db.data["curriculum"] == {}, "every passage of the page must be deleted"


def test_deleting_one_page_keeps_the_others(client, db, fake_embeddings):
    first = client.post("/curriculum/ingest", json=PAGE).json()
    second = client.post("/curriculum/ingest", json={**PAGE, "title": "Plants"}).json()
    client.delete(f"/curriculum/sources/{first['source_id']}")
    remaining = {p["source_id"] for p in db.data["curriculum"].values()}
    assert remaining == {second["source_id"]}


def test_pages_saved_before_tracking_can_be_removed(client, db, fake_embeddings):
    db.collection("curriculum").add({"text": "old passage", "subject": "Maths", "language": "Hindi", "teacher_uid": "teacher-a"})
    db.collection("curriculum").add({"text": "someone else's", "subject": "Maths", "language": "Hindi", "teacher_uid": "teacher-b"})

    sources = client.get("/curriculum/sources").json()
    assert [(s["id"], s["passages"]) for s in sources] == [("legacy", 1)]

    assert client.delete("/curriculum/sources/legacy").status_code == 204
    assert [p["teacher_uid"] for p in db.data["curriculum"].values()] == ["teacher-b"]
    assert client.delete("/curriculum/sources/legacy").status_code == 404


def test_teachers_cannot_see_or_delete_each_others_pages(client, as_teacher, fake_embeddings):
    saved = client.post("/curriculum/ingest", json=PAGE).json()
    as_teacher("teacher-b")
    assert client.get("/curriculum/sources").json() == []
    assert client.delete(f"/curriculum/sources/{saved['source_id']}").status_code == 404


def test_search_only_uses_this_teachers_pages(client, db, as_teacher, fake_embeddings):
    as_teacher("teacher-b")
    client.post("/curriculum/ingest", json={**PAGE, "full_text": "Teacher B's private page."})
    as_teacher("teacher-a")
    client.post("/curriculum/ingest", json={**PAGE, "full_text": "Teacher A's page."})

    assert curriculum.search_curriculum("water", teacher_uid="teacher-a") == ["Teacher A's page."]
    assert curriculum.search_curriculum("water", teacher_uid="teacher-c") == []


def test_search_still_private_when_vector_index_is_missing(client, db, as_teacher, fake_embeddings):
    as_teacher("teacher-b")
    client.post("/curriculum/ingest", json={**PAGE, "full_text": "Teacher B's private page."})
    as_teacher("teacher-a")
    client.post("/curriculum/ingest", json={**PAGE, "full_text": "Teacher A's page."})

    db.vector_index_missing = True
    assert curriculum.search_curriculum("water", teacher_uid="teacher-a") == ["Teacher A's page."]


def test_ingest_rejects_blank_subject(client, fake_embeddings):
    assert client.post("/curriculum/ingest", json={**PAGE, "subject": " "}).status_code == 422
