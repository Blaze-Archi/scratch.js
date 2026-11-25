// Rattle Run physics: rigid bodies (circles, boxes and compound vehicle bodies), wheels on
// sprung suspension with motors, hinges, and static level geometry.
//
// It is a position-based solver (XPBD style): every substep moves the bodies, then pushes them
// out of whatever they overlap and pulls hinges back together, and finally reads the velocities
// back from how far everything moved. Friction stops contact points from sliding, up to the
// friction coefficient times the push. Units are per substep (px, px/substep, degrees).
//
// This file is plain JavaScript in the scratch.js dialect: the game imports it, and the Node
// tools run the very same code to tune and test the levels.

const DEG = 57.29577951308232;
const RAD = 0.017453292519943295;
const GRAVITY = 0.036; // px per substep^2 (30 fps x 4 substeps)
const MAX_PUSH = 6; // the largest correction one contact may make in one substep
const CORNER_R = 4; // boxes collide with their corners: circles this big, set inside the corners (rounded boxes)
const COLW = 32; // width of the columns the level geometry is bucketed into

// ---------------------------------------------------------------- bodies
let nb = 0;
const bx = []; // centre of mass
const by = [];
const ba = []; // angle in degrees, counter-clockwise
const bvx = []; // velocity (px per substep)
const bvy = [];
const bw = []; // angular velocity (degrees per substep)
const bqx = []; // position at the start of the substep
const bqy = [];
const bqa = [];
const bc = []; // cos and sin of the angle
const bs = [];
const bim = []; // 1 / mass (0 = immovable)
const bii = []; // 1 / moment of inertia (radians)
const bkind = []; // 0 fixed, 1 dynamic, 2 moved by script, 3 asleep (a resting loose body)
const bshape = []; // 0 circle, 1 box, 2 compound (a set of circles)
const bhw = []; // circle radius or box half width
const bhh = []; // box half height
const brad = []; // bounding radius
const bfr = []; // friction
const bgrp = []; // bodies in the same group > 0 never collide
const bon = []; // simulated this frame (near the camera)
const bhit = []; // touched something during the frame
const bk0 = []; // compound bodies: their circles are [bk0, bk1)
const bk1 = [];
const bcr = []; // boxes: corner radius
const bslp = []; // frames a loose body has been at rest
const grest = new Array(64).fill(1); // per group: everything in it is at rest

// circles of compound bodies (body-local)
let nk = 0;
const kx = [];
const ky = [];
const kr = [];
const kfrag = []; // 1 = the driver's head: touching anything solid is a crash

// ---------------------------------------------------------------- hinges
let nj = 0;
const ja = []; // body a
const jb = []; // body b, or -1 for a point fixed in the world
const jax = []; // point on a (local)
const jay = [];
const jbx = []; // point on b (local), or the world point
const jby = [];
const jlen = []; // rest length: 0 = a pin, more = a rope (pulls, never pushes)
const jlim = []; // the hinge snaps when it is pulled this far past its length (0 = never)
const jon = [];

// ---------------------------------------------------------------- scripted movers (lifts, spinners)
let nm = 0;
const mb = []; // body
const mmode = []; // 1 = back and forth between (x0, y0) and (x1, y1), 2 = spin, 3 = lift (waits to be ridden)
const mx0 = [];
const my0 = [];
const mx1 = [];
const my1 = [];
const mrate = []; // degrees of phase (or of turn) per substep
const mph = [];

// ---------------------------------------------------------------- the vehicle
let vChassis = -1;
let nw = 0;
const wb = []; // wheel body
const wax = []; // suspension anchor on the chassis (local)
const way = [];
const wrest = []; // spring rest length (along the chassis' down axis)
const wk = []; // spring stiffness
const wd = []; // damping
const wmin = []; // travel limits
const wmax = [];
const wdrive = []; // 1 = driven wheel
const wtouch = []; // 1 = touched the ground during the frame
const wtgt = []; // this frame's motor target (degrees per substep, relative to the chassis)
const wtmax = []; // and torque limit
const wtk = []; // RAD / (1/I wheel + 1/I chassis)
let throttle = 0; // -1 reverse ... 1 forward
let vTorque = 0; // motor torque limit
let vSpin = 0; // top wheel speed (degrees per substep)
let vRevSpin = 0;
let vAir = 0; // air control (degrees per substep^2)
let vRoll = 0; // rolling drag torque
let airborne = 0; // substeps since a wheel last touched anything
let headHit = 0; // the head touched something
let impact = 0; // biggest push this frame (for sounds and camera shake)

// ---------------------------------------------------------------- level geometry
let segCount = 0;
const sx = []; // start point
const sy = [];
const stx = []; // unit direction
const sty = [];
const snx = []; // unit normal (out of the solid)
const sny = [];
const slen = [];
const sfr = []; // friction
const sbx0 = []; // bounding box
const sby0 = [];
const sbx1 = [];
const sby1 = [];
let colX0 = 0;
let colN = 0;
const colStart = []; // segments of column c: colSeg[colStart[c] .. colStart[c + 1] - 1]
const colSeg = [];
// the segments near each collision circle, gathered once per frame: cand[from .. to - 1]
const cand = [];
const bcs = []; // per body (circles and boxes)
const bce = [];
const kcs = []; // per compound circle
const kce = [];
const smark = []; // per segment: the last gather that looked at it
let gatherId = 0;

