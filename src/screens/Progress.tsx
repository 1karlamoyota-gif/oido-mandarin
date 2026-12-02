import { useEffect, useState } from 'react';
import { loadStats, smoothedAccuracy, streak, type Confusion, type DayLog, type Stats, type TagStat } from '../lib/stats';
import { SPELL_RULE_ES, type SpellRule } from '../lib/pinyin';
import { PAIR_GROUPS } from '../lib/pairs';
import { pct, dayKey, addDays } from '../lib/util';
import { useAppData } from '../lib/appdata';

export function tagLabel(tag: string): string {
  const [k, v] = tag.split(/:(.*)/s);
  switch (k) {
    case 'tone':
      return v === '5' ? 'Tono neutro' : `Tono ${v}`;
    case 'combo':
      return `Palabras ${v[0]}+${v[1] === '5' ? 'N' : v[1]}`;
    case 'pair':
      return `Par ${v}`;
    case 'pairgroup':
      return PAIR_GROUPS.find((g) => g.id === v)?.name ?? v;
    case 'sandhi':
      return v === '33' ? 'Cambio 3+3' : v === 'yi' ? 'Cambios de 一' : 'Cambios de 不';
    case 'neutral':
      return '¿Tono neutro?';
    case 'flash':
      return 'Palabras de conversación';
    case 'rule':
      return { combine: 'Juntar y escribir', exists: '¿Existe la sílaba?', mark: 'Marca del tono', zhuyin: 'Pinyin ↔ zhuyin' }[v] ?? v;
    case 'spell':
      return 'Regla: ' + (SPELL_RULE_ES[v as SpellRule]?.split(':')[0].split('(')[0] ?? v);
    case 'dict':
      return { initial: 'Dictado: inicial', final: 'Dictado: final', tone: 'Dictado: tono', syl: 'Dictado de sílabas', word: 'Dictado de palabras', phrase: 'Dictado de frases', lesson: 'Dictado de mis lecciones' }[v] ?? v;
    case 'kind':
      return '';
    default:
      return tag;
  }
}

function Bar({ s }: { s?: TagStat }) {
  if (!s || s.n === 0) return <span className="muted">—</span>;
  const a = s.ok / s.n;
  return (
    <div className="row" style={{ flexWrap: 'nowrap' }}>
      <div className="bar" style={{ flex: 1 }}>
        <div style={{ width: `${a * 100}%`, background: a >= 0.85 ? 'var(--ok)' : a >= 0.6 ? 'var(--t2)' : 'var(--bad)' }} />
      </div>
      <span style={{ minWidth: 92, textAlign: 'right' }} className="small">
        {pct(s.ok, s.n)} ({s.n})
      </span>
    </div>
  );
}

