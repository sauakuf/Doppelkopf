import { useEffect, useMemo, useState } from 'react';
import { type GameState, type Seat, choiceMoves } from '@doppelkopf/engine';
import { computeLikeMaster } from '../bot-client';

export interface AccuracyScore {
  /** Karten, die der Meister auch gelegt hätte. */
  same: number;
  /** Karten, bei denen es eine Wahl gab. */
  total: number;
}

/**
 * Anteil der eigenen Karten, die der Computer „Meister“ auch gelegt hätte. Gerechnet wird Karte für Karte im
 * Hintergrund, damit Computerzüge des nächsten Spiels nicht warten müssen; beim Schließen hört es auf.
 * undefined: wird gerechnet, null: nichts zu zeigen.
 */
function useAccuracy(game: GameState, seat: number): AccuracyScore | null | undefined {
  const [score, setScore] = useState<AccuracyScore | null | undefined>(undefined);
  // Online kommt derselbe Spielstand öfter als neues Objekt an: Nur ein anderes Spiel rechnet neu.
  const key = useMemo(() => JSON.stringify([seat, game.initialHands, game.actions.length]), [game, seat]);
  useEffect(() => {
    let stopped = false;
    setScore(undefined);
    void (async () => {
      const moves = choiceMoves(game, seat as Seat);
      let same = 0;
      for (const m of moves) {
        // Ohne Web Worker rechnet der Browser selbst: Dazwischen darf die Oberfläche reagieren.
        await new Promise((r) => setTimeout(r));
        if (stopped) return;
        const like = await computeLikeMaster(m, seat as Seat);
        if (like === null) throw new Error('kein Ergebnis');
        if (like) same++;
      }
      if (!stopped) setScore(moves.length ? { same, total: moves.length } : null);
    })().catch(() => {
      if (!stopped) setScore(null);
    });
    return () => {
      stopped = true;
    };
  }, [key]);
  return score;
}

/** Genauigkeit in der Abrechnung; aufgeklappt steht, was sie bedeutet. */
export function AccuracyLine({ score }: { score: AccuracyScore | null | undefined }) {
  if (score === null) return null;
  return (
    <details className="accuracy">
      <summary>
        {score ? (
          <>
            Genauigkeit: <b>{Math.round((score.same / score.total) * 100)} %</b>{' '}
            <span className="nowrap">
              ({score.same} von {score.total} {score.total === 1 ? 'Karte' : 'Karten'} wie der Meister)
            </span>
          </>
        ) : (
          'Genauigkeit wird gerechnet …'
        )}
      </summary>
      <p className="small">
        So viele deiner Karten hätte der Computer „Meister“ auch gelegt, nur mit deinem Wissen in dem Moment. Es zählen nur Stellen, an denen du
        eine Wahl hattest. Bei fast gleich guten Karten schwankt auch der Meister, er selbst kommt im Schnitt auf etwa 90 %.
      </p>
    </details>
  );
}

export function Accuracy({ game, seat }: { game: GameState; seat: number }) {
  return <AccuracyLine score={useAccuracy(game, seat)} />;
}
