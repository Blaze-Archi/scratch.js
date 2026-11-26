// The truck's visual mesh: low-poly triangles in the colours of the Nobe pickup costume, separate
// from the physics mesh. Every vertex is pinned to the physics nodes around it (affine weights of up
// to four nodes), so the panels follow the node-beam body when it bends, dents and twists.
//
// Car space: x = right, y = forward, z = up (metres). Faces are listed in the order they are drawn;
// with back faces culled, that fixed order is right from every usual camera angle:
//   underside, bed inside, lower body (sides, front, tailgate, each followed by its lamps), dark
//   wheel arches, windshield, hood, rest of the cab.
// The wheels go in between (game code): wheels seen from behind or ahead before the body, wheels
// seen from the side after the body and its dark wheel arches.
// Black outlines are edges, each drawn right after the last visible face next to it, so the faces
// drawn later hide it where they should.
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
  // lamps (no shading: they glow a little)
  lampGrey: { set: 'white', hue: 0, bright: -26, shade: 0, rgb: '#bdbdbd' },
  lampWhite: { set: 'white', hue: 0, bright: -11, shade: 0, rgb: '#e4e4e4' },
  lampOrange: { set: 'vivid', hue: 21, bright: -16, shade: 0, rgb: '#d58c0e' },
  lampRed: { set: 'vivid', hue: 0, bright: -28, shade: 0, rgb: '#b80000' },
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

// ------------------------------------------------------------------ lamps: thin panels just outside the body
// The costume's lamps, as rectangles inset from the panel edges by half an outline width so the black
// outlines drawn next to them keep their full width.
const E = 0.045;
for (const [s, k] of [['L', -1], ['R', 1]]) {
  const x = k * (W + 0.004);
  // side: headlamp over the orange lower front, from the lamp edge to the front
  v(`hs0${s}`, x, LAMP_Y, BELT - E);
  v(`hs1${s}`, x, FY - E, BELT - E);
  v(`hs2${s}`, x, FY - E, LAMP_BOT);
  v(`hs3${s}`, x, LAMP_Y, LAMP_BOT);
  v(`hs4${s}`, x, FY - E, BOT + E);
  v(`hs5${s}`, x, LAMP_Y, BOT + E);
  // side: tail lamp, from the tail to the lamp edge
  v(`ts0${s}`, x, RY + E, BELT - E);
  v(`ts1${s}`, x, TAIL_Y, BELT - E);
  v(`ts2${s}`, x, TAIL_Y, RBOT + E);
  v(`ts3${s}`, x, RY + E, RBOT + E);
  // front: headlamp at each corner
  const fy = FY + 0.004;
  v(`hf0${s}`, k * (W - E), fy, BELT - E);
  v(`hf1${s}`, k * (W - 0.45), fy, BELT - E);
  v(`hf2${s}`, k * (W - 0.45), fy, LAMP_BOT + 0.03);
  v(`hf3${s}`, k * (W - E), fy, LAMP_BOT + 0.03);
  // tailgate: tail lamp at each corner
  const ry = RY - 0.004;
  v(`tg0${s}`, k * (W - E), ry, BELT - E);
  v(`tg1${s}`, k * (W - 0.22), ry, BELT - E);
  v(`tg2${s}`, k * (W - 0.22), ry, RBOT + E);
  v(`tg3${s}`, k * (W - E), ry, RBOT + E);
  // the black lines of the costume: lamp edge, tail lamp edge
  v(`le0${s}`, x, LAMP_Y, BELT);
  v(`le1${s}`, x, LAMP_Y, BOT);
  v(`te0${s}`, x, TAIL_Y, BELT);
  v(`te1${s}`, x, TAIL_Y, RBOT);
}
// front: the orange strip across the bottom
v('of0', -(W - E), FY + 0.004, LAMP_BOT - 0.03);
v('of1', W - E, FY + 0.004, LAMP_BOT - 0.03);
v('of2', W - E, FY + 0.004, BOT + E);
v('of3', -(W - E), FY + 0.004, BOT + E);

