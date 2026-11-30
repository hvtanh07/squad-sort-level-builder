// Draws a level (design) or a game state (play test) as SVG. Grid unit = 1 cell, y grows downward like the level file.
import {CAP, colorHex, colorName, doorOf, lockOf, banOf} from './format.js';

export const SLOT = 0.5, TUBE = CAP * SLOT + 0.2, TW = 0.78;
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

// Rectangle of the tube of container k, and the center of slot j (0 = far end).
export function tubeRect(k) {
  return k.side === 0 ? {x: k.x - TW / 2, y: k.y + 0.5 - TUBE, w: TW, h: TUBE} : {x: k.x - TW / 2, y: k.y - 0.5, w: TW, h: TUBE};
}
export function slotPos(k, j) {
  return k.side === 0 ? {x: k.x, y: k.y + 0.5 - TUBE + 0.1 + (j + 0.5) * SLOT} : {x: k.x, y: k.y - 0.5 + TUBE - 0.1 - (j + 0.5) * SLOT};
}
export function bounds(lv, pad = 0.6) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const [x, y] of lv.waitingCells) { add(x - .5, y - .5); add(x + .5, y + .5); }
  for (const k of lv.containers) { const r = tubeRect(k); add(r.x, r.y); add(r.x + r.w, r.y + r.h); }
  if (x0 > x1) { x0 = -3; x1 = 3; y0 = -3; y1 = 3; }
  return {x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad};
}

function buddy(x, y, col, o = {}) {
  const s = SLOT * 0.86, hx = x - s / 2, hy = y - s / 2;
  if (o.unknown) return `<g class="bd unk"><rect x="${hx}" y="${hy}" width="${s}" height="${s}" rx=".1" fill="var(--stone)"/><text x="${x}" y="${y + .01}" class="q">?</text></g>`;
  const fill = colorHex(col);
  let g = `<g class="bd${o.hidden ? ' hid' : ''}"><rect x="${hx}" y="${hy}" width="${s}" height="${s}" rx=".1" fill="${fill}"/>`;
  g += `<rect x="${hx + .04}" y="${hy + .03}" width="${s - .08}" height="${s * .32}" rx=".07" fill="#fff" opacity=".22"/>`;
  if (o.awake) g += `<circle cx="${x - .08}" cy="${y - .02}" r=".045" fill="#fff"/><circle cx="${x + .08}" cy="${y - .02}" r=".045" fill="#fff"/><circle cx="${x - .075}" cy="${y - .015}" r=".022" fill="#18203A"/><circle cx="${x + .085}" cy="${y - .015}" r=".022" fill="#18203A"/>`;
  if (o.hidden) g += `<rect x="${hx}" y="${hy}" width="${s}" height="${s}" rx=".1" class="hidmark"/><text x="${x}" y="${y + .01}" class="q sm">?</text>`;
  if (o.label) g += `<text x="${x}" y="${y + .16}" class="cn">${esc(o.label)}</text>`;
  return g + '</g>';
}

