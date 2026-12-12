import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { kvGet, kvSet } from './db';
import { setAudioMode, type AudioMode } from './audio';

export interface Settings {
  theme: 'auto' | 'light' | 'dark';
  toneColors: boolean;
  showZhuyin: boolean;
  autoplay: boolean;
  audioMode: AudioMode;
  minutes: { tones: number; pairs: number; rules: number; dictation: number; night: number };
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'auto',
  toneColors: true,
  showZhuyin: false,
  autoplay: true,
  audioMode: 'webaudio',
  minutes: { tones: 10, pairs: 10, rules: 5, dictation: 10, night: 5 },
};

interface Ctx {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
}

const SettingsContext = createContext<Ctx>({ settings: DEFAULT_SETTINGS, update: () => undefined });

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  useEffect(() => {
    void kvGet<Partial<Settings>>('settings', {}).then((s) =>
      setSettings({ ...DEFAULT_SETTINGS, ...s, minutes: { ...DEFAULT_SETTINGS.minutes, ...(s.minutes ?? {}) } }),
    );
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'auto') delete root.dataset.theme;
    else root.dataset.theme = settings.theme;
    root.classList.toggle('no-tone-colors', !settings.toneColors);
  }, [settings.theme, settings.toneColors]);
  useEffect(() => setAudioMode(settings.audioMode), [settings.audioMode]);
  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      void kvSet('settings', next);
      return next;
    });
  }, []);
  return <SettingsContext.Provider value={{ settings, update }}>{children}</SettingsContext.Provider>;
}

export function useSettings(): Ctx {
  return useContext(SettingsContext);
}
