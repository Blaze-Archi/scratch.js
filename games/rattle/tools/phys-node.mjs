// Load games/rattle/physics.js (scratch.js dialect) into Node unchanged, with getters and setters
// for its top-level variables, so tools can build worlds, drive and inspect the simulation.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// Scratch rounds sin and cos to 10 decimal places
const scratchGlobals = {
  sind: (d) => Math.round(Math.sin((d * Math.PI) / 180) * 1e10) / 1e10,
  cosd: (d) => Math.round(Math.cos((d * Math.PI) / 180) * 1e10) / 1e10,
  atan2d: (y, x) => (Math.atan2(y, x) * 180) / Math.PI,
};

export function loadPhysics(file = path.join(here, '..', 'physics.js'), extra = '') {
  let code = fs.readFileSync(file, 'utf8') + '\n' + extra;
  code = code.replace(/^\s*import[^;]*;\s*$/gm, '').replace(/^export\s+/gm, '');
  // Scratch's sin/cos round to 10 places; mimic that so Node runs match the VM closely
  code = code.replace(/Math\.cos\(/g, '__cos(').replace(/Math\.sin\(/g, '__sin(');
  const lets = [...code.matchAll(/^let\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  const lists = [...code.matchAll(/^const\s+([A-Za-z_$][\w$]*)\s*=\s*\[/gm)].map((m) => m[1]);
  const funcs = [...code.matchAll(/^function\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  const acc = [
    ...lets.map((n) => `get ${n}() { return ${n}; }, set ${n}(v) { ${n} = v; }`),
    ...lists.map((n) => `${n}`),
    ...funcs.map((n) => `${n}`),
  ].join(',\n');
  const body = `const __cos = (r) => Math.round(Math.cos(r) * 1e10) / 1e10;
const __sin = (r) => Math.round(Math.sin(r) * 1e10) / 1e10;
${code}
return {\n${acc}\n};`;
  const names = Object.keys(scratchGlobals);
  // eslint-disable-next-line no-new-func
  return new Function(...names, body)(...names.map((n) => scratchGlobals[n]));
}
