"""
Data health: flag series that have stopped updating (silently discontinued or broken sources).

For every series in the published files, infer its normal frequency from recent gaps and compare the age of
the last observation with what that frequency allows. Writes docs/data/health.json; the workflow opens or
closes a GitHub issue "Data health alert" from it, so you get an email when something goes stale.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone

import pandas as pd

from fetch import EPOCH, OUT, write

FILES = ["yahoo.json", "fred.json", "derived.json", "asia.json", "cbwatch.json", "korea.json", "ramp.json", "gpu.json", "taiwan.json", "oilcurve.json", "gpr.json", "structured.json", "etfs.json", "banks.json", "leads.json", "events.json", "funds.json", "cnprop.json"]
# (max median gap in days, allowed age in days, label)
FREQ = [(4, 10, "daily"), (10, 21, "weekly"), (40, 130, "monthly"), (100, 260, "quarterly"), (10_000, 500, "annual")]
# slow publishers: allowed age in days (data dated at period start + long publication lags)
SLOW = {"JP_RETAIL_YOY": 220, "CN_CCI": 160, "MY_GDP_YOY": 280, "SH_PE": 200, "SH_DY": 200, "SH_EPS": 200}  # Shiller earnings/dividends lag ~3 months
# Bank Negara posts a month's rates, money supply and loans at the end of the next month (own portal, 23 Dec 2026); BIS effective exchange rates reach FRED about 3-4 months late
SLOW.update({k: 110 for k in ("MY_ALR", "MY_BR", "MY_FD12", "MY_M2", "MY_M3", "MY_M2_YOY", "MY_M3_YOY")})
SLOW.update({f"REER_{c}": 190 for c in ("USD", "EUR", "JPY", "CNY", "GBP", "SGD", "MYR", "KRW", "INR", "AUD", "IDR")})
SLOW["ID_IP_YOY"] = 200
SLOW["EPU_GLOBAL"] = 200   # global policy uncertainty is published about four months late
# BNM bulletin (Design plan 3; limits widened in Design plan 8 after checking the API on 30 Nov 2026): the monthly tables for a
# month appear about two months after it (October on 30 Nov), table 3.7 about five months after the quarter (Q3 on 30 Nov) and
# table 3.1, the federal finances, about six (Q2 on 15 Oct)
SLOW.update({"MY_FH_TOTAL": 21, "MY_FH_GOV": 21, "MY_FH_CORP": 21, "MY_FH_FLOW_GOV": 21, "MY_FH_FLOW_CORP": 21,   # published about a week late
             "MY_FHM_RINGGIT": 80, "MY_FHM_MGS": 80, "MY_FHM_GII": 80, "MY_FHM_BILLS": 80, "MY_FHM_PRIVATE": 80})
SLOW.update({"MY_NR_DEBT": 260, "MY_FED_BAL": 300, "MY_FED_REV": 300, "MY_RESERVES": 100, "MY_MGS_2Y_M": 100, "MY_MGS_10Y_M": 100})
# Bank Negara lists an interbank tenor only on days it traded: the 1-month and 6-month rates can go weeks without one
SLOW.update({"MY_IB_1M": 35, "MY_IB_6M": 120})
SLOW.update({k: 21 for k in ("GPR_DAILY", "GPR_MA30", "GPR_ACTS", "GPR_THREATS")})   # the daily GPR file is posted one to two weeks after the last day it covers
SLOW["MMF_RETAIL"] = 50
SLOW["UK_UNEMP"] = 170   # ONS labour data reach the OECD feed about four months after the month
# UN Comtrade publishes Korea's monthly trade about 10 months late; Ramp's token table is weekly but posted with a lag
SLOW.update({"KR_CHIP_EXP": 420, "KR_MEM_EXP": 420})
# WP51: BIS China credit is quarterly and about a year late; Malaysian electricity use reaches data.gov.my about 5 months late
SLOW.update({k: 500 for k in ("CN_CREDIT", "CN_CREDIT_GDP", "LD_CN_FLOW", "LD_CN_IMPULSE")})
SLOW.update({k: 200 for k in ("MY_ELEC_COM", "MY_ELEC_TOT")})
SLOW["MARGIN_Z1"] = 300   # Fed Financial Accounts: a quarter is published about ten weeks after it ends (stamped at its start)
SLOW.update({"CN_HPI_BIS": 330, "CN_HPI_BIS_REAL": 330})   # BIS property prices reach FRED about two quarters after the quarter (Design plan 5)
SLOW.update({"CARTS": 45, "CARTS_REAL": 45})   # Chicago Fed CARTS: published twice a month, two to four weeks behind
SLOW.update({k: 165 for k in ("LD_EL_G10", "LD_EL_MONEY", "LD_EL_IP")})   # OECD production figures for Europe arrive about three months late
SLOW["NEWS_SENT"] = 21   # San Francisco Fed news sentiment: daily, posted once a week
SLOW["INDEED"] = 21   # Indeed's daily postings index reaches FRED once a week, about a week late   # weekly, but the Fed publishes it about a month late (H.6)
# series that are expected to be old or irregular: reports, monthly-lagged reference data
IGNORE_PREFIX = ("LEIC_", "REG_Q_", "RZG_", "RZI_")
IGNORE = {"USREC", "SH_FWD10"}     # recession flag only changes at NBER announcements; forward returns end 10 years back
FX_KEPT_FROM = "2026-12-11"   # Design plan 13 follow-up: the first Friday whose currency closes the quote-time rule keeps (FX_KEPT)
MYR_GAP = 0.6   # %: Design plan 13, Step 2, Bank Negara's USD/MYR against Yahoo's (USDMYR_CHECK below)


def allowed_for(sid: str, default: int) -> int:
    if sid.startswith("RAMP_TOK_"):
        return 45
    if sid.startswith("AUC_"):
        return 50   # each maturity is auctioned every month (22 Dec 2026)
    if sid.startswith("FSI_"):
        return 400   # IMF soundness indicators arrive two to three quarters after the quarter
    if sid.startswith("MY_HH_"):
        return 110   # Bank Negara's own portal: a month's loans are posted at the end of the next month
    if sid.startswith("SAVA_"):   # OECD annual household saving, stamped 1 Jan: year Y arrives late in Y + 1 or in Y + 2, and
        return 1600 if sid == "SAVA_CHN" else 1200   # stays the latest for a year after that (China a year later still)
    if sid.startswith(("SAVQ_", "SAVQN_")):
        return 290 if sid != "SAVQ_CHN" else 200   # OECD quarterly saving reaches the dashboard table about two quarters late
    return SLOW.get(sid, default)


def classify(days: list[int]) -> tuple[str, int]:
    gaps = pd.Series(days).diff().dropna().tail(24)
    med = float(gaps.median()) if len(gaps) else 9999
    for mx, allowed, lab in FREQ:
        if med <= mx:
            return lab, allowed
    return "annual", 450


def build_health(status: dict) -> dict:
    today = datetime.now(timezone.utc).date()
    rows = []
    for fname in FILES:
        p = OUT / fname
        if not p.exists():
            continue
        data = json.loads(p.read_text())
        if fname == "funds.json":   # Design plan 4: the allocator's funds sit under "funds", keyed by ticker
            data = {f"FUND_{k}": {**v, "label": v.get("short") or k, "source": f"Yahoo Finance ({k}), weekly adjusted close"} for k, v in (data.get("funds") or {}).items()}
        for sid, s in data.items():
            if not isinstance(s, dict) or not s.get("d") or sid in IGNORE or sid.startswith(IGNORE_PREFIX):   # structured.json also holds lists
                continue
            last = (EPOCH + pd.Timedelta(days=s["d"][-1])).date()
            freq, allowed = classify(s["d"])
            allowed = allowed_for(sid, allowed)
            age = (today - last).days
            st = status.get(sid, "ok")
            state = "stale" if age > allowed else ("kept previous" if st.startswith("stale") else ("missing" if st == "missing" else "ok"))
            rows.append({"id": sid, "label": s.get("label", sid), "source": s.get("source", ""), "file": fname, "freq": freq,
                         "last": last.isoformat(), "age_days": age, "allowed_days": allowed, "state": state})
    # Design plan 8: when no option chain could be read, one line says so in place of the two put/call rows built from them
    try:
        meta = json.loads((OUT / "structured.json").read_text()).get("_meta") or {}
        if meta and not meta.get("n_chain"):
            pc = [r for r in rows if r["id"] in ("SP_PC_EQUITY", "SP_PC_INDEX")]
            rows = [r for r in rows if r not in pc]
            last = meta.get("chain_last") or (pc[0]["last"] if pc else "")
            age = (today - datetime.strptime(last, "%Y-%m-%d").date()).days if last else None
            why = {"refused": "Cboe refuses automated readers", "no answer": "Cboe did not answer"}.get(meta.get("chain_why"), "none read")
            rows.append({"id": "CBOE_CHAINS", "label": f"Listed option prices: {why} (put/call ratios stopped; structured products use estimated volatility)",
                         "source": "Cboe delayed quotes", "file": "structured.json", "freq": "daily", "last": last, "age_days": age,
                         "allowed_days": 10, "state": "stale" if age is None or age > 10 else "ok"})
        # 20 Dec 2026: the earnings calendar (Nasdaq) can stop answering; the dates then stay as last read, and one line says so
        el = meta.get("earn_last")
        if el and (today - datetime.strptime(el, "%Y-%m-%d").date()).days > 3:
            rows.append({"id": "EARNINGS_CAL", "label": "US earnings dates: the calendar did not answer; dates are as last read",
                         "source": "Nasdaq earnings calendar", "file": "structured.json", "freq": "daily", "last": el,
                         "age_days": (today - datetime.strptime(el, "%Y-%m-%d").date()).days, "allowed_days": 3, "state": "stale"})
    except Exception:
        pass
    # Design plan 13, Step 2: Bank Negara's 5pm USD/MYR against Yahoo's round-the-clock ringgit on their latest common date.
    # Over 2025-26 the two differ by a median 0.07%, 0.21% at the 90th percentile and 0.56% at the 99th; beyond MYR_GAP one
    # of them is suspect (Yahoo's quote stood still at 4.0421 on 11-15 Sep 2026, 0.65-0.98% from Bank Negara's)
    try:
        y = json.loads((OUT / "yahoo.json").read_text())
        a, b = y.get("USDMYR") or {}, y.get("USDMYR_YH") or {}
        if a.get("d") and b.get("d"):
            cut = (pd.Timestamp(a["fx_yahoo_from"]) - EPOCH).days if a.get("fx_yahoo_from") else 10 ** 9
            live = (pd.Timestamp(b["fx_live"]) - EPOCH).days if b.get("fx_live") else 10 ** 9   # Yahoo's live quote is not a close yet
            A, B = {d: v for d, v in zip(a["d"], a["v"]) if d < cut}, {d: v for d, v in zip(b["d"], b["v"]) if d < live}
            both = sorted(set(A) & set(B))
            if both:
                d = both[-1]; gap = (B[d] / A[d] - 1) * 100; last = (EPOCH + pd.Timedelta(days=d)).date()
                rows.append({"id": "USDMYR_CHECK", "label": f"USD/MYR: Yahoo {B[d]:.4f} vs Bank Negara {A[d]:.4f} ({gap:+.2f}%; limit ±{MYR_GAP}%)",
                             "source": "Bank Negara 5pm rate; Yahoo Finance (MYR=X)", "file": "yahoo.json", "freq": "daily", "last": last.isoformat(),
                             "age_days": (today - last).days, "allowed_days": 10, "state": "stale" if abs(gap) > MYR_GAP else "ok"})
    except Exception:
        pass
    # Design plan 13, Steps 3 and 4: a futures row whose continuous symbol matched no dated contract on its last three completed days or
    # more, and one whose front contract's closes could not be archived (archive/futures_closes.csv)
    # (pipeline/futures.py keeps the last front found; Yahoo may have stopped listing it, or moved the symbol to a contract outside
    # the months searched)
    try:
        y = json.loads((OUT / "yahoo.json").read_text())
        for sid, s in y.items():
            if isinstance(s, dict) and (s.get("front_unmatched") or 0) >= 3:
                rows.append({"id": f"{sid}_FRONT", "label": f"{s.get('label', sid)}: no dated contract matches the front month for {s['front_unmatched']} days (last {s.get('front')} on {s.get('front_since')})",
                             "source": s.get("source", ""), "file": "yahoo.json", "freq": "daily", "last": s.get("front_since", ""),
                             "age_days": s["front_unmatched"], "allowed_days": 2, "state": "stale"})
            if isinstance(s, dict) and s.get("front") and s.get("closes_kept") is False:   # a gap in the kept closes cannot open silently
                rows.append({"id": f"{sid}_CLOSES", "label": f"{s.get('label', sid)}: the front contract's closes were not archived for its last completed day ({s.get('front')}{'; ' + s['closes_error'] if s.get('closes_error') else ''})",
                             "source": "archive/futures_closes.csv", "file": "yahoo.json", "freq": "daily", "last": "", "age_days": None,
                             "allowed_days": None, "state": "stale"})
    except Exception:
        pass
    # Design plan 13 follow-up (10 Dec 2026): from the Monday after a week's last FX day (Friday, or the day before a holiday
    # Friday), every Yahoo currency pair should have that day's close kept for good (archive/fx_close.csv); a run on Saturday or
    # Sunday keeps it. A missing one means no run read the pair between its close and the Monday
    try:
        from config import YAHOO
        from fetch import FX_KEPT, FX_KEPT_AS, fx_prev
        t0 = pd.Timestamp(today)
        fri = t0 - pd.Timedelta(days=t0.dayofweek + 3)   # the Friday before this week's Monday
        last = fri if (fri.month, fri.day) not in {(12, 25), (1, 1)} else fx_prev(fri)
        if t0.dayofweek < 5 and last >= pd.Timestamp(FX_KEPT_FROM):   # weekdays only; nothing before the rule existed
            k = pd.read_csv(FX_KEPT, parse_dates=["date"]) if FX_KEPT.exists() else pd.DataFrame(columns=["id", "date"])
            have = set(k.id[k.date == last])
            ids = [sid for sid, sym, *_ in YAHOO if sym.endswith("=X")]
            miss = [sid for sid in ids if sid not in have and FX_KEPT_AS.get(sid) not in have]
            if miss:
                rows.append({"id": "FX_KEPT", "label": f"Currency closes of {last:%a %-d %b} not kept for {len(miss)} of {len(ids)} pairs ({', '.join(miss[:4])}{f' and {len(miss) - 4} more' if len(miss) > 4 else ''}): no run read them after their close",
                             "source": "archive/fx_close.csv", "file": "yahoo.json", "freq": "weekly", "last": last.strftime("%Y-%m-%d"),
                             "age_days": (t0 - last).days, "allowed_days": 3, "state": "stale"})
    except Exception:
        pass
    # the RBA Statement figures kept by hand in config.RBA_SMP (NAIRU, forecasts): refresh after each quarterly Statement
    try:
        from config import RBA_SMP
        last = datetime.strptime(RBA_SMP["asof"], "%Y-%m-%d").date(); age = (today - last).days
        rows.append({"id": "RBA_SMP", "label": "RBA Statement figures (NAIRU, forecasts), entered by hand", "source": "pipeline/config.py RBA_SMP",
                     "file": "meta.json", "freq": "quarterly", "last": last.isoformat(), "age_days": age, "allowed_days": 100, "state": "stale" if age > 100 else "ok"})
    except Exception:
        pass
    # sources that are not time series
    for k, v in status.items():
        if v == "missing" and not any(r["id"] == k for r in rows):
            rows.append({"id": k, "label": k, "source": "", "file": "", "freq": "", "last": "", "age_days": None, "allowed_days": None, "state": "missing"})
    news = OUT / "news.json"
    if news.exists():
        try:
            u = datetime.strptime(json.loads(news.read_text())["updated_utc"], "%Y-%m-%d %H:%M UTC").replace(tzinfo=timezone.utc)
            hrs = (datetime.now(timezone.utc) - u).total_seconds() / 3600
            rows.append({"id": "NEWS", "label": "News headlines", "source": "Public RSS feeds", "file": "news.json", "freq": "30 min",
                         "last": u.strftime("%Y-%m-%d %H:%M"), "age_days": round(hrs / 24, 2), "allowed_days": 0.25,
                         "state": "stale" if hrs > 6 else "ok"})
        except Exception:
            pass
    rows.sort(key=lambda r: ({"stale": 0, "missing": 1, "kept previous": 2, "ok": 3}[r["state"]], r["id"]))
    bad = [r for r in rows if r["state"] in ("stale", "missing")]
    out = {"checked_utc": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"), "n": len(rows), "n_bad": len(bad), "rows": rows}
    write("health.json", out)
    print(f"Data health: {len(rows)} series checked, {len(bad)} stale or missing")
    for r in bad[:20]:
        print(f"  {r['state'].upper():8} {r['id']:<16} last {r['last']}  ({r['freq']}, allowed {r['allowed_days']} days)")
    return out


if __name__ == "__main__":
    build_health({})
