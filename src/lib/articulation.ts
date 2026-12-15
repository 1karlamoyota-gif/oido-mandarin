import { PAIR_GROUPS } from './pairs';
import { APICAL_INITIALS, toZhuyin, written, type Initial, type Syl } from './pinyin';
import { TONE_HINT, TONE_LABEL } from './tones';

/**
 * Consejos de pronunciación escritos para la app (fonética estándar del mandarín),
 * para no depender de lo que diga la IA. Se usan cuando el tutor detecta que una
 * sílaba sonó distinta de lo esperado.
 */
export const INITIAL_TIP: Record<Exclude<Initial, ''>, string> = {
  b: 'Labios juntos; se abren SIN soplo de aire. Suena parecido a la "p" del español.',
  p: 'Labios juntos; se abren CON un soplo fuerte de aire (el papel se mueve).',
  m: 'Labios juntos; el aire sale por la nariz, como la "m" del español.',
  f: 'Los dientes de arriba tocan el labio de abajo, como la "f" del español.',
  d: 'La punta de la lengua toca detrás de los dientes de arriba y se suelta SIN soplo. Suena parecido a la "t" del español.',
  t: 'La punta de la lengua toca detrás de los dientes de arriba (como en d) y se suelta CON un soplo fuerte de aire.',
  n: 'La punta de la lengua toca detrás de los dientes de arriba; el aire sale por la nariz.',
  l: 'La punta de la lengua toca detrás de los dientes de arriba y el aire sale por los lados, como la "l" del español.',
  g: 'La parte de atrás de la lengua toca el fondo del paladar y se suelta SIN soplo. Suena parecido a la "k" del español.',
  k: 'La parte de atrás de la lengua toca el fondo del paladar (como en g) y se suelta CON un soplo fuerte de aire.',
  h: 'El aire roza en el fondo de la boca, como una "j" española suave.',
  j: 'La punta de la lengua abajo, detrás de los dientes de abajo; el medio de la lengua sube al paladar. SIN soplo. Labios estirados, como sonriendo.',
  q: 'La punta de la lengua abajo, detrás de los dientes de abajo; el medio de la lengua sube al paladar (como en j) y se suelta CON un soplo fuerte de aire. Labios estirados.',
  x: 'La punta de la lengua abajo, detrás de los dientes de abajo; el medio de la lengua se acerca al paladar SIN tocarlo y el aire pasa rozando, como una "sh" suave con sonrisa.',
  zh: 'La punta de la lengua sube y se curva un poco hacia atrás, detrás de la encía de arriba; se suelta SIN soplo.',
  ch: 'La punta de la lengua sube y se curva un poco hacia atrás, detrás de la encía de arriba (como en zh), y se suelta CON un soplo fuerte de aire.',
  sh: 'La punta de la lengua sube y se curva un poco hacia atrás, SIN tocar el paladar: el aire pasa rozando.',
  r: 'La punta de la lengua sube y se curva hacia atrás SIN tocar (como en sh) y la voz zumba. No es la "r" del español: no vibra ni golpea.',
  z: 'La punta de la lengua detrás de los dientes de arriba; suena como "ds", SIN soplo.',
  c: 'La punta de la lengua detrás de los dientes de arriba (como en z); suena como "ts", CON un soplo fuerte.',
  s: 'Como la "s" del español: la punta de la lengua detrás de los dientes de arriba.',
};

const ASPIRATED: Record<string, string> = { b: 'p', d: 't', g: 'k', j: 'q', zh: 'ch', z: 'c' };
const ASP_PAIRS = new Set(Object.entries(ASPIRATED).flatMap(([a, b]) => [`${a}/${b}`, `${b}/${a}`]));
const JQX = new Set(['j', 'q', 'x']);
const RETRO = new Set(['zh', 'ch', 'sh', 'r']);
const DENTAL = new Set(['z', 'c', 's']);

function groupTip(id: string): string[] {
  return PAIR_GROUPS.find((g) => g.id === id)?.tip ?? [];
}

export interface SoundTip {
  title: string;
  lines: string[];
  showTones?: boolean;
}

/** Explica en español qué cambia entre la sílaba esperada y la que se oyó, y cómo decirla bien. */
export function soundTips(expected: Syl, heard: Syl | null): SoundTip[] {
  const out: SoundTip[] = [];
  if (!heard) {
    if (expected.initial) out.push({ title: `Sonido "${expected.initial}"`, lines: [INITIAL_TIP[expected.initial]] });
    out.push({ title: TONE_LABEL[expected.tone], lines: [TONE_HINT[expected.tone]], showTones: true });
    return out;
  }
  if (expected.initial !== heard.initial) {
    const e = expected.initial;
    const h = heard.initial;
    const lines: string[] = [];
    if (e) lines.push(`${e}: ${INITIAL_TIP[e]}`);
    if (h) lines.push(`Lo que sonó (${h}): ${INITIAL_TIP[h]}`);
    if (ASP_PAIRS.has(`${e}/${h}`)) lines.push(...groupTip('asp').slice(0, 2));
    else if ((JQX.has(e) || RETRO.has(e) || DENTAL.has(e)) && (JQX.has(h) || RETRO.has(h) || DENTAL.has(h))) {
      // Las tres familias: j q x · zh ch sh r · z c s
      const fam = (i: string) => (JQX.has(i) ? 0 : RETRO.has(i) ? 1 : 2);
      const g = groupTip('jqx');
      if (fam(e) !== fam(h)) lines.push(g[fam(e)], g[fam(h)]);
      if (expected.final === 'i') lines.push(g[3]);
    }
    else if ((e === 'r' && h === 'l') || (e === 'l' && h === 'r')) lines.push(groupTip('rl')[2]);
    out.push({ title: `Inicial: se dice "${e || 'sin consonante'}", sonó "${h || 'sin consonante'}"`, lines });
  }
  if (expected.final !== heard.final) {
    const e = expected.final;
    const h = heard.final;
    const lines: string[] = [];
    const nng = (a: string, b: string) => a.endsWith('n') && b === a + 'g';
    if (nng(e, h) || nng(h, e)) lines.push(...groupTip('nng').slice(0, 2));
    else if (e.replace('ü', 'u') === h.replace('ü', 'u')) lines.push(...groupTip('uu').slice(0, 2));
    if (e === 'i' && APICAL_INITIALS.has(expected.initial))
      lines.push('En zhi, chi, shi, ri, zi, ci, si la "i" no es una i: es la misma consonante que sigue sonando.');
    lines.push(`La sílaba correcta se escribe "${written(expected)}" (zhuyin ${toZhuyin(expected)}).`);
    out.push({ title: `Final: se dice "${e}", sonó "${h}"`, lines });
  }
  if (expected.tone !== heard.tone) {
    out.push({
      title: `Tono: es el ${TONE_LABEL[expected.tone].toLowerCase()}, sonó el ${TONE_LABEL[heard.tone].toLowerCase()}`,
      lines: [TONE_HINT[expected.tone]],
      showTones: true,
    });
  }
  return out;
}