// opts: {mode: 'edit'|'play', st (play state), sel: {k}|{col}, showHidden, selK (design selection), grid, lift}
export function draw(lv, opts = {}) {
  const play = opts.mode === 'play', st = opts.st, out = [];
  const B = bounds(lv, play ? 0.5 : 2.2);
  if (!play) {
    const gx0 = Math.floor(B.x), gx1 = Math.ceil(B.x + B.w), gy0 = Math.floor(B.y), gy1 = Math.ceil(B.y + B.h);
    out.push('<g class="grid">');
    for (let x = gx0; x <= gx1; x++) for (let y = gy0; y <= gy1; y++) out.push(`<rect class="gc" data-cell="${x},${y}" x="${x - .5}" y="${y - .5}" width="1" height="1"/>`);
    out.push(`<line class="axis" x1="0" y1="${gy0 - .5}" x2="0" y2="${gy1 + .5}"/><line class="axis" x1="${gx0 - .5}" y1="0" x2="${gx1 + .5}" y2="0"/>`);
    out.push('</g>');
  }
  // floor
  out.push('<g class="floor">');
  lv.waitingCells.forEach(([x, y], i) => {
    const on = play && opts.sel && opts.sel.col !== undefined && st && st.f[i] === opts.sel.col;
    out.push(`<rect class="tile${on ? ' on' : ''}" data-tile="${i}" data-cell="${x},${y}" x="${x - .46}" y="${y - .46}" width=".92" height=".92" rx=".12"/>`);
  });
  for (const h of lv.holes || []) if (Array.isArray(h)) out.push(`<rect class="hole" x="${h[0] - .4}" y="${h[1] - .4}" width=".8" height=".8" rx=".1"/>`);
  if (play && st) st.f.forEach((c, i) => { if (c !== null) { const [x, y] = lv.waitingCells[i]; out.push(`<g data-tile="${i}" class="fb">${buddy(x, y, c, {awake: true})}</g>`); } });
  out.push('</g>');
  // containers
  lv.containers.forEach((k, i) => {
    const r = tubeRect(k), S = play ? st.c[i] : null;
    if (play && S.gone) { out.push(`<g class="ct gone" data-k="${i}"><rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx=".2" class="ghost"/></g>`); return; }
    const house = play ? S.cur : (k.features || []).find(f => f.type === 'CurtainFeatureData')?.UnlockColorIndex ?? -1;
    const cls = ['ct', k.side ? 'bottom' : 'top'];
    if (!play && opts.selK === i) cls.push('sel');
    if (play && opts.sel && opts.sel.k === i) cls.push('sel');
    if (play && opts.shake === i) cls.push('shake');
    if (play && opts.hint && opts.hint.includes(i)) cls.push('hint');
    out.push(`<g class="${cls.join(' ')}" data-k="${i}">`);
    out.push(`<rect class="tube" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx=".2"/>`);
    const [dx, dy] = doorOf(k), oy = k.side === 0 ? r.y + r.h : r.y;
    out.push(`<line class="mouth" x1="${r.x + .08}" y1="${oy}" x2="${r.x + r.w - .08}" y2="${oy}"/>`);
    const pets = play ? S.s : k.pets, hid = play ? S.h : k.hidden.map(Boolean);
    const n = pets.length;
    let lift = 0;
    if (play && opts.sel && opts.sel.k === i) { let g = 0; for (let j = n - 1; j >= 0 && pets[j] === pets[n - 1] && !hid[j]; j--) g++; lift = g; }
    pets.forEach((c, j) => {
      const p = slotPos(k, j), up = lift && j >= n - lift ? (k.side === 0 ? .12 : -.12) : 0;
      const closed = house >= 0, asleep = closed || (play ? S.lock > 0 : false);
      if (play) {
        const unknown = closed || (hid[j] && !opts.showHidden);
        out.push(buddy(p.x, p.y + up, c, {unknown, hidden: !unknown && hid[j], awake: !asleep && j === n - 1}));
      } else out.push(buddy(p.x, p.y, c, {hidden: hid[j], awake: j === n - 1 && !closed, label: opts.showNums ? String(c) : ''}));
    });
    if (house >= 0) {
      const hx = r.x - .05, hw = r.w + .1;
      out.push(`<g class="house${play ? '' : ' see'}"><rect x="${hx}" y="${r.y - .02}" width="${hw}" height="${r.h + .04}" rx=".22" fill="${colorHex(house)}"/>`);
      const ry = k.side === 0 ? r.y + .35 : r.y + r.h - .35;
      out.push(`<rect x="${k.x - .2}" y="${ry - .22}" width=".4" height=".44" rx=".08" class="door"/><text x="${k.x}" y="${ry}" class="hl">${esc(colorName(house).replace('Color ', '#'))}</text></g>`);
    }
    const lock = play ? S.lock : lockOf(k), ban = play ? S.ban : banOf(k);
    if (lock > 0) {
      const bx = k.x + r.w / 2 - .02, by = k.side === 0 ? r.y + .04 : r.y + r.h - .04;
      out.push(`<g class="ice${play ? '' : ' see'}"><rect x="${r.x - .04}" y="${r.y - .02}" width="${r.w + .08}" height="${r.h + .04}" rx=".22"/><path d="M${r.x + .12} ${r.y + .5} l.18 .25 l-.1 .3 M${r.x + r.w - .12} ${r.y + r.h - .6} l-.2 .2 l.06 .28" class="crk"/>`);
      out.push(`<circle cx="${bx}" cy="${by}" r=".2" class="cnt"/><text x="${bx}" y="${by + .005}" class="cntt">${lock}</text></g>`);
    }
    if (ban >= 0) {
      const sy = k.side === 0 ? r.y + r.h + .02 : r.y - .02;
      out.push(`<g class="ban"><circle cx="${k.x}" cy="${sy}" r=".2" fill="${colorHex(ban)}"/><circle cx="${k.x}" cy="${sy}" r=".2" class="ring"/><line x1="${k.x - .14}" y1="${sy + .14}" x2="${k.x + .14}" y2="${sy - .14}" class="slash"/></g>`);
    }
    if (!play && opts.showIds) out.push(`<text class="kid" x="${k.x}" y="${k.side === 0 ? r.y - .18 : r.y + r.h + .22}">#${i}</text>`);
    out.push('</g>');
  });
  return {svg: out.join(''), box: B};
}
