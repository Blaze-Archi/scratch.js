// Level builder for Rattle Run. A level's build(L) function calls these to lay out the solid
// ground, objects (crates, planks, bridges, lifts ...) and scenery. Coordinates: px, y up.

export const MAT = {
  // friction, look
  ground: { fr: 1.0 },
  rock: { fr: 0.95 },
  wood: { fr: 0.9 },
  metal: { fr: 0.8 },
  ice: { fr: 0.07 },
};

class Path {
  constructor(L, x, y, mat) {
    this.L = L;
    this.pts = [[x, y]];
    this.mat = mat;
  }
  get x() {
    return this.pts[this.pts.length - 1][0];
  }
  get y() {
    return this.pts[this.pts.length - 1][1];
  }
  to(x, y) {
    this.pts.push([x, y]);
    return this;
  }
  by(dx, dy) {
    return this.to(this.x + dx, this.y + dy);
  }
  flat(dx) {
    return this.by(dx, 0);
  }
  /** Smooth S-curve to (x + dx, y + dy). */
  curve(dx, dy, n = Math.max(4, Math.round(Math.abs(dx) / 28))) {
    const x0 = this.x;
    const y0 = this.y;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      this.pts.push([x0 + dx * t, y0 + dy * (0.5 - 0.5 * Math.cos(Math.PI * t))]);
    }
    return this;
  }
  /** A round hill (or dip, with h < 0) over dx. */
  bump(dx, h, n = Math.max(6, Math.round(Math.abs(dx) / 26))) {
    const x0 = this.x;
    const y0 = this.y;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      this.pts.push([x0 + dx * t, y0 + h * Math.sin(Math.PI * t)]);
    }
    return this;
  }
  /** A launch ramp: curves up by dy over dx, ending steeper (like a kicker). */
  kicker(dx, dy, n = 8) {
    const x0 = this.x;
    const y0 = this.y;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      this.pts.push([x0 + dx * t, y0 + dy * t * t]);
    }
    return this;
  }
  /** Landing slope: starts steep, flattens out at y + dy. */
  landing(dx, dy, n = 8) {
    const x0 = this.x;
    const y0 = this.y;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      this.pts.push([x0 + dx * t, y0 + dy * (1 - (1 - t) * (1 - t))]);
    }
    return this;
  }
  /** A shallow dip w wide and d deep (a log or crate can sit in it). Returns the path; the dip's
   * centre is at path.x - w / 2 before the next call. */
  dip(w, d) {
    return this.curve(w / 2, -d, 4).curve(w / 2, d, 4);
  }
  /** Close the surface into a solid down to the bottom of the level. */
  end(bottom = this.L.bottom) {
    const p = this.pts;
    this.L.solid([...p, [p[p.length - 1][0], bottom], [p[0][0], bottom]], this.mat, { surface: p.length });
    return this.L;
  }
}

