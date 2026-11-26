// Driving scenarios for the physics prototype.
import { makeSim, frame, report, fmt, setWorld, boxSolid, rampSolid } from './sim.mjs';
const sub = Number(process.env.SUB || 3);
const which = process.argv[2] || 'all';
const DRAG = 0.42; // N per (m/s)^2
const LANE = Number(process.env.LANE || 2);

function run(name, setup, controls, frames, every = 30) {
  if (which !== 'all' && which !== name) return;
  const sim = makeSim({ substeps: sub });
  sim.spawn(0, 0, 0, 0.02);
  if (setup) setup(sim.P);
  sim.init();
  const P = sim.P;
  console.log(`--- ${name} (${sub} substeps)`);
  let out = null;
  for (let f = 0; f <= frames; f++) {
    P.carFrame();
    const c = controls(f, P);
    const drag = DRAG * P.carSpeed * Math.abs(P.carSpeed);
    frame(P, { ...c, drive: (c.drive || 0) - drag });
    const r = report(P);
    if (f % every === 0) console.log(`f${String(f).padStart(4)} ${fmt(r)} slip=${P.wslip.map((s) => s.toFixed(3)).join(' ')}`);
    out = r;
  }
  return out;
}

// 1. full throttle in a straight line (a crude force curve: falls with speed like a geared engine)
run('accel', null, (f, P) => ({ drive: Math.min(11000, 11000 * 9 / Math.max(9, P.carSpeed)) }), 300);
// 2. brake from ~100 km/h
run('brake', (P) => { for (let i = 0; i < P.nodeCount; i++) { P.qy[i] = P.py[i] - 27.8 / 90 * (90 / (30 * sub)); } }, (f) => ({ brake: 18000 }), 120, 10);
// 3. steady turn at ~50 km/h
run('turn', (P) => { for (let i = 0; i < P.nodeCount; i++) P.qy[i] = P.py[i] - 14 / (30 * sub); }, (f, P) => ({ drive: 900 + 0.42 * P.carSpeed * P.carSpeed, steer: 12 }), 240);
// 4. lane change at ~100 km/h
run('lane', (P) => { for (let i = 0; i < P.nodeCount; i++) P.qy[i] = P.py[i] - 27.8 / (30 * sub); }, (f, P) => ({ drive: 400 + 0.42 * P.carSpeed * P.carSpeed, steer: f < 20 ? 0 : f < 35 ? LANE : f < 55 ? -LANE : f < 70 ? LANE : 0 }), 150, 10);
// 5. handbrake turn at ~60 km/h
run('handbrake', (P) => { for (let i = 0; i < P.nodeCount; i++) P.qy[i] = P.py[i] - 16.7 / (30 * sub); }, (f) => ({ steer: f < 10 ? 0 : 25, handbrake: f >= 10 && f < 40 }), 120, 10);
// 6. crash into a wall at ~50 km/h
run('wall', (P) => { setWorld(P, [boxSolid(0, 22, 6, 1, 0, 2.5)]); for (let i = 0; i < P.nodeCount; i++) P.qy[i] = P.py[i] - 14 / (30 * sub); }, () => ({}), 90, 10);
// 7. ramp jump at ~80 km/h
run('jump', (P) => { setWorld(P, [rampSolid(0, 30, 3, 6, 1.8)]); for (let i = 0; i < P.nodeCount; i++) P.qy[i] = P.py[i] - 22 / (30 * sub); }, () => ({}), 150, 10);
