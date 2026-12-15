"""
Series catalogue for the strategist dashboard.

To ADD a market or indicator, add one line here and the next daily run picks it up.
  - Yahoo entries:  (id, yahoo_symbol, label, group, kind, unit)
  - FRED entries:   (id, fred_series_id, label, group, kind, unit[, start_date])

kind tells the dashboard how to measure change:
  "price"  -> % returns          (equities, FX, commodities, ETFs)
  "yield"  -> change in bp       (interest rates, spreads quoted in %)
  "level"  -> simple difference  (balance sheets, index levels like NFCI)
"""

START_DATE = "2005-01-01"
MACRO_START = "1959-01-01"   # macro series: long history so regimes include the 1970s-80s inflation cycles

# ---------------------------------------------------------------- Yahoo Finance
YAHOO = [
    # Equities - developed
    ("SPX",      "^GSPC",     "S&P 500",              "Equities · US",        "price", "pts"),
    ("NDX",      "^NDX",      "Nasdaq 100",           "Equities · US",        "price", "pts"),
    ("RTY",      "^RUT",      "Russell 2000",         "Equities · US",        "price", "pts"),
    ("SPXEW",    "^SPXEW",    "S&P 500 equal weight", "Equities · US",        "price", "pts"),
    ("SX5E",     "^STOXX50E", "Euro Stoxx 50",        "Equities · Europe",    "price", "pts"),
    ("DAX",      "^GDAXI",    "DAX",                  "Equities · Europe",    "price", "pts"),
    ("CAC",      "^FCHI",     "CAC 40",               "Equities · Europe",    "price", "pts"),
    ("UKX",      "^FTSE",     "FTSE 100",             "Equities · Europe",    "price", "pts"),
    ("FTSEMIB",  "FTSEMIB.MI", "FTSE MIB",            "Equities · Europe",    "price", "pts"),
    ("IBEX",     "^IBEX",     "IBEX 35",              "Equities · Europe",    "price", "pts"),
    ("NKY",      "^N225",     "Nikkei 225",           "Equities · Japan",     "price", "pts"),
    ("TOPIX",    "1306.T",    "TOPIX (via 1306 ETF)", "Equities · Japan",     "price", "JPY"),
    ("AS51",     "^AXJO",     "ASX 200",              "Equities · Australia", "price", "pts"),
    # Equities - Asia / EM
    ("CSI300",   "510300.SS", "CSI 300 (510300 ETF)", "Equities · China/HK",  "price", "CNY"),
    ("SHCOMP",   "000001.SS", "Shanghai Composite",   "Equities · China/HK",  "price", "pts"),
    ("HSCEI",    "^HSCE",     "HS China Enterprises", "Equities · China/HK",  "price", "pts"),
    ("MCHI",     "MCHI",      "MSCI China (MCHI)",    "Equities · China/HK",  "price", "USD"),
    ("HSI",      "^HSI",      "Hang Seng",            "Equities · China/HK",  "price", "pts"),
    ("STI",      "^STI",      "Straits Times",        "Equities · ASEAN",     "price", "pts"),
    ("KLCI",     "^KLSE",     "FBM KLCI",             "Equities · ASEAN",     "price", "pts"),
    ("JCI",      "^JKSE",     "Jakarta Composite",    "Equities · ASEAN",     "price", "pts"),
    ("THD",      "THD",       "Thailand (MSCI ETF, USD)",    "Equities · ASEAN", "price", "USD"),
    ("EPHE",     "EPHE",      "Philippines (MSCI ETF, USD)", "Equities · ASEAN", "price", "USD"),
    ("KOSPI",    "^KS11",     "KOSPI",                "Equities · N. Asia",   "price", "pts"),
    ("TWSE",     "^TWII",     "Taiwan Weighted",      "Equities · N. Asia",   "price", "pts"),
    ("NIFTY",    "^NSEI",     "Nifty 50",             "Equities · India",     "price", "pts"),
    ("IBOV",     "^BVSP",     "Bovespa",              "Equities · LatAm",     "price", "pts"),
    ("ACWI",     "URTH",      "MSCI World (URTH)",    "Equities · Global",    "price", "USD"),
    ("EEM",      "EEM",       "MSCI EM (EEM)",        "Equities · Global",    "price", "USD"),
    ("AAXJ",     "AAXJ",      "MSCI Asia ex-JP (AAXJ)","Equities · Global",   "price", "USD"),
    # US sectors
    ("XLK",      "XLK",       "US Tech (XLK)",        "Equities · US sectors","price", "USD"),
    ("XLF",      "XLF",       "US Financials (XLF)",  "Equities · US sectors","price", "USD"),
    ("XLE",      "XLE",       "US Energy (XLE)",      "Equities · US sectors","price", "USD"),
    ("VNQ",      "VNQ",       "US REITs (VNQ)",       "Equities · US sectors","price", "USD"),
    ("XLY",      "XLY",       "US Cons. Discretionary (XLY)", "Equities · US sectors","price", "USD"),
    ("XLI",      "XLI",       "US Industrials (XLI)", "Equities · US sectors","price", "USD"),
    ("XLP",      "XLP",       "US Cons. Staples (XLP)", "Equities · US sectors","price", "USD"),
    ("XLU",      "XLU",       "US Utilities (XLU)",   "Equities · US sectors","price", "USD"),
    ("XLV",      "XLV",       "US Health Care (XLV)", "Equities · US sectors","price", "USD"),
    ("XLB",      "XLB",       "US Materials (XLB)",   "Equities · US sectors","price", "USD"),
    ("XLC",      "XLC",       "US Comm. Services (XLC)", "Equities · US sectors","price", "USD"),
    # market canaries (WP57): price ratios that tend to turn before the economy
    ("XHB",      "XHB",       "US Homebuilders (XHB)", "Equities · Canaries", "price", "USD"),
    ("KBE",      "KBE",       "US Banks (KBE)",       "Equities · Canaries",  "price", "USD"),
    ("KRE",      "KRE",       "US Regional banks (KRE)", "Equities · Canaries", "price", "USD"),
    ("IYT",      "IYT",       "US Transports (IYT)",  "Equities · Canaries",  "price", "USD"),
    ("SPHB",     "SPHB",      "S&P 500 High beta (SPHB)", "Equities · Canaries", "price", "USD"),
    ("SPLV",     "SPLV",      "S&P 500 Low volatility (SPLV)", "Equities · Canaries", "price", "USD"),
    # US style factors
    ("IWF",      "IWF",       "US Growth (IWF)",      "Equities · US styles", "price", "USD"),
    ("IWD",      "IWD",       "US Value (IWD)",       "Equities · US styles", "price", "USD"),
    ("MTUM",     "MTUM",      "US Momentum (MTUM)",   "Equities · US styles", "price", "USD"),
    ("QUAL",     "QUAL",      "US Quality (QUAL)",    "Equities · US styles", "price", "USD"),
    ("VLUE",     "VLUE",      "US Value factor (VLUE)", "Equities · US styles", "price", "USD"),
    ("USMV",     "USMV",      "US Min volatility (USMV)", "Equities · US styles", "price", "USD"),
    # 1 Dec 2026: the market with dividends and the two styles still missing, for the Global cycle card's Styles view
    ("IWM",      "IWM",       "US Small size (IWM)",  "Equities · US styles", "price", "USD"),
    ("DVY",      "DVY",       "US Dividend (DVY)",    "Equities · US styles", "price", "USD"),
    ("SPY",      "SPY",       "US market, with dividends (SPY)", "Equities · US styles", "price", "USD"),
    # Design plan 11, chart 7 (owner's request, 7 Dec 2026): the Nasdaq 100 fund, adjusted closes (dividends in), for QQQ ÷ TLT
    ("QQQ",      "QQQ",       "Nasdaq 100, with dividends (QQQ)", "Equities · US", "price", "USD"),
    # AI complex
    ("NVDA",     "NVDA",      "Nvidia",               "Equities · AI",        "price", "USD"),
    ("AVGO",     "AVGO",      "Broadcom",             "Equities · AI",        "price", "USD"),
    ("TSM",      "TSM",       "TSMC (ADR)",           "Equities · AI",        "price", "USD"),
    ("AMD",      "AMD",       "AMD",                  "Equities · AI",        "price", "USD"),
    ("MSFT",     "MSFT",      "Microsoft",            "Equities · AI",        "price", "USD"),
    ("GOOGL",    "GOOGL",     "Alphabet",             "Equities · AI",        "price", "USD"),
    ("AMZN",     "AMZN",      "Amazon",               "Equities · AI",        "price", "USD"),
    ("META",     "META",      "Meta",                 "Equities · AI",        "price", "USD"),
    ("SMH",      "SMH",       "Semiconductors ETF (SMH)", "Equities · AI",    "price", "USD"),
    ("SOX",      "^SOX",      "Philadelphia Semiconductor index (SOX)", "Equities · AI", "price", "USD"),
    # Design plan 8: the memory makers with history from 2005 (the ticker file holds three years; the lead test needs twelve)
    ("HYNIX",    "000660.KS", "SK hynix",             "Equities · AI",        "price", "KRW"),
    ("SAMSUNG_EL", "005930.KS", "Samsung Electronics", "Equities · AI",       "price", "KRW"),
    ("MICRON",   "MU",        "Micron Technology",    "Equities · AI",        "price", "USD"),
    # Bonds / credit (ETF total return proxies)
    ("TLT",      "TLT",       "UST 20Y+ (TLT)",       "Bonds & credit",       "price", "USD"),
    ("IEF",      "IEF",       "UST 7-10Y (IEF)",      "Bonds & credit",       "price", "USD"),
    ("LQD",      "LQD",       "US IG credit (LQD)",   "Bonds & credit",       "price", "USD"),
    ("HYG",      "HYG",       "US HY credit (HYG)",   "Bonds & credit",       "price", "USD"),
    ("EMB",      "EMB",       "EM USD bonds (EMB)",   "Bonds & credit",       "price", "USD"),
    # FX (quoted as Yahoo quotes them; USDxxx up = USD stronger)
    ("DXY",      "DX-Y.NYB",  "US Dollar Index",      "FX",                   "price", "idx"),
    ("EURUSD",   "EURUSD=X",  "EUR/USD",              "FX",                   "price", ""),
    ("USDJPY",   "JPY=X",     "USD/JPY",              "FX",                   "price", ""),
    ("USDCNY",   "CNY=X",     "USD/CNY",              "FX",                   "price", ""),
    ("AUDUSD",   "AUDUSD=X",  "AUD/USD",              "FX",                   "price", ""),
    ("USDSGD",   "SGD=X",     "USD/SGD",              "FX",                   "price", ""),
    # Design plan 13, Step 2: Yahoo's ringgit (the round-the-clock quote) is USDMYR_YH; USDMYR itself is Bank Negara's 5pm
    # rate (pipeline/bnm_fx.py), which every conversion and cross on the page uses too. USDMYR_YH serves only the days Bank
    # Negara has not published yet and a Data health line; it is not a market row (`aux` on the series)
    ("USDMYR_YH", "MYR=X",    "USD/MYR (Yahoo, round the clock)", "FX",       "price", ""),
    ("USDKRW",   "KRW=X",     "USD/KRW",              "FX",                   "price", ""),
    ("USDINR",   "INR=X",     "USD/INR",              "FX",                   "price", ""),
    ("USDBRL",   "BRL=X",     "USD/BRL",              "FX",                   "price", ""),
    ("GBPUSD",   "GBPUSD=X",  "GBP/USD",              "FX",                   "price", ""),
    ("USDHKD",   "HKD=X",     "USD/HKD",              "FX",                   "price", ""),
    ("USDTWD",   "TWD=X",     "USD/TWD",              "FX",                   "price", ""),
    ("USDIDR",   "IDR=X",     "USD/IDR",              "FX",                   "price", ""),
    ("USDTHB",   "THB=X",     "USD/THB",              "FX",                   "price", ""),
    ("USDPHP",   "PHP=X",     "USD/PHP",              "FX",                   "price", ""),
    # (FX_BREAKS below: from these dates Yahoo's bars are start-of-day values, re-dated by fetch.fetch_fx)
    # Commodities
    ("GOLD",     "GC=F",      "Gold",                 "Commodities",          "price", "USD/oz"),
    ("SILVER",   "SI=F",      "Silver",               "Commodities",          "price", "USD/oz"),
    # Design plan 9: silver-mining shares through the listed fund that tracks the silver-miners index (filed with global
    # equities, not commodities, so the Performance table shows it as shares)
    ("SIL_MINERS", "SIL",     "Silver miners (Global X Silver Miners ETF)", "Equities · Global", "price", "USD"),
    ("BRENT",    "BZ=F",      "Brent crude",          "Commodities",          "price", "USD/bbl"),
    ("WTI",      "CL=F",      "WTI crude",            "Commodities",          "price", "USD/bbl"),
    ("COPPER",   "HG=F",      "Copper",               "Commodities",          "price", "USD/lb"),
    ("NATGAS",   "NG=F",      "US natural gas",       "Commodities",          "price", "USD/MMBtu"),
    ("IRONORE",  "TIO=F",     "Iron ore (62% Fe)",    "Commodities",          "price", "USD/t"),
    ("BDRY",     "BDRY",      "Dry bulk shipping (BDRY ETF)", "Commodities",  "price", "USD"),
    # broad commodity indices (owner's request, 24 Nov 2026; the Bloomberg Commodity Index itself has no free feed): the iPath
    # ETN that tracks its total return (DJP, from 2006), and the S&P GSCI, weighted by world production (energy-heavy)
    ("DJP",      "DJP",       "Bloomberg Commodity Index TR (iPath ETN, DJP)", "Commodities", "price", "USD"),
    ("SPGSCI",   "^SPGSCI",   "S&P GSCI commodity index", "Commodities",      "price", "idx"),
    # Crypto
    ("BTC",      "BTC-USD",   "Bitcoin",              "Crypto",               "price", "USD"),
    ("ETH",      "ETH-USD",   "Ether",                "Crypto",               "price", "USD"),
    # Volatility
    ("VIX",      "^VIX",      "VIX (equity vol)",     "Volatility",           "level", "pts"),
    ("MOVE",     "^MOVE",     "MOVE (rates vol)",     "Volatility",           "level", "pts"),
    ("VIX9D",    "^VIX9D",    "VIX 9-day",            "Volatility",           "level", "pts"),
    ("VIX3M",    "^VIX3M",    "VIX 3-month",          "Volatility",           "level", "pts"),
    ("VIX6M",    "^VIX6M",    "VIX 6-month",          "Volatility",           "level", "pts"),
    ("VVIX",     "^VVIX",     "VVIX (vol of VIX)",    "Volatility",           "level", "pts"),
    ("SKEW",     "^SKEW",     "CBOE SKEW (tail risk)", "Volatility",          "level", "pts"),
    ("VXN",      "^VXN",      "Nasdaq-100 vol (VXN)", "Volatility",           "level", "pts"),
    ("OVX",      "^OVX",      "Oil vol (OVX)",        "Volatility",           "level", "pts"),
    ("GVZ",      "^GVZ",      "Gold vol (GVZ)",       "Volatility",           "level", "pts"),
]

