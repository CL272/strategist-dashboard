"""
Daily data pull for the strategist dashboard.

Run:  python pipeline/fetch.py
Writes JSON files into docs/data/ which the web dashboard reads.

Secrets: FRED_API_KEY (and later ESTAT_APP_ID) are read from environment
variables, or from .streamlit/secrets.toml. They are never printed or written out.
"""
from __future__ import annotations

import io
import json
import math
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd
import requests

sys.path.insert(0, str(Path(__file__).resolve().parent))
from config import ARCHIVE, FRED, FX_BREAKS, LONG_YAHOO, RBA_SMP, START_DATE, YAHOO  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "data"
ARCHIVE_DIR = ROOT / "archive"
UA = {"User-Agent": "Mozilla/5.0 (strategist-dashboard data pipeline)"}
EPOCH = pd.Timestamp("1970-01-01")


# ------------------------------------------------------------------ secrets
def _clean(val: str, name: str = "") -> str:
    """Accept a bare key, a pasted line like  FRED_API_KEY = "abc123", or a whole pasted secrets.toml."""
    lines = [ln for ln in val.strip().splitlines() if ln.strip()]
    mine = [ln for ln in lines if name and ln.strip().upper().startswith(name)]
    val = (mine or lines or [""])[0].strip()
    if "=" in val:
        val = val.split("=", 1)[1]
    val = val.strip().strip('"').strip("'").strip()
    if name == "FRED_API_KEY":   # FRED keys are exactly 32 lower-case letters/digits
        import re
        m = re.search(r"[A-Za-z0-9]{32}", val)
        if m:
            val = m.group(0).lower()
    return val


def get_secret(name: str) -> str | None:
    val = os.environ.get(name)
    if val and _clean(val, name):
        return _clean(val, name)
    for p in (ROOT / ".streamlit" / "secrets.toml", Path.cwd() / ".streamlit" / "secrets.toml"):
        if p.exists():
            try:
                import tomllib
                with open(p, "rb") as f:
                    data = tomllib.load(f)
                if data.get(name):
                    return _clean(str(data[name]), name)
            except Exception:
                pass
    return None


# ------------------------------------------------------------------ helpers
def sig(x: float, n: int = 6) -> float:
    if x == 0 or not math.isfinite(x):
        return x
    return round(x, max(0, n - 1 - int(math.floor(math.log10(abs(x))))))


