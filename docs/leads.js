// ------------------------------------------------------------------ LEADING INDICATORS (WP51 to WP62, owner's request, 13 Nov 2026)
// Loaded after more.js; uses the helpers in app.js (leadStats, llSeries, monthlyOf, leadCard, drawLines, drawPair …).
// Rule for every page here: a series is called a lead only if the dashboard's own test agrees (leadStats: lead ≥ 2
// months, |correlation| ≥ 0.40 and ≥ 0.05 above the same month, same sign in both halves). Everything else is shown
// in grey as "context", with the reason. Data: data/leads.json (pipeline/leads.py) plus FRED and Yahoo series.
'use strict';

let LEADS = null, ldLoading = null;
function loadLeads() {
  if (!ldLoading) ldLoading = loadJSON('data/leads.json').then(d => { LEADS = d;
    for (const [id, x] of Object.entries(d)) if (!id.startsWith('_') && x && x.d) { S[id] = { id, ...x, t: x.d.map(v => v * DAY), v: x.v }; delete S[id].d; }
    ldLeadCache.clear(); return d; }).catch(() => { LEADS = { _meta: {} }; return LEADS; });
  return ldLoading;
}
const ldWait = c => { if (LEADS) return false; loadLeads().then(() => c.render()); setEmpty(c, 'Loading…'); return true; };
const SUB_PREV = Object.fromEntries(['us', 'regime', 'my', 'asia'].map(t => [t, SUBTABS[t].map(x => x[0])]));   // order before WP52, for old links

// ------------------------------------------------------------------ the lead test, searched over 2 to 18 months
const ldLeadCache = new Map();
function ldBestLead(a, ma, b, mb) {   // the best-correlated shift that passes the rule; else the best-correlated one, graded
  const key = [a, ma, b, mb].join('|'); if (ldLeadCache.has(key)) return ldLeadCache.get(key);
  let out = null;
  if (has(a, b)) {
    const A = llSeries(a, ma), B = llSeries(b, mb), cand = [];
    for (let k = 2; k <= 18; k++) { const r = llCorrAt(A, B, k); if (r != null) cand.push([k, r]); }
    cand.sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]));
    for (const [k] of cand.slice(0, 6)) { const st = leadStats(a, ma, b, mb, k); if (!st) continue; if (st.ok) { out = st; break; } if (!out) out = st; }
    if (!out) out = { short: true, n: A.size };
    else if (out.ok && out.n < 144) out = { ...out, ok: false, thin: true, verdict: 'Thin evidence' };   // under 12 years of overlap: shown, not counted
  } else out = { missing: true };
  ldLeadCache.set(key, out); return out;
}
const ldWhy = st => !st || st.missing ? 'no data yet' : st.short ? 'history too short' : st.ok ? '' : st.thin ? `thin evidence (${Math.round(st.n / 12)} years)` : st.verdict === 'Moves together' ? 'moves in the same month'
  : st.verdict === 'Market leads the data' ? 'follows rather than leads' : 'no stable link';
const ldWhyP = st => ldWhy(st).replace(/^moves/, 'move').replace(/^follows/, 'follow');   // for plural subjects
const ldMeasured = st => st && st.ok ? `${st.k} m · ${corrF(st.rk)}` : 'context: ' + ldWhy(st);

// ------------------------------------------------------------------ the registry: one row per indicator (WP52)
// id, mode (level · yoy · chg6 · chg12; "ma3:" in front = a trailing 3-month average first, Design plan 7), name, group, lead: [target id, mode, name, up = a rise in the target is good],
// claim = what strategists say, home = [tab, sub-tab] where the indicator's chart lives, sign = claimed direction of the link
const LB_GROUPS = ['Growth', 'Jobs', 'Inflation', 'Global & Asia', 'Markets'];
const PAY = ['PAYEMS', 'yoy', 'payrolls', true], UNR = ['UNRATE', 'chg12', 'unemployment', false], IPY = ['INDPRO', 'yoy', 'industrial output', true];
const ISM = ['ISM_BAL', 'level', 'the ISM', true], CPIY = ['CPI', 'yoy', 'CPI inflation', true], GOODS = ['CPI_GOODS', 'yoy', 'core goods prices', true];
const LB_ROWS = [
  // Growth: the US business-cycle sequence starts with housing, orders and credit
  { id: 'PERMIT1', mode: 'yoy', name: 'Single-family permits', group: 'Growth', lead: PAY, claim: '12–18 m (housing turns first)', home: ['us', 'Cycle sequence'] },
  { id: 'MSACSR', mode: 'level', name: 'New homes for sale, months’ supply', group: 'Growth', lead: UNR, sign: 1, claim: 'rising supply precedes job losses', home: ['us', 'Cycle sequence'] },
  { id: 'HSN1F', mode: 'yoy', name: 'New home sales', group: 'Growth', lead: PAY, claim: '12 m+', home: ['us', 'Housing & consumer'] },
  { id: 'LD_OI_PHI', mode: 'level', name: 'Factory orders minus inventories', group: 'Growth', lead: IPY, claim: '3–6 m ahead of the ISM', home: ['us', 'Cycle sequence'] },
  { id: 'LD_BASKET_LEAD', mode: 'level', name: 'Cycle: Leading basket', group: 'Growth', lead: ['LD_BASKET_AGG', 'level', 'the Aggregate basket', true], claim: 'turns before the economy', home: ['us', 'Cycle sequence'] },
  { id: 'LEI_6M', mode: 'level', name: 'Dashboard leading index, 6M change', group: 'Growth', lead: PAY, claim: '6–9 m', home: ['regime', 'Indicators'] },
  { id: 'NEWORDER', mode: 'yoy', name: 'Core capital-goods orders', group: 'Growth', lead: IPY, claim: '3–6 m', home: ['us', 'ISM'] },
  { id: 'CURVE_3m10y_LONG', mode: 'level', name: 'Yield curve, 10Y − 3M', group: 'Growth', lead: UNR, sign: -1, claim: '6–24 m (inversions before recessions)', home: ['fixed', 'Curves'] },
  { id: 'BAA_10Y', mode: 'chg12', name: 'Corporate bond spread (Baa), 12M change', group: 'Growth', lead: PAY, sign: -1, claim: 'wider spreads lead job cuts', home: ['stress', 'Credit cycle'] },
  { id: 'EBP', mode: 'level', name: 'Excess bond premium (Fed)', group: 'Growth', lead: PAY, sign: -1, claim: 'about a year ahead of recessions', home: ['stress', 'Credit cycle'] },   // review of 22 Dec 2026
  { id: 'SLOOS_CI', mode: 'level', name: 'Banks tightening loan standards', group: 'Growth', lead: PAY, sign: -1, claim: '2–4 quarters', home: ['stress', 'Credit cycle'] },
  { id: 'NFCI', mode: 'level', name: 'Financial conditions (Chicago Fed)', group: 'Growth', lead: PAY, sign: -1, claim: '6 m', home: ['liquidity', 'Credit, money & rates'] },
  { id: 'M2REAL', mode: 'yoy', name: 'Real M2 money', group: 'Growth', lead: IPY, claim: '6–12 m (monetarist)', home: ['us', 'Cycle sequence'] },
  { id: 'UMCSENT', mode: 'chg12', name: 'Consumer sentiment, 12M change', group: 'Growth', lead: ['RETAIL_REAL', 'yoy', 'real retail sales', true], claim: 'spending follows mood', home: ['us', 'Housing & consumer'] },
  // Jobs
  { id: 'AWOTMAN', mode: 'ma3:chg6', name: 'Factory overtime hours, 6M change (3M average)', group: 'Jobs', lead: PAY, claim: 'firms cut hours before people', home: ['us', 'Labour leads'] },
  { id: 'AWHMAN', mode: 'chg6', name: 'Factory weekly hours, 6M change', group: 'Jobs', lead: PAY, claim: '3–6 m', home: ['us', 'Labour leads'] },
  { id: 'CLAIMS', mode: 'yoy', name: 'Initial jobless claims', group: 'Jobs', lead: UNR, sign: 1, claim: 'a 20%+ rise warns of recession', home: ['us', 'Growth & jobs'] },
  { id: 'TEMPHELPS', mode: 'yoy', name: 'Temporary help jobs', group: 'Jobs', lead: PAY, claim: '3–6 m (temps go first)', home: ['us', 'Labour leads'] },
  { id: 'JOLTS', mode: 'yoy', name: 'Job openings (JOLTS)', group: 'Jobs', lead: PAY, claim: 'demand for workers turns first', home: ['us', 'Labour leads'] },
  { id: 'FT_EMP', mode: 'yoy', name: 'Full-time jobs', group: 'Jobs', lead: UNR, sign: -1, claim: 'full-time falls before part-time', home: ['us', 'Labour leads'] },
  { id: 'RES_JOBS', mode: 'yoy', name: 'Residential construction jobs', group: 'Jobs', lead: PAY, claim: 'cyclical jobs go first', home: ['us', 'Cycle sequence'] },
  { id: 'QUITS', mode: 'ma3:level', name: 'Quits rate (3M average)', group: 'Jobs', lead: ['WAGE_ATL', 'level', 'wage growth', true], claim: 'about 9 m ahead of wages', home: ['us', 'Labour leads'] },
  // Inflation, early to late (stage = position in the pipeline)
  { id: 'WTI_LONG', mode: 'yoy', name: 'Oil (WTI)', group: 'Inflation', stage: 'Early', lead: CPIY, claim: '1–3 m', home: ['markets', 'Commodities'] },
  { id: 'GSCPI', mode: 'level', name: 'Supply-chain pressure (NY Fed)', group: 'Inflation', stage: 'Early', lead: GOODS, claim: '3–6 m into goods prices', home: ['us', 'Inflation pipeline'] },
  { id: 'PHILLY_PP', mode: 'level', name: 'Factory prices paid (Philadelphia Fed)', group: 'Inflation', stage: 'Early', lead: CPIY, claim: '3–6 m', home: ['us', 'Inflation pipeline'] },
  { id: 'PPI_INT', mode: 'yoy', name: 'Intermediate goods prices', group: 'Inflation', stage: 'Early', lead: ['PPI_FG_CORE', 'yoy', 'core finished goods prices', true], claim: 'costs pass down the production chain', home: ['us', 'Inflation pipeline'] },   // Design plan 15
  { id: 'IMPORT_PX', mode: 'yoy', name: 'Import prices', group: 'Inflation', stage: 'Middle', lead: GOODS, claim: '3 m', home: ['us', 'Inflation pipeline'] },
  { id: 'PPI_FD', mode: 'yoy', name: 'Producer prices, final demand', group: 'Inflation', stage: 'Middle', lead: CPIY, claim: '1–3 m', home: ['us', 'Inflation pipeline'] },
  { id: 'PPI_FG', mode: 'yoy', name: 'Finished goods prices', group: 'Inflation', stage: 'Middle', lead: ['CPI_SVC', 'yoy', 'CPI services', true], claim: 'goods costs reach services later', home: ['us', 'Inflation pipeline'] },   // Design plan 15
  { id: 'ZORI_US', mode: 'yoy', name: 'Asking rents (Zillow)', group: 'Inflation', stage: 'Middle', lead: ['CPI_SHELTER', 'yoy', 'CPI shelter', true], claim: 'about 12 m (SF Fed)', home: ['us', 'Inflation pipeline'] },
  { id: 'WAGE_ATL', mode: 'level', name: 'Wage growth (Atlanta Fed)', group: 'Inflation', stage: 'Late', lead: ['STICKY_CPI', 'level', 'sticky CPI', true], claim: 'wages feed services prices', home: ['us', 'Labour leads'] },
  { id: 'ULC', mode: 'yoy', name: 'Unit labour costs', group: 'Inflation', stage: 'Late', lead: ['CORE_CPI', 'yoy', 'core CPI', true], claim: '2–4 quarters', home: ['us', 'Inflation pipeline'] },
  { id: 'MICH', mode: 'level', name: 'Households’ 1Y inflation expectations', group: 'Inflation', stage: 'Late', lead: CPIY, claim: 'expectations feed wage demands', home: ['us', 'Inflation pipeline'] },
  // Global & Asia
  { id: 'LD_CLI_DIFF', mode: 'level', name: 'Leading indices rising (17 economies)', group: 'Global & Asia', lead: ['BCI_G7', 'level', 'G7 business confidence', true], claim: 'breadth turns before industry', home: ['regime', 'Global breadth & money'] },
  { id: 'LD_CLI_DIFF_XSP', mode: 'level', name: 'Leading indices rising, without share prices', group: 'Global & Asia', lead: ['BCI_G7', 'level', 'G7 business confidence', true], claim: 'breadth turns before industry', home: ['regime', 'Global breadth & money'] },
  { id: 'LD_GC', mode: 'level', name: 'Global cycle composite (a reconstruction)', group: 'Global & Asia', lead: ['SPX', 'yoy', 'S&P 500', true], claim: 'describes the world cycle; turns are seen months late', home: ['regime', 'Global business cycle'] },   // Design plan 9
  { id: 'LD_EL_G10', mode: 'level', name: 'G10 excess liquidity (a reconstruction)', group: 'Global & Asia', lead: ['SPX', 'yoy', 'S&P 500', true], claim: 'stocks follow by 3–6 m (a Bloomberg chart)', home: ['regime', 'Global breadth & money'] },
  { id: 'LD_RNM6', mode: 'level', name: 'Global real narrow money (ex-China)', group: 'Global & Asia', lead: ['BCI_G7', 'level', 'G7 business confidence', true], claim: '6–9 m (Simon Ward)', home: ['regime', 'Global breadth & money'] },
  { id: 'CLI_USA', mode: 'chg6', name: 'US leading index (OECD)', group: 'Global & Asia', lead: IPY, claim: '6 m', home: ['regime', 'Indicators'] },
  { id: 'CLI_CHN', mode: 'chg6', name: 'China leading index (OECD)', group: 'Global & Asia', lead: ['COPPER', 'yoy', 'copper', true], claim: '6 m', home: ['asia', 'What leads'] },
  { id: 'LD_CN_IMPULSE', mode: 'level', name: 'China credit impulse (BIS)', group: 'Global & Asia', lead: ['COPPER', 'yoy', 'copper', true], claim: '9–12 m (arrives a year late)', home: ['cn', 'Economy'] },
  { id: 'LD_ASIA_PULSE', mode: 'level', name: 'Asian trade pulse', group: 'Global & Asia', lead: ['AAXJ', 'yoy', 'Asia ex-Japan equities', true], claim: 'early exporters move first', home: ['asia', 'Trade pulse'] },
  { id: 'TW_ORDERS_YOY', mode: 'level', name: 'Taiwan export orders', group: 'Global & Asia', lead: ['TW_EXP_YOY', 'level', 'Taiwan exports', true], claim: '1–3 m', home: ['tw', 'Economy'] },
  { id: 'KR_EXP_YOY', mode: 'level', name: 'Korea exports', group: 'Global & Asia', lead: ['TWSE', 'yoy', 'Taiwan equities', true], claim: 'the global trade bellwether', home: ['kr', 'Economy'] },
  { id: 'MY_LEADING', mode: 'yoy', name: 'Malaysia leading index (DOSM)', group: 'Global & Asia', lead: ['MY_IPI_YOY', 'level', 'Malaysian output', true], claim: '6 m (DOSM)', home: ['my', 'Economy'] },
  // Markets: price ratios that tend to turn before the economy (the ratio charts live on Markets → Trend)
  { id: 'CAN_XHB', mode: 'yoy', name: 'Homebuilders ÷ S&P 500', group: 'Markets', lead: PAY, claim: 'housing, 6–12 m', home: ['regime', 'Market signals'] },
  { id: 'CAN_KBE', mode: 'yoy', name: 'Banks ÷ S&P 500', group: 'Markets', lead: PAY, claim: 'credit supply', home: ['regime', 'Market signals'] },
  { id: 'CAN_SOX', mode: 'yoy', name: 'Semiconductors ÷ S&P 500', group: 'Markets', lead: ISM, claim: 'ISM and Asian exports, 3–6 m', home: ['regime', 'Market signals'] },
  { id: 'CAN_XLY_XLP', mode: 'yoy', name: 'Discretionary ÷ staples', group: 'Markets', lead: ISM, claim: 'consumer cycle', home: ['regime', 'Market signals'] },
  { id: 'CAN_SPHB_SPLV', mode: 'yoy', name: 'High beta ÷ low volatility', group: 'Markets', lead: ISM, claim: 'risk appetite', home: ['regime', 'Market signals'] },
  { id: 'CAN_IYT_XLU', mode: 'yoy', name: 'Transports ÷ utilities', group: 'Markets', lead: ISM, claim: 'Dow theory: goods moving', home: ['regime', 'Market signals'] },
  { id: 'LB_CUGOLD', mode: 'yoy', name: 'Copper ÷ gold', group: 'Markets', lead: ['GS10', 'chg12', 'the 10Y yield', true], claim: 'yields, 3–6 m', home: ['regime', 'Market signals'] },
  { id: 'SPX', mode: 'yoy', name: 'S&P 500', group: 'Markets', lead: ISM, claim: 'part of the official leading index', home: ['us', 'Equities'] },
];
function ldDerived() {   // ratios the board needs that no file holds
  if (!S.LB_CUGOLD && has('COPPER', 'GOLD')) { const r = combine(S.COPPER, S.GOLD, (a, b) => a / b, {}, 5 * DAY); S.LB_CUGOLD = { ...r, id: 'LB_CUGOLD', label: 'Copper ÷ gold', kind: 'price', source: 'Yahoo Finance (HG=F ÷ GC=F)' }; }
  if (!S.LB_KRW && has('USDKRW')) S.LB_KRW = { ...S.USDKRW, id: 'LB_KRW', label: 'Korean won (US dollars per 1,000 won)', kind: 'price', v: S.USDKRW.v.map(v => 1000 / v) };
}

// ------------------------------------------------------------------ reading a row: latest value, direction, percentile, verdict
const ldFmt = (row, v) => v == null || !isFinite(v) ? '–' : llBase(row.mode) === 'yoy' ? pctF1(v) : llBase(row.mode) === 'level'
  ? (v < 0 ? '−' : '') + fmtNum(Math.abs(v), Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2) + ((S[row.id] || {}).unit === '%' ? '%' : '') : sign(v) + fmtNum(Math.abs(v), Math.abs(v) >= 10 ? 1 : 2);
function ldRead(row, back = 0) {   // back = months earlier (for "turned this month" and the breadth history)
  if (!has(row.id)) return null;
  const m = monthlyOf(row.id, row.mode), n = m.t.length - 1 - back; if (n < 12) return null;
  const v = m.v[n], t = m.t[n], d3 = v - m.v[n - 3], d6 = v - m.v[n - 6];
  const lo = addMonths(t, -120), w = [], dd = [];
  for (let i = 0; i <= n; i++) if (m.t[i] >= lo) { w.push(m.v[i]); if (i >= 3) dd.push(Math.abs(m.v[i] - m.v[i - 3])); }
  const pct = w.filter(x => x <= v).length / w.length * 100, noise = dd.length ? dd.sort((a, b) => a - b)[Math.floor(dd.length / 2)] * 0.25 : 0;
  const st = ldBestLead(row.id, row.mode, row.lead[0], row.lead[1]), tested = !!(st && st.ok);
  const link = tested ? Math.sign(st.rk) : (row.sign || 1), good = row.lead[3] === false ? -1 : 1;
  const dir = Math.abs(d3) <= noise ? 0 : Math.sign(d3) * link * good;   // +1 = points to a better outcome for what it leads
  return { v, t, d3, d6, pct, st, tested, dir, n: n + 1 };
}
const ldWord = (row, dir) => row.group === 'Inflation' ? (dir > 0 ? 'rising' : dir < 0 ? 'easing' : 'flat') : (dir > 0 ? 'improving' : dir < 0 ? 'deteriorating' : 'flat');
const ldArrow = v => v == null ? '–' : v > 0 ? '▲' : v < 0 ? '▼' : '▬';
let ldBoardCache = null;
function ldBoard() {   // every row read once per data load
  if (ldBoardCache && ldBoardCache.at === state.latest && ldBoardCache.n === Object.keys(S).length) return ldBoardCache.rows;
  ldDerived();
  const rows = LB_ROWS.map(row => ({ row, r: ldRead(row) })).filter(x => x.r);
  ldBoardCache = { at: state.latest, n: Object.keys(S).length, rows }; return rows;
}
function ldCount(rows, groups) {   // tested leads only: improving (or rising, for inflation) of all
  const L = rows.filter(x => groups.includes(x.row.group) && x.r.tested);
  return { up: L.filter(x => x.r.dir > 0).length, n: L.length, down: L.filter(x => x.r.dir < 0).length };
}
const LB_GROWTH = ['Growth', 'Jobs', 'Global & Asia', 'Markets'];
function lbSummary() {   // one line for the Strategist View and the Weekly brief
  if (!LEADS) return null;
  const rows = ldBoard(), a = ldCount(rows, LB_GROWTH); if (!a.n) return null;
  const g = ldCount(rows, ['Growth', 'Jobs']), w = ldCount(rows, ['Global & Asia']), m = ldCount(rows, ['Markets']), i = ldCount(rows, ['Inflation']);
  return `${a.up} of ${a.n} tested leads improving (US growth and jobs ${g.up} of ${g.n}, global and Asia ${w.up} of ${w.n}, market canaries ${m.up} of ${m.n})`
    + (i.n ? `; inflation leads ${i.up} of ${i.n} rising.` : '.');
}
function lbSummaryEl(rerender) {
  if (!LEADS) { loadLeads().then(rerender); return null; }
  const s = lbSummary(); if (!s) return null;
  return el('p', { class: 'small lb-line' }, el('b', { text: 'Leads · ' }), s + ' ',
    el('a', { href: '#', text: 'Leading board →', onclick: e => { e.preventDefault(); goSub('regime', 'Leading board'); } }));
}

// ------------------------------------------------------------------ WP52. Leading board (Regime & Leading → Leading board)
state.lbView = 'Growth';
function renderLbTable(c) {
  if (ldWait(c)) return;
  const b = htmlBody(c), view = state.lbView, rows = ldBoard().filter(x => x.row.group === view)
    .sort((x, y) => (y.r.tested - x.r.tested) || (x.row.stage && y.row.stage ? ['Early', 'Middle', 'Late'].indexOf(x.row.stage) - ['Early', 'Middle', 'Late'].indexOf(y.row.stage) : 0));
  const heads = ['Indicator', 'Latest', '3M', '6M', 'Pct (10Y)', 'Leads', 'Claimed', 'Measured', 'Read'], tb = el('tbody'), csv = [heads];
  let ctxShown = false;
  for (const { row, r } of rows) {
    if (!r.tested && !ctxShown) { ctxShown = true; tb.append(el('tr', { class: 'grp' }, el('td', { colspan: heads.length, text: 'Context: shown, but not counted (no stable lead on the dashboard’s test)' }))); }
    const st = r.st, word = ldWord(row, r.dir), [tab, sub] = row.home;
    const tip = (st && st.thin ? `Passes the lead test at ${st.k} months (${corrF(st.rk)} against ${corrF(st.r0)} in the same month) but on only ${Math.round(st.n / 12)} years of history, so it is shown and not counted.`
      : st && !st.missing && !st.short ? leadNote({ ...st, a: row.id }, row.name, row.lead[2]) : `Not tested: ${ldWhy(st)}.`) + ` Data to ${monthLab(r.t)}. Click to open its chart.`;
    tb.append(el('tr', { class: 'row' + (r.tested ? '' : ' ld-ctx'), style: 'cursor:pointer', title: tip, onclick: () => goSub(tab, sub) },
      el('td', { class: 'l', text: row.name }), el('td', { class: 'num strong', text: ldFmt(row, r.v) }),
      el('td', { class: 'num', text: ldArrow(r.d3) }), el('td', { class: 'num', text: ldArrow(r.d6) }), el('td', { class: 'num', text: ordF(r.pct) }),
      el('td', { class: 'l', text: row.lead[2] }), el('td', { class: 'l muted', text: row.claim }), el('td', { class: 'l', text: ldMeasured(st) }),
      el('td', { class: 'num ' + (r.dir > 0 ? (row.group === 'Inflation' ? 'dn' : 'up') : r.dir < 0 ? (row.group === 'Inflation' ? 'up' : 'dn') : ''), text: word })));
    csv.push([row.name, r.v, r.d3, r.d6, r.pct, row.lead[2], row.claim, ldMeasured(st), word, monthLab(r.t)]);
  }
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table ld-table' }, el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: [0, 5, 6, 7].includes(i) ? 'l' : '' })))), tb)));
  capRows(tb, 'lb_table_' + view, 16);
  c.csv = csv;
  const k = ldCount(ldBoard(), [view]);
  setNote(c, `${view}: ${k.up} of ${k.n} tested leads ${view === 'Inflation' ? 'point to rising inflation' : 'point to improvement'}, ${k.down} the other way. `
    + 'Measured = the lead the dashboard finds on the full history (months, then the correlation at that lead), searched over 2 to 18 months; it counts only if it is at least 0.40, beats the same-month figure by 0.05 and holds in both halves of the history. Grey rows fail that test: they are still worth watching, but are not counted. Claimed = what strategists usually say. 3M and 6M = direction of the indicator; Read = what that direction implies for what it leads (inflation rows read rising or easing). Hover a row for the full test; click it to open its chart.');
  setSource(c, 'FRED, OECD, NY Fed, Zillow, Yahoo Finance, DOSM via data.gov.my; lead tests calculated by the dashboard');
}
function ldHistory(groups, months = 120) {   // share of tested leads improving at each month-end (tests use the full history: a description, not a back-test)
  const rows = ldBoard().filter(x => groups.includes(x.row.group) && x.r.tested), out = { t: [], v: [] };
  if (!rows.length) return out;
  const ser = rows.map(({ row, r }) => { const m = monthlyOf(row.id, row.mode); return { m, at: new Map(m.t.map((t, i) => [t, i])), link: Math.sign(r.st.rk) * (row.lead[3] === false ? -1 : 1) }; });
  const end = Math.max(...ser.map(x => x.m.t[x.m.t.length - 1]));
  for (let j = months; j >= 0; j--) {
    const t = addMonths(end, -j); let up = 0, n = 0;
    for (const { m, at, link } of ser) { const i = at.has(t) ? at.get(t) : -1; if (i < 3) continue; n++; if (Math.sign(m.v[i] - m.v[i - 3]) * link > 0) up++; }
    if (n >= Math.max(3, rows.length * 0.6)) { out.t.push(t); out.v.push(up / n * 100); }
  }
  return out;
}
state.lbBreadth = 'all';
function renderLbBreadth(c) {
  if (ldWait(c)) return;
  const yrs = Math.max(3, Math.round((state.to - state.from) / (365.25 * DAY))), mo = Math.min(240, yrs * 12);
  if (state.lbBreadth === 'spx') {
    const all = ldHistory(LB_GROWTH, mo); if (!all.t.length || !has('SPX')) return setEmpty(c, 'Waiting for data.');
    drawPair(c, { name: 'Tested leads improving, % (growth, global, markets)', data: pts(all, state.from, state.to) }, { name: 'S&P 500, % YoY', data: pts(yoyOf('SPX', 12), state.from, state.to) },
      { fmtA: v => fmtNum(v, 0) + '%', fmtB: pctF1, axisA: v => fmtNum(v, 0) + '%', axisB: v => fmtNum(v, 0) + '%', zeroB: true });
  } else {
    // two lines at rest; the three groups on their own view; 3-month averages, because a group of four moves in steps of 25 (five monthly lines were unreadable; 22 Dec 2026)
    const by = state.lbBreadth === 'groups', avg = h => ({ t: h.t.slice(2), v: h.v.slice(2).map((v, i) => (v + h.v[i + 1] + h.v[i]) / 3) });
    const L = (by ? [['US growth & jobs', ['Growth', 'Jobs']], ['Global & Asia', ['Global & Asia']], ['Market canaries', ['Markets']]] : [['Growth leads improving', LB_GROWTH], ['Inflation leads rising', ['Inflation']]])
      .map(([name, g]) => ({ name: name + ', 3M average', data: pts(avg(ldHistory(g, mo)), state.from, state.to) })).filter(x => x.data.length);
    if (!L.length) return setEmpty(c, 'Waiting for data.');
    drawLines(c, L, { fmt: v => fmtNum(v, 0) + '%', axisFmt: v => fmtNum(v, 0) + '%', hlines: [{ y: 50 }], endLabels: false, areas: recessionAreas(state.from, state.to) });
  }
  setNote(c, 'The breadth of the leads: the share of tested leads whose 3-month direction points to improvement (for inflation: to rising prices). Drawn as a 3-month average. Readings below 50% for several months have come before slowdowns; a rebound from below 30% before recoveries. The leads are chosen with the full history, so this is a description of the past, not a back-tested signal. Shaded: US recessions.');
  setSource(c, 'Dashboard calculation from the Leading board’s tested rows');
}
function lbTurns() {   // leads whose 3-month direction changed in their latest month (also read by the Strategist View's What changed)
  const out = []; for (const { row, r } of ldBoard()) { const p = ldRead(row, 1); if (!p || p.dir === r.dir || r.dir === 0) continue; out.push({ row, r, p }); }
  return out;
}
function renderLbChanges(c) {
  if (ldWait(c)) return;
  const b = htmlBody(c), out = lbTurns();
  out.sort((x, y) => (y.r.t - x.r.t) || (y.r.tested - x.r.tested));
  if (!out.length) { b.append(el('div', { class: 'empty', text: 'No lead changed direction in its latest month.' })); return; }
  const tb = el('tbody'), csv = [['Indicator', 'Turned', 'Data month', 'Tested lead']];
  for (const { row, r } of out.slice(0, 14)) {
    tb.append(el('tr', { class: 'row' + (r.tested ? '' : ' ld-ctx'), style: 'cursor:pointer', title: 'Click to open its chart', onclick: () => goSub(...row.home) },
      el('td', { class: 'l', text: row.name }), el('td', { class: 'num ' + ((r.dir > 0) !== (row.group === 'Inflation') ? 'up' : 'dn'), text: (r.dir > 0 ? '▲ ' : '▼ ') + ldWord(row, r.dir) }),
      el('td', { class: 'num muted', text: monthLab(r.t) }), el('td', { class: 'num', text: r.tested ? 'yes' : 'context' })));
    csv.push([row.name, ldWord(row, r.dir), monthLab(r.t), r.tested ? 'yes' : 'context']);
  }
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf watch' }, el('thead', {}, el('tr', {}, ...['Indicator', 'Turned', 'Data', 'Tested'].map((h, i) => el('th', { text: h, class: i ? '' : 'l' })))), tb)));
  c.csv = csv;
  setNote(c, 'Leads whose 3-month direction changed in their latest month, newest data first. One turn is noise until it lasts; grey rows are context, not tested leads.');
  setSource(c, 'Dashboard calculation');
}
function lbTiles() {
  const box = $('#regKpis'), sub = (SUBTABS.regime[state.sub.regime || 0] || [])[0]; if (!box || sub !== 'Leading board') return;
  if (!LEADS) { loadLeads().then(() => state.tab === 'regime' && renderTab()); return; }
  box.querySelectorAll('.kpi').forEach(k => { k.hidden = true; });
  const rows = ldBoard(), back = ldBoard3m(), tile = (l, v, d, f) => box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: l }), el('div', { class: 'k-value', text: v }), el('div', { class: 'k-delta', text: d }), el('div', { class: 'k-asof', text: f })));
  for (const [lab, g, word] of [['Tested leads improving', LB_GROWTH, 'improving'], ['US growth & jobs leads', ['Growth', 'Jobs'], 'improving'], ['Inflation leads rising', ['Inflation'], 'rising'],
    ['Global & Asia leads', ['Global & Asia'], 'improving'], ['Market canaries', ['Markets'], 'improving']]) {
    const k = ldCount(rows, g), p = ldCount(back, g); if (!k.n) continue;
    tile(lab, `${k.up} of ${k.n}`, `3M ago ${p.up} of ${p.n}`, 'tested leads only');
  }
}
function ldBoard3m() { return LB_ROWS.map(row => ({ row, r: ldRead(row, 3) })).filter(x => x.r); }

