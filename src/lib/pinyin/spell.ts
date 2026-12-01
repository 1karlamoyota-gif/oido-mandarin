import { FINALS, INITIALS, JQX, type Final, type Initial } from './types';

const FINAL_SET: ReadonlySet<string> = new Set(FINALS);

/** Regla aplicada al escribir, para poder explicarla en español. */
export type SpellRule =
  | 'y-i' // i → yi, in → yin, ing → ying
  | 'y-replace' // ia → ya, ie → ye, iao → yao, iou → you, ian → yan…
  | 'w-u' // u → wu
  | 'w-replace' // ua → wa, uo → wo, uei → wei…
  | 'yu' // ü → yu, üe → yue, üan → yuan, ün → yun
  | 'short-iu' // iou → iu
  | 'short-ui' // uei → ui
  | 'short-un' // uen → un
  | 'jqx-u' // j q x + ü → u
  | 'none';

export interface SpellResult {
  written: string;
  rules: SpellRule[];
}

/**
 * Escribe una sílaba a partir de inicial + final "completa", aplicando las reglas
 * de ortografía del pinyin. No comprueba si la sílaba existe.
 */
export function spellWithRules(initial: Initial, final: Final): SpellResult {
  const rules: SpellRule[] = [];
  if (initial === '') {
    if (final === 'i' || final === 'in' || final === 'ing') {
      rules.push('y-i');
      return { written: 'y' + final, rules };
    }
    if (final.startsWith('i')) {
      rules.push('y-replace');
      return { written: 'y' + final.slice(1), rules };
    }
    if (final === 'u') {
      rules.push('w-u');
      return { written: 'wu', rules };
    }
    if (final.startsWith('u')) {
      rules.push('w-replace');
      return { written: 'w' + final.slice(1), rules };
    }
    if (final.startsWith('ü')) {
      rules.push('yu');
      return { written: 'yu' + final.slice(1), rules };
    }
    return { written: final, rules: ['none'] };
  }
  let f: string = final;
  if (f === 'iou') {
    f = 'iu';
    rules.push('short-iu');
  } else if (f === 'uei') {
    f = 'ui';
    rules.push('short-ui');
  } else if (f === 'uen') {
    f = 'un';
    rules.push('short-un');
  }
  if (JQX.has(initial) && f.startsWith('ü')) {
    f = 'u' + f.slice(1);
    rules.push('jqx-u');
  }
  if (rules.length === 0) rules.push('none');
  return { written: initial + f, rules };
}

export function spell(initial: Initial, final: Final): string {
  return spellWithRules(initial, final).written;
}

/** Normaliza lo que escribe la persona: minúsculas, v → ü, u: → ü. */
export function normalizeLetters(s: string): string {
  return s
    .normalize('NFC')
    .toLowerCase()
    .replace(/u:/g, 'ü')
    .replace(/v/g, 'ü')
    .replace(/ü/g, 'ü');
}

const INITIALS_BY_LENGTH = [...INITIALS].sort((a, b) => b.length - a.length);

export interface Decomposed {
  initial: Initial;
  final: Final;
  /** true si la forma escrita sigue las reglas (p. ej. "ju" y no "jü"). */
  spelledCorrectly: boolean;
  /** forma correcta según las reglas */
  canonical: string;
}

/**
 * Descompone una sílaba escrita (sin tono) en inicial + final completa.
 * Acepta también formas mal escritas que se entienden (jü, xiou, guei, i, u, ü…)
 * para poder decir "el sonido está bien, pero se escribe así".
 * Devuelve null si no se puede interpretar.
 */
export function decompose(raw: string): Decomposed | null {
  const s = normalizeLetters(raw);
  if (!s || !/^[a-zêü]+$/.test(s)) return null;

  let initial: Initial = '';
  let rest = s;
  for (const ini of INITIALS_BY_LENGTH) {
    if (s.startsWith(ini) && s.length > ini.length) {
      initial = ini;
      rest = s.slice(ini.length);
      break;
    }
  }

  let final: string | null = null;
  if (initial === '') {
    if (rest.startsWith('yu')) final = 'ü' + rest.slice(2);
    else if (rest === 'yi' || rest === 'yin' || rest === 'ying') final = rest.slice(1);
    else if (rest.startsWith('yi')) final = rest.slice(1); // "yia" mal escrito → ia
    else if (rest.startsWith('y')) final = 'i' + rest.slice(1);
    else if (rest === 'wu') final = 'u';
    else if (rest.startsWith('wu')) final = rest.slice(1); // "wua" mal escrito → ua
    else if (rest.startsWith('w')) final = 'u' + rest.slice(1);
    else final = rest; // a, o, e, ai… o formas sin y/w (i, u, ü, iou…)
    if (final === 'iu') final = 'iou';
    if (final === 'ui') final = 'uei';
    if (final === 'un') final = 'uen';
  } else {
    let r = rest;
    if (JQX.has(initial) && r.startsWith('u')) r = 'ü' + r.slice(1);
    if (r === 'iu') r = 'iou';
    else if (r === 'ui') r = 'uei';
    else if (r === 'un') r = 'uen';
    final = r;
  }
  // "ueng" después de consonante se escribe "ong"
  if (initial !== '' && final === 'ueng') final = 'ong';
  // "lue"/"nue" sin puntos: se entiende como lüe/nüe (pero se escribe con ü)
  if ((initial === 'l' || initial === 'n') && final === 'ue') final = 'üe';
  if (!FINAL_SET.has(final)) return null;
  const fin = final as Final;
  const canonical = spell(initial, fin);
  return { initial, final: fin, spelledCorrectly: canonical === s, canonical };
}
