// SVG art for Nobe's desert canyon test track: sky, parallax mesas, plants, rocks, road signs,
// structures, light glows, HUD pieces. Everything is generated, so the project stays small.
import { label, textWidth } from './font.js';
import { heightAt, KICKER, CREEK } from './world.js';

const r1 = (v) => Math.round(v * 10) / 10;
export const svg = (w, h, body, defs = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>`;

function rng(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

// ------------------------------------------------------------------ sky (stage backdrop)
function sky() {
  const r = rng(5);
  let clouds = '';
  for (let i = 0; i < 9; i++) {
    const cx = r() * 480;
    const cy = 40 + r() * 120;
    const w = 50 + r() * 90;
    clouds += `<ellipse cx="${r1(cx)}" cy="${r1(cy)}" rx="${r1(w)}" ry="${r1(3 + r() * 4)}" fill="#fff6ea" fill-opacity="${r1(0.25 + r() * 0.3)}"/>`;
    clouds += `<ellipse cx="${r1(cx + w * 0.3)}" cy="${r1(cy - 3)}" rx="${r1(w * 0.45)}" ry="${r1(2 + r() * 3)}" fill="#ffffff" fill-opacity="${r1(0.2 + r() * 0.25)}"/>`;
  }
  return svg(
    480,
    360,
    `<rect width="480" height="360" fill="url(#g)"/><circle cx="392" cy="232" r="120" fill="url(#h)"/>${clouds}
<circle cx="392" cy="232" r="15" fill="#fff4d6"/>`,
    `<linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#2d5e9e"/><stop offset="0.33" stop-color="#6b9bcc"/><stop offset="0.58" stop-color="#b8d0e2"/>
<stop offset="0.76" stop-color="#efd9b8"/><stop offset="1" stop-color="#f4c38a"/></linearGradient>
<radialGradient id="h" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff0c8" stop-opacity="0.9"/><stop offset="0.25" stop-color="#ffd59a" stop-opacity="0.45"/><stop offset="1" stop-color="#ffcf90" stop-opacity="0"/></radialGradient>`,
  );
}

