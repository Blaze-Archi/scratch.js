// Generates every asset and data table for Nobe:
//   games/nobe/assets/*.svg|*.wav   costumes, backdrop and sounds
//   games/nobe/gen/world.js         terrain heightfield, props, decorations, checkpoints
//   games/nobe/gen/vehicles.js      node/beam/triangle/wheel tables for every vehicle
//   games/nobe/gen/costumes.js      costume list for the Nobe sprite
// Run:  node games/nobe/tools/gen-assets.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VEHICLES } from './vehicles.js';
import { buildWorld } from './world.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const ASSETS = path.join(root, 'assets');
const GEN = path.join(root, 'gen');
fs.mkdirSync(ASSETS, { recursive: true });
fs.mkdirSync(GEN, { recursive: true });

const r1 = (v) => Math.round(v * 10) / 10;
const write = (name, data) => fs.writeFileSync(path.join(ASSETS, name), data);
const svg = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;

// ------------------------------------------------------------------ pixel font (5x7)
const FONT = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10011', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ',': ['00000', '00000', '00000', '00000', '01100', '00100', '01000'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '?': ['01110', '10001', '00001', '00110', '00100', '00000', '00100'],
  '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
  ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
  "'": ['00100', '00100', '01000', '00000', '00000', '00000', '00000'],
  '=': ['00000', '00000', '11111', '00000', '11111', '00000', '00000'],
  '>': ['01000', '00100', '00010', '00001', '00010', '00100', '01000'],
  '<': ['00010', '00100', '01000', '10000', '01000', '00100', '00010'],
  '#': ['01010', '01010', '11111', '01010', '11111', '01010', '01010'],
};

/** SVG path for `text` in the pixel font, origin at the top-left, `px` units per font pixel. */
function textPath(text, x0, y0, px, advance = 6) {
  let d = '';
  let x = x0;
  for (const ch of text.toUpperCase()) {
    const g = FONT[ch];
    if (g) {
      g.forEach((row, r) => {
        for (let c = 0; c < 5; c++) {
          if (row[c] === '1') d += `M${r1(x + c * px)} ${r1(y0 + r * px)}h${px}v${px}h-${px}z`;
        }
      });
    }
    x += advance * px;
  }
  return d;
}
const textWidth = (text, px, advance = 6) => text.length * advance * px - px;
function label(text, x, y, px, fill = '#fff', shadow = 'rgba(0,0,0,0.45)', advance = 6) {
  const d = textPath(text, x, y, px, advance);
  const s = textPath(text, x + px * 0.5, y + px * 0.5, px, advance);
  return `<path d="${s}" fill="${shadow}"/><path d="${d}" fill="${fill}"/>`;
}

const costumes = [];
// Big transparent canvas: keeps Scratch's sprite fencing from clamping pen lines near the edges.
write('pen.svg', svg(800, 800, '<rect width="800" height="800" fill="#fff" fill-opacity="0"/>'));
costumes.push({ name: 'pen', file: 'assets/pen.svg', center: [400, 400] });

// Glyph costumes (12x16, origin at left-middle). Names are the characters themselves.
const glyphNames = [];
for (const ch of Object.keys(FONT)) {
  const file = `glyph-${ch.charCodeAt(0)}.svg`;
  write(file, svg(12, 16, label(ch, 0, 1, 2)));
  costumes.push({ name: ch, file: `assets/${file}`, center: [0, 8] });
  glyphNames.push(ch);
}

