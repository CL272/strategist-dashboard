"""
Leading indicators (WP51, owner's request, 13 Nov 2026). Writes docs/data/leads.json.

Sources (all public, no keys):
- NY Fed Global Supply Chain Pressure Index (gscpi_data.xlsx, monthly, standard deviations from average).
- Zillow Observed Rent Index, United States (asking rents for new leases, monthly from 2015).
- OECD: composite leading indices for 17 economies (for the diffusion index) and narrow and broad money for nine
  economies (for global real money growth; China publishes no series to the OECD, so the measure is "ex-China").
- data.gov.my (Bank Negara, DOSM, JPJ, Tourism Malaysia, Energy Commission): online payments (FPX, daily), car
  registrations, tourist arrivals, electricity use, machinery and electronics exports, export volumes.

Derived here, from the files written earlier in the run (so the Signals engine can use them):
- regional Fed new orders minus inventories and prices paid; the four US cycle baskets; month-end ratios for the
  market canaries; the Asian trade pulse; the China credit impulse (BIS, quarterly).

Isolated: each source that fails keeps its previously published series.
"""
from __future__ import annotations

import io
import json
import math
import re
from datetime import datetime, timezone

import numpy as np
import pandas as pd
import requests

from fetch import ARCHIVE_DIR, avg3, load_existing, month_grid, pack, quarter_grid, unpack, write

UA = {"User-Agent": "Mozilla/5.0 (compatible; dashboard data refresh)"}
GSCPI_URL = "https://www.newyorkfed.org/medialibrary/research/interactives/gscpi/downloads/gscpi_data.xlsx"
ZORI_URL = "https://files.zillowstatic.com/research/public_csvs/zori/Metro_zori_uc_sfrcondomfr_sm_month.csv"
EBP_URL = "https://www.federalreserve.gov/econres/notes/feds-notes/ebp_csv.csv"
NOWCAST_URL = "https://www.clevelandfed.org/-/media/files/webcharts/inflationnowcasting/nowcast_{}.json?sc_lang=en"
OECD = "https://sdmx.oecd.org/public/rest/data/{flow}/{key}"
DGM = "https://api.data.gov.my/data-catalogue/"

# the 17 economies with a current OECD leading index (checked 13 Nov 2026)
CLI_ECON = ["USA", "CAN", "MEX", "BRA", "GBR", "DEU", "FRA", "ITA", "ESP", "TUR", "ZAF", "CHN", "JPN", "KOR", "IND", "IDN", "AUS"]
# weights for global money growth: nominal GDP, USD trillions (IMF, 2024), renormalised over what is available each month
MONEY_W = {"USA": 29.2, "EA20": 16.4, "JPN": 4.0, "IND": 3.9, "GBR": 3.6, "CAN": 2.2, "BRA": 2.2, "KOR": 1.9, "AUS": 1.8}

# US cycle baskets (EPB-style sequence): component, transform, sign
#   g6 = six-month annualised growth of the 3-month average; d6 = six-month change; lvl = 3-month average level
BASKETS = {
    "LEAD": ("Leading", [("PERMIT1", "g6", 1), ("LD_OI_PHI", "lvl", 1), ("M2REAL", "g6", 1), ("T10YFF", "lvl", 1), ("AWHMAN", "d6", 1)]),
    "CYC": ("Cyclical", [("RES_JOBS", "g6", 1), ("DMANEMP", "g6", 1), ("HTRUCKS", "g6", 1), ("HSN1F", "g6", 1), ("NEWORDER", "g6", 1)]),
    "AGG": ("Aggregate", [("PAYEMS", "g6", 1), ("REALINC_XT", "g6", 1), ("RETAIL_REAL", "g6", 1), ("INDPRO", "g6", 1)]),
    "LAG": ("Lagging", [("UNRATE", "d6", -1), ("CORE_CPI", "g6", 1)]),
}
CANARIES = {"CAN_XHB": ("XHB", "SPX", "Homebuilders ÷ S&P 500"), "CAN_KBE": ("KBE", "SPX", "Banks ÷ S&P 500"),
            "CAN_KRE": ("KRE", "SPX", "Regional banks ÷ S&P 500"), "CAN_IYT_XLU": ("IYT", "XLU", "Transports ÷ utilities"),
            "CAN_SPHB_SPLV": ("SPHB", "SPLV", "High beta ÷ low volatility"), "CAN_SOX": ("SOX", "SPX", "Semiconductors ÷ S&P 500"),
            "CAN_XLY_XLP": ("XLY", "XLP", "Discretionary ÷ staples")}
PULSE = [("KR_EXP_YOY", False), ("TW_EXP_YOY", False), ("SG_NODX_YOY", False), ("JP_EXP_YOY", False), ("CN_EXP_YOY", False),
         ("TW_ORDERS_YOY", False), ("KR_CHIP_EXP", True)]


def _meta(label, unit, source, group="Macro · Leading", freq=None, kind="level"):
    m = {"label": label, "group": group, "kind": kind, "unit": unit, "source": source}
    if freq:
        m["freq"] = freq
    return m


def _ser(s: pd.Series, label, unit, source, **kw) -> dict:
    return {**_meta(label, unit, source, **kw), **pack(s.dropna())}


def _month(s: pd.Series) -> pd.Series:
    """Month-start index, last value in the month, every month from the first to the last (Design plan 12: a month never published
    stays empty, so shifts and windows on the result run by date)."""
    return month_grid(s)


# ------------------------------------------------------------------ household saving rates (added 20 Nov 2026)
# Quarterly: OECD household dashboard, gross saving of households and NPISH, % of gross disposable income (adjusted for
# pension entitlements). Annual: OECD National Accounts at a Glance, net saving, % of net disposable income (closest to
# the headline rates each country quotes). Japan and Korea are only in the annual table; China quarterly is worked out
# from the statistics bureau's per-capita income and spending when its site answers.
SAV_NAME = {"USA": "US", "CAN": "Canada", "GBR": "UK", "DEU": "Germany", "FRA": "France", "ITA": "Italy", "ESP": "Spain",
            "AUS": "Australia", "JPN": "Japan", "KOR": "Korea", "CHN": "China", "EA": "Euro area"}
SAV_Q = ["USA", "CAN", "GBR", "DEU", "FRA", "ITA", "ESP", "AUS", "JPN", "KOR"]
SAV_A = ["USA", "EA", "DEU", "FRA", "ITA", "ESP", "GBR", "CAN", "AUS", "JPN", "KOR", "CHN"]


def _oecd_raw(flow: str, key: str, start: str) -> pd.DataFrame:
    r = requests.get(OECD.format(flow=flow, key=key), params={"startPeriod": start, "format": "csvfile"}, headers=UA, timeout=120)
    r.raise_for_status()
    return pd.read_csv(io.StringIO(r.text)).dropna(subset=["OBS_VALUE"])


def savings_oecd() -> dict:
    out = {}
    q = _oecd_raw("OECD.SDD.NAD,DSD_HHDASH@DF_HHDASH_INDIC,", f"Q.{'+'.join(SAV_Q)}.B8GS1M_B6GA.", "1995-Q1")
    q["t"] = pd.PeriodIndex(q["TIME_PERIOD"].astype(str), freq="Q").to_timestamp()
    for a, g in q.groupby("REF_AREA"):
        s = pd.Series(g["OBS_VALUE"].astype(float).values, index=g["t"]).sort_index()
        s = s[~s.index.duplicated(keep="last")]
        if len(s) >= 12:
            out[f"SAVQ_{a}"] = _ser(s, f"{SAV_NAME.get(a, a)} household saving rate (gross, quarterly)", "%",
                                    "OECD household dashboard: gross saving of households and NPISH, % of gross disposable income",
                                    group="Macro · Households", freq="Q")
    y = _oecd_raw("OECD.SDD.NAD,DSD_NAAG@DF_NAAG_V,", f"A.{'+'.join(SAV_A)}.B8NS1M..", "1995")
    y["t"] = pd.to_datetime(y["TIME_PERIOD"].astype(str) + "-01-01", errors="coerce")
    for a, g in y.dropna(subset=["t"]).groupby("REF_AREA"):
        s = pd.Series(g["OBS_VALUE"].astype(float).values, index=g["t"]).sort_index()
        s = s[~s.index.duplicated(keep="last")]
        if len(s) >= 5:
            out[f"SAVA_{a}"] = _ser(s, f"{SAV_NAME.get(a, a)} household saving rate (net, annual)", "%",
                                    "OECD National Accounts at a Glance: net saving of households and NPISH, % of net disposable income",
                                    group="Macro · Households", freq="A")
    if len([k for k in out if k.startswith("SAVQ_")]) < 5:
        raise RuntimeError("OECD quarterly saving rates missing")
    return out


