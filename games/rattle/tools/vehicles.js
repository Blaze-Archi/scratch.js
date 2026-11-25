// Rattle Run vehicles: physics and artwork.
//
// Coordinates are body-local, in stage pixels, y up, origin at the centre of mass. The art is
// drawn in the same frame (the generator flips it into SVG's y-down space), so the costumes'
// rotation centres sit exactly on the centre of mass.
//
//   mass, inertia      chassis mass and a multiplier on its box inertia (more = steadier)
//   size               [w, h] of the box used for the inertia
//   circles            collision circles [x, y, r, fragile]; fragile ones are the roof / head:
//                      touching anything with them ends the run
//   wheels             [x, y, radius, mass, driven, tyre costume] (x, y = suspension anchor)
//   rest, k, d, lo, hi suspension: spring rest length, stiffness, damping, travel limits (px
//                      below the anchor)
//   torque, spin       motor torque and top wheel speed (degrees per substep); revSpin reverse
//   air                air control (degrees per substep^2), roll = coasting drag torque
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const INK = '#1b1b24';
const r1 = (v) => Math.round(v * 100) / 100;
const pts = (a) => a.map(([x, y]) => `${r1(x)},${r1(y)}`).join(' ');
const poly = (a, fill, extra = '') => `<polygon points="${pts(a)}" fill="${fill}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round" ${extra}/>`;
const circ = (x, y, r, fill, sw = 2.5) => `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}" fill="${fill}" stroke="${INK}" stroke-width="${sw}"/>`;
const dot = (x, y, r, fill) => `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}" fill="${fill}"/>`;
const line = (a, col, w) => `<polyline points="${pts(a)}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

/** A driver's head (helmet + visor), seen from the side, facing right. */
function driver(x, y, helmet = '#f7f7f2') {
  return `${circ(x, y, 6.2, helmet, 2)}<path d="M${r1(x + 1)},${r1(y + 2.5)} L${r1(x + 6)},${r1(y + 2)} L${r1(x + 6)},${r1(y - 2.6)} L${r1(x + 1)},${r1(y - 2)} Z" fill="#2a3448"/>${dot(x - 2, y + 3, 1.4, '#ffffff')}`;
}

// ---------------------------------------------------------------- tyres
function tyre(r, opts = {}) {
  const { rim = '#c9ced6', rimR = r * 0.52, tread = 0, treadDepth = 2.2, bolts = 5, spokes = 0, hub = '#5b616e', tyreCol = '#2a2a32' } = opts;
  let s = `<circle r="${r1(r - 1.2)}" fill="${tyreCol}" stroke="${INK}" stroke-width="2.4"/>`;
  if (tread) {
    for (let i = 0; i < tread; i++) {
      const a = (i / tread) * Math.PI * 2;
      const c = Math.cos(a);
      const sn = Math.sin(a);
      const w = 0.22;
      const p = [
        [Math.cos(a - w) * (r - 1.2), Math.sin(a - w) * (r - 1.2)],
        [Math.cos(a - w * 0.7) * (r - 1.2 + treadDepth), Math.sin(a - w * 0.7) * (r - 1.2 + treadDepth)],
        [Math.cos(a + w * 0.7) * (r - 1.2 + treadDepth), Math.sin(a + w * 0.7) * (r - 1.2 + treadDepth)],
        [Math.cos(a + w) * (r - 1.2), Math.sin(a + w) * (r - 1.2)],
      ];
      s += `<polygon points="${pts(p)}" fill="${tyreCol}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>`;
      void c;
      void sn;
    }
    s += `<circle r="${r1(r - 2.4)}" fill="${tyreCol}"/>`;
  }
  s += `<circle r="${r1(r * 0.8)}" fill="none" stroke="#3c3c46" stroke-width="1.2"/>`;
  s += circ(0, 0, rimR, rim, 2);
  if (spokes) {
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      s += `<line x1="0" y1="0" x2="${r1(Math.cos(a) * rimR * 0.92)}" y2="${r1(Math.sin(a) * rimR * 0.92)}" stroke="${INK}" stroke-width="1.6"/>`;
    }
  }
  for (let i = 0; i < bolts; i++) {
    const a = (i / bolts) * Math.PI * 2 + 0.3;
    s += dot(Math.cos(a) * rimR * 0.58, Math.sin(a) * rimR * 0.58, Math.max(0.9, rimR * 0.12), hub);
  }
  s += circ(0, 0, Math.max(1.6, rimR * 0.26), hub, 1.4);
  // a light glint so the spin reads
  s += `<path d="M${r1(-rimR * 0.62)},${r1(rimR * 0.18)} A${r1(rimR * 0.66)},${r1(rimR * 0.66)} 0 0 1 ${r1(-rimR * 0.1)},${r1(rimR * 0.62)}" fill="none" stroke="#ffffff" stroke-opacity="0.75" stroke-width="1.5" stroke-linecap="round"/>`;
  return s;
}

