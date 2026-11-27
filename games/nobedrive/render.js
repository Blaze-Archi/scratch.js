// NOBE DRIVE renderer: a 3D view drawn with costume stamps and the pen, written in the scratch.js
// dialect (used by the main sprite).
//
// Triangles: Scratch can only scale a costume evenly and turn it, so every triangle is drawn as two
// right triangles (split at the foot of the altitude onto its longest side). A right triangle is
// fixed by one angle: costume k of a set is the right triangle with angle 2k degrees, hypotenuse
// 100 px. Its rotation centre is at one end of the hypotenuse, so "go to" that corner, point along
// the hypotenuse, set the size to its length, stamp. Colours come from three costume sets (white,
// pastel, vivid) through the colour and brightness effects.
//
// The camera never rolls and keeps a fixed pitch per camera mode, so the sky and the grass are the
// stage backdrop and the distant hills are a strip of 4 costumes that slides with the heading. On
// top: the flat ground patches (roads, yards), painted road lines, then every object (solids, props,
// the truck) far to near from depth buckets (the painter's algorithm), then the HUD.

const FOCAL = 343; // 70 degree field of view across the 480 px stage
const NEAR = 0.5; // near clipping plane (metres)
// screen clipping rectangle: a little bigger than the stage, and no bigger, because Scratch will not
// draw a costume over 1.5 stages wide: a triangle costume's hypotenuse can be at most 679 px, so
// every side of a triangle drawn (at most this rectangle's diagonal, 650 px) has to stay under it
const CLIP_X = 258;
const CLIP_Y = 198;
// draw distances: set by the quality level (setQuality); the game lowers it when frames run slow
let quality = 2;
let drawFar = 165; // solids (they fade out over the last quarter or so)
let flatFar = 260; // ground patches
let lineFar = 110; // painted road lines
const GATHER_EVERY = 6; // frames between rebuilding the list of things that could be in view
const BUCKETS = 48;
const BUCKET_M = 5;

// ------------------------------------------------------------------ camera (set by setCamera)
let camX = 0;
let camY = 0;
let camZ = 2;
let camYaw = 0; // degrees, clockwise from north
let camPitch = 12; // degrees down
let crx = 1; // right axis (horizontal)
let cry = 0;
let cfx = 0; // forward axis
let cfy = 1;
let cfz = 0;
let cux = 0; // up axis
let cuy = 0;
let cuz = 1;
// a point in camera space (results of toCamera)
let kx = 0;
let ky = 0;
let kz = 0;

/** Quality 2: everything. 1: shorter draw distances, fewer props, lines and windows, no shadow.
 * 0: short distances, few props, no road lines, windows or hills, only the truck's main outlines. */
function setQuality(q) {
  quality = q;
  if (q >= 2) {
    drawFar = 165 * farK;
    flatFar = 260;
    propK = 1;
    lineFar = 110;
    decoFar = 95;
    gridNear = 70;
    gridFar = 190;
  } else if (q === 1) {
    drawFar = 120 * farK;
    flatFar = 190;
    propK = 0.62;
    lineFar = 60;
    decoFar = 50;
    gridNear = 40;
    gridFar = 120;
  } else {
    drawFar = 85 * farK;
    flatFar = 140;
    propK = 0.35;
    lineFar = 0;
    decoFar = 0;
    gridNear = 0;
    gridFar = 80;
  }
  gatherAt = -99;
}

let frameNo = 0;
let drawCalls = 0;
let nFlat = 0; // counters for profiling
let nSolid = 0;
let nTree = 0;
let nTri = 0;
let nClip = 0;
let nDeco = 0;
let dbgR = 0; // renderer profiling switches: 1 no flats, 2 no solids, 4 no decos, 8 no props, 16 no lines, 32 no truck
let triBase = 2; // costume of angle 0 in the current colour set
let triBaseS = 2; // ... in its small-triangle set
let triRgb = 0; // the colour as a pen colour (tiny triangles are pen strokes) ...
let triShade = 0; // ... and its brightness change
const SMALL_TRI = 48; // hypotenuses (px) under this use the small-triangle costumes
const MIN_TRI = 4.8; // ... and under this are too small to stamp

function setCamera(x, y, z, yaw, pitch) {
  camX = x;
  camY = y;
  camZ = z;
  camYaw = yaw;
  camPitch = pitch;
  const ps = sind(yaw);
  const pc = cosd(yaw);
  const ts = sind(pitch);
  const tc = cosd(pitch);
  crx = pc;
  cry = 0 - ps;
  cfx = ps * tc;
  cfy = pc * tc;
  cfz = 0 - ts;
  cux = ps * ts;
  cuy = pc * ts;
  cuz = tc;
}

function toCamera(x, y, z) {
  const dx = x - camX;
  const dy = y - camY;
  const dz = z - camZ;
  kx = dx * crx + dy * cry;
  ky = dx * cux + dy * cuy + dz * cuz;
  kz = dx * cfx + dy * cfy + dz * cfz;
}

// ------------------------------------------------------------------ triangles

/** Stamp the screen triangle (x1, y1) (x2, y2) (x3, y3) if it is counter-clockwise (faces us). */
function tri(x1, y1, x2, y2, x3, y3) {
  const ux = x2 - x1;
  const uy = y2 - y1;
  const vx = x3 - x1;
  const vy = y3 - y1;
  const s = ux * vy - uy * vx;
  if (s > 0.5) {
    const d12 = ux * ux + uy * uy;
    const d13 = vx * vx + vy * vy;
    const d23 = (x3 - x2) * (x3 - x2) + (y3 - y2) * (y3 - y2);
    if (d23 >= d12 && d23 >= d13) triCore(x1, y1, x2, y2, x3, y3, s, d12, d13, d23);
    else if (d13 >= d12) triCore(x2, y2, x3, y3, x1, y1, s, d23, d12, d13);
    else triCore(x3, y3, x1, y1, x2, y2, s, d13, d23, d12);
  }
}

/** A triangle too small to stamp: a pen stroke along its longest side BC, lifted half way towards A
 * and as thick as the triangle is high (a thin sliver stays a thin bar). */
function tinyTri(ax, ay, bx, by, cx, cy, s, dbc) {
  const d = triShade * 2.55;
  const r = Math.max(0, Math.min(255, Math.floor(triRgb / 65536) + d));
  const g = Math.max(0, Math.min(255, (Math.floor(triRgb / 256) % 256) + d));
  const b = Math.max(0, Math.min(255, (triRgb % 256) + d));
  setPenColor(rgb(r, g, b));
  const h = s / Math.sqrt(dbc);
  // half the way from A's foot on BC to A
  const t = ((ax - bx) * (cx - bx) + (ay - by) * (cy - by)) / dbc;
  const ox = (ax - bx - t * (cx - bx)) * 0.5;
  const oy = (ay - by - t * (cy - by)) * 0.5;
  setPenSize(h + 0.5);
  switchCostume(C_BIG);
  goToXY(bx + ox, by + oy);
  penDown();
  goToXY(cx + ox, cy + oy);
  penUp();
  drawCalls++;
}

/** A, B, C counter-clockwise with BC the longest side; dab = |AB|^2, dca = |CA|^2, dbc = |BC|^2,
 * s = twice the area. Two right-triangle stamps: one on AB, one on CA. */
