// The scratch.js runtime API: plain function calls that map onto Scratch blocks.
// Each entry lowers a call into IR; `ctx` is the lowering context from compiler.js.
import { stmt, block, lit, menuVal, EMPTY } from './ir.js';

// ----------------------------------------------------------- name normalisers

const KEY_ALIASES = {
  ' ': 'space', space: 'space', spacebar: 'space',
  arrowup: 'up arrow', up: 'up arrow', 'up arrow': 'up arrow',
  arrowdown: 'down arrow', down: 'down arrow', 'down arrow': 'down arrow',
  arrowleft: 'left arrow', left: 'left arrow', 'left arrow': 'left arrow',
  arrowright: 'right arrow', right: 'right arrow', 'right arrow': 'right arrow',
  any: 'any', enter: 'enter', return: 'enter',
};

export function normalizeKey(k, ctx, node) {
  const s = String(k);
  const lower = s.toLowerCase();
  if (KEY_ALIASES[lower]) return KEY_ALIASES[lower];
  if (/^[a-z0-9]$/i.test(s)) return lower;
  if (s.length === 1) return s;
  throw ctx.err(`unknown key "${s}" (use "space", "up arrow", "a", "1", ...)`, node);
}

const EFFECTS = ['color', 'fisheye', 'whirl', 'pixelate', 'mosaic', 'brightness', 'ghost'];
const SOUND_EFFECTS = ['pitch', 'pan'];
const COLOR_PARAMS = ['color', 'saturation', 'brightness', 'transparency'];
const ROTATION_STYLES = {
  'all around': 'all around', 'all-around': 'all around', all: 'all around',
  'left-right': 'left-right', 'left right': 'left-right',
  "don't rotate": "don't rotate", 'dont rotate': "don't rotate", none: "don't rotate",
};
const CURRENT_UNITS = ['year', 'month', 'date', 'dayofweek', 'hour', 'minute', 'second'];
const OF_PROPS = {
  x: 'x position', 'x position': 'x position', y: 'y position', 'y position': 'y position',
  direction: 'direction', costume: 'costume #', 'costume #': 'costume #', costumename: 'costume name',
  'costume name': 'costume name', size: 'size', volume: 'volume', backdrop: 'backdrop #',
  'backdrop #': 'backdrop #', backdropname: 'backdrop name', 'backdrop name': 'backdrop name',
};

function pick(table, value, what, ctx, node) {
  const v = String(value).toLowerCase();
  if (Array.isArray(table)) {
    if (table.includes(v)) return v;
  } else if (table[v]) return table[v];
  const opts = Array.isArray(table) ? table : Object.keys(table);
  throw ctx.err(`unknown ${what} "${value}" (expected one of: ${opts.join(', ')})`, node);
}

// Menu values that refer to sprites or special targets.
function targetMenu(specials) {
  return (ctx, value, node) => {
    const v = String(value);
    const key = v.toLowerCase().replace(/^_|_$/g, '');
    if (specials[key]) return specials[key];
    ctx.checkSpriteName(v, node);
    return v;
  };
}
const MENU_KINDS = {
  goto: targetMenu({ mouse: '_mouse_', 'mouse-pointer': '_mouse_', random: '_random_' }),
  towards: targetMenu({ mouse: '_mouse_', 'mouse-pointer': '_mouse_', random: '_random_' }),
  touching: targetMenu({ mouse: '_mouse_', 'mouse-pointer': '_mouse_', edge: '_edge_' }),
  distance: targetMenu({ mouse: '_mouse_', 'mouse-pointer': '_mouse_' }),
  clone: targetMenu({ myself: '_myself_' }),
  object: targetMenu({ stage: '_stage_' }),
  costume: (ctx, value, node) => ctx.checkCostume(String(value), node),
  backdrop: (ctx, value, node) => {
    const special = { next: 'next backdrop', previous: 'previous backdrop', random: 'random backdrop' };
    const v = String(value);
    if (special[v.toLowerCase()]) return special[v.toLowerCase()];
    if (['next backdrop', 'previous backdrop', 'random backdrop'].includes(v)) return v;
    return ctx.checkBackdrop(v, node);
  },
  sound: (ctx, value, node) => ctx.checkSound(String(value), node),
  key: (ctx, value, node) => normalizeKey(value, ctx, node),
  colorParam: (ctx, value, node) => pick(COLOR_PARAMS, value, 'pen color parameter', ctx, node),
};

