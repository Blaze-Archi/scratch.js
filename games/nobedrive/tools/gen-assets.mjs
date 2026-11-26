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
import { buildWorld, mapSVG, LIMIT, MATS } from './world.mjs';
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

export const SUN = (() => { const v = [-0.45, -0.35, 0.82]; const l = Math.hypot(...v); return v.map((x) => x / l); })();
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

// ------------------------------------------------------------------ trees (billboards, base at the centre)
function treeArt(kind) {
  if (kind === 0) {
    // round leafy tree, 10 m tall at 20 px per metre
    return svg(150, 204, `<rect x="66" y="120" width="18" height="82" rx="4" fill="#6b4a2e" stroke="#1d140c" stroke-width="4"/>
<circle cx="75" cy="78" r="58" fill="#3f8a3a" stroke="#14301a" stroke-width="5"/>
<circle cx="52" cy="98" r="30" fill="#4a9a42"/><circle cx="96" cy="62" r="26" fill="#56a64b"/><circle cx="60" cy="52" r="18" fill="#62b257"/>
<circle cx="75" cy="78" r="58" fill="none" stroke="#14301a" stroke-width="5"/>`);
  }
  return svg(120, 244, `<rect x="52" y="190" width="16" height="52" rx="4" fill="#5c3f27" stroke="#1d140c" stroke-width="4"/>
<polygon points="60,4 108,104 12,104" fill="#2f6b3a" stroke="#102a16" stroke-width="5" stroke-linejoin="round"/>
<polygon points="60,58 116,168 4,168" fill="#2f6b3a" stroke="#102a16" stroke-width="5" stroke-linejoin="round"/>
<polygon points="60,110 116,206 4,206" fill="#2a6234" stroke="#102a16" stroke-width="5" stroke-linejoin="round"/>
<polygon points="60,16 84,66 36,66" fill="#3d8248"/><polygon points="60,72 92,136 30,136" fill="#3a7c45"/>`);
}
const TREE_H = [10, 12]; // metres
add('tree_0', treeArt(0), [75, 202]);
add('tree_1', treeArt(1), [60, 242]);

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
add('panel', svg(132, 58, `<rect x="1" y="1" width="130" height="56" rx="10" fill="#0c1014" fill-opacity="0.6" stroke="#ffffff" stroke-opacity="0.22" stroke-width="2"/>${label('KM/H', 82, 8, 1.4, '#9fd8ff', 'rgba(0,0,0,0)')}${label('DMG', 8, 38, 1.4, '#ffb59f', 'rgba(0,0,0,0)')}${label('%', 100, 38, 1.4, '#ffb59f', 'rgba(0,0,0,0)')}${label('GEAR', 82, 22, 1.1, '#c6f2a8', 'rgba(0,0,0,0)')}`), [0, 58]);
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
for (const [name, text, color, on] of [['reset', 'RESET', '#ffffff'], ['cam', 'CAM', '#9fd8ff'], ['map', 'MAP', '#c6f2a8'], ['horn', 'HORN', '#ffd36b'], ['orbit', 'ORBIT', '#f2d44a'], ['orbit_on', 'ORBIT', '#0c1014', '#f2d44a'], ['slow', 'SLOW', '#9fd8ff'], ['slow_on', 'SLOW', '#0c1014', '#9fd8ff'], ['beam', 'BEAMS', '#ff9f7a'], ['beam_on', 'BEAMS', '#0c1014', '#ff9f7a'], ['gate', 'GATE', '#e8eef5'], ['gate_on', 'GATE', '#0c1014', '#e8eef5']]) {
  const w = 58;
  const h = 30;
  add(`btn_${name}`, svg(w, h, `<rect x="1.5" y="1.5" width="${w - 3}" height="${h - 3}" rx="8" fill="${on || '#0c1014'}" fill-opacity="${on ? 0.95 : 0.72}" stroke="#ffffff" stroke-opacity="0.55" stroke-width="2"/>${label(text, (w - textWidth(text, 1.6)) / 2, (h - 7 * 1.6) / 2, 1.6, color, 'rgba(0,0,0,0)')}`), [w / 2, h / 2]);
}
// orbit camera: its pitch is free, so the sky and the grass are two costumes stamped against the
// horizon (the backdrops only fit the three fixed camera pitches). Two, because Scratch draws no
// costume taller than 1.5 stages: the sky (above the horizon, rotation centre at its foot) and the
// grass (below it, centre at its top).
add('sky_orbit', svg(484, 300, `<defs><linearGradient id="os" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4f9bd8"/><stop offset="0.45" stop-color="#5fa8e0"/><stop offset="1" stop-color="#cfe6f3"/></linearGradient></defs><rect width="484" height="300" fill="url(#os)"/>`), [242, 300]);
add('grass_orbit', svg(484, 500, `<defs><linearGradient id="og" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b7cfa2"/><stop offset="0.06" stop-color="#8fbb62"/><stop offset="1" stop-color="#628f3b"/></linearGradient></defs><rect width="484" height="500" fill="url(#og)"/>`), [242, 0]);
// minimap: the whole map, 120 px
const MAP_PX = 120;
add('minimap', svg(MAP_PX + 6, MAP_PX + 6, `<rect x="0" y="0" width="${MAP_PX + 6}" height="${MAP_PX + 6}" rx="8" fill="#0c1014" fill-opacity="0.7"/><g transform="translate(3 3)"><clipPath id="mc"><rect width="${MAP_PX}" height="${MAP_PX}" rx="6"/></clipPath><g clip-path="url(#mc)">${mapSVG(MAP_PX, { detail: false })}</g></g>`), [(MAP_PX + 6) / 2, (MAP_PX + 6) / 2]);
const MAP_BIG = 340;
add('bigmap', svg(MAP_BIG + 10, MAP_BIG + 10, `<rect x="0" y="0" width="${MAP_BIG + 10}" height="${MAP_BIG + 10}" rx="10" fill="#0c1014" fill-opacity="0.85"/><g transform="translate(5 5)">${mapSVG(MAP_BIG)}</g>`), [(MAP_BIG + 10) / 2, (MAP_BIG + 10) / 2]);
// title card
{
  const w = 330;
  const h = 150;
  let body = `<rect x="2" y="2" width="${w - 4}" height="${h - 4}" rx="16" fill="#0c1014" fill-opacity="0.78" stroke="#f2d44a" stroke-width="3"/>`;
  body += label('NOBE', (w - textWidth('NOBE', 7)) / 2, 16, 7, '#f2d44a', 'rgba(0,0,0,0.6)');
  body += label('DRIVE', (w - textWidth('DRIVE', 4)) / 2, 72, 4, '#ffffff', 'rgba(0,0,0,0.6)');
  const t1 = '3D NODE-BEAM FREE ROAM';
  body += label(t1, (w - textWidth(t1, 1.5)) / 2, 110, 1.5, '#9fd8ff', 'rgba(0,0,0,0)');
  const t2 = 'PRESS ANY KEY OR TAP TO DRIVE';
  body += label(t2, (w - textWidth(t2, 1.4)) / 2, 128, 1.4, '#e8eef5', 'rgba(0,0,0,0)');
  add('title', svg(w, h, body), [w / 2, h / 2]);
}
const help = ['ARROWS OR WASD  DRIVE AND STEER', 'SPACE  HANDBRAKE      H  HORN', 'R  RESET HERE    T  BACK TO THE GARAGE', 'C  CAMERA      M  MAP      P  PAUSE', 'O  ORBIT CAMERA: DRAG TO LOOK AROUND', 'L  SLOW MOTION   B  BEAM VIEW   G  TAILGATE', 'TOUCH: DRAG THE STICK UP TO DRIVE,', 'DOWN TO BRAKE AND REVERSE, SIDEWAYS TO STEER'];
{
  const w = 420;
  const h = 40 + help.length * 18;
  let body = `<rect x="2" y="2" width="${w - 4}" height="${h - 4}" rx="12" fill="#0c1014" fill-opacity="0.85" stroke="#ffffff" stroke-opacity="0.4" stroke-width="2"/>`;
  body += label('PAUSED', (w - textWidth('PAUSED', 2.4)) / 2, 10, 2.4, '#f2d44a', 'rgba(0,0,0,0)');
  help.forEach((l, i) => { body += label(l, 18, 36 + i * 18, 1.5, '#e8eef5', 'rgba(0,0,0,0)'); });
  add('help', svg(w, h, body), [w / 2, h / 2]);
}

