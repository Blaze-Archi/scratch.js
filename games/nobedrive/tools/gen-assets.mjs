// Generates every asset and data table for Nobe Drive:
//   games/nobedrive/assets/        costumes (SVG) and sounds (WAV, shared with Nobe)
//   games/nobedrive/gen/data.js    the truck (physics nodes, beams, springs, wheels; render mesh),
//                                  the map (flat patches, road lines, solids, trees, grids)
//   games/nobedrive/gen/costumes.js  costume lists and costume numbers
// Run:  node games/nobedrive/tools/gen-assets.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTruck } from './truck-build.mjs';
import { buildMap, mapSVG, mat, LIMIT, MATS, PROPS, MAP_NAMES, SUN as WORLD_SUN, GRID_GROUND } from './world.mjs';
import { label, textWidth } from '../../nobe/tools/font.js';
import { PX, WHEEL_R } from './car.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const ASSETS = path.join(root, 'assets');
const GEN = path.join(root, 'gen');
const NOBE_ASSETS = path.resolve(root, '..', 'nobe', 'assets');
const NOBE_SOURCE = path.resolve(root, '..', 'nobe', 'source');
fs.rmSync(ASSETS, { recursive: true, force: true });
fs.mkdirSync(ASSETS, { recursive: true });
fs.mkdirSync(GEN, { recursive: true });

const r2 = (v) => Math.round(v * 100) / 100;
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${r2(w)}" height="${r2(h)}" viewBox="0 0 ${r2(w)} ${r2(h)}">${body}</svg>`;
const costumes = [];
const num = {};
function add(name, body, center) {
  const file = `${name}.svg`;
  fs.writeFileSync(path.join(ASSETS, file), body);
  costumes.push({ name, file: `assets/${file}`, center: center.map(r2) });
  num[name] = costumes.length;
  return costumes.length;
}

export const SUN = WORLD_SUN;
export const FOCAL = 343; // must match nobedrive.js
const PITCH = 12; // chase camera pitch, degrees (the backdrop's horizon depends on it)

// ------------------------------------------------------------------ costume 1: the stamping sprite's
// huge transparent costume. It is switched to before every "go to", so Scratch's sprite fencing never
// moves a stamp or a pen line that lies partly off the stage, whatever size the sprite has (sizes go
// down to about 9%; it is never drawn).
add('big', svg(8000, 8000, '<rect width="8000" height="8000" fill="#fff" fill-opacity="0"/>'), [4000, 4000]);

// ------------------------------------------------------------------ right-triangle costumes
// Costume k of a set is the right triangle whose hypotenuse runs 100 units from the rotation centre
// along +x, with angle k degrees at the centre and the right angle above. Any triangle on screen is
// two of these (split at the foot of its longest side's altitude). Rounding the angle to a whole
// degree moves the right-angle corner by up to 0.9% of the hypotenuse; a 1.5-unit stroke of the same
// colour bleeds 0.75% all round, so the two halves and neighbouring triangles never show a seam.
const SETS = { white: '#ffffff', pastel: '#ff9e9e', vivid: '#ff3838' };
const TRI_STEP = 1;
const TRI_COUNT = 90 / TRI_STEP + 1;
const setBase = {};
for (const [set, col] of Object.entries(SETS)) {
  for (let k = 0; k < TRI_COUNT; k++) {
    const t = (k * TRI_STEP * Math.PI) / 180;
    const vx = 100 * Math.cos(t) ** 2;
    const vy = 100 * Math.cos(t) * Math.sin(t);
    const P = (x, y) => `${r2(x + 3)},${r2(53 - y)}`;
    const body = k === 0 || k === TRI_COUNT - 1 ? '' : `<polygon points="${P(0, 0)} ${P(100, 0)} ${P(vx, vy)}" fill="${col}" stroke="${col}" stroke-width="1.5" stroke-linejoin="round"/>`;
    const n = add(`t_${set}_${k}`, svg(106, 56, body), [3, 53]);
    if (k === 0) setBase[set] = n;
  }
}

// Small triangles (hypotenuse under SMALL_TRI px) use a second set: every 3 degrees (their rounding
// is under a pixel) with a fatter bleed (3%), on a square canvas: Scratch will not draw a costume
// smaller than 5 px either way, so the taller canvas lets these go down to 5 px hypotenuses.
const TRIS_STEP = 3;
const TRIS_COUNT = 90 / TRIS_STEP + 1;
const smallBase = {};
for (const [set, col] of Object.entries(SETS)) {
  for (let k = 0; k < TRIS_COUNT; k++) {
    const t = (k * TRIS_STEP * Math.PI) / 180;
    const vx = 100 * Math.cos(t) ** 2;
    const vy = 100 * Math.cos(t) * Math.sin(t);
    const P = (x, y) => `${r2(x + 3)},${r2(103 - y)}`;
    const body = k === 0 || k === TRIS_COUNT - 1 ? '' : `<polygon points="${P(0, 0)} ${P(100, 0)} ${P(vx, vy)}" fill="${col}" stroke="${col}" stroke-width="6" stroke-linejoin="round"/>`;
    const n = add(`ts_${set}_${k}`, svg(106, 106, body), [3, 103]);
    if (k === 0) smallBase[set] = n;
  }
}

// ------------------------------------------------------------------ the tyre, seen from any angle
// The original tyre costume (black ring, grey spokes), made solid with a dark disc, squashed for the
// angle between the line of sight and the axle, with the tread showing beside it. Axle along +x,
// the far face to the right, the hub (centre of the wheel) at the rotation centre.
const tyreSrc = fs.readFileSync(path.join(NOBE_SOURCE, 'truck-tire.svg'), 'utf8');
const tyreInner = tyreSrc.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
const TYRE_C = 20.68417; // centre of the tyre costume
const TYRE_R = 20.68; // outer radius in costume px (2 cm each)
const TREAD = 0.3 / PX; // tread width in costume px
const TYRE_ANGLES = [0, 20, 38, 55, 70, 82];
const TYRE_PHASES = 4;
for (let ai = 0; ai < TYRE_ANGLES.length; ai++) {
  const a = (TYRE_ANGLES[ai] * Math.PI) / 180;
  const sx = Math.max(0.06, Math.cos(a));
  const hw = (TREAD * Math.sin(a)) / 2;
  const W = 2 * (TYRE_R + hw) + 4;
  const H = 2 * TYRE_R + 4;
  const cx = W / 2;
  const cy = H / 2;
  for (let ph = 0; ph < TYRE_PHASES; ph++) {
    let body = '';
    // far face and tread
    body += `<ellipse cx="${r2(cx + hw)}" cy="${r2(cy)}" rx="${r2((TYRE_R - 1.25) * sx)}" ry="${r2(TYRE_R - 1.25)}" fill="#1b1b1b" stroke="#000" stroke-width="2.5"/>`;
    if (hw > 0.3) body += `<rect x="${r2(cx - hw)}" y="${r2(cy - TYRE_R + 1.25)}" width="${r2(2 * hw)}" height="${r2(2 * TYRE_R - 2.5)}" fill="#1b1b1b"/><line x1="${r2(cx - hw)}" y1="${r2(cy - TYRE_R + 1.25)}" x2="${r2(cx + hw)}" y2="${r2(cy - TYRE_R + 1.25)}" stroke="#000" stroke-width="2.5"/><line x1="${r2(cx - hw)}" y1="${r2(cy + TYRE_R - 1.25)}" x2="${r2(cx + hw)}" y2="${r2(cy + TYRE_R - 1.25)}" stroke="#000" stroke-width="2.5"/>`;
    // near face: the original tyre (spun by the phase), on a dark disc
    body += `<g transform="translate(${r2(cx - hw)} ${r2(cy)}) scale(${r2(sx)} 1) rotate(${(ph * 360) / TYRE_PHASES}) translate(${-TYRE_C} ${-TYRE_C})"><circle cx="${TYRE_C}" cy="${TYRE_C}" r="18.2" fill="#262626"/>${tyreInner}</g>`;
    add(`tyre_${ai}_${ph}`, svg(W, H, body), [cx, cy]);
  }
}

