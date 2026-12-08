# Design plan 11: twelve charts, one at a time, and the rest of Design plan 10

**Status (7 Dec 2026): approved by the owner ("go with the defaults": all seven decisions as recommended). Designed and
reviewed by Fable; Opus builds one chart at a time, stopping after each for the owner's go-ahead. Built: Step 0, charts 1, 3, 4, 5, 7, 8, 9, 10 and 12, and Steps A to D (see "As built" at the end). On 8 Dec 2026 the owner said "Go for the rest": the remaining
steps are built in order without a stop between them.**
Written after the owner approved Design plan 10 ("go with the defaults") and added a list of twelve charts with seven
rules. This plan covers that list and the unbuilt part of Design plan 10 (its Steps 2 to 5), which overlap. It also
reviews Step 1 of Design plan 10 as Opus built it. `CLAUDE.md` rules still apply.

## The owner's rules for these charts (non-negotiable)

1. Say which of the twelve already exist; skip those.
2. Free, public sources only; every series or endpoint is checked to return data before any chart code is written.
3. A series that is unavailable, discontinued or cut short: say so and stop on that chart. No filling forward, no
   interpolation, no stand-in series.
4. No lead or lag typed into a chart. Where a lead may be useful, a slider that starts at 0 months.
5. One chart at a time, in the order given; show it and wait for the go-ahead before the next.
6. If it cannot be built, say "can't" and why. No workarounds.
7. The underlying series only: none of the video channel's fitted overlays.

## One thing to settle first: which dashboard

The request describes a Streamlit app (`app.py`, Plotly, dark theme, parquet with a CSV mirror). That is the earlier
version in `legacy/`, which the README says "is not used by the live dashboard". Everything since November has gone into
the live site (JavaScript and ECharts in `docs/`, a Python pipeline in `pipeline/`, published by GitHub Actions), and that
is what this plan designs for. If the owner means the Streamlit app, say so before Opus starts: the sources and rules
below still hold, the placements and code do not.

## Which of the twelve already exist

