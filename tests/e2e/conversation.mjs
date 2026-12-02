// Prueba de la parte H (conversación) con un servidor SIMULADO: no llama a Claude, no cuesta nada.
// Uso: npx vite preview --port 4173 &  y luego  node tests/e2e/conversation.mjs
import { createRequire } from 'node:module';
import http from 'node:http';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const APP = process.env.APP_URL ?? 'http://localhost:4173/';
const SHOTS = process.env.SHOTS_DIR ?? '';
let failures = 0;
const check = (c, m) => (c ? console.log('  ✓', m) : (failures++, console.log('  ✗', m)));

const turn = (reply, extra = {}) => ({
  heard: '',
  correction: { needed: false, better_hanzi: '', better_pinyin: '', note_es: '' },
  reply,
  new_words: [],
  note_es: '',
  ...extra,
});
let received = [];
const server = http.createServer(async (req, res) => {
  const cors = {
    'Access-Control-Allow-Origin': req.headers.origin ?? '*',
    'Access-Control-Allow-Headers': 'Content-Type, X-Access-Code',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  };
  if (req.method === 'OPTIONS') return res.writeHead(204, cors).end();
  const send = (obj, status = 200) => res.writeHead(status, { ...cors, 'Content-Type': 'application/json' }).end(JSON.stringify(obj));
  if (req.headers['x-access-code'] !== 'prueba') return send({ ok: false, error: 'Código de acceso incorrecto.' }, 401);
  if (req.url === '/health') return send({ ok: true, model: 'claude-sonnet-5-5', limits: { daily: 0.6, monthly: 8 }, spent: null });
  let body = '';
  for await (const ch of req) body += ch;
  const j = JSON.parse(body);
  received.push({ path: req.url, j });
  if (req.url === '/summary') {
    return send({
      ok: true,
      data: {
        summary_es: '¡Muy bien! Te presentaste con frases claras.',
        errors: [{ said: '我是厄瓜多', better_hanzi: '我是厄瓜多人', better_pinyin: 'wǒ shì Èguāduō rén', note_es: 'Para decir tu nacionalidad agrega 人.' }],
        new_words: [{ hanzi: '厄瓜多', pinyin: 'Èguāduō', es: 'Ecuador' }],
      },
      cost_usd: 0.002,
    });
  }
  const last = j.messages[j.messages.length - 1].content;
  let data;
  if (last === '[EMPEZAR]') data = turn({ hanzi: '你好！你叫什麼名字？', pinyin: 'nǐ hǎo! nǐ jiào shénme míngzi?', es: '¡Hola! ¿Cómo te llamas?' });
  else if (last.includes('[AYUDA]')) data = turn({ hanzi: '你是哪國人？', pinyin: 'nǐ shì nǎ guó rén?', es: '¿De qué país eres?' }, { note_es: 'Te pregunto de qué país eres. Puedes decir: 我是厄瓜多人。' });
  else if (last.includes('厄瓜多'))
    data = turn(
      { hanzi: '厄瓜多很遠！', pinyin: 'Èguāduō hěn yuǎn!', es: '¡Ecuador está lejos!' },
      { heard: last, correction: { needed: true, better_hanzi: '我是厄瓜多人', better_pinyin: 'wǒ shì Èguāduō rén', note_es: 'Agrega 人 al final.' }, new_words: [{ hanzi: '遠', pinyin: 'yuǎn', es: 'lejos' }] },
    );
  else data = turn({ hanzi: '你是哪國人？', pinyin: 'nǐ shì nǎ guó rén?', es: '¿De qué país eres?' }, { heard: last });
  send({ ok: true, data, assistant_content: [{ type: 'text', text: JSON.stringify(data) }], cost_usd: 0.001, spent: { day: 0.01, month: 0.2 } });
});
await new Promise((r) => server.listen(8788, r));

const browser = await chromium.launch();
const context = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1 });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

console.log('H. Conversación (servidor simulado)');
await page.goto(APP + '#/conversar');
await page.getByText('Servidor del tutor').waitFor();
check(true, 'pide configurar el servidor la primera vez');
await page.getByPlaceholder('https://oido-tutor.xxxx.workers.dev').fill('http://localhost:8788');
await page.locator('label', { hasText: 'Código de acceso' }).locator('input').fill('prueba');
await page.getByText('Probar conexión').click();
await page.getByText('✓ Conectado').waitFor();
check(true, 'prueba de conexión correcta');
check(await page.getByText('voz artificial').first().isVisible(), 'la voz está marcada como artificial');
await page.getByText('Guardar', { exact: true }).click();
await page.getByText('¿De qué quieres hablar?').waitFor();
await page.getByText('Presentarme').click();
await page.getByText('你好！你叫什麼名字？').waitFor();
check(true, 'el tutor empieza la conversación');
check(await page.getByText('nǐ hǎo! nǐ jiào shénme míngzi?').isVisible(), 'muestra el pinyin');
await page.getByText('你好！你叫什麼名字？').click();
check(await page.getByText('¡Hola! ¿Cómo te llamas?').isVisible(), 'al tocar muestra el español');
for (const b of ['請再說一次', '慢一點', 'Ayuda en español']) check(await page.getByText(b).first().isVisible(), `botón ${b}`);
await page.getByLabel('Tu respuesta').fill('我是厄瓜多');
await page.getByText('Enviar').click();
await page.getByText('厄瓜多很遠！').waitFor();
check(await page.getByText('Mejor:').isVisible(), 'muestra la corrección');
check(await page.getByText('Agrega 人 al final.').isVisible(), 'explica la corrección en español');
await page.getByText('🆘 Ayuda en español').click();
await page.getByText(/Te pregunto de qué país eres/).waitFor();
check(true, 'la ayuda en español funciona');
const firstChat = received.find((r) => r.path === '/chat');
check(firstChat && firstChat.j.setup.vocab.length > 0, 'envía el vocabulario al servidor');
check(!JSON.stringify(received).includes('sk-'), 'el celular no envía ninguna clave de API');
if (SHOTS) await page.screenshot({ path: `${SHOTS}/10-conversacion.png`, fullPage: true });
await page.getByText('Terminar y ver resumen').click();
await page.getByText('Resumen de la conversación').waitFor();
check(await page.getByText('我是厄瓜多人').first().isVisible(), 'el resumen muestra los errores');
await page.getByText(/Guardé \d+ palabras/).waitFor();
check(true, 'guarda las palabras nuevas para el repaso');
if (SHOTS) await page.screenshot({ path: `${SHOTS}/11-resumen.png`, fullPage: true });
await page.getByText('Volver', { exact: true }).click();
await page.getByText(/Repasar palabras de mis conversaciones/).click();
await page.getByText('Ver', { exact: true }).click();
await page.getByRole('button', { name: 'Lo sabía', exact: true }).click();
await page.locator('.feedback, .next-bar').first().waitFor();
check(true, 'las palabras de la conversación entran al repaso (tarjetas)');
check(errors.length === 0, 'sin errores' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
server.close();
console.log(failures ? `\n${failures} problema(s)` : '\nTodo bien');
process.exit(failures ? 1 : 0);
