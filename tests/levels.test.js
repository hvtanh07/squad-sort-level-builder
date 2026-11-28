import {describe, it, expect} from 'vitest';
import BUILT from '../src/data/levels.json';
import SAMPLES from '../src/data/samples.json';
import {normalize, check} from '../src/format.js';
import {geometry, newGame, apply, won} from '../src/engine.js';
import {solve} from '../src/bots.js';

const solves = lv => { const G = geometry(lv), st = newGame(lv), s = solve(G, st, 300000); if (!s.ok) return false; let x = st; for (const m of s.path) x = apply(G, x, m).st; return won(x); };

describe('levels', () => {
  it('has 40 built-in levels named Level001-Level040', () => {
    expect(BUILT.levels.map(e => e.level.name)).toEqual(Array.from({length: 40}, (_, i) => 'Level' + String(i + 1).padStart(3, '0')));
  });
  for (const e of BUILT.levels) it(`${e.level.name} (${e.meta.tier}) has no format error and can be won`, () => {
    const lv = normalize(e.level);
    expect(check(lv).filter(i => i.lvl === 'bad')).toEqual([]);
    expect(solves(lv)).toBe(true);
  });
  for (const l of SAMPLES) it(`sample ${l.name} can be won`, () => expect(solves(normalize(l))).toBe(true));
});
