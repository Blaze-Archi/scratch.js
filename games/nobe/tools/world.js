// Level layout for Nobe: a desert canyon test track. 25 px = 1 m.
//   start lot -> road with speed humps -> rail crossing -> dirt ramp onto a sandstone shelf ->
//   wooden kicker over a creek -> boulder moguls -> big dirt hill -> dry wash ->
//   highway crash-test runway -> concrete wall
const smooth = (e0, e1, x) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const bump = (x, c, w, h) => (Math.abs(x - c) < w / 2 ? h * 0.5 * (1 + Math.cos((Math.PI * (x - c)) / (w / 2))) : 0);

// Ground materials: top surface and fill colours are chosen per material by the game.
export const MATERIALS = ['asphalt', 'dirt', 'rock', 'gravel', 'creek', 'wood'];
const M = Object.fromEntries(MATERIALS.map((m, i) => [m, i]));

// Jumps are sized for 55-90 km/h: low lips with a straight launch section, long landings.
export const RAIL = 950;
export const TABLE = { x0: 1020, lip: 1330, x1: 1460, foot: 2140, top: 36 };
export const KICKER = { x0: 2340, x1: 2600, top: 40 };
export const CREEK = { x0: 2600, x1: 2800, bottom: -80, water: -60 };
export const LANDING = { x0: 2800, x1: 3400, top: 36 };
export const MOGULS = [3560, 3700, 3840];
export const HILL = { x0: 3950, x1: 4950, top: 120 };
export const WASH = { x0: 4950, x1: 5450, depth: 40 };
// eased ramp: flat at the start, steepest (and straight) at the lip
const lipCurve = (t) => (3 * t * t - t * t * t) / 2;

export function heightAt(x) {
  if (x < -320) return (-320 - x) * 3; // canyon wall behind the start
  if (x < 380) return 0;
  if (x < 880) return bump(x, 560, 60, 5) + bump(x, 760, 60, 5); // speed humps
  if (x < TABLE.x0) return bump(x, RAIL, 60, 4); // rail crossing
  if (x < TABLE.lip) return TABLE.top * lipCurve((x - TABLE.x0) / (TABLE.lip - TABLE.x0)); // table-top take-off
  if (x < TABLE.x1) return TABLE.top;
  if (x < TABLE.foot) return TABLE.top * (0.5 + 0.5 * Math.cos((Math.PI * (x - TABLE.x1)) / (TABLE.foot - TABLE.x1))); // long landing
  if (x < KICKER.x0) return 0;
  if (x < KICKER.x1) return KICKER.top * lipCurve((x - KICKER.x0) / (KICKER.x1 - KICKER.x0));
  if (x < CREEK.x1) return CREEK.bottom;
  if (x < LANDING.x1) return LANDING.top * (0.5 + 0.5 * Math.cos((Math.PI * (x - LANDING.x0)) / (LANDING.x1 - LANDING.x0)));
  if (x < HILL.x0) return MOGULS.reduce((h, c) => h + bump(x, c, 80, 16), 0); // boulder moguls
  if (x < HILL.x1) return HILL.top * 0.5 * (1 - Math.cos((2 * Math.PI * (x - HILL.x0)) / (HILL.x1 - HILL.x0))); // dirt hill
  if (x < WASH.x1) return -WASH.depth * 0.5 * (1 - Math.cos((2 * Math.PI * (x - WASH.x0)) / (WASH.x1 - WASH.x0))); // dry wash
  if (x < 8240) return 0; // highway / crash runway
  return (x - 8240) * 3; // canyon wall at the end
}

export function materialAt(x) {
  if (x < -320) return M.rock;
  if (x < 900) return M.asphalt;
  if (x < TABLE.x0) return M.gravel;
  if (x < TABLE.foot) return M.dirt;
  if (x < KICKER.x0) return M.dirt;
  if (x < KICKER.x1) return M.wood;
  if (x < CREEK.x1 - 20) return M.creek; // the wet bed only: the far bank is dirt

  if (x < HILL.x1) return M.dirt;
  if (x < WASH.x1) return M.gravel;
  if (x < 8240) return M.asphalt;
  return M.rock;
}

