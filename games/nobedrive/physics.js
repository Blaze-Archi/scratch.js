// NOBE DRIVE physics: a 3D node-beam ("nobe") vehicle, written in the scratch.js dialect.
//
// Units are metres and seconds; world space is x = east, y = north, z = up. The car is a set of
// point masses (nodes) joined by beams. Each frame runs `substeps` position-based steps:
//   1. Verlet integration (velocity = position - previous position) with gravity
//   2. suspension springs: spring and damper forces between each hub and a point on the body
//   3. the suspension arms (beams from each hub to the floor)
//   4. the body, in one of two modes:
//        rigid: nothing is within reach, so the body keeps its shape: its nodes are matched to the
//               best rigid fit of their rest shape (shape matching). Much cheaper than the beams.
//        nobe:  something is close (a wall, a ramp, the ground under the body): every beam is
//               pushed back to its rest length; beams strained past their yield point bend for
//               good and beams bent too far snap. Leaving this mode keeps the bent shape.
//   5. the body against the ground and the convex solids nearby (position projection + friction)
//   6. the wheels: each hub is a sphere of the tyre's radius; contact pushes it out of the surface
//      and the tyre forces (drive, brakes, side grip) move it along the surface, limited by friction
//
// Node, solid and plane indices in the lists below are stored 1-based ("ba[i] - 1" is the node), so
// list lookups need no extra block. The world's solids are convex polyhedra stored as planes
// (n . p <= d inside); the ones near the car are gathered once per frame from a coarse grid.

const GRAVITY = 9.81;
const MU_TYRE = 0.95; // tyre friction
const MU_BODY = 0.45; // body panels scraping on the ground
const ROLL_RES = 0.002; // rolling resistance (share of the hub's forward motion per substep)
const CELL = 32; // metres per cell of the solid grid
const NOBE_FRAMES = 20; // frames nobe mode stays on after the car was near something
const SUB_NOBE = 3; // substeps per frame in nobe mode (crashes need them)
const SUB_RIGID = 2; // ... and in rigid mode

let substeps = 3;
let timeScale = 1; // slow motion: < 1
let hstep = 1 / 90; // seconds per substep
let gh2 = GRAVITY / 8100; // gravity, metres per substep squared

// ------------------------------------------------------------------ nodes
let nodeCount = 0;
let bodyCount = 0; // nodes [0, bodyCount) are the body; the rest are wheel hubs
let matchCount = 0; // body nodes matched every substep in rigid mode (the rest once per frame)
const px = [];
const py = [];
const pz = [];
const qx = []; // previous positions
const qy = [];
const qz = [];
const nmass = [];

// ------------------------------------------------------------------ beams
let beamCount = 0; // beams that still exist (snapped beams are swapped past the end)
let beamTotal = 0;
let armCount = 0; // the first beams are the suspension arms (solved in both modes)
const ba = [];
const bb = [];
const bl = []; // rest length (changes when the beam bends)
const bl0 = []; // original rest length
const bwa = []; // share of the correction that moves node a (mass weighted)
const byl = []; // yield: elastic stretch allowed before the beam bends (metres)
const bbrk = []; // break: total bend allowed before the beam snaps (metres)
// parts (hood crease, tailgate): nodes after the hubs, links solved once per frame against the body
let partCount = 0;
let linkCount = 0;
const la = []; // part node (1-based)
const lb = []; // part or body node (1-based)
const ll = []; // length
const lkind = []; // 0 link (keeps its length), 1 cable (only pulls), 2 latch (holds until it pops),
// 3 bolt (tears on a hard jerk, with the other bolts of its part node), 4 strut (only pushes)
const BOLT_TEAR = 0.45; // metres a bolt is pulled out of place in one frame before it tears
const BOLT_HIT = 0.06; // ... or how deep a wall or the ground pushes its corner in one frame
let boltsTorn = 0;
const lon = []; // 1: in force
let gateOpen = false;
let lastBent = 0;
let partSettle = 0; // frames the parts are still solved after the tailgate shut (then they ride rigidly)
let nobeTimer = 0; // > 0: nobe mode
let rigid = false;
let bentTotal = 0; // sum of permanent rest length changes (damage)
let snapped = 0; // beams snapped this frame
let snappedTotal = 0;

// ------------------------------------------------------------------ rigid mode (shape matching)
const rmx = []; // rest shape: offsets from the centre of mass in the car's frame
const rmy = [];
const rmz = [];
const rmm = []; // the mass each matched node stands for
let rmTotal = 1;
let ii00 = 1; // inverse inertia of the matched nodes about their centre (car frame)
let ii01 = 0;
let ii02 = 0;
let ii11 = 1;
let ii12 = 0;
let ii22 = 1;
let shapeDirty = true; // the rest shape has to be captured again before rigid mode
let shapeVersion = 0; // counts captures (the renderer re-poses the visual mesh)

// ------------------------------------------------------------------ suspension springs
// Each spring runs from a hub (sa) straight up to a body node (sb).
let springCount = 0;
const sa = [];
const sb = [];
const sl = []; // rest length
const sk = []; // stiffness N/m
const sdm = []; // damping N s/m
const smin = []; // bump stop
const smax = []; // droop limit
const swh = []; // share of a push that moves the hub (mass weighted)
const sww = []; // hub + body node inverse mass
const skh = []; // per-substep spring factor (k h^2)
const sch = []; // per-substep implicit damping factor
const slast = []; // length last substep
const salive = [];

// ------------------------------------------------------------------ wheels
let wheelCount = 0;
const wnode = [];
const wsteer = [];
const wdrive = [];
const wrad = [];
const wmu = []; // friction of this tyre
const wtouch = []; // substeps with ground contact this frame
const wspin = []; // rolling distance this frame (metres), for the RPM and the tyre picture
const wslip = []; // sliding this frame (metres)
const wload = []; // normal push this frame (metres), a proxy for the load
const whx = []; // tyre heading (unit vector) for this frame
const why = [];
const whz = [];
const wfx = []; // flat-ground heading (unit 2D vector)
const wfy = [];
const wpush = []; // engine push per substep (metres)
const wbrake = []; // brake: most forward motion removed per substep (metres)
const wgrip = []; // share of the sideways motion removed per substep
// wheels that came off (their arms snapped or their spring tore): they roll on their own and, once
// slow, fall over; the axle they had when they came off (unit vector), how far over they are (0..1)
const woff = [];
const wax = [];
const way = [];
const waz = [];
const wfall = [];
const wrad0 = [];
const wtorn = []; // frames running the hub has been out of place
let wheelsLost = 0;
const WHEEL_TORN = 0.6;
let suspHit = false; // an arm snapped or a spring tore this frame: check the wheels

