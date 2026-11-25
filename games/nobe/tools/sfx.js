// Synthesized vehicle sounds for Nobe (everything except the engine, which comes from a real
// inline-5 recording, see engine-audio.js). All sounds are generated from noise, resonators
// and oscillators with a fixed random seed, so builds are reproducible.
//
// Looping sounds (skid, scrape, horn) are built as: a seamless loop + a short "tail" that
// continues it. The game restarts a loop slightly before it ends; the tail means a restart that
// comes a frame late never leaves a gap.
export const SFX_RATE = 22050;
const TAU = Math.PI * 2;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** RBJ biquad filter as a stateful function x -> y. */
function biquad(type, f0, Q, fs = SFX_RATE) {
  const w0 = (TAU * f0) / fs;
  const c = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Q);
  let b0;
  let b1;
  let b2;
  if (type === 'lp') [b0, b1, b2] = [(1 - c) / 2, 1 - c, (1 - c) / 2];
  else if (type === 'hp') [b0, b1, b2] = [(1 + c) / 2, -(1 + c), (1 + c) / 2];
  else [b0, b1, b2] = [alpha, 0, -alpha]; // band-pass, 0 dB peak
  const a0 = 1 + alpha;
  const a1 = -2 * c;
  const a2 = 1 - alpha;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  return (x) => {
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    return y;
  };
}

/** Two-pole resonator (ringing mode) with a decay time in seconds; an impulse of 1 rings at ~1. */
function resonator(f, decay, fs = SFX_RATE) {
  const r = Math.exp(-1 / (decay * fs));
  const w = (TAU * f) / fs;
  const k1 = 2 * r * Math.cos(w);
  const k2 = -r * r;
  const g = Math.sin(w);
  let y1 = 0;
  let y2 = 0;
  return (x) => {
    const y = x * g + k1 * y1 + k2 * y2;
    y2 = y1;
    y1 = y;
    return y;
  };
}

/** Smooth random signal (low-passed noise), unit-ish amplitude. */
function wobble(rand, cutoff, fs = SFX_RATE) {
  const lp1 = biquad('lp', cutoff, 0.7, fs);
  const lp2 = biquad('lp', cutoff, 0.7, fs);
  const gain = Math.sqrt(fs / cutoff) * 0.9;
  return () => lp2(lp1(rand() * 2 - 1)) * gain;
}

function normalize(x, peak) {
  let m = 0;
  for (const v of x) m = Math.max(m, Math.abs(v));
  const g = m > 0 ? peak / m : 1;
  return Float64Array.from(x, (v) => v * g);
}

function fadeEdges(x, fadeIn, fadeOut, fs = SFX_RATE) {
  const a = Math.round(fadeIn * fs);
  const b = Math.round(fadeOut * fs);
  for (let i = 0; i < a && i < x.length; i++) x[i] *= i / a;
  for (let i = 0; i < b && i < x.length; i++) x[x.length - 1 - i] *= i / b;
  return x;
}

/**
 * Turn a long render into a seamless loop of `loop` seconds (crossfading the overhang into the
 * start), followed by a `tail` that continues the loop.
 */
function makeLoop(x, loop, fade, tail, fs = SFX_RATE) {
  const L = Math.round(loop * fs);
  const F = Math.round(fade * fs);
  if (x.length < L + F) throw new Error('render too short for loop');
  const out = new Float64Array(L);
  for (let i = 0; i < L; i++) out[i] = x[i];
  for (let i = 0; i < F; i++) {
    const w = i / F; // equal-power crossfade from the overhang into the start
    out[i] = x[L + i] * Math.cos((w * Math.PI) / 2) + x[i] * Math.sin((w * Math.PI) / 2);
  }
  const T = Math.round(tail * fs);
  const res = new Float64Array(L + T);
  res.set(out);
  for (let i = 0; i < T; i++) res[L + i] = out[i % L];
  return { samples: res, loop: L / fs };
}

function render(seconds, fn, fs = SFX_RATE) {
  const n = Math.round(seconds * fs);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = fn(i / fs, i);
  return out;
}

// ---------------------------------------------------------------- loops
/** Tyre squeal: a noisy, wobbling tone (stick-slip rubber) plus scrub hiss. */
function skid() {
  const r = rng(11);
  const slow = wobble(r, 5);
  const fast1 = wobble(r, 90);
  const fast2 = wobble(r, 120);
  const amp = wobble(r, 22);
  const hissBp = biquad('bp', 2600, 0.7);
  const rumbleLp = biquad('lp', 260, 0.7);
  let p1 = 0;
  let p2 = 0;
  const x = render(1.45, () => {
    const f = 1180 * (1 + 0.035 * slow());
    p1 += (TAU * f * (1 + 0.012 * fast1())) / SFX_RATE;
    p2 += (TAU * f * 1.62 * (1 + 0.015 * fast2())) / SFX_RATE;
    const tone = Math.sin(p1) + 0.35 * Math.sin(2 * p1) + 0.14 * Math.sin(3 * p1) + 0.38 * Math.sin(p2);
    const a = 0.72 + 0.28 * Math.tanh(amp());
    return tone * a * 0.5 + hissBp(r() * 2 - 1) * 0.28 + rumbleLp(r() * 2 - 1) * 0.16;
  });
  const { samples, loop } = makeLoop(normalize(x, 0.8), 1.2, 0.12, 0.15);
  return { name: 'skid', samples, loop };
}

