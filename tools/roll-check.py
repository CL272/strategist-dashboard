#!/usr/bin/env python3
"""Design plan 13, Step 0: which dated contract does each front-month futures row follow, and when did it change?

Run after any change to how futures are read (network: Yahoo's chart API):
    python3 tools/roll-check.py [--days 45] [--file path/to/yahoo.json]

For each row in FUT it matches Yahoo's continuous symbol (BZ=F ...) against the dated contracts of the months around the
window (BZG27.NYM ...; month codes FGHJKMNQUVXZ) on each completed trading day: the contract whose close equals the
continuous close to 0.03%. It prints, per row:
- the contract followed on each day (runs of days), "?" where none matches (the old contract may already be gone: Yahoo
  removes expired contracts within days, so earlier changes cannot be rebuilt);
- each change of contract, with its gap: the new contract's close on the day before ÷ the continuous close that day − 1;
- the dashboard's 1-day and 1-week changes to the last completed day, and its week to the last completed Friday (the
  brief's), from docs/data/yahoo.json (a week = the last value on or before seven days earlier), against the same change of
  the contract followed on the window's last day;
- today's live match, for information only (Yahoo's symbol can flip between contracts during a day).
Fails (exit 1) when a change of contract in the last 35 days is not recorded on the row's series (`rolls`, a list of
{date, ...} on the series or under its `meta`, which Design plan 13, Step 3 adds).
"""
from __future__ import annotations

import json
import sys
import time
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import pandas as pd
import requests

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "docs" / "data"
EPOCH = pd.Timestamp("1970-01-01")
FUT = {"BRENT": ("BZ", "NYM"), "WTI": ("CL", "NYM"), "GOLD": ("GC", "CMX"), "SILVER": ("SI", "CMX"),
       "COPPER": ("HG", "CMX"), "NATGAS": ("NG", "NYM")}
MCODE = "FGHJKMNQUVXZ"
TOL = 0.0003       # same close to 0.03%
RECENT = 35        # days: a change this recent must be recorded on the series
UA = {"User-Agent": "Mozilla/5.0 (strategist-dashboard data pipeline)"}


def closes(sym: str, rng: str = "6mo") -> pd.Series | None:
    for i in range(3):
        try:
            r = requests.get(f"https://query1.finance.yahoo.com/v8/finance/chart/{requests.utils.quote(sym)}",
                             params={"range": rng, "interval": "1d"}, headers=UA, timeout=30)
        except requests.RequestException:
            r = None
        if r is not None and r.status_code == 404:
            return None   # not listed (expired, or never listed)
        if r is not None and r.status_code == 200:
            res = (r.json().get("chart") or {}).get("result")
            if not res or not res[0].get("timestamp"):
                return None
            res = res[0]
            tz = res["meta"].get("exchangeTimezoneName", "America/New_York")
            idx = pd.to_datetime(res["timestamp"], unit="s", utc=True).tz_convert(tz).tz_localize(None).normalize()
            s = pd.Series(res["indicators"]["quote"][0]["close"], index=idx, dtype="float64").dropna()
            return s[~s.index.duplicated(keep="last")]
        time.sleep(2 * (i + 1))
    return None


def series(obj: dict) -> pd.Series:
    return pd.Series(obj["v"], index=EPOCH + pd.to_timedelta(obj["d"], unit="D"), dtype="float64")


def pct(a: float, b: float) -> str:
    return f"{(a / b - 1) * 100:+.2f}%"