// ------------------------------------------------------------------ backdrop: sky
write(
  'sky.svg',
  svg(
    480,
    360,
    `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#4aa3e0"/><stop offset="0.65" stop-color="#a9d8f2"/><stop offset="1" stop-color="#e7f4fb"/></linearGradient>
<radialGradient id="s" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff8d0"/><stop offset="0.35" stop-color="#fff1a8" stop-opacity="0.9"/><stop offset="1" stop-color="#fff1a8" stop-opacity="0"/></radialGradient></defs>
<rect width="480" height="360" fill="url(#g)"/>
<circle cx="392" cy="62" r="54" fill="url(#s)"/><circle cx="392" cy="62" r="20" fill="#fffbe6"/>
<g fill="#fff" fill-opacity="0.85"><ellipse cx="86" cy="58" rx="38" ry="12"/><ellipse cx="108" cy="50" rx="24" ry="14"/><ellipse cx="68" cy="52" rx="18" ry="10"/>
<ellipse cx="250" cy="92" rx="30" ry="9"/><ellipse cx="268" cy="86" rx="18" ry="10"/></g>`,
  ),
);

// ------------------------------------------------------------------ parallax layers
function periodicRidge(w, h, base, amps, seed) {
  // sum of sines with periods dividing 480 -> tiles seamlessly every 480px
  let d = `M0 ${h}`;
  for (let x = 0; x <= w; x += 8) {
    let y = base;
    amps.forEach(([a, k, ph], i) => {
      y -= a * Math.sin((2 * Math.PI * k * x) / 480 + ph + seed * i);
    });
    d += `L${x} ${r1(y)}`;
  }
  return d + `L${w} ${h}Z`;
}
write(
  'far.svg',
  svg(
    520,
    200,
    `<path d="${periodicRidge(520, 200, 120, [[38, 1, 0.3], [22, 3, 1.1], [10, 7, 2.2]], 0.7)}" fill="#9db9d1"/>
<path d="${periodicRidge(520, 200, 150, [[22, 2, 2.0], [12, 5, 0.4], [6, 11, 1.5]], 1.3)}" fill="#86a6c2"/>`,
  ),
);
costumes.push({ name: 'far', file: 'assets/far.svg', center: [260, 200] });
function treeRow(w, h, n, seed) {
  let out = '';
  for (let i = 0; i < n; i++) {
    const x = ((i * 480) / (n / 2) + seed * 37) % 480;
    for (const off of [0, 480]) {
      const cx = x + off;
      if (cx > w + 20) continue;
      const s = 0.7 + ((i * 7919) % 10) / 20;
      out += `<path d="M${r1(cx)} ${r1(h - 36 * s - 20)}l${r1(9 * s)} ${r1(24 * s)}h${r1(-18 * s)}z" fill="#3f7d48"/>`;
    }
  }
  return out;
}
write(
  'mid.svg',
  svg(
    520,
    150,
    `<path d="${periodicRidge(520, 150, 90, [[20, 1, 1.4], [12, 2, 0.2], [6, 6, 2.8]], 0.4)}" fill="#7fb874"/>
${treeRow(520, 150, 8, 3)}
<path d="${periodicRidge(520, 150, 118, [[10, 2, 0.9], [6, 5, 1.9]], 2.1)}" fill="#6aa862"/>`,
  ),
);
costumes.push({ name: 'mid', file: 'assets/mid.svg', center: [260, 150] });

