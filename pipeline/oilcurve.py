"""
Oil futures curve: Brent and WTI front month against the contract 12 months further out (Yahoo Finance contract
symbols such as BZF27.NYM, CLF27.NYM). Front − 12M above zero = backwardation (prompt barrels dearer than later
ones: a tight market); below zero = contango (ample supply).

The front contract is the one pipeline/futures.py finds on completed days (Design plan 13, Step 3; it used to be matched
against the continuous future's live quote, which Yahoo moves between contracts during a day: March on 9 Dec 2026 at 08:34
UTC, February an hour later).
History (Design plan 15, Part B): archive/OIL_{BRENT,WTI}_{SPREAD,SPREAD_PCT,12M}.csv. Each completed day (before today in
New York) is written once and never overwritten: a day not yet in the archive, from RECORD_FROM on, is added with the pair of
the contract that pipeline/futures.py records for that day (archive/futures_days.csv; a day still waiting there is on the
front it is shown on) and the contract twelve months later; a day with no recorded contract, or with no close for either
contract, is not added. Today's value is live: published, not archived. Before RECORD_FROM the archive is the price
history of the pair that was front on that date (until Design plan 15 every run rewrote two years from the current pair,
so the line moved at each change of contract; nothing older can be rebuilt: those contracts have expired). An empty archive
starts from the run's pair's history. Writes docs/data/oilcurve.json (`_meta.contracts[...].record_from`). Isolated: a
failure keeps the previous file.
"""
from __future__ import annotations

from datetime import datetime, timezone

import pandas as pd
import requests

import fetch
import futures
from fetch import load_existing, pack, write

URL = "https://query1.finance.yahoo.com/v8/finance/chart/{sym}?range=2y&interval=1d"
UA = {"User-Agent": "Mozilla/5.0 (compatible; dashboard data refresh)"}
CODES = "FGHJKMNQUVXZ"
OILS = {"BRENT": ("BZ", "Brent"), "WTI": ("CL", "WTI")}
# The first day of the front that the archive held when it became day by day (Design plan 15, Part B): from it every value
# equals the pair's own closes as first recorded, and from it new days are added from the contract recorded for the day.
RECORD_FROM = {"BRENT": "2026-12-01", "WTI": "2026-11-23"}


def closes(sym: str) -> pd.Series | None:
    try:
        r = requests.get(URL.format(sym=sym), headers=UA, timeout=40)
        res = r.json()["chart"]["result"][0]
        t = pd.to_datetime(res["timestamp"], unit="s").normalize()
        s = pd.Series(res["indicators"]["quote"][0]["close"], index=t, dtype="float64").dropna()
        return s[~s.index.duplicated(keep="last")] if len(s) else None
    except Exception:
        return None


def contract(root: str, y: int, m: int) -> str:
    return f"{root}{CODES[m - 1]}{str(y)[2:]}.NYM"


def far_of(sym: str) -> str:
    """The contract twelve months after `sym` ('BZG27.NYM' -> 'BZG28.NYM')."""
    code = sym.split(".")[0]
    root, m, y = code[:-3], CODES.index(code[-3]) + 1, 2000 + int(code[-2:])
    return contract(root, y + 1, m)


def pair(sym_f: str, cache: dict) -> tuple[pd.Series, pd.Series, pd.Series, pd.Series] | None:
    """The three series of a front contract and the one twelve months later (spread, spread %, 12M) and the front's closes."""
    if sym_f not in cache:
        sf, sb = closes(sym_f), closes(far_of(sym_f))
        if sf is None or sb is None:
            cache[sym_f] = None
        else:
            j = pd.concat([sf, sb], axis=1, sort=True).dropna()
            cache[sym_f] = (j.iloc[:, 0] - j.iloc[:, 1], (j.iloc[:, 0] / j.iloc[:, 1] - 1) * 100, sb, sf)
    return cache[sym_f]


