"""Where teachers' uploaded Library files live, chosen with FILE_STORAGE:

- "local"    (default) files under UPLOAD_DIR on this machine. For development only: free hosts
             wipe their disk on every restart and deploy.
- "b2"       Backblaze B2 (10 GB free, no card). Needs B2_KEY_ID, B2_APPLICATION_KEY, B2_BUCKET.
- "supabase" Supabase Storage (1 GB free, no card). Needs SUPABASE_URL, SUPABASE_SERVICE_KEY and
             SUPABASE_BUCKET.

Every backend stores a file under a key ("<teacher>/<material>") and returns a reference string
that is saved with the material; open() and delete() take that reference back. Only plain HTTPS
calls through httpx are used, so no cloud SDK is needed.
"""

import hashlib
import threading
import time
from pathlib import Path
from urllib.parse import quote

import httpx

from app import config


class StorageError(Exception):
    """The storage service failed; the teacher can try again."""


class StorageQuotaError(StorageError):
    """A free allowance ran out (for B2, the daily download allowance)."""


class FileMissingError(StorageError):
    """The file is not in storage any more."""


_TIMEOUT = httpx.Timeout(120.0, connect=15.0)


class LocalStorage:
    name = "local"

    def __init__(self, root: str):
        self.root = Path(root)

    def _path(self, ref: str) -> Path:
        path = (self.root / ref).resolve()
        if self.root.resolve() not in path.parents:
            raise FileMissingError("Bad file reference")
        return path

    def save(self, key: str, data: bytes, mime: str) -> str:
        path = self._path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        return key

    def open(self, ref: str) -> bytes:
        path = self._path(ref)
        if not path.exists():
            raise FileMissingError("File not found")
        return path.read_bytes()

    def delete(self, ref: str) -> None:
        self._path(ref).unlink(missing_ok=True)

    def ping(self) -> None:
        return None


class B2Storage:
    """Backblaze B2 through its native API (v3)."""

    name = "b2"
    _AUTH_URL = "https://api.backblazeb2.com/b2api/v3/b2_authorize_account"

    def __init__(self, key_id: str, app_key: str, bucket: str, client: httpx.Client | None = None):
        if not (key_id and app_key and bucket):
            raise RuntimeError("FILE_STORAGE=b2 needs B2_KEY_ID, B2_APPLICATION_KEY and B2_BUCKET.")
        self.key_id, self.app_key, self.bucket = key_id, app_key, bucket
        self.http = client or httpx.Client(timeout=_TIMEOUT)
        self._auth: dict | None = None
        self._lock = threading.Lock()

    def _authorize(self, force: bool = False) -> dict:
        with self._lock:
            # Tokens last 24 hours; renew well before that.
            if self._auth and not force and time.time() - self._auth["at"] < 20 * 3600:
                return self._auth
            r = self.http.get(self._AUTH_URL, auth=(self.key_id, self.app_key))
            if r.status_code != 200:
                raise StorageError(f"Backblaze sign-in failed ({r.status_code}). Check B2_KEY_ID and B2_APPLICATION_KEY.")
            body = r.json()
            api = body["apiInfo"]["storageApi"]
            bucket_id = api.get("bucketId") if api.get("bucketName") == self.bucket else None
            if not bucket_id:
                lb = self.http.post(
                    f"{api['apiUrl']}/b2api/v3/b2_list_buckets",
                    headers={"Authorization": body["authorizationToken"]},
                    json={"accountId": body["accountId"], "bucketName": self.bucket},
                )
                buckets = lb.json().get("buckets", []) if lb.status_code == 200 else []
                if not buckets:
                    raise StorageError(f"Backblaze bucket '{self.bucket}' was not found for this key.")
                bucket_id = buckets[0]["bucketId"]
            self._auth = {
                "at": time.time(),
                "token": body["authorizationToken"],
                "api": api["apiUrl"],
                "download": api["downloadUrl"],
                "bucket_id": bucket_id,
            }
            return self._auth

    def _call(self, fn):
        """Runs fn(auth); signs in again once if the token has expired."""
        r = fn(self._authorize())
        if r.status_code == 401:
            r = fn(self._authorize(force=True))
        return r

    @staticmethod
    def _error(r: httpx.Response, action: str) -> StorageError:
        try:
            code = r.json().get("code", "")
        except ValueError:
            code = ""
        if code in ("download_cap_exceeded", "transaction_cap_exceeded", "storage_cap_exceeded", "cap_exceeded"):
            return StorageQuotaError(code)
        if r.status_code == 404 or code == "file_not_present":
            return FileMissingError("File not found")
        return StorageError(f"Backblaze could not {action} the file ({r.status_code} {code}).")

    def save(self, key: str, data: bytes, mime: str) -> str:
        def get_url(auth):
            return self.http.post(
                f"{auth['api']}/b2api/v3/b2_get_upload_url",
                headers={"Authorization": auth["token"]},
                json={"bucketId": auth["bucket_id"]},
            )

        r = self._call(get_url)
        if r.status_code != 200:
            raise self._error(r, "store")
        up = r.json()
        r = self.http.post(
            up["uploadUrl"],
            content=data,
            headers={
                "Authorization": up["authorizationToken"],
                "X-Bz-File-Name": quote(key, safe="/"),
                "Content-Type": mime or "b2/x-auto",
                "X-Bz-Content-Sha1": hashlib.sha1(data).hexdigest(),  # noqa: S324 - B2's integrity check
            },
        )
        if r.status_code != 200:
            raise self._error(r, "store")
        body = r.json()
        # Both are needed: downloads go by name, deleting goes by the version id.
        return f"{body['fileId']}|{key}"

    def open(self, ref: str) -> bytes:
        _, key = ref.split("|", 1)
        r = self._call(
            lambda auth: self.http.get(
                f"{auth['download']}/file/{quote(self.bucket)}/{quote(key, safe='/')}",
                headers={"Authorization": auth["token"]},
            )
        )
        if r.status_code != 200:
            raise self._error(r, "open")
        return r.content

    def delete(self, ref: str) -> None:
        file_id, key = ref.split("|", 1)
        r = self._call(
            lambda auth: self.http.post(
                f"{auth['api']}/b2api/v3/b2_delete_file_version",
                headers={"Authorization": auth["token"]},
                json={"fileName": key, "fileId": file_id},
            )
        )
        if r.status_code not in (200, 400, 404):  # already gone is fine
            raise self._error(r, "delete")

    def ping(self) -> None:
        self._authorize()


