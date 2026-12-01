import { TONE_CONTOUR, TONE_DIGITS } from '../lib/tones';
import type { Tone } from '../lib/pinyin';

/**
 * Dibujo del tono en la escala de 5 niveles (1 = grave, 5 = agudo).
 * `compare` dibuja con línea punteada otro tono (por ejemplo, el que elegiste).
 */
export function ToneContour({
  tones,
  compare,
  width = 260,
  height = 130,
  labels = true,
}: {
  tones: Tone[];
  compare?: Tone[];
  width?: number;
  height?: number;
  labels?: boolean;
}) {
  const padL = 26;
  const padR = 8;
  const padT = 10;
  const padB = labels ? 26 : 10;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const segW = innerW / Math.max(1, tones.length);
  const y = (level: number) => padT + innerH - ((level - 1) / 4) * innerH;

  const path = (t: Tone, i: number, prev?: Tone) => {
    const x0 = padL + i * segW + segW * 0.12;
    const x1 = padL + (i + 1) * segW - segW * 0.12;
    if (t === 5) {
      // Neutro: punto corto; altura aproximada según el tono anterior.
      const lvl = prev === 1 ? 2 : prev === 2 ? 3 : prev === 3 ? 4 : prev === 4 ? 1 : 3;
      const xm = (x0 + x1) / 2;
      return { d: `M ${xm - 6} ${y(lvl)} L ${xm + 6} ${y(lvl)}`, end: [xm + 6, y(lvl)] as const };
    }
    const pts = TONE_CONTOUR[t];
    const step = (x1 - x0) / (pts.length - 1);
    const d = pts.map((lv, k) => `${k === 0 ? 'M' : 'L'} ${x0 + k * step} ${y(lv)}`).join(' ');
    return { d, end: [x1, y(pts[pts.length - 1])] as const };
  };

  return (
    <div className="contour" aria-hidden="true">
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img">
        {[1, 2, 3, 4, 5].map((lv) => (
          <g key={lv}>
            <line
              x1={padL}
              x2={width - padR}
              y1={y(lv)}
              y2={y(lv)}
              stroke="var(--border)"
              strokeWidth={1}
            />
            <text x={4} y={y(lv) + 5} fontSize="13" fill="var(--muted)">
              {lv}
            </text>
          </g>
        ))}
        {compare?.map((t, i) => {
          const p = path(t, i, compare[i - 1]);
          return (
            <path
              key={'c' + i}
              d={p.d}
              fill="none"
              stroke="var(--muted)"
              strokeWidth={4}
              strokeDasharray="6 6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        })}
        {tones.map((t, i) => {
          const p = path(t, i, tones[i - 1]);
          return (
            <g key={i}>
              <path
                d={p.d}
                fill="none"
                stroke={`var(--t${t})`}
                strokeWidth={6}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {t !== 5 && <circle cx={p.end[0]} cy={p.end[1]} r={5} fill={`var(--t${t})`} />}
              {labels && (
                <text
                  x={padL + i * segW + segW / 2}
                  y={height - 6}
                  fontSize="14"
                  textAnchor="middle"
                  fill="var(--muted)"
                >
                  {t === 5 ? 'neutro' : `${t}: ${TONE_DIGITS[t]}`}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
