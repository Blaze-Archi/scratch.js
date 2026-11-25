// Generates the CLAWD profile picture: a pixel-art Clawd (the Claude Code mascot) winking
// and waving a Scratch green flag.   node assets/avatar/make-avatar.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const U = 16; // one "pixel" of the art = 16px on a 512px canvas (32 x 32 grid)

const ORANGE = '#D97757';
const ORANGE_HI = '#E8916F';
const ORANGE_LO = '#B95E3D';
const INK = '#1F1A17';
const BLUSH = '#F5A98F';
const GREEN = '#4CBF56';
const GREEN_LO = '#389446';
const POLE = '#5B5F66';

const cells = [];
const C = -1; // horizontal offset (cols) to centre the composition
const px = (c, r, color, w = 1, h = 1) => cells.push(`<rect x="${(c + C) * U}" y="${r * U}" width="${w * U}" height="${h * U}" fill="${color}"/>`);

const R = 2; // vertical offset (rows) to centre the composition
// ---- Clawd body (cols 6..19)
px(6, 14 + R, ORANGE, 14, 9);
px(6, 14 + R, ORANGE_HI, 14, 1); // top highlight
px(6, 22 + R, ORANGE_LO, 14, 1); // bottom shade
// left arm resting
px(4, 18 + R, ORANGE, 2, 2);
px(4, 19 + R, ORANGE_LO, 2, 1);
// right arm raised, holding the flag pole
px(20, 17 + R, ORANGE, 2, 2);
px(21, 15 + R, ORANGE, 2, 2);
px(22, 13 + R, ORANGE, 2, 2);
px(22, 14 + R, ORANGE_LO, 2, 1);
// legs
for (const c of [7, 10, 15, 18]) {
  px(c, 23 + R, ORANGE, 1, 2);
  px(c, 24 + R, ORANGE_LO, 1, 1);
}
// eyes: left winks (^), right open (tall slit)
px(8, 18 + R, INK);
px(9, 17 + R, INK, 2, 1);
px(11, 18 + R, INK);
px(15, 16 + R, INK, 2, 3);
// blush
px(7, 20 + R, BLUSH, 2, 1);
px(17, 20 + R, BLUSH, 2, 1);

// ---- green flag (Scratch style) on a pole held by the raised claw
px(23, 4 + R, POLE, 1, 10);
const flagRows = [
  [24, 4, 4],
  [24, 5, 5],
  [24, 6, 5],
  [24, 7, 5],
  [24, 8, 4],
];
for (const [c, r, w] of flagRows) px(c, r + R, GREEN, w, 1);
// wave shading
px(26, 4 + R, GREEN_LO, 1, 1);
px(25, 8 + R, GREEN_LO, 2, 1);
px(28, 5 + R, GREEN_LO, 1, 3);
px(24, 8 + R, GREEN_LO, 2, 1);
// pole knob
px(23, 3 + R, '#E6E6E6', 1, 1);

// ---- sparkles
const sparkle = (c, r, color) => {
  px(c, r - 1, color);
  px(c - 1, r, color, 3, 1);
  px(c, r + 1, color);
};
sparkle(5, 8, '#FFE38A');
sparkle(11, 11, '#FFFFFF');
sparkle(27, 22, '#FFE38A');
px(3, 26, '#FFFFFF');
px(27, 15, '#FFFFFF');
px(18, 9, '#FFFFFF');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512" shape-rendering="crispEdges">
  <defs>
    <radialGradient id="bg" cx="0.47" cy="0.5" r="0.75">
      <stop offset="0" stop-color="#B596FF"/>
      <stop offset="0.55" stop-color="#8A63E8"/>
      <stop offset="1" stop-color="#5B3BC0"/>
    </radialGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.35"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  <circle cx="240" cy="300" r="210" fill="url(#glow)"/>
  <ellipse cx="200" cy="440" rx="150" ry="16" fill="#2A1A5E" fill-opacity="0.35" shape-rendering="geometricPrecision"/>
  <g>${cells.join('')}</g>
</svg>
`;
fs.writeFileSync(path.join(here, 'clawd-avatar.svg'), svg);
console.log('wrote assets/avatar/clawd-avatar.svg');
