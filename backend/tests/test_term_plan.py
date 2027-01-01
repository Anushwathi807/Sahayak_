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


def test_saturday_rule_events_and_exam_timetable():
    from app.schemas import TermPlanRequest
    from app.term_plan import build_term_plan

    req = TermPlanRequest.model_validate({
        "start_date": "2027-07-01", "end_date": "2027-07-31", "school_days": [0, 1, 2, 3, 4, 5],
        "saturday_rule": "second",
        "events": [
            {"name": "Sports day", "start": "2027-07-03", "no_teaching": True},
            {"name": "Parents meeting", "start": "2027-07-10", "no_teaching": False},
        ],
        "exams": [{"name": "Unit test", "start": "2027-07-26", "end": "2027-07-27"}],
        "revision_days": 1,
        "subjects": [
            {"name": "Maths", "periods_per_week": 6, "chapters": [{"title": "Numbers"}]},
            {"name": "Science", "periods_per_week": 6, "chapters": [{"title": "Plants"}]},
            {"name": "English", "periods_per_week": 6, "chapters": [{"title": "Poems"}]},
        ],
    })
    plan = build_term_plan(req)
    events = [e for w in plan.weeks for e in w.events]
    assert "Sat 10: Second Saturday (holiday)" in events  # a classes-continue event does not undo it
    assert "Sat 3: Sports day (school event, no classes)" in events
    assert plan.events_count == 1
    table = plan.exam_timetables[0]
    assert [p.subjects for p in table.papers] == [["Maths", "Science"], ["English"]]
    assert any("papers share a day" in w for w in plan.warnings)
    assert table.revision and table.revision[0].subjects


def test_public_holidays_cover_published_years_only():
    from datetime import date

    from app.school_calendar import public_holidays

    got = public_holidays(date(2027, 1, 1), date(2028, 3, 31))
    names = {h["name"] for h in got["holidays"] if h["kind"] == "gazetted"}
    assert "Republic Day" in names
    assert got["missing_years"] == [2028]
