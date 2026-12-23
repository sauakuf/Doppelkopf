import type { GameAction, GameState } from '@doppelkopf/schafkopf-engine';

/** Zug von „Könner“ auf `seat`, wie er zum Zeitpunkt des Einfrierens gespielt hat; `seed` legt den Zufall fest. */
export declare function frozenSchafkopfAction(state: GameState, seat: number, seed: number): GameAction | null;
