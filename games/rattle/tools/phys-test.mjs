// Physics test bench: build a small world, drive a vehicle with a scripted throttle, print a trace
// and render a filmstrip (PNG via Chromium).
// usage: node games/rattle/tools/phys-test.mjs [scenario] [out.png]
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { loadPhysics } from './phys-node.mjs';

const require = createRequire(import.meta.url);
const P = loadPhysics();
const scenario = process.argv[2] || 'flat';
const out = process.argv[3] || '/tmp/phys.png';

// ---------------------------------------------------------------- world helpers
const polys = [];
function poly(pts, fr = 1) {
  // pts clockwise (solid on the right of each edge, i.e. below a left-to-right surface)
  polys.push(pts);
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    P.addSegment(x0, y0, x1, y1, fr);
  }
}
function ground(surface, bottom = -400) {
  // surface left to right; close the polygon underneath
  const pts = [...surface, [surface[surface.length - 1][0], bottom], [surface[0][0], bottom]];
  poly(pts);
}
function buildColumns(margin = 40) {
  let x0 = Infinity;
  let x1 = -Infinity;
  for (let j = 0; j < P.segCount; j++) {
    const ax = P.sx[j];
    const bx = P.sx[j] + P.stx[j] * P.slen[j];
    x0 = Math.min(x0, ax, bx);
    x1 = Math.max(x1, ax, bx);
  }
  P.colX0 = Math.floor(x0 - margin);
  P.colN = Math.ceil((x1 + margin - P.colX0) / 32) + 1;
  P.colStart.length = 0;
  P.colSeg.length = 0;
  for (let c = 0; c < P.colN; c++) {
    P.colStart.push(P.colSeg.length);
    const cx0 = P.colX0 + c * 32;
    const cx1 = cx0 + 32;
    for (let j = 0; j < P.segCount; j++) {
      const ax = P.sx[j];
      const bx = P.sx[j] + P.stx[j] * P.slen[j];
      if (Math.max(ax, bx) + margin >= cx0 && Math.min(ax, bx) - margin <= cx1) P.colSeg.push(j);
    }
  }
  P.colStart.push(P.colSeg.length);
}

// ---------------------------------------------------------------- vehicles
const CAR = {
  mass: 4, w: 84, h: 26, inertiaK: 1.2,
  circles: [[-38, -2, 7, 0], [38, -2, 7, 0], [-30, 10, 6, 0], [30, 6, 6, 0], [-12, 16, 7, 0], [8, 16, 7, 1], [0, -6, 8, 0]],
  wheels: [[-28, -8, 13, 0.6, 1], [28, -8, 13, 0.6, 1]],
  rest: 16, k: 0.02, d: 0.22, lo: 6, hi: 20,
  torque: 0.55, spin: 11, revSpin: 6, air: 0.03, roll: 0.004,
};
function spawn(V, x, y) {
  const I = (V.mass * (V.w * V.w + V.h * V.h)) / 12 * V.inertiaK;
  const c = P.addBody(1, 2, x, y, 0, 0, 0, V.mass, I, 0.8, 1);
  P.vChassis = c;
  for (const [cx, cy, r, f] of V.circles) P.addCircle(c, cx, cy, r, f);
  for (const [ax, ay, r, m, drive] of V.wheels) {
    const k = P.addBody(1, 0, x + ax, y + ay - V.rest, 0, r, r, m, 0.5 * m * r * r, 1.1, 1);
    P.addWheel(k, ax, ay, V.rest, V.k, V.d, V.lo, V.hi, drive);
  }
  P.vTorque = V.torque;
  P.vSpin = V.spin;
  P.vRevSpin = V.revSpin;
  P.vAir = V.air;
  P.vRoll = V.roll;
  return c;
}

// ---------------------------------------------------------------- scenarios
P.clearWorld();
let input = () => 1;
let frames = 300;
if (scenario === 'flat') {
  ground([[-200, 0], [3000, 0]]);
  spawn(CAR, 0, 40);
  input = (f) => (f < 200 ? 1 : f < 260 ? -1 : 0);
} else if (scenario === 'ramp') {
  ground([[-200, 0], [400, 0], [600, 90], [640, 90], [641, -50], [900, -50], [1100, 0], [3000, 0]]);
  spawn(CAR, 0, 40);
  frames = 260;
} else if (scenario === 'crates') {
  ground([[-200, 0], [3000, 0]]);
  spawn(CAR, 0, 40);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3 - i; j++) P.addBody(1, 1, 400 + j * 34 + i * 17, 16 + i * 32, 0, 15, 15, 0.5, (0.5 * (900 + 900)) / 12, 0.5, 0);
} else if (scenario === 'seesaw') {
  ground([[-200, 0], [3000, 0]]);
  poly([[480, 0], [500, 40], [520, 0]]);
  spawn(CAR, 0, 40);
  const pl = P.addBody(1, 1, 500, 46, 14, 130, 5, 3, (3 * (260 * 260 + 100)) / 12, 0.9, 2);
  P.addJoint(pl, -1, 0, 0, 500, 46, 0, 0);
} else if (scenario === 'bridge') {
  ground([[-200, 0], [300, 0], [300, -300], [-200, -300]].slice(0, 2));
  polys.length = 0;
  P.clearWorld();
  ground([[-200, 0], [300, 0]]);
  ground([[620, 0], [3000, 0]]);
  spawn(CAR, 0, 40);
  const n = 10;
  const len = 320 / n;
  let prev = -1;
  for (let i = 0; i < n; i++) {
    const pm = Number(process.env.PM || 0.35);
    const b = P.addBody(1, 1, 300 + len * (i + 0.5), -4, 0, len / 2 - 1, 4, pm, (pm * (len * len + 64)) / 12, 1, 2);
    if (prev < 0) P.addJoint(b, -1, -len / 2, 0, 300, -4, 0, 0);
    else P.addJoint(prev, b, len / 2, 0, -len / 2, 0, 0, 0);
    prev = b;
  }
  P.addJoint(prev, -1, len / 2, 0, 620, -4, 0, 0);
}
buildColumns();

