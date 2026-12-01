import { addToneMark, readToneToken, stripMarks } from './marks';
import { decompose, normalizeLetters, spell } from './spell';
import { SYLLABLE_SET } from './inventory';
import type { Syl, Tone } from './types';

/** "xiu1" / "xiū" / "lv4" → sílaba. null si no existe o no se entiende. */
export function parseSyllable(raw: string): Syl | null {
  const t = readToneToken(raw);
  const d = decompose(t.letters);
  if (!d) return null;
  if (!SYLLABLE_SET.has(d.canonical)) return null;
  return { initial: d.initial, final: d.final, tone: t.tone ?? 5 };
}

export function written(s: Syl): string {
  return spell(s.initial, s.final);
}

export function toMarked(s: Syl): string {
  return addToneMark(written(s), s.tone);
}

/** Forma con número; usa "v" en lugar de ü (como en el teclado). */
export function toNumbered(s: Syl, opts: { u?: 'v' | 'ü' } = {}): string {
  const w = written(s);
  return (opts.u === 'ü' ? w : w.replace(/ü/g, 'v')) + String(s.tone);
}

/** Separa "xie4xie5", "xièxie", "Xiè xie", "xi'an" en sílabas (texto). */
export function splitPinyin(input: string, expectedCount?: number): string[] | null {
  const cleaned = input.trim().replace(/[，,。.!?？！;；:：、]/g, ' ');
  if (!cleaned) return [];
  const chunks = cleaned.split(/[\s'’\-]+/).filter(Boolean);
  const out: string[] = [];
  for (const chunk of chunks) {
    // Con números: cortar después de cada número.
    if (/[0-5]/.test(chunk)) {
      const parts = chunk.match(/[^0-5]+[0-5]?/g) ?? [];
      for (const p of parts) {
        const sub = segmentLetters(p);
        if (!sub) return null;
        out.push(...sub);
      }
    } else {
      const sub = segmentLetters(chunk, undefined);
      if (!sub) return null;
      out.push(...sub);
    }
  }
  if (expectedCount !== undefined && out.length !== expectedCount) {
    const alt = splitPinyinAlternative(input, expectedCount);
    if (alt) return alt;
  }
  return out;
}

/**
 * Otra forma de separar, con el número de sílabas esperado (p. ej. "xian" → xi an).
 * Solo cuando no se escribieron números (con números, los cortes ya están claros).
 */
export function splitPinyinAlternative(input: string, expectedCount: number): string[] | null {
  if (/[0-5]/.test(input)) return null;
  const cleaned = input.trim().replace(/[，,。.!?？！;；:：、]/g, ' ');
  const joined = cleaned.split(/[\s'’\-]+/).filter(Boolean).join('');
  if (!joined) return null;
  const alt = segmentLetters(joined, expectedCount);
  return alt && alt.length === expectedCount ? alt : null;
}

/**
 * Segmenta letras (con marcas y quizá un número final) en sílabas existentes.
 * Prefiere menos sílabas (las más largas); si se pide un número, intenta ese.
 */
function segmentLetters(chunk: string, wanted?: number): string[] | null {
  // Conservar las marcas: trabajamos con los caracteres originales, pero
  // decidimos los cortes con la versión sin marcas.
  const chars = [...chunk.normalize('NFC')];
  const plain = chars.map((c) => {
    if (/[0-5]/.test(c)) return '#';
    const s = stripMarks(c).letters;
    return s.length === 1 ? s : normalizeLetters(c);
  });
  const n = chars.length;
  // memo[i] = segmentaciones posibles desde la posición i
  const memo = new Map<number, number[][]>();
  function solve(i: number): number[][] {
    const cached = memo.get(i);
    if (cached) return cached;
    if (i === n) return [[]];
    const results: number[][] = [];
    for (let j = Math.min(n, i + 7); j > i; j--) {
      const letters = plain.slice(i, j).join('');
      let end = j;
      // permitir un número al final de la sílaba
      if (end < n && plain[end] === '#') end++;
      if (letters.includes('#')) continue;
      const d = decompose(letters);
      // Se aceptan formas mal escritas que se entienden (xiou, jü…): la
      // corrección dirá después cómo se escribe.
      if (d && SYLLABLE_SET.has(d.canonical)) {
        for (const rest of solve(end)) {
          results.push([end, ...rest]);
          if (results.length > 40) break;
        }
      }
    }
    memo.set(i, results);
    return results;
  }
  const all = solve(0);
  if (all.length === 0) {
    // No se pudo segmentar: devolver el bloque entero para que la corrección
    // diga "no reconozco esta sílaba".
    return [chunk];
  }
  let chosen = all[0];
  if (wanted !== undefined) {
    const withCount = all.find((a) => a.length === wanted);
    if (withCount) chosen = withCount;
  } else {
    chosen = all.reduce((best, a) => (a.length < best.length ? a : best), all[0]);
  }
  const out: string[] = [];
  let start = 0;
  for (const end of chosen) {
    out.push(chars.slice(start, end).join(''));
    start = end;
  }
  return out;
}

export function sameSyl(a: Syl, b: Syl): boolean {
  return a.initial === b.initial && a.final === b.final && a.tone === b.tone;
}

export function toneNameEs(t: Tone): string {
  return t === 5 ? 'tono neutro' : `${['primer', 'segundo', 'tercer', 'cuarto'][t - 1]} tono`;
}
