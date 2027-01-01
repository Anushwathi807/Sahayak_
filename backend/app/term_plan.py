"""Spreads each subject's chapters over the school days of a term, around holidays and exams.

This is plain arithmetic, not AI: the plan has to respect the calendar exactly, and it should be
instant and free. A school day is a teaching day unless it is a holiday, an exam day or one of the
revision days kept just before an exam.
"""

from datetime import date, timedelta

from app.school_calendar import saturday_holidays
from app.schemas import (
    ChapterSchedule,
    ExamPaper,
    ExamTimetable,
    SubjectSummary,
    TermEvent,
    TermPlanRequest,
    TermPlanResult,
    TermSubject,
    TermWeek,
    WeekSubjectPlan,
)

_WEEKDAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def _days(event: TermEvent):
    day = event.start
    while day <= (event.end or event.start):
        yield day
        day += timedelta(days=1)


def subject_label(subject: TermSubject) -> str:
    if not subject.grades:
        return subject.name
    grades = ", ".join(str(g) for g in sorted(subject.grades))
    return f"{subject.name} (Grade{'s' if len(subject.grades) > 1 else ''} {grades})"


def _classify_days(req: TermPlanRequest) -> dict[date, tuple[str, str | None]]:
    """Every school day of the term -> (kind, label): teaching, holiday, exam or revision."""
    school_days = []
    day = req.start_date
    while day <= req.end_date:
        if day.weekday() in req.school_days:
            school_days.append(day)
        day += timedelta(days=1)

    kinds: dict[date, tuple[str, str | None]] = {d: ("teaching", None) for d in school_days}
    for sat in saturday_holidays(req.start_date, req.end_date, req.saturday_rule):
        if sat["date"] in kinds:
            kinds[sat["date"]] = ("holiday", sat["name"])
    for event in req.events:
        if not event.no_teaching:
            continue  # classes go on; it is listed in its week but changes no day
        for d in _days(event):
            if d in kinds and kinds[d][0] == "teaching":
                kinds[d] = ("event", event.name)
    for holiday in req.holidays:
        for d in _days(holiday):
            if d in kinds:
                kinds[d] = ("holiday", holiday.name)
    for exam in req.exams:
        for d in _days(exam):
            if d in kinds:
                kinds[d] = ("exam", exam.name)
    # Revision: the last N teaching days before each exam starts.
    for exam in sorted(req.exams, key=lambda e: e.start):
        before = [d for d in school_days if d < exam.start and kinds[d][0] == "teaching"]
        for d in before[-req.revision_days:] if req.revision_days else []:
            kinds[d] = ("revision", exam.name)
    return kinds


def _chapter_periods(subject: TermSubject, available: float) -> list[float]:
    """Periods each chapter needs. Chapters without a number share what is left evenly."""
    given = [c.periods for c in subject.chapters if c.periods]
    missing = len(subject.chapters) - len(given)
    if missing == 0:
        return [float(c.periods) for c in subject.chapters]
    leftover = available - sum(given)
    if leftover > 0:
        share = leftover / missing
    elif given:
        share = sum(given) / len(given)  # no time left: assume an average chapter
    else:
        share = 1.0
    share = max(share, 1.0)
    return [float(c.periods) if c.periods else share for c in subject.chapters]