export const TYRES = {
  car: { r: 13, art: tyre(13, { rim: '#d7dbe2', bolts: 5 }) },
  buggy: { r: 15, art: tyre(15, { rim: '#ff9f1c', tread: 12, treadDepth: 2.2, bolts: 4 }) },
  monster: { r: 24, art: tyre(24, { rim: '#e8eaee', rimR: 11, tread: 14, treadDepth: 3.4, bolts: 6 }) },
  tractorBig: { r: 22, art: tyre(22, { rim: '#ffd23f', rimR: 11, tread: 14, treadDepth: 3.2, bolts: 6 }) },
  tractorSmall: { r: 11, art: tyre(11, { rim: '#ffd23f', tread: 8, treadDepth: 1.8, bolts: 4 }) },
  bus: { r: 14, art: tyre(14, { rim: '#cfd5dc', bolts: 8, hub: '#3c4250' }) },
  rover: { r: 11, art: tyre(11, { rim: '#f4f4f0', rimR: 7.6, spokes: 6, bolts: 0, tyreCol: '#4a4f58', tread: 10, treadDepth: 1.6 }) },
  moto: { r: 10, art: tyre(10, { rim: '#ff4d6d', rimR: 6.5, spokes: 5, bolts: 0 }) },
  pickup: { r: 8.5, art: null }, // the user's tyre costume (games/nobe/source/truck-tire.svg), scaled
};

// ---------------------------------------------------------------- bodies
const PEBBLE = {
  com: [0, -4], // centre of mass in the art (lower = steadier)
  name: 'PEBBLE',
  mass: 4,
  inertia: 1.3,
  size: [86, 30],
  circles: [[-37, -1, 7, 0], [37, -1, 7, 0], [-14, -3, 8, 0], [12, -3, 8, 0], [-30, 12, 6, 0], [27, 8, 6, 0], [-14, 19, 6, 1], [6, 19, 6, 1]],
  wheels: [[-27, -6, 13, 0.5, 1, 'car'], [27, -6, 13, 0.5, 1, 'car']],
  rest: 11, k: 0.022, d: 0.24, lo: 4, hi: 15,
  torque: 0.5, spin: 15, revSpin: 8, air: 0.035, roll: 0.006,
  art() {
    const body = [[-43, -7], [-43, 7], [-38, 13], [-29, 25], [8, 25], [15, 21], [24, 12], [39, 10], [44, 5], [44, -7], [38, -10], [-38, -10]];
    let s = poly(body, '#e63946');
    s += `<polygon points="${pts([[-43, -2], [44, -2], [44, -7], [38, -10], [-38, -10], [-43, -7]])}" fill="#b0222f"/>`;
    s += line([[-43, -7], [-43, 7]], INK, 2.5);
    s += poly([[-33, 13], [-26, 22], [7, 22], [12, 19], [19, 13]], '#9fd8ff');
    s += line([[-8, 22], [-8, 13]], INK, 3);
    s += `<polygon points="${pts([[-24, 20], [-20, 20], [-25, 14], [-29, 14]])}" fill="#ffffff" fill-opacity="0.7"/>`;
    s += driver(1, 15.5, '#ffd166');
    s += line([[-8, 12], [-8, -2]], '#9e1d28', 1.6);
    s += line([[-4, 7], [0, 7]], INK, 2);
    s += `<rect x="38.5" y="2" width="5" height="5" rx="1.5" fill="#ffe066" stroke="${INK}" stroke-width="1.6"/>`;
    s += `<rect x="-43.5" y="3" width="4.5" height="5" rx="1.5" fill="#ff4d4d" stroke="${INK}" stroke-width="1.6"/>`;
    s += line([[-35, 9], [-12, 9], [20, 9]], '#ff8a94', 1.4);
    return s;
  },
};

