import { useEffect, useRef, useState } from 'react';
import { Practice, type PracticeConfig } from '../components/Practice';
import { useAppData } from '../lib/appdata';
import { lessons, type Library } from '../lib/content';
import { db, kvGet, kvSet } from '../lib/db';
import { normalizePinyin } from '../lib/csv';
import {
  checkServer,
  chineseVoices,
  isTaiwanVoice,
  listenOnce,
  onVoicesChanged,
  loadTutorSettings,
  requestSummary,
  saveTutorSettings,
  sendTurn,
  speak,
  speechRecognitionAvailable,
  TutorError,
  type ApiMessage,
  type Setup,
  type SummaryData,
  type TurnData,
  type TutorSettings,
} from '../lib/tutor';
import { parseSyllable, toMarked, toNumbered } from '../lib/pinyin';
import { soundTips } from '../lib/articulation';
import { cwAudio } from '../lib/content';
import { playSequence } from '../lib/audio';
import { ToneContour } from '../components/ToneContour';
import { dayKey, uid } from '../lib/util';

const SCENARIOS: { id: string; label: string; zh: string; text: string }[] = [
  { id: 'intro', label: 'Presentarme', zh: '自我介紹', text: 'Te presentas a un compañero nuevo de la clase de chino: nombre, país, qué estudias, desde cuándo vives en Taipéi.' },
  { id: 'shop', label: 'Comprar en una tienda', zh: '便利商店', text: 'Compras algo en una tienda de conveniencia de Taipéi (por ejemplo 7-Eleven): buscar un producto, preguntar el precio, pagar, pedir bolsa.' },
  { id: 'food', label: 'Pedir comida', zh: '點餐', text: 'Pides comida en un restaurante pequeño o en un puesto de comida en Taipéi: qué hay, qué recomiendan, para comer aquí o para llevar, pagar.' },
  { id: 'way', label: 'Preguntar cómo llegar', zh: '問路', text: 'Preguntas a una persona en la calle de Taipéi cómo llegar a un lugar (una estación, una biblioteca, un banco).' },
  { id: 'mrt', label: 'Usar el MRT', zh: '捷運', text: 'Estás en una estación del MRT de Taipéi: recargar la tarjeta EasyCard (悠遊卡), preguntar qué línea tomar y dónde cambiar de línea.' },
  { id: 'class', label: 'Hablar con compañeros', zh: '同學', text: 'Conversas con un compañero de clase sobre las clases, la tarea, la profesora y qué van a hacer el fin de semana.' },
  { id: 'free', label: 'Conversación libre', zh: '聊天', text: 'Conversación libre y sencilla sobre la vida diaria de la alumna en Taipéi.' },
];

interface ChatTurn {
  role: 'user' | 'tutor';
  text?: string; // lo que dijo ella
  data?: TurnData; // respuesta del tutor
  marker?: boolean;
}

const MAX_TURNS = 30;

function vocabFor(lib: Library, seen: string[], lesson?: string): string[] {
  const own = lib.items.filter((i) => i.g === 'u' && (seen.includes(i.lesson ?? '') || i.lesson === lesson));
  const pick = own.length ? own : lib.items.filter((i) => i.g === 'w' || i.g === 'c').slice(0, 120);
  return pick.slice(0, 250).map((i) => `${i.h} (${i.syls.map(toMarked).join(' ') || i.p}) = ${i.es}`);
}

