// Builds the truck's render data from truck-mesh.js and the physics nodes in car.js:
//   - each visual vertex pinned to up to four body nodes (affine weights)
//   - quads wound to face outwards, split into triangles, with rest normals
//   - outline polylines with the faces next to them (quad indices)
import { buildVehicle } from './car.js';
import { VERTS, QUADS, OUTLINES, MATERIALS, PINS } from './truck-mesh.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };

/** Barycentric weights of p in tetrahedron (a, b, c, d), or null if it is flat. */
function bary(p, a, b, c, d) {
  const m = [sub(b, a), sub(c, a), sub(d, a)];
  const det = dot(m[0], cross(m[1], m[2]));
  if (Math.abs(det) < 1e-4) return null;
  const r = sub(p, a);
  const l1 = dot(r, cross(m[1], m[2])) / det;
  const l2 = dot(m[0], cross(r, m[2])) / det;
  const l3 = dot(m[0], cross(m[1], r)) / det;
  return [1 - l1 - l2 - l3, l1, l2, l3];
}

/** Pin point p to the body nodes: the tetrahedron of nearby nodes that holds it best. */
export function pin(p, nodes, bodyCount) {
  const body = nodes.slice(0, bodyCount).map((n, i) => ({ i, p: [n.x, n.y, n.z] }));
  for (const n of body) if (Math.hypot(...sub(n.p, p)) < 0.01) return [[n.i, 1]];
  const near = body.map((n) => ({ ...n, d: Math.hypot(...sub(n.p, p)) })).sort((a, b) => a.d - b.d).slice(0, 9);
  let best = null;
  for (let a = 0; a < near.length; a++) for (let b = a + 1; b < near.length; b++) for (let c = b + 1; c < near.length; c++) for (let d = c + 1; d < near.length; d++) {
    const w = bary(p, near[a].p, near[b].p, near[c].p, near[d].p);
    if (!w) continue;
    // prefer: inside (no negative weights), then few nodes, then small tetrahedra
    const outside = w.reduce((s, x) => s + Math.max(0, -x), 0);
    // weighted distance: nodes that matter should be close
    const size = w.reduce((s, x, k) => s + Math.abs(x) * [near[a], near[b], near[c], near[d]][k].d, 0);
    const used = w.filter((x) => Math.abs(x) > 0.02).length;
    const score = outside * 4 + used * 0.08 + size * 1;
    if (!best || score < best.score) best = { score, ids: [near[a].i, near[b].i, near[c].i, near[d].i], w };
  }
  // drop small weights while the point stays within 4 mm of where it should be
  let pairs = best.ids.map((id, k) => [id, best.w[k]]);
  const at = (ps) => {
    const s = ps.reduce((a, [, w]) => a + w, 0);
    return [0, 1, 2].map((k) => ps.reduce((a, [id, w]) => a + (w / s) * body[id].p[k], 0));
  };
  for (;;) {
    let drop = -1;
    let bestErr = 0.004;
    pairs.forEach((pr, k) => {
      const rest = pairs.filter((_, j) => j !== k);
      if (!rest.length || Math.abs(rest.reduce((a, [, w]) => a + w, 0)) < 0.5) return;
      const err = Math.hypot(...sub(at(rest), p));
      if (err < bestErr) { bestErr = err; drop = k; }
    });
    if (drop < 0) break;
    pairs = pairs.filter((_, j) => j !== drop);
  }
  const sum = pairs.reduce((s, [, w]) => s + w, 0);
  return pairs.map(([id, w]) => [id, w / sum]);
}

export function buildTruck() {
  const veh = buildVehicle();
  const names = Object.keys(VERTS);
  const index = new Map(names.map((n, i) => [n, i]));
  // nodes: body, hubs, then the parts; vertices on parts are pinned by hand (PINS)
  const allNodes = [...veh.nodes, ...veh.partNodes];
  const nodeIndex = (n) => {
    const i = allNodes.findIndex((m) => m.name === n);
    if (i < 0) throw new Error(`no node ${n}`);
    return i;
  };
  const verts = names.map((n) => {
    const pins = PINS[n] ? PINS[n].map(([node, w]) => [nodeIndex(node), w]) : pin(VERTS[n], veh.nodes, veh.bodyNodes);
    return { name: n, p: VERTS[n], pin: pins, dyn: pins.some(([i]) => i >= veh.nodes.length) };
  });
  const tris = [];
  const quads = QUADS.map((f, qi) => {
    let ids = f.q.map((n) => index.get(n));
    const P = ids.map((i) => verts[i].p);
    let n = cross(sub(P[2], P[0]), sub(P[3], P[1]));
    if (dot(n, f.out) < 0) {
      ids = [...ids].reverse();
      n = n.map((v) => -v);
    }
    n = norm(n);
    const center = [0, 1, 2].map((k) => ids.reduce((s, i) => s + verts[i].p[k], 0) / 4);
    // split along the shorter diagonal
    const Q = ids.map((i) => verts[i].p);
    const d02 = Math.hypot(...sub(Q[0], Q[2]));
    const d13 = Math.hypot(...sub(Q[1], Q[3]));
    const split = d02 <= d13 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 3], [1, 2, 3]];
    const first = tris.length;
    for (const t of split) tris.push({ v: t.map((k) => ids[k]), quad: qi, mat: f.mat });
    // on a part: posed every frame and tested for facing on the screen (two-sided: always drawn)
    const dyn = ids.some((i) => verts[i].dyn) ? (f.twoSided ? 2 : 1) : 0;
    return { id: f.id, ids, n, center, mat: f.mat, group: f.group, dyn, tris: [first, tris.length] };
  });
  // quads must come grouped, in draw order
  const order = ['under', 'bed', 'side', 'body', 'arch', 'cab'];
  quads.forEach((q, i) => { if (i && order.indexOf(q.group) < order.indexOf(quads[i - 1].group)) throw new Error(`quad ${q.id} out of group order`); });
  const faceIndex = (id) => {
    const i = quads.findIndex((q) => q.id === id);
    if (i < 0) throw new Error(`no face ${id}`);
    return i;
  };
  const outlines = OUTLINES.map((o) => ({
    p: o.p.map((n) => {
      if (!index.has(n)) throw new Error(`no vertex ${n}`);
      return index.get(n);
    }),
    faces: o.faces.map(faceIndex),
    detail: !!o.detail,
    w: o.w,
    rgb: o.rgb,
  }));
  return { veh, verts, quads, tris, outlines, materials: MATERIALS };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const T = buildTruck();
  const counts = [0, 0, 0, 0, 0];
  for (const v of T.verts) counts[v.pin.length]++;
  console.log(`${T.verts.length} vertices (pinned to 1/2/3/4 nodes: ${counts.slice(1).join('/')}), ${T.quads.length} quads, ${T.tris.length} triangles, ${T.outlines.length} outlines`);
  for (const v of T.verts.slice(0, 12)) console.log(v.name, v.p.join(','), v.pin.map(([i, w]) => `${T.veh.nodes[i].name}:${w.toFixed(2)}`).join(' '));
}
