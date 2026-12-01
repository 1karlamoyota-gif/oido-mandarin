import { CW_SYLLABLES } from './content';
import { spell, decompose, type Final, type Initial } from './pinyin';

export type PairGroupId = 'asp' | 'jqx' | 'uu' | 'nng' | 'rl';

export interface PairGroup {
  id: PairGroupId;
  name: string;
  short: string;
  tip: string[];
  taiwan?: string;
}

export const PAIR_GROUPS: PairGroup[] = [
  {
    id: 'asp',
    name: 'Con aire y sin aire',
    short: 'b/p · d/t · g/k · j/q · zh/ch · z/c',
    tip: [
      'Pon una hoja de papel delante de la boca.',
      'Con p, t, k, q, ch y c sale un soplo de aire fuerte: el papel se mueve.',
      'Con b, d, g, j, zh y z no sale ese soplo: el papel casi no se mueve.',
      'Truco para hispanohablantes: la b, d, g del chino suenan parecidas a la p, t, k del español (que no llevan soplo). La p, t, k del chino llevan un soplo extra.',
      'Ninguna de ellas hace vibrar la garganta: la diferencia es solo el aire.',
    ],
  },
  {
    id: 'jqx',
    name: 'j q x · zh ch sh · z c s',
    short: 'ji/zhi/zi · qi/chi/ci · xi/shi/si',
    tip: [
      'j, q, x: la punta de la lengua toca detrás de los dientes de abajo; la parte de en medio de la lengua sube hacia el paladar. Labios estirados, como sonriendo.',
      'zh, ch, sh (y r): la punta de la lengua sube y se curva un poco hacia atrás, detrás de la encía de arriba. Labios un poco hacia afuera.',
      'z, c, s: la punta de la lengua toca detrás de los dientes de arriba. z suena como "ds" sin vibrar; c como "ts" con soplo; s como la s del español.',
      'Ojo con la i: en ji, qi, xi es una i de verdad. En zhi, chi, shi, ri, zi, ci, si NO es una i: es el mismo sonido de la consonante que sigue zumbando.',
    ],
    taiwan:
      'En el habla de todos los días en Taiwán, mucha gente pronuncia zh, ch, sh con la lengua menos curvada, casi como z, c, s. En clase se enseña la forma con la lengua curvada.',
  },
  {
    id: 'uu',
    name: 'ü y u',
    short: 'lü/lu · nü/nu · yu/wu',
    tip: [
      'u: labios redondos y hacia adelante, la lengua atrás (como la u del español).',
      'ü: di "i" y, sin mover la lengua, pon los labios redondos como para "u". La lengua se queda adelante.',
      'Si el sonido "se mueve" de i a u, no es ü: la ü es un solo sonido, sin moverse.',
      'Recuerda: después de j, q, x y en yu, la ü se escribe sin puntos, pero suena igual.',
    ],
  },
  {
    id: 'nng',
    name: 'n y ng al final',
    short: 'an/ang · en/eng · in/ing · ian/iang · uan/uang',
    tip: [
      '-n: al terminar, la punta de la lengua toca detrás de los dientes de arriba (como la n de "pan").',
      '-ng: al terminar, la punta de la lengua NO sube; la parte de atrás de la lengua sube hacia el fondo del paladar, como la n de "tengo". La boca queda más abierta.',
      'Con ang, la a suena más atrás y más abierta que en an.',
    ],
    taiwan:
      'En el habla de Taiwán, mucha gente no distingue bien in/ing y en/eng. Para entender, fíjate también en el contexto.',
  },
  {
    id: 'rl',
    name: 'r y l',
    short: 'ru/lu · rao/lao · ren/…',
    tip: [
      'l: como la l del español; la punta de la lengua toca detrás de los dientes de arriba.',
      'r: la punta de la lengua sube y se curva hacia atrás (como para zh, ch, sh) pero SIN tocar. Suena con zumbido, sin vibrar ni golpear como la r del español.',
      'Nunca hagas vibrar la r: no es "rr" ni la r de "pero".',
    ],
  },
];

