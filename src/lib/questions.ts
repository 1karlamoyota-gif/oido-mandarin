import {
  cwAudio,
  dictationPool,
  sandhiPool,
  toneSylPool,
  toneWordPool,
  type AudioRef,
  type DictEntry,
  type DictLevel,
  type Item,
  type Library,
  type SandhiEntry,
  type ToneSylEntry,
  type WordEntry,
} from './content';
import { ALL_PAIRS, pairsOf, type PairGroupId, type SylPair } from './pairs';
import {
  decompose,
  FINALS,
  INITIALS,
  nonExistentCandidates,
  parseSyllable,
  spellWithRules,
  SYLLABLE_SET,
  SYLLABLES,
  toneMarkIndex,
  toZhuyin,
  TRICKY_REAL,
  type ExpectedSyl,
  type Final,
  type Initial,
  type NonExistReason,
  type SandhiKind,
  type SpellRule,
  type Syl,
  type Tone,
} from './pinyin';
import { pickNext, type Card } from './srs';
import { pick, shuffle } from './util';

export type Kind =
  | 'tone-syl'
  | 'tone-word'
  | 'neutral'
  | 'sandhi'
  | 'pair-id'
  | 'pair-ax'
  | 'rule-combine'
  | 'rule-exists'
  | 'rule-mark'
  | 'rule-zhuyin'
  | 'dictation'
  | 'flash';

export const KIND_LABEL: Record<Kind, string> = {
  'tone-syl': 'Tono de una sílaba',
  'tone-word': 'Tonos de una palabra',
  neutral: '¿Tono neutro?',
  sandhi: 'Cambios de tono',
  'pair-id': '¿Cuál de las dos?',
  'pair-ax': '¿Iguales o distintas?',
  'rule-combine': 'Escribe la sílaba',
  'rule-exists': '¿Existe esta sílaba?',
  'rule-mark': '¿Dónde va la marca?',
  'rule-zhuyin': 'Pinyin y zhuyin',
  dictation: 'Dictado',
  flash: 'Tarjeta de palabra',
};

export type Question =
  | { kind: 'tone-syl'; key: string; entry: ToneSylEntry }
  | { kind: 'tone-word'; key: string; entry: WordEntry }
  | { kind: 'neutral'; key: string; entry: WordEntry; isNeutral: boolean }
  | { kind: 'sandhi'; key: string; entry: SandhiEntry }
  | { kind: 'pair-id'; key: string; pair: SylPair; options: [string, string]; answer: number; audio: AudioRef }
  | { kind: 'pair-ax'; key: string; pair: SylPair; first: string; second: string; same: boolean }
  | { kind: 'rule-combine'; key: string; initial: Initial; final: Final; answer: string; rules: SpellRule[] }
  | { kind: 'rule-exists'; key: string; syl: string; exists: boolean; reason?: NonExistReason }
  | { kind: 'rule-mark'; key: string; written: string; tone: Tone; answerIdx: number }
  | { kind: 'rule-zhuyin'; key: string; dir: 'p2z' | 'z2p'; syl: Syl; options: Syl[]; answer: number }
  | { kind: 'dictation'; key: string; entry: DictEntry }
  | { kind: 'flash'; key: string; item: Item };

export interface Ctx {
  lib: Library;
  cards: Map<string, Card>;
  recent: Set<string>;
  /** Para el repaso nocturno: solo estas claves. */
  onlyKeys?: Set<string>;
}

/** Opciones de cada ejercicio (qué subgrupo practicar). */
export interface Focus {
  pairGroup?: PairGroupId;
  pairContrast?: string;
  dictLevel?: DictLevel;
  lesson?: string;
  /** solo tonos 2 y 3, etc. */
  tones?: Tone[];
  sandhiKind?: SandhiKind;
  ruleTag?: 'y' | 'w' | 'yu' | 'short' | 'jqx';
}

function restrict<T extends { key: string }>(pool: T[], ctx: Ctx): T[] {
  if (!ctx.onlyKeys) return pool;
  return pool.filter((p) => ctx.onlyKeys!.has(p.key));
}

// Cache de grupos por biblioteca
const cache = new WeakMap<Library, Map<string, unknown>>();
function cached<T>(lib: Library, name: string, make: () => T): T {
  let m = cache.get(lib);
  if (!m) {
    m = new Map();
    cache.set(lib, m);
  }
  if (!m.has(name)) m.set(name, make());
  return m.get(name) as T;
}

