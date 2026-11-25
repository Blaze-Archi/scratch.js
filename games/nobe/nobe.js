// NOBE — a soft-body driving sandbox for Scratch, written in JavaScript and compiled with scratch.js.
//
// Vehicles are made of nodes (point masses) joined by beams (stiff springs). Beams bend
// permanently when overloaded and snap when stretched too far, so crashes crumple the car.
// Everything is drawn with the pen: the terrain, the deforming body mesh, wheels and the HUD.
//
// Build:  node bin/scratchjs.js games/nobe/nobe.js -o dist/Nobe.sb3
import { T_X0, T_STEP, T_COUNT, TY, TS, TC, TNX, TNY, TL2, BOX_COUNT, BOX_X1, BOX_Y1, BOX_X2, BOX_Y2, BOX_COSTUME,
  DECO_COUNT, DECO_X, DECO_Y, DECO_C, CHECKPOINTS, CRASH_START } from './gen/world.js';
import { VEH_NAME, VEH_NODE0, VEH_NODES, VEH_BEAM0, VEH_BEAMS, VEH_TRI0, VEH_TRIS, VEH_LINE0, VEH_LINES,
  VEH_WHEEL0, VEH_WHEELS, VEH_POWER, VEH_MAXSPIN, VEH_GRIP, VEH_COLOR, VEH_DARK, VEH_LIGHT_F, VEH_LIGHT_R,
  VN_X, VN_Y, VN_INV, VB_A, VB_B, VB_K, VB_YIELD, VB_BREAK, VB_DAMP, VT_A, VT_B, VT_C, VT_E1, VT_E2, VT_E3, VT_COL,
  VL_BEAM, VL_SIZE, VL_COL, VW_NODE, VW_R, VW_DRIVE } from './gen/vehicles.js';
import { NOBE_COSTUMES } from './gen/costumes.js';

// ------------------------------------------------------------------ tuning
const GRAVITY = 0.034; // px per substep^2
const DRAG = 0.9994;
const NODE_FRICTION = 0.8; // tangential velocity kept when a body node scrapes the ground
const BOUNCE = 0.08;
const TRACTION_MAX = 0.028; // max tyre push per wheel per substep (~0.8 g for the car)
const SPIN_DRAG = 20; // how strongly the ground spins a wheel up/down to road speed
const KMH = 6; // (px per substep) x substeps -> km/h   (30 fps, 1 m = 18 px)
const ZOOMS = [1, 0.7, 1.35];
const PEDAL_TILT = 0.35; // how hard the touch pedals tilt the car in the air (keyboard lean = 1)
const PEDAL_TILT_HEIGHT = 60; // the pedals only tilt the car when it is this high above the ground

// ------------------------------------------------------------------ simulation state
let nodeCount = 0;
const px = [];
const py = [];
const ox = [];
const oy = [];
const inv = [];
const hub = []; // 1 when the node is a wheel hub (wheels collide as circles)

let beamCount = 0;
let beamsAlive = 0;
const ba = []; // node indices are stored 1-based (Scratch style) so nx[ba[i] - 1] costs nothing
const bb = [];
const rest = [];
const rest0 = [];
const bwa = [];
const bwb = [];
const byld = [];
const bbrk = [];
const bdamp = []; // velocity damping along the beam (only suspension beams use it)
const alive = [];

let triCount = 0;
const ta = [];
const tb = [];
const tc = [];
const te1 = [];
const te2 = [];
const te3 = [];
const tcol = [];

let lineCount = 0;
const lb = [];
const lsize = [];
const lcol = [];

let wheelCount = 0;
const wn = [];
const wr = [];
const wdrive = [];
const wspin = [];
const wang = [];
const wtouch = [];

// ------------------------------------------------------------------ game state
let vehicle = 0;
let power = 0;
let maxSpin = 0;
let grip = 0;
let paintDark = 0;
let lightF = 1;
let lightR = 1;
let totalRest = 0;
let deform = 0;
let damage = 0;
let impact = 0;
let crashCooldown = 0;
let crashVolume = 0;

