/** Alle Stiche als Tabelle: eine Spalte je Spieler (ab dir im Uhrzeigersinn), markiert ist, wer aufgespielt hat. */
import { type Play, type Seat, cardLabel } from '@doppelkopf/engine';
import { cardSrc } from '../table-info';

/** Ein Stich der Tabelle; mit `winner` und `eyes` bekommt die Zeile die Spalte „Bekommt“. */
export interface TrickRow {
  plays: readonly Play[];
  winner?: Seat;
  eyes?: number;
}

/** `human` -1: Der Betrachter hat ausgesetzt, die Tabelle beginnt dann mit Spielsitz 0. */
export function TrickTable({ tricks, human, name }: { tricks: readonly TrickRow[]; human: number; name: (s: number) => string }) {
  const order = [0, 1, 2, 3].map((i) => ((Math.max(0, human) + i) % 4) as Seat);
  const showWinner = tricks.some((t) => t.winner !== undefined);
  return (
    <table className="alltricks">
      <thead>
        <tr>
          <th className="tn">Stich</th>
          {order.map((s) => (
            <th key={s} className={s === human ? 'me' : ''}>
              {name(s)}
            </th>
          ))}
          {showWinner && <th className="who">Bekommt</th>}
        </tr>
      </thead>
      <tbody>
        {tricks.map((tr, i) => (
          <tr key={i}>
            <td className="tn">{i + 1}</td>
            {order.map((s) => {
              const pl = tr.plays.find((p) => p.seat === s);
              if (!pl) return <td key={s} />;
              const lead = tr.plays[0]!.seat === s;
              const wins = s === tr.winner;
              return (
                <td key={s} className={lead ? 'lead' : ''}>
                  {lead && <span className="raus">raus</span>}
                  <img
                    src={cardSrc(pl.card)}
                    alt={`${name(s)}: ${cardLabel(pl.card)}${lead ? ' (aufgespielt)' : ''}${wins ? ' (gewinnt)' : ''}`}
                    title={showWinner ? `${name(s)}${lead ? ', spielt auf' : ''}` : undefined}
                    className={wins ? 'win' : undefined}
                  />
                </td>
              );
            })}
            {showWinner && (
              <td className="who small">
                {tr.winner !== undefined && name(tr.winner)}
                <br />
                {tr.eyes} Punkte
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
