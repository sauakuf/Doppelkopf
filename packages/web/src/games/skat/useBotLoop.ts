import { useEffect } from 'react';
import { LAST_CARD_MS } from '../../table-logic';

/**
 * Lässt die Computer ziehen: Ist einer dran, wird sein Zug nach einer kurzen Pause ausgeführt.
 * `move` liefert den Zug (oder null), `delay` die Wartezeit für den aktuellen Stand (negativ: niemand muss ziehen).
 */
export function useBotLoop<S, A>(state: S | null, paused: boolean, move: (s: S) => A | null, apply: (a: A) => void, delay: (s: S) => number): void {
  useEffect(() => {
    if (!state || paused) return;
    const ms = delay(state);
    if (ms < 0) return;
    // Erst nach der Pause rechnen, damit der Tisch vorher gezeichnet ist.
    const id = window.setTimeout(() => {
      const a = move(state);
      if (a !== null) apply(a);
    }, ms);
    return () => window.clearTimeout(id);
    // Nur bei neuem Stand neu planen.
  }, [state, paused]);
}

/** Letzte Karte des Menschen: Es gibt nichts mehr zu entscheiden, also nach `LAST_CARD_MS` von selbst legen. */
export function useLastCard<S, A>(state: S, paused: boolean, move: (s: S) => A | null, apply: (a: A) => void): void {
  useBotLoop(state, paused, move, apply, (s) => (move(s) === null ? -1 : LAST_CARD_MS));
}
