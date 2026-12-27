#!/usr/bin/env python3
"""Design plan 13, Step 0: is each currency value on the day it belongs to?

Run after any change to how currencies are read (network: the ECB data API, and Bank Negara's API once USD/MYR comes from it):
    python3 tools/fx-check.py [--file path/to/yahoo.json]

For the 15 pairs the pipeline reads from Yahoo (the "=X" rows of YAHOO in pipeline/config.py) it compares the dashboard's
series (docs/data/yahoo.json) with the ECB's daily reference rates (set at 14:15 Frankfurt, crossed through the US dollar) over
the last 250 days both have (for USD/TWD, which the ECB stopped in 2020, the Fed's H.10 noon New York rate from FRED's
public file, DEXTAUS), and prints the mean gap to the ECB rate of the same day, the day before and the day after (ECB
business days, % in logs). A value that is a day's close is nearest the same day's fix or the next day's, never the day before:

- pairs with a local session (ringgit, yuan, won and the other Asian pairs below): the close is the local close, hours after
  the same day's fix and a day before the next, so the same-day gap must be the smallest, by a margin (LOCAL_MAX);
- pairs that trade round the clock (EUR, JPY, AUD, SGD, GBP, BRL): a close taken at the end of the day sits about 10 hours
  after the same day's fix and 14 before the next, so the day-before gap must be clearly the largest (RTC_MIN) and the same-day
  gap not much larger than the day-after one (RTC_TOL).

A value dated a day late (the start of the stamped day) shows the opposite: the day-before gap is the smallest (local pairs)
or equal to the same-day gap with the day-after gap the largest (round the clock). Note: Design plan 13 wrote the second rule
as "the day-after gap clearly the largest"; that is what the late dates of 9 Dec 2026 look like (it passes them), so the check
uses its mirror. The thresholds are set from the data of 9 Dec 2026 (see "As built" in DESIGN_PLAN_13.md): late dates give
same ÷ smaller other 1.26 to 2.64 (local) and day-before ÷ larger other 0.48 to 0.62 (round the clock); values moved to the
day before give 0.38 to 0.79 and 1.66 to 1.77.

Also: no date twice, no Saturday or Sunday, the last value not older than Data health allows; from 2025 no Yahoo pair has a value
on 25 Dec or 1 Jan unless Yahoo quoted that day and its close was kept (archive/fx_close.csv: so on Fri 25 Dec 2026, when
Asia traded), and each has one on the FX day before (Design plan 13 follow-up); and, once USD/MYR is read from
Bank Negara (Design plan 13, Step 2; skipped until its source says so), its median gap to Bank Negara's USD/MYR reference rate
on the same day under 0.1%. Exit 1 on any failure.
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd
import requests

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))
from config import YAHOO  # noqa: E402
from fetch import FX_HOLIDAYS, fx_prev  # noqa: E402

DATA = ROOT / "docs" / "data"
EPOCH = pd.Timestamp("1970-01-01")
N = 250
LOCAL = {"USDMYR", "USDMYR_YH", "USDCNY", "USDKRW", "USDINR", "USDIDR", "USDTHB", "USDPHP", "USDHKD", "USDTWD"}
LOCAL_MAX = 0.9    # local pairs: same-day gap at most 0.9 x the smaller of the other two
RTC_MIN = 1.3      # round the clock: day-before gap at least 1.3 x the larger of the other two
RTC_TOL = 1.25     # round the clock: same-day gap at most 1.25 x the day-after gap (10 against 14 hours: about equal)
MAX_AGE = 10       # days: Data health's limit for a daily series (pipeline/health.py, FREQ)
H10 = {"TWD": "DEXTAUS"}   # the ECB stopped its TWD rate on 30 Oct 2020: the Fed's H.10 noon New York rate (FRED's public file)
FRED_CSV = "https://fred.stlouisfed.org/graph/fredgraph.csv"
ECB_URL = "https://data-api.ecb.europa.eu/service/data/EXR/D.{c}.EUR.SP00.A"
BNM_REF = "https://api.bnm.gov.my/public/kl-usd-reference-rate/year/{y}/month/{m}"
# Design plan 13, Step 2: USDMYR (Bank Negara's 5pm middle rate) against Bank Negara's 3:30pm reference rate of the same day.
# Measured 9 Dec 2026: the yearly median gap was 0.051-0.087% in every full year 2017-2026 (0.076% over the last 250 days);
# the same rates a day apart give 0.13% (5pm against the next day's reference) to 0.20% (the day before's), and Yahoo's
# round-the-clock ringgit gives 0.101%: 0.1% passes the right series and fails one a day out or taken from Yahoo
BNM_MAX = 0.1
HOL_FROM = "2025-01-01"   # from this date Yahoo has no currency bar on 25 Dec and 1 Jan (it had one each year from 2012 to 2024)


def ccy_of(sid: str) -> tuple[str, bool]:
    """('MYR', False) for USDMYR and USDMYR_YH (ringgit per dollar); ('EUR', True) for EURUSD (dollars per euro)."""
    sid = sid.removesuffix("_YH")
    return (sid[:3], True) if sid.endswith("USD") else (sid[3:], False)


def ecb(c: str, start: str) -> pd.Series | None:
    for i in range(4):   # the API sometimes answers a quick caller with an HTML page: wait and ask again
        try:
            r = requests.get(ECB_URL.format(c=c), params={"startPeriod": start, "format": "csvdata"},
                             headers={"Accept": "text/csv"}, timeout=60)
            if r.status_code == 200 and r.text.startswith("KEY"):
                from io import StringIO
                df = pd.read_csv(StringIO(r.text))
                return pd.Series(df.OBS_VALUE.values, index=pd.to_datetime(df.TIME_PERIOD)).astype(float).sort_index()
        except requests.RequestException:
            pass
        time.sleep(2 * (i + 1))
    return None


def fred_csv(code: str, start: str) -> pd.Series | None:
    try:
        r = requests.get(FRED_CSV, params={"id": code, "cosd": start}, timeout=60)
        if r.status_code == 200:
            from io import StringIO
            df = pd.read_csv(StringIO(r.text))
            s = pd.Series(pd.to_numeric(df.iloc[:, 1], errors="coerce").values, index=pd.to_datetime(df.iloc[:, 0]))
            return s.dropna().sort_index()
    except requests.RequestException:
        pass
    return None


def reference(sid: str, start: str, usd: pd.Series) -> pd.Series | None:
    """The official daily rate for a pair, quoted as the pair is: the ECB's (per euro, crossed through the dollar; `usd` is
    its dollar rate), or the Fed's H.10 rate where the ECB has none."""
    c, inv = ccy_of(sid)
    if c in H10:
        return fred_csv(H10[c], start)
    if c == "EUR":
        return usd
    time.sleep(2)
    e = ecb(c, start)
    return None if e is None else ((usd / e) if inv else (e / usd)).dropna()


