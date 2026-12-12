import { useEffect, useMemo, useRef, useState } from 'react';
import { cwAudio, wordWithTones, toneWordPool, type Library, type Item } from '../lib/content';
import { playSequence, preload } from '../lib/audio';
import { PAIR_GROUPS, pairDifference } from '../lib/pairs';
import {
  addToneMark,
  decompose,
  gradeDictation,
  NONEXIST_ES,
  normalizeLetters,
  parseSyllable,
  SANDHI_ES,
  SPELL_RULE_ES,
  toMarked,
  toZhuyin,
  type DictationGrade,
  type Syl,
  type Tone,
} from '../lib/pinyin';
import { questionAudio, type Question } from '../lib/questions';
import { useSettings } from '../lib/settings';
import type { AnswerRecord } from '../lib/stats';
import { TONE_HINT, TONE_LABEL, TONE_SHORT } from '../lib/tones';
import { ItemCard, SylCard, SylLine, VoiceTag } from './ItemCard';
import { PlayButton } from './PlayButton';
import { ToneContour } from './ToneContour';

export interface ViewProps<Q extends Question = Question> {
  q: Q;
  lib: Library;
  onAnswered: (rec: AnswerRecord) => void;
  /** para saltar ítems sin audio */
  onSkip: () => void;
}

