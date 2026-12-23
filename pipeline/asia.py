"""
Asia layer: Singapore (SingStat Table Builder, incl. MAS rates) and Malaysia (OpenDOSM, Bank Negara).
No API keys needed.

Each entry becomes a normal series in docs/data/asia.json (same format as fred.json),
with its source and table/series code recorded so the dashboard can quote it.
"""
from __future__ import annotations

import time
from datetime import date

import pandas as pd

from fetch import avg3, bnm_open, get, load_existing, month_grid, pack, quarter_grid, unpack, write

SINGSTAT = "https://tablebuilder.singstat.gov.sg/api/table/tabledata/{table}"
OPENDOSM = "https://api.data.gov.my/data-catalogue/"
BNM = "https://api.bnm.gov.my/public/{path}"
BNM_HDR = {"Accept": "application/vnd.BNM.API.v1+json"}

# (id, table, seriesNo, label, group, kind, unit, source text)
SG = [
    ("SORA",      "M700071", "21", "SORA (monthly avg)",            "Rates · Singapore", "yield", "%", "MAS via SingStat (M700071, Singapore Overnight Rate Average)"),
    ("SORA3M",    "M700071", "23", "3M compounded SORA",            "Rates · Singapore", "yield", "%", "MAS via SingStat (M700071, Compounded SORA 3M)"),
    ("SGS1Y",     "M700071", "18", "SGS 1Y T-bill yield",           "Rates · Singapore", "yield", "%", "MAS via SingStat (M700071, 1Y T-bill)"),
    ("SGS2Y",     "M700071", "13", "SGS 2Y yield",                  "Rates · Singapore", "yield", "%", "MAS via SingStat (M700071, SGS 2Y)"),
    ("SGS5Y",     "M700071", "10", "SGS 5Y yield",                  "Rates · Singapore", "yield", "%", "MAS via SingStat (M700071, SGS 5Y)"),
    ("SGS10Y",    "M700071", "15", "SGS 10Y yield",                 "Rates · Singapore", "yield", "%", "MAS via SingStat (M700071, SGS 10Y)"),
    ("SGS20Y",    "M700071", "20", "SGS 20Y yield",                 "Rates · Singapore", "yield", "%", "MAS via SingStat (M700071, SGS 20Y)"),
    ("SG_CPI",    "M213751", "1",  "Singapore CPI (all items)",     "Macro · Singapore", "level", "idx", "SingStat (M213751, CPI 2024=100)"),
    ("SG_CORE_YOY", "M213891", "1.2", "MAS core inflation YoY",     "Macro · Singapore", "level", "%", "MAS & SingStat (M213891, MAS Core Inflation Measure)"),
    ("SG_GDP",    "M015662", "1",  "Singapore real GDP (SA)",       "Macro · Singapore", "level", "S$ mn", "SingStat (M015662, GDP in chained 2015 dollars, SA)"),
    ("SG_NODX",   "M451301", "1",  "NODX total",                    "Macro · Singapore", "level", "S$ k", "Enterprise Singapore via SingStat (M451301)"),
    ("SG_NODX_CN","M451301", "1.10", "NODX to Mainland China",      "Macro · Singapore", "level", "S$ k", "Enterprise Singapore via SingStat (M451301)"),
    ("SG_NODX_US","M451301", "1.11", "NODX to United States",       "Macro · Singapore", "level", "S$ k", "Enterprise Singapore via SingStat (M451301)"),
    ("SG_UNEMP",  "M182342", "1",  "Singapore unemployment rate (SA)", "Macro · Singapore", "level", "%", "MOM via SingStat (M182342)"),
    # business surveys, quarterly (owner's request, 24 Nov 2026; Singapore's PMI from SIPMM has no data feed)
    ("SG_BEXP_MFG", "M250142", "1", "Singapore manufacturers' business expectations (next 6 months, SA)", "Macro · Singapore", "level", "% balance",
     "EDB via SingStat (M250142, general business expectations, net weighted balance, SA)"),
    ("SG_BEXP_SVC", "M250431", "1", "Singapore services business outlook (next 6 months)", "Macro · Singapore", "level", "% balance",
     "SingStat (M250431, services general business outlook, net weighted balance)"),
]