// ------------------------------------------------------------------ billboard props (trees, lamps, ...)
// Drawn at PROP_PXM px per metre at 100%, the base (where it stands) at the rotation centre: that is
// also the pivot when one is knocked over.
const PROP_PXM = 20.3;
const propArt = {
  tree: () => [150, 204, 75, 202, `<rect x="66" y="120" width="18" height="82" rx="4" fill="#6b4a2e" stroke="#1d140c" stroke-width="4"/>
<circle cx="75" cy="78" r="58" fill="#3f8a3a" stroke="#14301a" stroke-width="5"/>
<circle cx="52" cy="98" r="30" fill="#4a9a42"/><circle cx="96" cy="62" r="26" fill="#56a64b"/><circle cx="60" cy="52" r="18" fill="#62b257"/>
<circle cx="75" cy="78" r="58" fill="none" stroke="#14301a" stroke-width="5"/>`],
  pine: () => [120, 244, 60, 242, `<rect x="52" y="190" width="16" height="52" rx="4" fill="#5c3f27" stroke="#1d140c" stroke-width="4"/>
<polygon points="60,4 108,104 12,104" fill="#2f6b3a" stroke="#102a16" stroke-width="5" stroke-linejoin="round"/>
<polygon points="60,58 116,168 4,168" fill="#2f6b3a" stroke="#102a16" stroke-width="5" stroke-linejoin="round"/>
<polygon points="60,110 116,206 4,206" fill="#2a6234" stroke="#102a16" stroke-width="5" stroke-linejoin="round"/>
<polygon points="60,16 84,66 36,66" fill="#3d8248"/><polygon points="60,72 92,136 30,136" fill="#3a7c45"/>`],
  // a street tree: slim trunk, light round crown
  street: () => [96, 146, 48, 144, `<rect x="44" y="76" width="9" height="68" rx="3" fill="#6b4a2e" stroke="#1d140c" stroke-width="3"/>
<ellipse cx="48" cy="52" rx="40" ry="46" fill="#5aa84a" stroke="#1d4020" stroke-width="4"/>
<circle cx="34" cy="62" r="20" fill="#66b455"/><circle cx="60" cy="36" r="16" fill="#76c262"/>
<ellipse cx="48" cy="52" rx="40" ry="46" fill="none" stroke="#1d4020" stroke-width="4"/>`],
  palm: () => [140, 190, 66, 188, `<path d="M62 188 C60 140 66 90 76 40" fill="none" stroke="#1d140c" stroke-width="12" stroke-linecap="round"/>
<path d="M62 188 C60 140 66 90 76 40" fill="none" stroke="#9a7348" stroke-width="7" stroke-linecap="round"/>
${[[-60, 30], [-30, 6], [10, 0], [46, 14], [66, 44], [-50, 58]].map(([dx, dy]) => `<path d="M76 40 Q${76 + dx * 0.5} ${30 + dy * 0.3 - 20} ${76 + dx} ${40 + dy}" fill="none" stroke="#1d4020" stroke-width="11" stroke-linecap="round"/><path d="M76 40 Q${76 + dx * 0.5} ${30 + dy * 0.3 - 20} ${76 + dx} ${40 + dy}" fill="none" stroke="#4f9a3a" stroke-width="6" stroke-linecap="round"/>`).join('')}
<circle cx="76" cy="40" r="6" fill="#6b4a2e" stroke="#1d140c" stroke-width="2"/>`],
  bush: () => [64, 40, 32, 38, `<path d="M4 38 C2 22 12 12 22 14 C26 4 42 4 46 14 C58 12 64 26 60 38 Z" fill="#4a9a42" stroke="#14301a" stroke-width="3"/>
<circle cx="24" cy="22" r="6" fill="#5cae50"/><circle cx="42" cy="18" r="5" fill="#66b85a"/>`],
  // a street lamp: a pole with a T arm and two lamps (it looks the same from every side)
  lamp: () => [72, 160, 36, 158, `<rect x="27" y="150" width="18" height="8" rx="2" fill="#3a3f45" stroke="#15181c" stroke-width="2"/>
<rect x="33" y="10" width="6" height="142" fill="#4a5058" stroke="#15181c" stroke-width="2"/>
<rect x="6" y="8" width="60" height="5" rx="2" fill="#4a5058" stroke="#15181c" stroke-width="2"/>
<rect x="2" y="10" width="16" height="7" rx="3" fill="#3a3f45" stroke="#15181c" stroke-width="2"/><rect x="4" y="15" width="12" height="3" fill="#fff6c8"/>
<rect x="54" y="10" width="16" height="7" rx="3" fill="#3a3f45" stroke="#15181c" stroke-width="2"/><rect x="56" y="15" width="12" height="3" fill="#fff6c8"/>`],
  signal: () => [40, 120, 20, 118, `<rect x="17" y="30" width="6" height="88" fill="#4a5058" stroke="#15181c" stroke-width="2"/>
<rect x="9" y="2" width="22" height="40" rx="4" fill="#2a2e33" stroke="#0f1114" stroke-width="2"/>
<circle cx="20" cy="10" r="4.5" fill="#e8402f"/><circle cx="20" cy="22" r="4.5" fill="#6a5a1a"/><circle cx="20" cy="34" r="4.5" fill="#1f5a2a"/>`],
  sign: () => [36, 62, 18, 60, `<rect x="16" y="20" width="4" height="40" fill="#8a9096" stroke="#15181c" stroke-width="1.5"/>
<circle cx="18" cy="14" r="13" fill="#2f5fa8" stroke="#ffffff" stroke-width="2.5"/><circle cx="18" cy="14" r="14.5" fill="none" stroke="#15181c" stroke-width="1.5"/>
<path d="M13 22 V6 H19 A5 5 0 0 1 19 16 H13" fill="none" stroke="#ffffff" stroke-width="3"/>`],
  hydrant: () => [22, 22, 11, 20, `<rect x="5" y="17" width="12" height="4" rx="1" fill="#a82a22" stroke="#3a0e0a" stroke-width="1.2"/>
<rect x="6" y="5" width="10" height="13" rx="2" fill="#d83a2f" stroke="#3a0e0a" stroke-width="1.2"/><rect x="2" y="9" width="18" height="4" rx="1.5" fill="#d83a2f" stroke="#3a0e0a" stroke-width="1.2"/>
<rect x="8" y="1.5" width="6" height="4" rx="2" fill="#a82a22" stroke="#3a0e0a" stroke-width="1.2"/>`],
  bin: () => [22, 27, 11, 25, `<rect x="3" y="5" width="16" height="20" rx="2" fill="#3a7a4a" stroke="#122a18" stroke-width="1.5"/>
<rect x="1.5" y="2" width="19" height="5" rx="2" fill="#2f6a3e" stroke="#122a18" stroke-width="1.5"/><rect x="7" y="10" width="2" height="11" fill="#2a5a36"/><rect x="13" y="10" width="2" height="11" fill="#2a5a36"/>`],
  cone: () => [20, 18, 10, 16, `<rect x="1" y="14" width="18" height="3" rx="1" fill="#e2642a" stroke="#4a1a08" stroke-width="1"/>
<path d="M4 15 L8.5 1.5 H11.5 L16 15 Z" fill="#f07a32" stroke="#4a1a08" stroke-width="1"/><path d="M6.4 8 H13.6 L14.6 11 H5.4 Z" fill="#ffffff"/>`],
  barrier: () => [50, 28, 25, 26, `<rect x="5" y="12" width="3" height="14" fill="#6b6b6b"/><rect x="42" y="12" width="3" height="14" fill="#6b6b6b"/>
<rect x="1.5" y="3" width="47" height="11" rx="1.5" fill="#ffffff" stroke="#3a0e0a" stroke-width="1.5"/>
${[0, 1, 2, 3, 4].map((i) => `<path d="M${4 + i * 10} 13 L${10 + i * 10} 4 H${14 + i * 10} L${8 + i * 10} 13 Z" fill="#d8342a"/>`).join('')}`],
  // a stadium floodlight: a lattice mast and a bank of lights
  flood: () => [96, 532, 48, 530, `<path d="M40 530 L45 60 H51 L56 530 Z" fill="#8a9096" stroke="#2a2e33" stroke-width="3"/>
${Array.from({ length: 16 }, (_, i) => `<line x1="${41 + i * 0.3}" y1="${520 - i * 29}" x2="${55 - i * 0.3}" y2="${505 - i * 29}" stroke="#2a2e33" stroke-width="1.5"/>`).join('')}
<rect x="6" y="6" width="84" height="56" rx="4" fill="#3a3f45" stroke="#15181c" stroke-width="3"/>
${[0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => `<rect x="${12 + c * 19}" y="${12 + r * 16}" width="15" height="11" rx="2" fill="#fff6c8"/>`).join('')).join('')}`],
};
// signboards for the Gridmap's areas: a board on two posts with the area's name
for (const [kind, text, col] of [['board_jumps', 'JUMP PARK', '#f2d44a'], ['board_crash', 'CRASH TEST', '#ff9f7a'], ['board_offroad', 'OFF-ROAD', '#c6f2a8'], ['board_handling', 'HANDLING', '#9fd8ff'], ['board_drag', 'DRAG STRIP', '#ffffff']]) {
  const w = textWidth(text, 2.6) + 24;
  propArt[kind] = () => [w + 4, 104, (w + 4) / 2, 102, `<rect x="${w * 0.22}" y="40" width="7" height="62" fill="#8a9096" stroke="#15181c" stroke-width="2"/><rect x="${w * 0.78 - 3}" y="40" width="7" height="62" fill="#8a9096" stroke="#15181c" stroke-width="2"/>
<rect x="2" y="2" width="${w}" height="46" rx="6" fill="#1d2630" stroke="${col}" stroke-width="3"/>${label(text, 14, 14, 2.6, col, 'rgba(0,0,0,0.5)')}`];
}
for (const kind of Object.keys(PROPS)) {
  const [w, h, cx, cy, body] = propArt[kind]();
  add(`prop_${kind}`, svg(w, h, body), [cx, cy]);
}

