/** Alle Stiche als Tabelle: eine Spalte je Spieler (ab dir im Uhrzeigersinn), markiert ist, wer aufgespielt hat. */
import { type Play, type Seat, cardLabel } from '@doppelkopf/engine';
import { cardSrc } from '../table-info';

/** Ein Stich der Tabelle; mit `winner` und `eyes` bekommt die Zeile die Spalte „Bekommt“. */
export interface TrickRow {
  plays: readonly Play[];
  winner?: Seat;
  eyes?: number;
}

interface TrickTableProps {
  tricks: readonly TrickRow[];
  /** -1: Der Betrachter hat ausgesetzt, die Tabelle beginnt dann mit Spielsitz 0. */
  human: number;
  name: (s: number) => string;
}

const seatsFrom = (human: number) => [0, 1, 2, 3].map((i) => ((Math.max(0, human) + i) % 4) as Seat);

/** Eine Karte der Tabelle: Schild „raus“ beim Aufspieler, grüner Rahmen beim Gewinner. */
function TrickCell({ trick, seat, name, title }: { trick: TrickRow; seat: Seat; name: (s: number) => string; title: boolean }) {
  const pl = trick.plays.find((p) => p.seat === seat);
  const lead = trick.plays[0]?.seat === seat;
  const wins = seat === trick.winner;
  if (!pl) return <td />;
  return (
    <td className={lead ? 'lead' : ''}>
      {lead && <span className="raus">raus</span>}
      <img
        src={cardSrc(pl.card)}
        alt={`${name(seat)}: ${cardLabel(pl.card)}${lead ? ' (aufgespielt)' : ''}${wins ? ' (gewinnt)' : ''}`}
        title={title ? `${name(seat)}${lead ? ', spielt auf' : ''}` : undefined}
        className={wins ? 'win' : undefined}
      />
    </td>
  );
}

export function TrickTable({ tricks, human, name }: TrickTableProps) {
  const order = seatsFrom(human);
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
            {order.map((s) => (
              <TrickCell key={s} trick={tr} seat={s} name={name} title={showWinner} />
            ))}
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

/** Dieselbe Tabelle quer, für breite Fenster: eine Spalte je Stich. `better`: bessere Karte je Stich (ab 1), als letzte Zeile. */
export function TrickTableAcross({ tricks, human, name, better }: TrickTableProps & { better: ReadonlyMap<number, string> }) {
  return (
    <table className="alltricks across">
      <thead>
        <tr>
          <th scope="col">Stich</th>
          {tricks.map((_, i) => (
            <th key={i} scope="col">
              {i + 1}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {seatsFrom(human).map((s) => (
          <tr key={s}>
            <th scope="row" className={s === human ? 'own' : undefined}>
              {name(s)}
            </th>
            {tricks.map((tr, i) => (
              <TrickCell key={i} trick={tr} seat={s} name={name} title />
            ))}
          </tr>
        ))}
        <tr className="got">
          <th scope="row">Bekommt</th>
          {tricks.map((tr, i) => (
            <td key={i}>
              {tr.winner !== undefined && name(tr.winner)}
              <br />
              {tr.eyes} Punkte
            </td>
          ))}
        </tr>
        {better.size > 0 && (
          <tr className="better">
            <th scope="row">Besser</th>
            {tricks.map((_, i) => (
              <td key={i}>{better.get(i + 1)}</td>
            ))}
          </tr>
        )}
      </tbody>
    </table>
  );
}

export const TrickLegend = () => (
  <>
    <span className="raus inline">raus</span> kam raus (spielte auf) · <span className="winbox">grüner Rahmen</span>: gewinnt den Stich
  </>
);
