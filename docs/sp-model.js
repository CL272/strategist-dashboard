// Structured products pricing model (WP40). Plain functions, shared by the page (sp.js), the Monte Carlo worker
// (sp-worker.js) and the check script (tools/sp-check.js). Everything is per unit of notional with spot = 1.
// Indicative only: Black-Scholes with the implied volatility read at the strike or barrier, so skew is respected.
(function (g) {
  'use strict';
  const SQ2PI = 0.3989422804014327;
  function ncdf(x) {   // Zelen & Severo (Abramowitz-Stegun 26.2.17), error < 7.5e-8
    const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = SQ2PI * Math.exp(-x * x / 2);
    const p = d * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return x > 0 ? 1 - p : p;
  }
  function bs(cp, S, K, T, r, q, v) {   // cp = 'C' | 'P'
    if (T <= 0 || v <= 0) return Math.max(cp === 'C' ? S - K : K - S, 0);
    const sT = v * Math.sqrt(T), d1 = (Math.log(S / K) + (r - q + v * v / 2) * T) / sT, d2 = d1 - sT;
    return cp === 'C' ? S * Math.exp(-q * T) * ncdf(d1) - K * Math.exp(-r * T) * ncdf(d2)
      : K * Math.exp(-r * T) * ncdf(-d2) - S * Math.exp(-q * T) * ncdf(-d1);
  }
  function digitalPut(S, K, T, r, q, v) {   // pays 1 if S_T < K
    const sT = v * Math.sqrt(T), d2 = (Math.log(S / K) + (r - q - v * v / 2) * T) / sT;
    return Math.exp(-r * T) * ncdf(-d2);
  }
  // down-and-in put (Reiner-Rubinstein, as in Haug), barrier H <= strike K, continuous monitoring;
  // pass dtObs (years between observations, e.g. 1/252 for daily) for the Broadie-Glasserman discrete correction
  function downInPut(S, K, H, T, r, q, v, dtObs) {
    if (dtObs) H = H * Math.exp(-0.5826 * v * Math.sqrt(dtObs));
    if (S <= H) return bs('P', S, K, T, r, q, v);
    if (H >= K) return bs('P', S, K, T, r, q, v);
    const sT = v * Math.sqrt(T), mu = (r - q - v * v / 2) / (v * v), eq = Math.exp(-q * T), er = Math.exp(-r * T);
    const x2 = Math.log(S / H) / sT + (1 + mu) * sT, y1 = Math.log(H * H / (S * K)) / sT + (1 + mu) * sT, y2 = Math.log(H / S) / sT + (1 + mu) * sT;
    const hs1 = Math.pow(H / S, 2 * (mu + 1)), hs0 = Math.pow(H / S, 2 * mu);
    const B = -S * eq * ncdf(-x2) + K * er * ncdf(-x2 + sT);
    const C = -S * eq * hs1 * ncdf(y1) + K * er * hs0 * ncdf(y1 - sT);
    const D = -S * eq * hs1 * ncdf(y2) + K * er * hs0 * ncdf(y2 - sT);
    return Math.max(0, B - C + D);
  }
  // implied vol from a surface: surf[tenorIndex][moneynessIndex], tenors in days, total variance linear in time
  function volAt(surf, tenors, mny, days, m) {
    const row = i => { const r = surf[i]; if (m <= mny[0]) return r[0]; if (m >= mny[mny.length - 1]) return r[r.length - 1];
      let j = 1; while (mny[j] < m) j++; const w = (m - mny[j - 1]) / (mny[j] - mny[j - 1]); return r[j - 1] + w * (r[j] - r[j - 1]); };
    if (days <= tenors[0]) return row(0);
    if (days >= tenors[tenors.length - 1]) return row(tenors.length - 1);
    let i = 1; while (tenors[i] < days) i++;
    const v1 = row(i - 1), v2 = row(i), t1 = tenors[i - 1], t2 = tenors[i];
    const w = (v1 * v1 * t1 + (v2 * v2 * t2 - v1 * v1 * t1) * (days - t1) / (t2 - t1)) / days;
    return Math.sqrt(Math.max(w, 1e-6));
  }
  // ---- random numbers: seeded, so the same inputs always give the same answer
  function rng(seed) {
    let a = seed >>> 0;
    const u = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    let spare = null;
    return () => { if (spare !== null) { const s = spare; spare = null; return s; }
      let x, y, r2; do { x = 2 * u() - 1; y = 2 * u() - 1; r2 = x * x + y * y; } while (r2 >= 1 || r2 === 0);
      const f = Math.sqrt(-2 * Math.log(r2) / r2); spare = y * f; return x * f; };
  }
  function cholesky(C) {
    const n = C.length, L = C.map(() => new Array(n).fill(0));
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
      let s = C[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      L[i][j] = i === j ? Math.sqrt(Math.max(s, 1e-10)) : s / L[j][j];
    }
    return L;
  }
  // the call level on each observation date (0-based o): ac is one number for every date, or a list with one level per date
  // (Design plan 14: a level that steps down); a missing or null entry, or a date before acFrom (1-based), cannot call
  function acLevels(ac, nObs, acFrom) {
    const from = acFrom || 1, out = new Array(nObs);
    for (let o = 0; o < nObs; o++) { const a = Array.isArray(ac) ? ac[o] : ac; out[o] = o + 1 < from || a == null ? Infinity : a; }
    return out;
  }
  // ---- Monte Carlo for notes on one to three underlyings (worst-of): autocallable, or fixed-coupon note without calls
  // p: { vols[], q[], r, corr, T (years), nObs, ac (autocall level, Infinity = never; or a list, one level per date),
  //      acFrom (first date that can call, 1-based, default 1), acLast (true: on the last date the call level is checked
  //      before the knock-in, so a note at or above it ends at par even after a daily knock-in: Design plan 14's reading of
  //      a step-down note; off by default, which is how the Pricer has always read its notes), cb (coupon barrier, 0 = always),
  //      memory, ki (knock-in level), kiType 'daily' | 'maturity', k (strike for the loss), paths, seed, stepsPerYear }
  // returns PV of the principal leg (A), PV of 1 unit of annual coupon (Bc), call probabilities before the last date
  // (called[]), knock-in and loss odds, and calledLast: the share of notes at or above the last date's call level
  function mcNote(p) {
    const n = p.vols.length, spy = p.stepsPerYear || 52, N = Math.max(p.nObs, Math.round(p.T * spy)), dt = p.T / N;
    const obs = []; for (let o = 1; o <= p.nObs; o++) obs.push(Math.round(o * N / p.nObs));
    const acs = acLevels(p.ac, p.nObs, p.acFrom);
    const L = cholesky(p.corr || [[1]]), z = rng(p.seed || 7), paths = p.paths || 20000;
    const drift = p.vols.map((v, j) => (p.r - p.q[j] - v * v / 2) * dt), sd = p.vols.map(v => v * Math.sqrt(dt));
    // barrier shift: weekly steps stand in for daily monitoring (Broadie-Glasserman)
    const vmax = Math.max(...p.vols), kiAdj = p.kiType === 'daily' ? p.ki * Math.exp(0.5826 * vmax * (Math.sqrt(dt) - Math.sqrt(1 / 252))) : p.ki;
    const cpn = p.T / p.nObs;
    let A = 0, Bc = 0, ki = 0, loss = 0, life = 0, lossSum = 0, calledLast = 0;
    const called = new Array(p.nObs).fill(0), eps = new Array(n), x = new Array(n).fill(0);
    for (let path = 0; path < paths; path++) {
      x.fill(0); let hit = false, memo = 0, o = 0, done = false;
      for (let s = 1; s <= N && !done; s++) {
        for (let j = 0; j < n; j++) eps[j] = z();
        let w = Infinity;
        for (let j = 0; j < n; j++) { let e = 0; for (let k = 0; k <= j; k++) e += L[j][k] * eps[k]; x[j] += drift[j] + sd[j] * e; const sj = Math.exp(x[j]); if (sj < w) w = sj; }
        if (p.kiType === 'daily' && w < kiAdj) hit = true;
        if (s === obs[o]) {
          const t = s * dt, df = Math.exp(-p.r * t);
          if (w >= p.cb) { Bc += (memo + 1) * cpn * df; memo = 0; } else if (p.memory) memo++;
          if (o < p.nObs - 1 && w >= acs[o]) { A += df; called[o]++; life += t; done = true; break; }
          if (o === p.nObs - 1) {
            if (p.kiType === 'maturity' && w < p.ki) hit = true;
            const atCall = w >= acs[o]; if (atCall) calledLast++;
            const red = !(p.acLast && atCall) && hit && w < p.k ? w / p.k : 1;
            A += red * df; life += t; if (hit) ki++; if (red < 1) { loss++; lossSum += 1 - red; }
            done = true; break;
          }
          o++;
        }
      }
    }
    return { A: A / paths, Bc: Bc / paths, called: called.map(c => c / paths), ki: ki / paths, loss: loss / paths, avgLoss: loss ? lossSum / loss : 0, life: life / paths, calledLast: calledLast / paths };
  }
  // ---- Design plan 14: a note whose call level steps down, on one path. Pure helpers shared by the page (the year chart,
  // the history test, the tracker) and the check script (tools/sp-check.js); levels are fractions of the start level.
  // The call level for each of nObs dates: none (null) before date `from` (1-based), `first` on date `from`, `step` lower
  // on each later date, never below 0. Rounded to 10 decimals so 0.95 less 2 × 0.04 is 0.87, not 0.8699999….
  function koSchedule({ first, step, nObs, from }) {
    const f = from || 1, out = [];
    for (let o = 1; o <= nObs; o++) out.push(o < f ? null : Math.max(0, Math.round((first - (o - f) * (step || 0)) * 1e10) / 1e10));
    return out;
  }
  // principal back at maturity for the worst share's final level w (no coupons): with acLast, at or above the last call
  // level the capital comes back in full; otherwise, after a knock-in (w below it, or a daily knock-in earlier: `knocked`)
  // and below the strike, the client gets the shares, worth w ÷ strike
  // terms: { ac (number or list per date), acLast (as in mcNote), ki, kiType 'daily' | 'maturity', k (strike) }
  function noteAtMaturity(terms, w, knocked) {
    const acs = Array.isArray(terms.ac) ? terms.ac : [terms.ac], last = acs[acs.length - 1];
    if (terms.acLast && last != null && w >= last) return 1;
    const hit = w < terms.ki || (terms.kiType === 'daily' && !!knocked);
    return hit && w < terms.k ? w / terms.k : 1;
  }
  // how one note ends on one path. terms: { ac (list, one call level per date, null = cannot call; or one number),
  // acLast (as in mcNote), obs (the path index of each date), ki, kiType ('daily' checks every point of the path up to the end, 'maturity' the
  // last date only), k (strike), cpn (fixed coupon per date, paid on every date until the note ends) }.
  // path: the worst share as a fraction of its start, index 0 = start. Returns { called (date number if called before
  // the last date, else null), calledLast (at or above the last date's call level), life (dates), knocked, principal,
  // coupons, total, loss (total below 1) }
  function noteOutcome(terms, path) {
    const obs = terms.obs, nObs = obs.length, acs = Array.isArray(terms.ac) ? terms.ac : obs.map(() => terms.ac);
    let knocked = false, j = 1;
    for (let o = 0; o < nObs; o++) {
      const end = obs[o], w = path[end];
      if (terms.kiType === 'daily') for (; j <= end; j++) if (path[j] < terms.ki) knocked = true;
      const a = acs[o];
      if (o < nObs - 1) {
        if (a != null && w >= a) { const coupons = terms.cpn * (o + 1); return { called: o + 1, calledLast: false, life: o + 1, knocked, principal: 1, coupons, total: 1 + coupons, loss: false }; }
        continue;
      }
      if (terms.kiType !== 'daily' && w < terms.ki) knocked = true;
      const principal = noteAtMaturity({ ...terms, ac: acs }, w, knocked), coupons = terms.cpn * nObs, total = principal + coupons;
      return { called: null, calledLast: a != null && w >= a, life: nObs, knocked, principal, coupons, total, loss: total < 1 };
    }
    return null;
  }
  // ---- Design plan 14, Step 1: the figures the "Step-down note" sub-tab shows for terms quoted to the owner (the page only
  // formats them). terms, as fractions: { months, freq (months between dates: 1 or 3), from (first date that can call, 1-based),
  // first (call level on that date), step (lower on each later date), cpnYear, ki, kiType 'daily' | 'maturity', k (strike) }.
  // The last date's call level is checked before the knock-in (acLast: the plan's reading). Returns { err } for terms that
  // cannot be read, else: nObs, cpn (per date), sched, rows (date, month, call level or null, coupons so far, total back if
  // called there), maxGain (all coupons over the full term), lastAc, pay(w, knocked) (total back at maturity for the worst
  // share's final level w, coupons included), be (the lowest final level from which the client gets at least 1 back, with a
  // knock-in assumed to have happened when it is watched every day: the worst case), top (the top of the loss zone at
  // maturity: below it the shares are delivered, after a knock-in when it is watched every day. It is the knock-in, or the
  // strike when the knock-in is watched every day, and never above the last call level), lastDecides (true when the last
  // call level is below that, so the acLast reading changes an outcome), cliff ({ at, jump, under, size }: the total just
  // under `top`, how far the payoff jumps there and how far below 1 the total is)
  function noteFigures(t) {
    const num = x => typeof x === 'number' && isFinite(x);
    if (![t.months, t.first, t.step, t.cpnYear, t.ki, t.k].every(num)) return { err: 'Fill in every term.' };
    const freq = t.freq === 3 ? 3 : 1, nObs = Math.round(t.months / freq), from = Math.round(t.from || 1);
    if (nObs < 1 || Math.abs(nObs * freq - t.months) > 1e-9) return { err: 'The tenor must be a whole number of observation dates.' };
    if (from < 1 || from > nObs) return { err: 'The first date that can call must fall within the tenor.' };
    if (t.ki <= 0 || t.ki >= 1) return { err: 'The knock-in must lie between 0% and 100% of the start level.' };
    if (t.k < t.ki - 1e-12) return { err: 'The strike cannot be below the knock-in.' };
    if (t.first <= t.ki) return { err: 'The first call level must be above the knock-in.' };
    if (t.step < 0) return { err: 'The step down cannot be negative.' };
    if (t.cpnYear < 0) return { err: 'The coupon cannot be negative.' };
    const cpn = t.cpnYear * freq / 12, sched = koSchedule({ first: t.first, step: t.step, nObs, from }), lastAc = sched[nObs - 1];
    const rows = sched.map((a, o) => ({ date: o + 1, month: (o + 1) * freq, ac: a, coupons: cpn * (o + 1), total: a == null ? null : 1 + cpn * (o + 1) }));
    const maxGain = cpn * nObs, terms = { ac: sched, acLast: true, ki: t.ki, kiType: t.kiType === 'daily' ? 'daily' : 'maturity', k: t.k };
    const pay = (w, knocked) => noteAtMaturity(terms, w, knocked) + maxGain;
    let be;   // pay(·, true) never falls as w rises, so halve the interval down to the first level with at least 1 back
    if (pay(0, true) >= 1) be = 0;
    else { let lo = 0, hi = 2; for (let i = 0; i < 200 && hi - lo > 0; i++) { const mid = (lo + hi) / 2; if (mid === lo || mid === hi) break; if (pay(mid, true) >= 1) hi = mid; else lo = mid; } be = hi; }
    const edge = terms.kiType === 'daily' ? t.k : t.ki, top = Math.min(lastAc, edge), under = pay(top * (1 - 1e-12), true), jump = 1 + maxGain - under;
    return { nObs, freq, from, cpn, sched, rows, maxGain, lastAc, pay, be, top, lastDecides: lastAc < edge - 1e-12,
      cliff: { at: top, jump: jump > 1e-6 ? jump : 0, under, size: jump > 1e-6 ? Math.max(0, 1 - under) : 0 } };
  }
  // ---- Design plan 14, Step 2: the same note issued every week, on weekly closes. series: one { t[], v[] } per share, weekly on
  // the same weekdays; terms: { months, ac, acLast, ki, kiType, k, cpn } as in noteOutcome (one call level per date). Only weeks
  // every share has are used, and only starts with the full term of closes after them (a note that would have been called early is
  // left out until its full year has passed too, so recent starts do not tilt the shares towards early calls). `to` cuts off a week
  // still running. "Watched every day" is read on weekly closes, so it misses a dip inside a week.
  // Returns null when fewer than `min` (26) starts exist, else { t (weeks), W (weeks in the term), obs, runs, path(i, end) }; a run is
  // noteOutcome plus { i, t (start), w (worst share at the end of its life), worst (which share that was), low (lowest weekly close) }
  function noteHistory(series, terms, { to = Infinity, min = 26 } = {}) {
    const maps = series.map(s => new Map(s.t.map((t, i) => [t, s.v[i]]))), t = series[0].t.filter(x => x <= to && maps.every(m => m.has(x) && m.get(x) > 0));
    const V = t.map(x => maps.map(m => m.get(x))), W = Math.round(terms.months * 52 / 12), nObs = terms.ac.length, obs = terms.ac.map((_, o) => Math.round((o + 1) * W / nObs));
    if (t.length - W < min) return null;
    const path = (i, end = W) => { const out = [1]; for (let j = 1; j <= end; j++) { let w = Infinity; for (let k = 0; k < maps.length; k++) w = Math.min(w, V[i + j][k] / V[i][k]); out.push(w); } return out; };
    const runs = [];
    for (let i = 0; i + W < t.length; i++) {
      const P = path(i), r = noteOutcome({ ...terms, obs }, P), end = obs[r.life - 1]; let worst = 0;
      for (let k = 1; k < maps.length; k++) if (V[i + end][k] / V[i][k] < V[i + end][worst] / V[i][worst]) worst = k;
      let low = 1; for (let j = 1; j <= end; j++) low = Math.min(low, P[j]);
      runs.push({ ...r, i, t: t[i], end, w: P[end], worst, low });
    }
    return { t, W, obs, runs, path };
  }
  // the figures the card shows from noteHistory: shares of all notes started (0 to 1). called[o]: ended early on date o + 1; full: ran the
  // whole term, capital back; shares: the worst share delivered instead of cash; loss: total back below what was paid in;
  // years: { year of the start: [notes with a loss, notes started] }, only years with a loss
  function noteHistorySum(H) {
    const n = H.runs.length, called = H.obs.map(() => 0), years = {}; let full = 0, shares = 0, loss = 0, lossSum = 0, worst = 0;
    for (const r of H.runs) {
      const y = new Date(r.t).getUTCFullYear(); (years[y] = years[y] || [0, 0])[1]++;
      if (r.called) called[r.called - 1]++; else if (r.principal >= 1) full++; else shares++;
      if (r.loss) { loss++; lossSum += 1 - r.total; worst = Math.max(worst, 1 - r.total); years[y][0]++; }
    }
    for (const y of Object.keys(years)) if (!years[y][0]) delete years[y];
    return { n, from: H.runs[0].t, last: H.runs[n - 1].t, called: called.map(x => x / n), early: called.reduce((a, b) => a + b, 0) / n, full: full / n, shares: shares / n, loss: loss / n, avgLoss: loss ? lossSum / loss : 0, worst, years };
  }
  // ---- accumulator (single underlying): buy 1 unit a week at strike k (2 below it), knocked out at ko; zero-cost strike
  function accumulator(p) {   // { vol, q, r, T, ko, gear, paths, seed, margin }
    const N = Math.round(p.T * 52), dt = p.T / N, z = rng(p.seed || 11), paths = p.paths || 8000, koAdj = p.ko * Math.exp(-0.5826 * p.vol * (Math.sqrt(dt) - Math.sqrt(1 / 252)));
    const store = [];
    for (let i = 0; i < paths; i++) { let x = 0; const row = []; for (let s = 1; s <= N; s++) { x += (p.r - p.q - p.vol * p.vol / 2) * dt + p.vol * Math.sqrt(dt) * z(); const S = Math.exp(x); row.push(S); if (S >= koAdj) break; } store.push(row); }
    const value = k => { let v = 0, units = 0, ko = 0; for (const row of store) { row.forEach((S, s) => { const n = S >= k ? 1 : (p.gear || 2); v += Math.exp(-p.r * (s + 1) * dt) * (S - k) * n; units += n; }); if (row.length < N) ko++; } return { v: v / paths, units: units / paths, ko: ko / paths }; };
    let lo = 0.5, hi = 1.2;
    for (let it = 0; it < 40; it++) { const mid = (lo + hi) / 2; const r = value(mid); if (r.v / Math.max(r.units, 1e-9) > (p.margin || 0)) lo = mid; else hi = mid; }
    const r = value(lo);
    return { strike: lo, units: r.units, koProb: r.ko, weeks: N };
  }
  const api = { ncdf, bs, digitalPut, downInPut, volAt, rng, cholesky, mcNote, accumulator, acLevels, koSchedule, noteAtMaturity, noteOutcome, noteFigures, noteHistory, noteHistorySum };
  g.SPM = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : this);
