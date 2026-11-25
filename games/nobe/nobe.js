// NOBE — soft-body driving for Scratch, written in JavaScript and compiled with scratch.js.
//
// The truck is made of nodes (point masses) joined by beams (stiff springs). Beams bend
// permanently when overloaded and snap when stretched too far, so crashes crumple it. The
// truck's look is a 1:1 trace of the truck costume from "Alpha physics engine test": every
// panel, line and lamp is pinned to the deforming mesh. The engine sound comes from a real
// inline-5 recording, re-timed into idle / low / mid layers and pitched to the simulated RPM.
//
// Build:  node bin/scratchjs.js games/nobe/nobe.js -o dist/Nobe.sb3
import { T_X0, T_STEP, T_COUNT, TY, TS, TC, TNX, TNY, TL2, TM, TV_COUNT, TV_K, BOX_COUNT, BOX_X1, BOX_Y1, BOX_X2, BOX_Y2, BOX_COSTUME,
  ST_COUNT, ST_X, ST_Y, ST_W, ST_C, DECO_COUNT, DECO_X, DECO_Y, DECO_C, CHECKPOINTS, CRASH_START } from './gen/world.js';
import { VEH_NODE0, VEH_NODES, VEH_BEAM0, VEH_BEAMS, VEH_RIGID, VEH_TRI0, VEH_TRIS, VEH_ANC0, VEH_ANCS, VEH_PATH0, VEH_PATHS,
  VEH_LAYER_PAINT, VEH_LAYER_BODY, VEH_LAYER_OVER, VEH_WHEEL0, VEH_WHEELS, VEH_POWER, VEH_BRAKE, VEH_GRIP,
  VEH_IDLE, VEH_REDLINE, VEH_STALL, VEH_GEAR0, VEH_GEARS, VEH_REVERSE, VEH_PITCH, VEH_LIGHT_TAIL,
  VEH_GLASS_FROM, VEH_GLASS_TO, VEH_GLASS_ANGLE, VG_RATIO, VN_X, VN_Y, VN_INV, VB_A, VB_B, VB_K, VB_YIELD, VB_BREAK, VB_DAMP,
  VT_E1, VT_E2, VT_E3, VT_GLASS, VA_A, VA_B, VA_C, VA_WA, VA_WB, VA_WC,
  VP_START, VP_LEN, VP_COL, VP_SIZE, VP_KIND, VP_PARENT, VP_CLOSED, VP_PTS, VP_SEGP, VP_IA, VP_IB, VP_IC, VP_PER,
  VW_NODE, VW_R, VW_DRIVE } from './gen/vehicles.js';
import { NOBE_COSTUMES } from './gen/costumes.js';
import { ENG_RPM, ENG_LEN, SKID_LEN, SCRAPE_LEN, HORN_LEN } from './gen/audio.js';

// ------------------------------------------------------------------ tuning (25 px = 1 m, 30 fps)
const GRAVITY = 0.04; // px per substep^2
const AERO = 0.000018; // quadratic air drag
const NODE_FRICTION = 0.8; // tangential velocity kept when a body node scrapes the ground
const BOUNCE = 0.08;
const TRACTION_MAX = 0.03; // max tyre push per wheel per substep
const SPIN_DRAG = 20; // how strongly the ground spins a wheel up/down to road speed
const KMH = 4.32; // (px per substep) x substeps -> km/h
const SPIN_RPM = 286.48; // (rad per substep) x substeps -> wheel RPM
const ZOOMS = [1, 0.72, 1.3];
const PEDAL_TILT = 0.35; // how hard the touch pedals tilt the truck in the air (keyboard lean = 1)
const PEDAL_TILT_HEIGHT = 60; // the pedals only tilt the truck when it is this high above the ground
const PARTICLES = 14;
// ground materials: asphalt, dirt, rock, gravel, creek, wood
// colour rows (6 materials each): 0 deep fill, 1 soil band, 2 driving surface, 3 far edge
const MAT_COL = [
  0x7a4c2f, 0x7a4c2f, 0x7a4c2f, 0x7a4c2f, 0x6a4630, 0x7a4c2f,
  0x6f655b, 0xa86d3d, 0xb5693c, 0x8c7d6c, 0x6b5440, 0xa86d3d,
  0x46464b, 0xc99263, 0xd58a55, 0xada190, 0x6f8c95, 0xc49a62,
  0x7c7c82, 0xddb07f, 0xe8a673, 0xc5bba9, 0x9fc4cc, 0xdcbc8a,
];
const MAT_DUSTY = [0, 1, 1, 1, 0, 0]; // wheels throw dust on these

// ------------------------------------------------------------------ sound state (read by the sound sprites)
// loop voices: 0-2 engine layers (idle, low, mid), 3 tyre skid, 4 body scrape, 5 horn
const vVol = [0, 0, 0, 0, 0, 0];
const vPitch = [0, 0, 0, 0, 0, 0];
const vRate = [1, 1, 1, 1, 1, 1];
const vLen = [1, 1, 1, 1, 1, 1];
const vPos = [99, 99, 99, 99, 99, 99];
const vTime = [0, 0, 0, 0, 0, 0];
const vSentVol = [0, 0, 0, 0, 0, 0]; // what each voice last told the audio engine
const vSentPitch = [0, 0, 0, 0, 0, 0];
let sfxName = '';
let sfxVol = 0;
let mechName = '';
let mechVol = 0;

// ------------------------------------------------------------------ helpers (inlined by the compiler)
function groundIndex(x) {
  return Math.min(T_COUNT - 2, Math.max(0, Math.floor((x - T_X0) / T_STEP)));
}

function groundY(x) {
  const k = groundIndex(x);
  return TY[k] + TS[k] * (x - (T_X0 + k * T_STEP));
}

/** One frame of a looping sound voice (runs in that voice's own sprite, once per frame). Volume and
 * pitch are only sent to the audio engine when they change: every update rebuilds its effect chain. */
function voice(i) {
  const vol = vVol[i];
  if (Math.abs(vol - vSentVol[i]) > 0.4) {
    setVolume(vol);
    vSentVol[i] = vol;
  }
  if (vol > 0.5 && Math.abs(vPitch[i] - vSentPitch[i]) > 0.4) {
    setSoundEffect('pitch', vPitch[i]);
    vSentPitch[i] = vPitch[i];
  }
  const now = timer();
  vPos[i] += (now - vTime[i]) * vRate[i];
  vTime[i] = now;
  // restart just before the loop point; the sound file runs on past it, so a late restart never gaps
  if (vol > 0.5 && vPos[i] >= vLen[i] - 0.016 * vRate[i]) {
    startSound('loop');
    vPos[i] = 0;
  }
}

function voiceInit(i) {
  setVolume(0);
  clearSoundEffects();
  vSentVol[i] = 0;
  vSentPitch[i] = 0;
  vPos[i] = 99;
  vTime[i] = timer();
}

stage({ backdrops: [{ name: 'sky', file: 'assets/sky.svg' }] });