// ------------------------------------------------------------------ WP53. US cycle sequence (US → Cycle sequence)
const CS_BASKETS = [['LD_BASKET_LEAD', 'Leading'], ['LD_BASKET_CYC', 'Cyclical'], ['LD_BASKET_AGG', 'Aggregate'], ['LD_BASKET_LAG', 'Lagging']];
const CS_COMP = [   // [basket, id, name, transform: g6 (6M annualised growth) · d6 (6M change) · lvl (level), sign]
  ['Leading', 'PERMIT1', 'Single-family permits', 'g6', 1], ['Leading', 'LD_OI_PHI', 'Orders minus inventories', 'lvl', 1], ['Leading', 'M2REAL', 'Real M2', 'g6', 1],
  ['Leading', 'T10YFF', '10Y − fed funds', 'lvl', 1], ['Leading', 'AWHMAN', 'Factory weekly hours', 'd6', 1],
  ['Cyclical', 'RES_JOBS', 'Residential construction jobs', 'g6', 1], ['Cyclical', 'DMANEMP', 'Durable-goods jobs', 'g6', 1], ['Cyclical', 'HTRUCKS', 'Heavy truck sales', 'g6', 1],
  ['Cyclical', 'HSN1F', 'New home sales', 'g6', 1], ['Cyclical', 'NEWORDER', 'Core capital-goods orders', 'g6', 1],
  ['Aggregate', 'PAYEMS', 'Payrolls', 'g6', 1], ['Aggregate', 'REALINC_XT', 'Real income less transfers', 'g6', 1], ['Aggregate', 'RETAIL_REAL', 'Real retail sales', 'g6', 1], ['Aggregate', 'INDPRO', 'Industrial production', 'g6', 1],
  ['Lagging', 'UNRATE', 'Unemployment rate (inverted)', 'd6', -1], ['Lagging', 'CORE_CPI', 'Core CPI', 'g6', 1],
];
function csTransform(id, how) {   // monthly, from the 3-month average
  const m = monthlyOf(id, 'level'), t = [], v = [], a = [];
  for (let i = 2; i < m.v.length; i++) a.push([m.t[i], (m.v[i] + m.v[i - 1] + m.v[i - 2]) / 3]);
  for (let i = 0; i < a.length; i++) {
    if (how === 'lvl') { t.push(a[i][0]); v.push(a[i][1]); continue; }
    if (i < 6) continue; const p = a[i - 6][1];
    if (how === 'g6' && p > 0) { t.push(a[i][0]); v.push((Math.pow(a[i][1] / p, 2) - 1) * 100); } else if (how === 'd6') { t.push(a[i][0]); v.push(a[i][1] - p); }
  }
  return { t, v, avg: a };
}
const runOf = s => { const n = s.v.length - 1, sg = Math.sign(s.v[n]); let k = n; while (k > 0 && Math.sign(s.v[k - 1]) === sg) k--; return { sg, months: n - k + 1, since: s.t[k] }; };
function renderCsBaskets(c) {
  if (ldWait(c)) return;
  const L = CS_BASKETS.filter(([id]) => has(id)); if (!L.length) return setEmpty(c, 'Waiting for data.');
  drawLines(c, L.map(([id, n]) => ({ name: n + ' basket', data: pts(S[id], state.from, state.to) })), { fmt: zf, axisFmt: v => fmtNum(v, 1), zero: true, endLabels: false, areas: recessionAreas(state.from, state.to) });
  const desc = L.map(([id, n]) => { const r = runOf(S[id]); return `${n} ${r.sg >= 0 ? 'above' : 'below'} its usual pace for ${r.months} month${r.months === 1 ? '' : 's'}`; });
  const st = ldBestLead('LD_BASKET_LEAD', 'level', 'LD_BASKET_AGG', 'level');
  setNote(c, `Where the sequence stands: ${desc.join('; ')}. `
    + `Recessions have followed the order Leading → Cyclical → Aggregate → Lagging: housing, orders and money turn first, then the cyclical jobs and big-ticket purchases, then the whole economy, and inflation and unemployment last. On this history the Leading basket ${st && st.ok ? `has led the Aggregate basket by ${st.k} months (correlation ${corrF(st.rk)} against ${corrF(st.r0)} in the same month)` : `is ${ldWhy(st)} against the Aggregate basket`}. `
    + 'The Cyclical basket moves in the same month as payrolls on the dashboard’s test, so read it as confirmation, not warning. Each basket averages its components’ six-month change, each measured in standard deviations from its own past (using only data available at the time), so 0 is the usual pace and below 0 means slower than usual, not shrinking. Shaded: US recessions.');
  setSource(c, 'FRED (permits, regional Fed surveys, money, curve, hours, jobs, trucks, orders, income, retail sales, output, unemployment, CPI); calculated (method after EPB Macro Research)');
}
function renderCsTable(c) {
  const b = htmlBody(c), heads = ['Component', 'Basket', '6M change', 'Since its peak', 'Flag'], tb = el('tbody'), csv = [heads];
  let grp = null;
  for (const [bk, id, name, how, sg] of CS_COMP) {
    if (!has(id)) continue;
    const x = csTransform(id, how); if (!x.v.length) continue;
    const v = x.v[x.v.length - 1] * sg, a = x.avg, n = a.length - 1, lo = addMonths(a[n][0], -60);
    let pk = n; for (let i = n; i >= 0 && a[i][0] >= lo; i--) if (sg > 0 ? a[i][1] > a[pk][1] : a[i][1] < a[pk][1]) pk = i;
    const since = n - pk, flag = v < 0 && since >= 6 ? '⚠ rolled over' : v < 0 ? 'falling' : since === 0 ? 'at a 5-year high' : 'rising';
    if (bk !== grp) { grp = bk; tb.append(el('tr', { class: 'grp' }, el('td', { colspan: heads.length, text: bk })));
    }
    tb.append(el('tr', { class: 'row', title: `${S[id].label} · data to ${monthLab(a[n][0])}` }, el('td', { class: 'l', text: name }), el('td', { class: 'l muted', text: bk }),
      el('td', { class: 'num ' + (v > 0 ? 'up' : v < 0 ? 'dn' : ''), text: how === 'g6' ? pctF1(v) + ' a yr' : (v > 0 ? '+' : v < 0 ? '−' : '') + fmtNum(Math.abs(v), Math.abs(v) >= 10 ? 1 : 2) }),
      el('td', { class: 'num', text: since === 0 ? 'at peak' : since + ' m' }), el('td', { class: 'num ' + (flag.startsWith('⚠') ? 'dn' : ''), text: flag })));
    csv.push([name, bk, v, since, flag]);
  }
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf watch' }, el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i < 2 ? 'l' : '' })))), tb)));
  c.csv = csv;
  setNote(c, '6M change = six-month annualised growth of the 3-month average (levels and spreads: the change, or the level itself for the survey and the curve). Since its peak = months since the 3-month average was highest in the last 5 years. ⚠ rolled over = falling and six months or more past its peak.');
  setSource(c, 'FRED; calculated');
}
state.csHouse = 'supply';
function renderCsHousing(c) {
  if (ldWait(c)) return;
  if (state.csHouse === 'xhb') {
    if (!has('PERMIT1', 'CAN_XHB')) return setEmpty(c, 'Waiting for data.');
    drawPair(c, { name: 'Single-family permits, % YoY', data: pts(yoyOf('PERMIT1', 12), state.from, state.to) }, { name: 'Homebuilders ÷ S&P 500, % YoY', data: pts(monthlyOf('CAN_XHB', 'yoy'), state.from, state.to) },
      { fmtA: pctF1, fmtB: pctF1, axisA: v => fmtNum(v, 0) + '%', axisB: v => fmtNum(v, 0) + '%', zeroA: true, zeroB: true });
    const st = ldBestLead('CAN_XHB', 'yoy', 'PERMIT1', 'yoy');
    setNote(c, `Homebuilder shares price the housing cycle as it happens: ${st && st.ok ? `they have led permits by ${st.k} months` : `on this history they ${ldWhyP(st)} as permits`} (correlation ${st && st.r0 != null ? corrF(st.r0) : '–'} in the same month). Against payrolls the shares lead by more than a year (Leading board, Markets view).`);
  } else {
    if (!has('PERMIT1', 'MSACSR')) return setEmpty(c, 'Waiting for data.');
    drawPair(c, { name: 'Single-family permits, % YoY', data: pts(yoyOf('PERMIT1', 12), state.from, state.to) }, { name: 'New homes for sale, months’ supply', data: pts(S.MSACSR, state.from, state.to) },
      { fmtA: pctF1, fmtB: v => fmtNum(v, 1), axisA: v => fmtNum(v, 0) + '%', axisB: v => fmtNum(v, 0), zeroA: true });
    const p = ldBestLead('PERMIT1', 'yoy', 'UNRATE', 'chg12'), m = ldBestLead('MSACSR', 'level', 'UNRATE', 'chg12'), a = asOf(S.MSACSR, state.latest), y = asOf(yoyOf('PERMIT1', 12), state.latest);
    setNote(c, `Permits ${y ? (y.v >= 0 ? 'up ' : 'down ') + fmtNum(Math.abs(y.v), 1) + '% on a year' : ''}; ${a ? fmtNum(a.v, 1) : '–'} months of new homes for sale (${monthLab(a.t)}). Housing is the business cycle’s first domino: on the dashboard’s test, falling permits have led a rise in unemployment by ${p && p.ok ? p.k + ' months (' + corrF(p.rk) + ')' : '– (' + ldWhy(p) + ')'}, and a rising supply of unsold homes by ${m && m.ok ? m.k + ' months (' + corrF(m.rk) + ')' : '– (' + ldWhy(m) + ')'}. Both since the 1960s.`);
  }
  setSource(c, srcOf(state.csHouse === 'xhb' ? ['PERMIT1', 'XHB', 'SPX'] : ['PERMIT1', 'MSACSR']));
}
function renderCsFreight(c) {
  const L = [['HTRUCKS', 'Heavy truck sales'], ['TRUCK_TON', 'Truck tonnage'], ['FREIGHT_CASS', 'Cass freight shipments']].filter(([id]) => has(id))
    .map(([id, n]) => ({ name: n + ', % YoY', data: pts(yoyOf(id, 12), state.from, state.to) }));
  if (!L.length) return setEmpty(c, 'Waiting for data.');
  drawLines(c, L, { fmt: pctF1, axisFmt: v => fmtNum(v, 0) + '%', zero: true, endLabels: false, areas: recessionAreas(state.from, state.to) });
  const st = ldBestLead('HTRUCKS', 'yoy', 'UNRATE', 'chg12');
  setNote(c, `Goods have to move before they are sold: freight volumes and orders for heavy trucks track the goods economy closely. On the dashboard’s test heavy truck sales ${st && st.ok ? 'lead unemployment by ' + st.k + ' months' : ldWhyP(st) + ' as unemployment'}, so treat them as a confirmation of the cycle, not a warning. Truck tonnage and Cass shipments are freight-industry indices published through FRED. Shaded: US recessions.`);
  setSource(c, srcOf(['HTRUCKS', 'TRUCK_TON', 'FREIGHT_CASS']));
}
function csTiles(box, tile) {
  for (const [id, n] of CS_BASKETS.slice(0, 3)) if (has(id)) { const a = asOf(S[id], state.latest), b = asOf(S[id], addMonths(a.t, -3)), r = runOf(S[id]);
    tile(n + ' basket', zf(a.v), `${r.sg >= 0 ? 'above' : 'below'} usual ${r.months} m${b ? ' · 3M ago ' + zf(b.v) : ''}`, monthLab(a.t)); }
  if (has('PERMIT1')) { const y = yoyOf('PERMIT1', 12), a = asOf(y, state.latest); tile('Single-family permits', pctF1(a.v), 'year on year', monthLab(a.t)); }
  if (has('MSACSR')) { const a = asOf(S.MSACSR, state.latest), b = asOf(S.MSACSR, addMonths(a.t, -12)); tile('Months’ supply (homes)', fmtNum(a.v, 1), b ? `a year ago ${fmtNum(b.v, 1)}` : '', monthLab(a.t)); }
}

// ------------------------------------------------------------------ WP54. Labour leads (US → Labour leads)
function renderLabTemp(c) {
  const L = [['TEMPHELPS', 'Temporary help jobs'], ['FT_EMP', 'Full-time jobs'], ['PAYEMS', 'All payrolls']].filter(([id]) => has(id))
    .map(([id, n]) => ({ name: n + ', % YoY', data: pts(yoyOf(id, 12), state.from, state.to) }));
  if (!L.length) return setEmpty(c, 'Waiting for data.');
  drawLines(c, L, { fmt: pctF1, axisFmt: v => fmtNum(v, 0) + '%', zero: true, endLabels: false, areas: recessionAreas(state.from, state.to) });
  const st = ldBestLead('TEMPHELPS', 'yoy', 'PAYEMS', 'yoy'), a = asOf(yoyOf('TEMPHELPS', 12), state.latest);
  setNote(c, `Temporary help jobs ${a ? (a.v >= 0 ? 'up ' : 'down ') + fmtNum(Math.abs(a.v), 1) + '% on a year' : ''}. Temps are the first hired and the first let go, so the swings are larger, but on the dashboard’s test they ${st && st.ok ? 'lead payrolls by ' + st.k + ' months' : ldWhyP(st) + ' as payrolls (context, not a lead)'}: read a fall as confirmation that hiring is cooling, not as an early warning. Full-time jobs fall faster than part-time ones in downturns. Shaded: US recessions.`);
  setSource(c, srcOf(['TEMPHELPS', 'FT_EMP', 'PAYEMS']));
}
function renderLabPostings(c) {
  if (!has('INDEED', 'JOLTS')) return setEmpty(c, 'Waiting for data.');
  drawPair(c, { name: 'Indeed job postings (Feb 2020 = 100, daily)', data: pts(S.INDEED, state.from, state.to) }, { name: 'Job openings, JOLTS (millions)', data: pts({ t: S.JOLTS.t, v: S.JOLTS.v.map(v => v / 1000) }, state.from, state.to) },
    { fmtA: v => fmtNum(v, 1), fmtB: v => fmtNum(v, 2) + 'm', axisA: v => fmtNum(v, 0), axisB: v => fmtNum(v, 1) + 'm' });
  const a = asOf(S.INDEED, state.latest), j = asOf(S.JOLTS, state.latest);
  setNote(c, `Online job postings at ${fmtNum(a.v, 1)} (${nice(a.t)}; 100 = February 2020) against ${fmtNum(j.v / 1000, 2)} million official openings (${monthLab(j.t)}). Postings are daily and the official count arrives about six weeks late, so postings show the turn first; their history starts in 2020, too short to test as a lead.`);
  setSource(c, srcOf(['INDEED', 'JOLTS']));
}
function labTiles(box, tile) {
  const lv = (id, l, f, d) => { if (!has(id)) return; const a = asOf(S[id], state.latest), b = asOf(S[id], addMonths(a.t, -12)); tile(l, f(a.v), b ? `a year ago ${f(b.v)}` : '', d ? d(a.t) : monthLab(a.t)); };
  lv('AWOTMAN', 'Overtime hours', v => fmtNum(v, 1) + ' h'); lv('QUITS', 'Quits rate', v => fmtNum(v, 1) + '%');
  if (has('TEMPHELPS')) { const a = asOf(yoyOf('TEMPHELPS', 12), state.latest); tile('Temp help jobs', pctF1(a.v), 'year on year', monthLab(a.t)); }
  lv('INDEED', 'Job postings (Indeed)', v => fmtNum(v, 1), nice); lv('CCSA', 'Continuing claims', v => fmtNum(v / 1e6, 2) + 'm', nice);
}

// ------------------------------------------------------------------ WP55. Inflation pipeline (US → Inflation)
const INF_LATE = [['STICKY_CPI', 'level', 'Sticky-price core CPI'], ['MEDIAN_CPI', 'avg12', 'Median CPI (12-month average)'], ['TRIM_PCE', 'level', 'Trimmed-mean PCE'], ['FWD5Y5Y', 'level', 'Market 5y5y inflation expectations']];
function ldAvg12(id) { const m = monthlyOf(id, 'level'), t = [], v = []; for (let i = 11; i < m.v.length; i++) { t.push(m.t[i]); v.push(m.v.slice(i - 11, i + 1).reduce((a, b) => a + b, 0) / 12); } return { t, v }; }
// Design plan 15, C3: the test's result for the stages, counted from the rows (it used to be typed: "only factory prices paid lead CPI")
function infPipeTest(rows) {
  const and = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
  const lc = s => s.charAt(0).toLowerCase() + s.slice(1), nm = x => `${lc(x.row.name)} before ${x.row.lead[2]}`, nm1 = x => `${lc(x.row.name)} (against ${x.row.lead[2]})`;
  const ok = rows.filter(x => x.r.tested), thin = rows.filter(x => !x.r.tested && x.r.st && x.r.st.thin), short = rows.filter(x => !x.r.st || x.r.st.missing || x.r.st.short);
  const tog = rows.filter(x => !x.r.tested && !thin.includes(x) && !short.includes(x) && x.r.st.verdict === 'Moves together'), rest = rows.length - ok.length - thin.length - short.length - tog.length;
  const parts = [];
  if (tog.length) parts.push(`${tog.length} move${tog.length === 1 ? 's' : ''} in the same month as the price ${tog.length === 1 ? 'it feeds' : 'they feed'}`);
  if (thin.length) parts.push(`${and(thin.map(nm1))} ${thin.length === 1 ? 'looks' : 'look'} strong but on too short a history to count`);
  if (short.length) parts.push(`${short.length} ${short.length === 1 ? 'has' : 'have'} too little history to test`);
  if (rest) parts.push(`${rest} ${rest === 1 ? 'shows' : 'show'} a weak link or ${rest === 1 ? 'follows' : 'follow'} rather than ${rest === 1 ? 'leads' : 'lead'}`);
  return `On the dashboard’s test ${ok.length ? `${ok.length} of the ${rows.length} stages lead the price they feed: ${and(ok.map(nm))}` : `none of the ${rows.length} stages leads the price it feeds`}`
    + (parts.length ? `; of the rest, ${and(parts)}.` : '.');
}
function renderInfPipe(c) {
  if (ldWait(c)) return;
  const b = htmlBody(c), heads = ['Stage', 'Latest', '3M', 'Pct (10Y)', 'Feeds into', 'Measured lead', 'Read'], tb = el('tbody'), csv = [heads];
  const rows = ldBoard().filter(x => x.row.group === 'Inflation'), stages = { Early: 'Early: commodities, supply chains, factory prices', Middle: 'Middle: import, producer and rent prices', Late: 'Late: wages, costs and expectations' };
  for (const sg of ['Early', 'Middle', 'Late']) {
    tb.append(el('tr', { class: 'grp ld-' + sg.toLowerCase() }, el('td', { colspan: heads.length, text: stages[sg] })));
    for (const { row, r } of rows.filter(x => x.row.stage === sg)) {
      const w = ldWord(row, r.dir);
      tb.append(el('tr', { class: 'row' + (r.tested ? '' : ' ld-ctx'), title: (r.st && !r.st.missing && !r.st.short ? leadNote({ ...r.st, a: row.id }, row.name, row.lead[2]) : 'Not tested: ' + ldWhy(r.st)) + ` Data to ${monthLab(r.t)}.` },
        el('td', { class: 'l', text: row.name }), el('td', { class: 'num strong', text: ldFmt(row, r.v) }), el('td', { class: 'num', text: ldArrow(r.d3) }), el('td', { class: 'num', text: ordF(r.pct) }),
        el('td', { class: 'l', text: row.lead[2] }), el('td', { class: 'l', text: ldMeasured(r.st) }), el('td', { class: 'num ' + (r.dir > 0 ? 'dn' : r.dir < 0 ? 'up' : ''), text: w })));
      csv.push([row.name, r.v, r.d3, r.pct, row.lead[2], ldMeasured(r.st), w]);
    }
  }
  tb.append(el('tr', { class: 'grp' }, el('td', { colspan: heads.length, text: 'Where it ends: underlying inflation' })));
  for (const [id, how, name] of INF_LATE) {
    if (!has(id)) continue; const s = how === 'avg12' ? ldAvg12(id) : monthlyOf(id, 'level'), n = s.v.length - 1; if (n < 3) continue;
    const v = s.v[n], d3 = v - s.v[n - 3], lo = addMonths(s.t[n], -120), w = s.v.filter((x, i) => s.t[i] >= lo), pct = w.filter(x => x <= v).length / w.length * 100;
    tb.append(el('tr', { class: 'row', title: `Data to ${monthLab(s.t[n])}` }, el('td', { class: 'l', text: name }), el('td', { class: 'num strong', text: fmtNum(v, 2) + '%' }), el('td', { class: 'num', text: ldArrow(Math.abs(d3) < 0.05 ? 0 : d3) }),
      el('td', { class: 'num', text: ordF(pct) }), el('td', { class: 'l muted', text: '–' }), el('td', { class: 'l muted', text: 'outcome' }), el('td', { class: 'num', text: d3 > 0.05 ? 'rising' : d3 < -0.05 ? 'easing' : 'flat' })));
    csv.push([name, v, d3, pct, '', 'outcome', '']);
  }
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table ld-table' }, el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: [0, 4, 5].includes(i) ? 'l' : '' })))), tb)));
  c.csv = csv;
  const front = rows.filter(x => x.row.stage === 'Early'), up = front.filter(x => x.r.dir > 0).length, back = rows.filter(x => x.row.stage !== 'Early'), bu = back.filter(x => x.r.dir > 0).length;
  setNote(c, `The front of the pipeline is ${up > front.length / 2 ? 'warming' : up < front.length / 2 ? 'cooling' : 'mixed'} (${up} of ${front.length} rising) and the back ${bu > back.length / 2 ? 'warming' : bu < back.length / 2 ? 'cooling' : 'mixed'} (${bu} of ${back.length}). `
    + 'Price pressure usually travels from commodities and supply chains, through factory, import and producer prices and rents, to wages and the sticky part of consumer prices. '
    + infPipeTest(rows) + ' So this table says where pressure is building, not when CPI will turn. Grey = context.');
  setSource(c, 'FRED (EIA oil, BLS import, producer and consumer prices, Philadelphia Fed, Atlanta Fed, Cleveland Fed, Dallas Fed, BLS unit labour costs, University of Michigan); NY Fed; Zillow; calculated');
}
// ------------------------------------------------------------------ Design plan 15, Part C: producer vs consumer prices (US → Inflation pipeline)
// Six pairs, all % on a year, drawn by ldLeadPair: every lead, correlation and "same month" in the note is the dashboard's own
// test worked out live (ldBestLead, llCorrAt), never typed. [producer series, consumer series, names for the note, one plain sentence]
const PPI_PAIRS = {
  fd: [['PPI_FD', 'yoy', 'Producer prices, final demand, % YoY'], ['CPI', 'yoy', 'Consumer prices (CPI), % YoY'], ['PPI final demand', 'CPI'],
    'Producer prices of everything sold to final buyers (goods, services and construction) against the prices consumers pay.'],
  core: [['PPI_FD_CORE', 'yoy', 'Producer prices, final demand less foods and energy, % YoY'], ['CORE_CPI', 'yoy', 'Core CPI, % YoY'], ['core PPI (final demand)', 'core CPI'],
    'Both without food and energy: producer prices for final demand against core consumer prices.'],
  fg: [['PPI_FG', 'yoy', 'Producer prices, finished goods, % YoY'], ['CPI', 'yoy', 'Consumer prices (CPI), % YoY'], ['PPI finished goods', 'CPI'],
    'Producer prices of finished goods, the measure with the longest history, against the prices consumers pay.'],
  fgcore: [['PPI_FG', 'yoy', 'Producer prices, finished goods, % YoY'], ['CORE_CPI', 'yoy', 'Core CPI, % YoY'], ['PPI finished goods', 'core CPI'],
    'Producer prices of finished goods against core consumer prices, which leave out food and energy and move more slowly.'],
  fgsvc: [['PPI_FG', 'yoy', 'Producer prices, finished goods, % YoY'], ['CPI_SVC', 'yoy', 'CPI services, % YoY'], ['PPI finished goods', 'CPI services'],
    'Producer prices of finished goods against the services part of consumer prices, the slowest-moving part.'],
  int: [['PPI_INT', 'yoy', 'Producer prices, processed goods for intermediate demand, % YoY'], ['PPI_FG_CORE', 'yoy', 'Producer prices, finished goods less foods and energy, % YoY'], ['PPI intermediate goods', 'core PPI (finished goods)'],
    'Inside producer prices: processed goods that firms buy to make other goods, against finished goods without food and energy.'],
};
const PPI_OPTS = [['fd', 'PPI final demand · CPI'], ['core', 'Core PPI · core CPI'], ['fg', 'Finished goods · CPI'], ['fgcore', 'Finished goods · core CPI'],
  ['fgsvc', 'Finished goods · CPI services'], ['int', 'Intermediate goods · core finished goods']];
state.ppiPair = 'fd'; state.ppiLead = '0';
const ppiPair = () => PPI_PAIRS[state.ppiPair] || PPI_PAIRS.fd;
function ppiEarliest() {   // the pair's own first month on a year (MAX starts there)
  const [a, b] = ppiPair(); if (!has(a[0], b[0])) return state.earliest;
  const A = monthlyOf(a[0], a[1]), B = monthlyOf(b[0], b[1]); return A.t.length && B.t.length ? Math.max(A.t[0], B.t[0]) : state.earliest;
}
function renderInfPpi(c) {
  const [a, b, nm, about] = ppiPair();
  if (!has(a[0], b[0])) return setEmpty(c, 'Waiting for data (next daily run).');
  const st0 = ldBestLead(a[0], a[1], b[0], b[1]), A = llSeries(a[0], a[1]), B = llSeries(b[0], b[1]);
  // the takeaway first (setNote shows the first sentence; the rest folds behind "How to read"): the test's verdict in words, live
  const tested = st0 && !st0.missing && !st0.short, same = tested && !st0.ok && st0.verdict === 'Moves together' && Math.abs(st0.rk) - Math.abs(st0.r0) < 0.05;
  const plain = !tested ? '' : st0.ok ? `On the dashboard’s test ${nm[0]} leads ${nm[1]}.` : same ? `On the dashboard’s test ${nm[0]} and ${nm[1]} move in the same month: no lead.`
    : st0.thin ? `On the dashboard’s test ${nm[0]} leads ${nm[1]} on too short a history to count.` : `On the dashboard’s test ${nm[0]} does not lead ${nm[1]}: the best fit, ${st0.k} months, fails the test.`;
  let since = '';
  const first = x => Math.min(...x.keys()), y1990 = Date.UTC(1990, 0, 1);
  if (st0 && st0.k && first(A) < y1990 && first(B) < y1990) {
    const rk = llCorrAt(A, B, st0.k, y1990), r0 = llCorrAt(A, B, 0, y1990);
    if (rk != null && r0 != null) since = `Since 1990: correlation ${corrF(rk)} at ${st0.k} months against ${corrF(r0)} in the same month.`;
  }
  const st = ldLeadPair(c, a, b, state.ppiLead === '1', [plain, about].filter(Boolean).join(' '), { names: nm },
    [since, 'The latest PPI release line by line is on Inflation → Inflation by component (choose PPI).'].filter(Boolean).join(' '));
  ldLeadLabel(c, st);
}
function renderInfCore(c) {
  const L = [];
  if (has('CORE_CPI')) L.push({ name: 'Core CPI, % YoY', data: pts(yoyOf('CORE_CPI', 12), state.from, state.to) });
  for (const [id, how, name] of INF_LATE.slice(0, 3)) if (has(id)) L.push({ name, data: pts(how === 'avg12' ? ldAvg12(id) : S[id], state.from, state.to) });
  if (!L.length) return setEmpty(c, 'Waiting for data.');
  drawLines(c, L, { fmt: v => fmtNum(v, 2) + '%', axisFmt: v => fmtNum(v, 0) + '%', hlines: [{ y: 2, label: '2% target' }], endLabels: false });
  setNote(c, 'Measures that strip out the noisiest prices: sticky-price CPI (Atlanta Fed: prices that change rarely, so they reflect expected inflation), median CPI (Cleveland Fed, the middle price change each month, averaged over a year here) and trimmed-mean PCE (Dallas Fed). When they turn, the Fed listens; they move slowly and lag the pipeline above.');
  setSource(c, srcOf(['CORE_CPI', 'STICKY_CPI', 'MEDIAN_CPI', 'TRIM_PCE']));
}
function infTiles(box, tile) {
  if (has('ZORI_US')) { const a = asOf(monthlyOf('ZORI_US', 'yoy'), state.latest); if (a) tile('Asking rents', pctF1(a.v), 'year on year (Zillow)', monthLab(a.t)); }
  if (has('PHILLY_PP')) { const a = asOf(S.PHILLY_PP, state.latest), q = pctRank(S.PHILLY_PP, state.latest, 10); tile('Prices paid (Philly Fed)', fmtNum(a.v, 1), q ? ordinal(q.p) + ' percentile, 10 years' : '', monthLab(a.t)); }
  if (has('WAGE_ATL')) { const a = asOf(S.WAGE_ATL, state.latest), b = asOf(S.WAGE_ATL, addMonths(a.t, -12)); tile('Wage tracker', fmtNum(a.v, 1) + '%', b ? `a year ago ${fmtNum(b.v, 1)}%` : '', monthLab(a.t)); }
}
function usLeadTiles() {   // appended to the US tiles; TILE_SETS picks five per sub-tab
  const box = $('#usKpis'); if (!box) return;
  const sub = (SUBTABS.us[state.sub.us || 0] || [])[0]; if (!['Cycle sequence', 'Labour leads', 'Inflation pipeline', 'Inflation'].includes(sub)) return;   // the inflation tiles show on both (split again 11 Dec 2026)
  if (!LEADS) { loadLeads().then(() => state.tab === 'us' && renderTab()); if (sub !== 'Labour leads') return; }
  const tile = (l, v, d, f) => box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: l }), el('div', { class: 'k-value', text: v }), el('div', { class: 'k-delta', text: d }), el('div', { class: 'k-asof', text: f })));
  if (sub === 'Cycle sequence') csTiles(box, tile); else if (sub === 'Labour leads') labTiles(box, tile); else infTiles(box, tile);
}

