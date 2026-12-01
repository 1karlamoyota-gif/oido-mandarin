import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Card } from './srs';

/** Ítem de vocabulario cargado por la persona (CSV). */
export interface UserItem {
  id: string;
  h: string; // caracteres
  p: string; // pinyin con números, separado por espacios ('' si no se pudo leer)
  pRaw: string; // pinyin tal como venía en el archivo
  es: string;
  lesson: string;
  audioFile: string; // nombre del archivo de audio (puede estar vacío)
  createdAt: number;
}

/** Audio propio: MP3 del libro, grabación de un nativo o mi propia voz. */
export interface UserAudio {
  id: string;
  name: string; // nombre de archivo (para unir con el CSV)
  blob: Blob;
  mime: string;
  speaker: string; // quién habla
  kind: 'libro' | 'nativo' | 'yo';
  consent: boolean; // la persona grabada dio permiso
  itemId?: string; // ítem al que pertenece (si se grabó para un ítem)
  createdAt: number;
}

export interface Attempt {
  id?: number;
  ts: number;
  kind: string;
  key: string;
  correct: boolean;
  tags: string[];
  expected?: string;
  given?: string;
  ms?: number;
}

interface Schema extends DBSchema {
  cards: { key: string; value: Card };
  kv: { key: string; value: unknown };
  attempts: { key: number; value: Attempt; indexes: { ts: number } };
  userItems: { key: string; value: UserItem; indexes: { lesson: string } };
  userAudio: { key: string; value: UserAudio; indexes: { name: string; itemId: string } };
}

let dbp: Promise<IDBPDatabase<Schema>> | null = null;

export function db(): Promise<IDBPDatabase<Schema>> {
  if (!dbp) {
    dbp = openDB<Schema>('oido-mandarin', 1, {
      upgrade(d) {
        d.createObjectStore('cards', { keyPath: 'id' });
        d.createObjectStore('kv');
        const a = d.createObjectStore('attempts', { keyPath: 'id', autoIncrement: true });
        a.createIndex('ts', 'ts');
        const ui = d.createObjectStore('userItems', { keyPath: 'id' });
        ui.createIndex('lesson', 'lesson');
        const ua = d.createObjectStore('userAudio', { keyPath: 'id' });
        ua.createIndex('name', 'name');
        ua.createIndex('itemId', 'itemId');
      },
    });
  }
  return dbp;
}

export async function kvGet<T>(key: string, fallback: T): Promise<T> {
  const v = (await (await db()).get('kv', key)) as T | undefined;
  return v === undefined ? fallback : v;
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  await (await db()).put('kv', value, key);
}

export async function allCards(): Promise<Map<string, Card>> {
  const list = await (await db()).getAll('cards');
  return new Map(list.map((c) => [c.id, c]));
}

/** Para pruebas: cerrar y olvidar la conexión. */
export async function resetDbConnection(): Promise<void> {
  if (dbp) (await dbp).close();
  dbp = null;
}
