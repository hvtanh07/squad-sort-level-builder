// node design/game.mjs — playtests the game's own levels (design/game/) and makes them the built-in levels (then run design/merge.mjs).
import fs from 'fs';
import {normalize, serialize, check, stats} from '../src/format.js';
import {playtest, bandMiss, TIERS, TIER_VN} from './lib.mjs';
import {TRIES, BOTS} from '../src/bots.js';
const dir = new URL('./game/', import.meta.url);
const TIER = ['Normal', 'Hard', 'Super Hard'];
const out = [];
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort()) {
  const text = fs.readFileSync(new URL(f, dir), 'utf8'), lv = normalize(JSON.parse(text));
  const rt = serialize(JSON.parse(text)) === text, iss = check(lv), t = playtest(lv, TRIES, 300000), s = stats(lv);
  console.log(f, 'roundtrip', rt, 'diff', lv.difficulty, 'issues', iss.map(i => i.lvl + ':' + i.msg).join(' | ') || '-', 'solvable', t.solvable, t.solution, 'D', t.D, BOTS.map(b => Math.round((t.w[b.id] ?? 0) * 100)).join('/'), `cont ${s.containers} floor ${s.floor} space ${s.space} hid ${s.hidden} house ${s.houses}`);
  const tier = TIER[lv.difficulty] || 'Normal', fit = TIERS.slice().sort((a, b) => bandMiss(a, t.w) - bandMiss(b, t.w))[0];
  const parts = [`${s.containers} container`, `sàn ${s.floor} ô`, s.space ? `${s.space} chỗ trống` : 'không chỗ trống'];
  if (s.hidden) parts.push(`${s.hidden} buddy ẩn`);
  if (s.houses) parts.push(`${s.houses} House`);
  const challenge = `Level gốc của game (difficulty ${lv.difficulty}): ${parts.join(', ')}. Bot xếp vào mức ${TIER_VN[fit]}.`;
  out.push({n: +f.match(/\d+/)[0], tier, fit, challenge, seed: 0, miss: bandMiss(tier, t.w), test: t, level: lv, source: 'game'});
}
fs.writeFileSync(new URL('./out/part_game.json', import.meta.url), JSON.stringify(out));