export function ConversationScreen() {
  const { lib, reload } = useAppData();
  const [s, setS] = useState<TutorSettings | null>(null);
  const [showSetup, setShowSetup] = useState(false);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [scenarioLabel, setScenarioLabel] = useState('');
  const [api, setApi] = useState<ApiMessage[]>([]);
  const [chat, setChat] = useState<ChatTurn[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [text, setText] = useState('');
  const [listening, setListening] = useState<null | { stop: () => void }>(null);
  const [partial, setPartial] = useState('');
  const [cost, setCost] = useState(0);
  const [spentInfo, setSpentInfo] = useState<{ day: number; month: number } | null>(null);
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [savedMsg, setSavedMsg] = useState('');
  const [flash, setFlash] = useState<PracticeConfig | null>(null);
  const [seen, setSeen] = useState<string[]>([]);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void loadTutorSettings().then((t) => {
      setS(t);
      if (!t.url || !t.code) setShowSetup(true);
    });
    void kvGet<string[]>('lessonsSeen', []).then(setSeen);
    void kvGet<{ setup: Setup; api: ApiMessage[]; chat: ChatTurn[]; label: string; cost: number } | null>('conversation', null).then((c) => {
      if (c && c.api.length) {
        setSetup(c.setup);
        setApi(c.api);
        setChat(c.chat);
        setScenarioLabel(c.label);
        setCost(c.cost);
      }
    });
    // Las voces del navegador se cargan con retraso
    return onVoicesChanged(() => setS((x) => (x ? { ...x } : x)));
  }, []);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [chat.length, busy]);

  const userTurns = chat.filter((c) => c.role === 'user' && !c.marker).length;
  const lastTutor = [...chat].reverse().find((c) => c.role === 'tutor')?.data;

  async function persist(next: { api: ApiMessage[]; chat: ChatTurn[]; cost: number }) {
    if (!setup) return;
    await kvSet('conversation', { setup, label: scenarioLabel, ...next });
  }

  async function send(content: string, marker = false, display?: string) {
    if (!s || !setup || busy) return;
    setErr('');
    setBusy(true);
    // Si el tutor pidió repetir una frase, se lo decimos: así compara con esa frase y no cambia de tema.
    const pending = !marker && lastTutor?.retry && lastTutor.correction.better_hanzi ? lastTutor.correction.better_hanzi : '';
    const apiText = pending ? `[REPITE: ${pending}] ${content}` : content;
    if (pending && display === undefined) display = content;
    const nextApi: ApiMessage[] = [...api, { role: 'user', content: apiText }];
    const nextChat: ChatTurn[] = [...chat, { role: 'user', text: display ?? content, marker }];
    setChat(nextChat);
    try {
      const r = await sendTurn(s, setup, nextApi);
      const finalApi: ApiMessage[] = [...nextApi, { role: 'assistant', content: r.assistant_content ?? [] }];
      const finalChat: ChatTurn[] = [...nextChat, { role: 'tutor', data: r.data }];
      const finalCost = cost + r.cost_usd;
      setApi(finalApi);
      setChat(finalChat);
      setCost(finalCost);
      if (r.spent) setSpentInfo(r.spent);
      await persist({ api: finalApi, chat: finalChat, cost: finalCost });
      void speak(r.data.reply.hanzi, s);
    } catch (e) {
      setChat(chat); // se quita el mensaje que no llegó
      setErr(e instanceof TutorError ? e.message : 'Algo salió mal. Prueba otra vez.');
    } finally {
      setBusy(false);
    }
  }

  async function start(sc: (typeof SCENARIOS)[number] | { id: string; label: string; zh: string; text: string }, lesson?: string) {
    if (!lib) return;
    const st: Setup = { scenario: `${sc.text} (${sc.zh})`, vocab: vocabFor(lib, seen, lesson), mode: s?.strict === false ? 'gentle' : 'strict' };
    setSetup(st);
    setScenarioLabel(sc.label);
    setApi([]);
    setChat([]);
    setCost(0);
    setSummary(null);
    setSavedMsg('');
    // El primer turno lo pide la app con la marca [EMPEZAR]
    setBusy(true);
    try {
      const first: ApiMessage[] = [{ role: 'user', content: '[EMPEZAR]' }];
      const r = await sendTurn(s!, st, first);
      const a: ApiMessage[] = [...first, { role: 'assistant', content: r.assistant_content ?? [] }];
      const c: ChatTurn[] = [{ role: 'user', text: '[EMPEZAR]', marker: true }, { role: 'tutor', data: r.data }];
      setApi(a);
      setChat(c);
      setCost(r.cost_usd);
      if (r.spent) setSpentInfo(r.spent);
      await kvSet('conversation', { setup: st, label: sc.label, api: a, chat: c, cost: r.cost_usd });
      void speak(r.data.reply.hanzi, s!);
    } catch (e) {
      setSetup(null);
      setErr(e instanceof TutorError ? e.message : 'No se pudo empezar.');
    } finally {
      setBusy(false);
    }
  }

  async function mic() {
    if (listening) {
      listening.stop();
      return;
    }
    setErr('');
    setPartial('');
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
    try {
      const l = listenOnce(setPartial);
      setListening({ stop: l.stop });
      const said = await l.done;
      setListening(null);
      setPartial('');
      if (said) await send(said);
      else setErr('No te escuché. Prueba otra vez o escribe.');
    } catch (e) {
      setListening(null);
      setPartial('');
      setErr(e instanceof TutorError ? e.message : 'No se pudo usar el micrófono.');
    }
  }

  async function finish() {
    if (!s || !setup) return;
    setBusy(true);
    setErr('');
    try {
      const r = await requestSummary(s, setup, api);
      setSummary(r.data);
      setCost((c) => c + r.cost_usd);
      // Palabras nuevas y correcciones → mis palabras (entran al repaso espaciado)
      const d = await db();
      const lesson = `Conversación ${dayKey()}`;
      const words = new Map<string, { h: string; p: string; es: string }>();
      for (const t of chat) for (const w of t.data?.new_words ?? []) words.set(w.hanzi, { h: w.hanzi, p: w.pinyin, es: w.es });
      for (const w of r.data.new_words) words.set(w.hanzi, { h: w.hanzi, p: w.pinyin, es: w.es });
      let n = 0;
      for (const w of words.values()) {
        await d.put('userItems', { id: 'u:' + uid(), h: w.h, p: normalizePinyin(w.p), pRaw: w.p, es: w.es, lesson, audioFile: '', createdAt: Date.now() });
        n++;
      }
      for (const e of r.data.errors) {
        if (!e.better_hanzi) continue;
        await d.put('userItems', {
          id: 'u:' + uid(),
          h: e.better_hanzi,
          p: normalizePinyin(e.better_pinyin),
          pRaw: e.better_pinyin,
          es: e.note_es,
          lesson: `Correcciones ${dayKey()}`,
          audioFile: '',
          createdAt: Date.now(),
        });
        n++;
      }
      await kvSet('conversation', null);
      const log = await kvGet<unknown[]>('conversationLog', []);
      await kvSet('conversationLog', [...log, { date: Date.now(), label: scenarioLabel, summary: r.data, turns: userTurns }].slice(-100));
      await reload();
      setSavedMsg(n ? `Guardé ${n} palabras y frases en "Mis palabras y audios" y en tu repaso.` : '');
    } catch (e) {
      setErr(e instanceof TutorError ? e.message : 'No se pudo hacer el resumen.');
    } finally {
      setBusy(false);
    }
  }

  if (!lib || !s) return <p>Cargando…</p>;
  if (flash) return <Practice config={flash} onExit={() => setFlash(null)} />;

  if (showSetup) return <ServerSetup s={s} onSaved={(t) => { setS(t); setShowSetup(false); }} />;

  // Resumen final
  if (summary) {
    return (
      <div>
        <h2>Resumen de la conversación</h2>
        <div className="card">
          <p>{summary.summary_es}</p>
        </div>
        {summary.errors.length > 0 && (
          <div className="card">
            <h3>Para mejorar</h3>
            {summary.errors.map((e, i) => (
              <div key={i} style={{ marginBottom: 10 }}>
                <div className="small muted">Dijiste: {e.said}</div>
                <div lang="zh-Hant-TW" style={{ fontSize: '1.6rem' }}>
                  {e.better_hanzi}
                </div>
                <div className="pinyin">{e.better_pinyin}</div>
                <div className="small">{e.note_es}</div>
              </div>
            ))}
          </div>
        )}
        {summary.new_words.length > 0 && (
          <div className="card">
            <h3>Palabras nuevas</h3>
            <table>
              <tbody>
                {summary.new_words.map((w, i) => (
                  <tr key={i}>
                    <td lang="zh-Hant-TW" style={{ fontSize: '1.5rem' }}>
                      {w.hanzi}
                    </td>
                    <td>{w.pinyin}</td>
                    <td>{w.es}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {savedMsg && <div className="note">{savedMsg}</div>}
        <p className="small muted">Costo aproximado de esta conversación: US$ {cost.toFixed(3)}</p>
        <button
          className="btn primary block"
          onClick={() => {
            setSummary(null);
            setSetup(null);
            setChat([]);
            setApi([]);
          }}
        >
          Volver
        </button>
      </div>
    );
  }

  // Elegir situación
  if (!setup) {
    const ls = lessons(lib);
    const convoItems = lib.items.filter((i) => i.g === 'u' && /^(Conversación|Correcciones)/.test(i.lesson ?? ''));
    return (
      <div>
        <div className="note">
          🤖 El tutor es una <b>IA</b> (Claude) y su voz es <b>voz artificial</b> del navegador. Solo se usa aquí, nunca
          en los ejercicios. Puede equivocarse: si algo no te convence, pregúntale a tu profesora.
        </div>
        {err && <div className="note">{err}</div>}
        <h2>¿De qué quieres hablar?</h2>
        <div className="grid">
          {SCENARIOS.map((sc) => (
            <button key={sc.id} className="tile" disabled={busy} onClick={() => void start(sc)}>
              <b>{sc.label}</b>
              <span lang="zh-Hant-TW">{sc.zh}</span>
            </button>
          ))}
          {ls.map((l) => (
            <button
              key={l}
              className="tile"
              disabled={busy}
              onClick={() => void start({ id: 'lesson', label: `Lección ${l}`, zh: `第${l}課`, text: `Practica el tema y el vocabulario de la lección ${l} del libro.` }, l)}
            >
              <b>Tema de mi lección {l}</b>
              <span>Con su vocabulario</span>
            </button>
          ))}
        </div>
        {busy && <p className="muted">El tutor está preparando la conversación…</p>}
        {convoItems.length > 0 && (
          <button
            className="btn block"
            style={{ marginTop: 12 }}
            onClick={() => setFlash({ title: 'Palabras de mis conversaciones', mix: [{ kind: 'flash' }], limit: { type: 'count', n: 20 } })}
          >
            🃏 Repasar palabras de mis conversaciones ({convoItems.length})
          </button>
        )}
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn small" onClick={() => setShowSetup(true)}>
            ⚙️ Servidor y voz
          </button>
        </div>
        <details className="card">
          <summary>Privacidad: ¿quién recibe mi voz?</summary>
          <ul className="small">
            <li>
              Tu voz la convierte en texto el reconocimiento de voz del navegador: en Chrome la procesa Google; en Safari,
              Apple.
            </li>
            <li>Claude (Anthropic) recibe solo el texto de lo que dices, a través de tu servidor.</li>
            <li>La voz del tutor la genera tu celular.</li>
            <li>La conversación se guarda en tu celular hasta que la terminas.</li>
          </ul>
        </details>
      </div>
    );
  }

  // Conversación
  return (
    <div>
      <div className="row small muted" style={{ justifyContent: 'space-between' }}>
        <span>
          {scenarioLabel} · {userTurns}/{MAX_TURNS}
        </span>
        <span>
          {s.voiceOn ? '🤖 voz artificial' : '🔇 solo texto'} · US$ {cost.toFixed(3)}
        </span>
      </div>
      <div style={{ marginTop: 8 }}>
        {chat.map((t, i) =>
          t.role === 'tutor' && t.data ? (
            <TutorBubble key={i} d={t.data} s={s} />
          ) : !t.marker ? (
            <div key={i} className="card" style={{ marginLeft: 40, background: 'var(--surface-2)' }}>
              <div className="small muted">Tú</div>
              <div lang="zh-Hant-TW" style={{ fontSize: '1.4rem' }}>
                {t.text?.replace(/\s*\[[^\]]+\]\s*/g, ' ').trim()}
              </div>
              {(() => {
                const next = chat[i + 1]?.data;
                if (!next) return null;
                return (
                  <>
                    {(() => {
                      const heard = (next.heard ?? '').replace(/\[[^\]]*\]\s*/g, '').trim();
                      return heard && heard !== t.text?.trim() ? <div className="small muted">Entendí: {heard}</div> : null;
                    })()}
                    {next.correction.needed && <CorrectionCard c={next.correction} strict={Boolean(next.retry)} s={s} />}
                    {(next.pron ?? []).map((p, k) => (
                      <PronCard key={k} p={p} />
                    ))}
                  </>
                );
              })()}
            </div>
          ) : null,
        )}
        {busy && <p className="muted">El tutor está escribiendo…</p>}
        <div ref={bottom} />
      </div>
      {err && <div className="note">{err}</div>}
      {lastTutor && (
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn small" onClick={() => void speak(lastTutor.reply.hanzi, { ...s, voiceOn: true })}>
            請再說一次
          </button>
          <button
            className="btn small"
            disabled={busy}
            onClick={() => {
              void speak(lastTutor.reply.hanzi, { ...s, voiceOn: true }, 0.65);
              void send('[MÁS DESPACIO]', true, '慢一點');
            }}
          >
            慢一點
          </button>
          <button className="btn small" disabled={busy} onClick={() => void send('[AYUDA]', true, 'Ayuda en español')}>
            🆘 Ayuda en español
          </button>
        </div>
      )}
      {userTurns < MAX_TURNS ? (
        <>
          {lastTutor?.retry && lastTutor.correction.better_hanzi && (
            <div className="note" style={{ marginTop: 10, textAlign: 'center' }}>
              🔁 Repite:{' '}
              <span lang="zh-Hant-TW" style={{ fontSize: '1.5rem' }}>
                {lastTutor.correction.better_hanzi}
              </span>
            </div>
          )}
          {speechRecognitionAvailable() ? (
            <button className={`btn block ${listening ? 'primary' : ''}`} style={{ marginTop: 10, minHeight: 72 }} disabled={busy} onClick={() => void mic()}>
              {listening ? `⏹ Escuchando… ${partial}` : lastTutor?.retry ? '🎙️ Repetir la frase' : '🎙️ Hablar'}
            </button>
          ) : (
            <p className="small muted">Este navegador no tiene reconocimiento de voz: escribe tu respuesta.</p>
          )}
          <div className="row" style={{ marginTop: 8, flexWrap: 'nowrap' }}>
            <input
              type="text"
              lang="zh-Hant-TW"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="o escribe en chino…"
              style={{ flex: 1, fontSize: '1.2rem' }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && text.trim()) {
                  void send(text.trim());
                  setText('');
                }
              }}
              aria-label="Tu respuesta"
            />
            <button
              className="btn small"
              disabled={busy || !text.trim()}
              onClick={() => {
                void send(text.trim());
                setText('');
              }}
            >
              Enviar
            </button>
          </div>
        </>
      ) : (
        <div className="note">Llegaste a {MAX_TURNS} turnos. ¡Muy bien! Termina para ver el resumen.</div>
      )}
      <button className="btn block" style={{ marginTop: 12 }} disabled={busy || userTurns === 0} onClick={() => void finish()}>
        {busy ? '⏳ Un momento…' : '✅ Terminar y ver resumen'}
      </button>
      {userTurns === 0 && <p className="small muted">Para ver un resumen, primero responde al menos una vez.</p>}
      {err && (
        <div className="note" role="alert">
          {err}
        </div>
      )}
      <button
        className="btn small"
        style={{ marginTop: 8 }}
        disabled={busy}
        onClick={async () => {
          if (!confirm('¿Salir de esta conversación sin resumen y empezar otra?')) return;
          await kvSet('conversation', null);
          setSetup(null);
          setChat([]);
          setApi([]);
          setErr('');
        }}
      >
        🔄 Empezar otra sin resumen
      </button>
      {spentInfo && <p className="small muted">Gastado hoy: US$ {spentInfo.day.toFixed(2)} · este mes: US$ {spentInfo.month.toFixed(2)}</p>}
    </div>
  );
}