// contacts of the current substep (for the velocity pass)
let nct = 0;
const ctA = [];
const ctB = []; // -1: the level
const ctX = [];
const ctY = [];
const ctNX = [];
const ctNY = [];

// broad phase: body pairs that may touch this frame
let np = 0;
const pa = [];
const pb = [];
const order = []; // body indices sorted by left edge
const bkey = [];

// ---------------------------------------------------------------- building
function clearWorld() {
  nb = 0;
  nk = 0;
  nj = 0;
  nw = 0;
  np = 0;
  vChassis = -1;
  bx.length = 0; by.length = 0; ba.length = 0; bvx.length = 0; bvy.length = 0; bw.length = 0;
  bqx.length = 0; bqy.length = 0; bqa.length = 0; bc.length = 0; bs.length = 0; bim.length = 0; bii.length = 0;
  bkind.length = 0; bshape.length = 0; bhw.length = 0; bhh.length = 0; brad.length = 0; bfr.length = 0;
  bgrp.length = 0; bon.length = 0; bhit.length = 0; bk0.length = 0; bk1.length = 0;
  bcs.length = 0; bce.length = 0; cand.length = 0; bcr.length = 0; order.length = 0; bkey.length = 0; bslp.length = 0;
  kx.length = 0; ky.length = 0; kr.length = 0; kfrag.length = 0; kcs.length = 0; kce.length = 0;
  ja.length = 0; jb.length = 0; jax.length = 0; jay.length = 0; jbx.length = 0; jby.length = 0; jlen.length = 0; jlim.length = 0; jon.length = 0;
  nm = 0;
  mb.length = 0; mmode.length = 0; mx0.length = 0; my0.length = 0; mx1.length = 0; my1.length = 0; mrate.length = 0; mph.length = 0;
  wb.length = 0; wax.length = 0; way.length = 0; wrest.length = 0; wk.length = 0; wd.length = 0;
  wmin.length = 0; wmax.length = 0; wdrive.length = 0; wtouch.length = 0; wtgt.length = 0; wtmax.length = 0; wtk.length = 0;
  pa.length = 0; pb.length = 0;
}

/** Add a body; returns its index. mass 0 = immovable. */
function addBody(kind, shape, x, y, angle, hw, hh, mass, inertia, fr, grp) {
  bx.push(x); by.push(y); ba.push(angle);
  bvx.push(0); bvy.push(0); bw.push(0);
  bqx.push(x); bqy.push(y); bqa.push(angle);
  bc.push(cosd(angle)); bs.push(sind(angle));
  if (mass > 0) {
    bim.push(1 / mass);
    bii.push(1 / inertia);
  } else {
    bim.push(0);
    bii.push(0);
  }
  bkind.push(kind); bshape.push(shape);
  bhw.push(hw); bhh.push(hh);
  if (shape === 1) brad.push(Math.sqrt(hw * hw + hh * hh));
  else brad.push(hw);
  bfr.push(fr); bgrp.push(grp); bon.push(1); bhit.push(0);
  bcs.push(0); bce.push(0);
  bcr.push(Math.min(CORNER_R, hh * 0.6, hw * 0.6));
  order.push(nb); bkey.push(x); bslp.push(0);
  bk0.push(nk); bk1.push(nk);
  nb++;
  return nb - 1;
}

/** Add a collision circle to compound body i (body-local centre). */
function addCircle(i, x, y, r, fragile) {
  kx.push(x); ky.push(y); kr.push(r); kfrag.push(fragile); kcs.push(0); kce.push(0);
  nk++;
  bk1[i] = nk;
  const reach = Math.sqrt(x * x + y * y) + r;
  if (reach > brad[i]) brad[i] = reach;
}

/** Hinge between a point of body a and a point of body b (b = -1: a point in the world). */
function addJoint(a, b, axl, ayl, bxl, byl, len, lim) {
  ja.push(a); jb.push(b);
  jax.push(axl); jay.push(ayl); jbx.push(bxl); jby.push(byl);
  jlen.push(len); jlim.push(lim); jon.push(1);
  nj++;
}

/** Body i (immovable) moves back and forth or spins on its own. */
function addMover(i, mode, x0, y0, x1, y1, rate, phase) {
  mb.push(i); mmode.push(mode);
  mx0.push(x0); my0.push(y0); mx1.push(x1); my1.push(y1);
  mrate.push(rate); mph.push(phase);
  bkind[i] = 2;
  nm++;
}

function addWheel(body, x, y, rest, k, d, lo, hi, drive) {
  // the chassis' bounding circle grows to hold the wheels (it gathers geometry for all of them)
  const reach = Math.sqrt(x * x + (y - hi) * (y - hi)) + bhw[body];
  if (reach > brad[vChassis]) brad[vChassis] = reach;
  wb.push(body); wax.push(x); way.push(y);
  wrest.push(rest); wk.push(k); wd.push(d); wmin.push(lo); wmax.push(hi);
  wdrive.push(drive); wtouch.push(0);
  wtgt.push(0); wtmax.push(0); wtk.push(RAD / (bii[body] + bii[vChassis]));
  nw++;
}

function clearSegments() {
  segCount = 0;
  sx.length = 0; sy.length = 0; stx.length = 0; sty.length = 0; snx.length = 0; sny.length = 0; slen.length = 0; sfr.length = 0;
  sbx0.length = 0; sby0.length = 0; sbx1.length = 0; sby1.length = 0; smark.length = 0;
  colStart.length = 0;
  colSeg.length = 0;
}

