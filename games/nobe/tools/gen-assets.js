// Generates every asset and data table for Nobe:
//   games/nobe/assets/*.svg|*.wav   costumes, backdrop and sounds
//   games/nobe/gen/world.js         terrain heightfield, materials, structures, props, decorations
//   games/nobe/gen/vehicles.js      node/beam/skin/wheel/drivetrain tables for every vehicle
//   games/nobe/gen/audio.js         engine layer RPMs and loop lengths
//   games/nobe/gen/costumes.js      costume list for the Nobe sprite
// Inputs in games/nobe/source/: i5-loop.wav (engine recording), truck-body.svg and
// truck-tire.svg (the truck costumes the pickup is traced from).
// Run:  node games/nobe/tools/gen-assets.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VEHICLES, BEAM_TYPES, SCALE } from './vehicles.js';
import { buildWorld, MATERIALS, Z3, RAIL, CREEK, LANDING, KICKER } from './world.js';
import { buildArt, svg } from './art.js';
import { FONT, label, textWidth } from './font.js';
import { buildEngineLayers } from './engine-audio.js';
import { buildSfx, SFX_RATE } from './sfx.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const SOURCE = path.join(root, 'source');
const ASSETS = path.join(root, 'assets');
const GEN = path.join(root, 'gen');
fs.rmSync(ASSETS, { recursive: true, force: true });
fs.mkdirSync(ASSETS, { recursive: true });
fs.mkdirSync(GEN, { recursive: true });

const r1 = (v) => Math.round(v * 10) / 10;
const write = (name, data) => fs.writeFileSync(path.join(ASSETS, name), data);
const hex = (c) => parseInt(c.replace('#', ''), 16);
const BODY_HEX = '#464646'; // the truck's paint (3D faces use it too)
const art = buildArt();

// ------------------------------------------------------------------ costumes of the Nobe sprite
const costumes = [];
const add = (name, file, body, center) => {
  write(file, body);
  costumes.push({ name, file: `assets/${file}`, center });
};
// Big transparent canvas: keeps Scratch's sprite fencing from clamping pen lines near the edges.
add('pen', 'pen.svg', svg(800, 800, '<rect width="800" height="800" fill="#fff" fill-opacity="0"/>'), [400, 400]);
for (const ch of Object.keys(FONT)) add(ch, `glyph-${ch.charCodeAt(0)}.svg`, svg(12, 16, label(ch, 0, 1, 2)), [0, 8]);
for (const ch of Object.keys(art.DIGITS)) add(`s${ch}`, `seg-${ch.charCodeAt(0)}.svg`, art.segDigit(ch), [0, 9.5]);
add('far', 'far.svg', art.far, [260, 200]);
add('mid', 'mid.svg', art.mid, [260, 150]);
for (const [name, body] of Object.entries(art.deco)) {
  const m = /width="(\d+(?:\.\d+)?)" height="(\d+(?:\.\d+)?)"/.exec(body);
  add(name, `deco-${name}.svg`, body, [Number(m[1]) / 2, Number(m[2])]);
}
for (const [name, s] of Object.entries(art.structs)) add(name, `struct-${name}.svg`, s.svg, s.center);
for (const [name, [w, h, body]] of Object.entries(art.props)) add(name, `prop-${name}.svg`, svg(w, h, body), [w / 2, h]);
// The tyre is the original costume, byte for byte. Its outer radius is 20.68 px at 100% size.
add('wheel', 'wheel.svg', fs.readFileSync(path.join(SOURCE, 'truck-tire.svg')), [20.68417, 20.68417]);
// 3D view: the same tyre seen at an angle. Scratch can't squash a costume, so the squash is baked
// in: costume x is the axle, so the game points it along the axle on screen. The hub has four
// spokes, so six spin steps of 15 degrees cover every angle.
const W3_SQUASH = [1, 0.86, 0.72, 0.58, 0.44, 0.3];
const W3_SPIN = 6;
const TYRE_C = 20.68417;
const tyreBody = fs.readFileSync(path.join(SOURCE, 'truck-tire.svg'), 'utf8').replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
const W3_FIRST = costumes.length + 1;
W3_SQUASH.forEach((s, si) => {
  for (let a = 0; a < W3_SPIN; a++) {
    add(`w3_${si}_${a}`, `w3-${si}-${a}.svg`, svg(41.36834, 41.36834, `<g transform="translate(${TYRE_C} ${TYRE_C}) scale(${s} 1) rotate(${-a * 15}) translate(${-TYRE_C} ${-TYRE_C})">${tyreBody}</g>`), [TYRE_C, TYRE_C]);
  }
});
const W3_TREAD = costumes.length + 1;
W3_SQUASH.forEach((s, si) => {
  add(`w3t_${si}`, `w3t-${si}.svg`, svg(41.36834, 41.36834, `<ellipse cx="${TYRE_C}" cy="${TYRE_C}" rx="${r1(TYRE_C * s)}" ry="${TYRE_C}" fill="#161616"/>`), [TYRE_C, TYRE_C]);
});
add('glow_w', 'glow-w.svg', art.glow('#fff3cf', 10), [10, 10]);
add('glow_r', 'glow-r.svg', art.glow('#ff2a1f', 12), [12, 12]);
add('shadow', 'shadow.svg', art.shadow, [100, 8]);
add('dust', 'dust.svg', art.puff('#c9a27a'), [10, 10]);
add('smoke', 'smoke.svg', art.puff('#d8d8d8'), [10, 10]);
add('spark', 'spark.svg', svg(4, 4, '<circle cx="2" cy="2" r="2" fill="#ffd36b"/>'), [2, 2]);
add('vignette', 'vignette.svg', art.vignette, [240, 180]);
// solid earth under the terrain (top-centre origin): one stamp instead of many fill strokes
add('earth', 'earth.svg', svg(520, 400, '<rect width="520" height="400" fill="#7a4c2f"/>'), [260, 0]);
// 3D view: the flat desert floor from the horizon down (hazy far away)
add('land3d', 'land3d.svg', svg(520, 420, '<rect width="520" height="420" fill="url(#l)"/>', '<linearGradient id="l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e6cdb2"/><stop offset="0.12" stop-color="#ddb58c"/><stop offset="0.3" stop-color="#d4a271"/><stop offset="1" stop-color="#d09b66"/></linearGradient>'), [260, 0]);
add('gauge', 'gauge.svg', art.gauge, [48, 48]);
add(
  'panel',
  'panel.svg',
  svg(118, 50, `<rect x="1" y="1" width="116" height="48" rx="8" fill="#0c1014" fill-opacity="0.72" stroke="#ffffff" stroke-opacity="0.25" stroke-width="2"/>${label('DAMAGE', 8, 8, 1.2, '#ffb59f', 'rgba(0,0,0,0)')}`),
  [0, 0],
);
const hint = 'ARROWS DRIVE  SPACE BRAKE  H HORN  R RESET  X CRASH  C CAMERA  P HELP';
add('hint', 'hint.svg', svg(476, 18, `<rect width="476" height="18" rx="5" fill="#0c1014" fill-opacity="0.55"/>${label(hint, (476 - textWidth(hint, 1.1)) / 2, 5.2, 1.1, '#e8eef5', 'rgba(0,0,0,0)')}`), [238, 9]);