// ------------------------------------------------------------------ shared: a dual-axis card drawn at the measured lead
function ldLeadPair(c, a, b, shift, intro, fm = {}, outro = '') {   // a, b = [id, mode, name]; shift (true or 'best'): move a forward by
  // its measured lead, or, when the link fails the test, by its best-fitting shift (the note then says so: context only). The lead
  // button's label (ldLeadLabel: "Lead +Nm" or "Best fit +Nm") names the same shift, so pressing it always moves the line
  // (before 1 Dec 2026 a plain `true` drew nothing when the test failed, while the button still said "Best fit +Nm").
  if (!has(a[0], b[0])) { setEmpty(c, 'Waiting for data.'); return null; }
  const st = ldBestLead(a[0], a[1], b[0], b[1]), k = shift && st && st.k ? st.k : 0;
  leadPair(c, a, b, k, { fmtA: fm.fmtA || llFmtF(a[1]), fmtB: fm.fmtB || llFmtF(b[1]), axisA: fm.axisA || llAxF(a[1]), axisB: fm.axisB || llAxF(b[1]), zeroA: llBase(a[1]) !== 'level', zeroB: llBase(b[1]) !== 'level' });
  const short = s => s.replace(/,.*$/, '');   // fm.names = [a, b]: names for the note when the legend's names shorten badly (Design plan 15)
  const res = !st || st.missing ? '' : st.short ? 'History too short to test a lead.' : st.thin
    ? `On only ${Math.round(st.n / 12)} years of history it passes at ${st.k} months (${corrF(st.rk)} against ${corrF(st.r0)} in the same month), too little to count as a lead.`
    : leadNote({ ...st, a: a[0] }, fm.names ? fm.names[0] : short(a[2]), fm.names ? fm.names[1] : short(b[2]));
  const weak = k && !st.ok ? `Drawn at its best-fitting shift (${k} months, correlation ${corrF(st.rk)}), which does not pass the dashboard’s lead test: context only, not a counted lead.` : '';
  setNote(c, [intro, res, weak || (k ? `The first series is drawn ${k} months later than measured, so its turns line up; the part past today hints at the months ahead.` : ''), outro].filter(Boolean).join(' '));
  setSource(c, srcOf([a[0], b[0]]));
  return st;
}
const LEAD_SEG = key => { state[key] = '1'; return { key, options: [['0', 'As measured'], ['1', 'At its lead']] }; };
// relabel a card's lead button with the months found ("Lead +7m", or "Best fit +14m" when the link fails the test)
function ldLeadLabel(c, st) {
  const b = c.seg2El && c.seg2El.querySelectorAll('button')[1]; if (!b) return;
  b.textContent = st && st.k ? (st.ok ? `Lead +${st.k}m` : `Best fit +${st.k}m`) : 'Lead';
  b.title = st && st.k ? (st.ok ? 'Draw the first series at its measured lead' : 'Draw it at its best-fitting shift: this link does not pass the dashboard’s lead test') : 'No lead found';
}

// ------------------------------------------------------------------ Design plan 7: US → Labour leads, factory overtime and quits smoothed
// Both are published to one decimal, so single months are mostly rounding. Each card draws and tests a trailing 3-month
// average by default ("ma3:" in llSeries), with "As published" one click away; the lead on the button and in the note is the
// one measured on what is drawn (ldLeadPair, ldLeadLabel). Figures in the notes are worked out live, never typed.
state.labHrsSm = 'ma3'; state.labQuitSm = 'ma3'; state.labHrsLead = '1'; state.labQuitLead = '1';
const LAB_SM = key => ({ key, options: [['ma3', '3M average'], ['raw', 'As published']] });
const LAB_SM_NOTE = 'Smoothed with a 3-month average: the figure is published to one decimal, so single months jump. The average is about a month old, so the lead is a month shorter than on the monthly figures.';
function renderLabHours(c) {
  const sm = state.labHrsSm !== 'raw', a = ['AWOTMAN', sm ? 'ma3:chg6' : 'chg6', sm ? 'Overtime hours (3M avg), 6M change' : 'Factory overtime hours, 6-month change'], b = ['PAYEMS', 'yoy', 'Payrolls, % YoY'];
  let tail = '';
  const st0 = has(a[0], b[0]) ? ldBestLead(a[0], a[1], b[0], b[1]) : null;
  if (st0 && st0.k) {   // decision 4: the link is mostly older history; say so with the figures at the lead shown
    const A = llSeries(a[0], a[1]), B = llSeries(b[0], b[1]), y2k = Date.UTC(2000, 0, 1), pre = llCorrAt(A, B, st0.k, -Infinity, y2k), post = llCorrAt(A, B, st0.k, y2k);
    if (pre != null && post != null) tail = `The link has weakened: at ${st0.k} months the correlation was ${corrF(pre)} before 2000 and ${corrF(post)} since.`;
  }
  const st = ldLeadPair(c, a, b, state.labHrsLead === '1', 'Firms cut overtime before they cut people, and add it back before they hire.', {}, [tail, sm ? LAB_SM_NOTE : ''].filter(Boolean).join(' '));
  ldLeadLabel(c, st);
}
function renderLabQuits(c) {
  const sm = state.labQuitSm !== 'raw', a = ['QUITS', sm ? 'ma3:level' : 'level', sm ? 'Quits rate (3M avg)' : 'Quits rate, %'], b = ['WAGE_ATL', 'level', 'Wage growth (Atlanta Fed tracker), %'];
  let span = '';
  const st0 = has(a[0], b[0]) ? ldBestLead(a[0], a[1], b[0], b[1]) : null;
  if (st0 && st0.ok) {   // how sharp the lead is: every lead within 0.03 of the best fits almost as well
    const A = llSeries(a[0], a[1]), B = llSeries(b[0], b[1]), rs = [];
    for (let k = 2; k <= 18; k++) { const r = llCorrAt(A, B, k); if (r != null) rs.push([k, r]); }
    const near = rs.filter(([, r]) => r >= st0.rk - 0.03), lo = Math.min(...near.map(x => x[0])), hi = Math.max(...near.map(x => x[0]));
    if (near.length > 1) span = `Any lead from ${lo} to ${hi} months fits almost as well (${corrF(Math.min(...near.map(x => x[1])))} to ${corrF(Math.max(...near.map(x => x[1])))}), so read it as about ${lo} to ${hi} months rather than exactly ${st0.k}.`;
  }
  const st = ldLeadPair(c, a, b, state.labQuitLead === '1', 'Workers quit when they are confident of a better-paid job, so a falling quits rate means less pressure on pay about a year later.', {},
    [span, sm ? LAB_SM_NOTE + ' The wage tracker is itself a 3-month average, so the smoothed line compares like with like.' : ''].filter(Boolean).join(' '));
  ldLeadLabel(c, st);
}

// ------------------------------------------------------------------ WP56. Global breadth and money (Regime & Leading → Global breadth & money)
const GL_DIFF_T = [['BCI_G7', 'level', 'G7 business confidence'], ['EEM', 'yoy', 'Emerging-market equities, % YoY'], ['ACWI', 'yoy', 'World equities (MSCI World), % YoY'], ['COPPER', 'yoy', 'Copper, % YoY']];
state.glDiffT = 'BCI_G7'; state.glDiffLead = '1'; state.glMoneyLead = '0';   // breadth opens at its measured lead; money (fails the test) as measured
function renderGlDiff(c) {
  if (ldWait(c)) return; if (!has('LD_CLI_DIFF')) return setEmpty(c, 'Waiting for data.');
  const tg = GL_DIFF_T.find(x => x[0] === state.glDiffT) || GL_DIFF_T[0], a = asOf(S.LD_CLI_DIFF, state.latest), n = (LEADS._meta.cli_econ || []).length || 17;
  // the same breadth without share prices (dashed): the OECD indices contain share prices, so against equities the plain line is partly circular
  const hx = has('LD_CLI_DIFF_XSP'), ax = hx ? asOf(S.LD_CLI_DIFF_XSP, state.latest) : null, sx = hx ? ldBestLead('LD_CLI_DIFF_XSP', 'level', tg[0], tg[1]) : null;
  const xTxt = !hx ? '' : `Without share prices (dashed line: each index rebuilt from the OECD’s other components) ${fmtNum(ax.v, 0)}% are rising (${monthLab(ax.t)})`
    + (sx && sx.ok ? `, and that version leads ${tg[2].replace(/,.*$/, '')} by ${sx.k} months (${corrF(sx.rk)} against ${corrF(sx.r0)} in the same month). ` : `; against ${tg[2].replace(/,.*$/, '')} it is context only (${ldWhy(sx)}). `);
  const st = ldLeadPair(c, ['LD_CLI_DIFF', 'level', `Leading indices rising, % of ${n} economies`], tg, state.glDiffLead === '1',
    `${fmtNum(a.v, 0)}% of ${n} economies’ OECD leading indices are higher than six months earlier (${monthLab(a.t)})${hx ? `; without share prices, ${fmtNum(ax.v, 0)}% (${monthLab(ax.t)})` : ''}.`, { fmtA: v => fmtNum(v, 0) + '%', axisA: v => fmtNum(v, 0) + '%' },
    xTxt + 'Breadth matters more than any one country: when most leading indices turn up together, global manufacturing, emerging markets and commodities have tended to follow. A reading below 30% that starts rising has marked the early stage of past recoveries. The OECD indices are revised and partly built from share prices, so the real-time lead is shorter than the history suggests.');
  if (hx && c.inst && c.pairMode !== 'stack') {   // draw the ex-share-price breadth on the same axis, moved by the same lead
    const k = state.glDiffLead === '1' && st && st.ok ? st.k : 0, X = monthlyOf('LD_CLI_DIFF_XSP', 'level'), xmax = k ? addMonths(state.to, k) : state.to;
    const data = pts(k ? { t: X.t.map(t => addMonths(t, k)), v: X.v, _src: X } : X, state.from, xmax), o = c.inst.getOption();
    o.series.push({ name: 'Same, without share prices' + (k ? `, moved forward ${k} months` : ''), type: 'line', yAxisIndex: 0, data, showSymbol: false,
      lineStyle: { type: 'dashed', width: 1.8, color: tok('--s1') }, itemStyle: { color: tok('--s1') } });
    c.inst.setOption({ series: o.series, legend: { data: o.series.map(x => x.name) } });
  }
  setSource(c, 'OECD composite leading indices and their components (' + (LEADS._meta.cli_econ || []).join(', ') + '); ' + srcOf([tg[0]]) + '; calculated');
  ldLeadLabel(c, st);
}
state.glMoney = 'LD_RNM6';
function renderGlMoney(c) {
  if (ldWait(c)) return; const id = state.glMoney; if (!has(id)) return setEmpty(c, 'Waiting for data.');
  const a = asOf(S[id], state.latest), lab = id === 'LD_RNM6' ? 'narrow' : 'broad';
  const st = ldLeadPair(c, [id, 'level', `Global real ${lab} money, 6M annualised, %`], ['BCI_G7', 'level', 'G7 business confidence'], state.glMoneyLead === '1' ? 'best' : false,
    `Real ${lab} money in nine large economies is growing ${pctF1(a.v)} a year (six-month pace after inflation, ${monthLab(a.t)}).`, { fmtA: pctF1, axisA: v => fmtNum(v, 0) + '%' },
    'Simon Ward (Janus Henderson) reads real narrow money as a 6-to-9-month lead for global industry; the dashboard’s own test (above) gives the lead it finds on this longer sample. '
    + 'US M1’s May 2020 redefinition (savings deposits moved in, tripling it) is spliced out, so 2020 shows the real surge rather than the reclassification. '
    + 'It excludes China, which publishes no money series to the OECD; the weights are GDP shares (US, euro area, Japan, India, UK, Canada, Brazil, Korea, Australia).');
  setSource(c, 'OECD key indicators (narrow and broad money, CPI), FRED (euro-area HICP), Japan CPI via e-Stat; calculated');
  ldLeadLabel(c, st);
}
// ------------------------------------------------------------------ Design plan 9: global cycle composite (Regime & Leading → Global business cycle)
// A reconstruction on public data of the idea behind a bank's global cycle indicator: six of its seven parts (pipeline/leads.py,
// global_cycle; the seventh, analysts' earnings revisions, is licensed). The turn rule, the parts and the turns come from
// leads.json _meta.gc, and every figure in the note is worked out here: nothing is typed. Never the bank's series or its name.
state.gcView = 'line';
const gcMeta = () => (LEADS && LEADS._meta && LEADS._meta.gc) || null;
const gcMonth = s => Date.parse(s + '-01T00:00:00Z');
function gcTurns() { const g = gcMeta(); return g && g.turns ? g.turns.map(([kind, t, v, called]) => ({ kind, t: gcMonth(t), v, called: gcMonth(called) })) : []; }
const gcMed = r => { const x = [...r].sort((p, q) => p - q), n = x.length; return n ? (n % 2 ? x[(n - 1) / 2] : (x[n / 2 - 1] + x[n / 2]) / 2) : null; };
function gcRecord(T, h = 12) {   // the S&P 500 h months after each called turn, and after every month since the composite starts
  const spx = S.LH_SPX, end = spx.t[spx.t.length - 1], out = {};
  for (const kind of ['trough', 'peak']) {
    const r = [];
    for (const x of T) { if (x.kind !== kind || addMonths(x.called, h) > end) continue; const a = asOf(spx, x.called), b = asOf(spx, addMonths(x.called, h)); if (a && b) r.push((b.v / a.v - 1) * 100); }
    out[kind] = { n: r.length, med: gcMed(r), up: r.filter(v => v > 0).length };
  }
  const all = [], t0 = S.LD_GC.t[0];
  for (let i = 0; i < spx.t.length; i++) { const t = spx.t[i]; if (t < t0) continue; if (addMonths(t, h) > end) break; const b = asOf(spx, addMonths(t, h)); if (b) all.push((b.v / spx.v[i] - 1) * 100); }
  out.all = { med: gcMed(all), up: all.length ? 100 * all.filter(v => v > 0).length / all.length : null };
  return out;
}
function renderGlCycle(c) {
  if (ldWait(c)) return; if (!has('LD_GC', 'LH_SPX') || !gcMeta()) return setEmpty(c, 'Waiting for data.');
  if (state.gcView === 'styles') return renderGcStyles(c);
  const g = gcMeta(), T = gcTurns(), s = S.LD_GC, a = asOf(s, state.latest), b3 = asOf(s, addMonths(a.t, -3)), last = T[T.length - 1], sd = v => sign(v) + fmtNum(Math.abs(v), 2);
  if (state.gcView === 'parts') {
    const body = htmlBody(c), tb = el('tbody'), csv = [['Part', 'What it measures', 'Now (sd)', '3 months earlier (sd)', 'Month']];
    for (const [k, name, what] of g.parts) {
      const p = S['LD_GC_' + k]; if (!p) continue;
      const n = asOf(p, state.latest), w = asOf(p, addMonths(n.t, -3));
      tb.append(el('tr', { class: 'row' }, el('td', { class: 'l', text: name }), el('td', { class: 'l muted', text: what }), el('td', { class: 'num strong', text: sd(n.v) }),
        el('td', { class: 'num', text: w ? sd(w.v) : '–' }), el('td', { class: 'num ' + (w && n.v > w.v ? 'up' : 'dn'), text: w ? (n.v > w.v ? '▲' : '▼') : '' }), el('td', { class: 'num muted', text: monthLab(n.t) })));
      csv.push([name, what, n.v.toFixed(3), w ? w.v.toFixed(3) : '', iso(n.t)]);
    }
    tb.append(el('tr', { class: 'row' }, el('td', { class: 'l muted', text: 'Earnings revisions' }), el('td', { class: 'l muted', text: 'Analysts’ upgrades less downgrades: licensed data, left out' }),
      el('td', { class: 'num muted', text: '–' }), el('td', { class: 'num muted', text: '–' }), el('td', {}), el('td', {})));
    body.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table' }, el('thead', {}, el('tr', {}, ...['Part', 'What it measures', 'Now', '3M ago', '', 'Month'].map((h, i) => el('th', { class: i < 2 ? 'l' : '', text: h })))), tb)));
    c.subEl.textContent = 'Each part in standard deviations from its own average since ' + monthLab(gcMonth(g.start)) + '; up = a stronger world economy.';
    c.csv = csv;
  } else {
    const mk = x => ({ coord: [x.t, x.v], name: `${x.kind === 'trough' ? 'Trough' : 'Peak'} ${monthLab(x.t)}, called ${monthLab(x.called)}`, symbol: 'circle',
      itemStyle: x.kind === 'trough' ? { color: tok('--ink'), borderColor: tok('--ink'), borderWidth: 1.5 } : { color: tok('--surface'), borderColor: tok('--ink'), borderWidth: 1.5 } });
    drawLines(c, [{ name: 'Global cycle composite', data: pts(s, state.from, state.to),
      extra: { areaStyle: { opacity: 0.12 }, markPoint: { symbolSize: 9, label: { show: false }, tooltip: { trigger: 'item', formatter: p => p.name }, data: T.filter(x => x.t >= state.from && x.t <= state.to).map(mk) } } }],
      { fmt: sd, axisFmt: v => fmtNum(v, 1), zero: true, endLabels: false, noLegend: true });
    c.subEl.textContent = 'Standard deviations from its average since ' + new Date(gcMonth(g.start)).getUTCFullYear() + '. ● trough · ○ peak (hover for the month each was called).';
  }
  const R = gcRecord(T), lag = T.length ? T.reduce((n, x) => n + Math.round((x.called - x.t) / (30.44 * DAY)), 0) / T.length : null;
  const pc = v => (v >= 0 ? '+' : '−') + fmtNum(Math.abs(v), 1) + '%', y0 = new Date(s.t[0]).getUTCFullYear(), st = ldBestLead('LD_GC', 'level', 'SPX', 'yoy');
  const names = g.parts.map(x => x[1].toLowerCase());
  setNote(c, `The global cycle composite is ${sd(a.v)} (${monthLab(a.t)}), ${b3 && a.v > b3.v ? 'higher' : 'lower'} than three months earlier${last ? `; the last turn called was a ${last.kind} (${monthLab(last.t)}, called ${monthLab(last.called)})` : ''}. `
    + (R.trough.n ? `After the ${R.trough.n} troughs called since ${y0} the S&P 500 moved a median ${pc(R.trough.med)} in the next 12 months (up ${R.trough.up} times of ${R.trough.n}); after the ${R.peak.n} peaks, ${pc(R.peak.med)} (up ${R.peak.up} of ${R.peak.n}); in all months, ${pc(R.all.med)} (up ${fmtNum(R.all.up, 0)}%). Few cases: context, not a signal. ` : '')
    + `Six parts, each counted in standard deviations from its own average since ${y0} and then averaged: ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}. Confidence, producer prices and credit spreads (upside down) enter as they are; capacity use and unemployment (upside down) as their change on a year. `
    + `A trough is called once the line has risen ${g.rule} from its low, a peak once it has fallen ${g.rule} from its high${lag != null ? `: on average ${fmtNum(lag, 1)} months after the turn itself` : ''}. `
    + `A reconstruction on public data of the idea behind a bank’s global cycle indicator: six of its seven parts; the seventh, analysts’ earnings revisions, is licensed and left out. ${g.ppi_note || ''} The data are revised after the fact, so the record looks better than it would have in real time. `
    + `Against the S&P 500’s change on a year the dashboard’s lead test ${st && st.ok ? `finds a lead of ${st.k} months` : `reads it as context (${ldWhy(st)})`}.`);
  setSource(c, 'OECD (G20 confidence, capacity use, G7 unemployment); FRED (US producer prices, Moody’s Baa); Bank of Japan; calculated');
  for (const id of ['LH_SPX', 'SPX']) { if (c.read) c.read.delete(S_RAW[id]); if (c.used) c.used.delete(id); }   // dated by the composite, not by the market it is compared with
}
// Styles view (owner's request, 1 Dec 2026): how seven equity styles did against the market in months when the composite was
// rising and when it was falling, as known at the start of each month (its latest published month, PUB_LAG behind, against three
// months before). Monthly returns with dividends of the US style funds with the longest records; worked out live over the card's
// range. Measured history, never a preference: the words are "ahead of" and "behind" the market.
const GC_STY = [['Value', 'IWD', 'SPY', 'Russell 1000 Value (IWD) less the S&P 500 (SPY)'], ['Growth', 'IWF', 'SPY', 'Russell 1000 Growth (IWF) less the S&P 500 (SPY)'],
  ['Quality', 'QUAL', 'SPY', 'MSCI USA Quality (QUAL) less the S&P 500 (SPY)'], ['Risk', 'SPHB', 'SPLV', 'S&P 500 High Beta (SPHB) less S&P 500 Low Volatility (SPLV)'],
  ['Momentum', 'MTUM', 'SPY', 'MSCI USA Momentum (MTUM) less the S&P 500 (SPY)'], ['Dividend', 'DVY', 'SPY', 'Dow Jones US Select Dividend (DVY) less the S&P 500 (SPY)'],
  ['Small size', 'IWM', 'SPY', 'Russell 2000 (IWM) less the S&P 500 (SPY)']];