// ------------------------------------------------------------------ the car's frame (once per frame)
let fwdX = 0;
let fwdY = 1;
let fwdZ = 0;
let rgtX = 1;
let rgtY = 0;
let rgtZ = 0;
let upX = 0;
let upY = 0;
let upZ = 1;
let carX = 0; // centre of the floor
let carY = 0;
let carZ = 0;
let carVX = 0; // velocity, m/s
let carVY = 0;
let carVZ = 0;
let carSpeed = 0; // forward speed, m/s (negative when reversing)

// ------------------------------------------------------------------ controls (set by the game each frame)
let steerAngle = 0; // degrees, + = right
let driveForce = 0; // newtons, all driven wheels together (negative = reverse)
let brakeForce = 0; // newtons, all wheels together
let handbrake = false;

// ------------------------------------------------------------------ contact feedback for sound and effects
let scrape = 0; // fastest body slide this frame (metres per substep)
let impact = 0; // largest body penetration this frame (metres)
let thump = 0; // largest wheel penetration this frame (metres)
let sparkX = 0;
let sparkY = 0;
let sparkZ = 0;

// ------------------------------------------------------------------ world solids
let solidCount = 0;
const spl0 = []; // first plane (1-based)
const spln = []; // plane count
const scx = []; // bounding sphere
const scy = [];
const scz = [];
const scr = [];
const plx = [];
const ply = [];
const plz = [];
const pld = [];
let gridX0 = 0;
let gridY0 = 0;
let gridW = 1;
let gridH = 1;
const cellStart = []; // per cell: first index in cellSolid; cellStart[c + 1] ends it
const cellSolid = []; // solid numbers (1-based)
const smark = [];
let gatherId = 0;
let candCount = 0;
const cand = []; // solids near the car (1-based)

// ================================================================== setup

/** Clear the car. */
function clearCar() {
  nodeCount = 0;
  bodyCount = 0;
  matchCount = 0;
  beamCount = 0;
  beamTotal = 0;
  armCount = 0;
  springCount = 0;
  wheelCount = 0;
  px.length = 0;
  py.length = 0;
  pz.length = 0;
  qx.length = 0;
  qy.length = 0;
  qz.length = 0;
  nmass.length = 0;
  ba.length = 0;
  bb.length = 0;
  bl.length = 0;
  bl0.length = 0;
  bwa.length = 0;
  byl.length = 0;
  bbrk.length = 0;
  rmx.length = 0;
  rmy.length = 0;
  rmz.length = 0;
  rmm.length = 0;
  sa.length = 0;
  sb.length = 0;
  sl.length = 0;
  sk.length = 0;
  sdm.length = 0;
  smin.length = 0;
  smax.length = 0;
  swh.length = 0;
  sww.length = 0;
  skh.length = 0;
  sch.length = 0;
  slast.length = 0;
  salive.length = 0;
  wnode.length = 0;
  wsteer.length = 0;
  wdrive.length = 0;
  wrad.length = 0;
  wmu.length = 0;
  wtouch.length = 0;
  wspin.length = 0;
  wslip.length = 0;
  wload.length = 0;
  whx.length = 0;
  why.length = 0;
  whz.length = 0;
  wfx.length = 0;
  wfy.length = 0;
  wpush.length = 0;
  wbrake.length = 0;
  wgrip.length = 0;
  woff.length = 0;
  wax.length = 0;
  way.length = 0;
  waz.length = 0;
  wfall.length = 0;
  wrad0.length = 0;
  wtorn.length = 0;
  wheelsLost = 0;
  suspHit = false;
  partCount = 0;
  linkCount = 0;
  la.length = 0;
  lb.length = 0;
  ll.length = 0;
  lkind.length = 0;
  lon.length = 0;
  gateOpen = false;
  boltsTorn = 0;
  bentTotal = 0;
  lastBent = 0;
  snappedTotal = 0;
  nobeTimer = NOBE_FRAMES;
  rigid = false;
  shapeDirty = true;
}

function addNode(x, y, z, mass, rigidMass) {
  px.push(x);
  py.push(y);
  pz.push(z);
  qx.push(x);
  qy.push(y);
  qz.push(z);
  nmass.push(mass);
  rmm.push(rigidMass);
  rmx.push(0);
  rmy.push(0);
  rmz.push(0);
  nodeCount++;
}

/** A part node (after all the body nodes and hubs): light, solved once per frame. */
function addPartNode(x, y, z) {
  px.push(x);
  py.push(y);
  pz.push(z);
  qx.push(x);
  qy.push(y);
  qz.push(z);
  nmass.push(5);
  rmm.push(0);
  rmx.push(0);
  rmy.push(0);
  rmz.push(0);
  partCount++;
}

/** Link from part node a to node b (0-based), of a kind (0 link, 1 cable, 2 latch), length len. */
function addLink(a, b, kind, len) {
  la.push(a + 1);
  lb.push(b + 1);
  ll.push(len);
  lkind.push(kind);
  lon.push(1);
  linkCount++;
}

/** Open (drop) or close the tailgate: its latches let go or take hold. */
function setGate(open) {
  gateOpen = open;
  partSettle = 20;
  for (let k = 0; k < linkCount; k++) {
    if (lkind[k] === 2) {
      lon[k] = 1;
      if (open) lon[k] = 0;
    }
  }
}

/** Parts, once per frame: they move on their own, then their links pull them onto the body (the
 * body does not feel them: they are light). A hard hit pops the tailgate. */
