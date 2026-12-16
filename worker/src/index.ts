/**
 * Servidor pequeño del tutor de conversación (parte H), para Cloudflare Workers.
 *
 * - Guarda la clave de la API de Claude como SECRETO del servidor: nunca llega al celular.
 * - Solo responde si el celular manda el código de acceso correcto (X-Access-Code).
 * - Solo acepta llamadas desde la dirección de la app (CORS).
 * - Límite de gasto diario y mensual (si se conecta el almacenamiento KV "USAGE").
 *
 * Variables (Configuración → Variables y secretos del Worker):
 *   ANTHROPIC_API_KEY  (secreto)  clave de la API de Claude
 *   ACCESS_CODE        (secreto)  código que también escribes en la app
 *   ALLOWED_ORIGIN     (texto)    p. ej. https://1karlamoyota-gif.github.io
 *   MONTHLY_LIMIT_USD  (texto)    p. ej. 8
 *   DAILY_LIMIT_USD    (texto)    p. ej. 0.6
 */
import Anthropic from '@anthropic-ai/sdk';
import { SUMMARY_SCHEMA, SUMMARY_SYSTEM, TURN_SCHEMA, TUTOR_SYSTEM, setupText } from './prompts';

export const MODEL = 'claude-sonnet-5-5';

export interface KV {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
}

export interface Env {
  ANTHROPIC_API_KEY: string;
  ACCESS_CODE: string;
  ALLOWED_ORIGIN?: string;
  MONTHLY_LIMIT_USD?: string;
  DAILY_LIMIT_USD?: string;
  USAGE?: KV;
}

export interface Setup {
  scenario: string;
  vocab: string[];
  /** 'strict' (por defecto): para en cada error y pide repetir. 'gentle': corrige sin parar la conversación. */
  mode?: 'strict' | 'gentle';
}

type ClientMessage = { role: 'user'; content: string } | { role: 'assistant'; content: unknown[] };

/** Lo único que el servidor necesita de la API: crear un mensaje (se puede simular en las pruebas). */
export type CreateFn = (params: Anthropic.Beta.Messages.MessageCreateParamsNonStreaming) => Promise<Anthropic.Beta.Messages.BetaMessage>;

// Precios por millón de tokens (USD). Si responde otro modelo (respaldo), se usa el precio más alto conocido.
const PRICES: Record<string, { in: number; out: number; cacheRead: number; cacheWrite: number }> = {
  'claude-sonnet-5-5': { in: 2, out: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  'claude-sonnet-5': { in: 2, out: 10, cacheRead: 0.2, cacheWrite: 2.5 },
};
const FALLBACK_PRICE = { in: 5, out: 25, cacheRead: 0.5, cacheWrite: 6.25 };

export function costUsd(model: string, u: Anthropic.Beta.Messages.BetaUsage): number {
  const p = PRICES[model] ?? FALLBACK_PRICE;
  return (
    ((u.input_tokens ?? 0) * p.in +
      (u.output_tokens ?? 0) * p.out +
      (u.cache_read_input_tokens ?? 0) * p.cacheRead +
      (u.cache_creation_input_tokens ?? 0) * p.cacheWrite) /
    1e6
  );
}

function corsHeaders(env: Env, origin: string | null): Record<string, string> {
  const allowed = env.ALLOWED_ORIGIN ?? '';
  const ok = origin && allowed && origin === allowed;
  return {
    'Access-Control-Allow-Origin': ok ? origin! : allowed || 'null',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Access-Code',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(body: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' } });
}