const GC_THIN = 36;   // fewer months than this in either phase: no test
function gcPhase(m) {   // +1 rising, −1 falling, 0 unknown, for the month starting at m, as known then
  const C = S.LD_GC, k = addMonths(m, -(PUB_LAG('LD_GC') + 1)), a = asOf(C, k), b = asOf(C, addMonths(k, -3));
  return a && b && a.t === k && b.t === addMonths(k, -3) ? (a.v > b.v ? 1 : -1) : 0;
}
function gcMonthRet(s, m) {   // the fund's return over the month starting at m, from the last close of the month before
  const e = asOf(s, addMonths(m, 1) - 1), p = asOf(s, m - 1);
  return e && p && e.t >= m && p.t >= addMonths(m, -1) ? e.v / p.v - 1 : null;
}
function gcStyles(from, to) {
  const d0 = new Date(Math.max(from, S.LD_GC.t[0])), last = new Date(state.latest), end = Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), 1);   // whole months only
  const months = [];
  for (let m = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + (d0.getUTCDate() > 1 ? 1 : 0), 1); m < end && addMonths(m, 1) - 1 <= to; m = addMonths(m, 1)) months.push([m, gcPhase(m)]);
  const stat = x => { const n = x.length, mu = n ? x.reduce((a, b) => a + b, 0) / n : null, v = n > 1 ? x.reduce((a, b) => a + (b - mu) ** 2, 0) / (n - 1) : null; return { n, mu, v, ahead: n ? x.filter(r => r > 0).length / n : null }; };
  return GC_STY.filter(([, a, b]) => has(a, b)).map(([name, a, b, what]) => {
    const up = [], dn = []; let first = null;
    for (const [m, ph] of months) { if (!ph) continue; const ra = gcMonthRet(S[a], m), rb = gcMonthRet(S[b], m); if (ra == null || rb == null) continue; (ph > 0 ? up : dn).push(ra - rb); if (first == null) first = m; }
    const U = stat(up), D = stat(dn), thin = U.n < GC_THIN || D.n < GC_THIN, t = !thin && U.v != null && D.v != null ? (U.mu - D.mu) / Math.sqrt(U.v / U.n + D.v / D.n) : null;
    return { name, a, b, what, first, U, D, gap: U.mu != null && D.mu != null ? (U.mu - D.mu) * 1200 : null, t, thin, clear: t != null && Math.abs(t) >= 2 };
  });
}
function renderGcStyles(c) {
  const s = S.LD_GC, a = asOf(s, state.latest), b3 = asOf(s, addMonths(a.t, -3)), now = b3 ? (a.v > b3.v ? 1 : -1) : 0, R = gcStyles(state.from, state.to);
  if (!R.length) return setEmpty(c, 'The style funds arrive with the next data refresh.');
  const pa = v => v == null ? '–' : sign(v) + fmtNum(Math.abs(v * 1200), 1) + '%', sh = x => x.ahead == null ? '–' : fmtNum(x.ahead * 100, 0) + '%', yr = v => sign(v) + fmtNum(Math.abs(v), 1);
  const heads = ['Style', 'Measured as', 'From', `Rising${now > 0 ? ' (now)' : ''}`, 'Months ahead', `Falling${now < 0 ? ' (now)' : ''}`, 'Months ahead', 'Rising − falling', 'Clear?'];
  const body = htmlBody(c), tb = el('tbody'), csv = [['Style', 'Measured as', 'From', 'Rising: % a year vs market', 'Rising: share of months ahead', 'Rising: months', 'Falling: % a year vs market', 'Falling: share of months ahead', 'Falling: months', 'Rising minus falling (points a year)', 't', 'Clear']];
  for (const r of R) {
    const clr = r.thin ? 'thin' : r.clear ? 'clear' : 'not clear';
    tb.append(el('tr', { class: 'row' }, el('td', { class: 'l strong', text: r.name }), el('td', { class: 'l muted', text: `${r.a} − ${r.b}`, title: r.what }), el('td', { class: 'num muted', text: r.first ? monthLab(r.first) : '–' }),
      el('td', { class: 'num' + (now > 0 ? ' strong' : ''), text: r.U.n >= 6 ? pa(r.U.mu) : '–', title: `${r.U.n} months` }), el('td', { class: 'num muted', text: r.U.n >= 6 ? sh(r.U) : '–' }),
      el('td', { class: 'num' + (now < 0 ? ' strong' : ''), text: r.D.n >= 6 ? pa(r.D.mu) : '–', title: `${r.D.n} months` }), el('td', { class: 'num muted', text: r.D.n >= 6 ? sh(r.D) : '–' }),
      el('td', { class: 'num ' + (r.gap == null ? '' : r.gap > 0 ? 'up' : 'dn'), text: r.gap == null ? '–' : yr(r.gap) + ' pts' }),
      el('td', { class: 'l' + (r.clear ? ' strong' : ' muted'), text: clr, title: r.t == null ? `Fewer than ${GC_THIN} months in a phase` : `t = ${fmtNum(r.t, 1)} (clear at 2 or more either way)` })));
    csv.push([r.name, r.what, r.first ? iso(r.first) : '', r.U.mu == null ? '' : (r.U.mu * 1200).toFixed(2), r.U.ahead == null ? '' : (r.U.ahead * 100).toFixed(0), r.U.n,
      r.D.mu == null ? '' : (r.D.mu * 1200).toFixed(2), r.D.ahead == null ? '' : (r.D.ahead * 100).toFixed(0), r.D.n, r.gap == null ? '' : r.gap.toFixed(2), r.t == null ? '' : r.t.toFixed(2), clr]);
  }
  body.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table' }, el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { class: i < 2 || i === 8 ? 'l' : '', text: h })))), tb)));
  c.subEl.textContent = 'Each style’s return less the market’s, % a year, in months when the composite was rising or falling as known at the time.';
  c.csv = csv;
  const clear = R.filter(r => r.clear), side = now > 0 ? 'rising' : 'falling', key = now > 0 ? 'U' : 'D';
  const fmtC = r => `${r.name.toLowerCase()} (${r.a} − ${r.b}) was ${r[key].mu >= 0 ? 'ahead by' : 'behind by'} ${fmtNum(Math.abs(r[key].mu * 1200), 1)}% a year in ${side} months, ${pa(r[now > 0 ? 'D' : 'U'].mu)} in ${now > 0 ? 'falling' : 'rising'} ones`;
  const big = R.filter(r => r.gap != null).sort((x, y) => Math.abs(y.gap) - Math.abs(x.gap))[0];
  const lead = (now ? `As known now the composite is ${side} (${monthLab(a.t)} against ${monthLab(b3.t)}); over` : 'Over') + ' the range shown, '
    + (clear.length ? `${clear.length === 1 ? 'one style differed' : `${clear.length} styles differed`} clearly between the two phases: ${clear.map(fmtC).join('; ')}. ${R.length - clear.length ? `For the other ${R.length - clear.length}, rising and falling months were within what chance gives.` : ''}`
      : `no style differed clearly between rising and falling months${big ? ` (the largest gap, ${big.name.toLowerCase()} (${big.a} − ${big.b}) at ${yr(big.gap)} points a year, ${big.thin ? 'rests on too few months' : 'is within what chance gives'})` : ''}.`);
  setNote(c, lead + ` Each month is put with the composite’s direction as it was known at the start of that month: its latest published month (about ${PUB_LAG('LD_GC')} months behind) against three months before. `
    + 'Returns are monthly, with dividends (Yahoo adjusted closes), of the US style funds with the longest records, less the S&P 500 fund (SPY); Risk is high-beta shares less low-volatility shares. '
    + `The average monthly gap is shown a year (× 12); “Months ahead” is the share of months the style did better. “Clear” means the gap between rising and falling months is at least twice its standard error (Welch); with ${R.length} styles, one clear result can be luck; fewer than ${GC_THIN} months in a phase is “thin”. `
    + 'The question follows a bank’s table of styles against its own cycle indicator; this table answers it on public data and can reach other answers. US funds are used because global style funds start in 2014 or later. History, not a forecast, before costs and tax.');
  setSource(c, 'Yahoo Finance (IWD, IWF, QUAL, SPHB, SPLV, MTUM, DVY, IWM, SPY); global cycle composite (OECD, FRED, Bank of Japan); calculated');
}
function gcTile(box, tile) {
  if (!has('LD_GC') || !gcMeta()) return;
  const s = S.LD_GC, a = asOf(s, state.latest), b = asOf(s, addMonths(a.t, -3)), T = gcTurns(), last = T[T.length - 1];
  tile('Global cycle', sign(a.v) + fmtNum(Math.abs(a.v), 2) + ' sd', [b ? (a.v > b.v ? 'rising' : 'falling') : '', last ? `${last.kind} called ${monthLab(last.called)}` : ''].filter(Boolean).join(' · '), monthLab(a.t) + ' · 0 = average since 1990');
}
function renderGlEl(c) {   // Design plan 5, Step 4: a reconstruction of "G10 excess liquidity" (pipeline/leads.py, excess_liquidity)
  if (ldWait(c)) return; if (!has('LD_EL_G10')) return setEmpty(c, 'Waiting for data.');
  const a = asOf(S.LD_EL_G10, state.latest), m = has('LD_EL_MONEY') ? asOf(S.LD_EL_MONEY, a.t) : null, p = has('LD_EL_IP') ? asOf(S.LD_EL_IP, a.t) : null;
  const pk = S.LD_EL_G10.t.reduce((best, t, i) => t >= addMonths(a.t, -12) && S.LD_EL_G10.v[i] > best.v ? { t, v: S.LD_EL_G10.v[i] } : best, { t: 0, v: -Infinity });
  const pf = v => `${v < 0 ? '−' : '+'}${fmtNum(Math.abs(v), 1)}`;
  const st = ldLeadPair(c, ['LD_EL_G10', 'level', 'G10 excess liquidity (reconstruction), points'], ['SPX', 'yoy', 'S&P 500, % on a year'], state.elLead === '1' ? 'best' : false,
    `Excess liquidity was ${pf(a.v)} points in ${monthLab(a.t)}` + (m && p && m.t === a.t ? ` (real money in dollars ${pctF1(m.v)} on a year, industrial production ${pctF1(p.v)})` : '')
    + (pk.t && pk.t < a.t && pk.v - a.v > 1 ? `, down from ${pf(pk.v)} in ${monthLab(pk.t)}.` : '.'),
    { fmtA: v => pf(v) + ' pts', axisA: v => fmtNum(v, 0), fmtB: pctF1, axisB: v => fmtNum(v, 0) + '%' },
    'Excess liquidity = growth in real narrow money minus growth in output: money the economy does not need for production is taken to flow into assets. This is a reconstruction on public data of a measure shown in a Bloomberg chart, not that series: GDP-weighted narrow money for the US, euro area, Japan, UK and Canada (the G10 members the OECD still carries, 97% of G10 GDP), converted to dollars at monthly average rates and deflated by US consumer prices, minus their industrial production growth. The chart claims stocks follow it by three to six months; the dashboard’s own test (above) gives what the public data show. OECD money data run about two months behind.');
  setSource(c, 'OECD key indicators (narrow money, industrial production); FRED and Yahoo exchange rates; US CPI (FRED); S&P 500 (Yahoo); calculated');
  const b = c.root.querySelectorAll('.card-tools .seg button')[1];   // the lead button carries the months found, as ldLeadLabel does for a second toggle
  if (b) { b.textContent = st && st.k ? (st.ok ? `Lead +${st.k}m` : `Best fit +${st.k}m`) : 'Lead'; b.title = st && st.k && !st.ok ? 'Drawn at its best-fitting shift: this link does not pass the dashboard’s lead test' : 'Draw it at its measured lead'; }
}
function renderGlTable(c) {
  const b = htmlBody(c), ids = Object.keys(S).filter(k => /^CLI_/.test(k) && has(k)), heads = ['Economy', 'Level', '1M', '6M change', 'Phase'], tb = el('tbody'), csv = [heads];
  const name = id => (S[id].label || id).replace(/ leading indicator$/, ''), rows = ids.map(id => { const s = S[id], n = s.v.length - 1; return { id, v: s.v[n], d1: s.v[n] - s.v[n - 1], d6: s.v[n] - s.v[n - 6], t: s.t[n] }; })
    .sort((x, y) => y.d6 - x.d6);
  const phase = r => r.v >= 100 ? (r.d1 >= 0 ? 'Expansion' : 'Downturn') : (r.d1 >= 0 ? 'Recovery' : 'Slowdown');
  for (const r of rows) {
    const ph = phase(r);
    tb.append(el('tr', { class: 'row' + (['CLI_G7', 'CLI_G20'].includes(r.id) ? ' sel' : ''), title: `OECD leading indicator, data to ${monthLab(r.t)}` }, el('td', { class: 'l', text: name(r.id) }), el('td', { class: 'num', text: fmtNum(r.v, 2) }),
      el('td', { class: 'num', text: ldArrow(r.d1) }), el('td', { class: 'num ' + (r.d6 > 0 ? 'up' : 'dn'), text: (r.d6 > 0 ? '+' : '−') + fmtNum(Math.abs(r.d6), 2) }),
      el('td', { class: 'num ' + (ph === 'Expansion' || ph === 'Recovery' ? 'up' : 'dn'), text: ph })));
    csv.push([name(r.id), r.v, r.d1, r.d6, ph]);
  }
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf watch' }, el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i ? '' : 'l' })))), tb)));
  capRows(tb, 'gl_table', 14); c.csv = csv;
  setNote(c, 'Each economy’s OECD leading indicator, strongest six-month change first. Phase uses the OECD’s own words: above 100 and rising = expansion, above 100 and falling = downturn, below 100 and falling = slowdown, below 100 and rising = recovery. 100 = the economy’s long-run trend.');
  setSource(c, 'OECD composite leading indicators (amplitude adjusted)');
}
function glTiles(box, tile) {
  if (has('LD_CLI_DIFF')) { const a = asOf(S.LD_CLI_DIFF, state.latest), b = asOf(S.LD_CLI_DIFF, addMonths(a.t, -3)); tile('Leading indices rising', fmtNum(a.v, 0) + '%', b ? `3M ago ${fmtNum(b.v, 0)}%` : '', monthLab(a.t)); }
  if (has('LD_RNM6')) { const a = asOf(S.LD_RNM6, state.latest), b = asOf(S.LD_RNM6, addMonths(a.t, -3)); tile('Global real money', pctF1(a.v), b ? `3M ago ${pctF1(b.v)} · ex-China` : 'ex-China', monthLab(a.t)); }
  if (has('CLI_G7')) { const s = S.CLI_G7, n = s.v.length - 1; tile('G7 leading index', fmtNum(s.v[n], 2), `6M ${sign(s.v[n] - s.v[n - 6])}${fmtNum(Math.abs(s.v[n] - s.v[n - 6]), 2)}`, monthLab(s.t[n])); }
}

// ------------------------------------------------------------------ WP56. Asian trade pulse (Asia ex-Japan → Trade pulse) and China credit (China → Economy)
const AX_PULSE = [['KR_EXP_YOY', 'Korea exports'], ['TW_EXP_YOY', 'Taiwan exports'], ['SG_NODX_YOY', 'Singapore non-oil exports'], ['JP_EXP_YOY', 'Japan exports'], ['CN_EXP_YOY', 'China exports'],
  ['TW_ORDERS_YOY', 'Taiwan export orders'], ['KR_CHIP_EXP', 'Korea chip exports']];
const AX_PULSE_T = [['AAXJ', 'yoy', 'Asia ex-Japan equities, % YoY'], ['MY_EXPORTS_YOY', 'level', 'Malaysia exports, % YoY'], ['KLCI', 'yoy', 'FBM KLCI, % YoY'], ['EEM', 'yoy', 'Emerging-market equities, % YoY']];
state.axPulseT = 'AAXJ';
function renderAxPulse(c) {
  if (ldWait(c)) return; if (!has('LD_ASIA_PULSE')) return setEmpty(c, 'Waiting for data.');
  const tg = AX_PULSE_T.find(x => x[0] === state.axPulseT) || AX_PULSE_T[0], a = asOf(S.LD_ASIA_PULSE, state.latest);
  ldLeadPair(c, ['LD_ASIA_PULSE', 'level', 'Asian trade pulse (standard deviations)'], tg, false,
    `The pulse is ${zf(a.v)}: Asia’s early-reporting exporters are growing ${a.v > 1 ? 'far faster' : a.v > 0 ? 'faster' : a.v > -1 ? 'slower' : 'far slower'} than usual (${monthLab(a.t)}).`, { fmtA: zf, axisA: v => fmtNum(v, 1) },
    'The pulse averages seven early trade readings (Korea, Taiwan, Singapore, Japan and China exports, Taiwan export orders, Korean chip exports), each as 3-month growth in standard deviations from its own past. Equity markets usually move first, so read the pulse as a check on what markets already price; a gap between the two is the signal worth investigating.');
  setSource(c, 'Korea Customs and MOTIE, Taiwan MOF and MOEA, Enterprise Singapore, Japan MOF, China customs (via OECD and the dashboard’s Asia feeds); ' + srcOf([tg[0]]) + '; calculated');
}
function renderAxPulseTable(c) {
  const b = htmlBody(c), heads = ['Exporter', 'Growth (3M avg)', '3M', 'vs its normal', 'Data'], tb = el('tbody'), csv = [heads];
  for (const [id, name] of AX_PULSE) {
    if (!has(id)) continue;
    const y = id === 'KR_CHIP_EXP' ? yoy3(monthlyOf(id, 'level')) : avg3(monthlyOf(id, 'level')), n = y.v.length - 1; if (n < 24) continue;
    const w = y.v.filter((_, i) => y.t[i] >= Date.UTC(2005, 0, 1)), mu = w.reduce((a, x) => a + x, 0) / w.length, sd = Math.sqrt(w.reduce((a, x) => a + (x - mu) ** 2, 0) / w.length), z = (y.v[n] - mu) / sd, d3 = y.v[n] - y.v[n - 3];
    tb.append(el('tr', { class: 'row' }, el('td', { class: 'l', text: name }), el('td', { class: 'num strong', text: pctF1(y.v[n]) }), el('td', { class: 'num', text: ldArrow(d3) }),
      el('td', { class: 'num ' + (z > 0 ? 'up' : 'dn'), text: zf(z) + ' sd' }), el('td', { class: 'num muted', text: monthLab(y.t[n]) })));
    csv.push([name, y.v[n], d3, z, monthLab(y.t[n])]);
  }
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf watch' }, el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i ? '' : 'l' })))), tb)));
  c.csv = csv;
  setNote(c, 'The pulse’s seven parts: growth on a year (3-month average), its direction over three months, and how far it sits from its own average since 2005 in standard deviations. Korea reports first each month (the first 20 days), so its exports are the earliest read on Asian trade.');
  setSource(c, 'National statistics via OECD and the dashboard’s Asia feeds; calculated');
}
function renderAxKrw(c) {
  if (ldWait(c)) return; ldDerived();
  const a = has('USDKRW') ? asOf(S.USDKRW, state.latest) : null;
  ldLeadPair(c, ['LB_KRW', 'yoy', 'Korean won against the dollar, % YoY'], ['KR_EXP_YOY', 'level', 'Korea exports, % YoY'], state.axKrw === '1',
    a ? `USD/KRW is ${fmtNum(a.v, 0)} (${nice(a.t)}); a stronger won means more dollars flowing in for Korean goods.` : '', { fmtA: pctF1, axisA: v => fmtNum(v, 0) + '%' },
    'The won trades all day on what global buyers expect from Korean factories, so it has turned before the monthly export figures. Its lead is short and weaker in the second half of the history.');
}
function axTiles(box, tile) {
  if (has('LD_ASIA_PULSE')) { const a = asOf(S.LD_ASIA_PULSE, state.latest), b = asOf(S.LD_ASIA_PULSE, addMonths(a.t, -3)); tile('Asian trade pulse', zf(a.v), b ? `3M ago ${zf(b.v)} · sd from normal` : 'sd from normal', monthLab(a.t)); }
}
function renderCnCredit(c) {
  if (ldWait(c)) return; if (!has('CN_CREDIT_GDP', 'LD_CN_IMPULSE')) return setEmpty(c, 'Waiting for data.');
  drawPair(c, { name: 'Private credit, % of GDP (BIS)', data: pts(S.CN_CREDIT_GDP, state.from, state.to) }, { name: 'Credit impulse: change in the yearly flow of new credit, % of GDP', data: pts(S.LD_CN_IMPULSE, state.from, state.to) },
    { fmtA: v => fmtNum(v, 1) + '%', fmtB: v => sign(v) + fmtNum(Math.abs(v), 1) + 'pp', axisA: v => fmtNum(v, 0) + '%', axisB: v => fmtNum(v, 0), zeroB: true });
  const a = asOf(S.LD_CN_IMPULSE, state.latest), q = d => { const x = new Date(d); return `Q${Math.floor(x.getUTCMonth() / 3) + 1} ${x.getUTCFullYear()}`; }, st = ldBestLead('LD_CN_IMPULSE', 'level', 'COPPER', 'yoy');
  setNote(c, `China’s credit impulse was ${sign(a.v)}${fmtNum(Math.abs(a.v), 1)} points of GDP in ${q(a.t)}, the latest the BIS has published: it arrives about a year late. `
    + 'The impulse is the change in the flow of new credit, the part that adds to demand; strategists watch it as a 9-to-12-month lead for metals and Chinese imports. '
    + `On the dashboard’s test against copper it is ${st && st.ok ? 'a lead of ' + st.k + ' months' : 'context: ' + ldWhy(st)}, and the year-long delay makes it a description of the recent past. The monthly version needs the PBoC’s total social financing, which has no free machine-readable feed.`);
  setSource(c, 'BIS credit to the private non-financial sector via FRED (CRDQCNAPABIS, QCNPAM770A); calculated');
}

// ------------------------------------------------------------------ WP57. Market canaries (Regime & Leading → Market signals)
const CAN_ROWS = [   // [series id (built in ldCanaries), name, numerator, denominator or 'x' (product) or 'inv', what it leads, claim]
  ['LB_R_XHB', 'Homebuilders ÷ S&P 500', 'XHB', 'SPX', PAY, 'housing'], ['LB_R_KBE', 'Banks ÷ S&P 500', 'KBE', 'SPX', PAY, 'credit supply'],
  ['LB_R_KRE', 'Regional banks ÷ S&P 500', 'KRE', 'SPX', PAY, 'credit to smaller firms'], ['LB_R_IYT', 'Transports ÷ utilities', 'IYT', 'XLU', ISM, 'goods moving'],
  ['LB_R_SPHB', 'High beta ÷ low volatility', 'SPHB', 'SPLV', ISM, 'risk appetite'], ['LB_R_SOX', 'Semiconductors ÷ S&P 500', 'SOX', 'SPX', ISM, 'ISM, Asian exports'],
  ['LB_R_RTY', 'Small ÷ large caps', 'RTY', 'SPX', ISM, 'domestic growth'], ['LB_R_XLY', 'Discretionary ÷ staples', 'XLY', 'XLP', ISM, 'consumer spending'],
  ['LB_CUGOLD', 'Copper ÷ gold', 'COPPER', 'GOLD', ['GS10', 'chg12', 'the 10Y yield', true], 'bond yields'], ['LB_R_HYG', 'High yield ÷ Treasuries', 'HYG', 'IEF', PAY, 'credit risk appetite'],
  ['LB_AUDJPY', 'AUD/JPY', 'AUDUSD', 'x', ['KR_EXP_YOY', 'level', 'Korea exports', true], 'global risk appetite'], ['LB_KRW', 'Korean won (vs USD)', 'USDKRW', 'inv', ['KR_EXP_YOY', 'level', 'Korea exports', true], 'the trade cycle'],
];
function ldCanaries() {
  ldDerived();
  for (const [id, , a, b] of CAN_ROWS) {
    if (S[id] || !has(a)) continue;
    if (b === 'inv') { S[id] = { ...S[a], id, label: CAN_ROWS.find(r => r[0] === id)[1], kind: 'price', v: S[a].v.map(v => 1 / v) }; continue; }
    const bb = b === 'x' ? 'USDJPY' : b; if (!has(bb)) continue;
    const r = combine(S[a], S[bb], b === 'x' ? (x, y) => x * y : (x, y) => x / y, {}, 5 * DAY);
    S[id] = { ...r, id, label: CAN_ROWS.find(x => x[0] === id)[1], kind: 'price', source: `Yahoo Finance (${a} ${b === 'x' ? '×' : '÷'} ${bb})` };
  }
}
function canStats(id) {   // vs 200-day average, since when, 3-month change (daily ratio)
  const s = S[id]; if (!s || s.v.length < 260) return null;
  const n = s.v.length, cs = [0]; for (let i = 0; i < n; i++) cs.push(cs[i] + s.v[i]);
  const ma = (cs[n] - cs[n - 200]) / 200, vs = (s.v[n - 1] / ma - 1) * 100, above = vs > 0;
  let since = null; for (let j = n - 2; j >= 200; j--) { const m = (cs[j + 1] - cs[j - 199]) / 200; if ((s.v[j] > m) !== above) { since = s.t[j + 1]; break; } }
  const p = asOf(s, addMonths(s.t[n - 1], -3)), m3 = p ? (s.v[n - 1] / p.v - 1) * 100 : null;
  return { vs, above, since, m3, t: s.t[n - 1] };
}
state.canSel = 0;
function renderCanTable(c) {
  ldCanaries();
  const b = htmlBody(c), heads = ['Canary', 'vs 200-day', 'Trend', '3M', 'Leads', 'Measured', 'Signal'], tb = el('tbody'), csv = [heads];
  const rows = CAN_ROWS.map((r, i) => ({ r, i, x: canStats(r[0]), st: ldBestLead(r[0], 'yoy', r[4][0], r[4][1]) })).filter(z => z.x).sort((p, q) => (!!q.st.ok - !!p.st.ok) || p.i - q.i);
  let ctx = false;
  for (const { r, i, x, st } of rows) {
    if (!st.ok && !ctx) { ctx = true; tb.append(el('tr', { class: 'grp' }, el('td', { colspan: heads.length, text: 'Context: no stable lead on the dashboard’s test' }))); }
    const sig = x.above && x.m3 > 0 ? 'supportive' : !x.above && x.m3 < 0 ? 'warning' : 'mixed';
    tb.append(el('tr', { class: 'row' + (st.ok ? '' : ' ld-ctx') + (i === state.canSel ? ' sel' : ''), style: 'cursor:pointer', title: `Rising = ${r[5]} improving. ${st.short || st.missing ? '' : leadNote({ ...st, a: r[0] }, r[1], r[4][2])} Click to chart.`,
      onclick: () => { state.canSel = i; cards.can_table.render(); cards.can_chart.render(); } },
      el('td', { class: 'l', text: r[1] }), el('td', { class: 'num ' + (x.above ? 'up' : 'dn'), text: pctF1(x.vs) }), el('td', { class: 'num', text: `${x.above ? '▲ above' : '▼ below'} ${sinceF(x.since)}` }),
      el('td', { class: 'num ' + (x.m3 > 0 ? 'up' : 'dn'), text: pctF1(x.m3) }), el('td', { class: 'l', text: r[4][2] }), el('td', { class: 'l', text: ldMeasured(st) }),
      el('td', { class: 'num ' + (sig === 'supportive' ? 'up' : sig === 'warning' ? 'dn' : ''), text: sig })));
    csv.push([r[1], x.vs, x.above ? 'above' : 'below', x.m3, r[4][2], ldMeasured(st), sig]);
  }
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table ld-table' }, el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: [0, 4, 5].includes(i) ? 'l' : '' })))), tb)));
  c.csv = csv;
  const up = rows.filter(z => z.x.above).length, t = rows.filter(z => z.st.ok), tu = t.filter(z => z.x.above).length;
  setNote(c, `${up} of ${rows.length} canaries are above their 200-day average, ${tu} of the ${t.length} with a tested lead. `
    + 'Each is a price ratio that tends to turn before the part of the economy it reflects. Signal: supportive = above its 200-day average and up over three months; warning = below and falling. Measured = the lead of its yearly change over what it leads, on the dashboard’s test (grey rows fail it). The ratio charts with their trend lines are on Markets → Trend; click a row here to compare one with what it leads.');
  setSource(c, 'Yahoo Finance; FRED; calculated');
}
state.canLead = '1';
function renderCanChart(c) {
  ldCanaries();
  const r = CAN_ROWS[state.canSel] || CAN_ROWS[0]; c.titleEl.textContent = r[1] + ' vs ' + r[4][2];
  const tgName = { PAYEMS: 'Payrolls, % YoY', ISM_BAL: 'ISM manufacturing (balance)', GS10: '10Y yield, 12M change (pp)', KR_EXP_YOY: 'Korea exports, % YoY' }[r[4][0]] || r[4][2];
  ldLeadPair(c, [r[0], 'yoy', r[1] + ', % YoY'], [r[4][0], r[4][1], tgName], state.canLead === '1', `Rising = ${r[5]} improving.`, { fmtA: pctF1, axisA: v => fmtNum(v, 0) + '%' });
}
function canTile(box, tile) {
  ldCanaries(); const L = CAN_ROWS.map(r => canStats(r[0])).filter(Boolean); if (!L.length) return;
  tile('Canaries above trend', `${L.filter(x => x.above).length} of ${L.length}`, 'above their 200-day average', 'price ratios');
}

// ------------------------------------------------------------------ WP59. Malaysia pulse (Malaysia → Pulse)
const MY_PULSE = [   // [id, name, unit formatter, daily]
  ['MY_FPX_B2C', 'Online payments by consumers (28 days)', v => 'RM' + fmtNum(v, 1) + 'bn', true], ['MY_FPX_B2B', 'Online payments by businesses (28 days)', v => 'RM' + fmtNum(v, 1) + 'bn', true],
  ['MY_CARS', 'New car registrations', v => fmtNum(v / 1000, 1) + 'k'], ['MY_ARR', 'Tourist arrivals', v => fmtNum(v / 1e6, 2) + 'm'], ['MY_ARR_CN', 'Arrivals from China', v => fmtNum(v / 1000, 0) + 'k'],
  ['MY_ARR_SG', 'Arrivals from Singapore', v => fmtNum(v / 1e6, 2) + 'm'], ['MY_ELEC_COM', 'Electricity use, business', v => fmtNum(v / 1000, 1) + ' TWh'],
  ['MY_EXP_EE', 'Machinery & electronics exports', v => 'RM' + fmtNum(v, 1) + 'bn'], ['MY_EXP_VOL', 'Export volume index', v => fmtNum(v, 1)],
];
const MY_PULSE_CORE = ['MY_FPX_B2C', 'MY_FPX_B2B', 'MY_CARS', 'MY_ARR', 'MY_ELEC_COM', 'MY_EXP_EE'];
function myGrowth(id, daily) {   // year-on-year: daily 28-day totals against the same window a year earlier; monthly as 3-month averages
  if (!has(id)) return null;
  if (daily) { const s = S[id], t = [], v = [], ok = (i, p) => p && p.v && s.t[i] - 364 * DAY - p.t < 5 * DAY;
    for (let i = 0; i < s.t.length; i += 7) { const p = asOf(s, s.t[i] - 364 * DAY); if (ok(i, p)) { t.push(s.t[i]); v.push((s.v[i] / p.v - 1) * 100); } }
    const n = s.t.length - 1, p = asOf(s, s.t[n] - 364 * DAY); if (ok(n, p) && t[t.length - 1] !== s.t[n]) { t.push(s.t[n]); v.push((s.v[n] / p.v - 1) * 100); } return { t, v }; }
  return yoy3(monthlyOf(id, 'level'));
}
function myPulseRows() {
  return MY_PULSE.map(([id, name, f, daily]) => { const g = myGrowth(id, daily); if (!g || g.v.length < 4) return null;
    const n = g.v.length - 1, back = asOf(g, addMonths(g.t[n], -3)), d3 = back ? g.v[n] - back.v : null, s = S[id], last = asOf(s, state.latest);
    return { id, name, f, daily, g: g.v[n], d3, t: g.t[n], last, st: ldBestLead(id, 'yoy', 'MY_COINCIDENT', 'yoy') }; }).filter(Boolean);
}
function renderMyPulse(c) {
  if (ldWait(c)) return;
  const b = htmlBody(c), heads = ['Indicator', 'Latest', 'YoY', '3M', 'Data', 'Measured lead (DOSM coincident index)', 'Read'], tb = el('tbody'), csv = [heads];
  for (const r of myPulseRows()) {
    const read = r.d3 == null ? '–' : r.d3 > 0.5 ? 'improving' : r.d3 < -0.5 ? 'slowing' : 'steady';
    tb.append(el('tr', { class: 'row' + (r.st && r.st.ok ? '' : ' ld-ctx'), title: (r.st && !r.st.missing && !r.st.short ? leadNote({ ...r.st, a: r.id }, r.name, 'the coincident index') : 'History too short to test a lead.') + ' YoY: ' + (r.daily ? 'latest 28 days against the same 28 days a year earlier.' : '3-month average against a year earlier.') },
      el('td', { class: 'l', text: r.name }), el('td', { class: 'num strong', text: r.f(r.last.v) }), el('td', { class: 'num ' + (r.g > 0 ? 'up' : 'dn'), text: pctF1(r.g) }),
      el('td', { class: 'num', text: ldArrow(r.d3 == null ? null : Math.abs(r.d3) <= 0.5 ? 0 : r.d3) }), el('td', { class: 'num muted', text: r.daily ? nice(r.last.t) : monthLab(r.last.t) }),
      el('td', { class: 'l', text: ldMeasured(r.st) }), el('td', { class: 'num ' + (read === 'improving' ? 'up' : read === 'slowing' ? 'dn' : ''), text: read })));
    csv.push([r.name, r.last.v, r.g, r.d3, r.daily ? iso(r.last.t) : monthLab(r.last.t), ldMeasured(r.st), read]);
  }
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table ld-table' }, el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: [0, 5].includes(i) ? 'l' : '' })))), tb)));
  c.csv = csv;
  const k = myPulseCount();
  setNote(c, `${k.up} of ${k.n} pulse readings are improving (growth faster than three months earlier). `
    + 'These come out weeks before DOSM’s monthly figures: online payments daily, car registrations, arrivals, electricity use and exports monthly. On the dashboard’s test none leads the economy reliably (most move with it, and payments and arrivals start in 2020), so read them as an early, real-time check on spending, tourism and factory activity rather than a forecast. Grey = context.');
  setSource(c, 'Bank Negara Malaysia, Road Transport Department, Tourism Malaysia, Energy Commission and DOSM via data.gov.my; calculated');
}
function myPulseCount() { const L = myPulseRows().filter(r => MY_PULSE_CORE.includes(r.id) && r.d3 != null); return { up: L.filter(r => r.d3 > 0.5).length, n: L.length }; }
function renderMyPay(c) {
  if (ldWait(c)) return; const L = [['MY_FPX_B2C', 'Consumers'], ['MY_FPX_B2B', 'Businesses']].filter(([id]) => has(id)); if (!L.length) return setEmpty(c, 'Waiting for data.');
  drawLines(c, L.map(([id, n]) => ({ name: `${n}, RM bn over 28 days`, data: pts(S[id], state.from, state.to) })), { fmt: v => 'RM' + fmtNum(v, 1) + 'bn', axisFmt: v => fmtNum(v, 0), endLabels: false });
  const g = myGrowth('MY_FPX_B2C', true), a = g && g.v.length ? g.v[g.v.length - 1] : null;
  setNote(c, `Consumers paid ${a == null ? '–' : fmtNum(Math.abs(a), 1) + '% ' + (a >= 0 ? 'more' : 'less')} online in the latest 28 days than a year earlier. FPX is Malaysia’s bank-to-bank online payment system; the 28-day total smooths out paydays and weekends. Part of the growth is the long shift from cash to online, so compare the pace with its own recent past.`);
  setSource(c, 'Bank Negara Malaysia (PayNet FPX) via data.gov.my');
}
function renderMyCars(c) {
  if (ldWait(c)) return;
  ldLeadPair(c, ['MY_CARS', 'yoy', 'New car registrations, % YoY'], ['MY_RETAIL_YOY', 'level', 'Retail trade, % YoY'], false, 'Cars are the biggest purchase most households make, so registrations show confidence and credit early.', { fmtA: pctF1, axisA: v => fmtNum(v, 0) + '%' },
    'Registrations swing with model launches and tax changes (the 2020 sales-tax holiday), so read the trend over several months. The axis stops at +100%: the rises of spring 2021 and mid-2022, measured against lockdown months when almost nothing was registered, run off the chart.');
  if (!c.inst || c.chartEl.hidden) return;   // the lockdown base: April 2021 is thousands of % above April 2020 (22 Dec 2026)
  c.inst.setOption({ yAxis: [{ min: -100, max: 100 }, {}] }); fixAxisDecimals && fixAxisDecimals(c);
}
function renderMyArrivals(c) {
  if (ldWait(c)) return; const L = [['MY_ARR', 'All arrivals'], ['MY_ARR_SG', 'From Singapore'], ['MY_ARR_CN', 'From China']].filter(([id]) => has(id)); if (!L.length) return setEmpty(c, 'Waiting for data.');
  drawLines(c, L.map(([id, n]) => ({ name: n + ', thousands a month', data: pts({ t: S[id].t, v: S[id].v.map(v => v / 1000) }, state.from, state.to) })), { fmt: v => fmtNum(v, 0) + 'k', axisFmt: v => fmtNum(v, 0), endLabels: false });
  const g = myGrowth('MY_ARR'), gc = myGrowth('MY_ARR_CN'), a = asOf(S.MY_ARR, state.latest);
  setNote(c, `${fmtNum(a.v / 1e6, 2)} million visitors in ${monthLab(a.t)}, ${g ? pctF1(g.v[g.v.length - 1]) : '–'} on a year (3-month average); from China ${gc ? pctF1(gc.v[gc.v.length - 1]) : '–'}. Tourism feeds hotels, retail and the ringgit; Singapore day-trippers are about half of all arrivals. The series starts in 2020, so it holds no full cycle yet.`);
  setSource(c, 'Tourism Malaysia via data.gov.my (arrivals)');
}
function renderMyEe(c) {
  if (ldWait(c)) return;
  ldLeadPair(c, ['MY_EXP_EE', 'yoy', 'Machinery & electronics exports, % YoY'], ['SOX', 'yoy', 'Philadelphia semiconductor index, % YoY'], false,
    'Malaysia assembles and tests a large share of the world’s chips, so its machinery and electronics exports (SITC 7) track the global chip cycle.', { fmtA: pctF1, axisA: v => fmtNum(v, 0) + '%' });
}
function myPulseTile(box, tile) { const k = myPulseCount(); if (k.n) tile('Malaysia pulse', `${k.up} of ${k.n} improving`, 'payments, cars, tourists, power, exports', 'faster growth than 3 months ago'); }