const BUGGY = {
  com: [0, -3], // centre of mass in the art (lower = steadier)
  name: 'BUGGY',
  mass: 3.2,
  inertia: 1.2,
  size: [84, 26],
  circles: [[-36, -2, 7, 0], [38, -2, 7, 0], [-12, -4, 8, 0], [14, -4, 8, 0], [-24, 16, 5, 0], [-4, 24, 6, 1], [16, 20, 5, 1]],
  wheels: [[-29, -5, 15, 0.45, 1, 'buggy'], [29, -5, 15, 0.45, 1, 'buggy']],
  rest: 14, k: 0.016, d: 0.18, lo: 4, hi: 20,
  torque: 0.48, spin: 15.5, revSpin: 9, air: 0.045, roll: 0.005,
  art() {
    let s = '';
    // roll cage
    s += line([[-26, 2], [-14, 28], [12, 28], [24, 8]], INK, 5.5);
    s += line([[-26, 2], [-14, 28], [12, 28], [24, 8]], '#ff9f1c', 3);
    s += line([[-2, 28], [-6, 2]], INK, 5);
    s += line([[-2, 28], [-6, 2]], '#ff9f1c', 2.6);
    s += driver(4, 15, '#5ac8fa');
    // tub
    s += poly([[-42, 6], [-34, 8], [-18, 6], [14, 6], [30, 8], [44, 2], [42, -6], [30, -9], [-30, -9], [-42, -4]], '#ffb703');
    s += `<polygon points="${pts([[-42, -1], [42, -1], [42, -6], [30, -9], [-30, -9], [-42, -4]])}" fill="#e09200"/>`;
    s += poly([[-44, 8], [-36, 12], [-30, 10], [-34, 6]], '#3a3a44');
    s += `<rect x="-10" y="-4" width="16" height="6" rx="2" fill="#3a3a44" stroke="${INK}" stroke-width="1.6"/>`;
    s += line([[-2, -4], [-2, 2]], '#ffb703', 1.4);
    s += `<circle cx="41" cy="1" r="2.6" fill="#ffe066" stroke="${INK}" stroke-width="1.4"/>`;
    s += line([[-30, 1], [24, 1]], '#ffd166', 1.4);
    return s;
  },
};

