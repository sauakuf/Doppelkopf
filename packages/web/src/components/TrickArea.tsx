import { useEffect, useState } from 'react';
import { cardId, cardLabel, currentWinningPlayIndex, tricksPerGame } from '@doppelkopf/engine';
import { type Table, actorOf } from '../useTable';
import { POS, cardSrc, nameOf, posOf } from '../table-info';

export function Trick({ table, highlight, children, extra, onPeek }: { table: Table; highlight: boolean; children?: React.ReactNode; extra?: React.ReactNode; onPeek?: (on: boolean) => void }) {
  const g = table.game;
  const current = g.currentTrick?.plays ?? [];
  const last = g.tricks[g.tricks.length - 1];
  const [peek, setPeek] = useState(false);
  // Beim nächsten Stich wieder den laufenden zeigen.
  useEffect(() => setPeek(false), [g.tricks.length]);
  // Solange der letzte Stich offen liegt, warten die Computer.
  useEffect(() => {
    onPeek?.(peek);
    return () => onPeek?.(false);
  }, [peek, onPeek]);
  const autoLast = current.length === 0 && !!last;
  const showingLast = !!last && (autoLast || peek);
  const plays = showingLast ? last!.plays : current;
  const best = showingLast ? plays.findIndex((p) => p.seat === last!.winner) : highlight ? currentWinningPlayIndex(g) : null;
  const actor = actorOf(g);
  const name = (s: number) => nameOf(table, s);

  let status = '';
  if (g.phase === 'reservations') status = actor === table.human ? 'Dein Vorbehalt?' : `${name(actor!)} überlegt …`;
  else if (g.phase.startsWith('armut')) status = actor === table.human ? '' : `${name(actor!)} ist bei der Armut dran …`;
  else if (g.phase === 'playing') {
    const who = actor === table.human ? 'Du spielst' : `${name(actor!)} spielt`;
    status = peek && !autoLast ? `Letzter Stich: an ${last!.winner === table.human ? 'dich' : name(last!.winner)} (${last!.eyes} Punkte).` : showingLast ? `Stich an ${last.winner === table.human ? 'dich' : name(last.winner)} (${last.eyes} Punkte). ${who} auf.` : actor === table.human ? 'Du bist am Zug' : '';
  } else if (g.phase === 'finished' && last) status = `Letzter Stich an ${last.winner === table.human ? 'dich' : name(last.winner)}`;

  return (
    <div className="trickzone">
      {children}
      <div hidden={!!children} className={`trick ${showingLast ? 'done' : ''}`}>
        {plays.map((p, i) => (
          <img
            key={cardId(p.card)}
            src={cardSrc(p.card)}
            alt={`${name(p.seat)}: ${cardLabel(p.card)}`}
            className={`tc ${POS[posOf(p.seat, table.human)]} ${i === best ? 'best' : ''}`}
            style={{ zIndex: i + 1 }}
          />
        ))}
      </div>
      <p className="status" aria-live="polite">
        {status}
        {g.phase === 'playing' && <span className="trickno"> Stich {Math.min(g.tricks.length + 1, tricksPerGame(g))}</span>}
      </p>
      {!children && last && !autoLast && (
        <button className="peek" onClick={() => setPeek(!peek)} aria-pressed={peek}>
          {peek ? 'Zurück zum Stich' : 'Letzten Stich ansehen'}
        </button>
      )}
      {extra}
    </div>
  );
}
