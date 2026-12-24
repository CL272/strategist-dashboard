// ------------------------------------------------------------------ STRUCTURED PRODUCTS (WP38 to WP43)
// Every structured product is a bond plus options the client buys or sells; five market inputs set its terms:
// volatility, skew, correlation, interest rates and dividends. This page shows those inputs, turns them into "which
// structure families have rich terms now, and is the backdrop safe for them", ranks underlyings by premium per unit of
// barrier risk, prices indicative terms with a back-test, and tracks the owner's live notes (browser only).
// Loaded after app.js; uses its helpers (makeCard, drawLines, S, state, ...). Data: data/structured.json (WP37).
// Generic structure names only; every number is indicative, before issuer margin, not a quote.
'use strict';
let SPD = null, SPH = null, spLoading = null, sphLoading = null;
const SP_LBL = 'Indicative, from public option prices and a simple model, before issuer margin; not a quote.';
const SPX_SRC_ALL = 'Cboe (delayed option prices and index histories); Yahoo Finance (prices, dividends); FRED (rates); calculated';
state.spMargin = 1.5;   // issuer margin, % a year (owner's default)
async function loadSP() {
  if (SPD) return SPD;
  if (!spLoading) spLoading = loadJSON('data/structured.json').then(d => {
    SPD = d;
    for (const [id, x] of Object.entries(d)) if (id.startsWith('SP_') && x && x.d) { S[id] = { id, ...x, t: x.d.map(v => v * DAY), v: x.v }; delete S[id].d; }
    return d;
  }).catch(() => { SPD = { under: {}, baskets: [], earnings: {}, fx: {}, _meta: {} }; return SPD; });
  return spLoading;
}
// Design plan 8: Cboe's delayed quotes refuse automated readers (since 19 Nov 2026). When no option chain was read, the cards
// that would use listed prices say so, with the date of the last good read taken from the data (never typed).
function spChainGone() {
  const m = SPD && SPD._meta; if (!m || !('n_chain' in m) || m.n_chain) return null;
  const pc = S.SP_PC_EQUITY, t = m.chain_last ? dayMs(m.chain_last) : pc && pc.t.length ? pc.t[pc.t.length - 1] : null;
  return { t, why: m.chain_why === 'no answer' ? 'Cboe did not answer' : 'Cboe now refuses automated readers' };
}
const spChainLine = () => { const g = spChainGone(); return g ? `Listed option prices unavailable${g.t ? ` since ${nice(g.t)}` : ''}: ${g.why}. ` : ''; };
async function loadSPH() {
  if (SPH) return SPH;
  if (!sphLoading) sphLoading = loadJSON('data/structured_hist.json').then(d => {
    SPH = {}; for (const [id, x] of Object.entries(d)) SPH[id] = { t: x.d.map(v => v * DAY), v: x.v }; return SPH;
  }).catch(() => { SPH = {}; return SPH; });
  return sphLoading;
}
const spU = id => SPD && SPD.under && SPD.under[id];
const spPct = id => { if (!has(id)) return null; const r = pctRank(S[id], state.latest, 10); return r ? r.p : null; };
const spLast = id => has(id) ? asOf(S[id], state.latest) : null;
const ordF = p => p == null ? '–' : ordinal(Math.max(1, p));
const pc1 = v => v == null || isNaN(v) ? '–' : fmtNum(v, 1) + '%';
const pc2 = v => v == null || isNaN(v) ? '–' : fmtNum(v, 2) + '%';
function spMed(a) { const b = a.filter(x => x != null && isFinite(x)).sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : null; }
// interest rates for pricing (owner's choice: FRED; the ringgit and Singapore dollar have no FRED series)
function rateFor(ccy, years) {
  const L = id => { const a = spLast(id); return a ? a.v : null; };
  const curve = pts => { const p = pts.map(([t, id]) => [t, L(id)]).filter(x => x[1] != null); if (!p.length) return null;
    if (years <= p[0][0]) return p[0][1]; if (years >= p[p.length - 1][0]) return p[p.length - 1][1];
    let i = 1; while (p[i][0] < years) i++; const w = (years - p[i - 1][0]) / (p[i][0] - p[i - 1][0]); return p[i - 1][1] + w * (p[i][1] - p[i - 1][1]); };
  const two = (s, l) => curve([[0.25, s], [10, l]]);
  const map = {
    USD: [() => curve([[1 / 12, 'UST1M'], [0.25, 'UST3M'], [0.5, 'UST6M'], [1, 'UST1Y'], [2, 'UST2Y'], [3, 'UST3Y'], [5, 'UST5Y'], [10, 'UST10Y']]), 'FRED (Treasury curve)'],
    EUR: [() => two('EA_DFR_F', 'DE_10Y'), 'FRED (ECB deposit rate, Bund)'], AUD: [() => two('AU_IB3M_F', 'AU_LT_F'), 'FRED (OECD Australian rates)'],
    JPY: [() => two('JP_IB3M_F', 'JP_LT_F'), 'FRED (OECD Japanese rates)'], GBP: [() => two('UK_CALL', 'GB_LT_F'), 'UK overnight rate (OECD); FRED (UK 10Y)'],
    MYR: [() => curve([[1 / 12, 'MY_IB_1M'], [0.25, 'MY_IB_3M'], [0.5, 'MY_IB_6M'], [1, 'MY_FD12']]), 'Bank Negara (interbank rates, 12-month deposit rate; no FRED series)'],
    SGD: [() => curve([[0.25, 'SORA3M'], [1, 'SGS1Y'], [2, 'SGS2Y'], [10, 'SGS10Y']]), 'MAS (SORA, SGS yields; no FRED series)'],
    CNY: [() => two('CN_3M', 'CN_10Y'), 'OECD'], KRW: [() => two('KR_3M', 'KR_10Y'), 'OECD'], INR: [() => two('IN_3M', 'IN_10Y'), 'OECD'],
  };
  const m = map[ccy] || (ccy === 'HKD' ? map.USD : null);   // Hong Kong dollar: pegged, uses US rates
  let v = m ? m[0]() : null, src = m ? m[1] + (ccy === 'HKD' ? ' (HKD pegged to USD)' : '') : '';
  const fb = { EUR: [() => two('EA_DFR', 'EA10Y'), 'ECB (FRED series not loaded)'], AUD: [() => two('AU_3M', 'AU_10Y'), 'RBA (FRED series not loaded)'], JPY: [() => two('JP_CALL', 'JGB10Y'), 'Bank of Japan (FRED series not loaded)'] }[ccy];
  if (v == null && fb) { v = fb[0](); src = fb[1]; }
  if (v == null) { v = map.USD[0]() ?? 4; src = 'US rates (no local rate on file)'; }
  return { r: v / 100, src };
}
const spCcyRate = ccy => ['MYR', 'SGD', 'USD', 'EUR', 'AUD', 'JPY', 'GBP', 'CNY', 'KRW', 'INR', 'HKD'].includes(ccy) ? ccy : 'USD';
function spVol(x, days, m) { const M = SPD._meta; return x && x.surf ? SPM.volAt(x.surf, M.tenors, M.mny, days, m) : null; }

// realised volatility of a daily series (FX pairs): latest 3-month value (%, a year) and its 10-year percentile
const fxRvCache = {};
function fxRv(id, days = 63) {
  if (!has(id)) return null; if (fxRvCache[id + days]) return fxRvCache[id + days];
  const s = S[id], r = []; for (let i = 1; i < s.v.length; i++) r.push(Math.log(s.v[i] / s.v[i - 1]));
  const vol = []; let a = 0, b = 0;
  for (let i = 0; i < r.length; i++) { a += r[i]; b += r[i] * r[i]; if (i >= days) { a -= r[i - days]; b -= r[i - days] * r[i - days]; }
    if (i >= days - 1) vol.push([s.t[i + 1], Math.sqrt(Math.max(b / days - (a / days) ** 2, 0) * 252) * 100]); }
  if (!vol.length) return null;
  const last = vol[vol.length - 1], w = vol.filter(x => x[0] >= addMonths(last[0], -120)).map(x => x[1]);
  return (fxRvCache[id + days] = { v: last[1], t: last[0], pct: w.filter(x => x <= last[1]).length / w.length * 100, series: vol });
}
// ---- the five inputs (and percentiles) behind the matrix
function spInputs() {
  const us = Object.entries(SPD.under).filter(([, x]) => x.kind === 'us' && x.src === 'chain');
  const ssVol = spMed(us.map(([, x]) => x.surf[1][SPD._meta.mny.indexOf(1)] * 100));
  const ssPct = spMed(['SP_VXAPL', 'SP_VXAZN', 'SP_VXGOG', 'SP_VXGS'].map(spPct));
  const ivrv = spMed(us.map(([, x]) => x.rv3m ? x.surf[1][SPD._meta.mny.indexOf(1)] * 100 / x.rv3m : null));
  const usAbove = us.length ? us.filter(([, x]) => x.above200).length / us.length * 100 : null;
  const s2 = has('UST10Y', 'UST2Y') ? combine(S.UST10Y, S.UST2Y, (a, b) => a - b, { label: '2s10s' }, 5 * DAY) : null;
  const cur = s2 && pctRank(s2, state.latest, 10);
  const effr = spLast('EFFR'), u2 = spLast('UST2Y'), gap = effr && u2 ? u2.v - effr.v : null;
  const chg = (id, m) => { const a = spLast(id), b = a && asOf(S[id], addMonths(a.t, -m)); return a && b ? a.v - b.v : null; };
  const brUS = TICK && typeof breadth === 'function' ? breadth('US') : null, brNow = brUS && brUS.t.length ? brUS.a200.filter(v => v != null).slice(-1)[0] : null;
  return { vix: spLast('VIX'), vixP: spPct('VIX'), vix1yP: spPct('SP_VIX1Y'), ssVol, ssPct, ivrv, corrP: spPct('SP_COR3M'), corr: spLast('SP_COR3M'),
    skewP: spPct('SP_SKEW'), skew: spLast('SP_SKEW'), dspxP: spPct('SP_DSPX'), rateP: spPct('UST2Y'), rate: u2, moveP: spPct('MOVE'), gvzP: spPct('SP_GVZ'),
    curveP: cur ? cur.p : null, curve: cur ? cur.v : null, fedGap: gap, hyP: spPct('HY_OAS'), igP: spPct('IG_OAS'), hy3m: chg('HY_OAS', 3),
    stress3m: chg('STRESS_COMPOSITE', 3), regime: spLast('REG_QUAD'), breadth: brNow, usAbove, real3m: chg('REAL10Y', 3),
    goldUp: (trendStats('GOLD') || {}).up, spxUp: (trendStats('SPX') || {}).up, vvixP: spPct('VVIX'), emP: spPct('SP_VXEEM'),
    fxP: spMed(['USDMYR', 'USDSGD', 'AUDUSD', 'EURUSD'].map(id => { const v = fxRv(id); return v ? v.pct : null; })), myrReer: spPct('REER_MYR') };
}
// ---- the structure matrix: terms (what the market pays) and backdrop (whether conditions suit holding it)
const RFT = (rich, thin) => rich ? 'Rich' : thin ? 'Thin' : 'Fair';
const SP_STRUCT = [
  { key: 'eln', name: 'ELN / FCN on a single share', go: ['Underlyings'], price: 'fcn',
    terms: I => [RFT(I.ssPct >= 60 && I.ivrv > 1.1, I.ssPct != null && I.ssPct <= 30), `single-stock vol ${ordF(I.ssPct)} pct; implied ÷ realised ${I.ivrv ? fmtNum(I.ivrv, 2) : '–'}`],
    back: I => I.usAbove == null ? ['Mixed', 'check each share'] : I.usAbove >= 50 ? ['Supportive', `${fmtNum(I.usAbove, 0)}% of US names above their 200-day`] : I.usAbove < 35 ? ['Hostile', `only ${fmtNum(I.usAbove, 0)}% of US names above their 200-day`] : ['Mixed', `${fmtNum(I.usAbove, 0)}% of US names above their 200-day`],
    fits: 'is happy to own the share at the strike and wants income meanwhile', risk: 'ends up holding the share after a fall below the strike', not: 'anyone who would not buy the share outright' },
  { key: 'idx', name: 'FCN / autocallable on an index', go: ['Pricer'], price: 'auto1',
    terms: I => [RFT(I.vixP >= 60 || I.skewP >= 70, I.vixP != null && I.vixP <= 30 && I.skewP <= 40), `index vol ${ordF(I.vixP)} pct; skew ${ordF(I.skewP)} pct (deep barriers ${I.skewP >= 70 ? 'well paid' : 'ordinary'})`],
    back: I => { const ok = [I.stress3m == null || I.stress3m <= 0, !I.regime || I.regime.v !== 4, I.breadth == null || I.breadth > 40]; const n = ok.filter(Boolean).length;
      return [n === 3 ? 'Supportive' : n === 2 ? 'Mixed' : 'Hostile', `stress ${I.stress3m != null && I.stress3m > 0 ? 'rising' : 'not rising'}; regime ${I.regime && I.regime.v === 4 ? 'Slowdown' : 'not Slowdown'}; US breadth ${I.breadth != null ? fmtNum(I.breadth, 0) + '%' : '–'}`]; },
    fits: 'expects the index to hold or drift and wants a steady coupon', risk: 'a sharp fall through the knock-in turns it into an index loss', not: 'a client who needs the money before maturity' },
  { key: 'wo', name: 'Worst-of autocallable (basket)', go: ['Underlyings'], price: 'auto3',
    terms: I => [RFT(I.corrP <= 30 && I.ssPct >= 60, I.corrP >= 60), `implied correlation ${ordF(I.corrP)} pct (low = higher coupons); single-stock vol ${ordF(I.ssPct)} pct`],
    back: I => I.dspxP >= 80 ? ['Hostile', `dispersion ${ordF(I.dspxP)} pct: rich but fragile, one name can break it`] : I.breadth != null && I.breadth > 50 ? ['Supportive', `dispersion ${ordF(I.dspxP)} pct; breadth ${fmtNum(I.breadth, 0)}%`] : ['Mixed', `dispersion ${ordF(I.dspxP)} pct; breadth ${I.breadth != null ? fmtNum(I.breadth, 0) + '%' : '–'}`],
    fits: 'is comfortable owning the weakest of the names', risk: 'only one name needs to fall for a loss; low correlation is why the coupon is high', not: 'a first structured product' },
  { key: 'cpn', name: 'Capital-protected participation note', go: ['Protection & rates'], price: 'pp',
    terms: I => [RFT(I.rateP >= 60 && (I.vix1yP == null || I.vix1yP <= 50), I.rateP != null && I.rateP <= 30), `USD 2Y ${I.rate ? fmtNum(I.rate.v, 2) + '%' : '–'} (${ordF(I.rateP)} pct); 1-year index vol ${ordF(I.vix1yP)} pct`],
    back: () => ['Supportive', 'the cost is giving up some upside, not capital (issuer credit risk aside)'],
    fits: 'wants market upside without risking capital at maturity', risk: 'issuer credit; money locked until maturity; upside below owning the index', not: 'a client who may need early access' },
  { key: 'shark', name: 'Sharkfin / capped participation', go: ['Pricer'], price: 'shark',
    terms: I => [RFT(I.rateP >= 60 && I.vixP >= 50, I.rateP != null && I.rateP <= 30), `rates ${ordF(I.rateP)} pct; index vol ${ordF(I.vixP)} pct (the cap is worth more when vol is high)`],
    back: I => I.spxUp && I.vixP < 70 ? ['Supportive', 'index in an uptrend, volatility not stretched'] : ['Mixed', 'suits a moderate rise, not a surge or a fall'],
    fits: 'expects a moderate rise and wants capital protected', risk: 'gains are capped; above the cap the return drops back', not: 'a client expecting a strong rally' },
  { key: 'dci', name: 'Dual currency investment (DCI)', go: ['FX & DCI'],
    terms: I => [RFT(I.fxP >= 60, I.fxP != null && I.fxP <= 30), `FX volatility ${ordF(I.fxP)} pct of 10 years (MYR, SGD, AUD, EUR pairs)`],
    back: I => I.myrReer != null && I.myrReer < 40 ? ['Supportive', `ringgit cheap (real rate ${ordF(I.myrReer)} pct): being converted into MYR is less painful`] : ['Mixed', `ringgit real rate ${ordF(I.myrReer)} pct; check the pair on FX & DCI`],
    fits: 'has a real use for the second currency', risk: 'converted at the strike after an adverse move', not: 'a client who needs a specific currency back' },
  { key: 'gold', name: 'Gold-linked ELN / DCI', go: ['FX & DCI'],
    terms: I => [RFT(I.gvzP >= 60, I.gvzP != null && I.gvzP <= 30), `gold volatility ${ordF(I.gvzP)} pct`],
    back: I => { const n = [I.goldUp, I.real3m != null && I.real3m <= 0].filter(Boolean).length; return [n === 2 ? 'Supportive' : n === 1 ? 'Mixed' : 'Hostile', `gold ${I.goldUp ? 'above' : 'below'} its trend; US real yield ${I.real3m != null && I.real3m > 0 ? 'rising' : 'not rising'}`]; },
    fits: 'is happy to buy gold lower or wants income on a gold view', risk: 'converted into gold (or cash) at the strike after a fall', not: 'a client who cannot hold gold' },
  { key: 'acc', name: 'Accumulator / decumulator', go: ['Pricer'], price: 'acc', warn: 'High risk: leveraged, open-ended commitment',
    terms: I => [RFT(I.ssPct >= 60, I.ssPct != null && I.ssPct <= 30), `single-stock vol ${ordF(I.ssPct)} pct (higher = bigger discount)`],
    back: I => I.spxUp && I.vvixP < 50 ? ['Mixed', 'steady uptrend and calm vol-of-vol; still high risk'] : ['Hostile', 'trend or volatility not steady enough'],
    fits: 'wants to build a position below the market and can afford double buying in a fall', risk: 'buys twice as much as the price falls; knocked out early in a rise', not: 'most private clients' },
  { key: 'ra', name: 'Range accrual (rates or FX)', go: ['Protection & rates'],
    terms: I => [RFT(I.moveP >= 60, I.moveP != null && I.moveP <= 30), `rates volatility (MOVE) ${ordF(I.moveP)} pct`],
    back: I => I.fedGap != null && Math.abs(I.fedGap) < 0.25 ? ['Supportive', 'Fed on hold (2Y close to the policy rate)'] : ['Mixed', `2Y ${I.fedGap != null ? (I.fedGap < 0 ? 'below' : 'above') : '–'} the policy rate: a move is priced`],
    fits: 'expects the reference to stay in a range', risk: 'earns nothing on days outside the range', not: 'a client expecting a big move either way' },
  { key: 'call', name: 'Callable fixed-rate / step-up note', go: ['Protection & rates'],
    terms: I => [RFT(I.rateP >= 60 && I.moveP >= 60, I.rateP != null && I.rateP <= 30), `rates ${ordF(I.rateP)} pct; rates vol ${ordF(I.moveP)} pct`],
    back: I => I.fedGap != null && I.fedGap < -0.25 ? ['Mixed', 'cuts are priced: likely to be called early'] : ['Supportive', 'high coupon locked in unless rates fall'],
    fits: 'wants a high fixed coupon and accepts being called when rates fall', risk: 'called when it suits the issuer; reinvestment at lower rates', not: 'a client who needs a fixed maturity' },
  { key: 'steep', name: 'Curve steepener note', go: ['Protection & rates'],
    terms: I => [RFT(I.curveP <= 30, I.curveP != null && I.curveP >= 70), `2s10s ${I.curve != null ? fmtNum(I.curve * 100, 0) + 'bp' : '–'} (${ordF(I.curveP)} pct; flat = cheap entry)`],
    back: I => I.fedGap != null && I.fedGap < -0.25 ? ['Supportive', 'Fed cuts priced: curves usually steepen'] : ['Mixed', 'no cuts priced yet'],
    fits: 'expects the gap between long and short rates to widen', risk: 'pays little if the curve stays flat', not: 'a client wanting a fixed income stream' },
  { key: 'cln', name: 'Credit-linked note', go: null,
    terms: I => [RFT(I.hyP >= 60 && I.igP >= 60, I.hyP != null && I.hyP <= 30), `HY spread ${ordF(I.hyP)} pct; IG spread ${ordF(I.igP)} pct`],
    back: I => I.hy3m != null && I.hy3m > 0.3 ? ['Hostile', 'spreads widening over 3 months'] : I.stress3m != null && I.stress3m > 10 ? ['Mixed', 'stress composite rising'] : ['Supportive', 'spreads not widening; stress calm'],
    fits: 'wants a higher yield for taking a named company’s credit risk', risk: 'a default or credit event at the reference company', not: 'a client who cannot judge credit risk' },
];
function spMatrix() { const I = spInputs(); return SP_STRUCT.map(s => { const [t, tw] = s.terms(I), [b, bw] = s.back(I); return { s, t, tw, b, bw }; }); }
const SP_TONE = { Rich: '--good', Fair: '--muted', Thin: '--warning', Supportive: '--good', Mixed: '--warning', Hostile: '--critical' };
const spDot = w => el('span', { class: 'qdot', style: `background:${tok(SP_TONE[w])}` });
function spGoPrice(preset) { state.spPreset = preset; goSub('sp', 'Pricer'); }
function renderSpMatrix(c) {
  const b = htmlBody(c); if (!SPD || !SPD.under) { b.append(el('div', { class: 'empty', text: 'Loading…' })); return; }
  const heads = ['Structure', 'Terms now', 'Backdrop', 'Fits a client who…', 'Main risk', ''];
  const tb = el('tbody'), csv = [['Structure', 'Terms', 'Why', 'Backdrop', 'Why', 'Fits', 'Main risk', 'Not for']];
  for (const { s, t, tw, b: bk, bw } of spMatrix()) {
    tb.append(el('tr', { class: 'row' }, el('td', { class: 'l' }, el('b', { text: s.name }), s.warn ? el('div', { class: 'small', style: `color:${tok('--critical')}`, text: s.warn }) : ''),
      el('td', { class: 'l', title: tw }, spDot(t), t, el('div', { class: 'muted small', text: tw })), el('td', { class: 'l', title: bw }, spDot(bk), bk, el('div', { class: 'muted small', text: bw })),
      el('td', { class: 'l small', text: s.fits, title: 'Not for: ' + s.not }), el('td', { class: 'l small', text: s.risk }),
      el('td', {}, s.price ? el('button', { type: 'button', class: 'ghost', text: 'Price →', onclick: () => spGoPrice(s.price) }) : s.go ? el('button', { type: 'button', class: 'ghost', text: 'Open →', onclick: () => goSub('sp', s.go[0]) }) : el('button', { type: 'button', class: 'ghost', text: 'Spreads →', onclick: () => goSub('fixed', 'Spreads') }))));
    csv.push([s.name, t, tw, bk, bw, s.fits, s.risk, s.not]);
  }
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'sp-matrix' }, el('thead', {}, el('tr', {}, ...heads.map(h => el('th', { class: 'l', text: h })))), tb)));
  c.csv = csv;
  setNote(c, 'Rich terms always mean the market sees more risk: read Terms and Backdrop together; rich with a hostile backdrop is the classic trap. Terms = how much the option market pays now against its own 10-year history; Backdrop = whether trend, stress, breadth and policy suit holding it. Hover a client column for who it is not for. Structures to discuss, not recommendations. ' + SP_LBL);
  setSource(c, SPX_SRC_ALL + '; dashboard stress, regime and breadth');
}
function spReadLines() {
  const I = spInputs(), out = [];
  if (I.rateP >= 60 && (I.vixP == null || I.vixP <= 60)) out.push(`Capital-protected notes on indices get good terms: US 2-year yield ${I.rate ? fmtNum(I.rate.v, 2) + '%' : ''} (${ordF(I.rateP)} percentile) while index volatility is ordinary (VIX ${I.vix ? fmtNum(I.vix.v, 1) : '–'}).`);
  if (I.ssPct >= 60 || (I.ssVol && I.vix && I.ssVol > I.vix.v * 1.8)) {
    const neg = SIG && SIG.ideas ? SIG.ideas.filter(g => g.net > 0 && g.dir < 0).map(g => g.target_name) : [];
    out.push(`Single-stock and worst-of coupons look rich (median US share 3-month implied vol ${fmtNum(I.ssVol, 0)}% against ${I.vix ? fmtNum(I.vix.v, 0) : '–'}% for the index)${neg.length ? `, but the Signals page is cautious on ${neg.slice(0, 2).join(' and ')}` : ''}.`);
  }
  if (I.corrP != null && I.corrP <= 20) out.push(`Implied correlation is at its ${ordF(I.corrP)} percentile${I.dspxP >= 80 ? ` and dispersion at its ${ordF(I.dspxP)}` : ''}: worst-of baskets pay more because one name can break away; that is the risk being paid for.`);
  if (I.skewP >= 70) out.push(`Downside protection is expensive (skew ${ordF(I.skewP)} percentile), so deep barriers are relatively well paid.`);
  if (I.gvzP >= 70) out.push(`Gold volatility is high (${ordF(I.gvzP)} percentile): gold-linked ELNs and DCIs pay more than usual.`);
  if (I.vixP != null && I.vixP <= 25) out.push('Index volatility is low: coupons on index notes are thin; protection is cheap to buy.');
  return out.length ? out : ['No input is far from its normal range: terms are ordinary across structures.'];
}
function renderSpRead(c) {
  const b = htmlBody(c); if (!SPD || !SPD.under) { b.append(el('div', { class: 'empty', text: 'Loading…' })); return; }
  b.append(el('ul', { class: 'sp-read' }, ...spReadLines().map(t => el('li', { text: t }))));
  setNote(c, 'Rule-based sentences from the inputs on this page, refreshed with every data run. A starting point for a client conversation, not advice.');
  setSource(c, SPX_SRC_ALL);
}
function renderSpPutwrite(c) {
  if (!has('SP_PUT', 'SPX')) return setEmpty(c, 'Waiting for data.');
  const from = Math.max(state.from, S.SP_PUT.t[0]);
  drawLines(c, [{ name: 'Selling 1-month S&P 500 puts (Cboe PUT index)', data: rebase(S.SP_PUT, from, state.to) }, { name: 'S&P 500 (price)', data: rebase(S.SPX, from, state.to) }],
    { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0), hlines: [{ y: 100 }] });
  const st = s => { const p = pts(s, Date.UTC(2007, 0, 1), state.latest); if (p.length < 2) return null; const yrs = (p[p.length - 1][0] - p[0][0]) / (365.25 * DAY); let pk = -Infinity, dd = 0; for (const [, v] of p) { pk = Math.max(pk, v); dd = Math.min(dd, v / pk - 1); } return [(Math.pow(p[p.length - 1][1] / p[0][1], 1 / yrs) - 1) * 100, dd * 100]; };
  const a = st(S.SP_PUT), b = st(S.SPX);
  setNote(c, `The long-run record of the trade inside ELNs and FCNs: since 2007 selling puts returned ${a ? fmtNum(a[0], 1) : '–'}% a year with a worst fall of ${a ? fmtNum(-a[1], 0) : '–'}%, against ${b ? fmtNum(b[0], 1) : '–'}% (price only) and ${b ? fmtNum(-b[1], 0) : '–'}% for the index. The put seller gives up the big gains in exchange for income and smaller (not small) losses.`);
  setSource(c, 'Cboe (PUT index, fully collateralised; total return); Yahoo Finance (S&P 500, price only)');
}
const SP_INPUTS = [['VIX', 'Index volatility (VIX)', 'Higher = coupons on index notes are richer and capital-protected notes buy less upside.'],
  ['SP_VIX1Y', 'Index volatility, 1 year (VIX1Y)', 'The volatility a 1-year note is priced on.'], ['SP_COR3M', 'Implied correlation (COR3M)', 'Lower = worst-of baskets pay more, because one name is likelier to break away.'],
  ['SP_SKEW', 'Skew (Cboe SKEW)', 'Higher = deep out-of-the-money puts are expensive, so deep barriers are better paid.'], ['SP_DSPX', 'Dispersion (DSPX)', 'Higher = single names moving apart: rich but fragile for worst-of notes.'],
  ['SP_VXEEM', 'Emerging-market volatility (VXEEM)', 'Higher = Asian and EM underlyings pay more.'], ['SP_GVZ', 'Gold volatility (GVZ)', 'Higher = gold-linked structures pay more.'],
  ['MOVE', 'Rates volatility (MOVE)', 'Higher = range accruals and callable notes pay more.'], ['UST2Y', 'US 2-year yield', 'Higher = more budget for capital protection.']];
