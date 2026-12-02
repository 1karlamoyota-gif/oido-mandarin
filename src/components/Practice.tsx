import { useCallback, useMemo, useState } from 'react';
import { useAppData } from '../lib/appdata';
import { makeQuestion, type Focus, type Kind, type Question } from '../lib/questions';
import { pct } from '../lib/util';
import { toMarked } from '../lib/pinyin';
import { Runner, type Limit, type RunSummary } from './Runner';

export interface Mix {
  kind: Kind;
  focus?: Focus;
  weight?: number;
}

export interface PracticeConfig {
  title: string;
  mix: Mix[];
  limit: Limit;
  srs?: boolean;
  /** Solo estas claves (repaso nocturno). */
  onlyKeys?: Set<string>;
}

export function usePracticeNext(mix: Mix[], onlyKeys?: Set<string>) {
  const { lib, cards } = useAppData();
  return useCallback(
    (recent: Set<string>): Question | null => {
      if (!lib) return null;
      const ctx = { lib, cards, recent, onlyKeys };
      const total = mix.reduce((a, m) => a + (m.weight ?? 1), 0);
      let r = Math.random() * total;
      let first = mix[mix.length - 1];
      for (const m of mix) {
        r -= m.weight ?? 1;
        if (r <= 0) {
          first = m;
          break;
        }
      }
      const order = [first, ...mix.filter((m) => m !== first)];
      for (const m of order) {
        if (m.kind === 'dictation' && onlyKeys) {
          for (const level of ['syl', 'word', 'phrase', 'lesson'] as const) {
            const q = makeQuestion('dictation', ctx, { ...m.focus, dictLevel: level });
            if (q) return q;
          }
          continue;
        }
        const q = makeQuestion(m.kind, ctx, m.focus);
        if (q) return q;
      }
      return null;
    },
    [lib, cards, mix, onlyKeys],
  );
}

/** Pantalla de práctica: corre ejercicios y al final muestra un resumen. */
export function Practice({ config, onExit }: { config: PracticeConfig; onExit: (s?: RunSummary) => void }) {
  const { lib, cards } = useAppData();
  const [summary, setSummary] = useState<RunSummary | null>(null);
  const next = usePracticeNext(config.mix, config.onlyKeys);
  const runner = useMemo(
    () =>
      lib && (
        <Runner
          lib={lib}
          cards={cards}
          next={next}
          limit={config.limit}
          srs={config.srs}
          onDone={(s) => setSummary({ ...s })}
        />
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lib],
  );
  if (!lib) return <p>Cargando…</p>;
  if (summary) return <Summary title={config.title} s={summary} onExit={() => onExit(summary)} />;
  return (
    <div>
      <h2>{config.title}</h2>
      {runner}
    </div>
  );
}

export function Summary({ title, s, onExit, exitLabel = 'Volver' }: { title: string; s: RunSummary; onExit: () => void; exitLabel?: string }) {
  return (
    <div>
      <h2>{title}: resumen</h2>
      <div className="card">
        <p style={{ fontSize: '1.4rem', fontWeight: 700 }}>
          {s.correct} de {s.total} bien ({pct(s.correct, s.total)})
        </p>
        <p className="muted">Tiempo: {Math.round(s.ms / 60000)} min</p>
      </div>
      {s.mistakes.length > 0 && (
        <div className="card">
          <h3>Para repasar</h3>
          <p className="small muted">Estos errores ya están en tu repaso espaciado: volverán pronto.</p>
          <ul>
            {s.mistakes.map((m, i) => (
              <li key={i}>
                {describe(m.q)} — esperado: <b>{m.rec.expected}</b>, tu respuesta: {m.rec.given}
              </li>
            ))}
          </ul>
        </div>
      )}
      <button className="btn primary block" onClick={onExit}>
        {exitLabel}
      </button>
    </div>
  );
}

function describe(q: Question): string {
  switch (q.kind) {
    case 'tone-syl':
      return `Tono: ${q.entry.item?.h ?? ''} ${toMarked(q.entry.syl)}`;
    case 'tone-word':
    case 'neutral':
    case 'sandhi':
      return `${q.entry.item.h} ${q.entry.item.syls.map(toMarked).join(' ')}`;
    case 'pair-id':
    case 'pair-ax':
      return `Par ${q.pair.contrast}`;
    case 'rule-combine':
      return `${q.initial || '∅'} + ${q.final}`;
    case 'rule-exists':
      return `¿Existe ${q.syl}?`;
    case 'rule-mark':
      return `Marca en ${q.written}`;
    case 'rule-zhuyin':
      return `Zhuyin de ${toMarked(q.syl)}`;
    case 'dictation':
      return `Dictado ${q.entry.item?.h ?? ''} ${q.entry.expected.map(toMarked).join(' ')}`;
    case 'flash':
      return `Palabra: ${q.item.h} (${q.item.es})`;
  }
}