let throttle = 0;
let handbrake = false;
let lean = 0;
let substeps = 3;
let paused = true;
let beamView = false;
let checkpoint = 0;
let carX = 0;
let carY = 0;
let carVX = 0;
let speedKmh = 0;
let pushX = 0; // tyre forces collected during a substep, applied to every node in the next one
let pushY = 0;

let camX = 0;
let camY = 60;
let zoom = 1;
let zoomMode = 0;
let decoStart = 0;
let request = ''; // queued action from key handlers: reset | crash | vehicle | ...
// Touch controls (phones, tablets, touch-screen Chromebooks). Scratch only tracks one
// pointer, so driving uses two big pedals and the pedals also tilt the car in the air.
let touchMode = false;
let pointerDown = false;
let pointerWas = false;
let pressUsed = false;
let touchGas = false;
let touchBrake = false;
let grounded = false;
let airFrames = 0; // frames since a wheel last touched the ground
let stuckFrames = 0; // frames spent wheels-up and not moving (show a reset hint)
let altitude = 0; // height of the car above the ground under it
let nextVehicle = 0;
let muted = false;

let frames = 0;
let fps = 30;
let fpsTime = 0;
let slowFrames = 0;
let fastFrames = 0;

// ------------------------------------------------------------------ helpers (inlined by the compiler)
function groundIndex(x) {
  return Math.min(T_COUNT - 2, Math.max(0, Math.floor((x - T_X0) / T_STEP)));
}

function groundY(x) {
  const k = groundIndex(x);
  return TY[k] + TS[k] * (x - (T_X0 + k * T_STEP));
}

stage({ backdrops: [{ name: 'sky', file: 'assets/sky.svg' }] });