function triCore(ax, ay, bx, by, cx, cy, s, dab, dca, dbc) {
  if (dbc < 36) {
    tinyTri(ax, ay, bx, by, cx, cy, s, dbc);
    return;
  }
  // the angles at B and C (law of cosines: 2 (A - B).(C - B) = dab + dbc - dca)
  const beta = atand((s + s) / (dab + dbc - dca));
  const gamma = atand((s + s) / (dca + dbc - dab));
  // Scratch direction of B -> C, turned half way round
  let e = -90 - atand((cy - by) / (cx - bx));
  if (cx < bx) e += 180;
  const lab = Math.sqrt(dab);
  const lca = Math.sqrt(dca);
  if (lab > MIN_TRI) {
    switchCostume(C_BIG);
    goToXY(ax, ay);
    if (lab < SMALL_TRI) switchCostume(triBaseS + Math.round((90 - beta) / TRIS_STEP));
    else switchCostume(triBase + Math.round((90 - beta) / TRI_STEP));
    setSize(lab);
    pointInDirection(e - beta);
    stamp();
  }
  if (lca > MIN_TRI) {
    switchCostume(C_BIG);
    goToXY(cx, cy);
    if (lca < SMALL_TRI) switchCostume(triBaseS + Math.round(gamma / TRIS_STEP));
    else switchCostume(triBase + Math.round(gamma / TRI_STEP));
    setSize(lca);
    pointInDirection(e + gamma);
    stamp();
  }
  drawCalls += 2;
  nTri++;
}

/** Colour for the next triangles: costume set, colour effect, brightness effect; and the same
 * colour for the pen (its RGB before shading, and the shading) for triangles too small to stamp. */
function paint(base, hue, bright, rgbc, shade) {
  triBase = base;
  triBaseS = C_TRIS + ((base - C_TRI_WHITE) / TRI_COUNT) * TRIS_COUNT;
  triRgb = rgbc;
  triShade = shade;
  setEffect('color', hue);
  setEffect('brightness', bright);
}

// ------------------------------------------------------------------ polygons with clipping
// Camera-space vertices go into pgx/pgy/pgz (polyAdd); polyDraw clips them at the near plane, projects
// them, clips them to the screen if they stick out, and fills the result as a fan of triangles.
const pgx = [];
const pgy = [];
const pgz = [];
const ox = []; // screen polygon
const oy = [];
const tx = []; // scratch for the screen clipper
const ty = [];

function polyStart() {
  pgx.length = 0;
  pgy.length = 0;
  pgz.length = 0;
}

function polyAdd(x, y, z) {
  pgx.push(x);
  pgy.push(y);
  pgz.push(z);
}

let outL = false; // which screen edges the polygon crosses
let outR = false;
let outB = false;
let outT = false;

function polyDraw() {
  const n = pgx.length;
  ox.length = 0;
  oy.length = 0;
  outL = false;
  outR = false;
  outB = false;
  outT = false;
  for (let i = 0; i < n; i++) {
    const az = pgz[i];
    const j = (i + 1) % n;
    const bz = pgz[j];
    if (az >= NEAR) project(pgx[i], pgy[i], az);
    if ((az >= NEAR) !== (bz >= NEAR)) {
      // the edge crosses the near plane
      const t = (NEAR - az) / (bz - az);
      project(pgx[i] + (pgx[j] - pgx[i]) * t, pgy[i] + (pgy[j] - pgy[i]) * t, NEAR);
    }
  }
  if (outR || outL || outT || outB) nClip++;
  if (outR) clipEdge(1, 0, CLIP_X);
  if (outL) clipEdge(-1, 0, CLIP_X);
  if (outT) clipEdge(0, 1, CLIP_Y);
  if (outB) clipEdge(0, -1, CLIP_Y);
  const m = ox.length;
  for (let i = 2; i < m; i++) tri(ox[0], oy[0], ox[i - 1], oy[i - 1], ox[i], oy[i]);
}

function project(x, y, z) {
  const sx = (FOCAL * x) / z;
  const sy = (FOCAL * y) / z;
  ox.push(sx);
  oy.push(sy);
  if (sx > CLIP_X) outR = true;
  else if (sx < 0 - CLIP_X) outL = true;
  if (sy > CLIP_Y) outT = true;
  else if (sy < 0 - CLIP_Y) outB = true;
}

/** Sutherland-Hodgman against one screen edge: keep the side where x * ex + y * ey <= lim. */
function clipEdge(ex, ey, lim) {
  const n = ox.length;
  if (n > 0) {
    tx.length = 0;
    ty.length = 0;
    let px2 = ox[n - 1];
    let py2 = oy[n - 1];
    let dp = px2 * ex + py2 * ey - lim;
    for (let i = 0; i < n; i++) {
      const cx = ox[i];
      const cy = oy[i];
      const dc = cx * ex + cy * ey - lim;
      if ((dp <= 0) !== (dc <= 0)) {
        const t = dp / (dp - dc);
        tx.push(px2 + (cx - px2) * t);
        ty.push(py2 + (cy - py2) * t);
      }
      if (dc <= 0) {
        tx.push(cx);
        ty.push(cy);
      }
      px2 = cx;
      py2 = cy;
      dp = dc;
    }
    ox.length = 0;
    oy.length = 0;
    for (let i = 0; i < tx.length; i++) {
      ox.push(tx[i]);
      oy.push(ty[i]);
    }
  }
}

// ------------------------------------------------------------------ pen helpers

/** Pen line between two camera-space points (clipped at the near plane), width in metres. */
function line3(ax, ay, az, bx, by, bz, width) {
  if (az >= NEAR || bz >= NEAR) {
    let x0 = ax;
    let y0 = ay;
    let z0 = az;
    let x1 = bx;
    let y1 = by;
    let z1 = bz;
    if (z0 < NEAR) {
      const t = (NEAR - z0) / (z1 - z0);
      x0 += (x1 - x0) * t;
      y0 += (y1 - y0) * t;
      z0 = NEAR;
    } else if (z1 < NEAR) {
      const t = (NEAR - z1) / (z0 - z1);
      x1 += (x0 - x1) * t;
      y1 += (y0 - y1) * t;
      z1 = NEAR;
    }
    setPenSize(Math.min(70, (FOCAL * width * 2) / (z0 + z1) + 0.6));
    switchCostume(C_BIG);
    goToXY((FOCAL * x0) / z0, (FOCAL * y0) / z0);
    penDown();
    goToXY((FOCAL * x1) / z1, (FOCAL * y1) / z1);
    penUp();
    drawCalls += 2;
  }
}

// ================================================================== the truck
// The visual mesh is pinned to the physics nodes. In rigid mode the body keeps its shape, so the
// mesh is posed once (in the rigid frame, whenever the physics takes a new rest shape) and moved as
// a whole: one 3x3 matrix per frame. In nobe mode every vertex is mixed from its nodes each frame.
const tvx = []; // vertices in the rigid frame
const tvy = [];
const tvz = [];
const tqnx = []; // quad normals and centres in the rigid frame
const tqny = [];
const tqnz = [];
const tqcx = [];
const tqcy = [];
const tqcz = [];
let tvVersion = -1;
const tcx = []; // vertices in camera space this frame
const tcy = [];
const tcz = [];
const tsx = []; // ... on the screen
const tsy = [];
const tok = []; // 1: in front of the camera and on the screen
const tdone = [];
const ncx = []; // body nodes in camera space (nobe mode)
const ncy = [];
const ncz = [];
const qvis = []; // quad faces the camera
const qflip = []; // two-sided quad seen from its back: drawn the other way round
let beamView = 0; // beam camera: 0 off, 1 beams over the truck, 2 beams only
const qlit = []; // quad's sunlight (-1..1)
const ohead = []; // outlines drawn after quad q this frame: first outline (1-based, 0 = none)
const onext = []; // ... and the next one after outline o
let truckRigid = false;
let partsRigid = false; // rigid mode with every part in place: the parts move with the body too
let m00 = 1; // rigid frame -> camera space: M v + mt
let m01 = 0;
let m02 = 0;
let m10 = 0;
let m11 = 1;
let m12 = 0;
let m20 = 0;
let m21 = 0;
let m22 = 1;
let mt0 = 0;
let mt1 = 0;
let mt2 = 0;
let sideView = false; // the camera looks at a side of the truck
let nearSide = 1; // 1 = left, 2 = right
const wangle = [0, 0, 0, 0]; // tyre spin (degrees)

