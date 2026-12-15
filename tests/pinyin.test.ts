import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import {
  addToneMark,
  decompose,
  fromZhuyin,
  gradeDictation,
  nonExistentCandidates,
  numberedToMarked,
  parseSyllable,
  readToneToken,
  spell,
  spellWithRules,
  splitPinyin,
  spokenTones,
  SYLLABLE_SET,
  SYLLABLES,
  toMarked,
  toNumbered,
  toZhuyin,
  toneMarkIndex,
  type ExpectedSyl,
  type Final,
  type Initial,
} from '../src/lib/pinyin';

const syl = (s: string) => {
  const r = parseSyllable(s);
  if (!r) throw new Error('no se pudo leer ' + s);
  return r;
};

describe('C. Reglas de y (sin inicial)', () => {
  const cases: [Final, string][] = [
    ['i', 'yi'], ['ia', 'ya'], ['ie', 'ye'], ['iao', 'yao'], ['iou', 'you'], ['ian', 'yan'],
    ['iang', 'yang'], ['in', 'yin'], ['ing', 'ying'], ['iong', 'yong'],
  ];
  it.each(cases)('%s → %s', (f, w) => expect(spell('', f)).toBe(w));
});

describe('C. Reglas de w (sin inicial)', () => {
  const cases: [Final, string][] = [
    ['u', 'wu'], ['ua', 'wa'], ['uo', 'wo'], ['uai', 'wai'], ['uei', 'wei'], ['uan', 'wan'],
    ['uang', 'wang'], ['uen', 'wen'], ['ueng', 'weng'],
  ];
  it.each(cases)('%s → %s', (f, w) => expect(spell('', f)).toBe(w));
});

describe('C. Reglas de yu (sin inicial)', () => {
  const cases: [Final, string][] = [['ü', 'yu'], ['üe', 'yue'], ['üan', 'yuan'], ['ün', 'yun']];
  it.each(cases)('%s → %s', (f, w) => expect(spell('', f)).toBe(w));
});

describe('C. Formas cortas iu, ui, un', () => {
  const cases: [Initial, Final, string][] = [
    ['x', 'iou', 'xiu'], ['j', 'iou', 'jiu'], ['l', 'iou', 'liu'],
    ['g', 'uei', 'gui'], ['d', 'uei', 'dui'], ['sh', 'uei', 'shui'],
    ['l', 'uen', 'lun'], ['c', 'uen', 'cun'], ['zh', 'uen', 'zhun'],
  ];
  it.each(cases)('%s + %s → %s', (i, f, w) => expect(spell(i, f)).toBe(w));
  it('dice qué regla usó', () => {
    expect(spellWithRules('x', 'iou').rules).toContain('short-iu');
    expect(spellWithRules('g', 'uei').rules).toContain('short-ui');
    expect(spellWithRules('l', 'uen').rules).toContain('short-un');
  });
});

describe('C. ü sin puntos después de j, q, x (y en yu)', () => {
  const cases: [Initial, Final, string][] = [
    ['j', 'ü', 'ju'], ['q', 'üe', 'que'], ['x', 'üan', 'xuan'], ['j', 'ün', 'jun'],
    ['l', 'ü', 'lü'], ['n', 'ü', 'nü'], ['l', 'üe', 'lüe'], ['n', 'üe', 'nüe'],
  ];
  it.each(cases)('%s + %s → %s', (i, f, w) => expect(spell(i, f)).toBe(w));
  it('ju se entiende como j + ü, y jü está mal escrito', () => {
    expect(decompose('ju')).toMatchObject({ initial: 'j', final: 'ü', spelledCorrectly: true });
    expect(decompose('jü')).toMatchObject({ initial: 'j', final: 'ü', spelledCorrectly: false, canonical: 'ju' });
    expect(decompose('yu')).toMatchObject({ initial: '', final: 'ü', spelledCorrectly: true });
    expect(decompose('lu')).toMatchObject({ initial: 'l', final: 'u' });
    expect(decompose('lv')).toMatchObject({ initial: 'l', final: 'ü' });
  });
});

