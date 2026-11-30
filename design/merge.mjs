// node design/merge.mjs — joins design/out/part_*.json (newer parts win) into src/data/levels.json and design/out/report.json
import fs from 'fs';
import {BOTS} from '../src/bots.js';
import {stats} from '../src/format.js';
const dir = new URL('./out/', import.meta.url);
const parts = fs.readdirSync(dir).filter(f => /^part_.*\.json$/.test(f)).map(f => ({f, t: fs.statSync(new URL(f, dir)).mtimeMs})).sort((a, b) => a.t - b.t);
const by = new Map();
for (const {f} of parts) for (const e of JSON.parse(fs.readFileSync(new URL(f, dir)))) by.set(e.n, e);
const all = [...by.values()].sort((a, b) => a.n - b.n);
const levels = all.map(e => ({level: e.level, meta: {tier: e.tier, challenge: e.challenge, ...(e.source ? {source: e.source, botTier: e.fit} : {}), report: {w: e.test.w, D: e.test.D, solution: e.test.solution, tries: '100 / 100 / 60 / 30 games', seed: e.seed}}}));
fs.writeFileSync(new URL('../src/data/levels.json', import.meta.url), JSON.stringify({levels}, null, 1));
const report = all.map(e => ({n: e.n, name: e.level.name, tier: e.tier, difficulty: e.level.difficulty, challenge: e.challenge, ...stats(e.level), solution: e.test.solution, D: e.test.D, miss: e.miss, w: e.test.w, source: e.source || 'designed', botTier: e.fit, ...(e.base ? {baseD: e.base.D, baseW: e.base.w, baseTier: e.base.botTier, steps: e.steps} : {})}));
fs.writeFileSync(new URL('./report.json', dir), JSON.stringify(report, null, 1));
console.log(all.length, 'levels;', all.filter(e => e.miss > 0 && !e.source).map(e => `L${e.n} miss ${e.miss.toFixed(2)}`).join(', ') || 'all in band');
for (const e of report) console.log(`${e.n}\t${e.tier}\tD${e.D}\t` + BOTS.map(b => Math.round(e.w[b.id] * 100)).join('/'));