// ------------------------------------------------------------------ distant mountains (a 360 degree band in 4 pieces)
// At the screen centre one degree of yaw is FOCAL * pi / 180 px; each piece covers 90 degrees.
const DEG_PX = (FOCAL * Math.PI) / 180;
const PIECE_W = Math.round(90 * DEG_PX);
{
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const far = [];
  const near = [];
  const N = 4 * PIECE_W;
  // smooth random ridges that wrap around
  const ridge = (count, amp, base) => {
    const k = Array.from({ length: count }, () => [rnd() * 2 * Math.PI, 1 + Math.floor(rnd() * 9), rnd()]);
    return (x) => base + amp * k.reduce((s, [ph, f, w]) => s + w * Math.sin((x / N) * 2 * Math.PI * f + ph), 0) / k.length;
  };
  const rf = ridge(9, 70, 48);
  const rn = ridge(11, 46, 22);
  for (let x = 0; x <= N; x += 8) { far.push([x, Math.max(14, rf(x))]); near.push([x, Math.max(6, rn(x))]); }
  for (let p = 0; p < 4; p++) {
    const x0 = p * PIECE_W;
    const H = 110;
    const pts = (arr) => arr.filter(([x]) => x >= x0 - 8 && x <= x0 + PIECE_W + 8).map(([x, h]) => `${r2(x - x0)},${r2(H - 10 - h)}`).join(' ');
    const body = `<polygon points="-8,${H} ${pts(far)} ${PIECE_W + 8},${H}" fill="#9fb4c6"/><polygon points="-8,${H} ${pts(near)} ${PIECE_W + 8},${H}" fill="#7f9a86"/><rect x="0" y="${H - 12}" width="${PIECE_W}" height="12" fill="#a9c39a"/>`;
    add(`hills_${p}`, svg(PIECE_W, H, body), [0, H - 10]);
  }
}

// ------------------------------------------------------------------ HUD
const FONT_CHARS = '0123456789KMH/%-.:ABCDEFGIJLNOPQRSTUVWXYZ ';
const glyph0 = costumes.length + 1;
for (const ch of FONT_CHARS) {
  const name = ch === ' ' ? 'g_space' : `g_${ch.charCodeAt(0)}`;
  add(name, svg(14, 18, ch === ' ' ? '' : label(ch, 1, 1, 2, '#ffffff', 'rgba(10,12,16,0.8)')), [1, 9]);
}
// big speed digits
const bigDigit0 = costumes.length + 1;
for (const ch of '0123456789') add(`d_${ch}`, svg(26, 34, label(ch, 1, 1, 4, '#ffffff', 'rgba(10,12,16,0.8)')), [1, 17]);
// seven-segment digits for the tachometer (the dashboard look of Nobe's), slanted, with the unlit
// segments faintly showing; rotation centre at the left middle, SEG_ADV px apart
const SEG_K = 1.35;
const SEG_ADV = 17;
{
  const SEG = { a: [2, 1, 8, 1], b: [9, 2, 9, 8], c: [9, 10, 9, 16], d: [2, 17, 8, 17], e: [1, 10, 1, 16], f: [1, 2, 1, 8], g: [2, 9, 8, 9] };
  const ON = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', R: 'eg' };
  const w = 11 * SEG_K + 8;
  const h = 18 * SEG_K + 4;
  for (const ch of '0123456789R') {
    let on = '';
    let off = '';
    for (const [k, [x1, y1, x2, y2]] of Object.entries(SEG)) {
      const seg = `<path d="M${r2(x1 * SEG_K)} ${r2(y1 * SEG_K)} L${r2(x2 * SEG_K)} ${r2(y2 * SEG_K)}"/>`;
      if (ON[ch].includes(k)) on += seg;
      else off += seg;
    }
    add(`seg_${ch}`, svg(w, h, `<g transform="translate(5 2) skewX(-8)" stroke-linecap="round"><g stroke="#ffffff" stroke-opacity="0.09" stroke-width="3">${off}</g><g stroke="#0c1014" stroke-opacity="0.6" stroke-width="4.6">${on}</g><g stroke="#f4f7fa" stroke-width="3">${on}</g></g>`), [0, h / 2]);
  }
}