describe('C. j, q, x solo con i y ü', () => {
  it('ja, qo, xe, jang no existen', () => {
    for (const s of ['ja', 'qo', 'xe', 'jang', 'qong', 'xai']) expect(SYLLABLE_SET.has(s)).toBe(false);
  });
  it('ji, qu, xue, juan existen', () => {
    for (const s of ['ji', 'qu', 'xue', 'juan', 'qiong', 'xiu']) expect(SYLLABLE_SET.has(s)).toBe(true);
  });
  it('el generador de sílabas inexistentes nunca da una sílaba real', () => {
    const c = nonExistentCandidates();
    expect(c.length).toBeGreaterThan(50);
    for (const { syl: s } of c) expect(SYLLABLE_SET.has(s)).toBe(false);
    expect(c.find((x) => x.syl === 'ja')?.reason).toBe('jqx-only-i-u');
    expect(c.find((x) => x.syl === 'gi')?.reason).toBe('gkh-no-i-u');
    expect(c.find((x) => x.syl === 'buo')?.reason).toBe('bpmf-o');
  });
});

describe('C. Dónde va la marca del tono', () => {
  const cases: [string, number, string][] = [
    ['xiu', 1, 'xiū'], ['gui', 4, 'guì'], ['liu', 2, 'liú'], ['dui', 4, 'duì'],
    ['hao', 3, 'hǎo'], ['xia', 4, 'xià'], ['guai', 4, 'guài'], ['yuan', 2, 'yuán'],
    ['zhou', 1, 'zhōu'], ['duo', 1, 'duō'], ['xie', 4, 'xiè'], ['wei', 4, 'wèi'], ['lüe', 4, 'lüè'],
    ['lü', 4, 'lǜ'], ['nü', 3, 'nǚ'], ['ju', 2, 'jú'], ['ying', 1, 'yīng'], ['er', 2, 'ér'],
    ['shi', 4, 'shì'], ['xiong', 2, 'xióng'], ['ma', 5, 'ma'],
  ];
  it.each(cases)('%s + %i → %s', (w, t, out) => expect(addToneMark(w, t as 1)).toBe(out));
  it('primero a; luego o/e; en iu y ui la segunda vocal', () => {
    expect(toneMarkIndex('liao')).toBe(2);
    expect(toneMarkIndex('liu')).toBe(2);
    expect(toneMarkIndex('hui')).toBe(2);
    expect(toneMarkIndex('jie')).toBe(2);
  });
  it('número → marca', () => {
    expect(numberedToMarked('xiu1')).toBe('xiū');
    expect(numberedToMarked('lv4')).toBe('lǜ');
    expect(numberedToMarked('nu:3')).toBe('nǚ');
    expect(numberedToMarked('xie4 xie5')).toBe('xiè xie');
    expect(numberedToMarked('ma0')).toBe('ma');
  });
  it('marca → tono', () => {
    expect(readToneToken('xiū')).toMatchObject({ letters: 'xiu', tone: 1, via: 'mark' });
    expect(readToneToken('lǜ')).toMatchObject({ letters: 'lü', tone: 4 });
    expect(readToneToken('nǚ')).toMatchObject({ letters: 'nü', tone: 3 });
    expect(readToneToken('ma')).toMatchObject({ letters: 'ma', tone: null, via: 'none' });
    // ǎ escrito como a + caron combinante
    expect(readToneToken('hǎo')).toMatchObject({ letters: 'hao', tone: 3 });
  });
});

describe('Inventario de sílabas', () => {
  it('tiene unas 400 sílabas', () => {
    expect(SYLLABLES.length).toBeGreaterThan(395);
    expect(SYLLABLES.length).toBeLessThan(420);
    expect(new Set(SYLLABLES).size).toBe(SYLLABLES.length);
  });
  it('cada sílaba se puede descomponer y volver a escribir igual', () => {
    for (const s of SYLLABLES) {
      const d = decompose(s);
      expect(d, s).not.toBeNull();
      expect(d!.canonical, s).toBe(s);
      expect(spell(d!.initial, d!.final), s).toBe(s);
    }
  });
  const audioList = 'public/audio/cw/_list.txt';
  it.skipIf(!existsSync(audioList))('coincide con las sílabas grabadas de audio-cmn (salvo sílabas raras)', () => {
    const rec = new Set(
      readFileSync(audioList, 'utf8').trim().split('\n').map((l) => l.replace(/[0-9]$/, '').replace(/v/g, 'ü')),
    );
    const missing = [...SYLLABLES].filter((s) => !rec.has(s));
    expect(missing.sort()).toEqual(['yo', 'ê'].sort());
  });
});

