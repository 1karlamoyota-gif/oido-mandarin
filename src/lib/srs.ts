/**
 * Repetición espaciada sencilla (cajas de Leitner).
 * - Si fallas, la tarjeta vuelve a la caja 0 y aparece de nuevo en unos minutos.
 * - Si aciertas, sube de caja y vuelve cada vez más tarde: 1, 2, 4, 8, 16, 32, 64 días.
 */
export interface Card {
  id: string;
  box: number;
  due: number;
  seen: number;
  correct: number;
  lapses: number;
  last: number;
}

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
export const INTERVAL_DAYS = [0, 1, 2, 4, 8, 16, 32, 64];
/** Tiempo hasta que vuelve una tarjeta fallada. */
export const RELEARN_MS = 3 * MIN;

export function newCard(id: string): Card {
  return { id, box: 0, due: 0, seen: 0, correct: 0, lapses: 0, last: 0 };
}

export function review(card: Card, correct: boolean, now = Date.now()): Card {
  const c = { ...card, seen: card.seen + 1, last: now };
  if (correct) {
    c.correct++;
    c.box = Math.min(card.box + 1, INTERVAL_DAYS.length - 1);
    // Un día "de estudio": se resta un poco para que vuelva a la misma hora o antes.
    c.due = now + INTERVAL_DAYS[c.box] * DAY - 2 * 60 * MIN;
  } else {
    c.lapses++;
    c.box = 0;
    c.due = now + RELEARN_MS;
  }
  return c;
}

export interface PoolEntry {
  key: string;
}

/**
 * Elige el siguiente ítem de un grupo:
 * 1) las tarjetas vencidas (las falladas primero, porque vencen antes);
 * 2) ítems nuevos, en el orden del grupo (con un poco de azar);
 * 3) si no hay, los que más fallas.
 * `avoid` = claves vistas hace muy poco (para no repetir seguido).
 */
export function pickNext<T extends PoolEntry>(
  pool: readonly T[],
  cards: ReadonlyMap<string, Card>,
  avoid: ReadonlySet<string>,
  now = Date.now(),
  opts: { newWindow?: number; preferNew?: boolean } = {},
): T | null {
  if (pool.length === 0) return null;
  const free = pool.filter((p) => !avoid.has(p.key));
  const usable = free.length > 0 ? free : pool;
  const due = usable
    .filter((p) => {
      const c = cards.get(p.key);
      return c && c.due <= now;
    })
    .sort((a, b) => cards.get(a.key)!.due - cards.get(b.key)!.due);
  const fresh = usable.filter((p) => !cards.has(p.key));
  if (due.length > 0 && !(opts.preferNew && fresh.length > 0 && Math.random() < 0.3)) return due[0];
  if (fresh.length > 0) {
    const w = Math.min(fresh.length, opts.newWindow ?? 6);
    return fresh[Math.floor(Math.random() * w)];
  }
  // Práctica extra: más peso a lo que fallas y a lo que vence antes.
  const weights = usable.map((p) => {
    const c = cards.get(p.key)!;
    const acc = (c.correct + 1) / (c.seen + 2);
    return (1 - acc) * 3 + 0.2 + (c.box <= 1 ? 1 : 0);
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < usable.length; i++) {
    r -= weights[i];
    if (r <= 0) return usable[i];
  }
  return usable[usable.length - 1];
}
