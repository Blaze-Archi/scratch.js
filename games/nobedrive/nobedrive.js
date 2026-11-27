// NOBE DRIVE — free-roam driving with a 3D node-beam ("nobe") truck, for Scratch, written in
// JavaScript and compiled with scratch.js.
//
// The truck is the Nobe pickup: a node-beam mesh in 3D (physics.js) that drives on sprung wheels,
// bends and dents in crashes, and a separate triangle mesh pinned to it (render.js) that is drawn
// with costume stamps. Two maps, each a 940 m square: the GRIDMAP test ground (jumps, a crash
// runway, off-road hills, a drag strip, a skid pad) and the CITY (streets, towers, houses, a park, a
// stadium, a construction site, parked cars and street furniture that falls over when you hit it).
//
// Build:  node games/nobedrive/tools/gen-assets.mjs && node bin/scratchjs.js games/nobedrive/nobedrive.js -o dist/NobeDrive.sb3
import {
  VN_COUNT, VN_BODY, VN_MATCH, VN_X, VN_Y, VN_Z, VN_M, VN_RM, VB_COUNT, VB_ARMS, VB_A, VB_B, VB_YIELD, VB_BREAK,
  VS_COUNT, VS_H, VS_B, VS_K, VS_D, VS_PRE, VS_BUMP, VS_DROOP, VW_COUNT, VW_N, VW_STEER, VW_DRIVE, VW_R, VW_GRIP, VW_SIDE,
  ENG_PEAK, ENG_IDLE, ENG_REDLINE, ENG_STALL, ENG_GEARS, ENG_REVERSE, ENG_FINAL, ENG_BRAKE, WHEEL_R, TRUCK_OZ,
  TV_COUNT, TV_X, TV_Y, TV_Z, TV_P0, TV_PN, TP_N, TP_W, TQ_COUNT, TQ_A, TQ_B, TQ_C, TQ_D, TQ_NX, TQ_NY, TQ_NZ,
  TQ_CX, TQ_CY, TQ_CZ, TQ_MAT, TQ_DYN, TV_DYN, TG_START, TO_COUNT, TO_P0, TO_PN, TOP, TO_F0, TO_FN, TOF, TO_DETAIL, TO_W, TO_RGB,
  PN_COUNT, PN_X, PN_Y, PN_Z, PL_COUNT, PL_A, PL_B, PL_KIND, PL_LEN,
  TM_COS, TM_HUE, TM_BRIGHT, TM_SHADE,
  MAP_FL0, MAP_FL1, MAP_BF0, MAP_BF1, MAP_RG0, MAP_PG0, MAP_SP0, MAP_SPN, MAP_GCOS, MAP_GHUE, MAP_GBRIGHT, MAP_GRGB, BD_NAMES,
  BIG_FLATS, FL_COUNT, FL_V0, FL_VN, FV_X, FV_Y, FL_CX, FL_CY, FL_R, FL_COS, FL_HUE, FL_BRIGHT,
  LN_AX, LN_AY, LN_BX, LN_BY, LN_W, LN_R, LN_RGB, LN_DET,
  SO_COUNT, SO_V0, SO_VN, SV_X, SV_Y, SV_Z, SO_F0, SO_FN, SF_V0, SF_VN, SFV, SF_NX, SF_NY, SF_NZ, SF_D, SF_COS, SF_HUE, SF_BRIGHT,
  SF_D0, SF_DN, SF_DNF, DL_AX, DL_AY, DL_AZ, DL_BX, DL_BY, DL_BZ, DL_W, DL_RGB,
  SO_CX, SO_CY, SO_CZ, SO_R, SO_FLAT, SO_K1X, SO_K1Y, SO_K2X, SO_K2Y,
  PR_X, PR_Y, PR_COS, PR_S, PR_HIT, PR_FAR, PR_DRAG, PR_H, PROP_PXM,
  RG_X0, RG_CELL, RG_N, RG_START, RG_ITEM, PG_X0, PG_N, PG_START, PG_ITEM, PP_START, PP_ITEM,
  SPOT_X, SPOT_Y, SPOT_H, SPOT_NAME, MAP_LIMIT,
  C_BIG, C_TRI_WHITE, FONT_R, FONT_PCT, TRI_STEP, TRI_COUNT, C_TRIS, TRIS_STEP, TRIS_COUNT, TM_RGB, FL_RGB, SF_RGB, C_TYRE, TYRE_PHASES, TYRE_R, C_HILLS, HILLS_W, DEG_PX, C_GLYPH, FONT_CHARS, C_DIGIT,
  C_TACHO, C_SEG, C_SEG_R, SEG_ADV, TACHO_R, DMG_R, DMG_SPAN, DMG_SEGS, DMG_RGB, C_JOY_BASE, C_JOY_KNOB, C_BTN_RESET, C_BTN_CAM, C_BTN_MAP, C_BTN_HORN, C_BTN_ORBIT, C_BTN_ORBIT_ON, C_BTN_SLOW, C_BTN_SLOW_ON, C_BTN_BEAM, C_BTN_BEAM_ON, C_BTN_GATE, C_BTN_GATE_ON, C_BTN_MENU,
  C_SKY_ORBIT, C_GROUND_ORBIT_1, C_MM_BG_1, C_MM_FRAME, C_MM_CAR, C_BIGMAP_1, C_MENU, C_MENU_SEL, C_HELP, CARD_DX, CARD_Y, CARD_W, CARD_H,
  MM_HALF, MM_SCALE, MM_COUNT, MM_X0, MM_Y0, MM_X1, MM_Y1, MM_RGB, MAP_MM0, MM_START, MM_ITEM,
  MAP_BIG, SUN_X, SUN_Y, SUN_Z,
} from './gen/data.js';
import { NOBE_COSTUMES, NOBE_BACKDROPS } from './gen/costumes.js';
import './physics.js';
import './render.js';

// engine sound loops (games/nobe/tools/engine-audio.js): RPM and length of each loop
const ENG_RPM = [850, 1900, 3951.6];
const ENG_LEN = [1.553, 2.0842, 2.0043];
const SKID_LEN = 1.2;
const SCRAPE_LEN = 1;
const HORN_LEN = 0.5;