function partStep() {
  if (!gateOpen && bentTotal - lastBent > 0.35) setGate(true);
  lastBent = bentTotal;
  const h = hstep * substeps;
  const g = GRAVITY * h * h;
  const end = nodeCount + partCount;
  for (let i = nodeCount; i < end; i++) {
    const vx = (px[i] - qx[i]) * 0.99;
    const vy = (py[i] - qy[i]) * 0.99;
    const vz = (pz[i] - qz[i]) * 0.99;
    qx[i] = px[i];
    qy[i] = py[i];
    qz[i] = pz[i];
    px[i] += vx;
    py[i] += vy;
    pz[i] += vz - g;
  }
  for (let it = 0; it < 4; it++) {
    for (let k = 0; k < linkCount; k++) {
      if (lon[k] === 1) {
        const a = la[k] - 1;
        const b = lb[k] - 1;
        const dx = px[b] - px[a];
        const dy = py[b] - py[a];
        const dz = pz[b] - pz[a];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 0.000001;
        if (it === 0 && lkind[k] === 3 && Math.abs(d - ll[k]) > BOLT_TEAR) tearBolts(a);
        const kind = lkind[k];
        if (lon[k] === 1 && (kind === 0 || kind === 2 || kind === 3 || (kind === 1 && d > ll[k]) || (kind === 4 && d < ll[k]))) {
          let f = (d - ll[k]) / d;
          if (b >= nodeCount) {
            f *= 0.5;
            px[b] -= dx * f;
            py[b] -= dy * f;
            pz[b] -= dz * f;
          }
          px[a] += dx * f;
          py[a] += dy * f;
          pz[a] += dz * f;
        }
      }
    }
  }
  // the ground and the solids near the car: pushed out, with friction
  for (let i = nodeCount; i < end; i++) {
    if (pz[i] < 0.03) {
      if (pz[i] < 0.03 - BOLT_HIT) tearBolts(i);
      pz[i] = 0.03;
      qz[i] = pz[i];
      qx[i] = px[i] - (px[i] - qx[i]) * 0.5;
      qy[i] = py[i] - (py[i] - qy[i]) * 0.5;
    }
    for (let c = 0; c < candCount; c++) {
      const d = solidDistance(cand[c], px[i], py[i], pz[i]);
      if (d < 0) {
        if (d < 0 - BOLT_HIT) tearBolts(i);
        const j = hitPlane - 1;
        px[i] -= plx[j] * d;
        py[i] -= ply[j] * d;
        pz[i] -= plz[j] * d;
        qx[i] = px[i] - (px[i] - qx[i]) * 0.5;
        qy[i] = py[i] - (py[i] - qy[i]) * 0.5;
        qz[i] = pz[i] - (pz[i] - qz[i]) * 0.5;
      }
    }
  }
}

/** Part node a (0-based) comes loose: all its bolts go. */
function tearBolts(a) {
  for (let k = 0; k < linkCount; k++) {
    if (lkind[k] === 3 && la[k] === a + 1 && lon[k] === 1) {
      lon[k] = 0;
      boltsTorn++;
    }
  }
}

/** Slow motion: scale time (velocities are kept, as in switchSubsteps). */
function setTimeScale(t) {
  const k = t / timeScale;
  for (let i = 0; i < nodeCount + partCount; i++) {
    qx[i] = px[i] - (px[i] - qx[i]) * k;
    qy[i] = py[i] - (py[i] - qy[i]) * k;
    qz[i] = pz[i] - (pz[i] - qz[i]) * k;
  }
  timeScale = t;
  setSubsteps(substeps);
}

/** Take away part of the car's horizontal speed (it hit something light): it keeps share k. */
function dragCar(k) {
  for (let i = 0; i < nodeCount + partCount; i++) {
    qx[i] = px[i] - (px[i] - qx[i]) * k;
    qy[i] = py[i] - (py[i] - qy[i]) * k;
  }
}

/** Beam between nodes a and b (0-based). Add the suspension arms first, then call armsDone(). */
function addBeam(a, b, yieldStrain, breakStrain) {
  const len = Math.sqrt((px[b] - px[a]) * (px[b] - px[a]) + (py[b] - py[a]) * (py[b] - py[a]) + (pz[b] - pz[a]) * (pz[b] - pz[a]));
  const wa = 1 / nmass[a];
  const wb = 1 / nmass[b];
  ba.push(a + 1);
  bb.push(b + 1);
  bl.push(len);
  bl0.push(len);
  bwa.push(wa / (wa + wb));
  byl.push(len * yieldStrain);
  bbrk.push(len * breakStrain);
  beamCount++;
  beamTotal++;
}

function armsDone() {
  armCount = beamCount;
}

function addSpring(hub, b, stiffness, damping, preload, bump, droop) {
  const len = Math.sqrt((px[b] - px[hub]) * (px[b] - px[hub]) + (py[b] - py[hub]) * (py[b] - py[hub]) + (pz[b] - pz[hub]) * (pz[b] - pz[hub]));
  const wh = 1 / nmass[hub];
  const wb = 1 / nmass[b];
  sa.push(hub + 1);
  sb.push(b + 1);
  sl.push(len + preload);
  sk.push(stiffness);
  sdm.push(damping);
  smin.push(len - bump);
  smax.push(len + droop);
  swh.push(wh / (wh + wb));
  sww.push(wh + wb);
  skh.push(0);
  sch.push(0);
  slast.push(len);
  salive.push(1);
  springCount++;
}

function addWheel(node, steers, driven, radius, grip) {
  wnode.push(node + 1);
  wsteer.push(steers);
  wdrive.push(driven);
  wrad.push(radius);
  wmu.push(MU_TYRE * grip);
  wtouch.push(0);
  wspin.push(0);
  wslip.push(0);
  wload.push(0);
  whx.push(0);
  why.push(1);
  whz.push(0);
  wfx.push(0);
  wfy.push(1);
  wpush.push(0);
  wbrake.push(0);
  wgrip.push(1);
  woff.push(0);
  wax.push(1);
  way.push(0);
  waz.push(0);
  wfall.push(0);
  wrad0.push(radius);
  wtorn.push(0);
  wheelCount++;
}

/** Mass shares for the arms and springs. In rigid mode a matched node stands for more of the
 * body (its rigid mass), so pushes between it and a hub must be shared by that mass to keep the
 * momentum right. */
function jointWeights(useRigid) {
  for (let i = 0; i < armCount; i++) {
    const a = ba[i] - 1;
    const b = bb[i] - 1;
    let ma = nmass[a];
    let mb = nmass[b];
    if (useRigid) {
      if (a < matchCount) ma = rmm[a];
      if (b < matchCount) mb = rmm[b];
    }
    bwa[i] = mb / (ma + mb);
  }
  for (let i = 0; i < springCount; i++) {
    const h = sa[i] - 1;
    const b = sb[i] - 1;
    let mb = nmass[b];
    if (useRigid && b < matchCount) mb = rmm[b];
    swh[i] = mb / (nmass[h] + mb);
    sww[i] = 1 / nmass[h] + 1 / mb;
    sch[i] = (sdm[i] * hstep) / (1 + sdm[i] * hstep * sww[i]);
  }
}

