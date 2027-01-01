import type { BacPoint, BacSummary, DrinkEntry, WaterEntry } from '../core/types';
import { formatPermille, formatTime } from '../core/format';

interface BacChartProps {
  summary: BacSummary;
  drinks: DrinkEntry[];
  waters: WaterEntry[];
  nowMs: number;
  /** If true, renders entire curve as historical (solid). */
  isPast?: boolean;
  /** Optional "Noch einer?" preview summary. */
  previewSummary?: BacSummary | null;
  height?: number;
}

function sampleMidAt(points: BacPoint[], targetMs: number): number {
  if (points.length === 0) return 0;
  if (targetMs <= points[0].t) return points[0].mid;
  if (targetMs >= points[points.length - 1].t) return points[points.length - 1].mid;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (targetMs >= a.t && targetMs <= b.t) {
      const f = (targetMs - a.t) / (b.t - a.t || 1);
      return a.mid + (b.mid - a.mid) * f;
    }
  }
  return 0;
}

function toPolyline(points: BacPoint[], getX: (t: number) => number, getY: (v: number) => number, key: 'low' | 'mid' | 'high'): string {
  return points.map((p) => `${getX(p.t).toFixed(1)},${getY(p[key]).toFixed(1)}`).join(' ');
}

export function BacChart({
  summary,
  drinks,
  waters,
  nowMs,
  isPast = false,
  previewSummary = null,
  height = 240,
}: BacChartProps) {
  const width = 440;
  const padLeft = 36;
  const padRight = 14;
  const padTop = 18;
  const padBottom = 30;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const basePts = summary.points;
  const allPts = previewSummary ? [...basePts, ...previewSummary.points] : basePts;

  const minT = allPts.length > 0 ? Math.min(...allPts.map((p) => p.t)) : nowMs - 3_600_000;
  const maxT = allPts.length > 0 ? Math.max(...allPts.map((p) => p.t)) : nowMs + 3_600_000;
  const spanT = Math.max(60_000, maxT - minT);

  const rawMaxY = allPts.reduce((m, p) => Math.max(m, p.high), 0);
  const yStep = rawMaxY <= 1.2 ? 0.5 : rawMaxY <= 2.4 ? 0.5 : 1.0;
  const maxY = Math.max(1.0, Math.ceil((rawMaxY + 0.15) / yStep) * yStep);

  const getX = (t: number) => padLeft + ((t - minT) / spanT) * innerW;
  const getY = (v: number) => padTop + innerH - (Math.max(0, v) / maxY) * innerH;

  // Grid ticks
  const yTicks: number[] = [];
  for (let y = 0; y <= maxY + 0.001; y += yStep) {
    yTicks.push(Number(y.toFixed(2)));
  }

  const xTickCount = 4;
  const xTicks: number[] = [];
  for (let i = 0; i <= xTickCount; i++) {
    xTicks.push(minT + (spanT * i) / xTickCount);
  }

  // Band polygon (high forward, low reverse)
  const bandPath =
    basePts.length >= 2
      ? `M ${basePts.map((p) => `${getX(p.t).toFixed(1)},${getY(p.high).toFixed(1)}`).join(' L ')} L ${[...basePts]
          .reverse()
          .map((p) => `${getX(p.t).toFixed(1)},${getY(p.low).toFixed(1)}`)
          .join(' L ')} Z`
      : '';

  // Split curve into past (solid) and forecast (dashed)
  const cutoff = isPast ? maxT + 1 : nowMs;
  const pastPts = basePts.filter((p) => p.t <= cutoff);
  const futurePts = basePts.filter((p) => p.t >= cutoff);

  if (!isPast && basePts.length >= 2 && cutoff > minT && cutoff < maxT) {
    const midAtNow = sampleMidAt(basePts, cutoff);
    const joinPoint: BacPoint = { t: cutoff, low: midAtNow, mid: midAtNow, high: midAtNow };
    pastPts.push(joinPoint);
    futurePts.unshift(joinPoint);
  }

  const showNowLine = !isPast && nowMs >= minT && nowMs <= maxT;
  const nowX = getX(nowMs);
  const nowY = getY(sampleMidAt(basePts, nowMs));

  return (
    <div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        role="img"
        aria-label="Verlauf des geschätzten Blutalkohols"
        style={{ display: 'block', overflow: 'visible' }}
      >
        {/* Horizontal grid lines */}
        {yTicks.map((yVal) => {
          const y = getY(yVal);
          return (
            <g key={yVal}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke={yVal === 0 ? '#453f39' : '#26231f'}
                strokeWidth={1}
              />
              <text
                x={padLeft - 6}
                y={y + 4}
                textAnchor="end"
                fill="#756d65"
                fontSize="10"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {formatPermille(yVal).replace(',00', ',0')}
              </text>
            </g>
          );
        })}

        {/* Uncertainty range band */}
        {bandPath && <path d={bandPath} fill="rgba(217, 138, 60, 0.16)" />}

        {/* Optional preview ghost curve */}
        {previewSummary && previewSummary.points.length >= 2 && (
          <polyline
            fill="none"
            stroke="#f3ede6"
            strokeWidth={1.6}
            strokeDasharray="4 4"
            opacity={0.65}
            points={toPolyline(previewSummary.points, getX, getY, 'mid')}
          />
        )}

        {/* Past curve (solid) */}
        {pastPts.length >= 2 && (
          <polyline
            fill="none"
            stroke="#d98a3c"
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
            points={toPolyline(pastPts, getX, getY, 'mid')}
          />
        )}

        {/* Forecast curve (dashed) */}
        {futurePts.length >= 2 && (
          <polyline
            fill="none"
            stroke="#d98a3c"
            strokeWidth={2.2}
            strokeDasharray="5 5"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={0.85}
            points={toPolyline(futurePts, getX, getY, 'mid')}
          />
        )}

        {/* Current time vertical marker */}
        {showNowLine && (
          <g>
            <line
              x1={nowX}
              x2={nowX}
              y1={padTop}
              y2={padTop + innerH}
              stroke="#756d65"
              strokeWidth={1}
              strokeDasharray="2 3"
            />
            <circle cx={nowX} cy={nowY} r={4.5} fill="#f3ede6" stroke="#121110" strokeWidth={1.5} />
          </g>
        )}

        {/* Drink markers on curve */}
        {drinks.map((d) => {
          if (d.timestamp < minT || d.timestamp > maxT) return null;
          const x = getX(d.timestamp);
          const y = getY(sampleMidAt(basePts, d.timestamp));
          return (
            <circle
              key={d.id}
              cx={x}
              cy={y}
              r={3.5}
              fill="#d98a3c"
              stroke="#121110"
              strokeWidth={1.2}
            >
              <title>{`${d.name} (${formatTime(d.timestamp)})`}</title>
            </circle>
          );
        })}

        {/* Water markers along baseline */}
        {waters.map((w) => {
          if (w.timestamp < minT || w.timestamp > maxT) return null;
          const x = getX(w.timestamp);
          const y = padTop + innerH - 3;
          return (
            <circle
              key={w.id}
              cx={x}
              cy={y}
              r={3.2}
              fill="#86a7b8"
              stroke="#121110"
              strokeWidth={1}
            >
              <title>{`Wasser ${w.volumeMl} ml (${formatTime(w.timestamp)})`}</title>
            </circle>
          );
        })}

        {/* X axis time labels */}
        {xTicks.map((t, idx) => (
          <text
            key={idx}
            x={getX(t)}
            y={height - 8}
            textAnchor={idx === 0 ? 'start' : idx === xTickCount ? 'end' : 'middle'}
            fill="#756d65"
            fontSize="10"
            style={{ fontVariantNumeric: 'tabular-nums' }}
          >
            {formatTime(t)}
          </text>
        ))}
      </svg>

      <div className="chart-legend">
        <span className="legend-item">
          <span className="legend-line" />
          Bisher
        </span>
        {!isPast && (
          <span className="legend-item">
            <span className="legend-line-dashed" />
            Prognose
          </span>
        )}
        <span className="legend-item">
          <span className="legend-band" />
          Spanne
        </span>
        <span className="legend-item">
          <span className="legend-dot" />
          Drink
        </span>
        <span className="legend-item">
          <span className="legend-dot-water" />
          Wasser
        </span>
      </div>
    </div>
  );
}
