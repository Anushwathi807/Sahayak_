from datetime import date

from app.schemas import TermPlanRequest
from app.term_plan import build_term_plan


def plan(**over):
    body = {
        "start_date": "2027-06-07",  # a Monday
        "end_date": "2027-07-03",  # four weeks, Mon-Sat
        "subjects": [{"name": "Science", "grades": [4, 5], "periods_per_week": 6,
                      "chapters": [{"title": "Plants"}, {"title": "Animals"}, {"title": "Water"}]}],
        **over,
    }
    return build_term_plan(TermPlanRequest.model_validate(body))


def test_even_split_covers_the_whole_term():
    result = plan()
    assert result.teaching_days == 24
    science = result.subjects[0]
    assert science.subject == "Science (Grades 4, 5)"
    assert science.fits and science.periods_available == 24
    assert [c.periods for c in science.chapters] == [8, 8, 8]
    assert science.chapters[0].starts == date(2027, 6, 7)
    assert science.chapters[-1].ends == date(2027, 7, 3)
    assert len(result.weeks) == 4


def test_holidays_exams_and_revision_are_not_teaching_days():
    result = plan(
        holidays=[{"name": "Bakrid", "start": "2027-06-16"}],
        exams=[{"name": "Unit test 1", "start": "2027-07-01", "end": "2027-07-02"}],
        revision_days=2,
    )
    # 24 school days - 1 holiday - 2 exam days - 2 revision days
    assert result.teaching_days == 19
    last_week = result.weeks[-1]
    assert any("Unit test 1" in e for e in last_week.events)
    assert "Revision for Unit test 1" in last_week.events
    assert last_week.subjects[0].revision_for == "Unit test 1"
    assert any("Bakrid (holiday)" in e for e in result.weeks[1].events)


def test_too_much_content_is_flagged():
    result = plan(subjects=[{"name": "Maths", "periods_per_week": 3,
                             "chapters": [{"title": "Numbers", "periods": 10}, {"title": "Shapes", "periods": 10}]}])
    maths = result.subjects[0]
    assert not maths.fits and maths.periods_needed == 20 and maths.periods_available == 12
    assert maths.chapters[1].ends == date(2027, 7, 3)
    assert any("Maths needs about 20 periods" in w for w in result.warnings)


def test_endpoint(client):
    res = client.post("/term-plan", json={
        "start_date": "2027-06-07", "end_date": "2027-06-12",
        "subjects": [{"name": "EVS", "periods_per_week": 6, "chapters": [{"title": "Our family"}]}],
    })
    assert res.status_code == 200
    assert res.json()["weeks"][0]["subjects"][0]["chapters"] == ["Our family"]
    bad = client.post("/term-plan", json={"start_date": "2027-06-12", "end_date": "2027-06-07",
                                          "subjects": [{"name": "EVS", "periods_per_week": 6, "chapters": [{"title": "x"}]}]})
    assert bad.status_code == 422
