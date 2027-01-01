import re
import threading
import time
from typing import TypeVar

from google import genai
from google.genai import errors, types
from pydantic import BaseModel, ValidationError

from app.alerts import QUOTA, classify, report_key_problem
from app.config import FALLBACK_MODELS, GEMINI_API_KEY, GEMINI_CONCURRENCY, GEMINI_MODEL, TRANSCRIBE_MODEL, TTS_MODEL

_client = genai.Client(api_key=GEMINI_API_KEY)

_MAX_RETRIES = 2
_RETRY_DELAYS_SECONDS = [2, 5]
# A per-minute rate limit clears by itself: wait it out (Google says how long) a few times.
_RATE_LIMIT_RETRIES = 3
_RATE_LIMIT_MAX_WAIT_SECONDS = 30

# Requests from parallel work (one worksheet section, one grade of a plan) share this gate, so a
# big job never bursts past the free tier's per-minute limit.
_gate = threading.BoundedSemaphore(GEMINI_CONCURRENCY)

T = TypeVar("T", bound=BaseModel)


class GeminiUnavailableError(Exception):
    """Gemini kept failing with a server-side error after all retries, or its key stopped working."""


def check_key_error(exc: errors.ClientError) -> None:
    """If the error means the API key ran out or was rejected, alert the developer and raise a
    message the teacher can understand. Other client errors are left to the caller."""
    kind = classify(exc.code, str(exc))
    if kind is None:
        return
    report_key_problem("Gemini", kind, str(exc))
    if kind == QUOTA:
        raise GeminiUnavailableError(
            "Sahayak has reached its AI usage limit for now. The developer has been notified - "
            "please try again later."
        ) from exc
    raise GeminiUnavailableError(
        "Sahayak's AI service is not available right now. The developer has been notified."
    ) from exc


def _rate_limit_wait(exc: errors.ClientError) -> float | None:
    """Seconds to wait if this 429 is a short per-minute limit; None if the daily quota is spent
    (or Google gives no hint), which waiting a few seconds would not fix."""
    if exc.code != 429:
        return None
    text = str(exc)
    if re.search(r"per_?day|PerDay", text, re.IGNORECASE):
        return None
    match = re.search(r"retry(?:Delay)?[^0-9]{0,20}(\d+(?:\.\d+)?)\s*s", text, re.IGNORECASE)
    if match:
        return min(float(match.group(1)) + 1, _RATE_LIMIT_MAX_WAIT_SECONDS)
    if re.search(r"per_?minute|PerMinute", text, re.IGNORECASE):
        return 15.0
    return None


def image_part(data: bytes, mime_type: str) -> types.Part:
    return types.Part.from_bytes(data=data, mime_type=mime_type)


# Gemini takes files up to about 20 MB inside a request; bigger ones go through its Files API.
_INLINE_LIMIT = 15 * 1024 * 1024


class large_file_part:  # noqa: N801 - used as a context manager, reads like a function
    """A Gemini content part for a file of any size up to 50 MB. Big files are uploaded to the
    Files API for the duration of the `with` block and deleted afterwards."""

    def __init__(self, data: bytes, mime_type: str):
        self.data, self.mime_type, self._uploaded = data, mime_type, None

    def __enter__(self):
        if len(self.data) <= _INLINE_LIMIT:
            return image_part(self.data, self.mime_type)
        import io

        try:
            f = _client.files.upload(file=io.BytesIO(self.data), config=types.UploadFileConfig(mime_type=self.mime_type))
            deadline = time.monotonic() + 120
            while f.state and f.state.name == "PROCESSING" and time.monotonic() < deadline:
                time.sleep(2)
                f = _client.files.get(name=f.name)
        except errors.APIError as exc:
            check_key_error(exc)
            raise GeminiUnavailableError("Sahayak could not upload this file to read it. Please try again.") from exc
        if f.state and f.state.name == "FAILED":
            raise ValueError("Sahayak could not open this file. Check that it is not damaged or password-protected.")
        self._uploaded = f
        return f

    def __exit__(self, *exc):
        if self._uploaded is not None:
            try:
                _client.files.delete(name=self._uploaded.name)
            except Exception:  # cleanup only; Gemini removes files after 48 hours anyway
                pass
        return False


