// Weekly brief checker (Design plan 12, Step 4): the guardrails in code for the "why" lines the scheduled writer drafts
// (tools/brief/WRITER.md). It fails on anything the page could not show on one A4 sheet or that breaks the writer's rules
// as far as code can tell: the schema and limits, row ids, sources (https, dated inside the week, two publishers or one first
// source from tools/brief/publishers.json), advice and forecast words, licensed figures, markup.
// Usage: node tools/brief-check.js                        every week listed in docs/brief/index.json, and the index itself
//        node tools/brief-check.js docs/brief/2026-12-04.json [--facts tools/brief/facts.json]
//        node tools/brief-check.js tools/brief/fixture.json  (the design check's fixture: dates are not checked)
// With --facts (default tools/brief/facts.json when it is for the same week) it also checks the rows against the facts the
// page shows. Exit 1 on any failure; warnings ("!") are for the writer to read, not failures.
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), BRIEF = path.join(ROOT, 'docs', 'brief');
const L = { summary: 360, blocks: 3, drivers: 9, about: 24, text: 240, flag: 60, sources: 3, notes: 1, note: 200, p: 40, rows: 4, none: 10, bytes: 12000 };
const KEYS = ['equities', 'rates', 'fx', 'commodities', 'asia'];
const TOP = ['v', 'week_end', 'written', 'writer', 'summary', 'blocks', 'none', 'notes'];
const DRV = ['about', 'rows', 'text', 'flag', 'sources'], SRC = ['p', 'd', 'u'];
const ADVICE = /\b(buy|buying|sell(?!-off)|selling|overweight|underweight|recommend\w*|should|ought to|must buy|time to)\b/gi;
// a claim about several days: fine only when a cited report covers every one of them (rule 7, the source checks of 10 Dec 2026)
const SPAN = /\b(every day|each day|all week|daily|(?:for|in) (?:two|three|four|five|\d) (?:straight |consecutive )?(?:days|sessions))\b/i;
const MARKUP = /[<>]|\]\(|\*\*|`|https?:\/\/|www\./i;
const LICENSED = /\b(S&P Global|HCOB|RatingDog|au Jibun|Jibun Bank|Markit|Conference Board|Redbook|TrendForce|DRAMeXchange|Wind Information|CRIC|CREIS|Vanda|Robinhood)\b/i;
const NEVER = /\b(Bravos)\b/i;   // the video channel reviewed in Design plan 10: never named or used
const DAY = 864e5;

// the rows each block may name, read from the page's own constants (one source of truth)
function pageRows() {
  const src = fs.readFileSync(path.join(ROOT, 'docs', 'app.js'), 'utf8');
  const grab = name => { const m = new RegExp(`const ${name} = (\\[[\\s\\S]*?\\]);`).exec(src); if (!m) throw new Error(`${name} not found in docs/app.js`); return vm.runInNewContext(m[1]); };
  const WK_ROWS = grab('WK_ROWS'), ASIA = grab('WK_ASIA_IDS');
  const byName = Object.fromEntries(WK_ROWS.map(([g, ids]) => [g, ids]));
  return { equities: byName['Equities'], rates: byName['Rates & credit'], fx: byName['FX'], commodities: byName['Commodities & vol'], asia: ASIA };
}
const PUB = JSON.parse(fs.readFileSync(path.join(__dirname, 'brief', 'publishers.json'), 'utf8')).publishers;
const pubOfHost = h => PUB.find(p => p.hosts.some(x => h === x || h.endsWith('.' + x)));
const pubByName = n => { const k = String(n || '').toLowerCase().trim(); return PUB.find(p => [p.name, ...(p.also || [])].some(x => x.toLowerCase() === k)); };
const SLD = /\.(com|co|gov|org|net|edu|ac)\.[a-z]{2}$/;
const domain = h => { const parts = h.split('.'); return parts.slice(SLD.test(h) ? -3 : -2).join('.'); };
const isoDay = s => /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z'));
const sentences = t => String(t).split(/(?<=[.;!?])\s+/);

function check(file, opts = {}) {
  const fail = [], warn = [], name = path.relative(ROOT, file);
  let raw, B;
  try { raw = fs.readFileSync(file, 'utf8'); B = JSON.parse(raw); } catch (e) { return { fail: [`${name}: not readable JSON (${e.message})`], warn }; }
  const F = (m) => fail.push(m), W = (m) => warn.push(m);
  if (Buffer.byteLength(raw) > L.bytes) F(`file is ${Buffer.byteLength(raw)} bytes (at most ${L.bytes})`);
  const fixture = B.week_end === 'FIXTURE';
  for (const k of Object.keys(B)) if (!TOP.includes(k)) F(`unknown field "${k}"`);
  if (B.v !== 1) F('v must be 1');
  let end = null;
  if (!fixture) {
    if (!isoDay(B.week_end)) F('week_end must be YYYY-MM-DD');
    else { end = Date.parse(B.week_end + 'T00:00:00Z'); if (new Date(end).getUTCDay() !== 5) F(`week_end ${B.week_end} is not a Friday`); }
    if (path.basename(file) !== `${B.week_end}.json`) F(`the file must be named ${B.week_end}.json`);
    const w = Date.parse(B.written);
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?Z$/.test(String(B.written)) || isNaN(w)) F('written must be a UTC time, e.g. 2026-12-05T01:20:00Z');
    else if (end != null && (w < end + 21 * 3600e3 || w > Date.now() + DAY)) F(`written (${B.written}) must fall after the Friday's US close and not in the future`);
  }
  if (typeof B.writer !== 'string' || !B.writer.trim() || B.writer.length > 60) F('writer must be a short name (at most 60 characters)');
  const text = (where, s, max, { empty = false } = {}) => {
    if (typeof s !== 'string') { F(`${where}: must be text`); return; }
    if (!empty && !s.trim()) F(`${where}: empty`);
    if (s.length > max) F(`${where}: ${s.length} characters (at most ${max})`);
    if (MARKUP.test(s)) F(`${where}: markup or a link in the text ("${(MARKUP.exec(s) || [''])[0]}"); links go in sources`);
    const adv = [...new Set((s.match(ADVICE) || []).map(x => x.toLowerCase()))];
    if (adv.length) F(`${where}: advice or forecast words (${adv.join(', ')}); attribute what reports say, never advise (rule 4)`);
    if (!/\.p$/.test(where) && SPAN.test(s)) W(`${where}: "${SPAN.exec(s)[0]}": a line speaks only for the days its reports cover; keep it only if a cited report says so (rule 7)`);
    if (NEVER.test(s)) F(`${where}: names a source the dashboard never uses`);
    for (const sen of sentences(s)) {
      if (LICENSED.test(sen) && /\d/.test(sen)) F(`${where}: a figure beside a licensed source (${LICENSED.exec(sen)[0]}); name the release, never its number (rule 6)`);
      else if (/\bPMI\b/.test(sen) && /\d/.test(sen) && !/\b(ISM|NBS|official|statistics bureau)\b/i.test(sen)) F(`${where}: a PMI figure that is not the ISM's or China's official one (S&P Global's PMIs are licensed; rule 6)`);
    }
    if (/\bwill\b/i.test(s)) W(`${where}: "will": only when a named source is quoted or priced as saying it (rule 4)`);
    if (/\d(\.\d+)?\s?(%|bp\b|basis points|percent)/i.test(s)) W(`${where}: a percentage or bp figure: fine from a linked report (payrolls, a tariff), never a dashboard row's own move (rule 5)`);
  };
  text('summary', B.summary, L.summary);
  const rowsOf = opts.rows, all = new Set(Object.values(rowsOf).flat()), named = new Set();
  const blocks = B.blocks;
  let total = 0;
  if (!blocks || typeof blocks !== 'object' || Array.isArray(blocks)) F('blocks must be an object');
  else for (const [key, list] of Object.entries(blocks)) {
    if (!KEYS.includes(key)) { F(`blocks.${key}: unknown block (${KEYS.join(', ')})`); continue; }
    if (!Array.isArray(list)) { F(`blocks.${key} must be a list`); continue; }
    if (list.length > L.blocks) F(`blocks.${key}: ${list.length} drivers (at most ${L.blocks})`);
    total += list.length;
    list.forEach((d, i) => {
      const at = `blocks.${key}[${i}]`;
      if (!d || typeof d !== 'object') { F(`${at}: must be an object`); return; }
      for (const k of Object.keys(d)) if (!DRV.includes(k)) F(`${at}: unknown field "${k}"`);
      text(`${at}.about`, d.about, L.about);
      text(`${at}.text`, d.text, L.text);
      text(`${at}.flag`, d.flag == null ? '' : d.flag, L.flag, { empty: true });
      if (!Array.isArray(d.rows) || !d.rows.length || d.rows.length > L.rows) F(`${at}.rows: one to ${L.rows} row ids`);
      else for (const id of d.rows) { if (!rowsOf[key].includes(id)) F(`${at}.rows: "${id}" is not a row of this block (${rowsOf[key].join(', ')})`); if (named.has(id)) W(`${at}.rows: ${id} already has a line (explain a row once)`); named.add(id); }
      const S = d.sources;
      if (!Array.isArray(S) || !S.length || S.length > L.sources) { F(`${at}.sources: one to ${L.sources} sources (rule 3)`); return; }
      const hosts = [], firsts = [];
      S.forEach((s, j) => {
        const sa = `${at}.sources[${j}]`;
        if (!s || typeof s !== 'object') { F(`${sa}: must be an object`); return; }
        for (const k of Object.keys(s)) if (!SRC.includes(k)) F(`${sa}: unknown field "${k}"`);
        text(`${sa}.p`, s.p, L.p);
        let u = null;
        try { u = new URL(String(s.u)); } catch (e) { F(`${sa}.u: not a link`); }
        if (u) {
          if (u.protocol !== 'https:') F(`${sa}.u: links must be https`);
          if (u.username || u.password) F(`${sa}.u: a link with a login in it`);
          if (/^(localhost|[\d.]+|\[[\d:a-f]+\])$/i.test(u.hostname) || !u.hostname.includes('.')) F(`${sa}.u: not a public web address`);
          const h = u.hostname.toLowerCase().replace(/^www\./, '');
          if (/(^|\.)spglobal\.com$/.test(h) && !/\/ratings\//i.test(u.pathname)) F(`${sa}.u: S&P Global pages other than ratings actions carry licensed PMI data (rule 6)`);
          if (/(^|\.)(youtube\.com|youtu\.be|tiktok\.com|x\.com|twitter\.com|facebook\.com|instagram\.com|reddit\.com)$/.test(h)) F(`${sa}.u: social media or video is not a report`);
          hosts.push(domain(h));
          const byHost = pubOfHost(h), byName = pubByName(s.p);
          if (byHost) firsts.push(byHost.name);
          else if (byName && byName.kind === 'wire') firsts.push(byName.name + ' (re-hosted)');
          if (byHost && byName && byHost !== byName && byName.kind !== 'wire') W(`${sa}: the link is on ${byHost.name}'s site but the publisher is given as "${s.p}"`);
        }
        if (!isoDay(String(s.d))) F(`${sa}.d: a date, YYYY-MM-DD`);
        else if (end != null) { const t = Date.parse(s.d + 'T00:00:00Z'); if (t < end - 6 * DAY || t > end + DAY) F(`${sa}.d: ${s.d} is outside the week (Saturday ${new Date(end - 6 * DAY).toISOString().slice(0, 10)} to Saturday ${new Date(end + DAY).toISOString().slice(0, 10)}; rule 1)`); }
      });
      const distinct = new Set(hosts).size;
      if (!firsts.length && distinct < 2) F(`${at}: needs two reports from different publishers, or one from the first-source list (rule 3)`);
      if (hosts.length !== new Set(hosts).size) W(`${at}: two sources from the same site count as one`);
      // review of the first four briefs (20 Dec 2026): six of 36 lines rested on smaller sites only; the rule allows it, the reviewer looks there first
      if (!firsts.length && distinct >= 2) W(`${at}: no wire, newspaper of record or first-hand source: look for the wire's own story (rule 3; WRITER.md step 4 says where copies are found)`);
    });
  }
  if (total > L.drivers) F(`${total} drivers (at most ${L.drivers} in all)`);
  if (B.none != null) {
    if (!Array.isArray(B.none) || B.none.length > L.none) F(`none: a list of at most ${L.none} row ids`);
    else for (const id of B.none) { if (!all.has(id)) F(`none: "${id}" is not a row of the brief`); if (named.has(id)) F(`none: "${id}" also has a driver`); }
  }
  if (B.notes != null) {
    if (!Array.isArray(B.notes) || B.notes.length > L.notes) F(`notes: at most ${L.notes}`);
    else B.notes.forEach((n, i) => text(`notes[${i}]`, n, L.note));
  }
  // against the facts the page shows (tools/brief-facts.js)
  const Fc = opts.facts;
  if (Fc && !fixture) {
    if (Fc.week_end !== B.week_end) W(`facts are for ${Fc.week_end}, not ${B.week_end}: rows not checked against them`);
    else {
      const R = Object.fromEntries(Fc.rows.map(r => [r.id, r]));
      for (const id of named) { const r = R[id]; if (!r || r.missing) F(`"${id}" has no figure on the page this week`); else if (r.z != null && Math.abs(r.z) < 0.3 && !r.big_day) W(`a driver for ${r.label}, which barely moved (${r.w_txt}, ${r.z}σ): is it worth a line?`); }
      for (const [key, list] of Object.entries(B.blocks || {})) for (const d of list || []) if (Fc.blocks[key] && !(d.rows || []).some(id => Fc.blocks[key].shown.includes(id))) W(`blocks.${key}: none of ${(d.rows || []).join(', ')} is in the block's table on the page (shown: ${Fc.blocks[key].shown.join(', ')})`);
      // what a reader would ask about and the brief says nothing on (9 Dec 2026: the first brief had no line on the S&P 500's Friday fall or
      // on Tuesday's jump in Treasury yields, both the main stories of the week): a line, or the row under "none"
      const noneSet = new Set(B.none || []);
      for (const [key, b] of Object.entries(Fc.blocks)) for (const id of b.explain || []) if (!named.has(id) && !noneSet.has(id)) { const r = R[id];
        W(`${b.name}: nothing on ${r.label} (${r.w_txt} on the week${r.z != null ? `, ${r.z}σ` : ''}${r.big_day ? `; ${r.big_day.day} ${r.big_day.chg > 0 ? '+' : ''}${r.big_day.chg}, ${r.big_day.times_usual}× a usual day` : ''}): explain it in a line, or list it under "none"`); }
      // a futures row whose week the page shows like for like (Design plan 13, Step 4: one contract, tagged "roll" on the page): a line
      // that names it must explain the like-for-like move when the quoted front-month figure points the other way
      for (const x of Fc.rolls || []) if (!x.error && named.has(x.id) && Math.sign(x.like_for_like_pct) !== Math.sign(x.quoted_pct ?? x.table_pct)) W(`${x.id} moved ${x.like_for_like_pct > 0 ? 'up' : 'down'} like for like (the page's 1W) but front month to front month, as quoted, it is ${(x.quoted_pct ?? x.table_pct) > 0 ? 'up' : 'down'}: the line must explain the like-for-like move`);
      for (const id of B.none || []) if (!Object.values(Fc.blocks).some(b => b.shown.includes(id))) W(`none: ${id} is not shown on the page, so its "no driver found" line is hidden`);
    }
  }
  return { fail, warn };
}

