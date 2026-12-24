/* Strategist Dashboard. Plain JS + ECharts, no build step. */
'use strict';

const DAY = 864e5;
let S_USE = null, S_OBJ = null;   // while a card draws: series it looks up (ids) and series whose values it reads (objects), for its "Data to" date
const S_RAW = {};             // series store: id -> {id,label,group,kind,unit,source,note,t:[ms],v:[]}
const S = new Proxy(S_RAW, { get(o, k) { if (S_USE && typeof k === 'string' && k in o) S_USE.add(k); return o[k]; } });
let META = {};
const FONT = '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif';
const state = {
  tab: 'overview', preset: '3Y', from: null, to: null, latest: null, earliest: Date.UTC(2005, 0, 1),
  liqMode: 'level', gcbMode: 'level', ratesMode: 'yields',
  mktSel: ['SPX', 'SX5E', 'NKY', 'CSI300', 'STI'], selSlot: {},
  perfSort: null,
  corrA: 'SPX', corrB: 'UST10Y',
};
const cards = {};
// private data (watchlist, model portfolio, signal watch, structured notes) goes through the vault when it is set up (vault.js, WP70)
const pstore = () => (typeof VAULT_STORE !== 'undefined' ? VAULT_STORE : localStorage);

// ------------------------------------------------------------------ utils
const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined && v !== false) n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids) if (c != null) n.append(c);
  return n;
};
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tok = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const SLOTS = ['--s1', '--s2', '--s3', '--s4', '--s5', '--s6', '--s7', '--s8', '--s9', '--s10'];
const col = i => tok(SLOTS[i % SLOTS.length]);
// one colour per Asia-Pacific economy, the same on every chart (owner's request: readable, not limited to the house colours)
const COUNTRY_TOK = { MY: '--s1', SG: '--s2', AU: '--s3', KR: '--s4', TW: '--s5', CN: '--s6', IN: '--s7', ID: '--s8', JP: '--s9' };
const countryCol = id => { const m = /^([A-Z]{2})_/.exec(id); return m && COUNTRY_TOK[m[1]] ? tok(COUNTRY_TOK[m[1]]) : null; };

const iso = t => new Date(t).toISOString().slice(0, 10);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const nice = t => { const d = new Date(t); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
function addMonths(t, m) {
  const d = new Date(t), y = d.getUTCFullYear(), mo = d.getUTCMonth() + m, day = d.getUTCDate();
  const last = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  return Date.UTC(y, mo, Math.min(day, last));
}
let AX_FMT = null;   // set while a y-axis label is being formatted (see valAxis)
function fmtNum(v, dec) {
  if (v == null || !isFinite(v)) return '–';
  // axis labels: when the ticks fall between whole numbers (2.2, 2.4 …) show 2 decimals instead of a row of "2"s (owner's request)
  if (AX_FMT && dec < 2) { const p = 10 ** dec, x = v * p; if (Math.abs(x - Math.round(x)) > 1e-6 * Math.max(1, Math.abs(x))) AX_FMT.frac = true; if (AX_FMT.frac) dec = 2; }
  return v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
}
function autoDec(v) { const a = Math.abs(v); return a >= 1000 ? 0 : a >= 100 ? 1 : a >= 10 ? 2 : a >= 1 ? 3 : 4; }
function fmtVal(s, v) {
  if (v == null) return '–';
  switch (s.unit) {
    case '%': return fmtNum(v, 2) + '%';
    case 'USD tn': return '$' + fmtNum(v, 2) + 'tn';
    case 'bp': return fmtNum(v, 0) + 'bp';
    case 'idx': return fmtNum(v, Math.abs(v) < 10 ? 2 : 1);
    default: return fmtNum(v, autoDec(v));
  }
}
const sign = v => (v > 0 ? '+' : v < 0 ? '−' : '');
function fmtChg(s, c) {
  if (c == null || !isFinite(c)) return '–';
  const a = Math.abs(c);
  if (s.kind === 'price') return sign(c) + fmtNum(a, a >= 100 ? 0 : 1) + '%';
  if (s.kind === 'yield') return sign(c) + fmtNum(a, 0) + 'bp';
  if (s.unit === 'USD tn') return sign(c) + '$' + fmtNum(a * 1000, 0) + 'bn';
  if (s.unit === 'bp') return sign(c) + fmtNum(a, 0) + 'bp';
  if (s.unit === '%') return sign(c) + fmtNum(a, 2) + 'pp';
  return sign(c) + fmtNum(a, a >= 10 ? 1 : 2);
}

// ------------------------------------------------------------------ series access
function idxLE(s, x) {
  if (S_OBJ) S_OBJ.add(s);
  let lo = 0, hi = s.t.length - 1, ans = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (s.t[m] <= x) { ans = m; lo = m + 1; } else hi = m - 1; }
  return ans;
}
function asOf(s, x) { const i = idxLE(s, x); return i < 0 ? null : { t: s.t[i], v: s.v[i], i }; }
function pts(s, from, to) {
  const out = [];
  for (let i = Math.max(0, idxLE(s, from - 1) + 1); i < s.t.length && s.t[i] <= to; i++) out.push([s.t[i], s.v[i]]);
  return out;
}
function chg(s, base, last) {
  if (base == null || last == null) return null;
  if (s.kind === 'price') return (last / base - 1) * 100;
  if (s.kind === 'yield') return (last - base) * 100;
  return last - base;
}
const has = (...ids) => ids.every(id => S[id] && S[id].t.length);
function derive(id, label, unit, t, v, extra = {}) { return { id, label, unit, kind: 'level', source: '', t, v, ...extra }; }
// % change over k observations
function pctChangeK(s, k) {
  const t = [], v = [];
  for (let i = k; i < s.t.length; i++) { t.push(s.t[i]); v.push((s.v[i] / s.v[i - k] - 1) * 100); }
  return derive(s.id + '_pc' + k, s.label, '%', t, v);
}
// sample s at the dates of ref (as-of, no look-ahead)
function sampleAt(s, refT) {
  const t = [], v = [];
  for (const x of refT) { const a = asOf(s, x); if (a && x - a.t < 10 * DAY) { t.push(x); v.push(a.v); } }
  return derive(s.id + '_at', s.label, s.unit, t, v, { kind: s.kind });
}
function pearson(a, b) {
  const n = a.length; if (n < 3) return null;
  let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
  for (let i = 0; i < n; i++) { sa += a[i]; sb += b[i]; saa += a[i] * a[i]; sbb += b[i] * b[i]; sab += a[i] * b[i]; }
  const cov = sab - sa * sb / n, va = saa - sa * sa / n, vb = sbb - sb * sb / n;
  return va > 0 && vb > 0 ? cov / Math.sqrt(va * vb) : null;
}

// ------------------------------------------------------------------ cards & charts
function makeCard(parent, o) {
  const c = { ...o, inst: null, csv: null };
  c.range = o.defaultRange ? { preset: o.defaultRange } : null;   // null = the page default (3Y; the page-wide bar was removed 19 Nov 2026)
  const tools = el('div', { class: 'card-tools' });
  const segEl = sg => {
    if (sg.select) {   // compact drop-down (e.g. currency choice)
      const sel = el('select', { class: 'mini-select', 'aria-label': sg.label || 'Option', title: sg.label || '' });
      for (const [val, lab] of sg.options) sel.append(el('option', { value: val, text: lab }));
      sel.value = state[sg.key];
      sel.addEventListener('change', () => { state[sg.key] = sel.value; (sg.onchange || c.render)(); });
      if (sg === o.seg) c.segSel = sel;
      return sg.prefix ? el('label', { class: 'mini-label' }, el('span', { class: 'muted small', text: sg.prefix }), sel) : sel;
    }
    const seg = el('div', { class: 'seg', role: 'group' });
    for (const [val, lab] of sg.options) {
      const b = el('button', { type: 'button', text: lab, class: val === state[sg.key] ? 'on' : '' });
      b.addEventListener('click', () => {
        state[sg.key] = val;
        seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
        c.render();
      });
      seg.append(b);
    }
    return seg;
  };
  // a second toggle (seg2, e.g. "As measured / Lead +7m" beside a "vs" picker) sits with the first as one compact group
  if (o.seg && o.seg2) { c.seg2El = segEl(o.seg2); tools.append(el('div', { class: 'tool-row' }, segEl(o.seg), c.seg2El)); }
  else if (o.seg) tools.append(segEl(o.seg));
  // Design plan 11 (owner's rule, 7 Dec 2026): no typed lead. Where a lead may help, a slider moves the first series forward by whole
  // months; it starts at 0 on every visit and is neither stored nor put in the link
  if (o.shift) {
    const sh = o.shift, lab = el('span', { class: 'shift-lab', text: 'Shift: 0 months' });
    state[sh.key] = 0;
    const inp = el('input', { type: 'range', min: 0, max: sh.max || 24, step: 1, value: 0, 'aria-label': sh.label || 'Move the first series forward, months' });
    inp.addEventListener('input', () => { state[sh.key] = +inp.value; lab.textContent = `Shift: ${inp.value} month${inp.value === '1' ? '' : 's'}`; c.render(); });
    c.shiftEl = inp;
    tools.append(el('label', { class: 'shift-ctl', title: sh.label || '' }, lab, inp));
  }
  // rarely used tools live in one "⋯" menu; toggles stay visible in .card-tools
  c.yBtn = el('button', { class: 'menu-item', type: 'button', text: '↕ Y-axis range…', title: 'Y-axis: drag the axis numbers on the chart up or down to stretch or squeeze the scale (Shift-drag slides it, Ctrl + mouse wheel zooms, double-click resets; ↕ Auto in the header undoes it). Click here for exact values', onclick: () => { closePops(); toggleYPanel(c); } });
  c.menuEl = el('div', { class: 'card-menu pop', hidden: true, role: 'menu' }, c.yBtn,
    el('button', { class: 'menu-item', type: 'button', text: '⤓ Download PNG', title: 'Download chart as image', onclick: () => { closePops(); exportPNG(c); } }),
    el('button', { class: 'menu-item', type: 'button', text: '⤓ Download CSV', title: 'Download chart data', onclick: () => { closePops(); c.csv && downloadCSV(c.source || c.asOfText ? [...c.csv, [], ...(c.source ? [['Source: ' + c.source]] : []), ...(c.asOfText ? [[c.asOfText]] : [])] : c.csv, c.title); } }),
    el('div', { class: 'menu-src-wrap', hidden: true }, el('div', { class: 'pop-label', text: 'Source' }), c.srcMenu = el('div', { class: 'menu-src' })));
  const kebab = el('button', { class: 'ghost kebab', type: 'button', text: '⋯', title: 'More: y-axis range, downloads', 'aria-haspopup': 'menu', onclick: e => { e.stopPropagation(); togglePop(c.menuEl); } });
  const actions = el('div', { class: 'card-actions' });
  // shown only while a y-axis has been stretched, squeezed or typed in: one click back to automatic scaling
  c.yAuto = el('button', { class: 'ghost y-auto', type: 'button', text: '↕ Auto', hidden: true, title: 'Y-axis: back to automatic scaling',
    onclick: e => { e.stopPropagation(); yAutoReset(c); } });
  actions.append(c.yAuto);
  c.rangeEl = o.range === false ? null : buildCardRange(c);
  if (c.rangeEl) actions.append(c.rangePill);
  actions.append(el('button', { class: 'ghost', type: 'button', text: '⤢', title: 'Focus (enlarge for screenshots)', onclick: () => { c.root.classList.toggle('focus'); setTimeout(() => c.inst && c.inst.resize(), 0); } }),
    el('span', { class: 'pop-anchor' }, kebab, c.menuEl));
  c.titleEl = el('h2', { text: o.title });
  c.subEl = el('p', { class: 'muted small card-sub', text: o.sub || '' });
  c.subEl.addEventListener('click', () => c.subEl.classList.toggle('open'));
  c.subEl.addEventListener('mouseenter', () => { c.subEl.title = c.subEl.scrollHeight > c.subEl.clientHeight + 2 ? c.subEl.textContent + ' (click to expand)' : ''; });
  c.chartEl = el('div', { class: 'chart' });
  c.emptyEl = el('div', { class: 'empty', hidden: true });
  c.noteEl = el('p', { class: 'note', hidden: true });
  c.srcEl = el('p', { class: 'src' }, c.srcTxt = el('span', { class: 'src-t' }), c.srcDate = el('span', { class: 'src-d' }));
  c.root = el('div', { class: 'card' + (o.wide ? ' wide' : '') + (o.tall ? ' tall' : '') },
    el('div', { class: 'card-head' }, el('div', { class: 'card-title' }, c.titleEl), tools, actions), c.subEl,
    c.chartEl, c.emptyEl, c.yPanel = el('div', { class: 'y-panel', hidden: true }), c.noteEl, c.srcEl);
  c.srcTxt.addEventListener('click', () => { c.srcEl.classList.toggle('open'); if (c.srcEl.classList.contains('open')) c.srcTxt.textContent = 'Source: ' + c.source; else fitSource(c); });
  parent.append(c.root);
  setSource(c, o.source || '');
  c.render = () => {
    if (!subActive(c.root)) return;   // drawn when its sub-tab is opened
    const keep = [state.from, state.to];
    if (c.range) [state.from, state.to] = resolveRange(c.range);
    if (o.earliest != null && c.range && c.range.preset === 'MAX') state.from = typeof o.earliest === 'function' ? o.earliest() : o.earliest;
    c.lastRange = [state.from, state.to];
    // a hand-set y-axis fits one view: a new date range, toggle or layout goes back to automatic scaling
    const view = JSON.stringify([c.range, o.seg ? state[o.seg.key] : null, o.seg2 ? state[o.seg2.key] : null, c.pairMode || null]);
    if (c.yRange && c.viewKey != null && view !== c.viewKey) yAutoReset(c, false);
    c.viewKey = view;
    const prevUse = S_USE, prevObj = S_OBJ; S_USE = c.used = new Set(); S_OBJ = c.read = new Set(); c.asOf = null;
    try { o.render(c); applyYRange(c); } catch (e) { console.error(o.key, e); setEmpty(c, 'Could not draw this chart.'); }
    finally { [state.from, state.to] = keep; S_USE = prevUse; S_OBJ = prevObj; }
    if (!c.used.size && !c.read.size && c.usedPrev) [c.used, c.read] = c.usedPrev;   // a cached render reads nothing: keep the last lists
    c.usedPrev = [c.used, c.read]; try { showAsOf(c); } catch (e) { console.warn('as-of date', o.key, e); }
    alignTables(c.root); fitSource(c);   // Design plan 8, Step 5
    c.yBtn.hidden = !valueAxes(c).length;
    if (c.rangeEl) syncCardRange(c);
  };
  cards[o.key] = c;
  return c;
}
// ---- y-axis: hand-set min / max per axis (left, right), kept until reset
function valueAxes(c) {   // [{i, name, extent:[lo,hi]}] for the chart's numeric y axes
  if (!c.inst || c.chartEl.hidden) return [];
  const opt = c.inst.getOption(), out = [];
  (opt.yAxis || []).forEach((ax, i) => {
    if (ax.type !== 'value' || ax.show === false) return;
    let ext = null;
    try { ext = c.inst.getModel().getComponent('yAxis', i).axis.scale.getExtent(); } catch (e) { /* not drawn yet */ }
    const name = (opt.yAxis.length > 1 ? (ax.position === 'right' ? (ax.offset ? 'Outer right' : 'Right') : i === 0 ? 'Left' : 'Lower') : 'Y') + ' axis';
    out.push({ i, name, ext });
  });
  return out;
}
// ---- TradingView-style y-axis: drag the axis numbers up/down to stretch or squeeze the scale,
// Shift-drag to slide it, Ctrl + mouse wheel to zoom at the pointer (plain wheel scrolls the page), double-click or ↕ Auto to reset.
function axisAt(c, x, y) {   // the numeric y axis whose label strip is under the pointer, or null
  const ch = c.inst, opt = ch.getOption(), n = (opt.yAxis || []).length;
  let best = null;
  for (let i = 0; i < n; i++) {
    let m, rect, ext;
    try { m = ch.getModel().getComponent('yAxis', i); if (!m || m.get('type') !== 'value') continue;
      if (m.get('show') === false) continue;
      rect = m.getCoordSysModel().coordinateSystem.getRect(); ext = m.axis.scale.getExtent(); } catch (e) { continue; }
    if (y < rect.y - 6 || y > rect.y + rect.height + 6) continue;
    const right = m.axis.position === 'right', off = +m.get('offset') || 0;
    const hit = right ? (x >= rect.x + rect.width + off && x <= rect.x + rect.width + off + 80) : (x <= rect.x - off && x >= rect.x - off - 80);
    if (hit && (!best || off > best.off)) best = { i, rect, ext: [ext[0], ext[1]], off };   // two right axes: the outer one wins over its own numbers
  }
  return best;
}
function setAxisRange(c, i, lo, hi) {
  if (!(hi > lo) || !isFinite(lo) || !isFinite(hi)) return;
  c.yRange = c.yRange || {};
  c.yRange[i] = { min: lo, max: hi, drag: true };
  const n = (c.inst.getOption().yAxis || []).length, patch = [];
  // a dragged range rarely ends on round numbers, so the two end labels are hidden to keep the axis tidy
  for (let k = 0; k < n; k++) patch.push(k === i ? { min: lo, max: hi, axisLabel: { showMinLabel: false, showMaxLabel: false } } : {});
  c.inst.setOption({ yAxis: patch });
  c.yBtn.classList.add('on'); c.yAuto.hidden = false;
  if (!c.yPanel.hidden) c.yPanel.hidden = true;
}
function attachAxisDrag(c) {
  const zr = c.inst.getZr();
  let drag = null;
  zr.on('mousedown', e => {
    const a = axisAt(c, e.offsetX, e.offsetY); if (!a) return;
    drag = { ...a, y0: e.offsetY, pan: !!(e.event && e.event.shiftKey) };
    if (e.event && e.event.preventDefault) e.event.preventDefault();
  });
  zr.on('mousemove', e => {
    if (!drag) { if (axisAt(c, e.offsetX, e.offsetY)) zr.setCursorStyle('ns-resize'); return; }
    zr.setCursorStyle('ns-resize');
    const dy = e.offsetY - drag.y0, [lo, hi] = drag.ext, span = hi - lo;
    if (drag.pan) { const d = dy / drag.rect.height * span; setAxisRange(c, drag.i, lo + d, hi + d); }
    else { const f = Math.exp(dy / 160), mid = (lo + hi) / 2; setAxisRange(c, drag.i, mid - span / 2 * f, mid + span / 2 * f); }   // down = squeeze, up = stretch
  });
  const end = () => { drag = null; };
  zr.on('mouseup', end); zr.on('globalout', end);
  zr.on('mousewheel', e => {
    // plain scrolling scrolls the page; Ctrl (or ⌘) + wheel over the axis numbers zooms the axis
    if (!(e.event && (e.event.ctrlKey || e.event.metaKey))) return;
    const a = axisAt(c, e.offsetX, e.offsetY); if (!a) return;
    if (e.event) { e.event.preventDefault && e.event.preventDefault(); e.event.stopPropagation && e.event.stopPropagation(); }
    const [lo, hi] = a.ext, span = hi - lo, f = e.wheelDelta > 0 ? 0.88 : 1 / 0.88;
    const at = hi - (e.offsetY - a.rect.y) / a.rect.height * span;   // value under the pointer stays put
    setAxisRange(c, a.i, at - (at - lo) * f, at + (hi - at) * f);
  });
  zr.on('dblclick', e => {
    const a = axisAt(c, e.offsetX, e.offsetY); if (!a || !c.yRange) return;
    delete c.yRange[a.i];
    if (!Object.keys(c.yRange).length) { c.yRange = null; c.yBtn.classList.remove('on'); c.yAuto.hidden = true; }
    c.render();
  });
}
function yManual(c) { return !!c.yRange && Object.values(c.yRange).some(r => r && (r.min != null || r.max != null)); }
function yAutoReset(c, redraw = true) {
  c.yRange = null; c.yBtn.classList.remove('on'); c.yAuto.hidden = true; if (c.yPanel) c.yPanel.hidden = true;
  if (redraw) c.render();
}
function applyYRange(c) {
  if (c.yAuto) c.yAuto.hidden = !yManual(c);
  if (!c.yRange || !c.inst || c.chartEl.hidden) return;
  const n = (c.inst.getOption().yAxis || []).length;
  const patch = [];
  for (let i = 0; i < n; i++) {
    const r = c.yRange[i];
    const q = {}; if (r && r.min != null) q.min = r.min; if (r && r.max != null) q.max = r.max;
    if (r && r.drag) q.axisLabel = { showMinLabel: false, showMaxLabel: false };
    patch.push(q);
  }
  c.inst.setOption({ yAxis: patch });
  c.yBtn.classList.toggle('on', Object.values(c.yRange).some(r => r && (r.min != null || r.max != null)));
}
function toggleYPanel(c) {
  if (!c.yPanel.hidden) { c.yPanel.hidden = true; return; }
  const axes = valueAxes(c);
  c.yPanel.replaceChildren();
  if (!axes.length) { c.yPanel.append(el('span', { class: 'muted small', text: 'This view has no numeric y-axis to adjust.' })); c.yPanel.hidden = false; return; }
  const inputs = [];
  const dec = v => Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 1 ? 2 : 4;
  for (const a of axes) {
    const cur = (c.yRange && c.yRange[a.i]) || {};
    const lo = el('input', { type: 'number', step: 'any', 'aria-label': a.name + ' minimum', placeholder: a.ext ? (+a.ext[0].toFixed(dec(a.ext[0]))).toString() : 'auto' });
    const hi = el('input', { type: 'number', step: 'any', 'aria-label': a.name + ' maximum', placeholder: a.ext ? (+a.ext[1].toFixed(dec(a.ext[1]))).toString() : 'auto' });
    if (cur.min != null) lo.value = cur.min; if (cur.max != null) hi.value = cur.max;
    inputs.push([a.i, lo, hi]);
    c.yPanel.append(el('span', { class: 'y-axis' }, el('b', { class: 'small', text: a.name }), el('span', { class: 'muted small', text: 'min' }), lo, el('span', { class: 'muted small', text: 'max' }), hi));
  }
  const apply = () => {
    c.yRange = {};
    for (const [i, lo, hi] of inputs) {
      const a = lo.value === '' ? null : +lo.value, b = hi.value === '' ? null : +hi.value;
      if (a != null && b != null && a >= b) continue;
      c.yRange[i] = { min: a, max: b };
    }
    c.render();
  };
  inputs.forEach(([, lo, hi]) => [lo, hi].forEach(x => x.addEventListener('keydown', e => { if (e.key === 'Enter') apply(); })));
  c.yPanel.append(el('button', { type: 'button', text: 'Apply', onclick: apply }),
    el('button', { type: 'button', class: 'ghost', text: 'Auto', title: 'Back to automatic scaling', onclick: () => { c.yRange = null; c.yBtn.classList.remove('on'); c.yAuto.hidden = true; c.yPanel.hidden = true; c.render(); } }),
    el('span', { class: 'muted small', text: 'Blank = automatic. Grey numbers show the current range. Tip: you can also drag the axis numbers on the chart (double-click the axis to reset).' }));
  c.yPanel.hidden = false;
}
const SRC_KEEP = /Cboe|Vast\.ai|GetDeploying|Zillow/i;   // credits the data licences ask to show beside the chart
function setSource(c, txt) {
  c.source = txt; c.srcTxt.textContent = txt ? 'Source: ' + txt : ''; c.srcEl.hidden = !txt && !c.srcDate.textContent; c.srcTxt.title = txt ? 'Source: ' + txt + ' (click to show in full)' : '';
  if (c.srcMenu) { c.srcMenu.textContent = txt || ''; c.srcMenu.parentElement.hidden = !txt; }
  if (c.root) c.root.classList.toggle('src-keep', !!txt && SRC_KEEP.test(txt));
}
// "Data to …": the latest observation (up to the card's end date) of every series the card read while drawing,
// one date per frequency (daily dates, months for monthly data, quarters, years). Hover lists each series.
// A render can also give its own date with setAsOf(c, t) (data that is not in the series store).
function freqOf(s) {
  const n = s.t.length; if (n < 2) return 'd';
  const g = []; for (let i = Math.max(1, n - 6); i < n; i++) g.push(s.t[i] - s.t[i - 1]);
  g.sort((a, b) => a - b); const m = g[g.length >> 1] / DAY;
  return m <= 4 ? 'd' : m <= 10 ? 'w' : m <= 45 ? 'm' : m <= 130 ? 'q' : 'y';
}
const FREQ_NAME = { d: 'daily', w: 'weekly', m: 'monthly', q: 'quarterly', y: 'annual' };
function dateLab(t, f) { const d = new Date(t); return f === 'm' ? monthLab(t) : f === 'q' ? `Q${Math.floor(d.getUTCMonth() / 3) + 1} ${d.getUTCFullYear()}` : f === 'y' ? String(d.getUTCFullYear()) : nice(t); }
function setAsOf(c, t, f = 'd', only = false) { c.asOf = t ? { t: typeof t === 'number' ? t : Date.parse(t), f, only } : null; }   // only: this date alone, whatever else the card read
// cards built from a data file rather than the series store: the file's own date ("Updated …" when it is a fetch time)
const utcT = x => x ? Date.parse(String(x).replace(' UTC', 'Z').replace(' ', 'T')) : NaN;
const ASOF_FILES = [
  [/^(ai_|tm_models$)/, () => AI && ['Updated', utcT(AI.updated_utc)]],
  [/^headlines$/, () => NEWS && ['Updated', utcT(NEWS.updated_utc)]],
  [/^cal/, () => CAL && ['Updated', utcT(CAL.generated)]],
  [/^(sig_(?!how)|ov_signals$)/, () => SIG && ['Updated', utcT(SIG.generated)]],
  [/^fp_/, () => FP && ['Futures prices of', utcT(FP.generated)]],
  [/^st_/, () => STR && STR.snapshot && ['Data to', Math.max(...STR.snapshot.map(x => Date.parse(x.asof) || 0))]],
  [/^sg_grid$/, () => SIGN && ['Updated', utcT(META.updated_utc)]],
  [/^sp_(term|baskets)$/, () => typeof SPD !== 'undefined' && SPD && SPD._meta && ['Updated', utcT(SPD._meta.fetched_utc)]],
  [/^shifts$/, () => ['Data to', state.to || state.latest]],
];
function showAsOf(c) {
  const to = c.lastRange ? c.lastRange[1] : state.to, rows = [];
  if (!c.emptyEl.hidden) { c.srcDate.textContent = ''; c.srcEl.hidden = !c.source; c.asOfText = ''; return; }
  // series whose values were read; if none (a render that works on raw arrays), every series it looked up
  const list = c.read && c.read.size ? [...c.read] : [...(c.used || [])].map(id => S_RAW[id]), seen = new Set();
  for (let s of list) { if (s && s._src) s = s._src;   /* a series moved forward to show a lead: date it by the data itself */
    if (!s || !s.t || !s.t.length || seen.has(s)) continue; seen.add(s); const i = idxLE(s, to == null ? Infinity : to); if (i >= 0) rows.push({ id: s.id, s, t: s.t[i], f: freqOf(s) }); }
  const best = {};
  for (const r of rows) if (!best[r.f] || r.t > best[r.f]) best[r.f] = r.t;
  if (c.asOf && !isNaN(c.asOf.t) && (!best[c.asOf.f] || c.asOf.t > best[c.asOf.f])) best[c.asOf.f] = c.asOf.t;
  if (c.asOf && c.asOf.only && !isNaN(c.asOf.t)) { for (const f in best) delete best[f]; best[c.asOf.f] = c.asOf.t; }
  if (best.d && best.w && best.d - best.w < 10 * DAY) delete best.w;   // a weekly series a few days behind the daily ones adds nothing
  let fs = Object.keys(best).sort((a, b) => 'dwmqy'.indexOf(a) - 'dwmqy'.indexOf(b));
  if (fs.length > 3) fs = [fs[0], ...fs.slice(-2)];   // the freshest, then the two slowest kinds; the rest are in the tooltip
  let file = null;
  if (!fs.length) { const m = ASOF_FILES.find(([re]) => re.test(c.key)); file = m && m[1](); }
  const txt = file && file[1] > 0 ? `${file[0]} ${nice(file[1])}` : !fs.length ? '' : fs.length === 1 ? 'Data to ' + dateLab(best[fs[0]], fs[0]) : 'Data to ' + fs.map(f => `${dateLab(best[f], f)} (${FREQ_NAME[f]})`).join(' · ');
  c.asOfText = txt; c.srcDate.textContent = txt; c.srcEl.hidden = !c.source && !txt;
  fitSource(c);   // Design plan 8: cards that set their date outside c.render (renderMktCharts, the shifts list) refit too
  rows.sort((a, b) => b.t - a.t);
  c.srcDate.title = rows.length ? 'Latest observation of each series on this card:\n' + rows.slice(0, 15).map(r => `${r.s.short || r.s.label || r.id || 'calculated series'}: ${dateLab(r.t, r.f)}`).join('\n') + (rows.length > 15 ? `\n… and ${rows.length - 15} more` : '') + (META.updated_utc ? `\n\nSite data refreshed ${META.updated_utc}` : '') : '';
}
function srcOf(ids) {   // merge "Provider (detail)" sources: Yahoo Finance (A), Yahoo Finance (B) -> Yahoo Finance (A, B)
  const by = new Map();
  for (const id of ids) {
    const src = S[id] && S[id].source; if (!src) continue;
    const m = src.match(/^(.*?)\s*\((.*)\)\s*(.*)$/);
    const prov = m ? m[1] + (m[3] ? (/^[,;.]/.test(m[3]) ? '' : ' ') + m[3] : '') : src, det = m ? m[2] : '';
    if (!by.has(prov)) by.set(prov, []);
    if (det && !by.get(prov).includes(det)) by.get(prov).push(det);
  }
  return [...by.entries()].map(([p, d]) => d.length ? `${p} (${d.join('; ')})` : p).join('; ');
}
const RANGE_PRESETS = ['1M', '3M', '6M', 'YTD', '1Y', '3Y', '5Y', '10Y', 'MAX'];
function presetFrom(p, to) {
  const map = { '1M': -1, '3M': -3, '6M': -6, '1Y': -12, '3Y': -36, '5Y': -60, '10Y': -120 };
  return p === 'YTD' ? Date.UTC(new Date(to).getUTCFullYear() - 1, 11, 31) : p === 'MAX' ? state.earliest : addMonths(to, map[p]);
}
function resolveRange(r) {
  if (r.preset) return [presetFrom(r.preset, state.to), state.to];
  return [r.from, Math.min(r.to, state.latest)];
}
function buildCardRange(c) {
  const row = el('div', { class: 'card-range pop', role: 'group', 'aria-label': 'Date range for this chart', hidden: true });
  row.addEventListener('click', e => e.stopPropagation());
  const seg = el('div', { class: 'presets mini' });
  for (const p of RANGE_PRESETS) seg.append(el('button', { type: 'button', text: p === 'MAX' ? 'Max' : p, 'data-p': p,
    onclick: () => { c.range = { preset: p }; c.render(); } }));
  const f = el('input', { type: 'date', 'aria-label': 'From' }), t = el('input', { type: 'date', 'aria-label': 'To' });
  const onDate = () => { const a = Date.parse(f.value), b = Date.parse(t.value); if (!isNaN(a) && !isNaN(b) && a < b) { c.range = { from: a, to: b }; c.render(); } };
  f.addEventListener('change', onDate); t.addEventListener('change', onDate);
  const reset = el('button', { type: 'button', class: 'ghost reset', text: '↺ Default range', title: 'Back to this chart’s usual date range',
    onclick: () => { c.range = c.defaultRange ? { preset: c.defaultRange } : null; c.render(); closePops(); } });
  seg.title = 'Date range for this chart. Tip: you can also drag across the chart to zoom';
  row.append(el('div', { class: 'pop-label', text: 'Date range for this chart' }), seg, el('span', { class: 'custom' }, f, el('span', { class: 'muted', text: '–' }), t), reset,
    el('div', { class: 'pop-hint', text: 'Tip: drag across the chart to zoom.' }));
  c.rangePill = el('button', { type: 'button', class: 'ghost range-pill', onclick: e => { e.stopPropagation(); togglePop(row); } });
  c.rangePill = el('span', { class: 'pop-anchor' }, c.rangePill, row);
  c.rangeParts = { seg, f, t, reset, pill: c.rangePill.firstChild };
  return row;
}
function syncCardRange(c) {
  const { seg, f, t, reset, pill } = c.rangeParts, [a, b] = c.lastRange;
  const active = c.range ? (c.range.preset || 'custom') : (state.preset || 'custom');
  seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.p === active));
  f.value = iso(a); t.value = iso(b); f.max = t.max = iso(state.latest);
  reset.hidden = c.defaultRange ? !!(c.range && c.range.preset === c.defaultRange) : !c.range;
  const short = t0 => { const d = new Date(t0); return `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`; };
  pill.textContent = (active === 'custom' ? `${short(a)}–${short(b)}` : active === 'MAX' ? 'Max' : active) + ' ▾';
  pill.classList.toggle('own', !!c.range);
  pill.title = `Date range for this chart: ${nice(a)} – ${nice(b)}` + (c.range ? ' (set on this chart)' : ' (the default range; click to change it for this chart)');
}
// Lines switched off in a chart's legend stay off when the chart is redrawn for a new date range or toggle (owner's request,
// 25 Nov 2026): the choice is kept per card by series name and put back into every full redraw.
function keepLegend(c) {
  const raw = c.inst.setOption.bind(c.inst);
  const axes = () => {   // a y axis whose lines are all switched off is hidden rather than showing an empty 0–1 scale
    const o = c.inst.getOption(); if ((o.yAxis || []).length < 2 || !c.legendSel) return;
    const on = new Set((o.series || []).filter(x => c.legendSel[x.name] !== false).map(x => x.yAxisIndex || 0));
    raw({ yAxis: o.yAxis.map((_, i) => ({ show: on.has(i) })) });
  };
  c.inst.on('legendselectchanged', e => { c.legendSel = { ...(c.legendSel || {}), ...e.selected }; axes(); });
  c.inst.setOption = (opt, ...rest) => {
    let full = false;
    if (c.legendSel && opt && opt.legend && opt.series) {
      const names = new Set([].concat(opt.series).map(x => x && x.name).filter(Boolean));
      const sel = Object.fromEntries(Object.entries(c.legendSel).filter(([n]) => names.has(n)));
      if (Object.keys(sel).length) { const put = L => ({ ...L, selected: { ...(L.selected || {}), ...sel } }); opt = { ...opt, legend: Array.isArray(opt.legend) ? opt.legend.map(put) : put(opt.legend) }; full = true; }
    }
    const r = raw(opt, ...rest);
    if (full) axes();
    return r;
  };
}
function inst(c) {
  c.chartEl.hidden = false; c.emptyEl.hidden = true;
  if (!c.inst) { c.inst = echarts.init(c.chartEl, null, { renderer: 'canvas' }); attachAxisDrag(c); c.inst.on('finished', () => fixAxisDecimals(c)); keepLegend(c); }
  else if (c.chartEl.clientWidth && Math.abs(c.inst.getWidth() - c.chartEl.clientWidth) > 2) c.inst.resize();   // was drawn while hidden
  return c.inst;
}
// After a chart is drawn: if an axis's ticks fall between whole numbers, relabel the whole axis with 2 decimals,
// so the whole-number ticks on it read "2.00" too rather than "2" beside "2.20".
function fixAxisDecimals(c) {
  let opt; try { opt = c.inst.getOption(); } catch (e) { return; }
  const n = (opt.yAxis || []).length; let patch = null;
  for (let i = 0; i < n; i++) {
    const f = opt.yAxis[i].axisLabel && opt.yAxis[i].axisLabel.formatter;
    if (typeof f !== 'function' || !f._st || f._st.frac) continue;
    let ticks; try { ticks = c.inst.getModel().getComponent('yAxis', i).axis.scale.getTicks().map(t => (t && t.value != null ? t.value : t)); } catch (e) { continue; }
    for (const v of ticks) f(v);
    if (f._st.frac) { patch = patch || Array.from({ length: n }, () => ({})); patch[i] = { axisLabel: { formatter: f } }; }
  }
  if (patch) c.inst.setOption({ yAxis: patch });
}
function setEmpty(c, msg) {
  c.chartEl.hidden = true; c.emptyEl.hidden = false; c.emptyEl.textContent = msg; c.csv = null;
  setNote(c, '');
}
const NOTE_OPEN_KEY = 'sd-notes-open-v1';
let noteOpen = (() => { try { return new Set(JSON.parse(localStorage.getItem(NOTE_OPEN_KEY) || '[]')); } catch (e) { return new Set(); } })();
function splitNote(txt) {   // [lead, rest]: the first sentence (plus any ⚠ warnings) stays visible, the rest folds away
  const parts = txt.split(/(?<=[.!?])\s+(?=[A-Z(“"⚠0-9+−-])/);
  if (parts.length < 2 || txt.length < 170) return [txt, ''];
  let lead = parts[0], i = 1;
  while (lead.length < 40 && i < parts.length) lead += ' ' + parts[i++];   // a very short opener takes the next sentence too
  const rest = parts.slice(i), warn = rest.filter(x => x.includes('⚠')), more = rest.filter(x => !x.includes('⚠'));
  return [[lead, ...warn].join(' '), more.join(' ')];
}
function setNote(c, txt) {
  c.noteEl.hidden = !txt; c.noteEl.replaceChildren(); if (!txt) return;
  const [lead, more] = splitNote(txt);
  c.noteEl.append(el('span', { class: 'note-lead', text: lead }));
  if (!more) return;
  const key = c.key || c.title, open = noteOpen.has(key), rest = el('span', { class: 'note-more', text: ' ' + more, hidden: !open });
  const btn = el('button', { type: 'button', class: 'note-toggle', text: open ? 'Less ▴' : 'How to read ▸', 'aria-expanded': String(open) });
  btn.addEventListener('click', () => {
    const now = rest.hidden; rest.hidden = !now; btn.textContent = now ? 'Less ▴' : 'How to read ▸'; btn.setAttribute('aria-expanded', String(now));
    if (now) noteOpen.add(key); else noteOpen.delete(key);
    try { localStorage.setItem(NOTE_OPEN_KEY, JSON.stringify([...noteOpen])); } catch (e) { /* kept for this visit */ }
  });
  c.noteEl.append(rest, ' ', btn);
}
// ---- small popovers (card range, card menu): one open at a time; click outside or Esc closes
function closePops(except) { document.querySelectorAll('.pop').forEach(p => { if (p !== except) p.hidden = true; }); }
function togglePop(p) { const show = p.hidden; closePops(p); p.hidden = !show; }
document.addEventListener('click', e => { if (!e.target.closest('.pop')) closePops(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closePops(); });
const NO_FRED = 'Waiting for FRED data. It arrives with the first daily run on GitHub (see README).';

function baseOpt() {
  return {
    animation: false, backgroundColor: 'transparent',
    textStyle: { fontFamily: FONT, color: tok('--ink-2') },
    grid: { left: 8, right: 16, top: 34, bottom: 8, containLabel: true },
    tooltip: {
      trigger: 'axis', confine: true, axisPointer: { type: 'line', lineStyle: { color: tok('--muted'), width: 1 } },
      backgroundColor: tok('--surface'), borderColor: tok('--border'), padding: [8, 10],
      textStyle: { color: tok('--ink'), fontSize: 12, fontFamily: FONT }, extraCssText: 'box-shadow:0 4px 14px rgba(0,0,0,.12);border-radius:8px;',
    },
    legend: { top: 0, left: 0, icon: 'roundRect', itemWidth: 14, itemHeight: 3, itemGap: 14, textStyle: { color: tok('--ink-2'), fontSize: 12 } },
  };
}
function timeAxis(extra = {}) {
  return {
    type: 'time', axisLine: { lineStyle: { color: tok('--axis') } }, axisTick: { show: false },
    axisLabel: { color: tok('--muted'), hideOverlap: true, fontSize: 11 }, splitLine: { show: false },
    min: state.from, max: state.to, ...extra,
  };
}
function valAxis(fmt, extra = {}) {
  let f = fmt;
  if (typeof fmt === 'function') { const st = { frac: false }; f = (v, i) => { const prev = AX_FMT; AX_FMT = st; try { return fmt(v, i); } finally { AX_FMT = prev; } }; f._st = st; }
  return {
    type: 'value', scale: true, axisLabel: { color: tok('--muted'), formatter: f, fontSize: 11 },
    splitLine: { lineStyle: { color: tok('--grid') } }, axisLine: { show: false }, ...extra,
  };
}
function line(name, data, color, extra = {}) {
  return {
    name, type: 'line', data, showSymbol: false, symbol: 'circle', symbolSize: 8, sampling: 'lttb',
    lineStyle: { width: 2, color }, itemStyle: { color }, emphasis: { disabled: true }, ...extra,
    ...(extra.lineStyle ? { lineStyle: { width: 2, color, ...extra.lineStyle } } : {}),   // a style tweak keeps the series colour
  };
}
function zeroLine() {
  return { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: tok('--axis'), type: 'solid', width: 1 }, data: [{ yAxis: 0 }] };
}
function tipFormatter(fmt) {
  return params => {
    const ps = Array.isArray(params) ? params : [params];
    if (!ps.length) return '';
    const head = `<div style="color:${tok('--ink-2')};margin-bottom:4px">${esc(nice(ps[0].value[0]))}</div>`;
    const rows = ps.filter(p => p.value && p.value[1] != null).map(p =>
      `<div style="display:flex;align-items:center;gap:8px;line-height:1.6">
         <span style="width:12px;height:2px;background:${p.color};display:inline-block"></span>
         <b style="font-variant-numeric:tabular-nums">${esc(fmt(p.value[1], p.seriesName))}</b>
         <span style="color:${tok('--ink-2')}">${esc(p.seriesName)}</span></div>`).join('');
    return head + rows;
  };
}
// direct end-labels for 2-4 line series
function withEndLabels(series) {
  if (series.length < 2 || series.length > 4 || series.some(s => s.name.length > 26)) return 0;
  let maxLen = 0;
  for (const s of series) {
    s.endLabel = { show: true, formatter: p => p.seriesName, color: tok('--ink-2'), fontSize: 11, distance: 6 };
    maxLen = Math.max(maxLen, s.name.length);
  }
  return Math.min(140, maxLen * 6.2 + 10);
}
// two series on different scales: one chart with left/right axes (default) or stacked panels
function drawPair(c, A, B, { fmtA, fmtB, axisA, axisB, zeroA = false, zeroB = false } = {}) {
  const ca = A.color || col(0), cb = B.color || col(1), overlay = c.pairMode !== 'stack';
  const o = baseOpt();
  o.legend.show = true;
  const sa = line(A.name, A.data, ca), sb = line(B.name, B.data, cb, { yAxisIndex: 1, xAxisIndex: overlay ? 0 : 1 });
  if (zeroA) sa.markLine = zeroLine();
  if (zeroB) sb.markLine = zeroLine();
  const tint = (axis, color) => { axis.axisLabel = { ...axis.axisLabel, color, fontWeight: 600 }; axis.axisLine = { show: false }; return axis; };   // Design plan 8: no coloured axis bars
  const top = 12 + 22 * legendRows(c, [A.name, B.name]);
  if (overlay) {
    o.grid = { left: 8, right: 8, top, bottom: 8, containLabel: true };
    o.xAxis = timeAxis();
    o.yAxis = [tint(valAxis(axisA), ca), tint(valAxis(axisB, { position: 'right', splitLine: { show: false } }), cb)];
  } else {
    o.grid = [{ left: 8, right: 16, top, height: '40%', containLabel: true }, { left: 8, right: 16, top: '58%', bottom: 8, containLabel: true }];
    o.axisPointer = { link: [{ xAxisIndex: 'all' }] };
    o.xAxis = [timeAxis({ gridIndex: 0, axisLabel: { show: false } }), timeAxis({ gridIndex: 1 })];
    o.yAxis = [valAxis(axisA, { gridIndex: 0 }), valAxis(axisB, { gridIndex: 1 })];
  }
  o.tooltip.formatter = tipFormatter((v, n) => n === A.name ? fmtA(v) : fmtB(v));
  o.series = [sa, sb];
  setZoomable(c, o);
  c.csv = toCSV([A, B]);
}
function drawTriple(c, L) {   // one chart, three axes: L = [{ name, data, color, fmt, axis }] (left, right, outer right)
  const o = baseOpt(); o.legend.show = true;
  const tint = (axis, color) => { axis.axisLabel = { ...axis.axisLabel, color, fontWeight: 600 }; axis.axisLine = { show: false }; return axis; };   // Design plan 8: no coloured axis bars
  o.grid = { left: 8, right: 62, top: 12 + 22 * legendRows(c, L.map(x => x.name)), bottom: 8, containLabel: true };
  o.xAxis = timeAxis();
  o.yAxis = L.map((x, i) => tint(valAxis(x.axis, i ? { position: 'right', splitLine: { show: false }, ...(i === 2 ? { offset: 54 } : {}) } : {}), x.color));
  o.tooltip.formatter = tipFormatter((v, n) => (L.find(x => x.name === n) || L[0]).fmt(v));
  o.series = L.map((x, i) => line(x.name, x.data, x.color, i ? { yAxisIndex: i } : {}));
  setZoomable(c, o);
  c.csv = toCSV(L);
}
function pairToggle(c) {   // card tool: switch between one chart with two axes and stacked panels
  c.pairMode = 'overlay';
  const b = el('button', { class: 'menu-item', type: 'button', text: '⇅ Show as two panels', title: 'Switch between one chart with two axes and two stacked panels' });
  b.addEventListener('click', () => { c.pairMode = c.pairMode === 'stack' ? 'overlay' : 'stack'; b.textContent = c.pairMode === 'stack' ? '⇅ Show on one chart' : '⇅ Show as two panels'; closePops(); c.render(); });
  c.menuEl.prepend(b);
}
// drag a box across a time chart to zoom: sets this chart's own date range (↺ resets)
function setZoomable(c, o) {
  // the zoom tool must exist (show: true) for drag-select to work; it is made invisible instead
  o.toolbox = { show: true, right: -200, top: -200, itemSize: 1, feature: { dataZoom: { yAxisIndex: 'none', filterMode: 'none',
    brushStyle: { color: hexA(tok('--accent'), 0.12), borderColor: tok('--accent'), borderWidth: 1 } } } };
  const ch = inst(c);
  ch.setOption(o, true);
  ch.off('datazoom');
  ch.dispatchAction({ type: 'takeGlobalCursor', key: 'dataZoomSelect', dataZoomSelectActive: true });
  ch.on('datazoom', e => {
    const dz = (e.batch || [e]).find(d => d.startValue != null && d.endValue != null);
    if (!dz) return;
    const a = Math.round(dz.startValue), b = Math.round(dz.endValue);
    if (b - a < 2 * DAY) return;
    c.range = { from: a, to: b };
    setTimeout(() => c.render(), 0);
  });
}
function legendRows(c, names) {   // how many lines the legend wraps onto at this card width
  const w = (c.chartEl.clientWidth || 600) - 16; let rows = 1, x = 0;
  for (const n of names) { const iw = n.length * 6.6 + 30; if (x > 0 && x + iw > w) { rows++; x = iw; } else x += iw; }
  return rows;
}
function endsTooClose(list) {   // end labels collide when the last values sit close together
  const last = list.map(s => s.data.length ? s.data[s.data.length - 1][1] : null).filter(v => v != null);
  const all = list.flatMap(s => s.data.map(p => p[1])).filter(v => v != null);
  if (last.length < 2 || !all.length) return false;
  const span = Math.max(...all) - Math.min(...all) || 1;
  last.sort((a, b) => a - b);
  return last.some((v, i) => i > 0 && (v - last[i - 1]) / span < 0.07);
}
// ---- busy charts: short legend names, and at most five lines in colour
const MAX_COLOUR = 10;   // every line in colour up to ten (owner's request, 19 Nov 2026); beyond that the rest are grey
const HOME_RE = /^(Malaysia|Malaysian|MY |KLCI|FBM KLCI|BNM|OPR|Singapore|SG |SGS|STI|Straits|S\$|MAS|US |US$|UST|United States|S&P|Fed|EFFR|Effective fed)/i;
function shortNames(names) {   // drop words every legend entry repeats ("… CPI YoY", "… 10Y yield")
  if (names.length < 3) return names;
  let n = names.map(x => x.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\b(headline|government bond)\b/gi, '').replace(/[, ]+$/g, '').replace(/\s{2,}/g, ' ').trim());
  for (let k = 0; k < 4; k++) {   // strip the longest shared trailing words
    const w = n.map(x => x.split(' ')), last = w[0][w[0].length - 1];
    if (!last || w.some(a => a.length < 2 || a[a.length - 1].toLowerCase() !== last.toLowerCase())) break;
    n = w.map(a => a.slice(0, -1).join(' ').replace(/[, ]+$/, ''));
  }
  return new Set(n).size === n.length && n.every(x => x) ? n : names;
}
function focusSeries(list) {   // indexes drawn in colour: home markets first, then list order
  if (list.length <= MAX_COLOUR) return new Set(list.map((_, i) => i));
  const home = list.map((s, i) => HOME_RE.test(s.name) ? i : -1).filter(i => i >= 0).slice(0, MAX_COLOUR - 1);
  const rest = list.map((_, i) => i).filter(i => !home.includes(i));
  return new Set([...home, ...rest].slice(0, home.length ? Math.max(home.length, 3) : 4));
}
function drawLines(c, list, { fmt = v => fmtNum(v, autoDec(v)), axisFmt, zero = false, yExtra = {}, endLabels = true, hlines = [], areas = null, noLegend = false } = {}) {
  if (endLabels && endsTooClose(list)) endLabels = false;
  const focus = focusSeries(list), muted = tok('--muted');
  const series = list.map((s, i) => focus.has(i) ? line(s.name, s.data, s.color || col(i), s.extra || {})
    : line(s.name, s.data, muted, { ...(s.extra || {}), lineStyle: { width: 1.1, color: muted, opacity: 0.55 }, itemStyle: { color: muted }, z: 1 }));
  if (list.length > 5) series.forEach(x => { if (x.lineStyle && x.z !== 1 && x.lineStyle.width === 2) x.lineStyle = { ...x.lineStyle, width: 1.7 }; });   // many lines: a little thinner
  if (focus.size < list.length || list.length > 5) { endLabels = endLabels && focus.size === list.length; series.forEach(x => { x.emphasis = { focus: 'series', lineStyle: { width: 2.6, opacity: 1 } }; x.blur = { lineStyle: { opacity: 0.25 } }; }); }
  const legendNames = shortNames(list.map(s => s.name)), legendMap = new Map(list.map((s, i) => [s.name, legendNames[i]]));
  if ((zero || hlines.length) && series.length) {
    const ml = zeroLine();
    if (!zero) ml.data = [];
    for (const h of hlines) ml.data.push({ yAxis: h.y, lineStyle: { color: h.color || tok('--muted'), type: 'dashed', width: h.color ? 1.5 : 1 },
      label: { show: true, formatter: h.label, color: h.color || tok('--muted'), position: 'insideStartTop', fontSize: 11 } });
    series[0].markLine = ml;
  }
  if (areas && areas.length && series.length) {
    series[0].markArea = { silent: true, data: areas.map(([a, b, color, name]) => [{ xAxis: a, itemStyle: { color }, name: name || '' }, { xAxis: b }]),
      label: { show: false } };
  }
  const o = baseOpt();
  const pad = endLabels ? withEndLabels(series) : 0;
  o.grid.right = 16 + pad;
  o.legend.show = series.length > 1 && !noLegend;
  o.grid.top = o.legend.show ? 12 + 22 * legendRows(c, legendNames) : 14;
  o.legend.formatter = name => legendMap.get(name) || name;
  o.tooltip.formatter = tipFormatter(fmt);
  o.xAxis = timeAxis();
  o.yAxis = valAxis(axisFmt || (v => fmtNum(v, autoDec(v))), yExtra);
  o.series = series;
  setZoomable(c, o);
  c.csv = toCSV(list);
}
function toCSV(list) {
  const map = new Map();
  list.forEach((s, j) => s.data.forEach(([t, v]) => { if (!map.has(t)) map.set(t, Array(list.length).fill('')); map.get(t)[j] = v; }));
  const rows = [['Date', ...list.map(s => s.name)]];
  [...map.keys()].sort((a, b) => a - b).forEach(t => rows.push([iso(t), ...map.get(t)]));
  return rows;
}
function downloadCSV(rows, name) {
  const txt = rows.map(r => r.map(x => /[",\n]/.test(String(x)) ? `"${String(x).replace(/"/g, '""')}"` : x).join(',')).join('\n');
  download(URL.createObjectURL(new Blob([txt], { type: 'text/csv' })), slug(name) + '.csv');
}
function download(href, filename) { const a = el('a', { href, download: filename }); document.body.append(a); a.click(); a.remove(); }
const slug = s => (s || 'chart').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '_' + iso(state.to);
function rangeLabel(c) { const [a, b] = (c && c.lastRange) || [state.from, state.to]; return `${nice(a)} – ${nice(b)}`; }
async function exportPNG(c) {
  if (!c.inst || c.chartEl.hidden) return;
  const img = new Image();
  img.src = c.inst.getDataURL({ pixelRatio: 2, backgroundColor: tok('--surface') });
  await img.decode();
  const pad = 36, head = 112, foot = 60;
  const cv = el('canvas'); cv.width = img.width + pad * 2; cv.height = img.height + head + foot;
  const g = cv.getContext('2d');
  g.fillStyle = tok('--surface'); g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = tok('--ink'); g.font = `600 32px ${FONT}`; g.fillText(c.title, pad, 54);
  g.fillStyle = tok('--ink-2'); g.font = `24px ${FONT}`; g.fillText(c.subEl.textContent, pad, 92);
  g.drawImage(img, pad, head);
  g.fillStyle = tok('--muted'); g.font = `20px ${FONT}`;
  g.fillText(`Source: ${c.source || 'see dashboard'} · ${rangeLabel(c)}`, pad, cv.height - 24);
  download(cv.toDataURL('image/png'), slug(c.title) + '.png');
}

// ------------------------------------------------------------------ LIQUIDITY
function liquidityKpis() {
  const box = $('#liqKpis'); box.replaceChildren();
  const to = state.to;
  const tile = (label, valTxt, deltaTxt, asofT) => box.append(el('div', { class: 'kpi' },
    el('div', { class: 'k-label', text: label }), el('div', { class: 'k-value', text: valTxt }),
    el('div', { class: 'k-delta', text: deltaTxt }), el('div', { class: 'k-asof', text: asofT ? 'as of ' + nice(asofT) : '' })));
  const std = (id, label, lag1, lag2, lab1, lab2) => {
    if (!has(id)) return tile(label, '–', 'no data yet', null);
    const s = S[id], a = asOf(s, to); if (!a) return tile(label, '–', '', null);
    const b1 = asOf(s, a.t - lag1), b2 = asOf(s, a.t - lag2);
    tile(label, fmtVal(s, a.v), `${lab1} ${fmtChg(s, chg(s, b1 && b1.v, a.v))} · ${lab2} ${fmtChg(s, chg(s, b2 && b2.v, a.v))}`, a.t);
  };
  std('NET_LIQ', 'Fed net liquidity', 28 * DAY, 91 * DAY, '4w', '13w');
  std('FED_ASSETS_TN', 'Fed balance sheet', 28 * DAY, 91 * DAY, '4w', '13w');
  std('RESERVES_TN', 'Bank reserves', 28 * DAY, 91 * DAY, '4w', '13w');
  std('TGA_TN', 'Treasury cash (TGA)', 28 * DAY, 91 * DAY, '4w', '13w');
  std('RRP_TN', 'Reverse repo (ON RRP)', 28 * DAY, 91 * DAY, '4w', '13w');
  std('SOFR_IORB', 'SOFR − IORB', 7 * DAY, 30 * DAY, '1w', '1m');
  std('HY_OAS_BP', 'US HY spread', 7 * DAY, 30 * DAY, '1w', '1m');
  std('NFCI', 'Financial conditions (NFCI)', 28 * DAY, 91 * DAY, '4w', '13w');
}
function liquiditySignals() {
  const box = $('#liqSignals'); box.replaceChildren();
  // short enough that four chips stay on one line at 1440 (Design plan 8); the full sentence is the chip's tooltip
  const sig = (status, icon, text, full) => box.append(el('span', { class: 'signal', title: full || text },
    el('span', { class: 'dot', style: `background:${tok('--' + status)}` }), el('span', { text: (icon ? icon + ' ' : '') + text })));
  const to = state.to;
  if (has('NET_LIQ')) {
    const s = S.NET_LIQ, a = asOf(s, to), b = a && asOf(s, a.t - 91 * DAY);
    if (a && b) {
      const d = (a.v - b.v) * 1000;
      d >= 0 ? sig('good', '▲', `Net liquidity +$${fmtNum(d, 0)}bn in 13 weeks`, `Net liquidity rising: +$${fmtNum(d, 0)}bn over 13 weeks`)
             : sig('critical', '▼', `Net liquidity −$${fmtNum(-d, 0)}bn in 13 weeks`, `Net liquidity draining: −$${fmtNum(-d, 0)}bn over 13 weeks`);
    }
  }
  if (has('SOFR_IORB')) {
    const pp = pts(S.SOFR_IORB, to - 30 * DAY, to).map(p => p[1]);
    if (pp.length) {
      const avg = pp.reduce((x, y) => x + y, 0) / pp.length;
      avg > 0 ? sig('warning', '!', `Repo pressure: SOFR ${fmtNum(avg, 1)}bp over IORB`, `Repo pressure: SOFR averaging ${fmtNum(avg, 1)}bp above IORB over the last month`)
              : sig('good', '', `Repo calm: SOFR ${fmtNum(-avg, 1)}bp under IORB`, `Repo funding calm: SOFR averaging ${fmtNum(-avg, 1)}bp below IORB over the last month`);
    }
  }
  if (has('HY_OAS_BP')) {
    const s = S.HY_OAS_BP, a = asOf(s, to), b = a && asOf(s, a.t - 30 * DAY);
    if (a && b && a.v - b.v > 50) sig('serious', '▲', `HY spreads +${fmtNum(a.v - b.v, 0)}bp in a month`, `US high-yield spreads widened ${fmtNum(a.v - b.v, 0)}bp in a month, to ${fmtNum(a.v, 0)}bp`);
    else if (a && a.v < 300) sig('warning', '', `HY spreads tight: ${fmtNum(a.v, 0)}bp`, `US high-yield spreads tight at ${fmtNum(a.v, 0)}bp (below 300bp)`);
  }
  if (has('NFCI')) {
    const a = asOf(S.NFCI, to);
    if (a) a.v < 0 ? sig('good', '', `Looser than average (NFCI ${fmtNum(a.v, 2)})`, `Financial conditions looser than average (Chicago Fed NFCI ${fmtNum(a.v, 2)})`)
                   : sig('serious', '', `Tighter than average (NFCI ${fmtNum(a.v, 2)})`, `Financial conditions tighter than average (Chicago Fed NFCI ${fmtNum(a.v, 2)})`);
  }
  if (!box.children.length) box.append(el('span', { class: 'muted small', text: 'Signals will appear once FRED data has loaded.' }));
}
function renderNetLiq(c) {
  if (!has('NET_LIQ')) return setEmpty(c, NO_FRED);
  const nl = S.NET_LIQ, spx = S.SPX, { from, to } = state;
  if (state.liqMode === 'level' || !spx) {
    c.subEl.textContent = 'Fed total assets − Treasury General Account − overnight reverse repo (weekly), against the S&P 500.';
    const a = pts(nl, from, to), b = spx ? pts(spx, from, to) : [];
    drawPair(c, { name: 'Fed net liquidity', data: a }, { name: 'S&P 500', data: b },
      { fmtA: v => '$' + fmtNum(v, 2) + 'tn', fmtB: v => fmtNum(v, 0), axisA: v => '$' + fmtNum(v, 1) + 'tn', axisB: v => fmtNum(v, 0) });
    c.csv = toCSV([{ name: 'Fed net liquidity (USD tn)', data: a }, { name: 'S&P 500', data: b }]);
    setNote(c, '');
    return;
  }
  const k = state.liqMode === 'chg13' ? 13 : 52;
  c.subEl.textContent = `${k === 13 ? '13-week' : 'Year-on-year'} % change, both on weekly Wednesday dates.`;
  const spxW = sampleAt(spx, nl.t);
  const nlc = pctChangeK(nl, k), spc = pctChangeK(spxW, k);
  const a = pts(nlc, from, to), b = pts(spc, from, to);
  drawLines(c, [{ name: 'Fed net liquidity', data: a }, { name: 'S&P 500', data: b }],
    { fmt: v => sign(v) + fmtNum(Math.abs(v), 1) + '%', axisFmt: v => fmtNum(v, 0) + '%', zero: true });
  const bm = new Map(b);
  const pairs = a.filter(p => bm.has(p[0]));
  const r = pearson(pairs.map(p => p[1]), pairs.map(p => bm.get(p[0])));
  setNote(c, r == null ? '' : `Correlation of the two ${k === 13 ? '13-week' : 'YoY'} changes over the selected range: ${fmtNum(r, 2)} (${pairs.length} weeks).`);
}
function renderComponents(c) {
  const ids = ['FED_ASSETS_TN', 'RESERVES_TN', 'TGA_TN', 'RRP_TN'].filter(id => has(id));
  if (!ids.length) return setEmpty(c, NO_FRED);
  drawLines(c, ids.map((id, i) => ({ name: S[id].label, data: pts(S[id], state.from, state.to), color: col(i) })),
    { fmt: v => '$' + fmtNum(v, 2) + 'tn', axisFmt: v => '$' + fmtNum(v, 1) + 'tn', yExtra: { scale: false } });
}
function renderFunding(c) {
  const ids = ['SOFR_IORB', 'EFFR_IORB'].filter(id => has(id));
  if (!ids.length) return setEmpty(c, NO_FRED);
  drawLines(c, ids.map((id, i) => ({ name: S[id].label, data: pts(S[id], state.from, state.to), color: col(i) })),
    { fmt: v => fmtNum(v, 0) + 'bp', axisFmt: v => fmtNum(v, 0) + 'bp', zero: true });
  setNote(c, 'Above zero means banks pay more for overnight cash than the Fed pays on reserves, a sign reserves are getting scarce.');
}
function renderGCB(c) {
  const ids = ['GCB_FED', 'GCB_ECB', 'GCB_BOJ'];
  if (!has(...ids)) return setEmpty(c, NO_FRED);
  if (state.gcbMode === 'yoy') {
    c.subEl.textContent = 'Year-on-year % change in the combined Fed + ECB + BoJ balance sheet, in USD.';
    const tot = S.GCB_TOTAL, k = 52;
    drawLines(c, [{ name: 'Fed + ECB + BoJ, YoY', data: pts(pctChangeK(tot, k), state.from, state.to) }],
      { fmt: v => sign(v) + fmtNum(Math.abs(v), 1) + '%', axisFmt: v => fmtNum(v, 0) + '%', zero: true });
    return;
  }
  c.subEl.textContent = 'Fed, ECB and BoJ total assets in USD at market FX, stacked. BoJ is monthly.';
  const surf = tok('--surface');
  const series = ids.map((id, i) => ({
    ...line(S[id].label, pts(S[id], state.from, state.to), col(i)),
    stack: 'gcb', areaStyle: { color: col(i), opacity: 0.9 }, lineStyle: { width: 1.5, color: surf },
  }));
  const o = baseOpt();
  o.tooltip.formatter = tipFormatter(v => '$' + fmtNum(v, 2) + 'tn');
  o.xAxis = timeAxis(); o.yAxis = valAxis(v => '$' + fmtNum(v, 0) + 'tn', { scale: false });
  o.series = series;
  setZoomable(c, o);
  c.csv = toCSV(ids.map(id => ({ name: S[id].label + ' (USD tn)', data: pts(S[id], state.from, state.to) })));
  const tot = S.GCB_TOTAL, a = asOf(tot, state.to), b = a && asOf(tot, a.t - 365 * DAY);
  setNote(c, a ? `Total ${fmtVal(tot, a.v)} as of ${nice(a.t)}` + (b ? `, ${sign(a.v - b.v)}${fmtNum(Math.abs((a.v / b.v - 1) * 100), 1)}% YoY.` : '.') : '');
}
function simple(ids, fmt, axisFmt, opts = {}) {
  return c => {
    const ok = ids.filter(id => has(id));
    if (!ok.length) return setEmpty(c, NO_FRED);
    drawLines(c, ok.map((id, i) => ({ name: S[id].label, data: pts(S[id], state.from, state.to), color: col(i) })), { fmt, axisFmt, ...opts });
    if (opts.note) setNote(c, opts.note);
  };
}
state.creditMode = 'us';
function renderCredit(c) {
  const sets = {
    us: [['HY_OAS_BP', 'IG_OAS_BP'], 'US option-adjusted spreads over Treasuries, bp (ICE BofA).'],
    global: [['HY_OAS_BP', 'EUR_HY_OAS_BP', 'ASIA_CORP_OAS_BP'], 'High yield in the US and euro area vs Asia EM corporates, bp (ICE BofA).'],
    long: [['BAA_10Y_BP'], 'Moody\'s Baa corporate yield minus 10Y Treasury, bp. Full history back to 1986 (pick Max).'],
  };
  const [ids, sub] = sets[state.creditMode];
  c.subEl.textContent = sub;
  setSource(c, { us: 'ICE BofA via FRED (BAMLH0A0HYM2 US HY, BAMLC0A0CM US IG); archived by this dashboard', global: 'ICE BofA via FRED (BAMLH0A0HYM2 US HY, BAMLHE00EHYIOAS Euro HY, BAMLEMRACRPIASIAOAS Asia EM corporate); archived by this dashboard', long: "Moody's via FRED (BAA10Y)" }[state.creditMode]);
  simple(ids, v => fmtNum(v, 0) + 'bp', v => fmtNum(v, 0) + 'bp')(c);
  if (state.creditMode !== 'long' && has('HY_OAS_BP')) {
    setNote(c, `FRED keeps only 3 years of ICE BofA spreads. This dashboard archives them from ${nice(S.HY_OAS_BP.t[0])} onwards; use Long history for stress comparisons with 2008 or 2020.`);
  }
}
// stress thresholds from the earlier Streamlit version (legacy/pages/01_liquidity.py)
const SCARCITY = {
  RES_GDP: { band: [10, 11], name: 'Waller band', who: 'Fed Governor Waller: reserves of about 10–11% of GDP mark the edge of "ample" (2025 speeches)' },
  RES_ASSETS: { band: [8.5, 9], name: 'Acharya threshold', who: 'Acharya et al. (NY Fed / NYU, 2022–24): repo and funding spreads start to react when reserves fall to about 8.5–9% of bank assets' },
};
function scarcityStatus(v, [lo, hi]) { return v > hi ? ['ample', '--good'] : v >= lo ? ['approaching scarcity', '--serious'] : ['scarce', '--critical']; }
state.m2Mode = 'spx';
state.inflMode = 'actual';
function monthlyYoY(s) {   // month-end values -> YoY % series stamped at month start
  const me = monthEnds(s), keys = [...me.keys()].sort((a, b) => a - b), t = [], v = [];
  for (const k of keys) { const p = me.get(addMonths(k, -12)); if (p) { t.push(k); v.push((me.get(k) / p - 1) * 100); } }
  return { t, v };
}
let spxYoY = null;
function renderM2(c) {
  c.titleEl.textContent = state.m2Mode === 'mmf' ? 'Cash on the sidelines: money market funds' : 'US M2 vs S&P 500';
  if (state.m2Mode === 'mmf') return renderMMF(c);
  if (!has('M2_YOY')) return setEmpty(c, NO_FRED);
  const pct = v => fmtNum(v, 1) + '%';
  if (state.m2Mode === 'm2' || !has('SPX')) {
    c.subEl.textContent = 'Year-on-year %, monthly.';
    setSource(c, 'Federal Reserve via FRED (M2SL); YoY calculated');
    return simple(['M2_YOY'], pct, pct, { zero: true })(c);
  }
  const base = has('LH_SPX') ? S.LH_SPX : S.SPX;
  spxYoY = spxYoY || { ...monthlyYoY(base), label: 'S&P 500 YoY', unit: '%', kind: 'level' };
  const lag = state.m2Mode === 'lead' ? 6 : 0;
  const m2 = S.M2_YOY, shifted = lag ? { t: m2.t.map(t => addMonths(t, lag)), v: m2.v, _src: m2 } : m2;
  drawPair(c, { name: lag ? 'M2 YoY, moved forward 6 months' : 'M2 YoY', data: pts(shifted, state.from, state.to + lag * 31 * DAY) },
    { name: 'S&P 500 YoY (price)', data: pts(spxYoY, state.from, state.to) }, { fmtA: pct, fmtB: pct, axisA: pct, axisB: pct, zeroA: true, zeroB: true });
  if (lag) inst(c).setOption({ xAxis: c.pairMode === 'stack' ? [{ max: state.to + lag * 31 * DAY }, { max: state.to + lag * 31 * DAY }] : { max: state.to + lag * 31 * DAY } });
  c.subEl.textContent = lag ? 'M2 growth shifted 6 months ahead, to test whether money growth leads equity returns. Left axis M2, right axis S&P 500, both YoY %.'
    : 'Year-on-year %, monthly: money supply growth (left axis) against S&P 500 price change (right axis).';
  setSource(c, 'Federal Reserve via FRED (M2SL); S&P 500 from Yahoo Finance (^GSPC); YoY calculated');
  // correlation of the two monthly YoY series over the visible range
  const a = [], b = [];
  for (let i = 0; i < shifted.t.length; i++) { const t = shifted.t[i]; if (t < state.from || t > state.to) continue; const j = idxLE(spxYoY, t); if (j >= 0 && spxYoY.t[j] === t) { a.push(shifted.v[i]); b.push(spxYoY.v[j]); } }
  const r = pearson(a, b), la = asOf(m2, state.to), lb = asOf(spxYoY, state.to);
  setNote(c, `Latest: M2 ${la ? pct(la.v) : '–'} YoY (${la ? monthLab(la.t) : ''}), S&P 500 ${lb ? sign(lb.v) + fmtNum(Math.abs(lb.v), 1) + '%' : '–'} YoY.` +
    (r != null ? ` Correlation over this range${lag ? ' with the 6-month lead' : ''}: ${fmtCorr(r)} (${a.length} months). ` : ' ') +
    'Faster money growth tends to support asset prices, but the link is loose and changes over time; the 2020–22 surge and contraction is the extreme case.');
}
function renderScarcity(c) {
  const ids = ['RES_GDP', 'RES_ASSETS'].filter(id => has(id));
  if (!ids.length) return setEmpty(c, NO_FRED);
  const list = ids.map((id, i) => {
    const color = col(i), { band, name } = SCARCITY[id];
    return { name: S[id].label, data: pts(S[id], state.from, state.to), color, extra: {
      markArea: { silent: true, itemStyle: { color: hexA(color, 0.14) }, data: [[{ yAxis: band[0], name: `${name} ${band[0]}–${band[1]}%`,
        label: { color, fontSize: 11, position: 'insideLeft', fontWeight: 600 } }, { yAxis: band[1] }]] },
      // Design plan 11, chart 1 (owner's request, 7 Dec 2026): thin reference rules at 10% and 8% of GDP on the reserves line
      ...(id === 'RES_GDP' ? { markLine: { silent: true, symbol: 'none', lineStyle: { color, width: 1, type: 'solid', opacity: 0.75 },
        label: { color, fontSize: 11, fontWeight: 600, position: 'insideEndTop', formatter: p => fmtNum(p.value, 0) + '%' }, data: RES_GDP_LINES.map(v => ({ yAxis: v })) } } : {}) } };
  });
  const lowest = Math.min(...ids.map(id => SCARCITY[id].band[0]), ...(ids.includes('RES_GDP') ? RES_GDP_LINES : []));
  drawLines(c, list, { fmt: v => fmtNum(v, 1) + '%', axisFmt: v => fmtNum(v, 0) + '%', yExtra: { min: v => Math.floor(Math.min(v.min, lowest - 0.5)) } });
  const parts = ids.map(id => {
    const s = S[id], a = asOf(s, state.to); if (!a) return '';
    const { band, name } = SCARCITY[id], [st] = scarcityStatus(a.v, band);
    const hist = s.v.slice(0, a.i + 1).filter(x => x != null), below = hist.filter(x => x <= a.v).length;
    const where = a.v > band[1] ? fmtNum(a.v - band[1], 1) + ' pts above' : a.v >= band[0] ? 'inside' : fmtNum(band[0] - a.v, 1) + ' pts below';
    return `${s.label} ${fmtNum(a.v, 1)}%: ${st.toUpperCase()} (${where} the ${name} of ${band[0]}–${band[1]}%; ${ordinal(below / hist.length * 100)} percentile since ${new Date(s.t[0]).getUTCFullYear()})`;
  }).filter(Boolean);
  setNote(c, parts.join(' · ') + '. Shaded bands = where stress starts: above the band reserves are ample, inside it they are approaching scarcity, below it they are scarce. ' + ids.map(id => SCARCITY[id].who).join('. ') + '.'
    + (ids.includes('RES_GDP') ? ` Thin rules on the reserves ÷ GDP line mark ${RES_GDP_LINES.map(v => v + '%').join(' and ')} as reference levels; 10% is the band’s lower edge.` : ''));
}
const RES_GDP_LINES = [10, 8];
// Design plan 11, chart 1 (owner's request, 7 Dec 2026): qualifying hedge funds' Treasury positions and repo borrowing (OFR Hedge Fund
// Monitor, SEC Form PF). A fund running the cash-futures basis trade buys Treasuries, sells futures against them and funds the
// purchase in repo, so it shows up in long exposure and repo borrowing (its futures are not in these three lines). The filings
// do not say how much of each total is that trade.
function renderHfBasis(c) {
  const ids = [['HF_UST_LONG', 'Long US Treasury exposure', 'long US Treasury exposure'], ['HF_UST_SHORT', 'Short US Treasury exposure', 'short US Treasury exposure'],
    ['HF_REPO', 'Repo borrowing', 'repo borrowing']].filter(([id]) => has(id));
  if (!ids.length) return setEmpty(c, 'The hedge fund figures arrive with the next data refresh.');
  drawLines(c, ids.map(([id, name]) => ({ name, data: pts(S[id], state.from, state.to) })), { fmt: v => '$' + fmtNum(v, 0) + 'bn', axisFmt: v => '$' + fmtNum(v / 1000, 1) + 'tn', endLabels: false });
  const q = t => dateLab(t, 'q'), tn = v => '$' + fmtNum(v / 1000, 2) + 'tn';
  const rows = ids.map(([id, , phrase]) => {
    const s = S[id], a = asOf(s, state.latest), y = a ? asOf(s, addMonths(a.t, -12)) : null, f = s.v[0];
    return a ? { name: phrase, a, yoy: y && y.t <= addMonths(a.t, -11) ? (a.v / y.v - 1) * 100 : null, x: a.v / f, from: s.t[0] } : null;
  }).filter(Boolean);
  if (!rows.length) return;
  const L = rows[0].a.t;
  setNote(c, `In ${q(L)} qualifying hedge funds reported ${rows.map(r => `${r.name} of ${tn(r.a.v)}${r.yoy != null ? ` (${pctF1(r.yoy)} on a year)` : ''}`).join(', ')}; `
    + `that is ${rows.map(r => `${fmtNum(r.x, 1)} times`).join(', ')} the ${q(rows[0].from)} levels in the same order. `
    + 'These are aggregates of the SEC’s Form PF filings by large hedge funds, published by the Office of Financial Research quarterly, about five months after the quarter. '
    + 'They are read together because the Treasury cash-futures basis trade shows up in them: a fund buys Treasuries, sells Treasury futures against them and funds the purchase in repo, so it raises long exposure and repo borrowing at once. '
    + 'The filings do not split out how much of each total is that trade; other strategies hold Treasuries and borrow in repo too.');
  setSource(c, 'Office of Financial Research, Hedge Fund Monitor (SEC Form PF; FPF-ASSETCLASS_LTREASURY_SUM, FPF-ASSETCLASS_STREASURY_SUM, FPF-BORROW_REPO_SUM)');
}
function renderRates(c) {
  if (state.ratesMode === 'curve') {
    c.subEl.textContent = 'Yield curve spreads. Below zero = inverted.';
    setSource(c, 'FRED (T10Y2Y, T10Y3M)');
    return simple(['CURVE_2s10s', 'CURVE_3m10y'], v => fmtNum(v * 100, 0) + 'bp', v => fmtNum(v * 100, 0) + 'bp', { zero: true })(c);
  }
  c.subEl.textContent = 'Nominal yields, 10Y real yield (TIPS) and 10Y breakeven inflation.';
  setSource(c, srcOf(['UST2Y', 'UST10Y', 'REAL10Y', 'BE10Y']));
  simple(['UST2Y', 'UST10Y', 'REAL10Y', 'BE10Y'], v => fmtNum(v, 2) + '%', v => fmtNum(v, 1) + '%')(c);
}
function buildLiquidity() {
  const g = $('#liqGrid');
  makeCard(g, { key: 'netliq', title: 'Fed net liquidity vs S&P 500', wide: true, source: 'FRED (WALCL, WDTGAL, RRPONTSYD), Yahoo Finance',
    seg: { key: 'liqMode', options: [['level', 'Levels'], ['chg13', '13w %'], ['yoy', 'YoY %']] }, render: renderNetLiq });
  makeCard(g, { key: 'comp', title: 'Fed balance sheet components', sub: 'USD trillions. Reserves are what banks hold at the Fed; TGA and reverse repo drain them.', source: 'FRED', render: renderComponents });
  makeCard(g, { key: 'fund', title: 'Repo funding stress', sub: 'Overnight rates minus interest on reserve balances (IORB), bp.', source: 'FRED', render: renderFunding });
  makeCard(g, { key: 'gcb', title: 'Global central bank balance sheets', source: 'FRED (WALCL, ECBASSETSW, JPNASSETS, DEXUSEU, DEXJPUS)',
    seg: { key: 'gcbMode', options: [['level', 'Level'], ['yoy', 'YoY %']] }, render: renderGCB });
  makeCard(g, { key: 'credit', title: 'Credit spreads', source: 'FRED (ICE BofA, Moody\'s)',
    seg: { key: 'creditMode', options: [['us', 'US'], ['global', 'Global'], ['long', 'Long history']] }, render: renderCredit });
  makeCard(g, { key: 'scarcity', title: 'Reserve scarcity', source: 'FRED (WRESBAL, GDP, TLAACBW027SBOG)',
    sub: 'Bank reserves as a share of nominal GDP and of commercial bank assets, with the levels where stress starts shaded. Into the bands, reserves move from ample towards scarce and repo spreads (Repo funding stress chart) tend to react.',
    render: renderScarcity });
  makeCard(g, { key: 'hf_basis', title: 'Hedge funds: Treasuries and repo', defaultRange: 'MAX', earliest: Date.UTC(2013, 0, 1),   // Design plan 11, chart 1
    kw: ['basis trade', 'hedge funds', 'repo', 'form pf', 'treasury basis'], source: 'Office of Financial Research, Hedge Fund Monitor', render: renderHfBasis });
  makeCard(g, { key: 'nfci', title: 'Chicago Fed financial conditions (NFCI)', sub: 'Weekly. Below zero = looser than the long-run average.', source: 'FRED (NFCI)',
    render: simple(['NFCI'], v => fmtNum(v, 2), v => fmtNum(v, 2), { zero: true }) });
  makeCard(g, { key: 'm2', title: 'US M2 vs S&P 500', kw: ['money supply', 'money market funds', 'cash on the sidelines'], source: 'FRED (M2SL); Yahoo Finance (^GSPC)',
    seg: { key: 'm2Mode', options: [['spx', 'vs S&P'], ['lead', '6m lead'], ['m2', 'M2'], ['mmf', 'Money funds']] }, render: renderM2 });
  makeCard(g, { key: 'rates', title: 'US Treasury yields', source: 'FRED',
    seg: { key: 'ratesMode', options: [['yields', 'Yields'], ['curve', 'Curve']] }, render: renderRates });
}
function renderMMF(c) {
  const L = [];
  if (has('MMF_TOTAL')) L.push({ name: 'All money market funds (quarterly)', data: pts(S.MMF_TOTAL, state.from, state.to).map(([t, v]) => [t, v / 1e6]), color: col(0), extra: { step: 'end' } });
  if (has('MMF_RETAIL')) L.push({ name: 'Retail money market funds (weekly)', data: pts(S.MMF_RETAIL, state.from, state.to).map(([t, v]) => [t, v / 1e3]), color: col(1) });
  if (!L.length) return setEmpty(c, NO_FRED);
  c.subEl.textContent = 'Assets of US money market funds, $ trillion. Retail = weekly (ICI); all funds = quarterly (Fed financial accounts).';
  setSource(c, 'FRED (WRMFNS, MMMFFAQ027S); ICI, Federal Reserve Z.1');
  drawLines(c, L, { fmt: v => '$' + fmtNum(v, 2) + 'tn', axisFmt: v => '$' + fmtNum(v, 1) + 'tn', areas: recessionAreas(state.from, state.to) });
  const r = has('MMF_RETAIL') ? asOf(S.MMF_RETAIL, state.to) : null, r1 = r && asOf(S.MMF_RETAIL, addMonths(r.t, -12));
  const head = r ? 'Retail funds $' + fmtNum(r.v / 1e3, 2) + 'tn on ' + dShort(r.t) + (r1 ? ' (' + sign(r.v - r1.v) + fmtNum(Math.abs(r.v / r1.v - 1) * 100, 0) + '% on a year)' : '') + '. ' : '';
  setNote(c, head + 'Money parked in funds can move into risk assets if yields on cash fall, but balances usually keep rising with interest income, so watch the pace, not the level.');
}
function renderLiquidity() {
  liquidityKpis(); liquiditySignals();
  ['netliq', 'comp', 'fund', 'scarcity', 'hf_basis', 'gcb', 'credit', 'nfci', 'm2', 'rates'].forEach(k => cards[k].render());
}

// ------------------------------------------------------------------ OVERVIEW (Strategist View)
const LOCAL_CCY = { SX5E: 'EUR', DAX: 'EUR', CAC: 'EUR', UKX: 'GBP', NKY: 'JPY', TOPIX: 'JPY', AS51: 'AUD', CSI300: 'CNY', SHCOMP: 'CNY',
  FTSEMIB: 'EUR', IBEX: 'EUR', HSI: 'HKD', HSCEI: 'HKD', STI: 'SGD', KLCI: 'MYR', JCI: 'IDR', KOSPI: 'KRW', TWSE: 'TWD', NIFTY: 'INR', IBOV: 'BRL' };
const USD_PER = { EUR: ['EURUSD', 1], GBP: ['GBPUSD', 1], AUD: ['AUDUSD', 1], JPY: ['USDJPY', -1], CNY: ['USDCNY', -1], HKD: ['USDHKD', -1],
  SGD: ['USDSGD', -1], MYR: ['USDMYR', -1], IDR: ['USDIDR', -1], KRW: ['USDKRW', -1], TWD: ['USDTWD', -1], INR: ['USDINR', -1], BRL: ['USDBRL', -1],
  THB: ['USDTHB', -1], PHP: ['USDPHP', -1] };
const CCY_CHOICES = [['local', 'Local currency'], ['USD', 'in USD'], ['SGD', 'in SGD'], ['MYR', 'in MYR'], ['EUR', 'in EUR'], ['GBP', 'in GBP'], ['JPY', 'in JPY'], ['AUD', 'in AUD']];
// prices that can be re-expressed in another currency: equities, commodities, crypto and USD ETFs (not FX pairs, yields or vol)
const convertible = id => S[id] && S[id].kind === 'price' && !/^FX/.test(S[id].group || '') && S[id].unit !== 'USD tn';
const OV_EQ = ['SPX', 'NDX', 'SX5E', 'UKX', 'NKY', 'TOPIX', 'CSI300', 'HSI', 'KOSPI', 'TWSE', 'STI', 'KLCI', 'JCI', 'NIFTY', 'AS51', 'IBOV'];
const OV_ROWS = [
  ['Equities', OV_EQ.concat(['EEM'])],
  ['Rates & credit', ['UST2Y', 'UST10Y', 'REAL10Y', 'CURVE_2s10s', 'JGB10Y', 'EA10Y', 'CN_10Y', 'SGS10Y', 'SORA3M', 'HY_OAS', 'BAA_10Y']],
  ['FX', ['DXY', 'EURUSD', 'USDJPY', 'USDCNY', 'USDSGD', 'USDMYR', 'AUDUSD']],
  ['Commodities & crypto', ['GOLD', 'BRENT', 'COPPER', 'BTC']],
  ['Volatility', ['VIX', 'MOVE']],
];
const STRESS = [  // [id, label, higher = more stress]
  ['VIX', 'VIX (equity vol)'], ['MOVE', 'MOVE (rates vol)'], ['BAA_10Y_BP', 'Baa − 10Y spread'], ['HY_OAS_BP', 'US HY spread'],
  ['NFCI', 'Chicago Fed NFCI'], ['STLFSI', 'St. Louis Fed stress'], ['SOFR_IORB', 'SOFR − IORB'],
];
state.ovCcy = 'local'; state.ovHorizon = 'W';
const convCache = new Map();
function usdPerUnit(ccy, t) {
  if (ccy === 'USD') return 1;
  const [id, dir] = USD_PER[ccy] || []; if (!id || !has(id)) return null;
  const a = asOf(S[id], t); if (!a || t - a.t > 7 * DAY) return null;
  return dir > 0 ? a.v : 1 / a.v;
}
function inCcy(id, target) {   // equity series expressed in target currency ('local' = unchanged); unlisted = USD
  const ccy = LOCAL_CCY[id] || 'USD';
  if (target === 'local' || ccy === target) return S[id];
  const key = id + '@' + target;
  if (convCache.has(key)) return convCache.get(key);
  const s = S[id], t = [], v = [];
  for (let i = 0; i < s.t.length; i++) {
    const a = usdPerUnit(ccy, s.t[i]), b = target === 'USD' ? 1 : usdPerUnit(target, s.t[i]);
    if (a != null && b != null) { t.push(s.t[i]); v.push(s.v[i] * a / b); }
  }
  const out = { ...s, id: key, t, v };
  convCache.set(key, out); return out;
}
function ma(s, i, n) { if (i < n - 1) return null; let x = 0; for (let k = i - n + 1; k <= i; k++) x += s.v[k]; return x / n; }
// ------------------------------------------------------------------ Design plan 13, Step 4: futures rows, one contract at a time
// The six rows below are front-month futures (Yahoo's continuous symbols), which jump on the day the front contract changes.
// The pipeline (pipeline/futures.py) adds each a companion, `ID_C`: the current front contract's own daily closes, and records
// every change of contract it sees on the row (`rolls`, from late November 2026), and keeps each front contract's own closes
// for good (archive/futures_closes.csv; the row's `fronts` carries the earlier fronts of the last 120 days). A change over
// three months or less is worked out on the contract that was the front at the window's end (the `to` of the last recorded
// change on or before that day): the companion if it is the current front, else that earlier front's kept closes; one
// contract, like for like, so a past week's figure never changes when the contract changes later. Windows ending before the
// first recorded change (their front was gone before it could be kept), longer windows and charts stay front month as quoted.
// futWin gives both figures; futTag the "roll" tag.
const FUT_ROWS = ['BRENT', 'WTI', 'GOLD', 'SILVER', 'COPPER', 'NATGAS'], FUT_LFL_DAYS = 93, FUT_TAG_MIN = 0.1;
function futComp(id, ccy) {
  const c = FUT_ROWS.includes(id) && S[id + '_C']; if (!c || !c.t || !c.t.length) return null;
  return ccy && ccy !== 'local' && ccy !== 'USD' ? inCcy(id + '_C', ccy) : c;
}
function futRolls(id, t0, t1) {   // the recorded changes of contract after t0, up to t1
  return ((S[id] && S[id].rolls) || []).filter(r => { const t = Date.parse(r.date + 'T00:00:00Z'); return t > t0 && t <= t1; });
}
function futFrontAt(id, t) {   // the contract that was the front on day t: the `to` of the last recorded change on or before it
  let c = null; for (const r of (S[id] && S[id].rolls) || []) if (Date.parse(r.date + 'T00:00:00Z') <= t) c = r.to; return c;
}
function futContract(id, contract, ccy) {   // that contract's own closes: the companion, or an earlier front's kept closes
  const C = S[id + '_C']; if (C && C.contract === contract) return { s: futComp(id, ccy), delivery: C.delivery };
  const f = ((S[id] && S[id].fronts) || []).find(x => x.contract === contract); if (!f || !f.dates || !f.dates.length) return null;
  const key = id + '_F_' + contract.split('.')[0];
  if (!S[key]) { S[key] = { id: key, label: `${S[id].label}, ${f.delivery} contract`, group: 'Commodities · contracts', kind: 'price', unit: S[id].unit, aux: true,
    source: `Yahoo Finance (${contract}), kept by the dashboard`, t: f.dates.map(d => Date.parse(d + 'T00:00:00Z')), v: f.closes }; LOCAL_CCY[key] = LOCAL_CCY[id]; }
  return { s: ccy && ccy !== 'local' && ccy !== 'USD' ? inCcy(key, ccy) : S[key], delivery: f.delivery };
}
function futWin(id, s, b, a, ccy) {   // the change from point b to point a of series s (the row, maybe converted): shown and quoted
  const q = chg(s, b.v, a.v), r = { v: q, q, lfl: false, rolls: FUT_ROWS.includes(id) ? futRolls(id, b.t, a.t) : [], long: a.t - b.t > FUT_LFL_DAYS * DAY };
  const k = r.long || !FUT_ROWS.includes(id) ? null : futFrontAt(id, a.t), x = k && futContract(id, k, ccy), c = x && x.s; if (!c) return r;
  const c1 = asOf(c, a.t), c0 = asOf(c, b.t);
  if (!c1 || !c0 || c1.t !== a.t || c0.t !== b.t || Math.abs(c1.v / a.v - 1) > 5e-4) return r;   // both days on that contract, and it is the row's that day
  return { ...r, v: chg(c, c0.v, c1.v), lfl: true, contract: k, delivery: x.delivery };
}
const futPct = v => `${v >= 0 ? '+' : '−'}${fmtNum(Math.abs(v), 1)}%`;
const futWhen = rs => rs.length ? `the contract changed on ${rs.map(x => dShort(Date.parse(x.date + 'T00:00:00Z'))).join(' and ')}` : '';
function futNote(id, r) {   // the hover text, or '' when the figure is the quoted one and the window holds no recorded change
  if (!r) return '';
  if (r.lfl && Math.abs(r.v - r.q) > FUT_TAG_MIN) return `Like for like, the ${r.delivery} contract (${r.contract.split('.')[0]}): ${futPct(r.v)}. As quoted, front month to front month: ${futPct(r.q)}` + (r.rolls.length ? `; ${futWhen(r.rolls)}.` : '.');
  if (r.rolls.length) return `Front month as quoted; ${r.rolls.length === 1 ? 'one recorded change' : r.rolls.length + ' recorded changes'} of contract in the window (${futWhen(r.rolls).replace('the contract changed on ', '')}).`;
  return '';
}
function futLineNote(ids) {   // one sentence for a card that draws futures rows as lines: front month, and the last recorded change
  const ok = ids.filter(id => FUT_ROWS.includes(id) && has(id)), many = ok.length > 1;
  const parts = ok.map(id => { const r = (S[id].rolls || []).slice(-1)[0];
    return r ? `${many ? S[id].label + ' ' : ''}${dShort(Date.parse(r.date + 'T00:00:00Z'))} (${futPct(r.gap)})` : null; }).filter(Boolean);
  if (!parts.length) return '';
  return many ? ` The futures lines are front-month contracts as quoted, which jump when the contract changes; the last recorded changes: ${parts.join(', ')} (the new contract against the old the day before).`
    : ` The line is the front-month contract as quoted; the last recorded change of contract was on ${parts[0]}, the new contract against the old the day before.`;
}
function futTag(id, r) {   // the "roll" tag beside a row's name, when the figure shown is not the quoted one
  return r && r.lfl && Math.abs(r.v - r.q) > FUT_TAG_MIN ? el('span', { class: 'wb2-day roll', text: 'roll', title: futNote(id, r) }) : null;
}
// z-score of the latest h-week change vs the previous 5 years of h-week changes (futures rows: the latest like for like, and the
// weeks holding a recorded change of contract left out of the history)
// a series published monthly has no change over a day or a week: its latest step is a month's (22 Dec 2026)
const slowCache = new Map();
function slowSer(s) {
  if (slowCache.has(s)) return slowCache.get(s);
  const n = s.t.length, g = []; for (let i = Math.max(1, n - 12); i < n; i++) g.push(s.t[i] - s.t[i - 1]);
  const r = g.length > 3 && g.sort((a, b) => a - b)[g.length >> 1] > 14 * DAY; slowCache.set(s, r); return r;
}
const SLOW_TIP = 'Published monthly: there is no weekly change to show';
function moveZ(id, h) {
  const s = S[id]; if (h < 4 && slowSer(s)) return null;
  const W = sampled(id, 'W');
  const k = upperIdx(W.t, state.to) - 1; if (k < h + 110) return null;
  const f = s.kind === 'price' ? (a, b) => Math.log(b / a) : (a, b) => b - a;
  let now = f(W.v[k - h], W.v[k]);
  const fut = FUT_ROWS.includes(id) ? id : null;
  let roll = null;
  if (fut) { const a = asOf(s, W.t[k]), b = asOf(s, W.t[k - h]), r = a && b && b.t < a.t ? futWin(id, s, b, a) : null; if (r && r.lfl) { now = Math.log(1 + r.v / 100); roll = r; } }
  const hist = []; for (let j = Math.max(h, k - 260); j < k; j++) { if (fut && futRolls(id, W.t[j - h], W.t[j]).length) continue; hist.push(f(W.v[j - h], W.v[j])); }
  const m = hist.reduce((a, b) => a + b, 0) / hist.length, sd = Math.sqrt(hist.reduce((a, b) => a + (b - m) ** 2, 0) / (hist.length - 1));
  if (!(sd > 0)) return null;
  const disp = s.kind === 'price' ? (Math.exp(now) - 1) * 100 : s.kind === 'yield' ? now * 100 : now;
  return { id, z: (now - m) / sd, chg: disp, t: W.t[k], roll };
}
// Design plan 13, Step 2: the markets the dashboard lists (Performance, search's markets, unusual moves): Yahoo's series, plus
// those from other publishers named here; a series marked `aux` (USDMYR_YH: Bank Negara's fallback and a health check) is never one
const MKT_OTHER = ['USDMYR'];
const mktListed = id => !S[id].aux && (((S[id].source || '').startsWith('Yahoo') && S[id].group !== 'Tickers' && S[id].group !== 'Derived') || MKT_OTHER.includes(id));
function movers(h) {
  const ids = Object.keys(S).filter(id => mktListed(id) || PERF_FRED.concat(['EUR_HY_OAS', 'ASIA_CORP_OAS', 'BAA_10Y', 'FWD5Y5Y']).includes(id));
  return ids.filter(id => has(id)).map(id => moveZ(id, h)).filter(Boolean).sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
}
function pctRank(s, to, years = 10) {
  const a = asOf(s, to); if (!a) return null;
  const lo = idxLE(s, addMonths(a.t, -12 * years)) + 1;
  let n = 0, below = 0;
  for (let i = Math.max(0, lo); i <= a.i; i++) { n++; if (s.v[i] <= a.v) below++; }
  return n > 50 ? { p: below / n * 100, v: a.v, t: a.t, since: s.t[Math.max(0, lo)] } : null;
}
function stressRows() {
  return STRESS.filter(([id]) => has(id)).map(([id, label]) => ({ id, label, ...pctRank(S[id], state.to) })).filter(r => r.p != null);
}
function stressBand(p) {
  return p >= 95 ? ['critical', 'Extreme', '▲▲ '] : p >= 80 ? ['serious', 'High', '▲ '] : p >= 50 ? ['warning', 'Elevated', ''] : ['good', 'Calm', ''];
}
function htmlBody(c) {
  c.chartEl.hidden = true; c.emptyEl.hidden = true;
  let b = c.root.querySelector('.html-body');
  if (!b) { b = el('div', { class: 'html-body' }); c.root.insertBefore(b, c.noteEl); }
  b.replaceChildren(); return b;
}
function fmtMove(s, c) {
  if (s.kind === 'price') return sign(c) + fmtNum(Math.abs(c), Math.abs(c) >= 10 ? 1 : 2) + '%';
  if (s.kind === 'yield') return sign(c) + fmtNum(Math.abs(c), 0) + 'bp';
  return sign(c) + fmtNum(Math.abs(c), 2);
}
function renderMoved(c) {   // Design plan 2: six rows (name, change, σ, a two-way bar), "All 14" opens the rest in place
  const h = state.ovHorizon === 'W' ? 1 : 4;
  const list = movers(h).slice(0, 14);
  const b = htmlBody(c);
  if (!list.length) { b.append(el('div', { class: 'muted', text: 'Not enough history yet.' })); return; }
  const show = c.mvAll ? list : list.slice(0, 6);
  b.append(el('ul', { class: 'rows mv' }, ...show.map(r => { const s = S[r.id], up = r.z >= 0;
    return el('li', { title: `${s.label}: ${fmtMove(s, r.chg)} over ${h === 1 ? 'the week' : '4 weeks'} to ${nice(r.t)}, ${zf(r.z)}σ against its own 5-year history` },
      el('span', { class: 't' }, s.label, ...(futTag(r.id, r.roll) ? [' ', futTag(r.id, r.roll)] : [])), el('span', { class: 'n ' + (r.chg >= 0 ? 'up' : 'dn'), text: fmtMove(s, r.chg) }),
      el('span', { class: 'm', text: zf(r.z).replace(/(\.\d)\d$/, '$1') + 'σ' }),
      el('span', { class: 'sig-bar' }, el('i', { class: up ? 'up' : 'dn', style: `width:${Math.min(50, Math.abs(r.z) / 8 * 50).toFixed(0)}%` }))); })));
  b.append(el('div', { class: 'card-foot' }, el('span', { text: `σ = size against that asset’s own 5 years of ${h === 1 ? 'weekly' : '4-week'} moves` }),
    list.length > 6 ? el('a', { href: '#', text: c.mvAll ? 'Fewer ↑' : `All ${list.length} →`, onclick: e => { e.preventDefault(); c.mvAll = !c.mvAll; c.render(); } }) : ''));
  c.csv = [['Asset', 'Change', 'z-score'], ...list.map(r => [S[r.id].label, r.chg.toFixed(2), r.z.toFixed(2)])];
  setNote(c, 'The largest moves against each asset’s own history. For the commodity futures the move is one contract, like for like (a “roll” tag when that differs from the front month as quoted), and weeks holding a recorded change of contract are left out of their history (recorded since late November 2026; earlier ones cannot be identified and stay).');
}
function renderFragile(c) {   // Design plan 2: the gauges only; the composite figure lives in the tile
  const rows = stressRows();
  const b = htmlBody(c);
  if (!rows.length) { b.append(el('div', { class: 'empty', text: NO_FRED })); c.csv = null; return; }
  b.append(el('ul', { class: 'rows gz' }, ...rows.sort((x, y) => y.p - x.p).map(r => { const [rs] = stressBand(r.p);
    return el('li', { title: `${r.label}: ${fmtNum(r.v, 2)} on ${nice(r.t)}, higher than ${Math.round(r.p)}% of readings since ${nice(r.since)}` },
      el('span', { class: 't', text: r.label }), el('span', { class: 'gz-bar' }, el('i', { style: `width:${r.p.toFixed(1)}%;--st:${tok('--' + rs)}` })),
      el('span', { class: 'n', text: `${Math.round(r.p)}` })); })));
  b.append(el('div', { class: 'card-foot' }, el('span', { text: 'Percentile of 10 years; 100 = most stressed' }),
    el('a', { href: '#', text: 'Stress →', onclick: e => { e.preventDefault(); goSub('stress', 'Stress composite'); } })));
  c.csv = [['Gauge', 'Value', 'Percentile (10y)', 'As of'], ...rows.map(r => [r.label, r.v, r.p.toFixed(1), iso(r.t)])];
  setNote(c, '');
}
function sparkSVG(s, from, to) {
  const p = pts(s, from, to); if (p.length < 2) return null;
  const W = 84, H = 22, xs = p.map(d => d[0]), ys = p.map(d => d[1]);
  const x0 = xs[0], x1 = xs[xs.length - 1], y0 = Math.min(...ys), y1 = Math.max(...ys);
  const d = p.map(([x, y]) => `${((x - x0) / (x1 - x0 || 1) * W).toFixed(1)},${(H - 2 - (y - y0) / (y1 - y0 || 1) * (H - 4)).toFixed(1)}`).join(' ');
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('aria-hidden', 'true');
  const pl = document.createElementNS(ns, 'polyline');
  pl.setAttribute('points', d); pl.setAttribute('fill', 'none'); pl.setAttribute('stroke', tok('--ink-2')); pl.setAttribute('stroke-width', '1.5');
  svg.append(pl); return svg;
}
function renderWhere(c) {
  const b = htmlBody(c);
  const tgt = state.ovCcy;
  const cols = [['1W', t => t - 7 * DAY], ['1M', t => addMonths(t, -1)], ['3M', t => addMonths(t, -3)],
    ['YTD', t => Date.UTC(new Date(t).getUTCFullYear() - 1, 11, 31)], ['12M', t => addMonths(t, -12)]];
  const tbl = el('table', { class: 'perf asset-table' });
  const hr = el('tr', {}, el('th', { text: 'Asset' }), el('th', { text: 'Last' }));
  cols.forEach(([k]) => hr.append(el('th', { text: k })));
  hr.append(el('th', { text: 'vs 200d', title: 'Distance from the 200-day moving average (prices only)' }), el('th', { text: '1W σ', title: 'This week’s move in standard deviations of its 5-year weekly moves' }), el('th', { text: '3M' }));
  tbl.append(el('thead', {}, hr));
  const tb = el('tbody'), csv = [['Group', 'Asset', 'Last', ...cols.map(c => c[0]), 'vs 200d %', '1W z']];
  const pos = tok('--pos'), neg = tok('--neg');
  const scale = { price: [2, 4, 8, 10, 15], yield: [10, 25, 50, 60, 80], level: [2, 4, 6, 6, 8] };
  for (const [g, ids] of OV_ROWS) {
    const ok = ids.filter(id => has(id)); if (!ok.length) continue;
    const conv = g === 'Equities' || g.startsWith('Commodities');
    tb.append(el('tr', { class: 'grp' }, el('td', { colspan: cols.length + 5, text: g + (conv && tgt !== 'local' ? ` · in ${tgt}` : '') })));
    for (const id of ok) {
      const s0 = S[id], s = conv && convertible(id) ? inCcy(id, tgt) : s0;
      const a = asOf(s, state.to); if (!a) continue;
      const tr = el('tr', { class: 'row', title: `${s0.source} · last ${nice(a.t)}` },
        el('td', { text: s0.label + (s !== s0 ? ` (${tgt})` : '') }),
        el('td', { text: s0.kind === 'yield' ? fmtNum(a.v, 2) + '%' : fmtVal(s0, a.v) }));
      const row = [g, s0.label, a.v];
      const tags = [];
      cols.forEach(([k, fn], j) => {   // Design plan 13: futures rows like for like up to three months (futWin)
        const slow = k === '1W' && slowSer(s0), bb = slow ? null : asOf(s, fn(a.t)), f = bb && bb.t < a.t && FUT_ROWS.includes(id) ? futWin(id, s, bb, a, tgt) : null, v = f ? f.v : bb ? chg(s, bb.v, a.v) : null;
        const td = moveCell(s, v, scale[s.kind][j], a.v), n = futNote(id, f); if (n) td.title = `${k}: ${n}`; if (slow) td.title = SLOW_TIP;
        if (futTag(id, f)) tags.push(`${k}: ${n}`);
        tr.append(td); row.push(v == null ? '' : v.toFixed(2));
      });
      if (tags.length) tr.firstChild.append(' ', el('span', { class: 'wb2-day roll', text: 'roll', title: tags.join('\n') }));
      let d200 = null;
      if (s.kind === 'price') { const m = ma(s, a.i, 200); if (m) d200 = (a.v / m - 1) * 100; }
      tr.append(el('td', { class: 'num ' + (d200 == null ? '' : d200 >= 0 ? 'up' : 'dn'), text: d200 == null ? '–' : (d200 >= 0 ? '▲ ' : '▼ ') + sign(d200) + fmtNum(Math.abs(d200), 1) + '%' }));
      const mz = moveZ(id, 1);
      tr.append(el('td', { text: mz ? zf(mz.z) : '–', style: mz && Math.abs(mz.z) >= 2 ? 'font-weight:650' : '' }));
      const sp = sparkSVG(s, addMonths(a.t, -3), a.t);
      tr.append(el('td', {}, sp || ''));
      row.push(d200 == null ? '' : d200.toFixed(2), mz ? mz.z.toFixed(2) : '');
      csv.push(row); tb.append(tr);
    }
  }
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl));
  if (typeof lbSummaryEl === 'function') { const ln = lbSummaryEl(() => c.render()); if (ln) b.prepend(ln); }   // WP52: the Leading board in one line
  c.csv = csv;
  setNote(c, `Changes to ${nice(state.to)}. ${tgt === 'local' ? 'Equities in local currency, commodities and crypto in USD.' : `Equities, commodities and crypto converted to ${tgt} at daily FX (markets already priced in ${tgt} are unchanged).`} Yields and spreads in bp, VIX/MOVE in points. ▲/▼ = above/below the 200-day average. Bold σ = an unusual week (|σ| ≥ 2).`);
}
function overviewKpis() {
  const box = $('#ovKpis'); box.replaceChildren();
  const tile = (label, value, delta, foot, statusTok) => box.append(el('div', { class: 'kpi' },
    el('div', { class: 'k-label', text: label }),
    el('div', { class: 'k-value' }, statusTok ? el('span', { class: 'qdot', style: `background:${tok(statusTok)}` }) : '', value),
    el('div', { class: 'k-delta', text: delta }), el('div', { class: 'k-asof', text: foot })));
  if (has('REG_QUAD')) { const q = asOf(S.REG_QUAD, state.to); tile('Macro regime', QUADS[q.v].name, QUADS[q.v].tag.replace('Inflation', 'Infl.'), 'data month ' + monthLab(q.t), QUADS[q.v].tok); }
  else tile('Macro regime', '–', 'needs FRED data', '');
  if (has('NET_LIQ')) { const s = S.NET_LIQ, a = asOf(s, state.to), b = asOf(s, a.t - 91 * DAY);
    tile('Fed net liquidity, 13w', fmtChg(s, a.v - b.v), `level ${fmtVal(s, a.v)}`, 'as of ' + nice(a.t)); }
  else tile('Fed net liquidity, 13w', '–', 'needs FRED data', '');
  if (has('STRESS_COMPOSITE')) { const a = asOf(S.STRESS_COMPOSITE, state.to), [lab, tk] = legacyBand(a.v);
    tile('Stress composite', `${ordinal(a.v)} pct`, lab, 'Funding · Credit · Growth vs 10 years', tk); }
  if (has('REC_PROB_NYF')) { const a = asOf(S.REC_PROB_NYF, state.to); tile('Recession odds, 12m', fmtNum(a.v, 0) + '%', 'NY Fed yield-curve model', monthLab(a.t)); }
  const above = OV_EQ.filter(id => has(id)).map(id => { const s = S[id], a = asOf(s, state.to); const m = a && ma(s, a.i, 200); return m ? a.v > m : null; }).filter(x => x != null);
  if (above.length) tile('Equity breadth', `${above.filter(Boolean).length} of ${above.length}`, 'indices above 200-day', 'as of ' + nice(state.to));
  if (has('DXY')) { const s = S.DXY, a = asOf(s, state.to), b = asOf(s, addMonths(a.t, -1)); tile('US dollar (DXY), 1M', fmtChg(s, chg(s, b.v, a.v)), `level ${fmtNum(a.v, 1)}`, 'as of ' + nice(a.t)); }
}
function talkingPoints() {
  const out = [], to = state.to;
  const mv = movers(1).slice(0, 3);
  if (mv.length) out.push(`Biggest moves this week (vs each asset’s 5-year norm): ${mv.map(r => `${S[r.id].label} ${fmtMove(S[r.id], r.chg)} (${zf(r.z)}σ)`).join('; ')}.`);
  const eq = OV_EQ.filter(id => has(id)).map(id => { const s = S[id], a = asOf(s, to), b = asOf(s, Date.UTC(new Date(a.t).getUTCFullYear() - 1, 11, 31)); const m = ma(s, a.i, 200);
    return { id, ytd: b ? chg(s, b.v, a.v) : null, up: m ? a.v > m : null }; }).filter(r => r.ytd != null).sort((a, b) => b.ytd - a.ytd);
  if (eq.length) out.push(`Equities: ${eq.filter(r => r.up).length} of ${eq.length} major indices sit above their 200-day average. YTD leaders: ${eq.slice(0, 2).map(r => `${S[r.id].label} ${fmtChg(S[r.id], r.ytd)}`).join(', ')}; laggards: ${eq.slice(-2).reverse().map(r => `${S[r.id].label} ${fmtChg(S[r.id], r.ytd)}`).join(', ')} (local currency).`);
  if (has('UST10Y')) { const s = S.UST10Y, a = asOf(s, to), b = asOf(s, addMonths(a.t, -1));
    let t = `Rates: UST 10Y at ${fmtNum(a.v, 2)}% (${fmtChg(s, chg(s, b.v, a.v))} over 1M)`;
    if (has('CURVE_2s10s')) t += `, 2s10s at ${fmtNum(asOf(S.CURVE_2s10s, to).v * 100, 0)}bp`;
    if (has('REAL10Y')) t += `, 10Y real yield ${fmtNum(asOf(S.REAL10Y, to).v, 2)}%`;
    out.push(t + '.'); }
  if (has('NET_LIQ')) { const s = S.NET_LIQ, a = asOf(s, to), b = asOf(s, a.t - 91 * DAY);
    let t = `Liquidity: Fed net liquidity ${a.v >= b.v ? 'up' : 'down'} ${fmtChg(s, Math.abs(a.v - b.v)).replace('+', '')} over 13 weeks to ${fmtVal(s, a.v)}`;
    if (has('SOFR_IORB')) { const pp = pts(S.SOFR_IORB, to - 30 * DAY, to).map(p => p[1]); if (pp.length) t += `; SOFR averaged ${fmtNum(pp.reduce((x, y) => x + y, 0) / pp.length, 1)}bp vs IORB over the past month`; }
    out.push(t + '.'); }
  if (has('REG_QUAD')) { const q = asOf(S.REG_QUAD, to), gm = asOf(S.REG_GM, to), im = asOf(S.REG_IM, to);
    out.push(`Macro regime: ${QUADS[q.v].name} as of ${monthLab(q.t)} data. Growth momentum ${gm.v >= 0 ? 'accelerating' : 'decelerating'} (${zf(gm.v)}), inflation momentum ${im.v >= 0 ? 'accelerating' : 'decelerating'} (${zf(im.v)}).`); }
  if (has('STRESS_COMPOSITE')) { const a = asOf(S.STRESS_COMPOSITE, to), bl = ['Funding', 'Credit', 'Growth'].filter(k => has(STRESS_IDS[k])).map(k => `${k} ${Math.round(asOf(S[STRESS_IDS[k]], to).v)}`);
    out.push(`Stress: composite at the ${ordinal(a.v)} percentile of the last 10 years (${legacyBand(a.v)[0].toLowerCase()}); blocks: ${bl.join(', ')}.`); }
  if (has('DXY')) { const s = S.DXY, a = asOf(s, to), b = asOf(s, addMonths(a.t, -1));
    let t = `USD: DXY ${fmtChg(s, chg(s, b.v, a.v))} over 1M`;
    if (has('USDSGD')) { const u = S.USDSGD, ua = asOf(u, to), ub = asOf(u, addMonths(ua.t, -1)); t += `; USD/SGD ${fmtNum(ua.v, 4)} (${fmtChg(u, chg(u, ub.v, ua.v))})`; }
    if (has('USDJPY')) t += `; USD/JPY ${fmtNum(asOf(S.USDJPY, to).v, 2)}`;
    out.push(t + '.'); }
  return out;
}
const TP_OPEN = 'sd-tp-open';   // display preference only (not the owner's writing), so plain localStorage
function renderPoints(c) {
  const b = htmlBody(c), pts_ = talkingPoints();
  const ul = el('ul', { class: 'points' }); pts_.forEach(p => ul.append(el('li', { text: p })));
  b.append(ul);
  c.csv = [['Talking point'], ...pts_.map(p => [p])];
  c.copyText = `Market snapshot, ${nice(state.to)}\n` + pts_.map(p => '• ' + p).join('\n');
  if (c.descEl) c.descEl.textContent = `${pts_.length} lines for clients, generated from today’s data: facts only, edit before sharing.`;
  setNote(c, '');
}
// ------------------------------------------------------------------ WHAT CHANGED (Strategist View → Today; weekly brief)
// Rule-based list of changes over the week to `end`, most important first. Monthly signals (regime, signposts)
// count as changed when the latest data month differs from the one before.
function goSub(tab, name) { setTab(tab); if (name && SUBTABS[tab]) { const i = subIndexOf(tab, name); if (i >= 0) setSub(tab, i); } }
function whatChanged(end = state.latest, { moves = true, notes = true, slow = false } = {}) {
  // each item: pri (1 = most important), text (one sentence), head + detail (two-part form for lists), tab/sub to open,
  // phrase (a short clause for the week's lead sentence; only regime, stress band, breadth and VIX-curve changes have one)
  const out = [], wk = end - 7 * DAY, add = (pri, text, tab, sub, head, detail, phrase) => out.push({ pri, text, tab, sub, head: head || text, detail: detail || '', phrase: phrase || null });
  // regime switch and method disagreement
  if (has('REG_QUAD')) { const a = asOf(S.REG_QUAD, end); if (a && a.i > 0 && S.REG_QUAD.v[a.i - 1] !== a.v)
    add(1, `Regime switched to ${QUADS[a.v].name} (from ${QUADS[S.REG_QUAD.v[a.i - 1]].name}) with the ${monthLab(a.t)} data.`, 'regime', 'Regime now',
      `Regime switched to ${QUADS[a.v].name}`, `from ${QUADS[S.REG_QUAD.v[a.i - 1]].name}, with the ${monthLab(a.t)} data`, `the macro regime switched to ${QUADS[a.v].name}`); }
  if (has('REG_Q_A', 'REG_QUAD')) { const r = asOf(S.REG_Q_A, end), c = asOf(S.REG_QUAD, end), r0 = r && r.i > 0 ? S.REG_Q_A.v[r.i - 1] : null;
    if (r && c && r.v !== c.v && r0 === c.v) add(2, `Raw regime signal newly points to ${QUADS[r.v].name} (${monthLab(r.t)}); needs a second month to confirm.`, 'regime', 'Regime now',
      `New raw regime signal`, `points to ${QUADS[r.v].name} (${monthLab(r.t)}); needs a second month to confirm`); }
  // stress composite band
  if (has('STRESS_COMPOSITE')) { const a = asOf(S.STRESS_COMPOSITE, end), b = asOf(S.STRESS_COMPOSITE, wk);
    if (a && b && legacyBand(a.v)[0] !== legacyBand(b.v)[0]) { const lab = legacyBand(a.v)[0].toLowerCase(), upB = a.v > b.v;
      add(upB ? 1 : 3, `Stress composite moved from ${legacyBand(b.v)[0].toLowerCase()} to ${lab} (${ordinal(b.v)} → ${ordinal(a.v)} percentile).`, 'stress', 'Stress composite',
        `Stress composite ${upB ? 'up' : 'down'} a band`, `${ordinal(a.v)} percentile, now “${lab}”`, `stress ${upB ? 'rose' : 'eased'} to ${lab}`); } }
  // peak signposts
  if (SIGN) { const n = SIGN.n_peaks, cols = SIGN.columns; let j = cols.length - 1; while (j > n && SIGN.triggered[j] == null) j--;
    if (j > n && SIGN.triggered[j] != null && SIGN.triggered[j - 1] != null && SIGN.triggered[j] > SIGN.triggered[j - 1])
      add(2, `Peak signposts: ${SIGN.triggered[j] - SIGN.triggered[j - 1]} more triggered in ${cols[j]} (${SIGN.triggered[j]} of ${SIGN.evaluated[j]}).`, 'stress', 'Peak signposts',
        'More peak signposts', `${SIGN.triggered[j] - SIGN.triggered[j - 1]} more triggered in ${cols[j]} (${SIGN.triggered[j]} of ${SIGN.evaluated[j]})`); }
  // breadth crossing 20% / 80%
  if (TICK) for (const mk of Object.keys(BR_MKTS)) { const b = breadth(mk); if (!b || !b.t.length) continue;
    const at = t => { const i = upperIdx(b.t, t) - 1; return i >= 0 ? b.a200[i] : null; }, x = at(end), y = at(wk);
    if (x == null || y == null) continue;
    for (const lv of [20, 80]) if ((y - lv) * (x - lv) < 0) add(lv === 20 && x < 20 ? 2 : 3, `${BR_MKTS[mk].name} breadth crossed ${lv}%: ${fmtNum(x, 0)}% of large caps above their 200-day average (${fmtNum(y, 0)}% a week ago).`, BR_PAGE[mk], 'Equities',
      `${BR_MKTS[mk].name} breadth crossed ${lv}%`, `${fmtNum(x, 0)}% of large caps above their 200-day average (${fmtNum(y, 0)}% a week ago)`, `${BR_MKTS[mk].name} breadth ${x > lv ? 'rose above' : 'fell below'} ${lv}%`); }
  // VIX term structure
  if (has('VIX', 'VIX3M')) { const r = t => { const a = asOf(S.VIX3M, t), b = asOf(S.VIX, t); return a && b ? a.v / b.v : null; }, x = r(end), y = r(wk);
    if (x != null && y != null && (x < 1) !== (y < 1)) add(x < 1 ? 1 : 3, x < 1 ? `VIX curve inverted: VIX3M/VIX at ${fmtNum(x, 2)}, below 1 (near-term fear above longer-term).` : `VIX curve back to normal: VIX3M/VIX at ${fmtNum(x, 2)}, above 1 again.`, 'posvol', 'Volatility',
      x < 1 ? 'VIX curve inverted' : 'VIX curve back to normal', `3-month ÷ spot VIX at ${fmtNum(x, 2)}, ${x < 1 ? 'below 1: near-term fear above longer-term' : 'above 1 again'}`,
      x < 1 ? 'the VIX curve inverted' : 'the VIX curve returned to normal'); }
  // central bank gauges
  cbPrep();
  for (const k of Object.keys(CBS)) { const a = cbStats(k, end), b = cbStats(k, wk); if (!a || !b || !a.spread || !b.spread) continue;
    if (a.p && b.p && Math.abs(a.p.v - b.p.v) >= 0.05) { add(1, `${CBS[k].short} changed its ${CBS[k].policyLab} by ${bp((a.p.v - b.p.v) * 100)} to ${fmtNum(a.p.v, 2)}%; market gauge now ${bp(a.spread.v)} (read: ${a.read.toLowerCase()}).`, 'cbwatch', CBS[k].sub,
      `${CBS[k].short} ${a.p.v > b.p.v ? 'raised' : 'cut'} by ${bp(Math.abs(a.p.v - b.p.v) * 100).replace('+', '')}`, `${CBS[k].policyLab} ${fmtNum(a.p.v, 2)}%; market gauge ${bp(a.spread.v)}`); continue; }
    const d = a.spread.v - b.spread.v; if (Math.abs(d) > CB_DEAD) add(2, `${CBS[k].short} pricing moved ${bp(d)} on the week (${CBS[k].gaugeLab} ${bp(a.spread.v)}; read: ${a.read.toLowerCase()}).`, 'cbwatch', CBS[k].sub,
      `${CBS[k].short} pricing moved`, `${CBS[k].gaugeLab} ${bp(a.spread.v)}, ${bp(d)} on the week`); }
  // big market moves (left out where What moved already lists them)
  if (moves) { const keep = state.to; state.to = end; const mv = movers(1).filter(r => Math.abs(r.z) >= 2).slice(0, 3); state.to = keep;
    for (const r of mv) add(Math.abs(r.z) >= 3 ? 1 : 2, `${S[r.id].label} ${fmtMove(S[r.id], r.chg)} on the week (${zf(r.z)}σ vs its 5-year norm).`, 'markets', 'Performance',
      `${S[r.id].label} ${fmtMove(S[r.id], r.chg)}`, `${zf(r.z)}σ vs its 5-year norm`); }
  // the slower evidence (22 Dec 2026; the What changed card only): tested leads that turned in their latest month, signals with a
  // record that switched on or off this month or last
  if (slow) {
    const few = (L, n = 3) => L.slice(0, n).join(', ') + (L.length > n ? ` and ${L.length - n} more` : ''), m0 = addMonths(Date.UTC(new Date(end).getUTCFullYear(), new Date(end).getUTCMonth(), 1), -1);
    if (typeof lbTurns === 'function' && LEADS) { const T = lbTurns().filter(x => x.r.tested && x.r.t >= addMonths(m0, -1));
      for (const [word, L] of [['weaker', T.filter(x => x.row.group !== 'Inflation' && x.r.dir < 0)], ['stronger', T.filter(x => x.row.group !== 'Inflation' && x.r.dir > 0)]])
        if (L.length) add(3, `Tested leads that turned ${word} in their latest month: ${L.map(x => x.row.name).join('; ')}.`, 'regime', 'Leading board', `${L.length} lead${L.length > 1 ? 's' : ''} turned ${word}`, few(L.map(x => x.row.name.replace(/,.*$/, '')), 2)); }
    if (SIG) { const R = SIG.signals.filter(x => TIER_W[x.tier] > 0);
      for (const [word, L] of [['on', R.filter(x => x.on && x.since && dayMs(x.since) >= m0)], ['off', R.filter(x => !x.on && x.off_since && dayMs(x.off_since) >= m0)]])
        if (L.length) add(3, `Signals switched ${word} this month or last: ${L.map(x => x.name).join('; ')}.`, 'signals', 'All signals', `${L.length} signal${L.length > 1 ? 's' : ''} switched ${word}`, few(L.map(x => x.name), 2)); }
  }
  // stale data
  if (HEALTH && HEALTH.n_bad) add(4, `${HEALTH.n_bad} data series stale or missing (Data health page).`, 'health', null, `${HEALTH.n_bad} data series stale`, 'see Data health');
  if (notes && typeof spNoteAlerts === 'function') { try { for (const [p, t] of spNoteAlerts()) add(p, t, 'sp', 'My notes'); } catch (e) { console.warn('note alerts', e); } }   // the owner's structured notes (browser only)
  return out.sort((a, b) => a.pri - b.pri);
}
// The week in one sentence (Design plan 2): the Strategist View's lead and the Weekly brief's lead, from the same rules, so
// the two never disagree. Facts only. Returns { segs: [text | {t, cls}], text, t } or null when the inputs are missing.
function weekLine(end = state.latest) {
  const eq = WK_ROWS[0][1].filter(id => has(id)).map(id => wkChange(id, end)).filter(r => r && r.w != null);
  if (eq.length < 6) return null;
  const ws = eq.map(r => r.w).sort((a, b) => a - b), n = ws.length, med = n % 2 ? ws[(n - 1) / 2] : (ws[n / 2 - 1] + ws[n / 2]) / 2;
  const dn = ws.filter(v => v < 0).length, upN = n - dn;
  let dir = 0, eqs;
  if (Math.max(dn, upN) >= Math.ceil(n * 0.8) && Math.abs(med) >= 2) {
    dir = med < 0 ? -1 : 1;
    const side = ws.filter(v => Math.sign(v) === dir).map(Math.abs).sort((a, b) => a - b);
    const a = Math.round(side[Math.min(1, side.length - 1)]), b = Math.round(side[Math.max(0, side.length - 2)]);
    eqs = [`world equities ${dir < 0 ? 'fell' : 'rose'} `, { t: a === b ? `about ${a}%` : `${a}–${b}%`, cls: dir < 0 ? 'dn' : 'up' }];
  } else if (Math.abs(med) < 1 && Math.abs(eq[0].w) < 2) eqs = ['world equities were little changed'];   // not when the first market, the S&P 500, itself moved 2% or more (week to 18 Dec 2026: +3.3%, Nasdaq +5.8%, Nikkei +5.1%; the median of nine was +0.7%)
  else eqs = [`equities were mixed (${upN} of ${n} higher)`];
  const keep = state.to; state.to = end; const vz = has('VIX') ? moveZ('VIX', 1) : null; state.to = keep;
  const hy = has('HY_OAS') ? wkChange('HY_OAS', end) : null, hyw = hy && hy.w != null ? hy.w : 0;   // bp
  const tone = dir < 0 && ((vz && vz.z >= 2) || hyw > 5) ? 'Risk-off: ' : dir > 0 && ((vz && vz.z <= -2) || hyw < -5) ? 'Risk-on: ' : '';
  let ph = whatChanged(end, { moves: false, notes: false }).filter(x => x.phrase).slice(0, 2).map(x => x.phrase);
  const d = has('DXY') ? wkChange('DXY', end) : null, r = has('REAL10Y') ? wkChange('REAL10Y', end) : null;
  const dd = d && d.w != null && Math.abs(d.w) >= 0.3 ? Math.sign(d.w) : 0, rr = r && r.w != null && Math.abs(r.w) >= 5 ? Math.sign(r.w) : 0;
  const vb = s => s > 0 ? 'rose' : 'fell';
  const usd = dd && rr ? (dd === rr ? `the dollar and real yields ${vb(dd)}` : `the dollar ${vb(dd)} while real yields ${vb(rr)}`) : dd ? `the dollar ${vb(dd)}` : rr ? `real yields ${vb(rr)}` : '';
  const build = () => { const segs = [tone, ...eqs]; if (ph.length) segs.push(', ' + ph.join(' and ')); if (usd) segs.push((ph.length && /while/.test(usd) ? '; ' : ', while ') + usd); segs.push('.');
    const s2 = segs.filter(x => x !== ''); if (!tone && typeof s2[0] === 'string') s2[0] = s2[0][0].toUpperCase() + s2[0].slice(1);
    return s2; };
  let segs = build(), text = () => segs.map(x => typeof x === 'string' ? x : x.t).join('');
  while (text().length > 200 && ph.length) { ph = ph.slice(0, -1); segs = build(); }
  return { segs, text: text(), t: Math.max(...eq.map(x => x.a.t)) };
}
const lineEl = (tag, w, attrs = {}) => el(tag, attrs, ...w.segs.map(x => typeof x === 'string' ? x : el('span', { class: x.cls, text: x.t })));
function renderOvLead() {   // Strategist View → Today: the week in one sentence, above the tiles
  const box = $('#ovLead'); if (!box) return; box.replaceChildren();
  let w = null; try { w = weekLine(state.latest); } catch (e) { console.warn('week line', e); }
  if (!w) return;
  box.append(el('div', { class: 'eyebrow', text: `This week · to ${dLong(w.t)}` }), lineEl('h2', w));
}
function renderChanges(c) {   // Design plan 2: at most five rows (dot, subject, one line); market moves live in What moved
  const b = htmlBody(c), L = whatChanged(state.latest, { moves: false, slow: true });
  setCount(c, L.length ? `${L.length} change${L.length > 1 ? 's' : ''}` : '');
  if (!L.length) { b.append(el('div', { class: 'muted', text: 'Nothing crossed a threshold this week.' })); return; }
  b.append(el('ul', { class: 'rows chg' }, ...L.slice(0, 5).map(x => el('li', {},
    el('span', { class: 'dot', style: `--st:${tok(x.pri === 1 ? '--critical' : x.pri === 2 ? '--warning' : '--muted')}` }),
    el('button', { type: 'button', class: 'lnk t wrap', title: x.text + (x.tab ? ' (click to open)' : ''), onclick: () => x.tab && goSub(x.tab, x.sub) },
      el('b', { text: x.head }), x.detail ? ` · ${x.detail}` : '')))));
  const rules = el('p', { class: 'muted small', hidden: true, text: 'Rules: regime switch or new raw signal; stress band change; more peak signposts; breadth crossing 20% or 80%; tested leads that turned in their latest month, and signals with a record switched on or off this month or last; VIX curve inverting or recovering; a central bank rate change or a gauge move over 15bp; an idea hitting its target or stop; stale data. Market moves of 2σ or more are in What moved. Red = most important; click a line to open its page.' });
  b.append(el('div', { class: 'card-foot' }, el('span', { text: L.length > 5 ? `${L.length - 5} more on the Weekly brief` : '' }),
    el('a', { href: '#', text: 'How the rules work ▸', onclick: e => { e.preventDefault(); rules.hidden = !rules.hidden; e.target.textContent = rules.hidden ? 'How the rules work ▸' : 'Hide the rules ▴'; } })), rules);
  c.csv = [['priority', 'change', 'page'], ...L.map(x => [x.pri, x.text, x.tab])];
  setNote(c, '');
}
function setCount(c, txt) {   // a quiet count or qualifier beside a card's title
  let s = c.titleEl.querySelector('.card-count'); if (!s) { s = el('span', { class: 'card-count' }); c.titleEl.append(s); }
  s.textContent = txt || ''; s.hidden = !txt;
}

// Strategist View: the Signals page's active ideas in two columns (bullish, bearish), plus rules that just ended
function renderOvSignals(c) {   // Design plan 2: Bearish / Bullish rows (sell-side first), each opens the Signals page
  const b = htmlBody(c);
  setCount(c, 'research prompts');
  if (!SIG) { b.append(el('div', { class: 'muted', text: 'Waiting for the signal engine.' })); return; }
  const dis = sigStore().dismissed || {}, ideas = SIG.ideas.filter(g => g.net > 0 && !dis[g.target + '|' + g.dir]);
  const go = side => { state.sigSide = side; goSub('signals', 'Ideas to investigate'); };
  for (const [lab, cls, L] of [['Bearish', 'dn', ideas.filter(g => sigSide(g) < 0)], ['Bullish', 'up', ideas.filter(g => sigSide(g) > 0)]]) {
    b.append(el('div', { class: 'rows-h', text: `${lab} · ${L.length}` }));
    if (!L.length) { b.append(el('div', { class: 'muted small', text: 'None active.' })); continue; }
    b.append(el('ul', { class: 'rows sg' }, ...L.slice(0, 4).map(g => { const x = sigById(g.signals[0]);
      return el('li', {}, el('span', { class: 'dir ' + cls, text: cls === 'dn' ? '▼' : '▲' }),
        el('button', { type: 'button', class: 'lnk t', text: g.target_name, title: sigHeadline(g, x.best_h) + (x.since ? ` · since ${monthLab(dayMs(x.since))}` : ''), onclick: () => go(cls) }),
        el('span', { class: 'm', text: `${x.best_h}m · ${x.tier === 'Tested edge' ? 'tested' : x.tier === 'Thin evidence' ? 'thin' : 'context'}` })); }),
      L.length > 4 ? el('li', {}, el('span', {}), el('span', { class: 'm', text: `+${L.length - 4} more` }), el('span', {})) : ''));
  }
  let ended = [];
  if (SIG.signals.some(x => 'off_since' in x)) {
    const m0 = addMonths(Date.UTC(new Date(state.latest).getUTCFullYear(), new Date(state.latest).getUTCMonth(), 1), -3);
    ended = SIG.signals.filter(x => !x.on && x.off_since && dayMs(x.off_since) >= m0 && TIER_W[x.tier] > 0);
  }
  b.append(el('div', { class: 'card-foot' }, el('span', { title: ended.map(x => `${x.target_name} (${monthLab(dayMs(x.off_since))})`).join('; '),
    text: ended.length ? 'Just ended: ' + ended.slice(0, 2).map(x => `${x.target_name} ${sigSide(x) > 0 ? '▲' : '▼'}`).join(' · ') + (ended.length > 2 ? ` +${ended.length - 2}` : '') : '' }),
    el('a', { href: '#', text: 'Signals →', onclick: e => { e.preventDefault(); goSub('signals', 'Ideas to investigate'); } })));
  setNote(c, '');
  setSource(c, 'Dashboard signal engine (pipeline/signals.py) on FRED, Yahoo Finance, OECD, DGBAS and DOSM data');
}
function buildOverview() {   // Design plan 2: two rows of three cards, then the talking points folded at the foot
  const g = $('#ovGrid'); g.classList.add('g3');
  makeCard(g, { key: 'moved', range: false, title: 'What moved', source: 'Yahoo Finance, FRED',
    seg: { key: 'ovHorizon', options: [['W', '1 week'], ['M', '4 weeks']] }, render: renderMoved });
  makeCard(g, { key: 'changes', range: false, title: 'What changed', source: 'Dashboard rules', render: renderChanges });
  makeCard(g, { key: 'ov_signals', range: false, title: 'Signals', render: renderOvSignals });
  makeCard(g, { key: 'fragile', range: false, title: 'Stress gauges', source: 'FRED, Yahoo Finance', render: renderFragile });
  makeCard(g, { key: 'cal_next', range: false, title: 'Week ahead', source: 'FRED release calendar; central bank schedules; estimated windows for Asian releases', render: renderCalNext });
  makeCard(g, { key: 'headlines', range: false, title: 'Headlines', render: renderHeadlinesCard });
  makeCard(g, { key: 'ov_split', range: false, title: 'Where the evidence disagrees', wide: true, kw: ['conflict', 'contradiction', 'mixed signals', 'both sides', 'disagreement'], render: c => renderOvSplit(c) });   // review of 22 Dec 2026 (leads.js)
  makeCard(g, { key: 'where', range: false, title: 'Where we are', wide: true, sub: 'Cross-asset snapshot. Switch the currency to see equity and commodity returns as a USD, SGD, MYR, EUR, GBP, JPY or AUD investor.', source: 'Yahoo Finance, FRED',
    seg: { key: 'ovCcy', select: true, label: 'Currency for equity moves', options: CCY_CHOICES }, render: renderWhere });
  const tp = makeCard(g, { key: 'points', range: false, title: 'Talking points', wide: true, source: 'FRED, Yahoo Finance', render: renderPoints });
  tp.root.classList.add('fold-card');
  tp.descEl = el('span', { class: 'fold-desc', text: 'Lines for clients, generated from today’s data: facts only, edit before sharing.' });
  tp.titleEl.parentElement.append(tp.descEl);
  let open = false; try { open = localStorage.getItem(TP_OPEN) === '1'; } catch (e) { /* closed */ }
  const showBtn = el('button', { class: 'ghost', type: 'button', text: open ? 'Hide ▴' : 'Show ▸', 'aria-expanded': String(open), onclick: () => {
    open = !open; tp.root.classList.toggle('folded', !open); showBtn.textContent = open ? 'Hide ▴' : 'Show ▸'; showBtn.setAttribute('aria-expanded', String(open));
    try { localStorage.setItem(TP_OPEN, open ? '1' : '0'); } catch (e) { /* kept for this visit */ } } });
  tp.root.classList.toggle('folded', !open);
  const copy = el('button', { class: 'ghost', type: 'button', text: 'Copy', title: 'Copy as text', onclick: async () => {
    try { await navigator.clipboard.writeText(tp.copyText || ''); copy.textContent = 'Copied'; setTimeout(() => copy.textContent = 'Copy', 1500); } catch (e) { alert(tp.copyText); } } });
  tp.root.querySelector('.card-tools').prepend(showBtn, copy);
  for (const k of ['points', 'changes', 'ov_signals', 'headlines', 'fragile', 'where', 'cal_next', 'moved']) { const r = cards[k].root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
}
const CARD_SOURCES = {"netliq": "FRED (WALCL Fed total assets, WDTGAL Treasury General Account, RRPONTSYD overnight reverse repo); S&P 500 from Yahoo Finance (^GSPC)", "comp": "FRED (WALCL, WRESBAL, WDTGAL, RRPONTSYD)", "fund": "FRED (SOFR, EFFR, IORB)", "scarcity": "FRED (WRESBAL reserves, GDP nominal GDP, TLAACBW027SBOG commercial bank assets); ratios calculated", "gcb": "FRED (WALCL Fed, ECBASSETSW ECB, JPNASSETS BoJ; FX DEXUSEU, DEXJPUS); USD conversion calculated", "nfci": "Chicago Fed via FRED (NFCI)", "quad": "Dashboard calculation from FRED (CFNAI, INDPRO, PAYEMS, RRSFS, ICSA, CPIAUCSL, CPILFESL, PCEPILFE)", "comp_gi": "Dashboard calculation from FRED (CFNAI, INDPRO, PAYEMS, RRSFS, ICSA, CPIAUCSL, CPILFESL, PCEPILFE); recession shading NBER (USREC)", "regtable": "Regimes: dashboard calculation from FRED; returns: Yahoo Finance prices (ETFs adjusted for dividends)", "zg": "FRED (CFNAI, INDPRO, PAYEMS, RRSFS, ICSA); z-scores calculated; recession shading NBER (USREC)", "zi": "FRED (CPIAUCSL, CPILFESL, PCEPILFE); z-scores calculated; recession shading NBER (USREC)", "sahm": "FRED (SAHMREALTIME); recession shading NBER (USREC)", "recprob": "Yield-curve model: NY Fed method applied to FRED T10Y3M; Chauvet-Piger: FRED (RECPROUSM156N)", "infl": "BLS via FRED (CPIAUCSL, CPILFESL); BEA via FRED (PCEPILFE); YoY calculated", "claims": "US Department of Labor via FRED (ICSA)", "points": "Calculated from the data on this dashboard (Yahoo Finance, FRED, US Treasury, MOF Japan, ECB, SingStat)", "moved": "Yahoo Finance (prices, FX, VIX/MOVE); FRED, US Treasury, MOF Japan, ECB (yields, spreads); σ calculated", "fragile": "Yahoo Finance (^VIX, ^MOVE); FRED (BAA10Y, BAMLH0A0HYM2, NFCI, STLFSI4, SOFR, IORB); percentiles calculated", "where": "Yahoo Finance (indices, FX, commodities, crypto, VIX/MOVE); FRED / US Treasury / MOF Japan / ECB (yields); FRED (credit spreads); hover a row for its exact source", "xcurve": "US Treasury (Daily Par Yield Curve); Ministry of Finance Japan (JGB interest rates); ECB Data Portal (YC, AAA euro area government spot curve)", "teny": "US Treasury (Daily Par Yield Curve, 10Y); MOF Japan (JGB 10Y); ECB Data Portal (YC SR_10Y)", "slopes": "US Treasury / MOF Japan / ECB Data Portal curves; spreads calculated; recession shading NBER (USREC)", "real": "US Treasury (Daily Par Real Yield Curve and Par Yield Curve); breakeven calculated", "diff": "US Treasury, MOF Japan, ECB Data Portal (10Y yields); Yahoo Finance (JPY=X, EURUSD=X)", "hedged": "US Treasury (3M, 10Y), MOF Japan (1Y, 10Y), ECB Data Portal (3M, 10Y); hedged yields calculated", "shifts": "Yahoo Finance and FRED / US Treasury / MOF Japan / ECB series; correlations calculated"};
function applyPairToggles() { for (const k of ['ism_ip', 'ism_sv', 'bc_cn', 'bc_mkt', 'bc_my', 'bc_ea', 'netliq', 'diff', 'sneer', 'cn_spread', 'lei', 'leadlag', 'cugold', 'cycdef', 'vol_ratio', 'pos_hist']) if (cards[k]) pairToggle(cards[k]); }
function applySources() { for (const [k, v] of Object.entries(CARD_SOURCES)) if (cards[k]) setSource(cards[k], v); }
function renderOverview() {
  overviewKpis(); renderOvLead();
  ['moved', 'changes', 'ov_signals', 'fragile', 'cal_next', 'headlines', 'ov_split', 'where', 'points'].forEach(k => cards[k].render());
}

// ------------------------------------------------------------------ REGIME
const QUADS = {
  1: { name: 'Goldilocks', tag: 'Growth ↑ · Inflation ↓', tok: '--s3', text: 'Typically favours equities (growth, tech) and credit. Bonds do fine as inflation cools.' },
  2: { name: 'Overheat', tag: 'Growth ↑ · Inflation ↑', tok: '--s4', text: 'Typically favours commodities, cyclicals and value. Long bonds lag as yields rise.' },
  3: { name: 'Stagflation', tag: 'Growth ↓ · Inflation ↑', tok: '--s2', text: 'Typically favours cash, gold and commodities. Equities and bonds both struggle.' },
  4: { name: 'Slowdown', tag: 'Growth ↓ · Inflation ↓', tok: '--s1', text: 'Typically favours long-duration bonds, defensives and the USD. Cyclicals lag.' },
};
const qColor = q => tok(QUADS[q].tok);
const monthLab = t => { const d = new Date(t); return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const zf = v => (v > 0 ? '+' : v < 0 ? '−' : '') + fmtNum(Math.abs(v), 2);
const REG_ASSETS = ['SPX', 'NDX', 'RTY', 'XLK', 'XLF', 'XLE', 'VNQ', 'SX5E', 'NKY', 'EEM', 'AAXJ', 'STI', 'TLT', 'IEF', 'LQD', 'HYG', 'EMB', 'GOLD', 'BRENT', 'COPPER', 'DXY', 'USDJPY', 'BTC'];
state.regLag = 'lag'; state.regSpan = 'long'; state.regAsset = 'SPX';

function regimeRuns(from, to) {   // consecutive months in the same regime -> [start, end, quad]
  const q = S.REG_QUAD, runs = [];
  for (let i = 0; i < q.t.length; i++) {
    const a = q.t[i], b = i + 1 < q.t.length ? q.t[i + 1] : addMonths(a, 1);
    if (b < from || a > to) continue;
    const last = runs[runs.length - 1];
    if (last && last[2] === q.v[i] && last[1] === a) last[1] = b; else runs.push([a, b, q.v[i]]);
  }
  return runs.map(([a, b, v]) => [Math.max(a, from), Math.min(b, to), v]);
}
function recessionAreas(from, to) {
  if (!has('USREC')) return [];
  const s = S.USREC, out = [];
  for (let i = 0; i < s.t.length; i++) {
    if (s.v[i] !== 1) continue;
    const a = s.t[i], b = addMonths(a, 1);
    if (b < from || a > to) continue;
    const last = out[out.length - 1];
    if (last && last[1] === a) last[1] = b; else out.push([a, b]);
  }
  return out.map(([a, b]) => [Math.max(a, from), Math.min(b, to), hexA(tok('--muted'), 0.16), 'US recession (NBER)']);
}
function regimeKpis() {
  const box = $('#regKpis'); box.replaceChildren();
  const now = $('#regNow'); now.replaceChildren();
  if (!has('REG_QUAD')) { box.append(el('div', { class: 'muted small', text: NO_FRED })); return; }
  const q = asOf(S.REG_QUAD, state.to);
  // how long in this regime
  let k = q.i; while (k > 0 && S.REG_QUAD.v[k - 1] === q.v) k--;
  const prev = k > 0 ? S.REG_QUAD.v[k - 1] : null;
  const tile = (label, valueNode, delta, asofTxt) => box.append(el('div', { class: 'kpi' },
    el('div', { class: 'k-label', text: label }), el('div', { class: 'k-value' }, valueNode),
    el('div', { class: 'k-delta', text: delta }), el('div', { class: 'k-asof', text: asofTxt })));
  tile('Confirmed regime', el('span', {}, el('span', { class: 'qdot', style: `background:${qColor(q.v)}` }), QUADS[q.v].name),
    `${q.i - k + 1} month${q.i - k ? 's' : ''} in a row` + (prev ? ` · from ${QUADS[prev].name}` : ''), `data month ${monthLab(q.t)}`);
  const gm = asOf(S.REG_GM, state.to), im = asOf(S.REG_IM, state.to);
  tile('Growth momentum', el('span', { text: zf(gm.v) }), gm.v >= 0 ? 'accelerating' : 'decelerating', `z-score change · ${monthLab(gm.t)}`);
  tile('Inflation momentum', el('span', { text: zf(im.v) }), im.v >= 0 ? 'accelerating' : 'decelerating', `z-score change · ${monthLab(im.t)}`);
  regimeSignalTiles(box);
  const simple = (id, label, fmt, desc) => {
    if (!has(id)) return;
    const a = asOf(S[id], state.to); if (!a) return;
    tile(label, el('span', { text: fmt(a.v) }), desc(a.v), monthLab(a.t));
  };
  simple('GDPNOW', 'GDPNow (Atlanta Fed)', v => sign(v) + fmtNum(Math.abs(v), 1) + '%', v => v < 0 ? '⚠ contraction estimate' : v < 1 ? 'below-trend growth' : v > 3 ? 'above-trend growth' : 'around trend', );
  simple('SAHM', 'Sahm rule', v => fmtNum(v, 2) + 'pp', v => v >= 0.5 ? '⚠ triggered (≥0.50)' : `trigger at 0.50 (${fmtNum(0.5 - v, 2)}pp away)`);
  simple('REC_PROB_NYF', 'Recession odds, 12m (curve)', v => fmtNum(v, 0) + '%', v => v >= 30 ? '⚠ elevated (≥30%)' : 'NY Fed yield-curve model');
  simple('CORE_CPI_3M', 'Core CPI, 3m annualised', v => fmtNum(v, 1) + '%', v => has('CORE_CPI_YOY') ? `YoY ${fmtNum(asOf(S.CORE_CPI_YOY, state.to).v, 1)}%` : '');
  for (const n of [1, 2, 3, 4]) {
    now.append(el('div', { class: 'quad' + (n === q.v ? ' on' : ''), style: `--qc:${qColor(n)}` },
      el('h3', {}, el('span', { text: QUADS[n].name + (n === q.v ? ' · now' : '') }), el('span', { class: 'tag', text: QUADS[n].tag })),
      el('p', { text: QUADS[n].text })));
  }
}
function renderQuadPath(c) {
  if (!has('REG_GM', 'REG_IM')) return setEmpty(c, NO_FRED);
  const gm = S.REG_GM, im = S.REG_IM, imMap = new Map(im.t.map((t, i) => [t, im.v[i]]));
  let p = [];
  for (let i = 0; i < gm.t.length; i++) if (gm.t[i] >= addMonths(state.from, -1) && gm.t[i] <= state.to && imMap.has(gm.t[i])) p.push([gm.v[i], imMap.get(gm.t[i]), gm.t[i]]);
  const capped = p.length > 36; if (capped) p = p.slice(-36);
  if (!p.length) return setEmpty(c, 'No regime readings in this date range.');
  const qOf = (x, y) => x >= 0 ? (y < 0 ? 1 : 2) : (y >= 0 ? 3 : 4);
  const m = Math.max(0.3, ...p.map(d => Math.max(Math.abs(d[0]), Math.abs(d[1])))) * 1.2;
  c.subEl.textContent = `Change in growth (x) and inflation (y) composites, monthly path from ${monthLab(p[0][2])} to ${monthLab(p[p.length - 1][2])}${capped ? ' (last 36 months of range)' : ''}. Larger dot = latest.`;
  const o = baseOpt();
  o.legend.show = false;
  o.grid = { left: 8, right: 16, top: 14, bottom: 8, containLabel: true };
  o.tooltip = { ...o.tooltip, trigger: 'item', formatter: pp => {
    if (!pp.data || pp.data.length < 3) return '';
    const [x, y, t] = pp.data;
    return `<div style="color:${tok('--ink-2')};margin-bottom:4px">${esc(monthLab(t))} · ${esc(QUADS[qOf(x, y)].name)}</div><b>${zf(x)}</b> growth momentum<br><b>${zf(y)}</b> inflation momentum`;
  } };
  const ax = name => ({ type: 'value', min: -m, max: m, name, nameLocation: 'end', nameTextStyle: { color: tok('--muted'), fontSize: 11 },
    axisLabel: { color: tok('--muted'), fontSize: 11, formatter: v => v.toFixed(1), showMinLabel: false, showMaxLabel: false }, splitLine: { lineStyle: { color: tok('--grid') } },
    axisLine: { onZero: true, lineStyle: { color: tok('--axis') } }, axisTick: { show: false } });
  o.xAxis = ax('Growth →'); o.yAxis = ax('Inflation ↑');
  const QPOS = { 1: 'insideBottomRight', 2: 'insideTopRight', 3: 'insideTopLeft', 4: 'insideBottomLeft' };
  const area = (x0, x1, y0, y1, n) => [{ coord: [x0, y0], itemStyle: { color: hexA(qColor(n), 0.10) }, name: QUADS[n].name,
    label: { show: true, color: tok('--ink-2'), fontSize: 12, fontWeight: 600, position: QPOS[n], distance: 8 } }, { coord: [x1, y1] }];
  const n = p.length;
  o.series = [
    { type: 'line', data: p.map(d => [d[0], d[1], d[2]]), showSymbol: false, lineStyle: { color: tok('--muted'), width: 1 }, silent: true, z: 1,
      markArea: { silent: true, data: [area(0, m, -m, 0, 1), area(0, m, 0, m, 2), area(-m, 0, 0, m, 3), area(-m, 0, -m, 0, 4)] } },
    { type: 'scatter', z: 3, data: p.map((d, i) => ({ value: d, symbolSize: i === n - 1 ? 16 : 7 + 5 * (i / n),
      itemStyle: { color: qColor(qOf(d[0], d[1])), opacity: i === n - 1 ? 1 : 0.35 + 0.55 * (i / n), borderColor: tok('--surface'), borderWidth: 2 },
      label: { show: i === n - 1 || i === 0, formatter: monthLab(d[2]), position: 'right', color: tok('--ink'), fontSize: 11, fontWeight: i === n - 1 ? 600 : 400 } })) },
  ];
  inst(c).setOption(o, true);
  c.csv = [['Month', 'Growth momentum', 'Inflation momentum', 'Regime'], ...p.map(d => [iso(d[2]).slice(0, 7), d[0], d[1], QUADS[qOf(d[0], d[1])].name])];
}
function renderRegimeHistory(c) {
  if (!has('REG_QUAD')) return setEmpty(c, NO_FRED);
  const id = has(state.regAsset) ? state.regAsset : 'SPX', s = S[id];
  const data = pts(s, state.from, state.to);
  const runs = regimeRuns(state.from, state.to);
  c.titleEl.textContent = `Regime history: ${s.label}`;
  setSource(c, `Regimes: dashboard calculation from FRED; ${s.source}`);
  const qs = S.REG_QUAD, holes = []; for (let i = 1; i < qs.t.length; i++) for (let t = addMonths(qs.t[i - 1], 1); t < qs.t[i]; t = addMonths(t, 1)) if (t >= state.from && t <= state.to) holes.push(t);
  c.subEl.textContent = 'Background = regime for each data month. Regimes are only known 1–2 months later, when the data is published.'
    + (holes.length ? ` No reading for ${holes.map(monthLab).join(' and ')}: the US never published its October 2025 figures (the government shutdown), so that month and any month whose comparison reaches it are left empty; nothing is filled in.` : '');   // Design plan 12, Step 2
  const series = [line(s.label, data, tok('--ink-2'))];
  series[0].markArea = { silent: true, data: runs.map(([a, b, q]) => [{ xAxis: a, itemStyle: { color: hexA(qColor(q), 0.28) } }, { xAxis: b }]) };
  for (const n of [1, 2, 3, 4]) series.push({ name: QUADS[n].name, type: 'line', data: [], itemStyle: { color: qColor(n) }, lineStyle: { color: qColor(n) } });
  const o = baseOpt();
  o.legend.data = [1, 2, 3, 4].map(n => ({ name: QUADS[n].name, icon: 'rect', itemStyle: { color: qColor(n) } }));
  o.tooltip.formatter = ps => {
    const p = (Array.isArray(ps) ? ps : [ps]).find(x => x.seriesIndex === 0); if (!p) return '';
    const q = asOf(S.REG_QUAD, p.value[0]);
    return `<div style="color:${tok('--ink-2')};margin-bottom:4px">${esc(nice(p.value[0]))}</div><b>${esc(fmtVal(s, p.value[1]))}</b> ${esc(s.label)}` +
      (q ? `<br><span style="color:${tok('--ink-2')}">Regime (data month ${esc(monthLab(q.t))}): </span><b>${esc(QUADS[q.v].name)}</b>` : '');
  };
  o.xAxis = timeAxis(); o.yAxis = valAxis(v => fmtNum(v, autoDec(v)));
  o.series = series;
  setZoomable(c, o);
  c.csv = [['Date', s.label, 'Regime'], ...data.map(([t, v]) => { const q = asOf(S.REG_QUAD, t); return [iso(t), v, q ? QUADS[q.v].name : '']; })];
}
function monthEnds(s) {  // month key (UTC month start ms) -> last value in that month
  const m = new Map();
  for (let i = 0; i < s.t.length; i++) { const d = new Date(s.t[i]); m.set(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1), s.v[i]); }
  return m;
}
function renderRegimeTable(c) {
  c.chartEl.hidden = true; c.emptyEl.hidden = true;
  let wrap = c.root.querySelector('.table-wrap');
  if (!wrap) { wrap = el('div', { class: 'table-wrap' }); c.root.insertBefore(wrap, c.noteEl); }
  wrap.replaceChildren();
  if (!has('REG_QUAD')) { wrap.append(el('div', { class: 'empty', text: NO_FRED })); return; }
  const q = S.REG_QUAD, qMap = new Map(q.t.map((t, i) => [t, q.v[i]]));
  const lag = state.regLag === 'lag' ? 2 : 0;
  const lo = state.regSpan === 'range' ? state.from : -Infinity, hi = state.regSpan === 'range' ? state.to : Infinity;
  const cur = asOf(q, state.to);
  const rows = [], counts = { 1: 0, 2: 0, 3: 0, 4: 0 };
  let counted = false;
  const assetList = (state.regSpan === 'long' ? REG_LONG : REG_ASSETS).filter(x => has(x));
  setSource(c, state.regSpan === 'long' ? 'Regimes: dashboard calculation from FRED; returns: Yahoo Finance (^GSPC, DX-Y.NYB, ^SPGSCI) and FRED (GS10, TB3MS, WTISPLC), monthly' : 'Regimes: dashboard calculation from FRED; returns: Yahoo Finance prices (ETFs adjusted for dividends)');
  for (const id of assetList) {
    const s = S[id], me = monthEnds(s), keys = [...me.keys()].sort((a, b) => a - b);
    const acc = { 1: [], 2: [], 3: [], 4: [] };
    for (let i = 1; i < keys.length; i++) {
      const mk = keys[i]; if (mk < lo || mk > hi) continue;
      const rq = qMap.get(addMonths(mk, -lag)); if (!rq) continue;
      acc[rq].push(me.get(keys[i]) / me.get(keys[i - 1]) - 1);
    }
    if (!counted && id === assetList[0]) { for (const n of [1, 2, 3, 4]) counts[n] = acc[n].length; counted = true; }
    const row = { id, s };
    for (const n of [1, 2, 3, 4]) {
      const xs = acc[n];
      row[n] = xs.length >= 3 ? { ann: xs.reduce((a, b) => a + b, 0) / xs.length * 1200, hit: xs.filter(x => x > 0).length / xs.length * 100, n: xs.length } : null;
    }
    rows.push(row);
  }
  const tbl = el('table', { class: 'perf' });
  const hr = el('tr', {}, el('th', { text: 'Asset' }));
  for (const n of [1, 2, 3, 4]) hr.append(el('th', { class: n === (cur && cur.v) ? 'now' : '', title: QUADS[n].tag,
    text: `${QUADS[n].name}${n === (cur && cur.v) ? ' · now' : ''} (${counts[n]}m)` }));
  tbl.append(el('thead', {}, hr));
  const mx = Math.max(1, ...rows.flatMap(r => [1, 2, 3, 4].map(n => r[n] ? Math.abs(r[n].ann) : 0)).sort((a, b) => a - b).slice(-Math.ceil(rows.length * 0.4)));
  const pos = tok('--pos'), neg = tok('--neg'), tb = el('tbody');
  for (const r of rows) {
    const tr = el('tr', { class: 'row' }, el('td', { text: r.s.label }));
    for (const n of [1, 2, 3, 4]) {
      const v = r[n];
      const td = el('td', { class: 'heat', title: v ? `${QUADS[n].name}: avg ${fmtNum(v.ann, 1)}% annualised, up in ${fmtNum(v.hit, 0)}% of ${v.n} months` : 'Fewer than 3 months' ,
        style: v ? `background:${hexA(v.ann >= 0 ? pos : neg, Math.min(1, Math.abs(v.ann) / mx) * 0.42)}` : '',
        text: v ? `${sign(v.ann)}${fmtNum(Math.abs(v.ann), 1)}%` : '–' });
      if (v) td.append(el('span', { class: 'muted', text: `  ${fmtNum(v.hit, 0)}%↑` }));
      tr.append(td);
    }
    tb.append(tr);
  }
  tbl.append(tb); wrap.append(tbl);
  c.csv = [['Asset', ...[1, 2, 3, 4].flatMap(n => [`${QUADS[n].name} ann. %`, `${QUADS[n].name} hit %`, `${QUADS[n].name} months`])],
    ...rows.map(r => [r.s.label, ...[1, 2, 3, 4].flatMap(n => r[n] ? [r[n].ann.toFixed(2), r[n].hit.toFixed(0), r[n].n] : ['', '', ''])])];
  setNote(c, (lag ? 'Investable: each month’s return is matched to the regime from 2 months earlier, the latest one published by then. ' :
    'Same month: each month’s return is matched to that month’s regime, which is only known with hindsight. ') +
    'Average monthly return ×12, then the share of months it was up. ' + (state.regSpan === 'long' ? 'Long history: assets with data back to the 1960s–80s (S&P 500 is price only; the 10Y Treasury is an approximate total return built from yields; commodities start 1984). Ignores the date bar.' : state.regSpan === 'etf' ? 'ETFs and indices since 2005, ignoring the date bar.' : `Months in ${rangeLabel()} only.`));
}
// ---- Regime odds (22 Dec 2026; Regime & Leading → Regime now): what followed each regime in the past, and how long each lasted.
// Counts of months, matched by date; nothing is typed. Each horizon carries its own record: from RO_FROM months of history on, the odds
// known at the time against simply using the long-run averages (mean squared error over the four regimes). "Yes" = the error was at least
// RO_GOOD lower and lower in both halves of the record; "Slightly" = lower in both halves, by less; otherwise "No". The rule is printed in
// the note: change both together. A clear signal = strength of 0.5 or more (strengthLabel: moderate or strong).
const RO_H = [1, 2, 3, 6, 12], RO_FROM = 240, RO_GOOD = 0.1, RO_MIN = 12;
state.roView = 'next'; state.roFrom = null;
let roCache = null;
function regimeOdds(to) {
  if (roCache && roCache.to === to && roCache.src === S.REG_QUAD) return roCache;
  const q = S.REG_QUAD, st = new Map(has('REG_STRENGTH') ? S.REG_STRENGTH.t.map((t, i) => [t, S.REG_STRENGTH.v[i]]) : []), at = new Map(), M = [];
  for (let i = 0; i < q.t.length && q.t[i] <= to; i++) { const w = st.get(q.t[i]); at.set(q.t[i], q.v[i]); M.push({ t: q.t[i], v: q.v[i], w: w == null ? null : w >= 0.5 ? 1 : 0 }); }
  for (const m of M) m.f = RO_H.map(h => at.get(addMonths(m.t, h)) || null);
  const runs = []; for (const m of M) { const l = runs[runs.length - 1]; if (l && l.v === m.v) l.n++; else runs.push({ v: m.v, n: 1, t: m.t }); }
  const share = (L, k) => { const n = L.reduce((a, b) => a + b, 0); return n ? L.map(x => x / n) : null; };
  const count = (xs, k) => { const L = [0, 0, 0, 0]; for (const m of xs) if (m.f[k]) L[m.f[k] - 1]++; return L; };
  const rec = RO_H.map((h, k) => {   // walk forward: at month i only the months whose outcome was already in
    const all = [0, 0, 0, 0], by = {}, e = []; let j = 0;
    for (let i = 0; i < M.length; i++) {
      while (j < i && addMonths(M[j].t, h) <= M[i].t) { const m = M[j++]; if (!m.f[k]) continue; all[m.f[k] - 1]++; for (const key of [m.v, `${m.v}|${m.w}`]) (by[key] = by[key] || [0, 0, 0, 0])[m.f[k] - 1]++; }
      if (i < RO_FROM || !M[i].f[k]) continue;
      const tot = L => L ? L.reduce((a, b) => a + b, 0) : 0, err = L => share(L).reduce((a, p, r) => a + (p - (r + 1 === M[i].f[k] ? 1 : 0)) ** 2, 0);
      const A = by[M[i].v], B = by[`${M[i].v}|${M[i].w}`]; if (tot(A) < RO_MIN) continue;
      e.push([err(all), err(A), err(tot(B) < RO_MIN ? A : B)]);
    }
    const gain = (a, b, c) => { const x = e.slice(a, b), sum = z => x.reduce((p, r) => p + r[z], 0); return x.length ? 1 - sum(c) / sum(0) : null; }, n = e.length, half = n >> 1;
    const g = gain(0, n, 1), both = n >= 60 && gain(0, half, 1) > 0 && gain(half, n, 1) > 0;
    return { h, n, gain: g, split: gain(0, n, 2), word: n < 60 ? 'too short' : both ? (g >= RO_GOOD ? 'Yes' : 'Slightly') : 'No' };
  });
  return roCache = { to, src: S.REG_QUAD, M, runs, rec, share, count };
}
function renderRegOdds(c) {
  if (!has('REG_QUAD')) return setEmpty(c, NO_FRED);
  const R = regimeOdds(state.to), { M, runs, rec, share, count } = R, b = htmlBody(c), cur = M[M.length - 1], run = runs[runs.length - 1], N = [1, 2, 3, 4], pc = x => x == null ? '–' : fmtNum(x * 100, 0) + '%';
  if (!state.roFrom) state.roFrom = String(cur.v);
  const from = +state.roFrom, nm = n => QUADS[n].name, len = state.roView === 'len', past = runs.slice(1, -1), med = L => { const x = [...L].sort((a, z) => a - z), m = x.length >> 1; return !x.length ? null : x.length % 2 ? x[m] : (x[m - 1] + x[m]) / 2; };
  if (c.seg2El) { c.seg2El.hidden = len; c.seg2El.value = state.roFrom; for (const o of c.seg2El.options) o.textContent = `From ${nm(+o.value)}${+o.value === cur.v ? ' (now)' : ''}`; }
  const shade = (n, p) => p == null ? '' : `background:${hexA(qColor(n), Math.min(1, p) * 0.4)}`, dot = n => el('span', { class: 'qdot', style: `background:${qColor(n)}` });
  const table = (heads, body) => b.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table' }, el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { class: i && !h[2] ? '' : 'l', title: h[1] || '', text: h[0] })))), el('tbody', {}, ...body))));
  if (!len) {
    const xs = M.filter(m => m.v === from), nr = runs.filter(r => r.v === from).length;
    c.csv = [['From', 'Months later', ...N.map(nm), 'Still the same, clear signal', 'Still the same, weak signal', 'Months counted', ...N.map(n => `${nm(n)}, average`), 'Better than the averages?', 'Error against the averages', 'Months tested']];
    const same = (k, w) => { const L = count(xs.filter(m => m.w === w), k), n = L.reduce((a, z) => a + z, 0); return { p: n >= RO_MIN ? L[from - 1] / n : null, n }; };
    const body = RO_H.map((h, k) => {
      const L = count(xs, k), p = share(L) || [null, null, null, null], a = share(count(M, k)), n = L.reduce((x, z) => x + z, 0), r = rec[k], no = r.word === 'No', s1 = same(k, 1), s0 = same(k, 0);
      c.csv.push([nm(from), h, ...p.map(x => x == null ? '' : (x * 100).toFixed(1)), s1.p == null ? '' : (s1.p * 100).toFixed(1), s0.p == null ? '' : (s0.p * 100).toFixed(1), n, ...a.map(x => (x * 100).toFixed(1)), r.word, r.gain == null ? '' : (-r.gain * 100).toFixed(1) + '%', r.n]);
      const cell = s => el('td', { class: 'num', text: pc(s.p), title: s.p == null ? `Only ${s.n} months` : `${s.n} months` });
      return el('tr', { class: 'row' + (no ? ' ro-no' : '') }, el('td', { class: 'l', text: `${h} month${h > 1 ? 's' : ''} later` }),
        ...N.map((x, i) => el('td', { class: 'num heat', style: no ? '' : shade(x, p[i]), title: `${nm(x)}: ${L[i]} of ${n} months. In any month: ${pc(a[i])}` }, el(x === from ? 'b' : 'span', { text: pc(p[i]) }), el('span', { class: 'muted small', text: ` avg ${pc(a[i])}` }))),
        cell(s1), cell(s0),
        el('td', { class: 'l', text: r.word === 'too short' ? 'Too short to say' : r.word, title: r.gain == null ? '' : `Tested on ${r.n} months with only what was known then: the error was ${fmtNum(Math.abs(r.gain) * 100, 0)}% ${r.gain >= 0 ? 'lower' : 'higher'} than with the averages` + (r.split == null ? '' : ` (${fmtNum(Math.abs(r.split) * 100, 0)}% ${r.split >= 0 ? 'lower' : 'higher'} when split by signal strength)`) }));
    });
    table([['Data month'], ...N.map(n => [nm(n), QUADS[n].tag]), ['Same, clear signal', `Still ${nm(from)}, counting only months with a signal strength of 0.5 or more`], ['Same, weak signal', `Still ${nm(from)}, counting only months with a signal strength below 0.5`], ['Better than the averages?', 'Did these odds beat simply using each regime’s long-run share?', true]], body);
    const p3 = share(count(xs, 2)), s1 = same(2, 1), s0 = same(2, 0), good = rec.filter(r => r.word === 'Yes' || r.word === 'Slightly'), reach = good.length ? good[good.length - 1].h : 0, r3 = rec[2];
    const tail = !reach ? 'these odds did no better than the averages at any horizon' : reach < 12 ? `beyond ${reach} month${reach > 1 ? 's' : ''} these odds did no better than the averages (grey rows)` : '', now = w => from === cur.v && cur.w === w ? ', as now' : '';
    const lead = p3 ? `Three months after a past ${nm(from)} month it was still ${nm(from)} ${pc(p3[from - 1])} of the time${s1.p != null && s0.p != null ? ` (${pc(s1.p)} after a clear signal${now(1)}, ${pc(s0.p)} after a weak one${now(0)})` : ''}` : '';
    setNote(c, [lead, tail].filter(Boolean).join('; ') + '. '
      + `Shares of past months since ${monthLab(M[0].t)}: ${xs.length} ${nm(from)} months, but only ${nr} separate spells, so read them as rough. “avg” = that regime’s share of all months. `
      + `Part of the persistence is built in: momentum is measured over 6 months and a new regime needs two months to be confirmed. “Better than the averages?”: after ${RO_FROM / 12} years of history, each month’s odds using only what was known then, against the averages; “Yes” = at least ${RO_GOOD * 100}% less error, and less in both halves of the record; “Slightly” = less in both halves, but by a smaller margin. `
      + (r3.gain != null && r3.split != null ? `At 3 months the error was ${fmtNum(Math.abs(r3.gain) * 100, 0)}% ${r3.gain >= 0 ? 'lower' : 'higher'}, and ${fmtNum(Math.abs(r3.split) * 100, 0)}% ${r3.split >= 0 ? 'lower' : 'higher'} when split by signal strength. ` : '')
      + 'Months count from the data month, which is published 2 to 6 weeks later. The history uses today’s revised data. A record of the past, not a forecast.');
  } else {
    c.csv = [['Regime', 'Past spells', 'Typical length (median), months', 'Shortest', 'Longest', ...N.map(n => `Next: ${nm(n)}`)]];
    const body = N.map(n => {
      const L = past.filter(r => r.v === n).map(r => r.n), nx = N.map(k => past.reduce((a, r, i) => a + (r.v === n && (past[i + 1] || run).v === k ? 1 : 0), 0));
      c.csv.push([nm(n), L.length, med(L), Math.min(...L), Math.max(...L), ...nx]);
      return el('tr', { class: 'row' }, el('td', { class: 'l' }, dot(n), nm(n) + (n === cur.v ? ` · now, month ${run.n}` : '')), el('td', { class: 'num', text: String(L.length) }), el('td', { class: 'num', text: fmtNum(med(L), med(L) % 1 ? 1 : 0) }),
        el('td', { class: 'num', text: `${Math.min(...L)} to ${Math.max(...L)}` }), ...N.map((k, i) => el('td', { class: 'num heat', style: k === n ? '' : shade(k, nx[i] / L.length), title: k === n ? '' : `${nx[i]} of ${L.length} ${nm(n)} spells were followed by ${nm(k)}`, text: k === n ? '–' : String(nx[i]) })));
    });
    table([['Regime'], ['Past spells'], ['Typical length, months', 'The middle one (median)'], ['Shortest to longest', 'Months'], ...N.map(n => [`Then ${nm(n)}`, 'How many of the spells were followed by this regime'])], body);
    const got = past.filter(r => r.v === cur.v && r.n >= run.n).map(r => r.n - run.n), more = got.filter(x => x > 0).length, mr = med(got);
    setNote(c, `This ${nm(cur.v)} is in month ${run.n} (${monthLab(cur.t)} data)` + (got.length >= 5 ? `; of the ${got.length} earlier ones that got this far, ${more} went on; the middle one lasted ${mr ? `${fmtNum(mr, mr % 1 ? 1 : 0)} more month${mr === 1 ? '' : 's'}` : 'no longer'} and the longest ${Math.max(...got)} more. ` : `; only ${got.length} earlier one${got.length === 1 ? '' : 's'} got this far. `)
      + `A spell is a run of months in the same confirmed regime since ${monthLab(M[0].t)}; the first and the current one are left out because their full length is not known. A new regime needs two months to be confirmed, so the shortest spell is two months. Few spells: read them as rough. A record of the past, not a forecast.`);
  }
}
// ---- regime robustness, methodology and leading indicators
const REG_METHODS = [['REG_QUAD', 'Live model: 6m momentum, all-history z, confirmed 2 months'], ['REG_Q_A', 'Same, before confirmation'],
  ['REG_Q_B', '6m momentum, 10-year rolling z'], ['REG_Q_C', '3m momentum, all-history z'], ['REG_Q_D', '6m momentum, sign vote (no scaling)'],
  ['REG_Q_OLD', 'Previous model: 3m momentum, 10-year rolling z']];
const REG_LONG = ['LH_SPX', 'LH_UST10', 'LH_CASH', 'LH_GSCI', 'LH_OIL', 'LH_USD'];
function strengthLabel(x) { return x == null ? 'n/a' : x >= 1 ? 'strong' : x >= 0.5 ? 'moderate' : 'weak'; }
function methodStats(id, from) {
  const s = S[id], base = S.REG_QUAD; if (!s || !base) return null;
  const bm = new Map(base.t.map((t, i) => [t, base.v[i]]));
  let n = 0, same = 0, changes = 0, prev = null;
  for (let i = 0; i < s.t.length; i++) {
    if (s.t[i] < from) continue;
    n++; if (bm.get(s.t[i]) === s.v[i]) same++;
    if (prev != null && s.v[i] !== prev) changes++; prev = s.v[i];
  }
  const cur = asOf(s, state.to);
  return { n, agree: n ? same / n * 100 : null, changes, spell: changes ? n / (changes + 1) : n, cur: cur && cur.v };
}
function renderMethodPanel() {
  const d = $('#regMethod'); d.replaceChildren();
  d.append(el('summary', { text: 'How this regime model works, what the research says, and its limits' }));
  const b = el('div', { class: 'body' });
  const P = t => el('p', { text: t }), H = t => el('h4', { text: t });
  b.append(H('What it measures'),
    P('Two questions: is US growth speeding up or slowing down, and is inflation rising or falling? Each answer is up or down, giving four regimes: Goldilocks (growth up, inflation down), Overheat (both up), Stagflation (growth down, inflation up) and Slowdown (both down). The grid is a framework, not something discovered in the data: growth drives company earnings and inflation drives interest rates, the two main forces on asset prices.'),
    H('How it is built'),
    P('Growth inputs: Chicago Fed activity index, industrial production, payrolls, real retail sales and jobless claims (inverted). Inflation inputs: headline CPI, core CPI (year-on-year and 3-month annualised) and core PCE. Each input is compared with all of its own history up to that month (expanding window, so the 1970s are never forgotten), averaged into a growth and an inflation composite, and the direction is the change in the 3-month average over 6 months. A new regime is only declared after two consecutive months agree. Inputs start in 1959, so regimes run from the early 1970s.'),
    H('Research behind it'),
    P('Merrill Lynch “Investment Clock” (Greetham & Hartnett, 2004; US data from 1973): bonds lead when growth and inflation fall, equities in recoveries, commodities when the economy overheats, cash in stagflation. Bridgewater “All Weather”: the same four environments, measured against expectations, used to balance risk. Ilmanen, Maloney & Ross (2014, Journal of Portfolio Management; 1972–2013): equities prefer high growth and low inflation, government bonds low growth and low inflation, commodities high inflation. Neville, Harvey, Van Hemert et al. (2021, Man Group/Duke; 1926–2020): equities and bonds both struggle when inflation is high; commodities and trend-following did best. Kritzman, Page & Turkington (2012, Financial Analysts Journal) show a statistical alternative: regimes found by a regime-switching model rather than a fixed grid.'),
    H('Robustness: does the construction change the answer?'));
  const tbl = el('table', { class: 'perf' });
  tbl.append(el('thead', {}, el('tr', {}, el('th', { text: 'Construction' }), el('th', { text: 'Same regime as live, since 1972' }),
    el('th', { text: 'Since 2005' }), el('th', { text: 'Avg regime length' }), el('th', { text: 'Reading now' }))));
  const tb = el('tbody');
  for (const [id, lab] of REG_METHODS) {
    const a = methodStats(id, Date.UTC(1972, 0, 1)), r = methodStats(id, Date.UTC(2005, 0, 1)); if (!a) continue;
    tb.append(el('tr', { class: 'row' }, el('td', { text: lab }), el('td', { text: id === 'REG_QUAD' ? '—' : fmtNum(a.agree, 0) + '%' }),
      el('td', { text: id === 'REG_QUAD' ? '—' : fmtNum(r.agree, 0) + '%' }), el('td', { text: fmtNum(a.spell, 1) + ' months' }),
      el('td', { text: a.cur ? QUADS[a.cur].name : '–' })));
  }
  tbl.append(tb); b.append(tbl);
  b.append(H('Limits to keep in mind'),
    P('1) Publication lag: most inputs arrive 2–6 weeks after month end, so use the “Investable” view of the returns table, which matches each month’s return to the regime known at the time. 2) Revisions: the model uses today’s revised data, not what was known then, so history looks cleaner than it was live. 3) Small samples: each regime has only a few dozen episodes since 1972, and individual cells in the returns table can flip sign with small changes in construction; treat them as tendencies. 4) Only the US: other economies can be in different regimes. 5) A label hides intensity: check “Signal strength” and how many constructions agree before leaning on it.'));
  d.append(b);
}
function regimeSignalTiles(box) {
  const tile = (label, valueNode, delta, foot) => box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: label }),
    el('div', { class: 'k-value' }, valueNode), el('div', { class: 'k-delta', text: delta }), el('div', { class: 'k-asof', text: foot })));
  if (has('REG_Q_A')) {
    const raw = asOf(S.REG_Q_A, state.to), conf = asOf(S.REG_QUAD, state.to), ag = has('REG_AGREE') ? asOf(S.REG_AGREE, state.to) : null;
    const pending = raw && conf && raw.v !== conf.v;
    tile('Latest signal', el('span', {}, el('span', { class: 'qdot', style: `background:${qColor(raw.v)}` }), QUADS[raw.v].name),
      pending ? 'pending: needs a second month to confirm' : 'confirmed', ag ? `${ag.v} of 4 constructions agree` : '');
  }
  if (has('REG_STRENGTH')) { const s = asOf(S.REG_STRENGTH, state.to);
    tile('Signal strength', el('span', { text: strengthLabel(s.v) }), `${fmtNum(s.v, 2)}× typical · the weaker of the two signals`, monthLab(s.t)); }
  if (has('REG_G')) { const g = asOf(S.REG_G, state.to);
    tile('Growth level', el('span', { text: g.v >= 0 ? 'above trend' : 'below trend' }), `${zf(g.v)} vs history`, monthLab(g.t)); }
}
function renderLEI(c) {
  if (!has('LEI_6M', 'LEI_DIFF')) return setEmpty(c, 'Waiting for the leading-index inputs (next daily run).');
  const a = pts(S.LEI_6M, state.from, state.to), d = pts(S.LEI_DIFF, state.from, state.to);
  drawPair(c, { name: 'Leading index, 6m change annualised', data: a }, { name: 'Diffusion: % of components rising', data: d },
    { fmtA: v => sign(v) + fmtNum(Math.abs(v), 1) + '%', fmtB: v => fmtNum(v, 0) + '%', axisA: v => fmtNum(v, 0) + '%', axisB: v => fmtNum(v, 0) + '%', zeroA: true });
  const la = asOf(S.LEI_6M, state.to), ld = asOf(S.LEI_DIFF, state.to);
  const warn = la && ld && la.v <= -4.3 && ld.v <= 50;
  setNote(c, `Built like the Conference Board's Leading Economic Index, using free stand-ins for its components. Recession warning (the Conference Board's "3Ds" rule): 6-month change below −4.3% annualised and half or fewer components rising. Now: ${la ? sign(la.v) + fmtNum(Math.abs(la.v), 1) + '%' : 'n/a'}, ${ld ? fmtNum(ld.v, 0) + '% rising' : ''} → ${warn ? '⚠ warning ON' : 'no warning'}.`);
  setSource(c, S.LEI_6M.source || 'Dashboard calculation from FRED');
}
function renderLEIDrivers(c) {
  const ids = Object.keys(S).filter(k => k.startsWith('LEIC_'));
  if (!ids.length) return setEmpty(c, 'Waiting for the leading-index inputs (next daily run).');
  const rows = ids.map(id => { const a = asOf(S[id], state.to); return a && { id, v: a.v, t: a.t }; }).filter(Boolean).sort((x, y) => x.v - y.v);
  c.subEl.textContent = `Contribution of each component to the index over the 6 months to ${rows.length ? monthLab(rows[0].t) : ''} (weighted, points). Positive = pointing to stronger growth.`;
  const o = baseOpt(); o.legend.show = false;
  o.grid = { left: 8, right: 50, top: 8, bottom: 8, containLabel: true };
  o.tooltip = { ...o.tooltip, trigger: 'item', formatter: p => `<b>${sign(p.value)}${fmtNum(Math.abs(p.value), 2)}</b> <span style="color:${tok('--ink-2')}">${esc(S[rows[p.dataIndex].id].label)}</span>` };
  o.xAxis = { type: 'value', axisLabel: { color: tok('--muted'), fontSize: 11 }, splitLine: { lineStyle: { color: tok('--grid') } } };
  o.yAxis = { type: 'category', data: rows.map(r => S[r.id].label), axisLabel: { color: tok('--ink-2'), fontSize: 11 }, axisLine: { show: false }, axisTick: { show: false } };
  o.series = [{ type: 'bar', barWidth: '60%', data: rows.map(r => ({ value: +r.v.toFixed(3), itemStyle: { color: r.v >= 0 ? tok('--pos') : tok('--neg'), borderRadius: r.v >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4] } })),
    label: { show: true, position: 'right', color: tok('--ink-2'), fontSize: 11, formatter: p => sign(p.value) + fmtNum(Math.abs(p.value), 2) } }];
  inst(c).setOption(o, true);
  c.csv = [['Component', '6m contribution'], ...rows.map(r => [S[r.id].label, r.v.toFixed(3)])];
  setSource(c, S[ids[0]].source || '');
}
function laggedCorr(lead, follow, maxLag = 12) {   // monthly: corr(lead_t, follow_{t+k}) for k = 0..maxLag
  const fm = new Map(follow.t.map((t, i) => [t, follow.v[i]]));
  const res = [];
  for (let k = 0; k <= maxLag; k++) {
    const a = [], b = [];
    for (let i = 0; i < lead.t.length; i++) { const t2 = addMonths(lead.t[i], k); if (fm.has(t2)) { a.push(lead.v[i]); b.push(fm.get(t2)); } }
    res.push([k, pearson(a, b)]);
  }
  return res;
}
// ------------------------------------------------------------------ AI: Korea memory cycle, Ramp vs OpenRouter, compute prices
let RAMP_META = null, GPU_META = null;
const RAMP_SRC = 'Ramp AI Index (ramp.com/data/ai-index), US firms on Ramp’s card and bill pay';
const GPU_SRC = 'GetDeploying GPU price dataset (CC BY 4.0), median across cloud providers';
const VAST_SRC = 'Vast.ai public GPU pricing feed (shown with attribution, not stored)';
function lastRead(meta) { return meta && meta.fetched_utc ? `Source last read ${nice(dayMs(meta.fetched_utc.slice(0, 10)))}.` : ''; }
// Korea
function renderChipKorea(c) {
  const id = has('KR_CHIP_EXP') ? 'KR_CHIP_EXP' : null; if (!id || !has('KOSPI')) return setEmpty(c, 'Korea chip exports arrive with the next data refresh.');
  const k = +state.krLead || 0;
  const r = leadPair(c, [id, 'yoy', 'Korea chip exports, % YoY'], ['KOSPI', 'yoy', 'KOSPI, % YoY'], k,
    { fmtA: pctF1, fmtB: pctF1, axisA: v => fmtNum(v, 0) + '%', axisB: v => fmtNum(v, 0) + '%', zeroA: true, zeroB: true });
  const a = asOf(S[id], state.latest), y = asOf(yoyOf(id), state.latest);
  const mm = has('KR_MEM_EXP') && a ? asOf(S.KR_MEM_EXP, a.t) : null;
  setNote(c, `Latest: ${a ? '$' + fmtNum(a.v, 1) + 'bn in ' + monthLab(a.t) : '–'}${y ? ` (${pctF1(y.v)} YoY)` : ''}${mm ? `, of which memory chips (DRAM, HBM, NAND) $${fmtNum(mm.v, 1)}bn` : ''}. ⚠ UN Comtrade runs several months behind Korea’s own release; the timely Bank of Korea feed needs a Korean-resident key. Correlation: ${r.c0 == null ? '–' : corrF(r.c0)} same month; best ${corrF(r.best[1])} with chip exports leading ${r.best[0]} month${r.best[0] === 1 ? '' : 's'}.`);
  setSource(c, 'UN Comtrade (Korea exports, HS 8542 integrated circuits); Yahoo Finance (^KS11)');
}
function renderChipMem(c) {
  const long = has('HYNIX', 'SAMSUNG_EL'), sy = long ? ['HYNIX', 'SAMSUNG_EL'] : ['000660.KS', '005930.KS'].map(x => TICK && TICK_SYM[x]).filter(Boolean);
  if (!long && !TICK) return setEmpty(c, 'Loading ticker prices…');
  const L = [...sy.map(id => ({ name: (S[id].short || S[id].label).replace(/ (Co\.|Corporation|Electronics Co\.|Inc\.)[^]*$/, '').replace(', Ltd.', ''), data: rebase(S[id], state.from, state.to) })),
    ...['KOSPI', 'SOX'].filter(id => has(id)).map(id => ({ name: id === 'SOX' ? 'SOX (USD)' : 'KOSPI', data: rebase(S[id], state.from, state.to) }))];
  if (!L.length) return setEmpty(c, 'Waiting for data.');
  drawLines(c, L, { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0), hlines: [{ y: 100 }] });
  c.subEl.textContent = `= 100 on ${nice(Math.max(state.from, S[sy[0]] ? S[sy[0]].t[0] : state.from))}; Korean names in KRW.`;
  setNote(c, 'SK hynix and Samsung make most of the world’s memory, including the HBM stacked on AI accelerators; KOSPI is heavily weighted to both.');
  setSource(c, 'Yahoo Finance (000660.KS, 005930.KS, ^KS11, ^SOX)');
}

// ------------------------------------------------------------------ AI → Memory (Design plan 8)
// The Bank of Japan's price indices for MOS memory chips: DRAM and flash together, in the currency of the contracts (mostly
// US dollars), 2020 = 100; contract prices, monthly, not the daily spot price. Never call them a DRAM price or a TrendForce /
// DRAMeXchange figure (licensed). Every figure in the notes is worked out live; leads come from the dashboard's own test.
const MEM_SRC = 'Bank of Japan, Corporate Goods Price Index (MOS memory integrated circuits, contract-currency basis)';
const MEM_WHAT = 'The Bank of Japan’s price index for memory chips, DRAM and flash together, in the currency of the contracts (mostly US dollars; 2020 = 100): contract prices, monthly, not the daily spot price. “Bought by Japan” is the import index, “sold by Japan” the export index.';
const MEM_MAKERS = [['HYNIX', 'SK hynix'], ['SAMSUNG_EL', 'Samsung'], ['MICRON', 'Micron']];
state.memView = 'idx'; state.memMaker = 'HYNIX'; state.memLead = '1';
function renderMemPx(c) {
  if (!has('JP_MEM_IMP')) return setEmpty(c, 'Memory chip prices arrive with the next data refresh.');
  const yo = state.memView === 'yoy', L = [['JP_MEM_IMP', 'Bought by Japan (import prices)'], ['JP_MEM_EXP', 'Sold by Japan (export prices)']].filter(([id]) => has(id));
  drawLines(c, L.map(([id, name]) => ({ name: yo ? name.replace(' prices)', ', % YoY)') : name, data: pts(yo ? yoyOf(id) : S[id], state.from, state.to) })),
    yo ? { fmt: pctF1, axisFmt: v => fmtNum(v, 0) + '%', zero: true } : { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0), hlines: [{ y: 100, label: '2020 = 100' }] });
  const a = asOf(S.JP_MEM_IMP, state.latest), y = asOf(yoyOf('JP_MEM_IMP'), state.latest);
  const lvl = a.v >= 100 ? `${fmtNum(a.v / 100, 1)} times their 2020 average` : `${fmtNum(100 - a.v, 0)}% less than their 2020 average`;
  setNote(c, `Memory chips cost ${lvl} in ${monthLab(a.t)}${y ? `, ${pctF1(y.v)} on a year` : ''}. ` + MEM_WHAT);
  setSource(c, MEM_SRC);
}
function renderMemLead(c) {
  const m = MEM_MAKERS.find(x => x[0] === state.memMaker) || MEM_MAKERS[0];
  if (!has(m[0], 'JP_MEM_IMP')) return setEmpty(c, 'Memory makers’ share prices arrive with the next data refresh.');
  const a = [m[0], 'yoy', `${m[1]} share price, % YoY`], b = ['JP_MEM_IMP', 'yoy', 'Memory chip prices, % YoY'], pc0 = v => fmtNum(v, 0) + '%';
  // decision 5: the link is dominated by the latest surge; say what it is without the last twelve months, at the lead shown
  const st0 = ldBestLead(a[0], a[1], b[0], b[1]), k = state.memLead === '1' && st0 && st0.k ? st0.k : 0;   // the shift drawn (measured lead or best fit)
  const A = llSeries(a[0], a[1]), B = llSeries(b[0], b[1]), last = Math.max(...B.keys()), cut = addMonths(last, -12);
  const r = llCorrAt(A, B, k, -Infinity, addMonths(cut, -k)), r0 = k ? llCorrAt(A, B, 0, -Infinity, cut) : null;
  const p0 = asOf(S.JP_MEM_IMP, cut), p1 = asOf(S.JP_MEM_IMP, last), fold = p0 && p1 ? p1.v / p0.v : null;
  const when = fold >= 1.5 ? `, when prices rose ${fmtNum(fold, 1)}-fold` : fold && fold <= 0.67 ? `, when prices fell by ${fmtNum((1 - fold) * 100, 0)}%` : '';
  const tail = r == null ? '' : `Without the last twelve months${when}, the link is ${corrF(r)} ${k ? `at the same lead (${corrF(r0)} in the same month)` : 'in the same month'}.`;
  const st = ldLeadPair(c, a, b, state.memLead === '1', `${m[1]}’s shares against the price of memory chips, both as % on a year: investors trade the memory cycle ahead of the contracts.`, { axisA: pc0, axisB: pc0 }, tail);
  setSource(c, `Yahoo Finance (${{ HYNIX: '000660.KS', SAMSUNG_EL: '005930.KS', MICRON: 'MU' }[m[0]]}); ${MEM_SRC}; calculated`);
  ldLeadLabel(c, st);
}
// ------------------------------------------------------------------ AI → Chip cycle: silver miners vs chip stocks (Design plan 9)
// Silver-mining shares through the listed fund that tracks the silver-miners index (Global X Silver Miners ETF, SIL, prices with
// dividends), against the SOX. The lead shown is the one the dashboard's test measures on yearly changes (ldBestLead); the
// prices view draws silver miners that many months later. Never named after a broker, never shown as the index provider's values.
state.silView = 'px'; state.silLead = '1';
function renderChipSilver(c) {
  if (!has('SIL_MINERS', 'SOX')) return setEmpty(c, 'Silver miners arrive with the next data refresh.');
  const a = ['SIL_MINERS', 'yoy', 'Silver miners, % YoY'], b = ['SOX', 'yoy', 'Chip stocks (SOX), % YoY'], pc0 = v => fmtNum(v, 0) + '%';
  const st = ldBestLead(a[0], a[1], b[0], b[1]), k = state.silLead === '1' && st && st.k ? st.k : 0, y20 = Date.UTC(2020, 0, 1);
  const A = llSeries(a[0], a[1]), B = llSeries(b[0], b[1]), pre = st && st.k ? llCorrAt(A, B, st.k, -Infinity, y20) : null, post = st && st.k ? llCorrAt(A, B, st.k, y20) : null;
  const era = pre != null && post != null ? `The link is recent: at ${st.k} months the correlation was ${corrF(pre)} before 2020 and ${corrF(post)} since.` : '';
  const what = 'Silver miners are the Global X Silver Miners ETF (SIL), which tracks the Solactive Global Silver Miners index; prices include dividends. No settled reason links the two: both rise with liquidity and risk appetite, and silver goes into electronics and solar cells.';
  if (state.silView === 'yoy') {
    const s2 = ldLeadPair(c, a, b, state.silLead === '1', 'Silver miners against chip stocks, both as % on a year.', { axisA: pc0, axisB: pc0 }, [era, what].join(' '));
    setSource(c, 'Yahoo Finance (SIL, ^SOX); calculated'); ldLeadLabel(c, s2); return;
  }
  const s = S.SIL_MINERS, x = S.SOX, sh = k ? { ...s, t: s.t.map(t => addMonths(t, k)), _src: s } : s, xmax = k ? addMonths(state.to, k) : state.to;
  drawPair(c, { name: k ? `Silver miners, moved forward ${k} months` : 'Silver miners', data: pts(sh, state.from, xmax) }, { name: 'Chip stocks (SOX)', data: pts(x, state.from, state.to) },
    { fmtA: v => fmtNum(v, 2), fmtB: v => fmtNum(v, 0), axisA: v => fmtNum(v, 0), axisB: v => fmtNum(v, 0) });
  if (k) c.inst.setOption({ xAxis: c.pairMode === 'stack' ? [{ max: xmax }, { max: xmax }] : { max: xmax } });
  const l = asOf(s, state.latest), p = st && st.k ? asOf(s, addMonths(l.t, -st.k)) : null;
  const lead = p ? `Silver miners have ${l.v >= p.v ? 'risen' : 'fallen'} ${fmtNum(Math.abs(l.v / p.v - 1) * 100, 0)}% in the last ${st.k} months${st.ok ? ', the stretch that chip stocks have yet to follow' : ''}.` : '';
  const weak = k && !st.ok ? `Drawn at its best-fitting shift (${k} months), which does not pass the dashboard’s lead test: context only, not a counted lead.` : '';
  setNote(c, [lead, st && !st.missing && !st.short ? leadNote({ ...st, a: a[0] }, 'silver miners', 'chip stocks') : '', 'The test is on yearly changes; the chart shows prices.',
    k ? `Silver miners are drawn ${k} months later than they traded; the part past today hints at the months ahead.` : '', weak, era, what].filter(Boolean).join(' '));
  setSource(c, 'Yahoo Finance (SIL, ^SOX); calculated');
  ldLeadLabel(c, st);
}
function renderMemKr(c) {
  if (!has('JP_MEM_IMP', 'KR_EXP_YOY')) return setEmpty(c, 'Waiting for data.');
  const pc0 = v => fmtNum(v, 0) + '%';
  ldLeadPair(c, ['JP_MEM_IMP', 'yoy', 'Memory chip prices, % YoY'], ['KR_EXP_YOY', 'level', 'Korea exports, % YoY'], false,
    'Chips are Korea’s largest export and most of them are memory, so memory prices show up in the value of Korea’s exports.', { fmtB: pctF1, axisA: pc0, axisB: pc0 });
  setSource(c, `${MEM_SRC}; ${srcOf(['KR_EXP_YOY'])}`);
}
// Ramp vs OpenRouter
function renderAiRamp(c) {
  const ids = ['RAMP_ADOPT', 'RAMP_ADOPT_OPENAI', 'RAMP_ADOPT_ANTHROPIC', 'RAMP_ADOPT_XAI'].filter(id => has(id));
  if (!ids.length) return setEmpty(c, 'Ramp AI Index arrives with the next data refresh.');
  drawLines(c, ids.map(id => ({ name: S[id].label.replace(' (Ramp)', ''), data: pts(S[id], state.from, state.to) })), { fmt: v => fmtNum(v, 1) + '%', axisFmt: v => fmtNum(v, 0) + '%' });
  const a = asOf(S.RAMP_ADOPT, state.latest), b = a && asOf(S.RAMP_ADOPT, addMonths(a.t, -12));
  setNote(c, `${a ? `${fmtNum(a.v, 1)}% of US businesses on Ramp paid for AI in ${monthLab(a.t)}${b ? ` (${fmtNum(b.v, 1)}% a year earlier)` : ''}.` : ''} Ramp measures what companies pay for (card and bill-pay data), so it captures business adoption rather than developer usage. ${lastRead(RAMP_META)}`);
  setSource(c, RAMP_SRC);
}
function orgShare() {   // OpenRouter token share by model maker, latest week
  const w = AI && AI.openrouter && AI.openrouter.week; if (!w || !w.length) return null;
  const tot = w.reduce((a, r) => a + r.tokens, 0), m = {};
  for (const r of w) m[r.org] = (m[r.org] || 0) + r.tokens / tot * 100;
  return m;
}
function renderAiVendor(c) {
  const vendors = [['Anthropic', 'ANTHROPIC', 'anthropic'], ['OpenAI', 'OPENAI', 'openai'], ['Google', 'GOOGLE', 'google'], ['xAI', 'XAI', 'x-ai'], ['DeepSeek', 'DEEPSEEK', 'deepseek']];
  const ramp = v => { const id = 'RAMP_TOK_SPEND_' + v; return has(id) ? asOf(S[id], state.latest) : null; }, or = orgShare();
  if (!vendors.some(([, v]) => ramp(v)) && !or) return setEmpty(c, 'Waiting for data.');
  const o = baseOpt(); o.legend.show = true; o.grid.top = 34; o.grid.left = 8;
  o.yAxis = { type: 'category', data: vendors.map(x => x[0]).reverse(), axisLabel: { color: tok('--ink-2') }, axisTick: { show: false }, axisLine: { show: false } };
  o.xAxis = valAxis(v => fmtNum(v, 0) + '%'); o.tooltip = { ...o.tooltip, trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: v => v == null ? '–' : fmtNum(v, 1) + '%' };
  o.series = [{ name: 'Ramp: share of business token spend', type: 'bar', data: vendors.map(([, v]) => { const a = ramp(v); return a ? +a.v.toFixed(1) : null; }).reverse(), itemStyle: { color: col(0) }, barGap: '15%' },
    { name: 'OpenRouter: share of tokens, by model maker', type: 'bar', data: vendors.map(([, , k]) => or && or[k] != null ? +or[k].toFixed(1) : null).reverse(), itemStyle: { color: col(1) } }];
  inst(c).setOption(o, true);
  const a = ramp('ANTHROPIC');
  setNote(c, `Latest week. Ramp tracks what companies pay model makers directly (Token Spend Management users); OpenRouter tracks tokens routed by apps and developers through its API, where cheap open models weigh more (no red bar = not among OpenRouter’s top 20 models that week). Different samples: compare direction, not levels.${a ? ` Ramp reading for the week ending ${nice(a.t)}.` : ''} ${lastRead(RAMP_META)}`);
  setSource(c, RAMP_SRC + '; OpenRouter rankings');
  c.csv = [['Vendor', 'Ramp token spend share %', 'OpenRouter token share %'], ...vendors.map(([n, v, k]) => [n, ramp(v) ? ramp(v).v : '', or && or[k] != null ? or[k].toFixed(2) : ''])];
}
function renderAiTokPrice(c) {
  const L = [];
  for (const [id, n] of [['RAMP_TOK_PRICE_OPENAI_ANTHROPIC', 'Ramp: blended price, OpenAI & Anthropic'], ['RAMP_TOK_PRICE_OPENAI', 'Ramp: OpenAI'], ['RAMP_TOK_PRICE_ANTHROPIC', 'Ramp: Anthropic']])
    if (has(id)) L.push({ name: n, data: pts(S[id], state.from, state.to), extra: { showSymbol: true } });
  const h = AI && AI.openrouter && AI.openrouter.history;
  const hs = (k, n) => { if (h && h[k]) { const d = h.date.map((x, i) => [dayMs((h.week_ending && h.week_ending[i]) || x), h[k][i]]).filter(p => p[1] != null && p[0] >= state.from); if (d.length) L.push({ name: n, data: d, extra: { showSymbol: true, lineStyle: { type: 'dashed', width: 2 } } }); } };
  hs('blended_list_price_openai_anthropic', 'OpenRouter: OpenAI & Anthropic, input + output at list prices');
  hs('blended_list_price', 'OpenRouter: top 20 models, input + output at list prices');
  hs('usage_weighted_input_price', 'OpenRouter: average input price paid');
  if (!L.length) return setEmpty(c, 'Waiting for data.');
  drawLines(c, L, { fmt: v => '$' + fmtNum(v, 3), axisFmt: v => '$' + fmtNum(v, 2), endLabels: false });
  const pn = AI && AI.openrouter && AI.openrouter.prices_now, r = has('RAMP_TOK_PRICE_OPENAI_ANTHROPIC') ? asOf(S.RAMP_TOK_PRICE_OPENAI_ANTHROPIC, state.latest) : null;
  setNote(c, `${r && pn && pn.blended_list_price_openai_anthropic ? `For OpenAI and Anthropic, businesses on Ramp paid $${fmtNum(r.v, 2)} per million tokens (blended, week to ${dShort(r.t)}), against $${fmtNum(pn.blended_list_price_openai_anthropic, 2)} at list prices for the same makers’ top models on OpenRouter. ` : ''}US dollars per million tokens. Ramp’s price is what companies actually paid, input and output blended, after caching and volume discounts; OpenRouter’s dashed lines price each model’s input and output tokens at list prices, weighted by usage, so they run higher. Ramp does not split input from output. Both histories are young and build each week.`);
  setSource(c, RAMP_SRC + '; OpenRouter');
}
function renderAiRampSpend(c) {
  if (!has('RAMP_AI_SHARE', 'RAMP_PEPM')) return setEmpty(c, 'Waiting for data.');
  drawPair(c, { name: 'AI share of business spend, %', data: pts(S.RAMP_AI_SHARE, state.from, state.to) }, { name: 'AI spend per employee, median $ a month', data: pts(S.RAMP_PEPM, state.from, state.to) },
    { fmtA: v => fmtNum(v, 2) + '%', fmtB: v => '$' + fmtNum(v, 2), axisA: v => fmtNum(v, 1) + '%', axisB: v => '$' + fmtNum(v, 0) });
  setNote(c, 'How much companies spend, not just whether they pay: AI’s share of all card and bill-pay spend, and the median monthly AI spend per employee. ' + lastRead(RAMP_META));
  setSource(c, RAMP_SRC);
}
function renderAiRampSize(c) {
  const tiers = ['RAMP_ADOPT_MICRO', 'RAMP_ADOPT_SMB', 'RAMP_ADOPT_MIDMARKET', 'RAMP_ADOPT_ENTERPRISE'];   // Ramp's tiers since Nov 2026; the old three before
  lines(c, (tiers.some(id => has(id)) ? tiers : ['RAMP_ADOPT_SMALL', 'RAMP_ADOPT_MEDIUM', 'RAMP_ADOPT_LARGE']).filter(id => has(id)).map(id => ({ name: S[id].label.replace(' (Ramp)', '').replace(' paying for AI', ''), data: pts(S[id], state.from, state.to) })),
    v => fmtNum(v, 1) + '%', v => fmtNum(v, 0) + '%');
  setNote(c, 'Share paying for AI by company size: large firms adopt first; small-business uptake shows how broad the spread is.'); setSource(c, RAMP_SRC);
}
// compute prices
const GPU_LIST = ['H100', 'H200', 'B200', 'B300', 'A100'];
state.gpuBill = 'OD';
function renderGpuRent(c) {
  const ids = GPU_LIST.map(g => `GPU_${g}_${state.gpuBill}`).filter(id => has(id));
  if (!ids.length) return setEmpty(c, 'GPU rental prices arrive with the next data refresh.');
  drawLines(c, ids.map(id => ({ name: id.split('_')[1], data: pts(S[id], state.from, state.to) })), { fmt: v => '$' + fmtNum(v, 2) + '/hr', axisFmt: v => '$' + fmtNum(v, 0) });
  const h = has('GPU_H100_' + state.gpuBill) ? S['GPU_H100_' + state.gpuBill] : null, a = h && asOf(h, state.latest), y = a && (asOf(h, addMonths(a.t, -12)) || { t: h.t[0], v: h.v[0] });
  setNote(c, `US dollars per GPU-hour, weekly median across cloud providers (${{ OD: 'on-demand', R12: '12-month reserved', SPOT: 'spot' }[state.gpuBill]}). ${a ? `H100 $${fmtNum(a.v, 2)}${y && a.t - y.t > 300 * DAY ? `, ${pctF1((a.v / y.v - 1) * 100)} since ${monthLab(y.t)}` : ''}.` : ''} Rising rents = compute is scarce; falling = supply is catching up. ${lastRead(GPU_META)} Reference: the Silicon Data H100 index (SDH100RT), the benchmark behind CME’s compute futures, is at silicondata.com.`);
  setSource(c, GPU_SRC);
}
function renderGpuTable(c) {
  const b = htmlBody(c), rows = ['H100', 'H200', 'B200', 'B300', 'GB200', 'A100', 'L40S'].map(g => ({ g, s: S[`GPU_${g}_OD`], r12: S[`GPU_${g}_R12`] })).filter(r => r.s);
  if (!rows.length) { b.append(el('div', { class: 'empty', text: 'Waiting for data.' })); return; }
  const heads = ['GPU', '$/hr', '1M', '3M', '6M', '12M reserved', 'Providers'];
  const tbl = el('table', { class: 'perf asset-table' }); tbl.append(el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i === 0 ? '' : '' })))));
  const tb = el('tbody'), csv = [heads];
  for (const r of rows) { const a = asOf(r.s, state.latest); if (!a) continue;
    const ch = m => { const x = asOf(r.s, addMonths(a.t, -m)); return x && a.t - x.t > (m * 30 - 10) * DAY ? (a.v / x.v - 1) * 100 : null; }, rr = r.r12 && asOf(r.r12, state.latest);
    const vals = [ch(1), ch(3), ch(6)];
    tb.append(el('tr', { class: 'row' }, el('td', { text: r.g }), el('td', { class: 'num', text: '$' + fmtNum(a.v, 2) }), ...vals.map(v => moveCell({ kind: 'price' }, v, 15, a.v)),
      el('td', { class: 'num', text: rr ? '$' + fmtNum(rr.v, 2) : '–' }), el('td', { class: 'num muted', text: r.s.providers ? String(r.s.providers) : '–' })));
    csv.push([r.g, a.v, ...vals.map(v => v == null ? '' : v.toFixed(1)), rr ? rr.v : '', r.s.providers || '']); }
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl)); c.csv = csv;
  setNote(c, 'On-demand median per GPU-hour across cloud providers listing that GPU; 12-month reserved is the median one-year commitment price.'); setSource(c, GPU_SRC);
}
function renderGpuVast(c) {
  const L = [];
  for (const g of ['H100', 'H200']) { if (has('VAST_' + g)) L.push({ name: `${g}: Vast.ai marketplace`, data: pts(S['VAST_' + g], state.from, state.to) });
    if (has(`GPU_${g}_OD`)) L.push({ name: `${g}: cloud on-demand`, data: pts(S[`GPU_${g}_OD`], state.from, state.to), extra: { lineStyle: { type: 'dashed', width: 2 } } }); }
  if (!L.length) return setEmpty(c, 'Waiting for data.');
  drawLines(c, L, { fmt: v => '$' + fmtNum(v, 2), axisFmt: v => '$' + fmtNum(v, 1), endLabels: false });
  setNote(c, 'Vast.ai keeps about 90 days of history. Marketplace prices (spare GPUs rented by the hour) move first; a narrowing gap to cloud list prices signals tightening. ' + lastRead(GPU_META));
  setSource(c, VAST_SRC + '; ' + GPU_SRC);
}
function renderGpuNvda(c) {
  if (!has('GPU_H100_OD', 'NVDA')) return setEmpty(c, 'Waiting for data.');
  drawPair(c, { name: 'H100 rent, $ per GPU-hour', data: pts(S.GPU_H100_OD, state.from, state.to) }, { name: 'Nvidia share price', data: pts(S.NVDA, Math.max(state.from, S.GPU_H100_OD.t[0]), state.to) },
    { fmtA: v => '$' + fmtNum(v, 2), fmtB: v => '$' + fmtNum(v, 0), axisA: v => '$' + fmtNum(v, 1), axisB: v => '$' + fmtNum(v, 0) });
  setNote(c, 'Scarce compute (rising rents) supports pricing power for Nvidia and the neoclouds; falling rents would warn of oversupply.'); setSource(c, GPU_SRC + '; Yahoo Finance (NVDA)');
}
// ------------------------------------------------------------------ AI → Token market (Ramp token data with OpenRouter)
const TM_MAKERS = [['Anthropic', 'ANTHROPIC', 'anthropic'], ['OpenAI', 'OPENAI', 'openai'], ['Google', 'GOOGLE', 'google'], ['xAI', 'XAI', 'x-ai'], ['DeepSeek', 'DEEPSEEK', 'deepseek']];
state.tmView = 'now';
function rampPair(kind, v) {   // latest and the reading a month earlier for a Ramp token series
  const id = `RAMP_TOK_${kind}_${v}`; if (!has(id)) return null;
  const s = S[id], a = asOf(s, state.latest), b = a && asOf(s, a.t - 21 * DAY);
  return { a, b: b && b.t < a.t ? b : null };
}
function renderTmShare(c) {
  if (!TM_MAKERS.some(([, v]) => has('RAMP_TOK_SPEND_' + v) || has('RAMP_TOK_VOL_' + v))) return setEmpty(c, 'Ramp token data arrives with the next data refresh.');
  if (state.tmView === 'trend') {
    const L = [];
    for (const [n, v] of TM_MAKERS) for (const [k, lab, dash] of [['SPEND', 'spend', false], ['VOL', 'volume', true]]) {
      const id = `RAMP_TOK_${k}_${v}`; if (has(id)) L.push({ name: `${n}: share of token ${lab}`, data: pts(S[id], 0, state.latest), extra: { showSymbol: true, ...(dash ? { lineStyle: { type: 'dashed', width: 2 } } : {}) } });
    }
    drawLines(c, L, { fmt: v => fmtNum(v, 1) + '%', axisFmt: v => fmtNum(v, 0) + '%', endLabels: false });
    const n = has('RAMP_TOK_SPEND_ANTHROPIC') ? S.RAMP_TOK_SPEND_ANTHROPIC.t.length : 0;
    setNote(c, `Weekly shares since the dashboard started storing them (${n} reading${n === 1 ? '' : 's'} so far: Ramp shows only the latest week and the same week a month earlier). Solid = share of spend, dashed = share of volume. The trend fills in each week. ${lastRead(RAMP_META)}`);
  } else {
    const rows = TM_MAKERS.map(([n, v]) => ({ n, sp: rampPair('SPEND', v), vo: rampPair('VOL', v) })).filter(r => r.sp || r.vo);
    const val = (x, w) => x && x[w] ? +x[w].v.toFixed(1) : null;
    const o = baseOpt(); o.legend.show = true; o.grid.top = 34; o.grid.left = 8;
    o.yAxis = { type: 'category', data: rows.map(r => r.n).reverse(), axisLabel: { color: tok('--ink-2') }, axisTick: { show: false }, axisLine: { show: false } };
    o.xAxis = valAxis(v => fmtNum(v, 0) + '%'); o.tooltip = { ...o.tooltip, trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: v => v == null ? '–' : fmtNum(v, 1) + '%' };
    const wk = rows.find(r => r.sp && r.sp.a), prev = rows.find(r => r.sp && r.sp.b);
    o.series = [
      { name: `Share of token spend, week to ${wk ? dShort(wk.sp.a.t) : ''}`, type: 'bar', data: rows.map(r => val(r.sp, 'a')).reverse(), itemStyle: { color: col(0) }, barGap: '10%',
        label: { show: true, position: 'right', fontSize: 11, color: tok('--ink-2'), formatter: p => p.value == null ? '' : fmtNum(p.value, 1) + '%' } },
      { name: 'Share of token volume', type: 'bar', data: rows.map(r => val(r.vo, 'a')).reverse(), itemStyle: { color: col(1) },
        label: { show: true, position: 'right', fontSize: 11, color: tok('--muted'), formatter: p => p.value == null ? '' : fmtNum(p.value, 1) + '%' } },
      { name: `Spend share a month earlier${prev ? ` (week to ${dShort(prev.sp.b.t)})` : ''}`, type: 'bar', data: rows.map(r => val(r.sp, 'b')).reverse(), itemStyle: { color: hexA(col(0), 0.35) } }];
    inst(c).setOption(o, true);
    const an = rows.find(r => r.n === 'Anthropic'), oa = rows.find(r => r.n === 'OpenAI');
    setNote(c, `${an && an.sp && an.sp.b ? `Anthropic took ${fmtNum(an.sp.a.v, 1)}% of business token spend on Ramp, up from ${fmtNum(an.sp.b.v, 1)}% a month earlier${oa && oa.sp ? `; OpenAI ${fmtNum(oa.sp.a.v, 1)}%` : ''}. ` : ''}Spend share above volume share = that maker charges more per token than the average. Sample: businesses using Ramp’s Token Spend Management, which imports usage and billing data from connected AI providers. ${lastRead(RAMP_META)}`);
    c.csv = [['Maker', 'Spend share %', 'Volume share %', 'Spend share a month earlier %'], ...rows.map(r => [r.n, val(r.sp, 'a') ?? '', val(r.vo, 'a') ?? '', val(r.sp, 'b') ?? ''])];
  }
  setSource(c, RAMP_SRC);
}
function renderTmPremium(c) {
  const rows = TM_MAKERS.map(([n, v]) => { const sp = rampPair('SPEND', v), vo = rampPair('VOL', v); return sp && vo && vo.a.v > 0.5 ? { n, x: sp.a.v / vo.a.v, p: sp.b && vo.b && vo.b.v > 0.5 ? sp.b.v / vo.b.v : null } : null; }).filter(Boolean);
  if (!rows.length) return setEmpty(c, 'Waiting for data.');
  const o = baseOpt(); o.legend.show = true; o.grid.top = 34; o.grid.left = 8;
  o.yAxis = { type: 'category', data: rows.map(r => r.n).reverse(), axisLabel: { color: tok('--ink-2') }, axisTick: { show: false }, axisLine: { show: false } };
  o.xAxis = valAxis(v => fmtNum(v, 1) + '×', { min: 0 }); o.tooltip = { ...o.tooltip, trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: v => v == null ? '–' : fmtNum(v, 2) + '×' };
  o.series = [{ name: 'Latest week', type: 'bar', data: rows.map(r => +r.x.toFixed(2)).reverse(), itemStyle: { color: col(0) }, markLine: { silent: true, symbol: 'none', data: [{ xAxis: 1 }], lineStyle: { color: tok('--muted'), type: 'dashed' }, label: { formatter: 'average', color: tok('--muted') } },
    label: { show: true, position: 'right', fontSize: 11, color: tok('--ink-2'), formatter: p => fmtNum(p.value, 2) + '×' } },
    { name: 'A month earlier', type: 'bar', data: rows.map(r => r.p == null ? null : +r.p.toFixed(2)).reverse(), itemStyle: { color: hexA(col(0), 0.35) } }];
  inst(c).setOption(o, true);
  setNote(c, 'Share of token spend ÷ share of token volume on Ramp: 1.0× = the average price per token across makers; above 1 = dearer tokens (or a richer mix of large models). Ramp does not publish prices by model or split input from output, so this ratio is the closest public read on relative pricing. Makers under 0.5% of volume are left out.');
  setSource(c, RAMP_SRC + '; calculated');
  c.csv = [['Maker', 'Spend ÷ volume, latest', 'A month earlier'], ...rows.map(r => [r.n, r.x, r.p ?? ''])];
}
function renderTmModels(c) {
  const b = htmlBody(c), w = AI && AI.openrouter && AI.openrouter.week;
  if (!w || !w.length) { b.append(el('div', { class: 'empty', text: 'Waiting for OpenRouter data.' })); return; }
  const tot = w.reduce((a, r) => a + r.tokens, 0), heads = ['Model (OpenRouter)', 'Share', 'Out ÷ in', 'Input $/M', 'Output $/M'];
  const tbl = el('table', { class: 'perf watch llt' }); tbl.append(el('thead', {}, el('tr', {}, ...heads.map(h => el('th', { text: h })))));
  const tb = el('tbody'), csv = [heads];
  for (const r of w.slice(0, 12)) {
    const nm = r.name.replace(/^[^:]+:\s*/, ''), mk = ORG_NAME[r.org] || r.org, ratio = r.prompt ? r.completion / r.prompt : null;
    tb.append(el('tr', { class: 'row', title: `${mk} · ${fmtNum(r.tokens / 1e12, 2)}T tokens this week` }, el('td', { text: `${nm}` }), el('td', { class: 'num', text: fmtNum(r.tokens / tot * 100, 1) + '%' }),
      el('td', { class: 'num muted', text: ratio == null ? '–' : fmtNum(ratio * 100, 1) + '%' }), el('td', { class: 'num', text: r.price_in == null ? '–' : '$' + fmtNum(r.price_in, 2) }),
      el('td', { class: 'num', text: r.price_out == null ? '–' : '$' + fmtNum(r.price_out, 2) })));
    csv.push([nm, mk, r.tokens / tot * 100, ratio, r.price_in, r.price_out]);
  }
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl)); c.csv = csv;
  setNote(c, `Ramp does not publish token data by model, so this view uses OpenRouter: the 12 most-used models in the week to ${AI.openrouter.week_date || '–'}, share of the top 20 models’ tokens, output tokens as a share of input tokens, and list prices per million tokens. OpenRouter traffic leans to cheap open models used by apps and developers; hover a row for the maker.`);
  setSource(c, 'OpenRouter rankings and models API');
}
const ORG_NAME = { anthropic: 'Anthropic', openai: 'OpenAI', google: 'Google', 'x-ai': 'xAI', deepseek: 'DeepSeek', 'z-ai': 'Z.ai', tencent: 'Tencent', stepfun: 'StepFun', minimax: 'MiniMax', moonshotai: 'Moonshot AI', nvidia: 'NVIDIA', meta: 'Meta', stealth: 'Stealth model', 'meta-llama': 'Meta', qwen: 'Qwen' };
function tokenTiles(tile) {
  const v = rampPair('VOL', 'ANTHROPIC'); if (v) tile('Anthropic, token volume', fmtNum(v.a.v, 1) + '%', v.b ? `${sign(v.a.v - v.b.v)}${fmtNum(Math.abs(v.a.v - v.b.v), 1)}pts on a month` : '', 'Ramp · week to ' + dShort(v.a.t));
  const p = has('RAMP_TOK_PRICE_OPENAI_ANTHROPIC') ? rampPair('PRICE', 'OPENAI_ANTHROPIC') : null;
  if (p) tile('Ramp blended price', '$' + fmtNum(p.a.v, 2) + '/M', p.b ? `${p.a.v < p.b.v ? '−' : '+'}$${fmtNum(Math.abs(p.a.v - p.b.v), 2)} on a month · OpenAI & Anthropic` : 'OpenAI & Anthropic', 'Ramp · week to ' + dShort(p.a.t));
  const pn = AI && AI.openrouter && AI.openrouter.prices_now;
  if (pn && pn.blended_list_price != null) tile('OpenRouter blended price', '$' + fmtNum(pn.blended_list_price, 2) + '/M', pn.usage_weighted_output_price != null ? `output tokens $${fmtNum(pn.usage_weighted_output_price, 2)}/M` : 'input + output, list prices', 'OpenRouter · week to ' + (AI.openrouter.week_date || '–'));
}

function aiExtraTiles() {
  const box = $('#aiKpis'), tile = (l, v, d, f) => box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: l }), el('div', { class: 'k-value', text: v }), el('div', { class: 'k-delta', text: d }), el('div', { class: 'k-asof', text: f })));
  if (has('RAMP_ADOPT')) { const a = asOf(S.RAMP_ADOPT, state.latest), b = asOf(S.RAMP_ADOPT, addMonths(a.t, -12)); tile('Businesses paying for AI', fmtNum(a.v, 1) + '%', b ? `${sign(a.v - b.v)}${fmtNum(Math.abs(a.v - b.v), 1)}pp on a year` : '', 'Ramp · ' + monthLab(a.t)); }
  tokenTiles(tile);
  if (has('RAMP_TOK_SPEND_ANTHROPIC')) { const a = asOf(S.RAMP_TOK_SPEND_ANTHROPIC, state.latest); tile('Anthropic, token spend', fmtNum(a.v, 1) + '%', has('RAMP_TOK_SPEND_OPENAI') ? `OpenAI ${fmtNum(asOf(S.RAMP_TOK_SPEND_OPENAI, state.latest).v, 1)}%` : '', 'Ramp · week to ' + dShort(a.t)); }
  for (const g of ['H100', 'H200', 'B200']) if (has(`GPU_${g}_OD`)) { const s = S[`GPU_${g}_OD`], a = asOf(s, state.latest), y = asOf(s, addMonths(a.t, -12)) || { t: s.t[0], v: s.v[0] };
    tile(`${g} rent`, '$' + fmtNum(a.v, 2) + '/hr', y && a.t - y.t > 300 * DAY ? `${pctF1((a.v / y.v - 1) * 100)} since ${monthLab(y.t)}` : 'on-demand median', 'GetDeploying · ' + nice(a.t)); }
  if (has('VAST_H100')) { const a = asOf(S.VAST_H100, state.latest); tile('Vast H100 marketplace', '$' + fmtNum(a.v, 2) + '/hr', 'daily median', 'Vast.ai · ' + nice(a.t)); }
  if (has('KR_CHIP_EXP')) { const y = asOf(yoyOf('KR_CHIP_EXP'), state.latest); if (y) tile('Korea chip exports', pctF1(y.v) + ' YoY', '⚠ Comtrade, months behind', monthLab(y.t)); }
  if (has('JP_MEM_IMP')) { const s = S.JP_MEM_IMP, a = asOf(s, state.latest), y = asOf(yoyOf('JP_MEM_IMP'), state.latest), b = asOf(s, addMonths(a.t, -3));
    if (y) tile('Memory chip prices', pctF1(y.v) + ' YoY', 'Bank of Japan index', monthLab(a.t));
    if (b && b.t < a.t) tile('Memory prices, 3M', pctF1((a.v / b.v - 1) * 100), `index ${fmtNum(a.v, 0)} (2020 = 100)`, monthLab(a.t)); }
  if (has('SIL_MINERS', 'SOX')) { const s = S.SIL_MINERS, a = asOf(s, state.latest), b = asOf(s, addMonths(a.t, -3)), st = typeof ldBestLead === 'function' ? ldBestLead('SIL_MINERS', 'yoy', 'SOX', 'yoy') : null;
    if (b) tile('Silver miners, 3M', pctF1((a.v / b.v - 1) * 100), st && st.ok ? `leads chips ${st.k} m` : 'context', nice(a.t)); }   // Design plan 9
  const hx = has('HYNIX') ? 'HYNIX' : TICK && TICK_SYM['000660.KS']; if (hx) { const s = S[hx], a = asOf(s, state.latest), b = asOf(s, addMonths(a.t, -3)); if (b) tile('SK hynix, 3M', pctF1((a.v / b.v - 1) * 100), 'memory bellwether', nice(a.t)); }
}
state.krLead = '0';

// ------------------------------------------------------------------ CHIP CYCLE (AI → Chip cycle)
const CHIP_MY = ['0166.KL', '0097.KL', '3867.KL'];   // Inari, ViTrox, MPI
function monthlyOf(id, mode) { const m = llSeries(id, mode), t = [...m.keys()].sort((a, b) => a - b); return { t, v: t.map(x => m.get(x)), id, label: S_RAW[id] && S_RAW[id].label }; }
function renderChipRS(c) {
  if (!has('SOX', 'SPX')) return setEmpty(c, 'Waiting for data (next daily run).');
  const r = ratioSeries(['SOX'], ['SPX']), x = pts(S.SOX, state.from - 400 * DAY, state.to), yoy = [];
  for (const [t, v] of x) { const a = asOf(S.SOX, t - 365 * DAY); if (a && t >= state.from && t - 365 * DAY - a.t < 7 * DAY) yoy.push([t, (v / a.v - 1) * 100]); }
  const rp = pts(r, state.from, state.to), r0 = rp.length ? rp[0][1] : 1;
  drawPair(c, { name: 'SOX ÷ S&P 500 (=100)', data: rp.map(([t, v]) => [t, v / r0 * 100]) }, { name: 'SOX, % YoY', data: yoy },
    { fmtA: v => fmtNum(v, 1), fmtB: v => sign(v) + fmtNum(Math.abs(v), 1) + '%', axisA: v => fmtNum(v, 0), axisB: v => fmtNum(v, 0) + '%', zeroB: true });
  const a = rp.length ? rp[rp.length - 1][1] / r0 * 100 - 100 : null;
  setNote(c, `Rising line = chips beating the S&P 500. ${a != null ? `Over this range semis ${a >= 0 ? 'beat' : 'lagged'} the index by ${fmtNum(Math.abs(a), 1)}%. ` : ''}SOX year-on-year growth is the cycle gauge used against trade data on the right.`);
  setSource(c, 'Yahoo Finance (^SOX, ^GSPC); calculated');
}
function renderChipKr(c) {
  if (!has('SOX', 'KR_EXP_YOY')) return setEmpty(c, 'Waiting for data.');
  const k = +state.chipLead || 0, sx = monthlyOf('SOX', 'yoy'), kr = monthlyOf('KR_EXP_YOY', 'level');
  const lead = k ? { t: sx.t.map(t => addMonths(t, k)), v: sx.v, _src: sx } : sx, xmax = k ? addMonths(state.to, k) : state.to;
  drawPair(c, { name: k ? `SOX % YoY, moved forward ${k} months` : 'SOX % YoY (month-end)', data: pts(lead, state.from, xmax) }, { name: 'Korea exports % YoY', data: pts(kr, state.from, state.to) },
    { fmtA: v => sign(v) + fmtNum(Math.abs(v), 1) + '%', fmtB: v => sign(v) + fmtNum(Math.abs(v), 1) + '%', axisA: v => fmtNum(v, 0) + '%', axisB: v => fmtNum(v, 0) + '%', zeroA: true, zeroB: true });
  if (k) c.inst.setOption({ xAxis: c.pairMode === 'stack' ? [{ max: xmax }, { max: xmax }] : { max: xmax } });
  const cc = laggedCorr(sx, kr).filter(x => x[1] != null), best = cc.reduce((m, x) => x[1] > m[1] ? x : m, [0, -2]), c0 = cc.find(x => x[0] === 0);
  setNote(c, (k ? `SOX growth is drawn ${k} months later than measured, so its turns line up with exports; the part past today hints at the next ${k} months. ` : '')
    + `Korea's exports are about a fifth chips and report first in Asia each month, so they set the tone for Taiwan, Malaysia and Singapore. Full-history correlation: ${c0 ? fmtNum(c0[1], 2) : '–'} same month, best ${best[1] > -2 ? `${fmtNum(best[1], 2)} with SOX leading ${best[0]} month${best[0] === 1 ? '' : 's'}` : '–'}.`);
  setSource(c, 'Yahoo Finance (^SOX); Korea exports from OECD (MEI); calculated');
}
function renderChipMy(c) {
  if (!TICK) return setEmpty(c, 'Loading ticker prices…');
  if (!S.MY_TECH || !has('SOX')) return setEmpty(c, 'Malaysian tech tickers not available.');
  const from = Math.max(state.from, S.MY_TECH.t[0]), list = [];
  const reb = (s, name) => { const p = pts(s, from, state.to), b = p.length ? p[0][1] : null; if (b) list.push({ name, data: p.map(([t, v]) => [t, v / b * 100]) }); };
  reb(inCcy('MY_TECH', 'USD'), 'Malaysia tech basket (in USD)'); reb(S.SOX, 'SOX'); if (has('KLCI')) reb(inCcy('KLCI', 'USD'), 'KLCI (in USD)');
  for (const sym of CHIP_MY) { const id = TICK_SYM[sym]; if (id) reb(inCcy(id, 'USD'), S[id].short.replace(/ (Corporation|Amertron|Berhad|Bhd)\b/g, '')); }
  list.slice(3).forEach(x => x.extra = { lineStyle: { width: 1, type: 'dotted' } });
  drawLines(c, list, { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0), endLabels: false });
  const r = corrW(inCcy('MY_TECH', 'USD'), S.SOX, from, state.to);
  setNote(c, `All = 100 at ${nice(from)}, in US dollars. Basket = equal weight Inari, ViTrox and MPI (dotted lines): Malaysian test, automation and back-end suppliers to the global chip makers.${r != null ? ` Correlation of weekly changes with the SOX over this range: ${fmtNum(r, 2)}.` : ''} Ticker history covers about 3 years.`);
  setSource(c, 'Yahoo Finance (Bursa Malaysia, ^SOX, ^KLSE), converted at daily USD/MYR; calculated');
}
function buildChip() {
  const g = $('#aiGrid');
  makeCard(g, { key: 'chip_rs', title: 'Semiconductors vs the market', defaultRange: '5Y', render: renderChipRS });
  makeCard(g, { key: 'chip_kr', title: 'Chip stocks vs Korea exports', defaultRange: '10Y', seg: { key: 'chipLead', options: [['0', 'As measured'], ['2', 'Lead +2m']] }, render: renderChipKr });
  makeCard(g, { key: 'chip_my', title: 'Malaysian tech vs the global chip cycle', wide: true, defaultRange: '3Y', render: renderChipMy });
  makeCard(g, { key: 'chip_korea', title: 'Korea chip exports vs KOSPI', defaultRange: '5Y', seg: { key: 'krLead', options: [['0', 'As measured'], ['2', 'Lead +2m']] }, render: renderChipKorea });
  makeCard(g, { key: 'chip_mem', title: 'Memory makers vs KOSPI and SOX', defaultRange: '1Y', render: renderChipMem });
  makeCard(g, { key: 'chip_silver', title: 'Silver miners vs chip stocks', kw: ['silver stocks', 'silver miners', 'SIL', 'semis', 'SOX'], defaultRange: '3Y', earliest: Date.UTC(2010, 3, 1),
    seg: { key: 'silView', options: [['px', 'Prices'], ['yoy', '% on a year']] }, seg2: { key: 'silLead', options: [['0', 'As measured'], ['1', 'Lead']] }, render: renderChipSilver });   // Design plan 9
  // Design plan 8: AI → Memory
  makeCard(g, { key: 'mem_px', title: 'Memory chip prices', kw: ['DRAM', 'NAND', 'flash', 'HBM', 'semiconductor prices'], defaultRange: '10Y', earliest: Date.UTC(2000, 0, 1), seg: { key: 'memView', options: [['idx', 'Index'], ['yoy', '% on a year']] }, render: renderMemPx });
  makeCard(g, { key: 'mem_lead', title: 'Memory makers lead memory prices', kw: ['DRAM', 'NAND', 'flash', 'SK hynix', 'Samsung', 'Micron'], defaultRange: 'MAX', earliest: Date.UTC(2005, 0, 1), seg: { key: 'memMaker', options: MEM_MAKERS },
    seg2: { key: 'memLead', options: [['0', 'As measured'], ['1', 'Lead']] }, render: renderMemLead });
  makeCard(g, { key: 'mem_kr', title: 'Memory prices and Korea’s exports', defaultRange: 'MAX', earliest: Date.UTC(2000, 0, 1), render: renderMemKr });
  makeCard(g, { key: 'ai_ramp', title: 'Business AI adoption (Ramp)', wide: true, defaultRange: '3Y', render: renderAiRamp });
  makeCard(g, { key: 'tm_share', title: 'Token spend and volume by maker', wide: true, range: false, seg: { key: 'tmView', options: [['now', 'Latest week'], ['trend', 'Weekly trend']] }, render: renderTmShare });
  makeCard(g, { key: 'ai_vendor', title: 'Who is winning, two ways', range: false, render: renderAiVendor });
  makeCard(g, { key: 'tm_premium', title: 'Price per token by maker', range: false, render: renderTmPremium });
  makeCard(g, { key: 'tm_models', title: 'Most-used models', range: false, render: renderTmModels });
  makeCard(g, { key: 'ai_tokprice', title: 'Token prices, two ways', defaultRange: '3M', render: renderAiTokPrice });
  makeCard(g, { key: 'ai_rampspend', title: 'How much companies spend on AI', defaultRange: '3Y', render: renderAiRampSpend });
  makeCard(g, { key: 'ai_rampsize', title: 'Adoption by company size', defaultRange: '3Y', render: renderAiRampSize });
  makeCard(g, { key: 'gpu_rent', title: 'GPU rent per hour', wide: true, defaultRange: '1Y', seg: { key: 'gpuBill', options: [['OD', 'On-demand'], ['R12', '12-month reserved'], ['SPOT', 'Spot']] }, render: renderGpuRent });
  makeCard(g, { key: 'gpu_table', title: 'GPU rental table', range: false, render: renderGpuTable });
  makeCard(g, { key: 'gpu_vast', title: 'Marketplace vs cloud price', defaultRange: '3M', render: renderGpuVast });
  makeCard(g, { key: 'gpu_nvda', title: 'H100 rent vs Nvidia', defaultRange: '1Y', render: renderGpuNvda });
  makeCard(g, { key: 'gpu_tok', title: 'Compute cost vs token prices', defaultRange: '1Y', render: c => {
    const L = [];
    if (has('GPU_H100_OD')) L.push({ name: 'H100 rent, $ per GPU-hour', data: pts(S.GPU_H100_OD, state.from, state.to) });
    const h = AI && AI.openrouter && AI.openrouter.history, t2 = has('RAMP_TOK_PRICE_OPENAI_ANTHROPIC') ? S.RAMP_TOK_PRICE_OPENAI_ANTHROPIC : null;
    const B = t2 ? { name: 'Ramp blended token price, $/M tokens', data: pts(t2, state.from, state.to) } : h ? { name: 'OpenRouter avg input price, $/M tokens', data: h.date.map((d, i) => [dayMs(d), h.usage_weighted_input_price[i]]).filter(p => p[0] >= state.from) } : null;
    if (!L.length || !B) return setEmpty(c, 'Waiting for data.');
    drawPair(c, L[0], { ...B, extra: { showSymbol: true } }, { fmtA: v => '$' + fmtNum(v, 2), fmtB: v => '$' + fmtNum(v, 3), axisA: v => '$' + fmtNum(v, 1), axisB: v => '$' + fmtNum(v, 2) });
    setNote(c, 'What it costs to rent the chips against what customers pay per token: rents up while token prices fall means model makers’ margins are being squeezed. The token history is young and builds weekly.');
    setSource(c, GPU_SRC + '; ' + RAMP_SRC); } });
  for (const k of ['tm_models']) { const r = cards[k].root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
  { const r = cards.gpu_table.root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
}
state.chipLead = '0';
// ------------------------------------------------------------------ US ISM (Regime & Leading → US ISM)
// The ISM manufacturing PMI, from the OECD's "national indicator" for the US on FRED (BSCICP02USM460S): ISM's own
// survey expressed as a balance (% better − % worse), so PMI = 50 + balance / 2. Matches ISM's published PMI to within
// a few tenths (seasonal-factor revisions). ISM services has no free history.
state.ismLeadIp = '0'; state.ismLeadSv = '0';
const ISM_SRC = 'ISM manufacturing survey via OECD / FRED (BSCICP02USM460S; PMI = 50 + balance / 2)';
const PMI_SRC_CN = 'NBS official manufacturing PMI via OECD (business tendency national indicator; PMI = 50 + balance / 2)';
function cnPmiPrep() {   // China's official PMI: the OECD holds it as a balance (% better − % worse), so PMI = 50 + balance / 2, exact
  if (S.CN_PMI || !has('CN_BCI')) return;
  const b = S.CN_BCI;
  S.CN_PMI = { ...b, id: 'CN_PMI', label: 'China official manufacturing PMI (NBS)', unit: 'idx', source: PMI_SRC_CN, t: b.t.slice(), v: b.v.map(x => 50 + x / 2) };
}
function ismPrep() {
  if (S.ISM_PMI || !has('ISM_BAL')) return;
  const b = S.ISM_BAL;
  S.ISM_PMI = { ...b, id: 'ISM_PMI', label: 'ISM manufacturing PMI', unit: 'idx', group: 'Macro · Business cycle', source: ISM_SRC, t: b.t.slice(), v: b.v.map(x => 50 + x / 2) };
}
function ismState(t = state.to) {
  const a = has('ISM_PMI') ? asOf(S.ISM_PMI, t) : null; if (!a) return null;
  const b = asOf(S.ISM_PMI, addMonths(a.t, -3)), ch = b ? a.v - b.v : null;
  return { a, ch, lab: (a.v >= 50 ? 'Above 50' : 'Below 50') + (ch == null ? '' : ch > 0 ? ', rising' : ', falling') };
}
function renderIsmMain(c) {
  ismPrep(); if (!has('ISM_PMI')) return setEmpty(c, NO_FRED);
  drawLines(c, [{ name: 'ISM manufacturing PMI', data: pts(S.ISM_PMI, state.from, state.to) }],
    { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0), hlines: [{ y: 50, label: '50 = no change' }], areas: recessionAreas(state.from, state.to), endLabels: false });
  const st = ismState();
  setNote(c, `${st ? `Latest ${fmtNum(st.a.v, 1)} (${monthLab(st.a.t)}): ${st.lab.toLowerCase()}${st.ch != null ? ` (${sign(st.ch)}${fmtNum(Math.abs(st.ch), 1)} over 3 months)` : ''}. ` : ''}Purchasing managers’ survey: above 50 = manufacturing expanding. Rebuilt from the OECD’s copy of the ISM survey, so it can differ from ISM’s headline by a few tenths. ISM services has no free history; services are covered here through payrolls.`);
  setSource(c, ISM_SRC);
}
function renderIsmIp(c) {
  ismPrep(); if (!has('ISM_PMI', 'IPMAN')) return setEmpty(c, NO_FRED);
  const k = +state.ismLeadIp || 0;
  const r = leadPair(c, ['ISM_PMI', 'level', 'ISM manufacturing PMI'], ['IPMAN', 'yoy', 'Manufacturing output, % YoY'], k,
    { fmtA: v => fmtNum(v, 1), fmtB: pctF, axisA: v => fmtNum(v, 0), axisB: v => fmtNum(v, 0) + '%', zeroB: true });
  setNote(c, (k ? `The ISM is drawn ${k} months later than measured, so its turns line up with output; the part past today hints at the next ${k} months. ` : '')
    + `The survey asks about orders and production now, so it shows up in factory output a little later. Correlation: ${r.c0 == null ? '–' : corrF(r.c0)} same month; best ${corrF(r.best[1])} with the ISM leading ${r.best[0]} month${r.best[0] === 1 ? '' : 's'}.`);
  setSource(c, ISM_SRC + '; Federal Reserve industrial production via FRED (IPMAN)');
}
function renderIsmSv(c) {
  ismPrep(); if (!has('ISM_PMI', 'SRVPRD')) return setEmpty(c, NO_FRED);
  const k = +state.ismLeadSv || 0;
  const r = leadPair(c, ['ISM_PMI', 'level', 'ISM manufacturing PMI'], ['SRVPRD', 'yoy', 'Services payrolls, % YoY'], k,
    { fmtA: v => fmtNum(v, 1), fmtB: pctF, axisA: v => fmtNum(v, 0), axisB: v => fmtNum(v, 1) + '%', zeroB: true });
  setNote(c, (k ? `The ISM is drawn ${k} months later than measured. ` : '') + `Services are ~85% of US jobs and turn later than factories. Correlation: ${r.c0 == null ? '–' : corrF(r.c0)} same month; best ${corrF(r.best[1])} with the ISM leading ${r.best[0]} month${r.best[0] === 1 ? '' : 's'}. A long, loose lead: useful for direction, not timing.`);
  setSource(c, ISM_SRC + '; BLS payrolls via FRED (SRVPRD)');
}
function renderIsmRule(c) {   // the classic rule, tested live: ISM level x direction -> S&P 500 over the next 12 months
  ismPrep(); const b = htmlBody(c);
  const sp = has('LH_SPX') ? S.LH_SPX : null;
  if (!has('ISM_PMI') || !sp) { b.append(el('div', { class: 'empty', text: NO_FRED })); return; }
  const I = monthlyOf('ISM_PMI', 'level'), L = monthlyOf('LH_SPX', 'level'), P = new Map(L.t.map((t, i) => [t, L.v[i]]));
  const g = {}, start = Date.UTC(1990, 0, 1);
  for (let i = 3; i < I.t.length; i++) { const t = I.t[i]; if (t < start) continue;
    const p0 = P.get(t), p1 = P.get(addMonths(t, 12)); if (p0 == null || p1 == null) continue;
    const key = (I.v[i] >= 50 ? 'Above 50' : 'Below 50') + (I.v[i] - I.v[i - 3] > 0 ? ', rising' : ', falling');
    (g[key] = g[key] || []).push((p1 / p0 - 1) * 100); }
  const all = Object.values(g).flat(), st = ismState(state.latest);
  const heads = ['ISM state', 'Months', 'S&P next 12m, avg', 'Share up'];
  const tbl = el('table', { class: 'perf watch' });
  tbl.append(el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i === 0 ? 'l' : '' })))));
  const tb = el('tbody'), avg = a => a.reduce((x, y) => x + y, 0) / a.length;
  for (const k of ['Below 50, rising', 'Above 50, rising', 'Above 50, falling', 'Below 50, falling']) { const a = g[k]; if (!a) continue;
    tb.append(el('tr', { class: 'row' + (st && st.lab === k ? ' sel' : '') }, el('td', { class: 'l', text: k + (st && st.lab === k ? '  ← now' : '') }), el('td', { text: a.length }),
      el('td', { text: pctF(avg(a)) }), el('td', { text: fmtNum(a.filter(x => x > 0).length / a.length * 100, 0) + '%' }))); }
  tb.append(el('tr', { class: 'row' }, el('td', { class: 'l muted', text: 'All months' }), el('td', { class: 'muted', text: all.length }), el('td', { class: 'muted', text: pctF(avg(all)) }), el('td', { class: 'muted', text: fmtNum(all.filter(x => x > 0).length / all.length * 100, 0) + '%' })));
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl));
  c.csv = [heads, ...Object.entries(g).map(([k, a]) => [k, a.length, avg(a).toFixed(2), (a.filter(x => x > 0).length / a.length * 100).toFixed(0)])];
  setNote(c, 'S&P 500 price return over the 12 months after each month since 1990, grouped by where the ISM stood (level vs 50, direction over 3 months). The popular “below 50 and rising” buy signal has done no better than average; weak, still-falling readings were often already priced in.');
  setSource(c, ISM_SRC + '; S&P 500 monthly (Yahoo Finance); calculated');
}
function renderBcCn(c) {
  if (!has('BCI_CHN', 'BCI_USA')) return setEmpty(c, 'Waiting for data.');
  const k = +state.bcLeadCn || 0;
  const r = leadPair(c, ['BCI_CHN', 'level', 'China business confidence'], ['BCI_USA', 'level', 'US business confidence'], k,
    { fmtA: v => fmtNum(v, 1), fmtB: v => fmtNum(v, 1), axisA: v => fmtNum(v, 1), axisB: v => fmtNum(v, 1) });
  setNote(c, (k ? `China is drawn ${k} months later than measured. ` : '') + `China’s factory cycle has tended to turn slightly before the US one (supply chains and credit impulses). Correlation since 2000: ${r.c0 == null ? '–' : corrF(r.c0)} same month; best ${corrF(r.best[1])} with China leading ${r.best[0]} month${r.best[0] === 1 ? '' : 's'}.`);
  setSource(c, BC_SRC);
}
state.bcLeadCn = '0';
function ismKpis() {
  ismPrep(); const out = [], st = ismState();
  if (st) out.push(['ISM manufacturing', fmtNum(st.a.v, 1), st.lab.toLowerCase() + (st.ch != null ? ` (3m ${sign(st.ch)}${fmtNum(Math.abs(st.ch), 1)})` : ''), monthLab(st.a.t) + ' · 50 = no change']);
  for (const [id, nm] of [['IPMAN', 'Manufacturing output'], ['SRVPRD', 'Services payrolls']]) if (has(id)) { const a = asOf(S[id], state.to), b = asOf(S[id], addMonths(a.t, -12));
    if (b) out.push([nm + ', YoY', pctF((a.v / b.v - 1) * 100), id === 'IPMAN' ? 'industrial production, manufacturing' : 'jobs in service-providing industries', monthLab(a.t)]); }
  return out;
}

// ------------------------------------------------------------------ GLOBAL BUSINESS CYCLE (Regime & Leading → Global business cycle)
// OECD business confidence (manufacturing; 100 = long-run average). The US series is built from the ISM manufacturing survey.
const BC_AREAS = [['BCI_USA', 'US (ISM-based)'], ['BCI_EA20', 'Euro area'], ['BCI_DEU', 'Germany'], ['BCI_JPN', 'Japan'], ['BCI_CHN', 'China'], ['BCI_KOR', 'Korea'], ['BCI_G7', 'G7']];
const BC_SRC = 'OECD business confidence, manufacturing (amplitude adjusted; US series based on the ISM manufacturing survey)';
state.bcLeadMy = '0'; state.bcLeadEa = '0'; state.bcMkt = 'spx';
function bcState(id, t = state.to) {
  const a = has(id) ? asOf(S[id], t) : null; if (!a) return null;
  const b = asOf(S[id], addMonths(a.t, -3)), ch = b ? a.v - b.v : null;
  const lab = (a.v >= 100 ? 'Above average' : 'Below average') + (ch == null ? '' : ch > 0.05 ? ', improving' : ch < -0.05 ? ', worsening' : ', flat');
  const short = (a.v >= 100 ? 'Above' : 'Below') + (ch == null ? '' : ch > 0.05 ? ' · rising' : ch < -0.05 ? ' · falling' : ' · flat');
  const tk = a.v >= 100 ? (ch >= 0 ? '--good' : '--warning') : (ch > 0 ? '--warning' : '--critical');
  return { a, ch, lab, short, tk };
}
function renderBcAll(c) {
  const ids = BC_AREAS.filter(([id]) => has(id)); if (!ids.length) return setEmpty(c, 'Waiting for the OECD business confidence data (next daily run).');
  drawLines(c, ids.map(([id, nm], i) => ({ name: nm, data: pts(S[id], state.from, state.to), color: col(i), extra: id === 'BCI_G7' ? { lineStyle: { width: 1.5, type: 'dashed' } } : (id === 'BCI_USA' ? { lineStyle: { width: 2.6 } } : {}) })),
    { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 1), hlines: [{ y: 100, label: 'long-run average' }], endLabels: false, areas: recessionAreas(state.from, state.to) });
  setNote(c, 'Manufacturing business confidence by economy, on one scale: 100 = each economy’s long-run average, so readings compare across regions. The US line comes from the ISM manufacturing survey (100 is roughly an ISM of 50). Japan reports a month later than the others.');
  setSource(c, BC_SRC);
}
function renderBcTable(c) {
  const b = htmlBody(c), rows = BC_AREAS.map(([id, nm]) => ({ id, nm, st: bcState(id) })).filter(r => r.st);
  if (!rows.length) { b.append(el('div', { class: 'empty', text: 'Waiting for data.' })); return; }
  const heads = ['Economy', 'Latest', 'vs avg', '3m chg', 'Month', 'State'];
  const tbl = el('table', { class: 'perf watch' });
  tbl.append(el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i === 0 || i === 5 ? 'l' : '' })))));
  const tb = el('tbody');
  for (const r of rows) { const { a, ch, short, tk } = r.st;
    tb.append(el('tr', { class: 'row' }, el('td', { class: 'l', text: r.nm }), el('td', { text: fmtNum(a.v, 1) }), el('td', { text: sign(a.v - 100) + fmtNum(Math.abs(a.v - 100), 1) }),
      el('td', { text: ch == null ? '–' : sign(ch) + fmtNum(Math.abs(ch), 2) }), el('td', { class: 'muted', text: monthLab(a.t).replace(/ 20(\d\d)$/, ' $1') }),
      el('td', { class: 'l' }, el('span', { class: 'chip', style: `--st:${tok(tk)}` }, short)))); }
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl));
  c.csv = [heads, ...rows.map(r => [r.nm, r.st.a.v, (r.st.a.v - 100).toFixed(2), r.st.ch == null ? '' : r.st.ch.toFixed(2), iso(r.st.a.t), r.st.lab])];
  const up = rows.filter(r => r.st.ch > 0.05).length;
  setNote(c, `${rows.filter(r => r.st.a.v >= 100).length} of ${rows.length} above their long-run average; ${up} improving over 3 months. Green = above average and improving; amber = mixed; red = below average and worsening.`);
  setSource(c, BC_SRC);
}
function leadPair(c, a, b, k, o) {   // monthly dual-axis chart; series a drawn k months later than measured
  const A = monthlyOf(a[0], a[1]), B = monthlyOf(b[0], b[1]);
  const lead = k ? { t: A.t.map(t => addMonths(t, k)), v: A.v, _src: A } : A, xmax = k ? addMonths(state.to, k) : state.to;
  drawPair(c, { name: k ? `${a[2]}, moved forward ${k} months` : a[2], data: pts(lead, state.from, xmax) }, { name: b[2], data: pts(B, state.from, state.to) }, o);
  if (k) c.inst.setOption({ xAxis: c.pairMode === 'stack' ? [{ max: xmax }, { max: xmax }] : { max: xmax } });
  const cc = laggedCorr(A, B).filter(x => x[1] != null), best = cc.reduce((m, x) => x[1] > m[1] ? x : m, [0, -2]), c0 = cc.find(x => x[0] === 0);
  const rev = laggedCorr(B, A).filter(x => x[1] != null), bestR = rev.reduce((m, x) => x[1] > m[1] ? x : m, [0, -2]);
  return { c0: c0 ? c0[1] : null, best, bestR };
}
const pctF = v => sign(v) + fmtNum(Math.abs(v), 1) + '%', corrF = v => (v >= 0 ? '+' : '−') + fmtNum(Math.abs(v), 2);
function renderBcMy(c) {
  if (!has('BCI_USA', 'MY_EXPORTS_YOY')) return setEmpty(c, 'Waiting for data.');
  const k = +state.bcLeadMy || 0;
  const r = leadPair(c, ['BCI_USA', 'level', 'US business confidence'], ['MY_EXPORTS_YOY', 'level', 'Malaysia exports, % YoY'], k,
    { fmtA: v => fmtNum(v, 1), fmtB: pctF, axisA: v => fmtNum(v, 1), axisB: v => fmtNum(v, 0) + '%', zeroB: true });
  setNote(c, (k ? `US confidence is drawn ${k} months later than measured, so its turns line up with Malaysian exports; the part past today hints at the next ${k} months. ` : '')
    + `US manufacturers’ orders feed Asian supply chains, so US confidence has tended to turn before Malaysia’s exports. Correlation since 2000: ${r.c0 == null ? '–' : corrF(r.c0)} same month; best ${corrF(r.best[1])} with US confidence leading ${r.best[0]} month${r.best[0] === 1 ? '' : 's'}.`);
  setSource(c, BC_SRC + '; DOSM via OpenDOSM (exports)');
}
function renderBcEa(c) {
  if (!has('BCI_USA', 'BCI_EA20')) return setEmpty(c, 'Waiting for data.');
  const k = +state.bcLeadEa || 0;
  const r = leadPair(c, ['BCI_USA', 'level', 'US business confidence'], ['BCI_EA20', 'level', 'Euro area business confidence'], k,
    { fmtA: v => fmtNum(v, 1), fmtB: v => fmtNum(v, 1), axisA: v => fmtNum(v, 1), axisB: v => fmtNum(v, 1) });
  setNote(c, (k ? `US confidence is drawn ${k} months later than measured. ` : '') + `The US manufacturing cycle has tended to turn before Europe’s. Correlation since 2000: ${r.c0 == null ? '–' : corrF(r.c0)} same month; best ${corrF(r.best[1])} with the US leading ${r.best[0]} month${r.best[0] === 1 ? '' : 's'}.`);
  setSource(c, BC_SRC);
}
function renderBcMkt(c) {
  const opt = { spx: ['LH_SPX', 'S&P 500, % YoY'], copper: ['COPPER', 'Copper, % YoY'], klci: ['KLCI', 'KLCI, % YoY'] }[state.bcMkt] || ['LH_SPX', 'S&P 500, % YoY'];
  const id = has(opt[0]) ? opt[0] : (opt[0] === 'LH_SPX' && has('SPX') ? 'SPX' : null);
  if (!id || (!has('BCI_USA') && !has('ISM_BAL'))) return setEmpty(c, 'Waiting for data.');
  ismPrep(); const src = has('ISM_PMI') ? ['ISM_PMI', 'level', 'ISM manufacturing PMI'] : ['BCI_USA', 'level', 'US business confidence (ISM-based)'];
  const r = leadPair(c, src, [id, 'yoy', opt[1]], 0,
    { fmtA: v => fmtNum(v, 1), fmtB: pctF, axisA: v => fmtNum(v, src[0] === 'ISM_PMI' ? 0 : 1), axisB: v => fmtNum(v, 0) + '%', zeroB: true });
  const mLead = r.bestR[0], bLead = r.best[0];
  const who = r.bestR[1] > r.best[1] && mLead > 0 ? `the market leads by about ${mLead} month${mLead === 1 ? '' : 's'}` : bLead > 0 ? `confidence leads by about ${bLead} month${bLead === 1 ? '' : 's'}` : 'they move together';
  setNote(c, `Correlation: ${r.c0 == null ? '–' : corrF(r.c0)} same month; ${who}. The ISM confirms the market’s trend rather than predicting it: in a test back to 1990 it had no useful link with the S&P 500’s next 3–12 months, and readings that are low but rising did no better than average.`);
  setSource(c, (src[0] === 'ISM_PMI' ? ISM_SRC : BC_SRC) + '; Yahoo Finance');
}
function bcKpis() {   // tiles for the Global business cycle sub-tab
  const out = [];
  for (const [id, nm] of [['BCI_USA', 'US business confidence'], ['BCI_EA20', 'Euro area confidence'], ['BCI_CHN', 'China confidence'], ['BCI_G7', 'G7 confidence']]) {
    const st = bcState(id); if (st) out.push([nm, fmtNum(st.a.v, 1), st.lab.toLowerCase() + (st.ch != null ? ` (3m ${sign(st.ch)}${fmtNum(Math.abs(st.ch), 2)})` : ''), monthLab(st.a.t) + ' · 100 = average']); }
  return out;
}

function renderLeadLag(c) {
  if (!has('LEI_6M', 'REG_GM')) return setEmpty(c, 'Waiting for the leading-index inputs (next daily run).');
  const k = +state.llShift || 0, L = S.LEI_6M, lead = k ? { t: L.t.map(t => addMonths(t, k)), v: L.v, _src: L } : L, xmax = k ? addMonths(state.to, k) : state.to;
  drawPair(c, { name: k ? `Leading index, moved forward ${k} months` : 'Leading index, 6m annualised', data: pts(lead, state.from, xmax) }, { name: 'Growth momentum (regime model)', data: pts(S.REG_GM, state.from, state.to) },
    { fmtA: v => sign(v) + fmtNum(Math.abs(v), 1) + '%', fmtB: v => zf(v), axisA: v => fmtNum(v, 0) + '%', axisB: v => v.toFixed(1), zeroA: true, zeroB: true });
  if (k) c.inst.setOption({ xAxis: c.pairMode === 'stack' ? [{ max: xmax }, { max: xmax }] : { max: xmax } });
  const cc = laggedCorr(S.LEI_6M, S.REG_GM).filter(x => x[1] != null), best = cc.reduce((m, x) => x[1] > m[1] ? x : m, [0, -2]);
  setNote(c, (k ? `The leading index is drawn ${k} months later than measured, so its turns line up with growth; the stretch past today is its hint for the next ${k} months. ` : '') + `Does the leading index turn before the regime's growth signal? Correlation of the leading index with growth momentum k months later: ${cc.filter(x => [0, 3, 6, 9, 12].includes(x[0])).map(x => `${x[0]}m ${fmtNum(x[1], 2)}`).join(' · ')}. Strongest at ${best[0]} months. Caution: scanning many lags always finds a best one; treat the lead as a tendency, not a forecast.`);
  setSource(c, 'Dashboard calculations from FRED and Yahoo Finance');
}
function ratioSeries(numIds, denIds) {   // equal-weight ratio of baskets, daily
  if (![...numIds, ...denIds].every(id => has(id))) return null;
  const base = S[numIds[0]], t = [], v = [];
  const b0 = Object.fromEntries([...numIds, ...denIds].map(id => [id, null]));
  for (let i = 0; i < base.t.length; i++) {
    const x = base.t[i]; const vals = {};
    let ok = true; for (const id of [...numIds, ...denIds]) { const a = asOf(S[id], x); if (!a || x - a.t > 5 * DAY) { ok = false; break; } vals[id] = a.v; }
    if (!ok) continue;
    for (const id in vals) if (b0[id] == null) b0[id] = vals[id];
    const num = numIds.reduce((m, id) => m + vals[id] / b0[id], 0) / numIds.length, den = denIds.reduce((m, id) => m + vals[id] / b0[id], 0) / denIds.length;
    t.push(x); v.push(num / den);
  }
  return { t, v, kind: 'price' };
}
function renderCopperGold(c) {
  if (!has('COPPER', 'GOLD', 'UST10Y')) return setEmpty(c, 'Waiting for data.');
  const r = combine(S.COPPER, S.GOLD, (a, b) => a / b * 1000, {}, 5 * DAY);
  drawPair(c, { name: 'Copper / gold ratio (×1000)', data: pts(r, state.from, state.to) }, { name: 'UST 10Y yield', data: pts(S.UST10Y, state.from, state.to) },
    { fmtA: v => fmtNum(v, 3), fmtB: v => fmtNum(v, 2) + '%', axisA: v => fmtNum(v, 2), axisB: v => fmtNum(v, 1) + '%' });
  setNote(c, 'Copper (industrial demand) relative to gold (safety) is a market-based read on growth; it has historically tracked the 10Y yield. A rising ratio with flat yields hints yields may follow, and vice versa.');
  setSource(c, srcOf(['COPPER', 'GOLD', 'UST10Y']) + '; ratio calculated');
}
// Design plan 11, chart 7 (owner's request, 7 Dec 2026): the S&P 500 and Nasdaq 100 funds against the long Treasury fund, each ratio set to
// 100 at the start of the range shown, with the change in each ratio over the last 1 and 3 months (21 and 63 trading days) in a small
// table under the chart. Adjusted closes, so dividends and coupon payouts are in both sides. The series only; no lead, no signal.
const SS_PAIRS = [['SPY', 'S&P 500 fund ÷ long Treasuries (SPY ÷ TLT)', 'SPY ÷ TLT'], ['QQQ', 'Nasdaq 100 fund ÷ long Treasuries (QQQ ÷ TLT)', 'QQQ ÷ TLT']];
function renderSsRatio(c) {
  const old = c.root.querySelector('.ss-tbl'); if (old) old.replaceChildren();
  const R = SS_PAIRS.filter(([a]) => has(a, 'TLT')).map(([a, name, short]) => ({ a, name, short, s: combine(S[a], S.TLT, (x, y) => x / y, {}, DAY) })).filter(r => r.s.t.length);
  if (!R.length) return setEmpty(c, 'The fund prices arrive with the next data refresh.');
  drawLines(c, R.map(r => { const p = pts(r.s, state.from, state.to), b = p.length ? p[0][1] : 1; return { name: r.name, data: p.map(([t, v]) => [t, v / b * 100]) }; }),
    { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0), hlines: [{ y: 100, label: '100 = start of range' }], endLabels: false });
  const ch = (s, k) => { const n = s.v.length - 1; return n >= k ? { v: (s.v[n] / s.v[n - k] - 1) * 100, from: s.t[n - k], to: s.t[n] } : null; };
  const rows = R.map(r => ({ ...r, m1: ch(r.s, 21), m3: ch(r.s, 63) }));
  let wrap = c.root.querySelector('.ss-tbl'); if (!wrap) { wrap = el('div', { class: 'table-wrap ss-tbl' }); c.root.insertBefore(wrap, c.noteEl); }
  const pc = x => x == null ? '–' : Math.abs(x.v) < 0.05 ? '0.0%' : pctF1(x.v);
  const cell = x => el('td', { class: 'num ' + (x == null || Math.abs(x.v) < 0.05 ? '' : x.v > 0 ? 'up' : 'dn'), text: pc(x), title: x ? `${nice(x.from)} to ${nice(x.to)}` : 'Not enough days yet' });
  wrap.append(el('table', { class: 'perf' }, el('thead', {}, el('tr', {}, el('th', { class: 'l', text: 'Ratio (latest close)' }), el('th', { text: '1 month' }), el('th', { text: '3 months' }))),
    el('tbody', {}, ...rows.map(r => el('tr', {}, el('td', { class: 'l', text: r.short }), cell(r.m1), cell(r.m3))))));
  const who = xs => { const v = xs.filter(Boolean).map(x => x.v); return !v.length ? 'no comparison is possible yet' : v.every(a => a >= 0.05) ? 'shares did better than long Treasuries'
    : v.every(a => a <= -0.05) ? 'long Treasuries did better than shares' : 'shares and long Treasuries were close or went different ways'; };
  const L = Math.max(...rows.map(r => r.s.t[r.s.t.length - 1])), late = rows.filter(r => r.s.t[r.s.t.length - 1] < L);
  setNote(c, `Over the last three months to ${nice(L)} ${who(rows.map(r => r.m3))} (${rows.map(r => `${r.short} ${pc(r.m3)}`).join(', ')}); over one month: ${rows.map(r => `${r.short} ${pc(r.m1)}`).join(', ')}`
    + (late.length ? ` (${late.map(r => `${r.short} to ${nice(r.s.t[r.s.t.length - 1])}`).join(', ')})` : '') + '.'
    + ' Each line is the fund’s price over the long Treasury fund’s (TLT, bonds of 20 years or more), both with dividends and coupon payouts reinvested (adjusted closes), set to 100 at the start of the range shown: a rising line means shares did better than long bonds, a falling one that long bonds did better. '
    + 'The table gives the change in each ratio over the last 21 and 63 trading days (hover for the dates). The series only: no lead or signal is read from it.');
  setSource(c, srcOf(['SPY', 'QQQ', 'TLT'].filter(id => has(id))) + '; ratios calculated');
}
function renderCycDef(c) {
  const r = ratioSeries(['XLY', 'XLI'], ['XLP', 'XLU']);
  if (!r || !has('SPX')) return setEmpty(c, 'Waiting for sector data (next daily run).');
  const p = pts(r, state.from, state.to); const b = p.length ? p[0][1] : 1;
  drawPair(c, { name: 'Cyclicals / defensives (= 100 at start)', data: p.map(([t, v]) => [t, v / b * 100]) }, { name: 'S&P 500', data: pts(S.SPX, state.from, state.to) },
    { fmtA: v => fmtNum(v, 1), fmtB: v => fmtNum(v, 0), axisA: v => fmtNum(v, 0), axisB: v => fmtNum(v, 0) });
  setNote(c, 'Equal-weight consumer discretionary and industrials versus consumer staples and utilities. Investors rotate into cyclicals when they expect growth to improve, so this ratio often turns before the economic data.');
  setSource(c, srcOf(['XLY', 'XLI', 'XLP', 'XLU', 'SPX']) + '; ratio calculated');
}

function buildRegime() {
  const g = $('#regGrid');
  makeCard(g, { key: 'quad', title: 'Growth × inflation quadrant', tall: true, source: 'FRED; growth and inflation composites', render: renderQuadPath });
  makeCard(g, { key: 'comp_gi', title: 'Growth and inflation composites', sub: 'Average z-score of the inputs below, each against all of its own history up to that month. 0 = normal.', source: 'FRED',
    render: c => { if (!has('REG_G', 'REG_I')) return setEmpty(c, NO_FRED);
      drawLines(c, [{ name: 'Growth', data: pts(S.REG_G, state.from, state.to), color: col(0) }, { name: 'Inflation', data: pts(S.REG_I, state.from, state.to), color: col(1) }],
        { fmt: zf, axisFmt: v => v.toFixed(1), zero: true, areas: recessionAreas(state.from, state.to) }); } });
  makeCard(g, { key: 'reg_odds', range: false, title: 'Regime odds', wide: true, source: 'Dashboard calculation from FRED', kw: ['transition', 'regime odds', 'how long do regimes last', 'what comes next', 'regime probability'],
    seg: { key: 'roView', options: [['next', 'What followed'], ['len', 'How long they lasted']] },
    seg2: { key: 'roFrom', select: true, label: 'Starting regime', options: ['1', '2', '3', '4'].map(n => [n, `From ${QUADS[n].name}`]) }, render: renderRegOdds });
  const hist = makeCard(g, { key: 'reghist', title: 'Regime history', wide: true, source: 'FRED, Yahoo Finance',
    seg: { key: 'regAsset', options: [['SPX', 'S&P 500'], ['NDX', 'Nasdaq'], ['TLT', 'Long UST'], ['GOLD', 'Gold'], ['COPPER', 'Copper'], ['DXY', 'USD']] }, render: renderRegimeHistory });
  makeCard(g, { key: 'regtable', range: false, title: 'What worked in each regime', wide: true, source: 'FRED, Yahoo Finance',
    sub: 'Annualised average monthly return by regime (local currency; ETFs include dividends). Hover a cell for details.',
    seg: { key: 'regLag', options: [['lag', 'Investable'], ['same', 'Same month']] }, render: renderRegimeTable });
  const t = cards.regtable, seg2 = el('div', { class: 'seg', role: 'group' });
  for (const [val, lab] of [['long', 'Since 1970s'], ['etf', 'Since 2005'], ['range', 'Date bar']]) {
    const b = el('button', { type: 'button', text: lab, class: state.regSpan === val ? 'on' : '' });
    b.addEventListener('click', () => { state.regSpan = val; seg2.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); t.render(); });
    seg2.append(b);
  }
  t.root.querySelector('.card-tools').prepend(seg2);
  t.root.querySelector('[title^="Focus"]').hidden = true; t.root.querySelector('[title^="Download chart as"]').hidden = true;
  g.append(el('h3', { class: 'section', text: 'Leading indicators: where growth is heading' }));
  makeCard(g, { key: 'lei', title: 'DIY leading index', wide: true, sub: 'US leading index built with the Conference Board method from free data: 6-month change and the share of components rising.', render: renderLEI });
  makeCard(g, { key: 'leidrv', title: 'What is driving the leading index', range: false, render: renderLEIDrivers });
  state.llShift = '0';
  makeCard(g, { key: 'leadlag', title: 'Leading index vs regime growth signal', seg: { key: 'llShift', options: [['0', 'As measured'], ['3', 'Lead +3m']] }, render: renderLeadLag });
  makeCard(g, { key: 'ism_main', title: 'ISM manufacturing PMI', wide: true, defaultRange: '10Y', render: renderIsmMain });
  makeCard(g, { key: 'ism_ip', title: 'ISM → factory output', defaultRange: '10Y', seg: { key: 'ismLeadIp', options: [['0', 'As measured'], ['2', 'Lead +2m']] }, render: renderIsmIp });
  makeCard(g, { key: 'ism_sv', title: 'ISM → services jobs', defaultRange: '10Y', seg: { key: 'ismLeadSv', options: [['0', 'As measured'], ['8', 'Lead +8m']] }, render: renderIsmSv });
  makeCard(g, { key: 'ism_rule', title: 'Does the ISM time the market?', range: false, render: renderIsmRule });
  makeCard(g, { key: 'bc_cn', title: 'China → US', defaultRange: '10Y', seg: { key: 'bcLeadCn', options: [['0', 'As measured'], ['2', 'Lead +2m']] }, render: renderBcCn });
  makeCard(g, { key: 'bc_all', title: 'Business confidence around the world', wide: true, defaultRange: '10Y', render: renderBcAll });
  makeCard(g, { key: 'bc_table', title: 'Where each economy stands', range: false, render: renderBcTable });
  makeCard(g, { key: 'bc_mkt', title: 'ISM vs markets', defaultRange: '10Y', seg: { key: 'bcMkt', options: [['spx', 'S&P 500'], ['copper', 'Copper'], ['klci', 'KLCI']] }, render: renderBcMkt });
  makeCard(g, { key: 'bc_my', title: 'US → Malaysia exports', defaultRange: '10Y', seg: { key: 'bcLeadMy', options: [['0', 'As measured'], ['3', 'Lead +3m']] }, render: renderBcMy });
  makeCard(g, { key: 'bc_ea', title: 'US → euro area', defaultRange: '10Y', seg: { key: 'bcLeadEa', options: [['0', 'As measured'], ['4', 'Lead +4m']] }, render: renderBcEa });
  for (const k of ['bc_table', 'ism_rule']) { const r = cards[k].root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
  makeCard(g, { key: 'cli', title: 'OECD leading indicators', wide: true, sub: 'Composite leading indicators for six economies: they tend to turn 6–9 months before activity. 100 = long-term trend.', render: renderCLI });
  makeCard(g, { key: 'cugold', title: 'Copper / gold ratio vs UST 10Y', render: renderCopperGold });
  makeCard(g, { key: 'cycdef', title: 'Cyclicals vs defensives', render: renderCycDef });
  makeCard(g, { key: 'ss_ratio', title: 'Shares vs long Treasuries', defaultRange: '3Y', render: renderSsRatio,   // Design plan 11, chart 7 (beside "Canary vs what it leads": leads.js adds it to the sub-tab after the canaries)
    kw: ['flight to safety', 'stocks vs bonds', 'spy tlt', 'qqq tlt', 'risk on risk off', 'equity bond ratio'] });
  g.append(el('h3', { class: 'section', text: 'Regime inputs and recession watch' }));
  const zcard = (key, title, prefix) => makeCard(g, { key, title, source: 'FRED', sub: 'z-scores against each input’s full history up to that month (capped at ±3). Grey = US recession.',
    render: c => { const ids = Object.keys(S).filter(k => k.startsWith(prefix)); if (!ids.length) return setEmpty(c, NO_FRED);
      drawLines(c, ids.map((id, i) => ({ name: S[id].label, data: pts(S[id], state.from, state.to), color: col(i) })),
        { fmt: zf, axisFmt: v => v.toFixed(1), zero: true, endLabels: false, areas: recessionAreas(state.from, state.to) }); } });
  void zcard;
  state.regSide = 'G';
  const sideSeg = { key: 'regSide', options: [['G', 'Growth'], ['I', 'Inflation']] };
  makeCard(g, { key: 'reg_contrib', title: 'What is driving the regime', wide: true, defaultRange: '5Y', seg: sideSeg, render: renderRegContrib });
  makeCard(g, { key: 'reg_now', range: false, title: 'Latest month: who added what', render: renderRegNow });
  makeCard(g, { key: 'zin', title: 'Input z-scores', defaultRange: '10Y', seg: sideSeg, source: 'FRED',
    render: c => { const side = state.regSide, prefix = side === 'G' ? 'RZG_' : 'RZI_', ids = Object.keys(S).filter(k => k.startsWith(prefix)); if (!ids.length) return setEmpty(c, NO_FRED);
      c.titleEl.textContent = side === 'G' ? 'Growth inputs (z-scores)' : 'Inflation inputs (z-scores)';
      c.subEl.textContent = 'Each input against its full history up to that month (capped at ±3). Grey = US recession.';
      drawLines(c, ids.map((id, i) => ({ name: S[id].label, data: pts(S[id], state.from, state.to), color: col(i) })),
        { fmt: zf, axisFmt: v => v.toFixed(1), zero: true, endLabels: false, areas: recessionAreas(state.from, state.to) }); } });
  // the Growth / Inflation switch is shared by both cards
  for (const key of ['reg_contrib', 'zin']) cards[key].root.querySelectorAll('.card-tools .seg button').forEach(btn => btn.addEventListener('click', () => {
    const other = key === 'reg_contrib' ? 'zin' : 'reg_contrib';
    cards[other].root.querySelectorAll('.card-tools .seg button').forEach(x => x.classList.toggle('on', x.textContent === btn.textContent)); cards[other].render(); }));
  makeCard(g, { key: 'sahm', title: 'Sahm rule recession indicator', source: 'FRED (SAHMREALTIME)',
    sub: '3-month average unemployment rate minus its low of the prior 12 months. 0.50pp or more has marked every US recession since 1970.',
    render: c => { if (!has('SAHM')) return setEmpty(c, NO_FRED);
      drawLines(c, [{ name: 'Sahm rule (real-time)', data: pts(S.SAHM, state.from, state.to) }],
        { fmt: v => fmtNum(v, 2) + 'pp', axisFmt: v => v.toFixed(2), hlines: [{ y: 0.5, label: 'trigger 0.50' }], areas: recessionAreas(state.from, state.to) }); } });
  makeCard(g, { key: 'recprob', title: 'Recession probability', source: 'FRED (T10Y3M, RECPROUSM156N); NY Fed model',
    sub: 'Yield-curve model: odds of recession 12 months ahead. Chauvet-Piger: odds the US is in recession now.',
    render: c => { const ids = ['REC_PROB_NYF', 'REC_PROB_CP'].filter(x => has(x)); if (!ids.length) return setEmpty(c, NO_FRED);
      const names = { REC_PROB_NYF: 'Yield curve, 12m ahead', REC_PROB_CP: 'Chauvet-Piger, now' };
      drawLines(c, ids.map((id, i) => ({ name: names[id], data: pts(S[id], state.from, state.to), color: col(i) })),
        { fmt: v => fmtNum(v, 0) + '%', axisFmt: v => v + '%', yExtra: { min: 0, max: 100, scale: false }, hlines: [{ y: 30, label: '30%' }], areas: recessionAreas(state.from, state.to) }); } });
  makeCard(g, { key: 'infl', title: 'US inflation', source: 'FRED (CPIAUCSL, CPILFESL, PCEPILFE)', sub: 'Year-on-year %, plus core CPI 3-month annualised for the latest trend.',
    seg: { key: 'inflMode', options: [['actual', 'Actual'], ['exp', 'Expectations']] },
    render: c => { const exp = state.inflMode === 'exp' && has('MICH', 'EXPINF1YR') ? ['CPI_YOY', 'MICH', 'EXPINF1YR', ...(has('BE5Y') ? ['BE5Y'] : [])] : null;
      const ids = (exp || ['CPI_YOY', 'CORE_CPI_YOY', 'CORE_PCE_YOY', 'CORE_CPI_3M']).filter(x => has(x)); if (!ids.length) return setEmpty(c, NO_FRED);
      drawLines(c, ids.map((id, i) => ({ name: S[id].label, data: pts(S[id], state.from, state.to), color: col(i) })),
        { fmt: v => fmtNum(v, 1) + '%', axisFmt: v => fmtNum(v, 1) + '%', hlines: [{ y: 2, label: '2% target' }] });
      c.subEl.textContent = exp ? 'What households (University of Michigan survey), a model of markets plus surveys (Cleveland Fed) and the bond market (5-year breakeven, daily) expect inflation to be, against actual CPI.' : 'Year-on-year %, plus core CPI 3-month annualised for the latest trend.';
      setSource(c, exp ? 'FRED (CPIAUCSL, MICH, EXPINF1YR, T5YIE)' : 'FRED (CPIAUCSL, CPILFESL, PCEPILFE)');
      if (state.inflMode === 'exp' && !exp) setNote(c, 'Expectations series arrive with the next daily run; showing actual inflation.');
      else if (exp) {   // the market's read against the surveys: the takeaway first
        const v = id => has(id) ? asOf(S[id], state.to) : null, cpi = v('CPI_YOY'), mi = v('MICH'), cf = v('EXPINF1YR'), be = v('BE5Y'), be1 = be ? asOf(S.BE5Y, addMonths(be.t, -1)) : null;
        setNote(c, (be ? `The bond market prices ${fmtNum(be.v, 2)}% a year over the next five years (5-year breakeven, ${nice(be.t)}${be1 ? `; ${sign(be.v - be1.v)}${fmtNum(Math.abs(be.v - be1.v) * 100, 0)}bp on the month` : ''}), against ${mi ? fmtNum(mi.v, 1) + '% from households' : '–'} and ${cf ? fmtNum(cf.v, 1) + '% from the Cleveland Fed model' : '–'} for the year ahead; CPI is ${cpi ? fmtNum(cpi.v, 1) + '%' : '–'}. ` : '')
          + 'Breakevens are the gap between ordinary and inflation-protected Treasury yields: the market’s own forecast, priced every day, though a small liquidity premium can pull them down in sell-offs. Households’ expectations usually run above both and swing with petrol prices. '
          + 'The 10-year breakeven and the 5y5y forward (long-run expectations) are on US → Rates & bonds.');
      } else setNote(c, ''); } });
  // owner's request, 11 Dec 2026, from an outside chart idea (rebuilt on public data under the rules for those): a release by component
  makeCard(g, { key: 'infl_parts', title: 'Inflation by component', wide: true, range: false, source: 'BLS (CPI, PPI) and BEA (PCE price index), via FRED',
    seg: { key: 'ipSrc', options: [['cpi', 'CPI'], ['pce', 'PCE'], ['ppi', 'PPI']] }, seg2: { key: 'ipView', options: [['core', 'Core'], ['fe', 'Food & energy'], ['all', 'All items'], ['int', 'Intermediate']] },
    kw: ['cpi components', 'pce components', 'inflation breakdown', 'cpi breakdown', 'core cpi components', 'what rose', 'what fell', 'month on month', 'supercore', 'used cars', 'airline fares', 'lodging',
      'ppi components', 'ppi breakdown', 'producer prices by component', 'final demand services', 'trade services', 'intermediate demand', 'portfolio management', 'ppi services'],
    render: renderInflParts });
  { const c = cards.infl_parts;   // the month shown: the latest release by default, back 24 months
    c.monthSel = el('select', { class: 'mini-select', 'aria-label': 'Month shown' });
    c.monthSel.addEventListener('change', () => { state.ipMonth = +c.monthSel.value; c.render(); });
    c.root.querySelector('.card-head').after(el('div', { class: 'pairsel' }, el('span', { class: 'muted small', text: 'Month' }), c.monthSel));
    c.root.querySelector('[title^="Focus"]').hidden = true; c.root.querySelector('[title^="Download chart as"]').hidden = true; }
  makeCard(g, { key: 'gdpnow', title: 'GDPNow vs reported GDP', source: 'FRED (GDPNOW, A191RL1Q225SBEA); Atlanta Fed',
    sub: 'Real GDP growth, quarter on quarter annualised, %. GDPNow is the Atlanta Fed’s running model estimate for the quarter, before the official number.',
    render: c => { if (!has('GDPNOW') && !has('RGDP_SAAR')) return setEmpty(c, NO_FRED);
      const L = []; if (has('RGDP_SAAR')) L.push({ name: 'Reported real GDP (BEA)', data: pts(S.RGDP_SAAR, state.from, state.to), color: col(0), extra: { step: 'end' } });
      if (has('GDPNOW')) L.push({ name: 'GDPNow estimate', data: pts(S.GDPNOW, state.from, state.to), color: col(1), extra: { step: 'end', lineStyle: { type: 'dashed', width: 2 } } });
      drawLines(c, L, { fmt: v => sign(v) + fmtNum(Math.abs(v), 1) + '%', axisFmt: v => fmtNum(v, 1) + '%', zero: true, areas: recessionAreas(state.from, state.to) });
      const g = has('GDPNOW') ? asOf(S.GDPNOW, state.to) : null, r = has('RGDP_SAAR') ? asOf(S.RGDP_SAAR, state.to) : null, q = t => `Q${Math.floor(new Date(t).getUTCMonth() / 3) + 1} ${new Date(t).getUTCFullYear()}`;
      setNote(c, [g ? `GDPNow for ${q(g.t)}: ${sign(g.v)}${fmtNum(Math.abs(g.v), 1)}%.` : '', r ? `Last reported (${q(r.t)}): ${sign(r.v)}${fmtNum(Math.abs(r.v), 1)}%.` : ''].join(' ')); } });
  makeCard(g, { key: 'claims', title: 'Initial jobless claims', source: 'FRED (ICSA)', sub: '4-week average, thousands. Weekly, the timeliest labour-market signal.',
    render: c => { if (!has('CLAIMS_4WK')) return setEmpty(c, NO_FRED);
      drawLines(c, [{ name: 'Initial claims, 4-week avg', data: pts(S.CLAIMS_4WK, state.from, state.to) }],
        { fmt: v => fmtNum(v, 0) + 'k', axisFmt: v => fmtNum(v, 0) + 'k', areas: recessionAreas(state.from, state.to) }); } });
}
// ---- Inflation by component (US → Inflation; card infl_parts, Dec 2026). One registry of lines: [label, index id, 12-month id].
// CPI: month-on-month from the seasonally adjusted index, 12 months from the unadjusted one (_NSA), as the BLS publishes them;
// PCE: both from BEA's seasonally adjusted index. Every change matches months by date, so a month never published (CPI, October
// 2025) leaves a gap, never a 2-month or 13-month change. The series ids and FRED codes are in pipeline/config.py.
// PPI (16 Dec 2026): as CPI, except that a line whose two ids are the same has no seasonally adjusted index (both changes unadjusted, tagged n.s.a.).
const IP_LINES = {
  cpi: {
    CPI: ['All items', 'CPI_NSA'], CORE_CPI: ['All items less food and energy', 'CORE_CPI_NSA'],
    CPI_SHELTER: ['Shelter', 'CPI_SHELTER_NSA'], CPIX_OER: ['Owners’ equivalent rent', 'CPIX_OER_NSA'], CPIX_RENT: ['Rent of primary residence', 'CPIX_RENT_NSA'],
    CPIX_LODGING: ['Lodging away from home', 'CPIX_LODGING_NSA'], CPIX_FURN: ['Household furnishings and operations', 'CPIX_FURN_NSA'],
    CPIX_APPAREL: ['Apparel', 'CPIX_APPAREL_NSA'], CPIX_NEWVEH: ['New vehicles', 'CPIX_NEWVEH_NSA'], CPIX_USEDVEH: ['Used cars and trucks', 'CPIX_USEDVEH_NSA'],
    CPIX_VEHREP: ['Motor vehicle maintenance and repair', 'CPIX_VEHREP_NSA'], CPIX_TRANSSVC: ['Transportation services', 'CPIX_TRANSSVC_NSA'],
    CPIX_AIRFARE: ['Airline fares', 'CPIX_AIRFARE_NSA'], CPIX_MEDICAL: ['Medical care', 'CPIX_MEDICAL_NSA'], CPIX_MEDSVC: ['Medical care services', 'CPIX_MEDSVC_NSA'],
    CPIX_MEDCOM: ['Medical care commodities', 'CPIX_MEDCOM_NSA'], CPIX_PROFSVC: ['Professional services (medical)', 'CPIX_PROFSVC_NSA'],
    CPIX_HOSP: ['Hospital and related services', 'CPIX_HOSP_NSA'], CPIX_RECR: ['Recreation', 'CPIX_RECR_NSA'], CPIX_EDUC: ['Education', 'CPIX_EDUC_NSA'],
    CPIX_COMM: ['Communication', 'CPIX_COMM_NSA'], CPIX_PERSCARE: ['Personal care', 'CPIX_PERSCARE_NSA'], CPIX_TOBACCO: ['Tobacco and smoking products', 'CPIX_TOBACCO_NSA'],
    CPIX_ALCOHOL: ['Alcoholic beverages', 'CPIX_ALCOHOL_NSA'], CPI_GOODS: ['Core goods (commodities less food and energy)', 'CPI_GOODS_NSA'],
    CPIX_CORESVC: ['Core services (services less energy services)', 'CPIX_CORESVC_NSA'],
    CPIX_FOOD: ['Food', 'CPIX_FOOD_NSA'], CPIX_FOODHOME: ['Food at home', 'CPIX_FOODHOME_NSA'], CPIX_FOODAWAY: ['Food away from home', 'CPIX_FOODAWAY_NSA'],
    CPIX_ENERGY: ['Energy', 'CPIX_ENERGY_NSA'], CPIX_MOTORFUEL: ['Motor fuel', 'CPIX_MOTORFUEL_NSA'], CPIX_GASOLINE: ['Gasoline (all types)', 'CPIX_GASOLINE_NSA'],
    CPIX_FUELOIL: ['Fuel oil and other fuels', 'CPIX_FUELOIL_NSA'], CPIX_ENERGYSVC: ['Energy services', 'CPIX_ENERGYSVC_NSA'], CPIX_ELEC: ['Electricity', 'CPIX_ELEC_NSA'],
    CPIX_GAS: ['Utility (piped) gas service', 'CPIX_GAS_NSA'],
  },
  pce: {
    PCE: ['PCE price index', 'PCE'], CORE_PCE: ['PCE less food and energy', 'CORE_PCE'], PCEX_GOODS: ['Goods', 'PCEX_GOODS'], PCEX_DUR: ['Durable goods', 'PCEX_DUR'],
    PCEX_NONDUR: ['Nondurable goods', 'PCEX_NONDUR'], PCEX_SVC: ['Services', 'PCEX_SVC'], PCEX_FOOD: ['Food', 'PCEX_FOOD'], PCEX_ENERGY: ['Energy goods and services', 'PCEX_ENERGY'],
    PCEX_SUPERCORE: ['Services excluding energy and housing', 'PCEX_SUPERCORE'], PCEX_XFEH: ['PCE excluding food, energy and housing', 'PCEX_XFEH'],
    PCEX_MKT: ['Market-based PCE', 'PCEX_MKT'], PCEX_MKTCORE: ['Market-based PCE excluding food and energy', 'PCEX_MKTCORE'],
  },
  ppi: {   // [row label, id of the unadjusted index]; a line whose two ids are the same has no seasonally adjusted index (the BLS does not adjust it)
    PPI_FD: ['Final demand', 'PPI_FD_NSA'], PPIX_GOODS: ['Final demand goods', 'PPIX_GOODS_NSA'], PPIX_FOODS: ['Final demand foods', 'PPIX_FOODS_NSA'],
    PPIX_ENERGY: ['Final demand energy', 'PPIX_ENERGY_NSA'], PPIX_COREGOODS: ['Goods less foods and energy', 'PPIX_COREGOODS_NSA'],
    PPIX_SVC: ['Final demand services', 'PPIX_SVC_NSA'], PPIX_TRADE: ['Trade services (wholesale and retail margins)', 'PPIX_TRADE_NSA'],
    PPIX_TRANSP: ['Transportation and warehousing services', 'PPIX_TRANSP_NSA'],
    PPIX_OTHSVC: ['Services less trade, transportation and warehousing', 'PPIX_OTHSVC_NSA'], PPIX_CONSTR: ['Final demand construction', 'PPIX_CONSTR'],
    PPI_FD_CORE: ['Final demand less foods and energy', 'PPI_FD_CORE_NSA'], PPIX_XFET: ['Final demand less foods, energy and trade services', 'PPIX_XFET_NSA'],
    PPI_FG: ['Finished goods', 'PPI_FG_NSA'], PPI_FG_CORE: ['Finished goods less foods and energy', 'PPI_FG_CORE_NSA'],
    PPIX_PC: ['Personal consumption', 'PPIX_PC_NSA'], PPIX_PCGOODS: ['Personal consumption goods', 'PPIX_PCGOODS_NSA'],
    PPIX_PCSVC: ['Personal consumption services', 'PPIX_PCSVC_NSA'], PPIX_EXPORTS: ['Exports', 'PPIX_EXPORTS_NSA'], PPIX_GOV: ['Government purchases', 'PPIX_GOV_NSA'],
    PPIX_CAPINV: ['Private capital investment', 'PPIX_CAPINV_NSA'], PPIX_CARS: ['Passenger cars', 'PPIX_CARS_NSA'],
    PPIX_LTRUCKS: ['Light motor trucks', 'PPIX_LTRUCKS_NSA'], PPIX_PHARMA: ['Pharmaceutical preparations', 'PPIX_PHARMA'],
    PPIX_COMPUTERS: ['Electronic computers and computer equipment', 'PPIX_COMPUTERS'], PPIX_AIRCRAFT: ['Aircraft', 'PPIX_AIRCRAFT_NSA'],
    PPIX_CIGS: ['Cigarettes', 'PPIX_CIGS'], PPIX_MACHWHL: ['Machinery and equipment wholesaling', 'PPIX_MACHWHL'],
    PPIX_FOODRET: ['Food and alcohol retailing', 'PPIX_FOODRET_NSA'], PPIX_AUTORET: ['Automobiles and parts retailing', 'PPIX_AUTORET_NSA'],
    PPIX_APPRET: ['Apparel, jewelry and footwear retailing', 'PPIX_APPRET_NSA'], PPIX_FUELRET: ['Fuels and lubricants retailing', 'PPIX_FUELRET_NSA'],
    PPIX_TRUCKFRT: ['Truck transportation of freight', 'PPIX_TRUCKFRT'], PPIX_AIRPASS: ['Airline passenger services', 'PPIX_AIRPASS_NSA'],
    PPIX_PORTFOLIO: ['Portfolio management', 'PPIX_PORTFOLIO'], PPIX_BROKERAGE: ['Securities brokerage, dealing and investment advice', 'PPIX_BROKERAGE'],
    PPIX_LOANS: ['Consumer loans (partial)', 'PPIX_LOANS_NSA'], PPIX_HEALTHINS: ['Health and medical insurance', 'PPIX_HEALTHINS_NSA'],
    PPIX_PHYSICIAN: ['Physician care', 'PPIX_PHYSICIAN_NSA'], PPIX_HOSPOUT: ['Hospital outpatient care', 'PPIX_HOSPOUT_NSA'],
    PPIX_HOSPIN: ['Hospital inpatient care', 'PPIX_HOSPIN_NSA'], PPIX_LODGING: ['Traveler accommodation services', 'PPIX_LODGING_NSA'],
    PPIX_VEG: ['Fresh and dry vegetables', 'PPIX_VEG_NSA'], PPIX_FRUIT: ['Fresh fruits and melons', 'PPIX_FRUIT_NSA'], PPIX_EGGS: ['Eggs for fresh use', 'PPIX_EGGS'],
    PPIX_BEEF: ['Beef and veal', 'PPIX_BEEF_NSA'], PPIX_PORK: ['Pork', 'PPIX_PORK_NSA'], PPIX_CHICKEN: ['Processed young chickens', 'PPIX_CHICKEN_NSA'],
    PPIX_DAIRY: ['Dairy products', 'PPIX_DAIRY'], PPIX_GRAINS: ['Grains', 'PPIX_GRAINS_NSA'], PPIX_COFFEE: ['Roasted coffee', 'PPIX_COFFEE'],
    PPIX_CONSFOOD: ['Finished consumer foods', 'PPIX_CONSFOOD_NSA'], PPIX_GASOLINE: ['Gasoline', 'PPIX_GASOLINE_NSA'],
    PPIX_DIESEL: ['No. 2 diesel fuel', 'PPIX_DIESEL_NSA'], PPIX_HEATOIL: ['Home heating oil and distillates', 'PPIX_HEATOIL_NSA'],
    PPIX_RESELEC: ['Residential electric power', 'PPIX_RESELEC_NSA'], PPIX_RESGAS: ['Residential natural gas', 'PPIX_RESGAS_NSA'],
    PPIX_LPG: ['Liquefied petroleum gas', 'PPIX_LPG'], PPIX_CONSENERGY: ['Finished consumer energy goods', 'PPIX_CONSENERGY_NSA'],
    PPI_INT: ['Processed goods for intermediate demand', 'PPI_INT_NSA'], PPIX_I_MFG: ['Materials and components for manufacturing', 'PPIX_I_MFG_NSA'],
    PPIX_I_CONSTR: ['Materials and components for construction', 'PPIX_I_CONSTR_NSA'], PPIX_I_FUELS: ['Processed fuels and lubricants', 'PPIX_I_FUELS_NSA'],
    PPIX_I_CONTAIN: ['Containers', 'PPIX_I_CONTAIN_NSA'], PPIX_I_SUPPLIES: ['Supplies', 'PPIX_I_SUPPLIES_NSA'],
    PPIX_I_UNPROC: ['Unprocessed goods for intermediate demand', 'PPIX_I_UNPROC_NSA'], PPIX_I_UFOOD: ['Unprocessed foodstuffs and feedstuffs', 'PPIX_I_UFOOD_NSA'],
    PPIX_I_UNONFOOD: ['Unprocessed nonfood materials except fuel', 'PPIX_I_UNONFOOD_NSA'], PPIX_I_UFUEL: ['Unprocessed fuel', 'PPIX_I_UFUEL_NSA'],
    PPIX_I_SVC: ['Services for intermediate demand', 'PPIX_I_SVC_NSA'], PPIX_I_TRADE: ['Trade services for intermediate demand', 'PPIX_I_TRADE_NSA'],
    PPIX_I_TRANSP: ['Transportation and warehousing for intermediate demand', 'PPIX_I_TRANSP_NSA'],
    PPIX_I_OTHSVC: ['Other services for intermediate demand', 'PPIX_I_OTHSVC_NSA'], PPIX_I_ST4: ['Stage 4 intermediate demand', 'PPIX_I_ST4_NSA'],
    PPIX_I_ST3: ['Stage 3 intermediate demand', 'PPIX_I_ST3_NSA'], PPIX_I_ST2: ['Stage 2 intermediate demand', 'PPIX_I_ST2_NSA'],
    PPIX_I_ST1: ['Stage 1 intermediate demand', 'PPIX_I_ST1_NSA'], PPIX_I_CORE: ['Processed materials less foods and energy', 'PPIX_I_CORE_NSA'],
    PPIX_I_FOODS: ['Processed foods and feeds', 'PPIX_I_FOODS_NSA'],
  },
};
const IP_CPI_CORE = ['CPI_SHELTER', 'CPIX_OER', 'CPIX_RENT', 'CPIX_LODGING', 'CPIX_FURN', 'CPIX_APPAREL', 'CPIX_NEWVEH', 'CPIX_USEDVEH', 'CPIX_VEHREP', 'CPIX_TRANSSVC', 'CPIX_AIRFARE',
  'CPIX_MEDICAL', 'CPIX_MEDSVC', 'CPIX_MEDCOM', 'CPIX_PROFSVC', 'CPIX_HOSP', 'CPIX_RECR', 'CPIX_EDUC', 'CPIX_COMM', 'CPIX_PERSCARE', 'CPIX_TOBACCO', 'CPIX_ALCOHOL', 'CPI_GOODS', 'CPIX_CORESVC'];
const IP_CPI_FE = ['CPIX_FOOD', 'CPIX_FOODHOME', 'CPIX_FOODAWAY', 'CPIX_ENERGY', 'CPIX_MOTORFUEL', 'CPIX_GASOLINE', 'CPIX_FUELOIL', 'CPIX_ENERGYSVC', 'CPIX_ELEC', 'CPIX_GAS'];
// each view: the aggregate (first row, bold), the main lines shown at rest (at most 15, so 16 rows with the aggregate; fallers stay in
// view because the set is fixed, not the top of a ranking) and every line "Show all" adds
const IP_VIEWS = {
  cpi: {
    core: { agg: 'CORE_CPI', name: 'Core CPI', main: ['CPI_SHELTER', 'CPIX_OER', 'CPIX_RENT', 'CPIX_LODGING', 'CPIX_FURN', 'CPIX_APPAREL', 'CPIX_NEWVEH', 'CPIX_USEDVEH', 'CPIX_TRANSSVC',
      'CPIX_AIRFARE', 'CPIX_MEDSVC', 'CPIX_MEDCOM', 'CPIX_RECR', 'CPIX_EDUC', 'CPIX_COMM'], all: IP_CPI_CORE },
    fe: { agg: 'CPI', name: 'CPI', main: IP_CPI_FE, all: IP_CPI_FE },
    all: { agg: 'CPI', name: 'CPI', main: ['CORE_CPI', 'CPIX_FOOD', 'CPIX_FOODHOME', 'CPIX_FOODAWAY', 'CPIX_ENERGY', 'CPIX_GASOLINE', 'CPIX_ENERGYSVC', 'CPI_SHELTER', 'CPIX_OER', 'CPIX_RENT',
      'CPIX_NEWVEH', 'CPIX_USEDVEH', 'CPIX_TRANSSVC', 'CPIX_MEDSVC', 'CPIX_APPAREL'], all: ['CORE_CPI', ...IP_CPI_CORE, ...IP_CPI_FE] },
  },
  pce: {
    core: { agg: 'CORE_PCE', name: 'Core PCE prices', main: ['PCEX_DUR', 'PCEX_SUPERCORE', 'PCEX_XFEH', 'PCEX_MKTCORE'] },
    fe: { agg: 'PCE', name: 'PCE prices', main: ['PCEX_FOOD', 'PCEX_ENERGY'] },
    all: { agg: 'PCE', name: 'PCE prices', main: ['CORE_PCE', 'PCEX_GOODS', 'PCEX_DUR', 'PCEX_NONDUR', 'PCEX_SVC', 'PCEX_FOOD', 'PCEX_ENERGY', 'PCEX_SUPERCORE', 'PCEX_XFEH', 'PCEX_MKT', 'PCEX_MKTCORE'] },
  },
  ppi: {
    core: { agg: 'PPI_FD_CORE', name: 'Core PPI', main: ['PPIX_COREGOODS', 'PPIX_SVC', 'PPIX_TRADE', 'PPIX_TRANSP', 'PPIX_OTHSVC', 'PPIX_XFET', 'PPIX_CARS', 'PPIX_LTRUCKS', 'PPIX_PHARMA', 'PPIX_AIRPASS', 'PPIX_TRUCKFRT', 'PPIX_PORTFOLIO', 'PPIX_PHYSICIAN', 'PPIX_HOSPOUT', 'PPIX_LODGING'],
      all: ['PPIX_COREGOODS', 'PPIX_SVC', 'PPIX_TRADE', 'PPIX_TRANSP', 'PPIX_OTHSVC', 'PPIX_XFET', 'PPIX_CARS', 'PPIX_LTRUCKS', 'PPIX_PHARMA', 'PPIX_AIRPASS', 'PPIX_TRUCKFRT', 'PPIX_PORTFOLIO', 'PPIX_PHYSICIAN', 'PPIX_HOSPOUT', 'PPIX_LODGING', 'PPIX_CONSTR', 'PPIX_COMPUTERS', 'PPIX_AIRCRAFT', 'PPIX_CIGS', 'PPIX_MACHWHL', 'PPIX_FOODRET', 'PPIX_AUTORET', 'PPIX_APPRET', 'PPIX_FUELRET', 'PPIX_BROKERAGE', 'PPIX_LOANS', 'PPIX_HEALTHINS', 'PPIX_HOSPIN'] },
    fe: { agg: 'PPI_FD', name: 'PPI final demand', main: ['PPIX_FOODS', 'PPIX_ENERGY', 'PPIX_VEG', 'PPIX_FRUIT', 'PPIX_EGGS', 'PPIX_BEEF', 'PPIX_PORK', 'PPIX_CHICKEN', 'PPIX_DAIRY', 'PPIX_GRAINS', 'PPIX_GASOLINE', 'PPIX_DIESEL', 'PPIX_HEATOIL', 'PPIX_RESELEC', 'PPIX_RESGAS'],
      all: ['PPIX_FOODS', 'PPIX_ENERGY', 'PPIX_VEG', 'PPIX_FRUIT', 'PPIX_EGGS', 'PPIX_BEEF', 'PPIX_PORK', 'PPIX_CHICKEN', 'PPIX_DAIRY', 'PPIX_GRAINS', 'PPIX_GASOLINE', 'PPIX_DIESEL', 'PPIX_HEATOIL', 'PPIX_RESELEC', 'PPIX_RESGAS', 'PPIX_COFFEE', 'PPIX_CONSFOOD', 'PPIX_LPG', 'PPIX_CONSENERGY'] },
    all: { agg: 'PPI_FD', name: 'PPI final demand', main: ['PPIX_GOODS', 'PPIX_FOODS', 'PPIX_ENERGY', 'PPIX_COREGOODS', 'PPIX_SVC', 'PPIX_TRADE', 'PPIX_TRANSP', 'PPIX_OTHSVC', 'PPIX_CONSTR', 'PPI_FD_CORE', 'PPIX_XFET', 'PPIX_PC', 'PPIX_PCGOODS', 'PPIX_PCSVC', 'PPI_FG'],
      all: ['PPIX_GOODS', 'PPIX_FOODS', 'PPIX_ENERGY', 'PPIX_COREGOODS', 'PPIX_SVC', 'PPIX_TRADE', 'PPIX_TRANSP', 'PPIX_OTHSVC', 'PPIX_CONSTR', 'PPI_FD_CORE', 'PPIX_XFET', 'PPIX_PC', 'PPIX_PCGOODS', 'PPIX_PCSVC', 'PPI_FG', 'PPI_FG_CORE', 'PPIX_EXPORTS', 'PPIX_GOV', 'PPIX_CAPINV'] },
    int: { agg: 'PPI_FD', name: 'PPI final demand', main: ['PPI_INT', 'PPIX_I_MFG', 'PPIX_I_CONSTR', 'PPIX_I_FUELS', 'PPIX_I_UNPROC', 'PPIX_I_UFOOD', 'PPIX_I_UNONFOOD', 'PPIX_I_UFUEL', 'PPIX_I_SVC', 'PPIX_I_TRADE', 'PPIX_I_TRANSP', 'PPIX_I_ST4', 'PPIX_I_ST3', 'PPIX_I_ST2', 'PPIX_I_ST1'],
      all: ['PPI_INT', 'PPIX_I_MFG', 'PPIX_I_CONSTR', 'PPIX_I_FUELS', 'PPIX_I_UNPROC', 'PPIX_I_UFOOD', 'PPIX_I_UNONFOOD', 'PPIX_I_UFUEL', 'PPIX_I_SVC', 'PPIX_I_TRADE', 'PPIX_I_TRANSP', 'PPIX_I_ST4', 'PPIX_I_ST3', 'PPIX_I_ST2', 'PPIX_I_ST1', 'PPIX_I_OTHSVC', 'PPIX_I_CONTAIN', 'PPIX_I_SUPPLIES', 'PPIX_I_CORE', 'PPIX_I_FOODS'] },
  },
};
const IP_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ipLong = t => { const d = new Date(t); return `${IP_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const ipMon = (t, k) => { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + k, 1); };
const ipPc = (v, d = 2) => { if (v == null) return '–'; const x = Math.round(Math.abs(v) * 10 ** d) / 10 ** d; return (x ? sign(v) : '') + fmtNum(x, d) + '%'; };
const ipSg = v => v == null ? 0 : Math.sign(Math.round(v * 100));   // rose, fell or unchanged, as the figure shown (two decimals)
state.ipSrc = 'cpi'; state.ipView = 'core'; state.ipMonth = 0;   // ipMonth: months back from the view's latest reading (the "Month" choice)
const ipOpen = new Set();   // views whose "Show all" is open, for this visit
function ipVal(id, t) {   // the index for the month starting t, or null when that month has no reading
  const s = S[id]; if (!s || !s.t.length) return null;
  const i = idxLE(s, t); return i >= 0 && s.t[i] === t ? s.v[i] : null;
}
function ipWhy(id, t) {   // why a month has no reading
  const s = S_RAW[id]; if (!s || !s.t.length) return 'This series has not arrived yet';
  return t > s.t[s.t.length - 1] ? `${ipLong(t)} is not out yet` : t < s.t[0] ? `No reading before ${ipLong(s.t[0])} on this card` : `No reading for ${ipLong(t)}: the month was never published`;
}
function ipChg(a, b, ta, tb) {   // % change from month tb to month ta of series a (ta) and b (tb), with the reason when it cannot be worked out
  const x = ipVal(a, ta), y = ipVal(b, tb);
  if (x == null) return { v: null, why: ipWhy(a, ta) };
  if (y == null) return { v: null, why: ipWhy(b, tb) + ', so there is no change from it' };
  return { v: (x / y - 1) * 100 };
}
function ipNext(src) {   // the next release in the dashboard's calendar, or null
  if (!CAL || !CAL.events) return null;
  const re = src === 'cpi' ? /^(Core )?CPI\b/ : src === 'ppi' ? /\bPPI\b/ : /\bPCE\b/, today = sgToday();
  const e = CAL.events.filter(e => e.region === 'US' && re.test(e.name) && !e.actual && calSpan(e)[1] >= today).sort((p, q) => calSpan(p)[0] - calSpan(q)[0])[0];
  if (!e) return null;
  const [a, b] = calSpan(e), A = new Date(a), B = new Date(b);
  return a === b ? nice(a) : A.getUTCMonth() === B.getUTCMonth() ? `due ${A.getUTCDate()}–${nice(b)}` : `due ${nice(a)} – ${nice(b)}`;
}
function renderInflParts(c) {
  { // "Intermediate" is a PPI view only: hidden for CPI and PCE, which fall back to All items
    const vb = [...c.seg2El.querySelectorAll('button')], vk = c.seg2.options.map(o => o[0]);
    if (state.ipSrc !== 'ppi' && state.ipView === 'int') { state.ipView = 'all'; vb.forEach((x, i) => x.classList.toggle('on', vk[i] === 'all')); }
    vb[vk.indexOf('int')].hidden = state.ipSrc !== 'ppi'; }
  const src = state.ipSrc, V = IP_VIEWS[src][state.ipView], L = IP_LINES[src], aggS = S[V.agg];
  if (!aggS || !aggS.t.length) return setEmpty(c, NO_FRED);
  const b = htmlBody(c);
  // the "Month" choice: the aggregate's own readings over the last 24 months
  const last = aggS.t[aggS.t.length - 1], months = [];
  for (let k = 0; k <= 24; k++) { const t = ipMon(last, -k); if (ipVal(V.agg, t) != null) months.push([k, t]); }
  if (!months.some(([k]) => k === state.ipMonth)) state.ipMonth = 0;
  c.monthSel.replaceChildren(...months.map(([k, t]) => el('option', { value: String(k), text: monthLab(t) + (k ? '' : ' (latest)') })));
  c.monthSel.value = String(state.ipMonth);
  const M = ipMon(last, -state.ipMonth), P = ipMon(M, -1), P2 = ipMon(M, -2), Y = ipMon(M, -12);
  const nsa = id => L[id][1];   // the unadjusted index (for PCE the same id: BEA publishes adjusted only)
  // a PPI row is read from its adjusted index when that index has all three months the row needs; otherwise (the BLS does not adjust
  // the line, or has stopped adjusting it) both month-on-month figures come from the unadjusted index and the row is tagged n.s.a.
  const adjOk = id => [M, P, P2].every(t => ipVal(id, t) != null);
  const nsaOnly = id => src === 'ppi' && (L[id][1] === id || !adjOk(id));
  const mmId = id => nsaOnly(id) ? L[id][1] : id;
  const NSA_WHY = 'The BLS publishes no seasonally adjusted index for this line for the months shown: both changes are from the unadjusted index';
  const srcOf = id => (S_RAW[id] || {}).source || 'the unadjusted index';
  const labTip = id => src === 'pce' ? `Month-on-month from ${S_RAW[id].source}, seasonally adjusted`
    : nsaOnly(id) ? `Month-on-month and 12 months from ${srcOf(nsa(id))}, not seasonally adjusted: the BLS publishes no seasonally adjusted index for this line for the months shown`
    : `Month-on-month from ${S_RAW[id].source}, seasonally adjusted; 12 months from ${srcOf(nsa(id))}, not seasonally adjusted`;
  const row = id => { const m = mmId(id); return { id, label: L[id][0], now: ipChg(m, m, M, P), prev: ipChg(m, m, P, P2), yr: ipChg(nsa(id), nsa(id), M, Y) }; };
  const open = ipOpen.has(src + state.ipView), extra = (V.all || V.main).filter(id => !V.main.includes(id));
  const have = id => S_RAW[id] || (src === 'ppi' && S_RAW[L[id][1]]);   // a PPI row stays when only its unadjusted index has arrived
  const agg = row(V.agg), lines = (open ? [...V.main, ...extra] : V.main).filter(have).map(row);
  const scaleRows = [agg, ...(V.all || V.main).filter(have).map(row)];   // one scale for the whole view, so "Show all" does not rescale
  const byNow = (p, q) => (q.now.v == null ? -Infinity : q.now.v) - (p.now.v == null ? -Infinity : p.now.v);
  lines.sort(byNow);
  let lo = 0, hi = 0; for (const r of scaleRows) for (const v of [r.now.v, r.prev.v]) if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const span = hi - lo || 1, pos = v => (v - lo) / span * 100, z = pos(0);
  const mShort = t => MONTHS[new Date(t).getUTCMonth()];
  const bar = r => {
    const cell = el('div', { class: 'ip-bar' }, el('span', { class: 'ip-z', style: `left:${z}%` }));
    if (r.now.v != null) cell.append(el('span', { class: 'ip-b ' + (ipSg(r.now.v) >= 0 ? 'up' : 'dn'), style: `left:${Math.min(z, pos(r.now.v))}%;width:${Math.abs(pos(r.now.v) - z)}%` }));
    if (r.prev.v != null) cell.append(el('span', { class: 'ip-p', style: `left:${pos(r.prev.v)}%` }));
    cell.title = `${monthLab(M)}: ${r.now.v == null ? r.now.why : ipPc(r.now.v)} (bar) · ${monthLab(P)}: ${r.prev.v == null ? r.prev.why : ipPc(r.prev.v)} (diamond)`;
    return cell;
  };
  const num = (x, d) => el('td', { text: ipPc(x.v, d), title: x.v == null ? x.why : '' });
  const tr = (r, cls) => el('tr', { class: 'row' + (cls ? ' ' + cls : '') },
    el('td', { class: 'l', title: labTip(r.id) }, r.label, ...(nsaOnly(r.id) ? [' ', el('span', { class: 'ip-nsa', text: 'n.s.a.', title: NSA_WHY })] : [])),
    el('td', { class: 'ip-barc' }, bar(r)), num(r.now, 2), num(r.prev, 2), num(r.yr, 1));
  const tbl = el('table', { class: 'perf ip-tbl' }), tb = el('tbody');
  const mmAdj = src === 'cpi' ? ', seasonally adjusted' : src === 'ppi' ? ', seasonally adjusted where the BLS adjusts the line' : '';
  tbl.append(el('thead', {}, el('tr', {}, el('th', { class: 'l', text: 'Component' }),
    el('th', { class: 'ip-barh', title: `Bar: ${monthLab(M)} month on month. Diamond: ${monthLab(P)}. One scale for the whole view.` }, el('span', { class: 'ip-key up' }), ` ${mShort(M)} `, el('span', { class: 'ip-key p' }), ` ${mShort(P)}`),
    el('th', { text: `${mShort(M)} m/m`, title: `${monthLab(M)} against ${monthLab(P)}, %` + mmAdj }),
    el('th', { text: `${mShort(P)} m/m`, title: `${monthLab(P)} against ${monthLab(P2)}, %` + mmAdj }),
    el('th', { text: '12 months', title: `${monthLab(M)} against ${monthLab(Y)}, %` + (src !== 'pce' ? ', not seasonally adjusted' : '') }))));
  tb.append(tr(agg, 'ip-agg')); lines.forEach(r => tb.append(tr(r)));
  if (extra.length) tb.append(el('tr', { class: 'grp cap-row' }, el('td', { colspan: 5 }, el('button', { type: 'button', class: 'ghost more-btn',
    text: open ? `Show the main ${V.main.length + 1}` : `Show all ${V.main.length + extra.length + 1}`,
    onclick: () => { if (open) ipOpen.delete(src + state.ipView); else ipOpen.add(src + state.ipView); c.render(); } }))));
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl));
  // the takeaway, worked out from the rows shown
  const up = lines.filter(r => ipSg(r.now.v) > 0), dn = lines.filter(r => ipSg(r.now.v) < 0), none = lines.filter(r => r.now.v == null).length, flat = lines.length - up.length - dn.length - none, lc = s => /^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;
  const top = up[0], bot = dn[dn.length - 1], mon = t => IP_MONTHS[new Date(t).getUTCMonth()];
  const verb = v => ipSg(v) > 0 ? `rose ${ipPc(v).slice(1)}` : ipSg(v) < 0 ? `fell ${ipPc(v).slice(1)}` : 'was unchanged';
  let lead = agg.now.v == null ? `${V.name}: no month-on-month change for ${ipLong(M)} (${lc(agg.now.why)}).`
    : `${V.name} ${verb(agg.now.v)} in ${mon(M)}` + (agg.prev.v != null ? ` after ${ipPc(agg.prev.v)} in ${mon(P)}` : '') + (agg.yr.v != null ? ` (${ipPc(agg.yr.v, 1)} on a year)` : '') + '.';
  const nOf = n => n || 'none';
  if (lines.length > none) lead = lead.slice(0, -1) + `; of the ${lines.length - none} lines shown${none ? ' with a figure' : ''} ${nOf(up.length)} rose` + (flat ? `, ${nOf(dn.length)} fell and ${flat} ${flat === 1 ? 'was' : 'were'} unchanged` : ` and ${nOf(dn.length)} fell`)
    + (top ? `, the largest rise ${lc(top.label)} at ${ipPc(top.now.v)}` : '') + (bot ? `, the largest fall ${lc(bot.label)} at ${ipPc(bot.now.v)}` : '') + '.';
  const gaps = [], gapT = []; for (let t = ipMon(last, -36); t < last; t = ipMon(t, 1)) if (ipVal(V.agg, t) == null) { gaps.push(ipLong(t)); gapT.push(t); }
  const gapHave = (V.all || V.main).filter(id => S_RAW[id] && gapT.some(t => ipVal(id, t) != null)).map(id => lc(L[id][0]));   // lines the BLS did publish for such a month
  const how = src === 'cpi'
    ? 'Bars show each line’s change on the month shown and the diamond the month before, on one scale for the whole view; rises and falls are drawn in two colours, and neither is good or bad in itself. '
      + 'Month-on-month changes are from the seasonally adjusted index and the 12-month change from the unadjusted index, as the BLS publishes them. '
      + 'Lines overlap (shelter holds rent and owners’ equivalent rent, energy holds motor fuel and energy services, medical care holds its services and commodities), so they do not add up to the total. '
      + (gaps.length ? `All-items CPI for ${gaps.join(', ')} was never published${gapHave.length ? ` (a few lines have a reading for it: ${gapHave.join(', ')})` : ''}: a change against a month with no reading is left blank, never taken over two months or thirteen. ` : '')
      + 'Not on FRED, so not shown: motor vehicle insurance, prescription drugs, physicians’ services, dental services, hospital services at item level and fuel oil at item level. '
      + 'The main lines show at rest; “Show all” adds the rest. Each change is worked out from the published index to two decimals; the BLS rounds its own to one.'
    : src === 'ppi'
    ? 'Bars show each line’s change on the month shown and the diamond the month before, on one scale for the whole view; rises and falls are drawn in two colours, and neither is good or bad in itself. '
      + 'PPI final demand is what US producers receive for goods, services and construction sold to households, business investment, government and export. '
      + 'Trade services measure the margins of wholesalers and retailers, not the prices on the shelf, and swing from month to month. '
      + 'Month-on-month changes are from the seasonally adjusted index where the BLS publishes one; the lines it does not adjust are tagged “n.s.a.” and use the unadjusted index. '
      + 'The 12-month change is from the unadjusted index, as the BLS publishes it. '
      + 'Lines overlap (goods holds foods, energy and the rest; services holds trade, transportation and warehousing and the rest), so they do not add up to the total. '
      + (state.ipView === 'int' ? 'Intermediate demand is what businesses sell to one another, by type (processed goods, unprocessed goods, services) and by stage of production (stage 4 sells to final demand, stage 1 is the furthest back). It is not part of final demand, which is the first row for comparison. ' : '')
      + (gaps.length ? `${V.name} for ${gaps.join(', ')} was never published${gapHave.length ? ` (a few lines have a reading for it: ${gapHave.join(', ')})` : ''}: a change against a month with no reading is left blank, never taken over two months or thirteen. ` : '')
      + 'The BLS publishes several thousand PPI lines; this card shows the main groupings and a fixed selection of the lines in its release tables. The main lines show at rest; “Show all” adds the rest. '
      + 'The BLS revises each PPI figure once, four months after it is first published, so recent months can change. Each change is worked out from the published index to two decimals; the BLS rounds its own to one. '
      + 'Whether producer prices lead consumer prices is on Inflation pipeline → Producer vs consumer prices.'
    : 'Bars show each line’s change on the month shown and the diamond the month before, on one scale for the whole view; rises and falls are drawn in two colours, and neither is good or bad in itself. '
      + 'BEA publishes the PCE price indexes seasonally adjusted only, so both the month-on-month and the 12-month change are from the adjusted index. '
      + 'Lines overlap (goods holds durable and nondurable goods, food and part of energy), so they do not add up to the total. Market-based PCE leaves out prices BEA imputes. '
      + 'BEA’s detailed categories (housing, health care, motor vehicles and others) are not on FRED, so they are not shown. PCE usually comes out a few weeks after CPI for the same month.';
  setNote(c, lead + ' ' + how);
  const nx = ipNext(src), part = (s, t) => `${s.toUpperCase()} for ${monthLab(t)}`;
  const parts = ['cpi', 'pce', 'ppi'].map(s => { if (s === src) return part(s, M);   // the source shown at the month shown, the other two at their latest
    const oS = S_RAW[IP_VIEWS[s].all.agg]; return oS && oS.t.length ? part(s, oS.t[oS.t.length - 1]) : null; });
  c.subEl.textContent = parts.filter(Boolean).join(' · ') + (nx ? ` · next ${src.toUpperCase()} ${nx}` : '')
    + '. Month on month, %; the diamond is the month before.';
  c.csv = [['Component', `${monthLab(M)} m/m %`, `${monthLab(P)} m/m %`, `12 months to ${monthLab(M)} %`],
    ...[agg, ...lines].map(r => [r.label + (nsaOnly(r.id) ? ' (not seasonally adjusted)' : ''), r.now.v == null ? '' : +r.now.v.toFixed(2), r.prev.v == null ? '' : +r.prev.v.toFixed(2), r.yr.v == null ? '' : +r.yr.v.toFixed(1)]),
    [], [src === 'cpi' ? 'Month on month from the seasonally adjusted index; 12 months from the unadjusted index (BLS).'
      : src === 'ppi' ? 'Month on month from the seasonally adjusted index where the BLS adjusts the line, otherwise from the unadjusted index; 12 months from the unadjusted index, not seasonally adjusted (BLS).'
      : 'Both from the seasonally adjusted index (BEA).']];
  c.lastRange = [state.from, M];   // "Data to" is the month shown: every series is dated up to it
}
// ---- contributions to regime momentum: each input's share of the 6-month change in its composite
// composite = average of input z-scores, so input k adds (3m avg z_k now − 3m avg z_k 6 months ago) / number of inputs
function regContrib(side) {
  const prefix = side === 'G' ? 'RZG_' : 'RZI_', mom = side === 'G' ? S.REG_GM : S.REG_IM;
  const ids = Object.keys(S).filter(k => k.startsWith(prefix)); if (!ids.length || !mom) return null;
  const maps = ids.map(id => new Map(S[id].t.map((t, i) => [t, S[id].v[i]])));
  // exact split: the composite each month is the average of the inputs that reported that month,
  // so input k's share of month m is z_k(m) / n(m); momentum = 3m average now − 3m average 6 months earlier
  // (months where too few inputs reported are skipped, exactly as the model does, so offsets count reported months)
  const nOf = t => maps.filter(m => m.has(t)).length, need = Math.max(2, ids.length - 2);
  const months = [...new Set(maps.flatMap(m => [...m.keys()]))].sort((a, b) => a - b).filter(t => nOf(t) >= need);
  const pos = new Map(months.map((t, i) => [t, i]));
  const share = (m, t) => { const v = m.get(t); return v != null ? v / nOf(t) : 0; };
  const out = { t: [], ids, parts: ids.map(() => []), total: [] };
  for (let i = 0; i < mom.t.length; i++) {
    const t = mom.t[i], q = pos.get(t); if (q == null || q < 8) continue;
    out.t.push(t); out.total.push(mom.v[i]);
    maps.forEach((m, k) => { let x = 0; for (let j = 0; j < 3; j++) x += share(m, months[q - j]) - share(m, months[q - 6 - j]); out.parts[k].push(x / 3); });
  }
  return out;
}
const regShort = id => S[id].label.replace(/ \(3m avg\)| \(inverted\)/g, '').replace('Chicago Fed activity index', 'Chicago Fed activity');
function renderRegContrib(c) {
  const side = state.regSide, r = regContrib(side);
  if (!r) return setEmpty(c, NO_FRED);
  c.titleEl.textContent = side === 'G' ? 'What is driving growth momentum' : 'What is driving inflation momentum';
  c.subEl.textContent = `Each bar splits the regime's ${side === 'G' ? 'growth' : 'inflation'} momentum (the 6-month change in the composite) into what each input added. Above zero pushes towards ${side === 'G' ? 'growth ↑' : 'inflation ↑'}; the line is the total.`;
  const keep = r.t.map((t, i) => t >= state.from && t <= state.to ? i : -1).filter(i => i >= 0);
  const o = baseOpt(); o.legend.show = true;
  const names = r.ids.map(regShort).concat([side === 'G' ? 'Growth momentum (total)' : 'Inflation momentum (total)']);
  o.grid.top = 12 + 22 * legendRows(c, names);
  o.xAxis = timeAxis(); o.yAxis = valAxis(v => v.toFixed(1));
  o.tooltip.formatter = tipFormatter(v => zf(v));
  o.series = r.ids.map((id, k) => ({ name: regShort(id), type: 'bar', stack: 'c', barMaxWidth: 14, itemStyle: { color: col(k) }, emphasis: { disabled: true },
    data: keep.map(i => [r.t[i], +r.parts[k][i].toFixed(3)]) }));
  o.series.push(line(names[names.length - 1], keep.map(i => [r.t[i], r.total[i]]), tok('--ink'), { z: 5, lineStyle: { width: 2, color: tok('--ink') } }));
  o.series[0].markLine = zeroLine();
  setZoomable(c, o);
  c.csv = [['Month', ...names], ...keep.map(i => [iso(r.t[i]), ...r.parts.map(p => p[i].toFixed(3)), r.total[i].toFixed(3)])];
  const i = r.t.length - 1, top = r.ids.map((id, k) => [regShort(id), r.parts[k][i]]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
  setNote(c, `Latest (${monthLab(r.t[i])} data): ${side === 'G' ? 'growth' : 'inflation'} momentum ${zf(r.total[i])}; the biggest single push came from ${top[0]} (${zf(top[1])}). The bars add up to the total line.`);
  setSource(c, 'Dashboard calculation from FRED (CFNAI, INDPRO, PAYEMS, RRSFS, ICSA, CPIAUCSL, CPILFESL, PCEPILFE)');
}
function renderRegNow(c) {
  const g = regContrib('G'), f = regContrib('I');
  if (!g || !f) return setEmpty(c, NO_FRED);
  const rows = [];
  for (const [r, side] of [[g, 'Growth'], [f, 'Inflation']]) { const i = r.t.length - 1;
    r.ids.forEach((id, k) => rows.push({ name: `${side}: ${regShort(id)}`, v: r.parts[k][i], side })); }
  const view = rows.slice().reverse();
  const o = baseOpt(); o.legend.show = false;
  o.grid = { left: 8, right: 54, top: 8, bottom: 8, containLabel: true };
  o.xAxis = { type: 'value', axisLabel: { color: tok('--muted'), fontSize: 11, formatter: v => v.toFixed(2) }, splitLine: { lineStyle: { color: tok('--grid') } } };
  o.yAxis = { type: 'category', data: view.map(r => r.name), axisLabel: { color: tok('--ink-2'), fontSize: 11 }, axisLine: { show: false }, axisTick: { show: false } };
  o.tooltip = { ...o.tooltip, trigger: 'item', formatter: p => `<b>${zf(p.value)}</b> ${esc(view[p.dataIndex].name)}` };
  o.series = [{ type: 'bar', barWidth: '60%', data: view.map(r => ({ value: +r.v.toFixed(3), itemStyle: { color: r.v >= 0 ? tok('--pos') : tok('--neg'), borderRadius: r.v >= 0 ? [0, 3, 3, 0] : [3, 0, 0, 3] } })),
    label: { show: true, position: 'right', fontSize: 11, color: tok('--ink-2'), formatter: p => zf(p.value) } }];
  const ch = inst(c); ch.setOption(o, true);
  const gi = g.t.length - 1, fi = f.t.length - 1;
  c.subEl.textContent = `${monthLab(g.t[gi])} data. Contribution of each input to the 6-month momentum: growth ${zf(g.total[gi])}, inflation ${zf(f.total[fi])}.`;
  c.csv = [['Input', 'Contribution'], ...rows.map(r => [r.name, r.v.toFixed(3)])];
  setNote(c, `Blue pushes the score up, red pulls it down. The regime is ${QUADS[asOf(S.REG_QUAD, state.to).v].name}: growth momentum ${g.total[gi] >= 0 ? 'positive' : 'negative'}, inflation momentum ${f.total[fi] >= 0 ? 'positive' : 'negative'}.`);
  setSource(c, 'Dashboard calculation from FRED');
}
function bcTiles() {   // business-cycle tiles show only on their sub-tab; the regime tiles everywhere else
  const box = $('#regKpis'), sub = (SUBTABS.regime[state.sub.regime || 0] || [])[0], onBc = sub === 'Global business cycle' || sub === 'US ISM';
  box.querySelectorAll('.kpi').forEach(k => k.hidden = onBc);
  for (const [l, v, d, f] of (sub === 'US ISM' ? ismKpis() : sub === 'Global business cycle' ? bcKpis() : [])) box.append(el('div', { class: 'kpi', hidden: !onBc }, el('div', { class: 'k-label', text: l }), el('div', { class: 'k-value', text: v }), el('div', { class: 'k-delta', text: d }), el('div', { class: 'k-asof', text: f })));
}
function renderRegime() {
  regimeKpis(); bcTiles();
  renderMethodPanel();
  renderPanel('regime');
}

// ------------------------------------------------------------------ FIXED INCOME
const CURVES = {};
const CURVE_KEYS = [['US', 'US'], ['US_REAL', 'US real'], ['JP', 'Japan'], ['EA', 'Euro AAA']];
state.fiMkt = 'US'; state.fiSlope = 'US'; state.fiDiff = 'JP'; state.fiHedge = 'usd';
function curveAt(key, t) {
  const c = CURVES[key]; if (!c) return null;
  const i = idxLE(c, t); return i < 0 ? null : { t: c.t[i], y: c.y[i] };
}
const curveCache = new Map();
function curveSeries(key, years, meta = {}) {   // one tenor of a curve as a normal series
  const ck = key + '|' + years; if (curveCache.has(ck)) return curveCache.get(ck);
  const c = CURVES[key]; if (!c) return null;
  const j = c.tenors.findIndex(x => Math.abs(x - years) < 1e-6); if (j < 0) return null;
  const t = [], v = [];
  for (let i = 0; i < c.t.length; i++) if (c.y[i][j] != null) { t.push(c.t[i]); v.push(c.y[i][j]); }
  const s = { id: ck, label: `${c.label} ${c.names[j]}`, kind: 'yield', unit: '%', source: c.source, t, v, ...meta };
  curveCache.set(ck, s); return s;
}
function combine(a, b, fn, meta, maxGap = 7 * DAY) {   // align two series on a's dates (b as-of within maxGap)
  const t = [], v = [];
  for (let i = 0; i < a.t.length; i++) { const x = asOf(b, a.t[i]); if (x && a.t[i] - x.t < maxGap) { t.push(a.t[i]); v.push(fn(a.v[i], x.v)); } }
  return { kind: 'level', unit: '', source: '', ...meta, t, v };
}
function registerCurveSeries() {
  const reg = (id, key, yrs, label, group) => { const s = curveSeries(key, yrs); if (s && !has(id)) S[id] = { ...s, id, label, group }; };
  reg('JGB2Y', 'JP', 2, 'JGB 2Y yield', 'Rates · Japan'); reg('JGB10Y', 'JP', 10, 'JGB 10Y yield', 'Rates · Japan'); reg('JGB30Y', 'JP', 30, 'JGB 30Y yield', 'Rates · Japan');
  reg('EA2Y', 'EA', 2, 'Euro AAA 2Y yield', 'Rates · Euro area'); reg('EA10Y', 'EA', 10, 'Euro AAA 10Y yield', 'Rates · Euro area'); reg('EA30Y', 'EA', 30, 'Euro AAA 30Y yield', 'Rates · Euro area');
  // US from the Treasury curve when FRED is unavailable
  reg('UST3M', 'US', 0.25, 'UST 3M yield', 'Rates · US'); reg('UST2Y', 'US', 2, 'UST 2Y yield', 'Rates · US');
  reg('UST10Y', 'US', 10, 'UST 10Y yield', 'Rates · US'); reg('UST30Y', 'US', 30, 'UST 30Y yield', 'Rates · US');
  reg('REAL10Y', 'US_REAL', 10, 'UST 10Y real yield (TIPS)', 'Rates · US');
  if (!has('CURVE_2s10s') && has('UST2Y', 'UST10Y')) S.CURVE_2s10s = { ...combine(S.UST10Y, S.UST2Y, (a, b) => a - b), id: 'CURVE_2s10s', label: '2s10s curve', group: 'Rates · US', kind: 'yield', unit: '%', source: 'US Treasury' };
}
function renderCurve(c) {
  const key = state.fiMkt, cv = CURVES[key];
  if (!cv) return setEmpty(c, 'Curve data arrives with the next daily run.');
  const now = curveAt(key, state.to); if (!now) return setEmpty(c, 'No curve on or before this date.');
  const comps = [['1M ago', addMonths(now.t, -1)], ['3M ago', addMonths(now.t, -3)], ['1Y ago', addMonths(now.t, -12)]].map(([n, t]) => [n, curveAt(key, t)]).filter(x => x[1]);
  c.titleEl.textContent = `Yield curve: ${cv.label}`;
  setSource(c, { US: 'US Treasury, Daily Treasury Par Yield Curve Rates', US_REAL: 'US Treasury, Daily Treasury Par Real Yield Curve Rates', JP: 'Ministry of Finance Japan, JGB interest rates (jgbcme)', EA: 'ECB Data Portal, YC dataset (AAA-rated euro area government spot rates)' }[key]);
  c.subEl.textContent = `${cv.source}. Curve on ${nice(now.t)} against 1 month, 3 months and 1 year earlier; bars show the change by maturity.`;
  const names = cv.names, o = baseOpt();
  o.grid = [{ left: 8, right: 16, top: 34, height: '52%', containLabel: true }, { left: 8, right: 16, top: '70%', bottom: 8, containLabel: true }];
  o.axisPointer = { link: [{ xAxisIndex: 'all' }] };
  const cat = gi => ({ type: 'category', data: names, gridIndex: gi, boundaryGap: true, axisLabel: { color: tok('--muted'), fontSize: 11, show: gi === 1 }, axisLine: { lineStyle: { color: tok('--axis') } }, axisTick: { show: false } });
  o.xAxis = [cat(0), cat(1)];
  o.yAxis = [valAxis(v => fmtNum(v, 1) + '%', { gridIndex: 0 }), valAxis(v => fmtNum(v, 0) + 'bp', { gridIndex: 1, scale: false, splitNumber: 3 })];
  o.tooltip.formatter = ps => {
    const arr = Array.isArray(ps) ? ps : [ps]; if (!arr.length) return '';
    return `<div style="color:${tok('--ink-2')};margin-bottom:4px">${esc(cv.label)} ${esc(arr[0].axisValue)}</div>` + arr.filter(p => p.value != null).map(p =>
      `<div style="display:flex;gap:8px;align-items:center;line-height:1.6"><span style="width:12px;height:2px;background:${p.color};display:inline-block"></span><b style="font-variant-numeric:tabular-nums">${p.seriesIndex < 1 + comps.length ? fmtNum(p.value, 2) + '%' : (p.value > 0 ? '+' : '') + fmtNum(p.value, 0) + 'bp'}</b><span style="color:${tok('--ink-2')}">${esc(p.seriesName)}</span></div>`).join('');
  };
  const nowName = `${nice(now.t)}`;
  o.series = [{ ...line(nowName, now.y, col(0)), sampling: undefined, showSymbol: true, symbolSize: 6, lineStyle: { width: 3, color: col(0) }, connectNulls: true }];
  comps.forEach(([n, cc], i) => o.series.push({ ...line(`${n} (${nice(cc.t)})`, cc.y, col(i + 1)), sampling: undefined, showSymbol: true, symbolSize: 5, connectNulls: true }));
  comps.forEach(([n, cc], i) => o.series.push({ name: `Change vs ${n}`, type: 'bar', xAxisIndex: 1, yAxisIndex: 1, barGap: '10%', barMaxWidth: 12,
    data: now.y.map((y, j) => y == null || cc.y[j] == null ? null : +((y - cc.y[j]) * 100).toFixed(1)), itemStyle: { color: col(i + 1), borderRadius: 2 } }));
  o.legend.data = o.series.slice(0, 1 + comps.length).map(s => s.name);
  inst(c).setOption(o, true);
  c.csv = [['Tenor', nowName, ...comps.map(([n, cc]) => `${n} (${iso(cc.t)})`), ...comps.map(([n]) => `Change vs ${n} (bp)`)],
    ...names.map((nm, j) => [nm, now.y[j], ...comps.map(([, cc]) => cc.y[j]), ...comps.map(([, cc]) => now.y[j] == null || cc.y[j] == null ? '' : ((now.y[j] - cc.y[j]) * 100).toFixed(1))])];
  setNote(c, key === 'EA' ? 'ECB AAA curve is a fitted zero-coupon (spot) curve; US and Japan are par yields.' : '');
}
function renderXCurve(c) {
  const ks = ['US', 'JP', 'EA'].filter(k => CURVES[k]);
  if (!ks.length) return setEmpty(c, 'Curve data arrives with the next daily run.');
  const o = baseOpt(), list = [];
  o.series = ks.map((k, i) => { const a = curveAt(k, state.to); const data = a ? CURVES[k].tenors.map((x, j) => [x, a.y[j]]).filter(p => p[1] != null) : [];
    list.push({ name: CURVES[k].label, data, t: a && a.t });
    return { ...line(`${CURVES[k].label} (${a ? nice(a.t) : '–'})`, data, col(i)), sampling: undefined, showSymbol: true, symbolSize: 6 }; });
  o.xAxis = { type: 'value', min: 0, max: 40, name: 'maturity (years)', nameLocation: 'middle', nameGap: 26, nameTextStyle: { color: tok('--muted'), fontSize: 11 },
    axisLabel: { color: tok('--muted'), fontSize: 11 }, splitLine: { show: false }, axisLine: { lineStyle: { color: tok('--axis') } } };
  o.yAxis = valAxis(v => fmtNum(v, 1) + '%');
  o.grid.bottom = 28;
  o.tooltip = { ...o.tooltip, trigger: 'item', formatter: p => `<b>${fmtNum(p.value[1], 2)}%</b> <span style="color:${tok('--ink-2')}">${esc(p.seriesName)}, ${fmtNum(p.value[0], p.value[0] < 1 ? 2 : 0)}Y</span>` };
  inst(c).setOption(o, true);
  c.csv = [['Market', 'Date', 'Maturity (years)', 'Yield %'], ...list.flatMap(l => l.data.map(([x, y]) => [l.name, l.t ? iso(l.t) : '', x, y]))];
}
function slopeSeries(key, a, b, label) {
  const A = curveSeries(key, a), B = curveSeries(key, b); if (!A || !B) return null;
  return { name: label, data: pts(combine(B, A, (yb, ya) => (yb - ya) * 100), state.from, state.to) };
}
function renderSlopes(c) {
  const key = state.fiSlope; if (!CURVES[key]) return setEmpty(c, 'Curve data arrives with the next daily run.');
  const defs = { US: [[0.25, 10, '3m10y'], [2, 10, '2s10s'], [10, 30, '10s30s']], JP: [[1, 10, '1s10s'], [2, 10, '2s10s'], [10, 30, '10s30s']], EA: [[0.25, 10, '3m10y'], [2, 10, '2s10s'], [10, 30, '10s30s']] };
  const list = defs[key].map(([a, b, n]) => slopeSeries(key, a, b, n)).filter(Boolean);
  c.subEl.textContent = `${CURVES[key].label} curve slopes in bp. Below zero = inverted.`;
  drawLines(c, list, { fmt: v => fmtNum(v, 0) + 'bp', axisFmt: v => fmtNum(v, 0) + 'bp', zero: true, areas: key === 'US' ? recessionAreas(state.from, state.to) : null });
}
function renderTenY(c) {
  const list = [['US', 'UST 10Y'], ['JP', 'JGB 10Y'], ['EA', 'Euro AAA 10Y']].map(([k, n]) => { const s = curveSeries(k, 10); return s && { name: n, data: pts(s, state.from, state.to) }; }).filter(Boolean);
  if (!list.length) return setEmpty(c, 'Curve data arrives with the next daily run.');
  drawLines(c, list, { fmt: v => fmtNum(v, 2) + '%', axisFmt: v => fmtNum(v, 1) + '%' });
}
function renderDiff(c) {
  const k = state.fiDiff, fx = k === 'JP' ? 'USDJPY' : 'EURUSD';
  const us = curveSeries('US', 10), fo = curveSeries(k, 10);
  if (!us || !fo || !has(fx)) return setEmpty(c, 'Curve data arrives with the next daily run.');
  const spread = pts(combine(us, fo, (a, b) => (a - b) * 100), state.from, state.to), f = pts(S[fx], state.from, state.to);
  const nm = k === 'JP' ? 'US − Japan 10Y spread' : 'US − Euro AAA 10Y spread';
  c.subEl.textContent = `${nm} (bp) against ${S[fx].label}. A wider US yield advantage usually supports the USD.`;
  drawPair(c, { name: nm, data: spread }, { name: S[fx].label, data: f },
    { fmtA: v => fmtNum(v, 0) + 'bp', fmtB: v => fmtNum(v, autoDec(v)), axisA: v => fmtNum(v, 0) + 'bp', axisB: v => fmtNum(v, autoDec(v)) });
  const m = new Map(f.map(p => [p[0], p[1]])), pairs = spread.filter(p => m.has(p[0]));
  const wk = pairs.filter((p, i) => i % 5 === 0), dx = [], dy = [];
  for (let i = 1; i < wk.length; i++) { dx.push(wk[i][1] - wk[i - 1][1]); dy.push(Math.log(m.get(wk[i][0]) / m.get(wk[i - 1][0]))); }
  const r = pearson(dx, dy);
  setNote(c, r == null ? '' : `Correlation of weekly changes over the selected range: ${fmtCorr(r)} (spread vs ${S[fx].label}).`);
}
function renderHedged(c) {
  const us10 = curveSeries('US', 10), us3m = curveSeries('US', 0.25), jp10 = curveSeries('JP', 10), jp1 = curveSeries('JP', 1), ea10 = curveSeries('EA', 10), ea3m = curveSeries('EA', 0.25);
  if (!us10 || !us3m) return setEmpty(c, 'Curve data arrives with the next daily run.');
  const list = [];
  if (state.fiHedge === 'usd') {
    c.subEl.textContent = 'What a USD-based investor earns on 10Y government bonds after hedging the currency: foreign 10Y yield + (US short rate − foreign short rate).';
    list.push({ name: 'UST 10Y', data: pts(us10, state.from, state.to) });
    if (jp10 && jp1) { const carry = combine(us3m, jp1, (a, b) => a - b); list.push({ name: 'JGB 10Y, USD-hedged', data: pts(combine(jp10, carry, (a, b) => a + b), state.from, state.to) }); }
    if (ea10 && ea3m) { const carry = combine(us3m, ea3m, (a, b) => a - b); list.push({ name: 'Euro AAA 10Y, USD-hedged', data: pts(combine(ea10, carry, (a, b) => a + b), state.from, state.to) }); }
  } else {
    c.subEl.textContent = 'What a Japanese or euro-area investor earns on UST 10Y after hedging back to their currency: UST 10Y − (US short rate − home short rate), against their home 10Y.';
    if (jp10 && jp1) { const carry = combine(us3m, jp1, (a, b) => a - b);
      list.push({ name: 'UST 10Y, JPY-hedged', data: pts(combine(us10, carry, (a, b) => a - b), state.from, state.to) }, { name: 'JGB 10Y', data: pts(jp10, state.from, state.to) }); }
    if (ea10 && ea3m) { const carry = combine(us3m, ea3m, (a, b) => a - b);
      list.push({ name: 'UST 10Y, EUR-hedged', data: pts(combine(us10, carry, (a, b) => a - b), state.from, state.to) }, { name: 'Euro AAA 10Y', data: pts(ea10, state.from, state.to) }); }
  }
  drawLines(c, list, { fmt: v => fmtNum(v, 2) + '%', axisFmt: v => fmtNum(v, 1) + '%', zero: true, endLabels: false });
  setNote(c, 'Approximation: hedge cost ≈ short-rate differential (3-month bills; Japan uses the 1Y JGB as its shortest tenor). Ignores cross-currency basis, which can add or subtract 10–50bp. SGD-hedged view comes with the Singapore data phase.');
}
// "10Y split" (owner's request, 1 Dec 2026): the real 10Y yield = the New York Fed's ACM term premium + the rest. ACM splits the
// nominal 10Y into the average short rate expected over ten years (ACM_RN10) and the term premium (ACM_TP10); real = nominal −
// breakeven, so the rest is about ACM's expected short rates less the breakeven, i.e. the expected path of real short rates.
// Model estimates; the rest is drawn as real − term premium so the two parts add up exactly.
state.realView = 'yld';
function renderRealSplit(c, r10, n10, be) {
  if (!has('ACM_TP10')) return setEmpty(c, 'The ACM term premium arrives with the next data refresh.');
  const tp = S.ACM_TP10, rest = combine(r10, tp, (a, b) => a - b, {}, DAY), f2 = v => fmtNum(v, 2) + '%', p2 = v => sign(v) + fmtNum(Math.abs(v), 2);
  drawLines(c, [{ name: 'Real 10Y (TIPS)', data: pts(r10, state.from, state.to) }, { name: 'Term premium (ACM)', data: pts(tp, state.from, state.to) },
    { name: 'Real 10Y less term premium', data: pts(rest, state.from, state.to) }], { fmt: f2, axisFmt: v => fmtNum(v, 1) + '%', zero: true, endLabels: false });
  const L = asOf(rest, state.to); if (!L) return;
  const r = asOf(r10, L.t), t = asOf(tp, L.t), F = rest.t.find(x => x >= state.from), r0 = F != null ? asOf(r10, F) : null, t0 = F != null ? asOf(tp, F) : null;
  const rn = has('ACM_RN10') ? asOf(S.ACM_RN10, L.t) : null, b = asOf(be, L.t), n = asOf(n10, L.t);
  const chg = r0 && t0 && r0.t < L.t ? ` Since ${nice(r0.t)} the real yield has moved ${p2(r.v - r0.v)} points: term premium ${p2(t.v - t0.v)}, the rest ${p2((r.v - t.v) - (r0.v - t0.v))}.` : '';
  const chk = rn && b && n && rn.t === L.t ? ` On ${nice(L.t)} ACM’s expected short rates were ${f2(rn.v)} and the breakeven ${f2(b.v)}, so expected real short rates come to ${f2(rn.v - b.v)}; the rest drawn here is ${f2(L.v)}, the difference (${p2(L.v - (rn.v - b.v))}) being the gap between the model’s fitted zero-coupon yield and Treasury’s par yield.` : '';
  setNote(c, `Of the real 10Y yield of ${f2(r.v)} (${nice(L.t)}), ${p2(t.v)} points is term premium and ${f2(L.v)} is the rest, the expected path of real short rates.${chg} `
    + 'The New York Fed’s ACM model splits the nominal 10Y yield into the average short-term rate expected over the next ten years and a term premium, the extra yield for holding a ten-year bond rather than rolling short bills. Because the real yield is the nominal yield less the breakeven, the real yield less the term premium is about the expected short rates less the breakeven: the real policy-rate path the market prices.'
    + chk + ' These are model estimates, revised when the model is refitted. The term premium covers the inflation risk premium too, and the breakeven carries the TIPS liquidity premium, so read the rest as a rough measure. The term premium is published daily with a few days’ delay.');
  setSource(c, 'US Treasury (Daily Par Real Yield Curve and Par Yield Curve); Federal Reserve Bank of New York (ACM term premium and expected short rates, ACMTP10, ACMRNY10); calculated');
}
function renderReal(c) {
  const r5 = curveSeries('US_REAL', 5), r10 = curveSeries('US_REAL', 10), r30 = curveSeries('US_REAL', 30), n10 = curveSeries('US', 10);
  if (!r10 || !n10) return setEmpty(c, 'Curve data arrives with the next daily run.');
  const be = combine(n10, r10, (a, b) => a - b);
  c.subEl.textContent = state.realView === 'split' ? 'The 10Y real (TIPS) yield split into the ACM term premium and the rest, %.' : 'TIPS real par yields and 10Y breakeven inflation, %.';
  if (state.realView === 'split') return renderRealSplit(c, r10, n10, be);
  drawLines(c, [{ name: 'Real 5Y', data: pts(r5, state.from, state.to) }, { name: 'Real 10Y', data: pts(r10, state.from, state.to) },
    { name: 'Real 30Y', data: pts(r30, state.from, state.to) }, { name: '10Y breakeven inflation', data: pts(be, state.from, state.to) }],
    { fmt: v => fmtNum(v, 2) + '%', axisFmt: v => fmtNum(v, 1) + '%', zero: true, endLabels: false });
  setNote(c, 'Breakeven = 10Y nominal − 10Y real (TIPS) par yield: the inflation rate the bond market is pricing.');
  setSource(c, 'US Treasury (Daily Par Real Yield Curve and Par Yield Curve); breakeven calculated');
}
// ------------------------------------------------------------------ SPREADS (Fixed Income → Spreads)
// ICE BofA option-adjusted spreads (FRED keeps 3 years; this dashboard archives them so history grows), Moody's
// Aaa/Baa − 10Y (since the 1980s), the mortgage spread and euro periphery 10Y spreads. Shown in basis points.
const SP_SETS = {
  ig: { lab: 'US investment grade', ids: ['IG_OAS', 'AAA_OAS', 'AA_OAS', 'A_OAS', 'BBB_OAS'] },
  hy: { lab: 'US high yield', ids: ['HY_OAS', 'BB_OAS', 'B_OAS', 'CCC_OAS'] },
  em: { lab: 'Europe & EM', ids: ['EUR_HY_OAS', 'EM_CORP_OAS', 'EM_HY_OAS', 'HY_OAS'] },
  asia: { lab: 'Asia', ids: ['ASIA_CORP_OAS', 'EM_CORP_OAS', 'IG_OAS'] },
  long: { lab: 'Long history', ids: ['BAA_10Y', 'AAA_10Y'] },
};
const SP_LADDER = [['AAA_OAS', 'AAA'], ['AA_OAS', 'AA'], ['A_OAS', 'A'], ['BBB_OAS', 'BBB'], ['BB_OAS', 'BB'], ['B_OAS', 'B'], ['CCC_OAS', 'CCC & lower']];
const ordinal = x => { const n = Math.round(x), t = n % 100, u = n % 10; return n + (t >= 11 && t <= 13 ? 'th' : u === 1 ? 'st' : u === 2 ? 'nd' : u === 3 ? 'rd' : 'th'); };
const SP_SRC = 'ICE BofA option-adjusted spreads and Moody’s via FRED; archived daily by this dashboard (FRED keeps 3 years)';
state.spSet = 'ig';
const bpS = s => s && { ...s, t: s.t, v: s.v.map(x => x * 100), unit: 'bp' };
function median(a) { const b = a.filter(x => x != null).sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : null; }
function spSeries(id) {   // spread in bp; derived spreads built on the page
  if (id === 'MORT_10Y') return has('MORTGAGE30', 'UST10Y') ? combine(S.MORTGAGE30, S.UST10Y, (a, b) => (a - b) * 100, { label: 'Mortgage − 10Y Treasury', unit: 'bp' }, 7 * DAY) : null;
  const m = /^(IT|ES|FR)_DE$/.exec(id);
  if (m) return has(m[1] + '_10Y', 'DE_10Y') ? combine(S[m[1] + '_10Y'], S.DE_10Y, (a, b) => (a - b) * 100, { label: `${{ IT: 'Italy', ES: 'Spain', FR: 'France' }[m[1]]} − Germany 10Y`, unit: 'bp' }, 40 * DAY) : null;
  return has(id) ? bpS(S[id]) : null;
}
function spStats(id, t = state.to) {
  const s = spSeries(id); if (!s) return null;
  const a = asOf(s, t); if (!a) return null;
  const m1 = asOf(s, addMonths(a.t, -1)), y1 = s.v.slice(Math.max(0, idxLE(s, addMonths(a.t, -12))), a.i + 1);
  const hist = s.v.slice(0, a.i + 1), pct = hist.filter(x => x <= a.v).length / hist.length * 100;
  return { s, a, chg: m1 ? a.v - m1.v : null, lo: Math.min(...y1), hi: Math.max(...y1), pct, since: s.t[0], read: pct >= 80 ? 'Wide' : pct <= 20 ? 'Tight' : 'Normal' };
}
function renderSpCredit(c) {
  const set = SP_SETS[state.spSet] || SP_SETS.ig, ids = set.ids.filter(id => spSeries(id));
  if (!ids.length) return setEmpty(c, NO_FRED);
  const head = spSeries(ids[0]), med = median(head.v);
  drawLines(c, ids.map(id => ({ name: spSeries(id).label || S[id].label, data: pts(spSeries(id), state.from, state.to) })),
    { fmt: v => fmtNum(v, 0) + 'bp', axisFmt: v => fmtNum(v, 0), hlines: med != null ? [{ y: med, label: `${S[ids[0]] ? S[ids[0]].label.replace(/ \(OAS\)| spread/g, '') : ''} median ${fmtNum(med, 0)}bp` }] : [], endLabels: false });
  const st = spStats(ids[0]), short = state.spSet !== 'long';
  setNote(c, `${S[ids[0]].label} ${fmtNum(st.a.v, 0)}bp: ${st.read.toLowerCase()}, at the ${ordinal(st.pct)} percentile of ${short ? 'its history since ' + monthLab(st.since) : 'its history since ' + new Date(st.since).getUTCFullYear()}. Dashed line = median of that history.${short ? ' ICE BofA spreads only reach back to the start of this dashboard’s archive; use “Long history” (Moody’s, since the 1980s) for cycle comparisons.' : ''}`);
  setSource(c, state.spSet === 'long' ? 'Moody’s seasoned Aaa and Baa yields minus the 10Y Treasury, via FRED (AAA10Y, BAA10Y)' : SP_SRC);
}
function spRangeBar(lo, hi, v) {   // 1-year range with today's level
  const w = 110, x = hi > lo ? (v - lo) / (hi - lo) * w : w / 2;
  return el('span', { class: 'rbar', title: `1-year range ${fmtNum(lo, 0)}–${fmtNum(hi, 0)}bp` }, el('i', { style: `left:${Math.max(0, Math.min(w, x)).toFixed(0)}px` }));
}
function renderSpLadder(c) {
  const b = htmlBody(c), rows = SP_LADDER.map(([id, lab]) => ({ id, lab, st: spStats(id) })).filter(r => r.st);
  if (!rows.length) { b.append(el('div', { class: 'empty', text: NO_FRED })); return; }
  const tbl = el('table', { class: 'perf asset-table' }), heads = ['Rating', 'Spread', '1M', '1-year range', 'Percentile'];
  tbl.append(el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i === 0 ? '' : i === 3 ? 'trend' : '' })))));
  const tb = el('tbody');
  for (const r of rows) { const st = r.st;
    tb.append(el('tr', { class: 'row' }, el('td', { text: r.lab }), el('td', { class: 'num', text: fmtNum(st.a.v, 0) + 'bp' }),
      el('td', { class: 'num ' + (st.chg > 0 ? 'dn' : st.chg < 0 ? 'up' : ''), text: st.chg == null ? '–' : sign(st.chg) + fmtNum(Math.abs(st.chg), 0) + 'bp' }),
      el('td', { class: 'trend' }, spRangeBar(st.lo, st.hi, st.a.v)), el('td', { class: 'num', text: ordinal(st.pct) }))); }
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl));
  c.csv = [heads, ...rows.map(r => [r.lab, r.st.a.v.toFixed(0), r.st.chg == null ? '' : r.st.chg.toFixed(0), `${r.st.lo.toFixed(0)}-${r.st.hi.toFixed(0)}`, r.st.pct.toFixed(0)])];
  setNote(c, `US corporate spreads by credit rating, option-adjusted, in bp over Treasuries; a wider spread (red change) means more risk priced. Percentile is against history since ${monthLab(rows[0].st.since)}.`);
  setSource(c, SP_SRC);
}
const SP_ALL = [['IG_OAS', 'US investment grade'], ['HY_OAS', 'US high yield'], ['BBB_OAS', 'US BBB'], ['CCC_OAS', 'US CCC & lower'], ['EUR_HY_OAS', 'Euro high yield'],
  ['EM_CORP_OAS', 'EM corporates'], ['EM_HY_OAS', 'EM high yield'], ['ASIA_CORP_OAS', 'Asia corporates'], ['BAA_10Y', 'Moody’s Baa − 10Y'], ['AAA_10Y', 'Moody’s Aaa − 10Y'],
  ['MORT_10Y', 'Mortgage − 10Y'], ['IT_DE', 'Italy − Germany 10Y'], ['ES_DE', 'Spain − Germany 10Y'], ['FR_DE', 'France − Germany 10Y']];
function renderSpTable(c) {
  const b = htmlBody(c), rows = SP_ALL.map(([id, lab]) => ({ id, lab, st: spStats(id) })).filter(r => r.st).sort((x, y) => y.st.pct - x.st.pct);
  if (!rows.length) { b.append(el('div', { class: 'empty', text: NO_FRED })); return; }
  const tbl = el('table', { class: 'perf asset-table' }), heads = ['Spread', 'Level', '1M', 'Percentile', 'Read'];
  tbl.append(el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i === 0 || i === 4 ? 'l' : '' })))));
  const tb = el('tbody'), tk = { Wide: '--critical', Normal: '--muted', Tight: '--good' };
  for (const r of rows) { const st = r.st;
    tb.append(el('tr', { class: 'row', title: `Percentile against history since ${monthLab(st.since)}` }, el('td', { text: r.lab }), el('td', { class: 'num', text: fmtNum(st.a.v, 0) + 'bp' }),
      el('td', { class: 'num ' + (st.chg > 0 ? 'dn' : st.chg < 0 ? 'up' : ''), text: st.chg == null ? '–' : sign(st.chg) + fmtNum(Math.abs(st.chg), 0) + 'bp' }),
      el('td', { class: 'num', text: ordinal(st.pct) }), el('td', { class: 'l' }, el('span', { class: 'chip', style: `--st:${tok(tk[st.read])}` }, st.read)))); }
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl)); capRows(tb, 'sp_table');
  c.csv = [heads, ...rows.map(r => [r.lab, r.st.a.v.toFixed(0), r.st.chg == null ? '' : r.st.chg.toFixed(0), r.st.pct.toFixed(0), r.st.read, new Date(r.st.since).getUTCFullYear()])];
  setNote(c, 'Widest relative to its own history first. Read: Wide above the 80th percentile, Tight below the 20th. Histories differ in length (ICE BofA from late 2023, Moody’s and euro yields from the 1980s–90s; hover a row), so compare readings with care.');
  setSource(c, 'FRED: ICE BofA, Moody’s, Freddie Mac (mortgage), OECD (euro 10Y yields); archived by this dashboard');
}
function renderSpEuro(c) {
  const ids = ['IT_DE', 'ES_DE', 'FR_DE'].filter(id => spSeries(id)); if (!ids.length) return setEmpty(c, NO_FRED);
  drawLines(c, ids.map(id => ({ name: spSeries(id).label, data: pts(spSeries(id), state.from, state.to) })), { fmt: v => fmtNum(v, 0) + 'bp', axisFmt: v => fmtNum(v, 0), zero: true });
  const it = spStats('IT_DE');
  setNote(c, it ? `Italy pays ${fmtNum(it.a.v, 0)}bp more than Germany on 10-year debt (${monthLab(it.a.t)}), ${ordinal(it.pct)} percentile since ${new Date(it.since).getUTCFullYear()}. The euro area’s stress gauge: it blew out in 2011–12 and 2020.` : '');
  setSource(c, 'OECD long-term government bond yields via FRED (IRLTLT01ITM156N, ESM, FRM, DEM), monthly averages');
}
function renderSpEq(c) {
  if (!has('HY_OAS', 'SPX')) return setEmpty(c, NO_FRED);
  const sp = S.SPX, dd = { t: [], v: [] }; let peak = -Infinity;
  for (let i = 0; i < sp.t.length; i++) { peak = Math.max(peak, sp.v[i]); dd.t.push(sp.t[i]); dd.v.push((sp.v[i] / peak - 1) * 100); }
  const hy = spSeries('HY_OAS');
  drawPair(c, { name: 'US high-yield spread (bp)', data: pts(hy, state.from, state.to) }, { name: 'S&P 500, % below its high', data: pts(dd, state.from, state.to) },
    { fmtA: v => fmtNum(v, 0) + 'bp', fmtB: v => fmtNum(v, 1) + '%', axisA: v => fmtNum(v, 0), axisB: v => fmtNum(v, 0) + '%' });
  const r = corrW(hy, dd, state.from, state.to);
  setNote(c, `Credit and equities usually crack together: spreads widen as the S&P falls from its high.${r != null ? ` Correlation of weekly changes over this range: ${fmtNum(r, 2)}.` : ''} When spreads widen but stocks hold up, credit is often the earlier warning.`);
  setSource(c, 'ICE BofA via FRED (BAMLH0A0HYM2); Yahoo Finance (^GSPC)');
}
function spKpis() {
  const box = $('#fiKpis'); box.replaceChildren();
  if ((SUBTABS.fixed[state.sub.fixed || 0] || [])[0] !== 'Spreads') return;
  for (const [id, lab] of [['IG_OAS', 'US IG spread'], ['HY_OAS', 'US HY spread'], ['BBB_OAS', 'BBB spread'], ['IT_DE', 'Italy − Germany 10Y'], ['MORT_10Y', 'Mortgage − 10Y']]) {
    const st = spStats(id); if (!st) continue;
    box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: lab }), el('div', { class: 'k-value', text: fmtNum(st.a.v, 0) + 'bp' }),
      el('div', { class: 'k-delta', text: `${st.read} · ${ordinal(st.pct)} pct · 1M ${st.chg == null ? '–' : sign(st.chg) + fmtNum(Math.abs(st.chg), 0) + 'bp'}` }),
      el('div', { class: 'k-asof', text: nice(st.a.t) })));
  }
}

function buildFixedIncome() {
  const g = $('#fiGrid');
  makeCard(g, { key: 'curve', range: false, title: 'Yield curve', wide: true, tall: true, source: 'US Treasury, MOF Japan, ECB',
    seg: { key: 'fiMkt', options: CURVE_KEYS }, render: renderCurve });
  makeCard(g, { key: 'xcurve', range: false, title: 'Curves compared', sub: 'US, Japan and euro area AAA curves on the “To” date, by maturity.', source: 'US Treasury, MOF Japan, ECB', render: renderXCurve });
  makeCard(g, { key: 'teny', title: '10-year yields', sub: 'US Treasury, JGB and euro area AAA 10Y.', source: 'US Treasury, MOF Japan, ECB', render: renderTenY });
  makeCard(g, { key: 'slopes', title: 'Curve slopes', source: 'US Treasury, MOF Japan, ECB', seg: { key: 'fiSlope', options: [['US', 'US'], ['JP', 'Japan'], ['EA', 'Euro AAA']] }, render: renderSlopes });
  makeCard(g, { key: 'real', title: 'US real yields & breakeven', sub: 'TIPS real par yields and 10Y breakeven inflation, %.', source: 'US Treasury', kw: ['real yield breakdown', 'ACM split', 'expected real rates'],
    seg: { key: 'realView', options: [['yld', 'Yields'], ['split', '10Y split']] }, render: renderReal });   // 10Y split: 1 Dec 2026
  makeCard(g, { key: 'diff', title: 'Rate differentials vs FX', wide: true, tall: true, source: 'US Treasury, MOF Japan, ECB, Yahoo Finance',
    seg: { key: 'fiDiff', options: [['JP', 'US − Japan vs USD/JPY'], ['EA', 'US − Euro vs EUR/USD']] }, render: renderDiff });
  makeCard(g, { key: 'sp_credit', title: 'Credit spreads by rating', wide: true, defaultRange: '3Y', seg: { key: 'spSet', options: Object.entries(SP_SETS).map(([k, v]) => [k, v.lab]) }, render: renderSpCredit });
  makeCard(g, { key: 'sp_ladder', title: 'Rating ladder', range: false, render: renderSpLadder });
  makeCard(g, { key: 'sp_table', title: 'Where spreads stand', range: false, render: renderSpTable });
  makeCard(g, { key: 'sp_eq', title: 'High-yield spreads vs stocks', defaultRange: '3Y', render: renderSpEq });
  for (const k of ['sp_ladder', 'sp_table']) { const r = cards[k].root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
  makeCard(g, { key: 'hedged', title: 'FX-hedged 10Y yields', wide: true, source: 'US Treasury, MOF Japan, ECB',
    seg: { key: 'fiHedge', options: [['usd', 'For a USD investor'], ['home', 'UST for JPY / EUR investors']] }, render: renderHedged });
}
function renderFixedIncome() { spKpis(); ['curve', 'xcurve', 'teny', 'slopes', 'real', 'diff', 'hedged', 'sp_credit', 'sp_ladder', 'sp_table', 'sp_eq'].forEach(k => cards[k].render()); }

// ------------------------------------------------------------------ ASIA & SINGAPORE
// S$NEER proxy: approximate trade weights (dashboard estimate - MAS does not publish the basket)
const SNEER_W = { CNY: 0.19, USD: 0.15, MYR: 0.13, EUR: 0.11, TWD: 0.07, JPY: 0.06, IDR: 0.06, KRW: 0.05, HKD: 0.04, THB: 0.04, INR: 0.03, AUD: 0.03, PHP: 0.02, GBP: 0.02 };
USD_PER.THB = ['USDTHB', -1]; USD_PER.PHP = ['USDPHP', -1];
const ASIA_FX = [['CNY', 'USDCNY', 'Chinese yuan'], ['JPY', 'USDJPY', 'Japanese yen'], ['KRW', 'USDKRW', 'Korean won'], ['TWD', 'USDTWD', 'Taiwan dollar'],
  ['SGD', 'USDSGD', 'Singapore dollar'], ['MYR', 'USDMYR', 'Malaysian ringgit'], ['IDR', 'USDIDR', 'Indonesian rupiah'], ['INR', 'USDINR', 'Indian rupee'],
  ['THB', 'USDTHB', 'Thai baht'], ['PHP', 'USDPHP', 'Philippine peso'], ['AUD', 'AUDUSD', 'Australian dollar']];
state.sgGrowth = 'nodx'; state.myMode = 'infl';
let sneerCache = null;
function sneerProxy() {   // weekly geometric index of SGD vs a trade-weighted basket, 100 = first week
  if (sneerCache) return sneerCache;
  if (!has('USDSGD')) return null;
  const W = sampled('USDSGD', 'W'), t = [], v = [];
  let base = null;
  for (let i = 0; i < W.t.length; i++) {
    const x = W.t[i], sgd = usdPerUnit('SGD', x); if (sgd == null) continue;
    let acc = 0, wsum = 0;
    for (const [ccy, w] of Object.entries(SNEER_W)) { const u = usdPerUnit(ccy, x); if (u == null) continue; acc += w * Math.log(sgd / u); wsum += w; }
    if (wsum < 0.9) continue;
    const lv = acc / wsum; if (base == null) base = lv;
    t.push(x); v.push(Math.exp(lv - base) * 100);
  }
  sneerCache = { id: 'SNEER', label: 'S$NEER proxy (dashboard estimate)', kind: 'price', unit: 'idx', source: 'Dashboard estimate from Yahoo Finance FX', t, v };
  return sneerCache;
}
function renderSneer(c) {
  const s = sneerProxy(); if (!s || s.t.length < 60) return setEmpty(c, 'Not enough FX history.');
  const p = pts(s, state.from, state.to); if (!p.length) return setEmpty(c, 'No data in range.');
  const b0 = p[0][1], lvl = p.map(([t, v]) => [t, v / b0 * 100]);
  const slope = [];   // 26-week change, annualised
  for (let i = 26; i < s.t.length; i++) if (s.t[i] >= state.from && s.t[i] <= state.to) slope.push([s.t[i], (Math.pow(s.v[i] / s.v[i - 26], 2) - 1) * 100]);
  drawPair(c, { name: 'S$NEER proxy (= 100 at range start)', data: lvl }, { name: 'Pace: 26-week change, annualised', data: slope },
    { fmtA: v => fmtNum(v, 2), fmtB: v => sign(v) + fmtNum(Math.abs(v), 2) + '% a year', axisA: v => fmtNum(v, 1), axisB: v => fmtNum(v, 1) + '%', zeroB: true });
  const last = slope[slope.length - 1];
  setNote(c, `Estimate only: MAS does not publish the S$NEER basket or band. Weights here approximate Singapore's trade shares (${Object.entries(SNEER_W).map(([k, w]) => `${k} ${Math.round(w * 100)}%`).join(', ')}). Up = stronger SGD. Latest pace ${last ? sign(last[1]) + fmtNum(Math.abs(last[1]), 1) + '% a year' : 'n/a'}; MAS steers the slope of the band, so watch changes in this pace around MAS policy statements (January, April, July, October).`);
}
function renderAsiaFx(c) {
  const rows = ASIA_FX.filter(([, id]) => has(id)).map(([ccy, id, name]) => {
    const s = S[id], a = asOf(s, state.to), b = asOf(s, state.from); if (!a || !b) return null;
    const usdPer = id === 'AUDUSD' ? (a.v / b.v - 1) : (b.v / a.v - 1);   // + = currency stronger vs USD
    return { ccy, name, id, chg: usdPer * 100 };
  }).filter(Boolean).sort((x, y) => x.chg - y.chg);
  if (!rows.length) return setEmpty(c, 'No FX data.');
  c.subEl.textContent = `Change vs USD from ${nice(state.from)} to ${nice(state.to)}. Positive = the Asian currency strengthened.`;
  const o = baseOpt(); o.legend.show = false;
  o.grid = { left: 8, right: 60, top: 8, bottom: 8, containLabel: true };
  o.tooltip = { ...o.tooltip, trigger: 'item', formatter: p => `<b>${sign(p.value)}${fmtNum(Math.abs(p.value), 2)}%</b> <span style="color:${tok('--ink-2')}">${esc(rows[p.dataIndex].name)} vs USD</span>` };
  o.xAxis = { type: 'value', axisLabel: { color: tok('--muted'), formatter: v => v + '%', fontSize: 11 }, splitLine: { lineStyle: { color: tok('--grid') } } };
  o.yAxis = { type: 'category', data: rows.map(r => r.name), axisLabel: { color: tok('--ink-2'), fontSize: 11 }, axisLine: { show: false }, axisTick: { show: false } };
  o.series = [{ type: 'bar', barWidth: '60%', data: rows.map(r => ({ value: +r.chg.toFixed(2), itemStyle: { color: r.chg >= 0 ? tok('--pos') : tok('--neg'), borderRadius: r.chg >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4] } })),
    label: { show: true, position: 'right', color: tok('--ink-2'), fontSize: 11, formatter: p => sign(p.value) + fmtNum(Math.abs(p.value), 1) + '%' } }];
  c.chartEl.style.height = Math.max(300, rows.length * 28 + 30) + 'px';
  const ch = inst(c); ch.resize(); ch.setOption(o, true);
  c.csv = [['Currency', 'Change vs USD %'], ...rows.map(r => [r.name, r.chg.toFixed(2)])];
  setSource(c, srcOf(rows.map(r => r.id)));
}
function renderAsiaIdx(c) {
  const ids = ASIA_FX.filter(([ccy, id]) => ccy !== 'AUD' && has(id));
  if (ids.length < 5 || !has('DXY')) return setEmpty(c, 'Not enough FX data.');
  const W = sampled('USDSGD', 'W'), idx = [], dxy = [];
  let b = null, bd = null;
  for (const x of W.t) {
    if (x < state.from || x > state.to) continue;
    let acc = 0, n = 0; for (const [ccy] of ids) { const u = usdPerUnit(ccy, x); if (u != null) { acc += Math.log(u); n++; } }
    const d = asOf(S.DXY, x); if (n < ids.length - 1 || !d) continue;
    const lv = acc / n; if (b == null) { b = lv; bd = d.v; }
    idx.push([x, Math.exp(lv - b) * 100]); dxy.push([x, bd / d.v * 100]);
  }
  drawLines(c, [{ name: 'Asia FX index (equal-weight)', data: idx }, { name: 'US dollar index, inverted', data: dxy }], { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0) });
  setNote(c, `Both = 100 at range start; up = Asian currencies / non-USD stronger. Asia FX index is a dashboard estimate: equal-weight ${ids.map(x => x[0]).join(', ')} vs USD, weekly.`);
  setSource(c, 'Dashboard calculation from ' + srcOf(ids.map(x => x[1]).concat(['DXY'])));
}
function renderSgHedge(c) {
  const us10 = has('UST10Y') ? S.UST10Y : null, us3 = has('UST3M') ? S.UST3M : null;
  if (!us10 || !us3 || !has('SORA3M', 'SGS10Y')) return setEmpty(c, 'Waiting for data.');
  const carry = combine(us3, S.SORA3M, (a, b) => a - b, {}, 45 * DAY);
  const hedged = combine(us10, carry, (a, b) => a - b, {}, 10 * DAY);
  const list = [{ name: 'UST 10Y, SGD-hedged', data: pts(hedged, state.from, state.to) }, { name: 'UST 10Y, unhedged', data: pts(us10, state.from, state.to) },
    { name: 'SGS 10Y', data: pts(S.SGS10Y, state.from, state.to) }];
  drawLines(c, list, { fmt: v => fmtNum(v, 2) + '%', axisFmt: v => fmtNum(v, 1) + '%', zero: true, endLabels: false });
  const h = asOf(hedged, state.to), g = asOf(S.SGS10Y, state.to);
  setNote(c, `What an SGD-based investor earns on 10Y Treasuries after hedging the currency: UST 10Y − (US 3M bill − 3M compounded SORA).${h && g ? ` Latest: ${fmtNum(h.v, 2)}% hedged vs SGS 10Y ${fmtNum(g.v, 2)}% (${sign(h.v - g.v)}${fmtNum(Math.abs(h.v - g.v) * 100, 0)}bp pickup).` : ''} Approximation: SORA is monthly and backward-looking; real hedges use SGD forward points.`);
}
function regionKpis(box = $('#asiaKpis')) {
  box.replaceChildren();
  const tile = (label, val, delta, foot) => box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: label }), el('div', { class: 'k-value', text: val }),
    el('div', { class: 'k-delta', text: delta }), el('div', { class: 'k-asof', text: foot })));
  const yv = (id, label) => { if (!has(id)) return; const s = S[id], a = asOf(s, state.to); if (!a) return; const b = asOf(s, addMonths(a.t, -3));
    tile(label, fmtNum(a.v, 2) + '%', b ? `3M ${fmtChg(s, chg(s, b.v, a.v))}` : '', (s.source || '').split(' (')[0] + ' · ' + monthLab(a.t)); };
  if (has('MY_OPR')) { const a = asOf(S.MY_OPR, state.to); tile('Malaysia OPR', fmtNum(a.v, 2) + '%', has('MY_CPI_YOY') ? `CPI ${fmtNum(asOf(S.MY_CPI_YOY, state.to).v, 1)}% YoY` : '', 'Bank Negara · ' + monthLab(a.t)); }
  if (has('USDMYR')) { const s = S.USDMYR, a = asOf(s, state.to), b = asOf(s, addMonths(a.t, -1)); tile('USD/MYR', fmtNum(a.v, 4), `1M ${fmtChg(s, chg(s, b.v, a.v))}`, 'Bank Negara 5pm · ' + nice(a.t)); }
  if (has('KLCI')) { const s = S.KLCI, a = asOf(s, state.to), b = asOf(s, Date.UTC(new Date(a.t).getUTCFullYear() - 1, 11, 31)); tile('FBM KLCI', fmtNum(a.v, 0), b ? `YTD ${fmtChg(s, chg(s, b.v, a.v))}` : '', 'Yahoo Finance · ' + nice(a.t)); }
  if (has('MY_LEADING')) { const y = yoyOf('MY_LEADING'), a = asOf(y, state.to); if (a) tile('Malaysia leading index', sign(a.v) + fmtNum(Math.abs(a.v), 1) + '% YoY', has('MY_LEAD_DIFF') ? `diffusion ${fmtNum(asOf(S.MY_LEAD_DIFF, state.to).v, 0)}%` : '', 'DOSM · ' + monthLab(a.t)); }
  yv('SORA3M', '3M compounded SORA'); yv('SGS10Y', 'SGS 10Y yield');
  if (has('UST10Y', 'SGS10Y')) { const g = asOf(S.SGS10Y, state.to), u = asOf(S.UST10Y, g.t + 31 * DAY); tile('UST − SGS 10Y', fmtNum((u.v - g.v) * 100, 0) + 'bp', 'US yield premium', 'month-end ' + monthLab(g.t)); }
  if (has('USDSGD')) { const s = S.USDSGD, a = asOf(s, state.to), b = asOf(s, addMonths(a.t, -1)); tile('USD/SGD', fmtNum(a.v, 4), `1M ${fmtChg(s, chg(s, b.v, a.v))}`, 'Yahoo Finance · ' + nice(a.t)); }
  const sn = sneerProxy(); if (sn && sn.t.length > 30) { const i = idxLE(sn, state.to); const pace = (Math.pow(sn.v[i] / sn.v[i - 26], 2) - 1) * 100;
    tile('S$NEER proxy pace', sign(pace) + fmtNum(Math.abs(pace), 1) + '% a yr', 'over 26 weeks', 'dashboard estimate'); }
  if (has('SG_CORE_YOY')) { const a = asOf(S.SG_CORE_YOY, state.to); tile('MAS core inflation', fmtNum(a.v, 1) + '%', has('SG_CPI_YOY') ? `headline ${fmtNum(asOf(S.SG_CPI_YOY, state.to).v, 1)}%` : '', 'SingStat · ' + monthLab(a.t)); }
  if (has('AU_CASH')) { const a = asOf(S.AU_CASH, state.to); tile('RBA cash rate', fmtNum(a.v, 2) + '%', has('AU_TRIM_YOY') ? `trimmed-mean CPI ${fmtNum(asOf(S.AU_TRIM_YOY, state.to).v, 1)}%` : '', 'RBA · ' + monthLab(a.t)); }
  yv('AU_10Y', 'Australia 10Y yield');
}
function seriesCard(ids, fmt, axisFmt, opts = {}) {
  return c => { const ok = ids.filter(id => has(id)); if (!ok.length) return setEmpty(c, 'Waiting for data.');
    const cc = ok.map(id => id.slice(0, 3)), byCountry = ok.length >= 3 && ok.every(id => countryCol(id)) && new Set(cc).size === ok.length;   // country comparisons (one series per economy): each keeps its colour; several series of one economy get the normal palette
    drawLines(c, ok.map((id, i) => ({ name: S[id].label, data: pts(S[id], state.from, state.to), color: byCountry ? countryCol(id) : col(i) })), { fmt, axisFmt, endLabels: ok.length < 3, ...opts });
    setSource(c, srcOf(ok)); if (opts.note) setNote(c, opts.note); };
}
const pct1 = v => fmtNum(v, 1) + '%', pct2 = v => fmtNum(v, 2) + '%', pct0 = v => fmtNum(v, 0) + '%';
// Design plan 11, chart 4 (owner's request, 7 Dec 2026): average hourly earnings of all private employees against CPI, both % on a
// year, with the gap between them shaded (one tint while wages rise faster, the other while prices do) and NBER recession bands.
// The earnings series starts in Mar 2006, so the lines start in Mar 2007; nothing is spliced in front of it.
function renderUsRealWage(c) {
  if (!has('AHE', 'CPI')) return setEmpty(c, 'Hourly earnings arrive with the next data refresh.');
  const w = yoyOf('AHE'), p = yoyOf('CPI'), nW = 'Hourly earnings, % on a year', nP = 'Consumer prices (CPI), % on a year', cW = col(0), cP = col(1);
  drawLines(c, [{ name: nW, data: breakGaps(pts(w, state.from, state.to)), color: cW }, { name: nP, data: breakGaps(pts(p, state.from, state.to)), color: cP }],
    { fmt: v => sign(v) + fmtNum(Math.abs(v), 1) + '%', axisFmt: v => fmtNum(v, 0) + '%', zero: true, endLabels: false, areas: recessionAreas(state.from, state.to) });
  // the gap: months both have, stacked so that the shading runs from the lower line to the higher one
  const pm = new Map(p.t.map((t, i) => [t, p.v[i]])), G = [];
  w.t.forEach((t, i) => { const y = pm.get(t); if (y != null && w.v[i] != null) G.push([t, w.v[i], y]); });
  const inR = G.filter(([t]) => t >= state.from && t <= state.to), base = breakGaps(inR.map(([t, a, b]) => [t, Math.min(a, b)]));
  const gapSer = (name, data, color) => ({ name, type: 'line', data, stack: 'gap', stackStrategy: 'all', symbol: 'none', silent: true, z: 1,
    lineStyle: { width: 0 }, areaStyle: color ? { color: hexA(color, 0.16) } : { opacity: 0 }, emphasis: { disabled: true } });
  const hide = ['·base', '·wages ahead', '·prices ahead'];
  c.inst.setOption({ legend: { data: [nW, nP] },
    tooltip: { formatter: (f => ps => f((Array.isArray(ps) ? ps : [ps]).filter(x => !hide.includes(x.seriesName))))(tipFormatter(v => sign(v) + fmtNum(Math.abs(v), 1) + '%')) },
    series: [{}, {}, gapSer(hide[0], base), gapSer(hide[1], breakGaps(inR.map(([t, a, b]) => [t, Math.max(a - b, 0)])), cW), gapSer(hide[2], breakGaps(inR.map(([t, a, b]) => [t, Math.max(b - a, 0)])), cP)] });
  if (!G.length) return;
  const [L, a, b] = G[G.length - 1], gap = a - b, up = gap >= 0;
  let k = G.length - 1; while (k > 0 && (G[k - 1][1] - G[k - 1][2] >= 0) === up) k--;
  const run = G.length - k, since = G[k][0];
  const r = inR.length ? inR.reduce((m, x) => x[1] - x[2] < m[1] - m[2] ? x : m) : null;
  setNote(c, `In ${monthLab(L)} hourly earnings were up ${fmtNum(a, 1)}% on a year and consumer prices ${fmtNum(b, 1)}%: wages ${up ? 'ahead' : 'behind'} by ${fmtNum(Math.abs(gap), 1)} points, `
    + `${run > 1 ? `for ${run} months in a row (since ${monthLab(since)})` : 'for the first month'}.`
    + (r && r[1] - r[2] < 0 ? ` Over the range shown, prices were furthest ahead in ${monthLab(r[0])}, by ${fmtNum(r[2] - r[1], 1)} points.` : '')
    + ' Average hourly earnings of all private employees (BLS) and the consumer price index for all urban consumers (BLS), both seasonally adjusted, each against the same month a year before. '
    + 'Shaded in the earnings colour while wages rise faster than prices, in the prices colour while prices do; grey bands are US recessions (NBER). '
    + 'The earnings series begins in March 2006, so the lines begin in March 2007 and cover two recessions. In 2020 the average jumped because lower-paid jobs were lost first, not because pay rose.');
  setSource(c, 'BLS via FRED (CES0500000003 average hourly earnings, CPIAUCSL consumer prices); recession shading NBER (USREC); calculated');
}
// Design plan 12, Step 0: points [t, v] of a monthly series with a break (a null) wherever a month is missing, so a line never joins
// across a month that was never published (US CPI, October 2025) or a year a source left out (India in Treasury's 2005 table)
function breakGaps(p, maxGap = 45 * DAY) { const out = []; p.forEach(([t, v], i) => { if (i && t - p[i - 1][0] > maxGap) out.push([p[i - 1][0] + 15 * DAY, null]); out.push([t, v]); }); return out; }
function yoyOf(id, k = 12) {   // YoY % of a monthly index series (cached)
  const key = id + '_YOYc'; if (S[key]) return S[key];
  const s = S[id], t = [], v = [], f = freqOf(s);
  if ((f === 'm' && k === 12) || (f === 'q' && k === 4)) {   // monthly and quarterly: against the same month a year before, matched by date, so a month
    const ym = x => { const d = new Date(x); return d.getUTCFullYear() * 12 + d.getUTCMonth(); }, m = new Map(s.t.map((x, i) => [ym(x), s.v[i]]));   // never published
    for (let i = 0; i < s.t.length; i++) { const p = m.get(ym(s.t[i]) - 12); if (p) { t.push(s.t[i]); v.push((s.v[i] / p - 1) * 100); } }   // (CPI, Oct 2025) leaves a gap, never a 13-month change
  } else for (let i = k; i < s.t.length; i++) if (s.v[i - k]) { t.push(s.t[i]); v.push((s.v[i] / s.v[i - k] - 1) * 100); }   // weekly (CARTS: 48 rows) and daily: by rows
  return (S[key] = { ...s, id: key, label: s.label.replace(/ \(DOSM\)$/, '') + ' YoY', unit: '%', t, v });
}
// MYR against the currencies Malaysian clients care about: + = ringgit stronger
const MYR_VS = [['USD', 'US dollar'], ['SGD', 'Singapore dollar'], ['EUR', 'Euro'], ['GBP', 'Pound'], ['JPY', 'Yen'], ['AUD', 'Australian dollar'], ['CNY', 'Chinese yuan']];
function myrCross(ccy) {   // value of 1 MYR in ccy, daily
  const key = 'MYR_IN_' + ccy; if (S[key]) return S[key];
  const base = S.USDMYR, t = [], v = [];
  if (!base) return null;
  for (const x of base.t) { const a = usdPerUnit('MYR', x), b = usdPerUnit(ccy, x); if (a != null && b != null) { t.push(x); v.push(a / b); } }
  return (S[key] = { id: key, label: `MYR in ${ccy}`, unit: ccy, kind: 'price', source: 'Cross rates calculated from Bank Negara Malaysia (USD/MYR, 5pm) and Yahoo Finance (USD crosses)', t, v });
}
function renderMyrFx(c) {
  if (!has('USDMYR')) return setEmpty(c, 'Waiting for FX data.');
  const list = [];
  MYR_VS.forEach(([ccy, name], i) => {
    const s = ccy === 'USD' ? { t: S.USDMYR.t, v: S.USDMYR.v.map(x => 1 / x) } : myrCross(ccy); if (!s || !s.t.length) return;
    const p = pts(s, state.from, state.to), b = asOf(s, state.from) || (p[0] && { v: p[0][1] }); if (!b) return;
    list.push({ name: 'vs ' + name, data: p.map(([t, v]) => [t, v / b.v * 100]), color: col(i) });
  });
  drawLines(c, list, { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0), hlines: [{ y: 100, label: '' }], endLabels: false });
  const last = list.map(l => [l.name, l.data.length ? l.data[l.data.length - 1][1] - 100 : null]).filter(x => x[1] != null).sort((a, b) => b[1] - a[1]);
  setNote(c, `Ringgit value in each currency, 100 on ${nice(state.from)}; up = MYR stronger. Over this range: ${last.map(([n, v]) => `${n.replace('vs ', '')} ${sign(v)}${fmtNum(Math.abs(v), 1)}%`).join(', ')}.`);
  setSource(c, 'Bank Negara Malaysia (USD/MYR, 5pm); Yahoo Finance (SGD=X, EURUSD=X, GBPUSD=X, JPY=X, AUDUSD=X, CNY=X); cross rates calculated');
}
function renderMyrTable(c) {
  if (!has('USDMYR')) return setEmpty(c, 'Waiting for FX data.');
  const b = htmlBody(c);
  const cols = [['1W', t => t - 7 * DAY], ['1M', t => addMonths(t, -1)], ['3M', t => addMonths(t, -3)], ['YTD', t => Date.UTC(new Date(t).getUTCFullYear() - 1, 11, 31)], ['1Y', t => addMonths(t, -12)]];
  const tbl = el('table', { class: 'perf' }), hr = el('tr', {}, el('th', { text: 'Rate' }), el('th', { text: 'Last' }));
  cols.forEach(([k]) => hr.append(el('th', { text: k }))); tbl.append(el('thead', {}, hr));
  const tb = el('tbody'), csv = [['Rate', 'Last', ...cols.map(x => x[0])]], pos = tok('--pos'), neg = tok('--neg');
  for (const [ccy] of MYR_VS) {
    // quote as MYR per unit of foreign currency (how Malaysians read it), change shown as MYR strength
    const s = ccy === 'USD' ? S.USDMYR : (() => { const x = myrCross(ccy); return x && { ...x, v: x.v.map(y => 1 / y) }; })();
    if (!s || !s.t.length) continue;
    const a = asOf(s, state.to); if (!a) continue;
    const label = `${ccy}/MYR` + (ccy === 'JPY' ? ' (per 100)' : ''), mult = ccy === 'JPY' ? 100 : 1;
    const tr = el('tr', { class: 'row' }, el('td', { text: label }), el('td', { text: fmtNum(a.v * mult, 4) })), row = [label, (a.v * mult).toFixed(4)];
    for (const [, fn] of cols) {
      const p = asOf(s, fn(a.t)), v = p ? (p.v / a.v - 1) * 100 : null;   // + = MYR stronger
      tr.append(el('td', { class: 'heat', text: v == null ? '–' : sign(v) + fmtNum(Math.abs(v), 1) + '%', style: v ? `background:${hexA(v > 0 ? pos : neg, Math.min(1, Math.abs(v) / 5) * 0.42)}` : '' }));
      row.push(v == null ? '' : v.toFixed(2));
    }
    tb.append(tr); csv.push(row);
  }
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl));
  c.csv = csv;
  setNote(c, `Ringgit per unit of each currency, as of ${nice(state.to)}. Changes are MYR strength: green = the ringgit gained against that currency.`);
}
function renderAuDiff(c) {
  if (!has('AU_2Y', 'UST2Y', 'AUDUSD')) return setEmpty(c, 'Waiting for data.');
  const d = combine(S.AU_2Y, S.UST2Y, (a, b) => (a - b) * 100, {}, 5 * DAY);
  drawPair(c, { name: 'Australia − US 2Y yield (bp)', data: pts(d, state.from, state.to) }, { name: 'AUD/USD', data: pts(S.AUDUSD, state.from, state.to) },
    { fmtA: v => fmtNum(v, 0) + 'bp', fmtB: v => fmtNum(v, 4), axisA: v => fmtNum(v, 0), axisB: v => fmtNum(v, 2), zeroA: true });
  const a = asOf(d, state.to);
  setNote(c, `Short-rate gap between Australia and the US against the Aussie dollar. A wider gap in Australia's favour usually supports AUD.${a ? ` Latest gap ${sign(a.v)}${fmtNum(Math.abs(a.v), 0)}bp.` : ''}`);
  setSource(c, 'Reserve Bank of Australia (F2, FCMYGBAG2D); US Treasury / FRED (2Y); Yahoo Finance (AUDUSD=X)');
}
function bandCard(ids, fmt, axisFmt, band, label) {   // lines plus a shaded target band
  return c => {
    seriesCard(ids, fmt, axisFmt, { zero: true })(c);
    if (!c.inst || c.chartEl.hidden) return;
    c.inst.setOption({ series: [{ markArea: { silent: true, itemStyle: { color: hexA(tok('--good'), 0.12) }, data: [[{ yAxis: band[0], name: label, label: { color: tok('--muted'), fontSize: 11, position: 'insideTopLeft' } }, { yAxis: band[1] }]] } }] });
  };
}
const segCard = (key, modes) => c => {   // modes: {mode: [ids, sub, {opts}]}
  const [ids, sub, opts = {}] = modes[state[key]];
  c.subEl.textContent = sub; seriesCard(ids, opts.fmt || pct1, opts.axisFmt || pct0, { zero: opts.zero !== false, ...opts })(c);
};
function renderMyMoney(c) {   // Bank Negara's own portal since 23 Dec 2026, from 1998
  seriesCard(['MY_M2_YOY', 'MY_M3_YOY'], pct1, pct0, { zero: true })(c); if (!has('MY_M2_YOY', 'MY_M3_YOY')) return;
  const a = asOf(S.MY_M3_YOY, state.latest), b = asOf(S.MY_M2_YOY, state.latest); if (!a || !b) return;
  setNote(c, `Malaysia's M3 grew ${fmtNum(a.v, 1)}% on a year in ${monthLab(a.t)} and M2 ${fmtNum(b.v, 1)}%. M3 is the better long record: in 2004 to 2006 deposits already in M3 moved into M2, so M2 jumped by up to a third on a year while M3 grew steadily.`);
}
function buildAsia() {
  const g = $('#asiaGrid');
  // ---------------- Malaysia
  g.append(el('h3', { class: 'section', text: 'Malaysia' }));
  makeCard(g, { key: 'myrfx', title: 'Ringgit vs major currencies', wide: true, sub: 'MYR against USD, SGD, EUR, GBP, JPY, AUD and CNY.', render: renderMyrFx });
  makeCard(g, { key: 'myrtbl', title: 'Ringgit cross rates', range: false, sub: 'MYR per unit of each currency, and how far the ringgit has moved.', source: 'Bank Negara Malaysia (USD/MYR, 5pm); Yahoo Finance (USD crosses); cross rates calculated', render: renderMyrTable });
  makeCard(g, { key: 'myrates', title: 'Malaysia: OPR and inflation', sub: 'Overnight Policy Rate and CPI (headline and core), year-on-year %.', render: seriesCard(['MY_OPR', 'MY_CPI_YOY', 'MY_CORE_YOY'], pct2, pct1, { zero: true }) });
  makeCard(g, { key: 'mylend', title: 'Malaysia: bank lending and deposit rates', sub: 'Commercial banks, weighted averages, against the OPR.', render: seriesCard(['MY_OPR', 'MY_BR', 'MY_ALR', 'MY_FD12'], pct2, pct1, { endLabels: false }) });
  state.myLead = 'yoy';
  makeCard(g, { key: 'mylead', title: 'Malaysia: leading indicators (DOSM)', seg: { key: 'myLead', options: [['yoy', 'Growth'], ['level', 'Index'], ['diff', 'Diffusion']] },
    render: c => {
      const m = state.myLead;
      if (m === 'diff') { c.subEl.textContent = 'Share of leading-index components rising, %. Above 50 = broad improvement.';
        seriesCard(['MY_LEAD_DIFF'], pct0, pct0)(c); if (c.inst && !c.chartEl.hidden) c.inst.setOption({ series: [{ markLine: { silent: true, symbol: 'none', data: [{ yAxis: 50, lineStyle: { color: tok('--muted'), type: 'dashed' }, label: { formatter: '50', color: tok('--muted') } }] } }] }); return; }
      if (m === 'level') { c.subEl.textContent = 'Leading, coincident and lagging indices (2015 = 100).'; return seriesCard(['MY_LEADING', 'MY_COINCIDENT', 'MY_LAGGING'], v => fmtNum(v, 1), v => fmtNum(v, 0))(c); }
      c.subEl.textContent = 'Year-on-year %. The leading index tends to turn about 4–6 months before the economy (coincident index).';
      if (!has('MY_LEADING', 'MY_COINCIDENT')) return setEmpty(c, 'Waiting for data.');
      const A = yoyOf('MY_LEADING'), B = yoyOf('MY_COINCIDENT');
      drawLines(c, [{ name: 'Leading index YoY', data: pts(A, state.from, state.to) }, { name: 'Coincident index YoY', data: pts(B, state.from, state.to) }], { fmt: pct1, axisFmt: pct0, zero: true });
      setSource(c, 'DOSM via OpenDOSM (economic_indicators); YoY calculated');
    } });
  state.myMode = 'infl';
  makeCard(g, { key: 'mygrowth', title: 'Malaysia: activity', seg: { key: 'myMode', options: [['infl', 'Production'], ['retail', 'Retail'], ['gdp', 'GDP'], ['jobs', 'Jobs']] },
    render: segCard('myMode', { infl: [['MY_IPI_YOY'], 'Industrial production, year-on-year %.'], retail: [['MY_RETAIL_YOY'], 'Wholesale & retail trade volume, year-on-year %.'],
      gdp: [['MY_GDP_YOY'], 'Real GDP, year-on-year % (quarterly).'], jobs: [['MY_UNEMP'], 'Unemployment rate, monthly.', { zero: false, fmt: pct1, axisFmt: pct1 }] }) });
  state.myTrade = 'growth';
  makeCard(g, { key: 'mytrade', title: 'Malaysia: trade', seg: { key: 'myTrade', options: [['growth', 'Exports & imports'], ['bal', 'Trade balance']] },
    render: segCard('myTrade', { growth: [['MY_EXPORTS_YOY', 'MY_IMPORTS_YOY'], 'Year-on-year % of 3-month sums (RM).'],
      bal: [['MY_TRADE_BAL', 'MY_TRADE_BAL_3M'], 'Exports minus imports, RM billion: monthly and 3-month average.', { fmt: v => 'RM ' + fmtNum(v, 1) + 'bn', axisFmt: v => fmtNum(v, 0) }] }) });
  makeCard(g, { key: 'myprices', title: 'Malaysia: price pressure', sub: 'Consumer and producer prices, year-on-year %.', render: seriesCard(['MY_CPI_YOY', 'MY_CORE_YOY', 'MY_PPI_YOY'], pct1, pct0, { zero: true }) });
  makeCard(g, { key: 'mymoney', title: 'Malaysia: money supply', sub: 'Broad money (M2, M3), year-on-year %.', render: renderMyMoney });
  // ---------------- Singapore
  g.append(el('h3', { class: 'section', text: 'Singapore' }));
  makeCard(g, { key: 'sgrates', title: 'Singapore rates', sub: 'SORA, 3M compounded SORA and SGS yields, monthly (end of period).', render: seriesCard(['SORA', 'SORA3M', 'SGS2Y', 'SGS10Y'], pct2, pct1) });
  makeCard(g, { key: 'sgust', title: 'SGS vs US Treasury 10Y', sub: 'Singapore government 10Y (monthly) against UST 10Y (daily).', render: c => {
    seriesCard(['SGS10Y', 'UST10Y'], pct2, pct1)(c);
    if (has('SGS10Y', 'UST10Y')) { const gg = asOf(S.SGS10Y, state.to); if (gg) { const u = asOf(S.UST10Y, gg.t + 31 * DAY); setNote(c, `Latest month-end: SGS 10Y ${fmtNum(gg.v, 2)}% vs UST 10Y ${fmtNum(u.v, 2)}%, a ${fmtNum((u.v - gg.v) * 100, 0)}bp US premium.`); } } } });
  makeCard(g, { key: 'sghedge', title: 'UST 10Y for an SGD investor', sub: 'Treasuries hedged back into SGD, against SGS 10Y.',
    source: 'US Treasury (3M, 10Y); MAS via SingStat (M700071: compounded SORA 3M, SGS 10Y); hedged yield calculated', render: renderSgHedge });
  makeCard(g, { key: 'sneer', title: 'S$NEER proxy', sub: 'Trade-weighted SGD (dashboard estimate) and its pace of appreciation.',
    source: 'Dashboard estimate from Yahoo Finance FX (SGD=X, CNY=X, MYR=X, EURUSD=X, TWD=X, JPY=X, IDR=X, KRW=X, HKD=X, THB=X, INR=X, AUDUSD=X, PHP=X, GBPUSD=X)', render: renderSneer });
  makeCard(g, { key: 'sginfl', title: 'Singapore inflation', sub: 'Headline CPI and MAS core inflation, year-on-year %.', render: seriesCard(['SG_CPI_YOY', 'SG_CORE_YOY'], pct1, pct1, { zero: true }) });
  makeCard(g, { key: 'sggrowth', title: 'Singapore activity', seg: { key: 'sgGrowth', options: [['nodx', 'NODX'], ['gdp', 'GDP'], ['jobs', 'Jobs'], ['bexp', 'Surveys']] },
    render: segCard('sgGrowth', { nodx: [['SG_NODX_YOY', 'SG_NODX_CN_YOY', 'SG_NODX_US_YOY'], 'Non-oil domestic exports, YoY % of 3-month sums: total, to China, to the US.'],
      gdp: [['SG_GDP_YOY'], 'Real GDP, year-on-year % (quarterly).'], jobs: [['SG_UNEMP'], 'Unemployment rate, seasonally adjusted (quarterly).', { zero: false, fmt: pct1, axisFmt: pct1 }],
      bexp: [['SG_BEXP_MFG', 'SG_BEXP_SVC'], 'Six-month business outlook, quarterly: net % of firms expecting better minus worse (Singapore’s PMI has no data feed).', { fmt: v => sign(v) + fmtNum(Math.abs(v), 0), axisFmt: v => fmtNum(v, 0) }] }) });
  // ---------------- Australia
  g.append(el('h3', { class: 'section', text: 'Australia' }));
  makeCard(g, { key: 'aurates', title: 'Australia: RBA cash rate and bond yields', sub: 'Cash rate target, 3M bank bills, 2Y and 10Y government bonds.', render: seriesCard(['AU_CASH', 'AU_3M', 'AU_2Y', 'AU_10Y'], pct2, pct1, { endLabels: false }) });
  makeCard(g, { key: 'auinfl', title: 'Australia: inflation vs RBA target', sub: 'Headline and trimmed-mean CPI, year-on-year % (quarterly). Shaded: the RBA 2–3% target band.', render: bandCard(['AU_CPI_YOY', 'AU_TRIM_YOY'], pct1, pct0, [2, 3], 'RBA target 2–3%') });
  makeCard(g, { key: 'audiff', title: 'AUD/USD vs the Australia − US 2Y gap', render: renderAuDiff });   // half width: pairs with iron ore in Australia → Markets
  state.auMode = 'jobs';
  makeCard(g, { key: 'augrowth', title: 'Australia: activity and credit', seg: { key: 'auMode', options: [['jobs', 'Jobs'], ['gdp', 'GDP'], ['credit', 'Credit'], ['ext', 'Trade']] },
    render: segCard('auMode', { jobs: [['AU_UNEMP', 'AU_EMP_YOY'], 'Unemployment rate (SA) and employment growth YoY, %.'], gdp: [['AU_GDP_YOY'], 'Real GDP, year-on-year % (quarterly).'],
      credit: [['AU_CREDIT_YOY', 'AU_HOUSING_YOY', 'AU_BROAD_YOY'], 'Total credit, housing credit and broad money, 12-month growth %.'],
      ext: [['AU_EXP_YOY'], 'Exports in USD, year-on-year %. Australia is a large commodity exporter, so this tracks iron ore, coal and LNG demand from Asia.'] }) });
  makeCard(g, { key: 'autot', title: 'Australia: terms of trade and the AUD', sub: 'Export prices relative to import prices (quarterly) and the trade-weighted AUD.', render: c => {
    if (!has('AU_TOT')) return setEmpty(c, 'Waiting for data.');
    if (has('AU_TWI')) drawPair(c, { name: 'Terms of trade', data: pts(S.AU_TOT, state.from, state.to) }, { name: 'AUD trade-weighted index', data: pts(S.AU_TWI, state.from, state.to) },
      { fmtA: v => fmtNum(v, 1), fmtB: v => fmtNum(v, 1), axisA: v => fmtNum(v, 0), axisB: v => fmtNum(v, 0) });
    else seriesCard(['AU_TOT'], v => fmtNum(v, 1), v => fmtNum(v, 0))(c);
    setSource(c, srcOf(['AU_TOT', 'AU_TWI'])); } });
  // ---------------- Asia ex-Japan / China comparisons
  g.append(el('h3', { class: 'section', text: 'Across Asia' }));
  makeCard(g, { key: 'ax_cpi', title: 'Inflation across Asia-Pacific', sub: 'Headline CPI, year-on-year %.', render: seriesCard(['MY_CPI_YOY', 'SG_CPI_YOY', 'AU_CPI_YOY', 'KR_CPI_YOY', 'TW_CPI_YOY', 'IN_CPI_YOY', 'ID_CPI_YOY', 'CN_CPI_YOY', 'JP_CPI_YOY'], pct1, pct0, { zero: true, endLabels: false }) });
  makeCard(g, { key: 'ax_exp', title: 'Exports across Asia-Pacific', sub: 'Year-on-year %. Korea is the global trade bellwether: it reports first each month.', render: seriesCard(['KR_EXP_YOY', 'TW_EXP_YOY', 'CN_EXP_YOY', 'JP_EXP_YOY', 'MY_EXPORTS_YOY', 'SG_NODX_YOY', 'IN_EXP_YOY', 'ID_EXP_YOY', 'AU_EXP_YOY'], pct1, pct0, { zero: true, endLabels: false }) });
  makeCard(g, { key: 'ax_10y', title: '10-year government bond yields', sub: 'Monthly (OECD, MAS) and daily (RBA, US Treasury, MOF Japan).', render: seriesCard(['UST10Y', 'AU_10Y', 'KR_10Y', 'IN_10Y', 'CN_10Y', 'SGS10Y', 'JGB10Y'], pct2, pct1, { endLabels: false }) });
  makeCard(g, { key: 'ax_short', title: 'Policy and short rates', sub: 'Policy rates and 3-month money-market rates, %.', render: seriesCard(['MY_OPR', 'SORA3M', 'AU_CASH', 'KR_3M', 'IN_3M', 'CN_3M', 'JP_CALL'], pct2, pct1, { endLabels: false }) });
  makeCard(g, { key: 'ax_ip', title: 'Industrial production', sub: 'Year-on-year %.', render: seriesCard(['MY_IPI_YOY', 'KR_IP_YOY', 'TW_IP_YOY', 'IN_IP_YOY', 'ID_IP_YOY', 'JP_IP_YOY'], pct1, pct0, { zero: true, endLabels: false }) });
  makeCard(g, { key: 'ax_conf', title: 'Business and consumer confidence', sub: 'Survey balances (optimists minus pessimists, %) as published by the OECD. Above 0 = more optimists.',
    render: seriesCard(['KR_BCI', 'CN_BCI', 'AU_CCI', 'ID_CCI'], v => fmtNum(v, 1), v => fmtNum(v, 0), { endLabels: false, zero: true }) });
  // ---------------- FX
  g.append(el('h3', { class: 'section', text: 'Asian currencies' }));
  makeCard(g, { key: 'asiafx', title: 'Asian FX vs USD', render: renderAsiaFx });
  makeCard(g, { key: 'fx_carry', title: 'Asian FX: carry and value', wide: true, range: false, render: renderFxCarry });
  makeCard(g, { key: 'asiaidx', title: 'Asia FX index vs USD', sub: 'Broad Asian currency strength against the dollar.', render: renderAsiaIdx });
}
const ASIA_CARDS = ['myrfx', 'myrtbl', 'myrates', 'mylend', 'mylead', 'mygrowth', 'mytrade', 'myprices', 'mymoney', 'sgrates', 'sgust', 'sghedge', 'sneer', 'sginfl', 'sggrowth',
  'aurates', 'auinfl', 'audiff', 'augrowth', 'autot', 'ax_cpi', 'ax_exp', 'ax_10y', 'ax_short', 'ax_ip', 'ax_conf', 'asiafx', 'asiaidx'];
const ASIA_KPI = { Malaysia: ['Malaysia: above 200-day', 'Malaysia OPR', 'USD/MYR', 'FBM KLCI', 'Malaysia leading index', 'Best sector (3M)', 'Worst sector (3M)', 'Sectors beating KLCI (3M)'], Singapore: ['STI', 'Singapore: above 200-day', '3M compounded SORA', 'SGS 10Y yield', 'UST − SGS 10Y', 'USD/SGD', 'S$NEER proxy pace', 'MAS core inflation'],
  Australia: ['RBA cash rate', 'Australia 10Y yield'], Korea: ['KOSPI', 'USD/KRW', 'Korea 10Y yield', 'Korea CPI', 'Korea exports'],
  Taiwan: ['Taiwan Weighted', 'USD/TWD', 'Taiwan exports', 'Taiwan CPI', 'Taiwan GDP'],
  India: ['Nifty 50', 'USD/INR', 'India 10Y yield', 'India CPI', 'India GDP'], 'What leads': ['Leading indices rising', 'Korea leading index', 'Brent, YoY', 'US dollar (DXY), YoY', 'KOSPI'] };
const ASIA_KPI_MIX = ['FBM KLCI', 'KOSPI', 'Taiwan Weighted', 'Nifty 50', 'USD/MYR', 'USD/SGD', 'USD/KRW', 'USD/TWD', 'USD/INR'];
// Asia ex-Japan: the overview compares the region; each country has its own page (sidebar children of Asia ex-Japan)
const ASIA_PAGES = { my: 'Malaysia', sg: 'Singapore', cn: 'China', kr: 'Korea', tw: 'Taiwan', in: 'India' };
ASIA_KPI.China = ['CSI 300', 'USD/CNY', 'China CPI YoY', 'China 10Y yield', 'China exports YoY'];
function renderAsia() {
  regionKpis(); asiaMoreKpis(); mySectorTiles();
  const lab = SUBTABS.asia[state.sub.asia || 0][0];
  filterKpis('#asiaKpis', l => (ASIA_KPI[lab] || ASIA_KPI_MIX).includes(l) ? '*' : '');
  renderPanel('asia');
}
function renderCountry(tab) {
  const box = $('#' + tab + 'Kpis'), want = ASIA_KPI[ASIA_PAGES[tab]] || [];
  box.replaceChildren();
  if (tab === 'cn') cnjpKpis(box); else { regionKpis(box); asiaMoreKpis(box); if (tab === 'my') mySectorTiles(box); }
  if (tab === 'my' || tab === 'sg') brTile(box, tab.toUpperCase());
  box.querySelectorAll('.kpi').forEach(k => { k.hidden = !want.includes(k.querySelector('.k-label').textContent); });
  renderPanel(tab);
}
let NEWS = null;
state.newsCat = 'All'; state.newsQ = '';
// Headlines: a fast lane (the "live-news" branch, refreshed every 10 minutes by .github/workflows/news.yml)
// with the copy published on the site as a fallback; whichever is newer wins.
const REPO_PATH = location.hostname.endsWith('github.io')
  ? `${location.hostname.split('.')[0]}/${location.pathname.split('/').filter(Boolean)[0] || ''}` : 'CL272/strategist-dashboard';
const LIVE_NEWS = `https://raw.githubusercontent.com/${REPO_PATH}/live-news/news.json`;
async function loadNews() {
  const get = async u => { try { const r = await fetch(u, { cache: 'no-store' }); return r.ok ? await r.json() : null; } catch (e) { return null; } };
  const [live, site] = await Promise.all([get(LIVE_NEWS + '?t=' + Date.now()), get('data/news.json?t=' + Date.now())]);
  const best = [live, site].filter(x => x && x.items).sort((a, b) => (b.updated_utc || '').localeCompare(a.updated_utc || ''))[0];
  if (best) { const fresh = !NEWS || best.updated_utc !== NEWS.updated_utc; NEWS = best; NEWS.via = best === live ? 'live' : 'site'; state.newsFresh = fresh; }
  state.newsChecked = Date.now();
}
const newsAge = () => { if (!NEWS || !NEWS.updated_utc) return ''; const t = Date.parse(NEWS.updated_utc.replace(' UTC', 'Z').replace(' ', 'T')); return isNaN(t) ? NEWS.updated_utc : `${timeAgo(t)} (${new Date(t + 8 * 3600e3).toISOString().slice(11, 16)} SGT)`; };
function timeAgo(t) {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 60 ? `${Math.max(m, 0)}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
}
function newsList(items, limit) {
  const ul = el('ul', { class: 'news' });
  for (const n of items.slice(0, limit)) {
    const t = n.t ? Date.parse(n.t) : null;
    ul.append(el('li', {},
      el('span', { class: 'n-meta', title: t ? new Date(t).toLocaleString() : '' }, el('b', { text: t ? timeAgo(t) : '' }), ` · ${n.source}`),
      el('a', { href: n.link, target: '_blank', rel: 'noopener noreferrer', text: n.title })));
  }
  return ul;
}
function renderNews() {
  const box = $('#newsBody'); box.replaceChildren();
  if (!NEWS || !NEWS.items) { box.append(el('div', { class: 'empty', text: 'Headlines arrive with the next run (every 30 minutes).' })); return; }
  const cats = ['All', ...new Set(NEWS.items.map(n => n.cat))];
  const bar = el('div', { class: 'controls' });
  const seg = el('div', { class: 'presets' });
  for (const c of cats) seg.append(el('button', { type: 'button', text: c, class: c === state.newsCat ? 'on' : '', onclick: () => { state.newsCat = c; renderNews(); } }));
  const q = el('input', { type: 'search', placeholder: 'Filter headlines (e.g. Fed, China, oil)', value: state.newsQ, 'aria-label': 'Filter headlines' });
  q.addEventListener('input', () => { state.newsQ = q.value; const pos = q.selectionStart; renderNews(); const nq = $('#newsBody input[type=search]'); nq.focus(); nq.setSelectionRange(pos, pos); });
  const refresh = el('button', { class: 'ghost', type: 'button', text: '↻ Refresh', onclick: async () => {
    refresh.textContent = 'Checking…'; refresh.disabled = true; await loadNews(); state.newsMsg = Date.now(); renderNews(); } });
  bar.append(seg, q, refresh);
  const ql = state.newsQ.trim().toLowerCase();
  const items = NEWS.items.filter(n => (state.newsCat === 'All' || n.cat === state.newsCat) && (!ql || n.title.toLowerCase().includes(ql) || n.source.toLowerCase().includes(ql)));
  const ok = Object.entries(NEWS.feeds || {}).filter(([, v]) => v.startsWith('ok')).map(([k]) => k);
  const bad = Object.entries(NEWS.feeds || {}).filter(([, v]) => !v.startsWith('ok')).map(([k]) => k);
  box.append(bar,
    el('p', { class: 'muted small', text: (state.newsMsg && Date.now() - state.newsMsg < 60000 ? (state.newsFresh ? '✓ New headlines loaded. ' : '✓ Checked just now: no newer batch yet. ') : '') +
      `Headlines collected ${newsAge()}; new batches arrive about every 10 minutes and the page checks on its own every 10 minutes. ${items.length} of ${NEWS.items.length} shown. Links open the original publisher; paywalls may apply.` }),
    newsList(items, state.newsAll ? items.length : 40),
    items.length > 40 && !state.newsAll ? el('button', { class: 'ghost more-btn', type: 'button', text: `Show ${items.length - 40} more headlines`, onclick: () => { state.newsAll = true; renderNews(); } }) : '',
    el('p', { class: 'src', text: `Source: public RSS feeds: ${ok.join(', ')}.` + (bad.length ? ` Unavailable this run: ${bad.join(', ')}.` : '') }));
}
function renderHeadlinesCard(c) {   // Design plan 2: five headlines, the title on at most two lines, source and age under it
  const b = htmlBody(c);
  if (!NEWS || !NEWS.items) { b.append(el('div', { class: 'empty', text: 'Headlines arrive with the next run.' })); return; }
  b.append(el('ul', { class: 'rows hl' }, ...NEWS.items.slice(0, 5).map(n => { const t = n.t ? Date.parse(n.t) : null;
    return el('li', {}, el('a', { class: 't', href: n.link, target: '_blank', rel: 'noopener noreferrer', text: n.title, title: n.title }),
      el('span', { class: 'm', title: t ? new Date(t).toLocaleString() : '', text: `${n.source}${t ? ' · ' + timeAgo(t).replace(' ago', '') : ''}` })); })));
  const m = /^(\d{4}-\d\d-\d\d) (\d\d):(\d\d)/.exec(NEWS.updated_utc || ''), sgt = m ? new Date(Date.parse(m[1] + 'T' + m[2] + ':' + m[3] + ':00Z') + 8 * 3600e3) : null;
  b.append(el('div', { class: 'card-foot' }, el('span', { text: sgt ? `Refreshed ${String(sgt.getUTCHours()).padStart(2, '0')}:${String(sgt.getUTCMinutes()).padStart(2, '0')} SGT` : '' }),
    el('a', { href: '#', text: 'News →', onclick: e => { e.preventDefault(); setTab('news'); } })));
  setNote(c, '');
  setSource(c, 'Public RSS feeds: ' + Object.entries(NEWS.feeds || {}).filter(([, v]) => v.startsWith('ok')).map(([k]) => k).join(', '));
}

// ------------------------------------------------------------------ CHINA & JAPAN
state.cnConf = 'bci'; state.jpAct = 'output'; state.jpBoj = 'assets';
function cnjpKpis(box) {
  const tile = (label, val, delta, foot) => box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: label }), el('div', { class: 'k-value', text: val }),
    el('div', { class: 'k-delta', text: delta }), el('div', { class: 'k-asof', text: foot })));
  const lv = (id, label, fmt, dl) => { if (!has(id)) return; const s = S[id], a = asOf(s, state.to); if (!a) return; const b = asOf(s, addMonths(a.t, -3));
    tile(label, fmt(a.v), b ? `3M ${dl(a.v - b.v)}` : '', (s.source || '').split(' (')[0] + ' · ' + monthLab(a.t)); };
  const pp = d => sign(d) + fmtNum(Math.abs(d), 1) + 'pp', bp = d => sign(d) + fmtNum(Math.abs(d) * 100, 0) + 'bp', pt = d => sign(d) + fmtNum(Math.abs(d), 0) + 'pts';
  for (const [id, l, d] of [['CSI300', 'CSI 300 (ETF)', 3], ['USDCNY', 'USD/CNY', 4]]) if (has(id)) { const s2 = S[id], a = asOf(s2, state.to), b = asOf(s2, addMonths(a.t, -1));
    tile(l, fmtNum(a.v, d), b ? `1M ${fmtChg(s2, chg(s2, b.v, a.v))}` : '', 'Yahoo Finance · ' + nice(a.t)); }
  lv('CN_CPI_YOY', 'China CPI YoY', v => fmtNum(v, 1) + '%', pp);
  lv('CN_10Y', 'China 10Y yield', v => fmtNum(v, 2) + '%', bp);
  lv('CN_EXP_YOY', 'China exports YoY', v => sign(v) + fmtNum(Math.abs(v), 1) + '%', pp);
  lv('JP_CORE_YOY', 'Japan core CPI YoY', v => fmtNum(v, 1) + '%', pp);
  lv('JP_TANKAN_LM', 'Tankan large manufacturers', v => sign(v) + fmtNum(Math.abs(v), 0), pt);
  lv('JP_CALL', 'Japan call rate', v => fmtNum(v, 3) + '%', bp);
}
function idsCard(ids, fmt, axisFmt, opts = {}) {
  return c => { const ok = ids.filter(id => has(id)); if (!ok.length) return setEmpty(c, opts.empty || 'Waiting for data.');
    drawLines(c, ok.map((id, i) => ({ name: S[id].label, data: pts(S[id], state.from, state.to), color: col(i), extra: (opts.dashed || []).includes(id) ? { lineStyle: { width: 2, type: 'dashed', color: col(i) } } : {} })),
      { fmt, axisFmt, endLabels: ok.length < 3, ...opts });
    setSource(c, srcOf(ok)); if (opts.note) setNote(c, opts.note); };
}
function renderCnSpread(c) {
  if (!has('UST10Y', 'CN_10Y', 'USDCNY')) return setEmpty(c, 'Waiting for data.');
  const spread = pts(combine(S.CN_10Y, S.UST10Y, (cn, us) => (us - cn) * 100, {}, 40 * DAY), state.from, state.to);
  const f = pts(S.USDCNY, state.from, state.to), nm = 'US − China 10Y spread';
  drawPair(c, { name: nm, data: spread }, { name: 'USD/CNY', data: f },
    { fmtA: v => fmtNum(v, 0) + 'bp', fmtB: v => fmtNum(v, 4), axisA: v => fmtNum(v, 0) + 'bp', axisB: v => fmtNum(v, 2), zeroA: true });
  setSource(c, srcOf(['UST10Y', 'CN_10Y', 'USDCNY']) + '; spread calculated');
  setNote(c, 'China 10Y is a monthly average (OECD); UST 10Y daily, matched to the month. A US yield advantage over China puts weakening pressure on the yuan.');
}
// ------------------------------------------------------------------ ASIA EX-JAPAN: Korea, India, What leads
// Lead tests run live on the loaded history. A pair is called a lead only if: lead ≥ 2 months, |corr| ≥ 0.40 and at
// least 0.05 above the same-month figure, and the same sign (|corr| ≥ 0.25) in each half of the history.
function llCorrAt(A, B, k, lo = -Infinity, hi = Infinity) {
  const x = [], y = [];
  for (const [t, v] of A) { if (t < lo || t >= hi) continue; const w = B.get(addMonths(t, k)); if (w != null) { x.push(v); y.push(w); } }
  return x.length >= 36 ? pearson(x, y) : null;
}
const PUB_LAG = id => /^CLI_|^BCI_|^KR_LI_XSP/.test(id) ? 2 : /^MY_LEAD/.test(id) ? 3 : S[id] && /Yahoo/.test(S[id].source || '') ? 0 : /^(UST|DXY|BRENT|SOX|COPPER)/.test(id) ? 0
  // WP51: canary ratios and the dashboard's own option volumes are live; regional Fed surveys come out in the survey month;
  // JOLTS, OECD money and leading-index diffusion about two months late; Malaysian monthly data about two; BIS China credit about a year
  : /^(CAN_|SP_PC|NEWS_|LB_|PHILLY|EMPIRE|LD_OI|LD_PP|MY_FPX)/.test(id) ? 0 : /^(QUITS|JOLTS|LD_CLI_DIFF|LD_GC|LD_RNM6|LD_RBM6|MY_CARS|MY_ARR|MY_ELEC|MY_EXP_EE|MY_EXP_VOL)/.test(id) ? 2
  : /^(LD_CN_|CN_CREDIT)/.test(id) ? 12 : /^TIC_/.test(id) ? 2 : 1;   // Treasury's TIC tables: about seven weeks after the month
function leadStats(a, ma, b, mb, k) {
  if (!has(a, b)) return null;
  const A = llSeries(a, ma), B = llSeries(b, mb), ts = [...A.keys()].filter(t => B.has(addMonths(t, k))).sort((p, q) => p - q);
  if (ts.length < 72) return null;
  const mid = ts[Math.floor(ts.length / 2)], rk = llCorrAt(A, B, k), r0 = llCorrAt(A, B, 0), h1 = llCorrAt(A, B, k, -Infinity, mid), h2 = llCorrAt(A, B, k, mid, Infinity);
  let rev = null; for (let j = 1; j <= 12; j++) { const r = llCorrAt(B, A, j); if (r != null && (!rev || Math.abs(r) > Math.abs(rev.r))) rev = { k: j, r }; }
  const sg = Math.sign(rk || 0), ok = rk != null && r0 != null && h1 != null && h2 != null && k >= 2 && Math.abs(rk) >= 0.4 && Math.abs(rk) - Math.abs(r0) >= 0.05
    && Math.sign(h1) === sg && Math.sign(h2) === sg && Math.abs(h1) >= 0.25 && Math.abs(h2) >= 0.25;
  const verdict = ok ? 'Leads' : rev && Math.abs(rev.r) >= 0.4 && Math.abs(rev.r) > Math.max(Math.abs(rk || 0), Math.abs(r0 || 0)) + 0.05 ? 'Market leads the data'
    : Math.abs(r0 || 0) >= 0.4 ? 'Moves together' : 'Weak link';
  return { k, rk, r0, h1, h2, n: ts.length, from: ts[0], rev, ok, verdict, usable: Math.max(0, k - PUB_LAG(a)), sp: /^CLI_|^LEI_/.test(a) };
}
const cF = v => v == null ? '–' : corrF(v);
function leadNote(st, aLab, bLab) {
  if (!st) return 'Not enough overlapping history to test a lead.';
  const yrs = Math.round(st.n / 12);
  if (st.ok) { const lag = PUB_LAG(st.a || '');
    return `Over ${yrs} years, ${aLab} has led ${bLab} by ${st.k} months: correlation ${cF(st.rk)} against ${cF(st.r0)} in the same month, and ${cF(st.h1)} / ${cF(st.h2)} in each half of the history.`
      + (lag ? ` It is published about ${lag} month${lag === 1 ? '' : 's'} after the month, so the usable lead is about ${st.usable} month${st.usable === 1 ? '' : 's'}.` : ''); }
  return `Not a reliable lead on this history (${yrs} years): ${cF(st.rk)} at ${st.k} months against ${cF(st.r0)} in the same month; halves ${cF(st.h1)} / ${cF(st.h2)}. Read it as ${st.verdict === 'Market leads the data' ? 'the market leading the data' : st.verdict === 'Weak link' ? 'a weak link' : 'moving together'}, not as a signal.`;
}
const LL_CAVEAT = 'The OECD leading indices are revised after the fact, smoothed and partly built from share prices (Korea’s includes the KOSPI), so part of their lead over equity markets is circular and the real-time lead is shorter than the history suggests; year-on-year changes overlap month to month, which flatters correlations.';
// stock-free candidates for Korea and Taiwan: the best one that passes the lead rule is shown next to the OECD index
const CLEAN_ALT = [['KR_LI_XSP', 'chg6', 'Korea leading index without share prices'], ['BCI_USA', 'chg6', 'US business confidence (ISM-based)'], ['KR_BCI', 'chg6', 'Korea business confidence'], ['KR_CCI', 'chg6', 'Korea consumer confidence'],
  ['KR_EXP_YOY', 'level', 'Korea exports'], ['TW_ORDERS_YOY', 'level', 'Taiwan export orders']];
function cleanAlt(target) {
  let best = null;
  for (const [id, mode, name] of CLEAN_ALT) for (let k = 2; k <= 8; k++) { const st = leadStats(id, mode, target, 'yoy', k); if (st && st.ok && (!best || st.rk > best.st.rk)) best = { id, mode, name, st }; }
  return best;
}
function cleanAltNote(target, tname) {
  const b = cleanAlt(target);
  return b ? ` Best lead without share prices: ${b.name} (${b.mode === 'chg6' ? '6-month change' : 'growth'}) has led ${tname} by ${b.st.k} months (correlation ${cF(b.st.rk)} against ${cF(b.st.r0)} in the same month; ${cF(b.st.h1)} / ${cF(b.st.h2)} in each half).`
    : ` No stock-free series tested (US and Korea business confidence, Korea consumer confidence, Korea exports, Taiwan export orders) passes the lead rule for ${tname}.`;
}
const llFmtF = m => { const mode = llBase(m); return v => mode === 'yoy' ? pctF1(v) : mode === 'level' ? fmtNum(v, 1) : sign(v) + fmtNum(Math.abs(v), 2); };
const llAxF = m => { const mode = llBase(m); return v => fmtNum(v, mode === 'level' ? 0 : 1) + (mode === 'yoy' ? '%' : ''); };
// a dual-axis lead card with an "As measured / Lead +km" toggle
function leadCard(key, a, b, k, intro) {   // a, b = [id, mode, name]
  state[key] = String(k);
  return { seg: { key, options: [['0', 'As measured'], [String(k), `Lead +${k}m`]] }, render: c => {
    if (!has(a[0], b[0])) return setEmpty(c, 'Waiting for data.');
    leadPair(c, a, b, +state[key] || 0, { fmtA: llFmtF(a[1]), fmtB: llFmtF(b[1]), axisA: llAxF(a[1]), axisB: llAxF(b[1]), zeroA: llBase(a[1]) !== 'level', zeroB: llBase(b[1]) !== 'level' });
    const st = leadStats(a[0], a[1], b[0], b[1], k);
    // Korea: draw the leading index without share prices as a dashed line on the same axis, shifted the same way
    let xspLine = '';
    if (a[0] === 'CLI_KOR' && has('KR_LI_XSP') && c.pairMode !== 'stack') {
      const X = monthlyOf('KR_LI_XSP', 'chg6'), sh = +state[key] || 0, xmax = sh ? addMonths(state.to, sh) : state.to;
      const data = pts(sh ? { t: X.t.map(t => addMonths(t, sh)), v: X.v, _src: X } : X, state.from, xmax);
      const o = c.inst.getOption();
      o.series.push({ name: 'Same index without share prices' + (sh ? `, moved forward ${sh} months` : ''), type: 'line', yAxisIndex: 0, data, showSymbol: false,
        lineStyle: { type: 'dashed', width: 2, color: tok('--muted') }, itemStyle: { color: tok('--muted') } });
      c.inst.setOption({ series: o.series, legend: { data: o.series.map(x => x.name) } });
      const sx = leadStats('KR_LI_XSP', 'chg6', b[0], b[1], k);
      xspLine = `; without them (dashed line): ${sx ? `${cF(sx.rk)} at ${k} months against ${cF(sx.r0)} in the same month` : 'not enough history'}`;
    }
    const spFirst = /^CLI_/.test(a[0]) && ['KOSPI', 'TWSE', 'JCI', 'NIFTY', 'DAX', 'CAC', 'FTSEMIB', 'IBEX', 'UKX'].includes(b[0]) ? `ⓢ This leading index contains share prices${a[0] === 'CLI_KOR' ? ' (the KOSPI is one of its six components)' : ''}, so part of its link to equities is circular${xspLine}. ` : '';
    setNote(c, spFirst + (intro ? intro + ' ' : '') + leadNote(st && { ...st, a: a[0] }, a[2].replace(/,.*$/, ''), b[2].replace(/,.*$/, '')) + (+state[key] ? ` The first series is drawn ${k} months later than measured; the part past today hints at the months ahead. ` : ' ') + (/^CLI_/.test(a[0]) ? LL_CAVEAT + (['KOSPI', 'TWSE'].includes(b[0]) ? cleanAltNote(b[0], b[0] === 'KOSPI' ? 'KOSPI' : 'Taiwan Weighted') : '') : ''));
    setSource(c, srcOf([a[0], b[0]]));
  } };
}
function rebasedLines(c, list, note) {   // list = [[series, name]]
  const L = list.filter(([s]) => s && s.t && s.t.length).map(([s, name]) => ({ name, data: rebase(s, state.from, state.to) })).filter(x => x.data.length);
  if (!L.length) return setEmpty(c, 'Waiting for data.');
  drawLines(c, L, { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0), hlines: [{ y: 100 }] });
  c.subEl.textContent = `Each = 100 on ${nice(state.from)}.`;
  if (note) setNote(c, note);
}
function segLines(c, key, sets, fmt, axisFmt, opts = {}) {   // sets: { option: [ids] }
  const ids = (sets[state[key]] || Object.values(sets)[0]).filter(id => has(id));
  if (!ids.length) return setEmpty(c, 'Waiting for data.');
  drawLines(c, ids.map((id, i) => ({ name: S[id].label, data: pts(S[id], state.from, state.to), color: col(i), extra: S[id].freq === 'Q' ? { step: 'end' } : {} })), { fmt, axisFmt, endLabels: false, ...opts });
  setSource(c, srcOf(ids));
}
// ------------------------------------------------------------------ MALAYSIA SECTORS (WP25)
// Equal-weight baskets of Bursa large caps from the ticker list (about 3 years of daily history).
const MY_SECTORS = [
  ['MYS_BANKS', 'Banks', ['1155.KL', '1295.KL', '1023.KL', '1066.KL', '5819.KL', '1015.KL']],
  ['MYS_PLANT', 'Plantations', ['1961.KL', '2445.KL', '5285.KL']],
  ['MYS_TECH', 'Technology', ['0166.KL', '0097.KL', '3867.KL']],
  ['MYS_UTIL', 'Utilities', ['5347.KL', '6033.KL', '6742.KL', '4677.KL']],
  ['MYS_TELCO', 'Telecoms', ['6012.KL', '6947.KL', '4863.KL', '6888.KL']],
  ['MYS_REIT', 'REITs', ['5176.KL', '5227.KL', '5106.KL', '5235SS.KL']],
  ['MYS_OG', 'Oil & gas', ['5183.KL', '3816.KL', '5681.KL', '7277.KL']],
  ['MYS_CONS', 'Construction & property', ['5398.KL', '5211.KL', '5249.KL', '8664.KL']],
  ['MYS_HEALTH', 'Healthcare & gloves', ['5225.KL', '7113.KL', '5168.KL']],
  ['MYS_CONSUMER', 'Consumer', ['4707.KL', '7084.KL', '5296.KL', '4715.KL']],
];
function buildMySectorBaskets() { for (const [id, name, syms] of MY_SECTORS) addBasket(id, syms, `Malaysia ${name.toLowerCase()} basket`, 'MYR'); }
const myRet = (id, back) => { if (!S[id]) return null; const a = asOf(S[id], state.latest); if (!a) return null; const b = asOf(S[id], back(a.t)); return b && b.v && a.t - b.t < 400 * DAY ? (a.v / b.v - 1) * 100 : null; };
const MY_PERIODS = [['1M', t => addMonths(t, -1)], ['3M', t => addMonths(t, -3)], ['YTD', t => Date.UTC(new Date(t).getUTCFullYear() - 1, 11, 31)], ['1Y', t => addMonths(t, -12)]];
function mySectorRows() {
  return MY_SECTORS.filter(([id]) => S[id]).map(([id, name]) => {
    const r = MY_PERIODS.map(([, f]) => myRet(id, f)), k = MY_PERIODS.map(([, f]) => myRet('KLCI', f));
    trCache.delete(id); const t = trendStats(id);
    return { id, name, r, rel: r.map((x, i) => x == null || k[i] == null ? null : x - k[i]), t, n: (S[id].label.match(/\((.*)\)$/) || [, ''])[1] };
  });
}
function renderMySecTable(c) {
  const b = htmlBody(c); if (!TICK) { b.append(el('div', { class: 'empty', text: 'Loading ticker prices…' })); return; }
  const rows = mySectorRows().sort((p, q) => (q.rel[1] ?? -1e9) - (p.rel[1] ?? -1e9));
  if (!rows.length) { b.append(el('div', { class: 'empty', text: 'Bursa tickers not available.' })); return; }
  const heads = ['Sector (equal weight)', ...MY_PERIODS.map(p => p[0]), '3M vs KLCI', 'YTD vs KLCI', 'Trend'];
  const tbl = el('table', { class: 'perf asset-table' }); tbl.append(el('thead', {}, el('tr', {}, ...heads.map(h => el('th', { text: h })))));
  const tb = el('tbody'), csv = [heads];
  const cell = (v, big) => el('td', { class: 'num ' + (v == null ? '' : v > 0 ? 'up' : v < 0 ? 'dn' : ''), text: v == null ? '–' : pctF1(v), style: v != null && Math.abs(v) >= big ? `background:${hexA(v > 0 ? tok('--pos') : tok('--neg'), 0.14)}` : '' });
  for (const r of rows) {
    tb.append(el('tr', { class: 'row', title: r.n }, el('td', { text: r.name }), ...r.r.map((v, i) => cell(v, [5, 10, 15, 20][i])), cell(r.rel[1], 5), cell(r.rel[2], 8),
      el('td', { class: 'num ' + (r.t ? (r.t.up ? 'up' : 'dn') : ''), text: r.t ? `${r.t.up ? '▲ up' : '▼ down'} · ${pctF1(r.t.vs200)} vs 200d` : '–' })));
    csv.push([r.name, ...r.r, r.rel[1], r.rel[2], r.t ? r.t.vs200 : '']);
  }
  const k = MY_PERIODS.map(([, f]) => myRet('KLCI', f));
  tb.append(el('tr', { class: 'row muted' }, el('td', { text: 'FBM KLCI' }), ...k.map(v => el('td', { class: 'num muted', text: v == null ? '–' : pctF1(v) })), el('td', {}), el('td', {}), el('td', {})));
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl)); c.csv = csv;
  setNote(c, `Sorted by 3-month performance against the KLCI. Each sector is an equal-weight basket of the Bursa large caps in the ticker list (hover a row for the names), in ringgit, price only (no dividends, which matter for banks, utilities and REITs). Ticker history is about 3 years. Data to ${nice(state.latest)}.`);
  setSource(c, 'Yahoo Finance (Bursa Malaysia); calculated');
}
function renderMySecRs(c) {
  if (!TICK || !has('KLCI')) return setEmpty(c, 'Loading ticker prices…');
  const k = S.KLCI, L = [];
  for (const [id, name] of MY_SECTORS) { const s0 = S[id]; if (!s0) continue;
    const p = pts(s0, state.from, state.to); if (!p.length) continue;
    const ratio = p.map(([t, v]) => { const x = asOf(k, t); return x ? [t, v / x.v] : null; }).filter(Boolean); const b0 = ratio.length ? ratio[0][1] : 1;
    L.push({ name, data: ratio.map(([t, v]) => [t, v / b0 * 100]) }); }
  if (!L.length) return setEmpty(c, 'Bursa tickers not available.');
  L.sort((p, q) => Math.abs(q.data[q.data.length - 1][1] - 100) - Math.abs(p.data[p.data.length - 1][1] - 100));
  drawLines(c, L, { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0), hlines: [{ y: 100 }], endLabels: false });
  setNote(c, 'Each sector basket divided by the KLCI, = 100 at the start of the range: rising = beating the index. The five sectors that moved most are coloured.');
  setSource(c, 'Yahoo Finance (Bursa Malaysia); calculated');
}
const MY_DRIVERS = { plant: ['MYS_PLANT', 'PALM', 'Palm oil (IMF, USD/t)', 'Plantation earnings track the crude palm oil price.'],
  tech: ['MYS_TECH', 'SOX', 'SOX (US chip stocks)', 'Malaysian test, automation and back-end suppliers follow the global chip cycle.'],
  og: ['MYS_OG', 'BRENT', 'Brent oil', 'Petronas-linked names follow oil and gas prices, with a lag for contract flows.'],
  banks: ['MYS_BANKS', 'MY_KLIBOR_3M', 'Malaysia 3M KLIBOR (%)', 'Bank margins move with the level of rates: the 3-month KLIBOR follows the OPR.'] };
state.mySecDrv = 'plant';
function renderMySecDriver(c) {
  const [id, drv, lab, why] = MY_DRIVERS[state.mySecDrv] || MY_DRIVERS.plant;
  if (!S[id]) return setEmpty(c, 'Loading ticker prices…');
  const d = has(drv) ? drv : (drv === 'MY_KLIBOR_3M' && has('MY_OPR') ? 'MY_OPR' : null); if (!d) return setEmpty(c, `${lab}: not loaded.`);
  const from = Math.max(state.from, S[id].t[0]);
  drawPair(c, { name: S[id].label.replace(/ \(.*$/, '') + ' (MYR)', data: pts(S[id], from, state.to) }, { name: d === drv ? lab : 'OPR (%)', data: pts(S[d], from, state.to) },
    { fmtA: v => fmtNum(v, 1), fmtB: v => fmtNum(v, 2), axisA: v => fmtNum(v, 0), axisB: v => fmtNum(v, S[d].kind === 'yield' ? 1 : 0) });
  const r = S[d].kind === 'yield' ? null : corrW(S[id], S[d], from, state.to);
  setNote(c, `${why}${r != null ? ` Correlation of weekly changes over this range: ${fmtNum(r, 2)}.` : ''} Basket in ringgit, equal weight, about 3 years of history.`);
  setSource(c, 'Yahoo Finance (Bursa Malaysia); ' + srcOf([d]));
}
function mySectorTiles(box = $('#asiaKpis')) {
  if (!box || !TICK) return;
  const rows = mySectorRows().filter(r => r.rel[1] != null).sort((p, q) => q.rel[1] - p.rel[1]); if (!rows.length) return;
  const tile = (l, v, d, f) => box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: l }), el('div', { class: 'k-value', text: v }), el('div', { class: 'k-delta', text: d }), el('div', { class: 'k-asof', text: f })));
  const top = rows[0], bot = rows[rows.length - 1];
  tile('Best sector (3M)', top.name, `${pctF1(top.rel[1])} vs KLCI`, `equal-weight basket · ${nice(state.latest)}`);
  tile('Worst sector (3M)', bot.name, `${pctF1(bot.rel[1])} vs KLCI`, `equal-weight basket · ${nice(state.latest)}`);
  tile('Sectors beating KLCI (3M)', `${rows.filter(r => r.rel[1] > 0).length} of ${rows.length}`, 'equal-weight baskets', 'breadth of leadership');
}
function buildMySectors() {
  const g = $('#asiaGrid');
  g.append(el('h3', { class: 'section', text: 'Malaysia sectors' }));
  makeCard(g, { key: 'my_sec_table', title: 'Malaysia sectors vs the KLCI', wide: true, range: false, render: renderMySecTable });
  makeCard(g, { key: 'my_sec_rs', title: 'Sector strength vs the KLCI', defaultRange: '1Y', render: renderMySecRs });
  makeCard(g, { key: 'my_sec_drv', title: 'Sectors and their drivers', defaultRange: '3Y', seg: { key: 'mySecDrv', select: true, label: 'Sector', options: [['plant', 'Plantations vs palm oil'], ['tech', 'Technology vs SOX'], ['og', 'Oil & gas vs Brent'], ['banks', 'Banks vs rates']] }, render: renderMySecDriver });
  const r = cards.my_sec_table.root; r.querySelector('[title^="Focus"]').hidden = true; const d = r.querySelector('[title^="Download chart as"]'); if (d) d.hidden = true;
}

// ------------------------------------------------------------------ FX CARRY AND VALUE (WP27)
// [currency, USD pair, +1 if quoted as USD per unit (EURUSD, AUDUSD), short rate, REER]
const FXC = [['MYR', 'USDMYR', -1, 'MY_OPR', 'REER_MYR'], ['SGD', 'USDSGD', -1, 'SORA3M', 'REER_SGD'], ['KRW', 'USDKRW', -1, 'KR_3M', 'REER_KRW'], ['INR', 'USDINR', -1, 'IN_3M', 'REER_INR'],
  ['IDR', 'USDIDR', -1, 'ID_CALL', 'REER_IDR'], ['CNY', 'USDCNY', -1, 'CN_3M', 'REER_CNY'], ['JPY', 'USDJPY', -1, 'JP_CALL', 'REER_JPY'], ['AUD', 'AUDUSD', 1, 'AU_3M', 'REER_AUD'],
  ['EUR', 'EURUSD', 1, 'EA_DFR', 'REER_EUR'], ['GBP', 'GBPUSD', 1, 'UK_CALL', 'REER_GBP'], ['TWD', 'USDTWD', -1, null, null]];
function fxVol(id, months = 3) {   // annualised volatility of daily log changes over the last n months, %
  const s = S[id], i = idxLE(s, state.latest), from = addMonths(s.t[i], -months), r = [];
  for (let j = i; j > 0 && s.t[j] >= from; j--) r.push(Math.log(s.v[j] / s.v[j - 1]));
  if (r.length < 20) return null; const m = r.reduce((a, x) => a + x, 0) / r.length;
  return Math.sqrt(r.reduce((a, x) => a + (x - m) ** 2, 0) / (r.length - 1)) * Math.sqrt(252) * 100;
}
function fxMove(id, inv, m) { const a = asOf(S[id], state.latest), b = a && asOf(S[id], addMonths(a.t, -m)); return a && b ? (Math.pow(a.v / b.v, inv) - 1) * 100 : null; }
function renderFxCarry(c) {
  const b = htmlBody(c), us = has('UST3M') ? asOf(S.UST3M, state.latest) : null;
  const heads = ['Currency', 'Short rate', 'Carry vs USD', '3M vol', 'Carry ÷ vol', 'REER pct', '3M vs USD', '12M vs USD', 'Trend'];
  const tbl = el('table', { class: 'perf asset-table' }); tbl.append(el('thead', {}, el('tr', {}, ...heads.map(h => el('th', { text: h })))));
  const rows = FXC.filter(([, pair]) => has(pair)).map(([ccy, pair, dir, rate, reer]) => {
    const r = rate && has(rate) ? asOf(S[rate], state.latest) : null, carry = r && us ? r.v - us.v : null, vol = fxVol(pair), ratio = carry != null && vol ? carry / vol : null;
    const q = reer && has(reer) ? pctRank(S[reer], state.latest, 20) : null, t = trendStats(pair);
    return { ccy, pair, rate, r, carry, vol, ratio, reer: q ? q.p : null, m3: fxMove(pair, dir, 3), m12: fxMove(pair, dir, 12), up: t ? (dir > 0 ? t.up : !t.up) : null };
  }).sort((p, q) => (q.ratio ?? -9) - (p.ratio ?? -9));
  const tb = el('tbody'), csv = [heads];
  const cell = (v, f, cls) => el('td', { class: 'num ' + (cls || ''), text: v == null ? '–' : f(v) });
  for (const x of rows) {
    tb.append(el('tr', { class: 'row', title: `${S[x.pair].label}${x.rate ? ` · short rate: ${S[x.rate].label}${x.r ? ' (' + monthLab(x.r.t) + ')' : ''}` : ' · no short rate on file'}` },
      el('td', { text: x.ccy }), cell(x.r && x.r.v, v => fmtNum(v, 2) + '%'), cell(x.carry, v => sign(v) + fmtNum(Math.abs(v), 2) + '%', x.carry == null ? '' : x.carry > 0 ? 'up' : 'dn'),
      cell(x.vol, v => fmtNum(v, 1) + '%', 'muted'), cell(x.ratio, v => sign(v) + fmtNum(Math.abs(v), 2), x.ratio == null ? '' : x.ratio > 0 ? 'up' : 'dn'),
      cell(x.reer, v => ordinal(Math.max(1, v)), x.reer == null ? '' : x.reer < 30 ? 'up' : x.reer > 70 ? 'dn' : ''),
      cell(x.m3, pctF1, x.m3 == null ? '' : x.m3 > 0 ? 'up' : 'dn'), cell(x.m12, pctF1, x.m12 == null ? '' : x.m12 > 0 ? 'up' : 'dn'),
      el('td', { class: 'num ' + (x.up == null ? '' : x.up ? 'up' : 'dn'), text: x.up == null ? '–' : x.up ? '▲ firming' : '▼ weakening' })));
    csv.push([x.ccy, x.r && x.r.v, x.carry, x.vol, x.ratio, x.reer, x.m3, x.m12, x.up]);
  }
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl)); c.csv = csv;
  setNote(c, `Sorted by carry per unit of risk. Carry = the currency’s short rate minus the US 3-month bill (${us ? fmtNum(us.v, 2) + '%' : '–'}): what holding it instead of dollars earns a year, before currency moves. 3M vol = annualised volatility of daily moves. REER pct = real effective exchange rate against its last 20 years (low = cheap, green; high = dear, red). Moves and trend: + / ▲ = the currency stronger against USD (50-day vs 200-day average). Short rates: policy or 3-month rates (MYR: OPR; IDR: overnight call rate; EUR: ECB deposit rate); Taiwan has none on file.`);
  setSource(c, 'Yahoo Finance (FX); OECD, Bank Negara, MAS, RBA, ECB, BoJ (rates); BIS via FRED (REER); calculated');
}

function buildAsiaMore() {
  const g = $('#asiaGrid'), p1 = v => fmtNum(v, 1) + '%', p2 = v => fmtNum(v, 2) + '%', a0 = v => fmtNum(v, 0) + '%';
  // Korea
  g.append(el('h3', { class: 'section', text: 'Korea' }));
  makeCard(g, { key: 'kr_mkt', title: 'KOSPI vs Asia ex-Japan', defaultRange: '3Y', render: c => {
    rebasedLines(c, [[S.KOSPI, 'KOSPI (won)'], [has('KOSPI') && inCcy('KOSPI', 'USD'), 'KOSPI in US dollars'], [S.AAXJ, 'Asia ex-Japan (AAXJ, USD)'], [S.SOX, 'SOX (chip stocks, USD)']]);
    const st = leadStats('SOX', 'yoy', 'KOSPI', 'yoy', 2);
    setNote(c, `KOSPI is a chip market: Samsung and SK hynix are about a third of it.${st ? ` Its yearly return has moved with the SOX in the same month (correlation ${cF(st.r0)} since ${new Date(st.from).getUTCFullYear()}).` : ''}`);
    setSource(c, 'Yahoo Finance (^KS11, AAXJ, ^SOX), converted at daily USD/KRW'); } });
  makeCard(g, { key: 'kr_lead', title: 'Leading index vs KOSPI', defaultRange: '10Y',
    ...leadCard('krLeadK', ['CLI_KOR', 'chg6', 'Korea leading index, 6-month change'], ['KOSPI', 'yoy', 'KOSPI, % YoY'], 4) });
  makeCard(g, { key: 'kr_trade', title: 'Korea: exports, imports and chips', defaultRange: '5Y', render: c => {
    const L = ['KR_EXP_YOY', 'KR_IMP_YOY'].filter(id => has(id)).map(id => ({ name: S[id].label, data: pts(S[id], state.from, state.to) }));
    if (has('KR_CHIP_EXP')) L.push({ name: 'Chip exports YoY (UN Comtrade, lags)', data: pts(yoyOf('KR_CHIP_EXP'), state.from, state.to) });
    if (!L.length) return setEmpty(c, 'Waiting for data.');
    drawLines(c, L, { fmt: pctF1, axisFmt: a0, zero: true, endLabels: false });
    const m = leadStats('KOSPI', 'yoy', 'KR_EXP_YOY', 'level', 4), d = leadStats('DXY', 'yoy', 'KR_EXP_YOY', 'level', 4);
    setNote(c, `Korea reports trade first in Asia each month. But the market moves first: KOSPI has led exports by about 4 months (correlation ${cF(m && m.rk)}), so exports confirm a KOSPI move rather than predict it. A strong US dollar has led weaker exports by about 4 months (${cF(d && d.rk)}).`);
    setSource(c, 'OECD Main Economic Indicators (KOR EX, IM); UN Comtrade (HS 8542); Yahoo Finance'); } });
  makeCard(g, { key: 'kr_infl', title: 'Korea: inflation and policy', defaultRange: '10Y', render: c => {
    if (!has('KR_CPI_YOY')) return setEmpty(c, 'Waiting for data.');
    lines(c, ['KR_CPI_YOY', 'KR_CALL'], p1, a0, { hlines: [{ y: 2, label: 'BoK 2% target' }], endLabels: false });
    const st = leadStats('BRENT', 'yoy', 'KR_CPI_YOY', 'level', 7);
    setNote(c, `The overnight call rate tracks the Bank of Korea base rate. ${st && st.ok ? `Oil has led Korean inflation by about 7 months (correlation ${cF(st.rk)}), so today’s Brent move shows up in CPI by next spring or so.` : 'Oil is the main swing factor in Korean inflation.'}`);
    setSource(c, 'OECD Main Economic Indicators (KOR CP, IRSTCI)'); } });
  makeCard(g, { key: 'kr_rates', title: 'Korean yields vs US Treasuries', defaultRange: '10Y', render: c => {
    lines(c, ['KR_10Y', 'KR_3M', 'UST10Y'], p2, p1, { endLabels: false });
    const st = leadStats('UST10Y', 'chg', 'KR_10Y', 'chg', 1);
    setNote(c, `Korean 10Y yields move with Treasuries in the same month${st ? ` (12-month changes correlate ${cF(st.r0)})` : ''}; no Korean data point tested here leads them reliably. Korean yields are monthly averages (OECD).`);
    setSource(c, 'OECD Main Economic Indicators (KOR IRLT, IR3TIB); US Treasury'); } });
  state.krAct = 'out';
  makeCard(g, { key: 'kr_act', title: 'Korea: activity', defaultRange: '10Y', seg: { key: 'krAct', options: [['out', 'Output'], ['conf', 'Confidence'], ['ca', 'Current account']] }, render: c => {
    const o = state.krAct === 'out';
    const ca = state.krAct === 'ca';
    segLines(c, 'krAct', { out: ['KR_IP_YOY', 'KR_RETAIL_YOY', 'KR_GDP_YOY'], conf: ['KR_BCI', 'KR_CCI'], ca: ['KR_CA_GDP'] }, o || ca ? pct1 : v => fmtNum(v, 1), o || ca ? a0 : v => fmtNum(v, 0), { zero: true });
    if (ca) { const a = has('KR_CA_GDP') ? asOf(S.KR_CA_GDP, state.to) : null; return setNote(c, `Current account balance, % of GDP, quarterly${a ? `: ${pctF1(a.v)} in the quarter to ${monthLab(addMonths(a.t, 2))} (provisional)` : ''}. The 2026 jump matches Korea’s goods surplus, which roughly quadrupled as chip exports surged; a surplus this size puts upward pressure on the won.`); }
    setNote(c, o ? 'Industrial production and retail sales volume, year-on-year %; real GDP year-on-year (quarterly, stepped).' : 'OECD business and consumer confidence balances (0 = long-run average). Confidence moves with KOSPI rather than ahead of it.'); } });
  // India
  g.append(el('h3', { class: 'section', text: 'India' }));
  makeCard(g, { key: 'in_mkt', title: 'Nifty 50 vs Asia ex-Japan', defaultRange: '3Y', render: c => {
    rebasedLines(c, [[S.NIFTY, 'Nifty 50 (rupees)'], [has('NIFTY') && inCcy('NIFTY', 'USD'), 'Nifty 50 in US dollars'], [S.AAXJ, 'Asia ex-Japan (AAXJ, USD)']]);
    const st = leadStats('USDINR', 'yoy', 'NIFTY', 'yoy', 1);
    setNote(c, `India is a domestic-demand market, less tied to the chip cycle than Korea or Taiwan.${st ? ` A weaker rupee has gone with a weaker Nifty in the same month (correlation ${cF(st.r0)}).` : ''}`);
    setSource(c, 'Yahoo Finance (^NSEI, AAXJ), converted at daily USD/INR'); } });
  makeCard(g, { key: 'in_oil', title: 'Oil vs India 10Y yield', defaultRange: '10Y',
    ...leadCard('inOilK', ['BRENT', 'yoy', 'Brent oil, % YoY'], ['IN_10Y', 'chg', 'India 10Y yield, 12-month change (pts)'], 2,
      'India imports most of its oil, so oil feeds inflation, the rupee and the fiscal bill.') });
  makeCard(g, { key: 'in_infl', title: 'India: inflation and policy', defaultRange: '10Y', render: c => {
    if (!has('IN_CPI_YOY')) return setEmpty(c, 'Waiting for data.');
    lines(c, ['IN_CPI_YOY', 'IN_CALL'], p1, a0, { hlines: [{ y: 4, label: 'RBI 4% target' }, { y: 6, label: '6% ceiling' }, { y: 2, label: '2% floor' }], endLabels: false });
    setNote(c, 'The RBI targets 4% CPI inflation within a 2–6% band. The overnight call rate tracks the repo rate. CPI has not led Indian yields on this history.');
    setSource(c, 'OECD Main Economic Indicators (IND CP, IRSTCI)'); } });
  makeCard(g, { key: 'in_rates', title: 'Indian yields vs US Treasuries', defaultRange: '10Y', render: c => {
    lines(c, ['IN_10Y', 'IN_3M', 'UST10Y'], p2, p1, { endLabels: false });
    const st = leadStats('UST10Y', 'chg', 'IN_10Y', 'chg', 1);
    setNote(c, `Indian 10Y yields also move with Treasuries in the same month${st ? ` (12-month changes correlate ${cF(st.r0)})` : ''}; oil is the one series tested that leads them (see Oil vs India 10Y yield).`);
    setSource(c, 'OECD Main Economic Indicators (IND IRLT, IR3TIB); US Treasury'); } });
  state.inAct = 'out';
  makeCard(g, { key: 'in_act', title: 'India: activity and trade', defaultRange: '10Y', seg: { key: 'inAct', options: [['out', 'Output'], ['trade', 'Trade'], ['ca', 'Current account']] }, render: c => {
    const o = state.inAct === 'out';
    segLines(c, 'inAct', { out: ['IN_IP_YOY', 'IN_MFG_YOY', 'IN_GDP_YOY'], trade: ['IN_EXP_YOY', 'IN_IMP_YOY'], ca: ['IN_CA_GDP'] }, pct1, a0, { zero: true });
    if (state.inAct === 'ca') return setNote(c, 'Current account balance, % of GDP, quarterly. India runs a large goods deficit (oil, gold, electronics) largely offset by services exports and remittances, so the balance stays near zero; oil prices are the main swing factor for it and for the rupee.');
    setNote(c, o ? 'Industrial production and manufacturing output, year-on-year %; real GDP year-on-year (quarterly, stepped).' : 'Merchandise exports and imports in US dollars, seasonally adjusted, year-on-year %.'); } });
  makeCard(g, { key: 'in_lead', title: 'Leading index vs Nifty 50', defaultRange: '10Y',
    ...leadCard('inLeadK', ['CLI_IND', 'chg6', 'India leading index, 6-month change'], ['NIFTY', 'yoy', 'Nifty 50, % YoY'], 5) });
  // Taiwan (DGBAS)
  g.append(el('h3', { class: 'section', text: 'Taiwan' }));
  makeCard(g, { key: 'tw_mkt', title: 'Taiwan Weighted vs SOX and TSMC', defaultRange: '3Y', render: c => {
    rebasedLines(c, [[S.TWSE, 'Taiwan Weighted (NT$)'], [has('TWSE') && inCcy('TWSE', 'USD'), 'Taiwan Weighted in US dollars'], [S.SOX, 'SOX (chip stocks, USD)'], [S.TSM, 'TSMC ADR (USD)']]);
    const st = leadStats('SOX', 'yoy', 'TWSE', 'yoy', 1);
    setNote(c, `TSMC alone is about a third of Taiwan Weighted, so the index trades as a chip stock.${st ? ` Its yearly return has moved with the SOX in the same month (correlation ${cF(st.r0)}).` : ''}`);
    setSource(c, 'Yahoo Finance (^TWII, ^SOX, TSM), converted at daily USD/TWD'); } });
  makeCard(g, { key: 'tw_lead', title: 'Korea leading index vs Taiwan', defaultRange: '10Y',
    ...leadCard('twLeadK', ['CLI_KOR', 'chg6', 'Korea leading index, 6-month change'], ['TWSE', 'yoy', 'Taiwan Weighted, % YoY'], 5,
      'Taiwan has no OECD leading index, and its own (National Development Council) could not be reached; Korea’s, built on the same export and chip cycle, is used here, with the best stock-free alternative named at the end.') });
  state.twTrade = 'exp';
  makeCard(g, { key: 'tw_trade', title: 'Taiwan: trade and orders', defaultRange: '5Y',
    seg: { key: 'twTrade', options: [['exp', 'Exports'], ['ord', 'Export orders'], ['ict', 'Electronics output']] }, render: c => {
    const v = state.twTrade;
    if (v === 'ord') {
      lines(c, ['TW_ORDERS_YOY', 'TW_ORDERS_US_YOY', 'TW_ORDERS_CN_YOY', 'TW_EXP_YOY'], pct1, a0, { zero: true, endLabels: false });
      const m = leadStats('TWSE', 'yoy', 'TW_ORDERS_YOY', 'level', 2), x = leadStats('TW_ORDERS_YOY', 'level', 'TW_EXP_YOY', 'level', 1), my = leadStats('TW_ORDERS_YOY', 'level', 'MY_EXPORTS_YOY', 'level', 2), o = has('TW_ORDERS') ? asOf(S.TW_ORDERS, state.to) : null;
      setNote(c, `${o ? `Export orders were US$${fmtNum(o.v, 1)}bn in ${monthLab(o.t)}. ` : ''}Orders move with exports in the same month (correlation ${cF(x && x.r0)} on 3-month sums), so they confirm rather than forecast Taiwan’s own exports; Taiwan Weighted has led them by about 2 months (${cF(m && m.rk)}).${my && my.ok ? ` They have led Malaysia’s exports by about 2 months (${cF(my.rk)}): Taiwan’s orders pull in Malaysian components.` : ''}`);
      setSource(c, 'DGBAS (A050105010 export orders, A081201010 exports; USD), year-on-year calculated');
    } else if (v === 'ict') {
      lines(c, ['TW_IP_ICT_YOY', 'TW_IP_YOY'], pct1, a0, { zero: true, endLabels: false });
      const m = leadStats('TWSE', 'yoy', 'TW_IP_ICT_YOY', 'level', 2);
      setNote(c, `Information and electronics output is Taiwan’s AI-hardware gauge (servers, chips, components). Taiwan Weighted has led it by about 2 months (correlation ${cF(m && m.rk)}).`);
      setSource(c, 'DGBAS (A050104010), year-on-year calculated');
    } else {
      lines(c, ['TW_EXP_YOY', 'TW_IMP_YOY', 'KR_EXP_YOY'], pct1, a0, { zero: true, endLabels: false });
      const m = leadStats('TWSE', 'yoy', 'TW_EXP_YOY', 'level', 4), k = leadStats('CLI_KOR', 'chg6', 'TW_EXP_YOY', 'level', 9), e = asOf(S.TW_EXP || { t: [], v: [] }, state.to);
      setNote(c, `${e ? `Exports were US$${fmtNum(e.v, 1)}bn in ${monthLab(e.t)}. ` : ''}Taiwan Weighted has led export growth by about 4 months (correlation ${cF(m && m.rk)}), so exports confirm the market rather than predict it.${k && k.ok ? ` Korea’s leading index has led Taiwan’s exports by about 9 months (${cF(k.rk)}).` : ''} Korea’s exports move with Taiwan’s in the same month.`);
      setSource(c, 'DGBAS (A081201010, USD); OECD (KOR EX)');
    } } });
  makeCard(g, { key: 'tw_money', title: 'Taiwan: M1B − M2 vs the market', defaultRange: '10Y',
    ...leadCard('twMoneyK', ['TW_M1B_M2', 'chg6', 'M1B minus M2 growth, 6-month change (pts)'], ['TWSE', 'yoy', 'Taiwan Weighted, % YoY'], 5,
      'Local investors watch the gap between M1B (cash and demand deposits) and M2 growth: money moving out of time deposits into ready cash tends to find its way into shares.') });
  state.twAct = 'gdp';
  makeCard(g, { key: 'tw_growth', title: 'Taiwan: growth and jobs', defaultRange: '10Y', seg: { key: 'twAct', options: [['gdp', 'GDP'], ['jobs', 'Unemployment']] }, render: c => {
    const gd = state.twAct === 'gdp';
    segLines(c, 'twAct', { gdp: ['TW_GDP_YOY'], jobs: ['TW_UNEMP'] }, gd ? pct1 : p2, a0, gd ? { zero: true } : {});
    const a = has('TW_GDP_YOY') ? asOf(S.TW_GDP_YOY, state.to) : null;
    setNote(c, gd ? `Real GDP, % year on year, quarterly${a ? `: ${pctF1(a.v)} in the quarter to ${monthLab(addMonths(a.t, 2))}` : ''}. Export growth (see Taiwan: trade and orders) has driven the recent surge.` : 'Unemployment rate, %, monthly.'); } });
  makeCard(g, { key: 'tw_infl', title: 'Taiwan: inflation', defaultRange: '10Y', render: c => {
    if (!has('TW_CPI_YOY')) return setEmpty(c, 'Waiting for data.');
    lines(c, ['TW_CPI_YOY'], pct1, a0, { zero: true, hlines: [{ y: 2, label: '2% (central bank comfort level)' }] });
    const st = leadStats('BRENT', 'yoy', 'TW_CPI_YOY', 'level', 2);
    setNote(c, `Headline CPI, % year on year.${st && st.ok ? ` Oil has led it by about 2 months (correlation ${cF(st.rk)}).` : ''} The central bank’s policy rates and Taiwan bond yields have no public feed this dashboard can reach.`);
    setSource(c, 'DGBAS (A030101015), year-on-year calculated'); } });
  // What leads
  g.append(el('h3', { class: 'section', text: 'What leads' }));
  makeCard(g, { key: 'asia_now', title: 'Leading index momentum now', wide: true, range: false, render: renderAsiaNow });
  makeCard(g, { key: 'asia_ll', title: 'What has led what', range: false, render: renderAsiaLL });
  makeCard(g, { key: 'asia_llchart', title: 'The selected pair', defaultRange: '10Y', render: renderAsiaLLChart });
  makeCard(g, { key: 'asia_mktlead', title: 'Where the market leads the data', range: false, render: renderAsiaMktLead });
  state.oilT = 'in10';
  makeCard(g, { key: 'asia_oil', title: 'Oil into Asian inflation and yields', defaultRange: '10Y',
    seg: { key: 'oilT', options: [['in10', 'India 10Y'], ['krcpi', 'Korea CPI'], ['twcpi', 'Taiwan CPI'], ['sgcore', 'Singapore core'], ['mycpi', 'Malaysia CPI']] }, render: renderAsiaOil });
  for (const k of ['asia_ll', 'asia_mktlead']) { const r = cards[k].root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
}
// indicator, mode, target, mode, lead (months), what the indicator is, what it leads
const ASIA_LL = [
  ['CLI_KOR', 'chg6', 'TWSE', 'yoy', 5], ['CLI_KOR', 'chg6', 'KOSPI', 'yoy', 4], ['CLI_IDN', 'chg6', 'JCI', 'yoy', 4], ['CLI_IND', 'chg6', 'NIFTY', 'yoy', 5],
  ['CLI_CHN', 'chg6', 'COPPER', 'yoy', 7], ['MY_LEAD_DIFF', 'level', 'KLCI', 'yoy', 4], ['BRENT', 'yoy', 'IN_10Y', 'chg', 2], ['BRENT', 'yoy', 'KR_CPI_YOY', 'level', 7],
  ['BRENT', 'yoy', 'SG_CORE_YOY', 'level', 8], ['DXY', 'yoy', 'KR_EXP_YOY', 'level', 4], ['BCI_USA', 'chg6', 'TWSE', 'yoy', 3], ['BCI_USA', 'chg6', 'KOSPI', 'yoy', 3], ['TW_ORDERS_YOY', 'level', 'MY_EXPORTS_YOY', 'level', 2], ['TW_M1B_M2', 'chg6', 'TWSE', 'yoy', 5],
  ['KR_LI_XSP', 'chg6', 'TWSE', 'yoy', 2], ['BRENT', 'yoy', 'TW_CPI_YOY', 'level', 2],
];
const SHORT = { CLI_KOR: 'Korea leading index', CLI_IDN: 'Indonesia leading index', CLI_IND: 'India leading index', CLI_CHN: 'China leading index', MY_LEAD_DIFF: 'Malaysia leading diffusion',
  BRENT: 'Brent oil', DXY: 'US dollar', BCI_USA: 'US business confidence', KR_LI_XSP: 'Korea leading index ex share prices', KR_3M: 'Korea 3M rate', UST10Y: 'UST 10Y', SOX: 'SOX', TWSE: 'Taiwan Weighted', KOSPI: 'KOSPI', JCI: 'Jakarta Composite', NIFTY: 'Nifty 50',
  COPPER: 'Copper', KLCI: 'KLCI', IN_10Y: 'India 10Y', KR_CPI_YOY: 'Korea CPI', SG_CORE_YOY: 'Singapore core CPI', KR_EXP_YOY: 'Korea exports', HSI: 'Hang Seng', KR_10Y: 'Korea 10Y',
  STI: 'STI', SG_NODX_YOY: 'Singapore NODX', TW_EXP_YOY: 'Taiwan exports', TW_ORDERS_YOY: 'Taiwan export orders', TW_M1B_M2: 'Taiwan M1B − M2 gap', TW_CPI_YOY: 'Taiwan CPI', TW_IP_ICT_YOY: 'Taiwan electronics output', MY_EXPORTS_YOY: 'Malaysia exports', CN_EXP_YOY: 'China exports', MY_CPI_YOY: 'Malaysia CPI' };
const shortOf = id => SHORT[id] || (S[id] ? S[id].label : id);
state.asiaLLsel = 0;
function llLatest(id, mode) { const m = llSeries(id, mode), ks = [...m.keys()].sort((a, b) => a - b); return ks.length ? { t: ks[ks.length - 1], v: m.get(ks[ks.length - 1]) } : null; }
function renderAsiaLL(c) {
  const b = htmlBody(c), heads = ['Indicator → target', 'Lead', 'Corr.', 'Verdict · now'];
  const tbl = el('table', { class: 'perf watch llt' }); tbl.append(el('thead', {}, el('tr', {}, ...heads.map(h => el('th', { text: h })))));
  const tb = el('tbody'), csv = [heads];
  ASIA_LL.forEach((p, i) => {
    const st = leadStats(p[0], p[1], p[2], p[3], p[4]); if (!st) return;
    const now = llLatest(p[0], p[1]), dir = now ? (now.v > 0 ? '↑' : now.v < 0 ? '↓' : '→') : '–';
    const pointer = st.ok && now ? ((now.v > 0) === (st.rk > 0) ? '· up' : '· down') : '';
    const both = st.h1 != null && st.h2 != null && Math.sign(st.h1) === Math.sign(st.h2) && Math.abs(st.h1) >= 0.25 && Math.abs(st.h2) >= 0.25 ? 'yes' : 'no';
    const row = el('tr', { class: 'row' + (i === state.asiaLLsel ? ' sel' : ''), style: 'cursor:pointer', title: `Same month ${cF(st.r0)} · halves ${cF(st.h1)} / ${cF(st.h2)} (stable in both: ${both}) · ${st.n} months from ${monthLab(st.from)}. Click to chart.`,
      onclick: () => { state.asiaLLsel = i; cards.asia_ll.render(); cards.asia_llchart.render(); } },
      el('td', { text: `${shortOf(p[0])} → ${shortOf(p[2])}` }), el('td', { class: 'num', text: p[4] + 'm' }), el('td', { class: 'num', text: cF(st.rk) }),
      el('td', {}, el('span', { class: 'chip ' + (st.ok ? 'up' : st.verdict === 'Market leads the data' ? 'dn' : ''), title: st.sp ? 'Contains share prices: the leading index includes the stock market it is compared with, so part of the lead is circular' : '', text: st.ok && !st.usable ? 'No usable lead (publication delay)' : st.ok ? `Leads${st.sp ? ' ⓢ' : ''} ~${st.usable}m · ${dir}${pointer ? ' ' + pointer.slice(2) : ''}` : st.verdict === 'Market leads the data' ? 'Market leads' : st.verdict })));
    tb.append(row); csv.push([`${shortOf(p[0])} → ${shortOf(p[2])}`, p[4], st.rk, st.r0, both, st.ok ? st.usable : '', now ? now.v : '', st.verdict]);
  });
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl)); capRows(tb, 'asia_ll', 16); c.csv = csv;
  setNote(c, 'ⓢ = contains share prices: the leading index includes the stock market it is compared with, so part of its lead is circular; US business confidence is the stock-free alternative. "Leads" = lead of at least 2 months, correlation at least 0.40 and above the same-month figure, and the same sign in both halves of the history. "Usable" = lead minus the publication delay. The arrow is the indicator’s latest direction; "up" or "down" is where the target has tended to go next. Hover a row for the same-month and half-sample figures; click it to chart. ' + LL_CAVEAT);
  setSource(c, 'Calculated on OECD, DOSM, Yahoo Finance and US Treasury data; monthly');
}
function renderAsiaLLChart(c) {
  const p = ASIA_LL[state.asiaLLsel] || ASIA_LL[0];
  if (!has(p[0], p[2])) return setEmpty(c, 'Waiting for data.');
  c.root.querySelector('.card-head h2').textContent = `${shortOf(p[0])} → ${shortOf(p[2])}`;
  leadPair(c, [p[0], p[1], llLabel(p[0], p[1])], [p[2], p[3], llLabel(p[2], p[3])], p[4], { fmtA: llFmtF(p[1]), fmtB: llFmtF(p[3]), axisA: llAxF(p[1]), axisB: llAxF(p[3]), zeroA: p[1] !== 'level', zeroB: p[3] !== 'level' });
  const st = leadStats(p[0], p[1], p[2], p[3], p[4]);
  setNote(c, leadNote(st && { ...st, a: p[0] }, shortOf(p[0]), shortOf(p[2])) + ` The first series is drawn ${p[4]} month${p[4] === 1 ? '' : 's'} later than measured.`);
  setSource(c, srcOf([p[0], p[2]]));
}
const MKT_LEAD = [['KOSPI', 'KR_EXP_YOY', 4], ['TWSE', 'TW_EXP_YOY', 4], ['TWSE', 'TW_ORDERS_YOY', 2], ['STI', 'SG_NODX_YOY', 3], ['KLCI', 'MY_EXPORTS_YOY', 4], ['HSI', 'CN_EXP_YOY', 3]];
function renderAsiaMktLead(c) {
  const b = htmlBody(c), heads = ['Market → data', 'Lead', 'Corr.', 'Same month', 'Reverse'];
  const tbl = el('table', { class: 'perf watch llt' }); tbl.append(el('thead', {}, el('tr', {}, ...heads.map(h => el('th', { text: h })))));
  const tb = el('tbody'), csv = [heads];
  for (const [m, d, k] of MKT_LEAD) { const st = leadStats(m, 'yoy', d, 'level', k), rv = leadStats(d, 'level', m, 'yoy', k); if (!st) continue;
    tb.append(el('tr', { class: 'row' }, el('td', { text: `${shortOf(m)} → ${shortOf(d)}` }), el('td', { class: 'num', text: k + 'm' }), el('td', { class: 'num', text: cF(st.rk) }),
      el('td', { class: 'num muted', text: cF(st.r0) }), el('td', { class: 'num muted', text: rv ? cF(rv.rk) : '–' })));
    csv.push([`${shortOf(m)} → ${shortOf(d)}`, k, st.rk, st.r0, rv ? rv.rk : '']); }
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl)); c.csv = csv;
  setNote(c, 'Equity markets turn before the export data they are usually explained by: the yearly return leads export growth by 2 to 4 months. Treat strong exports as confirmation of a move already in prices, not as a buy signal. Last column: the same lead the other way round, for comparison.');
  setSource(c, 'Calculated on Yahoo Finance, OECD, SingStat and DOSM data; monthly');
}
const OIL_T = { in10: ['IN_10Y', 'chg', 2, 'India 10Y yield, 12-month change'], twcpi: ['TW_CPI_YOY', 'level', 2, 'Taiwan CPI, % YoY'], krcpi: ['KR_CPI_YOY', 'level', 7, 'Korea CPI, % YoY'], sgcore: ['SG_CORE_YOY', 'level', 8, 'Singapore core inflation, %'], mycpi: ['MY_CPI_YOY', 'level', 2, 'Malaysia CPI, % YoY'] };
function renderAsiaOil(c) {
  const [id, mode, k, lab] = OIL_T[state.oilT] || OIL_T.in10;
  if (!has('BRENT', id)) return setEmpty(c, 'Waiting for data.');
  leadPair(c, ['BRENT', 'yoy', 'Brent oil, % YoY'], [id, mode, lab], k, { fmtA: pctF1, fmtB: llFmtF(mode), axisA: v => fmtNum(v, 0) + '%', axisB: llAxF(mode), zeroA: true, zeroB: mode !== 'level' });
  const st = leadStats('BRENT', 'yoy', id, mode, k), now = llLatest('BRENT', 'yoy');
  setNote(c, `Brent is drawn ${k} months later than measured. ${leadNote(st && { ...st, a: 'BRENT' }, 'Brent oil', shortOf(id))}${now ? ` Brent is ${pctF1(now.v)} on a year now.` : ''}`);
  setSource(c, srcOf(['BRENT', id]));
}
const NOW_CLI = [['CLI_KOR', 'chg6', 'Korea', 'led Taiwan Weighted ~5m, KOSPI ~4m'], ['CLI_IND', 'chg6', 'India', 'led Nifty 50 ~5m (modest)'], ['CLI_IDN', 'chg6', 'Indonesia', 'led Jakarta Composite ~4m'],
  ['CLI_CHN', 'chg6', 'China', 'led copper ~7m'], ['MY_LEADING', 'chg6p', 'Malaysia (DOSM)', 'diffusion led KLCI ~4m']];
function nowCli(id, mode) {
  if (!has(id)) return null;
  if (mode === 'chg6p') { const m = llSeries(id, 'level'), ks = [...m.keys()].sort((a, b) => a - b), t = ks[ks.length - 1], p = m.get(addMonths(t, -6)); return p ? { t, v: (m.get(t) / p - 1) * 100 } : null; }
  return llLatest(id, mode);
}
function renderAsiaNow(c) {
  const rows = NOW_CLI.map(([id, mode, name, led]) => ({ name, led, x: nowCli(id, mode), id })).filter(r => r.x);
  if (!rows.length) return setEmpty(c, 'Waiting for data.');
  const o = baseOpt(); o.grid.left = 8; o.grid.top = 10; o.legend.show = false;
  o.yAxis = { type: 'category', inverse: true, data: rows.map(r => `${r.name} · ${monthLab(r.x.t)}`), axisLabel: { color: tok('--ink-2') }, axisTick: { show: false }, axisLine: { show: false } };
  o.xAxis = valAxis(v => fmtNum(v, 1)); o.tooltip = { ...o.tooltip, trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: v => sign(v) + fmtNum(Math.abs(v), 2) };
  o.series = [{ type: 'bar', barWidth: '55%', data: rows.map(r => ({ value: +r.x.v.toFixed(2), itemStyle: { color: r.x.v >= 0 ? tok('--pos') : tok('--neg') } })),
    label: { show: true, position: 'right', color: tok('--muted'), fontSize: 11, formatter: p => rows[p.dataIndex].led } }];
  inst(c).setOption(o, true);
  const up = rows.filter(r => r.x.v > 0).length;
  setNote(c, `${up} of ${rows.length} leading indices are rising over six months. 6-month change of each OECD leading index (points; Malaysia: % change of the DOSM leading index). Rising = the economy is gaining momentum; on this history that has come before stronger local equities, by the lead shown beside each bar. ` + LL_CAVEAT);
  setSource(c, 'OECD Composite Leading Indicators; DOSM via OpenDOSM');
  c.csv = [['Economy', 'Month', '6-month change', 'History'], ...rows.map(r => [r.name, monthLab(r.x.t), r.x.v, r.led])];
}
function asiaMoreKpis(box = $('#asiaKpis')) {
  const tile = (l, v, d, f) => box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: l }), el('div', { class: 'k-value', text: v }), el('div', { class: 'k-delta', text: d }), el('div', { class: 'k-asof', text: f })));
  const eq = (id, l) => { if (!has(id)) return; const s = S[id], a = asOf(s, state.to), b = asOf(s, Date.UTC(new Date(a.t).getUTCFullYear() - 1, 11, 31)); tile(l, fmtNum(a.v, 0), b ? `YTD ${fmtChg(s, chg(s, b.v, a.v))}` : '', 'Yahoo Finance · ' + nice(a.t)); };
  const fx = (id, l) => { if (!has(id)) return; const s = S[id], a = asOf(s, state.to), b = asOf(s, addMonths(a.t, -1)); tile(l, fmtNum(a.v, a.v > 100 ? 1 : 3), `1M ${fmtChg(s, chg(s, b.v, a.v))}`, 'Yahoo Finance · ' + nice(a.t)); };
  const yl = (id, l) => { if (!has(id)) return; const s = S[id], a = asOf(s, state.to), b = asOf(s, addMonths(a.t, -3)); tile(l, fmtNum(a.v, 2) + '%', b ? `3M ${fmtChg(s, chg(s, b.v, a.v))}` : '', 'OECD · ' + monthLab(a.t)); };
  const lv2 = (id, l, foot) => { if (!has(id)) return; const a = asOf(S[id], state.to); tile(l, pctF1(a.v), foot, 'DGBAS · ' + (S[id].freq === 'Q' ? 'quarter to ' + monthLab(addMonths(a.t, 2)) : monthLab(a.t))); };
  const lv = (id, l, foot) => { if (!has(id)) return; const a = asOf(S[id], state.to); tile(l, pctF1(a.v), foot, 'OECD · ' + (S[id].freq === 'Q' ? 'quarter to ' : '') + monthLab(a.t)); };
  eq('STI', 'STI'); eq('KOSPI', 'KOSPI'); fx('USDKRW', 'USD/KRW'); yl('KR_10Y', 'Korea 10Y yield'); lv('KR_CPI_YOY', 'Korea CPI', 'year-on-year'); lv('KR_EXP_YOY', 'Korea exports', 'year-on-year, USD');
  eq('TWSE', 'Taiwan Weighted'); fx('USDTWD', 'USD/TWD'); lv2('TW_EXP_YOY', 'Taiwan exports', 'YoY, 3-month sum'); lv2('TW_CPI_YOY', 'Taiwan CPI', 'year-on-year'); lv2('TW_GDP_YOY', 'Taiwan GDP', 'real, year-on-year');
  eq('NIFTY', 'Nifty 50'); fx('USDINR', 'USD/INR'); yl('IN_10Y', 'India 10Y yield'); lv('IN_CPI_YOY', 'India CPI', 'RBI target 4%'); lv('IN_GDP_YOY', 'India GDP', 'real, year-on-year');
  const rows = NOW_CLI.map(([id, mode]) => nowCli(id, mode)).filter(Boolean);
  if (rows.length) tile('Leading indices rising', `${rows.filter(r => r.v > 0).length} of ${rows.length}`, 'six-month change', 'OECD, DOSM');
  const k = nowCli('CLI_KOR', 'chg6'); if (k) tile('Korea leading index', sign(k.v) + fmtNum(Math.abs(k.v), 2) + ' pts', 'led Taiwan ~5m · 6-month change', 'OECD · ' + monthLab(k.t));
  const br = llLatest('BRENT', 'yoy'); if (br) tile('Brent, YoY', pctF1(br.v), 'led India 10Y ~2m, Korea CPI ~7m', 'month-end ' + monthLab(br.t));
  const dx = llLatest('DXY', 'yoy'); if (dx) tile('US dollar (DXY), YoY', pctF1(dx.v), 'leads Korea exports ↓', 'month-end ' + monthLab(dx.t));
}

function buildCnJp() {
  const g = $('#asiaGrid'), p1 = v => fmtNum(v, 1) + '%', p2 = v => fmtNum(v, 2) + '%', a0 = v => fmtNum(v, 0) + '%';
  g.append(el('h3', { class: 'section', text: 'China' }));
  makeCard(g, { key: 'cn_infl', title: 'China: inflation', sub: 'Consumer prices, year-on-year %. Monthly. Rates are under Rates & bonds.',
    render: idsCard(['CN_CPI_YOY'], p1, p1, { zero: true, hlines: [{ y: 3, label: '3% target' }] }) });
  makeCard(g, { key: 'cn_trade', title: 'China: trade', sub: 'Merchandise exports and imports, USD, seasonally adjusted, year-on-year %.',
    render: idsCard(['CN_EXP_YOY', 'CN_IMP_YOY'], p1, a0, { zero: true }) });
  makeCard(g, { key: 'cn_conf', title: 'China: PMI and confidence', seg: { key: 'cnConf', options: [['bci', 'Official PMI'], ['cci', 'Consumer']] },
    render: c => { const b = state.cnConf === 'bci';
      if (b) {   // the NBS manufacturing PMI on its own scale (owner's request, 24 Nov 2026)
        cnPmiPrep(); if (!has('CN_PMI')) return setEmpty(c, 'Waiting for data.');
        c.subEl.textContent = 'Official manufacturing PMI (National Bureau of Statistics): above 50 = expanding, below 50 = contracting.';
        drawLines(c, [{ name: 'China official manufacturing PMI', data: pts(S.CN_PMI, state.from, state.to) }], { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0), hlines: [{ y: 50, label: '50 = no change' }] });
        const s = S.CN_PMI, a = asOf(s, state.to); let k = 0; for (let i = a.i; i >= 0 && (s.v[i] >= 50) === (a.v >= 50); i--) k++;
        const b3 = asOf(s, addMonths(a.t, -3));
        setNote(c, `${fmtNum(a.v, 1)} in ${monthLab(a.t)}: ${a.v >= 50 ? 'expanding' : 'contracting'} for ${k} month${k === 1 ? '' : 's'} in a row${b3 ? `; ${sign(a.v - b3.v)}${fmtNum(Math.abs(a.v - b3.v), 1)} over 3 months` : ''}. `
          + 'The official PMI surveys about 3,000 manufacturers, weighted to large and state-owned firms; the private China PMI (smaller, export-oriented firms) is S&P Global’s licensed data and is not shown. All economies’ surveys side by side: Regime & Leading → PMIs & surveys.');
        return setSource(c, PMI_SRC_CN);
      }
      c.subEl.textContent = 'OECD consumer confidence for China (index, 100 = long-run average).';
      idsCard(['CN_CCI'], v => fmtNum(v, 1), v => fmtNum(v, 0), { hlines: [{ y: 100, label: 'average' }] })(c); } });
  makeCard(g, { key: 'cn_spread', title: 'US − China 10Y spread vs USD/CNY', tall: true, render: renderCnSpread });
  g.append(el('h3', { class: 'section', text: 'Japan' }));
  makeCard(g, { key: 'jp_infl', title: 'Japan: inflation', sub: 'CPI headline, core (ex fresh food, the BoJ focus) and core-core, plus producer prices; year-on-year %.',
    render: idsCard(['JP_CPI_YOY', 'JP_CORE_YOY', 'JP_CORECORE_YOY', 'JP_PPI_YOY'], p1, a0, { zero: true, hlines: [{ y: 2, label: 'BoJ 2% target' }],
      empty: 'Waiting for data.' }) });
  makeCard(g, { key: 'jp_policy', title: 'Japan: policy rate and JGB yields', sub: 'Uncollateralised overnight call rate (BoJ policy rate), JGB 2Y and 10Y, %.',
    render: idsCard(['JP_CALL', 'JGB2Y', 'JGB10Y'], v => fmtNum(v, 3) + '%', p1, { zero: true }) });
  makeCard(g, { key: 'jp_tankan', title: 'Japan: Tankan business conditions', sub: 'BoJ Tankan diffusion index, large enterprises (% good − % poor). Dashed = companies’ own forecast for the next quarter.',
    render: idsCard(['JP_TANKAN_LM', 'JP_TANKAN_LN', 'JP_TANKAN_LM_F', 'JP_TANKAN_LN_F'], v => sign(v) + fmtNum(Math.abs(v), 0), v => fmtNum(v, 0), { zero: true, dashed: ['JP_TANKAN_LM_F', 'JP_TANKAN_LN_F'] }) });
  makeCard(g, { key: 'jp_act', title: 'Japan: activity', seg: { key: 'jpAct', options: [['output', 'Output & trade'], ['labour', 'Labour']] },
    render: c => { const o = state.jpAct === 'output';
      c.subEl.textContent = o ? 'Industrial production, exports (USD, SA) and retail sales volume, year-on-year %.' : 'Hourly earnings year-on-year % and the unemployment rate, %.';
      idsCard(o ? ['JP_IP_YOY', 'JP_EXP_YOY', 'JP_RETAIL_YOY'] : ['JP_WAGES_YOY', 'JP_UNEMP'], p1, a0, { zero: true })(c); } });
  makeCard(g, { key: 'jp_boj', title: 'Bank of Japan balance sheet', seg: { key: 'jpBoj', options: [['assets', 'Total assets'], ['mb', 'Monetary base YoY']] },
    render: c => {
      if (state.jpBoj === 'assets') {
        c.subEl.textContent = 'Bank of Japan total assets, ¥ trillion (month-end).';
        if (!has('JP_BOJ_ASSETS')) return setEmpty(c, 'Waiting for data.');
        drawLines(c, [{ name: 'BoJ total assets', data: pts(S.JP_BOJ_ASSETS, state.from, state.to).map(([t, v]) => [t, v / 10000]) }], { fmt: v => '¥' + fmtNum(v, 0) + 'tn', axisFmt: v => '¥' + fmtNum(v, 0) + 'tn' });
        setSource(c, srcOf(['JP_BOJ_ASSETS']));
      } else { c.subEl.textContent = 'Monetary base, year-on-year %. Negative = the BoJ is shrinking its balance sheet.'; idsCard(['JP_MB_YOY'], p1, a0, { zero: true })(c); }
    } });
}
function renderCLI(c) {
  const ids = ['CLI_USA', 'CLI_CHN', 'CLI_JPN', 'CLI_DEU', 'CLI_KOR', 'CLI_IND', 'CLI_AUS', 'CLI_IDN'].filter(id => has(id));
  if (!ids.length) return setEmpty(c, 'Waiting for data.');
  drawLines(c, ids.map((id, i) => ({ name: S[id].label.replace(' leading indicator', ''), data: pts(S[id], state.from, state.to), color: col(i) })),
    { fmt: v => fmtNum(v, 2), axisFmt: v => fmtNum(v, 1), endLabels: false, hlines: [{ y: 100, label: 'trend' }] });
  setSource(c, 'OECD Composite Leading Indicators (amplitude adjusted)');
  const rising = ids.filter(id => { const s = S[id], a = asOf(s, state.to), b = a && asOf(s, addMonths(a.t, -3)); return a && b && a.v > b.v; });
  setNote(c, `Above 100 = growth above trend; the direction matters more than the level (rising = expanding momentum). Rising over the last 3 months: ${rising.length ? rising.map(id => S[id].label.replace(' leading indicator', '')).join(', ') : 'none'}.`);
}

// ------------------------------------------------------------------ AI
let AI = null;
const AI_BASKET = ['NVDA', 'AVGO', 'TSM', 'AMD', 'MSFT', 'GOOGL', 'AMZN', 'META'];
const fmtTok = v => v >= 1e12 ? fmtNum(v / 1e12, 1) + 'T' : v >= 1e9 ? fmtNum(v / 1e9, 1) + 'B' : fmtNum(v / 1e6, 1) + 'M';
const usd = v => v >= 1e9 ? '$' + fmtNum(v / 1e9, v >= 1e10 ? 0 : 1) + 'bn' : '$' + fmtNum(v / 1e6, 0) + 'm';
const OR_SRC = 'OpenRouter rankings (openrouter.ai/rankings) and models API; benchmark scores from Artificial Analysis as shown on OpenRouter';
const EPOCH_SRC = 'Epoch AI data (epoch.ai/data, CC BY 4.0)';
function hbar(c, rows, { valFmt, label, color }) {
  const o = baseOpt(); o.legend.show = false;
  o.grid = { left: 8, right: 70, top: 8, bottom: 8, containLabel: true };
  o.tooltip = { ...o.tooltip, trigger: 'item', formatter: p => { const r = rows[p.dataIndex]; return `<b>${esc(valFmt(r.v))}</b> <span style="color:${tok('--ink-2')}">${esc(r.name)}</span>` + (r.tip ? `<br><span style="color:${tok('--ink-2')}">${esc(r.tip)}</span>` : ''); } };
  o.xAxis = { type: 'value', axisLabel: { color: tok('--muted'), fontSize: 11, formatter: v => valFmt(v) }, splitLine: { lineStyle: { color: tok('--grid') } } };
  o.yAxis = { type: 'category', inverse: true, data: rows.map(r => r.name), axisLabel: { color: tok('--ink-2'), fontSize: 11, width: 190, overflow: 'truncate' }, axisLine: { show: false }, axisTick: { show: false } };
  o.series = [{ type: 'bar', barWidth: '62%', data: rows.map(r => ({ value: r.v, itemStyle: { color: color || tok('--s1'), borderRadius: [0, 4, 4, 0] } })),
    label: { show: true, position: 'right', color: tok('--ink-2'), fontSize: 11, formatter: p => valFmt(p.value) } }];
  c.chartEl.style.height = Math.max(260, rows.length * 24 + 30) + 'px';
  const ch = inst(c); ch.resize(); ch.setOption(o, true);
  c.csv = [[label, 'Value'], ...rows.map(r => [r.name, r.v])];
}
function aiKpis() {
  const box = $('#aiKpis'); box.replaceChildren();
  const tile = (label, val, delta, foot) => box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: label }), el('div', { class: 'k-value', text: val }),
    el('div', { class: 'k-delta', text: delta }), el('div', { class: 'k-asof', text: foot })));
  const o = AI && AI.openrouter, h = o && o.history;
  if (o && o.week && o.week.length) {
    const tot = o.week.reduce((a, r) => a + r.tokens, 0);
    const n = h ? h.top20_weekly_tokens.length : 0, prev = n > 7 ? h.top20_weekly_tokens[n - 8] : null;
    tile('OpenRouter tokens/week', fmtTok(tot), prev ? `vs a week earlier ${sign(tot / prev - 1)}${fmtNum(Math.abs(tot / prev - 1) * 100, 0)}%` : 'top 20 models; history builds daily', 'week to ' + o.week_date);
    const wp = h && h.usage_weighted_input_price[n - 1]; if (wp != null) tile('Avg price paid, input', '$' + fmtNum(wp, 3) + '/M', 'usage-weighted · top 20 models', 'OpenRouter');
    const cp = h && h.request_weighted_cost_per_request_cents[n - 1]; if (cp != null) tile('Avg cost per request', fmtNum(cp, 2) + '¢', 'top 20 models · by request', 'OpenRouter');
    const fr = (o.scatter || []).slice().sort((a, b) => b.intel - a.intel)[0];
    if (fr) tile('Frontier model score', fmtNum(fr.intel, 1), fr.name.replace(/^[^:]+:\s*/, ''), 'Artificial Analysis index');
    const near = h && h.cheapest_near_frontier_price[n - 1]; if (near != null) tile('Cheapest near-frontier', '$' + fmtNum(near, 2) + '/M', 'within 5 pts of top', 'OpenRouter');
  }
  const ids = AI_BASKET.filter(id => has(id));
  if (ids.length && has('SPX')) {
    const ytd = id => { const s = S[id], a = asOf(s, state.to), b = asOf(s, Date.UTC(new Date(a.t).getUTCFullYear() - 1, 11, 31)); return b ? a.v / b.v - 1 : null; };
    const avg = ids.map(ytd).filter(x => x != null); const bk = avg.reduce((a, b) => a + b, 0) / avg.length, sp = ytd('SPX');
    tile('AI equity basket, YTD', sign(bk) + fmtNum(Math.abs(bk) * 100, 1) + '%', `S&P 500 ${sign(sp)}${fmtNum(Math.abs(sp) * 100, 1)}%`, 'equal-weight, 8 stocks');
  }
}
function renderAiShare(c) {
  const o = AI && AI.openrouter; if (!o || !o.week || !o.week.length) return setEmpty(c, 'Waiting for OpenRouter data.');
  const by = {}; let tot = 0; for (const r of o.week) { by[r.org] = (by[r.org] || 0) + r.tokens; tot += r.tokens; }
  const rows = Object.entries(by).map(([k, v]) => ({ name: k, v: v / tot * 100 })).sort((a, b) => b.v - a.v);
  c.subEl.textContent = `Share of top-20 model tokens by model maker, week to ${o.week_date}.`;
  hbar(c, rows, { valFmt: v => fmtNum(v, 1) + '%', label: 'Model maker', color: tok('--s2') });
  setSource(c, OR_SRC);
}
function renderAiHistory(c) {
  const h = AI && AI.openrouter && AI.openrouter.history;
  if (!h || !h.date || h.date.length < 2) return setEmpty(c, `OpenRouter only publishes the current week, so this dashboard archives a snapshot every day. The history line starts ${h && h.date ? h.date[0] : 'with the first run'} and fills in over the coming weeks.`);
  const t = h.date.map(d => Date.parse(d));
  drawPair(c, { name: 'Weekly tokens, top 20 models', data: t.map((x, i) => [x, h.top20_weekly_tokens[i]]) }, { name: 'Usage-weighted input price ($/M)', data: t.map((x, i) => [x, h.usage_weighted_input_price[i]]) },
    { fmtA: fmtTok, fmtB: v => '$' + fmtNum(v, 3), axisA: fmtTok, axisB: v => '$' + fmtNum(v, 2) });
  setSource(c, OR_SRC + '; archived daily by this dashboard');
}
function renderAiFrontier(c) {
  const o = AI && AI.openrouter; if (!o || !o.scatter || !o.scatter.length) return setEmpty(c, 'Waiting for OpenRouter data.');
  const pts_ = o.scatter.filter(x => x.wprice > 0);
  // Pareto frontier: best score at or below each price
  const sorted = pts_.slice().sort((a, b) => a.wprice - b.wprice); let best = -1; const pareto = new Set();
  for (const p of sorted) if (p.intel > best) { best = p.intel; pareto.add(p.slug); }
  const o2 = baseOpt(); o2.legend.show = false;
  o2.grid = { left: 8, right: 24, top: 14, bottom: 30, containLabel: true };
  o2.tooltip = { ...o2.tooltip, trigger: 'item', formatter: p => { const d = pts_[p.dataIndex]; return `<b>${esc(d.name)}</b><br>Intelligence ${fmtNum(d.intel, 1)} · $${fmtNum(d.wprice, 3)}/M input` + (d.cpr_cents != null ? ` · ${fmtNum(d.cpr_cents, 2)}¢/request` : ''); } };
  o2.xAxis = { type: 'log', name: 'usage-weighted input price, $ per million tokens (log scale)', nameLocation: 'middle', nameGap: 28, nameTextStyle: { color: tok('--muted'), fontSize: 11 },
    axisLabel: { color: tok('--muted'), fontSize: 11, formatter: v => '$' + v }, splitLine: { lineStyle: { color: tok('--grid') } } };
  o2.yAxis = valAxis(v => fmtNum(v, 0), { name: 'intelligence index', nameTextStyle: { color: tok('--muted'), fontSize: 11 } });
  o2.series = [{ type: 'scatter', data: pts_.map(d => ({ value: [d.wprice, d.intel], symbolSize: pareto.has(d.slug) ? 11 : 8,
      itemStyle: { color: pareto.has(d.slug) ? tok('--s1') : hexA(tok('--s1'), 0.35), borderColor: tok('--surface'), borderWidth: 1.5 },
      label: { show: pareto.has(d.slug), formatter: d.name.split(': ').pop().slice(0, 22), position: 'right', fontSize: 10, color: tok('--ink-2') } })) },
    { type: 'line', step: 'end', data: sorted.filter(p => pareto.has(p.slug)).map(p => [p.wprice, p.intel]), showSymbol: false, lineStyle: { color: tok('--s1'), width: 1, type: 'dashed' }, silent: true }];
  c.chartEl.style.height = '420px';
  const ch = inst(c); ch.resize(); ch.setOption(o2, true);
  c.csv = [['Model', 'Intelligence', 'Input $/M (usage-weighted)', 'Cost per request (¢)'], ...pts_.map(d => [d.name, d.intel, d.wprice, d.cpr_cents ?? ''])];
  setNote(c, 'Each dot is a model. Highlighted dots form the price/performance frontier: the most capable model at or below each price. Moving down and right over time = AI getting cheaper for the same capability.');
  setSource(c, OR_SRC);
}
function renderAiCost(c) {
  const o = AI && AI.openrouter; if (!o || !o.week) return setEmpty(c, 'Waiting for OpenRouter data.');
  const rows = o.week.filter(r => r.cpr_cents != null).slice(0, 15).map(r => ({ name: r.name, v: r.cpr_cents, tip: `${fmtTok(r.tokens)} tokens this week` })).sort((a, b) => b.v - a.v);
  c.subEl.textContent = 'Average cost of one request (a "task" sent to the model) for the most-used models, US cents. Reflects both price per token and how much each request uses.';
  hbar(c, rows, { valFmt: v => fmtNum(v, 2) + '¢', label: 'Model', color: tok('--s3') });
  setNote(c, 'OpenRouter publishes this figure without a unit; it is consistent with US cents (e.g. GPT-4, with an 8k-token limit, shows 1.38, i.e. about 460 tokens at $30/M).');
  setSource(c, OR_SRC);
}
function epochLines(c, obj, { fmt, axisFmt, log = false, dashed = {} }) {
  const names = Object.keys(obj || {}); if (!names.length) return setEmpty(c, 'Waiting for Epoch AI data.');
  const list = names.map((n, i) => ({ name: n, data: obj[n].map(([d, v]) => [Date.parse(d), v]).filter(p => p[0] >= state.from && p[0] <= state.to), color: col(i),
    extra: dashed[n] ? { lineStyle: { width: 2, type: 'dashed', color: col(i) } } : { showSymbol: true, symbolSize: 5 } })).filter(l => l.data.length);
  drawLines(c, list, { fmt, axisFmt, endLabels: list.length <= 4, yExtra: log ? { type: 'log' } : {} });
}
function buildAI() {
  const g = $('#aiGrid');
  g.append(el('h3', { class: 'section', text: 'Adoption: who is using what (OpenRouter)' }));
  makeCard(g, { key: 'ai_share', title: 'Share by model maker', range: false, render: renderAiShare });
  makeCard(g, { key: 'ai_hist', title: 'Token volume and price paid over time', wide: true, render: renderAiHistory });
  g.append(el('h3', { class: 'section', text: 'Prices and cost per task' }));
  makeCard(g, { key: 'ai_frontier', title: 'Price vs capability', range: false, render: renderAiFrontier });
  makeCard(g, { key: 'ai_cpr', title: 'Cost per request', range: false, render: renderAiCost });
  g.append(el('h3', { class: 'section', text: 'Capability, revenue and build-out (Epoch AI)' }));
  makeCard(g, { key: 'ai_bench', title: 'Frontier capability over time', defaultRange: '5Y', sub: 'Best score to date on two hard benchmarks: GPQA Diamond (PhD-level science questions) and SWE-bench Verified (real software engineering tasks), %.',
    render: c => { const e = AI && AI.epoch; if (!e) return setEmpty(c, 'Waiting for Epoch AI data.');
      const step = a => (a || []).map(([d, v]) => [Date.parse(d), v]).filter(p => p[0] >= state.from && p[0] <= state.to);
      drawLines(c, [{ name: 'GPQA Diamond', data: step(e.gpqa), extra: { step: 'end' } }, { name: 'SWE-bench Verified', data: step(e.swe), extra: { step: 'end' } }],
        { fmt: v => fmtNum(v, 1) + '%', axisFmt: v => v + '%', yExtra: { max: 100 } });
      const lg = (e.gpqa || []).slice(-1)[0]; setNote(c, lg ? `Latest GPQA record: ${lg[1]}% by ${lg[2]} (${lg[3]}, ${lg[0]}).` : ''); setSource(c, EPOCH_SRC + ': benchmark_data'); } });
  makeCard(g, { key: 'ai_rev', title: 'AI lab revenue (annualised run rate)', defaultRange: '5Y', sub: 'Reported annualised revenue, USD, log scale. Points are individual reports collected by Epoch AI.',
    render: c => { epochLines(c, AI && AI.epoch && AI.epoch.revenue, { fmt: usd, axisFmt: usd, log: true }); setSource(c, EPOCH_SRC + ': ai_companies (revenue reports)'); } });
  makeCard(g, { key: 'ai_dc', title: 'AI data-centre power capacity', defaultRange: '5Y', sub: 'Total power of the large AI data centres Epoch AI tracks, gigawatts. Dashed = announced / projected.',
    render: c => { const e = AI && AI.epoch; if (!e || !e.dc_power) return setEmpty(c, 'Waiting for Epoch AI data.');
      const lim = p => p.map(([d, v]) => [Date.parse(d), v / 1000]).filter(p => p[0] >= state.from);
      drawLines(c, [{ name: 'Built', data: lim(e.dc_power) }, { name: 'Planned', data: lim([e.dc_power[e.dc_power.length - 1], ...(e.dc_planned || [])]), extra: { lineStyle: { width: 2, type: 'dashed', color: col(1) } } }],
        { fmt: v => fmtNum(v, 1) + ' GW', axisFmt: v => fmtNum(v, 0) + ' GW' });
      inst(c).setOption({ xAxis: { max: null } });
      setNote(c, `${e.dc_count} data centres tracked. For scale, 1 GW is roughly the output of a large nuclear reactor.`); setSource(c, EPOCH_SRC + ': data_centers (timelines)'); } });
  makeCard(g, { key: 'ai_chips', title: 'AI chips shipped (cumulative compute)', defaultRange: '5Y', sub: 'Cumulative AI accelerator compute shipped since 2022 by chip designer, in millions of Nvidia H100-equivalents.',
    render: c => { const e = AI && AI.epoch; const ch = e && e.chips ? Object.fromEntries(Object.entries(e.chips).map(([k, v]) => [k, v.map(([d, x]) => [d, x / 1e6])])) : null;
      epochLines(c, ch, { fmt: v => fmtNum(v, 2) + 'm H100e', axisFmt: v => fmtNum(v, 0) + 'm' }); setSource(c, EPOCH_SRC + ': ai_chip_sales (cumulative by designer)'); } });
  g.append(el('h3', { class: 'section', text: 'Markets' }));
  makeCard(g, { key: 'ai_eq', title: 'AI equity basket vs S&P 500', wide: true, sub: 'Equal-weight Nvidia, Broadcom, TSMC, AMD, Microsoft, Alphabet, Amazon and Meta (= 100 at range start), against the S&P 500 and the semiconductor ETF.',
    render: c => { const ids = AI_BASKET.filter(id => has(id)); if (!ids.length || !has('SPX')) return setEmpty(c, 'Waiting for data (next daily run).');
      const base = {}; ids.forEach(id => { const a = asOf(S[id], state.from) || { v: S[id].v[0] }; base[id] = a.v; });
      const b = []; for (const [t] of pts(S.SPX, state.from, state.to)) { let x = 0, n = 0; for (const id of ids) { const a = asOf(S[id], t); if (a) { x += a.v / base[id]; n++; } } if (n === ids.length) b.push([t, x / n * 100]); }
      const reb = id => { const p = pts(S[id], state.from, state.to), b0 = asOf(S[id], state.from) || (p[0] && { v: p[0][1] }); return b0 ? p.map(([t, v]) => [t, v / b0.v * 100]) : []; };
      drawLines(c, [{ name: 'AI basket', data: b }, { name: 'S&P 500', data: reb('SPX') }, ...(has('SMH') ? [{ name: 'Semiconductors (SMH)', data: reb('SMH') }] : [])], { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0) });
      setSource(c, srcOf([...ids, 'SPX', 'SMH']) + '; basket calculated'); } });
}
function renderAI() {
  aiKpis(); aiExtraTiles();
  ['ai_share', 'ai_hist', 'ai_frontier', 'ai_cpr', 'ai_bench', 'ai_rev', 'ai_dc', 'ai_chips', 'ai_eq', 'chip_rs', 'chip_kr', 'chip_my', 'chip_korea', 'chip_silver', 'chip_mem', 'mem_px', 'mem_lead', 'mem_kr', 'ai_ramp', 'ai_vendor', 'ai_tokprice', 'ai_rampspend', 'ai_rampsize', 'tm_share', 'tm_premium', 'tm_models', 'gpu_rent', 'gpu_table', 'gpu_vast', 'gpu_nvda', 'gpu_tok'].forEach(k => cards[k].render());
}

// ------------------------------------------------------------------ VALUATION
const REER = ['REER_USD', 'REER_EUR', 'REER_JPY', 'REER_CNY', 'REER_GBP', 'REER_SGD', 'REER_MYR', 'REER_KRW', 'REER_INR', 'REER_AUD', 'REER_IDR'];
const STRETCH_EQ = ['SPX', 'NDX', 'SX5E', 'UKX', 'NKY', 'CSI300', 'HSI', 'KOSPI', 'TWSE', 'STI', 'KLCI', 'NIFTY', 'AS51', 'IBOV', 'EEM', 'AAXJ'];
function pctile(s, to, from = -Infinity) {   // share of history (from..to) at or below the latest value
  const a = asOf(s, to); if (!a) return null;
  let n = 0, below = 0; for (let i = 0; i <= a.i; i++) { if (s.t[i] < from) continue; n++; if (s.v[i] <= a.v) below++; }
  return n > 24 ? { p: below / n * 100, v: a.v, t: a.t, n, since: s.t[Math.max(0, idxLE(s, from - 1) + 1)] } : null;
}
function capeNow() {   // CAPE estimated to the latest S&P 500 close (Shiller's file lags a month or two)
  if (!has('SH_CAPE', 'SH_P', 'SPX')) return null;
  const c = asOf(S.SH_CAPE, state.to), p = asOf(S.SH_P, c.t + 20 * DAY), x = asOf(S.SPX, state.to);
  return c && p && x ? { cape: c.v * x.v / p.v, base: c, t: x.t } : null;
}
function stretch(id) {   // % above/below a 10-year log-linear trend, and its z-score vs its own history of deviations
  const s = S[id]; if (!s) return null;
  const W = sampled(id, 'W'), k = upperIdx(W.t, state.to) - 1; if (k < 520) return null;
  const xs = [], ys = []; for (let j = k - 520; j <= k; j++) { xs.push(j); ys.push(Math.log(W.v[j])); }
  const n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
  let sxy = 0, sxx = 0; for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; }
  const b = sxy / sxx, a = my - b * mx, res = ys.map((y, i) => y - (a + b * xs[i]));
  const sd = Math.sqrt(res.reduce((m, r) => m + r * r, 0) / (n - 2)), last = res[n - 1];
  return { pct: (Math.exp(last) - 1) * 100, z: last / sd, trend: (Math.exp(b * 52) - 1) * 100, p: res.filter(r => r <= last).length / n * 100 };   // p: percentile of today's gap among the 10 years'
}
const READ = p => p == null ? ['–', ''] : p >= 80 ? ['Expensive', '--critical'] : p >= 60 ? ['Rich', '--serious'] : p > 40 ? ['Fair', '--muted'] : p > 20 ? ['Cheapish', '--s3'] : ['Cheap', '--good'];
function valRows() {
  const rows = [], to = state.to;
  const add = (group, name, valTxt, p, how, src, invert = false) => rows.push({ group, name, valTxt, p: p == null ? null : (invert ? 100 - p : p), how, src });
  if (has('SH_CAPE')) { const c = pctile(S.SH_CAPE, to), now = capeNow();
    add('US equities', 'CAPE (Shiller P/E10)', `${fmtNum(c.v, 1)}x` + (now ? ` (≈${fmtNum(now.cape, 1)}x today)` : ''), c.p, 'percentile since 1881; high = expensive', 'Shiller'); }
  if (has('SH_PE')) { const c = pctile(S.SH_PE, to); add('US equities', 'Trailing P/E', `${fmtNum(c.v, 1)}x`, c.p, 'since 1871', 'Shiller'); }
  if (has('SH_ECY')) { const c = pctile(S.SH_ECY, to); add('US equities', 'Excess CAPE yield (vs real bonds)', fmtNum(c.v, 2) + '%', c.p, 'since 1881; low = equities expensive vs bonds', 'Shiller', true); }
  if (has('SH_DY')) { const c = pctile(S.SH_DY, to); add('US equities', 'Dividend yield', fmtNum(c.v, 2) + '%', c.p, 'since 1871; low = expensive', 'Shiller', true); }
  if (has('REAL10Y')) { const c = pctile(S.REAL10Y, to); add('US bonds', 'UST 10Y real yield (TIPS)', fmtNum(c.v, 2) + '%', c.p, 'since 2003; high yield = cheap bonds', 'FRED DFII10', true); }
  if (has('ACM_TP10')) { const c = pctile(S.ACM_TP10, to); add('US bonds', '10Y term premium (ACM)', fmtNum(c.v, 2) + '%', c.p, 'since 1990; high = paid more for duration (cheap)', 'NY Fed', true); }
  if (has('BAA_10Y_BP')) { const c = pctile(S.BAA_10Y_BP, to); add('Credit', 'Baa − 10Y spread', fmtNum(c.v, 0) + 'bp', c.p, 'since 1990; tight = expensive', "Moody's via FRED", true); }
  for (const id of REER) if (has(id)) { const c = pctile(S[id], to); if (c) add('FX (real effective rate)', S[id].label.replace(' REER', ''), fmtNum(c.v, 1), c.p, `percentile since ${new Date(c.since).getUTCFullYear()}; high = strong / expensive`, 'BIS via FRED'); }
  if (has('WTI_LONG', 'CPI')) { const r = combine(S.WTI_LONG, S.CPI, (a, b) => a / b, {}, 40 * DAY); const c = pctile({ ...r, t: r.t, v: r.v }, to);
    if (c) add('Commodities', 'Real oil price (WTI / CPI)', '', c.p, 'since 1959', 'FRED WTISPLC, CPIAUCSL'); }
  if (has('GOLD', 'CPI')) { const r = combine(S.GOLD, S.CPI, (a, b) => a / b, {}, 75 * DAY), c = pctile({ ...r, t: r.t, v: r.v }, to);   // Design plan 3: read by the Evidence board
    if (c) add('Commodities', 'Real gold price (gold / US CPI)', '', c.p, 'since 2005', 'Yahoo Finance (GC=F); FRED CPIAUCSL'); }
  if (has('MY_MGS_10Y', 'MY_CPI_YOY')) { const r = combine(S.MY_MGS_10Y, S.MY_CPI_YOY, (a, b) => a - b, {}, 75 * DAY), c = pctile({ ...r, t: r.t, v: r.v }, to);
    if (c) add('Malaysia', 'MGS 10Y real yield (minus CPI)', fmtNum(c.v, 2) + '%', c.p, 'since 2019; high yield = cheap bonds', 'Bank Negara Malaysia (MGS 10Y); DOSM (CPI)', true); }
  return rows;
}
function renderValTable(c) {
  const b = htmlBody(c), rows = valRows();
  if (!rows.length) { b.append(el('div', { class: 'empty', text: 'Waiting for valuation data (next daily run).' })); return; }
  const tbl = el('table', { class: 'perf' });
  tbl.append(el('thead', {}, el('tr', {}, ...['Measure', 'Now', 'Percentile (expensive = high)', 'Read', 'Basis'].map(h => el('th', { text: h })))));
  const tb = el('tbody'); let g = null;
  for (const r of rows) {
    if (r.group !== g) { g = r.group; tb.append(el('tr', { class: 'grp' }, el('td', { colspan: 5, text: g }))); }
    const [lab, tk] = READ(r.p);
    tb.append(el('tr', { class: 'row', title: 'Source: ' + r.src },
      el('td', { text: r.name }), el('td', { text: r.valTxt }),
      el('td', {}, el('span', { class: 'pbar' }, el('span', { class: 'track' }, el('span', { class: 'fill', style: `width:${(r.p || 0).toFixed(0)}%;background:${tok(tk || '--muted')}` })),
        el('span', { class: 'pv', text: r.p == null ? '–' : Math.round(r.p) }))),
      el('td', {}, el('span', { class: 'chip', style: `--st:${tok(tk || '--muted')}` }, lab)), el('td', { class: 'muted', text: r.how })));
  }
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl));
  c.csv = [['Group', 'Measure', 'Now', 'Percentile (expensive = high)', 'Read', 'Basis'], ...rows.map(r => [r.group, r.name, r.valTxt, r.p == null ? '' : r.p.toFixed(0), READ(r.p)[0], r.how])];
  setNote(c, 'Percentiles are oriented so that a high number always means expensive (for yields and spreads, a low yield is expensive). Valuation is a poor timing tool: expensive markets can stay expensive for years. It says more about 5–10 year returns than the next few months.');
}
function renderCape(c) {
  if (!has('SH_CAPE')) return setEmpty(c, 'Waiting for Shiller data.');
  const p = pts(S.SH_CAPE, state.from, state.to), m = S.SH_CAPE.v.reduce((a, b) => a + b, 0) / S.SH_CAPE.v.length;
  drawLines(c, [{ name: 'CAPE', data: p }], { fmt: v => fmtNum(v, 1) + 'x', axisFmt: v => fmtNum(v, 0) + 'x', hlines: [{ y: +m.toFixed(1), label: `long-run average ${fmtNum(m, 1)}x` }] });
  const now = capeNow();
  setNote(c, now ? `Latest Shiller month ${monthLab(now.base.t)}: ${fmtNum(now.base.v, 1)}x. Rolled forward to the S&P 500 close on ${nice(now.t)}: ≈${fmtNum(now.cape, 1)}x.` : '');
}
function renderCapeFwd(c) {
  if (!has('SH_CAPE', 'SH_FWD10')) return setEmpty(c, 'Waiting for Shiller data.');
  const fm = new Map(S.SH_FWD10.t.map((t, i) => [t, S.SH_FWD10.v[i]])), xs = [], ys = [], dots = [];
  for (let i = 0; i < S.SH_CAPE.t.length; i++) { const t = S.SH_CAPE.t[i]; if (fm.has(t)) { xs.push(Math.log(S.SH_CAPE.v[i])); ys.push(fm.get(t)); dots.push([S.SH_CAPE.v[i], fm.get(t), t]); } }
  const n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
  let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
  const b = sxy / sxx, a = my - b * mx, r2 = sxy * sxy / (sxx * syy);
  const res = ys.map((y, i) => y - (a + b * xs[i])), se = Math.sqrt(res.reduce((m, r) => m + r * r, 0) / (n - 2));
  const now = capeNow(), capeX = now ? now.cape : asOf(S.SH_CAPE, state.to).v, fit = a + b * Math.log(capeX);
  const curve = []; for (let x = 5; x <= 45; x += 1) curve.push([x, a + b * Math.log(x)]);
  const o = baseOpt(); o.legend.show = false;
  o.grid = { left: 8, right: 24, top: 14, bottom: 30, containLabel: true };
  o.tooltip = { ...o.tooltip, trigger: 'item', formatter: p => p.seriesIndex === 0 ? `${esc(monthLab(dots[p.dataIndex][2]))}: CAPE ${fmtNum(p.value[0], 1)}x → next 10 years ${sign(p.value[1])}${fmtNum(Math.abs(p.value[1]), 1)}% a year (real)` : '' };
  o.xAxis = { type: 'value', name: 'CAPE at the start', nameLocation: 'middle', nameGap: 26, nameTextStyle: { color: tok('--muted'), fontSize: 11 }, min: 0, axisLabel: { color: tok('--muted'), fontSize: 11 }, splitLine: { show: false } };
  o.yAxis = valAxis(v => v + '%', { name: 'real return, next 10 years (% a year)', nameTextStyle: { color: tok('--muted'), fontSize: 11 } });
  o.series = [{ type: 'scatter', symbolSize: 4, data: dots.map(d => [d[0], d[1]]), itemStyle: { color: hexA(tok('--s1'), 0.35) } },
    { type: 'line', data: curve, showSymbol: false, lineStyle: { color: tok('--s2'), width: 2 }, silent: true },
    { type: 'line', data: [], markLine: { silent: true, symbol: 'none', data: [{ xAxis: +capeX.toFixed(1), lineStyle: { color: tok('--ink'), type: 'dashed' }, label: { formatter: `today ${fmtNum(capeX, 1)}x`, color: tok('--ink'), fontSize: 11 } }] } }];
  c.chartEl.style.height = '400px';
  const ch = inst(c); ch.resize(); ch.setOption(o, true);
  c.csv = [['Month', 'CAPE', 'Next 10y real return % a year'], ...dots.map(d => [iso(d[2]).slice(0, 7), d[0], d[1]])];
  setNote(c, `Every month since 1881: CAPE then vs the real return of US stocks over the following 10 years. The fitted line (R² ${fmtNum(r2, 2)}) implies about ${sign(fit)}${fmtNum(Math.abs(fit), 1)}% a year real from today's ≈${fmtNum(capeX, 1)}x, with a typical miss of ±${fmtNum(se, 1)}pp. Today's CAPE is near the edge of history, so the estimate leans on few comparable points (mainly 1999–2000).`);
}
function renderERP(c) {
  if (!has('SH_ECY')) return setEmpty(c, 'Waiting for Shiller data.');
  const list = [{ name: 'Excess CAPE yield (Shiller)', data: pts(S.SH_ECY, state.from, state.to) }];
  if (has('SH_CAPE', 'REAL10Y')) {
    const ey = { t: S.SH_CAPE.t, v: S.SH_CAPE.v.map(x => 100 / x) };
    list.push({ name: 'CAPE earnings yield − 10Y TIPS', data: pts(combine(ey, S.REAL10Y, (a, b) => a - b, {}, 40 * DAY), state.from, state.to) });
  }
  drawLines(c, list, { fmt: v => fmtNum(v, 2) + '%', axisFmt: v => fmtNum(v, 0) + '%', zero: true });
}
function renderReer(c) {
  const rows = REER.filter(id => has(id)).map(id => { const s = S[id], a = asOf(s, state.to); if (!a) return null;
    const lo = addMonths(a.t, -120), win = s.v.filter((v, i) => s.t[i] >= lo && s.t[i] <= a.t), avg = win.reduce((x, y) => x + y, 0) / win.length;
    return { name: s.label.replace(' REER', ''), v: (a.v / avg - 1) * 100, t: a.t }; }).filter(Boolean).sort((a, b) => b.v - a.v);
  if (!rows.length) return setEmpty(c, 'Waiting for BIS real exchange rates (next daily run).');
  c.subEl.textContent = `Real effective exchange rate vs its own 10-year average, as of ${monthLab(rows[0].t)}. Positive = stronger (more expensive) than usual.`;
  const o = baseOpt(); o.legend.show = false;
  o.grid = { left: 8, right: 60, top: 8, bottom: 8, containLabel: true };
  o.tooltip = { ...o.tooltip, trigger: 'item', formatter: p => `<b>${sign(p.value)}${fmtNum(Math.abs(p.value), 1)}%</b> <span style="color:${tok('--ink-2')}">${esc(rows[p.dataIndex].name)} vs 10-year average</span>` };
  o.xAxis = { type: 'value', axisLabel: { color: tok('--muted'), fontSize: 11, formatter: v => v + '%' }, splitLine: { lineStyle: { color: tok('--grid') } } };
  o.yAxis = { type: 'category', inverse: true, data: rows.map(r => r.name), axisLabel: { color: tok('--ink-2'), fontSize: 11 }, axisLine: { show: false }, axisTick: { show: false } };
  o.series = [{ type: 'bar', barWidth: '60%', data: rows.map(r => ({ value: +r.v.toFixed(2), itemStyle: { color: r.v >= 0 ? tok('--neg') : tok('--pos'), borderRadius: r.v >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4] } })),
    label: { show: true, position: 'right', color: tok('--ink-2'), fontSize: 11, formatter: p => sign(p.value) + fmtNum(Math.abs(p.value), 1) + '%' } }];
  c.chartEl.style.height = Math.max(280, rows.length * 26 + 30) + 'px';
  const ch = inst(c); ch.resize(); ch.setOption(o, true);
  c.csv = [['Currency', '% vs 10y average'], ...rows.map(r => [r.name, r.v.toFixed(2)])];
  setNote(c, 'Red = rich (stronger than its 10-year norm), blue = cheap. Real effective rates adjust for inflation and weight each currency by trade.');
}
function renderStretch(c) {
  const rows = STRETCH_EQ.filter(id => has(id)).map(id => { const x = stretch(id); return x && { name: S[id].label, v: x.pct, z: x.z, tr: x.trend }; }).filter(Boolean).sort((a, b) => b.v - a.v);
  if (!rows.length) return setEmpty(c, 'Not enough history.');
  const o = baseOpt(); o.legend.show = false;
  o.grid = { left: 8, right: 60, top: 8, bottom: 8, containLabel: true };
  o.tooltip = { ...o.tooltip, trigger: 'item', formatter: p => { const r = rows[p.dataIndex]; return `<b>${sign(r.v)}${fmtNum(Math.abs(r.v), 1)}%</b> vs 10-year trend (${zf(r.z)}σ)<br><span style="color:${tok('--ink-2')}">${esc(r.name)} · trend growth ${fmtNum(r.tr, 1)}% a year</span>`; } };
  o.xAxis = { type: 'value', axisLabel: { color: tok('--muted'), fontSize: 11, formatter: v => v + '%' }, splitLine: { lineStyle: { color: tok('--grid') } } };
  o.yAxis = { type: 'category', inverse: true, data: rows.map(r => r.name), axisLabel: { color: tok('--ink-2'), fontSize: 11 }, axisLine: { show: false }, axisTick: { show: false } };
  o.series = [{ type: 'bar', barWidth: '60%', data: rows.map(r => ({ value: +r.v.toFixed(2), itemStyle: { color: r.v >= 0 ? tok('--neg') : tok('--pos'), borderRadius: r.v >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4] } })),
    label: { show: true, position: 'right', color: tok('--ink-2'), fontSize: 11, formatter: p => `${sign(p.value)}${fmtNum(Math.abs(p.value), 0)}% (${zf(rows[p.dataIndex].z)}σ)` } }];
  c.chartEl.style.height = Math.max(300, rows.length * 26 + 30) + 'px';
  const ch = inst(c); ch.resize(); ch.setOption(o, true);
  c.csv = [['Index', '% vs 10y trend', 'z', 'trend % a year'], ...rows.map(r => [r.name, r.v.toFixed(2), r.z.toFixed(2), r.tr.toFixed(2)])];
  setNote(c, `Price relative to its own 10-year log-linear trend (weekly, local currency), as of ${nice(state.to)}. Not a valuation measure (no earnings), but free for every market: far above trend usually means returns were pulled forward.`);
  setSource(c, srcOf(STRETCH_EQ) + '; trend calculated');
}
function buildValuation() {
  const g = $('#valGrid');
  makeCard(g, { key: 'val_table', title: 'Valuation scorecard', wide: true, range: false, sub: 'Where each market sits against its own history.',
    source: 'Shiller (Yale), FRED (DFII10, BAA10Y, BAMLH0A0HYM2, BIS real effective exchange rates, WTISPLC, CPIAUCSL), NY Fed (ACM term premium)', render: renderValTable });
  g.append(el('h3', { class: 'section', text: 'US equities' }));
  makeCard(g, { key: 'val_cape', title: 'US CAPE (Shiller P/E10)', defaultRange: 'MAX', earliest: Date.UTC(1881, 0, 1), sub: 'Price over 10-year average inflation-adjusted earnings, monthly since 1881.',
    source: 'Robert Shiller, Yale (ie_data.xls); latest estimate rolled forward with the S&P 500 from Yahoo Finance (^GSPC)', render: renderCape });
  makeCard(g, { key: 'val_fwd', title: 'What CAPE has meant for the next 10 years', range: false, source: 'Robert Shiller, Yale (ie_data.xls); regression calculated', render: renderCapeFwd });
  makeCard(g, { key: 'val_erp', title: 'Equity risk premium', wide: true, defaultRange: 'MAX', earliest: Date.UTC(1881, 0, 1),
    sub: 'Earnings yield on stocks minus the real yield on bonds. Low = little extra reward for owning equities over bonds.',
    source: 'Robert Shiller, Yale (Excess CAPE Yield); FRED (DFII10); spread calculated', render: renderERP });
  g.append(el('h3', { class: 'section', text: 'Bonds, FX and global equities' }));
  makeCard(g, { key: 'val_tp', title: 'Treasury term premium and real yield', defaultRange: 'MAX', earliest: Date.UTC(1990, 0, 1),
    sub: 'Extra yield for holding 10-year Treasuries rather than rolling short bills (NY Fed ACM model), and the 10Y real (TIPS) yield, %.',
    source: 'Federal Reserve Bank of New York (ACMTP10); FRED (DFII10)',
    render: c => { const ids = ['ACM_TP10', 'REAL10Y'].filter(x => has(x)); if (!ids.length) return setEmpty(c, 'Waiting for data.');
      drawLines(c, ids.map((id, i) => ({ name: S[id].label, data: pts(S[id], state.from, state.to), color: col(i) })), { fmt: v => fmtNum(v, 2) + '%', axisFmt: v => fmtNum(v, 1) + '%', zero: true }); } });
  makeCard(g, { key: 'val_reer', title: 'Currency valuation', range: false, source: 'BIS real effective exchange rates (broad) via FRED', render: renderReer });
  makeCard(g, { key: 'val_stretch', title: 'Global equities: price vs 10-year trend', wide: true, range: false, render: renderStretch });
}
function renderValuation() { ['val_table', 'val_cape', 'val_fwd', 'val_erp', 'val_tp', 'val_reer', 'val_stretch'].forEach(k => cards[k].render()); }

// ------------------------------------------------------------------ DATA HEALTH
let HEALTH = null;
function renderHealth() {
  const box = $('#healthBody'); box.replaceChildren();
  if (!HEALTH) { box.append(el('div', { class: 'empty', text: 'The data health report arrives with the next daily run.' })); return; }
  const cnt = s => HEALTH.rows.filter(r => r.state === s).length;
  box.append(el('p', { text: `Checked ${HEALTH.checked_utc}: ${HEALTH.n} series. ${cnt('stale')} stale, ${cnt('missing')} missing, ${cnt('kept previous')} using the previous download, ${cnt('ok')} up to date.` }),
    el('p', { class: 'muted small', text: 'A series is stale when its latest observation is older than its normal publishing rhythm allows (daily 10 days, weekly 3 weeks, monthly ~4 months, quarterly ~8 months). When anything is stale or missing, the daily run opens a "Data health alert" issue in the GitHub repo (GitHub emails you) and closes it once the data is back.' }));
  const tbl = el('table', { class: 'perf' });
  tbl.append(el('thead', {}, el('tr', {}, ...['State', 'Series', 'Source', 'Frequency', 'Latest data', 'Age (days)'].map(h => el('th', { text: h })))));
  const tb = el('tbody'), col_ = { stale: '--critical', missing: '--serious', 'kept previous': '--warning', ok: '--good' };
  const bad = HEALTH.rows.filter(r => r.state !== 'ok'), good = HEALTH.rows.filter(r => r.state === 'ok');
  for (const [name, list] of [[`Needs attention · ${bad.length}`, bad], [`Up to date · ${good.length}`, good]]) {
    if (!list.length) continue;
    tb.append(el('tr', { class: 'grp' }, el('td', { colspan: 6, text: name })));
    for (const r of list) tb.append(el('tr', { class: 'row' }, el('td', {}, el('span', { class: 'chip', style: `--st:${tok(col_[r.state])}` }, r.state)),
      el('td', { text: `${r.label} (${r.id})` }), el('td', { class: 'muted', text: r.source }), el('td', { text: r.freq }), el('td', { text: r.last }), el('td', { text: r.age_days == null ? '' : String(r.age_days) })));
  }
  tbl.append(tb); box.append(el('div', { class: 'table-wrap' }, tbl));
  foldableGroups(tb, 'health', name => name.startsWith('Up to date'));
}

// ------------------------------------------------------------------ POSITIONING & VOLATILITY
let POS = null;
state.posSel = 'ES';
const COT_SRC = 'CFTC Commitments of Traders (publicreporting.cftc.gov): Traders in Financial Futures and Disaggregated reports, futures only';
function posSeries(m, key) { return { t: m.d.map(x => x * DAY), v: m[key], kind: 'level' }; }
function posStats(m, key = 'spec') {   // latest vs last 3 years (156 weeks) up to the "To" date
  const s = posSeries(m, key), a = asOf(s, state.to); if (!a) return null;
  const lo = Math.max(0, a.i - 155), win = s.v.slice(lo, a.i + 1).filter(v => v != null);
  if (win.length < 52) return null;
  const mean = win.reduce((x, y) => x + y, 0) / win.length, sd = Math.sqrt(win.reduce((x, y) => x + (y - mean) ** 2, 0) / (win.length - 1));
  const pct = win.filter(v => v <= a.v).length / win.length * 100;
  return { v: a.v, t: a.t, z: sd > 0 ? (a.v - mean) / sd : 0, pct, chg: a.i > 0 ? a.v - s.v[a.i - 1] : null, chg4: a.i > 3 ? a.v - s.v[a.i - 4] : null };
}
const crowd = (p, v = 0) => p >= 90 ? (v > 0 ? ['Crowded long', '--critical'] : ['Shorts covered (3y high)', '--serious'])
  : p <= 10 ? (v < 0 ? ['Crowded short', '--s1'] : ['Longs cut (3y low)', '--s3'])
  : p >= 75 ? ['Long-heavy', '--serious'] : p <= 25 ? ['Short-heavy', '--s3'] : ['Neutral', '--muted'];
function realizedVol(id, n = 21) {   // annualised realised vol of daily log returns, rolling n days
  const s = S[id], t = [], v = [];
  for (let i = n; i < s.t.length; i++) { let m = 0, q = 0; for (let k = i - n + 1; k <= i; k++) { const r = Math.log(s.v[k] / s.v[k - 1]); m += r; q += r * r; }
    const mean = m / n; t.push(s.t[i]); v.push(Math.sqrt((q / n - mean * mean) * n / (n - 1)) * Math.sqrt(252) * 100); }
  return { t, v, kind: 'level' };
}
let rvCache = null;
function posvolKpis() {
  const box = $('#pvKpis'); box.replaceChildren();
  const tile = (label, val, delta, foot) => box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: label }), el('div', { class: 'k-value', text: val }),
    el('div', { class: 'k-delta', text: delta }), el('div', { class: 'k-asof', text: foot })));
  if (has('VIX')) { const p = pctRank(S.VIX, state.to, 10); if (p) tile('VIX', fmtNum(p.v, 1), `${ordinal(p.p)} percentile (10y)`, 'as of ' + nice(p.t)); }
  if (has('VIX', 'VIX3M')) { const a = asOf(S.VIX, state.to), b = asOf(S.VIX3M, state.to), r = b.v / a.v;
    tile('VIX 3M / VIX', fmtNum(r, 2), r <= 1 ? '⚠ below 1, inverted: near-term stress priced above 3-month' : 'above 1: calm (contango)', nice(a.t)); }
  if (has('VIX', 'SPX')) { rvCache = rvCache || realizedVol('SPX'); const a = asOf(S.VIX, state.to), r = asOf(rvCache, state.to);
    if (r) tile('VIX − realised vol', sign(a.v - r.v) + fmtNum(Math.abs(a.v - r.v), 1) + ' pts', `S&P 500 realised (1m) ${fmtNum(r.v, 1)}%`, 'insurance premium'); }
  if (has('MOVE')) { const p = pctRank(S.MOVE, state.to, 10); if (p) tile('MOVE (rates vol)', fmtNum(p.v, 0), `${ordinal(p.p)} percentile (10y)`, nice(p.t)); }
  sentKpis(tile);
  if (POS) { const st = Object.values(POS.markets).map(m => posStats(m)).filter(Boolean);
    tile('Crowded positions', `${st.filter(s => s.pct >= 90 || s.pct <= 10).length} of ${st.length}`, 'speculators at a 3-year extreme (top/bottom 10%)', 'CFTC, week of ' + nice(Math.max(...st.map(s => s.t)))); }
}
function renderVolTS(c) {
  const ids = ['VIX9D', 'VIX', 'VIX3M', 'VIX6M'], names = ['9 days', '30 days', '3 months', '6 months'];
  if (!ids.every(id => has(id))) return setEmpty(c, 'Waiting for VIX term-structure data (next daily run).');
  const at = t => ids.map(id => { const a = asOf(S[id], t); return a ? a.v : null; });
  const now = asOf(S.VIX, state.to).t, comps = [['Now (' + nice(now) + ')', now], ['1 month ago', addMonths(now, -1)], ['1 year ago', addMonths(now, -12)]];
  const o = baseOpt(); o.legend.data = comps.map(x => x[0]);
  o.xAxis = { type: 'category', data: names, boundaryGap: false, axisLabel: { color: tok('--muted'), fontSize: 11 }, axisLine: { lineStyle: { color: tok('--axis') } }, axisTick: { show: false } };
  o.yAxis = valAxis(v => fmtNum(v, 0));
  o.tooltip.formatter = ps => `<div style="color:${tok('--ink-2')};margin-bottom:4px">${esc(ps[0].axisValue)}</div>` + ps.map(p => `<div><b>${fmtNum(p.value, 1)}</b> <span style="color:${tok('--ink-2')}">${esc(p.seriesName)}</span></div>`).join('');
  o.series = comps.map(([n, t], i) => ({ ...line(n, at(t), col(i)), sampling: undefined, showSymbol: true, symbolSize: 7, lineStyle: { width: i ? 2 : 3, color: col(i) } }));
  inst(c).setOption(o, true);
  c.csv = [['Tenor', ...comps.map(x => x[0])], ...names.map((n, j) => [n, ...comps.map(([, t]) => at(t)[j])])];
  const v = at(now); setNote(c, v[0] > v[2] ? 'Inverted: near-term protection costs more than 3-month. This usually happens during sell-offs and has tended to mark stress peaks.' : 'Upward-sloping (contango): the normal shape in calm markets.');
}
function renderVolRatio(c) {
  if (!has('VIX', 'VIX3M', 'SPX')) return setEmpty(c, 'Waiting for data (next daily run).');
  const r = combine(S.VIX3M, S.VIX, (a, b) => a / b, {}, 4 * DAY);   // inverted ratio: falls with the S&P 500 in stress
  drawPair(c, { name: 'VIX 3M / VIX', data: pts(r, state.from, state.to) }, { name: 'S&P 500', data: pts(S.SPX, state.from, state.to) },
    { fmtA: v => fmtNum(v, 2), fmtB: v => fmtNum(v, 0), axisA: v => fmtNum(v, 2), axisB: v => fmtNum(v, 0) });
  inst(c).setOption({ series: [{ markLine: { silent: true, symbol: 'none', data: [{ yAxis: 1, lineStyle: { color: tok('--critical'), type: 'dashed' }, label: { formatter: 'stress below 1.0 (inverted curve)', color: tok('--muted'), fontSize: 11, position: 'insideStartBottom' } }] } }] });
  // what happened next: S&P 500 1m and 3m returns after the ratio first crosses above 1 (since 2007)
  const fwd = (t, m) => { const a = asOf(S.SPX, t), b = asOf(S.SPX, addMonths(t, m)); return a && b && b.t > a.t + 20 * DAY ? b.v / a.v - 1 : null; };
  const ev = []; let lastEv = -Infinity;
  for (let i = 1; i < r.t.length; i++) if (r.v[i] <= 1 && r.v[i - 1] > 1 && r.t[i] - lastEv > 60 * DAY) { ev.push(r.t[i]); lastEv = r.t[i]; }
  const avg = (arr) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length * 100 : null;
  const f1 = ev.map(t => fwd(t, 1)).filter(x => x != null), f3 = ev.map(t => fwd(t, 3)).filter(x => x != null);
  const all1 = [], all3 = []; for (let i = 0; i < S.SPX.t.length; i += 21) { const t = S.SPX.t[i]; if (t < r.t[0]) continue; const a = fwd(t, 1), b = fwd(t, 3); if (a != null) all1.push(a); if (b != null) all3.push(b); }
  setNote(c, `Shown as VIX 3M ÷ VIX so it moves with the S&P 500. Above 1.0 = normal upward-sloping vol curve (calm). Below 1.0 = inverted: near-term fear priced above 3-month (stress). Since ${new Date(r.t[0]).getUTCFullYear()}, the ratio has dropped below 1 on ${ev.length} separate occasions. Average S&P 500 return afterwards: ${fmtNum(avg(f1), 1)}% over 1 month and ${fmtNum(avg(f3), 1)}% over 3 months, against ${fmtNum(avg(all1), 1)}% and ${fmtNum(avg(all3), 1)}% for all periods. Small sample: a tendency, not a rule.`);
  setSource(c, srcOf(['VIX', 'VIX3M', 'SPX']) + '; ratio and statistics calculated');
}
function renderIvRv(c) {
  if (!has('VIX', 'SPX')) return setEmpty(c, 'Waiting for data.');
  rvCache = rvCache || realizedVol('SPX');
  drawLines(c, [{ name: 'VIX (implied, next 30 days)', data: pts(S.VIX, state.from, state.to) }, { name: 'S&P 500 realised vol (last 21 days)', data: pts(rvCache, state.from, state.to) }],
    { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0) });
  setNote(c, 'The gap is the price of insurance. VIX usually sits a few points above realised volatility; when realised vol overtakes VIX, markets are moving more than options were pricing.');
  setSource(c, srcOf(['VIX', 'SPX']) + '; realised volatility calculated');
}
function renderVolX(c) {
  const ids = ['VIX', 'VXN', 'VVIX', 'SKEW', 'MOVE', 'OVX', 'GVZ'].filter(id => has(id));
  const rows = ids.map(id => { const p = pctRank(S[id], state.to, 5); return p && { name: S[id].label, v: p.p, lvl: p.v }; }).filter(Boolean).sort((a, b) => b.v - a.v);
  if (!rows.length) return setEmpty(c, 'Waiting for volatility data (next daily run).');
  const o = baseOpt(); o.legend.show = false;
  o.grid = { left: 8, right: 70, top: 8, bottom: 8, containLabel: true };
  o.tooltip = { ...o.tooltip, trigger: 'item', formatter: p => { const r = rows[p.dataIndex]; return `<b>${ordinal(r.v)} percentile</b> (5 years)<br><span style="color:${tok('--ink-2')}">${esc(r.name)}: ${fmtNum(r.lvl, 1)}</span>`; } };
  o.xAxis = { type: 'value', min: 0, max: 100, axisLabel: { color: tok('--muted'), fontSize: 11 }, splitLine: { lineStyle: { color: tok('--grid') } } };
  o.yAxis = { type: 'category', inverse: true, data: rows.map(r => r.name), axisLabel: { color: tok('--ink-2'), fontSize: 11 }, axisLine: { show: false }, axisTick: { show: false } };
  o.series = [{ type: 'bar', barWidth: '60%', data: rows.map(r => ({ value: +r.v.toFixed(1), itemStyle: { color: tok('--' + stressBand(r.v)[0]), borderRadius: [0, 4, 4, 0] } })),
    label: { show: true, position: 'right', color: tok('--ink-2'), fontSize: 11, formatter: p => `${Math.round(p.value)} (${fmtNum(rows[p.dataIndex].lvl, 1)})` } }];
  c.chartEl.style.height = Math.max(240, rows.length * 30 + 30) + 'px';
  const ch = inst(c); ch.resize(); ch.setOption(o, true);
  c.csv = [['Index', 'Percentile (5y)', 'Level'], ...rows.map(r => [r.name, r.v.toFixed(0), r.lvl])];
  setNote(c, 'Each implied-volatility index against its own last 5 years (100 = highest). Labels show the percentile and, in brackets, the level. SKEW measures the price of crash protection; VVIX the volatility of the VIX itself.');
  setSource(c, srcOf(ids) + '; percentiles calculated');
}
function renderPosTable(c) {
  const b = htmlBody(c);
  if (!POS) { b.append(el('div', { class: 'empty', text: 'Positioning data arrives with the next daily run.' })); return; }
  const rows = Object.entries(POS.markets).map(([id, m]) => ({ id, m, s: posStats(m), a: posStats(m, 'alt') })).filter(r => r.s);
  const tbl = el('table', { class: 'perf' });
  tbl.append(el('thead', {}, el('tr', {}, ...['Market', 'Speculators', 'Net % of OI', '3-year percentile', 'z (3y)', '1w / 4w change', 'Read', 'Other side'].map(h => el('th', { text: h })))));
  const tb = el('tbody'); let g = null;
  for (const r of rows) {
    if (r.m.group !== g) { g = r.m.group; tb.append(el('tr', { class: 'grp' }, el('td', { colspan: 8, text: g }))); }
    const [lab, tk] = crowd(r.s.pct, r.s.v);
    const tr = el('tr', { class: 'row' + (state.posSel === r.id ? ' sel' : ''), title: 'Click to chart the history. ' + (r.m.inverse ? 'Note: long these futures = long the bond / currency (yield or USD/JPY falls).' : '') },
      el('td', { text: r.m.label }), el('td', { class: 'muted', text: r.m.spec_label }),
      el('td', { text: sign(r.s.v) + fmtNum(Math.abs(r.s.v), 1) + '%' }),
      el('td', {}, el('span', { class: 'pbar' }, el('span', { class: 'track' }, el('span', { class: 'fill', style: `width:${r.s.pct.toFixed(0)}%;background:${tok(tk)}` })), el('span', { class: 'pv', text: Math.round(r.s.pct) }))),
      el('td', { text: zf(r.s.z), style: Math.abs(r.s.z) >= 2 ? 'font-weight:650' : '' }),
      el('td', { text: `${r.s.chg == null ? '–' : sign(r.s.chg) + fmtNum(Math.abs(r.s.chg), 1)} / ${r.s.chg4 == null ? '–' : sign(r.s.chg4) + fmtNum(Math.abs(r.s.chg4), 1)}` }),
      el('td', {}, el('span', { class: 'chip', style: `--st:${tok(tk)}` }, lab)),
      el('td', { class: 'muted', text: r.a ? `${r.m.alt_label} ${sign(r.a.v)}${fmtNum(Math.abs(r.a.v), 1)}%` : '' }));
    tr.addEventListener('click', () => { state.posSel = r.id; renderPosTable(c); cards.pos_hist.render(); cards.pos_hist.root.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
    tb.append(tr);
  }
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl));
  const wk = Math.max(...rows.map(r => r.s.t));
  c.subEl.textContent = `Net position (longs − shorts) as % of open interest, report as of ${nice(wk)} (Tuesday; published the following Friday). Financial futures use leveraged funds (hedge funds, CTAs); commodities use managed money.`;
  c.csv = [['Market', 'Speculators', 'Net % OI', '3y percentile', 'z', '1w change', '4w change', 'Read', 'Other side'],
    ...rows.map(r => [r.m.label, r.m.spec_label, r.s.v, r.s.pct.toFixed(0), r.s.z.toFixed(2), r.s.chg ?? '', r.s.chg4 ?? '', crowd(r.s.pct, r.s.v)[0], r.a ? `${r.m.alt_label} ${r.a.v}` : ''])];
  setNote(c, 'Crowded = speculators in the top or bottom 10% of their 3-year range and on that side of zero (if they are still net short at a 3-year high, it reads “shorts covered”). Crowded positions are vulnerable to sharp reversals if the news turns, but can stay crowded while a trend runs. For Treasury, yen and other futures quoted against the USD, long futures means long the bond or long the currency.');
}
function renderPosHist(c) {
  if (!POS || !POS.markets[state.posSel]) return setEmpty(c, 'Positioning data arrives with the next daily run.');
  const m = POS.markets[state.posSel];
  c.titleEl.textContent = `Positioning history: ${m.label}`;
  const spec = pts(posSeries(m, 'spec'), state.from, state.to);
  const price = m.price && has(m.price) ? pts(S[m.price], state.from, state.to) : null;
  if (price) drawPair(c, { name: `${m.spec_label}, net % of OI`, data: spec }, { name: S[m.price].label, data: price },
    { fmtA: v => sign(v) + fmtNum(Math.abs(v), 1) + '%', fmtB: v => fmtNum(v, autoDec(v)), axisA: v => fmtNum(v, 0) + '%', axisB: v => fmtNum(v, autoDec(v)), zeroA: true });
  else drawLines(c, [{ name: `${m.spec_label}, net % of OI`, data: spec }, { name: `${m.alt_label}, net % of OI`, data: pts(posSeries(m, 'alt'), state.from, state.to) }],
    { fmt: v => sign(v) + fmtNum(Math.abs(v), 1) + '%', axisFmt: v => fmtNum(v, 0) + '%', zero: true });
  c.subEl.textContent = (price ? `Weekly speculative positioning against the price (${S[m.price].label}).` : 'Weekly positioning by trader type.') +
    (m.inverse ? ' Long futures = long the bond / currency, so positioning moves opposite to the yield or USD/JPY on the right axis.' : '') + ' Pick another market in the table above.';
  setSource(c, COT_SRC + (price ? '; ' + srcOf([m.price]) : ''));
}
function renderPosExt(c) {
  if (!POS) return setEmpty(c, 'Positioning data arrives with the next daily run.');
  const rows = Object.values(POS.markets).map(m => { const s = posStats(m); return s && { name: m.label, v: s.z, pct: s.pct }; }).filter(Boolean).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 12).sort((a, b) => b.v - a.v);
  const o = baseOpt(); o.legend.show = false;
  o.grid = { left: 8, right: 60, top: 8, bottom: 8, containLabel: true };
  o.tooltip = { ...o.tooltip, trigger: 'item', formatter: p => { const r = rows[p.dataIndex]; return `<b>${zf(r.v)}σ</b> · ${ordinal(r.pct)} percentile<br><span style="color:${tok('--ink-2')}">${esc(r.name)}, speculators vs 3 years</span>`; } };
  o.xAxis = { type: 'value', axisLabel: { color: tok('--muted'), fontSize: 11, formatter: v => v + 'σ' }, splitLine: { lineStyle: { color: tok('--grid') } } };
  o.yAxis = { type: 'category', inverse: true, data: rows.map(r => r.name), axisLabel: { color: tok('--ink-2'), fontSize: 11 }, axisLine: { show: false }, axisTick: { show: false } };
  o.series = [{ type: 'bar', barWidth: '60%', data: rows.map(r => ({ value: +r.v.toFixed(2), itemStyle: { color: r.v >= 0 ? tok('--pos') : tok('--neg'), borderRadius: r.v >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4] } })),
    label: { show: true, position: 'right', color: tok('--ink-2'), fontSize: 11, formatter: p => zf(p.value) + 'σ' } }];
  c.chartEl.style.height = Math.max(260, rows.length * 26 + 30) + 'px';
  const ch = inst(c); ch.resize(); ch.setOption(o, true);
  c.csv = [['Market', 'z (3y)', 'Percentile'], ...rows.map(r => [r.name, r.v.toFixed(2), r.pct.toFixed(0)])];
  setNote(c, 'The 12 markets where speculators are furthest from their 3-year average, in standard deviations. Blue = unusually long, red = unusually short.');
  setSource(c, COT_SRC + '; z-scores calculated');
}
// ------------------------------------------------------------------ SENTIMENT (Positioning & Vol → Sentiment)
// Scraped from public pages (CNN, AAII, NAAIM); each gauge shows when it was last read, since any source can break.
let SENT = null;
const FG_BANDS = [[25, 'Extreme fear'], [45, 'Fear'], [55, 'Neutral'], [75, 'Greed'], [101, 'Extreme greed']];
const fgBand = v => FG_BANDS.find(([x]) => v < x)[1];
const AAII_AVG = { bull: 37.5, neut: 31.5, bear: 31.0 };   // AAII's published long-term averages since 1987
function sentUpd(src) { const m = SENT && SENT.meta && SENT.meta[src]; if (!m) return 'Source not loaded';
  const d = m.fetched_utc ? nice(dayMs(m.fetched_utc.slice(0, 10))) : '–';
  return m.ok ? `Source last read ${d}` : `⚠ Source failed on the last try; last read ${d}`; }
function aaiiSpread() { if (!has('AAII_BULL', 'AAII_BEAR')) return null; return combine(S.AAII_BULL, S.AAII_BEAR, (a, b) => a - b, { label: 'AAII bulls − bears', unit: 'pts' }, 3 * DAY); }
function sentRows() {
  const rows = [], at = (id, t) => has(id) ? asOf(S[id], t) : null;
  const add = (name, id, s, fmt, read, src) => { const a = s && asOf(s, state.latest); if (!a) return;
    const w = asOf(s, a.t - 7 * DAY), m = asOf(s, addMonths(a.t, -1));
    rows.push({ name, id, a, w: w && w.t < a.t ? w.v : null, m: m && m.t < a.t ? m.v : null, fmt, read: read(a.v), src }); };
  add('CNN Fear & Greed', 'FG', has('FG') ? S.FG : null, v => fmtNum(v, 0), v => fgBand(v), 'CNN');
  add('Put/call ratio (5-day)', 'FG_PUTCALL', has('FG_PUTCALL') ? S.FG_PUTCALL : null, v => fmtNum(v, 2), v => v > 1 ? 'Heavy hedging' : v < 0.7 ? 'Complacent' : 'Normal', 'CNN');
  const sp = aaiiSpread();
  add('AAII bulls − bears', 'AAII', sp, v => sign(v) + fmtNum(Math.abs(v), 1), v => v <= -20 ? 'Very bearish' : v >= 30 ? 'Euphoric' : v < 0 ? 'Bears ahead' : 'Bulls ahead', 'AAII');
  add('NAAIM exposure', 'NAAIM', has('NAAIM') ? S.NAAIM : null, v => fmtNum(v, 0) + '%', v => v < 40 ? 'Defensive' : v > 90 ? 'Fully invested' : 'Mid-range', 'NAAIM');
  return rows;
}
function sentKpis(tile) {
  for (const r of sentRows()) tile(r.name, r.fmt(r.a.v), r.read + (r.w != null ? ` · a week earlier ${r.fmt(r.w)}` : ''), `Reading of ${nice(r.a.t)}. ${sentUpd(r.src)}`);
}
function renderSentFG(c) {
  if (!has('FG')) return setEmpty(c, 'CNN Fear & Greed not loaded (scraped source; it arrives with the next daily run).');
  const L = [{ name: 'CNN Fear & Greed (0–100)', data: pts(S.FG, state.from, state.to) }];
  drawLines(c, L, { fmt: v => fmtNum(v, 0) + ' · ' + fgBand(v), axisFmt: v => fmtNum(v, 0), yExtra: { min: 0, max: 100, scale: false },
    hlines: [{ y: 25, label: 'extreme fear' }, { y: 75, label: 'extreme greed' }], endLabels: false });
  const a = asOf(S.FG, state.to);
  setNote(c, `Now ${fmtNum(a.v, 0)} (${fgBand(a.v).toLowerCase()}), ${nice(a.t)}. A blend of seven market gauges (momentum, new highs, breadth, put/call, VIX, junk-bond demand, safe-haven demand). Used as a contrarian signal: extreme fear has tended to come near lows. ${sentUpd('CNN')}.`);
  setSource(c, 'CNN Business Fear & Greed (scraped; history about 5 years)');
}
function renderSentAAII(c) {
  if (!has('AAII_BULL', 'AAII_BEAR')) return setEmpty(c, 'AAII survey not loaded (scraped source; it arrives with the next daily run).');
  const sp = aaiiSpread();
  // neutral in charcoal (no side); its long-run average (31.5%) sits on top of the bears' (31.0%), so only two dashed lines are drawn
  drawLines(c, [{ name: 'Bulls %', data: pts(S.AAII_BULL, state.from, state.to), color: col(0) },
    ...(has('AAII_NEUT') ? [{ name: 'Neutral %', data: pts(S.AAII_NEUT, state.from, state.to), color: tok('--s10'), extra: { lineStyle: { width: 1.6 } } }] : []),
    { name: 'Bears %', data: pts(S.AAII_BEAR, state.from, state.to), color: col(1) }],
    { fmt: v => fmtNum(v, 1) + '%', axisFmt: v => fmtNum(v, 0) + '%', hlines: [{ y: AAII_AVG.bull, label: `bull avg ${AAII_AVG.bull}%`, color: col(0) }, { y: AAII_AVG.bear, label: `bear avg ${AAII_AVG.bear}%`, color: col(1) }], endLabels: false });
  const a = asOf(sp, state.to), lv = id => { const x = has(id) ? asOf(S[id], state.to) : null; return x ? fmtNum(x.v, 1) + '%' : '–'; };
  setNote(c, `Latest (${nice(a.t)}): bulls ${lv('AAII_BULL')}, neutral ${lv('AAII_NEUT')}, bears ${lv('AAII_BEAR')}; bulls − bears ${sign(a.v)}${fmtNum(Math.abs(a.v), 1)} pts. Weekly poll of individual investors on the next 6 months. Dashed lines = long-term averages (bulls ${AAII_AVG.bull}%, bears ${AAII_AVG.bear}%; neutral ${AAII_AVG.neut}%, not drawn as it sits on the bears' line). A high neutral share means investors are unsure rather than bearish. Bears far above average has tended to be a contrarian buy signal. AAII shows only about 6 months online; the dashboard archives each week, so history grows from Jun 2026. ${sentUpd('AAII')}.`);
  setSource(c, 'AAII Sentiment Survey (scraped; archived weekly by this dashboard)');
}
function renderSentNAAIM(c) {
  if (!has('NAAIM')) return setEmpty(c, 'NAAIM index not loaded (scraped source; it arrives with the next daily run).');
  const L = pts(S.NAAIM, state.from, state.to);
  if (has('SPX')) drawPair(c, { name: 'NAAIM exposure (%)', data: L }, { name: 'S&P 500', data: pts(S.SPX, Math.max(state.from, S.NAAIM.t[0]), state.to) },
    { fmtA: v => fmtNum(v, 0) + '%', fmtB: v => fmtNum(v, 0), axisA: v => fmtNum(v, 0) + '%', axisB: v => fmtNum(v, 0) });
  else drawLines(c, [{ name: 'NAAIM exposure (%)', data: L }], { fmt: v => fmtNum(v, 0) + '%' });
  const a = asOf(S.NAAIM, state.latest), old = state.latest - a.t > 21 * DAY;
  setNote(c, `Average equity exposure reported each Wednesday by active managers who are NAAIM members (0 = flat, 100 = fully invested, up to 200 with leverage). Latest ${fmtNum(a.v, 0)}% on ${nice(a.t)}.${old ? ` ⚠ NAAIM has not published a newer reading since ${nice(a.t)}.` : ''} ${sentUpd('NAAIM')}.`);
  setSource(c, 'NAAIM Exposure Index (scraped from naaim.org)');
}
function renderSentTable(c) {
  const b = htmlBody(c), rows = sentRows();
  if (!rows.length) { b.append(el('div', { class: 'empty', text: 'Sentiment gauges not loaded yet.' })); return; }
  const heads = ['Gauge', 'Latest', 'Date', '1W ago', '1M ago', 'Read'];
  const tbl = el('table', { class: 'perf watch' });
  tbl.append(el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i === 0 || i >= 5 ? 'l' : '' })))));
  const tb = el('tbody');
  for (const r of rows) { const m = SENT && SENT.meta[r.src];
    tb.append(el('tr', { class: 'row', title: sentUpd(r.src) }, el('td', { class: 'l', text: (m && !m.ok ? '⚠ ' : '') + r.name }), el('td', { text: r.fmt(r.a.v) }), el('td', { class: 'muted', text: dShort(r.a.t) }),
      el('td', { text: r.w == null ? '–' : r.fmt(r.w) }), el('td', { text: r.m == null ? '–' : r.fmt(r.m) }), el('td', { class: 'l', text: r.read }))); }
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl));
  c.csv = [[...heads, 'Source last read'], ...rows.map(r => [r.name, r.a.v, new Date(r.a.t).toISOString().slice(0, 10), r.w ?? '', r.m ?? '', r.read, (SENT && SENT.meta[r.src] || {}).fetched_utc || ''])];
  setNote(c, 'These gauges are read as contrarian signals: crowd fear near lows, crowd greed near highs. They come from web pages with no official data feed, so a source can stop or change. ' + ['CNN', 'AAII', 'NAAIM'].map(x => `${x}: ${sentUpd(x).replace('Source last read', 'last read').replace('⚠ Source failed', '⚠ failed')}`).join('; ') + '. ⚠ = the last attempt failed and the previous readings are kept.');
  setSource(c, 'CNN Business, AAII, NAAIM (scraped daily; archived in the repository)');
}
function buildSentiment() {
  const g = $('#pvGrid');
  makeCard(g, { key: 'sent_fg', title: 'CNN Fear & Greed', defaultRange: '3Y', render: renderSentFG });
  makeCard(g, { key: 'sent_aaii', title: 'AAII: bulls, neutral, bears', defaultRange: '1Y', render: renderSentAAII });
  makeCard(g, { key: 'sent_naaim', title: 'NAAIM: active managers’ equity exposure', defaultRange: '3Y', render: renderSentNAAIM });
  makeCard(g, { key: 'sent_table', title: 'Sentiment scorecard', range: false, render: renderSentTable });
  const r = cards.sent_table.root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true;
}

function buildPosVol() {
  const g = $('#pvGrid');
  g.append(el('h3', { class: 'section', text: 'Volatility' }));
  makeCard(g, { key: 'vol_ts', title: 'VIX term structure', range: false, sub: 'Implied S&P 500 volatility for 9 days, 30 days, 3 months and 6 months ahead.', source: 'Cboe via Yahoo Finance (^VIX9D, ^VIX, ^VIX3M, ^VIX6M)', render: renderVolTS });
  makeCard(g, { key: 'vol_x', title: 'Cross-asset implied volatility', range: false, render: renderVolX });
  makeCard(g, { key: 'vol_ratio', title: 'Stress gauge: VIX 3-month / VIX', wide: true, sub: 'Ratio of 3-month to 30-day implied volatility, against the S&P 500. Falls when near-term fear jumps.', render: renderVolRatio });
  makeCard(g, { key: 'vol_ivrv', title: 'Implied vs realised volatility', wide: true, sub: 'VIX against the S&P 500’s actual volatility over the last month, annualised %.', render: renderIvRv });
  g.append(el('h3', { class: 'section', text: 'Positioning (CFTC Commitments of Traders)' }));
  makeCard(g, { key: 'pos_table', title: 'Speculative positioning', wide: true, range: false, source: COT_SRC, render: renderPosTable });
  makeCard(g, { key: 'pos_ext', title: 'Most extreme positioning', range: false, render: renderPosExt });
  makeCard(g, { key: 'pos_hist', title: 'Positioning history', render: renderPosHist });
  for (const k of ['pos_table']) { const r = cards[k].root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
}
function renderPosVol() { posvolKpis(); ['vol_ts', 'vol_x', 'vol_ratio', 'vol_ivrv', 'pos_table', 'pos_ext', 'pos_hist', 'sent_fg', 'sent_aaii', 'sent_naaim', 'sent_table'].forEach(k => cards[k].render());
  filterKpis('#pvKpis', l => /Fear & Greed|Put\/call|AAII|NAAIM/i.test(l) ? 'Sentiment' : /Crowded/.test(l) ? 'Positioning (CFTC)' : /^VIX/.test(l) ? ['Volatility', 'After VIX spikes'] : 'Volatility'); }

// ------------------------------------------------------------------ STRESS PANEL & PEAK SIGNPOSTS (ported from the Streamlit version)
let SIGN = null, STR = null;
state.stMode = 'composite';
const STRESS_IDS = { Composite: 'STRESS_COMPOSITE', Funding: 'STRESS_FUNDING', Credit: 'STRESS_CREDIT', Growth: 'STRESS_GROWTH' };
const legacyBand = p => p >= 90 ? ['Acute', '--critical'] : p >= 75 ? ['Elevated', '--serious'] : p >= 50 ? ['Above normal', '--warning'] : p >= 25 ? ['Normal', '--muted'] : ['Calm', '--good'];
const STR_SRC = 'Dashboard composite (method of the earlier Streamlit version): 23 FRED series in Funding, Credit and Growth blocks, each percentile-ranked weekly against its trailing 10 years';
function stressKpis() {
  const box = $('#stKpis'); box.replaceChildren();
  const tile = (label, valueNode, delta, foot, tk) => box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: label }),
    el('div', { class: 'k-value' }, tk ? el('span', { class: 'qdot', style: `background:${tok(tk)}` }) : '', valueNode), el('div', { class: 'k-delta', text: delta }), el('div', { class: 'k-asof', text: foot })));
  for (const [lab, id] of Object.entries(STRESS_IDS)) if (has(id)) {
    const a = asOf(S[id], state.to), b = asOf(S[id], a.t - 28 * DAY), [bl, tk] = legacyBand(a.v);
    tile(lab === 'Composite' ? 'Stress composite' : `${lab} block`, `${Math.round(a.v)}`, `${bl} · 4w ${sign(a.v - b.v)}${fmtNum(Math.abs(a.v - b.v), 0)}`, 'percentile · week of ' + nice(a.t), tk);
  }
  if (has('OFR_FSI_PCT')) { const a = asOf(S.OFR_FSI_PCT, state.to); tile('OFR FSI cross-check', `${Math.round(a.v)}`, legacyBand(a.v)[0] + ', same basis', 'not a member of the composite', legacyBand(a.v)[1]); }
  if (SIGN) { const n = SIGN.n_peaks, cols = SIGN.columns; let j = cols.length - 1; while (j > n && SIGN.share[j] == null) j--; if (SIGN.share[j] == null) j = n - 1;
    const avg = SIGN.share.slice(0, n).filter(x => x != null).reduce((a, b) => a + b, 0) / SIGN.share.slice(0, n).filter(x => x != null).length;
    tile(`Signposts triggered (${cols[j]})`, `${SIGN.triggered[j]} of ${SIGN.evaluated[j]}`, `${fmtNum(SIGN.share[j], 0)}% of rules that can be judged`, 'late-cycle checklist');
    tile('Average at prior peaks', fmtNum(avg, 0) + '%', `now ${sign(SIGN.share[j] - avg)}${fmtNum(Math.abs(SIGN.share[j] - avg), 0)} pts vs that average`, 'five S&P 500 peaks'); }
}
function renderStressHist(c) {
  if (!has('STRESS_COMPOSITE')) return setEmpty(c, 'Waiting for data (next daily run).');
  const list = state.stMode === 'composite' ? [{ name: 'Stress composite', data: pts(S.STRESS_COMPOSITE, state.from, state.to) }]
    : ['Funding', 'Credit', 'Growth'].filter(k => has(STRESS_IDS[k])).map((k, i) => ({ name: k, data: pts(S[STRESS_IDS[k]], state.from, state.to), color: col(i) }));
  drawLines(c, list, { fmt: v => fmtNum(v, 0), axisFmt: v => fmtNum(v, 0), endLabels: list.length > 1, yExtra: { min: 0, max: 100, scale: false },
    hlines: [{ y: 50, label: 'above normal' }, { y: 75, label: 'elevated' }, { y: 90, label: 'acute' }], areas: recessionAreas(state.from, state.to) });
  setNote(c, 'Weekly, 0–100. Each member is ranked against its own trailing 10 years, so a decade of calm can make modest stress look high (and vice versa). Grey = US recessions.');
}
function renderStressOfr(c) {
  if (!has('STRESS_COMPOSITE', 'OFR_FSI_PCT')) return setEmpty(c, 'Waiting for data (next daily run).');
  const a = pts(S.STRESS_COMPOSITE, state.from, state.to), b = pts(S.OFR_FSI_PCT, state.from, state.to);
  drawLines(c, [{ name: 'Dashboard composite', data: a }, { name: 'OFR FSI, same basis', data: b }], { fmt: v => fmtNum(v, 0), axisFmt: v => fmtNum(v, 0), yExtra: { min: 0, max: 100, scale: false } });
  const m = new Map(b.map(p => [p[0], p[1]])), pr = a.filter(p => m.has(p[0])), r = pearson(pr.map(p => p[1]), pr.map(p => m.get(p[0])));
  setNote(c, `The Office of Financial Research's Financial Stress Index (33 market variables), percentile-ranked exactly like the composite. It is a check, not a member. Correlation over the selected range: ${r == null ? 'n/a' : fmtNum(r, 2)}. Large gaps usually mean the macro and funding blocks see something markets do not (or the reverse).`);
}
function renderStressHeat(c) {
  if (!STR || !STR.heatmap || !STR.heatmap.rows.length) return setEmpty(c, 'Waiting for data (next daily run).');
  const H = STR.heatmap, ys = H.rows.map(r => `${r.label}`), data = [];
  H.rows.forEach((r, y) => r.v.forEach((v, x) => { if (v != null) data.push([x, y, v]); }));
  const o = baseOpt(); o.legend.show = false;
  o.grid = { left: 8, right: 8, top: 8, bottom: 52, containLabel: true };
  o.tooltip = { ...o.tooltip, trigger: 'item', formatter: p => `<b>${ordinal(p.value[2])} percentile</b><br><span style="color:${tok('--ink-2')}">${esc(ys[p.value[1]])}, ${esc(nice(Date.parse(H.dates[p.value[0]])))}</span>` };
  o.xAxis = { type: 'category', data: H.dates.map(d => d.slice(0, 7)), axisLabel: { color: tok('--muted'), fontSize: 10, interval: Math.ceil(H.dates.length / 8) }, axisTick: { show: false }, axisLine: { show: false } };
  o.yAxis = { type: 'category', inverse: true, data: ys, axisLabel: { color: tok('--ink-2'), fontSize: 11 }, axisTick: { show: false }, axisLine: { show: false } };
  o.visualMap = { min: 0, max: 100, orient: 'horizontal', left: 'center', bottom: 0, itemHeight: 160, itemWidth: 10, text: ['100 stressed', '0 calm'], textStyle: { color: tok('--muted'), fontSize: 11 },
    inRange: { color: [tok('--s1'), tok('--mid'), tok('--serious'), tok('--critical')] } };
  o.series = [{ type: 'heatmap', data, itemStyle: { borderColor: tok('--surface'), borderWidth: 1 } }];
  c.chartEl.style.height = Math.max(360, ys.length * 20 + 90) + 'px';
  const ch = inst(c); ch.resize(); ch.setOption(o, true);
  c.csv = [['Indicator', ...H.dates], ...H.rows.map(r => [r.label, ...r.v])];
  setNote(c, 'Every member over the last three years (fortnightly), sign-aligned so warmer always means more stress. Rows run Funding, Credit, Growth.');
}
function renderStressTable(c) {
  const b = htmlBody(c);
  if (!STR) { b.append(el('div', { class: 'empty', text: 'Waiting for data (next daily run).' })); return; }
  const tbl = el('table', { class: 'perf' });
  tbl.append(el('thead', {}, el('tr', {}, ...['Indicator', 'Percentile', 'Band', 'Latest', 'Last changed', 'Direction', 'Source'].map(h => el('th', { text: h })))));
  const tb = el('tbody'); let g = null;
  for (const r of STR.snapshot) {
    if (r.block !== g) { g = r.block; tb.append(el('tr', { class: 'grp' }, el('td', { colspan: 7, text: `${g} block · ${Math.round(STR.blocks[g] ?? 0)}` }))); }
    const [lab, tk] = legacyBand(r.pct);
    const val = r.unit === '$tn' ? '$' + fmtNum(r.latest, 2) + 'tn' : r.unit === 'k' ? fmtNum(r.latest / 1000, 0) + 'k' : r.unit === '%' ? fmtNum(r.latest, 2) + '%' : r.unit === 'bp' ? fmtNum(r.latest, 1) + 'bp' : fmtNum(r.latest, Math.abs(r.latest) < 10 ? 2 : 0) + (r.unit && r.unit !== 'idx' ? ' ' + r.unit : '');
    tb.append(el('tr', { class: 'row' }, el('td', { text: r.label }),
      el('td', {}, el('span', { class: 'pbar' }, el('span', { class: 'track' }, el('span', { class: 'fill', style: `width:${r.pct}%;background:${tok(tk)}` })), el('span', { class: 'pv', text: Math.round(r.pct) }))),
      el('td', {}, el('span', { class: 'chip', style: `--st:${tok(tk)}` }, lab)), el('td', { text: val }), el('td', { class: 'muted', text: r.asof }),
      el('td', { class: 'muted', text: r.direction }), el('td', { class: 'muted', text: r.source })));
  }
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl));
  if (STR.tripwires && STR.tripwires.length) {
    b.append(el('h4', { text: 'Growth tripwires' }));
    const t2 = el('table', { class: 'perf' });
    t2.append(el('thead', {}, el('tr', {}, ...['Tripwire', 'Latest', 'Threshold', 'Status', 'Rule'].map(h => el('th', { text: h })))));
    const tb2 = el('tbody');
    for (const t of STR.tripwires) tb2.append(el('tr', { class: 'row' }, el('td', { text: t.label }), el('td', { text: `${fmtNum(t.value, 2)} (${t.asof})` }),
      el('td', { text: `${t.side} ${t.threshold}` }), el('td', {}, el('span', { class: 'chip', style: `--st:${tok(t.hit ? '--critical' : '--good')}` }, t.hit ? '⚠ triggered' : 'not triggered')), el('td', { class: 'muted', text: t.rule })));
    t2.append(tb2); b.append(el('div', { class: 'table-wrap' }, t2));
  }
  c.csv = [['Block', 'Indicator', 'Percentile', 'Band', 'Latest', 'Unit', 'Last changed', 'Direction', 'Source'], ...STR.snapshot.map(r => [r.block, r.label, r.pct, r.band, r.latest, r.unit, r.asof, r.direction, r.source])];
  setNote(c, `${STR.members} members, each percentile-ranked weekly against its own trailing ${STR.window_years} years and sign-aligned (low reserves, weak growth and low net liquidity count as stress). Blocks are simple averages; the composite weights the three blocks equally so a block with more members does not outvote one with fewer. "Last changed" is when the series last moved, which shows how stale a slow monthly series is.`);
}
function renderSignGrid(c) {
  const b = htmlBody(c);
  if (!SIGN) { b.append(el('div', { class: 'empty', text: 'Signposts arrive with the next daily run.' })); return; }
  const n = SIGN.n_peaks, tbl = el('table', { class: 'perf sign' });
  const hr = el('tr', {}, el('th', { text: 'Signpost' }));
  SIGN.columns.forEach((cname, j) => hr.append(el('th', { class: 'center' + (j === n ? ' sep' : ''), text: cname })));
  tbl.append(el('thead', {}, el('tr', {}, el('th', {}), el('th', { colspan: n, class: 'center', text: 'Prior S&P 500 peaks' }), el('th', { colspan: SIGN.columns.length - n, class: 'center sep', text: 'Last three months' })), hr));
  const tb = el('tbody'); let g = null;
  for (const r of SIGN.rows) {
    if (r.group !== g) { g = r.group; tb.append(el('tr', { class: 'grp' }, el('td', { colspan: SIGN.columns.length + 1, text: g }))); }
    const tr = el('tr', { class: 'row', title: r.rule }, el('td', { text: r.label }));
    r.cells.forEach((v, j) => tr.append(el('td', { class: 'cell ' + (v === 1 ? 'on' : v === 0 ? 'off' : 'na') + (j === n ? ' sep' : ''), text: v === 1 ? '✓' : v === 0 ? '·' : '–' })));
    tb.append(tr);
  }
  const sr = el('tr', { class: 'grp' }, el('td', { text: '% triggered (triggered / evaluated)' }));
  SIGN.share.forEach((v, j) => sr.append(el('td', { class: 'center' + (j === n ? ' sep' : ''), text: v == null ? '–' : `${fmtNum(v, 0)}% (${SIGN.triggered[j]}/${SIGN.evaluated[j]})` })));
  tb.append(sr); tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl));
  c.csv = [['Signpost', ...SIGN.columns], ...SIGN.rows.map(r => [r.label, ...r.cells.map(v => v == null ? '' : v)]), ['% triggered', ...SIGN.share]];
  setNote(c, '✓ triggered · “·” not triggered · “–” the rule’s inputs do not reach that month, so it is excluded from that column’s denominator (a share on fewer than four rules is not shown). Hover a row for its rule. Five peaks is a very small sample: this asks which conditions rhyme with prior late cycles, not how likely a peak is.');
}
function renderSignShare(c) {
  if (!has('SIGN_SHARE')) return setEmpty(c, 'Signposts arrive with the next daily run.');
  const peaks = (SIGN ? SIGN.peak_dates : ['1990-07-16', '2000-03-24', '2007-10-09', '2020-02-19', '2022-01-03']).map(d => Date.parse(d));
  const n = SIGN ? SIGN.n_peaks : 5, ps = SIGN ? SIGN.share.slice(0, n).filter(x => x != null) : [], avg = ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : null;
  drawLines(c, [{ name: '% of evaluable signposts triggered', data: pts(S.SIGN_SHARE, state.from, state.to), extra: { areaStyle: { color: hexA(col(1), 0.14) }, lineStyle: { width: 2, color: col(1) } }, color: col(1) }],
    { fmt: v => fmtNum(v, 0) + '%', axisFmt: v => v + '%', yExtra: { min: 0, max: 100, scale: false }, endLabels: false, hlines: avg ? [{ y: +avg.toFixed(1), label: `average at prior peaks · ${fmtNum(avg, 0)}%` }] : [], areas: recessionAreas(state.from, state.to) });
  inst(c).setOption({ series: [{}, { type: 'line', data: [], markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: tok('--critical'), type: 'dotted', width: 1.2 },
    data: peaks.filter(t => t >= state.from && t <= state.to).map(t => ({ xAxis: t })) } }] });
  setNote(c, `Dotted red lines mark the five peaks; grey = US recessions. The line starts in ${new Date(S.SIGN_SHARE.t[0]).getUTCFullYear()}: before that fewer than four rules can be judged, and a share on a denominator of two says more about which series existed than about the cycle.`);
}
function renderSignRules(c) {
  const b = htmlBody(c);
  if (!SIGN) { b.append(el('div', { class: 'empty', text: 'Signposts arrive with the next daily run.' })); return; }
  let j = SIGN.columns.length - 1;
  const tbl = el('table', { class: 'perf rules' });
  tbl.append(el('thead', {}, el('tr', {}, ...['Group', 'Signpost', 'Now', 'Latest reading', 'Trigger rule', 'Source'].map(h => el('th', { text: h })))));
  const tb = el('tbody');
  for (const r of SIGN.rows) { let k = j; while (k > SIGN.n_peaks && r.cells[k] == null) k--; const v = r.cells[k];
    tb.append(el('tr', { class: 'row' }, el('td', { class: 'muted', text: r.group }), el('td', { text: r.label }),
      el('td', { text: (v === 1 ? '✓ triggered' : v === 0 ? '·  no' : '—  no data') + (v != null && k !== j ? ` (${SIGN.columns[k]})` : '') }),
      el('td', { text: r.level || '—' }), el('td', { class: 'rule', text: r.rule }), el('td', { class: 'muted', text: r.source }))); }
  tbl.append(tb);
  const det = el('details', { class: 'fold-box' }, el('summary', { text: `Show the ${SIGN.rows.length} rules, their latest readings and sources` }), el('div', { class: 'table-wrap' }, tbl));
  b.append(det);
  const notes = SIGN.rows.filter(r => r.note);
  if (notes.length) { const d = el('details', { class: 'method' }, el('summary', { text: 'Notes on individual rows' }));
    const bd = el('div', { class: 'body' }); notes.forEach(r => bd.append(el('p', {}, el('b', { text: r.label + ' — ' }), r.note))); d.append(bd); b.append(d); }
  const short = SIGN.rows.filter(r => !r.reaches_first_peak);
  const cov = el('details', { class: 'method' }, el('summary', { text: `Data coverage — ${short.length} row(s) cannot reach every peak` }));
  const cb = el('div', { class: 'body' }); SIGN.rows.forEach(r => cb.append(el('p', { text: `${r.label}: first evaluable ${r.first || 'never'}${r.reaches_first_peak ? '' : ' (does not reach Jul 1990)'}` })));
  cb.append(el('p', { class: 'muted', text: 'A short history here is a property of the source, not a failed refresh. The ICE BofA spread series are served by FRED as a rolling three-year window, which is why the decompression row reaches none of the peak columns. VIX starts in 1990 and needs five years before its 10-year rank is emitted.' }));
  cov.append(cb); b.append(cov);
  const nd = el('details', { class: 'method' }, el('summary', { text: 'What this deliberately does not attempt' }));
  const nb = el('div', { class: 'body' });
  nb.append(el('p', { text: 'Published sell-side peak checklists lean on inputs that are licensed or proprietary. Rather than substitute lookalikes and report a “% triggered” number that would silently mean something different, those rows are simply absent: sell-side strategist equity allocation (a bank’s own survey, not published free); fund manager survey cash levels (subscription only); Conference Board expectations for stock prices (licensed; UMich sentiment asks a different question, so it is not a substitute); IBES long-term growth expectations (LSEG/Refinitiv); M&A deal counts (Dealogic/Refinitiv/Bloomberg); and a bank’s own credit stress composite (undisclosed weights).' }),
    el('p', { text: 'Two rows are related to that last one without replicating it: the Baa−10y complacency row and the CCC−BB decompression row measure credit conditions from public data, on rules stated above.' }),
    el('p', { text: 'Five peaks is not a sample you can do statistics on. A row that ticked at four of five is a pattern worth a second look, not evidence. And every threshold here (1σ, the bottom quartile, 100bp, 0.3pp) is a choice. Move them and the picture moves.' }));
  nd.append(nb); b.append(nd);
  c.csv = [['Group', 'Signpost', 'Rule', 'Source', 'Latest reading', 'First evaluable'], ...SIGN.rows.map(r => [r.group, r.label, r.rule, r.source, r.level || '', r.first || ''])];
}
// ------------------------------------------------------------------ UNCERTAINTY and OIL CURVE (WP29)
let OILC_META = null;
// Design plan 15, Part B: from `record_from` each day is the front contract of that day against the one twelve months later, written
// once; before it the line is the price history of the two contracts that were front on that date (the earlier fronts have expired)
function oilRecordNote(m) {
  const d = k => m[k] && m[k].record_from ? nice(Date.parse(m[k].record_from)) : null, b = d('BRENT'), w = d('WTI');
  if (!b && !w) return `History is the current contract pair (${m.BRENT ? m.BRENT.front + ' vs ' + m.BRENT.far : '–'}).`;
  const since = b && w ? (b === w ? b : `${b} (Brent) and ${w} (WTI)`) : b || w;
  return `From ${since} each day is the front contract of that day against the one 12 months later, kept as first recorded. Before that the line is the price history of the two contracts that were front on that date, not the front month of each earlier day.`;
}
function renderOilCurve(c) {
  const ids = [['OIL_BRENT_SPREAD', 'Brent: front month − 12 months later'], ['OIL_WTI_SPREAD', 'WTI: front month − 12 months later']].filter(([id]) => has(id));
  if (!ids.length) return setEmpty(c, 'The oil curve arrives with the next data refresh.');
  drawLines(c, ids.map(([id, n]) => ({ name: n, data: pts(S[id], state.from, state.to) })), { fmt: v => '$' + fmtNum(v, 2), axisFmt: v => '$' + fmtNum(v, 0), zero: true, endLabels: false });
  const m = OILC_META && OILC_META.contracts || {}, b = has('OIL_BRENT_SPREAD') ? asOf(S.OIL_BRENT_SPREAD, state.latest) : null, bp = has('OIL_BRENT_SPREAD_PCT') ? asOf(S.OIL_BRENT_SPREAD_PCT, state.latest) : null;
  setNote(c, `${b ? `Brent’s front contract is $${fmtNum(Math.abs(b.v), 2)} a barrel ${b.v >= 0 ? 'above' : 'below'} the contract 12 months later${bp ? ` (${pctF1(bp.v)})` : ''}: ${b.v > 0 ? 'backwardation, a tight market where barrels are wanted now' : 'contango, ample supply'}. ` : ''}Above zero = backwardation (tight), below = contango (oversupplied). ${oilRecordNote(m)}`);
  setSource(c, 'Yahoo Finance (NYMEX contracts); calculated');
}
function renderUncUs(c) {
  if (!has('EPU_US')) return setEmpty(c, 'The uncertainty index arrives with the next data refresh.');
  const s = S.EPU_US, t = [], v = []; let sum = 0; const q = [];
  for (let i = 0; i < s.t.length; i++) { q.push(s.v[i]); sum += s.v[i]; if (q.length > 30) sum -= q.shift(); if (q.length === 30) { t.push(s.t[i]); v.push(sum / 30); } }
  const ma = { t, v };
  drawPair(c, { name: 'US policy uncertainty, 30-day average', data: pts(ma, state.from, state.to) }, { name: 'VIX', data: has('VIX') ? pts(S.VIX, state.from, state.to) : [] },
    { fmtA: v => fmtNum(v, 0), fmtB: v => fmtNum(v, 1), axisA: v => fmtNum(v, 0), axisB: v => fmtNum(v, 0) });
  const a = asOf(ma, state.latest), p = pctRank(ma, state.latest, 10);
  setNote(c, `${a ? `The 30-day average is ${fmtNum(a.v, 0)}${p ? `, the ${ordinal(Math.max(1, p.p))} percentile of the last 10 years` : ''}. ` : ''}A count of newspaper articles about economic policy uncertainty (100 = the 1985–2009 average). Spikes in policy uncertainty that the VIX does not share have tended to fade; when both rise together, markets are pricing it.`);
  setSource(c, 'Baker, Bloom & Davis via FRED (USEPUINDXD); Yahoo Finance (^VIX)');
}
function renderUncGlobal(c) {
  if (!has('EPU_GLOBAL') && !has('EPU_TRADE')) return setEmpty(c, 'Waiting for data.');
  drawPair(c, { name: 'Global economic policy uncertainty', data: has('EPU_GLOBAL') ? pts(S.EPU_GLOBAL, state.from, state.to) : [] }, { name: 'US trade policy uncertainty', data: has('EPU_TRADE') ? pts(S.EPU_TRADE, state.from, state.to) : [] },
    { fmtA: v => fmtNum(v, 0), fmtB: v => fmtNum(v, 0), axisA: v => fmtNum(v, 0), axisB: v => fmtNum(v, 0) });
  setNote(c, 'Monthly. Global index = GDP-weighted average of 21 countries’ newspaper-based indices; trade policy = the US trade-policy category, the one that matters most for Asian exporters. Both are published with a lag of one to four months.');
  setSource(c, 'Baker, Bloom & Davis via FRED (GEPUCURRENT, EPUTRADE)');
}
function renderGpr(c) {
  const id = has('GPR_MA30') ? 'GPR_MA30' : has('GPR_DAILY') ? 'GPR_DAILY' : null; if (!id) return setEmpty(c, 'The geopolitical risk index arrives with the next data refresh.');
  lines(c, [id, 'GPR_THREATS', 'GPR_ACTS'].filter(x => has(x)), v => fmtNum(v, 0), v => fmtNum(v, 0), { hlines: [{ y: 100, label: 'average' }] });
  const a = asOf(S[id], state.latest);
  setNote(c, `${a ? `Latest ${fmtNum(a.v, 0)} (${monthLab(a.t)}). ` : ''}Share of newspaper articles about geopolitical tensions (wars, terrorism, military build-ups); 100 = the 1985–2019 average. Threats tend to lead acts.`);
  setSource(c, 'Caldara & Iacoviello, Geopolitical Risk index');
}
function buildUncertainty() {
  const g = $('#stGrid');
  makeCard(g, { key: 'unc_us', title: 'US policy uncertainty vs the VIX', wide: true, defaultRange: '5Y', render: renderUncUs });
  makeCard(g, { key: 'unc_global', title: 'Global and trade policy uncertainty', defaultRange: '10Y', render: renderUncGlobal });
  makeCard(g, { key: 'unc_gpr', title: 'Geopolitical risk', defaultRange: '3Y', render: renderGpr });
}

function buildStress() {
  const g = $('#stGrid');
  g.append(el('h3', { class: 'section', text: 'Composite stress panel' }));
  makeCard(g, { key: 'st_hist', title: 'Stress composite', wide: true, defaultRange: '10Y', sub: 'Percentile of current stress against the trailing 10 years: Funding, Credit and Growth blocks, weighted equally.',
    seg: { key: 'stMode', options: [['composite', 'Composite'], ['blocks', 'Blocks']] }, source: STR_SRC, render: renderStressHist });
  makeCard(g, { key: 'st_heat', title: 'Where the stress is', range: false, source: STR_SRC, render: renderStressHeat });
  makeCard(g, { key: 'st_ofr', title: 'Cross-check: OFR Financial Stress Index', defaultRange: '10Y', source: 'Office of Financial Research (financialresearch.gov, OFR FSI); dashboard composite', render: renderStressOfr });
  makeCard(g, { key: 'st_table', title: 'Where everything stands', wide: true, range: false, source: STR_SRC, render: renderStressTable });
  g.append(el('h3', { class: 'section', text: 'Peak signposts: a late-cycle checklist' }));
  makeCard(g, { key: 'sg_grid', title: 'Peak signposts', wide: true, range: false,
    sub: 'A late-cycle checklist built only from data that can be verified for free. Not a replication of any published bank exhibit: the rows, thresholds and denominator are this dashboard’s own, and every rule is printed below.',
    source: 'FRED (VIXCLS, BAA10Y, T10Y3M, FEDFUNDS, DRTSCILM, UNRATE, BAMLH0A3HYC, BAMLH0A1HYBB); Shiller (ie_data.xls)', render: renderSignGrid });
  makeCard(g, { key: 'sg_share', title: 'Share of signposts triggered, month by month', wide: true, defaultRange: 'MAX', earliest: Date.UTC(1970, 0, 1), source: 'Peak signposts (rules below)', render: renderSignShare });
  makeCard(g, { key: 'sg_rules', title: 'What each row actually tests', wide: true, range: false, source: 'Rules from the earlier Streamlit version (legacy/data/signposts.py)', render: renderSignRules });
  for (const k of ['st_table', 'sg_grid', 'sg_rules']) { const r = cards[k].root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
}
function renderStress() { stressKpis(); ['st_hist', 'st_heat', 'st_ofr', 'st_table', 'sg_grid', 'sg_share', 'sg_rules', 'unc_us', 'unc_global', 'unc_gpr'].forEach(k => cards[k].render()); }

// ------------------------------------------------------------------ MARKETS
const GROUP_ORDER = ['Equities · US', 'Equities · Europe', 'Equities · Japan', 'Equities · China/HK', 'Equities · N. Asia',
  'Equities · ASEAN', 'Equities · India', 'Equities · Australia', 'Equities · LatAm', 'Equities · Global', 'Equities · AI', 'Equities · US sectors', 'Equities · US styles',
  'Rates · US', 'Rates · Japan', 'Rates · Euro area', 'Rates · Singapore', 'Rates · Malaysia', 'Rates · China', 'Credit', 'Bonds & credit', 'FX', 'Commodities', 'Crypto', 'Volatility'];
const PERF_FRED = ['UST2Y', 'UST10Y', 'UST30Y', 'REAL10Y', 'BE10Y', 'CURVE_2s10s', 'HY_OAS', 'IG_OAS', 'JGB2Y', 'JGB10Y', 'JGB30Y', 'EA2Y', 'EA10Y', 'EA30Y', 'SORA3M', 'SGS2Y', 'SGS10Y', 'MY_OPR', 'CN_10Y', 'JP_CALL'];
const PERIODS = [['1D', null], ['1W', t => t - 7 * DAY], ['1M', t => addMonths(t, -1)], ['3M', t => addMonths(t, -3)],
  ['YTD', t => Date.UTC(new Date(t).getUTCFullYear() - 1, 11, 31)], ['1Y', t => addMonths(t, -12)], ['Range', () => state.from]];
state.mktCcy = 'local';
const mktSeries = id => state.mktCcy !== 'local' && convertible(id) ? inCcy(id, state.mktCcy) : S[id];
function perfRows() {
  const ids = Object.keys(S).filter(mktListed).concat(PERF_FRED.filter(id => has(id)));
  return ids.filter(id => has(id)).map(id => {
    const s = mktSeries(id), a = asOf(s, state.to);
    if (!a) return null;
    const r = { id, s, last: a.v, t: a.t, fut: {} };
    const slow = slowSer(S[id]);
    for (const [k, fn] of PERIODS) {
      if (slow && (k === '1D' || k === '1W')) { r[k] = null; continue; }   // monthly series: no daily or weekly change
      const b = k === '1D' ? (a.i > 0 ? { v: s.v[a.i - 1], t: s.t[a.i - 1] } : null) : asOf(s, fn(a.t));
      if (b && FUT_ROWS.includes(id) && b.t < a.t) { const f = futWin(id, s, b, a, state.mktCcy); r[k] = f.v; r.fut[k] = f; }   // Design plan 13: 1D to 3M like for like
      else r[k] = b ? chg(s, b.v, a.v) : null;
    }
    return r;
  }).filter(Boolean);
}
function assignSlot(id) {
  if (state.selSlot[id] != null) return;
  const used = new Set(Object.values(state.selSlot));
  for (let i = 0; i < 8; i++) if (!used.has(i)) { state.selSlot[id] = i; return; }
}
function toggleSel(id, on) {
  if (on && !state.mktSel.includes(id)) {
    if (state.mktSel.length >= 8) { alert('Up to 8 series at once. Untick one first.'); return false; }
    state.mktSel.push(id); assignSlot(id);
  } else if (!on) {
    state.mktSel = state.mktSel.filter(x => x !== id); delete state.selSlot[id];
  }
  renderMktCharts(); return true;
}
const PERF_CLASSES = ['Equities', 'Rates & credit', 'FX', 'Commodities & crypto', 'Volatility', 'All'];
const perfClass = g => /^Equities/.test(g) ? 'Equities' : /^(Rates|Credit|Bonds)/.test(g) ? 'Rates & credit' : /^FX/.test(g) ? 'FX'
  : /^(Commodities|Crypto)/.test(g) ? 'Commodities & crypto' : /^Volatility/.test(g) ? 'Volatility' : 'All';
state.perfClass = 'Equities'; state.perfSub = 'Key';
// Markets → Performance: one flat list at a time. Asset-class chips, then a second row of region/sub-group chips
// that opens on a short "Key" list. At most PERF_CAP rows show until "Show all".
const PERF_CAP = 16;
const PERF_KEY = {
  'Equities': ['SPX', 'NDX', 'SX5E', 'UKX', 'NKY', 'CSI300', 'HSI', 'KOSPI', 'TWSE', 'STI', 'KLCI', 'JCI', 'NIFTY', 'AS51', 'IBOV', 'EEM'],
  'Rates & credit': ['UST2Y', 'UST10Y', 'REAL10Y', 'CURVE_2s10s', 'JGB10Y', 'EA10Y', 'CN_10Y', 'SGS10Y', 'SORA3M', 'MY_OPR', 'HY_OAS', 'IG_OAS'],
  'FX': ['DXY', 'EURUSD', 'USDJPY', 'GBPUSD', 'USDCNY', 'USDSGD', 'USDMYR', 'AUDUSD', 'USDKRW', 'USDINR', 'USDIDR', 'USDTHB'],
  'Commodities & crypto': ['GOLD', 'SILVER', 'BRENT', 'WTI', 'NATGAS', 'COPPER', 'IRONORE', 'BDRY', 'BTC', 'ETH'],
};
const EQ_SUB = { 'US': 'US', 'Europe': 'Europe', 'Japan': 'Japan', 'China/HK': 'China/HK', 'N. Asia': 'Asia', 'ASEAN': 'Asia', 'India': 'Asia', 'Australia': 'Asia',
  'LatAm': 'Global & EM', 'Global': 'Global & EM', 'AI': 'AI', 'US sectors': 'Sectors & styles', 'US styles': 'Sectors & styles' };
const perfSub = (g, cls) => cls === 'Equities' ? (EQ_SUB[(g.split(' · ')[1] || '')] || 'Other') : cls === 'Rates & credit' ? (/^Rates · /.test(g) ? g.split(' · ')[1] : 'Credit') : g;
const PERF_OPT_KEY = 'sd-perf-cols-v1';
state.perfExtra = (() => { try { return new Set(JSON.parse(localStorage.getItem(PERF_OPT_KEY) || '[]')); } catch (e) { return new Set(); } })();
function perfCols() { return ['1D', '1W', '1M', '3M', 'YTD', '1Y', 'Range'].filter(k => !['3M', 'Range'].includes(k) || state.perfExtra.has(k)); }
// a cell that colours the number and fills the background only for a big move (beyond `big`)
function perfRollTag(r, cols) {   // Design plan 13: one "roll" tag beside the name when any column shown differs from the quoted figure
  const ks = cols.filter(k => futTag(r.id, r.fut[k])); if (!ks.length) return [];
  const tg = futTag(r.id, r.fut[ks[0]]); tg.title = ks.map(k => `${k}: ${futNote(r.id, r.fut[k])}`).join('\n'); return [' ', tg];
}
function moveCell(s, v, big, last) {
  if (v == null) return el('td', { class: 'num', text: '–' });
  const mag = Math.abs(s.kind === 'level' ? v / Math.max(1e-9, Math.abs(last)) * 100 : v);
  const pos = tok('--pos'), neg = tok('--neg'), up = v > 0;
  return el('td', { class: 'num ' + (v === 0 ? '' : up ? 'up' : 'dn'), text: fmtChg(s, v), style: big != null && mag >= big && v !== 0 ? `background:${hexA(up ? pos : neg, 0.14)}` : '' });
}
function bigThresholds(rows, cols) {   // per column and kind: the 80th percentile of the size of moves
  const out = {};
  for (const k of cols) for (const kind of ['price', 'yield', 'level']) {
    const xs = rows.filter(r => r.s.kind === kind && r[k] != null).map(r => Math.abs(kind === 'level' ? r[k] / Math.max(1e-9, Math.abs(r.last)) * 100 : r[k])).sort((a, b) => a - b);
    out[k + kind] = xs.length >= 5 ? xs[Math.floor(xs.length * 0.8)] : Infinity;
  }
  return out;
}
function renderPerfTable() {
  const q = (state.perfQuery || '').trim().toLowerCase(), cls = state.perfClass, all = perfRows();
  const inCls = all.filter(r => cls === 'All' || perfClass(r.s.group) === cls);
  // second-row chips
  const subs = cls === 'All' || cls === 'Volatility' ? [] : [...new Set(inCls.map(r => r.s.group).sort((a, b) => (GROUP_ORDER.indexOf(a) + 1 || 99) - (GROUP_ORDER.indexOf(b) + 1 || 99)).map(g => perfSub(g, cls)))];
  const chips = PERF_KEY[cls] && subs.length ? ['Key', ...(subs.length > 1 ? subs : []), 'All'] : [];
  if (!chips.includes(state.perfSub)) state.perfSub = chips.length ? 'Key' : 'All';
  const sub = state.perfSub;
  let rows;
  if (q) rows = all.filter(r => (r.s.label + ' ' + r.id + ' ' + r.s.group).toLowerCase().includes(q));
  else if (sub === 'Key') rows = PERF_KEY[cls].map(id => inCls.find(r => r.id === id)).filter(Boolean);
  else if (sub === 'All') rows = inCls.slice().sort((a, b) => (GROUP_ORDER.indexOf(a.s.group) + 1 || 99) - (GROUP_ORDER.indexOf(b.s.group) + 1 || 99));
  else rows = inCls.filter(r => perfSub(r.s.group, cls) === sub);
  if (state.perfSort) rows = rows.slice().sort((a, b) => ((a[state.perfSort.k] ?? -1e9) - (b[state.perfSort.k] ?? -1e9)) * -state.perfSort.dir);
  const nav = $('#perfNav'); if (nav) nav.querySelectorAll('button').forEach(b => b.setAttribute('aria-selected', b.textContent === cls));
  const subNav = $('#perfSubNav');
  subNav.replaceChildren(...chips.map(k => el('button', { type: 'button', text: k === 'Key' ? 'Key markets' : k, 'aria-selected': String(k === sub && !q),
    onclick: () => { state.perfSub = k; state.perfAll = false; renderPerfTable(); } })));
  subNav.hidden = !chips.length || !!q;
  const cols = perfCols(), big = bigThresholds(inCls, cols);
  const tbl = $('#perfTable'); tbl.replaceChildren();
  const hdr = el('tr', {}, el('th', { text: 'Asset' }), el('th', { text: 'Last' }));
  cols.forEach(k => hdr.append(el('th', { text: k + (state.perfSort && state.perfSort.k === k ? (state.perfSort.dir > 0 ? ' ▲' : ' ▼') : ''), title: 'Click to sort',
    onclick: () => { state.perfSort = state.perfSort && state.perfSort.k === k ? { k, dir: -state.perfSort.dir } : { k, dir: -1 }; renderPerfTable(); } })));
  hdr.append(el('th', { text: '3M trend', class: 'trend' }));
  tbl.append(el('thead', {}, hdr));
  const tb = el('tbody'), show = state.perfAll || rows.length <= PERF_CAP + 2 ? rows : rows.slice(0, PERF_CAP);
  for (const r of show) {
    const on = state.mktSel.includes(r.id);
    const pin = el('button', { type: 'button', class: 'pin' + (on ? ' on' : ''), title: on ? 'Remove from the chart' : 'Add to the chart above', 'aria-pressed': String(on),
      style: on ? `--pc:${col(state.selSlot[r.id])}` : '', onclick: () => { toggleSel(r.id, !on); renderPerfTable(); } }, on ? '●' : '+');
    const tr = el('tr', { class: 'row' + (on ? ' pinned' : ''), title: `${r.s.source} · last ${nice(r.t)}${r.id === 'IRONORE' ? ' · front month as quoted; changes of contract cannot be checked for this series' : ''}` },
      el('td', { class: 'name' }, el('span', { class: 'name-in' }, pin, el('span', { text: r.s.label }), ...perfRollTag(r, cols))),
      el('td', { class: 'num', text: r.s.kind === 'yield' ? fmtNum(r.last, 2) + '%' : fmtVal(r.s, r.last) }));
    for (const k of cols) { const td = moveCell(r.s, r[k], big[k + r.s.kind], r.last), n = futNote(r.id, r.fut[k]); if (n) td.title = `${k}: ${n}`; tr.append(td); }
    tr.append(el('td', { class: 'trend' }, sparkSVG(r.s, addMonths(r.t, -3), r.t) || ''));
    tb.append(tr);
  }
  if (show.length < rows.length) tb.append(el('tr', { class: 'grp' }, el('td', { colspan: cols.length + 3 },
    el('button', { type: 'button', class: 'ghost more-btn', text: `Show all ${rows.length}`, onclick: () => { state.perfAll = true; renderPerfTable(); } }))));
  if (!rows.length) tb.append(el('tr', {}, el('td', { colspan: cols.length + 3, class: 'muted', text: 'No assets match.' })));
  tbl.append(tb);
  $('#perfNote').textContent = `Changes to ${nice(state.to)}${state.perfExtra.has('Range') ? `; “Range” from ${nice(state.from)}` : ''}. ${state.mktCcy === 'local' ? 'Local currency' : `Equities, ETFs, commodities and crypto in ${state.mktCcy}`}; yields and spreads in bp. Shaded cells = the biggest fifth of moves in that column. Press + to chart a row.`;
  $('#perfCsv').onclick = () => downloadCSV([['Asset', 'Group', 'Last', ...cols], ...rows.map(r => [r.s.label, r.s.group, r.last, ...cols.map(k => r[k] == null ? '' : r[k].toFixed(2))])], 'cross-asset-performance');
}
const FOLD_KEY = 'sd-folded-groups';
const folded = (() => { try { return new Set(JSON.parse(localStorage.getItem(FOLD_KEY) || '[]')); } catch (e) { return new Set(); } })();
function saveFolded() { try { localStorage.setItem(FOLD_KEY, JSON.stringify([...folded])); } catch (e) { /* storage blocked: folding still works this session */ } }
const OPEN_KEY = 'sd-opened-groups';
const opened = (() => { try { return new Set(JSON.parse(localStorage.getItem(OPEN_KEY) || '[]')); } catch (e) { return new Set(); } })();
function saveOpened() { try { localStorage.setItem(OPEN_KEY, JSON.stringify([...opened])); } catch (e) { /* session only */ } }
// table = a name so the same group can be folded separately in two tables;
// foldDefault(name, index) = true folds a group until the viewer opens it
function foldableGroups(tbody, table, foldDefault = null) {
  let head = null, kids = [], gi = 0;
  const wire = (h, rows) => {
    if (!h) return;
    const td = h.firstElementChild, name = td.textContent, key = table + '|' + name.split(' · in ')[0];
    const set = open => { h.classList.toggle('folded', !open); rows.forEach(r => r.hidden = !open); h.setAttribute('aria-expanded', open); };
    td.replaceChildren(el('span', { class: 'chev', 'aria-hidden': 'true' }), el('span', { text: name }), el('span', { class: 'muted small cnt', text: ` ${rows.length}` }));
    h.classList.add('foldable'); h.tabIndex = 0; h.title = 'Click to fold or unfold this group';
    const dflt = foldDefault ? foldDefault(name, gi++) : false;
    const remember = open => { if (open) { folded.delete(key); opened.add(key); } else { folded.add(key); opened.delete(key); } saveFolded(); saveOpened(); };
    const toggle = () => { const open = h.classList.contains('folded'); remember(open); set(open); };
    h.addEventListener('click', toggle); h.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
    h.foldTo = open => { remember(open); set(open); };
    set(folded.has(key) ? false : opened.has(key) ? true : !dflt);
  };
  for (const tr of [...tbody.children]) {
    if (tr.classList.contains('grp')) { wire(head, kids); head = tr; kids = []; } else if (head) kids.push(tr);
  }
  wire(head, kids);
}
function hexA(hex, a) {
  const h = hex.replace('#', ''); const n = parseInt(h.length === 3 ? h.split('').map(x => x + x).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a.toFixed(3)})`;
}
function renderMktCharts() {
  const pr = state.mktSel.filter(id => has(id) && S[id].kind !== 'yield');
  const yl = state.mktSel.filter(id => has(id) && S[id].kind === 'yield');
  const c1 = cards.rebased, c2 = cards.yields;
  c1.pinEl.replaceChildren(...state.mktSel.filter(id => has(id)).map(id => el('span', { class: 'pin-chip', style: `--pc:${col(state.selSlot[id])}` }, el('i'), S[id].label,
    el('button', { type: 'button', title: 'Remove', 'aria-label': 'Remove ' + S[id].label, onclick: () => { toggleSel(id, false); if (subActive($('#perfCard'))) renderPerfTable(); } }, '×'))));
  if (!pr.length) setEmpty(c1, 'Press + next to any asset in the table below to chart it here.');
  else {
    const list = pr.map(id => {
      const s = mktSeries(id), p = pts(s, state.from, state.to), b = asOf(s, state.from) || (p[0] && { v: p[0][1] });
      return { name: s.label, data: b ? p.map(([t, v]) => [t, v / b.v * 100]) : [], color: col(state.selSlot[id]) };
    });
    drawLines(c1, list, { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0), noLegend: true });
    c1.subEl.textContent = `Each series = 100 on ${nice(state.from)}. ${state.mktCcy === 'local' ? 'Local currency; ETFs in USD with dividends.' : `Converted to ${state.mktCcy} at daily FX; FX pairs unchanged.`}`;
    setSource(c1, srcOf(pr));
  }
  c2.root.hidden = !yl.length;
  if (yl.length) {
    setSource(c2, srcOf(yl));
    drawLines(c2, yl.map(id => ({ name: S[id].label, data: pts(S[id], state.from, state.to), color: col(state.selSlot[id]) })),
      { fmt: v => fmtNum(v, 2) + '%', axisFmt: v => fmtNum(v, 1) + '%' });
  }
  // these two cards are drawn here rather than through c.render: give them their "Data to" dates directly
  for (const [c, ids] of [[c1, pr], [c2, yl]]) { c.read = new Set(ids.map(id => S_RAW[id])); c.lastRange = [state.from, state.to]; try { showAsOf(c); } catch (e) { /* date only */ } }
}
// ------------------------------------------------------------------ MARKETS → Trend (WP23)
// Trend state of the main assets and of the relative-strength ratios strategists watch. Prices only (FX as quoted).
const TREND_SETS = {
  Equities: ['SPX', 'NDX', 'RTY', 'SX5E', 'NKY', 'CSI300', 'HSI', 'KOSPI', 'TWSE', 'NIFTY', 'STI', 'KLCI', 'JCI', 'AS51', 'EEM', 'AAXJ'],
  'Bonds & credit': ['TLT', 'IEF', 'LQD', 'HYG', 'EMB'],
  FX: ['DXY', 'EURUSD', 'USDJPY', 'USDCNY', 'USDSGD', 'USDMYR', 'USDKRW', 'USDINR', 'USDTWD', 'AUDUSD'],
  'Commodities & crypto': ['GOLD', 'SILVER', 'BRENT', 'COPPER', 'NATGAS', 'IRONORE', 'BTC'],
};
state.trSet = 'Equities';
const trCache = new Map();
function trendStats(id) {   // as of the latest close
  if (trCache.has(id)) return trCache.get(id);
  const s = S[id]; if (!s || s.t.length < 260) { trCache.set(id, null); return null; }
  const n = s.t.length, v = s.v, cs = [0]; for (let i = 0; i < n; i++) cs.push(cs[i] + v[i]);
  const ma = (i, w) => i + 1 >= w ? (cs[i + 1] - cs[i + 1 - w]) / w : null;
  const i = idxLE(s, state.latest); if (i < 200) { trCache.set(id, null); return null; }
  const last = v[i], m200 = ma(i, 200), m50 = ma(i, 50), up = m50 > m200;
  let cross = null; for (let j = i - 1; j >= 200; j--) { if ((ma(j, 50) > ma(j, 200)) !== up) { cross = s.t[j + 1]; break; } }
  const at = t => { const a = asOf(s, t); return a ? a.v : null; };
  const p12 = at(addMonths(s.t[i], -12)), p1 = at(addMonths(s.t[i], -1)), p3 = at(addMonths(s.t[i], -3));
  let hi = -Infinity, peak = -Infinity; const from = s.t[i] - 365 * DAY;
  for (let j = 0; j <= i; j++) { peak = Math.max(peak, v[j]); if (s.t[j] >= from) hi = Math.max(hi, v[j]); }
  const out = { last, t: s.t[i], vs200: (last / m200 - 1) * 100, up, cross, mom: p12 && p1 ? (p1 / p12 - 1) * 100 : null, m3: p3 ? (last / p3 - 1) * 100 : null,
    fromHi: (last / hi - 1) * 100, dd: (last / peak - 1) * 100, newHi: last >= hi * 0.999, newLo: (() => { let lo = Infinity; for (let j = 0; j <= i; j++) if (s.t[j] >= from) lo = Math.min(lo, v[j]); return last <= lo * 1.001; })() };
  trCache.set(id, out); return out;
}
const sinceF = t => t ? `${MONTHS[new Date(t).getUTCMonth()]} ${String(new Date(t).getUTCFullYear()).slice(2)}` : 'long ago';
function renderTrendTable(c) {
  const b = htmlBody(c), ids = (TREND_SETS[state.trSet] || []).filter(id => has(id)), heads = ['Asset', 'Last', '12-1M', '3M', 'vs 200d', '50/200d trend', 'From 52w high'];
  const tbl = el('table', { class: 'perf asset-table' }); tbl.append(el('thead', {}, el('tr', {}, ...heads.map(h => el('th', { text: h })))));
  const tb = el('tbody'), csv = [heads];
  const cell = (v, big) => el('td', { class: 'num ' + (v == null ? '' : v > 0 ? 'up' : v < 0 ? 'dn' : ''), text: v == null ? '–' : pctF1(v), style: v != null && Math.abs(v) >= big ? `background:${hexA(v > 0 ? tok('--pos') : tok('--neg'), 0.14)}` : '' });
  for (const id of ids) { const x = trendStats(id); if (!x) continue;
    const tr = el('tr', { class: 'row', title: `${S[id].label} · ${x.newHi ? 'at a 52-week high' : x.newLo ? 'at a 52-week low' : ''} drawdown from all-time high ${pctF1(x.dd)}` },
      el('td', {}, el('span', { class: 'name-in', text: S[id].short || S[id].label })), el('td', { class: 'num', text: fmtNum(x.last, x.last >= 1000 ? 0 : x.last >= 10 ? 2 : 4) }),
      cell(x.mom, 20), cell(x.m3, 10), cell(x.vs200, 10),
      el('td', { class: 'num ' + (x.up ? 'up' : 'dn'), text: `${x.up ? '▲ up' : '▼ down'} since ${sinceF(x.cross)}` }), cell(x.fromHi, 15));
    tb.append(tr); csv.push([S[id].label, x.last, x.mom, x.m3, x.vs200, x.up ? 'up' : 'down', x.cross ? new Date(x.cross).toISOString().slice(0, 10) : '', x.fromHi]); }
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl)); c.csv = csv;
  setNote(c, `12-1M = return over the past year excluding the last month (the standard momentum measure). 50/200d trend = whether the 50-day average is above the 200-day, and since when. Shaded = large move. Hover a row for 52-week highs or lows and the drawdown from the all-time high. Data to ${nice(state.latest)}.`);
  setSource(c, 'Yahoo Finance; calculated');
}
const RS_PAIRS = [   // [name, numerator, denominator, what a rising line means]
  ['Asia ex-Japan ÷ world', 'AAXJ', 'ACWI', 'Asia outperforming'], ['Emerging ÷ S&P 500', 'EEM', 'SPX', 'EM outperforming the US'],
  ['KLCI (USD) ÷ Asia ex-Japan', 'KLCI@USD', 'AAXJ', 'Malaysia outperforming Asia'], ['SOX ÷ S&P 500', 'SOX', 'SPX', 'chips leading'],
  ['Growth ÷ value', 'IWF', 'IWD', 'growth leading'], ['Small ÷ large', 'RTY', 'SPX', 'small caps leading'], ['Equal ÷ cap weight', 'SPXEW', 'SPX', 'broad participation'],
  ['Discretionary ÷ staples', 'XLY', 'XLP', 'risk appetite'], ['Copper ÷ gold', 'COPPER', 'GOLD', 'growth optimism (and higher yields)'], ['High yield ÷ Treasuries', 'HYG', 'IEF', 'credit risk appetite'],
];
const rsSer = id => id.endsWith('@USD') ? (has(id.split('@')[0]) ? inCcy(id.split('@')[0], 'USD') : null) : S[id];
const rsCache = new Map();
function rsSeries(p) {
  if (rsCache.has(p[0])) return rsCache.get(p[0]);
  const a = rsSer(p[1]), b = rsSer(p[2]); if (!a || !b || !a.t.length || !b.t.length) return null;
  const t = [], v = []; for (let i = 0; i < a.t.length; i++) { const x = asOf(b, a.t[i]); if (x && a.t[i] - x.t < 5 * DAY && x.v) { t.push(a.t[i]); v.push(a.v[i] / x.v); } }
  const out = { id: 'RS_' + p[0], label: p[0], kind: 'price', t, v }; rsCache.set(p[0], out); return out;
}
state.rsSel = 0;
function renderRsTable(c) {
  const b = htmlBody(c), heads = ['Ratio', 'vs 200d', 'Trend since', '3M'];
  const tbl = el('table', { class: 'perf watch llt' }); tbl.append(el('thead', {}, el('tr', {}, ...heads.map(h => el('th', { text: h })))));
  const tb = el('tbody'), csv = [heads];
  RS_PAIRS.forEach((p, k) => { const r = rsSeries(p); if (!r || r.t.length < 260) return; S[r.id] = r; trCache.delete(r.id); const x = trendStats(r.id); if (!x) return;
    const above = x.vs200 > 0; let since = null; const n = r.t.length, cs = [0]; for (let i = 0; i < n; i++) cs.push(cs[i] + r.v[i]);
    for (let j = n - 2; j >= 200; j--) { const m = (cs[j + 1] - cs[j - 199]) / 200; if ((r.v[j] > m) !== above) { since = r.t[j + 1]; break; } }
    tb.append(el('tr', { class: 'row' + (k === state.rsSel ? ' sel' : ''), style: 'cursor:pointer', title: `Rising = ${p[3]}. Click to chart.`, onclick: () => { state.rsSel = k; cards.rs_table.render(); cards.rs_chart.render(); } },
      el('td', { text: p[0] }), el('td', { class: 'num ' + (above ? 'up' : 'dn'), text: pctF1(x.vs200) }), el('td', { class: 'num', text: `${above ? '▲ above' : '▼ below'} ${sinceF(since)}` }),
      el('td', { class: 'num ' + (x.m3 > 0 ? 'up' : 'dn'), text: pctF1(x.m3) })));
    csv.push([p[0], x.vs200, above ? 'above' : 'below', since ? new Date(since).toISOString().slice(0, 10) : '', x.m3]); });
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl)); c.csv = csv;
  setNote(c, 'Each line divides one market by another: above its 200-day average = the first has been winning. A ratio crossing its 200-day average is a leadership change worth checking. Click a row to chart it.');
  setSource(c, 'Yahoo Finance; KLCI converted to USD; calculated');
}
function renderRsChart(c) {
  const p = RS_PAIRS[state.rsSel] || RS_PAIRS[0], r = rsSeries(p); if (!r) return setEmpty(c, 'Waiting for data.');
  c.root.querySelector('.card-head h2').textContent = p[0];
  const cs = [0]; r.v.forEach((x, i) => cs.push(cs[i] + x));
  const ma = r.t.map((t, i) => [t, i >= 199 ? (cs[i + 1] - cs[i - 199]) / 200 : null]).filter(x => x[1] != null && x[0] >= state.from && x[0] <= state.to);
  const p0 = pts(r, state.from, state.to), b0 = p0.length ? p0[0][1] : 1;
  drawLines(c, [{ name: p[0] + ' (=100)', data: p0.map(([t, v]) => [t, v / b0 * 100]) }, { name: '200-day average', data: ma.map(([t, v]) => [t, v / b0 * 100]), extra: { lineStyle: { type: 'dashed', width: 1.5 } } }],
    { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0), endLabels: false });
  setNote(c, `Rising = ${p[3]}. Rebased to 100 at the start of the range.`);
  setSource(c, 'Yahoo Finance; calculated');
}
function trendTiles() {   // Design plan 8: into the Breadth strip (one strip on Breadth & trend); brKpis() has just cleared it
  const box = $('#brKpis'); if (!box) return;
  const tile = (l, v, d, f) => box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: l }), el('div', { class: 'k-value', text: v }), el('div', { class: 'k-delta', text: d }), el('div', { class: 'k-asof', text: f })));
  const all = Object.values(TREND_SETS).flat().filter(id => has(id)).map(id => [id, trendStats(id)]).filter(x => x[1]);
  const up = all.filter(([, x]) => x.up).length; tile('Assets in an uptrend', `${up} of ${all.length}`, '50-day above 200-day', 'as of ' + nice(state.latest));
  const eq = TREND_SETS.Equities.map(id => trendStats(id)).filter(Boolean), eu = eq.filter(x => x.vs200 > 0).length;
  tile('Equity indices above 200d', `${eu} of ${eq.length}`, 'major markets', 'as of ' + nice(state.latest));
  const hi = all.filter(([, x]) => x.newHi).map(([id]) => S[id].short || S[id].label), lo = all.filter(([, x]) => x.newLo).map(([id]) => S[id].short || S[id].label);
  tile('At 52-week highs', String(hi.length), hi.slice(0, 3).join(', ') || 'none', 'of the assets above');
  tile('At 52-week lows', String(lo.length), lo.slice(0, 3).join(', ') || 'none', 'of the assets above');
  const rs = RS_PAIRS.map(p => { const r = rsSeries(p); if (!r) return null; S[r.id] = r; return trendStats(r.id); }).filter(Boolean);
  tile('Leadership ratios rising', `${rs.filter(x => x.vs200 > 0).length} of ${rs.length}`, 'above their 200-day average', 'relative strength');
}
function buildTrend() {
  const g = el('div', { class: 'grid', id: 'trGrid' });
  $('#tab-markets').append(g);
  makeCard(g, { key: 'tr_table', title: 'Trend and momentum', wide: true, range: false, seg: { key: 'trSet', options: Object.keys(TREND_SETS).map(k => [k, k]) }, render: renderTrendTable });
  makeCard(g, { key: 'rs_table', title: 'Leadership ratios', range: false, render: renderRsTable });
  makeCard(g, { key: 'rs_chart', title: 'Ratio chart', defaultRange: '3Y', render: renderRsChart });
  for (const k of ['tr_table', 'rs_table']) { const r = cards[k].root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
}

function buildMarkets() {
  const g = $('#mktCharts');
  makeCard(g, { key: 'rebased', title: 'Relative performance', wide: true, range: false, source: 'Yahoo Finance, FRED', render: renderMktCharts,
    seg: { key: 'mktCcy', select: true, label: 'Currency', options: CCY_CHOICES, onchange: renderMarkets } });   // one picker for the chart and the table (Design plan 8)
  // asset-class chips, a second row of region chips, a search box and a column picker
  const nav = el('div', { class: 'seg-chips', id: 'perfNav', role: 'tablist', 'aria-label': 'Asset class' });
  PERF_CLASSES.forEach(k => nav.append(el('button', { type: 'button', role: 'tab', text: k, onclick: () => { state.perfClass = k; state.perfSub = 'Key'; state.perfAll = false; renderPerfTable(); } })));
  const search = el('input', { type: 'search', placeholder: 'Find any asset…', 'aria-label': 'Find an asset', class: 'perf-search' });
  search.addEventListener('input', () => { state.perfQuery = search.value; renderPerfTable(); });
  const colPop = el('div', { class: 'pop col-pop', hidden: true }, el('div', { class: 'pop-label', text: 'Extra columns' }),
    ...[['3M', '3-month change'], ['Range', 'Change over the page’s date range']].map(([k, lab]) => { const cb = el('input', { type: 'checkbox' }); cb.checked = state.perfExtra.has(k);
      cb.addEventListener('change', () => { if (cb.checked) state.perfExtra.add(k); else state.perfExtra.delete(k); try { localStorage.setItem(PERF_OPT_KEY, JSON.stringify([...state.perfExtra])); } catch (e) { /* session only */ } renderPerfTable(); });
      return el('label', { class: 'pop-check' }, cb, ' ' + lab); }));
  colPop.addEventListener('click', e => e.stopPropagation());
  const colBtn = el('button', { type: 'button', class: 'ghost', text: 'Columns ▾', onclick: e => { e.stopPropagation(); togglePop(colPop); } });
  const bar = el('div', { class: 'perf-bar' }, nav, el('div', { class: 'perf-bar-r' }, search, el('span', { class: 'pop-anchor' }, colBtn, colPop)));
  const wrap = $('#perfTable').closest('.card').querySelector('.table-wrap');
  wrap.before(bar, el('div', { class: 'seg-chips sub-chips', id: 'perfSubNav', role: 'tablist', 'aria-label': 'Region' }));
  // pinned assets show as removable chips above the chart
  $('.perf-src').addEventListener('click', e => e.currentTarget.classList.toggle('open'));
  cards.rebased.pinEl = el('div', { class: 'pin-chips' });
  cards.rebased.subEl.after(cards.rebased.pinEl);
  makeCard(g, { key: 'yields', title: 'Selected rates & spreads', wide: true, range: false, sub: 'Levels, %.', source: 'FRED', render: renderMktCharts });
}
function renderBreadth() { brKpis(); ['br_cross', 'br_ew'].forEach(k => cards[k].render()); }
function renderMarkets() { ['idea_watch', 'idea_chart'].forEach(k => cards[k] && subActive(cards[k].root) && cards[k].render()); state.mktSel.forEach(assignSlot); renderMktCharts(); if (subActive($('#perfCard'))) renderPerfTable(); renderBreadth(); renderCommod(); trendTiles(); ['tr_table', 'rs_table', 'rs_chart'].forEach(k => cards[k].render()); renderSeasonality(); }

// ------------------------------------------------------------------ BREADTH (from the ticker universe)
// Malaysia = the Bursa names in the ticker list, Singapore = the SGX names, US = the US large caps.
// Current constituents only, so history carries survivorship bias (stocks that dropped out are missing).
const BR_MKTS = {
  MY: { name: 'Malaysia', index: 'KLCI', pick: id => /\.KL$/.test(S[id].sym), who: 'Bursa large caps' },
  SG: { name: 'Singapore', index: 'STI', pick: id => /\.SI$/.test(S[id].sym), who: 'SGX large caps' },
  US: { name: 'US', index: 'SPX', pick: id => !/\./.test(S[id].sym) && !/-USD$/.test(S[id].sym) && S[id].type === 'EQUITY', who: 'US large caps' },
};
const brCache = {};
function breadth(mk) {
  if (brCache[mk]) return brCache[mk];
  const M = BR_MKTS[mk]; if (!TICK || !has(M.index)) return null;
  const mem = Object.values(TICK_SYM).filter(M.pick);
  if (mem.length < 8) return null;
  const idx = S[M.index], cal = idx.t.filter(t => t >= idx.t[idx.t.length - 1] - 3 * 366 * DAY);
  const pre = mem.map(id => {   // per member: prefix sums for moving averages, rolling 52-week extremes
    const s = S[id], n = s.v.length, ps = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) ps[i + 1] = ps[i] + s.v[i];
    return { id, s, ps };
  });
  const out = { t: [], a200: [], a50: [], hl: [], ew: [], n: [], members: mem };
  let ewLevel = 100;
  const ptr = pre.map(() => -1), last = pre.map(() => null);
  for (const t of cal) {
    let n = 0, c200 = 0, n200 = 0, c50 = 0, n50 = 0, hi = 0, lo = 0, rs = 0, rn = 0;
    pre.forEach((m, k) => {
      const s = m.s; let i = ptr[k]; while (i + 1 < s.t.length && s.t[i + 1] <= t) i++; ptr[k] = i;
      if (i < 0 || t - s.t[i] > 6 * DAY) return;
      n++;
      const v = s.v[i];
      if (i >= 199) { n200++; if (v > (m.ps[i + 1] - m.ps[i - 199]) / 200) c200++; }
      if (i >= 49) { n50++; if (v > (m.ps[i + 1] - m.ps[i - 49]) / 50) c50++; }
      if (i >= 250) { let mx = -Infinity, mn = Infinity; for (let j = i - 250; j < i; j++) { const x = s.v[j]; if (x > mx) mx = x; if (x < mn) mn = x; } if (v >= mx) hi++; if (v <= mn) lo++; }
      if (last[k] && last[k].i < i && t - last[k].t <= 6 * DAY) { rs += v / s.v[last[k].i] - 1; rn++; }
      last[k] = { i, t };
    });
    if (n < mem.length * 0.6) continue;
    if (rn) ewLevel *= 1 + rs / rn;
    out.t.push(t); out.n.push(n);
    out.a200.push(n200 >= mem.length * 0.6 ? c200 / n200 * 100 : null);
    out.a50.push(n50 >= mem.length * 0.6 ? c50 / n50 * 100 : null);
    out.hl.push(n200 >= mem.length * 0.6 ? (hi - lo) / n * 100 : null);
    out.ew.push(ewLevel);
  }
  return (brCache[mk] = out);
}
const brSer = (b, k, label) => ({ t: b.t.filter((_, i) => b[k][i] != null), v: b[k].filter(v => v != null), label, kind: 'level', unit: '%' });
const BR_PAGE = { MY: 'my', SG: 'sg', US: 'us' };
function brTile(box, mk) {   // "Malaysia: above 200-day" tile, used on Markets and on each market's page
  const b = TICK && breadth(mk); if (!b || !b.t.length) return;
  const a = brSer(b, 'a200'), x = asOf(a, state.to); if (!x) return;
  const p = asOf(a, addMonths(x.t, -1)), tkn = x.v >= 70 ? '--good' : x.v >= 40 ? '--warning' : '--critical';
  box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: `${BR_MKTS[mk].name}: above 200-day` }),
    el('div', { class: 'k-value' }, el('span', { class: 'qdot', style: `background:${tok(tkn)}` }), fmtNum(x.v, 0) + '%'),
    el('div', { class: 'k-delta', text: p ? `1M ${sign(x.v - p.v)}${fmtNum(Math.abs(x.v - p.v), 0)} pts · ${x.v >= 70 ? 'broad uptrend' : x.v >= 40 ? 'mixed' : 'narrow'}` : '' }),
    el('div', { class: 'k-asof', text: `${b.members.length} ${BR_MKTS[mk].who} · ${nice(x.t)}` })));
}
function brKpis() {
  const box = $('#brKpis'); box.replaceChildren();
  const tile = (label, val, delta, foot) => box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: label }), el('div', { class: 'k-value', text: val }), el('div', { class: 'k-delta', text: delta }), el('div', { class: 'k-asof', text: foot })));
  if (!TICK) { box.append(el('div', { class: 'muted small', text: 'Loading ticker prices…' })); return; }
  for (const mk of ['MY', 'SG', 'US']) brTile(box, mk);
  if (has('SPXEW', 'SPX')) { const r = combine(S.SPXEW, S.SPX, (a, b) => a / b, {}, 4 * DAY), a = asOf(r, state.to), b = asOf(r, Date.UTC(new Date(a.t).getUTCFullYear() - 1, 11, 31));
    if (a && b) tile('US equal vs cap weight, YTD', `${sign(a.v / b.v - 1)}${fmtNum(Math.abs(a.v / b.v - 1) * 100, 1)}%`, a.v < b.v ? 'the average stock is lagging the index' : 'the average stock is keeping up', 'S&P 500 equal weight ÷ S&P 500'); }
}
// Markets → Breadth: the three markets side by side; each market's full breadth set is on its own page
function renderBrCross(c) {
  const b0 = htmlBody(c);
  if (!TICK) { b0.append(el('div', { class: 'empty', text: 'Loading ticker prices…' })); return; }
  const pc0 = v => v == null ? '–' : fmtNum(v, 0) + '%', heads = ['Market', '> 200d', '1M', '> 50d', 'Highs − lows', 'Read'];
  const tb = el('tbody'), rows = [];
  for (const mk of ['MY', 'SG', 'US']) {
    const b = breadth(mk); if (!b || !b.t.length) continue;
    const a = asOf(brSer(b, 'a200'), state.to), p = a && asOf(brSer(b, 'a200'), addMonths(a.t, -1)), f = asOf(brSer(b, 'a50'), state.to), h = asOf(brSer(b, 'hl'), state.to);
    if (!a) continue;
    const read = a.v >= 70 ? 'broad uptrend' : a.v >= 40 ? 'mixed' : 'narrow';
    rows.push([BR_MKTS[mk].name, a.v, p ? a.v - p.v : null, f ? f.v : null, h ? h.v : null, read]);
    tb.append(el('tr', { class: 'row', style: 'cursor:pointer', title: `Open ${BR_MKTS[mk].name} → Equities`, onclick: () => goSub(BR_PAGE[mk], 'Equities') },
      el('td', { class: 'l', text: BR_MKTS[mk].name, title: `${b.members.length} ${BR_MKTS[mk].who}` }), el('td', { class: 'num', text: pc0(a.v) }),
      el('td', { class: 'num', text: p ? `${sign(a.v - p.v)}${fmtNum(Math.abs(a.v - p.v), 0)} pts` : '–' }), el('td', { class: 'num', text: pc0(f && f.v) }),
      el('td', { class: 'num', text: h ? `${sign(h.v)}${fmtNum(Math.abs(h.v), 0)}%` : '–' }), el('td', { class: 'l muted', text: read })));
  }
  if (!rows.length) { b0.append(el('div', { class: 'empty', text: 'Not enough data yet.' })); return; }
  b0.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table' }, el('thead', {}, el('tr', {}, ...heads.map((x, i) => el('th', { text: x, class: i === 0 || i === 5 ? 'l' : '' })))), tb)));
  c.csv = [heads, ...rows];
  setNote(c, 'Share of each market’s large caps above their 200- and 50-day averages (1M = change in the 200-day share over a month), and the share at 52-week highs minus lows. Click a market for its full breadth charts and the leaders and laggards.');
  setSource(c, 'Yahoo Finance daily closes; calculated');
}
function renderBrTrend(c, mk) {
  if (!TICK) return setEmpty(c, 'Loading ticker prices…');
  const M = BR_MKTS[mk], b = breadth(mk);
  if (!b || !b.t.length) return setEmpty(c, 'Not enough data yet.');
  drawLines(c, [{ name: '% above 200-day average', data: pts(brSer(b, 'a200'), state.from, state.to) }, { name: '% above 50-day average', data: pts(brSer(b, 'a50'), state.from, state.to), extra: { lineStyle: { width: 1.5, type: 'dashed', color: col(1) } } }],
    { fmt: v => fmtNum(v, 0) + '%', axisFmt: v => v + '%', yExtra: { min: 0, max: 100, scale: false }, endLabels: false,
      hlines: [{ y: 80, label: '80: broad (often stretched)' }, { y: 50, label: '50' }, { y: 20, label: '20: washed out' }] });
  // index on a second axis (dashboard convention for pairs)
  const ix = S[M.index];
  c.inst.setOption({ yAxis: [{}, valAxis(v => fmtNum(v, 0), { position: 'right', splitLine: { show: false }, axisLabel: { color: tok('--muted'), fontSize: 11 } })],
    series: [{}, {}, line(ix.label, pts(ix, state.from, state.to), tok('--ink-2'), { yAxisIndex: 1, lineStyle: { width: 1.5, color: tok('--ink-2') } })], legend: { show: true } });
  c.csv = [['Date', '% above 200d', '% above 50d', ix.label], ...b.t.filter(t => t >= state.from && t <= state.to).map(t => { const i = b.t.indexOf(t); const z = asOf(ix, t); return [iso(t), b.a200[i] ?? '', b.a50[i] ?? '', z ? z.v : '']; })];
  const x = asOf(brSer(b, 'a200'), state.to);
  setNote(c, `${b.members.length} ${M.who} from the dashboard’s ticker list (current members, so older readings carry survivorship bias). Rising index with falling breadth = narrow leadership, a classic late-rally warning; breadth below 20% has often marked washed-out lows.${x ? ` Latest: ${fmtNum(x.v, 0)}% above the 200-day.` : ''}`);
  setSource(c, `Yahoo Finance daily closes (${b.members.length} stocks; ${M.index === 'SPX' ? '^GSPC' : M.index === 'KLCI' ? '^KLSE' : '^STI'}); breadth calculated`);
}
function renderBrHL(c, mk) {
  if (!TICK) return setEmpty(c, 'Loading ticker prices…');
  const b = breadth(mk);
  if (!b || !b.t.length) return setEmpty(c, 'Not enough data yet.');
  const s = brSer(b, 'hl'), p = pts(s, state.from, state.to);
  const o = baseOpt(); o.legend.show = false; o.grid.top = 14;
  o.xAxis = timeAxis(); o.yAxis = valAxis(v => v + '%');
  o.tooltip.formatter = tipFormatter(v => `${sign(v)}${fmtNum(Math.abs(v), 0)}% of stocks`);
  o.series = [{ name: 'Net new highs', type: 'bar', barWidth: '90%', large: true, data: p.map(([t, v]) => ({ value: [t, v], itemStyle: { color: v >= 0 ? tok('--pos') : tok('--neg') } })) }];
  setZoomable(c, o);
  c.csv = [['Date', 'Net new highs (% of stocks)'], ...p.map(([t, v]) => [iso(t), v.toFixed(1)])];
  setNote(c, 'Share of stocks at a 52-week closing high minus the share at a 52-week low, each day. Persistent net new lows while the index holds up is a warning sign; a burst of new highs often confirms a new uptrend.');
  setSource(c, 'Yahoo Finance daily closes; calculated');
}
function renderBrEW(c) {
  if (!TICK) return setEmpty(c, 'Loading ticker prices…');
  const list = [];
  for (const mk of ['MY', 'SG', 'US']) {
    const b = breadth(mk), ix = S[BR_MKTS[mk].index]; if (!b || !b.t.length || !ix) continue;
    const ew = { t: b.t, v: b.ew }, r = combine(ew, ix, (a, x) => a / x, {}, 6 * DAY), base = asOf(r, state.from) || { v: r.v[0] };
    list.push({ name: `${BR_MKTS[mk].name}`, data: pts(r, state.from, state.to).map(([t, v]) => [t, v / base.v * 100]) });
  }
  if (has('SPXEW', 'SPX')) { const r = combine(S.SPXEW, S.SPX, (a, x) => a / x, {}, 4 * DAY), base = asOf(r, state.from) || { v: r.v[0] };
    list.push({ name: 'US (official S&P EW)', data: pts(r, state.from, state.to).map(([t, v]) => [t, v / base.v * 100]), extra: { lineStyle: { width: 1.5, type: 'dashed', color: col(3) } } }); }
  if (!list.length) return setEmpty(c, 'Not enough data yet.');
  drawLines(c, list, { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0), hlines: [{ y: 100, label: '' }], endLabels: false });
  setNote(c, `Equal-weight basket of each market’s stocks ÷ its index (KLCI, STI, S&P 500), 100 at the start of the range. Falling = the big names are doing the work (narrow market); rising = broad participation. Price returns.`);
  setSource(c, 'Yahoo Finance daily closes (^SPXEW, ^GSPC, ^KLSE, ^STI and the stocks); ratios calculated');
}
function renderBrTable(c, mk) {
  const b0 = htmlBody(c);
  if (!TICK) { b0.append(el('div', { class: 'empty', text: 'Loading ticker prices…' })); return; }
  const b = breadth(mk); if (!b) { b0.append(el('div', { class: 'empty', text: 'Not enough data.' })); return; }
  const rows = b.members.map(id => {
    const s = S[id], a = asOf(s, state.to); if (!a || a.i < 200) return null;
    const ma = k => s.v.slice(a.i - k + 1, a.i + 1).reduce((x, y) => x + y, 0) / k;
    const hi = Math.max(...s.v.slice(Math.max(0, a.i - 250), a.i + 1)), m3 = asOf(s, addMonths(a.t, -3));
    return { id, s, v: a.v, d200: (a.v / ma(200) - 1) * 100, d50: (a.v / ma(50) - 1) * 100, off: (a.v / hi - 1) * 100, r3: m3 ? (a.v / m3.v - 1) * 100 : null };
  }).filter(Boolean).sort((x, y) => y.d200 - x.d200);
  const tbl = el('table', { class: 'perf watch' }), pos = tok('--pos'), neg = tok('--neg');
  const heads = ['Ticker', 'Name', 'Last', 'vs 200-day', 'vs 50-day', 'From 52w high', '3M'];
  tbl.append(el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i < 2 ? 'l' : '' })))));
  const tb = el('tbody'), pc = v => v == null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + fmtNum(Math.abs(v), 1) + '%';
  const heat = (v, sc) => v == null ? '' : `background:${hexA(v > 0 ? pos : neg, Math.min(1, Math.abs(v) / sc) * 0.42)}`;
  const N = 6, cut = !state['brAll' + mk] && rows.length > 2 * N + 2;
  const shown = cut ? [...rows.slice(0, N), null, ...rows.slice(-N)] : rows;
  for (const r of shown) if (!r) tb.append(el('tr', { class: 'grp' }, el('td', { colspan: heads.length }, el('button', { type: 'button', class: 'ghost more-btn', text: `Show all ${rows.length} (${rows.length - 2 * N} more in the middle)`, onclick: () => { state['brAll' + mk] = true; c.render(); } })))); else tb.append(el('tr', { class: 'row', onclick: () => { state.watchSel = r.id; goSub('markets', 'Watchlist'); } },
    el('td', { class: 'l', text: r.s.sym }), el('td', { class: 'l nm', text: r.s.short }), el('td', { text: fmtNum(r.v, autoDec(r.v)) }),
    el('td', { class: 'heat', style: heat(r.d200, 20), text: pc(r.d200) }), el('td', { class: 'heat', style: heat(r.d50, 10), text: pc(r.d50) }),
    el('td', { class: 'heat', style: heat(r.off, 30), text: pc(r.off) }), el('td', { class: 'heat', style: heat(r.r3, 20), text: pc(r.r3) })));
  tbl.append(tb); b0.append(el('div', { class: 'table-wrap' }, tbl));
  c.csv = [heads, ...rows.map(r => [r.s.sym, r.s.short, r.v, r.d200.toFixed(2), r.d50.toFixed(2), r.off.toFixed(2), r.r3 == null ? '' : r.r3.toFixed(2)])];
  setNote(c, `Sorted by distance from the 200-day average: ${cut ? `top ${N} leaders and bottom ${N} laggards` : 'leaders at the top, laggards at the bottom'}. ${rows.filter(r => r.d200 > 0).length} of ${rows.length} above their 200-day. Tap a row to open it in the Watchlist.`);
  setSource(c, 'Yahoo Finance daily closes; calculated');
}
// ------------------------------------------------------------------ COMMODITIES (Markets → Commodities)
const CM_IDS = ['BRENT', 'WTI', 'NATGAS', 'GOLD', 'COPPER', 'IRONORE', 'PALM', 'BDRY'];
const CM_TABLE = ['BRENT', 'WTI', 'NATGAS', 'GOLD', 'SILVER', 'COPPER', 'IRONORE', 'PALM', 'BDRY'];
const CM_PLANT = ['1961.KL', '2445.KL', '5285.KL'];   // IOI, KLK, SD Guthrie
state.cmCcy = 'USD';
function tickBasket(syms) {   // equal-weight basket of tickers, daily, = 100 at the first common date
  const ids = syms.map(x => TICK_SYM[x]).filter(Boolean); if (ids.length < 2) return null;
  const start = Math.max(...ids.map(id => S[id].t[0])), base = ids.map(id => asOf(S[id], start).v), s0 = S[ids[0]], t = [], v = [];
  for (let i = 0; i < s0.t.length; i++) { const d = s0.t[i]; if (d < start) continue;
    let x = 0, ok = true; for (let k = 0; k < ids.length; k++) { const a = asOf(S[ids[k]], d); if (!a || d - a.t > 7 * DAY) { ok = false; break; } x += a.v / base[k]; }
    if (ok) { t.push(d); v.push(x / ids.length * 100); } }
  return { names: ids.map(id => S[id].short).join(', '), group: 'Derived', kind: 'price', unit: 'index', source: 'Yahoo Finance tickers; equal weight, calculated', t, v };
}
function addBasket(id, syms, label, ccy) { const b = tickBasket(syms); if (b) { S[id] = { ...b, id, label: `${label} (${b.names})`, ccy }; LOCAL_CCY[id] = ccy; } }
function cmRet(s, back) { const a = asOf(s, state.to); if (!a) return null; const b = asOf(s, back(a.t)); return b && b.v && a.t - b.t < 400 * DAY ? (a.v / b.v - 1) * 100 : null; }
function renderCmRebased(c) {
  const ids = CM_IDS.filter(id => has(id)); if (!ids.length) return setEmpty(c, 'Waiting for data.');
  const list = ids.map(id => { const p = pts(inCcy(id, state.cmCcy), state.from, state.to), b = p.length ? p[0][1] : null;
    return { name: S[id].label, data: b ? p.map(([t, v]) => [t, v / b * 100]) : [], color: col(CM_IDS.indexOf(id)) }; }).filter(x => x.data.length);
  drawLines(c, list, { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0), endLabels: false });
  setNote(c, `Each series = 100 at the start of the range, ${state.cmCcy === 'USD' ? 'in US dollars' : `converted to ${state.cmCcy} at daily FX`}. Palm oil is a monthly average. BDRY is an ETF of dry-bulk freight futures, a shipping-rate proxy.${futLineNote(ids)} Iron ore is the front month as quoted; its changes of contract cannot be checked.`);
  setSource(c, 'Yahoo Finance futures (Brent, WTI, US gas, gold, copper, SGX iron ore) and BDRY ETF; IMF palm oil via FRED');
}
function corrW(A, B, from, to) {   // correlation of weekly % changes over the range
  const wk = s => { const m = new Map(); for (const [t, v] of pts(s, from, to)) m.set(Math.floor((t / DAY + 3) / 7), v); return m; };
  const a = wk(A), b = wk(B), ks = [...a.keys()].filter(k => b.has(k)).sort((x, y) => x - y), x = [], y = [];
  for (let i = 1; i < ks.length; i++) if (ks[i] === ks[i - 1] + 1) { x.push(a.get(ks[i]) / a.get(ks[i - 1]) - 1); y.push(b.get(ks[i]) / b.get(ks[i - 1]) - 1); }
  return x.length >= 20 ? pearson(x, y) : null;
}
function renderCmPalm(c) {
  if (!TICK) return setEmpty(c, 'Loading ticker prices…');
  const bk = S.MY_PLANT; if (!bk) return setEmpty(c, 'Plantation stocks not in the ticker list.');
  if (!has('PALM')) { drawLines(c, [{ name: 'Plantation basket (=100)', data: pts(bk, Math.max(state.from, bk.t[0]), state.to) }], { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0) });
    setNote(c, 'Palm oil (IMF via FRED) was not available on the last refresh; showing the plantation basket only.'); return setSource(c, 'Yahoo Finance (Bursa Malaysia)'); }
  const from = Math.max(state.from, bk.t[0]);
  drawPair(c, { name: 'Palm oil (USD/t, monthly)', data: pts(S.PALM, from, state.to) }, { name: 'Plantation basket (=100)', data: pts(bk, from, state.to) },
    { fmtA: v => fmtNum(v, 0), fmtB: v => fmtNum(v, 1), axisA: v => fmtNum(v, 0), axisB: v => fmtNum(v, 0) });
  const p = asOf(S.PALM, state.to), p12 = p && asOf(S.PALM, addMonths(p.t, -12));
  setNote(c, `Palm oil ${p ? `${fmtNum(p.v, 0)} USD/t in ${monthLab(p.t)}` : ''}${p12 ? ` (${sign(p.v - p12.v)}${fmtNum(Math.abs(p.v / p12.v - 1) * 100, 1)}% on a year)` : ''}. Basket = ${S.MY_PLANT.label.replace('Malaysia plantation basket ', '')}, equal weight, in ringgit; ticker history covers about 3 years.`);
  setSource(c, 'IMF primary commodity prices via FRED (PPOILUSDM); Yahoo Finance (Bursa Malaysia)');
}
function renderCmIron(c) {
  if (!has('IRONORE', 'AUDUSD')) return setEmpty(c, 'Waiting for data.');
  drawPair(c, { name: 'Iron ore (USD/t)', data: pts(S.IRONORE, state.from, state.to) }, { name: 'AUD/USD', data: pts(S.AUDUSD, state.from, state.to) },
    { fmtA: v => fmtNum(v, 1), fmtB: v => fmtNum(v, 4), axisA: v => fmtNum(v, 0), axisB: v => fmtNum(v, 2) });
  const r = corrW(S.IRONORE, S.AUDUSD, state.from, state.to);
  setNote(c, `Iron ore is Australia's largest export, so the Aussie dollar tends to follow it.${r != null ? ` Correlation of weekly changes over this range: ${r >= 0 ? '+' : '−'}${fmtNum(Math.abs(r), 2)}.` : ''} SGX 62% Fe futures, front month as quoted; changes of contract cannot be checked for this series.`);
  setSource(c, 'Yahoo Finance (TIO=F, AUDUSD=X)');
}
function renderCmTable(c) {
  const b = htmlBody(c), ccy = state.cmCcy;
  const yStart = t => Date.UTC(new Date(t).getUTCFullYear(), 0, 1) - 1;
  const P = [['1W', t => t - 7 * DAY], ['1M', t => addMonths(t, -1)], ['3M', t => addMonths(t, -3)], ['YTD', yStart], ['1Y', t => addMonths(t, -12)]];
  const rows = CM_TABLE.filter(id => has(id)).map(id => { const s = inCcy(id, ccy), a = asOf(S[id], state.to), fut = [];
    return { id, last: a, fut, r: P.map(([, f], i) => {   // Design plan 13: futures rows like for like for 1W, 1M and 3M (futWin)
      const v = cmRet(s, f), a1 = asOf(s, state.to), b1 = a1 && asOf(s, f(a1.t));
      if (v == null || !FUT_ROWS.includes(id) || !b1 || b1.t >= a1.t) return v;
      const w = futWin(id, s, b1, a1, ccy); fut[i] = w; return w.v; }) }; });
  if (S.MY_PLANT) { const a = asOf(S.MY_PLANT, state.to); rows.push({ id: 'MY_PLANT', last: a, r: P.map(([, f]) => cmRet(inCcy('MY_PLANT', ccy), f)) }); }
  const heads = ['Commodity', 'Last', 'Unit', 'As of', ...P.map(p => p[0])];
  const tbl = el('table', { class: 'perf watch' }), pos = tok('--pos'), neg = tok('--neg');
  const heat = (v, sc) => v == null ? '' : `background:${hexA(v > 0 ? pos : neg, Math.min(1, Math.abs(v) / sc) * 0.42)}`;
  const pc = v => v == null ? '–' : sign(v) + fmtNum(Math.abs(v), 1) + '%', SC = [5, 10, 20, 25, 30];
  tbl.append(el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i === 0 || i === 2 ? 'l' : '' })))));
  const tb = el('tbody');
  for (const r of rows) { const s = S[r.id];
    const tags = (r.fut || []).map((f, i) => futTag(r.id, f) ? `${P[i][0]}: ${futNote(r.id, f)}` : null).filter(Boolean);
    const name = el('td', { class: 'l', text: r.id === 'MY_PLANT' ? 'Malaysia planters (basket)' : s.label });
    if (tags.length) name.append(' ', el('span', { class: 'wb2-day roll', text: 'roll', title: tags.join('\n') }));
    else if (r.id === 'IRONORE') name.title = 'Front month as quoted; changes of contract cannot be checked for this series';
    tb.append(el('tr', { class: 'row' }, name, el('td', { text: r.last ? fmtNum(r.last.v, autoDec(r.last.v)) : '–' }),
      el('td', { class: 'l muted', text: r.id === 'MY_PLANT' ? 'index, MYR' : s.unit }), el('td', { class: 'muted', text: r.last ? dShort(r.last.t) : '–' }),
      ...r.r.map((v, i) => el('td', { class: 'heat', style: heat(v, SC[i]), text: pc(v), title: (r.fut && futNote(r.id, r.fut[i])) || '' })))); }
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl));
  c.csv = [heads, ...rows.map(r => [S[r.id].label, r.last ? r.last.v : '', S[r.id].unit, r.last ? new Date(r.last.t).toISOString().slice(0, 10) : '', ...r.r.map(v => v == null ? '' : v.toFixed(2))])];
  setNote(c, `Returns ${ccy === 'USD' ? 'in US dollars' : `in ${ccy}`} (the plantation basket starts in ringgit); prices in their own units. Palm oil is monthly, so 1W is blank or stale.`);
  setSource(c, 'Yahoo Finance; IMF via FRED; calculated');
}
function buildCommod() {
  const panel = $('#tab-markets'), g = el('div', { class: 'grid', id: 'cmGrid' }); panel.append(g);
  const seg = { key: 'cmCcy', select: true, label: 'Currency', options: CCY_CHOICES.filter(x => x[0] !== 'local'), onchange: () => renderCommod() };
  makeCard(g, { key: 'cm_rebased', title: 'Energy, metals and shipping, rebased', wide: true, defaultRange: '1Y', seg, render: renderCmRebased });
  makeCard($('#myGrid'), { key: 'cm_palm', title: 'Palm oil vs Malaysian planters', defaultRange: '3Y', render: renderCmPalm });
  makeCard($('#australiaGrid'), { key: 'cm_iron', title: 'Iron ore vs the Australian dollar', defaultRange: '3Y', render: renderCmIron });
  makeCard(g, { key: 'cm_curve', title: 'Oil futures curve', wide: true, defaultRange: '1Y', render: renderOilCurve });
  makeCard(g, { key: 'cm_table', title: 'Commodity scorecard', wide: true, range: false, render: renderCmTable });
  const r = cards.cm_table.root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true;
}
function renderCommod() { ['cm_rebased', 'cm_curve', 'cm_table'].forEach(k => cards[k].render()); }

// ------------------------------------------------------------------ STYLES & SECTORS (Markets → Styles & sectors)
const STY_PAIRS = [   // [numerator, denominator, label, short]
  ['IWF', 'IWD', 'Growth ÷ value', 'growth vs value'], ['RTY', 'SPX', 'Small ÷ large caps', 'small vs large caps'],
  ['SPXEW', 'SPX', 'Equal ÷ cap weight', 'equal vs cap weight'], ['MTUM', 'SPX', 'Momentum ÷ market', 'momentum vs market'],
  ['QUAL', 'SPX', 'Quality ÷ market', 'quality vs market'], ['USMV', 'SPX', 'Low volatility ÷ market', 'low-vol vs market'],
];
const STY_SECT = ['XLK', 'XLC', 'XLY', 'XLF', 'XLI', 'XLE', 'XLB', 'XLV', 'XLP', 'XLU', 'VNQ'];
const STY_P = [['1M', t => addMonths(t, -1)], ['3M', t => addMonths(t, -3)], ['YTD', t => Date.UTC(new Date(t).getUTCFullYear(), 0, 1) - 1], ['1Y', t => addMonths(t, -12)]];
function relRet(a, b, back) { const x = cmRet(S[a], back), y = cmRet(S[b], back); return x == null || y == null ? null : ((1 + x / 100) / (1 + y / 100) - 1) * 100; }
function styRead() {   // rule-based one-liner from 3-month relative moves
  const r = Object.fromEntries(STY_PAIRS.filter(p => has(p[0], p[1])).map(p => [p[0] + '/' + p[1], relRet(p[0], p[1], STY_P[1][1])]));
  const sec = id => has(id, 'SPX') ? relRet(id, 'SPX', STY_P[1][1]) : null, out = [], T = 1;
  const def = (r['USMV/SPX'] > T) + (sec('XLP') > T) + (sec('XLU') > T) + (sec('XLV') > T), cyc = (r['RTY/SPX'] > T) + (sec('XLF') > T) + (sec('XLI') > T) + (sec('XLE') > T) + (sec('XLB') > T);
  if (def >= 2 && def > cyc) out.push('defensive leadership: low-vol and defensive sectors beating the index');
  else if (cyc >= 3) out.push('cyclical leadership: small caps and cyclical sectors beating the index');
  if (r['IWF/IWD'] != null) out.push(Math.abs(r['IWF/IWD']) < T ? 'growth and value level' : r['IWF/IWD'] > 0 ? `growth ahead of value by ${fmtNum(r['IWF/IWD'], 1)}%` : `value ahead of growth by ${fmtNum(-r['IWF/IWD'], 1)}%`);
  if (r['SPXEW/SPX'] != null) out.push(r['SPXEW/SPX'] > T ? 'breadth widening (equal weight beating cap weight)' : r['SPXEW/SPX'] < -T ? 'narrow, mega-cap-led market (equal weight lagging)' : 'equal and cap weight level');
  if (r['MTUM/SPX'] != null && Math.abs(r['MTUM/SPX']) > 2 * T) out.push(r['MTUM/SPX'] > 0 ? 'momentum working' : 'momentum unwinding');
  return out.length ? 'Last 3 months: ' + out.join('; ') + '.' : '';
}
function renderStyRatio(c) {
  const list = STY_PAIRS.filter(p => has(p[0], p[1])).map(([a, b, lab], k) => { const r = ratioSeries([a], [b]), p = r ? pts(r, state.from, state.to) : [], b0 = p.length ? p[0][1] : null;
    return { name: lab, data: b0 ? p.map(([t, v]) => [t, v / b0 * 100]) : [], color: col(k) }; }).filter(x => x.data.length);
  if (!list.length) return setEmpty(c, 'Waiting for data (next daily run).');
  drawLines(c, list, { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0), hlines: [{ y: 100 }], endLabels: false });
  setNote(c, `Each line = first ÷ second, = 100 at the start of the range; rising = the first is winning. ${styRead()}`);
  setSource(c, 'Yahoo Finance (iShares IWF, IWD, MTUM, QUAL, USMV; Russell 2000; S&P 500 and equal weight); price returns; calculated');
}
function styTable(c, rows, heads0, note, src) {
  const b = htmlBody(c), tbl = el('table', { class: 'perf watch' }), pos = tok('--pos'), neg = tok('--neg'), SC = [4, 8, 12, 15];
  const heat = (v, sc) => v == null ? '' : `background:${hexA(v > 0 ? pos : neg, Math.min(1, Math.abs(v) / sc) * 0.42)}`;
  const pc = v => v == null ? '–' : sign(v) + fmtNum(Math.abs(v), 1) + '%', heads = [heads0, ...STY_P.map(p => p[0])];
  // click a heading to sort by it (again to reverse); the choice is kept while the page is open. Default: 3 months, best first.
  const srt = c.stySort || (c.stySort = { k: 2, dir: -1 }), thead = el('thead'), tb = el('tbody');
  const draw = () => {
    const k = srt.k, val = r => k === 0 ? null : r.r[k - 1];
    rows.sort((x, y) => k === 0 ? srt.dir * x.name.localeCompare(y.name) : ((val(y) ?? -1e9) - (val(x) ?? -1e9)) * -srt.dir);
    thead.replaceChildren(el('tr', {}, ...heads.map((h, i) => el('th', { class: i === 0 ? 'l' : '', title: 'Click to sort', 'aria-sort': i === k ? (srt.dir > 0 ? 'ascending' : 'descending') : 'none',
      text: h + (i === k ? (srt.dir > 0 ? ' ▲' : ' ▼') : ''),
      onclick: () => { if (srt.k === i) srt.dir = -srt.dir; else { srt.k = i; srt.dir = i === 0 ? 1 : -1; } draw(); } }))));
    tb.replaceChildren(...rows.map(r => el('tr', { class: 'row' }, el('td', { class: 'l', text: r.name }), ...r.r.map((v, i) => el('td', { class: 'heat', style: heat(v, SC[i]), text: pc(v) })))));
    c.csv = [heads, ...rows.map(r => [r.name, ...r.r.map(v => v == null ? '' : v.toFixed(2))])];
  };
  draw(); tbl.append(thead, tb); b.append(el('div', { class: 'table-wrap' }, tbl));
  note = note.replace(/, sorted by 3 months\./, '.') + ' Click a column heading to sort by it; click again to reverse.';
  setNote(c, note); setSource(c, src);
}
function renderStySect(c) {
  if (!has('SPX')) return setEmpty(c, 'Waiting for data.');
  const rows = STY_SECT.filter(id => has(id)).map(id => ({ name: S[id].label.replace(/^US /, ''), r: STY_P.map(([, f]) => relRet(id, 'SPX', f)) }));
  styTable(c, rows, 'Sector', 'Each sector ETF’s price return minus the S&P 500’s (relative, %), sorted by 3 months. Blue = beating the index.', 'Yahoo Finance (SPDR sector ETFs, VNQ, ^GSPC); calculated');
}
function renderStyStyle(c) {
  const rows = STY_PAIRS.filter(p => has(p[0], p[1])).map(([a, b, lab]) => ({ name: lab, r: STY_P.map(([, f]) => relRet(a, b, f)) }));
  if (has('VLUE', 'SPX')) rows.push({ name: 'Value factor ÷ market', r: STY_P.map(([, f]) => relRet('VLUE', 'SPX', f)) });
  styTable(c, rows, 'Style', 'Relative return of the first over the second, %, sorted by 3 months. Positive = the first is winning.', 'Yahoo Finance (iShares style ETFs, ^RUT, ^SPXEW, ^GSPC); calculated');
}
function buildStyles() {
  const g = $('#usGrid');   // US → Sectors & styles
  makeCard(g, { key: 'sty_ratio', title: 'US style leadership', wide: true, defaultRange: '1Y', render: renderStyRatio });
  makeCard(g, { key: 'sty_sect', title: 'Sectors vs the S&P 500', range: false, render: renderStySect });
  makeCard(g, { key: 'sty_style', title: 'Styles: who is winning', range: false, render: renderStyStyle });
  for (const k of ['sty_sect', 'sty_style']) { const r = cards[k].root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
}

function buildBreadth() {
  const panel = $('#tab-markets'), g = el('div', { class: 'grid', id: 'brGrid' });
  const k = el('div', { class: 'kpis', id: 'brKpis' });
  panel.append(k, g);
  makeCard(g, { key: 'br_cross', range: false, title: 'Breadth across markets', render: renderBrCross });
  makeCard(g, { key: 'br_ew', title: 'Equal weight vs the index', defaultRange: 'YTD', render: renderBrEW });
  // one full set per market, on that market's Equities sub-tab
  for (const mk of ['MY', 'SG', 'US']) {
    const pg = $('#' + BR_PAGE[mk] + 'Grid');
    makeCard(pg, { key: 'br_hl_' + mk, title: 'New 52-week highs minus lows', defaultRange: '1Y', render: c => renderBrHL(c, mk) });
    makeCard(pg, { key: 'br_trend_' + mk, title: `${{ MY: 'KLCI', SG: 'STI', US: 'S&P 500' }[mk]} vs stocks in an uptrend`, wide: true, defaultRange: '1Y', render: c => renderBrTrend(c, mk) });
    makeCard(pg, { key: 'br_table_' + mk, range: false, title: 'Leaders and laggards', wide: true, render: c => renderBrTable(c, mk) });
  }
  for (const key of ['br_cross', 'br_table_MY', 'br_table_SG', 'br_table_US']) { const r = cards[key].root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
}

// ------------------------------------------------------------------ CORRELATION
const UNIVERSES = {
  'Core cross-asset': ['SPX', 'SX5E', 'NKY', 'CSI300', 'STI', 'EEM', 'UST10Y', 'REAL10Y', 'DXY', 'GOLD', 'BRENT', 'COPPER', 'BTC', 'HY_OAS'],
  'Global equities': ['SPX', 'NDX', 'SX5E', 'UKX', 'NKY', 'CSI300', 'HSI', 'KOSPI', 'TWSE', 'STI', 'KLCI', 'AS51', 'NIFTY', 'IBOV'],
  'Asia & FX': ['NKY', 'CSI300', 'HSI', 'STI', 'KLCI', 'AS51', 'DXY', 'USDJPY', 'USDCNY', 'USDSGD', 'USDMYR', 'USDKRW', 'AUDUSD', 'UST10Y'],
  'Liquidity & macro': ['NET_LIQ', 'GCB_TOTAL', 'SPX', 'NDX', 'BTC', 'GOLD', 'COPPER', 'UST10Y', 'REAL10Y', 'DXY', 'HY_OAS', 'VIX'],
  'Rates & commodities': ['UST2Y', 'UST10Y', 'REAL10Y', 'JGB10Y', 'EA10Y', 'TLT', 'GOLD', 'SILVER', 'BRENT', 'COPPER', 'NATGAS', 'DXY', 'AUDUSD'],
};
const corrCache = new Map();
function sampled(id, freq) {
  const key = id + '|' + freq;
  if (corrCache.has(key)) return corrCache.get(key);
  const s = S[id]; let out;
  if (freq === 'D') out = { t: s.t, v: s.v };
  else {
    const m = new Map();
    for (let i = 0; i < s.t.length; i++) { const wk = Math.floor((s.t[i] / DAY + 3) / 7); m.set(wk, s.v[i]); }
    const t = [], v = [];
    for (const [wk, val] of m) { t.push((wk * 7 - 3 + 4) * DAY); v.push(val); }   // stamp on Friday
    out = { t, v };
  }
  corrCache.set(key, out); return out;
}
const isLogKind = id => S[id].kind === 'price' && S[id].unit !== 'USD tn';
// bond-return convention: a fall in a yield or spread counts as a positive return (−Δyield), except curve slopes
const flipsSign = id => corrSettings().yields === 'bond' && S[id].kind === 'yield' && !/^CURVE_|_SLOPE|^SOFR_/.test(id);
function pairReturns(a, b, freq) {
  const fa = flipsSign(a), fb = flipsSign(b);
  const key = a + '~' + b + '|' + freq + (fa ? '-a' : '') + (fb ? '-b' : '');
  if (corrCache.has(key)) return corrCache.get(key);
  const A = sampled(a, freq), B = sampled(b, freq);
  const t = [], ra = [], rb = [];
  let i = 0, j = 0, pa = null, pb = null;
  const la = isLogKind(a), lb = isLogKind(b);
  while (i < A.t.length && j < B.t.length) {
    if (A.t[i] < B.t[j]) i++; else if (A.t[i] > B.t[j]) j++;
    else {
      const va = A.v[i], vb = B.v[j];
      if (pa != null) {
        t.push(A.t[i]);
        ra.push(la ? Math.log(va / pa) : fa ? pa - va : va - pa);
        rb.push(lb ? Math.log(vb / pb) : fb ? pb - vb : vb - pb);
      }
      pa = va; pb = vb; i++; j++;
    }
  }
  // prefix sums for O(1) window correlation
  const n = t.length, P = { t, sa: new Float64Array(n + 1), sb: new Float64Array(n + 1), saa: new Float64Array(n + 1), sbb: new Float64Array(n + 1), sab: new Float64Array(n + 1) };
  for (let k = 0; k < n; k++) {
    P.sa[k + 1] = P.sa[k] + ra[k]; P.sb[k + 1] = P.sb[k] + rb[k];
    P.saa[k + 1] = P.saa[k] + ra[k] * ra[k]; P.sbb[k + 1] = P.sbb[k] + rb[k] * rb[k]; P.sab[k + 1] = P.sab[k] + ra[k] * rb[k];
  }
  corrCache.set(key, P); return P;
}
function upperIdx(t, x) { let lo = 0, hi = t.length; while (lo < hi) { const m = (lo + hi) >> 1; if (t[m] <= x) lo = m + 1; else hi = m; } return lo; }
function windowCorr(P, end, months) {
  const hi = upperIdx(P.t, end), lo = upperIdx(P.t, addMonths(end, -months));
  const n = hi - lo; if (n < 8) return { r: null, n };
  const sa = P.sa[hi] - P.sa[lo], sb = P.sb[hi] - P.sb[lo], saa = P.saa[hi] - P.saa[lo], sbb = P.sbb[hi] - P.sbb[lo], sab = P.sab[hi] - P.sab[lo];
  const cov = sab - sa * sb / n, va = saa - sa * sa / n, vb = sbb - sb * sb / n;
  return { r: va > 0 && vb > 0 ? cov / Math.sqrt(va * vb) : null, n };
}
function avgCorr(P, end, months, years = 3) {
  let s = 0, k = 0;
  for (let m = 0; m < years * 12; m++) { const { r } = windowCorr(P, addMonths(end, -m), months); if (r != null) { s += r; k++; } }
  return k >= 12 ? s / k : null;
}
function corrSettings() {
  return { uni: $('#corrUniverse').value, months: +$('#corrWindow').value, freq: $('#corrFreq').value, show: $('#corrShow').value, yields: $('#corrYields').value };
}
function renderCorrMatrix(c) {
  const { uni, months, freq, show } = corrSettings();
  const ids = UNIVERSES[uni].filter(id => has(id));
  if (ids.length < 2) return setEmpty(c, 'Not enough data loaded for this universe yet.');
  const wLab = $('#corrWindow').selectedOptions[0].text;
  c.titleEl.textContent = show === 'now' ? `Correlation matrix: ${uni}` : `Correlation change vs 3Y average: ${uni}`;
  setSource(c, srcOf(ids) + '; correlations calculated');
  c.subEl.textContent = `${freq === 'D' ? 'Daily' : 'Weekly'} returns, ${wLab} window ending ${nice(state.to)}.` + (corrSettings().yields === 'bond' ? ' Yields and spreads as bond returns (a fall in yield = positive), so stocks vs yields reads as stocks vs bonds.' : ' Yields and spreads as changes in level.') + (show === 'chg' ? ' Blue = more positive than usual.' : '');
  const data = [], rows = [['', ...ids]];
  const shifts = [];
  for (let y = 0; y < ids.length; y++) {
    const row = [ids[y]];
    for (let x = 0; x < ids.length; x++) {
      let v = null, n = 0, now = null, avg = null;
      if (x === y) v = show === 'now' ? 1 : 0;
      else {
        const P = pairReturns(ids[y], ids[x], freq);
        ({ r: now, n } = windowCorr(P, state.to, months));
        if (show === 'chg' || x > y) avg = avgCorr(P, state.to, months);
        v = show === 'now' ? now : (now != null && avg != null ? now - avg : null);
        if (x > y && now != null && avg != null) shifts.push({ a: ids[y], b: ids[x], now, avg, d: now - avg });
      }
      data.push([x, y, v == null ? '-' : +v.toFixed(2), n]);
      row.push(v == null ? '' : v.toFixed(2));
    }
    rows.push(row);
  }
  const N = ids.length;
  c.chartEl.style.height = Math.max(320, N * 34 + 90) + 'px';
  const o = baseOpt();
  o.tooltip = { ...o.tooltip, trigger: 'item', formatter: p => {
    const [x, y, v, n] = p.value;
    return `<b style="font-variant-numeric:tabular-nums">${v === '-' ? 'n/a' : (v > 0 ? '+' : '') + v.toFixed(2)}</b> <span style="color:${tok('--ink-2')}">${esc(S[ids[y]].label)} vs ${esc(S[ids[x]].label)}${n ? ` · ${n} obs` : ''}</span>`;
  } };
  o.grid = { left: 8, right: 8, top: 8, bottom: 40, containLabel: true };
  o.xAxis = { type: 'category', data: ids, position: 'top', axisLabel: { color: tok('--ink-2'), fontSize: 11, rotate: 45, interval: 0 }, axisLine: { show: false }, axisTick: { show: false } };
  o.yAxis = { type: 'category', data: ids, inverse: true, axisLabel: { color: tok('--ink-2'), fontSize: 11, interval: 0 }, axisLine: { show: false }, axisTick: { show: false } };
  o.visualMap = { dimension: 2, min: -1, max: 1, calculable: false, orient: 'horizontal', left: 'center', bottom: 0, itemWidth: 10, itemHeight: 160,
    text: ['+1', '−1'], textStyle: { color: tok('--muted'), fontSize: 11 }, inRange: { color: [tok('--neg'), tok('--mid'), tok('--pos')] } };
  o.series = [{ type: 'heatmap', data, label: { show: N <= 16, fontSize: 10, color: tok('--ink'), formatter: p => p.value[2] === '-' ? '' : p.value[2].toFixed(2).replace('-', '−') },
    itemStyle: { borderColor: tok('--surface'), borderWidth: 2, borderRadius: 3 }, emphasis: { itemStyle: { borderColor: tok('--ink'), borderWidth: 1 } } }];
  const ch = inst(c); ch.resize(); ch.setOption(o, true);
  c.csv = rows;
  setNote(c, 'Names: hover a cell for full labels. Diagonal = 1.');
  renderShifts(shifts);
}
function renderShifts(shifts) {
  const c = cards.shifts;
  c.chartEl.hidden = true; c.emptyEl.hidden = true;
  // drawn by the matrix card: share its series list and date once it has finished reading
  c.read = cards.matrix.read; c.used = cards.matrix.used; c.lastRange = cards.matrix.lastRange; setTimeout(() => { try { showAsOf(c); } catch (e) { /* date only */ } }, 0);
  let ul = c.root.querySelector('.shifts'); if (!ul) { ul = el('ul', { class: 'shifts' }); c.root.insertBefore(ul, c.noteEl); }
  ul.replaceChildren();
  shifts.sort((p, q) => Math.abs(q.d) - Math.abs(p.d)).slice(0, 10).forEach(s => {
    ul.append(el('li', { title: 'Click to chart the rolling correlation', onclick: () => { state.corrA = s.a; state.corrB = s.b; setSub('correlation', 1); } },
      el('span', { text: `${S[s.a].label} vs ${S[s.b].label}` }),
      el('span', { class: 'num', text: `${fmtCorr(s.now)} now · ${fmtCorr(s.avg)} avg` }),
      el('b', { class: 'num', text: (s.d > 0 ? '+' : '−') + Math.abs(s.d).toFixed(2) })));
  });
  if (!shifts.length) ul.append(el('li', { text: 'Not enough history for this window.' }));
  c.csv = [['Pair', 'Now', '3Y avg', 'Change'], ...shifts.map(s => [`${s.a} vs ${s.b}`, s.now.toFixed(2), s.avg.toFixed(2), s.d.toFixed(2)])];
  setNote(c, 'Relationships that have moved furthest from their 3-year norm. Breakdowns like these are where relative-value and hedging ideas often start.');
}
const fmtCorr = v => (v < 0 ? '−' : '+') + Math.abs(v).toFixed(2);
function allIdsSorted() { return Object.keys(S).filter(id => S[id].t.length > 30 && !/^FX_/.test(id) && !S[id].aux).sort((a, b) => S[a].label.localeCompare(S[b].label)); }
function syncPairSelects() {
  const c = cards.pair;
  for (const [sel, key] of [[c.selA, 'corrA'], [c.selB, 'corrB']]) {
    const ids = allIdsSorted();
    if (sel.options.length !== ids.length) { sel.replaceChildren(...ids.map(id => el('option', { value: id, text: S[id].label }))); }
    sel.value = has(state[key]) ? state[key] : ids[0];
    state[key] = sel.value;
  }
}
function renderPair(c) {
  syncPairSelects();
  const { months, freq } = corrSettings();
  const a = state.corrA, b = state.corrB;
  if (!has(a, b) || a === b) return setEmpty(c, 'Pick two different series.');
  const P = pairReturns(a, b, freq);
  const lo = upperIdx(P.t, state.from - 1), hi = upperIdx(P.t, state.to);
  const data = [];
  for (let k = lo; k < hi; k++) { const { r } = windowCorr(P, P.t[k], months); if (r != null) data.push([P.t[k], r]); }
  const wLab = $('#corrWindow').selectedOptions[0].text;
  c.titleEl.textContent = `Rolling correlation: ${S[a].label} vs ${S[b].label}`;
  setSource(c, srcOf([a, b]) + '; correlation calculated');
  c.subEl.textContent = `${wLab} rolling window, ${freq === 'D' ? 'daily' : 'weekly'} returns. Window, frequency and universe are set above.`;
  if (!data.length) return setEmpty(c, 'Not enough overlapping history in this range.');
  const mean = data.reduce((s, p) => s + p[1], 0) / data.length;
  drawLines(c, [{ name: `${S[a].label} vs ${S[b].label}`, data }], { fmt: v => fmtCorr(v), axisFmt: v => v.toFixed(1), zero: true, yExtra: { min: -1, max: 1, scale: false }, endLabels: false });
  inst(c).setOption({ series: [{ markLine: { silent: true, symbol: 'none', data: [{ yAxis: 0, lineStyle: { color: tok('--axis'), type: 'solid' }, label: { show: false } },
    { yAxis: +mean.toFixed(3), lineStyle: { color: tok('--muted'), type: 'dashed' }, label: { formatter: `avg ${fmtCorr(mean)}`, color: tok('--muted'), position: 'insideEndTop', fontSize: 11 } }] } }] });
  let hint = '';
  const yieldish = id => S[id].kind === 'yield' && !/^CURVE_/.test(id), eq = id => S[id].kind === 'price' && S[id].group && S[id].group.startsWith('Equities');
  if ((yieldish(a) && eq(b)) || (yieldish(b) && eq(a))) {
    hint = flipsSign(a) || flipsSign(b)
      ? ' Read as stocks vs bonds (bond return = fall in yield). Positive: they gain and lose together, so bonds do not diversify equities (as in 2022). Negative: bonds rally when stocks fall, so they hedge.'
      : ' Read as stocks vs yield changes. Positive: stocks and yields rise together, so bonds rally when stocks fall (they hedge). Negative: stocks fall as yields rise, as in 2022.';
  }
  const conv = [a, b].filter(flipsSign);
  if (conv.length) c.subEl.textContent += ` ${conv.map(id => S[id].label).join(' and ')} shown as bond return (−Δyield).`;
  setNote(c, `Latest ${fmtCorr(data[data.length - 1][1])}, range average ${fmtCorr(mean)}.` + hint);
}
// ---- lead-lag finder: monthly, does series A move before series B?
// [leader, mode, follower, mode, why]; modes: level, yoy (% change on a year), chg (change on a year, points)
const LL_PAIRS = [
  ['LEI_6M', 'level', 'REG_GM', 'level', 'US leading index → growth momentum'],
  ['M2_YOY', 'level', 'LH_SPX', 'yoy', 'Money growth → US equities'],
  ['NET_LIQ', 'yoy', 'SPX', 'yoy', 'Fed net liquidity → US equities'],
  ['CURVE_3m10y_LONG', 'level', 'UNRATE', 'chg', 'Yield curve → unemployment (inverse)'],
  ['SLOOS_CI', 'level', 'UNRATE', 'chg', 'Bank lending standards → unemployment'],
  ['BAA_10Y', 'level', 'RZG_PAYEMS', 'level', 'Credit spreads → payroll growth (inverse)'],
  ['BRENT', 'yoy', 'CPI_YOY', 'level', 'Oil → US inflation'],
  ['CLI_USA', 'level', 'RZG_INDPRO', 'level', 'OECD US leading indicator → industrial production'],
  ['CLI_CHN', 'level', 'COPPER', 'yoy', 'China leading indicator → copper'],
  ['SMH', 'yoy', 'KR_EXP_YOY', 'level', 'Semiconductor stocks → Korea exports'],
  ['KR_EXP_YOY', 'level', 'MY_EXPORTS_YOY', 'level', 'Korea exports → Malaysia exports'],
  ['KR_EXP_YOY', 'level', 'SG_NODX_YOY', 'level', 'Korea exports → Singapore NODX'],
  ['MY_LEADING', 'yoy', 'MY_COINCIDENT', 'yoy', 'Malaysia leading → coincident index'],
  ['KLCI', 'yoy', 'MY_COINCIDENT', 'yoy', 'KLCI → Malaysia coincident index'],
  ['MY_LEADING', 'yoy', 'MY_IPI_YOY', 'level', 'Malaysia leading index → industrial production'],
  ['DXY', 'yoy', 'EEM', 'yoy', 'US dollar → EM equities (inverse)'],
  ['REAL10Y', 'chg', 'GOLD', 'yoy', 'Real yields → gold (inverse)'],
  ['CN_EXP_YOY', 'level', 'MY_EXPORTS_YOY', 'level', 'China exports → Malaysia exports'],
  ['PALM', 'yoy', 'MY_PLANT', 'yoy', 'Palm oil → Malaysian plantation stocks'],
  ['KR_CHIP_EXP', 'yoy', 'KOSPI', 'yoy', 'Korea chip exports → KOSPI'],
  ['KR_CHIP_EXP', 'yoy', 'SOX', 'yoy', 'Korea chip exports → SOX (chip stocks)'],
  ['HYNIX', 'yoy', 'JP_MEM_IMP', 'yoy', 'SK hynix shares → memory chip prices'],   // Design plan 8
  ['SIL_MINERS', 'yoy', 'SOX', 'yoy', 'Silver miners → chip stocks (SOX)'],   // Design plan 9
  ['BAA_10Y', 'level', 'LH_SPX', 'yoy', 'Credit spreads (Baa − 10Y) → S&P 500 (inverse)'],
  ['ISM_PMI', 'level', 'IPMAN', 'yoy', 'ISM manufacturing → factory output'],
  ['ISM_PMI', 'level', 'SRVPRD', 'yoy', 'ISM manufacturing → services payrolls'],
  ['BCI_USA', 'level', 'MY_EXPORTS_YOY', 'level', 'US business confidence (ISM-based) → Malaysia exports'],
  ['BCI_USA', 'level', 'BCI_EA20', 'level', 'US → euro-area business confidence'],
  ['BCI_CHN', 'level', 'BCI_USA', 'level', 'China → US business confidence'],
  ['BCI_USA', 'level', 'SG_NODX_YOY', 'level', 'US business confidence → Singapore NODX'],
  ['LH_SPX', 'yoy', 'BCI_USA', 'level', 'S&P 500 → US business confidence (the market leads)'],
  ['IRONORE', 'yoy', 'AUDUSD', 'yoy', 'Iron ore → Australian dollar'],
  ['CLI_KOR', 'chg6', 'TWSE', 'yoy', 'Korea leading index → Taiwan equities'],
  ['CLI_KOR', 'chg6', 'KOSPI', 'yoy', 'Korea leading index → KOSPI'],
  ['CLI_IDN', 'chg6', 'JCI', 'yoy', 'Indonesia leading index → Jakarta Composite'],
  ['CLI_IND', 'chg6', 'NIFTY', 'yoy', 'India leading index → Nifty 50'],
  ['BRENT', 'yoy', 'IN_10Y', 'chg', 'Oil → India 10Y yield'],
  ['BRENT', 'yoy', 'KR_CPI_YOY', 'level', 'Oil → Korea inflation'],
  ['DXY', 'yoy', 'KR_EXP_YOY', 'level', 'US dollar → Korea exports (inverse)'],
  ['CLI_KOR', 'chg6', 'TW_EXP_YOY', 'level', 'Korea leading index → Taiwan exports'],
  ['BCI_USA', 'chg6', 'TWSE', 'yoy', 'US business confidence → Taiwan equities (no share prices inside)'],
  ['TWSE', 'yoy', 'TW_EXP_YOY', 'level', 'Taiwan equities → Taiwan exports (the market leads)'],
  ['TW_ORDERS_YOY', 'level', 'MY_EXPORTS_YOY', 'level', 'Taiwan export orders → Malaysia exports'],
  ['TW_M1B_M2', 'chg6', 'TWSE', 'yoy', 'Taiwan M1B − M2 gap → Taiwan equities'],
];
const llCache = new Map();
const llMode = id => S[id].kind === 'price' ? 'yoy' : S[id].kind === 'yield' ? 'chg' : 'level';
// Design plan 7 (owner's approval, 27 Nov 2026): a mode may start with "ma3:" (ma3:level, ma3:chg6, ma3:yoy, ma3:chg12): the
// monthly figures are first replaced by their trailing 3-month average (this month and the two before; all three needed),
// then the rest of the mode applies. For series published to one decimal, whose single months are mostly rounding.
function llBase(mode) { return String(mode).replace(/^ma3:/, ''); }
// Design plan 15, C0: a missing month is carried forward (for at most 3 months) only inside a stretch that is not monthly, i.e.
// when the two readings before it are two months or more apart (quarterly data; for a series' first reading, the gap to the
// next one). In a monthly stretch a month never published stays empty (US CPI, October 2025), so no test or chart invents it.
function llSeries(id, mode) {   // Map(month start -> value)
  const key = id + '|' + mode; if (llCache.has(key)) return llCache.get(key);
  const sm = /^ma3:/.test(mode); mode = llBase(mode);
  const me = monthEnds(S[id]), ks = [...me.keys()].sort((a, b) => a - b);
  let raw = new Map();
  if (ks.length) {
    const mdiff = (a, b) => { const x = new Date(a), y = new Date(b); return (y.getUTCFullYear() - x.getUTCFullYear()) * 12 + y.getUTCMonth() - x.getUTCMonth(); };
    let last = null, i = -1, gap = 9, fill = false;
    for (let t = ks[0]; t <= ks[ks.length - 1]; t = addMonths(t, 1)) {
      if (me.has(t)) { last = me.get(t); i++; gap = 0; raw.set(t, last); fill = (i > 0 ? mdiff(ks[i - 1], ks[i]) : i + 1 < ks.length ? mdiff(ks[i], ks[i + 1]) : 1) >= 2; }
      else { gap++; if (last != null && gap <= 3 && fill) raw.set(t, last); }
    }
  }
  if (sm) { const r3 = new Map(); for (const [t, v] of raw) { const a = raw.get(addMonths(t, -1)), b = raw.get(addMonths(t, -2)); if (a != null && b != null) r3.set(t, (v + a + b) / 3); } raw = r3; }
  let out = raw;
  if (mode !== 'level') { const lag = mode === 'chg6' ? 6 : 12; out = new Map(); for (const [t, v] of raw) { const p = raw.get(addMonths(t, -lag)); if (p != null && (mode !== 'yoy' || p !== 0)) out.set(t, mode === 'yoy' ? (v / p - 1) * 100 : v - p); } }
  llCache.set(key, out); return out;
}
function llScan(a, ma, b, mb, max = 24) {   // correlation of A(t) with B(t+k), k = -max..max; k > 0 means A leads
  const A = llSeries(a, ma), B = llSeries(b, mb), res = [];
  for (let k = -max; k <= max; k++) { const x = [], y = [];
    for (const [t, v] of A) { const w = B.get(addMonths(t, k)); if (w != null) { x.push(v); y.push(w); } }
    res.push({ k, r: x.length >= 36 ? pearson(x, y) : null, n: x.length }); }
  const ok = res.filter(z => z.r != null);
  if (!ok.length) return null;
  const best = ok.reduce((m, z) => Math.abs(z.r) > Math.abs(m.r) ? z : m), zero = res.find(z => z.k === 0);
  return { res, best, zero };
}
const llLabel = (id, m) => { const mode = llBase(m); return S[id].label + (/^ma3:/.test(m) ? ' (3M average)' : '') + (mode === 'yoy' ? ', YoY %' : mode === 'chg' ? ', 12m change' : mode === 'chg6' ? ', 6m change' : ''); };
const llFmt = m => { const mode = llBase(m); return v => (mode === 'level' ? '' : sign(v)) + fmtNum(mode === 'level' ? v : Math.abs(v), Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2) + (mode === 'yoy' ? '%' : mode === 'chg' || mode === 'chg6' ? ' pts' : ''); };
state.ll = { a: 'LEI_6M', ma: 'level', b: 'REG_GM', mb: 'level', lag: 'best' };
function llNow() { const L = state.ll; if (!has(L.a, L.b) || L.a === L.b) return null; const sc = llScan(L.a, L.ma, L.b, L.mb); if (!sc) return null;
  return { sc, k: L.lag === 'best' ? sc.best.k : +L.lag }; }
function renderLLChart(c) {
  // the toggle's own key (state.llLagSeg) is applied when it changes, so a press of its buttons and a change made through the key draw
  // the same; a click on the bar chart or a table row sets state.ll.lag directly and is kept until the toggle changes again
  if (state.llLagSeg !== state.llLagSeen) { state.llLagSeen = state.llLagSeg; if (state.llLagSeg != null) { state.ll.lag = state.llLagSeg === '0' ? '0' : 'best'; syncLLSeg(); } }
  const L = state.ll;
  for (const [sel, key] of [[c.selA, 'a'], [c.selB, 'b']]) { const ids = allIdsSorted().filter(id => S[id].group !== 'Tickers' || id === L[key]);
    if (sel.options.length !== ids.length) sel.replaceChildren(...ids.map(id => el('option', { value: id, text: S[id].label }))); sel.value = L[key]; }
  const now = llNow(), bb = [...c.root.querySelectorAll('.card-tools .seg button')].find(b => b.textContent === 'Best lead');
  if (bb) bb.title = !now || now.sc.best.k === 0 ? 'No lead found' : `Draw the first series at its best shift (${now.sc.best.k > 0 ? '+' : '−'}${Math.abs(now.sc.best.k)} months)`;   // as on the other lead cards
  if (!now) return setEmpty(c, 'Pick two different series with at least three years of overlapping monthly history.');
  const { sc, k } = now, A = llSeries(L.a, L.ma), B = llSeries(L.b, L.mb);
  const da = [...A].map(([t, v]) => [addMonths(t, k), v]).filter(p => p[0] >= state.from && p[0] <= addMonths(state.to, Math.max(k, 0))), db = [...B].filter(p => p[0] >= state.from && p[0] <= state.to);
  const xmax = Math.max(state.to, da.length ? da[da.length - 1][0] : 0);
  drawPair(c, { name: llLabel(L.a, L.ma) + (k ? ` · moved ${k > 0 ? 'forward' : 'back'} ${Math.abs(k)}m` : ''), data: da }, { name: llLabel(L.b, L.mb), data: db },
    { fmtA: llFmt(L.ma), fmtB: llFmt(L.mb), axisA: v => fmtNum(v, Math.abs(v) < 10 ? 1 : 0), axisB: v => fmtNum(v, Math.abs(v) < 10 ? 1 : 0) });
  if (xmax > state.to) c.inst.setOption({ xAxis: c.pairMode === 'stack' ? [{ max: xmax }, { max: xmax }] : { max: xmax } });
  const at = sc.res.find(z => z.k === k);
  c.subEl.textContent = k === 0 ? 'Both series as measured, monthly.' : k > 0 ? `First series drawn ${k} months later than measured, so its turns line up with the second. The stretch past today is what it hints for the next ${k} months.` : `The second series tends to move first: the first is drawn ${-k} months earlier.`;
  setNote(c, `Correlation at this shift: ${at && at.r != null ? fmtCorr(at.r) : 'n/a'} (${at ? at.n : 0} months, full history); as measured: ${sc.zero && sc.zero.r != null ? fmtCorr(sc.zero.r) : 'n/a'}. Strongest link at ${sc.best.k === 0 ? 'no lead' : sc.best.k > 0 ? `a ${sc.best.k}-month lead` : `a ${-sc.best.k}-month lag (the second series leads)`}: ${fmtCorr(sc.best.r)}.` + (sc.best.r < 0 ? ' Negative = they move in opposite directions.' : ''));
  setSource(c, srcOf([L.a, L.b]) + '; monthly transforms and correlations calculated');
}
function renderLLBars(c) {
  const now = llNow(); if (!now) return setEmpty(c, 'Pick two series.');
  const { sc, k } = now, o = baseOpt(); o.legend.show = false; o.grid.top = 14;
  o.xAxis = { type: 'category', data: sc.res.map(z => z.k), name: '← second leads · months · first leads →', nameLocation: 'middle', nameGap: 26, nameTextStyle: { color: tok('--muted'), fontSize: 11 },
    axisLabel: { color: tok('--muted'), fontSize: 11 }, axisLine: { lineStyle: { color: tok('--axis') } }, axisTick: { show: false } };
  o.grid.bottom = 26;
  o.yAxis = valAxis(v => v.toFixed(1), { min: -1, max: 1, scale: false });
  o.tooltip = { ...o.tooltip, trigger: 'item', formatter: p => { const z = sc.res[p.dataIndex]; return `<b>${z.r == null ? 'n/a' : fmtCorr(z.r)}</b> ${z.k === 0 ? 'same month' : z.k > 0 ? `first leads by ${z.k}m` : `second leads by ${-z.k}m`} · ${z.n} months`; } };
  o.series = [{ type: 'bar', barWidth: '70%', data: sc.res.map(z => ({ value: z.r == null ? 0 : +z.r.toFixed(3), itemStyle: { color: z.k === k ? tok('--brand-red') : hexA(tok('--s1'), z.k === sc.best.k ? 0.9 : 0.45), borderRadius: 2 } })) }];
  const ch = inst(c); ch.setOption(o, true);
  ch.off('click'); ch.on('click', p => { state.ll.lag = String(sc.res[p.dataIndex].k); syncLLSeg(); cards.ll_chart.render(); c.render(); });
  c.csv = [['Lead of first series (months)', 'Correlation', 'Months'], ...sc.res.map(z => [z.k, z.r == null ? '' : z.r.toFixed(3), z.n])];
  setNote(c, 'Correlation when the first series is shifted by each number of months, over the full shared history. Red = the shift shown in the chart; click any bar to use it. A peak to the right of 0 means the first series tends to move first.');
  setSource(c, 'Calculated from the two series (monthly)');
}
function syncLLSeg() { state.llLagSeg = state.llLagSeen = state.ll.lag === '0' || state.ll.lag === 'best' ? state.ll.lag : 'k' + state.ll.lag; const c = cards.ll_chart; c.root.querySelectorAll('.card-tools .seg button').forEach(b => b.classList.toggle('on', (b.textContent === 'As measured' && state.ll.lag === '0') || (b.textContent === 'Best lead' && state.ll.lag === 'best'))); }
// show the first n rows of a long, ranked table; the rest behind "Show all" (remembered for this visit)
const capOpen = new Set();
function capRows(tb, key, n = 12) {
  const rows = [...tb.querySelectorAll(':scope > tr.row')];
  if (rows.length <= n + 2 || capOpen.has(key)) return;
  const sel = rows.findIndex(r => r.classList.contains('sel'));
  rows.forEach((r, i) => { if (i >= n && i !== sel) r.hidden = true; });
  const cols = (tb.closest('table').querySelector('thead tr') || { children: [1] }).children.length;
  const more = el('tr', { class: 'grp cap-row' }, el('td', { colspan: cols }, el('button', { type: 'button', class: 'ghost more-btn', text: `Show all ${rows.length}`,
    onclick: () => { capOpen.add(key); rows.forEach(r => { r.hidden = false; }); more.remove(); } })));
  tb.append(more);
}
function renderLLTable(c) {
  const b = htmlBody(c), rows = LL_PAIRS.filter(p => has(p[0], p[2])).map(p => ({ p, sc: llScan(p[0], p[1], p[2], p[3]) })).filter(r => r.sc)
    .sort((x, y) => Math.abs(y.sc.best.r) - Math.abs(x.sc.best.r));
  setSource(c, srcOf([...new Set(rows.flatMap(r => [r.p[0], r.p[2]]))]) + '; calculated');
  const tbl = el('table', { class: 'perf watch' }), heads = ['Relationship', 'First series', 'Second series', 'As measured', 'Best shift', 'Correlation there', 'Months'];
  tbl.append(el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i < 3 ? 'l' : '' })))));
  const tb = el('tbody'), L = state.ll;
  for (const { p, sc } of rows) { const k = sc.best.k;
    tb.append(el('tr', { class: 'row' + (L.a === p[0] && L.b === p[2] ? ' sel' : ''), onclick: () => { state.ll = { a: p[0], ma: p[1], b: p[2], mb: p[3], lag: 'best' }; syncLLSeg(); renderCorrelation(); cards.ll_chart.root.scrollIntoView({ behavior: 'smooth', block: 'center' }); } },
      el('td', { class: 'l', text: p[4] }), el('td', { class: 'l nm', text: llLabel(p[0], p[1]) }), el('td', { class: 'l nm', text: llLabel(p[2], p[3]) }),
      el('td', { text: sc.zero.r == null ? '–' : fmtCorr(sc.zero.r) }),
      el('td', { text: k === 0 ? 'none' : k > 0 ? `first leads ${k}m` : `second leads ${-k}m` }),
      el('td', { class: 'heat', style: `background:${hexA(tok(sc.best.r >= 0 ? '--pos' : '--neg'), Math.min(1, Math.abs(sc.best.r)) * 0.42)}`, text: fmtCorr(sc.best.r) }), el('td', { text: String(sc.best.n) }))); }
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl));
  capRows(tb, 'll_table');
  c.csv = [heads, ...rows.map(({ p, sc }) => [p[4], llLabel(p[0], p[1]), llLabel(p[2], p[3]), sc.zero.r == null ? '' : sc.zero.r.toFixed(2), sc.best.k, sc.best.r.toFixed(2), sc.best.n])];
  setNote(c, 'Well-known lead-lag relationships, tested on this dashboard’s own monthly data over each pair’s full shared history, strongest first. Click a row to chart it at its best shift. Caution: searching 49 shifts always finds a “best” one, short histories overstate links, and a past lead is a tendency, not a forecast.');
}
function buildLeadLag() {
  const g = $('#tab-correlation .grid');
  const c = makeCard(g, { key: 'll_chart', title: 'Lead-lag chart', defaultRange: '10Y', seg: { key: 'llLagSeg', options: [['0', 'As measured'], ['best', 'Best lead']], onchange: null }, render: renderLLChart });
  c.root.querySelectorAll('.card-tools .seg button').forEach(btn => btn.addEventListener('click', () => { state.ll.lag = btn.textContent === 'As measured' ? '0' : 'best'; syncLLSeg(); cards.ll_chart.render(); cards.ll_bars.render(); }));
  c.selA = el('select', { 'aria-label': 'First series (possible leader)' }); c.selB = el('select', { 'aria-label': 'Second series' });
  const pick = (sel, key, mk) => sel.addEventListener('change', () => { state.ll[key] = sel.value; state.ll[mk] = llMode(sel.value); state.ll.lag = 'best'; syncLLSeg(); renderCorrelation(); });
  pick(c.selA, 'a', 'ma'); pick(c.selB, 'b', 'mb');
  c.root.querySelector('.card-head').after(el('div', { class: 'pairsel' }, c.selA, el('span', { class: 'muted', text: 'leads?' }), c.selB));
  makeCard(g, { key: 'll_bars', range: false, title: 'Correlation at each shift', render: renderLLBars });
  makeCard(g, { key: 'll_table', range: false, title: 'Lead-lag relationships worth knowing', wide: true, render: renderLLTable });
  const r = cards.ll_table.root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true;
  syncLLSeg();
}
// ------------------------------------------------------------------ SEASONALITY and SENSITIVITIES (WP28)
const SEA_ASSETS = [['SPX', 'S&P 500'], ['KLCI', 'FBM KLCI'], ['STI', 'Straits Times'], ['AAXJ', 'Asia ex-Japan'], ['HSI', 'Hang Seng'], ['NKY', 'Nikkei 225'], ['KOSPI', 'KOSPI'],
  ['TWSE', 'Taiwan Weighted'], ['SX5E', 'Euro Stoxx 50'], ['GOLD', 'Gold'], ['BRENT', 'Brent'], ['COPPER', 'Copper'], ['USDMYR', 'USD/MYR'], ['DXY', 'US dollar index'], ['BTC', 'Bitcoin']];
state.seaAsset = 'KLCI';
const seaCache = new Map();
function seaStats(id, years = 20) {   // month-end returns by calendar month over the last `years` full years
  const key = id + '|' + years; if (seaCache.has(key)) return seaCache.get(key);
  if (!has(id)) return null;
  const s = S[id], me = []; let last = null;
  for (let i = 0; i < s.t.length; i++) { const d = new Date(s.t[i]), k = d.getUTCFullYear() * 12 + d.getUTCMonth(); if (last && last.k !== k) me.push(last); last = { k, v: s.v[i], t: s.t[i] }; }
  const curK = last ? last.k : 0, from = curK - years * 12, by = Array.from({ length: 12 }, () => []);
  for (let i = 1; i < me.length; i++) { if (me[i].k < from || me[i].k - me[i - 1].k !== 1) continue; by[me[i].k % 12].push((me[i].v / me[i - 1].v - 1) * 100); }
  const out = by.map(r => ({ n: r.length, avg: r.length ? r.reduce((a, x) => a + x, 0) / r.length : null, med: r.length ? r.slice().sort((a, b) => a - b)[Math.floor(r.length / 2)] : null, hit: r.length ? r.filter(x => x > 0).length / r.length * 100 : null }));
  out.me = me; seaCache.set(key, out); return out;
}
function renderSeaChart(c) {
  const id = state.seaAsset, st = seaStats(id); if (!st) return setEmpty(c, 'Waiting for data.');
  const name = (SEA_ASSETS.find(x => x[0] === id) || [, id])[1], cur = new Date(state.latest).getUTCMonth();
  const o = baseOpt(); o.grid.top = 20; o.legend.show = false;
  o.xAxis = { type: 'category', data: MONTHS, axisLabel: { color: tok('--ink-2') }, axisTick: { show: false } };
  o.yAxis = valAxis(v => fmtNum(v, 1) + '%');
  o.tooltip = { ...o.tooltip, trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: ps => { const i = ps[0].dataIndex, x = st[i]; return `${MONTHS[i]}: average ${pctF1(x.avg)}, median ${pctF1(x.med)}, up ${fmtNum(x.hit, 0)}% of ${x.n} years`; } };
  o.series = [{ type: 'bar', data: st.map((x, i) => ({ value: x.avg == null ? null : +x.avg.toFixed(2), itemStyle: { color: x.avg >= 0 ? tok('--pos') : tok('--neg'), opacity: i === cur || i === (cur + 1) % 12 ? 1 : 0.55 } })),
    label: { show: true, position: 'top', fontSize: 10, color: tok('--muted'), formatter: p => st[p.dataIndex].hit == null ? '' : fmtNum(st[p.dataIndex].hit, 0) + '%' } }];
  inst(c).setOption(o, true);
  const n = Math.max(...st.map(x => x.n));
  setNote(c, `${name}: average return in each calendar month over the last ${n} years (labels = share of years it rose); this month and next are shaded darker. Seasonality is weak evidence on its own: with ${n} years per month, one big year moves the average a lot, so compare the average with the hit rate.`);
  setSource(c, srcOf([id]) + '; calculated');
}
function renderSeaPath(c) {
  const id = state.seaAsset, st = seaStats(id); if (!st) return setEmpty(c, 'Waiting for data.');
  const name = (SEA_ASSETS.find(x => x[0] === id) || [, id])[1], yr = new Date(state.latest).getUTCFullYear();
  const avgPath = [0]; st.forEach(x => avgPath.push((1 + avgPath[avgPath.length - 1] / 100) * (1 + (x.avg || 0) / 100) * 100 - 100));
  const s = S[id], base = asOf(s, Date.UTC(yr - 1, 11, 31)), thisYr = [];
  if (base) for (let m = 0; m < 12; m++) { const t = Date.UTC(yr, m + 1, 0); if (t > state.latest + 31 * DAY) break; const a = asOf(s, Math.min(t, state.latest)); if (a) thisYr.push([m + 1, (a.v / base.v - 1) * 100]); }
  const o = baseOpt(); o.legend.show = true; o.grid.top = 34;
  o.xAxis = { type: 'category', data: ['Start', ...MONTHS], axisLabel: { color: tok('--ink-2') }, axisTick: { show: false } };
  o.yAxis = valAxis(v => fmtNum(v, 0) + '%'); o.tooltip = { ...o.tooltip, trigger: 'axis', valueFormatter: v => v == null ? '–' : pctF1(v) };
  o.series = [{ name: 'Average year', type: 'line', data: avgPath.map(v => +v.toFixed(2)), lineStyle: { type: 'dashed', width: 2, color: tok('--muted') }, itemStyle: { color: tok('--muted') }, showSymbol: false },
    { name: String(yr), type: 'line', data: [0, ...Array.from({ length: 12 }, (_, m) => { const x = thisYr.find(p => p[0] === m + 1); return x ? +x[1].toFixed(2) : null; })], lineStyle: { width: 2.5, color: col(0) }, itemStyle: { color: col(0) } }];
  inst(c).setOption(o, true);
  setNote(c, `${name} this year against the average year (the monthly averages compounded). Month-end values; the latest month is to ${nice(state.latest)}.`);
  setSource(c, srcOf([id]) + '; calculated');
}
function renderSeaTable(c) {
  const b = htmlBody(c), m = new Date(state.latest).getUTCMonth(), m2 = (m + 1) % 12;
  const heads = ['Asset', `${MONTHS[m]} avg`, `${MONTHS[m]} up`, `${MONTHS[m2]} avg`, `${MONTHS[m2]} up`];
  const tbl = el('table', { class: 'perf asset-table' }); tbl.append(el('thead', {}, el('tr', {}, ...heads.map(h => el('th', { text: h })))));
  const tb = el('tbody'), csv = [heads];
  const rows = SEA_ASSETS.map(([id, n]) => ({ id, n, st: seaStats(id) })).filter(r => r.st).sort((p, q) => (q.st[m].avg ?? -99) - (p.st[m].avg ?? -99));
  const cell = (v, f, good) => el('td', { class: 'num ' + (v == null ? '' : good(v) ? 'up' : 'dn'), text: v == null ? '–' : f(v) });
  for (const r of rows) { const a = r.st[m], b2 = r.st[m2];
    tb.append(el('tr', { class: 'row', style: 'cursor:pointer', title: `${a.n} years. Click to chart.`, onclick: () => { state.seaAsset = r.id; renderSeasonality(); } },
      el('td', { text: r.n }), cell(a.avg, pctF1, v => v > 0), cell(a.hit, v => fmtNum(v, 0) + '%', v => v > 50), cell(b2.avg, pctF1, v => v > 0), cell(b2.hit, v => fmtNum(v, 0) + '%', v => v > 50)));
    csv.push([r.n, a.avg, a.hit, b2.avg, b2.hit]); }
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl)); c.csv = csv;
  setNote(c, `This month and next across assets, over the last 20 years (shorter where history is shorter: Bitcoin, Brent). Sorted by this month’s average. Click a row to chart it. USD/MYR up = ringgit weaker.`);
  setSource(c, 'Yahoo Finance; calculated');
}
function renderSeasonality() { ['sea_chart', 'sea_path', 'sea_table'].forEach(k => cards[k] && cards[k].render()); }
function buildSeasonality() {
  const g = el('div', { class: 'grid', id: 'seaGrid' }); $('#tab-markets').append(g);
  makeCard(g, { key: 'sea_chart', title: 'Returns by calendar month', range: false, seg: { key: 'seaAsset', select: true, label: 'Asset', options: SEA_ASSETS, onchange: () => renderSeasonality() }, render: renderSeaChart });
  makeCard(g, { key: 'sea_path', title: 'This year vs the average year', range: false, render: renderSeaPath });
  makeCard(g, { key: 'sea_table', title: 'This month and next', wide: true, range: false, render: renderSeaTable });
  const r = cards.sea_table.root; r.querySelector('[title^="Focus"]').hidden = true; const d = r.querySelector('[title^="Download chart as"]'); if (d) d.hidden = true;
}
// sensitivities: 2-year weekly betas
const SENS_ASSETS = ['KLCI', 'STI', 'AAXJ', 'HSI', 'CSI300', 'KOSPI', 'TWSE', 'NIFTY', 'NKY', 'SX5E', 'EEM', 'GOLD', 'COPPER', 'USDMYR', 'TLT', 'HYG'];
const SENS_F = [['SPX', 'S&P 500 +1%', 'ret'], ['UST10Y', 'UST 10Y +10bp', 'bp'], ['DXY', 'Dollar +1%', 'ret'], ['BRENT', 'Brent +1%', 'ret']];
function wkSeries(id, weeks) { const s = S[id], out = new Map(), end = lastFriday(state.latest); for (let k = weeks; k >= 0; k--) { const t = end - k * 7 * DAY, a = asOf(s, t); if (a && t - a.t < 6 * DAY) out.set(k, a.v); } return out; }
function betaOf(y, x, kind, lo, hi) {   // weekly changes over weeks lo..hi ago
  const xs = [], ys = [];
  for (let k = hi; k > lo; k--) { const y1 = y.get(k - 1), y0 = y.get(k), x1 = x.get(k - 1), x0 = x.get(k); if ([y1, y0, x1, x0].some(v => v == null) || !y0 || !x0) continue;
    ys.push((y1 / y0 - 1) * 100); xs.push(kind === 'bp' ? (x1 - x0) * 10 : (x1 / x0 - 1) * 100); }   // bp: per 10bp
  if (xs.length < 30) return null; const mx = xs.reduce((a, v) => a + v, 0) / xs.length, my = ys.reduce((a, v) => a + v, 0) / ys.length;
  let sxy = 0, sxx = 0; for (let i = 0; i < xs.length; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; } return sxx ? sxy / sxx : null;
}
function renderSens(c) {
  const b = htmlBody(c), W = 104, heads = ['Asset', ...SENS_F.map(f => f[1])];
  const tbl = el('table', { class: 'perf asset-table' }); tbl.append(el('thead', {}, el('tr', {}, ...heads.map(h => el('th', { text: h })))));
  const tb = el('tbody'), csv = [heads], F = SENS_F.filter(([id]) => has(id)).map(f => [...f, wkSeries(f[0], W)]);
  for (const id of SENS_ASSETS.filter(x => has(x))) { const y = wkSeries(id, W), tr = el('tr', { class: 'row' }, el('td', { text: S[id].short || S[id].label })), row = [S[id].label];
    for (const [fid, lab, kind, x] of F) {
      const bAll = betaOf(y, x, kind, 0, W), b1 = betaOf(y, x, kind, W / 2, W), b2 = betaOf(y, x, kind, 0, W / 2);
      const stable = bAll != null && b1 != null && b2 != null && Math.sign(b1) === Math.sign(b2) && Math.abs(b1) > 0.05 && Math.abs(b2) > 0.05 && Math.max(Math.abs(b1), Math.abs(b2)) / Math.min(Math.abs(b1), Math.abs(b2)) < 2.5;
      const v = bAll == null ? null : bAll;
      tr.append(el('td', { class: 'num ' + (v == null ? '' : stable ? (v > 0 ? 'up' : 'dn') : 'muted'), title: b1 == null ? '' : `First year ${sign(b1)}${fmtNum(Math.abs(b1), 2)}%, second year ${sign(b2)}${fmtNum(Math.abs(b2), 2)}%${stable ? '' : ' (unstable)'}`,
        text: v == null ? '–' : `${sign(v)}${fmtNum(Math.abs(v), 2)}%${stable ? '' : ' ~'}` }));
      row.push(v);
    }
    tb.append(tr); csv.push(row); }
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl)); c.csv = csv;
  setNote(c, `How much each asset has moved, on average, for a 1% move in the S&P 500, the dollar index or Brent, or a 10bp rise in the US 10Y yield: weekly changes over the last 2 years, one factor at a time. Example: a KLCI figure of +0.30% in the S&P column means a 10% S&P fall has gone with about a 3% KLCI fall. Coloured = the same sign and similar size in both years; grey with ~ = unstable, do not lean on it. Hover for each year. Local-currency prices (USD/MYR up = ringgit weaker). Asian markets close before New York, so part of their reaction to a US move shows up the following week, which understates their link to the S&P 500.`);
  setSource(c, 'Yahoo Finance; FRED; calculated');
}
function buildSens() {
  const g = el('div', { class: 'grid', id: 'sensGrid' }); $('#tab-correlation').append(g);
  makeCard(g, { key: 'sens_table', title: 'Sensitivities to big drivers', wide: true, range: false, render: renderSens });
  const r = cards.sens_table.root; r.querySelector('[title^="Focus"]').hidden = true; const d = r.querySelector('[title^="Download chart as"]'); if (d) d.hidden = true;
}

function buildCorrelation() {
  const u = $('#corrUniverse');
  Object.keys(UNIVERSES).forEach(k => u.append(el('option', { value: k, text: k })));
  const mc = { root: $('#corrMatrixCard') }, sc = { root: $('#corrShiftsCard') }, pc = { root: $('#corrPairCard') };
  // reuse makeCard into placeholders
  const host = (ph, opts) => { const tmp = el('div'); const c = makeCard(tmp, opts); ph.root.replaceWith(c.root); return c; };
  host(mc, { key: 'matrix', range: false, title: 'Correlation matrix', source: 'Yahoo Finance, FRED', render: renderCorrMatrix });
  host(sc, { key: 'shifts', range: false, title: 'Biggest shifts vs 3-year norm', sub: 'Pairs in this universe, same window. Click one to chart it.', source: 'Yahoo Finance, FRED', render: () => cards.matrix.render() });
  const p = host(pc, { key: 'pair', title: 'Rolling correlation', wide: true, source: 'Yahoo Finance, FRED', render: renderPair });
  p.selA = el('select', { 'aria-label': 'Series A' }); p.selB = el('select', { 'aria-label': 'Series B' });
  p.selA.addEventListener('change', () => { state.corrA = p.selA.value; p.render(); });
  p.selB.addEventListener('change', () => { state.corrB = p.selB.value; p.render(); });
  p.root.querySelector('.card-head').after(el('div', { class: 'pairsel' }, p.selA, el('span', { class: 'muted', text: 'vs' }), p.selB));
  ['#corrUniverse', '#corrWindow', '#corrFreq', '#corrShow', '#corrYields'].forEach(s => $(s).addEventListener('change', renderCorrelation));
}
function renderCorrelation() { cards.matrix.render(); cards.pair.render(); ['ll_chart', 'll_bars', 'll_table', 'sens_table'].forEach(k => cards[k] && cards[k].render()); }

// ------------------------------------------------------------------ COUNTRY SCORECARD (WP24)
// One screen: direction of growth, inflation, policy, equities, currency and 10Y yields for 16 economies.
// growth: [series, how] — chg6 = 6-month change in points, pct6 = 6-month % change, chg3 = 3-month change
const SC_ROWS = [
  { n: 'United States', g: ['CLI_USA', 'chg6'], cpi: 'CPI_YOY', tgt: 2, rate: 'EFFR', eq: 'SPX', fx: ['DXY', 1], reer: 'REER_USD', y10: 'UST10Y', go: ['us'] },
  { n: 'Euro area', g: ['BCI_EA20', 'chg6'], cpi: 'EA_HICP@yoy', tgt: 2, rate: 'EA_DFR', eq: 'SX5E', fx: ['EURUSD', 1], reer: 'REER_EUR', y10: 'EA10Y', go: ['europe'] },
  { n: 'Germany', g: ['CLI_DEU', 'chg6'], cpi: 'DE_HICP@yoy', tgt: 2, rate: 'EA_DFR', eq: 'DAX', fx: ['EURUSD', 1], reer: 'REER_EUR', y10: 'DE_10Y', go: ['de'] },
  { n: 'France', g: ['CLI_FRA', 'chg6'], cpi: 'FR_HICP@yoy', tgt: 2, rate: 'EA_DFR', eq: 'CAC', fx: ['EURUSD', 1], reer: 'REER_EUR', y10: 'FR_10Y', go: ['fr'] },
  { n: 'Italy', g: ['CLI_ITA', 'chg6'], cpi: 'IT_HICP@yoy', tgt: 2, rate: 'EA_DFR', eq: 'FTSEMIB', fx: ['EURUSD', 1], reer: 'REER_EUR', y10: 'IT_10Y', go: ['it'] },
  { n: 'Spain', g: ['CLI_ESP', 'chg6'], cpi: 'ES_HICP@yoy', tgt: 2, rate: 'EA_DFR', eq: 'IBEX', fx: ['EURUSD', 1], reer: 'REER_EUR', y10: 'ES_10Y', go: ['es'] },
  { n: 'UK', g: ['CLI_GBR', 'chg6'], cpi: 'UK_CPI_YOY', tgt: 2, rate: 'UK_CALL', eq: 'UKX', fx: ['GBPUSD', 1], reer: 'REER_GBP', y10: 'UK_10Y', go: ['uk'] },
  { n: 'Japan', g: ['CLI_JPN', 'chg6'], cpi: 'JP_CPI_YOY', tgt: 2, rate: 'JP_CALL', eq: 'NKY', fx: ['USDJPY', -1], reer: 'REER_JPY', y10: 'JGB10Y', go: ['japan'] },
  { n: 'China', g: ['CLI_CHN', 'chg6'], cpi: 'CN_CPI_YOY', tgt: 3, rate: 'CN_3M', eq: 'CSI300', fx: ['USDCNY', -1], reer: 'REER_CNY', y10: 'CN_10Y', go: ['cn'] },
  { n: 'Korea', g: ['CLI_KOR', 'chg6'], cpi: 'KR_CPI_YOY', tgt: 2, rate: 'KR_CALL', eq: 'KOSPI', fx: ['USDKRW', -1], reer: 'REER_KRW', y10: 'KR_10Y', go: ['kr'] },
  { n: 'Taiwan', g: ['TW_IP_YOY', 'chg3'], cpi: 'TW_CPI_YOY', tgt: 2, rate: null, eq: 'TWSE', fx: ['USDTWD', -1], reer: null, y10: null, go: ['tw'] },
  { n: 'India', g: ['CLI_IND', 'chg6'], cpi: 'IN_CPI_YOY', tgt: 4, rate: 'IN_CALL', eq: 'NIFTY', fx: ['USDINR', -1], reer: 'REER_INR', y10: 'IN_10Y', go: ['in'] },
  { n: 'Indonesia', g: ['CLI_IDN', 'chg6'], cpi: 'ID_CPI_YOY', tgt: 2.5, rate: null, eq: 'JCI', fx: ['USDIDR', -1], reer: 'REER_IDR', y10: null, go: ['asia', 'Across Asia'] },
  { n: 'Malaysia', g: ['MY_LEADING', 'pct6'], cpi: 'MY_CPI_YOY', tgt: null, rate: 'MY_OPR', eq: 'KLCI', fx: ['USDMYR', -1], reer: 'REER_MYR', y10: null, go: ['my'] },
  { n: 'Singapore', g: ['SG_NODX_YOY', 'chg3'], cpi: 'SG_CPI_YOY', tgt: 2, rate: 'SORA3M', eq: 'STI', fx: ['USDSGD', -1], reer: 'REER_SGD', y10: 'SGS10Y', go: ['sg'] },
  { n: 'Australia', g: ['CLI_AUS', 'chg6'], cpi: 'AU_CPI_YOY', tgt: 2.5, rate: 'AU_CASH', eq: 'AS51', fx: ['AUDUSD', 1], reer: 'REER_AUD', y10: 'AU_10Y', go: ['australia'] },
];
const G_LAB = { chg6: 'leading index, 6-month change', pct6: 'DOSM leading index, 6-month % change', chg3: '3-month change in YoY growth' };
const G_SRC = { TW_IP_YOY: 'industrial production', SG_NODX_YOY: 'NODX (exports)', BCI_EA20: 'OECD business confidence', MY_LEADING: 'DOSM leading index' };
function scSer(id) { if (!id) return null; if (id.endsWith('@yoy')) { const b = id.split('@')[0]; return has(b) ? yoyOf(b) : null; } return has(id) ? S[id] : null; }
function scAgo(s, m) { const a = asOf(s, state.latest); if (!a) return null; const b = asOf(s, addMonths(a.t, -m)); return b ? { a, b } : null; }
function usd3m(id) { if (!has(id)) return null; const u = inCcy(id, 'USD'), a = asOf(u, state.latest), b = a && asOf(u, addMonths(a.t, -3)); return a && b ? (a.v / b.v - 1) * 100 : null; }
function scRow(r) {
  const o = { r };
  const gs = scSer(r.g[0]);
  if (gs) { const k = r.g[1] === 'chg3' ? 3 : 6, x = scAgo(gs, k); if (x) { o.g = r.g[1] === 'pct6' ? (x.a.v / x.b.v - 1) * 100 : x.a.v - x.b.v; o.gT = x.a.t; } }
  // the growth measures come in different units (index points, % and percentage points), so each is read against its own history:
  // the percentile of the latest change among the same changes over the last ten years (22 Dec 2026)
  if (o.g != null) { const k = r.g[1] === 'chg3' ? 3 : 6, h = []; for (let i = idxLE(gs, addMonths(o.gT, -120)) + 1; i <= idxLE(gs, o.gT); i++) { const y = asOf(gs, addMonths(gs.t[i], -k)); if (y) h.push(r.g[1] === 'pct6' ? (gs.v[i] / y.v - 1) * 100 : gs.v[i] - y.v); }
    if (h.length >= 24) o.gP = h.filter(x => x <= o.g).length / h.length * 100; }
  const cs = scSer(r.cpi);
  if (cs) { const x = scAgo(cs, 3); if (x) { o.cpi = x.a.v; o.cpi3 = x.a.v - x.b.v; o.cpiT = x.a.t; } }
  const rs = scSer(r.rate);
  if (rs) { const x = scAgo(rs, 6); if (x) { o.rate = x.a.v; o.rate6 = x.a.v - x.b.v; if (o.cpi != null) o.real = x.a.v - o.cpi; } }
  if (has(r.eq)) { const t = trendStats(r.eq), w = usd3m('ACWI'), u = usd3m(r.eq); if (t) { o.eq200 = t.vs200; o.eqUp = t.up; } if (u != null && w != null) o.eqRel = u - w; }
  if (has(r.fx[0])) { const x = scAgo(S[r.fx[0]], 3); if (x) o.fx = (x.a.v / x.b.v - 1) * 100 * r.fx[1]; }
  if (r.reer && has(r.reer)) { const q = pctRank(S[r.reer], state.latest, 20); if (q) o.reer = q.p; }
  const ys = scSer(r.y10);
  if (ys) { const x = scAgo(ys, 3); if (x) { o.y10 = x.a.v; o.y3 = (x.a.v - x.b.v) * 100; } }
  const parts = [];
  if (o.g != null) parts.push(o.g > 0 ? 'growth momentum up' : 'growth momentum down');
  if (o.cpi3 != null) parts.push(Math.abs(o.cpi3) < 0.15 ? 'inflation steady' : o.cpi3 > 0 ? 'inflation rising' : 'inflation easing');
  if (o.eqRel != null) parts.push(o.eqRel > 2 ? 'equities beating the world' : o.eqRel < -2 ? 'equities lagging the world' : 'equities in line');
  if (o.fx != null && Math.abs(o.fx) > 2) parts.push(o.fx > 0 ? 'currency firm' : 'currency weak');
  o.read = parts.join(', ');
  return o;
}
function renderScorecard(c) {
  const b = htmlBody(c), heads = ['Economy', 'Growth', 'Inflation', 'Policy (real)', 'Equities', 'Currency', '10Y yield'];
  const tbl = el('table', { class: 'perf asset-table sc-table' }); tbl.append(el('thead', {}, el('tr', {}, ...heads.map(h => el('th', { text: h })))));
  const tb = el('tbody'), csv = [['Economy', 'Growth momentum', 'Growth percentile (10y)', 'CPI %', 'CPI 3M change', 'Policy rate', 'Real rate', 'Rate 6M change', 'Equities vs 200d %', 'Equities vs world 3M (USD)', 'Currency vs USD 3M %', 'REER percentile (20y)', '10Y %', '10Y 3M change bp', 'Read']];
  const arrow = (v, good = 1, flat = 0) => v == null ? '' : Math.abs(v) <= flat ? '→ ' : (v > 0 ? '▲ ' : '▼ ');
  const cls = (v, good = 1, flat = 0) => v == null || Math.abs(v) <= flat ? '' : (v * good > 0 ? 'up' : 'dn');
  state.scRows = SC_ROWS.map(scRow);
  for (const o of state.scRows) { const r = o.r;
    const td = (txt, cl, tip) => el('td', { class: 'num ' + (cl || ''), text: txt, title: tip || '' });
    tb.append(el('tr', { class: 'row', style: 'cursor:pointer', title: `${o.read ? o.read[0].toUpperCase() + o.read.slice(1) + '. ' : ''}Open ${r.n}`, onclick: () => r.go.length > 1 ? goSub(r.go[0], r.go[1]) : setTab(r.go[0]) },
      el('td', { text: r.n }),
      td(o.g == null ? '–' : arrow(o.g) + (o.gP == null ? '' : `${ordinal(Math.max(1, o.gP))} pct`), cls(o.g), `${o.g == null ? '' : `${sign(o.g)}${fmtNum(Math.abs(o.g), r.g[1] === 'chg6' ? 2 : 1)}${{ chg6: ' index points', pct6: '%', chg3: ' percentage points' }[r.g[1]]}${o.gP == null ? '' : `, ${ordinal(Math.max(1, o.gP))} percentile of the last 10 years`} · `}${G_SRC[r.g[0]] || 'OECD leading index'}: ${G_LAB[r.g[1]]}${o.gT ? ' · ' + monthLab(o.gT) : ''}`),
      td(o.cpi == null ? '–' : `${fmtNum(o.cpi, 1)}% ${arrow(o.cpi3, 1, 0.15).trim()}`, cls(o.cpi3, -1, 0.15), `CPI year on year${r.tgt != null ? `; target ${r.tgt}%` : ''}; ${o.cpi3 == null ? '' : `${sign(o.cpi3)}${fmtNum(Math.abs(o.cpi3), 1)}pp over 3 months`}${o.cpiT ? ' · ' + monthLab(o.cpiT) : ''}`),
      td(o.real == null ? (o.rate == null ? '–' : fmtNum(o.rate, 2) + '%') : `${sign(o.real)}${fmtNum(Math.abs(o.real), 1)}% ${arrow(o.rate6, 1, 0.05).trim()}`, o.rate6 == null || Math.abs(o.rate6) <= 0.05 ? '' : o.rate6 > 0 ? 'dn' : 'up',
        o.rate == null ? 'No policy or short rate on file' : `Policy / short rate ${fmtNum(o.rate, 2)}% minus CPI; arrow = rate change over 6 months (${sign(o.rate6)}${fmtNum(Math.abs(o.rate6 * 100), 0)}bp)`),
      td(o.eq200 == null ? '–' : `${o.eqRel == null ? '' : (sign(o.eqRel) + fmtNum(Math.abs(o.eqRel), 1) + '% · ')}${o.eqUp ? 'up' : 'down'}trend`, cls(o.eqRel, 1, 2), `${S[r.eq] ? S[r.eq].label : r.eq}: ${o.eqUp ? 'uptrend' : 'downtrend'} (50/200-day), ${pctF1(o.eq200)} vs 200-day; 3-month return in USD against world equities (ACWI)`),
      td(o.fx == null ? '–' : `${sign(o.fx)}${fmtNum(Math.abs(o.fx), 1)}%${o.reer != null ? ` · ${ordinal(Math.max(1, o.reer))} pct` : ''}`, cls(o.fx, 1, 1), `3-month move against the US dollar (+ = ${r.n === 'United States' ? 'dollar index up' : 'local currency stronger'})${o.reer != null ? `; real effective rate at the ${ordinal(o.reer)} percentile of 20 years (low = cheap)` : ''}`),
      td(o.y10 == null ? '–' : `${fmtNum(o.y10, 2)}% ${sign(o.y3)}${fmtNum(Math.abs(o.y3), 0)}bp`, cls(o.y3, -1, 5), '10-year government bond yield and its 3-month change')));
    csv.push([r.n, o.g, o.gP, o.cpi, o.cpi3, o.rate, o.real, o.rate6, o.eq200, o.eqRel, o.fx, o.reer, o.y10, o.y3, o.read]); }
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl)); c.csv = csv;
  setNote(c, `Blue = supportive for that market (growth up, inflation easing, rates falling, equities beating the world, currency firm, yields falling), red = the opposite. Growth = OECD leading index 6-month change (Euro area: business confidence; Taiwan: industrial production; Singapore: exports; Malaysia: DOSM leading index): the arrow is its direction, the percentile where that change stands in the economy’s own last 10 years, so the rows compare. Policy = policy or 3-month rate minus CPI; arrow = direction over 6 months. Currency = 3-month move against USD and the real effective rate's 20-year percentile. Hover any cell for the detail; click a row to open that economy's page. Data to ${nice(state.latest)}.`);
  setSource(c, 'OECD, FRED, ECB, BoJ, DOSM, DGBAS, SingStat/MAS, RBA, BIS (REER), Yahoo Finance; calculated');
}
function scTiles() {
  const box = $('#scKpis'); if (!box) return; box.replaceChildren();
  const R = state.scRows || SC_ROWS.map(scRow);
  const tile = (l, v, d, f) => box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: l }), el('div', { class: 'k-value', text: v }), el('div', { class: 'k-delta', text: d }), el('div', { class: 'k-asof', text: f })));
  const cnt = (f, g) => { const x = R.filter(o => f(o) != null); return [x.filter(g).length, x.length]; };
  let [a, n] = cnt(o => o.g, o => o.g > 0); tile('Growth momentum up', `${a} of ${n}`, R.filter(o => o.g > 0).map(o => o.r.n.split(' ')[0]).slice(0, 4).join(', '), 'leading indicators');
  [a, n] = cnt(o => o.cpi3, o => o.cpi3 < -0.15); tile('Inflation easing', `${a} of ${n}`, 'CPI below 3M ago', 'year-on-year CPI');
  [a, n] = cnt(o => o.real, o => o.real > 0); tile('Real policy rate positive', `${a} of ${n}`, 'rate above CPI', 'tight money');
  [a, n] = cnt(o => o.eqRel, o => o.eqRel > 0); tile('Equities ahead of world', `${a} of ${n}`, '3M, in USD vs ACWI', 'relative strength');
  [a, n] = cnt(o => o.fx, o => o.fx > 0 && o.r.n !== 'United States'); tile('Currencies up vs USD (3M)', `${a} of ${n - 1}`, 'excluding the US', 'spot');
}
function renderScorecardPage() { renderPanel('scorecard'); scTiles(); }
function buildScorecard() {
  const g = $('#scGrid');
  makeCard(g, { key: 'sc_table', title: 'Country scorecard', wide: true, range: false, render: renderScorecard });
  const r = cards.sc_table.root; r.querySelector('[title^="Focus"]').hidden = true; const d = r.querySelector('[title^="Download chart as"]'); if (d) d.hidden = true;
}

// ------------------------------------------------------------------ SIGNALS (WP22): ideas to investigate
// Built by pipeline/signals.py: fixed rules, each tested on history; this page only displays them.
// What the owner does with them (watch, dismiss) stays in this browser (localStorage), never published.
let SIG = null;
const SIG_KEY = 'sd-signals-v1';
function sigStore() { try { return JSON.parse(pstore().getItem(SIG_KEY) || '{}'); } catch (e) { return state.sigMem || {}; } }
function sigSave(o) { state.sigMem = o; try { pstore().setItem(SIG_KEY, JSON.stringify(o)); } catch (e) { /* session only */ } }
const sigById = id => SIG && SIG.signals.find(x => x.id === id);
const isRatio = id => /^R_/.test(id);
const TIER_CLS = { 'Tested edge': 'up', 'Thin evidence': 'warn', 'Context only': '', 'Not enough history': '' };
function sigMove(kind, v, signed = true) { return v == null ? '–' : kind === 'ret' ? (signed ? pctF1(v) : fmtNum(Math.abs(v), 1) + '%') : (signed ? sign(v) : '') + fmtNum(Math.abs(v), 2) + ' pts'; }
function sigHeadline(g, h) {
  const n = g.target_name;
  if (isRatio(g.target)) return `${n}: ${g.dir > 0 ? 'outperformance' : 'underperformance'} has tended to continue (${h} months)`;
  if (g.kind === 'chg') return `${n}: has tended to ${g.dir > 0 ? 'rise' : 'fall'} over the next ${h} months`;
  return `${n}: ${g.dir > 0 ? 'stronger' : 'weaker'} than usual over the next ${h} months`;
}
// direction, as someone holding the asset reads it: +1 bullish, -1 bearish (a rising yield is bearish for bonds)
const sigYield = g => g.kind === 'chg' && ((S[g.target] && S[g.target].kind === 'yield') || /(_\d+Y|YIELD)$/.test(g.target));
const sigSide = g => sigYield(g) ? -g.dir : g.dir;
function sigDirLab(g) {
  if (isRatio(g.target)) return g.dir > 0 ? '▲ Outperform' : '▼ Underperform';
  if (sigYield(g)) return g.dir > 0 ? '▼ Yields up · bonds bearish' : '▲ Yields down · bonds bullish';
  if (g.kind === 'chg') return g.dir > 0 ? '▲ Rising' : '▼ Falling';
  return g.dir > 0 ? '▲ Bullish' : '▼ Bearish';
}
const sigDirChip = g => el('span', { class: 'chip dchip ' + (sigSide(g) > 0 ? 'up' : 'dn'), text: sigDirLab(g), title: sigSide(g) > 0 ? 'Bullish: the rule has pointed to a better-than-usual outcome' : 'Bearish (sell side): the rule has pointed to a worse-than-usual outcome' });
function sigEvidence(x) {
  const h = x.best_h, st = x.stats[String(h)]; if (!st) return 'No usable history yet.';
  const yr = x.history_from ? x.history_from.slice(0, 4) : '';
  const what = isRatio(x.target) ? 'relative move' : x.kind === 'ret' ? 'move' : 'change';
  const way = x.dir > 0 ? 'up' : 'down', pc = v => fmtNum(x.dir > 0 ? v : 100 - v, 0);   // bearish rules: how often it fell
  return `${st.n} time${st.n === 1 ? '' : 's'} since ${yr}: median ${what} ${sigMove(x.kind, st.med)} over ${h} months, ${way} ${pc(st.hit)}% of the time; in all months ${sigMove(x.kind, st.base_med)}, ${way} ${pc(st.base_hit)}%.`;
}
const sigLuck = x => x.luck ? `Chance check: random dates did as well ${x.luck.p < 0.01 ? 'under 1' : fmtNum(x.luck.p * 100, 0)}% of the time.` : '';
function sigOos(x) { return [sigOosOnly(x), sigLuck(x)].filter(Boolean).join(' '); }
function sigOosOnly(x) {   // one line on the out-of-sample check
  const w = x.wf; if (!w) return '';
  const way = x.dir > 0 ? 'up' : 'down', pc = v => fmtNum(x.dir > 0 ? v : 100 - v, 0);
  if (w.verdict === 'held up') return `Out of sample (after ${w.split.slice(0, 4)}): held up, ${w.n_oos} events, ${way} ${pc(w.hit_oos)}% of the time vs ${pc(w.base_hit_oos)}% normally.`;
  if (w.verdict === 'failed') return `Out of sample (after ${w.split.slice(0, 4)}): did not hold up (${w.n_oos} events), so graded down.`;
  return `Out of sample: not testable yet (${w.verdict}).`;
}
const sigWhy = x => (x.downgrades || []).length ? ` · graded down from ${x.tier_before.toLowerCase()}: ${x.downgrades.join(', ')}` : '';
function sigChip(t) { return el('span', { class: 'chip tchip ' + (TIER_CLS[t] || 'none'), text: t }); }
function renderSigIdeas(c) {
  const b = htmlBody(c); if (!SIG) { b.append(el('div', { class: 'empty', text: 'The signal engine runs with the next full data refresh.' })); return; }
  const st = sigStore(), dis = st.dismissed || {}, watch = st.watched || {};
  const all = SIG.ideas.filter(g => g.net > 0), side = state.sigSide || 'all';
  c.root.querySelectorAll('.card-tools .seg button').forEach((x, i) => x.classList.toggle('on', ['all', 'up', 'dn'][i] === side));   // also when set from the Strategist View
  const ideas = all.filter(g => side === 'all' || (side === 'up') === (sigSide(g) > 0)), shown = ideas.filter(g => !dis[g.target + '|' + g.dir] || state.sigShowDis);
  const nUp = all.filter(g => sigSide(g) > 0).length;
  b.append(el('div', { class: 'muted small', text: `${nUp} bullish · ${all.length - nUp} bearish (sell-side) ideas active.` }));
  if (!ideas.length) b.append(el('div', { class: 'muted', text: side === 'all' ? 'No signal with a tested or thin edge is active right now. Context-only signals are listed below; check back after the next refresh.' : `No ${side === 'up' ? 'bullish' : 'bearish'} idea with a tested or thin edge is active right now.` }));
  const wrap = el('div', { class: 'sig-ideas' });
  for (const g of shown.slice(0, state.sigIdeasAll ? 12 : 3)) {
    const key = g.target + '|' + g.dir, sigs = g.signals.map(sigById).filter(Boolean).sort((p, q) => (TIER_W[q.tier] - TIER_W[p.tier]));
    const lead = sigs[0], h = lead.best_h, ls = lead.stats[String(h)];
    const moved = lead.moved, typ = ls ? ls.med : null, frac = moved != null && typ ? Math.max(0, Math.min(1.5, (moved * lead.dir) / Math.abs(typ))) : null;
    const box = el('div', { class: 'sig-idea' + (dis[key] ? ' dismissed' : '') + (watch[key] ? ' watched' : '') });
    box.append(el('div', { class: 'sig-head' }, el('strong', { text: sigHeadline(g, h) }), el('span', { class: 'sig-tags' }, sigDirChip(g), sigChip(lead.tier))));
    box.append(el('div', { class: 'muted small', text: `${sigs.length} signal${sigs.length === 1 ? '' : 's'} for${g.against.length ? `, ${g.against.length} against` : ', none against'} · since ${lead.since ? monthLab(dayMs(lead.since)) : '–'}` }));
    for (const x of sigs.slice(0, 3)) box.append(el('div', { class: 'sig-ev' }, el('div', { text: '• ' + x.name + (x.revised ? ' (revised data)' : '') + sigWhy(x) }), el('div', { class: 'muted small', text: sigEvidence(x) + ' ' + sigOos(x) })));
    if (sigs.length > 3) box.append(el('div', { class: 'muted small', text: `+ ${sigs.length - 3} more rule${sigs.length === 4 ? '' : 's'} pointing the same way: ${sigs.slice(3).map(x => x.name).join('; ')}.` }));
    if (frac != null) box.append(el('div', { class: 'sig-priced' }, el('span', { class: 'muted small', text: `Since it fired: ${sigMove(lead.kind, moved)} (typical over ${h}m: ${sigMove(lead.kind, typ)})` }),
      el('div', { class: 'rbar' }, el('div', { class: 'rbar-fill', style: `width:${Math.round(Math.min(frac, 1) * 100)}%` }))));
    const until = lead.since ? ` or the ${h}-month window closes (${monthLab(addMonths(dayMs(lead.since), h))})` : '';
    box.append(el('div', { class: 'muted small', text: `Ends when the rule stops holding (${lead.rule}), ${g.target_name} breaks its trend the other way${until ? ',' : ''}${until}. Ended rules are listed under “Signals that just ended”.` }));
    if (g.catalysts.length) box.append(el('div', { class: 'muted small', text: 'Next: ' + g.catalysts.map(e => `${dShort(dayMs(e.d))} ${e.region} ${e.name}`).join(' · ') }));
    box.append(el('div', { class: 'sig-btns' },
      el('button', { type: 'button', class: 'ghost', text: watch[key] ? '★ Watching' : '☆ Watch', onclick: () => { const o = sigStore(); o.watched = o.watched || {}; if (o.watched[key]) delete o.watched[key]; else o.watched[key] = iso(sgToday()); sigSave(o); c.render(); } }),
      el('button', { type: 'button', class: 'ghost', text: dis[key] ? 'Restore' : 'Dismiss', onclick: () => { const o = sigStore(); o.dismissed = o.dismissed || {}; if (o.dismissed[key]) delete o.dismissed[key]; else o.dismissed[key] = iso(sgToday()); sigSave(o); c.render(); sigTiles(); } })));
    wrap.append(box);
  }
  b.append(wrap);
  if (shown.length > 3 && !state.sigIdeasAll) b.append(el('button', { type: 'button', class: 'ghost more-btn', text: `Show all ${Math.min(shown.length, 12)} ideas`, onclick: () => { state.sigIdeasAll = true; c.render(); } }));
  const nd = ideas.filter(g => dis[g.target + '|' + g.dir]).length;
  if (nd) b.append(el('button', { type: 'button', class: 'ghost more-btn', text: state.sigShowDis ? 'Hide dismissed' : `Show ${nd} dismissed`, onclick: () => { state.sigShowDis = !state.sigShowDis; c.render(); } }));
  setNote(c, `Research prompts from fixed rules on public data, ranked by the strength of their record: not recommendations. Bullish and bearish (sell-side) rules are tested the same way; bearish ones show how often the target fell. Each card shows how the target behaved after past signals against all months, how much has already happened since this one fired, and what would cancel it. Engine run ${SIG.generated}.`);
  setSource(c, 'Dashboard signal engine (pipeline/signals.py) on FRED, Yahoo Finance, OECD, DGBAS and DOSM data');
}
function renderSigContext(c) {
  const b = htmlBody(c); if (!SIG) return; setSource(c, 'Dashboard signal engine (pipeline/signals.py); calculated');
  const L = SIG.signals.filter(x => x.on && (x.active || x.months_on <= 12) && TIER_W[x.tier] === 0);
  if (!L.length) { b.append(el('div', { class: 'muted', text: 'None.' })); return; }
  const ul = el('ul', { class: 'changes sig-list' }), show = state.sigCtxAll ? L : L.slice(0, 8);
  for (const x of show) ul.append(el('li', {}, el('a', { href: '#', text: x.name, onclick: e => { e.preventDefault(); state.sigSel = x.id; goSub('signals', 'All signals'); } }),
    el('span', { class: 'muted small', text: ` · ${x.tier.toLowerCase()} · since ${x.since ? monthLab(dayMs(x.since)) : '–'}` })));
  b.append(ul); if (L.length > show.length) b.append(el('button', { type: 'button', class: 'ghost more-btn', text: `Show all ${L.length}`, onclick: () => { state.sigCtxAll = true; c.render(); } }));
  setNote(c, 'Switched on, but their history shows no reliable edge (or too little history to tell). Worth knowing, not worth acting on alone.');
}
// exit prompts: rules with a record that switched off lately (the engine's off_since = first month off)
function renderSigExits(c) {
  const b = htmlBody(c); if (!SIG) return; setSource(c, 'Dashboard signal engine (pipeline/signals.py); calculated');
  if (!SIG.signals.some(x => 'off_since' in x)) { b.append(el('div', { class: 'muted', text: 'Appears after the next engine run.' })); return; }
  const m0 = addMonths(Date.UTC(new Date(state.latest).getUTCFullYear(), new Date(state.latest).getUTCMonth(), 1), -3);
  const L = SIG.signals.filter(x => !x.on && x.off_since && dayMs(x.off_since) >= m0 && TIER_W[x.tier] > 0).sort((p, q) => q.off_since.localeCompare(p.off_since));
  if (!L.length) b.append(el('div', { class: 'muted', text: 'None in the last three months.' }));
  const ul = el('ul', { class: 'changes sig-list' });
  for (const x of L) ul.append(el('li', {}, sigDirChip(x), ' ', el('a', { href: '#', text: x.name, onclick: e => { e.preventDefault(); state.sigSel = x.id; goSub('signals', 'All signals'); } }),
    el('span', { class: 'muted small', text: ` · ${x.tier.toLowerCase()} · ended ${monthLab(dayMs(x.off_since))} · ${sigSide(x) > 0 ? 'exit prompt for longs taken on it' : 'its bearish case has lapsed'}` })));
  b.append(ul);
  setNote(c, 'Rules with a tested or thin record that switched off in the last three months. For an idea built on a bullish rule this is the exit prompt; for a bearish one, the reason for caution has gone. Prompts, not instructions.');
}
const TIER_W = { 'Tested edge': 3, 'Thin evidence': 1, 'Context only': 0, 'Not enough history': 0 };
state.sigFam = 'All'; state.sigSel = null;
function renderSigTable(c) {
  const b = htmlBody(c); if (!SIG) { b.append(el('div', { class: 'empty', text: 'Waiting for the signal engine.' })); return; }
  const L = SIG.signals.filter(x => state.sigFam === 'All' || x.family === state.sigFam).sort((p, q) => (q.on - p.on) || (TIER_W[q.tier] - TIER_W[p.tier]));
  const heads = ['Signal', 'Now', 'Tier', 'Chance', 'Best', 'After signal', 'All months'];
  const tbl = el('table', { class: 'perf watch llt' }); tbl.append(el('thead', {}, el('tr', {}, ...heads.map(h => el('th', { text: h })))));
  const tb = el('tbody'), csv = [['Signal', 'Family', 'On', 'Since', 'Tier', 'Best horizon', 'Events', 'Median after', 'Hit after', 'Median all', 'Hit all', 'Chance p']];
  if (!state.sigSel && L.length) state.sigSel = L[0].id;
  for (const x of L) { const st = x.best_h ? x.stats[String(x.best_h)] : null;
    tb.append(el('tr', { class: 'row' + (x.id === state.sigSel ? ' sel' : ''), style: 'cursor:pointer', title: x.rule + (x.revised ? ' · uses revised data' : '') + ' · click for detail', onclick: () => { state.sigSel = x.id; c.render(); cards.sig_detail.render(); } },
      el('td', { text: x.name + (x.share_prices ? ' ⓢ' : ''), title: (x.share_prices ? 'Contains share prices (OECD leading index or the dashboard’s US leading index). ' : '') + sigOos(x) + sigWhy(x) }), sigNoData(x) ? el('td', { class: 'num muted', text: 'no recent data', title: sigNoData(x) }) : el('td', { class: 'num ' + (x.on ? (x.dir > 0 ? 'up' : 'dn') : 'muted'), text: x.on ? (sigSide(x) > 0 ? '▲ ' : '▼ ') + (x.since ? 'on · ' + sinceF(dayMs(x.since)) : 'on') : 'off' }),
      el('td', {}, sigChip(x.tier)), el('td', { class: 'num', text: x.luck ? (x.luck.p < 0.01 ? '<1%' : fmtNum(x.luck.p * 100, 0) + '%') : '–', title: sigLuck(x) || 'Too few events to test' }), el('td', { class: 'num', text: x.best_h ? x.best_h + 'm' : '–' }),
      el('td', { class: 'num', text: st ? `${sigMove(x.kind, st.med)} · ${fmtNum(st.hit, 0)}% up · n${st.n}` : '–' }), el('td', { class: 'num muted', text: st ? `${sigMove(x.kind, st.base_med)} · ${fmtNum(st.base_hit, 0)}% up` : '–' })));
    csv.push([x.name, x.family, x.on, x.since || '', x.tier, x.best_h || '', st ? st.n : '', st ? st.med : '', st ? st.hit : '', st ? st.base_med : '', st ? st.base_hit : '', x.luck ? x.luck.p : '']); }
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl)); capRows(tb, 'sig_' + state.sigFam, 14); c.csv = csv;
  setNote(c, `${SIG.signals.length} rules${SIG.luck ? `: ${SIG.luck.tested} earn “Tested edge”, where chance alone would give about ${fmtNum(SIG.luck.expected, 1)}` : ''}. Chance = how often the same number of switch-ons at random dates would have looked as good (at most ${SIG.luck ? fmtNum(SIG.luck.max * 100, 0) : 5}% for “Tested edge”). Best = the horizon (3, 6 or 12 months) where the record differs most from normal. "After signal" = median move of the target after the rule switched on, share of rises, number of times; "All months" = the same for every month in the period. Click a row for the detail. ⓢ = built on a leading index that contains share prices (circular with equity markets and revised after the fact), so graded down one tier.`);
  setSource(c, 'Dashboard signal engine; calculated');
}
// Design plan 8: a rule whose input has stopped (older than Data health allows) is not read on the frozen figure
const sigNoData = x => { const n = Object.entries(x.no_recent || {}); return n.length ? `No recent data: ${n.map(([k, d]) => `${(S[k] && (S[k].short || S[k].label)) || k} last read ${nice(dayMs(d))}`).join('; ')}. The record stays; the rule is read again when the data resume.` : ''; };
function renderSigDetail(c) {
  const x = SIG && sigById(state.sigSel); if (!x) return setEmpty(c, 'Pick a signal in the table.');
  c.root.querySelector('.card-head h2').textContent = x.name;
  const t = S[x.target]; if (!t) return setEmpty(c, 'Target series not loaded.');
  const evs = x.events.map(d => dayMs(d)).filter(d => d >= state.from && d <= state.to);
  drawLines(c, [{ name: x.target_name, data: pts(t, state.from, state.to), extra: { markLine: { silent: true, symbol: 'none', lineStyle: { color: tok(x.dir > 0 ? '--pos' : '--neg'), type: 'dashed', width: 1 }, label: { show: false }, data: evs.map(d => ({ xAxis: d })) } } }],
    { fmt: v => fmtNum(v, isRatio(x.target) ? 3 : 2), axisFmt: v => fmtNum(v, isRatio(x.target) ? 2 : 0), endLabels: false });
  const rows = (SIG.horizons || [1, 3, 6, 12]).map(h => { const st = x.stats[String(h)]; return st ? `${h}m: ${sigMove(x.kind, st.med)} (middle half ${sigMove(x.kind, st.p25)} to ${sigMove(x.kind, st.p75)}), up ${fmtNum(st.hit, 0)}% vs ${fmtNum(st.base_hit, 0)}% normally; first half of history ${st.h1 == null ? '–' : sigMove(x.kind, st.h1)} vs normal, second ${st.h2 == null ? '–' : sigMove(x.kind, st.h2)}` : null; }).filter(Boolean);
  const inputs = Object.entries(x.inputs_now || {}).map(([k, [d, v]]) => (x.no_recent || {})[k] ? `${(S[k] && S[k].label) || k} ${fmtNum(v, 2)} (last reading ${nice(dayMs(d))}: no recent data, so the rule is not read now)`
    : `${(S[k] && S[k].label) || k} ${fmtNum(v, 2)} (as known ${monthLab(dayMs(d))}${x.lags[k] ? `, ${x.lags[k]}-month publication delay applied` : ''})`).join('; ');
  setNote(c, `Rule: ${x.rule}. Dashed lines = past switch-ons. ${x.tier}${sigWhy(x)}. ${sigOos(x)} ${rows.join('. ')}. Latest inputs: ${inputs}.${x.revised ? ' Uses data that is revised after the fact, so the live record may be weaker.' : ''}`);
  setSource(c, 'Dashboard signal engine; ' + srcOf(x.inputs.filter(i => S[i])));
}
state.sigDiv = 0;
function renderSigDiv(c) {
  const b = htmlBody(c); if (!SIG || !SIG.divergences.length) { b.append(el('div', { class: 'empty', text: 'Waiting for the signal engine.' })); return; }
  const heads = ['Pair', '3M moves', 'Gap', 'σ', 'Past gaps closed'];
  const tbl = el('table', { class: 'perf watch llt' }); tbl.append(el('thead', {}, el('tr', {}, ...heads.map(h => el('th', { text: h })))));
  const tb = el('tbody'), csv = [heads];
  SIG.divergences.forEach((d, k) => {
    const big = Math.abs(d.z) >= 2;
    tb.append(el('tr', { class: 'row' + (k === state.sigDiv ? ' sel' : ''), style: 'cursor:pointer', title: `${d.name_b} normally moves ${fmtNum(d.beta, 2)}× ${d.name_a} over 3 months (correlation ${fmtNum(d.corr, 2)}); implied ${pctF1(d.implied_b)}, actual ${pctF1(d.ret_b)}. Click to chart.`,
      onclick: () => { state.sigDiv = k; c.render(); cards.sig_divchart.render(); } },
      el('td', { text: `${d.name_b} vs ${d.name_a}` }), el('td', { class: 'num', text: `${pctF1(d.ret_b)} / ${pctF1(d.ret_a)}` }), el('td', { class: 'num ' + (d.gap > 0 ? 'up' : 'dn'), text: pctF1(d.gap) }),
      el('td', { class: 'num', style: big ? `background:${hexA(tok('--warning'), 0.18)}` : '', text: sign(d.z) + fmtNum(Math.abs(d.z), 1) }),
      el('td', { class: 'num muted', text: d.past ? `${d.closed} of ${d.past}` : '–' })));
    csv.push([`${d.name_b} vs ${d.name_a}`, d.ret_b, d.ret_a, d.gap, d.z, d.closed, d.past]); });
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl)); c.csv = csv;
  const n2 = SIG.divergences.filter(d => Math.abs(d.z) >= 2).length;
  setNote(c, `${n2 ? `${n2} pair${n2 === 1 ? ' is' : 's are'} more than 2 standard deviations apart. ` : 'No pair is beyond 2 standard deviations. '}Gap = the second market’s 3-month move minus what its usual relationship with the first implies (5-year rolling, weekly). "Past gaps closed" = times a gap first passed 2σ and halved within 13 weeks. Moves: second / first market.`);
  setSource(c, 'Dashboard signal engine on Yahoo Finance data; weekly');
}
function renderSigDivChart(c) {
  const d = SIG && SIG.divergences[state.sigDiv]; if (!d) return setEmpty(c, 'Waiting for data.');
  c.root.querySelector('.card-head h2').textContent = `${d.name_b} vs ${d.name_a}: gap in σ`;
  drawLines(c, [{ name: 'Gap, standard deviations', data: d.z_hist.map(([t, v]) => [dayMs(t), v]) }], { fmt: v => fmtNum(v, 2), axisFmt: v => fmtNum(v, 1), zero: true, endLabels: false,
    hlines: [{ y: 2, label: '+2σ' }, { y: -2, label: '−2σ' }] });
  setNote(c, `Last 3 years, weekly. Below zero = ${d.name_b} has done worse than ${d.name_a} implies; past ±2σ gaps closed within 13 weeks ${d.closed} of ${d.past} times.`);
  setSource(c, 'Dashboard signal engine; calculated');
}
function renderSigLog(c) {
  const b = htmlBody(c); if (!SIG) return;
  const L = (SIG.log || []).slice().sort((p, q) => q.since.localeCompare(p.since));
  if (!L.length) { b.append(el('div', { class: 'muted', text: 'No firings logged yet.' })); return; }
  const heads = ['Fired', 'Signal', 'Tier then', 'Since', 'Status'];
  const tbl = el('table', { class: 'perf watch llt' }); tbl.append(el('thead', {}, el('tr', {}, ...heads.map(h => el('th', { text: h })))));
  const tb = el('tbody'), csv = [heads];
  let right = 0, done = 0;
  for (const r of L) { const x = sigById(r.signal), t = S[r.target]; const a = t ? asOf(t, state.latest) : null;
    const mv = a ? (r.kind === 'ret' ? (a.v / r.level - 1) * 100 : a.v - r.level) : null, ok = mv != null && mv * r.dir > 0;
    const end = addMonths(dayMs(r.since), r.best_h || 6), closed = state.latest >= end; if (closed && mv != null) { done++; if (ok) right++; }
    tb.append(el('tr', { class: 'row', title: x ? x.rule : r.signal }, el('td', { text: monthLab(dayMs(r.since)) }), el('td', { text: x ? x.name : r.signal }), el('td', {}, sigChip(r.tier)),
      el('td', { class: 'num ' + (mv == null ? '' : ok ? 'up' : 'dn'), text: sigMove(r.kind, mv) }), el('td', { class: 'num muted', text: closed ? (ok ? 'done · right' : 'done · wrong') : `open to ${monthLab(end)}` })));
    csv.push([r.since, r.signal, r.tier, mv, closed]); }
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl)); capRows(tb, 'sig_log', 14); c.csv = csv;
  setNote(c, `Every time a rule switched on, logged from ${(SIG.log[0] || {}).logged || 'the engine start'} (earlier switch-ons that were still on that day are included). ${done ? `Finished: ${right} of ${done} went the signal’s way.` : 'None has reached the end of its horizon yet; this is the live record that will show which rules to trust.'} "Since" is the target’s move since the signal; green = in the signal’s direction.`);
  setSource(c, 'archive/signals_log.csv; calculated');
}
function renderSigHow(c) {
  const b = htmlBody(c);
  const P = t => el('p', { text: t });
  b.append(P('What this is: a fixed list of rules applied to the dashboard’s own public data. Each rule is a condition (for example, “Korea’s OECD leading index is higher than six months ago”) and a target market. The page shows which rules are on now and how the target behaved after each past switch-on.'),
    P('How a rule is tested: monthly data; macro data is moved forward by its publication delay, so the test only uses what was known at the time. Each switch-on (at least six months after the previous one) is an event; the target’s move 1, 3, 6 and 12 months later is compared with its move in all months over the same period.'),
    P('Tiers: Tested edge = at least 12 events, a hit rate at least 12 points better than normal in the signal’s direction, the edge holding in both halves of the history, and a chance check of 5% or less. Thin evidence = 6 to 11 events and at least 20 points. Context only = on, but the record is no better than normal. Not enough history = fewer than 6 events.'),
    P(`Chance check (since 22 Dec 2026): with ${SIG ? SIG.signals.length : 'many'} rules, some look good by luck. Each rule’s switch-on dates are moved together to a random point of the same history 1,000 times and graded the same way; the figure is how often that did at least as well as the rule. ${SIG && SIG.luck ? `Across all rules, luck alone would now earn “Tested edge” about ${fmtNum(SIG.luck.expected, 1)} times; ${SIG.luck.tested} rules have it. Under the test used before, luck would have earned it about ${fmtNum(SIG.luck.expected_old, 0)} times.` : ''} Even now, expect a few of the tested rules to be luck.`),
    P('Out-of-sample check: the best horizon is chosen on the first 60% of each rule’s history only, then tested on the last 40%. A rule that no longer beats normal there (hit rate at least 5 points better, median edge the right way, at least 4 events) is graded down one tier; one with too few later events is marked “not testable yet”. Rules built on leading indices that contain share prices are also graded down one tier.'),
    P('Ideas to investigate: rules that are on and still within their best horizon, grouped by market and direction; a market with rules on both sides shows the count against. Divergences: pairs that normally move together whose 3-month moves are more than 2 standard deviations apart.'),
    P('Limits: samples are small; past patterns break; leading indicators are revised after the fact; everything here uses public data that the market also sees. The track record starts on the day the engine went live and is the real test. Research prompts for further work, not investment advice.'));
  setSource(c, 'pipeline/signals.py');
}
function sigTiles() {
  const box = $('#sigKpis'); if (!box) return; box.replaceChildren(); if (!SIG) return;
  const tile = (l, v, d, f) => box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: l }), el('div', { class: 'k-value', text: v }), el('div', { class: 'k-delta', text: d }), el('div', { class: 'k-asof', text: f })));
  const st = sigStore(), dis = st.dismissed || {}, ideas = SIG.ideas.filter(g => g.net > 0);
  const nUp = ideas.filter(g => sigSide(g) > 0).length;
  tile('Ideas to investigate', String(ideas.filter(g => !dis[g.target + '|' + g.dir]).length), `${nUp} bullish · ${ideas.length - nUp} bearish${Object.keys(st.watched || {}).length ? ` · ${Object.keys(st.watched).length} watched` : ''}`, 'engine ' + SIG.generated.slice(0, 10));
  const on = SIG.signals.filter(x => x.on);
  tile('Tested-edge signals on', String(on.filter(x => x.tier === 'Tested edge').length), `${on.length} of ${SIG.signals.length} rules on`, SIG.luck ? `${SIG.luck.tested} tested rules; about ${fmtNum(SIG.luck.expected, 1)} expected by luck` : 'see All signals');
  const m0 = Date.UTC(new Date(state.latest).getUTCFullYear(), new Date(state.latest).getUTCMonth() - 1, 1);
  tile('Switched on recently', String(on.filter(x => x.since && dayMs(x.since) >= m0).length), 'this month or last', 'month-end data');
  const dv = SIG.divergences.filter(d => Math.abs(d.z) >= 2); tile('Unusual divergences', String(dv.length), dv.length ? dv.map(d => d.name_b).slice(0, 2).join(', ') : 'none', 'beyond 2 standard deviations');
  tile('Live track record', String((SIG.log || []).length), 'firings logged', 'since the engine started');
}
function buildSignals() {
  const g = $('#sigGrid');
  state.sigSide = state.sigSide || 'all';
  makeCard(g, { key: 'sig_ideas', title: 'Ideas to investigate', wide: true, range: false, render: renderSigIdeas, seg: { key: 'sigSide', options: [['all', 'All'], ['up', '▲ Bullish'], ['dn', '▼ Bearish']] } });
  makeCard(g, { key: 'sig_exits', title: 'Signals that just ended', range: false, render: renderSigExits });
  makeCard(g, { key: 'sig_context', title: 'Also on: no proven edge', range: false, render: renderSigContext });
  makeCard(g, { key: 'sig_divtop', title: 'Widest divergences', range: false, render: c => { const b = htmlBody(c); if (!SIG) return; setSource(c, 'Dashboard signal engine on Yahoo Finance prices; calculated');
    const ul = el('ul', { class: 'changes sig-list' }); for (const d of SIG.divergences.slice(0, 4)) ul.append(el('li', {}, el('a', { href: '#', text: `${d.name_b} vs ${d.name_a}: ${sign(d.z)}${fmtNum(Math.abs(d.z), 1)}σ`, onclick: e => { e.preventDefault(); state.sigDiv = SIG.divergences.indexOf(d); goSub('signals', 'Divergences'); } }),
      el('span', { class: 'muted small', text: ` · ${d.name_b} ${pctF1(d.ret_b)} vs implied ${pctF1(d.implied_b)} over 3 months` }))); b.append(ul);
    setNote(c, 'Pairs that usually move together, ranked by how far apart they are now (standard deviations of the usual gap). Beyond ±2σ is unusual.'); } });
  makeCard(g, { key: 'sig_table', title: 'All signals', wide: true, range: false, seg: { key: 'sigFam', select: true, label: 'Family', options: [['All', 'All families'], ['Tested leads', 'Tested leads'], ['Clean leads', 'Clean leads (no share prices)'], ['Regime', 'Regime'], ['Policy', 'Central bank pricing'], ['Stress', 'Stress'], ['Extremes', 'Extremes'], ['Trend', 'Trend'], ['Malaysia', 'Malaysia'], ['AI theme', 'AI theme'],
    ['US cycle', 'US cycle (leading indicators)'], ['Global breadth', 'Global breadth and money'], ['Inflation leads', 'Inflation leads'], ['Canaries', 'Market canaries'], ['Sentiment', 'Sentiment'], ['Seasonality', 'Seasonality']] }, render: renderSigTable });
  makeCard(g, { key: 'sig_detail', title: 'Signal detail', wide: true, defaultRange: 'MAX', render: renderSigDetail });
  makeCard(g, { key: 'sig_div', title: 'Divergence monitor', range: false, render: renderSigDiv });
  makeCard(g, { key: 'sig_divchart', title: 'Gap history', range: false, render: renderSigDivChart });
  makeCard(g, { key: 'sig_log', title: 'Live track record', wide: true, range: false, render: renderSigLog });
  makeCard(g, { key: 'sig_how', title: 'How the signals work', wide: true, range: false, render: renderSigHow });
  for (const k of ['sig_ideas', 'sig_context', 'sig_divtop', 'sig_table', 'sig_div', 'sig_log', 'sig_how']) { const r = cards[k].root; r.querySelector('[title^="Focus"]').hidden = true; const d = r.querySelector('[title^="Download chart as"]'); if (d) d.hidden = true; }
}
function renderSignals() { sigTiles(); renderPanel('signals'); }

// ------------------------------------------------------------------ WATCHLIST (Markets → Watchlist) and MODEL PORTFOLIO (Allocation → Model portfolio)
// Design plan 3, Step 2 (owner, 25 Nov 2026): the Idea log, House views and the Notebook were removed; the owner keeps those
// on a local drive. What was written there stays untouched in storage (the vault dialog exports it: vault.js, vaultExportOld).
// ---- individual tickers (Yahoo Finance via the daily refresh): loaded in the background
let TICK = null;
const tickId = sym => 'T_' + sym.replace(/[^A-Za-z0-9]/g, '_');
const TICK_SYM = {};   // upper-case symbol -> S id
async function loadTickers() {
  try { TICK = await loadJSON('data/tickers.json'); } catch (e) { TICK = null; return; }
  for (const [sym, x] of Object.entries(TICK.items || {})) {
    const id = tickId(sym);
    S[id] = { id, sym, label: `${x.name} (${sym})`, short: x.name, group: 'Tickers', kind: 'price', unit: x.ccy || '', ccy: x.ccy || '', exch: x.exch, type: x.type,
      source: `Yahoo Finance (${sym})`, stale: !!x.stale, mine: x.src === 'watchlist', t: x.d.map(d => d * DAY), v: x.v };
    TICK_SYM[sym.toUpperCase()] = id;
  }
  addBasket('MY_PLANT', CM_PLANT, 'Malaysia plantation basket', 'MYR'); addBasket('MY_TECH', CHIP_MY, 'Malaysia tech basket', 'MYR'); buildMySectorBaskets();
  if (['overview', 'weekly', 'correlation', 'markets', 'ai', 'asia', 'my', 'sg', 'us'].includes(state.tab)) renderTab();
}
const WATCH_KEY = 'sd-watch-v1';
function getWatch() { try { return JSON.parse(pstore().getItem(WATCH_KEY) || '[]'); } catch (e) { return state.watchMem || []; } }
function setWatch(list) { state.watchMem = list; try { pstore().setItem(WATCH_KEY, JSON.stringify(list)); } catch (e) { /* kept for this session only */ } }
function tickMarket(id) {
  const x = S[id], sym = x.sym;
  if (x.mine) return 'Added in watchlist.txt';
  if (x.type === 'CRYPTOCURRENCY' || /-USD$/.test(sym)) return 'Crypto';
  if (x.type === 'ETF') return 'ETFs';
  const suf = (sym.match(/\.([A-Z]+)$/) || [])[1];
  return { KL: 'Malaysia (Bursa)', SI: 'Singapore (SGX)', HK: 'Hong Kong', T: 'Japan', KS: 'Korea', TW: 'Taiwan', AX: 'Australia' }[suf] || 'US';
}
const TICK_ORDER = ['Added in watchlist.txt', 'Malaysia (Bursa)', 'Singapore (SGX)', 'US', 'ETFs', 'Hong Kong', 'Japan', 'Korea', 'Taiwan', 'Australia', 'Crypto'];
function tickRow(id, { star = true, end = state.latest } = {}) {
  const s = S[id], a = asOf(s, end); if (!a) return null;
  const ch = back => { const b = asOf(s, back); return b && b.t < a.t ? (a.v / b.v - 1) * 100 : null; };
  return { id, s, last: a.v, t: a.t, d1: a.i > 0 ? (a.v / s.v[a.i - 1] - 1) * 100 : null, w1: ch(a.t - 7 * DAY), m1: ch(addMonths(a.t, -1)),
    ytd: ch(Date.UTC(new Date(a.t).getUTCFullYear() - 1, 11, 31)), y1: ch(addMonths(a.t, -12)) };
}
function renderWatch(c) {
  const b = htmlBody(c);
  if (!TICK) { b.append(el('div', { class: 'empty', text: 'Loading ticker prices… (they arrive with the next daily refresh if this is the first time).' })); c.csv = null; return; }
  const mine = getWatch().filter(id => S[id]);
  const q = (state.watchQ || '').trim().toUpperCase().replace(/^\$/, '');
  const add = el('input', { type: 'search', placeholder: 'Find a ticker: $AAPL, 1155.KL, Maybank, DBS, Tencent…', value: state.watchQ || '', 'aria-label': 'Find a ticker', class: 'perf-search wide-search' });
  add.addEventListener('input', () => { state.watchQ = add.value; const pos = add.selectionStart; renderWatch(c); const n = c.root.querySelector('.wide-search'); n.focus(); n.setSelectionRange(pos, pos); });
  const edit = `https://github.com/${REPO_PATH}/edit/main/watchlist.txt`;
  b.append(el('div', { class: 'perf-bar' }, add, el('span', { class: 'muted small' }, 'Not listed? Add it to ', el('a', { href: edit, target: '_blank', rel: 'noopener', text: 'watchlist.txt on GitHub' }), ' (one ticker per line; it appears after the next daily refresh).')));
  const all = Object.values(TICK_SYM);
  const match = id => !q || S[id].sym.toUpperCase().includes(q) || S[id].short.toUpperCase().includes(q);
  const tbl = el('table', { class: 'perf watch asset-table' });
  const heads = ['', 'Ticker', 'Name', 'Last', '1D', '1W', '1M', 'YTD', '1Y', '3M'];
  tbl.append(el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i === 1 || i === 2 ? 'l' : '' })))));
  const tb = el('tbody'), pos = tok('--pos'), neg = tok('--neg'), csv = [['Ticker', 'Name', 'Currency', 'Last', '1D %', '1W %', '1M %', 'YTD %', '1Y %']];
  const heat = (v, sc) => v == null ? '' : `background:${hexA(v > 0 ? pos : neg, Math.min(1, Math.abs(v) / sc) * 0.42)}`;
  const pc = v => v == null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + fmtNum(Math.abs(v), 1) + '%';
  // views instead of 200 rows of folded groups: my stars, this week's movers, one market, or all; 25 rows at a time
  const views = [...(mine.length ? ['★ Mine'] : []), 'Movers', ...TICK_ORDER.filter(m => all.some(id => tickMarket(id) === m)), 'All'];
  if (!views.includes(state.watchView)) state.watchView = mine.length ? '★ Mine' : 'Movers';
  const chips = el('div', { class: 'seg-chips sub-chips' }, ...views.map(v => el('button', { type: 'button', text: v.replace(' (Bursa)', '').replace('Added in watchlist.txt', 'From watchlist.txt'),
    'aria-selected': String(!q && v === state.watchView), onclick: () => { state.watchView = v; state.watchShow = 25; state.watchQ = ''; renderWatch(c); } })));
  if (!q) b.append(chips);
  let ids;
  if (q) ids = all.filter(match);
  else if (state.watchView === '★ Mine') ids = mine;
  else if (state.watchView === 'Movers') {
    const rs = all.map(id => tickRow(id)).filter(r => r && r.w1 != null).sort((x, y) => y.w1 - x.w1);
    ids = [...rs.slice(0, 10), ...rs.slice(-10).reverse()].map(r => r.id);
  } else if (state.watchView === 'All') ids = all.slice().sort((x, y) => S[x].short.localeCompare(S[y].short));
  else ids = all.filter(id => tickMarket(id) === state.watchView).sort((x, y) => S[x].short.localeCompare(S[y].short));
  const rowsAll = ids.map(id => tickRow(id)).filter(Boolean), cap = state.watchShow || 25, rows = rowsAll.slice(0, cap);
  state.watchFirst = rows.length ? rows[0].id : null;   // the chart below shows it until a row is picked
  const sizes = [[3], [6], [10], [25], [30]];
  rows.forEach((r, k) => {
    if (!q && state.watchView === 'Movers' && (k === 0 || k === 10)) tb.append(el('tr', { class: 'grp' }, el('td', { colspan: heads.length, text: k === 0 ? 'Biggest risers this week' : 'Biggest fallers this week' })));
    const on = mine.includes(r.id);
    const starB = el('button', { type: 'button', class: 'star-b' + (on ? ' on' : ''), text: on ? '★' : '☆', title: on ? 'Remove from my watchlist' : 'Add to my watchlist',
      onclick: ev => { ev.stopPropagation(); const l = getWatch(); setWatch(on ? l.filter(x => x !== r.id) : [...l, r.id]); renderWatch(c); } });
    tb.append(el('tr', { class: 'row' + (state.watchSel === r.id ? ' sel' : ''), onclick: () => { state.watchSel = r.id; cards.idea_chart.render(); renderWatch(c); } },
      el('td', {}, starB), el('td', { class: 'l', text: r.s.sym }), el('td', { class: 'l nm', text: r.s.short + (r.s.stale ? ' (stale)' : '') }),
      el('td', { class: 'num', text: fmtNum(r.last, autoDec(r.last)) + ' ' + (r.s.ccy || '') }),
      ...[r.d1, r.w1, r.m1, r.ytd, r.y1].map((v, j) => moveCell({ kind: 'price' }, v, sizes[j][0], r.last)),
      el('td', { class: 'trend' }, sparkSVG(r.s, addMonths(r.t, -3), r.t) || '')));
  });
  for (const r of rowsAll) csv.push([r.s.sym, r.s.short, r.s.ccy, r.last, ...[r.d1, r.w1, r.m1, r.ytd, r.y1].map(v => v == null ? '' : v.toFixed(2))]);
  if (rowsAll.length > rows.length) tb.append(el('tr', { class: 'grp' }, el('td', { colspan: heads.length },
    el('button', { type: 'button', class: 'ghost more-btn', text: `Show ${Math.min(25, rowsAll.length - rows.length)} more (${rowsAll.length - rows.length} left)`, onclick: () => { state.watchShow = cap + 25; renderWatch(c); } }))));
  if (!rowsAll.length) tb.append(el('tr', {}, el('td', { colspan: heads.length, class: 'muted', text: q ? 'No ticker matches.' : 'Nothing here yet.' })));
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl));
  if (typeof vaultOn === 'function' && vaultOn() && !vaultOpen()) b.prepend(el('p', { class: 'muted small' }, '🔒 Your starred tickers are in your locked vault. ', el('button', { type: 'button', class: 'ghost', text: 'Unlock', onclick: () => vaultAsk() })));
  else if (!mine.length && !q) b.prepend(el('p', { class: 'muted small', text: 'Tip: tap ☆ to add a ticker to your watchlist (stored in this browser, encrypted once the private vault is set up); tap a row to chart it below.' }));
  c.csv = csv;
  setNote(c, `${all.length} tickers with daily closes from Yahoo Finance (built-in list: KLCI and STI constituents, US large caps, popular ETFs, key Hong Kong, Japan, Korea, Taiwan and Australia names, major crypto${(TICK.watchlist || []).length ? `; plus ${TICK.watchlist.length} from watchlist.txt` : ''}). Prices are last daily closes in each ticker's own currency, refreshed twice a day; not live quotes.` + ((TICK.failed || []).length ? ` Not found on Yahoo: ${TICK.failed.join(', ')}.` : ''));
}
function renderWatchChart(c) {   // the ticker picked in the watchlist, else the first starred one, else the list's first row
  const id = [state.watchSel, ...getWatch(), state.watchFirst].find(x => x && S[x]); if (!id) return setEmpty(c, TICK ? 'Tap a ticker in the list above to chart it.' : 'Loading ticker prices…');
  const s = S[id]; c.titleEl.textContent = `${s.short} (${s.sym})`; c.subEl.textContent = `Daily close, ${s.ccy || 'local currency'}. ${s.exch || ''}`;
  drawLines(c, [{ name: s.label, data: pts(s, state.from, state.to) }], { fmt: v => fmtNum(v, autoDec(v)) + ' ' + (s.ccy || ''), axisFmt: v => fmtNum(v, autoDec(v)), endLabels: false });
  setSource(c, `Yahoo Finance (${s.sym})`); setNote(c, 'The last 12 months unless you pick another range in the header; tickers carry up to about 3 years of history.');
}
function buildWatch() {   // card keys kept from the Idea log, so old CSV names and links still match
  const g = $('#mktCharts');
  makeCard(g, { key: 'idea_watch', range: false, title: 'Watchlist and ticker prices', wide: true, render: renderWatch });
  makeCard(g, { key: 'idea_chart', title: 'Ticker chart', wide: true, defaultRange: '1Y', render: renderWatchChart });
  const r = cards.idea_watch.root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true;
}
function buildAlloc() {   // Allocation: the Evidence board, In ringgit and Drawdowns (alloc.js), then Portfolio (port.js, Design plan 4)
  const g = $('#allocGrid');
  if (typeof buildEvidence === 'function') { buildEvidence(g); buildRinggit(g); buildDrawdowns(g); }   // alloc.js
  if (typeof buildPortfolio === 'function') buildPortfolio(g);   // port.js: saved portfolios, benchmark, tracking error (replaces the Model portfolio)
}

// ------------------------------------------------------------------ WEEKLY ONE-PAGE BRIEF
// Built from the data already on the dashboard, for the week ending on a Friday. Prints to one A4 page.
const WK_ROWS = [   // Design plan 2: 25 rows (the brief's scoreboard; the equity rows also feed weekLine)
  ['Equities', ['SPX', 'NDX', 'SX5E', 'NKY', 'CSI300', 'HSI', 'KOSPI', 'STI', 'KLCI']],
  ['Rates & credit', ['UST2Y', 'UST10Y', 'REAL10Y', 'MY_MGS_10Y', 'HY_OAS']],
  ['FX', ['DXY', 'EURUSD', 'USDJPY', 'USDCNY', 'USDSGD', 'USDMYR']],
  ['Commodities & vol', ['GOLD', 'BRENT', 'COPPER', 'BTC', 'VIX']],
];
const WK_LAB = { CSI300: 'CSI 300', UST2Y: 'UST 2Y', UST10Y: 'UST 10Y', REAL10Y: 'UST 10Y real', MY_MGS_10Y: 'MGS 10Y', HY_OAS: 'US HY spread', DXY: 'US Dollar Index', VIX: 'VIX', BTC: 'Bitcoin' };
const wkLab = id => WK_LAB[id] || S[id].label;
state.weekEnd = null;
function lastFriday(t) { const d = new Date(t).getUTCDay(); return t - ((d + 2) % 7) * DAY; }   // Friday on or before t
// Design plan 12, Step 3: FRED posts Treasury yields a business day late, so on Saturday its latest is Thursday's. The Treasury's own
// par curve (curves.json) has Friday's the same evening: the same figures from their publisher, a day sooner.
const WK_TSY = { UST2Y: ['US', 2], UST10Y: ['US', 10], REAL10Y: ['US_REAL', 10] }, wkSerCache = new Map();
function wkSer(id) {
  const s = S[id]; if (!WK_TSY[id] || !CURVES[WK_TSY[id][0]]) return s;
  const key = id + '|' + s.t.length; if (wkSerCache.has(key)) return wkSerCache.get(key);
  const cv = curveSeries(...WK_TSY[id]), last = s.t[s.t.length - 1], t = [...s.t], v = [...s.v];
  if (cv) cv.t.forEach((x, i) => { if (x > last && cv.v[i] != null) { t.push(x); v.push(cv.v[i]); } });
  const out = t.length > s.t.length ? { ...s, t, v, source: s.source + '; latest days from the US Treasury’s par yield curve' } : s;
  wkSerCache.set(key, out); return out;
}
function wkChange(id, end) {   // Design plan 13, Step 4: w is a futures row's week like for like (futWin), wq as quoted; YTD stays quoted
  const s = wkSer(id), a = asOf(s, end); if (!a) return null;
  const b = asOf(s, end - 7 * DAY), y = asOf(s, Date.UTC(new Date(end).getUTCFullYear() - 1, 11, 31));
  const f = b && b.t < a.t ? futWin(id, s, b, a) : null, fy = y && FUT_ROWS.includes(id) ? futRolls(id, y.t, a.t) : [];
  return { s, a, w: f ? f.v : null, wq: f ? f.q : null, roll: f && f.lfl ? { contract: f.contract, delivery: f.delivery, changes: f.rolls.map(x => x.date) } : null, fut: f,
    ytd: y ? chg(s, y.v, a.v) : null, ytdNote: fy.length ? futNote(id, { rolls: fy }) : '', late: a.t < end - DAY / 2 ? a.t : null };
}
const wkRollTxt = r => r.fut && futTag(r.s.id || '', r.fut) ? ` (one contract, ${r.fut.delivery}; ${futPct(r.fut.q)} as quoted)` : '';   // Copy as text
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function wkRow(id, end) {   // one scoreboard row: the figures from data; a faint tint on a 2σ week; the day of the figure when it is not the Friday's
  const r = wkChange(id, end); if (!r) return null;
  const z = moveZ(id, 1), big = z && Math.abs(z.z) >= 2, cls = v => v == null ? '' : v > 0 ? 'up' : v < 0 ? 'dn' : '';
  const last = r.s.kind === 'yield' ? fmtNum(r.a.v, 2) + '%' : fmtVal(r.s, r.a.v);
  const name = el('td', { text: wkLab(id) });
  if (r.late) name.append(' ', el('span', { class: 'wb2-day', text: WD[new Date(r.late).getUTCDay()], title: `Latest figure: ${nice(r.late)} (the Friday's is not published yet)` }));
  const tag = futTag(id, r.fut); if (tag) name.append(' ', tag);
  const tr = el('tr', { class: 'row', title: `${r.s.label}${z ? ` · 1W move ${zf(z.z)}σ vs its 5-year history` : ''}` }, name, el('td', { text: last }),
    el('td', { class: `${cls(r.w)}${big ? ' big' : ''}`, text: r.w == null ? '–' : fmtChg(r.s, r.w), title: futNote(id, r.fut) }), el('td', { class: cls(r.ytd), text: r.ytd == null ? '–' : fmtChg(r.s, r.ytd), title: r.ytdNote || '' }),
    el('td', {}, sparkSVG(r.s, addMonths(end, -3), end) || ''));
  return { tr, r, last, z };
}
function wkTakeaways(end) {   // Design plan 2: three short takeaways, each a label and at most two sentences
  const out = [], pct = r => r && r.w != null ? fmtChg(r.s, r.w) : '–', W = id => has(id) ? wkChange(id, end) : null;
  const eq = WK_ROWS[0][1].filter(id => has(id)).map(id => ({ id, r: wkChange(id, end) })).filter(x => x.r && x.r.w != null).sort((a, b) => b.r.w - a.r.w);
  if (eq.length) {
    const spx = W('SPX'), best = eq[0], asia = ['KLCI', 'STI'].filter(id => id !== best.id && has(id)).map(id => `${id === 'KLCI' ? 'the KLCI' : 'the STI'} ${pct(W(id))}`);
    out.push({ head: 'Equities', text: `S&P 500 ${pct(spx)} (${spx && spx.ytd != null ? fmtChg(spx.s, spx.ytd) : '–'} YTD). ${wkLab(best.id)} did best (${pct(best.r)})${asia.length ? '; ' + asia.join(', ') : ''}.` });
  }
  { let t = '';
    if (has('UST10Y')) { const t10 = W('UST10Y'), t2 = W('UST2Y'); t = `UST 10Y ${fmtNum(t10.a.v, 2)}% (${pct(t10)})` + (t2 ? `, 2Y ${fmtNum(t2.a.v, 2)}% (${pct(t2)})` : '') + '.'; }
    const now = fpSnap('now');
    if (now && now.path.length) t += ` Futures price ${now.path[0].odds.replace(' ~100%', '')} at the ${dShort(dayMs(now.path[0].d))} FOMC.`;
    if (t) out.push({ head: 'Rates & the Fed', text: t.trim() }); }
  { const parts = [];
    if (has('DXY')) parts.push(`DXY ${pct(W('DXY'))}` + (has('USDMYR') ? `; USD/MYR ${pct(W('USDMYR'))}` : '') + '.');
    const cm = [['GOLD', 'Gold'], ['COPPER', 'copper'], ['BRENT', 'Brent']].filter(([id]) => has(id)).map(([id, n]) => `${n} ${pct(W(id))}`);
    if (cm.length) parts.push(cm.join(', ') + '.');
    if (parts.length) out.push({ head: 'FX & commodities', text: parts.join(' ') }); }
  return out;
}
function wkTiles(end) {   // five tiles, one row: regime, stress, recession odds, Fed funds, VIX
  const out = [], add = (label, val, foot, tk) => out.push({ label, val, foot, tk });
  if (has('REG_QUAD')) { const q = asOf(S.REG_QUAD, end); add('Macro regime', QUADS[q.v].name, monthLab(q.t) + ' data', QUADS[q.v].tok); }
  if (has('STRESS_COMPOSITE')) { const a = asOf(S.STRESS_COMPOSITE, end), b = asOf(S.STRESS_COMPOSITE, end - 28 * DAY), [bl, tk] = legacyBand(a.v);
    add('Stress composite', `${Math.round(a.v)}`, bl.toLowerCase() + (b ? ` · 4w ${sign(a.v - b.v)}${fmtNum(Math.abs(a.v - b.v), 0)}` : ''), tk); }
  if (has('REC_PROB_NYF')) { const a = asOf(S.REC_PROB_NYF, end); add('Recession odds, 12m', fmtNum(a.v, 0) + '%', 'NY Fed curve model', null); }
  const now = fpSnap('now');
  if (FP && FP.target && FP.target[0] != null) add('Fed funds', `${fmtNum(FP.target[0], 2)}–${fmtNum(FP.target[1], 2)}%`, now && now.path.length ? `${dShort(dayMs(now.path[0].d))}: ${now.path[0].odds.replace(' ~100%', '')}` : '', null);
  if (has('VIX')) { const p = pctRank(S.VIX, end, 10); if (p) add('VIX', fmtNum(p.v, 1), `${ordinal(p.p)} pct (10y)`, '--' + stressBand(p.p)[0]); }
  return out;
}
// Asia focus: one row per market (policy or short rate, CPI, the currency and the main index over the week)
const WK_ASIA = [['Malaysia', 'MY_OPR', 'MY_CPI_YOY', ['USDMYR', 'USD/MYR'], ['KLCI', 'KLCI']], ['Singapore', 'SORA3M', 'SG_CORE_YOY', ['USDSGD', 'USD/SGD'], ['STI', 'STI']],
  ['China', 'CN_3M', 'CN_CPI_YOY', ['USDCNY', 'USD/CNY'], ['CSI300', 'CSI 300']], ['Japan', 'JP_CALL', 'JP_CORE_YOY', ['USDJPY', 'USD/JPY'], ['NKY', 'Nikkei']],
  ['Australia', 'AU_CASH', 'AU_TRIM_YOY', ['AUDUSD', 'AUD/USD'], ['AS51', 'ASX 200']]];
const WK_ASIA_IDS = ['KLCI', 'STI', 'CSI300', 'NKY', 'AS51', 'USDMYR', 'USDSGD', 'USDCNY', 'USDJPY', 'AUDUSD'];   // rows an Asia driver may name (also read by tools/brief-check.js)
function wkAsia(end) {
  const lv = (id, d) => { if (!has(id)) return null; const a = asOf(S[id], end); return a ? { txt: fmtNum(a.v, d) + '%', t: a.t, s: S[id] } : null; };
  const wk = ([id, n]) => { const r = has(id) ? wkChange(id, end) : null; return r && r.w != null ? { txt: `${n} ${fmtChg(r.s, r.w)}`, v: r.w } : null; };
  return WK_ASIA.map(([m, rate, cpi, fx, eq]) => ({ m, rate: lv(rate, 2), cpi: lv(cpi, 1), fx: wk(fx), eq: wk(eq) })).filter(r => r.rate || r.cpi || r.fx || r.eq);
}
function wkAhead(end) {
  if (!CAL || !CAL.events) return [];
  const a = end + 3 * DAY, b = end + 9 * DAY;   // Monday to Sunday after the Friday
  // a release whose date the dashboard only knows as a window (e.end) and whose figure is already out is not "ahead" (fix of 9 Dec
  // 2026: Australia's GDP, published on 2 Dec inside its 1–8 Dec window, was listed again for Monday 7 Dec)
  return CAL.events.filter(e => e.hi).map(e => { const [x, y] = calSpan(e); return { e, x, y }; })
    .filter(({ e, x, y }) => y >= a && x <= b && !(e.end && e.actual && x < a)).map(({ e, x }) => ({ e, day: Math.max(x, a) }))
    .sort((p, q) => (p.day - q.day) || (p.e.kind === 'Policy' ? -1 : 1) || (p.e.sgt || '99').localeCompare(q.e.sgt || '99'));
}
function buildWeekly() {
  const panel = $('#tab-weekly');
  const sel = el('select', { 'aria-label': 'Week ending', id: 'wkSel' });
  sel.addEventListener('change', () => { state.weekEnd = +sel.value; renderWeekly(); });
  const copy = el('button', { class: 'ghost', type: 'button', text: 'Copy as text', title: 'Plain text of the page that is open, for an email or chat' });
  const wkText = () => (state.sub.weekly || 0) === 0 ? state.whyText : state.weekText;
  copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(wkText() || ''); copy.textContent = 'Copied'; setTimeout(() => copy.textContent = 'Copy as text', 1500); } catch (e) { alert(wkText()); } });
  const both = el('button', { class: 'ghost', type: 'button', text: 'Print both', title: 'Both pages, one A4 sheet each',
    onclick: () => { panel.classList.add('print-both'); window.print(); setTimeout(() => panel.classList.remove('print-both'), 500); } });
  panel.append(el('div', { class: 'controls wk-controls' },
    el('label', {}, 'Week ending ', sel),
    el('button', { type: 'button', text: '⎙ Print / save as PDF', title: 'Prints the page that is open, on one A4 sheet', onclick: () => window.print() }), both, copy,
    el('span', { class: 'muted small', text: 'One A4 page each. Figures from this dashboard’s data; “why” lines from the reports they link.' })),
    el('article', { class: 'wb wb2', id: 'wkWhy' }), el('article', { class: 'wb', id: 'wkPage' }));
}
// Design plan 12, Step 3: "What moved and why". The figures are the dashboard's own; the summary and the "what drove it" lines come
// from the week's file, docs/brief/YYYY-MM-DD.json (the Friday), written by a scheduled Claude task each Sunday from dated public
// reports, each line with its sources (tools/brief/WRITER.md). A file is shown only for its own week. Text is always set as text.
const WK_BLOCKS = [['Equities', 'equities', 'SPX'], ['Rates & credit', 'rates', 'UST10Y'], ['FX', 'fx', 'DXY'], ['Commodities & vol', 'commodities', 'BRENT']];
const BRIEF = { index: undefined, weeks: {}, busy: false };
function briefLoad(week) {
  if (BRIEF.busy) return; BRIEF.busy = true;
  const done = () => { BRIEF.busy = false; if (state.tab === 'weekly') renderWeekly(); };
  if (BRIEF.index === undefined) { fetch('brief/index.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : { weeks: [] }).then(j => { BRIEF.index = Array.isArray(j.weeks) ? j.weeks : []; }).catch(() => { BRIEF.index = []; }).finally(done); return; }
  fetch(`brief/${week}.json`, { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).then(j => { BRIEF.weeks[week] = j && j.week_end === week ? j : null; }).catch(() => { BRIEF.weeks[week] = null; }).finally(done);
}
function briefFor(end) {   // {st: 'loading' | 'ok' | 'pending' | 'none', b}
  const week = iso(end);
  if (BRIEF.index === undefined) { briefLoad(week); return { st: 'loading' }; }
  if (BRIEF.index.includes(week)) {
    if (!(week in BRIEF.weeks)) { briefLoad(week); return { st: 'loading' }; }
    if (BRIEF.weeks[week]) return { st: 'ok', b: BRIEF.weeks[week] };
  }
  return { st: end >= lastFriday(state.latest) ? 'pending' : 'none' };
}
const wkSrcDate = d => { const t = Date.parse(d); return isNaN(t) ? String(d || '') : dShort(t); };
function wkDrivers(B, key, ids, txt, g) {   // one group's lines in the "What drove it" column (null when it has none)
  const ul = el('ul');
  if (B.st !== 'ok') return null;
  const D = (B.b.blocks || {})[key] || [];
  for (const d of D.slice(0, 3)) {
    const li = el('li', {}, el('b', { text: String(d.about || '') + ' ' }), String(d.text || '') + ' ');
    if (d.flag) li.append(el('span', { class: 'wb2-flag', text: String(d.flag) }), ' ');
    (d.sources || []).slice(0, 3).forEach((s, i, all) => { const ok = /^https:\/\//.test(String(s.u || ''));
      li.append(el('span', { class: 'wb2-src' }, ok ? el('a', { href: s.u, target: '_blank', rel: 'noopener noreferrer', text: String(s.p || '') }) : String(s.p || ''), ` · ${wkSrcDate(s.d)}${i < all.length - 1 ? ';' : ''}`), ' '); });
    ul.append(li);
    txt.push(`  ${d.about} ${d.text}${d.flag ? ` [${d.flag}]` : ''} (${(d.sources || []).map(s => `${s.p}, ${wkSrcDate(s.d)}: ${s.u}`).join('; ')})`);
  }
  for (const id of (B.b.none || []).filter(id => ids.includes(id))) { const t = `${has(id) ? wkLab(id) : id}: no driver found in the reports searched.`; ul.append(el('li', { class: 'none', text: t })); txt.push('  ' + t); }
  return ul.children.length ? el('div', { class: 'wb2-grp' }, el('div', { class: 'wb2-gh', text: g }), ul) : null;
}
function wkPick(ids, anchor) {   // the group's main market plus the four largest moves against their own five-year history, in scoreboard order
  const ok = ids.filter(id => has(id)), z = id => { const m = moveZ(id, 1); return m ? Math.abs(m.z) : 0; };
  const an = ok.includes(anchor) ? anchor : null, rest = ok.filter(id => id !== an).sort((a, b) => z(b) - z(a)).slice(0, an ? 4 : 5);
  const keep = new Set([an, ...rest]); return ok.filter(id => keep.has(id));
}
function renderWhy(end) {
  const page = $('#wkWhy'); if (!page) return; page.replaceChildren();
  const yr = new Date(end).getUTCFullYear(), txt = [], B = briefFor(end), latest = lastFriday(state.latest);
  page.append(el('header', { class: 'wb-head' },
    el('div', {}, el('h2', { text: 'Weekly brief: what moved and why' }), el('div', { class: 'muted', text: `Week to Friday ${dShort(end)} ${yr}` })),
    el('div', { class: 'muted small', text: `Data as of ${nice(Math.min(end, state.latest))}` })));
  txt.push(`WEEKLY BRIEF: WHAT MOVED AND WHY, week to Fri ${dShort(end)} ${yr}`, '');
  const w = weekLine(end);
  if (w) { page.append(lineEl('p', w, { class: 'wb-lead' })); txt.push(w.text, ''); }
  if (B.st === 'ok') {
    page.append(el('p', { class: 'wb2-sum', text: String(B.b.summary || '') }));
    const wr = Date.parse(B.b.written), by = `Summary and “why” lines drafted by Claude${isNaN(wr) ? '' : ` on ${WD[new Date(wr).getUTCDay()]} ${dShort(wr)}`} from the reports linked; figures are the dashboard’s own data. Attribution, not advice.`;
    page.append(el('p', { class: 'wb2-by', text: by }));
    for (const n of (B.b.notes || []).slice(0, 2)) page.append(el('p', { class: 'wb2-by', text: 'Note: ' + String(n) }));
    txt.push(String(B.b.summary || ''), by, ...(B.b.notes || []).map(n => 'Note: ' + n), '');
  } else page.append(el('p', { class: 'wb2-by', text: B.st === 'loading' ? 'Loading the week’s drivers…' : B.st === 'pending' ? 'The summary and the “what drove it” lines for this week are written on Sunday afternoon, Malaysia time, from dated public reports; the figures below are already final.' : 'No summary or drivers were written for this week; the figures below are the dashboard’s own.' }));
  // two columns: the tables down the left, the drivers down the right under their group's name (the page is as tall as the longer)
  const left = el('div', { class: 'wb2-tables' }), right = el('div', { class: 'wb2-why' }, el('div', { class: 'wb2-whyh', text: 'What drove it' }));
  page.append(el('div', { class: 'wb2-cols' }, left, right));
  const keep = state.to; state.to = end;
  for (const [g, key, anchor] of WK_BLOCKS) {
    const ids = (WK_ROWS.find(x => x[0] === g) || [])[1] || [], pick = wkPick(ids, anchor); if (!pick.length) continue;
    const tb = el('tbody'); txt.push(g.toUpperCase());
    for (const id of pick) { const x = wkRow(id, end); if (!x) continue; tb.append(x.tr); txt.push(`  ${wkLab(id)}: ${x.last}, ${x.r.w == null ? '–' : fmtChg(x.r.s, x.r.w)} on the week${wkRollTxt(x.r)}`); }
    const tbl = el('table', { class: 'perf' }, el('thead', {}, el('tr', {}, ...[g, 'Last', '1W', 'YTD', '3M'].map(h => el('th', { text: h })))), tb);
    left.append(tbl); const d = wkDrivers(B, key, ids, txt, g); if (d) right.append(d); txt.push('');
  }
  state.to = keep;
  const asia = wkAsia(end);
  if (asia.length) {
    const cls = v => v == null ? '' : v > 0 ? 'up' : v < 0 ? 'dn' : '';
    const at = el('table', { class: 'perf' }, el('thead', {}, el('tr', {}, ...['Asia focus', 'Rate', 'CPI', 'FX, 1W', 'Equities, 1W'].map(h => el('th', { text: h })))),
      el('tbody', {}, ...asia.map(r => el('tr', { class: 'row' }, el('td', { text: r.m }),
        el('td', { text: r.rate ? r.rate.txt : '–', title: r.rate ? `${r.rate.s.label} · ${nice(r.rate.t)}` : '' }), el('td', { text: r.cpi ? r.cpi.txt : '–', title: r.cpi ? `${r.cpi.s.label} · ${monthLab(r.cpi.t)}` : '' }),
        el('td', { text: r.fx ? r.fx.txt : '–' }), el('td', { class: r.eq ? cls(r.eq.v) : '', text: r.eq ? r.eq.txt : '–' })))));
    txt.push('ASIA FOCUS', ...asia.map(r => `  ${r.m}: ${r.fx ? r.fx.txt : '–'}, ${r.eq ? r.eq.txt : '–'}`));
    left.append(at); const d = wkDrivers(B, 'asia', WK_ASIA_IDS, txt, 'Asia'); if (d) right.append(d); txt.push('');
  }
  if (B.st !== 'ok') right.append(el('p', { class: 'wb2-wait', text: B.st === 'loading' ? 'Loading…' : B.st === 'pending' ? 'Drivers for this week are written on Sunday afternoon, Malaysia time, from dated public reports.' : 'No drivers were written for this week.' }));
  else if (right.children.length === 1) right.append(el('p', { class: 'wb2-wait', text: 'No move this week needed explaining.' }));
  page.append(el('p', { class: 'muted small wb-note', text: 'Each table: the main market and the week’s four largest moves against their own five-year history (all 25 on the Scoreboard). Yields and spreads in bp; 1W = Fri to Fri; tint = 2σ; a day tag = that day’s figure.' }));
  // data out this week (from the calendar: high-importance releases with their actual figure), beside the week ahead
  const out = !CAL || !CAL.events ? [] : CAL.events.filter(e => e.hi && e.actual != null && e.actual !== '').map(e => ({ e, t: Date.parse(e.d + 'T00:00:00Z') }))
    .filter(x => x.t > end - 7 * DAY && x.t <= end).sort((p, q) => q.t - p.t).slice(0, 7);
  // a release dated only by its usual window shows the window, never the window's first day as if it were the release day
  const span = (a, b) => new Date(a).getUTCMonth() === new Date(b).getUTCMonth() ? `${new Date(a).getUTCDate()}–${dShort(b)}` : `${dShort(a)}–${dShort(b)}`;
  const relDay = (e, t) => e.end ? el('span', { class: 'm', text: span(t, dayMs(e.end)), title: 'Released inside this window: the agency publishes no calendar the dashboard can read, so the exact day is not known here' })
    : el('span', { class: 'm', text: `${WD[new Date(t).getUTCDay()]} ${dShort(t)}` });
  const rel = el('ul', { class: 'rows cal rel' }, ...out.map(({ e, t }) => el('li', {}, relDay(e, t),
    el('span', { class: 't', title: `${e.region}: ${e.name}` }, el('span', { class: 'm', text: e.region + ' · ' }), e.name + (e.period ? ` (${e.period})` : '')),
    el('span', { class: 'm' }, el('b', { class: 'act', text: String(e.actual) }), e.prev ? `  prev ${e.prev}` : ''))));
  if (out.length) txt.push('DATA OUT THIS WEEK', ...out.map(({ e, t }) => `  ${e.end ? span(t, dayMs(e.end)) : dShort(t)} ${e.region}: ${e.name}${e.period ? ` (${e.period})` : ''} ${e.actual}${e.prev ? ` (prev ${e.prev})` : ''}`), '');
  const ah = wkAhead(end), cal = el('ul', { class: 'rows cal' }); let day = null, nRows = 0, shown = 0;
  for (const { e, day: d } of ah) {
    if (nRows + (d !== day ? 2 : 1) > 6) break;
    if (d !== day) { day = d; cal.append(el('li', { class: 'day', text: dLong(d) })); nRows++; }
    nRows++; shown++;
    cal.append(el('li', {}, el('span', { class: 'm', text: (e.sgt || '').replace(' (+1 day)', '⁺¹') || '–' }), el('span', { class: 't', title: `${e.region}: ${e.name}` }, el('span', { class: 'm', text: e.region + ' · ' }), e.name),
      el('span', { class: 'm', text: e.prev ? `prev ${e.prev}` : '' })));
  }
  if (ah.length) txt.push('WEEK AHEAD (SGT)', ...ah.map(({ e, day: d }) => `  ${dLong(d)} ${e.sgt || ''} ${e.region}: ${e.name}${e.prev ? ` (prev ${e.prev})` : ''}`), '');
  const more = ah.length > shown ? el('p', { class: 'muted small wb-note' }, `+${ah.length - shown} more: `, el('a', { href: '#', text: 'the full week on the Scoreboard', onclick: ev => { ev.preventDefault(); setSub('weekly', 1); } })) : '';
  page.append(el('div', { class: 'wb2-bot' },
    el('div', {}, el('h3', { text: 'Data out this week' }), out.length ? rel : el('p', { class: 'muted small', text: 'No high-importance release with a figure this week.' })),
    el('div', {}, el('h3', { text: 'Week ahead (SGT)' }), ah.length ? cal : el('p', { class: 'muted small', text: 'No calendar loaded.' }), more)));
  page.append(el('footer', { class: 'wb-foot', text: 'Figures: Yahoo Finance, FRED, the US Treasury, Bank Negara Malaysia, SingStat, DOSM, the RBA, the Bank of Japan, the OECD, the dashboard’s calendar. “What drove it”: drafted each Sunday by Claude from the dated public reports linked (two reports, or one first-hand source, that agree with these figures). Facts and attributed reports, not investment advice.' }));
  txt.push('Figures from the Strategist Dashboard’s data; “why” lines drafted by Claude from the reports linked. Facts and attributed reports, not investment advice.');
  state.whyText = txt.join('\n');
}
const WK_CAL_ROWS = 11;   // the Weekly brief's week-ahead list: event rows plus day headings
function renderWeekly() {   // Design plan 2, Step 2 (reference: design/weekly-brief.html)
  const sel = $('#wkSel'), latest = lastFriday(state.latest);
  if (!sel.options.length) for (let k = 0; k < 12; k++) { const t = latest - k * 7 * DAY; sel.append(el('option', { value: t, text: `Fri ${dShort(t)} ${new Date(t).getUTCFullYear()}` + (k === 0 ? ' (latest)' : '') })); }
  const end = state.weekEnd || latest; sel.value = end;
  try { renderWhy(end); } catch (e) { console.error('weekly why', e); }
  const page = $('#wkPage'); page.replaceChildren();
  const yr = new Date(end).getUTCFullYear(), txt = [];
  // masthead
  page.append(el('header', { class: 'wb-head' },
    el('div', {}, el('h2', { text: 'Weekly brief: scoreboard' }), el('div', { class: 'muted', text: `Week to Friday ${dShort(end)} ${yr}` })),
    el('div', { class: 'muted small', text: `Data as of ${nice(Math.min(end, state.latest))}` })));
  txt.push(`WEEKLY STRATEGIST BRIEF: week to Fri ${dShort(end)} ${yr}`, '');
  // the week in one sentence (the same rules as the Strategist View's lead)
  const w = weekLine(end);
  if (w) { page.append(lineEl('p', w, { class: 'wb-lead' })); txt.push(w.text, ''); }
  // three takeaways
  const tk = wkTakeaways(end);
  page.append(el('ul', { class: 'wb-take' }, ...tk.map(t => el('li', {}, el('b', { text: t.head }), t.text))));
  txt.push(...tk.map(t => `${t.head.toUpperCase()}: ${t.text}`), '');
  // five tiles
  const tiles = wkTiles(end);
  page.append(el('div', { class: 'kpis' }, ...tiles.map((t, i) => el('div', { class: 'kpi' + (i ? '' : ' first') }, el('div', { class: 'k-label', text: t.label }),
    el('div', { class: 'k-value' }, t.tk ? el('span', { class: 'qdot', style: `background:${tok(t.tk)}` }) : '', t.val), el('div', { class: 'k-delta', text: t.foot })))));
  txt.push(tiles.map(t => `${t.label}: ${t.val}${t.foot ? ` (${t.foot})` : ''}`).join(' · '), '');
  const left = el('div', {}), right = el('div', {});
  page.append(el('div', { class: 'wb-cols' }, left, right));
  // scoreboard: numbers in blue or red; a faint tint only on a 1W move of 2σ or more for that asset
  const keep = state.to; state.to = end;
  const tbl = el('table', { class: 'perf' });
  tbl.append(el('thead', {}, el('tr', {}, ...['Asset', 'Last', '1W', 'YTD', '3M'].map(h => el('th', { text: h })))));
  const tb = el('tbody'), cls = v => v == null ? '' : v > 0 ? 'up' : v < 0 ? 'dn' : '';
  txt.push('SCOREBOARD (last, 1W, YTD)');
  for (const [g, ids] of WK_ROWS) {
    const ok = ids.filter(id => has(id)); if (!ok.length) continue;
    tb.append(el('tr', { class: 'grp' }, el('td', { colspan: 5, text: g })));
    for (const id of ok) {
      const x = wkRow(id, end); if (!x) continue;
      tb.append(x.tr);
      txt.push(`  ${wkLab(id)}: ${x.last}, ${x.r.w == null ? '–' : fmtChg(x.r.s, x.r.w)}${wkRollTxt(x.r)}, ${x.r.ytd == null ? '–' : fmtChg(x.r.s, x.r.ytd)} YTD`);
    }
  }
  tbl.append(tb);
  left.append(el('h3', { text: 'Cross-asset scoreboard' }), tbl,
    el('p', { class: 'muted small wb-note', text: 'Local currency; yields, spreads in bp; VIX in points; 1W = Fri to Fri; tint = a 2σ move.' }));
  txt.push('');
  // Asia focus
  const asia = wkAsia(end);
  if (asia.length) {
    const at = el('table', { class: 'perf' });
    at.append(el('thead', {}, el('tr', {}, ...['Market', 'Rate', 'CPI', 'FX, 1W', 'Equities, 1W'].map(h => el('th', { text: h })))));
    at.append(el('tbody', {}, ...asia.map(r => el('tr', { class: 'row' }, el('td', { text: r.m }),
      el('td', { text: r.rate ? r.rate.txt : '–', title: r.rate ? `${r.rate.s.label} · ${nice(r.rate.t)}` : '' }), el('td', { text: r.cpi ? r.cpi.txt : '–', title: r.cpi ? `${r.cpi.s.label} · ${monthLab(r.cpi.t)}` : '' }),
      el('td', { text: r.fx ? r.fx.txt : '–' }), el('td', { class: r.eq ? cls(r.eq.v) : '', text: r.eq ? r.eq.txt : '–' })))));
    right.append(el('h3', { text: 'Asia focus' }), at,
      el('p', { class: 'muted small wb-note', text: 'Rate: OPR, 3M SORA, China 3M interbank, Japan call rate, RBA cash rate. CPI: headline; Singapore MAS core, Japan core, Australia trimmed mean.' }));
    txt.push('ASIA FOCUS', ...asia.map(r => `  ${r.m}: rate ${r.rate ? r.rate.txt : '–'}, CPI ${r.cpi ? r.cpi.txt : '–'}, ${r.fx ? r.fx.txt : '–'}, ${r.eq ? r.eq.txt : '–'}`), '');
  }
  // most unusual moves
  const mv = movers(1).slice(0, 5); state.to = keep;
  if (mv.length) {
    right.append(el('h3', { text: 'Most unusual moves' }), el('ul', { class: 'rows mv' }, ...mv.map(r => { const s = S[r.id];
      return el('li', {}, el('span', { class: 't' }, s.label, ...(futTag(r.id, r.roll) ? [' ', futTag(r.id, r.roll)] : [])), el('span', { class: 'n ' + (r.chg >= 0 ? 'up' : 'dn'), text: fmtMove(s, r.chg) }),
        el('span', { class: 'm', text: zf(r.z).replace(/(\.\d)\d$/, '$1') + 'σ' }),
        el('span', { class: 'sig-bar' }, el('i', { class: r.z >= 0 ? 'up' : 'dn', style: `width:${Math.min(50, Math.abs(r.z) / 8 * 50).toFixed(0)}%` }))); })));
    txt.push('MOST UNUSUAL MOVES (vs 5-year weekly norm)', ...mv.map(r => `  ${S[r.id].label} ${fmtMove(S[r.id], r.chg)} (${zf(r.z)}σ)`), '');
  }
  // signals to watch (current engine run; only on the latest week) and the leading-indicator line
  const sw = SIG && end >= latest ? SIG.ideas.filter(g => g.net > 0).slice(0, 3) : [];
  const ls = typeof lbSummary === 'function' && end >= latest ? lbSummary() : null;
  if (sw.length || ls) {
    const ul = el('ul', { class: 'rows sg' }, ...sw.map(g => { const x = sigById(g.signals[0]), up = sigSide(g) > 0;
      return el('li', {}, el('span', { class: 'dir ' + (up ? 'up' : 'dn'), text: up ? '▲' : '▼' }), el('span', { class: 't', text: sigHeadline(g, x.best_h).replace(/ \(\d+ months?\)$/, ''), title: sigHeadline(g, x.best_h) }),
        el('span', { class: 'm', text: `${x.best_h}m · ${x.tier === 'Tested edge' ? 'tested' : x.tier === 'Thin evidence' ? 'thin' : 'context'}` })); }));
    if (ls) ul.append(el('li', {}, el('span', { class: 'dir', text: '◆' }), el('span', { class: 't', text: 'Leads: ' + ls, title: 'Leads: ' + ls }), el('span', { class: 'm', text: 'Leading board' })));
    right.append(el('h3', { text: 'Signals to watch' }), ul);
    txt.push('SIGNALS TO WATCH (research prompts, not recommendations)', ...sw.map(g => '  ' + sigHeadline(g, sigById(g.signals[0]).best_h)), ...(ls ? ['  Leads: ' + ls] : []), '');
  }
  // week ahead: at most eight key events after the Friday, and at most WK_CAL_ROWS list rows with the day headings (8 Dec 2026: a
  // week whose events fell on four days made the brief 6px taller than its 1,500px cap)
  const ah = wkAhead(end);
  const cal = el('ul', { class: 'rows cal' }); let day = null, nRows = 0, shown = 0;
  for (const { e, day: d } of ah) {
    if (shown >= 8 || nRows + (d !== day ? 2 : 1) > WK_CAL_ROWS) break;
    if (d !== day) { day = d; cal.append(el('li', { class: 'day', text: dLong(d) })); nRows++; }
    nRows++; shown++;
    cal.append(el('li', {}, el('span', { class: 'm', text: (e.sgt || '').replace(' (+1 day)', '⁺¹') || '–' }), el('span', { class: 't', title: `${e.region}: ${e.name}` }, el('span', { class: 'm', text: e.region + ' · ' }), e.name),
      el('span', { class: 'm', text: e.prev ? `prev ${e.prev}` : e.end ? `${dShort(calSpan(e)[0])}–${dShort(calSpan(e)[1])}` : '' })));
  }
  right.append(el('h3', { text: 'Week ahead (SGT)' }), ah.length ? cal : el('p', { class: 'muted small', text: 'No calendar loaded.' }));
  if (ah.length > shown) right.append(el('p', { class: 'muted small wb-note', text: `+${ah.length - shown} more on the Calendar page.` }));
  txt.push('WEEK AHEAD (SGT)', ...ah.map(({ e, day: d }) => `  ${dLong(d)} ${e.sgt || ''} ${e.region}: ${e.name}${e.prev ? ` (prev ${e.prev})` : ''}`), '');
  page.append(el('footer', { class: 'wb-foot', text: 'Sources: Yahoo Finance, FRED (Federal Reserve, BLS, BEA, ICE BofA), US Treasury, Bank Negara Malaysia, MAS/SingStat, DOSM, RBA, Bank of Japan, OECD, CBOT fed funds futures. Generated from public data by the Strategist Dashboard; facts only, not investment advice.' }));
  state.weekText = txt.join('\n');
}

// ------------------------------------------------------------------ CENTRAL BANK WATCH
// Free market gauges for banks without fed-funds-style futures: money-market and bond-curve rates.
// Money-market rates (interbank, bank bills) carry a credit premium, so their spread to the policy rate is judged
// against its "normal" premium: the median spread in past periods when the policy rate did not change over the
// tenor's horizon. Government-curve rates (JGBs, euro AAA forwards, Australian bonds) carry little premium at short
// horizons, so their spread is read as is. Never turned into a probability.
const CBS = {
  // Design plan 10, Step 1 (7 Dec 2026): the KLIBOR fixing (daily from 2005) in place of the traded interbank rates (from Dec 2023 on file, and quoted
  // only on days a tenor traded), so the "normal" premium is measured over two decades
  BNM: { name: 'Bank Negara Malaysia', short: 'BNM', sub: 'BNM', policy: 'MY_OPR', policyLab: 'OPR', infl: 'MY_CPI_YOY', head: 'MY_KLIBOR_3M', headLab: '3-month KLIBOR',
    tenors: [['MY_KLIBOR_1M', 1, '1M'], ['MY_KLIBOR_3M', 3, '3M'], ['MY_KLIBOR_6M', 6, '6M']], cal: 'BNM', gaugeLab: '3M KLIBOR − OPR', gShort: '3M KLIBOR',
    src: 'Bank Negara Malaysia (OPR; KLIBOR from its open data portal, data.bnm.gov.my)' },
  RBA: { name: 'Reserve Bank of Australia', short: 'RBA', sub: 'RBA', policy: 'AU_CASH', policyLab: 'cash rate', infl: 'AU_CPI_YOY', head: 'AU_BB_3M', headLab: '3-month bank bill',
    tenors: [['AU_BB_1M', 1, '1M'], ['AU_BB_3M', 3, '3M'], ['AU_BB_6M', 6, '6M'], ['AU_2Y', 24, '2Y'], ['AU_3Y', 36, '3Y']], cal: 'RBA', gaugeLab: '3M bank bill − cash rate', gShort: '3M bills',
    src: 'Reserve Bank of Australia (tables F1, F2)' },
  BoJ: { name: 'Bank of Japan', short: 'BoJ', sub: 'BoJ', policy: 'JP_CALL', policyLab: 'call rate', infl: 'JP_CPI_YOY', head: 'JP_GB_2Y', headLab: '2-year JGB',
    tenors: [['JP_GB_1Y', 12, '1Y'], ['JP_GB_2Y', 24, '2Y']], cal: 'BoJ', gaugeLab: '2Y JGB − call rate', gShort: '2Y JGB',
    src: 'Bank of Japan (call rate); Ministry of Finance Japan (JGB yields)' },
  ECB: { name: 'European Central Bank', short: 'ECB', sub: 'ECB', policy: 'EA_DFR', policyLab: 'deposit rate', infl: 'EA_HICP_YOY', head: 'EA_FWD_1Y', headLab: '1-year-ahead forward',
    tenors: [['EA_FWD_3M', 3, '3M fwd'], ['EA_FWD_6M', 6, '6M fwd'], ['EA_FWD_1Y', 12, '1Y fwd'], ['EA_FWD_2Y', 24, '2Y fwd']], cal: 'ECB', gaugeLab: '1Y-ahead forward − deposit rate', gShort: '1Y fwd',
    src: 'ECB Data Portal (deposit facility rate; AAA government curve instantaneous forwards)' },
};
const CB_DEAD = 15;   // bp either side of normal that still reads "on hold"
const CB_GOV = /^(JP_GB_|EA_FWD_|AU_2Y|AU_3Y)/;   // government-curve tenors: premium taken as 0
const cbNormCache = new Map();
function cbNormal(k, tid) {   // {v: bp, how: text} — the tenor's usual spread to the policy rate when no move is coming
  const key = k + '|' + tid; if (cbNormCache.has(key)) return cbNormCache.get(key);
  const C = CBS[k], ten = C.tenors.find(x => x[0] === tid), m = ten ? ten[1] : 3;
  let out;
  if (CB_GOV.test(tid)) out = { v: 0, how: 'government curve: little term premium at this horizon, so read as is' };
  else {
    const sp = cbSpreadSeries(k, tid), P = S[C.policy], xs = []; let first = null;
    if (sp) { const end = P.t[P.t.length - 1], from = addMonths(end, -120);
      for (let i = 0; i < sp.t.length; i += 5) { const t = sp.t[i], h = addMonths(t, m); if (t < from || h > end) continue;
        const a = idxLE(P, t), b = idxLE(P, h); if (a < 0) continue;
        let lo = P.v[a], hi = P.v[a]; for (let j = a; j <= b; j++) { lo = Math.min(lo, P.v[j]); hi = Math.max(hi, P.v[j]); }
        if (hi - lo <= 0.05) { xs.push(sp.v[i]); if (first == null) first = t; } } }
    if (xs.length >= 10) { xs.sort((x, y) => x - y); out = { v: xs[Math.floor(xs.length / 2)], how: `median spread in ${xs.length} weeks since ${new Date(first).getUTCFullYear()} when the ${C.policyLab} did not change over the next ${m} month${m > 1 ? 's' : ''}` }; }
    else out = null;   // too little history to estimate a premium: leave this tenor out
  }
  cbNormCache.set(key, out); return out;
}
const CB_LAG = { ECB: 7, RBA: 1, BoJ: 1, BNM: 0 };   // days from decision to the policy-rate series moving
function cbMeetings(k, from, to) {   // decisions whose new rate takes effect inside (from, to]: [{ d: decision day, t: effective day }]
  const sch = CAL && CAL.schedules && CAL.schedules[CBS[k].cal]; if (!sch) return null;
  return sch.map(d => ({ d: dayMs(d), t: dayMs(d) + (CB_LAG[k] || 0) * DAY })).filter(x => x.t > from && x.t <= to); }
function cbSchedEnd(k) { const sch = CAL && CAL.schedules && CAL.schedules[CBS[k].cal]; return sch && sch.length ? dayMs(sch[sch.length - 1]) : null; }
// Turn a tenor's excess over its normal spread into the move it implies per meeting, using the real decision dates
// inside the tenor. Term rates average over their term, so a meeting late in the term barely moves them: a 25bp hike
// 72 days into a 92-day rate adds only ~5bp. If the excess would need more than 50bp per meeting, it is not rate pricing.
function cbImplied(k, tid, t = state.latest) {
  const C = CBS[k], ten = C.tenors.find(x => x[0] === tid), sp = cbSpreadSeries(k, tid), nm = cbNormal(k, tid);
  if (!ten || !sp || !nm) return null;
  const a = asOf(sp, t); if (!a) return null;
  const end = addMonths(a.t, ten[1]), ms = cbMeetings(k, a.t, end); if (!ms) return null;
  const fwd = /^EA_FWD_/.test(tid);   // an instantaneous forward counts every meeting before its horizon in full
  const w = ms.reduce((x, m) => x + (fwd ? 1 : (end - m.t) / (end - a.t)), 0), ex = a.v - nm.v, per = w > 0 ? ex / w : null, se = cbSchedEnd(k);
  return { ex, w, n: ms.length, first: ms.length ? ms[0].d : null, per, beyond: se != null && end > se ? se : null,
    ok: Math.abs(ex) <= CB_DEAD || (per != null && Math.abs(per) <= 50) };
}
// Design plan 11, Step 0: if the KLIBOR file is ever missing, the BNM gauge falls back to the API's traded interbank rates (as the
// hedging card does, RG_MY3M), labelled as such, so Central banks → BNM, its Policy monitor row and the Weekly brief line still draw
const CB_BNM_IB = { head: 'MY_IB_3M', headLab: '3-month interbank', tenors: [['MY_IB_1M', 1, '1M'], ['MY_IB_3M', 3, '3M'], ['MY_IB_6M', 6, '6M']],
  gaugeLab: '3M interbank − OPR', gShort: '3M interbank', src: 'Bank Negara Malaysia API (OPR; interbank rates)' };
function cbPrep() {   // series built on the page: JGB 1Y/2Y from the MOF curve, euro HICP inflation
  if (CBS.BNM.head === 'MY_KLIBOR_3M' && !has('MY_KLIBOR_3M') && has('MY_IB_3M')) {
    Object.assign(CBS.BNM, CB_BNM_IB); cbSpread.clear();
    if (cards.cb_spread_BNM) cards.cb_spread_BNM.titleEl.textContent = CB_BNM_IB.gaugeLab;
  }
  if (!S.JP_GB_1Y && CURVES.JP) for (const [id, y] of [['JP_GB_1Y', 1], ['JP_GB_2Y', 2]]) { const c = curveSeries('JP', y); if (c) S[id] = { ...c, id, label: `JGB ${y}Y yield`, group: 'Rates · Japan' }; }
  if (!S.EA_HICP_YOY && has('EA_HICP')) { const y = yoyOf('EA_HICP'); S.EA_HICP_YOY = { ...y, id: 'EA_HICP_YOY', label: 'Euro area HICP inflation YoY' }; }
}
const cbSpread = new Map();
function cbSpreadSeries(k, tid) {   // tenor rate minus policy rate, bp, daily
  const key = k + '|' + tid; if (cbSpread.has(key)) return cbSpread.get(key);
  const C = CBS[k]; if (!has(tid, C.policy)) return null;
  const sp = combine(S[tid], S[C.policy], (a, b) => (a - b) * 100, { label: `${S[tid].label} − ${C.policyLab}`, unit: 'bp' }, 40 * DAY);
  cbSpread.set(key, sp); return sp;
}
function cbStats(k, t = state.latest) {
  cbPrep(); const C = CBS[k]; if (!has(C.policy)) return null;
  const p = asOf(S[C.policy], t), sp = cbSpreadSeries(k, C.head), a = sp && asOf(sp, t);
  const nm = a ? cbNormal(k, C.head) : null, avg = nm ? nm.v : null, prev = sp && a ? asOf(sp, a.t - 30 * DAY) : null;
  const vsNorm = a && avg != null ? a.v - avg : null;
  const imp = a ? cbImplied(k, C.head, t) : null, clear = !imp || imp.ok;
  const read = vsNorm == null ? '–' : !clear ? 'No clear signal' : vsNorm > CB_DEAD ? 'Hikes priced' : vsNorm < -CB_DEAD ? 'Cuts priced' : 'On hold';
  // last change in the policy rate
  let last = null; const s = S[C.policy];
  for (let i = p ? p.i : -1; i > 0; i--) if (Math.abs(s.v[i] - s.v[i - 1]) >= 0.05) { last = { t: s.t[i], d: s.v[i] - s.v[i - 1] }; break; }
  let inf = C.infl && has(C.infl) ? asOf(S[C.infl], t) : null; if (inf && t - inf.t > 200 * DAY) inf = null;   // ignore stale prints
  const today = sgToday(), next = CAL && CAL.events ? CAL.events.filter(e => e.kind === 'Policy' && e.name.startsWith(C.cal) && calSpan(e)[1] >= today)[0] : null;
  return { p, spread: a, avg, vsNorm, imp, chg1m: a && prev ? a.v - prev.v : null, read, last, inf, real: p && inf ? p.v - inf.v : null, next };
}
const readTok = r => r === 'Hikes priced' ? '--critical' : r === 'Cuts priced' ? '--s1' : '--muted';
function fedRow() {   // the Fed from the futures page, for the monitor table
  const now = fpSnap('now'), ago = fpSnap('1M ago'); if (!now || !now.path.length) return null;
  const horizon = r => r.filter(x => dayMs(x.d) <= dayMs(now.asof) + 190 * DAY).pop();
  const h = horizon(now.path), h1 = ago ? ago.path.find(x => h && x.d === h.d) : null;
  const ev = CAL && CAL.events ? CAL.events.find(e => e.kind === 'Policy' && e.name.startsWith('FOMC') && calSpan(e)[1] >= sgToday()) : null;
  const inf = has('CPI_YOY') ? asOf(S.CPI_YOY, state.latest) : null, cum = h ? h.cum * 100 : null;
  return { name: 'Federal Reserve', short: 'Fed', rate: FP.target && FP.target[1] != null ? `${fmtNum(FP.target[0], 2)}–${fmtNum(FP.target[1], 2)}%` : (FP.effr != null ? fmtNum(FP.effr, 2) + '%' : '–'),
    gauge: cum == null ? '–' : `futures ${bp(cum)} by ${dShort(dayMs(h.d))}`, chg: h && h1 ? bp((h.after - h1.after) * 100) : '–', infl: inf, real: inf && FP.effr != null ? FP.effr - inf.v : null,
    read: cum == null ? '–' : cum > CB_DEAD ? 'Hikes priced' : cum < -CB_DEAD ? 'Cuts priced' : 'On hold', next: ev };
}
function cbKpis() {
  const box = $('#cbKpis'); box.replaceChildren(); cbPrep();
  const tile = (label, val, delta, foot, tk) => box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: label }),
    el('div', { class: 'k-value' }, tk ? el('span', { class: 'qdot', style: `background:${tok(tk)}` }) : '', val), el('div', { class: 'k-delta', text: delta }), el('div', { class: 'k-asof', text: foot })));
  for (const k of Object.keys(CBS)) {
    const C = CBS[k], st = cbStats(k); if (!st || !st.p) continue;
    tile(`${C.short} read`, st.read, st.vsNorm != null ? `${bp(st.vsNorm)} vs normal · ${C.gaugeLab}` + (st.read === 'No clear signal' ? ' · too large to be rate pricing' : '') : '', `${C.policyLab} ${fmtNum(st.p.v, 2)}%`, readTok(st.read));
    tile(`${C.short}: ${C.policyLab}`, fmtNum(st.p.v, 2) + '%', st.last ? `last move ${bp(st.last.d * 100)}, effective ${dShort(st.last.t)} ${new Date(st.last.t).getUTCFullYear()}` : 'no change in the data', nice(st.p.t));
    if (st.spread) tile(`${C.short}: ${C.gaugeLab}`, bp(st.spread.v), st.avg != null ? `normal ${bp(st.avg)} · 1M ${st.chg1m == null ? '–' : bp(st.chg1m)}` : '', nice(st.spread.t));
    tile(`${C.short}: next decision`, st.next ? dShort(dayMs(st.next.d)) + (st.next.end ? '–' + dShort(dayMs(st.next.end)) : '') : '–', st.next && st.next.sgt ? `${st.next.sgt} SGT` : '', st.next ? (st.next.conf === 'Confirmed' ? 'bank schedule' : 'estimated') : 'not in calendar');
  }
  const sub = SUBTABS.cbwatch[state.sub.cbwatch || 0][0], short = (Object.values(CBS).find(C => C.sub === sub) || {}).short, fed = cbFedSub();
  $('#cbKpis').hidden = fed; $('#fpKpis').hidden = !fed;
  filterKpis('#cbKpis', l => short ? (l.startsWith(short + ':') ? '*' : '') : (l.endsWith(' read') ? '*' : ''));
}
function renderCbTable(c) {
  const b = htmlBody(c); cbPrep();
  const tbl = el('table', { class: 'perf watch' });
  const heads = ['Bank', 'Policy rate', 'Last move (effective)', 'Next decision', 'Inflation', 'Real rate', 'Gauge', 'vs normal', '1M chg', 'Read'];
  tbl.append(el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i === 0 || i === 6 || i === 9 ? 'l' : '' })))));
  const tb = el('tbody'), csv = [heads], pc = v => v == null ? '–' : fmtNum(v, 1) + '%';
  const cell = (t, cls = '') => el('td', { class: cls, text: t });
  const nextTxt = e => e ? dShort(dayMs(e.d)) + (e.sgt ? ` · ${e.sgt}` : '') : '–';
  const f = FP ? fedRow() : null;
  let fLast = '–';   // last Fed move from the effective rate's steps (EFFR moves ~1bp day to day otherwise)
  if (has('EFFR')) { const e = S.EFFR; for (let i = e.t.length - 1; i > 0; i--) if (Math.abs(e.v[i] - e.v[i - 1]) >= 0.15) { fLast = `${bp(Math.round((e.v[i] - e.v[i - 1]) * 4) * 25)} · ${dShort(e.t[i])} ${String(new Date(e.t[i]).getUTCFullYear()).slice(2)}`; break; } }
  if (f) { const r = [f.short, f.rate, fLast, nextTxt(f.next), pc(f.infl && f.infl.v), pc(f.real), f.gauge, '–', f.chg, f.read];
    tb.append(el('tr', { class: 'row', onclick: () => setSub('cbwatch', SUBTABS.cbwatch.findIndex(x => x[2] === 'Fed')) }, ...r.map((x, i) => i === 9 ? el('td', { class: 'l' }, el('span', { class: 'chip', style: `--st:${tok(readTok(x))}` }, x)) : cell(x, i === 0 || i === 6 ? 'l' : '')))); csv.push(r); }
  for (const k of ['ECB', 'BoJ', 'BNM', 'RBA']) {
    const C = CBS[k], st = cbStats(k); if (!st || !st.p) continue;
    const r = [C.short, fmtNum(st.p.v, 2) + '%', st.last ? `${bp(st.last.d * 100)} · ${dShort(st.last.t)} ${String(new Date(st.last.t).getUTCFullYear()).slice(2)}` : '–', nextTxt(st.next),
      pc(st.inf && st.inf.v), pc(st.real), st.spread ? `${C.gShort} ${bp(st.spread.v)}` : '–', st.vsNorm == null ? '–' : bp(st.vsNorm), st.chg1m == null ? '–' : bp(st.chg1m), st.read];
    tb.append(el('tr', { class: 'row', onclick: () => setSub('cbwatch', SUBTABS.cbwatch.findIndex(x => x[0] === C.sub)) },
      ...r.map((x, i) => i === 9 ? el('td', { class: 'l' }, el('span', { class: 'chip', style: `--st:${tok(readTok(x))}` }, x)) : cell(x, i === 0 || i === 6 ? 'l' : ''))));
    csv.push(r);
  }
  // MAS and PBoC: no comparable policy-rate gauge
  const sn = typeof sneerProxy === 'function' ? sneerProxy() : null;
  if (sn && sn.t.length > 30) { const i = sn.t.length - 1, pace = (Math.pow(sn.v[i] / sn.v[i - 26], 2) - 1) * 100;
    const ev = CAL && CAL.events ? CAL.events.find(e => e.region === 'Singapore' && e.kind === 'Policy' && calSpan(e)[1] >= sgToday()) : null;
    const r = ['MAS', 'S$NEER band', '–', nextTxt(ev), pc(has('SG_CORE_YOY') ? asOf(S.SG_CORE_YOY, state.latest).v : null) + ' core', '–', `S$NEER pace ${sign(pace)}${fmtNum(Math.abs(pace), 1)}%/yr`, '–', '–', 'FX policy'];
    tb.append(el('tr', { class: 'row' }, ...r.map((x, i) => cell(x, i === 0 || i === 6 || i === 9 ? 'l' : '')))); csv.push(r); }
  if (has('CN_3M')) { const a = asOf(S.CN_3M, state.latest), ev = CAL && CAL.events ? CAL.events.find(e => e.region === 'China' && e.kind === 'Policy' && calSpan(e)[1] >= sgToday()) : null;
    const r = ['PBoC', `${fmtNum(a.v, 2)}% (3M ib)`, '–', nextTxt(ev) + ' (LPR)', pc(has('CN_CPI_YOY') ? asOf(S.CN_CPI_YOY, state.latest).v : null), has('CN_CPI_YOY') ? pc(a.v - asOf(S.CN_CPI_YOY, state.latest).v) : '–', 'no free gauge', '–', '–', '–'];
    tb.append(el('tr', { class: 'row' }, ...r.map((x, i) => cell(x, i === 0 || i === 6 ? 'l' : '')))); csv.push(r); }
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl));
  c.csv = csv;
  setNote(c, `Fed: what fed funds futures price over the next ~6 months. ECB, BoJ, BNM, RBA: the named market rate minus the policy rate. “vs normal” removes the usual premium: for money-market rates (BNM ${CBS.BNM.head === 'MY_KLIBOR_3M' ? 'KLIBOR' : 'interbank'}, RBA bills) the median spread in past periods with no rate move; government-curve rates (BoJ JGBs, ECB forwards) are read as is. The gauge reads direction, not probabilities; beyond ±${CB_DEAD}bp of normal reads as hikes or cuts priced. Real rate = policy rate minus latest headline inflation (Singapore: MAS core). Click a row for that bank.`);
  setSource(c, 'FRED (EFFR); CBOT fed funds futures via Yahoo Finance; ECB Data Portal; Bank of Japan; Bank Negara Malaysia; RBA; MAS; inflation from national statistics offices; calculated');
}
function renderCbRates(c) {
  cbPrep();
  const list = [];
  if (has('EFFR')) list.push({ name: 'Fed (effective fed funds)', data: pts(S.EFFR, state.from, state.to), extra: { step: 'end' } });
  for (const k of ['ECB', 'BoJ', 'BNM', 'RBA']) { const C = CBS[k]; if (has(C.policy)) list.push({ name: `${C.short} ${C.policyLab}`, data: pts(S[C.policy], state.from, state.to), extra: { step: 'end' } }); }
  if (!list.length) return setEmpty(c, 'Waiting for data.');
  drawLines(c, list, { fmt: v => fmtNum(v, 2) + '%', axisFmt: v => fmtNum(v, 1) + '%', endLabels: false });
  setSource(c, 'FRED (EFFR); ECB Data Portal; Bank of Japan; Bank Negara Malaysia; RBA');
}
function renderCbReal(c) {
  cbPrep();
  const list = [], pairs = [['Fed', 'EFFR', 'CPI_YOY'], ['ECB', 'EA_DFR', 'EA_HICP_YOY'], ['BoJ', 'JP_CALL', 'JP_CPI_YOY'], ['BNM', 'MY_OPR', 'MY_CPI_YOY'], ['RBA', 'AU_CASH', 'AU_CPI_YOY']];
  for (const [nm, p, i] of pairs) { if (!has(p, i)) continue;
    const me = monthEnds(S[p]), t = [], v = [];
    for (const [m, pv] of [...me].sort((x, y) => x[0] - y[0])) { const inf = asOf(S[i], m + 20 * DAY); if (inf && m - inf.t < 200 * DAY) { t.push(m); v.push(pv - inf.v); } }
    list.push({ name: nm, data: pts({ t, v }, state.from, state.to) }); }
  if (!list.length) return setEmpty(c, 'Waiting for data.');
  drawLines(c, list, { fmt: v => fmtNum(v, 2) + '%', axisFmt: v => fmtNum(v, 1) + '%', zero: true, endLabels: false });
  setNote(c, 'Policy rate minus headline inflation, month-end. Above zero = policy is restrictive in real terms; below zero = still easy. Australia’s CPI is quarterly.');
  setSource(c, 'Policy rates as on the left; inflation from FRED (CPI, euro HICP), Statistics Bureau of Japan, DOSM, ABS via RBA');
}
function renderCbPath(c, k) {
  cbPrep();
  const C = CBS[k]; if (!has(C.policy)) return setEmpty(c, 'Waiting for data.');
  const latest = asOf(S[C.policy], state.latest), start = addMonths(state.latest, -36);
  const snaps = [['now', 0, col(0), 'solid'], ['1M ago', 1, col(1), 'dashed'], ['3M ago', 3, col(2), 'dotted']];
  const series = [line(`${C.policyLab} (actual)`, pts(S[C.policy], start, state.latest), tok('--ink-2'), { step: 'end' })];
  let maxT = state.latest;
  const rows = [], dropped = [];
  for (const [nm, back, color, dash] of snaps) {
    const t0 = addMonths(state.latest, -back), p0 = asOf(S[C.policy], t0); if (!p0) continue;
    const ptsL = [[t0, p0.v]];
    for (const [tid, m, lab] of C.tenors) {
      const sp = cbSpreadSeries(k, tid); if (!sp) continue;
      const nmT = cbNormal(k, tid), a = asOf(sp, t0); if (!nmT || !a || t0 - a.t > 20 * DAY) continue; const avg = nmT.v;
      const im = cbImplied(k, tid, t0); if (im && !im.ok) { if (back === 0) dropped.push(`${lab} (${bp(im.ex)} vs normal would need ${bp(im.per)} per meeting)`); continue; }
      // forwards are a rate at the horizon; yields and money-market rates are an average over it, so sit at mid-horizon
      const lvl = p0.v + (a.v - avg) / 100, tt = /^EA_FWD_/.test(tid) ? addMonths(t0, m) : t0 + (addMonths(t0, m) - t0) / 2; ptsL.push([tt, lvl]); maxT = Math.max(maxT, addMonths(t0, m));
      if (back === 0) rows.push(`${lab} ${bp(a.v - avg)}`);
    }
    if (ptsL.length > 1) series.push(line(`Market-implied path ${nm}`, ptsL, color, { symbol: 'circle', showSymbol: true, symbolSize: 6, lineStyle: { width: back ? 1.5 : 2.5, type: dash, color } }));
  }
  const o = baseOpt(); o.legend.show = true; o.grid.top = 12 + 22 * legendRows(c, series.map(x => x.name));
  o.xAxis = timeAxis({ min: start, max: maxT + 20 * DAY }); o.yAxis = valAxis(v => fmtNum(v, 2) + '%');
  o.tooltip.formatter = tipFormatter(v => fmtNum(v, 2) + '%');
  series[0].markArea = { silent: true, itemStyle: { color: hexA(tok('--muted'), 0.08) }, data: [[{ xAxis: state.latest, name: 'market-implied →', label: { color: tok('--muted'), fontSize: 11, position: 'insideTopLeft' } }, { xAxis: maxT + 20 * DAY }]] };
  o.series = series;
  setZoomable(c, o);
  c.titleEl.textContent = `${C.name}: policy rate and what markets imply`;
  c.subEl.textContent = `${C.policyLab[0].toUpperCase() + C.policyLab.slice(1)} with the path implied by ${C.tenors.map(x => x[2]).join(', ')} rates, after removing each tenor’s usual premium. Forwards sit at their horizon; yields and money-market rates are an average over their term, so they sit at mid-term.`;
  c.csv = [['Series', 'Date', 'Rate'], ...series.flatMap(sr => sr.data.map(([t, v]) => [sr.name, iso(t), v.toFixed(3)]))];
  setNote(c, `Latest ${C.policyLab}: ${fmtNum(latest.v, 2)}%. Tenors vs their normal spread: ${rows.join(' · ') || 'n/a'}. ${dropped.length ? `Left out as not rate pricing: ${dropped.join('; ')}; more likely a funding or term-premium shift. ` : ''}${C.tenors.some(([t]) => !CB_GOV.test(t)) ? 'Money-market rates are net of their usual credit premium (median spread in past no-move periods); government-curve rates are read as is.' : 'Government-curve rates are read as is (little term premium at these horizons).'} A rough read of direction; not OIS pricing, not a probability.`);
  setSource(c, C.src);
}
// BNM: the 3-month Treasury bill against the OPR (owner's request, 23 Nov 2026), and its premium in the three months after the
// last OPR move (from two weeks after it, so the market has settled) as the reference
function billPremium(code = '3M') {   // code: 3M, 6M or 12M
  if (!has('MY_MTB_' + code, 'MY_OPR')) return null;
  const B = S['MY_MTB_' + code], O = S.MY_OPR, sp = { id: `MY_MTB_${code}_SPREAD`, label: `${code} Treasury bill − OPR`, t: [], v: [] };
  for (let i = 0; i < B.t.length; i++) { const o = asOf(O, B.t[i]); if (o) { sp.t.push(B.t[i]); sp.v.push((B.v[i] - o.v) * 100); } }
  let last = null; for (let i = O.v.length - 1; i > 0; i--) if (Math.abs(O.v[i] - O.v[i - 1]) >= 0.05) { last = { t: O.t[i], from: O.v[i - 1], to: O.v[i] }; break; }
  if (!sp.t.length || !last) return null;
  const a = last.t + 14 * DAY, z = addMonths(last.t, 3) + 14 * DAY, win = sp.v.filter((_, i) => sp.t[i] >= a && sp.t[i] <= z).sort((p, q) => p - q);
  const med = win.length ? win[Math.floor(win.length / 2)] : null;
  const bw = B.v.filter((_, i) => B.t[i] >= a && B.t[i] <= z).sort((p, q) => p - q);
  const n = sp.v.length - 1, m1 = sp.v.filter((_, i) => sp.t[i] > sp.t[n] - 30 * DAY);
  return { code, sp, last, base: med, baseBill: bw.length ? bw[Math.floor(bw.length / 2)] : null, now: sp.v[n], nowT: sp.t[n], bill: B.v[n], avg1m: m1.reduce((p, q) => p + q, 0) / m1.length, win: [a, z] };
}
function renderCbSpread(c, k) {
  cbPrep();
  const C = CBS[k], sp = cbSpreadSeries(k, C.head); if (!sp) return setEmpty(c, 'Waiting for data.');
  const nm = cbNormal(k, C.head) || { v: 0, how: 'not enough history' }, gov = CB_GOV.test(C.head);
  c.titleEl.textContent = `${C.gaugeLab}`;
  c.subEl.textContent = gov ? `The ${C.headLab} rate minus the ${C.policyLab}, bp. Above zero = markets expect the ${C.policyLab} to be higher over the next ${C.tenors.find(x => x[0] === C.head)[2]}.`
    : `The ${C.headLab} rate minus the ${C.policyLab}, bp, against its normal premium (dashed). Above the dashed line = hikes priced; below = cuts.`;
  const bills = k === 'BNM' ? ['3M', '6M', '12M'].map(x => billPremium(x)).filter(Boolean) : [], bill = bills.find(x => x.code === '3M') || null;
  const BCOL = { '3M': col(2), '6M': col(3), '12M': col(4) };
  if (bills.length) c.subEl.textContent += ' Green, amber and purple: the 3-, 6- and 12-month Treasury bills minus the OPR; green dashed = the 3-month bill’s level after the last OPR move.';
  drawLines(c, [{ name: C.gaugeLab, data: pts(sp, state.from, state.to) },
    ...bills.map(x => ({ name: `${x.code} Treasury bill − OPR`, data: pts(x.sp, state.from, state.to), color: BCOL[x.code] }))],
    { fmt: v => bp(v), axisFmt: v => fmtNum(v, 0), zero: true, endLabels: false,
      hlines: [...(gov ? [] : [{ y: nm.v, label: `normal ${bp(nm.v)}`, color: col(1) }]), ...(bill && bill.base != null ? [{ y: bill.base, label: `bill after the ${monthLab(bill.last.t)} move ${bp(bill.base)}`, color: col(2) }] : [])] });
  const st = cbStats(k);
  const im = st && st.imp, meet = im && im.first ? `${dShort(im.first)}` : '';
  const chk = im && im.per != null && Math.abs(im.ex) > CB_DEAD ? ` Meeting check: ${im.n} decision${im.n === 1 ? '' : 's'} fall${im.n === 1 ? 's' : ''} inside this tenor (first ${meet}${im.beyond ? `; the published schedule ends ${nice(im.beyond)}, so the pace is if anything overstated` : ''}); the excess equals about ${bp(im.per)} per meeting${im.ok ? ', a plausible pace.' : ', too large to be rate pricing, so it is read as a funding or term-premium shift.'}` : '';
  const bTxt = bill && bill.base != null ? `3M Treasury bill ${fmtNum(bill.bill, 2)}% (${nice(bill.nowT)}): ${bp(bill.now)} over the OPR, against ${bp(bill.base)} (bill ${fmtNum(bill.baseBill, 2)}%) in the three months after the ${monthLab(bill.last.t)} move to ${fmtNum(bill.last.to, 2)}%, so the bill premium is ${bp(bill.now - bill.base)} wider (last month's average ${bp(bill.avg1m)}). `
    + (bills.length > 1 ? `Longer bills: ${bills.filter(x => x.code !== '3M' && x.base != null).map(x => `${x.code} ${fmtNum(x.bill, 2)}% (${bp(x.now)} over the OPR, ${bp(x.base)} after the move)`).join('; ')}; a 12-month premium well above the 3-month one means the market sees rates higher further out. ` : '')
    + 'A wider bill premium means investors want more to lend to the government: less room for another cut, some chance of a hike, or tighter ringgit liquidity. ' : '';
  setNote(c, (st && st.spread ? `${bTxt}${C.gShort} now ${bp(st.spread.v)}${gov ? '' : `, normal ${bp(st.avg)}`}: ${st.read.toLowerCase()} (±${CB_DEAD}bp band).${chk} Normal premium: ${nm.how}. A market-rate read, not OIS pricing or a probability.` : bTxt));
  setSource(c, C.src + (bill ? '; Bank Negara Malaysia API (gov-sec-yield: Malaysian Treasury Bills, indicative)' : ''));
}
// Design plan 11, chart 3 (owner's request, 7 Dec 2026): the share of central banks whose last move was a cut (BIS policy rates, built
// in pipeline/cbwatch.py, cb_breadth) against the ISM manufacturing index the dashboard already uses. The slider moves the share
// forward; the note gives the correlation at that shift over the dates shown. No lead is typed or tested here.
function renderCbBreadth(c) {
  ismPrep();
  if (!has('CB_CUT_SHARE')) return setEmpty(c, 'The BIS policy-rate breadth arrives with the next data refresh.');
  const k = +state.cbShift || 0, A = S.CB_CUT_SHARE, I = has('ISM_PMI') ? S.ISM_PMI : null;
  const lead = k ? { t: A.t.map(t => addMonths(t, k)), v: A.v, _src: A } : A, xmax = k ? addMonths(state.to, k) : state.to;
  const nameA = k ? `Central banks cutting, moved forward ${k} month${k > 1 ? 's' : ''}` : 'Central banks whose last move was a cut';
  if (I) {
    drawPair(c, { name: nameA, data: pts(lead, state.from, xmax) }, { name: 'ISM manufacturing PMI', data: pts(I, state.from, state.to) },
      { fmtA: v => fmtNum(v, 0) + '%', fmtB: v => fmtNum(v, 1), axisA: v => fmtNum(v, 0) + '%', axisB: v => fmtNum(v, 0) });
    c.inst.setOption({ yAxis: [{ min: 0, max: 100 }, {}], series: [{}, { markLine: { silent: true, symbol: 'none', lineStyle: { color: col(1), type: 'dashed', width: 1, opacity: 0.7 },
      label: { formatter: '50', color: col(1), fontSize: 11, position: 'insideStartTop' }, data: [{ yAxis: 50 }] } }], ...(k ? { xAxis: c.pairMode === 'stack' ? [{ max: xmax }, { max: xmax }] : { max: xmax } } : {}) });
  } else drawLines(c, [{ name: nameA, data: pts(lead, state.from, xmax) }], { fmt: v => fmtNum(v, 0) + '%', axisFmt: v => fmtNum(v, 0) + '%' });
  const meta = A.meta || {}, L = asOf(A, state.latest), n = L ? asOf(S.CB_CUT_N, L.t) : null;
  const inR = A.t.map((t, i) => [t, A.v[i]]).filter(([t, v]) => t >= state.from && t <= state.to && v != null);
  const hi = inR.reduce((m, x) => x[1] > m[1] ? x : m, [0, -1]), lo = inR.reduce((m, x) => x[1] < m[1] ? x : m, [0, 101]);
  let r = null, np = 0;
  if (I) {   // share at t against the ISM at t + k, months both have, ISM months inside the range shown
    const im = new Map(I.t.map((t, i) => [t, I.v[i]])), xs = [], ys = [];
    A.t.forEach((t, i) => { const u = addMonths(t, k); if (u < state.from || u > state.to || A.v[i] == null) return; const y = im.get(u); if (y == null) return; xs.push(A.v[i]); ys.push(y); });
    np = xs.length; r = np >= 24 ? pearson(xs, ys) : null;
  }
  const nx = meta.next;
  setNote(c, `In ${monthLab(L.t)}, ${fmtNum(L.v, 0)}% of the ${n ? fmtNum(n.v, 0) : ''} central banks that reported had cut at their most recent move`
    + (inR.length > 12 ? `; over the range shown the share ran from ${fmtNum(lo[1], 0)}% (${monthLab(lo[0])}) to ${fmtNum(hi[1], 0)}% (${monthLab(hi[0])}).` : '.')
    + (I ? ` ${k ? `With the share moved forward ${k} month${k > 1 ? 's' : ''}, its` : 'Its'} correlation with the ISM over the dates shown is ${r == null ? 'not measurable (too few months)' : fmtNum(r, 2)}${r == null ? '' : ` (${np} months)`}. ` : ' ')
    + `${meta.rule || ''} `
    + (nx ? `${monthLab(addMonths(L.t, 1))} is not shown yet: ${nx.reported} of the ${nx.of} banks still reporting have published it. ` : '')
    + 'The slider moves the share forward by whole months to compare it with the ISM later on; it starts at 0 and nothing is assumed about a lead. A count of decisions, not a forecast.');
  setSource(c, 'BIS central bank policy rates (WS_CBPOL, monthly); ISM manufacturing PMI (OECD balance form via FRED, BSCICP02USM460S); calculated');
}
function renderCbInfo(c, k) {
  const b = htmlBody(c), C = CBS[k], st = cbStats(k);
  c.titleEl.textContent = `${C.short}: decisions`;
  if (!st || !st.p) { b.append(el('div', { class: 'empty', text: 'Waiting for data.' })); return; }
  const today = sgToday(), next = CAL && CAL.events ? CAL.events.filter(e => e.kind === 'Policy' && e.name.startsWith(C.cal) && calSpan(e)[1] >= today).slice(0, 4) : [];
  const s = S[C.policy], changes = [];
  for (let i = s.v.length - 1; i > 0 && changes.length < 4; i--) if (Math.abs(s.v[i] - s.v[i - 1]) >= 0.05) changes.push([s.t[i], s.v[i - 1], s.v[i]]);
  const t1 = el('table', { class: 'perf' });
  t1.append(el('thead', {}, el('tr', {}, ...['Next decisions', 'Time (SGT)', 'Previous'].map(h => el('th', { text: h })))));
  const tb1 = el('tbody');
  for (const e of next) tb1.append(el('tr', { class: 'row' }, el('td', { text: dLong(dayMs(e.d)) + ' ' + new Date(dayMs(e.d)).getUTCFullYear() + (e.end ? ` – ${dShort(dayMs(e.end))}` : '') }), el('td', { text: e.sgt || '–' }), el('td', { text: e.prev || '–' })));
  if (!next.length) tb1.append(el('tr', {}, el('td', { colspan: 3, class: 'muted', text: 'No dates on file in the calendar window.' })));
  t1.append(tb1);
  const t2 = el('table', { class: 'perf' });
  t2.append(el('thead', {}, el('tr', {}, ...['Recent moves', 'From', 'To'].map(h => el('th', { text: h })))));
  const tb2 = el('tbody');
  for (const [t, a, z] of changes) tb2.append(el('tr', { class: 'row' }, el('td', { text: `${dShort(t)} ${new Date(t).getUTCFullYear()} (${bp((z - a) * 100)})` }), el('td', { text: fmtNum(a, 2) + '%' }), el('td', { text: fmtNum(z, 2) + '%' })));
  if (!changes.length) tb2.append(el('tr', {}, el('td', { colspan: 3, class: 'muted', text: 'No change in the data on file.' })));
  t2.append(tb2);
  b.append(el('div', { class: 'table-wrap' }, t1), el('div', { class: 'table-wrap', style: 'margin-top:10px' }, t2));
  setNote(c, `Read: ${st.read}${st.real != null ? `. Real ${C.policyLab}: ${fmtNum(st.real, 1)}% (latest inflation ${fmtNum(st.inf.v, 1)}%)` : ''}. Decision dates from the Calendar page. The read is a market-rate gauge net of its usual premium; not OIS pricing or a probability.`);
  setSource(c, 'Calendar (central bank schedules); ' + C.src);
}
function buildCbWatch() {
  const g = $('#cbGrid');
  makeCard(g, { key: 'cb_table', range: false, title: 'Policy monitor', wide: true, sub: 'Where each central bank stands and what markets price next.', render: renderCbTable });
  makeCard(g, { key: 'cb_rates', title: 'Policy rates', defaultRange: '5Y', render: renderCbRates });
  makeCard(g, { key: 'cb_real', title: 'Real policy rates', defaultRange: '5Y', render: renderCbReal });
  makeCard(g, { key: 'cb_breadth', title: 'Central banks cutting vs ISM', wide: true, defaultRange: 'MAX', earliest: Date.UTC(1995, 0, 1),   // Design plan 11, chart 3
    shift: { key: 'cbShift', max: 24, label: 'Move the share of central banks cutting forward by whole months (starts at 0 each visit)' },
    kw: ['easing breadth', 'rate cuts', 'global easing', 'central banks cutting', 'policy rate breadth', 'bis policy rates'], render: renderCbBreadth });
  for (const k of Object.keys(CBS)) {
    makeCard(g, { key: `cb_path_${k}`, range: false, title: `${CBS[k].name}: policy rate and what markets imply`, wide: true, render: c => renderCbPath(c, k) });
    makeCard(g, { key: `cb_spread_${k}`, title: CBS[k].gaugeLab, defaultRange: '3Y', render: c => renderCbSpread(c, k) });
    makeCard(g, { key: `cb_info_${k}`, range: false, title: `${k}: decisions`, render: c => renderCbInfo(c, k) });
  }
  for (const k of ['cb_table', ...Object.keys(CBS).map(x => `cb_info_${x}`)]) { const r = cards[k].root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
}
const cbFedSub = () => (SUBTABS.cbwatch[state.sub.cbwatch || 0][2] || '') === 'Fed';
function renderCbWatch() { cbKpis(); if (cbFedSub()) fpKpis();
  ['cb_table', 'cb_rates', 'cb_real', 'cb_breadth', ...Object.keys(CBS).flatMap(k => [`cb_path_${k}`, `cb_spread_${k}`, `cb_info_${k}`]), 'fp_path', 'fp_years', 'fp_table', 'fp_bars', 'fp_hist', 'fp_2y'].forEach(k => cards[k].render()); }

// ------------------------------------------------------------------ FED PATH vs MARKET PRICING
let FP = null;
const bp = v => (v > 0 ? '+' : v < 0 ? '−' : '') + fmtNum(Math.abs(v), 0) + 'bp';
const yEnd = y => Date.UTC(+y, 11, 31);
function fpSnap(name) { return FP && FP.snapshots && FP.snapshots[name]; }
function fpYearEnd(snap, year) {   // market rate after the last FOMC meeting of `year`, or null if not priced
  if (!snap) return null;
  const rows = snap.path.filter(r => r.d.startsWith(year));
  return rows.length && rows[rows.length - 1].d >= `${year}-12-01` ? rows[rows.length - 1].after : null;
}
function fpKpis() {
  const box = $('#fpKpis'); box.replaceChildren();
  const tile = (label, val, delta, foot) => box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: label }), el('div', { class: 'k-value', text: val }),
    el('div', { class: 'k-delta', text: delta }), el('div', { class: 'k-asof', text: foot })));
  if (!FP) return;
  const [lo, hi] = FP.target || [];
  if (lo != null) tile('Fed funds target', `${fmtNum(lo, 2)}–${fmtNum(hi, 2)}%`, FP.effr != null ? `effective ${fmtNum(FP.effr, 2)}%` : '', 'FRED (DFEDTARL/U, EFFR)');
  const now = fpSnap('now'), ago = fpSnap('1M ago');
  if (now && now.path.length) {
    const n = now.path[0];
    tile('Next FOMC: ' + dShort(dayMs(n.d)), n.odds.replace(' ~100%', ''), `${bp(n.chg * 100)} priced`, 'fed funds futures');
    const yr = new Date(dayMs(now.path[now.path.length - 1].d)).getUTCFullYear(), m = fpYearEnd(now, String(yr)), a = fpYearEnd(ago, String(yr));
    if (m != null) tile(`Priced by end-${yr}`, bp((m - now.effr) * 100), a != null ? `${bp((m - a) * 100)} vs a month ago` : '', `implied rate ${fmtNum(m, 2)}%`);
    const med = FP.dots && FP.dots.median && FP.dots.median[String(yr)];
    if (m != null && med != null) tile(`Market vs Fed, end-${yr}`, bp((m - med) * 100), `${fmtNum(m, 2)}% vs Fed ${fmtNum(med, 2)}%`, FP.sep_date ? `dots from the ${monthLab(dayMs(FP.sep_date))} SEP` : 'Fed SEP');
  }
  if (FP.dots && FP.dots.longer_run != null) tile('Fed longer-run rate', fmtNum(FP.dots.longer_run, 2) + '%', 'median “neutral” estimate', 'Fed SEP via FRED');
}
function renderFpPath(c) {
  const now = fpSnap('now');
  if (!now) return setEmpty(c, 'Waiting for the fed funds futures (next full refresh).');
  const today = sgToday(), start = addMonths(today, -12), d = FP.dots || {};
  const years = Object.keys(d.median || {}).sort();
  const end = Math.max(yEnd(years.length ? years[years.length - 1] : new Date(today).getUTCFullYear() + 1) + 60 * DAY, dayMs(now.path[now.path.length - 1].d) + 60 * DAY);
  const step = (snap) => { const pts = [[dayMs(snap.asof), snap.effr]]; for (const r of snap.path) pts.push([dayMs(r.d) + DAY, r.after]); return pts; };
  const series = [];
  const o = baseOpt();
  const hist = has('EFFR') ? pts(S.EFFR, start, today) : [];
  series.push(line('Effective fed funds (actual)', hist, tok('--ink-2'), { step: 'end' }));
  series.push(line('Market path now', step(now), col(0), { step: 'end', lineStyle: { width: 3, color: col(0) } }));
  for (const [nm, dash] of [['1M ago', 'dashed'], ['3M ago', 'dotted']]) {
    const sn = fpSnap(nm); if (sn && sn.path.length) series.push(line('Market path ' + nm, step(sn), col(nm === '1M ago' ? 1 : 2), { step: 'end', lineStyle: { width: 1.5, type: dash, color: col(nm === '1M ago' ? 1 : 2) } }));
  }
  if (years.length) {
    const fed = col(3);
    const lo = d.ct_lo || d.range_lo || {}, hi = d.ct_hi || d.range_hi || {};
    series.push({ name: 'Fed range (central tendency)', type: 'custom', z: 3, data: years.filter(y => lo[y] != null && hi[y] != null).map(y => [yEnd(y), lo[y], hi[y]]),
      renderItem: (params, api) => { const a = api.coord([api.value(0), api.value(1)]), b = api.coord([api.value(0), api.value(2)]);
        return { type: 'group', children: [{ type: 'line', shape: { x1: a[0], y1: a[1], x2: b[0], y2: b[1] }, style: { stroke: fed, lineWidth: 2 } },
          { type: 'line', shape: { x1: a[0] - 6, y1: a[1], x2: a[0] + 6, y2: a[1] }, style: { stroke: fed, lineWidth: 2 } },
          { type: 'line', shape: { x1: b[0] - 6, y1: b[1], x2: b[0] + 6, y2: b[1] }, style: { stroke: fed, lineWidth: 2 } }] }; },
      itemStyle: { color: fed }, encode: { x: 0, y: [1, 2] }, tooltip: { show: false } });
    series.push({ name: 'Fed median (dots)', type: 'scatter', z: 4, symbol: 'diamond', symbolSize: 14, itemStyle: { color: fed, borderColor: tok('--surface'), borderWidth: 1.5 },
      data: years.map(y => [yEnd(y), d.median[y]]), label: { show: true, position: 'right', formatter: p => fmtNum(p.value[1], 2) + '%', color: tok('--ink-2'), fontSize: 11, fontWeight: 600 } });
  }
  if (d.longer_run != null) series[0].markLine = { silent: true, symbol: 'none', data: [{ yAxis: d.longer_run, lineStyle: { color: col(3), type: 'dashed' },
    label: { formatter: `Fed longer-run ${fmtNum(d.longer_run, 2)}%`, color: tok('--ink-2'), position: 'insideEndTop', fontSize: 11 } }] };
  series[0].markArea = { silent: true, itemStyle: { color: hexA(tok('--muted'), 0.08) }, data: [[{ xAxis: today, name: 'priced by the market →', label: { color: tok('--muted'), fontSize: 11, position: 'insideTopLeft' } }, { xAxis: end }]] };
  o.legend.show = true; o.grid.top = 12 + 22 * legendRows(c, series.map(x => x.name));
  o.xAxis = timeAxis({ min: start, max: end });
  o.yAxis = valAxis(v => fmtNum(v, 2) + '%');
  o.tooltip.formatter = tipFormatter((v, n) => fmtNum(v, 2) + '%');
  o.series = series;
  const ch = inst(c); ch.setOption(o, true);
  c.csv = [['Meeting', 'Market now', 'Market 1M ago', 'Market 3M ago'], ...now.path.map(r => [r.d, r.after.toFixed(3),
    ...['1M ago', '3M ago'].map(nm => { const x = (fpSnap(nm) || { path: [] }).path.find(q => q.d === r.d); return x ? x.after.toFixed(3) : ''; })]),
    [], ['Fed SEP year', 'Median', 'Central tendency low', 'Central tendency high'], ...years.map(y => [y, d.median[y], (d.ct_lo || {})[y] ?? '', (d.ct_hi || {})[y] ?? ''])];
  const yr = years.find(y => fpYearEnd(now, y) != null && y > String(new Date(today).getUTCFullYear()));
  setNote(c, `The market path is the effective fed funds rate the futures imply after each FOMC meeting (steps); the diamonds are the Fed’s median year-end projection, with the central tendency as a bar.` +
    (yr ? ` End-${yr}: market ${fmtNum(fpYearEnd(now, yr), 2)}% vs Fed ${fmtNum(d.median[yr], 2)}%, so the market is ${fpYearEnd(now, yr) > d.median[yr] ? 'more hawkish' : 'more dovish'} than the Fed by ${fmtNum(Math.abs(fpYearEnd(now, yr) - d.median[yr]) * 100, 0)}bp.` : '') +
    ' Futures run to December ' + now.path[now.path.length - 1].d.slice(0, 4) + '; beyond that only the Fed’s projections are shown.');
}
function renderFpYears(c) {
  const now = fpSnap('now'), d = (FP && FP.dots) || {};
  if (!now) return setEmpty(c, 'Waiting for data.');
  const years = [...new Set([...Object.keys(d.median || {}), ...now.path.map(r => r.d.slice(0, 4))])].sort();
  const mk = years.map(y => fpYearEnd(now, y)), fed = years.map(y => d.median ? d.median[y] ?? null : null), ago = years.map(y => fpYearEnd(fpSnap('1M ago'), y));
  const o = baseOpt(); o.legend.show = true;
  o.xAxis = { type: 'category', data: years.map(y => 'End-' + y), axisLabel: { color: tok('--ink-2') }, axisLine: { lineStyle: { color: tok('--axis') } }, axisTick: { show: false } };
  o.yAxis = valAxis(v => fmtNum(v, 1) + '%', { scale: false, min: 0 });
  o.tooltip = { ...o.tooltip, trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: v => v == null ? 'not priced' : fmtNum(v, 2) + '%' };
  const lab = { show: true, position: 'top', fontSize: 11, color: tok('--ink-2'), formatter: p => p.value == null ? '' : fmtNum(p.value, 2) };
  o.series = [{ name: 'Market now', type: 'bar', data: mk, itemStyle: { color: col(0), borderRadius: [3, 3, 0, 0] }, label: lab, barGap: '10%' },
    { name: 'Market 1M ago', type: 'bar', data: ago, itemStyle: { color: hexA(col(1), 0.75), borderRadius: [3, 3, 0, 0] }, label: lab },
    { name: 'Fed median', type: 'bar', data: fed, itemStyle: { color: col(3), borderRadius: [3, 3, 0, 0] }, label: lab }];
  const ch = inst(c); ch.setOption(o, true);
  c.csv = [['Year end', 'Market now', 'Market 1M ago', 'Fed median'], ...years.map((y, i) => [y, mk[i] ?? '', ago[i] ?? '', fed[i] ?? ''])];
  setNote(c, years.map((y, i) => mk[i] != null && fed[i] != null ? `End-${y}: market ${bp((mk[i] - fed[i]) * 100)} vs the Fed` : null).filter(Boolean).join(' · ') + (years.length ? '.' : '') +
    ' Market = expected effective rate after the last meeting of the year; Fed = median of the target-range midpoints the FOMC participants project.');
}
function renderFpTable(c) {
  const b = htmlBody(c), now = fpSnap('now');
  if (!now) { b.append(el('div', { class: 'empty', text: 'Waiting for the fed funds futures.' })); return; }
  const a1 = fpSnap('1M ago'), a3 = fpSnap('3M ago'), find = (s, d) => s && s.path.find(r => r.d === d);
  const tbl = el('table', { class: 'perf' });
  const heads = ['FOMC decision', 'Time (SGT)', 'Expected rate after', 'Priced change', 'Market reading', 'From today', 'vs 1M ago', 'vs 3M ago'];
  tbl.append(el('thead', {}, el('tr', {}, ...heads.map(h => el('th', { text: h })))));
  const tb = el('tbody'), csv = [heads], pos = tok('--pos'), neg = tok('--neg');
  for (const r of now.path) {
    const x1 = find(a1, r.d), x3 = find(a3, r.d), t = dayMs(r.d);
    const sep = (FP.sep_meetings || []).includes(r.d);
    const heat = v => v == null ? '' : `background:${hexA(v > 0 ? neg : pos, Math.min(1, Math.abs(v) / 50) * 0.4)}`;
    const cells = [dLong(t) + ' ' + new Date(t).getUTCFullYear() + (sep ? ' · with projections' : ''), r.sgt || '', fmtNum(r.after, 2) + '%',
      [bp(r.chg * 100), heat(r.chg * 100)], r.odds, [bp(r.cum * 100), heat(r.cum * 100)],
      x1 ? [bp((r.after - x1.after) * 100), heat((r.after - x1.after) * 100)] : '–', x3 ? [bp((r.after - x3.after) * 100), heat((r.after - x3.after) * 100)] : '–'];
    tb.append(el('tr', { class: 'row' }, ...cells.map(x => Array.isArray(x) ? el('td', { class: 'heat', style: x[1], text: x[0] }) : el('td', { text: x }))));
    csv.push(cells.map(x => Array.isArray(x) ? x[0] : x));
  }
  tbl.append(tb); b.append(el('div', { class: 'table-wrap' }, tbl));
  c.csv = csv;
  setNote(c, `Priced change: expected rate after the meeting minus before it. Market reading turns that into odds the CME FedWatch way (e.g. +20bp ≈ 80% chance of a 25bp hike). From today: cumulative change from the effective rate now (${fmtNum(now.effr, 2)}%). vs 1M / 3M ago: how much the expected rate after that meeting has moved; red = priced more hawkishly (higher), blue = more dovishly (lower). Futures prices as of the last close before ${FP.generated}.`);
}
function renderFpBars(c) {
  const now = fpSnap('now'); if (!now) return setEmpty(c, 'Waiting for data.');
  const names = ['now', '1M ago', '3M ago'].filter(n => fpSnap(n));
  const labels = now.path.map(r => dShort(dayMs(r.d)) + ' ' + String(new Date(dayMs(r.d)).getUTCFullYear()).slice(2));
  const o = baseOpt(); o.legend.show = true;
  o.grid.right = 32;
  o.xAxis = { type: 'category', data: labels, boundaryGap: false, axisLabel: { color: tok('--ink-2'), fontSize: 11 }, axisLine: { lineStyle: { color: tok('--axis') } }, axisTick: { show: false } };
  o.yAxis = valAxis(v => fmtNum(v, 2) + '%');
  o.tooltip = { ...o.tooltip, trigger: 'axis', valueFormatter: v => v == null ? '–' : fmtNum(v, 2) + '%' };
  o.tooltip.axisPointer = { type: 'line', lineStyle: { color: tok('--muted') } };
  o.series = names.map((n, i) => ({ name: n === 'now' ? 'Priced now' : 'Priced ' + n, type: 'line', symbol: 'circle', symbolSize: i ? 6 : 8, color: col(i),
    lineStyle: { width: i ? 1.5 : 2.5, type: ['solid', 'dashed', 'dotted'][i], color: col(i) }, itemStyle: { color: col(i) },
    data: now.path.map(r => { const x = fpSnap(n).path.find(q => q.d === r.d); return x ? +x.after.toFixed(3) : null; }) }));
  o.series[0].markLine = { silent: true, symbol: 'none', data: [{ yAxis: now.effr, lineStyle: { color: tok('--muted'), type: 'dashed' }, label: { formatter: `today ${fmtNum(now.effr, 2)}%`, color: tok('--muted'), position: 'insideEndTop', fontSize: 11 } }] };
  const ch = inst(c); ch.setOption(o, true);
  c.csv = [['Meeting', ...names], ...now.path.map(r => [r.d, ...names.map(n => { const x = fpSnap(n).path.find(q => q.d === r.d); return x ? x.after.toFixed(3) : ''; })])];
  setNote(c, 'Expected effective fed funds rate after each meeting, as priced today, a month ago and three months ago. Older snapshots start from the first futures contract still trading.');
}
function renderFpHist(c) {
  if (!FP || !FP.contracts) return setEmpty(c, 'Waiting for data.');
  const ks = Object.keys(FP.contracts).filter(k => k.endsWith('-12') || k.endsWith('-06')).sort();
  const list = ks.map((k, i) => { const x = FP.contracts[k], s = { t: x.d.map(dayMs), v: x.v };
    return { name: `${MONTHS[+k.slice(5) - 1]} ${k.slice(0, 4)} contract`, data: pts(s, state.from, state.to), color: col(i) }; });
  if (has('EFFR')) list.push({ name: 'Effective fed funds (actual)', data: pts(S.EFFR, state.from, state.to), color: tok('--ink-2'), extra: { step: 'end' } });
  drawLines(c, list, { fmt: v => fmtNum(v, 3) + '%', axisFmt: v => fmtNum(v, 2) + '%', endLabels: false });
  setSource(c, 'CBOT 30-day fed funds futures via Yahoo Finance (' + ks.map(k => FP.contracts[k].sym).join(', ') + '); FRED (EFFR)');
  setNote(c, 'Each line is 100 minus the futures price: the average fed funds rate the market expects in that month, day by day. Rising = the market pricing a higher path (hawkish), falling = dovish. Contract history covers about the last year.');
}
function renderFp2y(c) {
  if (!has('UST2Y', 'EFFR')) return setEmpty(c, NO_FRED);
  const sp = combine(S.UST2Y, S.EFFR, (a, b) => (a - b) * 100, {}, 7 * DAY);
  drawLines(c, [{ name: '2Y Treasury yield − effective fed funds (bp)', data: pts(sp, state.from, state.to) }],
    { fmt: v => bp(v), axisFmt: v => fmtNum(v, 0), zero: true, areas: recessionAreas(state.from, state.to) });
  const a = asOf(sp, state.to);
  setNote(c, `A simple, long-history read of what the market expects over the next two years: below zero = cuts priced, above zero = hikes priced (plus a small term premium). Latest ${a ? bp(a.v) : '–'}. Grey = US recessions: the spread typically turns deeply negative before and during easing cycles.`);
}
function buildFedPath() {
  const g = $('#cbGrid');
  makeCard(g, { key: 'fp_path', range: false, title: 'Fed funds path: market pricing vs the Fed’s projections', wide: true, tall: true,
    source: 'CBOT 30-day fed funds futures via Yahoo Finance; Federal Reserve Summary of Economic Projections via FRED (FEDTARMD, FEDTARCTH, FEDTARCTL, FEDTARMDLR); FRED (EFFR)', render: renderFpPath });
  makeCard(g, { key: 'fp_years', range: false, title: 'Year-end rate: market vs Fed median', wide: true,
    source: 'Fed funds futures via Yahoo Finance; Fed SEP via FRED (FEDTARMD)', render: renderFpYears });
  makeCard(g, { key: 'fp_table', range: false, title: 'Meeting by meeting', wide: true, sub: 'What the fed funds futures imply for each FOMC decision.',
    source: 'CBOT 30-day fed funds futures via Yahoo Finance; FOMC calendar (federalreserve.gov); odds calculated the CME FedWatch way', render: renderFpTable });
  makeCard(g, { key: 'fp_bars', range: false, title: 'Expected rate after each meeting: now vs 1 and 3 months ago', wide: true,
    source: 'CBOT 30-day fed funds futures via Yahoo Finance', render: renderFpBars });
  makeCard(g, { key: 'fp_hist', title: 'How the expected path has moved', wide: true, defaultRange: '1Y', render: renderFpHist });
  makeCard(g, { key: 'fp_2y', title: 'Market expectations, long history: 2Y Treasury minus fed funds', wide: true, defaultRange: 'MAX',
    source: 'FRED (DGS2, EFFR); recession shading NBER (USREC)', render: renderFp2y });
  for (const k of ['fp_table']) { const r = cards[k].root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
}

// ------------------------------------------------------------------ ECONOMIC CALENDAR
let CAL = null;
const CAL_VIEWS = [['This week', 'this'], ['Next week', 'next'], ['Later', 'later'], ['Recent results', 'past']];
const CAL_REGIONS = ['Malaysia', 'Singapore', 'Australia', 'US', 'China', 'Japan', 'Korea', 'Taiwan', 'India', 'Euro area', 'UK'];
state.calRegions = new Set(CAL_REGIONS); state.calKey = false;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dayMs = s => Date.parse(s + 'T00:00:00Z');
const sgToday = () => { const n = new Date(Date.now() + 8 * 3600e3); return Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()); };
const weekOf = t => t - ((new Date(t).getUTCDay() + 6) % 7) * DAY;   // Monday
const dShort = t => { const d = new Date(t); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
const dLong = t => `${WEEKDAYS[new Date(t).getUTCDay()]} ${dShort(t)}`;
function calSpan(e) { const a = dayMs(e.d); return [a, e.end ? dayMs(e.end) : a]; }
function calStatus(e, today) {
  const [, b] = calSpan(e);
  if (e.actual) return ['done', ''];
  if (dayMs(e.d) > today) return ['upcoming', ''];
  if (e.kind === 'Policy' && !e.pending) return ['done', ''];
  return b >= today ? ['due', e.end ? 'due in this window' : 'due today'] : ['waiting', e.kind === 'Policy' ? 'decided; rate not yet in the data' : 'released; not yet in this dashboard’s data'];
}
function calRows(view) {
  if (!CAL || !CAL.events) return [];
  const today = sgToday(), ws = weekOf(today);
  const ok = e => state.calRegions.has(e.region) && (!state.calKey || e.hi);
  const out = [];
  for (const e of CAL.events.filter(ok)) {
    const [a, b] = calSpan(e);
    let lo, hi;
    if (view === 'this') [lo, hi] = [ws, ws + 6 * DAY];
    else if (view === 'next') [lo, hi] = [ws + 7 * DAY, ws + 13 * DAY];
    else if (view === 'later') [lo, hi] = [ws + 14 * DAY, Infinity];
    else [lo, hi] = [today - 21 * DAY, today - DAY];
    if (view === 'past') { if (b < today && b >= lo) out.push({ e, day: a }); continue; }
    if (view === 'later' ? a >= lo : (a <= hi && b >= lo)) out.push({ e, day: Math.max(a, lo) });
  }
  out.sort((x, y) => view === 'past' ? (y.day - x.day) || x.e.region.localeCompare(y.e.region) : (x.day - y.day) || ((x.e.kind === 'Policy' ? 0 : 1) - (y.e.kind === 'Policy' ? 0 : 1)) || (x.e.sgt || '99').localeCompare(y.e.sgt || '99'));
  return out;
}
function calTiming(e) {
  if (e.conf === 'Live') return ['Scheduled', 'Date from the agency’s release calendar via FRED'];
  if (e.conf === 'Confirmed') return ['Confirmed', 'From the central bank’s published meeting schedule'];
  if (e.conf === 'Rule') return ['Fixed rule', e.detail];
  const [a, b] = calSpan(e);
  return [e.end ? `Window ${dShort(a)}–${dShort(b)}` : 'Estimated', 'Estimated from the usual release pattern; the agency does not publish a machine-readable forward calendar'];
}
function calTable(list, today, { compact = false, weekly = false } = {}) {
  const tbl = el('table', { class: 'perf cal' });
  const heads = compact ? ['Time (SGT)', 'Region', 'Event', 'Previous'] : ['Time (SGT)', 'Region', 'Event', 'Covers', 'Actual', 'Previous', 'Timing', 'Source'];
  const hcls = compact ? ['tm', 'reg', 'ev', 'num'] : ['tm', 'reg', 'ev', 'per', 'num', 'num', 'tim', 'src'];
  tbl.append(el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: hcls[i] })))));
  const tb = el('tbody'), csv = [['Date', ...heads, 'Official page']];
  let day = null;
  for (const { e, day: d } of list) {
    const g = weekly ? weekOf(d) : d;
    if (g !== day) {
      day = g;
      const lab = weekly ? `Week of ${dLong(g)}` : dLong(d) + (d === today ? ' · today' : d === today + DAY ? ' · tomorrow' : '');
      tb.append(el('tr', { class: 'grp' + (d < today ? ' past' : '') + (d === today ? ' today' : '') }, el('td', { colspan: heads.length, text: lab })));
    }
    const [st, stTxt] = calStatus(e, today), [timing, timingTip] = calTiming(e);
    // the event name links to the agency's own release page (owner's request, 23 Nov 2026), in a new tab
    const host = e.url ? e.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0] : '';
    const nameEl = e.url ? el('a', { class: 'cal-link', href: e.url, target: '_blank', rel: 'noopener noreferrer', text: e.name, title: `Open the official release page (${host})` }) : el('span', { text: e.name });
    const name = el('div', {}, el('span', { class: 'star', text: e.hi ? '★' : '', title: e.hi ? 'Key event' : '' }), nameEl);
    if (e.detail && !compact) name.append(el('div', { class: 'muted small', text: e.detail }));
    const prev = e.prev ? e.prev + (e.prev_period && st !== 'done' ? ` (${e.prev_period})` : '') : '–';
    const actual = e.actual ? el('b', { text: e.actual }) : el('span', { class: 'muted small', text: st === 'upcoming' ? '' : '–', title: stTxt || '' });   // a number column: the status is on hover (Design plan 8)
    const cells = compact
      ? [e.sgt || '–', e.region, name, prev]
      : [weekly ? `${WEEKDAYS[new Date(d).getUTCDay()]} ${new Date(d).getUTCDate()}` + (e.sgt ? ' · ' + e.sgt : '') : e.sgt || '–', e.region, name, e.period || e.covers || '', actual, prev, el('span', { class: 'tag ' + e.conf.toLowerCase(), text: timing, title: timingTip }), e.src || ''];
    const cls = compact ? ['tm', 'reg', 'ev', 'num'] : ['tm', 'reg', 'ev', 'per', 'num', 'num', 'tim', 'src'];
    tb.append(el('tr', { class: 'row ' + st, title: e.src ? 'Source: ' + e.src : '' }, ...cells.map((x, i) => el('td', { class: cls[i] }, x))));   // per-event source: hover (column kept in CSV)
    csv.push([iso(d), e.sgt || '', e.region, e.name, ...(compact ? [e.prev || ''] : [e.period || '', e.actual || '', e.prev || '', timing, e.src || '']), e.url || '']);
  }
  tbl.append(tb);
  if (!list.length) tb.append(el('tr', {}, el('td', { colspan: heads.length, class: 'muted', text: 'Nothing in this period for the regions selected.' })));
  return [tbl, tb, csv];
}
function buildCalendar() {
  const panel = $('#tab-calendar');
  const nav = el('div', { class: 'subtabs', role: 'tablist', 'aria-label': 'Period' });
  CAL_VIEWS.forEach(([lab], i) => nav.append(el('button', { type: 'button', role: 'tab', text: lab, 'data-i': i, onclick: () => { state.sub.calendar = i; renderTab(); } })));
  const chips = el('div', { class: 'seg-chips', role: 'group', 'aria-label': 'Regions' });
  const all = el('button', { type: 'button', text: 'All regions', onclick: () => { state.calRegions = new Set(CAL_REGIONS); renderCalendar(); } });
  chips.append(all);
  for (const r of CAL_REGIONS) chips.append(el('button', { type: 'button', text: r, 'data-r': r, title: 'Click to show only this region; Ctrl/⌘-click to add or remove it',
    onclick: ev => { if (ev.ctrlKey || ev.metaKey) { state.calRegions.has(r) ? state.calRegions.delete(r) : state.calRegions.add(r); if (!state.calRegions.size) state.calRegions.add(r); }
      else state.calRegions = state.calRegions.size === 1 && state.calRegions.has(r) ? new Set(CAL_REGIONS) : new Set([r]); renderCalendar(); } }));
  const key = el('label', { class: 'mini-label small' }, el('input', { type: 'checkbox', onchange: ev => { state.calKey = ev.target.checked; renderCalendar(); } }), el('span', { text: '★ Key events only' }));
  const g = el('div', { class: 'grid' });
  panel.append(nav, el('div', { class: 'perf-bar cal-bar' }, chips, key), g);
  makeCard(g, { key: 'cal', range: false, title: 'Economic calendar', wide: true, render: renderCalCard });
  const r = cards.cal.root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true;
}
function renderCalendar() {
  const panel = $('#tab-calendar'), cur = state.sub.calendar || 0;
  panel.querySelectorAll('.subtabs button').forEach(b => b.setAttribute('aria-selected', +b.dataset.i === cur));
  const one = state.calRegions.size === 1 ? [...state.calRegions][0] : null, allOn = state.calRegions.size === CAL_REGIONS.length;
  panel.querySelectorAll('.cal-bar .seg-chips button').forEach(b => b.setAttribute('aria-selected', b.dataset.r ? (!allOn && state.calRegions.has(b.dataset.r)) : allOn));
  cards.cal.render();
  if (one) cards.cal.titleEl.textContent = `Economic calendar: ${one}`;
}
function renderCalCard(c) {
  const b = htmlBody(c);
  c.titleEl.textContent = 'Economic calendar';
  if (!CAL || !CAL.events) { b.append(el('div', { class: 'empty', text: 'The calendar arrives with the next full data refresh.' })); c.csv = null; return; }
  const [lab, view] = CAL_VIEWS[state.sub.calendar || 0], today = sgToday(), ws = weekOf(today);
  const span = { this: `${dShort(ws)} – ${dShort(ws + 6 * DAY)}`, next: `${dShort(ws + 7 * DAY)} – ${dShort(ws + 13 * DAY)}`, later: `from ${dShort(ws + 14 * DAY)} to ${dShort(dayMs(CAL.end))}`, past: 'last 3 weeks' }[view];
  c.subEl.textContent = `${lab}: ${span}. Times are Singapore/Malaysia time (UTC+8); “+1 day” means the next morning here. ★ = key event.`;
  const list = calRows(view);
  const byWeek = view === 'later' || view === 'past';
  const [tbl, tb, csv] = calTable(list, today, { weekly: byWeek });
  b.append(el('div', { class: 'table-wrap' }, tbl));
  foldableGroups(tb, 'cal', byWeek ? (name, i) => i > 0 : null);
  c.csv = csv;
  const notes = [`${list.length} events.`,
    'Timing: “Scheduled” = date from the agency’s own release calendar (US and euro area, via FRED); “Confirmed” = central bank meeting schedule; “Window” = estimated from the usual release pattern (Malaysia, Singapore, Australia, China, Japan, Korea), so check the agency for the exact day.',
    'Actual = the number that release printed, from this dashboard’s data; Previous = the reading before it (for upcoming events, the latest reading). No consensus column: there is no free source of economist forecasts.',
    ...(CAL.notes || [])];
  setNote(c, notes.join(' '));
  setSource(c, `FRED release calendar (US, euro area); Federal Reserve, ECB, Bank of Japan, Bank Negara Malaysia, RBA, Bank of England and MAS schedules (checked ${CAL.verified_on}); release windows estimated from DOSM, SingStat, ABS, NBS, Statistics Bureau of Japan and Korea Customs patterns. Built ${CAL.generated}.`);
}
function renderCalNext(c) {   // Design plan 2: at most six key events in the next 7 days, under day labels
  const b = htmlBody(c);
  if (!CAL || !CAL.events) { b.append(el('div', { class: 'empty', text: 'The calendar arrives with the next full data refresh.' })); return; }
  const today = sgToday();
  const list = CAL.events.filter(e => e.hi).map(e => { const [a, z] = calSpan(e); return { e, a, z }; })
    .filter(({ e, a, z }) => z >= today && a <= today + 7 * DAY && (e.actual == null || e.actual === ''))   // a figure already out is not ahead (22 Dec 2026)
   .map(({ e, a }) => ({ e, day: Math.max(a, today) }))
    .sort((x, y) => (x.day - y.day) || (x.e.sgt || '99').localeCompare(y.e.sgt || '99'));
  const ul = el('ul', { class: 'rows cal' }); let day = null;
  for (const { e, day: d } of list.slice(0, 6)) {
    if (d !== day) { day = d; ul.append(el('li', { class: 'day', text: dLong(d) + (d === today ? ' · today' : d === today + DAY ? ' · tomorrow' : '') })); }
    const name = e.url ? el('a', { href: e.url, target: '_blank', rel: 'noopener noreferrer', text: e.name, title: `${e.name}: open the official release page` }) : el('span', { text: e.name, title: e.name });
    ul.append(el('li', { title: e.src ? 'Source: ' + e.src : '' }, el('span', { class: 'm', text: e.sgt || '–' }),
      el('span', { class: 't' }, el('span', { class: 'm', text: e.region + ' · ' }), name), el('span', { class: 'm', text: e.prev ? 'prev ' + e.prev : '' })));
  }
  if (!list.length) ul.append(el('li', {}, el('span', { class: 't muted', text: 'No key releases in the next 7 days.' })));
  b.append(ul, el('div', { class: 'card-foot' }, el('span', { text: 'Singapore / Malaysia time' }),
    el('a', { href: '#', text: `All ${list.length} →`, onclick: e => { e.preventDefault(); setTab('calendar'); } })));
  c.csv = [['Date', 'Time (SGT)', 'Region', 'Event', 'Previous', 'Official page'], ...list.map(({ e, day: d }) => [iso(d), e.sgt || '', e.region, e.name, e.prev || '', e.url || ''])];
  setNote(c, '');
}

// ------------------------------------------------------------------ sub-tabs
// Each page is split into sub-tabs so only one section shows at a time. Entries are card keys or '#element-id'.
const SUBTABS = {
  overview: [['Today', ['#ovLead', 'moved', 'changes', 'ov_signals', 'fragile', 'cal_next', 'headlines', 'points']], ['Where we are', ['where']], ['Mixed evidence', ['ov_split']]],
  liquidity: [['Fed & reserves', ['netliq', 'comp', 'fund', 'scarcity', 'hf_basis', 'gcb']], ['Credit, money & rates', ['credit', 'nfci', 'm2', 'rates']]],
  alloc: [['Portfolio', ['#poBar', '#poKpis', '#poChanges', 'idea_model', 'po_side', 'idea_modelchart', 'po_src', 'idea_stress']]],   // Design plan 4 (was "Model portfolio"); Design plan 6 folded "Add a fund" in
  markets: [['Performance', ['rebased', 'yields', '#perfCard']], ['Breadth & trend', ['#brKpis', '#sa_mkt_br', 'br_cross', 'br_ew', 'tr_table', 'rs_table', 'rs_chart']], ['Seasonality', ['sea_chart', 'sea_path', 'sea_table']], ['Commodities', ['#sa_mkt_cm', 'cm_rebased', 'cm_curve', 'cm_table']]],
  cbwatch: [['Policy monitor', ['cb_table', 'cb_rates', 'cb_real', 'cb_breadth']],
    ['Path vs dots', ['fp_path', 'fp_years'], 'Fed'], ['By meeting', ['fp_table', 'fp_bars'], 'Fed'], ['Pricing history', ['fp_hist', 'fp_2y'], 'Fed'],
    ...Object.keys(CBS).map(k => [CBS[k].sub, [`cb_path_${k}`, `cb_spread_${k}`, `cb_info_${k}`], 'Asia & Europe'])],
  regime: [['Regime now', ['#regMethod', '#regNow', 'quad', 'comp_gi', 'reg_odds', 'reghist', 'regtable'], 'Regime'], ['What’s driving it', ['reg_contrib', 'reg_now', 'zin'], 'Regime'],
    ['Indicators', ['lei', 'leidrv', 'leadlag', 'cli'], 'Leading'], ['Global business cycle', ['gl_cycle', 'bc_all', 'bc_table', 'bc_cn', 'bc_my', 'bc_ea'], 'Leading'], ['Market signals', ['cugold', 'cycdef'], 'Leading']],
  us: [['Equities', ['#sig_us', 'us_eq', 'br_hl_US', 'br_trend_US', 'br_table_US', 'us_margin']], ['Sectors & styles', ['sty_ratio', 'sty_sect', 'sty_style']], ['Rates & bonds', ['#sa_us_rates', 'us_rates', 'us_be', 'us_fed']], ['Currency', ['#sa_us_fx', 'us_usd_drv']],
    ['Growth & jobs', ['us_jobs', 'us_retail', 'us_realwage', 'gdpnow', 'claims'], 'Economy'], ['Inflation', ['infl_parts', 'inf_now', 'infl'], 'Economy'], ['ISM', ['ism_main', 'ism_ip', 'ism_sv', 'bc_mkt', 'ism_rule'], 'Economy'],
    ['Housing & consumer', ['us_starts', 'us_hpi', 'us_sent', 'us_news', 'us_party', 'us_mort', 'us_carts'], 'Economy'], ['Recession watch', ['sahm', 'recprob'], 'Economy']],
  europe: [['Equities', ['#sig_europe', 'eu_eq']], ['Rates & bonds', ['#sa_europe_rates', 'eu_yields', 'eu_spread', 'eu_hy', 'eu_ecb']], ['Currency', ['#sa_europe_fx', 'eu_fx']], ['Economy', ['eu_infl', 'eu_unemp', 'eu_gdp', 'eu_bci', 'eu_m3']], ['Countries compared', ['#sa_eu_cmp', 'eu_cmp']]],
  de: [['Equities', ['#sig_de', 'eq_de', 'lead_de']], ['Rates & bonds', ['#sa_de_rates', 'y10_de', 'de_ecb']], ['Economy', ['infl_de', 'jobs_de', 'gdp_de', 'act_de', 'conf_de']]],
  fr: [['Equities', ['#sig_fr', 'eq_fr', 'lead_fr']], ['Rates & bonds', ['#sa_fr_rates', 'y10_fr']], ['Economy', ['infl_fr', 'jobs_fr', 'gdp_fr', 'act_fr', 'conf_fr']]],
  it: [['Equities', ['#sig_it', 'eq_it', 'lead_it']], ['Rates & bonds', ['#sa_it_rates', 'y10_it']], ['Economy', ['infl_it', 'jobs_it', 'gdp_it', 'act_it', 'conf_it']]],
  es: [['Equities', ['#sig_es', 'eq_es', 'lead_es']], ['Rates & bonds', ['#sa_es_rates', 'y10_es']], ['Economy', ['infl_es', 'jobs_es', 'gdp_es', 'act_es', 'conf_es']]],
  uk: [['Equities', ['#sig_uk', 'eq_uk', 'lead_uk']], ['Rates & bonds', ['#sa_uk_rates', 'y10_uk', 'uk_boe']], ['Currency', ['#sa_uk_fx', 'fx_uk', 'uk_eurgbp']], ['Economy', ['infl_uk', 'jobs_uk', 'gdp_uk', 'act_uk', 'conf_uk']]],
  japan: [['Equities', ['#sig_japan', 'jp_eq']], ['Rates & bonds', ['#sa_japan_rates', 'jp_policy', 'jp_boj', 'jp_bojsum']], ['Currency', ['#sa_japan_fx', 'fx_jp']], ['Economy', ['jp_infl', 'jp_tankan', 'jp_act']]],
  australia: [['Equities', ['#sig_australia', 'au_eq']], ['Rates & bonds', ['#sa_australia_rates', 'aurates', 'au_rba']], ['Currency', ['#sa_australia_fx', 'audiff', 'cm_iron']], ['Economy', ['auinfl', 'augrowth', 'autot']]],
  fixed: [['Curves & yields', ['curve', 'xcurve', 'slopes', 'teny', 'real']], ['Spreads', ['#sa_fi_sp', 'sp_credit', 'sp_ladder', 'sp_table', 'sp_eq']], ['FX & hedging', ['diff', 'hedged']]],
  asia: [['Across Asia', ['ax_cpi', 'ax_exp', 'ax_10y', 'ax_short', 'ax_ip', 'ax_conf']], ['Asian FX', ['fx_carry', 'asiafx', 'asiaidx']], ['What leads', ['asia_now', 'asia_ll', 'asia_llchart', 'asia_mktlead', 'asia_oil']]],
  my: [['Equities', ['#sig_my', 'eq_my', 'br_hl_MY', 'br_trend_MY', 'br_table_MY']], ['Sectors', ['#sa_my_sec', 'my_sec_table', 'my_sec_rs', 'my_sec_drv', 'cm_palm']], ['Rates & bonds', ['#sa_my_rates', 'myrates', 'my_bnm', 'mylend', 'my_mgs', 'my_klibor', 'my_gap']],
    ['Currency', ['#sa_my_fx', 'myrfx', 'myrtbl', 'fx_my']], ['Economy', ['mylead', 'mygrowth', 'mytrade', 'myprices', 'mymoney']]],
  sg: [['Equities', ['#sig_sg', 'eq_sg', 'br_hl_SG', 'br_trend_SG', 'br_table_SG']], ['Rates & bonds', ['#sa_sg_rates', 'sgrates', 'sgust', 'sghedge']], ['Currency', ['#sa_sg_fx', 'sneer', 'fx_sg']], ['Economy', ['sginfl', 'sggrowth']]],
  cn: [['Equities', ['#sig_cn', 'eq_cn']], ['Rates & bonds', ['#sa_cn_rates', 'cn_rates', 'cn_spread']], ['Currency', ['#sa_cn_fx', 'fx_cn']], ['Economy', ['cn_infl', 'cn_trade', 'cn_conf']]],
  kr: [['Equities', ['#sig_kr', '#sa_kr_eq', 'kr_mkt', 'kr_lead']], ['Rates & bonds', ['#sa_kr_rates', 'kr_rates']], ['Currency', ['#sa_kr_fx', 'fx_kr']], ['Economy', ['#sa_kr_econ', 'kr_trade', 'kr_infl', 'kr_act']]],
  tw: [['Equities', ['#sig_tw', '#sa_tw_eq', 'tw_mkt', 'tw_lead', 'tw_money']], ['Currency', ['#sa_tw_fx', 'fx_tw']], ['Economy', ['tw_trade', 'tw_growth', 'tw_infl']]],
  in: [['Equities', ['#sig_in', 'in_mkt', 'in_lead']], ['Rates & bonds', ['#sa_in_rates', 'in_rates', 'in_oil']], ['Currency', ['#sa_in_fx', 'fx_in']], ['Economy', ['in_infl', 'in_act']]],
  ai: [['Adoption', ['ai_share', 'ai_hist', 'ai_frontier', 'ai_cpr']], ['Business adoption', ['ai_ramp', 'ai_rampspend', 'ai_rampsize']], ['Token market', ['tm_share', 'ai_vendor', 'tm_premium', 'ai_tokprice', 'tm_models']], ['Compute prices', ['gpu_rent', 'gpu_table', 'gpu_vast', 'gpu_nvda', 'gpu_tok']], ['Build-out', ['ai_bench', 'ai_rev', 'ai_dc', 'ai_chips']], ['Chip cycle', ['chip_rs', 'chip_kr', 'chip_my', 'chip_korea', 'chip_silver', 'ai_eq']], ['Memory', ['mem_px', 'mem_lead', 'chip_mem', 'mem_kr']]],   // Design plan 8: usage, then supply
  valuation: [['Scorecard', ['val_table']], ['US equities', ['val_cape', 'val_fwd', 'val_erp']], ['Bonds, FX & global', ['val_tp', 'val_reer', 'val_stretch']]],
  posvol: [['Volatility', ['vol_ts', 'vol_x', 'vol_ratio', 'vol_ivrv']], ['Positioning (CFTC)', ['pos_table', 'pos_ext', 'pos_hist']], ['Sentiment', ['sent_fg', 'sent_aaii', 'sent_naaim', 'sent_table']]],
  stress: [['Stress composite', ['st_hist', 'st_heat', 'st_ofr']], ['Where everything stands', ['st_table']], ['Peak signposts', ['sg_grid', 'sg_share', 'sg_rules']], ['Uncertainty', ['unc_us', 'unc_global', 'unc_gpr']]],
  signals: [['Ideas to investigate', ['sig_ideas', 'sig_exits', 'sig_divtop', 'sig_context']], ['All signals', ['sig_table', 'sig_detail']], ['Divergences', ['sig_div', 'sig_divchart']], ['Track record & method', ['sig_log', 'sig_how']]],
  correlation: [['Matrix & shifts', ['matrix', 'shifts', 'pair']], ['Lead-lag', ['ll_chart', 'll_bars', 'll_table']], ['Sensitivities', ['sens_table']]],
  weekly: [['What moved and why', ['#wkWhy']], ['Scoreboard', ['#wkPage']]],   // Design plan 12, Step 3
};
state.sub = {};
function subActive(node) {
  const g = node.dataset && node.dataset.sub; if (g == null) return true;
  return (state.sub[node.dataset.subtab] || 0) === +g;
}
// "See also" link row at the top of a sub-tab: where a reader would look for something that lives elsewhere
// A "See also" link that is about one card names it (a fourth element, the card's key): the click opens the sub-tab and lands on that
// card, as search does, instead of at the top of the page (fix of 9 Dec 2026: "Malaysia fund (EWM) flows" opened Asia ex-Japan → Across
// Asia at the top, with the Country funds table a screen and a half further down, so the link looked broken). The design check fails
// when a named card is not on the sub-tab its link opens.
function goCard(tab, sub, key) {
  goSub(tab, sub); scrollTo({ top: 0 });
  const c = key && cards[key];
  if (c) setTimeout(() => { if (!c.root.offsetParent) return; c.root.scrollIntoView({ block: 'center', behavior: 'smooth' }); c.root.classList.remove('flash'); void c.root.offsetWidth; c.root.classList.add('flash'); }, 150);
}
function seeAlso(id, grid, links) {
  const d = el('div', { class: 'see-also', id }, el('span', { class: 'muted', text: 'See also: ' }));
  links.forEach(([lab, tab, sub, key], i) => { if (i) d.append(' · ');
    const a = el('a', { href: '#', text: lab, onclick: e => { e.preventDefault(); goCard(tab, sub, key); } }); if (key) a.dataset.card = key; d.append(a); });
  grid.prepend(d); return d;
}
function buildSeeAlso() {
  seeAlso('sa_mkt_br', $('#brGrid'), [['Malaysia breadth', 'my', 'Equities', 'br_hl_MY'], ['Singapore breadth', 'sg', 'Equities', 'br_hl_SG'], ['US breadth', 'us', 'Equities', 'br_hl_US'], ['US sectors & styles', 'us', 'Sectors & styles']]);
  seeAlso('sa_mkt_cm', $('#cmGrid'), [['Palm oil vs Malaysian planters', 'my', 'Sectors', 'cm_palm'], ['Iron ore vs the Australian dollar', 'australia', 'Currency', 'cm_iron']]);
  seeAlso('sa_fi_sp', cards.sp_credit.root.parentElement, [['Euro periphery vs Germany', 'europe', 'Rates & bonds', 'eu_spread']]);
  seeAlso('sa_kr_eq', $('#krGrid'), [['Chip cycle (AI)', 'ai', 'Chip cycle'], ['What leads in Asia', 'asia', 'What leads']]);
  seeAlso('sa_kr_econ', $('#krGrid'), [['Memory chip prices (AI)', 'ai', 'Memory', 'mem_px']]);   // Design plan 8
  seeAlso('sa_tw_eq', $('#twGrid'), [['Chip cycle (AI)', 'ai', 'Chip cycle'], ['What leads in Asia', 'asia', 'What leads']]);
  seeAlso('sa_my_sec', $('#myGrid'), [['Malaysian tech in the chip cycle (AI)', 'ai', 'Chip cycle', 'chip_my'], ['Commodities', 'markets', 'Commodities']]);
  for (const [t, cb] of [['my', 'BNM'], ['australia', 'RBA'], ['japan', 'BoJ'], ['europe', 'ECB'], ['us', 'Path vs dots']])
    seeAlso(`sa_${t}_rates`, $('#' + t + 'Grid'), [[cb === 'Path vs dots' ? 'Fed on the Central banks page' : `${cb} on the Central banks page`, 'cbwatch', cb], ['Yields across markets', 'fixed', 'Yields', 'teny']]);
  for (const t of ['sg', 'cn', 'kr', 'in']) seeAlso(`sa_${t}_rates`, $('#' + t + 'Grid'), [['Policy monitor (all central banks)', 'cbwatch', 'Policy monitor'], ['10-year yields across Asia', 'asia', 'Across Asia', 'ax_10y']]);
  for (const t of ['my', 'sg', 'cn', 'kr', 'tw', 'in', 'japan', 'australia', 'europe']) seeAlso(`sa_${t}_fx`, $('#' + t + 'Grid'), [['Asian FX: carry and value', 'asia', 'Asian FX', 'fx_carry'], ['Rate differentials vs FX', 'fixed', 'FX & hedging', 'diff']]);
  for (const t of ['fr', 'it', 'es']) seeAlso(`sa_${t}_rates`, $('#' + t + 'Grid'), [['Euro periphery vs Germany', 'europe', 'Rates & bonds', 'eu_spread'], ['ECB on the Central banks page', 'cbwatch', 'ECB'], ['The euro', 'europe', 'Currency', 'eu_fx']]);
  seeAlso('sa_de_rates', $('#deGrid'), [['Euro AAA yields', 'europe', 'Rates & bonds', 'eu_yields'], ['ECB on the Central banks page', 'cbwatch', 'ECB'], ['The euro', 'europe', 'Currency', 'eu_fx']]);
  seeAlso('sa_uk_rates', $('#ukGrid'), [['Policy monitor (all central banks)', 'cbwatch', 'Policy monitor'], ['Yields across markets', 'fixed', 'Yields', 'teny']]);
  seeAlso('sa_uk_fx', $('#ukGrid'), [['Asian FX: carry and value (incl. GBP)', 'asia', 'Asian FX', 'fx_carry'], ['Euro and sterling', 'europe', 'Currency', 'eu_fx']]);
  seeAlso('sa_eu_cmp', $('#europeGrid'), [['Germany', 'de'], ['France', 'fr'], ['Italy', 'it'], ['Spain', 'es'], ['UK', 'uk'], ['Euro periphery spreads', 'europe', 'Rates & bonds', 'eu_spread']]);
  seeAlso('sa_us_fx', $('#usGrid'), [['Treasury auctions', 'us', 'Public finances', 'us_auc'], ['Rate differentials vs FX', 'fixed', 'FX & hedging', 'diff'], ['Asian FX: carry and value', 'asia', 'Asian FX', 'fx_carry']]);
}
// Design plan 2, Step 4 (owner's approval, 25 Nov 2026): on the smaller country and region pages the thin asset-class
// sub-tabs merge, in the fixed order, into one "Markets" sub-tab (Singapore merges only rates and currency). Each card
// there carries its asset class above its title. Old labels stay valid through SUB_ALIAS (links, "See also", bookmarks).
const MARKETS_MERGE = { de: 'Markets', fr: 'Markets', it: 'Markets', es: 'Markets', uk: 'Markets', cn: 'Markets', kr: 'Markets', tw: 'Markets', in: 'Markets',
  japan: 'Markets', europe: 'Markets', australia: 'Markets', sg: 'Rates & currency' };
// Design plan 2, Step 5: thin US sub-tabs join a neighbour (12 → 9). [new name, [labels merged, in order]]
const SUB_MERGES = { us: [['Rates & dollar', ['Rates & bonds', 'Currency']], ['Growth & recession', ['Growth & jobs', 'Recession watch']]] };   // Inflation and Inflation pipeline were one sub-tab until 11 Dec 2026 (split for the height budget when "Inflation by component" came in)
// links made with v=5 carry the US order from before that split: read their numeric sub through it (new links carry v=6)
const SUB_V5 = { us: ['Equities', 'Sectors & styles', 'Rates & dollar', 'Growth & recession', 'Cycle sequence', 'Labour leads', 'Inflation', 'ISM', 'Housing & consumer', 'Profits', 'Public finances'] };
// links made until 12 Dec 2026 (v=6 or older, or none) carry the Structured products order from before "Step-down note" came in after
// "Pricer" (Design plan 14, Step 1): read their numeric sub through it (new links carry v=7)
const SUB_V6 = { sp: ['What suits now', 'Underlyings', 'Pricer', 'FX & DCI', 'Protection & rates', 'My notes'] };
const SUB_ALIAS = {}, SUB_V3 = {}, CARD_CLASS = {}, MERGED = {};
// Design plan 8, Step 3: seven small sections folded into their neighbours. Old labels still work (goSub, "See also", links);
// links made before carry v=4 (or v=3) and a numeric sub, read through the orders they were made with (SUB_V4)
const TIDY_ALIAS = { ai: { 'Prices & cost': 'Adoption', 'AI stocks': 'Chip cycle' }, signals: { 'Track record': 'Track record & method', 'How it works': 'Track record & method' },
  correlation: { 'Rolling correlation': 'Matrix & shifts' }, markets: { 'Breadth': 'Breadth & trend', 'Trend': 'Breadth & trend' }, fixed: { 'Curves': 'Curves & yields', 'Yields': 'Curves & yields' } };
const SUB_V4 = { ai: ['Adoption', 'Prices & cost', 'Build-out', 'AI stocks', 'Business adoption', 'Token market', 'Compute prices', 'Chip cycle', 'Memory'],
  signals: ['Ideas to investigate', 'All signals', 'Divergences', 'Track record', 'How it works'], correlation: ['Matrix & shifts', 'Rolling correlation', 'Lead-lag', 'Sensitivities'],
  markets: ['Performance', 'Breadth', 'Trend', 'Seasonality', 'Commodities', 'Gold', 'Watchlist'], fixed: ['Curves', 'Yields', 'Spreads', 'FX & hedging', 'Income menu'] };
function mergeSubs(tab, name, labels, eyebrows) {   // one merged sub-tab at the place of the first part; strips, then "See also", then cards
  const G = SUBTABS[tab]; if (!G) return;
  if (!SUB_V3[tab]) SUB_V3[tab] = G.map(x => x[0]);   // the order old (v=3) bookmarks were made with
  const parts = labels.map(l => G.find(x => x[0] === l)).filter(Boolean); if (parts.length < 2) return;
  const head = [], sees = [], body = [];
  for (const [lab, keys] of parts) for (const k of keys) {
    if (k.startsWith('#sig_')) head.push(k); else if (k.startsWith('#sa_')) sees.push(k); else { body.push(k); if (eyebrows && k[0] !== '#') CARD_CLASS[k] = lab; } }
  const at = G.indexOf(parts[0]), entry = [name, [...head, ...sees, ...body], parts[0][2]];
  if (!entry[2]) entry.length = 2;
  SUBTABS[tab] = [...G.slice(0, at), entry, ...G.slice(at).filter(x => !parts.includes(x))];
  SUB_ALIAS[tab] = { ...(SUB_ALIAS[tab] || {}), ...Object.fromEntries(parts.filter(x => x[0] !== name).map(x => [x[0], name])) };
  (MERGED[tab] = MERGED[tab] || []).push(name);
  const ts = TILE_SETS[tab]; if (ts && !ts[name]) { const src = parts.map(x => ts[x[0]]).find(Boolean); if (src) ts[name] = src; }
}
function mergeMarkets() {   // runs once in init, after every script has added its sub-tabs and before the URL is read
  for (const [tab, list] of Object.entries(SUB_MERGES)) for (const [name, labels] of list) mergeSubs(tab, name, labels, false);
  for (const x of SUBTABS.us) if (!x[2]) x[2] = 'Markets';   // two-level bars (Step 5): every sub-tab belongs to a group
  for (const x of SUBTABS.regime) if (['Household saving', 'PMIs & surveys'].includes(x[0])) x[2] = 'Surveys';
  for (const [tab, name] of Object.entries(MARKETS_MERGE)) {
    if (!SUBTABS[tab] || SUBTABS[tab].some(x => x[0] === name)) continue;
    mergeSubs(tab, name, name === 'Markets' ? ['Equities', 'Rates & bonds', 'Currency'] : ['Rates & bonds', 'Currency'], true);
  }
  for (const [tab, m] of Object.entries(TIDY_ALIAS)) SUB_ALIAS[tab] = { ...(SUB_ALIAS[tab] || {}), ...m };   // Design plan 8, Step 3
}
const subIndexOf = (tab, lab) => { const G = SUBTABS[tab] || []; let i = G.findIndex(x => x[0] === lab);
  if (i < 0 && SUB_ALIAS[tab] && SUB_ALIAS[tab][lab]) i = G.findIndex(x => x[0] === SUB_ALIAS[tab][lab]); return i; };
function mergeSeeAlso() {   // a merged sub-tab shows one "See also" row: the links of the others join the first
  for (const [tab, names] of Object.entries(MERGED)) for (const nm of names) {
    const G = SUBTABS[tab], m = G.find(x => x[0] === nm), ids = m ? m[1].filter(k => k.startsWith('#sa_')) : []; if (ids.length < 2) continue;
    const first = $(ids[0]); if (!first) continue;
    const have = new Set([...first.querySelectorAll('a')].map(a => a.textContent));
    for (const id of ids.slice(1)) { const x = $(id); if (!x) continue;
      for (const a of x.querySelectorAll('a')) if (!have.has(a.textContent)) { have.add(a.textContent); first.append(' · ', a); }
      x.remove(); }
    m[1] = m[1].filter(k => !ids.slice(1).includes(k));
  }
}
function labelAssetCards() {   // the asset class above each card's title in a merged sub-tab
  for (const [k, lab] of Object.entries(CARD_CLASS)) { const c = cards[k]; if (!c || c.root.querySelector('.card-eyebrow')) continue;
    c.titleEl.before(el('span', { class: 'card-eyebrow', text: lab })); }
}
function buildSubtabs() {
  for (const [tab, groups] of Object.entries(SUBTABS)) {
    const panel = $('#tab-' + tab); if (!panel) continue;
    const nodes = groups.map(([, keys]) => keys.map(k => k[0] === '#' ? $(k) : cards[k] && cards[k].root).filter(Boolean));
    const first = nodes.flat()[0]; if (!first) continue;
    // section headings are replaced by the sub-tab bar
    panel.querySelectorAll('.grid > h3.section').forEach(h => h.remove());
    const nav = el('div', { class: 'subtabs', role: 'tablist', 'aria-label': 'Sections' });
    panel.prepend(nav);   // sub-tabs first, then tiles, then cards (WP64): the bar never moves when tiles change
    if (twoLevel(tab)) {   // Design plan 2, Step 5: a row of groups, then only the open group's sub-tabs
      const names = [...new Set(groups.map(x => x[2]))];
      panel.prepend(el('div', { class: 'subgroups', role: 'tablist', 'aria-label': 'Groups' }, ...names.map(g => el('button', { type: 'button', role: 'tab', 'data-g': g,
        onclick: () => { const last = ((state.subLast || {})[tab] || {})[g]; setSub(tab, last != null ? last : groups.findIndex(x => x[2] === g)); } },
        g, el('span', { class: 'cnt', text: String(groups.filter(x => x[2] === g).length) })))));
    }
    const edge = () => nav.classList.toggle('at-end', nav.scrollLeft + nav.clientWidth >= nav.scrollWidth - 4);
    nav.addEventListener('scroll', edge, { passive: true }); addEventListener('resize', edge); setTimeout(edge, 0);
    nav.addEventListener('keydown', e => {   // left and right arrows move between sub-tabs
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const n = groups.length, i = ((state.sub[tab] || 0) + (e.key === 'ArrowRight' ? 1 : n - 1)) % n;
      e.preventDefault(); setSub(tab, i); const b = nav.querySelector(`button[data-i="${i}"]`); if (b) b.focus();
    });
    const two = twoLevel(tab);
    groups.forEach(([label, , grp], i) => {
      if (two) { /* the group row names the groups */ }
      else if (grp && grp !== (groups[i - 1] || [])[2]) nav.append(el('span', { class: 'subtab-group', text: grp }));
      else if (!grp && i && groups[i - 1][2]) nav.append(el('span', { class: 'subtab-group', text: '' }));
      nav.append(el('button', { type: 'button', role: 'tab', text: label, 'data-i': i, onclick: () => setSub(tab, i) }));
      for (const n of nodes[i]) {
        n.dataset.sub = i; n.dataset.subtab = tab;
        if (n.parentElement.classList.contains('grid')) n.parentElement.append(n);   // regroup in sub-tab order
      }
    });
    syncSub(tab);
  }
}
const twoLevel = tab => (SUBTABS[tab] || []).length > 8 && SUBTABS[tab].every(x => x[2]);
function syncSub(tab) {
  const panel = $('#tab-' + tab), cur = state.sub[tab] || 0;
  if (twoLevel(tab)) {   // show the open group's sub-tabs only, and remember the last one opened in each group
    const G = SUBTABS[tab], g = (G[cur] || G[0])[2];
    state.subLast = state.subLast || {}; (state.subLast[tab] = state.subLast[tab] || {})[g] = cur;
    panel.querySelectorAll('.subgroups button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.g === g)));
    panel.querySelectorAll('.subtabs button').forEach(b => { b.hidden = G[+b.dataset.i][2] !== g; });
  }
  panel.querySelectorAll('.subtabs button').forEach(b => { const on = +b.dataset.i === cur; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1;
    if (on && !panel.hidden) { const nav = b.parentElement, l = b.offsetLeft - nav.offsetLeft; if (l < nav.scrollLeft || l + b.offsetWidth > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = l - (nav.clientWidth - b.offsetWidth) / 2; } });
  panel.querySelectorAll('[data-sub]').forEach(n => { if (n.dataset.subtab === tab) n.hidden = +n.dataset.sub !== cur; });
  layoutLone(panel); updatePager(tab);
}
// Design plan 2, Step 3: a half-width card alone on its row takes the whole row (for that view only), so no screen ends
// with a blank half. Worked out from the order of the visible cards; charts that change width are resized.
function layoutLone(panel) {
  if (!panel) return;
  const shown = x => !x.hidden && getComputedStyle(x).display !== 'none';
  for (const g of panel.querySelectorAll('.grid:not(.g3)')) {
    const lone = new Set(); let open = null;
    for (const x of g.children) {
      if (!shown(x)) continue;
      const half = x.classList.contains('card') && !x.classList.contains('wide') && !x.classList.contains('focus');
      if (half) { if (open) open = null; else open = x; }
      else { if (open) lone.add(open); open = null; }
    }
    if (open) lone.add(open);
    for (const x of g.querySelectorAll(':scope > .card')) {
      const want = lone.has(x); if (x.classList.contains('span2') === want) continue;
      x.classList.toggle('span2', want);
      const c = Object.values(cards).find(k => k.root === x);
      if (c && c.inst && !c.chartEl.hidden) requestAnimationFrame(() => c.inst.resize());
    }
  }
}
// "← previous · next →" at the foot of every sub-tab, so a page reads through without going back up to the bar
function updatePager(tab) {
  const panel = $('#tab-' + tab), groups = SUBTABS[tab]; if (!panel || !groups || groups.length < 2) return;
  let pg = panel.querySelector(':scope > .pager');
  if (!pg) { pg = el('nav', { class: 'pager', 'aria-label': 'Previous and next section' }); panel.append(pg); }
  const i = state.sub[tab] || 0;
  const mk = (j, cls) => el('button', { type: 'button', class: cls, title: cls === 'prev' ? 'Previous section ( [ )' : 'Next section ( ] )', onclick: () => setSub(tab, j) },
    el('small', { text: cls === 'prev' ? 'Previous' : 'Next' }), el('b', { text: cls === 'prev' ? '← ' + groups[j][0] : groups[j][0] + ' →' }));
  pg.replaceChildren(...(i > 0 ? [mk(i - 1, 'prev')] : []), ...(i < groups.length - 1 ? [mk(i + 1, 'next')] : []));
}
function setSub(tab, i) {
  state.sub[tab] = i; syncSub(tab);
  if (state.tab === tab) { renderTab(); window.scrollTo({ top: 0 }); }
}
function filterKpis(boxSel, groupOf) {   // show only the KPI tiles that belong to the open sub-tab
  const tab = $(boxSel).closest('.tab-panel').id.slice(4), groups = SUBTABS[tab], sub = groups[state.sub[tab] || 0][0];
  $(boxSel).querySelectorAll('.kpi').forEach(k => { const g = [].concat(groupOf(k.querySelector('.k-label').textContent)); k.hidden = !(g.includes(sub) || g.includes('*')); });   // a tile may belong to several sub-tabs
}

// ------------------------------------------------------------------ REGION PAGES: US · Europe · Asia ex-Japan · Japan · Australia
// Same shape on each page: tiles, then economy, rates & markets and a short policy summary that links to Central banks.
// Existing cards are moved here (REGION_MOVES), not copied.
const REGION_MOVES = {
  us: ['ism_main', 'ism_ip', 'ism_sv', 'bc_mkt', 'ism_rule', 'gdpnow', 'sahm', 'recprob', 'infl_parts', 'inf_now', 'infl', 'claims'],
  japan: ['jp_infl', 'jp_policy', 'jp_tankan', 'jp_act', 'jp_boj'],
  australia: ['aurates', 'auinfl', 'audiff', 'augrowth', 'autot'],
  my: ['my_sec_table', 'my_sec_rs', 'my_sec_drv', 'myrates', 'mylend', 'myrfx', 'myrtbl', 'mylead', 'mygrowth', 'mytrade', 'myprices', 'mymoney'],
  sg: ['sgrates', 'sgust', 'sghedge', 'sneer', 'sginfl', 'sggrowth'],
  cn: ['cn_spread', 'cn_infl', 'cn_trade', 'cn_conf'],
  kr: ['kr_mkt', 'kr_lead', 'kr_rates', 'kr_trade', 'kr_infl', 'kr_act'],
  tw: ['tw_mkt', 'tw_lead', 'tw_money', 'tw_trade', 'tw_growth', 'tw_infl'],
  in: ['in_mkt', 'in_lead', 'in_rates', 'in_oil', 'in_infl', 'in_act'],
};
function moveRegionCards() { for (const [tab, keys] of Object.entries(REGION_MOVES)) { const g = $('#' + tab + 'Grid'); for (const k of keys) if (cards[k]) g.append(cards[k].root); } }
function renderPanel(tab) { for (const c of Object.values(cards)) if (c.root.closest('#tab-' + tab)) c.render(); }
const rebase = (s, from, to) => { const p = pts(s, from, to), b = p.length ? p[0][1] : null; return b ? p.map(([t, v]) => [t, v / b * 100]) : []; };
function lines(c, ids, fmt, axisFmt, opts = {}) {
  const ok = ids.filter(x => (typeof x === 'string' ? has(x) : x)); if (!ok.length) return setEmpty(c, 'Waiting for data.');
  drawLines(c, ok.map(x => typeof x === 'string' ? { name: S[x].label, data: pts(S[x], state.from, state.to) } : x), { fmt, axisFmt, ...opts });
}
function rebasedCard(c, ids) {
  const ok = ids.filter(id => has(id)); if (!ok.length) return setEmpty(c, 'Waiting for data.');
  drawLines(c, ok.map(id => ({ name: S[id].label, data: rebase(S[id], state.from, state.to) })), { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0), hlines: [{ y: 100 }] });
  c.subEl.textContent = `Each = 100 on ${nice(state.from)}, local currency.`;
}
// policy summary: where the central bank stands, with a link to its full page
function renderPolicySummary(c, k) {
  const b = htmlBody(c); cbPrep();
  const rows = [], go = () => k === 'Fed' ? goSub('cbwatch', 'Path vs dots') : goSub('cbwatch', CBS[k].sub);
  if (k === 'Fed') {
    const f = FP ? fedRow() : null; if (!f) { b.append(el('div', { class: 'empty', text: 'Waiting for the Fed futures data.' })); return; }
    rows.push(['Fed funds target', f.rate], ['Next FOMC', f.next ? dShort(dayMs(f.next.d)) + (f.next.sgt ? ' · ' + f.next.sgt + ' SGT' : '') : '–'],
      ['Market pricing', f.gauge], ['Read', f.read], ['Real rate (vs CPI)', f.real == null ? '–' : fmtNum(f.real, 1) + '%']);
  } else {
    const C = CBS[k], st = cbStats(k); if (!st || !st.p) { b.append(el('div', { class: 'empty', text: 'Waiting for data.' })); return; }
    rows.push([C.policyLab[0].toUpperCase() + C.policyLab.slice(1), fmtNum(st.p.v, 2) + '%'], ['Last move', st.last ? `${bp(st.last.d * 100)}, effective ${dShort(st.last.t)} ${new Date(st.last.t).getUTCFullYear()}` : '–'],
      ['Next decision', st.next ? dShort(dayMs(st.next.d)) + (st.next.sgt ? ' · ' + st.next.sgt + ' SGT' : '') : '–'],
      ['Market gauge', st.spread ? `${C.gaugeLab} ${bp(st.spread.v)}` : '–'], ['Read', st.read], ['Real rate', st.real == null ? '–' : fmtNum(st.real, 1) + '%']);
  }
  b.append(el('table', { class: 'perf asset-table kv' }, el('tbody', {}, ...rows.map(([a, v]) => el('tr', { class: 'row' }, el('td', { text: a }), el('td', { class: 'num', text: v }))))),
    el('button', { type: 'button', class: 'ghost more-btn', text: 'Open on Central banks →', onclick: go }));
  setNote(c, 'Summary only; the full picture (implied path, history, decisions) is on the Central banks page.');
  setSource(c, (k === 'Fed' ? 'CBOT 30-day fed funds futures via Yahoo Finance; FRED (EFFR); Federal Reserve projections' : CBS[k].src) + '; inflation from the national statistics office; calculated');
}
const pctF1 = v => sign(v) + fmtNum(Math.abs(v), 1) + '%';
function buildRegions() {
  const us = $('#usGrid'), eu = $('#europeGrid'), jp = $('#japanGrid'), au = $('#australiaGrid');
  // US
  makeCard(us, { key: 'us_jobs', title: 'Jobs: payrolls and unemployment', defaultRange: '5Y', render: c => {
    if (!has('PAYEMS', 'UNRATE')) return setEmpty(c, NO_FRED);
    const P = S.PAYEMS, ch = { t: [], v: [] }; for (let i = 3; i < P.t.length; i++) { ch.t.push(P.t[i]); ch.v.push((P.v[i] - P.v[i - 3]) / 3); }
    drawPair(c, { name: 'Payrolls, monthly change (3m avg, thousands)', data: pts(ch, state.from, state.to) }, { name: 'Unemployment rate, %', data: pts(S.UNRATE, state.from, state.to) },
      { fmtA: v => fmtNum(v, 0) + 'k', fmtB: v => fmtNum(v, 1) + '%', axisA: v => fmtNum(v, 0), axisB: v => fmtNum(v, 1) + '%', zeroA: true });
    const a = asOf(ch, state.to), u = asOf(S.UNRATE, state.to);
    setNote(c, `Payrolls ${a ? sign(a.v) + fmtNum(Math.abs(a.v), 0) + 'k a month (3-month average)' : '–'}; unemployment ${u ? fmtNum(u.v, 1) + '%' : '–'} (${u ? monthLab(u.t) : ''}).`);
    setSource(c, 'BLS via FRED (PAYEMS, UNRATE)'); } });
  makeCard(us, { key: 'us_realwage', title: 'Wages vs prices', wide: true, defaultRange: 'MAX', earliest: Date.UTC(2007, 2, 1), render: renderUsRealWage,   // Design plan 11, chart 4
    kw: ['real wages', 'real wage cushion', 'hourly earnings', 'wage growth', 'ahe'] });
  makeCard(us, { key: 'us_retail', title: 'Real retail sales', defaultRange: '5Y', render: c => {
    if (!has('RETAIL_REAL')) return setEmpty(c, NO_FRED);
    lines(c, [{ name: 'Real retail sales, % YoY', data: pts(yoyOf('RETAIL_REAL'), state.from, state.to) }], pctF1, v => fmtNum(v, 0) + '%', { zero: true });
    setSource(c, 'Census Bureau via FRED (RRSFS), YoY calculated'); } });
  makeCard(us, { key: 'us_be', title: 'Market inflation expectations', defaultRange: '5Y', render: c => {
    lines(c, ['BE5Y', 'BE10Y', 'FWD5Y5Y'].filter(id => has(id)), v => fmtNum(v, 2) + '%', v => fmtNum(v, 1) + '%', { hlines: [{ y: 2, label: '2% target' }] });
    const f = has('FWD5Y5Y') ? asOf(S.FWD5Y5Y, state.to) : null, b5 = has('BE5Y') ? asOf(S.BE5Y, state.to) : null;
    setNote(c, `${b5 ? `5-year breakeven ${fmtNum(b5.v, 2)}%` : ''}${f ? `${b5 ? ', ' : ''}5y5y forward ${fmtNum(f.v, 2)}% (${nice(f.t)})` : ''}. Breakevens = nominal minus inflation-protected Treasury yields; the 5y5y forward is expected inflation in five years' time for the five after, the Fed's favourite gauge of whether long-run expectations stay anchored near 2–2.5%. Household and survey expectations are on US → Inflation (Expectations).`);
    setSource(c, 'FRED (T5YIE, T10YIE, T5YIFR)'); } });
  makeCard(us, { key: 'us_starts', title: 'Housing starts', defaultRange: '10Y', render: c => {
    lines(c, ['HOUST'], v => fmtNum(v, 0) + 'k', v => fmtNum(v, 0), { areas: recessionAreas(state.from, state.to) });
    setNote(c, 'New homes started, thousands a year (seasonally adjusted). Housing tends to turn early in the cycle.'); setSource(c, 'Census Bureau via FRED (HOUST)'); } });
  makeCard(us, { key: 'us_hpi', title: 'Home prices', defaultRange: '10Y', render: c => {
    if (!has('CS_HPI')) return setEmpty(c, NO_FRED);
    lines(c, [{ name: 'Case-Shiller US home prices, % YoY', data: pts(yoyOf('CS_HPI'), state.from, state.to) }], pctF1, v => fmtNum(v, 0) + '%', { zero: true });
    setSource(c, 'S&P CoreLogic Case-Shiller via FRED (CSUSHPINSA), YoY calculated'); } });
  makeCard(us, { key: 'us_mort', title: 'Mortgage rate vs 10Y Treasury', defaultRange: '5Y', render: c => {
    lines(c, ['MORTGAGE30', 'UST10Y'], v => fmtNum(v, 2) + '%', v => fmtNum(v, 1) + '%');
    const st = spStats('MORT_10Y'); setNote(c, st ? `Gap ${fmtNum(st.a.v, 0)}bp, ${ordinal(st.pct)} percentile since ${new Date(st.since).getUTCFullYear()}.` : '');
    setSource(c, 'Freddie Mac via FRED (MORTGAGE30US); FRED (DGS10)'); } });
  makeCard(us, { key: 'us_sent', title: 'Consumer sentiment', defaultRange: '10Y', render: c => {
    lines(c, ['UMCSENT'], v => fmtNum(v, 1), v => fmtNum(v, 0), { areas: recessionAreas(state.from, state.to) }); setSource(c, 'University of Michigan via FRED (UMCSENT)'); } });
  makeCard(us, { key: 'us_news', title: 'News sentiment', defaultRange: '10Y', render: c => renderUsNews(c), earliest: () => state.usNews === 'day' ? Date.UTC(2005, 0, 1) : Date.UTC(1980, 0, 1),   // 23 Dec 2026, docs/leads.js
    seg: { key: 'usNews', options: [['svy', 'vs consumer survey'], ['day', 'Daily']] }, kw: ['news sentiment', 'daily sentiment', 'media tone', 'newspaper', 'economic news', 'sf fed', 'san francisco fed', 'news tone'] });
  // Design plan 5, Step 3: Michigan sentiment by party (sentiment.json) and the Chicago Fed's weekly retail sales (FRED CARTS)
  makeCard(us, { key: 'us_party', title: 'Consumer sentiment by party', defaultRange: 'MAX', earliest: Date.UTC(2017, 0, 1),
    seg: { key: 'usParty', options: [['S', 'Sentiment'], ['E', 'Expectations'], ['C', 'Current conditions']] }, render: renderUsParty });
  makeCard(us, { key: 'us_carts', title: 'Weekly retail sales', defaultRange: '3Y', earliest: Date.UTC(2019, 0, 1),
    seg: { key: 'usCarts', options: [['nom', 'Value'], ['real', 'After inflation']] }, render: renderUsCarts });
  makeCard(us, { key: 'us_rates', title: 'Treasury yields', defaultRange: '3Y', render: c => {
    lines(c, ['UST2Y', 'UST10Y', 'UST30Y', 'REAL10Y'], v => fmtNum(v, 2) + '%', v => fmtNum(v, 1) + '%'); setSource(c, 'US Treasury via FRED'); } });
  state.usMarginSrc = 'finra';
  makeCard(us, { key: 'us_margin', title: 'Margin debt vs money and GDP', defaultRange: 'MAX', earliest: Date.UTC(1997, 0, 1), render: renderUsMargin,   // FINRA starts Jan 1997
    seg: { key: 'usMarginSrc', options: [['finra', 'FINRA monthly'], ['z1', 'Fed quarterly']] },
    seg2: { key: 'usMarginVs', options: [['money', 'vs money'], ['gdp', 'vs GDP']] },   // Design plan 11, chart 5
    kw: ['margin debt gdp', 'margin debt to gdp', 'leverage', 'exuberance'] });
  makeCard(us, { key: 'us_eq', title: 'US equities, rebased', defaultRange: '1Y', render: c => { rebasedCard(c, ['SPX', 'NDX', 'RTY', 'SPXEW']); setSource(c, 'Yahoo Finance'); } });
  // the dollar, real yields and commodities on one chart (owner's request, 24 Nov 2026, after a house chart with the
  // Bloomberg indices: the DXY or the Fed's broad dollar, and the ETN tracking the Bloomberg Commodity Index or the GSCI)
  state.usdDrvUsd = 'dxy'; state.usdDrvCmd = 'bcom';
  makeCard(us, { key: 'us_usd_drv', title: 'USD, real yields & commodities', wide: true, defaultRange: '1Y',
    seg: { key: 'usdDrvUsd', options: [['dxy', 'DXY'], ['broad', 'Broad dollar']] }, seg2: { key: 'usdDrvCmd', options: [['bcom', 'Bloomberg (DJP)'], ['gsci', 'S&P GSCI']] }, render: c => {
    const U = { dxy: ['DXY', 'US Dollar Index (DXY)', 'ICE via Yahoo Finance (DX-Y.NYB)'], broad: ['USD_BROAD', 'US dollar, broad (Fed)', 'Federal Reserve via FRED (DTWEXBGS)'] }[state.usdDrvUsd] || [];
    const K = { bcom: ['DJP', 'Bloomberg Commodity TR (DJP)', 'iPath Bloomberg Commodity Index Total Return ETN via Yahoo Finance (DJP)'], gsci: ['SPGSCI', 'S&P GSCI', 'S&P Dow Jones Indices via Yahoo Finance (^SPGSCI)'] }[state.usdDrvCmd] || [];
    if (!has(K[0], 'REAL10Y', U[0])) return setEmpty(c, 'The commodity index and dollar series arrive with the next data run.');
    const f = state.from, t = state.to;
    drawTriple(c, [{ name: K[1] + ' (left)', data: pts(S[K[0]], f, t), color: col(0), fmt: v => fmtNum(v, 1), axis: v => fmtNum(v, 0) },
      { name: '10Y US real yield (right)', data: pts(S.REAL10Y, f, t), color: col(1), fmt: v => fmtNum(v, 2) + '%', axis: v => fmtNum(v, 1) + '%' },
      { name: U[1] + ' (outer right)', data: pts(S[U[0]], f, t), color: col(2), fmt: v => fmtNum(v, 2), axis: v => fmtNum(v, 0) }]);
    const ch = (id, pct) => { const a = asOf(S[id], t), b = a ? asOf(S[id], addMonths(a.t, -3)) : null; return a && b ? (pct ? a.v / b.v * 100 - 100 : (a.v - b.v) * 100) : null; };
    const r = asOf(S.REAL10Y, t), u = asOf(S[U[0]], t), k = asOf(S[K[0]], t), dr = ch('REAL10Y'), du = ch(U[0], 1), dk = ch(K[0], 1);
    // weekly changes over the period shown: real yield in bp against the dollar, the dollar against commodities
    const wk = (s, pct) => { const m = new Map(); for (const [x, v] of pts(s, f, t)) m.set(Math.floor((x / DAY + 3) / 7), v); const o = new Map(), ks = [...m.keys()].sort((a, b) => a - b);
      for (let i = 1; i < ks.length; i++) if (ks[i] === ks[i - 1] + 1) o.set(ks[i], pct ? m.get(ks[i]) / m.get(ks[i - 1]) - 1 : m.get(ks[i]) - m.get(ks[i - 1])); return o; };
    const cw = (A, B) => { const x = [], y = []; for (const [w, v] of A) if (B.has(w)) { x.push(v); y.push(B.get(w)); } return x.length >= 20 ? pearson(x, y) : null; };
    const R = wk(S.REAL10Y, 0), D = wk(S[U[0]], 1), Kw = wk(S[K[0]], 1), c1 = cw(R, D), c2 = cw(D, Kw);
    const word = v => v == null ? '–' : `${v > 0.3 ? 'together' : v < -0.3 ? 'opposite ways' : 'loosely'} (${corrF(v)})`;
    setNote(c, `Over three months the 10-year real yield ${dr == null ? 'moved –' : `${dr >= 0 ? 'rose' : 'fell'} ${fmtNum(Math.abs(dr), 0)}bp to ${fmtNum(r.v, 2)}%`}, the dollar ${du == null ? '–' : `${du >= 0 ? 'gained' : 'lost'} ${fmtNum(Math.abs(du), 1)}%`} and commodities ${dk == null ? '–' : `${dk >= 0 ? 'gained' : 'lost'} ${fmtNum(Math.abs(dk), 1)}%`} (to ${nice(Math.min(r.t, u.t, k.t))}). `
      + `Week to week over the period shown, the real yield and the dollar moved ${word(c1)}; the dollar and commodities moved ${word(c2)}. `
      + 'Higher real yields raise the return on holding dollars and the cost of carrying commodities, so a stronger dollar and softer commodity prices usually follow; commodities are priced in dollars, so a stronger dollar also makes them dearer for everyone else. '
      + 'Bloomberg’s own indices have no free feed. Commodities: DJP is an exchange-traded note that tracks the Bloomberg Commodity Index’s total return (prices plus the T-bill yield on the collateral, less a 0.75% fee), so its level differs from the index quoted on terminals but its moves match; the S&P GSCI is weighted by world production, mostly energy. Dollar: the DXY (six currencies, mostly the euro) or the Fed’s broad dollar (26 currencies, closer to Bloomberg’s basket, updated weekly).');
    setSource(c, `${K[2]}; FRED (DFII10); ${U[2]}`); } });
  makeCard(us, { key: 'us_fed', title: 'Federal Reserve', range: false, render: c => renderPolicySummary(c, 'Fed') });
  // Europe
  makeCard(eu, { key: 'eu_infl', title: 'Euro area inflation', defaultRange: '5Y', render: c => { cbPrep();
    lines(c, ['EA_HICP_YOY'], v => fmtNum(v, 1) + '%', v => fmtNum(v, 0) + '%', { hlines: [{ y: 2, label: 'ECB 2% target' }] }); setSource(c, 'Eurostat HICP via FRED (CP0000EZ19M086NEST), YoY calculated'); } });
  makeCard(eu, { key: 'eu_unemp', title: 'Euro area unemployment', defaultRange: '10Y', render: c => { lines(c, ['EA_UNEMP'], v => fmtNum(v, 1) + '%', v => fmtNum(v, 1) + '%'); setSource(c, 'Eurostat via ECB Data Portal (LFSI)'); } });
  makeCard(eu, { key: 'eu_gdp', title: 'Euro area GDP growth', defaultRange: '10Y', render: c => {
    if (!has('EA_GDP')) return setEmpty(c, NO_FRED);
    lines(c, [{ name: 'Real GDP, % YoY', data: pts(yoyOf('EA_GDP', 4), state.from, state.to) }], pctF1, v => fmtNum(v, 0) + '%', { zero: true });
    setSource(c, 'Eurostat via FRED (CLVMNACSCAB1GQEA19), quarterly, YoY calculated'); } });
  state.euBci = 'ind';
  makeCard(eu, { key: 'eu_bci', title: 'Business confidence', defaultRange: '10Y', seg: { key: 'euBci', options: [['ind', 'Industry'], ['svc', 'Services']] }, render: c => {
    if (state.euBci !== 'svc') {
      c.subEl.textContent = 'Manufacturing, euro area and Germany: OECD index, 100 = long-run average.';
      lines(c, ['BCI_EA20', 'BCI_DEU'], v => fmtNum(v, 1), v => fmtNum(v, 1), { hlines: [{ y: 100, label: 'long-run average' }] }); setNote(c, ''); return setSource(c, BC_SRC);
    }
    // services confidence, European Commission survey (owner's request, 24 Nov 2026: no free services PMI)
    const L = [['BTS_SVC_EA20', 'Euro area'], ['BTS_SVC_DEU', 'Germany'], ['BTS_SVC_FRA', 'France'], ['BTS_SVC_ITA', 'Italy']].filter(x => has(x[0]));
    if (!L.length) return setEmpty(c, 'Services confidence arrives with the next data run.');
    c.subEl.textContent = 'Services confidence (European Commission survey): % of firms answering better minus worse, seasonally adjusted.';
    drawLines(c, L.map(([id, nm], i) => ({ name: nm, data: pts(S[id], state.from, state.to), color: tok(['--s5', '--s10', '--s3', '--s8'][i]) })), { fmt: v => sign(v) + fmtNum(Math.abs(v), 1), axisFmt: v => fmtNum(v, 0) });
    const a = asOf(S[L[0][0]], state.to), n = pmiNorm(L[0][0]);
    setNote(c, `${L[0][1]} ${sign(a.v)}${fmtNum(Math.abs(a.v), 1)} in ${monthLab(a.t)}${n ? `, against a 2005–today average of ${sign(n.m)}${fmtNum(Math.abs(n.m), 1)}` : ''}. `
      + 'Services are about 70% of the euro-area economy. Business activity, demand over the past three months and expected demand, averaged; compare each line with its own past. The HCOB services PMI is S&P Global’s licensed data and is not shown.');
    setSource(c, 'European Commission business surveys via OECD (business tendency, national indicator)'); } });
  makeCard(eu, { key: 'eu_yields', title: 'Euro AAA yields', defaultRange: '3Y', render: c => {
    const L = [2, 10, 30].map(y => { const s = curveSeries('EA', y); return s ? { name: `Euro AAA ${y}Y`, data: pts(s, state.from, state.to) } : null; }).filter(Boolean);
    if (has('DE_10Y')) L.push({ name: 'Germany 10Y (monthly)', data: pts(S.DE_10Y, state.from, state.to) });
    lines(c, L, v => fmtNum(v, 2) + '%', v => fmtNum(v, 1) + '%'); setSource(c, 'ECB Data Portal (AAA government curve); OECD via FRED (Germany)'); } });
  makeCard(eu, { key: 'eu_spread', title: 'Euro periphery vs Germany', defaultRange: '10Y', render: renderSpEuro });
  makeCard(eu, { key: 'eu_hy', title: 'Euro vs US high-yield spreads', defaultRange: '3Y', render: c => {
    lines(c, ['EUR_HY_OAS', 'HY_OAS'].filter(id => has(id)).map(id => ({ name: S[id].label, data: pts(spSeries(id), state.from, state.to) })), v => fmtNum(v, 0) + 'bp', v => fmtNum(v, 0)); setSource(c, SP_SRC); } });
  makeCard(eu, { key: 'eu_m3', title: 'Euro area money growth (M3)', defaultRange: '10Y', render: c => { lines(c, ['EA_M3_YOY'], v => fmtNum(v, 1) + '%', v => fmtNum(v, 0) + '%', { zero: true }); setSource(c, 'ECB Data Portal (BSI, M3 annual growth)'); } });
  makeCard(eu, { key: 'eu_eq', title: 'European equities, rebased', wide: true, defaultRange: '1Y', render: c => { rebasedCard(c, ['SX5E', 'DAX', 'CAC', 'UKX']); setSource(c, 'Yahoo Finance'); } });
  makeCard(eu, { key: 'eu_fx', title: 'Euro and sterling', defaultRange: '3Y', render: c => {
    if (!has('EURUSD', 'GBPUSD')) return setEmpty(c, 'Waiting for data.');
    drawPair(c, { name: 'EUR/USD', data: pts(S.EURUSD, state.from, state.to) }, { name: 'GBP/USD', data: pts(S.GBPUSD, state.from, state.to) }, { fmtA: v => fmtNum(v, 4), fmtB: v => fmtNum(v, 4), axisA: v => fmtNum(v, 2), axisB: v => fmtNum(v, 2) });
    setSource(c, 'Yahoo Finance'); } });
  makeCard(eu, { key: 'eu_ecb', title: 'European Central Bank', range: false, render: c => renderPolicySummary(c, 'ECB') });
  // Japan and Australia: markets and policy (economy cards move here from the old Asia page)
  makeCard(jp, { key: 'jp_eq', title: 'Japanese equities and the yen', wide: true, defaultRange: '1Y', render: c => {
    if (!has('NKY', 'USDJPY')) return setEmpty(c, 'Waiting for data.');
    drawPair(c, { name: 'Nikkei 225', data: pts(S.NKY, state.from, state.to) }, { name: 'USD/JPY', data: pts(S.USDJPY, state.from, state.to) }, { fmtA: v => fmtNum(v, 0), fmtB: v => fmtNum(v, 2), axisA: v => fmtNum(v, 0), axisB: v => fmtNum(v, 0) });
    setNote(c, 'A weaker yen (USD/JPY up) has tended to lift Japanese exporters and the Nikkei.'); setSource(c, 'Yahoo Finance (^N225, JPY=X)'); } });
  makeCard(jp, { key: 'jp_bojsum', title: 'Bank of Japan', range: false, render: c => renderPolicySummary(c, 'BoJ') });
  makeCard(au, { key: 'au_eq', title: 'ASX 200 and the Australian dollar', defaultRange: '3Y', render: c => {
    if (!has('AS51', 'AUDUSD')) return setEmpty(c, 'Waiting for data.');
    drawPair(c, { name: 'ASX 200', data: pts(S.AS51, state.from, state.to) }, { name: 'AUD/USD', data: pts(S.AUDUSD, state.from, state.to) }, { fmtA: v => fmtNum(v, 0), fmtB: v => fmtNum(v, 4), axisA: v => fmtNum(v, 0), axisB: v => fmtNum(v, 2) });
    setSource(c, 'Yahoo Finance (^AXJO, AUDUSD=X)'); } });
  makeCard(au, { key: 'au_rba', title: 'Reserve Bank of Australia', range: false, render: c => renderPolicySummary(c, 'RBA') });
  for (const k of ['us_fed', 'eu_ecb', 'jp_bojsum', 'au_rba']) { const r = cards[k].root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
}
// ------------------------------------------------------------------ MARKET PAGES: gap fill (WP34)
// Every region and country page shows the same four asset classes. eqCard and fxCard build the missing Equities and
// Currency views from data already loaded; the signals strip lists the Signals page's rules for that market.
const BENCH_ASIA = [['AAXJ', 'Asia ex-Japan (AAXJ, USD)', 'Asia ex-Japan'], ['ACWI', 'World (URTH, USD)', 'world']];
const BENCH_EU = [['SX5E', 'Euro Stoxx 50 (EUR)', 'the Euro Stoxx 50'], ['ACWI', 'World (URTH, USD)', 'world']];
function eqCard(g, key, id, name, extra = [], bench = BENCH_ASIA) {
  makeCard(g, { key, title: `${name} vs ${bench === BENCH_EU ? 'Europe' : 'Asia'} and the world`, defaultRange: '3Y', render: c => {
    if (!has(id)) return setEmpty(c, 'Waiting for data.');
    rebasedLines(c, [[S[id], `${name} (local)`], [inCcy(id, 'USD'), `${name} in US dollars`], ...extra.filter(x => has(x[0])).map(([x, n]) => [S[x], n]),
      ...bench.map(([b2, n2]) => [S[b2], n2])]);
    const t = trendStats(id), u = inCcy(id, 'USD'), a3 = (s2, m) => { const a = asOf(s2, state.latest), b = a && asOf(s2, addMonths(a.t, -m)); return a && b ? (a.v / b.v - 1) * 100 : null; };
    const r3 = has(bench[0][0]) ? a3(u, 3) - a3(inCcy(bench[0][0], 'USD'), 3) : null;
    setNote(c, (t ? `${name} is ${pctF1(t.vs200)} from its 200-day average, ${t.up ? 'in an uptrend' : 'in a downtrend'} (50-day vs 200-day) since ${sinceF(t.cross)}.` : '') +
      (r3 != null && !isNaN(r3) ? ` Over 3 months it has ${r3 >= 0 ? 'beaten' : 'lagged'} ${bench[0][2]} by ${fmtNum(Math.abs(r3), 1)} points in US dollars.` : '') +
      ' Lines are rebased to 100 at the start of the range; the US-dollar line is what a dollar-based investor earned (price only).');
    setSource(c, `Yahoo Finance; converted at daily ${USD_PER[LOCAL_CCY[id]] ? S[USD_PER[LOCAL_CCY[id]][0]].label : 'FX'}`); } });
}
function fxCard(g, key, ccy, extraNote = '') {
  const row = FXC.find(x => x[0] === ccy); if (!row) return;
  const [, pair, dir, rate, reer] = row, hasReer = reer && has(reer);
  const st = 'fx_' + ccy; state[st] = 'spot';
  makeCard(g, { key, title: `${S[pair] ? S[pair].label : pair}: trend and value`, defaultRange: '3Y',
    ...(hasReer ? { seg: { key: st, options: [['spot', 'vs USD'], ['reer', 'Real effective']] } } : {}), render: c => {
    if (!has(pair)) return setEmpty(c, 'Waiting for data.');
    const us = has('UST3M') ? asOf(S.UST3M, state.latest) : null, r = rate && has(rate) ? asOf(S[rate], state.latest) : null, carry = r && us ? r.v - us.v : null;
    const q = hasReer ? pctRank(S[reer], state.latest, 20) : null, t = trendStats(pair), firm = t ? (dir > 0 ? t.up : !t.up) : null;
    const tail = `${carry != null ? ` Carry against the dollar: ${sign(carry)}${fmtNum(Math.abs(carry), 2)}% a year (${S[rate].label.replace(/ \(.*\)$/, '')} minus the US 3-month bill).` : ' No short rate on file, so no carry figure.'}` +
      (q ? ` Real effective rate: ${ordinal(Math.max(1, q.p))} percentile of 20 years (${q.p < 30 ? 'cheap' : q.p > 70 ? 'dear' : 'mid-range'}).` : '') + extraNote;
    if (state[st] === 'reer' && hasReer) {
      const med = (() => { const a = asOf(S[reer], state.latest), v = S[reer].v.filter((_, i) => S[reer].t[i] >= addMonths(a.t, -240)).slice().sort((x, y) => x - y); return v[Math.floor(v.length / 2)]; })();
      drawLines(c, [{ name: S[reer].label, data: pts(S[reer], state.from, state.to) }], { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0), hlines: [{ y: med, label: '20-year median' }] });
      setNote(c, `Higher = the ${ccy} is dearer after inflation, against a basket of trading partners.` + tail);
      return setSource(c, 'BIS via FRED (real broad effective exchange rate, monthly)');
    }
    const s2 = S[pair], i0 = Math.max(0, idxLE(s2, state.from) - 200), m = { t: [], v: [] };
    for (let i = Math.max(i0, 199); i < s2.t.length; i++) { let x = 0; for (let k = i - 199; k <= i; k++) x += s2.v[k]; m.t.push(s2.t[i]); m.v.push(x / 200); }
    drawLines(c, [{ name: s2.label, data: pts(s2, state.from, state.to) }, { name: '200-day average', data: pts(m, state.from, state.to), extra: { lineStyle: { width: 1.5, type: 'dashed', color: col(1) } } }],
      { fmt: v => fmtNum(v, v > 100 ? 1 : 4), axisFmt: v => fmtNum(v, v > 100 ? 0 : 2), endLabels: false });
    setNote(c, (firm == null ? '' : `The ${ccy} is ${firm ? 'firming' : 'weakening'} against the dollar (50-day vs 200-day average)${t && t.cross ? ' since ' + sinceF(t.cross) : ''}.`) +
      (dir < 0 ? ` A falling line = a stronger ${ccy}.` : ` A rising line = a stronger ${ccy}.`) + tail);
    setSource(c, `Yahoo Finance (FX)${rate ? '; ' + srcOf([rate]) : ''}`); } });
}
// Signals page rules whose target is this market: ideas first, then rules switched on
const SIG_TARGETS = { us: ['SPX', 'LH_SPX', 'R_SOX_SPX', 'R_EEM_SPX', 'UST10Y', 'NVDA'], europe: ['SX5E', 'EURUSD'], japan: ['NKY', 'USDJPY'], australia: ['AS51', 'AUDUSD'],
  my: ['KLCI', 'R_KLCI_AAXJ', 'USDMYR'], sg: ['STI', 'USDSGD'], cn: ['CSI300', 'HSI', 'MCHI', 'USDCNY'], kr: ['KOSPI', 'USDKRW'], tw: ['TWSE', 'USDTWD'], in: ['NIFTY', 'IN_10Y', 'USDINR'],
  de: ['DAX'], fr: ['CAC'], it: ['FTSEMIB'], es: ['IBEX'], uk: ['UKX', 'GBPUSD'] };
function sigStrip(tab) {
  const want = SIG_TARGETS[tab], box = el('div', { class: 'sig-strip', id: 'sig_' + tab });
  box.append(el('div', { class: 'sig-strip-h' }, el('b', { text: 'Signals for this market' }), el('a', { href: '#', text: 'Signals page →', onclick: e => { e.preventDefault(); goSub('signals', 'Ideas to investigate'); } })));
  const ideas = SIG ? SIG.ideas.filter(x => want.includes(x.target) && x.net > 0) : [], inIdea = new Set(ideas.flatMap(x => x.signals));
  const on = SIG ? SIG.signals.filter(x => want.includes(x.target) && x.on && !inIdea.has(x.id)).sort((a, b) => (b.active - a.active) || ((SIG.tiers || []).indexOf(a.tier) - (SIG.tiers || []).indexOf(b.tier))) : [];
  const ul = el('ul'), dot = d => el('span', { class: 'qdot', style: `background:${tok(d > 0 ? '--pos' : '--neg')}` });
  const open = id => e => { e.preventDefault(); state.sigSel = id; goSub('signals', 'All signals'); };
  for (const x of ideas) ul.append(el('li', {}, dot(x.dir), el('a', { href: '#', text: `Idea to investigate: ${x.target_name} (${x.target.startsWith('R_') ? (x.dir > 0 ? 'outperformance' : 'underperformance') : sigSide(x) > 0 ? 'bullish' : 'bearish'})`, onclick: e => { e.preventDefault(); goSub('signals', 'Ideas to investigate'); } }),
    el('span', { class: 'muted', text: ` · ${x.signals.length} signal${x.signals.length > 1 ? 's' : ''} for` })));
  const cap = Math.max(0, 4 - ideas.length);
  for (const x of on.slice(0, cap)) ul.append(el('li', {}, dot(x.dir), el('a', { href: '#', text: x.name, onclick: open(x.id) }),
    el('span', { class: 'muted', text: ` · ${x.tier.toLowerCase()}, on since ${x.since ? monthLab(Date.parse(x.since)) : '–'}${x.active ? ' · fresh' : ''}` })));
  if (on.length > cap) ul.append(el('li', { class: 'muted', text: `${on.length - cap} more switched on: see the Signals page.` }));
  if (!ideas.length && !on.length) ul.append(el('li', { class: 'muted', text: SIG ? 'No rule for this market is switched on right now.' : 'Signals arrive with the next data run.' }));
  box.append(ul);
  // one line at rest: "2 ideas and 5 rules on for this market ▸"; the list opens on click (remembered in this browser)
  const n = ideas.length, m = on.length, sum = !SIG ? 'Signals arrive with the next data run' : n || m ? [n ? `${n} idea${n > 1 ? 's' : ''} to investigate` : '', m ? `${m} rule${m > 1 ? 's' : ''} switched on` : ''].filter(Boolean).join(' and ') : 'No rule switched on';
  const openNow = () => { try { return localStorage.getItem('sd-sigstrip-open') === '1'; } catch (e) { return false; } };
  const tog = el('button', { type: 'button', class: 'sig-strip-tog', 'aria-expanded': String(openNow()), text: sum + ' for this market' });
  tog.addEventListener('click', () => { const o = !box.classList.contains('open'); document.querySelectorAll('.sig-strip').forEach(x => { x.classList.toggle('open', o); const t = x.querySelector('.sig-strip-tog'); if (t) t.setAttribute('aria-expanded', String(o)); });
    try { localStorage.setItem('sd-sigstrip-open', o ? '1' : '0'); } catch (e) { /* this visit only */ } });
  box.querySelector('.sig-strip-h b').replaceWith(tog); box.classList.toggle('open', openNow());
  return box;
}
function buildGapCards() {
  // Equities
  eqCard($('#myGrid'), 'eq_my', 'KLCI', 'FBM KLCI');
  eqCard($('#sgGrid'), 'eq_sg', 'STI', 'STI');
  eqCard($('#cnGrid'), 'eq_cn', 'CSI300', 'CSI 300', [['HSI', 'Hang Seng (local)'], ['MCHI', 'MSCI China (MCHI, USD)']]);
  // Currency
  fxCard($('#myGrid'), 'fx_my', 'MYR'); fxCard($('#sgGrid'), 'fx_sg', 'SGD'); fxCard($('#cnGrid'), 'fx_cn', 'CNY');
  fxCard($('#krGrid'), 'fx_kr', 'KRW'); fxCard($('#twGrid'), 'fx_tw', 'TWD', ' Taiwan: no public source for government bond yields or the policy rate is wired in, so the page has no Rates & bonds view.');
  fxCard($('#inGrid'), 'fx_in', 'INR'); fxCard($('#japanGrid'), 'fx_jp', 'JPY');
  // Malaysia rates: BNM summary and the US 2Y − OPR gap against the ringgit
  makeCard($('#myGrid'), { key: 'my_bnm', title: 'Bank Negara Malaysia', range: false, render: c => renderPolicySummary(c, 'BNM') });
  // the gap: US 2Y − OPR, or US − MGS at the same tenor (owner's request, 23 Nov 2026; MGS benchmarks from Bank Negara's API,
  // shortest 3Y: there is no 2-year MGS benchmark)
  state.myGapVs = 'mgs3';
  makeCard($('#myGrid'), { key: 'my_gap', title: 'Rate gap vs USD/MYR', defaultRange: '5Y', wide: true,
    seg: { key: 'myGapVs', options: [['mgs3', '3Y vs MGS'], ['mgs10', '10Y vs MGS'], ['mgs2m', '2Y (monthly)'], ['opr', '2Y vs OPR']] }, render: c => {
    if (!has('USDMYR')) return setEmpty(c, 'Waiting for data.');
    const V = { mgs3: ['UST3Y', 'MY_MGS_3Y', 'US 3Y − MGS 3Y', '3 years', 'FRED (DGS3); Bank Negara Malaysia API (MGS 3Y benchmark close)'],
      mgs10: ['UST10Y', 'MY_MGS_10Y', 'US 10Y − MGS 10Y', '10 years', 'FRED (DGS10); Bank Negara Malaysia API (MGS 10Y benchmark close)'],
      mgs2m: ['UST2Y', 'MY_MGS_2Y_M', 'US 2Y − MGS 2Y (month-end)', '2 years', 'FRED (DGS2); Bank Negara Malaysia API (Monthly Statistical Bulletin, table 2.5: MGS 2Y, monthly)'],
      opr: ['UST2Y', 'MY_OPR', 'US 2Y yield − OPR', 'two years', 'FRED (DGS2); Bank Negara Malaysia (OPR)'] };
    let k = state.myGapVs in V ? state.myGapVs : 'mgs3';
    const wait = k !== 'opr' && !has(V[k][0], V[k][1]); if (wait) k = 'opr';
    const [us, my, name, ten, src] = V[k];
    if (!has(us, my)) return setEmpty(c, 'Waiting for data.');
    const gap = k === 'opr' ? combine(S[us], S[my], (a, b) => a - b, {}, 400 * DAY)
      : k === 'mgs2m' ? (() => { const M = S[my], t = [], v = []; for (let i = 0; i < M.t.length; i++) { const u = asOf(S[us], addMonths(M.t[i], 1) - DAY); if (u && addMonths(M.t[i], 1) - u.t < 10 * DAY) { t.push(u.t); v.push(u.v - M.v[i]); } } return { ...M, kind: 'level', t, v }; })()   // the month's MGS 2Y against the US 2Y at the month's end, dated that day
      : combine(S[my], S[us], (m, u) => u - m, {}, 7 * DAY);
    drawPair(c, { name: name + ', pp', data: pts(gap, state.from, state.to) }, { name: 'USD/MYR', data: pts(S.USDMYR, state.from, state.to) },
      { fmtA: v => sign(v) + fmtNum(Math.abs(v), 2) + 'pp', fmtB: v => fmtNum(v, 4), axisA: v => fmtNum(v, 1), axisB: v => fmtNum(v, 2) });
    const a = asOf(gap, state.to), a1 = a ? asOf(gap, addMonths(a.t, -1)) : null, u = a ? asOf(S[us], a.t) : null, m = a ? asOf(S[my], a.t) : null;
    const lead = a ? `The US pays ${fmtNum(Math.abs(a.v), 2)} points ${a.v < 0 ? 'less' : 'more'} than ${k === 'opr' ? 'the OPR' : 'Malaysia'} at ${ten} (${u ? fmtNum(u.v, 2) + '%' : '–'} against ${m ? fmtNum(m.v, 2) + '%' : '–'}, ${nice(a.t)}${a1 && a1.t < a.t ? `; ${sign(a.v - a1.v)}${fmtNum(Math.abs(a.v - a1.v) * 100, 0)}bp on the month` : ''}). ` : '';
    const P = pts(gap, state.from, state.to).map(([t, x]) => [x, asOf(S.USDMYR, t)]).filter(q => q[1]);
    const r = P.length > 30 ? pearson(P.map(q => q[0]), P.map(q => q[1].v)) : null;
    setNote(c, lead + 'In theory a wider gap weakens the ringgit (USD/MYR up), since holding dollars pays more'
      + (r != null ? `; over the period shown the two ${r > 0.3 ? 'moved together' : r < -0.3 ? 'moved in opposite directions' : 'had little to do with each other'} (correlation ${fmtNum(r, 2)}). ` : '. ')
      + (wait ? 'MGS history arrives with the next data runs; showing the OPR view meanwhile. ' : '')
      + 'The daily MGS benchmarks start at 3 years (no 2-year benchmark), so “3Y vs MGS” is the closest daily match to the US 2-year; “2Y (monthly)” uses the 2-year yield in Bank Negara’s monthly bulletin against the US 2-year at each month’s end; “2Y vs OPR” uses the policy rate. MGS closes are the benchmark issue’s last traded yield; days it did not trade are skipped.');
    setSource(c, src + '; Yahoo Finance (MYR=X)'); } });
  makeCard($('#myGrid'), { key: 'my_mgs', title: 'MGS yields', defaultRange: '3Y', render: c => {
    const ids = ['MY_MGS_3Y', 'MY_MGS_5Y', 'MY_MGS_10Y', 'MY_MGS_20Y', 'MY_MGS_30Y'].filter(id => has(id));
    if (!ids.length) return setEmpty(c, 'MGS yields arrive with the next data run.');
    drawLines(c, [...ids.map(id => ({ name: 'MGS ' + id.slice(7), data: pts(S[id], state.from, state.to) })),
      ...(has('MY_OPR') ? [{ name: 'OPR', data: pts(S.MY_OPR, state.from, state.to), color: tok('--muted'), extra: { step: 'end', lineStyle: { type: 'dashed', width: 1.5 } } }] : [])],
      { fmt: v => fmtNum(v, 2) + '%', axisFmt: v => fmtNum(v, 1) + '%' });
    const v = id => has(id) ? asOf(S[id], state.to) : null, y3 = v('MY_MGS_3Y'), y10 = v('MY_MGS_10Y'), o = v('MY_OPR');
    const y10m = y10 ? asOf(S.MY_MGS_10Y, addMonths(y10.t, -1)) : null;
    setNote(c, (y10 ? `MGS 10Y ${fmtNum(y10.v, 2)}%${y10m && y10m.t < y10.t ? ` (${sign(y10.v - y10m.v)}${fmtNum(Math.abs(y10.v - y10m.v) * 100, 0)}bp on the month)` : ''}` : '')
      + (y3 && y10 ? `, 3Y ${fmtNum(y3.v, 2)}%: the 10Y − 3Y slope is ${fmtNum((y10.v - y3.v) * 100, 0)}bp` : '') + (y3 && o ? `; the 3Y sits ${fmtNum((y3.v - o.v) * 100, 0)}bp over the OPR (${fmtNum(o.v, 2)}%). ` : '. ')
      + 'Malaysian Government Securities, benchmark issues, closing traded yield. A 3Y well above the OPR prices hikes or a term premium; a 3Y below it prices cuts. The Treasury bills (3 to 12 months) are on Central banks → BNM.');
    setSource(c, 'Bank Negara Malaysia API (gov-sec-yield: Malaysian Government Securities, benchmark close); OPR: Bank Negara Malaysia'); } });
  // Design plan 12, Step 1 (owner's question, 8 Dec 2026): the 3-month KLIBOR fixing on its own line. The fixing came in Design plan 10,
  // Step 1, but was drawn only as a spread to the OPR (Central banks → BNM) and used inside other cards.
  state.myKlView = '3m';
  makeCard($('#myGrid'), { key: 'my_klibor', title: '3-month KLIBOR', defaultRange: '5Y', earliest: Date.UTC(2005, 0, 1), wide: true,
    seg: { key: 'myKlView', options: [['3m', '3M'], ['all', '1M · 3M · 6M']] },
    kw: ['klibor', '3m klibor', 'klibor 3 month', 'interbank fixing', 'kuala lumpur interbank offered rate'], render: c => {
    const ids = (state.myKlView === 'all' ? ['MY_KLIBOR_1M', 'MY_KLIBOR_3M', 'MY_KLIBOR_6M'] : ['MY_KLIBOR_3M']).filter(id => has(id));
    if (!ids.length) return setEmpty(c, 'The KLIBOR fixing arrives with the next data run.');
    drawLines(c, ids.map(id => ({ name: `${id.slice(-2)} KLIBOR`, data: pts(S[id], state.from, state.to), extra: { step: 'end' } })),
      { fmt: v => fmtNum(v, 2) + '%', axisFmt: v => fmtNum(v, 2) + '%', endLabels: false });
    const s = S.MY_KLIBOR_3M, a = asOf(s, state.to), y = a && asOf(s, addMonths(a.t, -12)), o = has('MY_OPR') ? asOf(S.MY_OPR, a.t) : null;
    const i0 = idxLE(s, state.from) + 1, i1 = idxLE(s, state.to); let hi = i0, lo = i0;
    for (let i = i0; i <= i1; i++) { if (s.v[i] > s.v[hi]) hi = i; if (s.v[i] < s.v[lo]) lo = i; }
    setNote(c, `The 3-month KLIBOR was fixed at ${fmtNum(a.v, 2)}% on ${nice(a.t)}` + (y ? ` (${fmtNum(y.v, 2)}% a year earlier)` : '')
      + (i1 > i0 ? `; over the range shown it ran from ${fmtNum(s.v[lo], 2)}% (${nice(s.t[lo])}) to ${fmtNum(s.v[hi], 2)}% (${nice(s.t[hi])})` : '') + '.'
      + (o ? ` It sits ${fmtNum((a.v - o.v) * 100, 0)}bp over the OPR (${fmtNum(o.v, 2)}%); the spread and what it prices are on Central banks → BNM.` : '')
      + ' The Kuala Lumpur Interbank Offered Rate is fixed each business day from the rates contributing banks offer one another; it is not the rate on deals actually traded (Bank Negara’s interbank rates). '
      + 'Drawn as published, each fixing held until the next.');
    setSource(c, 'Bank Negara Malaysia open data (data.bnm.gov.my, klibor_daily: KLIBOR fixing)'); } });
  // China rates (the inflation card keeps CPI only)
  makeCard($('#cnGrid'), { key: 'cn_rates', title: 'China: bond yield and money rate', sub: '10Y government bond yield and 3M interbank rate, %. Monthly.',
    render: idsCard(['CN_10Y', 'CN_3M'], v => fmtNum(v, 2) + '%', v => fmtNum(v, 1) + '%', { zero: true }) });
  for (const k of ['my_bnm']) { const r = cards[k].root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true; }
  // signals strip at the top of each Equities sub-tab
  for (const t of Object.keys(SIG_TARGETS)) $('#' + t + 'Grid').prepend(sigStrip(t));
}
// ------------------------------------------------------------------ EUROPE BY COUNTRY (WP36): Germany, France, Italy, Spain, UK
// Euro members share the euro and the ECB, so they have no Currency sub-tab; the UK has its own currency and central bank.
const EU_PAGES = { de: 'Germany', fr: 'France', it: 'Italy', es: 'Spain', uk: 'UK' };
const EUC = {
  de: { n: 'Germany', p: 'DE', cli: 'CLI_DEU', eq: 'DAX', eqn: 'DAX', y10: 'DE_10Y', cpi: 'DE_HICP@yoy' },
  fr: { n: 'France', p: 'FR', cli: 'CLI_FRA', eq: 'CAC', eqn: 'CAC 40', y10: 'FR_10Y', cpi: 'FR_HICP@yoy' },
  it: { n: 'Italy', p: 'IT', cli: 'CLI_ITA', eq: 'FTSEMIB', eqn: 'FTSE MIB', y10: 'IT_10Y', cpi: 'IT_HICP@yoy' },
  es: { n: 'Spain', p: 'ES', cli: 'CLI_ESP', eq: 'IBEX', eqn: 'IBEX 35', y10: 'ES_10Y', cpi: 'ES_HICP@yoy' },
  uk: { n: 'UK', p: 'UK', cli: 'CLI_GBR', eq: 'UKX', eqn: 'FTSE 100', y10: 'UK_10Y', cpi: 'UK_CPI_YOY' },
};
const euCpi = t => scSer(EUC[t].cpi);
const bundSpread = t => has(EUC[t].y10, 'DE_10Y') ? combine(S[EUC[t].y10], S.DE_10Y, (a, b) => (a - b) * 100, { label: `${EUC[t].n} − Germany 10Y`, unit: 'bp' }, 40 * DAY) : null;
function boeNext() { const today = sgToday(); return CAL && CAL.events ? CAL.events.filter(e => e.kind === 'Policy' && e.name.startsWith('BoE') && calSpan(e)[1] >= today)[0] : null; }
function buildEuroCountries() {
  const pc1 = v => fmtNum(v, 1) + '%', pc0 = v => fmtNum(v, 0) + '%', p2 = v => fmtNum(v, 2) + '%';
  for (const [t, X] of Object.entries(EUC)) {
    const g = $('#' + t + 'Grid'), n = X.n, P = X.p;
    // Equities
    eqCard(g, 'eq_' + t, X.eq, X.eqn, [], BENCH_EU);
    makeCard(g, { key: 'lead_' + t, title: `Leading index vs ${X.eqn}`, defaultRange: '10Y', ...leadCard('ll_' + t, [X.cli, 'chg6', `${n} leading index, 6-month change`], [X.eq, 'yoy', `${X.eqn}, % YoY`], 4) });
    // Rates & bonds
    if (t === 'de') {
      makeCard(g, { key: 'y10_de', title: 'Bund vs US Treasury 10Y', defaultRange: '10Y', render: c => {
        lines(c, ['DE_10Y', 'UST10Y'], p2, v => fmtNum(v, 1) + '%');
        const a = has('DE_10Y') && asOf(S.DE_10Y, state.to), u = a && has('UST10Y') && asOf(S.UST10Y, a.t + 31 * DAY);
        setNote(c, a && u ? `The US 10Y pays ${fmtNum((u.v - a.v) * 100, 0)}bp more than the Bund (${monthLab(a.t)}). The Bund is the euro area’s safe asset: other members’ yields are quoted as spreads over it.` : '');
        setSource(c, 'OECD via FRED (IRLTLT01DEM156N, monthly); FRED (DGS10)'); } });
      makeCard(g, { key: 'de_ecb', title: 'Bund vs ECB deposit rate', defaultRange: '10Y', render: c => {
        lines(c, ['DE_10Y', 'EA_DFR'], p2, v => fmtNum(v, 1) + '%');
        const a = has('DE_10Y', 'EA_DFR') ? [asOf(S.DE_10Y, state.to), asOf(S.EA_DFR, state.to)] : null;
        setNote(c, a ? `Bund minus the deposit rate: ${fmtNum((a[0].v - a[1].v) * 100, 0)}bp, the term premium plus what the market expects the ECB to do over ten years.` : '');
        setSource(c, srcOf(['DE_10Y', 'EA_DFR'])); } });
    } else if (t === 'uk') {
      makeCard(g, { key: 'y10_uk', title: 'Gilt vs Bund and Treasury', defaultRange: '10Y', render: c => {
        lines(c, ['UK_10Y', 'DE_10Y', 'UST10Y'], p2, v => fmtNum(v, 1) + '%');
        setNote(c, 'UK 10Y gilt yield (monthly average) against the German Bund and the US Treasury. Daily gilt yields have no free public feed here, so this is monthly.');
        setSource(c, 'OECD Main Economic Indicators (GBR IRLT); FRED'); } });
      makeCard(g, { key: 'uk_boe', title: 'Bank of England: rates vs CPI', defaultRange: '10Y', render: c => {
        lines(c, ['UK_CALL', 'UK_CPI_YOY'], pc1, pc0, { hlines: [{ y: 2, label: '2% target' }], zero: true });
        const nx = boeNext(), r = has('UK_CALL') && asOf(S.UK_CALL, state.to), i = has('UK_CPI_YOY') && asOf(S.UK_CPI_YOY, state.to);
        setNote(c, `Overnight rate (SONIA, which tracks Bank Rate) ${r ? fmtNum(r.v, 2) + '%' : '–'} against CPI ${i ? fmtNum(i.v, 1) + '%' : '–'}: real rate ${r && i ? sign(r.v - i.v) + fmtNum(Math.abs(r.v - i.v), 1) + '%' : '–'}.` +
          (nx ? ` Next BoE decision: ${dShort(dayMs(nx.d))}${nx.sgt ? ' · ' + nx.sgt + ' SGT' : ''}.` : '') + ' A market-implied BoE path has no free public source here.');
        setSource(c, 'OECD Main Economic Indicators (GBR IRSTCI, CP); dates: Bank of England'); } });
    } else {
      // Design plan 8: one card for the Bund comparison (the spread is the difference of the two yields), yields or spread
      state['bund_' + t] = state['bund_' + t] || 'y';
      makeCard(g, { key: 'y10_' + t, title: `${n}: 10Y vs the Bund`, defaultRange: '10Y', seg: { key: 'bund_' + t, options: [['y', 'Yields'], ['s', 'Spread']] }, render: c => {
        const sp = bundSpread(t), a = sp && sp.t.length ? asOf(sp, state.to) : null, q = a ? pctRank(sp, state.latest, 20) : null;
        if (state['bund_' + t] === 's') {
          if (!a) return setEmpty(c, 'Waiting for data.');
          drawLines(c, [{ name: `${n} − Germany 10Y, bp`, data: pts(sp, state.from, state.to) }], { fmt: v => fmtNum(v, 0) + 'bp', axisFmt: v => fmtNum(v, 0), zero: true });
        } else lines(c, [X.y10, 'DE_10Y'], p2, v => fmtNum(v, 1) + '%');
        setNote(c, (a ? `Spread over the Bund ${fmtNum(a.v, 0)}bp (${monthLab(a.t)})${q ? `, ${ordinal(Math.max(1, q.p))} percentile of 20 years` : ''}.` : '')
          + (t === 'it' || t === 'es' ? ' The extra yield investors demand over Germany: the euro area’s stress gauge (it blew out in 2011–12 and in 2018 for Italy).' : ' The extra yield investors demand over Germany.'));
        setSource(c, srcOf([X.y10, 'DE_10Y']) + ' (monthly)' + (state['bund_' + t] === 's' ? '; calculated' : '')); } });
    }
    // Currency (UK only)
    if (t === 'uk') {
      fxCard(g, 'fx_uk', 'GBP');
      makeCard(g, { key: 'uk_eurgbp', title: 'EUR/GBP', defaultRange: '5Y', render: c => {
        if (!has('EURUSD', 'GBPUSD')) return setEmpty(c, 'Waiting for data.');
        const r = combine(S.EURUSD, S.GBPUSD, (a, b) => a / b, { label: 'EUR/GBP' }, 4 * DAY);
        drawLines(c, [{ name: 'EUR/GBP (pounds per euro)', data: pts(r, state.from, state.to) }], { fmt: v => fmtNum(v, 4), axisFmt: v => fmtNum(v, 2) });
        setNote(c, 'Pounds per euro, from EUR/USD and GBP/USD. Rising = a weaker pound against the euro, the UK’s largest trading partner.');
        setSource(c, 'Yahoo Finance (EURUSD=X, GBPUSD=X); calculated'); } });
    }
    // Economy
    makeCard(g, { key: 'infl_' + t, title: `${n}: inflation`, defaultRange: '10Y', render: c => {
      const s2 = euCpi(t); if (!s2) return setEmpty(c, 'Waiting for data.');
      lines(c, [{ name: t === 'uk' ? 'UK CPI, % YoY' : `${n} HICP, % YoY`, data: pts(s2, state.from, state.to) }], pc1, pc0, { zero: true, hlines: [{ y: 2, label: t === 'uk' ? 'BoE 2% target' : 'ECB 2% target' }] });
      setSource(c, t === 'uk' ? 'ONS via OECD Main Economic Indicators (GBR CP)' : `Eurostat HICP via FRED (CP0000${P}M086NEST), YoY calculated`); } });
    makeCard(g, { key: 'jobs_' + t, title: `${n}: unemployment`, defaultRange: '10Y', render: idsCard([P + '_UNEMP'], pc1, pc1) });
    makeCard(g, { key: 'gdp_' + t, title: `${n}: GDP growth`, defaultRange: '10Y', sub: 'Real GDP, year-on-year %. Quarterly.', render: idsCard([P + '_GDP_YOY'], pc1, pc0, { zero: true }) });
    makeCard(g, { key: 'act_' + t, title: `${n}: output, sales and exports`, defaultRange: '5Y', sub: 'Manufacturing output, retail sales volume and exports (USD), year-on-year %.',
      render: idsCard([P + '_MFG_YOY', P + '_RETAIL_YOY', P + '_EXP_YOY'], pc1, pc0, { zero: true }) });
    makeCard(g, { key: 'conf_' + t, title: `${n}: confidence`, defaultRange: '10Y', sub: 'Business (manufacturing) and consumer confidence, net balance of answers. 0 = as many optimists as pessimists.',
      render: idsCard([P + '_BCI', P + '_CCI'], v => fmtNum(v, 1), v => fmtNum(v, 0), { zero: true }) });
  }
  // Europe → Countries compared
  makeCard($('#europeGrid'), { key: 'eu_cmp', title: 'Countries compared', wide: true, range: false, render: renderEuCmp });
  const r = cards.eu_cmp.root; r.querySelector('[title^="Focus"]').hidden = true; r.querySelector('[title^="Download chart as"]').hidden = true;
}
function renderEuCmp(c) {
  const b0 = htmlBody(c), last = (s2) => s2 ? asOf(s2, state.latest) : null, ytd = id => { if (!has(id)) return null; const s2 = S[id], a = asOf(s2, state.latest), b = asOf(s2, Date.UTC(new Date(a.t).getUTCFullYear() - 1, 11, 31)); return a && b ? (a.v / b.v - 1) * 100 : null; };
  const m3 = s2 => { const a = asOf(s2, state.latest), b = a && asOf(s2, addMonths(a.t, -3)); return a && b ? (a.v / b.v - 1) * 100 : null; };
  const rows = [['Euro area', 'europe', 'EA_HICP@yoy', 'EA_UNEMP', null, 'EA10Y', 'SX5E', 'BCI_EA20'], ...Object.entries(EUC).map(([t, X]) => [X.n, t, X.cpi, X.p + '_UNEMP', X.p + '_GDP_YOY', X.y10, X.eq, X.cli])];
  const heads = ['', 'GDP YoY', 'Inflation', 'Jobless', '10Y', 'vs Bund', 'Equity YTD', '3M vs Stoxx', 'Leading 6M'];
  const tb = el('tbody'), csv = [heads], cell = (v, f, cls = '') => el('td', { class: 'num ' + cls, text: v == null || isNaN(v) ? '–' : f(v) });
  const sx = has('SX5E') ? m3(inCcy('SX5E', 'USD')) : null;
  for (const [n, t, cpi, un, gdp, y10, eq, cli] of rows) {
    const g = gdp ? last(has(gdp) ? S[gdp] : null) : (has('EA_GDP') ? last(yoyOf('EA_GDP', 4)) : null), i = last(scSer(cpi)), u = last(has(un) ? S[un] : null), y = last(has(y10) ? S[y10] : null);
    const sp = t !== 'europe' && t !== 'de' && t !== 'uk' ? last(bundSpread(t)) : t === 'uk' && y && has('DE_10Y') ? { v: (y.v - asOf(S.DE_10Y, y.t + 31 * DAY).v) * 100 } : null;
    const e = ytd(eq), rel = has(eq) && sx != null && t !== 'europe' ? m3(inCcy(eq, 'USD')) - sx : null;
    const L = has(cli) ? (() => { const a = asOf(S[cli], state.latest), b = a && asOf(S[cli], addMonths(a.t, -6)); return a && b ? a.v - b.v : null; })() : null;
    const vals = [g && g.v, i && i.v, u && u.v, y && y.v, sp && sp.v, e, rel, L];
    csv.push([n, ...vals]);
    tb.append(el('tr', { class: 'row', style: 'cursor:pointer', title: `Open ${n}`, onclick: () => setTab(t) }, el('td', { class: 'l', text: n }),
      cell(vals[0], pctF1, vals[0] == null ? '' : vals[0] > 0 ? 'up' : 'dn'), cell(vals[1], v => fmtNum(v, 1) + '%', vals[1] == null ? '' : vals[1] > 2.5 ? 'dn' : ''), cell(vals[2], v => fmtNum(v, 1) + '%'),
      cell(vals[3], v => fmtNum(v, 2) + '%'), cell(vals[4], v => fmtNum(v, 0) + 'bp'), cell(vals[5], pctF1, vals[5] == null ? '' : vals[5] > 0 ? 'up' : 'dn'),
      cell(vals[6], v => sign(v) + fmtNum(Math.abs(v), 1), vals[6] == null ? '' : vals[6] > 0 ? 'up' : 'dn'), cell(vals[7], v => sign(v) + fmtNum(Math.abs(v), 2), vals[7] == null ? '' : vals[7] > 0 ? 'up' : 'dn')));
  }
  b0.append(el('div', { class: 'table-wrap' }, el('table', { class: 'perf asset-table' }, el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { text: h, class: i ? '' : 'l' })))), tb)));
  c.csv = csv;
  setNote(c, 'Latest reading of each. Click a country for its page. vs Bund = 10-year spread over Germany (monthly); 3M vs Stoxx = 3-month return in US dollars minus the Euro Stoxx 50’s, in points; Leading 6M = 6-month change in the OECD leading index (euro area: business confidence). Inflation is the HICP for euro members and CPI for the UK.');
  setSource(c, 'Eurostat via FRED; OECD; Yahoo Finance; calculated');
}
function renderEuroCountry(tab) {
  const box = $('#' + tab + 'Kpis'), X = EUC[tab]; box.replaceChildren();
  const tile = (l, v, d, f) => box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: l }), el('div', { class: 'k-value', text: v }), el('div', { class: 'k-delta', text: d }), el('div', { class: 'k-asof', text: f })));
  if (has(X.eq)) { const s2 = S[X.eq], a = asOf(s2, state.to), b = asOf(s2, Date.UTC(new Date(a.t).getUTCFullYear() - 1, 11, 31)); tile(X.eqn, fmtNum(a.v, 0), b ? `YTD ${fmtChg(s2, chg(s2, b.v, a.v))}` : '', 'Yahoo Finance · ' + nice(a.t)); }
  if (tab === 'de' || tab === 'uk') { if (has(X.y10)) { const s2 = S[X.y10], a = asOf(s2, state.to), b = asOf(s2, addMonths(a.t, -3)); tile(tab === 'de' ? 'Bund 10Y' : 'Gilt 10Y', fmtNum(a.v, 2) + '%', b ? `3M ${bp((a.v - b.v) * 100)}` : '', 'monthly · ' + monthLab(a.t)); } }
  else { const sp = bundSpread(tab), a = sp && asOf(sp, state.to); if (a) { const b = asOf(sp, addMonths(a.t, -3)), q = pctRank(sp, state.latest, 20); tile(`${X.n} − Bund 10Y`, fmtNum(a.v, 0) + 'bp', (b ? `3M ${sign(a.v - b.v)}${fmtNum(Math.abs(a.v - b.v), 0)}bp` : '') + (q ? ` · ${ordinal(Math.max(1, q.p))} pct` : ''), 'monthly · ' + monthLab(a.t)); } }
  { const s2 = euCpi(tab), a = s2 && asOf(s2, state.to); if (a) tile(tab === 'uk' ? 'UK CPI' : `${X.n} HICP`, fmtNum(a.v, 1) + '%', 'year on year · target 2%', monthLab(a.t)); }
  for (const [id, l, back] of [[X.p + '_UNEMP', 'Unemployment', 3], [X.p + '_GDP_YOY', 'GDP growth', 3]]) if (has(id)) { const s2 = S[id], a = asOf(s2, state.to), b = asOf(s2, addMonths(a.t, -back));
    tile(l, (id.endsWith('GDP_YOY') ? pctF1(a.v) : fmtNum(a.v, 1) + '%'), b ? `${id.endsWith('GDP_YOY') ? 'prior quarter' : '3M ago'} ${fmtNum(b.v, 1)}%` : '', (s2.freq === 'Q' ? 'quarter to ' + monthLab(addMonths(a.t, 2)) : monthLab(a.t))); }
  renderPanel(tab);
}
// tiles for the region pages (TILE_SETS picks five per sub-tab)
function regionTiles(tab) {
  const box = $('#' + tab + 'Kpis'); if (!box) return; box.replaceChildren();
  const tile = (label, val, delta, foot) => box.append(el('div', { class: 'kpi' }, el('div', { class: 'k-label', text: label }), el('div', { class: 'k-value', text: val }), el('div', { class: 'k-delta', text: delta || '' }), el('div', { class: 'k-asof', text: foot || '' })));
  const lvl = (id, label, fmt, back = 3, unitChg = null) => { if (!has(id)) return; const s = S[id], a = asOf(s, state.to); if (!a) return; const b = asOf(s, addMonths(a.t, -back));
    tile(label, fmt(a.v), b ? `${back}M ${unitChg ? unitChg(a.v - b.v) : fmtChg(s, chg(s, b.v, a.v))}` : '', monthLab(a.t)); };
  const yoyT = (id, label, k = 12) => { if (!has(id)) return; const y = yoyOf(id, k), a = asOf(y, state.to); if (a) tile(label, pctF1(a.v), 'year on year', monthLab(a.t)); };
  const pp = d => sign(d) + fmtNum(Math.abs(d), 2) + 'pp';
  if (tab === 'us') {
    lvl('UNRATE', 'Unemployment rate', v => fmtNum(v, 1) + '%', 3, pp);
    if (has('PAYEMS')) { const P = S.PAYEMS, a = asOf(P, state.to); if (a && a.i >= 3) tile('Payrolls, 3m avg', sign(P.v[a.i] - P.v[a.i - 3]) + fmtNum(Math.abs(P.v[a.i] - P.v[a.i - 3]) / 3, 0) + 'k', 'jobs added a month', monthLab(a.t)); }
    lvl('GDPNOW', 'GDPNow', v => pctF1(v), 1, pp); lvl('CLAIMS_4WK', 'Initial claims, 4wk', v => fmtNum(v, 0) + 'k', 1);
    yoyT('CPI', 'CPI'); yoyT('CORE_PCE', 'Core PCE'); lvl('BE10Y', '10Y breakeven', v => fmtNum(v, 2) + '%', 1); lvl('MICH', 'UMich 1Y expectations', v => fmtNum(v, 1) + '%', 1, pp);
    ismKpis().forEach(([l, v, d, f]) => tile(l, v, d, f));
    lvl('HOUST', 'Housing starts', v => fmtNum(v, 0) + 'k', 3); yoyT('CS_HPI', 'Home prices'); lvl('MORTGAGE30', 'Mortgage rate', v => fmtNum(v, 2) + '%', 1); lvl('UMCSENT', 'Consumer sentiment', v => fmtNum(v, 1), 3);
    lvl('SAHM', 'Sahm rule', v => fmtNum(v, 2) + 'pp', 1, pp); lvl('REC_PROB_NYF', 'Recession odds, 12m', v => fmtNum(v, 0) + '%', 1, pp);
    lvl('UST10Y', 'UST 10Y', v => fmtNum(v, 2) + '%', 1); lvl('UST2Y', 'UST 2Y', v => fmtNum(v, 2) + '%', 1); lvl('DXY', 'US dollar (DXY)', v => fmtNum(v, 1), 1);
    if (has('SPX')) { const s = S.SPX, a = asOf(s, state.to), b = asOf(s, Date.UTC(new Date(a.t).getUTCFullYear() - 1, 11, 31)); tile('S&P 500', fmtNum(a.v, 0), b ? `YTD ${fmtChg(s, chg(s, b.v, a.v))}` : '', nice(a.t)); }
    brTile(box, 'US');
  } else if (tab === 'europe') {
    cbPrep(); const st = cbStats('ECB'); if (st && st.p) tile('ECB deposit rate', fmtNum(st.p.v, 2) + '%', st.read, nice(st.p.t));
    lvl('EA_HICP_YOY', 'Euro HICP inflation', v => fmtNum(v, 1) + '%', 3, pp); lvl('EA_UNEMP', 'Euro unemployment', v => fmtNum(v, 1) + '%', 3, pp);
    lvl('BCI_EA20', 'Euro business confidence', v => fmtNum(v, 1), 3, d => sign(d) + fmtNum(Math.abs(d), 2));
    const it = spStats('IT_DE'); if (it) tile('Italy − Germany 10Y', fmtNum(it.a.v, 0) + 'bp', `${it.read} · ${ordinal(it.pct)} pct`, monthLab(it.a.t));
    lvl('EURUSD', 'EUR/USD', v => fmtNum(v, 4), 1); lvl('SX5E', 'Euro Stoxx 50', v => fmtNum(v, 0), 1);
  } else if (tab === 'japan') {
    lvl('JP_CALL', 'BoJ call rate', v => fmtNum(v, 2) + '%', 3, pp); lvl('JP_CORE_YOY', 'Japan core CPI', v => fmtNum(v, 1) + '%', 3, pp);
    lvl('JP_TANKAN_LM', 'Tankan, manufacturers', v => fmtNum(v, 0), 3, d => sign(d) + fmtNum(Math.abs(d), 0));
    const j = curveSeries('JP', 10); if (j) { const a = asOf(j, state.to), b = asOf(j, addMonths(a.t, -1)); tile('JGB 10Y', fmtNum(a.v, 2) + '%', b ? `1M ${bp((a.v - b.v) * 100)}` : '', nice(a.t)); }
    lvl('USDJPY', 'USD/JPY', v => fmtNum(v, 2), 1); lvl('NKY', 'Nikkei 225', v => fmtNum(v, 0), 1);
  } else if (tab === 'australia') {
    lvl('AU_CASH', 'RBA cash rate', v => fmtNum(v, 2) + '%', 3, pp); lvl('AU_TRIM_YOY', 'Trimmed-mean CPI', v => fmtNum(v, 1) + '%', 3, pp); lvl('AU_UNEMP', 'Unemployment rate', v => fmtNum(v, 1) + '%', 3, pp);
    lvl('AU_10Y', 'Australia 10Y', v => fmtNum(v, 2) + '%', 1); lvl('AUDUSD', 'AUD/USD', v => fmtNum(v, 4), 1); lvl('AS51', 'ASX 200', v => fmtNum(v, 0), 1);
  }
}
// Margin debt as a share of money (owner's request, 22 Nov 2026), from FRED: the Fed's Financial Accounts (broker-dealers'
// receivables from customers, quarterly) against M2 and currency in circulation in the quarter's last month
state.usParty = 'S'; state.usCarts = 'nom';
const UM_PARTY = [['REP', 'Republicans', '--s2'], ['IND', 'Independents', '--s10'], ['DEM', 'Democrats', '--s1']];
function renderUsParty(c) {   // University of Michigan, Table 5b: the index for each party (sentiment.json)
  const k = state.usParty, what = { S: 'consumer sentiment', E: 'the expectations index', C: 'the current-conditions index' }[k];
  if (!has(`UM${k}_REP`)) return setEmpty(c, 'Michigan’s table by party arrives with the next data run.');
  drawLines(c, UM_PARTY.map(([p, lab, tk]) => ({ name: lab, data: pts(S[`UM${k}_${p}`], state.from, state.to), color: tok(tk) })),
    { fmt: v => fmtNum(v, 1), axisFmt: v => fmtNum(v, 0) });
  const [r, i, d] = UM_PARTY.map(([p]) => asOf(S[`UM${k}_${p}`], state.latest)), gap = r.v - d.v;
  setNote(c, `In ${monthLab(r.t)} ${what} was ${fmtNum(r.v, 1)} among Republicans, ${fmtNum(i.v, 1)} among Independents and ${fmtNum(d.v, 1)} among Democrats: `
    + `${Math.abs(gap) < 0.5 ? 'no gap' : `a gap of ${fmtNum(Math.abs(gap), 0)} points`} between the two parties.`
    + ' The University of Michigan asks every respondent which party they usually think of themselves as belonging to. Readings swing with the party in the White House, so the level of each line says as much about politics as about spending; the Independents and the change in the gap are the cleaner reads. Final monthly readings (the mid-month preliminary figure is not in the table); every month since February 2017. The index for all households is in “Consumer sentiment”.');
  setSource(c, 'University of Michigan, Surveys of Consumers, Table 5b (by political party)');
}
function renderUsCarts(c) {   // Chicago Fed Advance Retail Trade Summary: weekly, seasonally adjusted, 48 weeks a year
  const id = state.usCarts === 'real' ? 'CARTS_REAL' : 'CARTS';
  if (!has(id)) return setEmpty(c, 'The Chicago Fed’s weekly retail series arrives with the next data run.');
  const y = yoyOf(id, 48), d = pts(y, state.from, state.to), name = `Retail sales excluding autos${id === 'CARTS_REAL' ? ', after inflation' : ''}, % on a year`;
  const o = baseOpt(); o.legend.show = false; o.grid.top = 14;
  o.xAxis = timeAxis(); o.yAxis = valAxis(v => fmtNum(v, 0) + '%');
  o.tooltip = { ...o.tooltip, trigger: 'axis', formatter: ps => `Week to ${nice(ps[0].value[0])}<br>${name}: <b>${pctF1(ps[0].value[1])}</b>` };
  o.series = [{ type: 'bar', name, data: d, barMaxWidth: 7, itemStyle: { color: tok('--s1') } }];
  setZoomable(c, o);
  c.csv = toCSV([{ name, data: d }]);
  const a = asOf(y, state.latest), i = idxLE(y, a.t), b = i >= 4 ? { t: y.t[i - 4], v: y.v[i - 4] } : null;
  setNote(c, `In the week to ${nice(a.t)} retail sales excluding autos${id === 'CARTS_REAL' ? ', after inflation,' : ''} were ${pctF1(a.v)} on a year` + (b ? ` (four weeks earlier: ${pctF1(b.v)}).` : '.')
    + ' The Federal Reserve Bank of Chicago’s weekly estimate (CARTS) of the Census Bureau’s monthly retail sales, built from card spending and other private data, seasonally adjusted. It is published twice a month, so it runs two to four weeks behind. Its calendar has four weeks a month (48 a year), so “a year earlier” is 48 weeks back. After inflation: divided by the Chicago Fed’s own weekly index of retail prices.');
  setSource(c, `Federal Reserve Bank of Chicago, Advance Retail Trade Summary, via FRED (${id === 'CARTS_REAL' ? 'CARTSR' : 'CARTS'}); % on a year calculated`);
}
function marginRatios(src = 'z1') {   // 'finra': FINRA debit balances, monthly (leads.json); 'z1': Fed Financial Accounts, quarterly (FRED)
  const id = src === 'finra' ? 'FINRA_DEBIT' : 'MARGIN_Z1';
  if (!has(id, 'M2')) return null;
  const Z = S[id], m2 = { id: 'MARGIN_M2', label: 'Margin debt as % of M2', t: [], v: [] }, cc = { id: 'MARGIN_CC', label: 'Margin debt as % of currency in circulation', t: [], v: [] };
  for (let i = 0; i < Z.t.length; i++) {   // money in the same month (FINRA) or the quarter's last month (Fed); a month not yet published uses the latest within two months
    const end = src === 'finra' ? Z.t[i] : addMonths(Z.t[i], 2), a = asOf(S.M2, end), b = has('CURRCIR_M') ? asOf(S.CURRCIR_M, end) : null;
    if (a && end - a.t <= 62 * DAY) { m2.t.push(Z.t[i]); m2.v.push(Z.v[i] / 1000 / a.v * 100); }
    if (b && end - b.t <= 62 * DAY) { cc.t.push(Z.t[i]); cc.v.push(Z.v[i] / 1000 / b.v * 100); }
  }
  return m2.t.length ? { m2, cc } : null;
}
// Design plan 11, chart 5 (owner's request, 7 Dec 2026): margin debt as % of nominal GDP on quarter-ends only. GDP is quarterly, so each
// point is the margin figure for the quarter's last month (FINRA) or the quarter (Fed) over that quarter's GDP at an annual rate; the
// months in between and the months after the last published quarter are not drawn (GDP is never carried forward).
state.usMarginVs = 'money';
const MARGIN_PEAKS = [Date.UTC(2000, 2, 24), Date.UTC(2007, 9, 9), Date.UTC(2022, 0, 3)];   // S&P 500 closing highs before the 2000, 2007 and 2022 falls
function marginGdp(src) {
  const id = src === 'finra' ? 'FINRA_DEBIT' : 'MARGIN_Z1'; if (!has(id, 'GDP')) return null;
  const Z = S[id], G = S.GDP, zm = new Map(Z.t.map((t, i) => [t, Z.v[i]])), out = { id: 'MARGIN_GDP', label: 'Margin debt as % of GDP', unit: '%', t: [], v: [] };
  for (let i = 0; i < G.t.length; i++) {
    const q = G.t[i], m = zm.get(src === 'finra' ? addMonths(q, 2) : q);   // FINRA: the quarter's last month; Fed: the quarter itself
    if (m != null && G.v[i]) { out.t.push(addMonths(q, 2)); out.v.push(m / 1000 / G.v[i] * 100); }   // dated at the quarter's last month
  }
  return out.t.length ? out : null;
}
function renderUsMarginGdp(c, fin) {
  const R = marginGdp(fin ? 'finra' : 'z1');
  if (!R) return setEmpty(c, fin ? 'FINRA margin statistics or GDP arrive with the next data run.' : 'Waiting for the next data run (Fed Financial Accounts and GDP via FRED).');
  drawLines(c, [{ name: 'Margin debt ÷ nominal GDP', data: pts(R, state.from, state.to) }], { fmt: v => fmtNum(v, 2) + '%', axisFmt: v => fmtNum(v, 1) + '%' });
  const n = R.v.length - 1, now = R.v[n], tNow = R.t[n], q = t => dateLab(t, 'q'), p2 = v => fmtNum(v, 2) + '%';
  let pk = 0; R.v.forEach((v, i) => { if (v > R.v[pk]) pk = i; });
  let since = null; for (let i = n - 1; i >= 0; i--) if (R.v[i] >= now) { since = R.t[i]; break; }
  const peaks = MARGIN_PEAKS.map(P => { let b = -1; R.t.forEach((t, i) => { const e = addMonths(t, 1) - DAY; if (Math.abs(e - P) <= 92 * DAY && (b < 0 || Math.abs(e - P) < Math.abs(addMonths(R.t[b], 1) - DAY - P))) b = i; }); return b < 0 ? null : `${q(R.t[b])} ${p2(R.v[b])}`; }).filter(Boolean);
  const F = S.FINRA_DEBIT, lastM = fin && F.t.length ? { t: F.t[F.t.length - 1] } : null, y0 = new Date(R.t[0]).getUTCFullYear();   // not asOf: the card is dated by the quarters drawn
  setNote(c, `Margin debt is ${p2(now)} of GDP (${q(tNow)}), `
    + (pk === n ? `a record since ${y0}.` : `below the record of ${p2(R.v[pk])} in ${q(R.t[pk])}${since && since !== R.t[pk] ? `, and the highest since ${q(since)}` : ''}.`)
    + (peaks.length ? ` At the quarter-ends nearest the S&P 500's highs before the 2000, 2007 and 2022 falls it was ${peaks.join(', ')}.` : '') + ' '
    + (fin ? 'Each point: FINRA debit balances in customers’ securities margin accounts at the end of the quarter’s last month, over that quarter’s nominal GDP (BEA, seasonally adjusted annual rate). '
      : 'Each point: the Fed Financial Accounts’ margin loans by broker-dealers to customers at the end of the quarter (narrower than FINRA’s measure), over that quarter’s nominal GDP (BEA, seasonally adjusted annual rate). ')
    + 'Quarter-ends only: GDP is quarterly, so the months in between are not drawn and no GDP figure is carried forward'
    + (lastM && lastM.t > tNow ? `; FINRA already has ${monthLab(lastM.t)}, which appears once GDP for ${q(addMonths(tNow, 3))} is published.` : '.'));
  setSource(c, fin ? 'FINRA margin statistics (debit balances); BEA via FRED (GDP); calculated' : 'FRED: Fed Financial Accounts Z.1 (BOGZ1FL663067003Q), BEA (GDP); calculated');
}
function renderUsMargin(c) {
  const fin = state.usMarginSrc === 'finra';
  if (fin && typeof ldWait === 'function' && ldWait(c)) return;   // FINRA's file comes with leads.json
  if (state.usMarginVs === 'gdp') return renderUsMarginGdp(c, fin);   // Design plan 11, chart 5
  const R = marginRatios(fin ? 'finra' : 'z1'); if (!R) return setEmpty(c, fin ? 'FINRA margin statistics arrive with the next data run.' : 'Waiting for the next data run (Fed Financial Accounts via FRED).');
  const { m2, cc } = R;
  drawPair(c, { name: 'Margin debt ÷ currency in circulation (left)', data: pts(cc, state.from, state.to) }, { name: 'Margin debt ÷ M2 (right)', data: pts(m2, state.from, state.to) },
    { fmtA: v => fmtNum(v, 1) + '%', fmtB: v => fmtNum(v, 2) + '%', axisA: v => fmtNum(v, 0) + '%', axisB: v => fmtNum(v, 1) + '%' });
  const n = m2.v.length - 1, now = m2.v[n], tNow = m2.t[n], q = t => dateLab(t, fin ? 'm' : 'q');
  let since = null; for (let i = n - 1; i >= 0; i--) if (m2.v[i] >= now) { since = m2.t[i]; break; }
  let pk = 0; m2.v.forEach((v, i) => { if (v > m2.v[pk]) pk = i; });
  const pct = m2.v.filter(v => v <= now).length / m2.v.length * 100, z = asOf(S[fin ? 'FINRA_DEBIT' : 'MARGIN_Z1'], tNow), mLast = asOf(S.M2, state.latest);
  const yoy = fin ? asOf(S.FINRA_DEBIT, addMonths(tNow, -12)) : null, y0 = new Date(m2.t[0]).getUTCFullYear();
  const pp = m2.v.slice(0, n).reduce((b, v, i) => v > m2.v[b] ? i : b, 0);   // highest before the latest reading
  setNote(c, `Margin debt is ${fmtNum(now, 2)}% of M2 (${q(tNow)}; $${fmtNum(z.v / 1e6, 2)}tn${yoy ? `, ${pctF1((z.v / yoy.v - 1) * 100)} on a year` : ''}), ${!since ? `a record since ${y0}; the previous peak was ${fmtNum(m2.v[pp], 2)}% in ${q(m2.t[pp])}`
    : m2.t[pk] >= addMonths(tNow, -12) ? `just below the record ${fmtNum(m2.v[pk], 2)}% set in ${q(m2.t[pk])} (${ordinal(Math.round(pct))} percentile since ${y0})`
    : `the highest since ${q(since)} (${ordinal(Math.round(pct))} percentile since ${y0}); the peak was ${fmtNum(m2.v[pk], 2)}% in ${q(m2.t[pk])}`}. `
    + 'Borrowing to buy shares rises with confidence and peaked near the 2000, 2007 and 2021 market tops; a fast fall marks forced selling. '
    + (fin ? `FINRA: debit balances in customers’ securities margin accounts at member firms, monthly from 1997, published about three weeks after the month.${mLast && mLast.t < tNow ? ` M2 for ${q(tNow)} is not out yet, so the latest month uses ${monthLab(mLast.t)}’s M2.` : ''} “Fed quarterly” shows the narrower Financial Accounts measure on FRED.`
      : 'Fed Financial Accounts: broker-dealers’ receivables from customers (margin loans and other receivables), quarterly, published about ten weeks after the quarter; narrower than FINRA’s monthly debit balances, so its levels and peaks differ. Each ratio uses money in the quarter’s last month.'));
  setSource(c, fin ? 'FINRA margin statistics (debit balances); FRED: M2 (M2SL), currency in circulation (MBCURRCIR); calculated'
    : 'FRED: Fed Financial Accounts Z.1 (BOGZ1FL663067003Q), M2 (M2SL), currency in circulation (MBCURRCIR); calculated');
}
function renderRegion(tab) { regionTiles(tab); renderPanel(tab); }

// ------------------------------------------------------------------ SEARCH (Ctrl+K, "/", or the sidebar button)
// Design plan 8, Step 4: search finds pages, sections, charts (by title, description, source, the series they draw, the rows of
// their tables and other names), markets, and every series in the store ("Data": Enter opens the card that draws it, or a quick
// look when none does). Every word must match; a whole word ranks above the start of a word, which ranks above letters inside a
// word; an exact name comes first, and pages and sections before charts. docs/find.json, written by a passing design check, says
// which series and table rows each card shows; a card missing from it is still found by its title.
// Other names: the words on the left are also searched as the words on the right (or as each of several). Add a line whenever a search comes up empty.
const SEARCH_ALIAS = {
  'jolts': 'job openings', 'sloos': 'lending standards', 'gilts': 'gilt', 'gilt yields': 'gilt',
  'dot plot': 'dots', 'dots': 'path dots', 'fcn': 'structured products', 'autocall': ['structured products', 'step down note'], 'autocallable': ['structured products', 'step down note'],
  'worst of': 'step down note', 'knock in': 'step down note', 'knock out': 'step down note', 'step in': 'step down note',   // Design plan 14
  'eln': 'structured products', '200 day': 'trend', '200d': 'trend', 'dram': 'memory', 'nand': 'memory',
  'flash memory': 'memory', 'hbm': 'memory', 'kl interbank': 'klibor', 'kuala lumpur interbank': 'klibor', 'nodx': 'singapore exports', 'eps': 'earnings', 'reer': 'real effective exchange rate',
  'new home prices': 'china property', 'home prices china': 'china property', '70 cities': 'china property', 'fiscal deficit': 'federal budget',
  'budget deficit': 'federal budget', 'mmf': 'money market funds', 'ringgit': 'myr', 'ppi': ['producer prices', 'producer vs consumer prices'], 'ppi components': 'inflation by component', 'p e': 'valuation', 'pe ratio': 'valuation',
  'yen': 'jpy', 'euro': 'eur', 'bund': 'germany 10y', 'opr': 'overnight policy rate', 'tips': 'real yield', 'dxy': 'dollar index',
  'drivers': 'what moved and why', 'what drove': 'what moved and why', 'why markets moved': 'what moved and why', 'market drivers': 'what moved and why',   // Design plan 12
};
const SR_KIND = { Page: 0, Section: 1, Chart: 2, Market: 3, Data: 4 };
const SR_HOME = ['my', 'sg'];   // the owner's home pages: their cards come first when several draw a series
const sTok = s => String(s == null ? '' : s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
function sLvl(w, T) {   // 0 = a whole word (singular or plural), 1 = the start of a word, 2 = letters inside a word (3+ letters), 3 = not there
  let b = 3; const w1 = w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : null, w2 = w + 's';
  for (const t of T) { if (t === w || t === w1 || t === w2) return 0; if (b > 1 && t.startsWith(w)) b = 1; else if (b > 2 && w.length >= 3 && t.includes(w)) b = 2; }
  return b;
}
let FIND = null, findLoading = null;
function loadFind() {   // which series and table rows each card shows (docs/find.json); loaded the first time search opens
  if (FIND) return Promise.resolve(FIND);
  return findLoading || (findLoading = fetch('find.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null)
    .then(d => { FIND = d && d.cards ? d : { cards: [] }; return FIND; }));
}
const findCard = k => FIND && FIND.cards.find(x => x.k === k);
function findCardsFor(id) {   // cards that draw a series: home pages first, then the one that names it, then the most focused, then page order
  if (!FIND) return [];
  const L = sTok(S_RAW[id] && S_RAW[id].label).filter(w => w.length > 2);
  return FIND.cards.map((x, i) => ({ x, i })).filter(({ x }) => x.ids.includes(id) && cards[x.k])
    .map(({ x, i }) => ({ x, i, home: SR_HOME.includes(x.tab) && x.ids.length <= 8 ? 0 : 1, name: L.some(w => sTok(x.title).includes(w)) ? 0 : 1, wide: x.ids.length > 8 ? 1 : 0 }))
    .sort((a, b) => a.home - b.home || a.name - b.name || a.wide - b.wide || a.i - b.i).map(({ x }) => x);
}
function searchIndex() {
  const out = [], seen = new Set(), add = x => { x.L = sTok(x.label); x.H = sTok(x.hay); out.push(x); };
  for (const [t, title] of Object.entries(TAB_TITLES)) if ($('#tab-' + t)) add({ kind: 'Page', label: title, where: '', tab: t, hay: title });
  for (const [t, groups] of Object.entries(SUBTABS)) groups.forEach(([lab, , grp], i) => add({ kind: 'Section', label: lab, where: TAB_TITLES[t] + (grp ? ' · ' + grp : ''), tab: t, sub: i, hay: [lab, grp, TAB_TITLES[t]].join(' '),
    full: sTok(TAB_TITLES[t] + ' ' + lab).join(' ') }));   // "China property" is the exact name of China → Property
  for (const [k, c] of Object.entries(cards)) {
    const panel = c.root.closest('.tab-panel'); if (!panel) continue;
    const t = panel.id.slice(4), sub = c.root.dataset.sub != null ? +c.root.dataset.sub : null, label = c.titleEl.textContent || c.title, f = findCard(k);
    const data = f ? [...f.ids, ...(f.ids.length <= 12 ? f.ids.map(id => S_RAW[id] && S_RAW[id].label) : []), ...f.rows] : [];
    add({ kind: 'Chart', label, where: (TAB_TITLES[t] || t) + (sub != null && SUBTABS[t] ? ' → ' + SUBTABS[t][sub][0] : ''), tab: t, sub, card: c,
      hay: [label, c.title, c.subEl.textContent, c.source, ...(c.kw || []), ...data].join(' ') });
  }
  for (const r of perfRows()) if (!seen.has(r.id)) { seen.add(r.id); add({ kind: 'Market', label: r.s.label, where: 'Markets → Performance', tab: 'markets', sub: 0, asset: r, hay: [r.s.label, r.id, r.s.group, r.s.source].join(' ') }); }
  for (const [id, s] of Object.entries(S_RAW)) {   // every series in the store
    if (!s || !s.label || !s.t || !s.t.length || /_YOYc$|_at$|_qly$/.test(id)) continue;
    const to = findCardsFor(id)[0], c = to && cards[to.k];
    add({ kind: 'Data', label: s.label, id, card: c || null, tab: to ? to.tab : null, sub: c && c.root.dataset.sub != null ? +c.root.dataset.sub : null,
      where: to ? `${id} → ${TAB_TITLES[to.tab] || to.tab}${to.sub ? ' → ' + to.sub : ''}` : `${id} · quick look`, hay: [s.label, id, s.group, s.source].join(' ') });
  }
  return out;
}
function searchVariants(q) {   // the query, and the query with any other name in it replaced (SEARCH_ALIAS)
  const words = [...new Set(sTok(q))], norm = words.join(' '), out = words.length ? [{ words, norm, alias: false }] : [];
  for (const [k, vs] of Object.entries(SEARCH_ALIAS)) {
    const kn = sTok(k).join(' '); if (!kn || !(` ${norm} `).includes(` ${kn} `)) continue;
    for (const v of [].concat(vs)) { const w2 = [...new Set(sTok((` ${norm} `).replace(` ${kn} `, ` ${v} `)))]; out.push({ words: w2, norm: w2.join(' '), alias: true }); }
  }
  return out;
}
function searchFind(q, idx) {
  const best = new Map();
  for (const { words, norm, alias } of searchVariants(q)) for (const x of idx) {
    let qual = 0, lab = 0, ok = true;
    for (const w of words) { const l = sLvl(w, x.L), h = Math.min(l, sLvl(w, x.H)); if (h > 2) { ok = false; break; } qual += h; lab += l; }
    if (!ok) continue;
    const score = (x.L.join(' ') === norm || x.full === norm ? 0 : 1000) + qual * 100 + lab * 10 + SR_KIND[x.kind] + (alias ? 5 : 0);
    if (!best.has(x) || score < best.get(x)) best.set(x, score);
  }
  const cap = { Data: 6, Market: 4 }, n = {};   // at most six series and four markets, so pages, sections and charts stay in view
  return [...best].map(([x, score]) => ({ ...x, score })).sort((a, b) => a.score - b.score)
    .filter(x => !cap[x.kind] || (n[x.kind] = (n[x.kind] || 0) + 1) <= cap[x.kind]).slice(0, 14);
}
function searchGo(x) {
  closeSearch();
  if (x.kind === 'Data' && !x.card) return openQuickLook(x.id);
  setTab(x.tab);
  if (x.sub != null && SUBTABS[x.tab]) setSub(x.tab, x.sub);
  if (x.asset) { state.perfClass = 'All'; state.perfQuery = x.asset.s.label; const box = $('#perfCard .perf-search'); if (box) box.value = x.asset.s.label; renderPerfTable(); }
  const target = x.card ? x.card.root : x.asset ? $('#perfCard') : null;
  if (target) setTimeout(() => { target.scrollIntoView({ block: 'center', behavior: 'smooth' }); target.classList.remove('flash'); void target.offsetWidth; target.classList.add('flash'); }, 120);
}
let searchIdx = null;
function openSearch() {
  const dlg = $('#searchDlg'), input = $('#searchInput');
  searchIdx = searchIndex(); dlg.hidden = false; input.value = ''; renderSearch(''); input.focus();
  if (!FIND) loadFind().then(() => { searchIdx = searchIndex(); if (!dlg.hidden) renderSearch(input.value); });
}
function closeSearch() { $('#searchDlg').hidden = true; }
function renderSearch(q) {
  const list = $('#searchList'), res = searchFind(q, searchIdx || []);
  list.replaceChildren(...res.map((x, i) => el('li', { class: i === 0 ? 'on' : '', role: 'option', onclick: () => searchGo(x) },
    el('span', { class: 'sr-kind', text: x.kind }), el('span', { class: 'sr-label', text: x.label }), el('span', { class: 'sr-where', text: x.where, title: x.where }))));
  list.results = res;
  $('#searchEmpty').hidden = !q || res.length > 0;
}

// ---- Quick look (Design plan 8, Step 4): any series in the store as one standard card, opened from search
state.qlId = null; state.qlView = 'lvl';
const qlYoyOk = s => !!s && s.unit !== '%' && s.unit !== 'bp' && s.kind !== 'yield' && s.v.length > 24 && Math.min(...s.v) > 0;
function qlYoySeries(s) {   // % change on a year, for daily, weekly, monthly or quarterly data
  const t = [], v = [];
  for (let i = 0; i < s.t.length; i++) { const b = asOf(s, s.t[i] - 365 * DAY); if (b && s.t[i] - b.t <= 375 * DAY && b.v) { t.push(s.t[i]); v.push((s.v[i] / b.v - 1) * 100); } }
  return derive(s.id + '_qly', s.label + ', % YoY', '%', t, v);
}
function renderQuickLook(c) {
  const s = state.qlId && S[state.qlId]; if (!s) return setEmpty(c, 'Choose a series in search.');
  const ok = qlYoyOk(s), yo = ok && state.qlView === 'yoy', tools = c.root.querySelector('.card-tools'); if (tools) tools.hidden = !ok;
  c.titleEl.textContent = s.label;
  const x = yo ? qlYoySeries(s) : s;
  const pc = s.unit === '%', bp = s.unit === 'bp';
  drawLines(c, [{ name: yo ? `${s.label}, % YoY` : s.label, data: pts(x, state.from, state.to) }], yo ? { fmt: pctF1, axisFmt: v => fmtNum(v, 0) + '%', zero: true }
    : pc ? { fmt: v => fmtNum(v, 2) + '%', axisFmt: v => fmtNum(v, 1) + '%' } : bp ? { fmt: v => fmtNum(v, 0) + 'bp', axisFmt: v => fmtNum(v, 0) } : {});
  const a = asOf(s, state.latest);
  setNote(c, a ? `${fmtNum(a.v, Math.abs(a.v) >= 100 ? 1 : 2)}${s.unit === '%' ? '%' : s.unit && s.unit !== 'idx' ? ' ' + s.unit : ''} (${nice(a.t)}). Series ${s.id}${s.group ? ', ' + s.group : ''}.` : '');
  setSource(c, s.source || '');
}
function openQuickLook(id) {
  const dlg = $('#qlDlg'); if (!dlg || !S[id]) return;
  state.qlId = id; dlg.hidden = false;
  const shown = $('#qlShown'), list = findCardsFor(id).slice(0, 6);
  shown.replaceChildren(el('span', { class: 'muted', text: list.length ? 'Shown in: ' : 'Not drawn on any chart yet; this quick look is its only view.' }),
    ...list.flatMap((x, i) => [i ? ' · ' : '', el('a', { href: '#', text: `${x.title} (${TAB_TITLES[x.tab] || x.tab}${x.sub ? ' → ' + x.sub : ''})`,
      onclick: e => { e.preventDefault(); closeQuickLook(); const c = cards[x.k]; searchGo({ kind: 'Chart', tab: x.tab, sub: c && c.root.dataset.sub != null ? +c.root.dataset.sub : null, card: c }); } })]));
  cards.qlook.render();
  setTimeout(() => cards.qlook.inst && cards.qlook.inst.resize(), 0);
}
function closeQuickLook() { const d = $('#qlDlg'); if (d) d.hidden = true; }
function buildQuickLook() {
  const g = el('div', { class: 'grid ql-grid' }), shown = el('p', { id: 'qlShown', class: 'small ql-shown' });
  const dlg = el('div', { id: 'qlDlg', class: 'search-dlg ql-dlg', hidden: true, role: 'dialog', 'aria-label': 'Quick look' },
    el('div', { class: 'ql-box' }, el('div', { class: 'ql-head' }, el('span', { class: 'sr-kind', text: 'Quick look' }),
      el('button', { type: 'button', class: 'ghost', text: '✕', title: 'Close (Esc)', 'aria-label': 'Close', onclick: closeQuickLook })), g, shown));
  dlg.addEventListener('click', e => { if (e.target === dlg) closeQuickLook(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !dlg.hidden) closeQuickLook(); });
  document.body.append(dlg);
  makeCard(g, { key: 'qlook', title: 'Quick look', wide: true, defaultRange: '5Y', seg: { key: 'qlView', options: [['lvl', 'Level'], ['yoy', '% on a year']] }, render: renderQuickLook });
}
function buildSearch() {
  const input = el('input', { id: 'searchInput', type: 'search', placeholder: 'Search charts, data, markets, pages…  e.g. palm, KLCI, quits, DRAM', 'aria-label': 'Search the dashboard', autocomplete: 'off' });
  const list = el('ul', { id: 'searchList', role: 'listbox' });
  const dlg = el('div', { id: 'searchDlg', class: 'search-dlg', hidden: true, role: 'dialog', 'aria-label': 'Search' },
    el('div', { class: 'search-box' }, input, list, el('div', { id: 'searchEmpty', class: 'muted small search-empty', text: 'Nothing found. Try a market, a country, a data source or a chart name.', hidden: true }),
      el('div', { class: 'search-foot' }, '↑↓ to move · Enter to open · Esc to close · on a page, [ and ] go to the previous and next section')));
  dlg.addEventListener('click', e => { if (e.target === dlg) closeSearch(); });
  input.addEventListener('input', () => renderSearch(input.value));
  input.addEventListener('keydown', e => {
    const items = [...list.children], i = items.findIndex(li => li.classList.contains('on'));
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!items.length) return; const j = (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items.forEach((li, k) => li.classList.toggle('on', k === j)); items[j].scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { const r = list.results || []; if (r[Math.max(0, i)]) searchGo(r[Math.max(0, i)]); }
    else if (e.key === 'Escape') closeSearch();
  });
  document.body.append(dlg);
  buildQuickLook();
  const btn = el('button', { type: 'button', class: 'side-search', onclick: openSearch }, el('span', { text: '⌕  Search' }), el('kbd', { text: 'Ctrl K' }));
  $('#side .side-head').after(btn);
  document.addEventListener('keydown', e => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '') || (e.target && e.target.isContentEditable);
    if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey)) { e.preventDefault(); openSearch(); }
    else if (e.key === '/' && !typing) { e.preventDefault(); openSearch(); }
    else if ((e.key === '[' || e.key === ']') && !typing && !e.ctrlKey && !e.metaKey && !e.altKey && $('#searchDlg').hidden) {   // previous / next sub-tab
      const g = SUBTABS[state.tab], i = state.sub[state.tab] || 0, j = i + (e.key === ']' ? 1 : -1);
      if (g && g.length > 1 && j >= 0 && j < g.length) { e.preventDefault(); setSub(state.tab, j); }
    }
  });
}
// ------------------------------------------------------------------ range, tabs, theme
function applyPreset(p) {
  state.preset = p;
  const to = state.latest;
  const map = { '1M': -1, '3M': -3, '6M': -6, '1Y': -12, '3Y': -36, '5Y': -60, '10Y': -120 };
  state.to = to;
  state.from = presetFrom(p, to);
}
function syncFilterUI() {
  document.querySelectorAll('#presets button').forEach(b => b.classList.toggle('on', b.dataset.p === state.preset));
  $('#fromDate').value = iso(state.from); $('#toDate').value = iso(state.to);
  { const cb = $('#customBtn'), on = state.preset === 'custom', sh = t0 => { const d = new Date(t0); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`; };
    cb.textContent = on ? `${sh(state.from)} – ${sh(state.to)} ▾` : 'Custom ▾'; cb.classList.toggle('on', on); }
  $('#fromDate').max = $('#toDate').max = iso(state.latest);
  $('#fromDate').min = $('#toDate').min = iso(state.earliest);
  const h = new URLSearchParams({ tab: state.tab, ...(state.sub[state.tab] ? { sub: state.sub[state.tab], v: 7 } : {}), ...(state.preset === 'custom' ? { from: iso(state.from), to: iso(state.to) } : { range: state.preset }) });
  history.replaceState(null, '', '#' + h.toString());
}
// sub-tab order before 12 Nov 2026 (WP32/33), so old bookmarks land in the right place: index -> [page, sub-tab label]
const OLD_SUBS = {
  asia: [['my', 'Rates & bonds'], ['my', 'Economy'], ['my', 'Sectors'], ['sg'], ['cn'], ['kr'], ['tw'], ['in'], ['asia', 'Across Asia'], ['asia', 'Asian FX'], ['asia', 'What leads']],
  us: [['us', 'Growth & jobs'], ['us', 'Inflation'], ['us', 'ISM'], ['us', 'Housing & consumer'], ['us', 'Recession watch'], ['us', 'Rates & bonds']],
  europe: [['europe', 'Economy'], ['europe', 'Rates & bonds'], ['europe', 'Equities']],
  japan: [['japan', 'Economy'], ['japan', 'Rates & bonds']], australia: [['australia', 'Economy'], ['australia', 'Rates & bonds']],
  markets: [['markets', 'Performance'], ['markets', 'Breadth'], ['us', 'Sectors & styles'], ['markets', 'Trend'], ['markets', 'Seasonality'], ['markets', 'Commodities']],
  alloc: [['alloc', 'Evidence board'], ['alloc', 'In ringgit'], ['alloc', 'Drawdowns'], ['alloc', 'Portfolio'], ['alloc', 'Portfolio']],   // before Design plan 6: … Portfolio · Add a fund
};
// ---- tiles: at most 5 per sub-tab, chosen for that sub-tab (label prefixes, in order); no set = the first 5
const TILE_MAX = 5;
const TILE_SETS = {   // keyed by the sub-tab labels as shown (after mergeMarkets: "Markets", "Rates & dollar", …)
  overview: { '*': ['Macro regime', 'Fed net liquidity', 'Stress composite', 'Equity breadth', 'US dollar'] },
  markets: { 'Breadth & trend': ['Malaysia: above 200-day', 'Singapore: above 200-day', 'US: above 200-day', 'Equity indices above 200d', 'Assets in an uptrend'] },
  regime: {
    'Regime now': ['Confirmed regime', 'Growth momentum', 'Inflation momentum', 'Latest signal', 'Signal strength'],
    'Indicators': ['Confirmed regime', 'Growth level', 'Growth momentum', 'Recession odds'],
    'Market signals': ['Confirmed regime', 'Growth momentum', 'Inflation momentum'],
    'Global business cycle': ['Global cycle', 'US business confidence', 'Euro area confidence', 'China confidence', 'G7 confidence'],   // Design plan 9
    'What’s driving it': ['Confirmed regime', 'Growth momentum', 'Inflation momentum', 'Growth level', 'Core CPI'],
  },
  stress: {
    'Stress composite': ['Stress composite', 'Funding block', 'Credit block', 'Growth block', 'OFR FSI'],
    'Where everything stands': ['Stress composite', 'Funding block', 'Credit block', 'Growth block'],
    'Peak signposts': ['Signposts triggered', 'Average at prior peaks', 'Stress composite'],
  },
  liquidity: {
    'Fed & reserves': ['Fed net liquidity', 'Bank reserves', 'Treasury cash', 'Reverse repo', 'SOFR − IORB'],
    'Credit, money & rates': ['US HY spread', 'Financial conditions', 'Fed net liquidity'],
  },
  us: {
    'Equities': ['S&P 500', 'US: above 200-day', 'UST 10Y', 'US dollar', 'GDPNow'],
    'Sectors & styles': ['S&P 500', 'US: above 200-day', 'UST 10Y', 'US dollar', 'GDPNow'],
    'Rates & dollar': ['UST 2Y', 'UST 10Y', '10Y breakeven', 'Core PCE', 'US dollar'],
    'Growth & recession': ['Unemployment rate', 'Payrolls', 'GDPNow', 'Initial claims', 'S&P 500'],
    'Inflation': ['CPI', 'Core PCE', '10Y breakeven', 'UMich 1Y expectations', 'Wage tracker'],
    'Inflation pipeline': ['Prices paid', 'Asking rents', 'Wage tracker', 'CPI', 'Core PCE'],
    'ISM': ['ISM manufacturing', 'Manufacturing output', 'Services payrolls'],
    'Housing & consumer': ['Housing starts', 'Home prices', 'Mortgage rate', 'Consumer sentiment', 'News sentiment'],
    'Public finances': ['Interest bill (% GDP)', 'Interest ÷ revenue', 'Debt held by public', 'Deficit, 12M', 'Foreign-held share'],
  },
  europe: { 'Countries compared': ['Euro Stoxx 50', 'ECB deposit rate', 'Euro HICP', 'Italy − Germany', 'EUR/USD'], 'Markets': ['Euro Stoxx 50', 'EUR/USD', 'ECB deposit rate', 'Italy − Germany', 'Euro HICP'], '*': ['ECB deposit rate', 'Euro HICP', 'Euro unemployment', 'Italy − Germany', 'EUR/USD'] },
  japan: { 'Markets': ['Nikkei 225', 'USD/JPY', 'JGB 10Y', 'BoJ call rate', 'Japan core CPI'], '*': ['BoJ call rate', 'Japan core CPI', 'Tankan', 'JGB 10Y', 'USD/JPY'] },
  australia: { 'Markets': ['ASX 200', 'AUD/USD', 'RBA cash rate', 'Australia 10Y', 'Trimmed-mean CPI'], '*': ['RBA cash rate', 'Trimmed-mean CPI', 'Unemployment rate', 'Australia 10Y', 'AUD/USD'] },
  asia: {
    'Across Asia': ['FBM KLCI', 'KOSPI', 'Taiwan Weighted', 'Nifty 50', 'USD/MYR'],
    'Asian FX': ['USD/MYR', 'USD/SGD', 'USD/KRW', 'USD/TWD', 'USD/INR'],
    'What leads': ['Leading indices rising', 'Korea leading index', 'Brent, YoY', 'US dollar (DXY), YoY', 'KOSPI'],
  },
  my: {
    'Equities': ['FBM KLCI', 'Malaysia: above 200-day', 'Best sector (3M)', 'USD/MYR', 'Malaysia OPR'],
    'Sectors': ['FBM KLCI', 'Best sector (3M)', 'Worst sector (3M)', 'Sectors beating KLCI (3M)', 'USD/MYR'],
    'Flows & finances': ['Foreign bond flows', 'Bond flows this month', 'USD/MYR', 'Reserves (US$)', 'Malaysia OPR'],
    '*': ['Malaysia OPR', 'USD/MYR', 'FBM KLCI', 'Malaysia leading index'],
  },
  sg: { 'Equities': ['STI', 'Singapore: above 200-day', 'USD/SGD', 'SGS 10Y yield', '3M compounded SORA'], '*': ['3M compounded SORA', 'SGS 10Y yield', 'USD/SGD', 'S$NEER proxy pace', 'MAS core inflation'] },
  cn: { '*': ['CSI 300', 'USD/CNY', 'China 10Y yield', 'China CPI YoY', 'China exports YoY'], 'Property': ['Tier 1 new homes', 'Tier 2 new homes', 'Tier 3 new homes', 'Cities with rising prices', 'New homes sold (area)'] },
  kr: { '*': ['KOSPI', 'USD/KRW', 'Korea 10Y yield', 'Korea CPI', 'Korea exports'] },
  tw: { '*': ['Taiwan Weighted', 'USD/TWD', 'Taiwan exports', 'Taiwan CPI', 'Taiwan GDP'] },
  in: { '*': ['Nifty 50', 'USD/INR', 'India 10Y yield', 'India CPI', 'India GDP'] },
  ai: {
    'Adoption': ['OpenRouter tokens/week', 'Avg price paid', 'Avg cost per request', 'Cheapest near-frontier', 'Frontier model'],
    'Build-out': ['Frontier model', 'OpenRouter tokens/week', 'AI equity basket'],
    'Business adoption': ['Businesses paying for AI', 'Anthropic, token spend', 'OpenRouter tokens/week'],
    'Token market': ['Anthropic, token spend', 'Anthropic, token volume', 'Ramp blended price', 'OpenRouter blended price', 'OpenRouter tokens/week'],
    'Compute prices': ['H100 rent', 'H200 rent', 'B200 rent', 'Vast H100 marketplace'],
    'Chip cycle': ['Korea chip exports', 'SK hynix', 'Silver miners', 'AI equity basket'],
    'Memory': ['Memory chip prices', 'Memory prices, 3M', 'SK hynix', 'Korea chip exports'],
  },
};
function fitTiles(tab) {
  const panel = $('#tab-' + tab); if (!panel) return;
  const sub = ((SUBTABS[tab] || [])[state.sub[tab] || 0] || [])[0], sets = TILE_SETS[tab] || {}, want = sets[sub] || sets['*'];
  for (const box of panel.querySelectorAll('.kpis')) {
    // tiles hidden by a page's own filter stay hidden; tiles this function hid last time come back first
    box.querySelectorAll('.kpi[data-fit]').forEach(k => { k.hidden = false; delete k.dataset.fit; });
    const live = [...box.querySelectorAll('.kpi')].filter(k => !k.hidden);
    const lab = k => (k.querySelector('.k-label') || {}).textContent || '';
    let keep = live;
    if (want) keep = want.map(w => live.find(k => lab(k).startsWith(w))).filter(Boolean);
    if (!keep.length) keep = live;
    keep = keep.slice(0, TILE_MAX);
    for (const k of live) if (!keep.includes(k)) { k.hidden = true; k.dataset.fit = '1'; }
    keep.forEach((k, i) => { k.style.order = i; });
    // the date line is kept, but on one line; its full text shows on hover
    // the strip shows label, value and change; the full change and the date go into the tooltip (WP66)
    for (const k of keep) { const t = c => ((k.querySelector(c) || {}).textContent || '').trim(); k.title = [t('.k-label'), t('.k-value'), t('.k-delta'), t('.k-asof')].filter(Boolean).join(' · ');
      k.classList.toggle('first', k === keep[0]); }
  }
  fitTileLines(panel);
}
// Design plan 8, Step 5: a tile's second line never ends in "…". Trailing " · " parts drop while it does not fit; a line that
// still does not fit is hidden (the tile's tooltip keeps it in full). Labels are written short enough to fit at 1280.
function fitTileLines(root) {
  for (const d of root.querySelectorAll('.kpis .kpi:not([hidden]) .k-delta')) {
    if (d.closest('.wb')) continue;   // the Weekly brief's tiles wrap
    if (d.dataset.full == null && !d.children.length) d.dataset.full = d.textContent;
    if (d.dataset.full != null) d.textContent = d.dataset.full;
    d.style.visibility = '';
    if (!d.offsetParent || d.scrollWidth <= d.clientWidth + 1) continue;
    let parts = d.dataset.full != null ? d.dataset.full.split(' · ') : [];
    while (parts.length > 1 && d.scrollWidth > d.clientWidth + 1) { parts.pop(); d.textContent = parts.join(' · '); }
    if (d.scrollWidth > d.clientWidth + 1) d.style.visibility = 'hidden';
  }
}
// Design plan 8, Step 5: a source line never ends mid-word. When the full text does not fit, it names the publishers only
// ("Source: Yahoo Finance, FRED, OECD"), then the first of them and "+ n more"; a click shows it in full, as do the CSV and the menu.
function srcPublishers(txt) {
  const out = [];
  for (let p of String(txt || '').split(/;\s*/)) {
    p = p.replace(/\s*\([^)]*\)/g, '').replace(/:.*$/, '').trim(); if (!p || /^(calculated|dashboard estimate|model)$/i.test(p)) continue;
    for (const q of p.split(/\s+via\s+|,\s+/i)) { const x = q.trim(); if (x && !out.includes(x)) out.push(x); }
  }
  return out;
}
function fitSource(c) {
  const e = c.srcTxt, d = c.srcDate, over = x => x.scrollWidth > x.clientWidth + 1;
  if (!e || !e.offsetParent || c.srcEl.classList.contains('open')) return;
  if (d && c.asOfText) {   // the date first: trailing " · " parts drop while it does not fit (the tooltip lists every series)
    d.textContent = c.asOfText; let parts = c.asOfText.split(' · ');
    while (parts.length > 1 && over(d)) { parts.pop(); d.textContent = parts.join(' · '); }
  }
  if (!c.source) return;
  e.textContent = 'Source: ' + c.source; if (!over(e)) return;
  const pubs = srcPublishers(c.source);
  for (let n = pubs.length; n >= 1; n--) { e.textContent = 'Source: ' + pubs.slice(0, n).join(', ') + (n < pubs.length ? ` + ${pubs.length - n} more` : ''); if (!over(e)) return; }
  e.textContent = pubs.length > 1 ? `Sources: ${pubs.length}` : 'Source';   // the last resort: never a word cut in half; a click shows them
  if (over(e)) e.textContent = 'Sources';
}
// Design plan 8, Step 5: words left, numbers right. A column whose cells are mostly words gets class l (header and cells);
// dates and ranges such as "12–18 m" count as words. No table is edited by hand; columns already marked l stay as they are.
const MON_RE = /^(\d{1,2} )?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b|^Q[1-4] \d{4}/;
function cellKind(s) {   // 'w' a word, 'n' a number, null empty
  s = (s || '').trim(); if (!s || /^[–—\-·]$/.test(s)) return null;
  if (/\d\s*[–—]\s*\d/.test(s) || MON_RE.test(s)) return 'w';
  if (/^[A-Za-z]{2,}/.test(s)) return 'w';
  const t = s.replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/\b(pct|bp|pp|pts?|bn|tn|mn|yrs?|x|k|m|y|w|d)\b/gi, '').replace(/(\d)(bp|pp|m|y|w|d|x|k|bn|tn)\b/gi, '$1');
  const L = (t.match(/[A-Za-z]/g) || []).length, D = (t.match(/\d/g) || []).length;
  return L > D ? 'w' : 'n';
}
function alignTables(root) {
  for (const tb of (root || document).querySelectorAll('table')) {
    const body = [...tb.querySelectorAll('tbody tr')].filter(r => !r.classList.contains('grp') && ![...r.children].some(x => x.colSpan > 1));
    if (body.length < 2) continue;
    const heads = [...tb.querySelectorAll('thead tr:last-child th')], n = Math.max(heads.length, ...body.slice(0, 5).map(r => r.children.length));
    for (let ci = 0; ci < n; ci++) {
      let w = 0, k = 0;
      for (const r of body.slice(0, 40)) { const x = r.children[ci]; if (!x || x.classList.contains('l')) continue; const v = cellKind(x.textContent); if (v) { k++; if (v === 'w') w++; } }
      if (k < 2 || w < k * 0.6) continue;
      if (heads[ci]) heads[ci].classList.add('l', 'la');   // la: aligned by this helper; the column keeps its width and does not wrap
      for (const r of body) { const x = r.children[ci]; if (x && !x.classList.contains('l')) x.classList.add('l', 'la'); }
    }
  }
}
function renderTab() {
  syncFilterUI();
  ({ overview: renderOverview, signals: renderSignals, scorecard: renderScorecardPage, news: renderNews, calendar: renderCalendar, cbwatch: renderCbWatch, alloc: () => renderPanel('alloc'), weekly: renderWeekly, liquidity: renderLiquidity, regime: renderRegime, fixed: renderFixedIncome, asia: renderAsia, my: () => renderCountry('my'), sg: () => renderCountry('sg'), cn: () => renderCountry('cn'), kr: () => renderCountry('kr'), tw: () => renderCountry('tw'), in: () => renderCountry('in'), de: () => renderEuroCountry('de'), fr: () => renderEuroCountry('fr'), it: () => renderEuroCountry('it'), es: () => renderEuroCountry('es'), uk: () => renderEuroCountry('uk'), us: () => renderRegion('us'), europe: () => renderRegion('europe'), japan: () => renderRegion('japan'), australia: () => renderRegion('australia'), ai: renderAI, valuation: renderValuation, health: renderHealth, posvol: renderPosVol, sp: () => renderSP(), stress: renderStress, markets: renderMarkets, correlation: renderCorrelation })[state.tab]();
  if (typeof EXTRA_RENDER !== 'undefined') (EXTRA_RENDER[state.tab] || []).forEach(k => cards[k] && cards[k].render());   // cards added by more.js
  if (typeof EXTRA_HOOKS !== 'undefined') (EXTRA_HOOKS[state.tab] || []).forEach(f => f());   // tiles added by leads.js
  fitTiles(state.tab);
  layoutLone($('#tab-' + state.tab));   // cards a render hid or showed change the rows
  alignTables($('#tab-' + state.tab));
  for (const c of Object.values(cards)) if (c.root.offsetParent) fitSource(c);   // widths settle after layoutLone
}
const TAB_TITLES = { scorecard: 'Country scorecard', signals: 'Signals: ideas to investigate', overview: 'Strategist View', news: 'News', calendar: 'Economic calendar', alloc: 'Allocation', weekly: 'Weekly brief', cbwatch: 'Central banks', regime: 'Regime & Leading Indicators', liquidity: 'Liquidity', asia: 'Asia ex-Japan', my: 'Malaysia', sg: 'Singapore', cn: 'China', kr: 'Korea', tw: 'Taiwan', in: 'India', de: 'Germany', fr: 'France', it: 'Italy', es: 'Spain', uk: 'United Kingdom', us: 'United States', europe: 'Europe', japan: 'Japan', australia: 'Australia',
  markets: 'Markets', fixed: 'Fixed Income', correlation: 'Correlation', ai: 'AI: adoption, prices & capex', valuation: 'Valuation', health: 'Data health', posvol: 'Positioning & Volatility', stress: 'Stress & Peak Signposts' };
function setTab(t) {
  state.tab = t;
  $('#pageTitle').textContent = TAB_TITLES[t] || '';
  // section label above the title: the sidebar group the page sits in
  const btn = document.querySelector(`.tabs button[data-tab="${t}"]:not([data-pin])`), par = btn && btn.dataset.parent;
  const g = btn && btn.closest('.nav-sec');   // Design plan 3, Step 1: the menu is a tree of sections
  $('#pageGroup').textContent = btn && btn.dataset.sys ? 'System' : (g ? g.dataset.group : '') + (par ? ' · ' + TAB_TITLES[par] : '');
  { const hl = $('#healthLink'); if (hl) hl.setAttribute('aria-current', String(t === 'health')); }
  if (par || t in NAV_OPEN) navOpen(par || t, true);
  setGreeting();
  $('#side').classList.remove('open'); $('#menuBtn').setAttribute('aria-expanded', 'false');
  document.querySelectorAll('.tabs button[data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === t));
  document.querySelectorAll('.tab-panel').forEach(p => p.hidden = p.id !== 'tab-' + t);
  $('.filters').hidden = true;   // the page-wide date bar was removed (owner, 19 Nov 2026); each card has its own range pill
  setFiltersHeight();
  renderTab();
}
// sidebar tree: a parent (Asia ex-Japan) opens its country list; the open state is remembered
const NAV_OPEN = { asia: false, europe: false };
try { Object.assign(NAV_OPEN, JSON.parse(localStorage.getItem('sd-nav-v1') || '{}')); } catch (e) {}
function navOpen(p, on) {
  NAV_OPEN[p] = on;
  const b = document.querySelector(`.tabs button[data-tab="${p}"]`); if (b) b.setAttribute('aria-expanded', String(on));
  document.querySelectorAll(`.tabs button[data-parent="${p}"]`).forEach(c => { c.hidden = !on; });
  const kids = document.querySelector(`.tabs .nav-kids[data-kids="${p}"]`); if (kids) kids.hidden = !on;   // countries hang from their region
  try { localStorage.setItem('sd-nav-v1', JSON.stringify(NAV_OPEN)); } catch (e) {}
}
function setGreeting() {   // friendly line in Singapore/Malaysia time
  const n = new Date(Date.now() + 8 * 3600e3), h = n.getUTCHours();
  const hello = h < 5 ? 'Working late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const day = `${WEEKDAYS[n.getUTCDay()]} ${n.getUTCDate()} ${MONTHS[n.getUTCMonth()]} · ${String(h).padStart(2, '0')}:${String(n.getUTCMinutes()).padStart(2, '0')} SGT`;
  const el_ = $('#greet'); if (!el_) return;
  el_.hidden = state.tab !== 'overview';   // the greeting lives on the Strategist View only; the data date is in the menu foot
  el_.replaceChildren(el('b', { text: hello }), ` · ${day}` + (state.latest ? ` · markets to ${nice(state.latest)}` : ''));
}
function isDark() {
  const t = document.documentElement.dataset.theme;
  return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
}
function setFiltersHeight() {   // the sub-tab bar sticks just under the page header row
  const f = $('.pagebar'), sticky = f && getComputedStyle(f).position === 'sticky';
  document.documentElement.style.setProperty('--filters-h', (sticky ? f.offsetHeight : 0) + 'px');
}
function wire() {
  window.addEventListener('resize', setFiltersHeight);
  document.querySelectorAll('#presets button').forEach(b => b.addEventListener('click', () => { applyPreset(b.dataset.p); renderTab(); }));
  const onDate = () => {
    const f = Date.parse($('#fromDate').value), t = Date.parse($('#toDate').value);
    if (isNaN(f) || isNaN(t) || f >= t) return;
    state.preset = 'custom'; state.from = f; state.to = Math.min(t, state.latest); renderTab();
  };
  $('#fromDate').addEventListener('change', onDate); $('#toDate').addEventListener('change', onDate);
  $('#customBtn').addEventListener('click', e => { e.stopPropagation(); togglePop($('#customPop')); });
  $('#customPop').addEventListener('click', e => e.stopPropagation());
  document.querySelectorAll('.tabs button[data-tab]').forEach(b => b.addEventListener('click', () => {
    const t = b.dataset.tab;
    if (t in NAV_OPEN && state.tab === t && NAV_OPEN[t]) return navOpen(t, false);
    setTab(t); scrollTo({ top: 0 });
  }));
  for (const p of Object.keys(NAV_OPEN)) navOpen(p, NAV_OPEN[p]);
  $('#menuBtn').addEventListener('click', () => { const o = $('#side').classList.toggle('open'); $('#menuBtn').setAttribute('aria-expanded', String(o)); });
  $('#themeBtn').addEventListener('click', () => {
    const next = isDark() ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('sd-theme', next); } catch (e) {}
    renderTab();
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', renderTab);
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { Object.values(cards).forEach(c => { if (c.inst) c.inst.resize(); if (c.root.offsetParent) fitSource(c); }); fitTileLines(document); }, 120); });
}
async function loadJSON(p) { const r = await fetch(p, { cache: 'no-cache' }); if (!r.ok) throw new Error(p + ' ' + r.status); return r.json(); }
async function init() {
  const [meta, y, f, d, cv, as, cb, kr, rp, gp, tw, sg, oc, gr] = await Promise.allSettled(['data/meta.json', 'data/yahoo.json', 'data/fred.json', 'data/derived.json', 'data/curves.json', 'data/asia.json', 'data/cbwatch.json', 'data/korea.json', 'data/ramp.json', 'data/gpu.json', 'data/taiwan.json', 'data/signals.json', 'data/oilcurve.json', 'data/gpr.json'].map(loadJSON));
  await loadNews();
  try { AI = await loadJSON('data/ai.json'); } catch (e) { AI = null; }
  try { HEALTH = await loadJSON('data/health.json'); } catch (e) { HEALTH = null; }
  try { POS = await loadJSON('data/positioning.json'); } catch (e) { POS = null; }
  try { SENT = await loadJSON('data/sentiment.json'); } catch (e) { SENT = null; }
  try { SIGN = await loadJSON('data/signposts.json'); } catch (e) { SIGN = null; }
  try { STR = await loadJSON('data/stress.json'); } catch (e) { STR = null; }
  try { CAL = await loadJSON('data/calendar.json'); } catch (e) { CAL = null; }
  try { FP = await loadJSON('data/fedpath.json'); } catch (e) { FP = null; }
  // headlines: check every 10 minutes, and straight away when the tab or phone comes back after a while
  // (browsers pause timers in background tabs, so a page left open could otherwise show hours-old headlines)
  const refreshNews = async (force) => {
    if (!force && state.newsChecked && Date.now() - state.newsChecked < 2 * 60 * 1000) return;
    await loadNews();
    if (state.tab === 'news') renderNews(); else if (state.tab === 'overview' && cards.headlines) cards.headlines.render();
  };
  setInterval(() => refreshNews(true), 10 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshNews(false); });
  addEventListener('pageshow', e => { if (e.persisted) refreshNews(false); });
  META = meta.status === 'fulfilled' ? meta.value : {};
  if (SENT && SENT.series) for (const [id, x] of Object.entries(SENT.series)) { S[id] = { id, ...x, t: x.d.map(v => v * DAY), v: x.v }; delete S[id].d; }
  if (rp.status === 'fulfilled') RAMP_META = rp.value._meta || null;
  if (sg.status === 'fulfilled') { SIG = sg.value; for (const [id, x] of Object.entries(SIG.extra || {})) { S[id] = { id, ...x, group: 'Signals · ratios', source: 'Yahoo Finance; calculated', t: x.d.map(v => v * DAY), v: x.v }; delete S[id].d; } }
  if (gp.status === 'fulfilled') GPU_META = gp.value._meta || null;
  if (oc.status === 'fulfilled') OILC_META = oc.value._meta || null;
  for (const res of [y, f, d, as, cb, kr, rp, gp, tw, oc, gr]) if (res.status === 'fulfilled') {
    for (const [id, s] of Object.entries(res.value)) { if (id[0] === '_' || !s || !s.d) continue; S[id] = { id, ...s, t: s.d.map(x => x * DAY), v: s.v }; delete S[id].d; }
  }
  if (cv.status === 'fulfilled') {
    for (const [k, c] of Object.entries(cv.value)) CURVES[k] = { ...c, t: c.d.map(x => x * DAY) };
    registerCurveSeries();
  }
  // latest trading day = most recent close among the major indices (ignores stray weekend bars)
  const lasts = ['SPX', 'SX5E', 'NKY', 'HSI', 'STI'].filter(id => has(id)).map(id => S[id].t[S[id].t.length - 1]);
  state.latest = lasts.length ? Math.max(...lasts) : Date.now();
  $('#asof').textContent = `Data to ${nice(state.latest)}`; if (META.updated_utc) $('#asof').title = `Refreshed ${META.updated_utc}`;
  const fredOk = has('NET_LIQ');
  const pill = $('#status');
  if (META.total) {
    pill.hidden = false;
    pill.textContent = fredOk ? `${META.ok}/${META.total} live` : `${META.ok}/${META.total} · FRED pending`;   // one line in the menu's foot
    if (HEALTH && HEALTH.n_bad) pill.textContent += ` · ${HEALTH.n_bad} late`;
    // Design plan 8: the warning border only when a data file failed or more than 2% of series are late (a few always are)
    const failed = Object.values(META.status || {}).some(v => /^failed/.test(String(v)));
    pill.classList.toggle('warn', failed || !!(HEALTH && HEALTH.n && HEALTH.n_bad / HEALTH.n > 0.02));
    pill.style.cursor = 'pointer'; pill.addEventListener('click', () => setTab('health'));
    pill.title = 'Open Data health';
    const bad = Object.entries(META.status || {}).filter(([, v]) => v !== 'ok').map(([k, v]) => `${k}: ${v}`);
    pill.title = (bad.length ? bad.join('\n') : 'All series refreshed') +
      ('fred_key_found' in META ? `\n\nFRED API key on GitHub: ${META.fred_key_found ? 'found' : 'NOT found'}` : '') +
      ((META.errors || []).length ? '\nErrors:\n' + META.errors.join('\n') : '');
  }
  { const hl = $('#healthLink'); if (hl) hl.addEventListener('click', () => setTab('health')); }
  // restore view from URL
  const h = new URLSearchParams(location.hash.slice(1));
  applyPreset(['1M', '3M', '6M', 'YTD', '1Y', '3Y', '5Y', '10Y', 'MAX'].includes(h.get('range')) ? h.get('range') : '3Y');
  if (h.get('from') && h.get('to')) {
    const fr = Date.parse(h.get('from')), to = Date.parse(h.get('to'));
    if (!isNaN(fr) && !isNaN(to) && fr < to) { state.preset = 'custom'; state.from = fr; state.to = Math.min(to, state.latest); }
  }
  ismPrep();
  buildOverview(); buildLiquidity(); buildRegime(); buildFixedIncome(); buildAsia(); buildCnJp(); buildAsiaMore(); buildMySectors(); buildAI(); buildChip(); buildValuation(); buildPosVol(); buildSentiment(); buildStress(); buildMarkets(); buildTrend(); buildSeasonality(); buildSens(); buildUncertainty(); buildSignals(); buildScorecard(); buildBreadth(); buildStyles(); buildCommod(); buildCorrelation(); buildLeadLag(); buildFedPath(); buildCbWatch(); applySources(); applyPairToggles(); wire();
  SUBTABS.markets.push(['Watchlist', ['idea_watch', 'idea_chart']]);   // Design plan 3, Step 2: moved from the Idea log, the last sub-tab
  if (typeof PF_SUB !== 'undefined') SUBTABS.us.push(PF_SUB);   // Design plan 3, Step 6: US → Economy → Profits, last so older links keep their place
  if (typeof PUBF_SUB !== 'undefined') { SUBTABS.us.push(PUBF_SUB); (EXTRA_HOOKS.us = EXTRA_HOOKS.us || []).push(pubfTiles); }   // Design plan 11, chart 9: US → Economy → Public finances, after Profits
  if (typeof MYF_SUB !== 'undefined') { SUBTABS.my.push(MYF_SUB); (EXTRA_HOOKS.my = EXTRA_HOOKS.my || []).push(myfTiles); }   // Design plan 3, Step 7: Malaysia → Flows & finances, last for the same reason
  if (typeof CNP_SUB !== 'undefined') { SUBTABS.cn.push(CNP_SUB); (EXTRA_HOOKS.cn = EXTRA_HOOKS.cn || []).push(cnpTiles); }   // Design plan 5, Step 2: China → Property, last
  mergeMarkets();   // Design plan 2, Step 4: the indexes below are the merged ones
  if (['ideas', 'notebook'].includes(h.get('tab'))) {   // Design plan 3, Step 2: the Idea log and the Notebook were removed
    const s = h.get('tab') === 'ideas' ? +h.get('sub') || 0 : -1, to = s === 1 ? ['markets', 'Watchlist'] : s === 5 ? ['alloc', 'Model portfolio'] : ['overview', ''];
    h.set('tab', to[0]); h.set('sub', String(to[1] ? Math.max(0, subIndexOf(to[0], to[1])) : 0)); h.set('v', '5');
  }
  if (['4', '5'].includes(h.get('v')) && SUB_V5[h.get('tab')] && +h.get('sub') > 0) {   // links made before the US Inflation split (11 Dec 2026; the US page kept its v=4 order in v=5)
    const lab = SUB_V5[h.get('tab')][+h.get('sub')]; if (lab) h.set('sub', String(Math.max(0, subIndexOf(h.get('tab'), lab))));
  }
  if (['3', '4'].includes(h.get('v')) && SUB_V4[h.get('tab')] && +h.get('sub') > 0) {   // Design plan 8, Step 3: links made before the tidy
    const lab = SUB_V4[h.get('tab')][+h.get('sub')]; if (lab) h.set('sub', String(Math.max(0, subIndexOf(h.get('tab'), lab)))); h.set('v', '5');
  }
  if (h.get('tab') === 'cnjp') { if (+h.get('sub') === 1) { h.set('tab', 'japan'); h.set('sub', '0'); } else { h.set('tab', 'cn'); h.set('sub', String(subIndexOf('cn', 'Economy'))); } h.set('v', '5'); }
  if (h.get('tab') === 'alloc' && +h.get('sub') === OLD_SUBS.alloc.length - 1) h.set('sub', String(subIndexOf('alloc', 'Portfolio')));   // Add a fund, folded into Portfolio (Design plan 6)
  if (OLD_SUBS[h.get('tab')] && +h.get('sub') > 0 && !h.has('v')) {   // links made before the pages were split by asset class
    const [t, lab] = OLD_SUBS[h.get('tab')][+h.get('sub')] || [h.get('tab')];
    h.set('tab', t); h.set('sub', String(Math.max(0, subIndexOf(t, lab)))); h.set('v', '5');
  }
  if (typeof SUB_PREV !== 'undefined' && SUB_PREV[h.get('tab')] && +h.get('sub') > 0 && !['3', '4', '5', '6', '7'].includes(h.get('v'))) {   // links made before WP52 inserted sub-tabs
    const lab = SUB_PREV[h.get('tab')][+h.get('sub')]; h.set('sub', String(Math.max(0, subIndexOf(h.get('tab'), lab)))); h.set('v', '5');
  }
  if (h.get('v') === '3' && SUB_V3[h.get('tab')] && +h.get('sub') > 0) {   // links made before the Markets merge (25 Nov 2026)
    const lab = SUB_V3[h.get('tab')][+h.get('sub')]; h.set('sub', String(Math.max(0, subIndexOf(h.get('tab'), lab)))); h.set('v', '5');
  }
  if (SUB_V6[h.get('tab')] && +h.get('sub') > 0 && !(+h.get('v') >= 7)) {   // Design plan 14, Step 1: links made before "Step-down note" was inserted
    const lab = SUB_V6[h.get('tab')][+h.get('sub')]; if (lab) h.set('sub', String(Math.max(0, subIndexOf(h.get('tab'), lab)))); h.set('v', '7');
  }
  if (h.get('tab') === 'fedpath') { h.set('tab', 'cbwatch'); h.set('sub', String(1 + (+h.get('sub') || 0))); }
  const nSub = t => (SUBTABS[t] || (t === 'calendar' ? CAL_VIEWS : [])).length;
  if (h.get('tab') && +h.get('sub') > 0 && +h.get('sub') < nSub(h.get('tab'))) state.sub[h.get('tab')] = +h.get('sub');
  buildRegions(); buildEuroCountries(); buildGapCards(); buildSP(); buildMore(); if (typeof buildProfits === 'function') buildProfits(); if (typeof buildPubFin === 'function') buildPubFin(); if (typeof buildMyFlows === 'function') buildMyFlows(); if (typeof buildCnProp === 'function') buildCnProp(); if (typeof buildLeads === 'function') buildLeads(); if (typeof buildSavings === 'function') buildSavings(); if (typeof buildVixEvents === 'function') buildVixEvents(); if (typeof buildPmi === 'function') buildPmi(); if (typeof buildAu === 'function') buildAu(); if (typeof buildShell === 'function') buildShell(); if (typeof buildVault === 'function') buildVault(); buildWatch(); buildAlloc(); moveRegionCards(); buildSeeAlso(); mergeSeeAlso(); labelAssetCards();
  buildWeekly();   // before the sub-tabs: its two pages are sub-tabs (Design plan 12, Step 3)
  buildSubtabs();
  buildSearch();
  buildCalendar();
  setTimeout(loadTickers, 50);
  setTimeout(() => loadSP().then(() => { spStripLines(); addEarningsToCal(); if (['sp', 'calendar', 'weekly'].includes(state.tab)) renderTab(); }), 400);   // structured products data (WP37)   // ~2 MB of ticker history: loaded after the first page is drawn
  setTab(['overview', 'signals', 'scorecard', 'news', 'calendar', 'weekly', 'alloc', 'cbwatch', 'liquidity', 'regime', 'fixed', 'asia', 'my', 'sg', 'cn', 'kr', 'tw', 'in', 'de', 'fr', 'it', 'es', 'uk', 'us', 'europe', 'japan', 'australia', 'markets', 'correlation', 'ai', 'valuation', 'health', 'posvol', 'sp', 'stress'].includes(h.get('tab')) ? h.get('tab') : 'overview');
}
init();
