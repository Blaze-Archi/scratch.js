// Intermediate representation used between lowering (JS AST -> IR) and emission (IR -> sb3).
//
// Expressions (reporters):
//   { k: 'lit',   v: number|string|boolean }
//   { k: 'var',   v: ScratchVar }                      data_variable reporter
//   { k: 'arg',   name, bool }                         custom block argument reporter
//   { k: 'block', op, inputs, fields, mutation? }      any reporter / boolean block
//   { k: 'empty' }                                     an empty boolean slot (reads as false)
//   { k: 'menu',  v: string }                          a dropdown value for a menu slot
//   { k: 'bcast', v: Broadcast }                       a broadcast dropdown value
// Every expression also carries `t` (static type: 'num' | 'str' | 'bool' | 'any') and
// `bool` (true when the block is hexagonal and may sit in a boolean slot).
//
// Statements:
//   { k: 'stmt', op, inputs, fields, mutation? }  inputs may hold { k: 'stack', body: Stmt[] }
//   { k: 'call', proc, args: Expr[] }             custom block call
import { specOf } from './blockspec.js';

export const lit = (v) => ({
  k: 'lit',
  v,
  t: typeof v === 'number' ? 'num' : typeof v === 'boolean' ? 'bool' : 'str',
  bool: false,
});
export const varRef = (v, t = 'any') => ({ k: 'var', v, t, bool: false });
export const argRef = (name, bool, t = 'any') => ({ k: 'arg', name, bool, t: bool ? 'bool' : t });
export const EMPTY = Object.freeze({ k: 'empty', t: 'bool', bool: true });
export const menuVal = (v) => ({ k: 'menu', v: String(v), t: 'str', bool: false });
export const stack = (body) => ({ k: 'stack', body });

const NUM_OPS = new Set([
  'operator_add', 'operator_subtract', 'operator_multiply', 'operator_divide', 'operator_mod',
  'operator_round', 'operator_mathop', 'operator_random', 'operator_length', 'data_lengthoflist',
  'data_itemnumoflist', 'motion_xposition', 'motion_yposition', 'motion_direction', 'looks_size',
  'sound_volume', 'sensing_mousex', 'sensing_mousey', 'sensing_timer', 'sensing_loudness',
  'sensing_distanceto', 'sensing_dayssince2000', 'sensing_current',
]);
const STR_OPS = new Set(['operator_join', 'operator_letter_of', 'sensing_answer', 'sensing_username']);

export function block(op, inputs = {}, fields = {}, extra = {}) {
  const spec = specOf(op);
  const isBool = spec.shape === 'boolean';
  let t = isBool ? 'bool' : NUM_OPS.has(op) ? 'num' : STR_OPS.has(op) ? 'str' : 'any';
  return { k: 'block', op, inputs, fields, bool: isBool, t, ...extra };
}

export function stmt(op, inputs = {}, fields = {}, extra = {}) {
  specOf(op);
  return { k: 'stmt', op, inputs, fields, ...extra };
}

export const isLit = (e) => e && e.k === 'lit';
export const isNumLit = (e) => e && e.k === 'lit' && typeof e.v === 'number';
export const isOp = (e, op) => e && e.k === 'block' && e.op === op;

/** Scratch's own number coercion (NaN -> 0). */
export function scratchNumber(v) {
  if (typeof v === 'number') return Number.isNaN(v) ? 0 : v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const n = Number(v);
  return Number.isNaN(n) ? 0 : n;
}

/** Cast.compare from scratch-vm, used for constant folding of comparisons. */
export function scratchCompare(v1, v2) {
  let n1 = Number(v1);
  let n2 = Number(v2);
  const ws = (v) => v === null || (typeof v === 'string' && v.trim().length === 0);
  if (n1 === 0 && ws(v1)) n1 = NaN;
  else if (n2 === 0 && ws(v2)) n2 = NaN;
  if (Number.isNaN(n1) || Number.isNaN(n2)) {
    const s1 = String(v1).toLowerCase();
    const s2 = String(v2).toLowerCase();
    return s1 < s2 ? -1 : s1 > s2 ? 1 : 0;
  }
  if ((n1 === Infinity && n2 === Infinity) || (n1 === -Infinity && n2 === -Infinity)) return 0;
  return n1 - n2;
}