/** Change the number of substeps, keeping every node's velocity (Verlet stores it as the step
 * from the previous position, which scales with the substep length). */
function switchSubsteps(n) {
  if (n !== substeps) {
    const k = substeps / n;
    for (let i = 0; i < nodeCount; i++) {
      qx[i] = px[i] - (px[i] - qx[i]) * k;
      qy[i] = py[i] - (py[i] - qy[i]) * k;
      qz[i] = pz[i] - (pz[i] - qz[i]) * k;
    }
    setSubsteps(n);
  }
}

/** Per-substep constants (call after changing `substeps`). */
function setSubsteps(n) {
  substeps = n;
  hstep = timeScale / (30 * n);
  gh2 = GRAVITY * hstep * hstep;
  for (let i = 0; i < springCount; i++) {
    skh[i] = sk[i] * hstep * hstep;
    // implicit damping: removes the share c h W / (1 + c h W) of the relative motion each substep
    sch[i] = (sdm[i] * hstep) / (1 + sdm[i] * hstep * sww[i]);
  }
}

// ================================================================== the car's frame and controls

/** The car's axes and centre from its floor nodes (0, 1: firewall floor; 4, 5: tail floor). */
function carFrame() {
  let x = px[0] + px[1] - px[4] - px[5];
  let y = py[0] + py[1] - py[4] - py[5];
  let z = pz[0] + pz[1] - pz[4] - pz[5];
  let d = Math.sqrt(x * x + y * y + z * z);
  fwdX = x / d;
  fwdY = y / d;
  fwdZ = z / d;
  // right: left floor nodes to right floor nodes, made square to forward
  x = px[1] + px[5] - px[0] - px[4];
  y = py[1] + py[5] - py[0] - py[4];
  z = pz[1] + pz[5] - pz[0] - pz[4];
  d = x * fwdX + y * fwdY + z * fwdZ;
  x -= d * fwdX;
  y -= d * fwdY;
  z -= d * fwdZ;
  d = Math.sqrt(x * x + y * y + z * z);
  rgtX = x / d;
  rgtY = y / d;
  rgtZ = z / d;
  upX = rgtY * fwdZ - rgtZ * fwdY;
  upY = rgtZ * fwdX - rgtX * fwdZ;
  upZ = rgtX * fwdY - rgtY * fwdX;
  carX = (px[0] + px[1] + px[4] + px[5]) * 0.25;
  carY = (py[0] + py[1] + py[4] + py[5]) * 0.25;
  carZ = (pz[0] + pz[1] + pz[4] + pz[5]) * 0.25;
  carVX = ((px[0] + px[1] + px[4] + px[5] - qx[0] - qx[1] - qx[4] - qx[5]) * 0.25) / hstep;
  carVY = ((py[0] + py[1] + py[4] + py[5] - qy[0] - qy[1] - qy[4] - qy[5]) * 0.25) / hstep;
  carVZ = ((pz[0] + pz[1] + pz[4] + pz[5] - qz[0] - qz[1] - qz[4] - qz[5]) * 0.25) / hstep;
  carSpeed = carVX * fwdX + carVY * fwdY + carVZ * fwdZ;
}

/** Tyre headings, engine push and brakes for this frame. */
function wheelControls() {
  const c = cosd(steerAngle);
  const s = sind(steerAngle);
  let driven = 0;
  for (let w = 0; w < wheelCount; w++) {
    if (wdrive[w] === 1) driven++;
  }
  if (driven === 0) driven = 1;
  const h2 = hstep * hstep;
  for (let w = 0; w < wheelCount; w++) {
    let x = fwdX;
    let y = fwdY;
    let z = fwdZ;
    if (woff[w] === 1) {
      // a loose wheel rolls across its own axle
      x = 0 - way[w];
      y = wax[w];
      z = 0;
    } else if (wsteer[w] === 1) {
      x = fwdX * c + rgtX * s;
      y = fwdY * c + rgtY * s;
      z = fwdZ * c + rgtZ * s;
    }
    whx[w] = x;
    why[w] = y;
    whz[w] = z;
    let d = Math.sqrt(x * x + y * y);
    if (d < 0.001) d = 0.001;
    wfx[w] = x / d;
    wfy[w] = y / d;
    const m = nmass[wnode[w] - 1];
    wpush[w] = 0;
    if (wdrive[w] === 1) wpush[w] = ((driveForce / driven) * h2) / m;
    wbrake[w] = ((brakeForce / wheelCount) * h2) / m;
    wgrip[w] = 0.9;
    if (handbrake && wsteer[w] === 0) {
      wbrake[w] = 1;
      wgrip[w] = 0.25;
    }
    if (woff[w] === 1) {
      // rolling on its own: a little rolling drag; lying flat: it scrubs to a stop
      wbrake[w] = 1.2 * h2;
      if (wfall[w] > 0.4) wbrake[w] = 1;
    }
    wtouch[w] = 0;
    wspin[w] = 0;
    wslip[w] = 0;
    wload[w] = 0;
  }
}

// ================================================================== the solver

/** Verlet step for nodes [from, to). */
function integrate(from, to) {
  for (let i = from; i < to; i++) {
    const x = px[i];
    px[i] = x + x - qx[i];
    qx[i] = x;
    const y = py[i];
    py[i] = y + y - qy[i];
    qy[i] = y;
    const z = pz[i];
    pz[i] = z + z - qz[i] - gh2;
    qz[i] = z;
  }
}

function solveSprings() {
  for (let i = 0; i < springCount; i++) {
    if (salive[i] === 1) {
      const h = sa[i] - 1;
      const b = sb[i] - 1;
      const dx = px[b] - px[h];
      const dy = py[b] - py[h];
      const dz = pz[b] - pz[h];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      // push (metres, shared by mass): spring and damper (from the change in length since the
      // end of the last substep), then the bump stop and droop limit, which are rigid
      let j = ((d - slast[i]) * sch[i] - (sl[i] - d) * skh[i]) * sww[i];
      if (d < smin[i]) {
        j += d - smin[i];
        // the hub crushed far into the body: the mount gives way (the wheel comes off)
        if (d < smin[i] * 0.55) {
          salive[i] = 0;
          suspHit = true;
        }
      } else if (d > smax[i]) {
        j += d - smax[i];
        // a spring torn far past its droop limit lets go (the wheel comes off)
        if (d > smax[i] * 1.6) {
          salive[i] = 0;
          suspHit = true;
        }
      }
      j /= d;
      const fh = j * swh[i];
      px[h] += dx * fh;
      py[h] += dy * fh;
      pz[h] += dz * fh;
      const fb = j - fh;
      px[b] -= dx * fb;
      py[b] -= dy * fb;
      pz[b] -= dz * fb;
    }
  }
}

