import { useState } from 'react';

/** Ein Punkt einer Linie: x = Position auf der Zeitachse (0 … xCount−1), y = Wert, note = Zusatz im Tooltip. */
export interface ChartPoint {
  x: number;
  y: number;
  note?: string;
}

export interface ChartSeries {
  id: string;
  name: string;
  points: readonly ChartPoint[];
  /** Eigene Linie: kräftiger und obenauf. */
  mine?: boolean;
}

/** Hervorgehobene Stelle der Zeitachse: senkrechte Linie mit Nummer darüber. */
export interface ChartMark {
  x: number;
  label: string;
}

/**
 * Farben nach Okabe-Ito (farbenblind-freundlich), etwas abgedunkelt, damit sie auf hellem Papier
 * genug Kontrast haben. Dazu je Linie eine eigene Strichart und Markerform, damit sie sich auch ohne
 * Farbe unterscheiden lassen (Graustufen, Farbenblindheit, kontraststarkes Profil).
 */
export const SERIES_STYLES = [
  { color: '#0067a5', dash: '', marker: 'circle' },
  { color: '#c25400', dash: '7 3', marker: 'square' },
  { color: '#00805c', dash: '2 3', marker: 'triangle' },
  { color: '#b4387f', dash: '9 3 2 3', marker: 'diamond' },
  { color: '#8a6100', dash: '4 4', marker: 'down' },
  { color: '#222222', dash: '1 4', marker: 'plus' },
  { color: '#5c4cc8', dash: '12 4', marker: 'cross' },
  { color: '#a3122d', dash: '6 2 1 2 1 2', marker: 'star' },
] as const;
export type SeriesStyle = (typeof SERIES_STYLES)[number];
export const seriesStyle = (i: number): SeriesStyle => SERIES_STYLES[((i % SERIES_STYLES.length) + SERIES_STYLES.length) % SERIES_STYLES.length]!;

/** Markerform als SVG-Pfad um (x, y). */
export function markerPath(kind: SeriesStyle['marker'], x: number, y: number, r: number): string {
  const p = (pts: [number, number][]) => pts.map(([a, b], i) => `${i ? 'L' : 'M'}${(x + a * r).toFixed(1)},${(y + b * r).toFixed(1)}`).join('') + 'Z';
  switch (kind) {
    case 'circle':
      return `M${(x - r).toFixed(1)},${y.toFixed(1)}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0Z`;
    case 'square':
      return p([[-0.85, -0.85], [0.85, -0.85], [0.85, 0.85], [-0.85, 0.85]]);
    case 'triangle':
      return p([[0, -1.1], [1, 0.8], [-1, 0.8]]);
    case 'down':
      return p([[0, 1.1], [1, -0.8], [-1, -0.8]]);
    case 'diamond':
      return p([[0, -1.2], [1, 0], [0, 1.2], [-1, 0]]);
    case 'plus':
      return p([[-0.35, -1], [0.35, -1], [0.35, -0.35], [1, -0.35], [1, 0.35], [0.35, 0.35], [0.35, 1], [-0.35, 1], [-0.35, 0.35], [-1, 0.35], [-1, -0.35], [-0.35, -0.35]]);
    case 'cross':
      return p([[-1, -0.6], [-0.6, -1], [0, -0.4], [0.6, -1], [1, -0.6], [0.4, 0], [1, 0.6], [0.6, 1], [0, 0.4], [-0.6, 1], [-1, 0.6], [-0.4, 0]]);
    case 'star':
      return p(Array.from({ length: 10 }, (_, i) => {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const k = i % 2 ? 0.45 : 1.15;
        return [Math.cos(a) * k, Math.sin(a) * k] as [number, number];
      }));
  }
}

/** Kleines Muster für Legende und Tooltip: Linie in Farbe und Strichart, Marker in der Mitte. */
export function SeriesKey({ style }: { style: SeriesStyle }) {
  return (
    <svg className="series-key" viewBox="0 0 26 12" width="26" height="12" aria-hidden="true">
      <line x1="1" x2="25" y1="6" y2="6" stroke={style.color} strokeWidth="2" strokeDasharray={style.dash || undefined} />
      <path d={markerPath(style.marker, 13, 6, 3.6)} fill={style.color} stroke="#fff" strokeWidth="1" />
    </svg>
  );
}

/** Letzter Wert einer Linie an oder vor Position x (null, wenn die Linie dort noch nicht begonnen hat). */
export function valueAt(points: readonly ChartPoint[], x: number): ChartPoint | null {
  let v: ChartPoint | null = null;
  for (const p of points) {
    if (p.x > x) break;
    v = p;
  }
  return v;
}

function niceStep(raw: number): number {
  const p = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}

/** So viele Positionen, bis zu denen jeder Punkt einen Marker bekommt; darüber nur der letzte. */
const ALL_MARKERS_UP_TO = 24;

/**
 * Verlauf mehrerer Linien in einem Diagramm, mit Legende (antippen blendet eine Linie aus und ein),
 * gestrichelter Bezugslinie und Tooltip mit allen Werten an der Stelle unter dem Finger/der Maus.
 * Punkte einer Linie müssen nach x sortiert sein.
 */