/** Text Scratch shows for a literal (booleans print as true/false). */
export function litText(v) {
  if (typeof v === 'number') {
    if (Object.is(v, -0)) return '0';
    return String(v);
  }
  return String(v);
}

// ------------------------------------------------------------------ arithmetic
// These builders constant-fold and simplify, so index math like `(i - 1) + 1`
// collapses back to `i` and costs nothing at runtime.

const numeric = (e) => e.t === 'num';

/** Split a sum into (rest, constant): x + (y - 1) -> [x + y, -1]. Only looks through additions. */
function splitConst(e) {
  if (isOp(e, 'operator_add') && isNumLit(e.inputs.NUM2)) return [e.inputs.NUM1, e.inputs.NUM2.v];
  if (isOp(e, 'operator_subtract') && isNumLit(e.inputs.NUM2)) return [e.inputs.NUM1, -e.inputs.NUM2.v];
  if (isOp(e, 'operator_add')) {
    const [x, cx] = splitConst(e.inputs.NUM1);
    const [y, cy] = splitConst(e.inputs.NUM2);
    if (cx !== 0 || cy !== 0) return [rawBin('operator_add', x, y), cx + cy];
  }
  return [e, 0];
}

export function add(a, b) {
  if (isNumLit(a) && isNumLit(b)) return lit(a.v + b.v);
  if (isNumLit(b) && b.v === 0 && numeric(a)) return a;
  if (isNumLit(a) && a.v === 0 && numeric(b)) return b;
  if (isNumLit(a) && !isNumLit(b)) return add(b, a); // keep constants on the right
  if (isNumLit(b)) {
    if (isOp(a, 'operator_add') && isNumLit(a.inputs.NUM2)) return add(a.inputs.NUM1, lit(a.inputs.NUM2.v + b.v));
    if (isOp(a, 'operator_subtract') && isNumLit(a.inputs.NUM2)) return add(a.inputs.NUM1, lit(b.v - a.inputs.NUM2.v));
    if (isOp(a, 'operator_add')) {
      // (x + (y - 1)) + 1  ->  x + y
      const [rest, c] = splitConst(a);
      if (c !== 0) return add(rest, lit(c + b.v));
    }
    if (b.v < 0) return rawBin('operator_subtract', a, lit(-b.v));
  }
  if (isOp(b, 'operator_subtract') && isNumLit(b.inputs.NUM1) && b.inputs.NUM1.v === 0) {
    return sub(a, b.inputs.NUM2); // a + (0 - x)  ->  a - x
  }
  return rawBin('operator_add', a, b);
}

export function sub(a, b) {
  if (isNumLit(a) && isNumLit(b)) return lit(a.v - b.v);
  if (isNumLit(b) && b.v === 0 && numeric(a)) return a;
  if (isNumLit(b)) {
    if (isOp(a, 'operator_add') && isNumLit(a.inputs.NUM2)) return add(a.inputs.NUM1, lit(a.inputs.NUM2.v - b.v));
    if (isOp(a, 'operator_subtract') && isNumLit(a.inputs.NUM2)) return sub(a.inputs.NUM1, lit(a.inputs.NUM2.v + b.v));
    if (isOp(a, 'operator_add')) {
      const [rest, c] = splitConst(a);
      if (c !== 0) return add(rest, lit(c - b.v));
    }
    if (b.v < 0) return rawBin('operator_add', a, lit(-b.v));
  }
  if (isOp(b, 'operator_subtract') && isNumLit(b.inputs.NUM1) && b.inputs.NUM1.v === 0) {
    return add(a, b.inputs.NUM2); // a - (0 - x)  ->  a + x
  }
  return rawBin('operator_subtract', a, b);
}