describe('Zhuyin', () => {
  const cases: [string, string][] = [
    ['ma1', 'ㄇㄚ'], ['ma2', 'ㄇㄚˊ'], ['ma3', 'ㄇㄚˇ'], ['ma4', 'ㄇㄚˋ'], ['ma5', '˙ㄇㄚ'],
    ['xiu1', 'ㄒㄧㄡ'], ['gui4', 'ㄍㄨㄟˋ'], ['lun2', 'ㄌㄨㄣˊ'], ['ju2', 'ㄐㄩˊ'], ['lv4', 'ㄌㄩˋ'],
    ['xue2', 'ㄒㄩㄝˊ'], ['yuan2', 'ㄩㄢˊ'], ['yun2', 'ㄩㄣˊ'], ['yong3', 'ㄩㄥˇ'], ['xiong2', 'ㄒㄩㄥˊ'],
    ['zhi1', 'ㄓ'], ['chi1', 'ㄔ'], ['shi4', 'ㄕˋ'], ['ri4', 'ㄖˋ'], ['zi4', 'ㄗˋ'], ['ci2', 'ㄘˊ'], ['si1', 'ㄙ'],
    ['zhong1', 'ㄓㄨㄥ'], ['weng1', 'ㄨㄥ'], ['wo3', 'ㄨㄛˇ'], ['bo1', 'ㄅㄛ'], ['er2', 'ㄦˊ'],
    ['yi1', 'ㄧ'], ['wu3', 'ㄨˇ'], ['yu2', 'ㄩˊ'], ['ye3', 'ㄧㄝˇ'], ['you3', 'ㄧㄡˇ'], ['wen4', 'ㄨㄣˋ'],
    ['xie4', 'ㄒㄧㄝˋ'], ['jiang1', 'ㄐㄧㄤ'], ['nü3', 'ㄋㄩˇ'], ['lüe4', 'ㄌㄩㄝˋ'],
  ];
  it.each(cases)('%s → %s', (p, z) => expect(toZhuyin(syl(p))).toBe(z));
  it.each(cases)('%s ← %s (ida y vuelta)', (p, z) => {
    const back = fromZhuyin(z);
    expect(back).not.toBeNull();
    expect(toNumbered(back!)).toBe(toNumbered(syl(p)));
  });
  it('todas las sílabas del inventario van y vuelven por zhuyin', () => {
    for (const s of SYLLABLES) {
      for (const t of [1, 2, 3, 4, 5] as const) {
        const d = decompose(s)!;
        const z = toZhuyin({ initial: d.initial, final: d.final, tone: t });
        const back = fromZhuyin(z);
        expect(back, `${s}${t} ${z}`).not.toBeNull();
        expect(spell(back!.initial, back!.final) + back!.tone).toBe(s + t);
      }
    }
  });
});

describe('Leer y separar pinyin', () => {
  it('lee con número y con marca', () => {
    expect(toMarked(syl('xiu1'))).toBe('xiū');
    expect(toMarked(syl('lǜ'))).toBe('lǜ');
    expect(toNumbered(syl('lǜ'))).toBe('lv4');
    expect(parseSyllable('ja1')).toBeNull();
  });
  it('separa palabras', () => {
    expect(splitPinyin('xie4xie5')).toEqual(['xie4', 'xie5']);
    expect(splitPinyin('xie4 xie')).toEqual(['xie4', 'xie']);
    expect(splitPinyin('xièxie')).toEqual(['xiè', 'xie']);
    expect(splitPinyin("xī'ān")).toEqual(['xī', 'ān']);
    expect(splitPinyin('nǐhǎo')).toEqual(['nǐ', 'hǎo']);
    expect(splitPinyin('lao3shi1')).toEqual(['lao3', 'shi1']);
    expect(splitPinyin('xian', 2)).toEqual(['xi', 'an']);
    expect(splitPinyin('xian')).toEqual(['xian']);
  });
});

