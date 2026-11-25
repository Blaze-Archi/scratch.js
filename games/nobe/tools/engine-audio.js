// Engine sound layers for Nobe, built from a real inline-5 recording (games/nobe/source/i5-loop.wav).
//
// The recording is one steady loop of the engine at ~3950 RPM: 66 engine cycles of five firing
// pulses each. Playing it slower in Scratch would make idle sound like a slowed-down tape (the
// exhaust "tone" drops with the pitch), so the lower RPM layers are rebuilt the way speech
// synthesizers change pitch without changing the voice:
//
//   1. A linear-prediction (LPC) filter captures the exhaust/body tone (spectral envelope).
//   2. Inverse filtering leaves the residual: the bare train of combustion pulses.
//   3. The pulses are cut into grains around each firing (pitch-synchronous overlap-add, PSOLA)
//      and laid out again further apart, which is exactly what a lower RPM is.
//   4. Gaps between grains are filled with matching low-level noise, and the result goes back
//      through the same LPC filter, so every layer keeps the original engine's tone.
//
// Each layer is a seamless loop: it uses every n-th recorded cycle, wrapping around the
// 66-cycle recording, so the last grain flows into the first one.
import fs from 'node:fs';

export function readWav(file) {
  const buf = fs.readFileSync(file);
  let p = 12;
  let fmt = null;
  let data = null;
  while (p + 8 <= buf.length) {
    const id = buf.toString('ascii', p, p + 4);
    const size = buf.readUInt32LE(p + 4);
    if (id === 'fmt ') fmt = { format: buf.readUInt16LE(p + 8), channels: buf.readUInt16LE(p + 10), rate: buf.readUInt32LE(p + 12), bits: buf.readUInt16LE(p + 22) };
    if (id === 'data') data = buf.subarray(p + 8, p + 8 + size);
    p += 8 + size + (size & 1);
  }
  if (!fmt || !data || fmt.format !== 1 || fmt.bits !== 16 || fmt.channels !== 1) throw new Error(`${file}: expected 16-bit mono PCM`);
  const out = new Float64Array(data.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = data.readInt16LE(i * 2) / 32768;
  return { rate: fmt.rate, samples: out };
}

/** Circular FIR low-pass + keep every 2nd sample (input is one period of a periodic signal). */
function decimate2(x) {
  const taps = 127;
  const half = taps >> 1;
  const h = new Float64Array(taps);
  let sum = 0;
  for (let i = 0; i < taps; i++) {
    const t = i - half;
    const sinc = t === 0 ? 0.5 : Math.sin((Math.PI * t) / 2) / (Math.PI * t);
    h[i] = sinc * (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (taps - 1)));
    sum += h[i];
  }
  const N = x.length;
  const out = new Float64Array(N >> 1);
  for (let m = 0; m < out.length; m++) {
    let acc = 0;
    const c = m * 2;
    for (let i = 0; i < taps; i++) acc += h[i] * x[(c + i - half + N) % N];
    out[m] = acc / sum;
  }
  return out;
}

/** LPC coefficients a[0..p] (a[0] = 1) from the circular autocorrelation, Levinson-Durbin. */
function lpc(x, p, rate) {
  const N = x.length;
  const R = new Float64Array(p + 1);
  for (let k = 0; k <= p; k++) {
    let acc = 0;
    for (let n = 0; n < N; n++) acc += x[n] * x[(n + k) % N];
    // Gaussian lag window (60 Hz) keeps the filter smooth and stable
    R[k] = acc * Math.exp(-0.5 * ((2 * Math.PI * 60 * k) / rate) ** 2);
  }
  R[0] *= 1.0001;
  let a = new Float64Array(p + 1);
  a[0] = 1;
  let E = R[0];
  for (let i = 1; i <= p; i++) {
    let acc = R[i];
    for (let j = 1; j < i; j++) acc += a[j] * R[i - j];
    const k = -acc / E;
    const next = Float64Array.from(a);
    for (let j = 1; j < i; j++) next[j] = a[j] + k * a[i - j];
    next[i] = k;
    a = next;
    E *= 1 - k * k;
  }
  return a;
}

/** Residual e = A(z) x, circular. */
function inverseFilter(x, a) {
  const N = x.length;
  const e = new Float64Array(N);
  for (let n = 0; n < N; n++) {
    let acc = 0;
    for (let k = 0; k < a.length; k++) acc += a[k] * x[(n - k + N * 4) % N];
    e[n] = acc;
  }
  return e;
}

/** y = e / A(z) for a periodic excitation: run two periods, keep the settled second one. */
function synthFilter(e, a) {
  const N = e.length;
  const p = a.length - 1;
  const y = new Float64Array(N);
  const hist = new Float64Array(p);
  for (let pass = 0; pass < 2; pass++) {
    for (let n = 0; n < N; n++) {
      let acc = e[n];
      for (let k = 1; k <= p; k++) acc -= a[k] * hist[k - 1];
      for (let k = p - 1; k > 0; k--) hist[k] = hist[k - 1];
      hist[0] = acc;
      if (pass === 1) y[n] = acc;
    }
  }
  return y;
}

