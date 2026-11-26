// Node-side harness: build the car into the physics, run scripted driving, print and draw it.
import { loadPhysics } from './phys-node.mjs';
import { buildVehicle } from './car.js';

export function makeSim({ substeps = 3, solids = null } = {}) {
  const P = loadPhysics();
  const V = buildVehicle();
  return { P, V, spawn: (x = 0, y = 0, heading = 0, lift = 0) => spawn(P, V, x, y, heading, lift), substeps, solids, init() { P.setSubsteps(substeps); } };
}

export function spawn(P, V, x, y, headingDeg, lift = 0) {
  P.clearCar();
  const c = Math.cos((headingDeg * Math.PI) / 180);
  const s = Math.sin((headingDeg * Math.PI) / 180);
  // heading 0 = north (+y); positive = clockwise (towards east)
  V.nodes.forEach((n, i) => P.addNode(x + n.x * c + n.y * s, y - n.x * s + n.y * c, n.z + lift, n.m, i < V.matchedNodes ? V.rigidMass[i] : 0));
  P.bodyCount = V.bodyNodes;
  P.matchCount = V.matchedNodes;
  for (const b of V.beams.filter((b) => b.type === 'arm')) P.addBeam(b.a, b.b, b.yieldAt, b.breakAt);
  P.armsDone();
  for (const b of V.beams.filter((b) => b.type !== 'arm')) P.addBeam(b.a, b.b, b.yieldAt, b.breakAt);
  for (const sp of V.springs) P.addSpring(sp.a, sp.b, sp.k, sp.d, sp.preload, sp.bump, sp.droop);
  for (const w of V.wheels) P.addWheel(w.node, w.steer, w.drive, w.r, w.grip);
  if (P.gridW === undefined || P.cellStart.length === 0) setWorld(P, []);
}

/** Load convex solids: each { planes: [[nx, ny, nz, d], ...], cx, cy, cz, r }. */
export function setWorld(P, solids, cell = 32) {
  P.solidCount = 0;
  for (const L of [P.spl0, P.spln, P.scx, P.scy, P.scz, P.scr, P.plx, P.ply, P.plz, P.pld, P.cellStart, P.cellSolid, P.smark]) L.length = 0;
  let x0 = -500, y0 = -500, x1 = 500, y1 = 500;
  for (const s of solids) { x0 = Math.min(x0, s.cx - s.r); y0 = Math.min(y0, s.cy - s.r); x1 = Math.max(x1, s.cx + s.r); y1 = Math.max(y1, s.cy + s.r); }
  P.gridX0 = Math.floor(x0 / cell) * cell; P.gridY0 = Math.floor(y0 / cell) * cell;
  P.gridW = Math.ceil((x1 - P.gridX0) / cell) + 1; P.gridH = Math.ceil((y1 - P.gridY0) / cell) + 1;
  const cells = Array.from({ length: P.gridW * P.gridH }, () => []);
  solids.forEach((s, i) => {
    P.spl0.push(P.plx.length + 1); P.spln.push(s.planes.length);
    for (const [nx, ny, nz, d] of s.planes) { P.plx.push(nx); P.ply.push(ny); P.plz.push(nz); P.pld.push(d); }
    P.scx.push(s.cx); P.scy.push(s.cy); P.scz.push(s.cz); P.scr.push(s.r); P.smark.push(0);
    const c0 = Math.floor((s.cx - s.r - P.gridX0) / cell), c1 = Math.floor((s.cx + s.r - P.gridX0) / cell);
    const r0 = Math.floor((s.cy - s.r - P.gridY0) / cell), r1 = Math.floor((s.cy + s.r - P.gridY0) / cell);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) cells[r * P.gridW + c].push(i);
  });
  P.solidCount = solids.length;
  let n = 0;
  for (const c of cells) { P.cellStart.push(n); for (const s of c) { P.cellSolid.push(s + 1); n++; } }
  P.cellStart.push(n);
}

