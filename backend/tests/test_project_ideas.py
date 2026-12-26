import pytest

import app.generators.project_ideas as project_ideas
from app.schemas import ProjectIdeasDraft


def idea(grade, title, materials, fmt="Working model"):
    return {
        "grade": grade,
        "title": title,
        "format": fmt,
        "summary": "Students build it.",
        "learning_goal": "Evaporation",
        "group_size": "Groups of 4",
        "duration": "3 periods",
        "steps": ["Collect", "Build", "Observe", "Present"],
        "materials": materials,
        "safety_note": None,
        "assessment": ["Labels are correct", "Explains each stage"],
    }


def mat(item, source, cost=None, qty="1"):
    return {"item": item, "quantity": qty, "source": source, "approx_cost_inr": cost}


DRAFT = {
    "topic_summary": "How water moves between land and sky.",
    "ideas": [
        idea(5, "Rain gauge", [mat("Plastic bottle", "home_or_village"), mat("Scale", "buy", 20), mat("Chart paper", "classroom")]),
        idea(5, "Cloud in a jar", [mat("Glass jar", "home_or_village"), mat("Ice", "buy", 10)]),
        idea(3, "Water cycle poster", [mat("chart paper", "classroom"), mat("Crayons", "classroom", 999)], fmt="Poster"),
        idea(3, "Puddle watch", [mat("Chalk", "classroom")], fmt="Survey"),
        idea(3, "Extra idea", [mat("Leaves", "home_or_village")]),
        idea(7, "Not requested grade", [mat("Thing", "buy", 50)]),
    ],
}


@pytest.fixture
def fake_gemini(monkeypatch):
    calls = []

    def fake(*, contents, system_instruction, schema):
        calls.append(contents)
        return schema.model_validate(DRAFT)

    monkeypatch.setattr(project_ideas, "generate_structured", fake)
    return calls


def post(client, files=None, **fields):
    data = {"grades": "3,5", "language": "English", "topic": "Water cycle", "ideas_per_grade": "2", **fields}
    return client.post("/generate/project-ideas", data=data, files=files)


def test_ideas_kept_only_for_requested_grades_sorted_and_capped(client, fake_gemini):
    r = post(client)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["grades"] == [3, 5]
    assert [i["grade"] for i in body["ideas"]] == [3, 3, 5, 5]
    # Cheapest first within a grade; the grade-7 idea and the third grade-3 idea are dropped.
    assert [i["title"] for i in body["ideas"] if i["grade"] == 5] == ["Cloud in a jar", "Rain gauge"]
    assert "Not requested grade" not in [i["title"] for i in body["ideas"]]
    assert len([i for i in body["ideas"] if i["grade"] == 3]) == 2


def test_materials_grouped_by_source_and_costs_only_for_bought_items(client, fake_gemini):
    ideas = {i["title"]: i for i in post(client).json()["ideas"]}
    gauge = ideas["Rain gauge"]
    assert [m["source"] for m in gauge["materials"]] == ["classroom", "home_or_village", "buy"]
    assert gauge["estimated_cost_inr"] == 20
    poster = ideas["Water cycle poster"]
    assert poster["estimated_cost_inr"] == 0
    assert all(m["approx_cost_inr"] is None for m in poster["materials"]), "free items never carry a cost"


def test_checklist_merges_the_same_material_across_ideas(client, fake_gemini):
    checklist = post(client).json()["materials"]
    chart = [c for c in checklist if c["item"].casefold() == "chart paper"]
    assert len(chart) == 1
    assert set(chart[0]["used_by"]) == {"Rain gauge", "Water cycle poster"}
    assert [c["source"] for c in checklist] == sorted(
        [c["source"] for c in checklist], key=["classroom", "home_or_village", "buy"].index
    )
    bought = {c["item"]: c["approx_cost_inr"] for c in checklist if c["source"] == "buy"}
    assert bought == {"Ice": 10, "Scale": 20}


def test_text_file_is_read_and_sent_as_source(client, fake_gemini):
    r = post(client, topic="", files={"file": ("page.txt", "Evaporation turns water into vapour.".encode(), "text/plain")})
    assert r.status_code == 200, r.text
    assert "Evaporation turns water into vapour." in fake_gemini[0]


def test_image_is_sent_to_gemini_as_a_file(client, fake_gemini):
    r = post(client, files={"file": ("page.png", b"\x89PNG fake", "image/png")})
    assert r.status_code == 200, r.text
    assert isinstance(fake_gemini[0], list), "images and PDFs go to Gemini as attached parts"


def test_validation(client, fake_gemini):
    assert post(client, topic="").status_code == 400  # no topic and no file
    assert post(client, grades="").status_code == 400
    assert post(client, grades="0,9").status_code == 400
    assert post(client, grades="three").status_code == 400
    assert post(client, ideas_per_grade="9").status_code == 400
    assert post(client, files={"file": ("x.zip", b"PK", "application/zip")}).status_code == 400
    assert post(client, topic="", files={"file": ("empty.txt", b"   ", "text/plain")}).status_code == 400
    big = b"a" * (10 * 1024 * 1024 + 1)
    assert post(client, files={"file": ("big.txt", big, "text/plain")}).status_code == 400
    assert fake_gemini == [], "nothing invalid reaches Gemini"


def test_project_saves_to_the_library_with_a_readable_title(client):
    saved = client.post(
        "/content",
        json={"kind": "project", "request": {"topic": "Water cycle", "grades": [3, 5]}, "result": {"ideas": []}},
    ).json()
    assert saved["title"] == "Project ideas: Water cycle · Grades 3, 5"
