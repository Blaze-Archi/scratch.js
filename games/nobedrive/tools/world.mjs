// The two Nobe Drive maps. Both are 940 m squares in the same frame: x = east, y = north, z = up
// (metres), on flat ground (z = 0); everything that sticks up is a convex solid, so the physics can
// treat it as a set of planes.
//
//   1 GRIDMAP  a test ground on grid-lined concrete: a jump park, a crash runway, an off-road yard,
//              a drag strip, a skid pad, a slalom and a banked turn
//   2 CITY     a street grid round a roundabout: glass towers downtown, apartments and shops, houses
//              in the suburbs, a park with a pond, a stadium, an industrial yard and a construction
//              site, parked cars, street lamps, traffic lights and street furniture you can knock over
//
// Output (buildMap(id)):
//   flats:  flat ground patches drawn first, in this order (roads, blocks, lawns, ...)
//   lines:  painted lines (pen strokes); det = 1: only drawn up close
//   solids: convex polyhedra: vertices, faces (counter-clockwise from outside, with a material and
//           `deco`: pen lines drawn on the face, such as windows), physics planes (the bottom face is
//           left out: the ground does that job); `key`: the half axes of a building's footprint,
//           used to sort it by its far end rather than its centre
//   props:  billboards (trees, lamps, traffic lights, cones ...); some can be knocked over
//   spawns: places to start from

export const LIMIT = 470; // the edge of both maps (walls)
export const MAP_NAMES = ['GRIDMAP', 'CITY'];

// ------------------------------------------------------------------ materials
// A material is a triangle costume set (white, pastel or vivid), a colour effect and a brightness
// effect. Colours are given as hex; the closest effect settings are searched for (with the formulas
// of Scratch's shader) and `rgb` is what comes out, for the minimap and the pen.
const SET_RGB = { white: [1, 1, 1], pastel: [1, 0.62, 0.62], vivid: [1, 0.22, 0.22] };
function rgb2hsv([r, g, b]) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d > 0) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h / 6 + 1) % 1, mx === 0 ? 0 : d / mx, mx];
}
function hsv2rgb([h, s, v]) {
  const i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][((i % 6) + 6) % 6];
}
/** The colour (0-255 each) a costume of `set` shows with colour effect `hue` and brightness `bright`. */
export function effectRgb(set, hue, bright) {
  let c = SET_RGB[set];
  if (hue) {
    let hsv = rgb2hsv(c);
    if (hsv[2] < 0.055) hsv = [0, 1, 0.055];
    else if (hsv[1] < 0.09) hsv = [0, 0.09, hsv[2]];
    hsv[0] = (hsv[0] + hue / 200) % 1;
    c = hsv2rgb(hsv);
  }
  return c.map((v) => Math.round(Math.min(1, Math.max(0, v + bright / 100)) * 255));
}
export const hexOf = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const parseHex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function solveMat(hex) {
  const t = parseHex(hex);
  let best = null;
  for (const set of Object.keys(SET_RGB)) {
    for (let hue = 0; hue < 200; hue += set === 'white' ? 200 : 1) {
      for (let bright = -100; bright <= 100; bright++) {
        const c = effectRgb(set, hue, bright);
        const d = 2 * (c[0] - t[0]) ** 2 + 4 * (c[1] - t[1]) ** 2 + 3 * (c[2] - t[2]) ** 2;
        if (!best || d < best.d) best = { d, set, hue, bright, rgb: hexOf(c) };
      }
    }
  }
  return { set: best.set, hue: best.hue, bright: best.bright, rgb: best.rgb };
}
export const MATS = {};
/** Material for a hex colour (registered on first use). */
export function mat(hex) {
  const k = hex.toLowerCase();
  if (!MATS[k]) MATS[k] = solveMat(k);
  return k;
}

// ------------------------------------------------------------------ billboard props
// h: height (m); hit: radius (m) at which the truck knocks it over (0: never); far: draw distance;
// drag: share of the truck's speed it keeps after knocking one over
export const PROPS = {
  tree: { h: 10, hit: 0, far: 125 },
  pine: { h: 12, hit: 0, far: 125 },
  street: { h: 7, hit: 0, far: 115 },
  palm: { h: 9, hit: 0, far: 120 },
  bush: { h: 1.7, hit: 0, far: 60 },
  lamp: { h: 7.6, hit: 0.3, far: 110, drag: 0.94 },
  signal: { h: 5.6, hit: 0.3, far: 100, drag: 0.93 },
  sign: { h: 2.9, hit: 0.25, far: 70, drag: 0.98 },
  hydrant: { h: 0.9, hit: 0.3, far: 45, drag: 0.96 },
  bin: { h: 1.15, hit: 0.4, far: 45, drag: 0.98 },
  cone: { h: 0.75, hit: 0.3, far: 55, drag: 0.995 },
  barrier: { h: 1.15, hit: 1.0, far: 60, drag: 0.97 },
  flood: { h: 26, hit: 0, far: 160 },
  board_jumps: { h: 5, hit: 0, far: 140 },
  board_crash: { h: 5, hit: 0, far: 140 },
  board_offroad: { h: 5, hit: 0, far: 140 },
  board_handling: { h: 5, hit: 0, far: 140 },
  board_drag: { h: 5, hit: 0, far: 140 },
};

// ------------------------------------------------------------------ the map being built
let F = []; // flats
let L = []; // lines
let S = []; // solids
let P = []; // props
let SP = []; // spawns

const rad = (d) => (d * Math.PI) / 180;
const r2 = (v) => Math.round(v * 100) / 100;
let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const between = (a, b) => a + rnd() * (b - a);

// ------------------------------------------------------------------ builders
function flat(points, m) {
  F.push({ p: points.map(([x, y]) => [r2(x), r2(y), 0.02]), mat: mat(m) });
}
function rect(x0, y0, x1, y1, m) {
  flat([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], m);
}
function disc(cx, cy, r, n, m) {
  flat(Array.from({ length: n }, (_, i) => [cx + r * Math.cos((i * 2 * Math.PI) / n), cy + r * Math.sin((i * 2 * Math.PI) / n)]), m);
}
function line(x0, y0, x1, y1, rgb = '#f2d44a', w = 0.18, det = 0) {
  L.push({ a: [r2(x0), r2(y0), 0.04], b: [r2(x1), r2(y1), 0.04], rgb, w, det });
}
/** Painted circle in n pieces. */
function ring(cx, cy, r, n, rgb, w, det = 0) {
  for (let i = 0; i < n; i++) {
    const a = (i * 2 * Math.PI) / n, b = ((i + 1) * 2 * Math.PI) / n;
    line(cx + r * Math.cos(a), cy + r * Math.sin(a), cx + r * Math.cos(b), cy + r * Math.sin(b), rgb, w, det);
  }
}
/** Straight road (in pieces of at most `piece` metres, so the culling and the line widths work). */
function road(x0, y0, x1, y1, width = 12, m = '#5c5c5c', lineRgb = '#f2d44a', piece = 60) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const n = Math.max(1, Math.ceil(len / piece));
  const nx = (-(y1 - y0) / len) * (width / 2), ny = ((x1 - x0) / len) * (width / 2);
  for (let i = 0; i < n; i++) {
    const ax = x0 + ((x1 - x0) * i) / n, ay = y0 + ((y1 - y0) * i) / n;
    const bx = x0 + ((x1 - x0) * (i + 1)) / n, by = y0 + ((y1 - y0) * (i + 1)) / n;
    flat([[ax - nx, ay - ny], [bx - nx, by - ny], [bx + nx, by + ny], [ax + nx, ay + ny]], m);
    if (lineRgb) line(ax, ay, bx, by, lineRgb, 0.18);
  }
}

/** Local (u = right, v = forward) point around (cx, cy) turned by yaw (degrees, clockwise from north). */
function at(cx, cy, yaw, u, v) {
  const s = Math.sin(rad(yaw)), c = Math.cos(rad(yaw));
  return [cx + u * c + v * s, cy - u * s + v * c];
}