const MONSTER = {
  com: [0, -6], // centre of mass in the art (lower = steadier)
  name: 'STOMPER',
  mass: 6.5,
  inertia: 1.4,
  size: [104, 40],
  circles: [[-44, 4, 8, 0], [46, 2, 8, 0], [-18, 0, 10, 0], [18, 0, 10, 0], [-30, 22, 7, 0], [-10, 33, 7, 1], [12, 31, 7, 1], [34, 16, 7, 0]],
  wheels: [[-34, -6, 24, 1.2, 1, 'monster'], [34, -6, 24, 1.2, 1, 'monster']],
  rest: 22, k: 0.03, d: 0.4, lo: 8, hi: 30,
  torque: 1.5, spin: 9.6, revSpin: 6, air: 0.03, roll: 0.012,
  art() {
    let s = '';
    // chassis rails and shocks
    s += line([[-34, -6], [-34, -18]], '#8d99ae', 4);
    s += line([[34, -6], [34, -18]], '#8d99ae', 4);
    s += `<rect x="-42" y="-8" width="84" height="8" rx="3" fill="#2b2d42" stroke="${INK}" stroke-width="2.2"/>`;
    const body = [[-52, 0], [-52, 18], [-40, 22], [-30, 38], [14, 38], [24, 24], [46, 21], [54, 14], [54, 0], [46, -2], [-46, -2]];
    s += poly(body, '#80d644');
    s += `<polygon points="${pts([[-52, 6], [54, 6], [54, 0], [46, -2], [-46, -2], [-52, 0]])}" fill="#5aa62a"/>`;
    s += poly([[-26, 24], [-21, 34], [11, 34], [19, 24]], '#9fd8ff');
    s += line([[-4, 34], [-4, 24]], INK, 3);
    s += driver(4, 28, '#ff5d8f');
    // flames
    s += `<path d="M-40,12 Q-30,18 -20,12 Q-12,19 -2,12 Q6,18 16,12 Q24,17 34,13 L34,8 L-40,8 Z" fill="#ffd23f" stroke="#e85d04" stroke-width="1.5"/>`;
    s += `<rect x="49" y="10" width="6" height="6" rx="2" fill="#ffe066" stroke="${INK}" stroke-width="1.6"/>`;
    s += `<rect x="-53" y="12" width="4" height="6" rx="1.5" fill="#ff4d4d" stroke="${INK}" stroke-width="1.4"/>`;
    s += `<rect x="-30" y="38" width="18" height="4" rx="2" fill="#ff5d8f" stroke="${INK}" stroke-width="1.6"/>`;
    return s;
  },
};

const TRACTOR = {
  com: [-4, -5], // centre of mass in the art (lower = steadier)
  name: 'TRACTOR',
  mass: 5.2,
  inertia: 1.4,
  size: [88, 44],
  circles: [[-36, 4, 8, 0], [40, 0, 7, 0], [0, -2, 9, 0], [22, 8, 8, 0], [-22, 30, 6, 1], [-4, 33, 6, 1], [-34, 22, 6, 0]],
  wheels: [[-22, -4, 22, 1.0, 1, 'tractorBig'], [32, -10, 11, 0.4, 1, 'tractorSmall']],
  rest: 9, k: 0.035, d: 0.36, lo: 3, hi: 13,
  torque: 0.95, spin: 9.5, revSpin: 6, air: 0.025, roll: 0.02,
  art() {
    let s = '';
    // hood / engine
    s += poly([[-6, -2], [-6, 14], [38, 14], [44, 8], [44, -2]], '#2a9d3e');
    s += `<rect x="28" y="14" width="4" height="12" fill="#3a3a44" stroke="${INK}" stroke-width="1.6"/>`;
    s += line([[2, 4], [36, 4]], '#1f7a30', 1.6);
    s += line([[2, 8], [36, 8]], '#1f7a30', 1.6);
    s += `<rect x="40" y="4" width="5" height="6" rx="1.5" fill="#ffe066" stroke="${INK}" stroke-width="1.4"/>`;
    // cab
    s += poly([[-40, -2], [-40, 20], [-34, 38], [4, 38], [6, 14], [-6, 14], [-6, -2]], '#2a9d3e');
    s += poly([[-30, 21], [-27, 34], [0, 34], [1, 21]], '#bfe9ff');
    s += driver(-12, 27, '#f4a261');
    s += `<rect x="-38" y="36" width="44" height="5" rx="2" fill="#ffd23f" stroke="${INK}" stroke-width="2"/>`;
    // fender over the big wheel
    s += `<path d="M-48,6 A26,26 0 0 1 2,6 L-2,6 A22,22 0 0 0 -44,6 Z" fill="#ffd23f" stroke="${INK}" stroke-width="2"/>`;
    return s;
  },
};

