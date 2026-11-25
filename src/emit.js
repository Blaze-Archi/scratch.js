// IR -> sb3 JSON blocks (the compact serialization scratch-vm's sb3.js reads).
import { PRIMITIVE, specOf } from './blockspec.js';
import { litText, isCapStmt, trueBlock } from './ir.js';

// Same alphabet as Scratch's own uid() (minus characters that need escaping in XML).
const ID_SOUP = '!#$%()*+,-./:;=?@[]^_`{|}~ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

/**
 * Deterministic, collision-proof ids. They look like Scratch's random 20-character ids:
 * short sequential ids ("a", "of", ...) collide with the fixed ids scratch-gui gives its
 * palette blocks (e.g. the "of" sensing block) and crash the editor's flyout.
 */
export class IdGen {
  constructor(seed = 0x5eed) {
    this.state = seed >>> 0 || 1;
    this.used = new Set();
  }
  rand() {
    // xorshift32
    let x = this.state;
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    this.state = x;
    return x;
  }
  next() {
    for (;;) {
      let s = '';
      for (let i = 0; i < 16; i++) s += ID_SOUP[this.rand() % ID_SOUP.length];
      if (!this.used.has(s)) {
        this.used.add(s);
        return s;
      }
    }
  }
}

const NUMERIC_SLOTS = new Set(['num', 'posnum', 'whole', 'int', 'angle']);

function looksNumeric(v) {
  if (typeof v === 'number') return true;
  if (typeof v !== 'string' || v.trim() === '') return false;
  return !Number.isNaN(Number(v));
}

function toHexColor(n) {
  const v = Math.max(0, Math.round(n)) & 0xffffff;
  return '#' + v.toString(16).padStart(6, '0');
}

// Rough block heights in workspace units, only used to keep scripts from overlapping.
function stackHeight(stmts) {
  let h = 0;
  for (const s of stmts) h += stmtHeight(s);
  return h;
}
function stmtHeight(s) {
  if (s.k === 'call') return 56;
  if (s.k === 'lazy') return stackHeight(s.expand());
  let h = 56;
  for (const v of Object.values(s.inputs || {})) {
    if (v && v.k === 'stack') h += Math.max(24, stackHeight(v.body)) + 40;
  }
  return h;
}

export class TargetEmitter {
  /**
   * @param {IdGen} ids
   * @param {object} ctx { defaultBroadcast(): Broadcast, menuDefault(slot) }
   */
  constructor(ids, ctx) {
    this.ids = ids;
    this.ctx = ctx;
    this.blocks = {};
    this.comments = {};
    this.extensions = new Set();
    this.cursorY = 0;
  }

  _block(opcode, parent, extra = {}) {
    const id = this.ids.next();
    const prefix = opcode.slice(0, opcode.indexOf('_'));
    if (prefix === 'pen') this.extensions.add('pen');
    this.blocks[id] = {
      opcode,
      next: null,
      parent,
      inputs: {},
      fields: {},
      shadow: false,
      topLevel: false,
      ...extra,
    };
    return id;
  }

  _place(height, width = 0) {
    const y = this.cursorY;
    this.cursorY += height + 64;
    return { x: 0, y };
  }

  _attachComment(blockId, text, x, y) {
    if (!text) return;
    const id = `${blockId}_comment`;
    this.comments[id] = {
      blockId,
      x: x + 520,
      y,
      width: 320,
      height: Math.min(400, 40 + 18 * text.split('\n').length),
      minimized: false,
      text: text.slice(0, 8000),
    };
    this.blocks[blockId].comment = id;
  }

  /** A hat block followed by a script body. */
  emitScript(hat, body, comment) {
    const pos = this._place(80 + stackHeight(body));
    const id = this._block(hat.op, null, { topLevel: true, x: pos.x, y: pos.y });
    this._fill(id, hat);
    const first = this.emitStack(body, id);
    this.blocks[id].next = first;
    this._attachComment(id, comment, pos.x, pos.y);
    return id;
  }

  /** define <proc> ... */
  emitProcedure(proc, body) {
    const pos = this._place(96 + stackHeight(body));
    const defId = this._block('procedures_definition', null, { topLevel: true, x: pos.x, y: pos.y });
    const protoId = this._block('procedures_prototype', defId, { shadow: true });
    this.blocks[defId].inputs.custom_block = [1, protoId];
    const proto = this.blocks[protoId];
    proc.params.forEach((p) => {
      const rid = this._block(p.bool ? 'argument_reporter_boolean' : 'argument_reporter_string_number', protoId, {
        shadow: true,
      });
      this.blocks[rid].fields.VALUE = [p.name, null];
      proto.inputs[p.id] = [1, rid];
    });
    proto.mutation = {
      tagName: 'mutation',
      children: [],
      proccode: proc.proccode,
      argumentids: JSON.stringify(proc.params.map((p) => p.id)),
      argumentnames: JSON.stringify(proc.params.map((p) => p.name)),
      argumentdefaults: JSON.stringify(proc.params.map((p) => (p.bool ? 'false' : ''))),
      warp: proc.warp ? 'true' : 'false',
    };
    this.blocks[defId].next = this.emitStack(body, defId);
    this._attachComment(defId, proc.comment, pos.x, pos.y);
    return defId;
  }

  emitStack(stmts, parent) {
    let first = null;
    let prev = null;
    stmts = stmts.flatMap((s) => (s.k === 'lazy' ? s.expand() : [s]));
    for (const s of stmts) {
      const id = this.emitStmt(s, prev ?? parent);
      if (prev) this.blocks[prev].next = id;
      else first = id;
      prev = id;
      if (isCapStmt(s)) break; // nothing may follow a cap block
    }
    return first;
  }