/** Remember each spring's length at the end of a substep (the damper uses the change). */
function springLengths() {
  for (let i = 0; i < springCount; i++) {
    const h = sa[i] - 1;
    const b = sb[i] - 1;
    slast[i] = Math.sqrt((px[b] - px[h]) * (px[b] - px[h]) + (py[b] - py[h]) * (py[b] - py[h]) + (pz[b] - pz[h]) * (pz[b] - pz[h]));
  }
}

/** Rigid beams [0, count), no bending. */
function solveBeams(count) {
  for (let i = 0; i < count; i++) {
    const a = ba[i] - 1;
    const b = bb[i] - 1;
    const dx = px[b] - px[a];
    const dy = py[b] - py[a];
    const dz = pz[b] - pz[a];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const e = (bl[i] - d) / d;
    const fa = e * bwa[i];
    px[a] -= dx * fa;
    py[a] -= dy * fa;
    pz[a] -= dz * fa;
    const fb = e - fa;
    px[b] += dx * fb;
    py[b] += dy * fb;
    pz[b] += dz * fb;
  }
}

/** Beams [0, count) that bend past their yield point and snap when bent too far. */
function solveBeamsPlastic(count) {
  let i = 0;
  let n = count;
  while (i < n) {
    const a = ba[i] - 1;
    const b = bb[i] - 1;
    const dx = px[b] - px[a];
    const dy = py[b] - py[a];
    const dz = pz[b] - pz[a];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    let len = bl[i];
    const y = byl[i];
    if (d - len > y) {
      bentTotal += d - len - y;
      len = d - y;
      bl[i] = len;
    } else if (len - d > y) {
      bentTotal += len - d - y;
      len = d + y;
      bl[i] = len;
    }
    if (Math.abs(len - bl0[i]) > bbrk[i]) {
      snapBeam(i);
      n--;
    } else {
      const e = (len - d) / d;
      const fa = e * bwa[i];
      px[a] -= dx * fa;
      py[a] -= dy * fa;
      pz[a] -= dz * fa;
      const fb = e - fa;
      px[b] += dx * fb;
      py[b] += dy * fb;
      pz[b] += dz * fb;
      i++;
    }
  }
}

function swapBeams(i, j) {
  const ta = ba[i];
  const tb = bb[i];
  const tl = bl[i];
  const t0 = bl0[i];
  const tw = bwa[i];
  const ty = byl[i];
  const tk = bbrk[i];
  ba[i] = ba[j];
  bb[i] = bb[j];
  bl[i] = bl[j];
  bl0[i] = bl0[j];
  bwa[i] = bwa[j];
  byl[i] = byl[j];
  bbrk[i] = bbrk[j];
  ba[j] = ta;
  bb[j] = tb;
  bl[j] = tl;
  bl0[j] = t0;
  bwa[j] = tw;
  byl[j] = ty;
  bbrk[j] = tk;
}

/** Remove beam i: arms stay at the front of the list, snapped beams go past the end. */
function snapBeam(i) {
  let k = i;
  if (k < armCount) {
    suspHit = true;
    swapBeams(k, armCount - 1);
    k = armCount - 1;
    armCount--;
  }
  swapBeams(k, beamCount - 1);
  beamCount--;
  snapped++;
  snappedTotal++;
}

// ------------------------------------------------------------------ rigid mode

/** Take the body's current shape as the rest shape for rigid mode (in the car's current frame). */
function captureShape() {
  carFrame();
  let cx = 0;
  let cy = 0;
  let cz = 0;
  rmTotal = 0;
  for (let i = 0; i < matchCount; i++) {
    cx += px[i] * rmm[i];
    cy += py[i] * rmm[i];
    cz += pz[i] * rmm[i];
    rmTotal += rmm[i];
  }
  cx /= rmTotal;
  cy /= rmTotal;
  cz /= rmTotal;
  // inertia tensor sum m (|r|^2 I - r r^T) in the car's frame
  let j00 = 0;
  let j01 = 0;
  let j02 = 0;
  let j11 = 0;
  let j12 = 0;
  let j22 = 0;
  for (let i = 0; i < bodyCount; i++) {
    const x = px[i] - cx;
    const y = py[i] - cy;
    const z = pz[i] - cz;
    const u = x * rgtX + y * rgtY + z * rgtZ;
    const v = x * fwdX + y * fwdY + z * fwdZ;
    const w = x * upX + y * upY + z * upZ;
    rmx[i] = u;
    rmy[i] = v;
    rmz[i] = w;
    if (i < matchCount) {
      const m = rmm[i];
      j00 += m * (v * v + w * w);
      j11 += m * (u * u + w * w);
      j22 += m * (u * u + v * v);
      j01 -= m * u * v;
      j02 -= m * u * w;
      j12 -= m * v * w;
    }
  }
  // inverse of the symmetric inertia matrix
  const c00 = j11 * j22 - j12 * j12;
  const c01 = j02 * j12 - j01 * j22;
  const c02 = j01 * j12 - j02 * j11;
  const det = j00 * c00 + j01 * c01 + j02 * c02;
  ii00 = c00 / det;
  ii01 = c01 / det;
  ii02 = c02 / det;
  ii11 = (j00 * j22 - j02 * j02) / det;
  ii12 = (j01 * j02 - j00 * j12) / det;
  ii22 = (j00 * j11 - j01 * j01) / det;
  // the current fit
  mcx = cx;
  mcy = cy;
  mcz = cz;
  mrx = rgtX;
  mry = rgtY;
  mrz = rgtZ;
  mfx = fwdX;
  mfy = fwdY;
  mfz = fwdZ;
  mux = upX;
  muy = upY;
  muz = upZ;
  shapeDirty = false;
  shapeVersion++;
  capturePartShape();
}

