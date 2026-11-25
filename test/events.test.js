// Event semantics that need the real VM: clones, broadcasts and sprite motion.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { compileFile } from '../src/index.js';

const require = createRequire(import.meta.url);
const { runProject } = require('./vm-harness.cjs');
const here = path.dirname(fileURLToPath(import.meta.url));

test('events: clones, broadcasts and me.*', async () => {
  const { log, warn } = console;
  console.log = console.warn = () => {};
  try {
    const r = compileFile(path.join(here, 'vm-only', 'events.js'));
    const run = await runProject(r.sb3());
    assert.ok(run.done);
    const out = run.targets.Stage.lists.out.map(String);
    assert.deepEqual(out, ['34', '15', '-10', '45', '68']);
  } finally {
    console.log = log;
    console.warn = warn;
  }
});
