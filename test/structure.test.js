// Structural checks on generated projects:
//   * validates against the official sb3 JSON schema (scratch-parser)
//   * referential integrity of the block graph (parents, next, inputs, variables, procedures)
//   * hexagonal slots only ever hold boolean blocks (the editor refuses anything else)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { compileFile } from '../src/index.js';

const require = createRequire(import.meta.url);
const parser = require('scratch-parser');
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');

const BOOLEAN_OPS = new Set([
  'operator_gt', 'operator_lt', 'operator_equals', 'operator_and', 'operator_or', 'operator_not',
  'operator_contains', 'sensing_touchingobject', 'sensing_touchingcolor', 'sensing_coloristouchingcolor',
  'sensing_keypressed', 'sensing_mousedown', 'data_listcontainsitem', 'argument_reporter_boolean',
]);
const BOOLEAN_INPUTS = {
  control_if: ['CONDITION'], control_if_else: ['CONDITION'], control_repeat_until: ['CONDITION'],
  control_wait_until: ['CONDITION'], operator_and: ['OPERAND1', 'OPERAND2'], operator_or: ['OPERAND1', 'OPERAND2'],
  operator_not: ['OPERAND'],
};

export function checkProject(project) {
  const stage = project.targets[0];
  assert.equal(stage.isStage, true);
  for (const t of project.targets) {
    const blocks = t.blocks;
    const vars = { ...stage.variables, ...t.variables };
    const lists = { ...stage.lists, ...t.lists };
    const procs = new Map();
    for (const b of Object.values(blocks)) {
      if (b.opcode === 'procedures_prototype') procs.set(b.mutation.proccode, b);
    }
    for (const [id, b] of Object.entries(blocks)) {
      const where = `${t.name}/${id} (${b.opcode})`;
      if (b.topLevel) assert.equal(b.parent, null, `${where}: top-level block with a parent`);
      else assert.ok(blocks[b.parent], `${where}: missing parent ${b.parent}`);
      if (b.next) {
        assert.ok(blocks[b.next], `${where}: missing next`);
        assert.equal(blocks[b.next].parent, id, `${where}: next block has wrong parent`);
      }
      for (const [name, input] of Object.entries(b.inputs)) {
        for (const ref of input.slice(1)) {
          if (typeof ref === 'string') {
            assert.ok(blocks[ref], `${where}: input ${name} -> missing block ${ref}`);
            assert.equal(blocks[ref].parent, id, `${where}: input ${name} child has wrong parent`);
          } else if (Array.isArray(ref) && ref[0] === 12) {
            assert.ok(vars[ref[2]] && vars[ref[2]][0] === ref[1], `${where}: unknown variable ${ref[1]}`);
          } else if (Array.isArray(ref) && ref[0] === 13) {
            assert.ok(lists[ref[2]] && lists[ref[2]][0] === ref[1], `${where}: unknown list ${ref[1]}`);
          } else if (Array.isArray(ref) && ref[0] === 11) {
            assert.equal(stage.broadcasts[ref[2]], ref[1], `${where}: unknown broadcast ${ref[1]}`);
          }
        }
        const boolSlot =
          (BOOLEAN_INPUTS[b.opcode] || []).includes(name) ||
          (b.opcode === 'procedures_call' && procs.get(b.mutation.proccode) &&
            JSON.parse(procs.get(b.mutation.proccode).mutation.argumentdefaults)[
              JSON.parse(b.mutation.argumentids).indexOf(name)] === 'false');
        if (boolSlot) {
          assert.equal(input[0], 2, `${where}: boolean input ${name} must not have a shadow`);
          assert.ok(BOOLEAN_OPS.has(blocks[input[1]].opcode), `${where}: ${blocks[input[1]].opcode} in boolean slot ${name}`);
        }
      }
      for (const [name, field] of Object.entries(b.fields)) {
        if (name === 'VARIABLE') assert.ok(vars[field[1]] && vars[field[1]][0] === field[0], `${where}: unknown variable field ${field[0]}`);
        if (name === 'LIST') assert.ok(lists[field[1]] && lists[field[1]][0] === field[0], `${where}: unknown list field ${field[0]}`);
      }
      if (b.opcode === 'procedures_call') {
        assert.ok(procs.has(b.mutation.proccode), `${where}: call to undefined procedure "${b.mutation.proccode}"`);
      }
    }
  }
}

function validate(sb3) {
  return new Promise((resolve, reject) => {
    parser(sb3, false, (err, res) => (err ? reject(new Error(JSON.stringify(err).slice(0, 2000))) : resolve(res)));
  });
}

const sources = [
  ...fs.readdirSync(path.join(here, 'programs')).map((f) => path.join(here, 'programs', f)),
  ...fs.readdirSync(path.join(root, 'examples')).filter((f) => f.endsWith('.js')).map((f) => path.join(root, 'examples', f)),
].filter((f) => f.endsWith('.js'));

const nobe = path.join(root, 'games', 'nobe', 'nobe.js');
if (fs.existsSync(nobe)) sources.push(nobe);

for (const file of sources) {
  test(`structure: ${path.relative(root, file)}`, async () => {
    const r = compileFile(file);
    checkProject(r.project);
    const [validated] = await validate(r.sb3());
    assert.equal(validated.projectVersion, 3);
  });
}
