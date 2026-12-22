import type { GameAction } from '@doppelkopf/skat-engine';
import { type SkatTable, skatBotJob } from './skat-table';
import { frozenSkatAction } from './tagescomputer.js';

/** Zug der eingefrorenen Computer am Tisch des Tages: gleiche Züge, gleiche Antworten, unabhängig von den Skat-Computern der Engine. */
export function dailySkatMove(t: SkatTable): GameAction | null {
  const job = skatBotJob(t);
  for (const { seat } of job?.bots ?? []) {
    const a = frozenSkatAction(job!.game, seat, job!.seed);
    if (a) return a;
  }
  return null;
}