export class LevelBuilder {
  constructor(def) {
    this.def = def;
    this.bottom = -700;
    this.polys = []; // { pts, mat, surface }
    this.objects = []; // dynamic and scripted bodies
    this.joints = [];
    this.movers = [];
    this.decos = [];
    this.triggers = [];
    this.groups = 1; // group 1 is the vehicle
  }
  path(x, y, mat = 'ground') {
    return new Path(this, x, y, mat);
  }
  /** Any polygon (the builder fixes its winding). opts.surface: how many leading points form the drivable top. */
  solid(pts, mat = 'ground', opts = {}) {
    this.polys.push({ pts, mat, ...opts });
    return this;
  }
  block(x, y, w, h, mat = 'rock') {
    return this.solid([[x, y + h], [x + w, y + h], [x + w, y], [x, y]], mat, { box: true });
  }
  /** A boulder: a lumpy rock w wide and h tall standing on y (keep w >= 4h so wheels can climb it). */
  rock(x, y, w, h) {
    const p = [[x, y - 8], [x, y], [x + w * 0.22, y + h * 0.66], [x + w * 0.42, y + h], [x + w * 0.62, y + h * 0.94], [x + w * 0.8, y + h * 0.6], [x + w, y], [x + w, y - 8]];
    return this.solid(p, 'rock');
  }
  /** Ramp wedge from (x, y) rising to (x + w, y + h) (h < 0: falling). */
  wedge(x, y, w, h, mat = 'wood') {
    if (h > 0) return this.solid([[x, y], [x + w, y + h], [x + w, y]], mat);
    return this.solid([[x, y - h], [x + w, y], [x, y]], mat);
  }
  // ---------------------------------------------------------------- bodies
  body(o) {
    this.objects.push({ grp: 0, a: 0, fr: 0.7, kind: 1, ...o });
    return this.objects.length - 1;
  }
  /** Crate of size s resting with its bottom centre at (x, y). */
  crate(x, y, s = 30, mass = s * s * 0.0003) {
    return this.body({ shape: 1, look: 'crate', x, y: y + s / 2, hw: s / 2, hh: s / 2, mass, fr: 0.6, brk: 1 });
  }
  /** Crate pyramid: rows of crates, bottom row of n. */
  cratePile(x, y, n, s = 30) {
    for (let r = 0; r < n; r++) {
      for (let i = 0; i < n - r; i++) this.crate(x + (i - (n - r - 1) / 2) * (s + 1), y + r * (s + 0.5), s);
    }
  }
  plank(x, y, len, thick = 10, angle = 0, mass = len * thick * 0.0004, look = 'plank') {
    return this.body({ shape: 1, look, x, y, hw: len / 2, hh: thick / 2, a: angle, mass, fr: 0.9 });
  }
  /** A see-saw: a plank of length len pivoting at (x, y) on a post. tilt > 0: right end up. */
  seesaw(x, y, len, tilt = 9, thick = 10, ramp = null) {
    const grp = ++this.groups;
    if (ramp !== null) {
      // start at rest: the low end's bottom corner just touches the ledge at height ramp
      const a = (Math.asin((y - ramp - thick / 2 - 0.5) / (len / 2)) * 180) / Math.PI;
      tilt = tilt > 0 ? a : -a;
    }
    const p = this.body({ shape: 1, look: 'plank', x, y, hw: len / 2, hh: thick / 2, a: tilt, mass: len * 0.008, fr: 0.95, grp });
    this.joints.push({ a: p, b: -1, ax: 0, ay: 0, bx: x, by: y, len: 0, lim: 0 });
    this.decos.push({ type: 'pivot', x, y });
    if (ramp !== null) {
      // a little wooden ramp up onto the plank's low end, which rests on the ledge at height ramp
      const t = (tilt * Math.PI) / 180;
      const ex = tilt > 0 ? x - (len / 2) * Math.cos(t) : x + (len / 2) * Math.cos(t);
      if (tilt > 0) this.solid([[ex - 46, ramp], [ex - 3, ramp + thick - 1], [ex - 3, ramp]], 'wood');
      else this.solid([[ex + 3, ramp], [ex + 3, ramp + thick - 1], [ex + 46, ramp]], 'wood');
    }
    return p;
  }
  /** Rope bridge of n planks from (x0, y0) to (x1, y1). */
  bridge(x0, y0, x1, y1, n, opts = {}) {
    const grp = ++this.groups;
    const dx = (x1 - x0) / n;
    const dy = (y1 - y0) / n;
    const len = Math.hypot(dx, dy);
    const a = (Math.atan2(dy, dx) * 180) / Math.PI;
    const thick = opts.thick || 8;
    const mass = opts.mass || 0.7;
    let prev = -1;
    for (let i = 0; i < n; i++) {
      const b = this.body({ shape: 1, look: 'bridge', x: x0 + dx * (i + 0.5), y: y0 + dy * (i + 0.5) - thick / 2, hw: len / 2 - 0.8, hh: thick / 2, a, mass, fr: 0.95, grp });
      if (prev < 0) this.joints.push({ a: b, b: -1, ax: -len / 2, ay: thick / 2, bx: x0, by: y0, len: 0, lim: opts.lim || 0 });
      else this.joints.push({ a: prev, b, ax: len / 2, ay: thick / 2, bx: -len / 2, by: thick / 2, len: 0, lim: opts.lim || 0 });
      prev = b;
    }
    this.joints.push({ a: prev, b: -1, ax: len / 2, ay: thick / 2, bx: x1, by: y1, len: 0, lim: opts.lim || 0 });
    this.decos.push({ type: 'post', x: x0, y: y0 }, { type: 'post', x: x1, y: y1 });
    return this;
  }
  /** A lift: a platform of width w moving between heights y0 and y1 (period in seconds). */
  lift(x, y0, y1, w = 110, ride = 3) {
    // waits at y0 until ridden, takes `ride` seconds to reach y1, waits as long again, comes back
    const o = this.body({ shape: 1, look: 'lift', x, y: y0 - 6, hw: w / 2, hh: 6, mass: 0, kind: 2, fr: 1 });
    this.movers.push({ obj: o, mode: 3, x0: x, y0: y0 - 6, x1: x, y1: y1 - 6, rate: 1 / (ride * 120), phase: -1 });
    this.decos.push({ type: 'liftrail', x, y: Math.min(y0, y1) - 12, h: Math.abs(y1 - y0) + 24 });
    return o;
  }
  /** A platform sliding between (x0, y) and (x1, y). */
  slider(x0, x1, y, w = 110, period = 5, phase = 0) {
    const o = this.body({ shape: 1, look: 'lift', x: x0, y: y - 6, hw: w / 2, hh: 6, mass: 0, kind: 2, fr: 1 });
    this.movers.push({ obj: o, mode: 1, x0, y0: y - 6, x1, y1: y - 6, rate: 360 / (period * 120), phase });
    return o;
  }
  /** A bar of length len spinning around (x, y) (degrees per second, + = counter-clockwise). */
  spinner(x, y, len, speed = 60, thick = 14) {
    const o = this.body({ shape: 1, look: 'spinner', x, y, hw: len / 2, hh: thick / 2, mass: 0, kind: 2, fr: 0.9 });
    this.movers.push({ obj: o, mode: 2, x0: x, y0: y, x1: x, y1: y, rate: speed / 120, phase: 0 });
    this.decos.push({ type: 'hub', x, y });
    return o;
  }
  /** A platform hanging from two ropes (a swing), top anchors at height top. */
  swing(x, y, w, top, push = 0) {
    const grp = ++this.groups;
    const o = this.body({ shape: 1, look: 'swing', x, y, hw: w / 2, hh: 5, mass: 1.2, fr: 1, grp });
    const L = top - y;
    this.joints.push({ a: o, b: -1, ax: -w / 2 + 6, ay: 0, bx: x - w / 2 + 6, by: top, len: L, lim: 0, rope: 1 });
    this.joints.push({ a: o, b: -1, ax: w / 2 - 6, ay: 0, bx: x + w / 2 - 6, by: top, len: L, lim: 0, rope: 1 });
    if (push) this.objects[o].vx = push;
    this.decos.push({ type: 'beam', x, y: top, w: w + 20 });
    return o;
  }
  ball(x, y, r, mass = r * r * 0.004, look = 'boulder') {
    return this.body({ shape: 0, look, x, y: y + r, hw: r, hh: r, mass, fr: 0.9 });
  }
  /** A block that falls `delay` seconds after the vehicle first touches it. */
  crumble(x, y, w, h, delay = 0.5) {
    const o = this.body({ shape: 1, look: 'crumble', x: x + w / 2, y: y + h / 2, hw: w / 2, hh: h / 2, mass: 0, kind: 0, fr: 1, fallMass: w * h * 0.0008 });
    this.triggers.push({ obj: o, delay: Math.round(delay * 30) });
    return o;
  }
  /** Height of the highest solid surface at x (for placing things on slopes). */
  groundAt(x) {
    let best = -Infinity;
    for (const P of this.polys) {
      const p = P.pts;
      for (let i = 0; i < p.length; i++) {
        const [ax, ay] = p[i];
        const [bx, by] = p[(i + 1) % p.length];
        if ((ax <= x && bx >= x) || (bx <= x && ax >= x)) {
          if (ax === bx) continue;
          const y = ay + ((by - ay) * (x - ax)) / (bx - ax);
          if (y > best) best = y;
        }
      }
    }
    return best;
  }
  // ---------------------------------------------------------------- scenery
  deco(type, x, y, opts = {}) {
    this.decos.push({ type, x, y, ...opts });
    return this;
  }
  start(x, y) {
    this.startX = x;
    this.startY = y;
    return this;
  }
  finish(x, y) {
    this.finishX = x;
    this.finishY = y;
    return this;
  }
}