// touch controls (phones, tablets, touch Chromebooks)
function pedal(text, fill, dark) {
  const w = 92;
  const h = 84;
  let body = `<rect x="2" y="2" width="${w - 4}" height="${h - 4}" rx="14" fill="${fill}" stroke="${dark}" stroke-width="4"/>`;
  for (let i = 0; i < 3; i++) body += `<rect x="16" y="${13 + i * 12}" width="${w - 32}" height="6" rx="3" fill="#ffffff" fill-opacity="0.38"/>`;
  body += label(text, (w - textWidth(text, 2)) / 2, 57, 2, '#ffffff', 'rgba(0,0,0,0.35)');
  return svg(w, h, body);
}
add('pedal_gas', 'pedal-gas.svg', pedal('GAS', '#3daa5c', '#1f5c30'), [46, 42]);
add('pedal_brake', 'pedal-brake.svg', pedal('BRAKE', '#d9534f', '#7a2422'), [46, 42]);
for (const [name, text, color] of [
  ['reset', 'RESET', '#ffffff'],
  ['beams', 'BEAMS', '#b6f5c8'],
  ['crash', 'CRASH', '#ffcc66'],
  ['cam', 'CAM', '#9fd8ff'],
  ['horn', 'HORN', '#ffd36b'],
  ['help', 'HELP', '#ffffff'],
]) {
  const w = 58;
  const h = 30;
  add(
    `btn_${name}`,
    `btn-${name}.svg`,
    svg(w, h, `<rect x="1.5" y="1.5" width="${w - 3}" height="${h - 3}" rx="8" fill="#0c1014" fill-opacity="0.72" stroke="#ffffff" stroke-opacity="0.55" stroke-width="2"/>${label(text, (w - textWidth(text, 1.6)) / 2, (h - 7 * 1.6) / 2, 1.6, color, 'rgba(0,0,0,0)')}`),
    [w / 2, h / 2],
  );
}

// stage backdrop
write('sky.svg', art.sky);

