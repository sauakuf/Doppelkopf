import { useEffect, useState } from 'react';
import type { BidAdvice, GameState } from '@doppelkopf/skat-engine';
import { computeBidAdvice } from '../../bot-client';

/** Empfehlung in Worten: erst was zu tun ist, dann warum. */
export function adviceText(a: BidAdvice, alone: boolean): { head: string; why: string } {
  const go = alone ? 'spielen' : 'weiter reizen';
  const head = `${a.close ? 'Knapp, eher ' : ''}${a.play ? go : 'passen'}`;
  const chance = `Gewinnchance mit ${a.value}: etwa ${Math.round(a.win * 100)}\u00a0%.`;
  // Verloren zählt doppelt, deshalb reicht eine Chance von gut der Hälfte nicht.
  const why = a.play ? (alone ? chance : `${chance} Lohnt sich bis ${a.upTo}.`) : `${chance} Das reicht ${a.close ? 'nicht ganz' : 'nicht'}, denn verlorene Spiele zählen doppelt.`;
  return { head: head[0]!.toUpperCase() + head.slice(1), why };
}

/** Beim Reizen: weiter oder passen? Gerechnet nur aus den eigenen Karten, im Hintergrund. */
export function BidAdviceLine({ game, seat }: { game: GameState; seat: number }) {
  const [advice, setAdvice] = useState<BidAdvice | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    setAdvice(undefined);
    void computeBidAdvice(game, seat).then((a) => live && setAdvice(a));
    return () => {
      live = false;
    };
    // Neu rechnen nur, wenn wirklich weiter gereizt wurde (online kommt derselbe Stand öfter).
  }, [game.actions.length, seat]);
  if (advice === null) return null;
  if (advice === undefined) return <p className="small">Empfehlung wird gerechnet …</p>;
  const { head, why } = adviceText(advice, game.bidding.stage === 3);
  return (
    <p className="small bid-advice" role="status">
      <b>Empfehlung: {head}.</b> {why}
    </p>
  );
}