/** Convex solid from vertices and faces (each face: [vertex ids counter-clockwise from outside], colour). */
function solid(kind, verts, faces, opts = {}) {
  const V = verts.map((p) => p.map(r2));
  const Fc = faces.map(([ids, m]) => {
    const [a, b, c] = ids.map((i) => V[i]);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(...n);
    n = n.map((x) => x / l);
    return { ids, mat: mat(m), n, d: n[0] * a[0] + n[1] * a[1] + n[2] * a[2], deco: [] };
  });
  for (const f of Fc) for (const p of V) if (f.n[0] * p[0] + f.n[1] * p[1] + f.n[2] * p[2] - f.d > 0.01) throw new Error(`${kind}: not convex or wound wrongly`);
  const cx = V.reduce((s, p) => s + p[0], 0) / V.length, cy = V.reduce((s, p) => s + p[1], 0) / V.length, cz = V.reduce((s, p) => s + p[2], 0) / V.length;
  const r = Math.max(...V.map((p) => Math.hypot(p[0] - cx, p[1] - cy, p[2] - cz)));
  const o = { kind, verts: V, faces: Fc, center: [cx, cy, cz], r, ...opts };
  S.push(o);
  return o;
}

/** Box: footprint w (across) x l (along yaw), height h, standing on z0. Faces: top, back (-v), right
 * (+u), front (+v), left (-u). */
function box(cx, cy, w, l, h, yaw = 0, mats = {}, z0 = 0, opts = {}) {
  const corners = [[-w / 2, -l / 2], [w / 2, -l / 2], [w / 2, l / 2], [-w / 2, l / 2]].map(([u, v]) => at(cx, cy, yaw, u, v));
  const verts = [...corners.map(([x, y]) => [x, y, z0]), ...corners.map(([x, y]) => [x, y, z0 + h])];
  const side = mats.side || '#c2c2c2';
  return solid('box', verts, [
    [[4, 5, 6, 7], mats.top || side],
    [[0, 1, 5, 4], mats.back || side],
    [[1, 2, 6, 5], mats.right || side],
    [[2, 3, 7, 6], mats.front || side],
    [[3, 0, 4, 7], mats.left || side],
  ], { tall: h > 3, ...opts });
}
/** A building: a box sorted by its far end, with windows drawn on the faces that look out (style). */
function building(cx, cy, w, l, h, yaw, style) {
  const s = Math.sin(rad(yaw)), c = Math.cos(rad(yaw));
  return box(cx, cy, w, l, h, yaw, { side: style.wall, top: style.roof }, 0, { key: [(w / 2) * c, (-w / 2) * s, (l / 2) * s, (l / 2) * c], style, h });
}
/** Wedge rising along +v from 0 to h over length l (a jump ramp), w wide. */
function ramp(cx, cy, w, l, h, yaw = 0, m = '#f0c02a', sideM = '#c2c2c2') {
  const p = [[-w / 2, -l / 2], [w / 2, -l / 2], [w / 2, l / 2], [-w / 2, l / 2]].map(([u, v]) => at(cx, cy, yaw, u, v));
  const verts = [[...p[0], 0], [...p[1], 0], [...p[2], 0], [...p[3], 0], [...p[2], h], [...p[3], h]];
  return solid('ramp', verts, [
    [[0, 1, 4, 5], m],
    [[2, 3, 5, 4], sideM],
    [[1, 2, 4], sideM],
    [[3, 0, 5], sideM],
  ]);
}
/** Flat-topped hill (frustum): base w x l, top tw x tl (shifted dv along v), height h. */
function table(cx, cy, w, l, tw, tl, h, yaw = 0, m = '#6f8f4f', topM = m, opts = {}, dv = 0) {
  const b = [[-w / 2, -l / 2], [w / 2, -l / 2], [w / 2, l / 2], [-w / 2, l / 2]].map(([u, v]) => at(cx, cy, yaw, u, v));
  const t = [[-tw / 2, -tl / 2 + dv], [tw / 2, -tl / 2 + dv], [tw / 2, tl / 2 + dv], [-tw / 2, tl / 2 + dv]].map(([u, v]) => at(cx, cy, yaw, u, v));
  const verts = [...b.map(([x, y]) => [x, y, 0]), ...t.map(([x, y]) => [x, y, h])];
  return solid('table', verts, [
    [[4, 5, 6, 7], topM],
    [[0, 1, 5, 4], m],
    [[1, 2, 6, 5], m],
    [[2, 3, 7, 6], m],
    [[3, 0, 4, 7], m],
  ], opts);
}
/** Upright n-sided prism (a basin, a pillar, an island), radius r, from z0 to z0 + h. */
function prism(cx, cy, r, n, h, sideM, topM = sideM, z0 = 0, opts = {}) {
  const verts = [];
  for (let i = 0; i < n; i++) verts.push([cx + r * Math.cos((i * 2 * Math.PI) / n), cy + r * Math.sin((i * 2 * Math.PI) / n), z0]);
  for (let i = 0; i < n; i++) verts.push([verts[i][0], verts[i][1], z0 + h]);
  const faces = [[Array.from({ length: n }, (_, i) => n + i), topM]];
  for (let i = 0; i < n; i++) faces.push([[i, (i + 1) % n, n + ((i + 1) % n), n + i], sideM]);
  return solid('prism', verts, faces, { tall: h > 3, ...opts });
}
/** A house: walls w (across, along the street) x l, wallH high, under a gable roof rising roofH
 * (ridge along u). One convex solid. */
function house(cx, cy, w, l, wallH, roofH, yaw, wall, roofC, style) {
  const Q = (u, v, z) => [...at(cx, cy, yaw, u, v), z];
  const hw = w / 2, hl = l / 2, H = wallH, R = wallH + roofH;
  const verts = [Q(-hw, -hl, 0), Q(hw, -hl, 0), Q(hw, hl, 0), Q(-hw, hl, 0), Q(-hw, -hl, H), Q(hw, -hl, H), Q(hw, hl, H), Q(-hw, hl, H), Q(-hw, 0, R), Q(hw, 0, R)];
  const s = Math.sin(rad(yaw)), c = Math.cos(rad(yaw));
  return solid('house', verts, [
    [[0, 1, 5, 4], wall],
    [[2, 3, 7, 6], wall],
    [[1, 2, 6, 9, 5], wall],
    [[3, 0, 4, 8, 7], wall],
    [[4, 5, 9, 8], roofC],
    [[6, 7, 8, 9], roofC],
  ], { tall: true, key: [hw * c, -hw * s, hl * s, hl * c], style, h: wallH });
}
/** A parked car: body sides up to the belt, then glass sloping in to the roof. One convex solid. */
function car(cx, cy, yaw, col) {
  const Q = (u, v, z) => [...at(cx, cy, yaw, u, v), z];
  const W = 0.92, Lf = 2.25, Lb = 2.2, B = 0.85, T = 1.48;
  const verts = [
    Q(-W, -Lb, 0), Q(W, -Lb, 0), Q(W, Lf, 0), Q(-W, Lf, 0),
    Q(-W, -Lb, B), Q(W, -Lb, B), Q(W, Lf, B), Q(-W, Lf, B),
    Q(-W + 0.18, -1.15, T), Q(W - 0.18, -1.15, T), Q(W - 0.18, 0.45, T), Q(-W + 0.18, 0.45, T),
  ];
  const glass = '#33424f';
  return solid('car', verts, [
    [[8, 9, 10, 11], col],
    [[0, 1, 5, 4], col],
    [[1, 2, 6, 5], col],
    [[2, 3, 7, 6], col],
    [[3, 0, 4, 7], col],
    [[4, 5, 9, 8], glass],
    [[5, 6, 10, 9], glass],
    [[6, 7, 11, 10], '#3b4c5a'],
    [[7, 4, 8, 11], glass],
  ]);
}
/** A wall along a line. */
function wall(x0, y0, x1, y1, h = 1.2, thick = 1, m = '#c2c2c2') {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const yaw = (Math.atan2(x1 - x0, y1 - y0) * 180) / Math.PI;
  return box((x0 + x1) / 2, (y0 + y1) / 2, thick, len, h, yaw, { side: m, top: m });
}
function prop(kind, x, y, size = 1) {
  if (!PROPS[kind]) throw new Error(`no prop ${kind}`);
  P.push({ p: [r2(x), r2(y)], kind, size: r2(size) });
}
function spawn(x, y, heading, name) {
  SP.push({ p: [x, y], heading, name });
}

