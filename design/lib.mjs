// Build a level from a layout + parameters, and playtest it with the bots.
import {normalize, setCurtain, makeLevel, makeContainer, check, CAP} from '../src/format.js';
import {geometry, newGame} from '../src/engine.js';
import {BOTS, TRIES, winRate, solve, diffScore, rng} from '../src/bots.js';

export const TIERS = ['Easy', 'Normal', 'Hard', 'Super Hard'];
export const TIER_VN = {Easy: 'Dễ', Normal: 'Thường', Hard: 'Khó', 'Super Hard': 'Rất khó'};
export const JSON_DIFF = {Easy: 0, Normal: 0, Hard: 1, 'Super Hard': 2};
// Target win rates per bot (min, max) for each tier, set from the 12 sample levels (see README).
export const BANDS = {
  Easy: {newbie: [.5, 1], casual: [.85, 1], skilled: [.95, 1], expert: [.95, 1]},
  Normal: {newbie: [.05, .7], casual: [.3, .95], skilled: [.8, 1], expert: [.95, 1]},
  Hard: {newbie: [0, .12], casual: [0, .4], skilled: [.2, .75], expert: [.8, 1]},
  'Super Hard': {newbie: [0, .04], casual: [0, .15], skilled: [0, .35], expert: [.3, .8]}
};
export function bandMiss(tier, w) {
  const b = BANDS[tier]; let miss = 0;
  for (const id in b) { const [lo, hi] = b[id]; if (w[id] < lo) miss += lo - w[id]; if (w[id] > hi) miss += w[id] - hi; }
  return miss;
}

// Layout: rows of 3-char tokens. "T4" top container with 4 buddies, "B3" bottom container with 3, lowercase = House, ".  " floor tile, "__" nothing.
export function parseLayout(rows) {
  const toks = rows.map(r => { const t = []; for (let i = 0; i < r.length; i += 3) t.push(r.substr(i, 2)); return t; });
  const w = Math.max(...toks.map(t => t.length)), x0 = Math.floor((w - 1) / 2);
  const r0 = toks.findIndex(t => t.some(s => s[0] === '.'));
  const cells = [], conts = [];
  toks.forEach((t, r) => t.forEach((s, c) => {
    const x = c - x0, y = r - r0;
    if (s[0] === '.') cells.push([x, y]);
    else if (/^[TtBb]\d$/.test(s)) conts.push({side: s[0].toLowerCase() === 't' ? 0 : 1, x, y, n: +s[1], house: s[0] === 't' || s[0] === 'b'});
  }));
  return {cells, conts};
}

function shuffle(a, r) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

const PATTERNS = {
  back: n => Array.from({length: n}, (_, i) => i < n - 1 ? 1 : 0),            // everything behind the front is hidden
  mid: n => Array.from({length: n}, (_, i) => i > 0 && i < n - 1 ? 1 : 0),    // first and front visible (Level030)
  alt: n => Array.from({length: n}, (_, i) => i < n - 1 && (n - 1 - i) % 2 === 0 ? 1 : 0), // every other one (Level031)
  deep: n => Array.from({length: n}, (_, i) => i < n - 2 ? 1 : 0)             // only the two at the opening visible (Level033)
};

