// The Nobe Drive vehicle: the Nobe pickup (the truck costume from "Alpha physics engine test") as a
// 3D node-beam ("nobe") mesh. The side profile comes from the costume (271.8 x 83.1 px, y down),
// at 2 cm per costume pixel; the truck is 1.9 m wide.
//
// Car space: x = right, y = forward, z = up, metres; z = 0 is the ground under the tyres.
//
// The mesh is four rings of four nodes (front bumper, windshield base over the front axle, rear
// axle, tailgate) plus four roof nodes over the cab, every face braced with diagonals, and four
// wheel hubs. Each hub hangs on two long rigid arms that run to the left and right floor nodes of
// the other axle's ring (the hub swings up and down around that axis; crumple zones at either end
// leave the suspension alone) and is held up by a sprung, damped beam to the ring node above it.

export const PX = 0.02; // metres per costume pixel
const MIDX = 147.1; // costume x halfway between the axles
const GROUND = 98.7; // costume y of the ground
/** Costume point -> [y, z] in car space. */
export const C = (x, y) => [+((x - MIDX) * PX).toFixed(4), +((GROUND - y) * PX).toFixed(4)];

export const HALF_W = 0.95; // body half width
const CAB_W = 0.88; // cab half width at the beltline
const ROOF_W = 0.82; // ... and at the roof
const TRACK = 0.9; // hub half track
const FRAME = 0.46; // height of the frame (floor nodes)

const [FY, BOT] = C(269.35, 70.69); // front end, body bottom
const [, BELT] = C(269.31, 41.71); // beltline (hood and bed rim)
const [AY] = C(219.15, 41.3); // windshield base, over the front axle
const [RY] = C(2.5, 70.25); // tail
const [TFY, ROOF] = C(182.35, 2.57); // roof front
const [TRY] = C(116.79, 2.5); // roof rear (cab back)
const [FHY, HZ] = C(219.1, 78.0); // front hub
const [RHY] = C(75.1, 78.0); // rear hub

export const NODES = [
  // name, x, y, z, mass (kg). The floor nodes sit on the frame (lower than the body's bottom edge)
  // and carry most of the mass: engine, frame, axles. That keeps the centre of mass low.
  // Nodes 0-7 (the axle rings) take the suspension's loads: in rigid mode they are matched to the
  // body's shape every substep (the other body nodes are placed once per frame).
  ['ALl', -HALF_W, AY, FRAME, 160], ['ARl', HALF_W, AY, FRAME, 160], // rear arm pivots
  ['ALu', -HALF_W, AY, BELT, 50], ['ARu', HALF_W, AY, BELT, 50], // front spring tops
  ['BLl', -HALF_W, RHY, FRAME, 145], ['BRl', HALF_W, RHY, FRAME, 145], // front arm pivots
  ['BLu', -HALF_W, RHY, BELT, 45], ['BRu', HALF_W, RHY, BELT, 45], // rear spring tops
  ['FLl', -HALF_W, FY, FRAME, 140], ['FRl', HALF_W, FY, FRAME, 140],
  ['FLu', -HALF_W, FY, BELT, 45], ['FRu', HALF_W, FY, BELT, 45],
  ['RLl', -HALF_W, RY, FRAME, 100], ['RRl', HALF_W, RY, FRAME, 100],
  ['RLu', -HALF_W, RY, BELT, 30], ['RRu', HALF_W, RY, BELT, 30],
  ['TFL', -ROOF_W, TFY, ROOF, 15], ['TFR', ROOF_W, TFY, ROOF, 15],
  ['TRL', -ROOF_W, TRY, ROOF, 15], ['TRR', ROOF_W, TRY, ROOF, 15],
  ['HFL', -TRACK, FHY, HZ, 45], ['HFR', TRACK, FHY, HZ, 45],
  ['HRL', -TRACK, RHY, HZ, 45], ['HRR', TRACK, RHY, HZ, 45],
];
export const BODY_NODES = 20; // the first 20 nodes are the body, the rest are hubs

