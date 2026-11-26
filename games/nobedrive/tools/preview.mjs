// SVG preview of the game's 3D view, made with the same camera model, culling, draw order and
// colour effects as the Scratch renderer. Used to check the truck (and world) from any angle.
import { buildTruck } from './truck-build.mjs';

export const FOCAL = 343; // pixels: 70 degree horizontal field of view on the 480 px stage
export const STAGE_W = 480;
export const STAGE_H = 360;

// ------------------------------------------------------------------ Scratch's colour effects
const SET_RGB = { white: [1, 1, 1], pastel: [1, 0.62, 0.62], vivid: [1, 0.22, 0.22] };
function rgb2hsv([r, g, b]) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d > 0) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h / 6 + 1) % 1, mx === 0 ? 0 : d / mx, mx];
}
function hsv2rgb([h, s, v]) {
  const i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][((i % 6) + 6) % 6];
}
/** The colour a costume of `set` shows with the colour effect `hue` and brightness effect `bright`. */
export function effectColor(set, hue, bright) {
  let c = SET_RGB[set];
  if (hue) {
    let hsv = rgb2hsv(c);
    if (hsv[2] < 0.055) hsv = [0, 1, 0.055];
    else if (hsv[1] < 0.09) hsv = [0, 0.09, hsv[2]];
    hsv[0] = (hsv[0] + hue / 200) % 1;
    c = hsv2rgb(hsv);
  }
  c = c.map((v) => Math.min(1, Math.max(0, v + bright / 100)));
  return `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`;
}

// ------------------------------------------------------------------ camera
export function makeCamera(cx, cy, cz, yawDeg, pitchDeg) {
  const ps = Math.sin((yawDeg * Math.PI) / 180), pc = Math.cos((yawDeg * Math.PI) / 180);
  const ts = Math.sin((pitchDeg * Math.PI) / 180), tc = Math.cos((pitchDeg * Math.PI) / 180);
  return {
    pos: [cx, cy, cz],
    r: [pc, -ps, 0],
    f: [ps * tc, pc * tc, -ts],
    u: [ps * ts, pc * ts, tc],
  };
}
export function toCam(cam, p) {
  const d = [p[0] - cam.pos[0], p[1] - cam.pos[1], p[2] - cam.pos[2]];
  return [d[0] * cam.r[0] + d[1] * cam.r[1] + d[2] * cam.r[2], d[0] * cam.u[0] + d[1] * cam.u[1] + d[2] * cam.u[2], d[0] * cam.f[0] + d[1] * cam.f[1] + d[2] * cam.f[2]];
}
export const scr = (c) => [STAGE_W / 2 + (FOCAL * c[0]) / c[2], STAGE_H / 2 - (FOCAL * c[1]) / c[2]];

const T = buildTruck();
export { T as TRUCK };

