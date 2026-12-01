import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { allCards } from './db';
import { loadLibrary, type Library } from './content';
import type { Card } from './srs';

interface AppData {
  lib: Library | null;
  cards: Map<string, Card>;
  reload: () => Promise<void>;
  error: string | null;
}

const Ctx = createContext<AppData>({ lib: null, cards: new Map(), reload: async () => undefined, error: null });

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [lib, setLib] = useState<Library | null>(null);
  const [cards, setCards] = useState<Map<string, Card>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      const [l, c] = await Promise.all([loadLibrary(), allCards()]);
      setLib(l);
      setCards(c);
    } catch (e) {
      console.error(e);
      setError(
        'No se pudo abrir el almacenamiento del navegador. Si estás en modo privado/incógnito, ábrela en una ventana normal.',
      );
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  return <Ctx.Provider value={{ lib, cards, reload, error }}>{children}</Ctx.Provider>;
}

export function useAppData(): AppData {
  return useContext(Ctx);
}