// ------------------------------------------------------------------ parallax layers (tile every 480 px)
function ridge(w, h, base, amps, seed) {
  let d = `M0 ${h}`;
  for (let x = 0; x <= w; x += 8) {
    let y = base;
    amps.forEach(([a, k, ph], i) => {
      y -= a * Math.sin((2 * Math.PI * k * x) / 480 + ph + seed * i);
    });
    d += `L${x} ${r1(y)}`;
  }
  return d + `L${w} ${h}Z`;
}
/** Flat-topped mesa / butte with talus slopes, lit from the right. */
function mesa(x, w, h, H, lit, shade, talus = 0.35) {
  const t = w * talus;
  const top = H - h;
  const cap = top + Math.min(10, h * 0.18);
  return `<path d="M${r1(x - t)} ${H} L${r1(x)} ${r1(H - h * 0.45)} L${r1(x + 2)} ${r1(cap)} L${r1(x + 4)} ${r1(top)} L${r1(x + w - 4)} ${r1(top)} L${r1(x + w - 2)} ${r1(cap)} L${r1(x + w)} ${r1(H - h * 0.45)} L${r1(x + w + t)} ${H} Z" fill="${shade}"/>
<path d="M${r1(x + w * 0.55)} ${r1(top)} L${r1(x + w - 4)} ${r1(top)} L${r1(x + w - 2)} ${r1(cap)} L${r1(x + w)} ${r1(H - h * 0.45)} L${r1(x + w + t)} ${H} L${r1(x + w * 0.6)} ${H} Z" fill="${lit}"/>
<rect x="${r1(x + 4)}" y="${r1(top)}" width="${r1(w - 8)}" height="2" fill="${lit}" fill-opacity="0.7"/>`;
}
const BASE = 110; // solid ground below each parallax layer, so no sky shows under it
function far() {
  const W = 520;
  const H = 200;
  const tile = (o) => `<g transform="translate(${o} 0)">
${mesa(10, 120, 62, H, '#c3a6a8', '#a98d99')}${mesa(170, 34, 88, H, '#c9a9a7', '#ad8f9a', 0.6)}${mesa(222, 20, 74, H, '#c9a9a7', '#ad8f9a', 0.8)}
${mesa(300, 150, 46, H, '#c3a6a8', '#a98d99')}${mesa(462, 40, 70, H, '#c9a9a7', '#ad8f9a', 0.5)}</g>`;
  return svg(
    W,
    H + BASE,
    `<path d="${ridge(W, H, 150, [[16, 1, 0.3], [9, 3, 1.1], [5, 7, 2.2]], 0.7)}" fill="#c2b3c9"/>${tile(0)}${tile(480)}
<path d="${ridge(W, H, 182, [[6, 2, 2.0], [4, 5, 0.4], [2, 11, 1.5]], 1.3)}" fill="#b49aa4"/>
<rect width="480" height="${H}" fill="url(#haze)"/>
<rect y="${H - 1}" width="${W}" height="${BASE + 1}" fill="#cfb3ac"/>`,
    '<linearGradient id="haze" x1="0" y1="0" x2="0" y2="1"><stop offset="0.5" stop-color="#f3d9bd" stop-opacity="0"/><stop offset="1" stop-color="#f3d9bd" stop-opacity="0.45"/></linearGradient>',
  );
}
function mid() {
  const W = 520;
  const H = 150;
  const r = rng(29);
  let plants = '';
  for (let i = 0; i < 46; i++) {
    const x = r() * 480;
    const y = H - 4 - r() * 26;
    const s = 1.6 + r() * 2.4;
    for (const off of [0, 480]) if (x + off < W + 4) plants += `<ellipse cx="${r1(x + off)}" cy="${r1(y)}" rx="${r1(s * 1.3)}" ry="${r1(s)}"/>`;
  }
  const cliffs = (o) => `<g transform="translate(${o} 0)">
<path d="M40 ${H} L58 ${H - 52} L66 ${H - 70} L120 ${H - 72} L128 ${H - 56} L150 ${H - 46} L170 ${H} Z" fill="#a95a37"/>
<path d="M96 ${H - 71} L120 ${H - 72} L128 ${H - 56} L150 ${H - 46} L170 ${H} L110 ${H} Z" fill="#c8754a"/>
<path d="M60 ${H - 48} H146 M56 ${H - 36} H156 M52 ${H - 24} H162" stroke="#8a4529" stroke-width="2" stroke-opacity="0.6"/>
<path d="M300 ${H} L318 ${H - 40} L326 ${H - 58} L344 ${H - 60} L352 ${H - 44} L380 ${H - 36} L400 ${H} Z" fill="#a95a37"/>
<path d="M336 ${H - 60} L344 ${H - 60} L352 ${H - 44} L380 ${H - 36} L400 ${H} L346 ${H} Z" fill="#c8754a"/>
<path d="M320 ${H - 36} H376 M316 ${H - 24} H386" stroke="#8a4529" stroke-width="2" stroke-opacity="0.6"/></g>`;
  return svg(
    W,
    H + BASE,
    `<path d="${ridge(W, H, 112, [[14, 1, 1.4], [8, 2, 0.2], [4, 6, 2.8]], 0.4)}" fill="#b87a52"/>${cliffs(0)}${cliffs(480)}
<path d="${ridge(W, H, 132, [[7, 2, 0.9], [4, 5, 1.9]], 2.1)}" fill="#a8693f"/><g fill="#56602f">${plants}</g>
<rect width="480" height="${H}" fill="url(#haze)"/><rect y="${H - 1}" width="${W}" height="${BASE + 1}" fill="#a8693f"/>`,
    '<linearGradient id="haze" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3d9bd" stop-opacity="0.35"/><stop offset="1" stop-color="#f3d9bd" stop-opacity="0"/></linearGradient>',
  );
}

