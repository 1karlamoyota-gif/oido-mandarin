import { useCallback, useEffect, useMemo, useState } from 'react';
import { ItemCard, SylCard, VoiceTag } from '../components/ItemCard';
import { PitchPlot, type PlotLine } from '../components/PitchPlot';
import { useRecorder } from '../components/Recorder';
import { useAppData } from '../lib/appdata';
import { decodeBlob, loadBuffer, playBuffers, unlockAudio } from '../lib/audio';
import { CW_SYLLABLES, type AudioRef, type Item, type Library } from '../lib/content';
import { db, kvGet, kvSet } from '../lib/db';
import { parseSyllable, toMarked, type Syl } from '../lib/pinyin';
import { rangeFrom, trackPitch, voicedValues, type PitchTrack, type Range } from '../lib/pitch';
import { pick, uid } from '../lib/util';

type Target = { kind: 'syl'; syl: Syl; name: string; audio: AudioRef } | { kind: 'item'; item: Item; audio: AudioRef };

function analyze(buf: AudioBuffer): PitchTrack {
  return trackPitch(buf.getChannelData(0), buf.sampleRate);
}

/** Rango de voz de cada voz nativa, medido con sus propias grabaciones de mā má mǎ mà (y yī yí yǐ yì). */
const rangeCache = new Map<string, Promise<Range | null>>();
function nativeRange(voice: string, lib: Library): Promise<Range | null> {
  if (!rangeCache.has(voice)) {
    let srcs: string[] = [];
    if (voice === 'cw') srcs = ['ma', 'yi'].flatMap((b) => [1, 2, 3, 4].map((t) => `cw/${b}${t}.mp3`));
    if (voice === 'yt')
      srcs = ['八:ba1', '麻:ma2', '馬:ma3', '罵:ma4']
        .map((id) => lib.items.find((i) => i.id === id)?.audio.find((a) => a.voice === 'yt')?.src)
        .filter((s): s is string => Boolean(s));
    rangeCache.set(
      voice,
      srcs.length
        ? Promise.all(srcs.map(async (s) => voicedValues(analyze(await loadBuffer(s))))).then((v) => rangeFrom(v.flat()))
        : Promise.resolve(null),
    );
  }
  return rangeCache.get(voice)!;
}

function randomTarget(lib: Library, mode: 'syl' | 'word' | 'mine'): Target | null {
  if (mode === 'syl') {
    const common = new Set(lib.items.flatMap((i) => i.syls.map((s) => s.initial + s.final)));
    const pool = CW_SYLLABLES.filter((x) => common.has(x.syl.initial + x.syl.final));
    const x = pick(pool);
    return { kind: 'syl', syl: x.syl, name: x.name, audio: { src: `cw/${x.name}.mp3`, voice: 'cw' } };
  }
  const pool = lib.items.filter((i) => i.audio.length > 0 && i.syls.length > 0 && (mode === 'mine' ? i.g === 'u' : i.g !== 'u'));
  if (pool.length === 0) return null;
  const item = pick(pool);
  return { kind: 'item', item, audio: item.audio[item.audio.length - 1] };
}

/** Un carácter o una palabra de ejemplo con esa sílaba (con significado), si hay en el vocabulario. */
function SyllableExample({ lib, syl }: { lib: Library; syl: Syl }) {
  const same = (x: Syl) => x.initial === syl.initial && x.final === syl.final && x.tone === syl.tone;
  const char = lib.items.find((i) => i.syls.length === 1 && same(i.syls[0]) && [...i.h].length === 1);
  const word = char ? null : lib.items.find((i) => i.syls.some(same) && [...i.h].length === i.syls.length);
  const it = char ?? word;
  if (!it) return <p className="small muted" style={{ textAlign: 'center' }}>No hay una palabra de ejemplo con esta sílaba en tu vocabulario.</p>;
  const chars = [...it.h];
  return (
    <div style={{ textAlign: 'center', marginTop: 6 }}>
      <div className="small muted">Ejemplo:</div>
      <div lang="zh-Hant-TW" style={{ fontSize: 'clamp(40px, 12vw, 56px)' }}>
        {chars.map((c, i) => (
          <span key={i} className={same(it.syls[i]) ? `t${it.syls[i].tone}` : 'muted'}>
            {c}
          </span>
        ))}
      </div>
      <div className="pinyin">{it.syls.map(toMarked).join(' ')}</div>
      <div>{it.es}</div>
    </div>
  );
}

