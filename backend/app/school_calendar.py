"""India's school-year calendar facts: Central Government holidays and Saturday-off rules.

Holiday dates come from the Department of Personnel and Training (DoPT) office memorandums,
stored in data/holidays_india.json with their sources. Festival dates follow the lunar calendar,
so they cannot be computed here; years DoPT has not published yet are reported as missing rather
than guessed. Islamic festivals are marked as "may shift with moon sighting".

Second and fourth Saturdays are computed: many state boards and Kendriya Vidyalayas close on the
second Saturday (some also the fourth).
"""

import json
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path

_DATA = Path(__file__).parent / "data" / "holidays_india.json"

SATURDAY_RULES = {"none", "second", "second_fourth"}


@lru_cache(maxsize=1)
def _load() -> dict:
    return json.loads(_DATA.read_text(encoding="utf-8"))


def _years(start: date, end: date) -> list[int]:
    return list(range(start.year, end.year + 1))


def saturday_holidays(start: date, end: date, rule: str) -> list[dict]:
    """Second (and fourth) Saturdays of each month between start and end."""
    if rule not in ("second", "second_fourth"):
        return []
    wanted = {2} if rule == "second" else {2, 4}
    out = []
    day = start
    while day <= end:
        if day.weekday() == 5 and (day.day - 1) // 7 + 1 in wanted:
            nth = (day.day - 1) // 7 + 1
            out.append({"date": day, "name": f"{'Second' if nth == 2 else 'Fourth'} Saturday", "kind": "saturday"})
        day += timedelta(days=1)
    return out


def public_holidays(start: date, end: date) -> dict:
    """Gazetted (closed) and restricted holidays between start and end, plus which years have no
    published list yet and where the dates come from."""
    data = _load()
    holidays: list[dict] = []
    missing: list[int] = []
    sources: list[str] = []
    for year in _years(start, end):
        entry = data.get(str(year))
        if not entry or not entry.get("gazetted"):
            missing.append(year)
            continue
        if entry.get("source"):
            sources.append(entry["source"])
        for kind, items in (
            ("gazetted", entry.get("gazetted", [])),
            ("gazetted", entry.get("additional_holidays", [])),
            ("restricted", entry.get("restricted", [])),
        ):
            for item in items:
                d = date.fromisoformat(item["date"])
                if start <= d <= end:
                    holidays.append(
                        {
                            "date": d,
                            "name": item["name"],
                            "kind": kind,
                            "lunar": bool(item.get("lunar")),
                        }
                    )
    holidays.sort(key=lambda h: (h["date"], h["kind"] != "gazetted", h["name"]))
    return {"holidays": holidays, "missing_years": missing, "sources": sources}
