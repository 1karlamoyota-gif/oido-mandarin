import { useCallback, useEffect, useRef, useState } from 'react';
import type { Library } from '../lib/content';
import { preload, stopAudio, unlockAudio } from '../lib/audio';
import { questionAudio, type Question } from '../lib/questions';
import type { Card } from '../lib/srs';
import { recordAnswer, type AnswerRecord } from '../lib/stats';
import { QuestionView } from './QuestionViews';

export type Limit = { type: 'count'; n: number } | { type: 'minutes'; n: number } | { type: 'none' };

export interface RunSummary {
  total: number;
  correct: number;
  ms: number;
  mistakes: { q: Question; rec: AnswerRecord }[];
}

/**
 * Bucle de ejercicios: pregunta → respuesta → corrección → siguiente.
 * Lo que fallas vuelve a salir unas preguntas después (y entra al repaso espaciado).
 */
export function Runner({
  lib,
  cards,
  next,
  limit,
  srs = true,
  onDone,
  doneLabel = 'Terminar',
}: {
  lib: Library;
  cards: Map<string, Card>;
  next: (recent: Set<string>) => Question | null;
  limit: Limit;
  srs?: boolean;
  onDone: (s: RunSummary) => void;
  doneLabel?: string;
}) {
  const [q, setQ] = useState<Question | null>(null);
  const [answered, setAnswered] = useState(false);
  const [counter, setCounter] = useState(0);
  const [empty, setEmpty] = useState(false);
  const summary = useRef<RunSummary>({ total: 0, correct: 0, ms: 0, mistakes: [] });
  const recent = useRef<string[]>([]);
  const retry = useRef<{ q: Question; at: number }[]>([]);
  const startedAt = useRef(Date.now());
  const [, force] = useState(0);

  const advance = useCallback(() => {
    stopAudio();
    const s = summary.current;
    const elapsedMin = (Date.now() - startedAt.current) / 60000;
    if (
      (limit.type === 'count' && s.total >= limit.n) ||
      (limit.type === 'minutes' && elapsedMin >= limit.n)
    ) {
      s.ms = Date.now() - startedAt.current;
      onDone(s);
      return;
    }
    // ¿Toca repetir algo que se falló?
    const due = retry.current.findIndex((r) => r.at <= s.total);
    let nq: Question | null = null;
    if (due >= 0 && limit.type !== 'count') {
      nq = retry.current[due].q;
      retry.current.splice(due, 1);
    } else {
      nq = next(new Set(recent.current));
    }
    if (!nq) {
      setEmpty(true);
      setQ(null);
      return;
    }
    recent.current = [...recent.current, nq.key].slice(-8);
    setQ(nq);
    setAnswered(false);
    setCounter((c) => c + 1);
  }, [limit, next, onDone]);

  useEffect(() => {
    advance();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Temporizador visible (minutos)
  useEffect(() => {
    if (limit.type !== 'minutes') return;
    const id = setInterval(() => force((x) => x + 1), 5000);
    return () => clearInterval(id);
  }, [limit.type]);

  const onAnswered = async (rec: AnswerRecord) => {
    setAnswered(true);
    const s = summary.current;
    s.total++;
    if (rec.correct) s.correct++;
    else if (q) {
      s.mistakes.push({ q, rec });
      retry.current.push({ q, at: s.total + 3 });
    }
    try {
      await recordAnswer({ ...rec, srs }, cards);
    } catch (e) {
      console.error('No se pudo guardar el progreso', e);
    }
    // Precargar el audio de la siguiente pregunta probable
    const peek = next(new Set([...recent.current]));
    if (peek) preload(questionAudio(peek));
  };

  const finish = () => {
    stopAudio();
    summary.current.ms = Date.now() - startedAt.current;
    onDone(summary.current);
  };

  const s = summary.current;
  const progress =
    limit.type === 'count'
      ? Math.min(1, s.total / limit.n)
      : limit.type === 'minutes'
        ? Math.min(1, (Date.now() - startedAt.current) / 60000 / limit.n)
        : 0;

  if (empty) {
    return (
      <div className="card">
        <p>No hay más ejercicios de este tipo por ahora.</p>
        <button className="btn primary block" onClick={finish}>
          {doneLabel}
        </button>
      </div>
    );
  }
  if (!q) return <p className="muted">Cargando…</p>;
  return (
    <div onPointerDown={unlockAudio}>
      {limit.type !== 'none' && (
        <>
          <div className="row small muted" style={{ justifyContent: 'space-between' }}>
            <span>
              {s.total} respondidas · {s.correct} bien
            </span>
            <span>
              {limit.type === 'count'
                ? `${Math.min(s.total + (answered ? 0 : 1), limit.n)} de ${limit.n}`
                : `${Math.max(0, Math.ceil(limit.n - (Date.now() - startedAt.current) / 60000))} min`}
            </span>
          </div>
          <div className="progressbar">
            <div style={{ width: `${progress * 100}%` }} />
          </div>
        </>
      )}
      <QuestionView key={counter} q={q} lib={lib} onAnswered={onAnswered} onSkip={advance} />
      {answered && (
        <div className="next-bar">
          <button className="btn primary block" onClick={advance} autoFocus>
            Siguiente →
          </button>
        </div>
      )}
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn small" onClick={finish}>
          {doneLabel}
        </button>
      </div>
    </div>
  );
}