// ------------------------------------------------------------------ decorations (origin bottom-middle)
const deco = {
  pine: svg(
    44,
    86,
    `<rect x="19" y="66" width="6" height="20" fill="#6b4a2b"/>
<path d="M22 2 L40 34 H30 L42 56 H31 L44 74 H0 L13 56 H2 L14 34 H4 Z" fill="#2f7a43"/>
<path d="M22 2 L31 18 L22 14 Z M22 30 L33 44 L22 40 Z" fill="#3f9455"/>`,
  ),
  oak: svg(
    60,
    76,
    `<rect x="26" y="48" width="8" height="28" fill="#6b4a2b"/>
<circle cx="30" cy="30" r="22" fill="#3c8f47"/><circle cx="16" cy="40" r="14" fill="#3c8f47"/><circle cx="44" cy="40" r="14" fill="#357f3f"/>
<circle cx="24" cy="22" r="9" fill="#4ca85a"/>`,
  ),
  bush: svg(46, 22, '<ellipse cx="14" cy="14" rx="14" ry="9" fill="#3c8f47"/><ellipse cx="30" cy="12" rx="16" ry="11" fill="#4ca85a"/>'),
  flag: svg(
    40,
    70,
    `<rect x="4" y="2" width="3" height="68" fill="#555"/>
<path d="M7 3h30v20H7z" fill="#fff"/>${[0, 1, 2, 3, 4].map((c) => [0, 1].map((r) => ((c + r) % 2 ? '' : `<rect x="${7 + c * 6}" y="${3 + r * 10}" width="6" height="10" fill="#222"/>`)).join('')).join('')}`,
  ),
  cone: svg(22, 26, '<path d="M8 2h6l7 22H1z" fill="#ff7a1a"/><path d="M6 10h10l1.4 5H4.6z" fill="#fff"/><rect y="22" width="22" height="4" rx="1" fill="#e0610d"/>'),
  sign_nobe: svg(
    96,
    78,
    `<rect x="14" y="40" width="5" height="38" fill="#5b5f66"/><rect x="77" y="40" width="5" height="38" fill="#5b5f66"/>
<rect x="2" y="2" width="92" height="42" rx="6" fill="#D97757" stroke="#8a3f24" stroke-width="3"/>${label('NOBE', 18, 13, 3.4, '#fff', 'rgba(0,0,0,0.3)')}`,
  ),
  sign_jump: svg(
    80,
    74,
    `<rect x="37" y="36" width="6" height="38" fill="#5b5f66"/>
<path d="M40 2 L78 38 H2 Z" fill="#ffcc00" stroke="#222" stroke-width="3" stroke-linejoin="round"/>${label('JUMP', 21, 22, 2, '#222', 'rgba(0,0,0,0)')}`,
  ),
  sign_crash: svg(
    120,
    84,
    `<rect x="20" y="44" width="6" height="40" fill="#5b5f66"/><rect x="94" y="44" width="6" height="40" fill="#5b5f66"/>
<rect x="2" y="2" width="116" height="46" rx="5" fill="#222" stroke="#ffcc00" stroke-width="4"/>${label('CRASH', 15, 9, 2.4, '#ffcc00', 'rgba(0,0,0,0)')}${label('TEST >', 24, 28, 2, '#fff', 'rgba(0,0,0,0)')}`,
  ),
  sign_hill: svg(
    86,
    74,
    `<rect x="40" y="38" width="6" height="36" fill="#5b5f66"/>
<rect x="6" y="4" width="74" height="36" rx="4" fill="#2e7d32" stroke="#fff" stroke-width="3"/>${label('HILL', 20, 12, 2.4, '#fff', 'rgba(0,0,0,0.2)')}`,
  ),
};
for (const [name, body] of Object.entries(deco)) {
  write(`deco-${name}.svg`, body);
  const m = /width="(\d+)" height="(\d+)"/.exec(body);
  costumes.push({ name, file: `assets/deco-${name}.svg`, center: [Number(m[1]) / 2, Number(m[2])] });
}

// ------------------------------------------------------------------ props (collision boxes, origin bottom-middle)
function hazard(w, y, h) {
  let s = `<rect x="0" y="${y}" width="${w}" height="${h}" fill="#ffcc00"/>`;
  for (let x = -h; x < w; x += 16) s += `<path d="M${x} ${y + h}l${h} -${h}h8l-${h} ${h}z" fill="#222"/>`;
  return s;
}
const props = {
  wall: [64, 240, `<rect width="64" height="240" fill="#b8b6ae"/>${[40, 90, 140, 190].map((y) => `<rect y="${y}" width="64" height="2" fill="#9c9a92"/>`).join('')}
<rect x="30" width="2" height="240" fill="#a6a49c"/>${hazard(64, 214, 18)}<rect width="64" height="240" fill="none" stroke="#7d7b74" stroke-width="3"/>`],
  block: [56, 34, `<rect width="56" height="34" rx="3" fill="#bdbab2"/><rect x="3" y="3" width="50" height="6" rx="2" fill="#d4d1ca"/>${hazard(56, 26, 8)}<rect width="56" height="34" rx="3" fill="none" stroke="#7d7b74" stroke-width="2"/>`],
  pillar: [26, 150, `<rect width="26" height="150" fill="#c3c0b8"/><rect x="4" width="5" height="150" fill="#d7d4cd"/>${hazard(26, 0, 14)}<rect width="26" height="150" fill="none" stroke="#7d7b74" stroke-width="2"/>`],
};
for (const [name, [w, h, body]] of Object.entries(props)) {
  write(`prop-${name}.svg`, svg(w, h, body));
  costumes.push({ name, file: `assets/prop-${name}.svg`, center: [w / 2, h] });
}