function truckRenderInit() {
  // (Scratch lists only grow with push: assigning past the end does nothing)
  tvx.length = 0;
  tvy.length = 0;
  tvz.length = 0;
  tcx.length = 0;
  tcy.length = 0;
  tcz.length = 0;
  tsx.length = 0;
  tsy.length = 0;
  tok.length = 0;
  tdone.length = 0;
  for (let i = 0; i < TV_COUNT; i++) {
    tvx.push(TV_X[i]);
    tvy.push(TV_Y[i]);
    tvz.push(TV_Z[i]);
    tcx.push(0);
    tcy.push(0);
    tcz.push(1);
    tsx.push(0);
    tsy.push(0);
    tok.push(0);
    tdone.push(-1);
  }
  qvis.length = 0;
  qlit.length = 0;
  ohead.length = 0;
  onext.length = 0;
  for (let o = 0; o < TO_COUNT; o++) onext.push(0);
  tqnx.length = 0;
  tqny.length = 0;
  tqnz.length = 0;
  tqcx.length = 0;
  tqcy.length = 0;
  tqcz.length = 0;
  for (let q = 0; q < TQ_COUNT; q++) {
    qvis.push(0);
    qflip.push(0);
    qlit.push(0);
    ohead.push(0);
    tqnx.push(TQ_NX[q]);
    tqny.push(TQ_NY[q]);
    tqnz.push(TQ_NZ[q]);
    tqcx.push(TQ_CX[q]);
    tqcy.push(TQ_CY[q]);
    tqcz.push(TQ_CZ[q]);
  }
  ncx.length = 0;
  ncy.length = 0;
  ncz.length = 0;
  for (let i = 0; i < VN_COUNT + PN_COUNT; i++) {
    ncx.push(0);
    ncy.push(0);
    ncz.push(1);
  }
  tvVersion = -1;
}

/** The visual mesh in the rigid frame, from where the nodes are now. */
function rebuildTruckShape() {
  for (let v = 0; v < TV_COUNT; v++) {
    let x = 0;
    let y = 0;
    let z = 0;
    const end = TV_P0[v] + TV_PN[v];
    for (let k = TV_P0[v]; k < end; k++) {
      const n = TP_N[k - 1] - 1;
      const w = TP_W[k - 1];
      x += px[n] * w;
      y += py[n] * w;
      z += pz[n] * w;
    }
    x -= mcx;
    y -= mcy;
    z -= mcz;
    tvx[v] = x * mrx + y * mry + z * mrz;
    tvy[v] = x * mfx + y * mfy + z * mfz;
    tvz[v] = x * mux + y * muy + z * muz;
  }
  for (let q = 0; q < TQ_COUNT; q++) {
    const a = TQ_A[q] - 1;
    const b = TQ_B[q] - 1;
    const c = TQ_C[q] - 1;
    const d = TQ_D[q] - 1;
    const ux = tvx[c] - tvx[a];
    const uy = tvy[c] - tvy[a];
    const uz = tvz[c] - tvz[a];
    const vx = tvx[d] - tvx[b];
    const vy = tvy[d] - tvy[b];
    const vz = tvz[d] - tvz[b];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) + 0.000001;
    tqnx[q] = nx / l;
    tqny[q] = ny / l;
    tqnz[q] = nz / l;
    tqcx[q] = (tvx[a] + tvx[b] + tvx[c] + tvx[d]) * 0.25;
    tqcy[q] = (tvy[a] + tvy[b] + tvy[c] + tvy[d]) * 0.25;
    tqcz[q] = (tvz[a] + tvz[b] + tvz[c] + tvz[d]) * 0.25;
  }
  tvVersion = shapeVersion;
}

/** Camera-space and screen position of visual vertex v (computed once per frame). */
function tvert(v) {
  if (tdone[v] !== frameNo) {
    tdone[v] = frameNo;
    let x = 0;
    let y = 0;
    let z = 0;
    if (truckRigid && (TV_DYN[v] === 0 || partsRigid)) {
      const a = tvx[v];
      const b = tvy[v];
      const c = tvz[v];
      x = m00 * a + m01 * b + m02 * c + mt0;
      y = m10 * a + m11 * b + m12 * c + mt1;
      z = m20 * a + m21 * b + m22 * c + mt2;
    } else {
      const end = TV_P0[v] + TV_PN[v];
      for (let k = TV_P0[v]; k < end; k++) {
        const n = TP_N[k - 1] - 1;
        const w = TP_W[k - 1];
        x += ncx[n] * w;
        y += ncy[n] * w;
        z += ncz[n] * w;
      }
    }
    tcx[v] = x;
    tcy[v] = y;
    tcz[v] = z;
    tok[v] = 0;
    if (z >= NEAR) {
      const sx = (FOCAL * x) / z;
      const sy = (FOCAL * y) / z;
      tsx[v] = sx;
      tsy[v] = sy;
      if (Math.abs(sx) < CLIP_X && Math.abs(sy) < CLIP_Y) tok[v] = 1;
    }
  }
}

/** Where the truck is this frame: its frame relative to the camera, which faces see us. */
function poseTruck() {
  truckRigid = rigid;
  partsRigid = rigid && !gateOpen && boltsTorn === 0 && partSettle === 0;
  let rx = mrx;
  let ry = mry;
  let rz = mrz;
  let fx = mfx;
  let fy = mfy;
  let fz = mfz;
  let ux = mux;
  let uy = muy;
  let uz = muz;
  let ox2 = mcx;
  let oy2 = mcy;
  let oz2 = mcz;
  // the nodes in camera space (nobe mode poses every vertex from them; rigid mode the loose parts')
  if (!partsRigid || beamView > 0) {
    for (let i = 0; i < nodeCount + partCount; i++) {
      toCamera(px[i], py[i], pz[i]);
      ncx[i] = kx;
      ncy[i] = ky;
      ncz[i] = kz;
    }
  }
  if (truckRigid) {
    if (tvVersion !== shapeVersion) rebuildTruckShape();
  } else {
    // nobe mode: the frame from the floor nodes
    rx = rgtX;
    ry = rgtY;
    rz = rgtZ;
    fx = fwdX;
    fy = fwdY;
    fz = fwdZ;
    ux = upX;
    uy = upY;
    uz = upZ;
    ox2 = carX;
    oy2 = carY;
    oz2 = carZ;
  }
  m00 = crx * rx + cry * ry;
  m01 = crx * fx + cry * fy;
  m02 = crx * ux + cry * uy;
  m10 = cux * rx + cuy * ry + cuz * rz;
  m11 = cux * fx + cuy * fy + cuz * fz;
  m12 = cux * ux + cuy * uy + cuz * uz;
  m20 = cfx * rx + cfy * ry + cfz * rz;
  m21 = cfx * fx + cfy * fy + cfz * fz;
  m22 = cfx * ux + cfy * uy + cfz * uz;
  toCamera(ox2, oy2, oz2);
  mt0 = kx;
  mt1 = ky;
  mt2 = kz;
  // the camera in the truck's frame: which faces look at it, and how the sun lights them
  const dx = camX - ox2;
  const dy = camY - oy2;
  const dz = camZ - oz2;
  const cx = dx * rx + dy * ry + dz * rz;
  const cy = dx * fx + dy * fy + dz * fz;
  const cz = dx * ux + dy * uy + dz * uz;
  const sx = SUN_X * rx + SUN_Y * ry + SUN_Z * rz;
  const sy = SUN_X * fx + SUN_Y * fy + SUN_Z * fz;
  const sz = SUN_X * ux + SUN_Y * uy + SUN_Z * uz;
  for (let q = 0; q < TQ_COUNT; q++) {
    let nx = tqnx[q];
    let ny = tqny[q];
    let nz = tqnz[q];
    let qx2 = tqcx[q];
    let qy2 = tqcy[q];
    let qz2 = tqcz[q];
    if (!truckRigid) {
      nx = TQ_NX[q];
      ny = TQ_NY[q];
      nz = TQ_NZ[q];
      qx2 = TQ_CX[q];
      qy2 = TQ_CY[q];
      qz2 = TQ_CZ[q] - TRUCK_OZ;
    }
    // (the same test as the screen winding in tri(), so an outline is never drawn for a face that
    // is not; in nobe mode it uses the rest shape, close enough for a slightly bent body)
    qvis[q] = 0;
    qflip[q] = 0;
    if (TQ_DYN[q] > 0 && !partsRigid) {
      // on a part (it moves on its own): which way it faces on the screen
      const a = TQ_A[q] - 1;
      const b = TQ_B[q] - 1;
      const c = TQ_C[q] - 1;
      const d = TQ_D[q] - 1;
      tvert(a);
      tvert(b);
      tvert(c);
      tvert(d);
      let area = 1;
      if (tcz[a] >= NEAR && tcz[b] >= NEAR && tcz[c] >= NEAR && tcz[d] >= NEAR) {
        area = (tsx[c] - tsx[a]) * (tsy[d] - tsy[b]) - (tsy[c] - tsy[a]) * (tsx[d] - tsx[b]);
      }
      if (area > 0) qvis[q] = 1;
      else if (TQ_DYN[q] === 2) {
        qvis[q] = 1;
        qflip[q] = 1;
      }
    } else if ((cx - qx2) * nx + (cy - qy2) * ny + (cz - qz2) * nz > 0) qvis[q] = 1;
    qlit[q] = nx * sx + ny * sy + nz * sz;
    ohead[q] = 0;
  }
  // each outline goes after the last visible face next to it: faces drawn later hide it where they
  // cover it (outlines are visited backwards so each face's list comes out in their order)
  for (let o = TO_COUNT - 1; o >= 0; o--) {
    if (quality > 0 || TO_DETAIL[o] === 0) {
      let own = -1;
      for (let f = TO_F0[o]; f < TO_F0[o] + TO_FN[o]; f++) {
        const q = TOF[f - 1] - 1;
        if (qvis[q] === 1 && q > own) own = q;
      }
      if (own >= 0) {
        onext[o] = ohead[own];
        ohead[own] = o + 1;
      }
    }
  }
  sideView = Math.abs(cx) > 0.7 * Math.abs(cy);
  nearSide = 2;
  if (cx < 0) nearSide = 1;
}

