#!/usr/bin/env node
// scratchjs — compile JavaScript into a Scratch 3 project.
//
//   scratchjs game.js                 -> game.sb3
//   scratchjs game.js -o out/Game.sb3
//   scratchjs game.js --json          -> also write project.json next to the .sb3
import fs from 'node:fs';
import path from 'node:path';
import { compileFile, formatError } from '../src/index.js';

const args = process.argv.slice(2);
if (!args.length || args.includes('-h') || args.includes('--help')) {
  console.log(`usage: scratchjs <input.js> [-o output.sb3] [--json] [--stats]

Compiles a scratch.js program (JavaScript) into a Scratch 3 .sb3 project
that opens in the Scratch editor (scratch.mit.edu) and TurboWarp.`);
  process.exit(args.length ? 0 : 1);
}

let input = null;
let output = null;
let writeJson = false;
let stats = false;
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '-o' || a === '--out') output = args[++i];
  else if (a === '--json') writeJson = true;
  else if (a === '--stats') stats = true;
  else if (!input) input = a;
  else {
    console.error(`unexpected argument: ${a}`);
    process.exit(1);
  }
}
if (!output) output = input.replace(/\.[cm]?js$/, '') + '.sb3';

let result;
try {
  result = compileFile(input);
} catch (e) {
  console.error(formatError(e));
  process.exit(1);
}
for (const w of result.warnings) {
  const where = w.loc ? `${path.relative(process.cwd(), w.loc.source || input)}:${w.loc.start.line}: ` : '';
  console.warn(`${where}warning: ${w.message}`);
}
fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
const sb3 = result.sb3();
fs.writeFileSync(output, sb3);
if (writeJson) fs.writeFileSync(output.replace(/\.sb3$/, '') + '.project.json', JSON.stringify(result.project, null, 2));

const p = result.project;
let blocks = 0;
for (const t of p.targets) blocks += Object.keys(t.blocks).length;
console.log(`wrote ${output} (${(sb3.length / 1024).toFixed(1)} KB, ${p.targets.length - 1} sprite(s), ${blocks} blocks)`);
if (stats) {
  for (const t of p.targets) {
    const procs = Object.values(t.blocks).filter((b) => b.opcode === 'procedures_definition').length;
    console.log(`  ${t.name}: ${Object.keys(t.blocks).length} blocks, ${procs} custom blocks, ${Object.keys(t.variables).length} variables, ${Object.keys(t.lists).length} lists`);
  }
}
