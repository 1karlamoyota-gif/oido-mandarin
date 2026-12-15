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
        errors: [{ said: '我是墨西哥', better_hanzi: '我是墨西哥人', better_pinyin: 'wǒ shì Mòxīgē rén', note_es: 'Para decir tu nacionalidad agrega 人.' }],
        new_words: [{ hanzi: '墨西哥', pinyin: 'Mòxīgē', es: 'México' }],
      },
      cost_usd: 0.002,
    });
  }
  const last = j.messages[j.messages.length - 1].content;
  let data;
  if (last === '[EMPEZAR]') data = turn({ hanzi: '你好！你叫什麼名字？', pinyin: 'nǐ hǎo! nǐ jiào shénme míngzi?', es: '¡Hola! ¿Cómo te llamas?' });
  else if (last.includes('[AYUDA]')) data = turn({ hanzi: '你是哪國人？', pinyin: 'nǐ shì nǎ guó rén?', es: '¿De qué país eres?' }, { note_es: 'Te pregunto de qué país eres. Puedes decir: 我是墨西哥人。' });
  else if (last.startsWith('[REPITE: ') && last !== '[REPITE: 我是墨西哥人] 我是墨西哥人')
    data = turn(
      { hanzi: '差一點！請你再說一次。', pinyin: 'chà yì diǎn! qǐng nǐ zài shuō yí cì.', es: '¡Casi! Dilo otra vez.' },
      {
        heard: last,
        retry: true,
        correction: { needed: true, better_hanzi: '我是墨西哥人', better_pinyin: 'wǒ shì Mòxīgē rén', note_es: 'Casi. Revisa la sílaba shì.' },
        pron: [{ expected: 'shì', heard: 'sì', part: 'inicial' }],
      },
    );
  else if (last === '[REPITE: 我是墨西哥人] 我是墨西哥人')
    data = turn(
      { hanzi: '很好！墨西哥很遠！', pinyin: 'hěn hǎo! Mòxīgē hěn yuǎn!', es: '¡Muy bien! ¡México está lejos!' },
      { heard: last, new_words: [{ hanzi: '遠', pinyin: 'yuǎn', es: 'lejos' }] },
    );
  else if (last.includes('墨西哥'))
    data = turn(
      { hanzi: '不對喔。我們說：「我是墨西哥人。」請你再說一次。', pinyin: 'bú duì o. wǒmen shuō: wǒ shì Mòxīgē rén. qǐng nǐ zài shuō yí cì.', es: 'No es así. Decimos: «Soy mexicana». Dilo otra vez, por favor.' },
      { heard: last, retry: true, correction: { needed: true, better_hanzi: '我是墨西哥人', better_pinyin: 'wǒ shì Mòxīgē rén', note_es: 'No, así no se dice. Agrega 人 al final.' } },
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
await page.getByLabel('Tu respuesta').fill('我是墨西哥');
await page.getByText('Enviar').click();
await page.getByText('✋ Así no se dice').waitFor();
check(true, 'modo estricto: para y dice "Así no se dice"');
check(await page.getByText('No, así no se dice. Agrega 人 al final.').isVisible(), 'explica la corrección en español');
check(await page.getByText('🔁 Repite:').isVisible(), 'pide repetir la frase correcta');
check(await page.getByText('Escuchar cómo se dice').first().isVisible(), 'botón para escuchar la forma correcta');
const sentMode = received.find((r) => r.path === '/chat')?.j.setup.mode;
check(sentMode === 'strict', 'el modo estricto viene activado por defecto');
await page.getByLabel('Tu respuesta').fill('我四墨西哥人');
await page.getByText('Enviar').click();
await page.getByText('差一點！請你再說一次。').waitFor();
const repSent = received.filter((r) => r.path === '/chat').at(-1).j.messages.at(-1).content;
check(repSent === '[REPITE: 我是墨西哥人] 我四墨西哥人', 'le avisa al tutor que es una repetición (no un tema nuevo)');
check(await page.getByText('Inicial: se dice "sh", sonó "s"').isVisible(), 'dice qué parte del sonido falló');
check(await page.getByText(/se curva/).first().isVisible(), 'explica dónde va la lengua');
check(await page.getByText('🔊 Así suena shì').isVisible(), 'deja escuchar la sílaba correcta (grabación humana)');
check(await page.getByText('🔊 Así suena sì').isVisible(), 'deja escuchar la sílaba que sonó');
await page.getByLabel('Tu respuesta').fill('我是墨西哥人');
await page.getByText('Enviar').click();
await page.getByText('很好！墨西哥很遠！').waitFor();
check(!(await page.getByText('🔁 Repite:').isVisible()), 'al repetir bien, sigue la conversación');
await page.getByText('🆘 Ayuda en español').click();
await page.getByText(/Te pregunto de qué país eres/).waitFor();
check(true, 'la ayuda en español funciona');
const firstChat = received.find((r) => r.path === '/chat');
check(firstChat && firstChat.j.setup.vocab.length > 0, 'envía el vocabulario al servidor');
check(!JSON.stringify(received).includes('sk-'), 'el celular no envía ninguna clave de API');
if (SHOTS) await page.screenshot({ path: `${SHOTS}/10-conversacion.png`, fullPage: true });
await page.getByText('Terminar y ver resumen').click();
await page.getByText('Resumen de la conversación').waitFor();
check(await page.getByText('我是墨西哥人').first().isVisible(), 'el resumen muestra los errores');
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
