// RATTLE RUN — a physics driving game for Scratch, written in JavaScript and compiled with scratch.js.
//
// Get each vehicle to the checkered flag without landing on its roof. The physics (rigid bodies,
// sprung wheels with motors, hinges, ropes, lifts) lives in physics.js. Everything on screen is
// stamped by one hidden sprite in painter's order: parallax hills, pre-drawn terrain tiles, crates
// and planks, the vehicle, dust, then the HUD.
//
// Build:  node games/rattle/tools/gen-assets.js && node bin/scratchjs.js games/rattle/rattle.js -o dist/RattleRun.sb3
import { LEVEL_COUNT, KILL_Y, VIEW_BOTTOM, TILE_W, TILE_H, LV_NAME, LV_THEME, LV_VEH, LV_SX, LV_SY, LV_FX, LV_SEG0, LV_SEGN, LV_COLX0, LV_COLN,
  LV_CS0, LV_CE0, LV_OB0, LV_OBN, LV_JT0, LV_JTN, LV_MV0, LV_MVN, LV_TG0, LV_TGN, LV_TX0, LV_TY0, LV_TC, LV_TR, LV_TILE0, LV_XMIN, LV_XMAX, LV_YMAX,
  SG_X0, SG_Y0, SG_X1, SG_Y1, SG_FR, COL_START, COL_SEG, OB_SHAPE, OB_KIND, OB_X, OB_Y, OB_A, OB_HW, OB_HH, OB_MASS, OB_I, OB_FR, OB_GRP, OB_COS, OB_VX, OB_BRK,
  JT_A, JT_B, JT_AX, JT_AY, JT_BX, JT_BY, JT_LEN, JT_LIM, MV_OBJ, MV_MODE, MV_X0, MV_Y0, MV_X1, MV_Y1, MV_RATE, MV_PH, TG_OBJ, TG_DELAY, TG_MASS, TG_I, TILE,
  VH_MASS, VH_I, VH_C0, VH_CN, VH_W0, VH_WN, VH_REST, VH_K, VH_D, VH_LO, VH_HI, VH_TORQUE, VH_SPIN, VH_REV, VH_AIR, VH_ROLL, VH_COS, VH_ICON,
  VC_X, VC_Y, VC_R, VC_F, VW_X, VW_Y, VW_R, VW_M, VW_DRIVE, VW_COS, VH_NAME, FAR_COS, NEAR_COS, THEME_NAME, NAME_COS } from './gen/data.js';
import { RATTLE_COSTUMES, RATTLE_BACKDROPS } from './gen/costumes.js';
import './physics.js';

const SUBSTEPS = 4;
const ACTIVE_X = 560; // bodies this close to the camera are simulated (the rest sit still; levels
const ACTIVE_Y = 520; // start settled, so a sleeping bridge or crate pile already looks right)
const ENGINE_LEN = 2.0842; // seconds in the engine loop (the file runs on past it)
const BIG = 1; // costume 1: a huge transparent rectangle (see stamp())
const BREAK_V2 = 1.5 * 1.5; // a crate moving faster than this (px per substep) shatters
const DEAD = 9; // body kind of a shattered crate
// game modes
const TITLE = 0;
const SELECT = 1;
const PLAY = 2;
const CRASHED = 3;
const CLEARED = 4;
const PAUSED = 5;
const FELL = 6;
const ALLDONE = 7;

// ------------------------------------------------------------------ sound requests (read by the sound sprites)
let sfxName = '';
let sfxVol = 0;
let engVol = 0;
let engPitch = 0;

stage({ backdrops: RATTLE_BACKDROPS }, () => {
  whenFlagClicked(() => {
    switchBackdrop('sky_meadow');
  });
});

