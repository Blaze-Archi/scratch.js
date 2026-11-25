// Vehicle definitions for Nobe (car-local coordinates: x forward, y up, 1 unit = 1 px).
//   nodes:  [x, y, mass]
//   beams:  [a, b, type]  (triangle edges are added automatically as "body" beams)
//   tris:   [a, b, c, colour]  colour: 'paint' | 'glass' | 'dark' | 'trim'
//   lines:  [a, b, penSize, colour]   extra strokes drawn along beams (pillars, roll cages)
//   wheels: hub node, radius, driven
const BEAM_TYPES = {
  body: { k: 0.9, yield: 0.085, break: 0.3, damp: 0.12 },
  brace: { k: 0.6, yield: 0.12, break: 0.36, damp: 0.12 },
  susp: { k: 0.24, yield: 0.5, break: 1.2, damp: 0.25 },
};

export const VEHICLES = [
  {
    name: 'SEDAN',
    color: 0xd97757,
    dark: 0x8a3f24,
    trim: 0xb85c3c,
    glass: 0xa8d4ec,
    power: 0.022,
    maxSpin: 0.42,
    grip: 0.45,
    beamTypes: BEAM_TYPES,
    nodes: [
      [-47, 10, 1], [-30, 6, 1], [0, 5, 1.2], [30, 6, 1.2], [48, 10, 1.3],
      [-49, 26, 1], [-25, 29, 1], [22, 29, 1], [50, 24, 1.3],
      [-17, 46, 0.8], [10, 46, 0.8],
      [-30, -3, 2.2], [31, -3, 2.2],
    ],
    tris: [
      [0, 1, 5, 'paint'], [1, 6, 5, 'paint'], [1, 2, 6, 'paint'], [2, 7, 6, 'paint'],
      [2, 3, 7, 'paint'], [3, 8, 7, 'paint'], [3, 4, 8, 'paint'],
      [6, 7, 10, 'glass'], [6, 10, 9, 'glass'],
    ],
    beams: [
      [0, 2, 'brace'], [2, 4, 'brace'], [5, 7, 'brace'], [6, 8, 'brace'], [9, 7, 'brace'], [1, 3, 'brace'],
      [11, 0, 'susp'], [11, 1, 'susp'], [11, 2, 'susp'], [11, 6, 'susp'],
      [12, 2, 'susp'], [12, 3, 'susp'], [12, 4, 'susp'], [12, 7, 'susp'],
    ],
    lines: [[6, 9, 5, 'paint'], [9, 10, 5, 'paint'], [10, 7, 5, 'paint']],
    wheels: [
      { node: 11, r: 13, drive: true },
      { node: 12, r: 13, drive: true },
    ],
    lightF: 8,
    lightR: 5,
  },
  {
    name: 'TRUCK',
    color: 0x3f7fd1,
    dark: 0x1d3f70,
    trim: 0x2f63a6,
    glass: 0xb5dcf0,
    power: 0.026,
    maxSpin: 0.37,
    grip: 0.5,
    beamTypes: BEAM_TYPES,
    nodes: [
      [-64, 12, 1.2], [-38, 8, 1.2], [-10, 8, 1.3], [18, 8, 1.4], [44, 8, 1.5], [64, 14, 1.5],
      [-64, 34, 1], [-14, 34, 1.1], [-12, 60, 0.9], [22, 60, 0.9], [34, 34, 1.2], [64, 32, 1.3],
      [-40, -4, 3], [42, -4, 3],
    ],
    tris: [
      [0, 1, 6, 'paint'], [1, 7, 6, 'trim'], [1, 2, 7, 'paint'], [2, 3, 7, 'paint'],
      [3, 10, 7, 'paint'], [3, 4, 10, 'paint'], [4, 11, 10, 'paint'], [4, 5, 11, 'paint'],
      [7, 10, 9, 'glass'], [7, 9, 8, 'glass'],
    ],
    beams: [
      [0, 2, 'brace'], [2, 4, 'brace'], [1, 3, 'brace'], [3, 5, 'brace'], [6, 10, 'brace'], [7, 11, 'brace'], [8, 10, 'brace'],
      [12, 0, 'susp'], [12, 1, 'susp'], [12, 2, 'susp'], [12, 6, 'susp'],
      [13, 3, 'susp'], [13, 4, 'susp'], [13, 5, 'susp'], [13, 10, 'susp'],
    ],
    lines: [[7, 8, 5, 'paint'], [8, 9, 5, 'paint'], [9, 10, 5, 'paint'], [6, 7, 3, 'dark']],
    wheels: [
      { node: 12, r: 16, drive: true },
      { node: 13, r: 16, drive: true },
    ],
    lightF: 11,
    lightR: 6,
  },
  {
    name: 'BUGGY',
    color: 0x3daa5c,
    dark: 0x1f5c30,
    trim: 0x2f8a49,
    glass: 0x9fd6b2,
    power: 0.03,
    maxSpin: 0.44,
    grip: 0.55,
    beamTypes: BEAM_TYPES,
    nodes: [
      [-30, 8, 1], [0, 6, 1.2], [30, 8, 1], [-24, 26, 0.8], [16, 22, 0.9],
      [-14, 46, 0.6], [6, 46, 0.6],
      [-27, -3, 2], [27, -3, 1.8],
    ],
    tris: [[0, 1, 3, 'paint'], [1, 4, 3, 'paint'], [1, 2, 4, 'paint']],
    beams: [
      [3, 5, 'brace'], [5, 6, 'brace'], [6, 4, 'brace'], [3, 6, 'brace'], [5, 4, 'brace'], [0, 2, 'brace'],
      [7, 0, 'susp'], [7, 1, 'susp'], [7, 3, 'susp'],
      [8, 1, 'susp'], [8, 2, 'susp'], [8, 4, 'susp'],
    ],
    lines: [[3, 5, 4, 'dark'], [5, 6, 4, 'dark'], [6, 4, 4, 'dark'], [3, 6, 2, 'dark']],
    wheels: [
      { node: 7, r: 15, drive: true },
      { node: 8, r: 13, drive: true },
    ],
    lightF: 2,
    lightR: 0,
  },
];
