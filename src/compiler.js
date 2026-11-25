// scratch.js compiler front-end: parsing, project structure, name binding and type inference.
import fs from 'node:fs';
import path from 'node:path';
import * as acorn from 'acorn';
import { evalConst } from './consteval.js';
import { BUILTINS, EVENT_HANDLERS, normalizeKey } from './builtins.js';

export class CompileError extends Error {
  constructor(message, node) {
    super(message);
    this.name = 'CompileError';
    this.node = node;
    this.loc = node && node.loc ? node.loc : null;
  }
}

// ------------------------------------------------------------------- types
// Lattice: none < num | str | bool < any
export function joinType(a, b) {
  if (!a || a === 'none') return b || 'none';
  if (!b || b === 'none') return a;
  return a === b ? a : 'any';
}
const valueType = (v) =>
  typeof v === 'number' ? 'num' : typeof v === 'string' ? 'str' : typeof v === 'boolean' ? 'bool' : 'any';

// Names usable without declaration inside code bodies.
export const SPECIAL_FORMS = new Set([
  'repeat', 'forever', 'join', 'rgb', 'rgba', 'hsv', 'sind', 'cosd', 'tand', 'asind', 'acosd', 'atand',
  'atan2d', 'String', 'Number', 'Boolean', 'parseInt', 'parseFloat', 'isNaN', 'Math', 'me',
  'undefined', 'NaN', 'Infinity', 'letterOf', 'showVariable', 'hideVariable', 'showList', 'hideList',
  'Array', 'console',
]);

export class Decl {
  /**
   * kind:  'var' | 'list' | 'const' | 'func'
   * level: 'global' | 'target' | 'local' | 'param'
   */
  constructor(name, kind, node, level, owner) {
    this.name = name;
    this.kind = kind;
    this.node = node;
    this.level = level;
    this.owner = owner; // Target for target-level decls, Code for locals/params
    this.type = 'none';
    this.elemType = 'none';
    this.constValue = undefined;
    this.init = undefined; // initial value (vars) / items (lists)
    this.initNode = null; // local list initializer node
    this.assigned = false; // written after its declaration
    this.func = null; // Code, for kind === 'func'
    this.defaultValue = undefined; // params
    this.useCount = 0;
    this.isInt = true; // every value ever assigned is a whole number (refined during inference)
    this.elemInt = true; // lists: every item is a whole number
  }
}

export class Code {
  constructor(kind, name, node, target) {
    this.kind = kind; // 'func' | 'handler'
    this.name = name;
    this.node = node;
    this.target = target; // null for top-level (shared) functions
    this.params = [];
    this.locals = [];
    this.directives = new Set();
    this.comment = null;
    this.calls = new Set();
    this.writes = new Set();
    this.writesAll = null;
    this.lengthWrites = new Set(); // lists whose length may change
    this.lengthWritesAll = null;
    this.returnType = 'none';
    this.hasReturnValue = false;
    this.inline = false;
    this.recursive = false;
    this.sccId = -1;
    this.event = null;
    const body = node.body;
    this.body = body && body.type === 'BlockStatement' ? body : null;
    this.exprBody = body && body.type !== 'BlockStatement' ? body : null;
  }
}

class Scope {
  constructor(parent, kind) {
    this.parent = parent;
    this.kind = kind;
    this.names = new Map();
  }
  lookup(name) {
    for (let s = this; s; s = s.parent) {
      const d = s.names.get(name);
      if (d) return d;
    }
    return null;
  }
  declare(name, decl, node) {
    if (this.names.has(name)) throw new CompileError(`'${name}' is already declared in this scope`, node);
    this.names.set(name, decl);
  }
}

export class Target {
  constructor(name, isStage, node) {
    this.name = name;
    this.isStage = isStage;
    this.node = node;
    this.options = {};
    this.decls = [];
    this.funcs = [];
    this.handlers = [];
    this.scope = null;
    this.costumes = [];
    this.sounds = [];
  }
}

function leadingComment(comments, node, code) {
  // Only a JSDoc block (/** ... */) directly above the node becomes a Scratch comment.
  let end = node.start;
  for (let i = comments.length - 1; i >= 0; i--) {
    const c = comments[i];
    if (c.end > end) continue;
    if (code.slice(c.end, end).trim() !== '') return null;
    if (c.type === 'Block' && c.value.startsWith('*')) {
      return c.value
        .replace(/^\*/, '')
        .split('\n')
        .map((l) => l.replace(/^\s*\*\s?/, ''))
        .join('\n')
        .trim();
    }
    end = c.start;
  }
  return null;
}

export class Compiler {
  constructor(opts = {}) {
    this.opts = opts;
    this.warnings = [];
    this.modules = [];
    this.loaded = new Set();
    this.globalScope = new Scope(null, 'global');
    this.globalDecls = [];
    this.globalFuncs = [];
    this.targets = [];
    this.stage = null;
    this.monitorCalls = [];
    this.refs = new Map(); // Identifier node -> Decl | builtin name
    this.allCodes = [];
    this.warned = new Set();
    // evalConst lookup that resolves identifiers through the binder's results.
    this.refLookup = (name, idNode) => {
      const d = this.refs.get(idNode);
      if (d instanceof Decl && d.kind === 'const') return { ok: true, value: d.constValue };
      return { ok: false };
    };
  }

  warn(message, node) {
    const key = message + (node && node.loc ? `@${node.loc.start.line}` : '');
    if (this.warned.has(key)) return;
    this.warned.add(key);
    this.warnings.push({ message, loc: node && node.loc ? node.loc : null });
  }

  err(message, node) {
    return new CompileError(message, node);
  }

  // ------------------------------------------------------------ loading
  addModule(file, code) {
    const abs = path.resolve(file);
    if (this.loaded.has(abs)) return;
    this.loaded.add(abs);
    const comments = [];
    let ast;
    try {
      ast = acorn.parse(code, {
        ecmaVersion: 'latest',
        sourceType: 'module',
        locations: true,
        sourceFile: abs,
        onComment: comments,
      });
    } catch (e) {
      const ce = new CompileError(`syntax error: ${e.message.replace(/ \(\d+:\d+\)$/, '')}`, null);
      ce.loc = e.loc ? { source: abs, start: { line: e.loc.line, column: e.loc.column } } : null;
      throw ce;
    }
    for (const st of ast.body) {
      if (st.type !== 'ImportDeclaration') continue;
      const src = st.source.value;
      if (src.startsWith('.') || src.startsWith('/')) {
        let full = path.resolve(path.dirname(abs), src);
        if (!path.extname(full)) full += '.js';
        if (!fs.existsSync(full)) throw this.err(`cannot find module '${src}'`, st.source);
        this.addModule(full, fs.readFileSync(full, 'utf8'));
      }
    }
    this.modules.push({ file: abs, ast, code, comments });
  }

