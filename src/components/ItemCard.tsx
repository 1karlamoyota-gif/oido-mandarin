import { useState } from 'react';
import type { Item, Voice } from '../lib/content';
import { toMarked, toZhuyin, type Syl } from '../lib/pinyin';
import { useSettings } from '../lib/settings';

/** Caracteres grandes (tradicional), pinyin con marcas, español y zhuyin con un botón. */
export function ItemCard({ item, hideMeaning = false }: { item: Item; hideMeaning?: boolean }) {
  const { settings } = useSettings();
  const [zy, setZy] = useState(settings.showZhuyin);
  const chars = [...item.h];
  const aligned = chars.length === item.syls.length;
  return (
    <div className="item-card">
      <div className="hanzi" lang="zh-Hant-TW">
        {aligned
          ? chars.map((c, i) => (
              <span key={i} className={`t${item.syls[i].tone}`}>
                {c}
              </span>
            ))
          : item.h}
      </div>
      <SylLine syls={item.syls} fallback={item.p} />
      {zy && item.syls.length > 0 && (
        <div className="zhuyin" lang="zh-Hant-TW">
          {item.syls.map((s) => toZhuyin(s)).join(' ')}
        </div>
      )}
      {!hideMeaning && <div className="muted">{item.es}</div>}
      {item.syls.length > 0 && (
        <button className="btn small" onClick={() => setZy(!zy)} style={{ marginTop: 6 }}>
          {zy ? 'Ocultar zhuyin' : 'Ver zhuyin 注音'}
        </button>
      )}
      {item.tw && <div className="note">🇹🇼 {item.tw}</div>}
    </div>
  );
}

export function SylLine({ syls, fallback, big = false }: { syls: Syl[]; fallback?: string; big?: boolean }) {
  if (syls.length === 0) return <div className={big ? 'pinyin-big' : 'pinyin'}>{fallback}</div>;
  return (
    <div className={big ? 'pinyin-big' : 'pinyin'}>
      {syls.map((s, i) => (
        <span key={i} className={`t${s.tone}`}>
          {toMarked(s)}
          {i < syls.length - 1 ? ' ' : ''}
        </span>
      ))}
    </div>
  );
}

/** Una sílaba sola (sin caracteres): pinyin grande y zhuyin. */
export function SylCard({ syl }: { syl: Syl }) {
  const { settings } = useSettings();
  const [zy, setZy] = useState(settings.showZhuyin);
  return (
    <div className="item-card">
      <SylLine syls={[syl]} big />
      {zy && (
        <div className="zhuyin" lang="zh-Hant-TW">
          {toZhuyin(syl)}
        </div>
      )}
      <div className="muted small">Sílaba sola (puede corresponder a varios caracteres)</div>
      <button className="btn small" onClick={() => setZy(!zy)} style={{ marginTop: 6 }}>
        {zy ? 'Ocultar zhuyin' : 'Ver zhuyin 注音'}
      </button>
    </div>
  );
}

export function VoiceTag({ voice }: { voice?: Voice }) {
  if (!voice) return null;
  return (
    <div className="voice">
      Voz: {voice.name} · {voice.origin}
    </div>
  );
}
