// Generates every asset and data table for Rattle Run:
//   games/rattle/assets/   costumes (SVG) and sounds (WAV)
//   games/rattle/gen/data.js       levels (collision segments, column buckets, objects, hinges, movers,
//                                  terrain tile grid), vehicles, costume numbers
//   games/rattle/gen/costumes.js   the costume list of the main sprite
// Run:  node games/rattle/tools/gen-assets.js [--preview DIR]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEVELS, buildLevel } from './levels.js';
import { MAT } from './builder.js';
import { VEHICLES, TYRES, pickupArt } from './vehicles.js';
import { THEMES, INK, r1, pts, svg, rng, decoArt, objectArt, farLayer, nearLayer, sky } from './art.js';
import { FONT, label, textWidth } from '../../nobe/tools/font.js';
import { buildSfx, SFX_RATE } from '../../nobe/tools/sfx.js';
import { loadPhysics } from './phys-node.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const ASSETS = path.join(root, 'assets');
const GEN = path.join(root, 'gen');
fs.rmSync(ASSETS, { recursive: true, force: true });
fs.mkdirSync(ASSETS, { recursive: true });
fs.mkdirSync(GEN, { recursive: true });
const previewDir = process.argv.includes('--preview') ? process.argv[process.argv.indexOf('--preview') + 1] : null;

const write = (name, data) => fs.writeFileSync(path.join(ASSETS, name), data);
const THEME_IDS = Object.keys(THEMES);
const VEH_IDS = Object.keys(VEHICLES);
const TILE_W = 480;
const TILE_H = 360;
const COLW = 32; // must match physics.js
const COL_MARGIN = 1; // columns hold the segments that overlap them
const VIEW_BOTTOM = -320; // the camera never looks below this
const KILL_Y = -260; // the vehicle is lost below this

// ------------------------------------------------------------------ costumes of the main sprite
const costumes = [];
const costumeNo = {};
function add(name, body, center) {
  const file = `${name.replace(/[^a-z0-9_-]/gi, (c) => `_${c.charCodeAt(0)}`)}.svg`;
  write(file, body);
  costumes.push({ name, file: `assets/${file}`, center });
  costumeNo[name] = costumes.length;
  return costumes.length;
}
// Big transparent costume: switched to before every "go to", so Scratch's sprite fencing never
// clamps a stamp that is partly off the stage.
add('big', svg(2400, 2000, '<rect width="2400" height="2000" fill="#fff" fill-opacity="0"/>'), [1200, 1000]);
add('pen', svg(2, 2, '<rect width="2" height="2" fill="#fff" fill-opacity="0"/>'), [1, 1]);
// HUD font: 5x7 pixel glyphs at 2 px, with a dark outline so they read on any background
for (const ch of Object.keys(FONT)) add(ch, svg(14, 18, label(ch, 1, 1, 2, '#ffffff', 'rgba(20,20,30,0.85)')), [1, 9]);
for (const ch of '0123456789') add(`y${ch}`, svg(14, 18, label(ch, 1, 1, 2, '#ffd23f', 'rgba(20,20,30,0.85)')), [1, 9]);
// big dark digits for the level buttons
for (const ch of '0123456789') add(`d${ch}`, svg(20, 26, label(ch, 1, 1, 3, INK, 'rgba(0,0,0,0)')), [1, 11.5]);

