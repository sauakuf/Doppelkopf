import type { GameAction, GameState, Seat } from '@doppelkopf/skat-engine';

/** Zug von „Könner“ auf `seat`, wie er zum Zeitpunkt des Einfrierens gespielt hat; `seed` legt den Zufall fest. */
export declare function frozenSkatAction(state: GameState, seat: Seat, seed: number): GameAction | null;
