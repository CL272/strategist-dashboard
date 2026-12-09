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
  Commodities (scorecard), "What moved" and "Most unusual moves" (a contract change ranks as an unusual move: natural gas
  on 27 Nov), and the oil-curve card, which picks its front contract by matching live quotes (it matched March on 9 Dec).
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
2. **The front contract is found on completed days only**: the dated contract whose close equals the continuous symbol's
   on the **last completed trading day** (to 0.03%), among the contracts of this month and the seven after. Never from a
   live quote. A contract once left is never returned to. If nothing matches, yesterday's front stays and Data health
   shows a line.
3. **The row's series** keeps its values as quoted (front month), so charts and levels do not change. From now on its last
   points come from the front contract's own quotes, not from the continuous symbol, so the level no longer flips between
   contracts during a day.
4. **Every change of contract is recorded** in `archive/futures_rolls.csv` (row, date, from, to, both contracts' closes on
   the day before, the gap in %), and carried on the series as `meta.rolls`. The file starts with the changes measured in
   this plan, each checked again by Opus on completed days. Earlier changes are not in it and are not guessed.
5. **A companion series** for each row: the front contract's own daily closes for the two years Yahoo gives
   (`BRENT_C` …, group "Commodities · contracts", not shown in tables or search), with the contract's name and delivery
   month in `meta`.

### On the page

- **One helper** for a change over a window. For a futures row it works on the companion (one contract, like for like)
  when the window is three months or shorter and the companion covers it, and says whether a recorded change of contract
  falls inside the window. Everything that shows a short change uses it: the brief's rows and the Scoreboard (`wkChange`),
  Markets → Performance (1D, 1W, 1M, 3M), the Commodities scorecard, "What moved", and "Most unusual moves" (so a change
  of contract is never an unusual move).
- **A "roll" tag** beside the row's name, like the day tag on the brief, wherever the figure shown differs from the
  quoted one because the contract changed inside the window. On hover: "Like for like: the February contract (BZG27),
  +0.9%. Front month to front month, as quoted: −4.0% (the contract changed on 1 Dec)."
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

1. **Find where each pair's dates go wrong, from the data**: a bar whose open and close are the same to 0.05% is a
   start-of-day value. For each of the 15 pairs, the first month in which more than 80% of bars are of that kind is its
   break (expected: about 2010 for most, later for the ringgit), and the ECB comparison by year must agree with it. The
   breaks go into the series' `meta` and "As built". **A pair without a clean break is left as it is and reported**: no
   date is moved on a guess.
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

- Each re-dated pair against the ECB reference rate over the last 250 days: for the ringgit, yuan and won the same-day gap
  must now be the smaller one; for the others the day-after gap must be clearly the largest.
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

(Opus fills this in, step by step.)
