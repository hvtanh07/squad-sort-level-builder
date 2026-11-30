// Squad Sort level format (version 3), as in the game's LevelNNN.json files.
// Reading keeps every key; writing gives back the same text as the game file
// (1-space indent, CRLF line ends, floats written as 0.0, no newline at the end).

export const CAP = 4; // every container holds up to 4 buddies (GDD 1.2)
export const CURTAIN = 'CurtainFeatureData';
// Locked Container and Restricted Container (GDD, 30 Nov 2026). No game file has them yet, so these names are a guess:
// change them here only. Locked: {type: LOCKED, [LOCK_FIELD]: counter}. Restricted: {type: RESTRICTED, [BAN_FIELD]: color}.
export const LOCKED = 'LockedFeatureData', LOCK_FIELD = 'Count';
export const RESTRICTED = 'RestrictedFeatureData', BAN_FIELD = 'BlockColorIndex';
export const SIDE = {TOP: 0, BOTTOM: 1};

// Buddy colors. 0-7 follow the GDD color list (3.2); 8-11 are seen in the level files but have no name in the GDD yet.
export const PALETTE = [
  {name: 'Red', hex: '#E3263F'}, {name: 'Blue', hex: '#2F6BEA'}, {name: 'Green', hex: '#3FBF2A'}, {name: 'Yellow', hex: '#F5C21A'},
  {name: 'Pink', hex: '#F472B6'}, {name: 'Orange', hex: '#F2780F'}, {name: 'Purple', hex: '#8A3FE0'}, {name: 'Cyan', hex: '#22B8D1'},
  {name: 'Color 8', hex: '#8B5A2B'}, {name: 'Color 9', hex: '#9BCB3C'}, {name: 'Color 10', hex: '#1E2A78'}, {name: 'Color 11', hex: '#E8E8EE'}
];
export const colorHex = c => (PALETTE[c] || {hex: '#999'}).hex;
export const colorName = c => (PALETTE[c] || {name: 'Color ' + c}).name;
export const DIFF_NAME = ['Normal', 'Hard', 'Super Hard'];

const LEVEL_KEYS = ['name', 'levelId', 'difficulty', 'levelDuration', 'version', 'waitingCells', 'holes', 'containers'];
const CONT_KEYS = ['side', 'cell', 'x', 'y', 'offset', 'offsetSide', 'pets', 'hidden', 'keyColors', 'keyColorIndex', 'keyPetIndex', 'features'];
const FLOATS = new Set(['levelDuration', 'offset', 'offsetSide']);

export function makeContainer(o = {}) {
  return {side: 0, cell: 0, x: 0, y: 0, offset: 0, offsetSide: 0, pets: [], hidden: [], keyColors: [], keyColorIndex: -1, keyPetIndex: -1, features: [], ...o};
}
export function makeLevel(o = {}) {
  return {name: 'Level001', levelId: 'c0001', difficulty: 0, levelDuration: 0, version: 3, waitingCells: [], holes: [], containers: [], ...o};
}

const order = (o, keys) => { const r = {}; for (const k of keys) if (k in o) r[k] = o[k]; for (const k in o) if (!(k in r)) r[k] = o[k]; return r; };

// Fill missing keys and fix array lengths; keeps unknown keys.
export function normalize(raw) {
  const lv = order({...makeLevel(), ...raw}, LEVEL_KEYS);
  lv.waitingCells = (lv.waitingCells || []).map(p => [p[0] | 0, p[1] | 0]);
  lv.holes = (lv.holes || []).map(p => Array.isArray(p) ? [p[0] | 0, p[1] | 0] : p);
  lv.containers = (lv.containers || []).map(c => {
    const k = order({...makeContainer(), ...c}, CONT_KEYS);
    k.pets = (k.pets || []).map(v => v | 0);
    const h = k.hidden || [];
    k.hidden = k.pets.map((_, i) => h[i] ? 1 : 0);
    k.features = (k.features || []).map(f => ({...f}));
    return k;
  });
  return lv;
}

