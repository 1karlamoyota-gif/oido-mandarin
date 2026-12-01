/** Tono: 1–4 y 5 = tono neutro (轻声 / 輕聲). */
export type Tone = 1 | 2 | 3 | 4 | 5;

export const INITIALS = [
  'b', 'p', 'm', 'f',
  'd', 't', 'n', 'l',
  'g', 'k', 'h',
  'j', 'q', 'x',
  'zh', 'ch', 'sh', 'r',
  'z', 'c', 's',
] as const;

/** '' = sin inicial (la sílaba empieza con vocal: a, o, e, y…, w…). */
export type Initial = (typeof INITIALS)[number] | '';

/**
 * Finales en su forma "completa" (abstracta), como en las tablas de los libros:
 * iou, uei, uen, ü, üe, üan, ün… La forma escrita cambia según las reglas.
 * Después de z c s zh ch sh r, "i" es la i especial (zhi, ci…).
 */
export const FINALS = [
  'a', 'o', 'e', 'ê', 'ai', 'ei', 'ao', 'ou', 'an', 'en', 'ang', 'eng', 'ong', 'er',
  'i', 'ia', 'io', 'ie', 'iao', 'iou', 'ian', 'in', 'iang', 'ing', 'iong',
  'u', 'ua', 'uo', 'uai', 'uei', 'uan', 'uen', 'uang', 'ueng',
  'ü', 'üe', 'üan', 'ün',
] as const;

export type Final = (typeof FINALS)[number];

/** Una sílaba descompuesta. */
export interface Syl {
  initial: Initial;
  final: Final;
  tone: Tone;
}

export const APICAL_INITIALS: ReadonlySet<string> = new Set(['z', 'c', 's', 'zh', 'ch', 'sh', 'r']);
export const JQX: ReadonlySet<string> = new Set(['j', 'q', 'x']);
