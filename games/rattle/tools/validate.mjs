// Drive every level in Node with the game's own physics (physics.js) and data (gen/data.js), using a
// simple autopilot or a scripted input, and report whether the flag is reached.
// usage: node games/rattle/tools/validate.mjs [level|all] [--film out.png] [--script "gas@0-200,back@200-230"]
//   AUTO=0 disables the autopilot's air levelling
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { loadPhysics } from './phys-node.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const D = await import(path.join(here, '..', 'gen', 'data.js'));
const { LEVELS } = await import('./levels.js');
const args = process.argv.slice(2);
const which = args[0] && !args[0].startsWith('--') ? args[0] : 'all';
const filmOut = args.includes('--film') ? args[args.indexOf('--film') + 1] : null;
const scriptArg = args.includes('--script') ? args[args.indexOf('--script') + 1] : null;
const MAXF = Number(process.env.FRAMES || 1800);
const SUB = 4;
const BREAK_V2 = 1.5 * 1.5; // must match rattle.js

const brk = [];
function load(P, l) {
  brk.length = 0;
  P.clearWorld();
  P.clearSegments();
  const s0 = D.LV_SEG0[l];
  for (let i = 0; i < D.LV_SEGN[l]; i++) P.addSegment(D.SG_X0[s0 + i], D.SG_Y0[s0 + i], D.SG_X1[s0 + i], D.SG_Y1[s0 + i], D.SG_FR[s0 + i]);
  P.colX0 = D.LV_COLX0[l];
  P.colN = D.LV_COLN[l];
  for (let c = 0; c <= P.colN; c++) P.colStart.push(D.COL_START[D.LV_CS0[l] + c]);
  for (let e = 0; e < P.colStart[P.colN]; e++) P.colSeg.push(D.COL_SEG[D.LV_CE0[l] + e]);
  const o0 = D.LV_OB0[l];
  const n = D.LV_OBN[l];
  for (let i = 0; i < n; i++) {
    const k = o0 + i;
    const b = P.addBody(D.OB_KIND[k], D.OB_SHAPE[k], D.OB_X[k], D.OB_Y[k], D.OB_A[k], D.OB_HW[k], D.OB_HH[k], D.OB_MASS[k], D.OB_I[k], D.OB_FR[k], D.OB_GRP[k]);
    P.bvx[b] = D.OB_VX[k];
    brk.push(D.OB_BRK[k]);
  }
  P.sleepAll();
  for (let j = 0; j < D.LV_JTN[l]; j++) {
    const k = D.LV_JT0[l] + j;
    P.addJoint(D.JT_A[k], D.JT_B[k], D.JT_AX[k], D.JT_AY[k], D.JT_BX[k], D.JT_BY[k], D.JT_LEN[k], D.JT_LIM[k]);
  }
  for (let m = 0; m < D.LV_MVN[l]; m++) {
    const k = D.LV_MV0[l] + m;
    P.addMover(D.MV_OBJ[k], D.MV_MODE[k], D.MV_X0[k], D.MV_Y0[k], D.MV_X1[k], D.MV_Y1[k], D.MV_RATE[k], D.MV_PH[k]);
  }
  const trig = [];
  for (let t = 0; t < D.LV_TGN[l]; t++) {
    const k = D.LV_TG0[l] + t;
    trig.push({ b: D.TG_OBJ[k], d: D.TG_DELAY[k], m: D.TG_MASS[k], i: D.TG_I[k], t: -1 });
  }
  // vehicle
  const v = D.LV_VEH[l];
  const x = D.LV_SX[l];
  const y = D.LV_SY[l];
  const w0 = D.VH_W0[v];
  let lift = 0;
  for (let w = 0; w < D.VH_WN[v]; w++) lift = Math.max(lift, D.VH_REST[v] - D.VW_Y[w0 + w] + D.VW_R[w0 + w]);
  lift += 3;
  const c = P.addBody(1, 2, x, y + lift, 0, 0, 0, D.VH_MASS[v], D.VH_I[v], 0.6, 1);
  P.vChassis = c;
  for (let k = 0; k < D.VH_CN[v]; k++) {
    const q = D.VH_C0[v] + k;
    P.addCircle(c, D.VC_X[q], D.VC_Y[q], D.VC_R[q], D.VC_F[q]);
  }
  for (let w = 0; w < D.VH_WN[v]; w++) {
    const q = w0 + w;
    const r = D.VW_R[q];
    const m = D.VW_M[q];
    const b = P.addBody(1, 0, x + D.VW_X[q], y + lift + D.VW_Y[q] - D.VH_REST[v], 0, r, r, m, 0.5 * m * r * r, 1.1, 1);
    P.addWheel(b, D.VW_X[q], D.VW_Y[q], D.VH_REST[v], D.VH_K[v], D.VH_D[v], D.VH_LO[v], D.VH_HI[v], D.VW_DRIVE[q]);
  }
  P.vTorque = D.VH_TORQUE[v];
  P.vSpin = D.VH_SPIN[v];
  P.vRevSpin = D.VH_REV[v];
  P.vAir = D.VH_AIR[v];
  P.vRoll = D.VH_ROLL[v];
  return { trig, objCount: n };
}