/** Where the parts sit on the rigid body now (so they can ride on it while nothing is loose). */
function capturePartShape() {
  for (let i = nodeCount; i < nodeCount + partCount; i++) {
    const x = px[i] - mcx;
    const y = py[i] - mcy;
    const z = pz[i] - mcz;
    rmx[i] = x * mrx + y * mry + z * mrz;
    rmy[i] = x * mfx + y * mfy + z * mfz;
    rmz[i] = x * mux + y * muy + z * muz;
  }
  shapeVersion++; // the renderer poses them with the body
}

/** The parts ride on the rigid body (their velocity is the body's, for when they are let go). */
function placeParts() {
  const end = nodeCount + partCount;
  placeShape(nodeCount, end);
  const h = hstep * substeps;
  for (let i = nodeCount; i < end; i++) {
    qx[i] = px[i] - carVX * h;
    qy[i] = py[i] - carVY * h;
    qz[i] = pz[i] - carVZ * h;
  }
}

// the rigid fit: centre and axes (right r, forward f, up u)
let mcx = 0;
let mcy = 0;
let mcz = 0;
let mrx = 1;
let mry = 0;
let mrz = 0;
let mfx = 0;
let mfy = 1;
let mfz = 0;
let mux = 0;
let muy = 0;
let muz = 1;

/** Fit the rest shape to the matched nodes and put them on it. The new centre is their centre of
 * mass; the rotation since the last fit is their angular impulse over the inertia (the small-angle
 * least-squares fit), so pushes from springs and arms turn the body the way they would a rigid one.
 * The last fit is where each node was put (its previous position after integration). */
function shapeMatch() {
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let i = 0; i < matchCount; i++) {
    cx += px[i] * rmm[i];
    cy += py[i] * rmm[i];
    cz += pz[i] * rmm[i];
  }
  cx /= rmTotal;
  cy /= rmTotal;
  cz /= rmTotal;
  // angular impulse L = sum m (g x d): g = last fit offset, d = offset now
  let lx = 0;
  let ly = 0;
  let lz = 0;
  for (let i = 0; i < matchCount; i++) {
    const m = rmm[i];
    const gx = qx[i] - mcx;
    const gy = qy[i] - mcy;
    const gz = qz[i] - mcz;
    const dx = px[i] - cx;
    const dy = py[i] - cy;
    const dz = pz[i] - cz;
    lx += m * (gy * dz - gz * dy);
    ly += m * (gz * dx - gx * dz);
    lz += m * (gx * dy - gy * dx);
  }
  // into the car's frame, through the inverse inertia
  const bx = lx * mrx + ly * mry + lz * mrz;
  const by = lx * mfx + ly * mfy + lz * mfz;
  const bz = lx * mux + ly * muy + lz * muz;
  const wx = ii00 * bx + ii01 * by + ii02 * bz;
  const wy = ii01 * bx + ii11 * by + ii12 * bz;
  const wz = ii02 * bx + ii12 * by + ii22 * bz;
  // turn the axes by w (car frame), then square them up
  let fx = mfx - wz * mrx + wx * mux;
  let fy = mfy - wz * mry + wx * muy;
  let fz = mfz - wz * mrz + wx * muz;
  let ux = mux + wy * mrx - wx * mfx;
  let uy = muy + wy * mry - wx * mfy;
  let uz = muz + wy * mrz - wx * mfz;
  let d = Math.sqrt(fx * fx + fy * fy + fz * fz);
  fx /= d;
  fy /= d;
  fz /= d;
  d = ux * fx + uy * fy + uz * fz;
  ux -= d * fx;
  uy -= d * fy;
  uz -= d * fz;
  d = Math.sqrt(ux * ux + uy * uy + uz * uz);
  mux = ux / d;
  muy = uy / d;
  muz = uz / d;
  mfx = fx;
  mfy = fy;
  mfz = fz;
  mrx = fy * muz - fz * muy;
  mry = fz * mux - fx * muz;
  mrz = fx * muy - fy * mux;
  mcx = cx;
  mcy = cy;
  mcz = cz;
  placeShape(0, matchCount);
}

/** Put body nodes [from, to) on the rigid fit. */
function placeShape(from, to) {
  for (let i = from; i < to; i++) {
    const u = rmx[i];
    const v = rmy[i];
    const w = rmz[i];
    px[i] = mcx + mrx * u + mfx * v + mux * w;
    py[i] = mcy + mry * u + mfy * v + muy * w;
    pz[i] = mcz + mrz * u + mfz * v + muz * w;
  }
}

// ------------------------------------------------------------------ contacts

/** Body node i hit something: push it out by `pen` along (nx, ny, nz) and drag it along the surface. */
function bodyContact(i, nx, ny, nz, pen) {
  px[i] += nx * pen;
  py[i] += ny * pen;
  pz[i] += nz * pen;
  if (pen > impact) impact = pen;
  // motion this substep without the part going into the surface
  let vx = px[i] - qx[i];
  let vy = py[i] - qy[i];
  let vz = pz[i] - qz[i];
  const vn = vx * nx + vy * ny + vz * nz;
  if (vn < 0) {
    vx -= vn * nx;
    vy -= vn * ny;
    vz -= vn * nz;
  }
  // friction takes back up to MU_BODY * pen of the sliding (all of it if it is less)
  const v = Math.sqrt(vx * vx + vy * vy + vz * vz);
  let k = 1;
  if (v > MU_BODY * pen) {
    k = (MU_BODY * pen) / v;
    if (v > scrape) {
      scrape = v;
      sparkX = px[i];
      sparkY = py[i];
      sparkZ = pz[i];
    }
  }
  qx[i] = px[i] - vx;
  qy[i] = py[i] - vy;
  qz[i] = pz[i] - vz;
  px[i] -= vx * k;
  py[i] -= vy * k;
  pz[i] -= vz * k;
}

/** Signed distance from (x, y, z) to solid s (1-based; > 0 outside); the plane it came from in hitPlane. */
let hitPlane = 0;
function solidDistance(s, x, y, z) {
  let best = -1000000;
  let j = spl0[s - 1];
  const end = j + spln[s - 1];
  while (j < end) {
    const d = plx[j - 1] * x + ply[j - 1] * y + plz[j - 1] * z - pld[j - 1];
    if (d > best) {
      best = d;
      hitPlane = j;
      if (d > 0.6) j = end; // clearly outside: stop early
    }
    j++;
  }
  return best;
}