// the tachometer (Nobe's round gauge): 0-7000 RPM, red from the redline, the gear and the speed
// go inside it; beside it on the right, the track of the damage arc (filled with the pen)
const TACHO_R = 52;
const DMG_R = TACHO_R + 11; // the damage arc: radius, and its span (degrees either side of level)
const DMG_SPAN = 52;
const DMG_SEGS = 10;
{
  const R = TACHO_R;
  const C = R + 22;
  const r1 = (v) => Math.round(v * 10) / 10;
  const P = (deg, r) => [r1(C + Math.cos((deg * Math.PI) / 180) * r), r1(C + Math.sin((deg * Math.PI) / 180) * r)];
  const ang = (rpm) => -225 + (rpm / 7000) * 270;
  let body = '';
  // damage arc track: from the bottom (+DMG_SPAN, y down) to the top
  const [ax, ay] = P(DMG_SPAN, DMG_R), [bx, by] = P(-DMG_SPAN, DMG_R);
  body += `<path d="M${ax} ${ay} A${DMG_R} ${DMG_R} 0 0 0 ${bx} ${by}" fill="none" stroke="#0c1014" stroke-opacity="0.7" stroke-width="11" stroke-linecap="round"/>`;
  body += `<path d="M${ax} ${ay} A${DMG_R} ${DMG_R} 0 0 0 ${bx} ${by}" fill="none" stroke="#ffffff" stroke-opacity="0.12" stroke-width="7" stroke-linecap="round"/>`;
  body += label('DMG', ax - 4, ay + 6, 1.1, '#ffb59f', 'rgba(0,0,0,0.7)');
  // the dial
  body += `<circle cx="${C}" cy="${C}" r="${R + 1}" fill="#0c1014" fill-opacity="0.8" stroke="#ffffff" stroke-opacity="0.3" stroke-width="2"/>`;
  const [rx0, ry0] = P(ang(6000), R - 2), [rx1, ry1] = P(ang(7000), R - 2);
  body += `<path d="M${rx0} ${ry0} A${R - 2} ${R - 2} 0 0 1 ${rx1} ${ry1}" fill="none" stroke="#e0402f" stroke-width="3.5"/>`;
  for (let i = 0; i <= 28; i++) {
    const rpm = i * 250;
    const major = i % 4 === 0;
    const col = rpm >= 6000 ? '#ff5a4a' : '#e8edf2';
    const [x0, y0] = P(ang(rpm), major ? R - 11 : R - 6);
    const [x1, y1] = P(ang(rpm), R - 2);
    body += `<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="${col}" stroke-width="${major ? 2.4 : 1.2}"/>`;
    if (major && rpm > 0 && rpm < 7000) {
      const [lx, ly] = P(ang(rpm), R - 19);
      body += label(String(rpm / 1000), lx - 3.2, ly - 4.6, 1.3, col, 'rgba(0,0,0,0)');
    }
  }
  body += label('KM/H', C - textWidth('KM/H', 1.1) / 2, C + 34, 1.1, '#8fa3b5', 'rgba(0,0,0,0)');
  add('tacho', svg(2 * C, 2 * C, body), [C, C]);
}
// touch joystick: a ring (up = gas, down = brake / reverse, sides = steer) and the knob
{
  const R = 58;
  const c = R + 4;
  let body = `<circle cx="${c}" cy="${c}" r="${R}" fill="#0c1014" fill-opacity="0.32" stroke="#ffffff" stroke-opacity="0.5" stroke-width="3"/>`;
  body += `<circle cx="${c}" cy="${c}" r="${R * 0.42}" fill="none" stroke="#ffffff" stroke-opacity="0.18" stroke-width="2"/>`;
  const tri = (x, y, dx, dy, col) => `<path d="M${x + dx * 9} ${y + dy * 9} L${x - dy * 8 - dx * 3} ${y + dx * 8 - dy * 3} L${x + dy * 8 - dx * 3} ${y - dx * 8 - dy * 3} Z" fill="${col}" fill-opacity="0.85"/>`;
  body += tri(c, c - R + 14, 0, -1, '#5fd47e'); // up: gas
  body += tri(c, c + R - 14, 0, 1, '#f0645f'); // down: brake
  body += tri(c - R + 14, c, -1, 0, '#ffffff');
  body += tri(c + R - 14, c, 1, 0, '#ffffff');
  add('joy_base', svg(2 * c, 2 * c, body), [c, c]);
  const K = 25;
  let knob = `<circle cx="${K + 3}" cy="${K + 3}" r="${K}" fill="#2a2f36" stroke="#e8eef5" stroke-width="3"/>`;
  knob += `<circle cx="${K + 3}" cy="${K + 3}" r="${K - 9}" fill="#3a4048"/>`;
  knob += `<ellipse cx="${K - 3}" cy="${K - 5}" rx="8" ry="5" fill="#ffffff" fill-opacity="0.25"/>`;
  add('joy_knob', svg(2 * K + 6, 2 * K + 6, knob), [K + 3, K + 3]);
}
for (const [name, text, color, on] of [['reset', 'RESET', '#ffffff'], ['cam', 'CAM', '#9fd8ff'], ['map', 'MAP', '#c6f2a8'], ['horn', 'HORN', '#ffd36b'], ['orbit', 'ORBIT', '#f2d44a'], ['orbit_on', 'ORBIT', '#0c1014', '#f2d44a'], ['slow', 'SLOW', '#9fd8ff'], ['slow_on', 'SLOW', '#0c1014', '#9fd8ff'], ['beam', 'BEAMS', '#ff9f7a'], ['beam_on', 'BEAMS', '#0c1014', '#ff9f7a'], ['gate', 'GATE', '#e8eef5'], ['gate_on', 'GATE', '#0c1014', '#e8eef5'], ['menu', 'MAPS', '#f2d44a']]) {
  const w = 58;
  const h = 30;
  add(`btn_${name}`, svg(w, h, `<rect x="1.5" y="1.5" width="${w - 3}" height="${h - 3}" rx="8" fill="${on || '#0c1014'}" fill-opacity="${on ? 0.95 : 0.72}" stroke="#ffffff" stroke-opacity="0.55" stroke-width="2"/>${label(text, (w - textWidth(text, 1.6)) / 2, (h - 7 * 1.6) / 2, 1.6, color, 'rgba(0,0,0,0)')}`), [w / 2, h / 2]);
}
// orbit camera: its pitch is free, so the sky and the grass are two costumes stamped against the
// horizon (the backdrops only fit the three fixed camera pitches). Two, because Scratch draws no
// costume taller than 1.5 stages: the sky (above the horizon, rotation centre at its foot) and the
// grass (below it, centre at its top).
add('sky_orbit', svg(484, 300, `<defs><linearGradient id="os" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4f9bd8"/><stop offset="0.45" stop-color="#5fa8e0"/><stop offset="1" stop-color="#cfe6f3"/></linearGradient></defs><rect width="484" height="300" fill="url(#os)"/>`), [242, 300]);
// the ground below the horizon, one per map (the Gridmap's grey concrete, the city's grass)
const GROUND_GRAD = [['#c9ccc5', '#a9ada5', '#979b93'], ['#b7cfa2', '#8fbb62', '#628f3b']];
GROUND_GRAD.forEach(([a, b, c], i) => add(`ground_orbit_${i + 1}`, svg(484, 500, `<defs><linearGradient id="og" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="0.06" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient></defs><rect width="484" height="500" fill="url(#og)"/>`), [242, 0]));
// the zoomed minimap (drawn with the pen round the truck): a window MM_HALF px either way from its
// centre, its background per map (the Gridmap's concrete, the city's asphalt), a frame laid over the
// edges (it hides the round ends of pen strokes cut off at the window's edge) and the truck's arrow
const MM_HALF = 60;
const MM_SCALE = 0.6; // px per metre: the window shows 200 m across
const MM_FRAME = 6; // the frame covers this much of the window's edge
for (const col of [GRID_GROUND, '#555555']) {
  const w = 2 * MM_HALF + 8;
  add(`mm_bg_${col === GRID_GROUND ? 1 : 2}`, svg(w, w, `<rect x="2" y="2" width="${w - 4}" height="${w - 4}" rx="9" fill="${col}"/>`), [w / 2, w / 2]);
}
{
  const w = 2 * MM_HALF + 8;
  const c = w / 2;
  const inner = MM_HALF - MM_FRAME;
  // a ring: the outer rounded square minus the inner one (even-odd)
  const rr = (x, y, ww, hh, r) => `M${x + r} ${y} H${x + ww - r} A${r} ${r} 0 0 1 ${x + ww} ${y + r} V${y + hh - r} A${r} ${r} 0 0 1 ${x + ww - r} ${y + hh} H${x + r} A${r} ${r} 0 0 1 ${x} ${y + hh - r} V${y + r} A${r} ${r} 0 0 1 ${x + r} ${y} Z`;
  add('mm_frame', svg(w, w, `<path d="${rr(1, 1, w - 2, w - 2, 10)} ${rr(c - inner, c - inner, 2 * inner, 2 * inner, 5)}" fill="#0c1014" fill-opacity="0.92" fill-rule="evenodd"/><path d="${rr(1, 1, w - 2, w - 2, 10)}" fill="none" stroke="#ffffff" stroke-opacity="0.3" stroke-width="2"/>`), [c, c]);
  // (pointing right: Scratch shows a costume as drawn when its sprite points in direction 90)
  add('mm_car', svg(18, 16, `<path d="M16.5 8 L2 14.5 L5.5 8 L2 1.5 Z" fill="#ff3c28" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/>`), [8, 8]);
}
const MAP_BIG = 340;
for (const id of [1, 2]) add(`bigmap_${id}`, svg(MAP_BIG + 10, MAP_BIG + 10, `<rect x="0" y="0" width="${MAP_BIG + 10}" height="${MAP_BIG + 10}" rx="10" fill="#0c1014" fill-opacity="0.85"/><g transform="translate(5 5)">${mapSVG(MAP_BIG, id)}</g>`), [(MAP_BIG + 10) / 2, (MAP_BIG + 10) / 2]);
// the map menu: the title and a card per map (a picture of it, its name, what is there)
const MENU_W = 460;
const MENU_H = 300;
const CARD_W = 200;
const CARD_H = 192;
const CARD_DX = 112; // card centres on the stage: (-CARD_DX, CARD_Y) and (CARD_DX, CARD_Y)
const CARD_Y = -26;
{
  let body = `<rect x="2" y="2" width="${MENU_W - 4}" height="${MENU_H - 4}" rx="16" fill="#0c1014" fill-opacity="0.8" stroke="#f2d44a" stroke-width="3"/>`;
  body += label('NOBE', MENU_W / 2 - textWidth('NOBE DRIVE', 4.6) / 2, 14, 4.6, '#f2d44a', 'rgba(0,0,0,0.6)');
  body += label('DRIVE', MENU_W / 2 - textWidth('NOBE DRIVE', 4.6) / 2 + 5 * 6 * 4.6, 14, 4.6, '#ffffff', 'rgba(0,0,0,0.6)');
  const sub = '3D NODE-BEAM FREE ROAM  -  CHOOSE A MAP';
  body += label(sub, (MENU_W - textWidth(sub, 1.4)) / 2, 54, 1.4, '#9fd8ff', 'rgba(0,0,0,0)');
  const info = [['GRIDMAP', 'JUMPS - CRASHES - OFF-ROAD'], ['CITY', 'STREETS - PARKS - STADIUM']];
  for (const id of [1, 2]) {
    const cx = MENU_W / 2 + (id === 1 ? -CARD_DX : CARD_DX);
    const cy = MENU_H / 2 - CARD_Y;
    const x0 = cx - CARD_W / 2;
    const y0 = cy - CARD_H / 2;
    body += `<rect x="${x0}" y="${y0}" width="${CARD_W}" height="${CARD_H}" rx="10" fill="#1d2630" stroke="#ffffff" stroke-opacity="0.35" stroke-width="2"/>`;
    const P = 132;
    body += `<g transform="translate(${cx - P / 2} ${y0 + 10})"><clipPath id="mm${id}"><rect width="${P}" height="${P}" rx="6"/></clipPath><g clip-path="url(#mm${id})">${mapSVG(P, id, { detail: false })}</g></g>`;
    const [name, what] = info[id - 1];
    body += label(name, cx - textWidth(name, 2.4) / 2, y0 + P + 18, 2.4, '#ffffff', 'rgba(0,0,0,0.6)');
    body += label(what, cx - textWidth(what, 1.2) / 2, y0 + P + 42, 1.2, '#c6f2a8', 'rgba(0,0,0,0)');
    body += `<circle cx="${x0 + 14}" cy="${y0 + 14}" r="12" fill="#f2d44a" stroke="#0c1014" stroke-width="2"/>${label(String(id), x0 + 14 - 4.5, y0 + 14 - 6.3, 1.8, '#0c1014', 'rgba(0,0,0,0)')}`;
  }
  const hint = 'CLICK A MAP OR PRESS 1 OR 2';
  body += label(hint, (MENU_W - textWidth(hint, 1.4)) / 2, MENU_H - 22, 1.4, '#e8eef5', 'rgba(0,0,0,0)');
  add('menu', svg(MENU_W, MENU_H, body), [MENU_W / 2, MENU_H / 2]);
  add('menu_sel', svg(CARD_W + 10, CARD_H + 10, `<rect x="2.5" y="2.5" width="${CARD_W + 5}" height="${CARD_H + 5}" rx="12" fill="none" stroke="#f2d44a" stroke-width="4"/>`), [(CARD_W + 10) / 2, (CARD_H + 10) / 2]);
}
const help = ['ARROWS OR WASD  DRIVE AND STEER', 'SPACE  HANDBRAKE      H  HORN', 'R  RESET HERE    1-6  JUMP TO A PLACE', 'C  CAMERA      M  MAP      P  PAUSE', 'O  ORBIT CAMERA: DRAG TO LOOK AROUND', 'L  SLOW MOTION   B  BEAM VIEW   G  TAILGATE', 'N  BACK TO THE MAP MENU   V  PHOTO MODE', 'TOUCH: DRAG THE STICK UP TO DRIVE,', 'DOWN TO BRAKE AND REVERSE, SIDEWAYS TO STEER'];
{
  const w = 420;
  const h = 40 + help.length * 18;
  let body = `<rect x="2" y="2" width="${w - 4}" height="${h - 4}" rx="12" fill="#0c1014" fill-opacity="0.85" stroke="#ffffff" stroke-opacity="0.4" stroke-width="2"/>`;
  body += label('PAUSED', (w - textWidth('PAUSED', 2.4)) / 2, 10, 2.4, '#f2d44a', 'rgba(0,0,0,0)');
  help.forEach((l, i) => { body += label(l, 18, 36 + i * 18, 1.5, '#e8eef5', 'rgba(0,0,0,0)'); });
  add('help', svg(w, h, body), [w / 2, h / 2]);
}