function parseScript(s) {
  if (!s) return null;
  return s.split(',').map((p) => {
    const [k, r] = p.split('@');
    const [a, b] = r.split('-').map(Number);
    return { k, a, b: b ?? a };
  });
}

/** Play level l; returns { result, frame, maxTilt, film }. */
export function play(l, opts = {}) {
  const P = opts.physicsFile ? loadPhysics(opts.physicsFile) : loadPhysics();
  const { trig, objCount } = load(P, l);
  const script = opts.script;
  const film = [];
  let maxTilt = 0;
  let result = 'timeout';
  let frame = 0;
  const c = P.vChassis;
  for (frame = 0; frame < MAXF; frame++) {
    // input
    let thr = 1;
    if (script) {
      thr = 0;
      for (const s of script) if (frame >= s.a && frame <= s.b) thr = s.k === 'gas' ? 1 : s.k === 'back' ? -1 : 0;
    }
    if (!script && process.env.AUTO !== '0') {
      const a = ((P.ba[c] % 360) + 540) % 360 - 180;
      if (P.airborne > 14) {
        // in the air: tip toward level (gas lifts the nose, back drops it)
        thr = a > 8 ? -1 : a < -8 ? 1 : 0;
      } else if (a > 50) thr = -1; // wheelie: ease the nose down
    }
    P.throttle = thr;
    P.headHit = 0;
    if (opts.onFrame) opts.onFrame(frame, P);
    P.stepPhysics(SUB);
    // crates hit hard enough shatter
    for (let i = 0; i < objCount; i++) {
      if (brk[i] === 1 && P.bkind[i] === 1 && P.bvx[i] * P.bvx[i] + P.bvy[i] * P.bvy[i] > BREAK_V2) {
        P.bkind[i] = 9;
        P.bon[i] = 0;
        P.bx[i] = -99999;
      }
    }
    for (const t of trig) {
      if (t.t < 0) {
        if (P.bhit[t.b] === 1) t.t = t.d;
      } else if (t.t > 0) {
        t.t--;
        if (t.t === 0) {
          P.bkind[t.b] = 1;
          P.bim[t.b] = 1 / t.m;
          P.bii[t.b] = 1 / t.i;
        }
      }
    }
    const a = Math.abs(((P.ba[c] % 360) + 540) % 360 - 180);
    if (a > maxTilt) maxTilt = a;
    if (opts.film && frame >= Number(process.env.FROM || 0) && frame % (opts.every || 15) === 0) film.push({ f: frame, bodies: [...Array(P.nb).keys()].map((i) => [P.bshape[i], P.bx[i], P.by[i], P.ba[i], P.bhw[i], P.bhh[i], i]) });
    if (P.headHit) {
      result = 'crash';
      break;
    }
    if (P.by[c] < D.KILL_Y) {
      result = 'fell';
      break;
    }
    if (P.bx[c] > D.LV_FX[l]) {
      result = 'clear';
      break;
    }
  }
  return { result, frame, maxTilt: Math.round(maxTilt), x: Math.round(P.bx[c]), y: Math.round(P.by[c]), film, P, objCount };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const levels = which === 'all' ? [...Array(D.LEVEL_COUNT).keys()] : [Number(which) - 1];
  for (const l of levels) {
    const script = parseScript(scriptArg || LEVELS[l].solution);
    const r = play(l, { script, film: !!filmOut, every: Number(process.env.EVERY || 20) });
    console.log(`level ${String(l + 1).padStart(2)} ${D.LV_NAME[l].padEnd(14)} ${r.result.padEnd(7)} frame ${String(r.frame).padStart(4)} (${(r.frame / 30).toFixed(1)}s) x=${r.x} y=${r.y} max tilt ${r.maxTilt}${script ? ' (scripted)' : ''}`);
    if (filmOut) await filmstrip(r, l, filmOut);
  }
}