sprite('Nobe', { costumes: NOBE_COSTUMES, visible: false }, () => {
  // All game state is local to this sprite: Scratch finds sprite variables faster than global ones.
  // -------------------------------------------------------------- simulation state
  let nodeCount = 0;
  const px = [];
  const py = [];
  const ox = [];
  const oy = [];
  const inv = [];
  const hub = []; // 1 when the node is a wheel hub (wheels collide as circles)

  let beamCount = 0;
  let rigidCount = 0; // beams [0, rigidCount) have no damper
  let groundTop = 0; // highest ground near the truck this substep
  let beamsAlive = 0;
  const ba = []; // node indices are stored 1-based (Scratch style)
  const bb = [];
  const rest = [];
  const rest0 = [];
  const bwa = [];
  const bwb = [];
  const byld = [];
  const bbrk = [];
  const bdamp = []; // velocity damping along the beam
  const alive = [];

  let triCount = 0;
  const te1 = [];
  const te2 = [];
  const te3 = [];
  const tglass = [];
  const talive = [];
  const tdmg = [];

  let ancCount = 0;
  const aa = [];
  const ab = [];
  const ac = [];
  const awa = [];
  const awb = [];
  const awc = [];
  const SX = []; // screen positions: nodes first, then skin anchors
  const SY = [];

  let wheelCount = 0;
  const wn = [];
  const wr = [];
  const wdrive = [];
  const wspin = [];
  const wang = [];
  const wtouch = [];
  const wslip = [];

  // particles (dust, smoke, sparks)
  const qx = [];
  const qy = [];
  const qvx = [];
  const qvy = [];
  const qlife = [];
  const qkind = [];
  let qnext = 0;


  // -------------------------------------------------------------- vehicle + drivetrain state
  let vehicle = 0;
  let power = 0;
  let brakeK = 0;
  let grip = 0;
  let pathFirst = 0;
  let pathPaint = 0;
  let pathBody = 0;
  let pathOver = 0;
  let pathEnd = 0;
  let totalRest = 0;
  let deform = 0;
  let damage = 0;
  let impact = 0;
  let impactCool = 0;
  let scrapeAcc = 0;
  let scrapeX = 0;
  let scrapeY = 0;

  let gear = 1; // -1 reverse, 0 neutral, 1.. forward
  let rpm = 0;
  let load = 0;
  let shiftTimer = 0;
  let limiter = false;
  let engineOn = false;
  let crank = 0;
  let driveSpin = 0; // wheel spin added per substep by the engine
  let braking = false;
  let gas = 0;
  let popTimer = 0;
  let popsLeft = 0;
  let lastGas = 0;

  let throttle = 0;
  let handbrake = false;
  let horn = false;
  let lean = 0;
  let substeps = 3;
  let quality = 2; // 2 full, 1 no vignette/particles/small plants, 0 also no far scenery
  let paused = true;
  let beamView = false;
  let checkpoint = 0;
  let carX = 0;
  let carY = 0;
  let carVX = 0;
  let speedKmh = 0;
  let pushX = 0; // tyre forces collected during a substep, applied to every node in the next one
  let pushY = 0;
  let grounded = false;
  let airFrames = 0;
  let stuckFrames = 0;
  let altitude = 0;
  let carAngle = 0;

  let camX = 0;
  let camY = 60;
  let shake = 0;
  let zoom = 1;
  let zoomMode = 0;
  let decoStart = 0;
  let tvStart = 0; // first visible vertex of the simplified terrain outline
  let request = ''; // queued action from key handlers: reset | crash | zoom | ...
  // Touch controls (phones, tablets, touch-screen Chromebooks). Scratch only tracks one
  // pointer, so driving uses two big pedals and the pedals also tilt the truck in the air.
  let touchMode = false;
  let pointerDown = false;
  let pointerWas = false;
  let pressUsed = false;
  let touchGas = false;
  let touchBrake = false;
  let touchHorn = false;

  let frames = 0;
  let fps = 30;
  let fpsTime = 0;
  let slowFrames = 0;
  let fastFrames = 0;
  let lastTime = 0;

  let muted = false;

  // ---------------------------------------------------------------- vehicle setup
  /** Copy a vehicle's nodes, beams, panels, skin anchors and wheels into the simulation lists. */
  function spawn(v, x, speed) {
    vehicle = v;
    nodeCount = VEH_NODES[v];
    beamCount = VEH_BEAMS[v];
    rigidCount = VEH_RIGID[v];
    triCount = VEH_TRIS[v];
    ancCount = VEH_ANCS[v];
    wheelCount = VEH_WHEELS[v];
    power = VEH_POWER[v];
    brakeK = VEH_BRAKE[v];
    grip = VEH_GRIP[v];
    pathFirst = VEH_PATH0[v];
    pathPaint = pathFirst + VEH_LAYER_PAINT[v];
    pathBody = pathFirst + VEH_LAYER_BODY[v];
    pathOver = pathFirst + VEH_LAYER_OVER[v];
    pathEnd = pathFirst + VEH_PATHS[v];
    const y = groundY(x) + 1;
    const n0 = VEH_NODE0[v];
    px.length = 0;
    py.length = 0;
    ox.length = 0;
    oy.length = 0;
    inv.length = 0;
    hub.length = 0;
    SX.length = 0;
    SY.length = 0;
    for (let i = 0; i < nodeCount; i++) {
      px.push(x + VN_X[n0 + i]);
      py.push(y + VN_Y[n0 + i]);
      ox.push(x + VN_X[n0 + i] - speed);
      oy.push(y + VN_Y[n0 + i]);
      inv.push(VN_INV[n0 + i]);
      hub.push(0);
      SX.push(0);
      SY.push(0);
    }
    const b0 = VEH_BEAM0[v];
    ba.length = 0;
    bb.length = 0;
    rest.length = 0;
    rest0.length = 0;
    bwa.length = 0;
    bwb.length = 0;
    byld.length = 0;
    bbrk.length = 0;
    bdamp.length = 0;
    alive.length = 0;
    totalRest = 0;
    for (let i = 0; i < beamCount; i++) {
      const a = VB_A[b0 + i];
      const b = VB_B[b0 + i];
      const dx = px[b - 1] - px[a - 1];
      const dy = py[b - 1] - py[a - 1];
      const d = Math.sqrt(dx * dx + dy * dy);
      const ia = inv[a - 1];
      const ib = inv[b - 1];
      ba.push(a);
      bb.push(b);
      rest.push(d);
      rest0.push(d);
      bwa.push((VB_K[b0 + i] * ia) / (ia + ib));
      bwb.push((VB_K[b0 + i] * ib) / (ia + ib));
      byld.push(VB_YIELD[b0 + i] * d);
      bbrk.push(VB_BREAK[b0 + i] * d);
      bdamp.push(VB_DAMP[b0 + i]);
      alive.push(1);
      totalRest += d;
    }
    beamsAlive = beamCount;
    const t0 = VEH_TRI0[v];
    te1.length = 0;
    te2.length = 0;
    te3.length = 0;
    tglass.length = 0;
    talive.length = 0;
    tdmg.length = 0;
    for (let i = 0; i < triCount; i++) {
      te1.push(VT_E1[t0 + i]);
      te2.push(VT_E2[t0 + i]);
      te3.push(VT_E3[t0 + i]);
      tglass.push(VT_GLASS[t0 + i]);
      talive.push(1);
      tdmg.push(0);
    }
    const a0 = VEH_ANC0[v];
    aa.length = 0;
    ab.length = 0;
    ac.length = 0;
    awa.length = 0;
    awb.length = 0;
    awc.length = 0;
    for (let i = 0; i < ancCount; i++) {
      aa.push(VA_A[a0 + i]);
      ab.push(VA_B[a0 + i]);
      ac.push(VA_C[a0 + i]);
      awa.push(VA_WA[a0 + i]);
      awb.push(VA_WB[a0 + i]);
      awc.push(VA_WC[a0 + i]);
      SX.push(0);
      SY.push(0);
    }
    const w0 = VEH_WHEEL0[v];
    wn.length = 0;
    wr.length = 0;
    wdrive.length = 0;
    wspin.length = 0;
    wang.length = 0;
    wtouch.length = 0;
    wslip.length = 0;
    for (let i = 0; i < wheelCount; i++) {
      const h = VW_NODE[w0 + i];
      wn.push(h);
      wr.push(VW_R[w0 + i]);
      wdrive.push(VW_DRIVE[w0 + i]);
      wspin.push(speed / VW_R[w0 + i]);
      wang.push(0);
      wtouch.push(0);
      wslip.push(0);
      hub[h - 1] = 1;
    }
    deform = 0;
    damage = 0;
    impact = 0;
    gear = 1;
    shiftTimer = 0;
    carX = x;
    carY = y;
    carVX = speed;
    camX = x;
    camY = y + 40;
    decoStart = 0;
    tvStart = 0;
    for (let i = 0; i < PARTICLES; i++) qlife[i] = 0;
  }

  function respawn() {
    spawn(vehicle, CHECKPOINTS[checkpoint], 0);
  }

  // ---------------------------------------------------------------- physics
  /** One physics substep: integrate, satisfy beams, collide. */
  function substep() {
    const gx = pushX - carVX * Math.abs(carVX) * AERO;
    const gy = pushY - GRAVITY;
    pushX = 0;
    pushY = 0;
    for (let i = 0; i < nodeCount; i++) {
      const x = px[i];
      const y = py[i];
      const vx = x - ox[i] + gx;
      const vy = y - oy[i] + gy;
      ox[i] = x;
      oy[i] = y;
      px[i] = x + vx;
      py[i] = y + vy;
    }
    // rigid beams (no damping) ...
    for (let i = 0; i < rigidCount; i++) {
      if (alive[i] === 1) {
        const a = ba[i];
        const b = bb[i];
        const dx = px[b - 1] - px[a - 1];
        const dy = py[b - 1] - py[a - 1];
        const d = Math.sqrt(dx * dx + dy * dy) + 0.0001;
        let e = d - rest[i];
        if (Math.abs(e) > byld[i]) e = yieldBeam(i, d, e);
        const k = e / d;
        const ka = k * bwa[i];
        const kb = k * bwb[i];
        px[a - 1] += dx * ka;
        py[a - 1] += dy * ka;
        px[b - 1] -= dx * kb;
        py[b - 1] -= dy * kb;
      }
    }
    // ... then the suspension, which also damps the relative velocity along the beam
    for (let i = rigidCount; i < beamCount; i++) {
      if (alive[i] === 1) {
        const a = ba[i];
        const b = bb[i];
        const dx = px[b - 1] - px[a - 1];
        const dy = py[b - 1] - py[a - 1];
        const d = Math.sqrt(dx * dx + dy * dy) + 0.0001;
        let e = d - rest[i];
        if (Math.abs(e) > byld[i]) e = yieldBeam(i, d, e);
        const rvx = px[b - 1] - ox[b - 1] - (px[a - 1] - ox[a - 1]);
        const rvy = py[b - 1] - oy[b - 1] - (py[a - 1] - oy[a - 1]);
        const k = e / d + ((rvx * dx + rvy * dy) / (d * d)) * bdamp[i];
        const ka = k * bwa[i];
        const kb = k * bwb[i];
        px[a - 1] += dx * ka;
        py[a - 1] += dy * ka;
        px[b - 1] -= dx * kb;
        py[b - 1] -= dy * kb;
      }
    }
    // highest ground under the truck: nodes above it cannot touch anything (most of them, most of the time)
    let top = -9999;
    const kL = groundIndex(carX - 130);
    for (let k = kL; k < kL + 14; k++) {
      if (TY[k] > top) top = TY[k];
    }
    top += 4;
    groundTop = top;
    for (let i = 0; i < nodeCount; i++) {
      if (hub[i] === 0 && py[i] < top) {
        const x = px[i];
        const y = py[i];
        const k = groundIndex(x);
        const s = TS[k];
        const pen = TY[k] + s * (x - (T_X0 + k * T_STEP)) + 1.5 - y;
        if (pen > 0) {
          const c = TC[k];
          const nx = -s * c;
          const ny = c;
          const depth = pen * c;
          const vx = x - ox[i];
          const vy = y - oy[i];
          const vn = vx * nx + vy * ny;
          const vt = (vx * ny - vy * nx) * NODE_FRICTION;
          let vn2 = vn;
          if (vn < 0) {
            vn2 = -vn * BOUNCE;
            if (-vn > impact) impact = -vn;
          }
          const qx2 = x + nx * depth;
          const qy2 = y + ny * depth;
          px[i] = qx2;
          py[i] = qy2;
          ox[i] = qx2 - (ny * vt + nx * vn2);
          oy[i] = qy2 - (ny * vn2 - nx * vt);
          // body dragging on the ground: scrape sound and sparks
          scrapeAcc += Math.abs(vt);
          scrapeX = qx2;
          scrapeY = qy2;
        }
      }
    }
    for (let j = 0; j < BOX_COUNT; j++) {
      if (BOX_X1[j] < carX + 160 && BOX_X2[j] > carX - 160) collideBox(j);
    }
    for (let w = 0; w < wheelCount; w++) wheel(w);
  }

  /**
   * Beam i is stretched or squashed past its yield point (e = length - rest): it bends permanently,
   * keeping only the yield distance as spring force, and snaps when bent too far. Returns the new e.
   */
  function yieldBeam(i, d, e) {
    const lim = byld[i];
    if (e > 0) {
      deform += e - lim;
      rest[i] = d - lim;
      if (rest[i] - rest0[i] > bbrk[i]) snap(i);
      return lim;
    }
    deform += -e - lim;
    rest[i] = d + lim;
    if (rest0[i] - rest[i] > bbrk[i]) snap(i);
    return -lim;
  }

  function snap(i) {
    alive[i] = 0;
    beamsAlive--;
    deform += rest0[i];
    impact += 2;
  }

  /** Push body nodes out of box j and roll wheels over its edges. */
  function collideBox(j) {
    const x1 = BOX_X1[j];
    const y1 = BOX_Y1[j];
    const x2 = BOX_X2[j];
    const y2 = BOX_Y2[j];
    for (let i = 0; i < nodeCount; i++) {
      const x = px[i];
      const y = py[i];
      let r = 2;
      if (hub[i] === 1) r = 12;
      if (x > x1 - r && x < x2 + r && y > y1 - r && y < y2 + r) {
        // push out along the shallowest side
        const left = x - (x1 - r);
        const right = x2 + r - x;
        const top = y2 + r - y;
        const vx = x - ox[i];
        const vy = y - oy[i];
        if (top < left && top < right) {
          py[i] = y2 + r;
          oy[i] = py[i] - Math.max(0, vy) * BOUNCE;
          ox[i] = px[i] - vx * NODE_FRICTION;
          if (-vy > impact) impact = -vy;
        } else if (left < right) {
          px[i] = x1 - r;
          ox[i] = px[i] + Math.max(0, vx) * BOUNCE;
          oy[i] = py[i] - vy * NODE_FRICTION;
          if (vx > impact) impact = vx;
        } else {
          px[i] = x2 + r;
          ox[i] = px[i] - Math.min(0, vx) * BOUNCE;
          oy[i] = py[i] - vy * NODE_FRICTION;
          if (-vx > impact) impact = -vx;
        }
      }
    }
  }

  /** Engine torque, brakes and tyre grip for wheel w. */
  function wheel(w) {
    const h = wn[w];
    const R = wr[w];
    let spin = wspin[w];
    if (wdrive[w] === 1) spin += driveSpin;
    if (braking) spin *= brakeK;
    else if (driveSpin === 0) spin *= 0.996;
    if (handbrake) spin *= 0.6;
    const x = px[h - 1];
    const y = py[h - 1];
    wtouch[w] = 0;
    if (y - R > groundTop) {
      // well above every bit of ground near the truck: just spin
      wspin[w] = spin;
      wang[w] -= spin * 57.29578;
      return;
    }
    // Circle vs. terrain: closest point on the three segments around the hub.
    const k0 = groundIndex(x - T_STEP);
    let pen = -99;
    let nx = 0;
    let ny = 1;
    for (let j = k0; j < k0 + 3; j++) {
      const ax = T_X0 + j * T_STEP;
      const ay = TY[j];
      const ey = TY[j + 1] - ay;
      let t = ((x - ax) * T_STEP + (y - ay) * ey) / TL2[j];
      if (t < 0) t = 0;
      if (t > 1) t = 1;
      const qx2 = x - (ax + T_STEP * t);
      const qy2 = y - (ay + ey * t);
      const d = Math.sqrt(qx2 * qx2 + qy2 * qy2) + 0.0001;
      if (R - d > pen) {
        pen = R - d;
        nx = qx2 / d;
        ny = qy2 / d;
      }
    }
    if (y < groundY(x)) {
      // centre ended up underground: push straight out of the surface
      const k = groundIndex(x);
      pen = (groundY(x) - y) * TC[k] + R;
      nx = -TS[k] * TC[k];
      ny = TC[k];
    }
    wtouch[w] = 0;
    if (pen > -1.5) {
      // in contact (with a small margin so tiny hops keep their grip)
      const vx = x - ox[h - 1];
      const vy = y - oy[h - 1];
      const vt = vx * ny - vy * nx;
      // Tyre force: the wheel's surface speed vs. the ground speed, limited by grip.
      let traction = (spin * R - vt) * grip;
      wslip[w] = Math.abs(spin * R - vt);
      if (traction > TRACTION_MAX) traction = TRACTION_MAX;
      if (traction < -TRACTION_MAX) traction = -TRACTION_MAX;
      pushX += ny * traction * 0.5;
      pushY -= nx * traction * 0.5;
      // The road drags the wheel toward rolling speed, without overshooting it.
      const roll = vt / R;
      spin -= (traction * SPIN_DRAG) / R;
      if (traction > 0 && spin < roll) spin = roll;
      if (traction < 0 && spin > roll) spin = roll;
      wtouch[w] = 1;
      if (pen > 0) {
        const vn = vx * nx + vy * ny;
        let vn2 = vn;
        if (vn < 0) {
          vn2 = 0;
          if (-vn > impact + 1) impact = -vn - 1;
        }
        const qx2 = x + nx * pen;
        const qy2 = y + ny * pen;
        px[h - 1] = qx2;
        py[h - 1] = qy2;
        ox[h - 1] = qx2 - (ny * vt + nx * vn2);
        oy[h - 1] = qy2 - (ny * vn2 - nx * vt);
      }
    }
    wspin[w] = spin;
    wang[w] -= spin * 57.29578;
  }

  /** Rotate the whole truck a little (air control / wheelies). */
  function leanCar(dir) {
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < nodeCount; i++) {
      cx += px[i];
      cy += py[i];
    }
    cx /= nodeCount;
    cy /= nodeCount;
    const k = dir * 0.0016;
    for (let i = 0; i < nodeCount; i++) {
      ox[i] -= (cy - py[i]) * k;
      oy[i] -= (px[i] - cx) * k;
    }
  }

  // ---------------------------------------------------------------- engine and automatic gearbox
  /** Turn pedal input into engine RPM, gear changes and wheel torque for this frame. */
  function drivetrain() {
    const v = vehicle;
    const g0 = VEH_GEAR0[v];
    const idle = VEH_IDLE[v];
    if (crank > 0) {
      crank--;
      if (crank === 0) {
        engineOn = true;
        rpm = 1500;
      }
    }
    // pick the direction: down = brake, then reverse once stopped; up = drive
    if (throttle < 0 && carVX < 0.25 && gear >= 0) gear = -1;
    if (throttle > 0 && gear <= 0 && carVX > -0.25) gear = 1;
    gas = 0;
    if ((throttle > 0 && gear > 0) || (throttle < 0 && gear < 0)) gas = 1;
    braking = (throttle < 0 && gear > 0) || (throttle > 0 && gear < 0);
    if (!engineOn) {
      gas = 0;
      rpm += (0 - rpm) * 0.2;
      driveSpin = 0;
      load = 0;
      return;
    }
    let ws = 0;
    let n = 0;
    for (let w = 0; w < wheelCount; w++) {
      if (wdrive[w] === 1) {
        ws += wspin[w];
        n++;
      }
    }
    ws = Math.abs(ws / n);
    let ratio = VEH_REVERSE[v];
    if (gear > 0) ratio = VG_RATIO[g0 + gear - 1];
    const lock = ws * substeps * SPIN_RPM * ratio; // engine RPM if the converter were locked
    load += (gas - load) * (gas === 1 ? 0.35 : 0.25);
    // below its stall speed the torque converter slips: the engine flares up on its own
    const flare = idle + gas * (VEH_STALL[v] - idle);
    let target = lock;
    if (target < flare) target = flare;
    if (target < idle) target = idle;
    if (target > rpm) rpm += (target - rpm) * 0.45;
    else rpm += (target - rpm) * 0.3;
    // automatic gearbox (only with the wheels on the ground)
    if (shiftTimer > 0) shiftTimer--;
    else if (gear > 0 && grounded) {
      const up = 1900 + 3400 * load;
      if (lock > up && gear < VEH_GEARS[v]) {
        gear++;
        shiftTimer = 8;
        mech('clunk', 22);
      } else if (gear > 1) {
        const lower = (lock * VG_RATIO[g0 + gear - 2]) / ratio;
        if (lock < 1050 + 1700 * load && lower < up - 500) {
          gear--;
          shiftTimer = 5;
        }
      }
    }
    // fuel cut at the redline (the limiter makes the engine bounce, like the real thing)
    limiter = gas === 1 && rpm >= VEH_REDLINE[v];
    driveSpin = 0;
    if (gas === 1 && !limiter) {
      let tq = 1 - ((rpm - 3600) / 4300) * ((rpm - 3600) / 4300);
      if (tq < 0.5) tq = 0.5;
      if (lock < flare) tq *= 1.35; // converter torque multiplication at launch
      if (shiftTimer > 0) tq *= 0.3;
      driveSpin = (power * tq * ratio) / VG_RATIO[g0];
      if (gear < 0) driveSpin = -driveSpin;
    }
    // exhaust pops when lifting off at high RPM
    if (lastGas === 1 && gas === 0 && rpm > 3800) popsLeft = 1 + Math.floor(Math.random() * 3);
    lastGas = gas;
    if (popsLeft > 0) {
      popTimer--;
      if (popTimer <= 0) {
        mech('pop', 28 + Math.random() * 28);
        popsLeft--;
        popTimer = 2 + Math.floor(Math.random() * 5);
      }
    }
  }

  function mech(name, vol) {
    if (!muted) {
      mechName = name;
      mechVol = vol;
      broadcast('mech');
    }
  }

  function startEngine() {
    if (!engineOn && crank === 0) {
      crank = 24;
      mech('start', 60);
    }
  }

  // ---------------------------------------------------------------- after physics: state, damage, sounds
  function afterPhysics() {
    let sx = 0;
    let sy = 0;
    let sv = 0;
    let touching = 0;
    for (let w = 0; w < wheelCount; w++) {
      const h = wn[w];
      sx += px[h - 1];
      sy += py[h - 1];
      sv += px[h - 1] - ox[h - 1];
      touching += wtouch[w];
    }
    grounded = touching > 0;
    if (grounded) airFrames = 0;
    else airFrames++;
    carX = sx / wheelCount;
    carY = sy / wheelCount;
    carVX = sv / wheelCount;
    const hr = wn[0];
    const hf = wn[wheelCount - 1];
    carAngle = atan2d(py[hf - 1] - py[hr - 1], px[hf - 1] - px[hr - 1]);
    altitude = carY - groundY(carX);
    if (!grounded && Math.abs(carVX) < 0.15) stuckFrames++;
    else stuckFrames = 0;
    speedKmh = Math.round(Math.abs(carVX) * KMH * substeps);
    damage = Math.min(100, Math.round((deform / totalRest) * 260));
    while (checkpoint < CHECKPOINTS.length - 1 && carX > CHECKPOINTS[checkpoint + 1]) checkpoint++;
    // panels: which are still whole, how bent they are, windows that shattered
    if (frames % 3 === 0) {
      for (let t = 0; t < triCount; t++) {
        if (talive[t] === 1) {
          const e1 = te1[t];
          const e2 = te2[t];
          const e3 = te3[t];
          if (alive[e1 - 1] + alive[e2 - 1] + alive[e3 - 1] < 3) {
            talive[t] = 0;
            tdmg[t] = 1;
            if (tglass[t] === 1) sfx('glass', 58);
          } else {
            let d = Math.abs(rest[e1 - 1] - rest0[e1 - 1]) / bbrk[e1 - 1];
            const d2 = Math.abs(rest[e2 - 1] - rest0[e2 - 1]) / bbrk[e2 - 1];
            const d3 = Math.abs(rest[e3 - 1] - rest0[e3 - 1]) / bbrk[e3 - 1];
            if (d2 > d) d = d2;
            if (d3 > d) d = d3;
            tdmg[t] = Math.min(1, d * 2.5);
          }
        }
      }
    }
    // impacts
    if (impactCool > 0) impactCool--;
    if (impact > 2.2 && impactCool === 0) {
      if (impact > 7) sfx('crash', 72);
      else if (impact > 4) sfx('crunch', Math.min(72, 38 + impact * 6));
      else sfx('thud', Math.min(55, 18 + impact * 10));
      impactCool = 6;
      shake += impact * 0.7;
    }
    impact = 0;
    // tyres: skid when slipping, dust on loose ground
    let slip = 0;
    for (let w = 0; w < wheelCount; w++) {
      if (wtouch[w] === 1) {
        const s = wslip[w];
        if (s > slip) slip = s;
        const h = wn[w];
        const m = TM[groundIndex(px[h - 1])];
        if ((s > 1.6 || (MAT_DUSTY[m] === 1 && Math.abs(carVX) > 1.4)) && frames % 2 === 0) {
          const kind = MAT_DUSTY[m] === 1 ? 'dust' : 'smoke';
          emit(px[h - 1] - carVX * 2, py[h - 1] - wr[w] * 0.7, -carVX * 0.25 + (Math.random() - 0.5) * 0.6, 0.4 + Math.random() * 0.5, kind);
        }
      }
    }
    let skid = 0;
    if (slip > 1.3 && (grounded || Math.abs(carVX) > 0.3)) skid = Math.min(58, (slip - 1.3) * 26);
    vVol[3] += (skid - vVol[3]) * 0.4;
    vPitch[3] = Math.min(30, Math.abs(carVX) * 3) - 10;
    // body scraping along the ground
    const scr = Math.min(65, (scrapeAcc / substeps) * 18);
    vVol[4] += (scr - vVol[4]) * 0.5;
    if (scrapeAcc > 1.2 * substeps && frames % 2 === 0) emit(scrapeX, scrapeY, -carVX * 0.4 + (Math.random() - 0.5), 0.8 + Math.random(), 'spark');
    scrapeAcc = 0;
    vVol[5] = 0;
    if (horn && !muted) vVol[5] = 58;
    if (muted) {
      vVol[3] = 0;
      vVol[4] = 0;
    }
  }

  function sfx(name, vol) {
    if (!muted) {
      sfxName = name;
      sfxVol = vol;
      broadcast('sfx');
    }
  }

  /** Engine sound: crossfade the three recorded layers and pitch them to the RPM. */
  function engineSound() {
    const r = rpm * VEH_PITCH[vehicle];
    let w0 = 0;
    let w1 = 0;
    let w2 = 0;
    if (r < 1150) w0 = 1;
    else if (r < 1550) {
      const t = ((r - 1150) / 400) * 90;
      w0 = cosd(t);
      w1 = sind(t);
    } else if (r < 2500) w1 = 1;
    else if (r < 3100) {
      const t = ((r - 2500) / 600) * 90;
      w1 = cosd(t);
      w2 = sind(t);
    } else w2 = 1;
    let level = 0;
    if (!paused && !muted && (engineOn || rpm > 300)) {
      level = (0.27 + 0.36 * Math.min(1, r / 6000)) * (0.55 + 0.45 * load) * 100;
      if (limiter) level *= 0.55;
      if (!engineOn) level *= rpm / 800;
    }
    vVol[0] = level * w0;
    vVol[1] = level * w1;
    vVol[2] = level * w2;
    for (let i = 0; i < 3; i++) {
      let rr = r / ENG_RPM[i];
      if (rr < 0.2) rr = 0.2;
      vRate[i] = rr;
      vPitch[i] = Math.log2(rr) * 120;
    }
  }

  // ---------------------------------------------------------------- particles
  function emit(x, y, vx, vy, kind) {
    qx[qnext] = x;
    qy[qnext] = y;
    qvx[qnext] = vx;
    qvy[qnext] = vy;
    qlife[qnext] = 1;
    qkind[qnext] = kind;
    qnext = (qnext + 1) % PARTICLES;
  }

  function stepParticles() {
    for (let i = 0; i < PARTICLES; i++) {
      if (qlife[i] > 0) {
        qx[i] += qvx[i] * substeps;
        qy[i] += qvy[i] * substeps;
        if (qkind[i] === 'spark') {
          qvy[i] -= 0.1;
          qlife[i] -= 0.08;
        } else {
          qvx[i] *= 0.94;
          qvy[i] *= 0.94;
          qlife[i] -= 0.035;
        }
      }
    }
  }

  // ---------------------------------------------------------------- input
  function readInput() {
    throttle = 0;
    if (keyPressed('up arrow') || keyPressed('w')) throttle = 1;
    if (keyPressed('down arrow') || keyPressed('s')) throttle = -1;
    lean = 0;
    if (keyPressed('left arrow') || keyPressed('a')) lean = 1;
    if (keyPressed('right arrow') || keyPressed('d')) lean = -1;
    handbrake = keyPressed('space');
    horn = keyPressed('h');
    if (keyPressed('any')) touchMode = false;
    readTouch();
    if (touchHorn) horn = true;
  }

  /** Touch / mouse: hold the on-screen pedals, tap the buttons on the right. */
  function readTouch() {
    pointerWas = pointerDown;
    pointerDown = mouseDown();
    touchGas = false;
    touchBrake = false;
    touchHorn = false;
    if (!pointerDown) {
      pressUsed = false;
      return;
    }
    touchMode = true;
    if (paused) {
      // any tap starts (or resumes) the game
      if (!pointerWas) {
        play();
        pressUsed = true;
      }
      return;
    }
    if (pressUsed) return;
    const mx = mouseX();
    const my = mouseY();
    if (my < -62 && mx < -120) touchBrake = true;
    else if (my < -62 && mx > 120) touchGas = true;
    else if (mx > 172) {
      if (my > -40 && my < -8) touchHorn = true;
      else if (!pointerWas) {
        if (my > 96 && my < 128) request = 'reset';
        else if (my > 62 && my < 94) beamView = !beamView;
        else if (my > 28 && my < 60) request = 'crash';
        else if (my > -74 && my < -42) {
          paused = true;
          pressUsed = true;
          broadcast('title');
        }
      }
    }
    // High in the air the pedals tilt the truck: gas lifts the nose, brake drops it.
    if (touchGas) {
      throttle = 1;
      if (altitude > PEDAL_TILT_HEIGHT) lean = PEDAL_TILT;
    }
    if (touchBrake) {
      throttle = -1;
      if (altitude > PEDAL_TILT_HEIGHT) lean = -PEDAL_TILT;
    }
  }

  function play() {
    paused = false;
    broadcast('play');
    startEngine();
  }

  function handleRequest() {
    if (request === 'reset') respawn();
    else if (request === 'crash') {
      checkpoint = CHECKPOINTS.length - 1;
      spawn(vehicle, CRASH_START, 7.5);
    } else if (request === 'zoom') {
      zoomMode = (zoomMode + 1) % ZOOMS.length;
      zoom = ZOOMS[zoomMode];
    }
    request = '';
  }

  function updateCamera() {
    let look = carVX * substeps * 9;
    if (look > 110) look = 110;
    if (look < -110) look = -110;
    camX += (carX + look - camX) * 0.12;
    camY += (carY + 45 - camY) * 0.1;
    shake *= 0.82;
    if (shake < 0.05) shake = 0;
  }

  function measureFps() {
    frames++;
    const t = timer();
    if (t - fpsTime >= 1) {
      fps = Math.round(frames / (t - fpsTime));
      frames = 0;
      fpsTime = t;
      // Adaptive quality for slow machines (Chromebooks!): first drop eye candy, then a physics
      // substep, then the far scenery. Climb back up the same ladder when there is time to spare.
      if (fps < 22) {
        slowFrames++;
        fastFrames = 0;
        if (slowFrames >= 2) {
          if (quality === 2) quality = 1;
          else if (substeps > 2) substeps--;
          else if (quality === 1) quality = 0;
          slowFrames = 0;
        }
      } else if (fps >= 29) {
        fastFrames++;
        slowFrames = 0;
        if (fastFrames >= 4) {
          if (quality === 0) quality = 1;
          else if (substeps < 3) substeps++;
          else if (quality === 1) quality = 2;
          fastFrames = 0;
        }
      }
    }
  }

  // ---------------------------------------------------------------- drawing: world
  function drawBackground() {
    // Two 520px tiles per layer (the art repeats every 480px), scrolled slower than the camera.
    switchCostume('far');
    setSize(100);
    // the left copy first: the right copy's hazy left edge must end up on top of the overlap
    if (quality > 0) {
      const fx = (-camX * 0.06) % 480;
      const fy = -10 - camY * 0.03;
      goToXY(fx - 480, fy);
      stamp();
      goToXY(fx, fy);
      stamp();
    }
    switchCostume('mid');
    const mx = (-camX * 0.18) % 480;
    const my = -58 - camY * 0.1;
    goToXY(mx - 480, my);
    stamp();
    goToXY(mx, my);
    stamp();
  }

  function drawDecorations(ox2, oy2) {
    const left = camX - 320 / zoom;
    const right = camX + 320 / zoom;
    while (decoStart > 0 && DECO_X[decoStart - 1] > left) decoStart--;
    while (decoStart < DECO_COUNT - 1 && DECO_X[decoStart] < left) decoStart++;
    // Scratch caps a sprite's size by its current costume: pick a small costume before resizing
    switchCostume('sage');
    setSize(zoom * 100);
    let i = decoStart;
    while (i < DECO_COUNT && DECO_X[i] < right) {
      const c = DECO_C[i];
      if (quality === 2 || (c !== 'sage' && c !== 'rock_s')) {
        switchCostume(c);
        goToXY((DECO_X[i] - camX) * zoom + ox2, (DECO_Y[i] - camY) * zoom + oy2);
        stamp();
      }
      i++;
    }
  }

  function drawTerrain(ox2, oy2) {
    const k0 = groundIndex(camX - 300 / zoom);
    const k1 = groundIndex(camX + 300 / zoom) + 1;
    // solid earth below the lowest ground in view: a single stamp...
    let low = 9999;
    for (let k = k0; k <= k1; k += 2) {
      if (TY[k] < low) low = TY[k];
    }
    const earthTop = (low - camY - 18) * zoom + oy2;
    if (earthTop > -172) {
      switchCostume('earth');
      setSize(100);
      goToXY(0, earthTop);
      stamp();
    }
    switchCostume('pen');
    // ...and narrow vertical strokes only where the ground rises above it (hills, ramps)
    setPenSize(T_STEP * zoom + 3);
    setPenColor(MAT_COL[1]);
    penUp();
    let open = false;
    for (let k = k0; k <= k1; k += 2) {
      const top = (TY[k] - camY - 16) * zoom + oy2;
      const top2 = (TY[k + 1] - camY - 16) * zoom + oy2;
      if (top > earthTop + 2 || top2 > earthTop + 2) {
        const x = (T_X0 + k * T_STEP - camX) * zoom + ox2;
        const x2 = x + T_STEP * zoom;
        goToXY(x, top);
        if (!open) {
          penDown();
          open = true;
        }
        goToXY(x, earthTop);
        goToXY(x2, earthTop);
        goToXY(x2, top2);
      } else if (open) {
        penUp();
        open = false;
      }
    }
    penUp();
    // first visible vertex of the simplified outline
    const left = camX - 320 / zoom;
    while (tvStart > 0 && T_X0 + TV_K[tvStart] * T_STEP > left) tvStart--;
    while (tvStart < TV_COUNT - 2 && T_X0 + TV_K[tvStart + 1] * T_STEP < left) tvStart++;
    const right = camX + 320 / zoom;
    terrainPass(22, -11, 1, ox2, oy2, right); // soil / rock layer under the surface
    terrainPass(7, 1.5, 2, ox2, oy2, right); // the driving surface, seen slightly from above
    if (quality < 2) return;
    terrainPass(1.6, 4.4, 3, ox2, oy2, right); // its far edge
    // centre line on the asphalt
    setPenColor(0xe8bb22);
    setPenSize(1.4 * zoom);
    for (let k = k0 - (k0 % 6); k <= k1; k += 6) {
      if (TM[k] === 0) {
        goToXY((T_X0 + k * T_STEP - camX + TNX[k] * 2.6) * zoom + ox2, (TY[k] - camY + TNY[k] * 2.6) * zoom + oy2);
        penDown();
        goToXY((T_X0 + k * T_STEP + 30 - camX + TNX[k] * 2.6) * zoom + ox2, (TY[k] + TS[k] * 20 + TS[k + 1] * 10 - camY + TNY[k] * 2.6) * zoom + oy2);
        penUp();
      }
    }
  }

  /** One coloured band along the simplified terrain outline, offset along the ground normal. */
  function terrainPass(size, off, row, ox2, oy2, right) {
    setPenSize(size * zoom);
    let i = tvStart;
    let m = -1;
    let k = TV_K[i];
    goToXY((T_X0 + k * T_STEP - camX + TNX[k] * off) * zoom + ox2, (TY[k] - camY + TNY[k] * off) * zoom + oy2);
    penDown();
    while (i < TV_COUNT - 1 && T_X0 + k * T_STEP < right) {
      if (TM[k] !== m) {
        m = TM[k];
        setPenColor(MAT_COL[row * 6 + m]);
      }
      i++;
      k = TV_K[i];
      goToXY((T_X0 + k * T_STEP - camX + TNX[k] * off) * zoom + ox2, (TY[k] - camY + TNY[k] * off) * zoom + oy2);
    }
    penUp();
  }

  function drawStructures(ox2, oy2) {
    switchCostume('boulder');
    setSize(zoom * 100);
    for (let j = 0; j < ST_COUNT; j++) {
      if (ST_X[j] + ST_W[j] > camX - 300 / zoom && ST_X[j] < camX + 300 / zoom) {
        switchCostume(ST_C[j]);
        goToXY((ST_X[j] - camX) * zoom + ox2, (ST_Y[j] - camY) * zoom + oy2);
        stamp();
      }
    }
    for (let j = 0; j < BOX_COUNT; j++) {
      if (BOX_X2[j] > camX - 300 / zoom && BOX_X1[j] < camX + 300 / zoom) {
        switchCostume(BOX_COSTUME[j]);
        goToXY(((BOX_X1[j] + BOX_X2[j]) / 2 - camX) * zoom + ox2, (BOX_Y1[j] + 4 - camY) * zoom + oy2);
        stamp();
      }
    }
  }

  // ---------------------------------------------------------------- drawing: the truck
  /** Screen positions of every node and skin anchor. */
  function computePoints(ox2, oy2) {
    for (let i = 0; i < nodeCount; i++) {
      SX[i] = (px[i] - camX) * zoom + ox2;
      SY[i] = (py[i] - camY) * zoom + oy2;
    }
    for (let j = 0; j < ancCount; j++) {
      const a = aa[j] - 1;
      const b = ab[j] - 1;
      const c = ac[j] - 1;
      SX[nodeCount + j] = SX[a] * awa[j] + SX[b] * awb[j] + SX[c] * awc[j];
      SY[nodeCount + j] = SY[a] * awa[j] + SY[b] * awb[j] + SY[c] * awc[j];
    }
  }

  /** Fill skin triangle p (screen points a, b, c) with three fat pen strokes around its incentre.
   * The incentre weights and perimeter come from the rest shape; the inradius follows the current
   * area. The edges are covered by the seam strokes or the black lines drawn over them. */
  function fillTri(p, a, b, c) {
    const ax = SX[a];
    const ay = SY[a];
    const bx = SX[b];
    const by = SY[b];
    const cx = SX[c];
    const cy = SY[c];
    const ix = ax * VP_IA[p] + bx * VP_IB[p] + cx * VP_IC[p];
    const iy = ay * VP_IA[p] + by * VP_IB[p] + cy * VP_IC[p];
    setPenSize(Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / (VP_PER[p] * zoom) + 2.4);
    goToXY((ax + ix) / 2, (ay + iy) / 2);
    penDown();
    goToXY((bx + ix) / 2, (by + iy) / 2);
    goToXY((cx + ix) / 2, (cy + iy) / 2);
    goToXY((ax + ix) / 2, (ay + iy) / 2);
    penUp();
  }

  /** Draw skin paths [from, to): filled triangles, polylines and dots, and chains (polylines whose
   * segments each belong to a panel: the pen lifts over panels that broke off). */
  function drawPaths(from, to) {
    for (let p = from; p < to; p++) {
      const parent = VP_PARENT[p];
      if (parent === 0 || talive[parent - 1] === 1) {
        setPenColor(VP_COL[p]);
        const s = VP_START[p];
        const kind = VP_KIND[p];
        if (kind === 0) {
          fillTri(p, VP_PTS[s] - 1, VP_PTS[s + 1] - 1, VP_PTS[s + 2] - 1);
        } else if (kind === 1) {
          setPenSize(VP_SIZE[p] * zoom);
          const q = VP_PTS[s] - 1;
          goToXY(SX[q], SY[q]);
          penDown();
          for (let k = 1; k < VP_LEN[p]; k++) {
            const r = VP_PTS[s + k] - 1;
            goToXY(SX[r], SY[r]);
          }
          if (VP_CLOSED[p] === 1) goToXY(SX[q], SY[q]);
          penUp();
        } else {
          setPenSize(VP_SIZE[p] * zoom);
          const q = VP_PTS[s] - 1;
          goToXY(SX[q], SY[q]);
          let down = false;
          for (let k = 1; k < VP_LEN[p]; k++) {
            const r = VP_PTS[s + k] - 1;
            const sp = VP_SEGP[s + k];
            if (sp === 0 || talive[sp - 1] === 1) {
              if (!down) {
                penDown();
                down = true;
              }
            } else if (down) {
              penUp();
              down = false;
            }
            goToXY(SX[r], SY[r]);
          }
          penUp();
        }
      }
    }
  }

  function drawWheels() {
    for (let w = 0; w < wheelCount; w++) {
      const h = wn[w];
      switchCostume('wheel');
      setSize((wr[w] / 20.68417) * zoom * 100);
      pointInDirection(90 - wang[w]);
      goToXY(SX[h - 1], SY[h - 1]);
      stamp();
    }
    pointInDirection(90);
  }

  function drawShadow(ox2, oy2) {
    const g = groundY(carX);
    let fade = altitude / 2.2;
    if (fade > 85) fade = 85;
    if (fade < 20) fade = 20;
    switchCostume('shadow');
    setEffect('ghost', fade);
    setSize(zoom * 92);
    goToXY((carX + 4 - camX) * zoom + ox2, (g + 1 - camY) * zoom + oy2);
    stamp();
    clearEffects();
  }

  function drawTruck(ox2, oy2) {
    computePoints(ox2, oy2);
    drawWheels(); // behind the body, like the original
    switchCostume('pen');
    drawPaths(pathPaint, pathBody);
    // see-through cab glass: a costume turned with the window line
    const v = vehicle;
    if (talive[triCount - 1] + talive[triCount - 2] === 2) {
      const f = VEH_GLASS_FROM[v] - 1;
      const t = VEH_GLASS_TO[v] - 1;
      switchCostume(`glass${v}`);
      setSize(zoom * 100);
      pointInDirection(90 - (atan2d(SY[t] - SY[f], SX[t] - SX[f]) - VEH_GLASS_ANGLE[v]));
      goToXY(SX[f], SY[f]);
      stamp();
      pointInDirection(90);
      switchCostume('pen');
    }
    drawPaths(pathBody, pathOver);
    drawPaths(pathOver, pathEnd);
    // brake lamp glow
    if (braking || (gear < 0 && gas === 1)) {
      const l = VEH_LIGHT_TAIL[v] - 1;
      switchCostume('glow_r');
      setSize(zoom * 100);
      setEffect('ghost', 15);
      goToXY(SX[l], SY[l]);
      stamp();
      clearEffects();
    }
  }

  /** Debug view: every beam coloured by how bent it is, nodes as dots. */
  function drawBeams() {
    computePoints(0, 0);
    switchCostume('pen');
    setPenSize(2.2 * zoom);
    for (let i = 0; i < beamCount; i++) {
      if (alive[i] === 1) {
        const q = Math.min(1, (Math.abs(rest[i] - rest0[i]) / bbrk[i]) * 3);
        setPenColor(rgb(60 + 195 * q, 230 - 170 * q, 90 - 50 * q));
        goToXY(SX[ba[i] - 1], SY[ba[i] - 1]);
        penDown();
        goToXY(SX[bb[i] - 1], SY[bb[i] - 1]);
        penUp();
      }
    }
    setPenColor(0xffffff);
    setPenSize(4 * zoom);
    for (let i = 0; i < nodeCount; i++) {
      goToXY(SX[i], SY[i]);
      penDown();
      penUp();
    }
    setPenColor(0x2b2e33);
    for (let w = 0; w < wheelCount; w++) {
      const h = wn[w];
      setPenSize(wr[w] * 2 * zoom);
      goToXY(SX[h - 1], SY[h - 1]);
      penDown();
      penUp();
    }
  }

  function drawParticles(ox2, oy2) {
    for (let i = 0; i < PARTICLES; i++) {
      const life = qlife[i];
      if (life > 0) {
        switchCostume(qkind[i]);
        setEffect('ghost', 100 - life * 70);
        if (qkind[i] === 'spark') setSize(zoom * 100);
        else setSize(zoom * (160 - life * 90));
        goToXY((qx[i] - camX) * zoom + ox2, (qy[i] - camY) * zoom + oy2);
        stamp();
      }
    }
    clearEffects();
  }

  // ---------------------------------------------------------------- drawing: HUD
  function drawText(s, x, y) {
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch !== ' ') {
        switchCostume(ch);
        goToXY(x + i * 12, y);
        stamp();
      }
    }
  }

  /** Seven-segment dashboard digits, right-aligned at x. */
  function drawSeg(s, x, y) {
    const x0 = x - s.length * 13;
    for (let i = 0; i < s.length; i++) {
      switchCostume(`s${s[i]}`);
      goToXY(x0 + i * 13, y);
      stamp();
    }
  }

  function drawHud() {
    switchCostume('gauge');
    setSize(100);
    const gx = -186;
    const gy = 128;
    switchCostume('gauge');
    goToXY(gx, gy);
    stamp();
    // needle
    let f = rpm / 7000;
    if (f > 1) f = 1;
    const a = -225 + f * 270;
    switchCostume('pen');
    setPenColor(0xff5a3a);
    setPenSize(2.6);
    goToXY(gx, gy);
    penDown();
    goToXY(gx + cosd(a) * 36, gy - sind(a) * 36);
    penUp();
    setPenColor(0xd8dde2);
    setPenSize(6);
    goToXY(gx, gy);
    penDown();
    penUp();
    // speed and gear
    drawSeg(`${speedKmh}`, gx + `${speedKmh}`.length * 6.5, gy - 17);
    let g = 'N';
    if (gear < 0) g = 'R';
    else if (gear > 0) g = `${gear}`;
    switchCostume(`s${g}`);
    goToXY(gx - 6.5, gy + 13);
    stamp();
    // damage display: the truck's silhouette, green when new, turning yellow then red
    switchCostume('panel');
    goToXY(118, 176);
    stamp();
    drawText(`${damage}%`, 124, 146);
    switchCostume(`mini${vehicle}`);
    setEffect('color', -damage * 0.667);
    goToXY(190, 140);
    stamp();
    clearEffects();
    if (beamView) {
      drawText('BEAM VIEW', -54, -146);
      drawText(`FPS ${fps} Q${quality}`, 112, 110);
      drawText(`${beamsAlive}/${beamCount}`, 136, 92);
    }
    if (touchMode) drawTouchControls();
    else if (!paused) {
      switchCostume('hint');
      goToXY(0, -169);
      stamp();
    }
    if (stuckFrames > 60 && !paused && frames % 20 < 14) {
      if (touchMode) drawText('TAP RESET', -54, 60);
      else drawText('PRESS R TO RESET', -96, 60);
    }
  }

  function drawTouchControls() {
    setEffect('ghost', touchBrake ? 0 : 35);
    switchCostume('pedal_brake');
    goToXY(-186, -122);
    stamp();
    setEffect('ghost', touchGas ? 0 : 35);
    switchCostume('pedal_gas');
    goToXY(186, -122);
    stamp();
    setEffect('ghost', 20);
    switchCostume('btn_reset');
    goToXY(207, 112);
    stamp();
    switchCostume('btn_beams');
    goToXY(207, 78);
    stamp();
    switchCostume('btn_crash');
    goToXY(207, 44);
    stamp();
    setEffect('ghost', touchHorn ? 0 : 20);
    switchCostume('btn_horn');
    goToXY(207, -24);
    stamp();
    setEffect('ghost', 20);
    switchCostume('btn_help');
    goToXY(207, -58);
    stamp();
    clearEffects();
  }

  function render() {
    eraseAll();
    let sx = 0;
    let sy = 0;
    if (shake > 0) {
      sx = (Math.random() - 0.5) * shake;
      sy = (Math.random() - 0.5) * shake;
    }
    drawBackground();
    drawDecorations(sx, sy);
    drawTerrain(sx, sy);
    drawStructures(sx, sy);
    drawShadow(sx, sy);
    if (beamView) drawBeams();
    else drawTruck(sx, sy);
    if (quality === 2) {
      drawParticles(sx, sy);
      switchCostume('vignette');
      setSize(100);
      goToXY(0, 0);
      stamp();
    }
    drawHud();
    switchCostume('pen');
  }

  // ---------------------------------------------------------------- scripts
  whenFlagClicked(() => {
    hide();
    eraseAll();
    paused = true;
    beamView = false;
    substeps = 3;
    quality = 2;
    zoom = 1;
    zoomMode = 0;
    checkpoint = 0;
    request = '';
    stuckFrames = 0;
    touchMode = false;
    pressUsed = false;
    pointerDown = false;
    engineOn = false;
    crank = 0;
    rpm = 0;
    load = 0;
    shake = 0;
    muted = false;
    fpsTime = timer();
    frames = 0;
    vLen[0] = ENG_LEN[0];
    vLen[1] = ENG_LEN[1];
    vLen[2] = ENG_LEN[2];
    vLen[3] = SKID_LEN;
    vLen[4] = SCRAPE_LEN;
    vLen[5] = HORN_LEN;
    for (let i = 0; i < 6; i++) {
      vVol[i] = 0;
      vPitch[i] = 0;
      vRate[i] = 1;
    }
    spawn(0, CHECKPOINTS[0], 0);
    broadcast('title');
    while (true) tick(); // one atomic frame per loop iteration
  });

  /** Everything that happens in one frame (a custom block that runs without screen refresh). */
  function tick() {
    if (request !== '') handleRequest();
    readInput();
    if (!paused) {
      drivetrain();
      if (lean !== 0) leanCar(lean);
      for (let s = 0; s < substeps; s++) substep();
      afterPhysics();
      stepParticles();
    } else {
      throttle = 0;
      braking = false;
    }
    engineSound();
    updateCamera();
    render();
    measureFps();
  }

  whenKeyPressed('space', () => {
    if (paused) play();
  });
  whenKeyPressed('r', () => {
    request = 'reset';
  });
  whenKeyPressed('x', () => {
    request = 'crash';
  });
  whenKeyPressed('b', () => {
    beamView = !beamView;
  });
  whenKeyPressed('z', () => {
    request = 'zoom';
  });
  whenKeyPressed('m', () => {
    muted = !muted;
  });
  whenKeyPressed('p', () => {
    paused = true;
    broadcast('title');
  });
});