function CorrectionCard({ c, strict, s }: { c: TurnData['correction']; strict: boolean; s: TutorSettings }) {
  return (
    <div className="feedback bad" style={{ marginTop: 8 }} role="alert">
      <h3>{strict ? '✋ Así no se dice' : '✏️ Mejor así'}</h3>
      <div lang="zh-Hant-TW" className="hanzi" style={{ fontSize: 'clamp(30px, 8vw, 44px)' }}>
        {c.better_hanzi}
      </div>
      <div className="pinyin">{c.better_pinyin}</div>
      {c.note_es && <p className="small">{c.note_es}</p>}
      <button className="btn small" onClick={() => void speak(c.better_hanzi, { ...s, voiceOn: true }, Math.min(s.rate, 0.75))}>
        🔊 Escuchar cómo se dice
      </button>
      {strict && <p className="small muted">Ahora repítelo con 🎙️ (o escríbelo).</p>}
    </div>
  );
}

/** Una sílaba que sonó distinta: qué parte, cómo se dice y audios humanos para comparar. */
function PronCard({ p }: { p: NonNullable<TurnData['pron']>[number] }) {
  const exp = parseSyllable(p.expected.trim());
  const heard = parseSyllable(p.heard.trim());
  if (!exp) return null;
  const tips = soundTips(exp, heard);
  const expAudio = cwAudio(toNumbered(exp));
  const heardAudio = heard ? cwAudio(toNumbered(heard)) : null;
  return (
    <div className="card" style={{ marginTop: 8, background: 'var(--surface)' }}>
      <div style={{ fontSize: '1.2rem' }}>
        🗣️ Sílaba <b className={`t${exp.tone}`}>{toMarked(exp)}</b>
        {heard && (
          <>
            {' '}
            · sonó <b>{toMarked(heard)}</b>
          </>
        )}
      </div>
      {tips.map((t, i) => (
        <div key={i} style={{ marginTop: 6 }}>
          <div className="small">
            <b>{t.title}</b>
          </div>
          <ul className="small" style={{ margin: '4px 0', paddingLeft: 18 }}>
            {t.lines.map((l, k) => (
              <li key={k}>{l}</li>
            ))}
          </ul>
          {t.showTones && <ToneContour tones={[exp.tone]} compare={heard ? [heard.tone] : undefined} width={220} height={110} />}
        </div>
      ))}
      <div className="row" style={{ marginTop: 6 }}>
        {expAudio && (
          <button className="btn small" onClick={() => void playSequence([expAudio.src])}>
            🔊 Así suena {toMarked(exp)}
          </button>
        )}
        {heardAudio && heard && (
          <button className="btn small" onClick={() => void playSequence([heardAudio.src])}>
            🔊 Así suena {toMarked(heard)}
          </button>
        )}
      </div>
      {expAudio && <p className="small muted">Grabaciones de una persona (Chen Wang), no de la voz artificial.</p>}
    </div>
  );
}