sprite('Nobe', { costumes: NOBE_COSTUMES, sounds: ['assets/engine.wav', 'assets/crash.wav', 'assets/click.wav'], visible: false }, () => {
  // ---------------------------------------------------------------- vehicle setup
  /** Copy a vehicle's nodes, beams, triangles and wheels into the simulation lists. */
  function spawn(v, x, speed) {
    vehicle = v;
    nodeCount = VEH_NODES[v];
    beamCount = VEH_BEAMS[v];
    triCount = VEH_TRIS[v];
    lineCount = VEH_LINES[v];
    wheelCount = VEH_WHEELS[v];
    power = VEH_POWER[v];
    maxSpin = VEH_MAXSPIN[v];
    grip = VEH_GRIP[v];
    paintDark = VEH_DARK[v];
    lightF = VEH_LIGHT_F[v];
    lightR = VEH_LIGHT_R[v];
    const y = groundY(x) + 22;
    const n0 = VEH_NODE0[v];
    px.length = 0;
    py.length = 0;
    ox.length = 0;
    oy.length = 0;
    inv.length = 0;
    hub.length = 0;
    for (let i = 0; i < nodeCount; i++) {
      px.push(x + VN_X[n0 + i]);
      py.push(y + VN_Y[n0 + i]);
      ox.push(x + VN_X[n0 + i] - speed);
      oy.push(y + VN_Y[n0 + i]);
      inv.push(VN_INV[n0 + i]);
      hub.push(0);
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
    ta.length = 0;
    tb.length = 0;
    tc.length = 0;
    te1.length = 0;
    te2.length = 0;
    te3.length = 0;
    tcol.length = 0;
    for (let i = 0; i < triCount; i++) {
      ta.push(VT_A[t0 + i]);
      tb.push(VT_B[t0 + i]);
      tc.push(VT_C[t0 + i]);
      te1.push(VT_E1[t0 + i]);
      te2.push(VT_E2[t0 + i]);
      te3.push(VT_E3[t0 + i]);
      tcol.push(VT_COL[t0 + i]);
    }
    const l0 = VEH_LINE0[v];
    lb.length = 0;
    lsize.length = 0;
    lcol.length = 0;
    for (let i = 0; i < lineCount; i++) {
      lb.push(VL_BEAM[l0 + i]);
      lsize.push(VL_SIZE[l0 + i]);
      lcol.push(VL_COL[l0 + i]);
    }
    const w0 = VEH_WHEEL0[v];
    wn.length = 0;
    wr.length = 0;
    wdrive.length = 0;
    wspin.length = 0;
    wang.length = 0;
    wtouch.length = 0;
    for (let i = 0; i < wheelCount; i++) {
      const h = VW_NODE[w0 + i];
      wn.push(h);
      wr.push(VW_R[w0 + i]);
      wdrive.push(VW_DRIVE[w0 + i]);
      wspin.push(speed / VW_R[w0 + i]);
      wang.push(0);
      wtouch.push(0);
      hub[h - 1] = 1;
    }
    deform = 0;
    damage = 0;
    impact = 0;
    carX = x;
    carY = y;
    camX = x;
    camY = y + 40;
    decoStart = 0;
  }

  function respawn() {
    spawn(vehicle, CHECKPOINTS[checkpoint], 0);
  }

  // ---------------------------------------------------------------- physics
  /** One physics substep: integrate, satisfy beams, collide. */
  function substep() {
    const gx = pushX;
    const gy = pushY - GRAVITY;
    pushX = 0;
    pushY = 0;
    for (let i = 0; i < nodeCount; i++) {
      const x = px[i];
      const y = py[i];
      const vx = (x - ox[i]) * DRAG + gx;
      const vy = (y - oy[i]) * DRAG + gy;
      ox[i] = x;
      oy[i] = y;
      px[i] = x + vx;
      py[i] = y + vy;
    }
    for (let i = 0; i < beamCount; i++) {
      if (alive[i] === 1) {
        const a = ba[i];
        const b = bb[i];
        const dx = px[b - 1] - px[a - 1];
        const dy = py[b - 1] - py[a - 1];
        const d = Math.sqrt(dx * dx + dy * dy) + 0.0001;
        let r = rest[i];
        const lim = byld[i];
        if (d - r > lim) {
          // stretched past the yield point: the beam permanently lengthens
          deform += d - lim - r;
          r = d - lim;
          rest[i] = r;
          if (r - rest0[i] > bbrk[i]) snap(i);
        } else if (r - d > lim) {
          // compressed past the yield point: the beam permanently shortens (crumples)
          deform += r - d - lim;
          r = d + lim;
          rest[i] = r;
          if (rest0[i] - r > bbrk[i]) snap(i);
        }
        let f = (d - r) / d;
        const dmp = bdamp[i];
        if (dmp > 0) {
          // damper: remove part of the relative velocity along the beam
          const rvx = px[b - 1] - ox[b - 1] - (px[a - 1] - ox[a - 1]);
          const rvy = py[b - 1] - oy[b - 1] - (py[a - 1] - oy[a - 1]);
          f += ((rvx * dx + rvy * dy) / (d * d)) * dmp;
        }
        const fx = dx * f;
        const fy = dy * f;
        const wa = bwa[i];
        const wb = bwb[i];
        px[a - 1] += fx * wa;
        py[a - 1] += fy * wa;
        px[b - 1] -= fx * wb;
        py[b - 1] -= fy * wb;
      }
    }
    for (let i = 0; i < nodeCount; i++) {
      if (hub[i] === 0) {
        const x = px[i];
        const y = py[i];
        const k = groundIndex(x);
        const s = TS[k];
        const pen = TY[k] + s * (x - (T_X0 + k * T_STEP)) + 2 - y;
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
          const qx = x + nx * depth;
          const qy = y + ny * depth;
          px[i] = qx;
          py[i] = qy;
          ox[i] = qx - (ny * vt + nx * vn2);
          oy[i] = qy - (ny * vn2 - nx * vt);
        }
      }
    }
    for (let j = 0; j < BOX_COUNT; j++) {
      if (BOX_X1[j] < carX + 160 && BOX_X2[j] > carX - 160) collideBox(j);
    }
    for (let w = 0; w < wheelCount; w++) wheel(w);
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

  /** Engine, brakes and tyre grip for wheel w. */
  function wheel(w) {
    const h = wn[w];
    const R = wr[w];
    let spin = wspin[w];
    if (wdrive[w] === 1) {
      if (throttle > 0) {
        if (spin < maxSpin) spin += power;
      } else if (throttle < 0) {
        if (carVX > 0.6) spin *= 0.86;
        else if (spin > -maxSpin * 0.45) spin -= power * 0.7;
      } else spin *= 0.996;
    } else spin *= 0.998;
    if (handbrake) spin *= 0.6;
    const x = px[h - 1];
    const y = py[h - 1];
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
      const qx = x - (ax + T_STEP * t);
      const qy = y - (ay + ey * t);
      const d = Math.sqrt(qx * qx + qy * qy) + 0.0001;
      if (R - d > pen) {
        pen = R - d;
        nx = qx / d;
        ny = qy / d;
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
        const qx = x + nx * pen;
        const qy = y + ny * pen;
        px[h - 1] = qx;
        py[h - 1] = qy;
        ox[h - 1] = qx - (ny * vt + nx * vn2);
        oy[h - 1] = qy - (ny * vn2 - nx * vt);
      }
    }
    wspin[w] = spin;
    wang[w] -= spin * 57.29578;
  }

  /** Rotate the whole car a little (air control / wheelies). */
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
    altitude = carY - groundY(carX);
    if (!grounded && Math.abs(carVX) < 0.15) stuckFrames++;
    else stuckFrames = 0;
    speedKmh = Math.round(Math.abs(carVX) * KMH * substeps);
    damage = Math.min(100, Math.round((deform / totalRest) * 260));
    while (checkpoint < CHECKPOINTS.length - 1 && carX > CHECKPOINTS[checkpoint + 1]) checkpoint++;
    // crash sounds
    if (crashCooldown > 0) crashCooldown--;
    if (impact > 3.2 && crashCooldown === 0) {
      crashVolume = Math.min(100, impact * 14);
      crashCooldown = 8;
      broadcast('crash');
    }
    impact = 0;
  }

  // ---------------------------------------------------------------- frame
  function readInput() {
    throttle = 0;
    if (keyPressed('up arrow') || keyPressed('w')) throttle = 1;
    if (keyPressed('down arrow') || keyPressed('s')) throttle = -1;
    lean = 0;
    if (keyPressed('left arrow') || keyPressed('a')) lean = 1;
    if (keyPressed('right arrow') || keyPressed('d')) lean = -1;
    handbrake = keyPressed('space');
    if (keyPressed('any')) touchMode = false;
    readTouch();
  }

  /** Touch / mouse: hold the on-screen pedals, tap the buttons on the right. */
  function readTouch() {
    pointerWas = pointerDown;
    pointerDown = mouseDown();
    touchGas = false;
    touchBrake = false;
    if (!pointerDown) {
      pressUsed = false;
      return;
    }
    touchMode = true;
    if (paused) {
      // any tap starts (or resumes) the game
      if (!pointerWas) {
        paused = false;
        pressUsed = true;
        broadcast('play');
      }
      return;
    }
    if (pressUsed) return;
    const mx = mouseX();
    const my = mouseY();
    if (my < -62 && mx < -120) touchBrake = true;
    else if (my < -62 && mx > 120) touchGas = true;
    else if (!pointerWas && mx > 172) {
      if (my > 95 && my < 129) request = 'reset';
      else if (my > 61 && my < 95) beamView = !beamView;
      else if (my > 27 && my < 61) request = 'crash';
      else if (my > -7 && my < 27) {
        nextVehicle = (vehicle + 1) % VEH_NAME.length;
        request = 'vehicle';
      } else if (my > -41 && my < -7) {
        paused = true;
        pressUsed = true;
        broadcast('title');
      }
    }
    // High in the air the pedals tilt the car: gas lifts the nose, brake drops it.
    if (touchGas) {
      throttle = 1;
      if (altitude > PEDAL_TILT_HEIGHT) lean = PEDAL_TILT;
    }
    if (touchBrake) {
      throttle = -1;
      if (altitude > PEDAL_TILT_HEIGHT) lean = -PEDAL_TILT;
    }
  }

  function handleRequest() {
    if (request === 'reset') respawn();
    else if (request === 'crash') {
      checkpoint = CHECKPOINTS.length - 1;
      spawn(vehicle, CRASH_START, 7.5);
    } else if (request === 'vehicle') spawn(nextVehicle, CHECKPOINTS[checkpoint], 0);
    else if (request === 'zoom') {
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
  }

  function measureFps() {
    frames++;
    const t = timer();
    if (t - fpsTime >= 1) {
      fps = Math.round(frames / (t - fpsTime));
      frames = 0;
      fpsTime = t;
      // Adaptive quality: drop physics substeps on slow machines (Chromebooks!).
      if (fps < 22) {
        slowFrames++;
        fastFrames = 0;
        if (slowFrames >= 2 && substeps > 2) {
          substeps--;
          slowFrames = 0;
        }
      } else if (fps >= 29) {
        fastFrames++;
        slowFrames = 0;
        if (fastFrames >= 4 && substeps < 3) {
          substeps++;
          fastFrames = 0;
        }
      }
    }
  }

  // ---------------------------------------------------------------- drawing
  function drawBackground() {
    // Two 520px tiles per layer (the art repeats every 480px), scrolled slower than the camera.
    switchCostume('far');
    setSize(100);
    const fx = (-camX * 0.08) % 480;
    const fy = -30 - camY * 0.04;
    goToXY(fx, fy);
    stamp();
    goToXY(fx - 480, fy);
    stamp();
    switchCostume('mid');
    const mx = (-camX * 0.22) % 480;
    const my = -62 - camY * 0.12;
    goToXY(mx, my);
    stamp();
    goToXY(mx - 480, my);
    stamp();
  }

  function drawDecorations() {
    const left = camX - 300 / zoom;
    const right = camX + 300 / zoom;
    while (decoStart > 0 && DECO_X[decoStart - 1] > left) decoStart--;
    while (decoStart < DECO_COUNT - 1 && DECO_X[decoStart] < left) decoStart++;
    switchCostume('bush');
    setSize(zoom * 100);
    let i = decoStart;
    while (i < DECO_COUNT && DECO_X[i] < right) {
      switchCostume(DECO_C[i]);
      goToXY((DECO_X[i] - camX) * zoom, (DECO_Y[i] - camY) * zoom);
      stamp();
      i++;
    }
  }

  function drawTerrain() {
    switchCostume('pen');
    const k0 = groundIndex(camX - 300 / zoom);
    const k1 = groundIndex(camX + 300 / zoom) + 1;
    // deep dirt: a zig-zag of narrow vertical strokes (cheap to fill, even on slow GPUs)
    setPenColor(0x4a321f);
    setPenSize(T_STEP * zoom + 3);
    penUp();
    for (let k = k0; k <= k1; k += 2) {
      const x = (T_X0 + k * T_STEP - camX) * zoom;
      const x2 = x + T_STEP * zoom;
      goToXY(x, (TY[k] - camY - 30) * zoom);
      penDown();
      goToXY(x, -190);
      goToXY(x2, -190);
      goToXY(x2, (TY[k + 1] - camY - 30) * zoom);
    }
    penUp();
    // topsoil
    setPenColor(0x6e4b2c);
    setPenSize(52 * zoom);
    for (let k = k0; k <= k1; k++) {
      goToXY((T_X0 + k * T_STEP - camX - TNX[k] * 25) * zoom, (TY[k] - camY - TNY[k] * 25) * zoom);
      penDown();
    }
    penUp();
    // grass
    setPenColor(0x58a63c);
    setPenSize(7 * zoom);
    for (let k = k0; k <= k1; k++) {
      goToXY((T_X0 + k * T_STEP - camX) * zoom, (TY[k] - camY) * zoom);
      penDown();
    }
    penUp();
  }

  function drawProps() {
    switchCostume('block');
    setSize(zoom * 100);
    for (let j = 0; j < BOX_COUNT; j++) {
      if (BOX_X2[j] > camX - 300 / zoom && BOX_X1[j] < camX + 300 / zoom) {
        switchCostume(BOX_COSTUME[j]);
        goToXY(((BOX_X1[j] + BOX_X2[j]) / 2 - camX) * zoom, (BOX_Y1[j] + 4 - camY) * zoom);
        stamp();
      }
    }
  }

  /** Fill a triangle with three fat pen strokes around its incentre, then outline it. */
  function drawTriangle(t) {
    const a = ta[t];
    const b = tb[t];
    const c = tc[t];
    const ax = (px[a - 1] - camX) * zoom;
    const ay = (py[a - 1] - camY) * zoom;
    const bx = (px[b - 1] - camX) * zoom;
    const by = (py[b - 1] - camY) * zoom;
    const cx = (px[c - 1] - camX) * zoom;
    const cy = (py[c - 1] - camY) * zoom;
    const la = Math.sqrt((bx - cx) * (bx - cx) + (by - cy) * (by - cy));
    const lb2 = Math.sqrt((cx - ax) * (cx - ax) + (cy - ay) * (cy - ay));
    const lc = Math.sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by));
    const per = la + lb2 + lc + 0.001;
    const ix = (ax * la + bx * lb2 + cx * lc) / per;
    const iy = (ay * la + by * lb2 + cy * lc) / per;
    const area2 = Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay));
    setPenColor(tcol[t]);
    setPenSize(area2 / per + 1.5);
    goToXY((ax + ix) / 2, (ay + iy) / 2);
    penDown();
    goToXY((bx + ix) / 2, (by + iy) / 2);
    goToXY((cx + ix) / 2, (cy + iy) / 2);
    goToXY((ax + ix) / 2, (ay + iy) / 2);
    penUp();
    setPenColor(paintDark);
    setPenSize(1.6 * zoom);
    goToXY(ax, ay);
    penDown();
    goToXY(bx, by);
    goToXY(cx, cy);
    goToXY(ax, ay);
    penUp();
  }

  function drawCar() {
    switchCostume('pen');
    for (let t = 0; t < triCount; t++) {
      if (alive[te1[t] - 1] + alive[te2[t] - 1] + alive[te3[t] - 1] === 3) drawTriangle(t);
    }
    for (let l = 0; l < lineCount; l++) {
      const e = lb[l];
      if (alive[e - 1] === 1) {
        setPenColor(lcol[l]);
        setPenSize(lsize[l] * zoom);
        goToXY((px[ba[e - 1] - 1] - camX) * zoom, (py[ba[e - 1] - 1] - camY) * zoom);
        penDown();
        goToXY((px[bb[e - 1] - 1] - camX) * zoom, (py[bb[e - 1] - 1] - camY) * zoom);
        penUp();
      }
    }
    // lights
    setPenSize(6 * zoom);
    setPenColor(0xfff2a8);
    goToXY((px[lightF - 1] - camX) * zoom, (py[lightF - 1] - camY) * zoom);
    penDown();
    penUp();
    setPenColor(0xff3b30);
    goToXY((px[lightR - 1] - camX) * zoom, (py[lightR - 1] - camY) * zoom);
    penDown();
    penUp();
    drawWheels();
  }

  function drawWheels() {
    for (let w = 0; w < wheelCount; w++) {
      const h = wn[w];
      const x = (px[h - 1] - camX) * zoom;
      const y = (py[h - 1] - camY) * zoom;
      const R = wr[w] * zoom;
      goToXY(x, y);
      setPenColor(0x1d1d22);
      setPenSize(R * 2);
      penDown();
      penUp();
      setPenColor(0xc9ccd2);
      setPenSize(R * 1.05);
      penDown();
      penUp();
      setPenColor(0x5d636b);
      setPenSize(2.2 * zoom);
      const a = wang[w];
      for (let s = 0; s < 3; s++) {
        goToXY(x, y);
        penDown();
        goToXY(x + cosd(a + s * 120) * R * 0.5, y + sind(a + s * 120) * R * 0.5);
        penUp();
      }
      setPenColor(0x2b2e33);
      setPenSize(R * 0.32);
      goToXY(x, y);
      penDown();
      penUp();
    }
  }

  /** Debug view: every beam coloured by how bent it is, nodes as dots. */
  function drawBeams() {
    switchCostume('pen');
    setPenSize(2.2 * zoom);
    for (let i = 0; i < beamCount; i++) {
      if (alive[i] === 1) {
        const q = Math.min(1, Math.abs(rest[i] - rest0[i]) / bbrk[i] * 3);
        setPenColor(rgb(60 + 195 * q, 230 - 170 * q, 90 - 50 * q));
        goToXY((px[ba[i] - 1] - camX) * zoom, (py[ba[i] - 1] - camY) * zoom);
        penDown();
        goToXY((px[bb[i] - 1] - camX) * zoom, (py[bb[i] - 1] - camY) * zoom);
        penUp();
      }
    }
    setPenColor(0xffffff);
    setPenSize(5 * zoom);
    for (let i = 0; i < nodeCount; i++) {
      goToXY((px[i] - camX) * zoom, (py[i] - camY) * zoom);
      penDown();
      penUp();
    }
    setPenColor(0x2b2e33);
    for (let w = 0; w < wheelCount; w++) {
      const h = wn[w];
      setPenSize(wr[w] * 2 * zoom);
      goToXY((px[h - 1] - camX) * zoom, (py[h - 1] - camY) * zoom);
      penDown();
      penUp();
    }
  }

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

  function drawHud() {
    switchCostume('hud');
    setSize(100);
    goToXY(-236, 176);
    stamp();
    drawText(`${speedKmh} KM/H`, -150, 161);
    drawText(`${damage}%`, -150, 141);
    drawText(`${beamsAlive}/${beamCount}`, -150, 121);
    drawText(VEH_NAME[vehicle], 108, 161);
    drawText(`FPS ${fps}`, 140, 141);
    if (touchMode) drawTouchControls();
    else if (!paused) {
      switchCostume('hint');
      goToXY(0, -169);
      stamp();
    }
    if (beamView) drawText('BEAM VIEW', -54, -146);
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
    switchCostume('btn_car');
    goToXY(207, 10);
    stamp();
    switchCostume('btn_help');
    goToXY(207, -24);
    stamp();
    clearEffects();
  }

  function render() {
    eraseAll();
    drawBackground();
    drawDecorations();
    drawTerrain();
    drawProps();
    if (beamView) drawBeams();
    else drawCar();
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
    zoom = 1;
    zoomMode = 0;
    checkpoint = 0;
    request = '';
    stuckFrames = 0;
    touchMode = false;
    pressUsed = false;
    pointerDown = false;
    fpsTime = timer();
    frames = 0;
    spawn(0, CHECKPOINTS[0], 0);
    broadcast('title');
    while (true) tick(); // one atomic frame per loop iteration
  });

  /** Everything that happens in one frame (a custom block that runs without screen refresh). */
  function tick() {
    if (request !== '') handleRequest();
    readInput();
    if (!paused) {
      if (lean !== 0) leanCar(lean);
      for (let s = 0; s < substeps; s++) substep();
      afterPhysics();
    }
    updateCamera();
    render();
    measureFps();
  }

  whenFlagClicked(() => {
    // Engine sound: loop the sample and bend its pitch with the wheel speed.
    setVolume(60);
    clearSoundEffects();
    while (true) {
      if (paused || muted) {
        stopAllSounds();
        waitUntil(!paused && !muted);
      }
      playSoundUntilDone('engine');
    }
  });

  whenFlagClicked(() => {
    while (true) {
      let rev = 0;
      if (wheelCount > 0) rev = Math.abs(wspin[0]) / maxSpin;
      setSoundEffect('pitch', rev * 110 + Math.abs(throttle) * 25 - 20);
      wait(0.05);
    }
  });

  whenKeyPressed('space', () => {
    if (paused) {
      paused = false;
      broadcast('play');
    }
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
  whenKeyPressed('1', () => {
    nextVehicle = 0;
    request = 'vehicle';
  });
  whenKeyPressed('2', () => {
    nextVehicle = 1;
    request = 'vehicle';
  });
  whenKeyPressed('3', () => {
    nextVehicle = 2;
    request = 'vehicle';
  });
  whenKeyPressed('h', () => {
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
  whenThisSpriteClicked(() => {
    touchMode = true;
    paused = false;
    hide();
  });
});

sprite('Sfx', { sounds: ['assets/crash.wav', 'assets/click.wav'], visible: false }, () => {
  whenIReceive('crash', () => {
    if (!muted) {
      setVolume(crashVolume);
      startSound('crash');
    }
  });
});