# Design plan 13, Step 1: Yahoo's daily bar for a currency pair ("=X") is stamped 00:00 London and, once complete, holds the
# price at the START of the stamped day (for an Asian pair, the previous day's local close). Before these dates its value
# was the day's own close. Each date is the last day a pair's bars were still right: the lowest point of the running sum
# of a daily statistic against an official reference rate (the ECB's, crossed through the dollar; the Fed's H.10 rate,
# FRED DEXTAUS, for the Taiwan dollar): pairs with a local session, gap to the same day's rate less gap to the day
# before's; pairs that trade round the clock, day after less day before. Found once on 9 Dec 2026 and checked by year and
# against the day the bars change shape (3-4 Aug 2010); re-derive with  python3 tools/fx-breaks.py  (never on each run).
FX_BREAKS = {
    "EURUSD": "2010-08-03", "USDJPY": "2010-08-06", "USDCNY": "2010-10-15", "AUDUSD": "2010-08-05",
    "USDSGD": "2010-08-03", "USDMYR_YH": "2018-05-14", "USDKRW": "2010-08-09", "USDINR": "2010-08-09",
    "USDBRL": "2010-08-17", "GBPUSD": "2010-08-03", "USDHKD": "2010-08-03", "USDTWD": "2010-08-03",
    "USDIDR": "2010-08-03", "USDTHB": "2010-11-09", "USDPHP": "2010-08-03",
}