state.spInput = 'VIX';
function renderSpInputs(c) {
  const row = SP_INPUTS.find(x => x[0] === state.spInput) || SP_INPUTS[0], id = row[0]; if (!has(id)) return setEmpty(c, 'Waiting for data.');
  const r = pctRank(S[id], state.latest, 10), w = S[id].v.filter((_, i) => S[id].t[i] >= addMonths(state.latest, -120)).slice().sort((a, b) => a - b), med = w[Math.floor(w.length / 2)];
  drawLines(c, [{ name: row[1], data: pts(S[id], state.from, state.to) }], { fmt: v => fmtNum(v, 2), axisFmt: v => fmtNum(v, 0), hlines: [{ y: med, label: '10-year median' }] });
  setNote(c, `${row[1]} is at its ${r ? ordF(r.p) : '–'} percentile of 10 years. ${row[2]}`);
  setSource(c, id.startsWith('SP_') ? 'Cboe' : srcOf([id]));
}
function spTiles() {
  const box = $('#spKpis'); box.replaceChildren(); if (!SPD || !SPD.under) return;
  const I = spInputs(), tile = (l, v, d, f) => box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: l }), el('div', { class: 'k-value', text: v }), el('div', { class: 'k-delta', text: d }), el('div', { class: 'k-asof', text: f })));
  tile('Index volatility', I.vix ? fmtNum(I.vix.v, 1) : '–', `VIX · ${ordF(I.vixP)} pct of 10 years`, I.vix ? nice(I.vix.t) : '');
  tile('Single-stock volatility', I.ssVol ? fmtNum(I.ssVol, 0) + '%' : '–', `median US share, 3M · ${ordF(I.ssPct)} pct`, 'Cboe option prices');
  tile('Implied correlation', I.corr ? fmtNum(I.corr.v, 1) : '–', `${ordF(I.corrP)} pct · COR3M · low = worst-of pays more`, I.corr ? nice(I.corr.t) : '');
  tile('Skew', I.skew ? fmtNum(I.skew.v, 0) : '–', `Cboe SKEW · ${ordF(I.skewP)} pct`, I.skew ? nice(I.skew.t) : '');
  tile('USD 2Y yield', I.rate ? fmtNum(I.rate.v, 2) + '%' : '–', `${ordF(I.rateP)} pct · high = more protection budget`, I.rate ? nice(I.rate.t) : '');
}
// ---- page wiring
SUBTABS.sp = [['What suits now', ['sp_matrix', 'sp_read', 'sp_putwrite', 'sp_inputs']]];
TAB_TITLES.sp = 'Structured products';
TILE_SETS.sp = { '*': ['Index volatility', 'Single-stock volatility', 'Implied correlation', 'Skew', 'USD 2Y yield'] };
function buildSP() {
  const g = $('#spGrid');
  makeCard(g, { key: 'sp_matrix', title: 'Which structures suit now', wide: true, range: false, render: renderSpMatrix });
  makeCard(g, { key: 'sp_read', title: 'Today’s read', range: false, render: renderSpRead });
  makeCard(g, { key: 'sp_putwrite', title: 'Selling puts vs owning the index', defaultRange: 'MAX', earliest: Date.UTC(2007, 0, 1), render: renderSpPutwrite });
  makeCard(g, { key: 'sp_inputs', title: 'The inputs behind the terms', wide: true, defaultRange: '10Y', seg: { key: 'spInput', select: true, label: 'Input', options: SP_INPUTS.map(x => [x[0], x[1]]) }, render: renderSpInputs });
  for (const k of ['sp_matrix', 'sp_read']) { const r = cards[k].root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
  buildSPUnder(); buildSPPricer(); buildSPSdn(); buildSPDci(); buildSPProt(); buildSPNotes();
}
function renderSP() {
  if (!SPD) { loadSP().then(() => { if (state.tab === 'sp') renderTab(); }); }
  spTiles(); renderPanel('sp');
}

// ------------------------------------------------------------------ WP39. Underlyings: screener, coupon grid, term structure, baskets
state.spView = 'index'; state.spSel = 'SPX'; state.spGrid = 'prem';
const SP_VIEWS = [['index', 'Indices & ETFs'], ['us', 'US shares'], ['sg', 'Singapore'], ['my', 'Malaysia'], ['hk', 'Hong Kong & Asia']];
const SP_TINY = id => { const x = spU(id); return x && x.kind === 'us' ? id : SP_SHORT(id).replace(/ (Manuf.*|Chinese Banking|Overseas Bank)$/, '').slice(0, 16); };
const SP_SHORT = id => { const x = spU(id); return x ? (x.kind === 'index' ? x.name : (x.name || id).replace(/,? (Inc\.?|Incorporated|Corporation|Corp\.?|Holdings?|Berhad|Bhd\.?|Limited|Ltd\.?|plc|Co\.?|Group)\b.*$/i, '').slice(0, 26)) : id; };
function spPutYield(x, m = 0.9, days = 91) {   // indicative put premium as % of strike, annualised; market bid where a liquid listed put exists
  if (!x || !x.surf) return null;
  if (m === 0.9 && days === 91 && x.put90 && x.put90.liquid && x.src === 'chain') return { y: x.put90.bid * 365 / x.put90.days, mkt: true };
  const r = rateFor(spCcyRate(x.ccy), days / 365).r, v = spVol(x, days, m);
  return { y: SPM.bs('P', 1, m, days / 365, r, (x.dy || 0) / 100, v) / m * 365 / days * 100, mkt: false };
}
function spRows(view) {
  const U = SPD.under, out = [];
  for (const [id, x] of Object.entries(U)) {
    const k = x.kind === 'asia' ? 'hk' : x.kind; if (k !== view) continue;
    const atm = x.surf ? x.surf[1][SPD._meta.mny.indexOf(1)] * 100 : null, v90 = x.surf ? x.surf[1][SPD._meta.mny.indexOf(0.9)] * 100 : null;
    const py = spPutYield(x), bar = x.bar || {}, b12 = bar.touch && bar.touch[12] ? bar.touch[12][SPD._meta.barriers.indexOf(70)] : null;
    const e6 = bar.end && bar.end[6] ? bar.end[6][0] : null, er = SPD.earnings && SPD.earnings[id];
    const erIn = er && (Date.parse(er.d) - Date.now()) / DAY <= 91 ? er : null;
    out.push({ id, x, atm, est: x.src !== 'chain', pct: x.iv_pct ?? x.rv_pct, pctRealised: x.iv_pct == null, ivrv: atm && x.rv3m ? atm - x.rv3m : null, skew: atm && v90 ? v90 - atm : null,
      py, dy: x.dy, up: x.above200, hi: x.from_hi, e6, b12, er: erIn, score: py && b12 != null ? py.y / Math.max(b12, 2) : null });
  }
  return out.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || (a.est - b.est));
}
function renderSpScreen(c) {
  const b = htmlBody(c); if (!SPD || !SPD.under) { b.append(el('div', { class: 'empty', text: 'Loading…' })); return; }
  const chips = el('div', { class: 'presets view-chips' }, ...SP_VIEWS.map(([k, l]) => el('button', { type: 'button', text: l, class: state.spView === k ? 'on' : '', onclick: () => { state.spView = k; capOpen.delete('sp_screen'); c.render(); } })));
  const rows = spRows(state.spView), heads = ['Underlying', '3M vol', 'Pct', 'I − R', 'Skew', '90% put/yr', 'Div', 'Trend', 'Off high', '6M <80%', '12M ≤70%', 'Earn.', 'Score'];
  const tb = el('tbody'), csv = [heads];
  const cell = (t, cls = '', title = '') => el('td', { class: 'num ' + cls, text: t, title });
  for (const r of rows) {
    const tr = el('tr', { class: 'row' + (r.id === state.spSel ? ' sel' : ''), style: 'cursor:pointer', title: `Show ${SP_SHORT(r.id)} in the coupon grid`, onclick: () => { state.spSel = r.id; ['sp_screen', 'sp_grid', 'sp_term'].forEach(k => cards[k].render()); } },
      el('td', { class: 'l nm', text: SP_SHORT(r.id) + (r.x.proxy && r.x.kind === 'index' && !SP_SHORT(r.id).includes(r.x.proxy) ? ` (${r.x.proxy})` : ''), title: r.id + (r.x.proxy ? ` · options on ${r.x.proxy}` : '') }),
      cell(r.atm ? fmtNum(r.atm, 0) + '%' + (r.est ? ' est.' : '') : '–', r.est ? 'muted' : ''), cell(r.pct != null ? ordF(r.pct) + (r.pctRealised ? '*' : '') : '–', '', r.pctRealised ? 'percentile of realised volatility (implied history builds from Nov 2026)' : 'percentile of 3-month implied volatility'),
      cell(r.ivrv != null ? sign(r.ivrv) + fmtNum(Math.abs(r.ivrv), 0) : '–'), cell(r.skew != null ? sign(r.skew) + fmtNum(Math.abs(r.skew), 1) : '–'),
      cell(r.py ? pc1(r.py.y) + (r.py.mkt ? '' : ' m') : '–', r.py && r.py.mkt ? '' : 'muted', r.py ? (r.py.mkt ? 'listed put, bid, about 3 months' : 'model price from the surface') : ''),
      cell(r.dy ? pc1(r.dy) : '–'), cell(r.up == null ? '–' : r.up ? '▲' : '▼', r.up ? 'up' : 'dn'), cell(r.hi != null ? pctF1(r.hi) : '–'),
      cell(r.e6 != null ? fmtNum(r.e6, 0) + '%' : '–'), cell(r.b12 != null ? fmtNum(r.b12, 0) + '%' : '–'),
      cell(r.er ? dShort(Date.parse(r.er.d)) : '', r.er ? 'dn' : '', r.er ? `earnings ${r.er.d} ${r.er.when}${r.er.move ? '; options imply ±' + fmtNum(r.er.move, 1) + '%' : ''}` : ''),
      cell(r.score != null ? fmtNum(r.score, 1) : '–', 'strong'));
    tb.append(tr);
    csv.push([r.id, r.atm, r.pct, r.ivrv, r.skew, r.py && r.py.y, r.dy, r.up, r.hi, r.e6, r.b12, r.er ? r.er.d : '', r.score]);
  }
  b.append(chips, el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table sp-screen' }, el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i ? '' : 'l' })))), tb)));
  capRows(tb, 'sp_screen', 14);
  c.csv = csv;
  setNote(c, (spChainGone() ? `${spChainLine()}Every volatility below is estimated from price history. ` : '') + `Ranked by premium per unit of risk (Score): the 3-month put 10% below spot as a yield a year (90% put/yr), divided by how often the price has touched 70% of a start level within 12 months (12M ≤70%). Pct = volatility percentile of 10 years; I − R = implied minus realised vol, points; Skew = 90%-strike vol minus at-the-money; 6M <80% = share of 6-month periods ending below 80%; Earn. = US earnings date inside 3 months (history since ${state.spView === 'index' ? '2006' : 'listing or 2006'}). est. = no listed options: implied vol estimated as realised × ${fmtNum(SPD._meta.ratio || 1.2, 2)} (the median ratio of names that have options), with the index skew shape. m = model price. * = realised-volatility percentile until a year of implied history has built up. Weekly closes understate daily barrier touches slightly. Click a row for its coupon grid. ` + SP_LBL);
  setSource(c, SPX_SRC_ALL + '; Nasdaq (earnings dates)');
}
function renderSpGrid(c) {
  const b = htmlBody(c), x = spU(state.spSel); if (!x) { b.append(el('div', { class: 'empty', text: 'Pick a row in the screener.' })); return; }
  c.titleEl.textContent = `Coupon grid: ${SP_SHORT(state.spSel)}`;
  const lv = [100, 90, 80, 75, 70, 60], tn = [3, 6, 12], M = SPD._meta, prem = state.spGrid === 'prem';
  const tb = el('tbody');
  for (const l of lv) {
    const tds = tn.map(t => {
      if (prem) { const p = spPutYield(x, l / 100, Math.round(t * 30.4)); return p ? pc1(p.y) : '–'; }
      const bar = x.bar || {}; if (l === 100) { const e = bar.end && bar.end[t]; return e ? fmtNum(e[2], 0) + '% end below' : '–'; }
      const i = M.barriers.indexOf(l), tt = bar.touch && bar.touch[t]; return tt && i >= 0 ? fmtNum(tt[i], 0) + '%' : '–';
    });
    tb.append(el('tr', { class: 'row' }, el('td', { class: 'l', text: `${l}% of spot` }), ...tds.map(t => el('td', { class: 'num', text: t }))));
  }
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table' }, el('thead', {}, el('tr', {}, el('th', { class: 'l', text: 'Strike / barrier' }), ...tn.map(t => el('th', { text: t + ' months' })))), tb)));
  const rr = rateFor(spCcyRate(x.ccy), 0.5);
  setNote(c, prem ? `Put premium at each strike as a yield a year: roughly what an ELN struck there pays above cash before the issuer's margin. ${x.src === 'chain' ? 'From listed option prices' : 'Estimated from realised volatility (no listed options)'}; rates: ${rr.src}; dividend yield ${pc1(x.dy || 0)}. Switch to Breach history to see how often the price got there.`
    : `How often, since ${(x.bar || {}).from || '–'}, the weekly close fell below each level at some point within the tenor (top row: share of periods ending below the start). Read it against the premium: a high yield with a high breach rate is not cheap.`);
  setSource(c, prem ? 'Cboe option prices; Yahoo Finance; model' : 'Yahoo Finance weekly closes; calculated');
}
function renderSpTerm(c) {
  const b = htmlBody(c), x = spU(state.spSel), ix = spU(x && x.kind === 'index' ? 'SPX' : (x && ['my', 'sg', 'hk', 'asia'].includes(x.kind) ? ({ my: 'KLCI', sg: 'STI', hk: 'HSI', asia: 'HSI' })[x.kind] : 'SPX'));
  if (!x || !x.surf) { b.append(el('div', { class: 'empty', text: 'No volatility data.' })); return; }
  const M = SPD._meta, i1 = M.mny.indexOf(1), i9 = M.mny.indexOf(0.9), i8 = M.mny.indexOf(0.8), lab = ['1 month', '3 months', '6 months', '1 year'];
  const tb = el('tbody');
  M.tenors.forEach((t, ti) => tb.append(el('tr', { class: 'row' }, el('td', { class: 'l', text: lab[ti] }), el('td', { class: 'num', text: pc1(x.surf[ti][i1] * 100) }),
    el('td', { class: 'num', text: pc1(x.surf[ti][i9] * 100) }), el('td', { class: 'num', text: pc1(x.surf[ti][i8] * 100) }),
    el('td', { class: 'num', text: '+' + fmtNum((x.surf[ti][i8] - x.surf[ti][i1]) * 100, 1) }), el('td', { class: 'num muted', text: ix && ix.surf ? pc1(ix.surf[ti][i1] * 100) : '–' }))));
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table' }, el('thead', {}, el('tr', {}, ...['Tenor', 'ATM', '90%', '80%', 'Skew', ix ? 'Index ATM' : ''].map((h, i) => el('th', { text: h, class: i ? '' : 'l' })))), tb)));
  setNote(c, `${x.src === 'chain' ? '' : spChainLine()}Implied volatility by tenor and strike for ${SP_SHORT(state.spSel)}${x.src === 'chain' ? '' : spChainGone() ? ', estimated from price history' : ' (estimated: no listed options)'}. Steeper skew = protection below the market costs more, so barrier notes pay more for deep barriers. Realised volatility over 3 months: ${pc1(x.rv3m)}; over a year: ${pc1(x.rv1y)}.`);
  setSource(c, x.src === 'chain' ? `Cboe delayed option prices (${x.asof || ''})` : 'Estimated from Yahoo Finance prices');
}
function renderSpBaskets(c) {
  const b = htmlBody(c); if (!SPD || !SPD.baskets) { b.append(el('div', { class: 'empty', text: 'Loading…' })); return; }
  const heads = ['Basket', 'Members', 'Corr.', 'Worst ≤60%', 'Worst ≤70%', 'Best single ≤70%', '× more', 'Weakest'];
  const tb = el('tbody'), csv = [heads];
  for (const k of SPD.baskets) {
    const ratio = k.best70 ? k.t70 / k.best70 : null;
    tb.append(el('tr', { class: 'row' }, el('td', { class: 'l', text: k.name }), el('td', { class: 'l small', style: 'text-align:left', text: k.mem.map(SP_TINY).join(', '), title: k.mem.map(SP_SHORT).join(', ') }),
      el('td', { class: 'num', text: fmtNum(k.corr, 2) }), el('td', { class: 'num', text: fmtNum(k.t60, 0) + '%' }), el('td', { class: 'num', text: fmtNum(k.t70, 0) + '%' }),
      el('td', { class: 'num muted', text: fmtNum(k.best70, 0) + '%' }), el('td', { class: 'num strong', text: ratio ? fmtNum(ratio, 1) + '×' : '–' }), el('td', { class: 'l small', style: 'text-align:left', text: SP_TINY(k.weak) })));
    csv.push([k.name, k.mem.join(' '), k.corr, k.t60, k.t70, k.best70, ratio, k.weak]);
  }
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table' }, el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i < 2 ? 'l' : '' })))), tb)));
  c.csv = csv;
  setNote(c, 'Lower correlation raises a worst-of coupon because it raises the odds that one member falls: these are the odds. Corr. = average pairwise correlation of weekly returns over a year. Share of past 12-month periods (weekly closes, common history) in which the weakest member touched 60% or 70% of its start, against the safest single member alone. Weakest now = furthest from its 52-week high.');
  setSource(c, 'Yahoo Finance weekly closes; calculated');
}
// region pages: one line in the "Signals for this market" strip
const SP_PAGE_IDX = { us: 'SPX', europe: 'SX5E', japan: 'NKY', australia: 'AS51', my: 'KLCI', sg: 'STI', cn: 'HSI', kr: 'KOSPI', tw: 'TWSE', in: 'NIFTY' };
function spStripLines() {
  if (!SPD || !SPD.under) return;
  for (const [t, id] of Object.entries(SP_PAGE_IDX)) {
    const ul = document.querySelector(`#sig_${t} ul`), x = spU(id); if (!ul || !x || ul.querySelector('.sp-line')) continue;
    const py = spPutYield(x), pct = x.iv_pct ?? x.rv_pct;
    ul.append(el('li', { class: 'sp-line' }, el('span', { class: 'qdot', style: `background:${tok('--muted')}` }),
      el('a', { href: '#', text: `Structures on ${x.name}`, onclick: e => { e.preventDefault(); state.spSel = id; state.spView = 'index'; goSub('sp', 'Underlyings'); } }),
      el('span', { class: 'muted', text: ` · 3-month vol ${x.surf ? fmtNum(x.surf[1][SPD._meta.mny.indexOf(1)] * 100, 0) + '%' : '–'}${x.src === 'chain' ? '' : ' (est.)'}, ${ordF(pct)} pct; a 90% put pays about ${py ? pc1(py.y) : '–'} a year` })));
  }
}
SUBTABS.sp.push(['Underlyings', ['sp_screen', 'sp_grid', 'sp_term', 'sp_baskets']]);
TILE_SETS.sp.Underlyings = ['Single-stock volatility', 'Index volatility', 'Implied correlation', 'Skew', 'USD 2Y yield'];
function buildSPUnder() {
  const g = $('#spGrid');
  makeCard(g, { key: 'sp_screen', title: 'Underlyings: premium per unit of risk', wide: true, range: false, render: renderSpScreen });
  makeCard(g, { key: 'sp_grid', title: 'Coupon grid', range: false, seg: { key: 'spGrid', options: [['prem', 'Premium'], ['breach', 'Breach history']] }, render: renderSpGrid });
  makeCard(g, { key: 'sp_term', title: 'Volatility by tenor and strike', range: false, render: renderSpTerm });
  makeCard(g, { key: 'sp_baskets', title: 'Worst-of baskets: the odds', wide: true, range: false, render: renderSpBaskets });
  for (const k of ['sp_screen', 'sp_grid', 'sp_term', 'sp_baskets']) { const r = cards[k].root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
}

// ------------------------------------------------------------------ WP40. Pricer: indicative terms, payoff, back-test
const SP_KINDS = [['eln', 'ELN (reverse convertible)'], ['fcn', 'FCN with knock-in'], ['auto1', 'Autocallable, single'], ['auto3', 'Autocallable, worst-of'],
  ['pp', 'Capital-protected note'], ['shark', 'Sharkfin (capped)'], ['acc', 'Accumulator']];
const SP_DEF = { kind: 'fcn', ids: ['SPX', '', ''], months: 12, strike: 100, ki: 70, kiType: 'maturity', ac: 100, freq: 1, cb: 70, memory: true, prot: 100, cap: 120, ko: 105, margin: 1.5, comm: 0, ccy: 'auto', step: 0, lossK: 100 };
state.spf = { ...SP_DEF };
const SP_PRESETS = { fcn: () => ({ kind: 'fcn', ids: [state.spSel || 'SPX', '', ''], months: 6, strike: 100, ki: 70, kiType: 'maturity' }),
  auto1: () => ({ kind: 'auto1', ids: ['SPX', '', ''], months: 24, ac: 100, cb: 70, ki: 60, kiType: 'maturity', freq: 3, memory: true }),
  auto3: () => ({ kind: 'auto3', ids: ['NVDA', 'AMD', 'AVGO'], months: 12, ac: 100, cb: 65, ki: 60, kiType: 'maturity', freq: 1, memory: true }),
  stepdn: () => ({ kind: 'auto3', ids: ['NVDA', 'AMD', 'AVGO'], months: 12, ac: 95, step: 4, cb: 0, ki: 50.74, lossK: 50.74, kiType: 'maturity', freq: 1, memory: false }),
  pp: () => ({ kind: 'pp', ids: ['SPX', '', ''], months: 36, prot: 100 }), shark: () => ({ kind: 'shark', ids: ['SPX', '', ''], months: 12, prot: 100, cap: 115 }),
  acc: () => ({ kind: 'acc', ids: [state.spSel && spU(state.spSel) && spU(state.spSel).kind !== 'index' ? state.spSel : 'AAPL', '', ''], months: 12, ko: 105 }) };
// the call level on each date: one number while nothing steps down (the Pricer's own figures, unchanged), else one level per date
const spAc = (f, nObs) => +f.step > 0 ? SPM.koSchedule({ first: f.ac / 100, step: f.step / 100, nObs, from: 1 }) : f.ac / 100;
const spLossK = f => (+f.lossK > 0 ? +f.lossK : 100) / 100;   // an autocallable's strike for the loss: 100% of the start unless set lower
let spWorker = null, spJob = 0;
const spRes = { key: null, val: null, pending: false };
function spIds(f = state.spf) { return (f.kind === 'auto3' ? f.ids : f.ids.slice(0, 1)).filter(id => id && spU(id)); }
function spNoteCcy(f, ids) { if (f.ccy !== 'auto') return f.ccy; const c = [...new Set(ids.map(id => spCcyRate(spU(id).ccy)))]; return c.length === 1 ? c[0] : 'USD'; }
function spCorr(ids) {   // 1-year correlation of weekly returns, from the weekly history (falls back to 0.5)
  const C = ids.map(() => ids.map(() => 0.5)); ids.forEach((_, i) => { C[i][i] = 1; });
  if (!SPH || ids.length < 2) return C;
  const R = ids.map(id => { const h = SPH[id]; if (!h) return null; const m = new Map(); for (let i = 1; i < h.t.length; i++) if (h.t[i] >= state.latest - 380 * DAY) m.set(h.t[i], Math.log(h.v[i] / h.v[i - 1])); return m; });
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    if (!R[i] || !R[j]) continue; const a = [], b = []; for (const [t, v] of R[i]) if (R[j].has(t)) { a.push(v); b.push(R[j].get(t)); }
    if (a.length < 30) continue; const ma = a.reduce((x, y) => x + y) / a.length, mb = b.reduce((x, y) => x + y) / b.length;
    let sab = 0, saa = 0, sbb = 0; a.forEach((v, k) => { sab += (v - ma) * (b[k] - mb); saa += (v - ma) ** 2; sbb += (b[k] - mb) ** 2; });
    C[i][j] = C[j][i] = Math.max(-0.2, Math.min(0.98, sab / Math.sqrt(saa * sbb)));
  }
  return C;
}
// upfront commission (owner's request, 20 Nov 2026): the client pays 100, the commission is taken first and only the rest
// (e.g. 98) buys the note. The note's own terms (coupon, participation) are unchanged; what the client gets per 100 paid is not.
function spPrice(f = state.spf) { return spWithComm(spPriceNote(f), f); }
function spWithComm(R, f) {
  if (!R || R.err || R.pending || f.kind === 'acc') return R;
  const c = Math.max(0, Math.min(0.5, (+f.comm || 0) / 100)), k = 1 - c;
  if (!c) return { ...R, comm: 0 };
  if (R.what === 'coupon') {
    const L = R.mc ? R.mc.life : R.T, base = f.kind === 'fcn' || f.kind === 'eln' ? f.strike / 100 : spLossK(f);
    return { ...R, comm: c, clientYield: (k * (1 + R.net * L) - 1) / L, beClient: base * (1 / k - R.net * R.T), life: L };
  }
  if (R.what === 'participation') {
    const P = f.prot / 100, need = 1 / k - P, rise = need <= 0 ? 0 : need / R.net;   // index rise needed for the client to get 100 back
    const ok = f.kind !== 'shark' || rise <= f.cap / 100 - 1;
    return { ...R, comm: c, protClient: P * k, beClientIdx: ok ? 1 + rise : null };
  }
  return { ...R, comm: c };
}
// closed-form and Monte Carlo pricing per 1 of note notional; returns what the Terms card shows
function spPriceNote(f = state.spf) {
  const ids = spIds(f); if (!ids.length) return { err: 'Pick an underlying.' };
  if (f.kind === 'auto3' && ids.length < 2) return { err: 'Pick two or three underlyings for a worst-of note.' };
  const T = f.months / 12, days = Math.round(T * 365), ccy = spNoteCcy(f, ids), rr = rateFor(ccy, T), r = rr.r, m = f.margin / 100, DF = Math.exp(-r * T);
  const X = ids.map(id => spU(id)), q = X.map(x => (x.dy || 0) / 100), K = f.strike / 100, B = f.ki / 100;
  const base = { ids, ccy, rsrc: rr.src, r, T, est: X.some(x => x.src !== 'chain') };
  if (f.kind === 'eln') {
    const v = spVol(X[0], days, K), P = SPM.bs('P', 1, K, T, r, q[0], v);
    const gross = ((1 + P / K) / DF - 1) / T, net = ((1 - m * T + P / K) / DF - 1) / T;
    return { ...base, gross, net, vol: v, be: K * (1 - net * T), what: 'coupon', note: `Sells a ${f.months}-month put at ${f.strike}% (implied vol ${pc1(v * 100)}); the coupon is the cash rate plus the put premium.` };
  }
  const nObs = Math.max(1, Math.round(f.months / (f.freq || 1)));
  if (f.kind === 'fcn' && ids.length === 1) {
    // at-maturity knock-in = put at the barrier + (strike − barrier) digitals; the digital is the slope of put prices across strikes, so skew counts
    const vB = spVol(X[0], days, B), e = 0.01, pK = k2 => SPM.bs('P', 1, k2, T, r, q[0], spVol(X[0], days, k2));
    const dig = Math.max(0, (pK(B + e) - pK(B - e)) / (2 * e));
    const dip = f.kiType === 'daily' ? SPM.downInPut(1, K, B, T, r, q[0], vB, 1 / 252) : pK(B) + (K - B) * dig;
    let A = 0; for (let i = 1; i <= f.months; i++) A += Math.exp(-r * i / 12) / 12;
    const gross = (1 - DF + dip / K) / A, net = (1 - m * T - DF + dip / K) / A;
    return { ...base, gross, net, vol: vB, be: K * (1 - net * T), what: 'coupon', note: `Coupon paid monthly; the knock-in put is struck at ${f.strike}% with the barrier at ${f.ki}% (${f.kiType === 'daily' ? 'watched every day' : 'checked at maturity only'}); implied vol at the barrier ${pc1(vB * 100)}.` };
  }
  if (f.kind === 'pp' || f.kind === 'shark') {
    const P = f.prot / 100, v = spVol(X[0], days, 1), C1 = SPM.bs('C', 1, 1, T, r, q[0], v), budget = 1 - m * T - P * DF, budget0 = 1 - P * DF;
    if (f.kind === 'pp') return { ...base, gross: budget0 / C1, net: budget / C1, budget, what: 'participation', vol: v, note: `Bond for ${f.prot}% protection costs ${pc1(P * DF * 100)} of notional; the rest buys an at-the-money ${f.months}-month call (${pc1(C1 * 100)} each, vol ${pc1(v * 100)}).` };
    const cap = f.cap / 100, vc = spVol(X[0], days, cap), spread = C1 - SPM.bs('C', 1, cap, T, r, q[0], vc);
    return { ...base, gross: budget0 / spread, net: budget / spread, budget, what: 'participation', vol: v, note: `Upside from 100% to the cap at ${f.cap}% (a call spread costing ${pc1(spread * 100)}); ${f.prot}% of capital back at maturity.` };
  }
  // Monte Carlo: autocallables, worst-of FCN, accumulator
  const vols = X.map(x => spVol(x, days, f.kind === 'acc' ? 1 : Math.min(1, 1 - (1 - B) / 4)));   // between at-the-money and the barrier: the path spends most of its time near spot
  const p = f.kind === 'acc' ? { vol: vols[0], q: q[0], r, T, ko: f.ko / 100, gear: 2, paths: 6000, seed: 11, margin: m * T * 0.5 }
    : { vols, q, r, corr: spCorr(ids), T, nObs: f.kind === 'fcn' ? f.months : nObs, ac: f.kind === 'fcn' ? Infinity : spAc(f, nObs), cb: f.kind === 'fcn' ? 0 : f.cb / 100,
      memory: !!f.memory, ki: B, kiType: f.kiType, k: f.kind === 'fcn' ? K : spLossK(f), paths: 20000, seed: 7, stepsPerYear: 52 };
  const key = JSON.stringify([f.kind, p]);
  if (spRes.key !== key) {
    spRes.key = key; spRes.val = null; spRes.pending = true; const job = ++spJob;
    const done = res => { if (job !== spJob) return; spRes.val = res; spRes.pending = false; ['sp_terms', 'sp_payoff', 'sp_backtest'].forEach(k => cards[k] && cards[k].render()); };
    try { if (!spWorker) spWorker = new Worker('sp-worker.js'); spWorker.onmessage = e => { if (e.data.id === job) done(e.data.res || {}); }; spWorker.postMessage({ id: job, kind: f.kind === 'acc' ? 'acc' : 'mc', p }); }
    catch (e) { setTimeout(() => done(f.kind === 'acc' ? SPM.accumulator(p) : SPM.mcNote({ ...p, paths: 8000 })), 0); }
  }
  if (!spRes.val) return { ...base, pending: true };
  const R = spRes.val;
  if (f.kind === 'acc') return { ...base, what: 'strike', strike: R.strike, koProb: R.koProb, units: R.units, weeks: R.weeks, vol: vols[0], note: `Buys one unit a week at the strike (two below it) until the price reaches ${f.ko}% of today's level. Strike solved so the contract costs nothing up front, after margin.` };
  const gross = (1 - R.A) / R.Bc, net = (1 - m * R.life - R.A) / R.Bc;
  return { ...base, gross, net, mc: R, vol: vols[0], vols, corr: p.corr, what: 'coupon', be: (f.kind === 'fcn' ? K : spLossK(f)) * (1 - net * T), note: `Simulated on ${p.paths.toLocaleString()} paths with weekly steps (barrier adjusted for daily watching); vols at the barrier zone ${vols.map(v => pc1(v * 100)).join(', ')}${ids.length > 1 ? `; correlations from a year of weekly returns` : ''}.` };
}
function spField(lab, input) { return el('label', { class: 'sp-f' }, el('span', { text: lab }), input); }
function spSelect(key, opts, onch) { const s = el('select', { class: 'mini-select' }); for (const [v, l] of opts) s.append(el('option', { value: v, text: l })); s.value = String(state.spf[key]); s.addEventListener('change', () => { state.spf[key] = isNaN(+s.value) || s.value === '' ? s.value : +s.value; onch && onch(); spRecalc(); }); return s; }
function spNum(key, step = 5, min = 0, max = 200) { const i = el('input', { type: 'number', value: state.spf[key], step, min, max, class: 'sp-num' }); i.addEventListener('change', () => { state.spf[key] = +i.value; spRecalc(); }); return i; }
function spUnderOpts() {
  const groups = [['index', 'Indices'], ['us', 'US shares'], ['sg', 'Singapore'], ['my', 'Malaysia'], ['hk', 'Hong Kong'], ['asia', 'Other Asia']];
  return Object.entries(SPD.under).sort((a, b) => groups.findIndex(g => g[0] === a[1].kind) - groups.findIndex(g => g[0] === b[1].kind) || SP_SHORT(a[0]).localeCompare(SP_SHORT(b[0]))).map(([id, x]) => [id, `${SP_SHORT(id)}${x.kind === 'index' ? '' : ' · ' + id}`]);
}
function spRecalc() { ['sp_form', 'sp_terms', 'sp_payoff', 'sp_backtest'].forEach(k => cards[k] && cards[k].render()); }
function renderSpForm(c) {
  const b = htmlBody(c); if (!SPD || !SPD.under) { b.append(el('div', { class: 'empty', text: 'Loading…' })); return; }
  if (state.spPreset) { Object.assign(state.spf, SP_DEF, SP_PRESETS[state.spPreset]()); state.spPreset = null; }
  const f = state.spf, U = spUnderOpts(), k = f.kind, isAuto = k === 'auto1' || k === 'auto3';
  const sels = (k === 'auto3' ? [0, 1, 2] : [0]).map(i => { const s = el('select', { class: 'mini-select' }); for (const [v, l] of [['', '–'], ...U]) s.append(el('option', { value: v, text: l })); s.value = f.ids[i] || ''; s.addEventListener('change', () => { f.ids[i] = s.value; spRecalc(); }); return s; });
  const grid = el('div', { class: 'sp-form' },
    spField('Structure', spSelect('kind', SP_KINDS, () => { if (state.spf.kind !== 'auto3') state.spf.ids = [state.spf.ids[0], '', '']; })),
    spField(k === 'auto3' ? 'Underlyings (worst of)' : 'Underlying', el('div', { class: 'sp-und' }, ...sels)),
    spField('Tenor', spSelect('months', [[3, '3 months'], [6, '6 months'], [9, '9 months'], [12, '1 year'], [18, '18 months'], [24, '2 years'], [36, '3 years'], [60, '5 years']])),
    ...(k === 'eln' || k === 'fcn' ? [spField('Strike, % of spot', spNum('strike'))] : []),
    ...(k === 'fcn' || isAuto ? [spField('Knock-in, % of spot', spNum('ki')), spField('Knock-in watched', spSelect('kiType', [['maturity', 'at maturity only'], ['daily', 'every day']]))] : []),
    ...(isAuto ? [spField('Autocall level, %', spNum('ac')), spField('Steps down each date by, points', spNum('step', 1, 0, 50)), spField('Strike for the loss, %', spNum('lossK')), spField('Observation', spSelect('freq', [[1, 'monthly'], [3, 'quarterly']])), spField('Coupon barrier, %', spNum('cb')),
      spField('Memory coupon', (() => { const i = el('input', { type: 'checkbox' }); i.checked = !!f.memory; i.addEventListener('change', () => { f.memory = i.checked; spRecalc(); }); return i; })())] : []),
    ...(k === 'pp' || k === 'shark' ? [spField('Capital protected, %', spNum('prot'))] : []), ...(k === 'shark' ? [spField('Cap, % of spot', spNum('cap'))] : []),
    ...(k === 'acc' ? [spField('Knock-out, % of spot', spNum('ko', 1))] : []),
    spField('Issuer margin, % a year', spNum('margin', 0.25, 0, 5)),
    ...(k === 'acc' ? [] : [spField('Upfront commission, %', spNum('comm', 0.25, 0, 10))]),
    spField('Note currency', spSelect('ccy', [['auto', 'as the underlying'], ['USD', 'USD'], ['SGD', 'SGD'], ['MYR', 'MYR'], ['EUR', 'EUR'], ['AUD', 'AUD']])));
  b.append(grid, el('div', { class: 'sp-presets' }, el('span', { class: 'muted small', text: 'Start from: ' }),
    ...[['fcn', 'FCN on the screener pick'], ['auto1', 'Index autocall'], ['auto3', 'Chips worst-of'], ['stepdn', 'Chips step-down'], ['pp', '3-year protected'], ['shark', 'Sharkfin'], ['acc', 'Accumulator']].map(([p, l]) => el('button', { type: 'button', class: 'ghost', text: l, onclick: () => { state.spPreset = p; spRecalc(); } }))));
  if (k === 'acc') b.append(el('p', { class: 'small', style: `color:${tok('--critical')}`, text: 'High risk: an accumulator commits the client to keep buying, twice as much when the price falls below the strike, until it knocks out or matures.' }));
  setNote(c, 'Change any term and the results update. Presets come from the matrix and screener links. ' + SP_LBL);
}
function renderSpTerms(c) {
  const b = htmlBody(c); if (!SPD || !SPD.under) { b.append(el('div', { class: 'empty', text: 'Loading…' })); return; }
  const f = state.spf, R = spPrice(f);
  if (R.err) { b.append(el('div', { class: 'empty', text: R.err })); return; }
  if (R.pending) { b.append(el('div', { class: 'empty', text: 'Simulating…' })); return; }
  const big = (lab, v, sub) => el('div', { class: 'sp-big' }, el('div', { class: 'muted small', text: lab }), el('div', { class: 'sp-big-v', text: v }), sub ? el('div', { class: 'muted small', text: sub }) : '');
  const row = el('div', { class: 'sp-bigs' });
  const cm = R.comm ? fmtNum(R.comm * 100, 2).replace(/\.?0+$/, '') : '', inNote = R.comm ? fmtNum((1 - R.comm) * 100, 2).replace(/\.?0+$/, '') : '';
  if (R.what === 'coupon' && !R.comm) row.append(big('Coupon, a year (after margin)', pc2(R.net * 100), `before margin ${pc2(R.gross * 100)}`), big('Break-even', R.be ? fmtNum(R.be * 100, 1) + '% of spot' : '–', 'worst final level where the client gets the money back'));
  if (R.what === 'coupon' && R.comm) row.append(big('Coupon, a year (after margin)', pc2(R.net * 100), `on the note: ${inNote} of every 100 paid`),
    big('Client’s yield after commission', pc2(R.clientYield * 100), `${cm}% upfront${R.mc ? `, over the expected life (${fmtNum(R.life * 12, 1)} months)` : ''}`),
    big('Break-even', fmtNum(R.beClient * 100, 1) + '% of spot', `for the client to get 100 back (${fmtNum(R.be * 100, 1)}% before commission)`));
  if (R.what === 'participation' && !R.comm) row.append(big('Participation (after margin)', fmtNum(R.net * 100, 0) + '%', `before margin ${fmtNum(R.gross * 100, 0)}%`), big('Option budget', pc2(R.budget * 100), 'of notional, after margin'));
  if (R.what === 'participation' && R.comm) row.append(big('Participation (after margin)', fmtNum(R.net * 100, 0) + '%', `of the rise, on ${inNote} of every 100 paid`),
    big('Capital back at maturity', fmtNum(R.protClient * 100, 1) + '%', `of the client’s money (${f.prot}% of the note, after the ${cm}% commission)`),
    big('Break-even', R.beClientIdx ? `index +${fmtNum((R.beClientIdx - 1) * 100, 1)}%` : 'not reached', R.beClientIdx ? 'rise needed for the client to get 100 back' : `the cap at ${f.cap}% is too low to earn back the commission`));
  if (R.what === 'strike') row.append(big('Zero-cost strike', fmtNum(R.strike * 100, 1) + '% of spot', 'after margin'), big('Chance of knock-out', fmtNum(R.koProb * 100, 0) + '%', `expected units bought: ${fmtNum(R.units, 0)} of up to ${R.weeks * 2}`));
  b.append(row);
  if (R.mc) { const M = R.mc, firstCall = M.called.reduce((s, p) => s + p, 0);
    b.append(el('table', { class: 'perf asset-table kv' }, el('tbody', {},
      ...[['Called early', firstCall ? fmtNum(firstCall * 100, 0) + '% (most likely at the first date: ' + fmtNum(M.called[0] * 100, 0) + '%)' : 'never (no autocall)'], ['Knocked in', fmtNum(M.ki * 100, 0) + '%'],
        ['Ends with a loss', fmtNum(M.loss * 100, 0) + '%' + (M.loss ? `, average loss ${fmtNum(M.avgLoss * 100, 0)}%` : '')], ['Expected life', fmtNum(M.life * 12, 1) + ' months']]
        .map(([a, v]) => el('tr', { class: 'row' }, el('td', { text: a }), el('td', { class: 'num', text: v })))))); }
  if (f.kind === 'eln' || (f.kind === 'fcn' && R.ids.length === 1)) {   // sensitivity: strike × knock-in (or strike × tenor for ELN)
    const tb = el('tbody'), keep = { ...f };
    const cols = f.kind === 'eln' ? [3, 6, 12] : [50, 60, 70, 80];
    for (const s of [100, 95, 90, 85]) tb.append(el('tr', { class: 'row' }, el('td', { class: 'l', text: s + '%' }),
      ...cols.map(cv => { const g = spPrice({ ...keep, strike: s, ...(f.kind === 'eln' ? { months: cv } : { ki: Math.min(cv, s) }) }); return el('td', { class: 'num', text: g.net != null ? pc1(g.net * 100) : '–' }); })));
    b.append(el('p', { class: 'muted small', text: f.kind === 'eln' ? 'Coupon after margin by strike (rows) and tenor (columns)' : 'Coupon after margin by strike (rows) and knock-in (columns)' }),
      el('table', { class: 'perf asset-table' }, el('thead', {}, el('tr', {}, el('th', { class: 'l', text: 'Strike' }), ...cols.map(cv => el('th', { text: f.kind === 'eln' ? cv + 'M' : 'KI ' + cv + '%' })))), tb));
  }
  setNote(c, `${R.est ? spChainLine() : ''}${R.note} Rates: ${R.rsrc}, ${pc2(R.r * 100)} for the tenor; note currency ${R.ccy}.${R.comm ? ` Upfront commission ${cm}%: the client pays 100 and ${inNote} buys the note; coupons and protection apply to the ${inNote}, so the client's yield and break-even are worse than the note's.` : ''}${R.est ? ` Uses an estimated volatility${spChainGone() ? '' : ' (no listed options)'}: treat as a rough guide.` : ''} ${SP_LBL}`);
  setSource(c, 'Model: Black-Scholes with the implied vol at the strike or barrier; Monte Carlo for autocallables and worst-of notes; ' + SPX_SRC_ALL);
}
// payoff at maturity against the worst underlying's final level
function renderSpPayoff(c) {
  const f = state.spf, R = SPD && SPD.under ? spPrice(f) : null; if (!R || R.err || R.pending) return setEmpty(c, R && R.err ? R.err : 'Waiting for the terms.');
  const xs = []; for (let w = 0.3; w <= 1.6001; w += 0.01) xs.push(+w.toFixed(2));
  const K = f.strike / 100, B = f.ki / 100, P = f.prot / 100, cap = f.cap / 100;
  let pay;
  if (f.kind === 'eln') pay = w => (w >= K ? 1 : w / K) + R.net * R.T;
  else if (f.kind === 'fcn') pay = w => (w < B ? w / K : 1) + R.net * R.T;
  else if (f.kind === 'auto1' || f.kind === 'auto3') pay = w => (w < B ? Math.min(1, w / spLossK(f)) : 1) + (w >= f.cb / 100 ? R.net * R.T / Math.max(1, Math.round(f.months / f.freq)) : 0);
  else if (f.kind === 'pp') pay = w => P + R.net * Math.max(w - 1, 0);
  else if (f.kind === 'shark') pay = w => P + R.net * Math.min(Math.max(w - 1, 0), cap - 1);
  else return setEmpty(c, 'An accumulator has no single payoff at maturity: it depends on the whole path (see the back-test).');
  const o = baseOpt(), k = 1 - (R.comm || 0), cmTxt = R.comm ? fmtNum(R.comm * 100, 2).replace(/\.?0+$/, '') + '%' : '';
  o.series = [line(R.comm ? 'Client gets back, per 100 paid' : 'Note pays back (per 100 invested)', xs.map(w => [w * 100, k * pay(w) * 100]), col(0)),
    ...(R.comm ? [line(`Before the ${cmTxt} commission`, xs.map(w => [w * 100, pay(w) * 100]), tok('--muted'), { lineStyle: { width: 1.2, type: 'dotted', color: tok('--muted') } })] : []), line(R.ids.length > 1 ? 'Holding the worst share' : 'Holding the underlying', xs.map(w => [w * 100, w * 100]), tok('--muted'), { lineStyle: { width: 1.5, type: 'dashed', color: tok('--muted') } })];
  o.xAxis = { type: 'value', min: 30, max: 160, name: 'worst underlying at maturity, % of start', nameLocation: 'middle', nameGap: 26, nameTextStyle: { color: tok('--muted'), fontSize: 11 }, axisLabel: { color: tok('--muted'), fontSize: 11, formatter: v => v + '%' }, splitLine: { show: false } };
  o.yAxis = valAxis(v => fmtNum(v, 0)); o.grid.bottom = 30; o.grid.top = 12 + 22 * legendRows(c, o.series.map(x => x.name));
  o.tooltip = { ...o.tooltip, valueFormatter: v => fmtNum(v, 1) };
  if (f.kind !== 'pp' && f.kind !== 'shark') o.series[0].markLine = { silent: true, symbol: 'none', lineStyle: { color: tok('--critical'), type: 'dotted' }, label: { formatter: 'knock-in / strike', color: tok('--muted'), fontSize: 10 }, data: [{ xAxis: (f.kind === 'eln' ? K : B) * 100 }] };
  inst(c).setOption(o, true);
  c.csv = [['Worst final level %', 'Note pays % of notional', 'Client gets back per 100 paid'], ...xs.map(w => [w * 100, (pay(w) * 100).toFixed(2), (k * pay(w) * 100).toFixed(2)])];
  setNote(c, (f.kind === 'auto1' || f.kind === 'auto3' ? 'At final maturity only (if not called before); coupons paid along the way are not included. Above the knock-in the client gets 100 back; below it, the worst share’s level' + (spLossK(f) < 1 ? ` ÷ the strike of ${fmtNum(spLossK(f) * 100, 2).replace(/\.?0+$/, '')}%.` : '.') : 'Total paid back at maturity, including coupons, per 100 invested, against the worst underlying’s level then.')
    + (R.comm ? ` With the ${cmTxt} upfront commission only ${fmtNum(k * 100, 2).replace(/\.?0+$/, '')} of each 100 buys the note, so the blue line sits below the dotted one by that share.` : ''));
  setSource(c, 'Calculated from the terms above');
}
// back-test: the same note issued every week since the history starts
function spBacktest(f, R) {
  const ids = R.ids, H = ids.map(id => SPH && SPH[id]); if (H.some(h => !h)) return null;
  const common = H[0].t.filter(t => H.every(h => h.t.includes(t))), idx = H.map(h => new Map(h.t.map((t, i) => [t, h.v[i]])));
  const V = common.map(t => idx.map(m => m.get(t))), W = Math.round(f.months / 12 * 52); if (V.length < W + 26) return null;
  const nObs = f.kind === 'fcn' || f.kind === 'eln' || f.kind === 'acc' ? 1 : Math.max(1, Math.round(f.months / f.freq)), obs = [...Array(nObs)].map((_, o) => Math.round((o + 1) * W / nObs));
  const K = f.strike / 100, B = f.ki / 100, AC = SPM.acLevels(spAc(f, nObs), nObs), LK = spLossK(f), CB = f.cb / 100, P = f.prot / 100, cap = f.cap / 100, c = R.net || 0, out = [];
  for (let i = 0; i + W < V.length; i += 1) {
    const s0 = V[i], wl = j => Math.min(...V[j].map((v, k) => v / s0[k])), hold = V[i + W].reduce((a, v, k) => a + v / s0[k], 0) / s0.length;
    let pay = 0, life = W, called = false, hit = false, loss = false;
    if (f.kind === 'pp' || f.kind === 'shark') { const w = wl(i + W); pay = P + c * (f.kind === 'pp' ? Math.max(w - 1, 0) : Math.min(Math.max(w - 1, 0), cap - 1)); loss = pay < 1; }
    else if (f.kind === 'acc') {
      const ko = f.ko / 100, k = R.strike; let units = 0, cost = 0, j;
      for (j = i + 1; j <= i + W; j++) { const w = V[j][0] / s0[0]; if (w >= ko) break; const n = w >= k ? 1 : 2; units += n; cost += n * k; }
      life = j - i; const end = V[Math.min(j, i + W)][0] / s0[0]; pay = 1 + (units * end - cost) / (W * 2 * k); loss = pay < 1;
    } else {
      let cpn = 0, memo = 0;
      for (let j = i + 1; j <= i + W; j++) { const w = wl(j); if (f.kiType === 'daily' && w < B) hit = true;
        const o = obs.indexOf(j - i); if (o < 0) continue;
        if (f.kind === 'auto1' || f.kind === 'auto3') { if (w >= CB) { cpn += (memo + 1) * c * f.months / 12 / nObs; memo = 0; } else if (f.memory) memo++; if (o < nObs - 1 && w >= AC[o]) { called = true; life = j - i; pay = 1 + cpn; break; } }
        if (o === nObs - 1) { if (f.kiType !== 'daily' && w < B) hit = true; if (f.kind === 'eln') hit = w < K;
          if (f.kind === 'fcn' || f.kind === 'eln') cpn = c * f.months / 12;
          const kk = f.kind === 'auto1' || f.kind === 'auto3' ? LK : K, red = hit && w < kk ? w / kk : 1; pay = red + cpn; loss = pay < 1; }
      }
    }
    const yrs = life / 52;
    if (f.kind !== 'acc' && R.comm) { pay *= 1 - R.comm; loss = pay < 1; }   // per 100 the client paid: only (1 − commission) bought the note
    out.push({ t: common[i], pay, ann: (Math.pow(Math.max(pay, 0.01), 1 / yrs) - 1) * 100, hold: (Math.pow(hold, 52 / W) - 1) * 100, called, hit, loss, life });
  }
  return out;
}
function renderSpBacktest(c) {
  const f = state.spf, R = SPD && SPD.under ? spPrice(f) : null; if (!R || R.err || R.pending) return setEmpty(c, R && R.err ? R.err : 'Waiting for the terms.');
  if (!SPH) { loadSPH().then(() => c.render()); return setEmpty(c, 'Loading 20 years of weekly prices…'); }
  const bt = spBacktest(f, R); if (!bt || !bt.length) return setEmpty(c, 'Not enough common history for these underlyings.');
  const n = bt.length, share = fn => bt.filter(fn).length / n * 100, losses = bt.filter(x => x.loss), avg = a => a.reduce((s, v) => s + v, 0) / a.length;
  drawLines(c, [{ name: 'Note, return a year', data: bt.filter(x => x.t >= state.from).map(x => [x.t, x.ann]) }, { name: R.ids.length > 1 ? 'Holding the basket (equal weight), a year' : 'Holding the underlying, a year', data: bt.filter(x => x.t >= state.from).map(x => [x.t, x.hold]) }],
    { fmt: v => pctF1(v), axisFmt: v => fmtNum(v, 0) + '%', zero: true, endLabels: false });
  c.subEl.textContent = `${R.comm ? `After the ${fmtNum(R.comm * 100, 2).replace(/\.?0+$/, '')}% upfront commission. ` : ''}Issued every week from ${nice(bt[0].t)} (${n} notes): called early ${fmtNum(share(x => x.called), 0)}% · knocked in ${fmtNum(share(x => x.hit), 0)}% · ended with a loss ${fmtNum(share(x => x.loss), 0)}%` +
    (losses.length ? ` (average loss ${fmtNum((1 - avg(losses.map(x => x.pay))) * 100, 0)}%, worst ${fmtNum((1 - Math.min(...losses.map(x => x.pay))) * 100, 0)}%)` : '') + ` · average ${pctF1(avg(bt.map(x => x.ann)))} a year against ${pctF1(avg(bt.map(x => x.hold)))} for holding.`;
  c.csv = [['Issue date', 'Paid back per 1', 'Return a year %', 'Holding a year %', 'Called', 'Knocked in', 'Loss'], ...bt.map(x => [iso(x.t), x.pay.toFixed(4), x.ann.toFixed(2), x.hold.toFixed(2), x.called, x.hit, x.loss])];
  setNote(c, 'Losses cluster in the bad years (2008, 2020, 2022): look at when, not just how often. The coupon is today’s indicative coupon, held constant; real coupons were higher in volatile years. Weekly closes stand in for daily barrier checks, so knock-ins are slightly understated. Price returns only; dividends are not added to the holding line.');
  setSource(c, 'Yahoo Finance weekly closes; calculated');
}
SUBTABS.sp.push(['Pricer', ['sp_form', 'sp_terms', 'sp_payoff', 'sp_backtest']]);
TILE_SETS.sp.Pricer = ['Index volatility', 'Single-stock volatility', 'Implied correlation', 'Skew', 'USD 2Y yield'];
function buildSPPricer() {
  const g = $('#spGrid');
  makeCard(g, { key: 'sp_form', title: 'Terms', range: false, render: renderSpForm });
  makeCard(g, { key: 'sp_terms', title: 'Indicative result', range: false, render: renderSpTerms });
  makeCard(g, { key: 'sp_payoff', title: 'Payoff at maturity', range: false, render: renderSpPayoff });
  makeCard(g, { key: 'sp_backtest', title: 'If issued every week since 2006', defaultRange: 'MAX', render: renderSpBacktest });
  for (const k of ['sp_form', 'sp_terms']) { const r = cards[k].root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
}

// ------------------------------------------------------------------ Design plan 14. Step-down note: terms quoted to the owner, drawn for a client
// An autocallable on a worst-of basket whose call level steps down on each date. The owner types the terms their treasury team
// quoted; the page draws what they pay. It never prices the note (no mcNote, no spPrice): every figure comes from
// SPM.noteFigures on the quoted terms. Generic names only. The terms are private: kept through pstore() under sd-sdn-v1
// ({ v: 1, cur: the terms on screen, saved: up to 20 quotes }), never in the link.
const SDN_KEY = 'sd-sdn-v1';
const SDN_DEF = { label: '', ids: ['NVDA', 'AMD', 'AVGO', ''], init: ['', '', '', ''], months: 12, first: 95, step: 4, freq: 1, fromMonth: 1, cpn: 15, ki: 50.74,
  kiType: 'maturity', strikeMode: 'at', strike: 70, amount: 100000, ccy: 'USD' };
const SDN_SUB = 'As quoted to you; not a price from this dashboard.';
const SDN_CCYS = ['USD', 'SGD', 'MYR', 'HKD', 'EUR', 'GBP', 'AUD', 'JPY'];
let sdnMem = null;
state.sdnAll = false;   // "Show all n dates" in the table of call dates: for this visit only
function sdnNorm(x) {
  const d = { ...SDN_DEF, ...(x && typeof x === 'object' ? x : {}) }, four = a => [...(Array.isArray(a) ? a : []), '', '', '', ''].slice(0, 4);
  d.ids = four(d.ids).map(v => (typeof v === 'string' ? v : '')); d.init = four(d.init); d.b = { ...SDN_B, ...(d.b && typeof d.b === 'object' ? d.b : {}) }; return d;
}
function sdnStore() { try { const j = JSON.parse(pstore().getItem(SDN_KEY) || 'null'); return j && typeof j === 'object' && !Array.isArray(j) ? j : null; } catch (e) { return null; } }
function sdnGet() { const j = sdnStore(); return sdnNorm(j && j.cur ? j.cur : sdnMem); }
function sdnSet(cur) {
  sdnMem = cur; const j = sdnStore() || {};
  try { pstore().setItem(SDN_KEY, JSON.stringify({ v: 1, cur, saved: Array.isArray(j.saved) ? j.saved.slice(0, 20) : [] })); } catch (e) { /* locked or no storage: kept for this visit */ }
}
const SDN_CARDS = ['sdn_terms', 'sdn_out', 'sdn_year', 'sdn_pay', 'sdn_hist', 'sdn_shares'];
const SDN_B = { on: false, cpn: 15, ki: 50.74, kiType: 'maturity', strikeMode: 'above', strike: 70 };   // the second quote: same shares, dates and call levels; these terms are its own
function sdnRecalc() { SDN_CARDS.forEach(k => cards[k] && cards[k].render()); }
const sdnFr = x => Math.round(x * 1e6) / 1e8;   // a percentage typed on the page as a fraction (50.74 → 0.5074 exactly)
const sdnP = v => fmtNum(v * 100, 2).replace(/\.0+$/, '').replace(/(\.\d)0$/, '$1');   // a level as typed: 95, 50.74, 87.5
const sdnM = v => fmtNum(v * 100, 2);   // money per 100: 103.75
const sdnMt = v => sdnP(v);   // money per 100 in running text: 15, 1.25
// the terms on screen, read: { T (as typed), ids, F (SPM.noteFigures) | err, k, nm (share names), px (start and today per share) }
function sdnRead(T = sdnGet()) {
  const ids = T.ids.filter(id => id && spU(id)), num = v => (v === '' || v == null ? NaN : +v);
  if (ids.length < 2) return { T, ids, err: 'Pick at least two shares for the basket (up to four).' };
  if (new Set(ids).size < ids.length) return { T, ids, err: 'The same share is picked twice: pick different shares.' };
  const freq = +T.freq === 3 ? 3 : 1, fm = num(T.fromMonth);
  if (!(fm >= 1)) return { T, ids, err: 'The first date that can call must be month 1 or later.' };
  const k = T.strikeMode === 'above' ? num(T.strike) : num(T.ki);
  const F = SPM.noteFigures({ months: num(T.months), freq, from: Math.ceil(fm / freq), first: sdnFr(num(T.first)), step: sdnFr(num(T.step)), cpnYear: sdnFr(num(T.cpn)),
    ki: sdnFr(num(T.ki)), kiType: T.kiType, k: sdnFr(k) });
  if (F.err) return { T, ids, err: F.err };
  return { T, ids, F, ki: sdnFr(num(T.ki)), k: sdnFr(k), above: T.strikeMode === 'above' && sdnFr(k) > sdnFr(num(T.ki)) + 1e-12, daily: T.kiType === 'daily', n: ids.length };
}
// start level and today's close per share (start = typed from the term sheet, or the latest close)
function sdnPrices(R) {
  let missing = false; const out = R.ids.map(id => {
    const s = nbSeries(id), a = s ? asOf(s, state.latest) : null; if (!a) missing = true;
    const typed = +R.T.init[R.T.ids.indexOf(id)];
    return { id, now: a ? a.v : null, t: a ? a.t : null, start: typed > 0 ? typed : a ? a.v : null, typed: typed > 0 };
  });
  return { list: out, missing };
}
const sdnBe = (R, F) => [R.ki, R.k, F.lastAc].some(x => x != null && Math.abs(x - F.be) < 1e-9) ? sdnP(F.be) : fmtNum(F.be * 100, 1).replace(/\.0$/, '');   // break-even, %
const sdnNear = (a, b) => a != null && b != null && Math.abs(a - b) < 1e-9;
// what the break-even is: a level worked out, or (when the payoff jumps over 100 there) the top of the loss zone itself
function sdnBeSub(R, F) {
  if (!sdnNear(F.be, F.top) || !F.cliff.size) return 'worst share, of its start';
  const what = sdnNear(F.top, R.ki) ? 'the knock-in itself' : sdnNear(F.top, F.lastAc) ? 'the last call level' : 'the strike';
  return R.daily && F.top > R.ki + 1e-12 ? `${what}, after a knock-in` : `of its start: ${what}`;
}
const sdnUnit = R => (R.F.freq === 3 ? 'quarter' : 'month');
function sdnSentence(R) {
  const F = R.F, n = R.n, nm = { 2: 'two', 3: 'three', 4: 'four' }[n] || n, m = +R.T.months, tenor = m % 12 === 0 ? (m === 12 ? 'a year' : `${m / 12} years`) : `${m} months`;
  const half = R.ki >= 0.45 && R.ki <= 0.55 ? 'has almost halved' : `is below ${sdnP(R.ki)}% of where it started`;
  const risk = R.daily ? `falls below ${sdnP(R.ki)}% of where it started on any day in the next ${m} months` : `${half} ${tenor} from now`;
  return `The client is paid ${sdnP(F.cpn * 12 / F.freq)}% a year for taking the risk that the weakest of the ${nm} shares ${risk}; ` +
    `if it ${R.daily ? 'does' : 'has'}, the client gets that share${R.above ? `, valued at the strike of ${sdnP(R.k)}%,` : ''} instead of the money. If all ${nm} are at or above the call level on a ${sdnUnit(R)}ly date, the note ends early with the coupons so far.`;
}
function sdnField(lab, input, cls) { const f = spField(lab, input); if (cls) f.classList.add(cls); return f; }
// the row of actions under the form: print, My notes, the second quote, and the saved quotes (at most 20, in the same private item)
function sdnQuoteName(T) { return T.label || `${T.ids.filter(Boolean).map(SP_TINY).join(' / ')}, ${T.cpn}%, knock-in ${T.ki}%${T.b.on ? ', two quotes' : ''}`; }
function sdnActs(T, save) {
  const saved = (sdnStore() || {}).saved || [], put = L => { try { pstore().setItem(SDN_KEY, JSON.stringify({ v: 1, cur: T, saved: L })); } catch (e) { alert('This browser is not keeping data, so the quote could not be saved.'); } sdnRecalc(); };
  const q = el('select', { class: 'mini-select', 'aria-label': 'Saved quotes' }, el('option', { value: '', text: `Saved quotes (${saved.length})` }), el('option', { value: 'save', text: 'Save this quote' }),
    ...(saved.length ? [el('optgroup', { label: 'Open' }, ...saved.map((x, i) => el('option', { value: 'o' + i, text: x.name }))), el('optgroup', { label: 'Delete' }, ...saved.map((x, i) => el('option', { value: 'd' + i, text: x.name })))] : []));
  q.addEventListener('change', () => {
    const v = q.value, i = +v.slice(1); q.value = '';
    if (v === 'save') { if (saved.length >= 20) { alert('Twenty quotes are saved already: delete one first.'); return; } put([...saved, { id: 'q' + Date.now().toString(36), name: sdnQuoteName(T), at: iso(state.latest), cur: JSON.parse(JSON.stringify(T)) }]); }
    else if (v[0] === 'o') { sdnSet(sdnNorm(saved[i].cur)); sdnRecalc(); }
    else if (v[0] === 'd' && window.confirm(`Delete the saved quote “${saved[i].name}”?`)) put(saved.filter((_, k) => k !== i));
  });
  const btn = (text, title, onclick) => el('button', { type: 'button', class: 'ghost', text, title, onclick });
  return el('div', { class: 'sp-presets sdn-acts' }, btn('⎙ Print for the client', 'One A4 sheet: the terms, the outcomes, the year, the payoff and the levels in price. Your private label is not printed.', sdnPrint),
    ...(T.b.on ? [1, 2].map(k => btn(`Quote ${k} to My notes`, 'Once traded: follow it on My notes', () => sdnToNotes(k - 1))) : [btn('Save to My notes', 'Once traded: follow it on My notes', () => sdnToNotes(0))]),
    btn(T.b.on ? 'Remove quote 2' : '＋ Second quote', 'Two quotes on the same shares and dates, side by side', () => { T.b.on = !T.b.on; save(); }), q);
}
function sdnToNotes(k) {   // the terms go to the tracker with the start levels typed (a blank one is the close on the trade date); the form opens there to set the trade date
  const Rs = sdnAll(); if (Rs.err) { alert(Rs.err); return; }
  const R = Rs[k], T = R.T, n = { label: T.label || `Step-down: ${R.ids.map(SP_TINY).join(' / ')}${Rs.length > 1 ? `, ${R.name.toLowerCase()}` : ''}`, kind: 'auto3', ids: [...R.ids], init: R.ids.map(id => +T.init[T.ids.indexOf(id)] || ''), trade: iso(state.latest), maturity: iso(addMonths(state.latest, +T.months)),
    strike: +(R.k * 100).toFixed(4), ki: +T.ki, kiType: T.kiType, ac: +T.first, step: +T.step, from: +T.fromMonth, freq: R.F.freq, coupon: +T.cpn, cb: 0 };
  const all = nbLoad(), same = all.find(x => JSON.stringify({ ...x, id: 0 }) === JSON.stringify({ ...n, id: 0 }));
  if (!same) { n.id = 'n' + Date.now().toString(36); all.push(n); nbSave(all); }
  state.nbEdit = state.nbSel = (same || n).id; goSub('sp', 'My notes'); ['nb_table', 'nb_chart', 'nb_form'].forEach(x => cards[x] && cards[x].render());
}
function renderSdnTerms(c) {
  if (typeof vaultLockedCard === 'function' && vaultLockedCard(c)) return;
  const b = htmlBody(c); if (!SPD || !SPD.under) { b.append(el('div', { class: 'empty', text: 'Loading…' })); return; }
  const T = sdnGet(), U = spUnderOpts(), save = () => { sdnSet(T); sdnRecalc(); };
  const numIn = (k, attrs = {}) => { const i = el('input', { type: 'number', class: 'sp-num', value: T[k] ?? '', step: 'any', ...attrs }); i.addEventListener('change', () => { T[k] = i.value === '' ? '' : +i.value; save(); }); return i; };
  const selIn = (k, opts, asNum) => { const s = el('select', { class: 'mini-select' }); for (const [v, l] of opts) s.append(el('option', { value: v, text: l })); s.value = String(T[k]); s.addEventListener('change', () => { T[k] = asNum ? +s.value : s.value; save(); }); return s; };
  const lab = el('input', { type: 'text', class: 'sp-num', value: T.label || '', placeholder: 'your own label', maxlength: 60 }); lab.addEventListener('change', () => { T.label = lab.value; save(); });
  const shares = [0, 1, 2, 3].map(i => {
    const s = el('select', { class: 'mini-select', 'aria-label': `Share ${i + 1}` }); for (const [v, l] of [['', '–'], ...U]) s.append(el('option', { value: v, text: l }));
    s.value = T.ids[i] || ''; s.addEventListener('change', () => { T.ids[i] = s.value; T.init[i] = ''; save(); });
    const x = el('input', { type: 'number', class: 'sp-num', value: T.init[i] || '', placeholder: 'latest', step: 'any', min: 0, title: 'Start level from the term sheet; blank = the latest close', 'aria-label': `Start level of share ${i + 1}` });
    x.addEventListener('change', () => { T.init[i] = x.value === '' ? '' : +x.value; save(); });
    return el('div', { class: 'sdn-share' }, s, x);
  });
  const B = T.b, bNum = (k, attrs) => { const i = el('input', { type: 'number', class: 'sp-num', value: B[k] ?? '', step: 'any', 'aria-label': `Quote 2, ${k}`, ...attrs }); i.addEventListener('change', () => { B[k] = i.value === '' ? '' : +i.value; save(); }); return i; };
  const pick = (o, k, opts, name) => { const s = el('select', { class: 'mini-select', 'aria-label': name }, ...opts.map(([v, l]) => el('option', { value: v, text: l }))); s.value = String(o[k]); s.addEventListener('change', () => { o[k] = s.value; save(); }); return s; };
  const KI_W = [['maturity', 'at maturity'], ['daily', 'every day']], ST_M = [['at', 'at knock-in'], ['above', 'above it']];
  const strikeF = (o, num, n) => [sdnField('Strike', pick(o, 'strikeMode', ST_M, `Strike${n}`)), ...(o.strikeMode === 'above' ? [sdnField('Strike, %', num('strike', { min: 0, max: 200 }))] : [])];
  b.append(el('div', { class: 'sp-form sdn-form' },
    sdnField('Private label', lab), sdnField('Tenor', selIn('months', [3, 6, 9, 12, 18, 24].map(m => [m, `${m} months`]), true)), sdnField('Amount', numIn('amount', { min: 0, step: 1000 })), sdnField('Currency', selIn('ccy', SDN_CCYS.map(x => [x, x]))),
    sdnField('Shares (the worst one decides) · start level of each (blank = latest close)', el('div', { class: 'sdn-shares' }, ...shares), 'sdn-span4'),
    sdnField('First call level, %', numIn('first', { min: 0, max: 200 })), sdnField('Step per date, pts', numIn('step', { min: 0, max: 50 })),
    sdnField('Checked', selIn('freq', [[1, 'monthly'], [3, 'quarterly']], true)), sdnField('Callable from month', numIn('fromMonth', { min: 1, max: 24, step: 1 })),
    ...(B.on ? [el('b', { class: 'sdn-span4 sdn-qh', text: 'Quote 1' })] : []),
    sdnField('Coupon, % a year', numIn('cpn', { min: 0, max: 100 })), sdnField('Knock-in, %', numIn('ki', { min: 0, max: 100 })), sdnField('Knock-in watched', pick(T, 'kiType', KI_W, 'Knock-in watched')), ...strikeF(T, numIn, ''),
    ...(B.on ? [el('b', { class: 'sdn-span4 sdn-qh', text: 'Quote 2 (same shares, dates and call levels)' }),
      sdnField('Coupon, % a year', bNum('cpn', { min: 0, max: 100 })), sdnField('Knock-in, %', bNum('ki', { min: 0, max: 100 })), sdnField('Knock-in watched', pick(B, 'kiType', KI_W, 'Quote 2, knock-in watched')), ...strikeF(B, bNum, ', quote 2')] : [])));
  b.append(sdnActs(T, save));
  setSource(c, 'Your quote; share prices: Yahoo Finance (daily closes where the dashboard has them, weekly otherwise)');
  const Rs = sdnAll(), R = Rs[0];
  if (Rs.err) { b.append(el('p', { class: 'sdn-err', text: Rs.err })); setAsOf(c, null); setNote(c, ''); return; }
  const P = sdnPrices(R); if (P.missing && !SPH) loadSPH().then(() => c.render());
  const F = R.F, big = (l, v, s) => el('div', { class: 'sp-big' }, el('div', { class: 'muted small', text: l }), el('div', { class: 'sp-big-v sdn-big', text: v }), s ? el('div', { class: 'muted small', text: s }) : '');
  const dist = P.list.filter(x => x.now && x.start).map(x => ({ ...x, d: 1 - R.ki * x.start / x.now })).sort((a, b2) => a.d - b2.d), near = dist[0], anyTyped = P.list.some(x => x.typed);
  const amt = +R.T.amount > 0 ? +R.T.amount : 0, money = v => `${R.T.ccy} ${fmtNum(v, 0)}`;
  if (Rs.length > 1) b.append(el('table', { class: 'perf asset-table sdn-dates' }, el('thead', {}, el('tr', {}, ...['', 'Coupon', 'Knock-in below today', 'Break-even', 'Most it can pay'].map((h, i) => el('th', { class: i ? '' : 'l', text: h })))), el('tbody', {}, ...Rs.map(q => {
    const d = Math.min(...P.list.filter(x => x.now && x.start).map(x => 1 - q.ki * x.start / x.now));
    return el('tr', { class: 'row' }, el('td', { class: 'l', text: q.name }), el('td', { class: 'num', text: `${sdnP(q.F.cpn * 12 / q.F.freq)}% a year` }), el('td', { class: 'num', text: isFinite(d) ? fmtNum(d * 100, 1) + '%' : '–' }), el('td', { class: 'num', text: sdnBe(q, q.F) + '%' }), el('td', { class: 'num', text: `${sdnMt(q.F.maxGain)} per 100` })); }))));
  else b.append(el('div', { class: 'sp-bigs sdn-bigs' },
    big('Coupon', `${sdnP(F.cpn * 12 / F.freq)}% a year`, `${sdnM(F.cpn)} per 100 each ${sdnUnit(R)}`),
    big('Knock-in below today', near ? fmtNum(near.d * 100, 1) + '%' : '–', near ? (anyTyped ? `nearest: ${SP_TINY(near.id)}` : 'every share') : 'no price yet'),
    big('Break-even', sdnBe(R, F) + '%', sdnBeSub(R, F)),
    big('Most it can pay', `${sdnMt(F.maxGain)} per 100`, amt ? money(amt * F.maxGain) + ' of coupons' : 'coupons, full term')),
    el('p', { class: 'sdn-line' }, el('b', { text: 'In one sentence: ' }), sdnSentence(R)));
  const ts = P.list.map(x => x.t).filter(Boolean); setAsOf(c, ts.length ? Math.min(...ts) : null);
  setNote(c, `Kept on this device only (${typeof vaultOn === 'function' && vaultOn() ? 'encrypted in your private vault' : 'in this browser; set up the private vault to encrypt it'}): no client names. Quoted by the issuer to you; the dashboard does not price this note here. Levels are % of each share's start level${anyTyped ? ' (typed from the term sheet where given, the latest close otherwise)' : ' (the latest close until you type the term sheet’s levels)'}; the knock-in distance is for the share nearest its knock-in price.`);
}
function sdnOutBoxes(R) {   // the three outcomes of one quote, in words: also on the client print
  const F = R.F, nm = { 2: 'both', 3: 'all three', 4: 'all four' }[R.n], u = sdnUnit(R), firstRow = F.rows.find(r => r.ac != null);
  const ex = sdnEx([R]), exVal = F.pay(ex, true) - F.maxGain;
  const levels = R.T.step > 0 ? `The level is ${sdnP(firstRow.ac)}% ${firstRow.date === 1 ? 'on the first date' : `in month ${firstRow.month}`} and falls ${sdnP(sdnFr(+R.T.step))} points each ${u}, to ${sdnP(F.lastAc)}% on the last date.` : `The level is ${sdnP(firstRow.ac)}% on every date.`;
  const box = (cls, h, ...p) => el('div', { class: 'sdn-o ' + cls }, el('b', { class: 'sdn-oh', text: h }), el('p', {}, ...p));
  // the loss zone at maturity (F.top): below the knock-in; watched every day, below the strike once a knock-in has happened;
  // and never above the last call level, where the note is taken to be called (the reading to confirm: F.lastDecides)
  const top = sdnP(F.top), kiP = sdnP(R.ki), after = R.daily && F.top > R.ki + 1e-12, num1 = v => fmtNum(v * 100, 1).replace(/\.0$/, '');
  const lossIf = after ? `If the worst share was below ${kiP}% on any day of the life and ends below ${top}%` : `If the worst share ends below ${top}%`;
  const fullIf = after ? `If it is never called and the worst share ends at or above ${top}% of its start, or was never below ${kiP}% on any day.` : `If it is never called and the worst share ends at or above ${top}% of its start.`;
  const lossTail = F.cliff.size
    ? `There is a cliff: just under ${top}% the shares are worth ${num1(F.cliff.under - F.maxGain)}, so the client is down ${num1(F.cliff.size)} after coupons.`
    : `Break-even: the worst share at ${sdnBe(R, F)}%.`;
  return el('div', { class: 'sdn-out' },
    box('sdn-g', `1. Called early: capital back, with the coupons so far`, `On any ${u}ly date${firstRow.date > 1 ? ` from month ${firstRow.month}` : ''}, if ${nm} shares are at or above that date’s call level, the note ends. ${levels}`),
    box('sdn-k', `2. Runs the full term, capital back: 100 + ${sdnMt(F.maxGain)}`, fullIf),
    box('sdn-r', `3. Knock-in: shares instead of cash`, `${lossIf}, the client receives that share at the strike price (${sdnP(R.k)}% of its start). At ${sdnP(ex)}% the shares are worth ${num1(exVal)}, plus the ${sdnMt(F.maxGain)} of coupons: ${num1(exVal + F.maxGain)} in all. `,
      el('b', { text: lossTail }), ' Below that the client loses money, and can lose most of it.'));
}
const sdnEx = Rs => Math.round(Math.min(...Rs.map(q => q.F.top)) * 100 * 0.83) / 100;   // an example level about a sixth below the top of the loss zone
function sdnConfirm(R) {   // the reading of the last date, wherever it decides an outcome
  const F = R.F, top = sdnP(F.top); if (!F.lastDecides) return '';
  return R.daily ? `The knock-in is watched every day: once it has happened, the shares are delivered if the worst share ends below ${top}%. This takes a last date at or above the last call level (${sdnP(F.lastAc)}%) to return the capital; on the other reading, any ending below the strike (${sdnP(R.k)}%) after a knock-in delivers the shares. To be confirmed against the term sheet.`
    : `The last call level (${sdnP(F.lastAc)}%) is below the knock-in (${sdnP(R.ki)}%): the note is taken to be called on the last date at or above ${sdnP(F.lastAc)}%, so the shares are delivered only below that. To be confirmed against the term sheet.`;
}
const sdnShow = F => r => state.sdnAll || r.date === 1 || r.date % (F.nObs > 12 ? 6 : 3) === 0 || r.date === F.nObs;
function sdnCmp(Rs) {   // two quotes side by side: the same three outcomes, one column each: also on the client print
  const F = Rs[0].F, ex = sdnEx(Rs), n1 = v => fmtNum(v * 100, 1).replace(/\.0$/, ''), row = (l, f, cls) => el('tr', { class: 'row' }, el('td', { class: 'l', text: l }), ...Rs.map(q => el('td', { class: 'num ' + (cls ? cls(q) : ''), text: f(q) })));
  const grp = (t, cls) => el('tr', { class: 'grp ' + cls }, el('td', { colspan: Rs.length + 1, text: t })), red = f => q => (f(q) < 1 - 1e-9 ? 'dn' : '');
  return el('table', { class: 'perf asset-table sdn-dates sdn-cmp' }, el('thead', {}, el('tr', {}, el('th', { class: 'l', text: 'Total back per 100' }), ...Rs.map(q => el('th', { text: q.name })))), el('tbody', {},
    grp('1. Called early: capital back, with the coupons so far', 'sdn-g'), ...F.rows.filter(r => r.date < F.nObs && r.ac != null && sdnShow(F)(r)).map(r => row(`Month ${r.month}, every share at or above ${sdnP(r.ac)}%`, q => sdnM(q.F.rows[r.date - 1].total))),
    grp('2. Runs the full term, capital back', 'sdn-k'), row('Worst share ends at or above', q => sdnP(q.F.top) + '%'), row('Total back', q => sdnM(1 + q.F.maxGain)),
    grp('3. Knock-in: shares instead of cash', 'sdn-r'), row('Knock-in, and how it is watched', q => `${sdnP(q.ki)}%, ${q.daily ? 'every day' : 'at maturity'}`), row('Strike', q => sdnP(q.k) + '%'), row(`Shares worth, if the worst share ends at ${sdnP(ex)}%`, q => n1(q.F.pay(ex, true) - q.F.maxGain)), row('The same, with the coupons', q => n1(q.F.pay(ex, true)), red(q => q.F.pay(ex, true))),
    row(`Just under the level where the shares are delivered`, q => n1(q.F.cliff.under), red(q => q.F.cliff.under)), row('Break-even, worst share at', q => sdnBe(q, q.F) + '%')));
}
const SDN_LOSE = 'Below the break-even the client loses money, and can lose most of it.';
function renderSdnOut(c) {
  if (typeof vaultLockedCard === 'function' && vaultLockedCard(c)) return;
  const b = htmlBody(c); if (!SPD || !SPD.under) { b.append(el('div', { class: 'empty', text: 'Loading…' })); return; }
  const Rs = sdnAll(), R = Rs[0]; if (Rs.err) { b.append(el('p', { class: 'sdn-err', text: Rs.err })); setNote(c, ''); return; }
  const F = R.F, two = Rs.length > 1, show = sdnShow(F), all = () => el('button', { type: 'button', class: 'ghost more-btn sdn-allb', text: state.sdnAll ? 'fewer' : `all ${F.nObs}`, title: state.sdnAll ? 'Show fewer dates' : `Show all ${F.nObs} dates`, onclick: () => { state.sdnAll = !state.sdnAll; c.render(); } });
  if (two) {
    b.append(el('div', { class: 'table-wrap' }, sdnCmp(Rs)), el('p', { class: 'sdn-line' }, el('b', { text: SDN_LOSE }), ' One share, the weakest, decides. ', ...(F.nObs > 5 ? ['Dates shown: ', all()] : [])));
  } else {
    b.append(sdnOutBoxes(R)); const tb = el('tbody');
    for (const r of F.rows.filter(show)) tb.append(el('tr', { class: 'row' }, el('td', { class: 'l', text: `Month ${r.month}${r.date === F.nObs ? ' (last date)' : ''}` }),
      el('td', { class: 'num', text: r.ac == null ? '–' : sdnP(r.ac) + '%', title: r.ac == null ? 'Cannot call on this date' : '' }), el('td', { class: 'num', text: sdnM(r.coupons) }), el('td', { class: 'num' }, r.total == null ? '–' : el('b', { text: sdnM(r.total) }))));
    b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table sdn-dates' }, el('thead', {}, el('tr', {}, el('th', { class: 'l' }, 'If called at ', ...(F.nObs > 5 ? [all()] : [])), el('th', { text: 'Call level' }), el('th', { text: 'Coupons', title: 'Coupons paid so far' }), el('th', { text: 'Total back' }))), tb)));
  }
  for (const q of Rs) { const t = sdnConfirm(q); if (t) b.append(el('p', { class: 'sdn-line', text: (two ? q.name + ': ' : '') + t })); }
  c.csv = [['Date', 'Month', 'Call level %', ...Rs.flatMap(q => [`${two ? q.name + ', c' : 'C'}oupons so far per 100`, `${two ? q.name + ', t' : 'T'}otal back per 100`])], ...F.rows.map((r, i) => [r.date, r.month, r.ac == null ? '' : +(r.ac * 100).toFixed(4), ...Rs.flatMap(q => [+(q.F.rows[i].coupons * 100).toFixed(4), r.total == null ? '' : +(q.F.rows[i].total * 100).toFixed(4)])])];
  setNote(c, `Per 100 invested, from the terms as quoted. Coupons are fixed and paid on every date until the note ends; one share, the weakest, decides each outcome.`);
  setSource(c, 'Calculated from the terms as quoted');
}
// total back at maturity against the worst share's final level: used by the card and the client print. rows: lines the legend takes
function sdnPayOpt(Rs, rows) {
  const two = Rs.length > 1, eps = 1e-6, marks = Rs.flatMap(q => [q.ki, q.k, q.F.lastAc, q.F.top]).filter(x => x != null && x > 0.2 && x < 1.3), xs = [];
  for (let w = 0.2; w <= 1.30001; w += 0.005) xs.push(+w.toFixed(4)); for (const m of marks) xs.push(m - eps, m); xs.sort((a, b) => a - b);
  const xsU = xs.filter((x, i) => i === 0 || x !== xs[i - 1]), split = q => q.daily && q.F.top > q.ki + 1e-12, o = baseOpt(), tone = i => (two && i ? tok('--s4') : col(0));   // split: a knock-in during the life changes the ending between the knock-in and the top of the loss zone
  const main = q => two ? q.name + (split(q) ? ', after a knock-in' : '') : split(q) ? 'If a knock-in happened during the life' : 'Total back per 100, coupons included';
  o.series = [...Rs.map((q, i) => line(main(q), xsU.map(w => [w * 100, q.F.pay(w, true) * 100]), tone(i), { z: 3, sampling: undefined })),
    ...Rs.filter(split).map(q => line(`${two ? q.name + ', no knock-in' : 'If no knock-in happened during the life'}`, xsU.filter(w => w >= q.ki).map(w => [w * 100, q.F.pay(w, false) * 100]), two ? tone(Rs.indexOf(q)) : col(2), { z: 2, sampling: undefined, lineStyle: { width: 5, opacity: 0.45 } })),   // only from the knock-in up: a share that ends below it has knocked in
    line('Holding the worst share', xsU.map(w => [w * 100, w * 100]), tok('--muted'), { lineStyle: { width: 1.5, type: 'dashed', color: tok('--muted') } })];
  // marks at the knock-in, the strike and the last call level: named above the plot, on two rows so neighbours never overlap
  const ml = [], add = (x, n, color) => { if (!(x > 0.2 && x < 1.3)) return; const e = ml.find(m => Math.abs(m.x - x) <= 0.004); const t = `${n} ${sdnP(x)}%`; if (!e) ml.push({ x, name: t, color }); else if (!e.name.includes(t)) e.name += ` · ${t}`; };
  const same = f => Rs.every(q => sdnNear(f(q), f(Rs[0]))), pre = (q, f) => two && !same(f) ? `${q.name.toLowerCase()} ` : '';
  for (const q of Rs) add(q.ki, `${pre(q, z => z.ki)}knock-in`, tok('--critical')); for (const q of Rs) if (q.above) add(q.k, `${pre(q, z => z.k)}strike`, tok('--ink-2'));
  if (Rs[0].F.lastAc != null) add(Rs[0].F.lastAc, 'last call level', tok('--good')); ml.sort((a, b) => a.x - b.x);
  o.series[0].markLine = { silent: true, symbol: 'none', lineStyle: { type: 'dotted' }, data: ml.map((m, i) => ({ xAxis: m.x * 100, lineStyle: { color: m.color }, label: { formatter: m.name, color: tok('--muted'), fontSize: 10, position: 'end', distance: 3 + 12 * (i % 2) } })) };
  if (!two) o.series[0].markPoint = { silent: true, symbol: 'circle', symbolSize: 7, itemStyle: { color: col(0) }, label: { show: true, position: 'right', offset: [2, 9], color: tok('--ink-2'), fontSize: 10, backgroundColor: tok('--surface'), padding: [1, 2], formatter: `break-even ${sdnBe(Rs[0], Rs[0].F)}%` }, data: [{ coord: [Rs[0].F.be * 100, 100] }] };
  o.xAxis = { type: 'value', min: 20, max: 130, name: 'worst share at maturity, % of its start level', nameLocation: 'middle', nameGap: 24, nameTextStyle: { color: tok('--muted'), fontSize: 11 }, axisLabel: { color: tok('--muted'), fontSize: 11, formatter: v => v + '%' }, splitLine: { show: false } };
  o.yAxis = valAxis(v => fmtNum(v, 0), { min: 0 }); o.grid.bottom = 28; o.grid.top = 12 + 22 * rows + (ml.length > 1 ? 26 : 14);
  o.tooltip = { ...o.tooltip, valueFormatter: v => fmtNum(v, 1), axisPointer: { type: 'line', lineStyle: { color: tok('--muted'), width: 1 } } };
  return { o, xs: xsU, split };
}
function renderSdnPay(c) {
  const Rs = sdnReady(c, false); if (!Rs) return; { const hb = c.root.querySelector('.html-body'); if (hb) hb.remove(); }
  const R = Rs[0], F = R.F, two = Rs.length > 1; inst(c); const first = sdnPayOpt(Rs, 1), rows = legendRows(c, first.o.series.map(x => x.name)), { o, xs, split } = rows === 1 ? first : sdnPayOpt(Rs, rows);
  inst(c).setOption(o, true);
  c.csv = [['Worst share at maturity, % of start', ...Rs.flatMap(q => [`${two ? q.name + ', t' : 'T'}otal back per 100${split(q) ? ' after a knock-in' : ', coupons included'}`, ...(split(q) ? [`${two ? q.name + ', t' : 'T'}otal back per 100 without a knock-in`] : [])]), 'Holding the worst share'],
    ...xs.map(w => [+(w * 100).toFixed(4), ...Rs.flatMap(q => [+(q.F.pay(w, true) * 100).toFixed(4), ...(split(q) ? [w >= q.ki ? +(q.F.pay(w, false) * 100).toFixed(4) : ''] : [])]), +(w * 100).toFixed(4)])];
  const cliff = q => q.F.cliff.jump ? `the line falls ${fmtNum(q.F.cliff.jump * 100, 1)} points at ${sdnP(q.F.top)}%: just under it the total is ${fmtNum(q.F.cliff.under * 100, 1)}.` : `there is no cliff: just under ${sdnP(q.F.top)}% the shares are worth almost 100.`, cap = t => t[0].toUpperCase() + t.slice(1);
  const dly = q => split(q) ? ` Watched every day, a knock-in during the life counts even if the share recovers: the two lines differ between ${sdnP(q.ki)}% and ${sdnP(q.F.top)}%.` : '';
  setNote(c, (two ? `Total back at maturity if the note was never called, per 100 invested, coupons included; break-even at ${sdnBe(R, F)}% (quote 1) and ${sdnBe(Rs[1], Rs[1].F)}% (quote 2). ${Rs.map(q => `${q.name}: ${cliff(q)}${dly(q)}`).join(' ')}`
    : `Total back at maturity if the note was never called, per 100 invested, coupons included (${sdnMt(F.maxGain)}), against the worst share’s final level; break-even at ${sdnBe(R, F)}%. ${cap(cliff(R))}${dly(R)}`) + ' Dividends are not added to the dashed line.');
  setSource(c, 'Calculated from the terms as quoted');
}
// ---- Step 2: the same quote on real history (weekly closes, SPM.noteHistory: the rule for how a note ends is the one every other card uses)
const sdnHistCache = new Map();
function sdnHist(R) {   // null while there are too few common weeks; needs SPH
  const terms = { months: +R.T.months, ac: R.F.sched, acLast: true, ki: R.ki, kiType: R.daily ? 'daily' : 'maturity', k: R.k, cpn: R.F.cpn }, key = JSON.stringify([R.ids, terms, state.latest]);
  if (!sdnHistCache.has(key)) {
    if (sdnHistCache.size > 12) sdnHistCache.clear();
    const ser = R.ids.map(id => SPH[id]), H = ser.every(Boolean) ? SPM.noteHistory(ser, terms, { to: state.latest }) : null;
    sdnHistCache.set(key, H ? { ...H, S: SPM.noteHistorySum(H) } : null);
  }
  return sdnHistCache.get(key);
}
// the share whose prices start last, when that is after the start of 2008 (the test then misses that fall): { id, t }
function sdnYoungest(R) { const L = R.ids.map(id => ({ id, t: SPH[id].t[0] })).sort((a, b) => b.t - a.t)[0]; return L.t > Date.UTC(2007, 6, 1) ? L : null; }
// three real past years: the most recent start that was called early, that ran the full term with the capital back, and that ended with a loss
// (or, when no start lost money, the most recent one that delivered the shares)
function sdnPast(H) {
  const last = f => { for (let i = H.runs.length - 1; i >= 0; i--) if (f(H.runs[i])) return H.runs[i]; return null; };
  const c = last(r => !r.called && r.principal < 1 && r.loss) || last(r => !r.called && r.principal < 1);
  return [['A', last(r => r.called), '--s1', 'was called early'], ['B', last(r => !r.called && r.principal >= 1), '--ink', 'ran the full term with the capital back'], ['C', c, '--critical', 'delivered the shares']]
    .map(([k, run, tone, what]) => ({ k, run, tone, what }));
}
const sdnMon = (R, date) => date * R.F.freq;   // the month of an observation date
function sdnPastLine(R, x) {   // how one past year ended, in words
  const r = x.run; if (!r) return `No start in this history ${x.what}.`;
  const nm = SP_TINY(R.ids[r.worst]), at = `${nm}, the weakest, at ${fmtNum(r.w * 100, 0)}%`;
  if (r.called) return `Started ${nice(r.t)}: called at month ${sdnMon(R, r.called)} (${at}). Total back ${sdnM(r.total)}.`;
  if (r.principal >= 1) return `Started ${nice(r.t)}: ran the full term, capital back (${at}). Total back ${sdnM(r.total)}.`;
  return `Started ${nice(r.t)}: ${nm} ended at ${fmtNum(r.w * 100, 0)}% and was delivered, worth ${sdnM(r.principal)}; with coupons ${sdnM(r.total)}${r.loss ? `, a loss of ${sdnM(1 - r.total)}` : ''}.`;
}
// the chart itself, used by the card and by the client print. Rs: one quote, or two on the same basket and dates; H: sdnHist or null
function sdnYearOpt(Rs, H, width) {
  const R = Rs[0], F = R.F, months = +R.T.months, o = baseOpt(), good = tok('--good'), crit = tok('--critical'), muted = tok('--muted');
  const steps = [], dots = []; F.rows.forEach(r => { if (r.ac == null) return; steps.push([r.month - F.freq, r.ac * 100], [r.month, r.ac * 100]); dots.push([r.month, r.ac * 100]); });
  const past = H ? sdnPast(H).filter(x => x.run).map(x => ({ ...x, pts: H.path(x.run.i, x.run.end).map((w, j) => { const o = H.obs.findIndex(e => j <= e), a = o ? H.obs[o - 1] : 0; return [(o + (j - a) / (H.obs[o] - a)) * F.freq, w * 100]; }) })) : [];
  const all = [...past.flatMap(x => x.pts.map(p => p[1])), ...Rs.flatMap(q => [q.ki * 100, q.k * 100]), ...dots.map(d => d[1]), 100];
  const lo = Math.max(0, Math.floor((Math.min(...all) - 4) / 20) * 20), hi = Math.ceil((Math.max(...all) + 4) / 20) * 20;
  const every = Math.ceil(dots.length / Math.max(3, Math.floor(width / 85))), lab = i => i === dots.length - 1 || (i % every === 0 && dots.length - 1 - i >= every / 2);
  // the levels: one line per distinct level, named once ("knock-in and strike 50.74%"); two quotes are told apart by name
  const L = []; for (const q of Rs) for (const [v, n] of [[q.ki, 'knock-in'], [q.k, 'strike']]) { const w = Rs.length > 1 ? `${q.name.toLowerCase()} ${n}` : n, e = L.find(x => sdnNear(x.v, v)); if (e) e.n.push(w); else L.push({ v, n: [w], ki: n === 'knock-in' }); }
  const lname = x => { const both = Rs.length > 1 && ['knock-in', 'strike'].filter(n => Rs.every(q => x.n.includes(`${q.name.toLowerCase()} ${n}`))); let n = x.n; if (both && both.length) n = [...both, ...x.n.filter(z => !both.some(b => z.endsWith(b)))];
    const t = n.join(' and '); return `${t[0].toUpperCase()}${t.slice(1)} ${sdnP(x.v)}%`; };
  o.series = [
    line('Call level', steps, good, { sampling: undefined, z: 4, areaStyle: { color: good, opacity: 0.08, origin: 'end' },
      markArea: { silent: true, itemStyle: { color: crit, opacity: 0.07 }, data: [[{ yAxis: lo }, { yAxis: Math.max(...Rs.map(q => q.F.top)) * 100 }]] },
      markLine: { silent: true, symbol: 'none', data: [{ yAxis: 100, lineStyle: { color: tok('--axis'), type: 'solid', width: 1 }, label: { show: false } },
        ...L.map(x => ({ yAxis: x.v * 100, lineStyle: { color: x.ki ? crit : tok('--ink-2'), type: 'dashed', width: 1.4 }, label: { show: true, formatter: lname(x), color: x.ki ? crit : tok('--ink-2'), fontSize: 11, fontWeight: 600, position: 'insideStartBottom' } }))] } }),
    { name: 'dates', type: 'scatter', data: dots.map((d, i) => ({ value: d, label: { show: lab(i), position: i === dots.length - 1 ? 'top' : 'right' } })), symbolSize: 6, itemStyle: { color: good }, z: 5, silent: true, label: { distance: 5, color: good, fontSize: 11, fontWeight: 600, formatter: p => sdnP(p.value[1] / 100) + '%' } },
    ...past.map(x => line(x.k, x.pts, tok(x.tone), { sampling: undefined, z: 6, lineStyle: { width: 1.8 }, markPoint: { silent: true, z: 12, symbol: 'circle', symbolSize: 17, symbolOffset: x.run.called ? [0, -12] : [13, 0], itemStyle: { color: tok(x.tone) }, label: { show: true, formatter: x.k, color: tok('--surface'), fontSize: 11, fontWeight: 700 }, data: [{ coord: x.pts[x.pts.length - 1] }] } }))];
  o.xAxis = { type: 'value', min: 0, max: months, interval: Math.max(F.freq, Math.ceil(months / Math.max(4, Math.floor(width / 60)))), axisLine: { lineStyle: { color: tok('--axis') } }, axisTick: { show: false }, axisLabel: { color: muted, fontSize: 11, formatter: v => v === 0 ? 'Start' : `Month ${v}`, hideOverlap: true }, splitLine: { show: false } };
  o.yAxis = valAxis(v => fmtNum(v, 0) + '%', { min: lo, max: hi, interval: hi - lo > 160 ? 40 : 20 }); o.legend = { show: false }; o.grid = { ...o.grid, top: 12, right: 38 };
  o.tooltip = { ...o.tooltip, formatter: ps => {
    const x = ps[0].axisValue, r = F.rows.find(q => q.month >= x - 0.01), row = (c, t) => `<div style="line-height:1.6"><span style="display:inline-block;width:10px;height:2px;background:${c};vertical-align:middle;margin-right:6px"></span>${esc(t)}</div>`;
    return `<div style="color:${tok('--ink-2')};margin-bottom:4px">${x < 0.01 ? 'Start' : `Month ${fmtNum(x, 1).replace(/\.0$/, '')}`}</div>` + (r && r.ac != null ? row(good, `next date, month ${r.month}: call level ${sdnP(r.ac)}%, total back ${sdnM(r.total)}`) : '')
      + past.map(q => { const p = q.pts.reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a)); return Math.abs(p[0] - x) < 0.3 ? row(tok(q.tone), `${q.k} (started ${nice(q.run.t)}): worst share at ${fmtNum(p[1], 1)}%`) : ''; }).join(''); } };
  return { o, past };
}
function sdnZones(Rs) {   // the two shaded zones, in words
  const R = Rs[0], top = Rs.map(q => sdnP(q.F.top)), one = new Set(top).size === 1, day = q => q.daily && q.F.top > q.ki + 1e-12, F = R.F;
  const red = Rs.length > 1 && !(one && Rs.every(q => day(q) === day(R)))
    ? Rs.map((q, i) => `${q.name}: below ${top[i]}%${day(q) ? ` after a knock-in on any day (below ${sdnP(q.ki)}%)` : ''}`).join('; ') + ', the client gets the worst share'
    : `below ${top[0]}% on the last date${day(R) ? `, once the worst share has been below ${sdnP(R.ki)}% on any day` : ''}: the client gets the worst share`;
  return [['--good', `at or above the call level on a ${sdnUnit(R)}ly date: the note ends, capital back with the coupons so far`], ['--critical', red]]
    .map(([t, x]) => el('span', { class: 'sdn-zone' }, el('i', { style: `background:${hexA(tok(t), 0.28)}` }), x));
}
const sdnW = c => Math.max(260, (c.root.clientWidth || 1000) - 34);   // the chart is hidden while its card is redrawn, so its width is taken from the card
function sdnDrop(c, msg) { const hb = c.root.querySelector('.html-body'); if (hb) hb.remove(); setEmpty(c, msg); setAsOf(c, null); }
function sdnReady(c, hist) {   // the quotes to draw, or null after saying why not
  if (typeof vaultLockedCard === 'function' && vaultLockedCard(c)) return null;
  if (!SPD || !SPD.under) { sdnDrop(c, 'Loading…'); return null; }
  const Rs = sdnAll(); if (Rs.err) { sdnDrop(c, Rs.err); return null; }
  if (hist && !SPH) { loadSPH().then(() => c.render()); sdnDrop(c, 'Loading 20 years of weekly prices…'); return null; }
  return Rs;
}
// the quotes on screen: [quote 1], or [quote 1, quote 2] when the comparison is on; { err } when one cannot be read
function sdnAll() {
  const T = sdnGet(), R = sdnRead(T); if (R.err) return { err: R.err }; if (!T.b.on) return [{ ...R, name: 'Quote 1' }];
  const { on, ...own } = T.b, B = sdnRead({ ...T, ...own }); return B.err ? { err: `Quote 2: ${B.err}` } : [{ ...R, name: 'Quote 1' }, { ...B, name: 'Quote 2' }];
}
function renderSdnYear(c) {
  const Rs = sdnReady(c, true); if (!Rs) return;
  const R = Rs[0], H = sdnHist(R), b = htmlBody(c), ch = inst(c), { o, past } = sdnYearOpt(Rs, H, sdnW(c)); ch.setOption(o, true);
  b.append(el('div', { class: 'sdn-zones' }, ...sdnZones(Rs)));
  if (H) b.append(el('ul', { class: 'sdn-past' }, ...sdnPast(H).map(x => el('li', {}, el('i', { style: `background:${tok(x.run ? x.tone : '--muted')}`, text: x.k }), el('span', { text: sdnPastLine(R, x) + sdnPastB(Rs, H, x) })))));
  else b.append(el('p', { class: 'sdn-line', text: 'These shares have too short a common history to show past years.' }));
  c.csv = [['Month', 'Call level %', 'Total back if called per 100'], ...R.F.rows.map(r => [r.month, r.ac == null ? '' : +(r.ac * 100).toFixed(4), r.total == null ? '' : +(r.total * 100).toFixed(4)]),
    ...past.flatMap(x => [[`${x.k}: started ${iso(x.run.t)}`, 'Worst share, % of start', ''], ...x.pts.map(p => [+p[0].toFixed(3), +p[1].toFixed(2), ''])])];
  setAsOf(c, H ? H.t[H.t.length - 1] : null);
  setNote(c, 'Real past years of this basket, not a forecast. A, B and C are the most recent start dates that ended each way: called early, full term with the capital back, and a loss (or, when no start lost money, shares delivered); only starts whose full term has passed are used. Each line is the weakest share of the week as % of its start, on weekly closes, and stops where the note ended. The terms are today’s quote: the terms on offer in those years were different.');
  setSource(c, 'Calculated from the terms as quoted; weekly closes: Yahoo Finance');
}
function sdnPastB(Rs, H, x) {   // the same past year under quote 2, where it ends differently
  if (Rs.length < 2 || !x.run) return ''; const H2 = sdnHist(Rs[1]), r = H2 && H2.runs[x.run.i]; if (!r || Math.abs(r.total - x.run.total) < 1e-9) return '';
  return ` Quote 2: ${r.principal < 1 ? `the share worth ${sdnM(r.principal)}, ` : ''}${sdnM(r.total)} in all.`;
}
const sdnSh = v => v === 0 ? '0%' : v < 0.0095 ? fmtNum(v * 100, 1) + '%' : fmtNum(v * 100, 0) + '%';   // a share of notes: 0.4%, 2%, 97%
function renderSdnHist(c) {
  const Rs = sdnReady(c, true); if (!Rs) return;
  const Hs = Rs.map(sdnHist); if (Hs.some(h => !h)) return sdnDrop(c, 'These shares have too short a common history for this test.');
  const R = Rs[0], S = Hs.map(h => h.S), b = htmlBody(c), two = Rs.length > 1, nD = R.F.nObs - 1, cats = [...R.F.rows.slice(0, nD).map(r => 'M' + r.month), 'Full\nterm', 'Shares'];
  const o = baseOpt(), tone = i => i < nD ? tok('--good') : i === nD ? tok('--ink-2') : tok('--critical'), val = (x, i) => i < nD ? x.called[i] : i === nD ? x.full : x.shares, wide = sdnW(c), skip = Math.ceil(cats.length / Math.floor(wide / 34));
  o.series = S.map((x, k) => ({ name: two ? Rs[k].name : 'Share of notes', type: 'bar', barMaxWidth: 34, barGap: '8%', data: cats.map((_, i) => ({ value: +(val(x, i) * 100).toFixed(3), itemStyle: { color: tone(i), opacity: k ? 0.45 : 1, borderRadius: [2, 2, 0, 0] } })),
    label: { show: !two && skip === 1, position: 'top', color: tok('--ink-2'), fontSize: 10, formatter: p => p.value > 0 ? sdnSh(p.value / 100) : '' } }));
  o.xAxis = { type: 'category', data: cats, axisTick: { show: false }, axisLine: { lineStyle: { color: tok('--axis') } }, axisLabel: { color: tok('--muted'), fontSize: 10.5, interval: i => i >= nD || i % skip === 0 } };
  o.yAxis = valAxis(v => fmtNum(v, 0) + '%', { min: 0 }); o.legend = { show: false }; o.grid = { ...o.grid, top: 18 };
  o.tooltip = { ...o.tooltip, axisPointer: { type: 'shadow' }, formatter: ps => { const i = ps[0].dataIndex, h = i < nD ? `Called at month ${R.F.rows[i].month}, total back ${sdnM(R.F.rows[i].total)}` : i === nD ? 'Ran the full term, capital back' : 'Shares delivered instead of cash'; return esc(h) + ps.map(p => `<br>${two ? esc(p.seriesName) + ': ' : ''}<b>${sdnSh(p.value / 100)}</b> of notes`).join(''); } };
  inst(c).setOption(o, true);
  const yrs = x => Object.entries(x.years).map(([y, [k, n]]) => `${y} (${k} of ${n})`).join(', '), Y = sdnYoungest(R), s0 = S[0];
  if (!two) { const x = S[0];
    b.append(el('p', { class: 'sdn-line sdn-tot' }, 'Called early ', el('b', { text: sdnSh(x.early) }), ' · full term, capital back ', el('b', { text: sdnSh(x.full) }), ' · shares delivered ', el('b', { text: sdnSh(x.shares) }), ' · ',
      el('span', { class: 'sdn-loss' }, 'ended with a loss ', el('b', { text: sdnSh(x.loss) }), x.loss ? ` (average ${fmtNum(x.avgLoss * 100, 0)}, worst ${fmtNum(x.worst * 100, 0)} per 100)` : ''), x.loss ? `, from notes started in ${yrs(x)}.` : '.'));
  } else b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table sdn-dates' }, el('thead', {}, el('tr', {}, el('th', { class: 'l', text: 'Share of notes' }), ...Rs.map(q => el('th', { text: q.name })))), el('tbody', {},
    ...[['Called early', x => sdnSh(x.early)], ['Full term, capital back', x => sdnSh(x.full)], ['Shares delivered', x => sdnSh(x.shares)], ['Ended with a loss', x => sdnSh(x.loss)], ['Average loss, per 100', x => x.loss ? fmtNum(x.avgLoss * 100, 0) : '–'], ['Worst loss, per 100', x => x.loss ? fmtNum(x.worst * 100, 0) : '–']]
      .map(([l, f]) => el('tr', { class: 'row' }, el('td', { class: 'l', text: l }), ...S.map(x => el('td', { class: 'num', text: f(x) }))))))));
  b.append(...(two ? [el('p', { class: 'sdn-line' }, el('b', { text: 'Losses came from notes started in: ' }), Rs.map((q, i) => `${q.name}: ${yrs(S[i]) || 'none'}`).join('; ') + '.')] : []),
    el('p', { class: 'sdn-line' }, el('b', { text: 'Read with care: ' }), `${Y ? `the test starts in ${monthLab(Y.t)}, when the prices of ${SP_TINY(Y.id)} begin${Y.t > Date.UTC(2008, 9, 1) ? ', so the fall of 2008 is not in it' : ''}. ` : ''}The basket is picked today, knowing how these shares have done.`));
  c.csv = [['How the note ended', ...Rs.map(q => two ? `${q.name}, % of notes` : '% of notes')], ...cats.map((n, i) => [i < nD ? `Called at month ${R.F.rows[i].month}` : i === nD ? 'Full term, capital back' : 'Shares delivered', ...S.map(x => +(val(x, i) * 100).toFixed(3))]),
    ['Ended with a loss', ...S.map(x => +(x.loss * 100).toFixed(3))], ['Average loss per 100', ...S.map(x => +(x.avgLoss * 100).toFixed(2))], ['Worst loss per 100', ...S.map(x => +(x.worst * 100).toFixed(2))]];
  c.titleEl.textContent = `If issued every week since ${new Date(s0.from).getUTCFullYear()}`; c.subEl.textContent = `${fmtNum(s0.n, 0)} starts to ${monthLab(s0.last)}. ${SDN_SUB}`;
  setAsOf(c, Hs[0].t[Hs[0].t.length - 1]);
  setNote(c, `History, not a forecast: neighbouring weekly starts share most of their ${+R.T.months === 12 ? 'year' : 'term'}, so ${fmtNum(s0.n, 0)} starts are only about ${fmtNum(Math.max(1, Math.round((s0.n + Hs[0].W) / Hs[0].W)), 0)} separate ${+R.T.months === 12 ? 'years' : 'terms'}. Only starts whose full term has passed are counted. The terms are today’s quote applied to every week; the terms on offer in those years were different. Weekly closes: ${R.daily || (two && Rs[1].daily) ? 'a knock-in watched every day is read on weekly closes, so some are missed. ' : ''}“M3” means called at month 3; “Full term” means the capital came back at maturity; “Shares” means the worst share was delivered. A loss is a total, coupons included, below the 100 invested. Dividends on the shares are not counted, and the client would not receive them.`);
  setSource(c, 'Calculated from the terms as quoted; weekly closes: Yahoo Finance');
}
// ---- Step 3: each share of the basket with the note's levels in its own price
const sdnPx = v => fmtNum(v, v >= 1000 ? 0 : v >= 1 ? 2 : 3);
const sdnAx = v => v >= 1000 ? Math.round(v).toLocaleString('en-US') : String(+v.toFixed(v < 10 ? 2 : 1));
const SDN_FX = { SGD: ['USDSGD', 1], MYR: ['USDMYR', 1], HKD: ['USDHKD', 1], JPY: ['USDJPY', 1], TWD: ['USDTWD', 1], KRW: ['USDKRW', 1], CNY: ['USDCNY', 1], INR: ['USDINR', 1], EUR: ['EURUSD', -1], GBP: ['GBPUSD', -1], AUD: ['AUDUSD', -1] };
function sdnPerUsd(ccy) { if (ccy === 'USD') return 1; const x = SDN_FX[ccy], a = x && has(x[0]) ? asOf(S[x[0]], state.latest) : null; return a && a.v > 0 ? (x[1] > 0 ? a.v : 1 / a.v) : null; }
function sdnFx(from, to) { const a = sdnPerUsd(from), b = sdnPerUsd(to); return from === to ? 1 : a && b ? b / a : null; }   // units of `to` for one of `from`, today
function sdnLevels(Rs, p) {   // the note's levels for one share: [name, % of start, price], equal levels on one row
  const F = Rs[0].F, first = F.rows.find(r => r.ac != null), two = Rs.length > 1, out = [];
  const add = (n, v) => { const e = out.find(x => sdnNear(x[1], v)); if (e) e[0] += ` · ${n}`; else out.push([n, v, v * p.start]); };
  add('start', 1); add('first call', first.ac); if (F.nObs > first.date) add('last call', F.lastAc);
  const same = f => Rs.every(q => sdnNear(f(q), f(Rs[0])));
  for (const [n, f] of [['strike', q => q.k], ['knock-in', q => q.ki]]) if (!two || same(f)) add(n, f(Rs[0])); else for (const q of Rs) add(`${q.name.toLowerCase()} ${n}`, f(q));
  return out.sort((a, b) => b[1] - a[1]).map(([n, v, x]) => [n[0].toUpperCase() + n.slice(1), v, x]);
}
function sdnFell(id, ki, months) {   // of all windows of the term since the share's history starts: how often it was below the level at some weekly close, and at the end
  const h = SPH && SPH[id]; if (!h) return null; const n = idxLE(h, state.latest) + 1, W = Math.round(months * 52 / 12); if (n - W < 26) return null;
  let any = 0, end = 0; for (let i = 0; i + W < n; i++) { const k = ki * h.v[i]; if (h.v[i + W] < k) end++; for (let j = i + 1; j <= i + W; j++) if (h.v[j] < k) { any++; break; } }
  return { n: n - W, any: any / (n - W), end: end / (n - W), from: h.t[0] };
}
function renderSdnShares(c) {
  (c.sdnCh || []).forEach(x => { x.ro && x.ro.disconnect(); x.ch.dispose(); }); c.sdnCh = [];
  const Rs = sdnReady(c, true); if (!Rs) return;
  const R = Rs[0], P = sdnPrices(R), b = htmlBody(c), t0 = state.latest, t1 = addMonths(t0, +R.T.months), from = addMonths(t0, -24), amt = +R.T.amount > 0 ? +R.T.amount : 0, grid = el('div', { class: `sdn-px sdn-px${R.n}` }), csv = [['Share', 'Level', '% of start', 'Price', 'Currency']], qLow = Rs.reduce((a, q) => (q.ki > a.ki ? q : a));
  for (const p of P.list) {
    const s = nbSeries(p.id), u = spU(p.id), box = el('div', { class: 'sdn-pch', role: 'img' }), cell = el('div', {}); grid.append(cell);
    if (!s || !p.start) { cell.append(el('b', { text: SP_SHORT(p.id) }), el('p', { class: 'sdn-line', text: 'No price for this share.' })); continue; }
    const data = pts(s, from, t0), lv = sdnLevels(Rs, p), F = R.F, lo = data.reduce((a, x) => (x[1] < a[1] ? x : a), data[0]), kiP = qLow.ki * p.start, fell = sdnFell(p.id, qLow.ki, +R.T.months);
    box.setAttribute('aria-label', `${SP_SHORT(p.id)}: two years of price and the note's levels`);
    cell.append(el('div', { class: 'sdn-pxh' }, el('b', { text: `${SP_SHORT(p.id)}` }), el('span', { class: 'muted', text: `${u.ccy} ${sdnPx(p.now)}` })), box,
      el('dl', { class: 'sdn-lv' }, ...lv.map(([n, v, x]) => el('div', { title: `${sdnP(v)}% of the start level` }, el('dt', { text: n }), el('dd', { text: sdnPx(x) })))));
    lv.forEach(([n, v, x]) => csv.push([p.id, n, +(v * 100).toFixed(4), +x.toFixed(4), u.ccy]));
    const kiN = `knock-in price${Rs.length > 1 && !sdnNear(Rs[0].ki, Rs[1].ki) ? ` (${qLow.name.toLowerCase()})` : ''}`, facts = [];
    facts.push(lo[1] < kiP ? `The two-year low (${sdnPx(lo[1])}, ${nice(lo[0])}) is below the ${kiN}.` : `The two-year low (${sdnPx(lo[1])}, ${nice(lo[0])}) is ${fmtNum((lo[1] / kiP - 1) * 100, 0)}% above the ${kiN}.`);
    if (fell) facts.push(fell.any ? `In ${sdnSh(fell.any)} of ${+R.T.months}-month spells since ${new Date(fell.from).getUTCFullYear()} it was below ${sdnP(qLow.ki)}% of its start at some point; in ${sdnSh(fell.end)} at the end.` : `In no ${+R.T.months}-month spell since ${new Date(fell.from).getUTCFullYear()} was it below ${sdnP(qLow.ki)}% of its start.`);
    const fx = sdnFx(R.T.ccy, u.ccy), N = q => Math.floor(amt * fx / (q.k * p.start));
    if (u.kind === 'index') facts.push('An index cannot be delivered: a note on it would settle in cash or in a fund.');
    else if (amt && fx) facts.push(`At the strike, ${R.T.ccy} ${fmtNum(amt, 0)} is ${Rs.length > 1 && !sdnNear(Rs[0].k, Rs[1].k) ? Rs.map(q => `${fmtNum(N(q), 0)} shares (${q.name.toLowerCase()})`).join(' or ') : `${fmtNum(N(R), 0)} shares`}${fx !== 1 ? ' at today’s exchange rate' : ''}.`);
    cell.append(el('p', { class: 'sdn-line', text: facts.join(' ') }));
    const o = baseOpt(), good = tok('--good'), crit = tok('--critical'), ser = (name, v, color) => line(name, [[from, v], [t0, v], [t1, v]], color, { sampling: undefined, lineStyle: { width: 1.2, type: 'dashed' }, silent: true });
    const st = []; F.rows.forEach(r => { if (r.ac == null) return; st.push([addMonths(t0, r.month - F.freq), r.ac * p.start], [addMonths(t0, r.month), r.ac * p.start]); });
    const ys = [...data.map(x => x[1]), ...lv.map(x => x[2])], mn = Math.min(...ys), mx = Math.max(...ys), pad = (mx - mn) * 0.06;
    o.series = [line('Price', data, col(0), { lineStyle: { width: 1.6 }, markLine: { silent: true, symbol: 'none', label: { show: false }, data: [{ xAxis: t0, lineStyle: { color: tok('--axis'), type: 'solid', width: 1 } }] } }), line('Call level', st, good, { sampling: undefined, lineStyle: { width: 1.8 } }),
      ...Rs.flatMap((q, i) => [ser(`${Rs.length > 1 ? q.name + ' ' : ''}knock-in`, q.ki * p.start, crit), ...(sdnNear(q.k, q.ki) ? [] : [ser(`${Rs.length > 1 ? q.name + ' ' : ''}strike`, q.k * p.start, tok('--ink-2'))])])];
    o.legend = { show: false }; o.grid = { left: 4, right: 8, top: 8, bottom: 4, containLabel: true }; o.xAxis = timeAxis({ min: from, max: t1, splitNumber: 3 }); o.xAxis.axisLabel = { ...o.xAxis.axisLabel, fontSize: 10, formatter: v => monthLab(v) };
    o.yAxis = { ...valAxis(String), min: Math.max(0, mn - pad), max: mx + pad, splitNumber: 3 }; o.yAxis.axisLabel = { ...o.yAxis.axisLabel, fontSize: 10, showMinLabel: false, showMaxLabel: false, formatter: v => sdnAx(v) }; o.tooltip = { ...o.tooltip, formatter: tipFormatter(v => sdnPx(v)) };
    setTimeout(() => { if (!box.isConnected) return; const ch = echarts.init(box, null, { renderer: 'canvas' }); ch.setOption(o); const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => ch.resize()) : null; if (ro) ro.observe(box); c.sdnCh.push({ ch, ro }); }, 0);
  }
  b.append(grid); c.csv = csv; const ts = P.list.map(x => x.t).filter(Boolean); setAsOf(c, ts.length ? Math.min(...ts) : null);
  setNote(c, `Two years of price, then the note’s life ahead as if it started at the latest close: the call level in green, the knock-in in red${Rs.some(q => q.above) ? ', the strike in grey' : ''}, each in the share’s own price and currency. Levels are worked out from ${P.list.some(x => x.typed) ? 'the start levels typed from the term sheet (the latest close where none was typed)' : 'the latest close, until you type the term sheet’s start levels'}. The note looks at every share against its own start, and the weakest one decides. How often a share fell that far is each share alone, on weekly closes since its history starts; it says nothing about how likely it is now.`);
  setSource(c, 'Calculated from the terms as quoted; prices: Yahoo Finance (daily closes where the dashboard has them, weekly otherwise)');
}
// ---- Step 4: one A4 sheet for the client. Built from the same functions as the cards, always in the light colours, charts as vectors.
// The owner's private label is left out. It sits at the end of the page, shown only on paper (style.css), and is removed after printing.
function sdnSvg(o, w, h) { const ch = echarts.init(null, null, { renderer: 'svg', ssr: true, width: w, height: h }); ch.setOption({ ...o, animation: false }); const t = ch.renderToSVGString(); ch.dispose(); const d = el('div', { class: 'sdn-svg' }); d.innerHTML = t; return d; }
function sdnSheet(Rs) {
  const R = Rs[0], F = R.F, two = Rs.length > 1, H = sdnHist(R), P = sdnPrices(R), names = R.ids.map(SP_SHORT), list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0], u = sdnUnit(R), first = F.rows.find(r => r.ac != null), same = f => !two || f(Rs[0]) === f(Rs[1]);
  const long = Rs.some(sdnConfirm) || R.n > 3, each = f => same(f) ? f(R) : Rs.map(q => `${q.name}: ${f(q)}`).join('; '), amt = +R.T.amount > 0 ? +R.T.amount : 0, day = Math.max(...P.list.map(x => x.t || 0));
  const terms = [['Shares', `${list}; the weakest one decides`], ['Tenor', `${+R.T.months} months, checked ${u}ly`], ['Call level', `${sdnP(first.ac)}% ${first.date > 1 ? `from month ${first.month}` : `in month ${first.month}`}${+R.T.step > 0 && F.nObs > first.date ? `, ${sdnP(sdnFr(+R.T.step))} points lower each ${u}, ${sdnP(F.lastAc)}% on the last date` : ''}`],
    ['Coupon', each(q => `${sdnP(q.F.cpn * 12 / q.F.freq)}% a year, fixed, paid ${u}ly (${sdnP(q.F.cpn)} per 100)`)], ['Knock-in', each(q => `${sdnP(q.ki)}%, watched ${q.daily ? 'every day' : 'at maturity only'}`)], ['Strike', each(q => `${sdnP(q.k)}%`)], ...(amt ? [['Amount', `${R.T.ccy} ${fmtNum(amt, 0)}; the most it can pay is ${two && !same(q => q.F.maxGain) ? Rs.map(q => fmtNum(amt * q.F.maxGain, 0)).join(' or ') : fmtNum(amt * F.maxGain, 0)} of coupons`]] : [])];
  const Y = H && sdnYearOpt(Rs, H, 900).o || sdnYearOpt(Rs, null, 900).o, pay = sdnPayOpt(Rs, two ? 2 : 1).o, lv = P.list.map(p => sdnLevels(Rs, p));
  const S = H ? H.S : null, hist = S ? `If issued every week since ${new Date(S.from).getUTCFullYear()} (${fmtNum(S.n, 0)} starts, on weekly closes): ${Rs.map(q => { const x = sdnHist(q).S; return `${two ? q.name + ': ' : ''}called early ${sdnSh(x.early)}, full term with the capital back ${sdnSh(x.full)}, shares delivered ${sdnSh(x.shares)}, ended with a loss ${sdnSh(x.loss)}${x.loss ? ` (worst ${fmtNum(x.worst * 100, 0)} per 100)` : ''}`; }).join('; ')}. History, not a forecast; the basket is picked today, knowing how these shares have done${sdnYoungest(R) && sdnYoungest(R).t > Date.UTC(2008, 9, 1) ? ', and the fall of 2008 is not in it' : ''}.` : '';
  return el('article', { id: 'sdnSheet', class: 'sdn-sheet' },
    el('header', {}, el('h1', { text: `Step-down note on ${list}` }), el('p', { text: `Terms as quoted; not a price from this dashboard. Per 100 invested. Share prices to ${nice(day)}.` })),
    el('dl', { class: 'sdn-terms' }, ...terms.map(([k, v]) => el('div', {}, el('dt', { text: k }), el('dd', { text: v })))),
    el('h2', { text: 'What the client gets' }), two ? sdnCmp(Rs) : sdnOutBoxes(R), ...(two ? [el('p', { class: 'sdn-line' }, el('b', { text: SDN_LOSE }))] : []), ...Rs.map(q => { const t = sdnConfirm(q); return t ? el('p', { class: 'sdn-line', text: (two ? q.name + ': ' : '') + t }) : ''; }),
    el('h2', { text: 'The year on one chart: the weakest share, % of its start' }), sdnSvg(Y, 900, two ? (long ? 175 : 250) : long ? 300 : 340), el('div', { class: 'sdn-zones' }, ...sdnZones(Rs)),
    ...(H ? [el('ul', { class: 'sdn-past' }, ...sdnPast(H).map(x => el('li', {}, el('i', { style: `background:${tok(x.run ? x.tone : '--muted')}`, text: x.k }), el('span', { text: sdnPastLine(R, x) + sdnPastB(Rs, H, x) })))), el('p', { class: 'sdn-line', text: hist })] : []),
    el('div', { class: 'sdn-two' }, el('div', {}, el('h2', { text: 'Total back at maturity, if never called' }), sdnSvg(pay, 440, two ? (long ? 200 : 250) : long ? 280 : 310)),
      el('div', {}, el('h2', { text: 'The levels in each share’s own price' }), el('table', {}, el('thead', {}, el('tr', {}, el('th', { text: '' }), ...P.list.map(p => el('th', { text: `${SP_TINY(p.id)} (${spU(p.id).ccy})` })))), el('tbody', {}, el('tr', {}, el('td', { text: 'Latest close' }), ...P.list.map(p => el('td', { text: p.now ? sdnPx(p.now) : '–' }))),
        ...(lv.length ? lv[0].map(([n, v], i) => el('tr', {}, el('td', { text: `${n}${v === 1 ? '' : ` (${sdnP(v)}%)`}` }), ...lv.map(L => el('td', { text: L[i][2] > 0 ? sdnPx(L[i][2]) : '–' })))) : [])))) ),
    el('footer', { text: 'An illustration for discussion, not an offer or advice. The client takes the issuer’s credit risk: if the issuer fails, coupons and capital can be lost. Coupons do not protect the capital. One share is enough to decide the outcome. Past paths are history and say nothing certain about the future. The issuer’s term sheet prevails.' }));
}
async function sdnSheetOpen() {   // puts the sheet in the page, ready to print; false when the quote cannot be read
  if (!SPH) await loadSPH();
  const Rs = sdnAll(); if (Rs.err) { alert(Rs.err); return false; }
  const root = document.documentElement, was = root.dataset.theme; let sheet;
  try { root.dataset.theme = 'light'; sheet = sdnSheet(Rs); } finally { if (was === undefined) delete root.dataset.theme; else root.dataset.theme = was; }
  sdnSheetClose(); document.body.append(sheet); document.body.classList.add('sdn-print'); return true;
}
function sdnSheetClose() { const x = document.getElementById('sdnSheet'); if (x) x.remove(); document.body.classList.remove('sdn-print'); }
async function sdnPrint() { if (!await sdnSheetOpen()) return; window.addEventListener('afterprint', sdnSheetClose, { once: true }); window.print(); }
SUBTABS.sp.push(['Step-down note', SDN_CARDS]);
TILE_SETS.sp['Step-down note'] = ['Index volatility', 'Single-stock volatility', 'Implied correlation', 'Skew', 'USD 2Y yield'];
function buildSPSdn() {
  const g = $('#spGrid');
  makeCard(g, { key: 'sdn_terms', title: 'Terms, as quoted', sub: SDN_SUB, range: false, render: renderSdnTerms });
  makeCard(g, { key: 'sdn_out', title: 'What the client gets', sub: 'Per 100 invested. ' + SDN_SUB, range: false, render: renderSdnOut });
  makeCard(g, { key: 'sdn_year', title: 'The year on one chart', sub: 'The weakest share, % of its start level. ' + SDN_SUB, wide: true, range: false, render: renderSdnYear });
  makeCard(g, { key: 'sdn_pay', title: 'At maturity, if never called', sub: 'Total back per 100, coupons included. ' + SDN_SUB, range: false, render: renderSdnPay });
  makeCard(g, { key: 'sdn_hist', title: 'If issued every week since 2006', sub: 'The quoted terms on real prices. ' + SDN_SUB, range: false, render: renderSdnHist });
  for (const [k, h] of [['sdn_year', 244], ['sdn_pay', 262], ['sdn_hist', 190]]) if (cards[k]) cards[k].chartEl.style.height = h + 'px';
  makeCard(g, { key: 'sdn_shares', title: 'On each share', sub: 'The note’s levels in each share’s own price. ' + SDN_SUB, wide: true, range: false, render: renderSdnShares });
  for (const k of ['sdn_shares']) cards[k].root.querySelector('[title^="Download chart as"]').hidden = true;
  for (const k of ['sdn_terms', 'sdn_out']) { const r = cards[k].root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
}

// ------------------------------------------------------------------ WP41. FX & DCI
// A DCI = a deposit plus an FX option the client sells: higher yield, but the money may come back in the other
// currency at the strike. Pair X = units of the second currency per unit of the first.
const DCI_PAIRS = [['USDMYR', 'USD', 'MYR'], ['SGDMYR', 'SGD', 'MYR'], ['USDSGD', 'USD', 'SGD'], ['AUDUSD', 'AUD', 'USD'], ['AUDSGD', 'AUD', 'SGD'],
  ['EURUSD', 'EUR', 'USD'], ['GBPUSD', 'GBP', 'USD'], ['USDJPY', 'USD', 'JPY'], ['XAUUSD', 'XAU', 'USD']];
const REER_OF = { MYR: 'REER_MYR', SGD: 'REER_SGD', USD: 'REER_USD', EUR: 'REER_EUR', JPY: 'REER_JPY', GBP: 'REER_GBP', AUD: 'REER_AUD' };
const dciCache = {};
function dciSeries(id) {
  if (dciCache[id]) return dciCache[id];
  let s = null;
  if (id === 'SGDMYR' && has('USDMYR', 'USDSGD')) s = combine(S.USDMYR, S.USDSGD, (a, b) => a / b, { label: 'SGD/MYR' }, 4 * DAY);
  else if (id === 'AUDSGD' && has('AUDUSD', 'USDSGD')) s = combine(S.AUDUSD, S.USDSGD, (a, b) => a * b, { label: 'AUD/SGD' }, 4 * DAY);
  else if (id === 'XAUUSD' && has('GOLD')) s = { ...S.GOLD, label: 'Gold (XAU/USD)' };
  else if (has(id)) s = S[id];
  if (s) s.id = s.id || id;
  return (dciCache[id] = s);
}
function dciVol(id, days) {   // implied where a currency ETF or gold option exists, else realised × 1.1
  const fx = SPD.fx && SPD.fx[id], M = SPD._meta;
  if (fx) { const i = M.tenors.findIndex(t => t >= days); return { v: fx.atm[Math.max(0, i)], est: false }; }
  if (id === 'XAUUSD' && spU('GOLD')) return { v: spVol(spU('GOLD'), days, 1), est: false };
  const s = dciSeries(id); if (!s) return null;
  if (!fxRvCache['dci' + id]) { const tmp = S['__dci']; S['__dci'] = s; fxRvCache['dci' + id] = fxRv('__dci'); delete fxRvCache['__dci63']; if (tmp) S['__dci'] = tmp; else delete S['__dci']; }
  const rv = fxRvCache['dci' + id]; return rv ? { v: rv.v / 100 * 1.1, est: true, pct: rv.pct } : null;
}
function dciQuote(row, holdFirst, dist, days) {
  const [id, a, b] = row, s = dciSeries(id); if (!s) return null;
  const X0 = asOf(s, state.latest).v, T = days / 365, vol = dciVol(id, days); if (!vol) return null;
  const ra = a === 'XAU' ? 0 : rateFor(a, T).r, rb = rateFor(b, T).r, m = state.spMargin / 100;
  if (holdFirst) { const K = X0 * (1 - dist / 100), prem = SPM.bs('P', X0, K, T, rb, ra, vol.v) / K; return { y: (ra + prem / T - m) * 100, base: ra * 100, K, vol, X0 }; }
  const K = X0 * (1 + dist / 100), prem = SPM.bs('C', X0, K, T, rb, ra, vol.v) / K; return { y: (rb + prem / T - m) * 100, base: rb * 100, K, vol, X0 };
}
function dciHist(id, holdFirst, dist, days) {   // share of past windows (10 years) in which the client would have been converted
  const s = dciSeries(id); if (!s) return null; const from = addMonths(state.latest, -120); let n = 0, hit = 0;
  for (let i = 0; i < s.t.length; i++) { if (s.t[i] < from) continue; const e = asOf(s, s.t[i] + days * DAY); if (!e || e.t <= s.t[i] || e.t > state.latest) continue; n++; const r = e.v / s.v[i] - 1; if (holdFirst ? r <= -dist / 100 : r >= dist / 100) hit++; }
  return n > 100 ? hit / n * 100 : null;
}
function dciTrend(s) { const n = s.v.length; if (n < 200) return null; const ma = k => s.v.slice(n - k).reduce((x, y) => x + y, 0) / k; return ma(50) > ma(200); }
state.dciSel = 'USDMYR'; state.dciHold = 'first'; state.dciView = 'yield';
function renderDciTable(c) {
  const b = htmlBody(c); if (!SPD || !SPD.under) { b.append(el('div', { class: 'empty', text: 'Loading…' })); return; }
  const heads = ['Pair', 'You hold', 'Spot', 'Rate gap', 'Vol', '2 weeks, 1% away', '1 month, 1% away', 'Converted (1M, history)', 'Other ccy value', 'Trend'];
  const tb = el('tbody'), csv = [heads];
  for (const row of DCI_PAIRS) for (const hf of [true, false]) {
    const [id, a, bq] = row, s = dciSeries(id); if (!s) continue;
    if (row[1] === 'XAU' && hf) continue;   // gold: the client holds dollars and may be converted into gold
    const q2 = dciQuote(row, hf, 1, 14), q1 = dciQuote(row, hf, 1, 30); if (!q1) continue;
    const hold = hf ? a : bq, other = hf ? bq : a, gap = (hf ? (a === 'XAU' ? 0 : rateFor(a, 0.1).r) - rateFor(bq, 0.1).r : rateFor(bq, 0.1).r - (a === 'XAU' ? 0 : rateFor(a, 0.1).r)) * 100;
    const conv = dciHist(id, hf, 1, 30), reer = REER_OF[other] ? spPct(REER_OF[other]) : null, up = dciTrend(s);
    tb.append(el('tr', { class: 'row' + (id === state.dciSel && (hf ? 'first' : 'second') === state.dciHold ? ' sel' : ''), style: 'cursor:pointer', onclick: () => { state.dciSel = id; state.dciHold = hf ? 'first' : 'second'; ['dci_table', 'dci_grid', 'dci_hist'].forEach(k => cards[k].render()); } },
      el('td', { class: 'l', text: s.label || id }), el('td', { class: 'l', text: `${hold} → may get ${other}` }), el('td', { class: 'num', text: fmtNum(q1.X0, q1.X0 > 100 ? 1 : 4) }),
      el('td', { class: 'num', text: sign(gap) + fmtNum(Math.abs(gap), 2) }), el('td', { class: 'num' + (q1.vol.est ? ' muted' : ''), text: pc1(q1.vol.v * 100) + (q1.vol.est ? ' est.' : '') }),
      el('td', { class: 'num strong', text: q2 ? pc1(q2.y) : '–' }), el('td', { class: 'num strong', text: pc1(q1.y) }), el('td', { class: 'num', text: conv != null ? fmtNum(conv, 0) + '%' : '–' }),
      el('td', { class: 'num', text: reer != null ? ordF(reer) + ' pct' : '–', title: reer != null ? `${other} real effective exchange rate, percentile of 10 years (low = cheap)` : '' }),
      el('td', { class: 'num ' + (up == null ? '' : (up === hf) ? 'up' : 'dn'), text: up == null ? '–' : `${(up === hf) ? '▲' : '▼'} ${hold}` })));
    csv.push([s.label || id, hold, q1.X0, gap, q1.vol.v, q2 && q2.y, q1.y, conv, reer, up]);
  }
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table' }, el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i < 2 ? 'l' : '' })))), tb)));
  capRows(tb, 'dci_table', 14);
  c.csv = csv;
  setNote(c, `Indicative yield a year for a strike 1% away from spot, after a ${fmtNum(state.spMargin, 1)}% issuer margin: the deposit rate of the currency held plus the option premium. Converted = how often, over the last 10 years, the pair moved 1% the wrong way within a month: that is how often the client would have received the other currency. Other ccy value = that currency's real effective rate percentile (low = cheap, so conversion hurts less). Vol: implied from currency and gold options where listed, otherwise realised × 1.1 (est.). Ringgit pairs are priced onshore differently. Rates from FRED where available (MYR, SGD: Bank Negara and MAS). Click a row for the strike grid.`);
  setSource(c, 'Yahoo Finance (FX, gold); Cboe (options on FXE, FXY, FXA, FXB, GLD); FRED, Bank Negara, MAS (rates); BIS via FRED (REER); model: Garman-Kohlhagen');
}
function renderDciGrid(c) {
  const b = htmlBody(c), row = DCI_PAIRS.find(r => r[0] === state.dciSel), hf = state.dciHold === 'first'; if (!row || !SPD || !SPD.under) { b.append(el('div', { class: 'empty', text: 'Pick a pair.' })); return; }
  const s = dciSeries(row[0]), hold = hf ? row[1] : row[2], other = hf ? row[2] : row[1];
  c.titleEl.textContent = `${s ? s.label || row[0] : row[0]}: hold ${hold}`;
  const ds = [0.5, 1, 1.5, 2, 3], tn = [[7, '1 week'], [14, '2 weeks'], [30, '1 month'], [91, '3 months']], y = state.dciView === 'yield';
  const tb = el('tbody');
  for (const d of ds) tb.append(el('tr', { class: 'row' }, el('td', { class: 'l', text: `${d}% away` }), ...tn.map(([days]) => { const v = y ? dciQuote(row, hf, d, days) : dciHist(row[0], hf, d, days); return el('td', { class: 'num', text: v == null ? '–' : y ? pc1(v.y) : fmtNum(v, 0) + '%' }); })));
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table' }, el('thead', {}, el('tr', {}, el('th', { class: 'l', text: 'Strike' }), ...tn.map(([, l]) => el('th', { text: l })))), tb)));
  setNote(c, y ? `Yield a year if the client holds ${hold} and accepts being converted into ${other} at a strike this far from spot (${hf ? 'if ' + hold + ' weakens' : 'if ' + other + ' weakens'}). Closer strikes and longer tenors pay more because conversion is likelier. After margin; indicative.`
    : `How often in the last 10 years the pair moved at least this far against the ${hold} holder within the tenor: the historical chance of being converted.`);
  setSource(c, y ? 'Model: Garman-Kohlhagen with the volatility shown in the table' : 'Yahoo Finance daily FX; calculated');
}
function renderDciHist(c) {
  const row = DCI_PAIRS.find(r => r[0] === state.dciSel), hf = state.dciHold === 'first', s = row && dciSeries(row[0]); if (!s) return setEmpty(c, 'Pick a pair.');
  const q = dciQuote(row, hf, 1, 30), m = { t: [], v: [] }; for (let i = 199; i < s.v.length; i++) { let a = 0; for (let k = i - 199; k <= i; k++) a += s.v[k]; m.t.push(s.t[i]); m.v.push(a / 200); }
  drawLines(c, [{ name: s.label || row[0], data: pts(s, state.from, state.to) }, { name: '200-day average', data: pts(m, state.from, state.to), extra: { lineStyle: { width: 1.5, type: 'dashed', color: col(1) } } }],
    { fmt: v => fmtNum(v, v > 100 ? 1 : 4), axisFmt: v => fmtNum(v, v > 100 ? 0 : 2), endLabels: false, hlines: q ? [{ y: q.K, label: '1-month strike, 1% away' }] : [] });
  setNote(c, `The client must be content to end up with ${hf ? row[2] : row[1]} at the strike line: that is the outcome being paid for. ${dciTrend(s) == null ? '' : `The pair is ${dciTrend(s) ? 'above' : 'below'} its 200-day average.`}`);
  setSource(c, 'Yahoo Finance');
}
SUBTABS.sp.push(['FX & DCI', ['dci_table', 'dci_grid', 'dci_hist']]);
TILE_SETS.sp['FX & DCI'] = ['USD 2Y yield', 'Index volatility', 'Single-stock volatility', 'Implied correlation', 'Skew'];
function buildSPDci() {
  const g = $('#spGrid');
  makeCard(g, { key: 'dci_table', title: 'Dual currency investments: yields', wide: true, range: false, render: renderDciTable });
  makeCard(g, { key: 'dci_grid', title: 'DCI strike grid', range: false, seg: { key: 'dciView', options: [['yield', 'Yield'], ['hist', 'Converted (history)']] }, render: renderDciGrid });
  makeCard(g, { key: 'dci_hist', title: 'The pair and the strike', defaultRange: '1Y', render: renderDciHist });
  for (const k of ['dci_table', 'dci_grid']) { const r = cards[k].root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
}

// ------------------------------------------------------------------ WP42. Protection & rates
function renderPpBudget(c) {
  const b = htmlBody(c); if (!SPD || !SPD.under) { b.append(el('div', { class: 'empty', text: 'Loading…' })); return; }
  const m = state.spMargin / 100, heads = ['Currency', 'Tenor', 'Zero-coupon price', 'Budget, 100% back', 'Budget, 95% back', 'S&P 500', 'Gold', 'Emerging markets'];
  const under = ['SPX', 'GOLD', 'EEM'].map(spU), tb = el('tbody'), csv = [heads];
  for (const ccy of ['USD', 'SGD', 'MYR', 'AUD']) for (const yrs of [1, 2, 3, 5]) {
    const rr = rateFor(ccy, yrs), DF = Math.exp(-rr.r * yrs), b100 = 1 - m * yrs - DF, b95 = 1 - m * yrs - 0.95 * DF;
    const part = x => { if (!x || !x.surf) return null; const v = spVol(x, yrs * 365, 1), C = SPM.bs('C', 1, 1, yrs, rr.r, (x.dy || 0) / 100, v); return b100 > 0 ? b100 / C * 100 : 0; };
    const ps = under.map(part);
    tb.append(el('tr', { class: 'row', title: `Rates: ${rr.src}` }, el('td', { class: 'l', text: ccy }), el('td', { class: 'l', text: yrs + (yrs > 1 ? ' years' : ' year') }),
      el('td', { class: 'num', text: fmtNum(DF * 100, 1) }), el('td', { class: 'num strong', text: pc1(b100 * 100) }), el('td', { class: 'num', text: pc1(b95 * 100) }),
      ...ps.map(p => el('td', { class: 'num', text: p == null ? '–' : fmtNum(Math.max(p, 0), 0) + '%' }))));
    csv.push([ccy, yrs, DF * 100, b100 * 100, b95 * 100, ...ps]);
  }
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table' }, el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i < 2 ? 'l' : '' })))), tb)));
  c.csv = csv;
  setNote(c, `Participation = share of the index's rise the client gets with 100% of capital back at maturity: the money left after buying the zero-coupon bond and paying a ${fmtNum(state.spMargin, 1)}% a year margin, spent on an at-the-money call. Higher rates and lower volatility buy more upside; low-rate currencies (SGD) buy little. Calls priced from listed options on SPY, GLD and EEM without currency hedging effects. Rates: FRED (USD, AUD), MAS (SGD), Bank Negara (MYR; no long MYR rates, so the 12-month rate is held flat). ${SP_LBL}`);
  setSource(c, 'FRED, MAS, Bank Negara (rates); Cboe (option prices); model');
}
function renderPpMap(c) {
  const y = has('UST3Y') ? 'UST3Y' : 'UST2Y'; if (!has(y, 'SP_VIX1Y')) return setEmpty(c, 'Waiting for data.');
  const m = state.spMargin / 100, bud = { t: S[y].t, v: S[y].v.map(v => (1 - 3 * m - Math.exp(-v / 100 * 3)) * 100) };
  drawPair(c, { name: `3-year USD option budget, % of notional (${y === 'UST3Y' ? '3Y' : '2Y'} Treasury)`, data: pts(bud, state.from, state.to) }, { name: '1-year S&P 500 implied vol (VIX1Y)', data: pts(S.SP_VIX1Y, state.from, state.to) },
    { fmtA: v => fmtNum(v, 1) + '%', fmtB: v => fmtNum(v, 1), axisA: v => fmtNum(v, 0) + '%', axisB: v => fmtNum(v, 0) });
  const a = asOf(bud, state.latest), q = pctRank(bud, state.latest, 10);
  setNote(c, `Today's budget: ${a ? pc1(a.v) : '–'} of notional for a 3-year 100%-protected note (${q ? ordF(q.p) : '–'} percentile of 10 years). Participation is best when the budget (rates) is high and volatility is low: high budget with low volatility = a good time for protected notes.`);
  setSource(c, 'FRED (Treasury yields); Cboe (VIX1Y); calculated');
}
const RA_REFS = [['UST3M', 'US 3-month T-bill', 0.5], ['UST10Y', 'US 10-year Treasury', 0.5], ['USDMYR', 'USD/MYR', 3], ['MY_KLIBOR_3M', 'Malaysia 3-month KLIBOR', 0.25], ['SORA3M', 'Singapore 3M compounded SORA', 0.5]];
state.raRef = 'UST10Y'; state.raBand = {};
function renderRaRange(c) {
  const ref = RA_REFS.find(r => r[0] === state.raRef) || RA_REFS[0], id = ref[0]; if (!has(id)) return setEmpty(c, 'Waiting for data.');
  const s = S[id], now = asOf(s, state.latest).v, fx = id === 'USDMYR', w = ref[2];
  const band = state.raBand[id] || (state.raBand[id] = fx ? [+(now * (1 - w / 100)).toFixed(3), +(now * (1 + w / 100)).toFixed(3)] : [+(now - w).toFixed(2), +(now + w).toFixed(2)]);
  const ctl = (i) => { const inp = el('input', { type: 'number', class: 'sp-num', value: band[i], step: fx ? 0.01 : 0.05, style: 'width:80px' }); inp.addEventListener('change', () => { band[i] = +inp.value; c.render(); }); return inp; };
  c.subEl.replaceChildren(el('span', { class: 'muted small', text: 'Range: ' }), ctl(0), el('span', { text: ' to ' }), ctl(1), el('span', { class: 'muted small', text: ` · now ${fmtNum(now, fx ? 4 : 2)}${fx ? '' : '%'}` }));
  const inside = { t: [], v: [] }; let lo = 0, cnt = 0; const win = 365 * DAY;
  for (let i = 0; i < s.t.length; i++) { cnt += s.v[i] >= band[0] && s.v[i] <= band[1] ? 1 : 0; while (s.t[lo] < s.t[i] - win) { cnt -= s.v[lo] >= band[0] && s.v[lo] <= band[1] ? 1 : 0; lo++; } if (s.t[i] - s.t[0] >= win) { inside.t.push(s.t[i]); inside.v.push(cnt / (i - lo + 1) * 100); } }
  drawPair(c, { name: `${ref[1]}`, data: pts(s, state.from, state.to) }, { name: 'Share of days inside the range over the past year, %', data: pts(inside, state.from, state.to) },
    { fmtA: v => fmtNum(v, fx ? 4 : 2), fmtB: v => fmtNum(v, 0) + '%', axisA: v => fmtNum(v, fx ? 2 : 1), axisB: v => fmtNum(v, 0) + '%' });
  const a = inside.v.length ? inside.v[inside.v.length - 1] : null, med = spMed(inside.v.slice(-2520));
  setNote(c, `A range accrual pays its coupon only for days the reference stays inside the range. Over the last year it was inside ${a != null ? fmtNum(a, 0) + '%' : '–'} of days (median over 10 years: ${med != null ? fmtNum(med, 0) + '%' : '–'}). Set the range to the note's terms; a coupon of c a year pays c × that share.`);
  setSource(c, srcOf([id]) + '; calculated');
}
function renderRaCurve(c) {
  if (!has('UST10Y', 'UST2Y', 'UST30Y')) return setEmpty(c, 'Waiting for data.');
  const s1 = combine(S.UST10Y, S.UST2Y, (a, b) => (a - b) * 100, { label: '2s10s' }, 5 * DAY), s2 = combine(S.UST30Y, S.UST10Y, (a, b) => (a - b) * 100, { label: '10s30s' }, 5 * DAY);
  drawLines(c, [{ name: 'US 2s10s, bp', data: pts(s1, state.from, state.to) }, { name: 'US 10s30s, bp', data: pts(s2, state.from, state.to) }], { fmt: v => fmtNum(v, 0) + 'bp', axisFmt: v => fmtNum(v, 0), zero: true });
  const p1 = pctRank(s1, state.latest, 10), p2 = pctRank(s2, state.latest, 10);
  setNote(c, `2s10s ${p1 ? fmtNum(p1.v, 0) + 'bp (' + ordF(p1.p) + ' percentile)' : '–'}; 10s30s ${p2 ? fmtNum(p2.v, 0) + 'bp (' + ordF(p2.p) + ')' : '–'}. A flat curve makes steepener notes cheap to enter; a callable note is likelier to be called when long rates fall.`);
  setSource(c, 'FRED (Treasury yields); calculated');
}
SUBTABS.sp.push(['Protection & rates', ['#sa_sp_rates', 'pp_budget', 'pp_map', 'ra_range', 'ra_curve']]);
TILE_SETS.sp['Protection & rates'] = ['USD 2Y yield', 'Index volatility', 'Skew', 'Implied correlation', 'Single-stock volatility'];
function buildSPProt() {
  const g = $('#spGrid');
  makeCard(g, { key: 'pp_budget', title: 'Capital protection: what it buys', wide: true, range: false, render: renderPpBudget });
  makeCard(g, { key: 'pp_map', title: 'Protection budget vs volatility', defaultRange: '10Y', render: renderPpMap });
  makeCard(g, { key: 'ra_range', title: 'Range accrual: days in range', defaultRange: '10Y', seg: { key: 'raRef', select: true, label: 'Reference', options: RA_REFS.map(r => [r[0], r[1]]) }, render: renderRaRange });
  makeCard(g, { key: 'ra_curve', title: 'US curve: steepener and callables', wide: true, defaultRange: '10Y', render: renderRaCurve });
  const r = cards.pp_budget.root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true;
  seeAlso('sa_sp_rates', g, [['Fixed Income → Curves', 'fixed', 'Curves'], ['Central banks', 'cbwatch', 'Policy monitor'], ['Income menu', 'fixed', 'Income menu']]);
}

// ------------------------------------------------------------------ WP43. My notes: the owner's live notes, in this browser only
const NOTES_KEY = 'sd-notes-v1';
function nbLoad() { try { const j = JSON.parse(pstore().getItem(NOTES_KEY) || '[]'); return Array.isArray(j) ? j : []; } catch (e) { return []; } }
function nbSave(L) { try { pstore().setItem(NOTES_KEY, JSON.stringify(L)); } catch (e) {} }
function nbSeries(id) {   // daily where the dashboard has it (indices, ticker list), weekly history otherwise
  if (has(id)) return S[id];
  const t = typeof tickId === 'function' ? tickId(id) : null; if (t && has(t)) return S[t];
  return SPH && SPH[id] ? SPH[id] : null;
}
function nbObsDates(n) {   // observation dates from the trade date (monthly or quarterly) to maturity
  const out = [], t0 = Date.parse(n.trade), t1 = Date.parse(n.maturity), step = +n.freq || 1;
  for (let k = step; ; k += step) { const t = addMonths(t0, k); if (t > t1 + 3 * DAY) break; out.push(t); }
  if (!out.length || Math.abs(out[out.length - 1] - t1) > 5 * DAY) out.push(t1);
  return out;
}
// a note whose call level steps down (Design plan 14): the call level in % on each observation date, null where it cannot call
const nbSteps = n => +n.step > 0 || +n.from > 1;
function nbLevels(n, dates) {
  if (!+n.ac) return dates.map(() => null); if (!nbSteps(n)) return dates.map(() => +n.ac);
  return SPM.koSchedule({ first: +n.ac / 100, step: (+n.step || 0) / 100, nObs: dates.length, from: Math.max(1, Math.ceil((+n.from || 1) / (+n.freq || 1))) }).map(x => x == null ? null : Math.round(x * 1e6) / 1e4);
}
function nbStatus(n) {
  const today = state.latest, lv = n.ids.map((id, i) => { const s = nbSeries(id), a = s && asOf(s, today); const init = +n.init[i] || (s && asOf(s, Date.parse(n.trade)) ? asOf(s, Date.parse(n.trade)).v : null);
    let lo = Infinity; if (s && init) for (let j = idxLE(s, Date.parse(n.trade)) + 1; j < s.t.length && s.t[j] <= today; j++) lo = Math.min(lo, s.v[j]);
    return a && init ? { id, now: a.v / init * 100, low: lo < Infinity ? lo / init * 100 : a.v / init * 100, init } : null; });
  if (lv.some(x => !x)) return { err: 'No price for one of the underlyings.' };
  const worst = lv.reduce((a, b) => (b.now < a.now ? b : a)), lowest = Math.min(...lv.map(x => x.low));
  const ki = +n.ki, cb = +n.cb, strike = +n.strike || 100;
  const knocked = n.kiType === 'daily' ? lowest < ki : false;
  const dates = nbObsDates(n), acs = nbLevels(n, dates), iN = dates.findIndex(t => t > today), next = iN < 0 ? undefined : dates[iN], ac = iN < 0 ? +n.ac : acs[iN] || 0, daysTo = next ? (next - today) / DAY : null, matured = Date.parse(n.maturity) <= today;
  // a stepping-down note: was the worst share at or above the level on a date already past (not the last)? By the closes the dashboard has
  let called = null;
  if (nbSteps(n)) for (let i = 0; i < dates.length - 1 && dates[i] <= today && !called; i++) {
    const w = Math.min(...n.ids.map((id, k) => { const a = asOf(nbSeries(id), dates[i]); return a ? a.v / lv[k].init * 100 : -Infinity; })); if (acs[i] != null && w >= acs[i]) called = { t: dates[i], w, ac: acs[i] };
  }
  if (called) return { lv, worst, toKi: null, toStrike: null, toAc: null, next: null, st: 'Called early', value: 100, knocked: false, called };
  let st = 'On track';
  if (matured) st = 'Matured';
  else if (knocked) st = 'Knocked in';
  else if (worst.now < ki) st = 'Below knock-in';
  else if (worst.now < ki * 1.1) st = 'Near knock-in';
  else if (ac && worst.now >= ac && daysTo != null && daysTo <= 30) st = 'Likely to call';
  else if (cb && worst.now < cb) st = 'Coupon at risk';
  const hitNow = knocked || worst.now < ki, value = hitNow && worst.now < strike ? worst.now / strike * 100 : 100;
  return { lv, worst, toKi: worst.now - ki, toStrike: worst.now - strike, toAc: ac ? worst.now - ac : null, next, st, value, knocked, acNext: ac || null };
}
const NB_TONE = { 'Knocked in': '--critical', 'Below knock-in': '--critical', 'Near knock-in': '--serious', 'Coupon at risk': '--warning', 'Likely to call': '--good', 'On track': '--muted', Matured: '--muted', 'Called early': '--good' };
state.nbSel = null; state.nbEdit = null;
function renderNbTable(c) {
  if (typeof vaultLockedCard === 'function' && vaultLockedCard(c)) return;
  const b = htmlBody(c), L = nbLoad();
  if (!L.length) { b.append(el('div', { class: 'empty', text: 'No notes yet. Add one with the form: it stays in this browser only.' })); return; }
  if (!SPH) { loadSPH().then(() => c.render()); b.append(el('div', { class: 'empty', text: 'Loading prices…' })); return; }
  const heads = ['Note', 'Worst underlying', 'Level', 'To knock-in', 'To strike', 'To autocall', 'Next date', 'Status', 'Worth today', ''];
  const rows = L.map(n => ({ n, s: nbStatus(n) })).sort((a, b) => (a.s.toKi ?? 999) - (b.s.toKi ?? 999)), tb = el('tbody'), csv = [heads.slice(0, 9)];
  const pt = v => v == null ? '–' : sign(v) + fmtNum(Math.abs(v), 1) + ' pts';
  for (const { n, s } of rows) {
    if (s.err) { tb.append(el('tr', { class: 'row' }, el('td', { class: 'l', text: n.label }), el('td', { colspan: 9, class: 'l muted', text: s.err }))); continue; }
    tb.append(el('tr', { class: 'row' + (state.nbSel === n.id ? ' sel' : ''), style: 'cursor:pointer', onclick: () => { state.nbSel = n.id; ['nb_table', 'nb_chart'].forEach(k => cards[k].render()); } },
      el('td', { class: 'l', text: n.label, title: `${(SP_KINDS.find(k => k[0] === n.kind) || [, n.kind])[1]} · ${n.ids.join(', ')} · ${n.trade} to ${n.maturity}` }), el('td', { class: 'l', text: SP_TINY(s.worst.id) }),
      el('td', { class: 'num', text: fmtNum(s.worst.now, 1) + '%' }), el('td', { class: 'num ' + (s.toKi != null && s.toKi < 10 ? 'dn' : ''), text: pt(s.toKi) }), el('td', { class: 'num', text: pt(s.toStrike) }),
      el('td', { class: 'num', text: pt(s.toAc), title: s.acNext ? `Against the call level of the next date: ${fmtNum(s.acNext, 2).replace(/\.?0+$/, '')}%` : '' }), el('td', { class: 'num', text: s.next ? dShort(s.next) : '–' }),
      el('td', { class: 'l', title: s.called ? `At ${fmtNum(s.called.w, 1)}% on ${nice(s.called.t)} the worst share was at or above the call level of ${fmtNum(s.called.ac, 2).replace(/\.?0+$/, '')}%, by the closes on this dashboard` : '' }, el('span', { class: 'qdot', style: `background:${tok(NB_TONE[s.st])}` }), s.st), el('td', { class: 'num', text: fmtNum(s.value * (1 - (+n.comm || 0) / 100), 0) + '%', title: +n.comm ? `Per 100 the client paid, after the ${n.comm}% upfront commission (${fmtNum(s.value, 0)}% of the note)` : 'Per 100 of the note' }),
      el('td', {}, el('button', { type: 'button', class: 'ghost', text: 'Edit', onclick: e => { e.stopPropagation(); state.nbEdit = n.id; cards.nb_form.render(); } }))));
    csv.push([n.label, s.worst.id, s.worst.now, s.toKi, s.toStrike, s.toAc, s.next ? iso(s.next) : '', s.st, +(s.value * (1 - (+n.comm || 0) / 100)).toFixed(2)]);
  }
  b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table' }, el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i < 2 || i === 7 ? 'l' : '' })))), tb)));
  c.csv = csv;
  setNote(c, 'Sorted by distance to knock-in (closest first). “To autocall” is against the call level of the next date; a note whose level steps down reads “Called early” once the worst share closed at or above the level on a past date. Levels are against the initial fixing; "Worth today" = the principal if the note matured now (coupons not included), per 100 the client paid (after any upfront commission). Daily knock-ins use daily closes where the dashboard has them, weekly otherwise. Stored in this browser only; include them in the Idea log export to move them.');
  setSource(c, 'Yahoo Finance prices; your note terms');
}
function renderNbChart(c) {
  if (typeof vaultLockedCard === 'function' && vaultLockedCard(c)) return;
  const L = nbLoad(), n = L.find(x => x.id === state.nbSel) || L[0]; if (!n) return setEmpty(c, 'Add a note to see its chart.');
  if (!SPH) { loadSPH().then(() => c.render()); return setEmpty(c, 'Loading prices…'); }
  const t0 = Date.parse(n.trade), list = n.ids.map((id, i) => { const s = nbSeries(id); const init = +n.init[i] || (s && asOf(s, t0) ? asOf(s, t0).v : null); return s && init ? { name: SP_SHORT(id), data: pts(s, t0, state.latest).map(([t, v]) => [t, v / init * 100]) } : null; }).filter(Boolean);
  if (!list.length) return setEmpty(c, 'No prices for these underlyings.');
  c.titleEl.textContent = `${n.label}: against its barriers`;
  const hl = [{ y: +n.ki, label: `knock-in ${n.ki}%` }]; if (+n.ac && !nbSteps(n)) hl.push({ y: +n.ac, label: `autocall ${n.ac}%` });
  if (+n.ac && nbSteps(n)) { const d = nbObsDates(n), a = nbLevels(n, d), st = []; d.forEach((t, i) => { if (a[i] != null) st.push([i ? d[i - 1] : t0, a[i]], [t, a[i]]); });   // the staircase to maturity, past the last price
    list.push({ name: 'Call level', data: st, color: tok('--good'), extra: { sampling: undefined, lineStyle: { type: 'dashed', width: 1.5 } } }); } if (+n.cb && +n.cb !== +n.ki) hl.push({ y: +n.cb, label: `coupon barrier ${n.cb}%` });
  const keep = [state.from, state.to]; state.from = t0; state.to = nbSteps(n) && +n.ac ? Math.max(state.latest, Date.parse(n.maturity)) : state.latest;
  drawLines(c, list, { fmt: v => fmtNum(v, 1) + '%', axisFmt: v => fmtNum(v, 0) + '%', hlines: hl, endLabels: !nbSteps(n) && list.length < 4 });
  [state.from, state.to] = keep;
  setNote(c, `Each underlying as % of its initial fixing on ${n.trade}. The note's outcome follows the lowest line${nbSteps(n) ? '; the dashed line is the call level of each date to maturity' : ''}.`);
  setSource(c, 'Yahoo Finance');
}
function renderNbForm(c) {
  if (typeof vaultLockedCard === 'function' && vaultLockedCard(c)) return;
  const b = htmlBody(c); if (!SPD || !SPD.under) { b.append(el('div', { class: 'empty', text: 'Loading…' })); return; }
  const L = nbLoad(), ed = L.find(x => x.id === state.nbEdit);
  const n = ed ? { ...ed, ids: [...ed.ids, '', '', '', ''].slice(0, 4), init: [...(ed.init || []), '', '', '', ''].slice(0, 4) } : { id: '', label: '', kind: 'fcn', ids: ['', '', '', ''], init: ['', '', '', ''], trade: iso(state.latest), maturity: iso(addMonths(state.latest, 12)), strike: 100, ki: 70, kiType: 'maturity', ac: 100, freq: 1, coupon: 8, cb: 70 };
  c.titleEl.textContent = ed ? 'Edit note' : 'Add a note';
  const U = spUnderOpts(), inp = (k, type = 'text', attrs = {}) => { const i = el('input', { type, value: n[k] ?? '', class: 'sp-num', ...attrs }); i.addEventListener('change', () => { n[k] = type === 'number' ? +i.value : i.value; }); return i; };
  const sel = (k, opts) => { const s = el('select', { class: 'mini-select' }); for (const [v, l] of opts) s.append(el('option', { value: v, text: l })); s.value = String(n[k]); s.addEventListener('change', () => { n[k] = s.value; }); return s; };
  const und = [0, 1, 2, 3].map(i => { const s = el('select', { class: 'mini-select' }); for (const [v, l] of [['', '–'], ...U]) s.append(el('option', { value: v, text: l })); s.value = n.ids[i] || ''; s.addEventListener('change', () => { n.ids[i] = s.value; }); return s; });
  const ini = [0, 1, 2, 3].map(i => { const x = el('input', { type: 'number', class: 'sp-num', value: n.init[i] || '', placeholder: 'auto', step: 'any' }); x.addEventListener('change', () => { n.init[i] = x.value; }); return x; });
  b.append(el('p', { class: 'small', style: `color:${tok('--critical')}`, text: 'This site is public code; notes stay on this device only. Do not enter client names.' }),
    el('div', { class: 'sp-form' }, spField('Label (no client names)', inp('label')), spField('Structure', sel('kind', SP_KINDS.filter(k => !['pp', 'shark', 'acc'].includes(k[0])))),
      spField('Underlyings (worst of)', el('div', { class: 'sp-und' }, ...und)), spField('Initial levels (blank = close on trade date)', el('div', { class: 'sp-und' }, ...ini)),
      spField('Trade date', inp('trade', 'date')), spField('Maturity', inp('maturity', 'date')), spField('Strike, %', inp('strike', 'number', { step: 'any' })), spField('Knock-in, %', inp('ki', 'number', { step: 'any' })),
      spField('Knock-in watched', sel('kiType', [['maturity', 'at maturity only'], ['daily', 'every day']])), spField('Autocall level, % (0 = none)', inp('ac', 'number')), spField('Autocall steps down each date by, points', inp('step', 'number', { step: 'any', min: 0, placeholder: '0' })), spField('First date that can call, month', inp('from', 'number', { min: 1, placeholder: '1' })),
      spField('Observation', sel('freq', [[1, 'monthly'], [3, 'quarterly']])), spField('Coupon, % a year', inp('coupon', 'number')), spField('Coupon barrier, % (0 = always paid)', inp('cb', 'number')),
      spField('Upfront commission, %', inp('comm', 'number', { step: 0.25, min: 0, max: 10, placeholder: '0' }))),
    el('div', { class: 'sp-presets' },
      el('button', { type: 'button', class: 'primary', text: ed ? 'Save changes' : 'Add note', onclick: () => {
        n.ids = n.ids.filter(Boolean); if (!n.label || !n.ids.length) { alert('Give the note a label and at least one underlying.'); return; }
        n.init = n.init.slice(0, n.ids.length).map(v => v === '' || v == null ? '' : +v);
        const all = nbLoad(); if (ed) { const i = all.findIndex(x => x.id === ed.id); all[i] = n; } else { n.id = 'n' + Date.now().toString(36); all.push(n); }
        nbSave(all); state.nbEdit = null; state.nbSel = n.id; ['nb_table', 'nb_chart', 'nb_form'].forEach(k => cards[k].render()); } }),
      ed ? el('button', { type: 'button', class: 'ghost', text: 'Delete', onclick: () => { if (!window.confirm(`Delete "${ed.label}"?`)) return; nbSave(nbLoad().filter(x => x.id !== ed.id)); state.nbEdit = null; ['nb_table', 'nb_chart', 'nb_form'].forEach(k => cards[k].render()); } }) : '',
      ed ? el('button', { type: 'button', class: 'ghost', text: 'Cancel', onclick: () => { state.nbEdit = null; c.render(); } }) : ''));
  setNote(c, 'Enter the note’s terms from its term sheet. Levels are tracked against the initial fixing; daily knock-ins use daily closes where available.');
}
// "What changed" lines for the Strategist View (never in the printed brief)
function spNoteAlerts() {
  const out = []; if (!SPH && nbLoad().length) { loadSPH(); return out; }
  for (const n of nbLoad()) { let s; try { s = nbStatus(n); } catch (e) { continue; } if (!s || s.err || s.st === 'Matured') continue;
    if (s.called) { if (state.latest - s.called.t <= 10 * DAY) out.push([3, `Note “${n.label}”: the worst share was at or above the call level on ${dShort(s.called.t)}, so it should have been called early.`]); continue; }   // a note that cannot be read is skipped
    if (s.knocked) out.push([1, `Note “${n.label}”: ${SP_TINY(s.worst.id)} is through the knock-in (${fmtNum(s.worst.now, 1)}% of initial).`]);
    else if (s.st === 'Below knock-in') out.push([1, `Note “${n.label}”: ${SP_TINY(s.worst.id)} is below the knock-in at ${n.ki}% (${fmtNum(s.worst.now, 1)}% of initial; checked at maturity, ${dShort(Date.parse(n.maturity))}).`]);
    else if (s.toKi < 10) out.push([1, `Note “${n.label}”: ${SP_TINY(s.worst.id)} is within ${fmtNum(s.toKi, 1)} points of the knock-in at ${n.ki}%.`]);
    else if (s.st === 'Likely to call') out.push([3, `Note “${n.label}” is above its autocall level ahead of ${dShort(s.next)}: likely to be called.`]); }
  return out;
}
SUBTABS.sp.push(['My notes', ['nb_table', 'nb_chart', 'nb_form']]);
TILE_SETS.sp['My notes'] = ['Index volatility', 'Single-stock volatility', 'Implied correlation', 'Skew', 'USD 2Y yield'];
function buildSPNotes() {
  const g = $('#spGrid');
  makeCard(g, { key: 'nb_table', title: 'My notes', wide: true, range: false, render: renderNbTable });
  makeCard(g, { key: 'nb_chart', title: 'Note against its barriers', range: false, render: renderNbChart });
  makeCard(g, { key: 'nb_form', title: 'Add a note', range: false, render: renderNbForm });
  for (const k of ['nb_table', 'nb_form']) { const r = cards[k].root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
}
