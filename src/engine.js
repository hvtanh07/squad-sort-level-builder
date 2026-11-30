// Squad Sort rules (GDD 1.1, 1.2, 1.4). Pure functions, shared by the play test, the bots and the design scripts.
//
// State: {c: [{s: colors bottom→front, h: hidden flags, cur: house color or -1 (open), lock: ice counter (0 = none), ban: blocked color or -1, gone}], f: floor tiles (color or null)}
// A move: {t: 'out', a}  front group of container a walks onto the floor
//         {t: 'cc', a, b} front group of a walks into container b (needs a free floor tile; picks up the same color from the floor)
//         {t: 'in', col, b} the floor group of color col walks into container b
import {CAP, doorOf, curtainOf, lockOf, banOf} from './format.js';

export const RULES = [
  'Tap a container: its front group (same color at the opening) is selected. Hidden “?” buddies and closed Houses cannot be selected.',
  'Entry rule: a group enters a container only if it is empty or its buddy at the opening has the same color.',
  'Container → floor: the group walks onto the nearest free tiles. If the floor has fewer free tiles than buddies, the rest stay in the container (assumption).',
  'Container → container: needs at least 1 free floor tile to walk through (assumption). Same-color buddies on the floor join on the way. What does not fit stays: first in the old container, then on the floor.',
  'Floor → container: the whole floor group of that color walks in, up to the free spaces; the rest stays on the floor.',
  '4 buddies of one color in a container = squad: the container clears and leaves the board.',
  'Hidden buddy: shows its color when it becomes the front buddy.',
  'House (CurtainFeatureData): closed until the squad of UnlockColorIndex clears; then it opens as a normal container. All houses of that color open together.',
  'Locked Container: frozen under ice with a counter. It cannot be selected and nothing can enter it; its buddies can be seen. Each squad that clears anywhere lowers the counter by 1; at 0 the ice breaks and it works as normal.',
  'Restricted Container: buddies of its blocked color can never enter it; other colors follow the entry rule, and its own front group can still walk out. The block lasts the whole level.',
  'Win: every buddy is in a cleared squad (empty containers may stay). Lose: no legal move left (floor full and no group fits anywhere, or only closed/hidden options).'
];

// Board geometry that never changes in a level: floor tiles, and for each container the tiles ordered by walking distance from its opening.
export function geometry(lv) {
  const cells = lv.waitingCells.map(([x, y]) => ({x, y}));
  const idx = new Map(cells.map((c, i) => [c.x + ',' + c.y, i]));
  const adj = cells.map(c => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => idx.get((c.x + dx) + ',' + (c.y + dy))).filter(v => v !== undefined));
  const near = lv.containers.map(k => {
    const [dx, dy] = doorOf(k);
    let start = idx.get(dx + ',' + dy);
    if (start === undefined) { // opening not on a tile: start from the closest tile
      let bd = 1e9; cells.forEach((c, i) => { const d = Math.abs(c.x - dx) + Math.abs(c.y - dy); if (d < bd) { bd = d; start = i; } });
    }
    const dist = new Array(cells.length).fill(1e9), q = [];
    if (start !== undefined) { dist[start] = 0; q.push(start); }
    for (let h = 0; h < q.length; h++) for (const j of adj[q[h]]) if (dist[j] > dist[q[h]] + 1) { dist[j] = dist[q[h]] + 1; q.push(j); }
    return cells.map((_, i) => i).sort((a, b) => dist[a] - dist[b] || Math.abs(cells[a].x - dx) - Math.abs(cells[b].x - dx) || a - b);
  });
  return {cells, near, n: cells.length};
}

