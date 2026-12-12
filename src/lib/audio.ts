import { db } from './db';
import { BASE } from './util';

/**
 * Reproductor de audio con Web Audio API.
 * Solo reproduce GRABACIONES HUMANAS (archivos del proyecto o del usuario).
 * No hay voz sintética en ningún ejercicio.
 */
let ctx: AudioContext | null = null;
const buffers = new Map<string, Promise<AudioBuffer>>();
let current: { src: AudioBufferSourceNode; gain: GainNode }[] = [];

function getCtx(): AudioContext {
  if (!ctx) {
    // En iPhone: que el audio suene aunque el teléfono esté en modo silencio.
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    try {
      if (nav.audioSession) nav.audioSession.type = 'playback';
    } catch {
      /* no disponible */
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC();
  }
  return ctx;
}

/** Llamar dentro de un toque/clic para "desbloquear" el audio en el celular. */
export function unlockAudio(): void {
  const c = getCtx();
  if (c.state === 'suspended') void c.resume();
}

/** Referencia de audio: archivo del proyecto ("cw/ma1.mp3") o del usuario ("user:<id>"). */
export type AudioSrc = string;

async function fetchArrayBuffer(src: AudioSrc): Promise<ArrayBuffer> {
  if (src.startsWith('user:')) {
    const rec = await (await db()).get('userAudio', src.slice(5));
    if (!rec) throw new Error('No encuentro ese audio.');
    return await rec.blob.arrayBuffer();
  }
  const res = await fetch(BASE + 'audio/' + src);
  if (!res.ok) throw new Error(`No se pudo cargar el audio (${res.status}).`);
  return await res.arrayBuffer();
}

export function loadBuffer(src: AudioSrc): Promise<AudioBuffer> {
  let p = buffers.get(src);
  if (!p) {
    p = fetchArrayBuffer(src).then((ab) => getCtx().decodeAudioData(ab));
    p.catch(() => buffers.delete(src));
    buffers.set(src, p);
    if (buffers.size > 300) {
      const first = buffers.keys().next().value;
      if (first) buffers.delete(first);
    }
  }
  return p;
}

export function stopAudio(): void {
  const c = ctx;
  for (const n of current) {
    try {
      if (c) {
        // Bajar el volumen en 15 ms antes de parar: así no suena un "clic".
        const t = c.currentTime;
        n.gain.gain.cancelScheduledValues(t);
        n.gain.gain.setValueAtTime(n.gain.gain.value, t);
        n.gain.gain.linearRampToValueAtTime(0, t + 0.015);
        n.src.stop(t + 0.02);
      } else n.src.stop();
    } catch {
      /* ya terminó */
    }
  }
  current = [];
}

// ---------------------------------------------------------------------------
// Volumen parejo: las grabaciones originales varían hasta 15 dB entre sí.
// Se mide el nivel de la voz (sin contar el silencio) y se ajusta a un nivel
// común, sin pasar del 89 % del máximo (para no saturar) ni subir más de 4 veces.
const TARGET_RMS = Math.pow(10, -16 / 20);
const MAX_PEAK = 0.89;
const levelCache = new WeakMap<AudioBuffer, number>();

export function levelGain(b: AudioBuffer): number {
  const cached = levelCache.get(b);
  if (cached !== undefined) return cached;
  const x = b.getChannelData(0);
  const w = Math.max(1, Math.round(b.sampleRate * 0.02));
  const frames: number[] = [];
  let peak = 0;
  for (let i = 0; i + w <= x.length; i += w) {
    let sum = 0;
    for (let k = i; k < i + w; k++) {
      const v = x[k];
      sum += v * v;
      const a = v < 0 ? -v : v;
      if (a > peak) peak = a;
    }
    frames.push(sum / w);
  }
  const maxPow = Math.max(...frames, 0);
  // solo las partes con voz: hasta 20 dB por debajo de la parte más fuerte
  const voiced = frames.filter((p) => p >= maxPow / 100);
  const rms = voiced.length ? Math.sqrt(voiced.reduce((a, p) => a + p, 0) / voiced.length) : 0;
  let g = rms > 0 ? TARGET_RMS / rms : 1;
  if (peak > 0) g = Math.min(g, MAX_PEAK / peak);
  g = Math.max(0.25, Math.min(g, 4));
  levelCache.set(b, g);
  return g;
}

/**
 * Reproduce uno o varios audios seguidos, con una pausa entre ellos.
 * Devuelve una promesa que termina cuando acaba el último.
 */
export async function playSequence(srcs: AudioSrc[], gapMs = 600): Promise<void> {
  const bufs = await Promise.all(srcs.map(loadBuffer));
  return playBuffers(bufs, gapMs);
}

/** Decodifica un audio grabado (Blob) para analizarlo o reproducirlo. */
export async function decodeBlob(b: Blob): Promise<AudioBuffer> {
  return getCtx().decodeAudioData(await b.arrayBuffer());
}

export async function playBuffers(bufs: AudioBuffer[], gapMs = 600): Promise<void> {
  stopAudio();
  const c = getCtx();
  if (c.state === 'suspended') await c.resume();
  // Una pausa corta antes de empezar: da tiempo a que despierten los audífonos Bluetooth.
  let t = c.currentTime + 0.12;
  const nodes: { src: AudioBufferSourceNode; gain: GainNode }[] = [];
  for (const b of bufs) {
    const src = c.createBufferSource();
    src.buffer = b;
    const gain = c.createGain();
    const g = levelGain(b);
    const fade = Math.min(0.01, b.duration / 4);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(g, t + fade);
    gain.gain.setValueAtTime(g, t + b.duration - fade);
    gain.gain.linearRampToValueAtTime(0, t + b.duration);
    src.connect(gain).connect(c.destination);
    src.start(t);
    nodes.push({ src, gain });
    t += b.duration + gapMs / 1000;
  }
  current = nodes;
  const last = nodes[nodes.length - 1];
  await new Promise<void>((resolve) => {
    if (!last) return resolve();
    last.src.onended = () => resolve();
  });
}

export function play(src: AudioSrc): Promise<void> {
  return playSequence([src]);
}

/** Precarga sin reproducir (para que el siguiente ejercicio suene al instante). */
export function preload(srcs: AudioSrc[]): void {
  for (const s of srcs) void loadBuffer(s).catch(() => undefined);
}
