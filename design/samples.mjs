import fs from 'fs';
import {normalize, stats} from '../src/format.js';
import {geometry, newGame} from '../src/engine.js';
import {BOTS, winRate, solve, diffScore} from '../src/bots.js';
const S = JSON.parse(fs.readFileSync(new URL('../src/data/samples.json', import.meta.url)));
const only = process.argv[2];
for (const raw of S) {
  if (only && !raw.name.includes(only)) continue;
  const lv = normalize(raw), G = geometry(lv), st = newGame(lv), t0 = Date.now();
  const sol = solve(G, st);
  const w = {}; for (const b of BOTS) w[b.id] = winRate(G, st, b.id).rate;
  const s = stats(lv);
  console.log(lv.name, 'd' + lv.difficulty, `cont ${s.containers} floor ${s.floor} space ${s.space} hid ${s.hidden} house ${s.houses}`, 'solve', sol.ok ? sol.path.length : 'NO', sol.nodes, BOTS.map(b => b.id + ' ' + Math.round(w[b.id] * 100)).join(' '), 'D', diffScore(w), (Date.now() - t0) + 'ms');
}
