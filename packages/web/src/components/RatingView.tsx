import { betaFetchInit, withKey } from '../beta';
import { useEffect, useMemo, useState } from 'react';
import { RATING_START, RATING_TUNING, type SessionState } from '@doppelkopf/engine';
import { type RatingPoint, loadRatings } from '../persist';

/** Name und Server aus den Online-Einstellungen (wie in Online.tsx gespeichert). */
function onlineChoice(): { name: string; serverUrl: string; way: string } {
  try {
    const r = JSON.parse(localStorage.getItem('doppelkopf.online.v1') ?? '{}') as { name?: unknown; serverUrl?: unknown; way?: unknown };
    return { name: typeof r.name === 'string' ? r.name : '', serverUrl: typeof r.serverUrl === 'string' ? r.serverUrl : '', way: String(r.way ?? '') };
  } catch {
    return { name: '', serverUrl: '', way: '' };
  }
}

const fmt = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const signed = (n: number) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : fmt(0));
const date = (iso: string) => new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });

interface Row {
  key: string;
  rating: number;
  games: number;
}

/** Rangliste mit Verlauf: auf diesem Gerät (gegen die Computer) oder vom Server (Server-Tische). */
export function RatingView({ s }: { s?: SessionState }) {
  const online = useMemo(onlineChoice, []);
  const canOnline = online.way === 'server' && !!online.serverUrl.trim() && !!online.name.trim();
  const [where, setWhere] = useState<'lokal' | 'online'>('lokal');
  return (
    <div className="stats history rating">
      {canOnline && (
        <div className="row tabs">
          <button className={where === 'lokal' ? 'primary' : ''} onClick={() => setWhere('lokal')}>
            Auf diesem Gerät
          </button>
          <button className={where === 'online' ? 'primary' : ''} onClick={() => setWhere('online')}>
            Online
          </button>
        </div>
      )}
      {where === 'lokal' ? <LocalRating running={!!s && !s.finished} /> : <OnlineRating serverUrl={online.serverUrl} name={online.name.trim()} />}
      <p className="small">
        Alle starten mit {RATING_START} Rangpunkten. Neu berechnet wird einmal nach jeder beendeten Runde am Tisch (gleich wie viele Spiele sie hatte): Wer am Ende vor
        einem Mitspieler liegt, bekommt Rangpunkte, wer dahinter liegt, verliert welche. Mehr gibt es, wenn die anderen stärker sind oder man selbst weniger Rangpunkte hat,
        weniger gegen schwächere (höchstens {RATING_TUNING.k} je Runde). Computer werden je Stärke getrennt geführt.
      </p>
    </div>
  );
}

function LocalRating({ running }: { running: boolean }) {
  const [book] = useState(loadRatings);
  const rows: Row[] = Object.entries(book.ratings)
    .map(([key, rating]) => ({ key, rating, games: book.history[key]?.length ?? 0 }))
    .sort((a, b) => b.rating - a.rating);
  const [pick, setPick] = useState('Du');
  const note = running ? <p className="small">Die laufende Runde zählt, sobald sie beendet ist.</p> : null;
  if (rows.length === 0)
    return (
      <>
        <p className="small">Noch keine Runde gewertet. Die Rangliste füllt sich mit jeder beendeten Runde gegen die Computer.</p>
        {note}
      </>
    );
  const shown = book.history[pick] ? pick : rows[0]!.key;
  return (
    <>
      <PlayerPick rows={rows} value={shown} onChange={setPick} />
      <RatingChart key={shown} points={book.history[shown] ?? []} label={shown === 'Du' ? 'Dein Rangwert' : `Rangwert ${shown}`} />
      <RatingTable rows={rows} mine="Du" onPick={setPick} />
      {note}
    </>
  );
}

interface ServerPlayer extends Row {
  computer: boolean;
  history?: RatingPoint[];
}

function OnlineRating({ serverUrl, name }: { serverUrl: string; name: string }) {
  const [data, setData] = useState<{ top: ServerPlayer[]; me: ServerPlayer } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const base = serverUrl.trim().replace(/\/+$/, '');
    const ctrl = new AbortController();
    const get = (q: string) =>
      fetch(withKey(`${base}/ratings${q}`), { signal: ctrl.signal, ...betaFetchInit() }).then((r) => {
        if (!r.ok) throw new Error(r.status === 401 ? 'Der Server möchte das Beta-Passwort.' : 'Der Server kennt noch keine Rangliste.');
        return r.json() as Promise<{ players: ServerPlayer[] }>;
      });
    Promise.all([get(''), get(`?names=${encodeURIComponent(name)}`)])
      .then(([top, me]) => setData({ top: top.players, me: me.players[0]! }))
      .catch((e: Error) => e.name !== 'AbortError' && setError(e.message || 'Keine Verbindung zum Server.'));
    return () => ctrl.abort();
  }, [serverUrl, name]);
  if (error) return <p className="small">{error}</p>;
  if (!data) return <p className="small">Lade die Rangliste vom Server …</p>;
  const humans = data.top.filter((p) => !p.computer);
  return (
    <>
      <RatingChart points={data.me.history ?? []} label={`Rangwert ${name}`} />
      {humans.length ? <RatingTable rows={humans} mine={name} /> : <p className="small">Noch keine Runde an Server-Tischen gewertet.</p>}
      <p className="small">Online zählen nur beendete Runden an Server-Tischen („Server spielt“), geführt nach Spielername.</p>
    </>
  );
}

