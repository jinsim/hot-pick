import json
import sys
from datetime import date, datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

VENDOR = Path(__file__).resolve().parent / "vendor"
sys.path.insert(0, str(VENDOR))
from dateutil.rrule import WEEKLY, rrule


def enumerate_weeks(request):
    if not isinstance(request, dict):
        raise ValueError("expected a JSON object")
    count = request.get("count")
    if type(count) is not int or not 1 <= count <= 52:
        raise ValueError("count must be an integer from 1 to 52")

    text = request.get("start_local")
    if not isinstance(text, str) or not any(s in text for s in ("T", "t", " ")):
        raise ValueError("start_local must include a local date and time")
    start = datetime.fromisoformat(text)
    if start.tzinfo is not None:
        raise ValueError("start_local must be naive")

    zone_name = request.get("timezone")
    zones = VENDOR / "tzdata"
    if zone_name not in (zones / "zones").read_text().splitlines():
        raise ValueError("expected an IANA timezone")
    with (zones / "zoneinfo" / zone_name).open("rb") as zone_file:
        zone = ZoneInfo.from_file(zone_file, key=zone_name)

    exclusions = request.get("exclude_dates", [])
    if not isinstance(exclusions, list):
        raise ValueError("exclude_dates must be an array")
    excluded = {date.fromisoformat(item) for item in exclusions}

    before, after = [], []
    for candidate in rrule(WEEKLY, dtstart=start):
        # rrule has second precision. Keep the start's fractional second.
        wall = candidate.replace(microsecond=start.microsecond)
        local = wall.replace(tzinfo=zone, fold=0)
        utc = local.astimezone(timezone.utc)
        if utc.astimezone(zone).replace(tzinfo=None) != wall:
            if wall == start:
                raise ValueError("start_local does not exist in this timezone")
            continue
        row = {"local": local.isoformat(), "utc": utc.isoformat().replace("+00:00", "Z")}
        before.append(row)
        if wall.date() not in excluded:
            after.append(row)
        if len(before) == count:
            return {"before": before, "after": after}
    raise ValueError("recurrence exceeds the supported date range")


if __name__ == "__main__":
    try:
        print(json.dumps(enumerate_weeks(json.load(sys.stdin))))
    except (TypeError, ValueError, OverflowError) as error:
        sys.exit(str(error))