/** Draw the truck (physics positions in P) into SVG elements. */
export function truckSVG(P, cam, sun = [-0.45, -0.35, 0.82], frameAxes = null) {
  const out = [];
  const node = (i) => [P.px[i], P.py[i], P.pz[i]];
  const wp = T.verts.map((v) => [0, 1, 2].map((k) => v.pin.reduce((s, [i, w]) => s + w * node(i)[k], 0)));
  const cp = wp.map((p) => toCam(cam, p));
  const sp = cp.map(scr);
  const vis = (ids) => {
    if (ids.some((i) => cp[i][2] < 0.3)) return false;
    const [a, b, c] = ids.map((i) => sp[i]);
    // screen y is down here: front faces are clockwise
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0;
  };
  // the car's axes (for shading with the rest normals and the wheels)
  P.carFrame();
  const R = frameAxes || { r: [P.rgtX, P.rgtY, P.rgtZ], f: [P.fwdX, P.fwdY, P.fwdZ], u: [P.upX, P.upY, P.upZ] };
  const world = (n) => [0, 1, 2].map((k) => R.r[k] * n[0] + R.f[k] * n[1] + R.u[k] * n[2]);
  const quadVisible = T.quads.map((q) => vis([q.ids[0], q.ids[1], q.ids[2]]) || vis([q.ids[0], q.ids[2], q.ids[3]]));
  const drawQuad = (qi) => {
    const q = T.quads[qi];
    const m = T.materials[q.mat];
    const n = world(q.n);
    const lit = Math.max(-1, Math.min(1, n[0] * sun[0] + n[1] * sun[1] + n[2] * sun[2]));
    const col = effectColor(m.set, m.hue, m.bright + m.shade * lit);
    for (let t = q.tris[0]; t < q.tris[1]; t++) {
      const ids = T.tris[t].v;
      if (!vis(ids)) continue;
      out.push(`<polygon points="${ids.map((i) => sp[i].map((v) => v.toFixed(1)).join(',')).join(' ')}" fill="${col}" stroke="${col}" stroke-width="0.8"/>`);
    }
  };
  // wheels: seen from the side -> after the body; from ahead or behind -> before it
  const camCar = (() => { const d = [cam.pos[0] - P.carX, cam.pos[1] - P.carY, cam.pos[2] - P.carZ]; return [d[0] * R.r[0] + d[1] * R.r[1] + d[2] * R.r[2], d[0] * R.f[0] + d[1] * R.f[1] + d[2] * R.f[2]]; })();
  const sideView = Math.abs(camCar[0]) > 0.7 * Math.abs(camCar[1]);
  const nearSide = camCar[0] < 0 ? 'L' : 'R';
  const wheel = (w) => {
    const k = P.wnode[w] - 1;
    const c = toCam(cam, node(k));
    if (c[2] < 0.5) return;
    const [x, y] = scr(c);
    const r = (FOCAL * P.wrad[w]) / c[2];
    // axle direction on screen and how much of the face shows
    let a = R.r;
    if (P.wsteer[w] === 1) {
      const s = Math.sin((P.steerAngle * Math.PI) / 180), co = Math.cos((P.steerAngle * Math.PI) / 180);
      a = [0, 1, 2].map((i) => R.r[i] * co - R.f[i] * s);
    }
    const d = [0, 1, 2].map((i) => node(k)[i] - cam.pos[i]);
    const dl = Math.hypot(...d);
    const ca = Math.abs(a[0] * d[0] + a[1] * d[1] + a[2] * d[2]) / dl;
    const ac = toCam(cam, [node(k)[0] + a[0], node(k)[1] + a[1], node(k)[2] + a[2]]);
    const as = scr(ac);
    const ang = (Math.atan2(as[1] - y, as[0] - x) * 180) / Math.PI;
    const tw = (FOCAL * 0.26 * Math.sqrt(1 - ca * ca)) / c[2];
    out.push(`<g transform="translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${ang.toFixed(1)})"><rect x="${-tw / 2}" y="${-r}" width="${tw}" height="${2 * r}" fill="#111"/><ellipse cx="${-tw / 2}" cy="0" rx="${(r * ca).toFixed(1)}" ry="${r.toFixed(1)}" fill="#151515" stroke="#000" stroke-width="${(r * 0.12).toFixed(1)}"/><ellipse cx="${-tw / 2}" cy="0" rx="${(r * ca * 0.55).toFixed(1)}" ry="${(r * 0.55).toFixed(1)}" fill="#6b6b6b"/></g>`);
  };
  const wheelSide = (w) => (P.wnode[w] - 1 === 20 || P.wnode[w] - 1 === 22 ? 'L' : 'R');
  T.quads.forEach((q, i) => { if (q.group === 'under') drawQuad(i); });
  for (let w = 0; w < P.wheelCount; w++) if (!(sideView && wheelSide(w) === nearSide)) wheel(w);
  for (const g of ['bed', 'side', 'body']) T.quads.forEach((q, i) => { if (q.group === g) drawQuad(i); });
  if (sideView) {
    T.quads.forEach((q, i) => { if (q.group === 'arch' && q.side === nearSide) drawQuad(i); });
    for (let w = 0; w < P.wheelCount; w++) if (wheelSide(w) === nearSide) wheel(w);
  }
  T.quads.forEach((q, i) => { if (q.group === 'cab') drawQuad(i); });
  // outlines: 0.1 m black lines (5 costume px)
  for (const o of T.outlines) {
    if (!o.faces.some((f) => quadVisible[f])) continue;
    for (let k = 0; k + 1 < o.p.length; k++) {
      const a = o.p[k], b = o.p[k + 1];
      if (cp[a][2] < 0.3 || cp[b][2] < 0.3) continue;
      const w = (FOCAL * 0.1) / ((cp[a][2] + cp[b][2]) / 2);
      out.push(`<line x1="${sp[a][0].toFixed(1)}" y1="${sp[a][1].toFixed(1)}" x2="${sp[b][0].toFixed(1)}" y2="${sp[b][1].toFixed(1)}" stroke="#000" stroke-width="${w.toFixed(2)}" stroke-linecap="round"/>`);
    }
  }
  for (const l of T.lamps) {
    if (!l.faces.some((f) => quadVisible[f])) continue;
    const [a, b] = l.p;
    if (cp[a][2] < 0.3 || cp[b][2] < 0.3) continue;
    const w = (FOCAL * l.w) / ((cp[a][2] + cp[b][2]) / 2);
    out.push(`<line x1="${sp[a][0].toFixed(1)}" y1="${sp[a][1].toFixed(1)}" x2="${sp[b][0].toFixed(1)}" y2="${sp[b][1].toFixed(1)}" stroke="${l.rgb}" stroke-width="${w.toFixed(2)}" stroke-linecap="round"/>`);
  }
  return out.join('');
}

export function groundSVG(cam, cx, cy) {
  let s = '';
  for (let i = -30; i <= 30; i += 3) {
    for (const [a, b] of [[[cx + i, cy - 30, 0], [cx + i, cy + 30, 0]], [[cx - 30, cy + i, 0], [cx + 30, cy + i, 0]]]) {
      let A = toCam(cam, a), B = toCam(cam, b);
      if (A[2] < 0.5 && B[2] < 0.5) continue;
      if (A[2] < 0.5) { const t = (0.5 - A[2]) / (B[2] - A[2]); A = A.map((v, k) => v + (B[k] - v) * t); }
      if (B[2] < 0.5) { const t = (0.5 - B[2]) / (A[2] - B[2]); B = B.map((v, k) => v + (A[k] - v) * t); }
      const p = scr(A), q = scr(B);
      s += `<line x1="${p[0].toFixed(1)}" y1="${p[1].toFixed(1)}" x2="${q[0].toFixed(1)}" y2="${q[1].toFixed(1)}" stroke="#7fa35a" stroke-width="1"/>`;
    }
  }
  return s;
}

export function frameSVG(body, title = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${STAGE_W}" height="${STAGE_H}" viewBox="0 0 ${STAGE_W} ${STAGE_H}"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8ec5ea"/><stop offset="0.5" stop-color="#cfe6f2"/><stop offset="0.5" stop-color="#8fbf63"/><stop offset="1" stop-color="#6e9e45"/></linearGradient></defs><rect width="${STAGE_W}" height="${STAGE_H}" fill="url(#sky)"/>${body}<text x="8" y="18" font-family="monospace" font-size="13">${title}</text></svg>`;
}