// ---------------------------------------------------------------- run
const snaps = [];
const every = Number(process.env.EVERY || 20);
let crashed = -1;
for (let f = 0; f < frames; f++) {
  P.throttle = input(f);
  P.headHit = 0;
  P.stepPhysics(4);
  if (P.headHit && crashed < 0) crashed = f;
  const c = P.vChassis;
  if (f % every === 0) {
    const kmh = (P.bvx[c] * 120) / 25 * 3.6;
    console.log(`f${String(f).padStart(4)} x=${P.bx[c].toFixed(1).padStart(7)} y=${P.by[c].toFixed(1).padStart(6)} a=${P.ba[c].toFixed(1).padStart(6)} v=${P.bvx[c].toFixed(2).padStart(6)} (${kmh.toFixed(0)} km/h) wheel=${P.bw[P.wb[0]].toFixed(1)} air=${P.airborne} touch=${P.wtouch.join('')} imp=${P.impact.toFixed(2)}`);
    snaps.push({ f, bodies: [...Array(P.nb).keys()].map((i) => [P.bshape[i], P.bx[i], P.by[i], P.ba[i], P.bhw[i], P.bhh[i]]) });
  }
}
if (crashed >= 0) console.log('HEAD HIT at frame', crashed);

// ---------------------------------------------------------------- filmstrip
const W = 900;
const H = 220;
const cols = 2;
const rows = Math.ceil(snaps.length / cols);
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * cols}" height="${H * rows}"><rect width="100%" height="100%" fill="#dfeefa"/>`;
snaps.forEach((s, n) => {
  const ox = (n % cols) * W;
  const oy = Math.floor(n / cols) * H;
  const c = s.bodies[P.vChassis];
  const camX = c[1] - W / 2;
  const camY = c[2] - H / 2 - 20;
  const T = (x, y) => `${(x - camX + ox).toFixed(1)},${(oy + H - (y - camY)).toFixed(1)}`;
  svg += `<g><clipPath id="c${n}"><rect x="${ox}" y="${oy}" width="${W}" height="${H}"/></clipPath><g clip-path="url(#c${n})">`;
  for (const p of polys) svg += `<polygon points="${p.map(([x, y]) => T(x, y)).join(' ')}" fill="#8a5a3c" stroke="#3b2414" stroke-width="2"/>`;
  s.bodies.forEach(([shape, x, y, a, hw, hh], i) => {
    const r = (a * Math.PI) / 180;
    const cs = Math.cos(r);
    const sn = Math.sin(r);
    const L = (lx, ly) => T(x + cs * lx - sn * ly, y + sn * lx + cs * ly);
    if (shape === 0) {
      svg += `<circle cx="${T(x, y).split(',')[0]}" cy="${T(x, y).split(',')[1]}" r="${hw}" fill="#333" stroke="#000"/><line x1="${L(0, 0).split(',')[0]}" y1="${L(0, 0).split(',')[1]}" x2="${L(hw, 0).split(',')[0]}" y2="${L(hw, 0).split(',')[1]}" stroke="#ddd" stroke-width="2"/>`;
    } else if (shape === 1) {
      svg += `<polygon points="${[L(-hw, -hh), L(hw, -hh), L(hw, hh), L(-hw, hh)].join(' ')}" fill="#c8913a" stroke="#4a2c10" stroke-width="1.5"/>`;
    } else {
      for (let k = P.bk0[i]; k < P.bk1[i]; k++) {
        const [px, py] = L(P.kx[k], P.ky[k]).split(',');
        svg += `<circle cx="${px}" cy="${py}" r="${P.kr[k]}" fill="${P.kfrag[k] ? '#e0533d' : '#3d7be0'}" fill-opacity="0.7"/>`;
      }
    }
  });
  svg += `</g></g><text x="${ox + 8}" y="${oy + 18}" font-family="monospace" font-size="14">f${s.f}</text><rect x="${ox}" y="${oy}" width="${W}" height="${H}" fill="none" stroke="#567"/>`;
});
svg += '</svg>';
fs.writeFileSync(out.replace(/\.png$/, '.svg'), svg);
const { chromium } = require('playwright');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W * cols, height: H * rows } });
await page.setContent(`<html><body style="margin:0">${svg}</body></html>`);
await page.screenshot({ path: out });
await browser.close();
console.log('wrote', out);
