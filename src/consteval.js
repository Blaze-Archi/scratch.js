// Compile-time evaluation of constant expressions (const declarations, asset options, ...).

const MATH_CONSTS = {
  PI: Math.PI, E: Math.E, LN2: Math.LN2, LN10: Math.LN10, LOG2E: Math.LOG2E,
  LOG10E: Math.LOG10E, SQRT2: Math.SQRT2, SQRT1_2: Math.SQRT1_2,
};
const MATH_FNS = {
  abs: Math.abs, floor: Math.floor, ceil: Math.ceil, round: Math.round, sqrt: Math.sqrt,
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  atan2: Math.atan2, log: Math.log, log10: Math.log10, log2: Math.log2, exp: Math.exp,
  pow: Math.pow, min: Math.min, max: Math.max, sign: Math.sign, trunc: Math.trunc,
  hypot: Math.hypot, cbrt: Math.cbrt,
};

const FAIL = { ok: false };
const ok = (value) => ({ ok: true, value });

/**
 * @param {object} node  acorn expression node
 * @param {(name: string, node: object) => ({ok: boolean, value?: any})} lookup  resolves identifiers
 */
export function evalConst(node, lookup) {
  const ev = (n) => evalConst(n, lookup);
  if (!node) return FAIL;
  switch (node.type) {
    case 'Literal':
      if (node.regex) return FAIL;
      return ok(node.value);
    case 'TemplateLiteral': {
      let s = '';
      for (let i = 0; i < node.quasis.length; i++) {
        s += node.quasis[i].value.cooked;
        if (i < node.expressions.length) {
          const r = ev(node.expressions[i]);
          if (!r.ok) return FAIL;
          s += String(r.value);
        }
      }
      return ok(s);
    }
    case 'Identifier':
      if (node.name === 'undefined') return ok(undefined);
      if (node.name === 'Infinity') return ok(Infinity);
      if (node.name === 'NaN') return ok(NaN);
      return lookup(node.name, node);
    case 'UnaryExpression': {
      const r = ev(node.argument);
      if (!r.ok) return FAIL;
      switch (node.operator) {
        case '-': return ok(-r.value);
        case '+': return ok(+r.value);
        case '!': return ok(!r.value);
        case '~': return ok(~r.value);
        case 'typeof': return ok(typeof r.value);
        default: return FAIL;
      }
    }
    case 'BinaryExpression': {
      const a = ev(node.left);
      if (!a.ok) return FAIL;
      const b = ev(node.right);
      if (!b.ok) return FAIL;
      const x = a.value;
      const y = b.value;
      switch (node.operator) {
        case '+': return ok(x + y);
        case '-': return ok(x - y);
        case '*': return ok(x * y);
        case '/': return ok(x / y);
        case '%': return ok(x % y);
        case '**': return ok(x ** y);
        case '<': return ok(x < y);
        case '>': return ok(x > y);
        case '<=': return ok(x <= y);
        case '>=': return ok(x >= y);
        case '==': return ok(x == y); // eslint-disable-line eqeqeq
        case '!=': return ok(x != y); // eslint-disable-line eqeqeq
        case '===': return ok(x === y);
        case '!==': return ok(x !== y);
        case '|': return ok(x | y);
        case '&': return ok(x & y);
        case '^': return ok(x ^ y);
        case '<<': return ok(x << y);
        case '>>': return ok(x >> y);
        case '>>>': return ok(x >>> y);
        default: return FAIL;
      }
    }
    case 'LogicalExpression': {
      const a = ev(node.left);
      if (!a.ok) return FAIL;
      if (node.operator === '&&') return a.value ? ev(node.right) : a;
      if (node.operator === '||') return a.value ? a : ev(node.right);
      if (node.operator === '??') return a.value != null ? a : ev(node.right);
      return FAIL;
    }
    case 'ConditionalExpression': {
      const c = ev(node.test);
      if (!c.ok) return FAIL;
      return ev(c.value ? node.consequent : node.alternate);
    }
    case 'ArrayExpression': {
      const out = [];
      for (const el of node.elements) {
        if (!el) return FAIL;
        if (el.type === 'SpreadElement') {
          const r = ev(el.argument);
          if (!r.ok || !Array.isArray(r.value)) return FAIL;
          out.push(...r.value);
          continue;
        }
        const r = ev(el);
        if (!r.ok) return FAIL;
        out.push(r.value);
      }
      return ok(out);
    }
    case 'ObjectExpression': {
      const out = {};
      for (const p of node.properties) {
        if (p.type === 'SpreadElement') {
          const r = ev(p.argument);
          if (!r.ok || typeof r.value !== 'object') return FAIL;
          Object.assign(out, r.value);
          continue;
        }
        if (p.type !== 'Property' || p.kind !== 'init' || p.method) return FAIL;
        let key;
        if (p.computed) {
          const k = ev(p.key);
          if (!k.ok) return FAIL;
          key = k.value;
        } else key = p.key.type === 'Identifier' ? p.key.name : p.key.value;
        const r = ev(p.value);
        if (!r.ok) return FAIL;
        out[key] = r.value;
      }
      return ok(out);
    }
    case 'MemberExpression': {
      if (node.object.type === 'Identifier' && node.object.name === 'Math' && !node.computed) {
        const v = MATH_CONSTS[node.property.name];
        return v === undefined ? FAIL : ok(v);
      }
      const o = ev(node.object);
      if (!o.ok || o.value == null) return FAIL;
      let key;
      if (node.computed) {
        const k = ev(node.property);
        if (!k.ok) return FAIL;
        key = k.value;
      } else key = node.property.name;
      if (typeof o.value === 'string' && key === 'length') return ok(o.value.length);
      if (Array.isArray(o.value) && key === 'length') return ok(o.value.length);
      if (typeof o.value !== 'object' && typeof o.value !== 'string') return FAIL;
      if (!Object.prototype.hasOwnProperty.call(o.value, key)) return FAIL;
      return ok(o.value[key]);
    }
    case 'CallExpression': {
      const c = node.callee;
      const args = [];
      for (const a of node.arguments) {
        const r = ev(a);
        if (!r.ok) return FAIL;
        args.push(r.value);
      }
      if (c.type === 'MemberExpression' && !c.computed && c.object.type === 'Identifier') {
        if (c.object.name === 'Math' && MATH_FNS[c.property.name]) {
          return ok(MATH_FNS[c.property.name](...args));
        }
        if (c.object.name === 'String' && c.property.name === 'fromCharCode') return ok(String.fromCharCode(...args));
      }
      if (c.type === 'Identifier') {
        switch (c.name) {
          case 'rgb': return ok(rgbNumber(args[0], args[1], args[2]));
          case 'rgba': return ok(rgbaNumber(args[0], args[1], args[2], args[3]));
          case 'String': return ok(String(args[0]));
          case 'Number': return ok(Number(args[0]));
          default: return FAIL;
        }
      }
      // "str".repeat(n), [..].join(), etc. on constant receivers
      if (c.type === 'MemberExpression' && !c.computed) {
        const o = ev(c.object);
        if (!o.ok) return FAIL;
        const fn = c.property.name;
        if (typeof o.value === 'string' && ['repeat', 'toUpperCase', 'toLowerCase', 'padStart', 'padEnd', 'slice', 'trim', 'split', 'charAt', 'includes', 'indexOf'].includes(fn)) {
          return ok(String.prototype[fn].apply(o.value, args));
        }
        if (Array.isArray(o.value) && ['join', 'slice', 'concat', 'includes', 'indexOf', 'flat', 'reverse'].includes(fn)) {
          return ok(Array.prototype[fn].apply(o.value.slice(), args));
        }
      }
      return FAIL;
    }
    case 'NewExpression': {
      // new Array(n).fill(v) is handled by callers; nothing else is constant.
      return FAIL;
    }
    default:
      return FAIL;
  }
}

export function rgbNumber(r, g, b) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return c(r) * 65536 + c(g) * 256 + c(b);
}
export function rgbaNumber(r, g, b, a) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return c(a) * 16777216 + c(r) * 65536 + c(g) * 256 + c(b);
}
