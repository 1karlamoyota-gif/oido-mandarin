import { toLevel, type PitchTrack, type Range } from '../lib/pitch';

export interface PlotLine {
  track: PitchTrack;
  range: Range;
  color: string;
  dashed?: boolean;
  label: string;
}

/**
 * Curvas de tono sobre la escala de 5 niveles. Cada curva se ajusta al rango
 * de voz de quien habla, y al mismo ancho (el tiempo va de 0 a 1), para poder
 * comparar la FORMA aunque una voz sea más grave o más lenta.
 */
export function PitchPlot({ lines, width = 320, height = 170 }: { lines: PlotLine[]; width?: number; height?: number }) {
  const padL = 24;
  const padR = 8;
  const padT = 10;
  const padB = 10;
  const iw = width - padL - padR;
  const ih = height - padT - padB;
  const y = (lv: number) => padT + ih - ((lv - 1) / 4) * ih;
  const paths = lines.map((l) => {
    const dur = l.track.duration || 1;
    let d = '';
    let pen = false;
    l.track.st.forEach((v, i) => {
      if (v === null) {
        pen = false;
        return;
      }
      const x = padL + (l.track.times[i] / dur) * iw;
      d += `${pen ? 'L' : 'M'} ${x.toFixed(1)} ${y(toLevel(v, l.range)).toFixed(1)} `;
      pen = true;
    });
    return d;
  });
  return (
    <div className="contour">
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Curvas de tono">
        {[1, 2, 3, 4, 5].map((lv) => (
          <g key={lv}>
            <line x1={padL} x2={width - padR} y1={y(lv)} y2={y(lv)} stroke="var(--border)" />
            <text x={4} y={y(lv) + 5} fontSize="13" fill="var(--muted)">
              {lv}
            </text>
          </g>
        ))}
        {paths.map((d, i) => (
          <path
            key={i}
            d={d}
            fill="none"
            stroke={lines[i].color}
            strokeWidth={lines[i].dashed ? 3.5 : 5}
            strokeDasharray={lines[i].dashed ? '7 5' : undefined}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
      </svg>
      <div className="row small" style={{ justifyContent: 'center', gap: 16 }}>
        {lines.map((l) => (
          <span key={l.label}>
            <svg width="26" height="8" aria-hidden="true">
              <line x1="0" x2="26" y1="4" y2="4" stroke={l.color} strokeWidth="4" strokeDasharray={l.dashed ? '6 4' : undefined} />
            </svg>{' '}
            {l.label}
          </span>
        ))}
      </div>
    </div>
  );
}