export function mul(a, b) {
  if (isNumLit(a) && isNumLit(b)) return lit(a.v * b.v);
  if (isNumLit(a) && !isNumLit(b)) return mul(b, a);
  if (isNumLit(b)) {
    if (b.v === 1 && numeric(a)) return a;
    if (b.v === 0) return lit(0);
    if (b.v === -1) return neg(a);
    if (isOp(a, 'operator_multiply') && isNumLit(a.inputs.NUM2)) return mul(a.inputs.NUM1, lit(a.inputs.NUM2.v * b.v));
  }
  return rawBin('operator_multiply', a, b);
}

export function div(a, b) {
  if (isNumLit(a) && isNumLit(b) && b.v !== 0) return lit(a.v / b.v);
  if (isNumLit(b) && b.v === 1 && numeric(a)) return a;
  return rawBin('operator_divide', a, b);
}

export function neg(a) {
  if (isNumLit(a)) return lit(-a.v);
  if (isOp(a, 'operator_subtract') && isNumLit(a.inputs.NUM1) && a.inputs.NUM1.v === 0) return a.inputs.NUM2;
  return rawBin('operator_subtract', lit(0), a);
}

export function mod(a, b) {
  if (isNumLit(a) && isNumLit(b) && b.v !== 0) {
    let r = a.v % b.v;
    if (r / b.v < 0) r += b.v;
    return lit(r);
  }
  return rawBin('operator_mod', a, b);
}

function rawBin(op, a, b) {
  return block(op, { NUM1: a, NUM2: b });
}

export function mathop(name, a) {
  if (isNumLit(a)) {
    const n = a.v;
    const r = {
      abs: Math.abs(n),
      floor: Math.floor(n),
      ceiling: Math.ceil(n),
      sqrt: Math.sqrt(n),
      ln: Math.log(n),
      log: Math.log(n) / Math.LN10,
      'e ^': Math.exp(n),
      '10 ^': Math.pow(10, n),
    }[name];
    if (r !== undefined && Number.isFinite(r)) return lit(r);
  }
  return block('operator_mathop', { NUM: a }, { OPERATOR: name });
}

export function round(a) {
  if (isNumLit(a)) return lit(Math.round(a.v));
  return block('operator_round', { NUM: a });
}

// ---------------------------------------------------------------- comparisons

export function cmp(op, a, b) {
  if (isLit(a) && isLit(b)) {
    const c = scratchCompare(a.v, b.v);
    return lit(op === 'operator_lt' ? c < 0 : op === 'operator_gt' ? c > 0 : c === 0);
  }
  return block(op, { OPERAND1: a, OPERAND2: b });
}

export function not(a) {
  if (isLit(a)) return lit(!a.v);
  if (a.k === 'empty') return lit(true);
  if (isOp(a, 'operator_not')) {
    const inner = a.inputs.OPERAND;
    return inner && inner.k !== 'empty' ? inner : lit(false);
  }
  return block('operator_not', { OPERAND: a });
}

export function and(a, b) {
  if (isLit(a)) return a.v ? b : lit(false);
  if (isLit(b)) return b.v ? a : lit(false);
  return block('operator_and', { OPERAND1: a, OPERAND2: b });
}

export function or(a, b) {
  if (isLit(a)) return a.v ? lit(true) : b;
  if (isLit(b)) return b.v ? lit(true) : a;
  return block('operator_or', { OPERAND1: a, OPERAND2: b });
}

export function join(a, b) {
  if (isLit(a) && isLit(b)) return lit(litText(a.v) + litText(b.v));
  if (isLit(a) && a.v === '' && b.t === 'str') return b;
  if (isLit(b) && b.v === '' && a.t === 'str') return a;
  return block('operator_join', { STRING1: a, STRING2: b });
}

/** A reporter that reads as `true` in Scratch: <not <>>. */
export const trueBlock = () => block('operator_not', {});

export function isCapStmt(s) {
  if (s.k !== 'stmt') return false;
  if (s.op === 'control_forever' || s.op === 'control_delete_this_clone') return true;
  if (s.op === 'control_stop') {
    const opt = s.fields.STOP_OPTION;
    return opt === 'all' || opt === 'this script';
  }
  return false;
}
