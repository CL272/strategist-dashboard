// ------------------------------------------------------------------ COMPLETENESS PACKAGES (WP44 to WP50)
// Loaded after app.js and sp.js; uses their helpers. Each package adds a sub-tab to an existing page.
'use strict';

// ------------------------------------------------------------------ WP44. Income menu (Fixed Income → Income menu)
// What pays what: cash, government bonds, credit, dividends, REITs and put-selling, with the yield hedged to MYR and
// SGD, after inflation, and the worst 12-month result in the history the dashboard holds.
const INC_CPI = { USD: 'CPI_YOY', SGD: 'SG_CPI_YOY', MYR: 'MY_CPI_YOY', AUD: 'AU_CPI_YOY', EUR: 'EA_HICP@yoy' };
const INC_ROWS = [   // [label, group, source: series id | fn, currency, duration (years, for the worst 12-month estimate) | 'eq:<id>' | 'put']
  ['US Treasury bills (3M)', 'Cash', 'UST3M', 'USD', 0], ['Singapore dollar cash (SORA 3M)', 'Cash', 'SORA3M', 'SGD', 0],
  ['Ringgit fixed deposit (12M)', 'Cash', 'MY_FD12', 'MYR', 0], ['Australian dollar cash (3M bills)', 'Cash', 'AU_3M', 'AUD', 0], ['Euro cash (ECB deposit rate)', 'Cash', 'EA_DFR', 'EUR', 0],
  ['US Treasury 2Y', 'Government', 'UST2Y', 'USD', 1.9], ['US Treasury 10Y', 'Government', 'UST10Y', 'USD', 8.3], ['Singapore government 10Y', 'Government', 'SGS10Y', 'SGD', 8.5],
  ['Australia government 10Y', 'Government', 'AU_10Y', 'AUD', 8.3], ['German Bund 10Y', 'Government', 'DE_10Y', 'EUR', 8.8],
  ['US investment grade', 'Credit', 'IG_EY', 'USD', 6.8], ['US high yield', 'Credit', 'HY_EY', 'USD', 3.3], ['EM corporates (USD)', 'Credit', 'EM_CORP_EY', 'USD', 4.6], ['Asia corporates (USD)', 'Credit', 'ASIA_CORP_EY', 'USD', 4.3],
  ['S&P 500 dividends', 'Equity income', 'dy:SPX', 'USD', 'eq:SPX'], ['STI dividends', 'Equity income', 'dy:STI', 'SGD', 'eq:STI'], ['FBM KLCI dividends', 'Equity income', 'dy:KLCI', 'MYR', 'eq:KLCI'],
  ['Malaysian REITs (basket)', 'Equity income', 'reit:MY', 'MYR', 'reit:MY'], ['Singapore REITs (basket)', 'Equity income', 'reit:SG', 'SGD', 'reit:SG'],
  ['Selling S&P 500 puts, 3M, 10% below', 'Options', 'put', 'USD', 'put'],
];
const REITS = { MY: ['5176.KL', '5227.KL', '5106.KL', '5235SS.KL'], SG: ['C38U.SI', 'A17U.SI', 'N2IU.SI', 'M44U.SI', 'ME8U.SI', 'AJBU.SI', 'BUOU.SI', 'J69U.SI'] };
function incYield(src) {
  if (typeof src !== 'string') return null;
  if (src.startsWith('dy:')) { const x = typeof spU === 'function' && spU(src.slice(3)); return x ? { v: x.dy } : null; }
  if (src.startsWith('reit:')) { const L = REITS[src.slice(5)].map(id => spU(id)).filter(x => x && x.dy > 0).map(x => x.dy); return L.length ? { v: spMed(L), n: L.length } : null; }
  if (src === 'put') { const x = spU('SPX'), p = x && spPutYield(x); return p ? { v: p.y } : null; }
  if (!has(src)) return null; const a = asOf(S[src], state.latest), b = asOf(S[src], addMonths(a.t, -12)), q = pctRank(S[src], state.latest, 10);
  return { v: a.v, chg: b ? a.v - b.v : null, pct: q ? q.p : null, t: a.t, id: src };
}
function incWorst(row) {   // worst 12-month result in the history held: bonds by duration × rise in yield; equities and REITs by price
  const [, , src, , d] = row;
  if (typeof d === 'number') { if (!has(src)) return null; if (!d) return 0; const s = S[src]; let w = Infinity, j = 0;
    for (let i = 0; i < s.t.length; i++) { while (s.t[j] < s.t[i] - 366 * DAY) j++; if (s.t[i] - s.t[0] < 360 * DAY) continue; const k = idxLE(s, s.t[i] - 365 * DAY); if (k < 0) continue; w = Math.min(w, s.v[k] - d * (s.v[i] - s.v[k])); }
    return w === Infinity ? null : { v: w, from: s.t[0] }; }
  const w12 = (t, v) => { let w = Infinity; for (let i = 0; i < t.length; i++) { const k = idxLE({ t, v }, t[i] - 365 * DAY); if (k >= 0 && t[i] - t[0] > 360 * DAY) w = Math.min(w, (v[i] / v[k] - 1) * 100); } return w === Infinity ? null : w; };
  if (d.startsWith('eq:')) { const h = SPH && SPH[d.slice(3)]; return h ? { v: w12(h.t, h.v), from: h.t[0] } : null; }
  if (d.startsWith('reit:')) { const L = REITS[d.slice(5)].map(id => SPH && SPH[id]).filter(Boolean).map(h => w12(h.t, h.v)).filter(v => v != null); return L.length ? { v: spMed(L), from: null, med: true } : null; }
  if (d === 'put' && has('SP_PUT')) return { v: w12(S.SP_PUT.t, S.SP_PUT.v), from: S.SP_PUT.t[0] };
  return null;
}
function renderIncMenu(c) {
  const b = htmlBody(c); if (!SPD || !SPD.under) { loadSP().then(() => c.render()); b.append(el('div', { class: 'empty', text: 'Loading…' })); return; }
  if (!SPH) loadSPH().then(() => c.render());
  const heads = ['', 'Yield', '1Y change', 'Pct (10Y)', 'Hedged to MYR', 'Hedged to SGD', 'After inflation', 'Worst 12 months'], tb = el('tbody'), csv = [['Instrument', 'Group', ...heads.slice(1)]];
  const r3 = ccy => rateFor(ccy, 0.25).r * 100;
  let grp = null;
  for (const row of INC_ROWS) {
    const [lab, g, src, ccy] = row, y = incYield(src); if (!y || y.v == null) continue;
    if (g !== grp) { grp = g; tb.append(el('tr', { class: 'grp' }, el('td', { colspan: heads.length, text: g }))); }
    const hedge = to => ccy === to ? y.v : y.v + r3(to) - r3(ccy), cpi = scSer(INC_CPI[ccy]), inf = cpi ? asOf(cpi, state.latest) : null, w = incWorst(row);
    const vals = [y.v, y.chg, y.pct, hedge('MYR'), hedge('SGD'), inf ? y.v - inf.v : null, w ? w.v : null];
    tb.append(el('tr', { class: 'row', title: `${ccy}${y.t ? ' · ' + nice(y.t) : ''}${y.n ? ` · median of ${y.n} REITs` : ''}${w && w.from ? ' · worst since ' + new Date(w.from).getUTCFullYear() : ''}` },
      el('td', { class: 'l', text: lab }), el('td', { class: 'num strong', text: pc2(vals[0]) }), el('td', { class: 'num', text: vals[1] == null ? '–' : sign(vals[1]) + fmtNum(Math.abs(vals[1]) * 100, 0) + 'bp' }),
      el('td', { class: 'num', text: vals[2] == null ? '–' : ordF(vals[2]) }), el('td', { class: 'num', text: pc2(vals[3]) }), el('td', { class: 'num', text: pc2(vals[4]) }),
      el('td', { class: 'num ' + (vals[5] == null ? '' : vals[5] > 0 ? 'up' : 'dn'), text: pc1(vals[5]) }), el('td', { class: 'num ' + (vals[6] != null && vals[6] < -10 ? 'dn' : ''), text: vals[6] == null ? '–' : pctF1(vals[6]) })));
    csv.push([lab, g, ...vals]);
  }
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table' }, el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i ? '' : 'l' })))), tb)));
  c.csv = csv;
  setNote(c, 'What each source of income pays now, against its own 10 years. Hedged = the yield after hedging the currency into MYR or SGD for 3 months at a time (add the target currency’s short rate, subtract the instrument’s). After inflation = minus the latest consumer inflation of the instrument’s currency. Worst 12 months: bonds estimated from the largest rise in yield × duration (credit history from 2023, when the dashboard began archiving it); equities, REITs and put-selling from prices (since 2006, REITs about 3 years, median of the basket). Dividend yields are trailing 12 months; REIT baskets are equal-weight medians.');
  setSource(c, 'FRED (Treasuries, ICE BofA effective yields), MAS, Bank Negara, RBA, ECB; Yahoo Finance (dividends, prices); Cboe (put-selling); calculated');
}
state.incIds = 'core';
function renderIncChart(c) {
  const sets = { core: ['UST10Y', 'IG_EY', 'HY_EY', 'ASIA_CORP_EY', 'MY_FD12'], cash: ['UST3M', 'SORA3M', 'MY_FD12', 'AU_3M', 'EA_DFR'] };
  const ids = sets[state.incIds].filter(id => has(id)); if (!ids.length) return setEmpty(c, 'Waiting for data.');
  drawLines(c, ids.map(id => ({ name: S[id].label, data: pts(S[id], state.from, state.to) })), { fmt: v => fmtNum(v, 2) + '%', axisFmt: v => fmtNum(v, 1) + '%', endLabels: false });
  setNote(c, 'Yields over time. Credit effective yields: FRED keeps three years; the dashboard archives them daily from now on, so the history lengthens.');
  setSource(c, srcOf(ids));
}

// ------------------------------------------------------------------ WP45. Playbook (Regime & Leading → Playbook)
// Event studies: what assets did around past events, median path 12 months either side, and how often they rose.
function pbMonthly(id) {   // month-end values {t[], v[]} (t = month-end ms)
  if (!has(id)) return null; const s = S[id], t = [], v = [];
  for (let i = 0; i < s.t.length; i++) { const d = new Date(s.t[i]), me = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0);
    if (t.length && t[t.length - 1] === me) v[v.length - 1] = s.v[i]; else { t.push(me); v.push(s.v[i]); } }
  return { t, v };
}
const pbMax = id => { if (!has(id)) return null; const s = S[id], t = [], v = []; for (let i = 0; i < s.t.length; i++) { const d = new Date(s.t[i]), me = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0); if (t.length && t[t.length - 1] === me) v[v.length - 1] = Math.max(v[v.length - 1], s.v[i]); else { t.push(me); v.push(s.v[i]); } } return { t, v }; };
const PB_EVENTS = {
  first_cut: ['First Fed cut', 'The first cut in the fed funds rate after at least a year without one (monthly average).', () => { const f = pbMonthly('FEDFUNDS'); if (!f) return []; const out = []; let last = -1e15;
    for (let i = 1; i < f.v.length; i++) if (f.v[i] - f.v[i - 1] <= -0.2) { if (f.t[i] - last > 365 * DAY) out.push(f.t[i]); last = f.t[i]; } return out; }],
  last_hike: ['Last Fed hike', 'A rise in the fed funds rate not followed by another within 12 months.', () => { const f = pbMonthly('FEDFUNDS'); if (!f) return []; const out = [];
    for (let i = 1; i < f.v.length - 12; i++) if (f.v[i] - f.v[i - 1] >= 0.2) { let more = false; for (let j = i + 1; j <= i + 12; j++) if (f.v[j] - f.v[j - 1] >= 0.2) more = true; if (!more) out.push(f.t[i]); } return out; }],
  recession: ['US recession starts', 'First month of each NBER recession.', () => { const r = pbMonthly('USREC'); if (!r) return []; const out = []; for (let i = 1; i < r.v.length; i++) if (r.v[i] === 1 && r.v[i - 1] !== 1) out.push(r.t[i]); return out; }],
  vix40: ['VIX above 40', 'First month the VIX closed above 40 after six months below it.', () => { const v = pbMax('VIXCLS') || pbMax('VIX'); if (!v) return []; const out = []; let quiet = 0;
    for (let i = 0; i < v.v.length; i++) { if (v.v[i] > 40) { if (quiet >= 6) out.push(v.t[i]); quiet = 0; } else quiet++; } return out; }],
  oil40: ['Oil up 40% in a year', 'First month WTI was more than 40% above a year earlier, after a year without that.', () => { const o = pbMonthly('LH_OIL'); if (!o) return []; const out = []; let last = -1e15;
    for (let i = 12; i < o.v.length; i++) if (o.v[i] / o.v[i - 12] > 1.4) { if (o.t[i] - last > 366 * DAY) out.push(o.t[i]); last = o.t[i]; } return out; }],
  usd_peak: ['US dollar peak', 'A 2-year high in the dollar index followed by a fall of 10% or more (known only afterwards).', () => { const d = pbMonthly('LH_USD'); if (!d) return []; const out = [];
    for (let i = 12; i < d.v.length - 18; i++) { const w = d.v.slice(i - 12, i + 13); if (d.v[i] === Math.max(...w) && Math.min(...d.v.slice(i, i + 19)) <= d.v[i] * 0.9 && (!out.length || d.t[i] - out[out.length - 1] > 730 * DAY)) out.push(d.t[i]); } return out; }],
  // Design plan 10, Step 4: long yields up sharply while shares are still near their high (Moody's Aaa from 1959, the S&P 500 from 1960)
  bonds_up: ['Bond yields up a point, shares at a high', 'First month Moody’s Aaa corporate bond yield was at least one point above a year earlier while the S&P 500 closed within 3% of its 12-month high, after a year without such a month.', () => {
    const a = pbMonthly('AAA_YLD'), s = pbMonthly('LH_SPX'); if (!a || !s) return []; const ai = new Map(a.t.map((t, i) => [t, i])), out = []; let last = -1e15;
    for (let j = 11; j < s.t.length; j++) { const i = ai.get(s.t[j]), p = ai.get(Date.UTC(new Date(s.t[j]).getUTCFullYear() - 1, new Date(s.t[j]).getUTCMonth() + 1, 0)); if (i == null || p == null) continue;
      if (a.v[i] - a.v[p] >= 1 && s.v[j] >= 0.97 * Math.max(...s.v.slice(j - 11, j + 1))) { if (s.t[j] - last > 366 * DAY) out.push(s.t[j]); last = s.t[j]; } }
    return out; }],
  uninvert: ['Yield curve un-inverts', 'First month 2s10s turned positive after at least 3 months inverted.', () => { if (!has('UST10Y', 'UST2Y')) return []; const c = pbMonthly('UST10Y'), b = pbMonthly('UST2Y'), out = []; let inv = 0;
    for (let i = 0; i < c.t.length; i++) { const j = b.t.indexOf(c.t[i]); if (j < 0) continue; const s2 = c.v[i] - b.v[j]; if (s2 < 0) inv++; else { if (inv >= 3) out.push(c.t[i]); inv = 0; } } return out; }],
  ...Object.fromEntries([1, 2, 3, 4].map(q => [`reg${q}`, [`Regime turns ${(typeof QUADS !== 'undefined' && QUADS[q] ? QUADS[q].name : 'quad ' + q)}`, 'Months the dashboard’s growth / inflation regime switched to this one.',
    () => { const r = pbMonthly('REG_QUAD'); if (!r) return []; const out = []; for (let i = 1; i < r.v.length; i++) if (r.v[i] === q && r.v[i - 1] !== q) out.push(r.t[i]); return out; }]])),
};
const PB_ASSETS = [['LH_SPX', 'S&P 500', 'pct'], ['UST10Y', 'US 10Y yield', 'bp'], ['LH_USD', 'US dollar', 'pct'], ['GOLD', 'Gold', 'pct'], ['LH_OIL', 'Oil (WTI)', 'pct'], ['COPPER', 'Copper', 'pct'],
  ['EEM', 'Emerging markets', 'pct'], ['KLCI', 'FBM KLCI', 'pct'], ['STI', 'Straits Times', 'pct'], ['HY_OAS', 'US HY spread', 'bp'], ['USDMYR', 'USD/MYR', 'pct'], ['LH_GSCI', 'Commodities (GSCI)', 'pct']];
state.pbEvent = 'first_cut'; state.pbAsset = 'LH_SPX';
const pbCache = {};
function pbEvents(k) { return pbCache[k] || (pbCache[k] = (PB_EVENTS[k] ? PB_EVENTS[k][2]() : []).filter(t => t < state.latest)); }
function pbPaths(k, a) {   // [{t, path: [k=-12..12 → change]}]
  const [id, , kind] = PB_ASSETS.find(x => x[0] === a) || [a, a, 'pct'], m = pbMonthly(id); if (!m) return [];
  const idx = new Map(m.t.map((t, i) => [t, i]));
  return pbEvents(k).map(t => { const i = idx.get(t); if (i == null) return null; const path = [];
    for (let j = -12; j <= 12; j++) { const x = m.v[i + j]; path.push(x == null ? null : kind === 'bp' ? (x - m.v[i]) * 100 : (x / m.v[i] - 1) * 100); }
    return { t, path }; }).filter(Boolean);
}
const pbMedAt = (P, j) => spMed(P.map(p => p.path[j + 12]));

// ------------------------------------------------------------------ LOOK-ALIKES (Design plan 10, Step 3; Design plan 11, Step C)
// The past stretches whose path was closest to the latest one, and what followed them, drawn the way "history repeats" overlays are,
// with the record of such matches worked out live in the note's first sentence: every third month, using only what was known then,
// did the median of the three closest look-alikes get the direction of the next 12 months right? Words: look-alike, matched, what
// followed; never a call on what comes next.
const LA_SER = [
  ['spx', 'S&P 500', () => S.SH_P, 'log', 'the S&P 500 as Robert Shiller’s monthly average of daily closes, from 1871', 'the S&P 500'],
  ['ndx', 'Nasdaq 100', () => typeof ddSer === 'function' ? ddSer('NDX') : S.NDX, 'log', 'the Nasdaq 100, month-end closes from 1990', 'the Nasdaq 100'],
  ['usd', 'US dollar', () => S.LH_USD, 'log', 'the US dollar index, monthly from 1971', 'the dollar'],
  ['oil', 'Oil (WTI)', () => S.LH_OIL, 'log', 'WTI oil, monthly from 1959', 'oil'],
  ['cpi', 'CPI inflation', () => has('CPI') ? yoyOf('CPI') : null, 'lvl', 'US consumer prices, % on a year, from 1960', 'inflation'],
  ['ff', 'Fed funds rate', () => S.FEDFUNDS, 'lvl', 'the fed funds rate, monthly average, from 1959', 'the fed funds rate'],
];
const LA_PEAKS = [['1929', Date.UTC(1929, 8, 1)], ['1973', Date.UTC(1973, 0, 1)], ['1987', Date.UTC(1987, 7, 1)], ['2000', Date.UTC(2000, 2, 1)],
  ['2007', Date.UTC(2007, 9, 1)], ['2021', Date.UTC(2021, 11, 1)]];   // the S&P 500's monthly highs before each fall
