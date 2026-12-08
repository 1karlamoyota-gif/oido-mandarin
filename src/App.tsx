import { useEffect, useState } from 'react';
import { useAppData } from './lib/appdata';
import { stopAudio } from './lib/audio';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DictationScreen, PairsScreen, PinyinScreen, TonesScreen } from './screens/Modules';
import { ClassTestScreen, NightScreen, SessionScreen } from './screens/Session';
import { ProgressScreen } from './screens/Progress';
import { LibraryScreen } from './screens/LibraryScreen';
import { VoiceScreen } from './screens/VoiceScreen';
import { ConversationScreen } from './screens/ConversationScreen';
import { CreditsScreen, HelpScreen, HomeScreen, SettingsScreen } from './screens/Other';

const ROUTES: Record<string, { title: string; el: () => React.ReactElement }> = {
  '': { title: 'Oído Mandarín 聽力', el: () => <HomeScreen /> },
  sesion: { title: 'Sesión de hoy', el: () => <SessionScreen /> },
  noche: { title: 'Repaso de la noche', el: () => <NightScreen /> },
  tonos: { title: 'A. Oído de tonos', el: () => <TonesScreen /> },
  pares: { title: 'B. Sonidos parecidos', el: () => <PairsScreen /> },
  pinyin: { title: 'C. Reglas de pinyin', el: () => <PinyinScreen /> },
  dictado: { title: 'D. Dictado', el: () => <DictationScreen /> },
  voz: { title: 'E. Mi voz y mi curva de tono', el: () => <VoiceScreen /> },
  conversar: { title: 'H. Conversar con un tutor', el: () => <ConversationScreen /> },
  prueba: { title: 'Prueba de clase', el: () => <ClassTestScreen /> },
  progreso: { title: 'Mi progreso', el: () => <ProgressScreen /> },
  biblioteca: { title: 'Mis palabras y audios', el: () => <LibraryScreen /> },
  ajustes: { title: 'Ajustes', el: () => <SettingsScreen /> },
  creditos: { title: 'Créditos y licencias', el: () => <CreditsScreen /> },
  ayuda: { title: 'Ayuda', el: () => <HelpScreen /> },
};

function useHashRoute(): string {
  const read = () => location.hash.replace(/^#\/?/, '').split('?')[0];
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => {
      stopAudio();
      setRoute(read());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export default function App() {
  const route = useHashRoute();
  const { lib, error } = useAppData();
  const r = ROUTES[route] ?? ROUTES[''];
  return (
    <div className="app">
      <header className="topbar">
        {route !== '' && (
          <a className="icon-btn" href="#/" aria-label="Inicio" style={{ display: 'grid', placeItems: 'center', textDecoration: 'none' }}>
            ←
          </a>
        )}
        <h1>{r.title}</h1>
      </header>
      {error ? <div className="note">{error}</div> : lib ? (
        <main key={route}>
          <ErrorBoundary>{r.el()}</ErrorBoundary>
        </main>
      ) : <p>Cargando…</p>}
    </div>
  );
}