class SupabaseStorage:
    """Supabase Storage through its REST API, with the service-role key (server side only)."""

    name = "supabase"

    def __init__(self, url: str, service_key: str, bucket: str, client: httpx.Client | None = None):
        if not (url and service_key and bucket):
            raise RuntimeError("FILE_STORAGE=supabase needs SUPABASE_URL, SUPABASE_SERVICE_KEY and SUPABASE_BUCKET.")
        self.base = url.rstrip("/") + "/storage/v1"
        self.bucket = bucket
        self.headers = {"Authorization": f"Bearer {service_key}", "apikey": service_key}
        self.http = client or httpx.Client(timeout=_TIMEOUT)

    def _url(self, key: str, *, authenticated: bool = False) -> str:
        middle = "object/authenticated" if authenticated else "object"
        return f"{self.base}/{middle}/{quote(self.bucket)}/{quote(key, safe='/')}"

    @staticmethod
    def _error(r: httpx.Response, action: str) -> StorageError:
        text = r.text[:200]
        if r.status_code == 404 or "not_found" in text or "Object not found" in text:
            return FileMissingError("File not found")
        if r.status_code in (402, 429) or "quota" in text.lower() or "exceeded" in text.lower():
            return StorageQuotaError(text)
        return StorageError(f"Supabase could not {action} the file ({r.status_code}).")

    def save(self, key: str, data: bytes, mime: str) -> str:
        r = self.http.post(
            self._url(key),
            content=data,
            headers={**self.headers, "Content-Type": mime or "application/octet-stream", "x-upsert": "true"},
        )
        if r.status_code not in (200, 201):
            raise self._error(r, "store")
        return key

    def open(self, ref: str) -> bytes:
        r = self.http.get(self._url(ref, authenticated=True), headers=self.headers)
        if r.status_code != 200:
            raise self._error(r, "open")
        return r.content

    def delete(self, ref: str) -> None:
        r = self.http.delete(self._url(ref), headers=self.headers)
        if r.status_code not in (200, 204, 400, 404):
            raise self._error(r, "delete")

    def ping(self) -> None:
        # Any API call counts as activity, so a free project that is pinged is never paused.
        self.http.get(f"{self.base}/bucket/{quote(self.bucket)}", headers=self.headers)


_storage = None
_storage_lock = threading.Lock()


def get_storage():
    global _storage
    with _storage_lock:
        if _storage is None:
            kind = config.FILE_STORAGE
            if kind == "b2":
                _storage = B2Storage(config.B2_KEY_ID, config.B2_APPLICATION_KEY, config.B2_BUCKET)
            elif kind == "supabase":
                _storage = SupabaseStorage(config.SUPABASE_URL, config.SUPABASE_SERVICE_KEY, config.SUPABASE_BUCKET)
            elif kind == "local":
                _storage = LocalStorage(config.UPLOAD_DIR)
            else:
                raise RuntimeError(f"Unknown FILE_STORAGE '{kind}'. Use local, b2 or supabase.")
        return _storage


def set_storage(storage) -> None:
    """For tests."""
    global _storage
    with _storage_lock:
        _storage = storage
