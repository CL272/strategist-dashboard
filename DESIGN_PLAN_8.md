# Design plan 8: memory chip prices under AI, search that finds every series, and a light tidy of sections

**Status (30 Nov 2026): approved by the owner ("go with the defaults": all eight decisions as recommended) and built the
same day, Steps 0 to 6, one commit each. See "As built" at the end.**
Written after the owner asked: "check if there is any way to get DRAM prices and park it under the AI theme", and "do you
think an overhaul of the tab / sections is necessary? … I want to keep it clean and professional, while making sure my
data is [there] whenever I need [it]". `CLAUDE.md` rules still apply; where a step changes a standing rule it says so.
The owner then asked: "How about the designs? Do you think there is any changes to beautify it further?" (answer 3 and Step 5).
And then: "can you also review if the buttons are working as expected, and there is no duplicate functions" (answer 4 and Step 0).

## The four answers

1. **DRAM prices: yes, as an official memory-chip price index; not as a DRAM-only series.** The Bank of Japan publishes a
   monthly price index for memory chips (DRAM and flash together) that is free, already reachable by the pipeline and
   tracks the memory cycle closely. A DRAM-only official series exists only at the Bank of Korea, whose data keys go to
   Korean residents. The trade price services (TrendForce / DRAMeXchange and the like) are licensed and stay out.
2. **An overhaul of pages and sections: no.** The structure is sound and measures well. What is weak is *finding* data:
   one search in five for things a strategist would type returns nothing, and half of those are for data the dashboard
   already holds. So the plan fixes search and folds seven small sections into their neighbours, and leaves the pages where they are.
3. **Beautify: no new look; finish what is there.** The design is already clean and consistent (flat cards, one type
   family, colour kept for data, light and dark). Adding colour, shadows, icons or motion would make it look less
   professional, not more. What would lift it is finish: text that is never cut off, tables that line up, calmer
   two-axis charts. These are measured below and fixed in Step 5.

4. **Buttons: they work; one chart is broken by a duplicate function.** Every button, toggle, list and menu item on
   every section was pressed by a test (about 6,500 presses): no script errors and no dead buttons. The review did find
   one real fault, live since 25 Nov: two functions share one name, so the Playbook's main chart shows "Loading fund
   prices…" for ever. It also found a few things shown twice, and that Cboe has blocked the option prices the
   structured-products page relies on. Step 0 repairs these before anything new is built.

## What the planning checks found (30 Nov 2026)

**Memory prices**

1. **Bank of Japan, Corporate Goods Price Index, "MOS memory integrated circuits"** (API already used by `pipeline/cnjp.py`,
   database `PR01`, 2020 = 100, contract-currency basis, so mostly dollars):
   import price index `PRCG20_2500850005` (monthly from Jan 2000, 322 months to Oct 2026) and export price index
   `PRCG20_2300550006` (from Jan 2010). Published about the middle of the following month.
2. **It tracks the cycle.** Average change on a year: 2017 +29%, 2019 −31%, 2023 −36%, 2024 +25%. October 2026: index
   472.2, **+310% on a year** (export index 332.5, +393%). The Bank of Korea's DRAM export price, as reported in the press,
   was +260% on a year in May 2026; this index shows +257% for that month.
3. **What it is not.** Contract prices, monthly, DRAM and flash together: not the daily DRAM spot price, and no split by
   chip type. The cards must say so.
4. **Memory makers' shares lead it.** On the dashboard's own lead test (share prices from 2005, as the pipeline would hold
   them): SK hynix shares, % on a year, lead the index by **3 months, +0.91** against +0.77 in the same month (halves
   +0.67 / +0.93, 21 years; passes at 2 to 5 months). Samsung: 3 months, +0.89 against +0.74. Micron moves with it
   (+0.89 at 2 months against +0.86 in the same month: "moves together").
   **Caveat to print on the card:** the 2026 surge dominates. For 2005 to Sep 2025 the SK hynix link is +0.52 at 3 months
   (+0.44 same month); for 2016 to 2025, +0.76 (+0.56).
5. **It moves with Korea's exports**: index % on a year against Korea's total exports % on a year, +0.64 in the same
   month over 26 years ("moves together"); the KOSPI turns about 2 months before it (+0.80).
6. **Tried and rejected.** Bank of Korea ECOS (DRAM and flash separately): not reachable from the planning session, and
   `pipeline/korea.py` already records that its keys are only issued to Korean residents. UN Comtrade unit value of Korea's
   memory exports: US$ 21,732 a kg in Jun 2024 and US$ 21,754 in Jun 2025 while prices moved a lot, so it is not a price,
   and it runs months behind. Taiwan's export price index stops at "integrated circuits" (HS 8542, mostly logic chips).
   FRED / the US Bureau of Labor Statistics have no memory price series. TrendForce / DRAMeXchange: licensed.

**Pages and sections** (every page and sub-tab loaded and measured at 1440×900)