// ------------------------------------------------------------- arg builders
// spec entries:
//   'NAME'                    value input
//   { input, menu: kind }     dropdown input (constant -> menu value, otherwise a reporter on top)
//   { field, map }            constant field
//   { input, bool: true }     boolean input (hexagonal)

function buildArgs(ctx, specs, args, out, node, defaults = []) {
  const inputs = {};
  const fields = {};
  specs.forEach((spec, i) => {
    let argNode = args[i];
    if (!argNode) {
      if (defaults[i] === undefined) throw ctx.err(`missing argument ${i + 1}`, node);
    }
    if (typeof spec === 'string') {
      inputs[spec] = argNode ? ctx.val(argNode, out) : lit(defaults[i]);
    } else if (spec.menu) {
      const kind = MENU_KINDS[spec.menu];
      const c = argNode ? ctx.constValue(argNode) : { ok: true, value: defaults[i] };
      if (c.ok && (typeof c.value === 'string' || spec.menu === 'key')) {
        inputs[spec.input] = menuVal(kind(ctx, c.value, argNode || node));
      } else {
        if (spec.menu === 'key' || spec.menu === 'colorParam') {
          // Scratch accepts reporters here too.
          inputs[spec.input] = ctx.val(argNode, out);
        } else {
          let v = ctx.val(argNode, out);
          if (v.k === 'lit' && typeof v.v === 'number') v = block('operator_round', { NUM: v });
          inputs[spec.input] = v;
        }
      }
    } else if (spec.field) {
      const c = argNode ? ctx.constValue(argNode) : { ok: true, value: defaults[i] };
      if (!c.ok) throw ctx.err(`argument ${i + 1} must be a constant`, argNode);
      fields[spec.field] = spec.map(ctx, c.value, argNode || node);
    } else if (spec.bool) {
      inputs[spec.input] = argNode ? ctx.cond(argNode, out) : EMPTY;
    }
  });
  return { inputs, fields };
}

function S(op, specs = [], opts = {}) {
  return {
    kind: 'stmt',
    spriteOnly: opts.spriteOnly,
    lower(ctx, args, out, node) {
      const { inputs, fields } = buildArgs(ctx, specs, args, out, node, opts.defaults);
      out.push(stmt(op, inputs, fields));
    },
  };
}

function R(op, specs = [], type, opts = {}) {
  return {
    kind: 'expr',
    type,
    spriteOnly: opts.spriteOnly,
    lower(ctx, args, out, node) {
      const { inputs, fields } = buildArgs(ctx, specs, args, out, node, opts.defaults);
      const b = block(op, inputs, fields);
      if (type) b.t = type;
      return b;
    },
  };
}

const field = (name, map) => ({ field: name, map });
const menuIn = (input, kind) => ({ input, menu: kind });

const mapList = (list, what) => (ctx, v, node) => pick(list, v, what, ctx, node);
const mapUpper = (list, what) => (ctx, v, node) => pick(list, v, what, ctx, node).toUpperCase();

const SPRITE = { spriteOnly: true };

