import type { Action, GameState } from '@doppelkopf/stiche-engine';

/** Zug von „Schwer“ auf `seat`, wie er zum Zeitpunkt des Einfrierens gespielt hat; `seed` legt den Zufall fest. */
export declare function frozenStAction(state: GameState, seat: number, seed: number): Action | null;
