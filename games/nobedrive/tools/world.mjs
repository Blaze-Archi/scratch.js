// The Nobe Drive map: a 1 km square of open country with a ring road, a main street with shops,
// a stunt park, off-road hills and a crash-test wall. World space: x = east, y = north, z = up
// (metres). The ground is flat (z = 0) everywhere; everything that sticks up is a convex solid, so
// the physics can treat it as a set of planes.
//
// Output (buildWorld):
//   flats:  flat ground patches drawn first (roads, the plaza, the dirt yard): polygons at z ~ 0
//   lines:  painted road lines (pen strokes)
//   solids: convex polyhedra: vertices, faces (counter-clockwise from outside, with a material),
//           planes for the physics (the bottom face is left out: the ground does that job)
//   trees:  billboard trees
//   spawns: places to start from

export const MATS = {
  asphalt: { set: 'white', hue: 0, bright: -64, rgb: '#5c5c5c' },
  plaza: { set: 'white', hue: 0, bright: -48, rgb: '#858585' },
  dirt: { set: 'pastel', hue: 17, bright: -34, rgb: '#a5815d' },
  concrete: { set: 'white', hue: 0, bright: -24, rgb: '#c2c2c2' },
  wood: { set: 'pastel', hue: 16, bright: -18, rgb: '#e0b48a' },
  kicker: { set: 'vivid', hue: 25, bright: -6, rgb: '#f0c02a' },
  red: { set: 'vivid', hue: 0, bright: -16, rgb: '#c83a3a' },
  roofRed: { set: 'vivid', hue: 4, bright: -34, rgb: '#9c3a2a' },
  roofGrey: { set: 'white', hue: 0, bright: -58, rgb: '#6b6b6b' },
  wallCream: { set: 'pastel', hue: 26, bright: -4, rgb: '#f3dfc0' },
  wallBlue: { set: 'pastel', hue: 120, bright: -14, rgb: '#a9c6e0' },
  wallMint: { set: 'pastel', hue: 78, bright: -14, rgb: '#a8dcbf' },
  wallSalmon: { set: 'pastel', hue: 4, bright: -6, rgb: '#f0a89a' },
  wallYellow: { set: 'pastel', hue: 33, bright: -6, rgb: '#f0dc9a' },
  wallGrey: { set: 'white', hue: 0, bright: -30, rgb: '#b3b3b3' },
  hill: { set: 'pastel', hue: 55, bright: -50, rgb: '#6f8f4f' },
  hillDirt: { set: 'pastel', hue: 17, bright: -44, rgb: '#8d6d4d' },
  rock: { set: 'white', hue: 0, bright: -46, rgb: '#8a8a8a' },
};

const flats = [];
const lines = [];
const solids = [];
const trees = [];
const spawns = [];

const rad = (d) => (d * Math.PI) / 180;
const r2 = (v) => Math.round(v * 100) / 100;

// ------------------------------------------------------------------ builders
function flat(points, mat, z = 0.02) {
  flats.push({ p: points.map(([x, y]) => [r2(x), r2(y), z]), mat });
}
/** Straight road from (x0, y0) to (x1, y1). */
function road(x0, y0, x1, y1, width = 11, mat = 'asphalt', line = '#f2d44a') {
  const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy);
  const nx = (-dy / l) * (width / 2), ny = (dx / l) * (width / 2);
  flat([[x0 - nx, y0 - ny], [x1 - nx, y1 - ny], [x1 + nx, y1 + ny], [x0 + nx, y0 + ny]], mat);
  if (line) lines.push({ a: [r2(x0), r2(y0), 0.04], b: [r2(x1), r2(y1), 0.04], rgb: line, w: 0.18 });
}
/** Road along a circle arc (degrees, counter-clockwise from east), in pieces. */
function arc(cx, cy, r, a0, a1, width = 11, pieces = 6) {
  for (let i = 0; i < pieces; i++) {
    const t0 = rad(a0 + ((a1 - a0) * i) / pieces), t1 = rad(a0 + ((a1 - a0) * (i + 1)) / pieces);
    const ri = r - width / 2, ro = r + width / 2;
    flat([[cx + ri * Math.cos(t0), cy + ri * Math.sin(t0)], [cx + ro * Math.cos(t0), cy + ro * Math.sin(t0)], [cx + ro * Math.cos(t1), cy + ro * Math.sin(t1)], [cx + ri * Math.cos(t1), cy + ri * Math.sin(t1)]], 'asphalt');
    lines.push({ a: [r2(cx + r * Math.cos(t0)), r2(cy + r * Math.sin(t0)), 0.04], b: [r2(cx + r * Math.cos(t1)), r2(cy + r * Math.sin(t1)), 0.04], rgb: '#f2d44a', w: 0.18 });
  }
}