def savings_ea() -> dict:
    """Euro area, quarterly (owner's request, 23 Nov 2026): the OECD dashboard has no euro-area line, so this is the ECB's
    quarterly sector accounts (QSA), euro area 21 (fixed composition, from 1999), households and NPISH, seasonally adjusted:
    gross saving ÷ (gross disposable income + pension adjustment D8). The same definition as the OECD gross rates (SAVQ_*)."""
    r = requests.get("https://data-api.ecb.europa.eu/service/data/QSA/Q.Y.I10.W0.S1M.S1..B.D8+B8G+B6G._Z._Z._Z.XDC._T.S.V.N._T",
                     params={"format": "csvdata", "startPeriod": "1999-Q1"}, headers=UA, timeout=120)
    r.raise_for_status()
    df = pd.read_csv(io.StringIO(r.text)).dropna(subset=["OBS_VALUE"])
    df["t"] = pd.PeriodIndex(df["TIME_PERIOD"].astype(str), freq="Q").to_timestamp()
    x = df.pivot_table(index="t", columns="STO", values="OBS_VALUE").sort_index()
    if not {"B8G", "B6G"} <= set(x.columns):
        raise RuntimeError("ECB sector accounts: euro-area saving or income missing")
    s = (x["B8G"] / (x["B6G"] + x.get("D8", 0)) * 100).dropna()
    if len(s) < 40:
        raise RuntimeError("short euro-area saving series")
    return {"SAVQ_EA": _ser(s, "Euro area household saving rate (gross, quarterly)", "%",
                            "ECB quarterly sector accounts (QSA, euro area 21, households and NPISH, seasonally adjusted): gross saving ÷ (gross disposable income + pension adjustment); calculated",
                            group="Macro · Households", freq="Q")}


def savings_japan() -> dict:
    """Japan, quarterly (owner's request, 23 Nov 2026): the OECD's quarterly sector accounts for households (S14), seasonally
    adjusted: net saving ÷ (net disposable income + adjustment for pension entitlements), Japan's own definition. NET, so it
    sits with the annual net rates, not with the gross quarterly ones."""
    key = ".".join(["Q", "Y", "JPN", "S14", "", "", "B8N+B6N+D8", "", "", "", "", "", "N", ""])
    df = _oecd_raw("OECD.SDD.NAD,DSD_NASEC1@DF_QSA,", key, "1994-Q1")
    df = df[(df["TRANSFORMATION"] == "N") & (df["ADJUSTMENT"] == "Y") & (df["ACCOUNTING_ENTRY"] == "C")]
    df["t"] = pd.PeriodIndex(df["TIME_PERIOD"].astype(str), freq="Q").to_timestamp()
    x = df.pivot_table(index="t", columns="TRANSACTION", values="OBS_VALUE").sort_index()
    if not {"B8N", "B6N"} <= set(x.columns):
        raise RuntimeError("OECD sector accounts: Japan saving or income missing")
    s = (x["B8N"] / (x["B6N"] + x.get("D8", 0)) * 100).dropna()
    if len(s) < 40:
        raise RuntimeError("short Japan saving series")
    return {"SAVQN_JPN": _ser(s, "Japan household saving rate (net, quarterly)", "%",
                              "OECD quarterly sector accounts (households, seasonally adjusted): net saving ÷ (net disposable income + pension adjustment); calculated",
                              group="Macro · Households", freq="Q")}


# China's quarterly household saving rate was read from the bureau's database (data.stats.gov.cn), which refuses cloud
# servers (GitHub's included): it never loaded and was removed in Design plan 5, Step 5. The China card shows the OECD annual rate.


# ------------------------------------------------------------------ FINRA margin statistics (owner's request, 22 Nov 2026)
# These two addresses were deleted by mistake on 26 Nov 2026 together with the China saving-rate code above them (Design plan 5,
# Step 5): from then until 20 Dec the reader stopped with a NameError on every run and the three series stayed at October.
FINRA_PAGE = "https://www.finra.org/rules-guidance/key-topics/margin-accounts/margin-statistics"
FINRA_XLSX = "https://www.finra.org/sites/default/files/2021-03/margin-statistics.xlsx"   # updated in place each month


def finra_margin() -> dict:
    """Monthly customer margin balances at FINRA member firms (USD millions), from January 1997: debit balances in margin
    accounts (margin debt) and free credit balances in cash and margin accounts."""
    hdr = {"User-Agent": "Mozilla/5.0"}
    url = FINRA_XLSX
    try:   # the page links the current file; fall back to the known address
        m = re.search(r'href="([^"]*margin-statistics[^"]*\.xlsx)"', requests.get(FINRA_PAGE, headers=hdr, timeout=60).text)
        if m:
            url = m.group(1) if m.group(1).startswith("http") else "https://www.finra.org" + m.group(1)
    except Exception:
        pass
    r = requests.get(url, headers=hdr, timeout=60)
    r.raise_for_status()
    x = pd.read_excel(io.BytesIO(r.content), header=None)
    head = [str(v).lower() for v in x.iloc[0]]
    col = lambda *words: next(i for i, h in enumerate(head) if all(w in h for w in words))
    t = pd.to_datetime(x.iloc[1:, 0].astype(str).str.strip() + "-01", errors="coerce")
    out = {}
    src = "FINRA margin statistics (customer balances at member firms)"
    for sid, words, lab in (("FINRA_DEBIT", ("debit",), "Margin debt: debit balances in customers' margin accounts (FINRA)"),
                            ("FINRA_FREE_CASH", ("free credit", "cash"), "Free credit balances in customers' cash accounts (FINRA)"),
                            ("FINRA_FREE_MARGIN", ("free credit", "margin"), "Free credit balances in customers' margin accounts (FINRA)")):
        v = pd.to_numeric(x.iloc[1:, col(*words)], errors="coerce")
        s = pd.Series(v.values, index=t.values).dropna()
        s = s[s.index.notna()].sort_index()
        s = s[~s.index.duplicated(keep="last")]
        out[sid] = _ser(s, lab, "USD mn", src, group="Equities · Positioning")
    d = unpack(out["FINRA_DEBIT"])
    if len(d) < 300 or d.index[-1] < pd.Timestamp.today() - pd.DateOffset(months=4):
        raise RuntimeError("FINRA file short or stale")
    return out


# ------------------------------------------------------------------ foreign holders of Treasuries (Design plan 11, chart 9)
# Treasury's TIC tables of major foreign holders: the history file (Mar 2000 to the last December, one block a year, newest
# first) and the current table (the last 13 months, which carries revisions). Holdings are by country of custody. Each run
# archives every figure read (archive/tic_holders.csv), because the current table keeps 13 months only.
TIC_DOCS = "https://ticdata.treasury.gov/resource-center/data-chart-center/tic/Documents/"
TIC_HOLDERS = {"TIC_CN": ("China, Mainland", "China"), "TIC_JP": ("Japan", "Japan"), "TIC_UK": ("United Kingdom", "United Kingdom"),
               "TIC_IN": ("India", "India"), "TIC_AE": ("United Arab Emirates", "United Arab Emirates"), "TIC_TOTAL": ("Grand Total", "All foreign holders")}
