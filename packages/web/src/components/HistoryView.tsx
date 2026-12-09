import { useMemo, useState } from 'react';
import { loadArchive, type ArchivedRound } from '../persist';
import { LineChart, type ChartSeries } from './LineChart';

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : '–');
const num = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 1 });
const signed = (n: number) => (n > 0 ? `+${num(n)}` : n < 0 ? `−${num(-n)}` : '0');
const date = (iso: string) => new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });

/**
 * Punkteverlauf aller Plätze über die Runden (älteste zuerst): x = je Spiel eine Stelle (ältere Runden ohne
 * Einzelspiele: eine Stelle je Runde). Platz 0 bist du; die anderen Plätze heißen nach ihrem Namen, wenn er
 * in allen Runden gleich war, sonst „Mitspieler n“ (Computergegner bekommen je Runde neue Namen).
 */
export function historySeries(rounds: readonly ArchivedRound[]): { series: ChartSeries[]; xCount: number; xLabels: string[] } {
  const seats = Math.max(1, ...rounds.map((r) => r.players.length));
  const lines = Array.from({ length: seats }, () => ({ sum: 0, points: [{ x: 0, y: 0 }] as { x: number; y: number; note?: string }[] }));
  const names = Array.from({ length: seats }, (_, i) => new Set(rounds.flatMap((r) => (r.players[i] ? [r.players[i]!.name] : []))));
  const generic = names.map((n) => n.size !== 1);
  const xLabels = ['Start'];
  rounds.forEach((r, ri) => {
    const head = `Runde ${ri + 1} (${date(r.endedAt)})`;
    // Je Spiel und Platz: aus `scores` (alle Plätze) oder nur für dich aus `me`.
    const perGame: (number[] | null)[] = r.scores?.length ? r.scores : r.me?.length ? r.me.map((g) => [g.points]) : [null];
    const runs = r.players.map(() => 0);
    perGame.forEach((game, gi) => {
      const x = xLabels.length;
      const end = gi === perGame.length - 1;
      xLabels.push(perGame.length > 1 ? `${head}, Spiel ${gi + 1}` : head);
      r.players.forEach((p, i) => {
        const has = game !== null && game[i] !== undefined;
        if (!has && !end) return;
        // Am Rundenende auf die Gesamtsumme der Runde auffüllen (Pflichtsolo-Strafen kommen erst dort dazu).
        const pts = end ? p.total - runs[i]! : game![i]!;
        runs[i]! += pts;
        const line = lines[i]!;
        line.sum += pts;
        const who = generic[i] ? `${p.name}, ` : '';
        line.points.push({ x, y: line.sum, note: `${who}${signed(pts)}` });
      });
    });
  });
  const series = lines.map((l, i) => ({
    id: String(i),
    name: i === 0 ? 'Du' : generic[i] ? `Mitspieler ${i}` : [...names[i]!][0]!,
    points: l.points,
    mine: i === 0,
  }));
  return { series, xCount: xLabels.length, xLabels };
}

/** Verlauf über alle gespeicherten Runden: Punktekurven aller Plätze und eine Zeile je Runde. */
export function HistoryView({ archive: given }: { archive?: ArchivedRound[] }) {
  // Einmal laden, nicht bei jeder Mausbewegung über der Kurve.
  const [archive] = useState(() => given ?? loadArchive());
  const rounds = useMemo(() => [...archive].reverse(), [archive]);
  const chart = useMemo(() => historySeries(rounds), [rounds]);
  if (rounds.length === 0) return <p className="small">Noch keine abgeschlossene Runde gespeichert.</p>;

  return (
    <div className="stats history">
      <p className="small">
        Punkte fortlaufend über alle gespeicherten Runden (letzte {rounds.length}), deine und die deiner Mitspieler. Antippen in der Legende blendet eine Linie aus oder ein.
      </p>
      <LineChart series={chart.series} xCount={chart.xCount} baseline={0} label="Punkteverlauf" xLabel={(x) => chart.xLabels[x]!} fmt={signed} />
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