// ------------------------------------------------------------------ backdrops: sky, hazy horizon, grass
function backdrop(pitch) {
  const hy = 180 - FOCAL * Math.tan((pitch * Math.PI) / 180);
  return svg(480, 360, `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5fa8e0"/><stop offset="1" stop-color="#cfe6f3"/></linearGradient>
<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b7cfa2"/><stop offset="0.1" stop-color="#8fbb62"/><stop offset="1" stop-color="#6c9e43"/></linearGradient></defs>
<rect width="480" height="${r2(hy)}" fill="url(#s)"/><rect y="${r2(hy)}" width="480" height="${r2(360 - hy)}" fill="url(#g)"/>`);
}
const backdrops = [];
for (const [name, pitch] of [['chase', PITCH], ['low', 5], ['high', 24]]) {
  fs.writeFileSync(path.join(ASSETS, `sky_${name}.svg`), backdrop(pitch));
  backdrops.push({ name: `sky_${name}`, file: `assets/sky_${name}.svg` });
}

// ------------------------------------------------------------------ sounds (shared with Nobe)
for (const f of ['engine-idle.wav', 'engine-low.wav', 'engine-mid.wav', 'sfx-skid.wav', 'sfx-scrape.wav', 'sfx-horn.wav', 'sfx-thud.wav', 'sfx-crunch.wav', 'sfx-crash.wav', 'sfx-glass.wav', 'sfx-start.wav', 'sfx-clunk.wav', 'sfx-pop.wav']) {
  fs.copyFileSync(path.join(NOBE_ASSETS, f), path.join(ASSETS, f));
}