// ------------------------------------------------------------------ UI
function button(w, h, fill, inner, stroke = INK) {
  return svg(w, h, `<rect x="2" y="3" width="${w - 4}" height="${h - 5}" rx="10" fill="${INK}" fill-opacity="0.35"/><rect x="2" y="1" width="${w - 4}" height="${h - 5}" rx="10" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/>${inner}`);
}
const iconRestart = (cx, cy, c = '#ffffff') => `<path d="M${cx + 8},${cy - 5} A9,9 0 1 0 ${cx + 9},${cy + 3}" fill="none" stroke="${c}" stroke-width="3.4" stroke-linecap="round"/><polygon points="${cx + 3},${cy - 7} ${cx + 12},${cy - 9} ${cx + 10},${cy}" fill="${c}"/>`;
const iconMenu = (cx, cy, c = '#ffffff') => [-6, 0, 6].map((d) => `<rect x="${cx - 9}" y="${cy + d - 1.6}" width="18" height="3.2" rx="1.6" fill="${c}"/>`).join('');
add('btn_restart', button(40, 38, '#3a86ff', iconRestart(20, 18)), [20, 19]);
add('btn_menu', button(40, 38, '#6c757d', iconMenu(20, 18)), [20, 19]);
function pedal(text, fill, dark, arrow) {
  const w = 96;
  const h = 84;
  let body = `<rect x="3" y="4" width="${w - 6}" height="${h - 7}" rx="16" fill="${INK}" fill-opacity="0.35"/><rect x="3" y="2" width="${w - 6}" height="${h - 7}" rx="16" fill="${fill}" stroke="${dark}" stroke-width="4"/>`;
  body += `<polygon points="${arrow}" fill="#ffffff" fill-opacity="0.9"/>`;
  body += label(text, (w - textWidth(text, 1.8)) / 2, 58, 1.8, '#ffffff', 'rgba(0,0,0,0.3)');
  return svg(w, h, body);
}
add('pedal_gas', pedal('GAS', '#2ec27e', '#1a7a4c', '38,16 62,30 38,44'), [48, 42]);
add('pedal_back', pedal('BACK', '#e5484d', '#8c2427', '58,16 34,30 58,44'), [48, 42]);
// level select
function levelButton(fill, stroke, extra = '') {
  return svg(76, 56, `<rect x="3" y="5" width="70" height="48" rx="12" fill="${INK}" fill-opacity="0.35"/><rect x="3" y="2" width="70" height="48" rx="12" fill="${fill}" stroke="${stroke}" stroke-width="3"/>${extra}`);
}
add('lv_open', levelButton('#ffffff', INK), [38, 26]);
add('lv_done', levelButton('#8ce99a', INK, `<circle cx="62" cy="12" r="9" fill="#2b8a3e" stroke="${INK}" stroke-width="2"/><polyline points="57,12 61,16 67,8" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`), [38, 26]);
add('lv_lock', levelButton('#adb5bd', '#495057', `<rect x="28" y="21" width="20" height="16" rx="3" fill="#495057"/><path d="M31,21 L31,16 A7,7 0 0 1 45,16 L45,21" fill="none" stroke="#495057" stroke-width="3.5"/>`), [38, 26]);
add('lv_hover', svg(84, 64, `<rect x="3" y="3" width="78" height="56" rx="15" fill="none" stroke="#ffd23f" stroke-width="5"/>`), [42, 30]);
add('panel', svg(460, 70, `<rect x="2" y="2" width="456" height="66" rx="14" fill="${INK}" fill-opacity="0.72" stroke="#ffffff" stroke-opacity="0.5" stroke-width="2"/>`), [230, 35]);
add('pill', svg(220, 30, `<rect x="1" y="1" width="218" height="28" rx="12" fill="${INK}" fill-opacity="0.55"/>`), [0, 15]);
function banner(text, fill, sub) {
  const w = 420;
  const h = sub ? 112 : 84;
  let body = `<rect x="4" y="8" width="${w - 8}" height="${h - 12}" rx="18" fill="${INK}" fill-opacity="0.4"/><rect x="4" y="4" width="${w - 8}" height="${h - 12}" rx="18" fill="${fill}" stroke="${INK}" stroke-width="4"/>`;
  body += label(text, (w - textWidth(text, 5)) / 2, 18, 5, '#ffffff', 'rgba(0,0,0,0.35)');
  if (sub) body += label(sub, (w - textWidth(sub, 1.8)) / 2, 74, 1.8, '#ffffff', 'rgba(0,0,0,0.25)');
  return svg(w, h, body);
}
add('msg_crash', banner('CRASHED!', '#e5484d', 'TAP OR PRESS R TO RETRY'), [210, 56]);
add('msg_clear', banner('CLEAR!', '#2ec27e', 'TAP OR PRESS SPACE: NEXT LEVEL'), [210, 56]);
add('msg_fell', banner('OOPS!', '#f08c00', 'TAP OR PRESS R TO RETRY'), [210, 56]);
add('msg_paused', banner('PAUSED', '#3a86ff', 'P TO PLAY   R RESTART   M MENU'), [210, 56]);
add('msg_done', banner('YOU WIN!', '#ae3ec9', 'ALL 16 CLEARED! TAP FOR THE MENU'), [210, 56]);
add('dust', svg(20, 20, '<circle cx="10" cy="10" r="9" fill="#ffffff" fill-opacity="0.75"/>'), [10, 10]);
add('dust_d', svg(20, 20, '<circle cx="10" cy="10" r="9" fill="#e0c9a6" fill-opacity="0.8"/>'), [10, 10]);
add('spark', svg(6, 6, '<circle cx="3" cy="3" r="3" fill="#ffd23f"/>'), [3, 3]);
add('chip', svg(10, 6, `<rect x="0.5" y="0.5" width="9" height="5" rx="1" fill="#d08c3f" stroke="${INK}" stroke-width="1"/>`), [5, 3]);
add('confetti', svg(6, 6, '<rect width="6" height="6" fill="#ff5d8f"/>'), [3, 3]);
add('shadow', svg(120, 14, '<ellipse cx="60" cy="7" rx="58" ry="6" fill="#000" fill-opacity="0.18"/>'), [60, 7]);

// ------------------------------------------------------------------ vehicles
const vehCos = {};
const tyreCos = {};
const pickup = pickupArt();
for (const [id, T] of Object.entries(TYRES)) {
  const R = Math.ceil(T.r + 4);
  let body;
  if (T.art) body = `<g transform="translate(${R} ${R}) scale(1 -1)">${T.art}</g>`;
  else body = `<g transform="translate(${R} ${R}) scale(${pickup.scale}) translate(-20.68417 -20.68417)">${pickup.tireInner}</g>`;
  tyreCos[id] = add(`tyre_${id}`, svg(R * 2, R * 2, body), [R, R]);
}
// Each vehicle's centre of mass sits at V.com in its art (default 0, 0): physics data is shifted to it.
const comOf = (V) => V.com || [0, 0];
function physCircles(V) {
  const [cx, cy] = comOf(V);
  return V.circles.map(([x, y, r, f]) => [x - cx, y - cy, r, f]);
}
function vehicleBounds(V) {
  let x0 = -V.size[0] / 2;
  let x1 = V.size[0] / 2;
  let y0 = -V.size[1] / 2;
  let y1 = V.size[1] / 2;
  for (const [x, y, r] of physCircles(V)) {
    x0 = Math.min(x0, x - r);
    x1 = Math.max(x1, x + r);
    y0 = Math.min(y0, y - r);
    y1 = Math.max(y1, y + r);
  }
  return [Math.floor(x0 - 14), Math.floor(y0 - 16), Math.ceil(x1 + 14), Math.ceil(y1 + 18)];
}
for (const [id, V] of Object.entries(VEHICLES)) {
  const [x0, y0, x1, y1] = vehicleBounds(V);
  const w = x1 - x0;
  const h = y1 - y0;
  let body;
  const [cx, cy] = comOf(V);
  if (V.external) body = `<g transform="translate(${-x0 - cx} ${y1 + cy}) scale(${pickup.scale}) translate(-147.1 -55)">${pickup.inner}</g>`;
  else body = `<g transform="translate(${-x0 - cx} ${y1 + cy}) scale(1 -1)">${V.art()}</g>`;
  vehCos[id] = add(`veh_${id}`, svg(w, h, body), [-x0, y1]);
  // the small icon for menus: the vehicle scaled down
}

// ------------------------------------------------------------------ parallax layers (per theme)
const farCos = [];
const nearCos = [];
for (const t of THEME_IDS) {
  farCos.push(add(`far_${t}`, farLayer(t), [0, 0]));
  nearCos.push(add(`near_${t}`, nearLayer(t), [0, 0]));
}