describe('D. Corrección del dictado por partes', () => {
  const exp = (s: string): ExpectedSyl[] => s.split(' ').map((x) => syl(x));
  it('todo bien con números o con marcas', () => {
    expect(gradeDictation('xiu1', exp('xiu1')).ok).toBe(true);
    expect(gradeDictation('xiū', exp('xiu1')).ok).toBe(true);
    expect(gradeDictation('xie4xie5', exp('xie4 xie5')).ok).toBe(true);
    expect(gradeDictation('xie4 xie', exp('xie4 xie5')).ok).toBe(true);
    expect(gradeDictation('xièxie', exp('xie4 xie5')).ok).toBe(true);
    expect(gradeDictation('lv4', exp('lv4')).ok).toBe(true);
    expect(gradeDictation('lü4', exp('lv4')).ok).toBe(true);
  });
  it('detecta inicial mal (con aire / sin aire)', () => {
    const g = gradeDictation('pa1', exp('ba1'));
    expect(g.ok).toBe(false);
    expect(g.syllables[0]).toMatchObject({ initial: 'wrong', final: 'ok', tone: 'ok' });
    expect(g.counts.initial).toBe(1);
  });
  it('detecta final mal (n / ng)', () => {
    const g = gradeDictation('ying1', exp('yin1'));
    expect(g.syllables[0]).toMatchObject({ initial: 'ok', final: 'wrong', tone: 'ok' });
  });
  it('detecta tono mal', () => {
    const g = gradeDictation('ma3', exp('ma2'));
    expect(g.syllables[0]).toMatchObject({ initial: 'ok', final: 'ok', tone: 'wrong' });
    expect(g.syllables[0].notes.join(' ')).toContain('tercer tono');
  });
  it('detecta j/q/x vs zh/ch/sh', () => {
    const g = gradeDictation('zhi4', exp('ji4'));
    expect(g.syllables[0]).toMatchObject({ initial: 'wrong', final: 'ok' });
  });
  it('sonido bien pero mal escrito (jü, xiou, i)', () => {
    let g = gradeDictation('jü2', exp('ju2'));
    expect(g.ok).toBe(false);
    expect(g.syllables[0]).toMatchObject({ initial: 'ok', final: 'ok', tone: 'ok' });
    expect(g.syllables[0].spellingNote).toContain('ju');
    g = gradeDictation('xiou1', exp('xiu1'));
    expect(g.syllables[0].spellingNote).toContain('xiu');
    g = gradeDictation('i1', exp('yi1'));
    expect(g.syllables[0].spellingNote).toContain('yi');
  });
  it('falta el tono cuando se escribe con números', () => {
    const g = gradeDictation('lao3 shi', exp('lao3 shi1'));
    expect(g.syllables[1].tone).toBe('missing');
  });
  it('sin marca = tono neutro cuando se escribe con marcas', () => {
    const g = gradeDictation('māma', exp('ma1 ma5'));
    expect(g.ok).toBe(true);
  });
  it('acepta el tono pronunciado en cambios de tono', () => {
    const e = exp('bu4 yao4');
    e[0].altTones = [2];
    const g = gradeDictation('bu2 yao4', e);
    expect(g.ok).toBe(true);
    expect(g.syllables[0].notes.join(' ')).toContain('se pronuncia');
  });
  it('sílaba que no existe', () => {
    const g = gradeDictation('ja1', exp('jia1'));
    expect(g.ok).toBe(false);
    expect(g.syllables[0].notes[0]).toContain('no es una sílaba');
  });
  it('falta una sílaba', () => {
    const g = gradeDictation('lao3', exp('lao3 shi1'));
    expect(g.syllables[1].initial).toBe('missing');
    expect(g.ok).toBe(false);
  });
});

