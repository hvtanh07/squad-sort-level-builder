import './style.css';
import BUILTIN from './data/levels.json';
import SAMPLES from './data/samples.json';
import {CAP, PALETTE, DIFF_NAME, colorHex, colorName, normalize, serialize, parseAny, check, stats, curtainOf, setCurtain, lockOf, setLock, banOf, setBan, makeContainer, makeLevel, doorOf, zip} from './format.js';
import {RULES, geometry, newGame, moves, apply, won, isOpen, top, run, accepts, removeBooster, keyOf, view} from './engine.js';
import {BOTS, TRIES, botMove, rng, solve, diffScore} from './bots.js';
import {draw} from './render.js';
import BotWorker from './worker.js?worker&inline';

const TIERS = ['Easy', 'Normal', 'Hard', 'Super Hard'];
// Target bot win rates per tier: the same bands as design/lib.mjs
const BANDS = {
  Easy: {newbie: [.5, 1], casual: [.85, 1], skilled: [.95, 1], expert: [.95, 1]},
  Normal: {newbie: [.05, .7], casual: [.3, .95], skilled: [.8, 1], expert: [.95, 1]},
  Hard: {newbie: [0, .12], casual: [0, .4], skilled: [.2, .75], expert: [.8, 1]},
  'Super Hard': {newbie: [0, .04], casual: [0, .15], skilled: [0, .35], expert: [.3, .8]}
};
const KEY = 'squadsort.levelbuilder.v1';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const pct = v => v === undefined || v === null ? '–' : Math.round(v * 100) + '%';

const fromBuiltin = () => BUILTIN.levels.map(e => ({level: normalize(e.level), meta: JSON.parse(JSON.stringify(e.meta || {}))}));
let S = load();
let cur = 0, mode = 'edit', tool = 'select', tab = 'level', selK = -1, showIds = false;
let hist = [], fut = [];
let P = null; // play test state
let lastBots = new Map(); // level index -> bot run (this session)

function load() {
  try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && Array.isArray(v.levels) && v.levels.length) return v.levels.map(e => ({level: normalize(e.level), meta: e.meta || {}})); } catch (e) { /* no storage */ }
  return fromBuiltin();
}
let saveT = 0;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify({levels: S})); $('#saveNote').textContent = 'Changes are saved in this browser.'; } catch (e) { $('#saveNote').textContent = 'Could not save in this browser (storage blocked). Export to keep your work.'; } }, 250);
}
const L = () => S[cur].level;
const M = () => S[cur].meta;

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2200); }

/* ---------- edits with undo ---------- */
function edit(fn, keepSel) {
  hist.push(JSON.stringify(S[cur])); if (hist.length > 200) hist.shift(); fut = [];
  fn(L(), M());
  S[cur].level = normalize(L());
  if (!keepSel && selK >= L().containers.length) selK = -1;
  lastBots.delete(cur);
  save(); renderAll();
}
function undo() { if (!hist.length) return; fut.push(JSON.stringify(S[cur])); S[cur] = JSON.parse(hist.pop()); S[cur].level = normalize(S[cur].level); save(); renderAll(); }
function redo() { if (!fut.length) return; hist.push(JSON.stringify(S[cur])); S[cur] = JSON.parse(fut.pop()); S[cur].level = normalize(S[cur].level); save(); renderAll(); }

/* ---------- level list ---------- */
function metaLine(e) {
  const s = stats(e.level), t = e.meta.tier;
  const parts = [];
  if (t) parts.push(t === 'Hard' || t === 'Super Hard' ? `<b class="hard">${t}</b>` : t);
  parts.push(`${s.containers} cont`, `floor ${s.floor}`);
  if (s.hidden) parts.push(`${s.hidden} ?`);
  if (s.houses) parts.push(`${s.houses} house`);
  if (s.locked) parts.push(`${s.locked} locked`);
  if (s.restricted) parts.push(`${s.restricted} restricted`);
  return parts.join(' · ');
}
function renderList() {
  const q = $('#lvSearch').value.trim().toLowerCase();
  $('#lvList').innerHTML = S.map((e, i) => {
    if (q && !(`${i + 1} ${e.level.name} ${e.level.levelId} ${e.meta.tier || ''}`.toLowerCase().includes(q))) return '';
    const iss = check(e.level), dot = iss.some(x => x.lvl === 'bad') ? 'bad' : iss.some(x => x.lvl === 'warn') ? 'warn' : '';
    return `<li><button class="lv" data-i="${i}" aria-current="${i === cur}"><span class="n">${i + 1}</span><span><span class="t">${esc(e.level.name)}</span><span class="m">${metaLine(e)}</span></span><span class="dot ${dot}"></span></button></li>`;
  }).join('');
}
$('#lvList').addEventListener('click', ev => { const b = ev.target.closest('.lv'); if (!b) return; pickLevel(+b.dataset.i); });
$('#lvSearch').addEventListener('input', renderList);
function pickLevel(i) { cur = Math.max(0, Math.min(S.length - 1, i)); selK = -1; hist = []; fut = []; stopAuto(); if (mode === 'play') startPlay(); renderAll(); }
function nextName() {
  let n = 1; const used = new Set(S.map(e => e.level.name));
  while (used.has('Level' + String(n).padStart(3, '0'))) n++;
  return n;
}
$('#lvNew').onclick = () => {
  const n = nextName();
  const lv = makeLevel({name: 'Level' + String(n).padStart(3, '0'), levelId: 'c' + String(n).padStart(4, '0'), waitingCells: [[-1, 0], [0, 0], [1, 0], [-1, 1], [0, 1], [1, 1]],
    containers: [makeContainer({side: 0, x: -1, y: -1}), makeContainer({side: 0, x: 1, y: -1}), makeContainer({side: 1, x: 0, y: 2})]});
  S.splice(cur + 1, 0, {level: normalize(lv), meta: {tier: 'Normal', challenge: ''}}); pickLevel(cur + 1); save();
};
$('#lvDup').onclick = () => { const c = JSON.parse(JSON.stringify(S[cur])); c.level.name += '_copy'; S.splice(cur + 1, 0, c); pickLevel(cur + 1); save(); };
$('#lvUp').onclick = () => { if (cur < 1) return; [S[cur - 1], S[cur]] = [S[cur], S[cur - 1]]; cur--; save(); renderAll(); };
$('#lvDown').onclick = () => { if (cur >= S.length - 1) return; [S[cur + 1], S[cur]] = [S[cur], S[cur + 1]]; cur++; save(); renderAll(); };
armed($('#lvDel'), () => { if (S.length < 2) return toast('Keep at least one level.'); S.splice(cur, 1); pickLevel(Math.min(cur, S.length - 1)); save(); }, 'Delete?');
armed($('#btnReset'), () => { S = fromBuiltin(); lastBots.clear(); pickLevel(0); save(); toast('Built-in levels restored.'); }, 'Click again to reset');
function armed(btn, fn, label) {
  const txt = btn.textContent;
  btn.onclick = () => {
    if (btn.classList.contains('armed')) { btn.classList.remove('armed'); btn.textContent = txt; fn(); return; }
    btn.classList.add('armed'); btn.textContent = label;
    setTimeout(() => { btn.classList.remove('armed'); btn.textContent = txt; }, 2500);
  };
}

