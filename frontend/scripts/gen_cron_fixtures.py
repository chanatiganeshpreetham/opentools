"""Generate next-run expectations for the cron tests with an independent brute-force reference (Python stdlib only).

Usage: python frontend/scripts/gen_cron_fixtures.py        (writes frontend/src/lib/dev/cron.fixtures.json, committed)

Reference semantics: walk local calendar days in the zone; a day matches if the month matches and day-of-month
OR day-of-week matches (standard rule when both are restricted; if only one is restricted that one must match);
for matching days every listed hour:minute is a candidate. A local time that does not exist (spring-forward gap)
is skipped; a local time that occurs twice (autumn overlap) fires at both instants. Python croniter 6.0.0 was tried
first and rejected as an oracle: it returned wrong instants across DST changes (for example 12:00Z for "0 9 * * 1-5"
in New York on 2024-03-11, which is 08:00 local).
"""

import json
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

MONTHS = {m: i + 1 for i, m in enumerate("jan feb mar apr may jun jul aug sep oct nov dec".split())}
DOWS = {d: i for i, d in enumerate("sun mon tue wed thu fri sat".split())}


def field(spec, lo, hi, names=None):
    out, star = set(), spec == "*"
    for part in spec.split(","):
        step = 1
        if "/" in part:
            part, s = part.split("/")
            step = int(s)
        if part == "*":
            a, b = lo, hi
        elif "-" in part:
            a, b = (names.get(x, x) if names else x for x in part.split("-"))
            a, b = int(a), int(b)
        else:
            a = int(names.get(part, part) if names else part)
            b = hi if step != 1 else a
        out.update(range(a, b + 1, step))
    return out, star or spec.startswith("*/")


def runs(expr, zone, start_utc, n=10, max_days=25000):
    mi, h, dom, mon, dow = expr.split()
    minutes, _ = field(mi, 0, 59)
    hours, _ = field(h, 0, 23)
    doms, dom_star = field(dom, 1, 31)
    months, _ = field(mon, 1, 12, MONTHS)
    dows, dow_star = field(dow, 0, 7, DOWS)
    dows = {d % 7 for d in dows}
    tz = ZoneInfo(zone)
    day = start_utc.astimezone(tz).date() - timedelta(days=1)
    found = []
    for _ in range(max_days):
        day += timedelta(days=1)
        if day.month not in months:
            continue
        py_dow = (day.weekday() + 1) % 7
        ok_dom, ok_dow = day.day in doms, py_dow in dows
        ok = (ok_dom or ok_dow) if (not dom_star and not dow_star) else (ok_dom and ok_dow)
        if not ok:
            continue
        cands = []
        for hh in sorted(hours):
            for mm in sorted(minutes):
                for fold in (0, 1):
                    local = datetime(day.year, day.month, day.day, hh, mm, tzinfo=tz, fold=fold)
                    utc = local.astimezone(timezone.utc)
                    if utc.astimezone(tz).replace(tzinfo=None) != local.replace(tzinfo=None):
                        continue  # nonexistent local time
                    cands.append(utc)
        for u in sorted(set(cands)):
            if u > start_utc:
                found.append(u.strftime("%Y-%m-%dT%H:%M:%S.000Z"))
        if len(found) >= n:
            return found[:n]
    return found


exprs = [
    "* * * * *", "*/15 * * * *", "0 9 * * 1-5", "30 2 1 * *", "0 0 29 2 *", "0 12 * * sun", "5,10,15 */6 * * *",
    "0 0 13 * 5", "0 0 1,15 * mon", "59 23 31 12 *", "0 0 * jan,jul *", "10-20/5 8-18 * * 1,3,5", "0 0 1 */3 *",
    "15 14 1 * *", "0 22 * * 1-5", "*/7 * * * *", "0 0 * * 0", "0 0 * * 7", "0 3 31 * *", "0 0 30 2 *",
    "30 1 * * *", "30 2 * * *",
]
zones = ["UTC", "America/New_York", "Europe/Paris", "Asia/Kolkata", "Australia/Lord_Howe"]
starts = ["2024-01-01T00:00:00+00:00", "2024-03-09T12:00:00+00:00", "2024-10-26T12:00:00+00:00", "2023-12-31T23:59:30+00:00"]
cases = []
for e in exprs:
    for z in zones:
        for s in starts:
            r = runs(e, z, datetime.fromisoformat(s))
            cases.append({"expr": e, "zone": z, "from": s, "runs": r or None})
Path(__file__).resolve().parent.parent.joinpath("src/lib/dev/cron.fixtures.json").write_text(json.dumps(cases) + "\n")
print(len(cases), "cases;", sum(1 for c in cases if c["runs"] is None), "never fire")
