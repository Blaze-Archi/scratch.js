// Differential tests: every program in test/programs is run twice —
//   1. as plain JavaScript in Node (test/shim.js), and
//   2. compiled to .sb3 and executed by the official Scratch VM (@scratch/scratch-vm),
// and the contents of every top-level list must match.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { compileFile } from '../src/index.js';
import { runInNode } from './shim.js';

const require = createRequire(import.meta.url);
const { runProject } = require('./vm-harness.cjs');
const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, 'programs');

// Silence scratch-vm's chatty logging.
const quiet = (fn) => async (...args) => {
  const { log, warn } = console;
  console.log = () => {};
  console.warn = () => {};
  try {
    return await fn(...args);
  } finally {
    console.log = log;
    console.warn = warn;
  }
};

function same(a, b) {
  if (String(a) === String(b)) return true;
  const x = Number(a);
  const y = Number(b);
  if (typeof a === 'boolean' || typeof b === 'boolean') return String(a) === String(b);
  if (Number.isFinite(x) && Number.isFinite(y)) return Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(x), Math.abs(y));
  return false;
}

for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort()) {
  test(`differential: ${file}`, quiet(async () => {
    const full = path.join(dir, file);
    const expected = runInNode(full);
    const result = compileFile(full);
    const run = await runProject(result.sb3(), { maxSteps: 200000 });
    assert.ok(run.done, `${file}: scripts did not finish (${run.steps} steps)`);
    const stage = run.targets.Stage;
    for (const [name, want] of Object.entries(expected.lists)) {
      const got = stage.lists[name];
      assert.ok(Array.isArray(got), `${file}: list ${name} missing in Scratch`);
      const mismatch = want.findIndex((v, i) => !same(v, got[i]));
      assert.ok(
        got.length === want.length && mismatch === -1,
        `${file}: list '${name}' differs at index ${mismatch}\n  node:    ${JSON.stringify(want)}\n  scratch: ${JSON.stringify(got)}`,
      );
    }
  }));
}
