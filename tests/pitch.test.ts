import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { rangeFrom, st, toLevel, trackPitch, voicedValues } from '../src/lib/pitch';

/** Señal parecida a una voz: varios armónicos, con F0 que cambia en el tiempo. */
function voice(f0: (t: number) => number, seconds: number, sr = 16000): Float32Array {
  const n = Math.round(seconds * sr);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    phase += (2 * Math.PI * f0(t)) / sr;
    let v = 0;
    for (let h = 1; h <= 6; h++) v += Math.sin(h * phase) / h;
    const env = Math.min(1, t / 0.03, (seconds - t) / 0.03);
    out[i] = 0.3 * v * env;
  }
  return out;
}

describe('Curva de tono (McLeod / pitchy)', () => {
  it('tono plano a 200 Hz', () => {
    const tr = trackPitch(voice(() => 200, 0.6), 16000);
    const v = voicedValues(tr);
    expect(v.length).toBeGreaterThan(30);
    for (const x of v) expect(Math.abs(x - st(200))).toBeLessThan(0.5);
  });
  it('tono que sube (como el 2.º)', () => {
    const tr = trackPitch(voice((t) => 150 + (100 * t) / 0.6, 0.6), 16000);
    const v = voicedValues(tr);
    const head = v.slice(0, 5).reduce((a, b) => a + b) / 5;
    const tail = v.slice(-5).reduce((a, b) => a + b) / 5;
    expect(tail - head).toBeGreaterThan(5); // 150→250 Hz son ~8,8 semitonos
  });
  it('tono que baja (como el 4.º)', () => {
    const tr = trackPitch(voice((t) => 280 - (130 * t) / 0.5, 0.5), 16000);
    const v = voicedValues(tr);
    expect(v[0] - v[v.length - 1]).toBeGreaterThan(6);
  });
  it('el silencio no da curva', () => {
    const tr = trackPitch(new Float32Array(16000), 16000);
    expect(tr.st.length).toBe(0);
  });
  it('rango de voz y niveles 1–5', () => {
    const r = rangeFrom(Array.from({ length: 100 }, (_, i) => i / 10))!;
    expect(toLevel(r.hi, r)).toBeCloseTo(5, 5);
    expect(toLevel(r.lo, r)).toBeCloseTo(1, 5);
    // un rango demasiado estrecho se ensancha (para que un 1.er tono no parezca un 4.º)
    const narrow = rangeFrom(Array.from({ length: 50 }, () => 10))!;
    expect(narrow.hi - narrow.lo).toBe(8);
  });
});

describe('Curva de tono con grabaciones reales (mā má mǎ mà, voz de Chen Wang)', () => {
  // Fixtures: los MP3 de audio-cmn convertidos a PCM 16 bits, 16 kHz (CC BY-SA 3.0).
  const load = (n: string) => {
    const b = readFileSync(`tests/fixtures/${n}.s16`);
    const i16 = new Int16Array(b.buffer, b.byteOffset, b.byteLength / 2);
    return Float32Array.from(i16, (v) => v / 32768);
  };
  const tracks = Object.fromEntries(['ma1', 'ma2', 'ma3', 'ma4'].map((n) => [n, trackPitch(load(n), 16000)]));
  const r = rangeFrom(Object.values(tracks).flatMap(voicedValues))!;
  const levels = (n: string) => {
    const v = voicedValues(tracks[n]);
    const at = (p: number) => toLevel(v[Math.round(p * (v.length - 1))], r);
    return { start: at(0.1), mid: at(0.5), end: at(0.9), min: Math.min(...v.map((x) => toLevel(x, r))) };
  };
  it('1.er tono: alto y plano', () => {
    const l = levels('ma1');
    expect(l.mid).toBeGreaterThan(4);
    expect(Math.abs(l.end - l.mid)).toBeLessThan(1);
  });
  it('2.º tono: sube', () => {
    const l = levels('ma2');
    expect(l.end - l.start).toBeGreaterThan(1);
  });
  it('3.er tono: baja a lo más grave y vuelve a subir', () => {
    const l = levels('ma3');
    expect(l.min).toBeLessThan(1.7);
    expect(l.end - l.min).toBeGreaterThan(1);
  });
  it('4.º tono: cae', () => {
    const v = voicedValues(tracks.ma4);
    const peak = Math.max(...v.map((x) => toLevel(x, r)));
    expect(peak - levels('ma4').end).toBeGreaterThan(1.5);
  });
});