/** Local (u = right, v = forward) point around (cx, cy) turned by yaw (degrees, clockwise from north). */
function at(cx, cy, yaw, u, v) {
  const s = Math.sin(rad(yaw)), c = Math.cos(rad(yaw));
  return [cx + u * c + v * s, cy - u * s + v * c];
}

/** Convex solid from vertices and faces (each face: [vertex ids counter-clockwise from outside], mat). */
function solid(kind, verts, faces, opts = {}) {
  const V = verts.map((p) => p.map(r2));
  const F = faces.map(([ids, mat]) => {
    const [a, b, c] = ids.map((i) => V[i]);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(...n);
    n = n.map((x) => x / l);
    return { ids, mat, n, d: n[0] * a[0] + n[1] * a[1] + n[2] * a[2] };
  });
  // check: every vertex inside every plane
  for (const f of F) for (const p of V) if (f.n[0] * p[0] + f.n[1] * p[1] + f.n[2] * p[2] - f.d > 0.01) throw new Error(`${kind}: not convex or wound wrongly`);
  const cx = V.reduce((s, p) => s + p[0], 0) / V.length, cy = V.reduce((s, p) => s + p[1], 0) / V.length, cz = V.reduce((s, p) => s + p[2], 0) / V.length;
  const r = Math.max(...V.map((p) => Math.hypot(p[0] - cx, p[1] - cy, p[2] - cz)));
  solids.push({ kind, verts: V, faces: F, center: [cx, cy, cz], r, ...opts });
}

/** Box: footprint w (across) x l (along yaw), height h, standing on z0. */
function box(cx, cy, w, l, h, yaw = 0, mats = {}, z0 = 0) {
  const corners = [[-w / 2, -l / 2], [w / 2, -l / 2], [w / 2, l / 2], [-w / 2, l / 2]].map(([u, v]) => at(cx, cy, yaw, u, v));
  const verts = [...corners.map(([x, y]) => [x, y, z0]), ...corners.map(([x, y]) => [x, y, z0 + h])];
  const side = mats.side || 'concrete';
  solid('box', verts, [
    [[4, 5, 6, 7], mats.top || side],
    [[0, 1, 5, 4], mats.back || side], // -v face
    [[1, 2, 6, 5], mats.right || side],
    [[2, 3, 7, 6], mats.front || side],
    [[3, 0, 4, 7], mats.left || side],
  ], { tall: h > 3 });
}
/** Wedge rising along +v from 0 to h over length l (a jump ramp), w wide. */
function ramp(cx, cy, w, l, h, yaw = 0, mat = 'kicker', sideMat = 'concrete') {
  const p = [[-w / 2, -l / 2], [w / 2, -l / 2], [w / 2, l / 2], [-w / 2, l / 2]].map(([u, v]) => at(cx, cy, yaw, u, v));
  const verts = [[...p[0], 0], [...p[1], 0], [...p[2], 0], [...p[3], 0], [...p[2], h], [...p[3], h]];
  solid('ramp', verts, [
    [[0, 1, 4, 5], mat], // slope
    [[2, 3, 5, 4], sideMat], // back (the drop)
    [[1, 2, 4], sideMat], // right side
    [[3, 0, 5], sideMat], // left side
  ]);
}
/** Flat-topped hill (frustum): base w x l, top tw x tl, height h. */
function table(cx, cy, w, l, tw, tl, h, yaw = 0, mat = 'hill', topMat = mat) {
  const b = [[-w / 2, -l / 2], [w / 2, -l / 2], [w / 2, l / 2], [-w / 2, l / 2]].map(([u, v]) => at(cx, cy, yaw, u, v));
  const t = [[-tw / 2, -tl / 2], [tw / 2, -tl / 2], [tw / 2, tl / 2], [-tw / 2, tl / 2]].map(([u, v]) => at(cx, cy, yaw, u, v));
  const verts = [...b.map(([x, y]) => [x, y, 0]), ...t.map(([x, y]) => [x, y, h])];
  solid('table', verts, [
    [[4, 5, 6, 7], topMat],
    [[0, 1, 5, 4], mat],
    [[1, 2, 6, 5], mat],
    [[2, 3, 7, 6], mat],
    [[3, 0, 4, 7], mat],
  ]);
}
/** A wall along a line. */
function wall(x0, y0, x1, y1, h = 1.2, thick = 1, mat = 'concrete') {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const yaw = (Math.atan2(x1 - x0, y1 - y0) * 180) / Math.PI;
  box((x0 + x1) / 2, (y0 + y1) / 2, thick, len, h, yaw, { side: mat, top: mat });
}
function tree(x, y, kind = 0, size = 1) {
  trees.push({ p: [r2(x), r2(y)], kind, size: r2(size) });
}

