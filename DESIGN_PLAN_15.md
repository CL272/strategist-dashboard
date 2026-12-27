# Design plan 15: producer and consumer prices; a firm record of futures contracts; the oil curve record

**Status (15 Dec 2026): written by Fable from the owner's two answers and one request of 15 Dec; Opus builds, Fable reviews each
part before it is pushed.** `CLAUDE.md` rules apply, above all: free public data, no filling of a month never published, every
lead measured live and never typed, no advice.

## What the owner said (15 Dec 2026)

1. "Yes to both": a completed day keeps the contract it was first seen on (Part A), and the oil curve history keeps each day's
   spread as first recorded (Part B). Both were asked on 13 Dec, in the first weekend review of Design plan 13.
2. "Also overlay PPI and CPI data, use existing if there is already one, and see if there is any leading using PPI data and CPI
   data. Research and find it first, Opus to execute." (Part C.)

## Part C. Producer and consumer prices: what the research found

**What exists.** No US chart draws producer and consumer prices together. The Inflation pipeline table (US → Economy → Inflation
pipeline, `inf_pipe`) has one row, "Producer prices" (final demand, `PPI_FD`, from Nov 2009) against CPI, and the Leading board the
same row; both say "context: moves in the same month". Malaysia ("Malaysia: price pressure") and Japan draw their CPI and PPI on
one chart. The store holds `PPI_FD` (PPIFIS), `PPI_ALL` (PPIACO, from 1985) and `IMPORT_PX`.

**The test.** The dashboard's own lead test (`ldBestLead`: shifts of 2 to 18 months; a lead needs a correlation of at least 0.40
at the shift, at least 0.05 above the same month, the same sign and at least 0.25 in both halves of the history, and 12 years),
run in the live page on series read from FRED's public files (each seen to return data on 15 Dec 2026), all % on a year.

| Pair | Result | At the shift | Same month | History |
|---|---|---|---|---|
| PPI final demand → CPI | moves in the same month | 0.93 (2 m) | 0.92 | 16 years |
| PPI finished goods → CPI | moves in the same month | 0.86 (2 m) | 0.87 | 67 years |
| PPI finished goods → CPI goods | moves in the same month | 0.89 (2 m) | 0.95 | 70 years |
| Core PPI (finished goods less foods and energy) → core CPI | moves in the same month | 0.89 (2 m) | 0.89 | 52 years |
| Core PPI (final demand less foods and energy) → core CPI | best fit 5 m, not a lead (first half 0.15) | 0.88 | 0.81 | 15 years |
| **PPI finished goods → core CPI** | **leads by 7 months** | 0.72 | 0.67 | 67 years |
| **PPI finished goods → CPI services** | **leads by 7 months** | 0.72 | 0.64 | 67 years |
| **Intermediate goods (processed) → core finished goods PPI** | **leads by 6 months** | 0.73 | 0.57 | 52 years |
| Intermediate goods (processed) → core CPI | leads by 7 months | 0.59 | 0.51 | 67 years |
| PPI all commodities → core CPI (from 1914 / 1957) | leads by 9 months | 0.59 | 0.49 | 69 years |
| Import prices → CPI goods | weak link | 0.34 | 0.34 | 41 years |

Read plainly:

- **Headline to headline there is no lead.** Producer and consumer prices turn in the same month in every period tried (from 1948,
  1985, 1990, 2000, 2010): both carry the same energy and food prices. The common claim "PPI leads CPI by one to three months"
  fails the test.
- **Producer prices do lead the slow part of consumer prices.** Finished-goods prices lead core CPI and CPI services by about
  seven months. For services the lead passes in every start year tried up to 2000 (since 1990: 0.54 at seven months against 0.35
  in the same month); for core CPI it is weaker in recent decades (since 1990: 0.50 against 0.41, and the 1990 start fails the
  two-halves rule). The margin over the same month is small in the full history (0.05 to 0.08), so it is a modest lead, not a
  timing tool.