export function curtainOf(k) { const f = (k.features || []).find(f => f.type === CURTAIN); return f ? f.UnlockColorIndex : -1; }
export function setCurtain(k, color) {
  k.features = (k.features || []).filter(f => f.type !== CURTAIN);
  if (color >= 0) k.features.push({type: CURTAIN, UnlockColorIndex: color});
}
const featVal = (k, type, field, none) => { const f = (k.features || []).find(f => f.type === type); return f ? f[field] : none; };
const setFeat = (k, type, field, v, on) => { k.features = (k.features || []).filter(f => f.type !== type); if (on) k.features.push({type, [field]: v}); };
export const lockOf = k => featVal(k, LOCKED, LOCK_FIELD, 0);
export const setLock = (k, n) => setFeat(k, LOCKED, LOCK_FIELD, n, n > 0);
export const banOf = k => featVal(k, RESTRICTED, BAN_FIELD, -1);
export const setBan = (k, c) => setFeat(k, RESTRICTED, BAN_FIELD, c, c >= 0);
// The floor tile in front of a container's opening: top containers open down (+y), bottom ones open up (-y).
export const doorOf = k => [k.x, k.y + (k.side === SIDE.TOP ? 1 : -1)];

export function serialize(lv) {
  let s = JSON.stringify(normalize(lv), null, 1);
  s = s.replace(/^(\s*"(levelDuration|offset|offsetSide)": )(-?\d+)(,?)$/gm, '$1$3.0$4');
  return s.replace(/\n/g, '\r\n');
}
// Tool file: the game levels plus designer notes (kept out of the game JSON).
export function parseAny(text) {
  const t = text.trim();
  if (!t) return [];
  let v;
  try { v = JSON.parse(t); } catch (e) {
    // several level objects pasted one after another
    const parts = t.split(/}\s*(?=\{)/).map((p, i, a) => i < a.length - 1 ? p + '}' : p);
    v = parts.map(p => JSON.parse(p));
  }
  if (Array.isArray(v)) return v.flatMap(x => x.levels ? x.levels : [x]);
  if (v.levels) return v.levels;
  return [v];
}