def load_arch(sid: str) -> pd.Series:
    p = fetch.ARCHIVE_DIR / f"{sid}.csv"
    if not p.exists():
        return pd.Series(dtype="float64")
    a = pd.read_csv(p, parse_dates=["date"], float_precision="round_trip").set_index("date")["value"]
    return a[~a.index.duplicated(keep="first")].sort_index().dropna()


def append_arch(sid: str, a: pd.Series, add: pd.Series) -> pd.Series:
    """Add the new completed days; a day already archived is never rewritten."""
    add = add[~add.index.isin(a.index)].dropna()
    if not len(add):
        return a
    a = pd.concat([a, add]).sort_index()
    fetch.ARCHIVE_DIR.mkdir(exist_ok=True)
    a.rename("value").rename_axis("date").to_csv(fetch.ARCHIVE_DIR / f"{sid}.csv", date_format="%Y-%m-%d")
    return a


def build(status: dict, now: pd.Timestamp | None = None) -> None:
    print("Oil futures curve")
    old = load_existing("oilcurve.json")
    today = futures.today_ny(now)
    out, errs, meta = {}, {}, {}
    for key, (root, name) in OILS.items():
        try:
            cont = futures.closes(f"{root}=F", "6mo")
            if cont is None:
                raise RuntimeError("no continuous future")
            f = futures.find(root, "NYM", cont, now, days=10, rid=key)   # the front of the record (Design plan 15, Part A)
            sym_f = f["front"]
            if not sym_f:
                raise RuntimeError("front contract not matched")
            sym_b = far_of(sym_f)
            cache: dict = {}
            cur = pair(sym_f, cache)
            if cur is None:
                raise RuntimeError(f"{sym_f} or {sym_b} not listed")
            on = {d: c for d, (c, _) in f["days"].items()}   # each day's recorded contract (and this run's new days)
            if f["pending"]:
                on[f["pending"]["date"]] = f["pending"]["on"]
            since = pd.Timestamp(RECORD_FROM[key])
            for i, (sid, lab, unit) in enumerate([(f"OIL_{key}_SPREAD", f"{name} front month minus 12 months later", "USD/bbl"),
                                                  (f"OIL_{key}_SPREAD_PCT", f"{name} front month vs 12 months later, %", "%"),
                                                  (f"OIL_{key}_12M", f"{name} 12-month-ahead contract", "USD/bbl")]):
                a = load_arch(sid)
                if not len(a):   # no archive yet: the run's pair's history
                    add = cur[i][cur[i].index < today]
                else:            # the completed days not archived yet, each from the pair recorded for the day
                    vals = {}
                    for d in sorted(d for d in on if since <= d < today and d not in a.index):
                        p = pair(on[d], cache)
                        if p is not None and d in p[0].index:   # both contracts have the day (12M too, so the three agree)
                            vals[d] = float(p[i][d])
                    add = pd.Series(vals, dtype="float64")
                a = append_arch(sid, a, add)
                live = cur[i][cur[i].index >= today].tail(1)   # today: published, not archived
                s = pd.concat([a, live]).sort_index()
                out[sid] = {"label": lab, "group": "Commodities · Oil curve", "kind": "level" if "SPREAD" in sid else "price", "unit": unit,
                            "source": f"Yahoo Finance ({sym_f}, {sym_b})", **pack(s)}
                status[sid] = "ok"
            sf, sb = cur[3], cur[2]
            meta[key] = {"front": sym_f, "far": sym_b, "front_px": float(sf.iloc[-1]), "far_px": float(sb.iloc[-1]),
                         "record_from": RECORD_FROM[key]}
        except Exception as e:   # each oil on its own; keep what was published before
            errs[key] = f"{type(e).__name__}: {e}"
            for k, v in old.items():
                if k.startswith(f"OIL_{key}_"):
                    out[k] = v
                    status[k] = "stale (kept previous)"
    out["_meta"] = {"fetched_utc": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"), "contracts": meta, "errors": errs}
    write("oilcurve.json", out)
    print(f"  {len(out) - 1} series" + (f"; failed: {errs}" if errs else "") + f"; {meta}")


if __name__ == "__main__":
    build({})