describe('Cambios de tono básicos', () => {
  it('3 + 3 → 2 + 3', () => expect(spokenTones('可以', [3, 3])).toEqual({ tones: [2, 3], kind: '33' }));
  it('不 + 4 → 2 + 4', () => expect(spokenTones('不要', [4, 4])).toEqual({ tones: [2, 4], kind: 'bu' }));
  it('不 + 1/2/3 no cambia', () => {
    expect(spokenTones('不同', [4, 2])).toBeNull();
    expect(spokenTones('不久', [4, 3])).toBeNull();
  });
  it('一 + 4 → yí; 一 + 1/2/3 → yì', () => {
    expect(spokenTones('一定', [1, 4])).toEqual({ tones: [2, 4], kind: 'yi' });
    expect(spokenTones('一起', [1, 3])).toEqual({ tones: [4, 3], kind: 'yi' });
    expect(spokenTones('一直', [1, 2])).toEqual({ tones: [4, 2], kind: 'yi' });
    expect(spokenTones('一般', [1, 1])).toEqual({ tones: [4, 1], kind: 'yi' });
  });
  it('otras palabras no cambian', () => expect(spokenTones('老師', [3, 1])).toBeNull());
});

describe('D. Separación ambigua', () => {
  const exp = (s: string): ExpectedSyl[] => s.split(' ').map((x) => syl(x));
  it('"xian" para xi an se separa bien', () => {
    expect(gradeDictation('xīān', exp('xi1 an1')).ok).toBe(true);
    expect(gradeDictation('xian', exp('xi1 an1')).syllables[0].initial).toBe('ok');
  });
  it('"lao" para lao shi no se corta en la o', () => {
    const g = gradeDictation('lǎo', exp('lao3 shi1'));
    expect(g.syllables[0]).toMatchObject({ initial: 'ok', final: 'ok', tone: 'ok' });
    expect(g.syllables[1].initial).toBe('missing');
  });
});

describe('D. Mensajes de la final', () => {
  it('muestra la forma escrita y la completa', () => {
    const g = gradeDictation('sha3', [syl('shui3')]);
    expect(g.syllables[0].notes.join(' ')).toContain('era ui (forma completa: uei)');
  });
});

describe('Grabaciones usadas en los ejercicios', () => {
  it('no hay sílabas sueltas con tono neutro ni grabaciones cortadas', async () => {
    const { CW_SYLLABLES, CUT_CW_FILES } = await import('../src/lib/content');
    expect(CW_SYLLABLES.length).toBeGreaterThan(1500);
    for (const x of CW_SYLLABLES) {
      expect(x.syl.tone, x.name).not.toBe(5);
      expect(CUT_CW_FILES.has(x.name), x.name).toBe(false);
    }
  });
});

describe('Consejos de pronunciación', () => {
  it('zh esperado, j oído: explica las dos lenguas y la i especial', async () => {
    const { soundTips } = await import('../src/lib/articulation');
    const t = soundTips(syl('zhi1'), syl('ji1'));
    const txt = JSON.stringify(t);
    expect(t[0].title).toContain('se dice "zh"');
    expect(txt).toContain('se curva');
    expect(txt).toContain('Labios estirados');
  });
  it('b esperado, p oído: consejo del soplo de aire', async () => {
    const { soundTips } = await import('../src/lib/articulation');
    expect(JSON.stringify(soundTips(syl('ba1'), syl('pa1')))).toContain('papel');
  });
  it('tono distinto: dibuja los tonos', async () => {
    const { soundTips } = await import('../src/lib/articulation');
    const t = soundTips(syl('mai3'), syl('mai4'));
    expect(t).toHaveLength(1);
    expect(t[0].showTones).toBe(true);
    expect(t[0].title).toContain('tercer tono');
  });
  it('n / ng: consejo de la final', async () => {
    const { soundTips } = await import('../src/lib/articulation');
    expect(JSON.stringify(soundTips(syl('yin1'), syl('ying1')))).toContain('-ng');
  });
});