/* ---------- board ---------- */
const svg = $('#view');
function renderBoard() {
  const lv = L();
  const o = mode === 'play'
    ? draw(lv, {mode: 'play', st: P.st, sel: P.sel, showHidden: P.show, shake: P.shake, hint: P.hint})
    : draw(lv, {mode: 'edit', selK, showIds, showNums: showIds});
  svg.setAttribute('viewBox', `${o.box.x} ${o.box.y} ${o.box.w} ${o.box.h}`);
  svg.innerHTML = o.svg;
  svg.className.baseVal = mode === 'play' ? 'play' : 'tool-' + tool;
  $('#lvTitle').textContent = lv.name;
  if (mode === 'play') renderPlayStats();
  const hints = {select: 'Click a container to edit it, drag to move it. Click a buddy to paint it with the brush; Shift+click hides it.', floor: 'Click cells to add or remove Center Floor tiles.', top: 'Click an empty cell above a floor tile to add a top container.', bottom: 'Click an empty cell below a floor tile to add a bottom container.', house: 'Click a container to turn it into a House (and back).', erase: 'Click a container or a floor tile to remove it.'};
  $('#toolHint').textContent = mode === 'edit' ? hints[tool] : '';
}
const cellAt = ev => { const pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY; const p = pt.matrixTransform(svg.getScreenCTM().inverse()); return [Math.round(p.x), Math.round(p.y), p.x, p.y]; };
let drag = null;
svg.addEventListener('pointerdown', ev => {
  if (mode === 'play') return playClick(ev);
  const kEl = ev.target.closest('[data-k]'), [cx, cy, fx, fy] = cellAt(ev), lv = L();
  const k = kEl ? +kEl.dataset.k : -1;
  const isTile = lv.waitingCells.findIndex(p => p[0] === cx && p[1] === cy);
  if (tool === 'select') {
    if (k < 0) { selK = -1; renderAll(); return; }
    // clicked a buddy?
    const K = lv.containers[k], slot = slotAt(K, fx, fy);
    if (selK === k && slot >= 0 && slot < K.pets.length) {
      if (ev.shiftKey) edit(lv => { lv.containers[k].hidden[slot] = lv.containers[k].hidden[slot] ? 0 : 1; }, true);
      else edit(lv => { lv.containers[k].pets[slot] = brush; }, true);
      return;
    }
    if (selK === k && slot >= K.pets.length && slot < CAP && !ev.shiftKey) { edit(lv => { const c = lv.containers[k]; c.pets.push(brush); c.hidden.push(0); }, true); return; }
    selK = k; tab = 'cont'; drag = {k, x0: cx, y0: cy, moved: false}; svg.setPointerCapture(ev.pointerId); renderAll();
  } else if (tool === 'floor') {
    if (k >= 0 && lv.containers[k].x === cx && lv.containers[k].y === cy) return toast('A container stands on that cell.');
    edit(lv => { if (isTile >= 0) lv.waitingCells.splice(isTile, 1); else lv.waitingCells.push([cx, cy]); });
  } else if (tool === 'top' || tool === 'bottom') {
    if (isTile >= 0) return toast('That cell is a floor tile. Pick the cell next to it.');
    const at = lv.containers.findIndex(c => c.x === cx && c.y === cy);
    if (at >= 0) { selK = at; tab = 'cont'; renderAll(); return; }
    edit(lv => { lv.containers.push(makeContainer({side: tool === 'top' ? 0 : 1, x: cx, y: cy})); });
    selK = L().containers.length - 1; tab = 'cont'; renderAll();
  } else if (tool === 'house') {
    if (k < 0) return;
    edit(lv => { const c = lv.containers[k]; if (curtainOf(c) >= 0) setCurtain(c, -1); else setCurtain(c, freeHouseColor(lv, c)); });
    selK = k; tab = 'cont'; renderAll();
  } else if (tool === 'erase') {
    if (k >= 0) edit(lv => { lv.containers.splice(k, 1); selK = -1; });
    else if (isTile >= 0) edit(lv => { lv.waitingCells.splice(isTile, 1); });
  }
});
svg.addEventListener('pointermove', ev => {
  if (!drag) return;
  const [cx, cy] = cellAt(ev);
  if (cx !== drag.x0 || cy !== drag.y0) drag.moved = true;
  drag.cx = cx; drag.cy = cy;
});
svg.addEventListener('pointerup', () => {
  if (!drag) return;
  const d = drag; drag = null;
  if (!d.moved || d.cx === undefined) return;
  const lv = L();
  if (lv.waitingCells.some(p => p[0] === d.cx && p[1] === d.cy) || lv.containers.some((c, i) => i !== d.k && c.x === d.cx && c.y === d.cy)) return toast('That cell is taken.');
  edit(lv => { const c = lv.containers[d.k]; c.x = d.cx; c.y = d.cy; }, true);
});
function slotAt(K, fx, fy) {
  if (Math.abs(fx - K.x) > .45) return -1;
  const t = K.side === 0 ? (fy - (K.y + .5 - (CAP * .5 + .2) + .1)) / .5 : ((K.y - .5 + CAP * .5 + .2 - .1) - fy) / .5;
  return t < 0 ? -1 : Math.floor(t);
}
function freeHouseColor(lv, c) {
  const inLevel = [...new Set(lv.containers.flatMap(k => k.pets))].sort((a, b) => a - b);
  return inLevel.find(col => !c.pets.includes(col)) ?? 0;
}

