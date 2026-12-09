"""
Design plan 13, Step 2: USD/MYR from Bank Negara's 5pm interbank rate (the Kuala Lumpur close the local press reports).

Bank Negara's API, exchange-rate/usd/year/{y}/month/{m}?session=1700&quote=rm: buying, selling and middle rates for every
business day from January 2005, published about 17:08 Kuala Lumpur time (09:08 UTC) the same day. The history was read
once, month by month, into archive/usdmyr_bnm.csv (date, buying, selling, middle; 9 Dec 2026); each run reads the previous
and the current month and appends the dates it does not have (a date once archived is kept as it is). A failed call keeps the
archive as it was.

USDMYR = the middle rate. Weekdays after Bank Negara's last published date (before about 09:10 UTC, or a failed call) take
Yahoo's re-dated value (USDMYR_YH, fetch.fx_series), provisional, and the series says from which date (`fx_yahoo_from`,
`fx_live`). A Malaysian holiday has no Bank Negara value and gets none once a later day is published: Yahoo's values are
used only after Bank Negara's last date, never between its dates.
"""
from __future__ import annotations

import time
from pathlib import Path

import pandas as pd
import requests

ROOT = Path(__file__).resolve().parent.parent
ARCHIVE = ROOT / "archive" / "usdmyr_bnm.csv"
URL = "https://api.bnm.gov.my/public/exchange-rate/usd/year/{y}/month/{m}"
HDR = {"Accept": "application/vnd.BNM.API.v1+json", "User-Agent": "Mozilla/5.0 (strategist-dashboard data pipeline)"}
PACE = 3.5   # seconds between calls, the pace the other Bank Negara readers keep
SOURCE = "Bank Negara Malaysia (5pm interbank USD/MYR, middle rate)"


def read_month(y: int, m: int) -> pd.DataFrame | None:
    """One month of 5pm rates, or None when the call failed (an empty frame when the month has none yet)."""
    for i in range(3):
        try:
            r = requests.get(URL.format(y=y, m=m), params={"session": "1700", "quote": "rm"}, headers=HDR, timeout=30)
            if r.status_code == 200:
                d = (r.json() or {}).get("data") or {}
                if d.get("unit", 1) != 1:
                    return None   # quoted per 100 units: not the series we keep
                rows = d.get("rate") or []
                rows = [rows] if isinstance(rows, dict) else rows
                df = pd.DataFrame([(x.get("date"), x.get("buying_rate"), x.get("selling_rate"), x.get("middle_rate")) for x in rows],
                                  columns=["date", "buying", "selling", "middle"])
                df["date"] = pd.to_datetime(df.date)
                return df.dropna(subset=["middle"]).set_index("date").sort_index()
            if 400 <= r.status_code < 500 and r.status_code != 429:
                return None
        except (requests.RequestException, ValueError):
            pass
        time.sleep(PACE * (i + 1))
    return None


def load_archive() -> pd.DataFrame:
    if ARCHIVE.exists():
        return pd.read_csv(ARCHIVE, parse_dates=["date"]).set_index("date").sort_index()
    return pd.DataFrame(columns=["buying", "selling", "middle"], index=pd.DatetimeIndex([], name="date"))


def update(now: pd.Timestamp | None = None) -> tuple[pd.DataFrame, str]:
    """The archive plus the previous and current month from the API; returns (rates, status)."""
    now = pd.Timestamp.now(tz="UTC") if now is None else now
    now = now.tz_convert("UTC").tz_localize(None) if now.tzinfo else now
    arch = load_archive()
    got, fails = [], 0
    for p in (now.to_period("M") - 1, now.to_period("M")):
        df = read_month(p.year, p.month)
        if df is None:
            fails += 1
        elif len(df):
            got.append(df)
        time.sleep(PACE)
    new = pd.concat(got) if got else None
    if new is not None:
        new = new[~new.index.isin(arch.index)]
        if len(new):
            arch = pd.concat([arch, new]).sort_index()
            ARCHIVE.parent.mkdir(exist_ok=True)
            arch.rename_axis("date").to_csv(ARCHIVE, date_format="%Y-%m-%d")
    status = "ok" if not fails else ("stale (kept previous)" if fails == 2 else "ok (one month not read)")
    return arch, status


def usdmyr(rates: pd.DataFrame, yahoo: pd.Series | None) -> tuple[pd.Series, dict]:
    """USDMYR: Bank Negara's middle rate, then Yahoo's re-dated values for the weekdays after its last date."""
    s = rates["middle"].astype("float64").dropna()
    meta = {"source": SOURCE}
    if not len(s):   # no archive and no answer: Yahoo's series as it is, said so (never empty)
        if yahoo is None or not len(yahoo):
            return s, meta
        return yahoo.dropna(), {"source": "Yahoo Finance (MYR=X): Bank Negara's rates could not be read", "fx_yahoo_from": yahoo.index[0].strftime("%Y-%m-%d"),
                                "fx_live": yahoo.index[-1].strftime("%Y-%m-%d")}
    if yahoo is not None:
        tail = yahoo[(yahoo.index > s.index[-1]) & (yahoo.index.dayofweek < 5)].dropna()
        if len(tail):
            s = pd.concat([s, tail])
            meta["fx_yahoo_from"] = tail.index[0].strftime("%Y-%m-%d")   # provisional: Bank Negara has not published these days
            meta["fx_live"] = tail.index[-1].strftime("%Y-%m-%d")
            meta["source"] = f"{SOURCE}; Yahoo Finance (MYR=X) from {tail.index[0]:%-d %b %Y}, not yet published by Bank Negara"
    return s, meta