state.laSer = 'spx'; state.laWin = '24'; state.laAlso = 'none';
const laCache = new Map();
function laData(k) {   // every month from the first to the last: f = log of the price (prices) or the level (rates and inflation)
  const d = LA_SER.find(x => x[0] === k) || LA_SER[0], s = d[2](); if (!s || !s.t || s.t.length < 60) return null;
  const m = new Map(), log = d[3] === 'log';
  s.t.forEach((t, i) => { const v = s.v[i]; if (v == null || !isFinite(v)) return; const x = new Date(t); m.set(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), 1), v); });
  const ks = [...m.keys()].sort((a, b) => a - b), t = [], f = [];
  for (let u = ks[0]; u <= ks[ks.length - 1]; u = addMonths(u, 1)) { const v = m.get(u); t.push(u); f.push(v == null || (log && !(v > 0)) ? NaN : log ? Math.log(v) : v); }
  return { key: k, name: d[1], what: d[4], subj: d[5], log, s, t, f };
}
function laDist(f, a, b, W) {   // root-mean-square gap between the paths of the windows ending at a and b (each less its starting value), on the
  if (!isFinite(f[a - W]) || !isFinite(f[b - W])) return NaN;   // months both have: a month never published (CPI, Oct 2025) is left out, never filled in
  let s = 0, n = 0; for (let j = 1; j <= W; j++) { const d = (f[a - W + j] - f[a - W]) - (f[b - W + j] - f[b - W]); if (isFinite(d)) { s += d * d; n++; } }
  return n >= 0.9 * W ? Math.sqrt(s / n) : NaN;
}
function laMatch(D, e, W) {   // windows that ended at least max(12, W) months before e (the next 12 months known, no overlap); three closest, one window apart
  const cand = [];
  for (let c = W; c <= e - Math.max(12, W); c++) { const d = laDist(D.f, e, c, W); if (isFinite(d) && isFinite(D.f[c + 12])) cand.push([d, c]); }
  cand.sort((a, b) => a[0] - b[0]);
  const pick = []; for (const x of cand) { if (pick.every(p => Math.abs(p[1] - x[1]) >= W)) pick.push(x); if (pick.length === 3) break; }
  return { pick, cand };
}
function laRecord(D, W) {   // every third month once 20 years of history are behind it and while the next 12 months are known
  const key = [D.key, W, D.t.length, D.f[D.f.length - 1]].join('|'); if (laCache.has(key)) return laCache.get(key);
  const N = D.t.length, xs = [], ys = []; let hit = 0, up = 0, first = null, last = null;
  for (let e = W + 240; e + 12 <= N - 1; e += 3) {
    if (!isFinite(D.f[e]) || !isFinite(D.f[e + 12])) continue;
    const { pick } = laMatch(D, e, W); if (pick.length < 3) continue;
    const nx = pick.map(([, c]) => D.f[c + 12] - D.f[c]).sort((a, b) => a - b), med = nx[1], act = D.f[e + 12] - D.f[e];
    if (first == null) first = D.t[e]; last = D.t[e];
    xs.push(med); ys.push(act); if ((med > 0) === (act > 0)) hit++; if (act > 0) up++;
  }
  const r = { n: xs.length, hit: xs.length ? hit / xs.length : null, up: xs.length ? up / xs.length : null, corr: xs.length >= 24 ? pearson(xs, ys) : null, first, last };
  laCache.set(key, r); return r;
}
function renderLookAlike(c) {
  if (c.alsoSel) c.alsoSel.value = state.laAlso;
  const old = c.root.querySelector('.la-tbl'); if (old) old.replaceChildren();
  if (state.laSer === 'ndx' && typeof EVT !== 'undefined' && !EVT && typeof loadEvents === 'function') { loadEvents().then(() => c.render()); return setEmpty(c, 'Loading…'); }
  const D = laData(state.laSer), W = +state.laWin;
  if (!D) return setEmpty(c, 'This series arrives with the next data refresh.');
  let e = D.f.length - 1; while (e > 0 && !isFinite(D.f[e])) e--;
  const { pick, cand } = laMatch(D, e, W); if (pick.length < 3) return setEmpty(c, 'Too short a history for three look-alikes at this window.');
  const R = laRecord(D, W), ml = monthLab, yr = t => new Date(t).getUTCFullYear(), cols = [col(1), col(2), col(3)];
  const disp = x => D.log ? (Math.exp(x) - 1) * 100 : x, fmt = v => D.log ? sign(v) + fmtNum(Math.abs(v), 1) + '%' : sign(v) + fmtNum(Math.abs(v), 2) + ' pts';
  const path = (end, extra) => { const out = []; for (let j = 0; j <= W + extra; j++) { const x = D.f[end - W + j] - D.f[end - W]; out.push([j, isFinite(x) ? +disp(x).toFixed(3) : null]); } return out; };
  const series = [line(`Latest: the ${W} months to ${ml(D.t[e])}`, path(e, 0), col(0), { lineStyle: { width: 3 }, z: 5 })];
  pick.forEach(([, cc], i) => series.push(line(`to ${ml(D.t[cc])}`, path(cc, 12), cols[i])));
  let also = null; const pk = LA_PEAKS.find(p => p[0] === state.laAlso);
  if (pk) {
    const ep = D.t.indexOf(pk[1]), d = ep >= W && ep + 12 <= e ? laDist(D.f, e, ep, W) : NaN;
    if (isFinite(d)) { also = { c: ep, d, rank: cand.filter(x => x[0] < d).length + 1, of: cand.length, label: pk[0] }; series.push(line(`to ${ml(D.t[ep])} (S&P 500 high)`, path(ep, 12), col(4), { lineStyle: { type: 'dashed' } })); }
    else also = { missing: true, label: pk[0] };
  }
  series[0].markLine = { silent: true, symbol: 'none', lineStyle: { color: tok('--muted'), type: 'dashed', width: 1 },
    label: { formatter: 'latest', color: tok('--muted'), fontSize: 11, position: 'insideEndTop' }, data: [{ xAxis: W }] };
  const o = baseOpt(); o.legend.show = true; o.grid.top = 12 + 22 * legendRows(c, series.map(s => s.name)); o.grid.bottom = 30;
  o.xAxis = { type: 'value', min: 0, max: W + 12, interval: 6, name: 'months from the start of the window', nameLocation: 'middle', nameGap: 26,
    nameTextStyle: { color: tok('--muted'), fontSize: 11 }, axisLabel: { color: tok('--muted'), fontSize: 11 }, axisLine: { lineStyle: { color: tok('--axis') } }, axisTick: { show: false }, splitLine: { show: false } };
  o.yAxis = valAxis(v => D.log ? fmtNum(v, 0) + '%' : fmtNum(v, 1));
  o.tooltip.formatter = ps => { const a = Array.isArray(ps) ? ps : [ps]; if (!a.length) return ''; const j = a[0].value[0];
    return `<div style="color:${tok('--ink-2')};margin-bottom:4px">Month ${j} of the window${j > W ? ` (${j - W} after its end)` : j === W ? ' (its end)' : ''}</div>`
      + a.filter(p => p.value && p.value[1] != null).map(p => `<div style="line-height:1.6"><span style="width:12px;height:2px;background:${p.color};display:inline-block;margin-right:8px;vertical-align:middle"></span><b>${esc(fmt(p.value[1]))}</b> <span style="color:${tok('--ink-2')}">${esc(p.seriesName)}</span></div>`).join(''); };
  o.series = series;
  inst(c).setOption(o, true);
  c.csv = [['Month of the window', ...series.map(s => s.name)], ...Array.from({ length: W + 13 }, (_, j) => [j, ...series.map(s => s.data[j] && s.data[j][1] != null ? s.data[j][1] : '')])];
  // the table: each look-alike, how close it was and what followed; the median of the three; the past high if chosen; the latest window
  const ch = (cc, k) => { const x = D.f[cc + k] - D.f[cc]; return isFinite(x) ? disp(x) : null; }, closeF = d => D.log ? fmtNum(d * 100, 1) + '%' : fmtNum(d, 2) + ' pts';
  const rows = pick.map(([d, cc], i) => ({ name: `${ml(D.t[cc - W])} to ${ml(D.t[cc])}`, close: closeF(d), n: [3, 6, 12].map(k => ch(cc, k)), color: cols[i] }));
  const med = [0, 1, 2].map(i => { const v = rows.map(r => r.n[i]).filter(x => x != null).sort((a, b) => a - b); return v.length === 3 ? v[1] : null; });
  rows.push({ name: 'Median of the three', close: '', n: med });
  if (also && !also.missing) rows.push({ name: `${ml(D.t[also.c - W])} to ${ml(D.t[also.c])} (S&P 500 high)`, close: `${closeF(also.d)} · ${fmtNum(also.rank, 0)} of ${fmtNum(also.of, 0)}`, n: [3, 6, 12].map(k => ch(also.c, k)), color: col(4) });
  rows.push({ name: `Latest: ${ml(D.t[e - W])} to ${ml(D.t[e])}`, close: '', n: [null, null, null], latest: true, color: col(0) });
  let wrap = c.root.querySelector('.la-tbl'); if (!wrap) { wrap = el('div', { class: 'table-wrap la-tbl' }); c.root.insertBefore(wrap, c.noteEl); }
  const num = (x, latest) => el('td', { class: 'num ' + (x == null ? '' : x >= 0 ? 'up' : 'dn'), text: x == null ? '–' : fmt(x), title: x == null ? (latest ? 'Not known yet' : 'Not in the data') : '' });
  wrap.append(el('table', { class: 'perf' }, el('thead', {}, el('tr', {}, el('th', { class: 'l', text: 'Window' }), el('th', { text: 'How close', title: 'Root-mean-square gap between its path and the latest one (smaller = closer); for a past high, also its rank among all past windows' }),
    el('th', { text: 'Next 3 months' }), el('th', { text: 'Next 6 months' }), el('th', { text: 'Next 12 months' }))),
    el('tbody', {}, ...rows.map(r => el('tr', {}, el('td', { class: 'l' }, ...(r.color ? [el('span', { class: 'sw', style: `background:${r.color}` })] : []), r.name),
      el('td', { class: 'num', text: r.close || '–', title: r.close ? '' : r.latest ? 'The window matched against' : 'Not a single window' }), ...r.n.map(x => num(x, r.latest)))))));
  const pc = x => fmtNum(x * 100, 0) + '%', miss = []; for (let j = e - W; j <= e; j++) if (!isFinite(D.f[j])) miss.push(ml(D.t[j]));
  const rec = R.n < 60 ? `Too short a history to say how such matches have done: ${R.n} test${R.n === 1 ? '' : 's'} at this window.`
    : `Tested every third month from ${yr(R.first)} to ${yr(R.last)} (${fmtNum(R.n, 0)} times), using only what was known then, the median of the three closest look-alikes got the direction of the next 12 months right ${pc(R.hit)} of the time; `
      + `${D.subj} simply went up over 12 months ${pc(R.up)} of the time, and the correlation between what the look-alikes did next and what followed was ${R.corr == null ? 'not measurable' : fmtCorr(R.corr)}.`;
  setNote(c, rec + ` The latest ${W} months (to ${ml(D.t[e])}) are matched most closely by ${rows.slice(0, 3).map(r => r.name).join('; ')}; over the 12 months after them the median change was ${med[2] == null ? 'not known' : fmt(med[2])}.`
    + (also ? also.missing ? ` The window to ${monthLab(LA_PEAKS.find(p => p[0] === also.label)[1])} (the S&P 500’s ${also.label} high) is not in this series’ history at a ${W}-month window.` : ` The window to ${ml(D.t[also.c])} (the S&P 500’s ${also.label} high) ranks ${fmtNum(also.rank, 0)} of ${fmtNum(also.of, 0)} past windows by closeness.` : '')
    + (miss.length ? ` No figure was published for ${miss.join(', ')}: ${miss.length > 1 ? 'those months are' : 'that month is'} left out of the match and the line, never filled in.` : '')
    + ` Series: ${D.what}. The path is the ${D.log ? 'log of the price' : 'level'} less its value at the start of the window; closeness is the root-mean-square gap between two paths, month by month; `
    + 'the candidates are every past window that ended at least 12 months before the latest month and does not overlap it, and the three shown are the closest that are at least one window apart. '
    + 'Each test starts once 20 years of history are behind it and uses only windows whose next 12 months were already known. History, not a guide to what comes next.');
  setSource(c, (D.s.source || srcOf([D.s.id].filter(Boolean))) + '; look-alikes calculated');
  setAsOf(c, D.t[e], 'm');
}
function renderPbChart(c) {
  const k = state.pbEvent, ev = PB_EVENTS[k], A = PB_ASSETS.find(x => x[0] === state.pbAsset) || PB_ASSETS[0], P = pbPaths(k, A[0]);
  const sel = el('select', { class: 'mini-select' }, ...PB_ASSETS.map(([id, l]) => el('option', { value: id, text: l }))); sel.value = A[0];
  sel.addEventListener('change', () => { state.pbAsset = sel.value; c.render(); cards.pb_events.render(); });
  c.subEl.replaceChildren(el('span', { class: 'muted small', text: 'Asset: ' }), sel, el('span', { class: 'muted small', text: ` · ${ev[1]}` }));
  if (P.length < 2) return setEmpty(c, `Too few ${ev[0].toLowerCase()} events with ${A[1]} data.`);
  const xs = [...Array(25)].map((_, j) => j - 12), unit = A[2] === 'bp' ? 'bp' : '%', f = v => sign(v) + fmtNum(Math.abs(v), unit === 'bp' ? 0 : 1) + unit;
  const o = baseOpt();
  o.series = [...P.map(p => line(new Date(p.t).getUTCFullYear() + '', xs.map((x, j) => [x, p.path[j]]).filter(q => q[1] != null), hexA(tok('--muted'), 0.35), { lineStyle: { width: 1, color: hexA(tok('--muted'), 0.35) }, silent: true })),
    line('Median of all events', xs.map(x => [x, pbMedAt(P, x)]), col(0), { lineStyle: { width: 3, color: col(0) } })];
  const last = pbEvents(k).slice(-1)[0], since = last ? Math.round((state.latest - last) / (30.44 * DAY)) : null;
  if (since != null && since <= 12) { const cur = pbPaths(k, A[0]).find(p => p.t === last); if (cur) o.series.push(line(`Now (since ${monthLab(last)})`, xs.slice(0, 13 + since).map((x, j) => [x, cur.path[j]]).filter(q => q[1] != null), col(1), { lineStyle: { width: 2.5, color: col(1) } })); }
  o.xAxis = { type: 'value', min: -12, max: 12, interval: 3, name: 'months from the event', nameLocation: 'middle', nameGap: 24, nameTextStyle: { color: tok('--muted'), fontSize: 11 }, axisLabel: { color: tok('--muted'), fontSize: 11, formatter: v => v > 0 ? '+' + v : v }, splitLine: { show: false } };
  o.yAxis = valAxis(v => fmtNum(v, 0) + unit); o.grid.bottom = 28; o.legend.data = o.series.slice(-2).map(s => s.name);
  o.tooltip = { ...o.tooltip, trigger: 'item', formatter: p => `${esc(p.seriesName)}: ${f(p.value[1])} at ${p.value[0] > 0 ? '+' : ''}${p.value[0]}m` };
  o.series.push({ type: 'line', data: [], markLine: { silent: true, symbol: 'none', lineStyle: { color: tok('--axis'), type: 'dashed' }, label: { show: false }, data: [{ xAxis: 0 }, { yAxis: 0 }] } });
  inst(c).setOption(o, true);
  c.csv = [['Event', ...xs.map(x => 'm' + x)], ...P.map(p => [iso(p.t), ...p.path]), ['Median', ...xs.map(x => pbMedAt(P, x))]];
  const m12 = pbMedAt(P, 12), up12 = P.filter(p => p.path[24] != null && p.path[24] > 0).length / P.filter(p => p.path[24] != null).length * 100;
  setNote(c, `After a ${ev[0].toLowerCase()}, ${A[1]} has moved a median ${m12 == null ? '–' : f(m12)} over the next 12 months, ${A[2] === 'bp' ? 'rising' : 'up'} ${fmtNum(up12, 0)}% of the time (${P.length} events since ${new Date(P[0].t).getUTCFullYear()}). Grey = each event; blue = median; ${since != null && since <= 12 ? 'red = the latest event, so far.' : 'the latest event was ' + (since != null ? since + ' months ago.' : '–')} History, not a forecast: few events, each different.`);
  setSource(c, 'FRED, Yahoo Finance, Shiller (long S&P); calculated');
}
function renderPbTable(c) {
  const b = htmlBody(c), k = state.pbEvent, heads = ['Asset', 'n', '1M', '3M', '6M', '12M', 'Up 3M', 'Up 12M'], tb = el('tbody'), csv = [heads];
  for (const [id, lab, kind] of PB_ASSETS) {
    const P = pbPaths(k, id); if (P.length < 2) continue;
    const f = v => v == null ? '–' : sign(v) + fmtNum(Math.abs(v), kind === 'bp' ? 0 : 1) + (kind === 'bp' ? 'bp' : '%');
    const up = j => { const L = P.filter(p => p.path[j + 12] != null); return L.length ? L.filter(p => p.path[j + 12] > 0).length / L.length * 100 : null; };
    const vals = [1, 3, 6, 12].map(j => pbMedAt(P, j));
    tb.append(el('tr', { class: 'row' + (id === state.pbAsset ? ' sel' : ''), style: 'cursor:pointer', onclick: () => { state.pbAsset = id; ['pb_chart', 'pb_table'].forEach(x => cards[x].render()); } },
      el('td', { class: 'l', text: lab }), el('td', { class: 'num muted', text: P.length }), ...vals.map(v => el('td', { class: 'num ' + (v == null ? '' : v > 0 ? 'up' : 'dn'), text: f(v) })),
      el('td', { class: 'num', text: up(3) == null ? '–' : fmtNum(up(3), 0) + '%' }), el('td', { class: 'num strong', text: up(12) == null ? '–' : fmtNum(up(12), 0) + '%' })));
    csv.push([lab, P.length, ...vals, up(3), up(12)]);
  }
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table' }, el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i ? '' : 'l' })))), tb)));
  c.csv = csv;
  setNote(c, `Median change after each ${PB_EVENTS[k][0].toLowerCase()}; Up = how often it was up (yields and spreads: rising); n = events with data. Event counts differ because histories start at different dates. Click a row to chart it.`);
  setSource(c, 'FRED, Yahoo Finance; calculated');
}
function renderPbEvents(c) {
  const b = htmlBody(c), E = pbEvents(state.pbEvent).slice().reverse();
  if (!E.length) { b.append(el('div', { class: 'empty', text: 'No events in the data.' })); return; }
  const since = Math.round((state.latest - E[0]) / (30.44 * DAY));
  b.append(el('p', { class: 'strong', text: `Latest: ${monthLab(E[0])} (${since} month${since === 1 ? '' : 's'} ago)` }), el('ul', { class: 'pb-list' }, ...E.slice(0, 18).map(t => el('li', { text: monthLab(t) }))));
  setNote(c, `${E.length} events found. ${PB_EVENTS[state.pbEvent][1]}`);
}

// ------------------------------------------------------------------ WP46. Earnings dates on the Calendar (from structured.json)
const ER_KEY = ['AAPL', 'MSFT', 'NVDA', 'GOOGL', 'AMZN', 'META', 'AVGO', 'TSLA', 'JPM', 'TSM'];   // flagged as key events (Weekly brief week ahead)
let erAdded = false;
CAL_REGIONS.push('Earnings'); state.calRegions.add('Earnings');   // the chip exists from the start; the dates arrive with structured.json
function addEarningsToCal() {
  if (erAdded || !CAL || !CAL.events || !SPD || !SPD.earnings) return; erAdded = true;
  for (const [sym, e] of Object.entries(SPD.earnings)) {
    CAL.events.push({ d: e.d, region: 'Earnings', name: `${SP_SHORT(sym)} (${sym}) earnings`, kind: 'Data', conf: 'Estimated', hi: ER_KEY.includes(sym),
      sgt: e.when === 'after close' ? '≈04:05 (+1 day)' : e.when === 'before open' ? '≈20:00' : '', src: 'Nasdaq',
      detail: [e.when ? `${e.when} (US)` : '', e.eps ? `EPS forecast ${e.eps}` : '', e.move ? `options imply a ±${fmtNum(e.move, 1)}% move` : ''].filter(Boolean).join('; ') + '. Date as listed by Nasdaq; may change.' });
  }
  CAL.events.sort((a, b) => a.d.localeCompare(b.d));
}

// WP47 (the model portfolio stress test) moved to port.js with the portfolio allocator (Design plan 4).