def pack(s: pd.Series) -> dict:
    """Series -> compact {d: [days since 1970], v: [values]}."""
    s = s.dropna()
    s = s[~s.index.duplicated(keep="last")].sort_index()
    days = ((s.index - EPOCH) // pd.Timedelta(days=1)).astype(int).tolist()
    return {"d": days, "v": [sig(float(v)) for v in s.values]}


def unpack(obj: dict) -> pd.Series:
    idx = EPOCH + pd.to_timedelta(obj["d"], unit="D")
    return pd.Series(obj["v"], index=idx, dtype="float64")


DIAG: list[str] = []   # non-secret error notes, written to meta.json for troubleshooting


def scrub(text: str) -> str:
    for name in ("FRED_API_KEY", "ESTAT_APP_ID"):
        v = get_secret(name)
        if v:
            text = text.replace(v, "***")
    return text


def get(url: str, params: dict | None = None, tries: int = 3) -> requests.Response | None:
    """GET with retries. Errors are reported without the URL (it may hold an API key)."""
    last = None
    for i in range(tries):
        try:
            r = requests.get(url, params=params, headers=UA, timeout=30)
            if r.status_code == 200:
                return r
            last = f"HTTP {r.status_code}: {r.text[:160].strip()}"
            if 400 <= r.status_code < 500 and r.status_code != 429:
                break   # client error: retrying will not help
            if r.status_code == 429 and i < tries - 1:
                time.sleep(15 * (i + 1))   # "too many requests": the host wants a pause, so 15 then 30 seconds (20 Dec 2026)
                continue
        except requests.RequestException as e:
            last = type(e).__name__
        if i < tries - 1:
            time.sleep(2 * (i + 1))
    last = scrub(last or "unknown error")
    host = url.split("/")[2]
    print(f"      request failed ({host}): {last}")
    if len(DIAG) < 8:
        DIAG.append(f"{host}: {last}")
    return None


# ------------------------------------------------------------------ sources


def bnm_open(name: str, cols: set[str]) -> pd.DataFrame | None:
    """One file of Bank Negara's open data portal (data.bnm.gov.my/dataset/{name}.csv), dates parsed; None when it does not answer or its columns changed."""
    r = get(f"https://data.bnm.gov.my/dataset/{name}.csv", tries=2)
    if r is None:
        return None
    try:
        df = pd.read_csv(io.StringIO(r.content.decode("utf-8-sig")))
    except Exception:
        return None
    if not {"date"} | cols <= set(df.columns):
        print(f"      {name}: columns changed")
        return None
    df["date"] = pd.to_datetime(df["date"], errors="coerce")
    return df[df["date"].notna()].sort_values("date")


def fetch_yahoo(symbol: str, start: str = START_DATE) -> pd.Series | None:
    p1 = int(pd.Timestamp(start).timestamp())
    p2 = int(time.time())
    r = get(f"https://query1.finance.yahoo.com/v8/finance/chart/{requests.utils.quote(symbol)}",
            {"period1": p1, "period2": p2, "interval": "1d", "includeAdjustedClose": "true"})
    if r is None:
        return None
    res = (r.json().get("chart") or {}).get("result")
    if not res:
        return None
    res = res[0]
    ts = res.get("timestamp") or []
    ind = res.get("indicators", {})
    vals = None
    if ind.get("adjclose") and ind["adjclose"][0].get("adjclose"):
        vals = ind["adjclose"][0]["adjclose"]
    elif ind.get("quote"):
        vals = ind["quote"][0].get("close")
    if not ts or not vals:
        return None
    tz = res.get("meta", {}).get("exchangeTimezoneName", "UTC")
    idx = pd.to_datetime(ts, unit="s", utc=True).tz_convert(tz).tz_localize(None).normalize()
    s = pd.Series(vals, index=idx, dtype="float64").dropna()
    return s[s > 0] if len(s) else None


FX_KEPT = ARCHIVE_DIR / "fx_close.csv"   # Design plan 13: currency closes read after 22:00 UTC (id, date, value, read_utc)
FX_KEEP_HOUR = 22                         # after New York's close, summer or winter (the daily run is at 22:30 UTC)
FX_KEPT_AS = {"USDMYR_YH": "USDMYR"}      # Design plan 13, Step 2: Yahoo's ringgit was kept as USDMYR before it was renamed
# Design plan 13 follow-up (10 Dec 2026): since 1 Jan 2025 Yahoo has no currency bar on these days (the only weekdays without one
# for EUR, JPY, MYR, KRW; from 2012 to 2024 it had one each year): when the day has no bar, the day before a bar stamped after it
# is the weekday before the holiday
FX_HOLIDAYS = {(12, 25), (1, 1)}
FX_QUOTE_TOL = 2e-4                       # Yahoo rounds the last quote (EURUSD 1.0868 against the bar's 1.0868384): within 0.02% the bar's close is used
FX_KEEP_JUMP = 0.10                       # a kept value is never overwritten: never keep one more than 10% from the day before


def fx_prev(d: pd.Timestamp, stamps=None) -> pd.Timestamp:
    """The FX day before d: the previous weekday, skipping an FX holiday that has no bar (all of them when `stamps` is None)."""
    d = d - pd.offsets.BDay(1)
    while (d.month, d.day) in FX_HOLIDAYS and (stamps is None or d not in stamps):
        d = d - pd.offsets.BDay(1)
    return d


def fx_bars(symbol: str, start: str = START_DATE) -> pd.DataFrame | None:
    """A currency pair's daily bars from Yahoo: open and close, indexed by the stamped London date. The last quote rides along as
    `df.attrs["quote"]` = (price, UTC time), from the chart's meta (regularMarketPrice, regularMarketTime), or None."""
    r = get(f"https://query1.finance.yahoo.com/v8/finance/chart/{requests.utils.quote(symbol)}",
            {"period1": int(pd.Timestamp(start).timestamp()), "period2": int(time.time()), "interval": "1d"})
    if r is None:
        return None
    res = (r.json().get("chart") or {}).get("result")
    if not res or not res[0].get("timestamp") or not res[0].get("indicators", {}).get("quote"):
        return None
    res = res[0]
    q = res["indicators"]["quote"][0]
    tz = res.get("meta", {}).get("exchangeTimezoneName", "Europe/London")
    idx = pd.to_datetime(res["timestamp"], unit="s", utc=True).tz_convert(tz).tz_localize(None).normalize()
    df = pd.DataFrame({"o": q.get("open"), "c": q.get("close")}, index=idx, dtype="float64")
    df = df[~df.index.duplicated(keep="last")].sort_index()
    df = df[df.c > 0]
    m = res.get("meta") or {}
    px, tm = m.get("regularMarketPrice"), m.get("regularMarketTime")
    df.attrs["quote"] = (float(px), pd.Timestamp(int(tm), unit="s", tz="UTC")) if px and tm else None
    return df


def fx_kept() -> pd.DataFrame:
    if FX_KEPT.exists():
        return pd.read_csv(FX_KEPT, parse_dates=["date"], dtype={"id": str})
    return pd.DataFrame(columns=["id", "date", "value", "read_utc"])


def fx_series(sid: str, bars: pd.DataFrame, now: pd.Timestamp, kept: pd.DataFrame,
              quote: tuple | None = None) -> tuple[pd.Series, dict, tuple | None]:
    """Design plan 13, Step 1: each value on the day it belongs to. Returns (series, meta, close to keep or None).
    From the pair's break (FX_BREAKS) a completed bar stamped D holds the price at the start of D, i.e. the close of the FX day
    before (fx_prev: Monday's becomes Friday's; the bar of 26 Dec the 24th's when 25 Dec has no bar); before it nothing moves. At the seam the first
    re-dated bar falls on the break day itself, which keeps its own end-of-day bar.
    The live day (follow-up of 10 Dec 2026) is L, the London date of the last quote's time (`quote`, else bars.attrs["quote"]):
    the bar stamped L is the live bar, L's value is its close (the quote's price when the two differ by more than Yahoo's
    rounding, 0.02%: the bar was collapsed after its day) and the live bar's open gives the FX day before L. L's
    value is final once London's date is past L (a weekend read gives Friday's), or read at or after 22:00 UTC on L: then it
    is kept for good (unless not positive or more than 10% from the day before).
    A weekend bar (found on Sun 13 Dec 2026): for about ten of the fifteen pairs Yahoo goes on quoting on Saturday and Sunday,
    in a bar stamped with that weekend day that is gone again by Monday. Its open is the last price of the FX day before
    (Friday; against Friday's last hourly price: AUD/USD, USD/SGD, GBP/USD and USD/HKD equal, the Asian pairs within about
    0.1%), while the bar stamped Friday has by then collapsed to its own open, Thursday's close. So with the last quote and
    the last bar both on the same weekend day, the FX day before it (fx_prev) takes the open of the earliest weekend bar, and
    that value is final and kept; the bar stamped with that FX day gives the day before it, as a live bar does.
    Without a usable quote (no time, the last bar not stamped with the quote's day) the live bar is the one stamped with the
    latest weekday and nothing is kept.
    Order of precedence for a date: a kept close, the live quote or the weekend bar's open, a completed bar, the live open."""
    brk = pd.Timestamp(FX_BREAKS[sid]) if sid in FX_BREAKS else None
    now = now.tz_convert("UTC") if now.tzinfo else now.tz_localize("UTC")
    today = now.tz_convert("Europe/London").tz_localize(None).normalize()
    if brk is None:   # no break found for this pair: the bars as Yahoo dates them
        return bars.c.dropna(), {}, None
    quote = quote if quote is not None else bars.attrs.get("quote")
    stamps = set(bars.index)
    L = px = wk = None   # wk: the earliest bar of a weekend Yahoo is quoting through; its open is the FX day before's last price
    if quote and quote[0] and quote[1] is not None:
        L = quote[1].tz_convert("Europe/London").tz_localize(None).normalize()
        if not len(bars) or bars.index[-1] != L or L > today:
            L = None   # inconsistent: fall back
        elif L.dayofweek >= 5:
            L = fx_prev(L, stamps)            # the FX day the weekend follows (Friday; Thursday when Friday is 25 Dec or 1 Jan)
            wk = bars[bars.index > L].iloc[0]
        else:
            px = float(quote[0])
    if L is not None:
        wd = L
    else:
        wd = today if today.dayofweek < 5 else today - pd.offsets.BDay(1)   # the latest weekday, London
    b = bars[bars.index <= wd]
    live = b.iloc[-1] if len(b) and b.index[-1] == wd else None
    done = b.iloc[:-1] if live is not None else b
    old, new = done.c[done.index <= brk], done.c[done.index > brk].copy()
    new.index = pd.DatetimeIndex([fx_prev(d, stamps) for d in new.index])
    s = pd.concat([new[new.index > brk], old]).sort_index()   # the seam: the break day keeps its own bar
    s = s[~s.index.duplicated(keep="first")]
    meta, keep = {"fx_break": brk.strftime("%Y-%m-%d")}, None
    if live is not None or wk is not None:
        if live is not None:
            prev = fx_prev(wd, stamps)
            if prev not in s.index and pd.notna(live.o) and live.o > 0:
                s.loc[prev] = live.o
        if wk is not None:   # read on a weekend: the weekend bar's open (its close if it has none)
            v = next((float(x) for x in (wk.o, wk.c) if pd.notna(x) and x > 0), None)
        else:
            c = float(live.c) if pd.notna(live.c) else None   # the bar's close, unless the quote differs by more than Yahoo's rounding
            v = px if px is not None and (c is None or abs(px / c - 1) > FX_QUOTE_TOL) else c   # (the bar collapsed after its day)
        if v is not None:
            s.loc[wd] = v
            meta["fx_live"] = wd.strftime("%Y-%m-%d")   # provisional until it is kept
            final = today > wd or (now.dayofweek < 5 and now.hour >= FX_KEEP_HOUR and now.normalize().tz_localize(None) == wd)
            before = s[s.index < wd]
            sane = v > 0 and (not len(before) or abs(v / before.iloc[-1] - 1) <= FX_KEEP_JUMP)
            if L is not None and final and sane:
                keep = (sid, wd, v, now.strftime("%Y-%m-%d %H:%M"))
    k = kept[kept.id.isin([sid, FX_KEPT_AS.get(sid)])] if len(kept) else kept
    for d, v in zip(pd.to_datetime(k.date), k.value):   # a kept close is never overwritten
        s.loc[d] = float(v)
        if meta.get("fx_live") == d.strftime("%Y-%m-%d"):
            meta.pop("fx_live")
        if keep and keep[1] == d:
            keep = None   # already kept
    if keep:
        s.loc[keep[1]] = keep[2]
        meta.pop("fx_live", None)
    return s.sort_index(), meta, keep


def fetch_fx(sid: str, symbol: str, now: pd.Timestamp | None = None) -> tuple[pd.Series | None, dict, tuple | None]:
    bars = fx_bars(symbol)
    if bars is None or not len(bars):
        return None, {}, None
    return fx_series(sid, bars, now if now is not None else pd.Timestamp.now(tz="UTC"), fx_kept())


def fx_keep(rows: list[tuple]) -> None:
    """Append closes read after 22:00 UTC to the archive; a date already kept stays as it was first kept."""
    if not rows:
        return
    k = fx_kept()
    have = set(zip(k.id, pd.to_datetime(k.date)))
    add = pd.DataFrame([r for r in rows if (r[0], r[1]) not in have], columns=["id", "date", "value", "read_utc"])
    if not len(add):
        return
    k = pd.concat([k, add]) if len(k) else add
    ARCHIVE_DIR.mkdir(exist_ok=True)
    k.sort_values(["id", "date"]).to_csv(FX_KEPT, index=False, date_format="%Y-%m-%d")


# FRED allows 120 requests a minute for a key. The loop used to wait 0.2 seconds after each of its series, which with quick answers
# ran past that: on 20 Dec 2026, with 421 series, FRED answered "too many requests" and two series kept their previous figures.
# One series every 0.62 seconds is about 97 a minute; 421 series take about four and a half minutes.
FRED_GAP = 0.62


def fetch_fred(series_id: str, api_key: str | None, start: str = START_DATE) -> pd.Series | None:
    s = None
    if api_key:
        r = get("https://api.stlouisfed.org/fred/series/observations",
                {"series_id": series_id, "api_key": api_key, "file_type": "json",
                 "observation_start": start})
        if r is not None:
            obs = r.json().get("observations", [])
            s = pd.Series({pd.Timestamp(o["date"]): o["value"] for o in obs})
    if s is None and not api_key:   # no key (a local run): the public file. With a key it is no fallback: from GitHub's servers it
        # times out, three waits of 30 seconds for each series the API refused (20 Dec 2026)
        r = get("https://fred.stlouisfed.org/graph/fredgraph.csv", {"id": series_id, "cosd": start})
        if r is None:
            return None
        from io import StringIO
        df = pd.read_csv(StringIO(r.text))
        s = pd.Series(df.iloc[:, 1].values, index=pd.to_datetime(df.iloc[:, 0]))
    if s is None:
        return None
    s = pd.to_numeric(s, errors="coerce").dropna()
    return s if len(s) else None


# ------------------------------------------------------------------ derived
def asof(s: pd.Series, idx: pd.DatetimeIndex) -> pd.Series:
    """Value of s as of each date in idx (last known value, no look-ahead)."""
    s = s.dropna().sort_index()
    return s.reindex(s.index.union(idx)).ffill().reindex(idx)


def build_derived(f: dict[str, pd.Series]) -> dict[str, tuple[pd.Series, dict]]:
    out = {}

    def need(*keys):
        return all(k in f and f[k] is not None and len(f[k]) for k in keys)

    if need("FED_ASSETS", "TGA", "RRP"):
        idx = f["FED_ASSETS"].index
        net = f["FED_ASSETS"] / 1000 - asof(f["TGA"], idx) / 1000 - asof(f["RRP"], idx)
        out["NET_LIQ"] = (net / 1000, dict(label="Fed net liquidity", unit="USD tn", kind="level",
                          note="Fed total assets − TGA − ON RRP (weekly, Wednesday)"))
        out["FED_ASSETS_TN"] = (f["FED_ASSETS"] / 1e6, dict(label="Fed total assets", unit="USD tn", kind="level"))
        out["TGA_TN"] = (asof(f["TGA"], idx) / 1e6, dict(label="Treasury General Account", unit="USD tn", kind="level"))
        out["RRP_TN"] = (asof(f["RRP"], idx) / 1000, dict(label="Overnight reverse repo", unit="USD tn", kind="level"))
    if need("RESERVES"):
        out["RESERVES_TN"] = (f["RESERVES"] / 1e6, dict(label="Bank reserves", unit="USD tn", kind="level"))
    if need("RESERVES", "GDP"):
        idx = f["RESERVES"].index
        out["RES_GDP"] = (f["RESERVES"] / 1000 / asof(f["GDP"], idx) * 100,
                          dict(label="Reserves / nominal GDP", unit="%", kind="level",
                               note="Weekly reserves over latest quarterly nominal GDP (SAAR)"))
    if need("RESERVES", "BANK_ASSETS"):
        idx = f["RESERVES"].index
        out["RES_ASSETS"] = (f["RESERVES"] / 1000 / asof(f["BANK_ASSETS"], idx) * 100,
                             dict(label="Reserves / bank assets", unit="%", kind="level",
                                  note="Reserves over total assets of all US commercial banks"))

    if need("FED_ASSETS", "ECB_ASSETS", "BOJ_ASSETS", "FX_USDEUR", "FX_JPYUSD"):
        idx = f["FED_ASSETS"].index
        fed = f["FED_ASSETS"] / 1e6
        ecb = asof(f["ECB_ASSETS"], idx) * asof(f["FX_USDEUR"], idx) / 1e6
        boj = asof(f["BOJ_ASSETS"], idx) * 1e8 / asof(f["FX_JPYUSD"], idx) / 1e12
        start = max(f["ECB_ASSETS"].index.min(), f["BOJ_ASSETS"].index.min())
        keep = idx >= start
        out["GCB_FED"] = (fed[keep], dict(label="Fed", unit="USD tn", kind="level"))
        out["GCB_ECB"] = (ecb[keep], dict(label="ECB", unit="USD tn", kind="level"))
        out["GCB_BOJ"] = (boj[keep], dict(label="BoJ", unit="USD tn", kind="level"))
        out["GCB_TOTAL"] = ((fed + ecb + boj)[keep], dict(label="Fed + ECB + BoJ", unit="USD tn", kind="level",
                            note="In USD at market FX; BoJ is monthly, carried forward"))

    if need("SOFR", "IORB"):
        idx = f["SOFR"].index[f["SOFR"].index >= f["IORB"].index.min()]
        out["SOFR_IORB"] = ((f["SOFR"].reindex(idx) - asof(f["IORB"], idx)) * 100,
                            dict(label="SOFR − IORB", unit="bp", kind="level"))
    if need("EFFR", "IORB"):
        idx = f["EFFR"].index[f["EFFR"].index >= f["IORB"].index.min()]
        out["EFFR_IORB"] = ((f["EFFR"].reindex(idx) - asof(f["IORB"], idx)) * 100,
                            dict(label="EFFR − IORB", unit="bp", kind="level"))
    if need("M2"):
        m2 = month_grid(f["M2"])   # Design plan 12: by date
        out["M2_YOY"] = (((m2 / m2.shift(12) - 1) * 100).dropna(), dict(label="US M2 YoY", unit="%", kind="level"))
    for k, lab in (("HY_OAS", "US HY spread"), ("IG_OAS", "US IG spread"), ("EUR_HY_OAS", "Euro HY spread"),
                   ("ASIA_CORP_OAS", "Asia EM corporate spread"), ("BAA_10Y", "Moody's Baa − 10Y")):
        if need(k):
            out[k + "_BP"] = (f[k] * 100, dict(label=lab, unit="bp", kind="level"))
    out.update(build_regime(f))
    return out


# ------------------------------------------------------------------ regime model
REGIMES = {1: "Goldilocks", 2: "Overheat", 3: "Stagflation", 4: "Slowdown"}


def _monthly(s: pd.Series) -> pd.Series:
    return s.resample("MS").mean()


# ---- Design plan 12, Step 2: periods by date. A change over k months compares a month with the month k months earlier, never with
# the row k places back: when a month was never published (the US shutdown left October 2025 out of CPI, unemployment and ten other
# series), a row count turns the next year's figures into 13-month changes. So every monthly series is put on a complete month grid
# first (a month never published stays empty), shifts and windows run on the grid, and dropna() comes last.
def month_grid(s: pd.Series, how: str = "last") -> pd.Series:
    """Every month from the first reading to the last, month-start index (the month's last value, or its mean); a month never
    published is empty."""
    s = s.dropna().sort_index()
    if not len(s):
        return s.astype("float64")
    g = s.groupby(s.index.to_period("M"))
    m = g.last() if how == "last" else g.mean()
    m.index = m.index.to_timestamp()
    return m.reindex(pd.date_range(m.index[0], m.index[-1], freq="MS"))


def quarter_grid(s: pd.Series) -> pd.Series:
    """Every quarter from the first reading to the last, quarter-start index; a quarter never published is empty."""
    s = s.dropna().sort_index()
    if not len(s):
        return s.astype("float64")
    q = s.groupby(s.index.to_period("Q")).last()
    q.index = q.index.to_timestamp()
    return q.reindex(pd.date_range(q.index[0], q.index[-1], freq="QS"))


def avg3(s: pd.Series) -> pd.Series:
    """3-month average on a month grid: the months published among the month and the two before, at least two of them, and only
    at a month that has its own reading (the owner's decision 1, Design plan 12)."""
    r = s.rolling(3, min_periods=2).mean().where(s.notna())
    r.iloc[:2] = float("nan")   # a series' first average is still at its third month: the rule is for months missing inside it
    return r


def _z(x: pd.Series, window: int = 120, min_periods: int = 60) -> pd.Series:
    """Rolling 10-year z-score (only past data), clipped at ±3 so COVID doesn't dominate."""
    m = x.rolling(window, min_periods=min_periods).mean()
    sd = x.rolling(window, min_periods=min_periods).std()
    return ((x - m) / sd).clip(-3, 3)


def _confirm(q: pd.Series, n: int = 2) -> pd.Series:
    """Only switch regime after the new reading has held for n consecutive months."""
    out, cur, run, last = [], None, 0, None
    for v in q.values:
        run = run + 1 if v == last else 1
        last = v
        if cur is None or (v != cur and run >= n):
            cur = v
        out.append(cur)
    return pd.Series(out, index=q.index, dtype="float64")


def build_regime(f: dict[str, pd.Series]) -> dict[str, tuple[pd.Series, dict]]:
    """
    Growth x inflation regime (Investment Clock / All Weather family).

    Inputs -> year-on-year rates -> z-scores against ALL past data (expanding window, min 5 years)
    -> Growth and Inflation composites. Direction = change in the 3-month average over 6 months.
    The regime switches only after two consecutive months agree. Three alternative constructions are
    kept for a robustness check: 10-year rolling z, 3-month momentum, and a scale-free sign vote.
    """
    out = {}
    have = lambda k: k in f and f[k] is not None and len(f[k]) > 24
    yoy = lambda s: (s / s.shift(12) - 1) * 100
    g_in, i_in = {}, {}
    if have("CFNAI"):
        g_in["CFNAI"] = ("Chicago Fed activity index (3m avg)", _monthly(f["CFNAI"]).rolling(3).mean())
    if have("INDPRO"):
        g_in["INDPRO"] = ("Industrial production YoY", yoy(_monthly(f["INDPRO"])))
    if have("PAYEMS"):
        g_in["PAYEMS"] = ("Payrolls YoY", yoy(_monthly(f["PAYEMS"])))
    if have("RETAIL_REAL"):
        g_in["RETAIL_REAL"] = ("Real retail sales YoY", yoy(_monthly(f["RETAIL_REAL"])))
    if have("CLAIMS"):
        c = _monthly(f["CLAIMS"])
        g_in["CLAIMS"] = ("Jobless claims YoY (inverted)", -100 * (c / c.shift(12)).apply(math.log))
    if have("CPI"):
        i_in["CPI"] = ("Headline CPI YoY", yoy(_monthly(f["CPI"])))
    if have("CORE_CPI"):
        cc = _monthly(f["CORE_CPI"])
        i_in["CORE_CPI"] = ("Core CPI YoY", yoy(cc))
        i_in["CORE_CPI_3M"] = ("Core CPI 3m annualised", ((cc / cc.shift(3)) ** 4 - 1) * 100)
    if have("CORE_PCE"):
        i_in["CORE_PCE"] = ("Core PCE YoY", yoy(_monthly(f["CORE_PCE"])))
    if len(g_in) < 3 or len(i_in) < 2:
        return out

    def z_exp(x):
        m, sd = x.expanding(60).mean(), x.expanding(60).std()
        return ((x - m) / sd).clip(-3, 3)

    def z_roll(x):
        m, sd = x.rolling(120, min_periods=60).mean(), x.rolling(120, min_periods=60).std()
        return ((x - m) / sd).clip(-3, 3)

    def composite(inputs, zf, prefix=None, side=None):
        zs = {}
        for k, (label, x) in inputs.items():
            z = zf(x.dropna())
            zs[k] = z
            if prefix:
                out[f"{prefix}_{k}"] = (z, dict(label=label, unit="z", kind="level", side=side))
        df = pd.DataFrame(zs)
        need = max(2, len(inputs) - 2)
        return df.mean(axis=1, skipna=True).where(df.notna().sum(axis=1) >= need).dropna()

    def mom(c, k):   # Design plan 12: the change over k months of the 3-month average, on the month grid
        s = avg3(month_grid(c))
        return (s - s.shift(k)).dropna()

    def quad(gm, im):
        idx = gm.index.intersection(im.index)
        gm, im = gm.reindex(idx), im.reindex(idx)
        q = pd.Series(4.0, index=idx)
        q[(gm >= 0) & (im < 0)] = 1
        q[(gm >= 0) & (im >= 0)] = 2
        q[(gm < 0) & (im >= 0)] = 3
        return q

    def sign_vote(inputs, k):
        df = pd.DataFrame({key: (lambda s: (s - s.shift(k)))(avg3(month_grid(x))).apply(lambda v: v if pd.isna(v) else (1 if v > 0 else (-1 if v < 0 else 0)))
                           for key, (_, x) in inputs.items()})
        need = max(2, len(inputs) - 2)
        return df.mean(axis=1).where(df.notna().sum(axis=1) >= need).dropna()

    Ge = composite(g_in, z_exp, "RZG", "growth")
    Ie = composite(i_in, z_exp, "RZI", "inflation")
    Gr, Ir = composite(g_in, z_roll), composite(i_in, z_roll)
    gm6, im6 = mom(Ge, 6), mom(Ie, 6)
    methods = {
        "A": quad(gm6, im6),                                        # default (before confirmation)
        "B": quad(mom(Gr, 6), mom(Ir, 6)),                          # 10-year rolling z
        "C": quad(mom(Ge, 3), mom(Ie, 3)),                          # faster: 3-month momentum
        "D": quad(sign_vote(g_in, 6), sign_vote(i_in, 6)),          # no scaling: vote on direction
        "OLD": quad(mom(Gr, 3), mom(Ir, 3)),                        # previous model (10y rolling, 3m)
    }
    q = _confirm(methods["A"], 2)
    # agreement: how many of the 4 constructions give the same reading as the latest (unconfirmed) signal
    agree = pd.DataFrame({k: methods[k] for k in "ABCD"}).reindex(q.index)
    agree = agree.eq(methods["A"].reindex(q.index), axis=0).sum(axis=1)
    # strength: how far the weaker of the two signals is from zero, in units of its own typical size
    gsd, isd = gm6.abs().expanding(60).median(), im6.abs().expanding(60).median()
    strength = pd.concat([(gm6.abs() / gsd), (im6.abs() / isd)], axis=1).min(axis=1).reindex(q.index)

    note = "Monthly, dated to the data month; most inputs are published 2-6 weeks after month end."
    out["REG_G"] = (Ge, dict(label="Growth composite (level vs history)", unit="z", kind="level", note=note))
    out["REG_I"] = (Ie, dict(label="Inflation composite (level vs history)", unit="z", kind="level", note=note))
    out["REG_GM"] = (gm6, dict(label="Growth momentum (6m)", unit="z", kind="level", note=note))
    out["REG_IM"] = (im6, dict(label="Inflation momentum (6m)", unit="z", kind="level", note=note))
    out["REG_QUAD"] = (q, dict(label="Regime", unit="", kind="level", note=note, names=REGIMES))
    out["REG_AGREE"] = (agree.astype(float), dict(label="Methods agreeing (of 4)", unit="", kind="level"))
    out["REG_STRENGTH"] = (strength.dropna(), dict(label="Signal strength", unit="x", kind="level"))
    for k, lab in (("A", "6m momentum, all-history z (unconfirmed)"), ("B", "6m momentum, 10-year rolling z"),
                   ("C", "3m momentum, all-history z"), ("D", "6m momentum, sign vote (no scaling)"), ("OLD", "Previous model: 3m, 10-year rolling z")):
        out[f"REG_Q_{k}"] = (methods[k], dict(label=lab, unit="", kind="level"))

    # NY Fed yield-curve recession model (Estrella & Mishkin probit), 12 months ahead
    curve = f.get("CURVE_3m10y_LONG")
    if curve is None or not len(curve):
        curve = f.get("CURVE_3m10y")
    if curve is not None and len(curve):
        sp = _monthly(curve)
        prob = sp.apply(lambda x: 50 * (1 + math.erf((-0.5333 - 0.6330 * x) / math.sqrt(2))))
        out["REC_PROB_NYF"] = (prob, dict(label="Recession probability, 12m ahead (NY Fed curve model)", unit="%", kind="level",
                               note="Probit on the monthly-average 10y-3m Treasury spread: P = Φ(−0.5333 − 0.6330 × spread)"))
    if have("CLAIMS"):
        out["CLAIMS_4WK"] = (f["CLAIMS"].rolling(4).mean() / 1000, dict(label="Initial jobless claims, 4-week avg", unit="k", kind="level"))
    if have("CORE_CPI"):
        cc = _monthly(f["CORE_CPI"])
        out["CORE_CPI_YOY"] = (yoy(cc), dict(label="Core CPI YoY", unit="%", kind="level"))
        out["CORE_CPI_3M"] = (((cc / cc.shift(3)) ** 4 - 1) * 100, dict(label="Core CPI 3m annualised", unit="%", kind="level"))
    if have("CPI"):
        out["CPI_YOY"] = (yoy(_monthly(f["CPI"])), dict(label="Headline CPI YoY", unit="%", kind="level"))
    if have("CORE_PCE"):
        out["CORE_PCE_YOY"] = (yoy(_monthly(f["CORE_PCE"])), dict(label="Core PCE YoY", unit="%", kind="level"))
    out.update(build_lei(f))
    out.update(build_long_assets(f))
    return out


LEI_PARTS = [  # (key, label, transform, sign)  transform: 'pct' monthly % change, 'diff' monthly difference
    ("AWHMAN", "Weekly hours, manufacturing", "diff", 1),
    ("CLAIMS", "Initial jobless claims", "pct", -1),
    ("ACOGNO", "Consumer goods orders", "pct", 1),
    ("PHILLY_NO", "Philly Fed new orders", "diff", 1),
    ("NEWORDER", "Core capital goods orders", "pct", 1),
    ("PERMIT", "Building permits", "pct", 1),
    ("LH_SPX", "S&P 500", "pct", 1),
    ("NFCI", "Financial conditions (NFCI)", "diff", -1),
    ("T10YFF", "10Y − fed funds spread", "diff", 1),
    ("UMCSENT", "Consumer sentiment", "diff", 1),
]


def build_lei(f: dict[str, pd.Series]) -> dict[str, tuple[pd.Series, dict]]:
    """DIY leading index following the Conference Board method with free FRED/Yahoo proxies:
    monthly changes, each scaled by the inverse of its volatility (weights sum to 1), summed and cumulated."""
    ch = {}
    for key, label, tr, sgn in LEI_PARTS:
        if key not in f or f[key] is None or len(f[key]) < 60:
            continue
        m = _monthly(f[key])   # Design plan 12: the month grid, so a change never spans a missing month
        x = (m / m.shift(1) - 1) * 100 if tr == "pct" else m - m.shift(1)
        ch[key] = sgn * x.replace([float("inf"), float("-inf")], float("nan"))
    if len(ch) < 6:
        return {}
    df = pd.DataFrame(ch).loc["1965":]
    w = 1 / df.std()
    w = w / w.sum()
    contrib = df.mul(w, axis=1)
    avail = df.notna().mul(w, axis=1).sum(axis=1)
    r = (contrib.sum(axis=1) / avail).where(df.notna().sum(axis=1) >= 6).dropna()
    idx = (1 + r / 100).cumprod()
    idx = idx / idx.loc["2016"].mean() * 100 if len(idx.loc["2016"]) else idx
    g6 = ((idx / idx.shift(6)) ** 2 - 1) * 100
    six = df.rolling(6).sum()
    diff = (six > 0).sum(axis=1) / six.notna().sum(axis=1) * 100
    src = "Dashboard calculation (Conference Board method) from FRED: AWHMAN, ICSA, ACOGNO, NOCDFSA066MSFRBPHI, NEWORDER, PERMIT, NFCI, T10YFF, UMCSENT; S&P 500 from Yahoo Finance"
    out = {
        "LEI_IDX": (idx, dict(label="DIY leading index (2016 = 100)", unit="idx", kind="level", source=src)),
        "LEI_6M": (g6.dropna(), dict(label="Leading index, 6-month change annualised", unit="%", kind="level", source=src)),
        "LEI_DIFF": (diff.dropna(), dict(label="Leading index diffusion (% of components rising, 6m)", unit="%", kind="level", source=src)),
    }
    for key, label, _, _ in LEI_PARTS:
        if key in contrib:
            out[f"LEIC_{key}"] = (contrib[key].rolling(6).sum().dropna(), dict(label=label, unit="pts", kind="level", source=src))
    return out


def build_long_assets(f: dict[str, pd.Series]) -> dict[str, tuple[pd.Series, dict]]:
    """Monthly total-return style indices back to the 1960s-70s, for regime statistics."""
    out = {}
    if "LH_SPX" in f:
        out["LH_SPX"] = (f["LH_SPX"].dropna(), dict(label="S&P 500 (price)", unit="idx", kind="price", source="Yahoo Finance (^GSPC), monthly"))
    if "LH_USD" in f:
        out["LH_USD"] = (f["LH_USD"].dropna(), dict(label="US dollar index", unit="idx", kind="price", source="Yahoo Finance (DX-Y.NYB), monthly"))
    if "LH_GSCI" in f:
        out["LH_GSCI"] = (f["LH_GSCI"].dropna(), dict(label="Commodities (S&P GSCI)", unit="idx", kind="price", source="Yahoo Finance (^SPGSCI), monthly"))
    if "GS10" in f and len(f["GS10"]) > 60:
        y = _monthly(f["GS10"]).dropna() / 100
        dur = (1 - (1 + y / 2) ** -20) / y          # modified duration of a 10-year par bond
        ret = y.shift(1) / 12 - dur.shift(1) * (y - y.shift(1))
        out["LH_UST10"] = ((1 + ret.fillna(0)).cumprod() * 100, dict(label="10Y Treasury (approx. total return)", unit="idx", kind="price",
                           source="Calculated from FRED GS10: yield income − duration × yield change"))
    if "TB3MS" in f and len(f["TB3MS"]) > 60:
        y = _monthly(f["TB3MS"]).dropna() / 100
        out["LH_CASH"] = ((1 + (y.shift(1) / 12).fillna(0)).cumprod() * 100, dict(label="Cash (3M T-bills)", unit="idx", kind="price",
                          source="Calculated from FRED TB3MS"))
    if "WTI_LONG" in f and len(f["WTI_LONG"]) > 60:
        out["LH_OIL"] = (_monthly(f["WTI_LONG"]).dropna(), dict(label="WTI crude oil", unit="USD/bbl", kind="price", source="FRED (WTISPLC), monthly"))
    return out


# ------------------------------------------------------------------ archive
def merge_archive(sid: str, new: pd.Series | None, published: pd.Series | None) -> pd.Series | None:
    """Append-only history: archive CSV + last published data + today's fetch (newest wins)."""
    parts = []
    path = ARCHIVE_DIR / f"{sid}.csv"
    if path.exists():
        a = pd.read_csv(path, parse_dates=["date"]).set_index("date")["value"]
        parts.append(a)
    if published is not None:
        parts.append(published)
    if new is not None:
        parts.append(new)
    if not parts:
        return None
    merged = pd.concat(parts)
    merged = merged[~merged.index.duplicated(keep="last")].sort_index().dropna()
    if new is not None:   # only rewrite the archive when we actually got fresh data
        ARCHIVE_DIR.mkdir(exist_ok=True)
        merged.rename("value").rename_axis("date").to_csv(path, date_format="%Y-%m-%d")
    return merged


# ------------------------------------------------------------------ main
def load_existing(name: str) -> dict:
    p = OUT / name
    if p.exists():
        try:
            return json.loads(p.read_text())
        except Exception:
            pass
    return {}


def write(name: str, obj: dict):
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / name).write_text(json.dumps(obj, separators=(",", ":")))


