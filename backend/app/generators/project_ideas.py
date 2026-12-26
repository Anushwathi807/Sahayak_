from app.gemini_client import generate_structured, image_part
from app.schemas import (
    Language,
    MaterialChecklistItem,
    MaterialSource,
    ProjectIdea,
    ProjectIdeasDraft,
    ProjectIdeasResult,
)

_SYSTEM_INSTRUCTION = """You are Sahayak, an AI teaching assistant for multi-grade classrooms in
rural India. A teacher wants to assign a school project on a topic, sometimes from an uploaded
textbook page, PDF, document or photo. Suggest projects students can actually do.

Rules:
- Write ONLY in the requested language (titles, steps, materials and all other text). Do not mix in
  English unless the requested language is English.
- Pitch each project at its grade: younger grades make, draw, collect and observe; older grades
  measure, compare, survey, record and explain.
- Ground every project in the topic. If source material is given, use its concepts and terms.
- Prefer materials that cost nothing: things already in a school, or things students can bring from
  home or collect in the village (bottles, cardboard, leaves, clay, seeds, newspaper). Only mark an
  item "buy" when it really has to be bought, and keep bought items cheap.
- Make projects safe for children. Never ask for fire, sharp tools without an adult, electricity
  from the mains, or chemicals beyond household ones. Add a safety note when there is any risk.
- Vary the formats across ideas (model, experiment, survey, poster, field visit, role play...)."""

# How the material groups are shown: what is already there first, what costs money last.
SOURCE_ORDER = {MaterialSource.CLASSROOM: 0, MaterialSource.HOME_OR_VILLAGE: 1, MaterialSource.BUY: 2}

_MAX_SOURCE_CHARS = 30_000


def _prompt(topic: str, subject: str, grades: list[int], language: Language, ideas_per_grade: int, notes: str) -> str:
    lines = [
        f"Topic: {topic or '(read it from the attached material)'}",
        f"Subject: {subject or '(infer it from the topic)'}",
        f"Grades: {', '.join(str(g) for g in grades)}",
        f"Ideas per grade: {ideas_per_grade} (give exactly this many for each grade)",
        f"Write in: {language.value}",
    ]
    if notes:
        lines.append(f"Teacher's notes: {notes}")
    return "\n".join(lines)


def _cost(idea) -> int:
    return sum(m.approx_cost_inr or 0 for m in idea.materials if m.source == MaterialSource.BUY)


def _checklist(ideas: list[ProjectIdea]) -> list[MaterialChecklistItem]:
    """Merges the same material across ideas, so it is collected or bought once."""
    merged: dict[tuple[MaterialSource, str], MaterialChecklistItem] = {}
    for idea in ideas:
        for m in idea.materials:
            key = (m.source, m.item.strip().casefold())
            entry = merged.get(key)
            if entry is None:
                entry = merged[key] = MaterialChecklistItem(
                    item=m.item.strip(), source=m.source, used_by=[], quantities=[], approx_cost_inr=None
                )
            if idea.title not in entry.used_by:
                entry.used_by.append(idea.title)
            entry.quantities.append(f"{idea.title}: {m.quantity}")
            if m.source == MaterialSource.BUY and m.approx_cost_inr:
                entry.approx_cost_inr = (entry.approx_cost_inr or 0) + m.approx_cost_inr
    return sorted(merged.values(), key=lambda c: (SOURCE_ORDER[c.source], c.item.casefold()))


def organise(
    draft: ProjectIdeasDraft, *, topic: str, subject: str, grades: list[int], language: Language, ideas_per_grade: int
) -> ProjectIdeasResult:
    """Our code, not the model, decides what is kept and in which order: only the requested grades,
    at most ideas_per_grade each, cheapest first within a grade, and materials grouped by source."""
    wanted = set(grades)
    per_grade: dict[int, list[ProjectIdea]] = {g: [] for g in grades}
    for raw in draft.ideas:
        if raw.grade not in wanted or not raw.title.strip():
            continue
        materials = sorted(
            [m for m in raw.materials if m.item.strip()],
            key=lambda m: (SOURCE_ORDER[m.source], m.item.casefold()),
        )
        for m in materials:
            if m.source != MaterialSource.BUY:
                m.approx_cost_inr = None  # free items carry no cost, whatever the model said
        idea = ProjectIdea(**{**raw.model_dump(), "materials": [m.model_dump() for m in materials]}, estimated_cost_inr=0)
        idea.estimated_cost_inr = _cost(idea)
        per_grade[raw.grade].append(idea)

    ideas: list[ProjectIdea] = []
    for g in sorted(per_grade):
        ideas.extend(sorted(per_grade[g], key=lambda i: i.estimated_cost_inr)[:ideas_per_grade])

    return ProjectIdeasResult(
        topic=topic,
        subject=subject,
        language=language,
        grades=sorted(grades),
        topic_summary=draft.topic_summary,
        ideas=ideas,
        materials=_checklist(ideas),
    )


def generate_project_ideas(
    *,
    topic: str,
    subject: str,
    grades: list[int],
    language: Language,
    ideas_per_grade: int = 3,
    notes: str = "",
    file_bytes: bytes | None = None,
    mime_type: str | None = None,
    source_text: str | None = None,
) -> ProjectIdeasResult:
    """One Gemini call covers every grade, to stay frugal with the free daily quota. Source material
    is either a file Gemini reads natively (image or PDF) or text already extracted from a document."""
    prompt = _prompt(topic, subject, grades, language, ideas_per_grade, notes)
    if file_bytes is not None and mime_type:
        contents: str | list = [f"{prompt}\n\nSource material is attached.", image_part(file_bytes, mime_type)]
    elif source_text:
        contents = f"{prompt}\n\nSource material:\n{source_text[:_MAX_SOURCE_CHARS]}"
    else:
        contents = prompt

    draft = generate_structured(contents=contents, system_instruction=_SYSTEM_INSTRUCTION, schema=ProjectIdeasDraft)
    return organise(draft, topic=topic, subject=subject, grades=grades, language=language, ideas_per_grade=ideas_per_grade)