export interface SylPair {
  key: string;
  group: PairGroupId;
  contrast: string; // "b/p", "an/ang", "ji/zhi"…
  a: string; // sílaba con número
  b: string;
}

const CW_SET = new Set(CW_SYLLABLES.map((x) => x.name));

function numbered(initial: Initial, final: Final, tone: number): string {
  return spell(initial, final).replace(/ü/g, 'v') + tone;
}

function addPairs(out: SylPair[], group: PairGroupId, contrast: string, pairs: [string, string][]) {
  for (const [a, b] of pairs) {
    if (CW_SET.has(a) && CW_SET.has(b)) out.push({ key: `${group}:${a}|${b}`, group, contrast, a, b });
  }
}

function buildPairs(): SylPair[] {
  const out: SylPair[] = [];
  const finals = new Set<Final>();
  for (const x of CW_SYLLABLES) finals.add(x.syl.final);

  const initialContrast = (group: PairGroupId, x: Initial, y: Initial) => {
    const pairs: [string, string][] = [];
    for (const f of finals) for (const t of [1, 2, 3, 4]) pairs.push([numbered(x, f, t), numbered(y, f, t)]);
    addPairs(out, group, `${x}/${y}`, pairs);
  };
  for (const [x, y] of [['b', 'p'], ['d', 't'], ['g', 'k'], ['j', 'q'], ['zh', 'ch'], ['z', 'c']] as [Initial, Initial][]) {
    initialContrast('asp', x, y);
  }
  initialContrast('rl', 'r', 'l');

  // ji / zhi / zi, qi / chi / ci, xi / shi / si
  const triples: [string, string, string][] = [['ji', 'zhi', 'zi'], ['qi', 'chi', 'ci'], ['xi', 'shi', 'si']];
  for (const [p, r, d] of triples) {
    for (const [x, y] of [[p, r], [p, d], [r, d]]) {
      const pairs: [string, string][] = [];
      for (const t of [1, 2, 3, 4]) pairs.push([x + t, y + t]);
      addPairs(out, 'jqx', `${x}/${y}`, pairs);
    }
  }

  // ü / u
  for (const [x, y] of [['lv', 'lu'], ['nv', 'nu'], ['yu', 'wu']]) {
    const pairs: [string, string][] = [];
    for (const t of [1, 2, 3, 4]) pairs.push([x + t, y + t]);
    addPairs(out, 'uu', `${x.replace('v', 'ü')}/${y}`, pairs);
  }

  // -n / -ng
  const initials: Initial[] = ['', 'b', 'p', 'm', 'f', 'd', 't', 'n', 'l', 'g', 'k', 'h', 'j', 'q', 'x', 'zh', 'ch', 'sh', 'r', 'z', 'c', 's'];
  for (const [fn, fng] of [['an', 'ang'], ['en', 'eng'], ['in', 'ing'], ['ian', 'iang'], ['uan', 'uang']] as [Final, Final][]) {
    const pairs: [string, string][] = [];
    for (const i of initials) for (const t of [1, 2, 3, 4]) pairs.push([numbered(i, fn, t), numbered(i, fng, t)]);
    addPairs(out, 'nng', `${fn}/${fng}`, pairs);
  }
  return out;
}

export const ALL_PAIRS: SylPair[] = buildPairs();

export function pairsOf(group: PairGroupId): SylPair[] {
  return ALL_PAIRS.filter((p) => p.group === group);
}

/** ¿En qué parte se diferencian? (para decir "fallaste la inicial / la final") */
export function pairDifference(p: SylPair): 'inicial' | 'final' | 'inicial y final' {
  const a = decompose(p.a.replace(/[0-9]/, ''))!;
  const b = decompose(p.b.replace(/[0-9]/, ''))!;
  if (a.initial !== b.initial && a.final !== b.final) return 'inicial y final';
  return a.initial !== b.initial ? 'inicial' : 'final';
}