/* ---------- play test ---------- */
function startPlay() {
  const lv = L();
  P = {G: geometry(lv), st: newGame(lv), sel: null, past: [], show: P ? P.show : false, moves: 0, removes: 0, undos: 0, over: null, shake: -1, hint: null, removeArmed: false, seen: new Set()};
  P.seen.add(keyOf(view(P.st)));
  $('#banner').hidden = true;
}
function doMove(m) {
  const o = apply(P.G, P.st, m);
  P.past.push(P.st); P.st = o.st; P.sel = null; P.moves++; P.hint = null;
  P.seen.add(keyOf(view(P.st)));
  afterMove(o.ev);
}
function afterMove(ev = []) {
  const cl = ev.filter(e => e.e === 'clear'), op = ev.filter(e => e.e === 'open');
  if (won(P.st)) { P.over = 'won'; banner(`Level complete in ${P.moves} moves!`, 'won'); stopAuto(); }
  else if (!moves(P.st).length) { P.over = 'lost'; banner('Stuck: no legal move left. Undo or Restart.', 'lost'); stopAuto(); }
  else if (ev.some(e => e.e === 'thaw')) banner('The ice broke!', 'info', 1400);
  else if (op.length) banner(`House${op.length > 1 ? 's' : ''} opened (${colorName(op[0].col)})`, 'info', 1400);
  else if (cl.length) banner(`${colorName(cl[0].col)} squad!`, 'info', 900);
  else $('#banner').hidden = true;
  renderBoard();
}
function banner(t, cls, ms) { const b = $('#banner'); b.textContent = t; b.className = 'banner ' + cls; b.hidden = false; clearTimeout(banner.t); if (ms) banner.t = setTimeout(() => { b.hidden = true; }, ms); }
function shake(k) { P.shake = k; renderBoard(); setTimeout(() => { P.shake = -1; renderBoard(); }, 320); }
function playClick(ev) {
  if (!P || P.over === 'won') return;
  const kEl = ev.target.closest('[data-k]'), tEl = ev.target.closest('[data-tile]');
  const st = P.st;
  if (P.removeArmed) {
    let pick = null;
    if (kEl) { const k = +kEl.dataset.k; if (isOpen(st.c[k]) && st.c[k].s.length) pick = {k}; }
    else if (tEl && st.f[+tEl.dataset.tile] !== null) pick = {floor: +tEl.dataset.tile};
    if (!pick) return toast('Click a buddy you can see.');
    const o = removeBooster(P.G, st, pick);
    if (!o) return toast('Remove cannot be used there.');
    P.past.push(P.st); P.st = o.st; P.removes++; P.removeArmed = false; $('#pRemove').setAttribute('aria-pressed', 'false'); P.sel = null; P.over = null;
    afterMove(o.ev); return;
  }
  if (kEl) {
    const k = +kEl.dataset.k, K = st.c[k];
    if (P.sel && P.sel.k !== undefined) {
      if (P.sel.k === k) { P.sel = null; return renderBoard(); }
      const m = moves(st).find(m => m.t === 'cc' && m.a === P.sel.k && m.b === k);
      if (m) return doMove(m);
      if (isOpen(K) && K.s.length) { P.sel = {k}; return renderBoard(); }
      shake(k); return;
    }
    if (P.sel && P.sel.col !== undefined) {
      const m = moves(st).find(m => m.t === 'in' && m.col === P.sel.col && m.b === k);
      if (m) return doMove(m);
      if (isOpen(K) && K.s.length) { P.sel = {k}; return renderBoard(); }
      shake(k); return;
    }
    if (isOpen(K) && K.s.length) { P.sel = {k}; return renderBoard(); }
    shake(k); return;
  }
  if (tEl) {
    const i = +tEl.dataset.tile, c = st.f[i];
    if (P.sel && P.sel.k !== undefined) {
      const m = moves(st).find(m => m.t === 'out' && m.a === P.sel.k);
      if (m) return doMove(m);
      return toast('The floor is full.');
    }
    if (c !== null) { P.sel = P.sel && P.sel.col === c ? null : {col: c}; return renderBoard(); }
    P.sel = null; renderBoard();
  }
}
function renderPlayStats() {
  const st = P.st, left = st.c.filter(k => !k.gone && k.s.length).length, free = st.f.filter(v => v === null).length;
  $('#pStats').innerHTML = `<span>Moves <b>${P.moves}</b></span><span>Floor free <b>${free}/${st.f.length}</b></span><span>Containers left <b>${left}</b></span><span>Houses closed <b>${st.c.filter(k => !k.gone && k.cur >= 0).length}</b></span>` + (P.undos || P.removes ? `<span>Boosters <b>${P.undos + P.removes}</b></span>` : '');
}
let auto = 0;
function stopAuto() { clearInterval(auto); auto = 0; $('#pAuto').setAttribute('aria-pressed', 'false'); }
function botStep() {
  if (!P || P.over) return stopAuto();
  const id = $('#pBotSel').value;
  let m;
  if (id === 'solver') { const s = solve(P.G, P.st, 80000); if (!s.ok) { toast('The solver finds no win from here.'); return stopAuto(); } m = s.path[0]; }
  else m = botMove(id, {G: P.G, r: rng(Date.now() & 0xffff), seen: P.seen}, P.st);
  if (!m) return stopAuto();
  doMove(m);
}
$('#pBotSel').innerHTML = BOTS.map(b => `<option value="${b.id}">${b.name}</option>`).join('') + '<option value="solver">Solver (sees all)</option>';
$('#pBotSel').value = 'expert';
$('#pBot').onclick = botStep;
$('#pAuto').onclick = () => { if (auto) return stopAuto(); if (!P || P.over) startPlay(); $('#pAuto').setAttribute('aria-pressed', 'true'); auto = setInterval(botStep, 380); };
$('#pRestart').onclick = () => { stopAuto(); startPlay(); renderBoard(); };
$('#pUndo').onclick = () => { if (!P || !P.past.length) return toast('Nothing to undo.'); P.st = P.past.pop(); P.undos++; P.moves = Math.max(0, P.moves - 1); P.sel = null; P.over = null; $('#banner').hidden = true; renderBoard(); };
$('#pRemove').onclick = () => { if (!P || P.over === 'won') return; P.removeArmed = !P.removeArmed; $('#pRemove').setAttribute('aria-pressed', String(P.removeArmed)); if (P.removeArmed) toast('Remove: click a buddy.'); };
$('#pHint').onclick = () => {
  const s = solve(P.G, P.st, 80000);
  if (!s.ok) return toast('No win from here. Undo a few moves.');
  const m = s.path[0];
  P.hint = m.t === 'in' ? [m.b] : m.t === 'out' ? [m.a] : [m.a, m.b];
  toast(m.t === 'out' ? `Move #${m.a} out to the floor` : m.t === 'in' ? `Floor ${colorName(m.col)} into #${m.b}` : `#${m.a} into #${m.b}`);
  renderBoard();
};
$('#pShow').onclick = () => { P.show = !P.show; $('#pShow').setAttribute('aria-pressed', String(P.show)); renderBoard(); };

