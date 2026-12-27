# Design plan 13: commodity futures that change contract, and currencies dated a day late

**Status (9 Dec 2026): approved by the owner ("Go with the defaults": all six decisions as recommended). Opus builds one
commit per step, Steps 0 to 5, as a sub-agent of the planning session; Fable reviews each step before it is pushed.**
`CLAUDE.md` rules still apply. No new page and no new card: two faults in the data under figures the dashboard already shows.

## What the owner asked (9 Dec 2026)

"Go ahead and write the plan for the two data faults" (found in Fable's review of the first Weekly brief):

1. The weekly change of a front-month commodity future spans the day its contract changes.
2. Yahoo's currency figures are dated about a day late.

## Short answers

- **Futures.** Worse than one week of Brent. Six commodity rows follow Yahoo's "front month" symbol, and each jumps on the
  day Yahoo moves it to the next contract. Natural gas showed **+2.3%** for the week to 27 Nov when its contract fell
  **6.9%**. Yahoo moved Brent again **today**, three weeks early: the dashboard will show about −2.4% for a day on which the
  contract rose. The fix: the pipeline follows the dated contract itself, records every change of contract, and short
  changes (one day to three months) are worked out on one contract, with a small "roll" tag where the quoted figure differs.
- **Currencies.** Since about 2010, the value Yahoo stamps with a date is the price at the **start** of that day (midnight
  in London), not the close. For the ringgit, that is the previous day's Kuala Lumpur close. The fix: put each value on the
  day it belongs to, and take USD/MYR from **Bank Negara's own 5pm rate**, which is the Kuala Lumpur close the local press
  reports, from 2005.
- Both are fixes to dates and arithmetic. No series is filled in, estimated or replaced by a stand-in. What cannot be
  rebuilt (past contract changes, iron ore) is said plainly below.

## What the checks found (all run on 9 Dec 2026)

### 1. Futures: the front-month symbol changes contract

The dashboard reads Yahoo's continuous symbols (`BZ=F`, `CL=F`, `GC=F`, `SI=F`, `HG=F`, `NG=F`, `TIO=F`). Each is whatever
contract Yahoo calls the front. Matching each symbol's daily closes against Yahoo's dated contracts (`BZG27.NYM` …) shows
when it changed and how far the new contract stood from the old one the day before (the "gap"):

| Row | Latest changes of contract | Gap |
|---|---|---|
| Brent (`BZ=F`) | 1 Dec, January → February (the January contract expired 30 Nov) | **−5.46%** |
| | 9 Dec, February → March, three weeks before the February contract expires (read during the day) | **−2.66%** |
| WTI (`CL=F`) | 23 Nov, December → January | −0.68% |
| Gold (`GC=F`) | 30 Nov, December → February | +0.79% |
| Silver (`SI=F`) | 25 Nov, into December; 9 Dec, December → March (read during the day) | +0.05%; +0.95% |
| Copper (`HG=F`) | 27 Nov, into December; 9 Dec, December → March (read during the day) | +0.08%; +1.42% |
| US natural gas (`NG=F`) | 27 Nov, December → January | **+11.90%** |
| Iron ore (`TIO=F`) | Yahoo lists no dated contracts for it | cannot be checked |

What that did to figures on the site:

| Figure | The dashboard showed | The contract itself |
|---|---|---|
| Brent, week to 4 Dec | −4.0% | **+0.9%** (February: 90.84 → 91.63) |
| Brent, Tuesday 1 Dec | −0.9% | **+4.8%** (Iran's Hormuz mine claims) |
| Gold, week to 4 Dec | +3.9% | +3.1% (February: 3,668.5 → 3,783.3) |
| US natural gas, week to 27 Nov | +2.3% | **−6.9%** (January: 3.748 → 3.491) |
| US natural gas, Friday 27 Nov | +6.8% | −4.6% |
| Brent, today (9 Dec, at 13:30 UTC) | 88.53, −2.4% on the day | February 90.94, +0.2% |

- **Yahoo's symbol is not stable near a change.** On 9 Dec `BZ=F` read as the March contract at 08:34 UTC (the oil-curve
  run), as February later that morning, and as March again at 13:30. The dashboard's Brent level moved $2.40 between
  readings with no trade behind it.
- **Where the fault shows**: the Weekly brief and its Scoreboard, Markets → Performance (every short column), Markets →
  Commodities (scorecard), "What moved" and "Most unusual moves" (their weekly figures carry the gap: natural gas read +2.3% for a
  week its contract fell 6.9%; *corrected 9 Dec: on the weekly measure that week did not rank as unusual*), and the
  oil-curve card, which picks its front contract by matching live quotes (it matched March on 9 Dec).
- **Signals**: `signals.py` reads Brent (7 mentions), copper (11), gold (9) and silver (1), on its month-end grid. Monthly
  levels and 3- to 12-month changes carry the gaps too, as every published front-month series does.
- **What data exists.** While a contract is listed, Yahoo gives about two years of its daily closes (503 days). **Expired
  contracts are removed within days**: `BZF27` (expired 30 Nov) was gone on 9 Dec. So past gaps cannot be rebuilt from
  Yahoo; they can only be recorded from now on.
- **Convention.** News wires quote front month to front month across an expiry ("Brent fell about 4% on the week" was a
  wire's figure for the week to 4 Dec). So both numbers are real: one is what was quoted, the other is what the price of
  a barrel for February did. The page must show the second for short periods and say when the two differ.

### 2. Currencies: the date is the start of the day

Yahoo's daily bar for a currency pair (`MYR=X`, `EURUSD=X` …) is stamped 00:00 London. For every completed bar its open
and close are nearly the same number, and hourly quotes show when that number traded:

| Yahoo's value dated | Value | When it traded |
|---|---|---|
| USD/MYR, Wed 2 Dec | 4.1325 | Tuesday, 10:00–11:00 UTC (Tuesday's Kuala Lumpur close) |
| USD/MYR, Mon 7 Dec | 4.1855 | Friday, 15:00–22:00 UTC |
| EUR/USD, Fri 4 Dec | 1.0813 | Thursday 17:00 UTC to Friday 05:00 UTC |
| any pair, today's bar | the live quote | now (the only bar whose date is right) |

Against the ECB's daily reference rates, the share of days on which Yahoo's value is nearer the **day before** than the
same day, and the mean gaps (same day / day before, %):

| Pair | 2005–09 | 2010–14 | 2015–19 | 2020–23 | 2024–26 |
|---|---|---|---|---|---|
| USD/MYR | 34% (0.20 / 0.32) | 28% (0.24 / 0.41) | 45% (0.25 / 0.36) | **79%** (0.23 / 0.07) | **77%** (0.26 / 0.09) |
| USD/CNY | 44% (0.13 / 0.15) | 57% (0.16 / 0.14) | 67% (0.18 / 0.10) | 69% (0.21 / 0.11) | 73% (0.16 / 0.09) |
| USD/KRW | 35% (0.69 / 0.92) | 58% (0.47 / 0.38) | 61% (0.36 / 0.26) | 60% (0.37 / 0.26) | 65% (0.40 / 0.26) |
| EUR/USD | 32% (0.38 / 0.63) | 47% (0.31 / 0.36) | 46% (0.25 / 0.29) | 45% (0.25 / 0.27) | 46% (0.20 / 0.23) |
| USD/JPY | 31% (0.38 / 0.65) | 50% (0.30 / 0.32) | 46% (0.26 / 0.28) | 50% (0.27 / 0.27) | 53% (0.30 / 0.28) |
| USD/SGD | 30% (0.15 / 0.28) | 53% (0.19 / 0.18) | 53% (0.17 / 0.16) | 54% (0.16 / 0.15) | 55% (0.14 / 0.13) |

How to read it: to 2009 Yahoo's value was an end-of-day figure (clearly nearer the same day). From about 2010 the two gaps
are equal for pairs that trade round the clock, which is what a price taken at midnight London looks like against a fix
set at 14:15 in Frankfurt; and for currencies with a local session (ringgit, yuan, won) the value sits on the previous
day's close. The break is not the same year for every pair (the ringgit's is nearer 2020), so it is found pair by pair.

- **The week to 4 Dec, USD/MYR**: the dashboard had 4.1672, +1.3%. Bank Negara's 5pm rate: 4.1225 on 27 Nov, **4.1845** on
  4 Dec, **+1.5%**. The dashboard's "Friday" was Thursday's close (Bank Negara, Thursday 5pm: 4.1725).
- **Affected**: the 15 pairs read from Yahoo (`EURUSD`, `USDJPY`, `USDCNY`, `AUDUSD`, `USDSGD`, `USDMYR`, `USDKRW`,
  `USDINR`, `USDBRL`, `GBPUSD`, `USDHKD`, `USDTWD`, `USDIDR`, `USDTHB`, `USDPHP`). **Not** the Dollar Index (`DX-Y.NYB`):
  it is an exchange's index with ordinary daily bars, and its closes agree with the reports.
- **Where it shows**: every currency figure for "today", a week or a month; the brief; Asia focus; the Malaysia and other
  currency cards; Allocation → In ringgit and the allocator's weekly conversion (each week's "closing rate" is Thursday's);
  every correlation between a currency and anything else on daily or weekly changes (the two sides are a day apart);
  `signals.py` (USD/MYR 11 mentions, EUR/USD 5, AUD/USD 5).
- **Bank Negara's rates** (its API, already used by the dashboard): the **5pm interbank rate** (buying, selling, middle)
  for every business day from 2005, published about 17:08 the same day; and the 3:30pm USD/MYR reference rate from August
  2016. One call returns a month (264 calls for the history, at the API's pace of one every 3.5 seconds: 15 minutes, once).
  Bank Negara's open data portal has no file of them (seven likely names tried).

## Part A. Futures: one contract at a time

### In the pipeline (`pipeline/futures.py`, new; the oil-curve reader uses it too)

1. **A registry**, one line a row: `BRENT` (`BZ`, `.NYM`), `WTI` (`CL`, `.NYM`), `GOLD` (`GC`, `.CMX`), `SILVER` (`SI`,
   `.CMX`), `COPPER` (`HG`, `.CMX`), `NATGAS` (`NG`, `.NYM`). `IRONORE` has no dated contracts on Yahoo: it stays as it
   is and says so (below).
2. **The front contract is found on completed days only**: for each completed trading day, the dated contract whose close
   equals the continuous symbol's that day (to 0.03%), among the contracts of this month and the seven after. Never from a
   live quote. *(Amended 9 Dec: "a contract once left is never returned to" was dropped. The front is simply what the data
   show day by day, with no memory to go wrong; a move back would be recorded like any other change.)* If nothing matches on
   the last completed day, the last matched contract stays and Data health shows a line after three such days.
3. **The row's series** keeps its values as quoted (front month) on every completed day, so charts and levels do not
   change. Its live point comes from the front contract's own quote, not from the continuous symbol, so the level no longer
   flips between contracts during a day.
4. **Every change of contract is recorded** in `archive/futures_rolls.csv` (row, date, from, to, both closes on the day
   before, the gap in %) when a run first sees it, never rewritten, and carried on the series as `rolls`. The file starts
   with the six changes `tools/roll-check.py` found on completed days (23 Nov to 1 Dec 2026). Earlier changes are not in it
   and are not guessed.
5. **A companion series** for each row: the contract matched on the last completed day, with its own daily closes for the
   two years Yahoo gives (`BRENT_C` …, marked `aux` like `USDMYR_YH`: never listed as a market), and the contract's name
   and delivery month on it.

### On the page

- **One helper** for a change over a window. For a futures row and a window of three months or less that the companion
  covers, the figure is the companion's own change: one contract, like for like, by construction. Everything that shows a
  short change uses it: the brief's rows and the Scoreboard (`wkChange`), Markets → Performance (1D, 1W, 1M, 3M), the
  Commodities scorecard, "What moved", and "Most unusual moves" (so a change of contract is never an unusual move).
  Without a companion (an older data file, iron ore) the figure is the quoted one, as today.
- **A "roll" tag** beside the row's name, like the day tag on the brief, wherever the figure shown differs from the quoted
  one by more than 0.1 point. On hover: "Like for like, the February 2027 contract (BZG27): +0.9%. As quoted, front month
  to front month: −4.0%", and, when a recorded change of contract falls inside the window, "the contract changed on 1 Dec".
  *(Amended 9 Dec: the tag follows the figures themselves, not the record of changes, which only starts in late November
  2026.)*
- **Longer windows** (6 months, YTD, 1 year) and **the charts** stay front month as quoted: that is the figure everyone
  quotes ("Brent is up 50% this year"), and no single contract has the history. The hover says how many recorded changes
  of contract the window holds. (Decision 1.)
- **Notes under the commodity cards** say the line is the front-month contract and name the last change and its gap.
- **Unusual moves: the history.** The size of a week's move is judged against five years of weekly changes of the quoted
  series, which hold past gaps (natural gas's every winter). Weeks holding a **recorded** change are left out from now on;
  earlier ones cannot be identified from data and stay. Said in the card's "How to read".
- **Iron ore**: unchanged; its hover says "front month as quoted; changes of contract cannot be checked for this series".

### Signals

Not changed, and no record should move: the series' completed values stay as they are. Opus lists every rule that reads a
futures row with a window of three months or less and reports it; changing a rule changes its track record, so that would
be a separate decision.

### The brief's tools

`brief-facts.js` reads the changes of contract from the page (`meta.rolls`) instead of working them out itself;
`brief-check.js` keeps its rule (a line about a row whose week held a change must explain the like-for-like move). Rule 9
in `WRITER.md` loses its note requirement: the page's tag now says it.

## Part B. Currencies: each value on its own day

### In the pipeline (`fetch.py`)

1. **Find where each pair's dates go wrong, from the data.** *(Amended 9 Dec after Step 0: the first rule here, "a bar
   whose open and close agree is a start-of-day value", gave a clean break for only five pairs, though the reference rates
   show all are late; see "As built".)* The break is found against an official daily rate: the ECB's reference rate (the
   Federal Reserve's H.10 rate from FRED's public file for the Taiwan dollar, which the ECB stopped in 2020). For each day
   take the gap to the rate that a late date would match less the gap to the rate a right date would match (pairs with a
   local session: same day less day before; pairs that trade round the clock: day after less day before). Its running sum
   falls while dates are right and rises once they are late: **the break is its lowest point, and re-dating starts with
   the first bar stamped after it.** Accepted only when every calendar year after it is late on that measure, every
   year before it is not (a pegged year says nothing and is reported as such), and the method agrees with the bars
   themselves where they can be read: for EUR, JPY, SGD, GBP and AUD the bars change shape on 3 and 4 August 2010, and the
   lowest point must fall within five trading days of that. *(Second amendment, 9 Dec: "the first day of the following
   month" and "agree to the month" were dropped. The two methods agree to within two days, 3 to 6 August 2010; the month
   test failed only because AUD's bars were 77% of the new shape in August, under an 80% line.)* The breaks go into the
   series' `meta` and "As built". **A pair that fails this is left as it is and reported**: no date is moved on a guess.
2. **From its break on, a completed bar stamped D is dated the previous weekday.** Monday's value becomes Friday's.
   Before the break nothing moves.
3. **The live bar** (stamped today) is the only one dated right: its close is today's value, provisional. A value read
   after 22:00 UTC (after New York's close, summer or winter; the daily run is at 22:30) is **kept as that day's close**, so
   Friday's close is on the site on Saturday and survives the weekend whatever Yahoo does with the bar. A kept close is
   never overwritten by the next bar's start-of-day value (on a Monday that value holds the weekend's gap); days with no
   kept close, which is all of history, take the re-dated bar.
4. **USD/MYR from Bank Negara** (decision 2): the 5pm interbank middle rate becomes `USDMYR`, from 2005 (the history read
   once, 40 months a run as the interbank refill does; then the current month each run). It is the Kuala Lumpur close, the
   figure the local reports quote, published the same evening. Yahoo's re-dated value is kept as `USDMYR_YH` for two uses
   only: the days Bank Negara has not published yet (tagged with the day), and a Data health line when the two differ by
   more than 0.5% on the same date. The card's source line names Bank Negara.

### The check (`tools/fx-check.py`, new; run after any change to how currencies are read)

- Each re-dated pair against the ECB reference rate over the last 250 days. *(Amended 9 Dec: the rule first written here
  for round-the-clock pairs described the late dates, not the right ones; Opus caught it in Step 0.)* Pairs with a local
  session (nine: MYR, CNY, KRW, INR, IDR, THB, PHP, HKD, TWD): the same-day gap must be the smallest. Pairs that trade
  round the clock (EUR, JPY, AUD, SGD, GBP, BRL): the day-before gap must be clearly the largest.
- `USDMYR` against Bank Negara's reference rate: median gap under 0.1%.
- No date twice, no weekend dates, the last value not older than Data health allows.

### What moves, and how it is reported

- Every currency figure for a day, a week or a month changes a little; correlations between currencies and other markets
  on daily and weekly changes change more (the two sides finally share a day). The live-computed figures quoted in
  `CLAUDE.md` (the rate gap vs USD/MYR, foreign bond flows vs the ringgit) are measured again and the notes updated.
- **Signals**: the engine is run before and after, as in Design plan 12, Step 2, and the difference in rule states and
  track records goes into "As built". **If a tested signal changes tier, Opus stops and tells the owner before pushing.**
- **Allocation**: In ringgit and the allocator convert at each week's closing rate, which becomes the true Friday rate;
  `tools/port-check.js` must pass and the change in a sample portfolio's tracking error is reported.
- `WRITER.md` loses its warning that currency rows run a day behind.

## Steps for Opus (one commit each; checks before each push)

- **Step 0. Evidence and checks first.** `tools/fx-check.py` and a `tools/roll-check.py` that prints the two tables of
  this plan from data (so they can be run again); both are expected to **fail** on today's data. Nothing on the site
  changes.
- **Step 1. Currency dates** (Part B, 1 to 3): the breaks, the re-dating, the kept close; `fx-check.py` passes for the 14
  pairs; the signals difference.
- **Step 2. USD/MYR from Bank Negara** (Part B, 4), with the history refill and the Data health line.
- **Step 3. Futures in the pipeline** (Part A): the registry, the front on completed days, the roll archive, the
  companion series; the oil-curve card on the same front. `roll-check.py` passes.
- **Step 4. Like-for-like changes on the page**: the helper, the "roll" tag, the notes, unusual moves, the brief's tools.
- **Step 5. Notes and guardrails**: `CLAUDE.md`, `WRITER.md`, Data health lines, a design-check rule (a futures row whose
  window holds a recorded change shows the tag), the full click check before the last push.
- **After the build: Fable reviews** the before-and-after tables, the signals difference, and the briefs of 12 and 19 Dec
  against Bank Negara's rates and the dated contracts.

## Checks before every push

`node tools/design-check.js`, `node tools/search-check.js`, `node tools/click-check.js <pages touched>`,
`python3 tools/yoy-check.py`, `python3 tools/fx-check.py`, `python3 tools/roll-check.py`, `node tools/port-check.js`
(Steps 1 and 2), `node tools/brief-check.js`. After each push: the change is on the live site and the page loads without
errors; for Step 1, Saturday's site shows Friday's currency closes.

## Decisions for the owner (defaults in brackets)

1. **Which figure for a commodity**: like for like (one contract) for one day to three months, with a "roll" tag when it
   differs from the quoted figure; front month as quoted for six months, YTD, one year and the charts? The alternative is
   as quoted everywhere, with only the tag as a warning. [Like for like up to three months]
2. **USD/MYR from Bank Negara's 5pm rate** (the Kuala Lumpur close) in place of Yahoo's quote? It will differ slightly from
   what a phone app shows overnight, and match what the local press reports. [Yes]
3. **Re-date the other 14 pairs** from the month the data show each one's dates going wrong? It changes every currency
   figure a little and re-runs the signals; a tested signal that changes tier stops the build until you decide. [Yes]
4. **Markers on the commodity charts** at each recorded change of contract? [Not at first: the note under the card names
   the last change and its gap]
5. **Past changes of contract are not rebuilt** (the data are gone), so "unusual moves" keep an imperfect history for
   commodities until five years of records exist. Accept that, rather than estimate past gaps? [Accept]
6. **Who builds**: Opus, with the checks above, and Fable reviews before the last push? [Yes]

## What this plan does not do

- It does not switch commodities to spot prices: the free spot series (the US energy agency's Brent, for one) arrive
  about a week late, too late for a Saturday brief.
- It does not take the other currencies from central banks. The ECB's rates are set at 14:15 in Frankfurt, fifteen
  minutes before US payrolls on a Friday: wrong for a brief about what the week's news did.
- Iron ore stays unchecked; foreign flows into Bursa shares still cannot be read automatically.

## Do not change

- The signal rules, and the values of any commodity series on a completed day.
- Figures come from data and code. No gap is estimated, no date is moved without the open-equals-close test, no series
  is replaced by a stand-in.
- The brief's rules and its guard; the vault; nothing private; nothing licensed.

## As built

**Step 0 (9 Dec 2026): the two checks.** Nothing on the site changed.

- `tools/fx-check.py [--file yahoo.json]`: the 15 `=X` rows of `YAHOO` against the ECB's reference rates (crossed through the
  dollar), last 250 days both have; mean gap to the same day, the day before and the day after (ECB business days, % in logs);
  no date twice, no weekend date, last value within Data health's 10 days; USD/MYR against Bank Negara's USD/MYR reference rate
  (`kl-usd-reference-rate`, median under 0.1%), skipped until `USDMYR`'s source names Bank Negara (Step 2).
  **Differs from the plan**: (1) the plan's rule for the pairs that trade round the clock ("the day-after gap clearly the
  largest, same day not larger than the day before") is what the **late** dates look like: it passes today's data. A close
  taken at the end of day D is about 10 hours after the ECB's fix of D and 14 before that of D+1, so the check uses the mirror:
  the day-before gap clearly the largest (at least 1.3 times the larger other) and the same-day gap at most 1.25 times the
  day-after gap. (2) The "local session" rule (same-day gap the smallest, at most 0.9 times the smaller other) applies to nine
  pairs, not three: INR, IDR, THB, PHP and HKD show the same fingerprint as MYR, CNY and KRW (on today's data the day-before gap
  is 0.39 to 0.79 of the same-day gap; for EUR, JPY, AUD, SGD, GBP, BRL 0.81 to 1.15). (3) The ECB stopped its TWD rate on
  30 Oct 2020: USD/TWD is reported as not checked (its date checks still run). Thresholds from the data: the late dates give
  0.48 to 0.62 (round the clock) and 1.26 to 2.64 (local); the same series with every completed value moved back one weekday
  (a simulation, `--file`) gives 1.66 to 1.77 and 0.38 to 0.79, and the same-day ÷ day-after ratio 0.81 to 1.15.
  Today: **0 pass, 14 fail, TWD and the Bank Negara test skipped** (exit 1). The simulation: 14 pass.

| Pair | same | before | after | | Pair | same | before | after |
|---|---|---|---|---|---|---|---|---|
| EUR/USD | 0.178 | 0.194 | 0.315 | | USD/INR | 0.269 | 0.147 | 0.391 |
| USD/JPY | 0.236 | 0.192 | 0.397 | | USD/BRL | 0.400 | 0.459 | 0.735 |
| USD/CNY | 0.099 | 0.037 | 0.132 | | GBP/USD | 0.197 | 0.216 | 0.346 |
| AUD/USD | 0.271 | 0.282 | 0.477 | | USD/HKD | 0.024 | 0.011 | 0.035 |
| USD/SGD | 0.125 | 0.113 | 0.204 | | USD/IDR | 0.428 | 0.340 | 0.542 |
| USD/MYR | 0.247 | 0.096 | 0.351 | | USD/THB | 0.290 | 0.221 | 0.428 |
| USD/KRW | 0.442 | 0.260 | 0.636 | | USD/PHP | 0.322 | 0.229 | 0.446 |

- `tools/roll-check.py [--days 45] [--file yahoo.json]`: for BRENT, WTI, GOLD, SILVER, COPPER, NATGAS, the dated contract
  (this window's first month to eight months ahead) whose close equals the continuous symbol's to 0.03% on each completed day
  (New York date before today), each change of contract with its gap, the dashboard's 1D and 1W to the last completed day and
  its week to the last Friday against the contract's own, and today's live match for information. Fails on a change in the
  last 35 days not in the series' `rolls` (on the series or its `meta`; Step 3 adds it). Today: **6 problems** (exit 1).
  Changes found on completed days: Brent 1 Dec (expired January → BZG27, −5.46%), WTI 23 Nov (→ CLF27, −0.68%), gold
  30 Nov (GCZ26 → GCG27, +0.79%), silver 25 Nov (→ SIZ26, +0.05%), copper 27 Nov (→ HGZ26, +0.08%), natural gas 27 Nov
  (→ NGF27, +11.90%); before each, no listed contract matches (the old one is gone). Week to 4 Dec: Brent −3.99% on the
  dashboard, BZG27 +0.87%; gold +3.95%, GCG27 +3.13%; the others equal. Live at 14:40 UTC: `BZ=F` = BZH27, `HG=F` = HGH27,
  `SI=F`, `CL=F` and `NG=F` matched no listed contract.

**Step 1 (9 Dec 2026): the currency dates.** Two stops came first, kept here as the record of why the rule changed.
*First stop*: the open-equals-close test (a bar whose open and close agree to 0.05%; break = first month with more than
80% of such bars) gave a clean break for only five pairs:

| Pair | First month > 80% | Such bars before / after | Months after above 80% | Recent months |
|---|---|---|---|---|
| EUR/USD, USD/JPY, USD/SGD, GBP/USD | Aug 2010 | 9–18% / 98–99% | 99–100% | all above 80% |
| AUD/USD | Sep 2010 | 8% / 95% | 96% | all but Apr 2025 |
| USD/HKD | Feb 2005 | 76% / 96% | 93% | (pegged: 85% even in 2005) |
| USD/CNY | Jan 2005 | – / 85% | 73% | (managed: 93% in 2005) |
| USD/MYR | Mar 2005 | 68% / 36% | 15% | 18–80% from Dec 2024 (Oct 2026 95%) |
| USD/KRW | Aug 2010 | 10% / 67% | 38% | 25–83% from Nov 2025 |
| USD/INR | Sep 2010 | 16% / 79% | 55% | |
| USD/BRL | Apr 2012 | 9% / 83% | 66% | 68–90% in 2026 |
| USD/TWD | Mar 2012 | 19% / 73% | 61% | |
| USD/IDR | Aug 2010 | 13% / 65% | 45% | 19–90% in 2026 |
| USD/THB | Aug 2010 | 15% / 86% | 70% | 59–85% in 2026 |
| USD/PHP | Aug 2009 | 15% / 54% | 27% | 19–77% in 2026 |

The ECB confirmed those five to the month (EUR/USD July 2010 0.38 / 0.77 / 0.37, August 0.32 / 0.38 / 0.67: same / before /
after), and showed the other ten late too (MYR from 2018; still late in 2025–26 although only half its bars agree). *Second
stop*: the amended rule (running sum against the reference rates, re-dating "from the first day of the following month",
test (c) "to the month") failed (c) for AUD only because 77% of its August 2010 bars agreed, under the 80% line; and the
month rule left late bars unmoved for up to a month. The plan was amended again: re-date from the first bar after the
lowest point, test (c) by the day.

*Built.*
- **The breaks** (`FX_BREAKS` in `pipeline/config.py`, data, not recomputed on each run; re-derived by `python3
  tools/fx-breaks.py`, which prints the table below and fails if a pair fails (a)–(c) or the table differs). Statistic per
  day, % in logs, on Yahoo's completed bars as Yahoo dates them: local pairs gap to the same day's rate less gap to the day
  before's, round-the-clock pairs day after less day before; reference: the ECB's rate crossed through the dollar, for
  USD/TWD the Fed's H.10 rate (FRED `DEXTAUS`, public file). Break = the running sum's lowest point (the last right day).

| Pair | Break (last right day) | Yearly sums, 3 years either side of the break's year | Note |
|---|---|---|---|
| EUR/USD | 3 Aug 2010 | 07 −41 · 08 −93 · 09 −75 · 10 −6 · 11 +68 · 12 +53 · 13 +36 | bars change shape 4 Aug (1 day) |
| USD/JPY | 6 Aug 2010 | −42 · −70 · −86 · −9 · +65 · +54 · +77 | bars change 4 Aug (2 days) |
| USD/CNY | 15 Oct 2010 | −7 · −11 · +0.0 · +0.1 · +8 · +12 · +1 | 2005 +1.2 and 2009 +0.0: pegged years, uninformative |
| AUD/USD | 5 Aug 2010 | −55 · −155 · −86 · −20 · +115 · +63 · +74 | bars change 3 Aug (2 days) |
| USD/SGD | 3 Aug 2010 | −12 · −34 · −23 · +5 · +64 · +37 · +33 | bars change 4 Aug (1 day) |
| USD/MYR | 14 May 2018 | 15 −72 · 16 −69 · 17 −19 · 18 +1 · 19 +18 · 20 +42 · 21 +29 | |
| USD/KRW | 9 Aug 2010 | −21 · −131 · −90 · −22 · +37 · +22 · +38 | |
| USD/INR | 9 Aug 2010 | −22 · −50 · −56 · −26 · +41 · +94 · +63 | |
| USD/BRL | 17 Aug 2010 | −52 · −78 · −87 · −26 · +97 · +32 · +37 | |
| GBP/USD | 3 Aug 2010 | −24 · −90 · −80 · −13 · +58 · +41 · +52 | bars change 4 Aug (1 day) |
| USD/HKD | 3 Aug 2010 | −3.1 · −2.6 · −0.4 · −2.0 · +2.2 · +0.9 · +0.7 | pegged: small sums, signs consistent |
| USD/TWD | 3 Aug 2010 | −15 · −35 · −39 · −3 · +29 · +20 · +8 | against H.10 |
| USD/IDR | 3 Aug 2010 | −21 · −23 · −39 · −8 · +23 · +12 · +18 | |
| USD/THB | 9 Nov 2010 | −59 · −0.8 · −6 · −10 · +9 · +4 · +23 | |
| USD/PHP | 3 Aug 2010 | −41 · −32 · −18 · −11 · +36 · +15 · +22 | |

- **The reader** (`fx_bars`, `fx_series`, `fetch_fx`, `fx_keep` in `pipeline/fetch.py`; `fetch_yahoo` unchanged for every
  other row): Yahoo's bars with open and close by stamped London date. Completed bars stamped after the break are dated the
  weekday before (Monday's becomes Friday's); bars to the break stay. At the seam the first re-dated bar lands on the break
  day, which keeps its own bar (the end-of-day value the method found right); no date is ever held twice. The live bar is
  the one stamped with the latest weekday (London; on a Saturday or Sunday, Friday's): its close is that day's value
  (`fx_live` on the series says which date is provisional) and its open the weekday before's close. Precedence for a date:
  a kept close, the live close, a completed bar, the live open. Each series carries `fx_break`.
- **The kept close** (`archive/fx_close.csv`: id, date, value, read_utc; the workflow commits `archive/`): a run at or after
  22:00 UTC on a weekday whose live bar is that day's keeps its close; a date once kept is never rewritten, and wins over any
  bar for that date. History has no kept closes and takes the re-dated bars. `main()` reads the 15 `=X` rows through
  `fetch_fx` and writes the kept closes after `yahoo.json`; a failed fetch keeps the previous series, as before.
- **The run's clock** (true closes Wed 10, Thu 11, Fri 12, Mon 13; tested with synthetic bars): a run at 10:15 UTC on a
  weekday shows that day's live quote (provisional) and the day before from the live bar's open; Friday 22:30 shows Friday's
  close and keeps it; Saturday shows the kept Friday close whatever Yahoo has done to Friday's bar, Thursday from that bar's
  open; Monday 10:15 shows Friday kept (Monday's bar opens with the weekend's gap, 12.5, which is not used), Thursday from
  Friday's completed bar, Monday live. If Friday's 22:30 run fails, Saturday's Friday is Friday's bar's close as Yahoo then
  has it (if Yahoo has rewritten it to the start of Friday, that is Thursday's close), and from Monday Friday is the start of
  Monday (with the weekend's gap) until a kept close exists: never filled in, but not Friday's close either.

*Before and after.* `fx-check.py` (TWD now against H.10): before 0 pass, 15 fail; after **15 pass, 0 fail** (Bank Negara
test skipped until Step 2). Same / before / after gaps after: EUR 0.195 / 0.339 / 0.178, JPY 0.191 / 0.392 / 0.237, CNY 0.036
/ 0.090 / 0.098, AUD 0.281 / 0.496 / 0.268, SGD 0.113 / 0.214 / 0.125, MYR 0.095 / 0.258 / 0.248, KRW 0.257 / 0.529 / 0.445,
INR 0.147 / 0.340 / 0.270, BRL 0.455 / 0.762 / 0.396, GBP 0.216 / 0.377 / 0.197, HKD 0.011 / 0.026 / 0.024, TWD 0.142 /
0.257 / 0.206 (before 0.206 / 0.147 / 0.279), IDR 0.340 / 0.436 / 0.428, THB 0.220 / 0.417 / 0.285, PHP 0.226 / 0.344 / 0.320.
USD/MYR in the week to 4 Dec: Friday 4.1855 (was 4.1672; Bank Negara's 3:30pm reference 4.1824).

*Signals* (the engine on two copies of the morning's data, only the 15 currency series swapped; nothing written to the
repository): 126 rules either way; 12 differ, all with a currency as input or target. **One changes tier:
`ecb_cuts_priced`** (euro 1-year rate more than 0.25pt below the ECB deposit rate → EUR/USD lower), **Context only → Thin
evidence**: 9 events either way; its best horizon moves from 6 to 12 months, where 2 of 9 events were followed by a higher euro
against 3 of 9 before (22% against a 48% base: 26 points, over Thin evidence's 20). One state changes: `ecb_hikes_priced`
(Not enough history, 4 events) becomes active, so the ideas list gains "EUR/USD up" (17 → 18 ideas). Event lists:
`myr_uptrend_klci` loses April 2025 (18 → 17 events; Context only either way), `r_klci_aaxj_up` has July 2024 in place of
August 2024. Statistics move without a tier change for `it_spread_wide_eur`, `r_klci_aaxj_dn`, `rba_hikes_priced`,
`rba_cuts_priced`, `usd_weak_myr` (Thin evidence either way), `oil_up_myr`, `us_my_gap_narrow`, `au_unemp_above_line`.
Divergences: Brent vs USD/INR z −2.43 → −2.09, DXY vs USD/MYR z −0.54 → −0.56. No rule changed.

*Allocation*: `port-check.js`'s sample portfolio (in ringgit, 3 years, against 60/40) has a tracking error of 5.001%, 4.984%
before; volatility in ringgit 6.35%, 6.11% before.

*Other modules reading the 15 series*: `signals.py` (above); `leads.py` excess liquidity (FRED's monthly averages first, Yahoo's
EUR, JPY, GBP only as a fallback: monthly averages, barely changed); `positioning.py` and `structured.py` (ids only: no
change); `events.py`, `funds.py`, `health.py` do not compute from them. On the page every currency conversion and cross reads
by date (`usdPerUnit` → `asOf`, `inCcy`, `myrCross`, `rgSplit`, `port-check.js`'s copy), and `signals.py` resamples by date.

*The clock in practice*: a full run starts at the first half-hourly cron after 22:30 UTC (normally 22:37), so the close is kept
only when that run starts before midnight UTC; a GitHub cron delayed past midnight keeps nothing, and that day's close is then
taken from the bars as above. A run from a code push at any other time keeps a close only between 22:00 and 24:00 UTC.

*Checks* (local server, the re-dated series in the local `yahoo.json`; nothing else changed): `fx-check.py` 15 pass, 0 fail,
1 skipped; `fx-breaks.py` 0 problems; `roll-check.py` unchanged (6 problems, Step 3's); `design-check.js` passed (35 pages;
it rewrote `docs/find.json`: two entries change with the data, the In ringgit rows' order and the Portfolio card's "5.6% in
all", 5.5% before); `search-check.js` passed (105 of 105); `click-check.js weekly,my,markets,alloc` passed (195 controls, no
script errors); `yoy-check.py` passed; `port-check.js` passed; `brief-check.js` passed (3 files).

*The owner's decision (9 Dec 2026)*: the signals comparison showed one tier change (`ecb_cuts_priced`, Context only → Thin
evidence, nine events) and one rule becoming active (`ecb_hikes_priced`, four events, its best horizon 3 → 12 months), so the
build stopped and the owner was asked, as decision 3 requires. Answer: publish. Reviewed by Fable before the push: the reader
run on live bars for EUR/USD, USD/JPY, USD/MYR and USD/KRW (no weekend dates, no date twice; USD/MYR Wed 2 to Tue 8 Dec reads
4.163, 4.1672, 4.1855, 4.16, 4.14 against Bank Negara's 5pm 4.1635, 4.1725, 4.1845, 4.164, 4.1415). The two published
briefs lost their notes that currency rows ran a day late; `WRITER.md` lost the same warning.


**Step 2 (9 Dec 2026): USD/MYR from Bank Negara.** The plan's Part B item 4 with the planner's refinements: the history as an
archive read once (not "40 months a run"), measurements before building; first built with Yahoo's ringgit for conversions and
crosses, then, on the 2(c) figures, one ringgit rate everywhere.

*The history* (`archive/usdmyr_bnm.csv`: date, buying, selling, middle; `exchange-rate/usd/year/{y}/month/{m}?session=1700&quote=rm`,
264 calls at 3.5 seconds, all answered): 5,389 days, 3 Jan 2005 to 9 Dec 2026; 243 to 248 days a year (230 in 2026 to 9 Dec);
no month empty, no day without a middle rate, no weekend date, unit 1 throughout. The peg: 3.8000 flat (buying = selling =
middle) to 21 Jul 2005, then 3.7821 on 22 Jul and 3.7552 on 25 Jul; buying and selling first differ on 26 Jul 2005 (79% of
2005's days repeat the day before; 0–8% a year since). Middle = (buying + selling) ÷ 2 to 0.0008. The spread is 0.07–0.13%
of the rate a year (median).

*Measured first* (gaps in %, |log|; Yahoo = the re-dated `USDMYR` of Step 1):

| Year | 5pm vs 3:30pm reference: median / p90 | 5pm vs Yahoo, same date: median / p90 |
|---|---|---|
| 2017 | 0.052 / 0.178 | 0.058 / 0.154 |
| 2018 | 0.060 / 0.188 | 0.075 / 0.229 |
| 2019 | 0.051 / 0.157 | 0.080 / 0.228 |
| 2020 | 0.087 / 0.266 | 0.069 / 0.183 |
| 2021 | 0.066 / 0.193 | 0.060 / 0.133 |
| 2022 | 0.057 / 0.192 | 0.056 / 0.131 |
| 2023 | 0.080 / 0.272 | 0.057 / 0.197 |
| 2024 | 0.075 / 0.338 | 0.056 / 0.190 |
| 2025 | 0.087 / 0.299 | 0.081 / 0.196 |
| 2026 | 0.075 / 0.261 | 0.064 / 0.205 |

- 5pm against the reference rate (from 1 Jul 2016): last 250 days median 0.076%, p90 0.243%, p99 0.589%. A day out gives
  0.13% (against the next day's reference) or 0.20% (the day before's); Yahoo's ringgit gives 0.101%. **fx-check's limit stays
  0.1%** (`BNM_MAX`): it passes the right series and fails one a day out or taken from Yahoo. The reference rate has one
  bad print: 4.4607 on 2 Feb 2024, when the 5pm rate was 4.7225.
- 5pm against Yahoo (Yahoo dated a day late to 2018, so earlier years are not comparable: medians 0.10–0.33%): last two years
  median 0.071%, p90 0.206%, p99 0.564%, largest −0.98% (15 Sep 2026), −0.86% (14 Sep), +0.80% (7 Jan 2026), +0.78% (21 Apr
  2025), −0.65% (11 Sep 2026); Yahoo's quote stood still at 4.0420–4.0421 on 11–15 Sep 2026. **Data health limit 0.6%**
  (`MYR_GAP`, just above the 99th percentile; the line `USDMYR_CHECK`, latest date both have as closes, Yahoo's live quote and
  the days USDMYR takes from Yahoo left out).
- The cross, SGD/MYR, last 250 days to 7 Dec (Bank Negara's own 5pm SGD rate is per 1 SGD):

| SGD/MYR built from | Mean gap to Bank Negara's 5pm SGD | Std of daily changes | Std of daily difference from it | Mean gap to the ECB's 14:15 cross | Std of daily difference from it |
|---|---|---|---|---|---|
| (i) both legs Yahoo | 0.140 | 0.346 | 0.263 | 0.132 | 0.243 |
| (ii) Bank Negara's USD/MYR, Yahoo's USD/SGD | 0.124 | 0.356 | 0.253 | 0.123 | 0.233 |

  (Bank Negara's SGD rate itself: 0.224; the two crosses differ by 0.148%, standard deviation.) Mixing the legs adds about 3%
  to the cross's daily standard deviation and is no further from either reference.
- **The planner's decision** (after the first build, below): one ringgit rate everywhere. Mixing adds about 3% to the cross's
  daily standard deviation, and the mixed cross is no further from Bank Negara's own 5pm SGD rate or the ECB's cross than the
  all-Yahoo one (0.124 against 0.140; 0.123 against 0.132); the all-Yahoo cross is not really taken at one instant either,
  since Yahoo's ringgit quote is stale overnight. So a second ringgit gains nothing, and one rate keeps "In ringgit" equal to
  the USD/MYR the page shows.

*Built.*
- `pipeline/bnm_fx.py`: `update()` reads the archive and the previous and current month (3.5 seconds apart), appends the new
  dates (a date once archived stays as it is); a failed call keeps the archive. `usdmyr()`: the middle rate, then Yahoo's
  re-dated values for weekdays after Bank Negara's last date only (`fx_yahoo_from`, `fx_live` on the series, and the source line
  says so); never between Bank Negara's dates, so a Malaysian holiday has no value once a later day is published. With no archive
  and no answer the series is Yahoo's, said so in its source, never empty.
- `pipeline/config.py`: the Yahoo row is `USDMYR_YH`, "USD/MYR (Yahoo, round the clock)" (its `FX_BREAKS` key renamed);
  `pipeline/fetch.py` `main()` builds `USDMYR` from Bank Negara after the Yahoo rows (a failure keeps the last published one) and
  marks `USDMYR_YH` `aux`; Yahoo kept closes stored under the old id are read for the new one (`FX_KEPT_AS`).
- `pipeline/health.py`: the `USDMYR_CHECK` line.
- Page (`docs/app.js`): **first built** with `USD_PER.MYR` = `USDMYR_YH` (a `fxId` fallback, Yahoo's ringgit named in the
  converting cards' source lines, `tools/port-check.js` on `USDMYR_YH`); **after the decision** all of that was removed:
  `USD_PER.MYR` is `USDMYR`, so `usdPerUnit`, `inCcy`, `myrCross`, `rgSplit`, the allocator's conversion and the S$NEER basket
  read Bank Negara's rate, and the converting cards name USD/MYR's own source through `srcOf` as before (the two ringgit cross
  cards: "Bank Negara Malaysia (USD/MYR, 5pm); Yahoo Finance (…)"). `USDMYR_YH` is used for exactly two things: the tail of
  `USDMYR` on days Bank Negara has not published, and `USDMYR_CHECK`. The USD/MYR tile says "Bank Negara 5pm". **One rule for
  the market lists**, `mktListed` (Performance, search's markets, unusual moves): Yahoo's series plus `MKT_OTHER` (`USDMYR`),
  never one marked `aux`; the correlation pickers (`allIdsSorted`) leave `aux` out too. Checked on the page (first build):
  Performance, unusual moves and the pickers hold `USDMYR` and not `USDMYR_YH`; search for "USD/MYR" gives the market first and
  `USDMYR_YH` only as Data.
- `tools/fx-check.py`: Bank Negara's `USDMYR` is checked against the ECB too (a local close), `USDMYR_YH` as Yahoo's, and the
  reference-rate test runs (Yahoo-filled days left out).

*Before and after.* `fx-check.py` on Step 1's file: 14 pass, `USDMYR_YH` missing (no Bank Negara test); after: **16 pass, 0
fail, 0 skipped**; `USDMYR` same / before / after 0.050 / 0.230 / 0.227 against the ECB (Yahoo's 0.095 / 0.259 / 0.248);
against the reference rate median 0.077% over 250 days. Week to 4 Dec: 4.1225 → 4.1845, +1.5% (Yahoo re-dated: 4.1183 → 4.1855).

*Signals* (Step 1's data on two copies, only `USDMYR` swapped): 126 rules; 6 differ. **One changes tier: `us_my_gap_narrow`**
(US 2-year less the OPR down at least 0.5pt over six months → USD/MYR lower), **Context only → Thin evidence**: 10 events either
way, 3 of 10 followed by a higher USD/MYR at 12 months either way; the baseline share of rising 12-month windows moves from 49.6%
to 50.4%, so the gap crosses Thin evidence's 20 points (19.6 → 20.4). Events: `myr_uptrend_klci` loses October 2006 (17 → 16,
Context only), `r_klci_aaxj_up` has March 2026 for December 2025, `r_klci_aaxj_dn` April 2026 for January 2026 (both Context
only). Statistics only: `usd_weak_myr` (Thin evidence either way; 3-month hit 20% → 10% against a 48% → 46% base), `oil_up_myr`.
No state or ideas change (18 ideas). Divergence DXY vs USD/MYR z −0.56 → −0.66.

*The figures CLAUDE.md quotes*, measured on the page (default ranges): foreign bond flows vs the ringgit, +0.53 before Step 1,
+0.49 after Step 1, **+0.50** now (35 months); "Rate gap vs USD/MYR" correlations 0.21 (3Y vs MGS), −0.12 (10Y), 0.37 (2Y
monthly; 0.36 before Step 1) and 0.45 (2Y vs OPR), unchanged by this step. `port-check.js`'s sample portfolio (in ringgit, 3
years, against 60/40), now converted at Bank Negara's rate: tracking error **5.006%** (5.001% after Step 1), volatility in
ringgit **6.29%** (6.35%), in dollars 7.59% (7.63%). "Ringgit cross rates", 9 Dec: SGD/MYR 3.1970 (3.1950 on Yahoo's ringgit;
Bank Negara's own 5pm SGD rate 3.1947), 1W +0.7%, 1M −1.0% (−0.7%), 3M +0.5% (+0.6%), YTD −1.1% (−1.4%), 1Y −0.8% (−0.7%);
"Ringgit vs major currencies" over 3 years: Singapore dollar +8.8% either way.

*Checks*: `fx-check.py` 16 pass; `fx-breaks.py` 0 problems; `yoy-check.py` passed (first build). After the decision (the
pipeline unchanged but for a comment, so fx-check and the signals stand as above): `design-check.js` passed (35 pages;
`docs/find.json` rewritten with the data: table rows and the Portfolio card's "5.5% in all"); `search-check.js` 105 of 105;
`click-check.js weekly,my,sg,markets,alloc,sp` passed (267 controls, no script errors); `port-check.js`, `brief-check.js` passed.

*The owner's decision on Step 2 (9 Dec 2026)*: the signals comparison showed one tier change (`us_my_gap_narrow`, Context only →
Thin evidence: its own ten events unchanged, three of ten followed by a higher USD/MYR at twelve months; the baseline moved from
49.6% to 50.4%, the edge from 19.6 to 20.4 points across the 20-point line), so the build stopped and the owner was asked. Answer:
publish. Reviewed by Fable before the push: `bnm_fx.py`, the changes to `fetch.py`, `health.py` and the page, the archive (5,389
days, 3 Jan 2005 to 9 Dec 2026), and the check outputs.


**Step 3 (9 Dec 2026): futures in the pipeline.**
- `pipeline/futures.py` (new; `tools/roll-check.py` now imports its `FUT`, `closes` and `find`, so the matching exists once):
  the registry (BRENT `BZ` `.NYM`, WTI `CL` `.NYM`, GOLD `GC` `.CMX`, SILVER `SI` `.CMX`, COPPER `HG` `.CMX`, NATGAS `NG` `.NYM`;
  IRONORE left as it is). A completed day is one dated before today in New York (as roll-check). For each of the last 45
  completed days the front is the dated contract, among the day's month and the seven after, whose close that day equals the
  continuous symbol's to 0.03% (the nearest month if two do); a day the continuous symbol has but no listed contract has (the
  old contract expired and was removed) matches nothing. A change of contract = a matched day whose contract's close on the day
  before differs from the continuous close that day; gap = that close ÷ the continuous close − 1. The current front = the
  contract matched on the last completed day, else the last matched (the row then carries `front_unmatched` days and
  `front_since`). Stateless: nothing is remembered between runs except the record below.
- `archive/futures_rolls.csv` (id, date, from, to, from_close, to_close, gap_pct, seen_utc): appended when a change is first
  seen, never rewritten. Seeded by the first run here (9 Dec 16:31 UTC) with the six changes on completed days: WTI 23 Nov
  (−0.68%), silver 25 Nov (+0.05%), copper 27 Nov (+0.08%), natural gas 27 Nov (+11.90%), gold 30 Nov (GCZ26 → GCG27,
  +0.79%), Brent 1 Dec (−5.46%); where the old contract was already removed, "from" is "(expired, no longer listed)". 9 Dec
  was not yet a completed day, so whether Brent, silver and copper moved to March on 9 Dec is not yet recorded: the first run
  after 9 Dec's close will record it if their continuous symbols' 9 Dec closes are March's.
- The rows (`main()` in `pipeline/fetch.py`, after the Yahoo loop): completed values exactly as `fetch_yahoo` gives them
  (compared after packing: 4,820 to 5,518 completed days a row, 0 differences, against this morning's published values too);
  the live point (dated today, New York) is the front contract's own quote, or none if it has no bar today. On each row:
  `front`, `front_month`, `rolls` [{date, from, to, gap}] from the archive. Companions `BRENT_C` …: the front contract's daily
  closes (449 to 503 days), `aux`, group "Commodities · contracts", `contract`, `delivery` ("February 2027"), `of`. A failure of
  a row (or of the whole step) leaves the row as fetched, with no companion. Data health: `ID_FRONT` when a row has gone three or
  more completed days without a match (`pipeline/health.py`).
- Live points at 16:31 UTC on 9 Dec, continuous → front contract: Brent 88.29 → 90.39 (BZ=F was March, the front is February);
  silver 45.955 → 45.56 (March → December); copper 5.6645 → 5.588 (March → December); gold 3,807.8 → 3,807.7, WTI 82.39 →
  82.38, natural gas 3.594 → 3.594.
- `pipeline/oilcurve.py` takes its front from `futures.find` (last 10 completed days) instead of matching the live quote: Brent's
  pair becomes BZG27/BZG28 (it was BZH27/BZH28 at 08:34 UTC, February at 10:02 and March again at 13:45: each flip rewrote
  the two-year overlap of `OIL_BRENT_12M`/`_SPREAD`/`_SPREAD_PCT` in the archive with the other pair, e.g. 8 Dec 75.08 against
  75.70). From now on the pair changes only on a recorded change of contract; at each change the archive's overlap is still
  rewritten with the new pair (existing behaviour of `merge_archive`, not changed here). WTI unchanged (CLF27/CLF28).
- Signals: no rule reads one of the six rows over three months or less as an input (Brent: 12-month changes; copper ÷ gold: 6
  months). As targets (forward returns at 1, 3, 6 and 12 months): `cli_chn_up_copper`, `cli_chn_dn_copper`, `regime_2`,
  `oi_positive_cu`, `diff_turn_up_cu` (copper), `regime_3`, `fed_cuts_gold` (gold); divergences Brent–USD/INR, copper–Asia
  ex-Japan, gold–silver (13-week changes). None changed. The engine on two copies, the rows as fetched against the rows as
  built (with companions and the new fields), today's live point left out of both: **no difference** in any key of
  `signals.json`. With the live point in, only December's value moves (Brent 88.33 → 90.43, copper 5.6675 → 5.588): states
  unchanged, statistics of the copper and Brent rules move with the month's value, as any live point does.
- `roll-check.py`: before 6 problems; after (the rows written with `rolls`) **6 rows clean, 0 problems**.

**Step 4 (9 Dec 2026): like for like on the page.**
- One helper (`docs/app.js`): `futWin(id, s, b, a, ccy)` gives the change from point b to point a shown and quoted. For a
  futures row and a window of 93 days or less it is the companion's own change when the companion has both days and its close
  on the window's end equals the row's (the window ends on that contract); otherwise the quoted change (as first built: after
  the next change the older weeks would have fallen back to quoted; changed in the follow-up below). `futTag`: the "roll" tag
  (`.wb2-day roll`) when shown and quoted differ by more than 0.1 point; `futNote` its hover ("Like for like, the February 2027
  contract (BZG27): +0.9%. As quoted, front month to front month: −4.0%; the contract changed on 1 Dec."), and for longer
  windows "Front month as quoted; one recorded change of contract in the window (…)". `futLineNote`: the sentence under cards
  that draw the rows as lines.
- Routed through it: the brief's rows and Scoreboard (`wkChange`: `w` like for like, `wq` quoted, `roll`; YTD quoted with its
  hover; the tag in `wkRow`; "Copy as text" adds "(one contract, …; x% as quoted)"); `weekLine` and the takeaways (they read
  `wkChange`); Markets → Performance (1D, 1W, 1M, 3M; 6M is not a column; YTD, 1Y and Range quoted with the hover; one tag beside
  the name, each column's note in its hover); Strategist View → "Where we are" (1W, 1M, 3M); the Commodity scorecard (1W, 1M,
  3M); `moveZ` (the current move like for like; weeks holding a recorded change left out of the five-year history), so "What
  moved", "Most unusual moves" (both with the tag) and the brief's `wkPick`. The ringgit/currency conversions on Performance and
  the scorecard apply to the companion too. Left: no tile shows a short change of these rows (checked: the commodity tiles are
  YoY); charts and the `rebased` lines stay quoted (decision 1); signals and the Evidence board read their own series.
- Notes: Markets → Commodities "Energy, metals and shipping, rebased" (the last recorded change of each line, and iron ore as
  quoted), the three gold line cards; iron ore's hover on the scorecard, Performance and its card: "front month as quoted;
  changes of contract cannot be checked for this series". "What moved" now has a note (its "How to read" says how the futures
  rows are measured).
- The brief's tools: `brief-facts.js` no longer reads Yahoo (curl removed); each row has `w` (shown), `w_quoted` and `roll`;
  `rolls` lists the rows the page tags. `brief-check.js` no longer fails for a missing note; it warns when a named row's
  like-for-like and quoted weeks have opposite signs. `WRITER.md` rule 9: two sentences rewritten.
- `tools/design-check.js` (roll): on Performance (commodities) and the brief for the latest three weeks, a futures row carries
  the tag exactly when shown and quoted differ by more than 0.1 point; checked to fail with the tag removed (11 problems).

*What the page shows* (quoted → shown, "[roll]" = tagged):

| | 1D | 1W | 1M | 3M |
|---|---|---|---|---|
| Brent, 9 Dec | −0.4 | −5.1 | −2.3 → −0.1 [roll] | −10.7 → −0.3 [roll] |
| WTI, 9 Dec | +0.2 | −5.2 | −5.1 → −3.8 [roll] | −14.2 → −4.5 [roll] |
| Gold, 9 Dec | +0.3 | +3.6 | −7.4 → −8.2 [roll] | −14.6 → −15.3 [roll] |
| Silver, 9 Dec | +1.4 | +3.0 | −13.3 → −13.5 [roll] | −32.9 → −33.6 [roll] |
| Copper, 9 Dec | +1.6 | −0.0 | −11.7 → −11.9 [roll] | −17.9 → −18.9 [roll] |
| Natural gas, 9 Dec | −0.0 | +1.5 | +12.1 → −0.6 [roll] | +27.8 → −5.7 [roll] |
| Brent, week to 4 Dec | −1.4 | −4.0 → +0.9 [roll] | −3.2 → −0.6 [roll] | −4.8 → +5.7 [roll] |
| Gold, week to 4 Dec | +0.3 | +3.9 → +3.1 [roll] | −7.1 → −7.9 [roll] | −15.5 → −16.2 [roll] |
| Natural gas, week to 4 Dec | −2.0 | +2.7 | +21.1 → +4.4 [roll] | +20.5 → −8.1 [roll] |
| Brent, week to 27 Nov | +0.9 | +3.1 | −16.2 | +6.4 |
| Gold, week to 27 Nov | +2.9 | +3.5 | −10.7 | −22.0 |
| WTI, week to 27 Nov | −0.7 | −1.1 → −0.4 [roll] | −16.8 → −15.3 [roll] | −0.5 → +6.1 [roll] |
| Copper, week to 27 Nov | +3.5 → +3.4 | +0.7 → +0.6 [roll] | −16.7 → −17.1 [roll] | −16.2 → −17.5 [roll] |
| Natural gas, week to 27 Nov | +6.8 → −4.6 [roll] | +2.3 → −6.9 [roll] | +29.4 → +0.8 [roll] | +20.1 → −12.3 [roll] |

Silver, week to 27 Nov: +5.2 → +5.1 (no tag: under 0.1 point). 1M and 3M are tagged for every row because a month or three
cross at least one change of contract, recorded or not. "Most unusual moves": the top five of both weeks are unchanged (no
futures row among them before or after); the futures rows' σ, week to 4 Dec: Brent −0.77 → +0.14, gold +1.42 → +1.11; week to
27 Nov: natural gas +0.24 → −0.67, WTI −0.20 → −0.08, copper +0.17 → +0.13, silver +0.94 → +0.92. (The plan's "natural gas
ranked as an unusual move on 27 Nov" was not reproduced on the weekly measure: +0.24σ as quoted; its day, +6.8%, is the
outlier.)

*Checks (Steps 3 and 4, local server, the rows and companions as built in the local `yahoo.json`)*: `roll-check.py` 6 rows
clean; `fx-check.py` 16 pass; `design-check.js` passed (35 pages, with the new roll rule); `search-check.js` 105 of 105;
`click-check.js weekly,overview,markets,my,alloc,ai` passed (254 controls, no script errors); `yoy-check.py`, `port-check.js`,
`brief-check.js` passed; `brief-facts.js --week 2026-12-04` prints CONTRACT ROLL for gold (+3.1% like for like, +3.9% as
quoted) and Brent (+0.9%, −4%), and the checker warns that Brent's two figures point opposite ways.

*Step 4 follow-up (9 Dec 2026, the planner's review): a figure shown for a past week never changes because a contract changed
later.* As first built the companion held only the current contract, so after the next change a past week (Brent, week to 4
Dec: +0.9%) would have gone back to the quoted figure (−4.0%) beside a brief that says Brent ended a little higher.
- `archive/futures_closes.csv` (id, contract, date, close): each run appends the current front contract's completed closes of
  the last 100 days not yet there; append-only. Seeded here for the six current fronts (420 rows, 70 a contract: BZG27, CLF27, GCG27, SIZ26,
  HGZ26, NGF27, from about 31 Aug 2026 to 8 Dec 2026).
- Each row carries `fronts`: the earlier fronts that were the front on any day of the last 120 days (from `rolls`), each with
  its symbol, delivery month, `until` and its archived closes. Empty today: the earlier fronts were removed by Yahoo before
  they could be kept; it fills from the next change on. `closes_kept` on the row says whether the front's last completed close
  is in the archive; Data health shows `ID_CLOSES` when it is not (or when the archive could not be written).
- `futWin` decides by the contract that was the front at the window's end, the `to` of the last recorded change on or before
  that day (`futFrontAt`): the companion if it is the current front, else that earlier front's kept closes (`futContract`;
  same figure, tag and hover, naming that contract); before the first recorded change, or with a close missing, the quoted
  figure. `moveZ` follows it for any week.
- **Weeks that stay quoted for good** (their front was gone before 9 Dec 2026, so no closes could be kept): every window
  ending before each row's first recorded change: WTI before 23 Nov, silver before 25 Nov, copper and natural gas before 27
  Nov, gold before 30 Nov, Brent before 1 Dec 2026. (Brent and gold, week to 27 Nov: +3.1% and +3.5%, quoted, with no tag.)
- **Simulation** (`/tmp/…/dp13/sim/sim_roll.py` and `sim_page.js`, on a copy of the local data; 10–18 Dec are synthetic: February
  +0.4% a day, March −0.3% a day): Brent changes from BZG27 to BZH27 on Wed 16 Dec (gap −5.03%), the companion becomes BZH27
  and BZG27's 70 kept closes plus its four synthetic days (10–15 Dec) go into `fronts`. Week to 4 Dec: **+0.9%** shown, −4.0% quoted, tag
  "Like for like, the February 2027 contract (BZG27): +0.9%. As quoted, front month to front month: −4.0%; the contract
  changed on 1 Dec." (unchanged); week to 11 Dec: −1.1%, one contract (BZG27), no tag; week to 18 Dec: **−1.5% like for like
  on March** (BZH27), −5.1% quoted, tag naming the March contract and 16 Dec; `moveZ` gives the same three figures; the
  design-check roll rule passes on it, also with the simulated week as the latest.
- Checks: `roll-check.py` 6 rows clean; `design-check.js` passed; `search-check.js` 105 of 105; `click-check.js
  weekly,overview,markets` passed (100 controls, no script errors); `brief-check.js` passed; the signal engine on completed
  values, rows with the new fields against the rows as fetched: no difference.

*Reviewed by Fable before the push (9 Dec 2026)*: `futures.py` read in full and dry-run on live data (54 seconds for the six rows;
fronts BZG27, CLF27, GCG27, SIZ26, HGZ26, NGF27; at 17:18 UTC Yahoo's continuous symbol read 87.94 for Brent against the February
contract's 89.97, and silver and copper were on March against December); the page's helper read in full; the brief for the week to
4 Dec seen on the page with Brent +0.9% and gold +3.1%, each tagged with its hover text; the Commodities scorecard's six rows tagged
on 1M. The first build would have let a past week's figure revert to the quoted one at the next change of contract; the kept closes
(`archive/futures_closes.csv`, the row's `fronts`) were added for that before anything was pushed. The 4 Dec brief's note and the
Brent line's flag were reworded to match what the page now shows.


**Step 5 (9 Dec 2026): notes, guardrails and Fable's final review.** No page code changed in this step.

*Notes.* `CLAUDE.md`: the plan's status line (built, Steps 0 to 5); the rules moved out of the Weekly brief paragraph into two
points of their own, "Commodity futures: one contract at a time" and "Currencies: each value on its own day"; the list of checks
before a push now names `yoy-check.py`, `fx-check.py` and `roll-check.py` after any change to `pipeline/`. `WRITER.md`: rule 2 says
what a commodity row's `days` now hold (below); rule 9 was rewritten in Step 4.

*Guardrails, where each was built*: `fx-check.py` and `fx-breaks.py` (Steps 0 and 1), `roll-check.py` (Steps 0 and 3), Data health
`USDMYR_CHECK` (Step 2), `ID_FRONT` and `ID_CLOSES` (Step 3), the design check's roll-tag rule and the brief checker's
opposite-signs warning (Step 4).

*Found in the final review and fixed here: the writer's daily figures.* The page showed a commodity's week on one contract, but
`brief-facts.js` still worked out each day's change in `days` from the row as quoted, so the day a contract changed carried the
jump between two contracts: Brent, Tuesday 1 Dec, read −0.91% when the February contract itself rose 4.81% on the day (the very
figure the first brief got wrong). Now each day goes through the page's own `futWin`: `chg` is the move on one contract, and
`chg_quoted` and `contract` are added on a day where the two differ by more than 0.1 point (Brent Tue 1 Dec: `chg` +4.81,
`chg_quoted` −0.91; gold Mon 30 Nov: −0.07, quoted +0.72). `big_day` reads the same figures, and a row's usual day (one year of
daily moves) leaves out the days of a recorded change. Brent's Tuesday is still not a "big day" by the rule: its usual day over
the past year is 3.5% (March and April 2026), so 4.8% is 1.4 times it. The rule's threshold is left for the review after four
briefs. Checked against the live site for the week to 4 Dec; `brief-check.js` passes.

*The live site after Steps 3 and 4* (publish run of `060a863`, completed; read at about 17:35 UTC on 9 Dec):
- The published `yahoo.json`: fronts BZG27 (Brent), CLF27 (WTI), GCG27 (gold), SIZ26 (silver), HGZ26 (copper), NGF27 (natural
  gas), each with its recorded change, `closes_kept` true, no unmatched day and a companion of 449 to 503 days marked `aux`.
  `roll-check.py --file` on it: **6 rows clean, 0 problems**. `fx-check.py --file` on it: **16 pass**, USD/MYR against Bank
  Negara's reference rate a median 0.077% apart.
- The page, in a browser, no script errors: the brief for the week to 4 Dec shows gold +3.1% and Brent +0.9%, each with the
  "roll" tag and its hover ("Like for like, the February 2027 contract (BZG27): +0.9%. As quoted, front month to front month:
  −4.0%; the contract changed on 1 Dec."); the Commodities scorecard tags its six rows. Each like-for-like week equals the dated
  contract's own change recomputed from Yahoo by `roll-check.py` (BZG27 +0.87%, GCG27 +3.13%; the other four are the same
  quoted and like for like that week).
- `brief-facts.js --week 2026-12-04` against the live site: exit 0, both CONTRACT ROLL lines printed; `brief-check.js` passes.
- Signals as published: `ecb_cuts_priced` and `us_my_gap_narrow` "Thin evidence", `ecb_hikes_priced` active since March 2026,
  as recorded in Steps 1 and 2 and approved by the owner; Steps 3 and 4 moved none.
- Data health: 4 rows flagged, none from this plan (Cboe's option chains, Indeed, the UK survey, `US_DEBT_FGN`);
  `USDMYR_CHECK` reads Yahoo 4.1400 against Bank Negara 4.1415 (−0.04%; limit ±0.6%).
- The archives are saved by the publish run's "Save history archive" step (`git add archive`): `futures_rolls.csv` (6 changes),
  `futures_closes.csv` (420 closes), `usdmyr_bnm.csv` (5,389 days to 9 Dec). `fx_close.csv` does not exist yet: it is written by
  the first full run at or after 22:00 UTC (the daily 22:30 UTC slot), tonight.

*What could not be seen yet, and when it will be* (two check-ins are scheduled in this session):
1. **The first change of contract after the build.** At 17:35 UTC on 9 Dec Yahoo's continuous symbols were on March for Brent
   (87.97 against the February contract's 89.95), silver and copper; the completed close of 9 Dec should record those changes
   on the 10:15 UTC run of 10 Dec. To check then: three new rows in `futures_rolls.csv`, the earlier fronts' closes riding on the
   rows as `fronts`, Brent's week to 4 Dec still +0.9% with its tag, `roll-check.py --file` clean, the oil-curve pair on March.
   Until now only the simulation of Step 4 covered this.
2. **Friday's currency closes on Saturday**, and the brief of 12 Dec against Bank Negara's rates and the dated contracts
   (then the brief of 19 Dec).

*Checks for the last push*: the full `click-check.js` on the code of Steps 3 and 4 (local server): **passed, 910 controls (739
presses), 4,614 date-range, menu and focus presses, no script errors, every control does something**; `brief-check.js` passed;
`roll-check.py` and `fx-check.py` on the published data as above. This step changes no page code, so the design and search
checks of Step 4 stand (passed; 105 of 105).

**Follow-up, 10 Dec 2026: the currency days, and a refresh for the brief writer.**
*What was found* (Fable, 10 Dec): GitHub fires the workflow's cron 2 to 4 times a day at irregular times (93 scheduled runs in
32 days, median gap 7.7 hours, longest 26), so a run at or after 22:00 UTC came on 7 of 24 weekdays and `archive/fx_close.csv`
was never written; Yahoo's chart meta carries the last quote and its time (`regularMarketPrice`, `regularMarketTime`); and
Yahoo has no currency bar on 25 Dec 2025 and 1 Jan 2026, so the re-dating put the 24th's close on the 25th and the 31st's on 1
Jan (every currency's YTD ran from 30 Dec). Measured here: the gap is newer than thought. From 2012 to 2024 Yahoo had a bar on
every weekday 25 Dec and 1 Jan; the first holiday without one is 1 Jan 2025. So a holiday is skipped only when it has no bar.
*What changed.*
- `pipeline/fetch.py`: `fx_bars` carries the last quote as `attrs["quote"]` (price, UTC time; `fx-breaks.py` unaffected).
  `FX_HOLIDAYS` (25 Dec, 1 Jan) and `fx_prev(d, stamps)`: the weekday before, skipping a holiday that has no bar; used for the
  re-dating and for the live open. The live day is the London date of the quote's time (`fx_series(..., quote)`): its value is
  the live bar's close, or the quote's price when the two differ by more than 0.02% (Yahoo rounds the quote; a larger gap means
  the bar was collapsed after its day). It is kept once final (London's date past it, or a read at or after 22:00 UTC that day),
  unless it is not positive or more than 10% from the day before. Without a usable quote (no time, a weekend time, the last bar
  not stamped that day) the old rule applies and nothing is kept.
- `pipeline/health.py`: `FX_KEPT`, from the Monday after a week's last FX day (Friday, or the day before a holiday Friday),
  when that day has no kept close for a pair; it checks Fridays from 11 Dec 2026 on (`FX_KEPT_FROM`).
- `tools/fx-days-check.py` (new, no network): twelve cases through `fx_series`: a weekday read; Saturday with Friday's bar
  still holding its last price, and with it collapsed (Friday = the quote, kept; Thursday = the bar's open); the Monday after
  (Friday stays kept); Sat 26 Dec 2026 (24 Dec = the quote, kept; 23 Dec = the bar's open; nothing on 25 Dec); history over 25
  Dec 2025 and 1 Jan 2026 (24 Dec and 31 Dec); history over 25 Dec 2024, when Yahoo had a bar (nothing skipped); no quote, and a
  weekend quote time (old rule, nothing kept); the 10% guard; the 22:00 UTC rule; a thin pair's quote hours old. 12 of 12 pass.
- `tools/fx-check.py`: from 2025, no Yahoo pair has a value on 25 Dec or 1 Jan and each has one on the FX day before (on the
  file built before this change every pair fails it on 1 Jan 2025, 25 Dec 2025 and 1 Jan 2026).
- `tools/brief-facts.js --wait N`: when the site is not ready, look again every 60 seconds until N minutes (0 to 9) have passed
  since the command started; it says which case it is (the site's data refreshed before Friday's close, or the S&P 500's last
  close not Friday's). `.github/workflows/update.yml`: the cron comment says what GitHub does.
- **Built and not shipped: the writer's own refresh.** Drafted for `WRITER.md` step 2: on exit 2, one `gh workflow run "Update
  data & publish dashboard" --repo CL272/strategist-dashboard --ref main` (exactly that, once), then `node tools/brief-facts.js
  --wait 9` up to five times with a ten-minute time limit (`--wait 2`, up to twenty times, if that limit is refused); still not
  ready, or the command refused: stop and report as now; and a line in the scope saying this is the one thing the writer may do
  besides writing `docs/brief/`. It needs that command pre-approved in `.claude/settings.json` to run unattended. The session's
  automatic check declined the commit that added the pre-approval (it widens what an unattended agent may do without the owner
  having said so), so both the step and the pre-approval were taken out again: **the owner decides**. `WRITER.md` and
  `.claude/settings.json` are unchanged.
*Regression* (the old `fx_series` against the new on the same real bars and `now`, 10 Dec 11:43 UTC, no kept file): for each of
the 15 pairs exactly three values moved, 1 Jan 2025, 25 Dec 2025 and 1 Jan 2026, each to the FX day before (same number); nothing
else differs, the live day included (the quote agreed with the bar's close to rounding for every pair). EUR/USD's YTD base is now
31 Dec 2025, 1.17505 (it was 30 Dec, 1.17473).
*Signals* (the engine on two copies, the 15 pairs from the old and the new reader): one rule differs, `rba_cuts_priced` (target
AUD/USD; Not enough history either way), in one statistic: the second-half edge at 12 months, 17.186 → 17.170. No tier, state or
event changed; 18 ideas either way. (Only December 2024 and 2025 month-ends moved, not every year since 2010, because Yahoo had
holiday bars until 2024.)
*Checks*: `fx-days-check.py` 12 of 12; `fx-check.py` 16 pass; `fx-breaks.py` 0 problems; `yoy-check.py` passed; `roll-check.py`
6 rows clean; `port-check.js` passed (sample portfolio 5.006%, 6.29% in ringgit, unchanged); `design-check.js` passed (35 pages);
`search-check.js` 105 of 105; `click-check.js weekly,overview,markets` passed (100 controls, no script errors); `brief-check.js`
passed; `brief-facts.js --wait 2` on a week not yet on the site looked twice and exited 2 after one minute.

*The check-in of 10 Dec itself* (what it was set to look at): no row has changed contract yet. Yahoo's continuous symbols read
March for Brent, silver and copper during 9 Dec but closed the day on the same contracts as before (BZG27, SIZ26, HGZ26), so
`futures_rolls.csv` has no new row, each front's close of 9 Dec was added to `futures_closes.csv` (426 closes) and the page is
unchanged. The first real change of contract is still to come. Data health showed 8 rows, the 4 of yesterday and 4 Malaysian
index series (leading, coincident, lagging, diffusion) one day past their limit: the statistics office's own portal still
stops at August 2026, so nothing is wrong on this side.

*Two things tried and set aside.* Yahoo's hourly bars as the source of a New York close: for USD/IDR the hourly 5pm New York
price is a median 0.54% from the daily value (up to 3.7%) and USD/PHP has a late bar on half the days, so they are not used.
Changing the cron: it cannot make GitHub fire more often. A manual run started from this session at 11:34 UTC
(`gh workflow run`) finished in 14.5 minutes and refreshed the site at 11:48 UTC, which is what the writer's new step relies on.

*Reviewed by Fable before the push*: `fx_series` and the health row read in full; the twelve cases run (12 of 12); the
old-against-new comparison run again on a fresh read at 12:05 UTC (three holiday values moved for each of the 15 pairs, nothing
else); `brief-facts.js --wait` tried on the week to 11 Dec. One correction: a one-minute budget never looks twice, so the
writer's fallback is `--wait 2`. **Still unseen until the weekend**: what Yahoo's Friday bar holds on a Saturday (the rule is
right either way: Friday's value is the last quote, timed on Friday). **For Saturday 12 Dec** the site is refreshed from this
session before the brief task starts (a check-in at 08:35 Malaysia time runs the refresh; the brief task starts at 09:07 and a
refresh takes about fifteen minutes), and the 11:00 check-in writes the brief itself if the task still found the site stale.
The owner is asked two things: whether the writer may start the refresh itself, and whether to add a regular trigger for the
daily refreshes.

*The owner's decisions (10 Dec 2026).* Asked whether the Weekly brief task may start the site's data refresh by itself when
it finds the site stale: **yes**. Asked nothing about the day, the owner also moved the brief: **Sunday afternoon, around 3pm
Malaysia time**, instead of Saturday 09:07.
- The writer's refresh is shipped as drafted above: `WRITER.md` step 2 and its scope line, and the one command pre-approved in
  `.claude/settings.json`. A refresh takes fifteen to twenty-five minutes (14.5 and 23.5 on 10 Dec), so the wait is `--wait 9`
  up to five times.
- The scheduled task "Weekly brief" runs each Sunday at 14:48 Malaysia time (`CRON_TZ=Asia/Kuala_Lumpur 48 14 * * 0`; twelve
  minutes before the hour, where scheduled runs queue) and its prompt now says "the week that ended on the most recent Friday"
  (it said "yesterday"). By Sunday afternoon GitHub's own runs have nearly always refreshed the site, so the writer's refresh
  is a fallback. The page says the lines are written on Sunday afternoon.
- The check-in set for Saturday 08:00 (a refresh before the task) is cancelled; the review of the brief moves to Sunday 13 Dec,
  17:00 Malaysia time, and the last one to Sunday 20 Dec.
- Source dates stay as they were: a report from the week or the Saturday after it. A Sunday report is not cited.

*The first weekend review (Sun 13 Dec 2026, 17:00 Malaysia time; Fable, the check-in set on 10 Dec).*

**The brief.** The unattended task ran at 14:48 and pushed "Weekly brief: week to 11 Dec 2026" four minutes later (`3f2c85b`,
only `docs/brief/`): Friday's closes were already on the site, so its own refresh was not needed (and is still untested at
run time); 23 web searches, nine lines, no "no driver found". Read against the page's figures: every line's direction and day
agree with `days` (the S&P 500's fall on Thursday the biggest since 20 Nov; Treasury yields down on Wednesday; the dollar up on
Thursday; Brent down on Friday, like for like; bitcoin's rebound on the Sunday; the KLCI down nine sessions running, the
longest run since February 2020; Singapore, Tokyo and Sydney down on Friday, Sydney's worst day since 9 March; the ringgit
weaker on Friday at Bank Negara's 4.1675; the Australian dollar down on Thursday), the Fed's two rises this year show in the
effective rate (September and 10 December), and every `explain` row has a line. One correction (`088ff00`): the dollar line
said it rose "most against the euro" on Thursday; on the dashboard's data it rose more against the Australian dollar (1.59%)
and the real (1.79%) than against the euro (1.15%), so the clause, the writer's own comparison within the block's rows, was
removed. None of the twelve cited pages can be opened from this environment (tried: every host refused), so every line still
rests on sources not read here; the browser check prompt for the week is written for the owner as on 10 Dec.

**Friday's currency closes: the fix of 10 Dec was half a fix.** Only six of the fifteen pairs had Friday kept (by Saturday's
06:37 UTC run: EUR, GBP, JPY, BRL, THB, TWD, whose last quote was timed on Friday). What was unknown and is now seen: by the
weekend the bar stamped Friday has collapsed to its open, Thursday's close (EUR/USD 1.0762 against Thursday's last hourly
1.0763, with Friday's last quote 1.0791 at 22:29 London); and for the other nine pairs (AUD, SGD, CNY, KRW, INR, HKD, IDR, PHP,
the ringgit; GBP from Saturday evening) Yahoo goes on quoting through the weekend, in a bar stamped Saturday or Sunday with a
quote timed that day, which past weeks show is gone again by Monday. The reader called a weekend quote unusable and fell back
to the Friday bar, so those nine rows showed Thursday's close as Friday's all weekend (AUD/USD 0.6493 for 0.6526, 0.5% off;
USD/INR 0.35%; the page's AUD/USD week read −1.4% for −0.9%) and nothing was kept; Monday's bar would have put it right, a day
after the brief. Against Friday's last hourly price the weekend bar's open is equal for AUD, SGD, GBP and HKD and within about
0.1% for CNY, KRW, INR and PHP (IDR 0.57%, whose hourly bars are known to be poor). Fixed (`7668fd1`): with the last quote and
the last bar on the same weekend day, the FX day before it (`fx_prev`, so Thursday when Friday is 25 Dec or 1 Jan) takes the
open of the earliest weekend bar, final and kept. `fx-days-check.py` has eight new cases (20 of 20). On the published file
exactly nine values changed, Friday 11 Dec for the nine pairs, all fifteen are kept (`archive/fx_close.csv`, nine at 09:15
UTC), no row is flagged live, `fx-check.py --file` passes 16, USD/MYR equals Bank Negara's rate, and the signals run on the old
and the new values gives the same tier and state for all 126 (one statistic of `rba_hikes_priced` and the order of two
divergence pairs move). Data health shows nothing new; `FX_KEPT` would have listed nine pairs on Monday.

**Contracts: the first real change, and it came backwards.** On Saturday Yahoo's continuous symbols still closed Friday on the
old contracts (Saturday's run archived BZG27 84.77, HGZ26 5.389, SIZ26 43.292 as the fronts' closes of 11 Dec). By Sunday
06:54 UTC Yahoo had moved Brent, copper and silver to March **and rewritten Friday's bar** to the new contracts (83.04, 5.464,
43.682), so three changes were recorded for Fri 11 Dec, two minutes after the brief was pushed. The machinery held:
`roll-check.py --file` is clean on six rows, each row carries its earlier front, the week to 4 Dec still reads Brent +0.9%
and gold +3.1% with their tags, and the week to 11 Dec is worked out on one contract with a "roll" tag (Brent −6.5% like for
like, −9.4% as quoted; copper −3.4%, −2.0%). But two things are not as the plan assumed. (a) A completed value of the row did
change, because Yahoo changed it, and with it the week: Brent's week read −7.5% on Saturday (February) and reads −6.5% since
Sunday (March); February fell more than March as the war premium came out, and the reports of Friday quote February. Both
are one-contract figures; the page's is no longer the one the brief's writer saw. A stricter rule is possible (a completed
day keeps the contract it was first seen on, so a weekend re-pointing takes effect from the next trading day): **asked of
the owner, not done.** (b) Found beside it, older than this plan: at every change of contract `oilcurve.py` replaces the last
two years of the Brent and WTI spread archives with the new pair's own history ("newest wins"), so the "front minus 12
months" card's past moves at each roll (4 Dec: 16.25 before, 14.01 after) although its header says the archive keeps a
constant-maturity record. **Also asked of the owner.**

**Next.** The last review is set for Sunday 20 Dec, 17:00 Malaysia time (the week to 18 Dec). That weekend is the first
normal test of the weekend bars from Saturday on; the weekends after it have no Friday bar (25 Dec, 1 Jan).

**The last review, Sunday 20 Dec 2026 (the week to 18 Dec).** It found the site itself stopped, and that came first.

**Nothing had been published since Thursday 17 Dec, 14:29 UTC.** Fourteen scheduled refreshes, and the one the brief writer
started, were each cut off at the workflow's 30 minutes inside "Pull latest data". The log could not say where: Python held
its output back, so every line carried the time of the last flush. The first repaired run, with real times in its log, showed
the cause: **the earnings calendar (Nasdaq) had stopped answering**, and `structured.py` waited 30 seconds on each of its 43
daily calls, about 22 minutes. The step had been creeping up before that: the 139 PPI series of 16 Dec added about 80 seconds
to the FRED step, and on 17 Dec the calendar's slow answers took the structured-products step from 2 minutes to 7 (a full run
went from 15 to 17 minutes, to 22 to 24, then past 30). Fixed the same hour (`8daede3`, `31bbe15`): the calendar reader stops
after three unanswered calls in a row or 120 seconds, keeps the dates already on file for every day it did not read, and
records the last full read (`_meta.earn_last`; Data health shows `EARNINGS_CAL` after three days); one Cboe option chain is
asked first and the other 65 only if it answers (Cboe's refusals were quick, but 66 requests a run for a refusal known since
19 Nov was never needed); the workflow sets `PYTHONUNBUFFERED`, so each log line has its own time, and its limit is 45
minutes. The next runs took 14 minutes in the data step (structured products 82 seconds) and published.
The day's own pushes then showed a second weak point: three full refreshes ran back to back, FRED answered "too many requests"
twice in one of them (its limit is 120 requests a minute for a key, and the loop of 421 series ran at that pace), two series
kept their previous figures, and the FRED step took nearly seven minutes waiting on a fallback that times out from GitHub's
servers. The loop now asks for one series every 0.62 seconds, a refusal of that kind is answered with a pause of 15 then 30
seconds, and the fallback is tried only without a key (`93670a9`).
The last run of the day (10:10 UTC) read 1,380 of 1,380 series with no refusal: 16 minutes in the data step, FRED 267 seconds,
structured products 82. FINRA's three series are at November; with that month in, the margin-debt surge rule (`margin_surge`,
context only), which had stayed on with October's frozen figure, shows as ended in November.

**The brief.** The scheduled writer ran at 14:48, found Friday's closes missing (exit 2), started the one refresh it may
start (the command was accepted: its first real use), waited four times, saw that refresh cut off too, wrote nothing, pushed
nothing and sent the phone notification with the cause as far as it could see it. That is the designed behaviour, and its
report was accurate. It also noticed that `brief-facts.js` without `--week` had given it the week to 11 Dec with exit 0: the
default was the last Friday the site had data for. The default is now the calendar's most recent Friday before today
(`7a198d1`), so a stale site reads "not ready". The brief for 18 Dec was then written in this review session under
`WRITER.md` (`6e2c356`, only `docs/brief/`; writer "Claude (scheduled review)"): nine lines and one row under "no driver
found" (the US high-yield spread: only data pages and newsletters mentioned it), nineteen searches. Every comparison in it
was checked on the dashboard's own data before it went in: the dollar index at 106.62 on Wed 16 Dec was its highest close
since 3 Mar 2025 ("near a 21-month high"); the euro's close that day was its lowest since 4 Mar 2025; Brent's close on Tue
15 Dec was its lowest since 6 Aug; the Straits Times index on Thu 17 Dec closed at its lowest since 5 Jan; the KLCI fell
thirteen sessions running to 17 Dec, the longest run on file since 2005. Copper's reports quote the most-traded March
contract (+3.55% on the Thursday); the page follows December (+3.62%): same day, same direction. Left out because the page
would not bear it: copper's "one-year low on Tuesday" (the page's December contract closed lower on the Wednesday). Two
lines rest on small sites only (US Treasuries, VIX); two more searches for a wire's own story found none. A browser check
prompt for the owner is written as for the earlier weeks. **This brief has had no independent review**: the reviewer wrote it.

**The page's opening sentence.** For this week it read "World equities were little changed" above a table with the S&P 500
+3.3%, the Nasdaq 100 +5.8% and the Nikkei +5.1%: `weekLine` reads the median of nine markets (+0.7%). It no longer says
"little changed" when the first market, the S&P 500, itself moved 2% or more: "Equities were mixed (6 of 9 higher)"
(`6db1bf3`). No earlier week's sentence changes (checked back to 30 Oct).

**Friday's currency closes.** All fifteen pairs have Friday 18 Dec kept, by the first run that completed (20 Dec, 09:09 UTC).
Fourteen equal Friday's last hourly price exactly; USD/CNY is 0.11% above it. This weekend five pairs (EUR, GBP, BRL, TWD,
THB) had a bar stamped Saturday and nine a bar stamped Sunday; USD/JPY had neither and was kept from its last quote (Fri
21:59 UTC). USD/MYR for 18 Dec is 4.1800, Bank Negara's middle rate. No `FX_KEPT` line. `fx-days-check` 20 of 20;
`fx-check --file` 15 pass and one that could not read its reference from here (USD/TWD, FRED's public file). **What the
outage showed**: the rule needs one run to complete between Friday's close and Monday; had the repair come a day later,
Friday's close would have been lost for the ten pairs with weekend bars. The next two weekends have no Friday bar (25 Dec,
1 Jan): the weekend bar's open then belongs to Thursday (case xiv of `fx-days-check`).

**Contracts and the oil curve** are in `DESIGN_PLAN_15.md` (its first week).

**Found on the way.** (i) The FINRA margin-debt reader had failed on every run since 26 Nov: two addresses were deleted by
mistake with the code above them, the module's `try` turned the NameError into "kept 3 previous", and margin debt stayed at
October. Restored (`7755a3e`), with `tools/names-check.py`, which fails on any name used in `pipeline/` and never defined
(it reads the syntax trees; no network). (ii) Data health counted 35 lines late where there were 7 on 16 Dec. Twenty-five are
Malaysian series read from data.gov.my (interest rates, M2 and M3, household loans, electricity, at June 2026; DOSM's
leading indices at August), which crossed their allowed lateness between 18 and 20 Dec; the reads succeed, so the source
stops there. data.gov.my cannot be reached from the review environment, so whether it has newer figures is not known. Bank
Negara publishes most of them itself; moving them to its own API is offered to the owner, not done.

**The review of the first four briefs** (27 Nov, 4, 11 and 18 Dec; 36 lines). Sixteen sources are Reuters and thirteen
Bloomberg, most of them copies on other sites; CNBC is cited eight times; six lines rest on small sites only. Changed
(`72ea450`): rule 7 gains *comparisons* (only when a cited report says it, and only after it holds on the dashboard's data:
the "most against the euro" of 11 Dec); step 4 says where a wire's own story is found; `brief-check.js` warns on a line with
no wire, newspaper of record or first-hand source. **`publishers.json` is unchanged, and the review is not complete**: only
the briefs for 27 Nov and 4 Dec have been checked against their articles in a browser. Whether CNBC or other broadcasters
should count as a first source needs the checks for 11 and 18 Dec.

**Next.** One more check-in is set for Sunday 27 Dec, 17:00 Malaysia time, for what this review could not see: the first
contract change confirmed under the new rule; the writer's first holiday week (Friday 25 Dec, the `--allow-holiday` path);
Thursday's currency close on a weekend with no Friday bar; whether the earnings calendar and FINRA read again.

### Check-in of 27 Dec 2026: the holiday week, and settlements Yahoo replaced

**Publishing.** All 49 runs since the repair of 20 Dec (10:00 UTC on) succeeded; none was cut off. A full run takes 15 to 24 minutes; the
data step takes 15 (`timings_s` adds to 907 seconds, FRED 266). The earnings calendar still does not answer: it stops after three
tries, keeps the dates read on 17 Dec and is listed on Data health. FINRA reads again (November). Data health: 16 lines late, of
which six are Malaysian (electricity, and the statistics department's indices) and three Australian yields (last 16 Dec).
`names-check` clean.

**The brief.** The scheduled writer wrote the week to 25 Dec at 14:51 Malaysia time through its first holiday week, unattended:
two commits that touch only `docs/brief/` (the second shortened one line by a word to the limit, twenty seconds later). Seven
lines, no row left without a driver, the holiday in the note. Every line's day and direction agrees with `days`. New searches
for this check back the events: the House vote (21 Dec), the truce extension to 10 July (announced 23 Dec), the President's
remark on signing the bill (24 Dec), the Houthi and tanker reports (22 Dec), the window dressing at Bursa (23 and 24 Dec), and
the bitcoin research (22 Dec). The articles themselves were not opened. One line rests on no first source by our list
(Australian shares: ABC News and Ticker News). Nothing was corrected.

**Currencies on 25 Dec.** Case xiv of `fx-days-check` did not arise, for two reasons. The refresh on time (22 Dec) now keeps each
day's close at 22:07 to 22:16 UTC, so all fifteen pairs had Thursday 24 Dec kept on the day: within 0.1% of its last hourly
price, eight of them equal. And this year Yahoo quoted through 25 Dec (China and Japan traded; a daily bar stamped the 25th),
so Friday has a value of its own, kept at 22:08 UTC and within 0.11% of the last hourly price. That is a real price, not a
Thursday moved a day, so it stays; `fx-check` now allows a value on 25 Dec or 1 Jan only when that day's close was kept. Without
a quote the old rule still holds. USD/MYR for 25 Dec is Yahoo's until Bank Negara publishes its next date, then has no value
(its rate for 24 Dec is 4.1565). 1 Jan is the same case and needs no separate check.

**A fault found and repaired: settlements replaced by last trades.** Between Sat 26 Dec 23:31 and Sun 27 Dec 06:54 UTC Yahoo
replaced Thursday's settlements in its dated futures series with the last trades of the short session: Brent 90.80 by 90.52, WTI
80.93 by 80.63, gold 3,646.70 by 3,651.50, natural gas 3.444 by 3.436 (reports of the day give 90.80, 80.93 and 3,646.70 as the
settlements). The record had the right figures; the page read Yahoo's series again and showed Brent +0.6% on the week for +0.9%.
Now **the recorded close wins**: a recorded day, on the row and on the front contract's own series, shows the close in
`archive/futures_days.csv` and `archive/futures_closes.csv`. Before the change all 584 kept closes were compared with Yahoo's:
only 24 Dec differed. A fifteenth case in `roll-days-check` replays it. Every number the oil curve archived was already right.