function PlayerPick({ rows, value, onChange }: { rows: Row[]; value: string; onChange: (k: string) => void }) {
  return (
    <label className="field">
      Verlauf von
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {rows.map((r) => (
          <option key={r.key} value={r.key}>
            {r.key}
          </option>
        ))}
      </select>
    </label>
  );
}

function RatingTable({ rows, mine, onPick }: { rows: Row[]; mine: string; onPick?: (k: string) => void }) {
  return (
    <div className="stats-scroll">
      <table>
        <thead>
          <tr>
            <th className="num">Platz</th>
            <th>Spieler</th>
            <th className="num">Rangpunkte</th>
            <th className="num">Runden</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.key} className={r.key === mine ? 'mine' : ''} onClick={onPick ? () => onPick(r.key) : undefined} style={onPick ? { cursor: 'pointer' } : undefined}>
              <td className="num">{i + 1}.</td>
              <td>{r.key}</td>
              <td className="num">{fmt(r.rating)}</td>
              <td className="num">{r.games}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Rangwert nach jeder beendeten Runde am Tisch, mit Startlinie bei 120. */
export function RatingChart({ points, label }: { points: readonly RatingPoint[]; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const pts = [{ t: '', r: RATING_START }, ...points];
  if (points.length === 0) return <p className="small">{label}: noch keine Runde gewertet.</p>;
  const W = 360;
  const H = 170;
  const pad = { l: 34, r: 8, t: 10, b: 10 };
  const ys = pts.map((p) => p.r);
  const lo = Math.min(RATING_START, ...ys);
  const hi = Math.max(RATING_START, ...ys);
  const span = Math.max(hi - lo, 4);
  const top = hi + (span - (hi - lo)) / 2;
  const sx = (i: number) => pad.l + (i / Math.max(1, pts.length - 1)) * (W - pad.l - pad.r);
  const sy = (y: number) => pad.t + ((top - y) / span) * (H - pad.t - pad.b);
  const step = niceStep(span / 4);
  const ticks: number[] = [];
  for (let t = Math.ceil((top - span) / step) * step; t <= top; t += step) ticks.push(t);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${sx(i).toFixed(1)},${sy(p.r).toFixed(1)}`).join('');
  const hp = hover !== null ? pts[hover] : null;
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((x - pad.l) / (W - pad.l - pad.r)) * (pts.length - 1));
    setHover(Math.max(0, Math.min(pts.length - 1, i)));
  };
  const last = pts[pts.length - 1]!.r;
  return (
    <>
      <p className="small">
        {label}: <b>{fmt(last)}</b> ({signed(last - RATING_START)} seit Start, {points.length} {points.length === 1 ? 'Runde' : 'Runden'})
      </p>
      <div className="chart-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={`${label} im Verlauf`} onPointerMove={move} onPointerLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={sy(t)} y2={sy(t)} className="axis" />
              <text x={pad.l - 6} y={sy(t) + 4} textAnchor="end" className="tick">
                {t}
              </text>
            </g>
          ))}
          <line x1={pad.l} x2={W - pad.r} y1={sy(RATING_START)} y2={sy(RATING_START)} className="axis zero" strokeDasharray="4 3" />
          <path d={path} className="line" />
          {hp && (
            <>
              <line x1={sx(hover!)} x2={sx(hover!)} y1={pad.t} y2={H - pad.b} className="cross" />
              <circle cx={sx(hover!)} cy={sy(hp.r)} r={5} className="dot" />
            </>
          )}
        </svg>
        {hp && (
          <div className="chart-tip" style={{ left: `${(sx(hover!) / W) * 100}%` }}>
            <b>{fmt(hp.r)}</b> Rangpunkte
            <br />
            {hover === 0 ? 'Start' : `Runde ${hover}${hp.t ? ` (${date(hp.t)})` : ''}`}
          </div>
        )}
      </div>
    </>
  );
}

function niceStep(raw: number): number {
  const p = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}