// ------------------------------------------------------------------ backdrops: sky, hazy horizon, grass
function backdrop(pitch, [a, b, c]) {
  const hy = 180 - FOCAL * Math.tan((pitch * Math.PI) / 180);
  return svg(480, 360, `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5fa8e0"/><stop offset="1" stop-color="#cfe6f3"/></linearGradient>
<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="0.1" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient></defs>
<rect width="480" height="${r2(hy)}" fill="url(#s)"/><rect y="${r2(hy)}" width="480" height="${r2(360 - hy)}" fill="url(#g)"/>`);
}
// per map, one for each camera mode (in camera-mode order: low chase, chase, far)
const backdrops = [];
const BD_NAMES = [];
for (const [prefix, grad] of [['grid', ['#c9ccc5', '#a9ada5', '#9a9e96']], ['sky', ['#b7cfa2', '#8fbb62', '#6c9e43']]]) {
  for (const [name, pitch] of [['low', 5], ['chase', PITCH], ['high', 24]]) {
    fs.writeFileSync(path.join(ASSETS, `${prefix}_${name}.svg`), backdrop(pitch, grad));
    backdrops.push({ name: `${prefix}_${name}`, file: `assets/${prefix}_${name}.svg` });
    BD_NAMES.push(`${prefix}_${name}`);
  }
}

// ------------------------------------------------------------------ sounds (shared with Nobe)
for (const f of ['engine-idle.wav', 'engine-low.wav', 'engine-mid.wav', 'sfx-skid.wav', 'sfx-scrape.wav', 'sfx-horn.wav', 'sfx-thud.wav', 'sfx-crunch.wav', 'sfx-crash.wav', 'sfx-glass.wav', 'sfx-start.wav', 'sfx-clunk.wav', 'sfx-pop.wav']) {
  fs.copyFileSync(path.join(NOBE_ASSETS, f), path.join(ASSETS, f));
}

// ================================================================== data tables
const T = buildTruck();
const V = T.veh;
const hex = (c) => parseInt(c.slice(1), 16);
const lists = [];
const list = (name, a) => lists.push(`export const ${name} = [${a.map((v) => (typeof v === 'number' ? +v.toFixed(4) : JSON.stringify(v))).join(', ')}];`);
const val = (name, v) => lists.push(`export const ${name} = ${typeof v === 'number' ? +v.toFixed(5) : JSON.stringify(v)};`);

// ---------------- physics: the truck
val('VN_COUNT', V.nodes.length);
val('VN_BODY', V.bodyNodes);
val('VN_MATCH', V.matchedNodes);
list('VN_X', V.nodes.map((n) => n.x));
list('VN_Y', V.nodes.map((n) => n.y));
list('VN_Z', V.nodes.map((n) => n.z));
list('VN_M', V.nodes.map((n) => n.m));
list('VN_RM', V.nodes.map((n, i) => (i < V.matchedNodes ? V.rigidMass[i] : 0)));
const beams = [...V.beams.filter((b) => b.type === 'arm'), ...V.beams.filter((b) => b.type !== 'arm')];
val('VB_COUNT', beams.length);
val('VB_ARMS', V.beams.filter((b) => b.type === 'arm').length);
list('VB_A', beams.map((b) => b.a));
list('VB_B', beams.map((b) => b.b));
list('VB_YIELD', beams.map((b) => b.yieldAt));
list('VB_BREAK', beams.map((b) => b.breakAt));
val('VS_COUNT', V.springs.length);
list('VS_H', V.springs.map((s) => s.a));
list('VS_B', V.springs.map((s) => s.b));
list('VS_K', V.springs.map((s) => s.k));
list('VS_D', V.springs.map((s) => s.d));
list('VS_PRE', V.springs.map((s) => s.preload));
list('VS_BUMP', V.springs.map((s) => s.bump));
list('VS_DROOP', V.springs.map((s) => s.droop));
val('VW_COUNT', V.wheels.length);
list('VW_N', V.wheels.map((w) => w.node));
list('VW_STEER', V.wheels.map((w) => w.steer));
list('VW_DRIVE', V.wheels.map((w) => w.drive));
list('VW_R', V.wheels.map((w) => w.r));
list('VW_GRIP', V.wheels.map((w) => w.grip));
list('VW_SIDE', V.wheels.map((w) => (V.nodes[w.node].x < 0 ? 1 : 2)));
const E = V.engine;
val('ENG_PEAK', E.peakForce);
val('ENG_IDLE', E.idle);
val('ENG_REDLINE', E.redline);
val('ENG_STALL', E.stall);
list('ENG_GEARS', E.gears);
val('ENG_REVERSE', E.reverse);
val('ENG_FINAL', E.final);
val('ENG_BRAKE', E.brakeForce);
val('WHEEL_R', WHEEL_R);
// parts: nodes after the hubs (car space), links between them and the body (0-based nodes)
val('PN_COUNT', V.partNodes.length);
list('PN_X', V.partNodes.map((n) => n.x));
list('PN_Y', V.partNodes.map((n) => n.y));
list('PN_Z', V.partNodes.map((n) => n.z));
val('PL_COUNT', V.partLinks.length);
list('PL_A', V.partLinks.map((l) => l.a));
list('PL_B', V.partLinks.map((l) => l.b));
list('PL_KIND', V.partLinks.map((l) => ({ link: 0, cable: 1, latch: 2, bolt: 3, strut: 4 })[l.kind]));
list('PL_LEN', V.partLinks.map((l) => l.len));
// the car-space point that carX/Y/Z (the middle of the axle rings' floor nodes) stands for
val('TRUCK_OZ', (V.nodes[0].z + V.nodes[1].z + V.nodes[4].z + V.nodes[5].z) / 4);

