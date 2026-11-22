import json
import re
import sys
from datetime import date, datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

sys.path.insert(0, str(Path(__file__).resolve().parent / "vendor"))
from dateutil.rrule import WEEKLY, rrule


def enumerate_weeks(request):
    if not isinstance(request, dict):
        raise ValueError("expected an object")
    stamp = request["start_local"]
    if not isinstance(stamp, str) or not re.fullmatch(
        r"(?:[0-9]{4}-?[0-9]{2}-?[0-9]{2}|[0-9]{4}-?W[0-9]{2}(?:-?[1-7])?)"
        r"[Tt ][0-9]{2}(?:(?::?[0-9]{2})(?::?[0-9]{2})?)?(?:[.,][0-9]+)?", stamp
    ):
        raise ValueError("expected a naive ISO local datetime")
    start = datetime.fromisoformat(stamp)
    name = request["timezone"]
    if not isinstance(name, str) or name in ("localtime", "posixrules") or name.startswith(("posix/", "right/")):
        raise ValueError("expected an IANA timezone")
    zone = ZoneInfo(name)
    count = request["count"]
    if type(count) is not int or not 1 <= count <= 52:
        raise ValueError("count must be an integer from 1 to 52")
    dates = request.get("exclude_dates", [])
    if not isinstance(dates, list):
        raise ValueError("exclude_dates must be an array")
    excluded = set()
    for value in dates:
        if not isinstance(value, str) or date.fromisoformat(value).isoformat() != value:
            raise ValueError("expected YYYY-MM-DD exclusion")
        excluded.add(value)

    before = []
    for wall in rrule(WEEKLY, dtstart=start):
        local = wall.replace(tzinfo=zone, microsecond=start.microsecond)
        utc = local.astimezone(timezone.utc)
        if utc.astimezone(zone) != local:
            if wall == start.replace(microsecond=0):
                raise ValueError("start_local does not exist in this zone")
            continue
        before.append({"local": local.isoformat(), "utc": utc.isoformat().replace("+00:00", "Z")})
        if len(before) == count:
            break
    if len(before) != count:
        raise ValueError("recurrence exceeds supported datetime range")
    return {"before": before, "after": [row for row in before if row["local"][:10] not in excluded]}


if __name__ == "__main__":
    try:
        print(json.dumps(enumerate_weeks(json.load(sys.stdin))))
    except (KeyError, TypeError, ValueError, OverflowError, ZoneInfoNotFoundError) as error:
        sys.exit(f"Invalid input: {error}")
