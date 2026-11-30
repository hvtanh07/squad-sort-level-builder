// Bots for the play test and the difficulty check, from weakest to strongest.
// Bots 1-4 only see what a player sees (hidden buddies and closed houses are unknown to them).
// The solver sees everything and proves that a level can be won.
import {CAP} from './format.js';
import {moves, apply, won, keyOf, view, freeTiles, isOpen, run} from './engine.js';

export const BOTS = [
  {id: 'newbie', name: 'Newbie', desc: 'Taps any legal move at random.'},
  {id: 'casual', name: 'Casual', desc: 'Finishes a squad or stacks on a matching color when it can, otherwise random. Sometimes taps without thinking.'},
  {id: 'skilled', name: 'Skilled', desc: 'Looks one move ahead: keeps the floor free, keeps stacks clean, avoids going in circles.'},
  {id: 'expert', name: 'Expert', desc: 'Looks 3 moves ahead with the same scoring, and plans around what is still hidden.'}
];
export const TRIES = {newbie: 100, casual: 100, skilled: 60, expert: 30};

export function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

// Board score from the player's point of view (higher is better).
export function score(G, st) {
  let v = 0;
  const free = freeTiles(st), used = G.n - free;
  for (const k of st.c) {
    if (k.gone) { v += 60; continue; }
    if (k.cur >= 0 || k.lock) { v -= 6; continue; }
    const n = k.s.length;
    if (!n) { v += 7; continue; }
    let ch = 0, unk = 0;
    for (let i = 0; i < n; i++) { if (i && k.s[i] !== k.s[i - 1]) ch++; if (k.s[i] < 0) unk++; }
    v -= 5 * ch + 2 * unk;
    if (!ch && k.s[0] >= 0) v += 2 * n * n;      // clean stack of one color
    else { // the bottom run of one color is worth a bit
      let b = 1; while (b < n && k.s[b] === k.s[0]) b++;
      if (k.s[0] >= 0) v += b;
    }
  }
  v -= 3 * used;
  if (!free) v -= 25; else if (free === 1) v -= 8;
  return v;
}

const pick = (arr, r) => arr[Math.floor(r() * arr.length)];

// One move of a bot. ctx = {G, seen: Set of keys already visited, r: rng}
export function botMove(id, ctx, st) {
  const {G, r} = ctx, ms = moves(st);
  if (!ms.length) return null;
  if (id === 'newbie') return pick(ms, r);
  const vw = view(st);
  const sims = ms.map(m => { const o = apply(G, vw, m); return {m, st: o.st, ev: o.ev, key: keyOf(o.st)}; });
  const fresh = sims.filter(s => !ctx.seen.has(s.key));
  const pool = fresh.length ? fresh : sims;
  if (id === 'casual') {
    if (r() < 0.25) return pick(pool, r).m;
    const clear = pool.filter(s => s.ev.some(e => e.e === 'clear'));
    if (clear.length) return pick(clear, r).m;
    const stack = pool.filter(s => (s.m.t === 'cc' || s.m.t === 'in') && vw.c[s.m.b].s.length > 0);
    if (stack.length) { const best = Math.max(...stack.map(s => moved(s))); return pick(stack.filter(s => moved(s) === best), r).m; }
    return pick(pool, r).m;
  }
  if (id === 'skilled') {
    const sc = sims.map(s => score(G, s.st) + (ctx.seen.has(s.key) ? -40 : 0) + (s.ev.some(e => e.e === 'reveal' || e.e === 'open' || e.e === 'thaw') ? 4 : 0));
    return softmax(sims, sc, 3, r).m;
  }
  // expert: look ahead
  const sc = sims.map(s => (ctx.seen.has(s.key) ? -60 : 0) + look(G, s.st, 2, ctx.seen) + info(s.ev));
  return softmax(sims, sc, 0.7, r).m;
}
const moved = s => (s.ev.find(e => e.e === 'move') || {n: 0}).n;
const info = ev => ev.some(e => e.e === 'reveal' || e.e === 'open' || e.e === 'thaw') ? 5 : 0;
function softmax(items, sc, T, r) {
  const mx = Math.max(...sc), w = sc.map(v => Math.exp((v - mx) / T)), tot = w.reduce((a, b) => a + b, 0);
  let x = r() * tot; for (let i = 0; i < items.length; i++) { x -= w[i]; if (x <= 0) return items[i]; }
  return items[items.length - 1];
}
// best score reachable within `d` more moves (beam of 6 per level)
function look(G, st, d, seen) {
  if (won(st)) return 5000 + d * 10;
  const base = score(G, st);
  if (!d) return base;
  const ms = moves(st);
  if (!ms.length) return -2000;
  const ch = ms.map(m => { const o = apply(G, st, m); return {st: o.st, v: score(G, o.st) + info(o.ev), w: won(o.st)}; });
  ch.sort((a, b) => b.v - a.v);
  let best = -1e9;
  for (const c of ch.slice(0, 6)) {
    if (seen.has(keyOf(c.st))) continue;
    const v = c.w ? 5000 + d * 10 : look(G, c.st, d - 1, seen) + (c.v - score(G, c.st));
    if (v > best) best = v;
  }
  return best === -1e9 ? base - 30 : Math.max(best, base - 1);
}