// ------------------------------------------------------------------ decorations (origin bottom-middle)
const POST = '#6b5236';
function warning(pict, w = 54, fill = '#f5c518', ink = '#141414') {
  return svg(
    w,
    86,
    `<rect x="${w / 2 - 2}" y="44" width="4" height="42" fill="#8a8f96"/>
<path d="M${w / 2} 2 L${w - 2} ${w / 2} L${w / 2} ${w - 2} L2 ${w / 2} Z" fill="${fill}" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>
<path d="M${w / 2} 5.5 L${w - 5.5} ${w / 2} L${w / 2} ${w - 5.5} L5.5 ${w / 2} Z" fill="none" stroke="${ink}" stroke-width="1.2"/>${pict}`,
  );
}
function deco() {
  const d = {};
  d.garage = svg(
    300,
    150,
    `<rect x="10" y="40" width="280" height="110" fill="#d8c09a"/><rect x="10" y="40" width="280" height="6" fill="#b89d76"/>
<path d="M2 42 L150 8 L298 42 Z" fill="#8c8f93"/>${Array.from({ length: 30 }, (_, i) => `<path d="M${10 + i * 10} ${r1(40 - ((i * 10 + 10 < 150 ? i * 10 + 8 : 288 - i * 10) * 0.23))} V42" stroke="#6f7276" stroke-width="1.2"/>`).join('')}
<rect x="60" y="62" width="130" height="88" fill="#2a2622"/>${Array.from({ length: 6 }, (_, i) => `<rect x="60" y="${62 + i * 4}" width="130" height="2.5" fill="#9a9a9a"/>`).join('')}
<rect x="56" y="58" width="138" height="5" fill="#7a6a52"/>
<rect x="212" y="78" width="54" height="38" fill="#3a4652" stroke="#7a6a52" stroke-width="3"/><rect x="216" y="82" width="22" height="30" fill="#87a3b8" fill-opacity="0.65"/><rect x="241" y="82" width="21" height="30" fill="#87a3b8" fill-opacity="0.5"/>
<rect x="80" y="14" width="140" height="24" rx="3" fill="#2b2b2b"/>${label('NOBE GARAGE', 150 - textWidth('NOBE GARAGE', 2) / 2, 19, 2, '#f5c518', 'rgba(0,0,0,0)')}
<ellipse cx="125" cy="148" rx="50" ry="3" fill="#000" fill-opacity="0.25"/>`,
  );
  d.sign_nobe = svg(
    120,
    92,
    `<rect x="20" y="40" width="6" height="52" fill="${POST}"/><rect x="94" y="40" width="6" height="52" fill="${POST}"/>
<rect x="2" y="2" width="116" height="46" rx="3" fill="#7a4e2c" stroke="#4e3119" stroke-width="3"/>
${label('NOBE', (120 - textWidth('NOBE', 3)) / 2, 8, 3, '#fff2dc', 'rgba(0,0,0,0.35)')}${label('TEST TRACK', (120 - textWidth('TEST TRACK', 1.5)) / 2, 34, 1.5, '#f5d9a8', 'rgba(0,0,0,0)')}`,
  );
  d.sign_bump = warning('<path d="M13 34 Q27 16 41 34 Z" fill="#141414"/><rect x="11" y="33" width="32" height="2.5" fill="#141414"/>');
  d.sign_ramp = warning('<path d="M12 37 L42 21 V37 Z" fill="#141414"/>');
  d.sign_jump = warning(label('JUMP', 27 - textWidth('JUMP', 1.6) / 2, 23, 1.6, '#141414', 'rgba(0,0,0,0)'), 54, '#ff8a1f');
  d.sign_grade = svg(
    54,
    104,
    `<rect x="25" y="44" width="4" height="60" fill="#8a8f96"/>
<path d="M27 2 L52 27 L27 52 L2 27 Z" fill="#f5c518" stroke="#141414" stroke-width="2" stroke-linejoin="round"/>
<path d="M9 36 L45 22 V36 Z" fill="#141414"/><rect x="18" y="17" width="12" height="8" fill="#141414" transform="rotate(-21 24 21)"/>
<circle cx="20" cy="31" r="2.6" fill="#141414"/><circle cx="30" cy="27" r="2.6" fill="#141414"/>
<rect x="9" y="56" width="36" height="20" fill="#f5c518" stroke="#141414" stroke-width="1.6"/>${label('8%', 27 - textWidth('8%', 1.8) / 2, 60, 1.8, '#141414', 'rgba(0,0,0,0)')}`,
  );
  d.sign_55 = svg(
    44,
    100,
    `<rect x="20" y="50" width="4" height="50" fill="#8a8f96"/><rect x="2" y="2" width="40" height="52" rx="3" fill="#fafafa" stroke="#141414" stroke-width="2"/>
${label('SPEED', 22 - textWidth('SPEED', 1) / 2, 7, 1, '#141414', 'rgba(0,0,0,0)')}${label('LIMIT', 22 - textWidth('LIMIT', 1) / 2, 16, 1, '#141414', 'rgba(0,0,0,0)')}${label('55', 22 - textWidth('55', 3) / 2, 27, 3, '#141414', 'rgba(0,0,0,0)')}`,
  );
  d.sign_crash = svg(
    120,
    90,
    `<rect x="20" y="44" width="6" height="46" fill="#8a8f96"/><rect x="94" y="44" width="6" height="46" fill="#8a8f96"/>
<rect x="2" y="2" width="116" height="44" rx="5" fill="#1d1d1d" stroke="#f5c518" stroke-width="4"/>${label('CRASH', 15, 8, 2.4, '#f5c518', 'rgba(0,0,0,0)')}${label('TEST >', 24, 27, 2, '#fff', 'rgba(0,0,0,0)')}`,
  );
  d.sign_rail = svg(
    50,
    84,
    `<rect x="23" y="16" width="4" height="68" fill="#8a8f96"/>
<g transform="rotate(35 25 18)"><rect x="1" y="14" width="48" height="8" fill="#fafafa" stroke="#141414" stroke-width="1.5"/></g>
<g transform="rotate(-35 25 18)"><rect x="1" y="14" width="48" height="8" fill="#fafafa" stroke="#141414" stroke-width="1.5"/></g>
<rect x="10" y="40" width="30" height="3" fill="#2a2a2a"/><circle cx="15" cy="46" r="4.5" fill="#d92b2b"/><circle cx="35" cy="46" r="4.5" fill="#5a1414"/>`,
  );
  let wire = '';
  for (const y of [8, 17, 26]) wire += `<path d="M0 ${y} Q45 ${y + 3} 90 ${y}" fill="none" stroke="#5e5a55" stroke-width="0.9"/>`;
  d.fence = svg(90, 40, `${wire}<rect x="1" y="2" width="4" height="38" fill="${POST}"/><rect x="45" y="5" width="3" height="35" fill="#7d6243"/>`);
  d.guardrail = svg(
    120,
    34,
    `${[8, 68].map((x) => `<rect x="${x}" y="10" width="5" height="24" fill="#5d6168"/>`).join('')}
<path d="M0 6 H120 V20 H0 Z" fill="#b8bec5"/><path d="M0 10 H120 M0 16 H120" stroke="#7d848c" stroke-width="2"/><rect y="6" width="120" height="1.5" fill="#e6eaee"/>
${[10, 70].map((x) => `<circle cx="${x}" cy="13" r="1.3" fill="#5d6168"/>`).join('')}`,
  );
  d.pole = svg(
    46,
    170,
    `<rect x="20" y="8" width="6" height="162" fill="#6b5236"/><rect x="2" y="18" width="42" height="5" fill="#5a4329"/>
${[6, 20, 40].map((x) => `<rect x="${x - 1.5}" y="12" width="3" height="7" fill="#d9d9d9"/>`).join('')}<rect x="19" y="40" width="8" height="12" rx="2" fill="#8c9096"/>`,
  );
  d.juniper = svg(
    40,
    34,
    `<rect x="18" y="22" width="3" height="12" fill="#5a4329"/>
<ellipse cx="20" cy="17" rx="17" ry="12" fill="#3f5228"/><ellipse cx="13" cy="20" rx="9" ry="7" fill="#4c6230"/><ellipse cx="26" cy="13" rx="9" ry="7" fill="#56703a"/><ellipse cx="20" cy="9" rx="7" ry="5" fill="#617c42"/>`,
  );
  d.sage = svg(26, 12, '<ellipse cx="9" cy="8" rx="8" ry="4.5" fill="#7f8a62"/><ellipse cx="17" cy="7" rx="8" ry="5" fill="#939e75"/><ellipse cx="13" cy="5" rx="5" ry="3.5" fill="#a5af86"/>');
  d.rock_s = svg(26, 10, '<path d="M1 10 L5 4 L11 1 L18 3 L24 7 L25 10 Z" fill="#a8653e"/><path d="M5 4 L11 1 L14 5 L8 7 Z" fill="#c98454"/>');
  d.rock_m = svg(44, 22, '<path d="M1 22 L4 12 L12 4 L24 1 L34 5 L41 13 L43 22 Z" fill="#9c5a36"/><path d="M12 4 L24 1 L28 9 L16 13 L6 15 Z" fill="#c27b4c"/><path d="M30 8 L41 13 L43 22 L34 22 Z" fill="#7f4529"/>');
  d.cone = svg(22, 26, '<path d="M8 2h6l7 22H1z" fill="#ff7a1a"/><path d="M6 10h10l1.4 5H4.6z" fill="#fff"/><rect y="22" width="22" height="4" rx="1" fill="#e0610d"/>');
  d.tires = svg(34, 42, [0, 1, 2, 3].map((i) => `<rect x="1" y="${32 - i * 10}" width="32" height="10" rx="4" fill="#1d1e21"/><rect x="5" y="${34 - i * 10}" width="24" height="2" fill="#2d2f33"/>`).join(''));
  d.marker = svg(
    40,
    70,
    `<rect x="4" y="2" width="3" height="68" fill="#555"/>
<path d="M7 3h30v20H7z" fill="#fff"/>${[0, 1, 2, 3, 4].map((c) => [0, 1].map((rr) => ((c + rr) % 2 ? '' : `<rect x="${7 + c * 6}" y="${3 + rr * 10}" width="6" height="10" fill="#222"/>`)).join('')).join('')}`,
  );
  return d;
}

