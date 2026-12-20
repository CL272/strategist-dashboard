// The Weekly brief's facts (Design plan 12, Step 4): opens the dashboard and calls the page's own functions, so every figure is
// the one the brief shows. The writer (tools/brief/WRITER.md) reads this before searching for drivers and cross-checks every
// report against it. Nothing here is typed by hand.
// Usage: node tools/brief-facts.js [--url https://cl272.github.io/strategist-dashboard/] [--week YYYY-MM-DD] [--out tools/brief/facts.json]
//        [--allow-holiday] [--wait N]
// --week is the Friday (default: the most recent Friday before today by the calendar, UTC; until 20 Dec 2026 it was the last Friday
// the site had data for, so with a site three days behind the tool gave the week before, exit 0, instead of saying "not ready").
// Exit 0 with the facts written; exit 2 when Friday's closes are not on
// the site yet (nothing is written; try again later); exit 1 on any other failure. --allow-holiday accepts a Friday on which the US
// market was closed (the writer confirms the holiday first and says so in the brief's note). --wait N (Design plan 13 follow-up,
// 10 Dec 2026): when the site is not ready, look again every 60 seconds until N minutes have passed since the command started
// (N is a wall-clock budget, 0 to 9; default 0; a look that cannot finish inside it is not started), exit 0 as soon as it is ready,
// else exit 2 as above. Run it with a 10-minute time limit; --wait 1 fits a 2-minute one.
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const URL = arg('--url', 'https://cl272.github.io/strategist-dashboard/');
// the most recent Friday before today (UTC): Saturday to Thursday give the Friday just past; on a Friday, the one a week before
const calFriday = now => { const d = new Date(now); d.setUTCHours(0, 0, 0, 0); do d.setUTCDate(d.getUTCDate() - 1); while (d.getUTCDay() !== 5); return d.toISOString().slice(0, 10); };
const WEEK = arg('--week', null) || calFriday(process.env.BRIEF_NOW ? Date.parse(process.env.BRIEF_NOW) : Date.now()), OUT = arg('--out', path.join(__dirname, 'brief', 'facts.json'));
const HOLIDAY = process.argv.includes('--allow-holiday');
const WAIT = Math.max(0, Math.min(9, parseInt(arg('--wait', '0'), 10) || 0)), T0 = Date.now();   // a foreground command may run 10 minutes
const mins = () => ((Date.now() - T0) / 60000).toFixed(1);
if (WEEK && !/^\d{4}-\d\d-\d\d$/.test(WEEK)) { console.error('--week takes a Friday as YYYY-MM-DD'); process.exit(1); }

// Front-month futures rows (Brent, gold, copper ...) change contract from time to time. Since Design plan 13, Step 4 the page shows a
// week's change on one contract (like for like, from the companion series) and keeps the front-month-to-front-month change as
// "quoted": each row carries both (`w`, `w_quoted`) and, when they differ, `roll` (the contract and the recorded changes in the week).
// `rolls` below lists those rows for the writer; nothing is read from Yahoo here.

