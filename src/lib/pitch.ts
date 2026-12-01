/**
 * Detección de la altura de la voz (F0) en el navegador con el algoritmo YIN
 * (de Cheveigné y Kawahara, 2002, J. Acoust. Soc. Am. 111(4)). Todo se calcula
 * en el teléfono; la voz no sale del dispositivo.
 *
 * Por qué YIN escrito aquí y no una biblioteca: "pitchy" (McLeod) confundía el
 * final "rasposo" del 4.º tono con 24 Hz, y "pitchfinder" tiene licencia GPL.
 * Esta versión busca solo entre 60 y 600 Hz (voz humana) y está probada con
 * señales sintéticas y con grabaciones reales (tests/pitch.test.ts).
 *
 * No da puntajes: solo la curva, para compararla a ojo con la del nativo.
 */

export interface PitchTrack {
  /** segundos desde el inicio de la voz */
  times: number[];
  /** semitonos respecto a 100 Hz; null = sin voz o no confiable */
  st: (number | null)[];
  /** duración de la parte con voz (s) */
  duration: number;
}

export const st = (hz: number) => 12 * Math.log2(hz / 100);

const F_MIN = 60;
const F_MAX = 600;

/** Baja la frecuencia de muestreo a ~16 kHz (promedio simple como filtro). */
function downsample(x: Float32Array, sr: number): { x: Float32Array; sr: number } {
  const f = Math.max(1, Math.floor(sr / 16000));
  if (f === 1) return { x, sr };
  const out = new Float32Array(Math.floor(x.length / f));
  for (let i = 0; i < out.length; i++) {
    let a = 0;
    for (let k = 0; k < f; k++) a += x[i * f + k];
    out[i] = a / f;
  }
  return { x: out, sr: sr / f };
}

/** YIN para una ventana. Devuelve Hz o null si no hay periodicidad clara. */
function yinFrame(x: Float32Array, start: number, w: number, tauMin: number, tauMax: number, sr: number, d: Float64Array): number | null {
  for (let tau = 1; tau <= tauMax; tau++) {
    let sum = 0;
    for (let j = 0; j < w; j++) {
      const diff = x[start + j] - x[start + j + tau];
      sum += diff * diff;
    }
    d[tau] = sum;
  }
  // Diferencia normalizada acumulada (CMNDF)
  let running = 0;
  d[0] = 1;
  for (let tau = 1; tau <= tauMax; tau++) {
    running += d[tau];
    d[tau] = running > 0 ? (d[tau] * tau) / running : 1;
  }
  let best = -1;
  for (let tau = tauMin; tau <= tauMax; tau++) {
    if (d[tau] < 0.15) {
      while (tau + 1 <= tauMax && d[tau + 1] < d[tau]) tau++;
      best = tau;
      break;
    }
  }
  if (best < 0) {
    // sin umbral: el mínimo global, si es razonablemente periódico (voz rasposa)
    let m = tauMin;
    for (let tau = tauMin; tau <= tauMax; tau++) if (d[tau] < d[m]) m = tau;
    if (d[m] > 0.35) return null;
    best = m;
  }
  // interpolación parabólica
  let tau = best;
  if (best > tauMin && best < tauMax) {
    const a = d[best - 1];
    const b = d[best];
    const c = d[best + 1];
    const den = a - 2 * b + c;
    if (den !== 0) tau = best + (a - c) / (2 * den);
  }
  const hz = sr / tau;
  return hz >= F_MIN && hz <= F_MAX ? hz : null;
}

export function trackPitch(input: Float32Array, inputRate: number): PitchTrack {
  const { x, sr } = downsample(input, inputRate);
  const w = Math.round(sr * 0.025);
  const tauMin = Math.floor(sr / F_MAX);
  const tauMax = Math.ceil(sr / F_MIN);
  const hop = Math.round(sr * 0.01);
  const d = new Float64Array(tauMax + 2);
  const frames: { t: number; rms: number; hz: number | null }[] = [];
  let maxRms = 0;
  for (let start = 0; start + w + tauMax + 1 <= x.length; start += hop) {
    let sum = 0;
    for (let i = 0; i < w; i++) sum += x[start + i] * x[start + i];
    const rms = Math.sqrt(sum / w);
    maxRms = Math.max(maxRms, rms);
    frames.push({ t: (start + w / 2) / sr, rms, hz: null });
  }
  for (let i = 0; i < frames.length; i++) {
    if (frames[i].rms > maxRms * 0.1) frames[i].hz = yinFrame(x, i * hop, w, tauMin, tauMax, sr, d);
  }
  const raw = frames.map((f) => (f.hz !== null ? st(f.hz) : null));
  const cleaned = removeOutliers(medianFilter(raw, 5));
  let first = cleaned.findIndex((v) => v !== null);
  let last = cleaned.length - 1 - [...cleaned].reverse().findIndex((v) => v !== null);
  if (first < 0) return { times: [], st: [], duration: 0 };
  first = Math.max(0, first);
  last = Math.max(first, last);
  const t0 = frames[first].t;
  return {
    times: frames.slice(first, last + 1).map((f) => f.t - t0),
    st: cleaned.slice(first, last + 1),
    duration: frames[last].t - t0,
  };
}

function medianFilter(v: (number | null)[], k: number): (number | null)[] {
  const h = Math.floor(k / 2);
  return v.map((x, i) => {
    if (x === null) return null;
    const win = v.slice(Math.max(0, i - h), i + h + 1).filter((y): y is number => y !== null);
    win.sort((a, b) => a - b);
    return win[Math.floor(win.length / 2)];
  });
}

/** Quita saltos de octava y puntos sueltos. */
function removeOutliers(v: (number | null)[]): (number | null)[] {
  const voiced = v.filter((x): x is number => x !== null).sort((a, b) => a - b);
  if (voiced.length === 0) return v;
  const med = voiced[Math.floor(voiced.length / 2)];
  const out = v.map((x) => (x !== null && Math.abs(x - med) > 9 ? null : x));
  // puntos aislados (sin vecinos con voz) fuera
  return out.map((x, i) => (x !== null && out[i - 1] == null && out[i + 1] == null ? null : x));
}

export interface Range {
  lo: number;
  hi: number;
}

function percentile(sorted: number[], p: number): number {
  const i = Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))));
  return sorted[i];
}

/** Rango de voz (en semitonos) a partir de muchas mediciones: percentiles 5 y 95. */
export function rangeFrom(values: number[], minSpan = 8): Range | null {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length < 10) return null;
  let lo = percentile(v, 0.05);
  let hi = percentile(v, 0.95);
  if (hi - lo < minSpan) {
    const mid = (hi + lo) / 2;
    lo = mid - minSpan / 2;
    hi = mid + minSpan / 2;
  }
  return { lo, hi };
}

/** Pasa semitonos a la escala de 5 niveles usando el rango de esa voz. */
export function toLevel(s: number, r: Range): number {
  const lv = 1 + (4 * (s - r.lo)) / (r.hi - r.lo);
  return Math.max(0.6, Math.min(5.4, lv));
}

export function voicedValues(t: PitchTrack): number[] {
  return t.st.filter((x): x is number => x !== null);
}
