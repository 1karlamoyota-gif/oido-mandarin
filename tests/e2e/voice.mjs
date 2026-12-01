// Prueba de la parte E con un micrófono falso que "dice" mā má mǎ mà.
// Uso: npx vite preview --port 4173 &  y luego  node tests/e2e/voice.mjs
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const APP = process.env.APP_URL ?? 'http://localhost:4173/';
const wav = fileURLToPath(new URL('./fixtures/mic-ma1234.wav', import.meta.url));
const SHOTS = process.env.SHOTS_DIR ?? '';
let failures = 0;
const check = (c, m) => (c ? console.log('  ✓', m) : (failures++, console.log('  ✗', m)));

const browser = await chromium.launch({
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`],
});
const context = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1, permissions: ['microphone'] });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

console.log('E. Mi voz');
await page.goto(APP + '#/voz');
await page.getByText('Primero: calibrar tu voz').waitFor();
check(true, 'pide calibrar la voz la primera vez');
await page.getByText('Grabar mā má mǎ mà').click();
await page.waitForTimeout(3500);
await page.getByText(/Parar/).click();
await page.getByText('guía visual').waitFor({ timeout: 10000 });
check(true, 'calibración guardada');
await page.getByPlaceholder('o escribe una sílaba: ma3').fill('ma3');
await page.getByRole('button', { name: 'Ir', exact: true }).click();
await page.getByText('Nativo', { exact: true }).waitFor({ timeout: 10000 });
check(true, 'dibuja la curva del nativo');
await page.getByText('Grabarme').click();
await page.waitForTimeout(2500);
await page.getByText(/Parar/).click();
await page.getByText('Yo', { exact: true }).waitFor({ timeout: 10000 });
check(true, 'dibuja mi curva junto a la del nativo');
const paths = await page.locator('.contour svg path').count();
check(paths >= 2, `hay dos curvas (${paths})`);
check(!(await page.getByText(/puntaje:|\d+ ?\/ ?100/).count()), 'no muestra puntajes');
if (SHOTS) await page.screenshot({ path: `${SHOTS}/09-mi-voz.png`, fullPage: true });
check(errors.length === 0, 'sin errores' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log(failures ? `\n${failures} problema(s)` : '\nTodo bien');
process.exit(failures ? 1 : 0);