export function makeQuestion(kind: Kind, ctx: Ctx, focus: Focus = {}): Question | null {
  const { lib, cards, recent } = ctx;
  switch (kind) {
    case 'tone-syl': {
      let pool = cached(lib, 'ts', () => toneSylPool(lib));
      if (focus.tones) pool = pool.filter((e) => focus.tones!.includes(e.syl.tone));
      const e = pickNext(restrict(pool, ctx), cards, recent);
      return e && { kind, key: e.key, entry: e };
    }
    case 'tone-word': {
      let pool = cached(lib, 'tw', () => toneWordPool(lib));
      if (focus.tones) pool = pool.filter((e) => e.tones.some((t) => focus.tones!.includes(t)));
      const e = pickNext(restrict(pool, ctx), cards, recent, Date.now(), { newWindow: 12 });
      return e && { kind, key: e.key, entry: e };
    }
    case 'neutral': {
      const base = cached(lib, 'nt', () => toneWordPool(lib, 'nt'));
      // la mitad con tono neutro, la mitad sin
      const neutral = base.filter((e) => e.tones[1] === 5);
      const full = base.filter((e) => e.tones[1] !== 5);
      const pool = Math.random() < 0.5 ? neutral : full;
      const e = pickNext(restrict(pool, ctx), cards, recent) ?? pickNext(restrict(base, ctx), cards, recent);
      return e && { kind, key: e.key, entry: e, isNeutral: e.tones[1] === 5 };
    }
    case 'sandhi': {
      let pool = cached(lib, 'sd', () => sandhiPool(lib));
      if (focus.sandhiKind) pool = pool.filter((e) => e.kind === focus.sandhiKind);
      const e = pickNext(restrict(pool, ctx), cards, recent);
      return e && { kind, key: e.key, entry: e };
    }
    case 'pair-id': {
      let pool = focus.pairGroup ? pairsOf(focus.pairGroup) : ALL_PAIRS;
      if (focus.pairContrast) pool = pool.filter((p) => p.contrast === focus.pairContrast);
      const entries = pool.map((p) => ({ ...p, key: `pi:${p.key}` }));
      const e = pickNext(restrict(weakFirst(entries, ctx), ctx), cards, recent, Date.now(), { newWindow: 20 });
      if (!e) return null;
      const answer = Math.random() < 0.5 ? 0 : 1;
      const target = answer === 0 ? e.a : e.b;
      return { kind, key: e.key, pair: e, options: [e.a, e.b], answer, audio: cwAudio(target)! };
    }
    case 'pair-ax': {
      let pool = focus.pairGroup ? pairsOf(focus.pairGroup) : ALL_PAIRS;
      if (focus.pairContrast) pool = pool.filter((p) => p.contrast === focus.pairContrast);
      const entries = pool.map((p) => ({ ...p, key: `pa:${p.key}` }));
      const e = pickNext(restrict(weakFirst(entries, ctx), ctx), cards, recent, Date.now(), { newWindow: 20 });
      if (!e) return null;
      const same = Math.random() < 0.4;
      const [x, y] = shuffle([e.a, e.b]);
      return { kind, key: e.key, pair: e, first: x, second: same ? x : y, same };
    }
    case 'rule-combine':
      return makeCombine(ctx, focus);
    case 'rule-exists':
      return makeExists(ctx);
    case 'rule-mark':
      return makeMark(ctx);
    case 'rule-zhuyin':
      return makeZhuyin(ctx);
    case 'flash': {
      // Palabras y correcciones que salieron en las conversaciones (solo texto: no tienen audio humano)
      const pool = lib.items
        .filter((i) => i.g === 'u' && /^(Conversación|Correcciones)/.test(i.lesson ?? ''))
        .map((i) => ({ key: `fl:${i.id}`, item: i }));
      const e = pickNext(restrict(pool, ctx), cards, recent, Date.now(), { newWindow: 10 });
      return e && { kind, key: e.key, item: e.item };
    }
    case 'dictation': {
      const level = focus.dictLevel ?? 'syl';
      const pool = cached(lib, `dc:${level}:${focus.lesson ?? ''}`, () => dictationPool(lib, level, focus.lesson));
      const e = pickNext(restrict(pool, ctx), cards, recent, Date.now(), { newWindow: 10 });
      return e && { kind, key: e.key, entry: e };
    }
  }
}

