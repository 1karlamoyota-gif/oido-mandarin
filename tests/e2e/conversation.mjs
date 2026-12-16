// Prueba de la parte H (conversación) con el servidor REAL del tutor y un Claude SIMULADO: no cuesta nada.
// Uso: npx vite preview --port 4173 &  y luego  node tests/e2e/conversation.mjs
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const APP = process.env.APP_URL ?? 'http://localhost:4173/';
const SHOTS = process.env.SHOTS_DIR ?? '';
let failures = 0;
const check = (c, m) => (c ? console.log('  ✓', m) : (failures++, console.log('  ✗', m)));

const turn = (reply, extra = {}) => ({
  heard: '',
  correction: { needed: false, better_hanzi: '', better_pinyin: '', note_es: '' },
  retry: false,
  pron: [],
  reply,
  new_words: [],
  note_es: '',
  ...extra,
});

// Respuestas de un Claude SIMULADO, según el último mensaje de la alumna.
function fakeTurn(last) {
  if (last.endsWith('[EMPEZAR]')) return turn({ hanzi: '你好！你叫什麼名字？', pinyin: 'nǐ hǎo! nǐ jiào shénme míngzi?', es: '¡Hola! ¿Cómo te llamas?' });
  if (last.includes('[AYUDA]')) return turn({ hanzi: '你是哪國人？', pinyin: 'nǐ shì nǎ guó rén?', es: '¿De qué país eres?' }, { note_es: 'Te pregunto de qué país eres. Puedes decir: 我是墨西哥人。' });
  if (last.startsWith('[REPITE: ') && last !== '[REPITE: 我是墨西哥人] 我是墨西哥人')
    return turn(
      { hanzi: '差一點！請你再說一次。', pinyin: 'chà yì diǎn! qǐng nǐ zài shuō yí cì.', es: '¡Casi! Dilo otra vez.' },
      {
        heard: last.replace(/^\[[^\]]+\]\s*/, ''),
        retry: true,
        correction: { needed: true, better_hanzi: '我是墨西哥人', better_pinyin: 'wǒ shì Mòxīgē rén', note_es: 'Casi. Revisa la sílaba shì.' },
        pron: [{ expected: 'shì', heard: 'sì', part: 'inicial' }],
      },
    );
  if (last === '[REPITE: 我是墨西哥人] 我是墨西哥人')
    return turn({ hanzi: '很好！墨西哥很遠！', pinyin: 'hěn hǎo! Mòxīgē hěn yuǎn!', es: '¡Muy bien! ¡México está lejos!' }, { heard: '我是墨西哥人', new_words: [{ hanzi: '遠', pinyin: 'yuǎn', es: 'lejos' }] });
  if (last.includes('墨西哥'))
    return turn(
      { hanzi: '不對喔。我們說：「我是墨西哥人。」請你再說一次。', pinyin: 'bú duì o. wǒmen shuō: wǒ shì Mòxīgē rén. qǐng nǐ zài shuō yí cì.', es: 'No es así. Decimos: «Soy mexicana». Dilo otra vez, por favor.' },
      { heard: last, retry: true, correction: { needed: true, better_hanzi: '我是墨西哥人', better_pinyin: 'wǒ shì Mòxīgē rén', note_es: 'No, así no se dice. Agrega 人 al final.' } },
    );
  return turn({ hanzi: '你是哪國人？', pinyin: 'nǐ shì nǎ guó rén?', es: '¿De qué país eres?' }, { heard: last });
}
const fakeSummary = {
  summary_es: '¡Muy bien! Te presentaste con frases claras.',
  errors: [{ said: '我是墨西哥', better_hanzi: '我是墨西哥人', better_pinyin: 'wǒ shì Mòxīgē rén', note_es: 'Para decir tu nacionalidad agrega 人.' }],
  new_words: [{ hanzi: '墨西哥', pinyin: 'Mòxīgē', es: 'México' }],
};
async function fakeCreate(params) {
  const isSummary = params.output_config.format.schema.required.includes('summary_es');
  const lastUser = [...params.messages].reverse().find((m) => m.role === 'user').content;
  const data = isSummary ? fakeSummary : fakeTurn(String(lastUser));
  return {
    id: 'msg_fake', type: 'message', role: 'assistant', model: 'claude-sonnet-5-5',
    content: [{ type: 'text', text: JSON.stringify(data) }], stop_reason: 'end_turn',
    usage: { input_tokens: 500, output_tokens: 100, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
  };
}

// El servidor REAL del tutor (worker/src), compilado para Node; solo Claude es simulado.
const bundle = path.join(here, '..', '..', 'node_modules', '.cache', 'worker-e2e.mjs');
execSync(`npx esbuild worker/src/index.ts --bundle --format=esm --platform=node --log-level=error --outfile=${bundle}`, { cwd: path.join(here, '..', '..') });
const { makeHandler } = await import(pathToFileURL(bundle).href);
const handle = makeHandler(() => fakeCreate);
const env = { ANTHROPIC_API_KEY: 'falsa', ACCESS_CODE: 'prueba', ALLOWED_ORIGIN: new URL(APP).origin };
let received = [];
const server = http.createServer(async (req, res) => {
  let body = '';
  for await (const ch of req) body += ch;
  if (req.method === 'POST') {
    try {
      received.push({ path: req.url, j: JSON.parse(body) });
    } catch {
      /* no es JSON */
    }
  }
  const headers = {};
  for (const h of ['origin', 'x-access-code', 'content-type']) if (req.headers[h]) headers[h] = req.headers[h];
  const r = await handle(new Request('http://localhost:8788' + req.url, { method: req.method, headers, body: req.method === 'POST' ? body : undefined }), env);
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(await r.text());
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
