import json
import subprocess
from pathlib import Path

argv = json.loads(Path("runner.json").read_text())["argv"]
base = dict(start_local="2026-03-01T09:00:00", timezone="America/New_York", count=4)


def run(request, valid=True):
    p = subprocess.run(argv, input=json.dumps(request), text=True, capture_output=True)
    if valid:
        assert p.returncode == 0, p.stderr
        return json.loads(p.stdout)
    assert p.returncode != 0 and not p.stdout, request


expected = []
for day, offset, hour in [("01", "05", "14"), ("08", "04", "13"), ("15", "04", "13"), ("22", "04", "13")]:
    expected.append(dict(local=f"2026-03-{day}T09:00:00-{offset}:00", utc=f"2026-03-{day}T{hour}:00:00Z"))
sample = run(dict(base, exclude_dates=["2026-03-15"]))
assert sample == dict(before=expected, after=[expected[i] for i in (0, 1, 3)])
assert json.loads(Path("result.json").read_text()) == sample
assert run(base)["after"] == expected
asia = run(dict(base, timezone="Asia/Kathmandu", start_local="2026-01-01T00:15:00.123456",
                count=52, exclude_dates=["2026-01-01"]))
assert len(asia["before"]) == 52 and len(asia["after"]) == 51
assert asia["before"][0]["utc"] == "2025-12-31T18:30:00.123456Z"
assert asia["after"][-1]["local"] == "2026-12-24T00:15:00.123456+05:45"
assert run(dict(base, start_local="2026-11-01T01:30", count=1))["after"][0]["utc"].endswith("05:30:00Z")
assert run(dict(base, start_local="2026-03-01T02:30", count=2))["after"][1]["local"].startswith("2026-03-15")
for field, values in dict(count=[0, 53, True, 1.1, "1"], timezone=["", "No/Such_Zone", None],
                          start_local=["2026-02-30T09:00", "2026-03-08T02:30", "2026-03-01T09:00Z"],
                          exclude_dates=[None, "2026-03-15", ["2026-02-29"], [15]]).items():
    for value in values:
        run(dict(base, **{field: value}), False)
for missing in base:
    run({k: v for k, v in base.items() if k != missing}, False)
print("Runner checks passed")