// ------------------------------------------------------------------ structures (origin bottom-left)
function kicker() {
  const { x0, x1 } = KICKER;
  const w = x1 - x0;
  const H = Math.ceil(KICKER.top) + 2;
  const Y = (y) => r1(H - y);
  let surf = '';
  for (let i = 0; i <= 40; i++) {
    const x = x0 + (w * i) / 40;
    surf += `${i ? 'L' : 'M'}${r1(x - x0)} ${Y(heightAt(x))}`;
  }
  let frame = '';
  for (let x = x0 + 40; x < x1; x += 40) {
    const yt = heightAt(x);
    if (yt > 6) frame += `<rect x="${r1(x - x0 - 3)}" y="${Y(yt) + 2}" width="6" height="${r1(yt - 2)}" fill="#7a5530"/>`;
    const xp = x - 40;
    const yp = heightAt(xp);
    if (yt > 10) frame += `<path d="M${r1(xp - x0)} ${H} L${r1(x - x0)} ${Y(yt) + 4}" stroke="#6a4826" stroke-width="3"/>`;
    if (yp > 10) frame += `<path d="M${r1(xp - x0)} ${Y(yp) + 4} L${r1(x - x0)} ${H}" stroke="#6a4826" stroke-width="3"/>`;
  }
  const body = `<path d="${surf} L${w} ${H} L0 ${H} Z" fill="#3b2a1a" fill-opacity="0.35"/>${frame}
<path d="${surf}" fill="none" stroke="#c49a62" stroke-width="5"/><path d="${surf}" fill="none" stroke="#8d6535" stroke-width="5" stroke-dasharray="1 9"/>
<path d="${surf}" fill="none" stroke="#e2bf8a" stroke-width="1.2" transform="translate(0 -2)"/>
<rect x="${w - 6}" y="${Y(KICKER.top)}" width="6" height="${KICKER.top}" fill="#7a5530"/>`;
  return { svg: svg(w, H, body), center: [0, H] };
}
function structures() {
  const s = {};
  s.kicker = kicker();
  const ww = CREEK.x1 - CREEK.x0;
  const wh = CREEK.water - CREEK.bottom;
  s.water = {
    svg: svg(ww, wh, `<rect width="${ww}" height="${wh}" fill="#3f7e96" fill-opacity="0.8"/><rect width="${ww}" height="2" fill="#bfe6f2" fill-opacity="0.85"/>
${[30, 110, 190, 270, 330].map((x) => `<rect x="${x}" y="6" width="26" height="1.4" fill="#bfe6f2" fill-opacity="0.45"/>`).join('')}`),
    center: [0, wh],
  };
  s.boulder = {
    svg: svg(80, 18, '<path d="M2 18 C8 6 22 0 40 1 C58 2 72 7 78 18 Z" fill="#a8653e"/><path d="M10 10 C20 3 34 2 44 3 C36 6 24 9 14 13 Z" fill="#c98454"/><path d="M58 6 C68 9 74 13 78 18 H60 Z" fill="#7f4529"/><path d="M28 12 l6 -3 M48 9 l5 2" stroke="#6b3a22" stroke-width="1.2"/>'),
    center: [0, 18],
  };
  let ties = '';
  for (let x = 2; x < 96; x += 9) ties += `<rect x="${x}" y="6" width="6" height="4" fill="#5a4330"/>`;
  s.rails = { svg: svg(100, 10, `<rect y="7" width="100" height="3" fill="#7a6e62"/>${ties}<rect x="0" y="3" width="100" height="2.2" fill="#b3b8bd"/><rect x="0" y="5" width="100" height="1" fill="#555b61"/>`), center: [0, 10] };
  return s;
}

