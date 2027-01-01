import base64
import json
import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

# Settings pasted into a host's dashboard, or passed by Docker, keep any stray spaces or line
# breaks around them (the .env loader trims them, hosts do not). Trim them all once, here.
for _name, _value in list(os.environ.items()):
    if _value != _value.strip():
        os.environ[_name] = _value.strip()

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
FIREBASE_SERVICE_ACCOUNT_PATH = os.getenv(
    "FIREBASE_SERVICE_ACCOUNT_PATH", "firebase-service-account.json"
)


def _service_account_from_env() -> dict | None:
    """On a host (Render) the service-account key arrives as a setting instead of a file: the
    JSON itself, or the same JSON base64-encoded (easier to paste without line-break trouble)."""
    raw = os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON", "").strip()
    if not raw:
        return None
    if not raw.startswith("{"):
        raw = base64.b64decode(raw).decode("utf-8")
    info = json.loads(raw)
    if info.get("type") != "service_account" or "private_key" not in info:
        raise RuntimeError("FIREBASE_SERVICE_ACCOUNT_JSON is not a Firebase service-account key.")
    return info


FIREBASE_SERVICE_ACCOUNT_INFO = _service_account_from_env()
FIREBASE_PROJECT_ID = os.getenv("FIREBASE_PROJECT_ID", "") or (FIREBASE_SERVICE_ACCOUNT_INFO or {}).get("project_id", "")
EMBEDDING_MODEL = os.getenv("EMBEDDING_MODEL", "gemini-embedding-2")
# Tried in order when the main model answers "high demand" (Google-side overload, 503).
FALLBACK_MODELS = [
    m.strip()
    for m in os.getenv("FALLBACK_MODELS", "gemini-3.1-flash-lite,gemini-2.5-flash-lite,gemini-3.5-flash").split(",")
    if m.strip()
]
# Marking handwriting needs a stronger reader than everyday writing.
MARKING_MODEL = os.getenv("MARKING_MODEL", "gemini-3.5-flash")
# Read-aloud and voice input for languages a device has no voice for.
TTS_MODEL = os.getenv("TTS_MODEL", "gemini-3.8-flash-lite-tts")
TRANSCRIBE_MODEL = os.getenv("TRANSCRIBE_MODEL", "gemini-3.5-transcribe")
# How many AI requests may run at the same time (parallel worksheet sections, plan grades).
GEMINI_CONCURRENCY = int(os.getenv("GEMINI_CONCURRENCY", "4"))

# Illustrations for visual aids come from Cloudflare Workers AI (free daily allowance).
CLOUDFLARE_ACCOUNT_ID = os.getenv("CLOUDFLARE_ACCOUNT_ID", "")
CLOUDFLARE_API_TOKEN = os.getenv("CLOUDFLARE_API_TOKEN", "")
CLOUDFLARE_IMAGE_MODEL = os.getenv("CLOUDFLARE_IMAGE_MODEL", "@cf/black-forest-labs/flux-1-schnell")
# Backup for illustrations once Cloudflare's daily allowance is used up (secret key from enter.pollinations.ai).
POLLINATIONS_API_KEY = os.getenv("POLLINATIONS_API_KEY", "")
POLLINATIONS_IMAGE_MODEL = os.getenv("POLLINATIONS_IMAGE_MODEL", "zimage")

# Frontend addresses allowed to call the API, comma-separated (add your deployed site here).
# 5173 is the React dev server, 4173 the local production preview (npm run preview).
# Browsers send origins without a trailing slash, so "https://x.pages.dev/" would never match.
ALLOWED_ORIGINS = [
    origin.strip().rstrip("/")
    for origin in os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:4173").split(",")
    if origin.strip()
]

# Email the developer when an API key above runs out of quota or is rejected (see app/alerts.py).
# For Gmail, SMTP_PASSWORD must be an App Password (Google Account > Security > App passwords),
# not the normal account password.
ALERT_EMAIL_TO = os.getenv("ALERT_EMAIL_TO", "")
SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.getenv("SMTP_PORT", "465"))
SMTP_USER = os.getenv("SMTP_USER", "")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
# Repeat alerts for the same provider and problem are held back for this long. 0 = email every failure.
ALERT_COOLDOWN_MINUTES = int(os.getenv("ALERT_COOLDOWN_MINUTES", "60"))

# Reuse a finished result when the same request comes again, for this many days (0 = never reuse).
CACHE_TTL_DAYS = int(os.getenv("CACHE_TTL_DAYS", "30"))

# Where teachers' uploaded Library files are kept: local (development), b2 or supabase.
# See app/file_storage.py. Free hosts wipe their disk, so deployments must use b2 or supabase.
FILE_STORAGE = os.getenv("FILE_STORAGE", "local").strip().lower()
UPLOAD_DIR = os.getenv("UPLOAD_DIR", str(Path(__file__).resolve().parent.parent / "uploads"))
B2_KEY_ID = os.getenv("B2_KEY_ID", "")
B2_APPLICATION_KEY = os.getenv("B2_APPLICATION_KEY", "")
B2_BUCKET = os.getenv("B2_BUCKET", "")
SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_SERVICE_KEY = os.getenv("SUPABASE_SERVICE_KEY", "")
SUPABASE_BUCKET = os.getenv("SUPABASE_BUCKET", "materials")

# Render sets RENDER=true. Its disk is wiped on every deploy, so local file storage would lose uploads.
ON_HOST = bool(os.getenv("RENDER"))
