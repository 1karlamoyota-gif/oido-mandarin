# Oído Mandarín 聽力

App web (PWA) para entrenar en el celular, en español:

- **A. Oído de tonos**: sílabas (4 tonos), palabras de dos sílabas (con tono neutro) y cambios de tono (3+3, 一, 不).
- **B. Sonidos parecidos**: con aire / sin aire, j q x · zh ch sh · z c s, ü / u, n / ng, r / l.
- **C. Reglas de pinyin**: y, w, yu, iu/ui/un, ü sin puntos, sílabas que no existen, marca del tono, pinyin ↔ zhuyin.
- **D. Dictado**: sílabas, palabras y frases, corregido por partes (inicial, final, tono).
- **E. Mi voz**: grabo mi voz y veo mi curva de tono junto a la del nativo (A/B y shadowing). Es una guía visual, sin puntajes.
- **H. Conversar**: un tutor con IA (Claude Sonnet 5.5) conversa contigo en mandarín de Taiwán, en situaciones de
  Taipéi o con el tema de tu lección; te corrige con calma y al final te da un resumen. Necesita internet y un servidor
  propio (pasos en `docs/servidor-tutor.md`). La voz del tutor es artificial y está marcada como tal.
- **F. Repaso y progreso**: repetición espaciada, sesión diaria de 35 min, repaso de la noche, prueba de clase y progreso.

Funciona **sin internet** después de abrirla la primera vez. **No usa voz sintética**: solo grabaciones de personas.
El progreso se guarda en el dispositivo (sin cuenta, sin anuncios) y se puede exportar e importar.

## Cómo publicarla gratis en GitHub Pages (paso a paso)

Solo se hace una vez. Después, cada cambio se publica solo.

1. Crea una cuenta gratis en <https://github.com> (si no tienes).
2. Crea un repositorio nuevo: botón **New** → nombre `oido-mandarin` → **Public** → **Create repository**.
   (GitHub Pages gratis necesita que el repositorio sea público. Tus audios y tu progreso NO se suben: viven solo en tu celular.)
3. Sube el código. La forma más fácil: conecta GitHub a Claude (claude.ai → Settings → Connectors → GitHub) y pídele a
   Claude que lo suba a `TU-USUARIO/oido-mandarin`. Otra opción: GitHub Desktop (<https://desktop.github.com>).
4. En el repositorio: **Settings** → **Pages** → en *Source* elige **GitHub Actions**.
5. Ve a la pestaña **Actions** y espera a que "Publicar en GitHub Pages" termine (✓ verde, 2–3 minutos).
6. Tu app queda en: `https://TU-USUARIO.github.io/oido-mandarin/`

## Cómo abrirla en el celular

1. Abre el enlace con **wifi** (la primera vez descarga unos 25 MB de audios).
2. **Android (Chrome)**: menú ⋮ → **Instalar app** o **Agregar a la pantalla principal**.
   **iPhone (Safari)**: botón Compartir → **Agregar a inicio**.
3. Abre la app desde el ícono. Cuando el inicio diga **"✓ Lista para usar sin internet"**, ya funciona sin conexión.

## Tu vocabulario y tus audios

En **Mis palabras y audios**:

- Carga un **CSV** con estas columnas: `caracteres, pinyin, español, lección, archivo de audio`
  (hay una plantilla para descargar). El pinyin puede ir con marcas (`xièxie`) o con números (`xie4 xie5`).
- Carga los **MP3 de tu libro** (solo para tu uso personal; no se publican). Se unen a las palabras por el nombre de archivo.
- **Graba a hablantes nativos** con su permiso; cada audio queda marcado con quién habla.

## Audios y licencias

| Fuente | Qué se usa | Licencia |
| --- | --- | --- |
| [audio-cmn](https://github.com/hugolpz/audio-cmn) · voz de **Chen Wang 王琛** | 1.655 sílabas con tono | CC BY-SA 3.0 (escrita en los metadatos de cada MP3: © 2013 Wang Chen, Lopez Hugo, Vion Nicolas) |
| [audio-cmn](https://github.com/hugolpz/audio-cmn) · voz de **Yue Tan** (Shtooka cmn-caen-tan) | 442 palabras y caracteres | CC BY-SA (el README no dice la versión; Wikimedia Commons indica CC BY-SA 3.0 EE. UU. para esta colección) |
| [CC-CEDICT](https://cc-cedict.org/wiki/) (MDBG, versión 2023-11-07) | Comprobar caracteres, pinyin y notas de Taiwán | CC BY-SA 4.0 (escrita en la cabecera del archivo) |
| Tone Perfect (Michigan State University) | **No se usa**: no se pudieron revisar sus condiciones | — |

Las dos voces son de **China continental**. Las traducciones al español de `data-src/palabras.tsv` se hicieron para esta app
a partir de CC-CEDICT, por eso esa lista se comparte con licencia CC BY-SA 4.0. El código de la app se puede usar libremente.

La curva de tono (parte E) se calcula en el teléfono con el algoritmo YIN (de Cheveigné y Kawahara, 2002), escrito
para esta app (`src/lib/pitch.ts`): la biblioteca `pitchy` fallaba con el final del 4.º tono y `pitchfinder` tiene
licencia GPL. Tu voz no sale del dispositivo.

Se quitaron de los ejercicios de tono 5 sílabas y 8 caracteres cuya curva de tono, medida con `scripts/check_tones.py`,
podría no coincidir con su etiqueta.

## Para programadores

```bash
npm install
npm test            # pruebas de las reglas de pinyin, el dictado, la repetición espaciada y el CSV
npm run dev         # servidor local
npm run build       # versión para publicar (carpeta dist/)
npx vite preview --port 4173 & node tests/e2e/smoke.mjs   # prueba en un navegador emulando un celular
```

Datos: `scripts/build_data.py` copia los audios de un clon de audio-cmn y comprueba `data-src/palabras.tsv`
contra CC-CEDICT. Estructura:

```
src/lib/pinyin/   reglas de pinyin, marcas, zhuyin, corrección del dictado
src/lib/          audio, base de datos (IndexedDB), repetición espaciada, ejercicios
src/components/   tarjetas, dibujo del tono, vistas de cada ejercicio
src/screens/      pantallas
public/audio/     cw/ (Chen Wang) y yt/ (Yue Tan)
tests/            pruebas automáticas
```
