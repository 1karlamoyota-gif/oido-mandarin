import { useEffect, useState } from 'react';
import { Practice, Summary, type Mix, type PracticeConfig } from '../components/Practice';
import type { RunSummary } from '../components/Runner';
import { useAppData } from '../lib/appdata';
import { lessons } from '../lib/content';
import { kvGet } from '../lib/db';
import { useSettings, type Settings } from '../lib/settings';
import { loadStats, todaysMistakes, type Stats } from '../lib/stats';
import { PAIR_GROUPS } from '../lib/pairs';

function recentAcc(stats: Stats, tag: string): { n: number; acc: number } {
  const s = stats[tag];
  if (!s) return { n: 0, acc: 0 };
  const last = s.last;
  const ok = [...last].filter((c) => c === '1').length;
  return { n: s.n, acc: last.length ? ok / last.length : 0 };
}

/** Etapas: primero sílabas; luego palabras y neutro; luego cambios de tono. */
export function toneMix(stats: Stats): { mix: Mix[]; stage: 1 | 2 | 3 } {
  const syl = recentAcc(stats, 'kind:tone-syl');
  const word = recentAcc(stats, 'kind:tone-word');
  if (syl.n < 40 || syl.acc < 0.8) return { stage: 1, mix: [{ kind: 'tone-syl' }] };
  if (word.n < 40 || word.acc < 0.7)
    return {
      stage: 2,
      mix: [
        { kind: 'tone-syl', weight: 4 },
        { kind: 'tone-word', weight: 5 },
        { kind: 'neutral', weight: 1.5 },
      ],
    };
  return {
    stage: 3,
    mix: [
      { kind: 'tone-syl', weight: 3 },
      { kind: 'tone-word', weight: 4 },
      { kind: 'neutral', weight: 1 },
      { kind: 'sandhi', weight: 2 },
    ],
  };
}

export function dictationMix(stats: Stats, seenLessons: string[]): Mix[] {
  const d = recentAcc(stats, 'kind:dictation');
  const mix: Mix[] =
    d.n < 30 || d.acc < 0.7
      ? [{ kind: 'dictation', focus: { dictLevel: 'syl' }, weight: 3 }, { kind: 'dictation', focus: { dictLevel: 'word' }, weight: 1 }]
      : [
          { kind: 'dictation', focus: { dictLevel: 'syl' }, weight: 3 },
          { kind: 'dictation', focus: { dictLevel: 'word' }, weight: 5 },
          { kind: 'dictation', focus: { dictLevel: 'phrase' }, weight: 1 },
        ];
  for (const l of seenLessons) mix.push({ kind: 'dictation', focus: { dictLevel: 'lesson', lesson: l }, weight: 2 });
  return mix;
}

export function blocks(settings: Settings, stats: Stats, seenLessons: string[]): PracticeConfig[] {
  const m = settings.minutes;
  const t = toneMix(stats);
  return [
    { title: `Tonos (etapa ${t.stage} de 3)`, mix: t.mix, limit: { type: 'minutes', n: m.tones } },
    {
      title: 'Sonidos parecidos',
      mix: [{ kind: 'pair-id', weight: 3 }, { kind: 'pair-ax', weight: 2 }],
      limit: { type: 'minutes', n: m.pairs },
    },
    {
      title: 'Reglas de pinyin',
      mix: [
        { kind: 'rule-combine', weight: 4 },
        { kind: 'rule-exists', weight: 2 },
        { kind: 'rule-mark', weight: 2 },
        { kind: 'rule-zhuyin', weight: 2 },
      ],
      limit: { type: 'minutes', n: m.rules },
    },
    { title: 'Dictado', mix: dictationMix(stats, seenLessons), limit: { type: 'minutes', n: m.dictation } },
  ].filter((b) => b.limit.n > 0) as PracticeConfig[];
}