export function LineChart({
  series,
  xCount,
  baseline,
  minSpan = 1,
  label,
  xLabel,
  fmt,
  width = 360,
  height = 180,
  marks = [],
}: {
  series: readonly ChartSeries[];
  xCount: number;
  baseline: number;
  minSpan?: number;
  label: string;
  xLabel: (x: number) => string;
  fmt: (y: number) => string;
  /** Maße der Zeichenfläche: Je breiter, desto kleiner wirken Schrift und Marker in einem gleich breiten Feld. */
  width?: number;
  height?: number;
  marks?: readonly ChartMark[];
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  const styled = series.map((s, i) => ({ ...s, style: seriesStyle(i) }));
  const shown = styled.filter((s) => !hidden.has(s.id) && s.points.length > 0);
  const W = width;
  const H = height;
  const pad = { l: 34, r: 8, t: marks.length ? 24 : 10, b: 10 };
  const ys = shown.flatMap((s) => s.points.map((p) => p.y));
  const lo = Math.min(baseline, ...ys);
  const hi = Math.max(baseline, ...ys);
  const span = Math.max(hi - lo, minSpan);
  const top = hi + (span - (hi - lo)) / 2;
  const last = Math.max(1, xCount - 1);
  const sx = (x: number) => pad.l + (xCount > 1 ? x / last : 0.5) * (W - pad.l - pad.r);
  const sy = (y: number) => pad.t + ((top - y) / span) * (H - pad.t - pad.b);
  const step = niceStep(span / 4);
  const ticks: number[] = [];
  for (let t = Math.ceil((top - span) / step) * step; t <= top + 1e-9; t += step) ticks.push(Math.round(t * 1e6) / 1e6);
  const allMarkers = xCount <= ALL_MARKERS_UP_TO;
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((x - pad.l) / (W - pad.l - pad.r)) * last);
    setHover(Math.max(0, Math.min(xCount - 1, i)));
  };
  const toggle = (id: string) =>
    setHidden((h) => {
      const next = new Set(h);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  // Eigene Linie zuletzt zeichnen, damit sie obenauf liegt.
  const drawOrder = [...shown].sort((a, b) => Number(!!a.mine) - Number(!!b.mine));
  const summary = shown
    .map((s) => `${s.name} ${fmt(s.points[s.points.length - 1]!.y)}`)
    .join(', ');
  const tip =
    hover === null
      ? []
      : shown
          .map((s) => ({ s, p: valueAt(s.points, hover) }))
          .filter((x): x is { s: (typeof shown)[number]; p: ChartPoint } => x.p !== null)
          .sort((a, b) => b.p.y - a.p.y);
  const tipLeft = hover === null ? 0 : Math.min(85, Math.max(15, (sx(hover) / W) * 100));

  return (
    <>
      {styled.length > 1 && (
        <ul className="chart-legend small">
          {styled.map((s) => (
            <li key={s.id}>
              <button type="button" className={`legend-item${s.mine ? ' mine' : ''}`} aria-pressed={!hidden.has(s.id)} title={hidden.has(s.id) ? 'Linie einblenden' : 'Linie ausblenden'} onClick={() => toggle(s.id)}>
                <SeriesKey style={s.style} />
                {s.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="chart-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={summary ? `${label}. Zuletzt: ${summary}` : label} onPointerMove={move} onPointerLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={sy(t)} y2={sy(t)} className="axis" />
              <text x={pad.l - 6} y={sy(t) + 4} textAnchor="end" className="tick">
                {t}
              </text>
            </g>
          ))}
          <line x1={pad.l} x2={W - pad.r} y1={sy(baseline)} y2={sy(baseline)} className="axis zero" strokeDasharray="4 3" />
          {marks.map((m) => (
            <g key={m.x} className="mark-x">
              <line x1={sx(m.x)} x2={sx(m.x)} y1={pad.t - 6} y2={H - pad.b} />
              <circle cx={sx(m.x)} cy={9} r={8} />
              <text x={sx(m.x)} y={13} textAnchor="middle">
                {m.label}
              </text>
            </g>
          ))}
          {hover !== null && <line x1={sx(hover)} x2={sx(hover)} y1={pad.t} y2={H - pad.b} className="cross" />}
          {drawOrder.map((s) => {
            const d = s.points.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join('');
            const marks = allMarkers ? s.points : s.points.slice(-1);
            const r = s.mine ? 3.6 : 3;
            return (
              <g key={s.id} className={`series${s.mine ? ' mine' : ''}`} style={{ color: s.style.color }}>
                <path d={d} className="line" strokeDasharray={s.style.dash || undefined} />
                {marks.map((p) => (
                  <path key={p.x} d={markerPath(s.style.marker, sx(p.x), sy(p.y), r)} className="marker" />
                ))}
              </g>
            );
          })}
          {tip.map(({ s, p }) => (
            <path key={s.id} d={markerPath(s.style.marker, sx(hover!), sy(p.y), 5)} className="marker hover" style={{ color: s.style.color }} />
          ))}
        </svg>
        {hover !== null && tip.length > 0 && (
          <div className="chart-tip" style={{ left: `${tipLeft}%` }}>
            {xLabel(hover)}
            {tip.map(({ s, p }) => (
              <div key={s.id}>
                <SeriesKey style={s.style} />
                {s.name}: <b>{fmt(p.y)}</b>
                {p.x === hover && p.note ? ` (${p.note})` : ''}
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
