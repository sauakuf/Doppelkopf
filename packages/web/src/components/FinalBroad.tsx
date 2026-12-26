import { type ReactNode, useMemo, useState } from 'react';
import { type Contract, type GameState, replayReport } from '@doppelkopf/engine';
import { eveningCurve, eveningFacts, eveningTitles, isPlayed, leaders, scoresOf, turningPoints, turningText } from '../evening';
import { legacyLabel } from '../legacy-report';
import { formatPoints } from '../points';
import { contractLabel, myPlayer, playerName } from '../table-info';
import type { Table } from '../useTable';
import { Dialog } from './Dialog';
import { HeadlineDialog } from './HeadlineView';
import { LineChart, SeriesKey, seriesStyle } from './LineChart';
import { Replay } from './Replay';

const tone = (n: number) => (n > 0 ? 'plus' : n < 0 ? 'minus' : '');

/** Spielart in einem Wort, für die schmalen Spalten. */
function shortKind(c: Contract): string {
  if (c.type === 'normal') return 'Normal';
  if (c.type === 'geschmissen') return 'Kein Spiel';
  return legacyLabel(c).replace(/^Reines Farbsolo (.+)$/, '$1-Solo rein').replace(/^Farbsolo (.+)$/, '$1-Solo');
}

export interface FinalBroadProps {
  table: Table;
  /** Unter dem Endstand, z. B. die Genauigkeit. */
  extra?: ReactNode;
  /** Weiterspielen (fehlt für Zuschauer und im Turnier). */
  playOn?: ReactNode;
  /** „Etwas anderes spielen“. */
  below?: ReactNode;
  /** Hinweise unter allem, z. B. das Kontingent des Servers. */
  notes?: ReactNode;
  /** Knöpfe in der Fußzeile vor bzw. nach „Schlagzeile als Bild“. */
  share?: ReactNode;
  actions: ReactNode;
}

/**
 * Rundenende am Computer: oben Endstand mit Titeln und die Punktekurve, darunter alle Spiele quer (Klick öffnet das Replay).
 * Enthält damit auch, was sonst im „Rückblick auf den Abend“ steht.
 */