  sourceOf(file) {
    const m = this.modules.find((x) => x.file === file);
    return m ? m.code : null;
  }

  // ------------------------------------------------------------ collect
  collect() {
    for (const mod of this.modules) {
      this.currentModule = mod;
      for (let st of mod.ast.body) {
        if (st.type === 'ImportDeclaration' || st.type === 'EmptyStatement') continue;
        if (st.type === 'ExportNamedDeclaration') {
          if (!st.declaration) continue;
          st = st.declaration;
        }
        if (st.type === 'VariableDeclaration') {
          this.declareVars(st, this.globalScope, 'global', null, this.globalDecls);
          continue;
        }
        if (st.type === 'FunctionDeclaration') {
          this.globalFuncs.push(this.declareFunction(st, this.globalScope, null, mod));
          continue;
        }
        if (
          st.type === 'ExpressionStatement' &&
          st.expression.type === 'CallExpression' &&
          st.expression.callee.type === 'Identifier'
        ) {
          const name = st.expression.callee.name;
          if (name === 'sprite' || name === 'stage') {
            this.defineTarget(st.expression, name === 'stage', mod);
            continue;
          }
          if (name === 'monitor') {
            this.monitorCalls.push({ node: st.expression, scope: this.globalScope, target: null });
            continue;
          }
        }
        throw this.err(
          'top-level code must be declarations, functions, or stage()/sprite()/monitor() calls',
          st,
        );
      }
    }
    if (!this.stage) {
      const t = new Target('Stage', true, null);
      t.scope = new Scope(this.globalScope, 'target');
      this.stage = t;
      this.targets.unshift(t);
    }
    // Stage first, sprites in declaration order.
    this.targets.sort((a, b) => (a.isStage ? -1 : b.isStage ? 1 : 0));
    const spriteNames = new Set();
    for (const t of this.targets) {
      if (t.isStage) continue;
      if (spriteNames.has(t.name)) throw this.err(`duplicate sprite name "${t.name}"`, t.node);
      spriteNames.add(t.name);
    }
    this.spriteNames = spriteNames;
  }

  constLookup(scope) {
    return (name, node) => {
      const d = scope.lookup(name);
      if (d && d.kind === 'const') return { ok: true, value: d.constValue };
      return { ok: false };
    };
  }

  isArrayInit(init) {
    if (!init) return false;
    if (init.type === 'ArrayExpression') return true;
    // new Array(n).fill(v) / Array(n).fill(v)
    if (
      init.type === 'CallExpression' &&
      init.callee.type === 'MemberExpression' &&
      !init.callee.computed &&
      init.callee.property.name === 'fill'
    ) {
      const o = init.callee.object;
      return (
        (o.type === 'NewExpression' || o.type === 'CallExpression') &&
        o.callee.type === 'Identifier' &&
        o.callee.name === 'Array'
      );
    }
    return false;
  }

  /** Items of a constant array initializer, or null when not constant. */
  constArrayItems(init, scope) {
    const lookup = this.constLookup(scope);
    if (init.type === 'ArrayExpression') {
      const r = evalConst(init, lookup);
      if (!r.ok) return null;
      for (const v of r.value) {
        if (v !== null && typeof v === 'object') return null;
      }
      return r.value.map((v) => (v === null || v === undefined ? '' : v));
    }
    const sizeNode = init.callee.object.arguments[0];
    const n = evalConst(sizeNode, lookup);
    const v = init.arguments.length ? evalConst(init.arguments[0], lookup) : { ok: true, value: '' };
    if (!n.ok || !v.ok || typeof v.value === 'object') return null;
    return new Array(n.value).fill(v.value);
  }

  declareVars(st, scope, level, owner, sink) {
    for (const d of st.declarations) {
      if (d.id.type !== 'Identifier') throw this.err('destructuring declarations are not supported', d.id);
      const name = d.id.name;
      const init = d.init;
      let decl = null;
      if (st.kind === 'const' && init && init.type === 'ArrayExpression') {
        // Arrays of objects/arrays are compile-time data (e.g. costume tables), not lists.
        const c = evalConst(init, this.constLookup(scope));
        if (c.ok && c.value.some((v) => v !== null && typeof v === 'object')) {
          decl = new Decl(name, 'const', d, level, owner);
          decl.constValue = c.value;
        }
      }
      if (decl) {
        // handled above
      } else if (this.isArrayInit(init)) {
        decl = new Decl(name, 'list', d, level, owner);
        const items = this.constArrayItems(init, scope);
        if (items) {
          decl.init = items;
          for (const v of items) decl.elemType = joinType(decl.elemType, valueType(v));
          decl.elemInt = items.every((v) => Number.isInteger(v));
        } else if (level === 'local') {
          decl.initNode = init;
        } else {
          throw this.err('list initial items must be constants (fill the list in a whenFlagClicked handler)', init);
        }
      } else if (st.kind === 'const' && init) {
        const c = evalConst(init, this.constLookup(scope));
        if (c.ok && c.value !== undefined && (typeof c.value !== 'object' || (c.value && !Array.isArray(c.value)))) {
          decl = new Decl(name, 'const', d, level, owner);
          decl.constValue = c.value;
        }
      }
      if (!decl) {
        decl = new Decl(name, 'var', d, level, owner);
        if (level !== 'local') {
          if (init) {
            const c = evalConst(init, this.constLookup(scope));
            if (!c.ok || (c.value !== null && typeof c.value === 'object')) {
              throw this.err(
                `the initial value of '${name}' must be a constant (assign it in a whenFlagClicked handler instead)`,
                init,
              );
            }
            decl.init = c.value == null ? '' : c.value;
          } else decl.init = 0;
          decl.type = valueType(decl.init);
          decl.isInt = Number.isInteger(decl.init);
        }
      }
      scope.declare(name, decl, d.id);
      if (sink) sink.push(decl);
      if (level === 'local' && owner) owner.locals.push(decl);
    }
  }

