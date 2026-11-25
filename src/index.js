// scratch.js public API: compile a JavaScript program into a Scratch 3 project (.sb3).
import fs from 'node:fs';
import path from 'node:path';
import { Compiler, CompileError } from './compiler.js';
import { TargetLowering } from './lower.js';
import { IdGen, TargetEmitter } from './emit.js';
import { loadCostume, loadSound, emptyCostume } from './assets.js';
import { createZip } from './zip.js';

export { CompileError };

const MENU_DEFAULTS = {
  motion_goto_menu: '_random_',
  motion_glideto_menu: '_random_',
  motion_pointtowards_menu: '_mouse_',
  sensing_touchingobjectmenu: '_mouse_',
  sensing_distancetomenu: '_mouse_',
  sensing_keyoptions: 'space',
  sensing_of_object_menu: '_stage_',
  control_create_clone_of_menu: '_myself_',
  pen_menu_colorParam: 'color',
};

class ProjectBuilder {
  constructor(compiler, baseDir) {
    this.compiler = compiler;
    this.baseDir = baseDir;
    this.ids = new IdGen();
    this.globalVarNames = new Set();
    this.globalListNames = new Set();
    this.globalVars = new Map();
    this.globalUsers = new Map(); // global decl -> Set of lowerings that read or write it
    this.broadcasts = new Map();
    this.lowerings = [];
    this.files = new Map();
  }

  anySpriteHas(name, isList) {
    return this.lowerings.some((tl) => !tl.target.isStage && (isList ? tl.listNames : tl.names).has(name));
  }

  globalVar(decl, user) {
    const v = this.globalVars.get(decl);
    if (!v) throw new CompileError(`internal: no global for '${decl.name}'`, decl.node);
    if (user) {
      let set = this.globalUsers.get(decl);
      if (!set) this.globalUsers.set(decl, (set = new Set()));
      set.add(user);
    }
    return v;
  }

  /**
   * A top-level variable or list that only one sprite uses is stored in that sprite instead of the
   * stage: Scratch looks up a sprite's own variables first, so every access gets cheaper.
   */
  localizeGlobals() {
    // Clones get their own copy of a sprite's variables, so with clones around a global must stay global.
    const usesClones = (node, seen = new Set()) => {
      if (!node || typeof node !== 'object' || seen.has(node)) return false;
      seen.add(node);
      if (node.op === 'control_create_clone_of' || node.op === 'control_start_as_clone') return true;
      return Object.values(node).some((child) => usesClones(child, seen));
    };
    if (this.lowerings.some((tl) => usesClones([tl.scripts, tl.procDefs]))) return;
    const stageTl = this.lowerings.find((tl) => tl.target.isStage);
    const monitored = new Set(this.compiler.monitorCalls.map((m) => m.decl));
    for (const [decl, v] of this.globalVars) {
      const users = this.globalUsers.get(decl);
      if (!users || users.size !== 1 || monitored.has(decl)) continue;
      const [tl] = users;
      if (tl.target.isStage) continue;
      const from = v.isList ? stageTl.lists : stageTl.vars;
      const i = from.indexOf(v);
      if (i < 0) continue;
      from.splice(i, 1);
      (v.isList ? tl.lists : tl.vars).push(v);
    }
  }

  broadcast(name) {
    let b = this.broadcasts.get(name);
    if (!b) {
      b = { name, id: this.ids.next() };
      this.broadcasts.set(name, b);
    }
    return b;
  }

