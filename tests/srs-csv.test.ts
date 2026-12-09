import { describe, expect, it } from 'vitest';
import { newCard, pickNext, review, RELEARN_MS } from '../src/lib/srs';
import { csvToVocab, normalizePinyin, parseCsv } from '../src/lib/csv';

describe('Repetición espaciada', () => {
  it('lo que fallas vuelve en minutos; lo que aciertas, cada vez más tarde', () => {
    const now = 1_000_000_000_000;
    let c = review(newCard('x'), false, now);
    expect(c.box).toBe(0);
    expect(c.due).toBe(now + RELEARN_MS);
    c = review(c, true, now);
    const d1 = c.due - now;
    c = review(c, true, now);
    const d2 = c.due - now;
    c = review(c, true, now);
    const d3 = c.due - now;
    expect(d1).toBeGreaterThan(20 * 3600_000);
    expect(d2).toBeGreaterThan(d1);
    expect(d3).toBeGreaterThan(d2);
    c = review(c, false, now);
    expect(c.box).toBe(0);
    expect(c.lapses).toBe(2);
  });
  it('primero lo vencido, después lo nuevo', () => {
    const now = Date.now();
    const pool = [{ key: 'a' }, { key: 'b' }, { key: 'c' }];
    const cards = new Map([
      ['a', { ...newCard('a'), due: now + 86_400_000, seen: 1, correct: 1 }],
      ['b', { ...newCard('b'), due: now - 1000, seen: 1 }],
    ]);
    expect(pickNext(pool, cards, new Set(), now)?.key).toBe('b');
    cards.get('b')!.due = now + 86_400_000;
    expect(pickNext(pool, cards, new Set(), now)?.key).toBe('c');
  });
  it('no repite lo recién visto si hay otra opción', () => {
    const pool = [{ key: 'a' }, { key: 'b' }];
    for (let i = 0; i < 20; i++) expect(pickNext(pool, new Map(), new Set(['a']))?.key).toBe('b');
  });
});

describe('CSV de vocabulario', () => {
  it('lee comas, comillas y encabezado', () => {
    const rows = csvToVocab('caracteres,pinyin,español,lección,archivo de audio\n謝謝,xièxie,"gracias, muchas",1,a.mp3\n老師,lao3 shi1,profesor,2,\n');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ h: '謝謝', p: 'xie4 xie5', es: 'gracias, muchas', lesson: '1', audioFile: 'a.mp3' });
    expect(rows[1]).toMatchObject({ h: '老師', p: 'lao3 shi1', lesson: '2' });
    expect(rows[0].problem).toBeUndefined();
  });
  it('acepta punto y coma (Excel en español)', () => {
    expect(parseCsv('a;b;c\n1;2;3')).toEqual([['a', 'b', 'c'], ['1', '2', '3']]);
  });
  it('avisa si no entiende el pinyin', () => {
    const rows = csvToVocab('你好,xyz,hola,1,');
    expect(rows[0].problem).toContain('No pude leer');
  });
  it('normaliza pinyin con marcas, números y ü', () => {
    expect(normalizePinyin('nǚ ér')).toBe('nv3 er2');
    expect(normalizePinyin('lv3xing2')).toBe('lv3 xing2');
    expect(normalizePinyin('Xièxie')).toBe('xie4 xie5');
  });
});

import { isTaiwanVoice } from '../src/lib/tutor';
describe('Voces de Taiwán', () => {
  const v = (lang: string) => ({ lang }) as SpeechSynthesisVoice;
  it('reconoce las formas de Android, iPhone y Windows', () => {
    for (const l of ['zh-TW', 'zh_TW', 'cmn-TW', 'cmn-Hant-TW', 'zh-Hant-TW']) expect(isTaiwanVoice(v(l)), l).toBe(true);
    for (const l of ['zh-CN', 'cmn-Hans-CN', 'zh-HK', 'yue-HK', 'en-US']) expect(isTaiwanVoice(v(l)), l).toBe(false);
  });
});
