#!/usr/bin/env python3
"""Design plan 13 follow-up (10 and 13 Dec 2026): which day each currency value lands on, on synthetic bars and quotes (no network).

Run after any change to fx_series in pipeline/fetch.py:
    python3 tools/fx-days-check.py

Yahoo's completed daily bar for a pair holds the price at the start of its stamped day; fx_series dates it on the FX day before
(no bar on 25 Dec and 1 Jan, so those are skipped), takes the live day from the last quote's time, and keeps a day's value for
good once it is final. Since 1 Jan 2025 Yahoo has no bar on 25 Dec and 1 Jan (it had one from 2012 to 2024): a holiday is skipped
only when it has no bar. Each case below builds bars and a quote, runs fx_series and asserts the dated values and what is kept.
Exit 1 on any failure.
"""
from __future__ import annotations

import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
import fetch  # noqa: E402

SID = "EURUSD"   # break 3 Aug 2010: every date below is after it
EMPTY = pd.DataFrame(columns=["id", "date", "value", "read_utc"])
T = pd.Timestamp
bad, n = [], 0


def bars(rows: list[tuple]) -> pd.DataFrame:
    """rows: (stamp, open, close)."""
    return pd.DataFrame({"o": [r[1] for r in rows], "c": [r[2] for r in rows]}, index=pd.DatetimeIndex([T(r[0]) for r in rows]))


def q(price, utc):
    return (price, T(utc, tz="UTC"))


def run(name, b, now, quote, expect: dict, keep=None, absent=(), kept=EMPTY, live=None):
    global n
    n += 1
    s, meta, k = fetch.fx_series(SID, b, T(now, tz="UTC"), kept, quote)
    probs = []
    for d, v in expect.items():
        got = s.get(T(d))
        if got is None or abs(got - v) > 1e-12:
            probs.append(f"{d}: {got} (expected {v})")
    for d in absent:
        if T(d) in s.index:
            probs.append(f"{d}: {s[T(d)]} (expected no value)")
    if keep is None and k is not None:
        probs.append(f"kept {k[1].date()} {k[2]} (expected nothing)")
    if keep is not None and (k is None or k[1] != T(keep[0]) or abs(k[2] - keep[1]) > 1e-12):
        probs.append(f"kept {k and (k[1].date(), k[2])} (expected {keep})")
    if live is not None and meta.get("fx_live") != (live or None):
        probs.append(f"fx_live {meta.get('fx_live')} (expected {live or None})")
    print(f"{'ok  ' if not probs else 'FAIL'} {name}" + ("".join(f"\n       {p}" for p in probs)))
    if probs:
        bad.append(name)


# a week: true closes Fri 4 Dec 1.07, Mon 7 1.08, Tue 8 1.09, Wed 9 1.10, Thu 10 1.11, Fri 11 1.12, Mon 14 1.13
H = [("2026-12-07", 1.07, 1.07), ("2026-12-08", 1.08, 1.08), ("2026-12-09", 1.09, 1.09)]
# (i) a normal weekday read: the bar stamped Thu is live; its close (not the rounded quote) is Thursday's, its open Wednesday's
run("(i) weekday read, Thu 10 Dec 15:00 UTC",
    bars(H + [("2026-12-10", 1.10, 1.10512)]), "2026-12-10 15:00", q(1.1051, "2026-12-10 14:59"),
    {"2026-12-04": 1.07, "2026-12-07": 1.08, "2026-12-08": 1.09, "2026-12-09": 1.10, "2026-12-10": 1.10512}, live="2026-12-10")
# (ii) Saturday, the Friday bar still holding Friday's last price
W = H + [("2026-12-10", 1.10, 1.10)]
run("(ii) Saturday read, Friday's bar still holds Friday's last price",
    bars(W + [("2026-12-11", 1.11, 1.12)]), "2026-12-12 10:00", q(1.12, "2026-12-11 21:59"),
    {"2026-12-09": 1.10, "2026-12-10": 1.11, "2026-12-11": 1.12}, keep=("2026-12-11", 1.12), live="")
# (iii) Saturday, the Friday bar collapsed to its open: Friday is the quote, kept; Thursday the bar's open
run("(iii) Saturday read, Friday's bar collapsed to its open",
    bars(W + [("2026-12-11", 1.11, 1.11)]), "2026-12-12 10:00", q(1.12, "2026-12-11 21:59"),
    {"2026-12-10": 1.11, "2026-12-11": 1.12}, keep=("2026-12-11", 1.12), live="")