  loadAssets(target) {
    const o = target.options || {};
    const list = target.isStage ? o.backdrops || o.costumes || [] : o.costumes || [];
    const costumes = [];
    const names = new Set();
    const uniq = (name) => {
      let n = name;
      let i = 2;
      while (names.has(n)) n = `${name}${i++}`;
      names.add(n);
      return n;
    };
    list.forEach((spec, i) => {
      let c;
      try {
        c = loadCostume(spec, this.baseDir, `${target.isStage ? 'backdrop' : 'costume'}${i + 1}`);
      } catch (e) {
        throw new CompileError(`${target.name}: ${e.message}`, target.node);
      }
      c.json.name = uniq(c.json.name);
      costumes.push(c.json);
      this.files.set(c.json.md5ext, c.data);
    });
    if (!costumes.length) {
      const c = emptyCostume(target.isStage ? 'backdrop1' : 'costume1');
      costumes.push(c.json);
      this.files.set(c.json.md5ext, c.data);
    }
    const sounds = [];
    const soundNames = new Set();
    (o.sounds || []).forEach((spec, i) => {
      let s;
      try {
        s = loadSound(spec, this.baseDir, `sound${i + 1}`);
      } catch (e) {
        throw new CompileError(`${target.name}: ${e.message}`, target.node);
      }
      let n = s.json.name;
      let k = 2;
      while (soundNames.has(n)) n = `${s.json.name}${k++}`;
      s.json.name = n;
      soundNames.add(n);
      sounds.push(s.json);
      this.files.set(s.json.md5ext, s.data);
    });
    target.costumeJson = costumes;
    target.soundJson = sounds;
    target.costumeNames = costumes.map((c) => c.name);
    target.soundNames = sounds.map((s) => s.name);
  }

  menuDefault(target, slot) {
    switch (slot.menu) {
      case 'looks_costume':
        return target.costumeNames[0];
      case 'looks_backdrops':
        return this.compiler.stage.costumeNames[0];
      case 'sound_sounds_menu':
        return target.soundNames[0] || '';
      default:
        return MENU_DEFAULTS[slot.menu] ?? '';
    }
  }

  build() {
    const c = this.compiler;
    for (const t of c.targets) this.loadAssets(t);

    // Lower every target; the stage goes first so its (global) names are reserved early.
    for (const t of c.targets) {
      const tl = new TargetLowering(this, t);
      this.lowerings.push(tl);
      if (t.isStage) {
        for (const d of c.globalDecls) {
          if (d.kind === 'const') continue;
          const v = tl.newVar(d.name, d.kind === 'list', d.kind === 'list' ? d.init || [] : d.init);
          this.globalVars.set(d, v);
        }
      }
    }
    for (const tl of this.lowerings) tl.run();
    this.localizeGlobals();

    // Emit blocks.
    const extensions = new Set();
    const targetsJson = [];
    let layer = 1;
    for (const tl of this.lowerings) {
      const t = tl.target;
      const em = new TargetEmitter(this.ids, {
        menuDefault: (slot) => this.menuDefault(t, slot),
        defaultBroadcast: () => this.broadcast(this.broadcasts.size ? [...this.broadcasts.keys()][0] : 'message1'),
      });
      for (const s of tl.scripts) em.emitScript(s.hat, s.body, s.comment);
      for (const d of tl.procDefs) em.emitProcedure(d.proc, d.body);
      em.extensions.forEach((e) => extensions.add(e));
      const o = t.options || {};
      const json = {
        isStage: t.isStage,
        name: t.name,
        variables: {},
        lists: {},
        broadcasts: {},
        blocks: em.blocks,
        comments: em.comments,
        currentCostume: this.currentCostume(t),
        costumes: t.costumeJson,
        sounds: t.soundJson,
        volume: o.volume ?? 100,
        layerOrder: t.isStage ? 0 : layer++,
      };
      for (const v of tl.vars) json.variables[v.id] = [v.name, v.value];
      for (const l of tl.lists) json.lists[l.id] = [l.name, l.value];
      if (t.isStage) {
        Object.assign(json, { tempo: o.tempo ?? 60, videoTransparency: 50, videoState: 'on', textToSpeechLanguage: null });
      } else {
        Object.assign(json, {
          visible: o.visible ?? true,
          x: o.x ?? 0,
          y: o.y ?? 0,
          size: o.size ?? 100,
          direction: o.direction ?? 90,
          draggable: o.draggable ?? false,
          rotationStyle: o.rotationStyle ?? 'all around',
        });
      }
      targetsJson.push(json);
    }
    const stageJson = targetsJson[0];
    for (const b of this.broadcasts.values()) stageJson.broadcasts[b.id] = b.name;

    const project = {
      targets: targetsJson,
      monitors: this.monitors(),
      extensions: [...extensions],
      meta: { semver: '3.0.0', vm: '0.2.0', agent: 'scratch.js' },
    };
    return project;
  }