// deterministic random numbers
let seed = 20261126;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// ------------------------------------------------------------------ the map
export const RING = 370; // the ring road's half size
export const LIMIT = 470; // the map's edge (walls)

export function buildWorld() {
  flats.length = lines.length = solids.length = trees.length = spawns.length = 0;
  seed = 20261126;

  // ring road: four straights in 80 m pieces and rounded corners
  const R = RING, CR = 60;
  for (let i = -R + CR; i < R - CR; i += 80) {
    const j = Math.min(i + 80, R - CR);
    road(i, -R, j, -R); // south, eastbound
    road(R, i, R, j); // east, northbound
    road(-i, R, -j, R); // north, westbound
    road(-R, -i, -R, -j); // west, southbound
  }
  arc(R - CR, -R + CR, CR, -90, 0);
  arc(R - CR, R - CR, CR, 0, 90);
  arc(-R + CR, R - CR, CR, 90, 180);
  arc(-R + CR, -R + CR, CR, 180, 270);

  // cross roads through the middle, meeting at the plaza
  for (let i = -R; i < -30; i += 85) road(0, i, 0, Math.min(i + 85, -30));
  for (let i = 30; i < R; i += 85) road(0, i, 0, Math.min(i + 85, R));
  for (let i = -R; i < -30; i += 85) road(i, 0, Math.min(i + 85, -30), 0);
  for (let i = 30; i < R; i += 85) road(i, 0, Math.min(i + 85, R), 0);

  // the plaza and the garage
  flat([[-30, -30], [30, -30], [30, 30], [-30, 30]], 'plaza');
  box(-18, 20, 16, 12, 6, 0, { side: 'wallGrey', top: 'roofGrey', front: 'wallGrey' });
  // places to jump to (number keys): the garage, the stunt park, the off-road yard, the crash runway, main street
  spawns.push({ p: [0, -8], heading: 0, name: 'GARAGE' });
  spawns.push({ p: [-260, 75], heading: 0, name: 'STUNT PARK' });
  spawns.push({ p: [-130, -75], heading: 225, name: 'OFF-ROAD' });
  spawns.push({ p: [40, -200], heading: 90, name: 'CRASH TEST' });
  spawns.push({ p: [40, 200], heading: 90, name: 'MAIN STREET' });

  // MAIN STREET (north-east): shops on both sides of an east-west street
  road(30, 200, 115, 200);
  road(115, 200, 200, 200);
  road(200, 200, 285, 200);
  road(285, 200, R, 200);
  road(200, 30, 200, 115);
  road(200, 115, 200, 200);
  road(200, 200, 200, 285);
  road(200, 285, 200, R);
  const shopWalls = ['wallCream', 'wallBlue', 'wallMint', 'wallSalmon', 'wallYellow', 'wallGrey'];
  let k = 0;
  for (const side of [-1, 1]) {
    for (let x = 52; x < 350; x += 0) {
      const w = 18 + Math.floor(rnd() * 14);
      if (Math.abs(x + w / 2 - 200) < w / 2 + 9) { x += 20; continue; } // keep the cross street clear
      const d = 14 + Math.floor(rnd() * 8);
      const h = 6 + Math.floor(rnd() * 3) * 4;
      const wallMat = shopWalls[k++ % shopWalls.length];
      box(x + w / 2, 200 + side * (12 + d / 2), w, d, h, 0, { side: wallMat, top: h > 8 ? 'roofGrey' : 'roofRed' });
      x += w + 3;
    }
  }

  // STUNT PARK (north-west): a concrete pad with jumps
  flat([[-340, 60], [-60, 60], [-60, 330], [-340, 330]], 'plaza');
  ramp(-300, 110, 8, 10, 1.4, 0, 'kicker'); // small kicker, northbound
  ramp(-260, 110, 8, 14, 2.6, 0, 'kicker'); // medium kicker
  ramp(-210, 100, 10, 18, 4, 0, 'red'); // big launch ramp
  // table-top: up, flat, down
  ramp(-120, 95, 10, 14, 2.5, 0, 'wood');
  box(-120, 113, 10, 22, 2.5, 0, { side: 'wood', top: 'wood' });
  ramp(-120, 131, 10, 14, 2.5, 180, 'wood');
  // a ramp onto a platform (drive up, fly off the far end)
  ramp(-300, 210, 9, 20, 3, 90, 'wood');
  box(-275, 210, 12, 30, 3, 90, { side: 'concrete', top: 'concrete' });
  // quarter pipes along the north edge and speed bumps
  for (let i = 0; i < 4; i++) ramp(-320 + i * 30, 318, 26, 8, 3.2, 0, 'concrete');
  for (let i = 0; i < 6; i++) box(-180, 210 + i * 9, 12, 1.2, 0.18, 0, { side: 'kicker', top: 'kicker' });
  ramp(-110, 250, 9, 12, 2, 270, 'kicker');
  ramp(-110, 275, 9, 12, 2, 90, 'kicker');

  // OFF-ROAD (south-west): a dirt yard with hills
  flat([[-345, -345], [-55, -345], [-55, -55], [-345, -55]], 'dirt');
  table(-200, -200, 70, 70, 26, 26, 10, 12, 'hillDirt', 'hill'); // the big hill
  table(-300, -110, 30, 26, 10, 8, 3.5, 30, 'hillDirt');
  table(-110, -300, 34, 30, 12, 10, 4.5, -20, 'hillDirt');
  table(-110, -120, 24, 24, 6, 6, 2.6, 45, 'hillDirt');
  table(-300, -300, 28, 28, 6, 6, 5, 10, 'hillDirt');
  for (let i = 0; i < 7; i++) table(-320 + i * 22, -250 + (i % 2) * 8, 10, 10, 2, 2, 1.2, i * 13, 'hillDirt'); // moguls
  for (let i = 0; i < 6; i++) box(-150 + rnd() * 80, -320 + rnd() * 40, 3 + rnd() * 3, 3 + rnd() * 3, 1.4 + rnd() * 1.8, rnd() * 90, { side: 'rock', top: 'rock' });

  // CRASH ZONE (south-east): a runway into a concrete block, and barriers
  road(30, -200, 115, -200);
  road(115, -200, 200, -200);
  road(200, -200, 285, -200);
  road(285, -200, 335, -200);
  box(342, -200, 30, 2.5, 3.2, 90, { side: 'concrete', top: 'concrete', back: 'kicker' });
  for (let i = 0; i < 5; i++) wall(150 + i * 36, -240, 170 + i * 36, -246, 1, 0.8, 'red');
  box(260, -120, 1.2, 1.2, 4, 0, { side: 'kicker' }); // a pole for side impacts
  box(240, -150, 6, 6, 2, 0, { side: 'concrete' });

  // the edge of the map: low concrete walls
  for (let i = -LIMIT; i < LIMIT; i += 94) {
    const j = i + 94;
    wall(i, -LIMIT, j, -LIMIT, 1.4, 1.5);
    wall(i, LIMIT, j, LIMIT, 1.4, 1.5);
    wall(-LIMIT, i, -LIMIT, j, 1.4, 1.5);
    wall(LIMIT, i, LIMIT, j, 1.4, 1.5);
  }

  // trees: outside the ring road, and in the gaps
  const clear = (x, y) => {
    if (Math.abs(Math.abs(x) - R) < 14 && Math.abs(y) < R + 8) return false;
    if (Math.abs(Math.abs(y) - R) < 14 && Math.abs(x) < R + 8) return false;
    if (Math.abs(x) < 12 || Math.abs(y) < 12) return false; // cross roads
    if (x > 30 && y > 150 && y < 250) return false; // main street
    if (x < -55 && x > -345 && y > 55 && y < 335) return false; // stunt park
    if (x < -50 && x > -350 && y < -50 && y > -350) return false; // dirt yard
    if (x > 25 && y > -215 && y < -185) return false; // runway
    if (Math.abs(x) < 36 && Math.abs(y) < 36) return false; // plaza
    if (x > 120 && x < 290 && y < -100 && y > -260) return false; // crash zone props
    return Math.abs(x) < LIMIT - 8 && Math.abs(y) < LIMIT - 8;
  };
  let placed = 0;
  for (let tries = 0; placed < 170 && tries < 5000; tries++) {
    const x = (rnd() * 2 - 1) * (LIMIT - 10), y = (rnd() * 2 - 1) * (LIMIT - 10);
    if (!clear(x, y)) continue;
    if (trees.some((t) => Math.hypot(t.p[0] - x, t.p[1] - y) < 9)) continue;
    tree(x, y, rnd() < 0.35 ? 1 : 0, 0.8 + rnd() * 0.5);
    placed++;
  }
  return { flats, lines, solids, trees, spawns, mats: MATS };
}

