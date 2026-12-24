// Click check (Design plan 8, Step 6): presses every control on the pages named (buttons, toggles, drop-downs, sliders,
// links), then on every card each date-range choice, each "⋯" menu item and the focus button, and that each lead button moves
// the line for every choice of the card's picker; fails on a script error or on a
// control that changes nothing visible (ALLOW lists the deliberate ones, with the reason).
// Usage: serve docs/ (e.g. `cd docs && python3 -m http.server 8765`), then
//   node tools/click-check.js            every page (about 35 minutes): run it before a plan's last push
//   node tools/click-check.js us,ai      only the pages a change touches
// Downloads, printing and new tabs are counted instead of performed; prompts are answered "Click check", confirms declined.
const { chromium } = require('playwright');
const URL = process.argv[3] || 'http://localhost:8765/';
const ONLY = process.argv[2] ? process.argv[2].split(',') : null;
// [card key or '*', label] of controls that may change nothing visible here, and why
const ALLOW = [
  ['*', /^Copy as text$|^Plain text (of the page that is open, )?for an email or chat$/, 'copies to the clipboard, which a test browser refuses (the page then shows the text)'],
  ['*', /^Delete this portfolio$/, 'asks to confirm first, and the check declines (with one portfolio saved it says why it cannot delete)'],
  ['idea_model', /^Search every building block/, '"＋ Add a holding" when the Add tab is already open only moves the cursor'],
  ['zin', /^Inflation$/, 'a toggle linked to the card beside it: it redraws that card'],
  ['nb_form', /^Add note$/, 'with the form empty there is nothing to add'],
  ['nb_table', /^Edit$/, 'the note saved from the step-down page is already open in the form'],
];
const allowed = (card, label) => ALLOW.some(([k, re]) => (k === '*' || k === card) && re.test(label));

