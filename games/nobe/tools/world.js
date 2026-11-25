// Level layout for Nobe: a heightfield plus a few static props and decorations.
//   start pad -> rolling hills -> jump + gap -> washboard -> big hill -> dip -> crash runway -> wall
const smooth = (e0, e1, x) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

export function buildWorld() {
  const x0 = -400;
  const step = 20;
  const end = 7300;
  const h = (x) => {
    if (x < -260) return (-260 - x) * 1.4; // steep bank behind the start
    if (x < 400) return 0;
    if (x < 1380) {
      const t = x - 400;
      const env = smooth(0, 160, t) * (1 - smooth(820, 980, t));
      return env * (30 * Math.sin(t / 110) + 9 * Math.sin(t / 55 + 1.3));
    }
    if (x < 1600) return 0; // run-up
    if (x < 1880) return 70 * Math.pow((x - 1600) / 280, 2); // kicker ramp
    if (x < 1900) return 70 - ((x - 1880) / 20) * 130;
    if (x < 2100) return -60; // the gap
    if (x < 2120) return -60 + ((x - 2100) / 20) * 110;
    if (x < 2480) return 50 * (1 - smooth(2120, 2480, x)); // landing slope
    if (x < 3200) {
      const env = smooth(2480, 2560, x) * (1 - smooth(3120, 3200, x));
      return env * 5 * Math.sin(((x - 2480) / 90) * 2 * Math.PI);
    }
    if (x < 4100) return 200 * (0.5 - 0.5 * Math.cos(((x - 3200) / 900) * 2 * Math.PI));
    if (x < 4600) return -45 * (0.5 - 0.5 * Math.cos(((x - 4100) / 500) * 2 * Math.PI));
    if (x < 7100) return 0;
    return (x - 7100) * 1.2;
  };
  const ty = [];
  for (let x = x0; x <= end; x += step) ty.push(Math.round(h(x) * 10) / 10);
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

  const boxes = [];
  const box = (cx, w, hgt, costume) => {
    const y = ground(cx);
    boxes.push({ x1: cx - w / 2, y1: y - 4, x2: cx + w / 2, y2: y + hgt, costume });
  };
  box(2000, 56, 34, 'block'); // lurking at the bottom of the jump gap
  box(6964, 64, 240, 'wall'); // the crash test wall

  // Decorations (no collision), sorted by x.
  const deco = [];
  let seed = 42;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const put = (x, costume) => deco.push({ x, y: Math.round(ground(x) * 10) / 10, costume });
  for (let x = -220; x < 6800; x += 90 + rnd() * 160) {
    if ((x > 1840 && x < 2140) || (x > 6450)) continue;
    put(Math.round(x), ['pine', 'oak', 'bush', 'pine', 'bush'][Math.floor(rnd() * 5)]);
  }
  put(150, 'sign_nobe');
  put(1540, 'sign_jump');
  put(3110, 'sign_hill');
  put(6540, 'sign_crash');
  for (const x of [6700, 6760, 6820]) put(x, 'cone');
  const checkpoints = [0, 1290, 2520, 3150, 4560, 6000];
  for (const x of checkpoints.slice(1)) put(x - 30, 'flag');
  deco.sort((a, b) => a.x - b.x);

  return { x0, step, end, ty, ts, tc, tnx, tny, boxes, deco, checkpoints, crashStart: 6250 };
}