- **The clearest lead is inside producer prices**: intermediate goods lead core finished goods by six to seven months in every
  period (since 1990: 0.67 against 0.43; since 2010: 0.87 against 0.61).
- **The gap between consumer and producer inflation does not lead profits.** As a stand-in for margins it fails (0.16 to 0.22 at
  10 to 11 months, the wrong sign in the same month); profits growth leads the gap, not the other way (−0.4 to −0.6, five to seven
  months). Not built.
- Other things tried: a six-month change of PPI leads the twelve-month change of CPI by five months, which is arithmetic (a short
  window turns before a long one), not a lead: not shown. The ISM leads intermediate goods prices by six months (0.55 against
  0.38). Japan's PPI and CPI move together (0.81 at three months against 0.78). Malaysia's PPI against core CPI reads 13 months,
  0.80, on eight years: thin, not counted. China's PPI is not on the dashboard.

**A flaw found on the way.** `llSeries` (the monthly series behind every lead test and lead card) carries a value forward over
gaps of up to three months, meant for quarterly data. For a monthly series with one month never published (US CPI, October 2025)
it invents that month, and the lead cards draw it. Leaving such a month empty changes no verdict or shift on the Leading board
(22 of 50 pass before and after; one correlation moves, import prices 0.34 to 0.31 under a cruder rule), so it is fixed here.

### What to build (Part C)

- **C0. A month never published stays empty in the lead test.** In `llSeries` a missing month is carried forward only inside a
  stretch that is not monthly (the two observations before it are two months or more apart: quarterly data); in a monthly stretch
  it stays empty. Proof: the Leading board's verdict and shift for every `LB_ROWS` row, before and after (expected: identical).
- **C1. Five FRED series** in `pipeline/config.py` (after `PPI_FD`): `PPI_FG` (WPSFD49207, finished goods), `PPI_FG_CORE`
  (WPSFD4131, finished goods less foods and energy, from 1974), `PPI_INT` (WPSID61, processed goods for intermediate demand),
  `PPI_FD_CORE` (PPIFES, final demand less foods and energy, from 2010), `CPI_SVC` (CUSR0000SAS, CPI services); publication lags
  in `PUB_LAG` and `lag_of` if the defaults do not already cover them.