(async () => {
  const browser = await chromium.launch(); let page, errors = [], F;
  try {
    for (let tries = 0, look = 0; ; tries++) {   // --wait: look again every 60 seconds while the site is not ready, within N minutes
      const t1 = Date.now();
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); page = await ctx.newPage();   // a new context: no cached data files
      errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(URL + '#tab=weekly', { waitUntil: 'domcontentloaded', timeout: 90000 });
      await page.waitForFunction(() => typeof S !== 'undefined' && S.SPX && S.SPX.t.length && state.latest && typeof CAL !== 'undefined' && CAL && document.querySelector('#wkWhy .wb-head'), null, { timeout: 120000 });
      await page.waitForFunction(() => typeof NEWS !== 'undefined' && NEWS, null, { timeout: 20000 }).catch(() => {});
      F = await page.evaluate(([week, holiday]) => {
      const R = (v, d = 2) => v == null || !isFinite(v) ? null : +v.toFixed(d);
      const latestFri = lastFriday(state.latest), end = week ? Date.parse(week + 'T00:00:00Z') : latestFri;
      if (new Date(end).getUTCDay() !== 5) return { error: `${week} is not a Friday` };
      const upd = META.updated_utc ? Date.parse(META.updated_utc.replace(' UTC', 'Z').replace(' ', 'T')) : null;
      const keep = state.to; state.to = end;
      const block = {}; for (const [g, key, anchor] of WK_BLOCKS) block[(WK_ROWS.find(x => x[0] === g) || [])[1].join()] = { key, g, anchor };
      const rows = [], ids = [...new Set([...WK_ROWS.flatMap(x => x[1]), ...WK_ASIA_IDS])];
      for (const id of ids) {
        if (!has(id)) { rows.push({ id, missing: true }); continue; }
        const r = wkChange(id, end); if (!r) { rows.push({ id, missing: true }); continue; }
        const g = WK_ROWS.find(x => x[1].includes(id)), z = moveZ(id, 1), s = r.s;
        // each day's change as the page works it out: a futures row's day on one contract (futWin), so the day the contract changed
        // shows that contract's own move, with the front-month figure as quoted beside it (`chg_quoted`)
        const days = pts(s, end - 7 * DAY + 1, end).map(([t, v]) => { const p = asOf(s, t - 1), f = p ? futWin(id, s, p, { t, v }) : null, lfl = f && f.lfl && Math.abs(f.v - f.q) > FUT_TAG_MIN;
          return { d: iso(t), day: WD[new Date(t).getUTCDay()], v: R(v, 4), chg: f ? R(f.v, 2) : null, ...(lfl ? { chg_quoted: R(f.q, 2), contract: f.contract } : {}) }; });
        // a single day a reader would ask about: twice the row's usual day (its one-year daily root-mean-square move) or more, or 1.5
        // times it when it is also at least twice the whole week's change (a flat week hiding a sharp day: the S&P 500, 4 Dec 2026)
        const dd = []; for (let i = Math.max(1, r.a.i - 260); i <= r.a.i; i++) { if (FUT_ROWS.includes(id) && futRolls(id, s.t[i - 1], s.t[i]).length) continue;   // not a day's trading: the contract changed
          dd.push(chg(s, s.v[i - 1], s.v[i])); }
        const sdDay = dd.length > 60 ? Math.sqrt(dd.reduce((a, b) => a + b * b, 0) / dd.length) : null;
        const top = days.filter(d => d.chg != null).sort((a, b) => Math.abs(b.chg) - Math.abs(a.chg))[0];
        const ratio = top && sdDay ? Math.abs(top.chg) / sdDay : 0;
        const big_day = ratio >= 2 || (ratio >= 1.5 && Math.abs(top.chg) >= 2 * Math.abs(r.w || 0)) ? { day: top.day, d: top.d, chg: top.chg, times_usual: R(ratio, 1) } : null;
        rows.push({ id, label: wkLab(id), name: s.label, group: g ? g[0] : 'Asia focus',
          last: R(r.a.v, 4), last_txt: s.kind === 'yield' ? fmtNum(r.a.v, 2) + '%' : fmtVal(s, r.a.v), date: iso(r.a.t), day: WD[new Date(r.a.t).getUTCDay()],
          w: R(r.w, 2), w_txt: fmtChg(s, r.w), unit: s.kind === 'price' ? '%' : s.kind === 'yield' || s.unit === 'bp' ? 'bp' : 'points',
          ytd_txt: r.ytd == null ? null : fmtChg(s, r.ytd), z: z ? R(z.z, 1) : null, not_friday: !!r.late, days, big_day, source: s.source,
          w_quoted: r.wq == null ? null : R(r.wq, 2), roll: r.roll ? { contract: r.roll.contract, delivery: r.roll.delivery, changes: r.roll.changes, like_for_like_pct: R(r.w, 1), quoted_pct: R(r.wq, 1) } : null });
      }
      const blocks = {};
      for (const [g, key, anchor] of WK_BLOCKS) { const all = (WK_ROWS.find(x => x[0] === g) || [])[1] || []; blocks[key] = { name: g, rows: all, shown: wkPick(all, anchor) }; }
      blocks.asia = { name: 'Asia', rows: WK_ASIA_IDS, shown: WK_ASIA_IDS.filter(id => has(id)) };
      // what a reader would ask about: a shown row whose week was unusual (|z| ≥ 1.5), and any row of the block with a big single day
      for (const b of Object.values(blocks)) b.explain = b.rows.filter(id => { const x = rows.find(q => q.id === id); return x && !x.missing && ((b.shown.includes(id) && x.z != null && Math.abs(x.z) >= 1.5) || x.big_day); });
      const unusual = movers(1).slice(0, 10).map(m => ({ id: m.id, label: S[m.id].label, move: fmtMove(S[m.id], m.chg), z: R(m.z, 1), to: iso(m.t) }));
      const asia = wkAsia(end).map(r => ({ market: r.m, rate: r.rate && r.rate.txt, cpi: r.cpi && r.cpi.txt, fx: r.fx && r.fx.txt, equities: r.eq && r.eq.txt }));
      state.to = keep;
      const inWeek = d => { const t = Date.parse(d + 'T00:00:00Z'); return t > end - 7 * DAY && t <= end; };
      const releases = (CAL.events || []).filter(e => inWeek(e.d)).map(e => ({ d: e.d, region: e.region, name: e.name, important: !!e.hi, period: e.period || e.covers || null,
        actual: e.actual || null, prev: e.prev || null, source: e.src || null, url: e.url || null })).sort((a, b) => a.d.localeCompare(b.d));
      const now = fpSnap('now');
      const fed = FP && FP.target ? { target: FP.target, next: now && now.path.length ? { meeting: now.path[0].d, priced: now.path[0].odds } : null } : null;
      const from = end - 6 * DAY, to = end + 2 * DAY;   // Saturday before to Sunday after
      const news = NEWS && NEWS.items ? NEWS.items.filter(n => n.t && Date.parse(n.t) >= from && Date.parse(n.t) < to).map(n => ({ t: n.t, source: n.source, title: n.title, link: n.link })).sort((a, b) => a.t.localeCompare(b.t)) : [];
      const oldest = NEWS && NEWS.items && NEWS.items.length ? NEWS.items.map(n => n.t).filter(Boolean).sort()[0] : null;
      const spx = rows.find(r => r.id === 'SPX'), friday = iso(end);
      const late = rows.filter(r => !r.missing && r.not_friday).map(r => `${r.id} (${r.day} ${r.date})`);
      let complete = true, why = '';
      if (!spx || spx.missing) { complete = false; why = 'the S&P 500 is missing from the site'; }
      else if (spx.date !== friday && !holiday) { complete = false; why = `the S&P 500's latest close on the site is ${spx.day} ${spx.date}, not Friday's (${friday}): the site has not been refreshed since Friday's close, or the US market was shut on Friday`; }
      else if (upd && upd < end + 22 * 3600e3 && end === latestFri) { complete = false; why = `the site is stale: its data were last refreshed ${META.updated_utc}, before Friday's US close was in`; }
      return { v: 1, site: location.origin + location.pathname, read_utc: new Date().toISOString().slice(0, 16) + 'Z', data_refreshed: META.updated_utc || null,
        week_end: friday, week_from: iso(end - 4 * DAY), latest_week: iso(latestFri), complete, why, holiday_allowed: holiday,
        week_line: (weekLine(end) || {}).text || null, rows, blocks, late_rows: late, unusual, asia, releases, fed, headlines: news, headlines_since: oldest };
    }, [WEEK, HOLIDAY]);
      look = Math.max(look, Date.now() - t1);   // the longest look so far
      if (F.error || F.complete || Date.now() - T0 + 60000 + look > WAIT * 60000) break;   // another wait and look would not finish in time
      console.log(`Not ready yet after ${mins()} minutes: ${F.why}. Looking again in 60 seconds.`);
      await ctx.close(); await new Promise(r => setTimeout(r, 60000));
    }
    if (F.error) throw new Error(F.error);
    // the rows whose week the page shows like for like, differing from the quoted front-month figure (the page tags them "roll")
    F.rolls = F.rows.filter(r => !r.missing && r.roll && r.w != null && r.w_quoted != null && Math.abs(r.w - r.w_quoted) > 0.1)
      .map(r => ({ id: r.id, contract: r.roll.contract, delivery: r.roll.delivery, like_for_like_pct: r.roll.like_for_like_pct, quoted_pct: r.roll.quoted_pct, changes: r.roll.changes }));
    if (errors.length) console.warn('Page errors (the figures may still be fine):\n  ' + errors.slice(0, 5).join('\n  '));
    if (!F.complete) { console.log(`Not ready${WAIT ? ` after ${mins()} minutes` : ''}: ${F.why}. Nothing written; run again once the site has Friday's closes.`); await browser.close(); process.exit(2); }
    fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(F, null, 1));
    // a short reading for the writer
    const L = [];
    L.push(`Week to Friday ${F.week_end} (site data refreshed ${F.data_refreshed}). Facts written to ${OUT}.`);
    if (F.week_line) L.push('Week line: ' + F.week_line);
    for (const [key, b] of Object.entries(F.blocks)) {
      L.push(`\n${b.name.toUpperCase()} (key "${key}"; shown on the page: ${b.shown.join(', ')})`);
      for (const id of b.rows) { const r = F.rows.find(x => x.id === id); if (!r) continue;
        L.push(r.missing ? `  ${id}: missing` : `  ${id.padEnd(11)} ${r.label.padEnd(16)} ${String(r.last_txt).padStart(10)}  1W ${String(r.w_txt).padStart(7)}  ${r.z == null ? '' : (r.z >= 0 ? '+' : '') + r.z + 'σ'}${r.big_day ? `  BIG DAY ${r.big_day.day} ${r.big_day.chg > 0 ? '+' : ''}${r.big_day.chg} (${r.big_day.times_usual}× a usual day)` : ''}${r.not_friday ? `  (figure of ${r.day} ${r.date})` : ''}${b.shown.includes(id) ? '' : '  [not shown]'}`); }
      if (b.explain.length) L.push(`  → explain, or list under "none": ${b.explain.join(', ')}`);
    }
    for (const x of F.rolls) L.push(`\nCONTRACT ROLL: ${x.id}'s 1W on the page is like for like, the ${x.delivery} contract (${x.contract}): ${x.like_for_like_pct > 0 ? '+' : ''}${x.like_for_like_pct}%; front month to front month, as quoted: ${x.quoted_pct > 0 ? '+' : ''}${x.quoted_pct}%${x.changes.length ? ` (the contract changed on ${x.changes.join(', ')})` : ''}. The page tags it "roll"; a line on it explains the like-for-like move.`);
    L.push('\nMost unusual moves (vs 5-year weekly history): ' + F.unusual.map(u => `${u.label} ${u.move} (${u.z}σ)`).join('; '));
    const rel = F.releases.filter(r => r.actual);
    L.push(`\nReleases in the week with a figure (${rel.length}): ` + rel.map(r => `${r.d} ${r.region} ${r.name} ${r.actual}${r.prev ? ` (prev ${r.prev})` : ''}`).join('; '));
    if (F.fed) L.push(`Fed funds target ${F.fed.target.join('–')}%${F.fed.next ? `; futures price ${F.fed.next.priced} at the ${F.fed.next.meeting} meeting` : ''}.`);
    L.push(`Headlines in the week: ${F.headlines.length} (the file goes back to ${F.headlines_since || '–'}).`);
    console.log(L.join('\n'));
    await browser.close();
  } catch (e) { console.error('brief-facts failed: ' + e.message); await browser.close(); process.exit(1); }
})();
