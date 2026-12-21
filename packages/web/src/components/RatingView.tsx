import { useMemo, useState } from 'react';
import { LeagueView } from './LeagueView';
import { RATING_START, RATING_TUNING, type SessionState } from '@doppelkopf/engine';
import { type RatingPoint, loadRatings } from '../persist';
import { LineChart, type ChartSeries, SeriesKey, type SeriesStyle } from './LineChart';
import { computerLabel } from '../level-names';

/** Name und Server aus den Online-Einstellungen (wie in Online.tsx gespeichert). */
function onlineChoice(): { name: string; serverUrl: string; way: string } {
  try {
    const r = JSON.parse(localStorage.getItem('doppelkopf.online.v1') ?? '{}') as { name?: unknown; serverUrl?: unknown; way?: unknown };
    return { name: typeof r.name === 'string' ? r.name : '', serverUrl: typeof r.serverUrl === 'string' ? r.serverUrl : '', way: String(r.way ?? '') };
  } catch {
    return { name: '', serverUrl: '', way: '' };
  }
}

export const fmtRating = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const signed = (n: number) => (n > 0 ? `+${fmtRating(n)}` : n < 0 ? `−${fmtRating(-n)}` : fmtRating(0));
const date = (iso: string) => new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });

/** Rangliste mit Verlauf: auf diesem Gerät (gegen die Computer) oder vom Server (Server-Tische). */
export function RatingView({ s }: { s?: SessionState }) {
  const online = useMemo(onlineChoice, []);
  const canOnline = online.way === 'server' && !!online.serverUrl.trim();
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
      {where === 'lokal' ? <LocalRating running={!!s && !s.finished} /> : <LeagueView serverUrl={online.serverUrl.trim()} suggestedName={online.name.trim()} />}
      <p className="small">
        Alle starten mit {RATING_START} Rangpunkten. Neu berechnet wird einmal nach jeder beendeten Runde am Tisch (gleich wie viele Spiele sie hatte): Wer am Ende vor
        einem Mitspieler liegt, bekommt Rangpunkte, wer dahinter liegt, verliert welche. Mehr gibt es, wenn die anderen stärker sind oder man selbst weniger Rangpunkte hat,
        weniger gegen schwächere (höchstens {RATING_TUNING.k} je Runde). Computer werden je Stärke getrennt geführt. Online gibt es mit Spielerkonto eine globale Wertung und je Gruppe eine Saison- und eine Dauerwertung.
      </p>
    </div>
  );
}

function LocalRating({ running }: { running: boolean }) {
  const [book] = useState(loadRatings);
  const rows: RatingRow[] = Object.entries(book.ratings)
    .map(([id, rating]) => ({ id, name: id, rating, games: book.history[id]?.length ?? 0 }))
    .sort((a, b) => b.rating - a.rating);
  const note = running ? <p className="small">Die laufende Runde zählt, sobald sie beendet ist.</p> : null;
  if (rows.length === 0)
    return (
      <>
        <p className="small">Noch keine Runde gewertet. Die Rangliste füllt sich mit jeder beendeten Runde gegen die Computer.</p>
        {note}
      </>
    );
  // Du zuerst (gleiche Farbe wie überall), dann nach Rangwert.
  const order = [...rows.filter((r) => r.id === 'Du'), ...rows.filter((r) => r.id !== 'Du')].map((r) => ({ id: r.id, name: r.id, mine: r.id === 'Du' }));
  return (
    <>
      <RatingChart history={book.history} players={order} label="Rangwerte im Verlauf" />
      <RatingTable rows={rows} mine="Du" />
      {note}
    </>
  );
}

/** Eine Zeile der Rangliste. */
export interface RatingRow {
  id: string;
  name: string;
  rating: number;
  games: number;
}

/** Rangliste als Tabelle (lokal und online, Doppelkopf und Skat). `unit` benennt die gezählten Runden bzw. Listen. */
export function RatingTable({ rows, mine, game = 'doppelkopf', unit = 'Runden', styleOf }: { rows: readonly RatingRow[]; mine: string; game?: 'doppelkopf' | 'skat'; unit?: string; styleOf?: Map<string, SeriesStyle> }) {
  return (
    <div className="stats-scroll">
      <table>
        <thead>
          <tr>
            <th className="num">Platz</th>
            <th>Spieler</th>
            <th className="num">Rangpunkte</th>
            <th className="num">{unit}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id} className={r.id === mine ? 'mine' : ''}>
              <td className="num">{i + 1}.</td>
              <td>
                {styleOf?.has(r.id) && <SeriesKey style={styleOf.get(r.id)!} />}
                {computerLabel(r.name, game)}
              </td>
              <td className="num">{fmtRating(r.rating)}</td>
              <td className="num">{r.games}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Rangverläufe mehrerer Spieler auf einer gemeinsamen Zeitachse: x = jede gewertete Runde (nach Zeit), davor
 * „Start“. Jede Linie beginnt eine Stelle vor ihrer ersten Runde beim Startwert.
 */
export function ratingSeries(
  history: Readonly<Record<string, readonly RatingPoint[]>>,
  players: readonly { id: string; name: string; mine?: boolean }[],
  unit = 'Runde',
): { series: ChartSeries[]; xCount: number; xLabels: string[] } {
  const times = [...new Set(players.flatMap((p) => (history[p.id] ?? []).map((h) => h.t)))].sort();
  const at = new Map(times.map((t, i) => [t, i + 1]));
  const series = players.map((p) => {
    const h = history[p.id] ?? [];
    const points = h.length ? [{ x: at.get(h[0]!.t)! - 1, y: RATING_START }, ...h.map((q) => ({ x: at.get(q.t)!, y: q.r }))] : [];
    // Gleiche Zeit doppelt (sollte nicht vorkommen): letzten Wert behalten, x streng steigend.
    const clean = points.filter((q, i) => i === points.length - 1 || points[i + 1]!.x !== q.x);
    return { id: p.id, name: p.name, mine: p.mine, points: clean };
  });
  return { series, xCount: times.length + 1, xLabels: ['Start', ...times.map((t, i) => `${unit} ${i + 1}${t ? ` (${date(t)})` : ''}`)] };
}

/** Rangwerte nach jeder beendeten Runde am Tisch, je Spieler eine Linie, mit Startlinie bei 120. */
/** `unit`: was gewertet wird (Doppelkopf „Runde“, Skat „Liste“), Einzahl und Mehrzahl. */
export function RatingChart({ history, players, label, unit = ['Runde', 'Runden'] }: { history: Readonly<Record<string, readonly RatingPoint[]>>; players: readonly { id: string; name: string; mine?: boolean }[]; label: string; unit?: [string, string] }) {
  const { series, xCount, xLabels } = useMemo(() => ratingSeries(history, players, unit[0]), [history, players, unit[0]]);
  const mine = players.find((p) => p.mine);
  const own = mine ? history[mine.id] ?? [] : [];
  if (!series.some((s) => s.points.length)) return <p className="small">{label}: noch keine {unit[0]} gewertet.</p>;
  const last = own[own.length - 1]?.r;
  return (
    <>
      {last !== undefined && (
        <p className="small">
          Dein Rangwert: <b>{fmtRating(last)}</b> ({signed(last - RATING_START)} seit Start, {own.length} {own.length === 1 ? unit[0] : unit[1]})
        </p>
      )}
      <LineChart series={series} xCount={xCount} baseline={RATING_START} minSpan={4} label={label} xLabel={(x) => xLabels[x]!} fmt={fmtRating} />
    </>
  );
}
