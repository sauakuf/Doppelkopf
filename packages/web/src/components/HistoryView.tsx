import { useMemo, useState } from 'react';
import { loadArchive, type ArchivedRound } from '../persist';

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : '–');
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
const date = (iso: string) => new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });

interface Point {
  x: number;
  y: number;
  label: string;
}

/** Verlauf über alle gespeicherten Runden: Punktekurve und eine Zeile je Runde. */
export function HistoryView({ archive: given }: { archive?: ArchivedRound[] }) {
  // Einmal laden, nicht bei jeder Mausbewegung über der Kurve.
  const [archive] = useState(() => given ?? loadArchive());
  const rounds = useMemo(() => [...archive].reverse(), [archive]);
  const [hover, setHover] = useState<number | null>(null);
  if (rounds.length === 0) return <p className="small">Noch keine abgeschlossene Runde gespeichert.</p>;

  // Kurve: Punkte nach jedem Spiel, über alle Runden fortlaufend (ältere Runden ohne Einzelspiele: ein Punkt je Runde).
  const pts: Point[] = [{ x: 0, y: 0, label: 'Start' }];
  let sum = 0;
  rounds.forEach((r, ri) => {
    const me = r.players[0]?.total ?? 0;
    if (r.me?.length) {
      r.me.forEach((g, gi) => {
        sum += g.points;
        pts.push({ x: pts.length, y: sum, label: `Runde ${ri + 1} (${date(r.endedAt)}), Spiel ${gi + 1}: ${signed(g.points)}` });
      });
    } else {
      sum += me;
      pts.push({ x: pts.length, y: sum, label: `Runde ${ri + 1} (${date(r.endedAt)}): ${signed(me)}` });
    }
  });

  const W = 360;
  const H = 170;
  const pad = { l: 34, r: 8, t: 10, b: 10 };
  const ys = pts.map((p) => p.y);
  const lo = Math.min(0, ...ys);
  const hi = Math.max(0, ...ys);
  const span = hi - lo || 1;
  const sx = (x: number) => pad.l + (x / Math.max(1, pts.length - 1)) * (W - pad.l - pad.r);
  const sy = (y: number) => pad.t + ((hi - y) / span) * (H - pad.t - pad.b);
  const step = niceStep(span / 4);
  const ticks: number[] = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) ticks.push(t);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join('');
  const hp = hover !== null ? pts[hover] : null;

  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((x - pad.l) / (W - pad.l - pad.r)) * (pts.length - 1));
    setHover(Math.max(0, Math.min(pts.length - 1, i)));
  };

  return (
    <div className="stats history">
      <p className="small">Deine Punkte fortlaufend über alle gespeicherten Runden (letzte {rounds.length}).</p>
      <div className="chart-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Punkteverlauf" onPointerMove={move} onPointerLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={sy(t)} y2={sy(t)} className={t === 0 ? 'axis zero' : 'axis'} />
              <text x={pad.l - 6} y={sy(t) + 4} textAnchor="end" className="tick">
                {t}
              </text>
            </g>
          ))}
          <path d={path} className="line" />
          {hp && (
            <>
              <line x1={sx(hp.x)} x2={sx(hp.x)} y1={pad.t} y2={H - pad.b} className="cross" />
              <circle cx={sx(hp.x)} cy={sy(hp.y)} r={5} className="dot" />
            </>
          )}
        </svg>
        {hp && (
          <div className="chart-tip" style={{ left: `${(sx(hp.x) / W) * 100}%` }}>
            <b>{signed(hp.y)}</b> gesamt
            <br />
            {hp.label}
          </div>
        )}
      </div>
      <div className="stats-scroll">
        <table>
          <thead>
            <tr>
              <th>Datum</th>
              <th className="num">Spiele</th>
              <th className="num">Punkte</th>
              <th className="num">Platz</th>
              <th className="num">Siegquote</th>
              <th className="num" title="gewonnene von angesagten Spielen">Ansagen</th>
              <th className="num">Soli</th>
            </tr>
          </thead>
          <tbody>
            {[...rounds].reverse().map((r) => {
              const me = r.players[0]?.total ?? 0;
              const place = 1 + r.players.filter((p) => p.total > me).length;
              const g = r.me?.filter((x) => x.mode) ?? null;
              const ann = g?.filter((x) => x.announced) ?? [];
              const solo = g?.filter((x) => x.mode === 'solo-solist') ?? [];
              return (
                <tr key={r.endedAt}>
                  <td>{date(r.endedAt)}</td>
                  <td className="num">{r.games}</td>
                  <td className={`num ${me > 0 ? 'plus' : me < 0 ? 'minus' : ''}`}>{signed(me)}</td>
                  <td className="num">{place}.</td>
                  <td className="num">{g ? pct(g.filter((x) => x.won).length, g.length) : '–'}</td>
                  <td className="num">{g ? (ann.length ? `${ann.filter((x) => x.won).length}/${ann.length}` : '–') : '–'}</td>
                  <td className="num">{g ? (solo.length ? `${solo.filter((x) => x.won).length}/${solo.length}` : '–') : '–'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="small">Ansagen und Soli: gewonnen von gespielt. Siegquote, Ansagen und Soli gibt es für Runden ab dieser Version.</p>
    </div>
  );
}

function niceStep(raw: number): number {
  const p = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}
