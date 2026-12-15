import { kvGet, kvSet } from './db';

/**
 * Parte H: conversación con un tutor (Claude Sonnet 5.5) a través del servidor propio.
 * La clave de Claude vive en el servidor; aquí solo se guarda la dirección del
 * servidor y el código de acceso.
 */

export interface TutorSettings {
  url: string; // p. ej. https://oido-tutor.tu-cuenta.workers.dev
  code: string;
  voiceOn: boolean;
  voiceName: string; // nombre de la voz del navegador elegida ('' = automática)
  rate: number;
  /** true: el tutor te para en cada error y te pide repetir. */
  strict: boolean;
}

export const DEFAULT_TUTOR: TutorSettings = { url: '', code: '', voiceOn: true, voiceName: '', rate: 0.9, strict: true };

export async function loadTutorSettings(): Promise<TutorSettings> {
  return { ...DEFAULT_TUTOR, ...(await kvGet<Partial<TutorSettings>>('tutor', {})) };
}

export async function saveTutorSettings(s: TutorSettings): Promise<void> {
  await kvSet('tutor', s);
}

export interface TurnData {
  heard: string;
  correction: { needed: boolean; better_hanzi: string; better_pinyin: string; note_es: string };
  /** true: el tutor pide que repitas la frase corregida antes de seguir */
  retry?: boolean;
  /** sílabas que parecen mal pronunciadas: esperada, la que se oyó (pinyin con marca) y qué parte */
  pron?: { expected: string; heard: string; part: 'inicial' | 'final' | 'tono' | 'varias' }[];
  reply: { hanzi: string; pinyin: string; es: string };
  new_words: { hanzi: string; pinyin: string; es: string }[];
  note_es: string;
}

export interface SummaryData {
  summary_es: string;
  errors: { said: string; better_hanzi: string; better_pinyin: string; note_es: string }[];
  new_words: { hanzi: string; pinyin: string; es: string }[];
}

export type ApiMessage = { role: 'user'; content: string } | { role: 'assistant'; content: unknown[] };

export interface Setup {
  scenario: string;
  vocab: string[];
  mode?: 'strict' | 'gentle';
}

interface ApiOk<T> {
  ok: true;
  data: T;
  assistant_content?: unknown[];
  cost_usd: number;
  spent?: { day: number; month: number } | null;
}

export class TutorError extends Error {}

async function call<T>(s: TutorSettings, path: string, body?: unknown): Promise<ApiOk<T>> {
  if (!s.url || !s.code) throw new TutorError('Falta configurar el servidor del tutor.');
  let res: Response;
  try {
    res = await fetch(s.url.replace(/\/+$/, '') + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Access-Code': s.code },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new TutorError('No hay conexión con el servidor del tutor. ¿Tienes internet?');
  }
  let j: { ok?: boolean; error?: string } & Partial<ApiOk<T>>;
  try {
    j = await res.json();
  } catch {
    throw new TutorError(`El servidor respondió algo inesperado (${res.status}).`);
  }
  if (!j.ok) throw new TutorError(j.error ?? `Error del servidor (${res.status}).`);
  return j as ApiOk<T>;
}

export function checkServer(s: TutorSettings) {
  return call<never>(s, '/health') as unknown as Promise<{ ok: true; model: string; limits: { daily: number; monthly: number }; spent: { day: number; month: number } | null }>;
}

export function sendTurn(s: TutorSettings, setup: Setup, messages: ApiMessage[]) {
  return call<TurnData>(s, '/chat', { setup, messages });
}

export function requestSummary(s: TutorSettings, setup: Setup, messages: ApiMessage[]) {
  return call<SummaryData>(s, '/summary', { setup, messages });
}

// ---------------------------------------------------------------------------
// Voz del navegador. SOLO se usa en la conversación (nunca en los ejercicios).

export function isTaiwanVoice(v: SpeechSynthesisVoice): boolean {
  // Android y otros sistemas usan formas distintas: zh-TW, zh_TW, cmn-TW, cmn-Hant-TW, zh-Hant-TW…
  const l = v.lang.replace(/_/g, '-').toLowerCase();
  return /^(zh|cmn)(-hant)?-tw$/.test(l) || l === 'cmn-hant';
}

/** Avisa cuando el navegador termina de cargar sus voces (en Android tarda unos segundos). */
export function onVoicesChanged(cb: () => void): () => void {
  if (typeof speechSynthesis === 'undefined') return () => undefined;
  speechSynthesis.addEventListener?.('voiceschanged', cb);
  const timers = [300, 1000, 2500, 5000].map((ms) => setTimeout(cb, ms));
  // En algunos Android la lista solo se llena después de pedirla una vez.
  speechSynthesis.getVoices();
  return () => {
    speechSynthesis.removeEventListener?.('voiceschanged', cb);
    timers.forEach(clearTimeout);
  };
}

export function chineseVoices(): SpeechSynthesisVoice[] {
  if (typeof speechSynthesis === 'undefined') return [];
  return speechSynthesis
    .getVoices()
    .filter((v) => /^(zh|cmn)/i.test(v.lang))
    .sort((a, b) => Number(isTaiwanVoice(b)) - Number(isTaiwanVoice(a)));
}

export function pickVoice(name: string): SpeechSynthesisVoice | null {
  const vs = chineseVoices();
  return vs.find((v) => v.name === name) ?? vs.find(isTaiwanVoice) ?? null;
}

export function speak(text: string, s: TutorSettings, rate = s.rate): Promise<void> {
  return new Promise((resolve) => {
    if (typeof speechSynthesis === 'undefined' || !s.voiceOn) return resolve();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = pickVoice(s.voiceName);
    if (v) u.voice = v;
    u.lang = v?.lang ?? 'zh-TW';
    u.rate = rate;
    u.onend = () => resolve();
    u.onerror = () => resolve();
    speechSynthesis.speak(u);
  });
}

// Reconocimiento de voz del navegador (Chrome lo envía a Google; Safari, a Apple).
type Rec = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

export function speechRecognitionAvailable(): boolean {
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

/** Escucha una frase en mandarín de Taiwán. onPartial recibe el texto mientras hablas. */
export function listenOnce(onPartial: (t: string) => void): { done: Promise<string>; stop: () => void } {
  const w = window as unknown as Record<string, new () => Rec>;
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  const rec = new Ctor();
  rec.lang = 'zh-TW';
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  let finalText = '';
  const done = new Promise<string>((resolve, reject) => {
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else interim += r[0].transcript;
      }
      onPartial(finalText + interim);
    };
    rec.onerror = (e) => {
      const msg: Record<string, string> = {
        'not-allowed': 'No hay permiso para el micrófono.',
        'no-speech': 'No te escuché. Prueba otra vez.',
        network: 'El reconocimiento de voz necesita internet.',
        'language-not-supported': 'Este navegador no reconoce mandarín de Taiwán. Escribe tu respuesta.',
      };
      reject(new TutorError(msg[e.error] ?? 'No se pudo reconocer la voz.'));
    };
    rec.onend = () => resolve(finalText.trim());
  });
  rec.start();
  return { done, stop: () => rec.stop() };
}