(async () => {
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }), p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => (d.type() === 'prompt' ? d.accept('Click check') : d.dismiss()).catch(() => {}));   // prompts get a name; confirms are declined
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon/.test(m.text())) errs.push('console: ' + m.text().slice(0, 200)); });
  ctx.on('page', pg => { if (pg !== p) pg.close().catch(() => {}); });
  await p.addInitScript(() => {
    window.__fx = { dl: 0, open: 0, print: 0 }; window.print = () => { window.__fx.print++; }; window.open = () => { window.__fx.open++; return null; };
    const ac = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (this.download || /^blob:|^data:/.test(this.href)) { window.__fx.dl++; return; } if (this.target === '_blank') { window.__fx.open++; return; } return ac.call(this); };
  });
  await p.goto(URL + '#tab=overview'); await p.evaluate(() => localStorage.clear());
  await p.goto(URL + '#tab=overview'); await p.waitForTimeout(7000);
  await p.evaluate(() => {
    const vis = e => !!(e.offsetParent || e.getClientRects().length) && getComputedStyle(e).visibility !== 'hidden';
    const lab = e => (e.getAttribute('aria-label') || e.title || e.textContent || e.value || e.className || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    const own = e => { for (const [k, c] of Object.entries(cards)) if (c.root && c.root.contains(e)) return k; return ''; };
    window.__ck = { vis, lab, own,
      sig(tab) {   // a fingerprint of what the page shows: text, the open toggles, inputs, chart data and axes, counters
        const panel = document.querySelector('#tab-' + tab); let h = 0; const add = s => { for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; };
        add(panel.innerText); add(location.hash.replace(/&?(from|to|range)=[^&]*/g, ''));
        add(String(document.querySelectorAll('.pop:not([hidden]), .vdlg, .search-dlg:not([hidden]), dialog[open], .card.focus').length));   // dialogs open outside the page too
        add([...panel.querySelectorAll('.on, [aria-selected="true"], [aria-pressed="true"], [open], .sel, .card')].map(e => (e.className || '') + (e.hidden ? 'h' : '') + (e.textContent || '').length % 97).join(','));
        add([...panel.querySelectorAll('select, input')].map(e => e.type === 'checkbox' ? String(e.checked) : String(e.value)).join(','));
        for (const c of Object.values(cards)) { if (!c.root || !panel.contains(c.root) || !c.root.offsetParent) continue;
          for (const ch of [c.inst, c.poCh].filter(Boolean)) { try { const o = ch.getOption(); add(JSON.stringify([(o.series || []).map(s => [s.name, (s.data || []).length, JSON.stringify((s.data || [])[(s.data || []).length - 1] || '').slice(0, 50)]),
            (o.xAxis || []).map(a => [a.min, a.max]), (o.yAxis || []).map(a => [a.min, a.max]), (o.legend || []).map(l => l.selected)])); } catch (e) { add('x'); } } }
        add(JSON.stringify(window.__fx)); add(document.documentElement.dataset.theme || ''); return h; },
      list(tab) {   // the controls of the open sub-tab (rows of a table: at most two of each kind; navigation is tested once per page)
        const panel = document.querySelector('#tab-' + tab), out = [], seen = {}, rowSeen = {};
        for (const e of panel.querySelectorAll('button, select, a[href="#"], input[type=range], input[type=checkbox], summary')) {
          if (!vis(e) || e.disabled || e.closest('.subtabs, .pager, .subgroups, .card-actions, .card-menu')) continue;
          const card = own(e), tag = e.tagName + (e.tagName === 'INPUT' ? ':' + e.type : ''), label = lab(e), tr = e.closest('tr, li, .po-sugg');
          if (tr) { const rk = [card, tag, e.className, [...tr.children].findIndex(x => x.contains(e))].join('|'); rowSeen[rk] = (rowSeen[rk] || 0) + 1; if (rowSeen[rk] > 2) continue; }
          const key = [card, tag, label].join('|'), ord = seen[key] = (seen[key] ?? -1) + 1;
          out.push({ card, tag, label, ord, active: e.classList.contains('on') || e.getAttribute('aria-selected') === 'true' });
        }
        return out; },
      find(tab, d) { const scope = d.card && cards[d.card] ? cards[d.card].root : document.querySelector('#tab-' + tab); let n = 0;
        for (const e of scope.querySelectorAll(d.tag.split(':')[0].toLowerCase() + (d.tag.includes(':') ? `[type=${d.tag.split(':')[1]}]` : ''))) {
          if (!vis(e) || e.disabled || own(e) !== d.card || lab(e) !== d.label) continue; if (n++ === d.ord) return e; }
        return null; },
      act(e) { if (e.tagName === 'SELECT') { if (e.options.length < 2) return 'one option'; e.selectedIndex = (e.selectedIndex + 1) % e.options.length; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return 'select'; }
        if (e.tagName === 'INPUT' && e.type === 'range') { const lo = +e.min || 0, hi = +e.max || 100, v = +e.value, s = (hi - lo) * 0.2; e.value = String(v + s <= hi ? v + s : v - s); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return 'range'; }
        e.click(); return 'click'; },
      tidy() { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); for (const f of ['closeVDialog', 'closeSearch', 'closeQuickLook']) try { if (typeof window[f] === 'function') window[f](); } catch (e) { /* not open */ }
        document.querySelectorAll('.pop:not([hidden])').forEach(x => { x.hidden = true; }); document.querySelectorAll('.card.focus').forEach(x => x.classList.remove('focus')); document.body.click(); },
      async pops(tab, sub) {   // on every card: each date-range choice, each "⋯" menu item, the focus button
        const W = ms => new Promise(r => setTimeout(r, ms)), panel = document.querySelector('#tab-' + tab), out = { presses: 0, dead: [] };
        const csig = c => { let s = c.root.innerText.length + '|' + c.root.className + '|'; try { if (c.inst) { const o = c.inst.getOption(); s += JSON.stringify([(o.series || []).map(x => [(x.data || []).length, JSON.stringify((x.data || [])[0] || '').slice(0, 40)]), (o.xAxis || []).map(a => [a.min, a.max]), (o.yAxis || []).map(a => [a.min, a.max])]); } } catch (e) { /* drawn without ECharts */ }
          return s + '|' + window.__fx.dl + '|' + c.root.querySelectorAll('.y-panel:not([hidden]), .pop:not([hidden])').length; };
        const close = () => { document.body.click(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); };
        for (const [k, c] of Object.entries(cards)) {
          if (!c.root || !c.root.offsetParent || !panel.contains(c.root)) continue; const id = `${tab} › ${sub} · ${k} “${c.titleEl.textContent.slice(0, 30)}”`;
          const pill = c.root.querySelector('.range-pill');
          if (pill && pill.offsetParent) { const sigs = new Set(); let n = 0; pill.click(); await W(60); const m = c.root.querySelectorAll('.card-range.pop .presets button').length; close();
            for (let j = 0; j < m; j++) { pill.click(); await W(50); const bt = c.root.querySelectorAll('.card-range.pop .presets button')[j]; if (!bt) break; bt.click(); await W(110); sigs.add(csig(c)); n++; close(); }
            out.presses += n; if (n > 1 && sigs.size === 1) out.dead.push(id + ' · no date-range choice changes the card');
            pill.click(); await W(50); const rs = c.root.querySelector('.card-range.pop .reset'); if (rs) rs.click(); await W(90); close(); }
          const kb = c.root.querySelector('.kebab');
          if (kb && !kb.hidden && kb.offsetParent) { kb.click(); await W(60); const labels = [...c.root.querySelectorAll('.card-menu .menu-item')].filter(e => e.offsetParent).map(e => e.textContent.trim().slice(0, 30)); close();
            for (let j = 0; j < labels.length; j++) { kb.click(); await W(50); const it = [...c.root.querySelectorAll('.card-menu .menu-item')].filter(e => e.offsetParent)[j]; if (!it) continue;
              const before = csig(c); it.click(); await W(130); out.presses++; if (before === csig(c)) out.dead.push(id + ' · ⋯ ' + labels[j]);
              const yp = c.root.querySelector('.y-panel:not([hidden])'); if (yp) yp.hidden = true; close(); } }
          // a lead button ("Lead +Nm", "Best fit +Nm", "At its lead") must move the first line, for every choice of the card's
          // picker (1 Dec 2026: Micron's "Best fit +2m" lit up and drew nothing, which the highlight alone did not reveal)
          const leadSeg = [c.seg, c.seg2].find(sg => sg && sg.options && sg.options[0] && sg.options[0][1] === 'As measured');
          if (leadSeg && c.inst) {
            const pick = [c.seg, c.seg2].find(sg => sg && sg !== leadSeg && sg.options && !sg.select), keep = [state[leadSeg.key], pick ? state[pick.key] : null];
            const first = () => { const o = c.inst && c.inst.getOption(), x = o && o.series[0]; return x ? x.name + '|' + JSON.stringify((x.data || []).slice(-1)) : ''; };
            for (const v of pick ? pick.options.map(o => o[0]) : [null]) {
              if (pick) state[pick.key] = v; state[leadSeg.key] = '0'; c.render(); await W(60); const a = first();
              state[leadSeg.key] = '1'; c.render(); await W(60); const z = first(); out.presses++;
              const box = c.seg2El && leadSeg === c.seg2 ? c.seg2El : [...c.root.querySelectorAll('.card-tools .seg')].find(s => s.textContent.includes('As measured')), btn = box ? box.querySelectorAll('button')[1] : null;
              if (a === z && !(btn && (btn.title === 'No lead found' || !btn.offsetParent)))   // a view without a lead hides the button (excess bond premium, Recession odds)
                out.dead.push(`${id} · the lead button does not move the line${v != null ? ` (${v})` : ''}`);
            }
            state[leadSeg.key] = keep[0]; if (pick) state[pick.key] = keep[1]; c.render(); await W(40);
          }
          const fb = c.root.querySelector('.card-actions [title^="Focus"]');
          if (fb && !fb.hidden && fb.offsetParent) { fb.click(); await W(120); out.presses++; if (!c.root.classList.contains('focus')) out.dead.push(id + ' · focus does not open'); fb.click(); await W(100); c.root.classList.remove('focus'); }
        }
        return out; },
    };
  });
  const tabs = await p.evaluate(() => [...new Set([...document.querySelectorAll('.tabs button[data-tab]:not([data-pin])')].filter(x => !x.dataset.sys).map(x => x.dataset.tab))]);
  const problems = [], T = { controls: 0, pressed: 0, pops: 0, unfound: 0 };
  for (const tab of tabs) {
    if (ONLY && !ONLY.includes(tab)) continue;
    await p.evaluate(t => setTab(t), tab); await p.waitForTimeout(900);
    const nSub = await p.evaluate(t => (SUBTABS[t] || [1]).length, tab);
    for (let si = 0; si < nSub; si++) {
      const go = () => p.evaluate(([t, i]) => { if (state.tab !== t) setTab(t); if (SUBTABS[t] && (state.sub[t] || 0) !== i) setSub(t, i); }, [tab, si]);
      await go(); await p.waitForTimeout(1200);
      const sub = await p.evaluate(([t, i]) => SUBTABS[t] ? SUBTABS[t][i][0] : '(page)', [tab, si]);
      const list = await p.evaluate(t => __ck.list(t), tab), lost = [];
      const press = async d => {
        const before = await p.evaluate(t => __ck.sig(t), tab), e0 = errs.length;
        const did = await p.evaluate(([t, d]) => { const e = __ck.find(t, d); return e ? __ck.act(e) : null; }, [tab, d]).catch(e => 'threw: ' + e.message.split('\n')[0]);
        if (did == null) return false;
        T.pressed++; await p.waitForTimeout(380);
        const moved = await p.evaluate(([t, i]) => state.tab !== t || (state.sub[t] || 0) !== i, [tab, si]);
        const after = moved ? null : await p.evaluate(t => __ck.sig(t), tab), where = `${tab} › ${sub} · ${d.card || 'page'} · “${d.label}”`;
        if (errs.length > e0) problems.push(`${where}: script error: ${[...new Set(errs.slice(e0))].join(' | ').slice(0, 240)}`);
        else if (String(did).startsWith('threw')) problems.push(`${where}: ${did}`);
        else if (!moved && after === before && did !== 'one option' && !allowed(d.card, d.label)) problems.push(`${where}: changes nothing`);
        await p.evaluate(() => __ck.tidy()).catch(() => {});
        if (moved) { await go(); await p.waitForTimeout(700); }
        return true;
      };
      for (const d of list) { T.controls++; if (d.active) continue; if (!(await press(d))) lost.push(d); }
      if (lost.length) { await go(); await p.waitForTimeout(900); for (const d of lost) if (!(await press(d))) T.unfound++; }   // controls an earlier press redrew: once more
      await go(); await p.waitForTimeout(500);
      const e0 = errs.length, r = await p.evaluate(([t, s]) => __ck.pops(t, s), [tab, sub]);
      T.pops += r.presses; problems.push(...r.dead);
      if (errs.length > e0) problems.push(`${tab} › ${sub} (date ranges and menus): script error: ${[...new Set(errs.slice(e0))].join(' | ').slice(0, 240)}`);
      console.log(`${tab} › ${sub}: ${list.length} controls, ${r.presses} pop-up choices`);
    }
  }
  await browser.close();
  const sum = `${T.controls} controls (${T.pressed} presses), ${T.pops} date-range, menu and focus presses${T.unfound ? `, ${T.unfound} not found again after a redraw` : ''}`;
  if (problems.length) { console.log(`\nClick check: ${problems.length} problem(s) in ${sum}\n- ` + problems.join('\n- ')); process.exit(1); }
  console.log(`\nClick check passed: ${sum}; no script errors, every control does something.`);
})();