// ------------------------------------------------------------------ windows and doors (face decos)
// Pen lines on the faces of buildings that look out (not into a neighbour). Lines have round caps
// half their width long, so they stop that far short of where the window ends.
function faceEdge(o, f) {
  // the face's two bottom corners, and its height
  const zs = f.ids.map((i) => o.verts[i][2]);
  const z0 = Math.min(...zs);
  const bottom = f.ids.filter((i) => o.verts[i][2] < z0 + 0.01).map((i) => o.verts[i]);
  return { a: bottom[0], b: bottom[1], z0 };
}
function decoLine(f, a, b, ta, tb, za, zb, w, rgb, near = false) {
  // points at ta / tb along a -> b, heights za / zb, pushed 3 cm out of the face
  const o = 0.03;
  const P1 = [a[0] + (b[0] - a[0]) * ta + f.n[0] * o, a[1] + (b[1] - a[1]) * ta + f.n[1] * o, za];
  const P2 = [a[0] + (b[0] - a[0]) * tb + f.n[0] * o, a[1] + (b[1] - a[1]) * tb + f.n[1] * o, zb];
  f.deco.push({ a: P1.map(r2), b: P2.map(r2), w: r2(w), rgb, near });
}
/** The colour a face is drawn in (its material, lit by the sun): slab lines over windows use it. */
export function litBright(n, m) {
  return MATS[m].bright + 14 * (n[0] * SUN[0] + n[1] * SUN[1] + n[2] * SUN[2]);
}
export const SUN = (() => { const v = [-0.45, -0.35, 0.82]; const l = Math.hypot(...v); return v.map((x) => x / l); })();
function faceRgb(f) {
  const m = MATS[f.mat];
  return hexOf(effectRgb(m.set, m.hue, Math.round(litBright(f.n, f.mat))));
}
function wallDeco(o, f) {
  const st = o.style;
  const { a, b } = faceEdge(o, f);
  const W = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const H = o.h;
  const t = (m) => m / W; // metres along the face -> 0..1
  if (st.kind === 'tower') {
    // glass curtain wall: full-height window columns (a vertical pen line keeps its width right),
    // their round ends squared off by lines in the wall's own colour
    const n = Math.max(1, Math.round((W - 2) / st.spacing));
    const cw = Math.min(st.colW, (W - 2) / n - 0.6);
    const zLo = (st.lobby ? 4.6 : 1.4) + cw / 2, zHi = H - 1.6 - cw / 2;
    for (let i = 0; i < n; i++) {
      const m = 1 + ((i + 0.5) * (W - 2)) / n;
      decoLine(f, a, b, t(m), t(m), zLo, zHi, cw, st.win);
    }
    const wallC = faceRgb(f);
    decoLine(f, a, b, t(0.7), t(W - 0.7), zLo - cw * 0.27, zLo - cw * 0.27, cw * 0.56, wallC, true);
    decoLine(f, a, b, t(0.7), t(W - 0.7), zHi + cw * 0.27, zHi + cw * 0.27, cw * 0.56, wallC, true);
    // the lobby: a glass band along the ground floor, its ends squared off too
    if (st.lobby) {
      decoLine(f, a, b, t(2.6), t(W - 2.6), 2.1, 2.1, 2.6, st.lobby);
      decoLine(f, a, b, t(1.95), t(1.95), 1.0, 3.2, 1.3, wallC, true);
      decoLine(f, a, b, t(W - 1.95), t(W - 1.95), 1.0, 3.2, 1.3, wallC, true);
    }
  } else if (st.kind === 'block') {
    // a grid of windows: window columns, cut into storeys by lines in the wall's own colour
    const fh = st.floor;
    const k0 = st.shop ? 1 : 0;
    const nfl = Math.floor((H - 0.9) / fh);
    if (nfl > k0) {
      const n = Math.max(1, Math.round((W - 2.4) / st.spacing));
      const cw = Math.min(1.7, (W - 2.4) / n - 0.9);
      for (let i = 0; i < n; i++) {
        const m = 1.2 + ((i + 0.5) * (W - 2.4)) / n;
        decoLine(f, a, b, t(m), t(m), k0 * fh + 0.9, nfl * fh - 0.3, cw, st.win);
      }
      const slab = faceRgb(f);
      for (let k = k0; k <= nfl; k++) decoLine(f, a, b, t(0.7), t(W - 0.7), k * fh + 0.3, k * fh + 0.3, 1.2, slab, true);
    }
    if (st.shop) {
      decoLine(f, a, b, t(2.2), t(W / 2 - 1.6), 1.55, 1.55, 2.1, st.shop);
      decoLine(f, a, b, t(W / 2 + 1.6), t(W - 2.2), 1.55, 1.55, 2.1, st.shop);
      if (st.awning) decoLine(f, a, b, t(1.2), t(W - 1.2), 3.05, 3.05, 0.55, st.awning);
    }
  } else if (st.kind === 'house') {
    // two windows on each wall; a door on the front
    if (W > 7) {
      const zw = Math.min(H - 1.1, 1.7);
      decoLine(f, a, b, t(W * 0.24), t(W * 0.24 + 0.5), zw, zw, 1.15, st.win);
      decoLine(f, a, b, t(W * 0.76 - 0.5), t(W * 0.76), zw, zw, 1.15, st.win);
      if (f.front) decoLine(f, a, b, t(W * 0.5), t(W * 0.5), 0.55, 1.5, 1.0, st.door);
      if (H > 5.2) {
        const z2 = zw + 2.7;
        decoLine(f, a, b, t(W * 0.24), t(W * 0.24 + 0.5), z2, z2, 1.15, st.win);
        decoLine(f, a, b, t(W * 0.76 - 0.5), t(W * 0.76), z2, z2, 1.15, st.win);
      }
    } else {
      decoLine(f, a, b, t(W / 2 - 0.25), t(W / 2 + 0.25), Math.min(H - 1.1, 1.7), Math.min(H - 1.1, 1.7), 1.15, st.win);
    }
  } else if (st.kind === 'shed') {
    // roller doors on the long sides, a stripe along the top
    if (W > 20) {
      const n = Math.floor(W / 14);
      for (let i = 0; i < n; i++) {
        const m = ((i + 0.5) * W) / n;
        decoLine(f, a, b, t(m), t(m), 1.9, 3.1, 3.6, st.door);
      }
    }
    decoLine(f, a, b, t(0.8), t(W - 0.8), H - 1.2, H - 1.2, 0.9, st.stripe);
  } else if (st.kind === 'seam') {
    // containers: the joins between them, across the stack's ends, and between the two layers
    if (Math.abs(W - st.n * 2.6) < 0.1) for (let i = 1; i < st.n; i++) decoLine(f, a, b, t(i * 2.6), t(i * 2.6), 0.1, H - 0.1, 0.16, st.rgb);
    if (st.two) decoLine(f, a, b, t(0.1), t(W - 0.1), H / 2, H / 2, 0.16, st.rgb);
  }
}
/** Decorate the faces of every building that look out (a probe 3.5 m out from the face finds no
 * other solid). */
function decorate() {
  const inside = (s, p) => s.faces.every((f) => f.n[0] * p[0] + f.n[1] * p[1] + f.n[2] * p[2] - f.d < 0) && p[2] > Math.min(...s.verts.map((v) => v[2]));
  for (const o of S) {
    if (!o.style) continue;
    for (const f of o.faces) {
      if (Math.abs(f.n[2]) > 0.2) continue;
      const vs = f.ids.map((i) => o.verts[i]);
      const cx = vs.reduce((s, v) => s + v[0], 0) / vs.length, cy = vs.reduce((s, v) => s + v[1], 0) / vs.length;
      const probe = [cx + f.n[0] * 3.5, cy + f.n[1] * 3.5, 1];
      if (S.some((s) => s !== o && s.r > 2 && Math.hypot(s.center[0] - probe[0], s.center[1] - probe[1]) < s.r + 1 && inside(s, probe))) continue;
      wallDeco(o, f);
    }
  }
}

