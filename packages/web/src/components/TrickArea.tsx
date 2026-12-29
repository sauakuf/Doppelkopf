import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { cardId, cardLabel, currentWinningPlayIndex, tricksPerGame } from '@doppelkopf/engine';
import { type Table, actorOf } from '../useTable';
import { POS, bottomSeat, cardSrc, nameOf, posOf } from '../table-info';
import { CardMark } from './CardMark';

export function Trick({ table, highlight, children, extra, onPeek, peekSlot, statusSlot, notice, info }: {
  table: Table;
  highlight: boolean;
  children?: React.ReactNode;
  extra?: React.ReactNode;
  onPeek?: (on: boolean) => void;
  /** Platz für „Letzten Stich ansehen“ bei der eigenen Hand; ohne ihn (Zuschauer) steht der Knopf unter dem Stich. */
  peekSlot?: HTMLElement | null;
  /** Platz für die Statuszeile direkt über dem eigenen Namensschild: Dort kann die Hand sie nie verdecken. */
  statusSlot?: HTMLElement | null;
  /** Steht vorübergehend anstelle der Statuszeile (z. B. „Nach der Ansage gesperrt“). */
  notice?: string | null;
  /** Kurze Rückmeldung an derselben Stelle, zum Beispiel zum Lesezeichen. */
  info?: string | null;
}) {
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
  // Bleibt der letzte Stich lange offen, pulsiert „Zurück zum Stich“ wie „Weiter“ im Tutorial: Sonst wirkt es, als hinge das Spiel.
  const [nudgeBack, setNudgeBack] = useState(false);
  useEffect(() => {
    setNudgeBack(false);
    if (!peek) return;
    const t = setTimeout(() => setNudgeBack(true), 10_000);
    return () => clearTimeout(t);
  }, [peek]);
  const autoLast = current.length === 0 && !!last;
  const showingLast = !!last && (autoLast || peek);
  const plays = showingLast ? last!.plays : current;
  const best = showingLast ? plays.findIndex((p) => p.seat === last!.winner) : highlight ? currentWinningPlayIndex(g) : null;
  const actor = actorOf(g);
  const name = (s: number) => nameOf(table, s);

  let status = '';
  if (g.phase === 'reservations') status = actor === table.human ? 'Dein Vorbehalt?' : `${name(actor!)} überlegt …`;
  else if (g.phase === 'hochzeit-stich') status = actor === table.human ? '' : `${name(actor!)} hat Hochzeit und wählt den Findungsstich …`;
  else if (g.phase.startsWith('armut')) status = actor === table.human ? '' : `${name(actor!)} ist bei der Armut dran …`;
  else if (g.phase === 'playing') {
    const who = actor === table.human ? 'Du spielst' : `${name(actor!)} spielt`;
    status = peek && !autoLast ? `Letzter Stich: an ${last!.winner === table.human ? 'dich' : name(last!.winner)} (${last!.eyes} Punkte).` : showingLast ? `Stich an ${last.winner === table.human ? 'dich' : name(last.winner)} (${last.eyes} Punkte). ${who} auf.` : actor === table.human ? 'Du bist am Zug' : '';
  } else if (g.phase === 'finished' && last) status = `Letzter Stich an ${last.winner === table.human ? 'dich' : name(last.winner)}`;

  const peekButton = !children && last && !autoLast && (
    <button className={`peek${peek && nudgeBack ? ' nudge-weiter' : ''}`} onClick={() => setPeek(!peek)} aria-pressed={peek}>
      {peek ? 'Zurück zum Stich' : 'Letzten Stich ansehen'}
    </button>
  );

  const statusLine = info ? (
    <p className="status">{info}</p>
  ) : notice ? (
    <p className="status blocked">{notice}</p>
  ) : (
    <p className="status">
      {status}
      {g.phase === 'playing' && <span className="trickno"> Stich {Math.min(g.tricks.length + 1, tricksPerGame(g))}</span>}
    </p>
  );

  return (
    <div className="trickzone">
      {children}
      <div hidden={!!children} className={`trick ${showingLast ? 'done' : ''}`} role="group" aria-label={showingLast ? 'Letzter Stich' : 'Stich'}>
        {plays.map((p, i) => (
          <span
            key={cardId(p.card)}
            role="img"
            aria-label={`${name(p.seat)}: ${cardLabel(p.card)}${i === best ? (showingLast ? ', gewinnt den Stich' : ', liegt vorn') : ''}`}
            className={`tc ${POS[posOf(p.seat, bottomSeat(table))]} ${i === best ? 'best' : ''}`}
            style={{ zIndex: i + 1 }}
          >
            <img src={cardSrc(p.card)} alt="" draggable={false} />
            <CardMark card={p.card} />
          </span>
        ))}
      </div>
      {statusSlot ? createPortal(statusLine, statusSlot) : statusLine}
      {peekButton && (peekSlot ? createPortal(peekButton, peekSlot) : peekButton)}
      {extra}
    </div>
  );
}