TIMINGS: dict[str, float] = {}


def _lap(name: str, t0: list) -> None:
    now = time.time()
    TIMINGS[name] = round(now - t0[0], 1)
    t0[0] = now


def main() -> int:
    status = {}
    t0 = [time.time()]
    fred_key = get_secret("FRED_API_KEY")
    print(f"FRED API key: {'found' if fred_key else 'not set - using public CSV download'}")

    # --- Yahoo
    old = load_existing("yahoo.json")
    yahoo = {}
    print(f"Yahoo: {len(YAHOO)} series")
    kept = []
    for sid, sym, label, group, kind, unit in YAHOO:
        meta = dict(label=label, group=group, kind=kind, unit=unit, source=f"Yahoo Finance ({sym})")
        if sym.endswith("=X"):   # Design plan 13, Step 1: currency pairs, each value on its own day (fx_series)
            s, extra, keep = fetch_fx(sid, sym)
            meta.update(extra)
            if keep and s is not None and len(s) > 20:
                kept.append(keep)
        else:
            s = fetch_yahoo(sym)
        if s is not None and len(s) > 20:
            yahoo[sid] = {**meta, **pack(s)}
            status[sid] = "ok"
        elif sid in old:
            yahoo[sid] = old[sid]
            status[sid] = "stale (kept previous)"
        else:
            status[sid] = "missing"
        print(f"  {sid:<12} {status[sid]}")
        time.sleep(0.3)
    # Design plan 13, Step 3: the futures rows, one contract at a time (pipeline/futures.py): completed values as fetched, the live
    # point from the front contract, the changes of contract (`rolls`) and a companion `ID_C`; a failure leaves the row as fetched
    try:
        import futures
        for sid in futures.FUT:
            if status.get(sid) != "ok":
                continue
            try:
                s, extra, comp, cmeta = futures.apply(sid, unpack(yahoo[sid]))
                yahoo[sid] = {**yahoo[sid], **extra, **pack(s)}
                yahoo[f"{sid}_C"] = {**cmeta, "unit": yahoo[sid].get("unit", ""), **pack(comp)}
                print(f"  {sid:<12} front {extra['front']}, {len(extra['rolls'])} recorded changes")
            except Exception as e:
                print(f"  {sid:<12} futures step failed ({type(e).__name__}: {str(e)[:100]}): as fetched, no companion")
    except Exception as e:
        print(f"  futures step failed: {type(e).__name__}: {str(e)[:120]}")
    # Design plan 13, Step 2: USDMYR is Bank Negara's 5pm rate (archive + this month's), Yahoo's re-dated quote after its last day
    try:
        import bnm_fx
        rates, st = bnm_fx.update()
        yh = unpack(yahoo["USDMYR_YH"]) if "USDMYR_YH" in yahoo else None
        s, extra = bnm_fx.usdmyr(rates, yh)
        if len(s) > 20:
            yahoo["USDMYR"] = {**dict(label="USD/MYR", group="FX", kind="price", unit=""), **extra, **pack(s)}
            status["USDMYR"] = st
        elif "USDMYR" in old:
            yahoo["USDMYR"], status["USDMYR"] = old["USDMYR"], "stale (kept previous)"
    except Exception as e:   # never lose the series: keep the last published one
        print(f"  USDMYR (Bank Negara) failed: {type(e).__name__}: {str(e)[:120]}")
        if "USDMYR" in old:
            yahoo["USDMYR"], status["USDMYR"] = old["USDMYR"], "stale (kept previous)"
    if "USDMYR_YH" in yahoo:
        yahoo["USDMYR_YH"]["aux"] = True   # not a market row: the page leaves it out of every list of markets
    print(f"  {'USDMYR':<12} {status.get('USDMYR')} (Bank Negara{', then Yahoo from ' + yahoo['USDMYR'].get('fx_yahoo_from') if yahoo.get('USDMYR', {}).get('fx_yahoo_from') else ''})")
    write("yahoo.json", yahoo)
    fx_keep(kept)
    _lap("yahoo", t0)

    # --- FRED
    old = load_existing("fred.json")
    fred, fred_series = {}, {}
    print(f"FRED: {len(FRED)} series")
    fails_in_a_row = 0
    for sid, code, label, group, kind, unit, *rest in FRED:
        t_one = time.time()
        start = rest[0] if rest else START_DATE
        # if FRED is unreachable, stop hammering it and keep previous data
        s = None if fails_in_a_row >= 3 else fetch_fred(code, fred_key, start)
        fails_in_a_row = 0 if s is not None else fails_in_a_row + 1
        meta = dict(label=label, group=group, kind=kind, unit=unit, source=f"FRED ({code})")
        if sid in ARCHIVE:
            s = merge_archive(sid, s, unpack(old[sid]) if sid in old else None)
        if s is not None:
            fred[sid] = {**meta, **pack(s)}
            fred_series[sid] = s
            status[sid] = "ok"
        elif sid in old:
            fred[sid] = old[sid]
            fred_series[sid] = unpack(old[sid])
            status[sid] = "stale (kept previous)"
        else:
            status[sid] = "missing"
        print(f"  {sid:<12} {status[sid]}")
        time.sleep(max(0.05, FRED_GAP - (time.time() - t_one)))   # at least FRED_GAP seconds from one series to the next
    write("fred.json", fred)
    _lap("fred", t0)

    # --- long daily histories (monthly, for regime statistics)
    for sid, sym, label in LONG_YAHOO:
        s = fetch_yahoo(sym, "1960-01-01")
        if s is not None and len(s) > 1000:
            fred_series[sid] = s.resample("MS").last()
            status[sid] = "ok"
        else:
            status[sid] = "missing"

    # --- derived
    derived = {}
    for sid, (s, meta) in build_derived(fred_series).items():
        derived[sid] = {"group": "Derived", "source": "Calculated from FRED", **meta, **pack(s)}
    try:
        import valuation
        for sid, (s, meta) in valuation.build(status).items():
            derived[sid] = {**meta, **pack(s)}
    except Exception as e:   # valuation inputs must never break the data refresh
        print(f"Valuation failed: {type(e).__name__}")
    try:
        import stress

        def getter(sid):
            for src in (derived, fred, yahoo):
                if sid in src:
                    return unpack(src[sid])
            return fred_series.get(sid)
        for sid, (s, meta) in stress.build(getter, status).items():
            derived[sid] = {**meta, **pack(s)}
    except Exception as e:   # the stress panel must never break the data refresh
        print(f"Stress panel failed: {type(e).__name__}: {e}")
    write("derived.json", derived)
    _lap("derived, valuation, stress", t0)
    print(f"Derived: {', '.join(derived) or 'none (FRED data missing)'}")

    # --- yield curves (official sources, no keys)
    import curves
    import fetch as _self   # curves.py imports this module by name; collect its error notes too
    curves.build_curves(status)
    _lap("curves", t0)
    import asia
    asia_series = asia.build_asia(status)
    _lap("asia", t0)
    try:
        import econcal
        econcal.build(fred_key, asia_series, status)
        _lap("econcal", t0)
    except Exception as e:   # the calendar must never break the data refresh
        print(f"Calendar failed: {type(e).__name__}: {e}")
    try:
        import fedpath
        fedpath.build(fred_key, fred_series, status)
        _lap("fedpath", t0)
    except Exception as e:   # the Fed-path page must never break the data refresh
        print(f"Fed path failed: {type(e).__name__}: {e}")
    try:
        import cbwatch
        cbwatch.build(status)
        _lap("cbwatch", t0)
    except Exception as e:   # central bank gauges must never break the data refresh
        print(f"Central bank watch failed: {type(e).__name__}: {e}")
    try:
        import tickers
        tickers.build(status)
        _lap("tickers", t0)
    except Exception as e:   # ticker prices must never break the data refresh
        print(f"Tickers failed: {type(e).__name__}: {e}")
    if _self is not sys.modules.get("__main__"):
        DIAG.extend(x for x in _self.DIAG if x not in DIAG)

    try:
        import positioning
        positioning.build_positioning(status)
        _lap("positioning", t0)
    except Exception as e:   # positioning must never break the data refresh
        print(f"Positioning failed: {type(e).__name__}")
    try:
        import sentiment
        sentiment.build(status)
        _lap("sentiment", t0)
    except Exception as e:   # scraped sentiment gauges must never break the data refresh
        print(f"Sentiment failed: {type(e).__name__}")
    try:
        import korea
        korea.build(status)
        _lap("korea", t0)
    except Exception as e:   # Korea chip exports must never break the data refresh
        print(f"Korea failed: {type(e).__name__}")
    for mod in ("ramp", "gpu", "taiwan", "oilcurve", "gpr", "structured", "etfs", "banks", "leads", "events", "funds", "cnprop"):   # scraped AI data: isolated, never breaks the refresh
        try:
            __import__(mod).build(status)
            _lap(mod, t0)
        except Exception as e:
            print(f"{mod} failed: {type(e).__name__}")
    try:
        import ai
        ai.build_ai(status)
        _lap("ai", t0)
    except Exception as e:   # AI indicators must never break the data refresh
        print(f"AI indicators failed: {type(e).__name__}")
    try:
        import news
        news.build_news()
        _lap("news", t0)
    except Exception as e:   # headlines must never break the data refresh
        print(f"News failed: {type(e).__name__}")

    try:   # signal engine: reads the files written above, so it runs last
        import signals
        signals.build(status)
        _lap("signals", t0)
    except Exception as e:
        print(f"Signals failed: {type(e).__name__}")

    try:
        import health
        health.build_health(status)
        _lap("health", t0)
    except Exception as e:
        print(f"Health check failed: {type(e).__name__}")

    ok = sum(v == "ok" for v in status.values())
    write("meta.json", {"updated_utc": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
                        "ok": ok, "total": len(status), "status": status,
                        "fred_key_found": bool(fred_key), "errors": DIAG, "timings_s": TIMINGS, "rba_smp": RBA_SMP})
    print("Seconds per step: " + ", ".join(f"{k} {v}" for k, v in TIMINGS.items()))
    print(f"Done: {ok}/{len(status)} series refreshed")
    return 0 if ok > len(status) * 0.5 else 1


if __name__ == "__main__":
    sys.exit(main())
