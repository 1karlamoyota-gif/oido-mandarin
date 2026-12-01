import type { Tone } from './pinyin';

/** Contorno en la escala de 5 niveles (Chao), como la usa la profesora. */
export const TONE_CONTOUR: Record<Tone, number[]> = {
  1: [5, 5],
  2: [3, 5],
  3: [2, 1, 4],
  4: [5, 1],
  5: [3],
};

export const TONE_DIGITS: Record<Tone, string> = { 1: '55', 2: '35', 3: '214', 4: '51', 5: '—' };

export const TONE_SHORT: Record<Tone, string> = { 1: '1', 2: '2', 3: '3', 4: '4', 5: 'N' };

export const TONE_LABEL: Record<Tone, string> = {
  1: 'Primer tono',
  2: 'Segundo tono',
  3: 'Tercer tono',
  4: 'Cuarto tono',
  5: 'Tono neutro',
};

export const TONE_HINT: Record<Tone, string> = {
  1: 'Alto y plano, sin bajar (55). Como cantar una nota larga.',
  2: 'Sube, de medio a alto (35). Como cuando preguntas "¿sí?".',
  3: 'Baja hasta lo más grave y luego sube (214). En medio de una frase casi solo baja (21).',
  4: 'Cae fuerte, de arriba abajo (51). Como cuando dices "¡no!" con firmeza.',
  5: 'Corto y suave, sin dibujo propio. Su altura depende de la sílaba anterior.',
};
