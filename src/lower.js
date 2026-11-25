// Lowering: bound JS ASTs -> scratch.js IR (see ir.js), one target at a time.
import { Decl, CompileError, joinType } from './compiler.js';
import * as ir from './ir.js';
import { BUILTINS, ME_PROPS, EFFECT_NAMES } from './builtins.js';
import { evalConst, rgbNumber, rgbaNumber } from './consteval.js';

const { lit, varRef, argRef, block, stmt, stack } = ir;

export class ScratchVar {
  constructor(name, id, isList, value) {
    this.name = name;
    this.id = id;
    this.isList = isList;
    this.value = value;
    this.isTemp = false;
  }
}

export class Proc {
  constructor(code, proccode, params, warp) {
    this.code = code;
    this.proccode = proccode;
    this.params = params; // [{ name, id, bool, decl }]
    this.warp = warp;
    this.comment = code.comment;
  }
}

// ---------------------------------------------------------------- statements
const setVar = (v, e) => stmt('data_setvariableto', { VALUE: e }, { VARIABLE: v });
const changeVar = (v, e) => stmt('data_changevariableby', { VALUE: e }, { VARIABLE: v });
const ifS = (c, body) => stmt('control_if', { CONDITION: c, SUBSTACK: stack(body) });
const ifElseS = (c, a, b) => stmt('control_if_else', { CONDITION: c, SUBSTACK: stack(a), SUBSTACK2: stack(b) });
const repeatUntilS = (c, body) => stmt('control_repeat_until', { CONDITION: c, SUBSTACK: stack(body) });
const repeatS = (n, body) => stmt('control_repeat', { TIMES: n, SUBSTACK: stack(body) });
const foreverS = (body) => stmt('control_forever', { SUBSTACK: stack(body) });
const stopS = (opt) => stmt('control_stop', {}, { STOP_OPTION: opt });
const listItem = (L, idx, t = 'any', isInt = false) => Object.assign(block('data_itemoflist', { INDEX: idx }, { LIST: L }), { t, isInt });
const listLen = (L) => Object.assign(block('data_lengthoflist', {}, { LIST: L }), { t: 'num' });
const eq = (a, b) => ir.cmp('operator_equals', a, b);

const DEG = 180 / Math.PI;
const RAD = Math.PI / 180;

/** True when evaluating `e` later gives the same value (no reads of mutable state). */
function isStable(e) {
  if (!e) return true;
  if (e.k === 'lit' || e.k === 'arg' || e.k === 'empty' || e.k === 'menu' || e.k === 'bcast') return true;
  if (e.k === 'var') return e.v.isTemp;
  if (e.k === 'block' && e.op.startsWith('operator_') && e.op !== 'operator_random') {
    return Object.values(e.inputs).every(isStable);
  }
  return false;
}

/** Cheap enough to duplicate instead of caching in a temporary. */
function isCheap(e) {
  return e.k === 'lit' || e.k === 'arg' || e.k === 'var';
}

function isIntExpr(e) {
  if (ir.isNumLit(e)) return Number.isInteger(e.v);
  if (e.k === 'var' || e.k === 'arg') return !!e.isInt;
  if (e.k !== 'block') return false;
  if (e.isInt) return true;
  switch (e.op) {
    case 'data_lengthoflist':
    case 'operator_length':
    case 'operator_round':
      return true;
    case 'operator_mathop':
      return e.fields.OPERATOR === 'floor' || e.fields.OPERATOR === 'ceiling';
    case 'operator_add':
    case 'operator_subtract':
    case 'operator_multiply':
      return isIntExpr(e.inputs.NUM1) && isIntExpr(e.inputs.NUM2);
    default:
      return false;
  }
}

// ----------------------------------------------------------- target lowering
export class TargetLowering {
  constructor(project, target) {
    this.project = project;
    this.c = project.compiler;
    this.target = target;
    this.declVars = new Map();
    this.procs = new Map();
    this.procQueue = [];
    this.scripts = [];
    this.procDefs = [];
    this.vars = [];
    this.lists = [];
    this.names = new Set();
    this.listNames = new Set();
    this.retVars = new Map();
  }

  err(msg, node) {
    return new CompileError(msg, node);
  }

  newVar(baseName, isList, value) {
    const p = this.project;
    const own = isList ? this.listNames : this.names;
    const glob = isList ? p.globalListNames : p.globalVarNames;
    let name = baseName;
    let n = 2;
    const taken = (nm) => own.has(nm) || glob.has(nm) || (this.target.isStage && p.anySpriteHas(nm, isList));
    while (taken(name)) name = `${baseName}${n++}`;
    own.add(name);
    if (this.target.isStage) glob.add(name);
    const v = new ScratchVar(name, p.ids.next(), isList, value === undefined ? (isList ? [] : 0) : value);
    (isList ? this.lists : this.vars).push(v);
    return v;
  }

  /** Eagerly create Scratch variables for target-level declarations. */
  declareTargetVars() {
    for (const d of this.target.decls) {
      if (d.kind === 'const') continue;
      const v = this.newVar(d.name, d.kind === 'list', d.kind === 'list' ? d.init || [] : d.init);
      if (v.name !== d.name) this.c.warn(`'${d.name}' clashes with a global name; it is called '${v.name}' in Scratch`, d.node);
      this.declVars.set(d, v);
    }
  }

  varFor(decl, ctx) {
    if (decl.level === 'global') return this.project.globalVar(decl, this);
    if (decl.level === 'target') {
      const v = this.declVars.get(decl);
      if (!v) throw this.err(`'${decl.name}' belongs to another sprite`, decl.node);
      return v;
    }
    let v = this.declVars.get(decl);
    if (!v) {
      const label = ctx ? ctx.label : decl.owner.name;
      v = this.newVar(`${label}.${decl.name}`, decl.kind === 'list', decl.kind === 'list' ? [] : 0);
      this.declVars.set(decl, v);
    }
    return v;
  }

  retVarFor(code) {
    let v = this.retVars.get(code);
    if (!v) {
      v = this.newVar(`${code.name}.return`, false, 0);
      this.retVars.set(code, v);
    }
    return v;
  }

  procFor(code) {
    let p = this.procs.get(code);
    if (p) return p;
    if (code.target && code.target !== this.target) throw this.err(`'${code.name}' belongs to another sprite`, code.node);
    const params = code.params.map((d) => {
      d.procBool = d.type === 'bool';
      return { name: d.name, id: this.project.ids.next(), bool: d.procBool, decl: d };
    });
    const proccode = [code.name, ...params.map((pp) => (pp.bool ? '%b' : '%s'))].join(' ');
    const warp = !(code.directives.has('use screen refresh') || code.directives.has('no warp'));
    p = new Proc(code, proccode, params, warp);
    this.procs.set(code, p);
    this.procQueue.push(p);
    return p;
  }

  run() {
    this.declareTargetVars();
    for (const h of this.target.handlers) this.lowerHandler(h);
    while (this.procQueue.length) this.lowerProc(this.procQueue.shift());
  }

  lowerHandler(h) {
    const ctx = new CodeCtx(this, h, null);
    const body = [];
    ctx.lowerBody(body);
    const ev = h.event;
    const hat = { op: ev.op, inputs: {}, fields: { ...ev.fields } };
    if (ev.op === 'event_whenbroadcastreceived') hat.fields.BROADCAST_OPTION = this.project.broadcast(ev.message);
    if (ev.op === 'event_whengreaterthan') hat.inputs.VALUE = lit(ev.value);
    this.scripts.push({ hat, body, comment: h.comment });
  }

  lowerProc(p) {
    const ctx = new CodeCtx(this, p.code, p);
    const body = [];
    ctx.lowerBody(body);
    this.procDefs.push({ proc: p, body });
  }
}

// -------------------------------------------------------------- code lowering
class CodeCtx {
  constructor(tl, code, proc) {
    this.tl = tl;
    this.c = tl.c;
    this.code = code;
    this.proc = proc;
    this.label = code.kind === 'func' ? code.name : code.label.replace(/\s+/g, '_');
    if (code.kind === 'handler') {
      const n = tl.target.handlers.filter((h) => h.label === code.label).indexOf(code);
      if (n > 0) this.label += n + 1;
    }
    this.tempPool = [];
    this.tempsInUse = 0;
    this.loops = [];
    this.inlineFrames = [];
    this.paramLocal = new Map();
    this.bias = new Map();
    this.tailReturns = new Set();
    this.isStage = tl.target.isStage;
    this.inlineDepth = 0;
  }

  err(msg, node) {
    return new CompileError(msg, node);
  }

  warn(msg, node) {
    this.c.warn(msg, node);
  }

  ref(node) {
    return this.c.refs.get(node);
  }

  temp() {
    let v = this.tempPool[this.tempsInUse];
    if (!v) {
      v = this.tl.newVar(`${this.label}.t${this.tempPool.length + 1}`, false, 0);
      v.isTemp = true;
      this.tempPool.push(v);
    }
    this.tempsInUse++;
    return v;
  }

  /** Cache a value in a temporary if it is not stable / cheap. */
  cache(e, out, force = false) {
    if (!force && (e.k === 'lit' || e.k === 'arg' || (e.k === 'var' && e.v.isTemp))) return e;
    const t = this.temp();
    out.push(setVar(t, e));
    return Object.assign(varRef(t, e.t), {});
  }

  constValue(node) {
    return evalConst(node, this.c.refLookup);
  }

  // ------------------------------------------------------------ entry
  lowerBody(out) {
    const code = this.code;
    for (const p of code.params) {
      if (p.assigned) {
        const v = this.tl.varFor(p, this);
        this.paramLocal.set(p, v);
        out.push(setVar(v, argRef(p.name, !!p.procBool, p.type)));
      }
    }
    if (code.exprBody) {
      // concise arrow body
      if (code.kind === 'func') {
        const v = this.val(code.exprBody, out);
        out.push(setVar(this.tl.retVarFor(code), v));
      } else this.effect(code.exprBody, out);
      return;
    }
    const stmts = code.body.body.filter((s) => !(s.type === 'ExpressionStatement' && typeof s.directive === 'string'));
    this.planBiases(code.body);
    this.markTail(stmts);
    this.block(stmts, out);
  }

  /**
   * Index bias. Scratch lists start at 1, so `xs[k]` costs an extra `+ 1` block every time it runs.
   * A local (or a custom block's argument) that is mostly used as a list index can be stored as
   * k + 1 instead: then `xs[k]` is free, a plain read costs `- 1`, and an assignment (or a call
   * passing it) costs `+ 1`, often folded away (`const a = ba[i] - 1`, `fill(VP_PTS[s] - 1)`).
   * Uses are weighted by loop depth and each variable gets the cheaper choice. Counting-loop
   * counters are planned separately, in countingLoop.
   */
  planBiases(body) {
    const { score, skip } = this.biasScores(body, (d) => d.kind === 'var' && d.level === 'local' && d.owner === this.code && d.type === 'num');
    for (const [d, sc] of score) if (sc > 0 && !skip.has(d) && !this.bias.has(d)) this.bias.set(d, 1);
  }