sprite('Rattle', { costumes: RATTLE_COSTUMES, visible: false }, () => {
  let mode = TITLE;
  let lvl = 0;
  let vehicle = 0;
  let unlocked = 1;
  const cleared = new Array(32).fill(0);
  const best = new Array(32).fill(0);
  let frame = 0;
  let levelFrames = 0;
  let stateTimer = 0;
  let request = '';
  let sel = 0;
  // camera
  let camX = 0;
  let camY = 0;
  let rcx = 0;
  let rcy = 0;
  let shake = 0;
  let idleScroll = 0;
  // input
  let touchMode = false;
  let pointerWas = false;
  let stuck = 0;
  // the level
  const bcos = []; // costume of each body
  const bbrk = []; // 1 = breakable (crates)
  let objCount = 0;
  let finishX = 0;
  let ntg = 0; // crumbling blocks
  const tgb = [];
  const tgd = [];
  const tgm = [];
  const tgi = [];
  const tgt = [];
  const grpOn = new Array(64).fill(0);
  // particles
  let np2 = 0;
  const ptx = [];
  const pty = [];
  const ptvx = [];
  const ptvy = [];
  const ptl = [];
  const ptk = [];
  // engine
  let rpm = 0;
  let landCool = 0;

  // ---------------------------------------------------------------- loading
  function loadLevel(l) {
    lvl = l;
    clearWorld();
    clearSegments();
    const s0 = LV_SEG0[l];
    const sn = LV_SEGN[l];
    for (let i = 0; i < sn; i++) addSegment(SG_X0[s0 + i], SG_Y0[s0 + i], SG_X1[s0 + i], SG_Y1[s0 + i], SG_FR[s0 + i]);
    colX0 = LV_COLX0[l];
    colN = LV_COLN[l];
    const c0 = LV_CS0[l];
    for (let c = 0; c <= colN; c++) colStart.push(COL_START[c0 + c]);
    const e0 = LV_CE0[l];
    const en = colStart[colN];
    for (let e = 0; e < en; e++) colSeg.push(COL_SEG[e0 + e]);
    // bodies (their indices are the level's object indices)
    bcos.length = 0;
    bbrk.length = 0;
    const o0 = LV_OB0[l];
    objCount = LV_OBN[l];
    for (let i = 0; i < objCount; i++) {
      const k = o0 + i;
      const b = addBody(OB_KIND[k], OB_SHAPE[k], OB_X[k], OB_Y[k], OB_A[k], OB_HW[k], OB_HH[k], OB_MASS[k], OB_I[k], OB_FR[k], OB_GRP[k]);
      bvx[b] = OB_VX[k];
      bcos.push(OB_COS[k]);
      bbrk.push(OB_BRK[k]);
    }
    sleepAll(); // the level starts settled
    const j0 = LV_JT0[l];
    const jn = LV_JTN[l];
    for (let j = 0; j < jn; j++) {
      const k = j0 + j;
      addJoint(JT_A[k], JT_B[k], JT_AX[k], JT_AY[k], JT_BX[k], JT_BY[k], JT_LEN[k], JT_LIM[k]);
    }
    const m0 = LV_MV0[l];
    const mn = LV_MVN[l];
    for (let m = 0; m < mn; m++) {
      const k = m0 + m;
      addMover(MV_OBJ[k], MV_MODE[k], MV_X0[k], MV_Y0[k], MV_X1[k], MV_Y1[k], MV_RATE[k], MV_PH[k]);
    }
    ntg = 0;
    tgb.length = 0;
    tgd.length = 0;
    tgm.length = 0;
    tgi.length = 0;
    tgt.length = 0;
    const t0 = LV_TG0[l];
    const tn = LV_TGN[l];
    for (let t = 0; t < tn; t++) {
      tgb.push(TG_OBJ[t0 + t]);
      tgd.push(TG_DELAY[t0 + t]);
      tgm.push(TG_MASS[t0 + t]);
      tgi.push(TG_I[t0 + t]);
      tgt.push(-1);
      ntg++;
    }
    spawnVehicle(LV_VEH[l], LV_SX[l], LV_SY[l]);
    finishX = LV_FX[l];
    camX = bx[vChassis] + 90;
    camY = by[vChassis] + 30;
    clampCamera();
    levelFrames = 0;
    stateTimer = 0;
    stuck = 0;
    shake = 0;
    np2 = 0;
    ptx.length = 0;
    pty.length = 0;
    ptvx.length = 0;
    ptvy.length = 0;
    ptl.length = 0;
    ptk.length = 0;
    switchBackdrop(`sky_${THEME_NAME[LV_THEME[l]]}`);
    mode = PLAY;
  }

  /** Put vehicle v on the ground at (x, y), wheels just touching. */
  function spawnVehicle(v, x, y) {
    vehicle = v;
    const w0 = VH_W0[v];
    const wn = VH_WN[v];
    let lift = 0;
    for (let w = 0; w < wn; w++) {
      const h = VH_REST[v] - VW_Y[w0 + w] + VW_R[w0 + w];
      if (h > lift) lift = h;
    }
    lift += 3;
    const c = addBody(1, 2, x, y + lift, 0, 0, 0, VH_MASS[v], VH_I[v], 0.6, 1);
    vChassis = c;
    const k0 = VH_C0[v];
    const kn = VH_CN[v];
    for (let k = 0; k < kn; k++) addCircle(c, VC_X[k0 + k], VC_Y[k0 + k], VC_R[k0 + k], VC_F[k0 + k]);
    bcos.push(VH_COS[v]);
    for (let w = 0; w < wn; w++) {
      const q = w0 + w;
      const r = VW_R[q];
      const m = VW_M[q];
      const b = addBody(1, 0, x + VW_X[q], y + lift + VW_Y[q] - VH_REST[v], 0, r, r, m, 0.5 * m * r * r, 1.1, 1);
      addWheel(b, VW_X[q], VW_Y[q], VH_REST[v], VH_K[v], VH_D[v], VH_LO[v], VH_HI[v], VW_DRIVE[q]);
      bcos.push(VW_COS[q]);
    }
    vTorque = VH_TORQUE[v];
    vSpin = VH_SPIN[v];
    vRevSpin = VH_REV[v];
    vAir = VH_AIR[v];
    vRoll = VH_ROLL[v];
  }

  // ---------------------------------------------------------------- play
  /** Simulate only what is near the camera (a hinged group is all in or all out). */
  function updateActive() {
    for (let g = 0; g < 64; g++) grpOn[g] = 0;
    for (let i = 0; i < objCount; i++) {
      if (bkind[i] !== DEAD && Math.abs(bx[i] - camX) < ACTIVE_X && Math.abs(by[i] - camY) < ACTIVE_Y) {
        bon[i] = 1;
        grpOn[bgrp[i]] = 1;
      } else bon[i] = 0;
    }
    for (let i = 0; i < objCount; i++) {
      if (bgrp[i] > 1 && grpOn[bgrp[i]] === 1) bon[i] = 1;
    }
  }

  function afterPhysics() {
    const c = vChassis;
    // crates hit hard enough shatter
    for (let i = 0; i < objCount; i++) {
      if (bbrk[i] === 1 && bkind[i] === 1 && bvx[i] * bvx[i] + bvy[i] * bvy[i] > BREAK_V2) {
        for (let q = 0; q < 5; q++) emit(bx[i] + (Math.random() - 0.5) * bhw[i], by[i] + (Math.random() - 0.5) * bhw[i], bvx[i] * 1.5 + (Math.random() - 0.5) * 5, Math.random() * 4 + 1, 3);
        bkind[i] = DEAD;
        bon[i] = 0;
        bx[i] = -99999;
        sfx('crunch', 55);
        shake = 3;
      }
    }
    // crumbling blocks: fall a moment after being touched
    for (let t = 0; t < ntg; t++) {
      const b = tgb[t];
      if (tgt[t] < 0) {
        if (bhit[b] === 1) {
          tgt[t] = tgd[t];
          shake = 2;
        }
      } else if (tgt[t] > 0) {
        tgt[t]--;
        if (tgt[t] === 0) {
          bkind[b] = 1;
          bim[b] = 1 / tgm[t];
          bii[b] = 1 / tgi[t];
          sfx('clunk', 60);
        }
      }
    }
    if (mode !== PLAY) return;
    levelFrames++;
    // landing thumps and dust
    if (landCool > 0) landCool--;
    if (impact > 1.4 && landCool === 0) {
      sfx('thud', Math.min(100, impact * 28));
      landCool = 8;
      if (impact > 2.4) shake = Math.min(8, impact * 1.6);
      for (let w = 0; w < nw; w++) {
        if (wtouch[w] === 1) {
          for (let q = 0; q < 3; q++) emit(bx[wb[w]] + (Math.random() - 0.5) * 16, by[wb[w]] - bhw[wb[w]] * 0.8, (Math.random() - 0.5) * 3, Math.random() * 1.2, 0);
        }
      }
    }
    if (throttle !== 0 && frame % 3 === 0) {
      for (let w = 0; w < nw; w++) {
        if (wtouch[w] === 1 && wdrive[w] === 1 && Math.abs(bvx[c]) < 3.2) {
          emit(bx[wb[w]] - throttle * bhw[wb[w]] * 0.6, by[wb[w]] - bhw[wb[w]] * 0.75, -throttle * (1 + Math.random()), 0.4 + Math.random() * 0.6, 0);
        }
      }
    }
    // the end of the run
    if (headHit === 1) {
      mode = CRASHED;
      stateTimer = 0;
      shake = 9;
      sfx('crash', 90);
      for (let q = 0; q < 8; q++) emit(bx[c], by[c] + 10, (Math.random() - 0.5) * 8, Math.random() * 5, 1);
    } else if (by[c] < KILL_Y) {
      mode = FELL;
      stateTimer = 0;
      sfx('crunch', 70);
    } else if (bx[c] > finishX) {
      mode = CLEARED;
      stateTimer = 0;
      sfx('win', 90);
      const t = Math.floor(levelFrames / 3) / 10; // tenths, like the HUD clock
      if (cleared[lvl] === 0 || t < best[lvl]) best[lvl] = t;
      cleared[lvl] = 1;
      if (unlocked < lvl + 2) unlocked = lvl + 2;
      if (unlocked > LEVEL_COUNT) unlocked = LEVEL_COUNT;
      for (let q = 0; q < 14; q++) emit(finishX - 20 + Math.random() * 40, LV_SY[lvl] + 120, (Math.random() - 0.5) * 6, Math.random() * 4, 2);
    }
    // stuck on its side or roof without touching the head: offer a restart
    if (Math.abs(bvx[c]) < 0.05 && Math.abs(bvy[c]) < 0.05 && airborne === 0 && Math.abs(throttle) > 0) stuck++;
    else if (stuck > 0) stuck--;
  }

  function emit(x, y, vx, vy, kind) {
    if (np2 < 24) {
      ptx.push(x);
      pty.push(y);
      ptvx.push(vx);
      ptvy.push(vy);
      ptl.push(0);
      ptk.push(kind);
      np2++;
    }
  }

  function stepParticles() {
    let i = 0;
    while (i < np2) {
      ptx[i] += ptvx[i];
      pty[i] += ptvy[i];
      ptvx[i] *= 0.93;
      ptvy[i] = ptvy[i] * 0.93 - (ptk[i] > 0 ? 0.25 : 0.02);
      ptl[i]++;
      if (ptl[i] > 18 + Math.min(ptk[i], 2) * 14) {
        ptx.splice(i, 1);
        pty.splice(i, 1);
        ptvx.splice(i, 1);
        ptvy.splice(i, 1);
        ptl.splice(i, 1);
        ptk.splice(i, 1);
        np2--;
      } else i++;
    }
  }

  function sfx(name, vol) {
    sfxName = name;
    sfxVol = vol;
  }

  // ---------------------------------------------------------------- input
  function readInput() {
    const down = mouseDown();
    const mx = mouseX();
    const my = mouseY();
    let tGas = false;
    let tBack = false;
    if (down) {
      if (!pointerWas) press(mx, my);
      // touch pedals: the bottom-right and bottom-left of the screen
      if (mode === PLAY && touchMode && my < 120) {
        if (mx > 0) tGas = true;
        else tBack = true;
      }
    }
    pointerWas = down;
    const kGas = keyPressed('right arrow') || keyPressed('d') || keyPressed('up arrow') || keyPressed('w');
    const kBack = keyPressed('left arrow') || keyPressed('a') || keyPressed('down arrow') || keyPressed('s');
    if (kGas || kBack) touchMode = false;
    throttle = 0;
    if (mode === PLAY) {
      if (kGas || tGas) throttle = 1;
      else if (kBack || tBack) throttle = -1;
    }
  }

  /** A tap or click at (mx, my). */
  function press(mx, my) {
    if (mode === TITLE) {
      request = 'select';
      return;
    }
    if (mode === SELECT) {
      for (let i = 0; i < LEVEL_COUNT; i++) {
        if (Math.abs(mx - buttonX(i)) < 34 && Math.abs(my - buttonY(i)) < 25) {
          sel = i;
          request = 'go';
        }
      }
      return;
    }
    // HUD buttons (top right)
    if (my > 136) {
      if (Math.abs(mx - 214) < 22) {
        request = 'restart';
        return;
      }
      if (Math.abs(mx - 168) < 22) {
        request = 'menu';
        return;
      }
    }
    if (mode === PLAY) touchMode = true;
    else if (mode === CRASHED || mode === FELL) request = 'restart';
    else if (mode === CLEARED) request = 'next';
    else if (mode === PAUSED) request = 'pause';
    else if (mode === ALLDONE) request = 'menu';
  }

  function handleRequest() {
    const r = request;
    request = '';
    if (r === 'select') {
      mode = SELECT;
      sel = unlocked - 1;
      sfx('click', 60);
    } else if (r === 'go') {
      if (sel < unlocked) {
        sfx('click', 60);
        loadLevel(sel);
      }
    } else if (r === 'restart') {
      if (mode !== TITLE && mode !== SELECT) loadLevel(lvl);
    } else if (r === 'next') {
      if (mode === CLEARED) {
        if (lvl + 1 < LEVEL_COUNT) loadLevel(lvl + 1);
        else mode = ALLDONE;
      } else if (mode === TITLE) request = 'select';
      else if (mode === SELECT) request = 'go';
      else if (mode === ALLDONE) mode = SELECT;
    } else if (r === 'menu') {
      if (mode !== TITLE) {
        mode = SELECT;
        sel = lvl;
        sfx('click', 60);
      }
    } else if (r === 'pause') {
      if (mode === PLAY) mode = PAUSED;
      else if (mode === PAUSED) mode = PLAY;
    } else if (r === 'unlock') {
      // on the level menu, U opens every level (for testing, or to skip ahead)
      if (mode === SELECT) {
        unlocked = LEVEL_COUNT;
        sfx('click', 60);
      }
    } else if (r === 'left' || r === 'right' || r === 'up' || r === 'down') {
      if (mode === SELECT) {
        if (r === 'left') sel--;
        if (r === 'right') sel++;
        if (r === 'up') sel -= 4;
        if (r === 'down') sel += 4;
        if (sel < 0) sel = 0;
        if (sel > LEVEL_COUNT - 1) sel = LEVEL_COUNT - 1;
      }
    }
  }

  // ---------------------------------------------------------------- camera
  function clampCamera() {
    const l = lvl;
    if (camX < LV_XMIN[l] + 240) camX = LV_XMIN[l] + 240;
    if (camX > LV_XMAX[l] - 240) camX = LV_XMAX[l] - 240;
    if (camY < VIEW_BOTTOM + 180) camY = VIEW_BOTTOM + 180;
    if (camY > LV_YMAX[l] - 180) camY = LV_YMAX[l] - 180;
  }

  function updateCamera() {
    if (mode >= PLAY) {
      const c = vChassis;
      let look = bvx[c] * 40;
      if (look > 110) look = 110;
      if (look < -70) look = -70;
      camX += (bx[c] + look - camX) * 0.14;
      camY += (by[c] + 24 - camY) * 0.12;
      clampCamera();
    } else {
      // menus: drift along the first level's hills
      idleScroll += 0.6;
      camX = 600 + idleScroll;
      camY = 120;
      if (camX > 2000) idleScroll = 0;
    }
    rcx = Math.round(camX);
    rcy = Math.round(camY);
    if (shake > 0.3) {
      rcx += Math.round((Math.random() - 0.5) * shake);
      rcy += Math.round((Math.random() - 0.5) * shake);
      shake *= 0.8;
    }
  }

  // ---------------------------------------------------------------- drawing
  /** Stamp costume c at stage (x, y), turned to direction dir. The big costume is worn while moving,
   * so Scratch's fencing (which keeps sprites on the stage) never shifts a stamp near the edge. */
  function stampAt(c, x, y, dir) {
    switchCostume(BIG);
    pointInDirection(dir);
    goToXY(x, y);
    switchCostume(c);
    stamp();
  }

  function drawBackground() {
    const th = LV_THEME[lvl];
    const off = (rcx * 0.12) % 480;
    const fy = 40 - (rcy - 120) * 0.05;
    stampAt(FAR_COS[th], -240 - off, fy, 90);
    stampAt(FAR_COS[th], 240 - off, fy, 90);
    const off2 = (rcx * 0.3) % 480;
    const ny = -10 - (rcy - 120) * 0.16;
    stampAt(NEAR_COS[th], -240 - off2, ny, 90);
    stampAt(NEAR_COS[th], 240 - off2, ny, 90);
  }

  function drawTiles() {
    const l = lvl;
    const tx0 = LV_TX0[l];
    const ty0 = LV_TY0[l];
    const tc = LV_TC[l];
    const tr = LV_TR[l];
    const t0 = LV_TILE0[l];
    const c0 = Math.floor((rcx - 240 - tx0) / TILE_W);
    const r0 = Math.floor((rcy - 180 - ty0) / TILE_H);
    for (let c = c0; c < c0 + 2; c++) {
      if (c >= 0 && c < tc) {
        for (let r = r0; r < r0 + 2; r++) {
          if (r >= 0 && r < tr) {
            const cos = TILE[t0 + c * tr + r];
            if (cos > 0) stampAt(cos, tx0 + c * TILE_W - rcx, ty0 + (r + 1) * TILE_H - rcy, 90);
          }
        }
      }
    }
  }

  function drawBodies() {
    // ropes first (swings), then the bodies
    for (let j = 0; j < nj; j++) {
      if (jlen[j] > 0) {
        const a = ja[j];
        setPenColor(0x5c4632);
        setPenSize(2.5);
        switchCostume(BIG);
        goToXY(bx[a] + bc[a] * jax[j] - bs[a] * jay[j] - rcx, by[a] + bs[a] * jax[j] + bc[a] * jay[j] - rcy);
        penDown();
        goToXY(jbx[j] - rcx, jby[j] - rcy);
        penUp();
      }
    }
    for (let i = 0; i < objCount; i++) {
      const x = bx[i] - rcx;
      const y = by[i] - rcy;
      const r = brad[i] + 4;
      if (x > -240 - r && x < 240 + r && y > -180 - r && y < 180 + r) stampAt(bcos[i], x, y, 90 - ba[i]);
    }
  }

  function drawVehicle() {
    const c = vChassis;
    const cc = bc[c];
    const ss = bs[c];
    // suspension struts
    setPenColor(0x3a3d4a);
    setPenSize(5);
    switchCostume(BIG);
    for (let w = 0; w < nw; w++) {
      goToXY(bx[c] + cc * wax[w] - ss * way[w] - rcx, by[c] + ss * wax[w] + cc * way[w] - rcy);
      penDown();
      goToXY(bx[wb[w]] - rcx, by[wb[w]] - rcy);
      penUp();
    }
    stampAt(bcos[c], bx[c] - rcx, by[c] - rcy, 90 - ba[c]);
    for (let w = 0; w < nw; w++) {
      const k = wb[w];
      stampAt(bcos[k], bx[k] - rcx, by[k] - rcy, 90 - ba[k]);
    }
  }

  function drawParticles() {
    for (let i = 0; i < np2; i++) {
      const k = ptk[i];
      let cos = 'dust';
      if (k === 1) cos = 'spark';
      if (k === 2) cos = 'confetti';
      if (k === 3) cos = 'chip';
      switchCostume(BIG);
      goToXY(ptx[i] - rcx, pty[i] - rcy);
      switchCostume(cos);
      if (k === 0) {
        setSize(60 + ptl[i] * 7);
        setEffect('ghost', 20 + ptl[i] * 4.4);
      }
      stamp();
    }
    setSize(100);
    clearEffects();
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
    pointInDirection(90);
    stampAt(NAME_COS[lvl], -234, 164, 90);
    const t = `${Math.floor(levelFrames / 30)}.${Math.floor((levelFrames % 30) / 3)}`;
    drawText(t, 112 - t.length * 12, 164);
    stampAt('btn_menu', 168, 158, 90);
    stampAt('btn_restart', 214, 158, 90);
    if (touchMode && mode === PLAY) {
      setEffect('ghost', throttle < 0 ? 5 : 45);
      stampAt('pedal_back', -184, -130, 90);
      setEffect('ghost', throttle > 0 ? 5 : 45);
      stampAt('pedal_gas', 184, -130, 90);
      clearEffects();
    }
    if (mode === CRASHED && stateTimer > 8) stampAt('msg_crash', 0, 50, 90);
    if (mode === FELL && stateTimer > 8) stampAt('msg_fell', 0, 50, 90);
    if (mode === PAUSED) stampAt('msg_paused', 0, 50, 90);
    if (mode === ALLDONE) stampAt('msg_done', 0, 50, 90);
    if (mode === CLEARED && stateTimer > 6) {
      stampAt('msg_clear', 0, 50, 90);
      drawText(`TIME ${best[lvl]}`, -54, -20);
    }
    if (mode === PLAY && stuck > 90 && frame % 30 < 20) {
      if (touchMode) drawText('TAP THE RESTART BUTTON', -132, 60);
      else drawText('PRESS R TO RESTART', -108, 60);
    }
  }

  function buttonX(i) {
    return -138 + (i % 4) * 92;
  }

  function buttonY(i) {
    return 100 - Math.floor(i / 4) * 58;
  }

  function drawSelect() {
    stampAt('panel', 0, 150, 90);
    drawText('CHOOSE A LEVEL', -84, 150);
    for (let i = 0; i < LEVEL_COUNT; i++) {
      const x = buttonX(i);
      const y = buttonY(i);
      if (i >= unlocked) stampAt('lv_lock', x, y, 90);
      else {
        if (cleared[i] === 1) stampAt('lv_done', x, y, 90);
        else stampAt('lv_open', x, y, 90);
        const n = `${i + 1}`;
        for (let d = 0; d < n.length; d++) {
          switchCostume(`d${n[d]}`);
          goToXY(x - n.length * 9 + 2 + d * 18, y + 2);
          stamp();
        }
      }
      if (i === sel) stampAt('lv_hover', x, y, 90);
    }
    // the chosen level: name and vehicle
    stampAt('panel', 0, -146, 90);
    if (sel < unlocked) {
      stampAt(NAME_COS[sel], -214, -146, 90);
      stampAt(VH_ICON[LV_VEH[sel]], 150, -146, 90);
      if (cleared[sel] === 1) drawText(`BEST ${best[sel]}`, 20, -146);
    } else drawText('LOCKED', -36, -146);
  }

  function render() {
    eraseAll();
    drawBackground();
    drawTiles();
    if (mode >= PLAY) {
      drawBodies();
      drawVehicle();
      drawParticles();
      drawHud();
    } else if (mode === TITLE) stampAt('title', 0, 0, 90);
    else drawSelect();
  }

  // ---------------------------------------------------------------- sound
  function engineSound() {
    if (mode === PLAY || mode === CLEARED) {
      const c = vChassis;
      let spin = 0;
      for (let w = 0; w < nw; w++) {
        const s = Math.abs(bw[wb[w]] - bw[c]);
        if (s > spin) spin = s;
      }
      let target = 0.12 + (0.75 * spin) / vSpin;
      if (throttle !== 0) target += 0.18;
      if (target > 1.1) target = 1.1;
      rpm += (target - rpm) * 0.25;
      engPitch = -70 + rpm * 150;
      engVol = 26 + Math.abs(throttle) * 34;
    } else {
      rpm *= 0.8;
      engVol = 0;
    }
  }

  // ---------------------------------------------------------------- scripts
  whenFlagClicked(() => {
    hide();
    eraseAll();
    mode = TITLE;
    lvl = 0;
    request = '';
    touchMode = false;
    pointerWas = false;
    sfxName = '';
    engVol = 0;
    // build level 1 behind the title, so the menus have scenery
    loadLevel(0);
    mode = TITLE;
    while (true) tick(); // one atomic frame per loop iteration
  });

  /** Everything that happens in one frame (a custom block that runs without screen refresh). */
  function tick() {
    frame++;
    if (request !== '') handleRequest();
    readInput();
    if (mode === PLAY || mode === CRASHED || mode === FELL || mode === CLEARED) {
      // past the flag (or wrecked) the wheels brake hard
      if (mode !== PLAY) {
        vRoll = vTorque * 3;
        if (mode === CLEARED) bvx[vChassis] *= 0.94;
      }
      updateActive();
      stepPhysics(SUBSTEPS);
      afterPhysics();
      stepParticles();
      stateTimer++;
      if ((mode === CRASHED || mode === FELL) && stateTimer > 75) loadLevel(lvl);
    }
    updateCamera();
    render();
    engineSound();
  }

  whenKeyPressed('r', () => {
    request = 'restart';
  });
  whenKeyPressed('space', () => {
    request = 'next';
  });
  whenKeyPressed('p', () => {
    request = 'pause';
  });
  whenKeyPressed('m', () => {
    request = 'menu';
  });
  whenKeyPressed('u', () => {
    request = 'unlock';
  });
  whenKeyPressed('left arrow', () => {
    request = 'left';
  });
  whenKeyPressed('right arrow', () => {
    request = 'right';
  });
  whenKeyPressed('up arrow', () => {
    request = 'up';
  });
  whenKeyPressed('down arrow', () => {
    request = 'down';
  });
});