// ------------------------------------------------------------------ title card
const LOGO = {
  N: { n: [[0, 0], [0, 4], [3, 0], [3, 4]], b: [[0, 1], [1, 2], [2, 3]] },
  O: { n: [[0, 1], [1, 0], [2, 0], [3, 1], [3, 3], [2, 4], [1, 4], [0, 3]], b: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 0], [1, 5], [2, 6]] },
  B: { n: [[0, 0], [0, 2], [0, 4], [2, 0], [3, 1], [2, 2], [3, 3], [2, 4]], b: [[0, 1], [1, 2], [0, 3], [3, 4], [4, 5], [5, 1], [5, 6], [6, 7], [7, 2], [1, 3], [1, 7]] },
  E: { n: [[0, 0], [0, 2], [0, 4], [3, 0], [2, 2], [3, 4]], b: [[0, 1], [1, 2], [0, 3], [1, 4], [2, 5], [3, 1], [4, 2]] },
};
function logo(x0, y0, s) {
  let beams = '';
  let nodes = '';
  let x = x0;
  for (const ch of 'NOBE') {
    const L = LOGO[ch];
    const p = L.n.map(([a, b]) => [x + a * s, y0 + b * s]);
    for (const [i, j] of L.b) beams += `<line x1="${r1(p[i][0])}" y1="${r1(p[i][1])}" x2="${r1(p[j][0])}" y2="${r1(p[j][1])}"/>`;
    for (const [px, py] of p) nodes += `<circle cx="${r1(px)}" cy="${r1(py)}" r="${r1(s * 0.22)}"/>`;
    x += 4.6 * s;
  }
  return `<g stroke="#000" stroke-width="${r1(s * 0.34)}" stroke-linecap="round" transform="translate(3,4)" opacity="0.4">${beams}</g>
<g stroke="#ff7a1a" stroke-width="${r1(s * 0.28)}" stroke-linecap="round">${beams}</g>
<g fill="#fff" stroke="#3b1a0e" stroke-width="${r1(s * 0.08)}">${nodes}</g>`;
}
// the truck, straight from its costume, on the title card
const truckSvg = fs.readFileSync(path.join(SOURCE, 'truck-body.svg'), 'utf8');
const truckInner = truckSvg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
const tireSvg = fs.readFileSync(path.join(SOURCE, 'truck-tire.svg'), 'utf8');
const tireInner = tireSvg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
const titleTruck = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})">
<g transform="translate(${75.1 - 20.684} ${78 - 20.684})">${tireInner}</g><g transform="translate(${219.1 - 20.684} ${78 - 20.684})">${tireInner}</g>${truckInner}</g>`;
const controls = [
  ['UP / W', 'THROTTLE'],
  ['DOWN / S', 'BRAKE + REVERSE'],
  ['LEFT RIGHT', 'LEAN IN THE AIR'],
  ['SPACE  H', 'HANDBRAKE  HORN'],
  ['R  B  X', 'RESET  BEAMS  CRASH TEST'],
  ['C  Q E', '3D / 2D CAMERA  ORBIT'],
  ['Z  M  P', 'ZOOM  MUTE  PAUSE'],
  ['TOUCH', 'HOLD THE GAS / BRAKE PEDALS'],
];
let ctl = '';
controls.forEach(([k, v], i) => {
  const y = 193 + i * 12;
  ctl += label(k, 106, y, 1.4, '#ffb070') + label(v, 200, y, 1.4, '#ffffff');
});
const sub = 'SOFT-BODY DRIVING';
const engineLine = 'ENGINE: REAL INLINE-5 RECORDING   TRUCK: ALPHA PHYSICS ENGINE TEST';
const go = 'TAP OR PRESS SPACE TO DRIVE';
write(
  'title.svg',
  svg(
    480,
    360,
    `<rect x="36" y="18" width="408" height="328" rx="12" fill="#0b0f14" fill-opacity="0.88" stroke="#ff7a1a" stroke-width="2.5"/>
