// Headless Rattle Run in the official Scratch VM: one frame per step, simulated keys and taps, a log
// of the vehicle and the game mode.
// usage: node test/sim-rattle.mjs dist/RattleRun.sb3 "level:2@1,right@5-300" 300
//   key@from-to        hold a key (right, left, up, down, space, r, p, m, ...) for those frames
//   m:X:Y@from-to      hold the pointer at stage coordinates
//   level:N@frame      start level N (1-based) at that frame (unlocks it first)
//   set:name:value@f   set a variable
// AUTO=1 drives with a simple autopilot (gas, and keeps the vehicle level in the air).
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const path = require('node:path');
const vmDir = path.resolve(path.dirname(require.resolve('@scratch/scratch-vm')), '../..');
const VM = require(path.join(vmDir, 'src/index.js'));
const Storage = require('@scratch/scratch-storage');
const log = console.log;
console.log = console.warn = () => {};

const file = process.argv[2] || 'dist/RattleRun.sb3';
const script = (process.argv[3] || 'level:1@2,right@5-400').split(',').filter(Boolean);
const totalFrames = Number(process.argv[4] || 400);
const every = Number(process.env.EVERY || 30);

const vm = new VM();
vm.attachStorage(new (Storage.ScratchStorage || Storage.default || Storage)());
vm.runtime.currentStepTime = 1000 / 30;
vm.runtime.sequencer.timer = {
  checks: 0,
  start() { this.checks = 0; },
  timeElapsed() { return this.checks++ === 0 ? 0 : 1e9; },
};
await vm.loadProject(fs.readFileSync(file));
vm.greenFlag();
const findVar = (name) => {
  for (const t of vm.runtime.targets) {
    if (!t.isOriginal) continue;
    const hit = Object.values(t.variables).find((x) => x.name === name);
    if (hit) return hit;
  }
  return undefined;
};
const v = (name) => findVar(name)?.value;
const keyName = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', space: ' ' };
const held = new Set();
const MODES = ['TITLE', 'SELECT', 'PLAY', 'CRASHED', 'CLEARED', 'PAUSED', 'FELL', 'ALLDONE'];
let busy = 0;
const setKey = (key, on) => {
  if (on && !held.has(key)) { vm.postIOData('keyboard', { key, isDown: true }); held.add(key); }
  if (!on && held.has(key)) { vm.postIOData('keyboard', { key, isDown: false }); held.delete(key); }
};
const events = [];
let lastMode = null;
for (let f = 0; f < totalFrames; f++) {
  for (const s of script) {
    const [spec, range] = s.split('@');
    const [a, b] = range.split('-').map(Number);
    const on = b ? f >= a && f <= b : f === a;
    if (spec.startsWith('level:')) {
      if (f === a) {
        const n = Number(spec.split(':')[1]);
        findVar('unlocked').value = Math.max(Number(v('unlocked')), n);
        findVar('sel').value = n - 1;
        findVar('mode').value = 1;
        findVar('request').value = 'go';
      }
      continue;
    }
    if (spec.startsWith('set:')) {
      if (f === a) {
        const [, name, value] = spec.split(':');
        findVar(name).value = Number(value);
      }
      continue;
    }
    if (spec.startsWith('m:')) {
      const [, sx, sy] = spec.split(':').map(Number);
      const key = `mouse ${spec}`;
      if (on && !held.has(key)) { vm.postIOData('mouse', { x: sx + 240, y: 180 - sy, isDown: true, canvasWidth: 480, canvasHeight: 360 }); held.add(key); }
      if (!on && held.has(key)) { vm.postIOData('mouse', { x: sx + 240, y: 180 - sy, isDown: false, canvasWidth: 480, canvasHeight: 360 }); held.delete(key); }
      continue;
    }
    setKey(keyName[spec] || spec, on);
  }
  if (process.env.AUTO && Number(v('mode')) === 2) {
    // autopilot: hold gas; in the air keep the chassis level
    const c = Number(v('vChassis'));
    const ang = Number(findVar('ba').value[c]);
    const air = Number(v('airborne'));
    let want = 'ArrowRight';
    const a = ((ang % 360) + 540) % 360 - 180;
    if (air > 14) want = a > 8 ? 'ArrowLeft' : a < -8 ? 'ArrowRight' : null;
    else if (a > 50) want = 'ArrowLeft';
    setKey('ArrowRight', want === 'ArrowRight');
    setKey('ArrowLeft', want === 'ArrowLeft');
  }
  const t0 = performance.now();
  vm.runtime._step();
  busy += performance.now() - t0;
  const mode = MODES[Number(v('mode'))];
  if (mode !== lastMode) {
    events.push(`f${f}: ${mode} (level ${Number(v('lvl')) + 1})`);
    lastMode = mode;
  }
  if (f % every === 0 || f === totalFrames - 1) {
    const c = Number(v('vChassis'));
    const L = (n) => findVar(n)?.value || [];
    const x = Number(L('bx')[c]);
    const y = Number(L('by')[c]);
    const a = Number(L('ba')[c]);
    const vx = Number(L('bvx')[c]);
    log(`f${String(f).padStart(4)} ${mode.padEnd(7)} lvl=${Number(v('lvl')) + 1} x=${x.toFixed(0).padStart(5)} y=${y.toFixed(0).padStart(4)} a=${a.toFixed(0).padStart(4)} v=${vx.toFixed(2).padStart(5)} thr=${v('throttle')} air=${String(v('airborne')).padStart(3)} t=${v('levelFrames')} bodies=${v('nb')} pairs=${v('np')} ms/frame=${(busy / (f + 1)).toFixed(2)}`);
  }
}
log(events.join('\n'));
process.exit(0);