# (id, dataset, filter, value column, label, group, unit)
MY = [
    ("MY_CPI",      "cpi_headline", "overall@division", "index",    "Malaysia CPI",                "%"),
    ("MY_CORE_CPI", "cpi_core",     "overall@division", "index",    "Malaysia core CPI",           "%"),
    ("MY_IPI_YOY",  "ipi",          "growth_yoy@series", "index",   "Malaysia industrial production YoY", "%"),
    ("MY_UNEMP",    "lfs_month",    None,                "u_rate",  "Malaysia unemployment rate",  "%"),
    ("MY_EXPORTS",  "trade_sitc_1d", "overall@section",  "exports", "Malaysia exports",            "RM"),
    ("MY_GDP_YOY",  "gdp_qtr_real", "growth_yoy@series", "value",   "Malaysia real GDP YoY",       "%"),
    ("MY_LEADING",  "economic_indicators", None,         "leading",    "Malaysia leading index (DOSM)",    "idx"),
    ("MY_COINCIDENT", "economic_indicators", None,       "coincident", "Malaysia coincident index (DOSM)", "idx"),
    ("MY_LAGGING",  "economic_indicators", None,         "lagging",    "Malaysia lagging index (DOSM)",    "idx"),
    ("MY_LEAD_DIFF", "economic_indicators", None,        "leading_diffusion", "Malaysia leading index diffusion", "%"),
    ("MY_PPI_YOY",  "ppi",          "growth_yoy@series", "index",   "Malaysia producer prices YoY",  "%"),
    ("MY_RETAIL_YOY", "iowrt",      "growth_yoy@series", "volume",  "Malaysia wholesale & retail trade volume YoY", "%"),
    ("MY_TRADE_BAL", "trade_headline", "abs@series",     "balance", "Malaysia trade balance",        "RM"),
    ("MY_IMPORTS",  "trade_headline", "abs@series",      "imports", "Malaysia imports",              "RM"),
]
# Bank Negara's own open data portal (data.bnm.gov.my), read directly since 23 Dec 2026: the copies on data.gov.my stopped at June 2026.
# Checked on every shared month: the same rates (the portal gives two decimals) and the same money supply (within 0.05%).
# (id, portal file, column naming the line, line, scale, label, group, kind, unit)
MY_BNM = [
    ("MY_ALR",  "interest_rates_monthly", "rate", "weighted_average_lending_rate", 1, "Malaysia average lending rate (weighted)", "Rates · Malaysia", "yield", "%"),
    ("MY_BR",   "interest_rates_monthly", "rate", "weighted_base_rate", 1, "Malaysia base rate (weighted)", "Rates · Malaysia", "yield", "%"),
    ("MY_FD12", "interest_rates_monthly", "rate", "weighted_fixed_deposit_12m", 1, "Malaysia 12M fixed deposit rate (weighted)", "Rates · Malaysia", "yield", "%"),
    ("MY_M2",   "monetary_aggregates_monthly", "aggregate", "m2", 1e6, "Malaysia M2", "Macro · Malaysia", "level", "RM mn"),
    ("MY_M3",   "monetary_aggregates_monthly", "aggregate", "m3", 1e6, "Malaysia M3", "Macro · Malaysia", "level", "RM mn"),
]


def _singstat_key(k: str) -> pd.Timestamp | None:
    k = k.strip()
    try:
        if "Q" in k:                       # '2026 2Q'
            y, q = k.split()
            return pd.Timestamp(int(y), (int(q[0]) - 1) * 3 + 1, 1)
        return pd.to_datetime(k, format="%Y %b")   # '2026 Sep'
    except Exception:
        return None


def fetch_singstat(table: str, series_no: str) -> pd.Series | None:
    r = get(SINGSTAT.format(table=table), {"seriesNoORrowNo": series_no, "limit": 5000})
    for _ in range(2):   # SingStat often times out for a minute or two: wait and try again
        if r is not None:
            break
        time.sleep(20)
        r = get(SINGSTAT.format(table=table), {"seriesNoORrowNo": series_no, "limit": 5000}, tries=1)
    if r is None:
        return None
    rows = (r.json().get("Data") or {}).get("row") or []
    row = next((x for x in rows if x.get("seriesNo") == series_no), None)
    if not row:
        return None
    pts = {}
    for c in row["columns"]:
        t = _singstat_key(c["key"])
        try:
            v = float(c["value"])
        except (TypeError, ValueError):
            continue
        if t is not None:
            pts[t] = v
    s = pd.Series(pts).sort_index()
    return s if len(s) > 12 else None