  declareFunction(node, scope, target, mod) {
    const name = node.id.name;
    if (node.async || node.generator) throw this.err('async and generator functions are not supported', node);
    const code = new Code('func', name, node, target);
    const decl = new Decl(name, 'func', node, target ? 'target' : 'global', target);
    decl.func = code;
    code.decl = decl;
    scope.declare(name, decl, node.id);
    // directives ("use screen refresh", "inline", "noinline")
    for (const st of node.body.body) {
      if (st.type === 'ExpressionStatement' && typeof st.directive === 'string') code.directives.add(st.directive.trim());
      else break;
    }
    code.comment = leadingComment(mod.comments, node, mod.code);
    this.allCodes.push(code);
    return code;
  }

  defineTarget(call, isStage, mod) {
    const args = call.arguments.slice();
    let name = 'Stage';
    if (!isStage) {
      const n = args.shift();
      const c = n ? evalConst(n, this.constLookup(this.globalScope)) : { ok: false };
      if (!c.ok || typeof c.value !== 'string' || !c.value) throw this.err('sprite(name, options, body): name must be a constant string', n || call);
      name = c.value;
      if (name === '_stage_' || name === 'Stage') throw this.err(`"${name}" is reserved`, n);
    } else if (this.stage) {
      throw this.err('stage() may only be defined once', call);
    }
    let options = {};
    if (args.length && args[0].type === 'ObjectExpression') {
      const optNode = args.shift();
      const c = evalConst(optNode, this.constLookup(this.globalScope));
      if (!c.ok) throw this.err('sprite/stage options must be constant', optNode);
      options = c.value;
    }
    const body = args.shift();
    if (args.length) throw this.err('too many arguments', args[0]);
    const t = new Target(name, isStage, call);
    t.options = options;
    t.scope = new Scope(this.globalScope, 'target');
    t.module = mod;
    if (isStage) this.stage = t;
    this.targets.push(t);
    if (!body) return;
    if (
      (body.type !== 'ArrowFunctionExpression' && body.type !== 'FunctionExpression') ||
      body.body.type !== 'BlockStatement'
    ) {
      throw this.err('the last argument of sprite()/stage() must be a function body: () => { ... }', body);
    }
    // First pass: declarations and functions (functions are hoisted).
    for (const st of body.body.body) {
      if (st.type === 'FunctionDeclaration') t.funcs.push(this.declareFunction(st, t.scope, t, mod));
    }
    let handlerCount = 0;
    for (const st of body.body.body) {
      if (st.type === 'FunctionDeclaration' || st.type === 'EmptyStatement') continue;
      if (st.type === 'VariableDeclaration') {
        this.declareVars(st, t.scope, 'target', t, t.decls);
        continue;
      }
      if (st.type === 'ExpressionStatement' && st.expression.type === 'CallExpression' && st.expression.callee.type === 'Identifier') {
        const hname = st.expression.callee.name;
        if (hname === 'monitor') {
          this.monitorCalls.push({ node: st.expression, scope: t.scope, target: t });
          continue;
        }
        const spec = EVENT_HANDLERS[hname];
        if (spec) {
          t.handlers.push(this.defineHandler(st.expression, spec, t, ++handlerCount, mod));
          continue;
        }
      }
      throw this.err(
        'a sprite body may only contain variable declarations, functions and event handlers (whenFlagClicked, ...)',
        st,
      );
    }
  }

  defineHandler(call, spec, target, index, mod) {
    const args = call.arguments;
    if (args.length !== spec.args + 1) {
      throw this.err(`${call.callee.name} expects ${spec.args} argument(s) and a function`, call);
    }
    const fn = args[args.length - 1];
    if (fn.type !== 'ArrowFunctionExpression' && fn.type !== 'FunctionExpression') {
      throw this.err('the last argument of an event handler must be a function', fn);
    }
    if (fn.params.length) throw this.err('event handler functions take no parameters', fn.params[0]);
    if (spec.spriteOnly && target.isStage) throw this.err(`${call.callee.name} cannot be used in the stage`, call);
    if (spec.stageOnly && !target.isStage) throw this.err(`${call.callee.name} can only be used in the stage`, call);
    const lookup = this.constLookup(target.scope);
    const constArgs = args.slice(0, -1).map((a) => {
      const c = evalConst(a, lookup);
      if (!c.ok) throw this.err('event handler arguments must be constants', a);
      return c.value;
    });
    let label;
    const event = { op: spec.op, fields: {}, inputs: {}, args: constArgs };
    switch (spec.op) {
      case 'event_whenflagclicked': label = 'flag'; break;
      case 'event_whenkeypressed': {
        const key = normalizeKey(constArgs[0], this, args[0]);
        event.fields.KEY_OPTION = key;
        label = `key ${key}`;
        break;
      }
      case 'event_whenthisspriteclicked': label = 'clicked'; break;
      case 'event_whenstageclicked': label = 'stage clicked'; break;
      case 'event_whenbackdropswitchesto': event.fields.BACKDROP = String(constArgs[0]); label = `backdrop ${constArgs[0]}`; break;
      case 'event_whengreaterthan': {
        const what = String(constArgs[0]).toUpperCase();
        if (what !== 'TIMER' && what !== 'LOUDNESS') throw this.err('whenGreaterThan("timer" | "loudness", value, fn)', args[0]);
        event.fields.WHENGREATERTHANMENU = what;
        event.value = constArgs[1];
        label = `${what.toLowerCase()} > ${constArgs[1]}`;
        break;
      }
      case 'event_whenbroadcastreceived': event.message = String(constArgs[0]); label = `receive ${constArgs[0]}`; break;
      case 'control_start_as_clone': label = 'clone'; break;
      default: label = 'handler';
    }
    const code = new Code('handler', `${label}#${index}`, fn, target);
    code.label = label;
    code.event = event;
    code.comment = leadingComment(mod.comments, call, mod.code);
    this.allCodes.push(code);
    return code;
  }

  // ------------------------------------------------------------ binding
  analyze() {
    for (const code of this.allCodes) this.bindCode(code);
    for (const m of this.monitorCalls) this.bindMonitor(m);
    this.buildCallGraph();
    this.markInline();
  }