export const BUILTINS = {
  // ------------------------------------------------------------------ motion
  move: S('motion_movesteps', ['STEPS'], SPRITE),
  moveSteps: S('motion_movesteps', ['STEPS'], SPRITE),
  turnRight: S('motion_turnright', ['DEGREES'], SPRITE),
  turnLeft: S('motion_turnleft', ['DEGREES'], SPRITE),
  goTo: S('motion_goto', [menuIn('TO', 'goto')], SPRITE),
  goToXY: S('motion_gotoxy', ['X', 'Y'], SPRITE),
  glideTo: S('motion_glideto', ['SECS', menuIn('TO', 'goto')], SPRITE),
  glideToXY: S('motion_glidesecstoxy', ['SECS', 'X', 'Y'], SPRITE),
  pointInDirection: S('motion_pointindirection', ['DIRECTION'], SPRITE),
  pointTowards: S('motion_pointtowards', [menuIn('TOWARDS', 'towards')], SPRITE),
  changeX: S('motion_changexby', ['DX'], SPRITE),
  changeXBy: S('motion_changexby', ['DX'], SPRITE),
  setX: S('motion_setx', ['X'], SPRITE),
  changeY: S('motion_changeyby', ['DY'], SPRITE),
  changeYBy: S('motion_changeyby', ['DY'], SPRITE),
  setY: S('motion_sety', ['Y'], SPRITE),
  ifOnEdgeBounce: S('motion_ifonedgebounce', [], SPRITE),
  setRotationStyle: S('motion_setrotationstyle', [field('STYLE', mapList(ROTATION_STYLES, 'rotation style'))], SPRITE),
  xPosition: R('motion_xposition', [], 'num', SPRITE),
  yPosition: R('motion_yposition', [], 'num', SPRITE),
  direction: R('motion_direction', [], 'num', SPRITE),

  // ------------------------------------------------------------------- looks
  say: {
    kind: 'stmt',
    spriteOnly: true,
    lower(ctx, args, out, node) {
      if (args.length >= 2) return S('looks_sayforsecs', ['MESSAGE', 'SECS']).lower(ctx, args, out, node);
      return S('looks_say', ['MESSAGE'], { defaults: [''] }).lower(ctx, args, out, node);
    },
  },
  think: {
    kind: 'stmt',
    spriteOnly: true,
    lower(ctx, args, out, node) {
      if (args.length >= 2) return S('looks_thinkforsecs', ['MESSAGE', 'SECS']).lower(ctx, args, out, node);
      return S('looks_think', ['MESSAGE'], { defaults: [''] }).lower(ctx, args, out, node);
    },
  },
  switchCostume: S('looks_switchcostumeto', [menuIn('COSTUME', 'costume')], SPRITE),
  switchCostumeTo: S('looks_switchcostumeto', [menuIn('COSTUME', 'costume')], SPRITE),
  nextCostume: S('looks_nextcostume', [], SPRITE),
  switchBackdrop: S('looks_switchbackdropto', [menuIn('BACKDROP', 'backdrop')]),
  switchBackdropTo: S('looks_switchbackdropto', [menuIn('BACKDROP', 'backdrop')]),
  switchBackdropAndWait: S('looks_switchbackdroptoandwait', [menuIn('BACKDROP', 'backdrop')]),
  nextBackdrop: S('looks_nextbackdrop'),
  changeSize: S('looks_changesizeby', ['CHANGE'], SPRITE),
  changeSizeBy: S('looks_changesizeby', ['CHANGE'], SPRITE),
  setSize: S('looks_setsizeto', ['SIZE'], SPRITE),
  setSizeTo: S('looks_setsizeto', ['SIZE'], SPRITE),
  changeEffect: S('looks_changeeffectby', [field('EFFECT', mapUpper(EFFECTS, 'effect')), 'CHANGE']),
  setEffect: S('looks_seteffectto', [field('EFFECT', mapUpper(EFFECTS, 'effect')), 'VALUE']),
  clearEffects: S('looks_cleargraphiceffects'),
  clearGraphicEffects: S('looks_cleargraphiceffects'),
  show: S('looks_show', [], SPRITE),
  hide: S('looks_hide', [], SPRITE),
  goToFront: {
    kind: 'stmt',
    spriteOnly: true,
    lower: (ctx, args, out) => out.push(stmt('looks_gotofrontback', {}, { FRONT_BACK: 'front' })),
  },
  goToBack: {
    kind: 'stmt',
    spriteOnly: true,
    lower: (ctx, args, out) => out.push(stmt('looks_gotofrontback', {}, { FRONT_BACK: 'back' })),
  },
  goForwardLayers: {
    kind: 'stmt',
    spriteOnly: true,
    lower: (ctx, args, out, node) =>
      out.push(stmt('looks_goforwardbackwardlayers', { NUM: args[0] ? ctx.val(args[0], out) : lit(1) }, { FORWARD_BACKWARD: 'forward' })),
  },
  goBackwardLayers: {
    kind: 'stmt',
    spriteOnly: true,
    lower: (ctx, args, out, node) =>
      out.push(stmt('looks_goforwardbackwardlayers', { NUM: args[0] ? ctx.val(args[0], out) : lit(1) }, { FORWARD_BACKWARD: 'backward' })),
  },
  costumeNumber: {
    kind: 'expr', type: 'num', spriteOnly: true,
    lower: () => Object.assign(block('looks_costumenumbername', {}, { NUMBER_NAME: 'number' }), { t: 'num' }),
  },
  costumeName: {
    kind: 'expr', type: 'str', spriteOnly: true,
    lower: () => Object.assign(block('looks_costumenumbername', {}, { NUMBER_NAME: 'name' }), { t: 'str' }),
  },
  backdropNumber: {
    kind: 'expr', type: 'num',
    lower: () => Object.assign(block('looks_backdropnumbername', {}, { NUMBER_NAME: 'number' }), { t: 'num' }),
  },
  backdropName: {
    kind: 'expr', type: 'str',
    lower: () => Object.assign(block('looks_backdropnumbername', {}, { NUMBER_NAME: 'name' }), { t: 'str' }),
  },
  size: R('looks_size', [], 'num', SPRITE),

  // ------------------------------------------------------------------- sound
  playSound: S('sound_play', [menuIn('SOUND_MENU', 'sound')]),
  startSound: S('sound_play', [menuIn('SOUND_MENU', 'sound')]),
  playSoundUntilDone: S('sound_playuntildone', [menuIn('SOUND_MENU', 'sound')]),
  stopAllSounds: S('sound_stopallsounds'),
  changeSoundEffect: S('sound_changeeffectby', [field('EFFECT', mapUpper(SOUND_EFFECTS, 'sound effect')), 'VALUE']),
  setSoundEffect: S('sound_seteffectto', [field('EFFECT', mapUpper(SOUND_EFFECTS, 'sound effect')), 'VALUE']),
  clearSoundEffects: S('sound_cleareffects'),
  changeVolume: S('sound_changevolumeby', ['VOLUME']),
  changeVolumeBy: S('sound_changevolumeby', ['VOLUME']),
  setVolume: S('sound_setvolumeto', ['VOLUME']),
  setVolumeTo: S('sound_setvolumeto', ['VOLUME']),
  volume: R('sound_volume', [], 'num'),

  // ------------------------------------------------------------------ events
  broadcast: {
    kind: 'stmt',
    lower: (ctx, args, out, node) => out.push(stmt('event_broadcast', { BROADCAST_INPUT: ctx.broadcastInput(args[0], out, node) })),
  },
  broadcastAndWait: {
    kind: 'stmt',
    lower: (ctx, args, out, node) =>
      out.push(stmt('event_broadcastandwait', { BROADCAST_INPUT: ctx.broadcastInput(args[0], out, node) })),
  },

  // ----------------------------------------------------------------- control
  wait: S('control_wait', ['DURATION']),
  waitUntil: {
    kind: 'stmt',
    lower(ctx, args, out, node) {
      ctx.lowerWaitUntil(args[0], out, node);
    },
  },
  stopAll: { kind: 'stmt', lower: (ctx, args, out) => out.push(stmt('control_stop', {}, { STOP_OPTION: 'all' })) },
  stopThisScript: {
    kind: 'stmt',
    lower: (ctx, args, out) => out.push(stmt('control_stop', {}, { STOP_OPTION: 'this script' })),
  },
  stopOtherScripts: {
    kind: 'stmt',
    lower: (ctx, args, out) =>
      out.push(stmt('control_stop', {}, { STOP_OPTION: ctx.isStage ? 'other scripts in stage' : 'other scripts in sprite' })),
  },
  createClone: S('control_create_clone_of', [menuIn('CLONE_OPTION', 'clone')], { defaults: ['_myself_'] }),
  createCloneOf: S('control_create_clone_of', [menuIn('CLONE_OPTION', 'clone')], { defaults: ['_myself_'] }),
  deleteThisClone: S('control_delete_this_clone', [], SPRITE),

  // ----------------------------------------------------------------- sensing
  touching: R('sensing_touchingobject', [menuIn('TOUCHINGOBJECTMENU', 'touching')], 'bool', SPRITE),
  touchingColor: R('sensing_touchingcolor', ['COLOR'], 'bool', SPRITE),
  colorTouchingColor: R('sensing_coloristouchingcolor', ['COLOR', 'COLOR2'], 'bool', SPRITE),
  distanceTo: R('sensing_distanceto', [menuIn('DISTANCETOMENU', 'distance')], 'num', SPRITE),
  ask: S('sensing_askandwait', ['QUESTION']),
  askAndWait: S('sensing_askandwait', ['QUESTION']),
  answer: R('sensing_answer', [], 'str'),
  keyPressed: R('sensing_keypressed', [menuIn('KEY_OPTION', 'key')], 'bool'),
  mouseDown: R('sensing_mousedown', [], 'bool'),
  mouseX: R('sensing_mousex', [], 'num'),
  mouseY: R('sensing_mousey', [], 'num'),
  setDragMode: S(
    'sensing_setdragmode',
    [field('DRAG_MODE', (ctx, v) => (v === true || v === 'draggable' ? 'draggable' : 'not draggable'))],
    SPRITE,
  ),
  loudness: R('sensing_loudness', [], 'num'),
  timer: R('sensing_timer', [], 'num'),
  resetTimer: S('sensing_resettimer'),
  sensingOf: {
    kind: 'expr',
    type: 'any',
    lower(ctx, args, out, node) {
      const p = ctx.constValue(args[0]);
      if (!p.ok) throw ctx.err('sensingOf(property, sprite): property must be a constant', args[0]);
      const prop = OF_PROPS[String(p.value).toLowerCase()] || String(p.value);
      const { inputs } = buildArgs(ctx, [menuIn('OBJECT', 'object')], args.slice(1), out, node);
      return block('sensing_of', inputs, { PROPERTY: prop });
    },
  },
  current: R('sensing_current', [field('CURRENTMENU', mapUpper(CURRENT_UNITS, 'time unit'))], 'num'),
  daysSince2000: R('sensing_dayssince2000', [], 'num'),
  username: R('sensing_username', [], 'str'),

  // --------------------------------------------------------------------- pen
  eraseAll: S('pen_clear'),
  penClear: S('pen_clear'),
  stamp: S('pen_stamp', [], SPRITE),
  penDown: S('pen_penDown', [], SPRITE),
  penUp: S('pen_penUp', [], SPRITE),
  setPenColor: S('pen_setPenColorToColor', ['COLOR'], SPRITE),
  changePen: S('pen_changePenColorParamBy', [menuIn('COLOR_PARAM', 'colorParam'), 'VALUE'], SPRITE),
  setPen: S('pen_setPenColorParamTo', [menuIn('COLOR_PARAM', 'colorParam'), 'VALUE'], SPRITE),
  changePenSize: S('pen_changePenSizeBy', ['SIZE'], SPRITE),
  setPenSize: S('pen_setPenSizeTo', ['SIZE'], SPRITE),
};