function drawQuad(q) {
  const a = TQ_A[q] - 1;
  let b = TQ_B[q] - 1;
  const c = TQ_C[q] - 1;
  let d = TQ_D[q] - 1;
  tvert(a);
  tvert(b);
  tvert(c);
  tvert(d);
  const m = TQ_MAT[q] - 1;
  paint(TM_COS[m], TM_HUE[m], TM_BRIGHT[m] + TM_SHADE[m] * qlit[q], TM_RGB[m], TM_SHADE[m] * qlit[q]);
  if (qflip[q] === 1) {
    // a two-sided part seen from behind: the same quad, wound the other way
    const t = b;
    b = d;
    d = t;
  }
  if (tok[a] + tok[b] + tok[c] + tok[d] === 4) {
    tri(tsx[a], tsy[a], tsx[b], tsy[b], tsx[c], tsy[c]);
    tri(tsx[a], tsy[a], tsx[c], tsy[c], tsx[d], tsy[d]);
  } else {
    polyStart();
    polyAdd(tcx[a], tcy[a], tcz[a]);
    polyAdd(tcx[b], tcy[b], tcz[b]);
    polyAdd(tcx[c], tcy[c], tcz[c]);
    polyAdd(tcx[d], tcy[d], tcz[d]);
    polyDraw();
  }
  if (ohead[q] > 0) drawEdges(q);
}

/** The outlines that go after quad q: pen polylines (black ones: the costume's 5 px strokes). */
function drawEdges(q) {
  switchCostume(C_BIG);
  let o = ohead[q];
  while (o > 0) {
    const p0 = TO_P0[o - 1];
    const end = p0 + TO_PN[o - 1];
    let front = true;
    for (let k = p0; k < end; k++) {
      const v = TOP[k - 1] - 1;
      tvert(v);
      if (tcz[v] < NEAR) front = false;
    }
    if (front) {
      const v0 = TOP[p0 - 1] - 1;
      setPenColor(TO_RGB[o - 1]);
      setPenSize((FOCAL * TO_W[o - 1]) / tcz[v0] + 0.6);
      goToXY(tsx[v0], tsy[v0]);
      penDown();
      for (let k = p0 + 1; k < end; k++) {
        const v = TOP[k - 1] - 1;
        goToXY(tsx[v], tsy[v]);
      }
      penUp();
      drawCalls += TO_PN[o - 1];
    }
    o = onext[o - 1];
  }
}

/** The visible quads of draw group g. */
function drawGroup(g) {
  for (let q = TG_START[g] - 1; q < TG_START[g + 1] - 1; q++) {
    if (qvis[q] === 1) drawQuad(q);
  }
}

function drawWheel(w) {
  const k = VW_N[w];
  toCamera(px[k], py[k], pz[k]);
  if (kz > 1) {
    const hx = kx;
    const hy = ky;
    const hz = kz;
    // the axle (pointing right), turned with the steering on the front wheels
    let ax = mrx;
    let ay = mry;
    let az = mrz;
    if (!truckRigid) {
      ax = rgtX;
      ay = rgtY;
      az = rgtZ;
    }
    if (woff[w] === 1) {
      // a loose wheel: its own axle, tipping up as it falls over
      const f = wfall[w];
      ax = wax[w] * (1 - f);
      ay = way[w] * (1 - f);
      az = waz[w] * (1 - f) + f;
      const l = Math.sqrt(ax * ax + ay * ay + az * az) + 0.000001;
      ax /= l;
      ay /= l;
      az /= l;
    } else if (VW_STEER[w] === 1) {
      const c = cosd(steerAngle);
      const s = sind(steerAngle);
      let fx = mfx;
      let fy = mfy;
      let fz = mfz;
      if (!truckRigid) {
        fx = fwdX;
        fy = fwdY;
        fz = fwdZ;
      }
      ax = ax * c - fx * s;
      ay = ay * c - fy * s;
      az = az * c - fz * s;
    }
    const cx = ax * crx + ay * cry;
    const cy = ax * cux + ay * cuy + az * cuz;
    const cz = ax * cfx + ay * cfy + az * cfz;
    let along = (cx * hx + cy * hy + cz * hz) / Math.sqrt(hx * hx + hy * hy + hz * hz);
    // point the axle away from us: the far face is drawn on the costume's +x side
    let sgn = 1;
    if (along < 0) {
      sgn = -1;
      along = 0 - along;
    }
    const tilt = acosd(Math.min(1, along));
    let ai = Math.round(tilt / 16.4);
    if (ai > 5) ai = 5;
    const dx = (cx * hz - hx * cz) * sgn;
    const dy = (cy * hz - hy * cz) * sgn;
    let dir = 90 - atand(dy / dx);
    if (dx < 0) dir += 180;
    wangle[w] += (wspin[w] * 57.3) / WHEEL_R;
    const phase = Math.floor(wangle[w] / 90) % TYRE_PHASES;
    switchCostume(C_BIG);
    goToXY((FOCAL * hx) / hz, (FOCAL * hy) / hz);
    switchCostume(C_TYRE + ai * TYRE_PHASES + phase);
    setSize((FOCAL * WHEEL_R * 100) / (hz * TYRE_R));
    pointInDirection(dir);
    stamp();
    drawCalls++;
  }
}