TIC_MON = {m: i + 1 for i, m in enumerate(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"])}
TIC_ARCH = ARCHIVE_DIR / "tic_holders.csv"


def _tic_name(cell: str) -> tuple[str, bool]:
    """Row name without quotes and footnote marks; True when the row carries a footnote (the UK's "2/": with the Channel
    Islands and the Isle of Man)."""
    s = cell.strip().strip('"').strip()
    m = re.match(r"^(.*?)\s*\d+/$", s)
    return (m.group(1).strip(), True) if m else (s, False)


def _tic_hist(text: str) -> tuple[dict, list, dict]:
    """Figures, series-break months and the months each row was footnoted, from mfhhis01.txt. Where a year's block shows a
    month twice at a series break, the first column is the new series and the second the old one "shown for comparison
    only": the second is skipped."""
    rows = [ln.rstrip("\r").split("\t") for ln in text.splitlines()]
    vals, breaks, marked = {}, set(), {}
    heads = [i for i, r in enumerate(rows) if r and r[0].strip() == "Country"]
    for n, i in enumerate(heads):
        mon, yrs = rows[i - 1], rows[i]
        ser = rows[i - 3] if i >= 3 else []
        cols, seen = {}, set()
        for j in range(1, len(yrs)):
            y, m = yrs[j].strip(), (mon[j].strip() if j < len(mon) else "")
            if not y.isdigit() or m not in TIC_MON:
                continue
            t = f"{y}-{TIC_MON[m]:02d}"
            if t in seen:
                continue
            seen.add(t)
            cols[j] = t
            if j < len(ser) and re.match(r"\s*Series \d+/", ser[j]):
                breaks.add(t)
        end = heads[n + 1] - 4 if n + 1 < len(heads) else len(rows)
        for r in rows[i + 1:end]:
            if not r or not r[0].strip():
                continue
            name, foot = _tic_name(r[0])
            sid = next((k for k, (nm, _) in TIC_HOLDERS.items() if nm == name), None)
            if not sid:
                continue
            for j, t in cols.items():
                v = r[j].strip() if j < len(r) else ""
                if re.fullmatch(r"-?\d+(\.\d+)?", v):
                    vals[(sid, t)] = float(v)
                    if foot:
                        marked.setdefault(sid, set()).add(t)
    return vals, sorted(breaks), marked


def _tic_cur(text: str) -> dict:
    rows = [ln.rstrip("\r").split("\t") for ln in text.splitlines()]
    h = next(r for r in rows if r and r[0].strip() == "Country")
    cols = {j: c.strip() for j, c in enumerate(h) if re.fullmatch(r"\d{4}-\d{2}", c.strip())}
    vals = {}
    for r in rows[rows.index(h) + 1:]:
        if not r:
            continue
        name, _ = _tic_name(r[0])
        sid = next((k for k, (nm, _) in TIC_HOLDERS.items() if nm == name), None)
        if not sid:
            continue
        for j, t in cols.items():
            v = r[j].strip() if j < len(r) else ""
            if re.fullmatch(r"-?\d+(\.\d+)?", v):
                vals[(sid, t)] = float(v)
    return vals


# ---- US Treasury auctions (22 Dec 2026; the owner: "yes proceed"). Results by auction for the seven nominal notes and bonds. The Treasury's
# Fiscal Data table (auctions_query, from 1979) stopped taking results on 15 Oct 2026, so it gave the history once and TreasuryDirect, the
# Treasury's own auction site, gives the results since (within minutes of an auction; 486 auctions in both agree on every field).
AUC_TD = "https://www.treasurydirect.gov/TA_WS/securities/"
AUC_FD = "https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/od/auctions_query"
AUC_ARCH = ARCHIVE_DIR / "auctions.csv"
AUC_TENORS = (2, 3, 5, 7, 10, 20, 30)
AUC_COLS = ("size", "yield", "median", "btc", "dealers", "direct", "indirect")   # $m, %, %, ratio, $m, $m, $m
AUC_META: dict = {}


def _auc_tenor(term: str):
    """The benchmark a term belongs to: a reopening ("9-Year 10-Month") counts with its maturity (10)."""
    m = re.match(r"(\d+)-Year(?: (\d+)-Month)?$", term or "")
    y = int(m[1]) + int(m[2] or 0) / 12 if m else 0
    return next((t for t in AUC_TENORS if t - 1 < y <= t + 0.05), None)


def _auc_rows(rows: list, k: dict) -> dict:
    """{(date, tenor): figures} from either source; inflation-linked and floating-rate notes, and auctions without a result, are left out."""
    num = lambda x: None if x in (None, "", "null") else float(x)
    out = {}
    for r in rows:
        t = _auc_tenor(r.get(k["term"]))
        if not t or r.get(k["tips"]) == "Yes" or r.get(k["frn"]) == "Yes" or num(r.get(k["yield"])) is None:
            continue
        v = [num(r.get(k[c])) for c in AUC_COLS]
        if (num(r.get(k["size"])) or 0) < 5e8:   # the live tests of the backup auction system (21 Jun 2019, 2 Dec 2021: $25m, primary dealers only) are not sales
            continue
        out[(str(r[k["date"]])[:10], t)] = [None if x is None else round(x / 1e6, 1) if c in ("size", "dealers", "direct", "indirect") else x for c, x in zip(AUC_COLS, v)]
    return out


def auctions() -> dict:
    import csv
    arch = {}
    if AUC_ARCH.exists():
        for r in csv.DictReader(AUC_ARCH.open()):
            arch[(r["date"], int(r["tenor"]))] = [float(r[c]) if r[c] else None for c in AUC_COLS]
    if len(arch) < 2000:   # the history, once
        r = requests.get(AUC_FD, params={"filter": "security_type:in:(Note,Bond)", "sort": "auction_date", "page[size]": 10000}, headers=UA, timeout=120)
        r.raise_for_status()
        arch = {**_auc_rows(r.json()["data"], dict(date="auction_date", term="security_term", tips="inflation_index_security", frn="floating_rate", size="offering_amt", median="avg_med_yield",
                                                  btc="bid_to_cover_ratio", dealers="primary_dealer_accepted", direct="direct_bidder_accepted", indirect="indirect_bidder_accepted", **{"yield": "high_yield"})), **arch}
    keys = dict(date="competitiveAuctionCloseDate", term="securityTerm", tips="inflationProtected", frn="floatingRate", size="offeringAmount", median="medianYield", btc="bidToCoverRatio",
                dealers="primaryDealersCompetitiveParAwarded", direct="directBiddersCompetitiveParAwarded", indirect="indirectBiddersCompetitiveParAwarded", **{"yield": "highYield"})
    new = {}
    for ty in ("Note", "Bond"):   # the latest 250 of each
        r = requests.get(AUC_TD + "auctioned", params={"format": "json", "type": ty}, headers=UA, timeout=60)
        r.raise_for_status()
        new.update(_auc_rows(r.json(), keys))
    if len(new) < 200 or max(d for d, _ in new) < (pd.Timestamp.today() - pd.DateOffset(days=45)).strftime("%Y-%m-%d"):
        raise RuntimeError(f"TreasuryDirect: short or stale ({len(new)} auctions)")
    allv = {**arch, **new}
    body = "date,tenor," + ",".join(AUC_COLS) + "\n" + "".join(f"{d},{t}," + ",".join("" if x is None else f"{x:g}" if abs(x) < 1000 else f"{x:.1f}" for x in v) + "\n" for (d, t), v in sorted(allv.items()))
    ARCHIVE_DIR.mkdir(exist_ok=True)
    if not AUC_ARCH.exists() or AUC_ARCH.read_text() != body:
        AUC_ARCH.write_text(body)
    nxt = []
    try:   # the next auctions, as the Treasury lists them
        r = requests.get(AUC_TD + "upcoming", params={"format": "json"}, headers=UA, timeout=60)
        r.raise_for_status()
        for x in r.json():
            t = _auc_tenor(x.get("securityTerm"))
            if t and x.get("type") in ("Note", "Bond") and x.get("inflationProtected") != "Yes" and x.get("floatingRate") != "Yes":
                nxt.append([str(x["competitiveAuctionCloseDate"])[:10], t, round(float(x["offeringAmount"]) / 1e9, 1) if x.get("offeringAmount") else None])
    except Exception as e:
        print(f"    upcoming auctions not read ({type(e).__name__}: {str(e)[:80]})")
    out, src = {}, "US Treasury, auction results (TreasuryDirect; history from Fiscal Data)"
    for t in AUC_TENORS:
        k = sorted(d for d, x in allv if x == t and d >= "2000-01-01")
        b = pd.Series({pd.Timestamp(d): allv[(d, t)][3] for d in k}, dtype="float64").dropna()
        p = pd.Series({pd.Timestamp(d): _auc_share(allv[(d, t)]) for d in k}, dtype="float64").dropna()
        out[f"AUC_BTC_{t}"] = _ser(b, f"{t}-year Treasury auction: bid-to-cover", "x", src, group="Rates · US", freq="M")
        out[f"AUC_PD_{t}"] = _ser(p, f"{t}-year Treasury auction: primary dealers' share", "%", src, group="Rates · US", freq="M")
    AUC_META.update(cols=list(AUC_COLS), rows={str(t): [[d, *allv[(d, t)]] for d in sorted(d for d, x in allv if x == t)[-13:]] for t in AUC_TENORS}, next=sorted(nxt))
    return out


def _auc_share(v: list, i: int = 4):
    """A buyer group's share (default: primary dealers) of what the three groups were awarded, %."""
    tot = sum(x or 0 for x in v[4:7])
    return None if v[i] is None or not tot else round(v[i] / tot * 100, 2)


def tic_holders() -> dict:
    """$bn by month. The current table wins where it has the month, then the history file; months in neither come from the
    archive. Series breaks (each June from 2002 to 2011 and December 2011, the yearly surveys) go into the meta, with the
    months the UK row included the Channel Islands and the Isle of Man."""
    import csv
    arch, arch_breaks = {}, []
    if TIC_ARCH.exists():
        for r in csv.DictReader(TIC_ARCH.open()):
            if r["series"] == "_break":
                arch_breaks.append(r["month"])
            else:
                arch[(r["series"], r["month"])] = (float(r["value"]), r["table"])
    hist, breaks, marked = {}, arch_breaks, {}
    try:
        r = requests.get(TIC_DOCS + "mfhhis01.txt", headers=UA, timeout=60)
        r.raise_for_status()
        hist, breaks, marked = _tic_hist(r.text)
        if len(hist) < 1500:
            raise RuntimeError(f"history file short ({len(hist)} figures)")
    except Exception as e:
        print(f"    TIC history file not read ({type(e).__name__}: {str(e)[:80]}); archive used")
        hist, breaks = {}, arch_breaks
    r = requests.get(TIC_DOCS + "slt_table5.txt", headers=UA, timeout=60)
    r.raise_for_status()
    cur = _tic_cur(r.text)
    if len(cur) < 60:
        raise RuntimeError(f"current table short ({len(cur)} figures)")
    allv = {k: v for k, v in arch.items()}
    allv.update({k: (v, "mfhhis01") for k, v in hist.items()})
    allv.update({k: (v, "slt_table5") for k, v in cur.items()})
    ARCHIVE_DIR.mkdir(exist_ok=True)
    lines = ["series,month,value,table"] + [f"{s},{t},{v},{tb}" for (s, t), (v, tb) in sorted(allv.items())] + [f"_break,{t},," for t in breaks]
    body = "\n".join(lines) + "\n"
    if not TIC_ARCH.exists() or TIC_ARCH.read_text() != body:
        TIC_ARCH.write_text(body)
    uk = sorted(marked.get("TIC_UK", ()))
    out = {}
    for sid, (_, lab) in TIC_HOLDERS.items():
        s = pd.Series({pd.Timestamp(t + "-01"): v for (k, t), (v, _) in allv.items() if k == sid}, dtype="float64").sort_index()
        if not len(s):
            continue
        out[sid] = {**_ser(s, f"Treasuries held by {lab}" if sid != "TIC_TOTAL" else "Treasuries held by all foreign holders", "USD bn",
                           "US Treasury, TIC: major foreign holders of Treasury securities (by country of custody)", group="Rates · US", freq="M"),
                    "meta": {"breaks": [t for t in breaks if t > s.index[0].strftime("%Y-%m")],
                             **({"uk_with_islands": [uk[0], uk[-1]]} if sid == "TIC_UK" and uk else {})}}
    if "TIC_TOTAL" not in out or unpack(out["TIC_TOTAL"]).index[-1] < pd.Timestamp.today() - pd.DateOffset(months=5):
        raise RuntimeError("TIC tables short or stale")
    return out


# ------------------------------------------------------------------ sources
def gscpi() -> dict:
    r = requests.get(GSCPI_URL, headers=UA, timeout=60)
    r.raise_for_status()
    x = pd.read_excel(io.BytesIO(r.content), sheet_name="GSCPI Monthly Data", header=None)
    t = pd.to_datetime(x.iloc[:, 0], errors="coerce")
    v = pd.to_numeric(x.iloc[:, 1], errors="coerce")
    s = pd.Series(v.values, index=t).dropna()
    s = _month(s[s.index.notna()])
    if len(s) < 200:
        raise RuntimeError("short GSCPI")
    return {"GSCPI": _ser(s, "Global supply chain pressure (NY Fed)", "sd", "Federal Reserve Bank of New York, Global Supply Chain Pressure Index",
                          group="Macro · Inflation")}


def ebp() -> dict:
    """The Fed's excess bond premium (Gilchrist-Zakrajsek; FEDS Notes, updated monthly): the part of US corporate bond spreads
    not explained by expected defaults, and the Fed staff model's odds of a recession starting within 12 months. From Jan 1973."""
    r = requests.get(EBP_URL, headers=UA, timeout=60)
    r.raise_for_status()
    x = pd.read_csv(io.BytesIO(r.content))
    x.index = pd.to_datetime(x["date"], errors="coerce")
    x = x[x.index.notna()]
    if len(x) < 600 or not {"ebp", "est_prob"} <= set(x.columns):
        raise RuntimeError("short or changed file")
    src = "Federal Reserve Board, excess bond premium (Favara, Gilchrist, Lewis and Zakrajsek, FEDS Notes, updated monthly)"
    return {"EBP": _ser(_month(pd.to_numeric(x["ebp"], errors="coerce")), "Excess bond premium (Fed)", "pp", src),
            "EBP_PROB": _ser(_month(pd.to_numeric(x["est_prob"], errors="coerce") * 100), "Recession odds from the excess bond premium, 12 months (Fed)", "%", src)}


NEWS_URL = "https://www.frbsf.org/wp-content/uploads/news_sentiment_data.xlsx"


def news_sentiment() -> dict:
    """San Francisco Fed daily news sentiment (Shapiro, Sudhof and Wilson): how positive or negative economics articles in 24 US
    newspapers read, a trailing average with weights that fall with age. Daily from 1980, posted weekly. Kept: the days from 2005 and
    the monthly averages from 1980, complete months only."""
    r = requests.get(NEWS_URL, headers=UA, timeout=60)
    r.raise_for_status()
    x = pd.read_excel(io.BytesIO(r.content), sheet_name="Data")
    s = pd.Series(pd.to_numeric(x.iloc[:, 1], errors="coerce").values, index=pd.to_datetime(x.iloc[:, 0], errors="coerce"))
    s = s[s.index.notna()].dropna().sort_index()
    if len(s) < 15000 or s.abs().max() > 3:
        raise RuntimeError("short or changed file")
    m = s.resample("MS").mean()
    if s.index[-1] != s.index[-1] + pd.offsets.MonthEnd(0):
        m = m.iloc[:-1]   # the month still running
    src = "Federal Reserve Bank of San Francisco, Daily News Sentiment Index (Shapiro, Sudhof and Wilson)"
    return {"NEWS_SENT": _ser(s["2005":].round(3), "News sentiment about the US economy, daily (San Francisco Fed)", "index", src, group="Macro · Growth"),
            "NEWS_SENT_M": _ser(_month(m.round(4)), "News sentiment about the US economy, monthly average (San Francisco Fed)", "index", src, group="Macro · Growth")}


NC_META: dict = {}
NC_ROWS = (("CPI", "CPI Inflation", "CPI"), ("CORE", "Core CPI Inflation", "Core CPI"), ("PCE", "PCE Inflation", "PCE prices"), ("CPCE", "Core PCE Inflation", "Core PCE prices"))


def nowcast() -> dict:
    """Cleveland Fed inflation nowcasts, updated each working day. For every month: the last nowcast on file (for a month already
    published, the one standing when it came out) and the figure first published, month on month and on a year. From mid-2013.
    The day each CPI figure came out is in the file too, on the published figure's own label: kept in the file's _meta."""
    out, asof, days = {}, "", {}
    for kind, fname, unit in (("M", "month", "% on the month"), ("Y", "year", "% on a year")):
        r = requests.get(NOWCAST_URL.format(fname), headers=UA, timeout=60)
        r.raise_for_status()
        now, act = {}, {}
        for m in r.json():
            y, mm = (int(k) for k in m["chart"]["subcaption"].split("-"))
            t = pd.Timestamp(y, mm, 1)
            asof = max(asof, str(m["chart"].get("_comment", ""))[:10])
            for s in m["dataset"]:
                v = [float(d["value"]) for d in s.get("data", []) if d.get("value") not in (None, "")]
                if v:
                    name = s["seriesname"]
                    (act if name.startswith("Actual ") else now).setdefault(name.replace("Actual ", ""), {})[t] = v[-1]
                    if kind == "M" and name == "Actual CPI Inflation":
                        g = re.search(r"\{br\}(\d\d)/(\d\d)\{br\}", str([d for d in s["data"] if d.get("value") not in (None, "")][-1].get("tooltext", "")))
                        if g:
                            days[f"{y}-{mm:02d}"] = f"{y + (int(g[1]) < mm)}-{g[1]}-{g[2]}"
        for sid, name, lab in NC_ROWS:
            if len(now.get(name, {})) < 100 or len(act.get(name, {})) < 100:
                raise RuntimeError("short or changed file")
            src = "Federal Reserve Bank of Cleveland, inflation nowcasting"
            out[f"NC_{sid}_{kind}"] = _ser(_month(pd.Series(now[name]).sort_index()), f"{lab}: Cleveland Fed nowcast, {unit}", "%", src, group="Macro · Inflation")
            out[f"NCA_{sid}_{kind}"] = _ser(_month(pd.Series(act[name]).sort_index()), f"{lab}: as first published, {unit}", "%", src, group="Macro · Inflation")
    NC_META.update(asof=asof, cpi_days=days)
    return out


def zori() -> dict:
    r = requests.get(ZORI_URL, headers=UA, timeout=90)
    r.raise_for_status()
    z = pd.read_csv(io.StringIO(r.text))
    row = z[z["RegionName"] == "United States"].iloc[0]
    cols = [c for c in z.columns if c[:2] in ("19", "20")]
    s = pd.Series(pd.to_numeric(row[cols], errors="coerce").values, index=pd.to_datetime(cols)).dropna()
    return {"ZORI_US": _ser(_month(s), "US asking rents (Zillow Observed Rent Index)", "USD", "Zillow Observed Rent Index (all homes, smoothed), United States",
                            group="Macro · Inflation")}


def _oecd(flow: str, key: str, start: str = "1980-01") -> pd.DataFrame:
    r = requests.get(OECD.format(flow=flow, key=key), params={"startPeriod": start, "format": "csvfile"}, headers=UA, timeout=120)
    r.raise_for_status()
    df = pd.read_csv(io.StringIO(r.text))
    df["t"] = pd.to_datetime(df["TIME_PERIOD"].astype(str) + "-01", errors="coerce")
    return df.dropna(subset=["t", "OBS_VALUE"])


def cli_diffusion() -> dict:
    df = _oecd("OECD.SDD.STES,DSD_STES@DF_CLI,", f"{'+'.join(CLI_ECON)}.M.LI...AA...H")
    x = df.pivot_table(index="t", columns="REF_AREA", values="OBS_VALUE").sort_index()
    up = (x > x.shift(6)).astype(float).where(x.shift(6).notna() & x.notna())
    n = up.notna().sum(axis=1)
    s = (up.sum(axis=1) / n.where(n > 0) * 100)[n >= 10]
    return {"LD_CLI_DIFF": _ser(s, f"Leading-index diffusion: share of {len(CLI_ECON)} economies rising over 6 months", "%",
                                f"OECD composite leading indices ({', '.join(CLI_ECON)}); share above their level 6 months earlier")}


def cli_diffusion_xsp() -> dict:
    """The same breadth without share prices (owner's request, 23 Nov 2026): each economy's leading index rebuilt as the
    average of the OECD's own normalised components except share prices (LOCOSP), so it can be compared with equities
    without circularity. The OECD smooths and rescales its published index, so levels differ slightly; direction is what
    counts. At the ragged edge a month needs at least 60% of the economy's usual components."""
    df = _oecd("OECD.SDD.STES,DSD_STES@DF_CLI,", f"{'+'.join(CLI_ECON)}.M....NOR.IX..H")
    df = df[df["MEASURE"].astype(str).str.startswith("LOCO") & (df["MEASURE"] != "LOCOSP")]
    rise = {}
    for a, g in df.groupby("REF_AREA"):
        x = g.pivot_table(index="t", columns="MEASURE", values="OBS_VALUE").sort_index()
        n = x.notna().sum(axis=1)
        usual = n[n.index >= n.index.max() - pd.DateOffset(years=5)].median()
        s = x.mean(axis=1)[n >= max(1, 0.6 * usual)]
        s6 = s.shift(6, freq="MS").reindex(s.index)
        rise[a] = (s > s6).astype(float).where(s6.notna())
    r = pd.DataFrame(rise).sort_index()
    n = r.notna().sum(axis=1)
    out = (r.sum(axis=1) / n.where(n > 0) * 100)[n >= 10]
    if len(out) < 120:
        raise RuntimeError("short ex-share-price breadth")
    return {"LD_CLI_DIFF_XSP": _ser(out, f"Leading-index breadth without share prices: share of {len(CLI_ECON)} economies rising over 6 months", "%",
                                    "OECD composite leading indicator components (normalised), all except share prices, averaged per economy; "
                                    f"share above their level 6 months earlier ({', '.join(CLI_ECON)}); calculated")}


def money(fred: dict, asia: dict) -> dict:
    areas = list(MONEY_W)
    m = _oecd("OECD.SDD.STES,DSD_KEI@DF_KEI,", f"{'+'.join(areas)}.M.MANM+MABM....")
    m = m[m["UNIT_MEASURE"] == "IX"]
    p = _oecd("OECD.SDD.STES,DSD_KEI@DF_KEI,", f"{'+'.join(areas)}.M.CP....")
    p = p[p["UNIT_MEASURE"] == "IX"]
    infl = {}
    for a in areas:   # CPI inflation, year on year: OECD where current, else FRED (euro area) or the Japan series already loaded
        g = p[p["REF_AREA"] == a]
        s = pd.Series(g["OBS_VALUE"].astype(float).values, index=g["t"]).sort_index()
        s = month_grid(s[~s.index.duplicated(keep="last")])
        y = (s / s.shift(12) - 1) * 100
        if a == "EA20" and "EA_HICP" in fred:   # OECD's euro-area CPI stopped in Dec 2025
            h = _month(unpack(fred["EA_HICP"]))
            y = ((h / h.shift(12) - 1) * 100).combine_first(y)
        if a == "JPN" and "JP_CPI_YOY" in asia:
            y = _month(unpack(asia["JP_CPI_YOY"])).combine_first(y)
        infl[a] = y.dropna()
    out = {}
    for meas, sid, lab in (("MANM", "LD_RNM6", "narrow"), ("MABM", "LD_RBM6", "broad")):
        rows = {}
        for a in areas:
            g = m[(m["REF_AREA"] == a) & (m["MEASURE"] == meas)]
            if g.empty or a not in infl:
                continue
            s = pd.Series(g["OBS_VALUE"].astype(float).values, index=g["t"]).sort_index()
            s = month_grid(s[~s.index.duplicated(keep="last")])
            if s.index[-1] < pd.Timestamp.today() - pd.DateOffset(months=9):   # stopped reporting (Brazil and India broad money end in 2018)
                continue
            # definition breaks: a one-month jump of more than 40% (US M1 in May 2020, when the Fed moved savings deposits
            # into M1 and it tripled) is spliced out: earlier levels are rescaled so that month shows no growth
            mom = s / s.shift(1)
            for t in mom[(mom > 1.4) | (mom < 0.7)].index:
                s.loc[s.index < t] *= mom[t]
                print(f"    money: spliced a definition break in {a} {meas} at {t:%Y-%m} (x{mom[t]:.2f})")
            g6 = ((s / s.shift(6)) ** 2 - 1) * 100
            pi = infl[a].reindex(g6.index.union(infl[a].index)).ffill(limit=3).reindex(g6.index)
            rows[a] = (g6 - pi).dropna()
        x = pd.DataFrame(rows).sort_index()
        w = pd.Series(MONEY_W)[x.columns]
        have = x.notna()
        cover = (have * w).sum(axis=1) / w.sum()
        s = (x.fillna(0) * w).sum(axis=1) / (have * w).sum(axis=1)
        s = s[(cover >= 0.6) & (have.sum(axis=1) >= 4)]
        out[sid] = _ser(s, f"Global real {lab} money, 6-month annualised growth (ex-China)", "%",
                        f"OECD key indicators ({meas}) for {', '.join(x.columns)}, less CPI inflation; GDP-weighted. China publishes no series to the OECD.")
    return out


# Design plan 5, Step 4 (owner's approval 26 Nov 2026): "excess liquidity" = real narrow-money growth minus economic growth,
# the idea behind a Bloomberg chart the owner sent ("G10 excess liquidity" against the S&P 500), rebuilt on public data. It is
# a reconstruction, not Bloomberg's series. The five G10 economies the OECD still carries narrow money for (97% of G10 GDP;
# Sweden and Switzerland stopped reporting in 2018), GDP-weighted. Money is converted to US dollars at monthly average
# exchange rates and deflated by US consumer prices, so a weaker dollar adds to it; growth = industrial production.
EL_W = {"USA": 29.2, "EA20": 16.4, "JPN": 4.0, "GBR": 3.6, "CAN": 2.2}   # nominal GDP 2024, USD trillions (IMF)
EL_FX = {"EA20": ("FX_USDEUR", "EURUSD", False), "JPN": ("FX_JPYUSD", "USDJPY", True), "GBR": ("FX_USDGBP", "GBPUSD", False),
         "CAN": ("FX_CADUSD", None, True)}   # FRED id, Yahoo fallback, quoted as units per US dollar


def excess_liquidity(fred: dict, yahoo: dict) -> dict:
    df = _oecd("OECD.SDD.STES,DSD_KEI@DF_KEI,", f"{'+'.join(EL_W)}.M.MANM+PRVM....", "1990-01")

    def ser(a, meas, **kw):
        g = df[(df["REF_AREA"] == a) & (df["MEASURE"] == meas) & (df["UNIT_MEASURE"] == "IX")]
        for k, v in kw.items():
            g = g[g[k] == v]
        s = pd.Series(g["OBS_VALUE"].astype(float).values, index=g["t"]).sort_index()
        return month_grid(s[~s.index.duplicated(keep="last")])

    if "CPI" not in fred:
        raise RuntimeError("US CPI not loaded")
    cpi = _month(unpack(fred["CPI"]))
    us_infl = ((cpi / cpi.shift(12) - 1) * 100).dropna()
    usd_per = {}
    for a, (fid, yid, per_usd) in EL_FX.items():   # monthly average exchange rate, as US dollars per unit of the currency
        s = unpack(fred[fid]) if fid in fred else unpack(yahoo[yid]) if yid and yid in yahoo else None
        if s is not None and len(s):
            m = s.groupby(s.index.to_period("M")).mean()
            m.index = m.index.to_timestamp()
            usd_per[a] = 1 / m if per_usd else m
    rm, ip = {}, {}
    for a in EL_W:
        m = ser(a, "MANM")
        mom = m / m.shift(1)
        for t in mom[(mom > 1.4) | (mom < 0.7)].index:   # definition breaks (US M1, May 2020): spliced as in money()
            m.loc[m.index < t] *= mom[t]
        if a != "USA":
            if a not in usd_per:
                continue
            m = m * usd_per[a].reindex(m.index)   # Design plan 12: no dropna before the 12-month change
        g = (m / m.shift(12) - 1) * 100
        rm[a] = (g - us_infl.reindex(g.index)).dropna()
        p = ser(a, "PRVM", ACTIVITY="BTE", ADJUSTMENT="Y")
        ip[a] = ((p / p.shift(12) - 1) * 100).dropna()

    def wavg(d):
        x = pd.DataFrame(d).sort_index()
        w = pd.Series(EL_W)[x.columns]
        have = x.notna()
        return ((x.fillna(0) * w).sum(axis=1) / (have * w).sum(axis=1))[have.sum(axis=1) >= 4]

    RM, IP = wavg(rm), wavg(ip)
    EL = (RM - IP).dropna()
    if len(EL) < 120:
        raise RuntimeError("excess liquidity: too short")
    src = (f"OECD key indicators (narrow money MANM, industrial production PRVM) for {', '.join(rm)}; exchange rates (FRED, Yahoo); "
           "US CPI (FRED); GDP-weighted; calculated. A reconstruction on public data of the excess-liquidity idea, not Bloomberg's series")
    return {"LD_EL_G10": _ser(EL, "G10 excess liquidity (a reconstruction): real money growth minus production growth", "pts", src),
            "LD_EL_MONEY": _ser(RM.reindex(EL.index), "G10 real narrow money in US dollars, % on a year", "%", src),
            "LD_EL_IP": _ser(IP.dropna(), "G10 industrial production, % on a year", "%", src)}


# ------------------------------------------------------------------ Design plan 9: global cycle composite (1 Dec 2026)
# A reconstruction on public data of the idea behind a bank's global cycle indicator: six of its seven parts (the seventh,
# analysts' earnings revisions, is licensed and left out). Each part is counted in standard deviations from its own average
# since 1990; confidence, producer prices and credit spreads enter as they are, capacity use and unemployment as their change
# on a year (their levels drift over decades). The composite is the plain average of the parts. A trough is called once the
# line has risen GC_TURN from its low, a peak once it has fallen GC_TURN from its high. The page reads the rule, the turns and
# the parts from _meta.gc, so the note and the code cannot disagree. Never the bank's series or its name.
GC_START = "1990-01-01"
GC_TURN = 0.25
GC_PARTS = [("IND", "Industrial confidence", "Business confidence, G20 (OECD)"),
            ("CON", "Consumer confidence", "Consumer confidence, G20 (OECD)"),
            ("CAP", "Capacity utilisation", "Factory capacity in use, US and euro area, change on a year"),
            ("UNE", "Unemployment", "G7 unemployment rate, change on a year, upside down"),
            ("PPI", "Producer prices", "Producer prices, US and Japan, % on a year"),
            ("CRD", "Credit spreads", "Moody’s Baa yield over the 10-year Treasury, upside down")]
GC_META: dict = {}


def _gc_period(p: str):
    p = str(p)
    if "-Q" in p:
        y, q = p.split("-Q")
        return pd.Timestamp(int(y), (int(q) - 1) * 3 + 1, 1)
    return pd.to_datetime(p + "-01", errors="coerce")


def _gc_turns(c: pd.Series, delta: float) -> list:
    """[(kind, month of the turn, value, month it was called)]: called once the line has moved delta from its low or high."""
    out, state = [], None
    lo_t = hi_t = c.index[0]
    lo = hi = float(c.iloc[0])
    for t, v in c.items():
        if v < lo:
            lo, lo_t = v, t
        if v > hi:
            hi, hi_t = v, t
        if state != "up" and v - lo >= delta:
            out.append(("trough", lo_t, lo, t)); state = "up"; hi, hi_t = v, t
        elif state != "down" and hi - v >= delta:
            out.append(("peak", hi_t, hi, t)); state = "down"; lo, lo_t = v, t
    return out


def global_cycle(fred: dict, asia: dict) -> dict:
    def pick(df, **kw):   # one series from an OECD frame; when several variants remain, the longest
        g = df
        for k, v in kw.items():
            g = g[g[k] == v]
        if g.empty:
            raise RuntimeError(f"OECD: nothing for {kw}")
        cols = [c for c in ("ADJUSTMENT", "ACTIVITY", "TRANSFORMATION", "UNIT_MEASURE") if c in g]
        g = max(g.groupby(cols), key=lambda kv: len(kv[1]))[1] if cols else g
        s = pd.Series(g["OBS_VALUE"].astype(float).values, index=g["t"]).sort_index()
        return s[~s.index.duplicated(keep="last")]

    def wavg(d: dict, w: dict) -> pd.Series:   # every economy needed for a month
        x = pd.DataFrame(d).sort_index()
        ww = pd.Series(w)[x.columns]
        return (x * ww).sum(axis=1, min_count=len(ww))[x.notna().all(axis=1)] / ww.sum()

    conf = _oecd("OECD.SDD.STES,DSD_STES@DF_CLI,", "G20.M.BCICP+CCICP...AA...H", "1985-01")
    bts = _oecd_raw("OECD.SDD.STES,DSD_STES@DF_BTS,", "USA+EA20.M+Q.CURT......", "1985-01")
    bts["t"] = bts["TIME_PERIOD"].map(_gc_period)
    une = _oecd("OECD.SDD.STES,DSD_KEI@DF_KEI,", "G7.M.UNEMP....", "1985-01")
    for need in ("PPI_ALL", "BAA_10Y"):
        if need not in fred:
            raise RuntimeError(f"{need} not loaded")
    if "JP_PPI_YOY" not in asia:
        raise RuntimeError("JP_PPI_YOY not loaded")
    cu_us = month_grid(pick(bts, REF_AREA="USA", FREQ="M"))   # Design plan 12: changes by date
    cu_ea = pick(bts, REF_AREA="EA20", FREQ="Q").resample("MS").ffill(limit=2)   # a quarter's survey, stamped at its first month
    un = month_grid(pick(une, REF_AREA="G7"))
    us_ppi = _month(unpack(fred["PPI_ALL"]))
    raw = {"IND": pick(conf, MEASURE="BCICP"), "CON": pick(conf, MEASURE="CCICP"),
           "CAP": wavg({"USA": cu_us - cu_us.shift(12), "EA": cu_ea - cu_ea.shift(12)}, {"USA": 0.6, "EA": 0.4}),
           "UNE": -(un - un.shift(12)),
           "PPI": wavg({"USA": (us_ppi / us_ppi.shift(12) - 1) * 100, "JPN": _month(unpack(asia["JP_PPI_YOY"]))}, {"USA": 0.75, "JPN": 0.25}),
           "CRD": -_month(unpack(fred["BAA_10Y"]))}
    parts = {}
    for k, s in raw.items():
        s = s.dropna()
        s = s[s.index >= GC_START]
        if len(s) < 240:
            raise RuntimeError(f"global cycle: {k} too short ({len(s)} months)")
        parts[k] = (s - s.mean()) / s.std()
    X = pd.DataFrame(parts).sort_index()
    have = X.notna().sum(axis=1)   # a month is published once at least four parts have a reading for it
    C = X.ffill(limit=3).mean(axis=1)[have >= 4].dropna()
    if len(C) < 400:
        raise RuntimeError("global cycle: too short")
    T = _gc_turns(C, GC_TURN)
    state = pd.Series(np.nan, index=C.index)
    for kind, _, _, called in T:
        state.loc[state.index >= called] = 1.0 if kind == "trough" else -1.0
    GC_META.clear()
    GC_META.update(start=GC_START[:7], rule=GC_TURN, ppi=["US", "Japan"],
                   ppi_note="The euro area is left out: the ECB's producer price series ends in Sep 2025 and no current free feed was found.",
                   parts=[[k, name, what] for k, name, what in GC_PARTS],
                   turns=[[k, t.strftime("%Y-%m"), round(float(v), 3), tc.strftime("%Y-%m")] for k, t, v, tc in T])
    src = ("OECD (G20 business and consumer confidence; US and euro-area capacity use; G7 unemployment); FRED (US producer prices "
           "PPIACO, Moody's Baa less 10Y); Bank of Japan (producer prices); calculated. A reconstruction on public data of the idea "
           "behind a bank's global cycle indicator, six of its seven parts")
    out = {"LD_GC": _ser(C, "Global cycle composite (a reconstruction), standard deviations from its 1990 average", "sd", src, group="Macro · Global cycle"),
           "LD_GC_STATE": _ser(state, "Global cycle composite: +1 after a trough is called, −1 after a peak", "state", src, group="Macro · Global cycle")}
    for k, name, what in GC_PARTS:
        out[f"LD_GC_{k}"] = _ser(X[k].dropna(), f"Global cycle composite, part: {name} ({what})", "sd", src, group="Macro · Global cycle")
    return out


def _dgm(dataset: str, filt: str | None = None) -> pd.DataFrame:
    params = {"id": dataset, "limit": 100000}
    if filt:
        params["filter"] = filt
    r = requests.get(DGM, params=params, headers=UA, timeout=90)
    r.raise_for_status()
    d = pd.DataFrame(r.json())
    d["date"] = pd.to_datetime(d["date"])
    return d.sort_values("date")


def malaysia() -> dict:
    out = {}
    src = "data.gov.my"
    for model, sid, lab in (("B2C", "MY_FPX_B2C", "consumers"), ("B2B", "MY_FPX_B2B", "businesses")):
        d = _dgm("trnsc_daily_fpx", f"{model}@model").set_index("date")["value"].astype(float)
        d = d.asfreq("D").fillna(0).rolling(28, min_periods=28).sum() / 1e9
        out[sid] = _ser(d, f"Malaysia online payments (FPX) by {lab}, 28-day total", "RM bn", f"Bank Negara Malaysia via {src} (trnsc_daily_fpx, {model})",
                        group="Malaysia · Pulse")
    c = _dgm("registrations_type_fuel", "car@type")
    c = c[c["fuel"] == "all_fuels"].set_index("date")["registrations"].astype(float)
    out["MY_CARS"] = _ser(c, "Malaysia new car registrations", "cars", f"Road Transport Department via {src} (registrations_type_fuel)", group="Malaysia · Pulse")
    for code, sid, lab in (("ALL", "MY_ARR", "all countries"), ("CHN", "MY_ARR_CN", "from China"), ("SGP", "MY_ARR_SG", "from Singapore")):
        a = _dgm("arrivals", f"{code}@country").set_index("date")["arrivals"].astype(float)
        out[sid] = _ser(a, f"Malaysia tourist arrivals, {lab}", "persons", f"Tourism Malaysia via {src} (arrivals)", group="Malaysia · Pulse")
    for sec, sid, lab in (("local_commercial", "MY_ELEC_COM", "business (commercial and industrial)"), ("total", "MY_ELEC_TOT", "total")):
        e = _dgm("electricity_consumption", f"{sec}@sector").set_index("date")["consumption"].astype(float)
        out[sid] = _ser(e, f"Malaysia electricity use, {lab}", "GWh", f"Energy Commission via {src} (electricity_consumption)", group="Malaysia · Pulse")
    x = _dgm("trade_sitc_1d", "7@section").set_index("date")["exports"].astype(float) / 1e9
    out["MY_EXP_EE"] = _ser(x, "Malaysia machinery and transport equipment exports (SITC 7, incl. electronics)", "RM bn", f"DOSM via {src} (trade_sitc_1d)",
                            group="Malaysia · Pulse")
    v = _dgm("tradeidx", "overall@section").set_index("date")["exports_volume"].astype(float)
    out["MY_EXP_VOL"] = _ser(v, "Malaysia export volume index", "idx", f"DOSM via {src} (tradeidx)", group="Malaysia · Pulse")
    return out


# ------------------------------------------------------------------ derived
def _get(files: list[dict], sid: str) -> pd.Series | None:
    for f in files:
        if sid in f and isinstance(f[sid], dict) and "d" in f[sid]:
            return unpack(f[sid])
    return None


def _transform(s: pd.Series, how: str) -> pd.Series:
    x = avg3(_month(s))   # Design plan 12: at least two of the three months
    if how == "g6":
        return ((x / x.shift(6)) ** 2 - 1) * 100
    if how == "d6":
        return x - x.shift(6)
    return x


def derived(files: list[dict], have: dict) -> dict:
    out = {}
    g = lambda k: _get(files, k) if _get(files, k) is not None else (unpack(have[k]) if k in have else None)
    # regional Fed surveys: new orders minus inventories, prices paid
    pno, piv, eno, eiv, ppp, epp = (g(k) for k in ("PHILLY_NO", "PHILLY_IV", "EMPIRE_NO", "EMPIRE_IV", "PHILLY_PP", "EMPIRE_PP"))
    if pno is not None and piv is not None:
        oi = (_month(pno) - _month(piv)).dropna()
        out["LD_OI_PHI"] = _ser(oi, "Philadelphia Fed new orders minus inventories", "pts", "Philadelphia Fed manufacturing survey via FRED (NOCDFSA066MSFRBPHI − IVCDFSA066MSFRBPHI)")
        have["LD_OI_PHI"] = out["LD_OI_PHI"]
        if eno is not None and eiv is not None:
            avg = pd.concat([oi, (_month(eno) - _month(eiv))], axis=1).dropna().mean(axis=1)
            out["LD_OI_AVG"] = _ser(avg, "Regional Fed new orders minus inventories (Philadelphia and New York)", "pts",
                                    "Philadelphia and New York Fed manufacturing surveys via FRED; average of the two")
    if ppp is not None and epp is not None:
        pp = pd.concat([_month(ppp), _month(epp)], axis=1).dropna().mean(axis=1)
        out["LD_PP_AVG"] = _ser(pp, "Regional Fed prices paid (Philadelphia and New York)", "pts", "Philadelphia and New York Fed manufacturing surveys via FRED; average of the two",
                                group="Macro · Inflation")
    # cycle baskets: average z-score (expanding, so past values never use later data) of each component's six-month change
    for key, (name, comps) in BASKETS.items():
        zs = []
        for sid, how, sign in comps:
            s = g(sid)
            if s is None:
                continue
            y = _transform(s, how).dropna() * sign
            mu, sd = y.expanding(120).mean(), y.expanding(120).std()
            zs.append(((y - mu) / sd).dropna())
        if len(zs) >= max(2, math.ceil(len(comps) / 2)):
            x = pd.concat(zs, axis=1, sort=True)
            b = x.mean(axis=1)[x.notna().sum(axis=1) >= math.ceil(len(comps) / 2)]
            out[f"LD_BASKET_{key}"] = _ser(b, f"US cycle: {name} basket", "z",
                                           f"Average of {len(zs)} components' six-month change, each in standard deviations from its own past (FRED: {', '.join(c[0] for c in comps)})",
                                           group="Macro · Cycle")
    # market canaries: month-end price ratios
    for sid, (a, b, lab) in CANARIES.items():
        sa, sb = g(a), g(b)
        if sa is not None and sb is not None:
            r = (_month(sa) / _month(sb)).dropna()
            out[sid] = _ser(r, lab, "ratio", f"Yahoo Finance ({a} ÷ {b}), month-end", group="Markets · Canaries")
    # Asian trade pulse: average z-score of the early exporters (3-month average, year on year)
    zs = []
    for sid, level in PULSE:
        s = g(sid)
        if s is None:
            continue
        m = _month(s)
        y = (m / m.shift(12) - 1) * 100 if level else m
        y = avg3(y).dropna()
        y = y[y.index >= "2000-01-01"]
        zs.append(((y - y.expanding(60).mean()) / y.expanding(60).std()).dropna())
    if len(zs) >= 4:
        x = pd.concat(zs, axis=1, sort=True)
        out["LD_ASIA_PULSE"] = _ser(x.mean(axis=1)[x.notna().sum(axis=1) >= 4], "Asian trade pulse (early exporters)", "z",
                                    "Korea, Taiwan, Singapore, Japan and China exports, Taiwan export orders, Korean chip exports: 3-month average growth, "
                                    "each in standard deviations from its own past, averaged", group="Macro · Asia")
    # China credit impulse (BIS, quarterly): change in the 4-quarter flow of new credit, % of GDP
    cr, pct = g("CN_CREDIT"), g("CN_CREDIT_GDP")
    if cr is not None and pct is not None:
        df = pd.concat([quarter_grid(cr), quarter_grid(pct)], axis=1, keys=["c", "p"])   # Design plan 12: quarters by date
        gdp = df["c"] / (df["p"] / 100)
        flow = df["c"] - df["c"].shift(4)
        out["LD_CN_FLOW"] = _ser((flow / gdp * 100).dropna(), "China new credit over 4 quarters, % of GDP (BIS)", "% of GDP",
                                 "BIS credit to the private non-financial sector via FRED (CRDQCNAPABIS, QCNPAM770A)", group="Macro · China", freq="Q")
        out["LD_CN_IMPULSE"] = _ser(((flow - flow.shift(4)) / gdp * 100).dropna(), "China credit impulse (BIS, quarterly)", "% of GDP",
                                    "BIS via FRED: change over a year in the 4-quarter flow of new private credit, % of GDP. Arrives about a year late.",
                                    group="Macro · China", freq="Q")
    return out


def build(status: dict) -> None:
    print("Leading indicators (NY Fed, Zillow, OECD, data.gov.my, FINRA, derived)")
    old = load_existing("leads.json")
    fred, yahoo, asia = load_existing("fred.json"), load_existing("yahoo.json"), load_existing("asia.json")
    files = [fred, yahoo, asia, load_existing("korea.json"), load_existing("taiwan.json"), load_existing("derived.json")]
    out: dict = {}
    steps = (("GSCPI", gscpi, ("GSCPI",)), ("Zillow rents", zori, ("ZORI_",)),
             ("Fed excess bond premium", ebp, ("EBP",)), ("Cleveland Fed inflation nowcast", nowcast, ("NC_", "NCA_")),   # review of 22 Dec 2026
             ("San Francisco Fed news sentiment", news_sentiment, ("NEWS_SENT",)),
             ("OECD leading-index diffusion", cli_diffusion, ("LD_CLI_DIFF",)),
             ("OECD breadth without share prices", cli_diffusion_xsp, ("LD_CLI_DIFF_XSP",)),
             ("OECD money", lambda: money(fred, asia), ("LD_RNM6", "LD_RBM6")), ("Malaysia pulse", malaysia, ("MY_",)),
             ("G10 excess liquidity", lambda: excess_liquidity(fred, yahoo), ("LD_EL_",)),
             ("Global cycle composite", lambda: global_cycle(fred, asia), ("LD_GC",)),   # Design plan 9
             ("OECD household saving", savings_oecd, ("SAVQ_USA", "SAVQ_CAN", "SAVQ_GBR", "SAVQ_DEU", "SAVQ_FRA", "SAVQ_ITA", "SAVQ_ESP", "SAVQ_AUS", "SAVQ_JPN", "SAVQ_KOR", "SAVA_")),
             ("Japan household saving (OECD sector accounts)", savings_japan, ("SAVQN_JPN",)),
             ("Euro area household saving (ECB sector accounts)", savings_ea, ("SAVQ_EA",)),
             ("FINRA margin statistics", finra_margin, ("FINRA_",)),
             ("Treasury TIC major foreign holders", tic_holders, ("TIC_",)),   # Design plan 11, chart 9
             ("US Treasury auctions", auctions, ("AUC_",)),
             ("derived", lambda: derived(files, out), ("LD_OI", "LD_PP", "LD_BASKET", "CAN_", "LD_ASIA", "LD_CN")))
    for name, fn, prefixes in steps:
        try:
            got = fn()
            if not got:
                raise RuntimeError("no series")
            out.update(got)
            print(f"  {name}: {len(got)} series")
            for k in got:
                status[k] = "ok"
        except Exception as e:
            kept = {k: v for k, v in old.items() if k.startswith(prefixes) and k not in out}
            out.update(kept)
            print(f"  {name} failed ({type(e).__name__}: {str(e)[:80]}); kept {len(kept)} previous")
            for k in kept:
                status[k] = "stale (kept previous)"
    out["_meta"] = {"fetched_utc": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"), "cli_econ": CLI_ECON, "money_w": MONEY_W,
                    "gc": dict(GC_META) if GC_META else (old.get("_meta") or {}).get("gc"), "nowcast": dict(NC_META) if NC_META else (old.get("_meta") or {}).get("nowcast"),
                    "auc": dict(AUC_META) if AUC_META else (old.get("_meta") or {}).get("auc")}   # Design plan 9: the composite's rule, parts and turns
    write("leads.json", out)


if __name__ == "__main__":
    build({})