# (iv) the Monday read after it: Friday stays the kept value, not Monday's open (which holds the weekend's gap)
K = pd.DataFrame({"id": [SID], "date": [T("2026-12-11")], "value": [1.12], "read_utc": ["2026-12-12 10:00"]})
run("(iv) Monday read after it, with Friday kept",
    bars(W + [("2026-12-11", 1.11, 1.11), ("2026-12-14", 1.125, 1.128)]), "2026-12-14 10:00", q(1.128, "2026-12-14 09:59"),
    {"2026-12-10": 1.11, "2026-12-11": 1.12, "2026-12-14": 1.128}, kept=K, live="2026-12-14")
# (v) Sat 26 Dec 2026: no bar on Fri 25 Dec; the last bar is stamped Thu 24 Dec, the quote timed 24 Dec
run("(v) Sat 26 Dec 2026, the last bar stamped Thu 24 Dec",
    bars([("2026-12-22", 1.20, 1.20), ("2026-12-23", 1.21, 1.21), ("2026-12-24", 1.22, 1.225)]), "2026-12-26 10:00",
    q(1.225, "2026-12-24 17:00"), {"2026-12-22": 1.21, "2026-12-23": 1.22, "2026-12-24": 1.225}, keep=("2026-12-24", 1.225),
    absent=["2026-12-25"], live="")
# (vi) history: the bar stamped Fri 26 Dec 2025 holds the 24th's close, the one stamped Fri 2 Jan 2026 the 31st's
run("(vi) history over 25 Dec 2025 and 1 Jan 2026",
    bars([("2025-12-23", 1.30, 1.30), ("2025-12-24", 1.31, 1.31), ("2025-12-26", 1.32, 1.32), ("2025-12-29", 1.33, 1.33),
          ("2025-12-30", 1.34, 1.34), ("2025-12-31", 1.35, 1.35), ("2026-01-02", 1.36, 1.36), ("2026-01-05", 1.37, 1.37),
          ("2026-01-06", 1.38, 1.385)]), "2026-01-06 15:00", q(1.385, "2026-01-06 14:59"),
    {"2025-12-22": 1.30, "2025-12-23": 1.31, "2025-12-24": 1.32, "2025-12-26": 1.33, "2025-12-29": 1.34, "2025-12-30": 1.35,
     "2025-12-31": 1.36, "2026-01-02": 1.37, "2026-01-05": 1.38, "2026-01-06": 1.385}, absent=["2025-12-25", "2026-01-01"])
# (vi-b) until 2024 Yahoo had a bar on 25 Dec: then nothing is skipped (the bar of 26 Dec holds the 25th's close, as Yahoo traded it)
run("(vi-b) history over 25 Dec 2024, when Yahoo had a bar that day",
    bars([("2024-12-23", 1.40, 1.40), ("2024-12-24", 1.41, 1.41), ("2024-12-25", 1.42, 1.42), ("2024-12-26", 1.43, 1.43),
          ("2024-12-27", 1.44, 1.44), ("2024-12-30", 1.45, 1.455)]), "2024-12-30 15:00", q(1.455, "2024-12-30 14:59"),
    {"2024-12-20": 1.40, "2024-12-23": 1.41, "2024-12-24": 1.42, "2024-12-25": 1.43, "2024-12-26": 1.44, "2024-12-27": 1.45})
# (vii) no quote: the live bar is the one stamped with the latest weekday, as before, and nothing is kept (even at 22:30 UTC)
run("(vii) no quote in the meta, weekday 22:30 UTC",
    bars(H + [("2026-12-10", 1.10, 1.105)]), "2026-12-10 22:30", None,
    {"2026-12-09": 1.10, "2026-12-10": 1.105}, live="2026-12-10")
run("(vii) a quote on a weekend day (inconsistent), Saturday read",
    bars(W + [("2026-12-11", 1.11, 1.12)]), "2026-12-12 10:00", q(1.12, "2026-12-12 09:00"),
    {"2026-12-10": 1.11, "2026-12-11": 1.12}, live="2026-12-11")
# (viii) the guard: a final value more than 10% from the day before is shown, never kept
run("(viii) a Saturday quote 17% from Thursday's close is not kept",
    bars(W + [("2026-12-11", 1.11, 1.11)]), "2026-12-12 10:00", q(1.30, "2026-12-11 21:59"),
    {"2026-12-10": 1.11, "2026-12-11": 1.30}, live="2026-12-11")
