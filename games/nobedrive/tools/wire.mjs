// Wireframe snapshots of the physics car (SVG): nodes, beams coloured by bend, springs, tyres.
import fs from 'node:fs';
export function wireSVG(P, { cam = [6, -7, 4], look = null, w = 480, h = 300, title = '' } = {}) {
  P.carFrame();
  const L = look || [P.carX, P.carY, P.carZ + 0.6];
  const C = [L[0] + cam[0], L[1] + cam[1], L[2] + cam[2]];
  let f = [L[0] - C[0], L[1] - C[1], L[2] - C[2]];
  const fl = Math.hypot(...f); f = f.map((v) => v / fl);
  let r = [f[1], -f[0], 0]; const rl = Math.hypot(...r); r = r.map((v) => v / rl);
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const F = 300;
  const proj = (x, y, z) => { const d = [x - C[0], y - C[1], z - C[2]]; const zc = d[0] * f[0] + d[1] * f[1] + d[2] * f[2]; return [w / 2 + (F * (d[0] * r[0] + d[1] * r[1] + d[2] * r[2])) / zc, h / 2 - (F * (d[0] * u[0] + d[1] * u[1] + d[2] * u[2])) / zc, zc]; };
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#dfe8ef"/>`;
  // ground grid
  const gx = Math.round(L[0] / 2) * 2, gy = Math.round(L[1] / 2) * 2;
  for (let i = -12; i <= 12; i += 2) {
    const a = proj(gx + i, gy - 12, 0), b = proj(gx + i, gy + 12, 0), c = proj(gx - 12, gy + i, 0), d = proj(gx + 12, gy + i, 0);
    if (a[2] > 0.5 && b[2] > 0.5) s += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#b9c6cf" stroke-width="1"/>`;
    if (c[2] > 0.5 && d[2] > 0.5) s += `<line x1="${c[0]}" y1="${c[1]}" x2="${d[0]}" y2="${d[1]}" stroke="#b9c6cf" stroke-width="1"/>`;
  }
  // solids: draw plane intersections approximately as their bounding boxes is too much work; show sphere centres
  for (let i = 0; i < P.beamTotal; i++) {
    const a = P.ba[i] - 1, b = P.bb[i] - 1;
    const A = proj(P.px[a], P.py[a], P.pz[a]), B = proj(P.px[b], P.py[b], P.pz[b]);
    const bend = Math.min(1, Math.abs(P.bl[i] - P.bl0[i]) / (P.bl0[i] * 0.15));
    const col = i >= P.beamCount ? '#ff00ff' : `rgb(${Math.round(40 + 215 * bend)},${Math.round(90 - 60 * bend)},${Math.round(160 - 130 * bend)})`;
    s += `<line x1="${A[0].toFixed(1)}" y1="${A[1].toFixed(1)}" x2="${B[0].toFixed(1)}" y2="${B[1].toFixed(1)}" stroke="${col}" stroke-width="${i >= P.beamCount ? 1 : 2}" ${i >= P.beamCount ? 'stroke-dasharray="3 3"' : ''}/>`;
  }
  for (let i = 0; i < P.springCount; i++) {
    const hh = P.sa[i] - 1, b = P.sb[i] - 1, c = b, t = 0;
    const A = proj(P.px[hh], P.py[hh], P.pz[hh]);
    const B = proj(P.px[b] + (P.px[c] - P.px[b]) * t, P.py[b] + (P.py[c] - P.py[b]) * t, P.pz[b] + (P.pz[c] - P.pz[b]) * t);
    s += `<line x1="${A[0]}" y1="${A[1]}" x2="${B[0]}" y2="${B[1]}" stroke="#e08a00" stroke-width="3"/>`;
  }
  for (let w2 = 0; w2 < P.wheelCount; w2++) {
    const k = P.wnode[w2] - 1; const A = proj(P.px[k], P.py[k], P.pz[k]);
    s += `<circle cx="${A[0]}" cy="${A[1]}" r="${(F * P.wrad[w2]) / A[2]}" fill="none" stroke="#222" stroke-width="2"/>`;
  }
  for (let i = 0; i < P.nodeCount; i++) { const A = proj(P.px[i], P.py[i], P.pz[i]); s += `<circle cx="${A[0]}" cy="${A[1]}" r="2.5" fill="#111"/>`; }
  s += `<text x="8" y="18" font-family="monospace" font-size="13">${title}</text></svg>`;
  return s;
}
export function saveSheet(file, svgs, cols = 2) {
  const w = 480, h = 300;
  const rows = Math.ceil(svgs.length / cols);
  let out = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * cols}" height="${h * rows}">`;
  svgs.forEach((s, i) => { out += `<g transform="translate(${(i % cols) * w},${Math.floor(i / cols) * h})">${s.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')}</g>`; });
  fs.writeFileSync(file, out + '</svg>');
}