/** Find the five firing pulses inside an engine cycle from the residual energy, folded per cycle. */
function firingPhases(e, cycles, fires) {
  const N = e.length;
  const P = N / cycles;
  const bins = 200;
  const acc = new Float64Array(bins);
  const cnt = new Float64Array(bins);
  for (let n = 0; n < N; n++) {
    let en = 0;
    for (let k = -2; k <= 2; k++) en += e[(n + k + N) % N] ** 2;
    const b = Math.floor(((n % P) / P) * bins) % bins;
    acc[b] += en;
    cnt[b] += 1;
  }
  const prof = Array.from(acc, (v, i) => v / cnt[i]);
  // smooth circularly, then take the strongest peak in each fifth of the cycle around a start
  const sm = prof.map((_, i) => {
    let s = 0;
    for (let k = -3; k <= 3; k++) s += prof[(i + k + bins) % bins];
    return s;
  });
  let best = 0;
  for (let i = 0; i < bins; i++) if (sm[i] > sm[best]) best = i;
  const phases = [];
  const span = bins / fires;
  for (let f = 0; f < fires; f++) {
    const c = best + f * span;
    let bi = Math.round(c);
    for (let i = Math.round(c - span * 0.35); i <= Math.round(c + span * 0.35); i++) {
      if (sm[(i + bins) % bins] > sm[(bi + bins) % bins]) bi = i;
    }
    phases.push(bi / bins);
  }
  return phases.map((ph) => ph - Math.floor(ph)).sort((u, v) => u - v);
}

/** Deterministic noise generator (LCG + Box-Muller). */
function makeNoise(seed) {
  let s = seed >>> 0;
  const u = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s + 0.5) / 4294967296;
  };
  return () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
}

/**
 * Re-time the engine to `rpm` (the recording runs at `srcRpm`), using every `step`-th recorded
 * cycle so the result is a seamless loop of (cycles / step) engine cycles.
 */
function psolaLayer(e, a, info, rpm, step, seed) {
  const { cycles, srcRpm, phases, noiseRms } = info;
  const N = e.length;
  const Pc = N / cycles;
  const r = srcRpm / rpm; // time stretch
  const outCycles = cycles / step;
  if (!Number.isInteger(outCycles)) throw new Error('step must divide the cycle count');
  const PcOut = Pc * r;
  const M = Math.round(PcOut * outCycles);
  const out = new Float64Array(M);
  const wsum = new Float64Array(M);
  const F = phases.length;
  // grain centres (source) for every firing of every recorded cycle
  const src = (c, f) => (c + phases[f]) * Pc;
  for (let co = 0; co < outCycles; co++) {
    const c = co * step;
    for (let f = 0; f < F; f++) {
      const t = src(c, f);
      const tPrev = f > 0 ? src(c, f - 1) : src(c - 1, F - 1);
      const tNext = f < F - 1 ? src(c, f + 1) : src(c + 1, 0);
      const left = t - tPrev;
      const right = tNext - t;
      const centreOut = (co + phases[f]) * PcOut;
      for (let d = -Math.floor(left); d <= Math.floor(right); d++) {
        // asymmetric Hann: rises from the previous pulse, falls to the next one
        const w = d < 0 ? 0.5 + 0.5 * Math.cos((Math.PI * d) / left) : 0.5 + 0.5 * Math.cos((Math.PI * d) / right);
        const sPos = t + d;
        const i0 = Math.floor(sPos);
        const fr = sPos - i0;
        const sv = e[((i0 % N) + N) % N] * (1 - fr) + e[(((i0 + 1) % N) + N) % N] * fr;
        const o = Math.round(centreOut + d);
        const oi = ((o % M) + M) % M;
        out[oi] += sv * w;
        wsum[oi] += w;
      }
    }
  }
  // fill the gaps between pulses with noise at the level of the quiet part of the residual
  const noise = makeNoise(seed);
  for (let i = 0; i < M; i++) {
    const gap = Math.max(0, 1 - wsum[i]);
    out[i] += noise() * noiseRms * Math.sqrt(gap);
  }
  return synthFilter(out, a);
}

function rms(x) {
  let s = 0;
  for (const v of x) s += v * v;
  return Math.sqrt(s / x.length);
}

function normalize(x, targetRms) {
  const g = targetRms / rms(x);
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v * g));
  const lim = peak > 0.97 ? 0.97 / peak : 1;
  return Float64Array.from(x, (v) => v * g * lim);
}

/**
 * Build the engine layers. Returns { rate, srcRpm, layers: [{ name, rpm, samples }] }.
 * The recording is 96204 samples at 48 kHz = 66 cycles of a five-cylinder four-stroke.
 */
export function buildEngineLayers(file, { cycles = 66, layers = [] } = {}) {
  const { rate, samples } = readWav(file);
  if (rate !== 48000) throw new Error('expected a 48 kHz recording');
  const x = decimate2(samples); // 24 kHz, still exactly periodic
  const outRate = rate / 2;
  const srcRpm = (cycles * 120 * outRate) / x.length; // 2 revolutions per four-stroke cycle
  const a = lpc(x, 36, outRate);
  const e = inverseFilter(x, a);
  const phases = firingPhases(e, cycles, 5);
  // quiet-part level: residual RMS midway between pulses
  const Pc = x.length / cycles;
  let qs = 0;
  let qn = 0;
  for (let c = 0; c < cycles; c++) {
    for (let f = 0; f < 5; f++) {
      const p0 = phases[f];
      const p1 = f < 4 ? phases[f + 1] : phases[0] + 1;
      const mid = (c + (p0 + p1) / 2) * Pc;
      for (let d = -8; d <= 8; d++) {
        const v = e[(Math.round(mid + d) + x.length) % x.length];
        qs += v * v;
        qn++;
      }
    }
  }
  const info = { cycles, srcRpm, phases, noiseRms: Math.sqrt(qs / qn) };
  const out = [];
  for (const L of layers) {
    let s;
    if (L.original) s = Float64Array.from(x);
    else s = psolaLayer(e, a, info, L.rpm, L.step, L.seed || 7);
    out.push({ name: L.name, rpm: L.original ? srcRpm : L.rpm, samples: normalize(s, L.rms || 0.2) });
  }
  return { rate: outRate, srcRpm, phases, layers: out };
}
