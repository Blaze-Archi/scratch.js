// Runs a compiled .sb3 inside the official Scratch VM (@scratch/scratch-vm) headlessly.
const path = require('node:path');
// The bundled node build of @scratch/scratch-vm 15.x looks for a jsdom stylesheet next to
// its dist file, so load the (CommonJS) sources directly instead.
const vmDir = path.resolve(path.dirname(require.resolve('@scratch/scratch-vm')), '../..');
const VM = require(path.join(vmDir, 'src/index.js'));
const Storage = require('@scratch/scratch-storage');

const StorageCtor = Storage.ScratchStorage || Storage.default || Storage;

/**
 * @param {Buffer} sb3
 * @param {{maxSteps?: number, maxMs?: number, beforeFlag?: (vm) => void}} opts
 * @returns {Promise<{vm, steps: number, targets: Record<string, {vars: object, lists: object}>, said: string[]}>}
 */
async function runProject(sb3, opts = {}) {
  const vm = new VM();
  vm.attachStorage(new StorageCtor());
  vm.setTurboMode(true);
  // runtime.start() would set this and begin a real-time interval; tests step manually.
  vm.runtime.currentStepTime = 1000 / 30;
  const said = [];
  vm.runtime.on('SAY', (target, type, text) => {
    if (text !== '') said.push(String(text));
  });
  await vm.loadProject(sb3);
  if (opts.beforeFlag) opts.beforeFlag(vm);
  vm.greenFlag();
  let steps = 0;
  const maxSteps = opts.maxSteps ?? 50000;
  const t0 = Date.now();
  while (steps < maxSteps && Date.now() - t0 < (opts.maxMs ?? 20000)) {
    vm.runtime._step();
    steps++;
    if (vm.runtime.threads.length === 0) break;
  }
  const targets = {};
  for (const t of vm.runtime.targets) {
    if (!t.isOriginal) continue;
    const vars = {};
    const lists = {};
    for (const v of Object.values(t.variables)) {
      if (v.type === 'list') lists[v.name] = v.value.slice();
      else if (v.type === '') vars[v.name] = v.value;
    }
    targets[t.getName()] = { vars, lists };
  }
  // Every variable and list by name, wherever it is stored: a top-level variable that only one
  // sprite uses is compiled into that sprite.
  const vars = {};
  const lists = {};
  for (const t of Object.values(targets)) {
    Object.assign(vars, t.vars);
    Object.assign(lists, t.lists);
  }
  return { vm, steps, targets, vars, lists, said, done: vm.runtime.threads.length === 0 };
}

module.exports = { runProject };