  currentCostume(t) {
    const want = (t.options || {}).costume ?? (t.options || {}).backdrop;
    if (want === undefined) return 0;
    if (typeof want === 'number') return Math.max(0, Math.min(t.costumeNames.length - 1, want));
    const i = t.costumeNames.indexOf(String(want));
    if (i < 0) throw new CompileError(`${t.name}: no costume named "${want}"`, t.node);
    return i;
  }

  monitors() {
    const out = [];
    let y = 5;
    for (const m of this.compiler.monitorCalls) {
      const d = m.decl;
      const o = m.options || {};
      let v;
      let spriteName = null;
      if (d.level === 'global') v = this.globalVar(d);
      else {
        const tl = this.lowerings.find((x) => x.target === d.owner);
        v = tl.declVars.get(d);
        if (!d.owner.isStage) spriteName = d.owner.name;
      }
      const base = { id: v.id, spriteName, x: o.x ?? 5, y: o.y ?? y, visible: o.visible ?? true };
      if (d.kind === 'list') {
        out.push({
          ...base,
          mode: 'list',
          opcode: 'data_listcontents',
          params: { LIST: v.name },
          value: v.value,
          width: o.width ?? 0,
          height: o.height ?? 0,
        });
        y += (o.height ?? 200) + 10;
      } else {
        out.push({
          ...base,
          mode: o.mode ?? 'default',
          opcode: 'data_variable',
          params: { VARIABLE: v.name },
          value: v.value,
          width: o.width ?? 0,
          height: o.height ?? 0,
          sliderMin: o.min ?? 0,
          sliderMax: o.max ?? 100,
          isDiscrete: o.discrete ?? true,
        });
        y += 30;
      }
    }
    return out;
  }
}

/**
 * Compile source code into a Scratch project.
 * @returns {{ project: object, files: Map<string, Buffer>, warnings: object[], sb3: () => Buffer }}
 */
export function compile(source, opts = {}) {
  const filename = path.resolve(opts.filename || 'main.js');
  const c = new Compiler(opts);
  c.addModule(filename, source);
  c.collect();
  c.analyze();
  c.inferTypes();
  const pb = new ProjectBuilder(c, opts.baseDir || path.dirname(filename));
  const project = pb.build();
  const files = pb.files;
  return {
    project,
    files,
    warnings: c.warnings,
    compiler: c,
    sb3() {
      const entries = [{ name: 'project.json', data: JSON.stringify(project) }];
      for (const [name, data] of files) entries.push({ name, data });
      return createZip(entries);
    },
  };
}

export function compileFile(file, opts = {}) {
  const source = fs.readFileSync(file, 'utf8');
  return compile(source, { ...opts, filename: file });
}

/** Human-readable error with a code frame. */
export function formatError(e, compiler) {
  if (!(e instanceof CompileError) || !e.loc) return String(e && e.stack ? e.stack : e);
  const file = e.loc.source || 'input';
  const { line, column } = e.loc.start;
  let frame = '';
  const src = compiler && compiler.sourceOf ? compiler.sourceOf(file) : fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (src) {
    const lines = src.split('\n');
    const from = Math.max(0, line - 3);
    for (let i = from; i < Math.min(lines.length, line + 1); i++) {
      frame += `${String(i + 1).padStart(5)} | ${lines[i]}\n`;
      if (i === line - 1) frame += `${' '.repeat(5)} | ${' '.repeat(column)}^\n`;
    }
  }
  return `${path.relative(process.cwd(), file)}:${line}:${column + 1}: error: ${e.message}\n${frame}`;
}
