// Prueba de humo en un navegador real (Chromium) emulando un celular.
// Uso: npm run build && npx vite preview --port 4173 &  y luego  node tests/e2e/smoke.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
// Playwright viene instalado en el sistema; si no, instálalo con: npm i -D playwright
const { chromium, devices } = require('playwright');

const URL = process.env.APP_URL ?? 'http://localhost:4173/';
const SHOTS = process.env.SHOTS_DIR ?? '';
let failures = 0;
const check = (cond, msg) => {
  if (cond) console.log('  ✓', msg);
  else {
    failures++;
    console.log('  ✗', msg);
  }
};

const browser = await chromium.launch();
const context = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1 });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const go = async (hash) => {
  await page.goto(URL + '#/');
  await page.goto(URL + hash);
};
const shot = async (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });

console.log('Inicio');
await page.goto(URL);
await page.getByText('Sesión de hoy').first().waitFor();
check(await page.getByText('A. Oído de tonos').isVisible(), 'muestra los módulos');
await shot('01-inicio');

console.log('A. Tonos de sílabas');
await page.getByText('A. Oído de tonos').click();
await page.getByText('Sílabas: 4 tonos').click();
await page.getByText('¿Qué tono oyes?').waitFor();
// El audio debe poder cargarse y decodificarse
const audioOk = await page.evaluate(async () => {
  const r = await fetch(document.baseURI.replace(/#.*$/, '') + 'audio/cw/ma1.mp3');
  const ab = await r.arrayBuffer();
  const ctx = new AudioContext();
  const buf = await ctx.decodeAudioData(ab);
  return buf.duration > 0.3;
});
check(audioOk, 'un audio de sílaba se descarga y se decodifica');
check(!(await page.locator('.hanzi').count()), 'no muestra caracteres antes de responder');
await page.getByRole('button', { name: 'Tercer tono' }).click();
await page.locator('.feedback').waitFor();
check(await page.locator('.feedback').isVisible(), 'muestra la corrección inmediata');
check((await page.locator('.contour svg').count()) > 0, 'dibuja el contorno del tono');
await shot('02-tono-corregido');
await page.getByText('Siguiente →').click();
await page.getByText('¿Qué tono oyes?').waitFor();
check(true, 'pasa a la siguiente pregunta');

console.log('A. Palabras de dos sílabas');
await go('#/tonos');
await page.getByText('Palabras de 2 sílabas').click();
await page.getByRole('button', { name: 'Primera sílaba: Primer tono' }).click();
await page.getByRole('button', { name: 'Segunda sílaba: Cuarto tono' }).click();
await page.getByText('Comprobar').click();
await page.locator('.feedback').waitFor();
check((await page.locator('.hanzi').count()) === 1, 'después de responder muestra los caracteres');
await page.getByText('Ver zhuyin').click();
check(await page.locator('.zhuyin').isVisible(), 'el botón muestra el zhuyin');
await shot('03-palabra');

console.log('A. Cambios de tono');
await go('#/tonos');
await page.getByText('Solo 3 + 3').click();
await page.getByRole('button', { name: 'Primera sílaba: Segundo tono' }).click();
await page.getByRole('button', { name: 'Segunda sílaba: Tercer tono' }).click();
await page.getByText('Comprobar').click();
await page.locator('.feedback').waitFor();
check((await page.locator('.feedback').textContent()).includes('✓'), '3+3 se oye 2+3 (respuesta correcta aceptada)');
await shot('04-sandhi');

console.log('B. Pares mínimos');
await go('#/pares');
await page.getByText('Con aire y sin aire').click();
await page.getByText('¿Cuál de las dos?').click();
await page.locator('.choice').first().click();
await page.locator('.feedback').waitFor();
check(await page.getByText('Consejo: Con aire y sin aire').isVisible(), 'muestra el consejo del papel');
await shot('05-pares');
await go('#/pares');
await page.getByText('j q x · zh ch sh · z c s').click();
await page.getByText('¿Iguales o distintas?').click();
await page.getByText('= Iguales').click();
await page.locator('.feedback').waitFor();
check(true, 'ejercicio iguales/distintas responde');

console.log('C. Reglas de pinyin');
await go('#/pinyin');
await page.getByRole('button', { name: /Formas cortas/ }).click();
const prompt = await page.locator('.card').first().textContent();
const m = prompt.match(/(\S+) \+ (\S+) = \?/);
const answer = { iou: 'iu', uei: 'ui', uen: 'un' }[m[2]];
await page.getByLabel('Tu respuesta').fill(m[1] + answer);
await page.getByText('Comprobar').click();
await page.locator('.feedback').waitFor();
check((await page.locator('.feedback').textContent()).includes('✓'), `${m[1]} + ${m[2]} → ${m[1]}${answer} correcto`);
await shot('06-reglas');
await go('#/pinyin');
await page.getByRole('button', { name: /^Marca del tono/ }).click();
await page.locator('.letters button').first().click();
await page.locator('.feedback').waitFor();
check(true, 'ejercicio de la marca responde');
await go('#/pinyin');
await page.getByText('Pinyin ↔ zhuyin').click();
await page.locator('.choice').first().click();
await page.locator('.feedback').waitFor();
check(true, 'ejercicio de zhuyin responde');

console.log('D. Dictado');
await go('#/dictado');
await page.getByText('Palabras', { exact: true }).click();
await page.getByLabel('Tu dictado').fill('ma1 ma5');
await page.getByText('Comprobar').click();
await page.locator('.feedback').waitFor();
check((await page.locator('.syl-grade').count()) >= 1, 'corrige por partes (inicial, final, tono)');
await shot('07-dictado');

console.log('F. Progreso');
await go('#/progreso');
await page.getByText('Mis 5 puntos más flojos').waitFor();
check(await page.getByText('Días seguidos').isVisible(), 'muestra días seguidos');
const tone3 = await page.locator('tr', { hasText: 'Tono 3' }).first().textContent();
check(/\d+%/.test(tone3), 'guarda porcentaje por tono');
await shot('08-progreso');

console.log('Sesión diaria');
await go('#/sesion');
await page.getByText('Empezar').click();
await page.getByText('Bloque 1 de 4').waitFor();
check(true, 'la sesión diaria arranca con 4 bloques');

console.log('Créditos');
await go('#/creditos');
check(await page.getByText('CC BY-SA 3.0').first().isVisible(), 'pantalla de créditos con licencias');

console.log('Sin internet');
await page.goto(URL);
await page.evaluate(async () => {
  const reg = await navigator.serviceWorker.ready;
  return Boolean(reg.active);
});
// Esperar a que el service worker termine de guardar todo
for (let i = 0; i < 60; i++) {
  const n = await page.evaluate(async () => {
    const keys = await caches.keys();
    let total = 0;
    for (const k of keys) total += (await (await caches.open(k)).keys()).length;
    return total;
  });
  if (n >= 2100) break;
  await page.waitForTimeout(1000);
}
await context.setOffline(true);
await page.reload();
await page.getByText('Sesión de hoy').first().waitFor({ timeout: 10000 });
check(true, 'la app abre sin internet');
const offlineAudio = await page.evaluate(async () => {
  try {
    const r = await fetch(document.baseURI.replace(/#.*$/, '') + 'audio/yt/xie4xie5.mp3');
    return r.ok;
  } catch {
    return false;
  }
});
check(offlineAudio, 'los audios funcionan sin internet');
await go('#/tonos');
await page.getByText('Sílabas: 4 tonos').click();
await page.getByRole('button', { name: 'Primer tono' }).click();
await page.locator('.feedback').waitFor();
check(true, 'se puede practicar sin internet');
await context.setOffline(false);

check(errors.length === 0, 'sin errores en la consola' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(failures ? `\n${failures} problema(s)` : '\nTodo bien');
process.exit(failures ? 1 : 0);