sprite('Title', { costumes: [{ name: 'title', file: 'assets/title.svg' }], x: 0, y: 0, visible: true }, () => {
  whenIReceive('title', () => {
    goToFront();
    show();
  });
  whenIReceive('play', () => {
    hide();
  });
});

// ------------------------------------------------------------------ sound sprites
// Each looping sound lives in its own sprite so it can have its own volume and pitch.
sprite('Engine idle', { sounds: [{ name: 'loop', file: 'assets/engine-idle.wav' }], visible: false }, () => {
  whenFlagClicked(() => {
    voiceInit(0);
    while (true) voice(0);
  });
});
sprite('Engine low', { sounds: [{ name: 'loop', file: 'assets/engine-low.wav' }], visible: false }, () => {
  whenFlagClicked(() => {
    voiceInit(1);
    while (true) voice(1);
  });
});
sprite('Engine mid', { sounds: [{ name: 'loop', file: 'assets/engine-mid.wav' }], visible: false }, () => {
  whenFlagClicked(() => {
    voiceInit(2);
    while (true) voice(2);
  });
});
sprite('Tyres', { sounds: [{ name: 'loop', file: 'assets/sfx-skid.wav' }], visible: false }, () => {
  whenFlagClicked(() => {
    voiceInit(3);
    while (true) voice(3);
  });
});
sprite('Scrape', { sounds: [{ name: 'loop', file: 'assets/sfx-scrape.wav' }], visible: false }, () => {
  whenFlagClicked(() => {
    voiceInit(4);
    while (true) voice(4);
  });
});
sprite('Horn', { sounds: [{ name: 'loop', file: 'assets/sfx-horn.wav' }], visible: false }, () => {
  whenFlagClicked(() => {
    voiceInit(5);
    while (true) voice(5);
  });
});
sprite('Impacts', {
  sounds: [
    { name: 'thud', file: 'assets/sfx-thud.wav' },
    { name: 'crunch', file: 'assets/sfx-crunch.wav' },
    { name: 'crash', file: 'assets/sfx-crash.wav' },
    { name: 'glass', file: 'assets/sfx-glass.wav' },
  ],
  visible: false,
}, () => {
  whenIReceive('sfx', () => {
    setVolume(sfxVol);
    startSound(sfxName);
  });
});
sprite('Mechanical', {
  sounds: [
    { name: 'start', file: 'assets/sfx-start.wav' },
    { name: 'clunk', file: 'assets/sfx-clunk.wav' },
    { name: 'pop', file: 'assets/sfx-pop.wav' },
  ],
  visible: false,
}, () => {
  whenIReceive('mech', () => {
    setVolume(mechVol);
    if (mechName === 'pop') setSoundEffect('pitch', Math.random() * 60 - 30);
    else clearSoundEffects();
    startSound(mechName);
  });
});
