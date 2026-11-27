// The project thumbnail: a screenshot of the game (taken in photo mode) with the title over it.
//   node games/nobedrive/tools/thumbnail.mjs shot.png out.png
// Writes a 480 x 360 PNG: the size of the Scratch stage. Needs Playwright's Chromium.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { label, textWidth } from '../../nobe/tools/font.js';

const require = createRequire(import.meta.url);
const [shot, out] = process.argv.slice(2);
if (!shot || !out) throw new Error('usage: thumbnail.mjs shot.png out.png');

const W = 480;
const H = 360;
const bg = `data:image/png;base64,${fs.readFileSync(shot).toString('base64')}`;
let o = '';
// darker bands at the top and the bottom so the words stand out
o += `<defs><linearGradient id="top" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0c1014" stop-opacity="0.78"/><stop offset="1" stop-color="#0c1014" stop-opacity="0"/></linearGradient>
<linearGradient id="bot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0c1014" stop-opacity="0"/><stop offset="1" stop-color="#0c1014" stop-opacity="0.75"/></linearGradient></defs>`;
o += `<rect width="${W}" height="118" fill="url(#top)"/><rect y="${H - 86}" width="${W}" height="86" fill="url(#bot)"/>`;
// title
const px = 6.2;
const tw = textWidth('NOBE DRIVE', px);
const x0 = (W - tw) / 2;
o += label('NOBE', x0, 16, px, '#f2d44a', 'rgba(0,0,0,0.85)');
o += label('DRIVE', x0 + 5 * 6 * px, 16, px, '#ffffff', 'rgba(0,0,0,0.85)');
const tag = '3D NODE-BEAM FREE ROAM';
o += label(tag, (W - textWidth(tag, 2)) / 2, 66, 2, '#9fd8ff', 'rgba(0,0,0,0.85)');
// the two maps, as chips at the bottom
const chip = (text, x, y, col) => {
  const w = textWidth(text, 2) + 20;
  return `<rect x="${x}" y="${y}" width="${w}" height="30" rx="9" fill="#0c1014" fill-opacity="0.8" stroke="${col}" stroke-width="2.5"/>${label(text, x + 10, y + 8, 2, col, 'rgba(0,0,0,0)')}`;
};
o += chip('GRIDMAP', 14, H - 44, '#f2d44a');
o += chip('CITY', 14 + textWidth('GRIDMAP', 2) + 20 + 10, H - 44, '#c6f2a8');
const side = 'CRASH - JUMP - EXPLORE';
o += label(side, W - 14 - textWidth(side, 1.7), H - 34, 1.7, '#ffffff', 'rgba(0,0,0,0.85)');
const svgDoc = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><image href="${bg}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/>${o}</svg>`;

const { chromium } = require('playwright');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await page.setContent(`<html><body style="margin:0">${svgDoc}</body></html>`);
await page.waitForTimeout(300);
await page.screenshot({ path: out, clip: { x: 0, y: 0, width: W, height: H } });
await browser.close();
console.log(`wrote ${out}`);