const AERO = 0.62; // air drag, N per (m/s)^2
const POWER = 125000; // watts at the wheels, at most
const STEER_LOCK = 34; // degrees
const GRIP_G = 8.2; // the steering gives at most this much sideways pull (m/s^2) at speed
const WHEELBASE = 2.88;
const JOY_HOME_X = -150; // touch joystick: where it waits, its reach (px), and the top of its area
const JOY_HOME_Y = -100;
const JOY_R = 52;
const JOY_TOP = 100;
const SLOW_MO = 0.25; // slow motion: time runs at a quarter
const ORBIT_DIST = 9; // orbit camera: distance (m) and pitch range (degrees down)
const ORBIT_PITCH_MIN = 2;
const ORBIT_PITCH_MAX = 40;
const AUTO_QUALITY = true; // lower the quality when frames run slow (off for screenshot builds)

// camera modes: chase, high chase, far (distance, height above the truck, pitch = the backdrop's)
const CAM_DIST = [7.4, 9.6, 15];
const CAM_HEIGHT = [1.45, 3.1, 6.6];
const CAM_PITCH = [5, 12, 24];

// ------------------------------------------------------------------ sound state (read by the sound sprites)
// loop voices: 0-2 engine layers (idle, low, mid), 3 tyre skid, 4 body scrape, 5 horn
const vVol = [0, 0, 0, 0, 0, 0];
const vPitch = [0, 0, 0, 0, 0, 0];
const vRate = [1, 1, 1, 1, 1, 1];
const vLen = [1, 1, 1, 1, 1, 1];
const vPos = [99, 99, 99, 99, 99, 99];
const vTime = [0, 0, 0, 0, 0, 0];
const vSentVol = [0, 0, 0, 0, 0, 0];
const vSentPitch = [0, 0, 0, 0, 0, 0];
let dbg = 0; // debug switches (profiling): 1 no hills, 2 no world, 4 no HUD, 8 no sound, 16 no physics
let sfxName = '';
let sfxVol = 0;
let mechName = '';
let mechVol = 0;

/** One frame of a looping sound voice (runs in that voice's own sprite). Volume and pitch are only
 * sent to the audio engine when they change: every update rebuilds its effect chain. */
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

stage({ backdrops: NOBE_BACKDROPS }, () => {
  whenFlagClicked(() => {
    switchBackdrop('sky_low');
  });
});