function TutorBubble({ d, s }: { d: TurnData; s: TutorSettings }) {
  const [es, setEs] = useState(false);
  return (
    <div className="card">
      <div className="row small muted" style={{ justifyContent: 'space-between' }}>
        <span>Tutor (IA)</span>
        <button className="btn small" style={{ flex: 'none' }} onClick={() => void speak(d.reply.hanzi, { ...s, voiceOn: true })} aria-label="Escuchar otra vez">
          🔊
        </button>
      </div>
      <button
        onClick={() => setEs(!es)}
        style={{ all: 'unset', cursor: 'pointer', display: 'block', width: '100%' }}
        aria-label="Toca para ver la traducción"
      >
        <div lang="zh-Hant-TW" className="hanzi" style={{ fontSize: 'clamp(32px, 9vw, 48px)' }}>
          {d.reply.hanzi}
        </div>
        <div className="pinyin">{d.reply.pinyin}</div>
        {es ? <div style={{ marginTop: 4 }}>{d.reply.es}</div> : <div className="small muted">Toca para ver en español</div>}
      </button>
      {d.note_es && <div className="note">💬 {d.note_es}</div>}
      {d.new_words.length > 0 && (
        <div className="small" style={{ marginTop: 6 }}>
          Palabras nuevas:{' '}
          {d.new_words.map((w, i) => (
            <span key={i} className="pill" style={{ margin: 2 }}>
              <span lang="zh-Hant-TW">{w.hanzi}</span> {w.pinyin} = {w.es}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function ServerSetup({ s, onSaved }: { s: TutorSettings; onSaved: (t: TutorSettings) => void }) {
  const [t, setT] = useState(s);
  const [msg, setMsg] = useState('');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => chineseVoices());
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const off = onVoicesChanged(() => setVoices(chineseVoices()));
    const id = setTimeout(() => setWaited(true), 5500);
    return () => {
      off();
      clearTimeout(id);
    };
  }, []);
  const hasTw = voices.some(isTaiwanVoice);
  return (
    <div>
      <h2>Servidor del tutor</h2>
      <p className="small">
        La dirección de tu servidor y tu código de acceso (los dos los creas una sola vez; ver los pasos en
        docs/servidor-tutor.md). La clave de Claude no se escribe aquí: vive en el servidor.
      </p>
      <label className="small" style={{ display: 'block' }}>
        Dirección del servidor
        <input type="text" value={t.url} onChange={(e) => setT({ ...t, url: e.target.value.trim() })} placeholder="https://oido-tutor.xxxx.workers.dev" style={{ width: '100%' }} autoCapitalize="none" />
      </label>
      <label className="small" style={{ display: 'block', marginTop: 8 }}>
        Código de acceso
        <input type="text" value={t.code} onChange={(e) => setT({ ...t, code: e.target.value.trim() })} style={{ width: '100%' }} autoCapitalize="none" autoComplete="off" />
      </label>
      <div className="row" style={{ marginTop: 8 }}>
        <button
          className="btn"
          onClick={async () => {
            setMsg('Probando…');
            try {
              const h = await checkServer(t);
              setMsg(`✓ Conectado. Modelo: ${h.model}. Límite: US$ ${h.limits.daily}/día, US$ ${h.limits.monthly}/mes.`);
            } catch (e) {
              setMsg('✗ ' + (e instanceof Error ? e.message : 'No se pudo conectar.'));
            }
          }}
        >
          Probar conexión
        </button>
      </div>
      {msg && <div className="note">{msg}</div>}

      <h2>Corrección</h2>
      <label className="check">
        <input type="checkbox" checked={t.strict} onChange={(e) => setT({ ...t, strict: e.target.checked })} />
        Corrección estricta (recomendada)
      </label>
      <p className="small muted">
        {t.strict
          ? 'El tutor te para en cada error, te dice cómo se dice bien y te pide repetirlo antes de seguir. Cuesta un poco más (unos 6 USD al mes).'
          : 'El tutor corrige solo los errores claros y sigue la conversación sin parar (unos 4,5 USD al mes).'}
      </p>
      <p className="small muted">
        Importante: el tutor no oye tu voz, lee lo que escribe el reconocimiento de voz del celular. Si una palabra no
        tiene sentido (por ejemplo, por un tono equivocado), te avisará; pero algunos errores de pronunciación no se
        notan en el texto.
      </p>

      <h2>Voz del tutor</h2>
      <p className="small">🤖 Es una <b>voz artificial</b> de tu celular. Puedes apagarla y conversar solo con texto.</p>
      <label className="check">
        <input type="checkbox" checked={t.voiceOn} onChange={(e) => setT({ ...t, voiceOn: e.target.checked })} /> Voz del tutor
        encendida
      </label>
      {voices.length > 0 ? (
        <label className="small" style={{ display: 'block' }}>
          Voz:{' '}
          <select value={t.voiceName} onChange={(e) => setT({ ...t, voiceName: e.target.value })}>
            <option value="">Automática (Taiwán si hay)</option>
            {voices.map((v) => (
              <option key={v.name} value={v.name}>
                {v.name} ({v.lang})
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="small muted">{waited ? 'No encontré voces en chino en este navegador.' : 'Buscando las voces del celular…'}</p>
      )}
      {waited && !hasTw && (
        <div className="note small">
          No hay una voz de Taiwán (zh-TW) instalada. En Android: Ajustes → Texto a voz → Google → instalar "Chino (Taiwán)".
          En iPhone: Ajustes → Accesibilidad → Contenido leído → Voces → Chino (Taiwán) → descarga una voz "mejorada".
        </div>
      )}
      <label className="small" style={{ display: 'block' }}>
        Velocidad: {t.rate.toFixed(2)}
        <input type="range" min={0.5} max={1.1} step={0.05} value={t.rate} onChange={(e) => setT({ ...t, rate: Number(e.target.value) })} style={{ width: '100%' }} />
      </label>
      <button className="btn small" onClick={() => void speak('你好，我是你的中文老師。我們一起練習吧！', { ...t, voiceOn: true })}>
        🔊 Probar la voz
      </button>
      <button
        className="btn primary block"
        style={{ marginTop: 16 }}
        onClick={async () => {
          await saveTutorSettings(t);
          onSaved(t);
        }}
      >
        Guardar
      </button>
    </div>
  );
}