// ------------------------------------------------------------------ parts
// Light pieces on their own nodes, after the hubs, solved once per frame against the body (in both
// modes, so they keep moving when the body is rigid). Link kinds: 'link' keeps its length, 'cable'
// only pulls (a maximum length), 'latch' holds the two nodes together until it pops, 'bolt' keeps its
// length until a hard jerk tears it (then every bolt of that node goes: that corner comes loose),
// 'strut' only pushes (a minimum length).
export const HOOD_CREASE_Y = +((FY + AY) / 2).toFixed(4);
export const GATE_HINGE_Z = FRAME;
export const GATE_OPEN = +Math.hypot(BELT - FRAME, BELT - FRAME).toFixed(4); // cable: the gate stops level
export const BUMPER_W = 0.93;
export const BUMPER_F_TOP = 0.6;
export const BUMPER_F_BOT = 0.4;
export const BUMPER_R_TOP = 0.56;
export const BUMPER_R_BOT = 0.4;
export const PART_NODES = [
  // the hood's crease: when the front is pushed back, the hood folds up here
  ['HCL', -HALF_W, HOOD_CREASE_Y, BELT + 0.03], ['HCR', HALF_W, HOOD_CREASE_Y, BELT + 0.03],
  // the tailgate's top corners (it hinges on the tail floor nodes)
  ['GL', -HALF_W, RY, BELT], ['GR', HALF_W, RY, BELT],
  // bumpers: a plate on four nodes each, bolted to the frame ends
  ['BFTL', -BUMPER_W, FY + 0.07, BUMPER_F_TOP], ['BFTR', BUMPER_W, FY + 0.07, BUMPER_F_TOP],
  ['BFBL', -BUMPER_W, FY + 0.07, BUMPER_F_BOT], ['BFBR', BUMPER_W, FY + 0.07, BUMPER_F_BOT],
  ['BRTL', -BUMPER_W, RY - 0.07, BUMPER_R_TOP], ['BRTR', BUMPER_W, RY - 0.07, BUMPER_R_TOP],
  ['BRBL', -BUMPER_W, RY - 0.07, BUMPER_R_BOT], ['BRBR', BUMPER_W, RY - 0.07, BUMPER_R_BOT],
];
// a bumper: the plate's edges and diagonals, and two bolts from each corner to the frame
const bumper = (p, ring) => [
  [`${p}TL`, `${p}TR`, 'link'], [`${p}BL`, `${p}BR`, 'link'], [`${p}TL`, `${p}BL`, 'link'],
  [`${p}TR`, `${p}BR`, 'link'], [`${p}TL`, `${p}BR`, 'link'], [`${p}TR`, `${p}BL`, 'link'],
  [`${p}TL`, `${ring}Lu`, 'bolt'], [`${p}TL`, `${ring}Ll`, 'bolt'], [`${p}BL`, `${ring}Ll`, 'bolt'], [`${p}BL`, `${ring}Rl`, 'bolt'],
  [`${p}TR`, `${ring}Ru`, 'bolt'], [`${p}TR`, `${ring}Rl`, 'bolt'], [`${p}BR`, `${ring}Rl`, 'bolt'], [`${p}BR`, `${ring}Ll`, 'bolt'],
];
export const PART_LINKS = [
  // hood halves: crease to the front corners and the windshield base, and across
  ...['HCL', 'HCR'].flatMap((c) => ['FLu', 'FRu', 'ALu', 'ARu'].map((b) => [c, b, 'link'])),
  ['HCL', 'HCR', 'link'],
  // struts down to the frame: the crease can rise (a fold) but not sag
  ...['HCL', 'HCR'].flatMap((c) => ['FLl', 'FRl', 'ALl', 'ARl'].map((b) => [c, b, 'strut'])),
  // tailgate: hinged on the tail floor, held shut by the latches, held level by the cables when open
  ...['GL', 'GR'].flatMap((c) => ['RLl', 'RRl'].map((b) => [c, b, 'link'])),
  ['GL', 'GR', 'link'],
  ['GL', 'RLu', 'latch'], ['GR', 'RRu', 'latch'],
  ['GL', 'RLu', 'cable', GATE_OPEN], ['GR', 'RRu', 'cable', GATE_OPEN],
  // bumpers: front on the front frame end, rear on the tail
  ...bumper('BF', 'F'),
  ...bumper('BR', 'R'),
];
export const MATCHED_NODES = 8; // body nodes matched every substep in rigid mode
export const WHEEL_R = +(20.68 * PX).toFixed(3);
export { CAB_W, ROOF_W, TRACK };

