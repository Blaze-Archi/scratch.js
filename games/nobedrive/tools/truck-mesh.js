// The truck's visual mesh: low-poly triangles in the colours of the Nobe pickup costume, separate
// from the physics mesh. Every vertex is pinned to the physics nodes around it (affine weights of up
// to four nodes), so the panels follow the node-beam body when it bends, dents and twists.
//
// Car space: x = right, y = forward, z = up (metres). Faces are listed in the order they are drawn;
// with back faces culled, that fixed order is right from every usual camera angle:
//   underside, bed inside, lower body (sides, front, tailgate), windshield, hood, rest of the cab.
// The wheels go in between (game code): wheels seen from behind or ahead before the body, wheels
// seen from the side after the body and its dark wheel arches.
import { C, HALF_W, CAB_W, ROOF_W } from './car.js';

const W = HALF_W;
const [FY, BOT] = C(269.35, 70.69); // front end, body bottom
const [, BELT] = C(269.31, 41.71); // beltline
const [AY] = C(219.15, 41.3); // windshield base
const [RY, RBOT] = C(2.5, 70.25); // tail
const [TFY, ROOF] = C(182.35, 2.57); // roof front
const [TRY] = C(116.79, 2.5); // roof rear = cab back
const [PILLAR, PILLAR_TOP] = C(195.35, 16.2); // the windshield pillar line on the cab side
const [LAMP_Y, LAMP_BOT] = C(252.27, 57.88); // headlamp: from LAMP_Y to the front, LAMP_BOT up to the beltline
const [TAIL_Y] = C(17.44, 41); // tail lamp: from the tail to TAIL_Y
const BED_FLOOR = 0.8;
const BED_IN = W - 0.1; // inner face of the bed walls
const BED_BACK = RY + 0.1; // inner face of the tailgate

// wheel arches on the side: rear foot, top rear, top front, front foot (costume points)
const FRONT_ARCH = [C(195.36, 70.58), C(204.76, 52.26), C(232.3, 52.4), C(242.58, 70.65)];
const REAR_ARCH = [C(51.3, 70.48), C(62.68, 53.47), C(85.36, 53.58), C(97.7, 70.56)];

// ------------------------------------------------------------------ materials
// set: costume set (white, pastel, vivid), hue: colour effect (0-200 = once round the wheel),
// bright: brightness effect (-100..100), shade: how much the sun changes it, rgb: pen colour
// (outlines, lamps, tiny triangles)
export const MATERIALS = {
  body: { set: 'white', hue: 0, bright: -72, shade: 12, rgb: '#464646' },
  bodyDark: { set: 'white', hue: 0, bright: -82, shade: 6, rgb: '#2e2e2e' },
  bed: { set: 'white', hue: 0, bright: -66, shade: 12, rgb: '#575757' },
  under: { set: 'white', hue: 0, bright: -88, shade: 0, rgb: '#1e1e1e' },
  well: { set: 'white', hue: 0, bright: -92, shade: 0, rgb: '#141414' },
  glass: { set: 'pastel', hue: 114, bright: -36, shade: 10, rgb: '#5e8296' },
};

// ------------------------------------------------------------------ vertices
const V = {};
function v(name, x, y, z) {
  V[name] = [+x.toFixed(4), +y.toFixed(4), +z.toFixed(4)];
}
for (const [s, k] of [['L', -1], ['R', 1]]) {
  // lower body box
  v(`fb${s}`, k * W, FY, BOT);
  v(`ft${s}`, k * W, FY, BELT);
  v(`rb${s}`, k * W, RY, RBOT);
  v(`rt${s}`, k * W, RY, BELT);
  v(`wb${s}`, k * W, AY, BELT); // body side at the windshield base
  v(`cb${s}`, k * W, TRY, BELT); // body side at the cab back
  // cab
  v(`kw${s}`, k * CAB_W, AY, BELT); // windshield base
  v(`kf${s}`, k * ROOF_W, TFY, ROOF); // roof front
  v(`kr${s}`, k * ROOF_W, TRY, ROOF); // roof rear
  v(`kc${s}`, k * CAB_W, TRY, BELT); // cab back at the beltline
  // bed inside
  v(`bf${s}`, k * BED_IN, TRY - 0.02, BED_FLOOR);
  v(`bg${s}`, k * BED_IN, BED_BACK, BED_FLOOR);
  v(`bi${s}`, k * BED_IN, TRY - 0.02, BELT);
  v(`bj${s}`, k * BED_IN, BED_BACK, BELT);
  // wheel arches (just outside the side so they sit on it)
  FRONT_ARCH.forEach(([y, z], i) => v(`af${i}${s}`, k * (W + 0.002), y, z));
  REAR_ARCH.forEach(([y, z], i) => v(`ar${i}${s}`, k * (W + 0.002), y, z));
}

