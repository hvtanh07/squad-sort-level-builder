import {describe, it, expect} from 'vitest';
import fs from 'fs';
import {serialize, normalize, check, parseAny, doorOf} from '../src/format.js';

const dir = new URL('./fixtures/', import.meta.url);
const files = fs.readdirSync(dir).filter(f => f.endsWith('.json'));

describe('level format', () => {
  it('has the 12 sample levels', () => expect(files.length).toBe(12));
  for (const f of files) {
    const text = fs.readFileSync(new URL(f, dir), 'utf8');
    it(`${f} goes in and comes out byte for byte`, () => expect(serialize(JSON.parse(text))).toBe(text));
    it(`${f}: every container opens onto a floor tile, no format errors`, () => {
      const lv = normalize(JSON.parse(text)), cells = new Set(lv.waitingCells.map(p => p + ''));
      for (const k of lv.containers) expect(cells.has(doorOf(k) + '')).toBe(true);
      expect(check(lv).filter(i => i.lvl === 'bad')).toEqual([]);
    });
  }
  it('reads several level objects pasted one after another', () => {
    const t = files.slice(0, 3).map(f => fs.readFileSync(new URL(f, dir), 'utf8')).join('\n');
    expect(parseAny(t).map(l => l.name)).toEqual(['Level030', 'Level031', 'Level032']);
  });
});
