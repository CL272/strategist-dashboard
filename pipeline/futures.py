"""
Design plan 13, Step 3: commodity futures, one contract at a time.

Yahoo's continuous symbols (BZ=F ...) follow whatever contract Yahoo calls the front, and jump on the day it moves to the
next one (Brent -5.46% on 1 Dec 2026, natural gas +11.90% on 27 Nov 2026). For each row in FUT this module finds, on
completed trading days only, the dated contract (BZG27.NYM ...; month codes FGHJKMNQUVXZ) whose close equals the continuous
symbol's that day, and from that:
- the front: the contract matched on the last completed day (if none matches that day, the last one matched, and the row
  says since when: `front_unmatched` completed days without a match);
- every change of contract seen between consecutive completed days, appended to archive/futures_rolls.csv when first seen
  and never rewritten (Yahoo removes an expired contract within days, so a change not recorded then cannot be rebuilt);
- the companion series (`BRENT_C` ...): the front contract's own daily closes (about two years), for like-for-like changes;
- the row's live point (a bar dated today, New York): the front contract's own quote, so the level no longer flips between
  contracts during a day. Completed values of the row are never changed.
Stateless: the front is what the data show day by day (a move back would be recorded like any other change). A completed
day is one dated before today in New York (tools/roll-check.py shares this module). A day the continuous symbol has but no
listed contract has (an expired contract, removed) matches nothing. IRONORE (TIO=F) has no dated contracts on Yahoo.
"""
from __future__ import annotations

import time
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import pandas as pd
import requests

ROOT = Path(__file__).resolve().parent.parent
ROLLS = ROOT / "archive" / "futures_rolls.csv"
CLOSES = ROOT / "archive" / "futures_closes.csv"   # each front contract's own completed closes, kept for good (id, contract, date, close)
KEEP_DAYS = 100    # each run archives the front contract's completed closes of the last 100 days
EARLIER_DAYS = 120 # earlier fronts published with the row: those that were the front on any day of the last 120 days
FUT = {"BRENT": ("BZ", "NYM"), "WTI": ("CL", "NYM"), "GOLD": ("GC", "CMX"), "SILVER": ("SI", "CMX"),
       "COPPER": ("HG", "CMX"), "NATGAS": ("NG", "NYM")}
NAMES = {"BRENT": "Brent crude", "WTI": "WTI crude", "GOLD": "Gold", "SILVER": "Silver", "COPPER": "Copper", "NATGAS": "US natural gas"}
MCODE = "FGHJKMNQUVXZ"
MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
TOL = 0.0003      # the same close to 0.03%
AHEAD = 7         # candidates: the day's own month and the seven after
WINDOW = 45       # completed days matched on each run
UA = {"User-Agent": "Mozilla/5.0 (strategist-dashboard data pipeline)"}
COLS = ["id", "date", "from", "to", "from_close", "to_close", "gap_pct", "seen_utc"]


def closes(sym: str, rng: str = "2y") -> pd.Series | None:
    """Daily closes by exchange date (New York); None when the symbol is not listed (expired) or the call fails."""
    for i in range(3):
        try:
            r = requests.get(f"https://query1.finance.yahoo.com/v8/finance/chart/{requests.utils.quote(sym)}",
                             params={"range": rng, "interval": "1d"}, headers=UA, timeout=30)
        except requests.RequestException:
            r = None
        if r is not None and r.status_code == 404:
            return None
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


def today_ny(now: pd.Timestamp | None = None) -> pd.Timestamp:
    now = pd.Timestamp.now(tz="UTC") if now is None else (now if now.tzinfo else now.tz_localize("UTC"))
    return pd.Timestamp(now.tz_convert(ZoneInfo("America/New_York")).date())


def symbol(root: str, ex: str, p: pd.Period) -> str:
    return f"{root}{MCODE[p.month - 1]}{p.year % 100:02d}.{ex}"


def delivery(sym: str) -> str:
    """'BZG27.NYM' -> 'February 2027'."""
    code = sym.split(".")[0][-3:]
    return f"{MONTHS[MCODE.index(code[0])]} {2000 + int(code[1:])}"


def contracts(root: str, ex: str, first: pd.Timestamp, today: pd.Timestamp, pace: float = 0.4) -> dict[str, pd.Series]:
    """The dated contracts listed from the window's first month to AHEAD months after today."""
    out = {}
    for p in pd.period_range(first.to_period("M"), today.to_period("M") + AHEAD, freq="M"):
        s = closes(symbol(root, ex, p))
        if s is not None and len(s):
            out[symbol(root, ex, p)] = s
        time.sleep(pace)
    return out


