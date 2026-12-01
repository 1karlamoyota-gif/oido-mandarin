import type { Tone } from './types';
import { normalizeLetters } from './spell';

const MARKED: Record<string, [string, string, string, string]> = {
  a: ['ā', 'á', 'ǎ', 'à'],
  o: ['ō', 'ó', 'ǒ', 'ò'],
  e: ['ē', 'é', 'ě', 'è'],
  i: ['ī', 'í', 'ǐ', 'ì'],
  u: ['ū', 'ú', 'ǔ', 'ù'],
  ü: ['ǖ', 'ǘ', 'ǚ', 'ǜ'],
  ê: ['ê̄', 'ế', 'ê̌', 'ề'],
};

/**
 * Índice de la letra que lleva la marca de tono:
 * 1) la a; 2) si no hay a, la o o la e; 3) en "iu" y "ui", la segunda vocal;
 * 4) si no, la única vocal.
 */
export function toneMarkIndex(written: string): number {
  const s = written;
  let i = s.indexOf('a');
  if (i >= 0) return i;
  i = s.indexOf('o');
  if (i >= 0) return i;
  i = s.indexOf('e');
  if (i >= 0) return i;
  i = s.indexOf('ê');
  if (i >= 0) return i;
  i = s.indexOf('iu');
  if (i >= 0) return i + 1;
  i = s.indexOf('ui');
  if (i >= 0) return i + 1;
  for (let k = 0; k < s.length; k++) if ('iuü'.includes(s[k])) return k;
  return -1;
}

/** Pone la marca de tono: ("xiu", 1) → "xiū". Tono 5 (neutro) no lleva marca. */
export function addToneMark(written: string, tone: Tone): string {
  if (tone === 5) return written;
  const idx = toneMarkIndex(written);
  if (idx < 0) return written;
  const ch = written[idx];
  const marked = MARKED[ch]?.[tone - 1];
  if (!marked) return written;
  return written.slice(0, idx) + marked + written.slice(idx + 1);
}

const COMBINING_TO_TONE: Record<string, Tone> = {
  '̄': 1, // macrón ā
  '́': 2, // agudo á
  '̌': 3, // caron ǎ
  '̆': 3, // breve ă (error común del teclado)
  '̀': 4, // grave à
};

export interface ToneToken {
  /** letras sin tono, normalizadas (con ü) */
  letters: string;
  /** tono escrito; null si no se escribió ninguno */
  tone: Tone | null;
  /** cómo se escribió el tono */
  via: 'number' | 'mark' | 'none';
}

/**
 * Lee UNA sílaba escrita con número (xiu1, lv4, ma0, ma5) o con marca (xiū, lǜ).
 * También acepta "u:" y "v" para ü.
 */
export function readToneToken(raw: string): ToneToken {
  let s = raw.trim();
  const numMatch = s.match(/^(.*?)([0-5])$/);
  if (numMatch) {
    const n = Number(numMatch[2]);
    const letters = stripMarks(numMatch[1]).letters;
    return { letters, tone: (n === 0 ? 5 : n) as Tone, via: 'number' };
  }
  const { letters, tone } = stripMarks(s);
  return { letters, tone, via: tone === null ? 'none' : 'mark' };
}

/** Quita las marcas de tono y devuelve el tono encontrado (si hay). */
export function stripMarks(raw: string): { letters: string; tone: Tone | null } {
  const decomposed = raw.normalize('NFD');
  let tone: Tone | null = null;
  let out = '';
  for (const ch of decomposed) {
    if (ch in COMBINING_TO_TONE) {
      tone = COMBINING_TO_TONE[ch];
      continue;
    }
    out += ch;
  }
  return { letters: normalizeLetters(out.normalize('NFC')), tone };
}

/** "xiu1" → "xiū"; "lv4" → "lǜ"; "ma5" → "ma". */
export function numberedToMarked(numbered: string): string {
  return numbered
    .trim()
    .split(/\s+/)
    .map((tok) => {
      const t = readToneToken(tok);
      return addToneMark(t.letters, t.tone ?? 5);
    })
    .join(' ');
}

export function toneOfNumbered(tok: string): Tone {
  const t = readToneToken(tok);
  return t.tone ?? 5;
}