// ------------------------------------------------------------------ WP48. Credit cycle (Stress & Signposts → Credit cycle)
function renderCcStd(c) {
  if (!has('SLOOS_CI', 'HY_OAS')) return setEmpty(c, 'Waiting for data.');
  drawPair(c, { name: 'Banks tightening business-lending standards, net %', data: pts(S.SLOOS_CI, state.from, state.to) }, { name: 'US high-yield spread, %', data: pts(S.HY_OAS, state.from, state.to) },
    { fmtA: v => fmtNum(v, 1) + '%', fmtB: v => fmtNum(v, 2) + '%', axisA: v => fmtNum(v, 0) + '%', axisB: v => fmtNum(v, 1) + '%', zeroA: true });
  const a = asOf(S.SLOOS_CI, state.to), cc = has('SLOOS_CC') ? asOf(S.SLOOS_CC, state.to) : null;
  setNote(c, `${a ? fmtNum(a.v, 1) + '% of banks net are tightening business-lending standards' : ''}${cc ? ` (credit cards: ${fmtNum(cc.v, 1)}%)` : ''}, ${monthLab(a.t)}. Tighter standards have tended to come before wider credit spreads and defaults; above 20% has preceded every recession since 1990. Quarterly survey (Fed SLOOS).`);
  setSource(c, 'Federal Reserve SLOOS via FRED (DRTSCILM, DRTSCLCC); ICE BofA via FRED');
}
function renderCcDelinq(c) {
  const ids = ['DELINQ_ALL', 'DELINQ_BUS', 'DELINQ_CC'].filter(id => has(id)); if (!ids.length) return setEmpty(c, 'Waiting for data.');
  drawLines(c, ids.map(id => ({ name: S[id].label, data: pts(S[id], state.from, state.to) })), { fmt: v => fmtNum(v, 2) + '%', axisFmt: v => fmtNum(v, 0) + '%', areas: recessionAreas(state.from, state.to), endLabels: false });
  const a = asOf(S[ids[0]], state.to), b = asOf(S[ids[0]], addMonths(a.t, -12));
  setNote(c, `All bank loans ${fmtNum(a.v, 2)}% delinquent (${monthLab(a.t)}), ${b ? (a.v > b.v ? 'up' : 'down') + ' from ' + fmtNum(b.v, 2) + '% a year earlier' : ''}. Delinquencies rise late in the cycle; credit cards turn first.`);
  setSource(c, 'Federal Reserve via FRED (DRALACBS, DRBLACBS, DRCCLACBS), quarterly');
}
function renderCcCcc(c) {
  if (!has('CCC_OAS', 'BB_OAS')) return setEmpty(c, 'Waiting for data.');
  const s2 = combine(S.CCC_OAS, S.BB_OAS, (a, b) => (a - b) * 100, { label: 'CCC − BB spread' }, 5 * DAY), q = pctRank(s2, state.latest, 10);
  drawLines(c, [{ name: 'CCC & lower minus BB spread, bp', data: pts(s2, state.from, state.to) }], { fmt: v => fmtNum(v, 0) + 'bp', axisFmt: v => fmtNum(v, 0), areas: recessionAreas(state.from, state.to) });
  setNote(c, `${q ? fmtNum(q.v, 0) + 'bp, ' + ordF(q.p) + ' percentile of 10 years' : ''}. The gap between the weakest and the best junk bonds: it widens first when lenders start to worry about defaults.`);
  setSource(c, 'ICE BofA via FRED (archived by this dashboard); calculated');
}
function renderCcCredit(c) {
  const L = []; if (has('BANK_CREDIT')) L.push({ name: 'Bank credit, % YoY', data: pts(yoyOf('BANK_CREDIT', 52), state.from, state.to) });
  if (has('CI_LOANS')) L.push({ name: 'Business (C&I) loans, % YoY', data: pts(yoyOf('CI_LOANS', 12), state.from, state.to) });
  if (!L.length) return setEmpty(c, 'Waiting for data.');
  drawLines(c, L, { fmt: v => pctF1(v), axisFmt: v => fmtNum(v, 0) + '%', zero: true, areas: recessionAreas(state.from, state.to), endLabels: false });
  setNote(c, 'Growth of credit from US commercial banks. Lending usually slows before and through downturns as standards tighten.');
  setSource(c, 'Federal Reserve H.8 via FRED (TOTBKCR weekly, BUSLOANS monthly)');
}

// ------------------------------------------------------------------ WP49. Gold (Markets → Gold)
function renderGoldReal(c) {
  if (!has('GOLD', 'REAL10Y')) return setEmpty(c, 'Waiting for data.');
  drawPair(c, { name: 'Gold, USD/oz', data: pts(S.GOLD, state.from, state.to) }, { name: 'US 10Y real yield (TIPS), %', data: pts(S.REAL10Y, state.from, state.to) },
    { fmtA: v => fmtNum(v, 0), fmtB: v => fmtNum(v, 2) + '%', axisA: v => fmtNum(v, 0), axisB: v => fmtNum(v, 1) + '%' });
  const r = typeof corrW === 'function' ? corrW(S.GOLD, S.REAL10Y, state.from, state.to) : null;
  setNote(c, `For years gold moved against the real yield (what bonds pay after inflation): the lower it, the cheaper it is to hold a metal that pays nothing. Central-bank buying has weakened that link since 2022.${r != null ? ` Correlation of weekly changes over this range: ${r >= 0 ? '+' : '−'}${fmtNum(Math.abs(r), 2)}.` : ''}${futLineNote(['GOLD'])}`);
  setSource(c, 'Yahoo Finance (GC=F); FRED (DFII10)');
}
function renderGoldDxy(c) {
  if (!has('GOLD', 'DXY')) return setEmpty(c, 'Waiting for data.');
  drawPair(c, { name: 'Gold, USD/oz', data: pts(S.GOLD, state.from, state.to) }, { name: 'US dollar index', data: pts(S.DXY, state.from, state.to) },
    { fmtA: v => fmtNum(v, 0), fmtB: v => fmtNum(v, 1), axisA: v => fmtNum(v, 0), axisB: v => fmtNum(v, 0) });
  setNote(c, `Gold is priced in dollars, so a weaker dollar usually lifts it.${futLineNote(['GOLD'])}`);
  setSource(c, 'Yahoo Finance');
}
function renderGoldCcy(c) {
  if (!has('GOLD')) return setEmpty(c, 'Waiting for data.');
  const L = [['USD', 'Gold in US dollars'], ['MYR', 'Gold in ringgit'], ['SGD', 'Gold in Singapore dollars']].map(([ccy, n]) => ({ name: n, data: rebase(inCcy('GOLD', ccy), state.from, state.to) })).filter(x => x.data.length);
  drawLines(c, L, { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0), hlines: [{ y: 100 }] });
  const r = id => { const s2 = inCcy('GOLD', id), a = asOf(s2, state.to), b = asOf(s2, state.from); return a && b ? pctF1((a.v / b.v - 1) * 100) : '–'; };
  setNote(c, `Over this range: ${r('USD')} in US dollars, ${r('MYR')} in ringgit, ${r('SGD')} in Singapore dollars. For a Malaysian client the ringgit line is the one that counts.${futLineNote(['GOLD'])}`);
  setSource(c, 'Yahoo Finance; converted at daily FX');
}
function renderGoldRatio(c) {
  if (!has('GOLD', 'SILVER')) return setEmpty(c, 'Waiting for data.');
  const r = combine(S.GOLD, S.SILVER, (a, b) => a / b, { label: 'Gold ÷ silver' }, 4 * DAY), q = pctRank(r, state.latest, 10);
  drawLines(c, [{ name: 'Gold ÷ silver (ounces of silver per ounce of gold)', data: pts(r, state.from, state.to) }], { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0) });
  setNote(c, `${q ? fmtNum(q.v, 1) + ', ' + ordF(q.p) + ' percentile of 10 years' : ''}. A high ratio = silver cheap against gold; it tends to fall when industry and risk appetite recover.`);
  setSource(c, 'Yahoo Finance; calculated');
}
// Design plan 11, chart 8 (owner's request, 7 Dec 2026): the market value of the US Treasury's gold (261.5 million troy ounces, the stock
// since the early 2000s and within 1% of it since 1980) at the IMF's monthly average price, as % of the monetary base (currency in
// circulation plus bank reserves). Monthly from Jan 1992, the start of the live free monthly price; months both have only.
const UST_GOLD_OZ = 261.5e6;
// Design plan 11, chart 12 (owner's request, 7 Dec 2026): China's M2, % on a year as published (PBoC figures read from Eastmoney's table,
// from Jan 2008), against the IMF's monthly gold price, % on a year, two axes, with the lead slider (M2 moved forward, 0 to 24 months).
// The note gives the correlation at the chosen shift over the dates shown, and before and from 2017 when the range covers both.
function renderGoldCn(c) {
  if (!has('CN_M2_YOY', 'GOLD_IMF')) return setEmpty(c, 'China’s M2 and the IMF gold price arrive with the next data refresh.');
  const k = +state.goldCnShift || 0, M = S.CN_M2_YOY, G = yoyOf('GOLD_IMF');
  const lead = k ? { t: M.t.map(t => addMonths(t, k)), v: M.v, _src: M } : M, xmax = k ? addMonths(state.to, k) : state.to;
  drawPair(c, { name: k ? `China M2, % on a year, moved forward ${k} month${k > 1 ? 's' : ''}` : 'China M2, % on a year', data: pts(lead, state.from, xmax) },
    { name: 'Gold price, % on a year', data: pts(G, state.from, state.to) },
    { fmtA: v => fmtNum(v, 1) + '%', fmtB: v => sign(v) + fmtNum(Math.abs(v), 1) + '%', axisA: v => fmtNum(v, 0) + '%', axisB: v => fmtNum(v, 0) + '%', zeroB: true });
  if (k) c.inst.setOption({ xAxis: c.pairMode === 'stack' ? [{ max: xmax }, { max: xmax }] : { max: xmax } });
  const gm = new Map(G.t.map((t, i) => [t, G.v[i]])), cut = Date.UTC(2017, 0, 1), P = [];   // M2 at t against gold at t + k, gold months inside the range shown
  M.t.forEach((t, i) => { const u = addMonths(t, k), y = gm.get(u); if (u >= state.from && u <= state.to && y != null) P.push([u, M.v[i], y]); });
  const corr = ps => ps.length >= 24 ? pearson(ps.map(p => p[1]), ps.map(p => p[2])) : null, r = corr(P);
  const A = P.filter(p => p[0] < cut), B = P.filter(p => p[0] >= cut), ra = corr(A), rb = corr(B);
  const yr = t => new Date(t).getUTCFullYear(), say = (x, n) => x == null ? 'not measurable (too few months)' : `${Math.abs(x) < 0.005 ? '0.00' : sign(x) + fmtNum(Math.abs(x), 2)} (${n} months)`;
  const m = M.t.length - 1, g = G.t.length - 1;
  setNote(c, `With China’s M2 ${k ? `moved forward ${k} month${k > 1 ? 's' : ''}` : 'as it is'}, its correlation with gold’s change on a year over the dates shown is ${say(r, P.length)}`
    + (A.length >= 24 && B.length >= 24 ? `: ${say(ra, A.length)} for ${yr(A[0][0])}–2016 and ${say(rb, B.length)} from 2017.` : '.')
    + ` In ${monthLab(M.t[m])} M2 was ${fmtNum(M.v[m], 1)}% higher than a year before; in ${monthLab(G.t[g])} gold averaged ${sign(G.v[g])}${fmtNum(Math.abs(G.v[g]), 1)}% on a year. `
    + 'M2 growth is as the People’s Bank of China publishes it (month-end, % on a year), read from Eastmoney’s table of the official figures because the bank’s own pages cannot be read by a program; every reading is archived. '
    + 'Gold is the IMF’s monthly average of the London afternoon fix. The line starts in January 2009, a year after the M2 table begins. '
    + 'The slider moves M2 forward by whole months to compare it with gold later on; it starts at 0 and nothing is assumed about a lead.');
  setSource(c, 'People’s Bank of China via Eastmoney data centre (M2 growth); IMF primary commodity prices (PCPS, gold); calculated');
}
function renderGoldBase(c) {
  if (!has('GOLD_IMF', 'MBASE')) return setEmpty(c, 'The IMF gold price and the monetary base arrive with the next data refresh.');
  const r = combine(S.GOLD_IMF, S.MBASE, (g, b) => UST_GOLD_OZ * g / 1e9 / b * 100, { id: 'GOLD_COVER', label: 'Gold cover of the monetary base', unit: '%' }, DAY);   // same month only
  if (!r.t.length) return setEmpty(c, 'No month with both series yet.');
  const avg = r.v.reduce((a, b) => a + b, 0) / r.v.length, y0 = new Date(r.t[0]).getUTCFullYear();
  drawLines(c, [{ name: 'US Treasury gold at market value, % of the monetary base', data: pts(r, state.from, state.to) }],
    { fmt: v => fmtNum(v, 1) + '%', axisFmt: v => fmtNum(v, 0) + '%', hlines: [{ y: avg, label: `average since ${y0}: ${fmtNum(avg, 1)}%` }], endLabels: false });
  const n = r.v.length - 1, L = r.v[n], t = r.t[n], g = asOf(S.GOLD_IMF, t), b = asOf(S.MBASE, t);
  let pk = 0, lo = 0; r.v.forEach((v, i) => { if (v > r.v[pk]) pk = i; if (v < r.v[lo]) lo = i; });
  setNote(c, `In ${monthLab(t)} the Treasury’s gold was worth ${fmtNum(L, 1)}% of the monetary base, ${L >= avg ? 'above' : 'below'} its ${y0}–${new Date(t).getUTCFullYear()} average of ${fmtNum(avg, 1)}%; `
    + `the high was ${fmtNum(r.v[pk], 1)}% (${monthLab(r.t[pk])}) and the low ${fmtNum(r.v[lo], 1)}% (${monthLab(r.t[lo])}). `
    + `261.5 million troy ounces × the month’s average gold price (IMF, London afternoon fix: $${fmtNum(g.v, 0)} an ounce) over the monetary base, currency in circulation plus bank reserves (Federal Reserve: $${fmtNum(b.v / 1000, 2)}tn). `
    + 'The ounces are the Treasury’s stock since the early 2000s, within 1% of it since 1980. The line starts in January 1992 because that is as far back as a live free monthly gold price goes; the World Bank’s longer series was found only in files that stop in 2025. '
    + 'A measure of the gold’s market value against the base, not of any link between them: the dollar has not been convertible into gold since 1971.');
  setSource(c, 'IMF primary commodity prices (PCPS, gold); Federal Reserve via FRED (BOGMBASE); calculated');
}
function renderGoldVol(c) {
  if (!has('SP_GVZ')) return setEmpty(c, 'Waiting for data.');
  const g = typeof spU === 'function' ? spU('GOLD') : null, M = SPD && SPD._meta, i1 = M ? M.mny.indexOf(1) : -1;
  drawLines(c, [{ name: 'Gold implied volatility (Cboe GVZ)', data: pts(S.SP_GVZ, state.from, state.to) }], { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0) });
  const q = pctRank(S.SP_GVZ, state.latest, 10), term = g && g.surf && i1 >= 0 ? ['1M', '3M', '6M', '1Y'].map((l, i) => `${l} ${fmtNum(g.surf[i][i1] * 100, 1)}%`).join(', ') : '';
  setNote(c, `Gold volatility at its ${q ? ordF(q.p) : '–'} percentile of 10 years. Higher = gold-linked ELNs and DCIs pay more (see Structured products).${term ? ` Implied vol by tenor (GLD options): ${term}.` : ''}`);
  setSource(c, 'Cboe (GVZ, GLD options)');
}

// ------------------------------------------------------------------ WP50. Country ETFs: yields and money flows (Asia ex-Japan → Across Asia)
let ETFS = null, etfLoading = null;
function loadEtfs() {
  if (!etfLoading) etfLoading = loadJSON('data/etfs.json').then(d => { ETFS = d;
    for (const [id, x] of Object.entries(d)) if (id.startsWith('ETF_') && x && x.d) { S[id] = { id, ...x, t: x.d.map(v => v * DAY), v: x.v }; delete S[id].d; } return d; }).catch(() => { ETFS = { funds: {} }; return ETFS; });
  return etfLoading;
}
function etfFlow(t, days) {   // USD flowing in (+) or out (−) over the last `days`: change in shares × NAV each day
  const sh = S['ETF_SH_' + t], nav = S['ETF_NAV_' + t]; if (!sh || sh.t.length < 2) return null;
  const end = sh.t[sh.t.length - 1], from = end - days * DAY; if (sh.t[0] > from + 2 * DAY) return null;
  let f = 0; for (let i = 1; i < sh.t.length; i++) if (sh.t[i] > from) { const n = asOf(nav, sh.t[i]); f += (sh.v[i] - sh.v[i - 1]) * (n ? n.v : 0); }
  return f;
}
function renderEtfFlows(c) {
  const b = htmlBody(c); if (!ETFS) { loadEtfs().then(() => c.render()); b.append(el('div', { class: 'empty', text: 'Loading…' })); return; }
  const F = ETFS.funds || {}; if (!Object.keys(F).length) { b.append(el('div', { class: 'empty', text: 'Fund data arrives with the next data run.' })); return; }
  const heads = ['Fund', 'Market', 'NAV', '12M yield', 'Net assets', 'Flow 1W', 'Flow 1M', 'Flow 3M'], tb = el('tbody'), csv = [heads];
  const fm = (v, a) => v == null ? '–' : `${sign(v)}$${fmtNum(Math.abs(v) / 1e6, 0)}m (${sign(v)}${fmtNum(Math.abs(v) / a * 100, 1)}%)`;
  // a flow not yet in shows "–" with the reason on hover: the record of a fund's shares must cover the window (9 Dec 2026)
  const WIN = [7, 31, 92], why = (t, d) => { const sh = S['ETF_SH_' + t]; return !sh || sh.t.length < 2 ? 'No record of this fund’s shares yet'
    : `Needs ${d} days of records: the dashboard began recording this fund on ${nice(sh.t[0])}, so this column fills from about ${nice(sh.t[0] + (d - 2) * DAY)}`; };
  for (const [t, x] of Object.entries(F)) {
    const fl = WIN.map(d => etfFlow(t, d));
    tb.append(el('tr', { class: 'row' }, el('td', { class: 'l', text: t }), el('td', { class: 'l', text: x.name }), el('td', { class: 'num', text: fmtNum(x.nav, 2) }),
      el('td', { class: 'num', text: x.yield != null ? fmtNum(x.yield, 2) + '%' : '–', title: x.yield_date ? 'as of ' + x.yield_date : '' }), el('td', { class: 'num', text: '$' + fmtNum(x.assets / 1e9, 2) + 'bn' }),
      ...fl.map((v, i) => el('td', { class: 'num ' + (v == null ? 'muted' : v > 0 ? 'up' : v < 0 ? 'dn' : ''), text: fm(v, x.assets), title: v == null ? why(t, WIN[i]) : '' }))));
    csv.push([t, x.name, x.nav, x.yield, x.assets, ...fl]);
  }
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table' }, el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i < 2 ? 'l' : '' })))), tb)));
  c.csv = csv;
  setNote(c, `Money moving into or out of the main US-listed country funds (shares created or redeemed × NAV): a partial stand-in for foreign flows into each market. The dashboard started recording on ${ETFS._meta && ETFS._meta.since ? ETFS._meta.since : '12 Nov 2026'}, so flows fill in over the coming weeks; – = not enough days yet. 12M yield = trailing distribution yield.`);
  setSource(c, 'iShares fund pages (NAV, yield, net assets, shares outstanding); calculated');
}

