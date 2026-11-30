// node design/elements.mjs [from] [to] — adds Locked and Restricted Containers to the game's levels 25-40 (design/game/).
// Locked is introduced at 25, Restricted at 30. For every level it tries each place an element can go, keeps the
// ones that are solvable and stay in the level's tier, and picks the one that makes the bots work hardest (D rises the most).
// Writes design/out/elements_<from>_<to>.json; design/merge-elements.mjs puts them in the built-in levels.
import fs from 'fs';
import {normalize, check, curtainOf, setCurtain, setLock, setBan, lockOf, banOf, CAP} from '../src/format.js';
import {geometry, newGame, apply} from '../src/engine.js';
import {solve, diffScore} from '../src/bots.js';
import {playtest, bandMiss, TIERS, QUICK} from './lib.mjs';
import {TRIES} from '../src/bots.js';

const dir = new URL('./game/', import.meta.url);
const base = JSON.parse(fs.readFileSync(new URL('./out/report.json', import.meta.url), 'utf8'));
const TIER = ['Normal', 'Hard', 'Super Hard'];
// which elements each level gets (L = Locked, R = Restricted), and the challenge it is built around
export const PLAN = {
  25: {add: ['L'], intro: 'L', strip: true, note: 'Giới thiệu Locked Container: 1 container đóng băng, số đếm 2. Bên trong có buddy cuối của một màu, nên phải hoàn thành 2 squad khác trước rồi mới gom được màu đó.'},
  26: {add: ['L'], note: 'Locked giữ buddy cần cho squad; sàn 7 ô, phải chọn squad nào làm trước để phá băng mà không kẹt sàn.'},
  27: {add: ['L'], note: 'Locked kết hợp House: squad mở nhà cũng làm giảm số đếm băng.'},
  28: {add: ['L', 'L'], note: '2 Locked với số đếm khác nhau trên sàn 6 ô: phá băng theo thứ tự.'},
  29: {add: ['L'], note: 'Rất khó: Locked chứa buddy ẩn, cùng 3 House; phải đếm squad để biết khi nào băng vỡ.'},
  30: {add: ['R'], intro: 'R', emptyR: true, note: 'Giới thiệu Restricted Container: 1 container chặn đúng màu mà người chơi muốn xếp vào, phải đưa màu đó sang container khác.'},
  31: {add: ['R', 'L'], pairs: true, note: 'Restricted chặn một màu trong level có House: đường ngắn nhất bị chặn.'},
  32: {add: ['R', 'L'], note: 'Lần đầu có cả 2: Restricted đổi đường đi của một màu, Locked giữ lại buddy cần cho squad.'},
  33: {add: ['R', 'R'], note: '2 Restricted chặn 2 màu khác nhau: phải tính trước container nào nhận màu nào.'},
  34: {add: ['L'], note: 'Khó: Locked thêm vào level 4 House, sàn 6 ô.'},
  35: {add: ['R', 'L'], note: 'Restricted + Locked trên sàn 10 ô, nhiều buddy ẩn.'},
  36: {add: ['L', 'R'], note: 'Locked + Restricted cùng 3 House.'},
  37: {add: ['R', 'L'], note: 'Restricted + Locked, sàn 7 ô có 4 chỗ trống.'},
  38: {add: ['L', 'L', 'R'], pairs: true, note: '10 màu: 2 Locked và Restricted.'},
  39: {add: ['L', 'R'], note: 'Rất khó: 6 House, thêm Locked và Restricted.'},
  40: {add: ['L', 'R', 'L'], pairs: true, note: 'Level cuối: 2 Locked và 1 Restricted, dùng hết các element.'}
};

