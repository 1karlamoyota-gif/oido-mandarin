import itemsJson from '../data/items.json';
import syllablesJson from '../data/syllables.json';
import { db, type UserAudio, type UserItem } from './db';
import {
  parseSyllable,
  spokenTones,
  toMarked,
  type ExpectedSyl,
  type SandhiKind,
  type Syl,
  type Tone,
} from './pinyin';

export interface AudioRef {
  src: string; // "cw/ma1.mp3", "yt/xie4xie5.mp3" o "user:<id>"
  voice: string; // 'cw' | 'yt' | 'user:<id>'
}

export interface Item {
  id: string;
  h: string;
  /** pinyin con números, separado por espacios */
  p: string;
  es: string;
  /** w = palabra, s = cambio de tono, c = carácter, p = frase, u = del usuario */
  g: 'w' | 's' | 'c' | 'p' | 'u';
  tw?: string;
  audio: AudioRef[];
  lesson?: string;
  syls: Syl[];
}

export interface Voice {
  id: string;
  name: string;
  origin: string;
  detail: string;
}

export const BUILTIN_VOICES: Record<string, Voice> = {
  cw: {
    id: 'cw',
    name: 'Chen Wang 王琛',
    origin: 'China continental',
    detail: 'Mujer, de Jiangsu (China). Grabó todas las sílabas. Licencia CC BY-SA 3.0.',
  },
  yt: {
    id: 'yt',
    name: 'Yue Tan',
    origin: 'China continental',
    detail: 'Mujer. Grabó las palabras (colección Shtooka). Licencia CC BY-SA.',
  },
};

interface RawItem {
  id: string;
  h: string;
  p: string;
  es: string;
  g: Item['g'];
  tw?: string;
  a: { f: string; v: string }[];
}

function parseSyls(p: string): Syl[] {
  const out: Syl[] = [];
  for (const tok of p.split(/\s+/).filter(Boolean)) {
    const s = parseSyllable(tok);
    if (!s) return [];
    out.push(s);
  }
  return out;
}

/**
 * Grabaciones que NO se usan para preguntar el tono, porque un análisis de la
 * curva de tono (scripts/check_tones.py) mostró que podrían no coincidir con su
 * etiqueta. Mejor quitarlas que enseñar algo equivocado.
 */
export const DOUBTFUL_CW_BASES = new Set(['rua', 'lve', 'rui', 'weng', 'qun']);
export const DOUBTFUL_ITEMS = new Set(['很:hen3', '想:xiang3', '冷:leng3', '肉:rou4', '晚:wan3', '外:wai4', '女:nv3', '右:you4']);
/**
 * Grabaciones que empiezan o terminan de golpe (sin silencio), probablemente cortadas.
 * Se midió con un análisis de volumen al principio y al final de cada archivo. No se usan.
 */
export const CUT_CW_FILES = new Set(['cai2', 'fei1', 'fu2', 'ka2', 'kai2', 'pai2', 'pan2', 'qi2', 'qiu2', 'ta1', 'wei3']);
export const CUT_YT_FILES = new Set(['yt/shi4.mp3', 'yt/jiu3.mp3', 'yt/shu1fu5.mp3']);

export const BUILTIN_ITEMS: Item[] = (itemsJson as RawItem[]).map((r) => ({
  id: r.id,
  h: r.h,
  p: r.p,
  es: r.es,
  g: r.g,
  tw: r.tw,
  audio: r.a.filter((a) => !CUT_YT_FILES.has(a.f)).map((a) => ({ src: a.f, voice: a.v })),
  syls: parseSyls(r.p),
}));

/** Sílabas grabadas por Chen Wang: "ma1" → Syl */
export const CW_SYLLABLES: { name: string; syl: Syl }[] = (syllablesJson as string[])
  .filter((name) => !DOUBTFUL_CW_BASES.has(name.slice(0, -1)) && !CUT_CW_FILES.has(name) && !name.endsWith('5'))
  .map((name) => ({ name, syl: parseSyllable(name) }))
  .filter((x): x is { name: string; syl: Syl } => x.syl !== null);

const CW_BY_NUMBERED = new Map(CW_SYLLABLES.map((x) => [x.name, x]));

export function cwAudio(numbered: string): AudioRef | null {
  return CW_BY_NUMBERED.has(numbered) ? { src: `cw/${numbered}.mp3`, voice: 'cw' } : null;
}

export function sylKey(s: Syl): string {
  return toMarked(s);
}