def fetch_opendosm(dataset: str, flt: str | None, col: str) -> pd.Series | None:
    params = {"id": dataset, "limit": 20000}
    if flt:
        params["filter"] = flt
    r = get(OPENDOSM, params)
    if r is None:
        return None
    df = pd.DataFrame(r.json())
    if df.empty or col not in df:
        return None
    s = pd.Series(pd.to_numeric(df[col], errors="coerce").values, index=pd.to_datetime(df["date"])).dropna().sort_index()
    return s[~s.index.duplicated(keep="last")] if len(s) > 12 else None


def _bnm_line(df: pd.DataFrame | None, col: str, line: str, scale: float) -> pd.Series | None:
    """One line of a monthly portal file; interest rates are the commercial banks'."""
    if df is None:
        return None
    g = df[df[col] == line]
    if "institution" in g:
        g = g[g["institution"] == "commercial_banks"]
    s = pd.Series(pd.to_numeric(g["value"], errors="coerce").values / scale, index=g["date"].values).dropna()
    s = s[~s.index.duplicated(keep="last")]
    return s if len(s) > 12 else None


def fetch_opr() -> pd.Series | None:
    """OPR decision history (step series) from BNM, 2005 onward."""
    import requests
    pts = {}
    for y in range(2005, date.today().year + 1):
        try:
            r = requests.get(BNM.format(path=f"opr/year/{y}"), headers=BNM_HDR, timeout=30)
            if r.status_code != 200:
                continue
            for d in r.json().get("data", []):
                pts[pd.Timestamp(d["date"])] = float(d["new_opr_level"])
        except Exception:
            continue
        time.sleep(0.2)
    if len(pts) < 5:
        return None
    s = pd.Series(pts).sort_index()
    # a step series: month-ends plus each decision date (so the latest decision shows straight away)
    idx = pd.date_range(s.index.min(), pd.Timestamp.today().normalize(), freq="ME")
    return s.reindex(s.index.union(idx)).ffill()