sprite('Nobe', { costumes: NOBE_COSTUMES, visible: false }, () => {
  // game state
  let started = false; // false: the map menu is up
  let map = 2; // the map loaded: 1 GRIDMAP, 2 CITY
  let menuSel = 2; // the card the menu highlights
  let spotName = ''; // the place just jumped to, shown for a moment
  let spotTimer = 0;
  let ppBase = 0; // the map's first cell in PP_START
  const fallen = []; // props knocked over (0-based), stood up again once far behind
  const mmSeen = []; // minimap: the pass that last listed each rectangle (one can be in several cells)
  const mmList = []; // ... the rectangles near the truck, in drawing order (listed every few frames)
  let mmNo = 0;
  let mmAt = -99;
  let paused = false;
  let showMap = false;
  let hudOn = true; // V: photo mode hides the HUD
  let camMode = 0;
  let camYawS = 0; // smoothed camera heading
  let camOrbit = 0; // Q/E
  let cx0 = 0; // smoothed camera position
  let cy0 = 0;
  let cz0 = 0;
  let camPull = 1; // how far out along the line from the truck the camera may go (solids in the way)
  let camFX = 0; // the camera after keeping it out of solids
  let camFY = 0;
  let camFZ = 0;
  let heading = 0; // truck heading, degrees clockwise from north
  // controls
  let gasIn = 0;
  let brakeIn = 0;
  let steerIn = 0; // -1 .. 1
  let steerS = 0; // smoothed
  let handIn = false;
  let hornIn = false;
  let touchMode = false;
  let grab = 0; // what the pointer holds: 0 nothing, 1 joystick, 4 a button (or nothing)
  // touch joystick: its centre (it moves to where the finger lands) and the knob's offset
  let joyX = JOY_HOME_X;
  let joyY = JOY_HOME_Y;
  let knobX = 0;
  let knobY = 0;
  // orbit camera: on/off, its angle from straight behind the truck, its pitch, the drag
  let orbitOn = false;
  let orbYaw = 0;
  let orbPitch = 14;
  let dragX = 0;
  let dragY = 0;
  let lastKey = '';
  let keyWas = false;
  // drivetrain
  let gear = 1;
  let rpm = 800;
  let load = 0;
  let shiftTimer = 0;
  let speedKmh = 0;
  let wheelSpeed = 0;
  let grounded = false;
  let lastGas = 0;
  let damage = 0;
  let lostHeard = 0; // wheels lost so far that have been heard
  let impactCool = 0;
  let fps = 30;
  let fpsTimer = 0;
  let fpsFrames = 0;
  let slowSecs = 0;
  let fastSecs = 0;

  // ---------------------------------------------------------------- setup

  /** Copy the solids into the physics (planes, bounding spheres) and map m's grid. */
  function setupWorldPhysics(m) {
    plx.length = 0;
    ply.length = 0;
    plz.length = 0;
    pld.length = 0;
    for (let f = 0; f < SF_NX.length; f++) {
      plx.push(SF_NX[f]);
      ply.push(SF_NY[f]);
      plz.push(SF_NZ[f]);
      pld.push(SF_D[f]);
    }
    spl0.length = 0;
    spln.length = 0;
    scx.length = 0;
    scy.length = 0;
    scz.length = 0;
    scr.length = 0;
    smark.length = 0;
    for (let s = 0; s < SO_COUNT; s++) {
      spl0.push(SO_F0[s]);
      spln.push(SO_FN[s]);
      scx.push(SO_CX[s]);
      scy.push(SO_CY[s]);
      scz.push(SO_CZ[s]);
      scr.push(SO_R[s]);
      smark.push(0);
    }
    solidCount = SO_COUNT;
    gridX0 = PG_X0;
    gridY0 = PG_X0;
    gridW = PG_N;
    gridH = PG_N;
    cellStart.length = 0;
    const g0 = MAP_PG0[m - 1];
    for (let i = 0; i <= PG_N * PG_N; i++) cellStart.push(PG_START[g0 + i]);
    cellSolid.length = 0;
    for (let i = 0; i < PG_ITEM.length; i++) cellSolid.push(PG_ITEM[i]);
    ppBase = (m - 1) * (PG_N * PG_N + 1);
  }

  /** Load map m: physics, renderer, a fresh truck at its first place. */
  function loadMap(m) {
    map = m;
    setupWorldPhysics(m);
    worldRenderInit(m);
    fallen.length = 0;
    mmAt = -99;
    goSpot(0);
    for (let i = 0; i < 30; i++) stepPhysics();
    afterPhysics();
    cz0 = carZ + CAM_HEIGHT[camMode];
    spotTimer = 0;
    if (!orbitOn) switchBackdrop(BD_NAMES[(map - 1) * 3 + camMode]);
  }

  /** Map chosen on the menu: load it (unless it is the one already here) and drive. */
  function chooseMap(m) {
    if (m !== map) loadMap(m);
    started = true;
    showMap = false;
    spotName = SPOT_NAME[MAP_SP0[map - 1]];
    spotTimer = 60;
    mech('start', 55);
  }

  /** Back to the map menu (the truck stays where it is). */
  function openMenu() {
    started = false;
    paused = false;
    menuSel = map;
  }

  /** A fresh truck at (x, y) facing `head` degrees (clockwise from north), dropped from `lift`. */
  function spawnTruck(x, y, head, lift) {
    clearCar();
    const c = cosd(head);
    const s = sind(head);
    for (let i = 0; i < VN_COUNT; i++) addNode(x + VN_X[i] * c + VN_Y[i] * s, y - VN_X[i] * s + VN_Y[i] * c, VN_Z[i] + lift, VN_M[i], VN_RM[i]);
    bodyCount = VN_BODY;
    matchCount = VN_MATCH;
    for (let i = 0; i < VB_COUNT; i++) {
      addBeam(VB_A[i], VB_B[i], VB_YIELD[i], VB_BREAK[i]);
      if (i === VB_ARMS - 1) armsDone();
    }
    for (let i = 0; i < VS_COUNT; i++) addSpring(VS_H[i], VS_B[i], VS_K[i], VS_D[i], VS_PRE[i], VS_BUMP[i], VS_DROOP[i]);
    for (let i = 0; i < VW_COUNT; i++) addWheel(VW_N[i], VW_STEER[i], VW_DRIVE[i], VW_R[i], VW_GRIP[i]);
    // parts: hood crease, tailgate, bumpers
    for (let i = 0; i < PN_COUNT; i++) addPartNode(x + PN_X[i] * c + PN_Y[i] * s, y - PN_X[i] * s + PN_Y[i] * c, PN_Z[i] + lift);
    for (let i = 0; i < PL_COUNT; i++) addLink(PL_A[i], PL_B[i], PL_KIND[i], PL_LEN[i]);
    setSubsteps(3);
    carFrame();
    gear = 1;
    rpm = ENG_IDLE;
    heading = head;
    camYawS = head;
    damage = 0;
    for (let w = 0; w < 4; w++) wangle[w] = 0;
  }

  function resetHere() {
    carFrame();
    let x = carX;
    let y = carY;
    const lim = MAP_LIMIT - 8;
    if (x < 0 - lim) x = 0 - lim;
    if (x > lim) x = lim;
    if (y < 0 - lim) y = 0 - lim;
    if (y > lim) y = lim;
    spawnTruck(x, y, heading, 0.6);
    mech('start', 55);
  }

  // ---------------------------------------------------------------- input

  function key(k) {
    return keyPressed(k);
  }

  function readInput() {
    let gas = 0;
    let brk = 0;
    let steer = 0;
    if (key('up arrow') || key('w')) gas = 1;
    if (key('down arrow') || key('s')) brk = 1;
    if (key('left arrow') || key('a')) steer -= 1;
    if (key('right arrow') || key('d')) steer += 1;
    handIn = key('space');
    hornIn = key('h');
    if (keyPressed('any')) touchMode = false;
    // one pointer (Scratch follows one finger): the joystick or a button. The stick's centre goes
    // where the finger lands, anywhere on the lower part of the screen: push up to drive, down to
    // brake and then reverse, sideways to steer (all of them by how far).
    if (mouseDown()) {
      const mx = mouseX();
      const my = mouseY();
      if (!touchMode && !orbitOn && started) {
        touchMode = true;
        grab = 4; // the first touch only shows the controls
      }
      if (grab === 0) {
        if (!started) {
          // the map menu: a click or a tap on a card
          grab = 4;
          press(mx, my);
          if (started) touchMode = true; // picked by pointer: show the touch controls (a key hides them)
        } else if (!touchMode) {
          // a mouse with the orbit camera on: every drag looks around
          grab = 5;
        } else if (my >= JOY_TOP) {
          grab = 4;
          press(mx, my);
        } else if (orbitOn && (mx - JOY_HOME_X) * (mx - JOY_HOME_X) + (my - JOY_HOME_Y) * (my - JOY_HOME_Y) > 80 * 80) {
          // orbit camera: the stick stays home, a drag anywhere else looks around
          grab = 5;
        } else {
          grab = 1;
          joyX = JOY_HOME_X;
          joyY = JOY_HOME_Y;
          if (!orbitOn) {
            joyX = Math.max(-240 + JOY_R, Math.min(240 - JOY_R, mx));
            joyY = Math.max(-180 + JOY_R, Math.min(JOY_TOP - JOY_R * 0.5, my));
          }
        }
        dragX = mx;
        dragY = my;
      }
      if (grab === 5) {
        // grab the world: drag sideways to swing round the truck, down to look from higher up
        orbYaw -= (mx - dragX) * 0.6;
        orbPitch = Math.max(ORBIT_PITCH_MIN, Math.min(ORBIT_PITCH_MAX, orbPitch - (my - dragY) * 0.3));
        dragX = mx;
        dragY = my;
      }
      if (grab === 1) {
        let dx = mx - joyX;
        let dy = my - joyY;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > JOY_R) {
          dx = (dx * JOY_R) / d;
          dy = (dy * JOY_R) / d;
        }
        knobX = dx;
        knobY = dy;
        // a small dead zone in the middle; full travel well before the rim, so a diagonal push
        // still gives full throttle and a good deal of steering
        const sx = dx / JOY_R;
        const sy = dy / JOY_R;
        if (sx > 0.1) steer = (sx - 0.1) / 0.65;
        else if (sx < -0.1) steer = (sx + 0.1) / 0.65;
        if (sy > 0.16) gas = Math.min(1, (sy - 0.16) / 0.6);
        else if (sy < -0.16) brk = Math.min(1, (0 - sy - 0.16) / 0.6);
      }
    } else grab = 0;
    if (grab !== 1) {
      // let go: the knob springs back and the stick drifts home
      knobX *= 0.4;
      knobY *= 0.4;
      joyX += (JOY_HOME_X - joyX) * 0.25;
      joyY += (JOY_HOME_Y - joyY) * 0.25;
    }
    if (steer > 1) steer = 1;
    if (steer < -1) steer = -1;
    gasIn = gas;
    brakeIn = brk;
    steerIn = steer;
  }

  /** Which map card is at (mx, my) on the menu (0: none)? */
  function cardAt(mx, my) {
    if (Math.abs(my - CARD_Y) < CARD_H / 2 + 4) {
      if (Math.abs(mx + CARD_DX) < CARD_W / 2 + 4) return 1;
      if (Math.abs(mx - CARD_DX) < CARD_W / 2 + 4) return 2;
    }
    return 0;
  }

  /** A tap or click: a map card on the menu; else the touch buttons (top right): ORBIT, MAP, CAM,
   * RESET, and below them MAPS, SLOW, BEAMS, GATE. */
  function press(mx, my) {
    if (!started) {
      const c = cardAt(mx, my);
      if (c > 0) chooseMap(c);
    } else if (my > 146 && mx > -4) {
      if (mx > 178) resetHere();
      else if (mx > 116) nextCamera();
      else if (mx > 54) showMap = !showMap;
      else toggleOrbit();
    } else if (my > 112 && mx > -4) {
      if (mx > 178) toggleGate();
      else if (mx > 116) toggleBeams();
      else if (mx > 54) toggleSlow();
      else openMenu();
    }
  }

  function toggleSlow() {
    if (timeScale < 1) setTimeScale(1);
    else setTimeScale(SLOW_MO);
  }

  /** Beam view: off, beams over the truck, beams only. */
  function toggleBeams() {
    beamView = (beamView + 1) % 3;
  }

  function toggleGate() {
    setGate(!gateOpen);
    mech('clunk', 60);
  }

  /** Orbit camera on or off: it starts from where the camera is now. */
  function toggleOrbit() {
    orbitOn = !orbitOn;
    if (orbitOn) {
      orbYaw = camOrbit;
      orbPitch = CAM_PITCH[camMode] + 4;
    } else switchBackdrop(BD_NAMES[(map - 1) * 3 + camMode]);
  }

  function nextCamera() {
    if (orbitOn) toggleOrbit();
    camMode = (camMode + 1) % 3;
    switchBackdrop(BD_NAMES[(map - 1) * 3 + camMode]);
  }

  // ---------------------------------------------------------------- driving

  function drivetrain() {
    // gas and brake: brake to a stop, then reverse; gas from reverse brings drive back
    if (brakeIn > 0 && gasIn === 0 && carSpeed < 0.6 && gear >= 1) gear = -1;
    if (gasIn > 0 && gear < 0 && carSpeed > -0.6) gear = 1;
    let gas = gasIn;
    let brk = brakeIn;
    if (gear < 0) {
      gas = brakeIn;
      brk = gasIn;
    }
    // wheel speed from the driven wheels' rolling (metres per frame -> m/s)
    let ws = 0;
    let touching = 0;
    let on = 0;
    for (let w = 0; w < wheelCount; w++) {
      if (woff[w] === 0) {
        ws += wspin[w];
        on++;
        if (wtouch[w] > 0) touching++;
      }
    }
    wheelSpeed = (Math.abs(ws / Math.max(1, on)) * 30) / timeScale; // (slow motion: shorter frames)
    grounded = touching > 1;
    let ratio = ENG_REVERSE;
    if (gear > 0) ratio = ENG_GEARS[gear - 1];
    const lock = (wheelSpeed / (6.2832 * WHEEL_R)) * 60 * ratio * ENG_FINAL; // RPM with the converter locked
    load += (gas - load) * 0.3;
    // the torque converter slips below its stall speed, so the engine flares up on its own
    const flare = ENG_IDLE + gas * (ENG_STALL - ENG_IDLE);
    let target = lock;
    if (target < flare) target = flare;
    if (!grounded && gas > 0) target = Math.max(target, ENG_REDLINE * 0.92);
    rpm += (target - rpm) * 0.35;
    // automatic gearbox
    if (shiftTimer > 0) shiftTimer--;
    else if (gear > 0 && grounded) {
      const up = 1900 + 3300 * load;
      if (lock > up && gear < 6) {
        gear++;
        shiftTimer = 9;
        mech('clunk', 18);
      } else if (gear > 1 && lock < 1100 + 1600 * load && (lock * ENG_GEARS[gear - 2]) / ratio < up - 500) {
        gear--;
        shiftTimer = 6;
      }
    }
    // engine force at the wheels (falls off past the torque peak, capped by power)
    let force = 0;
    if (gas > 0 && rpm < ENG_REDLINE) {
      let tq = 1 - ((rpm - 3600) / 4300) * ((rpm - 3600) / 4300);
      if (tq < 0.55) tq = 0.55;
      if (lock < flare) tq *= 1.3;
      if (shiftTimer > 0) tq *= 0.35;
      force = (gas * ENG_PEAK * tq * ratio) / ENG_GEARS[0];
      const cap = POWER / Math.max(4, Math.abs(carSpeed));
      if (force > cap) force = cap;
      if (gear < 0) force = 0 - force;
    }
    // air drag through the tyres (only on the ground)
    if (grounded) force -= AERO * carSpeed * Math.abs(carSpeed);
    driveForce = force;
    brakeForce = brk * ENG_BRAKE;
    if (gas === 0 && brk === 0 && Math.abs(carSpeed) < 0.4) brakeForce = ENG_BRAKE * 0.25; // parked
    handbrake = handIn;
    // steering: smoothed, and less lock as the speed rises
    let rate = 0.14;
    if (Math.abs(steerIn) < Math.abs(steerS)) rate = 0.22;
    steerS += (steerIn - steerS) * rate;
    const v = Math.abs(carSpeed);
    let lockDeg = atand((WHEELBASE * GRIP_G) / (v * v + 0.01));
    if (lockDeg > STEER_LOCK) lockDeg = STEER_LOCK;
    steerAngle = steerS * lockDeg;
    lastGas = gas;
  }

  // ---------------------------------------------------------------- after the physics

  function afterPhysics() {
    carFrame();
    heading = atand(fwdX / fwdY);
    if (fwdY < 0) heading += 180;
    speedKmh = Math.abs(carSpeed) * 3.6;
    // damage: how much the beams have bent and snapped
    damage = Math.min(100, Math.round(bentTotal * 9 + snappedTotal * 4));
    // impacts
    if (impactCool > 0) impactCool--;
    if (impact > 0.05 && impactCool === 0) {
      if (impact > 0.2) sfx('crash', 90);
      else if (impact > 0.1) sfx('crunch', 70);
      else sfx('thud', 55);
      impactCool = 8;
    } else if (thump > 0.06 && impactCool === 0) {
      sfx('thud', Math.min(80, thump * 500));
      impactCool = 6;
    }
    if (snapped > 0) sfx('glass', 45);
    if (wheelsLost > lostHeard) {
      // a wheel came off
      lostHeard = wheelsLost;
      mech('pop', 85);
      sfx('crunch', 80);
    }
    if (wheelsLost < lostHeard) lostHeard = wheelsLost;
    hitProps();
    // fell through the world? (should not happen) put it back
    if (carZ < -20) resetHere();
  }

  /** Props the truck runs into fall over (lamps, signs, cones ...) and take a little of its speed.
   * They stand up again once they are far behind. */
  function hitProps() {
    const c = Math.floor((carX - PG_X0) / 32);
    const r = Math.floor((carY - PG_X0) / 32);
    if (c >= 0 && r >= 0 && c < PG_N && r < PG_N && carZ < 3.5) {
      const cell = ppBase + r * PG_N + c;
      for (let j = PP_START[cell]; j < PP_START[cell + 1]; j++) {
        const i = PP_ITEM[j] - 1;
        if (pDown[i] === 0) {
          const dx = PR_X[i] - carX;
          const dy = PR_Y[i] - carY;
          const rr = PR_HIT[i] * PR_S[i];
          if (Math.abs(dx * fwdX + dy * fwdY) < 2.75 + rr && Math.abs(dx * rgtX + dy * rgtY) < 1.05 + rr) {
            pDown[i] = 1;
            const v = Math.sqrt(carVX * carVX + carVY * carVY) + 0.01;
            pFallX[i] = carVX / v;
            pFallY[i] = carVY / v;
            fallen.push(i);
            dragCar(PR_DRAG[i]);
            if (PR_DRAG[i] < 0.95) sfx('crunch', Math.min(80, 30 + v * 3));
            else mech('clunk', Math.min(70, 25 + v * 3));
          }
        }
      }
    }
    if (frameNo % 30 === 0 && fallen.length > 0) {
      for (let k = fallen.length - 1; k >= 0; k--) {
        const i = fallen[k];
        const dx = PR_X[i] - carX;
        const dy = PR_Y[i] - carY;
        if (dx * dx + dy * dy > 170 * 170) {
          pDown[i] = 0;
          fallen.splice(k, 1);
        }
      }
    }
  }

  // ---------------------------------------------------------------- camera

  function updateCamera() {
    if (!started) {
      // the map menu: the camera circles the truck slowly
      camYawS += 0.4;
      const c = cosd(16) * 11;
      cx0 = carX - sind(camYawS) * c;
      cy0 = carY - cosd(camYawS) * c;
      cz0 = carZ + 0.6 + sind(16) * 11;
      placeCamera(cx0, cy0, cz0);
      setCamera(camFX, camFY, camFZ, camYawS, 16);
      return;
    }
    if (orbitOn) {
      // orbit: the angle stays with the truck (it swings round corners with it), the pitch is free
      let d = heading + orbYaw - camYawS;
      d = ((d % 360) + 540) % 360 - 180;
      camYawS += d * 0.3;
      const c = cosd(orbPitch) * ORBIT_DIST;
      cx0 = carX - sind(camYawS) * c;
      cy0 = carY - cosd(camYawS) * c;
      cz0 = Math.max(carZ + 0.6 + sind(orbPitch) * ORBIT_DIST, 0.5);
      placeCamera(cx0, cy0, cz0);
      setCamera(camFX, camFY, camFZ, camYawS, orbPitch);
      return;
    }
    let d = heading + camOrbit - camYawS;
    d = ((d % 360) + 540) % 360 - 180;
    camYawS += d * 0.12;
    const dist = CAM_DIST[camMode];
    const tx = carX - sind(camYawS) * dist;
    const ty = carY - cosd(camYawS) * dist;
    const tz = Math.max(carZ + CAM_HEIGHT[camMode], 0.8);
    cx0 += (tx - cx0) * 0.35;
    cy0 += (ty - cy0) * 0.35;
    cz0 += (tz - cz0) * 0.25;
    placeCamera(cx0, cy0, cz0);
    setCamera(camFX, camFY, camFZ, camYawS, CAM_PITCH[camMode]);
  }

  /** Where the camera goes: (x, y, z), unless a solid is in the way. The line from the truck out to
   * the camera is tested at a few points, and the camera stops short of the first one inside or right
   * against a solid (a wall the truck crashed into, a building it backed up to). It comes in at once
   * and eases back out. Leaves it in camFX, camFY, camFZ (the smoothed position is not changed). */
  function placeCamera(x, y, z) {
    const tx = carX;
    const ty = carY;
    const tz = carZ + 1.3;
    let clear = 1;
    for (let k = 1; k <= 5; k++) {
      const t = k / 5;
      if (camBlocked(tx + (x - tx) * t, ty + (y - ty) * t, tz + (z - tz) * t)) {
        clear = Math.max(0.12, (k - 1) / 5 + 0.05);
        k = 99;
      }
    }
    if (clear < camPull) camPull = clear;
    else camPull += (clear - camPull) * 0.12;
    camFX = tx + (x - tx) * camPull;
    camFY = ty + (y - ty) * camPull;
    camFZ = tz + (z - tz) * camPull;
  }

  /** Is (x, y, z) inside a solid or within 0.6 m of one? (the solids of its physics grid cell) */
  function camBlocked(x, y, z) {
    const c = Math.floor((x - gridX0) / 32);
    const r = Math.floor((y - gridY0) / 32);
    let hit = false;
    if (c >= 0 && r >= 0 && c < gridW && r < gridH) {
      const cell = r * gridW + c;
      const end = cellStart[cell + 1];
      for (let j = cellStart[cell]; j < end; j++) {
        const sld = cellSolid[j];
        const dx = scx[sld - 1] - x;
        const dy = scy[sld - 1] - y;
        const dz = scz[sld - 1] - z;
        const rr = scr[sld - 1] + 0.6;
        if (dx * dx + dy * dy + dz * dz < rr * rr) {
          if (solidDistance(sld, x, y, z) < 0.6) {
            hit = true;
            j = end;
          }
        }
      }
    }
    return hit;
  }

  // ---------------------------------------------------------------- HUD

  function stampAt(c, x, y) {
    switchCostume(C_BIG);
    goToXY(x, y);
    switchCostume(c);
    setSize(100);
    pointInDirection(90);
    stamp();
    drawCalls++;
  }

  /** The tachometer at (gx, gy): needle, gear, speed; the damage arc and percentage beside it. */
  function drawTacho(gx, gy) {
    stampAt(C_TACHO, gx, gy);
    // gear above the middle, speed below it, in seven-segment digits
    switchCostume(C_BIG);
    goToXY(gx - SEG_ADV * 0.34, gy + 15);
    if (gear < 0) switchCostume(C_SEG_R);
    else switchCostume(C_SEG + gear);
    setSize(68);
    stamp();
    drawCalls++;
    const digits = String(Math.round(speedKmh));
    for (let i = 0; i < digits.length; i++) stampAt(C_SEG + Number(digits[i]), gx - (digits.length * SEG_ADV) / 2 + i * SEG_ADV, gy - 17);
    // needle: 0 at the bottom left, 7000 RPM at the bottom right
    const a = -225 + Math.min(1, rpm / 7000) * 270;
    switchCostume(C_BIG);
    setPenColor(0xff5a3a);
    setPenSize(2.8);
    goToXY(gx, gy);
    penDown();
    goToXY(gx + cosd(a) * (TACHO_R - 8), gy - sind(a) * (TACHO_R - 8));
    penUp();
    setPenColor(0xd8dde2);
    setPenSize(7);
    goToXY(gx, gy);
    penDown();
    penUp();
    // damage: an arc up the right side, green to red, one piece per tenth
    const fill = (damage / 100) * DMG_SEGS;
    const step = (2 * DMG_SPAN) / DMG_SEGS;
    setPenSize(6.5);
    for (let k = 0; k < DMG_SEGS && k < fill; k++) {
      const a0 = 0 - DMG_SPAN + k * step;
      const a1 = a0 + step * Math.min(1, fill - k);
      setPenColor(DMG_RGB[k]);
      goToXY(gx + cosd(a0) * DMG_R, gy + sind(a0) * DMG_R);
      penDown();
      goToXY(gx + cosd(a1) * DMG_R, gy + sind(a1) * DMG_R);
      penUp();
    }
    const dm = `${damage}%`;
    for (let i = 0; i < dm.length; i++) {
      let k = FONT_PCT;
      if (i < dm.length - 1) k = Number(dm[i]);
      stampAt(C_GLYPH + k, gx + DMG_R + 12 + i * 12, gy);
    }
  }

  /** The zoomed minimap at (mx, my): 200 m round the truck, north up, scrolling as it drives. Ground
   * patches and buildings are rectangles of pen strokes cut to the window (cell by cell from the map's
   * grid; each cell lists patches before what stands on them); then the frame and the truck's arrow. */
  function drawMinimap(mx, my) {
    stampAt(C_MM_BG_1 + map - 1, mx, my);
    const reach = MM_HALF / MM_SCALE;
    if (frameNo - mmAt >= 8 || frameNo < mmAt) mmGather(reach + 40);
    const wx0 = carX - reach;
    const wx1 = carX + reach;
    const wy0 = carY - reach;
    const wy1 = carY + reach;
    switchCostume(C_BIG);
    if (map === 1) {
      // the Gridmap's bold grid lines
      setPenColor(0x8c9088);
      setPenSize(1);
      for (let g = Math.ceil(wx0 / 50) * 50; g <= wx1; g += 50) {
        goToXY(mx + (g - carX) * MM_SCALE, my - MM_HALF);
        penDown();
        goToXY(mx + (g - carX) * MM_SCALE, my + MM_HALF);
        penUp();
      }
      for (let g = Math.ceil(wy0 / 50) * 50; g <= wy1; g += 50) {
        goToXY(mx - MM_HALF, my + (g - carY) * MM_SCALE);
        penDown();
        goToXY(mx + MM_HALF, my + (g - carY) * MM_SCALE);
        penUp();
      }
    }
    for (let k = 0; k < mmList.length; k++) {
      const i = mmList[k];
      const x0 = Math.max(MM_X0[i], wx0);
      const x1 = Math.min(MM_X1[i], wx1);
      const y0 = Math.max(MM_Y0[i], wy0);
      const y1 = Math.min(MM_Y1[i], wy1);
      if (x0 < x1 && y0 < y1) {
        setPenColor(MM_RGB[i]);
        mmRect(mx + (x0 - carX) * MM_SCALE, my + (y0 - carY) * MM_SCALE, mx + (x1 - carX) * MM_SCALE, my + (y1 - carY) * MM_SCALE);
      }
    }
    stampAt(C_MM_FRAME, mx, my);
    switchCostume(C_BIG);
    goToXY(mx, my);
    switchCostume(C_MM_CAR);
    setSize(100);
    pointInDirection(heading);
    stamp();
    pointInDirection(90);
    drawCalls++;
  }

  /** List the minimap's rectangles within `reach` metres of the truck, cell by cell (in drawing order). */
  function mmGather(reach) {
    mmAt = frameNo;
    mmNo++;
    mmList.length = 0;
    const base = MAP_MM0[map - 1];
    const c0 = Math.max(0, Math.floor((carX - reach - RG_X0) / RG_CELL));
    const c1 = Math.min(RG_N - 1, Math.floor((carX + reach - RG_X0) / RG_CELL));
    const r0 = Math.max(0, Math.floor((carY - reach - RG_X0) / RG_CELL));
    const r1 = Math.min(RG_N - 1, Math.floor((carY + reach - RG_X0) / RG_CELL));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const cell = base + r * RG_N + c;
        for (let j = MM_START[cell]; j < MM_START[cell + 1]; j++) {
          const i = MM_ITEM[j - 1] - 1;
          if (mmSeen[i] !== mmNo) {
            mmSeen[i] = mmNo;
            if (MM_X1[i] > carX - reach && MM_X0[i] < carX + reach && MM_Y1[i] > carY - reach && MM_Y0[i] < carY + reach) mmList.push(i);
          }
        }
      }
    }
  }

  function minimapInit() {
    mmAt = -99;
    mmSeen.length = 0;
    for (let i = 0; i < MM_COUNT; i++) mmSeen.push(0);
  }

  /** A screen rectangle filled with pen strokes at most 10 px thick (their round ends stay inside it). */
  function mmRect(x0, y0, x1, y1) {
    const w = x1 - x0;
    const h = y1 - y0;
    if (w >= h) {
      const n = Math.ceil(h / 10);
      const t = h / n;
      setPenSize(t + 0.6);
      for (let k = 0; k < n; k++) {
        const y = y0 + t * (k + 0.5);
        goToXY(x0 + t / 2, y);
        penDown();
        goToXY(x1 - t / 2, y);
        penUp();
      }
    } else {
      const n = Math.ceil(w / 10);
      const t = w / n;
      setPenSize(t + 0.6);
      for (let k = 0; k < n; k++) {
        const x = x0 + t * (k + 0.5);
        goToXY(x, y0 + t / 2);
        penDown();
        goToXY(x, y1 - t / 2);
        penUp();
      }
    }
    drawCalls += Math.ceil(Math.max(1, Math.min(w, h)) / 10);
  }

  function drawText(s, x, y) {
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch !== ' ') {
        let k = 0;
        for (let j = 0; j < FONT_CHARS.length; j++) {
          if (FONT_CHARS[j] === ch) k = j;
        }
        stampAt(C_GLYPH + k, x + i * 12, y);
      }
    }
  }

  function drawHud() {
    clearEffects();
    if (!started) {
      // the map menu: the card under the pointer (or the one loaded) lights up
      stampAt(C_MENU, 0, 0);
      const c = cardAt(mouseX(), mouseY());
      if (c > 0 && !touchMode) menuSel = c;
      if (menuSel === 1) stampAt(C_MENU_SEL, 0 - CARD_DX, CARD_Y);
      else stampAt(C_MENU_SEL, CARD_DX, CARD_Y);
      return;
    }
    drawTacho(-176, 112);
    // the zoomed minimap, or the whole map (M)
    if (!showMap) {
      if (touchMode) drawMinimap(168, 46);
      else drawMinimap(168, 110);
    } else {
      stampAt(C_BIGMAP_1 + map - 1, 0, 0);
      setPenColor(rgb(255, 60, 40));
      setPenSize(8);
      switchCostume(C_BIG);
      goToXY((carX / (2 * MAP_LIMIT + 20)) * MAP_BIG, (carY / (2 * MAP_LIMIT + 20)) * MAP_BIG);
      penDown();
      penUp();
    }
    if (touchMode) {
      // joystick, buttons
      stampAt(C_JOY_BASE, joyX, joyY);
      stampAt(C_JOY_KNOB, joyX + knobX, joyY + knobY);
      stampAt(C_BTN_RESET, 208, 162);
      stampAt(C_BTN_CAM, 148, 162);
      stampAt(C_BTN_MAP, 88, 162);
      if (orbitOn) stampAt(C_BTN_ORBIT_ON, 28, 162);
      else stampAt(C_BTN_ORBIT, 28, 162);
      if (timeScale < 1) stampAt(C_BTN_SLOW_ON, 88, 128);
      else stampAt(C_BTN_SLOW, 88, 128);
      if (beamView > 0) stampAt(C_BTN_BEAM_ON, 148, 128);
      else stampAt(C_BTN_BEAM, 148, 128);
      if (gateOpen) stampAt(C_BTN_GATE_ON, 208, 128);
      else stampAt(C_BTN_GATE, 208, 128);
      stampAt(C_BTN_MENU, 28, 128);
    }
    if (!touchMode) {
      if (orbitOn) drawText('ORBIT CAM - DRAG TO LOOK', -144, -150);
      if (timeScale < 1) drawText('SLOW MOTION', -66, -170);
    }
    if (spotTimer > 0) {
      spotTimer--;
      drawText(spotName, 0 - spotName.length * 6, 60);
    }
    if (paused) stampAt(C_HELP, 0, 0);
  }

  // ---------------------------------------------------------------- sound

  function sfx(name, vol) {
    sfxName = name;
    sfxVol = vol;
    broadcast('sfx');
  }

  function mech(name, vol) {
    mechName = name;
    mechVol = vol;
    broadcast('mech');
  }

  function engineSound() {
    const r = rpm;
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
    if (started && !paused) level = (0.27 + 0.36 * Math.min(1, r / 6000)) * (0.55 + 0.45 * load) * 100;
    vVol[0] = level * w0;
    vVol[1] = level * w1;
    vVol[2] = level * w2;
    for (let i = 0; i < 3; i++) {
      let rr = r / ENG_RPM[i];
      if (rr < 0.2) rr = 0.2;
      vRate[i] = rr;
      vPitch[i] = Math.log2(rr) * 120;
    }
    // tyres sliding, body scraping, horn
    let slide = 0;
    for (let w = 0; w < wheelCount; w++) slide += wslip[w];
    let skid = 0;
    if (started && !paused && grounded) skid = Math.min(70, slide * 140);
    vVol[3] += (skid - vVol[3]) * 0.4;
    vPitch[3] = Math.min(30, Math.abs(carSpeed) * 0.9) - 10;
    let scr = 0;
    if (started && !paused) scr = Math.min(75, scrape * 600);
    vVol[4] += (scr - vVol[4]) * 0.5;
    vVol[5] = 0;
    if (hornIn && !paused) vVol[5] = 58;
  }

  // ---------------------------------------------------------------- the frame

  /** Frame rate, once a second; slow frames lower the quality (draw distance, trees, outlines),
   * fast ones raise it again. */
  function measureFps() {
    fpsFrames++;
    if (timer() - fpsTimer > 1) {
      fps = fpsFrames / (timer() - fpsTimer);
      fpsTimer = timer();
      fpsFrames = 0;
      if (started && !paused && AUTO_QUALITY) {
        if (fps < 17) {
          slowSecs++;
          fastSecs = 0;
        } else if (fps > 26) {
          fastSecs++;
          slowSecs = 0;
        } else {
          slowSecs = 0;
          fastSecs = 0;
        }
        if (slowSecs >= 2 && quality > 0) {
          setQuality(quality - 1);
          slowSecs = 0;
        }
        if (fastSecs >= 5 && quality < 2) {
          setQuality(quality + 1);
          fastSecs = 0;
        }
      }
    }
  }

  function render() {
    frameNo++;
    drawCalls = 0;
    eraseAll();
    if (orbitOn) {
      // sky and grass for any pitch (they cover the backdrop)
      clearEffects();
      stampAt(C_SKY_ORBIT, 0, FOCAL * tand(camPitch));
      stampAt(C_GROUND_ORBIT_1 + map - 1, 0, FOCAL * tand(camPitch));
    }
    if (dbg % 2 < 1) drawHills();
    if (dbg % 4 < 2) drawWorld();
    if (dbg % 8 < 4 && (hudOn || !started || paused)) drawHud();
  }

  function tick() {
    readInput();
    if (!paused && dbg % 32 < 16) {
      if (started) drivetrain();
      else {
        driveForce = 0;
        brakeForce = ENG_BRAKE * 0.25;
        steerAngle = 0;
      }
      stepPhysics();
      afterPhysics();
    }
    updateCamera();
    render();
    if (dbg % 16 < 8) engineSound();
    else {
      for (let i = 0; i < 6; i++) vVol[i] = 0;
    }
    measureFps();
  }

  whenKeyPressed('r', () => {
    if (started) resetHere();
  });
  /** Jump to place n of this map (0 = where it starts) with a fresh truck. */
  function goSpot(n) {
    if (n < MAP_SPN[map - 1]) {
      const k = MAP_SP0[map - 1] + n;
      spawnTruck(SPOT_X[k], SPOT_Y[k], SPOT_H[k], 0.6);
      cx0 = carX - sind(heading) * CAM_DIST[camMode];
      cy0 = carY - cosd(heading) * CAM_DIST[camMode];
      camYawS = heading;
      spotName = SPOT_NAME[k];
      spotTimer = 60;
      mmAt = -99;
    }
  }

  /** Number key n: on the menu, map n; driving, place n. */
  function numberKey(n) {
    if (!started) {
      if (n <= 2) chooseMap(n);
    } else if (n <= MAP_SPN[map - 1]) {
      goSpot(n - 1);
      mech('start', 55);
    }
  }

  whenKeyPressed('t', () => {
    if (started) {
      goSpot(0);
      mech('start', 55);
    }
  });
  whenKeyPressed('1', () => numberKey(1));
  whenKeyPressed('2', () => numberKey(2));
  whenKeyPressed('3', () => numberKey(3));
  whenKeyPressed('4', () => numberKey(4));
  whenKeyPressed('5', () => numberKey(5));
  whenKeyPressed('6', () => numberKey(6));
  whenKeyPressed('n', () => {
    if (started) openMenu();
  });
  whenKeyPressed('c', () => nextCamera());
  whenKeyPressed('m', () => {
    showMap = !showMap;
  });
  whenKeyPressed('p', () => {
    if (started) paused = !paused;
  });
  whenKeyPressed('o', () => toggleOrbit());
  whenKeyPressed('v', () => {
    hudOn = !hudOn;
  });
  whenKeyPressed('l', () => toggleSlow());
  whenKeyPressed('b', () => toggleBeams());
  whenKeyPressed('g', () => toggleGate());
  whenKeyPressed('q', () => {
    camOrbit -= 45;
    orbYaw -= 45;
  });
  whenKeyPressed('e', () => {
    camOrbit += 45;
    orbYaw += 45;
  });

  whenFlagClicked(() => {
    started = false;
    paused = false;
    showMap = false;
    hudOn = true;
    camMode = 0;
    camOrbit = 0;
    touchMode = false;
    grab = 0;
    // orbit camera, slow motion and the beam view start off
    orbitOn = false;
    orbYaw = 0;
    beamView = 0;
    timeScale = 1;
    setRotationStyle('all around');
    minimapInit();
    setQuality(2);
    truckRenderInit();
    // the city waits behind the map menu
    loadMap(2);
    menuSel = 2;
    fpsTimer = timer();
    vLen[0] = ENG_LEN[0];
    vLen[1] = ENG_LEN[1];
    vLen[2] = ENG_LEN[2];
    vLen[3] = SKID_LEN;
    vLen[4] = SCRAPE_LEN;
    vLen[5] = HORN_LEN;
    forever(() => {
      tick();
    });
  });
});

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
    clearSoundEffects();
    startSound(mechName);
  });
});

// The thumbnail (tools/thumbnail.mjs): it covers the stage until the green flag is clicked, so the
// project page shows it and Scratch takes it as the project's thumbnail when the project is saved.
sprite('Thumbnail', { costumes: [{ name: 'thumbnail', file: 'thumbnail.png', resolution: 1 }], visible: true }, () => {
  whenFlagClicked(() => {
    hide();
  });
});