const colorsOf = lv => [...new Set(lv.containers.flatMap(k => k.pets))];
// moves of the solver's path that put color c into container i
function usesInto(lv, path, i, c) {
  const G = geometry(lv); let st = newGame(lv), n = 0;
  for (const m of path) {
    const col = m.t === 'in' ? m.col : st.c[m.a].s[st.c[m.a].s.length - 1];
    if ((m.t === 'cc' || m.t === 'in') && m.b === i && col === c) n++;
    st = apply(G, st, m).st;
  }
  return n;
}
function candidates(lv, kind, intro) {
  const out = [];
  lv.containers.forEach((k, i) => {
    if (lockOf(k) || banOf(k) >= 0) return;
    if (kind === 'L') {
      if (k.pets.length < 2) return;
      const conv = curtainOf(k) >= 0; // a House may become a Locked Container instead
      if (conv && intro) return;
      for (const n of intro ? [2] : [2, 3, 4, 5]) out.push({kind, i, n, ...(conv ? {fromHouse: curtainOf(k)} : {})});
    } else for (const c of colorsOf(lv)) if (!k.pets.includes(c)) out.push({kind, i, c});
  });
  return out;
}
function applyCand(lv0, c) {
  const lv = JSON.parse(JSON.stringify(lv0)), k = lv.containers[c.i];
  if (c.kind === 'L') { setCurtain(k, -1); setLock(k, c.n); } else setBan(k, c.c);
  return lv;
}
const tierOf = w => TIERS.slice().sort((a, b) => bandMiss(a, w) - bandMiss(b, w))[0];
const ti = t => TIERS.indexOf(t);