// ------------------------------------------------------------------ faces (in draw order)
// Each quad is [a, b, c, d] counter-clockwise seen from outside; group: when it is drawn.
// out: roughly which way the face looks (the generator winds each quad to match)
export const QUADS = [
  // underside
  { q: ['fbL', 'rbL', 'rbR', 'fbR'], mat: 'under', group: 'under', out: [0, 0, -1] },
  // bed inside: floor, the walls' inner faces, the tailgate's inner face, the cab's back below the window
  { q: ['bfL', 'bfR', 'bgR', 'bgL'], mat: 'bed', group: 'bed', out: [0, 0, 1] },
  { q: ['bfL', 'bgL', 'bjL', 'biL'], mat: 'bed', group: 'bed', out: [1, 0, 0] },
  { q: ['bfR', 'biR', 'bjR', 'bgR'], mat: 'bed', group: 'bed', out: [-1, 0, 0] },
  { q: ['bgL', 'bgR', 'bjR', 'bjL'], mat: 'bed', group: 'bed', out: [0, 1, 0] },
  { q: ['bfR', 'bfL', 'biL', 'biR'], mat: 'body', group: 'bed', out: [0, -1, 0] },
  // lower body
  { q: ['fbL', 'ftL', 'rtL', 'rbL'], mat: 'body', group: 'side', side: 'L', out: [-1, 0, 0] },
  { q: ['fbR', 'rbR', 'rtR', 'ftR'], mat: 'body', group: 'side', side: 'R', out: [1, 0, 0] },
  { q: ['fbL', 'fbR', 'ftR', 'ftL'], mat: 'body', group: 'body', out: [0, 1, 0] },
  { q: ['rbR', 'rbL', 'rtL', 'rtR'], mat: 'body', group: 'body', out: [0, -1, 0] },
  // wheel arches (drawn over the sides when the side wheels are drawn after the body)
  { q: ['af0L', 'af1L', 'af2L', 'af3L'], mat: 'well', group: 'arch', side: 'L', out: [-1, 0, 0] },
  { q: ['ar0L', 'ar1L', 'ar2L', 'ar3L'], mat: 'well', group: 'arch', side: 'L', out: [-1, 0, 0] },
  { q: ['af3R', 'af2R', 'af1R', 'af0R'], mat: 'well', group: 'arch', side: 'R', out: [1, 0, 0] },
  { q: ['ar3R', 'ar2R', 'ar1R', 'ar0R'], mat: 'well', group: 'arch', side: 'R', out: [1, 0, 0] },
  // cab: windshield, then the hood (it can hide the windshield's foot), then the rest
  { q: ['kwL', 'kwR', 'kfR', 'kfL'], mat: 'glass', group: 'cab', out: [0, 1, 1] },
  { q: ['ftL', 'ftR', 'wbR', 'wbL'], mat: 'body', group: 'cab', out: [0, 0, 1] },
  { q: ['kfL', 'kfR', 'krR', 'krL'], mat: 'body', group: 'cab', out: [0, 0, 1] },
  { q: ['krR', 'krL', 'kcL', 'kcR'], mat: 'glass', group: 'cab', out: [0, -1, 0] },
  { q: ['kcL', 'krL', 'kfL', 'kwL'], mat: 'glass', group: 'cab', out: [-1, 0, 0] },
  { q: ['kcR', 'kwR', 'kfR', 'krR'], mat: 'glass', group: 'cab', out: [1, 0, 0] },
];