  /** Bias of each argument of user function fn (cached on it): 1 when the function mostly indexes
   * lists with it, enough to pay for the `+ 1` at the call. */
  paramBias(fn) {
    if (fn.paramBias) return fn.paramBias;
    const bias = new Map();
    fn.paramBias = bias;
    if (fn.inline || !fn.body || fn.body.type !== 'BlockStatement') return bias;
    const ps = new Set(fn.params.filter((q) => q.type === 'num' && !q.assigned && !q.procBool));
    if (!ps.size) return bias;
    const { score, skip } = this.biasScores(fn.body, (d) => ps.has(d));
    for (const [d, sc] of score) if (sc > 1 && !skip.has(d)) bias.set(d, 1);
    return bias;
  }

  /** Is argument i of this call passed to a biased custom block argument? */
  biasedArg(call, i) {
    if (call.callee.type !== 'Identifier') return false;
    const r = this.ref(call.callee);
    if (!(r instanceof Decl) || r.kind !== 'func' || !r.func || r.func.inline) return false;
    const p = r.func.params[i];
    return !!p && this.paramBias(r.func).has(p);
  }

  /** Score each candidate variable: + for every use as a list index, - for every other read or
   * write that a bias would make cost a block. */
  biasScores(body, isCandidate) {
    const score = new Map();
    const skip = new Set();
    const candidate = (n) => {
      if (n.type !== 'Identifier') return null;
      const d = this.ref(n);
      return d instanceof Decl && isCandidate(d) ? d : null;
    };
    const isList = (n) => {
      if (n.type !== 'Identifier') return false;
      const d = this.ref(n);
      return d instanceof Decl && d.kind === 'list';
    };
    const numLit = (n) => n && n.type === 'Literal' && typeof n.value === 'number';
    const plusMinusConst = (n) => n && n.type === 'BinaryExpression' && (n.operator === '+' || n.operator === '-') && (numLit(n.right) || (n.operator === '+' && numLit(n.left)));
    const add = (d, v) => score.set(d, (score.get(d) || 0) + v);
    const visit = (n, parent, grand, depth) => {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) {
        n.forEach((x) => visit(x, parent, grand, depth));
        return;
      }
      if (typeof n.type !== 'string') return;
      const w = 4 ** Math.min(depth, 3);
      const d = candidate(n);
      if (d) {
        if (parent && parent.type === 'VariableDeclarator' && parent.id === n) {
          // declared without a value, or by a loop that writes it directly: leave it alone
          if (!parent.init || (grand && (grand.type === 'ForOfStatement' || grand.type === 'ForInStatement'))) skip.add(d);
          else if (!plusMinusConst(parent.init)) add(d, -w);
        } else if (parent && parent.type === 'AssignmentExpression' && parent.left === n) {
          if (parent.operator === '=') {
            if (!plusMinusConst(parent.right)) add(d, -w);
          } else if (parent.operator !== '+=' && parent.operator !== '-=') add(d, -w);
        } else if (parent && parent.type === 'UpdateExpression') {
          // ++ / -- are the same either way
        } else if (parent && (parent.type === 'ForOfStatement' || parent.type === 'ForInStatement') && parent.left === n) {
          skip.add(d);
        } else if (parent && parent.type === 'MemberExpression' && parent.computed && parent.property === n && isList(parent.object)) {
          add(d, w); // xs[k]: free when biased
        } else if (parent && parent.type === 'CallExpression' && parent.arguments.includes(n) && this.biasedArg(parent, parent.arguments.indexOf(n))) {
          add(d, w); // passed to an argument that is biased itself: free when biased
        } else if (plusMinusConst(parent)) {
          // k - 1 as an index is free unbiased; k +/- c elsewhere folds either way
          if (parent.operator === '-' && parent.left === n && parent.right.value === 1 && grand && grand.type === 'MemberExpression' && grand.computed && grand.property === parent && isList(grand.object)) add(d, -w);
        } else add(d, -w);
        return;
      }
      let inner = depth;
      if (n.type === 'ForStatement' || n.type === 'WhileStatement' || n.type === 'DoWhileStatement' || n.type === 'ForOfStatement') inner = depth + 1;
      if (n.type === 'ForStatement' && n.init && n.init.type === 'VariableDeclaration' && this.planCountingLoop(n)) {
        // counters of counting loops are biased by countingLoop
        for (const decl of n.init.declarations) {
          const dd = this.ref(decl.id);
          if (dd) skip.add(dd);
        }
      }
      if ((n.type === 'ArrowFunctionExpression' || n.type === 'FunctionExpression') && parent && parent.type === 'CallExpression') inner = depth + 1; // forEach callbacks
      for (const key of Object.keys(n)) {
        if (key === 'loc' || key === 'type') continue;
        const v = n[key];
        if (!v || typeof v !== 'object') continue;
        // a loop's init / iterated list run once; its test, update and body run every time
        const once = (n.type === 'ForStatement' && key === 'init') || (n.type === 'ForOfStatement' && key === 'right');
        visit(v, n, parent, once ? depth : inner);
      }
    };
    visit(body, null, null, 0);
    return { score, skip };
  }

  markTail(stmts) {
    const last = stmts[stmts.length - 1];
    if (!last) return;
    if (last.type === 'ReturnStatement') this.tailReturns.add(last);
    else if (last.type === 'BlockStatement') this.markTail(last.body);
    else if (last.type === 'IfStatement') {
      this.markTail(last.consequent.type === 'BlockStatement' ? last.consequent.body : [last.consequent]);
      if (last.alternate) this.markTail(last.alternate.type === 'BlockStatement' ? last.alternate.body : [last.alternate]);
    }
  }

  // ------------------------------------------------------- statements
  block(stmts, out) {
    for (let i = 0; i < stmts.length; i++) {
      const s = stmts[i];
      const save = this.tempsInUse;
      this.stmt(s, out);
      this.tempsInUse = save;
      if (s.type === 'ReturnStatement' || s.type === 'BreakStatement' || s.type === 'ContinueStatement') return;
      const loop = this.loops[this.loops.length - 1];
      if (loop && loop.flag && this.mayJump(s, loop)) {
        const rest = [];
        this.block(stmts.slice(i + 1), rest);
        if (rest.length) out.push(ifS(eq(varRef(loop.flag, 'num'), lit(0)), rest));
        return;
      }
    }
  }

  /**
   * Does `node` contain a jump (break/continue, or `return` inside a callback body)
   * that leaves the current iteration of `loop`?
   */
  mayJump(node, loop) {
    const countReturns = !!(loop && loop.callback);
    let found = false;
    const visit = (n, nestedLoop, inSwitch, nestedFn) => {
      if (found || !n || typeof n !== 'object') return;
      switch (n.type) {
        case 'BreakStatement':
          if (!nestedLoop && !inSwitch && !nestedFn) found = true;
          return;
        case 'ContinueStatement':
          if (!nestedLoop && !nestedFn) found = true;
          return;
        case 'ReturnStatement':
          if (countReturns && !nestedFn) found = true;
          return;
        case 'WhileStatement':
        case 'DoWhileStatement':
        case 'ForStatement':
        case 'ForOfStatement':
          visit(n.body, true, inSwitch, nestedFn);
          return;
        case 'SwitchStatement':
          n.cases.forEach((c) => c.consequent.forEach((st) => visit(st, nestedLoop, true, nestedFn)));
          return;
        case 'ArrowFunctionExpression':
        case 'FunctionExpression':
          visit(n.body, true, inSwitch, true);
          return;
        default:
          for (const key of Object.keys(n)) {
            if (key === 'loc') continue;
            const v = n[key];
            if (Array.isArray(v)) v.forEach((x) => visit(x, nestedLoop, inSwitch, nestedFn));
            else if (v && typeof v.type === 'string') visit(v, nestedLoop, inSwitch, nestedFn);
          }
      }
    };
    visit(node, false, false, false);
    return found;
  }

  stmt(node, out) {
    switch (node.type) {
      case 'ExpressionStatement':
        return this.effect(node.expression, out);
      case 'VariableDeclaration':
        return this.varDecl(node, out);
      case 'IfStatement':
        return this.ifStmt(node, out);
      case 'BlockStatement':
        return this.block(node.body, out);
      case 'WhileStatement':
        return this.loop({ test: node.test, body: node.body }, out);
      case 'DoWhileStatement':
        return this.doWhile(node, out);
      case 'ForStatement':
        return this.forStmt(node, out);
      case 'ForOfStatement':
        return this.forOf(node, out);
      case 'ReturnStatement':
        return this.returnStmt(node, out);
      case 'BreakStatement':
      case 'ContinueStatement': {
        const loop = this.loops[this.loops.length - 1];
        if (!loop) throw this.err(`${node.type === 'BreakStatement' ? 'break' : 'continue'} outside of a loop`, node);
        if (!loop.flag) throw this.err('internal: loop without jump flag', node);
        out.push(setVar(loop.flag, lit(node.type === 'BreakStatement' ? 2 : 1)));
        return;
      }
      case 'SwitchStatement':
        return this.switchStmt(node, out);
      case 'EmptyStatement':
        return;
      default:
        throw this.err(`${node.type} is not supported`, node);
    }
  }

  varDecl(node, out) {
    for (const d of node.declarations) {
      const decl = this.ref(d.id);
      if (!decl || decl.kind === 'const') continue;
      if (decl.kind === 'list') {
        const L = this.tl.varFor(decl, this);
        this.fillList(L, decl, d.init, out);
        continue;
      }
      if (!d.init) continue;
      const v = this.val(d.init, out);
      const b = this.bias.get(decl) || 0;
      out.push(setVar(this.tl.varFor(decl, this), b ? ir.add(v, lit(b)) : v));
    }
  }

  fillList(L, decl, init, out) {
    out.push(stmt('data_deletealloflist', {}, { LIST: L }));
    if (!init) return;
    if (init.type === 'ArrayExpression') {
      for (const el of init.elements) {
        const v = this.val(el, out);
        out.push(stmt('data_addtolist', { ITEM: v }, { LIST: L }));
      }
      return;
    }
    // new Array(n).fill(v)
    const n = this.val(init.callee.object.arguments[0], out);
    const v = init.arguments[0] ? this.val(init.arguments[0], out) : lit('');
    const vv = this.cache(v, out);
    out.push(repeatS(n, [stmt('data_addtolist', { ITEM: vv }, { LIST: L })]));
  }

  ifStmt(node, out) {
    const c = this.cond(node.test, out);
    if (ir.isLit(c)) {
      const branch = c.v ? node.consequent : node.alternate;
      if (branch) this.stmt(branch, out);
      return;
    }
    const a = [];
    this.stmt(node.consequent, a);
    if (!node.alternate) {
      if (a.length) out.push(ifS(c, a));
      return;
    }
    const b = [];
    this.stmt(node.alternate, b);
    if (!a.length && !b.length) return;
    if (!b.length) return void out.push(ifS(c, a));
    if (!a.length) return void out.push(ifS(ir.not(c), b));
    if (ir.isOp(c, 'operator_not') && c.inputs.OPERAND && c.inputs.OPERAND.k !== 'empty') {
      out.push(ifElseS(c.inputs.OPERAND, b, a));
    } else out.push(ifElseS(c, a, b));
  }

  // ---------------------------------------------------------- loops
  newLoop(bodyNode, isCallback = false) {
    const needsFlag = this.mayJump(bodyNode, { callback: isCallback });
    const hasBreak = needsFlag && this.containsBreak(bodyNode);
    return { flag: needsFlag ? this.temp() : null, hasBreak, callback: isCallback };
  }

  containsBreak(node) {
    let found = false;
    const visit = (n, nested) => {
      if (found || !n || typeof n !== 'object') return;
      if (n.type === 'BreakStatement') {
        if (!nested) found = true;
        return;
      }
      if (['WhileStatement', 'DoWhileStatement', 'ForStatement', 'ForOfStatement', 'SwitchStatement', 'ArrowFunctionExpression', 'FunctionExpression'].includes(n.type)) {
        const body = n.type === 'SwitchStatement' ? n.cases : n.body;
        if (Array.isArray(body)) body.forEach((c) => c.consequent.forEach((s) => visit(s, true)));
        else visit(body, true);
        return;
      }
      for (const key of Object.keys(n)) {
        if (key === 'loc') continue;
        const v = n[key];
        if (Array.isArray(v)) v.forEach((x) => visit(x, nested));
        else if (v && typeof v.type === 'string') visit(v, nested);
      }
    };
    visit(node, false);
    return found;
  }

  /** Lower a loop body with jump handling. `pre` runs before the body each iteration. */
  loopBody(loop, bodyNode, pre, post) {
    const body = [...(pre || [])];
    if (loop.flag) body.push(setVar(loop.flag, lit(0)));
    this.loops.push(loop);
    this.stmt(bodyNode, body);
    this.loops.pop();
    if (post && post.length) {
      if (loop.hasBreak) body.push(ifS(ir.cmp('operator_lt', varRef(loop.flag, 'num'), lit(2)), post));
      else body.push(...post);
    }
    return body;
  }

  loop({ test, body: bodyNode, update }, out) {
    const loop = this.newLoop(bodyNode);
    // Condition (may need statements of its own that must re-run every iteration).
    const condPre = [];
    let c = test ? this.cond(test, condPre) : lit(true);
    const post = [];
    if (update) this.effect(update, post);
    if (condPre.length) {
      // Re-run the condition's statements at the end of every iteration.
      out.push(...condPre);
      post.push(...condPre);
    }
    if (ir.isLit(c) && !c.v) return; // while (false)
    const body = this.loopBody(loop, bodyNode, null, post);
    if (loop.flag) out.push(setVar(loop.flag, lit(0)));
    if (ir.isLit(c) && c.v) {
      if (loop.hasBreak) out.push(repeatUntilS(eq(varRef(loop.flag, 'num'), lit(2)), body));
      else out.push(foreverS(body));
      return;
    }
    let until = ir.not(c);
    if (loop.hasBreak) until = ir.or(until, eq(varRef(loop.flag, 'num'), lit(2)));
    out.push(repeatUntilS(until, body));
  }

  doWhile(node, out) {
    // repeat until <(flag) = "false"> { body; set flag to <cond> }
    const loop = this.newLoop(node.body);
    const go = this.temp();
    out.push(setVar(go, lit('true')));
    const post = [];
    const c = this.cond(node.test, post);
    post.push(setVar(go, ir.isLit(c) ? lit(c.v ? 'true' : 'false') : c));
    const body = this.loopBody(loop, node.body, null, post);
    if (loop.flag) out.push(setVar(loop.flag, lit(0)));
    let until = eq(varRef(go, 'bool'), lit('false'));
    if (loop.hasBreak) until = ir.or(until, eq(varRef(loop.flag, 'num'), lit(2)));
    out.push(repeatUntilS(until, body));
  }

  forStmt(node, out) {
    const plan = this.planCountingLoop(node);
    if (plan) return this.countingLoop(plan, node, out);
    if (node.init) {
      if (node.init.type === 'VariableDeclaration') this.varDecl(node.init, out);
      else this.effect(node.init, out);
    }
    this.loop({ test: node.test, body: node.body, update: node.update }, out);
  }

  /** Variables written inside a subtree (directly or by called functions). */
  effectsOf(node) {
    return this.effects(node).writes;
  }

  effects(node) {
    const writes = new Set();
    const lengthWrites = new Set();
    const visit = (n) => {
      if (!n || typeof n !== 'object') return;
      if (n.type === 'AssignmentExpression' || n.type === 'UpdateExpression') {
        const t = n.type === 'AssignmentExpression' ? n.left : n.argument;
        if (t.type === 'Identifier') {
          const r = this.ref(t);
          writes.add(r);
          if (r instanceof Decl && r.kind === 'list') lengthWrites.add(r);
        } else if (t.type === 'MemberExpression' && t.object.type === 'Identifier') {
          const r = this.ref(t.object);
          writes.add(r);
          if (!t.computed) lengthWrites.add(r);
        }
      }
      if (n.type === 'VariableDeclarator') writes.add(this.ref(n.id));
      if (n.type === 'CallExpression') {
        const cal = n.callee;
        if (cal.type === 'Identifier') {
          const r = this.ref(cal);
          if (r instanceof Decl && r.kind === 'func') {
            for (const d of r.func.writesAll) writes.add(d);
            for (const d of r.func.lengthWritesAll) lengthWrites.add(d);
          }
        } else if (cal.type === 'MemberExpression' && cal.object.type === 'Identifier') {
          const r = this.ref(cal.object);
          if (r instanceof Decl && r.kind === 'list' && ['push', 'pop', 'shift', 'unshift', 'splice', 'fill'].includes(cal.property.name)) {
            writes.add(r);
            if (cal.property.name !== 'fill') lengthWrites.add(r);
          }
        }
      }
      if (n.type === 'ForOfStatement') {
        const id = n.left.type === 'VariableDeclaration' ? n.left.declarations[0].id : n.left;
        writes.add(this.ref(id));
      }
      for (const key of Object.keys(n)) {
        if (key === 'loc') continue;
        const v = n[key];
        if (Array.isArray(v)) v.forEach(visit);
        else if (v && typeof v.type === 'string') visit(v);
      }
    };
    visit(node);
    return { writes, lengthWrites };
  }

  /** Recognise `for (let i = A; i < B; i++)`-style loops that can become `repeat (n)`. */
  planCountingLoop(node) {
    const { init, test, update, body } = node;
    if (!init || !test || !update) return null;
    if (init.type !== 'VariableDeclaration' || init.declarations.length !== 1 || init.kind === 'var') return null;
    const d = init.declarations[0];
    const decl = this.ref(d.id);
    if (!(decl instanceof Decl) || decl.kind !== 'var' || !d.init) return null;
    if (test.type !== 'BinaryExpression' || test.left.type !== 'Identifier' || this.ref(test.left) !== decl) return null;
    const op = test.operator;
    if (!['<', '<=', '>', '>='].includes(op)) return null;
    let step = null;
    if (update.type === 'UpdateExpression' && update.argument.type === 'Identifier' && this.ref(update.argument) === decl) {
      step = update.operator === '++' ? 1 : -1;
    } else if (
      update.type === 'AssignmentExpression' &&
      update.left.type === 'Identifier' &&
      this.ref(update.left) === decl &&
      (update.operator === '+=' || update.operator === '-=')
    ) {
      const k = this.constValue(update.right);
      if (!k.ok || typeof k.value !== 'number' || k.value <= 0) return null;
      step = update.operator === '+=' ? k.value : -k.value;
    }
    if (step === null) return null;
    if ((step > 0) !== (op === '<' || op === '<=')) return null;
    if (this.containsBreak(body)) return null;
    const eff = this.effects(body);
    if (eff.writes.has(decl)) return null;
    // The bound must not change while the loop runs.
    if (!this.invariant(test.right, eff)) return null;
    // How is the counter used?
    let indexUses = 0;
    let otherUses = 0;
    const visit = (n, parent) => {
      if (!n || typeof n !== 'object') return;
      if (n.type === 'Identifier' && this.ref(n) === decl) {
        if (parent && parent.type === 'MemberExpression' && parent.computed && parent.property === n) {
          const o = parent.object.type === 'Identifier' ? this.ref(parent.object) : null;
          if (o instanceof Decl && o.kind === 'list') indexUses++;
          else otherUses++;
        } else otherUses++;
        return;
      }
      for (const key of Object.keys(n)) {
        if (key === 'loc') continue;
        const v = n[key];
        if (Array.isArray(v)) v.forEach((x) => visit(x, n));
        else if (v && typeof v.type === 'string') visit(v, n);
      }
    };
    visit(body, null);
    return { decl, init: d.init, bound: test.right, op, step, used: indexUses + otherUses > 0, bias: indexUses > otherUses ? 1 : 0, body };
  }

  invariant(node, eff) {
    const c = this.constValue(node);
    if (c.ok) return true;
    if (node.type === 'Identifier') {
      const r = this.ref(node);
      if (!(r instanceof Decl)) return false;
      if (r.kind === 'const') return true;
      return !eff.writes.has(r);
    }
    if (node.type === 'MemberExpression' && !node.computed && node.property.name === 'length') {
      if (node.object.type === 'Identifier') {
        const r = this.ref(node.object);
        if (r instanceof Decl && r.kind === 'list') return !eff.lengthWrites.has(r);
        if (r instanceof Decl) return !eff.writes.has(r);
      }
      return false;
    }
    if (node.type === 'BinaryExpression' && ['+', '-', '*', '/'].includes(node.operator)) {
      return this.invariant(node.left, eff) && this.invariant(node.right, eff);
    }
    if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && node.callee.object.type === 'Identifier' && this.ref(node.callee.object) === 'Math') {
      return node.arguments.every((a) => this.invariant(a, eff));
    }
    return false;
  }

  countingLoop(plan, node, out) {
    const { decl, op, step } = plan;
    const [start, bound] = this.seq([{ node: plan.init }, { node: plan.bound }], out);
    let span = step > 0 ? ir.sub(bound, start) : ir.sub(start, bound);
    const k = Math.abs(step);
    let count;
    const inclusive = op === '<=' || op === '>=';
    if (k !== 1) span = ir.div(span, lit(k));
    if (inclusive) count = ir.add(ir.mathop('floor', span), lit(1));
    else count = isIntExpr(span) ? span : ir.mathop('ceiling', span);
    if (ir.isNumLit(count)) count = lit(Math.max(0, count.v));
    let counter = null;
    if (plan.used) {
      counter = this.tl.varFor(decl, this);
      if (plan.bias) this.bias.set(decl, plan.bias);
      out.push(setVar(counter, ir.add(start, lit(plan.bias))));
    }
    const loop = this.newLoop(plan.body);
    const post = counter ? [changeVar(counter, lit(step))] : [];
    const body = this.loopBody(loop, plan.body, null, post);
    if (ir.isNumLit(count) && count.v === 0) return;
    out.push(repeatS(count, body));
  }

  forOf(node, out) {
    const id = node.left.type === 'VariableDeclaration' ? node.left.declarations[0].id : node.left;
    const decl = this.ref(id);
    const right = node.right;
    const rref = right.type === 'Identifier' ? this.ref(right) : null;
    const idx = this.temp();
    const loop = this.newLoop(node.body);
    const target = this.tl.varFor(decl, this);
    if (rref instanceof Decl && rref.kind === 'list') {
      const L = this.tl.varFor(rref, this);
      const modified = this.effects(node.body).lengthWrites.has(rref);
      out.push(setVar(idx, lit(1)));
      const pre = [setVar(target, listItem(L, varRef(idx, 'num'), rref.elemType))];
      const body = this.loopBody(loop, node.body, pre, [changeVar(idx, lit(1))]);
      if (loop.flag) out.push(setVar(loop.flag, lit(0)));
      if (modified || loop.hasBreak) {
        let until = ir.cmp('operator_gt', varRef(idx, 'num'), listLen(L));
        if (loop.hasBreak) until = ir.or(until, eq(varRef(loop.flag, 'num'), lit(2)));
        out.push(repeatUntilS(until, body));
      } else out.push(repeatS(listLen(L), body));
      return;
    }
    // Strings: iterate letters.
    const s = this.cache(this.val(right, out), out);
    out.push(setVar(idx, lit(1)));
    const pre = [setVar(target, Object.assign(block('operator_letter_of', { LETTER: varRef(idx, 'num'), STRING: s }), { t: 'str' }))];
    const body = this.loopBody(loop, node.body, pre, [changeVar(idx, lit(1))]);
    if (loop.flag) out.push(setVar(loop.flag, lit(0)));
    const len = Object.assign(block('operator_length', { STRING: s }), { t: 'num' });
    if (loop.hasBreak) {
      out.push(repeatUntilS(ir.or(ir.cmp('operator_gt', varRef(idx, 'num'), len), eq(varRef(loop.flag, 'num'), lit(2))), body));
    } else out.push(repeatS(len, body));
  }

  switchStmt(node, out) {
    let disc = this.val(node.discriminant, out);
    if (!isCheap(disc)) disc = this.cache(disc, out, true);
    // Group labels: empty cases fall through into the next non-empty case.
    const groups = [];
    let labels = [];
    let isDefault = false;
    node.cases.forEach((c, i) => {
      if (c.test === null) isDefault = true;
      else labels.push(c.test);
      const last = i === node.cases.length - 1;
      if (c.consequent.length === 0 && !last) return;
      let stmts = c.consequent;
      const end = stmts[stmts.length - 1];
      if (end && end.type === 'BreakStatement') stmts = stmts.slice(0, -1);
      else if (!last && !(end && (end.type === 'ReturnStatement' || end.type === 'ContinueStatement'))) {
        throw this.err('switch fallthrough between non-empty cases is not supported (end each case with break)', c);
      }
      for (const st of stmts) {
        if (this.containsBreak(st)) throw this.err('break nested inside a switch case is not supported', st);
      }
      groups.push({ labels, stmts, isDefault });
      labels = [];
      isDefault = false;
    });
    const fallback = groups.find((g) => g.isDefault);
    const chain = groups.filter((g) => g.labels.length);
    const lowerBody = (stmts) => {
      const o = [];
      this.block(stmts, o);
      return o;
    };
    const build = (i) => {
      if (i >= chain.length) return fallback ? lowerBody(fallback.stmts) : [];
      const g = chain[i];
      const pre = [];
      let c = lit(false);
      for (const t of g.labels) c = ir.or(c, eq(disc, this.val(t, pre)));
      if (pre.length) throw this.err('switch case labels must be simple values', g.labels[0]);
      const rest = build(i + 1);
      if (ir.isLit(c)) return c.v ? lowerBody(g.stmts) : rest;
      const body = lowerBody(g.stmts);
      if (!rest.length) return body.length ? [ifS(c, body)] : [];
      return [ifElseS(c, body, rest)];
    };
    out.push(...build(0));
  }

  returnStmt(node, out) {
    const cbIndex = this.loops.findLastIndex((l) => l.callback);
    if (cbIndex >= 0) {
      // `return` inside a repeat()/forever()/forEach() callback skips to the next iteration.
      if (cbIndex !== this.loops.length - 1) throw this.err('return inside a loop inside a callback is not supported', node);
      if (node.argument) throw this.err('callbacks cannot return a value', node);
      out.push(setVar(this.loops[cbIndex].flag, lit(1)));
      return;
    }
    if (this.code.kind === 'func') {
      if (node.argument) {
        const v = this.val(node.argument, out);
        out.push(setVar(this.tl.retVarFor(this.code), v));
      }
      if (!this.tailReturns.has(node)) out.push(stopS('this script'));
      return;
    }
    if (node.argument) this.effect(node.argument, out);
    out.push(stopS('this script'));
  }

  // --------------------------------------------------- side effects only
  effect(node, out) {
    switch (node.type) {
      case 'AssignmentExpression':
        this.assign(node, out, false);
        return;
      case 'UpdateExpression':
        this.update(node, out, false);
        return;
      case 'CallExpression':
        this.call(node, out, false);
        return;
      case 'SequenceExpression':
        node.expressions.forEach((e) => this.effect(e, out));
        return;
      case 'LogicalExpression': {
        if (node.operator === '??') {
          this.val(node, out);
          return;
        }
        let c = this.cond(node.left, out);
        if (node.operator === '||') c = ir.not(c);
        const body = [];
        this.effect(node.right, body);
        if (ir.isLit(c)) {
          if (c.v) out.push(...body);
        } else if (body.length) out.push(ifS(c, body));
        return;
      }
      case 'ConditionalExpression': {
        const c = this.cond(node.test, out);
        const a = [];
        const b = [];
        this.effect(node.consequent, a);
        this.effect(node.alternate, b);
        if (ir.isLit(c)) out.push(...(c.v ? a : b));
        else if (a.length && b.length) out.push(ifElseS(c, a, b));
        else if (a.length) out.push(ifS(c, a));
        else if (b.length) out.push(ifS(ir.not(c), b));
        return;
      }
      default:
        this.val(node, out); // evaluate for any embedded side effects
    }
  }

  // ------------------------------------------------------ expressions
  /** Lower several expressions left-to-right, preserving JS evaluation order. */
  seq(items, out) {
    const vals = [];
    for (const it of items) {
      const mark = out.length;
      const v = it.cond ? this.cond(it.node, out) : this.val(it.node, out);
      if (out.length > mark) {
        const snaps = [];
        for (let i = 0; i < vals.length; i++) {
          if (!isStable(vals[i]) && vals[i].k !== 'empty') {
            const t = this.temp();
            snaps.push(setVar(t, vals[i]));
            vals[i] = vals[i].bool ? eq(varRef(t, 'bool'), lit('true')) : varRef(t, vals[i].t);
          }
        }
        out.splice(mark, 0, ...snaps);
      }
      vals.push(v);
    }
    return vals;
  }

  val(node, out) {
    switch (node.type) {
      case 'Literal':
        if (node.value === null) return lit('');
        return lit(node.value);
      case 'TemplateLiteral': {
        const vals = this.seq(node.expressions.map((e) => ({ node: e })), out);
        let acc = null;
        node.quasis.forEach((q, i) => {
          const parts = [];
          if (q.value.cooked) parts.push(lit(q.value.cooked));
          if (i < vals.length) parts.push(vals[i]);
          for (const p of parts) acc = acc ? ir.join(acc, p) : p;
        });
        if (!acc) return lit('');
        if (acc.t !== 'str') acc = ir.join(acc, lit(''));
        return acc;
      }
      case 'Identifier':
        return this.ident(node);
      case 'BinaryExpression':
        return this.binary(node, out);
      case 'LogicalExpression':
        return this.logicalValue(node, out);
      case 'UnaryExpression':
        return this.unary(node, out);
      case 'UpdateExpression':
        return this.update(node, out, true);
      case 'AssignmentExpression':
        return this.assign(node, out, true);
      case 'ConditionalExpression':
        return this.conditional(node, out);
      case 'CallExpression':
        return this.call(node, out, true);
      case 'MemberExpression':
        return this.member(node, out);
      case 'SequenceExpression': {
        node.expressions.slice(0, -1).forEach((e) => this.effect(e, out));
        return this.val(node.expressions[node.expressions.length - 1], out);
      }
      case 'ArrayExpression':
        throw this.err('array literals can only initialise lists (let xs = [1, 2, 3])', node);
      default:
        throw this.err(`${node.type} is not supported here`, node);
    }
  }

  ident(node) {
    const r = this.ref(node);
    if (r instanceof Decl) return this.declValue(r, node);
    switch (r) {
      case 'undefined':
        return lit('');
      case 'NaN':
        return lit(NaN);
      case 'Infinity':
        return lit(Infinity);
      default:
        throw this.err(`'${r}' cannot be used as a value${BUILTINS[r] ? ` (did you mean ${r}()?)` : ''}`, node);
    }
  }

  declValue(d, node) {
    for (let i = this.inlineFrames.length - 1; i >= 0; i--) {
      const m = this.inlineFrames[i];
      if (m.has(d)) return m.get(d);
    }
    switch (d.kind) {
      case 'const':
        if (d.constValue !== null && typeof d.constValue === 'object') {
          throw this.err(`'${d.name}' is a constant object; use one of its properties`, node);
        }
        return lit(d.constValue);
      case 'list':
        throw this.err(`list '${d.name}' cannot be used as a value here (use ${d.name}[i] or ${d.name}.length)`, node);
      case 'func':
        throw this.err(`function '${d.name}' cannot be used as a value`, node);
      default:
        break;
    }
    if (d.level === 'param') {
      const local = this.paramLocal.get(d);
      if (local) return Object.assign(varRef(local, d.type), { isInt: d.isInt && d.type === 'num' });
      if (!this.proc || d.owner !== this.code) throw this.err(`'${d.name}' is not available here`, node);
      const arg = Object.assign(argRef(d.name, !!d.procBool, d.type), { isInt: d.isInt && d.type === 'num' });
      const pb = this.paramBias(this.code).get(d);
      return pb ? ir.sub(Object.assign(arg, { t: 'num' }), lit(pb)) : arg;
    }
    const v = this.tl.varFor(d, this);
    const ref = Object.assign(varRef(v, d.type), { isInt: d.isInt && d.type === 'num' });
    const b = this.bias.get(d);
    return b ? ir.sub(Object.assign(ref, { t: 'num' }), lit(b)) : ref;
  }

  // ----- boolean conversion
  /** Turn any value into something that can sit in a hexagonal slot (or a literal). */
  toCond(v, out) {
    if (v.k === 'lit') return lit(v.v === 'false' ? false : Boolean(v.v) && v.v !== 0);
    if (v.bool) return v;
    switch (v.t) {
      case 'num':
        return ir.not(eq(v, lit(0)));
      case 'str':
        return ir.not(eq(v, lit('')));
      case 'bool':
        return eq(v, lit('true'));
      default: {
        const x = out ? this.cacheIfComplex(v, out) : v;
        return ir.not(ir.or(ir.or(eq(x, lit(0)), eq(x, lit(''))), eq(x, lit('false'))));
      }
    }
  }

  cacheIfComplex(v, out) {
    if (isCheap(v)) return v;
    return this.cache(v, out, true);
  }

  cond(node, out) {
    switch (node.type) {
      case 'Literal':
        return lit(Boolean(node.value));
      case 'UnaryExpression':
        if (node.operator === '!') {
          const inner = this.cond(node.argument, out);
          return ir.not(inner);
        }
        break;
      case 'LogicalExpression': {
        if (node.operator === '??') break;
        const a = this.cond(node.left, out);
        const rhs = [];
        const b = this.cond(node.right, rhs);
        if (!rhs.length) return node.operator === '&&' ? ir.and(a, b) : ir.or(a, b);
        if (ir.isLit(a)) {
          if ((node.operator === '&&') === a.v) {
            out.push(...rhs);
            return b;
          }
          return a;
        }
        // Right side has side effects: evaluate it only when needed.
        const t = this.temp();
        out.push(setVar(t, a));
        const test = node.operator === '&&' ? eq(varRef(t, 'bool'), lit('true')) : eq(varRef(t, 'bool'), lit('false'));
        out.push(ifS(test, [...rhs, setVar(t, ir.isLit(b) ? lit(b.v ? 'true' : 'false') : b)]));
        return eq(varRef(t, 'bool'), lit('true'));
      }
      case 'BinaryExpression':
        if (['<', '>', '<=', '>=', '==', '!=', '===', '!=='].includes(node.operator)) return this.binary(node, out);
        break;
      default:
        break;
    }
    const v = this.val(node, out);
    return this.toCond(v, out);
  }

  // ----- operators
  binary(node, out) {
    const op = node.operator;
    const [a, b] = this.seq([{ node: node.left }, { node: node.right }], out);
    switch (op) {
      case '+':
        if (a.t === 'str' || b.t === 'str') return ir.join(a, b);
        if (a.t === 'any' || b.t === 'any') {
          this.warn("'+' between values of unknown type is compiled as numeric addition; use a template string for text", node);
        }
        return ir.add(a, b);
      case '-':
        return ir.sub(a, b);
      case '*':
        return ir.mul(a, b);
      case '/':
        return ir.div(a, b);
      case '%':
        return ir.mod(a, b);
      case '**':
        return this.pow(a, b, out);
      case '<':
        return ir.cmp('operator_lt', a, b);
      case '>':
        return ir.cmp('operator_gt', a, b);
      case '<=':
        return ir.not(ir.cmp('operator_gt', a, b));
      case '>=':
        return ir.not(ir.cmp('operator_lt', a, b));
      case '==':
      case '===':
        return eq(a, b);
      case '!=':
      case '!==':
        return ir.not(eq(a, b));
      case '|':
        if (ir.isNumLit(b) && b.v === 0) return this.trunc(a, out);
        throw this.err('bitwise | is only supported as `x | 0` (truncate)', node);
      default:
        throw this.err(`operator ${op} is not supported`, node);
    }
  }

  pow(a, b, out) {
    if (ir.isNumLit(a) && ir.isNumLit(b)) return lit(a.v ** b.v);
    if (ir.isNumLit(b)) {
      if (b.v === 0) return lit(1);
      if (b.v === 1) return a;
      if (b.v === 0.5) return ir.mathop('sqrt', a);
      if (Number.isInteger(b.v) && b.v >= 2 && b.v <= 4) {
        const x = this.cacheIfComplex(a, out);
        let r = x;
        for (let i = 1; i < b.v; i++) r = ir.mul(r, x);
        return r;
      }
      if (b.v === -1) return ir.div(lit(1), a);
    }
    if (ir.isNumLit(a) && a.v === 10) return ir.mathop('10 ^', b);
    if (ir.isNumLit(a) && a.v === Math.E) return ir.mathop('e ^', b);
    return ir.mathop('e ^', ir.mul(b, ir.mathop('ln', a)));
  }

  trunc(a, out) {
    if (ir.isNumLit(a)) return lit(Math.trunc(a.v));
    const x = this.cacheIfComplex(a, out);
    const t = this.temp();
    out.push(ifElseS(ir.cmp('operator_lt', x, lit(0)), [setVar(t, ir.mathop('ceiling', x))], [setVar(t, ir.mathop('floor', x))]));
    return varRef(t, 'num');
  }

  unary(node, out) {
    switch (node.operator) {
      case '-':
        return ir.neg(this.val(node.argument, out));
      case '+': {
        const v = this.val(node.argument, out);
        if (v.t === 'num') return v;
        if (ir.isLit(v)) return lit(Number(v.v));
        return block('operator_add', { NUM1: v, NUM2: lit(0) }, {}, { t: 'num' });
      }
      case '!':
        return ir.not(this.cond(node.argument, out));
      case '~':
        if (node.argument.type === 'UnaryExpression' && node.argument.operator === '~') {
          return this.trunc(this.val(node.argument.argument, out), out);
        }
        throw this.err('bitwise ~ is only supported as ~~x (truncate)', node);
      case 'void':
        this.effect(node.argument, out);
        return lit('');
      case 'typeof':
        throw this.err('typeof is not supported (Scratch values are untyped)', node);
      default:
        throw this.err(`operator ${node.operator} is not supported`, node);
    }
  }

  conditional(node, out) {
    const c = this.cond(node.test, out);
    if (ir.isLit(c)) return this.val(c.v ? node.consequent : node.alternate, out);
    const a = [];
    const b = [];
    const av = this.val(node.consequent, a);
    const bv = this.val(node.alternate, b);
    const t = this.temp();
    a.push(setVar(t, av));
    b.push(setVar(t, bv));
    out.push(ifElseS(c, a, b));
    const type = joinType(av.bool ? 'bool' : av.t, bv.bool ? 'bool' : bv.t);
    return varRef(t, type);
  }

  logicalValue(node, out) {
    const op = node.operator;
    const a = this.val(node.left, out);
    const rhs = [];
    const b = this.val(node.right, rhs);
    const boolish = (v) => v.bool || v.t === 'bool';
    if (op !== '??' && !rhs.length && boolish(a) && boolish(b)) {
      const ca = this.toCond(a, out);
      const cb = this.toCond(b, out);
      return op === '&&' ? ir.and(ca, cb) : ir.or(ca, cb);
    }
    if (ir.isLit(a)) {
      const truthy = op === '??' ? a.v !== '' : Boolean(a.v) && a.v !== 'false';
      const takeRight = op === '&&' ? truthy : !truthy;
      if (!takeRight) return a;
      out.push(...rhs);
      return b;
    }
    const t = this.temp();
    out.push(setVar(t, a));
    const tv = varRef(t, a.bool ? 'bool' : a.t);
    let test;
    if (op === '??') test = eq(tv, lit(''));
    else {
      const truthy = this.toCond(tv, out);
      test = op === '&&' ? truthy : ir.not(truthy);
    }
    out.push(ifS(test, [...rhs, setVar(t, b)]));
    return varRef(t, joinType(a.bool ? 'bool' : a.t, b.bool ? 'bool' : b.t));
  }

  // ----- member access
  member(node, out) {
    const obj = node.object;
    const prop = node.computed ? null : node.property.name;
    if (obj.type === 'Identifier') {
      const r = this.ref(obj);
      if (r instanceof Decl) {
        if (r.kind === 'list') {
          const L = this.tl.varFor(r, this);
          if (node.computed) {
            const idx = this.val(node.property, out);
            return listItem(L, this.index(idx), r.elemType, r.elemInt && r.elemType === 'num');
          }
          if (prop === 'length') return listLen(L);
          throw this.err(`unsupported list property '${prop}'`, node.property);
        }
        if (r.kind === 'const') {
          const c = this.constValue(node);
          if (c.ok && (c.value === null || typeof c.value !== 'object')) return lit(c.value ?? '');
          if (c.ok) throw this.err('use a property of this constant object', node);
          if (Array.isArray(r.constValue) || (r.constValue && typeof r.constValue === 'object')) {
            throw this.err('constant objects only support constant property access; use a top-level list for dynamic indexing', node);
          }
        }
      }
      if (r === 'Math') {
        const c = this.constValue(node);
        if (c.ok) return lit(c.value);
        throw this.err(`Math.${prop} is not supported`, node);
      }
      if (r === 'me') return this.meGet(prop, node);
    }
    const c = this.constValue(node);
    if (c.ok && (c.value === null || typeof c.value !== 'object')) return lit(c.value ?? '');
    // strings
    const s = this.val(obj, out);
    if (node.computed) {
      const [idx] = this.seq([{ node: node.property }], out);
      return Object.assign(block('operator_letter_of', { LETTER: this.index(idx), STRING: s }), { t: 'str' });
    }
    if (prop === 'length') return Object.assign(block('operator_length', { STRING: s }), { t: 'num' });
    throw this.err(`property '${prop}' is not supported`, node);
  }

  /** JS 0-based index -> Scratch 1-based index. */
  index(i) {
    return ir.add(i.t === 'num' || ir.isNumLit(i) ? i : Object.assign({}, i, { t: 'num' }), lit(1));
  }

  meGet(prop, node) {
    if (this.isStage && !['backdrop', 'backdropName', 'volume'].includes(prop)) {
      throw this.err(`me.${prop} is not available on the stage`, node);
    }
    const p = ME_PROPS[prop];
    if (p) return Object.assign(block(p.get), { t: 'num' });
    switch (prop) {
      case 'costume':
      case 'costumeNumber':
        return Object.assign(block('looks_costumenumbername', {}, { NUMBER_NAME: 'number' }), { t: 'num' });
      case 'costumeName':
        return Object.assign(block('looks_costumenumbername', {}, { NUMBER_NAME: 'name' }), { t: 'str' });
      case 'backdrop':
        return Object.assign(block('looks_backdropnumbername', {}, { NUMBER_NAME: 'number' }), { t: 'num' });
      case 'backdropName':
        return Object.assign(block('looks_backdropnumbername', {}, { NUMBER_NAME: 'name' }), { t: 'str' });
      default:
        throw this.err(`me.${prop} cannot be read`, node);
    }
  }

  meSet(prop, op, valueNode, out, node) {
    if (this.isStage && prop !== 'volume' && prop !== 'backdrop') throw this.err(`me.${prop} is not available on the stage`, node);
    const p = ME_PROPS[prop];
    if (p) {
      const v = this.val(valueNode, out);
      if (op === '=') return void out.push(stmt(p.set, { [p.setIn]: v }));
      if (op === '+=') return void out.push(stmt(p.change, { [p.changeIn]: v }));
      if (op === '-=') return void out.push(stmt(p.change, { [p.changeIn]: ir.neg(v) }));
      const cur = Object.assign(block(p.get), { t: 'num' });
      const nv = { '*=': ir.mul, '/=': ir.div, '%=': ir.mod }[op];
      if (!nv) throw this.err(`operator ${op} is not supported on me.${prop}`, node);
      return void out.push(stmt(p.set, { [p.setIn]: nv(cur, v) }));
    }
    if (prop === 'visible') {
      const c = this.cond(valueNode, out);
      if (op !== '=') throw this.err('me.visible only supports =', node);
      if (ir.isLit(c)) return void out.push(stmt(c.v ? 'looks_show' : 'looks_hide'));
      return void out.push(ifElseS(c, [stmt('looks_show')], [stmt('looks_hide')]));
    }
    if (prop === 'costume' || prop === 'costumeName') {
      if (op !== '=') throw this.err('use me.costume = ... or nextCostume()', node);
      return BUILTINS.switchCostume.lower(this, [valueNode], out, node);
    }
    if (prop === 'backdrop' || prop === 'backdropName') {
      if (op !== '=') throw this.err('use me.backdrop = ... or nextBackdrop()', node);
      return BUILTINS.switchBackdrop.lower(this, [valueNode], out, node);
    }
    const effect = prop.toLowerCase();
    if (EFFECT_NAMES.includes(effect)) {
      const v = this.val(valueNode, out);
      if (op === '=') return void out.push(stmt('looks_seteffectto', { VALUE: v }, { EFFECT: effect.toUpperCase() }));
      if (op === '+=') return void out.push(stmt('looks_changeeffectby', { CHANGE: v }, { EFFECT: effect.toUpperCase() }));
      if (op === '-=') return void out.push(stmt('looks_changeeffectby', { CHANGE: ir.neg(v) }, { EFFECT: effect.toUpperCase() }));
      throw this.err(`operator ${op} is not supported on effects`, node);
    }
    if (prop === 'draggable') {
      const c = this.constValue(valueNode);
      if (!c.ok) throw this.err('me.draggable must be set to a constant', valueNode);
      return void out.push(stmt('sensing_setdragmode', {}, { DRAG_MODE: c.value ? 'draggable' : 'not draggable' }));
    }
    if (prop === 'rotationStyle') return BUILTINS.setRotationStyle.lower(this, [valueNode], out, node);
    throw this.err(`me.${prop} cannot be set`, node);
  }

  // ----- assignment
  assign(node, out, needValue) {
    const op = node.operator;
    const L = node.left;
    if (L.type === 'Identifier') {
      const d = this.ref(L);
      if (!(d instanceof Decl)) throw this.err(`cannot assign to '${L.name}'`, L);
      if (d.kind === 'list') {
        if (op !== '=' || !this.c.isArrayInit(node.right)) throw this.err('lists can only be re-assigned an array literal: xs = [] or xs = [1, 2]', node);
        if (needValue) throw this.err('list assignment cannot be used as a value', node);
        this.fillList(this.tl.varFor(d, this), d, node.right, out);
        return null;
      }
      if (d.level === 'param' && !this.paramLocal.get(d)) throw this.err('internal: parameter assignment', node);
      const v = d.level === 'param' ? this.paramLocal.get(d) : this.tl.varFor(d, this);
      const b = this.bias.get(d) || 0;
      const cur = () => this.declValue(d, L);
      if (op === '=') {
        const rv = this.val(node.right, out);
        out.push(setVar(v, b ? ir.add(rv, lit(b)) : rv));
      } else if (op === '+=' || op === '-=') {
        const rv = this.val(node.right, out);
        if (op === '+=' && (d.type === 'str' || rv.t === 'str')) out.push(setVar(v, ir.join(cur(), rv)));
        else out.push(changeVar(v, op === '+=' ? rv : ir.neg(rv)));
      } else if (['*=', '/=', '%=', '**='].includes(op)) {
        const [c, rv] = this.seq([{ node: L }, { node: node.right }], out);
        const nv = op === '*=' ? ir.mul(c, rv) : op === '/=' ? ir.div(c, rv) : op === '%=' ? ir.mod(c, rv) : this.pow(c, rv, out);
        out.push(setVar(v, b ? ir.add(nv, lit(b)) : nv));
      } else if (['||=', '&&=', '??='].includes(op)) {
        const c0 = cur();
        let test = op === '??=' ? eq(c0, lit('')) : this.toCond(c0, out);
        if (op === '||=') test = ir.not(test);
        const body = [];
        const rv = this.val(node.right, body);
        body.push(setVar(v, b ? ir.add(rv, lit(b)) : rv));
        if (ir.isLit(test)) {
          if (test.v) out.push(...body);
        } else out.push(ifS(test, body));
      } else throw this.err(`operator ${op} is not supported`, node);
      return needValue ? cur() : null;
    }
    if (L.type === 'MemberExpression') {
      const obj = L.object;
      if (obj.type === 'Identifier') {
        const r = this.ref(obj);
        if (r === 'me') {
          if (L.computed) throw this.err('me[...] is not supported', L);
          this.meSet(L.property.name, op, node.right, out, node);
          return needValue ? this.meGet(L.property.name, L) : null;
        }
        if (r instanceof Decl && r.kind === 'list') {
          const List = this.tl.varFor(r, this);
          if (!L.computed) {
            if (L.property.name === 'length') {
              const c = this.constValue(node.right);
              if (op === '=' && c.ok && c.value === 0) {
                out.push(stmt('data_deletealloflist', {}, { LIST: List }));
                return needValue ? lit(0) : null;
              }
              throw this.err('only `list.length = 0` is supported', node);
            }
            throw this.err(`cannot assign list property '${L.property.name}'`, L);
          }
          let [idx, rv] = this.seq([{ node: L.property }, { node: node.right }], out);
          idx = this.index(idx);
          if (op !== '=') {
            idx = this.cacheIfComplex(idx, out);
            const curItem = listItem(List, idx, r.elemType);
            if (op === '+=') rv = r.elemType === 'str' || rv.t === 'str' ? ir.join(curItem, rv) : ir.add(curItem, rv);
            else if (op === '-=') rv = ir.sub(curItem, rv);
            else if (op === '*=') rv = ir.mul(curItem, rv);
            else if (op === '/=') rv = ir.div(curItem, rv);
            else if (op === '%=') rv = ir.mod(curItem, rv);
            else throw this.err(`operator ${op} is not supported on list items`, node);
          }
          if (needValue) {
            rv = this.cache(rv, out, true);
            idx = this.cacheIfComplex(idx, out);
          }
          out.push(stmt('data_replaceitemoflist', { INDEX: idx, ITEM: rv }, { LIST: List }));
          return needValue ? rv : null;
        }
      }
      throw this.err('only list items (xs[i] = v) and me.* properties can be assigned', L);
    }
    throw this.err('unsupported assignment target', L);
  }

  update(node, out, needValue) {
    const arg = node.argument;
    const delta = node.operator === '++' ? 1 : -1;
    if (arg.type === 'Identifier') {
      const d = this.ref(arg);
      if (!(d instanceof Decl) || d.kind !== 'var') throw this.err(`cannot ${node.operator} '${arg.name}'`, arg);
      const v = d.level === 'param' ? this.paramLocal.get(d) : this.tl.varFor(d, this);
      let old = null;
      if (needValue && !node.prefix) old = this.cache(this.declValue(d, arg), out, true);
      out.push(changeVar(v, lit(delta)));
      if (!needValue) return null;
      return node.prefix ? this.declValue(d, arg) : old;
    }
    // list items and me.*: rewrite as += 1
    const fake = { type: 'AssignmentExpression', operator: delta > 0 ? '+=' : '-=', left: arg, right: { type: 'Literal', value: 1 }, loc: node.loc };
    if (needValue && !node.prefix) {
      const old = this.cache(this.val(arg, out), out, true);
      this.assign(fake, out, false);
      return old;
    }
    return this.assign(fake, out, needValue);
  }

  // ----- calls
  call(node, out, needValue) {
    const callee = node.callee;
    if (callee.type === 'Identifier') {
      const r = this.ref(callee);
      if (r instanceof Decl) {
        if (r.kind !== 'func') throw this.err(`'${r.name}' is not a function`, callee);
        return this.userCall(r.func, node, out, needValue);
      }
      return this.builtinCall(r, node, out, needValue);
    }
    if (callee.type === 'MemberExpression' && !callee.computed) {
      const prop = callee.property.name;
      const obj = callee.object;
      if (obj.type === 'Identifier') {
        const r = this.ref(obj);
        if (r === 'Math') return this.mathCall(prop, node, out);
        if (r instanceof Decl && r.kind === 'list') return this.listCall(r, prop, node, out, needValue);
        if (r === 'console') throw this.err('console is not available in Scratch (use say())', callee);
        if (r === 'me') throw this.err(`me.${prop}() is not a function`, callee);
      }
      if (obj.type === 'Identifier' && this.ref(obj) === 'String' && prop === 'fromCharCode') {
        const c = this.constValue(node);
        if (c.ok) return lit(c.value);
      }
      return this.stringCall(prop, node, out);
    }
    throw this.err('unsupported call', node);
  }

  userCall(fn, node, out, needValue) {
    const params = fn.params;
    if (node.arguments.length > params.length) throw this.err(`${fn.name} takes ${params.length} argument(s)`, node);
    if (fn.inline) return this.inlineCall(fn, node, out, needValue);
    const proc = this.tl.procFor(fn);
    const args = this.seq(
      node.arguments.map((a, i) => ({ node: a, cond: !!params[i].procBool })),
      out,
    );
    for (let i = args.length; i < params.length; i++) {
      const p = params[i];
      args.push(p.defaultValue !== undefined ? lit(p.defaultValue) : p.procBool ? lit(false) : lit(''));
    }
    const pbias = this.paramBias(fn);
    const finalArgs = args.map((a, i) => {
      if (params[i].procBool) return a.k === 'lit' ? lit(Boolean(a.v)) : this.toCond(a, out);
      const b = pbias.get(params[i]);
      return b ? ir.add(Object.assign({}, a, { t: 'num' }), lit(b)) : a;
    });
    // Recursive calls: save and restore this function's locals around the call.
    const recursive = this.code.kind === 'func' && fn.sccId === this.code.sccId && fn.recursive;
    let saved = [];
    if (recursive) {
      // The set of live variables is only complete once the whole function is lowered,
      // so the push/pop blocks are generated lazily at emission time.
      const stackList = this.tl.recursionStack || (this.tl.recursionStack = this.tl.newVar('recursion stack', true, []));
      const vars = () => (saved.length ? saved : (saved = this.savedVars()));
      out.push({ k: 'lazy', expand: () => vars().map((v) => stmt('data_addtolist', { ITEM: varRef(v) }, { LIST: stackList })) });
      out.push({ k: 'call', proc, args: finalArgs });
      out.push({
        k: 'lazy',
        expand: () =>
          vars()
            .slice()
            .reverse()
            .flatMap((v) => [
              setVar(v, listItem(stackList, lit('last'))),
              stmt('data_deleteoflist', { INDEX: lit('last') }, { LIST: stackList }),
            ]),
      });
    } else {
      out.push({ k: 'call', proc, args: finalArgs });
    }
    if (!needValue) return null;
    if (!fn.hasReturnValue) return lit('');
    return varRef(this.tl.retVarFor(fn), fn.returnType);
  }

  /** Every variable that may hold live state of this function (locals, copied params, temporaries). */
  savedVars() {
    const vars = [];
    for (const d of this.code.locals) {
      if (d.kind === 'var' && this.tl.declVars.has(d)) vars.push(this.tl.declVars.get(d));
    }
    for (const [, v] of this.paramLocal) vars.push(v);
    vars.push(...this.tempPool);
    return [...new Set(vars)];
  }

  inlineCall(fn, node, out, needValue) {
    if (this.inlineDepth > 32) throw this.err('inline expansion is too deep', node);
    const args = this.seq(node.arguments.map((a) => ({ node: a })), out);
    const frame = new Map();
    fn.params.forEach((p, i) => {
      let v = args[i];
      if (!v) v = lit(p.defaultValue !== undefined ? p.defaultValue : '');
      if (p.useCount > 1 && !isCheap(v)) v = this.cache(v, out, true);
      else if (!fn.inlinePure && !isStable(v) && p.useCount > 0) v = this.cache(v, out, true);
      if (p.type && v.k !== 'lit') v = Object.assign({}, v, { t: v.t === 'any' ? p.type : v.t });
      frame.set(p, v);
    });
    this.inlineFrames.push(frame);
    this.inlineDepth++;
    try {
      const r = this.val(fn.inlineExpr, out);
      return needValue ? r : null;
    } finally {
      this.inlineDepth--;
      this.inlineFrames.pop();
    }
  }

  argVals(node, out, n) {
    if (node.arguments.length < n) throw this.err(`expected ${n} argument(s)`, node);
    return this.seq(node.arguments.slice(0, n).map((a) => ({ node: a })), out);
  }

  builtinCall(name, node, out, needValue) {
    const args = node.arguments;
    switch (name) {
      case 'repeat': {
        const [nNode, fn] = args;
        if (!fn || (fn.type !== 'ArrowFunctionExpression' && fn.type !== 'FunctionExpression')) {
          throw this.err('repeat(times, () => { ... })', node);
        }
        const n = this.val(nNode, out);
        const loop = this.newLoop(fn.body, true);
        if (loop.hasBreak) throw this.err('break is not allowed inside repeat(); use a for/while loop', node);
        const body = this.loopBody(loop, fn.body.type === 'BlockStatement' ? fn.body : { type: 'ExpressionStatement', expression: fn.body }, null, []);
        out.push(repeatS(n, body));
        return null;
      }
      case 'forever': {
        const [fn] = args;
        if (!fn || (fn.type !== 'ArrowFunctionExpression' && fn.type !== 'FunctionExpression')) throw this.err('forever(() => { ... })', node);
        const loop = this.newLoop(fn.body, true);
        if (loop.hasBreak) throw this.err('break is not allowed inside forever(); use while (true)', node);
        const body = this.loopBody(loop, fn.body.type === 'BlockStatement' ? fn.body : { type: 'ExpressionStatement', expression: fn.body }, null, []);
        out.push(foreverS(body));
        return null;
      }
      case 'String': {
        if (!args.length) return lit('');
        const v = this.val(args[0], out);
        if (v.t === 'str') return v;
        if (ir.isLit(v)) return lit(ir.litText(v.v));
        return Object.assign(ir.join(v, lit('')), { t: 'str' });
      }
      case 'Number': {
        if (!args.length) return lit(0);
        const v = this.val(args[0], out);
        if (v.t === 'num') return v;
        if (ir.isLit(v)) return lit(Number(v.v));
        return block('operator_add', { NUM1: v, NUM2: lit(0) }, {}, { t: 'num' });
      }
      case 'Boolean':
        return this.cond(args[0], out);
      case 'parseInt':
      case 'parseFloat': {
        const v = this.val(args[0], out);
        const n = ir.isLit(v) ? lit(Number(v.v) || 0) : Object.assign(block('operator_add', { NUM1: v, NUM2: lit(0) }), { t: 'num' });
        return name === 'parseInt' ? this.trunc(n, out) : n;
      }
      case 'isNaN': {
        const v = this.val(args[0], out);
        // Scratch has no NaN test; a value is NaN when it is not equal to itself numerically.
        return ir.not(eq(Object.assign(block('operator_add', { NUM1: v, NUM2: lit(0) }), { t: 'num' }), v));
      }
      case 'join': {
        const vals = this.seq(args.map((a) => ({ node: a })), out);
        let acc = vals.length ? vals[0] : lit('');
        for (let i = 1; i < vals.length; i++) acc = ir.join(acc, vals[i]);
        if (acc.t !== 'str') acc = ir.join(acc, lit(''));
        return acc;
      }
      case 'letterOf': {
        const [i, s] = this.argVals(node, out, 2);
        return Object.assign(block('operator_letter_of', { LETTER: i, STRING: s }), { t: 'str' });
      }
      case 'rgb':
      case 'rgba': {
        const c = this.constValue(node);
        if (c.ok) return lit(c.value);
        const v = this.argVals(node, out, name === 'rgb' ? 3 : 4);
        const clampRound = (x) => (ir.isNumLit(x) ? lit(Math.max(0, Math.min(255, Math.round(x.v)))) : ir.round(x));
        let r = ir.add(ir.add(ir.mul(clampRound(v[0]), lit(65536)), ir.mul(clampRound(v[1]), lit(256))), clampRound(v[2]));
        if (name === 'rgba') r = ir.add(ir.mul(clampRound(v[3]), lit(16777216)), r);
        return Object.assign(r, { t: 'num' });
      }
      case 'sind':
      case 'cosd':
      case 'tand':
      case 'asind':
      case 'acosd':
      case 'atand': {
        const [x] = this.argVals(node, out, 1);
        const opName = name.slice(0, -1);
        if (ir.isNumLit(x)) {
          const f = { sin: (v) => Math.sin(v * RAD), cos: (v) => Math.cos(v * RAD), tan: (v) => Math.tan(v * RAD), asin: (v) => Math.asin(v) * DEG, acos: (v) => Math.acos(v) * DEG, atan: (v) => Math.atan(v) * DEG }[opName];
          return lit(Math.round(f(x.v) * 1e10) / 1e10);
        }
        return Object.assign(block('operator_mathop', { NUM: x }, { OPERATOR: opName }), { t: 'num' });
      }
      case 'atan2d': {
        const [y, x] = this.argVals(node, out, 2);
        return this.atan2deg(y, x, out);
      }
      case 'showVariable':
      case 'hideVariable':
      case 'showList':
      case 'hideList': {
        const a = args[0];
        const d = a && a.type === 'Identifier' ? this.ref(a) : null;
        if (!(d instanceof Decl) || (d.kind !== 'var' && d.kind !== 'list')) throw this.err(`${name}(variable)`, node);
        const isList = d.kind === 'list';
        if (name.endsWith('List') !== isList) throw this.err(`${name} expects a ${name.endsWith('List') ? 'list' : 'variable'}`, a);
        const v = this.tl.varFor(d, this);
        const op = { showVariable: 'data_showvariable', hideVariable: 'data_hidevariable', showList: 'data_showlist', hideList: 'data_hidelist' }[name];
        out.push(stmt(op, {}, { [isList ? 'LIST' : 'VARIABLE']: v }));
        return null;
      }
      default:
        break;
    }
    const b = BUILTINS[name];
    if (!b) throw this.err(`'${name}' is not a function`, node.callee);
    if (b.spriteOnly && this.isStage) throw this.err(`${name}() is only available in sprites`, node);
    if (b.kind === 'stmt') {
      b.lower(this, args, out, node);
      return needValue ? lit('') : null;
    }
    return b.lower(this, args, out, node);
  }

  atan2deg(y, x, out) {
    if (ir.isNumLit(y) && ir.isNumLit(x)) return lit(Math.atan2(y.v, x.v) * DEG);
    const yy = this.cacheIfComplex(y, out);
    const xx = this.cacheIfComplex(x, out);
    const base = Object.assign(block('operator_mathop', { NUM: ir.div(yy, xx) }, { OPERATOR: 'atan' }), { t: 'num' });
    const flip = ir.add(ir.mul(ir.cmp('operator_lt', yy, lit(0)), lit(-360)), lit(180));
    return ir.add(base, ir.mul(ir.cmp('operator_lt', xx, lit(0)), flip));
  }

  mathCall(fname, node, out) {
    const c = this.constValue(node);
    if (c.ok && typeof c.value === 'number' && fname !== 'random') return lit(c.value);
    const one = () => this.argVals(node, out, 1)[0];
    const mop = (opName, x) => ir.mathop(opName, x);
    switch (fname) {
      case 'abs': return mop('abs', one());
      case 'floor': {
        const a = node.arguments[0];
        // Math.floor(Math.random() * N) with integer N -> pick random 0 to N-1
        if (a && a.type === 'BinaryExpression' && a.operator === '*') {
          const isRand = (n) => n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && this.ref(n.callee.object) === 'Math' && n.callee.property.name === 'random';
          const other = isRand(a.left) ? a.right : isRand(a.right) ? a.left : null;
          const k = other ? this.constValue(other) : { ok: false };
          if (k.ok && Number.isInteger(k.value) && k.value > 0) {
            return Object.assign(block('operator_random', { FROM: lit(0), TO: lit(k.value - 1) }), { t: 'num' });
          }
        }
        return mop('floor', one());
      }
      case 'ceil': return mop('ceiling', one());
      case 'sqrt': return mop('sqrt', one());
      case 'round': return ir.round(one());
      case 'trunc': return this.trunc(one(), out);
      case 'sin': case 'cos': case 'tan':
        return Object.assign(block('operator_mathop', { NUM: ir.mul(one(), lit(DEG)) }, { OPERATOR: fname }), { t: 'num' });
      case 'asin': case 'acos': case 'atan':
        return ir.mul(Object.assign(block('operator_mathop', { NUM: one() }, { OPERATOR: fname }), { t: 'num' }), lit(RAD));
      case 'atan2': {
        const [y, x] = this.argVals(node, out, 2);
        return ir.mul(this.atan2deg(y, x, out), lit(RAD));
      }
      case 'log': return mop('ln', one());
      case 'log10': return mop('log', one());
      case 'log2': return ir.div(mop('ln', one()), lit(Math.LN2));
      case 'exp': return mop('e ^', one());
      case 'pow': {
        const [a, b] = this.argVals(node, out, 2);
        return this.pow(a, b, out);
      }
      case 'cbrt': {
        const x = one();
        return this.pow(x, lit(1 / 3), out);
      }
      case 'hypot': {
        const vals = this.seq(node.arguments.map((a) => ({ node: a })), out);
        let s = null;
        for (const v of vals) {
          const x = this.cacheIfComplex(v, out);
          const sq = ir.mul(x, x);
          s = s ? ir.add(s, sq) : sq;
        }
        return mop('sqrt', s || lit(0));
      }
      case 'sign': {
        const x = this.cacheIfComplex(one(), out);
        return ir.sub(ir.cmp('operator_gt', x, lit(0)), ir.cmp('operator_lt', x, lit(0)));
      }
      case 'random':
        return Object.assign(block('operator_random', { FROM: lit(0), TO: lit('1.0') }), { t: 'num' });
      case 'min':
      case 'max': {
        const vals = this.seq(node.arguments.map((a) => ({ node: a })), out);
        if (!vals.length) return lit(fname === 'min' ? Infinity : -Infinity);
        const t = this.temp();
        out.push(setVar(t, vals[0]));
        for (let i = 1; i < vals.length; i++) {
          const v = this.cacheIfComplex(vals[i], out);
          const better = fname === 'min' ? ir.cmp('operator_lt', v, varRef(t, 'num')) : ir.cmp('operator_gt', v, varRef(t, 'num'));
          out.push(ifS(better, [setVar(t, v)]));
        }
        return varRef(t, 'num');
      }
      default:
        throw this.err(`Math.${fname} is not supported`, node);
    }
  }

  listCall(decl, prop, node, out, needValue) {
    const L = this.tl.varFor(decl, this);
    const args = node.arguments;
    switch (prop) {
      case 'push': {
        const vals = this.seq(args.map((a) => ({ node: a })), out);
        for (const v of vals) out.push(stmt('data_addtolist', { ITEM: v }, { LIST: L }));
        return needValue ? listLen(L) : null;
      }
      case 'pop':
      case 'shift': {
        const idx = prop === 'pop' ? lit('last') : lit(1);
        let v = null;
        if (needValue) v = this.cache(listItem(L, idx, decl.elemType), out, true);
        out.push(stmt('data_deleteoflist', { INDEX: idx }, { LIST: L }));
        return v;
      }
      case 'unshift': {
        const vals = this.seq(args.map((a) => ({ node: a })), out);
        for (let i = vals.length - 1; i >= 0; i--) out.push(stmt('data_insertatlist', { ITEM: vals[i], INDEX: lit(1) }, { LIST: L }));
        return needValue ? listLen(L) : null;
      }
      case 'splice': {
        if (needValue) throw this.err('the result of splice() cannot be used', node);
        const vals = this.seq(args.map((a) => ({ node: a })), out);
        const start = this.cacheIfComplex(this.index(vals[0]), out);
        const count = vals.length > 1 ? vals[1] : null;
        if (count === null) throw this.err('splice(start, deleteCount, ...items) needs a delete count', node);
        if (ir.isNumLit(count) && count.v <= 4) {
          for (let i = 0; i < count.v; i++) out.push(stmt('data_deleteoflist', { INDEX: start }, { LIST: L }));
        } else if (!(ir.isNumLit(count) && count.v === 0)) {
          out.push(repeatS(count, [stmt('data_deleteoflist', { INDEX: start }, { LIST: L })]));
        }
        vals.slice(2).forEach((v, i) => out.push(stmt('data_insertatlist', { ITEM: v, INDEX: ir.add(start, lit(i)) }, { LIST: L })));
        return null;
      }
      case 'includes': {
        const [v] = this.argVals(node, out, 1);
        return block('data_listcontainsitem', { ITEM: v }, { LIST: L });
      }
      case 'indexOf': {
        const [v] = this.argVals(node, out, 1);
        return ir.sub(Object.assign(block('data_itemnumoflist', { ITEM: v }, { LIST: L }), { t: 'num' }), lit(1));
      }
      case 'at': {
        const [i] = this.argVals(node, out, 1);
        if (ir.isNumLit(i) && i.v < 0) {
          if (i.v === -1) return listItem(L, lit('last'), decl.elemType);
          return listItem(L, ir.add(listLen(L), lit(i.v + 1)), decl.elemType);
        }
        return listItem(L, this.index(i), decl.elemType);
      }
      case 'fill': {
        const [v] = this.argVals(node, out, 1);
        const vv = this.cache(v, out);
        const i = this.temp();
        out.push(setVar(i, lit(1)));
        out.push(repeatS(listLen(L), [stmt('data_replaceitemoflist', { INDEX: varRef(i, 'num'), ITEM: vv }, { LIST: L }), changeVar(i, lit(1))]));
        return null;
      }
      case 'forEach': {
        const fn = args[0];
        if (!fn || (fn.type !== 'ArrowFunctionExpression' && fn.type !== 'FunctionExpression')) throw this.err('forEach needs an inline function', node);
        const idx = this.temp();
        const loop = this.newLoop(fn.body, true);
        if (loop.hasBreak) throw this.err('break is not allowed inside forEach', node);
        const pre = [];
        const [pItem, pIndex] = fn.params;
        if (pItem) pre.push(setVar(this.tl.varFor(this.ref(pItem), this), listItem(L, varRef(idx, 'num'), decl.elemType)));
        if (pIndex) pre.push(setVar(this.tl.varFor(this.ref(pIndex), this), ir.sub(varRef(idx, 'num'), lit(1))));
        const bodyNode = fn.body.type === 'BlockStatement' ? fn.body : { type: 'ExpressionStatement', expression: fn.body };
        const body = this.loopBody(loop, bodyNode, pre, [changeVar(idx, lit(1))]);
        out.push(setVar(idx, lit(1)));
        out.push(repeatS(listLen(L), body));
        return null;
      }
      default:
        throw this.err(`list method '${prop}' is not supported`, node.callee.property);
    }
  }

  stringCall(prop, node, out) {
    const [s, ...rest] = this.seq([{ node: node.callee.object }, ...node.arguments.map((a) => ({ node: a }))], out);
    switch (prop) {
      case 'charAt':
        return Object.assign(block('operator_letter_of', { LETTER: this.index(rest[0] || lit(0)), STRING: s }), { t: 'str' });
      case 'includes':
        return block('operator_contains', { STRING1: s, STRING2: rest[0] });
      case 'toString':
        return s.t === 'str' ? s : ir.join(s, lit(''));
      case 'toFixed': {
        const digits = rest[0] && ir.isNumLit(rest[0]) ? rest[0].v : 0;
        const f = 10 ** digits;
        return ir.div(ir.round(ir.mul(s, lit(f))), lit(f));
      }
      default:
        throw this.err(`method '${prop}' is not supported`, node.callee.property);
    }
  }

  // ----- helpers used by builtins.js
  checkSpriteName(name, node) {
    if (!this.c.spriteNames.has(name)) {
      throw this.err(`there is no sprite named "${name}"`, node);
    }
  }

  checkCostume(name, node) {
    const list = this.tl.target.costumeNames || [];
    if (!list.includes(name)) throw this.err(`${this.isStage ? 'the stage' : `sprite "${this.tl.target.name}"`} has no costume "${name}" (has: ${list.join(', ')})`, node);
    return name;
  }

  checkBackdrop(name, node) {
    const list = this.c.stage.costumeNames || [];
    if (!list.includes(name)) throw this.err(`there is no backdrop "${name}" (has: ${list.join(', ')})`, node);
    return name;
  }

  checkSound(name, node) {
    const list = this.tl.target.soundNames || [];
    if (!list.includes(name)) throw this.err(`${this.isStage ? 'the stage' : `sprite "${this.tl.target.name}"`} has no sound "${name}"`, node);
    return name;
  }

  broadcastInput(node, out, callNode) {
    if (!node) throw this.err('broadcast(message)', callNode);
    const c = this.constValue(node);
    if (c.ok) return { k: 'bcast', v: this.tl.project.broadcast(String(c.value)), t: 'str' };
    return this.val(node, out);
  }

  lowerWaitUntil(node, out, callNode) {
    if (!node) throw this.err('waitUntil(condition)', callNode);
    const pre = [];
    const c = this.cond(node, pre);
    if (!pre.length) {
      out.push(stmt('control_wait_until', { CONDITION: c }));
      return;
    }
    // The condition needs statements: poll it in a loop instead (yields every frame).
    out.push(...pre);
    out.push(repeatUntilS(c, pre));
  }
}