// ------------------------------------------------------------------ WP60. Presidential cycle (Markets → Seasonality)
const CYC_NAMES = ['Post-election year', 'Mid-term year', 'Pre-election year', 'Election year'];
function cycleData() {   // S&P 500 month-end levels (monthly since 1960): one 48-month path per four-year cycle starting the year after an election
  const s = S.LH_SPX || S.SPX; if (!s) return null;
  const me = monthEnds(s), at = (y, m) => me.get(Date.UTC(y, m, 1)), cur = new Date(state.latest).getUTCFullYear(), c0 = cur - ((cur - 1961) % 4 + 4) % 4;
  const paths = [];
  for (let y = 1961; y <= cur; y += 4) {
    const base = at(y - 1, 11); if (!base) continue; const p = [0];
    for (let m = 0; m < 48; m++) { const v = at(y + Math.floor(m / 12), m % 12); if (v == null) break; p.push((v / base - 1) * 100); }
    paths.push({ y, p, full: p.length === 49 });
  }
  return { paths, full: paths.filter(x => x.full && x.y !== c0), current: paths.find(x => x.y === c0), c0, at };
}
function renderSeaCycle(c) {
  const d = cycleData(); if (!d || !d.full.length) return setEmpty(c, 'Waiting for data.');
  const avg = Array.from({ length: 49 }, (_, m) => d.full.reduce((a, x) => a + x.p[m], 0) / d.full.length);
  const o = baseOpt(); o.legend.show = true; o.grid.top = 34;
  o.xAxis = { type: 'category', data: Array.from({ length: 49 }, (_, m) => m === 0 ? 'Start' : `${['Y1', 'Y2', 'Y3', 'Y4'][Math.floor((m - 1) / 12)]} ${MONTHS[(m - 1) % 12]}`),
    axisLabel: { color: tok('--ink-2'), interval: 11, formatter: (v, i) => i === 0 ? 'Start' : CYC_NAMES[Math.floor((i - 1) / 12)].replace(' year', '') }, axisTick: { show: false } };
  o.yAxis = valAxis(v => fmtNum(v, 0) + '%'); o.tooltip = { ...o.tooltip, trigger: 'axis', valueFormatter: v => v == null ? '–' : pctF1(v) };
  o.series = [{ name: `Average of ${d.full.length} cycles since 1961`, type: 'line', data: avg.map(v => +v.toFixed(2)), showSymbol: false, lineStyle: { type: 'dashed', width: 2, color: tok('--muted') }, itemStyle: { color: tok('--muted') } }];
  if (d.current) o.series.push({ name: `This cycle (from Jan ${d.c0})`, type: 'line', data: d.current.p.map(v => +v.toFixed(2)), showSymbol: false, lineStyle: { width: 2.5, color: col(0) }, itemStyle: { color: col(0) } });
  inst(c).setOption(o, true);
  const m = d.current ? d.current.p.length - 1 : 0;
  setNote(c, `We are in month ${m} of the cycle (${CYC_NAMES[Math.floor(Math.max(0, m - 1) / 12)].toLowerCase()}): this cycle is ${d.current ? pctF1(d.current.p[m]) : '–'} so far against ${pctF1(avg[m])} for the average cycle at the same point. `
    + 'The S&P 500 (price only, month-end) through each four-year US presidential cycle, rebased to 0 at the end of the election year. The stretch from the mid-term year’s autumn to mid way through the pre-election year has been the strongest of the four years, the pattern most often quoted; with only 16 cycles one bad year moves the average a lot, so the table beside shows how often it worked.');
  setSource(c, 'Yahoo Finance (^GSPC, monthly since 1960); calculated');
}
function renderSeaCycleTbl(c) {
  const d = cycleData(); if (!d || !d.full.length) return setEmpty(c, 'Waiting for data.');
  const b = htmlBody(c), heads = ['Cycle year', 'Q1', 'Q2', 'Q3', 'Q4', 'Whole year'], tb = el('tbody'), csv = [heads];
  const qret = (x, yr, q) => { const a = x.p[yr * 12 + q * 3], z = x.p[yr * 12 + q * 3 + 3]; return a == null || z == null ? null : ((100 + z) / (100 + a) - 1) * 100; };
  const cur = d.current ? d.current.p.length - 1 : -1;
  for (let yr = 0; yr < 4; yr++) {
    const cells = [0, 1, 2, 3].map(q => d.full.map(x => qret(x, yr, q)).filter(v => v != null)).concat([d.full.map(x => ((100 + x.p[yr * 12 + 12]) / (100 + x.p[yr * 12]) - 1) * 100)]);
    tb.append(el('tr', { class: 'row' + (cur > yr * 12 && cur <= yr * 12 + 12 ? ' sel' : '') }, el('td', { class: 'l', text: CYC_NAMES[yr] }),
      ...cells.map(L => { const a = L.reduce((s, v) => s + v, 0) / L.length, h = L.filter(v => v > 0).length;
        return el('td', { class: 'num ' + (a > 0 ? 'up' : 'dn'), title: `${h} of ${L.length} up; worst ${pctF1(Math.min(...L))}` }, pctF1(a), el('span', { class: 'cell-sub', text: `${h} of ${L.length} up` })); })));
    csv.push([CYC_NAMES[yr], ...cells.map(L => L.reduce((s, v) => s + v, 0) / L.length)]);
  }
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf watch' }, el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i ? '' : 'l' })))), tb)));
  // the best-known window: end of September in the mid-term year to end of June in the pre-election year
  const W = d.full.map(x => ({ y: x.y + 1, r: ((100 + x.p[30]) / (100 + x.p[21]) - 1) * 100 })), wa = W.reduce((s, x) => s + x.r, 0) / W.length, worst = W.reduce((m, x) => x.r < m.r ? x : m);
  c.csv = csv;
  setNote(c, `Mid-term October to pre-election June: average ${pctF1(wa)}, up in ${W.filter(x => x.r > 0).length} of ${W.length} cycles; worst ${pctF1(worst.r)} (from the ${worst.y} mid-terms). `
    + 'Average S&P 500 price return by quarter of the cycle, with the number of cycles it rose (hover for the worst). The current cycle year is highlighted. A tendency, not a rule: valuations, the Fed and recessions matter far more in any single cycle.');
  setSource(c, 'Yahoo Finance (^GSPC); calculated');
}

// ------------------------------------------------------------------ WP58. Options positioning (Positioning & Vol → Sentiment)
function renderSentPc(c) {
  if (!SPD) { loadSP().then(() => c.render()); return setEmpty(c, 'Loading…'); }
  const L = [['SP_PC_EQUITY', 'Single shares (dashboard’s own count)'], ['SP_PC_INDEX', 'Index options: S&P 500, Nasdaq 100, Russell 2000'], ['FG_PUTCALL', 'CNN’s Cboe put/call, 5-day average']].filter(([id]) => has(id));
  if (!L.length) return setEmpty(c, 'Waiting for data.');
  drawLines(c, L.map(([id, n]) => ({ name: n, data: pts(S[id], state.from, state.to), extra: S[id].v.length < 3 ? { showSymbol: true, symbolSize: 7 } : {} })), { fmt: v => fmtNum(v, 2), axisFmt: v => fmtNum(v, 1), hlines: [{ y: 1, label: '1 = as many puts as calls' }], endLabels: false });
  const e = has('SP_PC_EQUITY') ? asOf(S.SP_PC_EQUITY, state.latest) : null, x = has('SP_PC_INDEX') ? asOf(S.SP_PC_INDEX, state.latest) : null, n = has('SP_PC_EQUITY') ? S.SP_PC_EQUITY.v.length : 0;
  const gone = spChainGone();   // Design plan 8: no option chain read (Cboe refuses automated readers)
  setNote(c, (gone ? `${spChainLine()}The dashboard’s own count has stopped; CNN’s 5-day average carries on. ` : '')
    + `${e ? `Puts per call traded: ${fmtNum(e.v, 2)} on single shares and ${x ? fmtNum(x.v, 2) : '–'} on index options (${nice(e.t)}).` : 'The dashboard’s own count starts with the next full run.'} `
    + 'A very high ratio means heavy buying of protection (fear), which has often come near market lows; a very low one means complacency. Index options are mostly hedges, so they run higher than single shares. '
    + `The dashboard began counting volumes from the Cboe option chains it already reads in November 2026 (${n} day${n === 1 ? '' : 's'} so far); a 10-day average and percentiles follow once there is enough history. Until then CNN’s 5-day average gives the longer view.`);
  setSource(c, 'Cboe (delayed) option volumes, summed by the dashboard; CNN Business Fear & Greed (put/call component)');
}

// ------------------------------------------------------------------ Household saving rates (owner's request, 20 Nov 2026)
// Regime & Leading → Household saving (cross-region), plus one card on each country page that has data. Two OECD measures:
// quarterly GROSS saving (% of gross disposable income; higher than the headline rates) and annual NET saving (closest to
// the headline rates each country quotes). Malaysia, Singapore, Taiwan, Indonesia and India publish no household rate.
const SAV_ECON = [['USA', 'US'], ['CAN', 'Canada'], ['GBR', 'UK'], ['EA', 'Euro area'], ['DEU', 'Germany'], ['FRA', 'France'], ['ITA', 'Italy'],
  ['ESP', 'Spain'], ['AUS', 'Australia'], ['JPN', 'Japan'], ['KOR', 'Korea'], ['CHN', 'China']];
const SAV_SRC_Q = 'OECD household dashboard (gross saving of households and NPISH, % of gross disposable income)';
const SAV_SRC_A = 'OECD National Accounts at a Glance (net saving of households and NPISH, % of net disposable income)';
const SAV_SRC_EA = 'Euro area: ECB quarterly sector accounts (euro area 21, households and NPISH, seasonally adjusted), calculated';
const savName = a => (SAV_ECON.find(x => x[0] === a) || [a, a])[1];
// one colour per economy on every saving chart; Asia-Pacific ones match COUNTRY_TOK; no two economies on the same chart share one
const SAV_TOK = { USA: '--s1', CAN: '--s6', GBR: '--s7', DEU: '--s10', FRA: '--s2', ITA: '--s8', ESP: '--s4', EA: '--s5',
  AUS: COUNTRY_TOK.AU, JPN: COUNTRY_TOK.JP, KOR: COUNTRY_TOK.KR, CHN: COUNTRY_TOK.CN };
const savCol = (id, i) => { const k = SAV_TOK[id.replace(/^SAV[QA]_/, '')]; return k ? tok(k) : col(i); };
function savNorm(id) {   // the 2015–2019 average: "before the pandemic"
  const s = S[id]; if (!s) return null; const a = Date.UTC(2015, 0, 1), b = Date.UTC(2020, 0, 1), p = pts(s, a, b - 1);
  return p.length ? p.reduce((x, q) => x + q[1], 0) / p.length : null;
}
const savLab = (id, t) => /^SAVA_/.test(id) ? String(new Date(t).getUTCFullYear()) : /^SAVQN?_/.test(id) ? `Q${Math.floor(new Date(t).getUTCMonth() / 3) + 1} ${new Date(t).getUTCFullYear()}` : monthLab(t);
const savPts = v => v == null ? '–' : `${sign(v)}${fmtNum(Math.abs(v), 1)} pts`;
function savLines(c, list, src, extra = '') {   // list: [[id, name]]; one line gets its 2015–19 average as a dashed line
  if (ldWait(c)) return;
  const L = list.filter(([id]) => has(id));
  if (!L.length) return setEmpty(c, 'Waiting for data.');
  const one = L.length === 1, n0 = one ? savNorm(L[0][0]) : null;
  drawLines(c, L.map(([id, nm], i) => ({ name: nm, data: pts(S[id], state.from, state.to), color: savCol(id, i) })),
    { fmt: v => fmtNum(v, 1) + '%', axisFmt: v => fmtNum(v, 0) + '%', hlines: n0 != null ? [{ y: n0, label: '2015–19 average' }] : [] });
  const parts = L.map(([id, nm]) => { const a = asOf(S[id], state.latest), n = savNorm(id); return a ? `${nm} ${fmtNum(a.v, 1)}% (${savLab(id, a.t)}${n != null ? `; ${savPts(a.v - n)} vs 2015–19` : ''})` : ''; }).filter(Boolean);
  setNote(c, `${parts.join('; ')}. ${extra}Higher saving means households are holding back on spending; a falling rate can carry consumption for a while but leaves less cushion.`);
  setSource(c, src);
}
function renderSavQ(c) {
  if (ldWait(c)) return;
  const ids = ['USA', 'CAN', 'GBR', 'EA', 'DEU', 'FRA', 'ITA', 'ESP', 'AUS'].map(a => 'SAVQ_' + a).filter(id => has(id));
  if (!ids.length) return setEmpty(c, 'Waiting for the next data run.');
  drawLines(c, ids.map((id, i) => ({ name: savName(id.slice(5)), data: pts(S[id], state.from, state.to), color: savCol(id, i) })),
    { fmt: v => fmtNum(v, 1) + '%', axisFmt: v => fmtNum(v, 0) + '%', endLabels: false });
  const gap = ids.map(id => { const a = asOf(S[id], state.latest), n = savNorm(id); return a && n != null ? [savName(id.slice(5)), a.v - n] : null; }).filter(Boolean);
  const up = gap.filter(g => g[1] > 0.5).sort((a, b) => b[1] - a[1]).map(g => `${g[0]} (${savPts(g[1])})`), dn = gap.filter(g => g[1] < -0.5).sort((a, b) => a[1] - b[1]).map(g => `${g[0]} (${savPts(g[1])})`);
  setNote(c, `${up.length ? `Saving more than before the pandemic: ${up.join(', ')}.` : 'No economy saves clearly more than before the pandemic.'} ${dn.length ? `Saving less: ${dn.join(', ')}.` : ''} `
    + 'Gross saving rate of households (and the charities that serve them), % of gross disposable income, quarterly (euro area: the ECB’s sector accounts, same definition). Gross rates include depreciation of homes and are adjusted for pension entitlements, so they run several points above the headline rates countries quote (US personal saving rate on the US page). Compare each line with its own past, not the levels across countries. Japan, Korea and China are not in this quarterly table: see the annual chart and the table.');
  setSource(c, SAV_SRC_Q + (has('SAVQ_EA') ? '; ' + SAV_SRC_EA : ''));
}
function renderSavA(c) {
  savLines(c, [['SAVA_JPN', 'Japan'], ['SAVA_KOR', 'Korea'], ['SAVA_CHN', 'China'], ['SAVA_USA', 'US'], ['SAVA_EA', 'Euro area']], SAV_SRC_A,
    'Net saving, % of net disposable income, annual; published one to two years after the year. ');
}
function renderSavTable(c) {
  if (ldWait(c)) return;
  const b = htmlBody(c), heads = ['Economy', 'Quarterly (gross)', 'vs 2015–19', '1-year change', 'Annual (net)', 'vs 2015–19'];
  const tbl = el('table', { class: 'perf watch' }); tbl.append(el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i === 0 ? 'l' : '' })))));
  const rows = SAV_ECON.map(([a, nm]) => {
    const q = has('SAVQ_' + a) ? asOf(S['SAVQ_' + a], state.latest) : null, y = has('SAVA_' + a) ? asOf(S['SAVA_' + a], state.latest) : null;
    const q1 = q ? asOf(S['SAVQ_' + a], addMonths(q.t, -12)) : null, nq = q ? savNorm('SAVQ_' + a) : null, ny = y ? savNorm('SAVA_' + a) : null;
    return { a, nm, q, y, dq: q && nq != null ? q.v - nq : null, d1: q && q1 ? q.v - q1.v : null, dy: y && ny != null ? y.v - ny : null };
  }).filter(r => r.q || r.y).sort((p, r) => ((r.dq ?? r.dy ?? -99) - (p.dq ?? p.dy ?? -99)));
  const cls = v => 'num ' + (v == null ? '' : v > 0.5 ? 'up' : v < -0.5 ? 'dn' : '');
  const tb = el('tbody');
  for (const r of rows) tb.append(el('tr', { class: 'row' }, el('td', { class: 'l', text: r.nm }),
    el('td', { class: 'num', text: r.q ? `${fmtNum(r.q.v, 1)}% · ${savLab('SAVQ_' + r.a, r.q.t)}` : '–' }), el('td', { class: cls(r.dq), text: savPts(r.dq) }), el('td', { class: cls(r.d1), text: savPts(r.d1) }),
    el('td', { class: 'num', text: r.y ? `${fmtNum(r.y.v, 1)}% · ${savLab('SAVA_' + r.a, r.y.t)}` : '–' }), el('td', { class: cls(r.dy), text: savPts(r.dy) })));
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl));
  c.csv = [['Economy', 'Quarterly gross %', 'Quarter', 'vs 2015-19 (pts)', '1-year change (pts)', 'Annual net %', 'Year', 'vs 2015-19 (pts)'],
    ...rows.map(r => [r.nm, r.q ? r.q.v.toFixed(2) : '', r.q ? savLab('SAVQ_' + r.a, r.q.t) : '', r.dq != null ? r.dq.toFixed(2) : '', r.d1 != null ? r.d1.toFixed(2) : '', r.y ? r.y.v.toFixed(2) : '', r.y ? savLab('SAVA_' + r.a, r.y.t) : '', r.dy != null ? r.dy.toFixed(2) : ''])];
  setNote(c, 'Ranked by how far each economy saves above (blue) or below (red) its own 2015–19 average. Quarterly = gross rate; annual = net rate, closest to headline figures. '
    + 'No household saving rate is published for Malaysia, Singapore, Taiwan, Indonesia or India (their statistics offices publish national saving, which mixes in companies and government).');
  setSource(c, `${SAV_SRC_Q}; ${SAV_SRC_A}${has('SAVQ_EA') ? '; ' + SAV_SRC_EA : ''}${has('SAVQ_CHN') ? '; China quarterly: National Bureau of Statistics, calculated' : ''}`);
}
function savTiles(box, tile) {
  const t = (lab, id) => { if (!has(id)) return; const a = asOf(S[id], state.latest), n = savNorm(id); tile(lab, fmtNum(a.v, 1) + '%', n != null ? `${savPts(a.v - n)} vs 2015–19` : '', savLab(id, a.t) + (/^SAVQ_(?!CHN)/.test(id) ? ' · gross' : /^SAVA_/.test(id) ? ' · net' : '')); };
  t('US saving rate', 'PSAVERT'); t('Germany saving rate', 'SAVQ_DEU'); t('UK saving rate', 'SAVQ_GBR'); t('Japan saving rate', has('SAVQN_JPN') ? 'SAVQN_JPN' : 'SAVA_JPN');
  t('China saving rate', has('SAVQ_CHN') ? 'SAVQ_CHN' : 'SAVA_CHN');
}
SUBTABS.regime.push(['Household saving', ['sav_tbl', 'sav_q', 'sav_a'], 'Consumers']);   // added last so existing bookmarks keep their place
SUBTABS.us.find(x => x[0] === 'Housing & consumer')[1].push('us_sav');
SUBTABS.europe.find(x => x[0] === 'Economy')[1].push('eu_sav');
SUBTABS.uk.find(x => x[0] === 'Economy')[1].push('uk_sav');
SUBTABS.japan.find(x => x[0] === 'Economy')[1].push('jp_sav');
SUBTABS.kr.find(x => x[0] === 'Economy')[1].push('kr_sav');
SUBTABS.cn.find(x => x[0] === 'Economy')[1].push('cn_sav');
Object.assign(TILE_SETS.regime, { 'Household saving': ['US saving rate', 'Germany saving rate', 'UK saving rate', 'Japan saving rate', 'China saving rate'] });
function buildSavings() {
  const rg = $('#regGrid');
  makeCard(rg, { key: 'sav_tbl', title: 'Household saving: now vs before', wide: true, range: false, render: renderSavTable });
  makeCard(rg, { key: 'sav_q', title: 'Saving rates, quarterly (gross)', wide: true, defaultRange: 'MAX', earliest: Date.UTC(2006, 0, 1), render: renderSavQ });   // the OECD quarterly table starts in 2006
  makeCard(rg, { key: 'sav_a', title: 'Saving rates, annual (net)', wide: true, defaultRange: 'MAX', earliest: Date.UTC(1995, 0, 1), render: renderSavA });
  const card = (grid, key, title, list, src, extra, range = 'MAX') => makeCard($('#' + grid), { key, title, defaultRange: range, earliest: Date.UTC(1995, 0, 1), render: c => savLines(c, list, src, extra) });
  makeCard($('#usGrid'), { key: 'us_sav', title: 'US personal saving rate', defaultRange: '10Y', render: c => savLines(c, [['PSAVERT', 'Personal saving rate']],
    'FRED (PSAVERT), US Bureau of Economic Analysis', 'Monthly, % of disposable personal income (the headline US rate). ') });
  card('europeGrid', 'eu_sav', 'Household saving rates', [['SAVQ_EA', 'Euro area'], ['SAVQ_DEU', 'Germany'], ['SAVQ_FRA', 'France'], ['SAVQ_ITA', 'Italy'], ['SAVQ_ESP', 'Spain']],
    SAV_SRC_Q + '; ' + SAV_SRC_EA, 'Gross rates, quarterly; the euro area (21 countries, from the ECB) uses the same definition as the country lines. ', '10Y');
  card('ukGrid', 'uk_sav', 'Household saving rate', [['SAVQ_GBR', 'UK']], SAV_SRC_Q, 'Gross rate, quarterly. ', '10Y');
  card('japanGrid', 'jp_sav', 'Household saving rate', [['SAVQN_JPN', 'Japan, quarterly'], ['SAVA_JPN', 'Japan, annual (OECD)']],
    'OECD quarterly sector accounts (households, seasonally adjusted; calculated); ' + SAV_SRC_A,
    'Both net rates: net saving ÷ (net disposable income + pension adjustment). The quarterly line is households only and swings with one-offs (June 2024’s income-tax cut lifted Q2 2024); the annual line adds non-profits. ', '10Y');
  card('krGrid', 'kr_sav', 'Household saving rate', [['SAVA_KOR', 'Korea']], SAV_SRC_A, 'Net rate, annual. ');
  makeCard($('#cnGrid'), { key: 'cn_sav', title: 'Household saving rate', defaultRange: 'MAX', earliest: Date.UTC(1995, 0, 1), render: c => has('SAVQ_CHN')
    ? savLines(c, [['SAVQ_CHN', 'China, last 4 quarters'], ['SAVA_CHN', 'China, annual (OECD)']], 'National Bureau of Statistics (per-capita income and spending), calculated; ' + SAV_SRC_A, 'Quarterly line: 1 − spending ÷ income over the last four quarters. ')
    : savLines(c, [['SAVA_CHN', 'China']], SAV_SRC_A, 'Net rate, annual. ') });
}

// ------------------------------------------------------------------ build and wiring
function ldTiles(sel, fn) {   // append tiles to a page's tile box (TILE_SETS then picks five for the open sub-tab)
  const box = $(sel); if (!box) return;
  fn(box, (l, v, d, f) => box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: l }), el('div', { class: 'k-value', text: v }), el('div', { class: 'k-delta', text: d }), el('div', { class: 'k-asof', text: f }))));
}
const ldSub = tab => (SUBTABS[tab][state.sub[tab] || 0] || [])[0];
function regLeadTiles() {
  const sub = ldSub('regime');
  if (sub === 'Market signals') ldTiles('#regKpis', canTile);
  if (sub === 'Global breadth & money') { if (!LEADS) { loadLeads().then(() => state.tab === 'regime' && renderTab()); return; } ldTiles('#regKpis', glTiles); }
  if (sub === 'Global business cycle') { if (!LEADS) { loadLeads().then(() => state.tab === 'regime' && renderTab()); return; } ldTiles('#regKpis', gcTile); }   // Design plan 9
  if (sub === 'Household saving') { if (!LEADS) { loadLeads().then(() => state.tab === 'regime' && renderTab()); return; } ldTiles('#regKpis', savTiles); }
}
function asiaLeadTiles() { if (ldSub('asia') !== 'Trade pulse') return; if (!LEADS) { loadLeads().then(() => state.tab === 'asia' && renderTab()); return; } ldTiles('#asiaKpis', axTiles); }
function myLeadTiles() { if (['Equities', 'Sectors'].includes(ldSub('my'))) return; if (!LEADS) { loadLeads().then(() => state.tab === 'my' && renderTab()); return; } ldTiles('#myKpis', myPulseTile); }
function ldEnsure(tab) { ldDerived(); if (!LEADS) loadLeads().then(() => { ldDerived(); if (state.tab === tab) renderTab(); }); }   // pages that read leads.json in app.js's own cards
const EXTRA_HOOKS = { regime: [lbTiles, regLeadTiles], us: [usLeadTiles], asia: [() => ldEnsure('asia'), asiaLeadTiles], my: [myLeadTiles], correlation: [() => ldEnsure('correlation')] };
// WP61: the new pairs in Correlation → Lead-lag and Asia → What leads (both run the same lead test)
// Design plan 10, Step 4: two pairs the channel review raised; the page measures each live (planning found both "move together")
LL_PAIRS.push(['REALINC_XT', 'yoy', 'FEDFUNDS', 'chg', 'Real incomes → Fed funds rate'], ['KOSPI', 'yoy', 'SPX', 'yoy', 'Korean shares → US shares']);
LL_PAIRS.push(['PERMIT1', 'yoy', 'PAYEMS', 'yoy', 'Single-family permits → payrolls'], ['MSACSR', 'level', 'UNRATE', 'chg', 'Unsold new homes → unemployment'],
  ['LD_OI_PHI', 'level', 'INDPRO', 'yoy', 'Orders minus inventories → output'], ['AWOTMAN', 'ma3:chg6', 'PAYEMS', 'yoy', 'Overtime hours (3M average) → payrolls'],
  ['QUITS', 'ma3:level', 'WAGE_ATL', 'level', 'Quits (3M average) → wage growth'], ['PHILLY_PP', 'level', 'CPI', 'yoy', 'Factory prices paid → CPI'], ['ZORI_US', 'yoy', 'CPI_SHELTER', 'yoy', 'Asking rents → CPI shelter'],
  ['GSCPI', 'level', 'CPI_GOODS', 'yoy', 'Supply-chain pressure → goods prices'], ['LD_BASKET_LEAD', 'level', 'LD_BASKET_AGG', 'level', 'Cycle: Leading basket → Aggregate basket'],
  ['LD_CLI_DIFF', 'level', 'BCI_G7', 'level', 'Leading-index breadth → G7 confidence'], ['LD_RNM6', 'level', 'BCI_G7', 'level', 'Global real money → G7 confidence'],
  ['CAN_XHB', 'yoy', 'PAYEMS', 'yoy', 'Homebuilders ÷ S&P 500 → payrolls'], ['CAN_SOX', 'yoy', 'ISM_BAL', 'level', 'Chips ÷ S&P 500 → ISM']);
ASIA_LL.push(['LD_CLI_DIFF', 'level', 'EEM', 'yoy', 3], ['LB_KRW', 'yoy', 'KR_EXP_YOY', 'level', 2], ['LD_ASIA_PULSE', 'level', 'MY_EXPORTS_YOY', 'level', 2], ['MY_EXP_EE', 'yoy', 'KLCI', 'yoy', 3]);
Object.assign(SHORT, { LD_CLI_DIFF: 'Leading-index breadth', LB_KRW: 'Korean won', LD_ASIA_PULSE: 'Asian trade pulse', MY_EXP_EE: 'Malaysia electronics exports', EEM: 'EM equities' });
{ const R = SUBTABS.regime, i = R.findIndex(x => x[0] === 'Indicators'); R.splice(i < 0 ? R.length : i, 0, ['Leading board', ['lb_table', 'lb_breadth', 'lb_changes'], 'Leading']);
  const g = R.findIndex(x => x[0] === 'Global business cycle'); R.splice(g + 1, 0, ['Global breadth & money', ['gl_diff', 'gl_money', 'gl_el', 'gl_table'], 'Leading']);
  R.find(x => x[0] === 'Market signals')[1].push('can_table', 'can_chart', 'ss_ratio'); }   // ss_ratio (Design plan 11, chart 7) pairs with can_chart
