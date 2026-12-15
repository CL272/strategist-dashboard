#!/usr/bin/env python3
"""Design plan 13, Step 0: which dated contract does each front-month futures row follow, and when did it change?
(Design plan 15, Part A: each completed day's contract is now the one in archive/futures_days.csv, see pipeline/futures.py.)

Run after any change to how futures are read (network: Yahoo's chart API):
    python3 tools/roll-check.py [--days 45] [--file path/to/yahoo.json]

For each row in FUT it matches Yahoo's continuous symbol (BZ=F ...) against the dated contracts of the months around the
window (BZG27.NYM ...; month codes FGHJKMNQUVXZ) on each completed trading day: the contract whose close equals the
continuous close to 0.03%. It prints, per row:
- the contract followed on each day (runs of days): the recorded contract (archive/futures_days.csv) or, for a day not yet
  recorded, the one the record's rule gives it; "?" where none matches (the old contract may already be gone: Yahoo removes
  expired contracts within days, so earlier changes cannot be rebuilt). A day whose recorded contract is not the one Yahoo's
  symbol reads now is shown as "kept" (the record wins: not a problem); the latest day, when it flips, as "waiting";
- each change of contract in the record, with its gap: the new contract's close on the day before ÷ the old one's − 1;
- the dashboard's 1-day and 1-week changes to the last completed day, and its week to the last completed Friday (the
  brief's), from docs/data/yahoo.json (a week = the last value on or before seven days earlier), against the same change of
  the contract followed on the window's last day;
- today's live match, for information only (Yahoo's symbol can flip between contracts during a day).
Fails (exit 1) when a change of contract in the last 35 days is not recorded on the row's series (`rolls`, a list of
{date, ...} on the series or under its `meta`, which Design plan 13, Step 3 adds), or when a kept day is not shown on the
series at its recorded contract's close.
"""
from __future__ import annotations

import json
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "docs" / "data"
EPOCH = pd.Timestamp("1970-01-01")
sys.path.insert(0, str(ROOT / "pipeline"))
from futures import FUT, TOL, closes, find  # noqa: E402  (Design plan 13, Step 3: one copy of the matching, shared with the pipeline)
RECENT = 35        # days: a change this recent must be recorded on the series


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
        f = find(root, ex, cont, days=days, rid=rid)
        done, con, m = f["done"], f["contracts"], f["matches"]
        pend = f["pending"]
        day_c = {d: c for d, (c, _) in f["days"].items()}   # the day's contract: recorded, or given by the rule this run
        if pend:
            day_c[pend["date"]] = pend["on"]
        rolls = [(r["date"], r["from"], r["to"], r["to_close"], r["from_close"]) for r in f["rolls"]]
        print(f"\n{rid} ({root}=F): {len(con)} dated contracts listed; completed days {done.index[0].date()} to {done.index[-1].date()}; "
              f"{len(f['days']) - len(f['new'])} recorded, {len(f['new'])} new this run")
        lab = {}
        for d in done.index:
            c = day_c.get(d)
            if c is None:
                lab[d] = f"? (no listed contract matches{'' if m[d] is None else ', ' + m[d]})"
            elif pend and d == pend["date"]:
                lab[d] = f"{c} (waiting: Yahoo's symbol reads {pend['contract']}; a change only if the next day reads it too)"
            elif m[d] != c:
                lab[d] = f"{c} (kept: Yahoo's symbol now reads {m[d] or 'no listed contract'})"
            else:
                lab[d] = c
        runs, start = [], done.index[0]
        for i, d in enumerate(done.index[1:], 1):
            if lab[d] != lab[done.index[i - 1]]:
                runs.append((start, done.index[i - 1], lab[done.index[i - 1]]))
                start = d
        runs.append((start, done.index[-1], lab[done.index[-1]]))
        for s0, s1, c in runs:
            print(f"  {s0.date()} to {s1.date()}  {c}")
        rec = y.get(rid) or {}
        recorded = {str(x.get("date"))[:10] for x in (rec.get("rolls") or (rec.get("meta") or {}).get("rolls") or [])}
        for d, fr, to, newp, contp in rolls:
            recent = (today - d).days <= RECENT
            ok = d.strftime("%Y-%m-%d") in recorded
            gap = pct(newp, contp) if newp == newp else "–"
            print(f"  change {d.date()}: {fr} -> {to}; gap {gap} ({to} {newp:.4g} vs {fr} {contp:.4g} on the recorded day before)"
                  f"  {'recorded' if ok else ('NOT RECORDED' if recent else 'older than ' + str(RECENT) + ' days')}")
            if recent and not ok:
                bad.append(f"{rid}: change of contract on {d.date()} ({fr} -> {to}, gap {gap}) not recorded on the series")
        if len(live):
            lm = [c for c, s in con.items() if live.index[-1] in s.index and abs(s[live.index[-1]] / live.iloc[-1] - 1) <= TOL]
            print(f"  today (live, not counted): {root}=F {live.iloc[-1]:.4g} = {', '.join(lm) or 'no listed contract'}")
        c = day_c.get(done.index[-1])
        if rec.get("d") and c:
            s = series(rec)
            for d, (kc, kv, kq) in sorted(f["repointed"].items()):   # a kept day must show its recorded contract's close
                if pend and d == pend["date"]:
                    continue
                shown = s.get(d)
                ok = shown is not None and abs(shown / kv - 1) <= TOL
                print(f"  kept {d.date()}: {kc} {kv:.6g} (Yahoo's symbol {kq:.6g}); the series shows {shown if shown is not None else '–'}"
                      f"{'' if ok else '  NOT KEPT'}")
                if not ok:
                    bad.append(f"{rid}: {d.date()} is recorded on {kc} at {kv:.6g} but the series shows {shown}")
            s = s[s.index < today]
            L = s.index[-1]
            F = s[s.index.dayofweek == 4].index[-1]   # the brief's week: to the last completed Friday
            wk = lambda t: s[s.index <= t - pd.Timedelta(days=7)].index[-1]
            for lab, t1, t0 in (("1D", L, s.index[-2]), ("1W", L, wk(L)), ("week", F, wk(F))):
                fc = day_c.get(t1) or c   # the contract the day is recorded on (else the window's last day's), like for like
                own = con.get(fc) if fc else None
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
