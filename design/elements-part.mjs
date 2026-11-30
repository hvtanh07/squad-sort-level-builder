// node design/elements-part.mjs — turns design/out/elements_*.json into a part file for merge.mjs and writes the
// changed game files to design/game-elements/ (same format as the game's files).
import fs from 'fs';
import {serialize, colorName} from '../src/format.js';
import {bandMiss} from './lib.mjs';
const out = new URL('./out/', import.meta.url), dst = new URL('./game-elements/', import.meta.url);
fs.mkdirSync(dst, {recursive: true});
// newer runs win for the same level
const files = fs.readdirSync(out).filter(f => /^elements_\d+_\d+\.json$/.test(f)).sort((a, b) => fs.statSync(new URL(a, out)).mtimeMs - fs.statSync(new URL(b, out)).mtimeMs);
const byN = new Map(); for (const f of files) for (const e of JSON.parse(fs.readFileSync(new URL(f, out), 'utf8'))) byN.set(e.n, e);
const all = [...byN.values()];
const INTRO = {
  25: 'Giới thiệu Locked Container. Bỏ 5 House để level chỉ có 1 element mới. Container #5 đóng băng (số đếm 2) và giữ 2 Blue, 2 Orange: phải hoàn thành 2 squad màu khác trước thì mới gom được Blue và Orange.',
  30: 'Giới thiệu Restricted Container. Dồn 3 buddy của container #5 vào chỗ trống của các container khác, để #5 là container trống duy nhất và mang biển cấm Pink: Pink không vào được, các màu khác vào được.'
};
const VN = {Easy: 'Dễ', Normal: 'Thường', Hard: 'Khó', 'Super Hard': 'Rất khó'};
const stepText = s => s.kind === 'L' ? `container #${s.i} đóng băng, số đếm ${s.n}${s.fromHouse !== undefined ? ' (trước là House)' : ''}` : `container #${s.i} chặn ${colorName(s.c)}`;
const part = [];
for (const e of all.sort((a, b) => a.n - b.n)) {
  fs.writeFileSync(new URL(e.name + '.json', dst), serialize(e.level));
  const els = e.steps.filter(s => s.kind).map(stepText).join('; ');
  const flat = e.steps.filter(s => s.kind && s.dD !== undefined && s.dD <= 0).map(stepText);
  const challenge = (INTRO[e.n] ? INTRO[e.n] + ' ' : '') + (INTRO[e.n] ? '' : 'Thêm: ' + els + '. ') + `Bot: D ${e.base.D} → ${e.test.D}.` + (flat.length ? ` Bot không đo được khó hơn ở: ${flat.join('; ')}.` : '');
  part.push({n: e.n, tier: e.label, fit: e.botTier, challenge, seed: 0, miss: bandMiss(e.label, e.test.w), test: e.test, level: e.level, source: 'game+elements', steps: e.steps, base: e.base, ref: e.ref});
}
fs.writeFileSync(new URL('part_zelements.json', out), JSON.stringify(part));
console.log(part.length, 'levels');