// ------------------------------------------------------------------ HUD
write(
  'hud.svg',
  svg(
    198,
    70,
    `<rect x="1" y="1" width="196" height="68" rx="9" fill="#10161d" fill-opacity="0.62" stroke="#ffffff" stroke-opacity="0.25" stroke-width="2"/>
${label('SPEED', 10, 9, 2, '#9fd3ff')}${label('DAMAGE', 10, 29, 2, '#ffb59f')}${label('BEAMS', 10, 49, 2, '#b6f5c8')}`,
  ),
);
costumes.push({ name: 'hud', file: 'assets/hud.svg', center: [0, 0] });
const hint = 'ARROWS DRIVE  SPACE BRAKE  R RESET  B BEAMS  X CRASH TEST  1-3 CAR';
write('hint.svg', svg(476, 18, `<rect width="476" height="18" rx="5" fill="#10161d" fill-opacity="0.55"/>${label(hint, (476 - textWidth(hint, 1.2)) / 2, 5, 1.2, '#e8eef5', 'rgba(0,0,0,0)')}`));
costumes.push({ name: 'hint', file: 'assets/hint.svg', center: [238, 9] });

// ------------------------------------------------------------------ touch controls (phones, tablets, touch Chromebooks)
function pedal(text, fill, dark) {
  const w = 92;
  const h = 84;
  let body = `<rect x="2" y="2" width="${w - 4}" height="${h - 4}" rx="14" fill="${fill}" stroke="${dark}" stroke-width="4"/>`;
  for (let i = 0; i < 3; i++) body += `<rect x="16" y="${13 + i * 12}" width="${w - 32}" height="6" rx="3" fill="#ffffff" fill-opacity="0.38"/>`;
  body += label(text, (w - textWidth(text, 2)) / 2, 57, 2, '#ffffff', 'rgba(0,0,0,0.35)');
  return svg(w, h, body);
}
write('pedal-gas.svg', pedal('GAS', '#3daa5c', '#1f5c30'));
costumes.push({ name: 'pedal_gas', file: 'assets/pedal-gas.svg', center: [46, 42] });
write('pedal-brake.svg', pedal('BRAKE', '#d9534f', '#7a2422'));
costumes.push({ name: 'pedal_brake', file: 'assets/pedal-brake.svg', center: [46, 42] });
for (const [name, text, color] of [
  ['reset', 'RESET', '#ffffff'],
  ['beams', 'BEAMS', '#b6f5c8'],
  ['crash', 'CRASH', '#ffcc66'],
  ['car', 'CAR', '#9fd3ff'],
  ['help', 'HELP', '#ffffff'],
]) {
  const w = 58;
  const h = 32;
  write(
    `btn-${name}.svg`,
    svg(w, h, `<rect x="1.5" y="1.5" width="${w - 3}" height="${h - 3}" rx="8" fill="#10161d" fill-opacity="0.72" stroke="#ffffff" stroke-opacity="0.55" stroke-width="2"/>${label(text, (w - textWidth(text, 1.6)) / 2, (h - 7 * 1.6) / 2, 1.6, color, 'rgba(0,0,0,0)')}`),
  );
  costumes.push({ name: `btn_${name}`, file: `assets/btn-${name}.svg`, center: [w / 2, h / 2] });
}