// ---------------- render: the truck (indices 1-based)
const matNames = Object.keys(T.materials);
const matCos = (m) => setBase[m.set];
val('TV_COUNT', T.verts.length);
list('TV_X', T.verts.map((v) => v.p[0]));
list('TV_DYN', T.verts.map((v) => (v.dyn ? 1 : 0)));
list('TV_Y', T.verts.map((v) => v.p[1]));
list('TV_Z', T.verts.map((v) => v.p[2]));
{
  const p0 = [];
  const pn = [];
  const pnode = [];
  const pw = [];
  for (const v of T.verts) {
    p0.push(pnode.length + 1);
    pn.push(v.pin.length);
    for (const [i, w] of v.pin) { pnode.push(i + 1); pw.push(w); }
  }
  list('TV_P0', p0);
  list('TV_PN', pn);
  list('TP_N', pnode);
  list('TP_W', pw);
}
const GROUPS = { under: 0, bed: 1, side: 2, body: 3, arch: 4, cab: 5 };
val('TQ_COUNT', T.quads.length);
for (const [k, name] of [[0, 'A'], [1, 'B'], [2, 'C'], [3, 'D']]) list(`TQ_${name}`, T.quads.map((q) => q.ids[k] + 1));
list('TQ_NX', T.quads.map((q) => q.n[0]));
list('TQ_NY', T.quads.map((q) => q.n[1]));
list('TQ_NZ', T.quads.map((q) => q.n[2]));
list('TQ_CX', T.quads.map((q) => q.center[0]));
list('TQ_CY', T.quads.map((q) => q.center[1]));
list('TQ_CZ', T.quads.map((q) => q.center[2]));
list('TQ_MAT', T.quads.map((q) => matNames.indexOf(q.mat) + 1));
list('TQ_GRP', T.quads.map((q) => GROUPS[q.group]));
list('TQ_T', T.quads.map((q) => q.tris[0] + 1));
list('TQ_DYN', T.quads.map((q) => q.dyn));
// quads come grouped in draw order: first quad of each group (1-based) and one past the last
{
  const starts = [];
  for (let g = 0; g <= 6; g++) {
    const i = T.quads.findIndex((q) => GROUPS[q.group] >= g);
    starts.push(i < 0 ? T.quads.length + 1 : i + 1);
  }
  list('TG_START', starts);
}
list('TT_A', T.tris.map((t) => t.v[0] + 1));
list('TT_B', T.tris.map((t) => t.v[1] + 1));
list('TT_C', T.tris.map((t) => t.v[2] + 1));
{
  const p0 = [], pn = [], pts = [], f0 = [], fn = [], fs2 = [];
  for (const o of T.outlines) {
    p0.push(pts.length + 1); pn.push(o.p.length); for (const v of o.p) pts.push(v + 1);
    f0.push(fs2.length + 1); fn.push(o.faces.length); for (const f of o.faces) fs2.push(f + 1);
  }
  val('TO_COUNT', T.outlines.length);
  list('TO_P0', p0); list('TO_PN', pn); list('TOP', pts); list('TO_F0', f0); list('TO_FN', fn); list('TOF', fs2);
  list('TO_DETAIL', T.outlines.map((o) => (o.detail ? 1 : 0)));
  list('TO_W', T.outlines.map((o) => o.w));
  list('TO_RGB', T.outlines.map((o) => hex(o.rgb)));
}
list('TM_COS', matNames.map((m) => matCos(T.materials[m])));
list('TM_HUE', matNames.map((m) => T.materials[m].hue));
list('TM_BRIGHT', matNames.map((m) => T.materials[m].bright));
list('TM_SHADE', matNames.map((m) => T.materials[m].shade));
list('TM_RGB', matNames.map((m) => hex(T.materials[m].rgb)));

