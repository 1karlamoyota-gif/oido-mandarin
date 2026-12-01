import { SYLLABLE_SET } from './inventory';
import type { SpellRule } from './spell';
import type { Tone } from './types';

/** Explicación corta en español de cada regla de escritura. */
export const SPELL_RULE_ES: Record<SpellRule, string> = {
  'y-i': 'Sin inicial, i se escribe yi (in → yin, ing → ying).',
  'y-replace': 'Sin inicial, la i del principio se cambia por y (ia → ya, ie → ye, iao → yao, iou → you, ian → yan, iang → yang, iong → yong).',
  'w-u': 'Sin inicial, u se escribe wu.',
  'w-replace': 'Sin inicial, la u del principio se cambia por w (ua → wa, uo → wo, uai → wai, uei → wei, uan → wan, uen → wen, uang → wang, ueng → weng).',
  yu: 'Sin inicial, ü se escribe yu (üe → yue, üan → yuan, ün → yun).',
  'short-iu': 'Con inicial, iou se acorta a iu (x + iou → xiu).',
  'short-ui': 'Con inicial, uei se acorta a ui (g + uei → gui).',
  'short-un': 'Con inicial, uen se acorta a un (l + uen → lun).',
  'jqx-u': 'Después de j, q, x la ü se escribe sin puntos: ju = jü, que = qüe, xuan = xüan.',
  none: 'Aquí no cambia nada: se escribe inicial + final.',
};

export type NonExistReason =
  | 'jqx-only-i-u'
  | 'gkh-no-i-u'
  | 'retroflex-no-i-u'
  | 'dental-no-i-u'
  | 'bpmf-no-u'
  | 'bpmf-o'
  | 'f-no-i'
  | 'dt-no-u';

export const NONEXIST_ES: Record<NonExistReason, string> = {
  'jqx-only-i-u': 'j, q y x solo se combinan con i y con ü (y la ü se escribe u: ju, que, xuan).',
  'gkh-no-i-u': 'g, k y h nunca se combinan con i ni con ü.',
  'retroflex-no-i-u': 'zh, ch, sh y r no se combinan con i ni con ü (zhi, chi, shi, ri llevan una i especial, sin más letras).',
  'dental-no-i-u': 'z, c y s no se combinan con i ni con ü (zi, ci, si llevan una i especial, sin más letras).',
  'bpmf-no-u': 'b, p, m y f nunca se combinan con ü.',
  'bpmf-o': 'Después de b, p, m y f se escribe o, no uo (bo, po, mo, fo).',
  'f-no-i': 'f nunca se combina con i.',
  'dt-no-u': 'd y t nunca se combinan con ü.',
};

interface Candidate {
  syl: string;
  reason: NonExistReason;
}

/** Sílabas que NO existen, cada una con la regla que lo explica. */
export function nonExistentCandidates(): Candidate[] {
  const out: Candidate[] = [];
  const add = (syl: string, reason: NonExistReason) => {
    if (!SYLLABLE_SET.has(syl)) out.push({ syl, reason });
  };
  for (const i of ['j', 'q', 'x']) {
    for (const f of ['a', 'o', 'e', 'ai', 'ei', 'ao', 'ou', 'an', 'en', 'ang', 'eng', 'ong']) add(i + f, 'jqx-only-i-u');
  }
  for (const i of ['g', 'k', 'h']) {
    for (const f of ['i', 'ia', 'ie', 'iao', 'ian', 'in', 'ing', 'iang', 'ü', 'üe']) add(i + f, 'gkh-no-i-u');
  }
  for (const i of ['zh', 'ch', 'sh', 'r']) {
    for (const f of ['ia', 'ie', 'iao', 'ian', 'in', 'ing', 'iang', 'ü', 'üe']) add(i + f, 'retroflex-no-i-u');
  }
  for (const i of ['z', 'c', 's']) {
    for (const f of ['ia', 'ie', 'iao', 'ian', 'in', 'ing', 'iang', 'ü', 'üe']) add(i + f, 'dental-no-i-u');
  }
  for (const i of ['b', 'p', 'm', 'f']) {
    for (const f of ['ü', 'üe', 'üan', 'ün']) add(i + f, 'bpmf-no-u');
    add(i + 'uo', 'bpmf-o');
  }
  for (const f of ['i', 'ie', 'ian', 'in', 'ing']) add('f' + f, 'f-no-i');
  for (const i of ['d', 't']) for (const f of ['ü', 'üe']) add(i + f, 'dt-no-u');
  return out;
}

/** Sílabas que SÍ existen y suelen confundir (buenas para mezclar en el ejercicio). */
export const TRICKY_REAL = [
  'ju', 'qu', 'xu', 'jue', 'que', 'xue', 'juan', 'quan', 'xuan', 'jun', 'qun', 'xun',
  'lü', 'nü', 'lüe', 'nüe', 'lu', 'nu', 'yu', 'yue', 'yuan', 'yun', 'you', 'wei', 'wen', 'weng',
  'zhi', 'chi', 'shi', 'ri', 'zi', 'ci', 'si', 'ji', 'qi', 'xi',
  'bo', 'po', 'mo', 'fo', 'duo', 'tuo', 'guo', 'kuo', 'huo',
  'xiu', 'jiu', 'gui', 'dui', 'lun', 'cun', 'zhong', 'jiong', 'qiong', 'xiong', 'yong',
].filter((s) => SYLLABLE_SET.has(s));

// ---------------------------------------------------------------------------
// Cambios de tono (sandhi). Solo los básicos.

export type SandhiKind = '33' | 'yi' | 'bu';

/**
 * Tonos que se PRONUNCIAN en una palabra de dos sílabas, a partir de los tonos
 * que se ESCRIBEN (diccionario). Reglas básicas:
 *  - 3 + 3 → 2 + 3
 *  - 不 (bù) + 4 → bú + 4
 *  - 一 (yī) + 4 → yí; 一 + 1, 2 o 3 → yì
 * Devuelve null si no hay cambio.
 */
export function spokenTones(
  chars: string,
  tones: Tone[],
): { tones: Tone[]; kind: SandhiKind } | null {
  if (tones.length !== 2 || [...chars].length !== 2) return null;
  const [a, b] = tones;
  const first = [...chars][0];
  if (first === '不' && a === 4 && b === 4) return { tones: [2, 4], kind: 'bu' };
  if (first === '一' && a === 1) {
    if (b === 4) return { tones: [2, 4], kind: 'yi' };
    if (b === 1 || b === 2 || b === 3) return { tones: [4, b], kind: 'yi' };
  }
  if (a === 3 && b === 3) return { tones: [2, 3], kind: '33' };
  return null;
}

export const SANDHI_ES: Record<SandhiKind, string> = {
  '33': 'Dos terceros tonos seguidos: el primero se pronuncia como segundo tono (3 + 3 → 2 + 3). Se sigue escribiendo con tercer tono: 你好 nǐ hǎo suena ní hǎo.',
  yi: '一 (yī) cambia: antes de cuarto tono se dice yí (一定 yídìng); antes de primer, segundo o tercer tono se dice yì (一起 yìqǐ). Solo, al contar o al final, se dice yī.',
  bu: '不 (bù) antes de otro cuarto tono se dice bú (不要 búyào, 不是 búshì). Antes de los otros tonos se queda bù.',
};