// ---------------------------------------------------------------------------
// Contenido del usuario

export interface Library {
  items: Item[]; // incorporados + del usuario
  userItems: UserItem[];
  userAudio: UserAudio[];
  voices: Record<string, Voice>;
}

export async function loadLibrary(): Promise<Library> {
  const d = await db();
  const userItems = await d.getAll('userItems');
  const userAudio = await d.getAll('userAudio');
  const voices: Record<string, Voice> = { ...BUILTIN_VOICES };
  for (const a of userAudio) {
    voices['user:' + a.id] = {
      id: 'user:' + a.id,
      name: a.speaker || (a.kind === 'libro' ? 'Audio del libro' : 'Sin nombre'),
      origin: a.kind === 'libro' ? 'Libro (uso personal)' : a.kind === 'nativo' ? 'Hablante nativo' : 'Mi voz',
      detail: a.kind === 'libro' ? `Archivo: ${a.name}` : a.consent ? 'Grabado con permiso.' : '',
    };
  }
  const byName = new Map<string, UserAudio[]>();
  for (const a of userAudio) {
    const k = a.name.toLowerCase();
    byName.set(k, [...(byName.get(k) ?? []), a]);
  }
  const byItem = new Map<string, UserAudio[]>();
  for (const a of userAudio) {
    if (!a.itemId || a.kind === 'yo') continue;
    byItem.set(a.itemId, [...(byItem.get(a.itemId) ?? []), a]);
  }
  const toRef = (a: UserAudio): AudioRef => ({ src: 'user:' + a.id, voice: 'user:' + a.id });

  const items: Item[] = BUILTIN_ITEMS.map((it) => {
    const extra = byItem.get(it.id) ?? [];
    return extra.length ? { ...it, audio: [...it.audio, ...extra.map(toRef)] } : it;
  });
  for (const u of userItems) {
    const audios = [
      ...(u.audioFile ? byName.get(u.audioFile.toLowerCase()) ?? [] : []),
      ...(byItem.get(u.id) ?? []),
    ].filter((a) => a.kind !== 'yo');
    items.push({
      id: u.id,
      h: u.h,
      p: u.p,
      es: u.es,
      g: 'u',
      lesson: u.lesson,
      audio: audios.map(toRef),
      syls: u.p ? parseSyls(u.p) : [],
    });
  }
  return { items, userItems, userAudio, voices };
}

// ---------------------------------------------------------------------------
// Grupos de ejercicios

export interface ToneSylEntry {
  key: string;
  syl: Syl;
  audio: AudioRef;
  item?: Item;
}

/** Sílabas sueltas para reconocer el tono: Chen Wang + caracteres de Yue Tan (otra voz). */
export function toneSylPool(lib: Library): ToneSylEntry[] {
  const common = new Set<string>();
  for (const it of lib.items) for (const s of it.syls) common.add(`${s.initial}${s.final}`);
  const fromItems: ToneSylEntry[] = lib.items
    .filter((it) => (it.g === 'c' || (it.g === 'u' && it.syls.length === 1)) && it.audio.length > 0 && it.syls.length === 1 && !it.tw)
    .filter((it) => !DOUBTFUL_ITEMS.has(it.id))
    .filter((it) => it.syls[0].tone !== 5)
    .map((it) => ({ key: `ts:${it.id}`, syl: it.syls[0], audio: it.audio[it.audio.length - 1], item: it }));
  const cw: ToneSylEntry[] = CW_SYLLABLES.map(({ name, syl }) => ({
    key: `ts:cw:${name}`,
    syl,
    audio: { src: `cw/${name}.mp3`, voice: 'cw' },
  }));
  const cwCommon = cw.filter((e) => common.has(`${e.syl.initial}${e.syl.final}`));
  const cwRest = cw.filter((e) => !common.has(`${e.syl.initial}${e.syl.final}`));
  // Intercalar voces: primero lo más común.
  const out: ToneSylEntry[] = [];
  const a = shuffleStable(cwCommon);
  const b = shuffleStable(fromItems);
  while (a.length || b.length) {
    if (a.length) out.push(a.shift()!);
    if (a.length) out.push(a.shift()!);
    if (b.length) out.push(b.shift()!);
  }
  return [...out, ...shuffleStable(cwRest)];
}

/** Mezcla "estable" (la misma en cada carga) para que el orden de lo nuevo no salte. */
function shuffleStable<T extends { key: string }>(arr: T[]): T[] {
  const h = (s: string) => {
    let x = 2166136261;
    for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619);
    return x >>> 0;
  };
  return arr.slice().sort((p, q) => h(p.key) - h(q.key));
}