// ---------------- the maps (indices 1-based unless noted). Both maps' items share the lists (map 1
// first); per map: the range of its flats, its own section of the render grid, the physics grids, its
// big flats and its spawns.
const MAPS = [buildMap(1), buildMap(2)];
const wmat = (m) => MATS[m];
const lit = (n, m) => wmat(m).bright + 14 * (n[0] * SUN[0] + n[1] * SUN[1] + n[2] * SUN[2]);
const allFlats = MAPS.flatMap((M) => M.flats);
const allLines = MAPS.flatMap((M) => M.lines);
const allSolids = MAPS.flatMap((M) => M.solids);
const allProps = MAPS.flatMap((M) => M.props);
for (const [what, n] of [['flats', allFlats.length], ['lines', allLines.length], ['solids', allSolids.length], ['props', allProps.length]]) if (n >= 10000) throw new Error(`too many ${what} for the grid codes`);
// where each map's items start (0-based) in the shared lists
const first = (key) => [0, MAPS[0][key].length];
const flat0 = first('flats');
const line0 = first('lines');
const solid0 = first('solids');
const prop0 = first('props');
val('MAP_COUNT', 2);
list('MAP_FL0', flat0);
list('MAP_FL1', [MAPS[0].flats.length, allFlats.length]);
// flat patches
{
  const v0 = [], vn = [], vx = [], vy = [], cx = [], cy = [], cr = [], cos = [], hue = [], br = [], frgbF = [];
  for (const f of allFlats) {
    v0.push(vx.length + 1); vn.push(f.p.length);
    for (const p of f.p) { vx.push(p[0]); vy.push(p[1]); }
    const mx = f.p.reduce((s, p) => s + p[0], 0) / f.p.length, my = f.p.reduce((s, p) => s + p[1], 0) / f.p.length;
    cx.push(mx); cy.push(my); cr.push(Math.max(...f.p.map((p) => Math.hypot(p[0] - mx, p[1] - my))));
    cos.push(setBase[wmat(f.mat).set]); hue.push(wmat(f.mat).hue); br.push(wmat(f.mat).bright); frgbF.push(hex(wmat(f.mat).rgb));
  }
  val('FL_COUNT', allFlats.length);
  list('FL_V0', v0); list('FL_VN', vn); list('FV_X', vx); list('FV_Y', vy);
  list('FL_CX', cx); list('FL_CY', cy); list('FL_R', cr); list('FL_COS', cos); list('FL_HUE', hue); list('FL_BRIGHT', br); list('FL_RGB', frgbF);
}
// painted lines
val('LN_COUNT', allLines.length);
list('LN_AX', allLines.map((l) => l.a[0]));
list('LN_AY', allLines.map((l) => l.a[1]));
list('LN_BX', allLines.map((l) => l.b[0]));
list('LN_BY', allLines.map((l) => l.b[1]));
list('LN_RGB', allLines.map((l) => hex(l.rgb)));
list('LN_W', allLines.map((l) => l.w));
list('LN_DET', allLines.map((l) => l.det || 0));
list('LN_R', allLines.map((l) => r2(Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]) / 2)));
// solids: render faces and physics planes are the same faces; decos: pen lines on faces
{
  const sv0 = [], svn = [], svx = [], svy = [], svz = [], sf0 = [], sfn = [];
  const fnx = [], fny = [], fnz = [], fd = [], fcos = [], fhue = [], fbr = [], frgb = [], fv0 = [], fvn = [], fv = [], fd0 = [], fdn = [], fdf = [];
  const dax = [], day = [], daz = [], dbx = [], dby = [], dbz = [], dw = [], drgb = [];
  const ocx = [], ocy = [], ocz = [], ocr = [], oflat = [], k1x = [], k1y = [], k2x = [], k2y = [];
  for (const o of allSolids) {
    const base = svx.length;
    sv0.push(base + 1); svn.push(o.verts.length);
    for (const p of o.verts) { svx.push(p[0]); svy.push(p[1]); svz.push(p[2]); }
    sf0.push(fnx.length + 1); sfn.push(o.faces.length);
    for (const f of o.faces) {
      fv0.push(fv.length + 1); fvn.push(f.ids.length);
      for (const i of f.ids) fv.push(base + i + 1);
      fnx.push(f.n[0]); fny.push(f.n[1]); fnz.push(f.n[2]); fd.push(f.d);
      fcos.push(setBase[wmat(f.mat).set]); fhue.push(wmat(f.mat).hue); fbr.push(Math.round(lit(f.n, f.mat))); frgb.push(hex(wmat(f.mat).rgb));
      // lines for up close only (the floors cutting window columns into windows) go last
      const decos = [...f.deco.filter((d) => !d.near), ...f.deco.filter((d) => d.near)];
      fd0.push(dax.length + 1); fdn.push(decos.length); fdf.push(decos.filter((d) => !d.near).length);
      for (const d of decos) {
        dax.push(d.a[0]); day.push(d.a[1]); daz.push(d.a[2]); dbx.push(d.b[0]); dby.push(d.b[1]); dbz.push(d.b[2]); dw.push(d.w); drgb.push(hex(d.rgb));
      }
    }
    ocx.push(o.center[0]); ocy.push(o.center[1]); ocz.push(o.center[2]); ocr.push(o.r);
    // ramps, hills and low things go behind what stands on them; buildings sort by their far end
    oflat.push(o.tall || o.key || o.kind === 'car' ? 0 : 1);
    const k = o.key || [0, 0, 0, 0];
    k1x.push(k[0]); k1y.push(k[1]); k2x.push(k[2]); k2y.push(k[3]);
  }
  val('SO_COUNT', allSolids.length);
  list('SO_V0', sv0); list('SO_VN', svn); list('SV_X', svx); list('SV_Y', svy); list('SV_Z', svz);
  list('SO_F0', sf0); list('SO_FN', sfn);
  list('SF_V0', fv0); list('SF_VN', fvn); list('SFV', fv);
  list('SF_NX', fnx); list('SF_NY', fny); list('SF_NZ', fnz); list('SF_D', fd);
  list('SF_COS', fcos); list('SF_HUE', fhue); list('SF_BRIGHT', fbr); list('SF_RGB', frgb);
  list('SF_D0', fd0); list('SF_DN', fdn); list('SF_DNF', fdf);
  list('DL_AX', dax); list('DL_AY', day); list('DL_AZ', daz); list('DL_BX', dbx); list('DL_BY', dby); list('DL_BZ', dbz); list('DL_W', dw); list('DL_RGB', drgb);
  list('SO_CX', ocx); list('SO_CY', ocy); list('SO_CZ', ocz); list('SO_R', ocr); list('SO_FLAT', oflat);
  list('SO_K1X', k1x); list('SO_K1Y', k1y); list('SO_K2X', k2x); list('SO_K2Y', k2y);
  console.log(`decos: ${dax.length} lines`);
}
// billboard props
const propKinds = Object.keys(PROPS);
val('PR_COUNT', allProps.length);
list('PR_X', allProps.map((t) => t.p[0]));
list('PR_Y', allProps.map((t) => t.p[1]));
list('PR_COS', allProps.map((t) => num[`prop_${t.kind}`]));
list('PR_S', allProps.map((t) => r2(t.size)));
list('PR_HIT', allProps.map((t) => PROPS[t.kind].hit));
list('PR_FAR', allProps.map((t) => PROPS[t.kind].far));
list('PR_DRAG', allProps.map((t) => PROPS[t.kind].drag || 1));
list('PR_H', allProps.map((t) => r2(PROPS[t.kind].h * t.size)));
val('PROP_PXM', PROP_PXM);
// render grid: per map, which flats, lines, solids and props overlap each 64 m cell (code: kind *
// 10000 + index, 1-based, indices into the shared lists). An item is listed in every cell its bounding
// circle touches; the renderer marks what it has already looked at this frame. Big flats are not in
// the grid: the renderer checks them every frame.
{
  const CELLR = 64;
  const x0 = -LIMIT - 32;
  const n = Math.ceil((2 * LIMIT + 64) / CELLR);
  const start = [], items = [], rg0 = [], big = [], bf0 = [], bf1 = [];
  MAPS.forEach((M, m) => {
    const cells = Array.from({ length: n * n }, () => []);
    const addTo = (cx, cy, rad, code) => {
      const c0 = Math.max(0, Math.floor((cx - rad - x0) / CELLR)), c1 = Math.min(n - 1, Math.floor((cx + rad - x0) / CELLR));
      const r0 = Math.max(0, Math.floor((cy - rad - x0) / CELLR)), r1 = Math.min(n - 1, Math.floor((cy + rad - x0) / CELLR));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) cells[r * n + c].push(code);
    };
    bf0.push(big.length);
    M.flats.forEach((f, i) => {
      const mx = f.p.reduce((s, p) => s + p[0], 0) / f.p.length, my = f.p.reduce((s, p) => s + p[1], 0) / f.p.length;
      const rad = Math.max(...f.p.map((p) => Math.hypot(p[0] - mx, p[1] - my)));
      if (rad > 60) big.push(flat0[m] + i + 1);
      else addTo(mx, my, rad, 10000 + flat0[m] + i + 1);
    });
    bf1.push(big.length);
    M.lines.forEach((l, i) => addTo((l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2, Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]) / 2, 20000 + line0[m] + i + 1));
    M.solids.forEach((o, i) => addTo(o.center[0], o.center[1], o.r, 30000 + solid0[m] + i + 1));
    M.props.forEach((t, i) => addTo(t.p[0], t.p[1], 3, 40000 + prop0[m] + i + 1));
    rg0.push(start.length);
    for (const c of cells) { start.push(items.length + 1); items.push(...c); }
    start.push(items.length + 1);
  });
  list('BIG_FLATS', big);
  list('MAP_BF0', bf0);
  list('MAP_BF1', bf1);
  val('RG_X0', x0); val('RG_CELL', CELLR); val('RG_N', n);
  list('MAP_RG0', rg0);
  list('RG_START', start); list('RG_ITEM', items);
  console.log(`render grid: ${n}x${n} cells per map, ${items.length} entries`);
}
// physics grids (32 m cells, must match physics.js), per map: the solids overlapping each cell, and
// the props that can be knocked over near each cell (1-based; starts are 0-based into the item list)
{
  const CELL = 32;
  const x0 = -LIMIT - 64;
  const n = Math.ceil((2 * LIMIT + 128) / CELL);
  const start = [], items = [], pg0 = [], pstart = [], pitems = [];
  MAPS.forEach((M, m) => {
    const cells = Array.from({ length: n * n }, () => []);
    const pcells = Array.from({ length: n * n }, () => []);
    const span = (cx, cy, rad, to, code) => {
      const c0 = Math.max(0, Math.floor((cx - rad - x0) / CELL)), c1 = Math.min(n - 1, Math.floor((cx + rad - x0) / CELL));
      const r0 = Math.max(0, Math.floor((cy - rad - x0) / CELL)), r1 = Math.min(n - 1, Math.floor((cy + rad - x0) / CELL));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) to[r * n + c].push(code);
    };
    M.solids.forEach((o, i) => span(o.center[0], o.center[1], o.r, cells, solid0[m] + i + 1));
    M.props.forEach((t, i) => { if (PROPS[t.kind].hit > 0) span(t.p[0], t.p[1], PROPS[t.kind].hit * t.size + 3.5, pcells, prop0[m] + i + 1); });
    pg0.push(start.length);
    for (const c of cells) { start.push(items.length); items.push(...c); }
    start.push(items.length);
    for (const c of pcells) { pstart.push(pitems.length); pitems.push(...c); }
    pstart.push(pitems.length);
  });
  val('PG_X0', x0); val('PG_N', n);
  list('MAP_PG0', pg0);
  list('PG_START', start); list('PG_ITEM', items);
  list('PP_START', pstart); list('PP_ITEM', pitems);
}
// the zoomed minimap: per map, its ground patches and bigger solids as rectangles (bounding boxes;
// round patches a little inside theirs), patches first, in the render grid's cells (each cell's list in
// that order, so drawing cell by cell still puts a patch under what stands on it). The city's asphalt
// is the minimap's background; the grass round it is four rectangles.
{
  const rects = [];
  const start = [], items = [], mm0 = [];
  const CELLR = 64;
  const x0g = -LIMIT - 32;
  const n = Math.ceil((2 * LIMIT + 64) / CELLR);
  MAPS.forEach((M, m) => {
    const mine = [];
    const box = (pts, shrink, rgb) => {
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      let a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys);
      if (shrink < 1) {
        const mx = (a + b) / 2, my = (c + d) / 2;
        a = mx + (a - mx) * shrink; b = mx + (b - mx) * shrink; c = my + (c - my) * shrink; d = my + (d - my) * shrink;
      }
      mine.push({ x0: r2(a), y0: r2(c), x1: r2(b), y1: r2(d), rgb: hex(rgb) });
    };
    if (m === 1) {
      const R = 407, E = LIMIT + 20;
      const g = wmat(mat(M.ground)).rgb;
      box([[-E, -E], [E, -R]], 1, g); box([[-E, R], [E, E]], 1, g); box([[-E, -R], [-R, R]], 1, g); box([[R, -R], [E, R]], 1, g);
    }
    for (const f of M.flats) {
      const xs = f.p.map((p) => p[0]);
      if (m === 1 && Math.max(...xs) - Math.min(...xs) > 500) continue; // the city's asphalt
      box(f.p, f.p.length >= 8 ? 0.8 : 1, wmat(f.mat).rgb);
    }
    for (const o of M.solids) {
      if (o.r < 4.5) continue;
      const top = o.faces.reduce((a, f) => (f.n[2] > a.n[2] ? f : a));
      box(o.verts, o.kind === 'prism' ? 0.85 : 1, wmat(top.mat).rgb);
    }
    const base = rects.length;
    const cells = Array.from({ length: n * n }, () => []);
    mine.forEach((q, k) => {
      const c0 = Math.max(0, Math.floor((q.x0 - x0g) / CELLR)), c1 = Math.min(n - 1, Math.floor((q.x1 - x0g) / CELLR));
      const r0 = Math.max(0, Math.floor((q.y0 - x0g) / CELLR)), r1 = Math.min(n - 1, Math.floor((q.y1 - x0g) / CELLR));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) cells[r * n + c].push(base + k + 1);
    });
    mm0.push(start.length);
    for (const c of cells) { start.push(items.length + 1); items.push(...c); }
    start.push(items.length + 1);
    rects.push(...mine);
  });
  val('MM_COUNT', rects.length);
  list('MM_X0', rects.map((q) => q.x0)); list('MM_Y0', rects.map((q) => q.y0));
  list('MM_X1', rects.map((q) => q.x1)); list('MM_Y1', rects.map((q) => q.y1));
  list('MM_RGB', rects.map((q) => q.rgb));
  list('MAP_MM0', mm0); list('MM_START', start); list('MM_ITEM', items);
  console.log(`minimap: ${rects.length} rectangles, ${items.length} cell entries`);
}
// places to start from (number keys)
{
  const all = MAPS.flatMap((M) => M.spawns);
  list('MAP_SP0', [0, MAPS[0].spawns.length]);
  list('MAP_SPN', MAPS.map((M) => M.spawns.length));
  list('SPOT_X', all.map((s) => s.p[0]));
  list('SPOT_Y', all.map((s) => s.p[1]));
  list('SPOT_H', all.map((s) => s.heading));
  list('SPOT_NAME', all.map((s) => s.name));
}
// the bare ground of each map (under the truck's shadow when it is on no patch)
{
  const g = MAPS.map((M) => wmat(mat(M.ground)));
  list('MAP_GCOS', g.map((m) => setBase[m.set]));
  list('MAP_GHUE', g.map((m) => m.hue));
  list('MAP_GBRIGHT', g.map((m) => m.bright));
  list('MAP_GRGB', g.map((m) => hex(m.rgb)));
}
list('BD_NAMES', BD_NAMES);
val('MAP_LIMIT', LIMIT);