// Play a whole level. Returns {won, moves, reason: 'win'|'stuck'|'cap'}
export function playOut(G, lv0, id, seed, cap = 250) {
  const ctx = {G, r: rng(seed), seen: new Set()};
  let st = lv0;
  ctx.seen.add(keyOf(view(st)));
  for (let i = 0; i < cap; i++) {
    if (won(st)) return {won: true, moves: i, reason: 'win'};
    const m = botMove(id, ctx, st);
    if (!m) return {won: false, moves: i, reason: 'stuck'};
    st = apply(G, st, m).st;
    ctx.seen.add(keyOf(view(st)));
  }
  return {won: won(st), moves: cap, reason: won(st) ? 'win' : 'cap'};
}

export function winRate(G, st, id, tries = TRIES[id], seed0 = 1) {
  let w = 0, mv = 0, stuck = 0;
  for (let t = 0; t < tries; t++) { const o = playOut(G, st, id, seed0 * 7919 + t * 104729 + 17); if (o.won) { w++; mv += o.moves; } else if (o.reason === 'stuck') stuck++; }
  return {rate: w / tries, wins: w, tries, avgMoves: w ? mv / w : 0, stuck};
}

// Full-information solver: best-first search. Returns {ok, path, nodes} (path = list of moves) or ok=false.
export function solve(G, st0, limit = 200000) {
  const start = {st: st0, g: 0, path: null};
  const heap = [[-score(G, st0), start]], seen = new Set([keyOf(st0)]);
  let nodes = 0;
  const push = (p, n) => { heap.push([p, n]); let i = heap.length - 1; while (i) { const j = (i - 1) >> 1; if (heap[j][0] <= heap[i][0]) break; [heap[i], heap[j]] = [heap[j], heap[i]]; i = j; } };
  const popH = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { const a = 2 * i + 1, b = a + 1; let m = i; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (b < heap.length && heap[b][0] < heap[m][0]) m = b; if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; } } return t[1]; };
  while (heap.length) {
    const n = popH();
    if (won(n.st)) { const path = []; for (let p = n; p.path; p = p.path.prev) path.unshift(p.path.m); return {ok: true, path, nodes}; }
    if (++nodes > limit) break;
    for (const m of moves(n.st)) {
      const a = m.a !== undefined ? n.st.c[m.a] : null;
      if (m.t === 'cc' && n.st.c[m.b].s.length === 0 && run(a) === a.s.length) continue; // moving a clean stack into an empty tube changes nothing
      const o = apply(G, n.st, m), k = keyOf(o.st);
      if (seen.has(k)) continue;
      seen.add(k);
      const c = {st: o.st, g: n.g + 1, path: {prev: n, m}};
      push(-(score(G, o.st)) + c.g * 0.6, c);
    }
  }
  return {ok: false, path: null, nodes, exhausted: !heap.length};
}

// Difficulty score from the bot win rates (0 = everyone wins, 100 = nobody wins).
export function diffScore(w) { return Math.round(100 * (0.1 * (1 - w.newbie) + 0.2 * (1 - w.casual) + 0.3 * (1 - w.skilled) + 0.4 * (1 - w.expert))); }
