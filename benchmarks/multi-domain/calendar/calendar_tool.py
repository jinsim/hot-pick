"""Expand the requested Sunday schedule. COUNT applies before exclusions."""
import argparse, json, sys
from pathlib import Path
from datetime import datetime, timezone, date
from zoneinfo import ZoneInfo
ROOT = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / "wheels/six-1.17.0-py2.py3-none-any.whl"))
sys.path.insert(0, str(ROOT / ".hot-pick/sources/dateutil__dateutil/1ae807774053c071acc9e7d3d27778fba0a7773e/src"))
from dateutil.rrule import rrule, rruleset, WEEKLY, SU

def expand(exclusions):
    with (ROOT / "deps/New_York.tzif").open("rb") as f:
        zone = ZoneInfo.from_file(f, key="America/New_York")
    start = datetime(2026, 3, 1, 9, tzinfo=zone)
    rule = rrule(WEEKLY, dtstart=start, byweekday=SU, count=4)
    schedule = rruleset()
    schedule.rrule(rule)
    for day in exclusions:
        schedule.exdate(datetime.combine(day, start.timetz()))
    return {"timezone": "America/New_York", "dtstart": start.isoformat(),
            "rrule": "FREQ=WEEKLY;BYDAY=SU;COUNT=4",
            "count_semantics": "Four candidates before exclusions; excluded dates are not replenished",
            "excluded_dates": sorted(d.isoformat() for d in set(exclusions)),
            "occurrences": [{"local": d.isoformat(), "utc": d.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")} for d in schedule]}

if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--exclude", type=date.fromisoformat, action="append", default=[], help="Local ISO date; repeatable")
    cli.add_argument("--output", type=Path)
    args = cli.parse_args()
    result = json.dumps(expand(args.exclude), indent=2)
    if args.output:
        args.output.write_text(result + "\n")
    print(result)
