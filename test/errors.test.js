// Compile errors should point at the offending code with a helpful message.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, CompileError } from '../src/index.js';

function errorOf(src) {
  try {
    compile(src, { filename: 'input.js' });
  } catch (e) {
    assert.ok(e instanceof CompileError, `expected CompileError, got ${e && e.stack}`);
    return e;
  }
  assert.fail('expected a compile error');
}

test('undefined variables are reported with their location', () => {
  const e = errorOf('sprite("A", () => {\n  whenFlagClicked(() => {\n    scor = 5;\n  });\n});');
  assert.match(e.message, /'scor' is not defined/);
  assert.equal(e.loc.start.line, 3);
});

test('unknown costumes are reported', () => {
  const e = errorOf('sprite("A", () => { whenFlagClicked(() => { switchCostume("dog"); }); });');
  assert.match(e.message, /no costume "dog"/);
});

test('unsupported syntax is rejected clearly', () => {
  assert.match(errorOf('sprite("A", () => { whenFlagClicked(() => { try { say(1); } catch (e) {} }); });').message, /TryStatement is not supported/);
  assert.match(errorOf('sprite("A", () => { whenFlagClicked(() => { const [a] = [1]; }); });').message, /destructuring/);
  assert.match(errorOf('let x = Math.random();').message, /must be a constant/);
  assert.match(errorOf('say("hi");').message, /top-level code/);
});

test('sprite-only blocks are rejected on the stage', () => {
  assert.match(errorOf('stage(() => { whenFlagClicked(() => { move(10); }); });').message, /only available in sprites/);
});

test('local constant objects are compile-time data', () => {
  const r = compile('const out = [];\nsprite("A", () => { whenFlagClicked(() => { const o = { a: 2, b: "x" }; out.push(o.a * 3, o.b); }); });', { filename: 'input.js' });
  const blocks = Object.values(r.project.targets[1].blocks);
  const adds = blocks.filter((b) => b.opcode === 'data_addtolist').map((b) => b.inputs.ITEM[1][1]);
  assert.deepEqual(adds, ['6', 'x']);
});
