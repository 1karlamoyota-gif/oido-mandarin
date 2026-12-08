import { db, type UserAudio } from './db';

interface BackupFile {
  app: 'oido-mandarin';
  version: 1;
  exportedAt: string;
  cards: unknown[];
  kv: [string, unknown][];
  attempts: unknown[];
  userItems: unknown[];
  userAudio?: (Omit<UserAudio, 'blob'> & { data: string })[];
}

function blobToBase64(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}

function base64ToBlob(data: string, mime: string): Blob {
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** Copia de seguridad de todo el progreso (y, si quieres, tus audios). */
export async function exportBackup(includeAudio: boolean): Promise<Blob> {
  const d = await db();
  const kvKeys = await d.getAllKeys('kv');
  const kv: [string, unknown][] = [];
  // 'offlineReady' es de cada aparato: no se copia a otro
  for (const k of kvKeys) if (k !== 'offlineReady') kv.push([String(k), await d.get('kv', k)]);
  const file: BackupFile = {
    app: 'oido-mandarin',
    version: 1,
    exportedAt: new Date().toISOString(),
    cards: await d.getAll('cards'),
    kv,
    attempts: await d.getAll('attempts'),
    userItems: await d.getAll('userItems'),
  };
  if (includeAudio) {
    const audios = await d.getAll('userAudio');
    file.userAudio = [];
    for (const a of audios) {
      const { blob, ...rest } = a;
      file.userAudio.push({ ...rest, data: await blobToBase64(blob) });
    }
  }
  return new Blob([JSON.stringify(file)], { type: 'application/json' });
}

/** Reemplaza el progreso guardado por el de la copia. */
export async function importBackup(text: string): Promise<{ cards: number; audio: number }> {
  const file = JSON.parse(text) as BackupFile;
  if (file.app !== 'oido-mandarin' || file.version !== 1) throw new Error('Este archivo no es una copia de esta app.');
  const d = await db();
  const tx = d.transaction(['cards', 'kv', 'attempts', 'userItems', 'userAudio'], 'readwrite');
  await tx.objectStore('cards').clear();
  const offline = await tx.objectStore('kv').get('offlineReady');
  await tx.objectStore('kv').clear();
  if (offline !== undefined) await tx.objectStore('kv').put(offline, 'offlineReady');
  await tx.objectStore('attempts').clear();
  await tx.objectStore('userItems').clear();
  for (const c of file.cards) await tx.objectStore('cards').put(c as never);
  for (const [k, v] of file.kv) if (k !== 'offlineReady') await tx.objectStore('kv').put(v, k);
  for (const a of file.attempts) await tx.objectStore('attempts').put(a as never);
  for (const u of file.userItems) await tx.objectStore('userItems').put(u as never);
  let audio = 0;
  if (file.userAudio) {
    await tx.objectStore('userAudio').clear();
    for (const a of file.userAudio) {
      const { data, ...rest } = a;
      await tx.objectStore('userAudio').put({ ...rest, blob: base64ToBlob(data, rest.mime) });
      audio++;
    }
  }
  await tx.done;
  return { cards: file.cards.length, audio };
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
