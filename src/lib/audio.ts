import { db } from './db';
import { BASE } from './util';

/**
 * Reproductor de audio con Web Audio API.
 * Solo reproduce GRABACIONES HUMANAS (archivos del proyecto o del usuario).
 * No hay voz sintética en ningún ejercicio.
 */
let ctx: AudioContext | null = null;
const buffers = new Map<string, Promise<AudioBuffer>>();
let current: AudioBufferSourceNode[] = [];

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
  for (const s of current) {
    try {
      s.stop();
    } catch {
      /* ya terminó */
    }
  }
  current = [];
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
  let t = c.currentTime + 0.05;
  const nodes: AudioBufferSourceNode[] = [];
  for (const b of bufs) {
    const n = c.createBufferSource();
    n.buffer = b;
    n.connect(c.destination);
    n.start(t);
    nodes.push(n);
    t += b.duration + gapMs / 1000;
  }
  current = nodes;
  const last = nodes[nodes.length - 1];
  await new Promise<void>((resolve) => {
    if (!last) return resolve();
    last.onended = () => resolve();
  });
}

export function play(src: AudioSrc): Promise<void> {
  return playSequence([src]);
}

/** Precarga sin reproducir (para que el siguiente ejercicio suene al instante). */
export function preload(srcs: AudioSrc[]): void {
  for (const s of srcs) void loadBuffer(s).catch(() => undefined);
}