/** Top-down SVG map (also used for the in-game minimap costume). */
export function mapSVG(W, { scale = W / (2 * LIMIT + 20), bg = '#88b35a', detail = true } = {}) {
  const X = (x) => r2(W / 2 + x * scale), Y = (y) => r2(W / 2 - y * scale);
  const { flats: F, solids: S, trees: T } = buildWorld();
  const col = (m) => MATS[m].rgb;
  let s = `<rect width="${W}" height="${W}" fill="${bg}"/>`;
  for (const f of F) s += `<polygon points="${f.p.map(([x, y]) => `${X(x)},${Y(y)}`).join(' ')}" fill="${col(f.mat)}"/>`;
  for (const o of S) {
    const top = o.faces.reduce((a, f) => (f.n[2] > (a ? a.n[2] : -2) ? f : a), null);
    const foot = [...o.faces.flatMap((f) => f.ids)].map((i) => o.verts[i]);
    // footprint: convex hull of the vertices on the ground
    const pts = hull(foot.map(([x, y]) => [x, y]));
    s += `<polygon points="${pts.map(([x, y]) => `${X(x)},${Y(y)}`).join(' ')}" fill="${col(top.mat)}" stroke="#333" stroke-width="${detail ? 0.6 : 0.3}"/>`;
  }
  if (detail) for (const t of T) s += `<circle cx="${X(t.p[0])}" cy="${Y(t.p[1])}" r="${Math.max(1, 3 * scale * t.size)}" fill="${t.kind ? '#2f6b3a' : '#3f8a3a'}"/>`;
  return s;
}
function hull(P) {
  const p = [...P].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return [...lo.slice(0, -1), ...up.slice(0, -1)];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const w = buildWorld();
  const tris = w.solids.reduce((s, o) => s + o.faces.reduce((a, f) => a + f.ids.length - 2, 0), 0);
  console.log(`${w.flats.length} flats, ${w.lines.length} lines, ${w.solids.length} solids (${tris} triangles), ${w.trees.length} trees`);
  if (process.argv[2]) {
    const fs = await import('node:fs');
    fs.writeFileSync(process.argv[2], `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900">${mapSVG(900)}</svg>`);
  }
}
