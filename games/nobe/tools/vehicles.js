// Vehicle definitions for Nobe. Car-local coordinates: x forward, y up, ground at y = 0,
// 25 px per metre.
//
// The pickup is a 1:1 trace of the truck costume from "Alpha physics engine test"
// (Sprite2, costume1) and its tyre (costume2): the same outline, colours, 5 px black strokes,
// tail lamp, headlamp, orange front, tinted cab glass and exhaust. The points below are the
// costume's own coordinates (271.8 x 83.1 px, y down), scaled into the game by SCALE.
//
// Physics mesh
//   nodes:  [x, y, mass]       (costume coordinates)
//   tris:   [a, b, c, paint]   body panels (paint = null: structural only, not drawn)
//   beams:  [a, b, type]       extra beams (frame rails, braces, suspension), or a panel edge's type
//   wheels: hub node, radius, driven
//
// Skin, drawn on top of the mesh in list order and deformed with it: every point is pinned
// to the panel it lies in (barycentric weights), so dents and broken panels carry the
// details along. Layers: 'under' (before the body), 'body' (default), 'over' (last).
//   { fill: [points], col }                 convex polygon
//   { rect: [corner, corner], col }         axis-aligned rectangle (drawn as one fat stroke)
//   { stroke: [points], col, size, closed } polyline
//   { dot: point, col, size }
//   { outline: true, col, size }            the body silhouette (one segment per panel edge)
const BEAM_TYPES = {
  body: { k: 0.9, yield: 0.13, break: 0.42, damp: 0 },
  mount: { k: 0.95, yield: 0.24, break: 0.65, damp: 0 }, // frame rails, arches, suspension mounts
  brace: { k: 0.6, yield: 0.16, break: 0.46, damp: 0 },
  arm: { k: 0.6, yield: 0.8, break: 1.4, damp: 0.25 },
  spring: { k: 0.24, yield: 0.6, break: 1.4, damp: 0.34 },
};

export const SCALE = 0.6;
// costume coordinates of the ground under the tyres and the midpoint between the axles
const GROUND = 98.7;
const MIDX = 147.1;
const T = ([x, y]) => [Math.round((x - MIDX) * SCALE * 1000) / 1000, Math.round((GROUND - y) * SCALE * 1000) / 1000];

const BODY = '#464646';
const INK = '#000000';
const PIPE = '#262626';

