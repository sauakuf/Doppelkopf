import { useEffect } from 'react';
import { LAST_CARD_MS } from '../../table-logic';

/**
 * Lässt die Computer ziehen: Ist einer dran, wird sein Zug nach einer kurzen Pause ausgeführt.
 * `move` liefert den Zug (oder null), `delay` die Wartezeit für den aktuellen Stand (negativ: niemand muss ziehen).
 * `move` darf auch ein Versprechen liefern (Zug aus dem Hintergrund); ist der Stand laut `slow` aufwendig,
 * wird sofort gerechnet und die Pause läuft daneben.
 */
export function useBotLoop<S, A>(state: S | null, paused: boolean, move: (s: S) => A | null | Promise<A | null>, apply: (a: A) => void, delay: (s: S) => number, slow?: (s: S) => boolean): void {
  useEffect(() => {
    if (!state || paused) return;
    const ms = delay(state);
    if (ms < 0) return;
    let id = 0;
    let gone = false;
    const run = (a: A | null) => {
      if (!gone && a !== null) apply(a);
    };
    if (slow?.(state)) {
      const until = Date.now() + ms;
      void Promise.resolve(move(state)).then((a) => {
        if (!gone) id = window.setTimeout(() => run(a), Math.max(0, until - Date.now()));
      });
    } else {
      // Erst nach der Pause rechnen, damit der Tisch vorher gezeichnet ist.
      id = window.setTimeout(() => {
        const a = move(state);
        if (a instanceof Promise) void a.then(run);
        else run(a);
      }, ms);
    }
    return () => {
      gone = true;
      window.clearTimeout(id);
    };
    // Nur bei neuem Stand neu planen.
  }, [state, paused]);
}

/** Letzte Karte des Menschen: Es gibt nichts mehr zu entscheiden, also nach `LAST_CARD_MS` von selbst legen. */
export function useLastCard<S, A>(state: S | null, paused: boolean, move: (s: S) => A | null, apply: (a: A) => void): void {
  useBotLoop(state, paused, move, apply, (s) => (move(s) === null ? -1 : LAST_CARD_MS));
}
