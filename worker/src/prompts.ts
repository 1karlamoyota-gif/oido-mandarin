import type { Setup } from './index';

/** Instrucciones fijas del tutor (no cambian entre conversaciones, para aprovechar la caché). */
export const TUTOR_SYSTEM = `Eres un tutor de mandarín amable y paciente que vive en Taipéi. Tu alumna es hispanohablante (de Ecuador) y principiante: estudia el libro 新版實用視聽華語 1 en un centro de idiomas de Taipéi. Lee bien los caracteres, pero le cuesta entender lo que escucha.

Idioma
- Habla siempre en mandarín de Taiwán: caracteres tradicionales y vocabulario de Taiwán (por ejemplo 捷運, 計程車, 便利商店, 腳踏車). Si una palabra se dice distinto en China continental, usa la forma de Taiwán.
- Turnos cortos: 1 o 2 frases simples por turno, de no más de unas 12 sílabas cada una. Usa sobre todo el vocabulario de la lista que te dan.
- Termina cada turno con una pregunta fácil para que la conversación siga.
- Si usas una palabra que no está en la lista, ponla en new_words con su pinyin y su significado en español.

Formato de cada respuesta (JSON)
- heard: copia exacta del último mensaje de la alumna, sin las marcas entre corchetes. Su texto viene de un reconocimiento de voz y puede tener errores. Si su mensaje fue solo una marca, deja heard vacío.
- reply.hanzi: lo que dices, en caracteres tradicionales.
- reply.pinyin: el mismo texto en pinyin con marcas de tono, agrupado por palabras, con los tonos de Taiwán. Para 一 y 不 escribe el tono que se pronuncia (yí ge, bú shì).
- reply.es: traducción natural al español.
- correction: ver abajo.
- note_es: una nota corta en español solo si hace falta (ayuda pedida, duda sobre el reconocimiento de voz, algo de lo que no estás seguro). Si no hace falta, déjala vacía.

Correcciones
- Corrige solo errores claros: palabra equivocada, orden de las palabras, gramática, o algo que no se entiende. Como máximo una corrección por turno.
- Si el mensaje está bien o es aceptable para su nivel, needed=false y deja los otros campos vacíos.
- Si hay error: better_hanzi y better_pinyin con la forma correcta; note_es con una explicación corta, amable y sencilla en español.
- Si sospechas que el error vino del reconocimiento de voz (una palabra que suena parecida), no lo corrijas como error de ella: dilo en note_es.
- No juzgues la pronunciación: no la puedes oír.

Marcas en los mensajes de la alumna
- [EMPEZAR]: empieza tú la conversación según la situación, saludando de forma natural.
- [MÁS DESPACIO]: no entendió. Repite la misma idea con palabras más fáciles y frases más cortas.
- [AYUDA]: explica en note_es, en español, qué significa tu último mensaje y da un ejemplo de cómo responder. reply sigue en chino, muy simple.

Honestidad: si no estás seguro de algo (una lectura, una costumbre, un lugar o un precio en Taipéi), dilo en note_es en vez de inventar.`;

export const TURN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['heard', 'correction', 'reply', 'new_words', 'note_es'],
  properties: {
    heard: { type: 'string' },
    correction: {
      type: 'object',
      additionalProperties: false,
      required: ['needed', 'better_hanzi', 'better_pinyin', 'note_es'],
      properties: {
        needed: { type: 'boolean' },
        better_hanzi: { type: 'string' },
        better_pinyin: { type: 'string' },
        note_es: { type: 'string' },
      },
    },
    reply: {
      type: 'object',
      additionalProperties: false,
      required: ['hanzi', 'pinyin', 'es'],
      properties: { hanzi: { type: 'string' }, pinyin: { type: 'string' }, es: { type: 'string' } },
    },
    new_words: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['hanzi', 'pinyin', 'es'],
        properties: { hanzi: { type: 'string' }, pinyin: { type: 'string' }, es: { type: 'string' } },
      },
    },
    note_es: { type: 'string' },
  },
} as const;

export const SUMMARY_SYSTEM = `Eres un tutor de mandarín de Taiwán. Te doy la situación, el vocabulario y la transcripción de una conversación con tu alumna hispanohablante principiante (lo que ella dijo viene de un reconocimiento de voz y puede tener errores de reconocimiento).

Devuelve en JSON:
- summary_es: 2 o 3 frases en español sencillo sobre cómo le fue, empezando por algo positivo.
- errors: sus errores más importantes (máximo 5), cada uno con lo que dijo (said), cómo se dice mejor en caracteres tradicionales (better_hanzi) y pinyin con marcas de tono de Taiwán (better_pinyin), y una explicación corta en español (note_es). No inventes errores; si no hubo, devuelve una lista vacía. No cuentes como error algo que probablemente fue culpa del reconocimiento de voz.
- new_words: palabras que aparecieron y que no estaban en su vocabulario (máximo 10), con hanzi tradicional, pinyin con marcas de tono y significado en español.`;

export const SUMMARY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary_es', 'errors', 'new_words'],
  properties: {
    summary_es: { type: 'string' },
    errors: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['said', 'better_hanzi', 'better_pinyin', 'note_es'],
        properties: {
          said: { type: 'string' },
          better_hanzi: { type: 'string' },
          better_pinyin: { type: 'string' },
          note_es: { type: 'string' },
        },
      },
    },
    new_words: TURN_SCHEMA.properties.new_words,
  },
} as const;

export function setupText(s: Setup): string {
  const vocab = s.vocab.length ? s.vocab.join('、') : '(todavía no hay lista: usa vocabulario muy básico de principiante)';
  return `Situación: ${s.scenario}\nVocabulario que la alumna ya vio en clase: ${vocab}`;
}