export function newGame(lv) {
  const st = {c: lv.containers.map(k => ({s: [...k.pets], h: k.pets.map((_, i) => !!k.hidden[i]), cur: curtainOf(k), lock: lockOf(k), ban: banOf(k), gone: false})), f: new Array(lv.waitingCells.length).fill(null)};
  for (const k of st.c) if (k.cur < 0 && !k.lock) reveal(k);
  return st;
}
export const clone = st => ({c: st.c.map(k => ({s: k.s.slice(), h: k.h.slice(), cur: k.cur, lock: k.lock || 0, ban: k.ban ?? -1, gone: k.gone})), f: st.f.slice()});
const reveal = k => { if (k.s.length) k.h[k.s.length - 1] = false; };
export const isOpen = k => !k.gone && k.cur < 0 && !k.lock;
export const top = k => k.s[k.s.length - 1];
export function run(k) { let n = 0; const c = top(k); for (let i = k.s.length - 1; i >= 0 && k.s[i] === c && !k.h[i]; i--) n++; return n; }
export const accepts = (k, col) => isOpen(k) && k.ban !== col && k.s.length < CAP && (k.s.length === 0 || top(k) === col);
export const freeTiles = st => { let n = 0; for (const v of st.f) if (v === null) n++; return n; };
export const won = st => st.c.every(k => k.gone || !k.s.length) && st.f.every(v => v === null);
export function floorColors(st) { const m = new Map(); for (const v of st.f) if (v !== null) m.set(v, (m.get(v) || 0) + 1); return m; }

// A squad of `col` cleared: houses of that color open, every frozen container loses 1 from its counter.
export function onClear(st, col, ev) {
  st.c.forEach((h, j) => {
    if (h.gone) return;
    if (h.cur === col) { h.cur = -1; if (!h.lock) reveal(h); ev.push({e: 'open', k: j, col}); }
    if (h.lock > 0) { h.lock--; ev.push({e: 'crack', k: j, n: h.lock}); if (!h.lock) { if (h.cur < 0) reveal(h); ev.push({e: 'thaw', k: j}); } }
  });
}

export function moves(st) {
  const out = [], free = freeTiles(st);
  st.c.forEach((k, a) => {
    if (!isOpen(k) || !k.s.length || k.h[k.s.length - 1]) return;
    if (!free) return;
    const col = top(k);
    out.push({t: 'out', a});
    st.c.forEach((b, j) => { if (j !== a && accepts(b, col)) out.push({t: 'cc', a, b: j}); });
  });
  for (const col of floorColors(st).keys()) st.c.forEach((b, j) => { if (accepts(b, col)) out.push({t: 'in', col, b: j}); });
  return out;
}

// Apply a move. Returns {st, ev} with a new state and events: {e: 'reveal'|'clear'|'open', k, col}
export function apply(G, st0, m) {
  const st = clone(st0), ev = [];
  const takeFloor = (col, n, b) => { let got = 0; for (const i of G.near[b]) { if (got >= n) break; if (st.f[i] === col) { st.f[i] = null; got++; } } return got; };
  const putFloor = (col, n, a) => { let put = 0; for (const i of G.near[a]) { if (put >= n) break; if (st.f[i] === null) { st.f[i] = col; put++; } } return put; };
  const afterLeave = a => { const k = st.c[a]; if (k.s.length && k.h[k.s.length - 1]) { k.h[k.s.length - 1] = false; ev.push({e: 'reveal', k: a, col: top(k)}); } };
  const checkClear = b => {
    const k = st.c[b];
    if (k.s.length === CAP && k.s.every(v => v === k.s[0])) {
      const col = k.s[0]; k.gone = true; ev.push({e: 'clear', k: b, col});
      onClear(st, col, ev);
    }
  };
  if (m.t === 'out') {
    const k = st.c[m.a], col = top(k), n = Math.min(run(k), freeTiles(st));
    k.s.length -= n; k.h.length = k.s.length; putFloor(col, n, m.a); afterLeave(m.a);
    ev.push({e: 'move', n});
  } else if (m.t === 'cc') {
    const k = st.c[m.a], b = st.c[m.b], col = top(k), n = Math.min(run(k), CAP - b.s.length);
    k.s.length -= n; k.h.length = k.s.length;
    for (let i = 0; i < n; i++) { b.s.push(col); b.h.push(false); }
    const got = takeFloor(col, CAP - b.s.length, m.b);
    for (let i = 0; i < got; i++) { b.s.push(col); b.h.push(false); }
    afterLeave(m.a); ev.push({e: 'move', n: n + got}); checkClear(m.b);
  } else if (m.t === 'in') {
    const b = st.c[m.b], got = takeFloor(m.col, CAP - b.s.length, m.b);
    for (let i = 0; i < got; i++) { b.s.push(m.col); b.h.push(false); }
    ev.push({e: 'move', n: got}); checkClear(m.b);
  }
  return {st, ev};
}

