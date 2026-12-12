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

/**
 * 'webaudio' (normal): volumen parejo y secuencias exactas.
 * 'media' (alternativo): usa el reproductor normal del navegador; en algunos
 * celulares suena más estable.
 */
export type AudioMode = 'webaudio' | 'media';
let mode: AudioMode = 'webaudio';
let mediaEl: HTMLAudioElement | null = null;
let mediaToken = 0;
const objectUrls = new Map<string, string>();

export function setAudioMode(m: AudioMode): void {
  if (m === mode) return;
  stopAudio();
  mode = m;
}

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
    // 'playback' = búfer más grande: un poco más de retraso, pero sin cortes ni chasquidos en celulares.
    try {
      ctx = new AC({ latencyHint: 'playback' });
    } catch {
      ctx = new AC();
    }
  }
  return ctx;
}

/** Llamar dentro de un toque/clic para "desbloquear" el audio en el celular. */
export function unlockAudio(): void {
  if (mode === 'media') {
    // En el celular, el reproductor tiene que "empezar" dentro de un toque:
    // se toca un silencio cortito para desbloquearlo.
    if (!mediaEl) {
      mediaEl = new Audio();
      mediaEl.preload = 'auto';
      mediaEl.src = silentWavUrl();
      mediaEl.play().then(() => mediaEl?.pause()).catch(() => undefined);
    }
    return;
  }
  const c = getCtx();
  if (c.state === 'suspended') void c.resume();
}

let silentUrl = '';
function silentWavUrl(): string {
  if (silentUrl) return silentUrl;
  const n = 800; // 0,05 s a 16 kHz
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const w = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  w(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true);
  v.setUint32(28, 32000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, n * 2, true);
  silentUrl = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  return silentUrl;
}

async function mediaUrl(src: AudioSrc): Promise<string> {
  if (!src.startsWith('user:')) return BASE + 'audio/' + src;
  let u = objectUrls.get(src);
  if (!u) {
    const rec = await (await db()).get('userAudio', src.slice(5));
    if (!rec) throw new Error('No encuentro ese audio.');
    u = URL.createObjectURL(rec.blob);
    objectUrls.set(src, u);
  }
  return u;
}

async function playMedia(srcs: AudioSrc[], gapMs: number): Promise<void> {
  const token = ++mediaToken;
  if (!mediaEl) mediaEl = new Audio();
  const el = mediaEl;
  for (let i = 0; i < srcs.length; i++) {
    if (token !== mediaToken) return;
    el.src = await mediaUrl(srcs[i]);
    await new Promise<void>((resolve, reject) => {
      el.onended = () => resolve();
      el.onerror = () => reject(new Error('No se pudo reproducir el audio.'));
      el.play().catch(reject);
    });
    if (i < srcs.length - 1) await new Promise((r) => setTimeout(r, gapMs));
  }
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
  mediaToken++;
  if (mediaEl) {
    mediaEl.pause();
    mediaEl.onended?.(new Event('ended'));
  }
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
  if (mode === 'media') {
    stopAudio();
    return playMedia(srcs, gapMs);
  }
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
  if (mode === 'media') return; // el navegador ya guarda los archivos
  for (const s of srcs) void loadBuffer(s).catch(() => undefined);
}