export function VoiceScreen() {
  const { lib } = useAppData();
  const [mode, setMode] = useState<'syl' | 'word' | 'mine'>('word');
  const [target, setTarget] = useState<Target | null>(null);
  const [native, setNative] = useState<{ buf: AudioBuffer; track: PitchTrack; range: Range } | null>(null);
  const [mine, setMine] = useState<{ blob: Blob; buf: AudioBuffer; track: PitchTrack } | null>(null);
  const [myRange, setMyRange] = useState<Range | null>(null);
  const [calibrating, setCalibrating] = useState(false);
  const [msg, setMsg] = useState('');
  const [typed, setTyped] = useState('');
  const rec = useRecorder(12);

  useEffect(() => {
    void kvGet<Range | null>('myVoiceRange', null).then(setMyRange);
  }, []);
  useEffect(() => {
    if (lib && !target) setTarget(randomTarget(lib, 'word'));
  }, [lib, target]);

  // Analizar al nativo cada vez que cambia el ítem
  useEffect(() => {
    if (!target || !lib) return;
    let alive = true;
    setNative(null);
    setMine(null);
    setMsg('');
    void (async () => {
      try {
        const buf = await loadBuffer(target.audio.src);
        const track = analyze(buf);
        const range = (await nativeRange(target.audio.voice, lib)) ?? rangeFrom(voicedValues(track)) ?? { lo: 0, hi: 8 };
        if (alive) setNative({ buf, track, range });
      } catch {
        if (alive) setMsg('No se pudo cargar el audio del nativo.');
      }
    })();
    return () => {
      alive = false;
    };
  }, [target, lib]);

  const handleMine = useCallback(async (blob: Blob | null) => {
    if (!blob) return;
    try {
      const buf = await decodeBlob(blob);
      const track = analyze(buf);
      if (voicedValues(track).length < 5) {
        setMsg('No encontré voz en la grabación. Habla un poco más fuerte y cerca del micrófono.');
        return;
      }
      setMine({ blob, buf, track });
      setMsg('');
    } catch {
      setMsg('No se pudo leer la grabación.');
    }
  }, []);

  const shadow = async () => {
    if (!native) return;
    unlockAudio();
    const ok = await rec.start();
    if (!ok) return;
    await new Promise((r) => setTimeout(r, 400));
    await playBuffers([native.buf]);
    await new Promise((r) => setTimeout(r, 700));
    await handleMine(await rec.stop());
  };

  const calibrate = async (blob: Blob | null) => {
    if (!blob) return;
    const buf = await decodeBlob(blob);
    const r = rangeFrom(voicedValues(analyze(buf)), 8);
    if (!r) {
      setMsg('No pude medir tu voz. Prueba otra vez, diciendo mā má mǎ mà claramente.');
      return;
    }
    setMyRange(r);
    await kvSet('myVoiceRange', r);
    setCalibrating(false);
    setMsg('Listo: tu rango de voz quedó guardado.');
  };

  const lines: PlotLine[] = useMemo(() => {
    const out: PlotLine[] = [];
    if (native) out.push({ track: native.track, range: native.range, color: 'var(--t4)', label: 'Nativo' });
    if (mine) {
      const r = myRange ?? rangeFrom(voicedValues(mine.track)) ?? { lo: 0, hi: 8 };
      out.push({ track: mine.track, range: r, color: 'var(--text)', dashed: true, label: 'Yo' });
    }
    return out;
  }, [native, mine, myRange]);

  if (!lib) return <p>Cargando…</p>;

  const recordButtons = (onBlob: (b: Blob | null) => void, label: string) =>
    !rec.recording ? (
      <button
        className="btn block"
        onClick={() => {
          unlockAudio();
          void rec.start();
        }}
      >
        {label}
      </button>
    ) : (
      <button className="btn primary block" onClick={async () => onBlob(await rec.stop())}>
        ⏹ Parar ({rec.secs} s)
      </button>
    );

  if (calibrating || !myRange) {
    return (
      <div>
        <div className="card">
          <h3>{myRange ? 'Volver a calibrar mi voz' : 'Primero: calibrar tu voz (una sola vez)'}</h3>
          <p>
            Cada persona tiene la voz más grave o más aguda. Para dibujar tu curva en la misma escala de 5 niveles que la
            del nativo, mido tu rango.
          </p>
          <p>
            Graba diciendo, seguido y claro: <b>mā, má, mǎ, mà</b>.
          </p>
          <p className="small muted">Busca un lugar sin ruido.</p>
          {recordButtons(calibrate, '🎙️ Grabar mā má mǎ mà')}
          {rec.error && <div className="note">{rec.error}</div>}
          {msg && <div className="note">{msg}</div>}
        </div>
        {myRange && (
          <button className="btn small" onClick={() => setCalibrating(false)}>
            Cancelar
          </button>
        )}
      </div>
    );
  }

  return (
    <div>
      <div className="note">
        Es una <b>guía visual</b>: compara la forma de tu curva con la del nativo. No hay puntaje automático. Graba en un
        lugar sin ruido.
      </div>
      <div className="row">
        {(
          [
            ['syl', 'Sílabas'],
            ['word', 'Palabras'],
            ['mine', 'Mis palabras'],
          ] as const
        ).map(([m, label]) => (
          <button
            key={m}
            className={`btn small ${mode === m ? 'primary' : ''}`}
            onClick={() => {
              setMode(m);
              const t = randomTarget(lib, m);
              if (t) setTarget(t);
              else setMsg('Todavía no tienes palabras propias con audio.');
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <input
          type="text"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="o escribe una sílaba: ma3"
          style={{ flex: 1 }}
          autoCapitalize="none"
        />
        <button
          className="btn small"
          onClick={() => {
            const s = parseSyllable(typed.trim());
            const name = s ? `${typed.trim().replace(/[0-9]$/, '').replace(/ü/g, 'v')}${s.tone}` : '';
            const found = CW_SYLLABLES.find((x) => s && x.syl.initial === s.initial && x.syl.final === s.final && x.syl.tone === s.tone);
            if (found) setTarget({ kind: 'syl', syl: found.syl, name: found.name, audio: { src: `cw/${found.name}.mp3`, voice: 'cw' } });
            else setMsg(`No tengo grabación de "${typed}"${name ? '' : ' (escríbela con número de tono, p. ej. ma3)'}.`);
          }}
        >
          Ir
        </button>
      </div>
      {target && (
        <div className="card">
          {target.kind === 'syl' ? (
            <>
              <SylCard syl={target.syl} />
              <SyllableExample lib={lib} syl={target.syl} />
            </>
          ) : (
            <ItemCard item={target.item} />
          )}
          <VoiceTag voice={lib.voices[target.audio.voice]} />
          <button className="btn small" style={{ marginTop: 6 }} onClick={() => setTarget(randomTarget(lib, mode))}>
            🎲 Otra
          </button>
        </div>
      )}
      {lines.length > 0 ? <PitchPlot lines={lines} /> : <p className="muted">Analizando…</p>}
      <div className="row">
        <button className="btn" disabled={!native} onClick={() => native && void playBuffers([native.buf])}>
          ▶ Nativo
        </button>
        <button className="btn" disabled={!mine} onClick={() => mine && void playBuffers([mine.buf])}>
          ▶ Yo
        </button>
      </div>
      <button className="btn block" style={{ marginTop: 8 }} disabled={!native || !mine} onClick={() => native && mine && void playBuffers([native.buf, mine.buf], 500)}>
        ▶ Nativo y luego yo (A/B)
      </button>
      <div style={{ marginTop: 8 }}>{recordButtons(handleMine, '🎙️ Grabarme')}</div>
      <button className="btn block" style={{ marginTop: 8 }} disabled={!native || rec.recording} onClick={() => void shadow()}>
        🗣️ Repetir al mismo tiempo (shadowing)
      </button>
      <p className="small muted">
        Shadowing: suena el nativo y tú hablas a la vez, imitando la melodía. Usa audífonos para que el micrófono no grabe
        el audio del nativo.
      </p>
      {rec.error && <div className="note">{rec.error}</div>}
      {msg && <div className="note">{msg}</div>}
      {mine && target && (
        <button
          className="btn small"
          onClick={async () => {
            await (await db()).put('userAudio', {
              id: uid(),
              name: `yo-${target.kind === 'syl' ? target.name : target.item.h}-${Date.now()}`,
              blob: mine.blob,
              mime: mine.blob.type,
              speaker: 'Yo',
              kind: 'yo',
              consent: true,
              itemId: target.kind === 'item' ? target.item.id : undefined,
              createdAt: Date.now(),
            });
            setMsg('Guardada en este dispositivo. Puedes borrarla en "Mis palabras y audios".');
          }}
        >
          💾 Guardar mi grabación
        </button>
      )}
      <details className="card">
        <summary>¿Cómo se dibuja la curva?</summary>
        <p className="small">
          La app mide la altura de la voz 100 veces por segundo con el algoritmo YIN (de Cheveigné y Kawahara, 2002),
          aquí mismo en el teléfono. Cada curva se pasa a la escala de 5 niveles usando el rango de su propia voz: el del
          nativo se mide con sus grabaciones de mā má mǎ mà, y el tuyo con tu calibración. El tiempo se estira para que
          las dos curvas tengan el mismo ancho. Si hay ruido, la curva puede tener huecos o saltos.
        </p>
        <button className="btn small" onClick={() => setCalibrating(true)}>
          Volver a calibrar mi voz
        </button>
      </details>
    </div>
  );
}