function collideBody() {
  for (let i = 0; i < bodyCount; i++) {
    if (pz[i] < 0) bodyContact(i, 0, 0, 1, 0 - pz[i]);
  }
  for (let c = 0; c < candCount; c++) {
    const s = cand[c];
    for (let i = 0; i < bodyCount; i++) {
      const d = solidDistance(s, px[i], py[i], pz[i]);
      if (d < 0) {
        const j = hitPlane - 1;
        bodyContact(i, plx[j], ply[j], plz[j], 0 - d);
      }
    }
  }
}

/** Tyre w touches a surface with normal (nx, ny, nz), `pen` metres deep. */
function tyreContact(w, nx, ny, nz, pen) {
  const k = wnode[w] - 1;
  px[k] += nx * pen;
  py[k] += ny * pen;
  pz[k] += nz * pen;
  if (pen > thump) thump = pen;
  let vx = px[k] - qx[k];
  let vy = py[k] - qy[k];
  let vz = pz[k] - qz[k];
  const vn = vx * nx + vy * ny + vz * nz;
  if (vn < 0) {
    // no bounce: the tyre's motion into the surface stops here
    qx[k] += vn * nx;
    qy[k] += vn * ny;
    qz[k] += vn * nz;
    vx -= vn * nx;
    vy -= vn * ny;
    vz -= vn * nz;
  }
  // tyre axes on the surface
  let hx = whx[w];
  let hy = why[w];
  let hz = whz[w];
  const hn = hx * nx + hy * ny + hz * nz;
  hx -= hn * nx;
  hy -= hn * ny;
  hz -= hn * nz;
  const hd = Math.sqrt(hx * hx + hy * hy + hz * hz) + 0.000001;
  hx /= hd;
  hy /= hd;
  hz /= hd;
  const lx = ny * hz - nz * hy;
  const ly = nz * hx - nx * hz;
  const lz = nx * hy - ny * hx;
  tyreForces(w, vx * hx + vy * hy + vz * hz, vx * lx + vy * ly + vz * lz, pen);
  px[k] += hx * tyreL + lx * tyreS;
  py[k] += hy * tyreL + ly * tyreS;
  pz[k] += hz * tyreL + lz * tyreS;
}

/** Flat ground (the common case): the same as tyreContact with n = (0, 0, 1). */
function tyreGround(w, pen) {
  const k = wnode[w] - 1;
  pz[k] += pen;
  if (pen > thump) thump = pen;
  if (pz[k] < qz[k]) qz[k] = pz[k];
  const vx = px[k] - qx[k];
  const vy = py[k] - qy[k];
  const hx = wfx[w];
  const hy = wfy[w];
  tyreForces(w, vx * hx + vy * hy, hx * vy - hy * vx, pen);
  px[k] += hx * tyreL - hy * tyreS;
  py[k] += hy * tyreL + hx * tyreS;
}

/** Tyre forces as displacements along the tyre (tyreL) and across it (tyreS) for one contact. */
let tyreL = 0;
let tyreS = 0;
function tyreForces(w, along, side, pen) {
  let l = wpush[w] - along * ROLL_RES;
  const brake = wbrake[w];
  if (brake > 0) {
    if (along > brake) l -= brake;
    else if (along < 0 - brake) l += brake;
    else l -= along;
  }
  const spin = l; // the tyre's own push before friction limits it (wheelspin and locking)
  let s = 0 - side * wgrip[w];
  const lim = wmu[w] * pen;
  const m2 = l * l + s * s;
  if (m2 > lim * lim) {
    const f = lim / Math.sqrt(m2);
    l *= f;
    s *= f;
    wslip[w] += Math.sqrt(m2) - lim;
  }
  tyreL = l;
  tyreS = s;
  wtouch[w] += 1;
  wspin[w] += along + spin;
  wload[w] += pen;
}

function collideWheels() {
  for (let w = 0; w < wheelCount; w++) {
    const k = wnode[w] - 1;
    const r = wrad[w];
    if (pz[k] < r) tyreGround(w, r - pz[k]);
    for (let c = 0; c < candCount; c++) {
      const d = solidDistance(cand[c], px[k], py[k], pz[k]);
      if (d < r) {
        const j = hitPlane - 1;
        tyreContact(w, plx[j], ply[j], plz[j], r - d);
      }
    }
  }
}

// ================================================================== world solids

/** Solids whose bounding sphere comes within reach of the car this frame. */
function gatherSolids() {
  candCount = 0;
  cand.length = 0;
  gatherId++;
  gatherAround(carX, carY, carZ, 4 + Math.sqrt(carVX * carVX + carVY * carVY + carVZ * carVZ) / 30);
  // and round each wheel that came off (it may have rolled away)
  for (let w = 0; w < wheelCount; w++) {
    if (woff[w] === 1) {
      const k = wnode[w] - 1;
      gatherAround(px[k], py[k], pz[k], 2.5);
    }
  }
}

/** Add the solids within `reach` of (x, y, z) to the candidates (once each per gather). */
function gatherAround(x, y, z, reach) {
  const c0 = Math.floor((x - reach - gridX0) / CELL);
  const c1 = Math.floor((x + reach - gridX0) / CELL);
  const r0 = Math.floor((y - reach - gridY0) / CELL);
  const r1 = Math.floor((y + reach - gridY0) / CELL);
  for (let r = r0; r <= r1; r++) {
    if (r >= 0 && r < gridH) {
      for (let c = c0; c <= c1; c++) {
        if (c >= 0 && c < gridW) {
          const cell = r * gridW + c;
          for (let j = cellStart[cell]; j < cellStart[cell + 1]; j++) {
            const s = cellSolid[j];
            if (smark[s - 1] !== gatherId) {
              smark[s - 1] = gatherId;
              const dx = scx[s - 1] - x;
              const dy = scy[s - 1] - y;
              const dz = scz[s - 1] - z;
              const rr = scr[s - 1] + reach;
              if (dx * dx + dy * dy + dz * dz < rr * rr) {
                // close enough to the solid itself (not just its bounding sphere)?
                if (solidDistance(s, x, y, z) < reach) {
                  cand.push(s);
                  candCount++;
                }
              }
            }
          }
        }
      }
    }
  }
}

/** Will any body node touch a nearby solid within the next frame and a half? (Its distance and its
 * speed towards the surface; driving along a ramp is not approaching it.) */