function main() {
  const args = process.argv.slice(2), fi = args.indexOf('--facts');
  const factsPath = fi >= 0 ? args[fi + 1] : path.join(__dirname, 'brief', 'facts.json');
  const files = args.filter((a, i) => !a.startsWith('--') && (fi < 0 || i !== fi + 1)).map(a => path.resolve(a));
  let facts = null; try { facts = JSON.parse(fs.readFileSync(factsPath, 'utf8')); } catch (e) { if (fi >= 0) { console.error(`cannot read ${factsPath}`); process.exit(1); } }
  const rows = pageRows(), out = [];
  if (!files.length) {   // the index and every week it lists
    let idx = null; try { idx = JSON.parse(fs.readFileSync(path.join(BRIEF, 'index.json'), 'utf8')); } catch (e) { out.push(['docs/brief/index.json', { fail: ['not readable JSON'], warn: [] }]); }
    if (idx) {
      const f = [];
      if (idx.v !== 1 || !Array.isArray(idx.weeks)) f.push('must be {"v": 1, "weeks": [...]}');
      else {
        if (idx.weeks.some(w => !isoDay(w))) f.push('weeks must be YYYY-MM-DD');
        if (new Set(idx.weeks).size !== idx.weeks.length) f.push('a week is listed twice');
        if (idx.weeks.join() !== [...idx.weeks].sort().reverse().join()) f.push('weeks must be newest first');
        for (const w of idx.weeks) if (!fs.existsSync(path.join(BRIEF, w + '.json'))) f.push(`${w} is listed but docs/brief/${w}.json is missing`);
        for (const n of fs.readdirSync(BRIEF)) if (/^\d{4}-\d\d-\d\d\.json$/.test(n) && !idx.weeks.includes(n.slice(0, 10))) f.push(`docs/brief/${n} is not listed, so the page never shows it`);
        idx.weeks.forEach(w => files.push(path.join(BRIEF, w + '.json')));
      }
      for (const n of fs.readdirSync(BRIEF)) if (n !== 'index.json' && !/^\d{4}-\d\d-\d\d\.json$/.test(n)) f.push(`docs/brief/${n}: only index.json and YYYY-MM-DD.json belong here`);
      out.push(['docs/brief/index.json', { fail: f, warn: [] }]);
    }
  }
  for (const f of files) if (fs.existsSync(f)) out.push([path.relative(ROOT, f), check(f, { rows, facts })]); else out.push([f, { fail: ['no such file'], warn: [] }]);
  let bad = 0;
  for (const [n, r] of out) {
    console.log(`${r.fail.length ? '✗' : '✓'} ${n}${r.fail.length ? `: ${r.fail.length} problem${r.fail.length > 1 ? 's' : ''}` : ''}`);
    r.fail.forEach(m => console.log('    ✗ ' + m)); r.warn.forEach(m => console.log('    ! ' + m));
    bad += r.fail.length;
  }
  if (bad) { console.log(`\nBrief check failed: ${bad} problem${bad > 1 ? 's' : ''}. Fix or drop what fails (tools/brief/WRITER.md).`); process.exit(1); }
  console.log(`\nBrief check passed (${out.length} file${out.length > 1 ? 's' : ''}).`);
}
if (require.main === module) main();
module.exports = { check, pageRows, L };
