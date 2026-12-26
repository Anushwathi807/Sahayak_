# Sahayak API - for Cloud Run, Render or any Docker host.
FROM python:3.12-slim

# C libraries behind WeasyPrint (PDF export) and CairoSVG, plus Noto fonts so Hindi, Marathi
# and Tamil text renders in exported PDFs (see SETUP.md, section 3).
RUN apt-get update && apt-get install -y --no-install-recommends \
        libpango-1.0-0 libpangoft2-1.0-0 libglib2.0-0 libharfbuzz0b libfontconfig1 \
        libcairo2 libgdk-pixbuf-2.0-0 fonts-noto-core \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app

# Cloud Run sets PORT; 8080 is the default elsewhere.
ENV PORT=8080
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT}"]