  emitStmt(s, parent) {
    if (s.k === 'call') return this._emitCall(s, parent);
    const id = this._block(s.op, parent);
    this._fill(id, s);
    return id;
  }

  _fill(id, node) {
    const b = this.blocks[id];
    const spec = specOf(node.op);
    for (const [name, value] of Object.entries(node.inputs || {})) {
      const slot = spec.inputs[name];
      if (slot === undefined) throw new Error(`internal: ${node.op} has no input ${name}`);
      if (slot === 'stack') {
        const first = this.emitStack(value.body, id);
        if (first) b.inputs[name] = [2, first];
        continue;
      }
      const input = this.emitInput(slot, value, id);
      if (input) b.inputs[name] = input;
    }
    for (const [name, value] of Object.entries(node.fields || {})) {
      b.fields[name] = this._field(value);
    }
    if (node.op === 'control_stop') {
      const opt = node.fields.STOP_OPTION;
      b.mutation = {
        tagName: 'mutation',
        children: [],
        hasnext: opt === 'all' || opt === 'this script' ? 'false' : 'true',
      };
    }
    if (node.mutation) b.mutation = node.mutation;
  }

  _field(value) {
    if (value && typeof value === 'object') {
      // ScratchVar / Broadcast
      return [value.name, value.id];
    }
    return [String(value), null];
  }

  _emitCall(s, parent) {
    const proc = s.proc;
    const id = this._block('procedures_call', parent);
    const b = this.blocks[id];
    proc.params.forEach((p, i) => {
      const arg = s.args[i];
      const input = this.emitInput(p.bool ? 'bool' : 'text', arg, id);
      if (input) b.inputs[p.id] = input;
    });
    b.mutation = {
      tagName: 'mutation',
      children: [],
      proccode: proc.proccode,
      argumentids: JSON.stringify(proc.params.map((p) => p.id)),
      warp: proc.warp ? 'true' : 'false',
    };
    return id;
  }

  emitInput(slot, e, parent) {
    if (e == null) return null;
    if (slot === 'bool') {
      if (e.k === 'empty' || (e.k === 'lit' && !e.v)) return null;
      if (e.k === 'lit' && e.v) e = trueBlock();
      if (!e.bool) throw new Error(`internal: non-boolean ${e.k}:${e.op || ''} in a boolean slot`);
      return [2, this.emitReporter(e, parent)];
    }
    if (typeof slot === 'object' && slot.menu) {
      if (e.k === 'menu') return [1, this._menu(slot, e.v, parent)];
      const top = this._reporterOrPrim(e, parent, 'text');
      return [3, top, this._menu(slot, this.ctx.menuDefault(slot), parent)];
    }
    if (slot === 'broadcast') {
      if (e.k === 'bcast') return [1, [PRIMITIVE.broadcast, e.v.name, e.v.id]];
      const d = this.ctx.defaultBroadcast();
      return [3, this._reporterOrPrim(e, parent, 'text'), [PRIMITIVE.broadcast, d.name, d.id]];
    }
    if (e.k === 'lit') {
      let v = e.v;
      if (slot === 'color') {
        if (typeof v === 'number') {
          if (v > 0xffffff || v < 0) {
            // ARGB colours cannot live in a colour picker; keep the number as a reporter.
            const r = this.emitReporter({ k: 'block', op: 'operator_round', inputs: { NUM: e }, fields: {} }, parent);
            return [3, r, [PRIMITIVE.color, '#000000']];
          }
          v = toHexColor(v);
        }
        return [1, [PRIMITIVE.color, String(v)]];
      }
      let prim = PRIMITIVE[slot];
      if (NUMERIC_SLOTS.has(slot) && !looksNumeric(v)) prim = PRIMITIVE.text;
      return [1, [prim, litText(v)]];
    }
    const prim = PRIMITIVE[slot];
    const empty = slot === 'color' ? '#000000' : '';
    if (e.k === 'var') return [3, [12, e.v.name, e.v.id], [prim, empty]];
    return [3, this.emitReporter(e, parent), [prim, empty]];
  }

  _reporterOrPrim(e, parent, slotKind) {
    if (e.k === 'var') return [12, e.v.name, e.v.id];
    if (e.k === 'lit') {
      // A literal on top of a menu: wrap it so it shows as a real reporter.
      return this.emitReporter({ k: 'block', op: 'operator_join', inputs: { STRING1: e, STRING2: { k: 'lit', v: '' } }, fields: {} }, parent);
    }
    return this.emitReporter(e, parent);
  }

  _menu(slot, value, parent) {
    const id = this._block(slot.menu, parent, { shadow: true });
    this.blocks[id].fields[slot.field] = [String(value), null];
    return id;
  }

  emitReporter(e, parent) {
    if (e.k === 'arg') {
      const id = this._block(e.bool ? 'argument_reporter_boolean' : 'argument_reporter_string_number', parent);
      this.blocks[id].fields.VALUE = [e.name, null];
      return id;
    }
    if (e.k === 'var') {
      // Only reachable for a variable on top of a menu; inputs normally inline [12, ...].
      const id = this._block('data_variable', parent);
      this.blocks[id].fields.VARIABLE = [e.v.name, e.v.id];
      return id;
    }
    if (e.k !== 'block') throw new Error(`internal: cannot emit ${e.k} as a reporter`);
    const id = this._block(e.op, parent);
    this._fill(id, e);
    return id;
  }
}