const BUS = {
  com: [0, -6], // centre of mass in the art (lower = steadier)
  name: 'BUS',
  mass: 8.5,
  inertia: 1.5,
  size: [156, 50],
  circles: [[-72, 2, 8, 0], [74, 2, 8, 0], [-40, -2, 9, 0], [0, -2, 9, 0], [40, -2, 9, 0], [-66, 28, 7, 1], [-32, 34, 7, 1], [4, 34, 7, 1], [40, 34, 7, 1], [68, 26, 7, 0]],
  wheels: [[-50, -6, 14, 0.7, 1, 'bus'], [50, -6, 14, 0.7, 1, 'bus']],
  rest: 10, k: 0.045, d: 0.45, lo: 4, hi: 14,
  torque: 0.85, spin: 13, revSpin: 7, air: 0.02, roll: 0.012,
  art() {
    let s = '';
    s += poly([[-78, -7], [-78, 36], [-72, 42], [72, 42], [78, 34], [79, 4], [78, -7], [70, -10], [-70, -10]], '#3a86ff');
    s += `<polygon points="${pts([[-78, -1], [79, -1], [78, -7], [70, -10], [-70, -10], [-78, -7]])}" fill="#2a5fc9"/>`;
    s += `<rect x="-78" y="8" width="157" height="5" fill="#ffd23f"/>`;
    for (let i = 0; i < 6; i++) s += `<rect x="${-70 + i * 22}" y="18" width="17" height="17" rx="3" fill="#bfe9ff" stroke="${INK}" stroke-width="2"/>`;
    s += poly([[63, 18], [63, 36], [72, 36], [76, 22], [76, 18]], '#bfe9ff');
    s += driver(68, 26, '#2ec4b6');
    s += `<rect x="56" y="-4" width="5" height="20" fill="none" stroke="${INK}" stroke-width="1.8"/>`;
    s += `<rect x="74" y="0" width="5" height="6" rx="1.5" fill="#ffe066" stroke="${INK}" stroke-width="1.4"/>`;
    s += `<rect x="-79" y="0" width="4" height="7" rx="1.5" fill="#ff4d4d" stroke="${INK}" stroke-width="1.4"/>`;
    s += line([[-74, 40], [70, 40]], '#ffffff', 1.2);
    return s;
  },
};

const ROVER = {
  com: [0, -3], // centre of mass in the art (lower = steadier)
  name: 'ROVER',
  mass: 5,
  inertia: 1.4,
  size: [100, 28],
  circles: [[-46, 2, 7, 0], [46, 2, 7, 0], [-24, -2, 8, 0], [0, -2, 8, 0], [24, -2, 8, 0], [-10, 30, 6, 1], [6, 31, 6, 1], [-34, 14, 6, 0], [32, 14, 6, 0]],
  wheels: [[-38, -6, 11, 0.4, 1, 'rover'], [-13, -6, 11, 0.4, 1, 'rover'], [13, -6, 11, 0.4, 1, 'rover'], [38, -6, 11, 0.4, 1, 'rover']],
  rest: 9, k: 0.018, d: 0.2, lo: 3, hi: 14,
  torque: 0.42, spin: 12, revSpin: 8, air: 0.03, roll: 0.01,
  art() {
    let s = '';
    s += poly([[-52, -6], [-52, 12], [-40, 18], [38, 18], [52, 10], [52, -6], [44, -9], [-44, -9]], '#e9ecef');
    s += `<polygon points="${pts([[-52, -1], [52, -1], [52, -6], [44, -9], [-44, -9], [-52, -6]])}" fill="#adb5bd"/>`;
    for (let i = 0; i < 4; i++) s += `<rect x="${-46 + i * 25}" y="3" width="18" height="5" rx="2" fill="#6c757d"/>`;
    // dome cabin
    s += `<path d="M-24,18 Q-22,36 -2,37 Q18,36 20,18 Z" fill="#9fd8ff" stroke="${INK}" stroke-width="2.5"/>`;
    s += driver(-2, 26, '#ffffff');
    s += `<path d="M-16,30 Q-12,34 -6,35" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>`;
    // antenna and dish
    s += line([[34, 18], [38, 40]], INK, 2);
    s += `<path d="M30,40 Q38,34 46,42" fill="#ffd23f" stroke="${INK}" stroke-width="2"/>`;
    s += `<circle cx="48" cy="4" r="2.6" fill="#ffe066" stroke="${INK}" stroke-width="1.4"/>`;
    return s;
  },
};