// ------------------------------------------------------------------ BANKS AND CREDIT from central banks (IMF FSI, Bank Negara, MAS)
// For markets FRED does not cover: bad-loan ratios and bank capital for 15 economies, Malaysia's household loan
// applications and approvals, Singapore's bank lending. Data: data/banks.json (pipeline/banks.py).
let BANKS = null, bkLoading = null;
function loadBanks() {
  if (!bkLoading) bkLoading = loadJSON('data/banks.json').then(d => { BANKS = d;
    for (const [id, x] of Object.entries(d)) if (!id.startsWith('_') && x && x.d) { S[id] = { id, ...x, t: x.d.map(v => v * DAY), v: x.v }; delete S[id].d; }
    return d; }).catch(() => { BANKS = { _meta: {} }; return BANKS; });
  return bkLoading;
}
const bkWait = c => { if (BANKS) return false; loadBanks().then(() => c.render()); setEmpty(c, 'Loading…'); return true; };
const BK_ORDER = ['MYS', 'IDN', 'THA', 'PHL', 'IND', 'CHN', 'HKG', 'JPN', 'AUS', 'USA', 'GBR', 'DEU', 'FRA', 'ITA', 'ESP', 'SGP', 'KOR'];
function renderBkTable(c) {
  const b = htmlBody(c); if (!BANKS) { loadBanks().then(() => c.render()); b.append(el('div', { class: 'empty', text: 'Loading…' })); return; }
  const C = (BANKS._meta || {}).countries || {}, heads = ['Economy', 'Bad loans', '1Y change', 'Highest on record', 'Pct of its history', 'Tier 1 capital', 'Return on equity', 'Credit growth', 'As of'];
  const tb = el('tbody'), csv = [heads];
  for (const iso3 of BK_ORDER) {
    const id = 'FSI_NPL_' + iso3; if (!has(id)) continue;
    const s = S[id], a = asOf(s, state.latest), b1 = asOf(s, addMonths(a.t, -12)), mx = Math.max(...s.v), mi = s.v.indexOf(mx), pct = s.v.filter(v => v <= a.v).length / s.v.length * 100;
    const lv = k => has(k) ? asOf(S[k], state.latest) : null, t1 = lv('FSI_T1_' + iso3), roe = lv('FSI_ROE_' + iso3), cg = lv('FSI_CRG_' + iso3);
    const ch = b1 ? a.v - b1.v : null, q = d => { const x = new Date(d); return `Q${Math.floor(x.getUTCMonth() / 3) + 1} ${x.getUTCFullYear()}`; };
    tb.append(el('tr', { class: 'row' + (iso3 === 'MYS' ? ' sel' : '') }, el('td', { class: 'l', text: C[iso3] || iso3 }), el('td', { class: 'num strong', text: fmtNum(a.v, 2) + '%' }),
      el('td', { class: 'num ' + (ch == null ? '' : ch > 0.05 ? 'dn' : ch < -0.05 ? 'up' : ''), text: ch == null ? '–' : sign(ch) + fmtNum(Math.abs(ch), 2) + 'pp' }),
      el('td', { class: 'num muted', text: `${fmtNum(mx, 1)}% (${new Date(s.t[mi]).getUTCFullYear()})` }), el('td', { class: 'num', text: ordF(pct) }),
      el('td', { class: 'num', text: t1 ? fmtNum(t1.v, 1) + '%' : '–' }), el('td', { class: 'num', text: roe ? fmtNum(roe.v, 1) + '%' : '–' }),
      el('td', { class: 'num', text: cg ? pctF1(cg.v) : '–' }), el('td', { class: 'num muted', text: q(a.t) })));
    csv.push([C[iso3] || iso3, a.v, ch, mx, pct, t1 && t1.v, roe && roe.v, cg && cg.v, iso(a.t)]);
  }
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table' }, el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i ? '' : 'l' })))), tb)));
  c.csv = csv;
  setNote(c, 'Bad loans = non-performing loans as a share of all bank loans, as each central bank reports it to the IMF (definitions differ a little between countries, so compare each against its own history). Rising bad loans with falling capital is the warning sign. Singapore and Korea no longer report this series to the IMF (they stopped in 2019 and 2024), so they are left out; Singapore’s bank lending is on its Economy page.');
  setSource(c, 'IMF Financial Soundness Indicators (FSIC), from each central bank; quarterly');
}
function renderBkChart(c) {
  if (bkWait(c)) return;
  const ids = ['MYS', 'THA', 'IDN', 'PHL', 'IND', 'CHN', 'HKG', 'USA'].map(x => 'FSI_NPL_' + x).filter(id => has(id)); if (!ids.length) return setEmpty(c, 'Waiting for data.');
  drawLines(c, ids.map(id => ({ name: S[id].label.split(':')[0] + ' bad loans', data: pts(S[id], state.from, state.to) })), { fmt: v => fmtNum(v, 2) + '%', axisFmt: v => fmtNum(v, 0) + '%', endLabels: false });
  setNote(c, 'Non-performing loans as a share of all bank loans, quarterly. Malaysia in colour first; hover a name to bring another forward.');
  setSource(c, 'IMF Financial Soundness Indicators (FSIC)');
}
const avg3 = s => { const t = [], v = []; for (let i = 2; i < s.v.length; i++) { t.push(s.t[i]); v.push((s.v[i] + s.v[i - 1] + s.v[i - 2]) / 3); } return { t, v }; };
const yoy3 = s => { const a = avg3(s), t = [], v = []; for (let i = 12; i < a.v.length; i++) if (a.v[i - 12]) { t.push(a.t[i]); v.push((a.v[i] / a.v[i - 12] - 1) * 100); } return { t, v }; };
function renderMyHhFlow(c) {
  if (bkWait(c)); if (!BANKS) return; if (!has('MY_HH_APPLIED', 'MY_HH_APPROVED')) return setEmpty(c, 'Waiting for data.');
  const ap = avg3(S.MY_HH_APPLIED), ok = avg3(S.MY_HH_APPROVED), rate = { t: [], v: [] };
  ap.t.forEach((t, i) => { const j = ok.t.indexOf(t); if (j >= 0 && ap.v[i]) { rate.t.push(t); rate.v.push(ok.v[j] / ap.v[i] * 100); } });
  drawPair(c, { name: 'Household loan applications, % YoY (3-month average)', data: pts(yoy3(S.MY_HH_APPLIED), state.from, state.to) }, { name: 'Share of applications approved, % (3-month average)', data: pts(rate, state.from, state.to) },
    { fmtA: v => pctF1(v), fmtB: v => fmtNum(v, 1) + '%', axisA: v => fmtNum(v, 0) + '%', axisB: v => fmtNum(v, 0) + '%', zeroA: true });
  const a = asOf(S.MY_HH_APPLIED, state.latest), r = asOf(rate, state.latest), y = asOf(yoy3(S.MY_HH_APPLIED), state.latest);
  setNote(c, `Applications for homes, cars, cards, personal use and securities came to RM${fmtNum(a.v, 1)}bn in ${monthLab(a.t)}, ${y ? (y.v >= 0 ? 'up ' : 'down ') + fmtNum(Math.abs(y.v), 1) + '% on a year' : ''} and ${r ? fmtNum(r.v, 0) + '% approved' : ''}. Applications lead lending: a fall in demand or in the approval rate tends to show up in loan growth and consumption months later. All borrowers, by purpose of loan: households hold nearly all home, car, card and personal loans, and about 70% of loans to buy securities (October 2026).`);
  setSource(c, 'Bank Negara Malaysia open data (loans by purpose); to June 2021 via data.gov.my; calculated');
}
function renderMyHhPurpose(c) {
  if (bkWait(c)); if (!BANKS) return;
  const L = [['PROPERTY', 'Homes'], ['CARS', 'Cars'], ['CARDS', 'Credit cards'], ['PERSONAL', 'Personal loans']].filter(([k]) => has('MY_HH_APPLIED_' + k))
    .map(([k, n]) => ({ name: `${n} (applications, % YoY)`, data: pts(yoy3(S['MY_HH_APPLIED_' + k]), state.from, state.to) }));
  if (!L.length) return setEmpty(c, 'Waiting for data.');
  drawLines(c, L, { fmt: v => pctF1(v), axisFmt: v => fmtNum(v, 0) + '%', zero: true, endLabels: false });
  setNote(c, 'Loan applications by purpose, year-on-year change of the 3-month average. Homes and cars are the big-ticket, rate-sensitive ones; credit cards and personal loans react first when household cash flow is squeezed. All borrowers, by purpose of loan: households hold nearly all of these.');
  setSource(c, 'Bank Negara Malaysia open data (loans by purpose); to June 2021 via data.gov.my; calculated');
}
function renderMyBanks(c) {
  if (bkWait(c)); if (!BANKS) return; if (!has('FSI_NPL_MYS', 'FSI_T1_MYS')) return setEmpty(c, 'Waiting for data.');
  drawPair(c, { name: 'Malaysia: bad loans, % of all loans', data: pts(S.FSI_NPL_MYS, state.from, state.to) }, { name: 'Malaysia: Tier 1 capital, % of risk-weighted assets', data: pts(S.FSI_T1_MYS, state.from, state.to) },
    { fmtA: v => fmtNum(v, 2) + '%', fmtB: v => fmtNum(v, 1) + '%', axisA: v => fmtNum(v, 1) + '%', axisB: v => fmtNum(v, 0) + '%' });
  const a = asOf(S.FSI_NPL_MYS, state.latest), r = has('FSI_ROE_MYS') ? asOf(S.FSI_ROE_MYS, state.latest) : null;
  setNote(c, `Malaysian banks’ bad loans are ${fmtNum(a.v, 2)}% of all loans (${monthLab(a.t)}), with return on equity ${r ? fmtNum(r.v, 1) + '%' : '–'}. Bad loans near their lows with strong capital = room to keep lending. Quarterly, as Bank Negara reports it to the IMF.`);
  setSource(c, 'IMF Financial Soundness Indicators (FSIC), reported by Bank Negara Malaysia');
}
function renderSgLoans(c) {
  if (bkWait(c)); if (!BANKS) return;
  const L = [['SG_LOANS', 'All loans'], ['SG_LOANS_BUS', 'Business loans'], ['SG_LOANS_CONS', 'Consumer loans'], ['SG_LOANS_HOUSING', 'Housing loans']].filter(([k]) => has(k))
    .map(([k, n]) => ({ name: `${n}, % YoY`, data: pts(yoyOf(k, 12), state.from, state.to) }));
  if (!L.length) return setEmpty(c, 'Waiting for data.');
  drawLines(c, L, { fmt: v => pctF1(v), axisFmt: v => fmtNum(v, 0) + '%', zero: true, endLabels: false });
  setNote(c, 'Growth of Singapore commercial banks’ loans to residents. The current MAS series starts in July 2021, so growth rates start in mid-2022.');
  setSource(c, 'MAS via SingStat (M701091)');
}

// ------------------------------------------------------------------ build and wiring
const EXTRA_RENDER = { fixed: ['inc_menu', 'inc_chart'], stress: ['cc_std', 'cc_ebp', 'cc_delinq', 'cc_ccc', 'cc_credit', 'bk_table', 'bk_chart'], markets: ['gold_real', 'gold_dxy', 'gold_ccy', 'gold_ratio', 'gold_vol', 'gold_base', 'gold_cn'] };   // pages whose own render function lists its cards: render these too
SUBTABS.fixed.push(['Income menu', ['inc_menu', 'inc_chart']]);
SUBTABS.regime.push(['Playbook', ['pb_chart', 'pb_table', 'pb_events', 'la_chart'], 'Leading']);
SUBTABS.asia[0][1].push('etf_flows');   // Asia ex-Japan → Across Asia
SUBTABS.stress.push(['Credit cycle', ['cc_std', 'cc_ebp', 'cc_credit', 'cc_delinq', 'cc_ccc']]);
SUBTABS.stress.push(['Bank health', ['bk_table', 'bk_chart']]);
SUBTABS.my.push(['Credit', ['#sa_my_credit', 'my_hh_flow', 'my_hh_purpose', 'my_banks']]);   // part of Malaysia's Economy, split for height
SUBTABS.sg.find(x => x[0] === 'Economy')[1].push('sg_loans');
SUBTABS.markets.push(['Gold', ['gold_ccy', 'gold_real', 'gold_dxy', 'gold_cn', 'gold_ratio', 'gold_vol', 'gold_base']]);
function buildMore() {
  const fi = $('#fiGrid');
  makeCard(fi, { key: 'inc_menu', title: 'Income menu: what pays what', wide: true, range: false, render: renderIncMenu });
  makeCard(fi, { key: 'inc_chart', title: 'Yields over time', wide: true, defaultRange: '3Y', seg: { key: 'incIds', options: [['core', 'Bonds & credit'], ['cash', 'Cash']] }, render: renderIncChart });
  const r = cards.inc_menu.root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true;
  const rg = $('#regGrid');
  makeCard(rg, { key: 'pb_chart', title: 'Playbook: around past events', wide: true, range: false, seg: { key: 'pbEvent', select: true, label: 'Event', options: Object.entries(PB_EVENTS).map(([k, v]) => [k, v[0]]) },
    kw: ['event study', 'bond yields up a point', 'yields up shares at a high', 'aaa yield'],   // Design plan 10, Step 4
    render: c => { renderPbChart(c); cards.pb_table && cards.pb_table.render(); cards.pb_events && cards.pb_events.render(); } });
  makeCard(rg, { key: 'pb_table', title: 'What followed, by asset', range: false, render: renderPbTable });
  makeCard(rg, { key: 'pb_events', title: 'The events', range: false, render: renderPbEvents });
  for (const k of ['pb_table', 'pb_events']) { const x = cards[k].root; x.querySelector('[title^="Focus"]').hidden = true; x.querySelector('[title^="Download chart as"]').hidden = true; }
  makeCard(rg, { key: 'la_chart', title: 'Look-alikes: then and now', wide: true, range: false, render: renderLookAlike,   // Design plan 10, Step 3
    seg: { key: 'laSer', select: true, label: 'Series', options: LA_SER.map(x => [x[0], x[1]]) },
    seg2: { key: 'laWin', options: [['12', '12m'], ['24', '24m'], ['36', '36m']] },
    kw: ['analog', 'analogue', 'history repeats', 'then and now', 'overlay', 'fractal', '1929', '1999', 'look-alike'] });
  { const c = cards.la_chart;   // "Also show": the window that ended at a past market high, close match or not, with its rank
    c.alsoSel = el('select', { class: 'mini-select', 'aria-label': 'Also show the window to a past market high' },
      ...[['none', 'none'], ...LA_PEAKS.map(([y, t]) => [y, `to ${monthLab(t)} (S&P 500 high)`])].map(([v, l]) => el('option', { value: v, text: l })));
    c.alsoSel.addEventListener('change', () => { state.laAlso = c.alsoSel.value; c.render(); });
    c.root.querySelector('.card-head').after(el('div', { class: 'pairsel' }, el('span', { class: 'muted small', text: 'Also show' }), c.alsoSel)); }
  const sg = $('#stGrid');
  makeCard(sg, { key: 'cc_std', title: 'Lending standards vs credit spreads', wide: true, defaultRange: 'MAX', render: renderCcStd });
  makeCard(sg, { key: 'cc_ebp', title: 'Excess bond premium (Fed)', defaultRange: 'MAX', earliest: Date.UTC(1973, 0, 1), seg: { key: 'ccEbp', options: [['jobs', 'vs payrolls'], ['odds', 'Recession odds']] },
    seg2: { key: 'ccEbpLead', options: [['0', 'As measured'], ['1', 'Lead']] }, kw: ['ebp', 'gilchrist', 'credit spread', 'risk appetite', 'recession probability'], render: c => renderCcEbp(c) });   // review of 22 Dec 2026 (leads.js)
  makeCard(sg, { key: 'cc_delinq', title: 'Loan delinquencies', defaultRange: 'MAX', render: renderCcDelinq });
  makeCard(sg, { key: 'cc_ccc', title: 'Weakest vs best junk bonds', defaultRange: '10Y', render: renderCcCcc });
  makeCard(sg, { key: 'cc_credit', title: 'Bank credit growth', defaultRange: '10Y', render: renderCcCredit });
  makeCard($('#asiaGrid'), { key: 'etf_flows', title: 'Country funds: yields and flows', wide: true, range: false, render: renderEtfFlows });
  { const x = cards.etf_flows.root; x.querySelector('[title^="Focus"]').hidden = true; x.querySelector('[title^="Download chart as"]').hidden = true; }
  makeCard(sg, { key: 'bk_table', title: 'Bank health across markets', wide: true, range: false, render: renderBkTable });
  makeCard(sg, { key: 'bk_chart', title: 'Bad loans: Asia and the US', wide: true, defaultRange: 'MAX', render: renderBkChart });
  { const x = cards.bk_table.root; x.querySelector('[title^="Focus"]').hidden = true; x.querySelector('[title^="Download chart as"]').hidden = true; }
  const myg = $('#myGrid');
  makeCard(myg, { key: 'my_hh_flow', title: 'Household loan demand and approvals', wide: true, defaultRange: '10Y', render: renderMyHhFlow });
  makeCard(myg, { key: 'my_hh_purpose', title: 'Loan applications by purpose', defaultRange: '5Y', render: renderMyHhPurpose });
  makeCard(myg, { key: 'my_banks', title: 'Malaysian banks: bad loans and capital', defaultRange: 'MAX', render: renderMyBanks });
  seeAlso('sa_my_credit', myg, [['Bank health across markets', 'stress', 'Bank health', 'bk_table'], ['US credit cycle', 'stress', 'Credit cycle'], ['Bank Negara on the Central banks page', 'cbwatch', 'BNM']]);
  makeCard($('#sgGrid'), { key: 'sg_loans', title: 'Singapore bank lending', wide: true, defaultRange: '3Y', render: renderSgLoans });
  const mg = el('div', { class: 'grid', id: 'goldGrid' }); $('#tab-markets').append(mg);
  makeCard(mg, { key: 'gold_ccy', title: 'Gold in USD, ringgit and SGD', wide: true, defaultRange: '3Y', render: renderGoldCcy });
  makeCard(mg, { key: 'gold_real', title: 'Gold vs the real yield', defaultRange: '10Y', render: renderGoldReal });
  makeCard(mg, { key: 'gold_dxy', title: 'Gold vs the US dollar', defaultRange: '3Y', render: renderGoldDxy });
  makeCard(mg, { key: 'gold_cn', title: 'China M2 and gold', defaultRange: 'MAX', earliest: Date.UTC(2009, 0, 1), render: renderGoldCn,   // Design plan 11, chart 12
    shift: { key: 'goldCnShift', max: 24, label: 'Move China’s M2 growth forward by whole months (starts at 0 each visit)' },
    kw: ['china m2', 'china money supply', 'china liquidity', 'pboc', 'gold china'] });
  makeCard(mg, { key: 'gold_ratio', title: 'Gold ÷ silver', defaultRange: '10Y', render: renderGoldRatio });
  makeCard(mg, { key: 'gold_vol', title: 'Gold volatility', defaultRange: '10Y', render: renderGoldVol });
  makeCard(mg, { key: 'gold_base', title: 'Gold cover of the monetary base', defaultRange: 'MAX', earliest: Date.UTC(1992, 0, 1), render: renderGoldBase,   // Design plan 11, chart 8
    kw: ['gold coverage', 'monetary base', 'gold backing', 'treasury gold'] });
}

