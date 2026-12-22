"""
Signal engine (WP22): fixed rules on the dashboard's own data, each tested on history, turned into
"ideas to investigate". Research prompts, not recommendations.

How a signal is tested
  - Monthly data (month-end). Macro inputs are moved forward by their publication delay before the rule is checked,
    so the test only uses what was known at the time (OECD leading indices 2 months, DOSM 3, other macro 1, prices 0).
  - Event = the rule switching on, at least `gap` months after the previous event.
  - For each horizon (1, 3, 6, 12 months): the target's move after each event against its move in all months over the
    same period (the baseline): median, quartiles, share of rises (hit rate), edge = median after events − baseline.
  - Tier (at the best horizon): "Tested edge" = 12+ events, hit rate at least 12 points away from the baseline's in the
    signal's direction, the edge has the same sign in both halves of the history, and random timing does as well at most
    5% of the time (`luck`; a rule that fails only this is "Thin evidence"). "Thin evidence" = 6 to 11 events
    and at least 20 points. "Not enough history" = fewer than 6 events. Otherwise "Context only".
Ideas = signals that are on now and still inside their best horizon, grouped by target and direction.
Divergences = pairs that normally move together, now apart by more than 2 standard deviations (weekly data).
Writes docs/data/signals.json; appends each new firing to archive/signals_log.csv (the live track record).
Isolated: a failure keeps the previous file.
"""
from __future__ import annotations

import json
import zlib
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from fetch import ARCHIVE_DIR, EPOCH, OUT, load_existing, unpack, write
from health import allowed_for, classify   # one rule for "this series has stopped", shared with Data health
from leads import GC_TURN   # Design plan 9: the global cycle composite's turn rule, printed in the two rules below

FILES = ["yahoo.json", "fred.json", "derived.json", "asia.json", "cbwatch.json", "korea.json", "taiwan.json", "gpu.json", "ramp.json", "leads.json", "structured.json"]
HORIZONS = (1, 3, 6, 12)
TIER_W = {"Tested edge": 3, "Thin evidence": 1, "Context only": 0, "Not enough history": 0}
LUCK_N, LUCK_MAX = 1000, 0.05   # chance test: random placements per rule, and the most often chance may do as well for "Tested edge"
DOWN = {"Tested edge": "Thin evidence", "Thin evidence": "Context only"}
NAMES = {"TWSE": "Taiwan Weighted", "KOSPI": "KOSPI", "JCI": "Jakarta Composite", "NIFTY": "Nifty 50", "COPPER": "Copper", "IN_10Y": "India 10Y yield",
         "AAXJ": "Asia ex-Japan (AAXJ)", "LH_SPX": "S&P 500", "SPX": "S&P 500", "UST10Y": "US 10Y yield", "GOLD": "Gold", "KLCI": "FBM KLCI",
         "R_AAXJ_ACWI": "Asia ex-Japan vs world", "R_EEM_SPX": "Emerging markets vs S&P 500", "R_SOX_SPX": "Chip stocks vs S&P 500",
         "R_KLCI_AAXJ": "KLCI (USD) vs Asia ex-Japan", "NVDA": "Nvidia", "KR_CPI_YOY": "Korea CPI", "TLT": "Long Treasuries (TLT)",
         "USDMYR": "USD/MYR", "AUDUSD": "Australian dollar (AUD/USD)", "EURUSD": "Euro (EUR/USD)",
         "DAX": "DAX", "CAC": "CAC 40", "FTSEMIB": "FTSE MIB", "IBEX": "IBEX 35", "UKX": "FTSE 100",
         "EEM": "Emerging-market equities", "WAGE_ATL": "US wage growth (Atlanta Fed)", "AS51": "ASX 200", "AU_2Y": "Australia 2Y yield"}
REGION = {"TWSE": ["Taiwan", "US"], "KOSPI": ["Korea", "US"], "JCI": [], "NIFTY": ["India"], "IN_10Y": ["India"], "COPPER": ["China"], "AAXJ": ["China", "US"],
          "LH_SPX": ["US"], "SPX": ["US"], "UST10Y": ["US"], "GOLD": ["US"], "KLCI": ["Malaysia"], "R_KLCI_AAXJ": ["Malaysia"], "R_AAXJ_ACWI": ["China", "US"],
          "R_EEM_SPX": ["US", "China"], "R_SOX_SPX": ["Korea", "Taiwan", "US"], "NVDA": ["US"], "TLT": ["US"],
          "USDMYR": ["Malaysia", "US"], "AUDUSD": ["Australia"], "EURUSD": ["Euro area"],
          "DAX": ["Euro area"], "CAC": ["Euro area"], "FTSEMIB": ["Euro area"], "IBEX": ["Euro area"], "UKX": ["UK"],
          "EEM": ["China", "Korea", "Taiwan", "India"], "WAGE_ATL": ["US"], "AS51": ["Australia"], "AU_2Y": ["Australia"]}
# WP61 publication delays: JOLTS, OECD money and leading-index breadth, Malaysian monthly data about 2 months; US monthly macro about 1;
# BIS China credit about a year; regional Fed surveys, canary ratios and online payments none
LAG2 = ("TIC_", "QUITS", "JOLTS", "LD_CLI_DIFF", "LD_GC", "LD_RNM6", "LD_RBM6", "MY_CARS", "MY_ARR", "MY_ELEC", "MY_EXP_EE", "MY_EXP_VOL",
        "AU_TRIM_YOY", "AU_LOANS", "AU_HOUSE_PX", "AU_WPI_YOY")   # Australian quarterly data: published about 4 to 8 weeks after the quarter
LAG1 = ("EBP", "FINRA_", "CARTS", "UMS_", "UMC_", "UME_", "CNP_", "CNR_", "PERMIT1", "HSN1F", "MSACSR", "TEMPHELPS", "AWOTMAN", "FT_EMP", "RES_JOBS", "LD_BASKET", "ZORI_US", "GSCPI", "WAGE_ATL", "LD_ASIA_PULSE",
        "IMPORT_PX", "PPI_FD", "CPI_SHELTER", "CPI_GOODS", "STICKY_CPI", "AU_UNEMP", "AU_HSI", "AU_CPI_M",
        "PPI_FG", "PPI_INT", "CPI_SVC",   # Design plan 15 (PPI_FD covers PPI_FD_CORE, PPI_FG covers PPI_FG_CORE)
        "JP_MEM")   # Design plan 8: the Bank of Japan's memory-chip price indices, published the month after


def lag_of(sid: str) -> int:
    if sid.startswith(("LD_CN_", "CN_CREDIT")):
        return 12
    if sid.startswith(LAG2):
        return 2
    if sid.startswith(LAG1):
        return 1
    if sid.startswith(("CLI_", "BCI_")):
        return 2
    if sid.startswith("MY_LEAD"):
        return 3
    if sid == "KR_LI_XSP":
        return 2
    if sid == "KR_CHIP_EXP":
        return 10   # UN Comtrade publishes Korea's trade about 10 months late
    if sid in ("PALM", "STLFSI", "NFCI"):
        return 1 if sid == "PALM" else 0
    if sid.startswith(("KR_", "TW_", "IN_", "ID_", "CN_", "LEI_", "REG_")) and not sid.endswith(("_10Y", "_3M")):
        return 1
    return 0