// the windshield pillar painted on each cab side (costume: the line at x = 195.35)
for (const [s, k] of [['L', -1], ['R', 1]]) {
  const t = (PILLAR - AY) / (TFY - AY); // along the windshield edge
  v(`pt${s}`, k * (CAB_W + (ROOF_W - CAB_W) * t), PILLAR, PILLAR_TOP);
  v(`pb${s}`, k * CAB_W, PILLAR, BELT);
}

// ------------------------------------------------------------------ faces (in draw order)
// Each quad is four vertex names round its edge; out: roughly which way the face looks (the
// generator winds each quad counter-clockwise seen from outside); group: when it is drawn.
const sideFaces = (s, k) => [
  { id: `side${s}`, q: [`fb${s}`, `ft${s}`, `rt${s}`, `rb${s}`], mat: 'body', group: 'side', out: [k, 0, 0] },
  { id: `headSide${s}`, q: [`hs0${s}`, `hs1${s}`, `hs2${s}`, `hs3${s}`], mat: 'lampGrey', group: 'side', out: [k, 0, 0] },
  { id: `orangeSide${s}`, q: [`hs3${s}`, `hs2${s}`, `hs4${s}`, `hs5${s}`], mat: 'lampOrange', group: 'side', out: [k, 0, 0] },
  { id: `tailSide${s}`, q: [`ts0${s}`, `ts1${s}`, `ts2${s}`, `ts3${s}`], mat: 'lampRed', group: 'side', out: [k, 0, 0] },
];
export const QUADS = [
  // underside
  { id: 'under', q: ['fbL', 'rbL', 'rbR', 'fbR'], mat: 'under', group: 'under', out: [0, 0, -1] },
  // bed inside: floor, the walls' inner faces, the tailgate's inner face, the cab's back below the window
  { id: 'bedFloor', q: ['bfL', 'bfR', 'bgR', 'bgL'], mat: 'bed', group: 'bed', out: [0, 0, 1] },
  { id: 'bedWallL', q: ['bfL', 'bgL', 'bjL', 'biL'], mat: 'bed', group: 'bed', out: [1, 0, 0] },
  { id: 'bedWallR', q: ['bfR', 'biR', 'bjR', 'bgR'], mat: 'bed', group: 'bed', out: [-1, 0, 0] },
  { id: 'gateIn', q: ['bgL', 'bgR', 'bjR', 'bjL'], mat: 'bed', group: 'bed', out: [0, 1, 0] },
  { id: 'cabBackLow', q: ['bfR', 'bfL', 'biL', 'biR'], mat: 'body', group: 'bed', out: [0, -1, 0] },
  // lower body, each panel followed by its lamps
  ...sideFaces('L', -1),
  ...sideFaces('R', 1),
  { id: 'front', q: ['fbL', 'fbR', 'ftR', 'ftL'], mat: 'body', group: 'body', out: [0, 1, 0] },
  { id: 'headFrontL', q: ['hf0L', 'hf1L', 'hf2L', 'hf3L'], mat: 'lampWhite', group: 'body', out: [0, 1, 0] },
  { id: 'headFrontR', q: ['hf0R', 'hf1R', 'hf2R', 'hf3R'], mat: 'lampWhite', group: 'body', out: [0, 1, 0] },
  { id: 'orangeFront', q: ['of0', 'of1', 'of2', 'of3'], mat: 'lampOrange', group: 'body', out: [0, 1, 0] },
  { id: 'rear', q: ['rbR', 'rbL', 'rtL', 'rtR'], mat: 'body', group: 'body', out: [0, -1, 0] },
  { id: 'tailGateL', q: ['tg0L', 'tg1L', 'tg2L', 'tg3L'], mat: 'lampRed', group: 'body', out: [0, -1, 0] },
  { id: 'tailGateR', q: ['tg0R', 'tg1R', 'tg2R', 'tg3R'], mat: 'lampRed', group: 'body', out: [0, -1, 0] },
  // dark wheel arches, just outside the sides
  { id: 'archFL', q: ['af0L', 'af1L', 'af2L', 'af3L'], mat: 'well', group: 'arch', out: [-1, 0, 0] },
  { id: 'archRL', q: ['ar0L', 'ar1L', 'ar2L', 'ar3L'], mat: 'well', group: 'arch', out: [-1, 0, 0] },
  { id: 'archFR', q: ['af3R', 'af2R', 'af1R', 'af0R'], mat: 'well', group: 'arch', out: [1, 0, 0] },
  { id: 'archRR', q: ['ar3R', 'ar2R', 'ar1R', 'ar0R'], mat: 'well', group: 'arch', out: [1, 0, 0] },
  // cab: windshield, then the hood (it can hide the windshield's foot), then the rest
  { id: 'wind', q: ['kwL', 'kwR', 'kfR', 'kfL'], mat: 'glass', group: 'cab', out: [0, 1, 1] },
  { id: 'hood', q: ['ftL', 'ftR', 'wbR', 'wbL'], mat: 'body', group: 'cab', out: [0, 0, 1] },
  { id: 'roof', q: ['kfL', 'kfR', 'krR', 'krL'], mat: 'body', group: 'cab', out: [0, 0, 1] },
  { id: 'backWindow', q: ['krR', 'krL', 'kcL', 'kcR'], mat: 'glass', group: 'cab', out: [0, -1, 0] },
  { id: 'cabL', q: ['kcL', 'krL', 'kfL', 'kwL'], mat: 'glass', group: 'cab', out: [-1, 0, 0] },
  { id: 'cabR', q: ['kcR', 'kwR', 'kfR', 'krR'], mat: 'glass', group: 'cab', out: [1, 0, 0] },
];

