"""
Design plan 13, Step 3: commodity futures, one contract at a time; Design plan 15, Part A: a firm record of which contract
each completed day belongs to.

Yahoo's continuous symbols (BZ=F ...) follow whatever contract Yahoo calls the front, and jump on the day it moves to the
next one (Brent -5.46% on 1 Dec 2026, natural gas +11.90% on 27 Nov 2026). For each row in FUT this module finds, on
completed trading days only, the dated contract (BZG27.NYM ...; month codes FGHJKMNQUVXZ) whose close equals the continuous
symbol's that day (`match_day`). A completed day is one dated before today in New York (tools/roll-check.py shares this
module). A day the continuous symbol has but no listed contract has (an expired contract, removed) matches nothing. IRONORE
(TIO=F) has no dated contracts on Yahoo.

The record (archive/futures_days.csv: id, date, contract, close, seen_utc). Yahoo also flips its continuous symbols to the
next contract outside trading hours and comes back (Brent, copper and silver read March for Fri 11 Dec 2026 on Sunday 13
Dec and February, December, December again on Monday), so a match alone is not a change of contract. The rule:
- A completed day already in the record keeps its contract for good, whatever Yahoo's symbol shows for it later.
- A new completed day d, with p the contract of the last recorded day before it and m the contract matched for d:
  - nothing recorded before d, or m is p: d is recorded on m;
  - nothing matches d: nothing is recorded (the row says since when nothing has matched: `front_unmatched`);
  - m is another contract and p has no close on d (expired, removed): the change is taken at once, d is recorded on m;
  - m is another contract and p has a close on d: not a change yet. If the next completed day is matched to m too, the
    change is real and takes effect on that second day: d is recorded on p (at p's own close) and the next day on m. If
    the next day is matched to anything else, d is recorded on p and the next day is judged by this same rule against p.
    If d is the latest completed day it waits: nothing is written for it, it is shown on p at p's close, and the front
    stays p (`pending` on the row: the date and the contract it may change to).
- The row's completed values stay exactly as Yahoo quotes them, except a day whose recorded (or waiting) contract no
  longer matches Yahoo's symbol for that day: that day shows the recorded contract's own close. Such days are listed on the
  row as `repointed`.
- The recorded close wins (27 Dec 2026): a day first recorded at the exchange's settlement keeps it. Over the Christmas weekend
  Yahoo replaced the settlements of Thu 24 Dec with the last trades (Brent 90.80 by 90.52, WTI 80.93 by 80.63, gold 3,646.70 by
  3,651.50), and the page, which read Yahoo's dated series again, followed it. A recorded day, on the row and on the front's
  own series, now shows the close in the record; the front's other completed days show the close kept in futures_closes.csv.
- The front is the contract of the last recorded day (p while a day waits): the live point, the companion series, the kept
  closes, the earlier fronts and pipeline/oilcurve.py all read it.
- Changes of contract are derived from the record, each dated on the first day recorded on the new contract, and appended to
  archive/futures_rolls.csv when first seen (never rewritten: Yahoo removes an expired contract within days, so a change not
  recorded then cannot be rebuilt). Every day is appended once by (row, date); nothing is ever rewritten.
From that, for each row:
- the companion series (`BRENT_C` ...): the front contract's own daily closes (about two years), for like-for-like changes;
- the row's live point (a bar dated today, New York): the front contract's own quote, so the level no longer flips between
  contracts during a day.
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
DAYS = ROOT / "archive" / "futures_days.csv"   # Design plan 15, Part A: each completed day's contract, written once
DCOLS = ["id", "date", "contract", "close", "seen_utc"]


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


def rid_of(root: str) -> str | None:
    return next((k for k, (r, _) in FUT.items() if r == root), None)


def load_days() -> pd.DataFrame:
    if DAYS.exists():
        return pd.read_csv(DAYS, dtype={"id": str, "date": str, "contract": str, "seen_utc": str}, keep_default_na=False,
                           float_precision="round_trip")   # a value written stays the same to the last digit
    return pd.DataFrame(columns=DCOLS)


def recorded(rid: str, k: pd.DataFrame | None = None) -> dict[pd.Timestamp, tuple[str, float]]:
    """The row's recorded days: {date: (contract, that contract's close)}."""
    k = load_days() if k is None else k
    k = k[k.id == rid]
    return {pd.Timestamp(d): (c, float(v)) for d, c, v in zip(k.date, k.contract, k.close)}


def _has(con: dict, c: str | None, d: pd.Timestamp) -> bool:
    s = con.get(c) if c else None
    return s is not None and d in s.index and pd.notna(s[d])


def judge(done: pd.Series, m: dict, con: dict, rec: dict) -> tuple[dict, dict | None, str | None]:
    """The rule (module docstring) over the window's completed days: the days to record {date: (contract, close)}, the
    waiting day ({date, contract, on}) or None, and the contract the waiting day is shown on."""
    days = list(done.index)
    before = [d for d in rec if d < days[0]]
    p = rec[max(before)][0] if before else None
    new, cand = {}, None
    for i, d in enumerate(days):
        if d in rec:                       # recorded: kept for good
            p, cand = rec[d][0], None
            continue
        md = m.get(d)
        if md is None:                     # nothing matches: nothing recorded
            cand = None
            continue
        if p is None or md == p or not _has(con, p, d) or cand == md:
            new[d] = (md, float(con[md][d]))   # the same contract; the old one has no price; or the second day running
            p, cand = md, None
            continue
        if i == len(days) - 1:             # the latest completed day flips: it waits, shown on p
            return new, {"date": d, "contract": md, "on": p}, p
        new[d] = (p, float(con[p][d]))     # not a change yet: the day stays on p, at p's own close
        cand = md
    return new, None, None


def derive_rolls(days: dict[pd.Timestamp, tuple[str, float]], con: dict) -> list[dict]:
    """Changes of contract in the record, each dated on the first day recorded on the new contract; the closes are both
    contracts' own on the recorded day before (the new one's only when Yahoo still lists it for that day)."""
    out, prev = [], None
    for d in sorted(days):
        c, v = days[d]
        if prev is not None and c != prev[1]:
            to = float(con[c][prev[0]]) if _has(con, c, prev[0]) else float("nan")
            out.append({"date": d, "from": prev[1], "to": c, "from_close": prev[2], "to_close": to,
                        "gap_pct": round((to / prev[2] - 1) * 100, 2) if to == to else float("nan")})
        prev = (d, c, v)
    return out


def find(root: str, ex: str, cont: pd.Series, now: pd.Timestamp | None = None, days: int = WINDOW, con: dict | None = None,
         rid: str | None = None, rec: dict | None = None) -> dict:
    """Match the continuous symbol's completed days and apply the record's rule (module docstring): the front, the days to
    record, the waiting day, the re-pointed days, the changes of contract and the contracts read. Writes nothing.
    `rid` defaults to the row of `root`; `rec` (tests) defaults to the row's record in archive/futures_days.csv."""
    today = today_ny(now)
    rid = rid or rid_of(root)
    rec = (recorded(rid) if rid else {}) if rec is None else rec
    done = cont[cont.index < today].dropna().tail(days)
    if not len(done):
        raise RuntimeError("no completed days")
    if con is None:
        con = contracts(root, ex, done.index[0], today)
        before = [d for d in rec if d < done.index[0]]
        want = {c for d, (c, _) in rec.items() if d >= done.index[0]} | ({rec[max(before)][0]} if before else set())
        for c in sorted(want - set(con)):
            s = closes(c)   # a recorded contract outside the months searched; None once Yahoo no longer lists it
            if s is not None and len(s):
                con[c] = s
    m = {d: match_day(d, float(done[d]), con, root, ex) for d in done.index}
    new, pending, on = judge(done, m, con, rec)
    alld = {**rec, **new}
    shown = dict(alld)
    if pending:
        shown[pending["date"]] = (on, float(con[on][pending["date"]]))
    q = cont[cont.index < today]
    repointed = {}
    for d, (c, own) in shown.items():   # the recorded close where Yahoo's symbol now reads another contract or another price
        if d in q.index and pd.notna(q[d]):
            if abs(own / float(q[d]) - 1) > TOL:
                repointed[d] = (c, own, float(q[d]))
    hits = [d for d in done.index if m[d]]
    front = alld[max(alld)][0] if alld else None
    unmatched = len(done) - 1 - list(done.index).index(hits[-1]) if hits else len(done)
    return {"front": front, "last_match": hits[-1] if hits else None, "unmatched": unmatched, "matches": m,
            "rolls": derive_rolls(alld, con), "days": alld, "new": new, "pending": pending, "repointed": repointed,
            "contracts": con, "done": done, "today": today, "rid": rid}


