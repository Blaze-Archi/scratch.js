// Headless Nobe simulation in the official Scratch VM: drive with simulated keys and log the car.
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const path = require('node:path');
const vmDir = path.resolve(path.dirname(require.resolve('@scratch/scratch-vm')), '../..');
const VM = require(path.join(vmDir, 'src/index.js'));
const Storage = require('@scratch/scratch-storage');
const log = console.log;
console.log = console.warn = () => {};

const file = process.argv[2] || 'dist/Nobe.sb3';
const script = (process.argv[3] || 'space@5,up@10-400').split(',');
const totalFrames = Number(process.argv[4] || 420);

const vm = new VM();
vm.attachStorage(new (Storage.ScratchStorage || Storage.default || Storage)());
// Make every _step() run exactly one round of threads (= one game frame): the sequencer's
// timer reports "no time used" on its first check and "out of time" afterwards.
vm.runtime.currentStepTime = 1000 / 30;
vm.runtime.sequencer.timer = {
  checks: 0,
  start() { this.checks = 0; },
  timeElapsed() { return this.checks++ === 0 ? 0 : 1e9; },
};
await vm.loadProject(fs.readFileSync(file));
vm.greenFlag();
const stage = vm.runtime.getTargetForStage();
const v = (name) => Object.values(stage.variables).find((x) => x.name === name)?.value;
const keyName = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', space: ' ' };
const held = new Set();
let lastFrames = 0;
let busy = 0;
for (let f = 0; f < totalFrames; f++) {
  for (const s of script) {
    if (s.startsWith('set:')) {
      // set a global variable at a frame: set:name:value@frame
      const [spec, at] = s.split('@');
      const [, name, value] = spec.split(':');
      if (f === Number(at)) Object.values(stage.variables).find((x) => x.name === name).value = Number(value);
      continue;
    }
    if (s.startsWith('m:')) {
      // pointer (mouse / finger) held at stage coordinates: m:X:Y@from-to
      const [spec, range] = s.split('@');
      const [, sx, sy] = spec.split(':').map(Number);
      const [a, b] = range.split('-').map(Number);
      const on = b ? f >= a && f <= b : f === a;
      const key = `mouse ${spec}`;
      if (on && !held.has(key)) { vm.postIOData('mouse', { x: sx + 240, y: 180 - sy, isDown: true, canvasWidth: 480, canvasHeight: 360 }); held.add(key); }
      if (!on && held.has(key)) { vm.postIOData('mouse', { x: sx + 240, y: 180 - sy, isDown: false, canvasWidth: 480, canvasHeight: 360 }); held.delete(key); }
      continue;
    }
    const [k, range] = s.split('@');
    const [a, b] = range.split('-').map(Number);
    const key = keyName[k] || k;
    const on = b ? f >= a && f <= b : f === a;
    if (on && !held.has(key)) { vm.postIOData('keyboard', { key, isDown: true }); held.add(key); }
    if (!on && held.has(key)) { vm.postIOData('keyboard', { key, isDown: false }); held.delete(key); }
  }
  // run exactly one main-loop iteration per frame: step until the frame counter advances
  const t0 = performance.now();
  if (process.env.AUTOPILOT) {
    // crude driver: keep the line between the wheel hubs parallel to the ground with the lean keys
    const L = (n) => Object.values(stage.variables).find((x) => x.name === n).value;
    const X = L('px');
    const Y = L('py');
    const W = L('wn');
    if (W.length >= 2 && X.length) {
      const [a, b] = [W[0] - 1, W[W.length - 1] - 1];
      const ang = Math.atan2(Y[b] - Y[a], X[b] - X[a]);
      const x0 = -400;
      const ty = L('TY');
      const k = Math.max(0, Math.min(ty.length - 2, Math.floor(((X[a] + X[b]) / 2 - x0) / 20)));
      const slope = Math.atan2(ty[k + 1] - ty[k], 20);
      let dev = ((ang - slope) * 180) / Math.PI;
      if (dev > 180) dev -= 360;
      if (dev < -180) dev += 360;
      const want = dev > 15 ? 'ArrowRight' : dev < -15 ? 'ArrowLeft' : null;
      for (const key of ['ArrowLeft', 'ArrowRight']) {
        const on = key === want;
        if (on && !held.has(key)) { vm.postIOData('keyboard', { key, isDown: true }); held.add(key); }
        if (!on && held.has(key)) { vm.postIOData('keyboard', { key, isDown: false }); held.delete(key); }
      }
    }
  }
  if (process.env.FORCE_SUBSTEPS) { const sv = Object.values(stage.variables).find((x) => x.name === 'substeps'); sv.value = Number(process.env.FORCE_SUBSTEPS); }
  vm.runtime._step();
  busy += performance.now() - t0;
  if (f % 30 === 0 || f === totalFrames - 1) {
    const tilt = (() => { const L = Object.values(stage.variables).find((x) => x.name === 'py'); const X = Object.values(stage.variables).find((x) => x.name === 'px'); if (!L || L.value.length < 13) return 0; return Math.atan2(L.value[7] - L.value[2], X.value[7] - X.value[2]) * 57.3; })();
    log(`f${String(f).padStart(4)} tilt=${tilt.toFixed(0).padStart(4)} x=${Number(v('carX')).toFixed(0).padStart(5)} y=${Number(v('carY')).toFixed(0).padStart(4)} kmh=${String(v('speedKmh')).padStart(3)} dmg=${String(v('damage')).padStart(3)}% beams=${v('beamsAlive')}/${v('beamCount')} sub=${v('substeps')} paused=${v('paused')} touch=${v('touchMode')} veh=${v('vehicle')} beams=${v('beamView')} ms/frame=${(busy / (f + 1)).toFixed(2)}`);
  }
}
process.exit(0);