/** Body scraping on concrete: crackly friction impulses ringing metal panels, plus grit. */
function scrape() {
  const r = rng(23);
  const freqs = [620, 1140, 1730, 2480, 3330, 4410];
  const res = freqs.map((f, i) => resonator(f, 0.015 + 0.006 * i));
  const grit = biquad('hp', 900, 0.7);
  const rumble = biquad('lp', 150, 0.7);
  const dens = wobble(r, 8);
  const x = render(1.25, () => {
    let s = 0;
    const rate = 420 * (1 + 0.5 * Math.tanh(dens()));
    if (r() < rate / SFX_RATE) {
      const a = -Math.log(r() + 1e-9) * 0.5;
      for (let k = 0; k < res.length; k++) s += res[k](r() < 0.5 ? a * (r() * 2 - 1) : 0);
    } else for (let k = 0; k < res.length; k++) s += res[k](0);
    return s * 0.09 + grit(r() * 2 - 1) * 0.25 * (0.6 + 0.4 * Math.tanh(dens())) + rumble(r() * 2 - 1) * 0.35;
  });
  const { samples, loop } = makeLoop(normalize(x, 0.8), 1.0, 0.1, 0.15);
  return { name: 'scrape', samples, loop };
}

/** Two-tone work-truck horn. Both tones fit a whole number of cycles in the 0.5 s loop. */
function horn() {
  const tones = [330, 416];
  const x = render(0.5, (t) => {
    let s = 0;
    tones.forEach((f, j) => {
      const ph = TAU * f * t + 0.25 * Math.sin(TAU * 4 * t + j); // 4 Hz vibrato: 2 whole cycles per loop
      for (let k = 1; k <= 18; k++) {
        const fk = k * f;
        if (fk > 9000) break;
        const formant = 1 + 2.2 * Math.exp(-(((fk - 2400) / 900) ** 2));
        s += (Math.sin(k * ph) / k ** 0.75) * formant * (j === 0 ? 1 : 0.9);
      }
    });
    return s;
  });
  const n = normalize(x, 0.7);
  const T = Math.round(0.15 * SFX_RATE);
  const res = new Float64Array(n.length + T);
  res.set(n);
  for (let i = 0; i < T; i++) res[n.length + i] = n[i];
  return { name: 'horn', samples: res, loop: 0.5 };
}

// ---------------------------------------------------------------- one-shots
/** Suspension bottoming out / a hard landing. */
function thud() {
  const r = rng(31);
  const click = biquad('lp', 2000, 0.7);
  const modes = [310, 520, 870].map((f) => resonator(f, 0.06));
  let ph = 0;
  const x = render(0.45, (t, i) => {
    const f = 48 + 47 * Math.exp(-t * 14);
    ph += (TAU * f) / SFX_RATE;
    const boom = Math.sin(ph) * Math.exp(-t * 11);
    const exc = i < 30 ? (r() * 2 - 1) * (1 - i / 30) : 0;
    let clank = 0;
    for (const m of modes) clank += m(exc);
    return Math.tanh((boom + click(r() * 2 - 1) * Math.exp(-t * 300) * 0.5 + clank * 0.45) * 1.3);
  });
  return { name: 'thud', samples: fadeEdges(normalize(x, 0.9), 0.001, 0.05) };
}

/** Sheet metal crumpling: a burst of friction clicks ringing many metal modes, then loose parts. */
function crumple(name, seed, seconds, density, densityDecay, boomAmp, partsRate) {
  const r = rng(seed);
  const freqs = [230, 410, 690, 1050, 1530, 2210, 3170, 4300];
  const modes = freqs.map((f) => resonator(f * (0.97 + r() * 0.06), 0.012 + 0.03 * r()));
  const parts = [2900, 4100, 5600].map((f) => resonator(f, 0.04));
  const burstHp = biquad('hp', 400, 0.7);
  const bodyLp = biquad('lp', 900, 0.7);
  const x = render(seconds, (t) => {
    const rate = density * Math.exp(-t * densityDecay);
    let s = 0;
    const hit = r() < rate / SFX_RATE;
    const amp = hit ? (r() * 2 - 1) * (0.4 + r()) : 0;
    for (const m of modes) s += m(r() < 0.6 ? amp : 0);
    const part = t > 0.1 && r() < partsRate / SFX_RATE ? (r() * 2 - 1) * 0.6 : 0;
    for (const p of parts) s += p(r() < 0.5 ? part : 0);
    const boom = (Math.sin(TAU * 55 * t) + 0.5 * Math.sin(TAU * 112 * t)) * Math.exp(-t * 7) * boomAmp;
    const burst = burstHp(r() * 2 - 1) * Math.exp(-t * 28) * 0.5;
    const body = bodyLp(r() * 2 - 1) * Math.exp(-t * 9) * 0.8;
    return s * 0.6 + boom + burst + body;
  });
  const n = normalize(x, 1);
  return { name, samples: fadeEdges(normalize(n.map((v) => Math.tanh(v * 1.6)), 0.95), 0.0005, 0.08) };
}

