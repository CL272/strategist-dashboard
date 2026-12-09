#!/usr/bin/env python3
"""Design plan 13, Step 1: re-derive FX_BREAKS (pipeline/config.py), the day from which each currency pair's Yahoo bars are
start-of-day values. Run by hand when a break is in doubt, never in the pipeline (network: Yahoo, the ECB, FRED's public file):
    python3 tools/fx-breaks.py

For each "=X" pair, on Yahoo's bars as Yahoo dates them (the reader's input, not the published series) and each day with an
official reference rate (tools/fx-check.py `reference`: the ECB's, crossed through the dollar; H.10 for the Taiwan dollar):
  stat = gap to the rate a late date would match − gap to the rate a right date would match (|log| %)
         local-session pairs: same day − day before; round-the-clock pairs: day after − day before.
Its running sum falls while dates are right and rises once they are late; the break is its lowest point, and the reader
re-dates the bars stamped after it. Accepted when (a) every calendar year after the break's year has a positive sum, (b) every
year before it a negative one (a pegged year, |sum| under 2, is "uninformative"), and (c) for EUR, JPY, SGD, GBP and AUD the
lowest point is within five trading days of the first day of a run of five bars whose open and close agree to 0.05% (the bars'
own change of shape, 3 and 4 Aug 2010). Prints each pair's break, the yearly sums and the verdict, and whether FX_BREAKS
matches. Exit 1 when a pair fails or FX_BREAKS differs.
"""
from __future__ import annotations

import importlib.util
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))
from config import FX_BREAKS, YAHOO  # noqa: E402
from fetch import fx_bars  # noqa: E402

spec = importlib.util.spec_from_file_location("fx_check", ROOT / "tools" / "fx-check.py")
fxc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fxc)
SHAPE = {"EURUSD", "USDJPY", "USDSGD", "GBPUSD", "AUDUSD"}   # pairs whose bars change shape cleanly (Design plan 13, Step 0)
PEG = 2.0   # a year whose sum is under 2 in size says nothing (USD/CNY 2005 and 2009, USD/HKD every year are near it)


def main() -> int:
    start = "2005-01-01"
    usd = fxc.ecb("USD", start)
    if usd is None:
        print("fx-breaks: could not read the ECB's dollar rate")
        return 1
    bad = []
    for sid, sym, *_ in YAHOO:
        if not sym.endswith("=X"):
            continue
        bars = fx_bars(sym, start)
        ref = fxc.reference(sid, start, usd)
        if bars is None or ref is None:
            bad.append(f"{sid}: could not read the bars or the reference rate")
            continue
        bars = bars.iloc[:-1]   # the live bar is not a completed one
        y = bars.c
        E = pd.DataFrame({"s": ref, "p": ref.shift(1), "n": ref.shift(-1)}).dropna()
        j = E.join(y.rename("y"), how="inner").dropna()
        g = lambda k: np.log(j.y / j[k]).abs() * 100   # noqa: E731
        st = (g("s") - g("p")) if sid in fxc.LOCAL else (g("n") - g("p"))
        low = st.cumsum().idxmin()
        yr = st.groupby(st.index.year).sum()
        after, before = yr[yr.index > low.year], yr[yr.index < low.year]
        probs, notes = [], []
        if not (after > 0).all():
            probs.append(f"(a) years after not all late: {', '.join(str(k) for k in after[after <= 0].index)}")
        flat = before[(before >= 0) & (before.abs() < PEG)]
        if len(flat):
            notes.append(f"uninformative (|sum| < {PEG}): {', '.join(f'{k} {v:+.1f}' for k, v in flat.items())}")
        if ((before >= 0) & (before.abs() >= PEG)).any():
            probs.append(f"(b) years before not all right: {', '.join(str(k) for k in before[before >= 0].index)}")
        if not len(before):
            notes.append("late from the start of its data: no years before")
        if sid in SHAPE:
            eq = ((bars.o - bars.c).abs() / bars.c <= 0.0005).astype(int)
            run = eq[::-1].rolling(5).min()[::-1]   # 1 where this bar and the four after agree
            w = run[(run.index >= "2010-07-01") & (run == 1)]
            shape = w.index[0] if len(w) else None
            td = len(bars.loc[min(low, shape):max(low, shape)]) - 1 if shape is not None else 99
            notes.append(f"bars change shape {shape.date() if shape is not None else '?'}, {td} trading days from the lowest point")
            if td > 5:
                probs.append(f"(c) lowest point {td} trading days from the bars' change of shape")
        cfg = FX_BREAKS.get(sid)
        if cfg != low.strftime("%Y-%m-%d"):
            probs.append(f"FX_BREAKS has {cfg}")
        yrs = " ".join(f"{k % 100:02d}:{v:+.1f}" for k, v in yr[(yr.index >= low.year - 3) & (yr.index <= low.year + 3)].items())
        print(f"{sid:<7} lowest point {low.date()}  {yrs}  {'; '.join(notes)}  {'FAIL: ' + '; '.join(probs) if probs else 'accepted'}")
        if probs:
            bad.append(f"{sid}: {'; '.join(probs)}")
        time.sleep(0.5)
    for x in bad:
        print(f"  FAIL  {x}")
    print(f"fx-breaks: {len(bad)} problems")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
