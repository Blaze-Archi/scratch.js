// Costume and sound loading for the compiler.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const md5 = (data) => crypto.createHash('md5').update(data).digest('hex');

// An empty 2x2 SVG used when a sprite/stage declares no costumes.
export const EMPTY_SVG =
  '<svg version="1.1" xmlns="http://www.w3.org/2000/svg" width="2" height="2" viewBox="0 0 2 2"></svg>';

function readSvgSize(svgText) {
  const tag = /<svg\b[^>]*>/i.exec(svgText);
  if (!tag) throw new Error('not an SVG document (no <svg> tag)');
  const attr = (name) => {
    const m = new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(tag[0]);
    return m ? m[1] : null;
  };
  const vb = attr('viewBox');
  if (vb) {
    const [x, y, w, h] = vb.trim().split(/[\s,]+/).map(Number);
    if ([x, y, w, h].every(Number.isFinite)) return { x, y, w, h };
  }
  const w = parseFloat(attr('width') || '0');
  const h = parseFloat(attr('height') || '0');
  return { x: 0, y: 0, w, h };
}

function readPngSize(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG file');
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

function readJpegSize(buf) {
  let p = 2;
  while (p < buf.length) {
    if (buf[p] !== 0xff) break;
    const marker = buf[p + 1];
    const len = buf.readUInt16BE(p + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { h: buf.readUInt16BE(p + 5), w: buf.readUInt16BE(p + 7) };
    }
    p += 2 + len;
  }
  throw new Error('could not read JPEG size');
}

function parseWav(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('not a RIFF/WAVE file');
  }
  let p = 12;
  let fmt = null;
  let dataSize = 0;
  while (p + 8 <= buf.length) {
    const id = buf.toString('ascii', p, p + 4);
    const size = buf.readUInt32LE(p + 4);
    if (id === 'fmt ') {
      fmt = {
        format: buf.readUInt16LE(p + 8),
        channels: buf.readUInt16LE(p + 10),
        rate: buf.readUInt32LE(p + 12),
        bits: buf.readUInt16LE(p + 22),
      };
    } else if (id === 'data') {
      dataSize = size;
    }
    p += 8 + size + (size & 1);
  }
  if (!fmt) throw new Error('WAV file has no fmt chunk');
  const frame = Math.max(1, fmt.channels * Math.max(1, fmt.bits / 8));
  return {
    rate: fmt.rate,
    sampleCount: Math.floor(dataSize / frame),
    format: fmt.format === 0x11 ? 'adpcm' : '',
  };
}

function resolveFile(file, baseDir) {
  const full = path.resolve(baseDir, file);
  if (!fs.existsSync(full)) throw new Error(`asset not found: ${file} (looked in ${full})`);
  return full;
}

/**
 * Costume spec forms (all evaluated at compile time):
 *   "path/to/file.svg"
 *   { name, file, center: [x, y], resolution }
 *   { name, svg: "<svg ...>" }           inline SVG text
 */
export function loadCostume(spec, baseDir, fallbackName) {
  if (typeof spec === 'string') spec = { file: spec };
  let data;
  let ext;
  let name = spec.name;
  if (spec.svg != null) {
    data = Buffer.from(String(spec.svg), 'utf8');
    ext = 'svg';
  } else if (spec.file) {
    const full = resolveFile(spec.file, baseDir);
    data = fs.readFileSync(full);
    ext = path.extname(full).slice(1).toLowerCase();
    if (!name) name = path.basename(full, path.extname(full));
  } else {
    throw new Error('costume needs a "file" or an inline "svg"');
  }
  if (!name) name = fallbackName;
  if (ext === 'jpeg') ext = 'jpg';

  let resolution = spec.resolution ?? (ext === 'svg' ? 1 : 2);
  let cx;
  let cy;
  if (ext === 'svg') {
    const s = readSvgSize(data.toString('utf8'));
    cx = s.x + s.w / 2;
    cy = s.y + s.h / 2;
  } else if (ext === 'png' || ext === 'jpg') {
    const s = ext === 'png' ? readPngSize(data) : readJpegSize(data);
    cx = s.w / 2;
    cy = s.h / 2;
  } else {
    throw new Error(`unsupported costume format .${ext} (use svg, png or jpg)`);
  }
  if (Array.isArray(spec.center)) [cx, cy] = spec.center;
  const assetId = md5(data);
  const costume = {
    name,
    dataFormat: ext,
    assetId,
    md5ext: `${assetId}.${ext}`,
    rotationCenterX: cx,
    rotationCenterY: cy,
  };
  if (ext !== 'svg') costume.bitmapResolution = resolution;
  else costume.bitmapResolution = 1;
  return { json: costume, data };
}

/**
 * Sound spec forms:
 *   "path/to/file.wav"
 *   { name, file }
 */
export function loadSound(spec, baseDir, fallbackName) {
  if (typeof spec === 'string') spec = { file: spec };
  if (!spec.file) throw new Error('sound needs a "file"');
  const full = resolveFile(spec.file, baseDir);
  const data = fs.readFileSync(full);
  let ext = path.extname(full).slice(1).toLowerCase();
  if (ext === 'wave') ext = 'wav';
  let meta;
  if (ext === 'wav') meta = parseWav(data);
  else if (ext === 'mp3') meta = { rate: 48000, sampleCount: Math.round((data.length * 8) / 128000 * 48000), format: '' };
  else throw new Error(`unsupported sound format .${ext} (use wav or mp3)`);
  const assetId = md5(data);
  return {
    json: {
      name: spec.name || path.basename(full, path.extname(full)) || fallbackName,
      assetId,
      dataFormat: ext,
      format: meta.format,
      rate: meta.rate,
      sampleCount: meta.sampleCount,
      md5ext: `${assetId}.${ext}`,
    },
    data,
  };
}

export function emptyCostume(name) {
  const data = Buffer.from(EMPTY_SVG, 'utf8');
  const assetId = md5(data);
  return {
    json: {
      name,
      bitmapResolution: 1,
      dataFormat: 'svg',
      assetId,
      md5ext: `${assetId}.svg`,
      rotationCenterX: 1,
      rotationCenterY: 1,
    },
    data,
  };
}