// ------------------------------------------------------------------ PROFITS (Design plan 3, Step 6): US → Economy → Profits
// What profits are doing: BEA corporate profits after tax (FRED CP) against the S&P 500 and as a share of GDP, and the
// S&P 500's trailing 12-month earnings from Shiller's file. Forward earnings estimates are licensed data: not shown.
const PF_SUB = ['Profits', ['pf_spx', 'pf_margin', 'pf_eps'], 'Economy'];   // pushed last on the US page in init (keeps old links)
function pfYoy(s, k) { const t = [], v = []; for (let i = k; i < s.t.length; i++) if (s.v[i - k] > 0) { t.push(s.t[i]); v.push((s.v[i] / s.v[i - k] - 1) * 100); } return { ...s, id: s.id + '_YOY' + k, unit: '%', t, v }; }
function pfEps() {   // Shiller's E column (pipeline: SH_EPS); until it arrives, the same figure as price ÷ trailing P/E from his file
  if (has('SH_EPS')) return S.SH_EPS;
  if (!has('SH_P', 'SH_PE')) return null;
  return (S.SH_EPS_D = S.SH_EPS_D || { ...combine(S.SH_P, S.SH_PE, (p, pe) => p / pe, {}, 20 * DAY), id: 'SH_EPS_D', label: 'S&P 500 trailing 12-month earnings per share (Shiller)', unit: 'USD', source: S.SH_PE.source });
}
const pfQ = d => `Q${Math.floor(new Date(d).getUTCMonth() / 3) + 1} ${new Date(d).getUTCFullYear()}`;
function renderPfSpx(c) {
  if (!has('PROFITS', 'SH_P')) return setEmpty(c, 'Waiting for data.');
  const pr = pfYoy(S.PROFITS, 4), sp = pfYoy(S.SH_P, 12);
  drawPair(c, { name: 'Corporate profits after tax, YoY %', data: pts(pr, state.from, state.to) }, { name: 'S&P 500 (monthly average), YoY %', data: pts(sp, state.from, state.to) },
    { fmtA: v => pctF1(v), fmtB: v => pctF1(v), axisA: v => fmtNum(v, 0) + '%', axisB: v => fmtNum(v, 0) + '%', zeroA: true, zeroB: true });
  const a = asOf(pr, state.to), b = asOf(sp, state.to), xs = [], ys = [];
  for (let i = 0; i < pr.t.length; i++) {
    if (pr.t[i] < state.from || pr.t[i] > state.to) continue;
    const end = addMonths(pr.t[i], 2), y = asOf(sp, end); if (y && end - y.t < 40 * DAY) { xs.push(pr.v[i]); ys.push(y.v); }
  }
  const r = xs.length > 8 ? pearson(xs, ys) : null;
  setNote(c, `Profits after tax grew ${pctF1(a.v)} in the year to ${pfQ(a.t)}; the S&P 500’s monthly average is ${pctF1(b.v)} on a year earlier (${monthLab(b.t)}).`
    + (r != null ? ` Over the range shown the two moved together with a correlation of ${fmtNum(r, 2)} (quarterly).` : '')
    + ' BEA profits come about two months after each quarter ends and are revised; they cover all US companies, not only the listed ones.');
  setSource(c, 'BEA via FRED (CP, corporate profits after tax); Robert Shiller, Yale (S&P composite, monthly average)');
}
function renderPfMargin(c) {
  if (!has('PROFITS', 'GDP')) return setEmpty(c, 'Waiting for data.');
  const m = combine(S.PROFITS, S.GDP, (p, g) => p / g * 100, { label: 'Profits after tax, % of GDP', unit: '%' }, 40 * DAY);
  const avg = m.v.reduce((x, y) => x + y, 0) / m.v.length, a = asOf(m, state.to), pc = pctile(m, state.to), y0 = new Date(m.t[0]).getUTCFullYear();
  drawLines(c, [{ name: 'Corporate profits after tax, % of GDP', data: pts(m, Math.max(state.from, m.t[0]), state.to) }], { fmt: v => fmtNum(v, 1) + '%', axisFmt: v => fmtNum(v, 0) + '%', endLabels: false,
    hlines: [{ y: +avg.toFixed(2), label: `average since ${y0}: ${fmtNum(avg, 1)}%` }] });
  setNote(c, `Profits after tax are ${fmtNum(a.v, 1)}% of GDP (${pfQ(a.t)}), against a ${fmtNum(avg, 1)}% average since ${y0}` + (pc ? (pc.p >= 99.5 ? ': the highest in that record.' : `: higher than ${fmtNum(pc.p, 0)}% of quarters.`) : '.')
    + ' High margins have tended to drift back towards the average over a cycle (wages, competition, taxes), which weighs on earnings growth; the timing is loose.');
  setSource(c, 'BEA via FRED (CP, GDP); ratio calculated');
}
function renderPfEps(c) {
  const e = pfEps(); if (!e) return setEmpty(c, 'Waiting for Shiller data.');
  const y = pfYoy(e, 12);
  drawPair(c, { name: 'S&P 500 trailing 12-month EPS, USD', data: pts(e, state.from, state.to) }, { name: 'EPS, YoY %', data: pts(y, state.from, state.to) },
    { fmtA: v => 'US$' + fmtNum(v, 2), fmtB: v => pctF1(v), axisA: v => fmtNum(v, 0), axisB: v => fmtNum(v, 0) + '%', zeroB: true });
  const a = asOf(e, state.to), b = asOf(y, state.to);
  setNote(c, `Trailing 12-month earnings per share are US$${fmtNum(a.v, 2)} (${monthLab(a.t)}), ${pctF1(b.v)} on a year earlier. `
    + 'Shiller’s file spreads S&P’s quarterly earnings over the months and runs a quarter or more behind; forward (expected) earnings are licensed data and are not shown.');
  setSource(c, 'Robert Shiller, Yale (ie_data.xls, S&P composite earnings)');
}
function buildProfits() {
  const g = $('#usGrid'); if (!g) return;
  makeCard(g, { key: 'pf_spx', title: 'Profits vs the S&P 500', wide: true, defaultRange: '10Y', earliest: Date.UTC(1950, 0, 1), render: renderPfSpx });
  makeCard(g, { key: 'pf_margin', title: 'Profit margin', defaultRange: 'MAX', earliest: Date.UTC(1959, 0, 1), render: renderPfMargin });
  makeCard(g, { key: 'pf_eps', title: 'S&P 500 earnings', defaultRange: '10Y', earliest: Date.UTC(1950, 0, 1), render: renderPfEps });
}

// ------------------------------------------------------------------ US → ECONOMY → PUBLIC FINANCES (Design plan 11, charts 9 and 10)
// Chart 9 (owner's request, 7 Dec 2026): Treasury's TIC tables of major foreign holders (pipeline/leads.py, tic_holders: the history
// file from Mar 2000 and the current 13-month table, archived), by country of custody, with a gap at each yearly survey break the
// history file marks; the total; and, from FRED, debt held by the public split into foreign investors, the Federal Reserve and
// everyone else, % of GDP.
const PUBF_SUB = ['Public finances', ['us_holders', 'us_auc', 'us_debt', 'us_int'], 'Economy'];   // pushed last on the US page in init, after Profits
state.usHoldView = 'countries';
const TIC_LINES = [['TIC_JP', 'Japan'], ['TIC_UK', 'United Kingdom'], ['TIC_CN', 'China'], ['TIC_IN', 'India'], ['TIC_AE', 'United Arab Emirates']];
function ticPts(id) {   // the series over the range shown, broken before each yearly survey break (figures either side are on different bases)
  const s = S[id], br = new Set(((s.meta || {}).breaks || []).map(m => Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1, 1))), out = [];
  pts(s, state.from, state.to).forEach(([t, v]) => { const prev = out.length ? out[out.length - 1][0] : null;
    if (prev != null && (br.has(t) || t - prev > 45 * DAY)) out.push([t - 15 * DAY, null]);   // a survey break, or a month the table leaves out (India, 2005)
    out.push([t, v]); });
  return out;
}
function ticHoles(s) {   // the years (or months) a holder's row is missing from Treasury's tables, as words: the line breaks there
  const gaps = []; for (let i = 1; i < s.t.length; i++) if (s.t[i] - s.t[i - 1] > 45 * DAY) gaps.push([addMonths(s.t[i - 1], 1), addMonths(s.t[i], -1)]);
  return gaps.length ? ` (with no row in ${gaps.map(([a, b]) => new Date(a).getUTCMonth() === 0 && new Date(b).getUTCMonth() === 11 && new Date(a).getUTCFullYear() === new Date(b).getUTCFullYear()
    ? String(new Date(a).getUTCFullYear()) : a === b ? monthLab(a) : `${monthLab(a)} to ${monthLab(b)}`).join(', ')}: the line breaks there)` : '';
}
function ticYoY(id) {   // latest figure and its change on the same month a year before
  const s = S[id], n = s.v.length - 1, t = s.t[n], i = s.t.indexOf(addMonths(t, -12));
  return { t, v: s.v[n], ch: i >= 0 ? (s.v[n] / s.v[i] - 1) * 100 : null };
}
function pubfByType() {   // quarters with debt held by the public, the foreign share, the Fed's holdings and GDP, all % of GDP
  if (!has('US_DEBT_PUB', 'US_DEBT_FGN', 'US_DEBT_FED', 'GDP')) return null;
  const m = id => new Map(S[id].t.map((t, i) => [t, S[id].v[i]])), F = m('US_DEBT_FGN'), R = m('US_DEBT_FED'), G = m('GDP'), P = S.US_DEBT_PUB, out = [];
  P.t.forEach((t, i) => { const f = F.get(t), r = R.get(t), g = G.get(t); if (f != null && r != null && g) { const fed = r / g * 100; out.push({ t, pub: P.v[i], fgn: f, fed, rest: P.v[i] - f - fed }); } });
  return out.length ? out : null;
}
function renderUsHolders(c) {
  const view = state.usHoldView;
  if (view === 'type') {
    const Q = pubfByType(); if (!Q) return setEmpty(c, 'The FRED series on who holds the federal debt arrive with the next data refresh.');
    pts({ id: 'US_DEBT_SPLIT', label: 'Debt held by the public, by holder', t: Q.map(q => q.t), v: Q.map(q => q.pub) }, state.from, state.to);   // dated by the last quarter all parts have
    const inR = Q.filter(q => q.t >= state.from && q.t <= state.to), ser = (k, name) => ({ name, data: inR.map(q => [q.t, q[k]]) });
    drawLines(c, [ser('fgn', 'Foreign and international investors'), ser('fed', 'Federal Reserve'), ser('rest', 'Everyone else in the US')],
      { fmt: v => fmtNum(v, 1) + '% of GDP', axisFmt: v => fmtNum(v, 0) + '%', endLabels: false, yExtra: { min: 0 } });
    const L = Q[Q.length - 1], q10 = Q.find(q => q.t === addMonths(L.t, -120)), sh = (q, k) => fmtNum(q[k] / q.pub * 100, 0) + '%', ql = t => dateLab(t, 'q');
    setNote(c, `In ${ql(L.t)} federal debt held by the public was ${fmtNum(L.pub, 1)}% of GDP: foreign and international investors held ${fmtNum(L.fgn, 1)}% of GDP (${sh(L, 'fgn')} of it), `
      + `the Federal Reserve ${fmtNum(L.fed, 1)}% (${sh(L, 'fed')}) and everyone else in the US ${fmtNum(L.rest, 1)}% (${sh(L, 'rest')}).`
      + (q10 ? ` Ten years earlier, in ${ql(q10.t)}, the shares were ${sh(q10, 'fgn')}, ${sh(q10, 'fed')} and ${sh(q10, 'rest')} of ${fmtNum(q10.pub, 1)}% of GDP.` : '')
      + ' Debt held by the public is all federal debt outside the government’s own trust funds. Foreign holdings are the Treasury’s estimate (Treasury Bulletin), the Federal Reserve’s are what its banks hold, '
      + 'and “everyone else” is what is left: US banks, funds, pension funds, insurers, households, state and local governments. Each is % of that quarter’s nominal GDP; a quarter is drawn only when all of them are published.');
    return setSource(c, 'FRED: Treasury and BEA (FYGFGDQ188S debt held by the public, HBFIGDQ188S foreign holders, FDHBFRBN Federal Reserve holdings, GDP); calculated');
  }
  if (typeof ldWait === 'function' && ldWait(c)) return;   // the TIC tables come with leads.json
  if (view === 'total') {
    if (!has('TIC_TOTAL')) return setEmpty(c, 'Treasury’s foreign-holder tables arrive with the next data refresh.');
    drawLines(c, [{ name: 'All foreign holders, $bn', data: ticPts('TIC_TOTAL') }], { fmt: v => '$' + fmtNum(v, 0) + 'bn', axisFmt: v => '$' + fmtNum(v / 1000, 1) + 'tn', endLabels: false });
    const T = ticYoY('TIC_TOTAL'); let pk = 0; S.TIC_TOTAL.v.forEach((v, i) => { if (v > S.TIC_TOTAL.v[pk]) pk = i; });
    setNote(c, `In ${monthLab(T.t)} foreign holders held $${fmtNum(T.v / 1000, 2)}tn of Treasury bills, notes and bonds${T.ch != null ? `, ${T.ch >= 0 ? 'up' : 'down'} ${fmtNum(Math.abs(T.ch), 1)}% on a year` : ''}; `
      + (pk === S.TIC_TOTAL.v.length - 1 ? 'a record.' : `the high was $${fmtNum(S.TIC_TOTAL.v[pk] / 1000, 2)}tn in ${monthLab(S.TIC_TOTAL.t[pk])}.`)
      + ' Official and private holders together, at market value, as reported to the Treasury’s TIC system. Gaps mark the yearly survey breaks the Treasury marks (each June from 2002 to 2011, and December 2011): figures either side of a gap are on different survey bases.');
    return setSource(c, 'US Treasury, TIC: major foreign holders of Treasury securities (mfhhis01, slt_table5)');
  }
  const L = TIC_LINES.filter(([id]) => has(id)); if (!L.length) return setEmpty(c, 'Treasury’s foreign-holder tables arrive with the next data refresh.');
  drawLines(c, L.map(([id, name]) => ({ name, data: ticPts(id) })), { fmt: v => '$' + fmtNum(v, 0) + 'bn', axisFmt: v => '$' + fmtNum(v, 0) + 'bn', endLabels: false });
  const Y = L.map(([id, name]) => ({ name, ...ticYoY(id) })), t = Y[0].t, ae = S.TIC_AE, ind = S.TIC_IN, uk = ((S.TIC_UK || {}).meta || {}).uk_with_islands;
  setNote(c, `In ${monthLab(t)}: ` + Y.map(y => `${y.name === 'United Arab Emirates' ? 'the UAE' : y.name === 'United Kingdom' ? 'the UK' : y.name} $${fmtNum(y.v, 0)}bn${y.ch != null ? ` (${sign(y.ch)}${fmtNum(Math.abs(y.ch), 1)}% on a year)` : ''}`).join(', ') + '. '
    + 'Holdings are recorded by where the securities are held in custody, not by who owns them: London, Brussels and Luxembourg hold for investors elsewhere, and a country’s own holdings can sit in another’s line. '
    + `Each line starts where the Treasury’s own row starts: India in ${ind ? monthLab(ind.t[0]) : 'January 2002'}${ind ? ticHoles(ind) : ''}; the UAE was reported inside “oil exporters” before ${ae ? monthLab(ae.t[0]) : 'January 2012'}, so its line cannot go further back. `
    + (uk ? `Until ${monthLab(Date.UTC(+uk[1].slice(0, 4), +uk[1].slice(5, 7) - 1, 1))} the UK row includes the Channel Islands and the Isle of Man. ` : '')
    + 'Gaps mark the yearly survey breaks the Treasury marks (each June from 2002 to 2011, and December 2011): figures either side of a gap are on different survey bases. Total and By type are one click away.');
  setSource(c, 'US Treasury, TIC: major foreign holders of Treasury securities (mfhhis01, slt_table5)');
}
// Chart 10 (owner's request, 7 Dec 2026): total federal debt, % of GDP (quarterly), against the 30-year Treasury yield (the Fed's monthly
// average of the daily yield), from 1977: two series, no fit, no lead. FRED notes the 30-year series was discontinued from 18 Feb 2002 to
// 9 Feb 2006 and the Treasury's own curve has no 30-year column then, so those months are not drawn. Second view (Design plan 10, Step 2):
// debt held by the public and the deficit over four quarters, as % of GDP over the same four quarters, on quarter-ends only.
state.usDebtView = 'total';
const UST30_GAP = [Date.UTC(2002, 1, 1), Date.UTC(2006, 1, 1)];   // months with any day in the discontinued period
function pubfDeficit() {   // quarters: the surplus or deficit summed over the four quarters ÷ the average of those quarters' GDP (annual rates)
  if (!has('US_DEFICIT_M', 'GDP')) return null;
  const D = new Map(S.US_DEFICIT_M.t.map((t, i) => [t, S.US_DEFICIT_M.v[i]])), G = new Map(S.GDP.t.map((t, i) => [t, S.GDP.v[i]])), out = { id: 'US_DEFICIT_GDP', label: 'Federal deficit over four quarters, % of GDP', unit: '%', t: [], v: [] };
  S.GDP.t.forEach(q => {
    let sum = 0, gdp = 0;
    for (let k = -9; k <= 2; k++) { const v = D.get(addMonths(q, k)); if (v == null) return; sum += v; }
    for (let k = -9; k <= 0; k += 3) { const g = G.get(addMonths(q, k)); if (!g) return; gdp += g / 4; }
    out.t.push(q); out.v.push(-sum / 1000 / gdp * 100);   // a deficit as a positive number
  });
  return out.t.length ? out : null;
}
function renderUsDebt(c) {
  const ql = t => dateLab(t, 'q'), back = (s, t, m) => { const i = s.t.indexOf(addMonths(t, -m)); return i >= 0 ? s.v[i] : null; };
  if (state.usDebtView === 'pub') {
    const F = pubfDeficit(); if (!has('US_DEBT_PUB') || !F) return setEmpty(c, 'Debt held by the public and the monthly budget figures arrive with the next data refresh.');
    drawPair(c, { name: 'Federal debt held by the public, % of GDP', data: pts(S.US_DEBT_PUB, state.from, state.to) },
      { name: 'Deficit over four quarters, % of GDP (below 0: a surplus)', data: pts(F, state.from, state.to) },
      { fmtA: v => fmtNum(v, 1) + '% of GDP', fmtB: v => fmtNum(v, 1) + '% of GDP', axisA: v => fmtNum(v, 0) + '%', axisB: v => fmtNum(v, 0) + '%', zeroB: true });
    const P = S.US_DEBT_PUB, pn = P.v.length - 1, fn = F.v.length - 1, m = S.US_DEFICIT_M, mL = m.t[m.t.length - 1], p10 = back(P, P.t[pn], 120), f10 = back(F, F.t[fn], 120);
    setNote(c, `Federal debt held by the public was ${fmtNum(P.v[pn], 1)}% of GDP in ${ql(P.t[pn])}${p10 != null ? ` (${fmtNum(p10, 1)}% ten years earlier)` : ''}; `
      + `the deficit over the four quarters to ${ql(F.t[fn])} was ${fmtNum(F.v[fn], 1)}% of GDP${f10 != null ? ` (${f10 >= 0 ? fmtNum(f10, 1) + '%' : 'a surplus of ' + fmtNum(-f10, 1) + '%'} ten years earlier)` : ''}. `
      + 'Debt held by the public is federal debt outside the government’s own trust funds (it includes what the Federal Reserve holds). '
      + 'The deficit is the Treasury’s monthly surplus or deficit (Monthly Treasury Statement) summed over four quarters, over GDP for the same four quarters (the average of their annual rates). '
      + `Quarter-ends only, so no GDP figure is carried forward${addMonths(F.t[fn], 2) < mL ? `: the statement already runs to ${monthLab(mL)}, which appears once GDP for ${ql(addMonths(F.t[fn], 3))} is published.` : '.'}`);
    return setSource(c, 'FRED: Treasury (FYGFGDQ188S debt held by the public; MTSDS133FMS Monthly Treasury Statement), BEA (GDP); calculated');
  }
  if (!has('US_DEBT_GDP', 'UST30Y_LONG')) return setEmpty(c, 'Federal debt and the long-run 30-year yield arrive with the next data refresh.');
  const y30 = pts(S.UST30Y_LONG, state.from, state.to).map(([t, v]) => [t, t >= UST30_GAP[0] && t <= UST30_GAP[1] ? null : v]);
  drawPair(c, { name: 'Total federal debt, % of GDP', data: pts(S.US_DEBT_GDP, state.from, state.to) }, { name: '30-year Treasury yield, monthly average', data: y30 },
    { fmtA: v => fmtNum(v, 1) + '% of GDP', fmtB: v => fmtNum(v, 2) + '%', axisA: v => fmtNum(v, 0) + '%', axisB: v => fmtNum(v, 0) + '%' });
  const D = S.US_DEBT_GDP, Y = S.UST30Y_LONG, dn = D.v.length - 1, yn = Y.v.length - 1;
  const ago = (s, t, yrs, f) => { const v = back(s, t, 12 * yrs), tt = addMonths(t, -12 * yrs); return v == null || (s === Y && tt >= UST30_GAP[0] && tt <= UST30_GAP[1]) ? null : `${f(v)} ${yrs === 10 ? 'ten' : 'twenty'} years earlier`; };
  const dAgo = [10, 20].map(k => ago(D, D.t[dn], k, v => fmtNum(v, 1) + '%')).filter(Boolean), yAgo = [10, 20].map(k => ago(Y, Y.t[yn], k, v => fmtNum(v, 2) + '%')).filter(Boolean);
  setNote(c, `Total federal debt was ${fmtNum(D.v[dn], 1)}% of GDP in ${ql(D.t[dn])}${dAgo.length ? ` (${dAgo.join(', ')})` : ''}; the 30-year Treasury yield averaged ${fmtNum(Y.v[yn], 2)}% in ${monthLab(Y.t[yn])}${yAgo.length ? ` (${yAgo.join(', ')})` : ''}. `
    + 'Total federal debt includes what the government owes its own trust funds, such as Social Security; debt held by the public and the deficit are in the second view. '
    + 'The yield is the Federal Reserve’s monthly average of the daily 30-year constant-maturity yield. FRED notes that series was discontinued from 18 February 2002 to 9 February 2006, and the Treasury’s own yield curve has no 30-year figure for those years, so the line is not drawn from February 2002 to February 2006. '
    + 'Two series side by side: no fitted line and no lead.');
  setSource(c, 'FRED: Treasury and BEA (GFDEGDQ188S total public debt, % of GDP); Federal Reserve H.15 (GS30, the monthly average of DGS30)');
}
// Design plan 10, Step 2 (Design plan 11, Step A): federal interest payments in the national accounts (BEA, annual rate), % of GDP or
// % of federal current receipts, with interest ÷ debt held by the public on the right axis. The national accounts count interest the
// Treasury pays federal employees' pension funds and interest imputed on those plans' underfunding, which the budget nets out, so the
// ratio runs above the average rate on Treasury securities: it is labelled as the ratio it is, never as the rate paid.
state.usIntView = 'gdp';
const pubfQ = (...ids) => { if (!has(...ids)) return null; const M = ids.map(id => new Map(S[id].t.map((t, i) => [t, S[id].v[i]]))), out = [];
  S[ids[0]].t.forEach(t => { const v = M.map(m => m.get(t)); if (v.every(x => x != null)) out.push([t, ...v]); }); return out; };
