// node design/run.mjs [from] [to] [maxSeeds] — builds levels from design/levels40.mjs, playtests them and
// writes design/out/part_<from>_<to>.json. node design/merge.mjs joins the parts.
import fs from 'fs';
import {LEVELS} from './levels40.mjs';
import {build, playtest, bandMiss, QUICK} from './lib.mjs';
import {TRIES} from '../src/bots.js';
const [from = 1, to = 40, maxSeeds = 60] = process.argv.slice(2).map(Number);
const out = [];
for (const spec of LEVELS.filter(s => s.n >= from && s.n <= to)) {
  let best = null, t0 = Date.now();
  for (let seed = 1; seed <= (spec.fixed ? 1 : maxSeeds); seed++) {
    let lv; try { lv = build(spec, seed); } catch (e) { console.log(spec.n, e.message); break; }
    const q = playtest(lv, QUICK, 60000);
    if (!q.solvable) continue;
    const qm = bandMiss(spec.tier, q.w);
    if (qm > 0.25 && best) continue;
    const f = qm <= 0.12 || !best ? playtest(lv, TRIES) : q;
    const m = bandMiss(spec.tier, f.w);
    if (!best || m < best.miss) best = {seed, lv, test: f, miss: m};
    if (best.miss === 0) break;
  }
  if (!best) { console.log(spec.n, 'NO LEVEL'); continue; }
  const w = best.test.w;
  console.log(`L${spec.n} ${spec.tier} seed ${best.seed} miss ${best.miss.toFixed(2)} D ${best.test.D} ` + Object.keys(w).map(k => k + ' ' + Math.round(w[k] * 100)).join(' ') + ` sol ${best.test.solution} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  out.push({n: spec.n, tier: spec.tier, challenge: spec.challenge, seed: best.seed, miss: best.miss, test: best.test, level: best.lv});
}
fs.mkdirSync(new URL('./out/', import.meta.url), {recursive: true});
fs.writeFileSync(new URL(`./out/part_${from}_${to}.json`, import.meta.url), JSON.stringify(out));
