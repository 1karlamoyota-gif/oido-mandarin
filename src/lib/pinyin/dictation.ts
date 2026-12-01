import { readToneToken } from './marks';
import { decompose, spell } from './spell';
import { SYLLABLE_SET } from './inventory';
import { splitPinyin, splitPinyinAlternative, toMarked, toneNameEs } from './syllable';
import type { Syl, Tone } from './types';

export interface ExpectedSyl extends Syl {
  /** Otros tonos aceptados (p. ej. cambios de tono de 一 y 不, o 3+3 → 2+3). */
  altTones?: Tone[];
}

export type PartStatus = 'ok' | 'wrong' | 'missing';

export interface SylGrade {
  expected: ExpectedSyl;
  given: string | null;
  initial: PartStatus;
  final: PartStatus;
  tone: PartStatus;
  /** El sonido está bien pero la forma escrita no sigue las reglas (jü → ju). */
  spellingNote?: string;
  /** Mensajes en español para la persona. */
  notes: string[];
  ok: boolean;
}

export interface DictationGrade {
  ok: boolean;
  syllables: SylGrade[];
  extra: string[];
  /** Resumen: cuántas iniciales/finales/tonos fallaron. */
  counts: { initial: number; final: number; tone: number; spelling: number };
}

function matchScore(parts: string[], expected: ExpectedSyl[]): number {
  let score = 0;
  parts.forEach((p, k) => {
    const exp = expected[k];
    if (!exp) {
      score -= 1;
      return;
    }
    const d = decompose(readToneToken(p).letters);
    if (!d) return;
    if (d.initial === exp.initial) score++;
    if (d.final === exp.final) score++;
  });
  return score;
}

/** La final como se ve escrita (ui), y entre paréntesis la forma completa (uei) si cambia. */
function finalLabel(initial: ExpectedSyl['initial'], final: ExpectedSyl['final']): string {
  const w = spell(initial, final);
  const shown = initial === '' ? w : w.slice(initial.length);
  return shown === final ? final : `${shown} (forma completa: ${final})`;
}

function initialLabel(i: string): string {
  return i === '' ? '(sin inicial)' : i;
}

/**
 * Corrige un dictado por partes: inicial, final y tono de cada sílaba.
 * El tono puede escribirse con número (xiu1) o con marca (xiū).
 */
export function gradeDictation(input: string, expected: ExpectedSyl[]): DictationGrade {
  // Dos formas posibles de separar; se usa la que más se parece a lo esperado.
  const plain = splitPinyin(input) ?? [input];
  const alt = plain.length !== expected.length ? splitPinyinAlternative(input, expected.length) : null;
  const parts = alt && matchScore(alt, expected) > matchScore(plain, expected) ? alt : plain;
  const anyNumber = /[0-5]/.test(input);
  const syllables: SylGrade[] = [];
  const counts = { initial: 0, final: 0, tone: 0, spelling: 0 };

  for (let k = 0; k < expected.length; k++) {
    const exp = expected[k];
    const raw = parts[k];
    const g: SylGrade = {
      expected: exp,
      given: raw ?? null,
      initial: 'missing',
      final: 'missing',
      tone: 'missing',
      notes: [],
      ok: false,
    };
    if (raw === undefined) {
      g.notes.push(`Falta la sílaba ${k + 1} (${toMarked(exp)}).`);
      counts.initial++;
      counts.final++;
      counts.tone++;
      syllables.push(g);
      continue;
    }
    const tok = readToneToken(raw);
    const d = decompose(tok.letters);
    if (!d || !SYLLABLE_SET.has(d.canonical)) {
      g.initial = 'wrong';
      g.final = 'wrong';
      g.notes.push(`"${raw}" no es una sílaba del mandarín. Era ${toMarked(exp)}.`);
      counts.initial++;
      counts.final++;
    } else {
      g.initial = d.initial === exp.initial ? 'ok' : 'wrong';
      g.final = d.final === exp.final ? 'ok' : 'wrong';
      if (g.initial === 'wrong') {
        counts.initial++;
        g.notes.push(
          `Inicial: escribiste ${initialLabel(d.initial)}, era ${initialLabel(exp.initial)}.`,
        );
      }
      if (g.final === 'wrong') {
        counts.final++;
        g.notes.push(`Final: escribiste ${finalLabel(d.initial, d.final)}, era ${finalLabel(exp.initial, exp.final)}.`);
      }
      if (g.initial === 'ok' && g.final === 'ok' && !d.spelledCorrectly) {
        g.spellingNote = `El sonido está bien, pero se escribe "${d.canonical}" (no "${tok.letters}").`;
        g.notes.push(g.spellingNote);
        counts.spelling++;
      }
    }
    // Tono
    let given: Tone | null = tok.tone;
    if (given === null) {
      // Sin número ni marca: si la persona escribe con números, cuenta como "falta el tono";
      // si escribe con marcas, sin marca = tono neutro.
      given = anyNumber ? null : 5;
    }
    if (given === null) {
      g.tone = exp.tone === 5 ? 'ok' : 'missing';
      if (g.tone !== 'ok') {
        counts.tone++;
        g.notes.push(`Falta el tono. Era ${toneNameEs(exp.tone)}.`);
      }
    } else if (given === exp.tone) {
      g.tone = 'ok';
    } else if (exp.altTones?.includes(given)) {
      g.tone = 'ok';
      g.notes.push(
        `Tono aceptado: escribiste el tono como se pronuncia (${given}); en el diccionario se escribe ${exp.tone}.`,
      );
    } else {
      g.tone = 'wrong';
      counts.tone++;
      g.notes.push(`Tono: escribiste ${toneNameEs(given)}, era ${toneNameEs(exp.tone)}.`);
    }
    g.ok = g.initial === 'ok' && g.final === 'ok' && g.tone === 'ok' && !g.spellingNote;
    syllables.push(g);
  }
  const extra = parts.slice(expected.length);
  return {
    ok: syllables.every((s) => s.ok) && extra.length === 0,
    syllables,
    extra,
    counts,
  };
}