# the 22:00 UTC rule stands: a weekday read at 22:30 keeps that day's close
run("(ix) weekday read at 22:30 UTC keeps the day's close",
    bars(H + [("2026-12-10", 1.10, 1.106)]), "2026-12-10 22:30", q(1.106, "2026-12-10 21:59"),
    {"2026-12-10": 1.106}, keep=("2026-12-10", 1.106), live="")
# a thin pair whose quote is hours old is still today's
run("(x) a quote timed hours earlier the same day is still today's",
    bars(H + [("2026-12-10", 1.10, 1.103)]), "2026-12-10 11:37", q(1.103, "2026-12-10 02:02"),
    {"2026-12-09": 1.10, "2026-12-10": 1.103}, live="2026-12-10")
# ---- weekend bars (found on Sun 13 Dec 2026): for about ten pairs Yahoo quotes through the weekend in a bar stamped Saturday or
# Sunday; its open is Friday's last price, while the bar stamped Friday has collapsed to its open (Thursday's close)
C = W + [("2026-12-11", 1.11, 1.11)]
run("(xi) Sunday read, a bar stamped Sunday: Friday is its open, kept; Thursday the Friday bar's open",
    bars(C + [("2026-12-13", 1.12, 1.121)]), "2026-12-13 09:00", q(1.121, "2026-12-13 03:30"),
    {"2026-12-09": 1.10, "2026-12-10": 1.11, "2026-12-11": 1.12}, keep=("2026-12-11", 1.12), absent=["2026-12-12", "2026-12-13"], live="")
run("(xii) Saturday read, a bar stamped Saturday, Friday's bar not yet collapsed: Thursday is still its open",
    bars(W + [("2026-12-11", 1.11, 1.119), ("2026-12-12", 1.12, 1.12)]), "2026-12-12 07:00", q(1.12, "2026-12-12 03:30"),
    {"2026-12-10": 1.11, "2026-12-11": 1.12}, keep=("2026-12-11", 1.12), absent=["2026-12-12"], live="")
run("(xiii) bars stamped Saturday and Sunday: the earlier one's open is Friday's",
    bars(C + [("2026-12-12", 1.12, 1.1205), ("2026-12-13", 1.1207, 1.121)]), "2026-12-13 09:00", q(1.121, "2026-12-13 08:59"),
    {"2026-12-10": 1.11, "2026-12-11": 1.12}, keep=("2026-12-11", 1.12), absent=["2026-12-12", "2026-12-13"], live="")
run("(xiv) Sat 26 Dec 2026 with a bar stamped Saturday and none on Fri 25 Dec: its open is Thu 24 Dec's",
    bars([("2026-12-22", 1.20, 1.20), ("2026-12-23", 1.21, 1.21), ("2026-12-24", 1.22, 1.22), ("2026-12-26", 1.225, 1.2255)]), "2026-12-26 10:00",
    q(1.2255, "2026-12-26 03:30"), {"2026-12-22": 1.21, "2026-12-23": 1.22, "2026-12-24": 1.225}, keep=("2026-12-24", 1.225),
    absent=["2026-12-25", "2026-12-26"], live="")
run("(xv) a weekend bar 17% from Thursday's close is shown, never kept",
    bars(C + [("2026-12-13", 1.30, 1.30)]), "2026-12-13 09:00", q(1.30, "2026-12-13 03:30"),
    {"2026-12-10": 1.11, "2026-12-11": 1.30}, live="2026-12-11")
run("(xvi) a bar stamped Sunday but the quote timed Friday (inconsistent): Friday's own bar, nothing kept",
    bars(C + [("2026-12-13", 1.12, 1.121)]), "2026-12-13 09:00", q(1.121, "2026-12-11 21:59"),
    {"2026-12-10": 1.11, "2026-12-11": 1.11}, absent=["2026-12-13"], live="2026-12-11")
run("(xvii) a Friday already kept is not replaced by the weekend bar",
    bars(C + [("2026-12-13", 1.123, 1.123)]), "2026-12-13 09:00", q(1.123, "2026-12-13 03:30"),
    {"2026-12-10": 1.11, "2026-12-11": 1.12}, kept=K, absent=["2026-12-13"], live="")
run("(xviii) a weekend bar with no open: its close",
    bars(C + [("2026-12-13", float("nan"), 1.121)]), "2026-12-13 09:00", q(1.121, "2026-12-13 03:30"),
    {"2026-12-11": 1.121}, keep=("2026-12-11", 1.121), live="")
print(f"fx-days-check: {n - len(bad)} of {n} cases pass")
sys.exit(1 if bad else 0)
