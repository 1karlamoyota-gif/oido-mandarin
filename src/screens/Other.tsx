import { useEffect, useState } from 'react';
import { useAppData } from '../lib/appdata';
import { downloadBlob, exportBackup, importBackup } from '../lib/backup';
import { db, kvGet } from '../lib/db';
import { useSettings } from '../lib/settings';
import { loadStats, streak } from '../lib/stats';
import { dayKey } from '../lib/util';
import meta from '../data/meta.json';

// ---------------------------------------------------------------------------
export function HomeScreen() {
  const { settings } = useSettings();
  const [info, setInfo] = useState<{ streak: number; today: number; offline: boolean } | null>(null);
  useEffect(() => {
    void (async () => {
      const { days } = await loadStats();
      const offline = await kvGet<boolean>('offlineReady', false);
      setInfo({ streak: streak(days), today: days[dayKey()]?.n ?? 0, offline });
    })();
  }, []);
  const m = settings.minutes;
  const total = m.tones + m.pairs + m.rules + m.dictation;
  return (
    <div>
      <div className="row small muted" style={{ justifyContent: 'space-between' }}>
        <span>🔥 {info?.streak ?? 0} días seguidos</span>
        <span>Hoy: {info?.today ?? 0} respuestas</span>
      </div>
      <a className="btn primary block" href="#/sesion" style={{ marginTop: 10, minHeight: 72, fontSize: '1.2rem' }}>
        ▶ Sesión de hoy ({total} min)
      </a>
      <a className="btn block" href="#/noche" style={{ marginTop: 10 }}>
        🌙 Repaso antes de dormir ({m.night} min)
      </a>
      <h2>Practicar por partes</h2>
      <div className="grid">
        <a className="tile" href="#/tonos">
          <b>A. Oído de tonos</b>
          <span>Sílabas, palabras, neutro y cambios de tono</span>
        </a>
        <a className="tile" href="#/pares">
          <b>B. Sonidos parecidos</b>
          <span>b/p, j/zh/z, ü/u, n/ng, r/l</span>
        </a>
        <a className="tile" href="#/pinyin">
          <b>C. Reglas de pinyin</b>
          <span>y/w, ü, iu/ui/un, marca del tono, zhuyin</span>
        </a>
        <a className="tile" href="#/dictado">
          <b>D. Dictado</b>
          <span>Sílabas, palabras y frases</span>
        </a>
        <a className="tile" href="#/voz">
          <b>E. Mi voz</b>
          <span>Mi curva de tono junto a la del nativo; shadowing</span>
        </a>
        <a className="tile" href="#/conversar">
          <b>H. Conversar</b>
          <span>Con un tutor (IA) en situaciones de Taipéi · necesita internet</span>
        </a>
        <a className="tile" href="#/prueba">
          <b>Prueba de clase</b>
          <span>20 preguntas de un tema</span>
        </a>
        <a className="tile" href="#/progreso">
          <b>F. Mi progreso</b>
          <span>Aciertos, días seguidos, puntos flojos</span>
        </a>
        <a className="tile" href="#/biblioteca">
          <b>Mis palabras y audios</b>
          <span>CSV, MP3 del libro, grabar nativos</span>
        </a>
        <a className="tile" href="#/ajustes">
          <b>Ajustes</b>
          <span>Modo oscuro, colores, copia de seguridad</span>
        </a>
      </div>
      <div className="row" style={{ marginTop: 16 }}>
        <a className="btn small" href="#/ayuda">
          ❓ Cómo usar e instalar
        </a>
        <a className="btn small" href="#/creditos">
          📜 Créditos y licencias
        </a>
      </div>
      <p className="small muted" style={{ marginTop: 12 }}>
        {info?.offline ? '✓ Lista para usar sin internet.' : 'Preparando el modo sin internet… (déjala abierta un momento con wifi la primera vez)'}
      </p>
      <p className="small muted">Todos los ejercicios usan solo grabaciones de personas. No hay voz sintética.</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
export function SettingsScreen() {
  const { settings, update } = useSettings();
  const { reload } = useAppData();
  const [msg, setMsg] = useState('');
  const [withAudio, setWithAudio] = useState(false);
  const minutes = settings.minutes;
  const setMin = (k: keyof typeof minutes, v: number) => update({ minutes: { ...minutes, [k]: Math.max(0, Math.min(60, v || 0)) } });
  return (
    <div>
      {msg && <div className="note">{msg}</div>}
      <h2>Pantalla</h2>
      <label className="check">
        Tema:
        <select value={settings.theme} onChange={(e) => update({ theme: e.target.value as 'auto' })}>
          <option value="auto">Como el teléfono</option>
          <option value="light">Claro</option>
          <option value="dark">Oscuro</option>
        </select>
      </label>
      <label className="check">
        <input type="checkbox" checked={settings.toneColors} onChange={(e) => update({ toneColors: e.target.checked })} />
        Colores de los tonos (<span className="t1">1 rojo</span>, <span className="t2">2 naranja</span>,{' '}
        <span className="t3">3 verde</span>, <span className="t4">4 azul</span>, <span className="t5">neutro gris</span>)
      </label>
      <label className="check">
        <input type="checkbox" checked={settings.showZhuyin} onChange={(e) => update({ showZhuyin: e.target.checked })} />
        Mostrar zhuyin siempre
      </label>
      <label className="check">
        <input type="checkbox" checked={settings.autoplay} onChange={(e) => update({ autoplay: e.target.checked })} />
        Reproducir el audio automáticamente
      </label>

      <h2>Audio</h2>
      <label className="check">
        <input
          type="checkbox"
          checked={settings.audioMode === 'media'}
          onChange={(e) => update({ audioMode: e.target.checked ? 'media' : 'webaudio' })}
        />
        Modo de audio alternativo
      </label>
      <p className="small muted">
        Si en tu celular los audios se cortan o suenan con chasquidos, prueba activarlo. Usa el reproductor normal del
        navegador (el volumen no se iguala entre grabaciones).
      </p>

      <h2>Sesión diaria (minutos)</h2>
      {(
        [
          ['tones', 'Tonos'],
          ['pairs', 'Sonidos parecidos'],
          ['rules', 'Reglas de pinyin'],
          ['dictation', 'Dictado'],
          ['night', 'Repaso de la noche'],
        ] as const
      ).map(([k, label]) => (
        <label key={k} className="check" style={{ justifyContent: 'space-between' }}>
          {label}
          <input type="number" min={0} max={60} value={minutes[k]} onChange={(e) => setMin(k, Number(e.target.value))} style={{ width: 80 }} />
        </label>
      ))}

      <h2>Copia de seguridad</h2>
      <p className="small">
        Tu progreso se guarda solo en este dispositivo. Exporta una copia de vez en cuando (por ejemplo, a Google Drive).
        También sirve para pasar todo de la laptop al celular: exporta en la laptop e importa en el celular. La copia
        incluye la dirección y el código de tu servidor del tutor: no la compartas.
      </p>
      <label className="check">
        <input type="checkbox" checked={withAudio} onChange={(e) => setWithAudio(e.target.checked)} />
        Incluir mis audios (el archivo será más grande)
      </label>
      <div className="row">
        <button
          className="btn"
          onClick={async () => {
            const b = await exportBackup(withAudio);
            downloadBlob(b, `oido-mandarin-${dayKey()}.json`);
            setMsg('Copia exportada.');
          }}
        >
          ⬇️ Exportar
        </button>
        <label className="btn">
          ⬆️ Importar
          <input
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (!confirm('Importar reemplaza tu progreso actual por el de la copia. ¿Seguir?')) return;
              try {
                const r = await importBackup(await f.text());
                await reload();
                setMsg(`Copia importada: ${r.cards} tarjetas${r.audio ? `, ${r.audio} audios` : ''}.`);
              } catch (err) {
                setMsg('No se pudo importar: ' + (err instanceof Error ? err.message : String(err)));
              }
            }}
          />
        </label>
      </div>

      <h2>Empezar de cero</h2>
      <button
        className="btn small"
        onClick={async () => {
          if (!confirm('¿Borrar TODO el progreso, tus palabras y tus audios de este dispositivo?')) return;
          const d = await db();
          for (const s of ['cards', 'kv', 'attempts', 'userItems', 'userAudio'] as const) await d.clear(s);
          await reload();
          setMsg('Todo borrado.');
        }}
      >
        🗑 Borrar todo
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
export function CreditsScreen() {
  return (
    <div>
      <p>Esta app no tiene cuenta ni anuncios. Usa estos materiales abiertos:</p>
      <div className="card">
        <h3>Sílabas grabadas — voz de Chen Wang (王琛)</h3>
        <p>
          {meta.syllables} sílabas con tono (de las 1.707 de la colección; se quitaron interjecciones y sílabas dialectales). Mujer de
          Jiangsu, China (según los metadatos de cada archivo).
        </p>
        <p>
          © 2013 Wang Chen, Lopez Hugo, Vion Nicolas. Licencia{' '}
          <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer">
            CC BY-SA 3.0
          </a>{' '}
          (indicada dentro de cada MP3). Fuente:{' '}
          <a href="https://github.com/hugolpz/audio-cmn" target="_blank" rel="noreferrer">
            audio-cmn
          </a>{' '}
          (Hugo Lopez, PLIDAM, INALCO; programa de grabación: Nicolas Vion). Cambios: solo se renombraron los archivos.
          Seis grabaciones fueron reparadas de ruidos por colaboradores de audio-cmn.
        </p>
      </div>
      <div className="card">
        <h3>Palabras grabadas — voz de Yue Tan</h3>
        <p>
          {meta.withAudio} palabras y caracteres de la colección cmn-caen-tan del proyecto Shtooka, distribuida por{' '}
          <a href="https://github.com/hugolpz/audio-cmn" target="_blank" rel="noreferrer">
            audio-cmn
          </a>
          .
        </p>
        <p>
          © Yue Tan. Licencia CC BY-SA. El README de audio-cmn dice "CC-by-sa" sin versión; las páginas de Wikimedia
          Commons de esta misma colección indican{' '}
          <a href="https://creativecommons.org/licenses/by-sa/3.0/us/" target="_blank" rel="noreferrer">
            CC BY-SA 3.0 (EE. UU.)
          </a>
          . No se pudo abrir el archivo original de Shtooka para confirmar la versión. Cambios: solo se renombraron los
          archivos.
        </p>
      </div>
      <div className="card">
        <h3>Diccionario — CC-CEDICT</h3>
        <p>
          Para comprobar caracteres tradicionales, pinyin y las notas de pronunciación de Taiwán. Versión del{' '}
          {String(meta.cedictDate).slice(0, 10)}. Publicado por MDBG. Licencia{' '}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">
            CC BY-SA 4.0
          </a>
          . <a href="https://cc-cedict.org/wiki/" target="_blank" rel="noreferrer">cc-cedict.org</a>
        </p>
        <p className="small">
          Ojo: CC-CEDICT marca solo algunas diferencias de Taiwán. Muchas no están marcadas (por ejemplo, el tono neutro,
          que en Taiwán se usa menos). Si tu libro dice otra cosa, sigue a tu libro.
        </p>
      </div>
      <div className="card">
        <h3>Traducciones al español</h3>
        <p>
          Hechas para esta app a partir de las definiciones en inglés de CC-CEDICT. Por eso la lista de palabras
          (data-src/palabras.tsv) se comparte con la misma licencia, CC BY-SA 4.0.
        </p>
      </div>
      <div className="card">
        <h3>No usado: Tone Perfect (Michigan State University)</h3>
        <p className="small">
          No se pudieron revisar sus condiciones de uso (la página no fue accesible desde aquí), así que no se usa. Si
          revisas sus condiciones y lo permiten, se puede agregar.
        </p>
      </div>
      <div className="card">
        <h3>Conversación (parte H)</h3>
        <p className="small">
          El tutor es Claude Sonnet 5.5 (Anthropic), a través de tu propio servidor. Su voz es una voz artificial de tu
          celular y el reconocimiento de tu voz lo hace el navegador (Google en Chrome, Apple en Safari). Solo se usan en
          la conversación, nunca en los ejercicios.
        </p>
      </div>
      <div className="card">
        <h3>Tus audios</h3>
        <p className="small">
          Los MP3 de tu libro y las grabaciones que hagas se guardan solo en tu dispositivo y no se publican.
        </p>
      </div>
      <div className="card">
        <h3>Programas</h3>
        <p className="small">
          React, Vite, idb y Workbox (licencias MIT). La curva de tono usa el algoritmo YIN (de Cheveigné y Kawahara,
          2002), escrito para esta app.
        </p>
      </div>
      <div className="card">
        <h3>Investigación en la que se basa</h3>
        <ul className="small">
          <li>
            Wang, Y., Spence, M. M., Jongman, A. y Sereno, J. A. (1999). Training American listeners to perceive Mandarin
            tones. <i>Journal of the Acoustical Society of America</i>, 106(6), 3649–3658.
          </li>
          <li>
            Lee, J., Jang, J. y Plonsky, L. (2015). The effectiveness of second language pronunciation instruction: A
            meta-analysis. <i>Applied Linguistics</i>, 36(3), 345–366.
          </li>
        </ul>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
export function HelpScreen() {
  return (
    <div>
      <h2>Instalar en el celular</h2>
      <div className="card">
        <h3>Android (Chrome)</h3>
        <ol>
          <li>Abre el enlace de la app en Chrome, con wifi.</li>
          <li>Toca el menú ⋮ (arriba a la derecha).</li>
          <li>Toca "Instalar app" o "Agregar a la pantalla principal".</li>
        </ol>
        <h3>iPhone (Safari)</h3>
        <ol>
          <li>Abre el enlace en Safari, con wifi.</li>
          <li>Toca el botón Compartir (el cuadrado con flecha).</li>
          <li>Toca "Agregar a inicio".</li>
        </ol>
        <p className="small">
          La primera vez la app descarga todos los audios (unos 25 MB). Cuando en el inicio diga "✓ Lista para usar sin
          internet", ya funciona sin conexión. En iPhone, usa siempre el ícono de la pantalla de inicio: así iOS no borra
          tu progreso.
        </p>
      </div>
      <h2>Cómo funciona</h2>
      <div className="card">
        <ul>
          <li>
            <b>Muchas voces y corrección inmediata.</b> Después de cada respuesta ves si acertaste, por qué, y puedes
            comparar lo que elegiste con lo correcto.
          </li>
          <li>
            <b>Primero respondes, después ves la respuesta.</b> Los caracteres y el pinyin aparecen después de responder.
          </li>
          <li>
            <b>Repetición espaciada.</b> Lo que fallas vuelve en unos minutos y esa noche. Lo que aciertas vuelve cada vez
            más tarde (1, 2, 4, 8… días).
          </li>
          <li>
            <b>Sesiones cortas cada día</b>, más 5 minutos antes de dormir.
          </li>
        </ul>
      </div>
      <h2>Sobre los audios</h2>
      <div className="card">
        <p>
          Solo se usan grabaciones de personas. Si un ítem no tiene grabación, la app dice "sin audio" y pasa al
          siguiente.
        </p>
        <p>
          Las dos voces incluidas son de China continental. El mandarín de Taiwán suena un poco distinto (por ejemplo, usa
          menos el tono neutro y zh/ch/sh suenan más suaves). Por eso conviene agregar voces de Taiwán: los MP3 de tu
          libro y grabaciones de tu profesora o compañeros (con su permiso), en "Mis palabras y audios".
        </p>
      </div>
      <h2>Consejos</h2>
      <div className="card">
        <ul>
          <li>Usa audífonos.</li>
          <li>Si en iPhone no oyes nada, sube el volumen y revisa el botón de silencio.</li>
          <li>Exporta una copia de seguridad una vez por semana (Ajustes).</li>
        </ul>
      </div>
    </div>
  );
}