def record_days(rid: str, new: dict[pd.Timestamp, tuple[str, float]], now: pd.Timestamp | None = None) -> pd.DataFrame:
    """Append the row's days not yet recorded (by row and date); a recorded day is never rewritten."""
    k = load_days()
    have = set(zip(k.id, k.date))
    seen = (pd.Timestamp.now(tz="UTC") if now is None else now).strftime("%Y-%m-%d %H:%M")
    add = [{"id": rid, "date": d.strftime("%Y-%m-%d"), "contract": c, "close": v, "seen_utc": seen}
           for d, (c, v) in sorted(new.items()) if (rid, d.strftime("%Y-%m-%d")) not in have]
    if add:
        k = pd.concat([k, pd.DataFrame(add, columns=DCOLS)]) if len(k) else pd.DataFrame(add, columns=DCOLS)
        DAYS.parent.mkdir(exist_ok=True)
        k.sort_values(["id", "date"]).to_csv(DAYS, index=False)
    return k


def load_rolls() -> pd.DataFrame:
    if ROLLS.exists():
        return pd.read_csv(ROLLS, dtype={"id": str, "from": str, "to": str}, keep_default_na=False, float_precision="round_trip")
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
        return pd.read_csv(CLOSES, dtype={"id": str, "contract": str, "date": str}, float_precision="round_trip")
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


