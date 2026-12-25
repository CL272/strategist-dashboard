# Design plan 14: a step-down note on a worst-of basket, drawn for a client

**All steps built. Steps 2 to 5 on 24 Dec 2026: the owner waived the stop after Step 1 ("Just build everything left"); the figures have still
not been checked by the owner against a term sheet.** **Status (12 Dec 2026): approved by the owner ("Go with the defaults for the step-down note": all eight decisions as
recommended). Opus builds one commit per step as a sub-agent of the planning session; Fable reviews each step before it is
pushed; one stop after Step 1 for the owner to check the figures against a term sheet.** Mock-up: `design/stepdown.html` (not
published; its shares, paths and history figures are made up). `CLAUDE.md` rules still apply, above all: generic
structure names only, every figure "not a quote", the owner's entries in the private vault, no advice.

## What the owner asked (11 Dec 2026)

"Let's enhance the structured product. I would want to have a product with step down / step in optionality and able to show
the payout structure for client to visualise. I can get pricing from my treasury team but I need your help to add it." The
example: a worst-of basket, 95% knock-out stepping down 4%, 15% a year, with the strike and knock-in together at 50.74% in one
version, and a knock-in near 50.74% with the strike around 70% in another. "Let me put the price in to let client visual on
the stocks as well."

## Short answers

- **What is new.** A sub-tab on Structured Products, "Step-down note", where the owner types the terms the treasury team
  quoted and the page draws them for a client: what the client gets in each outcome, the whole year on one chart, the payoff
  at maturity, every share of the basket with the note's levels in price, and how the same note would have ended if issued
  every week since 2006.
- **What exists already.** The Pricer works out the dashboard's own indicative coupon for an autocallable on up to three
  shares, but with one flat call level, and it shows nothing on the shares themselves. It cannot take a quoted coupon.
- **The quote is the owner's, not the dashboard's.** The client view never shows a dashboard price. It says "as quoted to
  you" on every card and keeps the terms in the private vault on the owner's device.
- **Names.** The two names in the request look like house names for the two versions. The site is public and uses generic
  names only, so the page says "strike at the knock-in" and "strike above the knock-in". The owner can type any label of
  their own; it stays private.

## How the product is read (to be confirmed by the owner: decision 1)

| Term | The example | Meaning on the page |
|---|---|---|
| Basket | three shares | Two to four shares. Only the worst one, measured from its own start level, decides. |
| Tenor and dates | 12 months | Checked once a month, from month 1 (a later first date can be set). |
| Call level ("knock-out") | 95%, stepping down 4% | 95% at month 1 and 4 points lower each month: 95, 91, 87 … 51 at month 12. If every share is at or above the month's level on that date, the note ends: capital back, with the coupons so far. |
| Coupon | 15% a year | Fixed, paid monthly (1.25 per 100) until the note ends. |
| Knock-in ("step in") | 50.74% | Checked at maturity only (an "every day" setting is offered). If the worst share is below it, the client receives that share instead of cash. |
| Strike | 50.74%, or about 70% | The price at which the shares are delivered, as a percentage of the start level. The shares are then worth (final level ÷ strike) of the capital. |

Worked on the example, per 100 invested:

- Called at month 3 (worst share at 92%, level 87%): **103.75**.
- Never called, worst share ends at 58%: **115**.
- Worst share ends at 42%, strike at the knock-in: shares worth 42 ÷ 50.74 = **82.8**, plus 15 of coupons = 97.8.
- The same ending with the strike at 70%: shares worth 42 ÷ 70 = **60**, plus 15 = 75.
- Break-even with the strike at the knock-in: the worst share at 50.74% × (1 − 0.15) = **43.1%** of its start.
- With the strike at 70% there is a cliff: just under the knock-in the shares are worth 72.5, so the client is down 12.5
  after coupons the moment the knock-in happens.

Two things the arithmetic shows, both worth saying to a client:

- Twelve monthly steps of 4 points take the call level from 95% to **51%**, just above the 50.74% knock-in. The odd number
  suggests the treasury team solves the knock-in for a chosen coupon, so the "price" the owner types is that level.
- With the strike at the knock-in it makes no difference whether the knock-in is watched every day or only at maturity: a
  share that ends above 50.74% returns the capital either way. With the strike above the knock-in it matters a great deal.

## What the checks found (11 Dec 2026)

- `docs/sp-model.js`, `mcNote`: worst-of on one to three underlyings, one autocall level for all dates, a coupon barrier, a
  knock-in watched daily or at maturity, a strike for the loss. A step-down schedule needs one level per date.