// beam types: yield strain (beams bend permanently past it), break (total permanent change)
export const BEAM_TYPES = {
  frame: { yieldAt: 0.08, breakAt: 0.5 },
  panel: { yieldAt: 0.06, breakAt: 0.55 },
  roof: { yieldAt: 0.04, breakAt: 0.6 },
  arm: { yieldAt: 0.12, breakAt: 0.3 },
};

const ring = (a, b, c, d, t) => [[a, b, t], [c, d, t], [a, c, t], [b, d, t], [a, d, t], [b, c, t]];
/** Box between two rings (l = lower, u = upper): rails, crossed floor and top, one diagonal per side. */
const box = (Ll, Rl, Lu, Ru, Ll2, Rl2, Lu2, Ru2, t, tt) => [
  [Ll, Ll2, t], [Rl, Rl2, t], [Lu, Lu2, tt], [Ru, Ru2, tt],
  [Ll, Rl2, t], [Rl, Ll2, t], [Lu, Ru2, tt], [Ru, Lu2, tt],
  [Ll, Lu2, tt], [Rl, Ru2, tt],
];
export const BEAMS = [
  // suspension arms (solved first; kept in both modes)
  ['HFL', 'BLl', 'arm'], ['HFL', 'BRl', 'arm'], ['HFR', 'BLl', 'arm'], ['HFR', 'BRl', 'arm'],
  ['HRL', 'ALl', 'arm'], ['HRL', 'ARl', 'arm'], ['HRR', 'ALl', 'arm'], ['HRR', 'ARl', 'arm'],
  // rings: front bumper, windshield base, rear axle, tailgate
  ...ring('FLl', 'FRl', 'FLu', 'FRu', 'frame'),
  ...ring('ALl', 'ARl', 'ALu', 'ARu', 'frame'),
  ...ring('BLl', 'BRl', 'BLu', 'BRu', 'frame'),
  ...ring('RLl', 'RRl', 'RLu', 'RRu', 'frame'),
  // the front box (engine bay), the middle (cab floor) and the bed
  ...box('FLl', 'FRl', 'FLu', 'FRu', 'ALl', 'ARl', 'ALu', 'ARu', 'frame', 'panel'),
  ...box('ALl', 'ARl', 'ALu', 'ARu', 'BLl', 'BRl', 'BLu', 'BRu', 'frame', 'panel'),
  ...box('BLl', 'BRl', 'BLu', 'BRu', 'RLl', 'RRl', 'RLu', 'RRu', 'frame', 'panel'),
  // cab: roof, pillars to the windshield base and to the rear axle ring, window diagonals
  ...ring('TFL', 'TFR', 'TRL', 'TRR', 'roof'),
  ['ALu', 'TFL', 'roof'], ['ARu', 'TFR', 'roof'], ['BLu', 'TRL', 'roof'], ['BRu', 'TRR', 'roof'],
  ['ALu', 'TFR', 'roof'], ['ARu', 'TFL', 'roof'], ['BLu', 'TRR', 'roof'], ['BRu', 'TRL', 'roof'],
  ['ALu', 'TRL', 'roof'], ['ARu', 'TRR', 'roof'],
];

// suspension: hub, the body node the spring top sits on, stiffness N/m, damping N s/m
export const SPRINGS = [
  ['HFL', 'ALu', 36000, 3000], ['HFR', 'ARu', 36000, 3000],
  ['HRL', 'BLu', 32000, 3000], ['HRR', 'BRu', 32000, 3000],
];
export const SUSPENSION = { bump: 0.13, droop: 0.13 };

// wheels: hub, steers, driven, radius, grip (the rear grips a little more: the truck understeers)
export const WHEELS = [
  ['HFL', 1, 1, WHEEL_R, 1], ['HFR', 1, 1, WHEEL_R, 1], ['HRL', 0, 1, WHEEL_R, 1.1], ['HRR', 0, 1, WHEEL_R, 1.1],
];

