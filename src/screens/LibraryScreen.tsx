import { useEffect, useMemo, useState } from 'react';
import { ItemCard } from '../components/ItemCard';
import { PlayButton } from '../components/PlayButton';
import { Recorder } from '../components/Recorder';
import { useAppData } from '../lib/appdata';
import { downloadBlob } from '../lib/backup';
import { lessons, type Item } from '../lib/content';
import { csvToVocab, CSV_TEMPLATE, type CsvVocabRow } from '../lib/csv';
import { db, kvGet, kvSet, type UserAudio } from '../lib/db';
import { toMarked } from '../lib/pinyin';
import { uid } from '../lib/util';

export function LibraryScreen() {
  const { lib, reload } = useAppData();
  const [rows, setRows] = useState<CsvVocabRow[] | null>(null);
  const [msg, setMsg] = useState('');
  const [seen, setSeen] = useState<string[]>([]);
  const [speaker, setSpeaker] = useState('Libro 新版實用視聽華語 1');
  useEffect(() => {
    void kvGet<string[]>('lessonsSeen', []).then(setSeen);
  }, []);
  if (!lib) return <p>Cargando…</p>;
  const ls = lessons(lib);

  async function onCsv(f: File) {
    const text = await f.text();
    setRows(csvToVocab(text));
  }
  async function saveRows() {
    if (!rows) return;
    const d = await db();
    const tx = d.transaction('userItems', 'readwrite');
    let n = 0;
    for (const r of rows) {
      if (!r.h) continue;
      await tx.store.put({
        id: 'u:' + uid(),
        h: r.h,
        p: r.p,
        pRaw: r.pRaw,
        es: r.es,
        lesson: r.lesson || 'sin lección',
        audioFile: r.audioFile,
        createdAt: Date.now(),
      });
      n++;
    }
    await tx.done;
    setRows(null);
    setMsg(`Guardé ${n} palabras.`);
    await reload();
  }
  async function onMp3(files: FileList) {
    const d = await db();
    let n = 0;
    for (const f of Array.from(files)) {
      const rec: UserAudio = {
        id: uid(),
        name: f.name,
        blob: f,
        mime: f.type || 'audio/mpeg',
        speaker,
        kind: 'libro',
        consent: true,
        createdAt: Date.now(),
      };
      await d.put('userAudio', rec);
      n++;
    }
    setMsg(`Guardé ${n} audios. Se unen a tus palabras por el nombre del archivo.`);
    await reload();
  }
  async function toggleSeen(l: string) {
    const next = seen.includes(l) ? seen.filter((x) => x !== l) : [...seen, l];
    setSeen(next);
    await kvSet('lessonsSeen', next);
  }
  async function deleteAudio(kinds: UserAudio['kind'][], label: string) {
    if (!confirm(`¿Borrar ${label}? No se puede deshacer.`)) return;
    const d = await db();
    const all = await d.getAll('userAudio');
    for (const a of all) if (kinds.includes(a.kind)) await d.delete('userAudio', a.id);
    setMsg(`Borrado: ${label}.`);
    await reload();
  }
  async function deleteLesson(l: string) {
    if (!confirm(`¿Borrar las palabras de la lección ${l}?`)) return;
    const d = await db();
    for (const u of lib!.userItems.filter((x) => x.lesson === l)) await d.delete('userItems', u.id);
    await reload();
  }

  const counts = {
    libro: lib.userAudio.filter((a) => a.kind === 'libro').length,
    nativo: lib.userAudio.filter((a) => a.kind === 'nativo').length,
    yo: lib.userAudio.filter((a) => a.kind === 'yo').length,
  };

  return (
    <div>
      {msg && <div className="note">{msg}</div>}
      <h2>1. Mi vocabulario por lección (CSV)</h2>
      <p className="small">
        Columnas: <b>caracteres, pinyin, español, lección, archivo de audio</b>. El pinyin puede ir con marcas (xièxie) o
        con números (xie4 xie5). Puedes hacer el archivo en Excel o Google Sheets y guardarlo como CSV.
      </p>
      <div className="row">
        <label className="btn">
          📄 Cargar CSV
          <input type="file" accept=".csv,.tsv,.txt,text/csv" className="sr-only" onChange={(e) => e.target.files?.[0] && onCsv(e.target.files[0])} />
        </label>
        <button className="btn" onClick={() => downloadBlob(new Blob(['﻿' + CSV_TEMPLATE], { type: 'text/csv' }), 'plantilla-vocabulario.csv')}>
          ⬇️ Plantilla
        </button>
      </div>
      {rows && (
        <div className="card">
          <p>
            {rows.length} filas. {rows.filter((r) => r.problem).length} con avisos.
          </p>
          <div style={{ maxHeight: 260, overflowY: 'auto' }}>
            <table>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i}>
                    <td lang="zh-Hant-TW">{r.h}</td>
                    <td>{r.pRaw}</td>
                    <td>{r.es}</td>
                    <td>{r.lesson}</td>
                    <td className="small">{r.problem ?? '✓'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row">
            <button className="btn primary" onClick={saveRows}>
              Guardar
            </button>
            <button className="btn" onClick={() => setRows(null)}>
              Cancelar
            </button>
          </div>
        </div>
      )}

      <h2>2. Audios de mi libro (MP3)</h2>
      <p className="small">
        Solo para tu uso personal: se guardan en este dispositivo y no se publican. El nombre del archivo debe ser igual al
        de la columna "archivo de audio" de tu CSV.
      </p>
      <label className="small">
        ¿Quién habla en estos audios?{' '}
        <input type="text" value={speaker} onChange={(e) => setSpeaker(e.target.value)} />
      </label>
      <label className="btn block" style={{ marginTop: 8 }}>
        🎵 Elegir MP3
        <input type="file" accept="audio/*" multiple className="sr-only" onChange={(e) => e.target.files && onMp3(e.target.files)} />
      </label>

      <h2>3. Grabar a un hablante nativo</h2>
      <NativeRecorder items={lib.items} onSaved={async (m) => {
        setMsg(m);
        await reload();
      }} />

      <h2>4. Mis lecciones</h2>
      {ls.length === 0 && <p className="muted">Todavía no cargaste vocabulario.</p>}
      {ls.map((l) => {
        const items = lib.items.filter((i) => i.g === 'u' && i.lesson === l);
        const withAudio = items.filter((i) => i.audio.length > 0).length;
        return (
          <details key={l} className="card">
            <summary>
              Lección {l} · {items.length} palabras · {withAudio} con audio {seen.includes(l) ? '· ✓ vista' : ''}
            </summary>
            <label className="check">
              <input type="checkbox" checked={seen.includes(l)} onChange={() => toggleSeen(l)} /> Ya vi esta lección en
              clase (entra a la sesión diaria)
            </label>
            <table>
              <tbody>
                {items.map((it) => (
                  <tr key={it.id}>
                    <td lang="zh-Hant-TW" style={{ fontSize: '1.4rem' }}>
                      {it.h}
                    </td>
                    <td>{it.syls.map(toMarked).join(' ') || it.p}</td>
                    <td>{it.es}</td>
                    <td>{it.audio.length ? <PlayButton srcs={[it.audio[0].src]} label="🔊" className="btn small" /> : <span className="pill">sin audio</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button className="btn small" onClick={() => deleteLesson(l)}>
              🗑 Borrar lección
            </button>
          </details>
        );
      })}

      <h2>5. Privacidad: borrar audios</h2>
      <p className="small">Tus audios están solo en este dispositivo. En esta versión ningún servicio recibe tu voz.</p>
      <div className="row">
        <button className="btn small" onClick={() => deleteAudio(['yo', 'nativo'], `mis grabaciones (${counts.yo + counts.nativo})`)}>
          🗑 Borrar mis grabaciones ({counts.yo + counts.nativo})
        </button>
        <button className="btn small" onClick={() => deleteAudio(['libro'], `los MP3 del libro (${counts.libro})`)}>
          🗑 Borrar MP3 del libro ({counts.libro})
        </button>
      </div>
    </div>
  );
}

function NativeRecorder({ items, onSaved }: { items: Item[]; onSaved: (msg: string) => void }) {
  const [query, setQuery] = useState('');
  const [item, setItem] = useState<Item | null>(null);
  const [name, setName] = useState('');
  const [consent, setConsent] = useState(false);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState('');
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return items
      .filter((i) => i.h.includes(q) || i.p.replace(/[0-9 ]/g, '').includes(q.replace(/\s/g, '')) || i.es.toLowerCase().includes(q))
      .slice(0, 8);
  }, [query, items]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  async function save() {
    if (!item || !blob || !consent || !name.trim()) return;
    const rec: UserAudio = {
      id: uid(),
      name: `${item.h}-${name.trim()}`,
      blob,
      mime: blob.type,
      speaker: name.trim(),
      kind: 'nativo',
      consent: true,
      itemId: item.id,
      createdAt: Date.now(),
    };
    await (await db()).put('userAudio', rec);
    setBlob(null);
    setUrl('');
    onSaved(`Guardé la grabación de ${name} para ${item.h}. Ahora ese ítem tiene otra voz.`);
  }
  return (
    <div className="card">
      <p className="small">
        Para tener más voces. Pide permiso antes de grabar. Cada audio queda marcado con el nombre de quien habla. Se
        guarda solo en este dispositivo.
      </p>
      <label className="small">
        Busca la palabra (caracteres, pinyin o español):
        <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} style={{ width: '100%' }} />
      </label>
      {!item &&
        matches.map((m) => (
          <button key={m.id} className="btn small" style={{ margin: 4 }} onClick={() => setItem(m)}>
            {m.h} {m.syls.map(toMarked).join(' ')}
          </button>
        ))}
      {item && (
        <>
          <ItemCard item={item} />
          <button className="btn small" onClick={() => setItem(null)}>
            Cambiar palabra
          </button>
          <label className="small" style={{ display: 'block', marginTop: 8 }}>
            Nombre de quien habla:
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="p. ej. Profesora Lin" style={{ width: '100%' }} />
          </label>
          <label className="check">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> Esta persona me dio
            permiso para grabarla y usar el audio para estudiar.
          </label>
          <p className="small muted">Graba en un lugar sin ruido. Que diga la palabra una vez, clara y natural.</p>
          <Recorder
            onRecorded={(b) => {
              setBlob(b);
              setUrl(URL.createObjectURL(b));
            }}
          />
          {url && <audio src={url} controls style={{ width: '100%', marginTop: 8 }} />}
          <button className="btn primary block" disabled={!blob || !consent || !name.trim()} onClick={save} style={{ marginTop: 8 }}>
            Guardar grabación
          </button>
        </>
      )}
    </div>
  );
}