/** The whole truck, in an order that is right from every usual angle. */
function drawTruck() {
  poseTruck();
  if (beamView === 2) {
    // beams only (and the wheels)
    clearEffects();
    for (let w = 0; w < wheelCount; w++) {
      if (woff[w] === 0) drawWheel(w);
    }
    drawBeams();
    return;
  }
  drawGroup(0); // underside
  clearEffects();
  for (let w = 0; w < wheelCount; w++) {
    if (woff[w] === 0 && !(sideView && VW_SIDE[w] === nearSide)) drawWheel(w);
  }
  drawGroup(1); // bed
  drawGroup(2); // sides and their lamps
  drawGroup(3); // front and tailgate and their lamps
  drawGroup(4); // dark wheel arches
  if (sideView) {
    // seen from the side, the near wheels stand in front of the body
    clearEffects();
    for (let w = 0; w < wheelCount; w++) {
      if (woff[w] === 0 && VW_SIDE[w] === nearSide) drawWheel(w);
    }
  }
  drawGroup(5); // cab and hood
  if (beamView === 1) drawBeams();
}

/** The beam camera: the node-beam truck as pen lines. Beams go from green to red with their
 * stress (stretch now, and how far they have bent), springs are blue, the parts' links grey. */
function drawBeams() {
  switchCostume(C_BIG);
  for (let i = 0; i < beamCount; i++) {
    const a = ba[i] - 1;
    const b = bb[i] - 1;
    if (ncz[a] > NEAR && ncz[b] > NEAR) {
      const dx = px[b] - px[a];
      const dy = py[b] - py[a];
      const dz = pz[b] - pz[a];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      let t = (Math.abs(d - bl[i]) / bl[i]) * 60 + (Math.abs(bl[i] - bl0[i]) / bl0[i]) * 12;
      if (t > 1) t = 1;
      let r = 510 * t;
      if (r > 255) r = 255;
      let g = 510 * (1 - t);
      if (g > 225) g = 225;
      setPenColor(rgb(r, g, 40));
      beamLine(a, b, 0.035);
    }
  }
  setPenColor(rgb(70, 150, 255));
  for (let i = 0; i < springCount; i++) {
    if (salive[i] === 1) beamLine(sa[i] - 1, sb[i] - 1, 0.05);
  }
  for (let k = 0; k < linkCount; k++) {
    if (lon[k] === 1 && lkind[k] !== 1 && lkind[k] !== 4) {
      setPenColor(rgb(200, 200, 210));
      if (lkind[k] >= 2) setPenColor(rgb(255, 200, 60)); // latches and bolts
      beamLine(la[k] - 1, lb[k] - 1, 0.025);
    }
  }
  // the nodes
  setPenColor(rgb(255, 255, 255));
  for (let i = 0; i < nodeCount + partCount; i++) {
    if (ncz[i] > NEAR) {
      setPenSize((FOCAL * 0.09) / ncz[i] + 1);
      goToXY((FOCAL * ncx[i]) / ncz[i], (FOCAL * ncy[i]) / ncz[i]);
      penDown();
      penUp();
    }
  }
}

/** A pen line between nodes a and b (their camera positions in ncx...), width w metres. */
function beamLine(a, b, w) {
  if (ncz[a] > NEAR && ncz[b] > NEAR) {
    setPenSize((FOCAL * w * 2) / (ncz[a] + ncz[b]) + 0.8);
    goToXY((FOCAL * ncx[a]) / ncz[a], (FOCAL * ncy[a]) / ncz[a]);
    penDown();
    goToXY((FOCAL * ncx[b]) / ncz[b], (FOCAL * ncy[b]) / ncz[b]);
    penUp();
    drawCalls += 2;
  }
}

/** The truck's shadow: a quad on the ground under it, in a darker shade of the ground there
 * (solid, not see-through: see-through triangles overlap at their edges and show seams). */
function drawShadow() {
  const lift = carZ - 0.5;
  if (lift < 5) {
    const fl = Math.sqrt(fwdX * fwdX + fwdY * fwdY) + 0.001;
    const fx = (fwdX / fl) * 2.55;
    const fy = (fwdY / fl) * 2.55;
    const rx = fy * 0.4;
    const ry = 0 - fx * 0.4;
    const sx = carX + upX * 0.6;
    const sy = carY + upY * 0.6;
    // fainter as the truck rises
    paint(groundCos, groundHue, groundBright - 24 * (1 - lift / 5), groundRgb, -24 * (1 - lift / 5));
    polyStart();
    toCamera(sx - fx - rx, sy - fy - ry, 0.03);
    polyAdd(kx, ky, kz);
    toCamera(sx - fx + rx, sy - fy + ry, 0.03);
    polyAdd(kx, ky, kz);
    toCamera(sx + fx + rx, sy + fy + ry, 0.03);
    polyAdd(kx, ky, kz);
    toCamera(sx + fx - rx, sy + fy - ry, 0.03);
    polyAdd(kx, ky, kz);
    polyDraw();
  }
}

// ================================================================== the world
// Two maps share the world lists (map 1 first): curMap picks the range of flats, the section of the
// render grid and the big flats to look at.
let curMap = 2;
let rgBase = 0; // the map's first entry in RG_START (0-based)
let fl0 = 0; // its flats: [fl0, fl1) (0-based)
let fl1 = 0;
let bf0 = 0; // its big flats: BIG_FLATS[bf0 .. bf1) (0-based)
let bf1 = 0;
let decoFar = 62; // windows and doors on buildings are drawn out to here
let propK = 1; // props' draw distances are scaled by this
let gridNear = 70; // Gridmap: fine grid lines out to here, the bold ones out to gridFar
let gridFar = 190;
let farK = 1; // the city's draw distances are a little shorter (it has much more in view)
const wcx = []; // solid vertices in camera space and on the screen, cached per frame
const wcy = [];
const wcz = [];
const wsx = [];
const wsy = [];
const wok = [];
const wdone = [];
const bhead = []; // depth buckets: linked lists of items to draw, far to near
const bnext = [];
const bcode = [];
const bdepth = [];
const seenF = []; // gather pass that last looked at each flat, line, solid and prop
const seenL = [];
const seenS = [];
const seenP = [];
const keepF = []; // gather pass that kept each flat
const gFlat = []; // things that could be in view (rebuilt every few frames); flats in world order
const gLine = [];
const gSolid = [];
const gProp = [];
const pDown = []; // props: 1 = knocked over (lying the way it was pushed: pFallX, pFallY)
const pFallX = [];
const pFallY = [];
let gatherNo = 0;
let gatherAt = -99;
let gatherYaw = 0;
let gatherX = 0;
let gatherY = 0;
let truckDepth = 0;
// the ground under the truck (for its shadow): the last flat drawn that holds it, else the bare ground
let groundCos = 0;
let groundHue = 53;
let groundBright = -21;
let groundRgb = 0x74ad4c;

/** Get the renderer ready for map m (1 or 2). */
function worldRenderInit(m) {
  curMap = m;
  farK = 1;
  if (m === 2) farK = 0.88;
  setQuality(quality);
  rgBase = MAP_RG0[m - 1];
  fl0 = MAP_FL0[m - 1];
  fl1 = MAP_FL1[m - 1];
  bf0 = MAP_BF0[m - 1];
  bf1 = MAP_BF1[m - 1];
  wcx.length = 0;
  wcy.length = 0;
  wcz.length = 0;
  wsx.length = 0;
  wsy.length = 0;
  wok.length = 0;
  wdone.length = 0;
  for (let i = 0; i < SV_X.length; i++) {
    wcx.push(0);
    wcy.push(0);
    wcz.push(1);
    wsx.push(0);
    wsy.push(0);
    wok.push(0);
    wdone.push(-1);
  }
  bhead.length = 0;
  for (let b = 0; b < BUCKETS; b++) bhead.push(0);
  seenF.length = 0;
  seenL.length = 0;
  seenS.length = 0;
  seenP.length = 0;
  keepF.length = 0;
  for (let i = 0; i < FL_CX.length; i++) {
    seenF.push(-1);
    keepF.push(-1);
  }
  for (let i = 0; i < LN_AX.length; i++) seenL.push(-1);
  for (let i = 0; i < SO_CX.length; i++) seenS.push(-1);
  pDown.length = 0;
  pFallX.length = 0;
  pFallY.length = 0;
  for (let i = 0; i < PR_X.length; i++) {
    seenP.push(-1);
    pDown.push(0);
    pFallX.push(0);
    pFallY.push(0);
  }
  gatherAt = -99;
}

