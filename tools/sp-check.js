// Checks the structured-products model (docs/sp-model.js) before any coupon is shown. Run: node tools/sp-check.js
// 1. textbook identities (put-call parity, barrier limits, Monte Carlo vs closed form)
// 2. the model with the published surfaces reproduces listed 3-month put prices within 15% (docs/data/structured.json);
//    skipped when no listed prices were read
const fs = require('fs'), path = require('path');
const M = require('../docs/sp-model.js');
const fails = [], ok = (cond, msg) => { if (!cond) fails.push(msg); else console.log('  ok  ' + msg); };
const close = (a, b, tol) => Math.abs(a - b) <= tol;

// 1. identities
const [S, K, T, r, q, v] = [100, 95, 0.75, 0.04, 0.015, 0.25];
const C = M.bs('C', S, K, T, r, q, v), P = M.bs('P', S, K, T, r, q, v);
ok(close(C - P, S * Math.exp(-q * T) - K * Math.exp(-r * T), 1e-6), `put-call parity (C ${C.toFixed(4)}, P ${P.toFixed(4)})`);
ok(close(M.bs('C', 100, 100, 1, 0.05, 0, 0.2), 10.4506, 1e-3), 'textbook call 100/100/1y/5%/20% = 10.4506');
ok(close(M.downInPut(100, 100, 100, 1, 0.05, 0, 0.2), M.bs('P', 100, 100, 1, 0.05, 0, 0.2), 1e-6), 'down-and-in put with barrier at strike = vanilla put');
ok(M.downInPut(100, 100, 1, 1, 0.05, 0, 0.2) < 1e-6, 'down-and-in put with a far barrier = 0');
ok(M.downInPut(100, 100, 70, 1, 0.05, 0.02, 0.3) < M.bs('P', 100, 100, 1, 0.05, 0.02, 0.3), 'down-and-in put below the vanilla put');
// Monte Carlo (fixed-coupon note, no call, daily knock-in) against the closed form
{
  const vv = 0.3, kk = 1, bb = 0.7, TT = 1, rr = 0.04, qq = 0.01;
  const mc = M.mcNote({ vols: [vv], q: [qq], r: rr, corr: [[1]], T: TT, nObs: 12, ac: Infinity, cb: 0, memory: false, ki: bb, kiType: 'daily', k: kk, paths: 40000, seed: 3, stepsPerYear: 252 });
  const cf = Math.exp(-rr * TT) - M.downInPut(1, kk, bb, TT, rr, qq, vv, 1 / 252);   // principal leg = bond minus down-and-in put
  ok(close(mc.A, cf, 0.004), `Monte Carlo principal leg ${mc.A.toFixed(4)} vs closed form ${cf.toFixed(4)} (daily steps)`);
  const mcw = M.mcNote({ vols: [vv], q: [qq], r: rr, corr: [[1]], T: TT, nObs: 12, ac: Infinity, cb: 0, memory: false, ki: bb, kiType: 'daily', k: kk, paths: 40000, seed: 3, stepsPerYear: 52 });
  ok(close(mcw.A, cf, 0.006), `weekly steps with barrier shift ${mcw.A.toFixed(4)} vs closed form ${cf.toFixed(4)}`);
}
// 1b. Design plan 14: a call level per date (step-down), and how one note ends on one path
{
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const pick = r => ({ A: r.A, Bc: r.Bc, called: r.called, ki: r.ki, loss: r.loss, avgLoss: r.avgLoss, life: r.life });
  // today's Pricer cases: outputs of mcNote recorded on 12 Dec 2026 before the change (same seed), must stay identical
  const REF = {
    'index autocall': [{ vols: [0.18], q: [0.015], r: 0.04, corr: [[1]], T: 2, nObs: 8, ac: 1, cb: 0.7, memory: true, ki: 0.6, kiType: 'daily', k: 1, paths: 6000, seed: 7, stepsPerYear: 52 },
      { A: 0.9604842131949952, Bc: 0.6924001800806379, called: [0.5208333333333334, 0.1285, 0.0585, 0.03866666666666667, 0.027666666666666666, 0.021833333333333333, 0.0195, 0], ki: 0.028666666666666667, loss: 0.028666666666666667, avgLoss: 0.3937513652015456, life: 0.7474583333333333 }],
    'three-share worst-of autocall, memory coupon': [{ vols: [0.5, 0.48, 0.38], q: [0, 0.01, 0.012], r: 0.04, corr: [[1, 0.6, 0.5], [0.6, 1, 0.55], [0.5, 0.55, 1]], T: 1, nObs: 12, ac: 1, cb: 0.65, memory: true, ki: 0.6, kiType: 'maturity', k: 1, paths: 6000, seed: 7, stepsPerYear: 52 },
      { A: 0.8550026506849425, Bc: 0.4251998291799181, called: [0.25116666666666665, 0.10316666666666667, 0.056, 0.03983333333333333, 0.03283333333333333, 0.023, 0.016833333333333332, 0.0175, 0.011833333333333333, 0.011833333333333333, 0.0105, 0], ki: 0.23516666666666666, loss: 0.23516666666666666, avgLoss: 0.5434249678128488, life: 0.5649326923076813 }],
    'worst-of fixed-coupon note, no call': [{ vols: [0.3, 0.25], q: [0.02, 0.03], r: 0.035, corr: [[1, 0.55], [0.55, 1]], T: 1, nObs: 12, ac: Infinity, cb: 0, memory: false, ki: 0.7, kiType: 'daily', k: 0.9, paths: 6000, seed: 7, stepsPerYear: 52 },
      { A: 0.8890051167758776, Bc: 0.9812702124764461, called: new Array(12).fill(0), ki: 0.3285, loss: 0.31583333333333335, avgLoss: 0.25117291770933947, life: 1 }],
    'worst-of autocall, call level below the strike, daily knock-in': [{ vols: [0.45, 0.5, 0.4], q: [0, 0, 0.01], r: 0.04, corr: [[1, 0.6, 0.5], [0.6, 1, 0.55], [0.5, 0.55, 1]], T: 1, nObs: 12, ac: 0.9, cb: 0.65, memory: true, ki: 0.7, kiType: 'daily', k: 1, paths: 6000, seed: 7, stepsPerYear: 52 },
      { A: 0.9097867988677504, Bc: 0.22729184642334319, called: [0.6105, 0.08283333333333333, 0.03933333333333333, 0.023833333333333335, 0.0165, 0.012166666666666666, 0.008333333333333333, 0.0075, 0.006666666666666667, 0.005166666666666667, 0.0055, 0], ki: 0.18116666666666667, loss: 0.18066666666666667, avgLoss: 0.45206278568151814, life: 0.297858974358982 }],
  };
  for (const [name, [p, want]] of Object.entries(REF)) {
    const got = M.mcNote(p);
    ok(same(pick(got), want), `${name}: identical to the outputs recorded before the step-down change (A ${got.A.toFixed(6)}, life ${(got.life * 12).toFixed(3)} months)`);
    const list = M.mcNote({ ...p, ac: new Array(p.nObs).fill(p.ac) });
    ok(same(list, got), `${name}: a list of one flat level repeated equals the single number exactly`);
  }
  // acLast (the last date's call level checked before the knock-in) is off unless asked for; switched on, it changes only a
  // note that knocked in and ends between the last call level and the strike: fewer losses, the same calls before the last date
  {
    const p = REF['worst-of autocall, call level below the strike, daily knock-in'][0], off = M.mcNote(p), on = M.mcNote({ ...p, acLast: true });
    ok(on.loss < off.loss && on.A > off.A && same(on.called, off.called) && on.ki === off.ki && on.Bc === off.Bc, `acLast on, call level 90% below the strike with a daily knock-in: losses ${(off.loss * 100).toFixed(2)}% to ${(on.loss * 100).toFixed(2)}%, calls before the last date and the knock-in count unchanged`);
    const q = REF['index autocall'][0];
    ok(same(pick(M.mcNote({ ...q, acLast: true })), pick(M.mcNote(q))), 'acLast on with the call level at the strike changes nothing');
  }
  // the first date that can call: acFrom = 3 is the same as a list that cannot call on dates 1 and 2
  {
    const p = REF['three-share worst-of autocall, memory coupon'][0], a = M.mcNote({ ...p, acFrom: 3 }), b = M.mcNote({ ...p, ac: [null, null, ...new Array(10).fill(1)] });
    ok(same(a, b) && a.called[0] === 0 && a.called[1] === 0, 'acFrom = 3 equals a list with no call level on dates 1 and 2 (none called there)');
  }
  // the schedule of the example
  const sch = M.koSchedule({ first: 0.95, step: 0.04, nObs: 12, from: 1 });
  ok(same(sch, [0.95, 0.91, 0.87, 0.83, 0.79, 0.75, 0.71, 0.67, 0.63, 0.59, 0.55, 0.51]), `koSchedule 0.95 / 0.04 / 12 dates = ${sch.join(', ')}`);
  ok(same(M.koSchedule({ first: 0.95, step: 0.04, nObs: 4, from: 3 }), [null, null, 0.95, 0.91]), 'koSchedule from date 3: nothing on dates 1 and 2, 0.95 on date 3');
  ok(Math.min(...M.koSchedule({ first: 0.3, step: 0.1, nObs: 6 })) === 0, 'koSchedule never goes below 0');
  // a stepping-down schedule ends no later than the flat one: on average (same seed) and on every path
  {
    const p = { vols: [0.32, 0.28, 0.35], q: [0.01, 0.02, 0.01], r: 0.04, corr: [[1, 0.5, 0.45], [0.5, 1, 0.5], [0.45, 0.5, 1]], T: 1, nObs: 12, cb: 0, memory: false, ki: 0.5074, kiType: 'maturity', k: 0.5074, paths: 6000, seed: 7, stepsPerYear: 52 };
    const flat = M.mcNote({ ...p, ac: 0.95 }), down = M.mcNote({ ...p, ac: sch }), sum = a => a.reduce((s, x) => s + x, 0);
    ok(down.life <= flat.life, `step-down ends no later on average: expected life ${(down.life * 12).toFixed(2)} months against ${(flat.life * 12).toFixed(2)} flat at 95%`);
    ok(sum(down.called) >= sum(flat.called), `step-down is called early no less often: ${(sum(down.called) * 100).toFixed(1)}% against ${(sum(flat.called) * 100).toFixed(1)}% flat`);
  }
  // the plan's worked figures, per 1 invested: coupon 0.15 a year paid monthly, knock-in 0.5074 at maturity
  const obs12 = [...Array(13).keys()].slice(1), T0 = { ac: sch, acLast: true, obs: obs12, ki: 0.5074, kiType: 'maturity', k: 0.5074, cpn: 0.15 / 12 };
  const r1 = M.noteOutcome(T0, [1, 0.93, 0.90, 0.92]);
  ok(r1.called === 3 && close(r1.total, 1.0375, 1e-12) && !r1.loss, `called at month 3 (worst 0.92 against 0.87): total ${r1.total.toFixed(4)} = 1.0375`);
  const never = end => [1, 0.90, 0.88, 0.80, 0.78, 0.70, 0.66, 0.64, 0.60, 0.58, 0.54, 0.50, end];
  const r2 = M.noteOutcome(T0, never(0.58));
  ok(r2.called === null && !r2.knocked && close(r2.total, 1.15, 1e-12), `never called, ends at 0.58: total ${r2.total.toFixed(4)} = 1.15 (at or above the last level 0.51: ${r2.calledLast})`);
  const r3 = M.noteOutcome(T0, never(0.42));
  ok(r3.knocked && r3.loss && close(r3.total, 0.42 / 0.5074 + 0.15, 1e-12) && close(r3.total, 0.9777, 1e-4), `ends at 0.42, strike at the knock-in: 0.42 / 0.5074 + 0.15 = ${r3.total.toFixed(4)}`);
  const r4 = M.noteOutcome({ ...T0, k: 0.70 }, never(0.42));
  ok(close(r4.total, 0.75, 1e-12) && close(r4.principal, 0.6, 1e-12), `ends at 0.42, strike at 0.70: 0.6 + 0.15 = ${r4.total.toFixed(4)}`);
  const be = 0.5074 * 0.85, rb = M.noteOutcome(T0, never(be)), rbLo = M.noteOutcome(T0, never(be - 1e-6)), rbHi = M.noteOutcome(T0, never(be + 1e-6));
  ok(close(be, 0.43129, 1e-9) && close(rb.total, 1, 1e-12) && rbLo.loss && !rbHi.loss, `break-even with the strike at the knock-in: 0.5074 x 0.85 = ${be.toFixed(4)} (total ${rb.total.toFixed(6)}; just below is a loss, just above is not)`);
  ok(close(M.noteAtMaturity(T0, 0.42, false), 0.42 / 0.5074, 1e-12) && M.noteAtMaturity(T0, 0.52, false) === 1 && M.noteAtMaturity({ ...T0, k: 0.7 }, 0.5074 - 1e-9, false) < 0.725,
    'noteAtMaturity: 0.42 gives 0.42 / 0.5074; 0.52 gives 1; just under the knock-in with the strike at 0.70 gives under 0.725 (the cliff)');
  // daily or at-maturity knock-in: the same with the strike at the knock-in, different with the strike above it
  {
    const z = M.rng(21), D = 21, steps = 12 * D, obsD = obs12.map(m => m * D), vol = 0.45, dt = 1 / 252;
    const paths = []; for (let i = 0; i < 4000; i++) { const pth = [1]; let x = 0; for (let s = 1; s <= steps; s++) { x += -vol * vol / 2 * dt + vol * Math.sqrt(dt) * z(); pth.push(Math.exp(x)); } paths.push(pth); }
    const TD = { ...T0, obs: obsD }, diff = (k, ac) => paths.filter(pth => { const a = M.noteOutcome({ ...TD, k, ac, kiType: 'daily' }, pth), b = M.noteOutcome({ ...TD, k, ac, kiType: 'maturity' }, pth); return a.total !== b.total || a.life !== b.life; }).length;
    const dAt = diff(0.5074, sch), dAbove = diff(0.70, sch), dAboveFlat = diff(0.70, 0.95);
    ok(dAt === 0, `strike at the knock-in: daily and at-maturity knock-in give the same outcome on all ${paths.length} random daily paths`);
    ok(dAboveFlat > 0, `strike at 0.70: the two differ on ${dAboveFlat} of ${paths.length} paths with a flat 95% call level, and on ${dAbove} with the step-down (only a final level between 0.5074 and the last level 0.51 can differ there)`);
    let later = 0; for (const pth of paths) { const a = M.noteOutcome({ ...TD, ac: sch }, pth), b = M.noteOutcome({ ...TD, ac: 0.95 }, pth); if (a.life > b.life) later++; }
    ok(later === 0, `step-down ends no later than flat 95% on every one of ${paths.length} paths`);
  }
  // a daily knock-in that happened, with the last date at or above the last call level, ends at par
  {
    const pth = [1, 0.90, 0.80, 0.70, 0.62, 0.48, 0.45, 0.50, 0.53, 0.55, 0.56, 0.54, 0.55];
    const r = M.noteOutcome({ ...T0, kiType: 'daily', k: 0.70 }, pth);
    ok(r.knocked && r.calledLast && r.principal === 1 && close(r.total, 1.15, 1e-12) && !r.loss, `daily knock-in at month 5 (0.48), last date 0.55 against the last level 0.51, strike 0.70: principal ${r.principal}, total ${r.total.toFixed(4)}`);
    const rFlat = M.noteOutcome({ ...T0, ac: 1, kiType: 'daily', k: 0.70 }, pth);
    ok(rFlat.knocked && close(rFlat.principal, 0.55 / 0.70, 1e-12), `the same path with a flat 100% call level: shares worth ${rFlat.principal.toFixed(4)} (0.55 / 0.70)`);
    const rOff = M.noteOutcome({ ...T0, acLast: false, kiType: 'daily', k: 0.70 }, pth);
    ok(rOff.knocked && rOff.calledLast && close(rOff.principal, 0.55 / 0.70, 1e-12), `the same path and schedule read without acLast: shares worth ${rOff.principal.toFixed(4)} (the other reading of the last date)`);
    const p = { vols: [0.3], q: [0.01], r: 0.04, corr: [[1]], T: 1, nObs: 12, cb: 0, memory: false, ki: 0.9, kiType: 'daily', k: 1, paths: 4000, seed: 5, stepsPerYear: 52 };
    const m0 = M.mcNote({ ...p, acLast: true, ac: [...new Array(11).fill(null), 0] }), m1 = M.mcNote({ ...p, ac: [...new Array(11).fill(null), 0] });
    ok(m1.loss > 0 && m1.calledLast === 1, `mcNote, the same without acLast: ${(m1.loss * 100).toFixed(0)}% end with a loss (the Pricer's reading, unchanged)`);
    ok(m0.loss === 0 && m0.calledLast === 1 && close(m0.A, Math.exp(-0.04), 1e-10) && m0.ki > 0, `mcNote, last call level 0 with a daily knock-in at 90%: knocked in ${(m0.ki * 100).toFixed(0)}%, losses 0, every note at par`);
  }
}
// 1c. Design plan 14, Step 1: the figures the "Step-down note" sub-tab shows (noteFigures), on the plan's worked example
{
  const EX = { months: 12, freq: 1, from: 1, first: 0.95, step: 0.04, cpnYear: 0.15, ki: 0.5074, kiType: 'maturity', k: 0.5074 };
  const F = M.noteFigures(EX), F70 = M.noteFigures({ ...EX, k: 0.70 });
  ok(!F.err && close(F.cpn, 0.0125, 1e-12) && F.nObs === 12 && close(F.maxGain, 0.15, 1e-12), `coupon per monthly date ${(F.cpn * 100).toFixed(2)} per 100, 12 dates, at most ${(F.maxGain * 100).toFixed(2)} over the full term`);
  ok(close(F.rows[2].total, 1.0375, 1e-12) && close(F.rows[2].ac, 0.87, 1e-12) && close(F.rows[11].total, 1.15, 1e-12) && close(F.lastAc, 0.51, 1e-12), `table: month 3 at a call level of 87% gives ${(F.rows[2].total * 100).toFixed(2)}; month 12 (51%) gives ${(F.rows[11].total * 100).toFixed(2)}`);
  ok(close(F.pay(0.58, false), 1.15, 1e-12), 'full term, worst share at 0.58: 1.15');
  ok(close(F.pay(0.42, false) - F.maxGain, 0.42 / 0.5074, 1e-12) && close(F.pay(0.42, false), 0.9777, 1e-4), `at 0.42, strike at the knock-in: shares worth ${(0.42 / 0.5074).toFixed(4)} + 0.15 = ${F.pay(0.42, false).toFixed(4)}`);
  ok(close(F70.pay(0.42, false), 0.75, 1e-12), `at 0.42, strike at 0.70: 0.60 + 0.15 = ${F70.pay(0.42, false).toFixed(4)}`);
  ok(close(F.be, 0.5074 * 0.85, 1e-9) && F.cliff.jump === 0 && F.cliff.size === 0, `break-even with the strike at the knock-in ${F.be.toFixed(5)} (0.5074 x 0.85), no cliff`);
  ok(F70.be === 0.5074 && close(F70.cliff.under, 0.5074 / 0.70 + 0.15, 1e-9) && close(F70.cliff.size, 0.125, 1e-3) && F70.cliff.jump > 0.27,
    `strike at 0.70: break-even is the knock-in itself (${F70.be}), just under it the total is ${F70.cliff.under.toFixed(4)}: a cliff of ${F70.cliff.size.toFixed(4)}`);
  const Fd = M.noteFigures({ ...EX, k: 0.70, kiType: 'daily' });
  ok(close(Fd.be, 0.51, 1e-12) && Fd.pay(0.55, true) === 1.15 && close(Fd.pay(0.509, true), 0.509 / 0.70 + 0.15, 1e-12) && Fd.pay(0.509, false) === 1.15,
    `strike at 0.70, knock-in every day: after a knock-in the break-even is the last call level (${Fd.be}); 0.55 still returns the capital; 0.509 after a knock-in gives the shares, without one 1.15`);
  // the top of the loss zone at maturity, whether the last-date reading decides anything, and the cliff there
  ok(F.top === 0.5074 && !F.lastDecides && F70.top === 0.5074 && !F70.lastDecides && F70.cliff.at === 0.5074, 'knock-in at maturity: the loss zone is below the knock-in (0.5074) and the last-date reading decides nothing (last call level 0.51)');
  ok(Fd.top === 0.51 && Fd.lastDecides && Fd.cliff.at === 0.51 && close(Fd.cliff.under, 0.51 / 0.70 + 0.15, 1e-9) && close(Fd.cliff.size, 1 - 0.51 / 0.70 - 0.15, 1e-9),
    `strike at 0.70, every day: after a knock-in the loss zone is below the last call level (${Fd.top}), and the reading decides it; just under it the total is ${Fd.cliff.under.toFixed(4)}, a cliff of ${Fd.cliff.size.toFixed(4)}`);
  const Fdk = M.noteFigures({ ...EX, kiType: 'daily' });
  ok(Fdk.top === 0.5074 && !Fdk.lastDecides && Fdk.cliff.size === 0 && close(Fdk.be, F.be, 1e-12), 'strike at the knock-in, every day: the same loss zone, break-even and no cliff as at maturity');
  const Flow = M.noteFigures({ ...EX, step: 0.05 });
  ok(close(Flow.lastAc, 0.40, 1e-12) && close(Flow.top, 0.40, 1e-12) && Flow.lastDecides && close(Flow.be, 0.40, 1e-9) && close(Flow.cliff.under, 0.40 / 0.5074 + 0.15, 1e-6) && close(Flow.cliff.size, 1 - 0.40 / 0.5074 - 0.15, 1e-6) && Flow.pay(0.45, true) === 1.15,
    `a step of 5 points takes the last call level to ${Flow.lastAc}, below the knock-in: the loss zone is below ${Flow.top}, 0.45 returns the capital, and just under 0.40 the total is ${Flow.cliff.under.toFixed(4)} (a cliff of ${Flow.cliff.size.toFixed(4)} with the strike at the knock-in)`);
  const Fq = M.noteFigures({ ...EX, freq: 3 });
  ok(Fq.nObs === 4 && close(Fq.cpn, 0.0375, 1e-12) && Fq.rows.map(r => r.month).join() === '3,6,9,12' && close(Fq.sched[3], 0.83, 1e-12), `quarterly: 4 dates (months ${Fq.rows.map(r => r.month).join(', ')}), ${(Fq.cpn * 100).toFixed(2)} per date, call levels ${Fq.sched.map(a => Math.round(a * 100)).join(', ')}%`);
  const Ff = M.noteFigures({ ...EX, from: 3 });
  ok(Ff.rows[0].ac === null && Ff.rows[0].total === null && close(Ff.rows[2].ac, 0.95, 1e-12), 'first date that can call 3: no call level on dates 1 and 2, 95% on date 3');
  const bad = [[{ k: 0.45 }, 'strike'], [{ first: 0.5 }, 'first call'], [{ step: -0.01 }, 'step'], [{ cpnYear: -0.1 }, 'coupon'], [{ ki: NaN }, 'every term'], [{ from: 13 }, 'first date']];
  ok(bad.every(([x, w]) => { const r = M.noteFigures({ ...EX, ...x }); return r.err && r.err.includes(w); }), 'bad terms give one plain sentence: ' + bad.map(([x]) => M.noteFigures({ ...EX, ...x }).err).join(' / '));
}
// 1d. Design plan 14, Step 2: the note issued every week (noteHistory), on made-up weekly closes with known endings, then on the
// real history of the example basket against a second, separate count
{
  const WK = 7 * 864e5, wk = (n, f) => { const t = [], v = []; for (let i = 0; i < n; i++) { t.push(i * WK); v.push(f(i)); } return { t, v }; };
  const sch = M.koSchedule({ first: 0.95, step: 0.04, nObs: 12, from: 1 }), T = { months: 12, ac: sch, acLast: true, ki: 0.5074, kiType: 'maturity', k: 0.5074, cpn: 0.0125 };
  const flat = wk(104, () => 100), H1 = M.noteHistory([flat, flat], T), S1 = M.noteHistorySum(H1);
  ok(H1.W === 52 && H1.runs.length === 52 && S1.called[0] === 1 && S1.loss === 0 && close(H1.runs[0].total, 1.0125, 1e-12), `prices that never move: 52 starts with a full year after them, every note called on the first date at 101.25`);
  const down = wk(104, i => 100 * Math.pow(0.42, i / 52)), H2 = M.noteHistory([flat, down], T), S2 = M.noteHistorySum(H2);   // 42% of the start after each 52 weeks
  ok(S2.shares === 1 && S2.loss === 1 && close(S2.worst, 1 - 0.42 / 0.5074 - 0.15, 1e-9) && H2.runs.every(r => r.worst === 1 && close(r.w, 0.42, 1e-12)), `one share falls to 42% in every year: always delivered, total ${(100 - S2.worst * 100).toFixed(2)}, and the falling share is named as the worst`);
  const mild = wk(104, i => 100 * Math.pow(0.47, i / 52)), S3 = M.noteHistorySum(M.noteHistory([flat, mild], T));
  ok(S3.shares === 1 && S3.loss === 0, 'one share falls to 47%: shares delivered, but the coupons cover it (no loss)');
  ok(M.noteHistory([flat, wk(60, () => 100)], T) === null, 'a share with too short a history: no test');
  const gap = { t: flat.t.filter((_, i) => i !== 10), v: flat.v.slice(1) }; ok(!M.noteHistory([flat, gap], T).t.includes(10 * WK), 'a week one share does not have is not used');
  const hf = path.join(__dirname, '..', 'docs', 'data', 'structured_hist.json');
  if (fs.existsSync(hf)) {
    const HI = JSON.parse(fs.readFileSync(hf)), ids = ['NVDA', 'AMD', 'AVGO'], ser = ids.map(id => ({ t: HI[id].d.map(x => x * 864e5), v: HI[id].v }));
    for (const [name, x] of [['strike at the knock-in', {}], ['strike at 70%', { k: 0.7 }], ['strike at 70%, watched every day', { k: 0.7, kiType: 'daily' }]]) {
      const H = M.noteHistory(ser, { ...T, ...x }), S = M.noteHistorySum(H), P = { ki: 0.5074, k: 0.5074, kiType: 'maturity', ...x };
      // the second count: walks the raw file by date, with its own arithmetic
      const px = ids.map(id => Object.fromEntries(HI[id].d.map((d, i) => [d, HI[id].v[i]]))), days = HI.AVGO.d; let n = 0, c = 0, f = 0, sh = 0, lo = 0, wst = 1;
      for (const d of days) { const e = d + 364; if (!px.every(p => p[e] && p[d])) continue; n++; const w = k => Math.min(...px.map(p => p[d + 7 * k] / p[d]));
        let done = 0; for (let m = 1; m < 12 && !done; m++) if (w(Math.round(m * 52 / 12)) >= 0.95 - 0.04 * (m - 1) - 1e-12) done = m;
        if (done) { c++; continue; } const we = w(52), ever = [...Array(52).keys()].some(k => w(k + 1) < P.ki), hit = P.kiType === 'daily' ? ever : we < P.ki;
        const back = we < 0.51 && hit && we < P.k ? we / P.k : 1; if (back === 1) f++; else sh++; if (back + 0.15 < 1) { lo++; wst = Math.min(wst, back + 0.15); } }
      ok(n === S.n && close(c / n, S.early, 1e-12) && close(f / n, S.full, 1e-12) && close(sh / n, S.shares, 1e-12) && close(lo / n, S.loss, 1e-12) && close(1 - wst, S.worst, 1e-9),
        `${ids.join('/')}, ${name}: ${S.n} starts, called early ${(S.early * 100).toFixed(1)}%, full term ${(S.full * 100).toFixed(1)}%, shares ${(S.shares * 100).toFixed(1)}%, loss ${(S.loss * 100).toFixed(1)}% (worst ${(S.worst * 100).toFixed(0)}): the same as a separate count`);
    }
  }
}
// 2. listed prices
const D = path.join(__dirname, '..', 'docs', 'data');
const sd = JSON.parse(fs.readFileSync(path.join(D, 'structured.json')));
const fred = JSON.parse(fs.readFileSync(path.join(D, 'fred.json')));
const r3 = (fred.UST3M ? fred.UST3M.v[fred.UST3M.v.length - 1] : 4) / 100;
const { tenors, mny } = sd._meta;
let n = 0;
for (const id of ['SPX', 'NDX', 'NVDA', 'AAPL', 'MSFT', 'TSLA', 'AMZN', 'GOLD']) {
  const x = sd.under[id]; if (!x || !x.put90 || x.src !== 'chain' || !x.put90.liquid) continue;
  const { days, k, mid } = x.put90, vol = M.volAt(x.surf, tenors, mny, days, k), model = M.bs('P', 1, k, days / 365, r3, x.dy / 100, vol) / k * 100;
  const err = Math.abs(model / mid - 1);
  ok(err <= 0.15, `${id}: listed ${days}-day put at ${(k * 100).toFixed(0)}%: market mid ${mid.toFixed(3)}%, model ${model.toFixed(3)}% (${(err * 100).toFixed(1)}% apart)`);
  n++;
}
// Design plan 8: when no option chain could be read (Cboe refuses automated readers since 19 Nov 2026), there is nothing
// listed to compare with: say so and skip the comparison; the identities above must still pass
if (sd._meta.n_chain === 0) console.log(`  skipped: no listed prices (no option chain read${sd._meta.chain_last ? `; last read ${sd._meta.chain_last}` : ''}); the comparison runs again when they return`);
else ok(n >= 5, `${n} underlyings checked against listed prices (need at least 5)`);
if (fails.length) { console.log(`\nModel check FAILED (${fails.length}):\n- ` + fails.join('\n- ')); process.exit(1); }
console.log('\nModel check passed.');
