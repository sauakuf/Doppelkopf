/** Stichmitte für Skat und Bauernskat: der laufende Stich, nach dem letzten Ausspielen kurz der fertige Stich. */
import type { ReactNode } from 'react';
import { type Card, cardId } from '@doppelkopf/skat-engine';
import { type SkatDeck, skatCardLabel } from './cards';
import { GameCardMark } from '../GameCardMark';
import { CardImg } from './SkatScreen';

interface Play {
  seat: number;
  card: Card;
}
interface Trick {
  plays: readonly Play[];
  winner: number;
}

/** Welcher Stich in der Mitte liegt: der laufende oder, solange noch keine Karte neu liegt, der zuletzt fertige. */
export function shownTrick<T extends Trick>(g: { currentTrick?: { plays: readonly Play[] } | null; tricks: readonly T[] }): { plays: readonly Play[]; showingLast: true; last: T } | { plays: readonly Play[]; showingLast: false; last: T | undefined } {
  const current = g.currentTrick?.plays ?? [];
  const last = g.tricks[g.tricks.length - 1];
  return current.length === 0 && last ? { plays: last.plays, showingLast: true, last } : { plays: current, showingLast: false, last };
}

/**
 * `best`: Stelle der Karte, die vorn liegt bzw. den Stich bekam (eingerahmt). `place` gibt die CSS-Klasse für den Platz
 * des Spielers am Tisch (oben, links, …).
 */
export function TrickZone({
  plays,
  showingLast,
  best,
  place,
  name,
  deck,
  className,
  status,
  trickNo,
}: {
  plays: readonly Play[];
  showingLast: boolean;
  best: number | null;
  place: (seat: number) => string;
  name: (seat: number) => string;
  deck: SkatDeck;
  className: string;
  status: ReactNode;
  trickNo: number | null;
}) {
  return (
    <div className="trickzone">
      <div className={`trick ${className} ${showingLast ? 'done' : ''}`} role="group" aria-label={showingLast ? 'Letzter Stich' : 'Stich'}>
        {plays.map((p, i) => (
          <span
            key={cardId(p.card)}
            role="img"
            aria-label={`${name(p.seat)}: ${skatCardLabel(p.card, deck)}${i === best ? (showingLast ? ', gewinnt den Stich' : ', liegt vorn') : ''}`}
            className={`tc ${place(p.seat)} ${i === best ? 'best' : ''}`}
            style={{ zIndex: i + 1 }}
          >
            <CardImg card={p.card} deck={deck} />
            <GameCardMark card={p.card} deck={deck} />
          </span>
        ))}
      </div>
      <p className="status">
        {status}
        {trickNo !== null && <span className="trickno"> Stich {trickNo}</span>}
      </p>
    </div>
  );
}