/** Depth bucket for camera depth z. */
function bucketOf(z) {
  let b = Math.floor(z / BUCKET_M);
  if (b < 0) b = 0;
  if (b > BUCKETS - 1) b = BUCKETS - 1;
  return b;
}

/** Queue an item at depth z: into its bucket, kept in order far to near. */
function queueItem(code, z) {
  const b = bucketOf(z);
  bcode.push(code);
  bdepth.push(z);
  bnext.push(0);
  const n = bcode.length;
  let k = bhead[b];
  if (k === 0 || bdepth[k - 1] <= z) {
    bnext[n - 1] = k;
    bhead[b] = n;
  } else {
    while (bnext[k - 1] > 0 && bdepth[bnext[k - 1] - 1] > z) k = bnext[k - 1];
    bnext[n - 1] = bnext[k - 1];
    bnext[k - 1] = n;
  }
}

/** Does solid s hide (part of) the truck? It cannot if the truck is in front of one of the solid's
 * faces that look at the camera: that face's plane then has the camera and the truck on one side
 * and the whole solid on the other. */
function solidHidesTruck(s) {
  const f0 = SO_F0[s];
  for (let f = f0; f < f0 + SO_FN[s]; f++) {
    const d = SF_D[f - 1];
    const nx = SF_NX[f - 1];
    const ny = SF_NY[f - 1];
    const nz = SF_NZ[f - 1];
    if (nx * camX + ny * camY + nz * camZ > d && nx * carX + ny * carY + nz * (carZ + 0.4) > d) return false;
  }
  return true;
}

/** In view? (centre x, y, z and radius r) Leaves the centre's camera depth in kz. */
function inView(x, y, z, r, far) {
  const dx = x - camX;
  const dy = y - camY;
  kz = dx * cfx + dy * cfy + (z - camZ) * cfz;
  if (kz < 0 - r || kz > far + r) return false;
  return Math.abs(dx * crx + dy * cry) < kz * 0.78 + r * 1.3;
}

/** Solid vertex v (0-based): camera space and screen, once per frame. */
function wvert(v) {
  if (wdone[v] !== frameNo) {
    wdone[v] = frameNo;
    toCamera(SV_X[v], SV_Y[v], SV_Z[v]);
    wcx[v] = kx;
    wcy[v] = ky;
    wcz[v] = kz;
    wok[v] = 0;
    if (kz >= NEAR) {
      const sx = (FOCAL * kx) / kz;
      const sy = (FOCAL * ky) / kz;
      wsx[v] = sx;
      wsy[v] = sy;
      if (Math.abs(sx) < CLIP_X && Math.abs(sy) < CLIP_Y) wok[v] = 1;
    }
  }
}

/** Is the point (x, y) inside flat f (a convex polygon, either winding)? */
function flatHolds(f, x, y) {
  let pos = false;
  let neg = false;
  const v0 = FL_V0[f];
  const n = FL_VN[f];
  for (let k = 0; k < n; k++) {
    const a = v0 + k;
    let b = a + 1;
    if (k === n - 1) b = v0;
    const c = (FV_X[b - 1] - FV_X[a - 1]) * (y - FV_Y[a - 1]) - (FV_Y[b - 1] - FV_Y[a - 1]) * (x - FV_X[a - 1]);
    if (c > 0) pos = true;
    else if (c < 0) neg = true;
  }
  return !(pos && neg);
}

/** Ground patch f: corners straight to the screen when they are all on it, else clipped. */
function drawFlat(f) {
  nFlat++;
  // the truck's shadow takes the colour of the last patch drawn under it
  if (Math.abs(FL_CX[f] - carX) < FL_R[f] && Math.abs(FL_CY[f] - carY) < FL_R[f]) {
    if (flatHolds(f, carX, carY)) {
      groundCos = FL_COS[f];
      groundHue = FL_HUE[f];
      groundBright = FL_BRIGHT[f];
      groundRgb = FL_RGB[f];
    }
  }
  paint(FL_COS[f], FL_HUE[f], FL_BRIGHT[f], FL_RGB[f], 0);
  polyStart();
  for (let k = FL_V0[f]; k < FL_V0[f] + FL_VN[f]; k++) {
    toCamera(FV_X[k - 1], FV_Y[k - 1], 0.02);
    polyAdd(kx, ky, kz);
  }
  polyDraw();
}

/** How far away solid s is still drawn: small things (parked cars, posts) and houses not as far. */
function solidFar(s) {
  if (SO_R[s] < 4.5) return drawFar * 0.38;
  if (SO_R[s] < 10) return drawFar * 0.72;
  return drawFar;
}

/** ... and flat f (patches in the grid, up to a block or two, only as far as the buildings on
 * them; the big ones, not in the grid, go out to flatFar). */
function flatFarOf(f) {
  return Math.min(flatFar, drawFar);
}

function drawSolid(s) {
  nSolid++;
  const far = solidFar(s);
  const depth = (SO_CX[s] - camX) * cfx + (SO_CY[s] - camY) * cfy + (SO_CZ[s] - camZ) * cfz;
  let fade = 0;
  if (depth > far * 0.73) fade = ((depth - far * 0.73) / (far * 0.27)) * 90;
  setEffect('ghost', fade);
  // windows: towers' (a few columns each) further out than lower buildings' (a grid of lines)
  let dFar = decoFar;
  if (SO_CZ[s] < 15) dFar = decoFar * 0.62;
  const deco = depth < dFar && decoFar > 0 && dbgR % 8 < 4;
  const decoAll = depth < dFar * 0.55; // floor lines too (else just the window columns)
  const f0 = SO_F0[s];
  for (let f = f0; f < f0 + SO_FN[s]; f++) {
    // faces that look at the camera
    if (SF_NX[f - 1] * camX + SF_NY[f - 1] * camY + SF_NZ[f - 1] * camZ > SF_D[f - 1]) {
      paint(SF_COS[f - 1], SF_HUE[f - 1], SF_BRIGHT[f - 1], SF_RGB[f - 1], 0);
      const k0 = SF_V0[f - 1];
      const end = k0 + SF_VN[f - 1];
      let ok = 0;
      for (let k = k0; k < end; k++) {
        const v = SFV[k - 1] - 1;
        wvert(v);
        ok += wok[v];
      }
      if (ok < end - k0) {
        // not all on the screen: still fine if all in front and small enough for every triangle to
        // fit a costume (its screen box; a corner behind the camera makes it huge)
        let x0 = 9999;
        let x1 = -9999;
        let y0 = 9999;
        let y1 = -9999;
        for (let k = k0; k < end; k++) {
          const v = SFV[k - 1] - 1;
          if (wcz[v] < NEAR) x0 = -99999;
          x0 = Math.min(x0, wsx[v]);
          x1 = Math.max(x1, wsx[v]);
          y0 = Math.min(y0, wsy[v]);
          y1 = Math.max(y1, wsy[v]);
        }
        if ((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0) < 420000) ok = end - k0;
      }
      if (ok === end - k0) {
        const a = SFV[k0 - 1] - 1;
        for (let k = k0 + 2; k < end; k++) {
          const b = SFV[k - 2] - 1;
          const c = SFV[k - 1] - 1;
          tri(wsx[a], wsy[a], wsx[b], wsy[b], wsx[c], wsy[c]);
        }
      } else {
        polyStart();
        for (let k = k0; k < end; k++) {
          const v = SFV[k - 1] - 1;
          polyAdd(wcx[v], wcy[v], wcz[v]);
        }
        polyDraw();
      }
      // windows and doors: pen lines on the face
      if (deco && SF_DN[f - 1] > 0) {
        const d0 = SF_D0[f - 1];
        let d1 = d0 + SF_DNF[f - 1];
        if (decoAll) d1 = d0 + SF_DN[f - 1];
        for (let k = d0; k < d1; k++) {
          nDeco++;
          setPenColor(DL_RGB[k - 1]);
          toCamera(DL_AX[k - 1], DL_AY[k - 1], DL_AZ[k - 1]);
          const ax = kx;
          const ay = ky;
          const az = kz;
          toCamera(DL_BX[k - 1], DL_BY[k - 1], DL_BZ[k - 1]);
          // (not right up against the camera, where a window would be a blob filling the screen)
          if (az > 2.5 && kz > 2.5) line3(ax, ay, az, kx, ky, kz, DL_W[k - 1]);
        }
      }
    }
  }
  setEffect('ghost', 0);
}

