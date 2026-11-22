import json
import re
import sys
from datetime import date, datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo, reset_tzpath

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent / "vendor"))
from dateutil.rrule import WEEKLY, rrule

# Use the bundled IANA database on every host.
reset_tzpath(())


def weekly(request):
    start_text = request["start_local"]
    if not re.fullmatch(r"[0-9W-]+[Tt ][0-9:.,]+", start_text):
        raise ValueError("expected a naive local ISO datetime")
    start = datetime.fromisoformat(start_text)
    zone = ZoneInfo(request["timezone"])
    count = request["count"]
    if type(count) is not int or not 1 <= count <= 52:
        raise ValueError("count must be an integer from 1 to 52")
    exclude_dates = request.get("exclude_dates", [])
    if not isinstance(exclude_dates, list):
        raise ValueError("exclude_dates must be an array")
    excluded = {date.fromisoformat(value) for value in exclude_dates}

    before, after = [], []
    for wall in rrule(WEEKLY, dtstart=start):
        # rrule enumerates at second precision. Preserve the input fraction.
        local = wall.replace(microsecond=start.microsecond, tzinfo=zone, fold=0)
        utc = local.astimezone(timezone.utc)
        if utc.astimezone(zone) != local:
            if local.replace(tzinfo=None) == start:
                raise ValueError("start_local falls in a time-zone gap")
            continue
        entry = {"local": local.isoformat(), "utc": utc.isoformat().replace("+00:00", "Z")}
        before.append(entry)
        if local.date() not in excluded:
            after.append(entry)
        if len(before) == count:
            return {"before": before, "after": after}
    raise ValueError("requested recurrence exceeds the supported date range")


if __name__ == "__main__":
    try:
        result = weekly(json.load(sys.stdin))
    except (ValueError, TypeError, KeyError, OverflowError, OSError) as error:
        sys.exit(f"Invalid input: {error}")
    print(json.dumps(result))