function pubfInt(view) {   // quarters: interest as % of GDP or of receipts
  const Q = view === 'rev' ? pubfQ('US_INT_PAY', 'US_FED_RCPT') : pubfQ('US_INT_PAY', 'GDP');
  return Q && Q.length ? { id: 'US_INT_' + view.toUpperCase(), label: view === 'rev' ? 'Federal interest, % of current receipts' : 'Federal interest, % of GDP', unit: '%', t: Q.map(q => q[0]), v: Q.map(q => q[1] / q[2] * 100) } : null;
}
function pubfIntRate() {   // interest at an annual rate over debt held by the public at the quarter's end ($bn: its % of GDP × GDP)
  const Q = pubfQ('US_INT_PAY', 'US_DEBT_PUB', 'GDP');
  return Q && Q.length ? { id: 'US_INT_DEBT', label: 'Federal interest ÷ debt held by the public', unit: '%', t: Q.map(q => q[0]), v: Q.map(q => q[1] / (q[2] / 100 * q[3]) * 100) } : null;
}
function renderUsInt(c) {
  const rev = state.usIntView === 'rev', A = pubfInt(rev ? 'rev' : 'gdp'), R = pubfIntRate();
  if (!A) return setEmpty(c, 'Federal interest payments and receipts arrive with the next data refresh.');
  const nameA = rev ? 'Federal interest, % of federal current receipts' : 'Federal interest, % of GDP', ql = t => dateLab(t, 'q');
  if (R) drawPair(c, { name: nameA, data: pts(A, state.from, state.to) }, { name: 'Interest ÷ debt held by the public', data: pts(R, state.from, state.to) },
    { fmtA: v => fmtNum(v, 1) + '%', fmtB: v => fmtNum(v, 2) + '%', axisA: v => fmtNum(v, 0) + '%', axisB: v => fmtNum(v, 0) + '%' });
  else drawLines(c, [{ name: nameA, data: pts(A, state.from, state.to) }], { fmt: v => fmtNum(v, 1) + '%', axisFmt: v => fmtNum(v, 0) + '%' });
  const n = A.v.length - 1, now = A.v[n];
  let since = null; for (let i = n - 1; i >= 0; i--) if (A.v[i] >= now) { since = A.t[i]; break; }
  let pk = 0; A.v.forEach((v, i) => { if (v > A.v[pk]) pk = i; });
  const y0 = new Date(A.t[0]).getUTCFullYear(), r = R ? R.v.length - 1 : -1;
  setNote(c, `Federal interest payments were ${fmtNum(now, 1)}% of ${rev ? 'federal current receipts' : 'GDP'} in ${ql(A.t[n])} (at an annual rate), `
    + (pk === n ? `a record since ${y0}.` : `${since ? `the highest since ${ql(since)}` : `the highest since ${y0}`}; the record was ${fmtNum(A.v[pk], 1)}% in ${ql(A.t[pk])}.`)
    + (r >= 0 ? ` On the right, interest over debt held by the public at the quarter’s end: ${fmtNum(R.v[r], 2)}% in ${ql(R.t[r])}.` : '') + ' '
    + 'Interest paid by the federal government as the national accounts record it (BEA): before the Federal Reserve’s remittances to the Treasury, which count as receipts, and before interest the government receives, '
    + 'and including interest paid to federal employees’ pension funds and interest imputed on those plans’ underfunding, which the budget nets out; so it is higher than the budget’s “net interest”, '
    + 'and the right-hand ratio runs above the average rate on Treasury securities: read its moves, not its level. The bill moves with the stock of debt and the rate it is refinanced at.'
    + (rev ? ' Receipts are federal current receipts in the national accounts (taxes, social insurance contributions and the Fed’s remittances), annual rate.' : ''));
  setSource(c, 'FRED: BEA national accounts (A091RC1Q027SBEA interest payments, FGRECPT current receipts, GDP); Treasury (FYGFGDQ188S debt held by the public); calculated');
}
function pubfTiles() {   // EXTRA_HOOKS.us: the five tiles of Public finances (TILE_SETS.us picks them); quarterly figures, each with its own quarter
  if (((SUBTABS.us[state.sub.us || 0] || [])[0]) !== 'Public finances') return;
  const box = $('#usKpis'); if (!box) return;
  const tile = (l, v, d, f) => box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: l }), el('div', { class: 'k-value', text: v }), el('div', { class: 'k-delta', text: d }), el('div', { class: 'k-asof', text: f })));
  const last = s => s && s.t.length ? { t: s.t[s.t.length - 1], v: s.v[s.v.length - 1], y: (i => i >= 0 ? s.v[i] : null)(s.t.indexOf(addMonths(s.t[s.t.length - 1], -12))) } : null;
  const ch = x => x.y == null ? '' : Math.abs(x.v - x.y) < 0.05 ? ' · unchanged on a year' : ` · ${sign(x.v - x.y)}${fmtNum(Math.abs(x.v - x.y), 1)} pt on a year`, q = t => dateLab(t, 'q');
  const g = last(pubfInt('gdp')), r = last(pubfInt('rev')), p = last(has('US_DEBT_PUB') ? S.US_DEBT_PUB : null), d = last(pubfDeficit());
  if (g) tile('Interest bill (% GDP)', fmtNum(g.v, 1) + '%', 'of GDP' + ch(g), 'BEA · ' + q(g.t));
  if (r) tile('Interest ÷ revenue', fmtNum(r.v, 1) + '%', 'of receipts' + ch(r), 'BEA · ' + q(r.t));
  if (p) tile('Debt held by public', fmtNum(p.v, 1) + '%', 'of GDP' + ch(p), 'Treasury · ' + q(p.t));
  if (d) tile('Deficit, 12M', fmtNum(d.v, 1) + '%', 'of GDP, four quarters' + ch(d), 'Treasury · ' + q(d.t));
  const F = pubfQ('US_DEBT_FGN', 'US_DEBT_PUB'), f = F && F.length ? last({ t: F.map(x => x[0]), v: F.map(x => x[1] / x[2] * 100) }) : null;
  if (f) tile('Foreign-held share', fmtNum(f.v, 1) + '%', 'of debt held by public' + ch(f), 'Treasury · ' + q(f.t));
}
// Treasury auctions (22 Dec 2026): demand at each auction of the seven nominal notes and bonds, from the Treasury's own results
// (auctions in pipeline/leads.py). "Demand" compares an auction with the twelve before it at the same maturity: the average of two scores in
// standard deviations, bid-to-cover (higher = stronger) and the primary dealers' share (lower = stronger); +1 or more "Stronger", −1 or less
// "Weaker", else "Usual". AUC_CUT and the note say the same: change both together. What weak auctions have been followed by is worked out live.
const AUC_T = [2, 3, 5, 7, 10, 20, 30], AUC_CUT = 1, AUC_N = 12;
state.aucView = 'last'; state.aucTen = '10';
let aucStatCache = null;
const aucMean = L => L.reduce((a, b) => a + b, 0) / L.length, aucZ = (x, L) => { const m = aucMean(L), sd = Math.sqrt(L.reduce((a, b) => a + (b - m) ** 2, 0) / (L.length - 1)); return sd ? (x - m) / sd : 0; };
function aucDemand(t) {   // [auction day, score] for every auction with twelve before it, on the days both figures exist
  if (!has('AUC_BTC_' + t, 'AUC_PD_' + t)) return [];
  const B = S['AUC_BTC_' + t], P = new Map(S['AUC_PD_' + t].t.map((x, i) => [x, S['AUC_PD_' + t].v[i]])), R = B.t.map((x, i) => [x, B.v[i], P.get(x)]).filter(r => r[2] != null);
  return R.map((r, i) => i < AUC_N ? null : [r[0], (aucZ(r[1], R.slice(i - AUC_N, i).map(z => z[1])) - aucZ(r[2], R.slice(i - AUC_N, i).map(z => z[2]))) / 2]).filter(Boolean);
}
const aucWord = z => z >= AUC_CUT ? 'Stronger' : z <= -AUC_CUT ? 'Weaker' : 'Usual';
function aucStats() {   // weak and strong auctions since 2009: the same maturity's yield on the day, and over the 21 trading days after
  if (aucStatCache && aucStatCache.src === S.AUC_BTC_10) return aucStatCache;
  const day = { weak: [], strong: [] }, later = { weak: [], strong: [] };
  for (const t of AUC_T) { const id = `UST${t}Y`; if (!has(id)) continue; const Y = S[id], at = new Map(Y.t.map((x, i) => [x, i]));
    for (const [d, z] of aucDemand(t)) { const k = z <= -AUC_CUT ? 'weak' : z >= AUC_CUT ? 'strong' : null, i = at.get(d); if (!k || !i) continue;
      day[k].push(Y.v[i] - Y.v[i - 1]); if (i + 21 < Y.v.length) later[k].push(Y.v[i + 21] - Y.v[i]); } }
  const up = L => L.length ? L.filter(x => x > 0).length / L.length * 100 : null;
  return aucStatCache = { src: S.AUC_BTC_10, n: [day.weak.length, day.strong.length], day: [up(day.weak), up(day.strong)], later: [up(later.weak), up(later.strong)] };
}
function renderUsAuctions(c) {
  if (ldWait(c)) return;
  const M = LEADS._meta && LEADS._meta.auc; if (!M || !has('AUC_BTC_10', 'AUC_PD_10')) return setEmpty(c, 'The Treasury’s auction results arrive with the next data refresh.');
  const all = state.aucView === 'last', dt = d => Date.parse(d + 'T00:00:00Z'), today = Date.parse(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
  if (c.seg2El) c.seg2El.hidden = all;
  const pill = c.root.querySelector('.range-pill'); if (pill) pill.hidden = all;   // the table is always the latest auctions
  const q = aucStats(), defs = 'Bid-to-cover = bids received for each dollar sold. Primary dealers must bid at every auction, so they take what other buyers leave: a large share means weak demand. Direct bidders bid for themselves; indirect bidders, such as fund managers and foreign central banks, go through a dealer or the New York Fed. ';
  const rule = `Demand compares the auction with the ${AUC_N} before it at the same maturity: the average of bid-to-cover (higher = stronger) and the dealers’ share (lower = stronger), in standard deviations; ${AUC_CUT} or more is “Stronger”, −${AUC_CUT} or less “Weaker”. `;
  const hist = q.n[0] >= 30 && q.n[1] >= 30 ? `Since 2009 the yield rose on the day of ${fmtNum(q.day[0], 0)}% of the ${q.n[0]} weaker auctions and ${fmtNum(q.day[1], 0)}% of the ${q.n[1]} stronger ones; over the next 21 trading days it rose after ${fmtNum(q.later[0], 0)}% and ${fmtNum(q.later[1], 0)}%${q.later[0] <= q.later[1] + 5 ? ', so a weak auction has not pointed to higher yields later' : ''} (maturities with a daily yield on the dashboard). ` : '';
  const end = 'Fixed-rate notes and bonds only (no bills, inflation-linked or floating-rate issues); a reopening counts with its original maturity. The “tail” that traders quote, against the yield just before the auction, needs licensed prices and is not shown.';
  const src = 'US Treasury, auction results (TreasuryDirect; history from Fiscal Data)';
  const nx = (M.next || []).filter(x => dt(x[0]) >= today && !((M.rows || {})[x[1]] || []).some(r => r[0] === x[0])).slice(0, 4);
  c.subEl.textContent = nx.length ? 'Next: ' + nx.map(x => `${x[1]}-year ${dShort(dt(x[0]))}${x[2] ? ` ($${fmtNum(x[2], 0)}bn)` : ''}`).join(' · ') : '';
  if (!all) {
    const t = state.aucTen, B = S['AUC_BTC_' + t], P = S['AUC_PD_' + t]; c.chartEl.hidden = false; const w = c.root.querySelector('.html-body'); if (w) w.hidden = true;
    drawPair(c, { name: 'Bid-to-cover (left)', data: pts(B, state.from, state.to) }, { name: 'Primary dealers’ share, % (right)', data: pts(P, state.from, state.to) }, { fmtA: v => fmtNum(v, 2), fmtB: v => fmtNum(v, 1) + '%', axisA: v => fmtNum(v, 1), axisB: v => fmtNum(v, 0) + '%' });
    const y5 = P.t.findIndex(x => x >= addMonths(P.t[P.t.length - 1], -120)), avg = (s, a, b) => aucMean(s.v.slice(a, b));
    setNote(c, `At the last ${t}-year auction (${dShort(B.t[B.t.length - 1])}) bids were ${fmtNum(B.v[B.v.length - 1], 2)} times the amount sold and primary dealers took ${fmtNum(P.v[P.v.length - 1], 0)}%${P.t[0] < addMonths(P.t[P.t.length - 1], -110) ? `, against ${fmtNum(avg(P, y5, y5 + AUC_N), 0)}% ten years earlier (average of ${AUC_N} auctions)` : ''}. `
      + defs + 'The dealers’ share has fallen over the years as funds bid directly, so compare an auction with recent ones. ' + hist + end);
    setAsOf(c, B.t[B.t.length - 1], 'd', true); return setSource(c, src);
  }
  const b = htmlBody(c), tb = el('tbody'), k = Object.fromEntries(['date', ...M.cols].map((x, i) => [x, i])), out = [], share = (r, z) => { const n = r[k.dealers] + r[k.direct] + r[k.indirect]; return n ? r[k[z]] / n * 100 : null; };
  c.csv = [['Maturity', 'Auction', 'Size $bn', 'Yield %', 'Bid-to-cover', `Average of ${AUC_N} before`, 'Dealers %', 'Average', 'Direct %', 'Average', 'Indirect %', 'Average', 'Yield above the middle bid, bp', 'Average', 'Score', 'Demand']];
  let latest = 0;
  for (const t of AUC_T) {
    const R = (M.rows || {})[t]; if (!R || R.length < AUC_N + 1) continue;
    const L = R[R.length - 1], prev = R.slice(-AUC_N - 1, -1), D = aucDemand(t), z = D.length ? D[D.length - 1][1] : null, word = z == null ? '–' : aucWord(z), av = f => aucMean(prev.map(f)); latest = Math.max(latest, dt(L[0]));
    const F = [[r => r[k.btc], v => fmtNum(v, 2)], [r => share(r, 'dealers'), v => fmtNum(v, 0) + '%'], [r => share(r, 'direct'), v => fmtNum(v, 0) + '%'], [r => share(r, 'indirect'), v => fmtNum(v, 0) + '%'], [r => (r[k.yield] - r[k.median]) * 100, v => fmtNum(v, 1) + 'bp']];
    out.push([t, word, dt(L[0])]);
    c.csv.push([t + '-year', L[0], L[k.size] / 1000, L[k.yield], ...F.flatMap(([f]) => [f(L).toFixed(2), av(f).toFixed(2)]), z == null ? '' : z.toFixed(2), word]);
    tb.append(el('tr', { class: 'row' }, el('td', { class: 'l', text: `${t}-year` }), el('td', { class: 'l', text: dShort(dt(L[0])) }),
      el('td', { class: 'l', title: z == null ? '' : `Score ${zf(z)} against the ${AUC_N} auctions before` }, el('b', { style: word === 'Weaker' ? `color:${tok('--neg')}` : word === 'Stronger' ? `color:${tok('--pos')}` : 'font-weight:400', text: word })),
      el('td', { class: 'num', text: '$' + fmtNum(L[k.size] / 1000, 0) + 'bn' }), el('td', { class: 'num', text: fmtNum(L[k.yield], 2) + '%' }),
      ...F.map(([f, fmt]) => el('td', { class: 'num' }, el('span', { text: fmt(f(L)) }), el('span', { class: 'muted small', text: ` avg ${fmt(av(f))}` })))));

  }
  const H = [['Maturity', 1], ['Auction', 1], ['Demand', 1], ['Size'], ['Yield'], ['Bid-to-cover'], ['Dealers took'], ['Direct'], ['Indirect'], ['Above middle bid', 0, 'The yield paid less the middle bid: a wider gap means the last buyers asked for more']];
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table' }, el('thead', {}, el('tr', {}, ...H.map(h => el('th', { class: h[1] ? 'l' : '', title: h[2] || '', text: h[0] })))), tb)));
  const pick = w => out.filter(x => x[1] === w).map(x => x[0] + '-year'), wk = pick('Weaker'), st = pick('Stronger'), list = L => L.length > 1 ? L.slice(0, -1).join(', ') + ' and ' + L[L.length - 1] : L[0];
  setNote(c, `${!wk.length && !st.length ? `Demand at the latest auction of each maturity was in its usual range` : `At the latest auctions demand was ${[st.length ? `stronger than usual for the ${list(st)}` : '', wk.length ? `weaker than usual for the ${list(wk)}` : ''].filter(Boolean).join(' and ')}${out.length > wk.length + st.length ? ', and in its usual range for the others' : ''}`}. `
    + `“avg” = the ${AUC_N} auctions before at that maturity. ` + defs + '“Above middle bid” = the yield paid less the median bid; a wider gap means the last buyers asked for more. ' + rule + hist + end);
  setAsOf(c, latest, 'd', true); setSource(c, src);
}
function buildPubFin() {
  const g = $('#usGrid'); if (!g) return;
  makeCard(g, { key: 'us_holders', title: 'Who holds US Treasuries', wide: true, defaultRange: '10Y', render: renderUsHolders,   // Design plan 11, chart 9
    earliest: () => state.usHoldView === 'type' ? Date.UTC(1970, 0, 1) : Date.UTC(2000, 2, 1),
    seg: { key: 'usHoldView', options: [['countries', 'Countries'], ['total', 'Total'], ['type', 'By type']] },
    kw: ['treasury holders', 'foreign holders', 'tic', 'who owns us debt', 'china treasuries', 'japan treasuries', 'federal debt holders'] });
  makeCard(g, { key: 'us_auc', title: 'Treasury auctions', wide: true, defaultRange: '10Y', render: renderUsAuctions, earliest: Date.UTC(2008, 3, 1),
    seg: { key: 'aucView', options: [['last', 'Latest'], ['time', 'Over time']] },
    seg2: { key: 'aucTen', select: true, label: 'Maturity', options: AUC_T.map(t => [String(t), `${t}-year`]) },
    kw: ['auction', 'bid to cover', 'bid-to-cover', 'primary dealers', 'indirect bidders', 'treasury supply', 'bond auction', 'auction demand', 'auction tail'] });
  makeCard(g, { key: 'us_debt', title: 'Federal debt and the long yield', wide: true, defaultRange: 'MAX', render: renderUsDebt,   // Design plan 11, chart 10
    earliest: () => state.usDebtView === 'pub' ? Date.UTC(1970, 0, 1) : Date.UTC(1977, 0, 1),
    seg: { key: 'usDebtView', options: [['total', 'Debt & 30Y yield'], ['pub', 'Held by public · deficit']] },
    kw: ['us debt', 'national debt', 'debt to gdp', 'federal debt', '30 year yield', 'long bond', 'budget deficit', 'debt crisis'] });
  makeCard(g, { key: 'us_int', title: 'Federal interest bill', wide: true, defaultRange: 'MAX', earliest: Date.UTC(1959, 0, 1), render: renderUsInt,   // Design plan 10, Step 2
    seg: { key: 'usIntView', options: [['gdp', '% of GDP'], ['rev', '% of revenue']] },
    kw: ['interest payments', 'interest bill', 'interest expense', 'debt service', 'net interest', 'interest costs'] });
}

// ------------------------------------------------------------------ MALAYSIA → FLOWS & FINANCES (Design plan 3, Step 7)
// Bank Negara's Monthly Statistical Bulletin (pipeline/cbwatch.py, bnm_msb): non-resident holdings of ringgit debt securities
// (table 3.7, quarterly), international reserves (3.8, monthly) and the federal government's finances (3.1, quarterly).
// Values are RM billion. Bursa's foreign equity flows are not public in a form that can be read automatically.
// Owner's request, 9 Dec 2026: the bond card leads with Bank Negara's monthly and daily non-resident holdings (open data portal,
// RENTAS records at nominal value, so a month's change is the net amount bought or sold), by type, against the ringgit's move in the
// month; the quarterly external-debt figure is its third view, dated at the quarter's end (it was drawn at the quarter's start).
const MYF_SUB = ['Flows & finances', ['#sa_my_flows', 'my_nrdebt', 'my_resv', 'my_budget']];   // pushed last on Malaysia in init
const myfQ = t => `Q${Math.floor(new Date(t).getUTCMonth() / 3) + 1} ${new Date(t).getUTCFullYear()}`;
const rmBn = v => `${v < 0 ? '−' : ''}RM ${fmtNum(Math.abs(v), 1)}bn`;
function myfMonthEnd(s, t) { return asOf(s, addMonths(t, 1) - DAY); }   // a monthly or quarterly stock dated the 1st, read at the period's end
state.myfView = 'flows';
const MYF_TYPES = [['MY_FHM_MGS', 'MGS'], ['MY_FHM_GII', 'GII'], ['MY_FHM_BILLS', 'Treasury and BNM bills'], ['MY_FHM_PRIVATE', 'Corporate bonds and sukuk']];
const myfQEnd = s => ({ ...s, id: s.id + '_QE', t: s.t.map(t => addMonths(t, 2)), _src: s });   // a quarterly stock dated the quarter's first month, moved to its last
function myfFlows() {   // monthly change in each type's month-end holdings = the month's net foreign buying (holdings are at nominal value)
  if (!has('MY_FHM_RINGGIT')) return null;
  const tot = S.MY_FHM_RINGGIT, out = { t: [], total: [], parts: MYF_TYPES.map(() => []) }, mp = MYF_TYPES.map(([id]) => has(id) ? new Map(S[id].t.map((t, i) => [t, S[id].v[i]])) : new Map());
  for (let i = 1; i < tot.t.length; i++) { if (addMonths(tot.t[i - 1], 1) !== tot.t[i]) continue;
    out.t.push(tot.t[i]); out.total.push(tot.v[i] - tot.v[i - 1]);
    mp.forEach((m, k) => { const a = m.get(tot.t[i]), b = m.get(tot.t[i - 1]); out.parts[k].push(a != null && b != null ? a - b : null); }); }
  return out;
}
function myfToDate() {   // this month so far from the daily flows (government + corporate), after the last month-end in the monthly table
  if (!has('MY_FH_FLOW_GOV') || !has('MY_FHM_RINGGIT')) return null;
  const G = S.MY_FH_FLOW_GOV, C = has('MY_FH_FLOW_CORP') ? S.MY_FH_FLOW_CORP : null, m0 = S.MY_FHM_RINGGIT.t[S.MY_FHM_RINGGIT.t.length - 1], from = addMonths(m0, 1);
  const cm = C ? new Map(C.t.map((t, i) => [t, C.v[i]])) : new Map(); let v = 0, n = 0, last = null;
  G.t.forEach((t, i) => { if (t >= from) { v += G.v[i] + (cm.get(t) || 0); n++; last = t; } });
  return n ? { m: from, v, last } : null;
}
function renderMyNrDebt(c) {
  const view = state.myfView, fx = has('USDMYR') ? S.USDMYR : null;
  if (view !== 'ext') {
    const F = myfFlows(); if (!F) return setEmpty(c, 'Bank Negara’s foreign-holdings data arrive with the next data run.');
    const inR = i => F.t[i] >= state.from && F.t[i] <= state.to, idx = F.t.map((_, i) => i).filter(inR), md = myfToDate();
    const ccy = i => { if (!fx) return null; const a = myfMonthEnd(fx, F.t[i]), b = myfMonthEnd(fx, addMonths(F.t[i], -1)); return a && b && a.t > b.t ? (b.v / a.v - 1) * 100 : null; };   // + = ringgit firmer
    if (view === 'hold') {
      const L = [['MY_FHM_RINGGIT', 'All ringgit debt securities'], ...MYF_TYPES].filter(([id]) => has(id));
      drawLines(c, L.map(([id, n], k) => ({ name: n + ', RM bn', data: pts(S[id], state.from, state.to), color: k ? col(k - 1) : tok('--ink'), extra: k ? {} : { lineStyle: { width: 2.6 } } })),
        { fmt: v => rmBn(v), axisFmt: v => fmtNum(v, 0), endLabels: false });
    } else {
      pts(S.MY_FHM_RINGGIT, state.from, state.to);   // for the card's date
      const series = MYF_TYPES.map(([, n], k) => ({ name: n, type: 'bar', stack: 'f', barMaxWidth: 18, itemStyle: { color: col(k) }, emphasis: { disabled: true },
        data: idx.map(i => [F.t[i], F.parts[k][i] == null ? null : +F.parts[k][i].toFixed(3)]) }));
      if (md && md.m >= state.from) series.push({ name: `${monthLab(md.m)} so far (daily, to ${dShort(md.last)})`, type: 'bar', stack: 'f', barMaxWidth: 18,
        itemStyle: { color: hexA(tok('--muted'), 0.55) }, emphasis: { disabled: true }, data: [[md.m, +md.v.toFixed(3)]] });
      if (fx) series.push({ ...line('Ringgit against the US dollar, % in the month (+ = firmer)', idx.map(i => [F.t[i], ccy(i) == null ? null : +ccy(i).toFixed(3)]), tok('--ink'), { yAxisIndex: 1, z: 5, lineStyle: { width: 1.6 } }) });
      const o = baseOpt(); o.legend.show = true; o.grid.top = 12 + 22 * legendRows(c, series.map(s => s.name)); o.xAxis = timeAxis();
      o.yAxis = [valAxis(v => fmtNum(v, 0)), { ...valAxis(v => fmtNum(v, 1) + '%', { position: 'right', splitLine: { show: false } }) }];
      o.yAxis[0].name = 'RM bn'; o.yAxis[0].nameTextStyle = { color: tok('--muted'), fontSize: 11, align: 'left' };
      o.series = series; o.series[0].markLine = zeroLine();
      o.tooltip.formatter = tipFormatter((v, n) => /^Ringgit/.test(n) ? sign(v) + fmtNum(Math.abs(v), 2) + '%' : rmBn(v));
      inst(c).setOption(o, true);
      c.csv = [['Month', ...MYF_TYPES.map(x => x[1] + ' (RM bn)'), 'Total (RM bn)', 'Ringgit vs USD, % in the month'], ...idx.map(i => [iso(F.t[i]), ...F.parts.map(p => p[i] == null ? '' : p[i]), F.total[i], ccy(i) == null ? '' : ccy(i)])];
    }
    const n = F.t.length - 1, last3 = F.total.slice(-3).reduce((a, b) => a + b, 0), y12 = F.total.slice(-12).reduce((a, b) => a + b, 0);
    const big = MYF_TYPES.map(([, nm], k) => ({ nm, v: F.parts[k][n] })).filter(x => x.v != null && Math.abs(x.v) >= 0.05).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 3);
    const xs = [], ys = []; idx.forEach(i => { const y = ccy(i); if (y != null) { xs.push(F.total[i]); ys.push(y); } });
    const r = xs.length >= 24 ? pearson(xs, ys) : null, H = S.MY_FHM_RINGGIT, hT = H.v[H.v.length - 1];
    setNote(c, `Non-residents ${F.total[n] >= 0 ? 'added' : 'took out'} ${rmBn(Math.abs(F.total[n]))} of ringgit bonds and bills in ${monthLab(F.t[n])}`
      + (big.length ? ` (${big.map(x => `${x.nm} ${sign(x.v)}${rmBn(Math.abs(x.v)).replace('RM ', 'RM ')}`).join(', ')})` : '') + `, leaving ${rmBn(hT)}; `
      + `${sign(last3)}${rmBn(Math.abs(last3))} over three months and ${sign(y12)}${rmBn(Math.abs(y12))} over twelve.`
      + (md ? ` So far in ${monthLab(md.m)} (daily figures to ${nice(md.last)}): ${sign(md.v)}${rmBn(Math.abs(md.v))}.` : '')
      + (r != null ? ` Over the months shown, foreign buying and the ringgit's move in the same month had a correlation of ${fmtCorr(r)} (${xs.length} months): ${r > 0.3 ? 'months of buying were mostly months when the ringgit firmed' : r < -0.3 ? 'months of buying were more often months when the ringgit weakened' : 'the two did not reliably move together'}.` : '')
      + ' Bank Negara’s records of ringgit bonds and bills held by non-residents (RENTAS), at nominal value, so a month’s change is the net amount bought or sold, with no price effect. Daily figures appear about a week late; the month’s total a week after it ends. '
      + 'Bank Negara’s external-debt table (third view, quarterly) counts the same holdings on another basis and comes out lower. Foreign flows into Bursa shares are not shown: Bursa Malaysia’s data cannot be read automatically.');
    return setSource(c, 'Bank Negara Malaysia open data (data.bnm.gov.my: foreign_holdings_debt_monthly, foreign_holdings_debt_daily); Yahoo Finance (MYR=X); flows and ringgit move calculated');
  }
  if (!has('MY_NR_DEBT')) return setEmpty(c, 'Bank Negara’s bulletin arrives with the next data run.');
  const s = myfQEnd(S.MY_NR_DEBT);
  drawPair(c, { name: 'Held by non-residents, RM bn', data: pts(s, state.from, state.to) },
    fx ? { name: 'USD/MYR', data: pts(fx, state.from, state.to) } : { name: '', data: [] },
    { fmtA: v => rmBn(v), fmtB: v => fmtNum(v, 4), axisA: v => fmtNum(v, 0), axisB: v => fmtNum(v, 2) });
  const a = asOf(s, state.latest), q1 = a && asOf(s, addMonths(a.t, -3)), y1 = a && asOf(s, addMonths(a.t, -12));
  const xs = [], ys = [];   // quarterly change in holdings against the quarter's move in USD/MYR
  if (fx) for (let i = 1; i < s.t.length; i++) { if (s.t[i] < state.from) continue; const f1 = myfMonthEnd(fx, s.t[i]), f0 = myfMonthEnd(fx, s.t[i - 1]);
    if (f1 && f0) { xs.push(s.v[i] - s.v[i - 1]); ys.push((f1.v / f0.v - 1) * 100); } }
  const r = xs.length > 8 ? pearson(xs, ys) : null;
  setNote(c, `Non-residents held ${rmBn(a.v)} of ringgit debt securities at the end of ${myfQ(a.t)}`
    + (q1 && q1.t < a.t ? `, ${sign(a.v - q1.v)}${rmBn(Math.abs(a.v - q1.v))} on the quarter` : '') + (y1 && y1.t < a.t ? ` and ${sign(a.v - y1.v)}${rmBn(Math.abs(a.v - y1.v))} on the year` : '') + '.'
    + (r != null ? ` Over the range shown, quarters when foreigners added ringgit bonds were ${r < -0.2 ? 'mostly quarters when the ringgit firmed' : r > 0.2 ? 'more often quarters when the ringgit weakened' : 'not reliably quarters when the ringgit moved one way'} (correlation of quarterly changes with USD/MYR ${r < 0 ? '−' : ''}${fmtNum(Math.abs(r), 2)}).` : '')
    + ' Government and other ringgit bonds and bills held by non-residents, from Bank Negara’s external debt table; published about three months after each quarter. Foreign flows into Bursa equities are not shown: Bursa Malaysia’s data does not allow automated reading.');
  setSource(c, 'Bank Negara Malaysia API (Monthly Statistical Bulletin, table 3.7, external debt); Yahoo Finance (MYR=X)');
}
function renderMyResv(c) {
  if (!has('MY_RESERVES')) return setEmpty(c, 'Bank Negara’s bulletin arrives with the next data run.');
  const s = S.MY_RESERVES, usd = has('USDMYR') ? { ...s, id: 'MY_RESERVES_USD', t: [], v: [] } : null;
  if (usd) for (let i = 0; i < s.t.length; i++) { const f = myfMonthEnd(S.USDMYR, s.t[i]); if (f) { usd.t.push(s.t[i]); usd.v.push(s.v[i] / f.v); } }
  drawPair(c, { name: 'Reserves, RM bn', data: pts(s, state.from, state.to) }, usd ? { name: 'Reserves, US$ bn (month-end rate)', data: pts(usd, state.from, state.to) } : { name: '', data: [] },
    { fmtA: v => rmBn(v), fmtB: v => 'US$' + fmtNum(v, 1) + 'bn', axisA: v => fmtNum(v, 0), axisB: v => fmtNum(v, 0) });
  const a = asOf(s, state.latest), y = asOf(s, addMonths(a.t, -12)), u = usd && asOf(usd, a.t), uy = usd && asOf(usd, addMonths(a.t, -12));
  setNote(c, `Gross international reserves were ${rmBn(a.v)}${u ? ` (US$${fmtNum(u.v, 1)}bn)` : ''} at the end of ${monthLab(a.t)}`
    + (y ? `, ${sign(a.v - y.v)}${rmBn(Math.abs(a.v - y.v))} on a year earlier` : '') + (u && uy ? ` (${sign(u.v - uy.v)}US$${fmtNum(Math.abs(u.v - uy.v), 1)}bn)` : '') + '.'
    + ' In ringgit the total also moves with the exchange rate, so the dollar line is the better read of intervention; Bank Negara’s own dollar figure uses its valuation date and can differ slightly.');
  setSource(c, 'Bank Negara Malaysia API (Monthly Statistical Bulletin, table 3.8); Yahoo Finance (MYR=X); US$ figure calculated');
}
function renderMyBudget(c) {
  if (!has('MY_FED_BAL')) return setEmpty(c, 'Bank Negara’s bulletin arrives with the next data run.');
  const s = S.MY_FED_BAL, roll = { ...s, id: 'MY_FED_BAL_4Q', t: [], v: [] };
  for (let i = 3; i < s.t.length; i++) if (s.t[i] - s.t[i - 3] < 300 * DAY) { roll.t.push(s.t[i]); roll.v.push(s.v[i] + s.v[i - 1] + s.v[i - 2] + s.v[i - 3]); }
  drawLines(c, [{ name: 'Overall balance, four quarters, RM bn', data: pts(roll, state.from, state.to) }, { name: 'Overall balance, one quarter, RM bn', data: pts(s, state.from, state.to), extra: { lineStyle: { width: 1.2, type: 'dashed' } } }],
    { fmt: v => rmBn(v), axisFmt: v => fmtNum(v, 0), zero: true, endLabels: false });
  const a = asOf(roll, state.latest), y = a && asOf(roll, addMonths(a.t, -12));
  let rev = null; if (has('MY_FED_REV')) { const R = S.MY_FED_REV, i = idxLE(R, a.t); if (i >= 3) rev = R.v[i] + R.v[i - 1] + R.v[i - 2] + R.v[i - 3]; }
  setNote(c, `Over the four quarters to ${myfQ(a.t)} the federal government ran a ${a.v < 0 ? 'deficit' : 'surplus'} of ${rmBn(Math.abs(a.v))}` + (rev ? `, ${fmtNum(Math.abs(a.v) / rev * 100, 0)}% of its revenue` : '')
    + (y ? `; a year earlier it was ${rmBn(Math.abs(y.v))}` : '') + '.'
    + ' Overall balance = revenue minus operating spending minus net development spending (Bank Negara’s bulletin, which runs about a quarter behind). The finance ministry’s annual figure, usually quoted as a share of GDP, can differ after revisions.');
  setSource(c, 'Bank Negara Malaysia API (Monthly Statistical Bulletin, table 3.1, federal government finance); balance calculated');
}
function myfTiles() {   // EXTRA_HOOKS.my: tiles for Flows & finances (TILE_SETS.my picks them)
  if (((SUBTABS.my[state.sub.my || 0] || [])[0]) !== 'Flows & finances') return;
  const box = $('#myKpis'); if (!box) return;
  const tile = (l, v, d, f) => box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: l }), el('div', { class: 'k-value', text: v }), el('div', { class: 'k-delta', text: d }), el('div', { class: 'k-asof', text: f })));
  const F = myfFlows(), md = myfToDate(), sg = v => `${sign(v)}${rmBn(Math.abs(v))}`;
  if (F && F.t.length) { const n = F.t.length - 1, q = F.total.slice(-3).reduce((a, b) => a + b, 0);
    tile('Foreign bond flows', sg(F.total[n]), `${monthLab(F.t[n])} · 3 months ${sg(q)}`, 'BNM · ' + monthLab(F.t[n])); }
  if (md) tile('Bond flows this month', sg(md.v), `${monthLab(md.m)} to ${dShort(md.last)}`, 'BNM daily · ' + dShort(md.last));
  if (has('MY_RESERVES', 'USDMYR')) { const a = asOf(S.MY_RESERVES, state.latest), f = myfMonthEnd(S.USDMYR, a.t);
    if (f) tile('Reserves (US$)', 'US$' + fmtNum(a.v / f.v, 1) + 'bn', monthLab(a.t) + ' · month-end rate', 'BNM · ' + monthLab(a.t)); }
}
function buildMyFlows() {
  const g = $('#myGrid'); if (!g) return;
  seeAlso('sa_my_flows', g, [['Malaysia fund (EWM) flows: Country funds', 'asia', 'Across Asia', 'etf_flows'], ['Rate gap vs USD/MYR', 'my', 'Rates & bonds', 'my_gap']]);
  makeCard(g, { key: 'my_nrdebt', title: 'Foreign money in ringgit bonds', wide: true, defaultRange: '3Y', render: renderMyNrDebt,   // owner's request, 9 Dec 2026
    earliest: () => state.myfView === 'ext' ? Date.UTC(2009, 0, 1) : Date.UTC(2011, 1, 1),
    seg: { key: 'myfView', options: [['flows', 'Monthly flows'], ['hold', 'Holdings'], ['ext', 'External debt (quarterly)']] },
    kw: ['foreign bond flows', 'foreign flows', 'foreign holdings', 'non-resident holdings', 'bond flows', 'rentas', 'portfolio flows', 'ringgit flows'] });
  makeCard(g, { key: 'my_resv', title: 'International reserves', defaultRange: '10Y', earliest: Date.UTC(2000, 0, 1), render: renderMyResv });
  makeCard(g, { key: 'my_budget', title: 'Federal budget balance', defaultRange: '10Y', earliest: Date.UTC(2005, 0, 1), render: renderMyBudget });
}