/** Da más peso a los contrastes en los que más fallas. */
function weakFirst<T extends SylPair & { key: string }>(entries: T[], ctx: Ctx): T[] {
  const byContrast = new Map<string, { n: number; ok: number }>();
  for (const e of entries) {
    const c = ctx.cards.get(e.key);
    if (!c) continue;
    const s = byContrast.get(e.contrast) ?? { n: 0, ok: 0 };
    s.n += c.seen;
    s.ok += c.correct;
    byContrast.set(e.contrast, s);
  }
  if (byContrast.size === 0) return shuffle(entries);
  const acc = (e: T) => {
    const s = byContrast.get(e.contrast);
    return s ? (s.ok + 1) / (s.n + 2) : 0.5;
  };
  return shuffle(entries).sort((a, b) => acc(a) - acc(b));
}

// ---------------------------------------------------------------------------
// C. Reglas de pinyin

const RULE_FINALS: Record<NonNullable<Focus['ruleTag']>, [Initial, Final][]> = {
  y: ['i', 'ia', 'ie', 'iao', 'iou', 'ian', 'in', 'iang', 'ing', 'iong'].map((f) => ['', f as Final]),
  w: ['u', 'ua', 'uo', 'uai', 'uei', 'uan', 'uen', 'uang', 'ueng'].map((f) => ['', f as Final]),
  yu: ['ü', 'üe', 'üan', 'ün'].map((f) => ['', f as Final]),
  short: [
    ['x', 'iou'], ['j', 'iou'], ['l', 'iou'], ['n', 'iou'], ['q', 'iou'], ['d', 'iou'], ['m', 'iou'],
    ['g', 'uei'], ['d', 'uei'], ['h', 'uei'], ['k', 'uei'], ['sh', 'uei'], ['zh', 'uei'], ['t', 'uei'], ['s', 'uei'],
    ['l', 'uen'], ['c', 'uen'], ['d', 'uen'], ['h', 'uen'], ['k', 'uen'], ['zh', 'uen'], ['ch', 'uen'], ['s', 'uen'],
  ],
  jqx: [
    ['j', 'ü'], ['q', 'ü'], ['x', 'ü'], ['j', 'üe'], ['q', 'üe'], ['x', 'üe'], ['j', 'üan'], ['q', 'üan'],
    ['x', 'üan'], ['j', 'ün'], ['q', 'ün'], ['x', 'ün'], ['l', 'ü'], ['n', 'ü'], ['l', 'üe'], ['n', 'üe'],
  ],
};

function allCombos(): [Initial, Final][] {
  const out: [Initial, Final][] = [];
  for (const i of ['', ...INITIALS] as Initial[]) {
    for (const f of FINALS) {
      const w = spellWithRules(i, f).written;
      if (SYLLABLE_SET.has(w)) out.push([i, f]);
    }
  }
  return out;
}
const ALL_COMBOS = allCombos();

function makeCombine(ctx: Ctx, focus: Focus): Question | null {
  let pool: [Initial, Final][];
  if (focus.ruleTag) pool = RULE_FINALS[focus.ruleTag];
  else {
    // 70 % con alguna regla, 30 % cualquiera
    const ruled = Object.values(RULE_FINALS).flat();
    pool = Math.random() < 0.7 ? ruled : ALL_COMBOS;
  }
  const entries = pool
    .filter(([i, f]) => SYLLABLE_SET.has(spellWithRules(i, f).written))
    .map(([i, f]) => ({ key: `rc:${i}+${f}`, i, f }));
  const e = pickNext(restrict(entries, ctx), ctx.cards, ctx.recent, Date.now(), { newWindow: entries.length });
  if (!e) return null;
  const r = spellWithRules(e.i, e.f);
  return { kind: 'rule-combine', key: e.key, initial: e.i, final: e.f, answer: r.written, rules: r.rules };
}

const NONEXIST = nonExistentCandidates();

function makeExists(ctx: Ctx): Question | null {
  type E = { key: string; syl: string; exists: boolean; reason?: NonExistReason };
  const fake: E[] = NONEXIST.map((c) => ({ key: `re:${c.syl}`, syl: c.syl, exists: false, reason: c.reason }));
  const real: E[] = [...new Set([...TRICKY_REAL, ...SYLLABLES])].map((s) => ({ key: `re:${s}`, syl: s, exists: true }));
  const pool = Math.random() < 0.5 ? fake : real;
  const e = pickNext(restrict(shuffle(pool), ctx), ctx.cards, ctx.recent, Date.now(), { newWindow: pool.length });
  return e && { kind: 'rule-exists', key: e.key, syl: e.syl, exists: e.exists, reason: e.reason };
}