${logo(124, 34, 13)}
${label(sub, (480 - textWidth(sub, 2)) / 2, 102, 2, '#ffd2b0')}
${titleTruck(152, 118, 0.65)}
<rect x="80" y="186" width="320" height="1.5" fill="#ffffff" fill-opacity="0.22"/>
${ctl}
${label(go, (480 - textWidth(go, 2)) / 2, 296, 2, '#ffcc66')}
${label(engineLine, (480 - textWidth(engineLine, 1)) / 2, 320, 1, '#8fa3b5', 'rgba(0,0,0,0)')}
${label('MADE WITH SCRATCH.JS', (480 - textWidth('MADE WITH SCRATCH.JS', 1)) / 2, 331, 1, '#8fa3b5', 'rgba(0,0,0,0)')}`,
  ),
);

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
// Engine: three layers re-timed from the inline-5 recording (each a seamless loop + tail).
const TAIL = 0.15;
const engine = buildEngineLayers(path.join(SOURCE, 'i5-loop.wav'), {
  layers: [
    { name: 'idle', rpm: 850, step: 6 },
    { name: 'low', rpm: 1900, step: 2 },
    { name: 'mid', original: true },
  ],
});
const engineLoops = [];
for (const L of engine.layers) {
  const T = Math.round(TAIL * engine.rate);
  const out = new Float64Array(L.samples.length + T);
  out.set(L.samples);
  for (let i = 0; i < T; i++) out[L.samples.length + i] = L.samples[i % L.samples.length];
  write(`engine-${L.name}.wav`, wav(out, engine.rate));
  engineLoops.push({ name: L.name, rpm: Math.round(L.rpm * 10) / 10, len: L.samples.length / engine.rate });
}
const sfx = {};
for (const s of buildSfx()) {
  write(`sfx-${s.name}.wav`, wav(s.samples, SFX_RATE));
  sfx[s.name] = s;
}
let asrc = '// Generated by games/nobe/tools/gen-assets.js — do not edit by hand.\n';
asrc += `export const ENG_RPM = [${engineLoops.map((l) => l.rpm).join(', ')}];\n`;
asrc += `export const ENG_LEN = [${engineLoops.map((l) => Math.round(l.len * 10000) / 10000).join(', ')}];\n`;
asrc += `export const SKID_LEN = ${sfx.skid.loop};\nexport const SCRAPE_LEN = ${sfx.scrape.loop};\nexport const HORN_LEN = ${sfx.horn.loop};\n`;
fs.writeFileSync(path.join(GEN, 'audio.js'), asrc);
console.log(`engine layers: ${engineLoops.map((l) => `${l.name} ${l.rpm} rpm ${l.len.toFixed(3)}s`).join(', ')} (recording runs at ${engine.srcRpm.toFixed(0)} rpm)`);

// ------------------------------------------------------------------ data modules
const banner = '// Generated by games/nobe/tools/gen-assets.js — do not edit by hand.\n';
const r4 = (v) => Math.round(v * 10000) / 10000;
const list = (name, arr) => `export const ${name} = [${arr.map((v) => (typeof v === 'string' ? JSON.stringify(v) : Number.isInteger(v) ? v : r4(v))).join(', ')}];\n`;
const scalar = (name, v) => `export const ${name} = ${JSON.stringify(v)};\n`;

const world = buildWorld();
let wsrc = banner;
wsrc += scalar('T_X0', world.x0) + scalar('T_STEP', world.step) + scalar('T_COUNT', world.ty.length);
wsrc += list('TY', world.ty) + list('TS', world.ts) + list('TC', world.tc) + list('TNX', world.tnx) + list('TNY', world.tny);
wsrc += list('TL2', world.ts.map((s) => world.step * world.step * (1 + s * s)));
wsrc += list('TM', world.tm);
wsrc += scalar('TV_COUNT', world.tv.length) + list('TV_K', world.tv);
wsrc += scalar('BOX_COUNT', world.boxes.length);
wsrc += list('BOX_X1', world.boxes.map((b) => b.x1)) + list('BOX_Y1', world.boxes.map((b) => b.y1));
wsrc += list('BOX_X2', world.boxes.map((b) => b.x2)) + list('BOX_Y2', world.boxes.map((b) => b.y2));
wsrc += list('BOX_COSTUME', world.boxes.map((b) => b.costume));
const structs = [...world.structs].sort((a, b) => a.x - b.x);
const structW = (c) => Number(/width="(\d+(?:\.\d+)?)"/.exec(art.structs[c].svg)[1]);
wsrc += scalar('ST_COUNT', structs.length);
wsrc += list('ST_X', structs.map((s) => s.x)) + list('ST_Y', structs.map((s) => s.y)) + list('ST_W', structs.map((s) => structW(s.costume))) + list('ST_C', structs.map((s) => s.costume));
wsrc += scalar('DECO_COUNT', world.deco.length);
wsrc += list('DECO_X', world.deco.map((d) => d.x)) + list('DECO_Y', world.deco.map((d) => d.y)) + list('DECO_C', world.deco.map((d) => d.costume));
wsrc += list('CHECKPOINTS', world.checkpoints);
wsrc += scalar('CRASH_START', world.crashStart) + scalar('WORLD_END', world.end);
// 3D view: land heights, render vertices, depth rows of decorations, rails along the road
wsrc += list('TLY', world.tly) + list('RY', world.ry);
wsrc += scalar('RAIL_X', RAIL) + scalar('CREEK_X0', CREEK.x0) + scalar('CREEK_X1', CREEK.x1) + scalar('CREEK_WATER', CREEK.water) + scalar('CREEK_BOTTOM', CREEK.bottom) + scalar('CREEK_FAR_BANK', LANDING.top) + scalar('CREEK_NEAR_BANK', KICKER.top);
wsrc += scalar('RV_COUNT', world.rv.length) + list('RV_K', world.rv) + list('RV_KEY', world.rvKey) + list('RV_LAND', world.rvLand) + list('RV_RQ', world.rvRoadQuad) + list('RV_LQ', world.rvLandQuad);
wsrc += scalar('D3_COUNT', world.d3.length);
wsrc += list('D3_X', world.d3.map((d) => d.x)) + list('D3_Y', world.d3.map((d) => d.y)) + list('D3_Z', world.d3.map((d) => d.z));
wsrc += list('D3_C', world.d3.map((d) => d.costume));
wsrc += list('D3_ROW0', [0, 1, 2, 3].map((r) => { const i = world.d3.findIndex((d) => d.row >= r); return i < 0 ? world.d3.length : i; }));
wsrc += scalar('RUN_COUNT', world.runs.length);
wsrc += list('RUN_X0', world.runs.map((r) => r[0])) + list('RUN_X1', world.runs.map((r) => r[1])) + list('RUN_Z', world.runs.map((r) => r[2])) + list('RUN_KIND', world.runs.map((r) => r[3]));
for (const [k, v] of Object.entries(Z3)) wsrc += scalar(`Z3_${k.replace(/[A-Z]/g, (c) => `_${c}`).toUpperCase()}`, v);
fs.writeFileSync(path.join(GEN, 'world.js'), wsrc);

// ------------------------------------------------------------------ vehicles
const LIGHTS = { '!head': -1, '!amber': -2, '!tail': -3, '!reverse': -4 };
const LAYER = { under: 0, paint: 1, glass: 2, body: 3, over: 4 };
const V = {};
const tables = {};
const push = (name, v) => (tables[name] = tables[name] || []).push(v);
const vlist = (name, v) => (V[name] = V[name] || []).push(v);
VEHICLES.forEach((v, vi) => {
  const nodes = v.nodes;
  const tri = v.tris.map((t) => t.slice(0, 3));
  const key = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  const beamIndex = new Map();
  const allBeams = [];
  for (const [a, b, c] of tri) {
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      if (!beamIndex.has(key(p, q))) {
        beamIndex.set(key(p, q), allBeams.length);
        allBeams.push({ a: p, b: q, type: 'body' });
      }
    }
  }
  for (const [a, b, type] of v.beams) {
    if (beamIndex.has(key(a, b))) {
      // a panel edge: just change its type
      allBeams[beamIndex.get(key(a, b))].type = type;
      continue;
    }
    beamIndex.set(key(a, b), allBeams.length);
    allBeams.push({ a, b, type });
  }
  // Rigid beams first, damped (suspension) beams last: the game runs them in two loops so only
  // the few damped beams pay for the damping maths.
  const damped = (bm) => (BEAM_TYPES[bm.type].damp || 0) > 0;
  const ordered = [...allBeams.filter((bm) => !damped(bm)), ...allBeams.filter(damped)];
  allBeams.length = 0;
  allBeams.push(...ordered);
  beamIndex.clear();
  allBeams.forEach((bm, i) => beamIndex.set(key(bm.a, bm.b), i));
  const rigidBeams = allBeams.filter((bm) => !damped(bm)).length;
  // skin points are pinned to the body panel they lie in (barycentric weights)
  const bary = ([x, y], t) => {
    const [a, b, c] = t.map((i) => nodes[i]);
    const det = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    const wa = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / det;
    const wb = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / det;
    return [wa, wb, 1 - wa - wb];
  };
  const triOf = (p) => {
    let best = 0;
    let score = -Infinity;
    tri.forEach((t, i) => {
      const s = Math.min(...bary(p, t));
      if (s > score) {
        score = s;
        best = i;
      }
    });
    return best;
  };
  const anchors = [];
  const pointKey = new Map();
  nodes.forEach(([x, y], i) => pointKey.set(`${x},${y}`, i + 1));
  const point = (p) => {
    const k = `${p[0]},${p[1]}`;
    if (pointKey.has(k)) return pointKey.get(k);
    const t = triOf(p);
    anchors.push({ n: tri[t].map((i) => i + 1), w: bary(p, tri[t]) });
    const idx = nodes.length + anchors.length;
    pointKey.set(k, idx);
    return idx;
  };
  const paths = [];
  const colour = (c) => (c in LIGHTS ? LIGHTS[c] : hex(c));
  let order = 0;
  v.tris.forEach(([a, b, c, paint], i) => {
    if (paint) paths.push({ layer: 1, order: order++, kind: 0, pts: [a + 1, b + 1, c + 1], col: hex(paint), size: 0, parent: i + 1, closed: 0 });
  });
  // Seams between two painted panels need a stroke to hide fill gaps; the outer edges are under
  // the black outline. Chain the seams into a few polylines (fewer pen-down dots = fewer draws).
  {
    const painted = v.tris.map((t) => !!t[3]);
    const owner = new Map();
    const seams = [];
    v.tris.forEach(([a, b, c], i) => {
      if (!painted[i]) return;
      for (const [p, q] of [[a, b], [b, c], [c, a]]) {
        const k = key(p, q);
        if (owner.has(k)) seams.push({ p, q, t: owner.get(k), col: v.tris[i][3] });
        else owner.set(k, i);
      }
    });
    const left = [...seams];
    while (left.length) {
      const first = left.shift();
      const pts = [first.p, first.q];
      const par = [0, first.t + 1];
      for (let grew = true; grew; ) {
        grew = false;
        const end = pts[pts.length - 1];
        const j = left.findIndex((e) => e.p === end || e.q === end);
        if (j >= 0) {
          const e = left.splice(j, 1)[0];
          pts.push(e.p === end ? e.q : e.p);
          par.push(e.t + 1);
          grew = true;
        }
      }
      paths.push({ layer: 1, order: order++, kind: 2, pts: pts.map((n) => n + 1), segParents: par, col: hex(first.col), size: 2.6, parent: 0, closed: 0 });
    }
  }
  for (const part of v.skin) {
    const layer = LAYER[part.layer || 'body'];
    if (part.outline) {
      const ol = [...v.outline, v.outline[0]];
      const par = [0];
      for (let i = 1; i < ol.length; i++) {
        const t = tri.findIndex((tt) => tt.includes(ol[i - 1]) && tt.includes(ol[i]));
        if (t < 0) throw new Error(`${v.name}: outline edge ${ol[i - 1]}-${ol[i]} is not a panel edge`);
        par.push(t + 1);
      }
      paths.push({ layer, order: order++, kind: 2, pts: ol.map((n) => n + 1), segParents: par, col: hex(part.col), size: part.size, parent: 0, closed: 0 });
      continue;
    }
    const pts = part.fill || part.stroke || [part.dot];
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const parent = layer === LAYER.body || layer === LAYER.glass ? triOf([cx, cy]) + 1 : 0;
    if (part.fill) {
      const idx = part.fill.map(point);
      for (let i = 1; i < idx.length - 1; i++) paths.push({ layer, order: order++, kind: 0, pts: [idx[0], idx[i], idx[i + 1]], col: colour(part.col), size: 0, parent, closed: 0 });
    } else if (part.stroke) {
      paths.push({ layer, order: order++, kind: 1, pts: part.stroke.map(point), col: colour(part.col), size: part.size, parent, closed: part.closed ? 1 : 0 });
    } else {
      paths.push({ layer, order: order++, kind: 1, pts: [point(part.dot)], col: colour(part.col), size: part.size, parent, closed: 0 });
    }
  }
  paths.sort((p, q) => p.layer - q.layer || p.order - q.order);
  const layerStart = (L) => {
    const i = paths.findIndex((p) => p.layer >= L);
    return i < 0 ? paths.length : i;
  };
  // the see-through cab glass: a costume stamped at node `from`, turned with the line from -> to
  const g = v.glass;
  const [fx, fy] = nodes[g.from];
  const [tx, ty] = nodes[g.to];
  const gx = g.pts.map(([x]) => x - fx);
  const gy = g.pts.map(([, y]) => y - fy);
  const minX = Math.min(...gx);
  const maxY = Math.max(...gy);
  const gw = Math.ceil(Math.max(...gx) - minX) + 1;
  const gh = Math.ceil(maxY - Math.min(...gy)) + 1;
  const gpts = g.pts.map(([x, y]) => `${r1(x - fx - minX + 0.5)},${r1(maxY - (y - fy) + 0.5)}`).join(' ');
  add(`glass${vi}`, `glass-${vi}.svg`, svg(gw, gh, `<polygon points="${gpts}" fill="${g.col}" fill-opacity="${g.opacity}"/>`), [r1(-minX + 0.5), r1(maxY + 0.5)]);
  // which panels hold the glass (when one breaks, the window shatters)
  const glassTris = v.tris.map((t) => (t[3] === null ? 1 : 0));

  vlist('name', v.name);
  vlist('node0', (tables.VN_X || []).length);
  vlist('nodes', nodes.length);
  vlist('beam0', (tables.VB_A || []).length);
  vlist('beams', allBeams.length);
  vlist('rigid', rigidBeams);
  vlist('tri0', (tables.VT_A || []).length);
  vlist('tris', tri.length);
  vlist('anc0', (tables.VA_A || []).length);
  vlist('ancs', anchors.length);
  vlist('path0', (tables.VP_START || []).length);
  vlist('paths', paths.length);
  vlist('layerPaint', layerStart(LAYER.paint));
  vlist('layerGlass', layerStart(LAYER.glass));
  vlist('layerBody', layerStart(LAYER.body));
  vlist('layerOver', layerStart(LAYER.over));
  vlist('wheel0', (tables.VW_NODE || []).length);
  vlist('wheels', v.wheels.length);
  vlist('power', v.power);
  vlist('brake', v.brake);
  vlist('grip', v.grip);
  vlist('idle', v.engine.idle);
  vlist('redline', v.engine.redline);
  vlist('stall', v.engine.stall);
  vlist('gear0', (tables.VG_RATIO || []).length);
  vlist('gears', v.engine.gears.length);
  vlist('reverse', v.engine.reverse * v.engine.final);
  vlist('pitch', v.engine.pitch);
  vlist('lightHead', point(v.lights.head));
  vlist('lightTail', point(v.lights.tail));
  vlist('glassFrom', g.from + 1);
  vlist('glassTo', g.to + 1);
  vlist('glassAngle', (Math.atan2(ty - fy, tx - fx) * 180) / Math.PI);
  vlist('scale', SCALE);
  for (const r of v.engine.gears) push('VG_RATIO', r * v.engine.final);
  for (const [x, y, m] of nodes) {
    push('VN_X', x);
    push('VN_Y', y);
    push('VN_INV', 1 / (m || 1));
  }
  for (const bm of allBeams) {
    const t = BEAM_TYPES[bm.type];
    push('VB_A', bm.a + 1);
    push('VB_B', bm.b + 1);
    push('VB_K', t.k);
    push('VB_YIELD', t.yield);
    push('VB_BREAK', t.break);
    push('VB_DAMP', t.damp || 0);
  }
  tri.forEach(([a, b, c], i) => {
    push('VT_A', a + 1);
    push('VT_B', b + 1);
    push('VT_C', c + 1);
    push('VT_E1', beamIndex.get(key(a, b)) + 1);
    push('VT_E2', beamIndex.get(key(b, c)) + 1);
    push('VT_E3', beamIndex.get(key(c, a)) + 1);
    push('VT_GLASS', glassTris[i]);
  });
  for (const an of anchors) {
    push('VA_A', an.n[0]);
    push('VA_B', an.n[1]);
    push('VA_C', an.n[2]);
    push('VA_WA', an.w[0]);
    push('VA_WB', an.w[1]);
    push('VA_WC', an.w[2]);
  }
  // rest position of every screen point (nodes, then anchors) for the fill constants
  const restPt = (idx) => {
    if (idx <= nodes.length) return nodes[idx - 1];
    const an = anchors[idx - nodes.length - 1];
    const [A, B, C] = an.n.map((n) => nodes[n - 1]);
    return [A[0] * an.w[0] + B[0] * an.w[1] + C[0] * an.w[2], A[1] * an.w[0] + B[1] * an.w[1] + C[1] * an.w[2]];
  };
  for (const p of paths) {
    let ia = 0;
    let ib = 0;
    let ic = 0;
    let per = 1;
    if (p.kind === 0) {
      const [A, B, C] = p.pts.map(restPt);
      const la = Math.hypot(B[0] - C[0], B[1] - C[1]);
      const lb = Math.hypot(C[0] - A[0], C[1] - A[1]);
      const lc = Math.hypot(A[0] - B[0], A[1] - B[1]);
      per = la + lb + lc;
      ia = la / per;
      ib = lb / per;
      ic = lc / per;
    }
    push('VP_IA', ia);
    push('VP_IB', ib);
    push('VP_IC', ic);
    push('VP_PER', per);
    push('VP_START', (tables.VP_PTS || []).length);
    push('VP_LEN', p.pts.length);
    push('VP_COL', p.col);
    push('VP_SIZE', p.size);
    push('VP_KIND', p.kind);
    push('VP_PARENT', p.parent);
    push('VP_CLOSED', p.closed);
    p.pts.forEach((q, k) => {
      push('VP_PTS', q);
      push('VP_SEGP', p.segParents ? p.segParents[k] : 0);
    });
  }
  for (const w of v.wheels) {
    push('VW_NODE', w.node + 1);
    push('VW_R', w.r);
    push('VW_DRIVE', w.drive ? 1 : 0);
  }
  // 3D view: one face per outline edge (the side view extruded across the width), with a base
  // colour and brightness (the game shades it by how it faces the sun), the panel it belongs to,
  // and painted details (lamps) on some faces
  const RIM = { body: [0, BODY_HEX], glass: [1, '#8fa3b2'], bed: [2, '#2a2a2a'], front: [3, '#262626'], rear: [4, BODY_HEX], under: [5, '#1c1c1c'] };
  const ol = [...v.outline, v.outline[0]];
  const edgeIndex = new Map();
  vlist('rim0', (tables.VO_A || []).length);
  vlist('rims', ol.length - 1);
  for (let i = 0; i < ol.length - 1; i++) {
    const a = ol[i];
    const b = ol[i + 1];
    const [kind, col] = RIM[v.rim[`${a}-${b}`] || 'under'];
    const c = hex(col);
    edgeIndex.set(`${a}-${b}`, i);
    push('VO_A', a + 1);
    push('VO_B', b + 1);
    push('VO_KIND', kind);
    push('VO_COL', c);
    push('VO_BRI', Math.round((Math.max(c >> 16, (c >> 8) & 255, c & 255) / 255) * 1000) / 10);
    push('VO_PAR', tri.findIndex((t) => t.includes(a) && t.includes(b)) + 1);
    push('VO_RLEN', Math.hypot(nodes[b][0] - nodes[a][0], nodes[b][1] - nodes[a][1]));
    // faces whose outward normal points down at rest (wheel arches, rocker): never seen from above
    // while the truck is upright, so the game skips their test then. (Outline is clockwise: the
    // outward normal of edge (dx, dy) is (-dy, dx).)
    push('VO_DOWN', nodes[b][0] - nodes[a][0] < -0.3 * Math.hypot(nodes[b][0] - nodes[a][0], nodes[b][1] - nodes[a][1]) ? 1 : 0);
  }
  vlist('detail0', (tables.VD_EDGE || []).length);
  vlist('details', v.details.length);
  for (const d of v.details) {
    push('VD_EDGE', edgeIndex.get(d.edge) + 1);
    push('VD_T0', d.t[0]);
    push('VD_T1', d.t[1]);
    push('VD_Z0', d.z[0] * Z3.halfWidth);
    push('VD_Z1', d.z[1] * Z3.halfWidth);
    push('VD_SIZE', d.size * SCALE);
    push('VD_COL', hex(d.col));
  }
  // damage display: the truck's silhouette in green (the game shifts its hue toward red)
  {
    const sc = 0.4;
    const xs = nodes.map((nd) => nd[0] * sc);
    const ys = nodes.map((nd) => nd[1] * sc);
    const minX = Math.min(...xs) - 3;
    const maxY = Math.max(...ys) + 3;
    const P = (i) => `${r1(xs[i] - minX)},${r1(maxY - ys[i])}`;
    const w = Math.ceil(Math.max(...xs) - minX + 3);
    const h = Math.ceil(maxY + 3);
    const cab = v.tris.filter((t) => t[3] === null).map((t) => `<polygon points="${t.slice(0, 3).map(P).join(' ')}" fill="#3fbf5f" fill-opacity="0.45"/>`).join('');
    const body = `<polygon points="${v.outline.map(P).join(' ')}" fill="#3fbf5f" stroke="#0b2a14" stroke-width="1.2" stroke-linejoin="round"/>`;
    const wheels = v.wheels.map((wh) => `<circle cx="${r1(xs[wh.node] - minX)}" cy="${r1(maxY - ys[wh.node])}" r="${r1(wh.r * sc)}" fill="#0b2a14"/>`).join('');
    add(`mini${vi}`, `mini-${vi}.svg`, svg(w, h, cab + wheels + body), [r1(-minX), r1(maxY - 30 * sc)]);
  }
  console.log(`${v.name}: ${nodes.length} nodes, ${allBeams.length} beams, ${tri.length} panels, ${anchors.length} skin anchors, ${paths.length} skin paths, ${v.wheels.length} wheels`);
});
let vsrc = banner;
vsrc += scalar('VEH_COUNT', VEHICLES.length);
const vnames = {
  name: 'VEH_NAME', node0: 'VEH_NODE0', nodes: 'VEH_NODES', beam0: 'VEH_BEAM0', beams: 'VEH_BEAMS', rigid: 'VEH_RIGID', tri0: 'VEH_TRI0', tris: 'VEH_TRIS',
  anc0: 'VEH_ANC0', ancs: 'VEH_ANCS', path0: 'VEH_PATH0', paths: 'VEH_PATHS', layerPaint: 'VEH_LAYER_PAINT', layerGlass: 'VEH_LAYER_GLASS', layerBody: 'VEH_LAYER_BODY', layerOver: 'VEH_LAYER_OVER',
  rim0: 'VEH_RIM0', rims: 'VEH_RIMS', detail0: 'VEH_DETAIL0', details: 'VEH_DETAILS',
  wheel0: 'VEH_WHEEL0', wheels: 'VEH_WHEELS', power: 'VEH_POWER', brake: 'VEH_BRAKE', grip: 'VEH_GRIP',
  idle: 'VEH_IDLE', redline: 'VEH_REDLINE', stall: 'VEH_STALL', gear0: 'VEH_GEAR0', gears: 'VEH_GEARS', reverse: 'VEH_REVERSE', pitch: 'VEH_PITCH',
  lightHead: 'VEH_LIGHT_HEAD', lightTail: 'VEH_LIGHT_TAIL', glassFrom: 'VEH_GLASS_FROM', glassTo: 'VEH_GLASS_TO', glassAngle: 'VEH_GLASS_ANGLE', scale: 'VEH_SCALE',
};
for (const [k, n] of Object.entries(vnames)) vsrc += list(n, V[k]);
for (const [n, arr] of Object.entries(tables)) vsrc += list(n, arr);
fs.writeFileSync(path.join(GEN, 'vehicles.js'), vsrc);

let csrc = banner + `export const NOBE_COSTUMES = ${JSON.stringify(costumes, null, 0).replace(/},{/g, '},\n  {')};\n`;
csrc += `export const MATERIAL_NAMES = ${JSON.stringify(MATERIALS)};\n`;
csrc += `export const W3_FIRST = ${W3_FIRST};\nexport const W3_TREAD = ${W3_TREAD};\nexport const W3_SPIN = ${W3_SPIN};\nexport const W3_LEVELS = ${W3_SQUASH.length};\nexport const W3_SQUASH = ${JSON.stringify(W3_SQUASH)};\n`;
fs.writeFileSync(path.join(GEN, 'costumes.js'), csrc);
console.log(`wrote ${costumes.length} costumes, world with ${world.ty.length} terrain samples, ${world.boxes.length} boxes, ${structs.length} structures, ${world.deco.length} decorations`);
