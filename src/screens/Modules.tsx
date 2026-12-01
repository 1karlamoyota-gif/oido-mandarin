import { useState } from 'react';
import { Practice, type PracticeConfig } from '../components/Practice';
import { ToneContour } from '../components/ToneContour';
import { PlayButton } from '../components/PlayButton';
import { useAppData } from '../lib/appdata';
import { lessons } from '../lib/content';
import { PAIR_GROUPS, pairsOf } from '../lib/pairs';
import { SANDHI_ES, SPELL_RULE_ES, NONEXIST_ES } from '../lib/pinyin';
import { TONE_HINT, TONE_LABEL } from '../lib/tones';
import type { Tone } from '../lib/pinyin';

function MenuShell({
  intro,
  options,
}: {
  intro?: React.ReactNode;
  options: { label: string; sub?: string; config: PracticeConfig }[];
}) {
  const [running, setRunning] = useState<PracticeConfig | null>(null);
  if (running) return <Practice config={running} onExit={() => setRunning(null)} />;
  return (
    <div>
      {intro}
      <div className="grid">
        {options.map((o) => (
          <button key={o.label} className="tile" onClick={() => setRunning(o.config)}>
            <b>{o.label}</b>
            {o.sub && <span>{o.sub}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

const FREE = { type: 'count', n: 20 } as const;

// ---------------------------------------------------------------------------
export function TonesScreen() {
  return (
    <MenuShell
      intro={
        <>
          <p>
            Escucha y elige el tono. Después de cada respuesta ves si acertaste, el dibujo del tono y puedes comparar lo
            que elegiste con lo correcto.
          </p>
          <details className="card">
            <summary>Los 4 tonos y el neutro (escala de 5 niveles)</summary>
            {([1, 2, 3, 4] as Tone[]).map((t) => (
              <div key={t} style={{ marginBottom: 8 }}>
                <b className={`t${t}`}>{TONE_LABEL[t]}</b> — {TONE_HINT[t]}
                <ToneContour tones={[t]} width={200} height={110} />
                <PlayButton srcs={[`cw/ma${t}.mp3`]} label={`🔊 ma${t}`} className="btn small" />
              </div>
            ))}
            <p>
              <b className="t5">Tono neutro</b> — {TONE_HINT[5]}
            </p>
          </details>
        </>
      }
      options={[
        { label: 'Sílabas: 4 tonos', sub: 'Dos voces distintas', config: { title: 'Tonos de sílabas', mix: [{ kind: 'tone-syl' }], limit: FREE } },
        { label: 'Solo 2 y 3', sub: 'La confusión más común', config: { title: 'Tonos 2 y 3', mix: [{ kind: 'tone-syl', focus: { tones: [2, 3] } }], limit: FREE } },
        { label: 'Palabras de 2 sílabas', sub: 'Combinaciones de tonos (con neutro)', config: { title: 'Tonos de palabras', mix: [{ kind: 'tone-word' }], limit: FREE } },
        { label: '¿Tono neutro?', sub: 'La segunda sílaba', config: { title: 'Tono neutro', mix: [{ kind: 'neutral' }], limit: FREE } },
        { label: 'Cambios de tono', sub: '3+3, 一 y 不', config: { title: 'Cambios de tono', mix: [{ kind: 'sandhi' }], limit: FREE } },
        { label: 'Solo 3 + 3', sub: SANDHI_ES['33'].slice(0, 40) + '…', config: { title: '3 + 3', mix: [{ kind: 'sandhi', focus: { sandhiKind: '33' } }], limit: FREE } },
        { label: 'Solo 一', sub: 'yī, yí, yì', config: { title: 'Cambios de 一', mix: [{ kind: 'sandhi', focus: { sandhiKind: 'yi' } }], limit: FREE } },
        { label: 'Solo 不', sub: 'bù y bú', config: { title: 'Cambios de 不', mix: [{ kind: 'sandhi', focus: { sandhiKind: 'bu' } }], limit: FREE } },
      ]}
    />
  );
}

// ---------------------------------------------------------------------------
export function PairsScreen() {
  const [group, setGroup] = useState<string | null>(null);
  const [running, setRunning] = useState<PracticeConfig | null>(null);
  if (running) return <Practice config={running} onExit={() => setRunning(null)} />;
  const g = PAIR_GROUPS.find((x) => x.id === group);
  if (g) {
    const contrasts = [...new Set(pairsOf(g.id).map((p) => p.contrast))];
    return (
      <div>
        <button className="btn small" onClick={() => setGroup(null)}>
          ← Grupos
        </button>
        <h2>{g.name}</h2>
        <div className="card">
          <ul>
            {g.tip.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
          {g.taiwan && <div className="note">🇹🇼 {g.taiwan}</div>}
        </div>
        <div className="grid">
          <button className="tile" onClick={() => setRunning({ title: `${g.name}: ¿cuál es?`, mix: [{ kind: 'pair-id', focus: { pairGroup: g.id } }], limit: FREE })}>
            <b>¿Cuál de las dos?</b>
            <span>Oyes una sílaba y eliges</span>
          </button>
          <button className="tile" onClick={() => setRunning({ title: `${g.name}: ¿iguales?`, mix: [{ kind: 'pair-ax', focus: { pairGroup: g.id } }], limit: FREE })}>
            <b>¿Iguales o distintas?</b>
            <span>Oyes dos sílabas</span>
          </button>
        </div>
        <h3>Practicar un solo par</h3>
        <div className="row">
          {contrasts.map((c) => (
            <button
              key={c}
              className="btn small"
              onClick={() =>
                setRunning({
                  title: `Par ${c}`,
                  mix: [
                    { kind: 'pair-id', focus: { pairGroup: g.id, pairContrast: c } },
                    { kind: 'pair-ax', focus: { pairGroup: g.id, pairContrast: c } },
                  ],
                  limit: FREE,
                })
              }
            >
              {c}
            </button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div>
      <p>Sonidos parecidos que se confunden fácilmente. Elige un grupo.</p>
      <div className="grid">
        {PAIR_GROUPS.map((x) => (
          <button key={x.id} className="tile" onClick={() => setGroup(x.id)}>
            <b>{x.name}</b>
            <span>{x.short}</span>
          </button>
        ))}
        <button
          className="tile"
          onClick={() => setRunning({ title: 'Todos los pares', mix: [{ kind: 'pair-id' }, { kind: 'pair-ax' }], limit: FREE })}
        >
          <b>Todo mezclado</b>
          <span>Más práctica en lo que más fallas</span>
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
export function PinyinScreen() {
  return (
    <MenuShell
      intro={
        <>
          <p>Reglas para escribir bien el pinyin. No hace falta audio.</p>
          <details className="card">
            <summary>📘 Todas las reglas, explicadas</summary>
            <h3>Cuándo se usa y y w</h3>
            <p>{SPELL_RULE_ES['y-i']}</p>
            <p>{SPELL_RULE_ES['y-replace']}</p>
            <p>{SPELL_RULE_ES['w-u']}</p>
            <p>{SPELL_RULE_ES['w-replace']}</p>
            <p>{SPELL_RULE_ES.yu}</p>
            <h3>Formas cortas</h3>
            <p>{SPELL_RULE_ES['short-iu']}</p>
            <p>{SPELL_RULE_ES['short-ui']}</p>
            <p>{SPELL_RULE_ES['short-un']}</p>
            <h3>La ü</h3>
            <p>{SPELL_RULE_ES['jqx-u']}</p>
            <p>Después de n y l se escriben los puntos: lü, nü, lüe, nüe (y lu, nu son otras sílabas). En el teclado se escribe v: lv4 = lǜ.</p>
            <h3>Combinaciones que no existen</h3>
            <ul>
              {Object.values(NONEXIST_ES).map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            <h3>Dónde va la marca del tono</h3>
            <p>Primero en la a. Si no hay a, en la o o la e. En iu y ui, en la segunda vocal (xiū, guì). Si solo hay una vocal, en esa.</p>
            <p>Sobre la i, la marca reemplaza el punto: nǐ, yī.</p>
            <h3>Zhuyin (注音)</h3>
            <p>Es el sistema de Taiwán. Tonos: 1.º sin marca, 2.º ˊ, 3.º ˇ, 4.º ˋ, neutro ˙ (se escribe delante). Con zh, ch, sh, r, z, c, s + i especial se escribe solo la consonante: 知 ㄓ, 四 ㄙˋ.</p>
          </details>
        </>
      }
      options={[
        { label: 'Junta y escribe', sub: 'x + iou → xiu', config: { title: 'Junta y escribe', mix: [{ kind: 'rule-combine' }], limit: FREE } },
        { label: 'Reglas de y', sub: 'ia → ya, iou → you…', config: { title: 'Reglas de y', mix: [{ kind: 'rule-combine', focus: { ruleTag: 'y' } }], limit: { type: 'count', n: 10 } } },
        { label: 'Reglas de w', sub: 'ua → wa, uei → wei…', config: { title: 'Reglas de w', mix: [{ kind: 'rule-combine', focus: { ruleTag: 'w' } }], limit: { type: 'count', n: 9 } } },
        { label: 'Reglas de yu y ü', sub: 'ü → yu, j + ü → ju', config: { title: 'Reglas de ü', mix: [{ kind: 'rule-combine', focus: { ruleTag: 'yu' } }, { kind: 'rule-combine', focus: { ruleTag: 'jqx' } }], limit: FREE } },
        { label: 'Formas cortas', sub: 'iu, ui, un', config: { title: 'Formas cortas', mix: [{ kind: 'rule-combine', focus: { ruleTag: 'short' } }], limit: FREE } },
        { label: '¿Existe?', sub: 'ja, qo… ¿sí o no?', config: { title: '¿Existe?', mix: [{ kind: 'rule-exists' }], limit: FREE } },
        { label: 'Marca del tono', sub: 'xiu1 → xiū', config: { title: 'Marca del tono', mix: [{ kind: 'rule-mark' }], limit: FREE } },
        { label: 'Pinyin ↔ zhuyin', sub: 'xiū ↔ ㄒㄧㄡ', config: { title: 'Pinyin y zhuyin', mix: [{ kind: 'rule-zhuyin' }], limit: FREE } },
      ]}
    />
  );
}

// ---------------------------------------------------------------------------
export function DictationScreen() {
  const { lib } = useAppData();
  const ls = lib ? lessons(lib) : [];
  return (
    <MenuShell
      intro={
        <p>
          Escucha y escribe el pinyin. Te digo si fallaste la inicial, la final o el tono. Puedes escribir con números
          (xiu1) o con marcas (xiū).
        </p>
      }
      options={[
        { label: 'Sílabas', sub: 'Nivel 1', config: { title: 'Dictado: sílabas', mix: [{ kind: 'dictation', focus: { dictLevel: 'syl' } }], limit: FREE } },
        { label: 'Palabras', sub: 'Nivel 2', config: { title: 'Dictado: palabras', mix: [{ kind: 'dictation', focus: { dictLevel: 'word' } }], limit: FREE } },
        { label: 'Frases cortas', sub: 'Nivel 3', config: { title: 'Dictado: frases', mix: [{ kind: 'dictation', focus: { dictLevel: 'phrase' } }], limit: { type: 'count', n: 10 } } },
        ...ls.map((l) => ({
          label: `Mi lección ${l}`,
          sub: 'Vocabulario que cargaste',
          config: { title: `Dictado: lección ${l}`, mix: [{ kind: 'dictation' as const, focus: { dictLevel: 'lesson' as const, lesson: l } }], limit: FREE },
        })),
      ]}
    />
  );
}