export function SessionScreen() {
  const { settings } = useSettings();
  const { lib } = useAppData();
  const [plan, setPlan] = useState<PracticeConfig[] | null>(null);
  const [idx, setIdx] = useState(-1);
  const [results, setResults] = useState<RunSummary[]>([]);
  useEffect(() => {
    void (async () => {
      const { stats } = await loadStats();
      const seen = await kvGet<string[]>('lessonsSeen', []);
      const available = lib ? lessons(lib) : [];
      setPlan(blocks(settings, stats, seen.filter((l) => available.includes(l))));
    })();
  }, [settings, lib]);
  if (!plan) return <p>Cargando…</p>;
  const total = plan.reduce((a, b) => a + (b.limit.type === 'minutes' ? b.limit.n : 0), 0);
  if (idx === -1) {
    return (
      <div>
        <p>
          Sesión de hoy: unos <b>{total} minutos</b>, en bloques. Puedes saltar un bloque cuando quieras.
        </p>
        <ol className="card">
          {plan.map((b) => (
            <li key={b.title}>
              {b.title} — {b.limit.type === 'minutes' ? b.limit.n : ''} min
            </li>
          ))}
        </ol>
        <p className="small muted">
          Primero salen las tarjetas que tocan hoy y lo que fallaste; después, cosas nuevas. Usa audífonos si puedes.
        </p>
        <button className="btn primary block" onClick={() => setIdx(0)}>
          Empezar
        </button>
      </div>
    );
  }
  if (idx >= plan.length) {
    const sum: RunSummary = {
      total: results.reduce((a, r) => a + r.total, 0),
      correct: results.reduce((a, r) => a + r.correct, 0),
      ms: results.reduce((a, r) => a + r.ms, 0),
      mistakes: results.flatMap((r) => r.mistakes),
    };
    return (
      <div>
        <p style={{ fontSize: '1.3rem' }}>🎉 ¡Sesión terminada!</p>
        <Summary title="Sesión de hoy" s={sum} onExit={() => (location.hash = '#/')} exitLabel="Volver al inicio" />
        <p className="muted small">Antes de dormir: haz el repaso de la noche (5 min).</p>
      </div>
    );
  }
  const block = plan[idx];
  return (
    <div>
      <p className="small muted">
        Bloque {idx + 1} de {plan.length}
      </p>
      <Practice
        key={idx}
        config={block}
        onExit={(s) => {
          if (s) setResults((r) => [...r, s]);
          setIdx(idx + 1);
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
export function NightScreen() {
  const { settings } = useSettings();
  const { cards } = useAppData();
  const [keys, setKeys] = useState<Set<string> | null>(null);
  const [go, setGo] = useState(false);
  useEffect(() => {
    void (async () => {
      const now = Date.now() + 12 * 3600_000; // lo que vence hasta mañana temprano
      const due = [...cards.values()].filter((c) => c.due <= now && c.seen > 0).map((c) => c.id);
      const mistakes = await todaysMistakes();
      setKeys(new Set([...mistakes, ...due]));
    })();
  }, [cards]);
  if (!keys) return <p>Cargando…</p>;
  const mix: Mix[] = [
    { kind: 'tone-syl' },
    { kind: 'tone-word' },
    { kind: 'neutral' },
    { kind: 'sandhi' },
    { kind: 'pair-id' },
    { kind: 'pair-ax' },
    { kind: 'rule-combine' },
    { kind: 'rule-exists' },
    { kind: 'rule-mark' },
    { kind: 'rule-zhuyin' },
    { kind: 'dictation' },
    { kind: 'flash' },
  ];
  if (go) {
    const config: PracticeConfig =
      keys.size > 0
        ? { title: 'Repaso de la noche', mix, limit: { type: 'minutes', n: settings.minutes.night }, onlyKeys: keys }
        : {
            title: 'Repaso libre',
            mix: [{ kind: 'tone-syl' }, { kind: 'pair-id' }, { kind: 'tone-word' }],
            limit: { type: 'minutes', n: settings.minutes.night },
          };
    return <Practice config={config} onExit={() => (location.hash = '#/')} />;
  }
  return (
    <div>
      <p>
        Un repaso corto de {settings.minutes.night} minutos antes de dormir: lo que fallaste hoy y lo que toca repasar.
      </p>
      <div className="card">
        {keys.size > 0 ? (
          <p>
            Tienes <b>{keys.size}</b> ejercicios para repasar.
          </p>
        ) : (
          <p>No tienes nada pendiente. Haremos un repaso libre de tonos y sonidos.</p>
        )}
      </div>
      <button className="btn primary block" onClick={() => setGo(true)}>
        Empezar repaso
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
const TEST_TOPICS: { id: string; name: string; mix: Mix[] }[] = [
  { id: 'tonos', name: 'Tonos (sílabas)', mix: [{ kind: 'tone-syl' }] },
  { id: 't23', name: 'Tonos 2 y 3', mix: [{ kind: 'tone-syl', focus: { tones: [2, 3] } }, { kind: 'tone-word', focus: { tones: [2, 3] } }] },
  { id: 'combos', name: 'Tonos de palabras', mix: [{ kind: 'tone-word' }, { kind: 'neutral' }] },
  { id: 'sandhi', name: 'Cambios de tono (3+3, 一, 不)', mix: [{ kind: 'sandhi' }] },
  ...PAIR_GROUPS.map((g) => ({
    id: g.id,
    name: g.name,
    mix: [
      { kind: 'pair-id' as const, focus: { pairGroup: g.id } },
      { kind: 'pair-ax' as const, focus: { pairGroup: g.id } },
    ],
  })),
  { id: 'jqxd', name: 'j q x (sonidos y reglas)', mix: [{ kind: 'pair-id', focus: { pairGroup: 'jqx' } }, { kind: 'rule-combine', focus: { ruleTag: 'jqx' } }, { kind: 'rule-exists' }] },
  { id: 'yw', name: 'Reglas y, w, yu', mix: [{ kind: 'rule-combine', focus: { ruleTag: 'y' } }, { kind: 'rule-combine', focus: { ruleTag: 'w' } }, { kind: 'rule-combine', focus: { ruleTag: 'yu' } }] },
  { id: 'short', name: 'Formas cortas iu, ui, un', mix: [{ kind: 'rule-combine', focus: { ruleTag: 'short' } }] },
  { id: 'mark', name: 'Marca del tono', mix: [{ kind: 'rule-mark' }] },
  { id: 'zy', name: 'Zhuyin', mix: [{ kind: 'rule-zhuyin' }] },
  { id: 'dict', name: 'Dictado (sílabas y palabras)', mix: [{ kind: 'dictation', focus: { dictLevel: 'syl' } }, { kind: 'dictation', focus: { dictLevel: 'word' } }] },
];

export function ClassTestScreen() {
  const [topic, setTopic] = useState<(typeof TEST_TOPICS)[number] | null>(null);
  if (topic) {
    return (
      <Practice
        config={{ title: `Prueba: ${topic.name}`, mix: topic.mix, limit: { type: 'count', n: 20 } }}
        onExit={() => setTopic(null)}
      />
    );
  }
  return (
    <div>
      <p>Como una prueba de clase: elige un tema y responde 20 preguntas. Al final ves tu nota y tus errores.</p>
      <div className="grid">
        {TEST_TOPICS.map((t) => (
          <button key={t.id} className="tile" onClick={() => setTopic(t)}>
            <b>{t.name}</b>
            <span>20 preguntas</span>
          </button>
        ))}
      </div>
    </div>
  );
}