SUBTABS.asia.push(['Trade pulse', ['#sa_asia_pulse', 'ax_pulse', 'ax_pulse_table', 'ax_krw']]);
SUBTABS.cn.find(x => x[0] === 'Economy')[1].push('cn_credit');
{ const M = SUBTABS.my, i = M.findIndex(x => x[0] === 'Economy'); M.splice(i + 1, 0, ['Pulse', ['my_pulse', 'my_pay', 'my_cars', 'my_arrivals', 'my_ee']]); }
SUBTABS.posvol.find(x => x[0] === 'Sentiment')[1].push('sent_pc');
SUBTABS.markets.find(x => x[0] === 'Seasonality')[1].push('sea_cycle', 'sea_cycle_tbl');
EXTRA_RENDER.posvol = ['sent_pc'];
EXTRA_RENDER.markets.push('sea_cycle', 'sea_cycle_tbl');
ASIA_KPI['Trade pulse'] = ['Korea exports', 'Taiwan exports', 'KOSPI', 'Taiwan Weighted', 'USD/KRW'];
Object.assign(TILE_SETS.asia, { 'Trade pulse': ['Asian trade pulse', 'Korea exports', 'Taiwan exports', 'KOSPI', 'USD/KRW'] });
Object.assign(TILE_SETS.my, { 'Pulse': ['Malaysia pulse', 'FBM KLCI', 'USD/MYR', 'Malaysia OPR', 'Malaysia leading index'] });
TILE_SETS.my['*'] = [...TILE_SETS.my['*'].filter(x => x !== 'Malaysia pulse'), 'Malaysia pulse'];
Object.assign(TILE_SETS.regime, { 'Global breadth & money': ['Leading indices rising', 'Global real money', 'G7 leading index', 'Confirmed regime', 'Growth momentum'],
  'Market signals': ['Canaries above trend', 'Confirmed regime', 'Growth momentum', 'Inflation momentum'] });
{ const U = SUBTABS.us, i = U.findIndex(x => x[0] === 'Growth & jobs') + 1;
  U.splice(i, 0, ['Cycle sequence', ['cs_baskets', 'cs_table', 'cs_housing', 'cs_orders', 'cs_freight'], 'Economy'], ['Labour leads', ['lab_temp', 'lab_hours', 'lab_postings', 'lab_quits'], 'Economy']);
  const j = U.findIndex(x => x[0] === 'Inflation'); U[j][1].push('inf_core', 'inf_surp');
  U.splice(j + 1, 0, ['Inflation pipeline', ['inf_pipe', 'inf_ppi', 'inf_rents', 'inf_paid'], 'Economy']); }
Object.assign(TILE_SETS.regime, { 'Leading board': ['Tested leads improving', 'US growth & jobs leads', 'Inflation leads rising', 'Global & Asia leads', 'Market canaries'] });
Object.assign(TILE_SETS.us, { 'Cycle sequence': ['Leading basket', 'Cyclical basket', 'Aggregate basket', 'Single-family permits', 'Months’ supply'],
  'Labour leads': ['Overtime hours', 'Quits rate', 'Temp help jobs', 'Job postings', 'Continuing claims'] });
function buildLeads() {
  setTimeout(() => loadLeads().then(() => { if (['weekly', 'overview', 'regime', 'us', 'asia', 'my', 'cn'].includes(state.tab)) renderTab(); }), 500);   // small file (~200 KB): loaded after the first page is drawn
  const rg = $('#regGrid');
  makeCard(rg, { key: 'lb_table', title: 'Leading board', wide: true, range: false, seg: { key: 'lbView', options: LB_GROUPS.map(g => [g, g]) }, render: renderLbTable });
  makeCard(rg, { key: 'lb_breadth', title: 'Breadth of the leads', defaultRange: '10Y', seg: { key: 'lbBreadth', options: [['all', 'Growth · inflation'], ['groups', 'By group'], ['spx', 'vs S&P 500']] }, render: renderLbBreadth });
  makeCard(rg, { key: 'lb_changes', title: 'Leads that turned this month', range: false, render: renderLbChanges });
  for (const k of ['lb_table', 'lb_changes']) { const r = cards[k].root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
  const ug = $('#usGrid');
  makeCard(ug, { key: 'cs_baskets', title: 'US cycle sequence: four baskets', wide: true, defaultRange: 'MAX', earliest: Date.UTC(1975, 0, 1), render: renderCsBaskets });
  makeCard(ug, { key: 'cs_table', title: 'The components', range: false, render: c => { if (ldWait(c)) return; renderCsTable(c); } });
  makeCard(ug, { key: 'cs_housing', title: 'Housing: the first domino', defaultRange: '10Y', seg: { key: 'csHouse', options: [['supply', 'Permits & supply'], ['xhb', 'Homebuilders']] }, render: renderCsHousing });
  makeCard(ug, { key: 'cs_orders', title: 'Orders minus inventories', defaultRange: '10Y', ...leadCard('csOrdLead', ['LD_OI_PHI', 'level', 'Philadelphia Fed new orders minus inventories'], ['INDPRO', 'yoy', 'Industrial production, % YoY'], 9,
    'When orders run ahead of stock on the shelves, factories have to produce more. The Philadelphia Fed survey stands in for ISM’s new-orders and inventories figures, which are licensed. Against the ISM itself the gap moves in the same month (both are surveys of the same month), so it is drawn against output.') });
  { const o = cards.cs_orders, r0 = o.render; o.render = () => { if (!LEADS) { loadLeads().then(() => o.render()); } r0(); }; }
  makeCard(ug, { key: 'cs_freight', title: 'Freight and heavy trucks', defaultRange: '10Y', render: renderCsFreight });
  { const r = cards.cs_table.root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
  makeCard(ug, { key: 'lab_temp', title: 'Temporary and full-time jobs', defaultRange: 'MAX', earliest: Date.UTC(1995, 0, 1), render: renderLabTemp });
  makeCard(ug, { key: 'lab_hours', title: 'Factory overtime hours', defaultRange: 'MAX', earliest: Date.UTC(1990, 0, 1), seg: LAB_SM('labHrsSm'),
    seg2: { key: 'labHrsLead', options: [['0', 'As measured'], ['1', 'Lead']] }, render: renderLabHours });
  makeCard(ug, { key: 'lab_postings', title: 'Job postings vs openings', defaultRange: '5Y', render: renderLabPostings });
  makeCard(ug, { key: 'lab_quits', title: 'Quits lead wages', defaultRange: 'MAX', seg: LAB_SM('labQuitSm'),
    seg2: { key: 'labQuitLead', options: [['0', 'As measured'], ['1', 'Lead']] }, render: renderLabQuits });
  makeCard(ug, { key: 'inf_pipe', title: 'Inflation pipeline', wide: true, range: false, render: renderInfPipe });
  { const r = cards.inf_pipe.root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
  makeCard(ug, { key: 'inf_ppi', title: 'Producer vs consumer prices', wide: true, defaultRange: 'MAX', earliest: ppiEarliest,   // Design plan 15, Part C
    kw: ['PPI', 'producer prices', 'PPI vs CPI', 'PPI CPI', 'factory gate prices', 'wholesale prices', 'finished goods', 'intermediate goods', 'pipeline'],
    seg: { key: 'ppiPair', select: true, label: 'Compare', prefix: 'Compare', options: PPI_OPTS }, seg2: { key: 'ppiLead', options: [['0', 'As measured'], ['1', 'Lead']] }, render: renderInfPpi });
  cards.inf_ppi.segSel.classList.add('sel-wide');
  makeCard(ug, { key: 'inf_rents', title: 'Asking rents vs CPI shelter', defaultRange: 'MAX',
    ...leadCard('infRentLead', ['ZORI_US', 'yoy', 'Asking rents (Zillow), % YoY'], ['CPI_SHELTER', 'yoy', 'CPI shelter, % YoY'], 12, 'CPI shelter measures rents on all leases, most signed long ago, so it trails the rents asked on new leases. San Francisco Fed research puts the lag at about a year.') });
  { const o = cards.inf_rents, r0 = o.render; o.render = () => { if (!LEADS) { loadLeads().then(() => o.render()); setEmpty(o, 'Loading…'); return; } r0(); }; }
  makeCard(ug, { key: 'inf_paid', title: 'Factory prices paid vs CPI', defaultRange: 'MAX', earliest: Date.UTC(1990, 0, 1),
    ...leadCard('infPaidLead', ['PHILLY_PP', 'level', 'Philadelphia Fed prices paid'], ['CPI', 'yoy', 'CPI, % YoY'], 5, 'Factories report the prices they pay for materials before those costs reach shop prices.') });
  makeCard(ug, { key: 'inf_core', title: 'Underlying inflation', defaultRange: '10Y', render: renderInfCore });
  makeCard(ug, { key: 'inf_now', title: 'Inflation nowcast (Cleveland Fed)', wide: true, range: false, kw: ['nowcast', 'next cpi', 'cpi estimate', 'pce estimate', 'inflation tracker'], render: renderInfNow });   // review of 22 Dec 2026
  makeCard(ug, { key: 'inf_surp', title: 'CPI surprises: how markets moved', wide: true, range: false, render: renderInfSurp,   // 23 Dec 2026
    seg: { key: 'isMeas', options: [['CORE', 'Core CPI'], ['CPI', 'Headline CPI']] },
    seg2: { key: 'isView', select: true, label: 'Show', options: [['table', 'All markets'], ...IS_ROWS.map(r => [r[0], r[1] + ', each release'])] },
    kw: ['cpi surprise', 'inflation surprise', 'cpi day', 'release scenarios', 'hot cpi', 'market reaction', 'cpi reaction', 'event study'] });
  // Run 2: global breadth and money, canaries, Asian trade pulse, China credit, Malaysia pulse, presidential cycle, put/call
  makeCard(rg, { key: 'gl_diff', title: 'Breadth of the leading indices', wide: true, defaultRange: 'MAX', earliest: Date.UTC(1990, 0, 1),
    seg: { key: 'glDiffT', select: true, label: 'Compare with', prefix: 'vs', options: GL_DIFF_T.map(x => [x[0], x[2].replace(/,.*$/, '')]) },
    seg2: { key: 'glDiffLead', options: [['0', 'As measured'], ['1', 'Lead']] }, render: renderGlDiff });
  makeCard(rg, { key: 'gl_money', title: 'Global real money (ex-China)', defaultRange: 'MAX', earliest: Date.UTC(1990, 0, 1), seg: { key: 'glMoney', options: [['LD_RNM6', 'Narrow'], ['LD_RBM6', 'Broad']] },
    seg2: { key: 'glMoneyLead', options: [['0', 'As measured'], ['1', 'Best fit']] }, render: renderGlMoney });
  makeCard(rg, { key: 'gl_el', title: 'Excess liquidity vs the S&P 500', defaultRange: 'MAX', earliest: Date.UTC(2006, 0, 1), seg: LEAD_SEG('elLead'), render: renderGlEl });
  makeCard(rg, { key: 'gl_table', title: 'Leading indices by economy', range: false, render: renderGlTable });
  makeCard(rg, { key: 'gl_cycle', title: 'Global cycle composite', wide: true, defaultRange: 'MAX', earliest: Date.UTC(1990, 0, 1), kw: ['global cycle', 'cycle indicator', 'capacity utilisation', 'peaks and troughs', 'global wave', 'style tilts', 'styles in the cycle', 'value growth quality'],
    seg: { key: 'gcView', options: [['line', 'Composite'], ['parts', 'Parts'], ['styles', 'Styles']] }, render: renderGlCycle });   // Design plan 9; Styles 1 Dec 2026
  makeCard(rg, { key: 'can_table', title: 'Market canaries', wide: true, range: false, render: renderCanTable });
  makeCard(rg, { key: 'can_chart', title: 'Canary vs what it leads', defaultRange: '10Y', seg: LEAD_SEG('canLead'), render: renderCanChart });
  for (const k of ['gl_table', 'can_table']) { const r = cards[k].root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
  const ag = $('#asiaGrid');
  seeAlso('sa_asia_pulse', ag, [['China credit impulse', 'cn', 'Economy', 'cn_credit'], ['Korea: exports and chips', 'kr', 'Economy', 'kr_trade'], ['Exports across Asia-Pacific', 'asia', 'Across Asia', 'ax_exp'], ['Leading board', 'regime', 'Leading board']]);
  makeCard(ag, { key: 'ax_pulse', title: 'Asian trade pulse', wide: true, defaultRange: '10Y',
    seg: { key: 'axPulseT', select: true, label: 'Compare with', prefix: 'vs', options: AX_PULSE_T.map(x => [x[0], x[2].replace(/,.*$/, '')]) }, render: renderAxPulse });
  makeCard(ag, { key: 'ax_pulse_table', title: 'The pulse’s parts', range: false, render: c => { if (ldWait(c)) return; renderAxPulseTable(c); } });
  makeCard(ag, { key: 'ax_krw', title: 'Korean won vs Korea’s exports', defaultRange: '10Y', seg: LEAD_SEG('axKrw'), render: renderAxKrw });
  { const r = cards.ax_pulse_table.root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
  makeCard($('#cnGrid'), { key: 'cn_credit', title: 'China credit impulse (BIS)', defaultRange: 'MAX', earliest: Date.UTC(2000, 0, 1), render: renderCnCredit });
  const mg = $('#myGrid');
  makeCard(mg, { key: 'my_pulse', title: 'Malaysia pulse', wide: true, range: false, render: renderMyPulse });
  makeCard(mg, { key: 'my_pay', title: 'Online payments (FPX)', defaultRange: '3Y', render: renderMyPay });
  makeCard(mg, { key: 'my_cars', title: 'Car registrations vs retail', defaultRange: '10Y', render: renderMyCars });
  makeCard(mg, { key: 'my_arrivals', title: 'Tourist arrivals', defaultRange: 'MAX', earliest: Date.UTC(2020, 0, 1), render: renderMyArrivals });
  makeCard(mg, { key: 'my_ee', title: 'Electronics exports vs chips', defaultRange: '10Y', render: renderMyEe });
  { const r = cards.my_pulse.root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
  const sg = $('#seaGrid');
  makeCard(sg, { key: 'sea_cycle', title: 'US presidential cycle', range: false, render: renderSeaCycle });
  makeCard(sg, { key: 'sea_cycle_tbl', title: 'Presidential cycle by quarter', range: false, render: renderSeaCycleTbl });
  { const r = cards.sea_cycle_tbl.root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
  makeCard($('#pvGrid'), { key: 'sent_pc', title: 'Put/call ratios', defaultRange: '1Y', render: renderSentPc });
}

// ------------------------------------------------------------------ After VIX spikes (owner's request, 23 Nov 2026): Positioning & Vol → After VIX spikes
// Every time VIX closed above a level for the first time in three months (63 trading days), and what each market did 1 day,
// 1 month, 3, 6 and 12 months later, against all days. Daily history since 1990 comes from events.json (loaded on demand).
let EVT = null, evtLoading = null;
function loadEvents() {
  return evtLoading || (evtLoading = loadJSON('data/events.json').then(d => {
    EVT = {}; for (const [k, x] of Object.entries(d)) if (k[0] !== '_' && x && x.d) EVT[k] = { id: 'EV_' + k, label: x.label, source: x.source, t: x.d.map(v => v * DAY), v: x.v };
    for (const k of ['MOVE', 'IEF']) if (!EVT[k] && typeof S !== 'undefined' && S[k]) EVT[k] = { id: 'EV_' + k, label: S[k].label, source: S[k].source, t: S[k].t, v: S[k].v };   // Design plan 3, Step 8
    EVT._meta = d._meta || {}; return EVT;
  }).catch(() => { EVT = { _meta: {} }; return EVT; }));
}
const EVT_H = [['1D', 1], ['1M', 21], ['3M', 63], ['6M', 126], ['1Y', 252]];
const EVT_MKTS = [['SPX', 'S&P 500'], ['NDX', 'Nasdaq 100'], ['NKY', 'Nikkei 225'], ['HSI', 'Hang Seng'], ['STI', 'Straits Times'], ['KLCI', 'FBM KLCI'], ['IEF', 'UST 7–10Y (IEF)']];
state.evtThr = '35'; state.evtMkt = 'SPX';
// triggers: '35' = VIX closes above 35; 'r1' = VIX3M ÷ VIX closes below 1 (curve inverted; owner's request, 23 Nov 2026);
// 'm140' = the MOVE index (Treasury implied volatility) closes above 140 (Design plan 3, Step 8)
const EVT_TRIG = [['25', 'VIX > 25'], ['30', 'VIX > 30'], ['35', 'VIX > 35'], ['40', 'VIX > 40'], ['45', 'VIX > 45'],
  ['r1', 'VIX 3M ÷ VIX < 1'], ['r0.95', 'VIX 3M ÷ VIX < 0.95'], ['r0.9', 'VIX 3M ÷ VIX < 0.90'], ['m120', 'MOVE > 120'], ['m140', 'MOVE > 140'], ['m160', 'MOVE > 160']];
const evtIsRatio = trig => String(trig)[0] === 'r';
const evtKind = trig => evtIsRatio(trig) ? 'ratio' : String(trig)[0] === 'm' ? 'move' : 'vix';
const evtLab = trig => (EVT_TRIG.find(x => x[0] === String(trig)) || [, 'VIX > ' + trig])[1];
function evtRatio() {   // VIX3M ÷ VIX on the days both closed
  if (!EVT.VIX3M) return null; if (EVT._ratio) return EVT._ratio;
  const T = EVT.VIX3M, R = { id: 'EV_VIX_CURVE', label: 'VIX 3M ÷ VIX', t: [], v: [], vix: [] };
  for (let i = 0; i < T.t.length; i++) { const j = idxLE(EVT.VIX, T.t[i]); if (j >= 0 && EVT.VIX.t[j] === T.t[i] && EVT.VIX.v[j] > 0) { R.t.push(T.t[i]); R.v.push(T.v[i] / EVT.VIX.v[j]); R.vix.push(EVT.VIX.v[j]); } }
  return (EVT._ratio = R);
}
const evtWait = c => { if (EVT) return false; loadEvents().then(() => c.render()); setEmpty(c, 'Loading daily history since 1990…'); return true; };
const evtCache = new Map();
function vixEvents(trig, mkt) {   // episodes (most recent first) with forward returns, plus the same horizons over all days
  const key = trig + '|' + mkt; if (evtCache.has(key)) return evtCache.get(key);
  const kind = evtKind(trig), ratio = kind === 'ratio', thr = kind === 'vix' ? +trig : +String(trig).slice(1);
  const V = ratio ? evtRatio() : kind === 'move' ? EVT.MOVE : EVT.VIX, M = EVT[mkt]; if (!V || !M) return null;
  const hit = (x, prev) => ratio ? x < thr && prev >= thr : x > thr && prev <= thr, on = x => ratio ? x < thr : x > thr;
  const fwd = j => EVT_H.map(([, k]) => j + k < M.v.length ? (M.v[j + k] / M.v[j] - 1) * 100 : null);
  const eps = []; let lastAbove = -1e9;
  for (let i = 1; i < V.t.length; i++) {
    if (!on(V.v[i])) continue;
    if (hit(V.v[i], V.v[i - 1]) && i - lastAbove > 63) {
      const j = idxLE(M, V.t[i]);   // the market's last close at or before that VIX close (Asian markets: the next session carries the reaction)
      if (j >= 0 && V.t[i] - M.t[j] <= 5 * DAY && M.t[0] <= V.t[i]) {
        // the month after: highest VIX, and for the curve its deepest point
        let peak = ratio ? V.vix[i] : V.v[i], deep = V.v[i];
        for (let k = i; k < Math.min(V.v.length, i + 22); k++) { peak = Math.max(peak, ratio ? V.vix[k] : V.v[k]); deep = Math.min(deep, V.v[k]); }
        eps.push({ t: V.t[i], lvl: V.v[i], vix: ratio ? V.vix[i] : V.v[i], peak, deep, r: fwd(j), pre: j >= 21 ? (M.v[j] / M.v[j - 21] - 1) * 100 : null });   // pre: the month before
      }
    }
    lastAbove = i;
  }
  const all = EVT_H.map(() => []), j0 = Math.max(0, idxLE(M, V.t[0]));   // all days over the same years as the trigger series
  for (let j = j0; j < M.v.length; j++) fwd(j).forEach((x, h) => { if (x != null) all[h].push(x); });
  const med = a => { if (!a.length) return null; const s = [...a].sort((p, q) => p - q), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
  const col = h => eps.map(e => e.r[h]).filter(x => x != null);
  const sum = { med: EVT_H.map((_, h) => med(col(h))), avg: EVT_H.map((_, h) => { const a = col(h); return a.length ? a.reduce((p, q) => p + q, 0) / a.length : null; }),
    up: EVT_H.map((_, h) => { const a = col(h); return a.length ? [a.filter(x => x > 0).length, a.length] : null; }),
    allMed: all.map(med), allUp: all.map(a => a.length ? a.filter(x => x > 0).length / a.length * 100 : null),
    worst: EVT_H.map((_, h) => { const a = col(h); return a.length ? Math.min(...a) : null; }) };
  { const a = eps.map(e => e.pre).filter(x => x != null); sum.pre = [med(a), a.length ? a.reduce((p, q) => p + q, 0) / a.length : null, a.length ? [a.filter(x => x > 0).length, a.length] : null, a.length ? Math.min(...a) : null]; }
  const out = { eps: eps.reverse(), sum, M, V, ratio, kind, thr }; evtCache.set(key, out); return out;
}
const evtPc = v => v == null ? '–' : pctF1(v);
const evtCls = v => 'num ' + (v == null ? 'muted' : v >= 0 ? 'up' : 'dn');
function renderEvtTable(c) {
  if (evtWait(c)) return;
  const trig = state.evtThr, mk = state.evtMkt, name = (EVT_MKTS.find(x => x[0] === mk) || [, mk])[1], R = vixEvents(trig, mk), lab = evtLab(trig);
  if (!R) return setEmpty(c, evtIsRatio(trig) ? 'VIX 3-month history arrives with the next data run.' : evtKind(trig) === 'move' ? 'MOVE history arrives with the next data run.' : 'Event history arrives with the next data run.');
  const b = htmlBody(c), { eps, sum } = R, H = EVT_H.map(h => h[0]), y0 = new Date(R.V.t[0]).getUTCFullYear();
  // quick picks above the table (the full list of triggers is in the "When" menu)
  const pick = (code, text) => el('button', { type: 'button', 'aria-selected': String(String(trig) === code), text, onclick: () => {
    state.evtThr = code; if (c.segSel) c.segSel.value = code; c.render(); cards.evt_bars.render(); } });
  b.append(el('div', { class: 'seg-chips', style: 'margin-bottom:8px' }, el('span', { class: 'muted small', text: 'Quick pick: ' }),
    pick('35', 'VIX above 35'), pick('r1', 'VIX curve inverted (3M ÷ VIX < 1)'), pick('m140', 'MOVE above 140'), el('span', { class: 'muted small', text: ' · more levels in the “When” menu' })));
  if (!eps.length) { b.append(el('div', { class: 'empty', text: `No episode of ${lab} since ${y0}.` })); return; }
  // summary first: what usually happened, against all days
  const st = el('table', { class: 'perf watch' }), sb = el('tbody');
  st.append(el('thead', {}, el('tr', {}, el('th', { class: 'l', text: `${name} after ${lab} (${eps.length} episodes since ${y0})` }), el('th', { text: '1M before', title: 'The 21 trading days up to the trigger day' }), ...H.map(h => el('th', { text: h })))));
  const srow = (lab, vals, f = evtPc, cls = evtCls) => sb.append(el('tr', { class: 'row' }, el('td', { class: 'l', text: lab }), ...vals.map(v => el('td', { class: cls(v), text: f(v) }))));
  srow('Median', [sum.pre[0], ...sum.med]); srow('Average', [sum.pre[1], ...sum.avg]);
  srow('Higher', [sum.pre[2], ...sum.up], x => x ? `${x[0]} of ${x[1]}` : '–', x => 'num ' + (x ? (x[0] / x[1] >= 0.5 ? 'up' : 'dn') : 'muted'));
  srow('Worst', [sum.pre[3], ...sum.worst]);
  srow('All days: median', [sum.allMed[1], ...sum.allMed], evtPc, () => 'num muted'); srow('All days: higher', [sum.allUp[1], ...sum.allUp], x => x == null ? '–' : fmtNum(x, 0) + '%', () => 'num muted');
  st.append(sb);
  // the episodes, most recent first
  const et = el('table', { class: 'perf watch' }), tb = el('tbody');
  const heads = R.ratio ? ['First close below', '3M ÷ VIX', 'Low (1M)', 'VIX'] : ['First close above', R.kind === 'move' ? 'MOVE' : 'VIX', 'Peak (1M)'];
  et.append(el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { class: i ? '' : 'l', text: h })), el('th', { text: '1M before' }), ...H.map(h => el('th', { text: h })))));
  for (const e of eps) tb.append(el('tr', { class: 'row' }, el('td', { class: 'l', text: nice(e.t) }),
    ...(R.ratio ? [el('td', { class: 'num', text: fmtNum(e.lvl, 2) }), el('td', { class: 'num', text: fmtNum(e.deep, 2) }), el('td', { class: 'num', text: fmtNum(e.vix, 1) })]
      : [el('td', { class: 'num', text: fmtNum(e.vix, 1) }), el('td', { class: 'num', text: fmtNum(e.peak, 1) })]),
    el('td', { class: evtCls(e.pre), text: evtPc(e.pre) }), ...e.r.map(v => el('td', { class: evtCls(v), text: evtPc(v) }))));
  et.append(tb);
  b.append(el('div', { class: 'table-wrap' }, st), el('div', { class: 'table-wrap', style: 'margin-top:10px' }, et)); capRows(tb, 'evt_' + trig + mk, 10);
  const lv = R.kind === 'move' ? 'MOVE' : 'VIX';
  c.csv = [[heads[0], ...(R.ratio ? ['VIX3M / VIX', 'Lowest within a month', 'VIX'] : [lv, `Peak ${lv} within a month`]), '1M before %', ...H.map(h => h + ' %')],
    ...eps.map(e => [iso(e.t), ...(R.ratio ? [e.lvl.toFixed(3), e.deep.toFixed(3), e.vix] : [e.vix, e.peak]), e.pre == null ? '' : e.pre.toFixed(2), ...e.r.map(v => v == null ? '' : v.toFixed(2))]),
    [], ['Median', ...(R.ratio ? ['', '', ''] : ['', '']), ...sum.med.map(v => v == null ? '' : v.toFixed(2))], ['All days: median', ...(R.ratio ? ['', '', ''] : ['', '']), ...sum.allMed.map(v => v == null ? '' : v.toFixed(2))]];
  const y = sum.up[4], v = asOf(R.kind === 'move' ? EVT.MOVE : EVT.VIX, Infinity), lastEp = eps[0], rr = R.ratio ? { v: R.V.v[R.V.v.length - 1], t: R.V.t[R.V.t.length - 1] } : null;
  const what = R.ratio ? `the VIX curve first inverted past ${fmtNum(R.thr, 2)} (VIX 3M ÷ VIX)` : R.kind === 'move' ? `the MOVE index first closed above ${R.thr}` : `VIX first closed above ${R.thr}`;
  const before = sum.pre[0] != null ? ` In the month before, the ${name} had moved a median ${evtPc(sum.pre[0])}: much of the damage comes with the spike, not after it.` : '';
  setNote(c, `${y ? `A year after ${what}, the ${name} was higher ${y[0]} of ${y[1]} times (median ${evtPc(sum.med[4])}, against ${evtPc(sum.allMed[4])} for all days); a month after, ${sum.up[1] ? `${sum.up[1][0]} of ${sum.up[1][1]}` : '–'} times (median ${evtPc(sum.med[1])}).` : `The ${name}'s record after ${what}.`} `
    + `${rr ? `VIX 3M ÷ VIX is ${fmtNum(rr.v, 2)} (${nice(rr.t)}; below 1 = inverted); ` : ''}${lv} is ${fmtNum(v.v, 1)} (${nice(v.t)}); the latest episode began ${nice(lastEp.t)}.${before} `
    + (eps.length < 10 ? `Only ${eps.length} episodes: a thin sample. ` : '')
    + (R.kind === 'move' ? 'The MOVE index is the implied volatility of US Treasury options: when bond volatility spikes, financing and risk budgets tighten for every asset. ' : '')
    + (R.ratio ? 'Normally the 3-month VIX sits above spot VIX (calm now, more uncertainty further out); an inverted curve means near-term fear is higher than the market expects three months out, which has tended to mark stress peaks. ' : '')
    + `An episode starts on the first close past the level after at least three months (63 trading days) without one, so a single sell-off counts once. Returns run from the market's close on or before that day (for Asian markets the US close comes after theirs, so their "1D" is the first session that could react). `
    + 'Prices in local currency without dividends; months are 21 trading days. Few episodes and very different causes: a guide to the range of outcomes, not a forecast.');
  setSource(c, `${R.kind === 'move' ? EVT.MOVE.source : EVT.VIX.source}${R.ratio ? '; ' + EVT.VIX3M.source : ''}; ${R.M.source}; calculated`);
}
function renderEvtBars(c) {
  if (evtWait(c)) return;
  const trig = state.evtThr, mk = state.evtMkt, name = (EVT_MKTS.find(x => x[0] === mk) || [, mk])[1], R = vixEvents(trig, mk), lab = evtLab(trig);
  if (!R || !R.eps.length) return setEmpty(c, 'No episodes.');
  const o = baseOpt(), H = ['1M before', ...EVT_H.map(h => h[0])], med = [R.sum.pre[0], ...R.sum.med], allMed = [R.sum.allMed[1], ...R.sum.allMed];
  o.xAxis = { type: 'category', data: H, axisLabel: { color: tok('--muted'), fontSize: 11 }, axisTick: { show: false } };
  o.yAxis = valAxis(v => fmtNum(v, 0) + '%');
  o.series = [{ name: `${lab}: median`, type: 'bar', data: med, itemStyle: { color: tok('--s1') }, barGap: '10%' },
    { name: 'All days: median', type: 'bar', data: allMed, itemStyle: { color: hexA(tok('--muted'), 0.55) } }];
  o.legend.show = true; o.grid.top = 34; o.tooltip = { ...o.tooltip, trigger: 'axis', valueFormatter: v => evtPc(v) };
  inst(c).setOption(o, true);
  c.csv = [['Horizon', `${lab}: median %`, 'All days: median %'], ...H.map((h, i) => [h, med[i] == null ? '' : med[i].toFixed(2), allMed[i] == null ? '' : allMed[i].toFixed(2)])];
  setNote(c, `Median ${name} return in the month before ${lab} (first time in three months) and over the horizons after it, against the median for any day since ${new Date(Math.max(R.M.t[0], R.V.t[0])).getUTCFullYear()}. Bars above the grey ones after the trigger mean buying into the stress did better than usual.`);
  setSource(c, `${R.kind === 'move' ? EVT.MOVE.source : EVT.VIX.source}${R.ratio ? '; ' + EVT.VIX3M.source : ''}; ${R.M.source}; calculated`);
}
SUBTABS.posvol.push(['After VIX spikes', ['evt_table', 'evt_bars', 'evt_move']]);   // added last so existing bookmarks keep their place
EXTRA_RENDER.posvol = [...(EXTRA_RENDER.posvol || []), 'evt_table', 'evt_bars', 'evt_move'];
function buildVixEvents() {
  const g = $('#pvGrid') || cards.vol_ts.root.parentElement;
  const segs = { seg: { key: 'evtThr', select: true, label: 'Trigger', prefix: 'When', options: EVT_TRIG, onchange: () => { cards.evt_table.render(); cards.evt_bars.render(); } },
    seg2: { key: 'evtMkt', select: true, label: 'Market', options: EVT_MKTS, onchange: () => { cards.evt_table.render(); cards.evt_bars.render(); } } };
  makeCard(g, { key: 'evt_table', title: 'After a volatility spike', wide: true, range: false, ...segs, render: renderEvtTable });
  makeCard(g, { key: 'evt_bars', title: 'Median return around a spike', range: false, render: renderEvtBars });
  makeCard(g, { key: 'evt_move', title: 'MOVE vs the S&P 500', defaultRange: 'MAX', earliest: Date.UTC(2002, 0, 1), render: renderEvtMove });
  for (const k of ['evt_table']) { const r = cards[k].root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
}

function evtWeekly(s) {   // the last close of each week (Friday or earlier)
  const t = [], v = []; let wk = null;
  for (let i = 0; i < s.t.length; i++) { const w = Math.floor((s.t[i] / DAY + 3) / 7); if (w === wk) { t[t.length - 1] = s.t[i]; v[v.length - 1] = s.v[i]; } else { wk = w; t.push(s.t[i]); v.push(s.v[i]); } }
  return { t, v };
}
function renderEvtMove(c) {   // Design plan 3, Step 8: rate volatility and equities move together in the same week
  if (evtWait(c)) return;
  if (!EVT.MOVE || !EVT.SPX) return setEmpty(c, 'MOVE history arrives with the next data run.');
  const M = evtWeekly(EVT.MOVE), P = evtWeekly(EVT.SPX), pm = new Map(P.t.map((t, i) => [Math.floor((t / DAY + 3) / 7), P.v[i]]));
  const rows = []; for (let i = 1; i < M.t.length; i++) { const a = pm.get(Math.floor((M.t[i] / DAY + 3) / 7)), b = pm.get(Math.floor((M.t[i - 1] / DAY + 3) / 7)); if (a && b) rows.push([M.t[i], M.v[i] - M.v[i - 1], (a / b - 1) * 100]); }
  const roll = { id: 'EV_MOVE_SPX_CORR', label: 'MOVE vs S&P 500, rolling 1-year correlation', t: [], v: [] };
  for (let i = 51; i < rows.length; i++) { const w = rows.slice(i - 51, i + 1); roll.t.push(rows[i][0]); roll.v.push(pearson(w.map(x => x[1]), w.map(x => x[2]))); }
  drawLines(c, [{ name: 'Rolling 52-week correlation of weekly changes', data: pts(roll, state.from, state.to) }], { fmt: v => (v < 0 ? '−' : '') + fmtNum(Math.abs(v), 2), axisFmt: v => fmtNum(v, 1), zero: true, endLabels: false });
  const all = rows.length > 30 ? pearson(rows.map(x => x[1]), rows.map(x => x[2])) : null, cut = addMonths(rows[rows.length - 1][0], -36), r3 = rows.filter(x => x[0] >= cut);
  const last3 = r3.length > 30 ? pearson(r3.map(x => x[1]), r3.map(x => x[2])) : null, f = v => (v < 0 ? '−' : '') + fmtNum(Math.abs(v), 2), y0 = new Date(rows[0][0]).getUTCFullYear();
  setNote(c, `Since ${y0} weekly changes in the MOVE and weekly S&P 500 returns have a correlation of ${f(all)}; over the last three years ${f(last3)}. Below zero = in weeks when bond volatility jumps, equities tend to fall in the same week.`
    + ' The line is the correlation over the 52 weeks to each date. MOVE in index points, the S&P 500 in % (price only).');
  setSource(c, `${EVT.MOVE.source}; ${EVT.SPX.source}; calculated`);
}

// ------------------------------------------------------------------ PMIs and business surveys (owner's request, 24 Nov 2026)
// Regime & Leading → PMIs & surveys. Free PMIs exist for the US (ISM, via the OECD) and China (the NBS official PMI, via the
// OECD as a balance: PMI = 50 + balance / 2, exact). S&P Global's PMIs (HCOB euro area, UK, au Jibun Bank Japan, Korea,
// Taiwan, India, Malaysia, ASEAN, Caixin/RatingDog China) are licensed and are not republished on this public site; each
// economy shows its official survey instead. Rows: [side, economy, id, survey, kind, [tab, sub]]; kind 'pmi' (50 = no
// change), 'bal' (% balance: compare with its own past) or 'di' (Tankan diffusion index).
const PMI_ROWS = [
  ['m', 'US', 'ISM_PMI', 'ISM manufacturing PMI', 'pmi', ['us', 'ISM']],
  ['m', 'China', 'CN_PMI', 'NBS official manufacturing PMI', 'pmi', ['cn', 'Economy']],
  ['m', 'Euro area', 'BTS_IND_EA20', 'EC industrial confidence', 'bal', ['europe', 'Economy']],
  ['m', 'Germany', 'DE_BCI', 'EC industrial confidence', 'bal', ['de', 'Economy']],
  ['m', 'France', 'FR_BCI', 'EC industrial confidence', 'bal', ['fr', 'Economy']],
  ['m', 'Italy', 'IT_BCI', 'EC industrial confidence', 'bal', ['it', 'Economy']],
  ['m', 'Spain', 'ES_BCI', 'EC industrial confidence', 'bal', ['es', 'Economy']],
  ['m', 'UK', 'UK_BCI', 'Manufacturing confidence (OECD)', 'bal', ['uk', 'Economy']],
  ['m', 'Korea', 'KR_BCI', 'Manufacturing confidence (OECD)', 'bal', ['kr', 'Economy']],
  ['m', 'Japan', 'JP_TANKAN_LM', 'BoJ Tankan, large manufacturers (Q)', 'di', ['japan', 'Economy']],
  ['m', 'Singapore', 'SG_BEXP_MFG', 'Manufacturers’ 6-month outlook (Q)', 'bal', ['sg', 'Economy']],
  ['s', 'Euro area', 'BTS_SVC_EA20', 'EC services confidence', 'bal', ['europe', 'Economy']],
  ['s', 'Germany', 'BTS_SVC_DEU', 'EC services confidence', 'bal', ['europe', 'Economy']],
  ['s', 'France', 'BTS_SVC_FRA', 'EC services confidence', 'bal', ['europe', 'Economy']],
  ['s', 'Italy', 'BTS_SVC_ITA', 'EC services confidence', 'bal', ['europe', 'Economy']],
  ['s', 'Singapore', 'SG_BEXP_SVC', 'Services 6-month outlook (Q)', 'bal', ['sg', 'Economy']],
];
const PMI_TOK = { US: '--s1', 'Euro area': '--s5', Germany: '--s10', France: '--s3', Italy: '--s8', Spain: '--s7', UK: '--s7',
  China: COUNTRY_TOK.CN, Korea: COUNTRY_TOK.KR, Japan: COUNTRY_TOK.JP, Singapore: COUNTRY_TOK.SG };
const PMI_FROM = Date.UTC(2005, 0, 1);
const PMI_SRC = 'ISM and NBS PMIs via OECD (business tendency national indicators; PMI = 50 + balance / 2); European Commission business surveys via OECD; '
  + 'OECD national indicators (UK, Korea); Bank of Japan (Tankan); SingStat (business expectations)';
function pmiPrep() { ismPrep(); cnPmiPrep(); }
function pmiNorm(id) {   // mean and spread since 2005, the yardstick for "normal"
  const s = S[id], v = []; for (let i = 0; i < s.t.length; i++) if (s.t[i] >= PMI_FROM) v.push(s.v[i]);
  if (v.length < 12) return null; const m = v.reduce((a, b) => a + b, 0) / v.length, sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
  return sd > 0 ? { m, sd } : null;
}
function pmiStat(r) {
  const [, , id, , kind] = r; if (!has(id)) return null;
  const s = S[id], a = asOf(s, state.latest); if (!a) return null;
  const prev = a.i > 0 ? s.v[a.i - 1] : null, ch = prev == null ? null : a.v - prev, n = pmiNorm(id), z = n ? (a.v - n.m) / n.sd : null;
  const pc = pctile(s, a.t, PMI_FROM), q = /^(JP_TANKAN|SG_BEXP)/.test(id);
  const up = ch != null && ch > 0.05, dn = ch != null && ch < -0.05, mv = up ? ' · rising' : dn ? ' · falling' : '';
  let short, good;
  if (kind === 'pmi') { good = a.v >= 50; short = (good ? 'Expanding' : 'Contracting') + mv; }
  else { good = z != null && z >= 0; short = (z == null ? '–' : z >= 0.25 ? 'Above normal' : z <= -0.25 ? 'Below normal' : 'Near normal') + mv; }
  const near = kind !== 'pmi' && z != null && Math.abs(z) < 0.25;
  const tk = near ? '--warning' : good ? (dn ? '--warning' : '--good') : (up ? '--warning' : '--critical');
  return { a, ch, z, pc: pc ? pc.p : null, short, tk, q };
}
const pmiVal = (kind, v) => kind === 'pmi' ? fmtNum(v, 1) : (v > 0 ? '+' : v < 0 ? '−' : '') + fmtNum(Math.abs(v), kind === 'di' ? 0 : 1);
function renderPmiTable(c) {
  pmiPrep();
  const b = htmlBody(c), rows = PMI_ROWS.map(r => ({ r, st: pmiStat(r) })).filter(x => x.st);
  if (!rows.length) { b.append(el('div', { class: 'empty', text: 'Waiting for data.' })); return; }
  const heads = ['Economy', 'Survey', 'Latest', 'Change', 'vs history', 'Reading', 'Period'];
  const tbl = el('table', { class: 'perf watch' });
  tbl.append(el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i < 2 || i === 5 ? 'l' : '' })))));
  const tb = el('tbody');
  for (const side of ['m', 's']) {
    const R = rows.filter(x => x.r[0] === side); if (!R.length) continue;
    tb.append(el('tr', {}, el('td', { class: 'l muted small', colspan: heads.length, text: side === 'm' ? 'Manufacturing' : 'Services', style: 'font-weight:600;padding-top:10px' })));
    for (const { r, st } of R) {
      const [, nm, id, sv, kind, go] = r;
      tb.append(el('tr', { class: 'row', title: `Open ${nm}`, style: 'cursor:pointer', onclick: () => goSub(go[0], go[1]) },
        el('td', { class: 'l', text: nm }), el('td', { class: 'l muted', text: sv }), el('td', { class: 'num', text: pmiVal(kind, st.a.v) }),
        el('td', { class: 'num', text: st.ch == null ? '–' : sign(st.ch) + fmtNum(Math.abs(st.ch), kind === 'di' ? 0 : 1) }),
        el('td', { class: 'num', text: st.pc == null ? '–' : ordinal(st.pc) + ' pct' }),
        el('td', { class: 'l' }, el('span', { class: 'chip', style: `--st:${tok(st.tk)}` }, st.short)),
        el('td', { class: 'muted', text: st.q ? savLab('SAVQ_', st.a.t) : monthLab(st.a.t).replace(/ 20(\d\d)$/, ' $1') })));
    }
  }
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl));
  c.csv = [['Sector', ...heads, 'z-score vs 2005+'], ...rows.map(({ r, st }) => [r[0] === 'm' ? 'Manufacturing' : 'Services', r[1], r[3], st.a.v, st.ch == null ? '' : st.ch.toFixed(2),
    st.pc == null ? '' : st.pc.toFixed(0), st.short, iso(st.a.t), st.z == null ? '' : st.z.toFixed(2)])];
  const M = rows.filter(x => x.r[0] === 'm'), good = M.filter(x => x.st.tk === '--good').length, rising = rows.filter(x => x.st.ch > 0.05).length;
  const pm = rows.filter(x => x.r[4] === 'pmi').map(({ r, st }) => `${r[1]} ${fmtNum(st.a.v, 1)} (${st.a.v >= 50 ? 'expanding' : 'contracting'})`);
  setNote(c, `${pm.length ? pm.join(', ') + '. ' : ''}${good} of ${M.length} manufacturing surveys are above 50 or above normal and not falling; ${rising} of ${rows.length} surveys rose at the latest reading. `
    + 'PMIs: above 50 = more firms report growth than decline. The other surveys are balances (% of firms answering better minus worse) whose normal level differs by country, so “vs history” ranks each reading against its own record since 2005 (50th pct = typical). Click a row to open that economy. '
    + 'Why not a PMI everywhere: the PMIs for the euro area, UK, Japan, Korea, Taiwan, India, Malaysia, Australia and the private China PMI are S&P Global’s licensed data and cannot be republished on this public site; the official surveys here come from the same firms’ answers and move closely with them. Malaysia, Taiwan, India and Australia publish no free monthly business survey (Malaysia’s DOSM leading index is on Malaysia → Economy).');
  setSource(c, PMI_SRC);
}
function renderPmiChart(c) {
  pmiPrep();
  const v = state.pmiView;
  if (v === 'pmi') {
    const L = [['ISM_PMI', 'US ISM manufacturing PMI', 'US'], ['CN_PMI', 'China NBS manufacturing PMI', 'China']].filter(x => has(x[0]));
    if (!L.length) return setEmpty(c, 'Waiting for data.');
    drawLines(c, L.map(([id, nm, k]) => ({ name: nm, data: pts(S[id], state.from, state.to), color: tok(PMI_TOK[k]) })),
      { fmt: x => fmtNum(x, 1), axisFmt: x => fmtNum(x, 0), hlines: [{ y: 50, label: '50 = no change' }] });
    c.subEl.textContent = 'The two free official PMIs: above 50 = expanding.';
    const t = L.map(([id, nm]) => { const a = asOf(S[id], state.to), b = a ? asOf(S[id], addMonths(a.t, -3)) : null;
      return a ? `${nm.replace(' manufacturing PMI', '')} ${fmtNum(a.v, 1)} (${monthLab(a.t)}${b ? `; ${sign(a.v - b.v)}${fmtNum(Math.abs(a.v - b.v), 1)} over 3 months` : ''})` : ''; }).filter(Boolean);
    setNote(c, t.join('; ') + '. China’s official PMI covers about 3,000 firms, weighted to large state companies; the ISM covers about 400 US manufacturers.');
    return setSource(c, 'ISM and NBS PMIs via OECD (business tendency national indicators; PMI = 50 + balance / 2)');
  }
  const R = PMI_ROWS.filter(r => r[0] === v && has(r[2]) && !(v === 'm' && ['France', 'Italy', 'Spain'].includes(r[1])));
  if (!R.length) return setEmpty(c, 'Waiting for data.');
  const L = R.map(r => { const n = pmiNorm(r[2]); if (!n) return null; const p = pts(S[r[2]], state.from, state.to);
    return { name: r[1], data: p.map(([t, x]) => [t, (x - n.m) / n.sd]), color: tok(PMI_TOK[r[1]] || '--s1') }; }).filter(Boolean);
  drawLines(c, L, { fmt: x => sign(x) + fmtNum(Math.abs(x), 2) + ' sd', axisFmt: x => fmtNum(x, 1), hlines: [{ y: 0, label: 'average' }], endLabels: false });
  c.subEl.textContent = `${v === 'm' ? 'Manufacturing' : 'Services'} surveys on one scale: standard deviations from each survey’s own 2005–today average.`;
  const now = L.map(x => [x.name, x.data.length ? x.data[x.data.length - 1][1] : null]).filter(x => x[1] != null).sort((a, b) => b[1] - a[1]);
  setNote(c, `Strongest now: ${now.slice(0, 2).map(x => `${x[0]} (${sign(x[1])}${fmtNum(Math.abs(x[1]), 1)} sd)`).join(', ')}; weakest: ${now.slice(-2).reverse().map(x => `${x[0]} (${sign(x[1])}${fmtNum(Math.abs(x[1]), 1)} sd)`).join(', ')}. `
    + 'Each survey is scaled against its own history, so a reading of +1 means as unusually strong for that economy as +1 elsewhere. Japan and Singapore are quarterly.' + (v === 'm' ? ' France, Italy and Spain are in the table.' : ''));
  setSource(c, PMI_SRC);
}
function pmiTiles(box, tile) {
  pmiPrep();
  const one = (lab, id) => { const r = PMI_ROWS.find(x => x[2] === id); const st = r && pmiStat(r); if (!st) return;
    tile(lab, pmiVal(r[4], st.a.v), st.ch == null ? '' : `${sign(st.ch)}${fmtNum(Math.abs(st.ch), 1)} · ${st.short.replace(/ · .*/, '').toLowerCase()}`, monthLab(st.a.t)); };
  one('US ISM PMI', 'ISM_PMI'); one('China PMI', 'CN_PMI'); one('Euro area industry', 'BTS_IND_EA20'); one('Euro area services', 'BTS_SVC_EA20');
  const all = PMI_ROWS.map(r => pmiStat(r)).filter(Boolean);
  if (all.length) tile('Surveys improving', `${all.filter(x => x.ch > 0.05).length} of ${all.length}`, 'rose at the latest reading', '');
}
SUBTABS.regime.push(['PMIs & surveys', ['pmi_table', 'pmi_chart'], 'Business']);   // added last so existing bookmarks keep their place
Object.assign(TILE_SETS.regime, { 'PMIs & surveys': ['US ISM PMI', 'China PMI', 'Euro area industry', 'Euro area services', 'Surveys improving'] });
EXTRA_HOOKS.regime.push(() => { if (ldSub('regime') === 'PMIs & surveys') ldTiles('#regKpis', pmiTiles); });
state.pmiView = 'pmi';
function buildPmi() {
  const g = $('#regGrid');
  makeCard(g, { key: 'pmi_table', title: 'PMIs and business surveys', wide: true, range: false, render: renderPmiTable });
  makeCard(g, { key: 'pmi_chart', title: 'Surveys over time', wide: true, defaultRange: '10Y',
    seg: { key: 'pmiView', options: [['pmi', 'US & China PMIs'], ['m', 'Manufacturing'], ['s', 'Services']] }, render: renderPmiChart });
}

