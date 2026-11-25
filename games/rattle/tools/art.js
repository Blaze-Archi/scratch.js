// Rattle Run artwork: themes, scenery, objects, parallax backgrounds and UI, as SVG.
// World art is written y-up (like the physics) and flipped by the caller.
import { textPath, textWidth } from '../../nobe/tools/font.js';

export const INK = '#1b1b24';
export const r1 = (v) => Math.round(v * 10) / 10;
export const pts = (a) => a.map(([x, y]) => `${r1(x)},${r1(y)}`).join(' ');
export const svg = (w, h, body, defs = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>`;

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ---------------------------------------------------------------- themes
export const THEMES = {
  meadow: {
    sky: ['#4fb6ef', '#bfeaff'],
    far: '#9bcfa9',
    farShade: '#86bf96',
    near: '#5aa86a',
    nearShade: '#4a9659',
    mats: {
      ground: { fill: '#8d5a3b', top: '#5fbf3a', top2: '#87dd55', deep: '#7a4c31', speck: '#a36d4a' },
      rock: { fill: '#8e97a8', top: '#b8c0cc', top2: '#d2d8e0', deep: '#7b8494', speck: '#a3abb9' },
      wood: { fill: '#c98a45', top: '#e0a862', top2: '#f0c07e', deep: '#b0743a', speck: '#a86a33' },
      metal: { fill: '#7d8ba3', top: '#a9b6c9', top2: '#c9d3e0', deep: '#6b7890', speck: '#5d6a80' },
      ice: { fill: '#a9dcf0', top: '#e8f8ff', top2: '#ffffff', deep: '#8ccbe4', speck: '#c8ecfa' },
    },
  },
  desert: {
    sky: ['#ff9f43', '#ffe3a8'],
    far: '#e7b07a',
    farShade: '#d99e68',
    near: '#cf8550',
    nearShade: '#bb7443',
    mats: {
      ground: { fill: '#d69a5c', top: '#f2c88c', top2: '#fbdcab', deep: '#c48749', speck: '#e3ad72' },
      rock: { fill: '#b85c3c', top: '#d97c55', top2: '#e89a72', deep: '#a24f33', speck: '#c76c4a' },
      wood: { fill: '#b9814a', top: '#d9a066', top2: '#ebb985', deep: '#9e6b3b', speck: '#8f5f33' },
      metal: { fill: '#8a8f9c', top: '#b3b8c3', top2: '#d0d4dc', deep: '#767b88', speck: '#666b78' },
      ice: { fill: '#a9dcf0', top: '#e8f8ff', top2: '#ffffff', deep: '#8ccbe4', speck: '#c8ecfa' },
    },
  },
  snow: {
    sky: ['#7ab8dd', '#e6f4ff'],
    far: '#b6c8da',
    farShade: '#a3b7cb',
    near: '#6f8fa6',
    nearShade: '#5f7f96',
    mats: {
      ground: { fill: '#8a7f86', top: '#f4f9ff', top2: '#ffffff', deep: '#776d74', speck: '#9d939a' },
      rock: { fill: '#6c7a89', top: '#e9f2fb', top2: '#ffffff', deep: '#5d6a78', speck: '#7f8d9c' },
      wood: { fill: '#9b6a42', top: '#eef6ff', top2: '#ffffff', deep: '#835736', speck: '#7a5030' },
      metal: { fill: '#7d8ba3', top: '#e9f2fb', top2: '#ffffff', deep: '#6b7890', speck: '#5d6a80' },
      ice: { fill: '#9fd3ee', top: '#dff4ff', top2: '#ffffff', deep: '#84c3e3', speck: '#c2e8fb' },
    },
  },
  night: {
    sky: ['#0d1b3e', '#3b5a8c'],
    far: '#22325a',
    farShade: '#1b2a4d',
    near: '#2a2f4a',
    nearShade: '#22263d',
    mats: {
      ground: { fill: '#4b4f66', top: '#f7c948', top2: '#ffe08a', deep: '#41455a', speck: '#5a5f78' },
      rock: { fill: '#5b6178', top: '#8a91aa', top2: '#a8aec4', deep: '#4f546a', speck: '#6b718a' },
      wood: { fill: '#8f6a4a', top: '#b38a62', top2: '#c9a27a', deep: '#7a5a3e', speck: '#6e5038' },
      metal: { fill: '#6f7f99', top: '#9fb0c8', top2: '#c2d0e2', deep: '#5f6e86', speck: '#52607a' },
      ice: { fill: '#8fc6e6', top: '#d5f0ff', top2: '#ffffff', deep: '#78b5d8', speck: '#b3e0f8' },
    },
  },
};

// ---------------------------------------------------------------- scenery (y-up, base at 0,0)
const circ = (x, y, r, fill, stroke = INK, sw = 2.5) => `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const poly = (a, fill, sw = 2.5) => `<polygon points="${pts(a)}" fill="${fill}" stroke="${INK}" stroke-width="${sw}" stroke-linejoin="round"/>`;
const line = (a, col, w) => `<polyline points="${pts(a)}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

/** Text in the pixel font, centred at (x, y) in a y-up group. */
function text(s, x, y, px, fill) {
  const w = textWidth(s, px);
  return `<g transform="translate(${r1(x - w / 2)} ${r1(y + 3.5 * px)}) scale(1 -1)"><path d="${textPath(s, 0, 0, px)}" fill="${fill}"/></g>`;
}

export function decoArt(d, theme) {
  const s = d.s || 1;
  const T = THEMES[theme];
  let body = '';
  let back = false; // drawn behind the ground
  switch (d.type) {
    case 'tree': {
      back = true;
      if (theme === 'desert') {
        // saguaro cactus
        body = poly([[-6, -4], [-6, 70], [0, 76], [6, 70], [6, -4]], '#4caf50') +
          `<path d="M-6,30 L-18,30 Q-22,30 -22,36 L-22,52 Q-22,56 -18,56 Q-14,56 -14,52 L-14,40 L-6,40 Z" fill="#4caf50" stroke="${INK}" stroke-width="2.5"/>` +
          `<path d="M6,38 L16,38 Q20,38 20,44 L20,58 Q20,62 16,62 Q12,62 12,58 L12,48 L6,48 Z" fill="#4caf50" stroke="${INK}" stroke-width="2.5"/>` +
          line([[0, 6], [0, 68]], '#3d9140', 2);
      } else if (theme === 'snow') {
        body = poly([[-3, -4], [-3, 12], [3, 12], [3, -4]], '#6b4a32') +
          poly([[-24, 10], [0, 44], [24, 10]], '#2f6f5e') + poly([[-19, 34], [0, 64], [19, 34]], '#2f6f5e') + poly([[-13, 56], [0, 82], [13, 56]], '#2f6f5e') +
          `<path d="M-14,40 L0,62 L14,40 L8,42 L0,52 L-8,42 Z" fill="#ffffff" fill-opacity="0.9"/><path d="M-9,61 L0,80 L9,61 L4,63 L0,72 L-4,63 Z" fill="#ffffff" fill-opacity="0.9"/>`;
      } else if (theme === 'night') {
        // street lamp
        body = poly([[-3, -4], [-3, 84], [3, 84], [3, -4]], '#3b4257') + line([[0, 84], [16, 90]], '#3b4257', 5) +
          `<ellipse cx="18" cy="86" rx="9" ry="4" fill="#3b4257" stroke="${INK}" stroke-width="2"/>` +
          `<polygon points="18,84 4,10 40,10" fill="#fff3b0" fill-opacity="0.13"/>` + `<circle cx="18" cy="83" r="3.5" fill="#fff3b0"/>`;
      } else {
        body = poly([[-5, -4], [-4, 34], [4, 34], [5, -4]], '#7a4c2f') + circ(-14, 40, 17, '#3f9e4d') + circ(14, 42, 16, '#3f9e4d') + circ(0, 58, 20, '#4caf50') +
          `<circle cx="-6" cy="62" r="6" fill="#7bd36a"/><circle cx="12" cy="48" r="4" fill="#7bd36a"/>`;
      }
      break;
    }
    case 'bush': {
      back = true;
      const c = theme === 'snow' ? '#e8f1f8' : theme === 'desert' ? '#a3a85a' : theme === 'night' ? '#3a4f4a' : '#4caf50';
      body = circ(-12, 8, 11, c) + circ(12, 8, 10, c) + circ(0, 14, 13, c);
      break;
    }
    case 'sign': {
      back = true;
      const t = d.text || '!';
      const w = Math.max(30, textWidth(t, 2.4) + 16);
      body = poly([[-2.5, -4], [-2.5, 30], [2.5, 30], [2.5, -4]], '#7a5a3e') +
        `<rect x="${r1(-w / 2)}" y="28" width="${r1(w)}" height="26" rx="5" fill="${t === '!' ? '#ffd23f' : '#ffffff'}" stroke="${INK}" stroke-width="2.5"/>` +
        text(t, 0, 41, 2.4, INK);
      break;
    }
    case 'arrow': {
      back = true;
      body = poly([[-2.5, -4], [-2.5, 28], [2.5, 28], [2.5, -4]], '#7a5a3e') + poly([[-16, 30], [6, 30], [6, 24], [18, 38], [6, 52], [6, 46], [-16, 46]], '#ffd23f');
      break;
    }
    case 'pivot': {
      // seesaw post: from the pivot down into the pit
      body = poly([[-7, 0], [-7, -420], [7, -420], [7, 0]], '#7a5a3e') + line([[0, -30], [0, -400]], '#5e432c', 2) + circ(0, 0, 9, '#b0b8c4');
      body += `<circle cx="0" cy="0" r="3" fill="${INK}"/>`;
      break;
    }
    case 'post': {
      body = poly([[-6, 10], [-6, -420], [6, -420], [6, 10]], '#7a5a3e') + circ(0, 2, 5, '#b0b8c4', INK, 2);
      break;
    }
    case 'liftrail': {
      back = true;
      const h = d.h;
      body = `<rect x="-70" y="0" width="8" height="${h}" fill="#5d6a80" stroke="${INK}" stroke-width="2"/><rect x="62" y="0" width="8" height="${h}" fill="#5d6a80" stroke="${INK}" stroke-width="2"/>`;
      for (let y = 10; y < h; y += 24) body += `<rect x="-69" y="${y}" width="6" height="3" fill="#ffd23f"/><rect x="63" y="${y}" width="6" height="3" fill="#ffd23f"/>`;
      break;
    }
    case 'hub': {
      body = poly([[-8, 0], [-14, -420], [14, -420], [8, 0]], '#5d6a80') + circ(0, 0, 10, '#ffd23f') + `<circle cx="0" cy="0" r="3.5" fill="${INK}"/>`;
      break;
    }
    case 'beam': {
      const w = d.w;
      body = poly([[-w / 2 - 10, -4], [w / 2 + 10, -4], [w / 2 + 10, 8], [-w / 2 - 10, 8]], '#7a5a3e') +
        poly([[-w / 2 - 10, 8], [-w / 2 - 16, 300], [-w / 2 - 4, 300], [-w / 2 + 2, 8]], '#6b4e35') + poly([[w / 2 + 10, 8], [w / 2 + 16, 300], [w / 2 + 4, 300], [w / 2 - 2, 8]], '#6b4e35');
      break;
    }
    case 'finish': {
      back = true;
      // pole and checkered flag, plus an arch post on the other side
      let flag = '';
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 3; j++) flag += `<rect x="${3 + i * 9}" y="${88 + j * 8}" width="9" height="8" fill="${(i + j) % 2 ? '#ffffff' : INK}"/>`;
      }
      body = poly([[-3, -4], [-3, 116], [3, 116], [3, -4]], '#dfe3ea') + `<path d="M3,88 L39,88 L39,112 L3,112 Z" fill="#fff"/>${flag}<path d="M3,88 L39,88 L39,112 L3,112 Z" fill="none" stroke="${INK}" stroke-width="2"/>` + circ(0, 118, 4, '#ffd23f', INK, 2);
      break;
    }
    case 'tuft': {
      const c = T.mats.ground.top;
      body = line([[-4, -2], [-6, 7]], c, 2.2) + line([[0, -2], [0, 9]], c, 2.2) + line([[4, -2], [6, 7]], c, 2.2);
      break;
    }
    case 'flower': {
      const col = ['#ff5d8f', '#ffd23f', '#ffffff', '#c77dff'][d.c || 0];
      body = line([[0, -2], [0, 10]], '#3f9e4d', 2) + `<circle cx="0" cy="11" r="3.2" fill="${col}" stroke="${INK}" stroke-width="1.2"/>`;
      break;
    }
    case 'pebble': {
      body = `<ellipse cx="0" cy="1" rx="${r1(5 * s)}" ry="${r1(3.4 * s)}" fill="${T.mats.rock.top}" stroke="${INK}" stroke-width="1.8"/>`;
      break;
    }
    default:
      break;
  }
  return { body, back };
}

// ---------------------------------------------------------------- objects (centred, y-up)
export function objectArt(o, theme) {
  const hw = o.hw;
  const hh = o.hh;
  const M = THEMES[theme].mats;
  switch (o.look) {
    case 'crate': {
      const i = 4;
      return `<rect x="${-hw}" y="${-hh}" width="${2 * hw}" height="${2 * hh}" rx="2" fill="#d08c3f" stroke="${INK}" stroke-width="2.5"/>` +
        `<rect x="${-hw + i}" y="${-hh + i}" width="${2 * (hw - i)}" height="${2 * (hh - i)}" fill="none" stroke="#8a5523" stroke-width="2"/>` +
        line([[-hw + i, -hh + i], [hw - i, hh - i]], '#8a5523', 3) + line([[-hw + i, -hh + i + 3], [hw - i - 3, hh - i]], '#e7a95e', 1.2);
    }
    case 'plank':
    case 'bridge':
    case 'swing': {
      let s = `<rect x="${-hw}" y="${-hh}" width="${2 * hw}" height="${2 * hh}" rx="2" fill="${o.look === 'swing' ? '#e0a862' : '#c98a45'}" stroke="${INK}" stroke-width="2.2"/>`;
      s += line([[-hw + 4, hh * 0.25], [hw - 4, hh * 0.25]], '#e8b06a', 1.4);
      if (o.look !== 'bridge') {
        for (let x = -hw + 14; x < hw - 6; x += 40) s += `<circle cx="${r1(x)}" cy="0" r="1.6" fill="${INK}"/>`;
      }
      return s;
    }
    case 'lift': {
      let s = `<rect x="${-hw}" y="${-hh}" width="${2 * hw}" height="${2 * hh}" rx="2" fill="#7d8ba3" stroke="${INK}" stroke-width="2.2"/>`;
      for (let x = -hw + 6; x < hw - 4; x += 16) s += `<polygon points="${pts([[x, -hh + 2], [x + 8, -hh + 2], [x + 12, hh - 2], [x + 4, hh - 2]])}" fill="#ffd23f"/>`;
      return s;
    }
    case 'spinner': {
      let s = `<rect x="${-hw}" y="${-hh}" width="${2 * hw}" height="${2 * hh}" rx="${hh}" fill="#ff6b6b" stroke="${INK}" stroke-width="2.5"/>`;
      s += line([[-hw + hh, hh * 0.35], [hw - hh, hh * 0.35]], '#ffa8a8', 2);
      return s;
    }
    case 'crumble': {
      const m = M.rock;
      return `<rect x="${-hw}" y="${-hh}" width="${2 * hw}" height="${2 * hh}" rx="3" fill="${m.fill}" stroke="${INK}" stroke-width="2.5"/>` +
        `<rect x="${-hw + 2}" y="${hh - 6}" width="${2 * hw - 4}" height="4" fill="${m.top}"/>` +
        line([[-hw * 0.5, hh], [-hw * 0.2, 0], [-hw * 0.45, -hh]], INK, 1.6) + line([[hw * 0.3, hh], [hw * 0.5, -hh * 0.2]], INK, 1.6);
    }
    case 'boulder': {
      const r = hw;
      const p = [];
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const k = 0.92 + 0.08 * Math.sin(i * 2.7);
        p.push([Math.cos(a) * r * k, Math.sin(a) * r * k]);
      }
      return `<polygon points="${pts(p)}" fill="${M.rock.fill}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>` +
        `<circle cx="${r1(-r * 0.3)}" cy="${r1(r * 0.35)}" r="${r1(r * 0.22)}" fill="${M.rock.top}"/>` + line([[-r * 0.2, -r * 0.5], [r * 0.3, -r * 0.1]], INK, 1.5);
    }
    case 'log': {
      const r = hw;
      return circ(0, 0, r, '#b5793f') + `<circle r="${r1(r * 0.62)}" fill="none" stroke="#8a5523" stroke-width="1.8"/><circle r="${r1(r * 0.3)}" fill="none" stroke="#8a5523" stroke-width="1.8"/>` + line([[0, 0], [r * 0.8, r * 0.2]], '#8a5523', 1.6);
    }
    default:
      return `<rect x="${-hw}" y="${-hh}" width="${2 * hw}" height="${2 * hh}" fill="#f0f"/>`;
  }
}