export function FinalBroad({ table, extra, playOn, below, notes, share, actions }: FinalBroadProps) {
  const s = table.session;
  const me = myPlayer(table);
  const name = (p: number) => playerName(table, p);
  const { curve, turns, titles } = useMemo(() => ({ curve: eveningCurve(s), turns: turningPoints(s), titles: eveningTitles(eveningFacts(s)) }), [s]);
  const [replay, setReplay] = useState<{ index: number; game: GameState } | null>(null);
  // Zurück aus Replay oder Bild: Der Fokus steht wieder dort, von wo man kam.
  const [last, setLast] = useState<number | 'bild' | null>(null);
  const [picture, setPicture] = useState(false);
  const [failed, setFailed] = useState(false);

  if (replay) {
    const seats = s.games[replay.index]!.seatPlayers;
    return <Replay game={replay.game} name={(seat) => name(seats[seat]!)} human={seats.indexOf(me)} back="Zurück zum Rundenende" onClose={() => setReplay(null)} />;
  }
  if (picture) return <HeadlineDialog session={s} onClose={() => setPicture(false)} />;

  const open = (index: number) => {
    try {
      setReplay({ index, game: replayReport(s.games[index]!.report) });
      setLast(index);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };
  const order = s.players.map((_, p) => p).sort((a, b) => s.totals[b]! - s.totals[a]!);
  const first = leaders(s.totals);
  const top = formatPoints(s.totals[first[0]!]!);
  const headline = first.length > 1 ? `Gleichstand mit ${top}` : `${name(first[0]!)} ${first[0] === me ? 'gewinnst' : 'gewinnt'} mit ${top}`;
  // Eigene Stelle am Ende der Kurve: der Pflichtsolo-Ausgleich.
  const settled = curve.xLabels.length > s.games.length + 1;
  const scores = s.games.map((g) => scoresOf(s, g));

  return (
    <Dialog title="Rundenende" wide="broad">
      <p className={`big ${first.length === 1 && first[0] === me ? 'plus' : ''}`}>{headline}</p>
      {s.endedEarly && <p className="small">Vorzeitig beendet nach {s.games.length} Spielen.</p>}
      <div className="report-cols">
        <section aria-label="Endstand">
          <h3>Endstand</h3>
          <ol className="standing">
            {order.map((p) => (
              <li key={p} className={p === me ? 'mine' : ''}>
                <span className="place">{1 + s.totals.filter((t) => t > s.totals[p]!).length}.</span>
                <span className="who">
                  <SeriesKey style={seriesStyle(p)} />
                  {name(p)}
                </span>
                <b className={tone(s.totals[p]!)}>{formatPoints(s.totals[p]!)}</b>
                <span className="small">
                  <b>{titles[p]!.name}</b>: {titles[p]!.detail}
                </span>
              </li>
            ))}
          </ol>
          {extra}
        </section>
        <section className="history" aria-label="Punkteverlauf">
          <h3>Punktestand nach jedem Spiel</h3>
          <LineChart
            width={660}
            height={250}
            series={s.players.map((_, p) => ({ id: String(p), name: name(p), points: curve.lines[p]!, mine: p === me }))}
            xCount={curve.xLabels.length}
            baseline={0}
            label="Punktestand nach jedem Spiel"
            xLabel={(x) => curve.xLabels[x]!}
            fmt={formatPoints}
            marks={turns.map((t, i) => ({ x: t.game + 1, label: String(i + 1) }))}
          />
        </section>
      </div>
      <section className="report-tricks" aria-label="Alle Spiele">
        <div className="report-tricks-head">
          <h3>Alle Spiele</h3>
          <p className="small legend">
            {turns.length > 0 && (
              <>
                <span className="turn-no">1</span> hat den Abend mit entschieden ·{' '}
              </>
            )}
            Klick auf ein Spiel: Replay ansehen
          </p>
        </div>
        {failed && (
          <p className="small" role="alert">
            Dieses Spiel lässt sich nicht mehr nachspielen.
          </p>
        )}
        <div className="all-games-scroll">
          <table className="all-games" style={{ minWidth: `${14.5 + 3.2 * s.games.length}rem` }}>
            <thead>
              <tr>
                <th scope="col">Spiel</th>
                {s.games.map((g, i) => {
                  const n = turns.findIndex((t) => t.game === i);
                  const why = n < 0 ? '' : turningText(turns[n]!, s, name);
                  const what = contractLabel(g.report.contract, (seat) => name(g.seatPlayers[seat]!));
                  return (
                    <th scope="col" key={i}>
                      <button className="link" disabled={!isPlayed(g)} autoFocus={last === i} title={why || what} aria-label={`Spiel ${i + 1}: ${what}. ${why ? `${why} ` : ''}Replay ansehen`} onClick={() => open(i)}>
                        {i + 1}
                        {n >= 0 && <span className="turn-no">{n + 1}</span>}
                      </button>
                    </th>
                  );
                })}
                {settled && (
                  <th scope="col" className="settle" title="Ausgleich für nicht gespielte Pflichtsoli">
                    Soli
                  </th>
                )}
                <th scope="col" className="sum">
                  Summe
                </th>
              </tr>
            </thead>
            <tbody>
              <tr className="kind">
                <th scope="row">Art</th>
                {s.games.map((g, i) => (
                  <td key={i} onClick={isPlayed(g) ? () => open(i) : undefined}>
                    {shortKind(g.report.contract)}
                  </td>
                ))}
                {settled && <td className="settle">Ausgleich</td>}
                <td className="sum" />
              </tr>
              {order.map((p) => (
                <tr key={p} className={p === me ? 'mine' : ''}>
                  <th scope="row">
                    <SeriesKey style={seriesStyle(p)} />
                    {name(p)}
                  </th>
                  {s.games.map((g, i) => {
                    const n = scores[i]![p]!;
                    return (
                      <td key={i} className={n === null ? 'out' : tone(n)} title={n === null ? 'setzt aus' : undefined} onClick={isPlayed(g) ? () => open(i) : undefined}>
                        {n === null ? '–' : formatPoints(n)}
                      </td>
                    );
                  })}
                  {settled && <td className="settle">{curve.lines[p]!.at(-1)!.note}</td>}
                  <td className="sum">{formatPoints(s.totals[p]!)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {(playOn || below) && (
        <div className="final-next">
          {playOn && (
            <section aria-label="Weiterspielen">
              <h3>Weiterspielen</h3>
              {playOn}
            </section>
          )}
          {below}
        </div>
      )}
      {notes}
      <div className="row end sticky-foot">
        {share}
        <button
          autoFocus={last === 'bild'}
          onClick={() => {
            setLast('bild');
            setPicture(true);
          }}
        >
          Schlagzeile als Bild
        </button>
        {actions}
      </div>
    </Dialog>
  );
}