// spec: {n, name, tier, layout, colors: [...], hidden: {p, pats: ['mid', ...]}, fixed: [[...], ...], sameUnlock, chain}
export function build(spec, seed) {
  const L = parseLayout(spec.layout), r = rng(seed * 2654435761 + spec.n * 97);
  const total = L.conts.reduce((s, c) => s + c.n, 0);
  if (total % CAP) throw new Error(`Level ${spec.n}: ${total} buddies`);
  const nCol = total / CAP;
  for (let tryN = 0; tryN < 30000; tryN++) {
    const cols = spec.fixedColors || shuffle(spec.colors.slice(), r).slice(0, nCol).sort((a, b) => a - b);
    if (cols.length < nCol) throw new Error(`Level ${spec.n}: needs ${nCol} colors`);
    let pets;
    if (spec.fixed) pets = spec.fixed.map(a => a.slice());
    else {
      const bag = shuffle(cols.flatMap(c => [c, c, c, c]), r); let o = 0;
      pets = L.conts.map(c => bag.slice(o, o += c.n));
    }
    // no squad at the start, no long clean run in a full container
    if (pets.some(p => p.length === CAP && p.every(v => v === p[0]))) continue;
    if (!spec.fixed && pets.some(p => p.length >= 3 && p.slice(-3).every(v => v === p[p.length - 1]))) continue;
    // houses
    const houses = L.conts.map((c, i) => c.house ? i : -1).filter(i => i >= 0), unlock = {};
    let ok = true;
    const shared = spec.sameUnlock ? cols.filter(c => houses.every(h => !pets[h].includes(c))) : null;
    if (spec.sameUnlock && !shared.length) continue;
    const su = shared ? shared[Math.floor(r() * shared.length)] : -1;
    for (const h of houses) {
      const can = cols.filter(c => !pets[h].includes(c) && !Object.values(unlock).includes(c));
      if (!can.length) { ok = false; break; }
      unlock[h] = spec.sameUnlock ? su : can[Math.floor(r() * can.length)];
    }
    if (!ok) continue;
    // every house must be openable: a color whose 4 buddies all sit in open containers opens its houses, and so on
    {
      const open = new Set(L.conts.map((c, i) => i).filter(i => !L.conts[i].house)), done = new Set();
      for (let grow = true; grow;) {
        grow = false;
        for (const c of cols) if (!done.has(c) && pets.reduce((n, p, i) => n + (open.has(i) ? p.filter(v => v === c).length : 0), 0) === CAP) { done.add(c); grow = true; }
        for (const h of houses) if (!open.has(h) && done.has(unlock[h])) { open.add(h); grow = true; }
      }
      if (houses.some(h => !open.has(h))) continue;
    }
    if (spec.chain && !houses.some(a => houses.some(b => a !== b && pets[b].includes(unlock[a])))) continue;
    const hp = spec.hidden || {p: 0};
    const conts = L.conts.map((c, i) => {
      const k = makeContainer({side: c.side, x: c.x, y: c.y, pets: pets[i]});
      const use = hp.p && (hp.maxConts === undefined || true) && r() < hp.p;
      const pat = hp.pats ? hp.pats[Math.floor(r() * hp.pats.length)] : 'back';
      k.hidden = use && pets[i].length > 1 ? PATTERNS[pat](pets[i].length) : pets[i].map(() => 0);
      if (c.house) setCurtain(k, unlock[i]);
      return k;
    });
    if (hp.count !== undefined) { // exactly `count` containers with hidden buddies
      const idx = shuffle(conts.map((_, i) => i).filter(i => conts[i].pets.length > 1), r);
      conts.forEach(k => { k.hidden = k.pets.map(() => 0); });
      for (const i of idx.slice(0, hp.count)) { const pat = hp.pats ? hp.pats[Math.floor(r() * hp.pats.length)] : 'back'; conts[i].hidden = PATTERNS[pat](conts[i].pets.length); }
    }
    const num = String(spec.n).padStart(3, '0');
    const lv = normalize(makeLevel({name: 'Level' + num, levelId: 'c' + String(spec.n).padStart(4, '0'), difficulty: JSON_DIFF[spec.tier], waitingCells: L.cells, containers: conts}));
    if (check(lv).some(i => i.lvl === 'bad')) continue;
    return lv;
  }
  throw new Error(`Level ${spec.n}: could not place buddies`);
}

export function playtest(lv, tries = TRIES, solveLimit = 150000) {
  const G = geometry(lv), st = newGame(lv);
  const sol = solve(G, st, solveLimit);
  const w = {}, detail = {};
  if (!sol.ok) return {solvable: false, w, detail, D: 100};
  for (const b of BOTS) { const o = winRate(G, st, b.id, tries[b.id]); w[b.id] = o.rate; detail[b.id] = o; }
  return {solvable: true, solution: sol.path.length, w, detail, D: diffScore(w)};
}
export const QUICK = {newbie: 30, casual: 30, skilled: 16, expert: 8};
