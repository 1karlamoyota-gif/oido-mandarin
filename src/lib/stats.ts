import { db, kvGet } from './db';
import { review, newCard, type Card } from './srs';
import { addDays, dayKey } from './util';

export interface TagStat {
  n: number;
  ok: number;
  /** últimos resultados, '1' = bien, '0' = mal (máx. 30) */
  last: string;
}
export type Stats = Record<string, TagStat>;
export type DayLog = Record<string, { n: number; ok: number; ms: number }>;
export type Confusion = Record<string, number>; // "esperado>elegido" → veces

export interface AnswerRecord {
  kind: string;
  key: string;
  correct: boolean;
  /** etiquetas para las estadísticas: 'tone:2', 'pair:b/p', 'dict:tone'… con su propio resultado */
  tagResults: [string, boolean][];
  /** confusiones de tono: [esperado, elegido] */
  confusions?: [string, string][];
  expected?: string;
  given?: string;
  ms?: number;
  /** false = no actualizar la repetición espaciada (p. ej. prueba de clase) */
  srs?: boolean;
}

/** Guarda una respuesta: tarjeta, estadísticas, día y registro. Todo en una transacción. */
export async function recordAnswer(
  rec: AnswerRecord,
  cards: Map<string, Card>,
): Promise<Card | undefined> {
  const d = await db();
  const tx = d.transaction(['cards', 'kv', 'attempts'], 'readwrite');
  const now = Date.now();
  let card: Card | undefined;
  if (rec.srs !== false) {
    const prev = cards.get(rec.key) ?? (await tx.objectStore('cards').get(rec.key)) ?? newCard(rec.key);
    card = review(prev, rec.correct, now);
    cards.set(rec.key, card);
    await tx.objectStore('cards').put(card);
  }
  const kv = tx.objectStore('kv');
  const stats = ((await kv.get('stats')) as Stats | undefined) ?? {};
  for (const [tag, ok] of rec.tagResults) {
    const s = stats[tag] ?? { n: 0, ok: 0, last: '' };
    s.n++;
    if (ok) s.ok++;
    s.last = (s.last + (ok ? '1' : '0')).slice(-30);
    stats[tag] = s;
  }
  await kv.put(stats, 'stats');
  const days = ((await kv.get('days')) as DayLog | undefined) ?? {};
  const k = dayKey();
  const day = days[k] ?? { n: 0, ok: 0, ms: 0 };
  day.n++;
  if (rec.correct) day.ok++;
  day.ms += Math.min(rec.ms ?? 0, 120_000);
  days[k] = day;
  await kv.put(days, 'days');
  if (rec.confusions?.length) {
    const conf = ((await kv.get('confusion')) as Confusion | undefined) ?? {};
    for (const [e, c] of rec.confusions) conf[`${e}>${c}`] = (conf[`${e}>${c}`] ?? 0) + 1;
    await kv.put(conf, 'confusion');
  }
  await tx.objectStore('attempts').add({
    ts: now,
    kind: rec.kind,
    key: rec.key,
    correct: rec.correct,
    tags: rec.tagResults.map(([t]) => t),
    expected: rec.expected,
    given: rec.given,
    ms: rec.ms,
  });
  await tx.done;
  return card;
}

export async function loadStats(): Promise<{ stats: Stats; days: DayLog; confusion: Confusion }> {
  return {
    stats: await kvGet<Stats>('stats', {}),
    days: await kvGet<DayLog>('days', {}),
    confusion: await kvGet<Confusion>('confusion', {}),
  };
}

/** Días seguidos practicando (hoy cuenta si ya practicaste; si no, se cuenta hasta ayer). */
export function streak(days: DayLog, today = dayKey()): number {
  let k = days[today]?.n ? today : addDays(today, -1);
  let count = 0;
  while (days[k]?.n) {
    count++;
    k = addDays(k, -1);
  }
  return count;
}

/** Errores de hoy (claves), para el repaso de la noche. */
export async function todaysMistakes(): Promise<string[]> {
  const d = await db();
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const list = await d.getAllFromIndex('attempts', 'ts', IDBKeyRange.lowerBound(start.getTime()));
  const out = new Set<string>();
  for (const a of list) if (!a.correct) out.add(a.key);
  return [...out];
}

/** Precisión "suavizada" para ordenar puntos flojos. */
export function smoothedAccuracy(s: TagStat): number {
  return (s.ok + 1) / (s.n + 2);
}