// Problems in a level. Each: {lvl: 'bad'|'warn', msg, k (container index or undefined)}
export function check(lv) {
  const out = [], cells = new Set(lv.waitingCells.map(p => p + '')), seen = new Map(), count = new Map();
  if (!lv.waitingCells.length) out.push({lvl: 'bad', msg: 'No Center Floor tiles (waitingCells).'});
  lv.containers.forEach((k, i) => {
    const pos = k.x + ',' + k.y;
    if (cells.has(pos)) out.push({lvl: 'bad', msg: `Container #${i} stands on a floor tile (${pos}).`, k: i});
    if (seen.has(pos)) out.push({lvl: 'bad', msg: `Containers #${seen.get(pos)} and #${i} share the cell ${pos}.`, k: i});
    seen.set(pos, i);
    if (!cells.has(doorOf(k) + '')) out.push({lvl: 'bad', msg: `Container #${i} opens onto ${doorOf(k)}, which is not a floor tile.`, k: i});
    if (k.pets.length > CAP) out.push({lvl: 'bad', msg: `Container #${i} has ${k.pets.length} buddies (max ${CAP}).`, k: i});
    const cur = curtainOf(k);
    if (cur < 0 && k.pets.length && k.hidden[k.pets.length - 1]) out.push({lvl: 'warn', msg: `Container #${i}: the front buddy is hidden; it shows at once.`, k: i});
    if (cur >= 0 && k.pets.includes(cur)) out.push({lvl: 'bad', msg: `House #${i} (${colorName(cur)}) holds its own color, so it can never open (GDD 1.4).`, k: i});
    if (k.pets.length === CAP && k.pets.every(p => p === k.pets[0])) out.push({lvl: 'warn', msg: `Container #${i} starts as a full squad.`, k: i});
    for (const p of k.pets) count.set(p, (count.get(p) || 0) + 1);
  });
  for (const [c, n] of [...count].sort((a, b) => a[0] - b[0])) if (n % CAP) out.push({lvl: 'bad', msg: `${colorName(c)} (${c}) has ${n} buddies, not a multiple of ${CAP}.`});
  // houses that wait on each other
  const houses = lv.containers.map((k, i) => ({i, c: curtainOf(k)})).filter(h => h.c >= 0);
  for (const h of houses) {
    const open = lv.containers.filter(k => curtainOf(k) < 0).reduce((n, k) => n + k.pets.filter(p => p === h.c).length, 0);
    const total = count.get(h.c) || 0;
    if (!total) out.push({lvl: 'bad', msg: `House #${h.i} opens on ${colorName(h.c)}, but the level has no ${colorName(h.c)} buddies.`, k: h.i});
    else if (open === 0) out.push({lvl: 'warn', msg: `House #${h.i}: every ${colorName(h.c)} buddy starts inside a closed house. Check that another house opens first.`, k: h.i});
  }
  // Locked and Restricted Containers (GDD rules)
  const locks = lv.containers.map((k, i) => ({i, n: lockOf(k)})).filter(l => l.n > 0);
  for (const l of locks) {
    const k = lv.containers[l.i];
    if (curtainOf(k) >= 0) out.push({lvl: 'bad', msg: `Container #${l.i} is both a House and a Locked Container.`, k: l.i});
    // squads that can clear while this one is still frozen: colors with no buddy in a container frozen at least as long
    const frozen = new Set(); for (const o of locks) if (o.n >= l.n) for (const p of lv.containers[o.i].pets) frozen.add(p);
    const free = [...count.keys()].filter(c => !frozen.has(c)).reduce((n, c) => n + Math.floor(count.get(c) / CAP), 0);
    if (l.n > free) out.push({lvl: 'bad', msg: `Locked #${l.i}: counter ${l.n} is higher than the ${free} squads that can clear without the frozen buddies.`, k: l.i});
  }
  lv.containers.forEach((k, i) => {
    const b = banOf(k); if (b < 0) return;
    if (k.pets.includes(b)) out.push({lvl: 'bad', msg: `Restricted #${i} blocks ${colorName(b)} but holds ${colorName(b)} at the start.`, k: i});
    if (!count.has(b)) out.push({lvl: 'warn', msg: `Restricted #${i} blocks ${colorName(b)}, which is not in the level.`, k: i});
  });
  for (const c of count.keys()) if (lv.containers.every(k => banOf(k) === c)) out.push({lvl: 'bad', msg: `${colorName(c)} has no container it may enter.`});
  const pets = lv.containers.reduce((n, k) => n + k.pets.length, 0);
  if (pets > lv.containers.length * CAP) out.push({lvl: 'bad', msg: 'More buddies than container spaces.'});
  return out;
}

export function stats(lv) {
  const colors = new Set(), n = {pets: 0, hidden: 0, houses: 0, space: 0, locked: 0, restricted: 0};
  for (const k of lv.containers) {
    k.pets.forEach((p, i) => { colors.add(p); n.pets++; if (k.hidden[i]) n.hidden++; });
    if (curtainOf(k) >= 0) n.houses++;
    if (lockOf(k) > 0) n.locked++;
    if (banOf(k) >= 0) n.restricted++;
    n.space += CAP - k.pets.length;
  }
  return {...n, colors: colors.size, containers: lv.containers.length, floor: lv.waitingCells.length};
}

// --- tiny zip writer (stored, no compression) for "download all levels" ---
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
export function zip(files) {
  const enc = new TextEncoder(), parts = [], dir = []; let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(8, 0, true); h.setUint32(14, crc, true);
    h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
    parts.push(new Uint8Array(h.buffer), name, data);
    const d = new DataView(new ArrayBuffer(46));
    d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); d.setUint16(6, 20, true); d.setUint32(16, crc, true);
    d.setUint32(20, data.length, true); d.setUint32(24, data.length, true); d.setUint16(28, name.length, true); d.setUint32(42, off, true);
    dir.push(new Uint8Array(d.buffer), name);
    off += 30 + name.length + data.length;
  }
  const size = dir.reduce((n, p) => n + p.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...dir, new Uint8Array(e.buffer)], {type: 'application/zip'});
}
