import { describe, expect, it } from 'vitest';
import { costUsd, makeHandler, transcript, validateMessages, type CreateFn, type Env, type KV } from '../worker/src/index';

const ORIGIN = 'https://1karlamoyota-gif.github.io';

function memKV(): KV & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, get: async (k) => data.get(k) ?? null, put: async (k, v) => void data.set(k, v) };
}

const turn = {
  heard: '我叫安娜',
  correction: { needed: false, better_hanzi: '', better_pinyin: '', note_es: '' },
  retry: false,
  pron: [],
  reply: { hanzi: '你好，安娜！你是哪國人？', pinyin: 'nǐ hǎo, Ānnà! nǐ shì nǎ guó rén?', es: '¡Hola, Ana! ¿De qué país eres?' },
  new_words: [],
  note_es: '',
};

function fakeCreate(capture: { params?: Parameters<CreateFn>[0] }, overrides: Record<string, unknown> = {}): CreateFn {
  return async (params) => {
    capture.params = params;
    return {
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: 'claude-sonnet-5-5',
      content: [{ type: 'text', text: JSON.stringify(turn) }],
      stop_reason: 'end_turn',
      usage: { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
      ...overrides,
    } as unknown as Awaited<ReturnType<CreateFn>>;
  };
}

const env = (extra: Partial<Env> = {}): Env => ({
  ANTHROPIC_API_KEY: 'sk-test',
  ACCESS_CODE: 'secreto-123',
  ALLOWED_ORIGIN: ORIGIN,
  ...extra,
});

const req = (path: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Request('https://tutor.example.workers.dev' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Origin: ORIGIN, 'X-Access-Code': 'secreto-123', 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const setup = { scenario: 'Presentarse con un compañero de clase.', vocab: ['你好 (nǐ hǎo) = hola'] };

describe('Servidor del tutor', () => {
  it('rechaza un código de acceso incorrecto', async () => {
    const h = makeHandler(() => fakeCreate({}));
    const r = await h(req('/health', undefined, { 'X-Access-Code': 'otro' }), env());
    expect(r.status).toBe(401);
  });
  it('rechaza otros sitios web (CORS)', async () => {
    const h = makeHandler(() => fakeCreate({}));
    const r = await h(req('/health', undefined, { Origin: 'https://otro-sitio.com' }), env());
    expect(r.status).toBe(403);
  });
  it('responde la verificación de salud', async () => {
    const h = makeHandler(() => fakeCreate({}));
    const r = await h(req('/health'), env());
    expect(r.status).toBe(200);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    expect(await r.json()).toMatchObject({ ok: true, model: 'claude-sonnet-5-5' });
  });
  it('arma la petición a Claude: Sonnet 5.5, JSON estructurado, caché y respaldo', async () => {
    const cap: { params?: Parameters<CreateFn>[0] } = {};
    const h = makeHandler(() => fakeCreate(cap));
    const r = await h(req('/chat', { setup, messages: [{ role: 'user', content: '[EMPEZAR]' }] }), env());
    const j = (await r.json()) as { ok: boolean; data: typeof turn; assistant_content: unknown[]; cost_usd: number };
    expect(j.ok).toBe(true);
    expect(j.data.reply.hanzi).toContain('你好');
    expect(j.assistant_content).toHaveLength(1);
    expect(cap.params!.model).toBe('claude-sonnet-5-5');
    expect(cap.params!.output_config?.format?.type).toBe('json_schema');
    // modo estricto por defecto: piensa un poco más para no dejar pasar errores
    expect(cap.params!.output_config?.effort).toBe('medium');
    expect(String(cap.params!.messages[0].content)).toContain('Modo de corrección: ESTRICTO');
    expect(cap.params!.fallbacks).toBe('default');
    expect(cap.params!.betas).toContain('server-side-fallback-2026-07-01');
    expect(cap.params!.cache_control).toEqual({ type: 'ephemeral' });
    // la situación va en el primer mensaje, el sistema queda fijo
    expect(String(cap.params!.messages[0].content)).toContain('Presentarse');
    expect(String(cap.params!.system)).not.toContain('Presentarse');
    expect(j.cost_usd).toBeCloseTo((1000 * 2 + 200 * 10) / 1e6, 8);
  });
  it('modo suave: esfuerzo bajo y lo dice en la situación', async () => {
    const cap: { params?: Parameters<CreateFn>[0] } = {};
    const h = makeHandler(() => fakeCreate(cap));
    await h(req('/chat', { setup: { ...setup, mode: 'gentle' }, messages: [{ role: 'user', content: 'hola' }] }), env());
    expect(cap.params!.output_config?.effort).toBe('low');
    expect(String(cap.params!.messages[0].content)).toContain('Modo de corrección: SUAVE');
  });
  it('rechaza un modo de corrección desconocido', async () => {
    const h = makeHandler(() => fakeCreate({}));
    const r = await h(req('/chat', { setup: { ...setup, mode: 'raro' }, messages: [{ role: 'user', content: 'hola' }] }), env());
    expect(r.status).toBe(400);
  });
  it('el formato de respuesta incluye "retry" (pedir que repita)', async () => {
    const cap: { params?: Parameters<CreateFn>[0] } = {};
    const h = makeHandler(() => fakeCreate(cap));
    await h(req('/chat', { setup, messages: [{ role: 'user', content: 'hola' }] }), env());
    const schema = cap.params!.output_config!.format!.schema as { required: string[] };
    expect(schema.required).toContain('retry');
    expect(String(cap.params!.system)).toContain('MODO ESTRICTO');
  });
  it('no deja que el celular elija el modelo ni otros parámetros', async () => {
    const cap: { params?: Parameters<CreateFn>[0] } = {};
    const h = makeHandler(() => fakeCreate(cap));
    await h(req('/chat', { setup, model: 'claude-fable-5-2', max_tokens: 100000, messages: [{ role: 'user', content: 'hola' }] }), env());
    expect(cap.params!.model).toBe('claude-sonnet-5-5');
    expect(cap.params!.max_tokens).toBe(2000);
  });
  it('valida el orden y el tamaño de los mensajes', () => {
    expect(validateMessages([{ role: 'assistant', content: [] }])).toBeTypeOf('string');
    expect(validateMessages([{ role: 'user', content: 'x'.repeat(700) }])).toBeTypeOf('string');
    expect(validateMessages([{ role: 'user', content: 'hola' }, { role: 'assistant', content: [] }])).toBeTypeOf('string');
    expect(Array.isArray(validateMessages([{ role: 'user', content: 'hola' }]))).toBe(true);
  });
  it('aplica el límite de gasto diario y mensual', async () => {
    const kv = memKV();
    const h = makeHandler(() => fakeCreate({}));
    const e = env({ USAGE: kv, DAILY_LIMIT_USD: '0.003', MONTHLY_LIMIT_USD: '8' });
    const ok = await h(req('/chat', { setup, messages: [{ role: 'user', content: 'hola' }] }), e);
    expect(ok.status).toBe(200);
    const blocked = await h(req('/chat', { setup, messages: [{ role: 'user', content: 'hola' }] }), e);
    expect(blocked.status).toBe(429);
    expect(((await blocked.json()) as { error: string }).error).toContain('límite de hoy');
  });
  it('maneja una negativa del modelo', async () => {
    const h = makeHandler(() => fakeCreate({}, { stop_reason: 'refusal', content: [] }));
    const r = await h(req('/chat', { setup, messages: [{ role: 'user', content: 'hola' }] }), env());
    expect(((await r.json()) as { ok: boolean }).ok).toBe(false);
  });
  it('el resumen usa una transcripción en texto', async () => {
    const cap: { params?: Parameters<CreateFn>[0] } = {};
    const h = makeHandler(() =>
      fakeCreate(cap, { content: [{ type: 'text', text: JSON.stringify({ summary_es: 'Bien.', errors: [], new_words: [] }) }] }),
    );
    const messages = [
      { role: 'user', content: '[EMPEZAR]' },
      { role: 'assistant', content: [{ type: 'text', text: JSON.stringify(turn) }] },
      { role: 'user', content: '我是墨西哥人' },
    ];
    // Una conversación real termina con la respuesta del tutor: el resumen tiene que aceptarlo.
    messages.push({ role: 'assistant', content: [{ type: 'text', text: JSON.stringify(turn) }] });
    const r = await h(req('/summary', { setup, messages }), env());
    expect(r.status).toBe(200);
    expect(((await r.json()) as { data: { summary_es: string } }).data.summary_es).toBe('Bien.');
    expect(String(cap.params!.messages[0].content)).toContain('Tutor: 你好，安娜！');
    expect(String(cap.params!.messages[0].content)).toContain('Alumna: 我是墨西哥人');
  });
  it('calcula el costo con el precio de Sonnet 5.5', () => {
    expect(costUsd('claude-sonnet-5-5', { input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 1e6, cache_creation_input_tokens: 0 } as never)).toBeCloseTo(12.1);
  });
  it('la transcripción marca las repeticiones', () => {
    const t = transcript([{ role: 'user', content: '[REPITE: 我是學生] 我是學聲' }]);
    expect(t).toBe('Alumna (repitiendo «我是學生»): 我是學聲');
  });
  it('el formato pide las sílabas mal pronunciadas (pron)', async () => {
    const cap: { params?: Parameters<CreateFn>[0] } = {};
    const h = makeHandler(() => fakeCreate(cap));
    await h(req('/chat', { setup, messages: [{ role: 'user', content: '[REPITE: 我是學生] 我是學聲' }] }), env());
    const schema = cap.params!.output_config!.format!.schema as { required: string[] };
    expect(schema.required).toContain('pron');
    expect(String(cap.params!.system)).toContain('[REPITE: frase]');
  });
  it('transcripción sin marcas', () => {
    const t = transcript([{ role: 'user', content: '[EMPEZAR]' }, { role: 'assistant', content: [] }, { role: 'user', content: '謝謝 [AYUDA]' }]);
    expect(t).toBe('Alumna: 謝謝');
  });
});
