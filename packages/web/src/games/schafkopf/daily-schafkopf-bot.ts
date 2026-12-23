import type { GameAction } from '@doppelkopf/schafkopf-engine';
import { type SchafkopfTable, botJob } from './table';
import { frozenSchafkopfAction } from './tagescomputer.js';

/** Zug der eingefrorenen Computer am Tisch des Tages: gleiche Züge, gleiche Antworten, unabhängig von den Computern der Engine. */
export function dailySchafkopfMove(t: SchafkopfTable): GameAction | null {
  const job = botJob(t);
  return job && frozenSchafkopfAction(job.game, job.seat, job.seed);
}
