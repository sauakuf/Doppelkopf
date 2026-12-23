import type { Action } from '@doppelkopf/stiche-engine';
import type { StTable } from './st-table';
import { frozenStAction } from './tagescomputer.js';

/** Zug der eingefrorenen Computer am Tisch des Tages: gleiche Züge, gleiche Antworten, unabhängig von den Computern der Engine. */
export function dailyStMove(t: StTable): Action | null {
  const { turn, actions } = t.game;
  return turn === null || !t.players[turn]!.computer ? null : frozenStAction(t.game, turn, t.seed + actions.length * 7919);
}