function addSegment(x0, y0, x1, y1, fr) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.sqrt(dx * dx + dy * dy);
  sx.push(x0); sy.push(y0);
  stx.push(dx / len); sty.push(dy / len);
  // solid on the right of the direction of travel: the normal points left
  snx.push(-dy / len); sny.push(dx / len);
  slen.push(len); sfr.push(fr);
  sbx0.push(Math.min(x0, x1)); sby0.push(Math.min(y0, y1)); smark.push(0);
  sbx1.push(Math.max(x0, x1)); sby1.push(Math.max(y0, y1));
  segCount++;
}

// ---------------------------------------------------------------- contacts
/** Push body i out of the static world at point (px, py) along (nx, ny) by pen, with friction fr. */
function hitStatic(i, px, py, nx, ny, pen, fr) {
  let p = pen;
  if (p > MAX_PUSH) p = MAX_PUSH;
  const rx = px - bx[i];
  const ry = py - by[i];
  const rn = rx * ny - ry * nx;
  const im = bim[i];
  const ii = bii[i];
  const lam = p / (im + ii * rn * rn);
  bx[i] += nx * lam * im;
  by[i] += ny * lam * im;
  ba[i] += lam * rn * ii * DEG;
  // friction: undo the contact point's sliding during this substep, up to fr x the push
  const da = (ba[i] - bqa[i]) * RAD;
  const dt = (by[i] - bqy[i] + da * rx) * nx - (bx[i] - bqx[i] - da * ry) * ny;
  const rt = rx * nx + ry * ny;
  let lt = -dt / (im + ii * rt * rt);
  const lim = fr * lam;
  if (lt > lim) lt = lim;
  if (lt < -lim) lt = -lim;
  bx[i] -= ny * lt * im;
  by[i] += nx * lt * im;
  ba[i] += lt * rt * ii * DEG;
  bhit[i] = 1;
  if (p > impact) impact = p;
  ctA.push(i);
  ctB.push(-1);
  ctX.push(px);
  ctY.push(py);
  ctNX.push(nx);
  ctNY.push(ny);
  nct++;
}

/** Contact between bodies a and b at (px, py); the normal points from b to a. */
function hitPair(a, b, px, py, nx, ny, pen) {
  let p = pen;
  if (p > MAX_PUSH) p = MAX_PUSH;
  const rax = px - bx[a];
  const ray = py - by[a];
  const rbx = px - bx[b];
  const rby = py - by[b];
  const rna = rax * ny - ray * nx;
  const rnb = rbx * ny - rby * nx;
  const ima = bim[a];
  const iia = bii[a];
  const imb = bim[b];
  const iib = bii[b];
  const w = ima + iia * rna * rna + imb + iib * rnb * rnb;
  if (w < 0.000001) return;
  const lam = p / w;
  bx[a] += nx * lam * ima;
  by[a] += ny * lam * ima;
  ba[a] += lam * rna * iia * DEG;
  bx[b] -= nx * lam * imb;
  by[b] -= ny * lam * imb;
  ba[b] -= lam * rnb * iib * DEG;
  // friction on the relative sliding of the two contact points
  const daa = (ba[a] - bqa[a]) * RAD;
  const dab = (ba[b] - bqa[b]) * RAD;
  const dx = bx[a] - bqx[a] - daa * ray - (bx[b] - bqx[b] - dab * rby);
  const dy = by[a] - bqy[a] + daa * rax - (by[b] - bqy[b] + dab * rbx);
  const dt = dy * nx - dx * ny;
  const rta = rax * nx + ray * ny;
  const rtb = rbx * nx + rby * ny;
  let lt = -dt / (ima + iia * rta * rta + imb + iib * rtb * rtb);
  const lim = ((bfr[a] + bfr[b]) / 2) * lam;
  if (lt > lim) lt = lim;
  if (lt < -lim) lt = -lim;
  bx[a] -= ny * lt * ima;
  by[a] += nx * lt * ima;
  ba[a] += lt * rta * iia * DEG;
  bx[b] += ny * lt * imb;
  by[b] -= nx * lt * imb;
  ba[b] -= lt * rtb * iib * DEG;
  bhit[a] = 1;
  bhit[b] = 1;
  if (p > impact) impact = p;
  ctA.push(a);
  ctB.push(b);
  ctX.push(px);
  ctY.push(py);
  ctNX.push(nx);
  ctNY.push(ny);
  nct++;
}

/** After the velocities are read back: contacts are inelastic, so pushing two things apart must
 * not leave them flying apart (a light crate squeezed between a wheel and the ground would pop). */
function contactVelocities() {
  for (let c = 0; c < nct; c++) {
    const a = ctA[c];
    const b = ctB[c];
    const nx = ctNX[c];
    const ny = ctNY[c];
    const rax = ctX[c] - bx[a];
    const ray = ctY[c] - by[a];
    const wa = bw[a] * RAD;
    let vn = (bvx[a] - wa * ray) * nx + (bvy[a] + wa * rax) * ny;
    const rna = rax * ny - ray * nx;
    let w = bim[a] + bii[a] * rna * rna;
    let rnb = 0;
    if (b >= 0) {
      const rbx = ctX[c] - bx[b];
      const rby = ctY[c] - by[b];
      const wb2 = bw[b] * RAD;
      vn -= (bvx[b] - wb2 * rby) * nx + (bvy[b] + wb2 * rbx) * ny;
      rnb = rbx * ny - rby * nx;
      w += bim[b] + bii[b] * rnb * rnb;
    }
    if (vn > 0 && w > 0.000001) {
      const J = -vn / w;
      bvx[a] += J * nx * bim[a];
      bvy[a] += J * ny * bim[a];
      bw[a] += J * rna * bii[a] * DEG;
      if (b >= 0) {
        bvx[b] -= J * nx * bim[b];
        bvy[b] -= J * ny * bim[b];
        bw[b] -= J * rnb * bii[b] * DEG;
      }
    }
  }
}