function setMode(m) {
  mode = m; stopAuto();
  $('#modeEdit').setAttribute('aria-pressed', String(m === 'edit')); $('#modePlay').setAttribute('aria-pressed', String(m === 'play'));
  document.querySelectorAll('[data-edit]').forEach(e => { e.hidden = m !== 'edit'; });
  document.querySelectorAll('[data-play]').forEach(e => { e.hidden = m !== 'play'; });
  $('#banner').hidden = true;
  if (m === 'play') startPlay();
  renderAll();
}
$('#modeEdit').onclick = () => setMode('edit');
$('#modePlay').onclick = () => setMode('play');
$('#tools').addEventListener('click', ev => { const b = ev.target.closest('[data-tool]'); if (b) setTool(b.dataset.tool); });
function setTool(t) { tool = t; document.querySelectorAll('[data-tool]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === t))); renderBoard(); }
$('#tUndo').onclick = undo; $('#tRedo').onclick = redo;
$('#tIds').onclick = () => { showIds = !showIds; $('#tIds').setAttribute('aria-pressed', String(showIds)); renderBoard(); };
$('#tCopy').onclick = () => copy(serialize(L()), 'Level JSON copied.');
async function copy(t, msg) { try { await navigator.clipboard.writeText(t); toast(msg); } catch (e) { toast('Copy failed: use the JSON tab.'); } }

/* ---------- inspector ---------- */
let brush = 0;
$('#tabs').addEventListener('click', ev => { const b = ev.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; renderPane(); } });
function renderPane() {
  document.querySelectorAll('#tabs [data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  const iss = check(L()), badge = $('#chkBadge');
  badge.textContent = iss.length; badge.className = 'badge' + (iss.some(i => i.lvl === 'bad') ? ' bad' : iss.length ? ' warn' : '');
  const pane = $('#pane');
  pane.innerHTML = ({level: paneLevel, cont: paneCont, check: paneCheck, json: paneJson, help: paneHelp})[tab]();
  wire(pane);
}
const fld = (label, key, val, type = 'text', extra = '') => `<label class="fld"><span>${label} <code>${key}</code></span><input data-f="${key}" type="${type}" value="${esc(val)}" ${extra}></label>`;
function paneLevel() {
  const lv = L(), m = M(), s = stats(lv);
  const counts = new Map(); lv.containers.forEach(k => k.pets.forEach(p => counts.set(p, (counts.get(p) || 0) + 1)));
  return `<h2>Level</h2><div class="fields">
    ${fld('Name', 'name', lv.name)}${fld('Level id', 'levelId', lv.levelId)}
    <label class="fld"><span>Difficulty <code>difficulty</code></span><select data-f="difficulty">${DIFF_NAME.map((n, i) => `<option value="${i}" ${lv.difficulty === i ? 'selected' : ''}>${i} ${n}</option>`).join('')}${lv.difficulty > 2 ? `<option selected value="${lv.difficulty}">${lv.difficulty}</option>` : ''}</select></label>
    ${fld('Time limit (s)', 'levelDuration', lv.levelDuration, 'number', 'min="0" step="1"')}
    ${fld('Version', 'version', lv.version, 'number')}
  </div>
  <h3>Design notes (kept in the tool, not in the game file)</h3>
  <div class="fields"><label class="fld full"><span>Target tier</span><select data-m="tier"><option value="">–</option>${TIERS.map(t => `<option ${m.tier === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
  <label class="fld full"><span>Challenge</span><textarea data-m="challenge" rows="3">${esc(m.challenge || '')}</textarea></label></div>
  <h3>Contents</h3>
  <table class="tally"><tr><td>Containers</td><td>${s.containers}</td></tr><tr><td>Center Floor tiles</td><td>${s.floor}</td></tr><tr><td>Colors</td><td>${s.colors}</td></tr><tr><td>Buddies</td><td>${s.pets}</td></tr><tr><td>Empty spaces in containers</td><td>${s.space}</td></tr><tr><td>Hidden buddies</td><td>${s.hidden}</td></tr><tr><td>Houses</td><td>${s.houses}</td></tr><tr><td>Locked Containers</td><td>${s.locked}</td></tr><tr><td>Restricted Containers</td><td>${s.restricted}</td></tr></table>
  <h3>Buddies per color</h3>
  <table class="tally">${[...counts].sort((a, b) => a[0] - b[0]).map(([c, n]) => `<tr><td><span class="sw" style="display:inline-block;width:14px;height:14px;vertical-align:-2px;background:${colorHex(c)}"></span> ${c} ${esc(colorName(c))}</td><td class="${n % CAP ? 'x' : ''}">${n}</td></tr>`).join('')}</table>
  ${m.report ? `<h3>Last design playtest</h3>${botTable(m.report.w, m.tier, m.report)}` : ''}`;
}
function paneCont() {
  const lv = L();
  if (selK < 0 || !lv.containers[selK]) return `<h2>Container</h2><p class="hint">Click a container on the board (Select tool) to edit it. Add one with the Top or Bottom tool.</p>${brushHtml()}`;
  const k = lv.containers[selK], h = curtainOf(k), n = k.pets.length;
  const slots = [];
  for (let j = n - 1; j >= 0; j--) slots.push(`<div class="slot"><small>${j === n - 1 ? 'Front' : j === 0 ? 'Back' : 'Slot ' + (j + 1)}</small><select data-pet="${j}">${PALETTE.map((p, c) => `<option value="${c}" ${k.pets[j] === c ? 'selected' : ''}>${c} ${p.name}</option>`).join('')}</select><label class="chk"><input type="checkbox" data-hid="${j}" ${k.hidden[j] ? 'checked' : ''}>?</label><button class="ib" data-delpet="${j}" title="Remove this buddy">✕</button></div>`);
  return `<h2>Container #${selK}</h2>
  <div class="fields">
    <label class="fld"><span>Side <code>side</code></span><select data-c="side"><option value="0" ${k.side === 0 ? 'selected' : ''}>0 Top (opens down)</option><option value="1" ${k.side === 1 ? 'selected' : ''}>1 Bottom (opens up)</option></select></label>
    <span></span>
    <label class="fld"><span>x <code>x</code></span><input data-c="x" type="number" step="1" value="${k.x}"></label>
    <label class="fld"><span>y <code>y</code></span><input data-c="y" type="number" step="1" value="${k.y}"></label>
  </div>
  <p class="hint">Opens onto tile ${doorOf(k).join(', ')}.</p>
  <h3>Buddies <code>pets</code> / <code>hidden</code> (front first)</h3>
  <div class="slots">${slots.join('') || '<p class="hint">Empty container.</p>'}</div>
  <div class="btns"><button class="btn" id="addPet" ${n >= CAP ? 'disabled' : ''}>Add buddy at the front</button><button class="btn" id="addBack" ${n >= CAP ? 'disabled' : ''}>Add at the back</button></div>
  ${brushHtml()}
  <h3>House <code>CurtainFeatureData</code></h3>
  <label class="chk"><input type="checkbox" id="isHouse" ${h >= 0 ? 'checked' : ''}> This container is a House</label>
  ${h >= 0 ? `<label class="fld" style="margin-top:8px"><span>Opens when this squad clears <code>UnlockColorIndex</code></span><select data-house>${PALETTE.map((p, c) => `<option value="${c}" ${h === c ? 'selected' : ''}>${c} ${p.name}</option>`).join('')}</select></label>` : ''}
  <h3>Locked Container <code>LockedFeatureData</code></h3>
  <label class="fld"><span>Ice counter (0 = not locked): squads to clear before it opens</span><input id="lockN" type="number" min="0" max="20" step="1" value="${lockOf(k)}"></label>
  <h3>Restricted Container <code>RestrictedFeatureData</code></h3>
  <label class="fld"><span>Blocked color (this color can never enter)</span><select id="banC"><option value="-1">– none</option>${PALETTE.map((p, c) => `<option value="${c}" ${banOf(k) === c ? 'selected' : ''}>${c} ${p.name}</option>`).join('')}</select></label>
  <p class="hint">No game file has these two elements yet; the JSON names are a guess and can be changed in <code>src/format.js</code>.</p>
  <h3>Other fields</h3>
  <div class="fields">
    <label class="fld"><span><code>cell</code></span><input data-c="cell" type="number" value="${k.cell}"></label>
    <label class="fld"><span><code>offset</code></span><input data-c="offset" type="number" step="0.1" value="${k.offset}"></label>
    <label class="fld"><span><code>offsetSide</code></span><input data-c="offsetSide" type="number" step="0.1" value="${k.offsetSide}"></label>
    <label class="fld"><span><code>keyColorIndex</code></span><input data-c="keyColorIndex" type="number" value="${k.keyColorIndex}"></label>
    <label class="fld"><span><code>keyPetIndex</code></span><input data-c="keyPetIndex" type="number" value="${k.keyPetIndex}"></label>
    <label class="fld"><span><code>keyColors</code> (comma list)</span><input data-c="keyColors" value="${esc(k.keyColors.join(','))}"></label>
  </div>
  <p class="hint">These fields are empty or 0 in every sample level. The tool keeps them but does not use them.</p>
  <div class="btns"><button class="btn" id="delCont">Delete container</button></div>`;
}
function brushHtml() {
  return `<h3>Brush color (click a buddy on the board)</h3><div class="swatches">${PALETTE.map((p, c) => `<button class="sw" data-brush="${c}" aria-pressed="${brush === c}" title="${c} ${p.name}" style="background:${p.hex}">${c}</button>`).join('')}</div>`;
}
function botTable(w, tier, extra = {}) {
  const band = BANDS[tier];
  const rows = BOTS.map(b => {
    const v = w[b.id], r = band && band[b.id], ok = r && v >= r[0] && v <= r[1];
    return `<tr><td>${b.name}</td><td class="${r ? (ok ? 'in' : 'out') : ''}">${pct(v)}</td><td>${r ? pct(r[0]) + '–' + pct(r[1]) : '–'}</td></tr>`;
  }).join('');
  const allIn = band && BOTS.every(b => w[b.id] >= band[b.id][0] && w[b.id] <= band[b.id][1]);
  return `<table class="bands"><tr><th>Bot</th><th>Win rate</th><th>Target (${esc(tier || 'no tier')})</th></tr>${rows}</table>
  <p class="hint">Difficulty score ${diffScore(w)}/100${extra.solution ? ` · solver solution ${extra.solution} moves` : ''}${extra.tries ? ` · ${extra.tries}` : ''}</p>
  ${band ? `<div class="verdict ${allIn ? 'ok' : 'bad'}">${allIn ? 'Win rates match the tier.' : 'Win rates do not match the tier.'}</div>` : ''}`;
}
function paneCheck() {
  const iss = check(L()), m = M(), run = lastBots.get(cur);
  return `<h2>Check</h2>
  <ul class="issues">${iss.length ? iss.map(i => `<li class="${i.lvl}" ${i.k !== undefined ? `data-sel="${i.k}"` : ''}><b>${i.lvl === 'bad' ? 'Error' : 'Warning'}:</b> ${esc(i.msg)}</li>`).join('') : '<li class="ok">No format problems.</li>'}</ul>
  <h3>Solver (sees everything)</h3>
  <div class="btns"><button class="btn" id="runSolve">Solve</button></div><div id="solveOut" class="msg"></div>
  <h3>Bot playtest</h3>
  <p class="hint">${BOTS.map(b => `<b>${b.name}</b>: ${esc(b.desc)}`).join('<br>')}</p>
  <div class="btns"><button class="btn primary" id="runBots">Run bots (${BOTS.map(b => TRIES[b.id]).join(' / ')} games)</button></div>
  <div id="botOut">${run ? botTable(run.w, m.tier, run) : m.report ? '<p class="hint">Result from the design run:</p>' + botTable(m.report.w, m.tier, m.report) : ''}</div>`;
}
function paneJson() {
  return `<h2>JSON</h2><textarea class="code" id="jsonTxt" spellcheck="false">${esc(serialize(L()).replace(/\r\n/g, '\n'))}</textarea>
  <div class="btns"><button class="btn primary" id="jsonApply">Apply</button><button class="btn" id="jsonCopy">Copy</button><button class="btn" id="jsonDl">Download ${esc(L().name)}.json</button></div><div class="msg" id="jsonMsg"></div>`;
}
function paneHelp() {
  return `<h2>Rules used by the play test and the bots</h2><ul>${RULES.map(r => `<li>${esc(r)}</li>`).join('')}</ul>
  <h3>Level file</h3><table class="tally">
  <tr><td><code>waitingCells</code></td><td>Center Floor tiles [x, y]. y grows downward.</td></tr>
  <tr><td><code>containers[].side</code></td><td>0 top container (opens down onto tile x, y+1), 1 bottom container (opens up onto x, y−1).</td></tr>
  <tr><td><code>pets</code></td><td>Buddy colors from the back of the tube to the front (last = at the opening). Max 4.</td></tr>
  <tr><td><code>hidden</code></td><td>1 = “?” buddy, one flag per pet.</td></tr>
  <tr><td><code>features</code></td><td><code>CurtainFeatureData</code> = House; <code>UnlockColorIndex</code> = the squad color that opens it. <code>LockedFeatureData</code> + <code>Count</code> = Locked Container; <code>RestrictedFeatureData</code> + <code>BlockColorIndex</code> = Restricted Container (names to confirm).</td></tr>
  <tr><td><code>difficulty</code></td><td>0 Normal, 1 Hard, 2 Super Hard (Level034 = 1, Level039 = 2).</td></tr>
  <tr><td><code>holes</code>, <code>cell</code>, <code>offset</code>, <code>key…</code></td><td>Kept as they are; empty in all sample levels.</td></tr></table>
  <h3>Keys</h3><div class="keys"><kbd>V F T B H E</kbd><span>Tools</span><kbd>Ctrl Z / Ctrl Y</kbd><span>Undo / redo (design), Undo move (play)</span><kbd>P</kbd><span>Design ↔ Play test</span><kbd>N</kbd><span>Bot move</span><kbd>R</kbd><span>Restart</span><kbd>I</kbd><span>Ids</span><kbd>Delete</kbd><span>Delete the selected container</span><kbd>[ ]</kbd><span>Previous / next level</span></div>`;
}
function wire(pane) {
  const lv = L();
  pane.querySelectorAll('[data-f]').forEach(el => el.onchange = () => edit(lv => { const k = el.dataset.f; lv[k] = el.type === 'number' || k === 'difficulty' ? +el.value : el.value; }, true));
  pane.querySelectorAll('[data-m]').forEach(el => el.onchange = () => { M()[el.dataset.m] = el.value; save(); renderList(); });
  pane.querySelectorAll('[data-c]').forEach(el => el.onchange = () => edit(lv => {
    const k = lv.containers[selK], f = el.dataset.c;
    k[f] = f === 'keyColors' ? el.value.split(',').map(s => s.trim()).filter(Boolean).map(Number) : +el.value;
  }, true));
  pane.querySelectorAll('[data-pet]').forEach(el => el.onchange = () => edit(lv => { lv.containers[selK].pets[+el.dataset.pet] = +el.value; }, true));
  pane.querySelectorAll('[data-hid]').forEach(el => el.onchange = () => edit(lv => { lv.containers[selK].hidden[+el.dataset.hid] = el.checked ? 1 : 0; }, true));
  pane.querySelectorAll('[data-delpet]').forEach(el => el.onclick = () => edit(lv => { const k = lv.containers[selK]; k.pets.splice(+el.dataset.delpet, 1); k.hidden.splice(+el.dataset.delpet, 1); }, true));
  pane.querySelectorAll('[data-brush]').forEach(el => el.onclick = () => { brush = +el.dataset.brush; renderPane(); });
  pane.querySelectorAll('[data-sel]').forEach(el => el.onclick = () => { selK = +el.dataset.sel; tab = 'cont'; renderAll(); });
  const on = (id, fn) => { const e = pane.querySelector('#' + id); if (e) e.onclick = fn; };
  on('addPet', () => edit(lv => { const k = lv.containers[selK]; k.pets.push(brush); k.hidden.push(0); }, true));
  on('addBack', () => edit(lv => { const k = lv.containers[selK]; k.pets.unshift(brush); k.hidden.unshift(0); }, true));
  on('delCont', () => edit(lv => { lv.containers.splice(selK, 1); selK = -1; }));
  const ih = pane.querySelector('#isHouse'); if (ih) ih.onchange = () => edit(lv => { const k = lv.containers[selK]; setCurtain(k, ih.checked ? freeHouseColor(lv, k) : -1); }, true);
  const ln = pane.querySelector('#lockN'); if (ln) ln.onchange = () => edit(lv => setLock(lv.containers[selK], Math.max(0, +ln.value | 0)), true);
  const bc = pane.querySelector('#banC'); if (bc) bc.onchange = () => edit(lv => setBan(lv.containers[selK], +bc.value), true);
  const hs = pane.querySelector('[data-house]'); if (hs) hs.onchange = () => edit(lv => setCurtain(lv.containers[selK], +hs.value), true);
  on('runSolve', () => {
    const out = pane.querySelector('#solveOut'); out.textContent = 'Solving…';
    setTimeout(() => {
      const G = geometry(lv), s = solve(G, newGame(lv), 300000);
      out.className = 'msg ' + (s.ok ? 'ok' : 'bad');
      out.textContent = s.ok ? `Solvable: a win in ${s.path.length} moves (searched ${s.nodes} positions).` : s.exhausted ? 'Not solvable: every reachable position was tried.' : `No win found in ${s.nodes} positions (search limit).`;
    }, 20);
  });
  on('runBots', () => runBots(pane));
  on('jsonApply', () => {
    const msg = pane.querySelector('#jsonMsg');
    try { const v = parseAny(pane.querySelector('#jsonTxt').value); if (v.length !== 1) throw new Error('Paste one level.'); edit(lv => { Object.keys(lv).forEach(k => delete lv[k]); Object.assign(lv, normalize(v[0])); }); toast('Applied.'); }
    catch (e) { msg.className = 'msg bad'; msg.textContent = e.message; }
  });
  on('jsonCopy', () => copy(serialize(L()), 'Copied.'));
  on('jsonDl', () => download(L().name + '.json', serialize(L())));
}
let worker = null;
function runBots(pane) {
  const out = pane.querySelector('#botOut'), btn = pane.querySelector('#runBots'), idx = cur;
  btn.disabled = true; out.innerHTML = '<p class="hint">Playing… (runs in the background)</p>';
  if (worker) worker.terminate();
  worker = new BotWorker();
  worker.onmessage = e => {
    const d = e.data;
    if (d.progress) { if (cur === idx && tab === 'check') out.innerHTML = `<p class="hint">${esc(d.progress)}</p>`; return; }
    lastBots.set(idx, d);
    S[idx].meta.report = {w: d.w, D: diffScore(d.w), solution: d.solution, tries: d.tries, at: new Date().toISOString().slice(0, 10)};
    save();
    if (cur === idx && tab === 'check') renderPane();
    worker.terminate(); worker = null;
  };
  worker.postMessage({level: S[idx].level});
}

/* ---------- import / export / report ---------- */
function dialog(title, body, foot, wide) {
  $('#dlgTitle').textContent = title; $('#dlgBody').innerHTML = body; $('#dlgFoot').innerHTML = foot;
  $('#modal').querySelector('.dlg').classList.toggle('wide', !!wide);
  $('#modal').hidden = false;
}
$('#dlgX').onclick = () => { $('#modal').hidden = true; };
$('#modal').addEventListener('click', ev => { if (ev.target.id === 'modal') $('#modal').hidden = true; });
function download(name, data, type = 'application/json') {
  const b = data instanceof Blob ? data : new Blob([data], {type}), a = document.createElement('a');
  a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$('#btnImport').onclick = () => {
  dialog('Import', `<p>Pick LevelNNN.json files from the game (several at once), a tool project file, or paste level JSON (one level, a list, or several objects one after another).</p>
  <p><input type="file" id="impFile" accept=".json,application/json" multiple></p>
  <textarea class="code" id="impTxt" placeholder="Paste JSON here" spellcheck="false"></textarea><div class="msg" id="impMsg"></div>`,
  `<button class="btn" id="impSamples">Add the 12 sample levels (Level030–041)</button><span class="spacer"></span><button class="btn" id="impAdd">Add to the list</button><button class="btn primary" id="impReplace">Replace the list</button>`);
  let fileText = [];
  $('#impFile').onchange = async e => { fileText = await Promise.all([...e.target.files].map(f => f.text())); $('#impMsg').textContent = `${fileText.length} file(s) ready.`; };
  const take = () => {
    const src = [...fileText, $('#impTxt').value].filter(t => t.trim());
    const items = [];
    for (const t of src) {
      const v = JSON.parse(t);
      if (v && Array.isArray(v.levels) && v.levels[0] && v.levels[0].level) items.push(...v.levels.map(e => ({level: normalize(e.level), meta: e.meta || {}})));
      else items.push(...parseAny(t).map(l => ({level: normalize(l), meta: {}})));
    }
    if (!items.length) throw new Error('Nothing to import.');
    return items;
  };
  const go = replace => { try { const it = take(); if (replace) { S = it; cur = 0; } else { S.push(...it); cur = S.length - it.length; } lastBots.clear(); save(); $('#modal').hidden = true; pickLevel(cur); toast(`${it.length} level(s) imported.`); } catch (e) { $('#impMsg').className = 'msg bad'; $('#impMsg').textContent = e.message; } };
  $('#impAdd').onclick = () => go(false); $('#impReplace').onclick = () => go(true);
  $('#impSamples').onclick = () => { S.push(...SAMPLES.map(l => ({level: normalize(l), meta: {tier: l.difficulty === 1 ? 'Hard' : l.difficulty === 2 ? 'Super Hard' : 'Normal', challenge: 'Sample level from the game.'}}))); save(); $('#modal').hidden = true; pickLevel(S.length - SAMPLES.length); toast('12 sample levels added at the end.'); };
};
$('#btnExport').onclick = () => {
  dialog('Export', `<p>Game files use the same layout as the game's LevelNNN.json (1-space indent, Windows line ends). The project file also keeps the design notes and bot results.</p>`,
  `<button class="btn" id="exOne">Download ${esc(L().name)}.json</button><button class="btn" id="exZip">Download all ${S.length} levels (.zip)</button><button class="btn" id="exProj">Download project (levels.json)</button><button class="btn" id="exCopy">Copy all as a JSON list</button>`);
  $('#exOne').onclick = () => download(L().name + '.json', serialize(L()));
  $('#exZip').onclick = () => download('squad-sort-levels.zip', zip(S.map(e => ({name: e.level.name + '.json', data: serialize(e.level)}))));
  $('#exProj').onclick = () => download('levels.json', JSON.stringify({levels: S}, null, 1));
  $('#exCopy').onclick = () => copy('[\n' + S.map(e => serialize(e.level).replace(/\r\n/g, '\n')).join(',\n') + '\n]', 'All levels copied.');
};
$('#btnReport').onclick = () => {
  const rows = S.map((e, i) => {
    const r = e.meta.report, s = stats(e.level), t = e.meta.tier || '';
    const band = BANDS[t], ok = r && band && BOTS.every(b => r.w[b.id] >= band[b.id][0] && r.w[b.id] <= band[b.id][1]);
    return `<tr class="${i === cur ? 'cur' : ''}" data-go="${i}"><td>${i + 1}</td><td>${esc(e.level.name)}</td><td>${t ? `<span class="tierchip ${t.split(' ')[0]}">${t}</span>` : '–'}</td><td>${esc(e.meta.challenge || '')}</td><td class="r">${s.containers}/${s.floor}/${s.space}</td><td class="r">${s.hidden}</td><td class="r">${s.houses}</td>${BOTS.map(b => `<td class="r">${r ? pct(r.w[b.id]) : '–'}</td>`).join('')}<td class="r">${r ? r.D : '–'}</td><td>${r ? (ok ? '✓' : '✗') : ''}</td></tr>`;
  }).join('');
  dialog('Level report', `<p class="hint">Cont/Floor/Space = containers, Center Floor tiles, empty spaces in containers. Win rates from the last bot run (Check tab) or the design run. ✓ = all four bots inside the tier's band. Click a row to open the level.</p>
  <div style="overflow:auto"><table class="report"><tr><th>#</th><th>Level</th><th>Tier</th><th>Challenge</th><th class="r">Cont/Floor/Space</th><th class="r">?</th><th class="r">House</th>${BOTS.map(b => `<th class="r">${b.name}</th>`).join('')}<th class="r">D</th><th></th></tr>${rows}</table></div>`, `<button class="btn" id="repCsv">Download as CSV</button>`, true);
  $('#dlgBody').querySelectorAll('[data-go]').forEach(tr => tr.onclick = () => { $('#modal').hidden = true; pickLevel(+tr.dataset.go); });
  $('#repCsv').onclick = () => {
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['#', 'Level', 'Tier', 'Challenge', 'Containers', 'Floor', 'Space', 'Hidden', 'Houses', ...BOTS.map(b => b.name), 'D'].map(q).join(',')];
    S.forEach((e, i) => { const r = e.meta.report, s = stats(e.level); lines.push([i + 1, e.level.name, e.meta.tier, e.meta.challenge, s.containers, s.floor, s.space, s.hidden, s.houses, ...BOTS.map(b => r ? Math.round(r.w[b.id] * 100) + '%' : ''), r ? r.D : ''].map(q).join(',')); });
    download('squad-sort-report.csv', '﻿' + lines.join('\r\n'), 'text/csv');
  };
};

/* ---------- keys ---------- */
document.addEventListener('keydown', ev => {
  if (ev.target.closest('input,textarea,select')) return;
  const k = ev.key.toLowerCase();
  if ((ev.ctrlKey || ev.metaKey) && k === 'z') { ev.preventDefault(); if (mode === 'play') $('#pUndo').click(); else if (ev.shiftKey) redo(); else undo(); return; }
  if ((ev.ctrlKey || ev.metaKey) && k === 'y') { ev.preventDefault(); redo(); return; }
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (k === 'p') setMode(mode === 'edit' ? 'play' : 'edit');
  else if (k === '[') pickLevel(cur - 1);
  else if (k === ']') pickLevel(cur + 1);
  else if (mode === 'play') { if (k === 'n') botStep(); else if (k === 'r') $('#pRestart').click(); }
  else {
    const t = {v: 'select', f: 'floor', t: 'top', b: 'bottom', h: 'house', e: 'erase'}[k];
    if (t) setTool(t);
    else if (k === 'i') $('#tIds').click();
    else if ((k === 'delete' || k === 'backspace') && selK >= 0) edit(lv => { lv.containers.splice(selK, 1); selK = -1; });
  }
});

function renderAll() { renderList(); renderBoard(); renderPane(); }
setTool('select');
setMode('edit');