/** Window glass shattering: a crack, then a shower of tiny ringing shards. */
function glass() {
  const r = rng(47);
  const n = Math.round(0.9 * SFX_RATE);
  const out = new Float64Array(n);
  const crackHp = biquad('hp', 2200, 0.7);
  for (let i = 0; i < n; i++) {
    const t = i / SFX_RATE;
    out[i] = crackHp(r() * 2 - 1) * Math.exp(-t * 55) * 0.8;
  }
  for (let k = 0; k < 90; k++) {
    const t0 = -Math.log(r() + 1e-9) * 0.12;
    if (t0 > 0.8) continue;
    const f = 2800 * Math.pow(9500 / 2800, r());
    const a = (0.1 + 0.4 * r()) * Math.exp(-t0 * 3);
    const d = 25 + 45 * r();
    const s0 = Math.round(t0 * SFX_RATE);
    for (let i = s0; i < n; i++) {
      const t = (i - s0) / SFX_RATE;
      const e = Math.exp(-t * d);
      if (e < 0.002) break;
      out[i] += a * e * (Math.sin(TAU * f * t) + 0.3 * Math.sin(TAU * f * 2.76 * t));
    }
  }
  return { name: 'glass', samples: fadeEdges(normalize(out, 0.85), 0.0005, 0.05) };
}

/** Exhaust pop / backfire on lift-off. */
function pop() {
  const r = rng(53);
  const crackle = biquad('bp', 1500, 1.2);
  const x = render(0.18, (t) => {
    const tr = (r() * 2 - 1) * Math.exp(-t * 400);
    const body = Math.sin(TAU * 95 * t) * Math.exp(-t * 35) * 0.9 + Math.sin(TAU * 190 * t) * Math.exp(-t * 50) * 0.3;
    return Math.tanh((tr + body + crackle(r() * 2 - 1) * Math.exp(-t * 60) * 1.4) * 1.5);
  });
  return { name: 'pop', samples: fadeEdges(normalize(x, 0.9), 0.0003, 0.02) };
}

/** Gearbox clunk on a shift. */
function clunk() {
  const r = rng(59);
  const tick = resonator(1100, 0.015);
  const x = render(0.14, (t, i) => {
    const exc = i < 20 ? (r() * 2 - 1) : 0;
    return Math.sin(TAU * 140 * t) * Math.exp(-t * 45) * 0.7 + tick(exc) * 0.12 + (r() * 2 - 1) * Math.exp(-t * 200) * 0.1;
  });
  return { name: 'clunk', samples: fadeEdges(normalize(x, 0.8), 0.0005, 0.02) };
}

/** Starter motor cranking the engine until it catches (the engine loops take over after). */
function start() {
  const r = rng(61);
  const mech = biquad('bp', 1200, 0.6);
  const chugLp = biquad('lp', 120, 0.7);
  let ph = 0;
  const fires = [0.7, 0.79, 0.85, 0.9, 0.94, 0.98];
  const x = render(1.15, (t) => {
    const comp = Math.max(0, Math.cos(TAU * 8.5 * t)) ** 3;
    const crank = t < 0.78 ? 1 : Math.max(0, 1 - (t - 0.78) / 0.1);
    const f = 165 * (1 - 0.12 * comp) * (0.85 + 0.15 * Math.min(1, t * 6));
    ph += (TAU * f) / SFX_RATE;
    let motor = 0;
    for (let k = 1; k <= 14; k++) motor += (Math.sin(k * ph) / k) * (1 + 1.5 * Math.exp(-(((k * f - 1200) / 500) ** 2)));
    const chug = chugLp((r() * 2 - 1) * comp) * 3;
    let fire = 0;
    for (const tf of fires) {
      const d = t - tf;
      if (d >= 0 && d < 0.12) fire += (Math.sin(TAU * 80 * d) * Math.exp(-d * 30) + (r() * 2 - 1) * Math.exp(-d * 250) * 0.6) * 0.8;
    }
    return (motor * 0.25 * (0.75 + 0.25 * comp) + mech(r() * 2 - 1) * 0.3 * (0.6 + 0.4 * comp) + chug) * crank + fire;
  });
  return { name: 'start', samples: fadeEdges(normalize(x, 0.85), 0.01, 0.12) };
}

export function buildSfx() {
  return [
    skid(),
    scrape(),
    horn(),
    thud(),
    crumple('crunch', 71, 0.7, 1200, 10, 0.35, 10),
    crumple('crash', 73, 1.2, 2600, 7, 0.8, 30),
    glass(),
    pop(),
    clunk(),
    start(),
  ];
}