// ------------------------------------------------------------------ geometry helpers
function area(p) {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x0, y0] = p[i];
    const [x1, y1] = p[(i + 1) % p.length];
    a += x0 * y1 - x1 * y0;
  }
  return a / 2;
}
function dedupe(p) {
  const out = [];
  for (const q of p) {
    const l = out[out.length - 1];
    if (!l || Math.hypot(l[0] - q[0], l[1] - q[1]) > 0.01) out.push(q);
  }
  while (out.length > 2 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < 0.01) out.pop();
  return out;
}
/** Sutherland-Hodgman clip of polygon p against an axis-aligned rectangle. */
function clipPoly(p, x0, y0, x1, y1) {
  const planes = [
    [(q) => q[0] >= x0, (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])]],
    [(q) => q[0] <= x1, (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])]],
    [(q) => q[1] >= y0, (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0]],
    [(q) => q[1] <= y1, (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1]],
  ];
  let out = p;
  for (const [inside, cut] of planes) {
    const src = out;
    out = [];
    for (let i = 0; i < src.length; i++) {
      const a = src[i];
      const b = src[(i + 1) % src.length];
      if (inside(b)) {
        if (!inside(a)) out.push(cut(a, b));
        out.push(b);
      } else if (inside(a)) out.push(cut(a, b));
    }
    if (out.length === 0) break;
  }
  return out;
}
function pointInPoly(x, y, p) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i];
    const [xj, yj] = p[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function segRect(a, b, x0, y0, x1, y1) {
  // does segment ab touch the rectangle?
  if (Math.max(a[0], b[0]) < x0 || Math.min(a[0], b[0]) > x1 || Math.max(a[1], b[1]) < y0 || Math.min(a[1], b[1]) > y1) return false;
  const c = clipPoly([a, b, b], x0, y0, x1, y1);
  return c.length > 0;
}

// ------------------------------------------------------------------ levels
const DECO_BOX = {
  tree: [-34, -6, 34, 120], bush: [-26, -4, 26, 30], sign: [-40, -6, 40, 58], arrow: [-20, -6, 22, 56], pivot: [-12, -430, 12, 12], post: [-10, -430, 10, 14],
  liftrail: [-74, -4, 74, 0], hub: [-16, -430, 16, 14], beam: [0, -6, 0, 310], finish: [-6, -40, 44, 124], tuft: [-8, -4, 8, 12], flower: [-5, -4, 5, 16], pebble: [-8, -3, 8, 6],
  checker: [-8, -36, 8, 2],
};
function decoBox(d) {
  const b = DECO_BOX[d.type] || [-40, -10, 40, 80];
  const s = d.s || 1;
  let [x0, y0, x1, y1] = b.map((v) => v * s);
  if (d.type === 'liftrail') y1 = d.h;
  if (d.type === 'beam') {
    x0 = -d.w / 2 - 20;
    x1 = d.w / 2 + 20;
    y0 = -6;
    y1 = 310;
  }
  return [d.x + x0, d.y + y0, d.x + x1, d.y + y1];
}

const level = []; // per-level tables
const SEG = { x0: [], y0: [], x1: [], y1: [], fr: [] };
const CS = [];
const CE = [];
const OB = { shape: [], kind: [], x: [], y: [], a: [], hw: [], hh: [], mass: [], inertia: [], fr: [], grp: [], cos: [], vx: [], brk: [] };
const JT = { a: [], b: [], ax: [], ay: [], bx: [], by: [], len: [], lim: [] };
const MV = { obj: [], mode: [], x0: [], y0: [], x1: [], y1: [], rate: [], ph: [] };
const TG = { obj: [], delay: [], mass: [], inertia: [] };
const TILE = [];
const objCos = {};
const solidCos = {};
const previews = [];

function objectCostume(o, theme) {
  const key = `${o.look}_${r1(o.hw)}_${r1(o.hh)}_${o.look === 'crumble' || o.look === 'boulder' ? theme : ''}`;
  if (!objCos[key]) {
    const m = 4;
    const w = Math.ceil(o.hw * 2 + m * 2);
    const h = Math.ceil(o.hh * 2 + m * 2);
    objCos[key] = add(`obj_${Object.keys(objCos).length}`, svg(w, h, `<g transform="translate(${w / 2} ${h / 2}) scale(1 -1)">${objectArt(o, theme)}</g>`), [w / 2, h / 2]);
  }
  return objCos[key];
}

/** Everything static in a level, as y-up SVG fragments with bounding boxes. */
function levelArt(L, theme) {
  const T = THEMES[theme];
  const items = []; // { box, back, svg }
  // scenery behind the ground
  for (const d of L.decos) {
    const a = decoArt(d, theme);
    if (!a.body) continue;
    items.push({ box: decoBox(d), layer: a.back ? 0 : 2, svg: `<g transform="translate(${r1(d.x)} ${r1(d.y)})${d.s ? ` scale(${d.s})` : ''}">${a.body}</g>` });
  }
  // solids
  L.polys.forEach((P, pi) => {
    const m = T.mats[P.mat] || T.mats.ground;
    items.push({ poly: P.pts, mat: P.mat, layer: 1, pi, m });
  });
  return items;
}

function tileSvg(L, theme, items, x0, y0, id, TW = TILE_W, TH = TILE_H, extra = '') {
  const T = THEMES[theme];
  const M = 30; // clip margin outside the tile
  const ex0 = x0 - M;
  const ey0 = y0 - M;
  const ex1 = x0 + TW + M;
  const ey1 = y0 + TH + M;
  let back = '';
  let mid = '';
  let front = '';
  let defs = '';
  let any = false;
  for (const it of items) {
    if (it.poly) {
      const c = dedupe(clipPoly(it.poly, ex0, ey0, ex1, ey1));
      if (c.length < 3) continue;
      any = true;
      const m = it.m;
      const cid = `c${id}_${it.pi}`;
      defs += `<clipPath id="${cid}"><polygon points="${pts(c)}"/></clipPath>`;
      let inner = `<polygon points="${pts(c)}" fill="${m.fill}"/>`;
      // texture specks
      const r = rng(it.pi * 977 + 13);
      const P = it.poly;
      let bx0 = Infinity;
      let by0 = Infinity;
      let bx1 = -Infinity;
      let by1 = -Infinity;
      for (const [x, y] of P) {
        bx0 = Math.min(bx0, x);
        by0 = Math.min(by0, y);
        bx1 = Math.max(bx1, x);
        by1 = Math.max(by1, y);
      }
      // specks: dense just under the surface, sparse deeper down (keeps the files small)
      const n = Math.min(3000, Math.round(((bx1 - bx0) * Math.min(by1 - by0, 700)) / 2600));
      for (let k = 0; k < n; k++) {
        const x = bx0 + r() * (bx1 - bx0);
        const depth = r() * r() * Math.min(by1 - by0, 700);
        const y = by1 - depth;
        const s = 1.5 + r() * 3;
        if (x < ex0 || x > ex1 || y < ey0 || y > ey1) continue;
        inner += `<ellipse cx="${Math.round(x)}" cy="${Math.round(y)}" rx="${r1(s * 1.4)}" ry="${r1(s)}" fill="${m.speck}"/>`;
      }
      // the drivable top: a soil band, then the surface colour, then a highlight
      const tops = [];
      let run = [];
      for (let i = 0; i < P.length; i++) {
        const a = P[i];
        const b = P[(i + 1) % P.length];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const ny = len > 0 ? (b[0] - a[0]) / len : 0; // normal y of a clockwise polygon
        if (ny > 0.42) {
          if (run.length === 0) run.push(a);
          run.push(b);
        } else if (run.length) {
          tops.push(run);
          run = [];
        }
      }
      if (run.length) tops.push(run);
      // a run that wraps around the end of the list joins the first one
      for (const t of tops) {
        let hit = false;
        for (let i = 0; i < t.length - 1; i++) if (segRect(t[i], t[i + 1], ex0, ey0, ex1, ey1)) hit = true;
        if (!hit) continue;
        const pl = pts(t);
        inner += `<polyline points="${pl}" fill="none" stroke="${m.deep}" stroke-width="34" stroke-linejoin="round" transform="translate(0 -10)"/>`;
        inner += `<polyline points="${pl}" fill="none" stroke="${m.top}" stroke-width="18" stroke-linejoin="round" stroke-linecap="round"/>`;
        inner += `<polyline points="${pl}" fill="none" stroke="${m.top2}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>`;
      }
      if (it.mat === 'wood') {
        for (let y = Math.floor(by0 / 12) * 12; y < by1; y += 12) {
          if (y < ey0 || y > ey1) continue;
          inner += `<line x1="${r1(Math.max(bx0, ex0))}" y1="${y}" x2="${r1(Math.min(bx1, ex1))}" y2="${y}" stroke="${m.deep}" stroke-width="1.5"/>`;
        }
      }
      mid += `<g clip-path="url(#${cid})">${inner}</g><polygon points="${pts(c)}" fill="none" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`;
    } else {
      const [a, b, c2, d] = it.box;
      if (c2 < ex0 || a > ex1 || d < ey0 || b > ey1) continue;
      any = true;
      if (it.layer === 0) back += it.svg;
      else front += it.svg;
    }
  }
  if (!any) return null;
  // the clip margin can leave polygon outlines along the tile edge: they are outside the view
  return svg(TW, TH, `<g transform="matrix(1 0 0 -1 ${-x0} ${y0 + TH})">${back}${mid}${front}${extra}</g>`, defs);
}

/** Is the tile entirely inside one solid polygon with nothing else on it? Returns its material. */
function solidTile(L, items, x0, y0) {
  const x1 = x0 + TILE_W;
  const y1 = y0 + TILE_H;
  for (const it of items) {
    if (!it.poly) {
      const [a, b, c, d] = it.box;
      if (!(c < x0 - 30 || a > x1 + 30 || d < y0 - 30 || b > y1 + 30)) return null;
    }
  }
  let mat = null;
  for (const it of items) {
    if (!it.poly) continue;
    const P = it.poly;
    for (let i = 0; i < P.length; i++) if (segRect(P[i], P[(i + 1) % P.length], x0 - 40, y0 - 40, x1 + 40, y1 + 40)) return null;
    if (pointInPoly(x0 + 1, y0 + 1, P)) mat = it.mat;
  }
  return mat;
}

function settle(L, seg0, segN, colX0, colN, cs0, ce0) {
  const dyn = L.objects.filter((o) => o.kind === 1).length;
  if (!dyn) return;
  const P = loadPhysics();
  P.clearWorld();
  P.clearSegments();
  for (let i = 0; i < segN; i++) P.addSegment(SEG.x0[seg0 + i], SEG.y0[seg0 + i], SEG.x1[seg0 + i], SEG.y1[seg0 + i], SEG.fr[seg0 + i]);
  P.colX0 = colX0;
  P.colN = colN;
  for (let c = 0; c <= colN; c++) P.colStart.push(CS[cs0 + c]);
  for (let e = 0; e < CS[cs0 + colN]; e++) P.colSeg.push(CE[ce0 + e]);
  for (const o of L.objects) {
    const mass = o.mass || 0;
    const inertia = o.shape === 0 ? 0.5 * mass * o.hw * o.hw : (mass * (4 * o.hw * o.hw + 4 * o.hh * o.hh)) / 12;
    P.addBody(o.kind, o.shape, o.x, o.y, o.a || 0, o.hw, o.hh, mass, inertia, o.fr, o.grp || 0);
  }
  for (const j of L.joints) P.addJoint(j.a, j.b, j.ax, j.ay, j.bx, j.by, j.len, j.lim);
  for (let f = 0; f < 150; f++) {
    P.stepPhysics(4);
    // damp hard so things come to rest quickly
    for (let i = 0; i < P.nb; i++) {
      P.bvx[i] *= 0.9;
      P.bvy[i] *= 0.9;
      P.bw[i] *= 0.85;
    }
  }
  L.objects.forEach((o, i) => {
    if (o.kind !== 1 || o.vx) return;
    o.x = P.bx[i];
    o.y = P.by[i];
    o.a = P.ba[i];
  });
}

LEVELS.forEach((def, li) => {
  const L = buildLevel(def);
  const theme = def.theme;
  const T = THEMES[theme];
  // windings: clockwise (solid on the right of each edge, y up)
  for (const P of L.polys) {
    P.pts = dedupe(P.pts);
    if (area(P.pts) > 0) P.pts.reverse();
  }
  // automatic ground scenery: tufts, flowers and pebbles along gentle surfaces
  const r = rng(li * 31 + 7);
  for (const P of L.polys) {
    const p = P.pts;
    for (let i = 0; i < p.length; i++) {
      const a = p[i];
      const b = p[(i + 1) % p.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 8 || (b[0] - a[0]) / len < 0.86) continue;
      for (let t = 10 + r() * 30; t < len - 6; t += 34 + r() * 70) {
        const x = a[0] + ((b[0] - a[0]) * t) / len;
        const y = a[1] + ((b[1] - a[1]) * t) / len;
        if (Math.abs(x - L.finishX) < 60) continue;
        const k = r();
        if (P.mat === 'ground' && theme === 'meadow') L.decos.push(k < 0.6 ? { type: 'tuft', x, y: y - 3 } : k < 0.85 ? { type: 'flower', x, y: y - 3, c: Math.floor(r() * 4) } : { type: 'pebble', x, y: y - 3, s: 0.8 + r() * 0.5 });
        else if (k < 0.22) L.decos.push({ type: 'pebble', x, y: y - 3, s: 0.7 + r() * 0.6 });
      }
    }
  }
  L.decos.push({ type: 'finish', x: L.finishX, y: L.finishY - 2 });
  // ---------------------------------------------------------------- bounds
  let xmin = Infinity;
  let xmax = -Infinity;
  let ymax = -Infinity;
  for (const P of L.polys) {
    for (const [x, y] of P.pts) {
      xmin = Math.min(xmin, x);
      xmax = Math.max(xmax, x);
      ymax = Math.max(ymax, y);
    }
  }
  for (const o of L.objects) ymax = Math.max(ymax, o.y + 40);
  const camYMax = ymax + 260;
  // ---------------------------------------------------------------- collision segments
  const seg0 = SEG.x0.length;
  for (const P of L.polys) {
    const p = P.pts;
    const fr = (MAT[P.mat] || MAT.ground).fr;
    for (let i = 0; i < p.length; i++) {
      const a = p[i];
      const b = p[(i + 1) % p.length];
      if (a[1] < KILL_Y - 60 && b[1] < KILL_Y - 60) continue; // never reachable
      SEG.x0.push(r1(a[0]));
      SEG.y0.push(r1(a[1]));
      SEG.x1.push(r1(b[0]));
      SEG.y1.push(r1(b[1]));
      SEG.fr.push(fr);
    }
  }
  // invisible walls at both ends of the level: nothing drives or rolls off the world
  for (const [x, up] of [[Math.floor(xmin), true], [Math.ceil(xmax), false]]) {
    const y0 = KILL_Y + 40;
    const y1 = ymax + 500;
    // solid lies to the right of a segment's direction: the left wall runs down, the right wall up
    SEG.x0.push(x);
    SEG.y0.push(up ? y1 : y0);
    SEG.x1.push(x);
    SEG.y1.push(up ? y0 : y1);
    SEG.fr.push(0.5);
  }
  const segN = SEG.x0.length - seg0;
  // column buckets
  const colX0 = Math.floor(xmin - COL_MARGIN - COLW);
  const colN = Math.ceil((xmax + COL_MARGIN + COLW - colX0) / COLW);
  const cs0 = CS.length;
  const ce0 = CE.length;
  for (let c = 0; c < colN; c++) {
    CS.push(CE.length - ce0);
    const cx0 = colX0 + c * COLW - COL_MARGIN;
    const cx1 = colX0 + (c + 1) * COLW + COL_MARGIN;
    for (let j = 0; j < segN; j++) {
      const ax = SEG.x0[seg0 + j];
      const bx = SEG.x1[seg0 + j];
      if (Math.max(ax, bx) >= cx0 && Math.min(ax, bx) <= cx1) CE.push(j);
    }
  }
  CS.push(CE.length - ce0);
  // ---------------------------------------------------------------- settle
  // Let the loose objects come to rest (bridges sag, piles settle, seesaws tip onto their ledges)
  // so the level starts calm, and anything the game puts to sleep already looks right.
  settle(L, seg0, segN, colX0, colN, cs0, ce0);
  // ---------------------------------------------------------------- bodies
  const ob0 = OB.x.length;
  for (const o of L.objects) {
    const mass = o.mass || 0;
    const inertia = o.shape === 0 ? 0.5 * mass * o.hw * o.hw : (mass * (4 * o.hw * o.hw + 4 * o.hh * o.hh)) / 12;
    OB.shape.push(o.shape);
    OB.kind.push(o.kind);
    OB.x.push(r1(o.x));
    OB.y.push(r1(o.y));
    OB.a.push(r1(o.a || 0));
    OB.hw.push(r1(o.hw));
    OB.hh.push(r1(o.hh));
    OB.mass.push(Math.round(mass * 1000) / 1000);
    OB.inertia.push(Math.round(inertia * 100) / 100);
    OB.fr.push(o.fr);
    OB.grp.push(o.grp || 0);
    OB.cos.push(objectCostume(o, theme));
    OB.vx.push(o.vx || 0);
    OB.brk.push(o.brk || 0);
  }
  const jt0 = JT.a.length;
  for (const j of L.joints) {
    JT.a.push(j.a);
    JT.b.push(j.b);
    JT.ax.push(r1(j.ax));
    JT.ay.push(r1(j.ay));
    JT.bx.push(r1(j.bx));
    JT.by.push(r1(j.by));
    JT.len.push(r1(j.len));
    JT.lim.push(j.lim);
  }
  const mv0 = MV.obj.length;
  for (const m of L.movers) {
    MV.obj.push(m.obj);
    MV.mode.push(m.mode);
    MV.x0.push(r1(m.x0));
    MV.y0.push(r1(m.y0));
    MV.x1.push(r1(m.x1));
    MV.y1.push(r1(m.y1));
    MV.rate.push(Math.round(m.rate * 10000) / 10000);
    MV.ph.push(m.phase);
  }
  const tg0 = TG.obj.length;
  for (const t of L.triggers) {
    const o = L.objects[t.obj];
    TG.obj.push(t.obj);
    TG.delay.push(t.delay);
    TG.mass.push(o.fallMass);
    TG.inertia.push(Math.round(((o.fallMass * (4 * o.hw * o.hw + 4 * o.hh * o.hh)) / 12) * 100) / 100);
  }
  // ---------------------------------------------------------------- terrain tiles
  const items = levelArt(L, theme);
  const tx0 = Math.floor(xmin);
  const ty0 = VIEW_BOTTOM;
  const tc = Math.ceil((xmax - tx0) / TILE_W);
  const tr = Math.ceil((camYMax + 20 - ty0) / TILE_H);
  const tile0 = TILE.length;
  let made = 0;
  for (let c = 0; c < tc; c++) {
    for (let rr = 0; rr < tr; rr++) {
      const x0 = tx0 + c * TILE_W;
      const y0 = ty0 + rr * TILE_H;
      const solid = solidTile(L, items, x0, y0);
      if (solid) {
        const key = `${theme}_${solid}`;
        if (!solidCos[key]) {
          const m = T.mats[solid];
          let s = `<rect width="${TILE_W}" height="${TILE_H}" fill="${m.fill}"/>`;
          const rs = rng(key.length * 7);
          for (let k = 0; k < 190; k++) s += `<ellipse cx="${r1(rs() * TILE_W)}" cy="${r1(rs() * TILE_H)}" rx="${r1(2 + rs() * 4)}" ry="${r1(1.5 + rs() * 2.5)}" fill="${m.speck}"/>`;
          solidCos[key] = add(`solid_${key}`, svg(TILE_W, TILE_H, s), [0, 0]);
        }
        TILE.push(solidCos[key]);
        continue;
      }
      const s = tileSvg(L, theme, items, x0, y0, `${li}_${c}_${rr}`);
      if (!s) {
        TILE.push(0);
        continue;
      }
      // tile costume: centre at the top-left, so the game places it at its world corner
      TILE.push(add(`t${li}_${c}_${rr}`, s, [0, 0]));
      made++;
    }
  }
  level.push({
    name: def.name,
    theme: THEME_IDS.indexOf(theme),
    vehicle: VEH_IDS.indexOf(def.vehicle),
    sx: L.startX,
    sy: L.startY,
    fx: L.finishX,
    seg0,
    segN,
    colX0,
    colN,
    cs0,
    ce0,
    ob0,
    obN: L.objects.length,
    jt0,
    jtN: L.joints.length,
    mv0,
    mvN: L.movers.length,
    tg0,
    tgN: L.triggers.length,
    tx0,
    ty0,
    tc,
    tr,
    tile0,
    xmin: Math.floor(xmin),
    xmax: Math.ceil(xmax),
    ymax: Math.ceil(camYMax),
  });
  console.log(`level ${li + 1} ${def.name}: ${segN} segments, ${L.objects.length} bodies, ${L.joints.length} hinges, ${tc}x${tr} tiles (${made} drawn)`);
  if (previewDir) previews.push({ li, L, theme, items, xmin, xmax, ymax: camYMax });
});

// ------------------------------------------------------------------ backdrops
const backdrops = [];
for (const t of THEME_IDS) {
  fs.writeFileSync(path.join(ASSETS, `sky_${t}.svg`), sky(t));
  backdrops.push({ name: `sky_${t}`, file: `assets/sky_${t}.svg` });
}

// ------------------------------------------------------------------ title card and menu art
const vehicleIcon = (id, x, y, s) => {
  const V = VEHICLES[id];
  let g = '';
  if (V.external) g = `<g transform="translate(${x} ${y}) scale(${s * pickup.scale}) translate(-147.1 -55)">${pickup.inner}</g>`;
  else g = `<g transform="translate(${x} ${y}) scale(${s} ${-s})">${V.art()}</g>`;
  for (const w of V.wheels) {
    const T = TYRES[w[5]];
    const wx = x + w[0] * s;
    const wy = y - (w[1] - V.rest) * s;
    if (T.art) g += `<g transform="translate(${r1(wx)} ${r1(wy)}) scale(${s} ${-s})">${T.art}</g>`;
    else g += `<g transform="translate(${r1(wx)} ${r1(wy)}) scale(${s * pickup.scale}) translate(-20.68417 -20.68417)">${pickup.tireInner}</g>`;
  }
  return g;
};
function logo(x, y) {
  // chunky two-tone title lettering
  const t1 = 'RATTLE';
  const t2 = 'RUN';
  const px = 9;
  let s = '';
  for (const [t, yy, fill] of [[t1, y, '#ffd23f'], [t2, y + 74, '#ff6b35']]) {
    const w = textWidth(t, px);
    const x0 = x - w / 2;
    s += `<path d="${textPathShift(t, x0 + 5, yy + 6, px)}" fill="${INK}"/>`;
    s += `<path d="${textPathShift(t, x0, yy, px)}" fill="${fill}" stroke="${INK}" stroke-width="2"/>`;
  }
  return s;
}
function textPathShift(t, x, y, px) {
  // the font's paths, with each pixel slightly rounded via a stroke join
  let d = '';
  let cx = x;
  for (const ch of t) {
    const g = FONT[ch];
    if (g) {
      g.forEach((row, rr) => {
        for (let c = 0; c < 5; c++) if (row[c] === '1') d += `M${r1(cx + c * px)} ${r1(y + rr * px)}h${px}v${px}h-${px}z`;
      });
    }
    cx += 6 * px;
  }
  return d;
}
{
  let body = `<rect width="480" height="360" fill="${INK}" fill-opacity="0"/>`;
  body += logo(240, 26);
  body += `<g transform="translate(0 4)">${vehicleIcon('buggy', 100, 226, 0.9)}${vehicleIcon('monster', 240, 214, 0.9)}${vehicleIcon('pebble', 380, 228, 0.9)}</g>`;
  body += `<rect x="0" y="266" width="480" height="6" fill="${INK}" fill-opacity="0.25"/>`;
  const go = 'PRESS SPACE OR TAP TO PLAY';
  body += `<rect x="${240 - textWidth(go, 2) / 2 - 14}" y="282" width="${textWidth(go, 2) + 28}" height="32" rx="12" fill="${INK}" fill-opacity="0.75"/>`;
  body += label(go, 240 - textWidth(go, 2) / 2, 291, 2, '#ffd23f', 'rgba(0,0,0,0)');
  const keys = 'RIGHT GAS   LEFT BACK   R RESTART   P PAUSE   M MENU';
  body += label(keys, 240 - textWidth(keys, 1.2) / 2, 326, 1.2, '#ffffff', 'rgba(0,0,0,0.5)');
  const credit = 'MADE WITH SCRATCH.JS';
  body += label(credit, 240 - textWidth(credit, 1) / 2, 344, 1, '#ffffff', 'rgba(0,0,0,0.4)');
  add('title', svg(480, 360, body), [240, 180]);
}
for (const id of VEH_IDS) add(`icon_${id}`, svg(140, 90, vehicleIcon(id, 70, 50, 0.62)), [70, 45]);
// level name pills for the HUD and the level menu
const nameCos = LEVELS.map((d, i) => {
  const t = `${i + 1} ${d.name}`;
  const w = Math.max(150, textWidth(t, 2) + 26);
  return add(`name_${i}`, svg(w, 30, `<rect x="1" y="1" width="${w - 2}" height="28" rx="12" fill="${INK}" fill-opacity="0.6"/>${label(t, 13, 8, 2, '#ffffff', 'rgba(0,0,0,0)')}`), [0, 15]);
});

// ------------------------------------------------------------------ sounds
function wav(samples, rate) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => data.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(v * 32767))), i * 2));
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVE', 8);
  h.write('fmt ', 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}