// ------------------------------------------------------------------ black outlines (costume: 5 px)
// Polylines of vertex names. Each segment is drawn when a face it borders faces the camera: the
// faces are given as the quads' indices in QUADS (any of them visible -> drawn).
const q = (a, b, c, d) => QUADS.findIndex((f) => f.q.join() === [a, b, c, d].join());
const SIDE_L = q('fbL', 'ftL', 'rtL', 'rbL');
const SIDE_R = q('fbR', 'rbR', 'rtR', 'ftR');
const FRONT = q('fbL', 'fbR', 'ftR', 'ftL');
const REAR = q('rbR', 'rbL', 'rtL', 'rtR');
const HOOD = q('ftL', 'ftR', 'wbR', 'wbL');
const WIND = q('kwL', 'kwR', 'kfR', 'kfL');
const ROOFQ = q('kfL', 'kfR', 'krR', 'krL');
const BACKW = q('krR', 'krL', 'kcL', 'kcR');
const CAB_L = q('kcL', 'krL', 'kfL', 'kwL');
const CAB_R = q('kcR', 'kwR', 'kfR', 'krR');
const UNDER = q('fbL', 'rbL', 'rbR', 'fbR');
const BED = q('bfL', 'bfR', 'bgR', 'bgL');
export const OUTLINES = [
  // side silhouettes and beltlines
  { p: ['ftL', 'fbL', 'rbL', 'rtL', 'ftL'], faces: [SIDE_L, UNDER, FRONT, REAR] },
  { p: ['ftR', 'fbR', 'rbR', 'rtR', 'ftR'], faces: [SIDE_R, UNDER, FRONT, REAR] },
  // front and tailgate cross edges
  { p: ['fbL', 'fbR'], faces: [FRONT, UNDER] },
  { p: ['ftL', 'ftR'], faces: [FRONT, HOOD] },
  { p: ['rbL', 'rbR'], faces: [REAR, UNDER] },
  { p: ['rtL', 'rtR'], faces: [REAR, BED] },
  // arches
  { p: ['af0L', 'af1L', 'af2L', 'af3L'], faces: [SIDE_L], detail: true },
  { p: ['ar0L', 'ar1L', 'ar2L', 'ar3L'], faces: [SIDE_L], detail: true },
  { p: ['af0R', 'af1R', 'af2R', 'af3R'], faces: [SIDE_R], detail: true },
  { p: ['ar0R', 'ar1R', 'ar2R', 'ar3R'], faces: [SIDE_R], detail: true },
  // cab: windshield base, frame, roof edges, back
  { p: ['kwL', 'kwR'], faces: [WIND, HOOD] },
  { p: ['kwL', 'kfL', 'krL', 'kcL'], faces: [CAB_L, WIND, ROOFQ, BACKW] },
  { p: ['kwR', 'kfR', 'krR', 'kcR'], faces: [CAB_R, WIND, ROOFQ, BACKW] },
  { p: ['kfL', 'kfR'], faces: [WIND, ROOFQ] },
  { p: ['krL', 'krR'], faces: [ROOFQ, BACKW] },
  { p: ['kcL', 'kcR'], faces: [BACKW, BED] },
  // bed rims (inside edges)
  { p: ['biL', 'bjL', 'bjR', 'biR'], faces: [BED], detail: true },
];

// the windshield pillar painted on each cab side (costume: the line at x = 195.35)
const pillarAt = (s, k) => {
  const t = (PILLAR - AY) / (TFY - AY); // along the windshield edge
  v(`pt${s}`, k * (CAB_W + (ROOF_W - CAB_W) * t), PILLAR, PILLAR_TOP);
  v(`pb${s}`, k * CAB_W, PILLAR, BELT);
};
pillarAt('L', -1);
pillarAt('R', 1);
OUTLINES.push({ p: ['ptL', 'pbL'], faces: [CAB_L], detail: true }, { p: ['ptR', 'pbR'], faces: [CAB_R], detail: true });