// ------------------------------------------------------------------ shared
function edgeWalls() {
  for (let i = -LIMIT; i < LIMIT; i += 94) {
    const j = i + 94;
    wall(i, -LIMIT, j, -LIMIT, 1.4, 1.5);
    wall(i, LIMIT, j, LIMIT, 1.4, 1.5);
    wall(-LIMIT, i, -LIMIT, j, 1.4, 1.5);
    wall(LIMIT, i, LIMIT, j, 1.4, 1.5);
  }
}
/** Props scattered where `ok(x, y)` allows, at least `gap` metres apart. */
function scatter(count, kinds, ok, gap = 9, x0 = -LIMIT + 10, x1 = LIMIT - 10, y0 = -LIMIT + 10, y1 = LIMIT - 10, size = [0.8, 1.3]) {
  let placed = 0;
  const mine = [];
  for (let tries = 0; placed < count && tries < count * 60; tries++) {
    const x = between(x0, x1), y = between(y0, y1);
    if (!ok(x, y)) continue;
    if (mine.some((t) => Math.hypot(t[0] - x, t[1] - y) < gap)) continue;
    mine.push([x, y]);
    prop(pick(kinds), x, y, between(size[0], size[1]));
    placed++;
  }
}

// ================================================================== 1: GRIDMAP
export const GRID_GROUND = '#a3a79f';
function gridmap() {
  seed = 4242;
  const PAD = '#bfc2ba', ASPH = '#5c5c5c', CON = '#c8c8c8', DIRT = '#a5815d', DIRT2 = '#8d6d4d', HILL = '#6f8f4f';
  const KICK = '#f0c02a', RED = '#c83a3a', WOOD = '#e0b48a', ROCK = '#8a8a8a';
  // the centre pad, the garage, marker pillars
  rect(-40, 20, -20, 36, PAD);
  box(-30, 28, 16, 12, 6, 0, { side: '#b3b3b3', top: '#6b6b6b' });
  box(-56, 56, 2.2, 2.2, 10, 0, { side: '#3f7fd0' });
  box(56, 56, 2.2, 2.2, 10, 0, { side: RED });
  box(-56, -56, 2.2, 2.2, 10, 0, { side: '#a5703d' });
  box(56, -56, 2.2, 2.2, 10, 0, { side: '#3fa05a' });
  prop('board_jumps', -66, 66);
  prop('board_crash', 66, 66);
  prop('board_offroad', -66, -66);
  prop('board_handling', 66, -66);
  // roads: north and south (x = 0), and the drag strip east-west (y = 0)
  road(0, 50, 0, 440, 12, ASPH);
  road(0, -50, 0, -440, 12, ASPH);
  road(50, 0, 440, 0, 12, ASPH);
  road(-440, 0, -50, 0, 16, ASPH, '#ffffff');
  line(-424, -8, -424, 8, '#ffffff', 0.6);
  for (let x = -324; x < -50; x += 100) line(x, -8, x, 8, '#ffffff', 0.3);
  prop('board_drag', -432, 14);
  spawn(0, -8, 0, 'CENTRE');

  // JUMP PARK (north-west)
  ramp(-400, 122, 8, 10, 1.4, 0, KICK);
  ramp(-360, 124, 8, 14, 2.6, 0, KICK);
  ramp(-310, 120, 10, 18, 4, 0, RED);
  ramp(-240, 105, 10, 14, 2.5, 0, WOOD); // table-top
  box(-240, 123, 10, 22, 2.5, 0, { side: WOOD, top: WOOD });
  ramp(-240, 141, 10, 14, 2.5, 180, WOOD);
  ramp(-160, 112, 12, 30, 7, 0, RED); // the mega ramp, a gap, and a landing slope
  ramp(-160, 167, 12, 40, 5.5, 180, KICK);
  ramp(-400, 230, 9, 20, 3, 90, WOOD); // up onto a platform and off the far end
  box(-375, 230, 12, 30, 3, 90, { side: CON, top: CON });
  for (let i = 0; i < 5; i++) ramp(-420 + i * 30, 428, 26, 8, 3.2, 0, CON); // quarter pipes
  for (let i = 0; i < 6; i++) box(-290, 210 + i * 9, 12, 1.2, 0.18, 0, { side: KICK, top: KICK }); // speed bumps
  ramp(-200, 300, 10, 12, 2.2, 0, KICK); // spine
  ramp(-200, 312, 10, 12, 2.2, 180, KICK);
  for (let i = 0; i < 4; i++) box(-110, 250 + i * 12, 10, 12, 0.25 * (i + 1), 0, { side: '#d97a3a', top: CON }); // steps
  ramp(-300, 360, 12, 16, 3.2, 270, RED);
  spawn(-400, 75, 0, 'JUMP PARK');

  // CRASH TEST (north-east): a runway into a concrete block, cars to hit, barriers, a pole
  road(70, 200, 378, 200, 12, ASPH);
  box(392, 200, 30, 2.5, 3.2, 90, { side: CON, top: CON, back: KICK });
  for (let x = 90; x < 370; x += 24) { prop('cone', x, 192); prop('cone', x, 208); }
  for (let i = 0; i < 5; i++) wall(150 + i * 36, 150, 170 + i * 36, 144, 1, 0.8, RED);
  box(300, 280, 1.2, 1.2, 4, 0, { side: KICK });
  box(240, 300, 6, 6, 2, 0, { side: CON });
  box(190, 320, 3, 3, 3, 0, { side: '#3f7fd0' });
  box(210, 370, 8, 4, 1.5, 30, { side: RED });
  ramp(250, 380, 8, 12, 2, 90, KICK);
  box(300, 380, 10, 3, 4, 90, { side: CON });
  const carCols = ['#c83a3a', '#3f6fd0', '#e8e8e8', '#3a3a3a', '#e0b030', '#3a9a5a'];
  for (let i = 0; i < 5; i++) car(140 + i * 9, 260, 0, carCols[i % carCols.length]);
  for (let i = 0; i < 4; i++) car(150 + i * 12, 105, 90, carCols[(i + 2) % carCols.length]);
  for (let i = 0; i < 6; i++) prop('barrier', 330 + i * 2.2, 120);
  spawn(75, 200, 90, 'CRASH TEST');

  // OFF-ROAD (south-west): a dirt yard with hills, moguls and rocks
  rect(-440, -440, -60, -60, DIRT);
  table(-250, -250, 70, 70, 26, 26, 10, 12, DIRT2, HILL);
  table(-380, -130, 30, 26, 10, 8, 3.5, 30, DIRT2);
  table(-130, -380, 34, 30, 12, 10, 4.5, -20, DIRT2);
  table(-130, -140, 24, 24, 6, 6, 2.6, 45, DIRT2);
  table(-380, -380, 28, 28, 6, 6, 5, 10, DIRT2);
  table(-160, -260, 40, 22, 14, 6, 3, 80, DIRT2, HILL);
  for (let i = 0; i < 9; i++) table(-420 + i * 22, -310 + (i % 2) * 8, 10, 10, 2, 2, 1.2, i * 13, DIRT2);
  for (let i = 0; i < 8; i++) box(-200 + rnd() * 100, -430 + rnd() * 50, 3 + rnd() * 3, 3 + rnd() * 3, 1.4 + rnd() * 1.8, rnd() * 90, { side: ROCK, top: ROCK });
  for (let i = 0; i < 14; i++) box(-340 + rnd() * 40, -200 + rnd() * 40, 1 + rnd() * 1.2, 1 + rnd() * 1.2, 0.35 + rnd() * 0.5, rnd() * 90, { side: ROCK, top: ROCK }); // rock garden
  scatter(26, ['pine', 'tree'], (x, y) => !(Math.abs(x + 250) < 50 && Math.abs(y + 250) < 50) && !(x > -360 && x < -280 && y > -340 && y < -280), 14, -430, -70, -430, -70);
  spawn(-75, -75, 225, 'OFF-ROAD');

  // HANDLING (south-east): skid pad, slalom, a banked turn, a washboard
  disc(170, -170, 55, 16, ASPH);
  ring(170, -170, 44, 16, '#ffffff', 0.3);
  ring(170, -170, 20, 10, '#f2d44a', 0.25);
  rect(70, -430, 400, -410, ASPH);
  for (let x = 100; x <= 380; x += 22) prop('cone', x, -420);
  line(80, -430, 80, -410, '#ffffff', 0.5);
  // banked turn: a half circle of wedges, flat inside edge, 4 m high outside
  {
    const cx = 300, cy = -300, r0 = 34, r1 = 47, h = 4.2, n = 12;
    for (let i = 0; i < n; i++) {
      const a0 = rad(-90 + (180 * i) / n), a1 = rad(-90 + (180 * (i + 1)) / n);
      const I = (a, rr, z) => [cx + rr * Math.cos(a), cy + rr * Math.sin(a), z];
      solid('bank', [I(a1, r0, 0), I(a0, r0, 0), I(a0, r1, 0), I(a1, r1, 0), I(a0, r1, h), I(a1, r1, h)], [
        [[0, 1, 4, 5], '#d0d0d0'],
        [[2, 3, 5, 4], '#9a9a9a'],
        [[1, 2, 4], '#9a9a9a'],
        [[3, 0, 5], '#9a9a9a'],
      ]);
    }
    road(150, -253, 300, -253, 13, ASPH, null);
    road(150, -347, 300, -347, 13, ASPH, null);
  }
  for (let i = 0; i < 18; i++) box(110 + i * 3.2, -60 - 30, 8, 0.9, 0.12, 90, { side: KICK, top: KICK });
  spawn(170, -95, 180, 'HANDLING');
  spawn(-424, -4, 90, 'DRAG STRIP');

  edgeWalls();
  // a ring of pines round the edge
  scatter(150, ['pine', 'pine', 'tree'], (x, y) => Math.max(Math.abs(x), Math.abs(y)) > 446, 11);
}