def match_day(d: pd.Timestamp, close: float, con: dict[str, pd.Series], root: str, ex: str) -> str | None:
    """The contract among the day's month and the AHEAD after it whose close that day equals `close`; the nearest if two do."""
    for p in pd.period_range(d.to_period("M"), d.to_period("M") + AHEAD, freq="M"):
        s = con.get(symbol(root, ex, p))
        if s is not None and d in s.index and abs(s[d] / close - 1) <= TOL:
            return symbol(root, ex, p)
    return None


def find(root: str, ex: str, cont: pd.Series, now: pd.Timestamp | None = None, days: int = WINDOW, con: dict | None = None) -> dict:
    """Match the continuous symbol's completed days: the front, the changes of contract, and the contracts read."""
    today = today_ny(now)
    done = cont[cont.index < today].dropna().tail(days)
    if not len(done):
        raise RuntimeError("no completed days")
    con = contracts(root, ex, done.index[0], today) if con is None else con
    m = {d: match_day(d, float(done[d]), con, root, ex) for d in done.index}
    rolls, prev = [], None
    for i, d in enumerate(done.index):
        c = m[d]
        if i and c and c != prev:
            p = done.index[i - 1]
            if p in con[c].index and abs(con[c][p] / done[p] - 1) > TOL:   # the day before, the continuous was another contract
                rolls.append({"date": d, "from": prev or "(expired, no longer listed)", "to": c, "from_close": float(done[p]), "to_close": float(con[c][p]),
                              "gap_pct": round((con[c][p] / done[p] - 1) * 100, 2)})
        prev = c or prev
    hits = [d for d in done.index if m[d]]
    front = m[hits[-1]] if hits else None
    unmatched = len(done) - 1 - list(done.index).index(hits[-1]) if hits else len(done)
    return {"front": front, "last_match": hits[-1] if hits else None, "unmatched": unmatched, "matches": m, "rolls": rolls,
            "contracts": con, "done": done, "today": today}


def load_rolls() -> pd.DataFrame:
    if ROLLS.exists():
        return pd.read_csv(ROLLS, dtype={"id": str, "from": str, "to": str}, keep_default_na=False)
    return pd.DataFrame(columns=COLS)


def record(rid: str, rolls: list[dict], now: pd.Timestamp | None = None) -> pd.DataFrame:
    """Append the changes not yet recorded (by row and date); a recorded change is never rewritten."""
    k = load_rolls()
    have = set(zip(k.id, k.date.astype(str)))
    seen = (pd.Timestamp.now(tz="UTC") if now is None else now).strftime("%Y-%m-%d %H:%M")
    add = [{"id": rid, **{**r, "date": r["date"].strftime("%Y-%m-%d")}, "seen_utc": seen} for r in rolls
           if (rid, r["date"].strftime("%Y-%m-%d")) not in have]
    if add:
        k = pd.concat([k, pd.DataFrame(add, columns=COLS)]) if len(k) else pd.DataFrame(add, columns=COLS)
        ROLLS.parent.mkdir(exist_ok=True)
        k.sort_values(["id", "date"]).to_csv(ROLLS, index=False)
    return k


def load_closes() -> pd.DataFrame:
    if CLOSES.exists():
        return pd.read_csv(CLOSES, dtype={"id": str, "contract": str, "date": str})
    return pd.DataFrame(columns=["id", "contract", "date", "close"])


def keep_closes(rid: str, contract: str, comp: pd.Series, today: pd.Timestamp) -> pd.DataFrame:
    """Append the front contract's completed closes of the last KEEP_DAYS days not archived yet; a value once written stays.
    (Design plan 13, Step 4 follow-up: a week shown like for like must not change when the contract changes later.)"""
    k = load_closes()
    have = set(zip(k.id, k.contract, k.date))
    done = comp[(comp.index < today) & (comp.index >= today - pd.Timedelta(days=KEEP_DAYS))].dropna()
    add = [(rid, contract, d.strftime("%Y-%m-%d"), float(v)) for d, v in done.items() if (rid, contract, d.strftime("%Y-%m-%d")) not in have]
    if add:
        k = pd.concat([k, pd.DataFrame(add, columns=k.columns)]) if len(k) else pd.DataFrame(add, columns=["id", "contract", "date", "close"])
        CLOSES.parent.mkdir(exist_ok=True)
        k.sort_values(["id", "contract", "date"]).to_csv(CLOSES, index=False)
    return k


