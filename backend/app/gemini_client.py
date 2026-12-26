import time
from typing import TypeVar

from google import genai
from google.genai import errors, types
from pydantic import BaseModel

from app.alerts import QUOTA, classify, report_key_problem
from app.config import GEMINI_API_KEY, GEMINI_MODEL

_client = genai.Client(api_key=GEMINI_API_KEY)

_MAX_RETRIES = 2
_RETRY_DELAYS_SECONDS = [2, 5]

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


def image_part(data: bytes, mime_type: str) -> types.Part:
    return types.Part.from_bytes(data=data, mime_type=mime_type)


def generate_structured(
    *,
    contents: str | list,
    system_instruction: str,
    schema: type[T],
) -> T:
    last_error: errors.ServerError | None = None

    for attempt in range(_MAX_RETRIES + 1):
        try:
            response = _client.models.generate_content(
                model=GEMINI_MODEL,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=system_instruction,
                    response_mime_type="application/json",
                    response_schema=schema,
                ),
            )
            return schema.model_validate_json(response.text)
        except errors.ServerError as exc:
            # Transient issue on Google's side (e.g. 503 "high demand") - worth retrying.
            last_error = exc
            if attempt < _MAX_RETRIES:
                time.sleep(_RETRY_DELAYS_SECONDS[attempt])
        except errors.ClientError as exc:
            # Retrying will not help a spent or rejected key: alert the developer instead.
            check_key_error(exc)
            raise

    raise GeminiUnavailableError(
        "Gemini is temporarily unavailable, please try again in a moment."
    ) from last_error