// ================================================================== data tables
const T = buildTruck();
const V = T.veh;
const W = buildWorld();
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

// ---------------- render: the world (indices 1-based)
const wmat = (m) => MATS[m];
const lit = (n, m) => wmat(m).bright + 14 * (n[0] * SUN[0] + n[1] * SUN[1] + n[2] * SUN[2]);
// flat patches
{
  const v0 = [], vn = [], vx = [], vy = [], cx = [], cy = [], cr = [], cos = [], hue = [], br = [], frgbF = [];
  for (const f of W.flats) {
    v0.push(vx.length + 1); vn.push(f.p.length);
    for (const p of f.p) { vx.push(p[0]); vy.push(p[1]); }
    const mx = f.p.reduce((s, p) => s + p[0], 0) / f.p.length, my = f.p.reduce((s, p) => s + p[1], 0) / f.p.length;
    cx.push(mx); cy.push(my); cr.push(Math.max(...f.p.map((p) => Math.hypot(p[0] - mx, p[1] - my))));
    cos.push(setBase[wmat(f.mat).set]); hue.push(wmat(f.mat).hue); br.push(wmat(f.mat).bright); frgbF.push(hex(wmat(f.mat).rgb));
  }
  val('FL_COUNT', W.flats.length);
  list('FL_V0', v0); list('FL_VN', vn); list('FV_X', vx); list('FV_Y', vy);
  list('FL_CX', cx); list('FL_CY', cy); list('FL_R', cr); list('FL_COS', cos); list('FL_HUE', hue); list('FL_BRIGHT', br); list('FL_RGB', frgbF);
}
val('LN_COUNT', W.lines.length);
list('LN_AX', W.lines.map((l) => l.a[0]));
list('LN_AY', W.lines.map((l) => l.a[1]));
list('LN_BX', W.lines.map((l) => l.b[0]));
list('LN_BY', W.lines.map((l) => l.b[1]));
list('LN_RGB', W.lines.map((l) => hex(l.rgb)));
list('LN_W', W.lines.map((l) => l.w));
list('LN_R', W.lines.map((l) => r2(Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]) / 2)));
// solids: render faces and physics planes are the same faces
{
  const sv0 = [], svn = [], svx = [], svy = [], svz = [], sf0 = [], sfn = [];
  const fv0 = [], fvn = [], fv = [], fnx = [], fny = [], fnz = [], fd = [], fcos = [], fhue = [], fbr = [], frgb = [];
  const ocx = [], ocy = [], ocz = [], ocr = [], oflat = [];
  for (const o of W.solids) {
    const base = svx.length;
    sv0.push(base + 1); svn.push(o.verts.length);
    for (const p of o.verts) { svx.push(p[0]); svy.push(p[1]); svz.push(p[2]); }
    sf0.push(fnx.length + 1); sfn.push(o.faces.length);
    for (const f of o.faces) {
      fv0.push(fv.length + 1); fvn.push(f.ids.length);
      for (const i of f.ids) fv.push(base + i + 1);
      fnx.push(f.n[0]); fny.push(f.n[1]); fnz.push(f.n[2]); fd.push(f.d);
      fcos.push(setBase[wmat(f.mat).set]); fhue.push(wmat(f.mat).hue); fbr.push(Math.round(lit(f.n, f.mat))); frgb.push(hex(wmat(f.mat).rgb));
    }
    ocx.push(o.center[0]); ocy.push(o.center[1]); ocz.push(o.center[2]); ocr.push(o.r);
    oflat.push(o.kind === 'box' && o.tall ? 0 : 1);
  }
  val('SO_COUNT', W.solids.length);
  list('SO_V0', sv0); list('SO_VN', svn); list('SV_X', svx); list('SV_Y', svy); list('SV_Z', svz);
  list('SO_F0', sf0); list('SO_FN', sfn);
  list('SF_V0', fv0); list('SF_VN', fvn); list('SFV', fv);
  list('SF_NX', fnx); list('SF_NY', fny); list('SF_NZ', fnz); list('SF_D', fd);
  list('SF_COS', fcos); list('SF_HUE', fhue); list('SF_BRIGHT', fbr); list('SF_RGB', frgb);
  list('SO_CX', ocx); list('SO_CY', ocy); list('SO_CZ', ocz); list('SO_R', ocr); list('SO_FLAT', oflat);
}
val('TR_COUNT', W.trees.length);
list('TR_X', W.trees.map((t) => t.p[0]));
list('TR_Y', W.trees.map((t) => t.p[1]));
list('TR_COS', W.trees.map((t) => num[`tree_${t.kind}`]));
list('TR_S', W.trees.map((t) => r2(t.size)));
val('TREE_PXM', 20.3); // tree costumes: px per metre at 100%
// render grid: which flats, lines, solids and trees overlap each 64 m cell (code: kind * 10000 +
// index, 1-based). An item is listed in every cell its bounding circle touches; the renderer marks
// what it has already looked at this frame.
{
  const CELLR = 64;
  const x0 = -LIMIT - 32;
  const n = Math.ceil((2 * LIMIT + 64) / CELLR);
  const cells = Array.from({ length: n * n }, () => []);
  const addTo = (cx, cy, rad, code) => {
    const c0 = Math.max(0, Math.floor((cx - rad - x0) / CELLR)), c1 = Math.min(n - 1, Math.floor((cx + rad - x0) / CELLR));
    const r0 = Math.max(0, Math.floor((cy - rad - x0) / CELLR)), r1 = Math.min(n - 1, Math.floor((cy + rad - x0) / CELLR));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) cells[r * n + c].push(code);
  };
  // big ground patches are not in the grid: the renderer checks them every frame
  const bigFlats = [];
  W.flats.forEach((f, i) => {
    const mx = f.p.reduce((s, p) => s + p[0], 0) / f.p.length, my = f.p.reduce((s, p) => s + p[1], 0) / f.p.length;
    const rad = Math.max(...f.p.map((p) => Math.hypot(p[0] - mx, p[1] - my)));
    if (rad > 60) bigFlats.push(i + 1);
    else addTo(mx, my, rad, 10000 + i + 1);
  });
  list('BIG_FLATS', bigFlats);
  W.lines.forEach((l, i) => addTo((l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2, Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]) / 2, 20000 + i + 1));
  W.solids.forEach((o, i) => addTo(o.center[0], o.center[1], o.r, 30000 + i + 1));
  W.trees.forEach((t, i) => addTo(t.p[0], t.p[1], 3, 40000 + i + 1));
  const start = [], items = [];
  for (const c of cells) { start.push(items.length + 1); items.push(...c); }
  start.push(items.length + 1);
  val('RG_X0', x0); val('RG_CELL', CELLR); val('RG_N', n);
  list('RG_START', start); list('RG_ITEM', items);
  val('ITEM_COUNT', 50000);
  console.log(`render grid: ${n}x${n} cells, ${items.length} entries`);
}
// physics grid (32 m cells, must match physics.js): solids overlapping each cell (1-based)
{
  const CELL = 32;
  const x0 = -LIMIT - 64;
  const n = Math.ceil((2 * LIMIT + 128) / CELL);
  const cells = Array.from({ length: n * n }, () => []);
  W.solids.forEach((o, i) => {
    const c0 = Math.max(0, Math.floor((o.center[0] - o.r - x0) / CELL)), c1 = Math.min(n - 1, Math.floor((o.center[0] + o.r - x0) / CELL));
    const r0 = Math.max(0, Math.floor((o.center[1] - o.r - x0) / CELL)), r1 = Math.min(n - 1, Math.floor((o.center[1] + o.r - x0) / CELL));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) cells[r * n + c].push(i + 1);
  });
  const start = [], items = [];
  for (const c of cells) { start.push(items.length); items.push(...c); }
  start.push(items.length);
  val('PG_X0', x0); val('PG_N', n);
  list('PG_START', start); list('PG_ITEM', items);
}
val('SPAWN_X', W.spawns[0].p[0]);
val('SPAWN_Y', W.spawns[0].p[1]);
val('SPAWN_HEADING', W.spawns[0].heading);
list('SPOT_X', W.spawns.map((s) => s.p[0]));
list('SPOT_Y', W.spawns.map((s) => s.p[1]));
list('SPOT_H', W.spawns.map((s) => s.heading));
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
val('FONT_CHARS', FONT_CHARS);
val('C_DIGIT', bigDigit0);
for (const n of ['panel', 'joy_base', 'joy_knob', 'btn_reset', 'btn_cam', 'btn_map', 'btn_horn', 'btn_orbit', 'btn_orbit_on', 'btn_slow', 'btn_slow_on', 'btn_beam', 'btn_beam_on', 'btn_gate', 'btn_gate_on', 'sky_orbit', 'grass_orbit', 'minimap', 'bigmap', 'title', 'help']) val(`C_${n.toUpperCase()}`, num[n]);
val('MAP_PX', MAP_PX);
val('MAP_BIG', MAP_BIG);
val('SUN_X', SUN[0]);
val('SUN_Y', SUN[1]);
val('SUN_Z', SUN[2]);

fs.writeFileSync(path.join(GEN, 'data.js'), `// Generated by games/nobedrive/tools/gen-assets.mjs — do not edit by hand.\n${lists.join('\n')}\n`);
fs.writeFileSync(path.join(GEN, 'costumes.js'), `// Generated by games/nobedrive/tools/gen-assets.mjs — do not edit by hand.\nexport const NOBE_COSTUMES = ${JSON.stringify(costumes).replace(/},{/g, '},\n  {')};\nexport const NOBE_BACKDROPS = ${JSON.stringify(backdrops)};\n`);
const kb = (f) => (fs.statSync(f).size / 1024).toFixed(1);
console.log(`${costumes.length} costumes, ${backdrops.length} backdrops; data.js ${kb(path.join(GEN, 'data.js'))} KB`);
console.log(`truck: ${T.verts.length} vertices, ${T.quads.length} quads; world: ${W.flats.length} flats, ${W.solids.length} solids, ${W.trees.length} trees`);
