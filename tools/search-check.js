// Search check (Design plan 8, Step 4): queries a strategist would type, each with the card, section or page it must reach in
// the first three results, plus the quick look and the speed of search. Run before every push, beside the design check.
// Usage: serve docs/ (e.g. `cd docs && python3 -m http.server 8765`), then `node tools/search-check.js [url]`.
// A result "reaches" a card when it is that card, or a series ("Data") that opens it; a section when it is that section or
// lives in it; a page when it opens that page. Several targets separated by "|" mean any of them. "none" = must find nothing.
// When a search comes up empty, add a line to SEARCH_ALIAS (docs/app.js) or a `kw` to the card, then a pair here.
const { chromium } = require('playwright');
const URL = process.argv[2] || 'http://localhost:8765/';
const PAIRS = [
  ['quits', 'card:lab_quits'], ['overtime', 'card:lab_hours'], ['payrolls', 'card:us_jobs'], ['jobless claims', 'card:claims'],
  ['JOLTS', 'card:lab_postings'], ['wages', 'card:lab_quits|card:au_wages'], ['shelter', 'card:inf_rents'], ['rent', 'card:inf_rents'],
  ['PPI', 'card:inf_ppi'], ['producer prices', 'card:inf_ppi'], ['PPI vs CPI', 'card:inf_ppi'], ['PPI CPI', 'card:inf_ppi'], ['PPI components', 'card:infl_parts'], ['ppi breakdown', 'card:infl_parts'], ['retail sales', 'card:us_retail'], ['housing starts', 'card:us_starts'],
  ['ISM', 'sub:us/ISM'], ['PMI', 'sub:regime/PMIs & surveys|card:ism_main'], ['Michigan', 'card:us_party'], ['saving rate', 'card:us_sav'],
  ['margin debt', 'card:us_margin'], ['M2', 'card:m2'], ['reverse repo', 'card:netliq|look:RRP'], ['fed funds', 'card:fp_path'],
  ['dot plot', 'sub:cbwatch/Path vs dots'], ['term premium', 'card:val_tp'], ['TIPS', 'mkt:REAL10Y|card:val_tp|card:us_usd_drv'],
  ['breakeven', 'card:real|card:us_be'], ['yield curve', 'card:curve'], ['2s10s', 'mkt:CURVE_2s10s|card:slopes'],
  ['credit spread', 'card:credit|card:sp_credit'], ['SLOOS', 'card:cc_std'], ['NFCI', 'card:nfci'], ['VIX', 'sub:posvol/After VIX spikes|card:vol_ts'],
  ['MOVE', 'card:evt_move'], ['put/call', 'card:sent_pc'], ['AAII', 'card:sent_aaii'], ['CFTC', 'sub:posvol/Positioning (CFTC)'],
  ['CAPE', 'card:val_cape'], ['P/E', 'page:valuation'], ['equity risk premium', 'card:val_erp'], ['EPS', 'card:pf_eps'],
  ['seasonality', 'sub:markets/Seasonality'], ['drawdown', 'sub:alloc/Drawdowns'], ['global money', 'card:gl_money'],
  ['credit impulse', 'card:cn_credit'], ['excess liquidity', 'card:gl_el'], ['palm oil', 'card:cm_palm'], ['ringgit', 'card:myrfx|sub:alloc/In ringgit'],
  ['USD/MYR', 'mkt:USDMYR|card:fx_my'], ['OPR', 'card:myrates'], ['MGS 10Y', 'card:my_mgs'], ['foreign holdings', 'card:my_nrdebt'],
  ['BNM reserves', 'card:my_resv'], ['excess bond premium', 'card:cc_ebp'], ['nowcast', 'card:inf_now'], ['CPI surprise', 'card:inf_surp'], ['regime odds', 'card:reg_odds'], ['Treasury auctions', 'card:us_auc'], ['news sentiment', 'card:us_news'], ['media tone', 'card:us_news'], ['bid to cover', 'card:us_auc'], ['mixed signals', 'card:ov_split'], ['basis trade', 'card:hf_basis'], ['easing breadth', 'card:cb_breadth'], ['real wages', 'card:us_realwage'], ['margin debt gdp', 'card:us_margin'], ['flight to safety', 'card:ss_ratio'], ['gold coverage', 'card:gold_base'], ['treasury holders', 'card:us_holders'], ['debt to gdp', 'card:us_debt'], ['china m2', 'card:gold_cn'], ['interest payments', 'card:us_int'], ['bond yields up a point', 'card:pb_chart'], ['history repeats', 'card:la_chart'], ['us debt', 'card:us_debt'], ['foreign bond flows', 'card:my_nrdebt'], ['3m klibor', 'card:my_klibor'], ['interest bill', 'card:us_int'], ['CPI components', 'card:infl_parts'], ['inflation breakdown', 'card:infl_parts'], ['KLIBOR', 'card:my_klibor'], ['SORA', 'card:sgrates|mkt:SORA3M'], ['Singapore NODX', 'card:sggrowth'], ['Korea exports', 'card:kr_trade'],
  ['memory', 'sub:ai/Memory'], ['DRAM', 'sub:ai/Memory|card:mem_px'], ['SK hynix', 'card:chip_mem|card:mem_lead|mkt:HYNIX'],
  ['H100', 'card:gpu_nvda|card:gpu_table|card:gpu_rent'], ['tokens', 'sub:ai/Token market'], ['China property', 'sub:cn/Property'],
  ['70 cities', 'sub:cn/Property'], ['new home prices', 'sub:cn/Property'], ['Tankan', 'card:jp_tankan'], ['NAIRU', 'card:au_nairu'],
  ['gilts', 'card:y10_uk'], ['Bund', 'card:y10_de'], ['tracking error', 'card:po_src|card:idea_modelchart'], ['FCN', 'page:sp'],
  ['autocall', 'page:sp'], ['step-down', 'sub:sp/Step-down note'], ['worst of', 'sub:sp/Step-down note'], ['knock-in', 'sub:sp/Step-down note'], ['knock-out', 'sub:sp/Step-down note'], ['DCI', 'sub:sp/FX & DCI'], ['watchlist', 'sub:markets/Watchlist'], ['calendar', 'page:calendar'],
  ['freight', 'card:cs_freight'], ['hedging cost', 'card:rg_hedge'], ['profits', 'sub:us/Profits'], ['200-day', 'sub:markets/Breadth & trend'],
  ['fiscal deficit', 'card:my_budget'], ['policy uncertainty', 'card:unc_us'], ['delinquencies', 'card:cc_delinq'], ['Germany', 'page:de'],
  ['silver miners', 'card:chip_silver'], ['global cycle', 'card:gl_cycle'],   // Design plan 9
  ['style tilts', 'card:gl_cycle'],   // the Styles view, 1 Dec 2026
  ['what moved', 'sub:weekly/What moved and why'], ['weekly brief', 'page:weekly|sub:weekly/What moved and why'],   // Design plan 12
  ['drivers', 'sub:weekly/What moved and why'], ['why markets moved', 'sub:weekly/What moved and why'],
  ['buybacks', 'none'], ['tariffs', 'none'],
];