// ---------------------------------------------------------------- parallax and sky
/** A seamless 480-wide silhouette: sum of sines with whole periods over the width. */
function ridge(w, base, amps, seed, step = 8) {
  const r = rng(seed);
  const ph = amps.map(() => r() * Math.PI * 2);
  const p = [];
  for (let x = 0; x <= w; x += step) {
    let y = base;
    amps.forEach(([k, a], i) => {
      y += a * Math.sin((x / w) * Math.PI * 2 * k + ph[i]);
    });
    p.push([x, y]);
  }
  return p;
}

export function farLayer(theme) {
  const T = THEMES[theme];
  const W = 480;
  const H = 260;
  let body = '';
  if (theme === 'night') {
    // city skyline with lit windows
    const r = rng(11);
    let x = 0;
    while (x < W) {
      const bw = 26 + Math.floor(r() * 30);
      const bh = 70 + Math.floor(r() * 120);
      const w2 = Math.min(bw, W - x);
      body += `<rect x="${x}" y="${H - bh}" width="${w2}" height="${bh}" fill="${r() < 0.5 ? T.far : T.farShade}"/>`;
      for (let wy = H - bh + 10; wy < H - 20; wy += 14) {
        for (let wx = x + 5; wx < x + w2 - 7; wx += 10) if (r() < 0.32) body += `<rect x="${wx}" y="${wy}" width="4" height="6" fill="#ffd98a" fill-opacity="0.8"/>`;
      }
      x += w2;
    }
  } else {
    const amps = theme === 'snow' ? [[2, 40], [5, 22], [9, 8]] : theme === 'desert' ? [[1, 18], [3, 14], [7, 5]] : [[2, 26], [3, 14], [7, 6]];
    const p = ridge(W, 120, amps, theme.length * 7);
    const d = `M0,${H} ${p.map(([x, y]) => `L${r1(x)},${r1(y)}`).join(' ')} L${W},${H} Z`;
    body += `<path d="${d}" fill="${T.far}"/>`;
    if (theme === 'snow') {
      // snow caps on the peaks
      const caps = p.map(([x, y]) => [x, Math.min(y + 26, Math.max(y, 112))]);
      body += `<path d="M0,${r1(caps[0][1])} ${p.map(([x, y]) => `L${r1(x)},${r1(y)}`).join(' ')} ${caps.reverse().map(([x, y]) => `L${r1(x)},${r1(y)}`).join(' ')} Z" fill="#ffffff" fill-opacity="0.85"/>`;
    }
    if (theme === 'desert') {
      // mesas
      for (const [mx, mw, mh] of [[40, 90, 70], [250, 120, 50], [400, 60, 85]]) body += `<path d="M${mx},${H} L${mx + 8},${H - mh} L${mx + mw - 8},${H - mh} L${mx + mw},${H} Z" fill="${T.farShade}"/>`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}</svg>`;
}

export function nearLayer(theme) {
  const T = THEMES[theme];
  const W = 480;
  const H = 200;
  const amps = theme === 'desert' ? [[2, 16], [4, 9]] : [[3, 18], [5, 10], [11, 4]];
  const p = ridge(W, 110, amps, theme.length * 13 + 5);
  let body = `<path d="M0,${H} ${p.map(([x, y]) => `L${r1(x)},${r1(y)}`).join(' ')} L${W},${H} Z" fill="${T.near}"/>`;
  const r = rng(99 + theme.length);
  if (theme === 'meadow') {
    for (let i = 0; i < 14; i++) {
      const x = 10 + i * 34 + r() * 12;
      const y = p[Math.min(p.length - 1, Math.round(x / 8))][1] + 6;
      const R = 9 + r() * 7;
      body += `<rect x="${r1(x - 2)}" y="${r1(y - 10)}" width="4" height="12" fill="${T.nearShade}"/><circle cx="${r1(x)}" cy="${r1(y - R - 6)}" r="${r1(R)}" fill="${T.nearShade}"/>`;
    }
  } else if (theme === 'snow') {
    for (let i = 0; i < 18; i++) {
      const x = 6 + i * 27 + r() * 10;
      const y = p[Math.min(p.length - 1, Math.round(x / 8))][1] + 8;
      const h = 26 + r() * 22;
      body += `<polygon points="${r1(x - h * 0.32)},${r1(y)} ${r1(x)},${r1(y - h)} ${r1(x + h * 0.32)},${r1(y)}" fill="${T.nearShade}"/>`;
    }
  } else if (theme === 'night') {
    for (let i = 0; i < 9; i++) {
      const x = 20 + i * 54 + r() * 14;
      const y = p[Math.min(p.length - 1, Math.round(x / 8))][1];
      body += `<rect x="${r1(x - 1.5)}" y="${r1(y - 50)}" width="3" height="52" fill="${T.nearShade}"/><circle cx="${r1(x)}" cy="${r1(y - 52)}" r="3" fill="#ffd98a" fill-opacity="0.85"/>`;
    }
  } else {
    for (let i = 0; i < 7; i++) {
      const x = 30 + i * 68 + r() * 20;
      const y = p[Math.min(p.length - 1, Math.round(x / 8))][1] + 4;
      body += `<rect x="${r1(x - 3)}" y="${r1(y - 30)}" width="6" height="32" rx="3" fill="${T.nearShade}"/><rect x="${r1(x - 10)}" y="${r1(y - 22)}" width="7" height="4" fill="${T.nearShade}"/><rect x="${r1(x - 10)}" y="${r1(y - 30)}" width="4" height="10" rx="2" fill="${T.nearShade}"/>`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}</svg>`;
}

export function sky(theme) {
  const T = THEMES[theme];
  let extra = '';
  const r = rng(5 + theme.length);
  if (theme === 'night') {
    for (let i = 0; i < 70; i++) extra += `<circle cx="${r1(r() * 480)}" cy="${r1(r() * 230)}" r="${r1(0.6 + r() * 1.3)}" fill="#ffffff" fill-opacity="${r1(0.4 + r() * 0.6)}"/>`;
    extra += `<circle cx="380" cy="70" r="26" fill="#fff6d5"/><circle cx="370" cy="62" r="7" fill="#efe2b8"/><circle cx="390" cy="80" r="4" fill="#efe2b8"/>`;
  } else {
    const sunCol = theme === 'desert' ? '#fff1b8' : '#fffbe0';
    extra += `<circle cx="390" cy="72" r="34" fill="${sunCol}" fill-opacity="0.55"/><circle cx="390" cy="72" r="24" fill="${sunCol}"/>`;
    for (let i = 0; i < 4; i++) {
      const cx = 40 + i * 120 + r() * 40;
      const cy = 40 + r() * 90;
      const s = 0.7 + r() * 0.6;
      extra += `<g transform="translate(${r1(cx)} ${r1(cy)}) scale(${r1(s)})" fill="#ffffff" fill-opacity="0.85"><ellipse cx="0" cy="0" rx="30" ry="11"/><ellipse cx="-12" cy="-8" rx="14" ry="10"/><ellipse cx="10" cy="-10" rx="16" ry="12"/></g>`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${T.sky[0]}"/><stop offset="1" stop-color="${T.sky[1]}"/></linearGradient></defs><rect width="480" height="360" fill="url(#g)"/>${extra}</svg>`;
}