/** A circle of body i (world centre cx, cy, radius r) against the level geometry. */
function circleWorld(i, cx, cy, r, fragile, e0, e1) {
  for (let e = e0; e < e1; e++) {
    const j = cand[e];
    const dx = cx - sx[j];
    const dy = cy - sy[j];
    const sd = dx * snx[j] + dy * sny[j];
    if (sd < r && sd > -r) {
      const t = dx * stx[j] + dy * sty[j];
      if (t > 0 && t < slen[j]) {
        hitStatic(i, cx - snx[j] * r, cy - sny[j] * r, snx[j], sny[j], r - sd, sfr[j] * bfr[i]);
        if (fragile === 1) headHit = 1;
      } else if (sd > 0) {
        // past the end of the segment: round corner
        let ex = dx;
        let ey = dy;
        if (t > 0) {
          ex = dx - stx[j] * slen[j];
          ey = dy - sty[j] * slen[j];
        }
        const d2 = ex * ex + ey * ey;
        if (d2 < r * r) {
          const d = Math.sqrt(d2) + 0.0001;
          hitStatic(i, cx - (ex / d) * r, cy - (ey / d) * r, ex / d, ey / d, r - d, sfr[j] * bfr[i]);
          if (fragile === 1) headHit = 1;
        }
      }
    }
  }
}

/** A circle of body i (world centre cx, cy, radius r) against box body k. */
function circleBox(i, cx, cy, r, k, fragile) {
  const c = bc[k];
  const s = bs[k];
  const dx = cx - bx[k];
  const dy = cy - by[k];
  const lx = dx * c + dy * s;
  const ly = dy * c - dx * s;
  const hw = bhw[k];
  const hh = bhh[k];
  if (lx > hw + r || lx < -hw - r || ly > hh + r || ly < -hh - r) return;
  let qx = lx;
  let qy = ly;
  if (qx > hw) qx = hw;
  if (qx < -hw) qx = -hw;
  if (qy > hh) qy = hh;
  if (qy < -hh) qy = -hh;
  let nlx = lx - qx;
  let nly = ly - qy;
  const d2 = nlx * nlx + nly * nly;
  let pen = 0;
  if (d2 > 0.000001) {
    if (d2 > r * r) return;
    const d = Math.sqrt(d2);
    nlx /= d;
    nly /= d;
    pen = r - d;
  } else {
    // the centre is inside the box: leave through the nearest side
    const ex = hw - Math.abs(lx);
    const ey = hh - Math.abs(ly);
    if (ex < ey) {
      nlx = 1;
      if (lx < 0) nlx = -1;
      nly = 0;
      pen = ex + r;
    } else {
      nlx = 0;
      nly = 1;
      if (ly < 0) nly = -1;
      pen = ey + r;
    }
  }
  const nx = nlx * c - nly * s;
  const ny = nlx * s + nly * c;
  hitPair(i, k, cx - nx * r, cy - ny * r, nx, ny, pen);
  if (fragile === 1) fragileHit(k);
}

/** The roof touched body k: loose things (crates, planks) only count when the vehicle is tipped over. */
function fragileHit(k) {
  if (bkind[k] !== 1 || bc[vChassis] < 0.34) headHit = 1;
}

/** A circle of body i against circle body k. */
function circleCircle(i, cx, cy, r, k, fragile) {
  const dx = cx - bx[k];
  const dy = cy - by[k];
  const rr = r + bhw[k];
  const d2 = dx * dx + dy * dy;
  if (d2 < rr * rr && d2 > 0.000001) {
    const d = Math.sqrt(d2);
    hitPair(i, k, cx - (dx / d) * r, cy - (dy / d) * r, dx / d, dy / d, rr - d);
    if (fragile === 1) fragileHit(k);
  }
}

/** The (rounded) corners of box i against box k. */
function cornersBox(i, k) {
  const r = bcr[i];
  const ux = bc[i] * (bhw[i] - r);
  const uy = bs[i] * (bhw[i] - r);
  const vx = -bs[i] * (bhh[i] - r);
  const vy = bc[i] * (bhh[i] - r);
  circleBox(i, bx[i] + ux + vx, by[i] + uy + vy, r, k, 0);
  circleBox(i, bx[i] - ux + vx, by[i] - uy + vy, r, k, 0);
  circleBox(i, bx[i] - ux - vx, by[i] - uy - vy, r, k, 0);
  circleBox(i, bx[i] + ux - vx, by[i] + uy - vy, r, k, 0);
}

