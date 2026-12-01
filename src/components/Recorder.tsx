import { useCallback, useEffect, useRef, useState } from 'react';

function pickMime(): string {
  const options = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/aac', 'audio/ogg;codecs=opus'];
  for (const m of options) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(m)) return m;
  }
  return '';
}

/** Micrófono: start() empieza a grabar; stop() devuelve el audio grabado. */
export function useRecorder(maxSeconds = 15) {
  const [recording, setRecording] = useState(false);
  const [secs, setSecs] = useState(0);
  const [error, setError] = useState('');
  const rec = useRef<MediaRecorder | null>(null);
  const done = useRef<((b: Blob | null) => void) | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const stop = useCallback((): Promise<Blob | null> => {
    window.clearInterval(timer.current);
    return new Promise((resolve) => {
      const r = rec.current;
      if (!r || r.state === 'inactive') return resolve(null);
      done.current = resolve;
      r.stop();
    });
  }, []);

  const start = useCallback(async (): Promise<boolean> => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Este navegador no permite grabar. Prueba con Chrome (Android) o Safari (iPhone) actualizados.');
      return false;
    }
    try {
      // Sin "mejoras" automáticas: alteran la voz y la curva de tono.
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      const mime = pickMime();
      const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        const blob = chunks.length ? new Blob(chunks, { type: r.mimeType || mime || 'audio/webm' }) : null;
        done.current?.(blob);
        done.current = null;
      };
      r.start();
      rec.current = r;
      setRecording(true);
      setSecs(0);
      const t0 = Date.now();
      timer.current = window.setInterval(() => {
        const s = Math.floor((Date.now() - t0) / 1000);
        setSecs(s);
        if (s >= maxSeconds) void stop();
      }, 250);
      return true;
    } catch {
      setError('No tengo permiso para usar el micrófono. Revisa los permisos del navegador.');
      return false;
    }
  }, [maxSeconds, stop]);

  useEffect(
    () => () => {
      window.clearInterval(timer.current);
      if (rec.current && rec.current.state !== 'inactive') rec.current.stop();
    },
    [],
  );
  return { start, stop, recording, secs, error };
}

/** Botón de grabar / parar. */
export function Recorder({ onRecorded, maxSeconds = 15, label = '🎙️ Grabar' }: { onRecorded: (b: Blob) => void; maxSeconds?: number; label?: string }) {
  const { start, stop, recording, secs, error } = useRecorder(maxSeconds);
  return (
    <div>
      {!recording ? (
        <button className="btn block" onClick={() => void start()}>
          {label}
        </button>
      ) : (
        <button
          className="btn primary block"
          onClick={async () => {
            const b = await stop();
            if (b) onRecorded(b);
          }}
        >
          ⏹ Parar ({secs} s)
        </button>
      )}
      {error && <div className="note">{error}</div>}
    </div>
  );
}