def build_term_plan(req: TermPlanRequest) -> TermPlanResult:
    kinds = _classify_days(req)
    teaching_days = [d for d, (k, _) in sorted(kinds.items()) if k == "teaching"]
    days_per_week = len(req.school_days)
    warnings: list[str] = []

    for event in [*req.holidays, *req.events, *req.exams]:
        if (event.end or event.start) < req.start_date or event.start > req.end_date:
            warnings.append(f"'{event.name}' falls outside the term, so it was left out.")

    # day -> subject label -> chapters taught that day
    taught: dict[date, dict[str, list[str]]] = {}
    summaries: list[SubjectSummary] = []
    for subject in req.subjects:
        label = subject_label(subject)
        per_day = subject.periods_per_week / days_per_week
        available = per_day * len(teaching_days)
        needs = _chapter_periods(subject, available)

        schedules = []
        cursor = 0.0  # periods already used
        for chapter, periods in zip(subject.chapters, needs):
            first_idx = int(cursor / per_day) if per_day else 0
            cursor += periods
            last_idx = int(max(cursor - 1e-9, 0) / per_day) if per_day else 0
            if first_idx >= len(teaching_days):
                schedules.append(ChapterSchedule(title=chapter.title, periods=round(periods, 1), starts=None, ends=None))
                continue
            last_idx = min(last_idx, len(teaching_days) - 1)
            for d in teaching_days[first_idx : last_idx + 1]:
                chapters = taught.setdefault(d, {}).setdefault(label, [])
                if chapter.title not in chapters:
                    chapters.append(chapter.title)
            schedules.append(
                ChapterSchedule(
                    title=chapter.title,
                    periods=round(periods, 1),
                    starts=teaching_days[first_idx],
                    ends=teaching_days[last_idx],
                )
            )

        needed = sum(needs)
        fits = needed <= available + 1e-6
        if not fits:
            unfinished = [s.title for s in schedules if s.ends is None or s.ends == teaching_days[-1]]
            warnings.append(
                f"{label} needs about {round(needed)} periods but only {round(available)} are available. "
                f"Not finished in time: {', '.join(unfinished[-5:]) or 'the last chapter'}. "
                "Add periods per week, or shorten some chapters."
            )
        summaries.append(
            SubjectSummary(
                subject=label,
                periods_needed=round(needed, 1),
                periods_available=round(available, 1),
                fits=fits,
                chapters=schedules,
            )
        )

    # Group into Monday-to-Sunday weeks.
    weeks: list[TermWeek] = []
    week_start = req.start_date - timedelta(days=req.start_date.weekday())
    while week_start <= req.end_date:
        week_end = week_start + timedelta(days=6)
        in_week = [d for d in sorted(kinds) if week_start <= d <= week_end]
        events, revision_for = [], None
        for d in in_week:
            kind, name = kinds[d]
            if kind == "holiday":
                events.append(f"{_WEEKDAY_NAMES[d.weekday()]} {d.day}: {name} (holiday)")
            elif kind == "event":
                events.append(f"{_WEEKDAY_NAMES[d.weekday()]} {d.day}: {name} (school event, no classes)")
            elif kind == "exam":
                events.append(f"{_WEEKDAY_NAMES[d.weekday()]} {d.day}: {name}")
            elif kind == "revision":
                revision_for = name
        for ev in req.events:
            if not ev.no_teaching:
                for d in _days(ev):
                    if week_start <= d <= week_end and d in kinds:
                        events.append(f"{_WEEKDAY_NAMES[d.weekday()]} {d.day}: {ev.name} (classes continue)")
        if revision_for:
            events.append(f"Revision for {revision_for}")

        subjects = []
        for subject in req.subjects:
            label = subject_label(subject)
            chapters: list[str] = []
            for d in in_week:
                for title in taught.get(d, {}).get(label, []):
                    if title not in chapters:
                        chapters.append(title)
            if chapters or revision_for:
                subjects.append(WeekSubjectPlan(subject=label, chapters=chapters, revision_for=revision_for))

        weeks.append(
            TermWeek(
                start=max(week_start, req.start_date),
                end=min(week_end, req.end_date),
                teaching_days=sum(1 for d in in_week if kinds[d][0] == "teaching"),
                events=events,
                subjects=subjects,
            )
        )
        week_start += timedelta(days=7)

    if not teaching_days:
        warnings.append("There are no teaching days in this term. Check the dates, holidays and exams.")

    timetables = _exam_timetables(req, kinds, warnings)

    return TermPlanResult(
        title=req.title or f"Term plan {req.start_date:%d %b} to {req.end_date:%d %b %Y}",
        weeks=weeks,
        subjects=summaries,
        teaching_days=len(teaching_days),
        warnings=warnings,
        exam_timetables=timetables,
        holidays_count=sum(1 for k, _ in kinds.values() if k == "holiday"),
        events_count=sum(1 for k, _ in kinds.values() if k == "event"),
    )


def _exam_timetables(req: TermPlanRequest, kinds: dict, warnings: list[str]) -> list[ExamTimetable]:
    """One paper per subject on the exam's school days, in the order the subjects were entered
    (a subject taught to several grades is written by all of them on the same day). If there
    are fewer exam days than subjects, two papers share a day and the teacher is told. Revision
    days before the exam cycle through the subjects so each gets revised."""
    names: list[str] = []
    for subject in req.subjects:
        if subject.name not in names:
            names.append(subject.name)
    out = []
    for exam in sorted(req.exams, key=lambda e: e.start):
        days = [d for d in sorted(kinds) if kinds[d] == ("exam", exam.name)]
        if not days or not names:
            continue
        per_day = -(-len(names) // len(days))  # ceiling
        if per_day > 1:
            warnings.append(
                f"{exam.name} has {len(days)} school day{'s' if len(days) != 1 else ''} for {len(names)} subjects, "
                f"so {per_day} papers share a day. Add exam days for one paper a day."
            )
        papers = [
            ExamPaper(day=d, subjects=names[i * per_day : (i + 1) * per_day])
            for i, d in enumerate(days)
            if names[i * per_day : (i + 1) * per_day]
        ]
        revision_days = [d for d in sorted(kinds) if kinds[d] == ("revision", exam.name)]
        revision = []
        if revision_days:
            per_rev = -(-len(names) // len(revision_days))
            revision = [
                ExamPaper(day=d, subjects=names[i * per_rev : (i + 1) * per_rev] or names[: max(1, per_rev)])
                for i, d in enumerate(revision_days)
            ]
        out.append(ExamTimetable(exam=exam.name, papers=papers, revision=revision))
    return out
