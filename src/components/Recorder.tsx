import { useEffect, useRef, useState } from 'react';

function pickMime(): string {
  const options = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/aac', 'audio/ogg;codecs=opus'];
  for (const m of options) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(m)) return m;
  }
  return '';
}

/** Grabadora con el micrófono. Devuelve el audio grabado (Blob). */
export function Recorder({ onRecorded, maxSeconds = 15 }: { onRecorded: (b: Blob) => void; maxSeconds?: number }) {
  const [state, setState] = useState<'idle' | 'rec' | 'error'>('idle');
  const [err, setErr] = useState('');
  const [secs, setSecs] = useState(0);
  const recRef = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => stop(), []);

  async function start() {
    setErr('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setState('error');
      setErr('Este navegador no permite grabar. Prueba con Chrome (Android) o Safari (iPhone) actualizados.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = pickMime();
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' });
        if (blob.size > 0) onRecorded(blob);
      };
      rec.start();
      recRef.current = rec;
      setState('rec');
      setSecs(0);
      const t0 = Date.now();
      timer.current = window.setInterval(() => {
        const s = Math.floor((Date.now() - t0) / 1000);
        setSecs(s);
        if (s >= maxSeconds) stop();
      }, 250);
    } catch {
      setState('error');
      setErr('No tengo permiso para usar el micrófono. Revisa los permisos del navegador.');
    }
  }

  function stop() {
    window.clearInterval(timer.current);
    if (recRef.current && recRef.current.state !== 'inactive') recRef.current.stop();
    recRef.current = null;
    setState((s) => (s === 'rec' ? 'idle' : s));
  }

  return (
    <div>
      {state !== 'rec' ? (
        <button className="btn block" onClick={start}>
          🎙️ Grabar
        </button>
      ) : (
        <button className="btn primary block" onClick={stop}>
          ⏹ Parar ({secs} s)
        </button>
      )}
      {err && <div className="note">{err}</div>}
    </div>
  );
}