/** A billboard prop (a tree, a lamp, a cone ...); one knocked over lies on its side. */
function drawProp(t) {
  toCamera(PR_X[t], PR_Y[t], 0);
  if (kz > 1.2) {
    nTree++;
    const far = PR_FAR[t] * propK;
    let fade = 0;
    if (kz > far * 0.75) fade = ((kz - far * 0.75) / (far * 0.25)) * 90;
    setEffect('ghost', fade);
    switchCostume(C_BIG);
    goToXY((FOCAL * kx) / kz, (FOCAL * ky) / kz);
    switchCostume(PR_COS[t]);
    setSize((FOCAL * 100 * PR_S[t]) / (PROP_PXM * kz));
    if (pDown[t] === 0) pointInDirection(90);
    else if (pFallX[t] * crx + pFallY[t] * cry > 0) pointInDirection(174);
    else pointInDirection(6);
    stamp();
    drawCalls++;
    setEffect('ghost', 0);
  }
}

/** The distant hills: 4 pieces of a 360 degree strip, slid by the camera's heading. */
function drawHills() {
  clearEffects();
  const hy = FOCAL * tand(camPitch);
  for (let p = 0; p < 4; p++) {
    let a = p * 90 - camYaw;
    a = ((a % 360) + 540) % 360 - 180;
    const x = a * DEG_PX;
    if (x < 240 && x + HILLS_W > -240) {
      switchCostume(C_BIG);
      goToXY(x, hy);
      switchCostume(C_HILLS + p);
      setSize(100);
      pointInDirection(90);
      stamp();
      drawCalls++;
    }
  }
}

// ------------------------------------------------------------------ the Gridmap's ground grid
// Lines every 10 m near the camera and every 50 m further out, each clipped to the view (in camera
// space, Liang-Barsky) and drawn in pieces whose depth at most doubles, so the pen width stays right.
let lbT0 = 0;
let lbT1 = 1;

/** Clip the parameter range [lbT0, lbT1] to p t <= q. */
function lbClip(p, q) {
  if (p === 0) {
    if (q < 0) lbT1 = -1;
  } else {
    const r = q / p;
    if (p < 0) {
      if (r > lbT0) lbT0 = r;
    } else if (r < lbT1) lbT1 = r;
  }
}

function gridLine(ax, ay, bx, by, far, w) {
  toCamera(ax, ay, 0.03);
  const x0 = kx;
  const y0 = ky;
  const z0 = kz;
  toCamera(bx, by, 0.03);
  const dx = kx - x0;
  const dy = ky - y0;
  const dz = kz - z0;
  lbT0 = 0;
  lbT1 = 1;
  lbClip(0 - dz, z0 - NEAR - 0.2);
  lbClip(dz, far - z0);
  lbClip(dx - 0.8 * dz, 0.8 * z0 - x0);
  lbClip(0 - dx - 0.8 * dz, 0.8 * z0 + x0);
  lbClip(0 - dy - 0.56 * dz, y0 + 0.56 * z0);
  let ta = lbT0;
  while (ta < lbT1 - 0.0001) {
    const za = z0 + dz * ta;
    let tb = lbT1;
    if (dz > 0.001) tb = Math.min(lbT1, (za * 2.2 - z0) / dz);
    else if (dz < -0.001) tb = Math.min(lbT1, (za / 2.2 - z0) / dz);
    line3(x0 + dx * ta, y0 + dy * ta, za, x0 + dx * tb, y0 + dy * tb, z0 + dz * tb, w);
    ta = tb;
  }
}

/** Grid lines every `step` metres out to `far` (skipping the bold lines when `fine`). */
function gridLines(step, far, w, fine) {
  const sy = sind(camYaw);
  const cy2 = cosd(camYaw);
  const fx = camX + sy * far;
  const fy = camY + cy2 * far;
  const wx = cy2 * far;
  const wy = 0 - sy * far;
  const x0 = Math.max(0 - MAP_LIMIT, Math.min(camX, Math.min(fx - wx, fx + wx)));
  const x1 = Math.min(MAP_LIMIT, Math.max(camX, Math.max(fx - wx, fx + wx)));
  const y0 = Math.max(0 - MAP_LIMIT, Math.min(camY, Math.min(fy - wy, fy + wy)));
  const y1 = Math.min(MAP_LIMIT, Math.max(camY, Math.max(fy - wy, fy + wy)));
  for (let g = Math.ceil(x0 / step) * step; g <= x1; g += step) {
    if (!fine || g % 50 !== 0) gridLine(g, y0, g, y1, far, w);
  }
  for (let g = Math.ceil(y0 / step) * step; g <= y1; g += step) {
    if (!fine || g % 50 !== 0) gridLine(x0, g, x1, g, far, w);
  }
}

function drawGrid() {
  if (gridNear > 0) {
    setPenColor(rgb(136, 141, 132));
    gridLines(10, gridNear, 0.07, true);
  }
  setPenColor(rgb(232, 234, 226));
  gridLines(50, gridFar, 0.16, false);
}

/** Rebuild the lists of things that could be in view: the grid cells in a wedge a little wider
 * than the view, and in them what is within its kind's distance (they stay good for a few frames). */