/** Add the level segments whose boxes overlap the square (cx, cy) +- R to cand (once each). */
function gather(cx, cy, R) {
  gatherId++;
  const x0 = cx - R;
  const x1 = cx + R;
  const y0 = cy - R;
  const y1 = cy + R;
  let c0 = Math.floor((x0 - colX0) / COLW);
  let c1 = Math.floor((x1 - colX0) / COLW);
  if (c0 < 0) c0 = 0;
  if (c1 > colN - 1) c1 = colN - 1;
  for (let c = c0; c <= c1; c++) {
    const e1 = colStart[c + 1];
    for (let e = colStart[c]; e < e1; e++) {
      const j = colSeg[e];
      if (smark[j] !== gatherId) {
        smark[j] = gatherId;
        if (sbx1[j] > x0 && sbx0[j] < x1 && sby1[j] > y0 && sby0[j] < y1) cand.push(j);
      }
    }
  }
}

/** Copy the segments of cand[t0 .. t1 - 1] that overlap the square (cx, cy) +- R to the end of cand. */
function filterNear(t0, t1, cx, cy, R) {
  const x0 = cx - R;
  const x1 = cx + R;
  const y0 = cy - R;
  const y1 = cy + R;
  for (let e = t0; e < t1; e++) {
    const j = cand[e];
    if (sbx1[j] > x0 && sbx0[j] < x1 && sby1[j] > y0 && sby0[j] < y1) cand.push(j);
  }
}

/** Gather the level geometry each collision circle of body i may touch during this frame. */
function gatherBody(i) {
  if (bshape[i] === 2) {
    // the vehicle: one gather around the whole thing, then a short list per circle and per wheel
    const t0 = cand.length;
    gather(bx[i], by[i], brad[i] + 20);
    const t1 = cand.length;
    const c = bc[i];
    const s = bs[i];
    for (let k = bk0[i]; k < bk1[i]; k++) {
      kcs[k] = cand.length;
      filterNear(t0, t1, bx[i] + c * kx[k] - s * ky[k], by[i] + s * kx[k] + c * ky[k], kr[k] + 20);
      kce[k] = cand.length;
    }
    if (i === vChassis) {
      for (let w = 0; w < nw; w++) {
        const b = wb[w];
        bcs[b] = cand.length;
        filterNear(t0, t1, bx[b], by[b], bhw[b] + 20);
        bce[b] = cand.length;
      }
    }
  } else {
    bcs[i] = cand.length;
    gather(bx[i], by[i], brad[i] + 20);
    bce[i] = cand.length;
  }
}