// ------------------------------------------------------------------ Review of 22 Dec 2026: the Fed's excess bond premium (Stress → Credit cycle)
// The part of US corporate bond spreads that expected defaults do not explain, published monthly by the Federal Reserve Board. The lead is
// the dashboard's own test, live; the recession odds are the Fed staff model's own published figure beside the New York Fed's curve model.
state.ccEbp = 'jobs'; state.ccEbpLead = '1';
function renderCcEbp(c) {
  if (ldWait(c)) return; if (!has('EBP', 'EBP_PROB')) return setEmpty(c, 'Waiting for data.');
  const odds = state.ccEbp === 'odds', a = asOf(S.EBP, state.latest), b = asOf(S.EBP, addMonths(a.t, -3)), p = asOf(S.EBP_PROB, state.latest), p3 = asOf(S.EBP_PROB, addMonths(a.t, -3));
  if (c.seg2El) c.seg2El.hidden = odds;
  const now = `${sign(a.v)}${fmtNum(Math.abs(a.v), 2)}pp in ${monthLab(a.t)}, from ${sign(b.v)}${fmtNum(Math.abs(b.v), 2)}pp three months earlier; the Fed staff model puts the odds of a recession starting within 12 months at ${fmtNum(p.v, 0)}% (${fmtNum(p3.v, 0)}% then).`;
  const what = 'The excess bond premium is the part of corporate bond spreads that expected defaults do not explain: how willing investors are to hold credit risk. Above zero = more reluctant than usual.';
  if (odds) {
    const L = [{ name: 'From the excess bond premium (Fed)', data: pts(S.EBP_PROB, state.from, state.to) }]; if (has('REC_PROB_NYF')) L.push({ name: 'From the yield curve (NY Fed)', data: pts(S.REC_PROB_NYF, state.from, state.to) });
    drawLines(c, L, { fmt: v => fmtNum(v, 0) + '%', axisFmt: v => fmtNum(v, 0) + '%', areas: recessionAreas(state.from, state.to), endLabels: false });
    setNote(c, `${now} ${what} Two models, two inputs: credit and the yield curve. Grey = US recessions. Both also rose at times without a recession.`);
  } else {
    const st = ldLeadPair(c, ['EBP', 'level', 'Excess bond premium, pp'], ['PAYEMS', 'yoy', 'Payrolls, % YoY'], state.ccEbpLead === '1', now, { fmtA: v => sign(v) + fmtNum(Math.abs(v), 2), axisA: v => fmtNum(v, 1) }, what);
    ldLeadLabel(c, st);
  }
  setSource(c, 'Federal Reserve Board, excess bond premium (monthly update)' + (odds ? '; NY Fed via FRED' : '; BLS via FRED'));
}

// ------------------------------------------------------------------ Review of 22 Dec 2026: inflation nowcasts (US → Economy → Inflation)
// The Cleveland Fed's own daily estimates of the inflation figures not yet published. The usual miss is worked out here from its record.
const NC_LINES = [['CPI', 'CPI'], ['CORE', 'Core CPI'], ['PCE', 'PCE prices'], ['CPCE', 'Core PCE prices']];
function renderInfNow(c) {
  if (ldWait(c)) return; if (!has('NC_CORE_M', 'NCA_CORE_M', 'NC_CORE_Y')) return setEmpty(c, 'Waiting for data.');
  const b = htmlBody(c), tb = el('tbody'), heads = ['', 'Last published', 'Next release', 'The one after', 'Usual miss', 'Repeating last month'];
  const csv = [['Measure', 'Month', 'Kind', '% on the month', '% on a year']], pm = v => sign(v) + fmtNum(Math.abs(v), 2) + '%', at = (id, t) => { const x = has(id) ? asOf(S[id], t) : null; return x && x.t === t ? x.v : null; };
  const cell = (kind, id, t) => { const m = at(`${kind}_${id}_M`, t), y = at(`${kind}_${id}_Y`, t); if (m == null) return el('td', { class: 'num muted', text: '–', title: 'No nowcast yet for that month' });
    csv.push([id, monthLab(t), kind === 'NC' ? 'nowcast' : 'as first published', m, y]);
    return el('td', { class: 'num' }, el('b', { text: pm(m) }), y == null ? '' : ` · ${fmtNum(y, 1)}% YoY`, el('span', { class: 'muted small', text: ` ${MONTHS[new Date(t).getUTCMonth()]}` })); };
  const miss = {};
  for (const [id, name] of NC_LINES) {
    if (!has(`NC_${id}_M`, `NCA_${id}_M`)) continue;
    const A = S[`NCA_${id}_M`], last = A.t[A.t.length - 1], E = [], R = [];
    for (let i = Math.max(1, A.t.length - 24); i < A.t.length; i++) { const n = at(`NC_${id}_M`, A.t[i]); if (n == null) continue; E.push(Math.abs(n - A.v[i])); if (addMonths(A.t[i], -1) === A.t[i - 1]) R.push(Math.abs(A.v[i] - A.v[i - 1])); }
    const mean = x => x.length ? x.reduce((p, q) => p + q, 0) / x.length : null; miss[id] = [mean(E), mean(R), E.length];
    tb.append(el('tr', { class: 'row' }, el('td', { class: 'l', text: name }), cell('NCA', id, last), cell('NC', id, addMonths(last, 1)), cell('NC', id, addMonths(last, 2)),
      el('td', { class: 'num', text: miss[id][0] == null ? '–' : '±' + fmtNum(miss[id][0], 2), title: `Average gap between the last nowcast and the figure first published, ${E.length} latest releases, percentage points on the month` }),
      el('td', { class: 'num muted', text: miss[id][1] == null ? '–' : '±' + fmtNum(miss[id][1], 2), title: 'The same gap if the month before is simply repeated' })));
  }
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table' }, el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i ? '' : 'l' })))), tb)));
  c.csv = csv;
  const nx = ['cpi', 'pce'].map(k => { const d = ipNext(k); return d ? `${k.toUpperCase()} ${d}` : null; }).filter(Boolean), m = LEADS._meta && LEADS._meta.nowcast, k = miss.CORE, L = S.NCA_CORE_M, t = addMonths(L.t[L.t.length - 1], 1), v = at('NC_CORE_M', t);
  setNote(c, `${v == null ? '' : `The Cleveland Fed’s model puts core CPI for ${monthLab(t)} at ${pm(v)} on the month. `}${nx.length ? `Next releases: ${nx.join('; ')}. ` : ''}Each figure is the Cleveland Fed’s own estimate${m && m.asof ? ` as of ${nice(dayMs(m.asof))}` : ''}, updated each working day from oil and petrol prices and the inflation data already out; core figures barely move between releases. `
    + (k && k[0] != null && k[1] != null ? `Over the last ${k[2]} core CPI releases it missed by ${fmtNum(k[0], 2)} points on average, against ${fmtNum(k[1], 2)} for repeating the month before. ` : '') + '“Last published” is the figure as first released, so it can differ from the revised one on other cards.');
  setSource(c, 'Federal Reserve Bank of Cleveland, inflation nowcasting');
}