// ------------------------------------------------------------------ title card (node & beam logo)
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
    for (const [i, j] of L.b) {
      beams += `<line x1="${r1(p[i][0])}" y1="${r1(p[i][1])}" x2="${r1(p[j][0])}" y2="${r1(p[j][1])}"/>`;
    }
    for (const [px, py] of p) nodes += `<circle cx="${r1(px)}" cy="${r1(py)}" r="${r1(s * 0.22)}"/>`;
    x += 4.6 * s;
  }
  return `<g stroke="#5a2a17" stroke-width="${r1(s * 0.34)}" stroke-linecap="round" transform="translate(3,4)" opacity="0.35">${beams}</g>
<g stroke="#D97757" stroke-width="${r1(s * 0.28)}" stroke-linecap="round">${beams}</g>
<g fill="#fff" stroke="#3b1a0e" stroke-width="${r1(s * 0.08)}">${nodes}</g>`;
}
const controls = [
  ['UP / W', 'THROTTLE'],
  ['DOWN / S', 'BRAKE + REVERSE'],
  ['LEFT RIGHT', 'LEAN IN THE AIR'],
  ['SPACE', 'HANDBRAKE'],
  ['R  B  X', 'RESET  BEAMS  CRASH'],
  ['1 2 3', 'SEDAN TRUCK BUGGY'],
  ['H', 'THIS HELP'],
  ['TOUCH', 'HOLD GAS / BRAKE PEDALS'],
  ['', 'PEDALS TILT YOU IN AIR'],
];
let ctl = '';
controls.forEach(([k, v], i) => {
  const y = 172 + i * 14;
  ctl += label(k, 112, y, 1.5, '#ffcc66') + label(v, 214, y, 1.5, '#ffffff');
});
const sub = 'SOFT-BODY PHYSICS IN SCRATCH';
const foot = 'MADE WITH SCRATCH.JS';
const go = 'TAP OR PRESS SPACE TO DRIVE';
write(
  'title.svg',
  svg(
    480,
    360,
    `<rect x="40" y="26" width="400" height="314" rx="18" fill="#0f1720" fill-opacity="0.82" stroke="#D97757" stroke-width="3"/>
${logo(118, 48, 15)}
${label(sub, (480 - textWidth(sub, 2)) / 2, 134, 2, '#ffd9c9')}
<rect x="96" y="160" width="288" height="1.5" fill="#ffffff" fill-opacity="0.25"/>
${ctl}
${label(go, (480 - textWidth(go, 2)) / 2, 304, 2, '#ffcc66')}
${label(foot, (480 - textWidth(foot, 1.2)) / 2, 324, 1.2, '#8fa3b5', 'rgba(0,0,0,0)')}`,
  ),
);

