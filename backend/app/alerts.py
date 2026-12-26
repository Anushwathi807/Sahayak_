"""Emails the developer when an API key in .env stops working, so it can be replaced.

Two problems are reported:
- "quota": the key works but its allowance is used up (HTTP 429, or 402 for Pollinations).
- "invalid_key": the key was rejected (HTTP 401/403, or Google's "API key not valid").

The first failure sends the email straight away. Further failures of the same kind from the same
provider within ALERT_COOLDOWN_MINUTES are only logged, so one bad hour does not send hundreds of
emails. Set ALERT_COOLDOWN_MINUTES=0 to email on every single failure.

The email never contains a key: only the provider, the problem, the time and the provider's reply.
"""

import logging
import smtplib
import threading
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage

from app import config

logger = logging.getLogger("sahayak.alerts")

QUOTA = "quota"
INVALID_KEY = "invalid_key"

# Which .env variable the developer has to replace for each provider.
_ENV_VARIABLE = {
    "Gemini": "GEMINI_API_KEY",
    "Cloudflare": "CLOUDFLARE_API_TOKEN",
    "Pollinations": "POLLINATIONS_API_KEY",
}

_last_sent: dict[tuple[str, str], datetime] = {}
_lock = threading.Lock()


def classify(status_code: int | None, message: str = "") -> str | None:
    """Returns QUOTA, INVALID_KEY or None (a problem a new key would not fix)."""
    if status_code in (429, 402):
        return QUOTA
    if status_code in (401, 403):
        return INVALID_KEY
    if status_code == 400 and "api key" in message.lower():
        return INVALID_KEY  # Google answers a bad key with 400 "API key not valid"
    return None


def _redact(text: str) -> str:
    for secret in (
        config.GEMINI_API_KEY,
        config.CLOUDFLARE_API_TOKEN,
        config.POLLINATIONS_API_KEY,
        config.SMTP_PASSWORD,
    ):
        if secret:
            text = text.replace(secret, "[hidden]")
    return text[:1500]


def _build_email(provider: str, kind: str, detail: str, when: datetime) -> EmailMessage:
    variable = _ENV_VARIABLE.get(provider, "the provider's key")
    if kind == QUOTA:
        problem = "Usage limit reached"
        action = (
            f"The key in {variable} has used up its allowance. Free allowances usually reset "
            "daily. If it is needed sooner, put a key from a different account or project in "
            f"backend/.env ({variable}) and restart the backend. A second key from the same "
            "Google Cloud project shares the same limit and will not help."
        )
    else:
        problem = "API key rejected"
        action = (
            f"The key in {variable} was refused (expired, revoked or mistyped). Create a new key, "
            f"put it in backend/.env ({variable}) and restart the backend."
        )

    msg = EmailMessage()
    msg["Subject"] = f"[Sahayak ticket] {provider}: {problem}"
    msg["From"] = config.SMTP_USER
    msg["To"] = config.ALERT_EMAIL_TO
    msg.set_content(
        f"Provider: {provider}\n"
        f"Problem:  {problem}\n"
        f"Time:     {when.strftime('%Y-%m-%d %H:%M:%S UTC')}\n\n"
        f"What to do:\n{action}\n\n"
        f"Provider's reply:\n{_redact(detail) or '(none)'}\n"
    )
    return msg


def _send(msg: EmailMessage) -> None:
    try:
        with smtplib.SMTP_SSL(config.SMTP_HOST, config.SMTP_PORT, timeout=15) as smtp:
            smtp.login(config.SMTP_USER, config.SMTP_PASSWORD)
            smtp.send_message(msg)
        logger.info("Key alert emailed: %s", msg["Subject"])
    except (smtplib.SMTPException, OSError) as exc:
        logger.error("Could not email key alert %r: %s", msg["Subject"], exc)


def report_key_problem(provider: str, kind: str, detail: str = "") -> bool:
    """Records the problem and emails the developer unless the same alert went out within the
    cooldown. Returns True if an email was started. Never raises."""
    now = datetime.now(timezone.utc)
    logger.warning("%s key problem (%s): %s", provider, kind, _redact(detail)[:300])

    if not (config.ALERT_EMAIL_TO and config.SMTP_USER and config.SMTP_PASSWORD):
        logger.warning("Key alert not emailed: ALERT_EMAIL_TO / SMTP_USER / SMTP_PASSWORD not set.")
        return False

    key = (provider, kind)
    with _lock:
        last = _last_sent.get(key)
        cooldown = timedelta(minutes=config.ALERT_COOLDOWN_MINUTES)
        if last and now - last < cooldown:
            return False
        _last_sent[key] = now

    # Send in the background so the teacher's request is not held up by the mail server.
    threading.Thread(target=_send, args=(_build_email(provider, kind, detail, now),), daemon=True).start()
    return True
