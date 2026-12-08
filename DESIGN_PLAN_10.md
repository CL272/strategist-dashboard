# Design plan 10: charts from a YouTube research channel, and the ringgit interbank rate back to 2015

**Status (8 Dec 2026): approved by the owner ("go with the defaults": all six decisions as recommended). Step 1 built on 7 Dec
2026 (see "As built" at the end); Steps 2 to 5 built on 8 Dec 2026 inside Design plan 11 (charts 5, 9 and 10, Steps A to D; see its
"As built").**
Written after the owner asked for two things: go through a market-research channel on YouTube and "see if there is any
useful chart you can utilise from there", to be built by Opus afterwards; and "add the historical data for KLIBOR 3M over
the past 5 years using BNM API if there is". `CLAUDE.md` rules still apply.

## The two answers

1. **The channel: three things are worth building, two claims are worth being able to check, and the rest is left out.**
   Most of its charts are "history repeats" pictures: two or three past episodes laid over today. Tested on the dashboard's
   own data, pictures of that kind have no forecasting record (see check 3). What is worth taking:
   - **US public finances.** Six of its fifteen latest videos, and two more of its most viewed, are about the federal debt
     and the dollar, and the dashboard has no card on the subject at all. Three cards on free official data fill the gap.
   - **"Look-alikes".** A card that draws exactly the kind of overlay the channel uses (the past stretches most like the
     last one to three years, and what followed) and prints, on the same card, how often such overlays have been right.
   - **Margin debt as a share of GDP**, which is at a record on the dashboard's data; one more choice on a card that
     already exists.
2. **KLIBOR 3M: five years are there, and more.** Bank Negara's API holds the 3-month interbank rate daily from June 2015. The
   dashboard only starts in December 2023 because its first fill went back 36 months. Two things to know: the API's figure
   is the rate on actual interbank deals, not the KLIBOR fixing, and in the older years the 3-month tenor traded on only a
   few days a month.

## What the planning checks found (7 Dec 2026)

**What was reviewed, and what was not**

1. **27 videos**: the 15 latest (3 Oct to 2 Dec 2026) and the 12 most viewed of the last three years, from the channel's
   public feeds. For each: the title, the thumbnail and the three still frames YouTube publishes from inside the video,
   108 images in all. About a dozen of the frames are data charts with a readable title, series and source; the rest are
   presenters, quotes and graphics. **YouTube refuses cloud readers for the videos themselves**, so the narration and the
   other charts in each video were not seen; that refusal was not worked around. Descriptions are promotional only.
2. The channel's charts cite a paid data terminal as their source. Nothing of the channel's is copied: every idea below is
   rebuilt on public data, and the channel is never named on the dashboard.

**The main test: do "history repeats" overlays work?**

3. On the S&P 500 monthly since 1871 (Shiller), repeating this every third month from 1921: take the last 24 months, find
   the three past stretches whose path was closest (not overlapping, and old enough that the 12 months after them were
   already known), and take the median of what those three did next. **That called the direction of the following 12 months
   54% of the time. The market simply rose in 71% of those years.** The correlation between what the look-alikes did next
   and what happened was +0.01 (420 trials). Windows of 12 and 36 months give 52% and 54%. A close match to the past says
   nothing reliable about the next year; the card built in Step 3 will work this out live and say it.

**Chart by chart**