/** Box a against box b: separating axes, then the incident box's corners that pass the reference face. */
function boxBox(a, b) {
  const dx = bx[b] - bx[a];
  const dy = by[b] - by[a];
  const ca = bc[a];
  const sa = bs[a];
  const cb = bc[b];
  const sb = bs[b];
  const wa = bhw[a];
  const ha = bhh[a];
  const wb2 = bhw[b];
  const hb = bhh[b];
  // the four axes: a's x and y, b's x and y. |cos| and |sin| between the frames
  const c1 = Math.abs(ca * cb + sa * sb);
  const s1 = Math.abs(sa * cb - ca * sb);
  // overlap along a's x axis
  let best = wa + wb2 * c1 + hb * s1 - Math.abs(dx * ca + dy * sa);
  if (best < 0) return;
  let axis = 0;
  let o = ha + wb2 * s1 + hb * c1 - Math.abs(dy * ca - dx * sa);
  if (o < 0) return;
  if (o < best) {
    best = o;
    axis = 1;
  }
  o = wb2 + wa * c1 + ha * s1 - Math.abs(dx * cb + dy * sb);
  if (o < 0) return;
  if (o < best - 0.01) {
    best = o;
    axis = 2;
  }
  o = hb + wa * s1 + ha * c1 - Math.abs(dy * cb - dx * sb);
  if (o < 0) return;
  if (o < best - 0.01) {
    best = o;
    axis = 3;
  }
  // reference box r with face normal (nx, ny) pointing at the incident box q
  let r = a;
  let q = b;
  let nx = ca;
  let ny = sa;
  let h = wa;
  let tw = ha;
  if (axis === 1) {
    nx = -sa;
    ny = ca;
    h = ha;
    tw = wa;
  } else if (axis === 2) {
    r = b;
    q = a;
    nx = cb;
    ny = sb;
    h = wb2;
    tw = hb;
  } else if (axis === 3) {
    r = b;
    q = a;
    nx = -sb;
    ny = cb;
    h = hb;
    tw = wb2;
  }
  if ((bx[q] - bx[r]) * nx + (by[q] - by[r]) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  // corners of q that went past r's face
  const ux = bc[q] * bhw[q];
  const uy = bs[q] * bhw[q];
  const vx = -bs[q] * bhh[q];
  const vy = bc[q] * bhh[q];
  let hits = 0;
  for (let k = 0; k < 4; k++) {
    let px = bx[q] + ux + vx;
    let py = by[q] + uy + vy;
    if (k === 1) {
      px = bx[q] - ux + vx;
      py = by[q] - uy + vy;
    } else if (k === 2) {
      px = bx[q] - ux - vx;
      py = by[q] - uy - vy;
    } else if (k === 3) {
      px = bx[q] + ux - vx;
      py = by[q] + uy - vy;
    }
    const rx = px - bx[r];
    const ry = py - by[r];
    const depth = h - (rx * nx + ry * ny);
    if (depth > 0 && Math.abs(ry * nx - rx * ny) < tw + 2) {
      hitPair(q, r, px, py, nx, ny, depth);
      hits++;
    }
  }
  if (hits === 0 && best > 0.5) {
    // edge against edge: push the centres apart along the axis
    hitPair(q, r, (bx[q] + bx[r]) / 2, (by[q] + by[r]) / 2, nx, ny, best);
  }
}

/** Body i against the level geometry. */
function bodyWorld(i) {
  const shape = bshape[i];
  if (shape === 0) {
    circleWorld(i, bx[i], by[i], bhw[i], 0, bcs[i], bce[i]);
  } else if (shape === 1) {
    const e0 = bcs[i];
    const e1 = bce[i];
    if (e1 > e0) {
      const r = bcr[i];
      const ux = bc[i] * (bhw[i] - r);
      const uy = bs[i] * (bhw[i] - r);
      const vx = -bs[i] * (bhh[i] - r);
      const vy = bc[i] * (bhh[i] - r);
      circleWorld(i, bx[i] + ux + vx, by[i] + uy + vy, r, 0, e0, e1);
      circleWorld(i, bx[i] - ux + vx, by[i] - uy + vy, r, 0, e0, e1);
      circleWorld(i, bx[i] - ux - vx, by[i] - uy - vy, r, 0, e0, e1);
      circleWorld(i, bx[i] + ux - vx, by[i] + uy - vy, r, 0, e0, e1);
    }
  } else {
    const c = bc[i];
    const s = bs[i];
    for (let k = bk0[i]; k < bk1[i]; k++) {
      if (kce[k] > kcs[k]) circleWorld(i, bx[i] + c * kx[k] - s * ky[k], by[i] + s * kx[k] + c * ky[k], kr[k], kfrag[k], kcs[k], kce[k]);
    }
  }
}

/** Bodies a and b (a < b) against each other. */
function collidePair(a, b) {
  const sa = bshape[a];
  const sb = bshape[b];
  if (sa === 0) {
    if (sb === 0) circleCircle(a, bx[a], by[a], bhw[a], b, 0);
    else if (sb === 1) circleBox(a, bx[a], by[a], bhw[a], b, 0);
    else compoundVs(b, a);
  } else if (sa === 1) {
    if (sb === 0) circleBox(b, bx[b], by[b], bhw[b], a, 0);
    else if (sb === 1) boxBox(a, b);
    else compoundVs(b, a);
  } else {
    compoundVs(a, b);
  }
}

/** The circles of compound body i against circle or box body k. */
function compoundVs(i, k) {
  const c = bc[i];
  const s = bs[i];
  const shape = bshape[k];
  for (let n = bk0[i]; n < bk1[i]; n++) {
    const cx = bx[i] + c * kx[n] - s * ky[n];
    const cy = by[i] + s * kx[n] + c * ky[n];
    if (shape === 1) circleBox(i, cx, cy, kr[n], k, kfrag[n]);
    else if (shape === 0) circleCircle(i, cx, cy, kr[n], k, kfrag[n]);
  }
}

// ---------------------------------------------------------------- hinges and suspension
function solveJoint(j) {
  const a = ja[j];
  const b = jb[j];
  const xa = bx[a];
  const ya = by[a];
  const ca = bc[a];
  const sa = bs[a];
  // lever arms from the centres to the hinge points (world axes)
  const rax = ca * jax[j] - sa * jay[j];
  const ray = sa * jax[j] + ca * jay[j];
  let px = jbx[j];
  let py = jby[j];
  let rbx = 0;
  let rby = 0;
  let xb = 0;
  let yb = 0;
  if (b >= 0) {
    const cb = bc[b];
    const sb = bs[b];
    xb = bx[b];
    yb = by[b];
    rbx = cb * px - sb * py;
    rby = sb * px + cb * py;
    px = xb + rbx;
    py = yb + rby;
  }
  const dx = px - xa - rax;
  const dy = py - ya - ray;
  const d = Math.sqrt(dx * dx + dy * dy);
  const e = d - jlen[j];
  if (e < 0.0001) return; // pins: together already; ropes: slack
  if (jlim[j] > 0 && e > jlim[j]) {
    jon[j] = 0;
    return;
  }
  const nx = dx / d;
  const ny = dy / d;
  const ima = bim[a];
  const iia = bii[a];
  const rna = rax * ny - ray * nx;
  let w = ima + iia * rna * rna;
  let rnb = 0;
  let imb = 0;
  let iib = 0;
  if (b >= 0) {
    imb = bim[b];
    iib = bii[b];
    rnb = rbx * ny - rby * nx;
    w += imb + iib * rnb * rnb;
  }
  if (w < 0.000001) return;
  const lam = e / w;
  bx[a] = xa + nx * lam * ima;
  by[a] = ya + ny * lam * ima;
  const aa = ba[a] + lam * rna * iia * DEG;
  ba[a] = aa;
  bc[a] = cosd(aa);
  bs[a] = sind(aa);
  if (b >= 0) {
    bx[b] = xb - nx * lam * imb;
    by[b] = yb - ny * lam * imb;
    const ab = ba[b] - lam * rnb * iib * DEG;
    ba[b] = ab;
    bc[b] = cosd(ab);
    bs[b] = sind(ab);
  }
}

/** Keep wheel w on its suspension axis and inside its travel. */
function solveWheel(w) {
  const c = vChassis;
  const k = wb[w];
  const cc = bc[c];
  const ss = bs[c];
  const rcx = bx[k] - bx[c];
  const rcy = by[k] - by[c];
  const imk = bim[k];
  const imc = bim[c];
  const iic = bii[c];
  // sideways offset from the axis (the chassis' x axis is (cos a, sin a)); the anchor terms cancel
  const q = rcx * cc + rcy * ss - wax[w];
  const rnc = rcx * ss - rcy * cc;
  let lam = -q / (imk + imc + iic * rnc * rnc);
  bx[k] += cc * lam * imk;
  by[k] += ss * lam * imk;
  bx[c] -= cc * lam * imc;
  by[c] -= ss * lam * imc;
  ba[c] -= lam * rnc * iic * DEG;
  // along the axis ("down" is (sin a, -cos a)): bump stop and droop limit
  const s = rnc + way[w];
  let e = 0;
  if (s > wmax[w]) e = s - wmax[w];
  else if (s < wmin[w]) e = s - wmin[w];
  if (e !== 0) {
    const rnu = -rcx * cc - rcy * ss;
    lam = -e / (imk + imc + iic * rnu * rnu);
    bx[k] += ss * lam * imk;
    by[k] -= cc * lam * imk;
    bx[c] -= ss * lam * imc;
    by[c] += cc * lam * imc;
    ba[c] -= lam * rnu * iic * DEG;
  }
}

/** Spring, damper and motor of wheel w (velocity changes at the start of a substep). */
function driveWheel(w) {
  const c = vChassis;
  const k = wb[w];
  const cc = bc[c];
  const ss = bs[c];
  const rcx = bx[k] - bx[c];
  const rcy = by[k] - by[c];
  // extension along the axis, and the relative velocity along it (chassis point velocity = v + w x r)
  const wr = bw[c] * RAD;
  const vr = (bvx[k] - bvx[c] + wr * rcy) * ss - (bvy[k] - bvy[c] - wr * rcx) * cc;
  const f = wk[w] * (wrest[w] - rcx * ss + rcy * cc - way[w]) - wd[w] * vr;
  const fk = f * bim[k];
  const fc = f * bim[c];
  bvx[k] += ss * fk;
  bvy[k] -= cc * fk;
  bvx[c] -= ss * fc;
  bvy[c] += cc * fc;
  bw[c] += f * (rcx * cc + rcy * ss) * bii[c] * DEG;
  // motor: drive the wheel's spin relative to the chassis toward this frame's target
  let tau = (wtgt[w] - bw[k] + bw[c]) * wtk[w];
  const tmax = wtmax[w];
  if (tau > tmax) tau = tmax;
  else if (tau < -tmax) tau = -tmax;
  bw[k] += tau * bii[k] * DEG;
  bw[c] -= tau * bii[c] * DEG;
}

// ---------------------------------------------------------------- stepping
/** Find the body pairs that may touch during this frame: sweep along x over the bodies sorted by
 * their left edge (insertion sort: the order hardly changes from one frame to the next). */
function broadPhase() {
  np = 0;
  pa.length = 0;
  pb.length = 0;
  for (let i = 0; i < nb; i++) bkey[i] = bx[i] - brad[i];
  for (let k = 1; k < nb; k++) {
    const v = order[k];
    const key = bkey[v];
    let m = k - 1;
    while (m >= 0 && bkey[order[m]] > key) {
      order[m + 1] = order[m];
      m--;
    }
    order[m + 1] = v;
  }
  for (let k = 0; k < nb; k++) {
    const a = order[k];
    if (bon[a] === 1) {
      const right = bx[a] + brad[a] + 20;
      const ya = by[a];
      const ra = brad[a] + 20;
      const ga = bgrp[a];
      const ka = bkind[a];
      const movable = ka === 1 || ka === 2;
      let m = k + 1;
      while (m < nb && bkey[order[m]] < right) {
        const b = order[m];
        const kb = bkind[b];
        if (bon[b] === 1 && (movable || kb === 1 || kb === 2) && (ga === 0 || bgrp[b] !== ga) && Math.abs(by[b] - ya) < ra + brad[b]) {
          // something is coming: wake sleepers up
          if (ka === 3) wake(a);
          if (kb === 3) wake(b);
          if (bkind[a] === 1 || bkind[b] === 1) {
            pa.push(Math.min(a, b));
            pb.push(Math.max(a, b));
            np++;
          }
        }
        m++;
      }
    }
  }
}

function substep() {
  // forces: suspension springs, motors, air control
  if (vChassis >= 0) {
    for (let w = 0; w < nw; w++) driveWheel(w);
    // air control: after a moment off the ground, gas tips the nose up and back tips it down
    if (airborne > 14 && throttle !== 0) bw[vChassis] += throttle * vAir;
  }
  // scripted movers
  for (let m = 0; m < nm; m++) {
    const i = mb[m];
    bqx[i] = bx[i];
    bqy[i] = by[i];
    bqa[i] = ba[i];
    if (mmode[m] === 1) {
      mph[m] += mrate[m];
      const f = 0.5 - 0.5 * cosd(mph[m]);
      bx[i] = mx0[m] + (mx1[m] - mx0[m]) * f;
      by[i] = my0[m] + (my1[m] - my0[m]) * f;
    } else if (mmode[m] === 3) {
      // a lift: waits at (x0, y0) until something touches it, rides to (x1, y1), waits, comes back
      if (mph[m] < 0) {
        if (bhit[i] === 1) mph[m] = 0;
      } else {
        mph[m] += mrate[m];
        let f = mph[m];
        if (f > 1) f = 1;
        if (mph[m] > 2) f = 3 - mph[m];
        if (mph[m] >= 3) {
          f = 0;
          mph[m] = -1;
        }
        f = f * f * (3 - 2 * f);
        bx[i] = mx0[m] + (mx1[m] - mx0[m]) * f;
        by[i] = my0[m] + (my1[m] - my0[m]) * f;
      }
    } else {
      ba[i] += mrate[m];
      bc[i] = cosd(ba[i]);
      bs[i] = sind(ba[i]);
    }
  }
  // move
  for (let i = 0; i < nb; i++) {
    if (bon[i] === 1 && bkind[i] === 1) {
      bqx[i] = bx[i];
      bqy[i] = by[i];
      bqa[i] = ba[i];
      bvy[i] -= GRAVITY;
      bx[i] += bvx[i];
      by[i] += bvy[i];
      ba[i] += bw[i];
      bc[i] = cosd(ba[i]);
      bs[i] = sind(ba[i]);
    }
  }
  nct = 0;
  ctA.length = 0;
  ctB.length = 0;
  ctX.length = 0;
  ctY.length = 0;
  ctNX.length = 0;
  ctNY.length = 0;
  // constraints, then contacts (contacts win)
  for (let w = 0; w < nw; w++) solveWheel(w);
  // hinges (a second pass near the vehicle, where a bridge carries the load: chains sag far less)
  for (let j = 0; j < nj; j++) {
    if (jon[j] === 1 && bon[ja[j]] === 1 && bkind[ja[j]] === 1) solveJoint(j);
  }
  if (vChassis >= 0) {
    const vx0 = bx[vChassis];
    for (let j = 0; j < nj; j++) {
      if (jon[j] === 1 && bon[ja[j]] === 1 && bkind[ja[j]] === 1 && Math.abs(bx[ja[j]] - vx0) < 170) solveJoint(j);
    }
  }
  for (let i = 0; i < nb; i++) {
    if (bon[i] === 1 && bkind[i] === 1) bodyWorld(i);
  }
  for (let p = 0; p < np; p++) collidePair(pa[p], pb[p]);
  // velocities from what actually happened
  for (let i = 0; i < nb; i++) {
    if (bon[i] === 1 && bkind[i] === 1) {
      bvx[i] = bx[i] - bqx[i];
      bvy[i] = by[i] - bqy[i];
      bw[i] = (ba[i] - bqa[i]) * 0.998; // a little friction in every hinge and axle
    }
  }
  contactVelocities();
  // wheel contact (for air control)
  let touching = 0;
  for (let w = 0; w < nw; w++) {
    if (bhit[wb[w]] === 1) {
      touching = 1;
      wtouch[w] = 1;
    }
  }
  if (touching === 1) airborne = 0;
  else airborne++;
}

/** Wake body i, and its whole hinged group (a bridge, seesaw or swing) with it. */
function wake(i) {
  bkind[i] = 1;
  bslp[i] = 0;
  const g = bgrp[i];
  if (g > 1) {
    for (let k = 0; k < nb; k++) {
      if (bkind[k] === 3 && bgrp[k] === g) {
        bkind[k] = 1;
        bslp[k] = 0;
      }
    }
  }
}

/** Bodies that have come to rest fall asleep: no simulation until something moving comes near (see
 * broadPhase). Loose bodies (group 0) sleep on their own; a hinged group only sleeps all together. */
function sleepCheck() {
  for (let g = 0; g < 64; g++) grest[g] = 1;
  for (let i = 0; i < nb; i++) {
    if (bkind[i] === 1 && bgrp[i] !== 1) {
      if (bvx[i] * bvx[i] + bvy[i] * bvy[i] < 0.0009 && Math.abs(bw[i]) < 0.08) bslp[i]++;
      else {
        bslp[i] = 0;
        grest[bgrp[i]] = 0;
      }
    }
  }
  for (let i = 0; i < nb; i++) {
    const g = bgrp[i];
    if (bkind[i] === 1 && g !== 1 && bslp[i] > 20 && (g === 0 || grest[g] === 1)) {
      bkind[i] = 3;
      bvx[i] = 0;
      bvy[i] = 0;
      bw[i] = 0;
    }
  }
}

/** Put every loose body and hinged group to sleep (levels start settled). */
function sleepAll() {
  for (let i = 0; i < nb; i++) {
    if (bkind[i] === 1 && bgrp[i] !== 1) bkind[i] = 3;
  }
}

/** One frame of physics. */
function stepPhysics(substeps) {
  impact = 0;
  // motor targets for this frame: gas spins the driven wheels forward (clockwise), back reverses
  for (let w = 0; w < nw; w++) {
    wtgt[w] = 0;
    wtmax[w] = vRoll;
    if (wdrive[w] === 1 && throttle !== 0) {
      wtmax[w] = vTorque;
      if (throttle > 0) wtgt[w] = -vSpin * throttle;
      else wtgt[w] = -vRevSpin * throttle;
    }
  }
  for (let i = 0; i < nb; i++) bhit[i] = 0;
  for (let w = 0; w < nw; w++) wtouch[w] = 0;
  broadPhase();
  // the level geometry near every collision circle, for this frame
  cand.length = 0;
  for (let i = 0; i < nb; i++) {
    // (the chassis gathers for its wheels)
    if (bon[i] === 1 && bkind[i] === 1 && (bshape[i] !== 0 || bgrp[i] !== 1)) gatherBody(i);
  }
  for (let s = 0; s < substeps; s++) {
    for (let w = 0; w < nw; w++) bhit[wb[w]] = 0;
    substep();
  }
  sleepCheck();
}
