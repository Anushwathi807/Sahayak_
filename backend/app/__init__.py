import logging

# Sahayak's own messages (warnings, failed Gemini calls, storage problems) with their level, so
# they stand out in the host's log view next to uvicorn's request lines.
logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(name)s: %(message)s")
# Libraries that log every step or request at INFO; only their problems are worth showing.
for _noisy in ("weasyprint", "fontTools", "httpx", "httpcore", "google_genai", "urllib3"):
    logging.getLogger(_noisy).setLevel(logging.WARNING)