def _call_one(model: str, contents, config: types.GenerateContentConfig):
    """One model with the shared retry policy: server errors and per-minute limits are retried,
    a spent or rejected key alerts the developer at once."""
    last_error: Exception | None = None
    server_tries = 0
    rate_tries = 0
    while True:
        try:
            with _gate:
                return _client.models.generate_content(model=model, contents=contents, config=config)
        except errors.ServerError as exc:
            # Transient issue on Google's side (e.g. 503 "high demand") - worth retrying.
            last_error = exc
            if server_tries >= _MAX_RETRIES:
                break
            time.sleep(_RETRY_DELAYS_SECONDS[server_tries])
            server_tries += 1
        except errors.ClientError as exc:
            if exc.code == 404:
                raise _ModelMissing() from exc
            wait = _rate_limit_wait(exc)
            if wait is not None and rate_tries < _RATE_LIMIT_RETRIES:
                rate_tries += 1
                time.sleep(wait)
                continue
            # Retrying will not help a spent or rejected key: alert the developer instead.
            check_key_error(exc)
            raise
    raise _Overloaded() from last_error


class _Overloaded(Exception):
    pass


class _ModelMissing(Exception):
    pass


def _call(model: str, contents, config: types.GenerateContentConfig, *, fallbacks: bool = True):
    """Asks `model`; when Google keeps answering "high demand" for it, asks the next model in
    FALLBACK_MODELS instead of giving the teacher a "server busy" error."""
    chain = [model] + ([m for m in FALLBACK_MODELS if m != model] if fallbacks else [])
    last: Exception | None = None
    for name in chain:
        try:
            return _call_one(name, contents, config)
        except (_Overloaded, _ModelMissing) as exc:
            last = exc
    raise GeminiUnavailableError(
        "Google's AI service is very busy right now. Please try again in a minute."
    ) from last


def generate_structured(
    *,
    contents: str | list,
    system_instruction: str,
    schema: type[T],
    model: str | None = None,
    temperature: float | None = None,
    timeout_seconds: float | None = None,
    fallbacks: bool = True,
) -> T:
    config = types.GenerateContentConfig(
        system_instruction=system_instruction,
        response_mime_type="application/json",
        response_schema=schema,
        temperature=temperature,
        http_options=types.HttpOptions(timeout=int(timeout_seconds * 1000)) if timeout_seconds else None,
    )
    # A reply cut short or not matching the schema is rare and random: ask again before giving up.
    for attempt in range(_MAX_RETRIES + 1):
        response = _call(model or GEMINI_MODEL, contents, config, fallbacks=fallbacks)
        try:
            return schema.model_validate_json(response.text or "")
        except (ValidationError, ValueError):
            if attempt == _MAX_RETRIES:
                raise GeminiUnavailableError(
                    "Sahayak could not finish this answer. Please try again."
                ) from None
    raise AssertionError("unreachable")


_TTS_LANGUAGE_CODES = {"English": "en-IN", "Hindi": "hi-IN", "Marathi": "mr-IN", "Tamil": "ta-IN"}


def synthesize_speech(text: str, language: str) -> tuple[bytes, str]:
    """Spoken audio for text, for devices with no voice installed for the language."""
    config = types.GenerateContentConfig(
        response_modalities=["AUDIO"],
        speech_config=types.SpeechConfig(language_code=_TTS_LANGUAGE_CODES.get(language, "en-IN")),
    )
    response = _call(TTS_MODEL, text, config, fallbacks=False)
    for part in response.candidates[0].content.parts:
        if part.inline_data and part.inline_data.data:
            data, mime = part.inline_data.data, part.inline_data.mime_type or "audio/wav"
            if "pcm" in mime or "L16" in mime:
                data, mime = _pcm_to_wav(data), "audio/wav"
            return data, mime
    raise GeminiUnavailableError("Sahayak could not read this aloud. Please try again.")


def _pcm_to_wav(pcm: bytes, rate: int = 24000) -> bytes:
    import io
    import wave

    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(pcm)
    return buf.getvalue()


def transcribe(audio: bytes, mime_type: str, language: str) -> str:
    """The words spoken in a short voice request, in the language's own script."""
    prompt = (
        f"Transcribe this {language} speech exactly, in {language} script "
        "(English words may stay in English). Return only the spoken words, no notes. "
        "If nothing is said, return an empty string."
    )
    response = _call(TRANSCRIBE_MODEL, [image_part(audio, mime_type), prompt], types.GenerateContentConfig(), fallbacks=False)
    return (response.text or "").strip()