// ------------------------------------------------------------------ sounds (16-bit mono WAV)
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
let seed = 1234567;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1;
{
  // engine: 22 periods of a 55.125 Hz "four-stroke" waveform -> loops seamlessly
  const rate = 22050;
  const period = 400;
  const n = period * 22;
  const out = [];
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const ph = (i % period) / period;
    const firing = Math.exp(-((ph * 4) % 1) * 5) * 0.9; // 4 pulses per cycle
    const saw = 1 - 2 * ph;
    const v = 0.45 * firing + 0.25 * saw + 0.18 * Math.sin(2 * Math.PI * 2 * ph) + 0.06 * rnd();
    lp += (v - lp) * 0.35;
    out.push(lp * 0.55);
  }
  write('engine.wav', wav(out, rate));
}
{
  // crash: noise burst + low thump + metallic ring
  const rate = 22050;
  const n = Math.floor(rate * 0.7);
  const out = [];
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const noise = rnd();
    lp += (noise - lp) * 0.25;
    const thump = Math.sin(2 * Math.PI * (70 - 40 * t) * t) * Math.exp(-t * 9);
    const ring = (Math.sin(2 * Math.PI * 1170 * t) + 0.6 * Math.sin(2 * Math.PI * 1730 * t)) * Math.exp(-t * 14) * 0.18;
    const crunch = lp * Math.exp(-t * 6) * 0.9 + noise * Math.exp(-t * 30) * 0.4;
    out.push((thump * 0.8 + ring + crunch) * Math.min(1, t * 400) * 0.8);
  }
  write('crash.wav', wav(out, rate));
}
{
  // short "click" for UI
  const rate = 22050;
  const n = Math.floor(rate * 0.08);
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    out.push(Math.sin(2 * Math.PI * 880 * t) * Math.exp(-t * 60) * 0.5);
  }
  write('click.wav', wav(out, rate));
}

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
wsrc += scalar('BOX_COUNT', world.boxes.length);
wsrc += list('BOX_X1', world.boxes.map((b) => b.x1)) + list('BOX_Y1', world.boxes.map((b) => b.y1));
wsrc += list('BOX_X2', world.boxes.map((b) => b.x2)) + list('BOX_Y2', world.boxes.map((b) => b.y2));
wsrc += list('BOX_COSTUME', world.boxes.map((b) => b.costume));
wsrc += scalar('DECO_COUNT', world.deco.length);
wsrc += list('DECO_X', world.deco.map((d) => d.x)) + list('DECO_Y', world.deco.map((d) => d.y)) + list('DECO_C', world.deco.map((d) => d.costume));
wsrc += list('CHECKPOINTS', world.checkpoints);
wsrc += scalar('CRASH_START', world.crashStart) + scalar('WORLD_END', world.end);
fs.writeFileSync(path.join(GEN, 'world.js'), wsrc);