  bindCode(code) {
    const parent = code.target ? code.target.scope : this.globalScope;
    const fscope = new Scope(parent, 'function');
    fscope.code = code;
    this.curCode = code;
    for (const p of code.node.params) {
      let id = p;
      let def;
      if (p.type === 'AssignmentPattern') {
        id = p.left;
        const c = evalConst(p.right, this.constLookup(parent));
        if (!c.ok) throw this.err('default parameter values must be constants', p.right);
        def = c.value;
      }
      if (id.type !== 'Identifier') throw this.err('only simple parameters are supported', p);
      const d = new Decl(id.name, 'var', id, 'param', code);
      d.defaultValue = def;
      if (def !== undefined) {
        d.type = valueType(def);
        d.isInt = Number.isInteger(def);
      }
      fscope.declare(id.name, d, id);
      code.params.push(d);
    }
    if (code.exprBody) {
      this.bindExpr(code.exprBody, fscope, code);
      return;
    }
    // hoist `var`
    this.hoistVars(code.body, fscope, code);
    for (const st of code.body.body) this.bindStmt(st, fscope, code);
  }

  hoistVars(node, scope, code) {
    const visit = (n) => {
      if (!n || typeof n !== 'object') return;
      if (n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression' || n.type === 'ArrowFunctionExpression') return;
      if (n.type === 'VariableDeclaration' && n.kind === 'var') {
        for (const d of n.declarations) {
          if (d.id.type !== 'Identifier') throw this.err('destructuring is not supported', d.id);
          if (scope.names.has(d.id.name)) continue;
          const decl = this.makeLocal(d, n.kind, scope, code);
          scope.declare(d.id.name, decl, d.id);
        }
      }
      for (const key of Object.keys(n)) {
        if (key === 'loc') continue;
        const v = n[key];
        if (Array.isArray(v)) v.forEach(visit);
        else if (v && typeof v.type === 'string') visit(v);
      }
    };
    visit(node);
  }

  makeLocal(d, kind, scope, code) {
    const init = d.init;
    let decl;
    if (this.isArrayInit(init)) {
      decl = new Decl(d.id.name, 'list', d, 'local', code);
      const items = this.constArrayItems(init, scope);
      if (items) {
        decl.init = items;
        decl.elemInt = items.every((v) => Number.isInteger(v));
      } else {
        decl.initNode = init;
        decl.elemInt = false;
      }
    } else if (kind === 'const' && init) {
      const c = evalConst(init, this.constLookup(scope));
      if (c.ok && c.value !== undefined && (typeof c.value !== 'object' || (c.value && !Array.isArray(c.value)))) {
        decl = new Decl(d.id.name, 'const', d, 'local', code);
        decl.constValue = c.value;
      }
    }
    if (!decl) decl = new Decl(d.id.name, 'var', d, 'local', code);
    code.locals.push(decl);
    return decl;
  }

  bindStmt(node, scope, code) {
    const B = (n, s = scope) => this.bindStmt(n, s, code);
    const E = (n, s = scope) => this.bindExpr(n, s, code);
    switch (node.type) {
      case 'ExpressionStatement':
        if (typeof node.directive === 'string') return;
        return E(node.expression);
      case 'VariableDeclaration':
        for (const d of node.declarations) {
          if (d.id.type !== 'Identifier') throw this.err('destructuring is not supported', d.id);
          const constData =
            node.kind === 'const' && d.init && (d.init.type === 'ObjectExpression' || d.init.type === 'ArrayExpression') &&
            evalConst(d.init, this.constLookup(scope)).ok;
          if (constData) {
            // compile-time data: nothing to bind
          } else if (d.init && !this.isArrayInit(d.init)) E(d.init);
          else if (d.init) this.bindArrayInit(d.init, scope, code);
          let decl;
          if (node.kind === 'var') {
            decl = scope.lookup(d.id.name);
          } else {
            decl = this.makeLocal(d, node.kind, scope, code);
            scope.declare(d.id.name, decl, d.id);
          }
          if (d.init && decl.kind === 'var') this.noteWrite(decl, code, true);
          this.refs.set(d.id, decl);
        }
        return;
      case 'FunctionDeclaration':
        throw this.err('functions must be declared at the top level or directly inside sprite()/stage()', node);
      case 'IfStatement':
        E(node.test);
        B(node.consequent, new Scope(scope, 'block'));
        if (node.alternate) B(node.alternate, new Scope(scope, 'block'));
        return;
      case 'BlockStatement': {
        const s = new Scope(scope, 'block');
        for (const st of node.body) B(st, s);
        return;
      }
      case 'WhileStatement':
      case 'DoWhileStatement':
        E(node.test);
        B(node.body, new Scope(scope, 'block'));
        return;
      case 'ForStatement': {
        const s = new Scope(scope, 'block');
        if (node.init) {
          if (node.init.type === 'VariableDeclaration') B(node.init, s);
          else E(node.init, s);
        }
        if (node.test) E(node.test, s);
        if (node.update) E(node.update, s);
        B(node.body, new Scope(s, 'block'));
        return;
      }
      case 'ForOfStatement': {
        const s = new Scope(scope, 'block');
        E(node.right, s);
        if (node.left.type === 'VariableDeclaration') {
          const d = node.left.declarations[0];
          if (node.left.declarations.length !== 1 || d.id.type !== 'Identifier') throw this.err('for-of needs a single loop variable', node.left);
          let decl;
          if (node.left.kind === 'var') decl = s.lookup(d.id.name);
          else {
            decl = this.makeLocal({ id: d.id, init: null }, 'let', s, code);
            s.declare(d.id.name, decl, d.id);
          }
          this.refs.set(d.id, decl);
          this.noteWrite(decl, code, true);
        } else if (node.left.type === 'Identifier') {
          E(node.left, s);
          const decl = this.refs.get(node.left);
          if (decl instanceof Decl) this.noteWrite(decl, code);
        } else throw this.err('unsupported for-of target', node.left);
        B(node.body, new Scope(s, 'block'));
        return;
      }
      case 'ForInStatement':
        throw this.err('for-in loops are not supported (use a for or for-of loop over a list)', node);
      case 'ReturnStatement':
        if (node.argument) {
          E(node.argument);
          if (code.kind === 'func') code.hasReturnValue = true;
        }
        return;
      case 'BreakStatement':
      case 'ContinueStatement':
        if (node.label) throw this.err('labelled break/continue is not supported', node);
        return;
      case 'SwitchStatement': {
        E(node.discriminant);
        const s = new Scope(scope, 'block');
        for (const c of node.cases) {
          if (c.test) E(c.test, s);
          for (const st of c.consequent) B(st, s);
        }
        return;
      }
      case 'EmptyStatement':
        return;
      default:
        throw this.err(`${node.type} is not supported by scratch.js`, node);
    }
  }

  bindArrayInit(init, scope, code) {
    if (init.type === 'ArrayExpression') {
      for (const el of init.elements) {
        if (!el || el.type === 'SpreadElement') throw this.err('holes and spread are not supported in lists', init);
        this.bindExpr(el, scope, code);
      }
    } else {
      this.bindExpr(init.callee.object.arguments[0], scope, code);
      if (init.arguments[0]) this.bindExpr(init.arguments[0], scope, code);
    }
  }

  resolve(id, scope, code) {
    const decl = scope.lookup(id.name);
    if (decl) {
      this.refs.set(id, decl);
      decl.useCount++;
      return decl;
    }
    if (BUILTINS[id.name] || SPECIAL_FORMS.has(id.name)) {
      this.refs.set(id, id.name);
      return id.name;
    }
    if (EVENT_HANDLERS[id.name]) throw this.err(`${id.name}(...) must be called directly inside sprite()/stage()`, id);
    throw this.err(`'${id.name}' is not defined`, id);
  }

  noteWrite(decl, code, isInit = false) {
    if (!(decl instanceof Decl)) return;
    if (decl.kind === 'const') return;
    if (!isInit) decl.assigned = true;
    else decl.initCount = (decl.initCount || 0) + 1;
    code.writes.add(decl);
  }

  bindExpr(node, scope, code) {
    const E = (n) => this.bindExpr(n, scope, code);
    switch (node.type) {
      case 'Identifier':
        return this.resolve(node, scope, code);
      case 'Literal':
        if (node.regex) throw this.err('regular expressions are not supported', node);
        return;
      case 'TemplateLiteral':
        node.expressions.forEach(E);
        return;
      case 'BinaryExpression':
      case 'LogicalExpression':
        E(node.left);
        E(node.right);
        return;
      case 'UnaryExpression':
        if (node.operator === 'delete') throw this.err('delete is not supported', node);
        E(node.argument);
        return;
      case 'UpdateExpression':
        E(node.argument);
        this.noteAssignTarget(node.argument, code);
        return;
      case 'AssignmentExpression':
        if (node.left.type !== 'Identifier' && node.left.type !== 'MemberExpression') {
          throw this.err('destructuring assignment is not supported', node.left);
        }
        E(node.left);
        E(node.right);
        this.noteAssignTarget(node.left, code);
        return;
      case 'ConditionalExpression':
        E(node.test);
        E(node.consequent);
        E(node.alternate);
        return;
      case 'SequenceExpression':
        node.expressions.forEach(E);
        return;
      case 'MemberExpression':
        E(node.object);
        if (node.computed) E(node.property);
        return;
      case 'CallExpression': {
        if (node.optional) throw this.err('optional calls are not supported', node);
        E(node.callee);
        const callee = node.callee;
        if (callee.type === 'Identifier') {
          const r = this.refs.get(callee);
          if (r instanceof Decl && r.kind === 'func') code.calls.add(r.func);
        }
        if (callee.type === 'MemberExpression' && !callee.computed && callee.object.type === 'Identifier') {
          const r = this.refs.get(callee.object);
          if (r instanceof Decl && r.kind === 'list' && LIST_MUTATORS.has(callee.property.name)) {
            this.noteWrite(r, code);
            if (callee.property.name !== 'fill') code.lengthWrites.add(r);
          }
        }
        for (const a of node.arguments) {
          if (a.type === 'SpreadElement') throw this.err('spread arguments are not supported', a);
          if (a.type === 'ArrowFunctionExpression' || a.type === 'FunctionExpression') this.bindCallback(a, scope, code);
          else E(a);
        }
        return;
      }
      case 'ArrowFunctionExpression':
      case 'FunctionExpression':
        throw this.err('functions can only be passed directly to repeat(), forever() or list.forEach()', node);
      case 'ArrayExpression':
        node.elements.forEach((el) => el && E(el));
        return;
      case 'ObjectExpression':
        throw this.err('object literals are only supported in const declarations and options', node);
      case 'NewExpression':
        node.arguments.forEach(E);
        return;
      case 'ThisExpression':
        throw this.err("'this' is not supported (use me.x, me.y, ...)", node);
      case 'ChainExpression':
        throw this.err('optional chaining is not supported', node);
      default:
        throw this.err(`${node.type} is not supported by scratch.js`, node);
    }
  }

  bindCallback(fn, scope, code) {
    const s = new Scope(scope, 'block');
    for (const p of fn.params) {
      if (p.type !== 'Identifier') throw this.err('callback parameters must be simple names', p);
      const decl = this.makeLocal({ id: p, init: null }, 'let', s, code);
      s.declare(p.name, decl, p);
      this.refs.set(p, decl);
      this.noteWrite(decl, code, true);
    }
    if (fn.body.type === 'BlockStatement') {
      for (const st of fn.body.body) this.bindStmt(st, s, code);
    } else this.bindExpr(fn.body, s, code);
  }

  noteAssignTarget(left, code) {
    if (left.type === 'Identifier') {
      const d = this.refs.get(left);
      if (d instanceof Decl) {
        if (d.kind === 'const') throw this.err(`cannot assign to constant '${d.name}'`, left);
        if (d.kind === 'func') throw this.err(`cannot assign to function '${d.name}'`, left);
        if (d.kind === 'list') code.lengthWrites.add(d);
        this.noteWrite(d, code);
      } else if (typeof d === 'string') {
        throw this.err(`cannot assign to '${d}'`, left);
      }
    } else if (left.type === 'MemberExpression' && left.object.type === 'Identifier') {
      const d = this.refs.get(left.object);
      if (d instanceof Decl && d.kind === 'list') {
        this.noteWrite(d, code);
        if (!left.computed) code.lengthWrites.add(d);
      }
    }
  }

  bindMonitor(m) {
    const [target, opts] = m.node.arguments;
    if (!target || target.type !== 'Identifier') throw this.err('monitor(variable, options): first argument must be a variable or list name', m.node);
    const decl = m.scope.lookup(target.name);
    if (!decl || (decl.kind !== 'var' && decl.kind !== 'list') || decl.level === 'local') {
      throw this.err('monitor() needs a global or sprite-level variable or list', target);
    }
    let options = {};
    if (opts) {
      const c = evalConst(opts, this.constLookup(m.scope));
      if (!c.ok) throw this.err('monitor options must be constant', opts);
      options = c.value;
    }
    m.decl = decl;
    m.options = options;
  }

  // ------------------------------------------------------- call graph
  buildCallGraph() {
    // Tarjan SCC over function codes.
    const funcs = this.allCodes;
    let index = 0;
    const stack = [];
    const idx = new Map();
    const low = new Map();
    const on = new Set();
    let scc = 0;
    const strong = (v) => {
      idx.set(v, index);
      low.set(v, index);
      index++;
      stack.push(v);
      on.add(v);
      for (const w of v.calls) {
        if (!idx.has(w)) {
          strong(w);
          low.set(v, Math.min(low.get(v), low.get(w)));
        } else if (on.has(w)) low.set(v, Math.min(low.get(v), idx.get(w)));
      }
      if (low.get(v) === idx.get(v)) {
        const members = [];
        let w;
        do {
          w = stack.pop();
          on.delete(w);
          w.sccId = scc;
          members.push(w);
        } while (w !== v);
        const recursive = members.length > 1 || v.calls.has(v);
        for (const m of members) m.recursive = recursive;
        scc++;
      }
    };
    for (const f of funcs) if (!idx.has(f)) strong(f);
    // Transitive write summaries.
    for (const f of funcs) {
      f.writesAll = new Set(f.writes);
      f.lengthWritesAll = new Set(f.lengthWrites);
    }
    let changed = true;
    while (changed) {
      changed = false;
      for (const f of funcs) {
        for (const g of f.calls) {
          for (const key of ['writesAll', 'lengthWritesAll']) {
            for (const d of g[key]) {
              if (!f[key].has(d)) {
                f[key].add(d);
                changed = true;
              }
            }
          }
        }
      }
    }
  }

  markInline() {
    for (const f of this.allCodes) {
      if (f.kind !== 'func' || f.recursive || f.directives.has('noinline')) continue;
      const body = f.body ? f.body.body.filter((s) => !(s.type === 'ExpressionStatement' && typeof s.directive === 'string')) : null;
      if (!body || body.length !== 1 || body[0].type !== 'ReturnStatement' || !body[0].argument) continue;
      if (f.params.some((p) => p.assigned)) continue;
      f.inline = true;
      f.inlineExpr = body[0].argument;
    }
    // An inline body is "pure" when it cannot run statements that change state, so
    // arguments may be substituted without first copying them into temporaries.
    const pureMemo = new Map();
    const isPure = (f) => {
      if (pureMemo.has(f)) return pureMemo.get(f);
      pureMemo.set(f, false);
      let pure = true;
      const visit = (n) => {
        if (!pure || !n || typeof n !== 'object') return;
        if (n.type === 'AssignmentExpression' || n.type === 'UpdateExpression') pure = false;
        if (n.type === 'CallExpression') {
          const cal = n.callee;
          const r = cal.type === 'Identifier' ? this.refs.get(cal) : null;
          if (r instanceof Decl && r.kind === 'func') {
            if (!r.func.inline || !isPure(r.func)) pure = false;
          } else if (cal.type === 'MemberExpression' && cal.object.type === 'Identifier') {
            const o = this.refs.get(cal.object);
            if (o instanceof Decl && o.kind === 'list' && LIST_MUTATORS.has(cal.property.name)) pure = false;
            if (o !== 'Math' && !(o instanceof Decl && o.kind === 'list')) pure = false;
          } else if (typeof r === 'string' && BUILTINS[r] && BUILTINS[r].kind === 'stmt') pure = false;
          else if (typeof r === 'string' && ['Math', 'min', 'max'].includes(r)) pure = pure; // eslint-disable-line no-self-assign
        }
        for (const key of Object.keys(n)) {
          if (key === 'loc') continue;
          const v = n[key];
          if (Array.isArray(v)) v.forEach(visit);
          else if (v && typeof v.type === 'string') visit(v);
        }
      };
      visit(f.inlineExpr);
      pureMemo.set(f, pure);
      return pure;
    };
    for (const f of this.allCodes) if (f.inline) f.inlinePure = isPure(f);
  }

  // ------------------------------------------------------ type inference
  inferTypes() {
    for (let iter = 0; iter < 40; iter++) {
      this.typesChanged = false;
      for (const code of this.allCodes) {
        this.inferCode = code;
        if (code.exprBody) this.typeOf(code.exprBody);
        else this.inferStmts(code.body.body);
      }
      if (!this.typesChanged) break;
    }
    const fin = (d) => {
      if (d.type === 'none') d.type = 'num';
      if (d.elemType === 'none') d.elemType = 'any';
    };
    for (const d of this.globalDecls) fin(d);
    for (const t of this.targets) t.decls.forEach(fin);
    for (const c of this.allCodes) {
      c.params.forEach(fin);
      c.locals.forEach(fin);
      if (c.returnType === 'none') c.returnType = c.hasReturnValue ? 'any' : 'str';
    }
  }

  /** Is this expression always a whole number (given what we know about variables so far)? */
  isIntNode(node) {
    if (!node) return false;
    switch (node.type) {
      case 'Literal':
        return Number.isInteger(node.value);
      case 'Identifier': {
        const r = this.refs.get(node);
        if (r instanceof Decl) {
          if (r.kind === 'const') return Number.isInteger(r.constValue);
          if (r.kind === 'var') return r.isInt && r.type !== 'str' && r.type !== 'bool' && r.type !== 'any';
        }
        return false;
      }
      case 'UnaryExpression':
        return node.operator === '-' && this.isIntNode(node.argument);
      case 'UpdateExpression':
        return true;
      case 'BinaryExpression':
        if (['+', '-', '*', '%'].includes(node.operator)) return this.isIntNode(node.left) && this.isIntNode(node.right);
        if (node.operator === '|' || node.operator === '>>' || node.operator === '<<') return true;
        return false;
      case 'ConditionalExpression':
        return this.isIntNode(node.consequent) && this.isIntNode(node.alternate);
      case 'MemberExpression':
        if (!node.computed && node.property.name === 'length') return true;
        if (node.computed && node.object.type === 'Identifier') {
          const r = this.refs.get(node.object);
          return r instanceof Decl && r.kind === 'list' && r.elemInt === true;
        }
        return false;
      case 'CallExpression': {
        const c = node.callee;
        if (c.type === 'MemberExpression' && !c.computed && c.object.type === 'Identifier' && this.refs.get(c.object) === 'Math') {
          if (['floor', 'ceil', 'round', 'trunc', 'sign'].includes(c.property.name)) return true;
          if (['min', 'max', 'abs'].includes(c.property.name)) return node.arguments.every((a) => this.isIntNode(a));
        }
        if (c.type === 'Identifier' && this.refs.get(c) === 'parseInt') return true;
        return false;
      }
      default:
        return false;
    }
  }

  noteElemInt(decl, node) {
    if (!(decl instanceof Decl) || decl.kind !== 'list' || !decl.elemInt) return;
    if (!this.isIntNode(node)) {
      decl.elemInt = false;
      this.typesChanged = true;
    }
  }

  noteInt(decl, node, op = '=') {
    if (!(decl instanceof Decl) || decl.kind !== 'var' || !decl.isInt) return;
    const ok = op === '=' || op === '+=' || op === '-=' || op === '*=' ? this.isIntNode(node) : op === '++';
    if (!ok) {
      decl.isInt = false;
      this.typesChanged = true;
    }
  }

  setType(decl, t, elem = false) {
    if (!(decl instanceof Decl) || !t || t === 'none') return;
    const key = elem ? 'elemType' : 'type';
    const n = joinType(decl[key], t);
    if (n !== decl[key]) {
      decl[key] = n;
      this.typesChanged = true;
    }
  }

  inferStmts(list) {
    for (const st of list) this.inferStmt(st);
  }

  inferStmt(node) {
    const S = (n) => n && this.inferStmt(n);
    switch (node.type) {
      case 'ExpressionStatement':
        if (typeof node.directive !== 'string') this.typeOf(node.expression);
        return;
      case 'VariableDeclaration':
        for (const d of node.declarations) {
          const decl = this.refs.get(d.id);
          if (!d.init) continue;
          if (decl && decl.kind === 'list') {
            if (d.init.type === 'ArrayExpression') {
              for (const el of d.init.elements) {
                this.setType(decl, this.typeOf(el), true);
                this.noteElemInt(decl, el);
              }
            } else if (d.init.arguments[0]) {
              this.setType(decl, this.typeOf(d.init.arguments[0]), true);
              this.noteElemInt(decl, d.init.arguments[0]);
            }
            continue;
          }
          const t = this.typeOf(d.init);
          this.setType(decl, t);
          this.noteInt(decl, d.init);
        }
        return;
      case 'IfStatement':
        this.typeOf(node.test);
        S(node.consequent);
        S(node.alternate);
        return;
      case 'BlockStatement':
        this.inferStmts(node.body);
        return;
      case 'WhileStatement':
      case 'DoWhileStatement':
        this.typeOf(node.test);
        S(node.body);
        return;
      case 'ForStatement':
        if (node.init) {
          if (node.init.type === 'VariableDeclaration') S(node.init);
          else this.typeOf(node.init);
        }
        if (node.test) this.typeOf(node.test);
        if (node.update) this.typeOf(node.update);
        S(node.body);
        return;
      case 'ForOfStatement': {
        const rt = this.iterElemType(node.right);
        const id = node.left.type === 'VariableDeclaration' ? node.left.declarations[0].id : node.left;
        this.setType(this.refs.get(id), rt);
        const lv = this.refs.get(id);
        if (lv instanceof Decl && lv.isInt) {
          lv.isInt = false;
          this.typesChanged = true;
        }
        S(node.body);
        return;
      }
      case 'ReturnStatement':
        if (node.argument) {
          const t = this.typeOf(node.argument);
          const code = this.inferCode;
          if (code.kind === 'func') {
            const n = joinType(code.returnType, t);
            if (n !== code.returnType) {
              code.returnType = n;
              this.typesChanged = true;
            }
          }
        }
        return;
      case 'SwitchStatement':
        this.typeOf(node.discriminant);
        for (const c of node.cases) {
          if (c.test) this.typeOf(c.test);
          this.inferStmts(c.consequent);
        }
        return;
      default:
        return;
    }
  }

  iterElemType(right) {
    if (right.type === 'Identifier') {
      const d = this.refs.get(right);
      if (d instanceof Decl && d.kind === 'list') return d.elemType;
    }
    const t = this.typeOf(right);
    return t === 'str' ? 'str' : 'any';
  }

  declType(d) {
    if (!(d instanceof Decl)) return 'any';
    if (d.kind === 'const') return valueType(d.constValue);
    if (d.kind === 'var') return d.type;
    return 'any';
  }

  typeOf(node) {
    if (!node) return 'none';
    const T = (n) => this.typeOf(n);
    switch (node.type) {
      case 'Literal':
        return node.value === null ? 'str' : valueType(node.value);
      case 'TemplateLiteral':
        node.expressions.forEach(T);
        return 'str';
      case 'Identifier': {
        const r = this.refs.get(node);
        if (r instanceof Decl) return this.declType(r);
        if (r === 'NaN' || r === 'Infinity') return 'num';
        if (r === 'undefined') return 'str';
        return 'any';
      }
      case 'BinaryExpression': {
        const a = T(node.left);
        const b = T(node.right);
        switch (node.operator) {
          case '+':
            if (a === 'str' || b === 'str') return 'str';
            if (a === 'none' || b === 'none') return 'none';
            if ((a === 'num' || a === 'bool') && (b === 'num' || b === 'bool')) return 'num';
            return 'any';
          case '<': case '>': case '<=': case '>=': case '==': case '!=': case '===': case '!==':
            return 'bool';
          default:
            return 'num';
        }
      }
      case 'LogicalExpression':
        return joinType(T(node.left), T(node.right));
      case 'UnaryExpression': {
        T(node.argument);
        if (node.operator === '!') return 'bool';
        if (node.operator === 'typeof' || node.operator === 'void') return 'str';
        return 'num';
      }
      case 'UpdateExpression':
        T(node.argument);
        return 'num';
      case 'AssignmentExpression': {
        const r = T(node.right);
        let t = r;
        if (node.operator !== '=') {
          const l = T(node.left);
          if (node.operator === '+=') t = l === 'str' || r === 'str' ? 'str' : l === 'none' || r === 'none' ? 'none' : 'num';
          else if (['||=', '&&=', '??='].includes(node.operator)) t = joinType(l, r);
          else t = 'num';
        }
        this.assignType(node.left, t);
        if (node.left.type === 'Identifier') this.noteInt(this.refs.get(node.left), node.right, node.operator);
        else if (node.left.type === 'MemberExpression' && node.left.computed && node.left.object.type === 'Identifier') {
          const L = this.refs.get(node.left.object);
          if (node.operator === '=' || node.operator === '+=' || node.operator === '-=' || node.operator === '*=') this.noteElemInt(L, node.right);
          else if (L instanceof Decl && L.elemInt) {
            L.elemInt = false;
            this.typesChanged = true;
          }
        }
        return t;
      }
      case 'ConditionalExpression':
        T(node.test);
        return joinType(T(node.consequent), T(node.alternate));
      case 'SequenceExpression': {
        let t = 'none';
        for (const e of node.expressions) t = T(e);
        return t;
      }
      case 'MemberExpression':
        return this.memberType(node);
      case 'CallExpression':
        return this.callType(node);
      case 'ArrayExpression':
        node.elements.forEach(T);
        return 'any';
      case 'NewExpression':
        return 'any';
      default:
        return 'any';
    }
  }

  assignType(left, t) {
    if (left.type === 'Identifier') {
      const d = this.refs.get(left);
      if (d instanceof Decl && d.kind === 'var') this.setType(d, t);
    } else if (left.type === 'MemberExpression' && left.computed && left.object.type === 'Identifier') {
      const d = this.refs.get(left.object);
      if (d instanceof Decl && d.kind === 'list') this.setType(d, t, true);
    }
  }

  memberType(node) {
    const obj = node.object;
    if (node.computed) this.typeOf(node.property);
    if (obj.type === 'Identifier') {
      const r = this.refs.get(obj);
      if (r instanceof Decl && r.kind === 'list') {
        if (node.computed) return r.elemType;
        if (node.property.name === 'length') return 'num';
        return 'any';
      }
      if (r instanceof Decl && r.kind === 'const') {
        const c = evalConst(node, this.refLookup);
        return c.ok ? valueType(c.value) : 'any';
      }
      if (r === 'Math') return 'num';
      if (r === 'me') {
        const p = node.property.name;
        return p === 'costumeName' || p === 'backdropName' || p === 'name' ? 'str' : 'num';
      }
    }
    const ot = this.typeOf(obj);
    if (!node.computed && node.property.name === 'length') return 'num';
    if (ot === 'str' && node.computed) return 'str';
    return 'any';
  }

  callType(node) {
    const callee = node.callee;
    const argTypes = node.arguments.map((a) =>
      a.type === 'ArrowFunctionExpression' || a.type === 'FunctionExpression' ? 'none' : this.typeOf(a),
    );
    if (callee.type === 'Identifier') {
      const r = this.refs.get(callee);
      if (r instanceof Decl && r.kind === 'func') {
        const f = r.func;
        f.params.forEach((p, i) => {
          if (i < argTypes.length) {
            this.setType(p, argTypes[i]);
            this.noteInt(p, node.arguments[i]);
          }
        });
        return f.returnType;
      }
      if (typeof r === 'string') {
        if (BUILTINS[r]) return BUILTINS[r].type || 'none';
        switch (r) {
          case 'String': case 'join': case 'letterOf': return 'str';
          case 'Boolean': case 'isNaN': return 'bool';
          case 'repeat': case 'forever':
            this.inferCallbacks(node);
            return 'none';
          default: return 'num';
        }
      }
      return 'any';
    }
    if (callee.type === 'MemberExpression' && !callee.computed) {
      const prop = callee.property.name;
      if (callee.object.type === 'Identifier') {
        const r = this.refs.get(callee.object);
        if (r === 'Math') return 'num';
        if (r instanceof Decl && r.kind === 'list') {
          switch (prop) {
            case 'push': case 'unshift':
              argTypes.forEach((t) => this.setType(r, t, true));
              node.arguments.forEach((a) => this.noteElemInt(r, a));
              return 'num';
            case 'splice':
              argTypes.slice(2).forEach((t) => this.setType(r, t, true));
              node.arguments.slice(2).forEach((a) => this.noteElemInt(r, a));
              return 'none';
            case 'fill':
              this.setType(r, argTypes[0], true);
              this.noteElemInt(r, node.arguments[0]);
              return 'none';
            case 'pop': case 'shift': case 'at': return r.elemType;
            case 'includes': return 'bool';
            case 'indexOf': return 'num';
            case 'join': return 'str';
            case 'forEach': {
              const cb = node.arguments[0];
              if (cb && cb.params) {
                if (cb.params[0]) this.setType(this.refs.get(cb.params[0]), r.elemType);
                if (cb.params[1]) this.setType(this.refs.get(cb.params[1]), 'num');
              }
              this.inferCallbacks(node);
              return 'none';
            }
            default: return 'any';
          }
        }
      }
      const ot = this.typeOf(callee.object);
      if (['includes', 'startsWith', 'endsWith'].includes(prop)) return 'bool';
      if (['indexOf'].includes(prop)) return 'num';
      if (['charAt', 'toString', 'toFixed'].includes(prop)) return 'str';
      return ot === 'str' ? 'str' : 'any';
    }
    return 'any';
  }

  inferCallbacks(node) {
    for (const a of node.arguments) {
      if (a.type !== 'ArrowFunctionExpression' && a.type !== 'FunctionExpression') continue;
      if (a.body.type === 'BlockStatement') this.inferStmts(a.body.body);
      else this.typeOf(a.body);
    }
  }
}

export const LIST_MUTATORS = new Set(['push', 'pop', 'shift', 'unshift', 'splice', 'fill', 'length']);
