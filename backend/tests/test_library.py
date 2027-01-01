import pytest

from app.schemas import MaterialReading


@pytest.fixture(autouse=True)
def no_gemini(monkeypatch, tmp_path):
    """Descriptions without calling Gemini; uploaded files go to a temporary folder."""
    import app.main as main
    from app.file_storage import LocalStorage, set_storage

    def describe(text):
        return MaterialReading(subject="Science", topics=["Plants"], summary="Notes about plants.", full_text=text)

    def read_file(data, mime):
        return MaterialReading(subject="Science", topics=["Leaves"], summary="A textbook page about leaves.", full_text="Leaves are green.")

    monkeypatch.setattr(main, "describe_material_text", describe)
    monkeypatch.setattr(main, "read_material_file", read_file)
    set_storage(LocalStorage(str(tmp_path)))
    yield
    set_storage(None)


def _folder(client, name="Science"):
    r = client.post("/library/folders", json={"name": name})
    assert r.status_code == 200
    return r.json()


def _material(client, folder_id=None, title="Plants", text="Leaves make food using sunlight."):
    r = client.post(
        "/library/materials",
        json={"title": title, "text": text, "folder_id": folder_id, "language": "English", "use_in_answers": False},
    )
    assert r.status_code == 200, r.text
    return r.json()


def test_folders_and_materials_crud(client):
    sci = _folder(client)
    assert client.post("/library/folders", json={"name": "science"}).status_code == 400  # same name
    m = _material(client, sci["id"])
    assert m["subject"] == "Science" and m["folder_id"] == sci["id"]

    assert client.patch(f"/library/folders/{sci['id']}", json={"name": "Science Grade 6"}).json()["name"] == "Science Grade 6"
    assert [f["materials"] for f in client.get("/library/folders").json()] == [1]

    edited = client.patch(f"/library/materials/{m['id']}", json={"title": "Plants and food", "text": "New text."}).json()
    assert edited["title"] == "Plants and food" and edited["text"] == "New text."
    moved = client.patch(f"/library/materials/{m['id']}", json={"folder_id": None, "move": True}).json()
    assert moved["folder_id"] is None
    assert [x["id"] for x in client.get("/library/materials?unfiled=true").json()] == [m["id"]]

    assert client.delete(f"/library/materials/{m['id']}").status_code == 204
    assert client.get(f"/library/materials/{m['id']}").status_code == 404


def test_deleting_a_folder_keeps_its_materials_unless_asked(client):
    f = _folder(client, "Maths")
    m = _material(client, f["id"], "Fractions", "Half is one of two equal parts.")
    assert client.delete(f"/library/folders/{f['id']}").status_code == 204
    assert client.get(f"/library/materials/{m['id']}").json()["folder_id"] is None

    g = _folder(client, "EVS")
    n = _material(client, g["id"], "Water", "Water evaporates.")
    assert client.delete(f"/library/folders/{g['id']}?delete_materials=true").status_code == 204
    assert client.get(f"/library/materials/{n['id']}").status_code == 404


def test_worksheet_source_from_folder_and_materials(client):
    f = _folder(client, "Science")
    a = _material(client, f["id"], "Photosynthesis", "Plants make food in leaves.")
    _material(client, f["id"], "Roots", "Roots take in water.")
    src = client.post("/library/worksheet-source", json={"folder_id": f["id"]}).json()
    assert src["subject"] == "Science" and src["topics"] == ["Plants"] and src["materials"] == ["Photosynthesis", "Roots"]
    assert "Plants make food" in src["summary"] and "Roots take in water" in src["summary"]
    one = client.post("/library/worksheet-source", json={"material_ids": [a["id"]]}).json()
    assert one["materials"] == ["Photosynthesis"]


def test_materials_are_private_to_each_teacher(client, as_teacher):
    f = _folder(client)
    m = _material(client, f["id"])
    as_teacher("teacher-b")
    assert client.get("/library/folders").json() == []
    assert client.get(f"/library/materials/{m['id']}").status_code == 404
    assert client.delete(f"/library/folders/{f['id']}").status_code == 404


