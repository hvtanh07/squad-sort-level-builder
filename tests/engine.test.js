import {describe, it, expect} from 'vitest';
import {normalize, makeLevel, makeContainer, setCurtain} from '../src/format.js';
import {geometry, newGame, moves, apply, won} from '../src/engine.js';

const R = 0, B = 1, G = 2, Y = 3;
function level(conts, cells = [[-1, 0], [0, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) {
  return normalize(makeLevel({waitingCells: cells, containers: conts.map(c => makeContainer(c))}));
}
const go = (lv, st, m) => apply(geometry(lv), st, m);

describe('movement rules (GDD 1.2)', () => {
  it('example 1: 2 red from A, 1 red on the floor, B has 2 spaces → B fills, 1 red stays on the floor', () => {
    const lv = level([{x: -1, y: -1, pets: [B, R, R]}, {x: 1, y: -1, pets: [Y, R]}, {x: 0, y: -1, pets: [G, G, G, R]}]);
    let st = newGame(lv);
    st = go(lv, st, {t: 'out', a: 2}).st; // the single red of container 2 walks out
    expect(st.f.filter(v => v === R).length).toBe(1);
    const o = go(lv, st, {t: 'cc', a: 0, b: 1});
    expect(o.st.c[0].s).toEqual([B]);
    expect(o.st.c[1].s).toEqual([Y, R, R, R]);
    expect(o.st.f.filter(v => v === R).length).toBe(1);
  });
  it('example 2: 3 red at the front of A, B has 1 space with red at its opening → 1 moves, 2 stay', () => {
    const lv = level([{x: -1, y: -1, pets: [B, R, R, R]}, {x: 1, y: -1, pets: [Y, G, R]}]);
    const o = go(lv, newGame(lv), {t: 'cc', a: 0, b: 1});
    expect(o.st.c[0].s).toEqual([B, R, R]);
    expect(o.st.c[1].s).toEqual([Y, G, R, R]);
  });
  it('entry rule: a group enters only an empty container or one with the same color at the opening', () => {
    const lv = level([{x: -1, y: -1, pets: [B, R]}, {x: 1, y: -1, pets: [Y, G]}, {x: 0, y: 2, side: 1, pets: []}]);
    const ms = moves(newGame(lv));
    expect(ms.some(m => m.t === 'cc' && m.a === 0 && m.b === 1)).toBe(false);
    expect(ms.some(m => m.t === 'cc' && m.a === 0 && m.b === 2)).toBe(true);
  });
  it('container to container needs a free floor tile; picks up the same color from the floor', () => {
    const lv = level([{x: -1, y: -1, pets: [B, R]}, {x: 1, y: -1, pets: [R, R]}, {x: 0, y: -1, pets: [Y, R]}], [[-1, 0], [0, 0], [1, 0]]);
    let st = newGame(lv);
    st = go(lv, st, {t: 'out', a: 2}).st;
    const o = go(lv, st, {t: 'cc', a: 0, b: 1});
    expect(o.st.c[1].gone).toBe(true);           // R R + R from A + R from the floor = squad
    expect(o.st.f.every(v => v === null)).toBe(true);
    const full = {...st, f: [Y, Y, B]};
    expect(moves(full).some(m => m.t === 'cc')).toBe(false);
  });
  it('a group walks out only onto free tiles; the rest stays', () => {
    const lv = level([{x: -1, y: -1, pets: [B, R, R, R]}], [[-1, 0], [0, 0]]);
    const o = go(lv, newGame(lv), {t: 'out', a: 0});
    expect(o.st.c[0].s).toEqual([B, R]);
    expect(o.st.f).toEqual([R, R]);
  });
});

describe('elements (GDD 1.4)', () => {
  it('a hidden buddy shows its color when it becomes the front', () => {
    const lv = level([{x: -1, y: -1, pets: [G, B, R], hidden: [1, 1, 0]}]);
    const o = go(lv, newGame(lv), {t: 'out', a: 0});
    expect(o.st.c[0].h).toEqual([true, false]);
    expect(o.ev.some(e => e.e === 'reveal' && e.col === B)).toBe(true);
    expect(moves(newGame(lv)).every(m => m.a === 0 || m.t === 'in')).toBe(true);
  });
  it('a House opens when the squad of its color clears, and cannot be used before', () => {
    const house = makeContainer({x: 1, y: -1, pets: [G, G]}); setCurtain(house, R);
    const lv = normalize(makeLevel({waitingCells: [[-1, 0], [0, 0], [1, 0]], containers: [makeContainer({x: -1, y: -1, pets: [R, R]}), house, makeContainer({x: 0, y: -1, pets: [R, R, G, G]})]}));
    let st = newGame(lv);
    expect(moves(st).some(m => m.b === 1 || m.a === 1)).toBe(false);
    st = go(lv, st, {t: 'out', a: 2}).st;          // G G out
    const o = go(lv, st, {t: 'cc', a: 2, b: 0});   // R R into R R = squad → house opens
    expect(o.ev.map(e => e.e)).toEqual(['move', 'clear', 'open']);
    st = go(lv, o.st, {t: 'in', col: G, b: 1}).st;
    expect(won(st)).toBe(true);
  });
});

describe('Locked and Restricted Containers (GDD 30 Nov 2026)', () => {
  it('a Locked Container cannot be selected or entered until enough squads clear', async () => {
    const {setLock} = await import('../src/format.js');
    const lv = level([{x: -1, y: -1, pets: [R, R, R]}, {x: 1, y: -1, pets: [G, R]}, {x: 0, y: -1, pets: [G, G, G]}]);
    setLock(lv.containers[2], 1);
    let st = newGame(lv);
    expect(moves(st).some(m => m.a === 2 || m.b === 2)).toBe(false);
    const o = go(lv, st, {t: 'cc', a: 1, b: 0}); // red squad clears
    expect(o.ev.map(e => e.e)).toEqual(expect.arrayContaining(['clear', 'crack', 'thaw']));
    expect(o.st.c[2].lock).toBe(0);
    expect(moves(o.st).some(m => m.t === 'cc' && m.a === 1 && m.b === 2)).toBe(true); // green may now join
  });
  it('a Restricted Container never takes its blocked color, but its own group can walk out', async () => {
    const {setBan} = await import('../src/format.js');
    const lv = level([{x: -1, y: -1, pets: [B, R]}, {x: 1, y: -1, pets: []}, {x: 0, y: -1, pets: [Y]}]);
    setBan(lv.containers[1], R);
    const ms = moves(newGame(lv));
    expect(ms.some(m => m.b === 1 && m.a === 0)).toBe(false);
    expect(ms.some(m => m.b === 1 && m.a === 2)).toBe(true);
  });
  it('check: a Restricted Container must not hold its blocked color, a counter must be reachable', async () => {
    const {setBan, setLock, check} = await import('../src/format.js');
    const lv = level([{x: -1, y: -1, pets: [R, R, R, R]}, {x: 1, y: -1, pets: [G, G, G, G]}]);
    setBan(lv.containers[0], R); setLock(lv.containers[1], 2);
    const msgs = check(lv).filter(i => i.lvl === 'bad').map(i => i.msg).join(' ');
    expect(msgs).toMatch(/Restricted #0/); expect(msgs).toMatch(/Locked #1/);
  });
});