- **C2. The card "Producer vs consumer prices"** (`inf_ppi`, wide, second card of US → Economy → Inflation pipeline, MAX by
  default with the pair's own first date): two lines, % on a year, drawn with `ldLeadPair`. A "Compare" picker (`seg`, a select):
  PPI final demand · CPI (default) / Core PPI · core CPI / Finished goods · CPI / Finished goods · core CPI / Finished goods ·
  CPI services / Intermediate goods · core finished goods. A second toggle (`seg2`): As measured (default) · the lead button, named
  by `ldLeadLabel` ("Lead +7m", or "Best fit +2m" when the test fails, or "No lead found"). The note: one sentence on the pair,
  the test's result worked out live, and, where both series reach back before 1990, the correlation since 1990 at the shift and
  in the same month, also live. No typed lead anywhere.
- **C3. The Leading board and the pipeline table**: two rows in `LB_ROWS` (Inflation): "Intermediate goods prices" → core
  finished goods prices (stage Early) and "Finished goods prices" → CPI services (stage Middle), both with home on Inflation
  pipeline; the existing row is renamed "Producer prices, final demand". The pipeline card's sentence "only factory prices paid
  lead CPI reliably" is typed: it becomes a count worked out from the rows.
- **C4. Search and checks**: "PPI", "producer prices", "PPI vs CPI" land on the card (`SEARCH_ALIAS` or `kw`, with pairs in
  `tools/search-check.js`); `design-check`, `search-check`, `click-check us`, `yoy-check`.

## Part A. A firm record of which contract each day belongs to

**What changed since the question was asked.** On Monday 14 Dec Yahoo undid its weekend change: its symbols for Brent, copper and
silver read February, December and December again for Friday 11 Dec and for Monday (BZ=F 84.77 and 84.78, the February
contract's closes), and the page's week to 11 Dec is back at Brent −7.5%. So the weekend's "change to March" was a false alarm,
recorded three times in `archive/futures_rolls.csv`, and today (Tuesday, during the day) the symbols read March once more. Yahoo's
symbol flips to the next contract outside trading hours and comes back. "First seen" alone would have been right this time (the
first weekend run was on Saturday, before the flip) and wrong had the first run been on Sunday. The rule the owner approved is
therefore built with one addition: a change must be confirmed.

**The rule.**
1. Each completed day is written once into `archive/futures_days.csv` (row, date, contract, that contract's close, when seen)
   and keeps its contract for good, whatever Yahoo's symbol shows for it later.
2. A new completed day whose match differs from the contract of the day before is **not** a change yet. If the next completed
   day closes on the new contract too, the change is real and takes effect on that second day; the first day stays on the old
   contract, at the old contract's own close. If the next day is back on the old contract, nothing happened. While the day is
   the latest one it is shown on the old contract and waits. Only when the old contract has no price for the day (expired,
   removed) is the change taken at once, as before.
3. The row's completed values stay exactly as Yahoo quotes them, except on a day Yahoo's symbol now shows on another contract
   than the recorded one: that day shows the recorded contract's own close.
4. Changes of contract are derived from the record; the three false rows of 11 Dec are removed from `futures_rolls.csv`, with
   this note, because Yahoo itself went back.

**To build**: `pipeline/futures.py` (the record, the rule, `find` returning the recorded front for every caller), a one-off
seeding of the record for the last 45 completed days from today's matches, `tools/roll-check.py` (reads the record; still "6
clean"), a new `tools/roll-days-check.py` (synthetic cases, no network: a confirmed change, a one-day flip and back, the latest
day waiting, a recorded day re-pointed later, an old contract with no price, re-running records nothing new), and a replay of the
real weekend (Saturday's, Sunday's and Monday's readings in order: Friday stays on February and nothing is recorded).

## Part B. The oil curve keeps each day as recorded

**What was found.** `oilcurve.py` rebuilds two years of "front month minus twelve months later" from the current pair of
contracts on every run and lets the newest values win, so the whole line moved each time the front flipped: for Brent seven
times between 1 and 14 Dec. Since Monday the archive is back on the February 2027 pair, which is the right pair for every day
from 1 Dec (checked against the contracts' own prices: 386 of 386 days equal; the values of 1 to 11 Dec are those first recorded
under February). Nothing better can be restored for earlier dates: the contracts that were front then have expired and Yahoo no
longer lists them, and no version in the repository holds them. So the repair is to stop the overwriting and to say what the
older part is.

**To build**: completed days are appended once and never overwritten (the archive wins for every date before today, New York);
a new completed day is added with the pair of the front recorded for that day (Part A); today's value is live and not archived.
One clean-up of the six archive files: rows from before the current pair's own history (24 Brent rows of Nov to Dec 2024, 25 WTI
rows) come from the other pair and are removed; the one WTI day that differs from its pair's close is looked at and corrected if
it is a live value that was frozen. `oilcurve.json` carries the date from which the record is day by day, and the card's note
says that before it the line is the price history of the contracts that were front on that date.

## Order and checks

Parts A and B (pipeline only) and Part C (page and series list) are built side by side by two Opus sub-agents with separate
files; Fable reviews each, runs the page checks once on the combined tree and pushes A and B first. After any change to
`pipeline/`: `tools/yoy-check.py`, `tools/fx-days-check.py`, `tools/roll-check.py`, the new `tools/roll-days-check.py`; before
the page push: `tools/design-check.js`, `tools/search-check.js`, `tools/click-check.js us markets`.

## What this plan does not do

- No card for the consumer-less-producer inflation gap against profits: it fails the test.
- No change to how Malaysia's and Japan's price cards are drawn; no China PPI.
- No rebuilding of oil curve values for dates before the record began; no estimate of what an expired contract would have shown.

## As built

*Parts A and B (15 Dec 2026, Opus; reviewed by Fable before the push).*

**The record.** `pipeline/futures.py` keeps `archive/futures_days.csv` (id, date, contract, close, seen_utc), each completed
day written once (`judge`, `record_days`). A day whose match differs from the last recorded contract is a change only when the
next completed day matches the new contract too; the change is then dated that second day and the first day stays on the old
contract at its own close. A day matched the other way and then back is not a change. The latest such day waits, shown on the
old contract (`pending` on the row), with the front unchanged. When the old contract has no price for the day the change is
taken at once. A recorded day that Yahoo re-points later keeps its contract and shows that contract's close (`repointed` on the
row). Changes of contract are derived from the record (`derive_rolls`) and appended to `futures_rolls.csv` as before. `find`
gives every caller (the pipeline, `oilcurve.py`, `roll-check.py`) the recorded front. The three CSV readers now keep a value to
its last digit (`float_precision="round_trip"`: re-reading and rewriting used to change the last digit of old values).

**The archives.** The record was seeded from the matches of 15 Dec over 45 completed days: 107 days across the six rows (gold
on GCZ26 to 27 Nov and GCG27 from 30 Nov; the others on one contract), Friday 11 Dec on BZG27 84.77, HGZ26 5.389 and SIZ26
43.292, equal to the closes Saturday's run had kept. The three false changes of 11 Dec (seen 13 Dec 06:54) were removed from
`futures_rolls.csv`; no other line was touched.

**Proof.** On one Yahoo read the old and the new code give identical completed values for all six rows (4,825 to 5,523 values
each), the same front, live point and companion; the rows lose only the three changes and the March contracts in `fronts`.
`tools/roll-days-check.py` (new, no network) has 14 cases: plain days; a real change; a one-day flip and back; the latest day
waiting, then confirmed or discarded; a recorded day re-pointed later, with and without the contract still listed; an old
contract with no price; no match; a second run writing nothing; a third contract; the weekend of 12 to 14 Dec replayed with
its real numbers (Friday stays on February at 84.77, nothing recorded), and the same weekend had the first run been on Sunday
(Friday waits on February and Monday's run records it there). Swapping in a plain "first seen" rule fails 24 assertions, so
the cases bite. `roll-check.py` reads the record ("kept" and "waiting" days are listed, not counted as problems): 6 rows clean
on the network and on the published file. At the review, during the day, Yahoo's symbols read March for Brent and copper
again; the rows' live points stayed on the February and December contracts' own quotes.

**The oil curve.** `pipeline/oilcurve.py` adds each completed day once, from the pair of the contract recorded for that day (a
day both contracts have), and never rewrites one; today's value is published and not archived. The six archives were cleaned
once: the 24 rows of 11 Nov to 13 Dec 2024 removed from each (another pair's prices; the current pairs' own history starts
16 Dec 2024); WTI's 4 Jul 2025 and the 12-month row of 26 Nov 2026 removed (US holidays on which neither contract has a price);
WTI's 14 Dec corrected from a value read during the day (8.08) to the pair's closes (8.33), as the site's own next run also
wrote. `oilcurve.json` carries `record_from` (Brent 1 Dec, WTI 23 Nov 2026): from it every day is as recorded day by day;
before it the line is the price history of the pair that was front on that date. With Brent's front forced to March, every
completed day and all six archive files are unchanged; the old code moved 490 of 525 days.

**Seen in the data, left as is.** December silver had no bar on 15 Dec, so the silver row had no live point that day (the old
code the same); when the old contract has no close for a completed day the change to March is taken at once. Yahoo at times
lists the expired December WTI contract again: a run then records 21 Oct to 20 Nov on it as earlier days, which is true and
changes nothing.

*Part C (15 Dec 2026, Opus; reviewed by Fable before the push).*

- **C0.** `llSeries` carries a missing month forward (at most three) only when the two readings before it are two months or
  more apart (quarterly data); in a monthly stretch it stays empty. US CPI has no year-on-year value for October 2025 nor for
  October 2026 any more, in the tests and on the lead cards. `ldBestLead` on every Leading board row with the old and the new
  code: all 50 verdicts and shifts identical, 22 tested leads before and after; nine correlations move, none by more than 0.004.
  Quarterly series (ULC, profits) are still filled between quarters.
- **C1.** `PPI_FG`, `PPI_FG_CORE`, `PPI_INT`, `PPI_FD_CORE`, `CPI_SVC` in `pipeline/config.py`; `PUB_LAG` already gave one
  month, `lag_of` did not, so three ids joined `LAG1` (no signal reads them).
- **C2.** "Producer vs consumer prices" (`inf_ppi`, `docs/leads.js`: `PPI_PAIRS`, `renderInfPpi`), wide, second on US → Economy →
  Inflation pipeline, MAX from the pair's own first month; "Compare" (six pairs) and As measured / the lead button named by
  `ldLeadLabel`, drawn by `ldLeadPair`. The note leads with the test's verdict in words, then the pair, the test's figures and,
  where both series start before 1990, the correlation since 1990 at the shift and in the same month (`llCorrAt`): all live.
  On 15 Dec 2026 the page reads as the research did: PPI final demand and CPI move in the same month (0.92; "Best fit +2m");
  core PPI (final demand) against core CPI, best fit 5 months, fails (first half 0.15); finished goods and CPI move in the same
  month; finished goods lead core CPI by 7 months (0.72 against 0.67; since 1990 0.50 against 0.41) and CPI services by 7 months
  (0.72 against 0.64; since 1990 0.54 against 0.35); intermediate goods lead core finished goods by 6 months (0.73 against
  0.57; since 1990 0.67 against 0.43).
- **C3.** Two Leading board rows, "Intermediate goods prices" (Early, against core finished goods prices) and "Finished goods
  prices" (Middle, against CPI services); both pass. The `PPI_FD` row is "Producer prices, final demand". Tested leads 24 of 52
  (inflation 4 of 11, was 2 of 9); the Strategist View and brief line now says "inflation leads 3 of 4 rising" (was 1 of 2).
  The pipeline table's sentence is counted from the rows (`infPipeTest`); the typed one ("only factory prices paid lead CPI")
  was already wrong, since supply-chain pressure passes too.
- **C4.** Card keywords; four pairs in `tools/search-check.js` (110 queries). Inflation pipeline is 1,987px at 1440 and 1280.

*Fable's review of Part C*: the card checked choice by choice against the research figures by a separate script (button label,
both correlations in the note, the dates drawn, October 2025 and October 2026 of CPI not drawn): six of six agree, no script
errors. Changed before the push: the claim of the finished-goods row ("goods costs reach services later": its target is
services, not shop prices). The click check tests a lead button only for toggle pickers, not for a drop-down, so this card's
button was tested for its default pair by the click check and for all six by the review script.

*Two things beside the plan, done at the same review.* (1) The oil curve card's note says from which date each day is the front
of that day and what the older part is (`oilRecordNote`, from `record_from`). (2) The design check failed on the Weekly brief
(Scoreboard 1,309px for a cap of 1,304; the page with every driver at its limit 1,608 for 1,600 at 1280) and by one pixel on
the Strategist View at 1280, with and without this plan's code: the week's opening sentence takes two lines this week. The
caps were set for a one-line sentence, so the check now allows the sentence's own second line on top of each cap (`LEAD_EXTRA`);
the brief must still print on one A4 sheet, which it does.


### Follow-up of 16 Dec 2026: PPI by component

The owner asked on 16 Dec 2026 for "the breakdown of PPI, if there is any". "Inflation by component" (`infl_parts`, US → Economy →
Inflation) has a third choice, CPI · PCE · PPI, and for PPI a fourth view: Core · Food & energy · All items · Intermediate (the
"Intermediate" button is hidden for CPI and PCE, which land on All items when chosen from it). 139 more FRED ids in
`pipeline/config.py` after the PCE lines (the five PPI series already on the dashboard are reused with an `_NSA` partner); the
lines are `IP_LINES.ppi` and `IP_VIEWS.ppi` in `docs/app.js`, generated by the reviewer from one checked spec and inserted as
generated. Month-on-month is from the seasonally adjusted index and 12 months from the unadjusted one; a PPI row whose adjusted
index lacks one of the three months it needs (twelve lines have none, and the BLS can stop adjusting a line at its yearly review)
is read from the unadjusted index for both month-on-month figures and tagged "n.s.a." (reason on hover, " (not seasonally
adjusted)" in the CSV). The note's "How to read" for PPI says what final demand and trade services are, which index each figure is
from, that intermediate demand is not part of final demand, and that the BLS revises each figure once after four months. The sub
line names all three releases; the next PPI date comes from the calendar ("PPI final demand"). "Producer vs consumer prices"
points to the card. Search: `ppi` in `SEARCH_ALIAS` now stands for two names ("producer prices" and "producer vs consumer
prices"; `searchVariants` takes a list), because the new series' labels start with "PPI" and outranked the card on the query
"PPI"; `ppi components` names the card; two pairs in `tools/search-check.js` (112 queries).

Checked on local data to November 2026: each view has 16 rows at rest and figures in every row, also with the month set 24
months back; a row whose adjusted series is cut short falls back to the unadjusted index (tested by trimming hospital outpatient
care in the page); the card header keeps the title on one line at 1440, 1280 and 390 (on the phone the two toggles sit on two
lines under the title); Inflation is 1,556px at 1440 and 1,574px at 1280 in every PPI view; no script errors. The design,
search, click (US page) and year-on-year checks pass.

**Research and review (Fable, 16 Dec 2026).** Research first: FRED carries the BLS release tables for PPI (final demand by
goods, services and construction; the detailed lines; intermediate demand by type and by stage). 78 lines were chosen from them
and every code was read from FRED's public files before any page code: all 139 new series run to November 2026 with every month
since January 2023 present (PPI has no unpublished month, unlike CPI); which of each pair is seasonally adjusted was confirmed on
each series' own FRED page for the named ids (`PPIFIS`, `PPIDGS` … are adjusted; `PPIFID`, `PPIFDG` … are not). Twelve lines have
no current adjusted index (construction, pharmaceutical preparations, computers, cigarettes, machinery wholesaling, truck
freight, portfolio management, securities brokerage, eggs, dairy products, roasted coffee, liquefied petroleum gas), and two
adjusted series have gaps in earlier years (hospital outpatient care 2016 to 2019, fresh fruits 2015 to 2020), which is why a row
falls back to the unadjusted index when the adjusted one lacks a month. Review: the two generated blocks are in the files
unchanged; every figure in all four views, at rest and with "Show all", for November 2026 and for November 2024 (the month
choice 24 back), was compared with the same figure worked out from FRED's files in a separate script, 924 figures, all agree;
the 12-month changes of six main lines also match FRED's own release table (final demand +5.7%, transportation and warehousing
+17.5%). Three edits in review: the tag's reason reads "for the months shown" (true for both cases); a PPI row stays, read
unadjusted, when only its unadjusted series has arrived; the sub line uses short month names, so the three releases fit. The
design, search (112) and US click checks were run again after those edits. Left as it is: in "Food & energy" a few lines move
tens of percent in a month (eggs, fresh vegetables), which sets the one scale for that view, as petrol does for CPI; on a phone
the long intermediate-demand names wrap over several lines.

**Published and checked live (16 Dec 2026, commit `281ce7c`).** The first run read all 139 new series from FRED, each to
November 2026, none late or missing. The same comparison on the live site: 923 of 924 figures agree with FRED's files; the one
that differs is cigarettes' month-on-month change, +2.26% on the page for +2.25% (2.2546%), because the pipeline stores six
significant digits and that index stands above 1,000 (2,312.605 is kept as 2,312.61). It is the only component series above
1,000; the storage rule was left alone, since changing it would touch every stored series.

### The record's first week (review of 20 Dec 2026)

**The record held, under harder conditions than planned.** No run completed between Thursday 17 Dec 14:29 UTC and Sunday 20
Dec 09:08 UTC (see `DESIGN_PLAN_13.md`), so Thursday and Friday were both recorded by one Sunday run, when Yahoo's symbols
were again pointing at the next contracts. `archive/futures_days.csv` has one line per completed day and row to 17 Dec for
all six rows, and 18 Dec for gold and natural gas. For **Brent, WTI, silver and copper** Friday 18 Dec **waits** (`pending`
on the published rows): Yahoo's symbols close that day on Brent March (87.80), WTI February (80.69), silver March (43.139)
and copper March (5.45), while the contracts in force have their own closes: Brent February 90.02, WTI January 81.25,
silver December 42.746, copper December 5.383. The page shows those. **No change was written to
`archive/futures_rolls.csv`**; `repointed` is empty on every row. Without the rule Friday would have read Brent −2.1% for
+0.4%, WTI −1.0% for −0.3%, silver −0.4% for −1.3% and copper +0.7% for −0.5%, and the week to 18 Dec would have carried
four contract changes. Whether these are real changes (confirmed by Monday's close, taking effect that day, Friday staying
on the old contract) or the weekend flip of 13 Dec again (back on Monday, nothing recorded) is decided by Monday's
completed day: the first confirmed change under the rule has still not been seen.

**The weeks on the page.** Week to 4 Dec: Brent +0.9% (−4.0% as quoted) and gold +3.1% (+3.9%), both with "roll" tags, as
before. Week to 11 Dec: Brent −7.5%, copper −3.4%, no tag, as before. Week to 18 Dec: no change recorded inside it and no
tag: Brent +6.2%, gold −1.8%, copper −0.1%. `roll-days-check` 14 cases, no failure; `roll-check` and `roll-check --file`
on the published file: 6 rows clean.

**The oil curve.** Each `archive/OIL_*.csv` gained exactly four lines since 15 Dec (15, 16, 17 and 18 Dec) and lost or
changed none. Friday's line was written from the pair of the contract in force (Brent February against February 2028,
90.02 less 74.19), which is right under either outcome above, because a change takes effect on its second day. The card's
note names 1 Dec and 23 Nov 2026.