def test_upload_keeps_the_file_and_a_short_description(client, tmp_path):
    f = _folder(client)
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 100
    r = client.post(
        "/library/materials/upload",
        files={"file": ("page.png", png, "image/png")},
        data={"folder_id": f["id"], "language": "English", "use_in_answers": "false"},
    )
    assert r.status_code == 200, r.text
    m = r.json()
    assert m["summary"] == "A textbook page about leaves." and m["file_type"] == "image/png" and m["title"] == "page"

    got = client.get(f"/library/materials/{m['id']}/file")
    assert got.status_code == 200 and got.content == png and got.headers["content-type"] == "image/png"
    assert client.get(f"/library/materials/{m['id']}").json()["text"] == "Leaves are green."

    client.delete(f"/library/materials/{m['id']}")
    assert [p for p in tmp_path.rglob("*") if p.is_file()] == []


def test_a_failed_file_store_keeps_the_text_and_says_so(client):
    from app.file_storage import StorageError, set_storage

    class Broken:
        def save(self, *a):
            raise StorageError("down")

    set_storage(Broken())
    r = client.post("/library/materials/upload", files={"file": ("page.png", b"x" * 10, "image/png")}, data={"use_in_answers": "false"})
    assert r.status_code == 200 and "could not be stored" in r.json()["file_warning"]
    assert client.get(f"/library/materials/{r.json()['id']}").json()["text"] == "Leaves are green."


def test_daily_download_allowance_gives_a_clear_message(client):
    from app.file_storage import LocalStorage, StorageQuotaError, set_storage

    m = client.post("/library/materials/upload", files={"file": ("p.png", b"x" * 10, "image/png")}, data={"use_in_answers": "false"}).json()

    class Capped(LocalStorage):
        def open(self, ref):
            raise StorageQuotaError("download_cap_exceeded")

    set_storage(Capped("/nonexistent"))
    r = client.get(f"/library/materials/{m['id']}/file")
    assert r.status_code == 503 and "resets tomorrow" in r.json()["detail"]


def test_typed_material_gets_a_description_and_has_no_file(client):
    m = _material(client)
    assert m["summary"] == "Notes about plants."
    assert client.get(f"/library/materials/{m['id']}/file").status_code == 404


def test_uploads_over_50mb_are_refused(client):
    r = client.post("/library/materials/upload", files={"file": ("big.pdf", b"0" * (50 * 1024 * 1024 + 1), "application/pdf")})
    assert r.status_code == 400 and "50MB" in r.json()["detail"]


def test_a_50mb_pdf_is_accepted_and_stored(client, tmp_path):
    data = b"%PDF" + b"0" * (50 * 1024 * 1024 - 4)
    r = client.post("/library/materials/upload", files={"file": ("book.pdf", data, "application/pdf")}, data={"use_in_answers": "false"})
    assert r.status_code == 200 and r.json()["file_size"] == len(data) and r.json()["source"] == "pdf"
    assert client.get(f"/library/materials/{r.json()['id']}/file").content == data


def test_health_answers_head_and_keeps_supabase_awake_at_most_every_few_hours(client, monkeypatch):
    import time as _time

    import app.main as main
    from app.file_storage import set_storage

    pings = []

    class Fake:
        def ping(self):
            pings.append(1)

    set_storage(Fake())
    monkeypatch.setattr(main.config, "FILE_STORAGE", "supabase")
    monkeypatch.setitem(main._keep_alive, "last", 0.0)
    assert client.head("/health").status_code == 200
    for _ in range(5):
        assert client.get("/health").json() == {"status": "ok"}
    _time.sleep(0.2)  # the ping runs in the background
    assert len(pings) == 1

    monkeypatch.setattr(main.config, "FILE_STORAGE", "b2")
    monkeypatch.setitem(main._keep_alive, "last", 0.0)
    client.get("/health")
    _time.sleep(0.1)
    assert len(pings) == 1  # only Supabase needs keeping awake