function gatherView() {
  gatherNo++;
  gatherAt = frameNo;
  gatherYaw = camYaw;
  gatherX = camX;
  gatherY = camY;
  gFlat.length = 0;
  gLine.length = 0;
  gSolid.length = 0;
  gProp.length = 0;
  const far = drawFar + 25;
  const sy = sind(camYaw);
  const cy2 = cosd(camYaw);
  const fx = camX + sy * far;
  const fy = camY + cy2 * far;
  const wx = cy2 * far;
  const wy = 0 - sy * far;
  const x0 = Math.min(camX, Math.min(fx - wx, fx + wx));
  const x1 = Math.max(camX, Math.max(fx - wx, fx + wx));
  const y0 = Math.min(camY, Math.min(fy - wy, fy + wy));
  const y1 = Math.max(camY, Math.max(fy - wy, fy + wy));
  const c0 = Math.max(0, Math.floor((x0 - RG_X0) / RG_CELL));
  const c1 = Math.min(RG_N - 1, Math.floor((x1 - RG_X0) / RG_CELL));
  const r0 = Math.max(0, Math.floor((y0 - RG_X0) / RG_CELL));
  const r1 = Math.min(RG_N - 1, Math.floor((y1 - RG_X0) / RG_CELL));
  const half = RG_CELL * 0.71 + 12;
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const mx = RG_X0 + (c + 0.5) * RG_CELL - camX;
      const my = RG_X0 + (r + 0.5) * RG_CELL - camY;
      const d = mx * sy + my * cy2;
      if (d > 0 - half && d < far + half && Math.abs(mx * cy2 - my * sy) < d + half * 1.5) {
        const cell = rgBase + r * RG_N + c;
        // a cell lists its flats, then lines, solids and props: stop at the first kind it is too far for
        let stop = 50000;
        if (d - half > drawFar + 20) stop = 30000;
        if (d - half > lineFar + 20 && d - half > drawFar + 20) stop = 20000;
        if (d - half > 145 * propK && stop > 40000) stop = 40000;
        const end = RG_START[cell + 1];
        for (let j = RG_START[cell]; j < end; j++) {
          const code = RG_ITEM[j - 1];
          if (code >= stop) j = end;
          else if (code < 20000) {
            const i = code - 10001;
            if (seenF[i] !== gatherNo) {
              seenF[i] = gatherNo;
              if ((FL_CX[i] - camX) * sy + (FL_CY[i] - camY) * cy2 < flatFarOf(i) + 20 + FL_R[i]) keepF[i] = gatherNo;
            }
          } else if (code < 30000) {
            const i = code - 20001;
            if (seenL[i] !== gatherNo) {
              seenL[i] = gatherNo;
              const lx = (LN_AX[i] + LN_BX[i]) / 2 - camX;
              const ly = (LN_AY[i] + LN_BY[i]) / 2 - camY;
              let lf = lineFar + 20 + LN_R[i];
              if (LN_DET[i] > 0) lf = lineFar * 0.42 + 12 + LN_R[i];
              if (lx * lx + ly * ly < lf * lf) gLine.push(i);
            }
          } else if (code < 40000) {
            const i = code - 30001;
            if (seenS[i] !== gatherNo) {
              seenS[i] = gatherNo;
              const ox2 = SO_CX[i] - camX;
              const oy2 = SO_CY[i] - camY;
              const sf = solidFar(i) + 20 + SO_R[i];
              if (ox2 * ox2 + oy2 * oy2 < sf * sf) gSolid.push(i);
            }
          } else {
            const i = code - 40001;
            if (seenP[i] !== gatherNo) {
              seenP[i] = gatherNo;
              const ox2 = PR_X[i] - camX;
              const oy2 = PR_Y[i] - camY;
              const pf = PR_FAR[i] * propK + 15;
              if (ox2 * ox2 + oy2 * oy2 < pf * pf) gProp.push(i);
            }
          }
        }
      }
    }
  }
  // overlapping patches (a road across a yard) must always go in the same order, or they flicker
  for (let i = fl0; i < fl1; i++) {
    if (keepF[i] === gatherNo) gFlat.push(i);
  }
}

/** Everything in the world, far to near, with the truck in its place. */
function drawWorld() {
  nFlat = 0;
  nSolid = 0;
  nTree = 0;
  nTri = 0;
  nClip = 0;
  nDeco = 0;
  // the lists of what could be in view go stale as the camera moves and turns
  let turn = camYaw - gatherYaw;
  turn = ((turn % 360) + 540) % 360 - 180;
  if (frameNo - gatherAt >= GATHER_EVERY || Math.abs(turn) > 16 || Math.abs(camX - gatherX) + Math.abs(camY - gatherY) > 24) gatherView();
  bcode.length = 0;
  bnext.length = 0;
  bdepth.length = 0;
  for (let b = 0; b < BUCKETS; b++) bhead[b] = 0;
  // the bare ground, unless a patch under the truck is drawn
  groundCos = MAP_GCOS[curMap - 1];
  groundHue = MAP_GHUE[curMap - 1];
  groundBright = MAP_GBRIGHT[curMap - 1];
  groundRgb = MAP_GRGB[curMap - 1];
  if (curMap === 1) drawGrid();
  // ground patches (the big ones are always checked), then the painted lines on them
  for (let k = bf0; k < bf1 && dbgR % 2 < 1; k++) {
    const i = BIG_FLATS[k] - 1;
    if (inView(FL_CX[i], FL_CY[i], 0, FL_R[i], flatFar)) drawFlat(i);
  }
  for (let k = 0; k < gFlat.length && dbgR % 2 < 1; k++) {
    const i = gFlat[k];
    if (inView(FL_CX[i], FL_CY[i], 0, FL_R[i], flatFarOf(i))) drawFlat(i);
  }
  let pen = -1;
  const detFar = lineFar * 0.42;
  for (let k = 0; k < gLine.length && lineFar > 0 && dbgR % 32 < 16; k++) {
    const i = gLine[k];
    let far = lineFar;
    if (LN_DET[i] > 0) far = detFar;
    if (inView((LN_AX[i] + LN_BX[i]) / 2, (LN_AY[i] + LN_BY[i]) / 2, 0, LN_R[i], far)) {
      if (LN_RGB[i] !== pen) {
        pen = LN_RGB[i];
        setPenColor(pen);
      }
      toCamera(LN_AX[i], LN_AY[i], 0.04);
      const ax = kx;
      const ay = ky;
      const az = kz;
      toCamera(LN_BX[i], LN_BY[i], 0.04);
      line3(ax, ay, az, kx, ky, kz, LN_W[i]);
    }
  }
  if (quality > 0) drawShadow();
  // solids, props and the truck by depth
  toCamera(carX, carY, carZ + 0.5);
  truckDepth = kz;
  for (let k = 0; k < gSolid.length && dbgR % 4 < 2; k++) {
    const i = gSolid[k];
    // (its centre past the draw distance: faded out all but completely)
    if (inView(SO_CX[i], SO_CY[i], SO_CZ[i], SO_R[i], solidFar(i)) && kz < solidFar(i)) {
      // ramps and hills go behind things standing on them; buildings sort by their far end (a car
      // parked in front of a long building is drawn after it)
      let z = kz + SO_FLAT[i] * SO_R[i] * 0.8;
      z += (Math.abs(SO_K1X[i] * cfx + SO_K1Y[i] * cfy) + Math.abs(SO_K2X[i] * cfx + SO_K2Y[i] * cfy)) * 0.9;
      // next to the truck, its faces' planes say which of the two is in front
      const dx = SO_CX[i] - carX;
      const dy = SO_CY[i] - carY;
      if (dx * dx + dy * dy < (SO_R[i] + 4) * (SO_R[i] + 4)) {
        if (solidHidesTruck(i)) z = Math.min(z, truckDepth - 0.01);
        else z = Math.max(z, truckDepth + 0.01);
      }
      queueItem(30001 + i, z);
    }
  }
  for (let k = 0; k < gProp.length && propK > 0 && dbgR % 16 < 8; k++) {
    const i = gProp[k];
    if (inView(PR_X[i], PR_Y[i], PR_H[i] * 0.5, PR_H[i] * 0.5 + 1, PR_FAR[i] * propK)) queueItem(40001 + i, kz);
  }
  if (dbgR % 64 < 32) {
    queueItem(1, truckDepth);
    // wheels that came off are things of their own (codes 2-5)
    for (let w = 0; w < wheelCount; w++) {
      if (woff[w] === 1) {
        const k = VW_N[w];
        toCamera(px[k], py[k], pz[k]);
        if (kz > 1) queueItem(2 + w, kz);
      }
    }
  }
  for (let b = BUCKETS - 1; b >= 0; b--) {
    let k = bhead[b];
    while (k > 0) {
      const code = bcode[k - 1];
      if (code === 1) drawTruck();
      else if (code < 10) {
        clearEffects();
        drawWheel(code - 2);
      } else if (code < 40000) drawSolid(code - 30001);
      else {
        clearEffects();
        drawProp(code - 40001);
      }
      k = bnext[k - 1];
    }
  }
}
