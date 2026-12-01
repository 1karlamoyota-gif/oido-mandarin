import { parseSyllable, splitPinyin, toNumbered } from './pinyin';

/** Lee un CSV sencillo (coma, punto y coma o tabulador; comillas dobles). */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, '');
  const firstLine = clean.split(/\r?\n/)[0] ?? '';
  const delim = firstLine.includes('\t') ? '\t' : firstLine.split(';').length > firstLine.split(',').length ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') inQuotes = true;
    else if (ch === delim) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((f) => f.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== '')) rows.push(row);
  return rows.map((r) => r.map((f) => f.trim()));
}

export interface CsvVocabRow {
  h: string;
  pRaw: string;
  p: string; // con números ('' si no se pudo leer)
  es: string;
  lesson: string;
  audioFile: string;
  problem?: string;
}

/** Convierte pinyin con marcas o números a "xie4 xie5". '' si no se puede. */
export function normalizePinyin(raw: string): string {
  const parts = splitPinyin(raw);
  if (!parts || parts.length === 0) return '';
  const out: string[] = [];
  for (const p of parts) {
    const s = parseSyllable(p);
    if (!s) return '';
    out.push(toNumbered(s));
  }
  return out.join(' ');
}

const HEADER_WORDS = ['caracteres', 'carácter', 'hanzi', 'pinyin', 'español', 'espanol', 'lección', 'leccion', 'audio'];

/** Columnas: caracteres, pinyin, español, lección, archivo de audio. */
export function csvToVocab(text: string): CsvVocabRow[] {
  const rows = parseCsv(text);
  if (rows.length && rows[0].some((c) => HEADER_WORDS.includes(c.toLowerCase()))) rows.shift();
  return rows.map((r) => {
    const [h = '', pRaw = '', es = '', lesson = '', audioFile = ''] = r;
    const p = normalizePinyin(pRaw);
    const row: CsvVocabRow = { h, pRaw, p, es, lesson, audioFile };
    if (!h) row.problem = 'Falta la columna de caracteres.';
    else if (!p) row.problem = `No pude leer el pinyin "${pRaw}".`;
    else if (p.split(' ').length !== [...h.replace(/[\s，,。？?！!]/g, '')].length)
      row.problem = 'El número de sílabas no coincide con el de caracteres (se guarda igual).';
    return row;
  });
}

export const CSV_TEMPLATE =
  'caracteres,pinyin,español,lección,archivo de audio\n' +
  '你好,nǐ hǎo,hola,1,L1-01.mp3\n' +
  '謝謝,xièxie,gracias,1,\n' +
  '老師,lǎoshī,profesor,1,L1-03.mp3\n';
