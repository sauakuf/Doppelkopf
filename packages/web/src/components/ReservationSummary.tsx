import { useEffect, useRef, useState } from 'react';
import { type Seat, allPlays } from '@doppelkopf/engine';
import { REVEAL_MS, type Table, allDeclared, declaredTracker, gameKeyOf, laidCount } from '../useTable';
import { revealedSchweine } from '../hooks';
import { armutMit, soloDuty } from '../labels';
import { leadSeatOf, nameOf } from '../table-info';
import { ReservationBadge } from './Seats';

/**
 * Steht die Übersicht der Vorbehalte gerade in der Tischmitte? Von der letzten Meldung bis zur ersten Karte,
 * mindestens aber `REVEAL_MS`. Die eigene Karte, ein Tipp darauf oder ein ausgespieltes Schwein schließt sie sofort.
 */
export function useReservationSummary(table: Table, on: boolean): { open: boolean; close: () => void } {
  const g = table.game;
  const key = gameKeyOf(table);
  const done = allDeclared(g);
  const tracker = useRef(declaredTracker());
  // Spielnummer, für die die Mindestzeit noch läuft, und die, für die man die Übersicht geschlossen hat.
  const [fresh, setFresh] = useState(-1);
  const [closed, setClosed] = useState(-1);
  useEffect(() => {
    if (tracker.current(key, done)) setFresh(key);
  }, [key, done]);
  useEffect(() => {
    if (fresh < 0) return;
    const id = window.setTimeout(() => setFresh(-1), REVEAL_MS);
    return () => window.clearTimeout(id);
  }, [fresh]);
  const early = laidCount(g) > 0 && (allPlays(g).some((p) => p.seat === table.human) || revealedSchweine(g).length > 0);
  useEffect(() => {
    if (early) setClosed(key);
  }, [early, key]);
  return { open: on && done && !early && closed !== key && (laidCount(g) === 0 || fresh === key), close: () => setClosed(key) };
}

/** Alle vier Meldungen in der Reihenfolge der Abfrage; der gespielte Vorbehalt ist aufgedeckt. */
export function ReservationSummary({ table, onClose }: { table: Table; onClose: () => void }) {
  const first = leadSeatOf({ ...table.game, contract: null });
  const c = table.game.contract;
  const soloKind = c?.type === 'solo' ? soloDuty(table.game.config.rules, c.pflicht) : null;
  return (
    <button className="panel res-summary" onClick={onClose} title="Schließen">
      <strong>Vorbehalte</strong>
      {[0, 1, 2, 3].map((i) => {
        const seat = ((first + i) % 4) as Seat;
        return (
          <span key={seat} className="line">
            <span>{nameOf(table, seat)}</span>
            <span className="said">
              <ReservationBadge g={table.game} seat={seat} />
              {soloKind && c?.type === 'solo' && c.soloist === seat && <small>{soloKind}</small>}
              {c?.type === 'armut' && c.poor === seat && <small>{armutMit(c.cardCount, table.game.config.rules)}</small>}
            </span>
          </span>
        );
      })}
    </button>
  );
}
