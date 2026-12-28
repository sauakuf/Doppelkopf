/** Alles, was die Computer rechnen: im Web Worker (`bot-worker.ts`), ohne ihn auf der Seite selbst (`bot-client.ts`, dann erst bei Bedarf geladen). */
import { type BotLevel, type ChoiceMove, type GameState, type RuleSet, type Seat, botAction, compareWithMaster, createRng, reviewAnnouncements, reviewArmutReturn, reviewReservation } from '@doppelkopf/engine';
import { type GameState as SkatState, bidAdvice } from '@doppelkopf/skat-engine';
import type { Computer, ComputerGame } from './games/computer-move';
import { MAU_COMPUTER } from './games/maumau/mau-table';
import { type SchafkopfJob, runBotJob as runSchafkopfJob } from './games/schafkopf/table';
import { SCHWIMMEN_COMPUTER } from './games/schwimmen/table';
import { BAUERN_COMPUTER, type SkatBotJob, runSkatBotJob } from './games/skat/skat-table';
import { ST_COMPUTER } from './games/stiche/st-table';
import { type PracticeWish, searchDeal } from './practice';
import type { GameReview } from './review';
import { type ChoiceKind, soloChances } from './win-chance';

export type BotJob =
  | { skat: SkatBotJob }
  | { schafkopf: SchafkopfJob }
  | { computer: ComputerGame; table: unknown }
  | { bidding: SkatState; seat: number }
  | { state: GameState; seat: Seat; level: BotLevel; seed?: number }
  | { state: GameState; seat: Seat; kinds: ChoiceKind[] }
  | { state: GameState; seat: Seat; review: true }
  | { compare: ChoiceMove; seat: Seat }
  | { wish: PracticeWish; rules: RuleSet; seed: number };

const COMPUTERS = { bauernskat: BAUERN_COMPUTER, maumau: MAU_COMPUTER, schwimmen: SCHWIMMEN_COMPUTER, stiche: ST_COMPUTER } satisfies Record<ComputerGame, unknown>;

const gameReview = (state: GameState, seat: Seat): Omit<GameReview, 'plays'> => ({
  choice: reviewReservation(state, seat),
  armut: reviewArmutReturn(state, seat),
  announcements: reviewAnnouncements(state, seat),
});

function solve(d: BotJob): unknown {
  if ('skat' in d) return runSkatBotJob(d.skat);
  if ('schafkopf' in d) return runSchafkopfJob(d.schafkopf);
  if ('computer' in d) return (COMPUTERS[d.computer] as Computer<unknown, unknown>).move(d.table);
  if ('bidding' in d) return bidAdvice(d.bidding, d.seat);
  if ('compare' in d) return compareWithMaster(d.compare, d.seat);
  if ('wish' in d) return searchDeal(d.wish, d.rules, d.seed);
  if ('review' in d) return gameReview(d.state, d.seat);
  if ('kinds' in d) return soloChances(d.state, d.seat, d.kinds);
  return botAction(d.state, d.seat, d.level, d.seed === undefined ? undefined : createRng(d.seed));
}

/** Auftrag ausführen; Fehler beim Rechnen ergeben null, also „kein Ergebnis“. */
export function runJob(job: BotJob): unknown {
  try {
    return solve(job) ?? null;
  } catch {
    return null;
  }
}
