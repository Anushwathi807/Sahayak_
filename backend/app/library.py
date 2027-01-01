"""The teacher's own teaching materials, kept in folders (usually one per subject).

A material is something the teacher brought: a photo of a textbook page, a PDF, a Word, Excel or
text file, or typed notes. We keep its text, a short description of what it contains, and the
original file itself (in the storage chosen by FILE_STORAGE, see file_storage.py) so the teacher
can open it again.
Materials can be renamed, edited,
moved between folders and deleted, and one material or a whole folder can be the source for a
worksheet. Deleting a folder never deletes its materials unless the teacher asks for that; they
move to "Not in a folder" instead.
"""

import logging
import re
import time

from app.file_storage import FileMissingError, StorageError, get_storage
from app.firestore_client import db
from app.roster import NotFoundError

_FOLDERS = "material_folders"
_MATERIALS = "materials"
_MAX_TEXT = 200_000  # characters; Firestore documents max out at 1 MiB
_WORKSHEET_SOURCE_CHARS = 8000  # what a worksheet prompt can usefully read


def _now() -> int:
    return int(time.time() * 1000)


def _owned(collection: str, doc_id: str, teacher_uid: str):
    doc = db.collection(collection).document(doc_id).get()
    if not doc.exists or doc.get("teacher_uid") != teacher_uid:
        raise NotFoundError("Not found")
    return doc


def _folder_out(doc, count: int) -> dict:
    d = doc.to_dict()
    return {"id": doc.id, "name": d["name"], "subject": d.get("subject", ""), "materials": count, "created_at": d.get("created_at")}


def _material_out(doc, with_text: bool = False) -> dict:
    d = doc.to_dict()
    out = {
        "id": doc.id,
        "title": d["title"],
        "folder_id": d.get("folder_id"),
        "subject": d.get("subject", ""),
        "language": d.get("language", ""),
        "source": d.get("source", "text"),
        "topics": d.get("topics", []),
        "summary": d.get("summary", ""),
        "file_name": d.get("file_name", ""),
        "file_type": d.get("file_type", ""),
        "file_size": d.get("file_size", 0),
        "characters": len(d.get("text", "")),
        "created_at": d.get("created_at"),
        "updated_at": d.get("updated_at"),
    }
    if with_text:
        out["text"] = d.get("text", "")
    return out


# ---- original files ----


_log = logging.getLogger("sahayak")


def _safe(value: str) -> str:
    return re.sub(r"[^A-Za-z0-9_-]", "_", value)


def _file_ref(teacher_uid: str, material_id: str, d: dict) -> str:
    # Files saved before references were stored sit at "<teacher>/<material>" on local disk.
    return d.get("file_ref") or f"{_safe(teacher_uid)}/{_safe(material_id)}"


def _remove_file(teacher_uid: str, material_id: str, d: dict) -> None:
    if not d.get("file_type"):
        return
    try:
        get_storage().delete(_file_ref(teacher_uid, material_id, d))
    except StorageError:
        # The material is already gone; an orphaned file only costs space, never data.
        _log.exception("Could not delete the stored file of material %s", material_id)


def save_file(teacher_uid: str, material_id: str, data: bytes, *, name: str, mime: str) -> None:
    ref = get_storage().save(f"{_safe(teacher_uid)}/{_safe(material_id)}", data, mime)
    db.collection(_MATERIALS).document(material_id).update(
        {"file_name": name[:200], "file_type": mime, "file_size": len(data), "file_ref": ref}
    )


def material_file(teacher_uid: str, material_id: str) -> tuple[bytes, str, str]:
    """(bytes, mime type, original name) of a material's uploaded file."""
    d = _owned(_MATERIALS, material_id, teacher_uid).to_dict()
    if not d.get("file_type"):
        raise NotFoundError("This material has no uploaded file.")
    try:
        data = get_storage().open(_file_ref(teacher_uid, material_id, d))
    except FileMissingError as exc:
        raise NotFoundError("The uploaded file is no longer stored.") from exc
    return data, d["file_type"], d.get("file_name") or "material"


def _materials(teacher_uid: str) -> list:
    return list(db.collection(_MATERIALS).where("teacher_uid", "==", teacher_uid).get())


# ---- folders ----


def list_folders(teacher_uid: str) -> list[dict]:
    counts: dict = {}
    for m in _materials(teacher_uid):
        counts[m.get("folder_id")] = counts.get(m.get("folder_id"), 0) + 1
    folders = [_folder_out(f, counts.get(f.id, 0)) for f in db.collection(_FOLDERS).where("teacher_uid", "==", teacher_uid).get()]
    folders.sort(key=lambda f: f["name"].casefold())
    return folders


def create_folder(teacher_uid: str, name: str, subject: str = "") -> dict:
    name = name.strip()
    if any(f["name"].casefold() == name.casefold() for f in list_folders(teacher_uid)):
        raise ValueError(f"You already have a folder called '{name}'.")
    data = {"teacher_uid": teacher_uid, "name": name, "subject": subject.strip() or name, "created_at": _now()}
    _, ref = db.collection(_FOLDERS).add(data)
    return {"id": ref.id, "name": name, "subject": data["subject"], "materials": 0, "created_at": data["created_at"]}