// ------------------------------------------------------------------ sound sprites
sprite('Engine', { sounds: [{ name: 'loop', file: 'assets/engine.wav' }], visible: false }, () => {
  let sentVol = 0;
  let sentPitch = 0;
  let pos = 99;
  let last = 0;
  whenFlagClicked(() => {
    setVolume(0);
    clearSoundEffects();
    sentVol = 0;
    sentPitch = 0;
    pos = 99;
    last = timer();
    while (true) {
      if (Math.abs(engVol - sentVol) > 0.5) {
        setVolume(engVol);
        sentVol = engVol;
      }
      if (engVol > 0.5 && Math.abs(engPitch - sentPitch) > 0.5) {
        setSoundEffect('pitch', engPitch);
        sentPitch = engPitch;
      }
      const now = timer();
      const rate = 2 ** (sentPitch / 120);
      pos += (now - last) * rate;
      last = now;
      // restart just before the loop point; the file runs on past it, so a late restart never gaps
      if (engVol > 0.5 && pos >= ENGINE_LEN - 0.016 * rate) {
        startSound('loop');
        pos = 0;
      }
    }
  });
});

sprite('Sfx', {
  sounds: [
    { name: 'crash', file: 'assets/sfx-crash.wav' },
    { name: 'crunch', file: 'assets/sfx-crunch.wav' },
    { name: 'thud', file: 'assets/sfx-thud.wav' },
    { name: 'clunk', file: 'assets/sfx-clunk.wav' },
    { name: 'win', file: 'assets/sfx-win.wav' },
    { name: 'click', file: 'assets/sfx-click.wav' },
  ],
  visible: false,
}, () => {
  whenFlagClicked(() => {
    stopAllSounds();
    while (true) {
      if (sfxName !== '') {
        setVolume(sfxVol);
        startSound(sfxName);
        sfxName = '';
      }
    }
  });
});
