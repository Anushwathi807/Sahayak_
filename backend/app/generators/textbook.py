from app.gemini_client import generate_structured, image_part, large_file_part
from app.schemas import MaterialReading, TextbookPageResult

_SYSTEM_INSTRUCTION = """You are Sahayak, an AI teaching assistant. A teacher has uploaded a page
of educational content (as a photo, scanned PDF, Word document, or spreadsheet). Read it and identify:
- The school subject it covers
- The key concepts/topics taught on this page, as short phrases
- A short plain-English summary of what the page teaches
- A faithful transcription of the page's main text (full_text) - preserve the original wording,
  do not summarize or paraphrase this field

If the content is unclear or doesn't look like educational material, do your best to describe
what you can see."""

_FILE_MIME_TYPES = {"image/jpeg", "image/png", "image/webp", "application/pdf"}


def read_textbook_file(file_bytes: bytes, mime_type: str) -> TextbookPageResult:
    """For file types Gemini can read natively: images and PDFs."""
    if mime_type not in _FILE_MIME_TYPES:
        raise ValueError(f"Unsupported file type: {mime_type}")

    return generate_structured(
        contents=[
            "Read this page and extract the subject, key topics, and a summary.",
            image_part(file_bytes, mime_type),
        ],
        system_instruction=_SYSTEM_INSTRUCTION,
        schema=TextbookPageResult,
    )


def read_textbook_text(extracted_text: str) -> TextbookPageResult:
    """For file types extracted to plain text first: Word docs and Excel sheets."""
    if not extracted_text.strip():
        raise ValueError("No readable text found in this file.")

    result = generate_structured(
        contents=f"Here is the extracted text from the file:\n\n{extracted_text}",
        system_instruction=_SYSTEM_INSTRUCTION,
        schema=TextbookPageResult,
    )
    # The real extracted text is more faithful than anything Gemini could reproduce from it.
    result.full_text = extracted_text
    return result


_MATERIAL_INSTRUCTION = """You are Sahayak, an AI teaching assistant for Indian schools. A teacher has
added a teaching material to their library: a photo of a textbook page, a scanned or digital PDF,
notes, a question paper, or a document. Give:
- subject: the school subject
- topics: up to 6 key topics as short phrases
- summary: 2 or 3 short, plain sentences saying what the material is and what it covers, so the
  teacher recognises it at a glance (for example: "Grade 6 Science textbook chapter on how plants
  make food. Covers photosynthesis, the parts of a leaf and a short activity."). Write the summary
  in English.
- full_text: a faithful transcription of the main text in its original language and script. Do not
  summarise it. For long documents, transcribe at most the first 25,000 characters."""

# What the summary model reads of a long text document; the full text is still stored.
_SUMMARY_SOURCE_CHARS = 30_000


def read_material_file(file_bytes: bytes, mime_type: str) -> MaterialReading:
    """Photos and PDFs of any size up to 50 MB: subject, topics, a short description and the text."""
    if mime_type not in _FILE_MIME_TYPES:
        raise ValueError(f"Unsupported file type: {mime_type}")
    with large_file_part(file_bytes, mime_type) as part:
        return generate_structured(
            contents=["Read this material.", part],
            system_instruction=_MATERIAL_INSTRUCTION,
            schema=MaterialReading,
        )


def describe_material_text(text: str) -> MaterialReading:
    """Word, Excel, text files and typed notes: the text is already exact, so only the
    description is asked for and the original text is kept."""
    if not text.strip():
        raise ValueError("No readable text found in this file.")
    result = generate_structured(
        contents=(
            "Describe this material. For full_text, return an empty string; the original is kept.\n\n"
            + text[:_SUMMARY_SOURCE_CHARS]
        ),
        system_instruction=_MATERIAL_INSTRUCTION,
        schema=MaterialReading,
    )
    result.full_text = text
    return result