// Key of a state for search: containers are interchangeable except for their house color, floor tiles by count.
export function keyOf(st) {
  const ks = [];
  for (const k of st.c) if (!k.gone) ks.push((k.cur >= 0 ? 'H' + k.cur + ':' : '') + (k.lock ? 'L' + k.lock + ':' : '') + (k.ban >= 0 ? 'B' + k.ban + ':' : '') + k.s.join(','));
  ks.sort();
  const fc = [...floorColors(st)].sort((a, b) => a[0] - b[0]).map(([c, n]) => c + 'x' + n).join(',');
  return ks.join('|') + '/' + fc;
}

// What a player can see: hidden buddies and buddies inside closed houses become unique unknown colors (negative numbers).
export function view(st) {
  const v = clone(st);
  v.c.forEach((k, i) => { for (let j = 0; j < k.s.length; j++) if (k.h[j] || k.cur >= 0) k.s[j] = -(100 + i * 8 + j); });
  return v;
}

// Remove booster (GDD 1.5). pick = {k: container index} or {floor: tile index}. Returns {st, ev} or null if it cannot be used.
export function removeBooster(G, st0, pick) {
  const st = clone(st0), ev = [];
  let col, t;
  if (pick.k !== undefined) { const k = st.c[pick.k]; if (!isOpen(k) || !k.s.length) return null; col = top(k); t = pick.k; }
  else {
    col = st.f[pick.floor]; if (col === null || col === undefined) return null;
    let best = -1; st.c.forEach((k, i) => { if (!isOpen(k) || k.ban === col) return; const n = k.s.filter(v => v === col).length; if (n > best) { best = n; t = i; } });
    if (t === undefined) return null;
  }
  const T = st.c[t];
  // sources of the chosen color outside the target: open containers (also hidden ones) and the floor
  const src = [];
  st.c.forEach((k, i) => { if (i !== t && isOpen(k)) k.s.forEach((v, j) => { if (v === col) src.push({k: i, j}); }); });
  st.f.forEach((v, i) => { if (v === col) src.push({floor: i}); });
  for (let j = 0; j < T.s.length; j++) {
    if (T.s[j] === col) { T.h[j] = false; continue; }
    const s = src.shift(); if (!s) break;
    const other = T.s[j], oh = T.h[j];
    if (s.floor !== undefined) { st.f[s.floor] = other; }
    else { st.c[s.k].s[s.j] = other; st.c[s.k].h[s.j] = oh; }
    T.s[j] = col; T.h[j] = false;
  }
  while (T.s.length < CAP) {
    const s = src.shift(); if (!s) break;
    if (s.floor !== undefined) st.f[s.floor] = null;
    else { const k = st.c[s.k]; k.s.splice(s.j, 1); k.h.splice(s.j, 1); src.forEach(o => { if (o.k === s.k && o.j > s.j) o.j--; }); }
    T.s.push(col); T.h.push(false);
  }
  // floor buddies taken out of a container leave a gap in the stack: buddies keep their order, the fronts wake up
  st.c.forEach(k => { if (isOpen(k)) reveal(k); });
  if (T.s.length === CAP && T.s.every(v => v === col)) {
    T.gone = true; ev.push({e: 'clear', k: t, col});
    onClear(st, col, ev);
  }
  return {st, ev};
}
