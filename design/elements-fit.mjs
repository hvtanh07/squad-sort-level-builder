// node design/elements-fit.mjs N — for a level where the new element alone does not make the game harder
// (the board has no spare room), pair the element with one change of the floor and keep what makes the bots work harder.
// 27, 31: a plain container becomes Locked and the floor gets 1 more tile, so the level can still be solved.
// 30: the Restricted intro keeps its empty container with the sign, and the floor loses 1 tile, so the sign matters.
import fs from 'fs';
import {normalize, check, setLock, curtainOf, doorOf} from '../src/format.js';
import {playtest, QUICK} from './lib.mjs';
import {TRIES} from '../src/bots.js';
const n = +process.argv[2], out = new URL('./out/', import.meta.url);
const prev = fs.readdirSync(out).filter(f => /^elements_\d+_\d+\.json$/.test(f)).flatMap(f => JSON.parse(fs.readFileSync(new URL(f, out), 'utf8'))).find(e => e.n === n);
const orig = normalize(JSON.parse(fs.readFileSync(new URL(`./game/Level${String(n).padStart(3, '0')}.json`, import.meta.url), 'utf8')));
const base = prev.base, used = new Set(orig.containers.map(k => k.x + ',' + k.y));
const floor = lv => new Set(lv.waitingCells.map(p => p + ''));
const near = lv => { const f = floor(lv), s = new Set(); for (const [x, y] of lv.waitingCells) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const c = (x + dx) + ',' + (y + dy); if (!f.has(c) && !used.has(c)) s.add(c); } return [...s].map(c => c.split(',').map(Number)); };
const cands = [];
if (n === 30) {
  const lv0 = prev.level, doors = new Set(lv0.containers.map(k => doorOf(k) + ''));
  lv0.waitingCells.forEach((p, i) => { if (doors.has(p + '')) return; const v = JSON.parse(JSON.stringify(lv0)); v.waitingCells.splice(i, 1); cands.push({v, what: `bỏ ô sàn ${p}`}); });
} else {
  orig.containers.forEach((k, i) => {
    if (curtainOf(k) >= 0 || k.pets.length < 2) return;
    for (const L of [2, 3]) for (const t of near(orig)) {
      const v = JSON.parse(JSON.stringify(orig)); setLock(v.containers[i], L); v.waitingCells.push(t);
      cands.push({v, what: `Locked #${i} số đếm ${L}, thêm ô sàn ${t}`, step: {kind: 'L', i, n: L, addTile: t}});
    }
  });
}
const ok = cands.filter(c => !check(c.v).some(x => x.lvl === 'bad'));
const quick = [];
for (const c of ok) { const t = playtest(c.v, QUICK, 200000); if (t.solvable && t.w.expert >= 0.9) quick.push({...c, t}); }
quick.sort((a, b) => b.t.D - a.t.D);
let best = null;
for (const c of quick.slice(0, 8)) {
  const t = playtest(c.v, TRIES, 300000);
  if (!t.solvable || t.w.skilled < 0.8 || t.w.expert < 0.95 || t.D < base.D + 3) continue; // a good player still wins, careless play loses more
  if (!best || t.D > best.t.D) best = {...c, t};
}
if (!best) { console.log(n, 'nothing fits'); process.exit(); }
console.log(n, best.what, 'D', best.t.D, 'base', base.D, Object.values(best.t.w).map(v => Math.round(v * 100)).join('/'));
const e = {...prev, level: best.v, test: best.t, steps: n === 30 ? [...prev.steps, {floorRemoved: best.what}] : [best.step], fit: best.what};
fs.writeFileSync(new URL(`./out/elements_${n}_${n}.json`, import.meta.url), JSON.stringify([e]));