// ------------------------------------------------------------------ CHINA → PROPERTY (Design plan 5, Step 2; owner's approval 26 Nov 2026)
// Home prices by city tier, the cities whose prices rose, home sales, building, and the 70-city table, from the National
// Bureau of Statistics' two monthly releases (data/cnprop.json, pipeline/cnprop.py), plus the BIS quarterly index from 2005
// (FRED). Loaded when the sub-tab opens. Tier averages are simple averages of the city indices over the bureau's own lists.
// Sales and building figures are year to date with growth as published (the bureau's "comparable basis").
const CNP_SUB = ['Property', ['cnp_tiers', 'cnp_up', 'cnp_sales', 'cnp_build', 'cnp_cities']];   // pushed last on China in init
const CNP_SRC_P = 'National Bureau of Statistics of China, 70-city home price release; tier averages calculated as the bureau does (simple averages)';
const CNP_SRC_R = 'National Bureau of Statistics of China, national real-estate release (year to date)';
let CNP = null, cnpLoading = null;
state.cnpView = 'new'; state.cnpSales = 'g'; state.cnpCity = 'movers';
function loadCnProp() {
  if (!cnpLoading) cnpLoading = loadJSON('data/cnprop.json').then(d => { CNP = d;
    for (const [id, x] of Object.entries(d)) if (!id.startsWith('_') && x && x.d) { S[id] = { id, ...x, t: x.d.map(v => v * DAY), v: x.v }; delete S[id].d; }
    return d; }).catch(() => { CNP = { _meta: {} }; return CNP; });
  return cnpLoading;
}
const cnpWait = c => { if (CNP) return false; loadCnProp().then(() => c.render()); setEmpty(c, 'Loading…'); return true; };
const cnpPct = (v, d = 1) => { const r = Math.round(v * 10 ** d) / 10 ** d; return (r > 0 ? '+' : r < 0 ? '−' : '') + fmtNum(Math.abs(r), d) + '%'; };
const CNP_HOW_TIERS = ' Tiers are the bureau’s own: tier 1 = Beijing, Shanghai, Guangzhou, Shenzhen; tier 2 = 31 provincial capitals and large cities; tier 3 = the other 35 of the 70. Each tier figure is the simple average of its cities’ indices, as the bureau computes it (from the rounded city figures here, so it can differ from the bureau’s by up to 0.1 point).';
const CNP_HOW_YTD = ' Year to date: the bureau publishes cumulative figures from January; January is never published alone, so January and February are one reading, dated February. Growth is as published, on the bureau’s “comparable basis” (last year’s base is restated), so it is not recomputed from the levels.';
function cnpLast(id) { return has(id) ? asOf(S[id], state.latest) : null; }