function useAutoplay(q: Question) {
  const { settings } = useSettings();
  const srcs = questionAudio(q);
  const startedAt = useRef(Date.now());
  useEffect(() => {
    startedAt.current = Date.now();
    if (settings.autoplay && srcs.length > 0 && srcs.every(Boolean)) {
      void playSequence(srcs, q.kind === 'pair-ax' ? 700 : undefined).catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.key]);
  return { srcs, elapsed: () => Date.now() - startedAt.current };
}

function Verdict({ ok, children }: { ok: boolean; children?: React.ReactNode }) {
  return (
    <div className={`feedback ${ok ? 'ok' : 'bad'}`} role="status">
      <h3>{ok ? '✓ ¡Bien!' : '✗ No es correcto'}</h3>
      {children}
    </div>
  );
}

function toneButtonsLabel(t: Tone) {
  const sub: Record<Tone, string> = { 1: 'alto ˉ', 2: 'sube ˊ', 3: 'baja-sube ˇ', 4: 'cae ˋ', 5: 'neutro ˙' };
  return (
    <>
      {t === 5 ? 'N' : t}
      <span className="sub">{sub[t]}</span>
    </>
  );
}

const sylName = (s: Syl) => `${toMarked({ ...s, tone: 5 })}`;

// ---------------------------------------------------------------------------
// A. Tono de una sílaba

export function ToneSylView({ q, lib, onAnswered }: ViewProps<Extract<Question, { kind: 'tone-syl' }>>) {
  const { srcs, elapsed } = useAutoplay(q);
  const [chosen, setChosen] = useState<Tone | null>(null);
  const e = q.entry;
  const correct = e.syl.tone;
  const answer = (t: Tone) => {
    if (chosen !== null) return;
    setChosen(t);
    const ok = t === correct;
    onAnswered({
      kind: q.kind,
      key: q.key,
      correct: ok,
      tagResults: [[`tone:${correct}`, ok], [`kind:${q.kind}`, ok]],
      confusions: ok ? [] : [[String(correct), String(t)]],
      expected: String(correct),
      given: String(t),
      ms: elapsed(),
    });
  };
  // Audio de "lo que elegiste": la misma sílaba con ese tono (voz de Chen Wang).
  const chosenAudio = useMemo(() => {
    if (chosen === null || chosen === correct) return null;
    const own = cwAudio(toNumberedPlain({ ...e.syl, tone: chosen }));
    if (own) return { src: own.src, note: '' };
    for (const ref of ['ma', 'yi', 'ba', 'wu', 'da']) {
      const a = cwAudio(ref + chosen);
      if (a) return { src: a.src, note: `(${sylName(e.syl)} no existe con ${TONE_LABEL[chosen].toLowerCase()}; escucha ${ref} con ese tono)` };
    }
    return null;
  }, [chosen, correct, e.syl]);
  useEffect(() => {
    // Se preparan después, para no trabar el celular mientras suena la pregunta.
    const id = setTimeout(() => preload(['ma', 'yi'].flatMap((r) => [1, 2, 3, 4].map((t) => `cw/${r}${t}.mp3`))), 2500);
    return () => clearTimeout(id);
  }, []);

  return (
    <div>
      <p className="muted">¿Qué tono oyes?</p>
      <PlayButton srcs={srcs} />
      <VoiceTag voice={lib.voices[e.audio.voice]} />
      {chosen === null && (
        <p style={{ textAlign: 'center', fontSize: '1.6rem', fontWeight: 600 }}>{sylName(e.syl)}</p>
      )}
      <div className="choices four">
        {([1, 2, 3, 4] as Tone[]).map((t) => (
          <button
            key={t}
            className={`choice ${chosen === null ? '' : t === correct ? 'good' : t === chosen ? 'badc' : ''}`}
            onClick={() => answer(t)}
            aria-label={TONE_LABEL[t]}
          >
            {toneButtonsLabel(t)}
          </button>
        ))}
      </div>
      {chosen !== null && (
        <>
          <Verdict ok={chosen === correct}>
            <p>
              Era el <b>{TONE_LABEL[correct].toLowerCase()}</b>
              {chosen !== correct && <> (elegiste el {TONE_LABEL[chosen].toLowerCase()})</>}.
            </p>
            <p className="small">{TONE_HINT[correct]}</p>
          </Verdict>
          {e.item ? <ItemCard item={e.item} /> : <SylCard syl={e.syl} />}
          <ToneContour tones={[correct]} compare={chosen !== correct ? [chosen] : undefined} />
          {chosen !== correct && <p className="small muted" style={{ textAlign: 'center' }}>Línea de color: lo correcto. Línea punteada: lo que elegiste.</p>}
          <div className="row">
            <PlayButton srcs={srcs} label={`🔊 Correcto (${correct})`} className="btn" />
            {chosenAudio && <PlayButton srcs={[chosenAudio.src]} label={`🔊 Lo que elegiste (${chosen})`} className="btn" />}
          </div>
          {chosenAudio?.note && <p className="small muted">{chosenAudio.note}</p>}
        </>
      )}
    </div>
  );
}

function toNumberedPlain(s: Syl): string {
  return toMarked({ ...s, tone: 5 }).replace(/ü/g, 'v') + s.tone;
}

// ---------------------------------------------------------------------------
// A. Tonos de una palabra de dos sílabas

function TwoTonePicker({
  value,
  onChange,
  disabled,
  allowNeutralSecond,
  correct,
}: {
  value: (Tone | null)[];
  onChange: (v: (Tone | null)[]) => void;
  disabled: boolean;
  allowNeutralSecond: boolean;
  correct?: Tone[];
}) {
  return (
    <>
      {[0, 1].map((pos) => {
        const opts: Tone[] = pos === 1 && allowNeutralSecond ? [1, 2, 3, 4, 5] : [1, 2, 3, 4];
        return (
          <div key={pos}>
            <p className="muted small" style={{ marginBottom: 0 }}>
              {pos === 0 ? 'Primera sílaba' : 'Segunda sílaba'}
            </p>
            <div className={`choices ${opts.length === 5 ? 'five' : 'four'}`} style={{ marginTop: 4 }}>
              {opts.map((t) => {
                let cls = value[pos] === t ? 'sel' : '';
                if (correct) cls = t === correct[pos] ? 'good' : value[pos] === t ? 'badc' : '';
                return (
                  <button
                    key={t}
                    className={`choice ${cls}`}
                    disabled={disabled}
                    onClick={() => {
                      const v = value.slice();
                      v[pos] = t;
                      onChange(v);
                    }}
                    aria-label={`${pos === 0 ? 'Primera' : 'Segunda'} sílaba: ${TONE_LABEL[t]}`}
                  >
                    {TONE_SHORT[t]}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </>
  );
}

export function ToneWordView({ q, lib, onAnswered }: ViewProps<Extract<Question, { kind: 'tone-word' }>>) {
  const { srcs, elapsed } = useAutoplay(q);
  const [sel, setSel] = useState<(Tone | null)[]>([null, null]);
  const [done, setDone] = useState(false);
  const e = q.entry;
  const ok = done && sel[0] === e.tones[0] && sel[1] === e.tones[1];
  const pool = useMemo(() => toneWordPool(lib), [lib]);
  const other = useMemo(
    () => (done && !ok ? wordWithTones(pool, sel as Tone[], e.item.id) : undefined),
    [done, ok, pool, sel, e.item.id],
  );
  const check = () => {
    setDone(true);
    const good = sel[0] === e.tones[0] && sel[1] === e.tones[1];
    const tagResults: [string, boolean][] = [
      [`tone:${e.tones[0]}`, sel[0] === e.tones[0]],
      [`tone:${e.tones[1]}`, sel[1] === e.tones[1]],
      [`combo:${e.tones.join('')}`, good],
      [`kind:${q.kind}`, good],
    ];
    const confusions: [string, string][] = [];
    e.tones.forEach((t, i) => {
      if (sel[i] !== t) confusions.push([String(t), String(sel[i])]);
    });
    onAnswered({
      kind: q.kind,
      key: q.key,
      correct: good,
      tagResults,
      confusions,
      expected: e.tones.join('+'),
      given: sel.join('+'),
      ms: elapsed(),
    });
  };
  return (
    <div>
      <p className="muted">Palabra de dos sílabas. ¿Qué tonos oyes?</p>
      <PlayButton srcs={srcs} />
      <VoiceTag voice={lib.voices[e.audio.voice]} />
      <TwoTonePicker value={sel} onChange={setSel} disabled={done} allowNeutralSecond correct={done ? e.tones : undefined} />
      {!done && (
        <button className="btn primary block" disabled={sel.includes(null)} onClick={check}>
          Comprobar
        </button>
      )}
      {done && (
        <>
          <Verdict ok={ok}>
            <p>
              Era <b>{e.tones.map((t) => TONE_SHORT[t]).join(' + ')}</b>
              {!ok && <> (elegiste {sel.map((t) => TONE_SHORT[t as Tone]).join(' + ')})</>}.
            </p>
          </Verdict>
          <ItemCard item={e.item} />
          <ToneContour tones={e.tones} compare={ok ? undefined : (sel as Tone[])} width={300} />
          <div className="row">
            <PlayButton srcs={srcs} label="🔊 Otra vez" className="btn" />
            {other && (
              <PlayButton
                srcs={[other.audio.src]}
                label={`🔊 ${sel.map((t) => TONE_SHORT[t as Tone]).join('+')}: ${other.item.h}`}
                className="btn"
              />
            )}
          </div>
          {other && <p className="small muted">El segundo botón es otra palabra con los tonos que elegiste ({other.item.h} {toMarkedLine(other.item)}), para comparar.</p>}
          {e.tones[1] === 5 && <NeutralTaiwanNote />}
        </>
      )}
    </div>
  );
}

function toMarkedLine(it: Item) {
  return it.syls.map(toMarked).join(' ');
}

function NeutralTaiwanNote() {
  return (
    <div className="note">
      🇹🇼 En Taiwán el tono neutro se usa menos que en China continental: muchas palabras se dicen con el tono
      completo en la segunda sílaba. Esta grabación es de China continental. Si tu libro o tu profesora lo marcan
      distinto, sigue a tu libro.
    </div>
  );
}

// ---------------------------------------------------------------------------
// A. ¿Tono neutro?

export function NeutralView({ q, lib, onAnswered }: ViewProps<Extract<Question, { kind: 'neutral' }>>) {
  const { srcs, elapsed } = useAutoplay(q);
  const [ans, setAns] = useState<boolean | null>(null);
  const e = q.entry;
  const answer = (v: boolean) => {
    if (ans !== null) return;
    setAns(v);
    const ok = v === q.isNeutral;
    onAnswered({
      kind: q.kind,
      key: q.key,
      correct: ok,
      tagResults: [['neutral', ok], [`kind:${q.kind}`, ok]],
      expected: q.isNeutral ? 'neutro' : 'completo',
      given: v ? 'neutro' : 'completo',
      ms: elapsed(),
    });
  };
  return (
    <div>
      <p className="muted">¿La SEGUNDA sílaba tiene tono neutro (corta y suave)?</p>
      <PlayButton srcs={srcs} />
      <VoiceTag voice={lib.voices[e.audio.voice]} />
      <div className="choices">
        {[true, false].map((v) => (
          <button
            key={String(v)}
            className={`choice ${ans === null ? '' : v === q.isNeutral ? 'good' : v === ans ? 'badc' : ''}`}
            onClick={() => answer(v)}
          >
            {v ? 'Sí, neutro' : 'No, tono completo'}
          </button>
        ))}
      </div>
      {ans !== null && (
        <>
          <Verdict ok={ans === q.isNeutral}>
            <p>
              Tonos: <b>{e.tones.map((t) => TONE_SHORT[t]).join(' + ')}</b>. {TONE_HINT[5]}
            </p>
          </Verdict>
          <ItemCard item={e.item} />
          <ToneContour tones={e.tones} width={300} />
          <PlayButton srcs={srcs} label="🔊 Otra vez" className="btn block" />
          <NeutralTaiwanNote />
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// A. Cambios de tono

export function SandhiView({ q, lib, onAnswered }: ViewProps<Extract<Question, { kind: 'sandhi' }>>) {
  const { srcs, elapsed } = useAutoplay(q);
  const [sel, setSel] = useState<(Tone | null)[]>([null, null]);
  const [done, setDone] = useState(false);
  const e = q.entry;
  const ok = sel[0] === e.spoken[0] && sel[1] === e.spoken[1];
  const changed = e.spoken.join() !== e.tones.join();
  const check = () => {
    setDone(true);
    onAnswered({
      kind: q.kind,
      key: q.key,
      correct: ok,
      tagResults: [[`sandhi:${e.kind}`, ok], [`kind:${q.kind}`, ok]],
      confusions: e.spoken.flatMap((t, i) => (sel[i] !== t ? [[String(t), String(sel[i])] as [string, string]] : [])),
      expected: e.spoken.join('+'),
      given: sel.join('+'),
      ms: elapsed(),
    });
  };
  return (
    <div>
      <p className="muted">¿Qué tonos <b>OYES</b>? (como suena, no como se escribe)</p>
      <PlayButton srcs={srcs} />
      <VoiceTag voice={lib.voices[e.audio.voice]} />
      <TwoTonePicker value={sel} onChange={setSel} disabled={done} allowNeutralSecond={false} correct={done ? e.spoken : undefined} />
      {!done && (
        <button className="btn primary block" disabled={sel.includes(null)} onClick={check}>
          Comprobar
        </button>
      )}
      {done && (
        <>
          <Verdict ok={ok}>
            <p>
              Suena <b>{e.spoken.join(' + ')}</b>
              {changed ? (
                <>
                  , pero se escribe <b>{e.tones.join(' + ')}</b>.
                </>
              ) : (
                <> y se escribe igual: aquí no hay cambio.</>
              )}
            </p>
            <p className="small">{SANDHI_ES[e.kind]}</p>
          </Verdict>
          <ItemCard item={e.item} />
          <p className="small muted" style={{ textAlign: 'center' }}>Dibujo: cómo suena.</p>
          <ToneContour tones={e.spoken} compare={changed ? e.tones : undefined} width={300} />
          {changed && <p className="small muted" style={{ textAlign: 'center' }}>Punteado: los tonos escritos.</p>}
          <PlayButton srcs={srcs} label="🔊 Otra vez" className="btn block" />
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// B. Pares mínimos

function GroupTip({ groupId }: { groupId: string }) {
  const g = PAIR_GROUPS.find((x) => x.id === groupId);
  if (!g) return null;
  return (
    <details className="card">
      <summary>💡 Consejo: {g.name}</summary>
      <ul>
        {g.tip.map((t, i) => (
          <li key={i}>{t}</li>
        ))}
      </ul>
      {g.taiwan && <div className="note">🇹🇼 {g.taiwan}</div>}
    </details>
  );
}

const marked = (numbered: string) => toMarked(parseSyllable(numbered)!);

export function PairIdView({ q, onAnswered }: ViewProps<Extract<Question, { kind: 'pair-id' }>>) {
  const { srcs, elapsed } = useAutoplay(q);
  const [chosen, setChosen] = useState<number | null>(null);
  const answer = (i: number) => {
    if (chosen !== null) return;
    setChosen(i);
    const ok = i === q.answer;
    onAnswered({
      kind: q.kind,
      key: q.key,
      correct: ok,
      tagResults: [[`pair:${q.pair.contrast}`, ok], [`pairgroup:${q.pair.group}`, ok], [`kind:${q.kind}`, ok]],
      expected: q.options[q.answer],
      given: q.options[i],
      ms: elapsed(),
    });
  };
  const a = cwAudio(q.options[0])!.src;
  const b = cwAudio(q.options[1])!.src;
  return (
    <div>
      <p className="muted">¿Cuál de las dos oyes?</p>
      <PlayButton srcs={srcs} />
      <VoiceTag voice={{ id: 'cw', name: 'Chen Wang 王琛', origin: 'China continental', detail: '' }} />
      <div className="choices">
        {q.options.map((o, i) => (
          <button
            key={o}
            className={`choice ${chosen === null ? '' : i === q.answer ? 'good' : i === chosen ? 'badc' : ''}`}
            onClick={() => answer(i)}
            style={{ fontSize: '1.6rem' }}
          >
            {marked(o)}
          </button>
        ))}
      </div>
      {chosen !== null && (
        <>
          <Verdict ok={chosen === q.answer}>
            <p>
              Era <b>{marked(q.options[q.answer])}</b>. La diferencia está en la {pairDifference(q.pair)} ({q.pair.contrast}).
            </p>
          </Verdict>
          <div className="row">
            <PlayButton srcs={[a]} label={`🔊 ${marked(q.options[0])}`} className="btn" />
            <PlayButton srcs={[b]} label={`🔊 ${marked(q.options[1])}`} className="btn" />
          </div>
          <PlayButton srcs={[a, b]} label="🔊 Las dos seguidas" className="btn block" />
          <GroupTip groupId={q.pair.group} />
        </>
      )}
    </div>
  );
}

export function PairAxView({ q, onAnswered }: ViewProps<Extract<Question, { kind: 'pair-ax' }>>) {
  const { srcs, elapsed } = useAutoplay(q);
  const [ans, setAns] = useState<boolean | null>(null);
  const answer = (same: boolean) => {
    if (ans !== null) return;
    setAns(same);
    const ok = same === q.same;
    onAnswered({
      kind: q.kind,
      key: q.key,
      correct: ok,
      tagResults: [[`pair:${q.pair.contrast}`, ok], [`pairgroup:${q.pair.group}`, ok], [`kind:${q.kind}`, ok]],
      expected: q.same ? 'iguales' : 'distintas',
      given: same ? 'iguales' : 'distintas',
      ms: elapsed(),
    });
  };
  return (
    <div>
      <p className="muted">Oyes dos sílabas. ¿Son iguales o distintas?</p>
      <PlayButton srcs={srcs} gapMs={700} label="🔊 Escuchar las dos" />
      <div className="choices">
        {[true, false].map((v) => (
          <button
            key={String(v)}
            className={`choice ${ans === null ? '' : v === q.same ? 'good' : v === ans ? 'badc' : ''}`}
            onClick={() => answer(v)}
          >
            {v ? '= Iguales' : '≠ Distintas'}
          </button>
        ))}
      </div>
      {ans !== null && (
        <>
          <Verdict ok={ans === q.same}>
            <p>
              Sonaron <b>{marked(q.first)}</b> y <b>{marked(q.second)}</b>: {q.same ? 'iguales' : 'distintas'}.
            </p>
          </Verdict>
          <PlayButton srcs={srcs} gapMs={700} label="🔊 Otra vez" className="btn block" />
          {!q.same && <p className="small muted">La diferencia está en la {pairDifference(q.pair)} ({q.pair.contrast}).</p>}
          <GroupTip groupId={q.pair.group} />
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// C. Reglas de pinyin

function UKey({ onKey }: { onKey: (s: string) => void }) {
  return (
    <div className="keys">
      <button type="button" onClick={() => onKey('ü')} aria-label="Escribir ü">
        ü
      </button>
      <span className="small muted" style={{ alignSelf: 'center' }}>
        (también puedes escribir v en lugar de ü)
      </span>
    </div>
  );
}

export function RuleCombineView({ q, onAnswered }: ViewProps<Extract<Question, { kind: 'rule-combine' }>>) {
  const [text, setText] = useState('');
  const [done, setDone] = useState(false);
  const elapsedStart = useRef(Date.now());
  const given = normalizeLetters(text.trim());
  const ok = given === q.answer;
  const check = () => {
    if (!given) return;
    setDone(true);
    onAnswered({
      kind: q.kind,
      key: q.key,
      correct: ok,
      tagResults: [['rule:combine', ok], ...q.rules.map((r) => [`spell:${r}`, ok] as [string, boolean]), [`kind:${q.kind}`, ok]],
      expected: q.answer,
      given,
      ms: Date.now() - elapsedStart.current,
    });
  };
  return (
    <div>
      <p className="muted">Junta la inicial y la final, y escribe la sílaba como se escribe en pinyin.</p>
      <div className="card" style={{ textAlign: 'center', fontSize: '1.8rem', fontWeight: 700 }}>
        {q.initial === '' ? '(sin inicial)' : q.initial} + {q.final} = ?
      </div>
      <input
        className="text-input"
        value={text}
        onChange={(ev) => setText(ev.target.value)}
        disabled={done}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        inputMode="text"
        placeholder="escribe aquí, sin tono"
        aria-label="Tu respuesta"
        onKeyDown={(ev) => ev.key === 'Enter' && !done && check()}
      />
      {!done && <UKey onKey={(s) => setText((t) => t + s)} />}
      {!done && (
        <button className="btn primary block" disabled={!given} onClick={check}>
          Comprobar
        </button>
      )}
      {done && (
        <Verdict ok={ok}>
          <p>
            Se escribe <b style={{ fontSize: '1.4rem' }}>{q.answer}</b>
            {!ok && <> (escribiste "{given}")</>}.
          </p>
          <ul>
            {q.rules.map((r) => (
              <li key={r}>{SPELL_RULE_ES[r]}</li>
            ))}
          </ul>
        </Verdict>
      )}
    </div>
  );
}

export function RuleExistsView({ q, onAnswered }: ViewProps<Extract<Question, { kind: 'rule-exists' }>>) {
  const [ans, setAns] = useState<boolean | null>(null);
  const answer = (v: boolean) => {
    if (ans !== null) return;
    setAns(v);
    const ok = v === q.exists;
    onAnswered({
      kind: q.kind,
      key: q.key,
      correct: ok,
      tagResults: [['rule:exists', ok], [`kind:${q.kind}`, ok]],
      expected: q.exists ? 'existe' : 'no existe',
      given: v ? 'existe' : 'no existe',
    });
  };
  const d = q.exists ? decompose(q.syl) : null;
  return (
    <div>
      <p className="muted">¿Existe esta sílaba en mandarín?</p>
      <div className="card pinyin-big" style={{ textAlign: 'center' }}>
        {q.syl}
      </div>
      <div className="choices">
        {[true, false].map((v) => (
          <button
            key={String(v)}
            className={`choice ${ans === null ? '' : v === q.exists ? 'good' : v === ans ? 'badc' : ''}`}
            onClick={() => answer(v)}
          >
            {v ? 'Sí existe' : 'No existe'}
          </button>
        ))}
      </div>
      {ans !== null && (
        <Verdict ok={ans === q.exists}>
          {q.exists ? (
            <p>
              <b>{q.syl}</b> sí existe
              {d && (
                <>
                  : {d.initial || '(sin inicial)'} + {d.final} · zhuyin{' '}
                  <span lang="zh-Hant-TW">{toZhuyin({ initial: d.initial, final: d.final, tone: 1 })}</span>
                </>
              )}
              .
            </p>
          ) : (
            <p>
              <b>{q.syl}</b> no existe. {q.reason && NONEXIST_ES[q.reason]}
            </p>
          )}
        </Verdict>
      )}
    </div>
  );
}

export function RuleMarkView({ q, onAnswered }: ViewProps<Extract<Question, { kind: 'rule-mark' }>>) {
  const [chosen, setChosen] = useState<number | null>(null);
  const letters = [...q.written];
  const answer = (i: number) => {
    if (chosen !== null) return;
    setChosen(i);
    const ok = i === q.answerIdx;
    onAnswered({
      kind: q.kind,
      key: q.key,
      correct: ok,
      tagResults: [['rule:mark', ok], [`kind:${q.kind}`, ok]],
      expected: String(q.answerIdx),
      given: String(i),
    });
  };
  const why = (() => {
    if (q.written.includes('a')) return 'Si hay a, la marca va en la a.';
    if (q.written.includes('o') || q.written.includes('e')) return 'No hay a: la marca va en la o o en la e.';
    if (q.written.includes('iu') || q.written.includes('ui')) return 'En iu y ui la marca va en la segunda vocal.';
    return 'Solo hay una vocal: la marca va ahí.';
  })();
  return (
    <div>
      <p className="muted">
        Toca la letra que lleva la marca del {TONE_LABEL[q.tone].toLowerCase()} en <b>{q.written.replace(/ü/g, 'ü')}{q.tone}</b>.
      </p>
      <div className="letters">
        {letters.map((l, i) => (
          <button
            key={i}
            className={chosen === null ? '' : i === q.answerIdx ? 'choice good' : i === chosen ? 'choice badc' : ''}
            onClick={() => answer(i)}
            aria-label={`Letra ${l}`}
          >
            {l}
          </button>
        ))}
      </div>
      {chosen !== null && (
        <Verdict ok={chosen === q.answerIdx}>
          <p>
            Se escribe <b style={{ fontSize: '1.5rem' }}>{addToneMark(q.written, q.tone)}</b>. {why}
          </p>
          <p className="small">Orden: primero a; si no hay a, o o e; en iu y ui, la segunda vocal.</p>
        </Verdict>
      )}
    </div>
  );
}

export function RuleZhuyinView({ q, onAnswered }: ViewProps<Extract<Question, { kind: 'rule-zhuyin' }>>) {
  const [chosen, setChosen] = useState<number | null>(null);
  const answer = (i: number) => {
    if (chosen !== null) return;
    setChosen(i);
    const ok = i === q.answer;
    onAnswered({
      kind: q.kind,
      key: q.key,
      correct: ok,
      tagResults: [['rule:zhuyin', ok], [`kind:${q.kind}`, ok]],
      expected: toZhuyin(q.syl),
      given: toZhuyin(q.options[i]),
    });
  };
  const p2z = q.dir === 'p2z';
  return (
    <div>
      <p className="muted">{p2z ? '¿Cómo se escribe en zhuyin (注音)?' : '¿Cómo se escribe en pinyin?'}</p>
      <div className="card" style={{ textAlign: 'center' }}>
        {p2z ? (
          <SylLine syls={[q.syl]} big />
        ) : (
          <div className="pinyin-big" lang="zh-Hant-TW">
            {toZhuyin(q.syl)}
          </div>
        )}
      </div>
      <div className="choices">
        {q.options.map((o, i) => (
          <button
            key={i}
            lang={p2z ? 'zh-Hant-TW' : undefined}
            className={`choice ${chosen === null ? '' : i === q.answer ? 'good' : i === chosen ? 'badc' : ''}`}
            onClick={() => answer(i)}
            style={{ fontSize: '1.5rem' }}
          >
            {p2z ? toZhuyin(o) : toMarked(o)}
          </button>
        ))}
      </div>
      {chosen !== null && (
        <Verdict ok={chosen === q.answer}>
          <p>
            <b>{toMarked(q.syl)}</b> = <b lang="zh-Hant-TW">{toZhuyin(q.syl)}</b>
          </p>
          <p className="small">
            Tonos en zhuyin: 1.º sin marca · 2.º ˊ · 3.º ˇ · 4.º ˋ · neutro ˙ (delante).
          </p>
        </Verdict>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// D. Dictado

const PART_LABEL = { ok: '✓', wrong: '✗', missing: 'falta' } as const;

export function DictationView({ q, lib, onAnswered, onSkip }: ViewProps<Extract<Question, { kind: 'dictation' }>>) {
  const { srcs, elapsed } = useAutoplay(q);
  const [text, setText] = useState('');
  const [grade, setGrade] = useState<DictationGrade | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const e = q.entry;
  const hasAudio = Boolean(e.audio.src);
  const check = () => {
    if (!text.trim()) return;
    const g = gradeDictation(text, e.expected);
    setGrade(g);
    const tagResults: [string, boolean][] = [[`kind:${q.kind}`, g.ok], [`dict:${e.level}`, g.ok]];
    for (const s of g.syllables) {
      tagResults.push(['dict:initial', s.initial === 'ok']);
      tagResults.push(['dict:final', s.final === 'ok']);
      tagResults.push(['dict:tone', s.tone === 'ok']);
      tagResults.push([`tone:${s.expected.tone}`, s.tone === 'ok']);
    }
    onAnswered({
      kind: q.kind,
      key: q.key,
      correct: g.ok,
      tagResults,
      expected: e.expected.map(toMarked).join(' '),
      given: text,
      ms: elapsed(),
    });
  };
  if (!hasAudio) {
    return (
      <div>
        <div className="note">Sin audio: este ítem no tiene grabación humana. Pasamos al siguiente.</div>
        {e.item && <ItemCard item={e.item} />}
        <button className="btn primary block" onClick={onSkip}>
          Siguiente
        </button>
      </div>
    );
  }
  const insert = (s: string) => {
    setText((t) => t + s);
    inputRef.current?.focus();
  };
  return (
    <div>
      <p className="muted">
        Escucha y escribe el pinyin ({e.expected.length === 1 ? 'una sílaba' : `${e.expected.length} sílabas`}). Con
        número (xiu1) o con marca (xiū).
      </p>
      <PlayButton srcs={srcs} />
      <VoiceTag voice={lib.voices[e.audio.voice]} />
      <input
        ref={inputRef}
        className="text-input"
        value={text}
        onChange={(ev) => setText(ev.target.value)}
        disabled={grade !== null}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        placeholder="ej.: xie4 xie5"
        aria-label="Tu dictado"
        onKeyDown={(ev) => ev.key === 'Enter' && grade === null && check()}
      />
      {grade === null && (
        <>
          <div className="keys">
            {['1', '2', '3', '4', '5', 'ü', ' '].map((k) => (
              <button key={k} type="button" onClick={() => insert(k)} aria-label={k === ' ' ? 'espacio' : k}>
                {k === ' ' ? '␣' : k}
              </button>
            ))}
          </div>
          <p className="small muted">5 = tono neutro. Puedes escribir v en lugar de ü.</p>
          <button className="btn primary block" disabled={!text.trim()} onClick={check}>
            Comprobar
          </button>
        </>
      )}
      {grade && (
        <>
          <Verdict ok={grade.ok}>
            <p>
              Respuesta: <b>{e.expected.map(toMarked).join(' ')}</b> ({e.expected.map((s) => toNumberedPlain(s)).join(' ')})
            </p>
            {grade.syllables.map((s, i) => (
              <div key={i}>
                {grade.syllables.length > 1 && (
                  <p className="small" style={{ marginBottom: 0 }}>
                    Sílaba {i + 1}: <b>{toMarked(s.expected)}</b>
                    {s.given ? <> — escribiste "{s.given}"</> : null}
                  </p>
                )}
                <div className="syl-grade">
                  <div className={s.initial === 'ok' ? 'okp' : 'badp'}>Inicial {PART_LABEL[s.initial]}</div>
                  <div className={s.final === 'ok' ? 'okp' : 'badp'}>Final {PART_LABEL[s.final]}</div>
                  <div className={s.tone === 'ok' ? 'okp' : 'badp'}>Tono {PART_LABEL[s.tone]}</div>
                </div>
                {s.notes.map((n, k) => (
                  <p key={k} className="small">
                    {n}
                  </p>
                ))}
              </div>
            ))}
            {grade.extra.length > 0 && <p className="small">Sobra: {grade.extra.join(' ')}</p>}
          </Verdict>
          {e.item ? <ItemCard item={e.item} /> : <SylCard syl={e.expected[0]} />}
          <PlayButton srcs={srcs} label="🔊 Otra vez" className="btn block" />
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tarjeta de palabra (de las conversaciones): español → recordar el chino

export function FlashView({ q, onAnswered }: ViewProps<Extract<Question, { kind: 'flash' }>>) {
  const [shown, setShown] = useState(false);
  const [done, setDone] = useState<boolean | null>(null);
  const answer = (ok: boolean) => {
    if (done !== null) return;
    setDone(ok);
    onAnswered({ kind: q.kind, key: q.key, correct: ok, tagResults: [['flash', ok], [`kind:${q.kind}`, ok]], expected: q.item.h, given: ok ? 'lo sabía' : 'no lo sabía' });
  };
  return (
    <div>
      <p className="muted">¿Cómo se dice en chino? Piénsalo y luego toca "Ver".</p>
      <div className="card" style={{ textAlign: 'center', fontSize: '1.4rem' }}>
        {q.item.es}
      </div>
      {!shown ? (
        <button className="btn primary block" onClick={() => setShown(true)}>
          Ver
        </button>
      ) : (
        <>
          <ItemCard item={q.item} hideMeaning />
          <p className="small muted">Sin audio humano: esta palabra salió en una conversación con el tutor.</p>
          <div className="choices">
            <button className={`choice ${done === true ? 'good' : ''}`} onClick={() => answer(true)}>
              Lo sabía
            </button>
            <button className={`choice ${done === false ? 'badc' : ''}`} onClick={() => answer(false)}>
              No lo sabía
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export function QuestionView(props: ViewProps) {
  const { q } = props;
  switch (q.kind) {
    case 'tone-syl':
      return <ToneSylView {...(props as ViewProps<typeof q>)} />;
    case 'tone-word':
      return <ToneWordView {...(props as ViewProps<typeof q>)} />;
    case 'neutral':
      return <NeutralView {...(props as ViewProps<typeof q>)} />;
    case 'sandhi':
      return <SandhiView {...(props as ViewProps<typeof q>)} />;
    case 'pair-id':
      return <PairIdView {...(props as ViewProps<typeof q>)} />;
    case 'pair-ax':
      return <PairAxView {...(props as ViewProps<typeof q>)} />;
    case 'rule-combine':
      return <RuleCombineView {...(props as ViewProps<typeof q>)} />;
    case 'rule-exists':
      return <RuleExistsView {...(props as ViewProps<typeof q>)} />;
    case 'rule-mark':
      return <RuleMarkView {...(props as ViewProps<typeof q>)} />;
    case 'rule-zhuyin':
      return <RuleZhuyinView {...(props as ViewProps<typeof q>)} />;
    case 'dictation':
      return <DictationView {...(props as ViewProps<typeof q>)} />;
    case 'flash':
      return <FlashView {...(props as ViewProps<typeof q>)} />;
  }
}