// ---------------- costume numbers
val('C_BIG', num.big);
val('C_TRI_WHITE', setBase.white);
val('C_TRI_PASTEL', setBase.pastel);
val('C_TRI_VIVID', setBase.vivid);
val('TRI_STEP', TRI_STEP);
val('TRI_COUNT', TRI_COUNT);
val('C_TRIS', smallBase.white);
val('TRIS_STEP', TRIS_STEP);
val('TRIS_COUNT', TRIS_COUNT);
if (smallBase.pastel !== smallBase.white + TRIS_COUNT || setBase.pastel !== setBase.white + TRI_COUNT) throw new Error('triangle sets out of order');
val('C_TYRE', num.tyre_0_0);
list('TYRE_ANGLES', TYRE_ANGLES);
val('TYRE_PHASES', TYRE_PHASES);
val('TYRE_R', TYRE_R);
val('C_HILLS', num.hills_0);
val('HILLS_W', PIECE_W);
val('DEG_PX', DEG_PX);
val('C_GLYPH', glyph0);
val('FONT_R', FONT_CHARS.indexOf('R'));
val('FONT_PCT', FONT_CHARS.indexOf('%'));
val('FONT_CHARS', FONT_CHARS);
val('C_DIGIT', bigDigit0);
for (const n of ['tacho', 'joy_base', 'joy_knob', 'btn_reset', 'btn_cam', 'btn_map', 'btn_horn', 'btn_orbit', 'btn_orbit_on', 'btn_slow', 'btn_slow_on', 'btn_beam', 'btn_beam_on', 'btn_gate', 'btn_gate_on', 'btn_menu', 'sky_orbit', 'ground_orbit_1', 'mm_bg_1', 'mm_frame', 'mm_car', 'bigmap_1', 'menu', 'menu_sel', 'help']) val(`C_${n.toUpperCase()}`, num[n]);
val('MM_HALF', MM_HALF);
val('MM_SCALE', MM_SCALE);
val('MM_INNER', MM_HALF - MM_FRAME + 1);
val('TACHO_R', TACHO_R);
val('C_SEG', num.seg_0);
val('C_SEG_R', num.seg_R);
val('SEG_ADV', SEG_ADV);
val('DMG_R', DMG_R);
val('DMG_SPAN', DMG_SPAN);
val('DMG_SEGS', DMG_SEGS);
// damage arc colours, bottom to top: green, yellow, red
list('DMG_RGB', Array.from({ length: DMG_SEGS }, (_, k) => {
  const t = k / (DMG_SEGS - 1);
  const lerp = (a, b, u) => a.map((v, i) => Math.round(v + (b[i] - v) * u));
  const c = t < 0.5 ? lerp([74, 211, 107], [242, 212, 74], t * 2) : lerp([242, 212, 74], [232, 64, 47], (t - 0.5) * 2);
  return c[0] * 65536 + c[1] * 256 + c[2];
}));
val('CARD_DX', CARD_DX);
val('CARD_Y', CARD_Y);
val('CARD_W', CARD_W);
val('CARD_H', CARD_H);
val('MAP_BIG', MAP_BIG);
val('SUN_X', SUN[0]);
val('SUN_Y', SUN[1]);
val('SUN_Z', SUN[2]);

fs.writeFileSync(path.join(GEN, 'data.js'), `// Generated by games/nobedrive/tools/gen-assets.mjs — do not edit by hand.\n${lists.join('\n')}\n`);
fs.writeFileSync(path.join(GEN, 'costumes.js'), `// Generated by games/nobedrive/tools/gen-assets.mjs — do not edit by hand.\nexport const NOBE_COSTUMES = ${JSON.stringify(costumes).replace(/},{/g, '},\n  {')};\nexport const NOBE_BACKDROPS = ${JSON.stringify(backdrops)};\n`);
const kb = (f) => (fs.statSync(f).size / 1024).toFixed(1);
console.log(`${costumes.length} costumes, ${backdrops.length} backdrops; data.js ${kb(path.join(GEN, 'data.js'))} KB`);
console.log(`truck: ${T.verts.length} vertices, ${T.quads.length} quads; ${MAPS.map((M, i) => `${MAP_NAMES[i]}: ${M.flats.length} flats, ${M.lines.length} lines, ${M.solids.length} solids, ${M.props.length} props`).join('; ')}`);