/** Comparación en tiempo constante del código de acceso. */
function sameCode(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const dayKey = (d = new Date()) => d.toISOString().slice(0, 10);
const monthKey = (d = new Date()) => d.toISOString().slice(0, 7);

async function spent(env: Env): Promise<{ day: number; month: number } | null> {
  if (!env.USAGE) return null;
  const [d, m] = await Promise.all([env.USAGE.get('d:' + dayKey()), env.USAGE.get('m:' + monthKey())]);
  return { day: Number(d ?? 0), month: Number(m ?? 0) };
}

async function addSpent(env: Env, usd: number): Promise<void> {
  if (!env.USAGE) return;
  const s = (await spent(env))!;
  await Promise.all([
    env.USAGE.put('d:' + dayKey(), String(s.day + usd), { expirationTtl: 3 * 86400 }),
    env.USAGE.put('m:' + monthKey(), String(s.month + usd), { expirationTtl: 40 * 86400 }),
  ]);
}

/** userLast: en /chat el último mensaje es de la alumna; en /summary puede terminar con el tutor. */
export function validateMessages(m: unknown, userLast = true): ClientMessage[] | string {
  if (!Array.isArray(m) || m.length === 0) return 'Falta la conversación.';
  if (m.length > 81) return 'La conversación es demasiado larga. Empieza una nueva.';
  for (let i = 0; i < m.length; i++) {
    const msg = m[i] as { role?: string; content?: unknown };
    const expected = i % 2 === 0 ? 'user' : 'assistant';
    if (msg?.role !== expected) return 'Orden de mensajes inválido.';
    if (expected === 'user' && (typeof msg.content !== 'string' || msg.content.length > 600)) return 'Mensaje inválido o demasiado largo.';
    if (expected === 'assistant' && !Array.isArray(msg.content)) return 'Mensaje del tutor inválido.';
  }
  if (userLast && (m[m.length - 1] as { role: string }).role !== 'user') return 'El último mensaje debe ser tuyo.';
  return m as ClientMessage[];
}

function validateSetup(s: unknown): Setup | string {
  const v = s as Setup;
  if (!v || typeof v.scenario !== 'string' || v.scenario.length > 400) return 'Falta la situación.';
  if (!Array.isArray(v.vocab) || v.vocab.length > 300 || v.vocab.some((w) => typeof w !== 'string' || w.length > 80)) return 'Lista de vocabulario inválida.';
  if (v.mode !== undefined && v.mode !== 'strict' && v.mode !== 'gentle') return 'Modo de corrección inválido.';
  return { scenario: v.scenario, vocab: v.vocab, mode: v.mode ?? 'strict' };
}

function textOf(msg: Anthropic.Beta.Messages.BetaMessage): string {
  return msg.content
    .filter((b): b is Anthropic.Beta.Messages.BetaTextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('');
}

export function makeHandler(createFor: (env: Env) => CreateFn) {
  return async function handle(req: Request, env: Env): Promise<Response> {
    const origin = req.headers.get('Origin');
    const cors = corsHeaders(env, origin);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (env.ALLOWED_ORIGIN && origin && origin !== env.ALLOWED_ORIGIN) return json({ ok: false, error: 'Origen no permitido.' }, 403, cors);
    if (!env.ANTHROPIC_API_KEY || !env.ACCESS_CODE) return json({ ok: false, error: 'Falta configurar el servidor (clave o código de acceso).' }, 500, cors);
    if (!sameCode(req.headers.get('X-Access-Code') ?? '', env.ACCESS_CODE)) return json({ ok: false, error: 'Código de acceso incorrecto.' }, 401, cors);

    const url = new URL(req.url);
    const monthly = Number(env.MONTHLY_LIMIT_USD ?? 8);
    const daily = Number(env.DAILY_LIMIT_USD ?? 0.6);

    if (req.method === 'GET' && url.pathname === '/health') {
      return json({ ok: true, model: MODEL, limits: { daily, monthly }, spent: await spent(env) }, 200, cors);
    }
    if (req.method !== 'POST' || (url.pathname !== '/chat' && url.pathname !== '/summary')) {
      return json({ ok: false, error: 'Ruta no encontrada.' }, 404, cors);
    }
    const s = await spent(env);
    if (s && (s.day >= daily || s.month >= monthly)) {
      return json(
        { ok: false, error: s.month >= monthly ? `Llegaste al límite del mes (${monthly} USD).` : `Llegaste al límite de hoy (${daily} USD). Vuelve mañana.`, limit: true },
        429,
        cors,
      );
    }
    let body: { messages?: unknown; setup?: unknown };
    try {
      const raw = await req.text();
      if (raw.length > 120_000) return json({ ok: false, error: 'Petición demasiado grande.' }, 413, cors);
      body = JSON.parse(raw);
    } catch {
      return json({ ok: false, error: 'Petición inválida.' }, 400, cors);
    }
    const setup = validateSetup(body.setup);
    if (typeof setup === 'string') return json({ ok: false, error: setup }, 400, cors);
    const messages = validateMessages(body.messages, url.pathname === '/chat');
    if (typeof messages === 'string') return json({ ok: false, error: messages }, 400, cors);

    const create = createFor(env);
    const isSummary = url.pathname === '/summary';
    let params: Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;
    if (isSummary) {
      params = {
        model: MODEL,
        max_tokens: 3000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low', format: { type: 'json_schema', schema: SUMMARY_SCHEMA } },
        system: SUMMARY_SYSTEM,
        messages: [{ role: 'user', content: setupText(setup) + '\n\nTranscripción:\n' + transcript(messages) }],
      };
    } else {
      // El primer mensaje lleva la situación y el vocabulario; así el sistema queda fijo y se aprovecha la caché.
      const apiMessages: Anthropic.Beta.Messages.BetaMessageParam[] = messages.map((m, i) =>
        m.role === 'user'
          ? { role: 'user', content: i === 0 ? `${setupText(setup)}\n\n---\n${m.content}` : m.content }
          : { role: 'assistant', content: m.content as Anthropic.Beta.Messages.BetaContentBlockParam[] },
      );
      params = {
        model: MODEL,
        max_tokens: 2000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        cache_control: { type: 'ephemeral' },
        // En modo estricto el tutor piensa un poco más para no dejar pasar errores.
        output_config: { effort: setup.mode === 'gentle' ? 'low' : 'medium', format: { type: 'json_schema', schema: TURN_SCHEMA } },
        system: TUTOR_SYSTEM,
        messages: apiMessages,
      };
    }
    let res: Anthropic.Beta.Messages.BetaMessage;
    try {
      res = await create(params);
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) return json({ ok: false, error: 'La clave de la API de Claude no es válida.' }, 502, cors);
      if (e instanceof Anthropic.PermissionDeniedError) return json({ ok: false, error: 'La cuenta de Claude no tiene permiso o saldo.' }, 502, cors);
      if (e instanceof Anthropic.RateLimitError) return json({ ok: false, error: 'Demasiadas peticiones o sin saldo. Espera un momento.' }, 429, cors);
      if (e instanceof Anthropic.BadRequestError) return json({ ok: false, error: 'El tutor no pudo procesar la petición: ' + e.message }, 502, cors);
      if (e instanceof Anthropic.APIError) return json({ ok: false, error: `Error del servicio de Claude (${e.status ?? '?'}).` }, 502, cors);
      return json({ ok: false, error: 'No se pudo conectar con Claude.' }, 502, cors);
    }
    const cost = costUsd(res.model, res.usage);
    await addSpent(env, cost);
    if (res.stop_reason === 'refusal') return json({ ok: false, error: 'El tutor no puede responder a eso. Prueba otra frase.', cost_usd: cost }, 200, cors);
    if (res.stop_reason === 'max_tokens') return json({ ok: false, error: 'La respuesta salió demasiado larga. Prueba otra vez.', cost_usd: cost }, 200, cors);
    let data: unknown;
    try {
      data = JSON.parse(textOf(res));
    } catch {
      return json({ ok: false, error: 'Respuesta del tutor con formato inesperado.', cost_usd: cost }, 200, cors);
    }
    return json(
      {
        ok: true,
        data,
        // Se guarda tal cual y se reenvía en el siguiente turno (incluye los bloques de pensamiento).
        assistant_content: isSummary ? undefined : res.content,
        model: res.model,
        cost_usd: cost,
        spent: await spent(env),
      },
      200,
      cors,
    );
  };
}

/** Transcripción en texto plano para el resumen final. */
export function transcript(messages: ClientMessage[]): string {
  const lines: string[] = [];
  for (const m of messages) {
    if (m.role === 'user') {
      if (/^\[[^\]]+\]$/.test(m.content.trim())) continue; // marcas como [EMPEZAR]
      const rep = m.content.match(/^\[REPITE: ([^\]]+)\]\s*(.*)$/);
      if (rep) lines.push(`Alumna (repitiendo «${rep[1]}»): ${rep[2]}`);
      else lines.push('Alumna: ' + m.content.replace(/\[[^\]]+\]/g, '').trim());
    } else {
      const text = (m.content as { type?: string; text?: string }[])
        .filter((b) => b?.type === 'text')
        .map((b) => b.text ?? '')
        .join('');
      try {
        const d = JSON.parse(text) as { reply?: { hanzi?: string } };
        lines.push('Tutor: ' + (d.reply?.hanzi ?? ''));
      } catch {
        /* se ignora */
      }
    }
  }
  return lines.join('\n');
}

const handle = makeHandler((env) => {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  return (params) => client.beta.messages.create(params);
});

export default { fetch: handle };