// ================================================================== 2: CITY
export const CITY_GROUND = '#74ad4c';
const ST = [-320, -240, -160, -80, 0, 80, 160, 240, 320]; // streets, both ways
const RING = 400; // the ring road
const EDGES = [-RING, ...ST, RING];
const WALLS = ['#e9d8b4', '#e7a58f', '#efd88a', '#a7cfe0', '#a8d8b8', '#d9d5cc', '#b5543c', '#c9a27a', '#f2eee6', '#9a7a62', '#d88a5a', '#c7c0e6'];
const AWN = ['#c83a3a', '#3a8a4a', '#2f5fa8', '#e0a020', '#7a3fa0', '#d86a2a'];
const halfWidth = (s) => (Math.abs(s) === RING ? 7 : s === 0 || Math.abs(s) === 160 ? 8 : 6);

function city() {
  seed = 777;
  const ASPH = '#555555', WALK = '#b8b6ae', PAVER = '#c9b9a0', GRASS = '#6fa84a', LAWN = '#7db556', WATER = '#4f9fd8';
  const DIRT = '#a5815d', DIRT2 = '#8d6d4d';
  // asphalt under the whole street grid; blocks go on top of it
  rect(-RING - 7, -RING - 7, RING + 7, RING + 7, ASPH);

  // zones of the 10 x 10 blocks (block centres at -360, -280, ..., 360)
  const zone = (cx, cy) => {
    if ((cx === -280 || cx === -200) && (cy === 200 || cy === 280)) return 'park';
    if ((cx === 200 || cx === 280) && (cy === 200 || cy === 280)) return 'stadium';
    if ((cx === 280 || cx === 360) && cy === -360) return 'site';
    if (cx >= 200 && cy <= -200) return 'industry';
    if (cx === -40 && cy === 40) return 'plaza';
    if (cx === -360 && cy === -40) return 'fuel';
    if (cx === -280 && cy === -200) return 'parking';
    if (cx === -200 && cy === -200) return 'mall';
    if (Math.abs(cx) <= 120 && Math.abs(cy) <= 120) return 'downtown';
    if (Math.abs(cx) <= 200 && Math.abs(cy) <= 200) return 'midtown';
    if (Math.abs(cx) === 360 || Math.abs(cy) === 360) return 'edge';
    return 'suburb';
  };
  const merged = new Set(['park', 'stadium', 'site']);
  // a street piece between two blocks of one merged zone is not there
  const gone = (axis, s, a, b) => {
    // axis 'x': street x = s from y = a to y = b, between blocks (s - 40, mid) and (s + 40, mid)
    const m = (a + b) / 2;
    const z1 = axis === 'x' ? zone(s - 40, m) : zone(m, s - 40);
    const z2 = axis === 'x' ? zone(s + 40, m) : zone(m, s + 40);
    return z1 === z2 && merged.has(z1);
  };
  const crossGone = (x, y) => gone('x', x, y - 80, y) && gone('x', x, y, y + 80);

  // ---------------- blocks
  const done = new Set();
  for (let i = 0; i < 10; i++) {
    for (let j = 0; j < 10; j++) {
      const cx = (EDGES[i] + EDGES[i + 1]) / 2, cy = (EDGES[j] + EDGES[j + 1]) / 2;
      const z = zone(cx, cy);
      const b = { x0: EDGES[i] + halfWidth(EDGES[i]), x1: EDGES[i + 1] - halfWidth(EDGES[i + 1]), y0: EDGES[j] + halfWidth(EDGES[j]), y1: EDGES[j + 1] - halfWidth(EDGES[j + 1]), cx, cy };
      if (merged.has(z)) {
        if (done.has(z)) continue;
        done.add(z);
        // the merged area: all its blocks (and the streets between them)
        const blocks = [];
        for (let a = 0; a < 10; a++) for (let c = 0; c < 10; c++) if (zone((EDGES[a] + EDGES[a + 1]) / 2, (EDGES[c] + EDGES[c + 1]) / 2) === z) blocks.push([a, c]);
        const i0 = Math.min(...blocks.map((q) => q[0])), i1 = Math.max(...blocks.map((q) => q[0]));
        const j0 = Math.min(...blocks.map((q) => q[1])), j1 = Math.max(...blocks.map((q) => q[1]));
        const m = { x0: EDGES[i0] + halfWidth(EDGES[i0]), x1: EDGES[i1 + 1] - halfWidth(EDGES[i1 + 1]), y0: EDGES[j0] + halfWidth(EDGES[j0]), y1: EDGES[j1 + 1] - halfWidth(EDGES[j1 + 1]) };
        m.cx = (m.x0 + m.x1) / 2;
        m.cy = (m.y0 + m.y1) / 2;
        if (z === 'park') park(m);
        else if (z === 'stadium') stadium(m);
        else site(m);
        continue;
      }
      ({ downtown, midtown, suburb, edge, plaza, fuel, parking, mall, industry })[z](b);
    }
  }

  // ---------------- streets: centre lines, lamps, trees, parked cars, furniture
  const carCols = ['#c83a3a', '#3f6fd0', '#e8e8e8', '#3a3a3a', '#e0b030', '#3a9a5a', '#8a8f96', '#7a3fa0', '#d86a2a'];
  for (const axis of ['x', 'y']) {
    for (const s of [...ST, -RING, RING]) {
      const hw = halfWidth(s);
      for (let k = 0; k < 10; k++) {
        const a = EDGES[k], b = EDGES[k + 1];
        if (gone(axis, s, a, b)) continue;
        const isRing = Math.abs(s) === RING;
        const P2 = (along, side) => (axis === 'x' ? [s + side, along] : [along, s + side]);
        const yaw = axis === 'x' ? 0 : 90;
        const t0 = a + halfWidth(a) + 1.5, t1 = b - halfWidth(b) - 1.5;
        // centre line (avenues and the ring road: double)
        if (hw >= 7) {
          line(...P2(t0, -0.25), ...P2(t1, -0.25), '#f2d44a', 0.16);
          line(...P2(t0, 0.25), ...P2(t1, 0.25), '#f2d44a', 0.16);
        } else line(...P2(t0, 0), ...P2(t1, 0), '#f2d44a', 0.18);
        // lamps, staggered from side to side (the ring road: on the inside only)
        let n = 0;
        for (let t = t0 + 8; t < t1 - 4; t += 26) {
          const side = isRing ? -Math.sign(s) * (hw + 1.4) : (n % 2 ? 1 : -1) * (hw + 1.4);
          prop('lamp', ...P2(t, side));
          n++;
        }
        if (isRing) continue;
        const mid = (a + b) / 2;
        const zA = axis === 'x' ? zone(s - 40, mid) : zone(mid, s - 40);
        const zB = axis === 'x' ? zone(s + 40, mid) : zone(mid, s + 40);
        // street trees where the blocks are homes or shops
        for (const [zz, sgn] of [[zA, -1], [zB, 1]]) {
          if (zz === 'midtown' || zz === 'suburb' || zz === 'edge') {
            for (let t = t0 + 21; t < t1 - 6; t += 26) prop('street', ...P2(t, sgn * (hw + 2.2)), between(0.85, 1.1));
          }
          if ((zz === 'downtown' || zz === 'midtown') && rnd() < 0.6) prop(pick(['hydrant', 'bin', 'bin', 'sign']), ...P2(between(t0 + 6, t1 - 6), sgn * (hw + 2.0)));
        }
        // parked cars along some kerbs of the avenues (the side streets are too narrow)
        if (hw === 8 && Math.abs(s) <= 240 && rnd() < 0.5) {
          const sgn = rnd() < 0.5 ? -1 : 1;
          for (let t = t0 + 12; t < t1 - 12; t += between(6.5, 12)) {
            if (rnd() < 0.62) car(...P2(t, sgn * (hw - 1.0)), yaw + (sgn > 0 ? 0 : 180), pick(carCols));
          }
        }
      }
    }
  }
  // intersections: traffic lights, crosswalks downtown, the roundabout
  for (const x of ST) {
    for (const y of ST) {
      if (crossGone(x, y)) continue;
      const hx = halfWidth(x), hy = halfWidth(y);
      if (x === 0 && y === 0) continue;
      if (Math.abs(x) <= 240 && Math.abs(y) <= 240) {
        prop('signal', x + hx + 1.4, y + hy + 1.4);
        prop('signal', x - hx - 1.4, y - hy - 1.4);
      }
      if (Math.abs(x) <= 80 && Math.abs(y) <= 80) {
        // zebra crossings on the four roads into the crossing
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const c = (dx !== 0 ? hx : hy) + 3.5; // past the crossing road's kerb
          const across = dx !== 0 ? hy : hx; // this road's half width
          const nz = Math.round((2 * across - 2) / 2.6);
          for (let q = 0; q <= nz; q++) {
            const o = -across + 1 + (q * (2 * across - 2)) / nz;
            if (dx !== 0) line(x + dx * (c - 1.5), y + o, x + dx * (c + 1.5), y + o, '#f4f4f0', 1.0, 1);
            else line(x + o, y + dy * (c - 1.5), x + o, y + dy * (c + 1.5), '#f4f4f0', 1.0, 1);
          }
        }
      }
    }
  }
  // the roundabout: a grassy island with a monument
  ring(0, 0, 19, 12, '#f4f4f0', 0.2, 1);
  disc(0, 0, 11, 8, GRASS);
  table(0, 0, 3.4, 3.4, 1.2, 1.2, 13, 45, '#d8c9a4', '#d8c9a4', { tall: true });

  // the ring road's outside: grass, trees, a few hills; the edge walls
  scatter(170, ['tree', 'pine', 'tree'], (x, y) => Math.max(Math.abs(x), Math.abs(y)) > RING + 13 && Math.max(Math.abs(x), Math.abs(y)) < LIMIT - 8, 10);
  table(-440, 120, 40, 60, 12, 30, 7, 0, '#6f8f4f', '#7d9d5a');
  table(440, -80, 36, 70, 10, 30, 6, 0, '#6f8f4f', '#7d9d5a');
  table(150, 440, 70, 34, 30, 10, 6, 0, '#6f8f4f', '#7d9d5a');
  edgeWalls();
  decorate();

  spawn(4, -60, 0, 'DOWNTOWN');
  spawn(-236, -4, 90, 'MAIN AVENUE');
  spawn(-156, 236, 0, 'CITY PARK');
  spawn(236, -250, 180, 'CONSTRUCTION SITE');
  spawn(164, 220, 0, 'STADIUM');
  spawn(-316, -300, 0, 'SUBURBS');

  // -------------------------------------------------------------- block kinds
  function lot(b, inset = 3) {
    return { x0: b.x0 + inset, x1: b.x1 - inset, y0: b.y0 + inset, y1: b.y1 - inset };
  }
  function downtown(b) {
    rect(b.x0, b.y0, b.x1, b.y1, WALK);
    const L2 = lot(b);
    const W = L2.x1 - L2.x0, H = L2.y1 - L2.y0;
    const glass = [['#4f7f99', '#a9d3ea'], ['#3d5566', '#8fb8d6'], ['#6f93a8', '#d2ecf8'], ['#5a6b7a', '#b7cde0'], ['#8a9aa3', '#2f4352'], ['#b9b2a2', '#3a4a58']];
    const tower = (x, y, w, l, h) => {
      const [wallC, winC] = pick(glass);
      building(x, y, w, l, h, 0, { kind: 'tower', wall: wallC, roof: '#6b6f73', win: winC, spacing: between(3.8, 5.2), colW: between(1.8, 2.6), lobby: rnd() < 0.7 ? '#2b3640' : null });
    };
    const pattern = rnd();
    const inner = Math.abs(b.cx) === 40 && Math.abs(b.cy) === 40; // next to the roundabout: keep that corner clear
    if (pattern < 0.45 || inner) {
      // four towers round a little square
      const g = 7;
      const w = (W - g) / 2, l = (H - g) / 2;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        if (inner && sx === -Math.sign(b.cx) && sy === -Math.sign(b.cy)) continue;
        const ww = w - between(0, 5), ll = l - between(0, 5);
        tower(b.cx + sx * (W / 2 - ww / 2), b.cy + sy * (H / 2 - ll / 2), ww, ll, between(30, 85));
      }
      prop('tree', b.cx, b.cy, 0.8);
    } else if (pattern < 0.8) {
      // two slabs
      const g = 9;
      if (rnd() < 0.5) {
        const w = (W - g) / 2;
        tower(L2.x0 + w / 2, b.cy, w, H - between(0, 8), between(40, 95));
        tower(L2.x1 - w / 2, b.cy, w, H - between(6, 16), between(26, 60));
      } else {
        const l = (H - g) / 2;
        tower(b.cx, L2.y0 + l / 2, W - between(0, 8), l, between(40, 95));
        tower(b.cx, L2.y1 - l / 2, W - between(6, 16), l, between(26, 60));
      }
    } else {
      // one big tower in a plaza with trees
      tower(b.cx, b.cy, W * 0.55, H * 0.55, between(70, 110));
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) prop('street', b.cx + sx * W * 0.38, b.cy + sy * H * 0.38);
    }
  }
  function midtown(b) {
    rect(b.x0, b.y0, b.x1, b.y1, WALK);
    const L2 = lot(b);
    const W = L2.x1 - L2.x0, H = L2.y1 - L2.y0;
    const st = () => {
      const wallC = pick(WALLS);
      const dark = ['#b5543c', '#9a7a62'].includes(wallC);
      return { kind: 'block', wall: wallC, roof: pick(['#6b6b6b', '#7a5a4a', '#5f6870']), win: dark ? '#f0e6c8' : '#34414d', floor: 3.3, spacing: between(3.4, 4.6), shop: rnd() < 0.6 ? '#2b3640' : null, awning: pick(AWN) };
    };
    // four corner buildings, sometimes a lower one between them
    const cw = W * between(0.36, 0.44), ch = H * between(0.36, 0.44);
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const w = cw - between(0, 4), l = ch - between(0, 4);
      building(b.cx + sx * (W / 2 - w / 2), b.cy + sy * (H / 2 - l / 2), w, l, 3.3 * Math.floor(between(3, 8)) + 1.2, 0, st());
    }
    if (rnd() < 0.7) {
      const w = W - 2 * cw - 3;
      if (w > 10) building(b.cx, L2.y0 + 8, w, 16, 3.3 * Math.floor(between(2, 5)) + 1.2, 0, st());
    }
    if (rnd() < 0.5) {
      const l = H - 2 * ch - 3;
      if (l > 10) building(L2.x1 - 8, b.cy, 16, l, 3.3 * Math.floor(between(2, 5)) + 1.2, 0, st());
    }
    prop('tree', b.cx, b.cy, 0.75);
  }
  function homes(b, many) {
    rect(b.x0, b.y0, b.x1, b.y1, WALK);
    const L2 = lot(b, 2.5);
    rect(L2.x0, L2.y0, L2.x1, L2.y1, LAWN);
    const W = L2.x1 - L2.x0;
    const per = many ? 3 : 2;
    for (const side of [-1, 1]) {
      for (let k = 0; k < per; k++) {
        if (!many && rnd() < 0.25) continue;
        const x = L2.x0 + ((k + 0.5) * W) / per + between(-2, 2);
        const w = between(10, 13), l = between(8.5, 10.5), wh = rnd() < 0.4 ? between(5.6, 6.2) : between(3.2, 3.6);
        const y = side < 0 ? L2.y0 + 7 + l / 2 : L2.y1 - 7 - l / 2;
        const hs = house(x, y, w, l, wh, between(2.4, 3.4), 0, pick(['#f2eee6', '#e9d8b4', '#a7cfe0', '#e7a58f', '#efd88a', '#a8d8b8', '#d9d5cc', '#c7c0e6']), pick(['#9c3a2a', '#6b4a3a', '#5a5f66', '#3f4a6a', '#7a3030']), { kind: 'house', win: '#34414d', door: pick(['#6b3a22', '#2f4f7a', '#7a2f2f']) });
        for (const f of hs.faces) if (f.n[1] * side > 0.9) f.front = true;
        // driveway, a tree out back, a bush out front
        prop(pick(['tree', 'tree', 'pine']), x + between(-3, 3), y - side * (l / 2 + between(5, 8)), between(0.7, 1));
        prop('bush', x - w / 2 + 1.5, y + side * (l / 2 + 2));
      }
    }
  }
  function suburb(b) {
    homes(b, true);
  }
  function edge(b) {
    if (rnd() < 0.45) homes(b, false);
    else {
      rect(b.x0, b.y0, b.x1, b.y1, LAWN);
      scatter(9, ['tree', 'pine', 'tree', 'bush'], () => true, 9, b.x0 + 4, b.x1 - 4, b.y0 + 4, b.y1 - 4);
    }
  }
  function plaza(b) {
    rect(b.x0, b.y0, b.x1, b.y1, PAVER);
    disc(b.cx, b.cy, 15, 8, '#d8cfbf');
    prism(b.cx, b.cy, 8, 8, 0.7, '#e8e2d0', WATER);
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      prop('palm', b.cx + sx * 21, b.cy + sy * 21);
      prop('palm', b.cx + sx * 27, b.cy + sy * 9);
      prop('lamp', b.cx + sx * 14, b.cy + sy * 25);
    }
    // the town hall on its north side
    building(b.cx, b.y1 - 11, 40, 14, 13.4, 0, { kind: 'block', wall: '#f2eee6', roof: '#7a5a4a', win: '#34414d', floor: 4.2, spacing: 3.6, shop: null });
  }
  function fuel(b) {
    rect(b.x0, b.y0, b.x1, b.y1, '#8f8f8a');
    const x = b.cx + 6, y = b.cy;
    box(x, y, 22, 14, 0.8, 0, { side: '#f2f2f2', top: '#d0d0d0', front: '#c83a3a', back: '#c83a3a' }, 4.6, { tall: true });
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(x + sx * 8, y + sy * 4, 0.7, 0.7, 4.6, 0, { side: '#e8e8e8' });
    for (const sx of [-1, 1]) box(x + sx * 4, y, 1, 2, 1.7, 0, { side: '#c83a3a', top: '#3a3a3a' });
    building(b.x0 + 11, b.cy, 14, 22, 4.6, 0, { kind: 'block', wall: '#f2eee6', roof: '#c83a3a', win: '#34414d', floor: 4.6, spacing: 4, shop: '#2b3640', awning: '#c83a3a' });
    prop('sign', b.x1 - 3, b.y1 - 3, 1.4);
    car(x - 4, y + 2.6, 0, '#3f6fd0');
  }
  function parking(b) {
    rect(b.x0, b.y0, b.x1, b.y1, '#6a6a6a');
    const cols = ['#c83a3a', '#3f6fd0', '#e8e8e8', '#3a3a3a', '#e0b030', '#3a9a5a', '#8a8f96'];
    for (let r = 0; r < 2; r++) {
      const y = b.y0 + 16 + r * 30;
      for (let x = b.x0 + 4; x < b.x1 - 2; x += 3) line(x, y - 5, x, y + 5, '#f4f4f0', 0.12, 1);
      for (let x = b.x0 + 5.5; x < b.x1 - 3; x += 3) if (rnd() < 0.22) car(x, y + (rnd() < 0.5 ? -2.3 : 2.3), rnd() < 0.5 ? 0 : 180, pick(cols));
    }
    for (const [sx, sy] of [[-1, -1], [1, 1], [1, -1], [-1, 1]]) prop('lamp', b.cx + sx * 26, b.cy + sy * 26);
  }
  function mall(b) {
    rect(b.x0, b.y0, b.x1, b.y1, WALK);
    building(b.cx, b.cy + 6, 56, 40, 11.2, 0, { kind: 'block', wall: '#e9e4da', roof: '#6b6b6b', win: '#34414d', floor: 5.6, spacing: 6, shop: '#2b3640', awning: '#2f5fa8' });
    for (let x = b.x0 + 6; x < b.x1 - 4; x += 12) prop('street', x, b.y0 + 4, 0.85);
  }
  function industry(b) {
    rect(b.x0, b.y0, b.x1, b.y1, '#8f8f8a');
    const L2 = lot(b, 4);
    if (rnd() < 0.55) {
      building(b.cx, L2.y1 - 14, L2.x1 - L2.x0, 26, between(8, 11), 0, { kind: 'shed', wall: pick(['#9fb3c0', '#c9c1ad', '#a9a9a2', '#b98a5a']), roof: '#6b6f73', door: '#5c6066', stripe: pick(AWN) });
      // stacks of containers side by side (each stack one solid, the joins drawn as seams)
      const cc = ['#c8502f', '#2f6fa8', '#3a8a4a', '#e0a020', '#8a3a3a', '#4a5a7a'];
      for (let x = L2.x0 + 2; x < L2.x1 - 12; ) {
        const n = 2 + Math.floor(rnd() * 3);
        const hi = rnd() < 0.5;
        const col = pick(cc);
        building(x + (n * 2.6) / 2, L2.y0 + 8, n * 2.6, 6.2, hi ? 5.2 : 2.6, 0, { kind: 'seam', wall: col, roof: col, rgb: '#2a2a2a', n, two: hi });
        x += n * 2.6 + between(1.2, 4);
      }
    } else {
      building(b.cx - 12, b.cy, 30, L2.y1 - L2.y0, between(8, 10), 0, { kind: 'shed', wall: pick(['#9fb3c0', '#c9c1ad', '#a9a9a2']), roof: '#6b6f73', door: '#5c6066', stripe: pick(AWN) });
      building(L2.x1 - 9, b.cy + 8, 16, 20, 7, 0, { kind: 'block', wall: '#d9d5cc', roof: '#6b6b6b', win: '#34414d', floor: 3.4, spacing: 3.8, shop: null });
      box(L2.x1 - 7, L2.y0 + 6, 5, 5, 14, 0, { side: '#b0b0aa', top: '#8a8a8a' }); // silo
    }
  }
  function park(m) {
    rect(m.x0, m.y0, m.x1, m.y1, GRASS);
    // paths across, a pond, trees
    rect(m.cx - 3, m.y0, m.cx + 3, m.y1, '#cdb88f');
    rect(m.x0, m.cy - 3, m.x1, m.cy + 3, '#cdb88f');
    disc(m.cx + 38, m.cy + 36, 24, 10, WATER);
    disc(m.cx, m.cy, 9, 8, '#cdb88f');
    prism(m.cx, m.cy, 3.2, 8, 1.1, '#e8e2d0', WATER);
    for (const [sx, sy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) for (const t of [20, 50]) prop('lamp', m.cx + sx * t + sy * 4.5, m.cy + sy * t + sx * 4.5);
    const pond = (x, y) => Math.hypot(x - m.cx - 38, y - m.cy - 36) < 28;
    scatter(70, ['tree', 'tree', 'pine', 'bush', 'tree'], (x, y) => !pond(x, y) && Math.abs(x - m.cx) > 6 && Math.abs(y - m.cy) > 6, 9, m.x0 + 4, m.x1 - 4, m.y0 + 4, m.y1 - 4);
    // a bandstand-like pavilion and a hill to jump
    house(m.cx - 40, m.cy - 42, 10, 10, 3.2, 2.6, 0, '#f2eee6', '#3a7a4a', { kind: 'none' });
    table(m.cx - 44, m.cy + 40, 30, 24, 10, 6, 3.2, 0, '#6f9f4a', '#7db556');
  }
  function stadium(m) {
    rect(m.x0, m.y0, m.x1, m.y1, WALK);
    const cx = m.cx, cy = m.cy;
    rect(cx - 36, cy - 56, cx + 36, cy + 56, '#4f9a3f');
    // pitch lines
    line(cx - 32, cy - 52, cx + 32, cy - 52, '#f4f4f0', 0.25);
    line(cx - 32, cy + 52, cx + 32, cy + 52, '#f4f4f0', 0.25);
    line(cx - 32, cy - 52, cx - 32, cy + 52, '#f4f4f0', 0.25);
    line(cx + 32, cy - 52, cx + 32, cy + 52, '#f4f4f0', 0.25);
    line(cx - 32, cy, cx + 32, cy, '#f4f4f0', 0.25);
    ring(cx, cy, 9, 12, '#f4f4f0', 0.25);
    for (const sy of [-1, 1]) {
      line(cx - 14, cy + sy * 52, cx - 14, cy + sy * 38, '#f4f4f0', 0.25);
      line(cx + 14, cy + sy * 52, cx + 14, cy + sy * 38, '#f4f4f0', 0.25);
      line(cx - 14, cy + sy * 38, cx + 14, cy + sy * 38, '#f4f4f0', 0.25);
    }
    // stands: long wedges rising away from the pitch (you can drive up them and fly off the back)
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 4; k++) ramp(cx + sx * 46, cy - 42 + k * 28, 26, 14, 7, sx > 0 ? 90 : 270, k % 2 ? '#d8dce2' : '#c9ced6', '#2f5fa8');
    }
    for (const sy of [-1, 1]) ramp(cx, cy + sy * 66, 60, 14, 5, sy > 0 ? 0 : 180, '#d8dce2', '#c83a3a');
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) prop('flood', cx + sx * 58, cy + sy * 72);
  }
  function site(m) {
    rect(m.x0, m.y0, m.x1, m.y1, DIRT);
    const cx = m.cx, cy = m.cy;
    // a half-built tower, a crane, dirt mounds, ramps, containers, cones and barriers
    building(cx - 40, cy + 12, 24, 20, 18, 0, { kind: 'block', wall: '#a9a9a2', roof: '#8a8a8a', win: '#5c5c58', floor: 3.6, spacing: 4.2, shop: null });
    box(cx - 18, cy + 18, 2, 2, 38, 0, { side: '#e0a020' }); // crane mast
    box(cx - 18, cy + 6, 2, 34, 1.6, 0, { side: '#e0a020', top: '#e0a020' }, 38); // jib
    box(cx - 18, cy + 27, 3, 4, 2, 0, { side: '#6b6b6b' }, 36.5); // counterweight
    table(cx + 20, cy - 8, 30, 22, 10, 6, 4, 20, DIRT2, DIRT2);
    table(cx + 55, cy + 14, 18, 18, 4, 4, 2.4, 0, DIRT2, DIRT2);
    ramp(cx - 5, cy - 18, 8, 12, 2.4, 90, '#e0b48a');
    ramp(cx + 40, cy - 22, 8, 10, 1.8, 270, '#e0b48a');
    building(cx + 62, cy - 15, 5.2, 6.2, 5.2, 0, { kind: 'seam', wall: '#2f6fa8', roof: '#2f6fa8', rgb: '#2a2a2a', n: 2, two: true });
    building(cx + 62, cy - 7.5, 5.2, 6.2, 2.6, 0, { kind: 'seam', wall: '#c8502f', roof: '#c8502f', rgb: '#2a2a2a', n: 2, two: false });
    for (let k = 0; k < 10; k++) prop('cone', cx - 30 + k * 4, cy - 30);
    for (let k = 0; k < 6; k++) prop('barrier', m.x0 + 6 + k * 2.3, m.y1 - 3);
    for (let k = 0; k < 6; k++) prop('barrier', m.x1 - 6 - k * 2.3, m.y1 - 3);
  }
}

