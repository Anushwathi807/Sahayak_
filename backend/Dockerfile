# Sahayak API - for Render, Cloud Run or any Docker host.
# Pinned to Debian bookworm: newer Debian renamed some of the PDF libraries below.
FROM python:3.12-slim-bookworm

# C libraries behind WeasyPrint (PDF export) and CairoSVG, plus Noto fonts so Hindi, Marathi
# and Tamil text renders in exported PDFs (see SETUP.md, section 3).
RUN apt-get update && apt-get install -y --no-install-recommends \
        libpango-1.0-0 libpangoft2-1.0-0 libglib2.0-0 libharfbuzz0b libharfbuzz-subset0 libfontconfig1 \
        libcairo2 libgdk-pixbuf-2.0-0 fonts-noto-core \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app

# Logs appear in the host's log view straight away.
ENV PYTHONUNBUFFERED=1

# Render and Cloud Run set PORT; 8080 is the default elsewhere. The host's proxy sits in front,
# so its forwarded headers are trusted for the real client address and https scheme.
ENV PORT=8080
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT} --proxy-headers --forwarded-allow-ips='*'"]