const [from = 25, to = 40] = process.argv.slice(2).map(Number);
const res = [];
for (let n = from; n <= to; n++) {
  const plan = PLAN[n]; if (!plan) continue;
  const file = `Level${String(n).padStart(3, '0')}.json`;
  let lv = normalize(JSON.parse(fs.readFileSync(new URL(file, dir), 'utf8')));
  const b0 = base.find(e => e.n === n), label = TIER[lv.difficulty] || 'Normal';
  let note = '';
  if (plan.emptyR) {
    const opts = [];
    lv.containers.forEach((k, i) => {
      if (!k.pets.length || k.pets.length === CAP || curtainOf(k) >= 0) return;
      const room = lv.containers.reduce((n, o, j) => n + (j === i || curtainOf(o) >= 0 ? 0 : CAP - o.pets.length), 0);
      if (room >= k.pets.length) opts.push(i);
    });
    const G0 = geometry(lv), sol = solve(G0, newGame(lv), 300000);
    let bestE = null;
    for (const i of opts) {
      const v = JSON.parse(JSON.stringify(lv)), k = v.containers[i], move = k.pets.slice();
      k.pets = []; k.hidden = [];
      for (const p of move) { const o = v.containers.find((o, j) => j !== i && curtainOf(o) < 0 && o.pets.length < CAP); o.pets.unshift(p); o.hidden.unshift(1); }
      if (check(v).some(x => x.lvl === 'bad')) continue;
      const sv = solve(geometry(v), newGame(v), 300000); if (!sv.ok) continue;
      for (const c of colorsOf(v)) { const u = usesInto(v, sv.path, i, c); if (!bestE || u > bestE.u) bestE = {v, i, c, u}; }
    }
    if (bestE) { lv = bestE.v; note = `Container #${bestE.i} để trống và mang biển cấm. `; plan.only = {i: bestE.i}; }
  }
  if (plan.strip) { lv.containers.forEach(k => setCurtain(k, -1)); note = 'Bỏ House để level giới thiệu chỉ có 1 element mới. '; }
  const ref = playtest(lv, TRIES, 300000); // the level before the new elements (after strip)
  const lo = Math.min(ti(b0.botTier), ti(tierOf(ref.w))), hi = plan.intro ? ti('Normal') : Math.max(ti(label), ti(b0.botTier));
  let cur = {lv, t: ref};
  const steps = [];
  for (const kind of plan.add) {
    const G0 = geometry(cur.lv), sol0 = solve(G0, newGame(cur.lv), 300000);
    let cands = candidates(cur.lv, kind, plan.intro === kind).filter(c => !plan.only || c.i === plan.only.i).map(c => ({c, lv: applyCand(cur.lv, c)}))
      .filter(x => !check(x.lv).some(i => i.lvl === 'bad'));
    if (kind === 'R' && sol0.ok) { // prefer blocking a move the solver wanted
      cands.forEach(x => { x.uses = usesInto(cur.lv, sol0.path, x.c.i, x.c.c); });
      if (plan.intro === 'R') {
        // the sign must stop a move the player sees at once: at the start, the only stack for that color is into this container
        const st0 = newGame(cur.lv);
        const stackInto = (i, c) => { const k = st0.c[i]; return k.s.length > 0 && k.s.length < CAP && k.s[k.s.length - 1] === c && !k.h[k.s.length - 1] && st0.c.some((o, j) => j !== i && o.s.length && o.s[o.s.length - 1] === c && !o.h[o.s.length - 1]); };
        const firm = cands.filter(x => stackInto(x.c.i, x.c.c));
        if (firm.length) cands = firm;

      } else {
        const used = cands.filter(x => x.uses > 0);
        if (used.length) cands = used;
        if (plan.pairs) { // the same color blocked at two containers: it has fewer places to go
          const byC = new Map(); for (const x of cands) { if (!byC.has(x.c.c)) byC.set(x.c.c, []); byC.get(x.c.c).push(x); }
          const pairs = [];
          for (const [c, xs] of byC) { xs.sort((a, b) => b.uses - a.uses); const top4 = xs.slice(0, 4);
            for (let a = 0; a < top4.length; a++) for (let b = a + 1; b < top4.length; b++) {
              const pc = {kind: 'R', i: top4[a].c.i, c, j: top4[b].c.i}, lv2 = applyCand(top4[a].lv, {kind: 'R', i: top4[b].c.i, c});
              if (!check(lv2).some(i => i.lvl === 'bad')) pairs.push({c: pc, lv: lv2, uses: top4[a].uses + top4[b].uses});
            } }
          cands = cands.concat(pairs);
        }
      }
    }
    const quick = [];
    for (const x of cands) { const t = playtest(x.lv, QUICK, 200000); if (t.solvable) quick.push({...x, t}); }
    quick.sort((a, b) => b.t.D - a.t.D);
    // full playtest of the best few. Keep the tier for a player who plays well (Skilled and Expert win rates stay in the
    // level's band); the element should make careless play lose more often (D rises).
    let best = null;
    const floor = {Normal: [0.8, 0.95], Hard: [0.2, 0.8], 'Super Hard': [0, 0.3]}[label];
    const strongOk = w => plan.intro ? w.skilled >= 0.9 && w.expert >= 0.95
      : w.skilled >= Math.min(floor[0], b0.w.skilled - 0.05) && w.expert >= Math.min(floor[1], b0.w.expert - 0.1);
    const pool = (plan.intro === 'R' ? quick : quick.filter(x => strongOk(x.t.w) || x.t.w.expert >= 0.9)).slice(0, 10);
    for (const x of pool) {
      const t = playtest(x.lv, TRIES, 300000);
      if (!t.solvable) continue;
      const dD = t.D - cur.t.D, ok = strongOk(t.w) && dD >= (plan.intro === kind ? 0 : 2);
      const target = plan.intro ? 6 : 10; // a clear but not crushing rise per element
      const sc = (ok ? 1000 : 0) - Math.abs(dD - target) - (x.c.fromHouse !== undefined ? 2 : 0);
      if (!best || sc > best.sc) best = {...x, t, sc, ok, dD};
    }
    if (!best) { console.log(n, kind, 'no candidate'); break; }
    steps.push({...best.c, dD: best.dD, ok: best.ok, ...(best.uses !== undefined ? {uses: best.uses} : {})});
    cur = {lv: best.lv, t: best.t};
    console.log(n, kind, JSON.stringify(best.c), 'D', best.t.D, 'dD', best.dD, 'base', b0.D, 'tier', tierOf(best.t.w), best.ok ? 'ok' : 'MISS', Object.values(best.t.w).map(v => Math.round(v * 100)).join('/'));
  }
  res.push({n, name: lv.name, label, botTier: tierOf(cur.t.w), base: {D: b0.D, w: b0.w, botTier: b0.botTier}, ref: {D: ref.D, w: ref.w}, steps, test: cur.t, level: cur.lv, challenge: note + plan.note});
  fs.writeFileSync(new URL(`./out/elements_${from}_${to}.json`, import.meta.url), JSON.stringify(res));
}