(async () => {
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [], problems = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(URL + '#tab=overview'); await page.waitForTimeout(6000);
  // speed: opening search (building the index, find.json already loaded) and answering a query, under half a second
  const ms = await page.evaluate(async () => { await loadFind(); const t0 = performance.now(); openSearch(); renderSearch('core inflation'); const t = performance.now() - t0; closeSearch(); return Math.round(t); });
  if (ms > 500) problems.push(`search took ${ms}ms to open and answer (limit 500)`);
  const res = await page.evaluate(PAIRS => {
    const idx = searchIndex(), key = c => c ? Object.keys(cards).find(k => cards[k] === c) : null;
    const reach = x => { const t = new Set(); if (x.kind === 'Page') t.add('page:' + x.tab);
      if (x.kind === 'Market') { t.add('mkt:' + x.asset.id); t.add('page:markets'); }
      if (x.kind === 'Data' && !x.card) t.add('look:' + x.id);
      const k = key(x.card); if (k) t.add('card:' + k);
      const tab = x.tab, sub = x.sub; if (tab) t.add('page:' + tab); if (tab && sub != null && SUBTABS[tab] && SUBTABS[tab][sub]) t.add(`sub:${tab}/${SUBTABS[tab][sub][0]}`);
      return t; };
    return PAIRS.map(([q, want]) => { const r = searchFind(q, idx), top = r.slice(0, 3);
      const ok = want === 'none' ? r.length === 0 : want.split('|').some(w => top.some(x => reach(x).has(w)));
      return { q, want, ok, got: top.map(x => `${x.kind}: ${x.label}`).join(' · ') || 'nothing' }; });
  }, PAIRS);
  for (const r of res) if (!r.ok) problems.push(`"${r.q}" should reach ${r.want} in the first three; got ${r.got}`);
  // the quick look: one standard card for a series no chart draws, with its toggle, date and "Shown in" line
  const ql = await page.evaluate(async () => { const id = Object.keys(S_RAW).find(k => S_RAW[k].label && S_RAW[k].t && S_RAW[k].t.length > 100 && !findCardsFor(k).length && qlYoyOk(S_RAW[k]));
    openQuickLook(id); await new Promise(r => setTimeout(r, 400)); const c = cards.qlook, o = c.inst && c.inst.getOption();
    const lv = o ? o.series[0].data.length : 0; state.qlView = 'yoy'; c.render(); await new Promise(r => setTimeout(r, 200)); const o2 = c.inst.getOption();
    const out = { id, open: !$('#qlDlg').hidden, points: lv, yoyName: o2.series[0].name, date: c.srcDate.textContent, shown: $('#qlShown').textContent, csv: !!(c.csv && c.csv.length > 10) };
    state.qlView = 'lvl'; closeQuickLook(); return out; });
  if (!ql.id) problems.push('quick look: no series without a chart to test with');
  else {
    if (!ql.open || ql.points < 10) problems.push(`quick look for ${ql.id}: the chart did not draw (${ql.points} points)`);
    if (!/% YoY/.test(ql.yoyName)) problems.push(`quick look for ${ql.id}: "% on a year" did not switch the line`);
    if (!/Data to/.test(ql.date)) problems.push(`quick look for ${ql.id}: no "Data to" date`);
    if (!ql.csv) problems.push(`quick look for ${ql.id}: no CSV`);
  }
  // phone width: the search box and the quick look fit without scrolling sideways
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } }); phone.on('pageerror', e => errors.push(e.message));
  await phone.goto(URL + '#tab=overview'); await phone.waitForTimeout(5000);
  const ph = await phone.evaluate(async id => { openSearch(); renderSearch('memory'); const a = document.documentElement.scrollWidth > innerWidth + 2; closeSearch();
    openQuickLook(id); await new Promise(r => setTimeout(r, 400)); const box = $('#qlDlg .ql-box').getBoundingClientRect(); const b = box.right > innerWidth + 1 || document.documentElement.scrollWidth > innerWidth + 2; closeQuickLook();
    return { a, b }; }, ql.id || 'SPX');
  if (ph.a) problems.push('phone: the search box makes the page scroll sideways');
  if (ph.b) problems.push('phone: the quick look is wider than the screen');
  await browser.close();
  if (errors.length) problems.push(...[...new Set(errors)].map(e => 'script error: ' + e));
  const n = res.filter(r => r.ok).length;
  if (problems.length) { console.log(`Search check: ${problems.length} problem(s)\n- ` + problems.join('\n- ')); process.exit(1); }
  console.log(`Search check passed: ${n} of ${PAIRS.length} queries reach their target in the first three; search answers in ${ms}ms; quick look (${ql.id}) and phone width ok.`);
})();