// ------------------------------------------------------------------ black outlines (costume: 5 px)
// Each is a polyline of vertex names with the faces next to it (one or two, by id). It is drawn
// right after the last of those faces that the camera sees; with none in view it is not drawn.
// detail: left out at the lowest quality.
export const OUTLINES = [];
const line = (p, faces, detail = false) => OUTLINES.push({ p, faces, detail });
for (const s of ['L', 'R']) {
  const side = `side${s}`;
  // the side panel's edges: front, bottom, tail, and the beltline (beside the hood, the cab and the bed)
  line([`ft${s}`, `fb${s}`], [side, 'front']);
  line([`fb${s}`, `rb${s}`], [side, 'under']);
  line([`rb${s}`, `rt${s}`], [side, 'rear']);
  line([`ft${s}`, `wb${s}`], [side, 'hood']);
  line([`wb${s}`, `cb${s}`], [side]);
  line([`cb${s}`, `rt${s}`], [side, `bedWall${s}`]);
  // lamp edges and the headlamp / orange split
  line([`le0${s}`, `le1${s}`], [side, `headSide${s}`, `orangeSide${s}`], true);
  line([`hs3${s}`, `hs2${s}`], [`headSide${s}`, `orangeSide${s}`], true);
  line([`te0${s}`, `te1${s}`], [side, `tailSide${s}`], true);
  // wheel arches
  line([`af0${s}`, `af1${s}`, `af2${s}`, `af3${s}`], [`archF${s}`], true);
  line([`ar0${s}`, `ar1${s}`, `ar2${s}`, `ar3${s}`], [`archR${s}`], true);
  // cab side window: windshield pillar, roof, back pillar, sill; the painted pillar line
  line([`kw${s}`, `kf${s}`], [`cab${s}`, 'wind']);
  line([`kf${s}`, `kr${s}`], [`cab${s}`, 'roof']);
  line([`kr${s}`, `kc${s}`], [`cab${s}`, 'backWindow']);
  line([`kc${s}`, `kw${s}`], [`cab${s}`]);
  line([`pt${s}`, `pb${s}`], [`cab${s}`], true);
  // bed rim
  line([`bi${s}`, `bj${s}`], [`bedWall${s}`], true);
}
// across the truck
line(['fbL', 'fbR'], ['front', 'under']);
line(['ftL', 'ftR'], ['front', 'hood']);
line(['rbL', 'rbR'], ['rear', 'under']);
line(['rtL', 'rtR'], ['rear', 'gateIn']);
line(['kwL', 'kwR'], ['wind', 'hood']);
line(['kfL', 'kfR'], ['wind', 'roof']);
line(['krL', 'krR'], ['roof', 'backWindow']);
line(['kcL', 'kcR'], ['backWindow', 'cabBackLow']);
line(['bjL', 'bjR'], ['gateIn'], true);

export const VERTS = V;