| # | Idea seen (where) | On the dashboard already? | Public data and what it shows | Verdict |
|---|---|---|---|---|
| 4 | US interest payments as % of GDP, against the dollar, with official projections (frame, 9 Oct) | No US fiscal card exists | FRED, quarterly from 1947: interest payments were $1,329bn a year in 2026 Q3 = 4.0% of GDP and 21.8% of federal revenue; debt held by the public 97.4% of GDP (Q2) | **Build** (Step 2) |
| 5 | "History repeats": 1929/1970/1999/2026, 1999/2021/2026, 1980/2011/2026, 1966–83 inflation against today (about 15 thumbnails) | The Playbook studies rule-based events; no overlay | S&P 500 monthly from 1871 and daily from 1990, Nasdaq 100 from 1990, CPI, fed funds, dollar and oil from 1959–71. No record as a forecast (check 3) | **Build with its record printed** (Step 3) |
| 6 | Margin debt ÷ GDP against the S&P 500, "exuberance" (frame, 15 Nov) | Margin debt ÷ M2 and ÷ currency | Held already. 4.38% of GDP in Oct 2026; record 4.61% in Jun 2026; 3.0% in Mar 2000, 2.86% in Jul 2007, 3.77% in Oct 2021 | **Build**, one more choice (Step 4) |
| 7 | Shares against AAA corporate bonds: "bonds fell first in 1999 and 2021" (frame, 8 Nov, and thumbnail) | Credit spreads; a corporate bond fund in the store | Moody's Aaa yield from 1950: the yield rose a point in a year with the S&P 500 near a 12-month high five times (1979, 1994, 1999, 2004, 2013); shares were higher a year later in four of the five (median +18%; any quarter: +10.5%, up 73%). Bond-fund returns against the S&P 500: best fit 3 months, +0.44 against +0.38 in the same month | Not a lead. **One Playbook event** so the record can be seen (Step 4) |
| 8 | Real personal income against the fed funds rate (frame, 21 Oct) | Both series held, no pairing | Income growth and the 12-month change in the funds rate move together (+0.38 same month, no lead either way) | **One line** in Lead-lag (Step 4) |
| 9 | KOSPI against the S&P 500, 1998–2002: "Korea turned first" (frame, 29 Sep) | Both held, no pairing | 2005–2026, % on a year: +0.50 in the same month, lower at every lead (+0.43 at 3 months). They move together | **One line** in Lead-lag (Step 4) |
| 10 | China liquidity, % on a year, "three months ahead of gold" (frame, 2 Dec) | BIS credit impulse (quarterly) | No current free feed for China's money supply was found (FRED's stops in Aug 2019; China sends none to the OECD). The public stand-in, the credit impulse, against gold: correlation +0.08 or less at every lead | **Leave out** |
| 11 | Core CPI by component, stacked (frame, Nov 2024) | Headline, core, sticky, median, shelter, goods; rents leading shelter | Needs the statistics bureau's yearly weights and careful arithmetic for little new information | Leave out (Later) |
| 12 | Recession probability from the yield curve; jobless claims; sentiment by party | All three exist (US → Recession watch, Growth & jobs, Housing & consumer) | – | Nothing to do |
| 13 | S&P 500 top-ten share "40%" (graphic) | Equal-weight index on US → Equities | Index weights are licensed | Leave out |
| 14 | IPO boom 1999/2021/2026; gold 1980/2011/2026 (thumbnails) | No | No free timely IPO feed checked; the dashboard's gold history starts in 2005 and FRED no longer carries a long gold price | Later |

**KLIBOR / interbank**

15. `api.bnm.gov.my/public/interest-rate/year/{y}/month/{m}?product=interbank` returns daily rows from **5 June 2015**
    (March 2015 and earlier return nothing). `bnm_interbank` in `pipeline/cbwatch.py` reads 36 months on a first
    run and two months after that, so `MY_IB_*` start in December 2023 and never reach further back.
16. **The 3-month tenor is quoted only on days it traded**: 13 days in Jun 2015, 9 in Jun 2016, none in Mar 2016, 6 in Jun 2018, 2 in Jun 2019, 2 in Jun 2020,
    5 in Dec 2021, 1 in Jun 2022, 7 in Dec 2022, 6 in Jun 2023, 11 of 18 in Jun 2024, 16 of 20 in Nov 2026. The overnight
    rate is there every day.
17. **It is not the KLIBOR fixing.** The API has no KLIBOR endpoint (`klibor`, `interbank-offered-rate`: not found) and no
    Monthly Statistical Bulletin table carries it (2.1 bank deposit and lending rates, 2.2 Islamic banks, 2.4 bill
    discount rates, 2.5 MGS). Bank Negara's old rates page now redirects to a new data portal, `data.bnm.gov.my`, which
    planning could not reach; it may publish the fixing.

## Step 1. Interbank history from 2015 (`pipeline/cbwatch.py`; `docs/alloc.js`, `docs/app.js`, `docs/sp.js`)

- **One-off refill.** `bnm_interbank`: besides the usual two latest months, read older months newest first until June
  2015, at most 40 months a run (one call each, 0.3 s apart), and remember how far back it has got in the series' meta
  (the `msb_years` pattern: `ib_from` on `MY_IB_ON`), so the refill finishes in three or four runs and then stops. A month
  that returns no rows counts as read. Existing readings are kept (`combine_first`), new ones win.
- **Thin days.** A reading is carried forward at most 10 days when the 3-month rate is combined with another series
  (`rgHedgeSeries` uses 7 days today: keep it), and charts draw it as dots joined by a line, never as a step.
- **Cards that gain history**: Central banks → BNM (3M interbank − OPR), Allocation → In ringgit (hedging cost; its note
  says "starts in December 2023": write the start from the data instead), Malaysia → Rates & bonds, the banks driver, the
  structured-products ringgit curve. Notes that read a percentile or "since" figure now cover eleven years: check each still
  reads sensibly, and say on the hedging card that before 2024 the 3-month rate traded on only a few days a month.
- **Name.** Keep "3-month interbank rate (Bank Negara)". `docs/sp.js` already calls it a "KLIBOR proxy"; add `klibor` to
  `SEARCH_ALIAS` so a search for it opens the BNM card, whose note says in one sentence what the difference is.