- `docs/sp.js`: the Pricer (seven structure kinds, the dashboard's own coupon from estimated volatility), a payoff chart
  against the worst underlying, a back-test "if issued every week since 2006" on weekly closes, and "My notes", a tracker of
  live notes kept in the vault (`sd-notes-v1`) with a status against the knock-in and one flat autocall level.
- Data: 175 underlyings (50 US shares, 48 Malaysian, 30 Singapore, 33 Hong Kong and other Asia, 14 indices), each with 20
  years of weekly closes (`structured_hist.json`), daily closes for the indices and the ticker list.
- Cboe still refuses automated readers, so the dashboard's own coupons rest on estimated volatility. One more reason the
  client view shows the quoted coupon only.

## The design

### A. The sub-tab "Step-down note" (after Pricer; mock-up `design/stepdown.html`)

Six cards, about 2,060px at 1440 in the mock-up (budget 2,300):

1. **Terms, as quoted** (half). The owner types: the shares (two to four, from the page's list), tenor, the first call level,
   the step per date, how often it is checked and from which month, the coupon, the knock-in and how it is watched, the
   strike (a two-way switch: at the knock-in · above the knock-in), the amount and currency, and the start levels (latest
   close, or typed from the term sheet). Under the form: four figures (coupon, how far the knock-in is below today,
   break-even, the most the client can make) and one sentence in plain words built from the terms.
2. **What the client gets** (half). Three outcomes with equal weight: called early · full term with capital back · knock-in.
   The loss box says what is delivered, what it is worth at an example level, the break-even, and that most of the capital
   can be lost. A table of the call dates: level, coupons so far, total back.
3. **The year on one chart** (wide). The stepping-down call level as a staircase, the knock-in and strike lines, the zone
   where the note ends early and the zone where shares are delivered. Over it, three real past years of this basket: the
   most recent start dates that ended each of the three ways, each named with its date. When history has no such year, the
   card says so. Never a forecast.
4. **At maturity, if never called** (half). Total back per 100, coupons included, against the worst share's final level,
   beside simply holding the worst share. With a knock-in watched every day and a strike above it: two lines (knock-in
   happened · did not).
5. **If issued every week since 2006** (half). With the quoted terms: the share of notes called at each month, the share
   that returned capital at maturity, the share that ended with a loss, the average and the worst loss, and the years the
   losses fell in. From the youngest share's first week when a share is newer than 2006.
6. **On each share** (wide). One small chart per share: two years of price and the note's life ahead, with lines at the
   start level, the first and last call levels, the strike and the knock-in, **each in the share's own price**. Under each:
   the two-year low against the knock-in price, how often in 20 years the share fell that far within the tenor, and how many
   shares the amount buys at the strike.

**Two quotes side by side.** A "compare" switch adds a second quote on the same basket and dates that may differ in coupon,
knock-in, strike and how the knock-in is watched. The outcomes, the payoff chart and the history test then show both; the
year chart draws the second strike as one more line.

**Print for the client**: one A4 sheet (terms, the three outcomes, the year chart, the payoff, a table of the shares' levels
in price) with the disclaimer, no menu. **Save to My notes**: once traded, the terms go to the tracker with the trade date and
start levels.

### B. The model, the Pricer and the tracker

- `SPM.mcNote`: `ac` may be a list, one level per date (a single number keeps today's behaviour, to the cent), with the
  first date that can call. The Pricer's two autocallable kinds get "steps down each date by" (0 by default), so the owner
  can see the dashboard's own indicative coupon for the same shape, in the Pricer only.
- One pure function for "how does this note end on this path" (call date, capital back, knock-in, value), shared by the
  year chart, the history test and the tracker, and tested with the worked figures above.
- `spBacktest`: a level per date and the strike for the loss.
- My notes: a step per date and a first call month; the status, "To autocall" and the chart use the level of the next date.
  Notes already saved keep working (the new fields are optional).

### C. Words and privacy

- Generic names only, in the page, the code and the repository. The owner's label is free text and private.
- Every card says the terms are "as quoted to you; not a price from this dashboard". The foot of the page and of the print:
  an illustration for discussion, not an offer or advice; the client takes the issuer's credit risk; coupons do not protect
  capital; one share decides; past paths are history.
- The loss outcome gets the same space and weight as the others. No advice or forecast words: the design check's word scan
  covers the sub-tab and the print.
- What the owner types is kept through `pstore()` under a new vault item (`sd-sdn-v1`: the terms on screen and up to 20
  saved quotes), listed in `VAULT_ITEMS`. Nothing goes in the link. The form carries the same warning as My notes: no client
  names.

## Steps for Opus (one commit each; Fable reviews each before it is pushed)

- **Step 0. Model and checks.** `mcNote` with a level per date; the shared outcome function; `tools/sp-check.js` gains: a
  step of 0 equals the flat case exactly, a stepping-down note is called no later than the flat one on every path, and the
  worked figures above (103.75, 115, 97.8, 75, 43.1%). No page change.
- **Step 1. The sub-tab, calculated cards.** Terms (with the vault item), What the client gets, At maturity. **Stop here for
  the owner** to check the figures against a real term sheet.
- **Step 2. History.** The year chart with real past years; the history test.
- **Step 3. On each share.**
- **Step 4. Two quotes side by side; Print for the client; Save to My notes; the tracker and the Pricer field.**
- **Step 5. Notes and guardrails.** `CLAUDE.md`; search names ("step-down", "autocall", "worst of", "knock-in",
  "knock-out"); the design check (word scan on the sub-tab, one A4 print, height); the full click check.

## Checks before every push

`node tools/sp-check.js`, `node tools/design-check.js`, `node tools/search-check.js`, `node tools/click-check.js sp`; from
Step 1 `node tools/vault-check.js` and `node tools/vault-sync-check.js` (a new vault item). After each push: the page loads
without errors and the sub-tab's figures match the worked example.

## Decisions for the owner (defaults in brackets)

1. **The product as read above**: coupon fixed and paid monthly; knock-in checked at maturity only, with "every day" as a
   setting; shares delivered at the strike; monthly dates from month 1; "step in" meaning the knock-in. [As read]
2. **Names on the page**: generic ("strike at the knock-in", "strike above the knock-in"), the owner's own names only in
   the private label. [Generic]
3. **Where the quote lives**: the private vault on the owner's device; not in the link; no client names. [Vault]
4. **Shares**: any of the 175 the page follows, up to four in a basket; a share outside the list is added to the list on
   request. [Up to four, from the list]
5. **The dashboard's own indicative coupon**: never on the client view; in the Pricer for the owner's own cross-check.
   [Not on the client view]
6. **Two quotes side by side** on the same basket (the two versions in the request). [Yes]
7. **Print**: one A4 sheet for the client. [Yes]
8. **Who builds**: Opus, with Fable's review of each step and one stop after Step 1 for the owner to check the figures
   against a real term sheet. [Yes]

## What this plan does not do

- It does not price the note on the client view, and never says whether a quote is good value.
- No issuer names, product brand names or client names anywhere.
- No coupon that depends on a barrier and no memory coupon in this view (the Pricer keeps both); no notes the issuer may
  call at will.
- No forecast. The history test and the past years are history, and the page says so.

## Do not change

- The Pricer's figures for the structures it already has: `sp-check.js` must pass unchanged, and a step of 0 must give
  today's numbers.
- The vault rules. `sd-notes-v1` stays readable by the notes already saved.
- The wording rules: indicative, not a quote; never buy, sell or recommend.

## As built

*The owner's decision (12 Dec 2026)*: "Go with the defaults for the step-down note". So: the product as read (coupon fixed and
paid monthly; knock-in checked at maturity only, with "every day" as a setting; shares delivered at the strike; monthly dates
from month 1), generic names, the quote in the vault, up to four shares from the page's list, no dashboard coupon on the client
view, two quotes side by side, one A4 print, Opus builds with a stop after Step 1.

*One reading added by the planner before Step 0, to be shown to the owner at the stop*: when the knock-in is watched every day
and has happened, but on the last date the worst share is at or above the last call level, the note is taken to end at 100
(the call is checked before the knock-in, as on the earlier dates). With the knock-in checked at maturity only, the question
does not arise in the example (the last call level, 51%, is above the knock-in). And the first date that can call carries the
first call level; each later date is one step lower.

*Step 0 (12 Dec 2026, Opus): the model and its checks; no page change.* In `docs/sp-model.js`, `mcNote` takes `ac` as one
number (as before) or a list with one call level per date, and `acFrom`, the first date that can call (1-based, default 1;
a date before it, or a missing or null entry, cannot call; worked out once by the new `acLevels`). With `acLast: true` the
last date's call level is checked before the knock-in: at or above it the principal comes back in full, even after a daily
knock-in (the planner's reading above; the step-down view passes it); without it the last date is read as the Pricer always
has. `called[]` still means "called before the last date" (the Pricer's "Called early" row); the new `calledLast` is the share of
notes at or above the last date's call level. The knock-in count is unchanged (a knock-in that happened is still counted).
Three new pure helpers, exported with the others and shared by the page and the check: `koSchedule({ first, step, nObs,
from })` (null before `from`, then `first`, `step` lower each date, never below 0, rounded to 10 decimals so the example reads
0.95, 0.91 … 0.51 exactly); `noteOutcome(terms, path)` (call date before the last date or none, `calledLast`, life in dates,
knock-in, principal, coupons, total, loss); `noteAtMaturity(terms, w, knocked)` (principal at maturity; both take the same
`acLast`). `tools/sp-check.js` gains 30 lines: four Pricer cases (an index autocall with a daily knock-in, a three-share worst-of
autocall with memory coupon, a two-share worst-of fixed-coupon note with no call, a worst-of autocall with the call level below
the strike and a daily knock-in) give exactly the outputs recorded before the change, and a list of one flat level repeated
gives exactly the single number; `acLast` moves only a note that knocked in and ends between the last call level and the
strike; `acFrom` = 3 equals a list with no level on dates 1 and 2; the schedule 0.95 / 0.04 / 12; a step-down ends no later than flat 95% on average (2.75 against 4.45 months,
same seed) and on every one of 4,000 random paths; the worked figures 1.0375, 1.15, 0.9777, 0.75 and break-even 0.4313; with
the strike at the knock-in, daily and at-maturity knock-in agree on all 4,000 paths; with the strike at 70% they differ (on
120 paths with a flat 95% call level, and only on 3 with the step-down, since only a final level between 50.74% and the last
call level of 51% can differ there); a daily knock-in with the last date at or above the last call level ends at par with
`acLast`, and delivers the shares without it.

*Fable's review of Step 0 (12 Dec 2026)*: as first built, the last-date reading applied to every note, which moved the Pricer
in one setting (a call level typed below 100% with a knock-in watched every day: the coupon of a three-share example went from
40.60% to 40.53%). The plan says the Pricer's figures do not change, so the reading became the switch `acLast`, off unless asked
for. Checked on six parameter sets against the model before the change: every output identical. The fourth reference case in
`sp-check.js` is that setting.

*Step 1 (12 Dec 2026, Opus): the sub-tab "Step-down note" and its three calculated cards.* **Model**: `SPM.noteFigures(terms)` in
`docs/sp-model.js` (terms as fractions: months, freq 1 or 3, from, first, step, cpnYear, ki, kiType, k) returns the schedule, one
row per date (month, call level or none, coupons so far, total back if called there), the coupon per date, the most the client
can make, the last call level, `pay(w, knocked)` (total back at maturity, coupons included, last call level first, `acLast`), the
break-even (worked out from `noteAtMaturity` by halving, with a knock-in assumed when it is watched every day: the worst case)
and the cliff (the total just under the knock-in, and how far below 1 it is when the payoff jumps there); terms that cannot be
read give `{ err }`, one plain sentence. `tools/sp-check.js` gains 12 lines: 1.25 per date and 15 in all; month 3 gives 103.75
at 87%, month 12 gives 115 at 51%; 0.58 at full term 1.15; 0.42 with the strike at the knock-in 0.8277 + 0.15 = 0.9777; with the
strike at 70%, 0.60 + 0.15 = 0.75; break-even 0.43129 and no cliff; with the strike at 70% the break-even is the knock-in itself
and the cliff 0.1251 (0.8749 just under); the same watched every day: after a knock-in the break-even is the last call level
(51%); quarterly dates give four dates and 3.75 each; a first call date of 3; six kinds of bad terms. **Storage**: `sd-sdn-v1`
in `VAULT_ITEMS`, through `pstore()` only: `{ v: 1, cur: { label, ids[4], init[4], months, first, step, freq, fromMonth, cpn, ki,
kiType, strikeMode 'at' | 'above', strike, amount, ccy }, saved: [] }`, written on every change and read on every render; a
locked vault shows the lock on all three cards; nothing in the link. **Page** (`docs/sp.js`, prefix `sdn`): the sub-tab after
"Pricer" (`SUBTABS.sp`, its own `TILE_SETS` entry, the page's five tiles), cards `sdn_terms` "Terms, as quoted", `sdn_out`
"What the client gets", `sdn_pay` "At maturity, if never called" (the third is widened by the `lone` rule). First visit: the
plan's example on the Pricer's worst-of preset shares (NVDA, AMD, AVGO). Each card's sub line says "as quoted to you; not a
price from this dashboard"; the sub-tab never calls `mcNote` or `spPrice`. **Old links**: links carry the sub-tab by number, so
`SUB_V6` in `docs/app.js` holds the Structured products order before this step; a `tab=sp` link with v up to 6, or none, is read
through it, and new links carry `v=7` (the `SUB_PREV` exclusion list takes 7). Checked headless against the tree before the
change: `sp&sub=3&v=6` FX & DCI, `sp&sub=5&v=6` and `v=5` My notes, `sp&sub=4` Protection & rates, `sp&sub=3&v=7` Step-down note,
`us&sub=6&v=5` Inflation, `us&sub=7&v=6` and `v=7` Inflation pipeline, `us&sub=6&v=3` Labour leads, `us&sub=2` ISM, and the
page's own link to My notes (`sub=6&v=7`), each landing where it did before. **Checks**: `sp-check`, `design-check` (35 pages;
the sub-tab 1,544px at 1440 and 1,580px at 1280), `search-check` (107 of 107), `click-check sp`, `vault-check`,
`vault-sync-check`; a headless look shows 103.75, 115, 82.8 and 97.8 at 42%, break-even 43.1%, and with the strike at 70%, 60
and 75 and the 12.5 cliff; the terms survive a reload; no console errors.

*Fable's review of Step 1 (12 Dec 2026)*, changed before the push: (1) the wording of the outcomes now comes from the loss zone the
model works out, not from the knock-in alone. `noteFigures` returns `top` (the top of the loss zone at maturity: the knock-in, or
the strike once a knock-in has happened when it is watched every day, and never above the last call level), `lastDecides` (the
last call level is below that, so the last-date reading changes an outcome) and the cliff at `top`. As first built, the
"every day" sentence said a share that recovers to below the strike still delivers shares, which contradicts the reading the
figures use (above the last call level, 51%, the capital comes back); and a step large enough to take the last call level
below the knock-in (5 points: 40%) left the text and its example level describing a loss that the figures did not show. The
page now says which reading it uses and what the other reading would give, wherever `lastDecides`. (2) The payoff chart: the
"no knock-in during the life" line is drawn only from the knock-in up (a share that ends below it has knocked in) and in a
colour that is not the red of the loss; the marks are named above the plot on two rows, so the labels no longer run through
the line. (3) Small: "at the strike price" for "bought at the strike"; the storage line says "in this browser" while no vault
is set up; a shorter placeholder that fits at 1280. Six more `sp-check` lines (the loss zone and the cliff in four cases).
Old links: 34 cases land as expected, including `v=3` and `v=4` links to this page and the US, Allocation, AI and Malaysia
pages.

*Steps 2 to 5 (24 Dec 2026, built by Opus in one pass on the owner's "Just build everything left")*. **Step 2**: "The year on one
chart" (`sdn_year`): the falling call level, the knock-in and strike, and three real past years of the basket's worst share (A the
latest start called early, B the latest that ran its term, C the latest that ended with a loss); "On each share" (`sdn_shares`): two
years of price, then the levels in the share's own price and currency. **Step 3**: "If issued every week since …" (`sdn_hist`; the
year is the first start all shares share): `SPM.noteHistory` / `noteHistorySum` on weekly closes, common weeks only, starts whose full
term has passed; the basket has no 2008 when its youngest share is younger, and the card says so in plain sight, with the hindsight
in picking the basket. A knock-in "every day" is tested on weekly closes. **Step 4**: a second quote on the same shares and dates
(`cur.b`; every card then compares the two); saved quotes (up to 20, `saved` in `sd-sdn-v1`); "Print for the client" (`sdnSheet`,
`sdnPrint`): one A4 sheet from the same functions, light colours, charts as vectors, the private label left out; "Save to My notes".
My notes: up to four shares and two optional fields, `step` (points a date) and `from` (first month that can call): the status is read
against the level of the next date, and "Called early" when the worst share closed at or above the level on a past date, by the closes
on this dashboard; notes without the fields read as before. Pricer: "Steps down each date by" and "Strike for the loss" on the two
autocallables, defaults 0 and 100; six existing structures priced identically before and after, back-test included; never shown on the
step-down page. **Step 5**: `design-check` scans the sub-tab and the sheet for advice words, the "as quoted to you" line and the private
label, and prints the sheet with one quote, two, and the longest case (four shares, 24 dates, two daily knock-ins), each on one A4
page; `sp-check` 1d recounts the history separately; five search pairs. Left as found: the Pricer's break-even for a note whose knock-in
is below its strike is worked from the strike, although the worst level that returns the money is then the knock-in.

*25 Dec 2026*: the owner confirmed the last-date reading from their term sheet (a worst share at or above the last call level returns the
capital, also after a daily knock-in). No figure changed; the page and the client sheet now state the rule instead of asking for it to be
confirmed. The other figures have still not been compared with a term sheet.
