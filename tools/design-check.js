// Design check: opens every page and sub-tab at 1440x900 and fails if the layout rules in CLAUDE.md are broken.
// Usage: serve docs/ (e.g. `cd docs && python3 -m http.server 8765`), then `node tools/design-check.js [url]`.
// Needs Playwright with Chromium. Exit code 1 when a rule is broken.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');

const URL = process.argv[2] || 'http://localhost:8765/';
const LIMITS = { height: 2300, tiles: 5, rows: 16, titleLines: 2, controls: 4, subtabBar: 48, firstCard: 260, phoneFirstCard: 380 };
// Design plan 2: the two pages read every day stay short (checked at 1440x900 and again at 1280x720)
const PAGE_CAPS = { 'overview|Today': 1350 };
// Design plan 12, Step 3: the Weekly brief's two pages, measured as the page itself (the article), at 1440 and 1280: "What moved and
// why" with today's file and with tools/brief/fixture.json (every limit tools/brief-check.js allows) served as the latest week's file;
// the Scoreboard keeps its Design plan 2 size (1,500px with the old frame). Each prints on exactly one A4 sheet, both on two.
const BRIEF_CAPS = { wkWhy: 1600, wkPage: 1304 };
// The caps are for a page whose week sentence fits on one line. On a busy week it takes a second line (15 Dec 2026: "Risk-off:
// world equities fell 0–4%, Malaysia breadth fell below 20%; the dollar rose while real yields fell."), which the page may add:
// the extra height of that sentence beyond its first line is allowed on top of the cap. The brief must still print on one A4 sheet.
const LEAD_EXTRA = root => { const l = [...(root || document).querySelectorAll('.wb-lead, .sv-lead h2')].find(e => e.offsetParent); if (!l) return 0;
  const lh = parseFloat(getComputedStyle(l).lineHeight) || 24; return Math.max(0, Math.round(l.getBoundingClientRect().height - lh)); };
const capNote = (cap, extra) => extra ? `${cap} + ${extra} for the week sentence’s second line` : `${cap}`;
// deliberate exceptions: [page, sub-tab label, rule]
const ALLOW = [
  ['overview', 'Where we are', 'rows'],          // the one-screen cross-asset snapshot is meant to show every asset class at once
  ['calendar', '*', 'rows'],                     // a calendar week can hold more than 16 releases; later weeks fold
  ['stress', 'Where everything stands', 'rows'], // grouped by block; cutting rows would hide whole blocks
  ['posvol', 'Positioning (CFTC)', 'rows'],      // grouped by asset class, same reason
  ['valuation', 'Scorecard', 'rows'],            // grouped by asset class, same reason
  ['weekly', '*', 'rows'],                       // the printable one-page brief
  ['health', '*', 'rows'],                       // a diagnostics page
  ['markets', 'Watchlist', 'rows'],              // 20 rows: ten risers plus ten fallers
  ['fixed', 'Income menu', 'rows'],              // grouped by asset class (cash, government, credit, equity income, options)
  ['alloc', 'Evidence board', 'rows'],           // Design plan 3: one grouped table of 13 assets (16 rows with the group rows)
  ['us', '*', 'first300'],                       // Design plan 2, Step 5: a group row sits above the sub-tab bar (limit 300px)
  ['regime', '*', 'first300'],
  ['overview', 'Today', 'first300'],             // Design plan 8: the week in one sentence (a 21px headline) takes two lines on a busy week
];
const allowed = (t, sub, rule) => ALLOW.some(([a, b, r]) => a === t && (b === '*' || b === sub) && r === rule);
// Design plan 8, Step 5 (cut): a visible tile line or source line that ends in "…" (fitTileLines and fitSource shorten them instead)
const CUT_JS = t => { const P = document.querySelector('#tab-' + t), vis = e => e.offsetParent && getComputedStyle(e).visibility !== 'hidden';
  return [...P.querySelectorAll('.kpi:not([hidden]) .k-label, .kpi:not([hidden]) .k-delta, .card > p.src:not(.open) .src-t, .card > p.src:not(.open) .src-d')]
    .filter(e => vis(e) && e.scrollWidth > e.clientWidth + 1).map(e => e.closest('.kpi') ? `tile “${e.textContent.trim().slice(0, 50)}”` : `source line of “${(e.closest('.card').querySelector('h2') || {}).textContent}”`); };