// vehicles: flatten into parallel tables
const V = { name: [], node0: [], nodes: [], beam0: [], beams: [], tri0: [], tris: [], line0: [], lines: [], wheel0: [], wheels: [], power: [], maxSpin: [], grip: [], color: [], dark: [], glass: [], lightF: [], lightR: [] };
const N = { x: [], y: [], inv: [] };
const B = { a: [], b: [], k: [], yld: [], brk: [], damp: [] };
const T = { a: [], b: [], c: [], e1: [], e2: [], e3: [], col: [] };
const W = { n: [], r: [], drive: [] };
const L = { beam: [], size: [], col: [] };
for (const v of VEHICLES) {
  const beams = v.beams.map(([a, b, type]) => ({ a, b, type }));
  const key = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  const beamIndex = new Map(beams.map((bm, i) => [key(bm.a, bm.b), i]));
  // every triangle edge must be a beam
  for (const [a, b, c] of v.tris) {
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      if (!beamIndex.has(key(p, q))) {
        beamIndex.set(key(p, q), beams.length);
        beams.push({ a: p, b: q, type: 'body' });
      }
    }
  }
  for (const [a, b] of v.lines || []) {
    if (!beamIndex.has(key(a, b))) {
      beamIndex.set(key(a, b), beams.length);
      beams.push({ a, b, type: 'brace' });
    }
  }
  V.name.push(v.name);
  V.node0.push(N.x.length);
  V.nodes.push(v.nodes.length);
  V.beam0.push(B.a.length);
  V.beams.push(beams.length);
  V.tri0.push(T.a.length);
  V.tris.push(v.tris.length);
  V.line0.push(L.beam.length);
  V.lines.push((v.lines || []).length);
  V.wheel0.push(W.n.length);
  V.wheels.push(v.wheels.length);
  V.power.push(v.power);
  V.maxSpin.push(v.maxSpin);
  V.grip.push(v.grip);
  V.color.push(v.color);
  V.dark.push(v.dark);
  V.glass.push(v.glass);
  V.lightF.push(v.lightF + 1);
  V.lightR.push(v.lightR + 1);
  for (const [x, y, m] of v.nodes) {
    N.x.push(x);
    N.y.push(y);
    N.inv.push(1 / (m || 1));
  }
  for (const bm of beams) {
    const t = v.beamTypes[bm.type];
    B.a.push(bm.a + 1);
    B.b.push(bm.b + 1);
    B.k.push(t.k);
    B.yld.push(t.yield);
    B.brk.push(t.break);
    B.damp.push(t.damp || 0);
  }
  for (const [a, b, c, col] of v.tris) {
    T.a.push(a + 1);
    T.b.push(b + 1);
    T.c.push(c + 1);
    T.e1.push(beamIndex.get(key(a, b)) + 1);
    T.e2.push(beamIndex.get(key(b, c)) + 1);
    T.e3.push(beamIndex.get(key(c, a)) + 1);
    T.col.push(col === 'glass' ? v.glass : col === 'dark' ? v.dark : col === 'trim' ? v.trim : v.color);
  }
  for (const [a, b, size, col] of v.lines || []) {
    L.beam.push(beamIndex.get(key(a, b)) + 1);
    L.size.push(size);
    L.col.push(col === 'glass' ? v.glass : col === 'dark' ? v.dark : col === 'trim' ? v.trim : v.color);
  }
  for (const w of v.wheels) {
    W.n.push(w.node + 1);
    W.r.push(w.r);
    W.drive.push(w.drive ? 1 : 0);
  }
  console.log(`${v.name}: ${v.nodes.length} nodes, ${beams.length} beams, ${v.tris.length} triangles, ${v.wheels.length} wheels`);
}
let vsrc = banner;
vsrc += scalar('VEH_COUNT', VEHICLES.length);
vsrc += list('VEH_NAME', V.name) + list('VEH_NODE0', V.node0) + list('VEH_NODES', V.nodes) + list('VEH_BEAM0', V.beam0) + list('VEH_BEAMS', V.beams);
vsrc += list('VEH_TRI0', V.tri0) + list('VEH_TRIS', V.tris) + list('VEH_LINE0', V.line0) + list('VEH_LINES', V.lines) + list('VEH_WHEEL0', V.wheel0) + list('VEH_WHEELS', V.wheels);
vsrc += list('VEH_POWER', V.power) + list('VEH_MAXSPIN', V.maxSpin) + list('VEH_GRIP', V.grip) + list('VEH_COLOR', V.color) + list('VEH_DARK', V.dark) + list('VEH_GLASS', V.glass);
vsrc += list('VEH_LIGHT_F', V.lightF) + list('VEH_LIGHT_R', V.lightR);
vsrc += list('VN_X', N.x) + list('VN_Y', N.y) + list('VN_INV', N.inv);
vsrc += list('VB_A', B.a) + list('VB_B', B.b) + list('VB_K', B.k) + list('VB_YIELD', B.yld) + list('VB_BREAK', B.brk) + list('VB_DAMP', B.damp);
vsrc += list('VT_A', T.a) + list('VT_B', T.b) + list('VT_C', T.c) + list('VT_E1', T.e1) + list('VT_E2', T.e2) + list('VT_E3', T.e3) + list('VT_COL', T.col);
vsrc += list('VL_BEAM', L.beam) + list('VL_SIZE', L.size) + list('VL_COL', L.col);
vsrc += list('VW_NODE', W.n) + list('VW_R', W.r) + list('VW_DRIVE', W.drive);
fs.writeFileSync(path.join(GEN, 'vehicles.js'), vsrc);

let csrc = banner + `export const NOBE_COSTUMES = ${JSON.stringify(costumes, null, 0).replace(/},{/g, '},\n  {')};\n`;
fs.writeFileSync(path.join(GEN, 'costumes.js'), csrc);
console.log(`wrote ${costumes.length} costumes, world with ${world.ty.length} terrain samples, ${world.boxes.length} props, ${world.deco.length} decorations`);