// ================================================================== maps
export function buildMap(id) {
  F = [];
  L = [];
  S = [];
  P = [];
  SP = [];
  if (id === 1) gridmap();
  else city();
  return { flats: F, lines: L, solids: S, props: P, spawns: SP, ground: id === 1 ? GRID_GROUND : CITY_GROUND };
}

/** Top-down SVG of map `id` (the minimap and the map screen). */
export function mapSVG(W, id, { scale = W / (2 * LIMIT + 20), detail = true } = {}) {
  const X = (x) => r2(W / 2 + x * scale), Y = (y) => r2(W / 2 - y * scale);
  const M = buildMap(id);
  const col = (m) => MATS[m].rgb;
  let s = `<rect width="${W}" height="${W}" fill="${M.ground}"/>`;
  for (const f of M.flats) s += `<polygon points="${f.p.map(([x, y]) => `${X(x)},${Y(y)}`).join(' ')}" fill="${col(f.mat)}"/>`;
  if (id === 1 && detail) {
    for (let g = -LIMIT + 20; g < LIMIT; g += 50) s += `<line x1="${X(g)}" y1="${Y(-LIMIT)}" x2="${X(g)}" y2="${Y(LIMIT)}" stroke="#8c9088" stroke-width="0.6"/><line x1="${X(-LIMIT)}" y1="${Y(g)}" x2="${X(LIMIT)}" y2="${Y(g)}" stroke="#8c9088" stroke-width="0.6"/>`;
  }
  for (const o of [...M.solids].sort((a, b) => a.center[2] + a.r * 0.01 - b.center[2] - b.r * 0.01)) {
    const top = o.faces.reduce((a, f) => (f.n[2] > (a ? a.n[2] : -2) ? f : a), null);
    const pts = hull(o.verts.map(([x, y]) => [x, y]));
    s += `<polygon points="${pts.map(([x, y]) => `${X(x)},${Y(y)}`).join(' ')}" fill="${col(top.mat)}" stroke="#333" stroke-width="${detail ? 0.5 : 0.25}"/>`;
  }
  if (detail) for (const t of M.props) if (['tree', 'pine', 'street', 'palm'].includes(t.kind)) s += `<circle cx="${X(t.p[0])}" cy="${Y(t.p[1])}" r="${r2(Math.max(0.8, 2.6 * scale * t.size))}" fill="${t.kind === 'pine' ? '#2f6b3a' : '#3f8a3a'}"/>`;
  return s;
}
function hull(Pts) {
  const p = [...Pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return [...lo.slice(0, -1), ...up.slice(0, -1)];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const fs = await import('node:fs');
  for (const id of [1, 2]) {
    const w = buildMap(id);
    const tris = w.solids.reduce((s, o) => s + o.faces.reduce((a, f) => a + f.ids.length - 2, 0), 0);
    const decos = w.solids.reduce((s, o) => s + o.faces.reduce((a, f) => a + f.deco.length, 0), 0);
    console.log(`${MAP_NAMES[id - 1]}: ${w.flats.length} flats, ${w.lines.length} lines, ${w.solids.length} solids (${tris} triangles, ${decos} deco lines), ${w.props.length} props, ${w.spawns.length} spawns`);
    if (process.argv[2]) fs.writeFileSync(`${process.argv[2]}-${id}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900">${mapSVG(900, id)}</svg>`);
  }
  console.log(`${Object.keys(MATS).length} materials`);
}
