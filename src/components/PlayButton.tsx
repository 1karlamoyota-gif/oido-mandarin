import { useState } from 'react';
import { playSequence, unlockAudio } from '../lib/audio';

export function PlayButton({
  srcs,
  label = '🔊 Escuchar',
  gapMs,
  className = 'btn play',
}: {
  srcs: string[];
  label?: string;
  gapMs?: number;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (srcs.length === 0 || srcs.some((s) => !s)) {
    return <div className="note">Sin audio</div>;
  }
  return (
    <>
      <button
        className={className}
        disabled={busy}
        onClick={async () => {
          unlockAudio();
          setBusy(true);
          setErr(null);
          try {
            await playSequence(srcs, gapMs);
          } catch (e) {
            setErr(e instanceof Error ? e.message : 'No se pudo reproducir.');
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? '🔊 …' : label}
      </button>
      {err && <div className="note">{err}</div>}
    </>
  );
}
