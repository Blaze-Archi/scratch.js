// Block shapes and input slot kinds for every Scratch 3 block scratch.js emits.
// Slot kinds and shadow types mirror scratch-gui's make-toolbox-xml.js and the
// scratch-blocks definitions (scratchfoundation/scratch-editor, scratch-blocks).
//
// Slot kinds:
//   num/posnum/whole/int/angle -> math_number / math_positive_number / math_whole_number /
//                                 math_integer / math_angle shadows
//   color -> colour_picker shadow, text -> text shadow, bool -> hexagonal (no shadow),
//   stack -> C-block substack, broadcast -> event_broadcast_menu shadow,
//   {menu, field} -> a dropdown shadow block (accepts reporters on top)

export const PRIMITIVE = {
  num: 4,
  posnum: 5,
  whole: 6,
  int: 7,
  angle: 8,
  color: 9,
  text: 10,
  broadcast: 11,
};

const menu = (opcode, field) => ({ menu: opcode, field });

const S = (inputs = {}, fields = []) => ({ shape: 'stack', inputs, fields });
const R = (inputs = {}, fields = []) => ({ shape: 'reporter', inputs, fields });
const B = (inputs = {}, fields = []) => ({ shape: 'boolean', inputs, fields });
const H = (inputs = {}, fields = []) => ({ shape: 'hat', inputs, fields });
const CAP = (inputs = {}, fields = []) => ({ shape: 'cap', inputs, fields });