def series(obj: dict) -> pd.Series:
    return pd.Series(obj["v"], index=EPOCH + pd.to_timedelta(obj["d"], unit="D"), dtype="float64")


def bnm_ref(months: list[pd.Period]) -> pd.Series:
    out = {}
    for p in months:
        r = requests.get(BNM_REF.format(y=p.year, m=p.month), headers={"Accept": "application/vnd.BNM.API.v1+json"}, timeout=60)
        if r.status_code == 200:
            for x in r.json().get("data") or []:
                if x.get("rate"):
                    out[pd.Timestamp(x["date"])] = float(x["rate"])
        time.sleep(3.5)   # the API's pace (pipeline/cbwatch.py)
    return pd.Series(out, dtype="float64").sort_index()


def main() -> int:
    a = sys.argv[1:]
    y = json.loads(Path(a[a.index("--file") + 1] if "--file" in a else DATA / "yahoo.json").read_text())
    pairs = [(sid, sym) for sid, sym, *_ in YAHOO if sym.endswith("=X")]
    if "Bank Negara" in ((y.get("USDMYR") or {}).get("source") or ""):   # Design plan 13, Step 2: Bank Negara's USD/MYR, a local close too
        pairs.insert(next(i for i, p in enumerate(pairs) if p[0] == "USDMYR_YH"), ("USDMYR", "Bank Negara"))
    start = (pd.Timestamp.today() - pd.Timedelta(days=420)).strftime("%Y-%m-%d")
    usd = ecb("USD", start)
    if usd is None:
        print("fx-check: could not read the ECB's US dollar rate; nothing checked")
        return 1
    today = pd.Timestamp.today().normalize()
    bad, skipped, ok = [], [], 0
    k = pd.read_csv(ROOT / "archive" / "fx_close.csv", dtype={"id": str, "date": str})
    held = set(zip(k.id, k.date))   # the closes kept for good: a holiday Yahoo quoted through is a real value
    print(f"{'pair':<8} {'class':<6} {'same':>6} {'before':>6} {'after':>6}  {'ratio':>5}  days  dates            last        verdict")
    for sid, sym in pairs:
        if sid not in y:
            bad.append(f"{sid}: not in yahoo.json")
            continue
        s = series(y[sid])
        probs = []
        if s.index.duplicated().any():
            probs.append(f"{int(s.index.duplicated().sum())} dates twice")
        wk = s.index[s.index.dayofweek >= 5]
        if len(wk):
            probs.append(f"{len(wk)} weekend dates (last {wk[-1].date()})")
        age = (today - s.index[-1]).days
        if age > MAX_AGE:
            probs.append(f"last value {age} days old")
        if sym.endswith("=X"):   # Design plan 13 follow-up: no value on an FX holiday Yahoo has no bar for, and one on the day before
            for d in pd.date_range(HOL_FROM, s.index[-1]):
                if (d.month, d.day) in FX_HOLIDAYS and d.dayofweek < 5:
                    p = fx_prev(d)
                    if d in s.index and (sid, d.strftime("%Y-%m-%d")) not in held:
                        probs.append(f"a value on the holiday {d.date()}")
                    if p not in s.index:
                        probs.append(f"no value on {p.date()}, the FX day before the holiday {d.date()}")
        cls = "local" if sid in LOCAL else "rtc"
        line = f"{sid:<8} {cls:<6}"
        ref = reference(sid, start, usd)
        if ref is None:
            bad.append(f"{sid}: could not read its reference rate")
            continue
        E = pd.DataFrame({"same": ref, "before": ref.shift(1), "after": ref.shift(-1)}).dropna()
        j = E.join(s.rename("y"), how="inner").dropna().tail(N)
        g = {k: float(np.log(j.y / j[k]).abs().mean() * 100) for k in ("same", "before", "after")}
        if cls == "local":
            ratio = g["same"] / min(g["before"], g["after"])
            if ratio > LOCAL_MAX:
                probs.append(f"same-day gap not the smallest (×{ratio:.2f} the smaller other, limit {LOCAL_MAX})")
        else:
            ratio = g["before"] / max(g["same"], g["after"])
            if ratio < RTC_MIN:
                probs.append(f"day-before gap not clearly the largest (×{ratio:.2f} the larger other, limit {RTC_MIN})")
            if g["same"] > RTC_TOL * g["after"]:
                probs.append(f"same-day gap ×{g['same'] / g['after']:.2f} the day-after gap (limit {RTC_TOL})")
        print(f"{line} {g['same']:6.3f} {g['before']:6.3f} {g['after']:6.3f}  {ratio:5.2f}  {len(j):4d}  "
              f"{j.index[0].date()}–{j.index[-1].strftime('%m-%d')}  {s.index[-1].date()}  {'FAIL: ' + '; '.join(probs) if probs else 'pass'}")
        if probs:
            bad.append(f"{sid}: {'; '.join(probs)}")
        else:
            ok += 1
    # Design plan 13, Step 2: USD/MYR from Bank Negara's 5pm rate, against its 3:30pm reference rate
    my = y.get("USDMYR") or {}
    if "Bank Negara" in (my.get("source") or ""):
        s = series(my)
        if my.get("fx_yahoo_from"):   # the days Bank Negara has not published yet are Yahoo's: not this test's
            s = s[s.index < pd.Timestamp(my["fx_yahoo_from"])]
        months = sorted({p for p in s.index[-N:].to_period("M")})
        b = bnm_ref(months)
        j = pd.concat([s.rename("s"), b.rename("b")], axis=1, join="inner").dropna().tail(N)
        med = float(((j.s / j.b - 1).abs() * 100).median()) if len(j) else float("nan")
        verdict = "pass" if len(j) >= 20 and med < BNM_MAX else "FAIL"
        print(f"USDMYR vs Bank Negara's reference rate: median gap {med:.3f}% over {len(j)} days: {verdict}")
        if verdict != "pass":
            bad.append(f"USDMYR: median gap to Bank Negara's reference rate {med:.3f}% (limit {BNM_MAX}%)")
    else:
        skipped.append("USDMYR vs Bank Negara's reference rate: skipped until USDMYR is read from Bank Negara (Design plan 13, Step 2)")
    print()
    for x in skipped:
        print(f"  skip  {x}")
    for x in bad:
        print(f"  FAIL  {x}")
    print(f"fx-check: {ok} pass, {len(bad)} fail, {len(skipped)} skipped")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