def main() -> int:
    a = sys.argv[1:]
    days = int(a[a.index("--days") + 1]) if "--days" in a else 45
    y = json.loads(Path(a[a.index("--file") + 1] if "--file" in a else DATA / "yahoo.json").read_text())
    today = pd.Timestamp(datetime.now(ZoneInfo("America/New_York")).date())   # a bar dated today (New York) is not complete
    bad = []
    for rid, (root, ex) in FUT.items():
        cont = closes(f"{root}=F")
        if cont is None:
            bad.append(f"{rid}: could not read {root}=F")
            continue
        live = cont[cont.index >= today]
        done = cont[cont.index < today].tail(days)
        first = done.index[0]
        con = {}
        # the contracts of the window's first month to eight months after today (a front can be up to two months out)
        for m in pd.period_range(first.to_period("M"), today.to_period("M") + 8, freq="M"):
            sym = f"{root}{MCODE[m.month - 1]}{m.year % 100:02d}.{ex}"
            s = closes(sym)
            time.sleep(0.4)
            if s is not None and len(s):
                con[sym] = s
        def match(d):
            hit = [c for c, s in con.items() if d in s.index and abs(s[d] / done[d] - 1) <= TOL]
            return hit[0] if len(hit) == 1 else ("|".join(hit) if hit else None)
        m = {d: match(d) for d in done.index}
        rolls, prev = [], None
        for i, d in enumerate(done.index):
            c = m[d]
            if i and c and "|" not in c and c != prev:
                p = done.index[i - 1]
                if p in con[c].index and abs(con[c][p] / done[p] - 1) > TOL:   # the day before, the continuous close was another contract
                    rolls.append((d, prev or "? (no longer listed)", c, con[c][p], done[p]))
            prev = c if c else prev
        print(f"\n{rid} ({root}=F): {len(con)} dated contracts listed; completed days {done.index[0].date()} to {done.index[-1].date()}")
        runs, start = [], done.index[0]
        for i, d in enumerate(done.index[1:], 1):
            if m[d] != m[done.index[i - 1]]:
                runs.append((start, done.index[i - 1], m[done.index[i - 1]]))
                start = d
        runs.append((start, done.index[-1], m[done.index[-1]]))
        for s0, s1, c in runs:
            print(f"  {s0.date()} to {s1.date()}  {c or '? (no listed contract matches)'}")
        rec = y.get(rid) or {}
        recorded = {str(x.get("date"))[:10] for x in (rec.get("rolls") or (rec.get("meta") or {}).get("rolls") or [])}
        for d, fr, to, newp, contp in rolls:
            recent = (today - d).days <= RECENT
            ok = d.strftime("%Y-%m-%d") in recorded
            print(f"  change {d.date()}: {fr} -> {to}; gap {pct(newp, contp)} ({to} {newp:.4g} vs front {contp:.4g} on the day before)"
                  f"  {'recorded' if ok else ('NOT RECORDED' if recent else 'older than ' + str(RECENT) + ' days')}")
            if recent and not ok:
                bad.append(f"{rid}: change of contract on {d.date()} ({fr} -> {to}, gap {pct(newp, contp)}) not recorded on the series")
        if len(live):
            lm = [c for c, s in con.items() if live.index[-1] in s.index and abs(s[live.index[-1]] / live.iloc[-1] - 1) <= TOL]
            print(f"  today (live, not counted): {root}=F {live.iloc[-1]:.4g} = {', '.join(lm) or 'no listed contract'}")
        c = m[done.index[-1]]
        if rec.get("d") and c and "|" not in c:
            s = series(rec)
            s = s[s.index < today]
            L = s.index[-1]
            F = s[s.index.dayofweek == 4].index[-1]   # the brief's week: to the last completed Friday
            wk = lambda t: s[s.index <= t - pd.Timedelta(days=7)].index[-1]
            for lab, t1, t0 in (("1D", L, s.index[-2]), ("1W", L, wk(L)), ("week", F, wk(F))):
                fc = m.get(t1) if t1 in m else c   # the contract followed on the window's last day, like for like
                own = con.get(fc) if fc and "|" not in fc else None
                o0, o1 = (own.get(t0), own.get(t1)) if own is not None else (None, None)
                o = f"{fc} itself {pct(o1, o0)}" if o0 and o1 else f"{fc or '?'} itself –"
                print(f"  {lab} to {t1.date()} (from {t0.date()}): dashboard {pct(s[t1], s[t0])}; {o}")
    print()
    for x in bad:
        print(f"  FAIL  {x}")
    print(f"roll-check: {len(FUT) - len({b.split(':')[0] for b in bad})} rows clean, {len(bad)} problems")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