export const ENGINE = {
  peakForce: 12500, // N at the wheels in first gear at the torque peak (all driven wheels together)
  idle: 760,
  redline: 6000,
  stall: 2300,
  gears: [4.03, 2.36, 1.53, 1.15, 0.85, 0.67],
  reverse: 3.2,
  final: 3.73,
  brakeForce: 19000, // N, all wheels
};

/** Flatten into index lists for the game data file. */
export function buildVehicle() {
  const index = new Map(NODES.map((n, i) => [n[0], i]));
  const N = (name) => {
    if (!index.has(name)) throw new Error(`unknown node ${name}`);
    return index.get(name);
  };
  const nodes = NODES.map(([name, x, y, z, m]) => ({ name, x, y, z, m }));
  const beams = BEAMS.map(([a, b, t]) => {
    const A = nodes[N(a)];
    const B = nodes[N(b)];
    const len = Math.hypot(B.x - A.x, B.y - A.y, B.z - A.z);
    return { a: N(a), b: N(b), len, ...BEAM_TYPES[t], type: t };
  });
  const seen = new Set();
  for (const b of beams) {
    const k = [b.a, b.b].sort().join('-');
    if (seen.has(k)) throw new Error(`duplicate beam ${NODES[b.a][0]}-${NODES[b.b][0]}`);
    seen.add(k);
  }
  // the static load on each axle sets each spring's preload, so the truck sits at its design height
  const all = nodes.reduce((a, n) => a + n.m, 0);
  const comY = nodes.reduce((a, n) => a + n.m * n.y, 0) / all;
  const frontShare = (comY - RHY) / (FHY - RHY);
  const springs = SPRINGS.map(([h, b, k, d]) => {
    const H = nodes[N(h)];
    const front = H.y > 0;
    const sprung = (all * (front ? frontShare : 1 - frontShare)) / 2 - H.m;
    return { a: N(h), b: N(b), k, d, preload: (sprung * 9.81) / k + 0.03, ...SUSPENSION };
  });
  const wheels = WHEELS.map(([h, steer, drive, r, grip]) => ({ node: N(h), steer, drive, r, grip }));
  // Rigid mode only weighs the matched nodes: hand the other body nodes' mass to them so the total
  // mass and the centre of mass stay the same (least squares change from their own masses).
  const body = nodes.slice(0, BODY_NODES);
  const M = body.reduce((a, n) => a + n.m, 0);
  const com = ['x', 'y', 'z'].map((k) => body.reduce((a, n) => a + n.m * n[k], 0) / M);
  const matched = nodes.slice(0, MATCHED_NODES);
  const m0 = matched.map((n) => n.m);
  const Cm = [m0.map(() => 1), ...['x', 'y', 'z'].map((k) => matched.map((n) => n[k]))];
  const dv = [M, M * com[0], M * com[1], M * com[2]];
  const CCt = Cm.map((ri) => Cm.map((rj) => ri.reduce((a, v, k) => a + v * rj[k], 0)));
  const rhs = dv.map((v, i) => v - Cm[i].reduce((a, c, k) => a + c * m0[k], 0));
  const lam = solve(CCt, rhs);
  const rigidMass = m0.map((m, k) => m + Cm.reduce((a, row, i) => a + row[k] * lam[i], 0));
  if (rigidMass.some((m) => m <= 0)) throw new Error(`rigid masses must be positive: ${rigidMass}`);
  // parts: their nodes come after the hubs
  const partNodes = PART_NODES.map(([name, x, y, z]) => ({ name, x, y, z }));
  const withParts = [...nodes, ...partNodes];
  const P = (name) => {
    const i = withParts.findIndex((n) => n.name === name);
    if (i < 0) throw new Error(`unknown node ${name}`);
    return i;
  };
  const partLinks = PART_LINKS.map(([a, b, kind, len]) => {
    const A = withParts[P(a)], B = withParts[P(b)];
    const rest = kind === 'latch' ? 0 : len ?? Math.hypot(A.x - B.x, A.y - B.y, A.z - B.z);
    return { a: P(a), b: P(b), kind, len: +rest.toFixed(4) };
  });
  return { nodes, beams, springs, wheels, engine: ENGINE, bodyNodes: BODY_NODES, matchedNodes: MATCHED_NODES, rigidMass, com, frontShare, partNodes, partLinks };
}

function solve(A, b) {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}