function renderCnpTiers(c) {
  if (cnpWait(c)) return;
  const v = state.cnpView;
  if (c.cnpLast !== v) {   // the long history opens at its full length; the monthly views at five years
    const was = c.cnpLast; c.cnpLast = v;
    if (v === 'bis' && (!c.range || c.range.preset === '5Y')) { c.range = { preset: 'MAX' }; return c.render(); }
    if (was === 'bis' && c.range && c.range.preset === 'MAX') { c.range = { preset: '5Y' }; return c.render(); }
  }
  const T = [['T1', 'Tier 1 (4 cities)'], ['T2', 'Tier 2 (31)'], ['T3', 'Tier 3 (35)']];
  if (v === 'bis') {
    if (!has('CN_HPI_BIS')) return setEmpty(c, 'The BIS index arrives with the next data run.');
    drawLines(c, [{ name: 'Residential property prices (BIS, 70 cities), 2010 = 100', data: pts(S.CN_HPI_BIS, state.from, state.to) },
      ...(has('CN_HPI_BIS_REAL') ? [{ name: 'The same after consumer-price inflation, 2010 = 100', data: pts(S.CN_HPI_BIS_REAL, state.from, state.to) }] : [])],
      { fmt: v2 => fmtNum(v2, 1), axisFmt: v2 => fmtNum(v2, 0), hlines: [{ y: 100 }] });
    const a = asOf(S.CN_HPI_BIS, state.latest), pk = S.CN_HPI_BIS.v.reduce((m, x, i) => x > m.v ? { v: x, t: S.CN_HPI_BIS.t[i] } : m, { v: -Infinity, t: 0 });
    setNote(c, `The BIS index stood at ${fmtNum(a.v, 1)} in ${myfQ(a.t)}, ${cnpPct((a.v / pk.v - 1) * 100)} from its peak in ${myfQ(pk.t)}.`
      + ' Quarterly, from the Bank for International Settlements: new homes in 70 cities until 2015, existing homes from 2016 (the bureau’s own series), so it runs about two quarters behind the monthly release.');
    setSource(c, 'Bank for International Settlements, residential property prices, via FRED (QCNN628BIS, QCNR628BIS)');
    return;
  }
  if (v === 'lvl') {
    if (!has('CNP_NEW_T1_IDX')) return setEmpty(c, 'No data yet.');
    const list = [];
    T.forEach(([t, lab], i) => {
      list.push({ name: `${lab.split(' (')[0]}, new homes`, data: pts(S[`CNP_NEW_${t}_IDX`], state.from, state.to), color: col(i) });
      list.push({ name: `${lab.split(' (')[0]}, second-hand`, data: pts(S[`CNP_OLD_${t}_IDX`], state.from, state.to), color: col(i), extra: { lineStyle: { type: 'dashed', width: 1.5 } } });
    });
    drawLines(c, list, { fmt: v2 => fmtNum(v2, 1), axisFmt: v2 => fmtNum(v2, 0), hlines: [{ y: 100 }], endLabels: false });
    const base = S.CNP_NEW_T1_IDX.unit || '', a = T.map(([t]) => cnpLast(`CNP_OLD_${t}_IDX`)), n = T.map(([t]) => cnpLast(`CNP_NEW_${t}_IDX`));
    setNote(c, `Since ${base.replace(' = 100', '')}, new-home prices have moved ${n.map((x, i) => `${cnpPct(x.v - 100)} in tier ${i + 1}`).join(', ')}; second-hand homes ${a.map((x, i) => `${cnpPct(x.v - 100)} in tier ${i + 1}`).join(', ')}.`
      + ' Each line chains the tier’s average monthly change from the first month the dashboard holds (= 100); dashed lines are second-hand homes.' + CNP_HOW_TIERS);
    setSource(c, CNP_SRC_P + '; levels chained from the monthly changes');
    return;
  }
  const k = v === 'old' ? 'OLD' : 'NEW', what = v === 'old' ? 'second-hand' : 'new-home';
  if (!has(`CNP_${k}_T1_YOY`)) return setEmpty(c, 'No data yet.');
  drawLines(c, T.map(([t, lab]) => ({ name: lab, data: pts(S[`CNP_${k}_${t}_YOY`], state.from, state.to) })), { fmt: v2 => cnpPct(v2), axisFmt: v2 => fmtNum(v2, 0) + '%', zero: true });
  const L = T.map(([t]) => cnpLast(`CNP_${k}_${t}_YOY`)), M = T.map(([t]) => cnpLast(`CNP_${k}_${t}_MOM`));
  setNote(c, `In ${monthLab(L[0].t)} ${what} prices were ${cnpPct(L[0].v)} on a year in tier-1 cities, ${cnpPct(L[1].v)} in tier 2 and ${cnpPct(L[2].v)} in tier 3 (on the month: ${M.map(x => cnpPct(x.v)).join(', ')}).`
    + ' Price change on a year (same month last year = 100), averaged over each tier’s cities.' + CNP_HOW_TIERS);
  setSource(c, CNP_SRC_P);
}
function renderCnpUp(c) {
  if (cnpWait(c)) return;
  if (!has('CNP_NEW_UP')) return setEmpty(c, 'No data yet.');
  drawLines(c, [{ name: 'New homes', data: pts(S.CNP_NEW_UP, state.from, state.to) }, { name: 'Second-hand homes', data: pts(S.CNP_OLD_UP, state.from, state.to) }],
    { fmt: v => fmtNum(v, 0) + ' of 70', axisFmt: v => fmtNum(v, 0), yExtra: { min: 0, max: 70, scale: false } });
  const a = cnpLast('CNP_NEW_UP'), b = cnpLast('CNP_OLD_UP'), pk = S.CNP_NEW_UP.v.reduce((m, x, i) => x > m.v ? { v: x, t: S.CNP_NEW_UP.t[i] } : m, { v: -1, t: 0 });
  setNote(c, `${fmtNum(a.v, 0)} of 70 cities saw new-home prices rise in ${monthLab(a.t)}; ${fmtNum(b.v, 0)} of 70 for second-hand homes. The most in the period held: ${fmtNum(pk.v, 0)} (${monthLab(pk.t)}).`
    + ' A count of cities whose price index rose on the month (last month = 100 above 100). Breadth turns before the averages do, but one month is noisy.');
  setSource(c, CNP_SRC_P + '; calculated');
}
function renderCnpSales(c) {
  if (cnpWait(c)) return;
  const v = state.cnpSales;
  if (!has('CNR_SOLD_R_G')) return setEmpty(c, 'No data yet.');
  const a = cnpLast('CNR_SOLD_R'), mon = a ? monthLab(a.t) : '';
  if (v === 'g') {
    drawLines(c, [{ name: 'New homes: floor space sold', data: pts(S.CNR_SOLD_R_G, state.from, state.to) }, { name: 'New homes: sales value', data: pts(S.CNR_VAL_R_G, state.from, state.to) },
      ...(has('CNR_RESALE_G') ? [{ name: 'Second-hand homes: floor space traded', data: pts(S.CNR_RESALE_G, state.from, state.to), extra: { lineStyle: { type: 'dashed', width: 1.5 } } }] : [])],
      { fmt: x => cnpPct(x), axisFmt: x => fmtNum(x, 0) + '%', zero: true });
    const f = cnpLast('CNR_SOLD_R_G'), g = cnpLast('CNR_VAL_R_G'), r = cnpLast('CNR_RESALE_G');
    setNote(c, `From January to ${mon}, new-home floor space sold was ${cnpPct(f.v)} on a year and sales value ${cnpPct(g.v)}` + (r && r.t === f.t ? `; second-hand homes traded ${cnpPct(r.v)}.` : '.')
      + ' Residential buildings only (the bureau’s headline also counts offices and shops).' + (has('CNR_RESALE_G') ? ` Second-hand transactions are online contract signings registered with the housing ministry; the bureau has published them since ${monthLab(S.CNR_RESALE_G.t[0])}.` : '') + CNP_HOW_YTD);
  } else if (v === '12m') {
    if (!has('CNR_SOLD_R_12M')) return setEmpty(c, 'Needs a year of history.');
    drawPair(c, { name: 'New homes sold, floor space, last 12 months (mn sq m)', data: pts(S.CNR_SOLD_R_12M, state.from, state.to) },
      { name: 'New homes sold, value, last 12 months (CNY bn)', data: pts(S.CNR_VAL_R_12M, state.from, state.to) },
      { fmtA: x => fmtNum(x, 0) + ' mn sq m', fmtB: x => 'CNY ' + fmtNum(x, 0) + 'bn', axisA: x => fmtNum(x, 0), axisB: x => fmtNum(x, 0) });
    const f = cnpLast('CNR_SOLD_R_12M'), y = f && asOf(S.CNR_SOLD_R_12M, addMonths(f.t, -12)), g = cnpLast('CNR_VAL_R_12M');
    setNote(c, `In the 12 months to ${monthLab(f.t)}, ${fmtNum(f.v, 0)} million square metres of new homes were sold for CNY ${fmtNum(g.v / 1000, 2)} trillion` + (y && y.t < f.t ? `; a year earlier, ${fmtNum(y.v, 0)} million.` : '.')
      + ' A running 12-month total: this year to date, plus last year’s total, minus last year to the same month. Levels are as published each month, so a restated base can shift it slightly.' + CNP_HOW_YTD);
  } else if (v === 'price') {
    if (!has('CNR_AVGP_R_12M')) return setEmpty(c, 'Needs a year of history.');
    drawLines(c, [{ name: 'Average price of new homes sold, last 12 months (CNY per sq m)', data: pts(S.CNR_AVGP_R_12M, state.from, state.to) }], { fmt: x => 'CNY ' + fmtNum(x, 0), axisFmt: x => fmtNum(x, 0) });
    const p = cnpLast('CNR_AVGP_R_12M'), y = asOf(S.CNR_AVGP_R_12M, addMonths(p.t, -12));
    setNote(c, `New homes sold in the 12 months to ${monthLab(p.t)} went for CNY ${fmtNum(p.v, 0)} a square metre on average` + (y && y.t < p.t ? `, ${cnpPct((p.v / y.v - 1) * 100)} on a year.` : '.')
      + ' Sales value ÷ floor space over 12 months. It moves with the mix of cities as well as with prices: when big-city sales hold up better, the average rises even if prices fall.');
  } else {
    if (!has('CNR_UNSOLD')) return setEmpty(c, 'No data yet.');
    drawLines(c, [{ name: 'Unsold new floor space, all buildings (mn sq m)', data: pts(S.CNR_UNSOLD, state.from, state.to) }, { name: 'Of which residential (mn sq m)', data: pts(S.CNR_UNSOLD_R, state.from, state.to) }],
      { fmt: x => fmtNum(x, 0) + ' mn sq m', axisFmt: x => fmtNum(x, 0) });
    const u = cnpLast('CNR_UNSOLD_R'), ug = cnpLast('CNR_UNSOLD_R_G');
    setNote(c, `At the end of ${monthLab(u.t)}, ${fmtNum(u.v, 0)} million square metres of new homes were unsold` + (ug ? `, ${cnpPct(ug.v)} on a year.` : '.')
      + ' Completed floor space for sale held by developers (“商品房待售面积”), at the month’s end. It counts only finished, unsold space, not homes sold off-plan and still unbuilt.');
  }
  setSource(c, CNP_SRC_R + (v === 'g' ? '' : '; calculated'));
}
function renderCnpBuild(c) {
  if (cnpWait(c)) return;
  if (!has('CNR_STARTS_G')) return setEmpty(c, 'No data yet.');
  drawLines(c, [{ name: 'New starts (floor space)', data: pts(S.CNR_STARTS_G, state.from, state.to) }, { name: 'Completions (floor space)', data: pts(S.CNR_DONE_G, state.from, state.to) },
    { name: 'Real-estate investment', data: pts(S.CNR_INV_G, state.from, state.to) }], { fmt: x => cnpPct(x), axisFmt: x => fmtNum(x, 0) + '%', zero: true });
  const s = cnpLast('CNR_STARTS_G'), d = cnpLast('CNR_DONE_G'), i = cnpLast('CNR_INV_G');
  setNote(c, `From January to ${monthLab(s.t)}, new starts were ${cnpPct(s.v)} on a year, completions ${cnpPct(d.v)} and investment ${cnpPct(i.v)}.`
    + ' All buildings by developers (homes, offices, shops); growth on a year, year to date. Homes started now are mostly finished two to three years later, so falling starts mean fewer completions ahead.' + CNP_HOW_YTD);
  setSource(c, CNP_SRC_R);
}
function renderCnpCities(c) {
  if (cnpWait(c)) return;
  const T = CNP._cities;
  if (!T || !T.rows) return setEmpty(c, 'No data yet.');
  const b = htmlBody(c), v = state.cnpCity, rows = T.rows.map(r => ({ city: r[0], cn: r[1], tier: r[2], nm: r[3], ny: r[4], om: r[5], oy: r[6] }));
  const chips = el('div', { class: 'seg-chips', role: 'group', 'aria-label': 'Cities' }, ...[['movers', 'Tier 1 and movers'], ['2', 'Tier 2 (31)'], ['3', 'Tier 3 (35)']].map(([k, lab]) =>
    el('button', { type: 'button', text: lab, 'aria-selected': String(v === k), onclick: () => { state.cnpCity = k; c.render(); } })));
  const cell = x => el('td', { class: 'num' + (x > 0.05 ? ' up' : x < -0.05 ? ' dn' : ''), text: cnpPct(x) });
  const tr = r => el('tr', { class: 'row', title: r.cn }, el('td', { class: 'l', text: r.city }), cell(r.nm), cell(r.ny), cell(r.om), cell(r.oy));
  const grp = t => el('tr', { class: 'grp' }, el('td', { colspan: 5, text: t }));
  const tb = el('tbody'), by = (a, z) => a.ny - z.ny;
  if (v === 'movers') {
    const t2 = rows.filter(r => r.tier === 2).sort(by);
    tb.append(grp('Tier 1'), ...rows.filter(r => r.tier === 1).map(tr), grp('Tier 2: the four weakest and the four strongest on a year (new homes)'), ...t2.slice(0, 4).map(tr), ...t2.slice(-4).map(tr));
  } else tb.append(...rows.filter(r => r.tier === +v).sort(by).map(tr));
  b.append(chips, el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table' },
    el('thead', {}, el('tr', {}, ...['City', 'New, month', 'New, year', 'Second-hand, month', 'Second-hand, year'].map((h, i) => el('th', { class: i ? '' : 'l', text: h })))), tb)));
  if (v !== 'movers') capRows(tb, 'cnp_cities_' + v, 14);
  const up = rows.filter(r => r.ny > 0).length, t = Date.UTC(+T.month.slice(0, 4), +T.month.slice(5) - 1, 1);
  setCount(c, '70 cities');
  setNote(c, `In ${monthLab(t)}, ${up} of 70 cities had higher new-home prices than a year earlier; the strongest was ${rows.reduce((m, r) => r.ny > m.ny ? r : m).city} (${cnpPct(rows.reduce((m, r) => r.ny > m.ny ? r : m).ny)}) and the weakest ${rows.reduce((m, r) => r.ny < m.ny ? r : m).city} (${cnpPct(rows.reduce((m, r) => r.ny < m.ny ? r : m).ny)}).`
    + ' Change in each city’s price index, as published: on the month (last month = 100) and on a year (same month last year = 100), new and second-hand homes. Tier 2 and 3 views run from the weakest on a year; hover a city for its Chinese name.' + CNP_HOW_TIERS);
  c.csv = [['City', 'Chinese name', 'Tier', 'New homes, on the month %', 'New homes, on a year %', 'Second-hand, on the month %', 'Second-hand, on a year %'], ...rows.map(r => [r.city, r.cn, r.tier, r.nm, r.ny, r.om, r.oy])];
  setSource(c, CNP_SRC_P); setAsOf(c, t, 'm');
}
function cnpTiles() {   // EXTRA_HOOKS.cn: the five tiles of the Property sub-tab (TILE_SETS.cn.Property picks them)
  if (((SUBTABS.cn[state.sub.cn || 0] || [])[0]) !== 'Property') return;
  if (!CNP) { loadCnProp().then(() => state.tab === 'cn' && renderTab()); return; }
  const box = $('#cnKpis'); if (!box) return;
  const tile = (l, v, d, f) => box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: l }), el('div', { class: 'k-value', text: v }), el('div', { class: 'k-delta', text: d }), el('div', { class: 'k-asof', text: f })));
  for (const t of [1, 2, 3]) { const y = cnpLast(`CNP_NEW_T${t}_YOY`), m = cnpLast(`CNP_NEW_T${t}_MOM`); if (y) tile(`Tier ${t} new homes`, cnpPct(y.v), `on a year · month ${cnpPct(m.v)}`, 'NBS 70 cities · ' + monthLab(y.t)); }
  const u = cnpLast('CNP_NEW_UP'), o = cnpLast('CNP_OLD_UP');
  if (u) tile('Cities with rising prices', `${fmtNum(u.v, 0)} of 70`, `second-hand: ${fmtNum(o.v, 0)}`, 'NBS 70 cities · ' + monthLab(u.t));
  const f = cnpLast('CNR_SOLD_R_G'), g = cnpLast('CNR_VAL_R_G');
  if (f) tile('New homes sold (area)', cnpPct(f.v), `value ${cnpPct(g.v)}`, 'NBS · Jan to ' + monthLab(f.t));
}
function buildCnProp() {
  const g = $('#cnGrid'); if (!g) return;
  makeCard(g, { key: 'cnp_tiers', title: 'Home prices by city tier', defaultRange: '5Y', earliest: Date.UTC(2005, 0, 1),
    seg: { key: 'cnpView', options: [['new', 'New'], ['old', 'Second-hand'], ['lvl', 'Since Dec 2021'], ['bis', 'Long history']] }, render: renderCnpTiers });
  makeCard(g, { key: 'cnp_up', title: 'Cities where prices rose', defaultRange: '5Y', render: renderCnpUp });
  makeCard(g, { key: 'cnp_sales', title: 'Home sales', defaultRange: '5Y', seg: { key: 'cnpSales', options: [['g', 'Growth'], ['12m', '12-month total'], ['price', 'Average price'], ['stock', 'Unsold stock']] }, render: renderCnpSales });
  makeCard(g, { key: 'cnp_build', title: 'Starts, completions, investment', defaultRange: '5Y', render: renderCnpBuild });
  makeCard(g, { key: 'cnp_cities', title: 'Prices by city', wide: true, range: false, render: renderCnpCities });
}