| # | Chart | On the live dashboard | Verdict |
|---|---|---|---|
| 2 | Recession probability vs unemployment | US → Economy → Recession watch, `recprob`: the yield-curve probability (the New York Fed's published formula applied to the 10-year less 3-month spread) with the Chauvet-Piger probability. Dated at the month the curve is read, so it is not shifted. No unemployment line and no 30% line | **Exists: skipped** |
| 6 | Chicago Fed NFCI vs fed funds | Liquidity → Credit, money & rates, `nfci`: NFCI with a zero line. No fed funds line | **Exists: skipped** |
| 11 | Corporate profits, % on a year | US → Economy → Profits, `pf_spx`: profits after tax (FRED `CP`), % on a year, against the S&P 500 | **Exists: skipped** |
| 1 | Basis-trade risk beside reserves ÷ GDP | Half: Liquidity → Fed & reserves, `scarcity`, draws reserves ÷ GDP with a 10–11% band. The hedge-fund series are new, and so are lines at exactly 10% and 8% | Build the new half |
| 5 | Margin debt ÷ GDP | Half: US → Equities, `us_margin`, draws margin debt ÷ M2 and ÷ currency. The GDP view was approved in Design plan 10 | Build as a view on that card |
| 12 | China M2 vs gold, % on a year | Gold yes, China M2 no | Build (see the source question) |
| 3, 4, 7, 8, 9, 10 | Easing breadth, real wages, shares ÷ bonds, gold cover, foreign holders, debt ÷ GDP | No | Build |

The skipped three differ from what was asked in the ways the table says. If the owner wants the missing line added to
an existing card (unemployment and a 30% line on `recprob`; the fed funds rate on `nfci`), that is a small change to
ask for separately; it is not in this plan.

## What the checks found (all run on 7 Dec 2026)

| # | Source checked | Result |
|---|---|---|
| 1 | OFR Hedge Fund Monitor API, `data.financialresearch.gov/hf/v1/series/timeseries?mnemonic=…` | **Live.** Quarterly, 31 Mar 2013 to 30 Jun 2026 (54 quarters), about five months behind. Qualifying hedge funds: long Treasury exposure `FPF-ASSETCLASS_LTREASURY_SUM` $2,362bn, short `FPF-ASSETCLASS_STREASURY_SUM` $1,498bn, repo borrowing `FPF-BORROW_REPO_SUM` $3,382bn |
| 3 | BIS policy rates, `stats.bis.org/api/v1/data/WS_CBPOL/M../all?format=csv&detail=dataonly` | **Live.** 49 central banks in the file, 38 reporting now (eleven ended: nine joined the euro, Croatia in 2022, Argentina stopped in Jun 2025). 20 banks from Feb 1985, 30 from Dec 1995. The share whose last move was a cut: 92% in Jun 2009, 12% in Dec 2022, 95% in Dec 2025, 50% in Oct 2026. **The latest month is incomplete**: 26 of 38 had reported November |
| 4 | FRED `CES0500000003`, `CPIAUCSL`, `USREC` | **Live.** Hourly earnings of all employees start in **March 2006**, so % on a year starts in March 2007 and the chart covers two recessions. That is the whole series, not a cut-down copy |
| 5 | FINRA debit balances (held), FRED `GDP` | **Live.** On quarter-ends only: 4.48% of GDP in Sep 2026, record 4.61% in Jun 2026, 3.00% in Mar 2000, 2.84% in Jun 2007, 3.76% in Sep 2021 |
| 7 | Yahoo `SPY`, `QQQ`, `TLT` | **Live.** `QQQ` is not in the store yet. `TLT` starts on 30 Jul 2002; the store starts in 2005 |
| 8 | FRED `BOGMBASE`; gold price | Base: **live**, monthly, Jan 1959 to Oct 2026. Gold: see "How far back a free gold price reaches" |
| 9 | Treasury TIC, `ticdata.treasury.gov/…/Documents/slt_table5.txt` and `mfhhis01.txt` | **Live**, with limits. The current table holds 13 months (to Sep 2026); the history file runs Mar 2000 to Dec 2025; they overlap. China, Japan and the total: from Mar 2000. India: from Jan 2002. **The UAE: only from Jan 2012** (before that it is inside "Oil exporters"). The UK's row changes definition (it included the Channel Islands and the Isle of Man in the early years), and the file marks a series break at each yearly survey. `mfh.txt`, the address most guides give, stopped in Jan 2023 |
| 10 | FRED `GFDEGDQ188S`, `DGS30` | **Live.** Debt: quarterly, 1966 to 2026 Q2 (121.2% of GDP). 30-year yield: daily from 15 Feb 1977 with no gap (5.42% on 3 Dec 2026); the store holds it from 2005 only |
| 12 | People's Bank of China statistics page; Eastmoney's money-supply table (the source `akshare` reads) | The central bank's own page answers with an anti-robot script: **can't** be read automatically. Eastmoney: **live**, monthly, Jan 2008 to Oct 2026, no gaps; its figures for Dec 2023 (9.7%), Dec 2020 (10.1%), Dec 2015 (13.3%) and Nov 2009 (29.74%) are the ones the central bank published, as far as they can be checked without the bank's own site. It is a third party repeating the official figures |
| – | FRED `BAMLC0A0CMEY` (asked, not to be built) | **Only the last three years**: 5 Dec 2023 to 3 Dec 2026. FRED's own note: "Starting in April 2026, this series will only include 3 years of observations." The same holds for every ICE BofA series; the dashboard already archives them daily and offers Moody's for the long view |

**How far back a free gold price reaches**

| Source | From | To (when checked) | Note |
|---|---|---|---|
| IMF primary commodity prices, `api.imf.org`, `G001.PGOLD.USD.M` | Jan 1992 | Oct 2026 | Monthly average of the London afternoon fix. Live, one address |
| World Bank "Pink Sheet", monthly | Jan 1960 | Dec 2025 and Dec 2024 at the two addresses found | The address changes with each edition; a current one was not found |
| Yahoo gold futures (the dashboard's `GOLD`) | Aug 2000 (2005 in the store) | Dec 2026 | Daily |
| FRED | – | – | No gold price since 2022 |

So a live, free monthly gold price reaches back to **January 1992**. One more fact matters for chart 8: the Treasury's
gold stock was not always 261.5 million ounces. It was about 264 million in 1980, 275 million in 1975 and far more in the
1960s, so a fixed 261.5 million is right to within 1% from 1980 and wrong before the mid-1970s. From 1992 the question
does not arise.

**China M2 against gold, measured.** With Eastmoney's M2 growth and the dashboard's gold price, % on a year, 2008 to
2026: the correlation is 0.00 in the same month and no higher than +0.03 at any lead up to 18 months. It was positive in
2008–2016 (+0.36 in the same month) and negative in 2017–2026 (−0.26). The chart can be built; it will not show a
stable link, and the card will say what it measures.

## Review of Design plan 10, Step 1, as Opus built it (commit `26720b1`)

**What is good.** Opus used the owner's leave to look at Bank Negara's data portal and found the KLIBOR fixing itself:
`klibor_daily.csv`, every business day from 3 January 2005. That is better than the plan (22 years, the real fixing,
under its own name). The interbank refill is built as designed and stops by itself. The structured-products ringgit
curve was left on the interbank rates, correctly, because changing it changes prices. Design check, search check
(85 of 85), click check on four pages and the structured-products model check all passed before the push.

**Findings for Opus to repair first (Step 0 below).**

1. **No fall-back on the BNM gauge (minor).** `CBS.BNM` now reads `MY_KLIBOR_*` only. The hedging card falls back to the
   interbank rate if KLIBOR is missing (`RG_MY3M`); the gauge does not. The first live run did read KLIBOR (see "As checked
   live"), and after that a failed read keeps the previous figures, so the gauge would only go empty if the data file were
   ever rebuilt from nothing. Give the gauge the same fall-back anyway, so the two cards behave alike.
2. **Stale words left behind.** `CLAUDE.md`, the Allocation bullet: "hedging cost = ringgit 3M interbank − US 3M bill …
   from Dec 2023" should read 3M KLIBOR, from 2005. `README.md` line 21 still says "BNM interbank" twice.
3. **Design plan 10 said one thing that is now wrong.** Its check 10 ("no current free feed for China's money supply was
   found") looked at FRED and the OECD only. A third-party feed exists (above). Its conclusion on the evidence is
   unchanged: no stable link to gold.
4. **Step 1's "thin days" rule is moot.** No card draws the interbank 3-month rate any more. Nothing to do; the refill is
   harmless and finishes in two more runs.
5. **For the owner to know.** To verify sources Opus added seven hosts to this environment's allowed list with the
   owner's approval (`data.financialresearch.gov`, `stats.bis.org`, `ticdata.treasury.gov`, `www.pbc.gov.cn`,
   `datacenter-web.eastmoney.com`, `thedocs.worldbank.org`, `data.bnm.gov.my`). The two YouTube hosts from the review are
   still there and no longer needed.
6. **Order of work.** The owner asked for the "which exist" report first. Opus had finished the checks but started Step 1
   before reporting. Step 1 was already approved, so nothing is wrong in the result; this plan carries the report.

## Design decisions that apply to every chart

- **Frequency is never bridged.** Where two series differ in frequency, the lower one sets the dates: a ratio is
  worked out only on dates both have (margin debt ÷ GDP on quarter-ends; gold cover monthly). The last months, where the
  slower series is not out, are not drawn.
- **The lead slider** (charts 3 and 12 only): one shared control, a range input in the card's tool row, "Shift: 0
  months", 0 to 24, starting at 0 every time the page loads (not stored, not in the link). Moving it shifts the first
  series forward and the note gives the correlation at that shift over the dates shown, worked out live. A shifted series
  carries `_src` so the card's date stays true. No lead button, no "best fit".
- **Breaks are drawn as breaks.** A documented break in a source (Treasury's yearly surveys, a definition change) is a
  gap in the line or a marker, never smoothed.
- **Each card's note says what the series is in the source's own terms**, its first date, and how late it runs.
- **Never the channel's name or wording**; no projections; no past-episode overlays on these cards.

## Step 0. Repairs from the review (one commit)

Findings 1 and 2 above. Check: with `MY_KLIBOR_3M` deleted from a local copy of `cbwatch.json`, Central banks → BNM
still draws (on the interbank rate, labelled as such). Design check, search check, click check `cbwatch`.

## The charts, in the owner's order (one commit each; stop after each)

### Chart 1. Hedge funds and Treasuries (`hf_basis`; Liquidity → Fed & reserves, beside `scarcity`)

- Data: `pipeline/stress.py` already reads OFR's stress index (`www.financialresearch.gov`); add a reader there for the
  three series above from the Hedge Fund Monitor API (a different host, `data.financialresearch.gov`), written to
  `stress.json` as `HF_UST_LONG`, `HF_UST_SHORT`, `HF_REPO` ($bn, quarterly). Keep the previous file on failure.
- Card: three lines, $bn: long Treasury exposure, short Treasury exposure, repo borrowing. Default range Max (2013).
  Note: the latest figures, the change on a year, each as a multiple of its 2013 level; then what they are (Form PF
  filings by qualifying hedge funds, quarterly, about five months late) and why they are read together (a fund that buys
  Treasuries, sells futures against them and funds the purchase in repo shows up in all three). It does not say how
  much of the total is that trade: the filings do not split it.
- `scarcity`: add two thin rules on the reserves ÷ GDP axis at 10% and 8%, labelled "10%" and "8%", beside the
  existing 10–11% band. The 10% line is the band's lower edge; the 8% line is the owner's reference level and the note
  says so.
- The two cards sit side by side (half width each). `kw`: 'basis trade', 'hedge funds', 'repo', 'form pf'.

### Chart 3. Central banks: how many are cutting (`cb_breadth`; Central banks → Policy monitor)

- Data: `pipeline/cbwatch.py`, BIS monthly policy rates for every central bank. Stored: `CB_CUT_SHARE` (%) and
  `CB_CUT_N` (banks counted), with the rule in the file's meta.
- The rule, printed on the card: each month, of the central banks that reported that month, the share whose most recent
  change in its policy rate was a cut. A bank enters once it has made one change. Euro members count one by one until
  1998 and as one bank from 1999. **A month is published only when at least 90% of the banks that reported three months
  earlier have reported it**, so the line stops at the last full month (October 2026 when checked) and the note names
  it and the count ("36 banks").
- Card: the share (left axis, 0 to 100%) against the ISM manufacturing index the dashboard already uses (`ISM_PMI`,
  right axis, with its 50 line). Default range from 1995 (30 banks). The lead slider, starting at 0.
- `kw`: 'easing breadth', 'rate cuts', 'global easing', 'central banks cutting'.

### Chart 4. Wages against prices (`us_realwage`; US → Economy → Growth & jobs)

- Data: `AHE` = FRED `CES0500000003` (monthly, from Mar 2006) in `pipeline/config.py`; CPI and `USREC` are held.
- Card: two lines, % on a year: hourly earnings and consumer prices. The gap between them shaded, one tint where wages
  are ahead and another where prices are. Recession bands as on the Sahm card. Default range Max (Mar 2007).
- Note: the gap now in points, how many months wages have been ahead or behind, and that the series covers all
  employees and starts in 2006, so the chart holds two recessions.

### Chart 5. Margin debt ÷ GDP (view on `us_margin`; US → Equities) — replaces Design plan 10, Step 4, first bullet

- A second toggle on the existing card: "vs money" (as now) · "vs GDP". The GDP view draws one line: FINRA debit
  balances at each quarter-end ÷ that quarter's nominal GDP, %. **Quarterly points only**; the months after the last
  published quarter are not drawn, and the note says which month is the latest ("to Sep 2026"). No S&P 500 line (the
  owner asked for the series only). Title becomes "Margin debt vs money and GDP".
- Note, from the data: the latest figure, the record and its quarter, and the figures at the quarter-ends nearest the
  2000, 2007 and 2021 market peaks.

### Chart 7. Shares against long bonds (`ss_ratio`; Regime & Leading → Market signals)

- Data: add `QQQ` to `YAHOO` (`pipeline/config.py`); `SPY` and `TLT` are held. Adjusted closes, so dividends and
  coupons are in.
- Card: two lines, SPY ÷ TLT and QQQ ÷ TLT, each set to 100 at the start of the range shown. Under the chart a small
  table: each ratio's change over 1 month (21 trading days) and 3 months (63). Default range 3Y. No lead, no signal.
- Note: which side has been ahead over each window, in plain words ("shares ahead of long Treasuries by 6.2% over three
  months"). `kw`: 'flight to safety', 'stocks vs bonds', 'spy tlt', 'risk on risk off'.
- This sub-tab then holds three cards, which the layout rules ask for.

### Chart 8. Gold cover of the monetary base (`gold_base`; Markets → Gold)

- Data: `GOLD_IMF` = IMF `G001.PGOLD.USD.M` (monthly average, from Jan 1992), read from `api.imf.org` the way
  `pipeline/banks.py` already reads the IMF (address
  `…/sdmx/2.1/data/IMF.RES,PCPS/G001.PGOLD.USD.M`, CSV); `MBASE` = FRED `BOGMBASE` ($bn, monthly) in `pipeline/config.py`.
- Card: one line, 261.5 million ounces × the month's average gold price ÷ the monetary base, %, monthly from
  **Jan 1992**, with a dashed rule at the average of the line since 1992, labelled with its value and "average since
  1992". The latest month is the latest both series have.
- Note: the latest figure against that average; what it is (the market value of the Treasury's gold as a share of
  currency in circulation plus bank reserves); that 261.5 million ounces is the stock since the early 2000s and has
  been within 1% of it since 1980. It is not a statement about convertibility.
- **A stop for the owner (rule 3)**: the long-run average the owner has in mind may be the one that includes 1980. The
  only free price that reaches it stops in Dec 2025 at the addresses found, and the gold stock was different before
  1980. This plan builds from 1992 on one live source. If the owner wants 1960 onwards, that needs a current address for
  the World Bank file and the Treasury's own history of ounces: say so and Opus checks both before building.

### Chart 9. Who holds Treasuries abroad (`us_holders`; US → Economy → Public finances, a new sub-tab)

- Data: a small reader in `pipeline/leads.py` for Treasury's two tables: `mfhhis01.txt` (history) and `slt_table5.txt`
  (the latest 13 months), archived to `archive/tic_holders.csv` each run because the current table keeps 13 months
  only. Series `TIC_CN`, `TIC_JP`, `TIC_UK`, `TIC_IN`, `TIC_AE`, `TIC_TOTAL`, $bn, monthly. Where the two tables give
  the same month, the current table wins (it carries revisions).
- Card (wide): six lines, $bn. "Countries" (default: the five, left axis) · "Total". Each line starts where its own
  row starts: China, Japan, the UK and the total in Mar 2000, India in Jan 2002, **the UAE in Jan 2012**. The yearly
  survey breaks the file marks are drawn as small gaps. Default range 10Y.
- Note: the latest month and each holder's change on a year; that holdings are recorded where they are held in custody,
  so London and Brussels hold for others; that the UAE was reported inside "Oil exporters" before 2012 and the line
  cannot go further back.
- **A stop for the owner (rule 3)**: the UAE line is cut short at 2012 by the source. The plan draws it from 2012 and
  says so. If that is not acceptable, the chart is built without the UAE or not at all: the owner's call before Opus
  starts chart 9.
- This card opens the new sub-tab. It replaces the "Who holds the federal debt" card of Design plan 10, Step 2; that
  card's foreign, Federal Reserve and other split (FRED) becomes this card's third view, "By type".

### Chart 10. Federal debt and the long yield (`us_debt`; same sub-tab)

- Data: `US_DEBT_GDP` = FRED `GFDEGDQ188S` (quarterly, 1966); `UST30Y_LONG` = FRED `DGS30` from 15 Feb 1977, kept as
  monthly averages (the daily `UST30Y` in the store starts in 2005 and is left alone).
- Card: debt as % of GDP (left, quarterly) and the 30-year yield (right, monthly average), two axes, from 1977. No
  lead, no fitted line. Note: both latest figures and their dates, and each one's level ten and twenty years ago.
- This replaces the "Federal debt and deficit" card of Design plan 10, Step 2. Debt held by the public and the deficit
  become its second view ("Held by public · deficit"), as that plan described.

### Chart 12. China M2 and gold (`gold_cn`; Markets → Gold, beside "Gold vs the real yield" and "Gold vs the US dollar")

- **The source question first (rule 2, and `CLAUDE.md`'s "public data only")**: the central bank's own page cannot be
  read by a program. The feed that works is a financial website's table of the official figures, the one the owner
  named ("akshare or similar"). It is free and matches the official numbers, but it is not the publisher and has no
  terms for programs. The plan uses it only if the owner confirms (decision 4), names it as the source on the card, and
  archives every reading (`archive/cn_m2.csv`) so a refusal later loses nothing. It must also be seen to answer from
  GitHub's servers on the first run; if it refuses them, this chart is a "can't".
- Card: China M2, % on a year (as published) and the gold price, % on a year, two axes, from Jan 2008. The lead
  slider, starting at 0. Note: the correlation at the chosen shift over the dates shown, and the plain finding that the
  link was positive before 2017 and negative since.
- With chart 8 this makes seven cards on Markets → Gold. If the sub-tab then measures more than 2,300 px, this card
  goes to China → Economy instead (it has three cards).

## After the twelve: the rest of Design plan 10 (already approved; one commit each)

- **Step A. The federal interest bill** (`us_int`, as in Design plan 10, Step 2): the third card of the Public
  finances sub-tab, with the sub-tab's tiles.
- **Step B. The Playbook event and the two Lead-lag pairs** (Design plan 10, Step 4, second and third bullets). These
  are measured live by the pages they sit on, so rule 4 is met.
- **Step C. "Look-alikes"** (Design plan 10, Step 3). **To be confirmed again by the owner**: it was approved with the
  defaults, but rule 7 above ("not their fitted overlays") reads against it. Its purpose is to test such overlays and
  print their record (on the S&P 500 they called the next year's direction 54% of the time; the market simply rose 71%
  of the time). Default here: build it last, and only if the owner says yes again.
- **Step D. Guardrails and notes**: `CLAUDE.md` (the seven rules above as standing rules for cards built from outside
  chart ideas; each new series and reader; the lead slider), search-check pairs for every new card, the full click
  check before the last push, `docs/find.json`.

## Checks before every push (each chart)

`node tools/design-check.js` (height of the sub-tab touched, tiles, no lone card), `node tools/search-check.js`,
`node tools/click-check.js <page>` (comma-separated pages; the slider must move the line), and for each new reader a
run against the live source with the first and last dates printed. After the push: the series is on the live site, the
card draws, and its "Data to" date is right. Then stop and show the owner.

## Decisions for the owner (defaults in brackets)

1. **Which dashboard**: the live site, not the Streamlit app in `legacy/`? [The live site]
2. **Chart 8, gold cover**: from 1992 on the IMF's price, with the average since 1992? [Yes]
3. **Chart 9, foreign holders**: draw the UAE from 2012, where its row starts? [Yes]
4. **Chart 12, China M2**: use the financial website's table of the official figures, named as the source? [Yes, as the
   owner's brief allows; "can't" if it refuses GitHub's servers]
5. **Chart 4, real wages**: the all-employees series from 2006, as asked? [Yes]
6. **"Look-alikes"**: still wanted, given rule 7? [Yes, built last]
7. **The two YouTube hosts** on the environment's allowed list: remove them? [Yes]

## Do not change

- The three existing cards that were skipped (`recprob`, `nfci`, `pf_spx`).
- The `scarcity` card's 10–11% band and its second ratio.
- Signals and their records. None of these charts becomes a signal rule.
- The structured-products ringgit curve (interbank rates).

## As checked live (Design plan 10, Step 1; 7 Dec 2026, 15:02 UTC data run)

- Bank Negara's portal answers GitHub's servers: `MY_KLIBOR_1M/3M/6M` are on the live site, 3 Jan 2005 to 7 Dec 2026,
  5,635 days each; 3-month KLIBOR 3.75%.
- The interbank refill ran: `MY_IB_ON` now starts on 1 Aug 2020 (`ib_from` 2020-08); two more runs reach June 2015.
- Central banks → BNM reads "3M KLIBOR now +100bp, normal +44bp" with no script errors; Allocation → In ringgit: hedging
  costs about 0.59% a year (KLIBOR 3.75% against the US 3-month bill 4.34%), and the line runs from 2005.
- Data health: 1,119 of 1,123 series live.

## As built

**Step 0 (7 Dec 2026, commit `dc4a494`).** `cbPrep` swaps the BNM gauge to the interbank rates (`CB_BNM_IB`) when KLIBOR is
missing and retitles the spread card; `cbStats` calls `cbPrep` so the Policy monitor, the Weekly brief and the Evidence board
get the same switch. Checked by deleting KLIBOR from a local data copy: Central banks → BNM drew "3M interbank − OPR" and the
hedging card ran from 2020. `CLAUDE.md` (Allocation) and `README.md` no longer call these interbank.

**Chart 1 (7 Dec 2026).** Built as designed, with one correction to the plan: the hedge-fund series are stored in
`derived.json` (where the stress module's series go, beside the OFR stress index), not `stress.json` (which holds the
panel's summary). The Liquidity page renders a fixed list of its cards, so `hf_basis` was added to it. Q2 2026: long
Treasury exposure $2.36tn (+2.9% on a year), short $1.50tn (−7.6%), repo borrowing $3.38tn (+8.3%); 3.8, 5.2 and 5.7 times
their Q1 2013 levels. Reserves are 9.0% of GDP, between the 10% and 8% rules. Design check, search check (86 of 86) and
click check (Liquidity, Central banks) passed.

**Chart 3 (8 Dec 2026).** Built as designed. BIS file: 49 banks; the share starts in Nov 1951 (the month 10 banks had moved)
and the card shows it from 1995. The completeness rule needed one refinement the plan did not spell out: it compares a month's
reporters with the banks *still reporting* (a bank silent for more than six months, such as Argentina since Jun 2025, is not
waited for); comparing with three months earlier, as first written, would have hidden Jan 1999, when eight euro members
stopped and the euro area started. October 2026 is the last full month: 50% of 36 banks had cut at their last move; November
has 26 of 38. The lead slider is a new `makeCard` option (`shift`), reset to 0 each visit and not in the link. Correlation with
the ISM over 1995–2026, as the note works it out: 0.06 with no shift, 0.34 at 3 months, 0.53 at 6, 0.61 at 9 and 12, 0.40 at 18.
**Also fixed, outside the chart**: the Weekly brief measured 1,506px (cap 1,500) on the live site with this week's data, before
any chart 3 change: its week ahead had eight events on four days. The list now stops at 11 rows counting the day headings
(`WK_CAL_ROWS`), and the scoreboard note fits one line: 1,482px. Design check, search check (87 of 87) and click check
(Central banks, Weekly brief) passed.

**Chart 4 (8 Dec 2026).** Built as designed: `AHE` (FRED `CES0500000003`, Mar 2006 to Nov 2026, 249 months) added to the FRED
list; the card sits full width after "Real retail sales" so the six existing cards keep their pairs. The shaded gap is three
stacked series (the lower line, then the gap in whichever colour leads), stacked across zero so the 2009 months, when CPI fell
below zero, shade correctly. October 2026: earnings +3.2%, CPI +4.1%, wages behind by 0.9 points for the seventh month in a row
(since April 2026); over 2007–2026 prices were furthest ahead in June 2022, by 3.6 points. The note says that the 2020 jump in
average earnings came from lower-paid jobs being lost first. Design check, search check (88 of 88) and click check (US) passed.

**Chart 5 (8 Dec 2026).** Built as designed, as a second toggle ("vs money" · "vs GDP") beside "FINRA monthly · Fed quarterly",
which still chooses the margin figure in the GDP view. Card title "Margin debt vs money and GDP". FINRA ÷ GDP: 119 quarter-ends
from Q1 1997 to Q3 2026; 4.48% in Q3 2026, below the record 4.61% in Q2 2026; 3.00% in Q1 2000, 2.47% in Q3 2007, 3.67% in
Q4 2021 (the quarter-ends nearest the S&P 500 highs). Fed ÷ GDP: 2.28% in Q2 2026, below its record 2.64% in Q1 2000. October's
FINRA figure is not drawn until Q4 GDP is out, and the note says so; the card is dated by the quarters drawn ("Data to Q3 2026").
Design check, search check (89 of 89) and click check (US) passed.

**Chart 7 (8 Dec 2026).** Built as designed, with one change of place: Market signals also holds the two canary cards that
`leads.js` adds, so a full-width card made the sub-tab 2,342px (over 2,300). The card is half width and placed after the canaries,
beside "Canary vs what it leads" (which sat alone): 1,890px. `QQQ` (Yahoo, Jan 2005 on) added to `YAHOO`; SPY and TLT were held as
adjusted closes. Three months to 7 Dec 2026: SPY ÷ TLT −4.6%, QQQ ÷ TLT −8.1% (long Treasuries did better); one month: SPY ÷ TLT
0.0%. Design check, search check (90 of 90) and click check (Regime & Leading) passed.

**Chart 8 (8 Dec 2026).** Built as designed. `GOLD_IMF` (IMF PCPS, Jan 1992 to Oct 2026, read as SDMX XML like the bank
indicators) in `derived.json`; `MBASE` (FRED `BOGMBASE`) in the FRED list. October 2026: 19.6% (gold $4,102 an ounce, base $5.46tn),
against an average of 15.0% since 1992; high 30.4% (Mar 2008), low 7.1% (Nov 2015). Gold sub-tab 1,962px. Design check, search check
(91 of 91) and click check (Markets) passed.

**Chart 9 (8 Dec 2026).** Built as designed, titled "Who holds US Treasuries" because the third view covers holders at home too.
`tic_holders` (in `leads.py`, archived to `archive/tic_holders.csv`) read 1,684 figures from the history file and 78 from the current
table; the two agree where they overlap except for revisions of 0.1 to 1.0 ($bn) in Sep–Dec 2025, where the current table wins.
September 2026: Japan $1,063bn (−10.6% on a year), the UK $986bn (+14.3%), China $564bn (−19.4%), India $228bn (+12.6%), the UAE
$108bn (+4.6%); all foreign holders $9.24tn. The eleven survey breaks are drawn as gaps; the UK line drops at most of them (the
surveys found less held in London than the monthly reports), which the gaps make plain rather than hide. By type (Q1 2026, the last
quarter every part has): debt held by the public 98.6% of GDP, of which foreign 29.3% of GDP (30%), the Federal Reserve 14.7%
(15%), everyone else 54.6% (55%). Design check, search check (92 of 92) and click check (US) passed.

**Chart 10 (8 Dec 2026).** Built as designed, with one thing the plan did not foresee: FRED notes that the 30-year series was
discontinued from 18 Feb 2002 to 9 Feb 2006, yet it carries figures for those years, and the Treasury's own yield curve for them has
no 30-year column. Under rule 3 those months (Feb 2002 to Feb 2006) are not drawn and the note says why. The 30-year line is FRED
`GS30`, the Fed's monthly average of `DGS30` (checked: within 0.015 points of the average of the daily figures in every month).
Q2 2026: total federal debt 121.2% of GDP (103.6% ten years earlier, 61.2% twenty); November 2026: the 30-year yield 5.34% (2.86%,
4.69%). Second view: debt held by the public 97.4% of GDP (Q2 2026); the deficit over the four quarters to Q3 2026 6.2% of GDP
(3.2% ten years earlier); the statement's October figure waits for Q4 GDP. Design check, search check (93 of 93) and click check
(US) passed.

**Chart 12 (8 Dec 2026).** Built as designed. Eastmoney's table answered from this session with every month from Jan 2008 to Oct 2026
(226 months, none missing) and matched the bank's published growth rates where checked (Dec 2008 17.82%, Nov 2009 29.74%, Dec 2016
11.3%, Dec 2019 8.7%, Dec 2020 10.1%, Dec 2023 9.7%, Dec 2024 7.3%). It must still be seen to answer from GitHub's servers on the
first run (rule 2); the archive (`archive/cn_m2.csv`, committed with the code) keeps the card drawn if it later refuses. `CN_M2_YOY` is
in `derived.json`, beside `GOLD_IMF`. The card is half width after "Gold vs the US dollar", so the Gold sub-tab keeps its rows:
2,040px. Correlation of M2 growth with gold's change on a year, 2009–2026, as the note works it out: −0.05 with no shift (+0.37 for
2009–2016, −0.27 from 2017); at 6 months 0.02 (+0.62, −0.40); at 12 months −0.01 (+0.61, −0.47). Design check, search check (94 of 94)
and click check (Markets) passed.

**Step A (8 Dec 2026).** Built as Design plan 10 described, with one change of name: BEA's interest payments (A091RC1Q027SBEA) also
count interest the Treasury pays federal employees' pension funds and interest imputed on those plans' underfunding (BEA NIPA
handbook, chapter 14; CBO's primer on the NIPA projections), which the budget nets out. So interest ÷ debt held by the public runs
above the average rate on Treasury securities (about 11% in 1970, when Treasury rates were about 7%). The right axis is labelled as
that ratio, not "the average rate paid", and the note says to read its moves, not its level. Q3 2026: interest 4.0% of GDP (highest
since Q4 2025; record 5.0% in Q1 1991), 21.8% of current receipts; ratio 4.04% in Q2 2026. Tiles: Interest bill (% GDP), Interest ÷
revenue, Debt held by public, Deficit 12M, Foreign-held share. Public finances: 1,659px. Design check, search check (95 of 95) and
click check (US) passed.

**Step B (8 Dec 2026).** Built as Design plan 10 described. `AAA_YLD` (FRED `AAA`, monthly from 1959) added. The event on monthly data
finds eight months: Apr 1968, Nov 1979, Sep 1987, Aug 1994, Oct 1999, Jun 2004, Sep 2013, Mar 2023 (planning had found 1979, 1994,
1999, 2004 and 2013 on quarterly data). The Playbook shows the S&P 500 a median +17.3% twelve months later, up after 88% of them; the
card says these are few events, each different. The two Lead-lag pairs, as the page measures them on 8 Dec 2026: Korean shares → US
shares +0.50 in the same month (the scan's largest is −0.52 at 18 months, which the table reports as it finds it); real incomes → Fed
funds rate +0.38 in the same month, +0.39 at one month. **Also fixed**: the click check's lead test (added 1 Dec, after the last full
run) failed on Correlation → Lead-lag before this step, because that chart kept its lead in `state.ll.lag` and ignored its toggle's
own key. The key now follows the lead (`syncLLSeg`), a change to it is applied on render, and "Best lead" says "No lead found" when
the best shift is none; the click check reads that title on a card's first toggle as it already did on a second. Design check, search
check (96 of 96) and click check (Regime & Leading, Correlation) passed.

**Step C (8 Dec 2026).** "Look-alikes: then and now" built as Design plan 10, Step 3 described, below the Playbook cards (the owner's
"Go for the rest", given twice on 8 Dec 2026, was taken as the second yes this plan asked for). The series picker and the window sit
in the header; "Also show" sits under it. Its record, as the note works it out (8 Dec 2026, tests every third month once 20 years of
history are behind them): S&P 500 since 1892–1894, 12 · 24 · 36 months: the look-alikes got the next year's direction right 52%, 57%
and 54% of the time, against the index simply rising 67–68% of the time, correlation about +0.07 at 24 months (planning, starting in
1921, found 54%, 71% and +0.01). Dollar 42–49% against 50–51%; oil 51–53% against 51–52%; fed funds 49–57% against 48–49%; CPI
inflation 49% against 52%. Nasdaq 100: 60 tests at 12 months (87% against 90%), "too short a history to say" at 24 and 36.
Windows to past highs, S&P 500 at 24 months: 2007 ranks 117th of 1,824, 2000 148th, 1973 234th, 2021 315th, 1987 1,119th, 1929 1,145th.
Playbook: 1,979px.
**Also fixed**: `yoyOf` counted 12 rows back, not 12 months. US CPI has no October 2025 (never published), so every CPI "% on a year"
from November 2025 to October 2026 was a 13-month change. It now matches by date and leaves a gap. Chart 4's figures above were
read before the fix: it now reads September 2026, earnings +3.2%, prices +3.7%, wages behind by 0.5 points for six months (since
April 2026). The same row counting in the pipeline (`shift(12)`, signals and composites) is left for a separate task, because it
changes signal records. Design check, search check (97 of 97) and click check (Regime & Leading) passed.

**Step D (8 Dec 2026).** `CLAUDE.md`: Design plans 10 and 11 marked built; the owner's seven rules kept as standing rules for any card
built from an outside chart idea ("Cards from outside chart ideas", in the data section); the video channel added to the list of
what is never shown. Search pairs for 'us debt' and 'interest bill' (99 of 99 pass). The full click check before the last push:
890 controls (721 presses), 4,600 date-range, menu and focus presses, no script errors, every control does something. Live check
after the last publish run: all thirteen new or changed cards draw on the site with their dates (hedge funds Q2 2026, central banks
Oct 2026, wages vs prices Sep 2026 for prices, margin debt Oct 2026, shares vs long Treasuries 7 Dec 2026, gold cover and China M2
Oct 2026, foreign holders Sep 2026, federal debt Q2 2026 and Nov 2026, interest bill Q3 2026, Look-alikes Dec 2026), no script errors.
