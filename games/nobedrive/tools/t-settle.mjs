import { makeSim, frame, report, fmt } from './sim.mjs';
const sub = Number(process.env.SUB || 3);
const sim = makeSim({ substeps: sub });
sim.spawn(0, 0, 0, 0.05);
sim.init();
const P = sim.P;
for (let f = 0; f <= 90; f++) {
  frame(P);
  if (f % 15 === 0) console.log(`f${f} ${fmt(report(P))}`);
}
// spring lengths
for (let i = 0; i < P.springCount; i++) { const a = P.sa[i], b = P.sb[i]; console.log('spring', i, Math.hypot(P.px[b]-P.px[a], P.py[b]-P.py[a], P.pz[b]-P.pz[a]).toFixed(3), 'rest', P.sl[i].toFixed(3)); }
