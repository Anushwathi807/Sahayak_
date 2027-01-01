"""The B2 and Supabase backends, against a fake server (httpx.MockTransport)."""

import json

import httpx
import pytest

from app.file_storage import B2Storage, FileMissingError, LocalStorage, StorageQuotaError, SupabaseStorage

API = "https://api005.backblazeb2.com"
DL = "https://f005.backblazeb2.com"


def fake_b2():
    files: dict = {}
    calls: list = []

    def handler(req: httpx.Request) -> httpx.Response:
        calls.append(req.url.path)
        path = req.url.path
        if path.endswith("b2_authorize_account"):
            return httpx.Response(200, json={
                "accountId": "acc", "authorizationToken": "tok",
                "apiInfo": {"storageApi": {"apiUrl": API, "downloadUrl": DL, "bucketId": "bid", "bucketName": "sahayak"}},
            })
        if path.endswith("b2_get_upload_url"):
            assert json.loads(req.content) == {"bucketId": "bid"}
            return httpx.Response(200, json={"uploadUrl": f"{API}/upload", "authorizationToken": "uptok"})
        if path == "/upload":
            name = req.headers["X-Bz-File-Name"]
            files[name] = req.content
            return httpx.Response(200, json={"fileId": f"id-{name}", "fileName": name})
        if path.startswith("/file/sahayak/"):
            name = path.removeprefix("/file/sahayak/")
            if name == "capped/x":
                return httpx.Response(403, json={"code": "download_cap_exceeded"})
            if name not in files:
                return httpx.Response(404, json={"code": "not_found"})
            return httpx.Response(200, content=files[name])
        if path.endswith("b2_delete_file_version"):
            body = json.loads(req.content)
            assert body["fileId"] == f"id-{body['fileName']}"
            files.pop(body["fileName"], None)
            return httpx.Response(200, json=body)
        return httpx.Response(500)

    store = B2Storage("key", "secret", "sahayak", client=httpx.Client(transport=httpx.MockTransport(handler)))
    return store, files, calls


def test_b2_save_open_delete():
    store, files, calls = fake_b2()
    ref = store.save("teacher-a/m1", b"pdf bytes", "application/pdf")
    assert ref == "id-teacher-a/m1|teacher-a/m1" and files["teacher-a/m1"] == b"pdf bytes"
    assert store.open(ref) == b"pdf bytes"
    store.delete(ref)
    assert files == {}
    with pytest.raises(FileMissingError):
        store.open(ref)
    assert sum(p.endswith("b2_authorize_account") for p in calls) == 1  # signs in once, then reuses


def test_b2_daily_download_cap_is_reported():
    store, _, _ = fake_b2()
    with pytest.raises(StorageQuotaError):
        store.open("id|capped/x")


def test_supabase_save_open_delete():
    files: dict = {}

    def handler(req: httpx.Request) -> httpx.Response:
        assert req.headers["Authorization"] == "Bearer service" and req.headers["apikey"] == "service"
        path = req.url.path
        if req.method == "POST" and path.startswith("/storage/v1/object/materials/"):
            files[path.removeprefix("/storage/v1/object/materials/")] = req.content
            return httpx.Response(200, json={"Key": "x"})
        if req.method == "GET" and path.startswith("/storage/v1/object/authenticated/materials/"):
            key = path.removeprefix("/storage/v1/object/authenticated/materials/")
            return httpx.Response(200, content=files[key]) if key in files else httpx.Response(400, json={"error": "not_found", "message": "Object not found"})
        if req.method == "DELETE":
            files.pop(path.removeprefix("/storage/v1/object/materials/"), None)
            return httpx.Response(200, json=[])
        return httpx.Response(500)

    store = SupabaseStorage("https://abc.supabase.co/", "service", "materials", client=httpx.Client(transport=httpx.MockTransport(handler)))
    ref = store.save("teacher-a/m1", b"img", "image/png")
    assert store.open(ref) == b"img"
    store.delete(ref)
    with pytest.raises(FileMissingError):
        store.open(ref)


def test_local_storage_refuses_paths_outside_its_folder(tmp_path):
    store = LocalStorage(str(tmp_path))
    with pytest.raises(FileMissingError):
        store.open("../../etc/passwd")


def test_missing_settings_fail_clearly():
    with pytest.raises(RuntimeError, match="B2_KEY_ID"):
        B2Storage("", "", "")
    with pytest.raises(RuntimeError, match="SUPABASE_URL"):
        SupabaseStorage("", "", "")