async function filmstrip(r, l, out) {
  const P = r.P;
  const W = 640;
  const H = 300;
  const cols = 2;
  const snaps = r.film;
  const rows = Math.ceil(snaps.length / cols);
  // level geometry
  const segs = [];
  const s0 = D.LV_SEG0[l];
  for (let i = 0; i < D.LV_SEGN[l]; i++) segs.push([D.SG_X0[s0 + i], D.SG_Y0[s0 + i], D.SG_X1[s0 + i], D.SG_Y1[s0 + i]]);
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * cols}" height="${H * rows}"><rect width="100%" height="100%" fill="#dfeefa"/>`;
  snaps.forEach((s, n) => {
    const ox = (n % cols) * W;
    const oy = Math.floor(n / cols) * H;
    const c = s.bodies[P.vChassis];
    const camX = c[1] - W / 2;
    const camY = c[2] - H / 2;
    const T = (x, y) => [x - camX + ox, oy + H - (y - camY)];
    svg += `<g><clipPath id="c${n}"><rect x="${ox}" y="${oy}" width="${W}" height="${H}"/></clipPath><g clip-path="url(#c${n})">`;
    for (const [x0, y0, x1, y1] of segs) {
      const [a, b] = T(x0, y0);
      const [c2, d] = T(x1, y1);
      svg += `<line x1="${a}" y1="${b}" x2="${c2}" y2="${d}" stroke="#5a3a20" stroke-width="2.5"/>`;
    }
    for (const [shape, x, y, a, hw, hh, i] of s.bodies) {
      const rr = (a * Math.PI) / 180;
      const cs = Math.cos(rr);
      const sn = Math.sin(rr);
      const L = (lx, ly) => T(x + cs * lx - sn * ly, y + sn * lx + cs * ly);
      if (shape === 0) {
        const [px, py] = T(x, y);
        const [qx, qy] = L(hw, 0);
        svg += `<circle cx="${px}" cy="${py}" r="${hw}" fill="#333"/><line x1="${px}" y1="${py}" x2="${qx}" y2="${qy}" stroke="#ddd" stroke-width="2"/>`;
      } else if (shape === 1) {
        svg += `<polygon points="${[L(-hw, -hh), L(hw, -hh), L(hw, hh), L(-hw, hh)].map((p) => p.join(',')).join(' ')}" fill="#c8913a" stroke="#4a2c10"/>`;
      } else {
        for (let k = P.bk0[i]; k < P.bk1[i]; k++) {
          const [px, py] = L(P.kx[k], P.ky[k]);
          svg += `<circle cx="${px}" cy="${py}" r="${P.kr[k]}" fill="${P.kfrag[k] ? '#e0533d' : '#3d7be0'}" fill-opacity="0.75"/>`;
        }
      }
    }
    svg += `</g></g><text x="${ox + 6}" y="${oy + 16}" font-family="monospace" font-size="13">f${s.f}</text><rect x="${ox}" y="${oy}" width="${W}" height="${H}" fill="none" stroke="#567"/>`;
  });
  svg += '</svg>';
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W * cols, height: H * rows } });
  await page.setContent(`<html><body style="margin:0">${svg}</body></html>`);
  await page.screenshot({ path: out });
  await browser.close();
  console.log('wrote', out);
}
