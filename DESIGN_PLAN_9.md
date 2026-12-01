# Design plan 9: silver miners vs chip stocks, and a global cycle composite

**Status (1 Dec 2026): approved by the owner ("go with the defaults": all seven decisions as recommended) and built the
same day, Steps 1 to 4, one commit each. See "As built" at the end.**
Written after the owner sent two exhibits and asked: "Are you able to find something like these 2 chart or make one close
to it?" The first is a broker's chart of chip stocks (SOX) against silver-mining stocks "leading by 4M"; the second is a
bank's proprietary global cycle indicator, drawn with its peaks and troughs, and a table of its seven parts.
`CLAUDE.md` rules still apply.

## The two answers

1. **Silver miners vs chip stocks: yes, almost exactly, and the "4 months" holds on the dashboard's own test.** The
   silver-miners index in the exhibit is tracked by a listed fund with free prices since April 2010. Tested with the
   dashboard's lead rule, silver miners lead chip stocks by 4 months (+0.62 against +0.44 in the same month). The link is
   recent, though: weak before 2020, strong since. The card will say so.
2. **The global cycle chart: not the bank's own series, but a close reconstruction, yes.** The bank's indicator is
   proprietary. Six of its seven parts are public data, and a composite built from them gives a similar wave from 1990
   with twelve peaks and twelve troughs. The seventh part (analysts' earnings revisions) is licensed and is left out; it
   would change the line very little. The composite describes where the world economy is. It does not lead the stock
   market, and its turns are only visible about five months late; the card will say that too.

## What the planning checks found (1 Dec 2026)

**Silver miners vs chip stocks**

1. **The data.** The exhibit's index is the one tracked by the Global X Silver Miners ETF (ticker `SIL`), on Yahoo from
   20 Apr 2010 (4,180 days; 69.85 on 30 Nov 2026, the exhibit's index read 64 ten days earlier). Chip stocks are `SOX`,
   already in the store. Nothing licensed is needed: the fund's price stands in for the index, and the card says so.
2. **The dashboard's lead test** (`ldBestLead`, % on a year, searched over 2 to 18 months): **passes at 4 months**,
   +0.62 against +0.44 in the same month, halves +0.28 / +0.76, 15 years (184 months). The reverse (chips leading
   silver miners) fails. Junior miners (`SILJ`) give the same answer; the silver price itself fails ("weak link").
3. **The link is recent.** At 4 months: +0.28 for 2011–2019, +0.76 for 2020–2026. In prices, as the exhibit draws it:
   +0.96 at 4 months since Jun 2024 (+0.78 on the same day), but −0.31 for 2010 to May 2024. The first-half figure
   (+0.28) is just above the test's pass mark (0.25), so a few months of data could turn "Lead +4m" into "Best fit +4m".
4. **No settled reason links the two.** Both rise with liquidity and risk appetite, and silver goes into electronics and
   solar cells. The card presents it as a market signal to watch, with its measured record, not as a law.

**The global cycle composite** (prototype built on real data, 443 months)

5. **Six public parts** (all reachable by the pipeline; histories from 1990 or earlier):

   | Part | Public series | From |
   |---|---|---|
   | Industrial confidence | OECD business confidence, G20 (amplitude adjusted) | 1980 |
   | Consumer confidence | OECD consumer confidence, G20 | 1980 |
   | Capacity utilisation | OECD business surveys: US (monthly) and euro area (quarterly) | 1980 / 1985 |
   | Unemployment | OECD, G7 unemployment rate | 1991 |
   | Producer prices | US all commodities (FRED `PPIACO`), Japan (Bank of Japan, already held) | 1913 / 1970 |
   | Credit spreads | Moody's Baa yield less the 10-year Treasury (already held) | 1986 |

   The bank's seventh part, analysts' earnings revisions, comes from a licensed database. Adding trailing US earnings
   (Shiller) in its place moves the composite almost not at all (correlation 0.99), so it is left out and named as missing.
6. **Euro-area producer prices have no current free feed that planning could reach**: the ECB series stopped in Sep 2025
   and Eurostat's API was not reachable from the planning session. With or without them the composite is the same
   (correlation 0.998, same twelve peaks and troughs). The plan builds on the US and Japan and adds the euro area only if
   Opus finds a current series.
7. **The method that worked** (one rule for every part, printed on the card): each part is counted in standard
   deviations from its own average since 1990. Confidence, producer prices (% on a year) and credit spreads (upside down)
   enter as they are; capacity utilisation and unemployment (upside down) enter as their change on a year, because their
   levels drift over decades. The composite is the plain average of the parts.
8. **Peaks and troughs**: a trough is called once the line has risen 0.25 from its low, a peak once it has fallen 0.25
   from its high. Since 1990 that gives 12 troughs and 12 peaks, close to the cadence in the exhibit: troughs in Feb 1991,
   Oct 1998, Oct 2001, Mar 2009 (−3.2), Jul 2012, Feb 2016, Apr 2020, mid-2023; peaks in Dec 1994, Nov 1997, Jan 2000,
   May 2007, Feb 2011, Jun 2014, Jan 2018, Apr 2021 (+2.1). A turn is called 5.5 months after it happens on average
   (between 2 and 13).
9. **What it has meant for equities** (S&P 500, from the month a turn was called): after a trough, a median +16.7% in
   12 months, up 10 times of 12; after a peak, +6.6%, up 8 of 12; in all months, +12.0%, up 80%. Before 2008 the gap was
   small (+11.9% after troughs, +9.3% after peaks). Twelve cases each, and the figures move with small changes of method
   (a version with euro-area prices gave +13.4% after troughs): thin evidence.
10. **It follows the market.** The S&P 500's change on a year lines up best with the composite two months later (+0.57;
    +0.50 in the same month; +0.09 with the composite six months ahead). The dashboard's test will read "follows rather
    than leads": context.
11. **Today** (parts to Sep–Nov 2026): composite about +0.1, close to its average; consumer confidence very low (−2.0),
    producer prices high (+1.8), credit spreads tight (+0.9). The last turn called is a trough (mid-2023, called early 2024).
12. **Both cards fit where a reader would look.** AI → Chip cycle is 2,118px with the new card (it pairs with "Korea chip
    exports vs KOSPI", which sat alone); Regime & Leading → Global business cycle is 2,161px with the composite as its
    first card. Budget 2,300.

Prototype pictures (real data, drawn on a local copy of the page) were shown to the owner on 1 Dec 2026.

## Step 1. Data (`pipeline/config.py`, `pipeline/leads.py`, `pipeline/signals.py`)

- **Yahoo list**: `("SIL_MINERS", "SIL", "Silver miners (Global X Silver Miners ETF)", "Commodities", "price", "USD")`,
  beside Silver. First check that no commodity-only table or tile (Markets → Commodities, the Weekly brief's scoreboard)
  picks up everything in that group; if one does, use "Equities · US sectors" instead.
- **FRED list**: `PPI_ALL` ← `PPIACO` ("Producer prices, all commodities"), from 1985 (the optional start element).
- **`global_cycle(fred, asia)` in `leads.py`**, on the pattern of `excess_liquidity` (same OECD reader, keep the previous
  file when a source fails):
  - OECD `DF_CLI`, key `G20.M.BCICP+CCICP...AA...H` from 1985: business and consumer confidence.
  - OECD `DF_BTS`, key `USA+EA20.M+Q.CURT......`: capacity utilisation, US monthly and euro area quarterly (a quarter is
    stamped at its first month; carry it to the two months after). Part = change on a year, US 0.6 and euro area 0.4.
  - OECD `DF_KEI`, key `G7.M.UNEMP....`: G7 unemployment rate. Part = change on a year, upside down.
  - Producer prices: `PPI_ALL` % on a year (0.75) and `JP_PPI_YOY` (0.25). If a current free euro-area series is found
    (Eurostat `sts_inpp_m`; the ECB's `STS.M.I9.N.PRIN.NS0020.4.000` ends Sep 2025), use 0.50 / 0.33 / 0.17 and say
    so in `_meta`; if not, record that the euro area is left out.
  - Credit spreads: `BAA_10Y`, last reading of the month, upside down.
  - Each part: (value − its mean since Jan 1990) ÷ its standard deviation since Jan 1990.
  - Composite `LD_GC`: the plain average of the parts. A month is published once at least four parts have a reading
    for it; a missing part is carried from its last reading for up to three months. From Jan 1990.
  - Turns: the rule of finding 8 with 0.25. `LD_GC_STATE` is +1 from the month a trough is called and −1 from the month
    a peak is called.
  - Write `LD_GC`, `LD_GC_IND`, `LD_GC_CON`, `LD_GC_CAP`, `LD_GC_UNE`, `LD_GC_PPI`, `LD_GC_CRD`, `LD_GC_STATE` (group
    "Macro · Global cycle", unit "sd") and `_meta.gc = { start, rule: 0.25, turns: [[kind, month of the turn, value,
    month called], …], ppi: [economies used] }`. The page reads the rule and the turns from `_meta`, so the note and the
    code cannot disagree.
- **Publication delay**: `"LD_GC"` in `LAG2` (`signals.py`) and 2 months in `PUB_LAG` (`app.js`, with Step 3).
- Acceptance: `SIL_MINERS` starts 20 Apr 2010; `LD_GC` runs from Jan 1990 with 12 troughs and 12 peaks, about −3.2 in
  Mar 2009, about +2.1 in Apr 2021 and about +0.1 for Sep 2026; Data health shows the new series live. Push this step and
  let the workflow publish it before Steps 2 and 3, then refresh the local `docs/data` copy from the live site (FRED is
  not reachable from the build session).

## Step 2. "Silver miners vs chip stocks" (`docs/app.js`, `buildChip`; AI → Chip cycle)

- Card `chip_silver`, half width, placed right after `chip_korea` (the two then share a row), `defaultRange: '3Y'`,
  `earliest` Apr 2010, `kw: ['silver stocks', 'silver miners', 'SIL', 'semis', 'SOX']`.
- `seg` "Prices · % on a year" (`silView`, default Prices, as in the exhibit); `seg2` "As measured · Lead" (`silLead`,
  default Lead), relabelled by `ldLeadLabel` from `ldBestLead('SIL_MINERS', 'yoy', 'SOX', 'yoy')`.
  - **Prices**: daily closes on two axes (`drawPair`); with Lead on, silver miners are drawn the measured number of months
    later (`t → addMonths(t, k)`, `_src` kept so the date stays true) and the time axis runs that many months past today.
  - **% on a year**: `ldLeadPair` as on the other lead cards.
- Note, every figure worked out live: one takeaway ("Silver miners have fallen 8% in the last 4 months, the stretch that
  chip stocks have yet to follow."), then the measured sentence (`leadNote`), then "The test is on yearly changes; the
  chart shows prices.", then the era sentence from `llCorrAt` ("The link is recent: at 4 months the correlation was +0.28
  before 2020 and +0.76 since."), then what the line is ("the Global X Silver Miners ETF, which tracks the index of
  silver miners in the original chart, with dividends") and that no settled reason links the two.
- `LL_PAIRS`: silver miners → chip stocks (SOX). Tile set for Chip cycle gains "Silver miners, 3M" (% change in three
  months; second line from the test: "leads chips 4 m" or "context").
- Never named after the broker; never shown as the index provider's own values.
- Acceptance: the button reads "Lead +4m"; the note gives +0.62 against +0.44 and halves +0.28 / +0.76 (figures may move
  by a few hundredths); pressing each toggle moves the chart (`click-check.js ai`); Chip cycle stays under 2,300px at
  1440 and 1280.

## Step 3. "Global cycle composite" (`docs/leads.js`; Regime & Leading → Global business cycle; `pipeline/signals.py`)

- Card `gl_cycle`, wide, first in the sub-tab (before `bc_all`), `defaultRange: 'MAX'`, `earliest` Jan 1990,
  `kw: ['global cycle', 'cycle indicator', 'capacity utilisation', 'peaks and troughs']`, `seg` "Composite · Parts".
  - **Composite**: the line with a light fill to zero, ● at each trough and ○ at each peak (from `_meta.gc.turns`; the
    tooltip gives the month it was called). Sub-line: "Standard deviations from its average since 1990. ● trough · ○ peak."
  - **Parts**: a table of the six parts (what it measures, now, three months ago, ▲▼, latest month) and a muted seventh
    row: "Earnings revisions: analysts' upgrades less downgrades: licensed data, left out".
- Note, worked out live: the level, its direction over three months and the last turn called; then the record from
  `LH_SPX` ("After the 12 troughs called since 1990 the S&P 500 rose a median 17% in the next 12 months (up 10 times of
  12); after the 12 peaks, 7% (up 8 of 12); in all months, 12% (up 80%). Few cases: context, not a signal."); then the
  method in two sentences (finding 7, the rule and its number from `_meta`); then the caveats: a reconstruction on public
  data of the idea behind a bank's global cycle indicator, six of its seven parts; a turn is called about five months
  after the fact (the average worked out from the turns); the data are revised, so the record flatters; the test's
  verdict against the S&P 500 from `ldBestLead` ("follows rather than leads").
- Tile "Global cycle" first on that sub-tab (value in sd; second line "rising" or "falling", then "trough called
  Feb 24" after " · "), with a `TILE_SETS` entry for the sub-tab so the four confidence tiles stay.
- **Leading board**: one `LB_ROWS` line (group "Global & Asia", against the S&P 500, home this card), modelled on the
  excess-liquidity row. It will read as context.
- **Signals**: two rules in `signals.py`, tested like every other rule (both directions alike): "Global cycle composite:
  trough called → S&P 500" (`LD_GC_STATE` > 0) and "… peak called → S&P 500" (< 0). The engine sets their tier; nothing
  about their record is typed.
- Wording: never the bank's name or its indicator's name, anywhere (card, tiles, search words, CSV).
- Acceptance: 12 ● and 12 ○ on Max; the sub-tab is under 2,300px at 1440 and 1280; the two rules appear on Signals with
  a tier; the Leading board shows the row as context; design check, `search-check.js` and `click-check.js regime` pass.

## Step 4. Guardrails and notes

- `tools/search-check.js`: "silver miners" → `chip_silver`; "global cycle" → `gl_cycle`. A passing design check rewrites
  `docs/find.json`: commit it.
- `CLAUDE.md`: the two cards and their rules (the fund stands in for the index; six parts, the seventh licensed; the
  method and the turn rule live in `_meta.gc`; reconstruction, never the bank's series or name); the licensed list gains
  the bank's indicator and analysts' earnings revisions. `DESIGN_PLAN_9.md`: status and an "As built" list.

## Decisions for the owner (defaults in brackets)

1. **Silver miners are shown through the listed fund that tracks the index** (free, daily, from 2010). [Yes.]
2. **The silver card opens on prices, as in the exhibit, with "% on a year" one click away**, and shows the lead the
   dashboard measures, with the sentence that the link is recent. [Yes.]
3. **The cycle chart is called "Global cycle composite" and is read in standard deviations from its average**, like the
   dashboard's other composites, not on the bank's 50-line scale and never under its name. [Yes.]
4. **Six parts; earnings revisions are named as left out.** [Yes. Trailing US earnings would add almost nothing.]
5. **Two signal rules for the called troughs and peaks**, graded by the signal engine like every other rule. [Yes.]
6. **One line for the composite on the Leading board.** [Yes; it will show as context.]
7. **Homes**: AI → Chip cycle, and Regime & Leading → Global business cycle. [Yes; no new sections.]

## Do not change

The lead test's rule; other cards; the menu and sections; card keys; licensed-data rules.

## As built

**Step 1 (1 Dec 2026).**
1. `SIL_MINERS` (Yahoo `SIL`) is filed under "Equities · Global", not "Commodities": the Performance table groups markets by
   that field, and a silver-mining fund belongs with shares there. `PPI_ALL` (FRED `PPIACO`) from 1985.
2. `global_cycle` in `leads.py` as planned. Euro-area producer prices are left out: the ECB's series end in Sep 2025 for
   every euro-area code (checked with a wildcard query on 1 Dec), and Eurostat's API was not reachable from the build
   session; `_meta.gc.ppi` and `ppi_note` say so. A month is published once four parts have a reading for it, so the
   composite currently ends in Sep 2026 (+0.07). Checked on today's data: 441 months from Jan 1990, 12 troughs and 12
   peaks, −3.17 in Mar 2009, +2.12 in Apr 2021; the last turn called is the trough of Jun 2023 (called Feb 2024).
3. `LD_GC` is in `LAG2`.

**Step 2 (1 Dec 2026).** `chip_silver` "Silver miners vs chip stocks" on AI → Chip cycle, beside "Korea chip exports vs
KOSPI" (the two now share a row): Prices (default) · % on a year, As measured · Lead. On today's data the button reads
"Lead +4m", the note gives +0.62 against +0.44 in the same month, halves +0.28 / +0.76, and "at 4 months the correlation was
+0.28 before 2020 and +0.76 since". When the link fails the test, the prices view draws the best fit with the "context
only" sentence, as `ldLeadPair` does. Tile "Silver miners, 3M" (second line "leads chips 4 m" or "context"); `LL_PAIRS`
gains the pair. Chip cycle: 2,118px at 1440, 2,154px at 1280. Design, search and click checks pass.

**Step 3 (1 Dec 2026).** `gl_cycle` "Global cycle composite", first on Regime & Leading → Global business cycle: Composite
(line with a light fill, ● troughs and ○ peaks from `_meta.gc.turns`, hover gives the month each was called) · Parts (the six
parts in sd, three months earlier, latest month, and the licensed seventh named as left out). The note is worked out live:
"+0.07 (Sep 2026), higher than three months earlier; the last turn called was a trough (Jun 2023, called Feb 2024). After
the 12 troughs called since 1990 the S&P 500 moved a median +16.7% in the next 12 months (up 10 times of 12); after the 12
peaks, +6.6% (up 8 of 12); in all months, +12.0% (up 80%)", the method, "on average 5.5 months after the turn itself", the
reconstruction and euro-area caveats, and the lead test's verdict ("context (follows rather than leads)"). The card is
dated by the composite (Sep 2026), not by the S&P 500 its note reads. Tile "Global cycle" first, with a `TILE_SETS` entry
so the four confidence tiles stay; Leading board row "Global cycle composite (a reconstruction)", shown as context;
`LD_GC` in `PUB_LAG` (2 months). Signal rules `gc_trough` and `gc_peak` (family "Global breadth", target the S&P 500, the
turn rule imported from `leads.py`): tested locally with the engine's own study, both grade "Context only" (12 events each;
the trough rule is on since Apr 2024). Global business cycle: 2,161px at 1440 and 1280 (2,105 with Parts). Design, search
and click checks pass (regime, signals).

**Step 4 (1 Dec 2026).** `search-check.js` gains "silver miners" → `chip_silver` and "global cycle" → `gl_cycle` (83 of
83 pass); `docs/find.json` rewritten by the design check; `CLAUDE.md` carries both cards' rules and the licensed list gains
banks' proprietary cycle indicators and analysts' earnings revisions.

**Addendum: Styles (1 Dec 2026, owner's request).** The owner sent a bank's table of equity style preferences for when its
cycle indicator is rising or falling and asked for it on the composite. The bank's preferences are its own and the dashboard
never shows overweight or underweight, so the card measures the same question instead: a third view, Composite · Parts ·
**Styles**, a table of seven styles (Value IWD, Growth IWF, Quality QUAL, Risk SPHB less SPLV, Momentum MTUM, Dividend DVY,
Small size IWM, each less SPY, monthly with dividends) in months when the composite was rising or falling as known at the
time, with the share of months ahead, the gap and whether it is clear (Welch |t| ≥ 2; under 36 months a phase is "thin").
`IWM`, `DVY` and `SPY` join the Yahoo list. On data to Nov 2026 no style is clear over the full range; the largest gap is
high beta over low volatility (+17 points a year in rising months against falling ones), within what chance gives. The
Kenneth French data library would give global styles from 1990, but its download was refused in this environment, so the
table uses US funds (global style funds start in 2014 or later). Global business cycle with Styles open: 2,123px at 1440.
Design, search (84 of 84, "style tilts" → `gl_cycle`) and click checks (regime) pass.

## Later, if wanted (not in this plan's steps)

1. Euro-area and China producer prices in the composite, if free current feeds are found.
2. World equities (not only the S&P 500) as the test target, once the held history is long enough.
3. The same composite for Asia.