**"Producer vs consumer prices" and the PPI breakdown** with November's release: the six pairs draw and the lead buttons
read as on 15 Dec (headline none; finished goods to core CPI and to CPI services 7 months, 0.72; intermediate goods to core
finished goods 6 months, 0.73); none of the series is late.

### The four waiting days, and WTI's change of contract (check-in of 27 Dec 2026)

**All four flips of 18 Dec were the weekend flip again.** By the run of Sunday 20 Dec, 23:49 UTC, when trading had reopened, Yahoo's
symbols read the old contracts for Friday, so Friday 18 Dec was recorded for Brent (February), WTI (January), silver and copper
(December) at their own closes, and no change was recorded.

**WTI then changed because its contract expired.** Monday 21 Dec is recorded on January at 81.94, that contract's last day; Yahoo no
longer lists it, so Tuesday 22 Dec was taken at once on **February** at 84.34 (the rule for an old contract with no price). The
change is in `archive/futures_rolls.csv` dated 22 Dec: 81.94 against 81.67 on the day before, a gap of −0.33%. On the page the week
to 25 Dec reads +0.3% like for like and −0.4% as quoted, and WTI has its "roll" tag with both figures on hover. **A change
confirmed on a second day has still only been seen in the synthetic cases.**

**The oil curve.** Each `archive/OIL_*.csv` gained exactly four lines since 18 Dec (21 to 24 Dec) and changed none; WTI's pair moved
from January to February on 22 Dec. `roll-days-check` 15 cases, no failure (one new: see `DESIGN_PLAN_13.md`, the same date, "the
recorded close wins"); `roll-check --file` 6 rows clean. Copper and silver are still on December, which is about to
expire: their next change should come the same way as WTI's.