def earlier_fronts(rid: str, rolls: list[dict], front: str, closes_k: pd.DataFrame, today: pd.Timestamp) -> list[dict]:
    """The contracts other than the current one that were the front on any day of the last EARLIER_DAYS days (from the recorded
    changes), each with its archived closes (none for a contract Yahoo removed before it could be kept)."""
    out, since = [], today - pd.Timedelta(days=EARLIER_DAYS)
    for i, r in enumerate(rolls):   # r["to"] was the front from r["date"] until the next recorded change
        end = pd.Timestamp(rolls[i + 1]["date"]) if i + 1 < len(rolls) else None
        if r["to"] == front or (end is not None and end < since):
            continue
        c = closes_k[(closes_k.id == rid) & (closes_k.contract == r["to"])].sort_values("date")
        if len(c):
            out.append({"contract": r["to"], "delivery": delivery(r["to"]), "until": end.strftime("%Y-%m-%d") if end is not None else None,
                        "dates": c.date.tolist(), "closes": [round(float(x), 6) for x in c.close]})
    return out


def apply(rid: str, quoted: pd.Series, now: pd.Timestamp | None = None) -> tuple[pd.Series, dict, pd.Series | None, dict]:
    """The row as quoted on every completed day, its live point from the front contract; the row's meta; the companion and
    its meta. Raises on failure (the caller then keeps the row exactly as fetched, with no companion)."""
    root, ex = FUT[rid]
    f = find(root, ex, quoted, now)
    if f["front"] is None:
        raise RuntimeError("no contract matched in the window")
    k = record(rid, f["rolls"], now)
    today, front = f["today"], f["front"]
    comp = f["contracts"][front]
    s = quoted.copy()
    live = s.index[s.index >= today]
    if len(live):   # the live point: the front contract's own quote, or none
        s = s.drop(live)
        if today in comp.index:
            s.loc[today] = float(comp[today])
    mine = k[k.id == rid].sort_values("date")
    rolls = [{"date": r.date, "from": r["from"], "to": r.to, "gap": float(r.gap_pct)} for _, r in mine.iterrows()]
    meta = {"front": front, "front_month": delivery(front), "rolls": rolls}
    try:   # the front's own closes, kept for good; Data health shows a line when the last completed day is not in the archive
        ck = keep_closes(rid, front, comp, today)
        last = comp[comp.index < today].index.max()
        meta["closes_kept"] = bool(((ck.id == rid) & (ck.contract == front) & (ck.date == last.strftime("%Y-%m-%d"))).any())
        meta["fronts"] = earlier_fronts(rid, rolls, front, ck, today)
    except Exception as e:
        meta["closes_kept"], meta["closes_error"] = False, f"{type(e).__name__}: {str(e)[:80]}"
    if f["unmatched"]:
        meta["front_unmatched"] = int(f["unmatched"])   # completed days since the last match (Data health: three or more)
        meta["front_since"] = f["last_match"].strftime("%Y-%m-%d")
    cmeta = {"label": f"{NAMES[rid]}, {delivery(front)} contract", "group": "Commodities · contracts", "kind": "price",
             "source": f"Yahoo Finance ({front})", "contract": front, "delivery": delivery(front), "of": rid, "aux": True}
    return s.sort_index(), meta, comp[comp.index <= today].sort_index(), cmeta


if __name__ == "__main__":   # a dry run: the front, the changes found and the live points (nothing written)
    now = pd.Timestamp.now(tz="UTC")
    for rid, (root, ex) in FUT.items():
        cont = closes(f"{root}=F", "6mo")
        f = find(root, ex, cont, now)
        lv = cont[cont.index >= f["today"]]
        c = f["contracts"].get(f["front"])
        print(f"{rid}: front {f['front']} ({delivery(f['front']) if f['front'] else '?'}), unmatched {f['unmatched']}; "
              f"changes {[(r['date'].date(), r['from'], r['to'], r['gap_pct']) for r in f['rolls']]}; live {root}=F "
              f"{lv.iloc[-1] if len(lv) else '-'} vs front {c[f['today']] if c is not None and f['today'] in c.index else '-'} "
              f"({datetime.now():%H:%M} local)")