export function ProgressScreen() {
  const { cards } = useAppData();
  const [data, setData] = useState<{ stats: Stats; days: DayLog; confusion: Confusion } | null>(null);
  useEffect(() => {
    void loadStats().then(setData);
  }, []);
  if (!data) return <p>Cargando…</p>;
  const { stats, days, confusion } = data;
  const today = days[dayKey()];
  const totalAnswers = Object.values(days).reduce((a, d) => a + d.n, 0);
  const weak = Object.entries(stats)
    .filter(([t, s]) => s.n >= 8 && tagLabel(t) !== '' && !t.startsWith('pairgroup:'))
    .sort((a, b) => smoothedAccuracy(a[1]) - smoothedAccuracy(b[1]))
    .slice(0, 5);
  const pairTags = Object.keys(stats).filter((t) => t.startsWith('pair:')).sort();
  const due = [...cards.values()].filter((c) => c.due <= Date.now()).length;
  const last7 = Array.from({ length: 7 }, (_, i) => addDays(dayKey(), i - 6));

  return (
    <div>
      <div className="grid">
        <div className="card">
          <div className="muted small">Días seguidos</div>
          <div style={{ fontSize: '2rem', fontWeight: 700 }}>🔥 {streak(days)}</div>
        </div>
        <div className="card">
          <div className="muted small">Hoy</div>
          <div style={{ fontSize: '1.3rem', fontWeight: 700 }}>
            {today ? `${today.n} resp. · ${Math.round(today.ms / 60000)} min` : '—'}
          </div>
        </div>
      </div>
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          {last7.map((k) => (
            <div key={k} style={{ textAlign: 'center', flex: 1 }}>
              <div style={{ fontSize: '1.3rem' }}>{days[k]?.n ? '●' : '○'}</div>
              <div className="small muted">{k.slice(8)}</div>
            </div>
          ))}
        </div>
        <p className="small muted">
          Total: {totalAnswers} respuestas · Tarjetas para repasar ahora: {due}
        </p>
      </div>

      <h2>Mis 5 puntos más flojos</h2>
      {weak.length === 0 ? (
        <p className="muted">Todavía no hay suficientes datos (hace falta al menos 8 respuestas de un tema).</p>
      ) : (
        <ol className="card">
          {weak.map(([t, s]) => (
            <li key={t}>
              <b>{tagLabel(t)}</b> — {pct(s.ok, s.n)} de aciertos ({s.n} respuestas)
            </li>
          ))}
        </ol>
      )}

      <h2>Tonos</h2>
      <div className="card">
        <table>
          <tbody>
            {['1', '2', '3', '4', '5'].map((t) => (
              <tr key={t}>
                <td className={`t${t}`} style={{ width: 110 }}>
                  <b>{t === '5' ? 'Neutro' : `Tono ${t}`}</b>
                </td>
                <td>
                  <Bar s={stats[`tone:${t}`]} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3>¿Con qué tonos me confundo?</h3>
      <div className="card" style={{ overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Era ↓ / elegí →</th>
              {['1', '2', '3', '4', '5'].map((c) => (
                <th key={c}>{c === '5' ? 'N' : c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {['1', '2', '3', '4', '5'].map((e) => (
              <tr key={e}>
                <td className={`t${e}`}>
                  <b>{e === '5' ? 'N' : e}</b>
                </td>
                {['1', '2', '3', '4', '5'].map((c) => (
                  <td key={c} style={{ fontWeight: (confusion[`${e}>${c}`] ?? 0) > 2 ? 700 : 400 }}>
                    {e === c ? '·' : confusion[`${e}>${c}`] ?? 0}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="small muted">Ejemplo: en la fila 2, columna 3, está cuántas veces oíste un 2.º tono y elegiste 3.º.</p>
      </div>
      <h3>Combinaciones de dos tonos</h3>
      <div className="card">
        <table>
          <tbody>
            {Object.keys(stats)
              .filter((t) => t.startsWith('combo:'))
              .sort()
              .map((t) => (
                <tr key={t}>
                  <td style={{ width: 110 }}>{tagLabel(t).replace('Palabras ', '')}</td>
                  <td>
                    <Bar s={stats[t]} />
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
        {['sandhi:33', 'sandhi:yi', 'sandhi:bu', 'neutral'].map((t) => (
          <div key={t} className="row" style={{ flexWrap: 'nowrap' }}>
            <span style={{ width: 130 }} className="small">
              {tagLabel(t)}
            </span>
            <div style={{ flex: 1 }}>
              <Bar s={stats[t]} />
            </div>
          </div>
        ))}
      </div>

      <h2>Sonidos parecidos</h2>
      <div className="card">
        <table>
          <tbody>
            {PAIR_GROUPS.map((g) => (
              <tr key={g.id}>
                <td style={{ width: 150 }}>
                  <b>{g.name}</b>
                </td>
                <td>
                  <Bar s={stats[`pairgroup:${g.id}`]} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {pairTags.length > 0 && (
          <details>
            <summary>Ver cada par</summary>
            <table>
              <tbody>
                {pairTags.map((t) => (
                  <tr key={t}>
                    <td style={{ width: 110 }}>{t.slice(5)}</td>
                    <td>
                      <Bar s={stats[t]} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        )}
      </div>

      <h2>Pinyin y dictado</h2>
      <div className="card">
        <table>
          <tbody>
            {['rule:combine', 'rule:exists', 'rule:mark', 'rule:zhuyin', 'dict:initial', 'dict:final', 'dict:tone'].map((t) => (
              <tr key={t}>
                <td style={{ width: 150 }}>{tagLabel(t)}</td>
                <td>
                  <Bar s={stats[t]} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