function bodyNear() {
  if (candCount === 0) return false;
  const ahead = (substeps * 1.5) / hstep; // to turn a per-substep step into 1.5 frames of travel
  for (let c = 0; c < candCount; c++) {
    const s = cand[c];
    for (let i = 0; i < bodyCount; i++) {
      const d = solidDistance(s, px[i], py[i], pz[i]);
      if (d < 2) {
        const j = hitPlane - 1;
        const vn = (px[i] - qx[i]) * plx[j] + (py[i] - qy[i]) * ply[j] + (pz[i] - qz[i]) * plz[j];
        if (d + vn * ahead * hstep < 0.15) return true;
      }
    }
  }
  return false;
}

// ================================================================== wheels coming off

/** A wheel comes off when it has no spring or no arm left, or (while the body is bending) when its
 * hub has been knocked more than WHEEL_TORN metres from its place in the truck's frame: then the
 * suspension is wrecked and only bent metal would still hold it. Loose wheels that have slowed down
 * fall over (their axle tips up, they sink to a tyre's half width). */
function checkWheels() {
  if (!rigid) {
    carFrame(); // (where the body is now, after this frame's step)
    for (let w = 0; w < wheelCount; w++) {
      if (woff[w] === 0) {
        const h = wnode[w] - 1;
        const dx = px[h] - carX;
        const dy = py[h] - carY;
        const dz = pz[h] - carZ;
        const lx = dx * rgtX + dy * rgtY + dz * rgtZ - VN_X[h];
        const ly = dx * fwdX + dy * fwdY + dz * fwdZ - VN_Y[h];
        const lz = dx * upX + dy * upY + dz * upZ - (VN_Z[h] - TRUCK_OZ);
        // (for a few frames running: in the moment of a crash the frame itself lurches)
        if (lx * lx + ly * ly + lz * lz > WHEEL_TORN * WHEEL_TORN) {
          wtorn[w]++;
          if (wtorn[w] >= 6) detachWheel(w);
        } else wtorn[w] = 0;
      }
    }
  }
  if (suspHit) {
    suspHit = false;
    for (let w = 0; w < wheelCount; w++) {
      if (woff[w] === 0) {
        const h = wnode[w];
        let spring = false;
        for (let i = 0; i < springCount; i++) {
          if (sa[i] === h && salive[i] === 1) spring = true;
        }
        let arms = 0;
        for (let b = 0; b < armCount; b++) {
          if (ba[b] === h || bb[b] === h) arms++;
        }
        if (!spring || arms === 0) detachWheel(w);
      }
    }
  }
  for (let w = 0; w < wheelCount; w++) {
    if (woff[w] === 1 && wfall[w] < 1) {
      const k = wnode[w] - 1;
      const v = Math.sqrt((px[k] - qx[k]) * (px[k] - qx[k]) + (py[k] - qy[k]) * (py[k] - qy[k])) / hstep;
      if (wfall[w] > 0 || (v < 1.5 && wtouch[w] > 0)) {
        wfall[w] = Math.min(1, wfall[w] + 0.06);
        wrad[w] = wrad0[w] - (wrad0[w] - 0.15) * wfall[w];
      }
    }
  }
}

/** Wheel w comes off: its spring and remaining arms let go; it keeps its axle as it was. */
function detachWheel(w) {
  const h = wnode[w];
  let ax = rgtX;
  let ay = rgtY;
  let az = rgtZ;
  if (wsteer[w] === 1) {
    const c = cosd(steerAngle);
    const s = sind(steerAngle);
    ax = rgtX * c - fwdX * s;
    ay = rgtY * c - fwdY * s;
    az = rgtZ * c - fwdZ * s;
  }
  const l = Math.sqrt(ax * ax + ay * ay + az * az) + 0.000001;
  wax[w] = ax / l;
  way[w] = ay / l;
  waz[w] = az / l;
  woff[w] = 1;
  wdrive[w] = 0;
  wsteer[w] = 0;
  for (let i = 0; i < springCount; i++) {
    if (sa[i] === h) salive[i] = 0;
  }
  for (let b = armCount - 1; b >= 0; b--) {
    if (ba[b] === h || bb[b] === h) snapBeam(b);
  }
  suspHit = false;
  wheelsLost++;
}

// ================================================================== one frame

function stepPhysics() {
  carFrame();
  wheelControls();
  gatherSolids();
  scrape = 0;
  impact = 0;
  thump = 0;
  snapped = 0;
  // nobe mode when the body (not just the tyres) is about to touch something, is low over the
  // ground or is landing hard
  let low = 1000;
  for (let i = 0; i < bodyCount; i++) {
    if (pz[i] < low) low = pz[i];
  }
  if (low < 0.1 || carVZ < -7 || bodyNear()) nobeTimer = NOBE_FRAMES;
  if (nobeTimer > 0) {
    switchSubsteps(SUB_NOBE);
    if (rigid) {
      rigid = false;
      jointWeights(false);
      // the nodes placed once per frame start from where the rigid shape left them
      for (let i = matchCount; i < bodyCount; i++) {
        qx[i] = px[i] - carVX * hstep;
        qy[i] = py[i] - carVY * hstep;
        qz[i] = pz[i] - carVZ * hstep;
      }
    }
    for (let s = 0; s < substeps; s++) {
      integrate(0, nodeCount);
      solveSprings();
      solveBeamsPlastic(beamCount);
      collideBody();
      collideWheels();
      springLengths();
    }
    nobeTimer--;
    if (nobeTimer === 0) shapeDirty = true;
  } else {
    switchSubsteps(SUB_RIGID);
    if (shapeDirty) captureShape();
    if (!rigid) jointWeights(true);
    rigid = true;
    for (let s = 0; s < substeps; s++) {
      integrate(0, matchCount);
      integrate(bodyCount, nodeCount);
      solveSprings();
      solveBeams(armCount);
      // the body takes the pushes of springs and arms as one rigid shape (its nodes must end each
      // substep on the fit: the next fit reads the rotation from where they were put)
      shapeMatch();
      collideWheels();
      springLengths();
    }
    placeShape(matchCount, bodyCount);
  }
  checkWheels();
  // parts: solved in nobe mode and while something is loose; else they ride on the rigid body
  if (!rigid || gateOpen || boltsTorn > 0 || partSettle > 0) {
    partStep();
    if (rigid && partSettle > 0) {
      partSettle--;
      if (partSettle === 0) capturePartShape();
    }
    if (!rigid) partSettle = 3;
  } else placeParts();
}