const sfx = {};
for (const s of buildSfx()) sfx[s.name] = s;
for (const n of ['thud', 'crunch', 'crash', 'clunk']) write(`sfx-${n}.wav`, wav(sfx[n].samples, SFX_RATE));
// a bright little win jingle and a UI click
{
  const R = SFX_RATE;
  const notes = [[523.25, 0], [659.25, 0.11], [783.99, 0.22], [1046.5, 0.33]];
  const n = Math.round(R * 1.0);
  const out = new Float64Array(n);
  for (const [f, t0] of notes) {
    const i0 = Math.round(t0 * R);
    for (let i = i0; i < n; i++) {
      const t = (i - i0) / R;
      const env = Math.min(1, t * 200) * Math.exp(-t * (t0 > 0.3 ? 3.2 : 9));
      out[i] += env * (Math.sin(2 * Math.PI * f * t) * 0.6 + Math.sin(4 * Math.PI * f * t) * 0.18 + Math.sin(6 * Math.PI * f * t) * 0.07) * 0.32;
    }
  }
  write('sfx-win.wav', wav(out, R));
  const c = new Float64Array(Math.round(R * 0.05));
  for (let i = 0; i < c.length; i++) {
    const t = i / R;
    c[i] = Math.sin(2 * Math.PI * 1400 * t) * Math.exp(-t * 90) * 0.5;
  }
  write('sfx-click.wav', wav(c, R));
}
// the engine: the low layer of the inline-5 loop from Nobe (games/nobe/source/i5-loop.wav)
fs.copyFileSync(path.join(root, '..', 'nobe', 'assets', 'engine-low.wav'), path.join(ASSETS, 'engine.wav'));

