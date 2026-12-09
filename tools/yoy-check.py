#!/usr/bin/env python3
"""Design plan 12, Step 2: year-on-year (and other period) changes match months by date, never by row count.

Run after any change to pipeline/ (local server not needed; reads docs/data/*.json):
    python3 tools/yoy-check.py

1. For each derived change in CHECKS, recompute it by date from the published input and fail on any difference, including a
   value published at a month whose comparison month is missing (a 13-month change in disguise).
2. List every monthly series with a month missing inside its range, so a new hole is seen (informational).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import pandas as pd

DATA = Path(__file__).resolve().parent.parent / "docs" / "data"
EPOCH = pd.Timestamp("1970-01-01")
# (file, derived id, file, input id, months back, how): how = "pct" (x / x[-k] - 1) * 100, "ann" ((x / x[-k]) ** (12 / k) - 1) * 100
CHECKS = [
    ("derived", "CPI_YOY", "fred", "CPI", 12, "pct"),
    ("derived", "CORE_CPI_YOY", "fred", "CORE_CPI", 12, "pct"),
    ("derived", "CORE_CPI_3M", "fred", "CORE_CPI", 3, "ann"),
    ("derived", "M2_YOY", "fred", "M2", 12, "pct"),
    ("asia", "MY_CPI_YOY", "asia", "MY_CPI", 12, "pct"),
    ("asia", "MY_CORE_YOY", "asia", "MY_CORE_CPI", 12, "pct"),
    ("asia", "SG_CPI_YOY", "asia", "SG_CPI", 12, "pct"),
    ("asia", "MY_M2_YOY", "asia", "MY_M2", 12, "pct"),
]


def load(name: str) -> dict:
    p = DATA / f"{name}.json"
    return json.loads(p.read_text()) if p.exists() else {}


def series(obj: dict) -> pd.Series:
    return pd.Series(obj["v"], index=EPOCH + pd.to_timedelta(obj["d"], unit="D"), dtype="float64").sort_index()


def grid(s: pd.Series) -> pd.Series:
    m = s.groupby(s.index.to_period("M")).last()
    m.index = m.index.to_timestamp()
    return m.reindex(pd.date_range(m.index[0], m.index[-1], freq="MS"))


def main() -> int:
    files = {n: load(n) for n in ("fred", "derived", "asia", "leads", "cbwatch")}
    bad, checked = [], 0
    for fo, oid, fi, iid, k, how in CHECKS:
        if oid not in files[fo] or iid not in files[fi]:
            print(f"  skip {oid}: not in the data")
            continue
        out, x = grid(series(files[fo][oid])), grid(series(files[fi][iid]))
        exp = (x / x.shift(k) - 1) * 100 if how == "pct" else ((x / x.shift(k)) ** (12 / k) - 1) * 100
        idx = out.dropna().index
        e = exp.reindex(idx)
        orphan = idx[e.isna().values]   # published where the comparison month (or the month itself) is missing
        off = idx[((out.reindex(idx) - e).abs() > 1e-3 * (1 + e.abs())).fillna(False).values]
        checked += 1
        if len(orphan):
            bad.append(f"{oid}: {len(orphan)} value(s) whose comparison month is missing, e.g. {orphan[0]:%Y-%m}")
        if len(off):
            bad.append(f"{oid}: {len(off)} value(s) differ from the by-date change, e.g. {off[-1]:%Y-%m} ({out[off[-1]]:.3f} vs {e[off[-1]]:.3f})")
    holes = []
    for name, f in files.items():
        for sid, obj in f.items():
            if not isinstance(obj, dict) or "d" not in obj or len(obj["d"]) < 36:
                continue
            s = series(obj)
            gaps = pd.Series(s.index).diff().dt.days.dropna()
            if not (27 <= gaps.tail(36).median() <= 32):
                continue
            g = grid(s)
            miss = g.index[g.isna().values]
            if len(miss):
                holes.append(f"{name}:{sid} {len(miss)} ({', '.join(f'{t:%Y-%m}' for t in miss[-3:])})")
    print(f"Monthly series with a month missing inside their range ({len(holes)}), last three shown:")
    for h in holes:
        print("   " + h)
    if bad:
        print(f"\nYear-on-year check: {len(bad)} problem(s) in {checked} series")
        for b in bad:
            print(" - " + b)
        return 1
    print(f"\nYear-on-year check passed: {checked} derived changes match the by-date calculation from their published inputs.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