export const SPECS = {
  // ---------------------------------------------------------------- motion
  motion_movesteps: S({ STEPS: 'num' }),
  motion_turnright: S({ DEGREES: 'num' }),
  motion_turnleft: S({ DEGREES: 'num' }),
  motion_goto: S({ TO: menu('motion_goto_menu', 'TO') }),
  motion_gotoxy: S({ X: 'num', Y: 'num' }),
  motion_glideto: S({ SECS: 'num', TO: menu('motion_glideto_menu', 'TO') }),
  motion_glidesecstoxy: S({ SECS: 'num', X: 'num', Y: 'num' }),
  motion_pointindirection: S({ DIRECTION: 'angle' }),
  motion_pointtowards: S({ TOWARDS: menu('motion_pointtowards_menu', 'TOWARDS') }),
  motion_changexby: S({ DX: 'num' }),
  motion_setx: S({ X: 'num' }),
  motion_changeyby: S({ DY: 'num' }),
  motion_sety: S({ Y: 'num' }),
  motion_ifonedgebounce: S(),
  motion_setrotationstyle: S({}, ['STYLE']),
  motion_xposition: R(),
  motion_yposition: R(),
  motion_direction: R(),

  // ----------------------------------------------------------------- looks
  looks_sayforsecs: S({ MESSAGE: 'text', SECS: 'num' }),
  looks_say: S({ MESSAGE: 'text' }),
  looks_thinkforsecs: S({ MESSAGE: 'text', SECS: 'num' }),
  looks_think: S({ MESSAGE: 'text' }),
  looks_switchcostumeto: S({ COSTUME: menu('looks_costume', 'COSTUME') }),
  looks_nextcostume: S(),
  looks_switchbackdropto: S({ BACKDROP: menu('looks_backdrops', 'BACKDROP') }),
  looks_switchbackdroptoandwait: S({ BACKDROP: menu('looks_backdrops', 'BACKDROP') }),
  looks_nextbackdrop: S(),
  looks_changesizeby: S({ CHANGE: 'num' }),
  looks_setsizeto: S({ SIZE: 'num' }),
  looks_changeeffectby: S({ CHANGE: 'num' }, ['EFFECT']),
  looks_seteffectto: S({ VALUE: 'num' }, ['EFFECT']),
  looks_cleargraphiceffects: S(),
  looks_show: S(),
  looks_hide: S(),
  looks_gotofrontback: S({}, ['FRONT_BACK']),
  looks_goforwardbackwardlayers: S({ NUM: 'int' }, ['FORWARD_BACKWARD']),
  looks_costumenumbername: R({}, ['NUMBER_NAME']),
  looks_backdropnumbername: R({}, ['NUMBER_NAME']),
  looks_size: R(),

  // ----------------------------------------------------------------- sound
  sound_playuntildone: S({ SOUND_MENU: menu('sound_sounds_menu', 'SOUND_MENU') }),
  sound_play: S({ SOUND_MENU: menu('sound_sounds_menu', 'SOUND_MENU') }),
  sound_stopallsounds: S(),
  sound_changeeffectby: S({ VALUE: 'num' }, ['EFFECT']),
  sound_seteffectto: S({ VALUE: 'num' }, ['EFFECT']),
  sound_cleareffects: S(),
  sound_changevolumeby: S({ VOLUME: 'num' }),
  sound_setvolumeto: S({ VOLUME: 'num' }),
  sound_volume: R(),

  // ---------------------------------------------------------------- events
  event_whenflagclicked: H(),
  event_whenkeypressed: H({}, ['KEY_OPTION']),
  event_whenthisspriteclicked: H(),
  event_whenstageclicked: H(),
  event_whenbackdropswitchesto: H({}, ['BACKDROP']),
  event_whengreaterthan: H({ VALUE: 'num' }, ['WHENGREATERTHANMENU']),
  event_whenbroadcastreceived: H({}, ['BROADCAST_OPTION']),
  event_broadcast: S({ BROADCAST_INPUT: 'broadcast' }),
  event_broadcastandwait: S({ BROADCAST_INPUT: 'broadcast' }),

  // --------------------------------------------------------------- control
  control_wait: S({ DURATION: 'posnum' }),
  control_repeat: S({ TIMES: 'whole', SUBSTACK: 'stack' }),
  control_forever: CAP({ SUBSTACK: 'stack' }),
  control_if: S({ CONDITION: 'bool', SUBSTACK: 'stack' }),
  control_if_else: S({ CONDITION: 'bool', SUBSTACK: 'stack', SUBSTACK2: 'stack' }),
  control_wait_until: S({ CONDITION: 'bool' }),
  control_repeat_until: S({ CONDITION: 'bool', SUBSTACK: 'stack' }),
  control_stop: S({}, ['STOP_OPTION']), // becomes a cap for "all" / "this script"
  control_start_as_clone: H(),
  control_create_clone_of: S({ CLONE_OPTION: menu('control_create_clone_of_menu', 'CLONE_OPTION') }),
  control_delete_this_clone: CAP(),

  // --------------------------------------------------------------- sensing
  sensing_touchingobject: B({ TOUCHINGOBJECTMENU: menu('sensing_touchingobjectmenu', 'TOUCHINGOBJECTMENU') }),
  sensing_touchingcolor: B({ COLOR: 'color' }),
  sensing_coloristouchingcolor: B({ COLOR: 'color', COLOR2: 'color' }),
  sensing_distanceto: R({ DISTANCETOMENU: menu('sensing_distancetomenu', 'DISTANCETOMENU') }),
  sensing_askandwait: S({ QUESTION: 'text' }),
  sensing_answer: R(),
  sensing_keypressed: B({ KEY_OPTION: menu('sensing_keyoptions', 'KEY_OPTION') }),
  sensing_mousedown: B(),
  sensing_mousex: R(),
  sensing_mousey: R(),
  sensing_setdragmode: S({}, ['DRAG_MODE']),
  sensing_loudness: R(),
  sensing_timer: R(),
  sensing_resettimer: S(),
  sensing_of: R({ OBJECT: menu('sensing_of_object_menu', 'OBJECT') }, ['PROPERTY']),
  sensing_current: R({}, ['CURRENTMENU']),
  sensing_dayssince2000: R(),
  sensing_username: R(),

  // ------------------------------------------------------------- operators
  operator_add: R({ NUM1: 'num', NUM2: 'num' }),
  operator_subtract: R({ NUM1: 'num', NUM2: 'num' }),
  operator_multiply: R({ NUM1: 'num', NUM2: 'num' }),
  operator_divide: R({ NUM1: 'num', NUM2: 'num' }),
  operator_random: R({ FROM: 'num', TO: 'num' }),
  operator_gt: B({ OPERAND1: 'text', OPERAND2: 'text' }),
  operator_lt: B({ OPERAND1: 'text', OPERAND2: 'text' }),
  operator_equals: B({ OPERAND1: 'text', OPERAND2: 'text' }),
  operator_and: B({ OPERAND1: 'bool', OPERAND2: 'bool' }),
  operator_or: B({ OPERAND1: 'bool', OPERAND2: 'bool' }),
  operator_not: B({ OPERAND: 'bool' }),
  operator_join: R({ STRING1: 'text', STRING2: 'text' }),
  operator_letter_of: R({ LETTER: 'whole', STRING: 'text' }),
  operator_length: R({ STRING: 'text' }),
  operator_contains: B({ STRING1: 'text', STRING2: 'text' }),
  operator_mod: R({ NUM1: 'num', NUM2: 'num' }),
  operator_round: R({ NUM: 'num' }),
  operator_mathop: R({ NUM: 'num' }, ['OPERATOR']),

  // ------------------------------------------------------------------ data
  data_setvariableto: S({ VALUE: 'text' }, ['VARIABLE']),
  data_changevariableby: S({ VALUE: 'num' }, ['VARIABLE']),
  data_showvariable: S({}, ['VARIABLE']),
  data_hidevariable: S({}, ['VARIABLE']),
  data_addtolist: S({ ITEM: 'text' }, ['LIST']),
  data_deleteoflist: S({ INDEX: 'int' }, ['LIST']),
  data_deletealloflist: S({}, ['LIST']),
  data_insertatlist: S({ ITEM: 'text', INDEX: 'int' }, ['LIST']),
  data_replaceitemoflist: S({ INDEX: 'int', ITEM: 'text' }, ['LIST']),
  data_itemoflist: R({ INDEX: 'int' }, ['LIST']),
  data_itemnumoflist: R({ ITEM: 'text' }, ['LIST']),
  data_lengthoflist: R({}, ['LIST']),
  data_listcontainsitem: B({ ITEM: 'text' }, ['LIST']),
  data_showlist: S({}, ['LIST']),
  data_hidelist: S({}, ['LIST']),

  // ------------------------------------------------------------------- pen
  pen_clear: S(),
  pen_stamp: S(),
  pen_penDown: S(),
  pen_penUp: S(),
  pen_setPenColorToColor: S({ COLOR: 'color' }),
  pen_changePenColorParamBy: S({ COLOR_PARAM: menu('pen_menu_colorParam', 'colorParam'), VALUE: 'num' }),
  pen_setPenColorParamTo: S({ COLOR_PARAM: menu('pen_menu_colorParam', 'colorParam'), VALUE: 'num' }),
  pen_changePenSizeBy: S({ SIZE: 'num' }),
  pen_setPenSizeTo: S({ SIZE: 'num' }),

  // ------------------------------------------------------------ procedures
  procedures_definition: H(),
  procedures_call: S(),
};

/** Extension id for opcodes outside the core categories. */
export function extensionOf(opcode) {
  const prefix = opcode.slice(0, opcode.indexOf('_'));
  return ['pen', 'music', 'text2speech', 'translate', 'videoSensing'].includes(prefix) ? prefix : null;
}

export function specOf(opcode) {
  const spec = SPECS[opcode];
  if (!spec) throw new Error(`internal: no block spec for ${opcode}`);
  return spec;
}