/** Boxes with collision (origin bottom-middle). */
function props() {
  let blocks = '';
  for (let r = 0; r < 5; r++) {
    const off = r % 2 ? -17.5 : 0;
    for (let c = 0; c < 3; c++) blocks += `<rect x="${off + c * 35}" y="${r * 26}" width="35" height="26" fill="none" stroke="#8d8b84" stroke-width="1.5"/>`;
  }
  return {
    wall: [
      70,
      134,
      `<rect width="70" height="134" fill="#c4c1b8"/>${blocks}<rect y="110" width="70" height="20" fill="#f5c518"/>${Array.from({ length: 8 }, (_, i) => `<path d="M${-20 + i * 14} 130 l20 -20 h7 l-20 20z" fill="#1a1a1a"/>`).join('')}
<rect width="70" height="134" fill="none" stroke="#77756e" stroke-width="3"/><rect y="130" width="70" height="4" fill="#77756e"/>`,
    ],
  };
}

// ------------------------------------------------------------------ effects
function glow(color, r = 12) {
  return svg(r * 2, r * 2, `<circle cx="${r}" cy="${r}" r="${r}" fill="url(#g)"/>`, `<radialGradient id="g"><stop offset="0" stop-color="${color}" stop-opacity="0.95"/><stop offset="0.35" stop-color="${color}" stop-opacity="0.45"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`);
}
function shadow() {
  return svg(200, 16, '<ellipse cx="100" cy="8" rx="100" ry="8" fill="url(#s)"/>', '<radialGradient id="s"><stop offset="0" stop-color="#2a1608" stop-opacity="0.55"/><stop offset="0.7" stop-color="#2a1608" stop-opacity="0.3"/><stop offset="1" stop-color="#2a1608" stop-opacity="0"/></radialGradient>');
}
function puff(color) {
  return svg(20, 20, `<circle cx="10" cy="10" r="10" fill="url(#p)"/>`, `<radialGradient id="p"><stop offset="0" stop-color="${color}" stop-opacity="0.75"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`);
}
function vignette() {
  return svg(480, 360, '<rect width="480" height="360" fill="url(#v)"/>', '<radialGradient id="v" cx="0.5" cy="0.48" r="0.72"><stop offset="0.6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.38"/></radialGradient>');
}