export function buildWorld() {
  const x0 = -480;
  const step = 20;
  const end = 8600;
  const ty = [];
  const tm = [];
  for (let x = x0; x <= end; x += step) {
    ty.push(Math.round(heightAt(x) * 10) / 10);
    tm.push(materialAt(x + step / 2));
  }
  // the creek banks are vertical: snap the samples
  const at = (x) => Math.round((x - x0) / step);
  ty[at(CREEK.x0)] = CREEK.bottom;
  ty[at(CREEK.x1)] = LANDING.top;
  const ts = [];
  const tc = [];
  for (let k = 0; k < ty.length; k++) {
    const s = k < ty.length - 1 ? (ty[k + 1] - ty[k]) / step : 0;
    ts.push(Math.round(s * 10000) / 10000);
    tc.push(Math.round((1 / Math.sqrt(1 + s * s)) * 10000) / 10000);
  }
  const tnx = [];
  const tny = [];
  for (let k = 0; k < ty.length; k++) {
    const s0 = ts[Math.max(0, k - 1)];
    const s1 = ts[k];
    let nx = -(s0 + s1) / 2;
    let ny = 1;
    const l = Math.hypot(nx, ny);
    nx /= l;
    ny /= l;
    tnx.push(Math.round(nx * 1000) / 1000);
    tny.push(Math.round(ny * 1000) / 1000);
  }
  const ground = (x) => {
    const k = Math.max(0, Math.min(ty.length - 2, Math.floor((x - x0) / step)));
    return ty[k] + ts[k] * (x - (x0 + k * step));
  };

  // Solid boxes (collide with the car): the crash-test barrier.
  const boxes = [{ x1: 8125, y1: -4, x2: 8195, y2: 130, costume: 'wall' }];

  // Structures drawn over the terrain (the heightfield is their top). Origin: bottom-left.
  const structs = [
    { x: KICKER.x0, y: 0, costume: 'kicker' },
    { x: CREEK.x0, y: CREEK.bottom, costume: 'water' },
    ...MOGULS.map((c) => ({ x: c - 40, y: 0, costume: 'boulder' })),
    { x: RAIL - 50, y: 0, costume: 'rails' },
  ];

  // Decorations (no collision), origin bottom-middle, sorted by x.
  const deco = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const put = (x, costume, y) => deco.push({ x: Math.round(x), y: y ?? Math.round(ground(x) * 10) / 10, costume });
  put(-170, 'garage', 0);
  put(250, 'sign_nobe');
  put(470, 'sign_bump');
  put(860, 'sign_rail');
  put(990, 'sign_ramp');
  put(2280, 'sign_jump');
  put(3920, 'sign_grade');
  put(5800, 'sign_55');
  put(6650, 'sign_crash');
  // fences and guardrails are placed edge to edge so they read as one long run
  for (let x = 400; x < 850; x += 90) put(x, 'fence');
  for (let x = 2150; x < 2300; x += 90) put(x, 'fence');
  for (let x = 5900; x < 8080; x += 120) put(x, 'guardrail');
  for (const x of [80, 1500, 2100, 3350, 4250, 4650, 5200]) put(x, 'pole');
  // desert plants and rocks
  for (let x = -300; x < 8050; x += 70 + rnd() * 120) {
    if (x > CREEK.x0 - 10 && x < CREEK.x1 + 10) continue; // creek
    if (x > 5880) {
      if (rnd() < 0.55) continue;
    }
    const r = rnd();
    put(x, r < 0.28 ? 'juniper' : r < 0.68 ? 'sage' : r < 0.86 ? 'rock_s' : 'rock_m');
  }
  for (const x of [7880, 7930, 7980, 8030]) put(x, 'cone');
  put(8075, 'tires');
  const checkpoints = [0, 900, 2200, 3420, 3920, 5460, 6300];
  for (const x of checkpoints.slice(1)) put(x - 40, 'marker');
  deco.sort((a, b) => a.x - b.x);

  // Drawing outline: the terrain polyline simplified (Douglas-Peucker, 0.5 px), keeping every
  // material change, so flat road is drawn as one long segment instead of many short ones.
  const keep = new Array(ty.length).fill(false);
  keep[0] = true;
  keep[ty.length - 1] = true;
  for (let k = 1; k < ty.length; k++) if (tm[k] !== tm[k - 1]) keep[k] = true;
  const simplify = (a, b) => {
    let worst = -1;
    let at = -1;
    for (let k = a + 1; k < b; k++) {
      const t = (k - a) / (b - a);
      const d = Math.abs(ty[k] - (ty[a] + (ty[b] - ty[a]) * t));
      if (d > worst) {
        worst = d;
        at = k;
      }
    }
    if (worst > 0.5) {
      keep[at] = true;
      simplify(a, at);
      simplify(at, b);
    }
  };
  let prev = 0;
  for (let k = 1; k < ty.length; k++) {
    if (keep[k]) {
      simplify(prev, k);
      prev = k;
    }
  }
  const tv = [];
  keep.forEach((on, k) => on && tv.push(k));

  return { x0, step, end, ty, tm, ts, tc, tnx, tny, tv, boxes, structs, deco, checkpoints, crashStart: 7300, ground };
}