def rename_folder(teacher_uid: str, folder_id: str, name: str) -> dict:
    doc = _owned(_FOLDERS, folder_id, teacher_uid)
    name = name.strip()
    if any(f["name"].casefold() == name.casefold() and f["id"] != folder_id for f in list_folders(teacher_uid)):
        raise ValueError(f"You already have a folder called '{name}'.")
    doc.reference.update({"name": name})
    count = sum(1 for m in _materials(teacher_uid) if m.get("folder_id") == folder_id)
    return {**_folder_out(doc, count), "name": name}


def delete_folder(teacher_uid: str, folder_id: str, delete_materials: bool = False) -> None:
    doc = _owned(_FOLDERS, folder_id, teacher_uid)
    for m in _materials(teacher_uid):
        if m.get("folder_id") == folder_id:
            if delete_materials:
                m.reference.delete()
                _remove_file(teacher_uid, m.id, m.to_dict())
            else:
                m.reference.update({"folder_id": None})
    doc.reference.delete()


# ---- materials ----


def list_materials(teacher_uid: str, folder_id: str | None = None, unfiled: bool = False) -> list[dict]:
    items = []
    for m in _materials(teacher_uid):
        if unfiled and m.get("folder_id"):
            continue
        if folder_id and m.get("folder_id") != folder_id:
            continue
        items.append(_material_out(m))
    items.sort(key=lambda m: m.get("updated_at") or m.get("created_at") or 0, reverse=True)
    return items


def get_material(teacher_uid: str, material_id: str) -> dict:
    return _material_out(_owned(_MATERIALS, material_id, teacher_uid), with_text=True)


def create_material(
    teacher_uid: str,
    *,
    title: str,
    text: str,
    folder_id: str | None = None,
    subject: str = "",
    language: str = "",
    source: str = "text",
    topics: list[str] | None = None,
    summary: str = "",
) -> dict:
    if folder_id:
        folder = _owned(_FOLDERS, folder_id, teacher_uid).to_dict()
        subject = subject or folder.get("subject") or ""
    text = (text or "").strip()
    if not text:
        raise ValueError("This material has no text to save.")
    now = _now()
    data = {
        "teacher_uid": teacher_uid,
        "title": title.strip()[:200] or "Untitled material",
        "text": text[:_MAX_TEXT],
        "folder_id": folder_id or None,
        "subject": subject.strip(),
        "language": language,
        "source": source,
        "topics": (topics or [])[:20],
        "summary": summary.strip()[:1000],
        "created_at": now,
        "updated_at": now,
    }
    _, ref = db.collection(_MATERIALS).add(data)

    class _Saved:  # shape _material_out expects, without reading the document back
        id = ref.id

        @staticmethod
        def to_dict():
            return data

    return _material_out(_Saved)


def update_material(teacher_uid: str, material_id: str, *, title=None, text=None, folder_id=..., subject=None) -> dict:
    doc = _owned(_MATERIALS, material_id, teacher_uid)
    changes: dict = {}
    if title is not None:
        changes["title"] = title.strip()[:200] or "Untitled material"
    if text is not None:
        if not text.strip():
            raise ValueError("A material needs some text. Delete it instead.")
        changes["text"] = text.strip()[:_MAX_TEXT]
    if subject is not None:
        changes["subject"] = subject.strip()
    if folder_id is not ...:
        if folder_id:
            _owned(_FOLDERS, folder_id, teacher_uid)
        changes["folder_id"] = folder_id or None
    if changes:
        changes["updated_at"] = _now()
        doc.reference.update(changes)
    return get_material(teacher_uid, material_id)


def delete_material(teacher_uid: str, material_id: str) -> None:
    doc = _owned(_MATERIALS, material_id, teacher_uid)
    doc.reference.delete()
    _remove_file(teacher_uid, material_id, doc.to_dict())


def worksheet_source(teacher_uid: str, material_ids: list[str], folder_id: str | None) -> dict:
    """Subject, topics and the text a worksheet should be built from, for chosen materials or a
    whole folder. Plain assembly, no AI: the worksheet generator reads the text itself."""
    if folder_id:
        folder = _owned(_FOLDERS, folder_id, teacher_uid).to_dict()
        docs = [m.to_dict() for m in _materials(teacher_uid) if m.get("folder_id") == folder_id]
        default_subject = folder.get("subject") or folder.get("name")
    else:
        docs = [_owned(_MATERIALS, mid, teacher_uid).to_dict() for mid in material_ids]
        default_subject = ""
    if not docs:
        raise ValueError("Choose at least one material with text.")
    docs.sort(key=lambda d: d.get("created_at") or 0)
    topics: list[str] = []
    parts: list[str] = []
    used = 0
    for d in docs:
        for t in d.get("topics") or [d.get("title")]:
            if t and t not in topics:
                topics.append(t)
        chunk = f"{d.get('title')}:\n{d.get('text', '')}".strip()
        room = _WORKSHEET_SOURCE_CHARS - used
        if room <= 200:
            break
        parts.append(chunk[:room])
        used += len(parts[-1])
    subject = default_subject or next((d.get("subject") for d in docs if d.get("subject")), "") or "General"
    return {
        "subject": subject,
        "topics": topics[:8],
        "summary": "\n\n".join(parts),
        "materials": [d.get("title") for d in docs],
        "trimmed": used >= _WORKSHEET_SOURCE_CHARS - 200,
    }