7. 34 pages, 131 sub-tabs, 465 cards. **Nothing is over the 2,300px budget** (tallest: US → Equities 2,276); the menu fits;
   the design check passes. The tree and the country pages were rebuilt on 25 Nov; another move would cost bookmarks
   and habit for no measured gain.
8. **Ten sub-tabs fit on one screen with only one or two cards.** Six of them have a natural neighbour and are folded
   in Step 3: Signals → Track record and → How it works; Correlation → Rolling correlation; Markets → Breadth; Fixed
   Income → Yields; AI → AI stocks. Four stay as they are: Signals → Divergences (its own topic), Europe → Countries
   compared (one table), India → Economy (only two series exist), AI → Prices & cost (two wide charts). Fifteen more
   sub-tabs have one or two cards but are full pages (a wide table, or two tall charts).
9. **The AI page's order is uneven** (Adoption · Prices & cost · Build-out · AI stocks · Business adoption · Token market ·
   Compute prices · Chip cycle): usage and supply are interleaved, and it has no room for memory without a tidy.

**Search** (130 queries a strategist would type, run against today's search)

10. 102 find something, **28 find nothing**. Of the 28, 15 are for data in the store (JOLTS, permits, Michigan, SLOOS, EPS,
    MGS 10Y, BNM reserves, Singapore NODX, SK hynix, tokens, 70 cities, household debt, supply chain, REER, money market
    funds); 9 more are for things on the dashboard under another word (dot plot, DRAM, new home prices, NAIRU, gilts, FCN,
    autocall, 200-day, fiscal deficit); 4 are not on the dashboard at all (bank deposits, buybacks, Treasury auctions, tariffs).
11. **Some hits are wrong**: "rent" opens Brent crude, "PPI" opens the Philippines, "calendar" opens a seasonality chart
    before the Calendar page: the search matches letters inside words and ranks pages last.
12. **Why**: the index holds 35 pages, 127 sections, 463 chart titles and 143 markets, but none of the 1,020 series the
    charts draw, no table rows and no other names for things.

**Finish** (every sub-tab loaded at 1440×900 and measured; before and after pictures were shown to the owner)

13. **Text cut off with "…" on 98 of 131 sub-tabs**: 83 tile lines ("3M ago: 7 of 20 improv…", "global indices above th…")
    and the source line of 174 of 465 cards ("Source: Yahoo Finan…"). The source line is one line by design (click shows it
    in full), but it cuts in the middle of words.
14. **Words lined up like numbers**: 45 text columns in 28 of 96 tables are right-aligned (Leading board: Leads, Claimed,
    Measured, Read; Signals: Tier, Status; Market canaries: Trend, Leads …), so the words have a ragged left edge.
15. **Two-axis charts carry heavy coloured bars** on both sides (`drawPair`'s `tint`: a 2px axis line in the series colour),
    which read as data. The coloured numbers alone say which axis is whose.
16. **Card headers are uneven at rest**: the focus and "⋯" buttons are invisible until the mouse is over the card but keep
    their space, so the range pill never sits at the card's edge.
17. **The status pill is always orange**: its warning border shows whenever any series is late, and five of 809 are late
    on a normal day.

**Buttons and duplicates** (the page's scripts scanned; every control pressed in a test browser)

18. **One name, two functions.** `renderPbChart` is declared in `docs/more.js` (the Playbook's chart) and again in
    `docs/port.js` (Portfolio vs benchmark). The later file wins, so Regime & Leading → Playbook → "Playbook: around past
    events" runs the portfolio code: "Loading fund prices…" on a fresh visit, or the portfolio chart once Portfolio has
    been opened. Live since Design plan 4, Step 3 (25 Nov). `port.js` also has `renderPbHold`, `renderPbSrc` and
    `renderPbStress`, against the rule that the allocator's prefix is `po`, never `pb`. No other name is declared twice
    among 1,323 top-level names, and no two functions have the same body.
19. **Every control works.** 1,990 controls on the 131 sub-tabs, then the ones behind pop-ups: 2,871 date-range choices,
    1,184 "⋯" menu items, 366 focus buttons, 31 Y-axis panels; 48 links in the 15 signal strips and 85 "See also" links; the
    menu (34 pages), 127 sub-tab buttons, pagers, the `[` `]` and search keys, pins, theme, links that reopen a section,
    and the phone menu. No script error. Three controls change nothing visible, by design: "Delete" with one portfolio
    (it says why), "＋ Add a holding" when its tab is already open (it moves the cursor), and "Copy" where the browser
    refuses the clipboard (it then shows the text).
    Not pressed by this test: typing in boxes and number fields, dragging on charts, legend clicks. The vault, the vault
    sync and the portfolio maths passed their own checks the same day.
20. **Dead code**: five functions are never called (`sentStale`, `foldAll`, `tickerFromText`, `avgWindow`,
    `renderFedPath`), and nine tile sets name sections that no longer exist (US "Rates & bonds", "Currency", "Growth &
    jobs", "Recession watch", "Inflation pipeline"; Europe, Japan and Australia "Equities"; Australia "Rates & bonds").
    The registries are otherwise clean: no card in two sections, no section pointing at a missing card.
21. **Shown twice.** (a) AI: "Most-used models this week" (bars, Adoption) and "Most-used models" (table, Token market)
    rank the same week of the same data. (b) Markets → Performance has two currency pickers that set one setting.
    (c) France, Italy and Spain → Markets each have "10Y yield vs the Bund" and "spread over Bunds": the same two series,
    the second card being the difference of the first. (d) Two cards are both titled "Credit spreads" (Liquidity: high
    yield and investment grade; Fixed Income: by rating). Left as they are, on purpose: the Growth / Inflation switch
    shared by two cards on Regime → What's driving it; a country's own copy of a chart that an Asia-wide picker can also show.
22. **Cboe has stopped answering.** `cdn.cboe.com` now sends the reader to `cdn-api.cboe.com`, which answers 403 to
    automated requests. The put/call ratios last updated on 19 Nov, and all 175 structured-product underlyings are on
    estimated volatility (`n_chain` 0; the page does say "estimated"). `tools/sp-check.js` therefore fails its
    listed-price comparison (0 underlyings; the model identities pass), although `CLAUDE.md` says it must pass.
23. **Data health** on the live site: 13 series late and 1 missing. Besides the two Cboe ratios: seven Bank Negara
    series (1-month interbank last 17 Nov; bulletin tables last Sep or Apr), four annual OECD saving rates (annual data
    against a limit that is too tight), and `MY_MGS_15Y` missing.

## Step 0. Repairs first (`docs/port.js`, `docs/app.js`, `pipeline/structured.py`, `pipeline/health.py`, `tools/`)

- **The Playbook chart**: rename the four `renderPb*` functions in `docs/port.js` to `renderPo*` (and their uses in
  `buildPortfolio`). Acceptance: Regime & Leading → Playbook → "Playbook: around past events" draws its lines on a fresh
  visit and after Portfolio has been opened; Portfolio is unchanged.
- **Dead code**: delete the five unused functions and the nine stale tile sets.
- **Cboe**: find out from GitHub's runner whether any free route to delayed option prices still answers (the redirect
  target with a browser-like request, Cboe's other public pages). If one does, read it; if none does, say so plainly:
  the put/call cards and the structured-products surfaces carry "listed option prices unavailable: Cboe now refuses
  automated readers" with the date of the last good read taken from the data (the put/call series end on 19 Nov; never
  a typed date), Data health shows one line for it, and `sp-check.js` reports the listed-price comparison as "skipped:
  no listed prices" instead of failing (the identities still must pass). Check that the signal rule on `SP_PC_EQUITY`
  (`signals.py`) reads as "no recent data" and is not evaluated on the frozen figure. No licensed source.
- **Late series**: check the Bank Negara reads (`MY_IB_1M`, the bulletin tables) against the source: a late publication
  gets a longer limit, a broken read gets fixed; give the annual saving rates a limit that fits annual data; drop or
  restore `MY_MGS_15Y`.
- **Guardrails so these cannot come back** (also listed in Step 6): the design check fails on a function name declared
  twice across the page's scripts (`dup-fn`) and on a card still loading after eight seconds (`stuck`).

## Step 1. Memory data (`pipeline/cnjp.py`, `pipeline/config.py`, `pipeline/signals.py`)

- `BOJ_SERIES`: `("JP_MEM_IMP", "PR01", "PRCG20_2500850005", "Memory chips: import price index (Japan, contract currency)",
  "idx", "Macro · Chips")` and `("JP_MEM_EXP", "PR01", "PRCG20_2300550006", "Memory chips: export price index (Japan,
  contract currency)", "idx", "Macro · Chips")`. `boj_series` already reads this database; nothing else is needed.
- Yahoo list in `config.py` (group "Equities · AI", long history like `SOX`): `HYNIX` (`000660.KS`, KRW), `SAMSUNG_EL`
  (`005930.KS`, KRW), `MICRON` (`MU`, USD). The three tickers in `tickers.json` hold only three years; the lead test needs
  twelve. If an id clashes with an existing one, choose another and use it throughout.
- `signals.py` `LAG1`: add `"JP_MEM"` (published the month after). `PUB_LAG` in app.js already defaults to 1.
- Acceptance: `JP_MEM_IMP` has 322 or more months from Jan 2000 and reads 472.2 for Oct 2026 (+309.5% on a year);
  `JP_MEM_EXP` from Jan 2010 reads 332.5; the three share series start in 2005 or earlier; data health shows them live.

## Step 2. AI → Memory (`docs/app.js` beside the chip-cycle cards, or `docs/more.js`)

A new sub-tab **Memory**, last on the AI page (appended, so no link moves in this step), with four cards:

1. **"Memory chip prices"** (`mem_px`): the import index and the export index, `seg` "Index · % on a year", range Max
   from 2000 (default 10Y), a dashed line at 100 on the index view. Note, worked out live: "Memory chips cost 4.7 times
   their 2020 average in Oct 2026, +310% on a year." then: the Bank of Japan's price index for memory chips, DRAM and
   flash together, in the currency of the contracts (mostly dollars); contract prices, monthly, not the daily spot
   price; "bought by Japan" is the import index, "sold by Japan" the export index.
2. **"Memory makers lead memory prices"** (`mem_lead`): `seg` picker SK hynix · Samsung · Micron (shares, % on a year);
   `seg2` "As measured · Lead"; drawn with `ldLeadPair` + `ldLeadLabel`, so the months and the verdict are the measured
   ones (Micron reads "moves together" and is drawn as measured). Outro, worked out live with `llCorrAt` over the
   window that ends twelve months before the latest reading: "Without the last twelve months, when prices rose
   fourfold, the link is +0.5 at the same lead."
3. **"Memory makers vs KOSPI and SOX"** (`chip_mem`): moved here from Chip cycle (one home per card).
4. **"Memory prices and Korea's exports"** (`mem_kr`): the index % on a year against Korea's exports % on a year
   (`KR_EXP_YOY`), `ldLeadPair` as measured; the note states the verdict the test gives (today: moves together, +0.64).

- Tiles (`TILE_SETS.ai.Memory`, at most five): "Memory chip prices" (% on a year), "Memory prices, 3M" (% change in three
  months), then the existing "SK hynix" and "Korea chip exports" tiles.
- `LL_PAIRS`: SK hynix shares → memory prices. A "See also" row on Korea → Economy pointing to AI → Memory.
- Card keywords for search (Step 4): DRAM, NAND, flash, memory, semiconductor prices.
- Never call it a DRAM price or a TrendForce / DRAMeXchange figure.
- Acceptance: the four cards draw; the lead card shows Lead +3m for SK hynix with +0.91 against +0.77 (figures may move
  by a few hundredths with a day's data); the sub-tab is within the height budget at 1440 and 1280 and passes at 390px;
  if nine ungrouped sub-tabs make the AI bar fail the design check, do Step 3's AI change in this step instead.

## Step 3. A light tidy of sections (`docs/app.js` `SUBTABS`, `SUB_ALIAS`, link mapping)

- **AI**: fold the one-card "AI stocks" into Chip cycle (it takes the place `chip_mem` left), fold "Prices & cost" into
  Adoption (see "Say each thing once" below) and put usage before supply:
  **Adoption · Business adoption · Token market · Compute prices · Build-out · Chip cycle · Memory** (seven).
- **Signals**: "Track record" + "How it works" → **"Track record & method"**.
- **Correlation**: "Rolling correlation" joins **"Matrix & shifts"** (label kept).
- **Markets**: "Breadth" + "Trend" → **"Breadth & trend"**.
- **Fixed Income**: "Yields" + "Curves" → **"Curves & yields"**.
- **Say each thing once** (finding 21): AI keeps one most-used-models card (the table on Token market, which also
  carries share and prices; the bars on Adoption go). Adoption is then two cards, under the three-card minimum, so it
  takes the two "Prices & cost" cards (four cards). Markets → Performance keeps one currency picker. France, Italy and
  Spain → Markets get one Bund card each with a "Yields · Spread" toggle (card key of the yield card kept; if that leaves
  a lone half-width card, `layoutLone` widens it). The Fixed Income card becomes "Credit spreads by rating".
- With Memory added in Step 2 that is 131 → 126 sub-tabs. Measure each merged sub-tab at 1440 and 1280: if one is over 2,300px, leave that pair as it
  is and record it. Tile sets follow the merged labels.
- **Old links**: every old label goes into `SUB_ALIAS` for its page; links carry `v=5` from now, and links with `v=4` and a
  numeric `sub` on these five pages (AI, Signals, Correlation, Markets, Fixed Income) are mapped through a `SUB_V4` table of the old orders (as `SUB_V3` did on 25 Nov).
- Not changed: every other page; the menu and its four groups; card keys.
- Acceptance: design check passes (no lone card, no hidden tabs); `goSub` with each old label lands on the new section;
  `#tab=ai&sub=3&v=4` (AI stocks) opens Chip cycle and `#tab=ai&sub=1&v=4` (Prices & cost) opens Adoption; `#tab=markets&sub=1&v=4` (Breadth) opens Breadth & trend.

## Step 4. Search that finds every series (`docs/app.js` search code, `tools/design-check.js`, new `tools/search-check.js`)

- **What each card draws, known to search.** At the end of a passing design check (which already opens every sub-tab),
  write `docs/find.json`: for every card its key, page, section, title, the ids of the series it read (`c.used`) and the
  first-column labels of its tables (at most 40 a card). It is committed with the code; a card missing from the file
  is still found by its title, as today.
- **`searchIndex`** loads that file once (first time search opens) and adds to each card's words: its series' labels
  and ids, its table rows, and its `kw` (a new optional `makeCard` option for other names). A new kind, **"Data"**, lists
  every series in the store by label, id and source: Enter opens the card that draws it (the first in page order, the
  owner's home pages first), or, when no card does, a quick look.
- **Matching**: every word must match; a word that starts a word ranks above letters inside a word ("rent" finds asking
  rents before Brent; "PPI" finds producer prices before the Philippines); an exact label ranks first, so "calendar"
  opens the Calendar page; a page or section whose name is the query ranks above charts.
- **Other names** (`SEARCH_ALIAS`, one table): JOLTS → job openings; SLOOS → loan standards; gilts → UK 10Y; dot plot →
  path vs dots; FCN, autocall, ELN → structured products; NAIRU → the RBA's unemployment line; 200-day → trend; DRAM, NAND,
  flash → memory; NODX → Singapore exports; EPS → earnings; REER → real effective exchange rate; new home prices, 70
  cities → China property; fiscal deficit → federal finance; MMF → money market funds. Add a line whenever a search comes up empty.
- **Quick look**: a dialog holding one standard card for any series: the line, "Level · % on a year" where that makes
  sense, the range pill, source and "Data to", CSV, and "Shown in" links. Built with `makeCard`, so it behaves like every card.
- **`tools/search-check.js`**: about 70 pairs of query → expected target from the planning list (quits → Quits lead
  wages; JOLTS → Job postings vs openings; MGS 10Y → MGS yields; rent → Asking rents vs CPI shelter; PPI → a producer-price
  card; calendar → the Calendar page; DRAM → AI → Memory; …). The expected target must be in the first three results. Run
  before every push with the design check.
- Acceptance: of the planning list's 130 queries, every one for data on the dashboard finds it in the first three
  (126 of 130; bank deposits, buybacks, Treasury auctions and tariffs find nothing, correctly); search opens in under
  half a second; phone width works.

## Step 5. Finish (`docs/app.js`, `docs/style.css`, `tools/design-check.js`)

- **Tiles never cut off.** Go through the 83 cut tile lines and say each in fewer words (about 24 characters at five
  tiles: "7 of 20 three months ago"). `fitTiles` then hides a second line that still does not fit (the tooltip keeps the
  full text) instead of ending it in "…".
- **Source lines never cut mid-word.** After each render, when a card's source does not fit on its line, show the
  publishers only ("Source: Yahoo Finance, FRED, OECD"), then "+ n more" if needed; the full text stays one click away and
  in CSV downloads, as now.
- **Tables: words left, numbers right.** One helper run after every table render gives class `l` to a column (header and
  cells) when most of its cells are words rather than figures; dates and "12–18 m" style ranges count as words. No
  table is edited by hand.
- **Two-axis charts**: drop the coloured axis bars in `tint`; keep the numbers in the series colour, a little bolder
  (600). Check that dragging an axis and "↕ Auto" still work (`axisAt`).
- **Card headers**: the focus and "⋯" buttons show at rest, faint (about a third strength), and at full strength on
  hover or keyboard focus.
- **Status pill**: neutral when everything is within its normal delay; the warning border only when a data file failed or
  more than 2% of series are late.
- **Design check** gains two failures so the finish lasts: `cut` (a visible tile line or source line ending in "…") and
  `text-right` (a column of words aligned right).
- Not changed: colours, type, card style, every line in colour (the owner's request), the height budget.
- Acceptance: no "…" in any tile or source line on any sub-tab at 1440 and 1280; no right-aligned text column; the
  heights of all sub-tabs are unchanged or lower; light and dark; phone width passes.

## Step 6. Guardrails and notes

- **`tools/click-check.js`**: the planning test kept as a tool. It presses every control on the pages named (all pages
  with no argument, about 35 minutes), including the pop-up choices, and fails on a script error or a control that
  changes nothing (three allowed, finding 19). Run it for the pages a change touches, and in full before a plan's last push.
- `CLAUDE.md`: Step 0's guardrails (`dup-fn`, `stuck`) and `tools/click-check.js` in "Before every push"; what the
  dashboard says while Cboe refuses readers; the finish rules (no cut-off text, words left and numbers right, no axis
  bars, the design-check failures `cut` and `text-right`); the memory series and their wording (a memory-chip price index, DRAM and flash together, never a DRAM or
  TrendForce price); the AI page's order; the merged sections; `find.json`, `SEARCH_ALIAS`, `kw`, the quick look and
  `tools/search-check.js` in "Before every push"; the licensed list gains TrendForce / DRAMeXchange.
- `DESIGN_PLAN_8.md`: status and an "As built" list.

## Decisions for the owner (defaults in brackets)

1. **Memory prices from the Bank of Japan's index, labelled "memory chips (DRAM and flash together)".** [Yes. If you can
   get a Bank of Korea ECOS key, DRAM-only and flash-only lines can be added later in about an hour.]
2. **No overhaul of pages; fold seven small sections into their neighbours and put the AI page in usage-then-supply
   order.** [Yes.]
3. **Search finds every series, knows other names, and offers a quick look.** [Yes.]
4. **The new section is called "Memory" and sits last on the AI page.** [Yes.]
5. **Show the caveat on the lead card** (the link is weaker without the 2026 surge). [Yes.]
6. **Finish rather than restyle**: no cut-off text, tables aligned, calmer two-axis charts, even card headers, a quiet
   status pill; no new colours, shadows, icons or motion. [Yes.]
7. **Repairs first** (the Playbook chart, dead code, the honest note on Cboe), before anything new. [Yes.]
8. **Remove what is shown twice** (AI most-used models, the second currency picker, the paired Bund cards, the
   duplicate title). [Yes.]

## Do not change

The menu and its groups; region and country pages; card keys; the lead test's rule; the vault; licensed-data rules.

## As built

**Step 0 (30 Nov 2026).**
1. The four portfolio functions are `renderPoHold`, `renderPoChart`, `renderPoSrc`, `renderPoStress`; the Playbook's main
   chart draws again (17 lines) on a fresh visit and after Portfolio has been opened.
2. The five unused functions are deleted. The nine "stale" tile sets were not dead: `mergeSubs` copies them onto the merged
   sections at start-up. They are now written under the names shown ("Rates & dollar", "Growth & recession", "Markets"), the
   copies that were never used are gone, and the US "Inflation" set no longer needs its override in `mergeMarkets`. The tiles
   on all 131 sub-tabs are the same as before (compared one by one).
3. **Cboe**: not probed further. A request dressed as a browser to get past Cboe's refusal was itself refused in the build
   session, and rightly: the block is deliberate, so the dashboard respects it. `structured.py` now notes each address's HTTP
   status, stops asking on 401/403, and writes `_meta.chain_last` (last day a chain was read, carried between runs; until the
   next run the page takes it from the end of the put/call series) and `_meta.chain_why` ("refused" or "no answer"). The
   put/call card, the underlyings table, the volatility-by-tenor card and the pricer open their notes with "Listed option
   prices unavailable since 19 Nov 2026: Cboe now refuses automated readers." Data health shows one line, `CBOE_CHAINS`, in
   place of the two put/call rows. `sp-check.js` prints "skipped: no listed prices" and passes on the identities.
4. **Signals**: a rule whose input is older than Data health allows (`stopped`, sharing `allowed_for` and `classify` with
   `health.py`) is not read on the frozen figure: `no_recent` names the input and its last date, the rule is off, nothing is
   logged, the track record stays, and the table shows "no recent data". On today's data this affects the two put/call
   rules only (2 of 124).
5. **Late series, checked against Bank Negara's API on 30 Nov**: none was a broken read. The 1-month interbank rate has not
   been published since 17 Nov (the tenor did not trade; the 6-month rate has gone up to 155 days without one), and the
   October bulletin (tables 3.8, 3.7 with Q3, 2.5) was posted at about 07:00 UTC on 30 Nov, after that morning's run. Limits
   now: interbank 1M 35 days, 6M 120; bulletin monthly 100, table 3.7 260, table 3.1 300; OECD annual saving 1,200 days
   (China 1,600). `MY_MGS_15Y` is dropped: Bank Negara's benchmark list has never had a 15-year line (checked on days from
   2019 to 2026). The FINRA and Philadelphia Fed rows marked "kept previous" are within their limits and unchanged.
6. **Guardrails**: the design check fails on `dup-fn` (a function declared twice across the page's scripts; it flags the old
   `port.js` at once) and `stuck` (a card still saying "Loading" after 8 seconds; it flags the old Playbook chart at once).

**Step 1 (30 Nov 2026).** `JP_MEM_IMP` and `JP_MEM_EXP` in `BOJ_SERIES` (group "Macro · Chips"); `HYNIX`, `SAMSUNG_EL` and
`MICRON` in the Yahoo list from 2005; `JP_MEM` in `LAG1`. Checked from the build session: the import index has 322 months from
Jan 2000 and reads 472.2 for Oct 2026 (+309.5% on a year); the export index starts Jan 2010 and reads 332.5 (+392.6%); the
three share series start on 3 Jan 2005.

**Step 2 (30 Nov 2026).** AI → Memory, last on the page: "Memory chip prices" (`mem_px`, Index · % on a year, 10Y from 2000,
dashed 100 line), "Memory makers lead memory prices" (`mem_lead`, SK hynix · Samsung · Micron, As measured · Lead),
"Memory makers vs KOSPI and SOX" (`chip_mem`, moved from Chip cycle; it now reads the long share series, the ticker file
only as a fallback) and "Memory prices and Korea’s exports" (`mem_kr`). Tiles: memory chip prices (% on a year), memory
prices over 3 months, SK hynix (from the long series), Korea chip exports. `LL_PAIRS` has SK hynix → memory chip prices;
Korea → Economy has a "See also" row to it. The AI bar holds nine sub-tabs without hiding any at 1440 and 1280, so the AI
order waits for Step 3 as planned. Where the build differs from the plan:
1. **The measured lead is 2 months, not 3**: SK hynix passes at 2 months (+0.91 against +0.82 in the same month, halves
   +0.62 / +0.93) and at 3 (+0.90); the test picks 2. The planning figure (3 months, +0.77 in the same month) was measured on
   Yahoo's raw time stamps rather than the pipeline's local trading dates. The card shows what the test finds, as the rules
   require. Samsung: Lead +2m (+0.89 against +0.80); Micron: "moves together", drawn as measured.
2. **The caveat**, worked out live: "Without the last twelve months, when prices rose 4.1-fold, the link is +0.63 at the
   same lead (+0.53 in the same month)." Korea's exports: "Not a reliable lead … +0.64 at 2 months against +0.64 in the same
   month", read as moving together.
3. **Three header fixes the design check asked for once the data were refreshed** (all live faults, not caused by this
   step): the Liquidity signal chips are shorter (full sentence on hover), so four stay on one line at 1440; the status
   pill reads "1098/1103 live · 10 late" on one line, which brings the menu back under its 200px scroll limit; and
   Strategist View → Today may start its first card at 300px (`first300`), because the week sentence, a 21px headline,
   takes two lines on a busy week.

**Step 3 (30 Nov 2026).** As planned: AI reads Adoption · Business adoption · Token market · Compute prices · Build-out ·
Chip cycle · Memory (Adoption holds the two price cards, Chip cycle the AI equity basket); Signals → "Track record & method";
Correlation → "Matrix & shifts" holds the rolling correlation; Markets → "Breadth & trend"; Fixed Income → "Curves & yields".
Six fewer sub-tabs (with Memory, 131 → 126 on the plan's count; 122 entries in `SUBTABS`). Heights at 1440 and at 1280:
Adoption 1,722, Chip cycle 2,100, Track record & method 1,391 (1,433), Matrix & shifts 1,602, Breadth & trend 1,910,
Curves & yields 1,696, the France, Italy and Spain Markets sections 1,326; none over budget, so no pair was left apart.
Shown twice, now once: the "Most-used models this week" bars are gone (the table on Token market stays); Markets →
Performance has one currency picker (the chart's, which sets the table too); France, Italy and Spain have one card,
"… : 10Y vs the Bund" (key `y10_*` kept), with "Yields · Spread" and the spread's level and 20-year percentile in its note;
the Fixed Income card is "Credit spreads by rating". Breadth & trend shows one tile strip: the trend tiles now go into the
breadth strip and `TILE_SETS.markets` picks five (Malaysia, Singapore and US above their 200-day, equity indices above
theirs, assets in an uptrend). Old labels go through `TIDY_ALIAS` (merged into `SUB_ALIAS` at start-up); links carry `v=5`;
links with `v=4` or `v=3` and a numeric sub on the five pages are read through `SUB_V4`. Checked: `#tab=ai&sub=3&v=4` opens
Chip cycle, `#tab=ai&sub=1&v=4` Adoption, `#tab=markets&sub=1&v=4` and `sub=2` Breadth & trend, `#tab=markets&sub=6&v=4`
Watchlist, `#tab=ai&sub=8&v=4` Memory; `goSub` with each of the seven old labels lands on its new section.

**Step 4 (30 Nov 2026).** A passing design check writes `docs/find.json` (461 cards, 2,726 card-to-series links, 1,035 table
rows; committed with the code). Search loads it the first time it opens and indexes 1,790 items: pages, sections, charts (title,
description, source, the series they draw and their labels when a card draws 12 or fewer, table rows, `kw`), markets, and every
series in the store as "Data". Matching (`sTok`, `sLvl`): every word must match; a whole word (singular or plural) beats the
start of a word, which beats letters inside a word (three letters or more); an exact name comes first, and a section's name
with its page counts as exact ("China property" is China → Property); then pages, sections, charts, markets, series. At most
six series and four markets show, so pages, sections and charts stay in view. Other names are one table, `SEARCH_ALIAS`
(JOLTS, SLOOS, gilts, dot plot, FCN, autocall, ELN, 200-day, DRAM, NAND, HBM, NODX, EPS, REER, new home prices, 70 cities,
fiscal and budget deficit, MMF, ringgit, yen, euro, Bund, OPR, TIPS, DXY, PPI, P/E); NAIRU, money market funds and the memory
words are card keywords (`kw`) instead, on the card they name. A series opens the card that draws it: on the owner's home pages
(Malaysia, Singapore) first when that card is focused (8 series or fewer), then the card whose title names it, then the most
focused, then page order; when no card draws it, the **quick look** opens: one `makeCard` card in a dialog (`qlook`: Level ·
% on a year when the series is a positive level, range pill, "Data to", CSV, the value and series id in its note, and a
"Shown in" line). `tools/search-check.js` holds 81 pairs (78 targets and three that must find nothing: buybacks, Treasury
auctions, tariffs), checks the quick look and phone width, and times search: all pass, answering in about 60ms. On the
planning list of 130 queries, every one for data on the dashboard reaches it in the first three; "bank deposits", which the
plan expected to find nothing, now finds Malaysia's lending and deposit rates and the ECB's deposit rate, which is fair.

**Step 5 (30 Nov 2026).** Measured before on today's data: 99 distinct tile lines cut at 1440 or 1280, 175 cards with a cut
source line at 1440. After: none at 1440 or 1280, no right-aligned word column, and no sub-tab taller than before (all 127
compared at 1440). How:
1. **Tiles.** About 25 lines and labels said in fewer words (e.g. "indices above 200-day", "+41bp vs normal · 3M interbank −
   OPR", "3M ago 7 of 20", "Growth ↑ · Infl. ↑"; labels "Markets leaning for / against", "Anthropic, token spend / volume",
   "OpenRouter tokens/week", "Frontier model score", "Months’ supply (homes)", "New homes sold (area)", "Tankan,
   manufacturers", "Equities ahead of world"; tile sets follow). `fitTileLines` (run by `fitTiles` and on resize) then drops
   trailing " · " parts that do not fit and hides a line that still does not (`visibility: hidden`; the tooltip has it in full).
2. **Source lines.** `fitSource` (after every render, in `showAsOf`, after `renderTab` and on resize): the date first drops
   trailing " · " parts; the source then shows the publishers only (`srcPublishers`), then the first ones and "+ n more",
   and as a last resort "Sources: n"; a click shows it in full, as do the "⋯" menu and the CSV.
3. **Tables.** `alignTables` (after every card render and `renderTab`) marks a column whose cells are mostly words (`cellKind`:
   dates and ranges count as words; "95th pct", "+12bp", "3 of 5" count as numbers) with `l la`: left-aligned, keeping its
   width and not wrapping (`la`), so no table grew. The rule uses a doubled class to beat table-specific number rules. The
   calendar's "Actual" column shows "–" for a release not yet in, with the status on hover, so it stays a number column.
4. **Two-axis charts** (`drawPair`, `drawTriple`): no coloured axis bars; the numbers keep the series colour, at weight 600.
   Dragging an axis and "↕ Auto" checked.
5. **Card headers**: the focus and "⋯" buttons show at a third strength at rest, full on hover or keyboard focus.
6. **Status pill**: neutral unless a data file failed or more than 2% of series are late (today 10 of 1,123: neutral).
7. **Design check**: `cut` (at 1440 on every sub-tab and again at 1280) and `text-right`.

**Step 6 (30 Nov 2026).** `tools/click-check.js` is the planning crawler kept as a tool: every control on the pages named,
then each date-range choice, "⋯" item and focus button on every card; prompts are answered "Click check", confirms declined;
downloads, printing and new tabs are counted rather than performed. It fails on a script error or a control that changes
nothing, except the five in its `ALLOW` list (Copy where the browser refuses the clipboard, Delete when the check declines the
confirm, "＋ Add a holding" with its tab already open, the linked Inflation toggle, "Add note" with an empty form). Full run on 30 Nov 2026 (every page,
about 40 minutes): passed, 126 sections, 856 controls (694 presses) and 4,417 date-range, menu and focus presses, no script
error and no control that changes nothing; 49 controls were redrawn by an earlier press and not found again, which is not a fault. `CLAUDE.md` carries the plan's rules: the memory series and their wording, the folded sections and
`TIDY_ALIAS`/`SUB_V4`/`v=5`, search (`find.json`, `SEARCH_ALIAS`, `kw`, the quick look), the finish rules, the Cboe note,
signals on stopped inputs, the status pill, and in "Before every push" `dup-fn`, `stuck`, `cut`, `text-right`,
`search-check.js` and `click-check.js`; the licensed list gains TrendForce / DRAMeXchange.

**On the live site after the build (30 Nov 2026, 08:39 UTC run):** the memory indices and the three share series are in;
Cboe is recorded as "refused" with the last read on 19 Nov; Data health lists 1 late line (`CBOE_CHAINS`) where it listed 13
late and 1 missing; the two put/call signal rules read "no recent data" (2 of 124 rules).

**Fix after the build (1 Dec 2026, owner's report: "the best fit +2m doesnt work").** On AI → Memory with Micron, the lead
button read "Best fit +2m" and lit up, but the line did not move: `ldLeadLabel` named the best-fitting shift while `ldLeadPair`
drew it only for cards that asked for `'best'`. `ldLeadPair` now draws the shift the button names on every card (measured
lead, or best fit with the "context only, not a counted lead" sentence), and the memory card's "without the last twelve
months" figure uses the same shift (Micron: +0.72 at 2 months, +0.64 in the same month). All eleven lead cards were tested;
only Micron was affected on today's data. The full click run had missed it because the button's highlight changed.
`click-check.js` now also requires each lead button to move the first line for every choice of the card's picker (it flags
the old code: "the lead button does not move the line (MICRON)").

## Later, if wanted (not in this plan's steps)

1. Bank of Korea DRAM and flash export prices, if a key can be had.
2. "Recently opened" in the search box (it would be private data: through the vault).
3. A second pass on thin sections once search has been used for a while.