// ------------------------------------------------------------------ data module
const n3 = (v) => Math.round(v * 1000) / 1000;
const list = (name, a) => `export const ${name} = [${a.map((v) => (typeof v === 'string' ? JSON.stringify(v) : v)).join(', ')}];\n`;
let src = '// Generated by games/rattle/tools/gen-assets.js — do not edit by hand.\n';
src += `export const LEVEL_COUNT = ${level.length};\n`;
src += `export const KILL_Y = ${KILL_Y};\nexport const VIEW_BOTTOM = ${VIEW_BOTTOM};\nexport const TILE_W = ${TILE_W};\nexport const TILE_H = ${TILE_H};\n`;
const LV = (k) => level.map((l) => l[k]);
for (const [k, n] of [['name', 'LV_NAME'], ['theme', 'LV_THEME'], ['vehicle', 'LV_VEH'], ['sx', 'LV_SX'], ['sy', 'LV_SY'], ['fx', 'LV_FX'], ['seg0', 'LV_SEG0'], ['segN', 'LV_SEGN'], ['colX0', 'LV_COLX0'], ['colN', 'LV_COLN'], ['cs0', 'LV_CS0'], ['ce0', 'LV_CE0'], ['ob0', 'LV_OB0'], ['obN', 'LV_OBN'], ['jt0', 'LV_JT0'], ['jtN', 'LV_JTN'], ['mv0', 'LV_MV0'], ['mvN', 'LV_MVN'], ['tg0', 'LV_TG0'], ['tgN', 'LV_TGN'], ['tx0', 'LV_TX0'], ['ty0', 'LV_TY0'], ['tc', 'LV_TC'], ['tr', 'LV_TR'], ['tile0', 'LV_TILE0'], ['xmin', 'LV_XMIN'], ['xmax', 'LV_XMAX'], ['ymax', 'LV_YMAX']]) src += list(n, LV(k));
src += list('SG_X0', SEG.x0) + list('SG_Y0', SEG.y0) + list('SG_X1', SEG.x1) + list('SG_Y1', SEG.y1) + list('SG_FR', SEG.fr);
src += list('COL_START', CS) + list('COL_SEG', CE);
for (const [k, n] of [['shape', 'OB_SHAPE'], ['kind', 'OB_KIND'], ['x', 'OB_X'], ['y', 'OB_Y'], ['a', 'OB_A'], ['hw', 'OB_HW'], ['hh', 'OB_HH'], ['mass', 'OB_MASS'], ['inertia', 'OB_I'], ['fr', 'OB_FR'], ['grp', 'OB_GRP'], ['cos', 'OB_COS'], ['vx', 'OB_VX'], ['brk', 'OB_BRK']]) src += list(n, OB[k]);
for (const [k, n] of [['a', 'JT_A'], ['b', 'JT_B'], ['ax', 'JT_AX'], ['ay', 'JT_AY'], ['bx', 'JT_BX'], ['by', 'JT_BY'], ['len', 'JT_LEN'], ['lim', 'JT_LIM']]) src += list(n, JT[k]);
for (const [k, n] of [['obj', 'MV_OBJ'], ['mode', 'MV_MODE'], ['x0', 'MV_X0'], ['y0', 'MV_Y0'], ['x1', 'MV_X1'], ['y1', 'MV_Y1'], ['rate', 'MV_RATE'], ['ph', 'MV_PH']]) src += list(n, MV[k]);
for (const [k, n] of [['obj', 'TG_OBJ'], ['delay', 'TG_DELAY'], ['mass', 'TG_MASS'], ['inertia', 'TG_I']]) src += list(n, TG[k]);
src += list('TILE', TILE);
// vehicles
const VH = { mass: [], inertia: [], c0: [], cN: [], w0: [], wN: [], rest: [], k: [], d: [], lo: [], hi: [], torque: [], spin: [], rev: [], air: [], roll: [], cos: [], icon: [] };
const VC = { x: [], y: [], r: [], f: [] };
const VW = { x: [], y: [], r: [], m: [], drive: [], cos: [] };
for (const id of VEH_IDS) {
  const V = VEHICLES[id];
  const [w, h] = V.size;
  VH.mass.push(V.mass);
  VH.inertia.push(Math.round(((V.mass * (w * w + h * h)) / 12) * V.inertia));
  VH.c0.push(VC.x.length);
  VH.cN.push(V.circles.length);
  const [comX, comY] = comOf(V);
  for (const [x, y, r, f] of physCircles(V)) {
    VC.x.push(x);
    VC.y.push(y);
    VC.r.push(r);
    VC.f.push(f);
  }
  VH.w0.push(VW.x.length);
  VH.wN.push(V.wheels.length);
  for (const [x, y, r, m, drive, tyre] of V.wheels) {
    VW.x.push(x - comX);
    VW.y.push(y - comY);
    VW.r.push(r);
    VW.m.push(m);
    VW.drive.push(drive);
    VW.cos.push(tyreCos[tyre]);
  }
  for (const k of ['rest', 'k', 'd', 'lo', 'hi', 'torque', 'spin', 'air', 'roll']) VH[k].push(V[k]);
  VH.rev.push(V.revSpin);
  VH.cos.push(vehCos[id]);
  VH.icon.push(costumeNo[`icon_${id}`]);
}
for (const [k, n] of Object.entries({ mass: 'VH_MASS', inertia: 'VH_I', c0: 'VH_C0', cN: 'VH_CN', w0: 'VH_W0', wN: 'VH_WN', rest: 'VH_REST', k: 'VH_K', d: 'VH_D', lo: 'VH_LO', hi: 'VH_HI', torque: 'VH_TORQUE', spin: 'VH_SPIN', rev: 'VH_REV', air: 'VH_AIR', roll: 'VH_ROLL', cos: 'VH_COS', icon: 'VH_ICON' })) src += list(n, VH[k].map(n3));
src += list('VC_X', VC.x) + list('VC_Y', VC.y) + list('VC_R', VC.r) + list('VC_F', VC.f);
src += list('VW_X', VW.x) + list('VW_Y', VW.y) + list('VW_R', VW.r) + list('VW_M', VW.m) + list('VW_DRIVE', VW.drive) + list('VW_COS', VW.cos);
src += list('VH_NAME', VEH_IDS.map((id) => VEHICLES[id].name));
src += list('FAR_COS', farCos) + list('NEAR_COS', nearCos) + list('NAME_COS', nameCos);
src += list('THEME_NAME', THEME_IDS);
fs.writeFileSync(path.join(GEN, 'data.js'), src);
let csrc = '// Generated by games/rattle/tools/gen-assets.js — do not edit by hand.\n';
csrc += `export const RATTLE_COSTUMES = ${JSON.stringify(costumes).replace(/},{/g, '},\n  {')};\n`;
csrc += `export const RATTLE_BACKDROPS = ${JSON.stringify(backdrops)};\n`;
fs.writeFileSync(path.join(GEN, 'costumes.js'), csrc);
const bytes = fs.readdirSync(ASSETS).reduce((a, f) => a + fs.statSync(path.join(ASSETS, f)).size, 0);
console.log(`${costumes.length} costumes, ${backdrops.length} backdrops, ${(bytes / 1024).toFixed(0)} KB of assets, data ${(src.length / 1024).toFixed(0)} KB`);

// ------------------------------------------------------------------ previews (whole levels)
if (previewDir) {
  fs.mkdirSync(previewDir, { recursive: true });
  for (const p of previews) {
    const W = Math.ceil(p.xmax - p.xmin);
    const H = Math.ceil(p.ymax - VIEW_BOTTOM);
    let objects = '';
    for (const o of p.L.objects) objects += `<g transform="translate(${r1(o.x)} ${r1(o.y)}) rotate(${r1(o.a || 0)})">${objectArt(o, p.theme)}</g>`;
    const T = THEMES[p.theme];
    const inner = tileSvg(p.L, p.theme, p.items, p.xmin, VIEW_BOTTOM, 'p', W, H, objects).replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
    fs.writeFileSync(path.join(previewDir, `level${p.li + 1}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${T.sky[0]}"/><stop offset="1" stop-color="${T.sky[1]}"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#sky)"/>${inner}</svg>`);
  }
}