function makeMark(ctx: Ctx): Question | null {
  // Sílabas con dos o más vocales (donde la regla importa).
  const multi = SYLLABLES.filter((s) => (s.match(/[aeiouüê]/g) ?? []).length >= 2);
  const entries = shuffle(multi).map((w) => ({ key: `rm:${w}`, w }));
  const e = pickNext(restrict(entries, ctx), ctx.cards, ctx.recent, Date.now(), { newWindow: entries.length });
  if (!e) return null;
  const tone = pick([1, 2, 3, 4] as Tone[]);
  return { kind: 'rule-mark', key: e.key, written: e.w, tone, answerIdx: toneMarkIndex(e.w) };
}

function makeZhuyin(ctx: Ctx): Question | null {
  const entries = shuffle([...SYLLABLES]).map((w) => ({ key: `rz:${w}`, w }));
  const e = pickNext(restrict(entries, ctx), ctx.cards, ctx.recent, Date.now(), { newWindow: entries.length });
  if (!e) return null;
  const d = decompose(e.w)!;
  const tone = pick([1, 2, 3, 4, 5] as Tone[]);
  const syl: Syl = { initial: d.initial, final: d.final, tone };
  const options = zhuyinDistractors(syl);
  const answer = options.findIndex((o) => o.initial === syl.initial && o.final === syl.final && o.tone === syl.tone);
  return { kind: 'rule-zhuyin', key: e.key, dir: Math.random() < 0.5 ? 'p2z' : 'z2p', syl, options, answer };
}

const SIMILAR_INITIALS: Partial<Record<Initial, Initial[]>> = {
  b: ['p', 'm', 'd'], p: ['b', 'f', 't'], m: ['n', 'b'], f: ['h', 'p'], d: ['t', 'b'], t: ['d', 'k'],
  n: ['l', 'm'], l: ['n', 'r'], g: ['k', 'h'], k: ['g', 'h'], h: ['f', 'k'], j: ['q', 'zh', 'z'],
  q: ['j', 'ch', 'c'], x: ['sh', 's', 'q'], zh: ['z', 'j', 'ch'], ch: ['c', 'q', 'zh'], sh: ['s', 'x', 'r'],
  r: ['l', 'sh'], z: ['zh', 'c', 'j'], c: ['ch', 'z', 'q'], s: ['sh', 'x'],
};

function zhuyinDistractors(s: Syl): Syl[] {
  const out: Syl[] = [s];
  const seen = new Set([toZhuyin(s)]);
  const tryAdd = (c: Syl) => {
    const w = spellWithRules(c.initial, c.final).written;
    if (!SYLLABLE_SET.has(w)) return;
    const z = toZhuyin(c);
    if (seen.has(z)) return;
    seen.add(z);
    out.push(c);
  };
  for (const i of shuffle(SIMILAR_INITIALS[s.initial] ?? [])) tryAdd({ ...s, initial: i });
  for (const f of shuffle([...FINALS])) {
    if (out.length >= 3) break;
    if (f[0] === s.final[0] || f.slice(-1) === s.final.slice(-1)) tryAdd({ ...s, final: f });
  }
  for (const t of shuffle([1, 2, 3, 4, 5] as Tone[])) {
    if (out.length >= 4) break;
    tryAdd({ ...s, tone: t });
  }
  while (out.length < 4) {
    const w = pick(SYLLABLES);
    const d = decompose(w)!;
    tryAdd({ initial: d.initial, final: d.final, tone: pick([1, 2, 3, 4, 5] as Tone[]) });
  }
  return shuffle(out.slice(0, 4));
}

// ---------------------------------------------------------------------------

/** Audio(s) que suena(n) al empezar la pregunta. */
export function questionAudio(q: Question): string[] {
  switch (q.kind) {
    case 'tone-syl':
    case 'tone-word':
    case 'neutral':
    case 'sandhi':
    case 'dictation':
      return q.entry.audio.src ? [q.entry.audio.src] : [];
    case 'pair-id':
      return [q.audio.src];
    case 'pair-ax':
      return [cwAudio(q.first)!.src, cwAudio(q.second)!.src];
    default:
      return [];
  }
}

export function itemOf(q: Question): Item | undefined {
  if ('entry' in q && 'item' in q.entry) return q.entry.item;
  return undefined;
}

export function expectedOf(q: Question): ExpectedSyl[] {
  if (q.kind === 'dictation') return q.entry.expected;
  return [];
}

export { parseSyllable };