// ------------------------------------------------------------------ HUD
/** Seven-segment digits (dashboard style), 11 x 18, slanted. */
const SEG = { a: [2, 1, 8, 1], b: [9, 2, 9, 8], c: [9, 10, 9, 16], d: [2, 17, 8, 17], e: [1, 10, 1, 16], f: [1, 2, 1, 8], g: [2, 9, 8, 9] };
const DIGITS = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g', R: 'efa', N: 'cegab', P: 'abfeg', D: 'bcdeg' };
function segDigit(ch, color = '#f4f7fa') {
  let on = '';
  let off = '';
  for (const [k, [x1, y1, x2, y2]] of Object.entries(SEG)) {
    const seg = `<path d="M${x1} ${y1} L${x2} ${y2}" stroke-linecap="round"/>`;
    if (DIGITS[ch].includes(k)) on += seg;
    else off += seg;
  }
  return svg(13, 19, `<g transform="translate(1.5 0.5) skewX(-8)"><g stroke="#ffffff" stroke-opacity="0.08" stroke-width="2.2">${off}</g><g stroke="${color}" stroke-width="2.2">${on}</g></g>`);
}
function gauge() {
  const R = 46;
  const C = R + 2;
  let ticks = '';
  for (let i = 0; i <= 28; i++) {
    const rpm = i * 250;
    const a = ((-225 + (rpm / 7000) * 270) * Math.PI) / 180;
    const major = i % 4 === 0;
    const r0 = major ? R - 9 : R - 5;
    const col = rpm >= 6000 ? '#ff5a4a' : '#e8edf2';
    ticks += `<line x1="${r1(C + Math.cos(a) * r0)}" y1="${r1(C + Math.sin(a) * r0)}" x2="${r1(C + Math.cos(a) * (R - 2))}" y2="${r1(C + Math.sin(a) * (R - 2))}" stroke="${col}" stroke-width="${major ? 2 : 1}"/>`;
    if (major && rpm > 0 && rpm < 7000) {
      const t = String(rpm / 1000);
      const lr = R - 15;
      ticks += label(t, r1(C + Math.cos(a) * lr - 2.5), r1(C + Math.sin(a) * lr - 3.5), 1, col, 'rgba(0,0,0,0)');
    }
  }
  const a0 = ((-225 + (6000 / 7000) * 270) * Math.PI) / 180;
  const a1 = ((-225 + 270) * Math.PI) / 180;
  const red = `<path d="M${r1(C + Math.cos(a0) * (R - 1.5))} ${r1(C + Math.sin(a0) * (R - 1.5))} A${R - 1.5} ${R - 1.5} 0 0 1 ${r1(C + Math.cos(a1) * (R - 1.5))} ${r1(C + Math.sin(a1) * (R - 1.5))}" fill="none" stroke="#e0402f" stroke-width="3"/>`;
  return svg(
    C * 2,
    C * 2,
    `<circle cx="${C}" cy="${C}" r="${R + 1}" fill="#0c1014" fill-opacity="0.78" stroke="#ffffff" stroke-opacity="0.28" stroke-width="2"/>${red}${ticks}
${label('KM/H', C - textWidth('KM/H', 1) / 2, C + 30, 1, '#8fa3b5', 'rgba(0,0,0,0)')}`,
  );
}

export function buildArt() {
  return { sky: sky(), far: far(), mid: mid(), deco: deco(), structs: structures(), props: props(), glow, shadow: shadow(), puff, vignette: vignette(), segDigit, DIGITS, gauge: gauge() };
}