- **The fixing itself.** With the owner's leave (decision 4), ask for `data.bnm.gov.my` to be allowed and look once. If it
  publishes the 3-month KLIBOR fixing in a file or API, add it as its own series (`MY_KLIBOR_3M`) beside the interbank
  rate; if not, record that here and change nothing.
- Checks: `python3 pipeline/cbwatch.py` locally, first day on file 5 June 2015 once the refill has finished; no duplicate days; Data health
  unchanged for `MY_IB_*`.

## Step 2. US → Economy → "Public finances" (`pipeline/config.py`; `docs/more.js`)

New FRED series (quarterly unless said; add `PUB_LAG` entries):

| Id | FRED | What | From |
|---|---|---|---|
| `US_INT_PAY` | `A091RC1Q027SBEA` | Federal interest payments, $bn at an annual rate | 1947 |
| `US_FED_RCPT` | `FGRECPT` | Federal current receipts, $bn at an annual rate | 1947 |
| `US_DEBT_PUB` | `FYGFGDQ188S` | Federal debt held by the public, % of GDP | 1970 |
| `US_DEBT_FGN` | `HBFIGDQ188S` | of which held by foreign and international investors, % of GDP | 1970 |
| `US_DEBT_FED` | `FDHBFRBN` | of which held by the Federal Reserve, $bn (÷ GDP on the page) | 1970 |
| `US_DEFICIT_M` | `MTSDS133FMS` | Federal surplus or deficit, $mn, monthly | Oct 1980 |

A sub-tab pushed last on the US page (the `PF_SUB` pattern, group "Economy"), three cards:

- **`us_int` "Federal interest bill"** (wide, default MAX). "% of GDP" (default) · "% of revenue". Second axis: the
  average rate paid, interest ÷ debt held by the public. Note, worked out live: the latest figure, the highest since
  which quarter, the record and its date; then what it is (interest paid by the federal government in the national
  accounts, before the Federal Reserve's remittances and interest received, so it is higher than the budget's "net
  interest") and why it moves (the stock of debt × the rate it is refinanced at).
- **`us_debt` "Federal debt and deficit"**: debt held by the public, % of GDP (left); the deficit, 12-month sum as % of
  GDP (right, `US_DEFICIT_M` summed over 12 months ÷ the latest GDP).
- **`us_holders` "Who holds the federal debt"**: foreign investors, the Federal Reserve and everyone else, % of GDP,
  three lines; the note gives each share of the total now and ten years ago.
- Tiles for the sub-tab (`TILE_SETS.us`): Interest bill (% GDP) · Interest ÷ revenue · Debt held by public · Deficit,
  12M · Foreign-held share.
- Not built: the channel's link from the interest bill to the dollar (one cycle of quarterly data cannot test it) and
  official projections (a forecast; the dashboard shows what has been published as fact).
- `kw`: 'us debt', 'national debt', 'debt crisis', 'interest payments', 'budget deficit', 'treasury holders'.

## Step 3. "Look-alikes" (`docs/more.js`; Regime & Leading → Playbook)

One wide card, `la_chart`, title "Look-alikes: then and now", below the Playbook cards.

- **Pick a series** (drop-down): S&P 500 (monthly, 1871), Nasdaq 100 (1990), US dollar (1971), oil (1959), CPI inflation
  (1959), fed funds rate (1959). **Window** (toggle): last 12 · 24 (default) · 36 months.
- **The match** (the method checked in planning; print it in the note): the path is the log of the price less its value at
  the start of the window (for inflation and rates: the level less its starting level). Distance = the root-mean-square gap
  between two paths. Candidates are every past window that ended at least 12 months before the latest month; show the three
  closest that are at least one window apart.
- **The chart**: months from the start of the window on the x-axis; today's path in the selected colour and bold; the three
  look-alikes in colour, each running on for the 12 months that followed; a vertical rule at "today". Legend entries name
  each episode by its end month ("to Mar 2000").
- **"Also show"** (drop-down in the header group, `seg2`): none · 1929 · 1973 · 1987 · 2000 · 2007 · 2021. Lays the window
  ending at that year's market peak over the chart whether or not it is a close match, with its distance and its rank among all
  past windows, so a named comparison from a video or a broker's note can be checked.
- **The record, in the note's first sentence, worked out live for the series and window chosen** (cache per choice):
  repeat the exercise every third month through the series' history, using only what was known then, and report how often
  the three look-alikes' median called the direction of the next 12 months, how often the series simply rose, and the
  correlation between the two. For the S&P 500 at 24 months that is 54%, 71% and +0.01 (check 3). Fewer than 60 trials:
  "too short a history to say".
- A small table under the chart: episode · how close · what it did in the next 3, 6 and 12 months · and the same for
  today so far.
- Wording: "look-alike", "what followed", "matched"; never forecast, target, buy or sell. Dated by the series drawn.
- `kw`: 'analog', 'analogue', 'history repeats', 'then and now', 'overlay', 'fractal', '1929', '1999'.

## Step 4. Three small additions (`docs/app.js`, `docs/more.js`, `pipeline/config.py`)

- **Margin debt ÷ GDP** on US → Equities `us_margin`: a second toggle, "vs money" (as now) · "vs GDP". The GDP view draws
  margin debt as % of GDP (left) and the S&P 500 (right); the note gives the latest figure, the record and the peaks of
  2000, 2007 and 2021, all read from the data, and says the latest months use the last published quarter's GDP. Title
  becomes "Margin debt vs money and GDP".
- **A Playbook event**, "Bond yields up a point, shares at a high": the first month Moody's Aaa yield is at least one point
  above a year earlier while the S&P 500 is within 3% of its 12-month high, after 12 months without one. Needs FRED `AAA`
  (monthly, from 1919; id `AAA_YLD`, from `MACRO_START`). Planning found 1979, 1994, 1999, 2004 and 2013 on quarterly
  data; the Playbook's own table then shows what followed for each asset.
- **Two pairs in Correlation → Lead-lag** (`LL_PAIRS`): `['REALINC_XT', 'yoy', 'FEDFUNDS', 'chg', 'Real incomes → Fed
  funds rate']` and `['KOSPI', 'yoy', 'SPX', 'yoy', 'Korean shares → US shares']`. The page measures each live; planning
  found both "move together".

## Step 5. Guardrails and notes

- `CLAUDE.md`: a Design plan 10 paragraph at the top; bullets for the interbank refill (what the series is and is not),
  US public finances (the national-accounts definition), Look-alikes (the method, the record on the card, the wording) and
  the three small additions. Add to the licensed-data list: nothing from the channel, its frames or its data terminal.
- `tools/search-check.js`: pairs for 'klibor', 'us debt', 'interest bill', 'history repeats', 'margin debt gdp'.
- Before each push: `node tools/design-check.js` (the new sub-tab's height, tiles, no lone card; the Playbook sub-tab stays
  within 2,300 px), `node tools/search-check.js`; `node tools/click-check.js us regime cbwatch alloc my correlation`; commit
  `docs/find.json`. The full click check before the last push.
- One commit per step.

## Decisions for the owner (defaults in brackets)

1. **US public finances**: build the three cards? [Yes]
2. **Look-alikes**: build it, with the record printed on the card? [Yes]
3. **How far back for the interbank rate**: everything the API holds, from June 2015, or five years only? [From 2015]
4. **The KLIBOR fixing**: allow `data.bnm.gov.my` during the build so Opus can look for it? [Yes; if it is not there, keep
   the interbank rate under its own name]
5. **The three small additions** (margin debt ÷ GDP, the Playbook event, the two Lead-lag pairs)? [All three]
6. **China liquidity against gold**: left out because no free current feed was found. [Leave out]

## Do not change

- The channel is never named on the dashboard, and none of its images, figures or wording is used.
- Signals and their track records; the quits and margin rules in `signals.py`.
- The Playbook's existing events and its grey past-episode fan.
- `MY_IB_*` ids and the 7-day carry in `rgHedgeSeries`.

## Later, if wanted (not in this plan's steps)

- Core CPI by component, with the statistics bureau's weights.
- A long monthly gold price (World Bank commodity prices, from 1960) so Look-alikes can reach 1980.
- US IPO issuance, if a free timely source is found.
- The rest of the channel: a second pass from a browser on the owner's computer, where the videos themselves can be read.

## As built

**Step 1 (7 Dec 2026).** Decision 4 paid off: Bank Negara's open data portal publishes the KLIBOR fixing itself
(`data.bnm.gov.my/dataset/klibor_daily.csv`): one row per day and tenure, every business day from 3 January 2005 (5,635 days
of 3-month KLIBOR to 7 Dec 2026). So the dashboard now has 3-month KLIBOR for 22 years, not 5, under its own name
(`MY_KLIBOR_1M/3M/6M`; the 12-month tenor stopped on 4 Jan 2023 and is left out). Over the 402 days both are on file, KLIBOR
and the traded interbank rate differ by a few basis points (mean +0.01, range −0.17 to +0.08). KLIBOR replaced the interbank
rate on Central banks → BNM, the hedging cost on Allocation → In ringgit (now from 2005), the Malaysian banks driver and the
range-accrual reference. The interbank refill runs as planned (first run: back to Aug 2020; two more runs reach June 2015).
With twenty years behind it, the BNM gauge's "normal" premium of 3M KLIBOR over the OPR is +44bp (it was measured on the
interbank rate since Dec 2023 before), so today's +96bp reads as a funding or term-premium shift rather than rate pricing.
The structured-products ringgit pricing curve still uses the interbank rates.