export interface WordEntry {
  key: string;
  item: Item;
  audio: AudioRef;
  tones: Tone[];
}

function twoSyllableWithAudio(lib: Library): Item[] {
  return lib.items.filter((it) => it.syls.length === 2 && it.audio.length > 0 && !it.tw && [...it.h].length === 2);
}

/** Palabras de dos sílabas SIN cambio de tono (los cambios van en su propio ejercicio). */
export function toneWordPool(lib: Library, prefix = 'tw'): WordEntry[] {
  return shuffleStable(
    twoSyllableWithAudio(lib)
      .filter((it) => !spokenTones(it.h, it.syls.map((s) => s.tone)))
      .map((it) => ({
        key: `${prefix}:${it.id}`,
        item: it,
        audio: it.audio[it.audio.length - 1],
        tones: it.syls.map((s) => s.tone),
      })),
  );
}

export interface SandhiEntry extends WordEntry {
  spoken: Tone[];
  kind: SandhiKind;
}

export function sandhiPool(lib: Library): SandhiEntry[] {
  const out: SandhiEntry[] = [];
  for (const it of twoSyllableWithAudio(lib)) {
    const tones = it.syls.map((s) => s.tone);
    const sp = spokenTones(it.h, tones);
    const isYiBu = [...it.h][0] === '一' || [...it.h][0] === '不';
    if (sp) out.push({ key: `sd:${it.id}`, item: it, audio: it.audio[it.audio.length - 1], tones, spoken: sp.tones, kind: sp.kind });
    else if (isYiBu) {
      // 不 + 1/2/3: no cambia (sirve para comparar)
      out.push({ key: `sd:${it.id}`, item: it, audio: it.audio[it.audio.length - 1], tones, spoken: tones, kind: [...it.h][0] === '一' ? 'yi' : 'bu' });
    }
  }
  return shuffleStable(out);
}

/** Tonos aceptados al escribir un ítem (para el dictado). */
export function expectedFor(item: Item): ExpectedSyl[] {
  const tones = item.syls.map((s) => s.tone);
  const sp = spokenTones(item.h, tones);
  return item.syls.map((s, i) => {
    const e: ExpectedSyl = { ...s };
    if (sp && sp.tones[i] !== s.tone) e.altTones = [sp.tones[i]];
    return e;
  });
}

export interface DictEntry {
  key: string;
  expected: ExpectedSyl[];
  audio: AudioRef;
  item?: Item;
  level: DictLevel;
}

export type DictLevel = 'syl' | 'word' | 'phrase' | 'lesson';

export function dictationPool(lib: Library, level: DictLevel, lesson?: string): DictEntry[] {
  if (level === 'syl') {
    return toneSylPool(lib).map((e) => ({
      key: `dc:${e.key}`,
      expected: [e.syl],
      audio: e.audio,
      item: e.item,
      level,
    }));
  }
  const items = lib.items.filter((it) => {
    if (it.syls.length === 0 || it.tw) return false;
    if (level === 'lesson') return it.g === 'u' && (!lesson || it.lesson === lesson);
    if (level === 'word') return (it.g === 'w' || it.g === 's' || (it.g === 'u' && it.syls.length <= 2)) && it.syls.length >= 2;
    return it.g === 'p' || (it.g === 'u' && it.syls.length >= 3);
  });
  // Los ítems del usuario sin audio se incluyen: el ejercicio dirá "sin audio" y pasará al siguiente.
  return shuffleStable(
    items.map((it) => ({
      key: `dc:${it.id}`,
      expected: expectedFor(it),
      audio: it.audio[it.audio.length - 1] ?? { src: '', voice: '' },
      item: it,
      level,
    })),
  ).sort((a, b) => Number(Boolean(b.audio.src)) - Number(Boolean(a.audio.src)));
}

/** Otra palabra con ciertos tonos (para "escuchar lo que elegiste"). */
export function wordWithTones(pool: WordEntry[], tones: Tone[], exceptId?: string): WordEntry | undefined {
  const same = pool.filter((w) => w.tones.join() === tones.join() && w.item.id !== exceptId);
  return same[Math.floor(Math.random() * same.length)];
}

export function lessons(lib: Library): string[] {
  return [...new Set(lib.userItems.map((u) => u.lesson).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'es', { numeric: true }),
  );
}