const MOTO = {
  name: 'SCOOTER',
  mass: 2.4,
  inertia: 1.6,
  size: [46, 40],
  circles: [[-18, 2, 6, 0], [20, 4, 6, 0], [0, -2, 7, 0], [-2, 18, 6, 0], [2, 34, 6.5, 1]],
  wheels: [[-21, -6, 10, 0.3, 1, 'moto'], [22, -6, 10, 0.3, 0, 'moto']],
  rest: 10, k: 0.014, d: 0.14, lo: 3, hi: 14,
  torque: 0.26, spin: 18, revSpin: 8, air: 0.06, roll: 0.003,
  art() {
    let s = '';
    s += poly([[-26, -4], [-24, 8], [-6, 8], [6, 2], [16, 2], [22, 24], [26, 24], [22, 0], [14, -6], [-20, -6]], '#ff4d6d');
    s += line([[24, 24], [18, 26]], INK, 3);
    s += `<rect x="-22" y="8" width="16" height="4" rx="2" fill="#3a3a44" stroke="${INK}" stroke-width="1.6"/>`;
    // rider
    s += line([[-10, 12], [-2, 24]], '#3a86ff', 7);
    s += line([[-2, 24], [12, 22], [20, 24]], '#3a86ff', 5);
    s += line([[-10, 12], [2, 8], [6, 2]], '#264653', 5);
    s += driver(2, 33, '#ffd23f');
    return s;
  },
};

const PICKUP = {
  com: [0, -3], // centre of mass in the art (lower = steadier)
  name: 'PICKUP',
  mass: 4.6,
  inertia: 1.3,
  size: [112, 34],
  circles: [[-55, 0, 5.5, 0], [46, -1, 5.5, 0], [-28, -2, 5, 0], [0, -2, 5, 0], [26, -2, 5, 0], [36, 4, 4.5, 0], [-6, 17.5, 4.5, 1], [8, 17.5, 4.5, 1], [22, 12, 4, 0]],
  wheels: [[-29.7, -3, 8.5, 0.4, 1, 'pickup'], [29.6, -3, 8.5, 0.4, 1, 'pickup']],
  rest: 7, k: 0.03, d: 0.3, lo: 2, hi: 10,
  torque: 0.4, spin: 22, revSpin: 11, air: 0.03, roll: 0.008,
  // the truck costume from the user's "Alpha physics engine test" project (as in Nobe), scaled
  external: true,
};

export const VEHICLES = { pebble: PEBBLE, buggy: BUGGY, monster: MONSTER, tractor: TRACTOR, bus: BUS, rover: ROVER, moto: MOTO, pickup: PICKUP };

/** The pickup's art: the user's truck costume, placed so its axle midpoint and ground line fit. */
export function pickupArt() {
  const src = path.join(here, '..', '..', 'nobe', 'source');
  const body = fs.readFileSync(path.join(src, 'truck-body.svg'), 'utf8');
  const inner = body.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  const tire = fs.readFileSync(path.join(src, 'truck-tire.svg'), 'utf8');
  const tireInner = tire.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  // costume coordinates: axles at x = 75.1 and 219.1, hub height y = 78, length 271.8
  const s = 0.412;
  return { inner, tireInner, scale: s, midX: 147.1, hubY: 78 };
}