def apply(rid: str, quoted: pd.Series, now: pd.Timestamp | None = None, con: dict | None = None) -> tuple[pd.Series, dict, pd.Series | None, dict]:
    """The row as quoted on every completed day (but a re-pointed or waiting day, on its recorded contract), its live point
    from the front contract; the row's meta; the companion and its meta. Records the new days and the changes of contract.
    Raises on failure (the caller then keeps the row exactly as fetched, with no companion)."""
    root, ex = FUT[rid]
    f = find(root, ex, quoted, now, con=con, rid=rid)
    if f["front"] is None:
        raise RuntimeError("no contract matched in the window")
    record_days(rid, f["new"], now)
    k = record(rid, f["rolls"], now)
    today, front = f["today"], f["front"]
    comp = f["contracts"][front].copy()
    s = quoted.copy()
    for d, (c, v) in f["days"].items():   # a recorded day keeps its first close, whatever Yahoo shows for it later
        if d in s.index and pd.notna(s[d]):
            s.loc[d] = v
    for d, (c, v, _) in f["repointed"].items():   # the record wins over Yahoo's later re-pointing (and the waiting day stays on the front)
        s.loc[d] = v
    live = s.index[s.index >= today]
    if len(live):   # the live point: the front contract's own quote, or none
        s = s.drop(live)
        if today in comp.index:
            s.loc[today] = float(comp[today])
    mine = k[k.id == rid].sort_values("date")
    rolls = [{"date": r.date, "from": r["from"], "to": r.to, "gap": None if pd.isna(pd.to_numeric(r.gap_pct, errors="coerce")) else float(r.gap_pct)}
             for _, r in mine.iterrows()]
    meta = {"front": front, "front_month": delivery(front), "rolls": rolls}
    pend = f["pending"]
    rp = [{"date": d.strftime("%Y-%m-%d"), "contract": c, "close": round(v, 6), "quoted": round(q, 6)}
          for d, (c, v, q) in sorted(f["repointed"].items()) if not (pend and d == pend["date"])]
    if rp:
        meta["repointed"] = rp
    if pend:
        meta["pending"] = {"date": pend["date"].strftime("%Y-%m-%d"), "contract": pend["contract"]}
    try:   # the front's own closes, kept for good; Data health shows a line when the last completed day is not in the archive
        ck = keep_closes(rid, front, comp, today)
        for r in ck[(ck.id == rid) & (ck.contract == front)].itertuples():   # and so do the front's own closes
            if pd.Timestamp(r.date) in comp.index:
                comp.loc[pd.Timestamp(r.date)] = float(r.close)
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


if __name__ == "__main__":   # a dry run: the front, the days and changes found and the live points (nothing written)
    now = pd.Timestamp.now(tz="UTC")
    for rid, (root, ex) in FUT.items():
        cont = closes(f"{root}=F", "6mo")
        f = find(root, ex, cont, now)
        lv = cont[cont.index >= f["today"]]
        c = f["contracts"].get(f["front"])
        print(f"{rid}: front {f['front']} ({delivery(f['front']) if f['front'] else '?'}), unmatched {f['unmatched']}; "
              f"new days {len(f['new'])}; waiting {f['pending']}; re-pointed {sorted(d.date() for d in f['repointed'])}; "
              f"changes {[(r['date'].date(), r['from'], r['to'], r['gap_pct']) for r in f['rolls']]}; live {root}=F "
              f"{lv.iloc[-1] if len(lv) else '-'} vs front {c[f['today']] if c is not None and f['today'] in c.index else '-'} "
              f"({datetime.now():%H:%M} local)")
