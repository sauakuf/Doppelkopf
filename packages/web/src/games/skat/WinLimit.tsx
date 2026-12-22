import { WIN_AT_RANGE } from '@doppelkopf/skat-engine';

import { type LimitKind, eyesBars, limitFor, pointsPerGame, winChance } from './win-limit';
import { signed } from '../../format';

const PLOT = { left: 34, right: 8, top: 8, height: 84, width: 460 };
/** Höchster Balken aller drei Verteilungen passt darunter, damit sie vergleichbar bleiben. */
const TOP_PERCENT = 12;

/** Verteilung der Augen des Alleinspielers mit der Gewinngrenze als Strich. */
function EyesChart({ kind, limit, label }: { kind: 'normal' | LimitKind; limit: number; label: string }) {
  const bars = eyesBars(kind, limit);
  const x = (eyes: number) => PLOT.left + (eyes / 180) * (PLOT.width - PLOT.left - PLOT.right);
  const base = PLOT.top + PLOT.height;
  const h = (p: number) => (p / TOP_PERCENT) * PLOT.height;
  const total = bars.length * 5;
  return (
    <figure className="eyes-chart">
      <figcaption className="small">{label}</figcaption>
      <svg viewBox={`0 0 ${PLOT.width} ${base + 20}`} role="img" aria-label={`${label}: ${Math.round(winChance(kind, limit))} Prozent der Spiele ab ${limit} Augen`}>
        {[5, 10].map((p) => (
          <g key={p}>
            <line className="grid" x1={PLOT.left} x2={PLOT.width - PLOT.right} y1={base - h(p)} y2={base - h(p)} />
            <text x={PLOT.left - 5} y={base - h(p) + 4} textAnchor="end">
              {p} %
            </text>
          </g>
        ))}
        {bars.map((b, i) => (
          <g key={i}>
            <title>{`${i ? i * 5 + 1 : 0}–${i * 5 + 5} Augen: ${(b.lost + b.won).toFixed(1).replace('.', ',')} % der Spiele`}</title>
            <rect className="lost" x={x(i * 5) + 1} width={x(5) - x(0) - 2} y={base - h(b.lost)} height={h(b.lost)} />
            <rect className="won" x={x(i * 5) + 1} width={x(5) - x(0) - 2} y={base - h(b.lost + b.won)} height={h(b.won)} />
          </g>
        ))}
        <line className="axis" x1={PLOT.left} x2={PLOT.width - PLOT.right} y1={base} y2={base} />
        {Array.from({ length: total / 30 + 1 }, (_, i) => i * 30).map((e) => (
          <text key={e} x={x(e)} y={base + 15} textAnchor="middle">
            {e}
          </text>
        ))}
        <line className="limit" x1={x(limit - 1)} x2={x(limit - 1)} y1={PLOT.top} y2={base} />
      </svg>
    </figure>
  );
}

function Slider({ label, text, value, min, max, onChange }: { label: string; text: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="limit-slider">
      <span>{label}</span>
      <output>{text}</output>
      <input type="range" aria-label={label} aria-valuetext={text} min={min} max={max} step={1} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

/**
 * Gewinngrenze für Skat zu fünft: drei gekoppelte Regler (Augen, Siegchance, Punkte je Spiel). Gespeichert wird
 * nur die Augenzahl, die anderen beiden folgen aus Probespielen der Computer.
 */
export function WinLimit({ kind, limit, seeger, onChange }: { kind: LimitKind; limit: number; seeger: boolean; onChange: (limit: number) => void }) {
  const { min, max } = WIN_AT_RANGE[kind];
  const chance = (l: number) => winChance(kind, l);
  const points = (l: number) => pointsPerGame(kind, l, seeger);
  const who = kind === 'solo' ? 'allein gegen vier' : 'mit Partner';
  return (
    <fieldset className="win-limit">
      <legend>Gewinngrenze {who}</legend>
      <Slider label="Gewonnen ab" text={`${limit} von 180 Augen`} value={limit} min={min} max={max} onChange={onChange} />
      <Slider label="Siegchance" text={`etwa ${Math.round(chance(limit))} %`} value={Math.round(chance(limit))} min={Math.round(chance(max))} max={Math.round(chance(min))} onChange={(v) => onChange(limitFor(kind, v, limit, chance))} />
      <Slider label="Punkte je Spiel" text={`etwa ${signed(Math.round(points(limit)))}`} value={Math.round(points(limit))} min={Math.round(points(max))} max={Math.round(points(min))} onChange={(v) => onChange(limitFor(kind, v, limit, points))} />
      <EyesChart kind={kind} limit={limit} label={kind === 'solo' ? 'Zu fünft: Augen des Alleinspielers' : 'Zu fünft: Augen beider Partner zusammen'} />
    </fieldset>
  );
}

/** Zum Vergleich: normales Skat, dazu woher die Zahlen kommen. */
export function WinLimitReference({ seeger }: { seeger: boolean }) {
  return (
    <div className="win-limit">
      <EyesChart kind="normal" limit={61} label={`Zum Vergleich zu dritt: ab 61 von 120 Augen, ${Math.round(winChance('normal', 61))} % gewonnen, ${signed(Math.round(pointsPerGame('normal', 61, seeger)))} Punkte je Spiel`} />
      <p className="small">
        <span className="key won" /> gewonnen <span className="key lost" /> verloren. Richtwerte aus je 10.000 Farbspielen und Grands zwischen Computern der Stärke Könner. Wer mutiger oder vorsichtiger reizt, kommt auf andere Zahlen.
      </p>
    </div>
  );
}