def build_asia(status: dict) -> dict[str, pd.Series]:
    old = load_existing("asia.json")
    out, series = {}, {}

    def keep(sid, s, meta):
        if s is not None and len(s):
            out[sid] = {**meta, **pack(s)}
            series[sid] = s
            status[sid] = "ok"
        elif sid in old:
            out[sid] = old[sid]
            series[sid] = unpack(old[sid])
            status[sid] = "stale (kept previous)"
        else:
            status[sid] = "missing"
        print(f"  {sid:<12} {status[sid]}")

    print("Asia: Singapore")
    for sid, table, sno, label, group, kind, unit, src in SG:
        keep(sid, fetch_singstat(table, sno), dict(label=label, group=group, kind=kind, unit=unit, source=src))
        time.sleep(0.2)
    print("Asia: Malaysia")
    for sid, ds, flt, col, label, unit in MY:
        kind = "level"
        keep(sid, fetch_opendosm(ds, flt, col), dict(label=label, group="Macro · Malaysia", kind=kind, unit=unit,
                                                     source=f"DOSM via OpenDOSM ({ds})"))
    files = {f: bnm_open(f, {col, "value"}) for f, col in {(x[1], x[2]) for x in MY_BNM}}
    for sid, f, col, line, scale, label, group, kind, unit in MY_BNM:
        keep(sid, _bnm_line(files[f], col, line, scale), dict(label=label, group=group, kind=kind, unit=unit,
                                                              source=f"Bank Negara Malaysia open data (data.bnm.gov.my, {f})"))
    keep("MY_OPR", fetch_opr(), dict(label="Malaysia OPR", group="Rates · Malaysia", kind="yield", unit="%",
                                     source="Bank Negara Malaysia API (opr)"))

    # China & Japan (OECD, Bank of Japan, e-Stat)
    import cnjp
    import rba
    got = cnjp.build(status)
    got.update(rba.build(status))
    try:   # ABS Data API (WP74): isolated, a failure keeps the previous Australian series
        import abs_au
        got.update(abs_au.build(status))
    except Exception as e:
        print(f"ABS failed: {type(e).__name__}")
    expected = set(got) | {k for k in old if k.startswith(("CN_", "JP_", "CLI_", "KR_", "IN_", "ID_", "AU_"))}
    for sid in sorted(expected):
        s, meta = got.get(sid, (None, None))
        if meta is None:
            meta = {k: old[sid][k] for k in ("label", "group", "kind", "unit", "source") if k in old.get(sid, {})}
        keep(sid, None if s is None else s.dropna(), meta)

    # derived: growth rates and inflation
    def yoy(s, k=12, sum3=False):   # Design plan 12: by date on a month (or quarter) grid; a 3-month sum needs all three months
        g = quarter_grid(s) if k == 4 else month_grid(s)
        if sum3:
            g = g.rolling(3).sum()
        return (g / g.shift(k) - 1) * 100

    der = {}
    if "SG_CPI" in series:
        der["SG_CPI_YOY"] = (yoy(series["SG_CPI"]), "Singapore headline CPI YoY", "SingStat (M213751), YoY calculated")
    if "SG_GDP" in series:
        der["SG_GDP_YOY"] = (yoy(series["SG_GDP"], 4), "Singapore real GDP YoY", "SingStat (M015662), YoY calculated")
    for k, lab in (("SG_NODX", "NODX total"), ("SG_NODX_CN", "NODX to China"), ("SG_NODX_US", "NODX to US")):
        if k in series:
            der[k + "_YOY"] = (yoy(series[k], sum3=True), f"{lab}, YoY (3-month sum)",
                               "Enterprise Singapore via SingStat (M451301), YoY calculated")
    if "MY_CPI" in series:
        der["MY_CPI_YOY"] = (yoy(series["MY_CPI"]), "Malaysia headline CPI YoY", "DOSM via OpenDOSM (cpi_headline), YoY calculated")
    if "MY_CORE_CPI" in series:
        der["MY_CORE_YOY"] = (yoy(series["MY_CORE_CPI"]), "Malaysia core CPI YoY", "DOSM via OpenDOSM (cpi_core), YoY calculated")
    if "MY_EXPORTS" in series:
        der["MY_EXPORTS_YOY"] = (yoy(series["MY_EXPORTS"], sum3=True), "Malaysia exports, YoY (3-month sum)",
                                 "DOSM via OpenDOSM (trade_sitc_1d), YoY calculated")
    if "MY_IMPORTS" in series:
        der["MY_IMPORTS_YOY"] = (yoy(series["MY_IMPORTS"], sum3=True), "Malaysia imports, YoY (3-month sum)",
                                 "DOSM via OpenDOSM (trade_headline), YoY calculated")
    for k, lab in (("MY_M2", "Malaysia M2 growth YoY"), ("MY_M3", "Malaysia M3 growth YoY")):
        if k in series:
            der[k + "_YOY"] = (yoy(series[k]), lab, "Bank Negara Malaysia open data (data.bnm.gov.my, monetary_aggregates_monthly), YoY calculated")
    for sid, (s, label, src) in der.items():
        s = s.dropna()
        if len(s):
            grp = "Macro · Singapore" if sid.startswith("SG") else "Macro · Malaysia"
            out[sid] = dict(label=label, group=grp, kind="level", unit="%", source=src, **pack(s))
    if "MY_TRADE_BAL" in series:   # RM -> RM bn, 3-month average to steady the monthly swings
        b = (series["MY_TRADE_BAL"] / 1e9).dropna()
        out["MY_TRADE_BAL"] = {**out["MY_TRADE_BAL"], "unit": "RM bn", **pack(b)}
        out["MY_TRADE_BAL_3M"] = dict(label="Malaysia trade balance (3-month avg)", group="Macro · Malaysia", kind="level",
                                      unit="RM bn", source="DOSM via OpenDOSM (trade_headline), 3-month average",
                                      **pack(avg3(month_grid(b)).dropna()))
    write("asia.json", out)
    return series