// ------------------------------------------------------------------ lamps and trim: fat pen strokes
// from, to: car-space points; width in metres; faces: drawn when one of these faces the camera
for (const [s, k] of [['L', -1], ['R', 1]]) {
  const x = k * (W + 0.004);
  // headlamp and orange front on the side (front 0.34 m) and on the front face corners
  v(`hl0${s}`, x, LAMP_Y + 0.07, (LAMP_BOT + BELT) / 2);
  v(`hl1${s}`, x, FY - 0.07, (LAMP_BOT + BELT) / 2);
  v(`or0${s}`, x, LAMP_Y + 0.07, (LAMP_BOT + BOT) / 2);
  v(`or1${s}`, x, FY - 0.07, (LAMP_BOT + BOT) / 2);
  v(`hf0${s}`, k * (W - 0.08), FY + 0.004, (LAMP_BOT + BELT) / 2);
  v(`hf1${s}`, k * (W - 0.45), FY + 0.004, (LAMP_BOT + BELT) / 2);
  // tail lamp: the rear 0.3 m of the side, and the tailgate's corners
  v(`tl0${s}`, x, RY + 0.08, BELT - 0.08);
  v(`tl1${s}`, x, RY + 0.08, RBOT + 0.08);
  v(`tr0${s}`, k * (W - 0.12), RY - 0.004, BELT - 0.08);
  v(`tr1${s}`, k * (W - 0.12), RY - 0.004, RBOT + 0.08);
}
v('orF0', -W + 0.06, FY + 0.004, (LAMP_BOT + BOT) / 2);
v('orF1', W - 0.06, FY + 0.004, (LAMP_BOT + BOT) / 2);
export const LAMPS = [
  { p: ['hl0L', 'hl1L'], w: BELT - LAMP_BOT - 0.04, rgb: '#bdbdbd', faces: [SIDE_L] },
  { p: ['hl0R', 'hl1R'], w: BELT - LAMP_BOT - 0.04, rgb: '#bdbdbd', faces: [SIDE_R] },
  { p: ['or0L', 'or1L'], w: LAMP_BOT - BOT - 0.04, rgb: '#d58600', faces: [SIDE_L] },
  { p: ['or0R', 'or1R'], w: LAMP_BOT - BOT - 0.04, rgb: '#d58600', faces: [SIDE_R] },
  { p: ['orF0', 'orF1'], w: LAMP_BOT - BOT - 0.04, rgb: '#d58600', faces: [FRONT] },
  { p: ['hf0L', 'hf1L'], w: BELT - LAMP_BOT - 0.04, rgb: '#e4e2d2', faces: [FRONT] },
  { p: ['hf0R', 'hf1R'], w: BELT - LAMP_BOT - 0.04, rgb: '#e4e2d2', faces: [FRONT] },
  { p: ['tl0L', 'tl1L'], w: TAIL_Y - RY - 0.06, rgb: '#b70000', faces: [SIDE_L] },
  { p: ['tl0R', 'tl1R'], w: TAIL_Y - RY - 0.06, rgb: '#b70000', faces: [SIDE_R] },
  { p: ['tr0L', 'tr1L'], w: 0.16, rgb: '#b70000', faces: [REAR] },
  { p: ['tr0R', 'tr1R'], w: 0.16, rgb: '#b70000', faces: [REAR] },
];
// the lamps' black edges (costume: front lamp edge, lamp / bumper split, tail lamp edge)
for (const [s, side] of [['L', SIDE_L], ['R', SIDE_R]]) {
  const k = s === 'L' ? -1 : 1;
  v(`le0${s}`, k * (W + 0.004), LAMP_Y, BELT);
  v(`le1${s}`, k * (W + 0.004), LAMP_Y, BOT);
  v(`ls0${s}`, k * (W + 0.004), LAMP_Y, LAMP_BOT);
  v(`ls1${s}`, k * (W + 0.004), FY, LAMP_BOT);
  v(`te0${s}`, k * (W + 0.004), TAIL_Y, BELT);
  v(`te1${s}`, k * (W + 0.004), TAIL_Y, RBOT);
  OUTLINES.push({ p: [`le0${s}`, `le1${s}`], faces: [side], detail: true });
}

export const VERTS = V;
export const SIDE_FACES = { L: SIDE_L, R: SIDE_R };