def load_all() -> dict[str, pd.Series]:
    S = {}
    for f in FILES:
        for k, v in load_existing(f).items():
            if isinstance(v, dict) and v.get("d") and not k.startswith("_"):
                S[k] = unpack(v).dropna()
    sent = load_existing("sentiment.json").get("series", {})
    for k, v in sent.items():
        if isinstance(v, dict) and v.get("d"):
            S[k] = unpack(v).dropna()
    return S


def monthly(s: pd.Series, sid: str = "", now: pd.Timestamp | None = None) -> pd.Series:
    """Month-end values, dated when they became known (publication delay applied, never past the current month)."""
    m = s.resample("ME").last().dropna()
    lag = lag_of(sid)
    if lag:
        now_me = (now or pd.Timestamp.today()).to_period("M").to_timestamp("M")
        idx = [min(t + pd.offsets.MonthEnd(lag), now_me) for t in m.index]
        m = pd.Series(m.values, index=pd.DatetimeIndex(idx))
        m = m[~m.index.duplicated(keep="last")]
    full = pd.date_range(m.index.min(), m.index.max(), freq="ME")
    return m.reindex(full).ffill(limit=3)


def stopped(sid: str, s: pd.Series, now: pd.Timestamp) -> str | None:
    """The date of the last reading when a series is older than Data health allows (Design plan 8), else None. A rule that
    reads a stopped series is not evaluated on its frozen last figure: it shows "no recent data" until the series resumes."""
    if not len(s):
        return None
    days = ((s.index - EPOCH) // pd.Timedelta(days=1)).astype(int).tolist()
    return str(s.index[-1].date()) if (now.normalize() - s.index[-1]).days > allowed_for(sid, classify(days)[1]) else None


def chg(m, k):
    return m - m.shift(k)


def yoy(m):
    return (m / m.shift(12) - 1) * 100


def pct_rank(m, years=10):
    return m.rolling(years * 12, min_periods=60).apply(lambda w: (w <= w[-1]).mean() * 100, raw=True)


# ---------------------------------------------------------------- the rules
# (id, family, name, rule text, inputs, condition(M) -> bool series, target, direction (+1 rise / -1 fall), kind, gap)
def rules():
    R = []

    def add(sid, fam, name, text, inputs, cond, target, d, kind="ret", gap=6):
        R.append(dict(id=sid, family=fam, name=name, rule=text, inputs=inputs, cond=cond, target=target, dir=d, kind=kind, gap=gap))

    for area, lab, tgts in [("KOR", "Korea", [("TWSE", 5), ("KOSPI", 4)]), ("IDN", "Indonesia", [("JCI", 4)]), ("IND", "India", [("NIFTY", 5)]), ("CHN", "China", [("COPPER", 7)]),
                           # Europe by country (WP36): each leading index against its own equity index (all contain share prices: graded down)
                           ("DEU", "Germany", [("DAX", 4)]), ("FRA", "France", [("CAC", 4)]), ("ITA", "Italy", [("FTSEMIB", 4)]), ("ESP", "Spain", [("IBEX", 4)]),
                           ("GBR", "UK", [("UKX", 4)])]:
        cid = f"CLI_{area}"
        for tgt, _ in tgts:
            add(f"cli_{area.lower()}_up_{tgt.lower()}", "Tested leads", f"{lab} leading index turns up → {NAMES[tgt]}", f"OECD {lab} leading index higher than 6 months earlier",
                [cid], lambda M, c=cid: chg(M[c], 6) > 0, tgt, 1)
            add(f"cli_{area.lower()}_dn_{tgt.lower()}", "Tested leads", f"{lab} leading index turns down → {NAMES[tgt]}", f"OECD {lab} leading index lower than 6 months earlier",
                [cid], lambda M, c=cid: chg(M[c], 6) < 0, tgt, -1)
    add("tw_m1b_dn", "Tested leads", "Taiwan M1B − M2 gap turns down → Taiwan Weighted", "Taiwan M1B minus M2 growth lower than 6 months earlier",
        ["TW_M1B_M2"], lambda M: chg(M["TW_M1B_M2"], 6) < 0, "TWSE", -1)
    add("tw_m1b_up", "Tested leads", "Taiwan M1B − M2 gap turns up → Taiwan Weighted", "Taiwan M1B minus M2 growth higher than 6 months earlier",
        ["TW_M1B_M2"], lambda M: chg(M["TW_M1B_M2"], 6) > 0, "TWSE", 1)
    add("oil_hot_in10y", "Tested leads", "Oil surge → India 10Y yield up", "Brent more than 40% higher than a year earlier",
        ["BRENT"], lambda M: yoy(M["BRENT"]) > 40, "IN_10Y", 1, "chg")
    add("oil_cold_in10y", "Tested leads", "Oil slump → India 10Y yield down", "Brent more than 30% lower than a year earlier",
        ["BRENT"], lambda M: yoy(M["BRENT"]) < -30, "IN_10Y", -1, "chg")
    # Italy's spread over Bunds: the euro area's stress gauge (WP36)
    spr = lambda M: M["IT_10Y"] - M["DE_10Y"]
    add("it_spread_wide_mib", "Stress", "Italy spread widens → FTSE MIB", "Italy − Germany 10Y spread more than 0.5 points wider than 6 months earlier",
        ["IT_10Y", "DE_10Y"], lambda M: chg(spr(M), 6) > 0.5, "FTSEMIB", -1)
    add("it_spread_tight_mib", "Stress", "Italy spread narrows → FTSE MIB", "Italy − Germany 10Y spread more than 0.5 points narrower than 6 months earlier",
        ["IT_10Y", "DE_10Y"], lambda M: chg(spr(M), 6) < -0.5, "FTSEMIB", 1)
    add("it_spread_wide_eur", "Stress", "Italy spread widens → euro", "Italy − Germany 10Y spread more than 0.5 points wider than 6 months earlier",
        ["IT_10Y", "DE_10Y"], lambda M: chg(spr(M), 6) > 0.5, "EURUSD", -1)
    add("usd_strong_asia", "Tested leads", "Strong dollar → Asia ex-Japan", "US dollar index more than 8% higher than a year earlier",
        ["DXY"], lambda M: yoy(M["DXY"]) > 8, "AAXJ", -1)
    add("usd_weak_asia", "Tested leads", "Weak dollar → Asia ex-Japan", "US dollar index more than 8% lower than a year earlier",
        ["DXY"], lambda M: yoy(M["DXY"]) < -8, "AAXJ", 1)
    add("us_lei_neg", "Tested leads", "US leading index turns negative → S&P 500", "Dashboard US leading index: 6-month growth below zero",
        ["LEI_6M"], lambda M: M["LEI_6M"] < 0, "LH_SPX", -1)
    add("us_lei_pos", "Tested leads", "US leading index turns positive → S&P 500", "Dashboard US leading index: 6-month growth above zero",
        ["LEI_6M"], lambda M: M["LEI_6M"] > 0, "LH_SPX", 1)
    add("cu_au_up", "Tested leads", "Copper ÷ gold rising → US 10Y yield up", "Copper-to-gold ratio higher than 6 months earlier",
        ["COPPER", "GOLD"], lambda M: chg(M["COPPER"] / M["GOLD"], 6) > 0, "UST10Y", 1, "chg")
    add("cu_au_dn", "Tested leads", "Copper ÷ gold falling → US 10Y yield down", "Copper-to-gold ratio lower than 6 months earlier",
        ["COPPER", "GOLD"], lambda M: chg(M["COPPER"] / M["GOLD"], 6) < 0, "UST10Y", -1, "chg")
    add("liq_up", "Tested leads", "Fed net liquidity growing → S&P 500", "Fed balance sheet minus TGA and reverse repo higher than a year earlier",
        ["NET_LIQ"], lambda M: yoy(M["NET_LIQ"]) > 0, "SPX", 1)
    # regime
    for q, nm, tgt, d in [(1, "Goldilocks", "LH_SPX", 1), (2, "Overheat", "COPPER", 1), (3, "Stagflation", "GOLD", 1), (4, "Slowdown", "LH_SPX", -1)]:
        add(f"regime_{q}", "Regime", f"Regime switches to {nm} → {NAMES[tgt]}", f"Dashboard growth/inflation regime becomes {nm}",
            ["REG_QUAD"], lambda M, q=q: M["REG_QUAD"] == q, tgt, d, gap=3)
    # extremes
    add("cape_hi", "Extremes", "Shiller CAPE above its 90th percentile → S&P 500", "Shiller CAPE in the top 10% of the last 30 years",
        ["SH_CAPE"], lambda M: pct_rank(M["SH_CAPE"], 30) > 90, "LH_SPX", -1, gap=12)
    add("baa_wide", "Extremes", "Credit spreads very wide → S&P 500", "Baa − 10Y spread in the top 20% of the last 10 years",
        ["BAA_10Y"], lambda M: pct_rank(M["BAA_10Y"]) > 80, "LH_SPX", 1)
    add("baa_tight", "Extremes", "Credit spreads very tight → S&P 500", "Baa − 10Y spread in the bottom 10% of the last 10 years",
        ["BAA_10Y"], lambda M: pct_rank(M["BAA_10Y"]) < 10, "LH_SPX", -1)
    add("vix_high", "Extremes", "VIX above 30 → S&P 500", "VIX closes a month above 30", ["VIX"], lambda M: M["VIX"] > 30, "SPX", 1)
    # margin debt at a record (owner's request, 23 Nov 2026): FINRA debit balances as a share of M2, a new high against all
    # months since 1997; counted from 2000 so the first years are not "records" by default
    def margin_record(M):
        r = M["FINRA_DEBIT"] / 1000 / M["M2"] * 100
        return (r >= r.cummax()) & (r.index >= pd.Timestamp("2000-01-01"))
    add("margin_record", "Extremes", "Margin debt at a record → S&P 500", "FINRA margin debt as a share of M2 at its highest since 1997",
        ["FINRA_DEBIT", "M2"], margin_record, "LH_SPX", -1)
    add("margin_surge", "Extremes", "Margin debt surging → S&P 500", "FINRA margin debt more than 30% higher than a year earlier",
        ["FINRA_DEBIT"], lambda M: yoy(M["FINRA_DEBIT"]) > 30, "LH_SPX", -1)
    add("vix_low", "Extremes", "VIX below 13 → S&P 500", "VIX closes a month below 13", ["VIX"], lambda M: M["VIX"] < 13, "SPX", -1)
    add("vix_inverted", "Extremes", "VIX curve inverted → S&P 500", "VIX 3-month below spot VIX at month-end (VIX3M ÷ VIX under 1)",
        ["VIX", "VIX3M"], lambda M: M["VIX3M"] / M["VIX"] < 1, "SPX", 1)
    add("rec_prob", "Extremes", "Recession probability above 30% → S&P 500", "NY Fed yield-curve recession probability above 30%",
        ["REC_PROB_NYF"], lambda M: M["REC_PROB_NYF"] > 30, "LH_SPX", -1, gap=12)
    add("fg_fear", "Extremes", "Extreme fear (CNN index below 25) → S&P 500", "CNN Fear & Greed index below 25", ["FG"], lambda M: M["FG"] < 25, "SPX", 1, gap=3)
    add("fg_greed", "Extremes", "Extreme greed (CNN index above 75) → S&P 500", "CNN Fear & Greed index above 75", ["FG"], lambda M: M["FG"] > 75, "SPX", -1, gap=3)
    # trend and leadership
    for rid, nm in [("R_AAXJ_ACWI", "Asia ex-Japan vs world"), ("R_EEM_SPX", "Emerging markets vs S&P 500"), ("R_SOX_SPX", "Chip stocks vs S&P 500"), ("R_KLCI_AAXJ", "KLCI (USD) vs Asia ex-Japan")]:
        add(f"{rid.lower()}_up", "Trend", f"{nm}: ratio moves above its 10-month average", f"{nm} ratio closes a month above its 10-month average",
            [rid], lambda M, r=rid: M[r] > M[r].rolling(10).mean(), rid, 1)
        add(f"{rid.lower()}_dn", "Trend", f"{nm}: ratio moves below its 10-month average", f"{nm} ratio closes a month below its 10-month average",
            [rid], lambda M, r=rid: M[r] < M[r].rolling(10).mean(), rid, -1)
    add("spx_below_10m", "Trend", "S&P 500 below its 10-month average", "S&P 500 closes a month below its 10-month average",
        ["SPX"], lambda M: M["SPX"] < M["SPX"].rolling(10).mean(), "SPX", -1)
    add("klci_above_10m", "Trend", "KLCI above its 10-month average", "KLCI closes a month above its 10-month average",
        ["KLCI"], lambda M: M["KLCI"] > M["KLCI"].rolling(10).mean(), "KLCI", 1)
    # central bank pricing: the market's 2-year or forward rate against the policy rate
    add("fed_cuts_priced", "Policy", "Market prices Fed cuts → S&P 500", "US 2Y yield more than 0.5pt below the effective Fed funds rate",
        ["UST2Y", "EFFR"], lambda M: (M["UST2Y"] - M["EFFR"]) < -0.5, "SPX", -1)
    add("fed_cuts_gold", "Policy", "Market prices Fed cuts → gold", "US 2Y yield more than 0.5pt below the effective Fed funds rate",
        ["UST2Y", "EFFR"], lambda M: (M["UST2Y"] - M["EFFR"]) < -0.5, "GOLD", 1)
    add("fed_hikes_priced", "Policy", "Market prices Fed hikes → S&P 500", "US 2Y yield more than 0.5pt above the effective Fed funds rate",
        ["UST2Y", "EFFR"], lambda M: (M["UST2Y"] - M["EFFR"]) > 0.5, "SPX", -1)
    add("rba_hikes_priced", "Policy", "Bank bills price RBA hikes → Australian dollar", "3M bank bill more than 0.25pt above the RBA cash rate",
        ["AU_BB_3M", "AU_CASH"], lambda M: (M["AU_BB_3M"] - M["AU_CASH"]) > 0.25, "AUDUSD", 1)
    add("rba_cuts_priced", "Policy", "Bank bills price RBA cuts → Australian dollar", "3M bank bill more than 0.10pt below the RBA cash rate",
        ["AU_BB_3M", "AU_CASH"], lambda M: (M["AU_BB_3M"] - M["AU_CASH"]) < -0.10, "AUDUSD", -1)
    add("ecb_hikes_priced", "Policy", "Forwards price ECB hikes → euro", "1-year-ahead euro short rate more than 0.25pt above the ECB deposit rate",
        ["EA_FWD_1Y", "EA_DFR"], lambda M: (M["EA_FWD_1Y"] - M["EA_DFR"]) > 0.25, "EURUSD", 1)
    add("ecb_cuts_priced", "Policy", "Forwards price ECB cuts → euro", "1-year-ahead euro short rate more than 0.25pt below the ECB deposit rate",
        ["EA_FWD_1Y", "EA_DFR"], lambda M: (M["EA_FWD_1Y"] - M["EA_DFR"]) < -0.25, "EURUSD", -1)
    # stress
    add("stress_high", "Stress", "Stress composite above 80th percentile → S&P 500", "Dashboard stress composite above 80 (elevated or acute)",
        ["STRESS_COMPOSITE"], lambda M: M["STRESS_COMPOSITE"] > 80, "SPX", -1)
    add("stress_easing", "Stress", "Stress composite falls 20 points in 3 months → S&P 500", "Dashboard stress composite at least 20 points lower than 3 months earlier",
        ["STRESS_COMPOSITE"], lambda M: chg(M["STRESS_COMPOSITE"], 3) <= -20, "SPX", 1)
    add("nfci_tight", "Stress", "Financial conditions tighter than average → S&P 500", "Chicago Fed NFCI above zero",
        ["NFCI"], lambda M: M["NFCI"] > 0, "LH_SPX", -1, gap=12)
    add("stlfsi_high", "Stress", "St. Louis Fed stress index above 1 → S&P 500", "St. Louis Fed financial stress index above 1",
        ["STLFSI"], lambda M: M["STLFSI"] > 1, "LH_SPX", 1)
    # Malaysia
    add("myr_uptrend_klci", "Malaysia", "Ringgit in an uptrend → KLCI", "USD/MYR closes a month below its 10-month average (ringgit strengthening)",
        ["USDMYR"], lambda M: M["USDMYR"] < M["USDMYR"].rolling(10).mean(), "KLCI", 1)
    add("usd_weak_myr", "Malaysia", "Weak dollar → ringgit", "US dollar index more than 5% lower than a year earlier",
        ["DXY"], lambda M: yoy(M["DXY"]) < -5, "USDMYR", -1)
    add("oil_up_myr", "Malaysia", "Oil up sharply → ringgit", "Brent more than 30% higher than a year earlier",
        ["BRENT"], lambda M: yoy(M["BRENT"]) > 30, "USDMYR", -1)
    add("opr_cut_klci", "Malaysia", "BNM cuts the OPR → KLCI", "OPR lower than 3 months earlier",
        ["MY_OPR"], lambda M: chg(M["MY_OPR"], 3) < 0, "KLCI", 1, gap=12)
    add("opr_hike_klci", "Malaysia", "BNM raises the OPR → KLCI", "OPR higher than 3 months earlier",
        ["MY_OPR"], lambda M: chg(M["MY_OPR"], 3) > 0, "KLCI", -1, gap=12)
    add("us_my_gap_narrow", "Malaysia", "US−Malaysia rate gap narrowing → ringgit", "US 2Y yield minus the OPR at least 0.5pt lower than 6 months earlier",
        ["UST2Y", "MY_OPR"], lambda M: chg(M["UST2Y"] - M["MY_OPR"], 6) <= -0.5, "USDMYR", -1)
    add("cn_cli_up_klci", "Malaysia", "China leading index turns up → KLCI", "OECD China leading index higher than 6 months earlier",
        ["CLI_CHN"], lambda M: chg(M["CLI_CHN"], 6) > 0, "KLCI", 1)
    add("my_lead_klci", "Malaysia", "Malaysia leading diffusion above 50 → KLCI", "DOSM leading index diffusion above 50%",
        ["MY_LEAD_DIFF"], lambda M: M["MY_LEAD_DIFF"] > 50, "KLCI", 1)
    add("palm_up_klci", "Malaysia", "Palm oil up sharply → KLCI", "Palm oil (IMF) more than 20% higher than a year earlier",
        ["PALM"], lambda M: yoy(M["PALM"]) > 20, "KLCI", 1)
    # clean leads: no share prices inside (the OECD leading indices and the dashboard's US leading index contain them)
    for tgt, k in (("TWSE", "Taiwan Weighted"), ("KOSPI", "KOSPI")):
        add(f"bci_us_up_{tgt.lower()}", "Clean leads", f"US business confidence turning up → {k}", "OECD US business confidence (ISM-based) higher than 6 months earlier",
            ["BCI_USA"], lambda M: chg(M["BCI_USA"], 6) > 0, tgt, 1)
        add(f"bci_us_dn_{tgt.lower()}", "Clean leads", f"US business confidence turning down → {k}", "OECD US business confidence (ISM-based) lower than 6 months earlier",
            ["BCI_USA"], lambda M: chg(M["BCI_USA"], 6) < 0, tgt, -1)
        add(f"kr_bci_up_{tgt.lower()}", "Clean leads", f"Korea business confidence turning up → {k}", "OECD Korea business confidence higher than 6 months earlier",
            ["KR_BCI"], lambda M: chg(M["KR_BCI"], 6) > 0, tgt, 1)
    for tgt, k in (("TWSE", "Taiwan Weighted"), ("KOSPI", "KOSPI")):
        add(f"kr_lixsp_up_{tgt.lower()}", "Clean leads", f"Korea leading index ex share prices turns up → {k}", "Korea leading index without its share-price component higher than 6 months earlier",
            ["KR_LI_XSP"], lambda M: chg(M["KR_LI_XSP"], 6) > 0, tgt, 1)
        add(f"kr_lixsp_dn_{tgt.lower()}", "Clean leads", f"Korea leading index ex share prices turns down → {k}", "Korea leading index without its share-price component lower than 6 months earlier",
            ["KR_LI_XSP"], lambda M: chg(M["KR_LI_XSP"], 6) < 0, tgt, -1)
    add("kr_exp_accel_kospi", "Clean leads", "Korea exports accelerating → KOSPI", "Korea export growth higher than 3 months earlier",
        ["KR_EXP_YOY"], lambda M: chg(M["KR_EXP_YOY"], 3) > 0, "KOSPI", 1)
    add("kr_chip_up_kospi", "Clean leads", "Korea chip exports growing → KOSPI", "Korea chip exports (UN Comtrade) higher than a year earlier, as published (about 10 months late)",
        ["KR_CHIP_EXP"], lambda M: yoy(M["KR_CHIP_EXP"]) > 0, "KOSPI", 1)
    add("tw_orders_accel_twse", "Clean leads", "Taiwan export orders accelerating → Taiwan Weighted", "Taiwan export-order growth higher than 3 months earlier",
        ["TW_ORDERS_YOY"], lambda M: chg(M["TW_ORDERS_YOY"], 3) > 0, "TWSE", 1)
    # ---- WP61 (13 Nov 2026): rules on the leading indicators of WP51 to WP60 (same tests and tiers; most are expected to grade
    # "context only" or "thin evidence", and the page says so)
    g6 = lambda m: (m / m.shift(6) - 1) * 100
    add("temps_falling", "US cycle", "Temporary help jobs falling → S&P 500", "Temporary help jobs lower than a year earlier",
        ["TEMPHELPS"], lambda M: yoy(M["TEMPHELPS"]) < 0, "LH_SPX", -1, gap=12)
    add("permits_down", "US cycle", "Single-family permits down 10% over six months → S&P 500", "Single-family building permits at least 10% lower than 6 months earlier",
        ["PERMIT1"], lambda M: g6(M["PERMIT1"]) < -10, "LH_SPX", -1, gap=12)
    add("permits_up", "US cycle", "Single-family permits up 10% over six months → S&P 500", "Single-family building permits at least 10% higher than 6 months earlier",
        ["PERMIT1"], lambda M: g6(M["PERMIT1"]) > 10, "LH_SPX", 1, gap=12)
    add("oi_negative", "US cycle", "Orders below inventories → S&P 500", "Philadelphia Fed new orders minus inventories below zero (3-month average)",
        ["LD_OI_PHI"], lambda M: M["LD_OI_PHI"].rolling(3).mean() < 0, "LH_SPX", -1)
    add("oi_positive_cu", "US cycle", "Orders above inventories → copper", "Philadelphia Fed new orders minus inventories above 10 (3-month average)",
        ["LD_OI_PHI"], lambda M: M["LD_OI_PHI"].rolling(3).mean() > 10, "COPPER", 1)
    add("cycle_warn", "US cycle", "Leading basket negative, Cyclical turning down → S&P 500", "US cycle: Leading basket below 0 and Cyclical basket lower than 3 months earlier",
        ["LD_BASKET_LEAD", "LD_BASKET_CYC"], lambda M: (M["LD_BASKET_LEAD"] < 0) & (chg(M["LD_BASKET_CYC"], 3) < 0), "LH_SPX", -1)
    add("cycle_ok", "US cycle", "Leading basket positive and rising → S&P 500", "US cycle: Leading basket above 0 and higher than 3 months earlier",
        ["LD_BASKET_LEAD"], lambda M: (M["LD_BASKET_LEAD"] > 0) & (chg(M["LD_BASKET_LEAD"], 3) > 0), "LH_SPX", 1)
    add("diff_turn_up", "Global breadth", "Leading-index breadth recovers from below 30% → EM equities", "Share of 17 leading indices rising was below 30% within 3 months and is 10 points higher than 2 months earlier",
        ["LD_CLI_DIFF"], lambda M: (M["LD_CLI_DIFF"].rolling(3).min() < 30) & (chg(M["LD_CLI_DIFF"], 2) >= 10), "EEM", 1)
    add("diff_turn_up_cu", "Global breadth", "Leading-index breadth recovers from below 30% → copper", "Share of 17 leading indices rising was below 30% within 3 months and is 10 points higher than 2 months earlier",
        ["LD_CLI_DIFF"], lambda M: (M["LD_CLI_DIFF"].rolling(3).min() < 30) & (chg(M["LD_CLI_DIFF"], 2) >= 10), "COPPER", 1)
    add("diff_roll_over", "Global breadth", "Leading-index breadth falls from above 70% → EM equities", "Share of 17 leading indices rising was above 70% within 3 months and is 10 points lower than 2 months earlier",
        ["LD_CLI_DIFF"], lambda M: (M["LD_CLI_DIFF"].rolling(3).max() > 70) & (chg(M["LD_CLI_DIFF"], 2) <= -10), "EEM", -1)
    # Design plan 9: the global cycle composite's called turns (LD_GC_STATE: +1 from the month a trough is called, −1 from a peak)
    add("gc_trough", "Global breadth", "Global cycle composite: trough called → S&P 500",
        f"The global cycle composite (six public parts) has risen {GC_TURN} from its low: a trough is called",
        ["LD_GC_STATE"], lambda M: M["LD_GC_STATE"] > 0, "LH_SPX", 1)
    add("gc_peak", "Global breadth", "Global cycle composite: peak called → S&P 500",
        f"The global cycle composite (six public parts) has fallen {GC_TURN} from its high: a peak is called",
        ["LD_GC_STATE"], lambda M: M["LD_GC_STATE"] < 0, "LH_SPX", -1)
    add("rnm_up", "Global breadth", "Global real narrow money accelerating → EM equities", "Global real narrow money growth (ex-China) higher than 6 months earlier",
        ["LD_RNM6"], lambda M: chg(M["LD_RNM6"], 6) > 0, "EEM", 1)
    add("rnm_dn", "Global breadth", "Global real narrow money slowing → EM equities", "Global real narrow money growth (ex-China) lower than 6 months earlier",
        ["LD_RNM6"], lambda M: chg(M["LD_RNM6"], 6) < 0, "EEM", -1)
    add("pp_hot_10y", "Inflation leads", "Factory prices paid jump → US 10Y yield up", "Philadelphia Fed prices paid at least 15 points higher than 3 months earlier",
        ["PHILLY_PP"], lambda M: chg(M["PHILLY_PP"], 3) >= 15, "UST10Y", 1, "chg")
    add("pp_cold_10y", "Inflation leads", "Factory prices paid slump → US 10Y yield down", "Philadelphia Fed prices paid at least 15 points lower than 3 months earlier",
        ["PHILLY_PP"], lambda M: chg(M["PHILLY_PP"], 3) <= -15, "UST10Y", -1, "chg")
    add("rents_cool_10y", "Inflation leads", "Asking rents cooling → US 10Y yield down", "Zillow asking-rent growth at least 1 point lower than 6 months earlier",
        ["ZORI_US"], lambda M: chg(yoy(M["ZORI_US"]), 6) <= -1, "UST10Y", -1, "chg")
    add("quits_fall_wages", "Inflation leads", "Quits rate falling → wage growth slows", "JOLTS quits rate at least 0.2 points lower than 6 months earlier",
        ["QUITS"], lambda M: chg(M["QUITS"], 6) <= -0.2, "WAGE_ATL", -1, "chg")
    add("quits_rise_wages", "Inflation leads", "Quits rate rising → wage growth picks up", "JOLTS quits rate at least 0.2 points higher than 6 months earlier",
        ["QUITS"], lambda M: chg(M["QUITS"], 6) >= 0.2, "WAGE_ATL", 1, "chg")
    for cid, nm in (("CAN_XHB", "Homebuilders ÷ S&P 500"), ("CAN_KBE", "Banks ÷ S&P 500"), ("CAN_KRE", "Regional banks ÷ S&P 500"), ("CAN_XLY_XLP", "Discretionary ÷ staples"),
                    ("CAN_SPHB_SPLV", "High beta ÷ low volatility"), ("CAN_IYT_XLU", "Transports ÷ utilities")):
        add(f"{cid.lower()}_below", "Canaries", f"{nm} below its 10-month average → S&P 500", f"{nm} closes a month below its 10-month average",
            [cid], lambda M, c=cid: M[c] < M[c].rolling(10).mean(), "SPX", -1)
    add("pc_index_high", "Sentiment", "Index put/call above 1.4 → S&P 500", "Puts per call on S&P 500, Nasdaq 100 and Russell 2000 options above 1.4 (dashboard’s own count, from Nov 2026)",
        ["SP_PC_INDEX"], lambda M: M["SP_PC_INDEX"] > 1.4, "SPX", 1, gap=3)
    add("pc_equity_low", "Sentiment", "Single-share put/call below 0.5 → S&P 500", "Puts per call on US single shares below 0.5 (dashboard’s own count, from Nov 2026)",
        ["SP_PC_EQUITY"], lambda M: M["SP_PC_EQUITY"] < 0.5, "SPX", -1, gap=3)
    add("my_ee_accel", "Malaysia", "Malaysian electronics exports accelerating → KLCI", "Machinery and electronics export growth (3-month average) higher than 3 months earlier",
        ["MY_EXP_EE"], lambda M: chg(yoy(M["MY_EXP_EE"].rolling(3).mean()), 3) > 0, "KLCI", 1)
    add("my_cars_up", "Malaysia", "Car registrations growing → KLCI", "New car registrations (3-month average) more than 5% higher than a year earlier",
        ["MY_CARS"], lambda M: yoy(M["MY_CARS"].rolling(3).mean()) > 5, "KLCI", 1)
    def midterm(M):   # October of the mid-term year to June of the pre-election year (1962, 1966, … 2026)
        ix = M["LH_SPX"].index
        k = (ix.year - 1961) % 4
        return pd.Series(((k == 1) & (ix.month >= 10)) | ((k == 2) & (ix.month <= 6)), index=ix)
    add("midterm_window", "Seasonality", "Mid-term to pre-election window → S&P 500", "October of a US mid-term year to June of the pre-election year",
        ["LH_SPX"], midterm, "LH_SPX", 1, gap=12)
    # ---- Australia (WP76): the RBA's drivers. The full-employment line is the RBA's own estimate (config.RBA_SMP).
    from config import RBA_SMP
    nairu = RBA_SMP["nairu"]
    add("au_unemp_above_line", "Policy", "Australian unemployment above the RBA's line and rising → Australian dollar",
        f"Unemployment more than 0.25 points above the RBA's full-employment line ({nairu}%, today's estimate applied to all history) and higher than 3 months earlier",
        ["AU_UNEMP"], lambda M: (M["AU_UNEMP"] > nairu + 0.25) & (chg(M["AU_UNEMP"], 3) > 0), "AUDUSD", -1)
    add("au_loans_slump", "Policy", "Australian home loans down 15% on a year → ASX 200", "New home loans (ABS, quarterly) more than 15% lower than a year earlier",
        ["AU_LOANS"], lambda M: yoy(M["AU_LOANS"]) < -15, "AS51", -1, gap=12)
    add("au_trim_hot", "Policy", "Australian underlying inflation above 3% and rising → Australia 2Y yield up", "Trimmed-mean inflation above 3% and higher than 3 months earlier",
        ["AU_TRIM_YOY"], lambda M: (M["AU_TRIM_YOY"] > 3) & (chg(M["AU_TRIM_YOY"], 3) > 0), "AU_2Y", 1, "chg")
    # AI theme (short histories: shown, graded honestly)
    add("gpu_rent_up", "AI theme", "GPU rents rising → Nvidia", "H100 on-demand rent more than 5% higher than 3 months earlier",
        ["GPU_H100_OD"], lambda M: (M["GPU_H100_OD"] / M["GPU_H100_OD"].shift(3) - 1) * 100 > 5, "NVDA", 1, gap=3)
    return R


# ---------------------------------------------------------------- testing
def fwd(t: pd.Series, h: int, kind: str) -> pd.Series:
    return (t.shift(-h) / t - 1) * 100 if kind == "ret" else (t.shift(-h) - t)


def study(cond: pd.Series, target: pd.Series, kind: str, d: int, gap: int) -> dict:
    cond = cond.reindex(target.index).astype("boolean").fillna(False).astype(bool)
    valid = target.index[target.notna()]
    start = cond.index[cond.notna()].min()
    prev = cond.shift(1, fill_value=False)
    ev, last = [], None
    for t in cond.index[cond & ~prev]:
        if last is None or (t - last).days > gap * 30.4:
            ev.append(t)
            last = t
    off_since = None   # when the latest run ended (the first month off), if the rule is off now: an exit prompt for ideas built on it
    if not cond.iloc[-1] and cond.any():
        after = cond.index[cond.index > cond[cond].index[-1]]
        off_since = after[0] if len(after) else None
    run_start = None
    if cond.iloc[-1]:
        j = len(cond) - 1
        while j > 0 and cond.iloc[j - 1]:
            j -= 1
        run_start = cond.index[j]
    stats, mid = {}, (ev[len(ev) // 2] if ev else None)
    for h in HORIZONS:
        f = fwd(target, h, kind)
        x = f.reindex(ev).dropna()
        base = f[(f.index >= valid.min())].dropna()
        if len(x) == 0 or len(base) < 24:
            continue
        def edge_in(lo, hi):
            xx = x[(x.index >= lo) & (x.index < hi)]
            bb = base[(base.index >= lo) & (base.index < hi)]
            return float(xx.median() - bb.median()) if len(xx) >= 2 and len(bb) >= 12 else None
        stats[h] = dict(n=int(len(x)), med=float(x.median()), p25=float(x.quantile(.25)), p75=float(x.quantile(.75)), hit=float((x > 0).mean() * 100),
                        base_med=float(base.median()), base_hit=float((base > 0).mean() * 100), edge=float(x.median() - base.median()),
                        h1=edge_in(pd.Timestamp.min, mid) if mid is not None else None, h2=edge_in(mid, pd.Timestamp.max) if mid is not None else None)
    # best horizon: biggest hit-rate gap in the signal's direction (3, 6, 12 months)
    best, tier = None, "Not enough history"
    for h in (3, 6, 12):
        s = stats.get(h)
        if s and (best is None or d * (s["hit"] - s["base_hit"]) > d * (stats[best]["hit"] - stats[best]["base_hit"])):
            best = h
    if best:
        s = stats[best]
        gap_pts = d * (s["hit"] - s["base_hit"])
        halves = s["h1"] is not None and s["h2"] is not None and d * s["h1"] > 0 and d * s["h2"] > 0
        if s["n"] < 6:
            tier = "Not enough history"
        elif s["n"] >= 12 and gap_pts >= 12 and d * s["edge"] > 0 and halves:
            tier = "Tested edge"
        elif s["n"] >= 6 and gap_pts >= 20 and d * s["edge"] > 0:
            tier = "Thin evidence"
        else:
            tier = "Context only"
    wf = walk_forward(ev, target, kind, d, valid)
    return dict(events=[str(t.date()) for t in ev], n_events=len(ev), on=bool(cond.iloc[-1]), since=str(run_start.date()) if run_start is not None else None,
                off_since=str(off_since.date()) if off_since is not None else None,
                stats={str(h): v for h, v in stats.items()}, best_h=best, tier=tier, history_from=str(start.date()) if start is not None else None, wf=wf)


def luck(ev, target: pd.Series, kind: str, d: int, best: int | None, start, key: str) -> dict | None:
    """Could the record be chance? (22 Dec 2026: with 126 rules, some earn a tier by luck.) The rule's switch-on dates are moved
    together to a random later point of the same history (wrapping round), so their number and spacing stay and only their timing is
    random, LUCK_N times, and graded by the same tier test, best horizon included. p = the share of placements whose best hit-rate
    gap is at least the rule's own; pass_ = the share that would have earned "Tested edge" (the old test alone), pass_new = with the
    chance test too. Seeded by the rule's id, so a tier does not flicker from one run to the next."""
    t = target[(target.index >= max(start, target.first_valid_index()))]
    L = len(t)
    pos = t.index.get_indexer(pd.DatetimeIndex(ev))
    pos = pos[pos >= 0]
    if best is None or L < 60 or len(pos) < 6:
        return None
    rng = np.random.default_rng(zlib.crc32(key.encode()))
    F = {h: fwd(t, h, kind).to_numpy(dtype=float) for h in (3, 6, 12)}
    base = {h: (float((f[~np.isnan(f)] > 0).mean() * 100), float(np.nanmedian(f))) for h, f in F.items() if (~np.isnan(F[h])).sum() >= 24}

    def grade(p):   # (best gap, passes the old "Tested edge" test) for one placement
        g = None
        for h, (bh, bm) in base.items():
            x = F[h][p]
            ok = ~np.isnan(x)
            if ok.sum() and (g is None or d * ((x[ok] > 0).mean() * 100 - bh) > g[0]):
                g = (d * ((x[ok] > 0).mean() * 100 - bh), h, int(ok.sum()), d * (float(np.median(x[ok])) - bm))
        if g is None:
            return -999.0, False
        gap, h, n, edge = g
        if n < 12 or gap < 12 or edge <= 0:
            return gap, False
        q, f = np.sort(p), F[h]
        mid = q[len(q) // 2]
        for lo, hi in ((0, mid), (mid, L)):
            x, b = f[q[(q >= lo) & (q < hi)]], f[lo:hi]
            x, b = x[~np.isnan(x)], b[~np.isnan(b)]
            if len(x) < 2 or len(b) < 12 or d * (np.median(x) - np.median(b)) <= 0:
                return gap, False
        return gap, True
    own = grade(pos)[0]
    G = [grade((pos + s) % L) for s in rng.integers(1, L, LUCK_N)]
    gaps, ok = np.array([g[0] for g in G]), np.array([g[1] for g in G])
    cut = float(np.quantile(gaps, 1 - LUCK_MAX))
    return dict(p=round(float((gaps >= own - 1e-9).mean()), 3), pass_old=round(float(ok.mean()), 4), pass_new=round(float((ok & (gaps >= cut)).mean()), 4))


def walk_forward(ev, target, kind, d, valid) -> dict | None:
    """Out-of-sample check: pick the best horizon on the first 60% of the history only, then test that horizon on the
    last 40% (events and baseline from that period alone). Passes if the later events still beat the baseline in the
    signal's direction: hit rate at least 5 points better and a median edge of the right sign."""
    if len(valid) < 60:
        return None
    split = valid[int(len(valid) * 0.6)]
    def rec(h, lo, hi):
        f = fwd(target, h, kind)
        x = f.reindex([t for t in ev if lo <= t < hi]).dropna()
        base = f[(f.index >= lo) & (f.index < hi)].dropna()
        if len(base) < 12:
            return None
        return dict(n=int(len(x)), hit=float((x > 0).mean() * 100) if len(x) else None, med=float(x.median()) if len(x) else None,
                    base_hit=float((base > 0).mean() * 100), base_med=float(base.median()))
    first, h_is = None, None
    for h in (3, 6, 12):
        r = rec(h, valid.min(), split)
        if r and r["n"] >= 3 and (first is None or d * (r["hit"] - r["base_hit"]) > d * (first["hit"] - first["base_hit"])):
            first, h_is = r, h
    if first is None:
        return dict(split=str(split.date()), h=None, n_is=0, n_oos=0, verdict="too few events before the split")
    later = rec(h_is, split, pd.Timestamp.max)
    n_oos = later["n"] if later else 0
    if n_oos < 4:
        return dict(split=str(split.date()), h=h_is, n_is=first["n"], n_oos=n_oos, gap_is=d * (first["hit"] - first["base_hit"]), verdict="too few events since the split")
    gap = d * (later["hit"] - later["base_hit"])
    edge = d * (later["med"] - later["base_med"])
    ok = gap >= 5 and edge > 0
    return dict(split=str(split.date()), h=h_is, n_is=first["n"], n_oos=n_oos, gap_is=d * (first["hit"] - first["base_hit"]), gap_oos=gap, edge_oos=edge,
                hit_oos=later["hit"], base_hit_oos=later["base_hit"], verdict="held up" if ok else "failed")


# ---------------------------------------------------------------- divergences (weekly)
PAIRS = [("SPX", "KLCI", "S&P 500", "FBM KLCI"), ("SOX", "TWSE", "SOX", "Taiwan Weighted"), ("SOX", "KOSPI", "SOX", "KOSPI"), ("COPPER", "AAXJ", "Copper", "Asia ex-Japan"),
         ("DXY", "USDMYR", "US dollar index", "USD/MYR"), ("BRENT", "USDINR", "Brent", "USD/INR"), ("ACWI", "AAXJ", "World equities", "Asia ex-Japan"),
         ("SPX", "STI", "S&P 500", "Straits Times"), ("GOLD", "SILVER", "Gold", "Silver"), ("SPX", "NKY", "S&P 500", "Nikkei 225")]


def divergences(S: dict) -> list[dict]:
    out = []
    for a, b, na, nb in PAIRS:
        if a not in S or b not in S:
            continue
        w = pd.concat([S[a].resample("W-FRI").last(), S[b].resample("W-FRI").last()], axis=1, sort=True).dropna()
        w.columns = ["a", "b"]
        r = (w / w.shift(13) - 1) * 100
        r = r.dropna()
        if len(r) < 300:
            continue
        beta = r.a.rolling(260, min_periods=156).cov(r.b) / r.a.rolling(260, min_periods=156).var()
        alpha = r.b.rolling(260, min_periods=156).mean() - beta * r.a.rolling(260, min_periods=156).mean()
        gap = r.b - (alpha + beta * r.a)
        sd = gap.rolling(260, min_periods=156).std()
        z = gap / sd
        # history: after |z| first exceeded 2, did the gap shrink by half within 13 weeks?
        closed = []
        zz = z.dropna()
        last = None
        for t in zz.index[(zz.abs() > 2) & (zz.shift(1).abs() <= 2)]:
            if last is not None and (t - last).days < 180:
                continue
            last = t
            fut = gap.loc[t:].iloc[1:14]
            if len(fut) == 13:
                closed.append(bool((fut.abs() <= abs(gap.loc[t]) / 2).any()))
        corr = r.a.tail(260).corr(r.b.tail(260))
        out.append(dict(a=a, b=b, name_a=na, name_b=nb, ret_a=float(r.a.iloc[-1]), ret_b=float(r.b.iloc[-1]), beta=float(beta.iloc[-1]),
                        implied_b=float(alpha.iloc[-1] + beta.iloc[-1] * r.a.iloc[-1]), gap=float(gap.iloc[-1]), z=float(z.iloc[-1]), corr=float(corr),
                        past=len(closed), closed=int(sum(closed)), week=str(w.index[-1].date()),
                        z_hist=[[str(t.date()), round(float(v), 2)] for t, v in z.dropna().tail(156).items()]))
    out.sort(key=lambda x: -abs(x["z"]))
    return out


# ---------------------------------------------------------------- build
def build(status: dict) -> None:
    print("Signals")
    old = load_existing("signals.json")
    try:
        S = load_all()
        now = pd.Timestamp.today()
        # ratio series (USD terms where needed)
        def ratio(a, b):
            j = pd.concat([a, b], axis=1, sort=True).dropna()
            return (j.iloc[:, 0] / j.iloc[:, 1]).dropna()
        extra = {}
        if "AAXJ" in S and "ACWI" in S:
            extra["R_AAXJ_ACWI"] = ratio(S["AAXJ"], S["ACWI"])
        if "EEM" in S and "SPX" in S:
            extra["R_EEM_SPX"] = ratio(S["EEM"], S["SPX"])
        if "SOX" in S and "SPX" in S:
            extra["R_SOX_SPX"] = ratio(S["SOX"], S["SPX"])
        if "KLCI" in S and "USDMYR" in S and "AAXJ" in S:
            extra["R_KLCI_AAXJ"] = ratio(ratio(S["KLCI"], S["USDMYR"]), S["AAXJ"])
        S.update(extra)
        cache = {}
        def M_get(sid):
            if sid not in cache:
                cache[sid] = monthly(S[sid], sid, now) if sid in S else None
            return cache[sid]
        class MView(dict):
            def __missing__(self, k):
                v = M_get(k)
                if v is None:
                    raise KeyError(k)
                return v
        M = MView()
        sigs = []
        for r in rules():
            try:
                tgt = M_get(r["target"])
                if tgt is None or any(M_get(i) is None for i in r["inputs"]):
                    continue
                cond = r["cond"](M)
                # align to the target's months, through the current month
                idx = pd.date_range(min(cond.index.min(), tgt.index.min()), max(cond.index.max(), tgt.index.max()), freq="ME")
                cond = cond.reindex(idx)
                tgt_full = tgt.reindex(idx)
                res = study(cond, tgt_full, r["kind"], r["dir"], r["gap"])
                months_on = None
                if res["since"]:
                    months_on = (now.to_period("M") - pd.Timestamp(res["since"]).to_period("M")).n
                active = res["on"] and res["best_h"] is not None and months_on is not None and months_on <= res["best_h"]
                moved = None
                if res["on"] and res["since"] and r["target"] in S:
                    t = S[r["target"]]
                    a0 = t[t.index <= pd.Timestamp(res["since"])]
                    if len(a0):
                        moved = float((t.iloc[-1] / a0.iloc[-1] - 1) * 100 if r["kind"] == "ret" else t.iloc[-1] - a0.iloc[-1])
                now_vals = {}
                for i in r["inputs"]:
                    m = M_get(i)
                    now_vals[i] = [str(m.dropna().index[-1].date()), float(m.dropna().iloc[-1])]
                sp = any(i.startswith("CLI_") or i == "LEI_6M" for i in r["inputs"])
                res["tier_before"], res["downgrades"] = res["tier"], []
                if sp:   # owner's rule: keep, but one tier lower (circular with equity markets, and revised after the fact)
                    res["tier"] = DOWN.get(res["tier"], res["tier"])
                    res["downgrades"].append("contains share prices")
                lk = res["luck"] = luck([pd.Timestamp(x) for x in res["events"]], tgt_full, r["kind"], r["dir"], res["best_h"], cond.first_valid_index(), r["id"])
                if res["tier"] == "Tested edge" and (lk is None or lk["p"] > LUCK_MAX):
                    res["tier"] = DOWN["Tested edge"]
                    res["downgrades"].append("random timing does as well too often")
                wf = res.get("wf") or {}
                if wf.get("verdict") == "failed" and TIER_W[res["tier"]] > 0:   # did not hold up out of sample
                    res["tier"] = DOWN.get(res["tier"], res["tier"])
                    res["downgrades"].append("failed out-of-sample")
                active = res["on"] and res["best_h"] is not None and months_on is not None and months_on <= res["best_h"]
                no_recent = {i: d for i in r["inputs"] if i in S for d in [stopped(i, S[i], now)] if d}
                if no_recent:   # the track record stays; the current reading is not taken from a frozen figure
                    res["on"], active, months_on = False, False, None
                    for i, d in no_recent.items():
                        now_vals[i] = [d, float(S[i].dropna().iloc[-1])]
                sigs.append(dict(no_recent=no_recent, id=r["id"], family=r["family"], name=r["name"], rule=r["rule"], inputs=r["inputs"], inputs_now=now_vals, share_prices=sp,
                                 target=r["target"], target_name=NAMES.get(r["target"], r["target"]), dir=r["dir"], kind=r["kind"],
                                 revised=any(i.startswith("CLI_") or i == "REG_QUAD" for i in r["inputs"]),
                                 lags={i: lag_of(i) for i in r["inputs"]}, months_on=months_on, active=bool(active), moved=moved, **res))
            except Exception as e:   # one bad rule never stops the rest
                print(f"  rule {r['id']} failed: {type(e).__name__}: {e}")
        # ideas: active signals grouped by target and direction
        cal = load_existing("calendar.json").get("events", [])
        today = now.normalize()
        ideas = {}
        for s in sigs:
            if not s["active"]:
                continue
            key = (s["target"], s["dir"])
            g = ideas.setdefault(key, dict(target=s["target"], target_name=s["target_name"], dir=s["dir"], kind=s["kind"], signals=[], score=0))
            g["signals"].append(s["id"])
            g["score"] += TIER_W[s["tier"]]
        out_ideas = []
        for (tgt, d), g in ideas.items():
            against = [s["id"] for s in sigs if s["active"] and s["target"] == tgt and s["dir"] == -d and TIER_W[s["tier"]] > 0]
            g["against"] = against
            g["net"] = g["score"] - sum(TIER_W[next(x for x in sigs if x["id"] == a)["tier"]] for a in against)
            regs = REGION.get(tgt, [])
            g["catalysts"] = [dict(d=e["d"], region=e["region"], name=e["name"]) for e in cal
                              if e.get("region") in regs and e.get("hi") and today <= pd.Timestamp(e["d"]) <= today + pd.Timedelta(days=14)][:4]
            out_ideas.append(g)
        out_ideas.sort(key=lambda g: (-g["net"], -g["score"]))
        # live track record: append new firings
        log_p = ARCHIVE_DIR / "signals_log.csv"
        rows = []
        for s in sigs:
            if s["on"] and s["since"] and s["target"] in S:
                t = S[s["target"]]
                a0 = t[t.index <= pd.Timestamp(s["since"])]
                if len(a0):
                    rows.append(dict(since=s["since"], signal=s["id"], target=s["target"], dir=s["dir"], kind=s["kind"], tier=s["tier"], best_h=s["best_h"],
                                     level=float(a0.iloc[-1]), logged=str(today.date())))
        if rows:
            new = pd.DataFrame(rows)
            if log_p.exists():
                prev = pd.read_csv(log_p)
                new = pd.concat([prev, new[~new.set_index(["signal", "since"]).index.isin(prev.set_index(["signal", "since"]).index)]])
            ARCHIVE_DIR.mkdir(exist_ok=True)
            new.sort_values(["since", "signal"]).to_csv(log_p, index=False)
        log = pd.read_csv(log_p).to_dict(orient="records") if log_p.exists() else []
        divs = divergences(S)
        # ratio series the browser does not have
        ex = {}
        for k, v in extra.items():
            w = v.resample("W-FRI").last().dropna()
            ex[k] = {"label": NAMES.get(k, k), "kind": "price", "d": [int((t - pd.Timestamp("1970-01-01")).days) for t in w.index], "v": [round(float(x), 6) for x in w.values]}
        out = dict(generated=datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"), signals=sigs, ideas=out_ideas, divergences=divs, log=log, extra=ex,
                   tiers=list(TIER_W), horizons=list(HORIZONS),
                   luck=dict(n=LUCK_N, max=LUCK_MAX, tested=sum(s["tier"] == "Tested edge" for s in sigs), rules=len(sigs),
                             expected=round(sum((s["luck"] or {}).get("pass_new", 0) for s in sigs), 1),
                             expected_old=round(sum((s["luck"] or {}).get("pass_old", 0) for s in sigs), 1)))
        write("signals.json", out)
        status["SIGNALS"] = "ok"
        n_on = sum(s["on"] for s in sigs)
        print(f"  {len(sigs)} signals ({n_on} on, {sum(s['active'] for s in sigs)} active), {len(out_ideas)} ideas, {len(divs)} divergence pairs")
    except Exception as e:
        print(f"  failed ({type(e).__name__}: {e}); kept previous")
        if old:
            write("signals.json", old)
        status["SIGNALS"] = "stale (kept previous)"


if __name__ == "__main__":
    build({})