# ---------------------------------------------------------------- FRED (St. Louis Fed)
FRED = [
    # Fed balance sheet & liquidity plumbing
    ("FED_ASSETS",  "WALCL",       "Fed total assets",            "Liquidity", "level", "USD mn"),
    ("TGA",         "WDTGAL",      "Treasury General Account",    "Liquidity", "level", "USD mn"),
    ("RRP",         "RRPONTSYD",   "Overnight reverse repo",      "Liquidity", "level", "USD bn"),
    ("RESERVES",    "WRESBAL",     "Bank reserves",               "Liquidity", "level", "USD mn"),
    ("SRF",         "RPONTSYD",    "Repo operations (SRF)",       "Liquidity", "level", "USD bn"),
    ("SOFR",        "SOFR",        "SOFR",                        "Liquidity", "yield", "%"),
    ("IORB",        "IORB",        "Interest on reserves (IORB)", "Liquidity", "yield", "%"),
    ("EFFR",        "EFFR",        "Effective fed funds",         "Liquidity", "yield", "%"),
    ("M2",          "M2SL",        "US M2 money supply",          "Liquidity", "level", "USD bn", "1980-01-01"),   # long history for margin debt ÷ M2
    # margin debt vs money (owner's request, 22 Nov 2026): the Fed's Financial Accounts (Z.1), quarterly; FINRA's monthly
    # margin statistics are not on FRED
    ("MARGIN_Z1",   "BOGZ1FL663067003Q", "Broker margin loans to customers (Fed Financial Accounts)", "Liquidity", "level", "USD mn", "1980-01-01"),
    ("CURRCIR_M",   "MBCURRCIR",   "Currency in circulation",     "Liquidity", "level", "USD bn", "1980-01-01"),
    ("GDP",         "GDP",         "US nominal GDP (SAAR)",       "Liquidity", "level", "USD bn", MACRO_START),   # long: profit margin (Design plan 3)
    ("BANK_ASSETS", "TLAACBW027SBOG", "Commercial bank total assets", "Liquidity", "level", "USD bn"),
    # Other central banks
    ("ECB_ASSETS",  "ECBASSETSW",  "ECB total assets",            "Global CBs", "level", "EUR mn"),
    ("BOJ_ASSETS",  "JPNASSETS",   "BoJ total assets",            "Global CBs", "level", "JPY 100mn"),
    ("FX_USDEUR",   "DEXUSEU",     "USD per EUR (FRED)",          "Global CBs", "price", ""),
    ("FX_JPYUSD",   "DEXJPUS",     "JPY per USD (FRED)",          "Global CBs", "price", ""),
    ("FX_USDGBP",   "DEXUSUK",     "USD per GBP (FRED)",          "Global CBs", "price", ""),   # Design plan 5: excess liquidity in US dollars
    ("FX_CADUSD",   "DEXCAUS",     "CAD per USD (FRED)",          "Global CBs", "price", ""),
    # Rates
    ("UST3M",       "DGS3MO",      "UST 3M yield",                "Rates · US", "yield", "%"),
    ("UST2Y",       "DGS2",        "UST 2Y yield",                "Rates · US", "yield", "%"),
    ("UST10Y",      "DGS10",       "UST 10Y yield",               "Rates · US", "yield", "%"),
    ("UST30Y",      "DGS30",       "UST 30Y yield",               "Rates · US", "yield", "%"),
    # pricing rates for the Structured products page (owner's choice: rates from FRED)
    ("UST1M",       "DGS1MO",      "UST 1M yield",                "Rates · US", "yield", "%"),
    ("UST6M",       "DGS6MO",      "UST 6M yield",                "Rates · US", "yield", "%"),
    ("UST1Y",       "DGS1",        "UST 1Y yield",                "Rates · US", "yield", "%"),
    ("UST3Y",       "DGS3",        "UST 3Y yield",                "Rates · US", "yield", "%"),
    ("UST5Y",       "DGS5",        "UST 5Y yield",                "Rates · US", "yield", "%"),
    ("EA_DFR_F",    "ECBDFR",      "ECB deposit facility rate (FRED)", "Rates · Euro area", "yield", "%"),
    ("REAL10Y",     "DFII10",      "UST 10Y real yield (TIPS)",   "Rates · US", "yield", "%"),
    ("BE10Y",       "T10YIE",      "10Y breakeven inflation",     "Rates · US", "yield", "%"),
    ("BE5Y",        "T5YIE",       "5Y breakeven inflation",      "Rates · US", "yield", "%"),   # market inflation expectations, shortest daily maturity
    ("CURVE_2s10s", "T10Y2Y",      "2s10s curve",                 "Rates · US", "yield", "%"),
    ("CURVE_3m10y", "T10Y3M",      "3m10y curve",                 "Rates · US", "yield", "%"),
    # Credit & financial conditions
    ("HY_OAS",      "BAMLH0A0HYM2","US HY spread (OAS)",          "Credit",     "yield", "%"),
    ("IG_OAS",      "BAMLC0A0CM",  "US IG spread (OAS)",          "Credit",     "yield", "%"),
    ("EUR_HY_OAS",  "BAMLHE00EHYIOAS", "Euro HY spread (OAS)",    "Credit",     "yield", "%"),
    ("ASIA_CORP_OAS","BAMLEMRACRPIASIAOAS", "Asia EM corporate spread (OAS)", "Credit", "yield", "%"),
    ("BAA_10Y",     "BAA10Y",      "Moody's Baa − 10Y Treasury",  "Credit",     "yield", "%", MACRO_START),
    # Design plan 10, Step 4: Moody's Aaa corporate bond yield, monthly average, for the Playbook event "Bond yields up a point, shares at a high"
    ("AAA_YLD",     "AAA",         "Moody's Aaa corporate bond yield (monthly)", "Credit", "yield", "%", MACRO_START),
    ("NFCI",        "NFCI",        "Chicago Fed financial conditions", "Credit", "level", "idx", MACRO_START),
    ("STLFSI",      "STLFSI4",     "St. Louis Fed financial stress", "Credit",  "level", "idx", MACRO_START),
    ("FWD5Y5Y",     "T5YIFR",      "5y5y forward inflation expectation", "Rates · US", "yield", "%"),

    # ---- Regime model inputs (monthly macro, longer history for rolling z-scores)
    # Growth
    ("CFNAI",       "CFNAI",       "Chicago Fed National Activity Index", "Macro · Growth", "level", "idx", MACRO_START),
    ("INDPRO",      "INDPRO",      "Industrial production",       "Macro · Growth", "level", "idx", MACRO_START),
    ("PAYEMS",      "PAYEMS",      "Nonfarm payrolls",            "Macro · Growth", "level", "k", MACRO_START),
    ("RETAIL_REAL", "RRSFS",       "Real retail sales",           "Macro · Growth", "level", "USD mn", MACRO_START),
    ("CARTS",       "CARTS",       "Retail sales excluding autos, weekly (Chicago Fed CARTS)", "Macro · Growth", "level", "USD mn", "2017-01-01"),   # Design plan 5
    ("CARTS_REAL",  "CARTSR",      "Real retail sales excluding autos, weekly (Chicago Fed CARTS)", "Macro · Growth", "level", "USD mn", "2017-01-01"),
    ("CLAIMS",      "ICSA",        "Initial jobless claims",      "Macro · Growth", "level", "persons", MACRO_START),
    ("UNRATE",      "UNRATE",      "Unemployment rate",           "Macro · Growth", "level", "%", MACRO_START),
    # Inflation
    ("CPI",         "CPIAUCSL",    "CPI (headline)",              "Macro · Inflation", "level", "idx", MACRO_START),
    ("PPI_ALL",     "PPIACO",      "Producer prices, all commodities (US)", "Macro · Inflation", "level", "idx", "1985-01-01"),   # Design plan 9
    ("CORE_CPI",    "CPILFESL",    "Core CPI",                    "Macro · Inflation", "level", "idx", MACRO_START),
    ("CORE_PCE",    "PCEPILFE",    "Core PCE price index",        "Macro · Inflation", "level", "idx", MACRO_START),
    ("EA_HICP",     "CP0000EZ19M086NEST", "Euro area HICP (index)",   "Macro · Euro area", "level", "idx", "2005-01-01"),
    ("DE_HICP",     "CP0000DEM086NEST", "Germany HICP (index)",   "Macro · Germany", "level", "idx", "2000-01-01"),
    ("FR_HICP",     "CP0000FRM086NEST", "France HICP (index)",   "Macro · France", "level", "idx", "2000-01-01"),
    ("IT_HICP",     "CP0000ITM086NEST", "Italy HICP (index)",   "Macro · Italy", "level", "idx", "2000-01-01"),
    ("ES_HICP",     "CP0000ESM086NEST", "Spain HICP (index)",   "Macro · Spain", "level", "idx", "2000-01-01"),
    # Leading index components (Conference Board method, free proxies)
    ("AWHMAN",      "AWHMAN",      "Avg weekly hours, manufacturing", "Macro · Leading", "level", "hours", MACRO_START),
    ("ACOGNO",      "ACOGNO",      "New orders: consumer goods & materials", "Macro · Leading", "level", "USD mn", MACRO_START),
    ("PHILLY_NO",   "NOCDFSA066MSFRBPHI", "Philly Fed new orders (diffusion)", "Macro · Leading", "level", "idx", MACRO_START),
    ("NEWORDER",    "NEWORDER",    "Core capital goods orders (ex defence & aircraft)", "Macro · Leading", "level", "USD mn", MACRO_START),
    ("PERMIT",      "PERMIT",      "Building permits",            "Macro · Leading", "level", "k", MACRO_START),
    ("T10YFF",      "T10YFF",      "10Y Treasury − fed funds",    "Macro · Leading", "yield", "%", MACRO_START),
    ("UMCSENT",     "UMCSENT",     "UMich consumer sentiment",    "Macro · Leading", "level", "idx", MACRO_START),
    # Long-history assets for regime statistics
    ("GS10",        "GS10",        "10Y Treasury yield (monthly)", "Rates · US", "yield", "%", MACRO_START),
    ("TB3MS",       "TB3MS",       "3M T-bill rate (monthly)",    "Rates · US", "yield", "%", MACRO_START),
    ("WTI_LONG",    "WTISPLC",     "WTI crude spot (monthly)",    "Commodities", "price", "USD/bbl", MACRO_START),
    ("PALM",        "PPOILUSDM",   "Palm oil (IMF, monthly)",     "Commodities", "price", "USD/t", MACRO_START),
    # Real effective exchange rates (BIS broad, monthly) for FX valuation
    ("REER_USD",    "RBUSBIS",     "US dollar REER",              "Valuation · FX", "level", "idx", MACRO_START),
    ("USD_BROAD",   "DTWEXBGS",    "US dollar, broad trade-weighted (Fed)", "Valuation · FX", "level", "idx"),   # daily, from 2006; a free stand-in for the Bloomberg dollar index
    ("REER_EUR",    "RBXMBIS",     "Euro REER",                   "Valuation · FX", "level", "idx", MACRO_START),
    ("REER_JPY",    "RBJPBIS",     "Japanese yen REER",           "Valuation · FX", "level", "idx", MACRO_START),
    ("CN_HPI_BIS",  "QCNN628BIS",  "China residential property prices (BIS, 70 cities)", "Macro · China", "level", "idx", "2005-01-01"),   # Design plan 5: long history for China → Property
    ("CN_HPI_BIS_REAL", "QCNR628BIS", "China residential property prices after inflation (BIS)", "Macro · China", "level", "idx", "2005-01-01"),
    ("REER_CNY",    "RBCNBIS",     "Chinese yuan REER",           "Valuation · FX", "level", "idx", MACRO_START),
    ("REER_GBP",    "RBGBBIS",     "British pound REER",          "Valuation · FX", "level", "idx", MACRO_START),
    ("REER_SGD",    "RBSGBIS",     "Singapore dollar REER",       "Valuation · FX", "level", "idx", MACRO_START),
    ("REER_MYR",    "RBMYBIS",     "Malaysian ringgit REER",      "Valuation · FX", "level", "idx", MACRO_START),
    ("REER_KRW",    "RBKRBIS",     "Korean won REER",             "Valuation · FX", "level", "idx", MACRO_START),
    ("REER_INR",    "RBINBIS",     "Indian rupee REER",           "Valuation · FX", "level", "idx", MACRO_START),
    ("REER_AUD",    "RBAUBIS",     "Australian dollar REER",      "Valuation · FX", "level", "idx", MACRO_START),
    ("REER_IDR",    "RBIDBIS",     "Indonesian rupiah REER",      "Valuation · FX", "level", "idx", MACRO_START),
    # Stress panel members (legacy composite) and signpost inputs
    ("WPC",         "WPC",         "Discount window (primary credit)", "Liquidity", "level", "USD mn"),
    ("ANFCI",       "ANFCI",       "Adjusted NFCI",               "Credit", "level", "idx", MACRO_START),
    ("CCC_OAS",     "BAMLH0A3HYC", "CCC & lower OAS",             "Credit", "yield", "%"),
    ("BB_OAS",      "BAMLH0A1HYBB", "BB OAS",                     "Credit", "yield", "%"),
    # spreads for Fixed Income → Spreads (ICE BofA OAS: FRED keeps 3 years, so these are archived too)
    ("AAA_OAS",     "BAMLC0A1CAAA", "AAA OAS",                    "Credit", "yield", "%"),
    ("AA_OAS",      "BAMLC0A2CAA",  "AA OAS",                     "Credit", "yield", "%"),
    ("A_OAS",       "BAMLC0A3CA",   "A OAS",                      "Credit", "yield", "%"),
    ("BBB_OAS",     "BAMLC0A4CBBB", "BBB OAS",                    "Credit", "yield", "%"),
    ("B_OAS",       "BAMLH0A2HYB",  "B OAS",                      "Credit", "yield", "%"),
    ("EM_CORP_OAS", "BAMLEMCBPIOAS", "EM corporate spread (OAS)", "Credit", "yield", "%"),
    ("EM_HY_OAS",   "BAMLEMHBHYCRPIOAS", "EM high-yield corporate spread (OAS)", "Credit", "yield", "%"),
    ("AAA_10Y",     "AAA10Y",      "Moody's Aaa − 10Y Treasury",  "Credit", "yield", "%", MACRO_START),
    ("MORTGAGE30",  "MORTGAGE30US", "US 30-year mortgage rate",   "Rates · US", "yield", "%", MACRO_START),
    # region pages (US, Europe)
    ("HOUST",       "HOUST",       "US housing starts",           "Macro · Housing", "level", "k, SAAR", MACRO_START),
    ("CS_HPI",      "CSUSHPINSA",  "Case-Shiller US home prices", "Macro · Housing", "level", "idx", MACRO_START),
    ("EA_GDP",      "CLVMNACSCAB1GQEA19", "Euro area real GDP",   "Macro · Euro area", "level", "EUR mn", "1995-01-01"),
    ("IT_10Y",      "IRLTLT01ITM156N", "Italy 10Y government bond yield", "Rates · Euro area", "yield", "%", "1990-01-01"),
    ("ES_10Y",      "IRLTLT01ESM156N", "Spain 10Y government bond yield", "Rates · Euro area", "yield", "%", "1990-01-01"),
    ("FR_10Y",      "IRLTLT01FRM156N", "France 10Y government bond yield", "Rates · Euro area", "yield", "%", "1990-01-01"),
    ("DE_10Y",      "IRLTLT01DEM156N", "Germany 10Y government bond yield", "Rates · Euro area", "yield", "%", "1990-01-01"),
    ("AU_IB3M_F",   "IR3TIB01AUM156N", "Australia 3M interbank rate (OECD via FRED)", "Rates · Australia", "yield", "%", "2000-01-01"),
    ("AU_LT_F",     "IRLTLT01AUM156N", "Australia 10Y yield (OECD via FRED)", "Rates · Australia", "yield", "%", "2000-01-01"),
    ("JP_IB3M_F",   "IR3TIB01JPM156N", "Japan 3M interbank rate (OECD via FRED)", "Rates · Japan", "yield", "%", "2000-01-01"),
    ("JP_LT_F",     "IRLTLT01JPM156N", "Japan 10Y yield (OECD via FRED)", "Rates · Japan", "yield", "%", "2000-01-01"),
    ("GB_LT_F",     "IRLTLT01GBM156N", "UK 10Y yield (OECD via FRED)", "Rates · UK", "yield", "%", "2000-01-01"),
    # Income menu (WP44): effective yields of credit indices (FRED keeps 3 years: archived)
    ("IG_EY",       "BAMLC0A0CMEY", "US investment grade, effective yield", "Credit", "yield", "%"),
    ("HY_EY",       "BAMLH0A0HYM2EY", "US high yield, effective yield", "Credit", "yield", "%"),
    ("EM_CORP_EY",  "BAMLEMCBPIEY", "EM corporates (USD), effective yield", "Credit", "yield", "%"),
    ("ASIA_CORP_EY","BAMLEMRACRPIASIAEY", "Asia EM corporates (USD), effective yield", "Credit", "yield", "%"),
    # Credit cycle (WP48)
    ("DELINQ_ALL",  "DRALACBS",    "Delinquency rate, all bank loans", "Credit", "level", "%", "1985-01-01"),
    ("DELINQ_BUS",  "DRBLACBS",    "Delinquency rate, business loans", "Credit", "level", "%", "1987-01-01"),
    ("DELINQ_CC",   "DRCCLACBS",   "Delinquency rate, credit cards", "Credit", "level", "%", "1991-01-01"),
    ("SLOOS_CC",    "DRTSCLCC",    "Banks tightening credit card standards (net %)", "Credit", "level", "%", "1996-01-01"),
    ("BANK_CREDIT", "TOTBKCR",     "US bank credit (all commercial banks)", "Credit", "level", "USD bn", "1990-01-01"),
    ("CI_LOANS",    "BUSLOANS",    "US commercial and industrial loans", "Credit", "level", "USD bn", "1990-01-01"),
    ("VIXCLS",      "VIXCLS",      "VIX (FRED, from 1990)",       "Volatility", "level", "idx", MACRO_START),
    ("WEI",         "WEI",         "Weekly Economic Index",       "Macro · Growth", "level", "idx"),
    ("CCSA",        "CCSA",        "Continued claims",            "Macro · Growth", "level", "persons"),
    ("IC4WSA",      "IC4WSA",      "Initial claims, 4-week avg",  "Macro · Growth", "level", "persons"),
    ("EMPIRE",      "GACDISA066MSFRBNY", "Empire State survey (NY)", "Macro · Growth", "level", "idx", MACRO_START),
    ("PHILLY",      "GACDFSA066MSFRBPHI", "Philly Fed survey (PA)", "Macro · Growth", "level", "idx", MACRO_START),
    ("DALLAS",      "BACTSAMFRBDAL", "Dallas Fed survey (TX)",    "Macro · Growth", "level", "idx", MACRO_START),
    ("CHICAGO_SVY", "CFSBCACTIVITYMFG", "Chicago Fed survey (IL)", "Macro · Growth", "level", "idx", MACRO_START),
    # Stress panel / peak signposts
    ("FEDFUNDS",    "FEDFUNDS",    "Fed funds rate (monthly)",    "Rates · US", "yield", "%", MACRO_START),
    ("SLOOS_CI",    "DRTSCILM",    "Banks tightening C&I lending standards (net %)", "Credit", "level", "%", MACRO_START),
    # Recession watch
    ("SAHM",        "SAHMREALTIME","Sahm rule (real-time)",       "Macro · Recession", "level", "pp", MACRO_START),
    ("REC_PROB_CP", "RECPROUSM156N","Recession probability (Chauvet-Piger)", "Macro · Recession", "level", "%", MACRO_START),
    # Uncertainty (Baker, Bloom & Davis, via FRED)
    ("EPU_US",      "USEPUINDXD",  "US economic policy uncertainty (daily)", "Uncertainty", "level", "idx", "2005-01-01"),
    ("EPU_GLOBAL",  "GEPUCURRENT", "Global economic policy uncertainty", "Uncertainty", "level", "idx", MACRO_START),
    ("EPU_TRADE",   "EPUTRADE",    "US trade policy uncertainty", "Uncertainty", "level", "idx", MACRO_START),
    ("ISM_BAL",     "BSCICP02USM460S", "ISM manufacturing (OECD balance form; PMI = 50 + value / 2)", "Macro · Business cycle", "level", "balance", "1985-01-01"),
    ("IPMAN",       "IPMAN",       "US manufacturing output (industrial production)", "Macro · Business cycle", "level", "idx", "1985-01-01"),
    ("SRVPRD",      "SRVPRD",      "US services payrolls",       "Macro · Business cycle", "level", "thous", "1985-01-01"),
    ("GDPNOW",      "GDPNOW",      "Atlanta Fed GDPNow (q/q annualised)", "Macro · Growth", "level", "%", "2011-01-01"),
    ("RGDP_SAAR",   "A191RL1Q225SBEA", "US real GDP growth (q/q annualised)", "Macro · Growth", "level", "%", "1990-01-01"),
    ("MICH",        "MICH",        "UMich 1-year inflation expectations", "Macro · Inflation", "level", "%", "1990-01-01"),
    ("EXPINF1YR",   "EXPINF1YR",   "Cleveland Fed 1-year expected inflation", "Macro · Inflation", "level", "%", "1990-01-01"),
    ("MMF_RETAIL",  "WRMFNS",      "Retail money market funds",   "Liquidity", "level", "USD bn", "2005-01-01"),
    ("MMF_TOTAL",   "MMMFFAQ027S", "Money market fund assets (total, Z.1)", "Liquidity", "level", "USD mn", "2005-01-01"),
    ("USREC",       "USREC",       "NBER recession indicator",    "Macro · Recession", "level", "", MACRO_START),
    ("CURVE_3m10y_LONG", "T10Y3M", "3m10y curve (long history)",  "Macro · Recession", "yield", "%", MACRO_START),
    # ---- Leading indicators (WP51, 13 Nov 2026): the US cycle sequence, labour leads and the inflation pipeline
    # housing and the cyclical basket
    ("PERMIT1",     "PERMIT1",     "Single-family building permits", "Macro · Housing", "level", "k, SAAR", MACRO_START),
    ("HSN1F",       "HSN1F",       "New home sales",              "Macro · Housing", "level", "k, SAAR", MACRO_START),
    ("MSACSR",      "MSACSR",      "New homes for sale, months' supply", "Macro · Housing", "level", "months", MACRO_START),
    ("RES_JOBS",    "CES2023610001", "Residential building construction jobs", "Macro · Cycle", "level", "k", MACRO_START),
    ("USCONS",      "USCONS",      "Construction jobs",           "Macro · Cycle", "level", "k", MACRO_START),
    ("DMANEMP",     "DMANEMP",     "Durable-goods manufacturing jobs", "Macro · Cycle", "level", "k", MACRO_START),
    ("MANEMP",      "MANEMP",      "Manufacturing jobs",          "Macro · Cycle", "level", "k", MACRO_START),
    ("HTRUCKS",     "HTRUCKSSAAR", "Heavy truck sales",           "Macro · Cycle", "level", "mn, SAAR", MACRO_START),
    ("REALINC_XT",  "W875RX1",     "Real personal income less transfers", "Macro · Cycle", "level", "USD bn", MACRO_START),
    ("DGORDER",     "DGORDER",     "Durable goods orders",        "Macro · Cycle", "level", "USD mn", MACRO_START),
    ("FREIGHT_CASS","FRGSHPUSM649NCIS", "Cass freight shipments", "Macro · Cycle", "level", "idx", "1990-01-01"),
    ("TRUCK_TON",   "TRUCKD11",    "Truck tonnage (ATA)",         "Macro · Cycle", "level", "idx", "2000-01-01"),
    ("IP_SEMI",     "IPG3344S",    "Industrial production: semiconductors", "Macro · Cycle", "level", "idx", MACRO_START),
    # labour leads
    ("TEMPHELPS",   "TEMPHELPS",   "Temporary help jobs",         "Macro · Labour", "level", "k", MACRO_START),
    ("AWOTMAN",     "AWOTMAN",     "Avg weekly overtime hours, manufacturing", "Macro · Labour", "level", "hours", MACRO_START),
    # Design plan 11, chart 4 (owner's request, 7 Dec 2026): all private employees, the series the owner named; BLS starts it in Mar 2006
    ("AHE",         "CES0500000003", "Average hourly earnings, all private employees", "Macro · Labour", "level", "USD", "2006-01-01"),
    # Design plan 11, chart 8 (owner's request, 7 Dec 2026): currency in circulation plus bank reserves, monthly
    ("MBASE",       "BOGMBASE",    "US monetary base",            "Liquidity", "level", "USD bn", MACRO_START),
    # Design plan 11, chart 9 (Design plan 10, Step 2): federal debt held by the public and who holds it, quarterly, from 1970
    ("US_DEBT_PUB", "FYGFGDQ188S", "Federal debt held by the public, % of GDP", "Macro · Fiscal", "level", "% of GDP", MACRO_START),
    ("US_DEBT_FGN", "HBFIGDQ188S", "Federal debt held by foreign and international investors, % of GDP", "Macro · Fiscal", "level", "% of GDP", MACRO_START),
    ("US_DEBT_FED", "FDHBFRBN",    "Federal debt held by the Federal Reserve banks", "Macro · Fiscal", "level", "USD bn", MACRO_START),
    # Design plan 11, chart 10: total federal debt (quarterly, 1966), the 30-year yield as the Fed's monthly average of DGS30 (GS30, Feb 1977),
    # and the Treasury's monthly surplus or deficit (Monthly Treasury Statement, Oct 1980)
    ("US_DEBT_GDP", "GFDEGDQ188S", "Total federal debt, % of GDP", "Macro · Fiscal", "level", "% of GDP", MACRO_START),
    ("UST30Y_LONG", "GS30",        "UST 30Y yield, monthly average", "Rates · US", "yield", "%", "1977-01-01"),
    ("US_DEFICIT_M", "MTSDS133FMS", "Federal surplus or deficit, monthly", "Macro · Fiscal", "level", "USD mn", "1980-01-01"),
    # Design plan 10, Step 2 (Design plan 11, Step A): federal interest payments and current receipts in the national accounts, annual rates
    ("US_INT_PAY",  "A091RC1Q027SBEA", "Federal interest payments (national accounts, annual rate)", "Macro · Fiscal", "level", "USD bn", MACRO_START),
    ("US_FED_RCPT", "FGRECPT",     "Federal current receipts (national accounts, annual rate)", "Macro · Fiscal", "level", "USD bn", MACRO_START),
    ("FT_EMP",      "LNS12500000", "Full-time employment",        "Macro · Labour", "level", "k", MACRO_START),
    ("JOLTS",       "JTSJOL",      "Job openings (JOLTS)",        "Macro · Labour", "level", "k", "2000-01-01"),
    ("QUITS",       "JTSQUR",      "Quits rate (JOLTS)",          "Macro · Labour", "level", "%", "2000-01-01"),
    ("INDEED",      "IHLIDXUS",    "Indeed job postings (Feb 2020 = 100)", "Macro · Labour", "level", "idx", "2020-01-01"),
    # inflation pipeline
    ("WAGE_ATL",    "FRBATLWGT3MMAUMHWGO", "Atlanta Fed wage tracker (3m avg)", "Macro · Inflation", "level", "%", "1997-01-01"),
    ("STICKY_CPI",  "CORESTICKM159SFRBATL", "Sticky-price core CPI (yoy)", "Macro · Inflation", "level", "%", "1968-01-01"),
    ("MEDIAN_CPI",  "MEDCPIM158SFRBCLE", "Median CPI (annualised m/m)", "Macro · Inflation", "level", "%", "1983-01-01"),
    ("TRIM_PCE",    "PCETRIM12M159SFRBDAL", "Trimmed-mean PCE (yoy)", "Macro · Inflation", "level", "%", "1978-01-01"),
    ("IMPORT_PX",   "IR",          "Import prices",               "Macro · Inflation", "level", "idx", "1985-01-01"),
    ("PPI_FD",      "PPIFIS",      "Producer prices, final demand", "Macro · Inflation", "level", "idx", "2009-01-01"),
    # Design plan 15, Part C: producer and consumer prices (card inf_ppi, US → Inflation pipeline; two Leading board rows)
    ("PPI_FG",      "WPSFD49207",  "Producer prices, finished goods", "Macro · Inflation", "level", "idx", MACRO_START),
    ("PPI_FG_CORE", "WPSFD4131",   "Producer prices, finished goods less foods and energy", "Macro · Inflation", "level", "idx", "1974-01-01"),
    ("PPI_INT",     "WPSID61",     "Producer prices, processed goods for intermediate demand", "Macro · Inflation", "level", "idx", MACRO_START),
    ("PPI_FD_CORE", "PPIFES",      "Producer prices, final demand less foods and energy", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPI_SVC",     "CUSR0000SAS", "CPI services",                "Macro · Inflation", "level", "idx", MACRO_START),
    ("CPI_SHELTER", "CUSR0000SAH1", "CPI shelter",                "Macro · Inflation", "level", "idx", MACRO_START),
    ("CPI_GOODS",   "CUSR0000SACL1E", "CPI core goods",           "Macro · Inflation", "level", "idx", MACRO_START),
    # Inflation by component (US → Inflation, card infl_parts, Dec 2026). CPI month-on-month is read from the seasonally adjusted
    # index and the 12-month change from the unadjusted one, as the BLS publishes them: each line has both (_NSA = unadjusted,
    # CUSR → CUUR). PCE (BEA) is seasonally adjusted only. The page's registry of lines is IP_LINES in docs/app.js.
    ("CPI_NSA",         "CPIAUCNS",        "CPI all items (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CORE_CPI_NSA",    "CPILFENS",        "CPI less food and energy (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPI_SHELTER_NSA", "CUUR0000SAH1",    "CPI shelter (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_OER",        "CUSR0000SEHC",    "CPI owners' equivalent rent (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_OER_NSA",    "CUUR0000SEHC",    "CPI owners' equivalent rent (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_RENT",       "CUSR0000SEHA",    "CPI rent of primary residence (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_RENT_NSA",   "CUUR0000SEHA",    "CPI rent of primary residence (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_LODGING",    "CUSR0000SEHB",    "CPI lodging away from home (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_LODGING_NSA", "CUUR0000SEHB",    "CPI lodging away from home (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_FURN",       "CUSR0000SAH3",    "CPI household furnishings and operations (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_FURN_NSA",   "CUUR0000SAH3",    "CPI household furnishings and operations (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_APPAREL",    "CPIAPPSL",        "CPI apparel (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_APPAREL_NSA", "CPIAPPNS",        "CPI apparel (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_NEWVEH",     "CUSR0000SETA01",  "CPI new vehicles (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_NEWVEH_NSA", "CUUR0000SETA01",  "CPI new vehicles (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_USEDVEH",    "CUSR0000SETA02",  "CPI used cars and trucks (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_USEDVEH_NSA", "CUUR0000SETA02",  "CPI used cars and trucks (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_VEHREP",     "CUSR0000SETD",    "CPI motor vehicle maintenance and repair (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_VEHREP_NSA", "CUUR0000SETD",    "CPI motor vehicle maintenance and repair (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_TRANSSVC",   "CUSR0000SAS4",    "CPI transportation services (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_TRANSSVC_NSA", "CUUR0000SAS4",    "CPI transportation services (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_AIRFARE",    "CUSR0000SETG01",  "CPI airline fares (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_AIRFARE_NSA", "CUUR0000SETG01",  "CPI airline fares (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_MEDICAL",    "CPIMEDSL",        "CPI medical care (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_MEDICAL_NSA", "CPIMEDNS",        "CPI medical care (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_MEDSVC",     "CUSR0000SAM2",    "CPI medical care services (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_MEDSVC_NSA", "CUUR0000SAM2",    "CPI medical care services (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_MEDCOM",     "CUSR0000SAM1",    "CPI medical care commodities (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_MEDCOM_NSA", "CUUR0000SAM1",    "CPI medical care commodities (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_PROFSVC",    "CUSR0000SEMC",    "CPI professional services (medical) (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_PROFSVC_NSA", "CUUR0000SEMC",    "CPI professional services (medical) (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_HOSP",       "CUSR0000SEMD",    "CPI hospital and related services (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_HOSP_NSA",   "CUUR0000SEMD",    "CPI hospital and related services (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_RECR",       "CPIRECSL",        "CPI recreation (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_RECR_NSA",   "CPIRECNS",        "CPI recreation (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_EDUC",       "CUSR0000SAE1",    "CPI education (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_EDUC_NSA",   "CUUR0000SAE1",    "CPI education (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_COMM",       "CUSR0000SAE2",    "CPI communication (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_COMM_NSA",   "CUUR0000SAE2",    "CPI communication (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_PERSCARE",   "CUSR0000SAG1",    "CPI personal care (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_PERSCARE_NSA", "CUUR0000SAG1",    "CPI personal care (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_TOBACCO",    "CUSR0000SEGA",    "CPI tobacco and smoking products (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_TOBACCO_NSA", "CUUR0000SEGA",    "CPI tobacco and smoking products (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_ALCOHOL",    "CUSR0000SAF116",  "CPI alcoholic beverages (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_ALCOHOL_NSA", "CUUR0000SAF116",  "CPI alcoholic beverages (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPI_GOODS_NSA",   "CUUR0000SACL1E",  "CPI core goods (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_CORESVC",    "CUSR0000SASLE",   "CPI services less energy services (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_CORESVC_NSA", "CUUR0000SASLE",   "CPI services less energy services (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_FOOD",       "CPIUFDSL",        "CPI food (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_FOOD_NSA",   "CPIUFDNS",        "CPI food (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_FOODHOME",   "CUSR0000SAF11",   "CPI food at home (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_FOODHOME_NSA", "CUUR0000SAF11",   "CPI food at home (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_FOODAWAY",   "CUSR0000SEFV",    "CPI food away from home (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_FOODAWAY_NSA", "CUUR0000SEFV",    "CPI food away from home (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_ENERGY",     "CPIENGSL",        "CPI energy (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_ENERGY_NSA", "CPIENGNS",        "CPI energy (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_MOTORFUEL",  "CUSR0000SETB",    "CPI motor fuel (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_MOTORFUEL_NSA", "CUUR0000SETB",    "CPI motor fuel (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_GASOLINE",   "CUSR0000SETB01",  "CPI gasoline (all types) (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_GASOLINE_NSA", "CUUR0000SETB01",  "CPI gasoline (all types) (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_FUELOIL",    "CUSR0000SEHE",    "CPI fuel oil and other fuels (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_FUELOIL_NSA", "CUUR0000SEHE",    "CPI fuel oil and other fuels (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_ENERGYSVC",  "CUSR0000SEHF",    "CPI energy services (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_ENERGYSVC_NSA", "CUUR0000SEHF",    "CPI energy services (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_ELEC",       "CUSR0000SEHF01",  "CPI electricity (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_ELEC_NSA",   "CUUR0000SEHF01",  "CPI electricity (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_GAS",        "CUSR0000SEHF02",  "CPI utility (piped) gas service (seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("CPIX_GAS_NSA",    "CUUR0000SEHF02",  "CPI utility (piped) gas service (not seasonally adjusted)", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("PCE",             "PCEPI",           "PCE price index", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("PCEX_GOODS",      "DGDSRG3M086SBEA", "PCE price index: goods", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("PCEX_DUR",        "DDURRG3M086SBEA", "PCE price index: durable goods", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("PCEX_NONDUR",     "DNDGRG3M086SBEA", "PCE price index: nondurable goods", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("PCEX_SVC",        "DSERRG3M086SBEA", "PCE price index: services", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("PCEX_FOOD",       "DFXARG3M086SBEA", "PCE price index: food", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("PCEX_ENERGY",     "DNRGRG3M086SBEA", "PCE price index: energy goods and services", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("PCEX_SUPERCORE",  "IA001260M",       "PCE price index: services excluding energy and housing", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("PCEX_XFEH",       "IA001176M",       "PCE price index excluding food, energy and housing", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("PCEX_MKT",        "DPCMRG3M086SBEA", "Market-based PCE price index", "Macro · Inflation", "level", "idx", "2010-01-01"),
    ("PCEX_MKTCORE",    "DPCXRG3M086SBEA", "Market-based PCE price index excluding food and energy", "Macro · Inflation", "level", "idx", "2010-01-01"),
    # regional Fed surveys: orders, inventories, prices paid (stand-ins for ISM's licensed sub-indices)
    ("PHILLY_IV",   "IVCDFSA066MSFRBPHI", "Philly Fed inventories (diffusion)", "Macro · Leading", "level", "idx", MACRO_START),
    ("PHILLY_PP",   "PPCDFSA066MSFRBPHI", "Philly Fed prices paid (diffusion)", "Macro · Leading", "level", "idx", MACRO_START),
    ("EMPIRE_NO",   "NOCDISA066MSFRBNY", "Empire State new orders (diffusion)", "Macro · Leading", "level", "idx", MACRO_START),
    ("EMPIRE_IV",   "IVCDISA066MSFRBNY", "Empire State inventories (diffusion)", "Macro · Leading", "level", "idx", MACRO_START),
    ("EMPIRE_PP",   "PPCDISA066MSFRBNY", "Empire State prices paid (diffusion)", "Macro · Leading", "level", "idx", MACRO_START),
    # money, profits, credit
    ("M2REAL",      "M2REAL",      "Real M2 (1982-84 dollars)",   "Macro · Leading", "level", "USD bn", MACRO_START),
    ("M1REAL",      "M1REAL",      "Real M1 (1982-84 dollars)",   "Macro · Leading", "level", "USD bn", MACRO_START),
    ("PROFITS",     "CP",          "Corporate profits after tax", "Macro · Cycle", "level", "USD bn", MACRO_START),
    ("ULC",         "ULCNFB",      "Unit labour costs (nonfarm business)", "Macro · Inflation", "level", "idx", MACRO_START),
    ("PSAVERT",     "PSAVERT",     "Personal saving rate",        "Macro · Cycle", "level", "%", MACRO_START),
    ("CONS_CREDIT", "TOTALSL",     "Consumer credit outstanding", "Macro · Cycle", "level", "USD bn", MACRO_START),
    ("CN_CREDIT",   "CRDQCNAPABIS", "China credit to the private non-financial sector (BIS)", "Macro · China", "level", "CNY bn", "1990-01-01"),
    ("CN_CREDIT_GDP", "QCNPAM770A", "China private credit, % of GDP (BIS)", "Macro · China", "level", "%", "1990-01-01"),
    # Australia (WP74): BIS residential property prices, long history
    ("AU_HPI_REAL", "QAUR628BIS", "Australia real house prices (BIS, 2010 = 100)", "Macro · Australia", "level", "idx", "1970-01-01"),
    ("AU_HPI_NOM",  "QAUN628BIS", "Australia nominal house prices (BIS, 2010 = 100)", "Macro · Australia", "level", "idx", "1970-01-01"),
]

# FRED cut the ICE BofA spread family to a rolling 3-year window in April 2026.
# These are archived in archive/<id>.csv (committed by the daily job) so history
# is never lost again: each run merges what FRED returns into the archive.
ARCHIVE = {"IG_EY", "HY_EY", "EM_CORP_EY", "ASIA_CORP_EY", "HY_OAS", "IG_OAS", "EUR_HY_OAS", "ASIA_CORP_OAS", "CCC_OAS", "BB_OAS", "AAA_OAS", "AA_OAS", "A_OAS", "BBB_OAS", "B_OAS",
           "EM_CORP_OAS", "EM_HY_OAS"}

# Long daily histories from Yahoo (for regime statistics back to the 1970s), stored monthly
LONG_YAHOO = [("LH_SPX", "^GSPC", "S&P 500 (price, since 1960)"), ("LH_USD", "DX-Y.NYB", "US Dollar Index (since 1971)"),
              ("LH_GSCI", "^SPGSCI", "S&P GSCI commodities (since 1984)")]


# RBA Statement on Monetary Policy (WP74). No data feed: copy from each Statement (Feb, May, Aug, Nov) and update "asof";
# data health flags it once it is more than 100 days old. Forecasts are year-end (Dec quarter) values from the forecast table.
RBA_SMP = {
    "asof": "2026-11-07",   # November 2026 Statement
    "nairu": 4.75,          # "we have raised our assessment of the NAIRU a little ... around 4 3/4 per cent"
    "nairu_models": 5.0,    # model-based estimates average "around 5 per cent"
    "target": [2.0, 3.0],
    "unemp_fc": [["2026-12-01", 4.7], ["2027-06-01", 4.8], ["2027-12-01", 4.9], ["2028-06-01", 5.0], ["2028-12-01", 5.1]],
    "trim_fc_note": "trimmed-mean inflation back to the top of the 2-3% band in late 2027",
}