// Design plan 8, Step 0 (dup-fn): the page's scripts share one global scope, so a function declared twice is silently replaced
// by the later file (renderPbChart in port.js replaced the Playbook's, and its chart stopped drawing for five days)
function dupFunctions() {
  const DOCS = path.join(__dirname, '..', 'docs'), html = fs.readFileSync(path.join(DOCS, 'index.html'), 'utf8'), seen = {}, out = [];
  for (const [, src] of html.matchAll(/<script src="([^"]+)"/g)) {
    if (/^vendor\//.test(src) || !fs.existsSync(path.join(DOCS, src))) continue;
    fs.readFileSync(path.join(DOCS, src), 'utf8').split('\n').forEach((line, i) => {
      const m = line.match(/^(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/); if (!m) return;
      if (seen[m[1]]) out.push(`dup-fn: function ${m[1]} is declared in ${seen[m[1]]} and again in ${src}:${i + 1} (the later one replaces the first everywhere)`);
      else seen[m[1]] = `${src}:${i + 1}`;
    });
  }
  return out;
}

(async () => {
  const browser = await chromium.launch();
  const errors = [], sizes = {};
  const desktop = async () => { const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(URL + '#tab=overview');
    await page.waitForTimeout(6000); return page; };
  const page = await desktop();
  const tabs = await page.evaluate(() => [...new Set([...document.querySelectorAll('.tabs button[data-tab]:not([data-pin])')].map(b => b.dataset.tab))]);
  const problems = [...dupFunctions()];
  // The pages do not depend on one another, so they are read side by side (22 Dec 2026): JOBS browser pages take the next tab each, then
  // the small laptop, the brief and the phone run together. JOBS=1 reads one at a time; SIZES=file writes every height, to compare the two
  const JOBS = Math.max(1, +(process.env.JOBS || 3)), queue = [...tabs], found = {};
  const scan = async page => { for (let t; (t = queue.shift());) {
  const FIND = found[t] = [];   // Design plan 8, Step 4: what each card draws (series ids, first-column table rows), for search: docs/find.json
    await page.evaluate(t => setTab(t), t);
    await page.waitForTimeout(700);
    const subs = await page.evaluate(t => (SUBTABS[t] || (t === 'calendar' ? CAL_VIEWS : [[t]])).map(x => x[0]), t);
    for (let i = 0; i < subs.length; i++) {
      if (subs.length > 1) {
        await page.evaluate(([t, i]) => { if (SUBTABS[t]) setSub(t, i); else { state.sub[t] = i; renderTab(); } }, [t, i]);
        await page.waitForTimeout(600);
      }
      // Design plan 8, Step 0 (stuck): a card still saying "Loading" after eight seconds is stuck
      let stuck = [];
      for (let w = 0; w <= 16; w++) {
        stuck = await page.evaluate(t => [...document.querySelectorAll('#tab-' + t + ' .card')].filter(c => c.offsetParent)
          .filter(c => [...c.querySelectorAll('.empty')].some(e => e.offsetParent && /^\s*Loading/i.test(e.textContent)))
          .map(c => (c.querySelector('.card-head h2') || {}).textContent || '(untitled)'), t);
        if (!stuck.length) break; await page.waitForTimeout(500);
      }
      const m = await page.evaluate(t => {
        const P = document.querySelector('#tab-' + t), vis = e => e.offsetParent !== null && !e.hidden;
        const cards = [...P.querySelectorAll('.card')].filter(vis);
        const lines = e => { const cs = getComputedStyle(e), lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.25; return Math.round(e.getBoundingClientRect().height / lh); };
        return {
          height: document.documentElement.scrollHeight,
          subtabBar: (P.querySelector('.subtabs') || { offsetHeight: 0 }).offsetHeight,
          barHidden: (() => { const n = P.querySelector('.subtabs'); return !!n && n.scrollWidth > n.clientWidth + 2; })(),   // a sub-tab off-screen on a desktop
          firstCard: cards.length ? Math.round(cards[0].getBoundingClientRect().top + scrollY) : 0,
          tiles: [...P.querySelectorAll('.kpi')].filter(vis).length,
          tables: [...P.querySelectorAll('table')].filter(vis).map(tb => [...tb.querySelectorAll('tbody tr.row')].filter(vis).length),
          titles: cards.map(c => { const h = c.querySelector('.card-head h2'); return h ? [h.textContent, lines(h)] : null; }).filter(Boolean),
          // a half-width card alone on its row (Design plan 2, Step 3: layoutLone should have widened it)
          lone: [...P.querySelectorAll('.grid:not(.g3)')].filter(vis).flatMap(g => { const W = g.clientWidth, rows = {};
            [...g.children].filter(x => x.classList.contains('card') && vis(x)).forEach(x => { const r = x.getBoundingClientRect(); (rows[Math.round(r.top)] = rows[Math.round(r.top)] || []).push([r.width, (x.querySelector('h2') || {}).textContent]); });
            return Object.values(rows).filter(a => a.length === 1 && a[0][0] < W * 0.7).map(a => a[0][1]); }),
          // Design plan 8, Step 5 (text-right): a column of words aligned right (alignTables gives text columns class l)
          textRight: [...P.querySelectorAll('table')].filter(vis).flatMap(tb => { const rows = [...tb.querySelectorAll('tbody tr')].filter(r => vis(r) && ![...r.children].some(x => x.colSpan > 1)).slice(0, 30);
            const heads = [...tb.querySelectorAll('thead tr:last-child th')], n = Math.max(0, ...rows.map(r => r.children.length)), out = [];
            for (let ci = 0; ci < n; ci++) { const k = rows.map(r => r.children[ci]).filter(Boolean).map(c => [cellKind(c.textContent), getComputedStyle(c).textAlign]).filter(x => x[0]);
              const w = k.filter(x => x[0] === 'w'); if (k.length >= 3 && w.length >= k.length * 0.6 && w.filter(x => /right|end/.test(x[1])).length >= w.length * 0.6)
                out.push(`“${((tb.closest('.card') || document).querySelector('h2') || {}).textContent || 'table'}” column “${(heads[ci] || {}).textContent || ci + 1}”`); }
            return out; }),
          controls: cards.map(c => { const head = c.querySelector('.card-head'); if (!head) return null;
            const n = [...head.querySelectorAll('.card-tools > *, .card-actions > *')].filter(vis).length; return [(c.querySelector('h2') || {}).textContent, n]; }).filter(Boolean),
        };
      }, t);
      const where = `${t} › ${subs[i]}`;
      if (!allowed(t, subs[i], 'cut')) for (const x of await page.evaluate(CUT_JS, t)) problems.push(`${where}: cut: ${x} ends in “…”`);
      if (!allowed(t, subs[i], 'text-right')) for (const x of m.textRight) problems.push(`${where}: text-right: ${x} holds words but is aligned right`);
      for (const x of await page.evaluate(([t, sub]) => Object.entries(cards).filter(([, c]) => c.root.offsetParent && document.querySelector('#tab-' + t).contains(c.root))
        .map(([k, c]) => ({ k, tab: t, sub: SUBTABS[t] ? sub : '', title: c.titleEl.textContent,
          ids: [...new Set([...(c.used || []), ...[...(c.read || [])].map(s => s && s.id)])].filter(id => id && S_RAW[id] && S_RAW[id].label && !/_YOYc$|_at$|_qly$/.test(id)).slice(0, 60),
          rows: [...new Set([...c.root.querySelectorAll('tbody tr')].map(tr => ((tr.querySelector('td, th') || {}).textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60)).filter(Boolean))].slice(0, 40) })), [t, subs[i]]))
        if (!FIND.some(y => y.k === x.k)) FIND.push(x);
      for (const title of stuck) if (!allowed(t, subs[i], 'stuck')) problems.push(`${where}: stuck: card "${title}" still says "Loading" after 8 seconds`);
      if (m.height > LIMITS.height) problems.push(`${where}: page is ${m.height}px tall (limit ${LIMITS.height})`);
      sizes[where] = [m.height, m.firstCard, m.tiles];
      const cap = PAGE_CAPS[`${t}|${subs[i]}`];
      if (cap) { const extra = await page.evaluate(`(${LEAD_EXTRA})(document.querySelector('#tab-${t}'))`); if (m.height > cap + extra) problems.push(`${where}: page is ${m.height}px tall (Design plan 2 cap ${capNote(cap, extra)})`); }
      if (m.tiles > LIMITS.tiles) problems.push(`${where}: ${m.tiles} tiles (limit ${LIMITS.tiles})`);
      if (m.subtabBar > LIMITS.subtabBar) problems.push(`${where}: the sub-tab bar wraps (${m.subtabBar}px; it must stay on one line)`);
      const firstLimit = allowed(t, subs[i], 'first300') ? 300 : LIMITS.firstCard;
      if (m.firstCard > firstLimit && !allowed(t, subs[i], 'first')) problems.push(`${where}: the first card starts ${m.firstCard}px down (limit ${firstLimit})`);
      if (m.barHidden) problems.push(`${where}: the sub-tab bar hides tabs off-screen (Design plan 2, Step 5: group them)`);
      const maxRows = Math.max(0, ...m.tables);
      if (maxRows > LIMITS.rows && !allowed(t, subs[i], 'rows')) problems.push(`${where}: a table shows ${maxRows} rows at rest (limit ${LIMITS.rows}; add "Show all")`);
      if (m.lone.length && !allowed(t, subs[i], 'lone')) problems.push(`${where}: a half-width card sits alone on its row (${m.lone.join(', ')})`);
      for (const [title, n] of m.titles) if (n > LIMITS.titleLines) problems.push(`${where}: card title "${title}" wraps to ${n} lines`);
      for (const [title, n] of m.controls) if (n > LIMITS.controls) problems.push(`${where}: card "${title}" shows ${n} controls in its header (limit ${LIMITS.controls})`);
    }
  } };
  await Promise.all(Array.from({ length: JOBS }, async (_, k) => { const pg = k ? await desktop() : page; await scan(pg); if (k) await pg.close(); }));
  const FIND = []; for (const t of tabs) for (const x of found[t]) if (!FIND.some(y => y.k === x.k)) FIND.push(x);
  // Design plan 3, Step 1: the menu is a tree; with every group open and the region trees closed the list scrolls at most 200px
  const menu = await page.evaluate(() => { localStorage.setItem('sd-nav-fold-v1', '[]'); for (const p of Object.keys(NAV_OPEN)) navOpen(p, false); setTab('overview'); navGroupsApply();
    const n = document.querySelector('.side .tabs'); return { scroll: n.scrollHeight - n.clientHeight, heads: n.querySelectorAll('.nav-sec > .nav-head').length }; });
  if (!menu.heads) problems.push('menu: no group headers (.nav-sec > .nav-head): the tree markup is missing');
  if (menu.scroll > 200) problems.push(`menu: the page list scrolls ${menu.scroll}px at 1440x900 with every group open and the region trees closed (limit 200)`);
  // Design plan 13, Step 4 (roll): a futures row whose figure shown differs from the quoted one by more than 0.1 point carries the
  // "roll" tag, and no other does: Markets → Performance (Commodities, all rows) and the brief's rows, for the latest week and the two
  // weeks before (the dates where a recorded change of contract falls)
  const roll = await page.evaluate(() => {
    if (typeof FUT_ROWS === 'undefined') return ['FUT_ROWS is missing from the page'];
    const out = [], keep = [state.perfClass, state.perfSub, state.to], had3 = state.perfExtra.has('3M'); state.perfExtra.add('3M');   // 3M is off by default: shown here so that its tag is tested too
    setTab('markets'); setSub('markets', 0); state.perfClass = 'Commodities & crypto'; state.perfSub = 'All'; renderPerfTable();
    const rows = perfRows(), cols = ['1D', '1W', '1M', '3M', 'YTD', '1Y'];
    for (const tr of document.querySelectorAll('#tab-markets table tbody tr.row')) {
      const name = tr.querySelector('td.name'); if (!name) continue;
      const r = rows.find(x => FUT_ROWS.includes(x.id) && name.textContent.includes(x.s.label)); if (!r) continue;
      const want = cols.some(k => r.fut[k] && r.fut[k].lfl && Math.abs(r.fut[k].v - r.fut[k].q) > FUT_TAG_MIN), has = !!name.querySelector('.roll');
      if (want !== has) out.push(`Markets › Performance: ${r.id} ${want ? 'differs from the quoted figure but has no "roll" tag' : 'carries a "roll" tag but equals the quoted figure'}`);
    }
    for (let k = 0; k < 3; k++) {
      const end = lastFriday(keep[2]) - k * 7 * DAY; state.to = end;
      for (const id of FUT_ROWS.filter(x => has(x))) { const x = wkRow(id, end); if (!x || !x.r.fut) continue;
        const want = x.r.fut.lfl && Math.abs(x.r.fut.v - x.r.fut.q) > FUT_TAG_MIN, got = !!x.tr.querySelector('.roll');
        if (want !== got) out.push(`brief, week to ${iso(end)}: ${id} ${want ? 'shows the like-for-like week without a "roll" tag' : 'carries a "roll" tag but equals the quoted week'}`); }
    }
    [state.perfClass, state.perfSub, state.to] = keep; if (!had3) state.perfExtra.delete('3M'); return out;
  });
  for (const x of roll) problems.push(`roll: ${x}`);
  // Design plan 3, Step 3: the Evidence board is a tally of evidence, never advice: no buy, sell, overweight or recommend.
  // Design plan 4, Step 5: the same rule on the allocator, with the fund data loaded. Design plan 6 folded "Add a fund" into
  // Portfolio: the scan reads Portfolio with each of the three tabs of "Change the portfolio" open
  for (const sub of ['Evidence board', 'Portfolio']) {
    const advice = await page.evaluate(async sub => { goSub('alloc', sub);
      for (let i = 0; i < 40 && (sub !== 'Evidence board' && typeof FUNDS !== 'undefined' && !FUNDS); i++) await new Promise(r => setTimeout(r, 200));
      await new Promise(r => setTimeout(r, 1200));
      const vis = [];
      const read = () => vis.push(...[...document.querySelectorAll('#tab-alloc .card, #tab-alloc .kpis, #tab-alloc .po-bar, #tab-alloc .po-changes')].filter(e => e.offsetParent).map(e => e.textContent));   // textContent: folded notes included
      if (sub === 'Portfolio' && typeof state.poSide === 'object' && typeof cards.po_side === 'object') {
        for (const t of ['add', 'adjust', 'bench', 'cmp']) { state.poSide.tab = t; cards.po_side.render(); await new Promise(r => setTimeout(r, 300)); read(); }
        state.poSide.tab = 'add'; cards.po_side.render();
      } else read();
      const T = [...vis, ...(sub === 'Evidence board' ? (state.alRes || []).flatMap(x => Object.values(x.c).map(y => y.txt)) : [])].join(' ').replace(/not a recommendation/gi, '');
      return [...new Set((T.match(/\b(buy|buying|sell(?!-off)|selling|overweight|underweight|recommend\w*)\b/gi) || []).map(w => w.toLowerCase()))]; }, sub);
    if (advice.length) problems.push(`alloc › ${sub}: advice words on the page (${advice.join(', ')}); ${sub === 'Evidence board' ? 'the board is a tally of evidence' : 'the allocator is arithmetic on past returns'}, not a recommendation`);
  }
  // Design plan 14, Step 5: the step-down note is an illustration of terms quoted to the owner: no advice words on the sub-tab or on the
  // client sheet, with one quote and with two; the page's own words only (the shares' names are left out); every card says the terms are as quoted
  { const x = await page.evaluate(async () => { const wait = ms => new Promise(r => setTimeout(r, ms)), keep = JSON.parse(JSON.stringify(sdnGet())), out = [];
      await loadSPH(); goSub('sp', 'Step-down note'); await wait(1200);
      for (const on of [false, true]) { const T = JSON.parse(JSON.stringify(keep)); T.b.on = on; T.b.kiType = 'daily'; sdnSet(T); sdnRecalc(); await wait(500);
        const T0 = SDN_CARDS.map(k => cards[k].root.textContent); SDN_CARDS.forEach((k, i) => { if (!/as quoted to you; not a price from this dashboard/i.test(T0[i])) out.push(`${k} does not say "as quoted to you"`); });
        await sdnSheetOpen(); const sheet = document.getElementById('sdnSheet'), words = [...T0, sheet.textContent].join(' ').replace(/not an offer or advice/gi, '').replace(/not a forecast/gi, '');
        out.push(...[...new Set((words.match(/\b(buy|buying|sell|selling|overweight|underweight|recommend\w*|guarantee\w*|safe|risk-free|will (?:rise|fall|be called))\b/gi) || []).map(w => `the word "${w.toLowerCase()}"`))]);
        if (T.label && sheet.textContent.includes(T.label)) out.push('the private label is on the client sheet'); if (sheet.querySelectorAll('svg').length !== 2) out.push('the client sheet does not have its two charts'); sdnSheetClose(); }
      sdnSet(keep); sdnRecalc(); return [...new Set(out)]; });
    for (const w of x) problems.push(`sp › Step-down note: ${w}`); }
  // A "See also" link that names a card (data-card) must land on it: the card is on the sub-tab the link opens and is in view after
  // the click (9 Dec 2026: "Malaysia fund (EWM) flows" opened the top of Across Asia, the card a screen and a half below).
  { const sa = await page.evaluate(() => [...document.querySelectorAll('.see-also')].flatMap(d => [...d.querySelectorAll('a')].map((a, i) => ({ id: d.id, i, lab: a.textContent, key: a.dataset.card || '' }))).filter(x => x.key));
    if (!sa.length) problems.push('see also: no link names a card (seeAlso takes [label, tab, sub, card key])');
    for (const x of sa) {
      await page.evaluate(([id, i]) => document.querySelectorAll('#' + id + ' a')[i].click(), [x.id, x.i]); await page.waitForTimeout(1100);
      const r = await page.evaluate(k => { const c = cards[k]; if (!c) return { no: 'no such card' }; if (!c.root.offsetParent) return { no: 'the card is not on the sub-tab the link opens' };
        const b = c.root.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), vh: innerHeight }; }, x.key);
      if (r.no) problems.push(`see also "${x.lab}" (${x.id}) → ${x.key}: ${r.no}`);
      else if (r.top > r.vh - 200 || r.bottom < 200) problems.push(`see also "${x.lab}" (${x.id}) → ${x.key}: the card is out of view after the click (top ${r.top}px of ${r.vh})`);
    } }
  await page.close();
  const laptop = async () => {
  // the daily pages again on a small laptop (1280x720), and the brief on one A4 page
  const lap = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  lap.on('pageerror', e => errors.push(e.message));
  await lap.goto(URL + '#tab=overview'); await lap.waitForTimeout(5000);
  for (const [key, cap] of Object.entries(PAGE_CAPS)) {
    const [t, sub] = key.split('|');
    await lap.evaluate(([t, sub]) => { setTab(t); if (SUBTABS[t]) setSub(t, Math.max(0, SUBTABS[t].findIndex(x => x[0] === sub))); }, [t, sub]); await lap.waitForTimeout(1200);
    const h = await lap.evaluate(() => document.documentElement.scrollHeight), extra = await lap.evaluate(`(${LEAD_EXTRA})(document.querySelector('#tab-${t}'))`);
    if (h > cap + extra) problems.push(`${t} › ${sub} (1280x720): page is ${h}px tall (Design plan 2 cap ${capNote(cap, extra)})`);
  }
  for (const t of tabs) {   // Design plan 8, Step 5: no "…" in a tile or source line at 1280 either
    const n = await lap.evaluate(t => Math.max(1, (SUBTABS[t] || []).length), t);
    for (let i = 0; i < n; i++) {
      await lap.evaluate(([t, i]) => { setTab(t); if (SUBTABS[t]) setSub(t, i); }, [t, i]); await lap.waitForTimeout(500);
      const sub = await lap.evaluate(t => SUBTABS[t] ? SUBTABS[t][state.sub[t] || 0][0] : t, t);
      if (!allowed(t, sub, 'cut')) for (const x of await lap.evaluate(CUT_JS, t)) problems.push(`${t} › ${sub} (1280x720): cut: ${x} ends in “…”`);
    }
  }
  await lap.close(); };
  const brief = async () => {
  const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'brief', 'fixture.json'), 'utf8'));
  const pdfPages = async pg => { const pdf = await pg.pdf({ format: 'A4', printBackground: true }); return (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length; };
  for (const [W, H] of [[1440, 900], [1280, 720]]) for (const fx of [false, true]) {
    const pg = await browser.newPage({ viewport: { width: W, height: H } }); pg.on('pageerror', e => errors.push(e.message));
    let week = null;
    if (fx) {
      await pg.route('**/brief/index.json', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ weeks: week ? [week] : [] }) }));
      await pg.route(/\/brief\/\d{4}-\d{2}-\d{2}\.json/, r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ...fixture, week_end: week }) }));
    }
    await pg.goto(URL + '#tab=overview'); await pg.waitForTimeout(4000);
    week = await pg.evaluate(() => iso(lastFriday(state.latest)));
    await pg.evaluate(() => setTab('weekly')); await pg.waitForTimeout(2500);
    for (const [i, id, name] of [[0, 'wkWhy', 'What moved and why'], [1, 'wkPage', 'Scoreboard']]) {
      if (fx && i) continue;
      await pg.evaluate(i => setSub('weekly', i), i); await pg.waitForTimeout(800);
      const h = await pg.evaluate(id => Math.round(document.getElementById(id).getBoundingClientRect().height), id);
      const where = `weekly › ${name}${fx ? ' (drivers at their limits)' : ''} (${W}px)`;
      const extra = await pg.evaluate(`(${LEAD_EXTRA})(document.getElementById('${id}'))`);
      if (h > BRIEF_CAPS[id] + extra) problems.push(`${where}: the page is ${h}px (cap ${capNote(BRIEF_CAPS[id], extra)})`);
      if (W === 1280) { const n = await pdfPages(pg); if (n !== 1) problems.push(`${where}: prints on ${n} A4 sheets (it must fit on one)`); }
    }
    if (fx && W === 1280) {
      await pg.evaluate(() => document.getElementById('tab-weekly').classList.add('print-both'));
      const n = await pdfPages(pg); if (n !== 2) problems.push(`weekly › Print both: ${n} A4 sheets (it must be two)`);
    }
    await pg.close();
  }
  };
  const sheet = async () => {   // Design plan 14: the client sheet of the step-down note prints on one A4 page: one quote, two, and the longest case (four shares, 24 dates, both watched every day)
    const pg = await browser.newPage({ viewport: { width: 1280, height: 720 } }); pg.on('pageerror', e => errors.push(e.message));
    await pg.goto(URL + '#tab=sp'); await pg.waitForTimeout(5000);
    for (const [name, x] of [['one quote', {}], ['two quotes', { b: { on: true } }], ['four shares, 24 dates, two daily knock-ins', { ids: ['NVDA', 'AMD', 'AVGO', 'AAPL'], months: 24, step: 3, kiType: 'daily', strikeMode: 'above', strike: 80, b: { on: true, kiType: 'daily', ki: 60, cpn: 12.25 } }]]) {
      const ok = await pg.evaluate(async x => { sdnSet(sdnNorm({ ...SDN_DEF, ...x })); return sdnSheetOpen(); }, x), pdf = await pg.pdf({ format: 'A4', printBackground: true }), n = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
      if (!ok || n !== 1) problems.push(`sp › Step-down note, client sheet (${name}): ${ok ? `prints on ${n} A4 pages (it must fit on one)` : 'could not be built'}`);
      await pg.evaluate(() => sdnSheetClose());
    }
    await pg.close();
  };
  const small = async () => {
  // phone width (390px): sub-tab bars on one line, first card within reach, nothing scrolls the page sideways
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  phone.on('pageerror', e => errors.push(e.message));
  await phone.goto(URL + '#tab=overview'); await phone.waitForTimeout(5000);
  for (const t of tabs) {
    const n = await phone.evaluate(t => Math.max(1, (SUBTABS[t] || []).length), t);
    for (let i = 0; i < n; i++) {
      await phone.evaluate(([t, i]) => { setTab(t); if (SUBTABS[t]) setSub(t, i); }, [t, i]); await phone.waitForTimeout(350);
      const m = await phone.evaluate(t => { const P = document.querySelector('#tab-' + t), c = [...P.querySelectorAll('.card')].find(e => e.offsetParent);
        const lines = e => { const cs = getComputedStyle(e), lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.25; return Math.round(e.getBoundingClientRect().height / lh); };
        const squeezed = [...P.querySelectorAll('.card')].filter(e => e.offsetParent).map(e => e.querySelector('.card-head h2')).filter(h => h && lines(h) > 3).map(h => h.textContent);
        return { squeezed, bar: (P.querySelector('.subtabs') || { offsetHeight: 0 }).offsetHeight, first: c ? Math.round(c.getBoundingClientRect().top + scrollY) : 0, wide: document.documentElement.scrollWidth > innerWidth + 2, sub: SUBTABS[t] ? SUBTABS[t][state.sub[t] || 0][0] : t }; }, t);
      const where = `${t} › ${m.sub} (phone)`;
      if (m.bar > LIMITS.subtabBar) problems.push(`${where}: the sub-tab bar wraps (${m.bar}px)`);
      if (m.first > LIMITS.phoneFirstCard && !allowed(t, m.sub, 'first')) problems.push(`${where}: the first card starts ${m.first}px down (limit ${LIMITS.phoneFirstCard})`);
      if (m.wide) problems.push(`${where}: the page scrolls sideways`);
      for (const h of m.squeezed) problems.push(`${where}: card title "${h}" is squeezed onto more than 3 lines`);
      sizes[where] = [m.first];
    }
  }
  };
  if (JOBS > 1) await Promise.all([laptop(), brief(), small(), sheet()]); else { await laptop(); await brief(); await small(); await sheet(); }
  await browser.close();
  if (process.env.SIZES) fs.writeFileSync(process.env.SIZES, JSON.stringify(sizes));
  if (errors.length) problems.push(...[...new Set(errors)].map(e => 'script error: ' + e));
  // Design plan 12, Step 4: the Weekly brief's files (docs/brief/) and the fixture pass the writer's checker
  for (const a of [[], [path.join('tools', 'brief', 'fixture.json')]]) {
    try { require('child_process').execFileSync('node', [path.join(__dirname, 'brief-check.js'), ...a], { cwd: path.join(__dirname, '..'), stdio: 'pipe' }); }
    catch (e) { problems.push(`brief: node tools/brief-check.js ${a.join(' ')} fails:\n  ` + String(e.stdout || e.message).trim().split('\n').filter(l => /✗/.test(l)).join('\n  ')); }
  }
  if (problems.length) { console.log(`Design check: ${problems.length} problem(s)\n- ` + problems.join('\n- ')); process.exit(1); }
  // a passing check writes what each card draws, for search (commit it with the code)
  fs.writeFileSync(path.join(__dirname, '..', 'docs', 'find.json'), JSON.stringify({ made: new Date().toISOString().slice(0, 10), cards: FIND }));
  console.log(`Wrote docs/find.json: ${FIND.length} cards, ${FIND.reduce((n, x) => n + x.ids.length, 0)} series links, ${FIND.reduce((n, x) => n + x.rows.length, 0)} table rows.`);
  console.log(`Design check passed: ${tabs.length} pages, every sub-tab within the limits.`);
})();
