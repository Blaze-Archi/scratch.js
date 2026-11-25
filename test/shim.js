// Runs a scratch.js program as plain JavaScript in Node (used for differential tests).
// Only the parts of the API that make sense without a stage are implemented.
import fs from 'node:fs';

export function runInNode(file) {
  let code = fs.readFileSync(file, 'utf8');
  code = code.replace(/^\s*import[^;]*;\s*$/gm, '');
  const handlers = [];
  const said = [];
  const me = { x: 0, y: 0, direction: 90, size: 100, costume: 1, volume: 100 };
  const listNames = [];
  const api = {
    sprite: (name, opts, body) => (typeof opts === 'function' ? opts() : body && body()),
    stage: (opts, body) => (typeof opts === 'function' ? opts() : body && body()),
    monitor: () => {},
    whenFlagClicked: (fn) => handlers.push(fn),
    whenKeyPressed: () => {},
    whenIReceive: () => {},
    whenCloneStarts: () => {},
    say: (m) => said.push(String(m)),
    think: () => {},
    wait: () => {},
    me,
    goToXY: (x, y) => { me.x = x; me.y = y; },
    setX: (x) => { me.x = x; },
    setY: (y) => { me.y = y; },
    changeX: (d) => { me.x += d; },
    changeY: (d) => { me.y += d; },
    xPosition: () => me.x,
    yPosition: () => me.y,
    pointInDirection: (d) => { me.direction = d; },
    join: (...a) => a.map(String).join(''),
    letterOf: (i, s) => String(s).charAt(i - 1),
    rgb: (r, g, b) => Math.round(r) * 65536 + Math.round(g) * 256 + Math.round(b),
    sind: (d) => Math.round(Math.sin((d * Math.PI) / 180) * 1e10) / 1e10,
    cosd: (d) => Math.round(Math.cos((d * Math.PI) / 180) * 1e10) / 1e10,
    atand: (v) => (Math.atan(v) * 180) / Math.PI,
    atan2d: (y, x) => (Math.atan2(y, x) * 180) / Math.PI,
    repeat: (n, fn) => { for (let i = 0; i < Math.round(n); i++) fn(); },
    showVariable: () => {}, hideVariable: () => {}, showList: () => {}, hideList: () => {},
    eraseAll: () => {}, penDown: () => {}, penUp: () => {}, setPenColor: () => {}, setPenSize: () => {},
  };
  // Capture every top-level list so tests can compare them all.
  const re = /^(?:let|const|var)\s+([A-Za-z_$][\w$]*)\s*=\s*\[/gm;
  let m;
  while ((m = re.exec(code))) listNames.push(m[1]);
  const names = Object.keys(api);
  const body = `${code}\n;return { ${listNames.join(', ')} };`;
  // eslint-disable-next-line no-new-func
  const fn = new Function(...names, body);
  const lists = fn(...names.map((n) => api[n]));
  for (const h of handlers) h();
  return { lists, said };
}