/** Box solid (axis-aligned footprint rotated by yaw degrees), from z0 to z1. */
export function boxSolid(cx, cy, hw, hl, z0, z1, yaw = 0) {
  const c = Math.cos((yaw * Math.PI) / 180), s = Math.sin((yaw * Math.PI) / 180);
  const ax = [c, -s], ay = [s, c]; // local x (right) and y (forward) in world
  const planes = [
    [ax[0], ax[1], 0, ax[0] * cx + ax[1] * cy + hw], [-ax[0], -ax[1], 0, -(ax[0] * cx + ax[1] * cy) + hw],
    [ay[0], ay[1], 0, ay[0] * cx + ay[1] * cy + hl], [-ay[0], -ay[1], 0, -(ay[0] * cx + ay[1] * cy) + hl],
    [0, 0, 1, z1], [0, 0, -1, -z0],
  ];
  return { planes, cx, cy, cz: (z0 + z1) / 2, r: Math.hypot(hw, hl, (z1 - z0) / 2) };
}

/** Ramp: rises from 0 at the near end (local y = -hl) to height h at the far end, then drops. */
export function rampSolid(cx, cy, hw, hl, h, yaw = 0) {
  const c = Math.cos((yaw * Math.PI) / 180), s = Math.sin((yaw * Math.PI) / 180);
  const ax = [c, -s], ay = [s, c];
  const len = 2 * hl;
  const nlen = Math.hypot(h, len);
  // slope plane: n = (-ay * h, len) / nlen ; passes through the far top edge
  const nx = (-ay[0] * h) / nlen, ny = (-ay[1] * h) / nlen, nz = len / nlen;
  const fx = cx + ay[0] * hl, fy = cy + ay[1] * hl;
  const planes = [
    [ax[0], ax[1], 0, ax[0] * cx + ax[1] * cy + hw], [-ax[0], -ax[1], 0, -(ax[0] * cx + ax[1] * cy) + hw],
    [ay[0], ay[1], 0, ay[0] * cx + ay[1] * cy + hl],
    [nx, ny, nz, nx * fx + ny * fy + nz * h], [0, 0, -1, 0],
  ];
  return { planes, cx, cy, cz: h / 2, r: Math.hypot(hw, hl, h / 2) };
}

/** One frame with controls. */
export function frame(P, { drive = 0, brake = 0, steer = 0, handbrake = false } = {}) {
  P.driveForce = drive; P.brakeForce = brake; P.steerAngle = steer; P.handbrake = handbrake;
  P.stepPhysics();
}

export function report(P) {
  P.carFrame();
  const heading = (Math.atan2(P.fwdX, P.fwdY) * 180) / Math.PI;
  const pitch = (Math.asin(P.fwdZ) * 180) / Math.PI;
  const roll = (Math.asin(P.rgtZ) * 180) / Math.PI;
  let maxStrain = 0;
  for (let i = 0; i < P.beamCount; i++) {
    const a = P.ba[i] - 1, b = P.bb[i] - 1;
    const d = Math.hypot(P.px[b] - P.px[a], P.py[b] - P.py[a], P.pz[b] - P.pz[a]);
    maxStrain = Math.max(maxStrain, Math.abs(d - P.bl[i]) / P.bl[i]);
  }
  return { x: P.carX, y: P.carY, z: P.carZ, v: P.carSpeed, heading, pitch, roll, maxStrain, bent: P.bentTotal, snapped: P.snappedTotal,
    hubs: P.wnode.map((k) => P.pz[k - 1].toFixed(3)).join(' '), touch: P.wtouch.join(''), rigid: P.rigid };
}

export const fmt = (r) => `x=${r.x.toFixed(2)} y=${r.y.toFixed(2)} z=${r.z.toFixed(3)} v=${(r.v * 3.6).toFixed(1)}km/h hdg=${r.heading.toFixed(1)} pitch=${r.pitch.toFixed(1)} roll=${r.roll.toFixed(1)} strain=${(r.maxStrain * 100).toFixed(2)}% bent=${r.bent.toFixed(3)} snapped=${r.snapped} hubs=${r.hubs} touch=${r.touch}${r.rigid ? ' RIGID' : ' nobe'}`;
