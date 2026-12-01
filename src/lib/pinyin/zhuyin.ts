import { APICAL_INITIALS, type Final, type Initial, type Syl, type Tone } from './types';

/** 注音符號 (zhuyin / bopomofo), el sistema que se usa en Taiwán. */
const INITIAL_ZY: Record<Exclude<Initial, ''>, string> = {
  b: 'ㄅ', p: 'ㄆ', m: 'ㄇ', f: 'ㄈ',
  d: 'ㄉ', t: 'ㄊ', n: 'ㄋ', l: 'ㄌ',
  g: 'ㄍ', k: 'ㄎ', h: 'ㄏ',
  j: 'ㄐ', q: 'ㄑ', x: 'ㄒ',
  zh: 'ㄓ', ch: 'ㄔ', sh: 'ㄕ', r: 'ㄖ',
  z: 'ㄗ', c: 'ㄘ', s: 'ㄙ',
};

const FINAL_ZY: Record<Final, string> = {
  a: 'ㄚ', o: 'ㄛ', e: 'ㄜ', ê: 'ㄝ', ai: 'ㄞ', ei: 'ㄟ', ao: 'ㄠ', ou: 'ㄡ',
  an: 'ㄢ', en: 'ㄣ', ang: 'ㄤ', eng: 'ㄥ', ong: 'ㄨㄥ', er: 'ㄦ',
  i: 'ㄧ', ia: 'ㄧㄚ', io: 'ㄧㄛ', ie: 'ㄧㄝ', iao: 'ㄧㄠ', iou: 'ㄧㄡ', ian: 'ㄧㄢ',
  in: 'ㄧㄣ', iang: 'ㄧㄤ', ing: 'ㄧㄥ', iong: 'ㄩㄥ',
  u: 'ㄨ', ua: 'ㄨㄚ', uo: 'ㄨㄛ', uai: 'ㄨㄞ', uei: 'ㄨㄟ', uan: 'ㄨㄢ', uen: 'ㄨㄣ',
  uang: 'ㄨㄤ', ueng: 'ㄨㄥ',
  ü: 'ㄩ', üe: 'ㄩㄝ', üan: 'ㄩㄢ', ün: 'ㄩㄣ',
};

const TONE_ZY: Record<Tone, string> = { 1: '', 2: 'ˊ', 3: 'ˇ', 4: 'ˋ', 5: '' };

/** Sílaba → zhuyin. Ej.: {x, iou, 1} → "ㄒㄧㄡ"; {zh, i, 4} → "ㄓˋ"; neutro → "˙ㄇㄚ". */
export function toZhuyin(s: Syl): string {
  const ini = s.initial === '' ? '' : INITIAL_ZY[s.initial];
  const fin = s.final === 'i' && APICAL_INITIALS.has(s.initial) ? '' : FINAL_ZY[s.final];
  const body = ini + fin;
  if (s.tone === 5) return '˙' + body;
  return body + TONE_ZY[s.tone];
}

const ZY_TO_INITIAL = new Map<string, Initial>(
  Object.entries(INITIAL_ZY).map(([k, v]) => [v, k as Initial]),
);

const ZY_TO_FINAL = new Map<string, Final>();
for (const [k, v] of Object.entries(FINAL_ZY) as [Final, string][]) {
  // ㄨㄥ es "ong" con consonante y "ueng" (weng) sin consonante; se decide abajo.
  if (k === 'ueng') continue;
  ZY_TO_FINAL.set(v, k);
}

/** zhuyin → sílaba. Devuelve null si no se puede leer. */
export function fromZhuyin(zy: string): Syl | null {
  let s = zy.trim();
  let tone: Tone = 1;
  if (s.startsWith('˙')) {
    tone = 5;
    s = s.slice(1);
  }
  const last = s.slice(-1);
  if (last === 'ˊ') tone = 2;
  else if (last === 'ˇ') tone = 3;
  else if (last === 'ˋ') tone = 4;
  else if (last === 'ˉ') tone = 1;
  if ('ˊˇˋˉ'.includes(last)) s = s.slice(0, -1);
  if (!s) return null;

  let initial: Initial = '';
  const first = s[0];
  if (ZY_TO_INITIAL.has(first)) {
    initial = ZY_TO_INITIAL.get(first)!;
    s = s.slice(1);
  }
  let final: Final | undefined;
  if (s === '') {
    if (!APICAL_INITIALS.has(initial)) return null;
    final = 'i';
  } else if (s === 'ㄨㄥ') {
    final = initial === '' ? 'ueng' : 'ong';
  } else {
    final = ZY_TO_FINAL.get(s);
  }
  if (!final) return null;
  return { initial, final, tone };
}