export const EVENT_HANDLERS = {
  whenFlagClicked: { op: 'event_whenflagclicked', args: 0 },
  whenGreenFlagClicked: { op: 'event_whenflagclicked', args: 0 },
  whenKeyPressed: { op: 'event_whenkeypressed', args: 1 },
  whenThisSpriteClicked: { op: 'event_whenthisspriteclicked', args: 0, spriteOnly: true },
  whenClicked: { op: 'event_whenthisspriteclicked', args: 0 },
  whenStageClicked: { op: 'event_whenstageclicked', args: 0, stageOnly: true },
  whenBackdropSwitchesTo: { op: 'event_whenbackdropswitchesto', args: 1 },
  whenGreaterThan: { op: 'event_whengreaterthan', args: 2 },
  whenIReceive: { op: 'event_whenbroadcastreceived', args: 1 },
  whenBroadcastReceived: { op: 'event_whenbroadcastreceived', args: 1 },
  whenCloneStarts: { op: 'control_start_as_clone', args: 0, spriteOnly: true },
  whenIStartAsAClone: { op: 'control_start_as_clone', args: 0, spriteOnly: true },
};

export const ME_PROPS = {
  // name: { get: opcode|fn, set: fn(ctx, value) , change?: fn }
  x: { get: 'motion_xposition', set: 'motion_setx', setIn: 'X', change: 'motion_changexby', changeIn: 'DX' },
  y: { get: 'motion_yposition', set: 'motion_sety', setIn: 'Y', change: 'motion_changeyby', changeIn: 'DY' },
  direction: { get: 'motion_direction', set: 'motion_pointindirection', setIn: 'DIRECTION', change: 'motion_turnright', changeIn: 'DEGREES' },
  size: { get: 'looks_size', set: 'looks_setsizeto', setIn: 'SIZE', change: 'looks_changesizeby', changeIn: 'CHANGE' },
  volume: { get: 'sound_volume', set: 'sound_setvolumeto', setIn: 'VOLUME', change: 'sound_changevolumeby', changeIn: 'VOLUME' },
};
export const EFFECT_NAMES = EFFECTS;