// ------------------------------------------------------------------ 23 Dec 2026: CPI surprises (US → Economy → Inflation)
// Surprise = CPI as first published less the Cleveland Fed's last estimate, points on the month; the move is each market's own on the day it
// came out (that day's close against the day before). All of it worked out here. A month is left out when the month before was never
// published (November 2025), and so is a market closed that day. IS_CUT, IS_FROM and the "Clear" rule are printed in the note: change both together.
const IS_ROWS = [['UST2Y', '2-year Treasury yield', 'bp'], ['UST10Y', '10-year Treasury yield', 'bp'], ['REAL10Y', '10-year real yield', 'bp'], ['DXY', 'US dollar (DXY)', '%'], ['GOLD', 'Gold', '%'], ['SPX', 'S&P 500', '%']];
const IS_CUT = 0.05, IS_FROM = Date.UTC(2021, 0, 1), IS_T = 2.5, IS_HALF = 0.2, IS_MOST = 60;
state.isMeas = 'CORE'; state.isView = 'table';
function isDays(m) {   // [release day, surprise, month] for every CPI release on file
  const D = (LEADS && LEADS._meta && LEADS._meta.nowcast || {}).cpi_days; if (!D || !has(`NC_${m}_M`, `NCA_${m}_M`)) return [];
  const N = new Map(S[`NC_${m}_M`].t.map((t, i) => [t, S[`NC_${m}_M`].v[i]])), A = S[`NCA_${m}_M`], out = [];
  A.t.forEach((t, i) => { const d = D[iso(t).slice(0, 7)]; if (!d || !N.has(t) || (i && A.t[i - 1] !== addMonths(t, -1))) return; out.push([Date.parse(d + 'T00:00:00Z'), A.v[i] - N.get(t), t]); });
  return out;
}
function isMove(id, unit, d, later = 0) {   // the change on day d, or over the `later` trading days after it
  const s = S[id], a = asOf(s, d); if (!a || a.t !== d || a.i < 1 || a.i + later >= s.t.length) return null;
  const [p, q] = later ? [a.i, a.i + later] : [a.i - 1, a.i];
  return unit === 'bp' ? (s.v[q] - s.v[p]) * 100 : futWin(id, s, { t: s.t[p], v: s.v[p] }, { t: s.t[q], v: s.v[q] }).v;
}
function isLink(P) {   // correlation and its t-statistic (no slope: three large misses of spring 2021 that markets ignored would bend it)
  const n = P.length; if (n < 12) return null; const mx = aucMean(P.map(p => p[0])), my = aucMean(P.map(p => p[1]));
  let xy = 0, xx = 0, yy = 0; for (const [x, y] of P) { xy += (x - mx) * (y - my); xx += (x - mx) ** 2; yy += (y - my) ** 2; }
  const r = xy / Math.sqrt(xx * yy); return { r, n, t: r * Math.sqrt((n - 2) / (1 - r * r)) };
}
function isStats(id, unit, m) {
  const all = isDays(m).map(([d, s, t]) => [s, isMove(id, unit, d), d, t]).filter(p => p[1] != null), now = all.filter(p => p[2] >= IS_FROM), h = Math.floor(now.length / 2);
  const L = isLink(now), a = isLink(now.slice(0, h)), b = isLink(now.slice(h)), med = X => X.length ? X.slice().sort((p, q) => p - q)[X.length >> 1] / 2 + X.slice().sort((p, q) => p - q)[(X.length - 1) >> 1] / 2 : null;
  const box = f => { const X = now.filter(p => f(p[0])).map(p => p[1]); return { n: X.length, med: med(X), up: X.length ? X.filter(x => x > 0).length / X.length * 100 : null }; };
  const clear = !!(L && a && b && Math.abs(L.t) >= IS_T && Math.sign(a.r) === Math.sign(b.r) && Math.min(Math.abs(a.r), Math.abs(b.r)) >= IS_HALF);
  return { all, now, L, old: isLink(all.filter(p => p[2] < IS_FROM)), clear, hot: box(x => x >= IS_CUT), mid: box(x => Math.abs(x) < IS_CUT), cool: box(x => x <= -IS_CUT),
    later: isLink(now.map(p => [p[0], isMove(id, unit, p[2], 21)]).filter(p => p[1] != null)) };
}
function renderInfSurp(c) {
  if (ldWait(c)) return; const m = state.isMeas, D = isDays(m), name = m === 'CORE' ? 'core CPI' : 'headline CPI';
  if (D.length < 60) return setEmpty(c, 'The CPI release days arrive with the next data refresh.');
  const mv = (v, u) => v == null ? '–' : u === 'bp' ? `${sign(Math.round(v * 10))}${fmtNum(Math.abs(v), 1)}bp` : `${sign(Math.round(v * 100))}${fmtNum(Math.abs(v), 2)}%`, z2 = v => (Math.round(v * 100) ? sign(v) : '') + fmtNum(Math.abs(v), 2);
  const R = IS_ROWS.filter(r => has(r[0])).map(([id, lab, u]) => ({ id, lab, u, ...isStats(id, u, m) })), last = D[D.length - 1], n0 = D.filter(x => x[0] >= IS_FROM), y0 = new Date(IS_FROM).getUTCFullYear();
  const list = L => L.length > 1 ? L.slice(0, -1).join(', ') + ' and ' + L[L.length - 1] : L[0], low = r => ({ UST2Y: 'the 2-year yield', UST10Y: 'the 10-year yield', REAL10Y: 'the real yield', DXY: 'the dollar', GOLD: 'gold', SPX: 'the S&P 500' })[r.id];
  const word = Math.abs(last[1]) < IS_CUT ? 'in line with' : last[1] > 0 ? 'hotter than' : 'cooler than', src = 'Federal Reserve Bank of Cleveland, inflation nowcasting; US Treasury; Yahoo Finance';
  c.subEl.textContent = `Last: ${monthLab(last[2])}, out ${dShort(last[0])}, ${z2(last[1])} point`;
  const defs = `Surprise = ${name} as first published less the Cleveland Fed’s last estimate before it, in points on the month: a model’s estimate, not the economists’ forecasts that markets trade on (those are licensed), so the two can differ. Hotter or cooler = by ${IS_CUT} point or more. `;
  const rule = `“Mostly” = on at least ${IS_MOST}% of those days. “Clear” = a t-statistic of ${IS_T} or more since ${y0}, and a correlation of at least ${IS_HALF} the same way in each half of that time. ${y0} was picked after looking at the record: that is when inflation began to drive markets. `;
  const end = `Other news on the day counts too. November 2025 is left out: October’s CPI was never published, so there was no change on the month. A record of past days, not a forecast.`;
  setAsOf(c, last[0], 'd', true);
  if (state.isView !== 'table') {
    const r = R.find(x => x.id === state.isView); if (!r) return setEmpty(c, 'Waiting for data.');
    c.chartEl.hidden = false; c.emptyEl.hidden = true; const w = c.root.querySelector('.html-body'); if (w) w.hidden = true;
    const old = r.all.filter(p => p[2] < IS_FROM), now = r.now.slice(0, -1), end1 = r.now.slice(-1), xs = r.now.map(p => p[0]), x0 = Math.min(...xs), x1 = Math.max(...xs), o = baseOpt();
    const dots = (nm, P, col, size) => ({ name: nm, type: 'scatter', symbolSize: size, data: P.map(p => ({ value: [p[0], p[1]], p })), itemStyle: { color: col } });
    o.tooltip = { ...o.tooltip, trigger: 'item', formatter: q => q.data && q.data.p ? `${esc(monthLab(q.data.p[3]))} CPI, out ${nice(q.data.p[2])}<br>surprise ${z2(q.data.p[0])} point → ${esc(r.lab)} ${mv(q.data.p[1], r.u)}` : '' };
    o.grid = { left: 8, right: 24, top: 34, bottom: 30, containLabel: true };
    o.xAxis = { type: 'value', name: `${name} less the estimate, points on the month`, nameLocation: 'middle', nameGap: 26, nameTextStyle: { color: tok('--muted'), fontSize: 11 }, axisLabel: { color: tok('--muted'), fontSize: 11, formatter: v => z2(v) }, splitLine: { show: false } };
    o.yAxis = valAxis(v => r.u === 'bp' ? fmtNum(v, 0) + 'bp' : fmtNum(v, 1) + '%', {});
    o.series = [dots(`To ${y0 - 1}`, old, hexA(tok('--muted'), 0.45), 6), dots(`Since ${y0}`, now, tok('--s1'), 8), dots(`Latest: ${monthLab(last[2])}`, end1, tok('--s2'), 13)];
    const med = [[r.cool, x0, -IS_CUT], [r.mid, -IS_CUT, IS_CUT], [r.hot, IS_CUT, x1]].filter(g => g[0].med != null).flatMap(g => [[g[1], g[0].med], [g[2], g[0].med], [null, null]]);
    o.series.push({ name: 'Middle move: cooler, in line, hotter', type: 'line', showSymbol: false, silent: true, connectNulls: false, data: med, lineStyle: { color: tok('--ink'), width: 2 }, itemStyle: { color: tok('--ink') } });
    o.legend = { ...o.legend, show: true, data: o.series.map(x => x.name) };
    const ch = inst(c); ch.resize(); ch.setOption(o, true);
    c.csv = [['CPI month', 'Released', 'Surprise, points', `${r.lab}, ${r.u === 'bp' ? 'bp' : '%'} on the day`], ...r.all.map(p => [iso(p[3]).slice(0, 7), iso(p[2]).slice(0, 10), p[0].toFixed(3), p[1].toFixed(3)])];
    setNote(c, `Since ${y0} the middle move of ${low(r)} on the day was ${mv(r.hot.med, r.u)} after a hotter ${name} (${r.hot.n} releases) and ${mv(r.cool.med, r.u)} after a cooler one (${r.cool.n}); the link is ${r.clear ? 'clear' : 'weak'} (correlation ${z2(r.L.r)}${r.old ? `; ${z2(r.old.r)} to ${y0 - 1}` : ''}). Each dot is one CPI release: how far it missed the estimate, and the move that day. ` + defs + rule + end);
    return setSource(c, src);
  }
  const b = htmlBody(c), tb = el('tbody'); b.hidden = false;
  c.csv = [['Market', 'Hotter: median move', 'Hotter: % of days up', 'In line: median', 'In line: % up', 'Cooler: median', 'Cooler: % up', `Correlation since ${y0}`, `Correlation to ${y0 - 1}`, 'Link', 'Releases']];
  const box = (x, u) => el('td', { class: 'num' }, el('span', { text: mv(x.med, u) }), el('span', { class: 'muted small', text: x.up == null ? '' : ` up ${fmtNum(x.up, 0)}%` }));
  for (const r of R) {
    if (!r.L) continue;
    c.csv.push([r.lab, ...[r.hot, r.mid, r.cool].flatMap(x => [x.med == null ? '' : x.med.toFixed(2), x.up == null ? '' : x.up.toFixed(0)]), r.L.r.toFixed(2), r.old ? r.old.r.toFixed(2) : '', r.clear ? 'Clear' : 'Weak', r.L.n]);
    tb.append(el('tr', { class: 'row' }, el('td', { class: 'l', text: r.lab }), box(r.hot, r.u), box(r.mid, r.u), box(r.cool, r.u), 
      el('td', { class: 'num', text: z2(r.L.r), title: `t-statistic ${fmtNum(r.L.t, 1)} over ${r.L.n} releases` }), el('td', { class: 'num muted', text: r.old ? z2(r.old.r) : '–' }), el('td', { class: 'l' }, r.clear ? el('b', { text: 'Clear' }) : el('span', { class: 'muted', text: 'Weak' }))));
  }
  const cnt = f => n0.filter(x => f(x[1])).length, H = [['Move on the day'], [`Hotter (${cnt(x => x >= IS_CUT)})`], [`In line (${cnt(x => Math.abs(x) < IS_CUT)})`], [`Cooler (${cnt(x => x <= -IS_CUT)})`], [`Correlation since ${y0}`], [`To ${y0 - 1}`, `The same correlation from ${monthLab(D[0][0])} to the end of ${y0 - 1}`], ['Link']];
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table' }, el('thead', {}, el('tr', {}, ...H.map((h, i) => el('th', { class: i && i < 6 ? '' : 'l', title: h[1] || '', text: h[0] })))), tb)));
  const ok = R.filter(r => r.clear), no = R.filter(r => !r.clear), late = R.filter(r => r.later && Math.abs(r.later.t) >= 2);
  const side = k => { const u = ok.filter(r => r.L.r * (k === 'hot' ? 1 : -1) > 0 && r[k].up >= IS_MOST), d = ok.filter(r => r.L.r * (k === 'hot' ? 1 : -1) < 0 && r[k].up <= 100 - IS_MOST);   // only the way the link points
    return [u.length ? `${list(u.map(low))} mostly rose` : '', d.length ? `${list(d.map(low))} mostly fell` : ''].filter(Boolean).join(' and '); }, sh = side('hot'), sc = side('cool'), cap = x => x[0].toUpperCase() + x.slice(1);
  const lead = [sh ? `after a hotter ${name} than the Cleveland Fed estimated, ${sh} that day` : '', sc ? `after a cooler ${sh ? 'one' : `${name} than the Cleveland Fed estimated`}, ${sc}${sh ? '' : ' that day; after a hotter one, no market moved one way often enough to say'}` : ''].filter(Boolean).join('; ');
  setNote(c, `${lead ? `Since ${y0}, ${lead}` : `Since ${y0} no market here has had a clear link to the ${name} surprise`}. ${no.length && lead ? `${cap(list(no.map(low)))} ${no.length > 1 ? 'have' : 'has'} shown no clear link. ` : ''}`
    + `${monthLab(last[2])}’s figure, out on ${dShort(last[0])}, was ${word} the estimate (${z2(last[1])} point). `
    + `The move came on the day: ${late.length ? `over the 21 trading days after, only ${list(late.map(low))} showed any link to the surprise` : 'over the 21 trading days after, none of them had any link to the surprise'}. Middle move of each group, with the share of days it rose, for the ${n0.length} releases since ${y0}. ` + defs + rule + end);
  setSource(c, src);
}

// ------------------------------------------------------------------ Review of 22 Dec 2026: Where the evidence disagrees (Strategist View → Mixed evidence)
// Six questions; for each, readings that are already on the dashboard, one mark each (1 = the first answer, −1 = the second, 0 = neither).
// A question is split when it has marks on both sides. A count of what the pages say: no score, no weight, no call. The rules are in the
// card's note (SPLIT_RULES): change both together. Each reading opens the page it comes from.
const SPLIT_RULES = 'Rules. US growth: growth momentum above or below zero; 60% or more, or 40% or fewer, of the tested US growth and jobs leads improving; GDPNow at 2.5% or more, or 1% or less. US inflation: inflation momentum; the same shares of the inflation leads; 10-year breakeven up or down 15bp in 3 months; the Cleveland Fed’s core CPI rate 0.1 point above or below the last one published. The Fed: what futures price; core PCE inflation at 2.5% or more, or 2% or less; unemployment down 0.2 or up 0.3 point in 12 months. US shares: the S&P 500 above its 200-day average with positive 12-1 month momentum, or below with negative; 60% or more, or 40% or fewer, of large caps above their 200-day average; the same shares of the market canaries. Credit and stress: stress composite below its 50th or at its 75th percentile; the excess bond premium down or up 0.15 point in 3 months; no more banks tightening than easing, or 20% net tightening; VIX curve normal or inverted; peak signposts at half their average at past peaks, or at that average. Outside the US: the shares of the global and Asian leads; of the other equity indices above their 200-day average; China’s official factory PMI at 50.5 or more, or 49.5 or less.';
function splitRows() {
  const T = state.latest, B = ldBoard(), out = [], cut = (v, hi, lo) => v == null ? null : v >= hi ? 1 : v <= lo ? -1 : 0, r1 = v => Math.round(v * 100) / 100;
  const q = (name, yes, no, L) => { L = L.filter(x => x && x.m != null); const up = L.filter(x => x.m > 0), dn = L.filter(x => x.m < 0); if (L.length > 1) out.push({ name, yes, no, up, dn, mid: L.filter(x => x.m === 0), split: Math.min(up.length, dn.length) }); };
  const R = (m, txt, ...go) => ({ m, txt, go });
  const leads = (g, lab) => { const k = ldCount(B, g); return k.n >= 3 ? R(cut(k.up / k.n, 0.6, 0.4), `${k.up} of ${k.n} ${lab}`, 'regime', 'Leading board') : null; };
  const val = (id, f) => { if (!has(id)) return null; const a = asOf(S[id], T); return a ? f(a) : null; }, ago = (id, t, m) => { const x = asOf(S[id], addMonths(t, -m)); return x ? x.v : null; };
  const quad = has('REG_QUAD') ? asOf(S.REG_QUAD, T) : null, rg = quad ? `, regime ${QUADS[quad.v].name}` : '';
  q('US growth', 'Stronger', 'Weaker', [val('REG_GM', a => R(Math.sign(a.v), `growth momentum ${zf(a.v)}${rg} (${monthLab(a.t)})`, 'regime', 'Regime now')), leads(['Growth', 'Jobs'], 'growth and jobs leads improving'),
    val('GDPNOW', a => R(cut(a.v, 2.5, 1), `GDPNow ${sign(a.v)}${fmtNum(Math.abs(a.v), 1)}%`, 'us', 'Growth & jobs'))]);
  q('US inflation', 'Rising', 'Easing', [val('REG_IM', a => R(Math.sign(a.v), `inflation momentum ${zf(a.v)} (${monthLab(a.t)})`, 'regime', 'Regime now')), leads(['Inflation'], 'inflation leads rising'),
    val('BE10Y', a => { const p = ago('BE10Y', a.t, 3); return p == null ? null : R(cut(r1(a.v - p), 0.15, -0.15), `10-year breakeven ${bp((a.v - p) * 100)} in 3 months`, 'fixed', 'Curves & yields'); }),
    val('NCA_CORE_Y', a => { const n = asOf(S.NC_CORE_Y, addMonths(a.t, 1)); return n && n.t > a.t ? R(cut(r1(n.v - a.v), 0.1, -0.1), `core CPI nowcast ${fmtNum(n.v, 1)}% after ${fmtNum(a.v, 1)}%`, 'us', 'Inflation') : null; })]);
  const f = typeof FP !== 'undefined' && FP ? fedRow() : null, pce = has('CORE_PCE') ? asOf(yoyOf('CORE_PCE'), T) : null;
  q('The Fed', 'Higher rates', 'Lower rates', [f && f.read !== '–' ? R(f.read === 'Hikes priced' ? 1 : f.read === 'Cuts priced' ? -1 : 0, f.gauge, 'cbwatch', 'Policy monitor') : null,
    pce ? R(cut(r1(pce.v), 2.5, 2), `core PCE inflation ${fmtNum(pce.v, 1)}% (${monthLab(pce.t)})`, 'us', 'Inflation') : null,
    val('UNRATE', a => { const p = ago('UNRATE', a.t, 12); return p == null ? null : R(cut(r1(p - a.v), 0.2, -0.3), `unemployment ${fmtNum(a.v, 1)}%, ${sign(a.v - p)}${fmtNum(Math.abs(a.v - p), 1)} in a year`, 'us', 'Growth & jobs'); })]);
  const tr = has('SPX') ? trendStats('SPX') : null, br = TICK ? breadth('US') : null, b2 = br && br.t.length ? asOf(brSer(br, 'a200'), T) : null;
  q('US shares', 'Firm', 'Weak', [tr && tr.mom != null ? R(tr.vs200 > 0 && tr.mom > 0 ? 1 : tr.vs200 < 0 && tr.mom < 0 ? -1 : 0, `S&P 500 ${fmtNum(Math.abs(tr.vs200), 1)}% ${tr.vs200 >= 0 ? 'above' : 'below'} its 200-day average`, 'markets', 'Breadth & trend') : null,
    b2 ? R(cut(b2.v, 60, 40), `${fmtNum(b2.v, 0)}% of large caps above theirs`, 'us', 'Equities') : null, leads(['Markets'], 'market canaries improving')]);
  const vx = has('VIX', 'VIX3M') ? asOf(S.VIX3M, T).v / asOf(S.VIX, T).v : null; let sg = null;
  if (SIGN) { const n = SIGN.n_peaks, pk = SIGN.share.slice(0, n).filter(x => x != null), av = pk.reduce((x, y) => x + y, 0) / pk.length; let j = SIGN.share.length - 1; while (j > n && SIGN.share[j] == null) j--;
    if (SIGN.share[j] != null && j >= n) sg = R(SIGN.share[j] >= av ? -1 : SIGN.share[j] <= av / 2 ? 1 : 0, `${SIGN.triggered[j]} of ${SIGN.evaluated[j]} peak signposts triggered`, 'stress', 'Peak signposts'); }
  q('Credit and stress', 'Calm', 'Strained', [val('STRESS_COMPOSITE', a => R(a.v < 50 ? 1 : a.v >= 75 ? -1 : 0, `stress composite ${ordinal(Math.max(1, a.v))} percentile`, 'stress', 'Stress composite')),
    val('EBP', a => { const p = ago('EBP', a.t, 3); return p == null ? null : R(cut(r1(p - a.v), 0.15, -0.15), `excess bond premium ${sign(a.v - p)}${fmtNum(Math.abs(a.v - p), 2)} in 3 months`, 'stress', 'Credit cycle'); }),
    val('SLOOS_CI', a => R(a.v <= 0 ? 1 : a.v >= 20 ? -1 : 0, `${fmtNum(a.v, 0)}% of banks net tightening`, 'stress', 'Credit cycle')), vx == null ? null : R(vx < 1 ? -1 : 1, `VIX curve ${vx < 1 ? 'inverted' : 'normal'} (${fmtNum(vx, 2)})`, 'posvol', 'Volatility'), sg]);
  const ix = OV_EQ.filter(id => has(id) && !/^(SPX|NDX|DJI|RUT|SOX)/.test(id)).map(id => { const a = asOf(S[id], T), m = a && ma(S[id], a.i, 200); return m ? a.v > m : null; }).filter(x => x != null), iu = ix.filter(Boolean).length;
  if (has('CN_BCI') && typeof cnPmiPrep === 'function') cnPmiPrep();
  q('Outside the US', 'Stronger', 'Weaker', [leads(['Global & Asia'], 'global and Asian leads improving'), ix.length ? R(cut(iu / ix.length, 0.6, 0.4), `${iu} of ${ix.length} equity indices above their 200-day average`, 'markets', 'Breadth & trend') : null,
    val('CN_PMI', a => R(cut(r1(a.v), 50.5, 49.5), `China factory PMI ${fmtNum(a.v, 1)} (${monthLab(a.t)})`, 'regime', 'PMIs & surveys'))]);
  return out.sort((x, y) => (y.split > 0) - (x.split > 0));   // split questions first, otherwise in the order above
}
function renderOvSplit(c) {
  if (ldWait(c)) return;
  const b = htmlBody(c), L = splitRows(), n = L.filter(x => x.split).length, tb = el('tbody'), csv = [['Question', 'Answer', 'Reading']];
  const links = (xs, cl) => xs.flatMap((x, i) => [i ? ' · ' : '', el('a', { href: '#', class: 'sp-l' + (cl || ''), text: x.txt, title: 'Open the page it comes from', onclick: e => { e.preventDefault(); goSub(...x.go); } })]);
  for (const x of L) {
    const side = (word, xs) => el('td', { class: xs.length ? 'l' : 'l sp-0' }, xs.length ? el('b', { text: word + ': ' }) : el('span', { class: 'muted', text: 'none' }), ...links(xs));
    tb.append(el('tr', { class: 'row' }, el('td', { class: 'l' }, el('b', { text: x.name }), el('div', { class: 'small ' + (x.split ? 'sp-on' : 'muted'), text: x.split ? `Split ${x.up.length} to ${x.dn.length}` : x.up.length + x.dn.length > 1 ? 'One way' : x.up.length + x.dn.length ? 'One reading only' : 'No clear reading' })),
      side(x.yes, x.up), side(x.no, x.dn), el('td', { class: x.mid.length ? 'l muted' : 'l muted sp-0' }, ...(x.mid.length ? links(x.mid, ' muted') : ['–']))));
    for (const [w, xs] of [[x.yes, x.up], [x.no, x.dn], ['Neither', x.mid]]) for (const y of xs) csv.push([x.name, w, y.txt]);
  }
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table sp-table' }, el('thead', {}, el('tr', {}, ...['Question', 'Evidence one way', 'Evidence the other way', 'Neither'].map(h => el('th', { class: 'l', text: h })))), tb)));
  c.csv = csv; setCount(c, `${n} of ${L.length} questions split`);
  setNote(c, `${n ? `The dashboard’s own pages point both ways on ${L.filter(x => x.split).map(x => x.name.replace(/^The Fed$/, 'the Fed').replace(/^(Credit|Outside)/, s => s.toLowerCase())).join(', ')}.` : 'On every question the readings with a clear direction agree.'} Each reading counts once, with no weights: a split shows where to look, not which side is right. ${SPLIT_RULES}`);
  setSource(c, 'Dashboard calculation from the pages linked');
}

// ------------------------------------------------------------------ US → HOUSING & CONSUMER → News sentiment (23 Dec 2026)
// San Francisco Fed's daily index (news_sentiment in pipeline/leads.py): the days from 2005 and monthly averages from 1980. It moves with the
// economy and the Michigan survey and fails the lead test: every figure in the note is worked out live; never a signal.
state.usNews = 'svy';
function newsStats() {   // where the latest day stands in ten years; the running month; how often the survey moved the same way; shares after gloomy months
  const D = S.NEWS_SENT, M = S.NEWS_SENT_M, n = D.t.length - 1, t = D.t[n], from = addMonths(t, -120), win = D.v.filter((_, i) => D.t[i] >= from);
  const out = { t, v: D.v[n], pct: win.filter(v => v < D.v[n]).length / win.length * 100, last: { t: M.t[M.t.length - 1], v: M.v[M.v.length - 1] } };
  const ms = Date.UTC(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth(), 1), run = D.v.filter((_, i) => D.t[i] >= ms);
  if (ms > out.last.t) out.run = { t: ms, v: run.reduce((a, b) => a + b, 0) / run.length };
  const at = s => new Map(s.t.map((x, i) => [x, s.v[i]])), N = at(M), diff = [];
  if (has('UMCSENT')) { const U = at(S.UMCSENT);
    for (const [x, v] of U) { const p = addMonths(x, -1); if (x < Date.UTC(2010, 0, 1) || !U.has(p) || !N.has(x) || !N.has(p)) continue; const du = v - U.get(p), dn = N.get(x) - N.get(p); if (du && dn) diff.push([Math.abs(dn), Math.sign(du) === Math.sign(dn)]); }
    const share = L => L.filter(d => d[1]).length / L.length * 100; diff.sort((a, b) => b[0] - a[0]); if (diff.length >= 60) out.same = [share(diff), share(diff.slice(0, diff.length >> 1)), diff.length]; }
  if (has('UMCSENT')) { const u = S.UMCSENT, i = u.t.length - 1, from0 = Date.UTC(1980, 0, 1), U = u.v.filter((_, j) => u.t[j] >= from0), nv = N.get(u.t[i]);   // the same month in both, each against its own record since 1980
    if (nv != null) out.gap = { t: u.t[i], u: U.filter(v => v < u.v[i]).length / U.length * 100, n: M.v.filter(v => v < nv).length / M.v.length * 100 }; }
  if (has('LH_SPX')) { const P = at(S.LH_SPX), lo = [], all = []; let prev = null, spells = 0;
    M.t.forEach((x, i) => { if (i < 60) return; const w = M.v.slice(Math.max(0, i - 119), i + 1), rk = w.filter(v => v <= M.v[i]).length / w.length, a = P.get(x), b = P.get(addMonths(x, 6)); if (a == null || b == null) return;
      all.push(b > a); if (rk <= 0.1) { lo.push(b > a); if (prev !== i - 1) spells++; prev = i; } });
    const up = L => L.filter(Boolean).length / L.length * 100; if (lo.length >= 30) out.gloom = { n: lo.length, spells, up: up(lo), all: up(all) }; }
  return out;
}
const newsWord = p => p >= 90 ? 'much better than usual' : p >= 60 ? 'a little better than usual' : p > 40 ? 'about as usual' : p > 10 ? 'a little gloomier than usual' : 'much gloomier than usual';
function renderUsNews(c) {
  if (ldWait(c)) return;
  if (!has('NEWS_SENT', 'NEWS_SENT_M')) return setEmpty(c, 'The San Francisco Fed’s news sentiment arrives with the next data refresh.');
  const day = state.usNews === 'day', q = newsStats(), f2 = v => sign(v) + fmtNum(Math.abs(v), 2);
  if (day) drawLines(c, [{ name: 'News sentiment, daily', data: pts(S.NEWS_SENT, state.from, state.to) }], { fmt: f2, axisFmt: v => fmtNum(v, 1), endLabels: false, zero: true });
  else if (has('UMCSENT')) drawPair(c, { name: 'News sentiment, monthly average (left)', data: pts(S.NEWS_SENT_M, state.from, state.to) }, { name: 'Consumer sentiment, Michigan (right)', data: pts(S.UMCSENT, state.from, state.to) },
    { fmtA: f2, fmtB: v => fmtNum(v, 1), axisA: v => fmtNum(v, 1), axisB: v => fmtNum(v, 0) });
  else return setEmpty(c, 'Waiting for data.');
  const tg = [['PAYEMS', 'yoy', 'payrolls'], ['UNRATE', 'chg12', 'unemployment'], ['INDPRO', 'yoy', 'industrial output'], ['LH_SPX', 'yoy', 'US shares']].filter(x => has(x[0])).map(x => [x[2], ldBestLead('NEWS_SENT_M', 'level', x[0], x[1])]), ok = tg.filter(x => x[1].ok);
  const list = L => L.length > 1 ? L.slice(0, -1).join(', ') + ' or ' + L[L.length - 1] : L[0];
  setNote(c, `News about the US economy read ${newsWord(q.pct)} on ${dShort(q.t)}: more positive than on ${fmtNum(q.pct, 0)}% of days in the past ten years. `
    + (q.gap && Math.abs(q.gap.n - q.gap.u) >= 30 ? `Consumers ${q.gap.u < q.gap.n ? 'are far gloomier' : 'are far more cheerful'} than the news: in ${monthLab(q.gap.t)} the survey was higher than in ${fmtNum(q.gap.u, 0)}% of months since 1980, the news than in ${fmtNum(q.gap.n, 0)}%. ` : '')
    + (q.run ? `${MONTHS[new Date(q.run.t).getUTCMonth()]} so far averages ${f2(q.run.v)}, against ${f2(q.last.v)} in ${MONTHS[new Date(q.last.t).getUTCMonth()]}. ` : '')
    + 'The San Francisco Fed scores how positive or negative the economics articles in 24 US newspapers read; zero is close to the average since 1980. It is a daily read of something the Michigan survey asks once a month. '
    + (q.same ? `Since 2010 the two moved the same way in ${fmtNum(q.same[0], 0)}% of months, and in ${fmtNum(q.same[1], 0)}% when the news moved by more than its usual month: better than a coin toss, no more. ` : '')
    + (tg.length ? ok.length ? `In the dashboard’s lead test it leads ${ok.map(x => `${x[0]} (${ldMeasured(x[1])})`).join(' and ')}. ` : `It does not lead: the dashboard’s test finds no reliable lead over ${list(tg.map(x => x[0]))}. ` : '')
    + (q.gloom ? `Very gloomy news has ${q.gloom.up < q.gloom.all - 5 ? 'not been a sign of a rebound' : 'been followed by much the usual'}: after months in the gloomiest tenth of the ten years before, the S&P 500 was higher six months later ${fmtNum(q.gloom.up, 0)}% of the time, against ${fmtNum(q.gloom.all, 0)}% for all months (${q.gloom.n} months, only ${q.gloom.spells} separate spells). ` : '')
    + 'Published once a week.');
  setSource(c, 'Federal Reserve Bank of San Francisco, Daily News Sentiment Index (Shapiro, Sudhof and Wilson)' + (day ? '' : '; University of Michigan via FRED (UMCSENT)'));
}
(EXTRA_HOOKS.us = EXTRA_HOOKS.us || []).push(() => {   // the fifth tile of Housing & consumer
  const box = $('#usKpis'); if (!box || ((SUBTABS.us[state.sub.us || 0] || [])[0]) !== 'Housing & consumer') return;
  if (!LEADS) { loadLeads().then(() => state.tab === 'us' && renderTab()); return; }
  if (!has('NEWS_SENT', 'NEWS_SENT_M')) return; const q = newsStats();
  box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: 'News sentiment' }), el('div', { class: 'k-value', text: sign(q.v) + fmtNum(Math.abs(q.v), 2) }),
    el('div', { class: 'k-delta', text: `${ordinal(q.pct)} pct · of the past ten years` }), el('div', { class: 'k-asof', text: nice(q.t) })));
});