const PICKUP = {
  name: 'PICKUP',
  grip: 0.5,
  power: 0.0105, // wheel spin added per substep in 1st gear at full torque
  brake: 0.86,
  engine: {
    idle: 760,
    redline: 6000,
    stall: 2300, // torque converter: full throttle at a standstill holds this RPM
    gears: [4.03, 2.36, 1.53, 1.15, 0.85, 0.67],
    reverse: 3.2,
    final: 3.73,
    pitch: 1,
  },
  nodes: [
    [269.35, 70.69, 1.4], // 0 front, bottom
    [269.31, 41.71, 1.3], // 1 hood, front
    [219.15, 41.3, 1.2], // 2 windshield base
    [182.35, 2.57, 0.8], // 3 roof, front
    [116.79, 2.5, 0.8], // 4 roof, rear
    [116.75, 41.12, 1.0], // 5 cab back
    [2.53, 41.0, 0.9], // 6 bed, rear top
    [2.5, 70.25, 1.1], // 7 rear, bottom
    [51.3, 70.48, 1.0], // 8 rear arch, rear foot
    [62.68, 53.47, 1.0], // 9 rear arch, top rear
    [85.36, 53.58, 1.0], // 10 rear arch, top front
    [97.7, 70.56, 1.1], // 11 rear arch, front foot
    [195.36, 70.58, 1.2], // 12 front arch, rear foot
    [204.76, 52.26, 1.2], // 13 front arch, top rear
    [232.3, 52.4, 1.3], // 14 front arch, top front
    [242.58, 70.65, 1.3], // 15 front arch, front foot
    [146.5, 70.57, 1.3], // 16 rocker, middle
    [75.1, 78.0, 2.5], // 17 rear hub
    [219.1, 78.0, 2.5], // 18 front hub
  ],
  tris: [
    [6, 7, 8, BODY], [6, 8, 9, BODY], [6, 9, 5, BODY], [9, 10, 5, BODY], [10, 11, 5, BODY],
    [5, 11, 16, BODY], [5, 16, 2, BODY], [2, 16, 12, BODY], [2, 12, 13, BODY], [2, 13, 14, BODY],
    [2, 14, 1, BODY], [1, 14, 15, BODY], [1, 15, 0, BODY],
    [5, 2, 3, null], [5, 3, 4, null], // cab: see-through glass, drawn as a costume
  ],
  // Beams listed here that are also panel edges just change that edge's type.
  beams: [
    [8, 11, 'mount'], [12, 15, 'mount'],
    [8, 9, 'mount'], [9, 10, 'mount'], [10, 11, 'mount'], [12, 13, 'mount'], [13, 14, 'mount'], [14, 15, 'mount'],
    [9, 5, 'mount'], [10, 5, 'mount'], [13, 2, 'mount'], [14, 2, 'mount'], [11, 16, 'mount'], [16, 12, 'mount'],
    // cross braces: every fold line is spanned, so panels cannot flip over (mesh inversion)
    [2, 4, 'brace'], [0, 14, 'brace'], [7, 9, 'brace'], [3, 16, 'brace'],
    [1, 12, 'brace'], [2, 15, 'brace'], [1, 13, 'brace'], [6, 10, 'brace'], [8, 5, 'brace'],
    [4, 16, 'brace'], [5, 12, 'brace'], [11, 2, 'brace'],
    [17, 8, 'arm'], [17, 11, 'arm'], [17, 9, 'spring'], [17, 10, 'spring'],
    [18, 12, 'arm'], [18, 15, 'arm'], [18, 13, 'spring'], [18, 14, 'spring'],
  ],
  wheels: [
    { node: 17, r: 20.68, drive: true },
    { node: 18, r: 20.68, drive: true },
  ],
  outline: [0, 15, 14, 13, 12, 16, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1],
  // the cab glass costume: translucent, pinned to the cab back (node 5) along the window line (5 -> 2)
  glass: { pts: [[116.77, 41.15], [116.79, 2.5], [182.35, 2.57], [195.35, 16.2], [195.33, 41.2]], col: '#939393', opacity: 0.2621, from: 5, to: 2 },
  skin: [
    // coloured panels
    // (each rectangle is one stroke as wide as the rectangle; its rounded ends sit under black lines)
    { rect: [[2.5, 41], [17.44, 70.25]], col: '#b70000' }, // tail lamp
    { rect: [[252.27, 41.75], [269.31, 57.88]], col: '#bdbdbd' }, // headlamp
    { rect: [[252.27, 57.88], [269.33, 70.6]], col: '#d58600' }, // orange front
    { fill: [[195.34, 16.2], [219.15, 41.3], [195.33, 41.2]], col: '#939393' }, // windshield
    // black 5 px strokes
    { outline: true, col: INK, size: 5 },
    { stroke: [[217.08, 41.287], [115.463, 41.179]], col: INK, size: 5 }, // window line
    { stroke: [[195.331, 40.907], [195.358, 15.592]], col: INK, size: 5 }, // windshield pillar
    { stroke: [[252.283, 41.803], [252.255, 68.793]], col: INK, size: 5 }, // front lamp edge
    { stroke: [[267.528, 57.885], [253.712, 57.87]], col: INK, size: 5 }, // lamp / bumper split
    { stroke: [[17.456, 41.072], [17.427, 68.704]], col: INK, size: 5 }, // tail lamp edge
    // exhaust
    { stroke: [[4.72, 76.445], [9.556, 70.9]], col: PIPE, size: 2 },
    { dot: [8.109, 78.222], col: PIPE, size: 9.756 },
    { dot: [8.109, 78.222], col: '#6d6d6d', size: 7.756 },
    { stroke: [[11.859, 79.673], [16.717, 72.014]], col: PIPE, size: 2 },
    { stroke: [[10.6, 77.2], [15.4, 70.9]], col: PIPE, size: 4.2 },
    // rear bumper
    { stroke: [[2.901, 71.05], [21.455, 71.05]], col: INK, size: 3.5 },
    // 3D view only: the cab glass as an opaque tinted fill (2D stamps the see-through costume)
    { fill: [[116.77, 41.15], [116.79, 2.5], [182.35, 2.57], [195.35, 16.2], [195.33, 41.2]], col: '#8fa3b2', layer: 'glass' },
  ],
  // light sources for glows (costume coordinates): headlamp, tail lamp
  lights: { head: [261, 49.8], tail: [10, 55.6] },
  // 3D view: the side view is extruded across the truck's width. Each outline edge becomes a
  // face (roof, hood, windshield ...). Unlisted edges are the dark underside and wheel arches.
  rim: { '7-6': 'rear', '6-5': 'bed', '5-4': 'glass', '4-3': 'body', '3-2': 'glass', '2-1': 'body', '1-0': 'front' },
  // painted details on those faces: edge, t along the edge (0..1), z across the truck (-1..1 of
  // the half width), pen size (costume px), colour
  details: [
    { edge: '1-0', t: [0.3, 0.3], z: [-0.88, -0.56], size: 14, col: '#e4e2d2' }, // headlamps
    { edge: '1-0', t: [0.3, 0.3], z: [0.56, 0.88], size: 14, col: '#e4e2d2' },
    { edge: '1-0', t: [0.78, 0.78], z: [-0.86, 0.86], size: 12, col: '#d58600' }, // orange front
    { edge: '7-6', t: [0.14, 0.86], z: [-0.8, -0.8], size: 9, col: '#b70000' }, // tail lamps
    { edge: '7-6', t: [0.14, 0.86], z: [0.8, 0.8], size: 9, col: '#b70000' },
  ],
};

function toLocal(v) {
  const s = SCALE;
  const out = { ...v };
  out.nodes = v.nodes.map(([x, y, m]) => [...T([x, y]), m]);
  out.wheels = v.wheels.map((w) => ({ ...w, r: Math.round(w.r * s * 100) / 100 }));
  out.skin = v.skin.map((p) => {
    const q = { ...p };
    if (p.rect) {
      const [[x0, y0], [x1, y1]] = p.rect;
      const w = Math.abs(x1 - x0);
      const h = Math.abs(y1 - y0);
      const size = Math.min(w, h);
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      const half = Math.max(0.01, (Math.max(w, h) - size) / 2);
      const pts = w > h ? [[cx - half, cy], [cx + half, cy]] : [[cx, cy - half], [cx, cy + half]];
      delete q.rect;
      q.stroke = pts.map(T);
      q.size = Math.round(size * s * 100) / 100;
      return q;
    }
    if (p.fill) q.fill = p.fill.map(T);
    if (p.stroke) q.stroke = p.stroke.map(T);
    if (p.dot) q.dot = T(p.dot);
    if (p.size) q.size = Math.round(p.size * s * 100) / 100;
    return q;
  });
  out.glass = { ...v.glass, pts: v.glass.pts.map(T) };
  out.lights = { head: T(v.lights.head), tail: T(v.lights.tail) };
  return out;
}

export const VEHICLES = [toLocal(PICKUP)];
export { BEAM_TYPES };
