import random

from app.gemini_client import generate_structured
from app.schemas import HyperlocalContentResult, Language
from app.simplify import simplify_if_needed

_SYSTEM_INSTRUCTION = """You are Sahayak, an AI teaching assistant for multi-grade classrooms in
rural India. A teacher has asked you to create hyper-local content (a story, example, or
explanation) to teach a concept.

Rules:
- Write ONLY in the requested language. Do not mix in English unless the requested language is English.
- Use simple words and short sentences suitable for school-age children.
- Use local, culturally relevant context: Indian village life, farmers, festivals, local foods,
  everyday rural situations. Avoid generic or Western references.
- Keep the content focused on teaching the concept the teacher asked about.
- Keep it short enough to read aloud in class in a few minutes."""


# A different starting point each time, so asking again gives a genuinely new story rather
# than a reworded copy. Used only where the teacher did not choose a setting or names.
_SETTINGS = [
    "a fishing village on the coast", "a hill village with terrace farms", "a village beside a river",
    "a small town market", "a farming village at harvest time", "a village school garden",
    "a dairy farm family", "a weaver's household", "a village during the monsoon",
    "a desert village with camels", "a tea garden settlement", "a village fair (mela)",
]
_NAMES = [
    "Asha", "Ravi", "Meena", "Arjun", "Kavya", "Imran", "Lakshmi", "Sanjay", "Fatima", "Gopal",
    "Divya", "Karthik", "Sunita", "Raju", "Anita", "Murugan", "Pooja", "Vikram", "Selvi", "Ganesh",
]


def generate_hyperlocal_content(text: str, language: Language) -> HyperlocalContentResult:
    setting = random.choice(_SETTINGS)
    names = ", ".join(random.sample(_NAMES, 2))
    prompt = (
        f"Teacher's request: {text}\nGenerate the content in: {language.value}\n"
        f"Unless the request already says otherwise, set it in {setting} and use the names {names} "
        "(written in the requested language's script). Make it fresh, not a common textbook story."
    )
    result = generate_structured(
        contents=prompt,
        system_instruction=_SYSTEM_INSTRUCTION,
        schema=HyperlocalContentResult,
        temperature=1.0,
    )
    result.content = simplify_if_needed(result.content, language)
    return result
