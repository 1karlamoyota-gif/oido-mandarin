import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { AppDataProvider } from './lib/appdata';
import { kvSet } from './lib/db';
import { SettingsProvider } from './lib/settings';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SettingsProvider>
      <AppDataProvider>
        <App />
      </AppDataProvider>
    </SettingsProvider>
  </StrictMode>,
);

// Modo sin internet: el service worker guarda la app y todos los audios.
registerSW({
  immediate: true,
  onOfflineReady() {
    void kvSet('offlineReady', true);
  },
  onRegisteredSW(_url, reg) {
    // Si ya había un service worker activo, la app ya está guardada.
    if (reg?.active) void kvSet('offlineReady', true);
  },
});

// Pedir al navegador que no borre los datos guardados.
if (navigator.storage?.persist) void navigator.storage.persist().catch(() => undefined);
