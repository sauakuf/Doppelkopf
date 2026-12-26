/// <reference lib="webworker" />
import { type BotLevel, type ChoiceMove, type GameState, type RuleSet, type Seat, botAction, compareWithMaster, createRng } from '@doppelkopf/engine';
import { type GameState as SkatState, bidAdvice } from '@doppelkopf/skat-engine';
import { type SkatBotJob, runSkatBotJob } from './games/skat/skat-table';
import { type SchafkopfJob, runBotJob as runSchafkopfJob } from './games/schafkopf/table';
import { type ComputerGame, type ComputerGames, runComputerMove } from './games/computer-move';
import { type PracticeWish, searchDeal } from './practice';
import { gameReview } from './review';
import { soloChances, type ChoiceKind } from './win-chance';

type Msg = { id: number } & (
  | { skat: SkatBotJob }
  | { schafkopf: SchafkopfJob }
  | { computer: ComputerGame; table: ComputerGames[ComputerGame][0] }
  | { bidding: SkatState; seat: number }
  | { state: GameState; seat: Seat; level: BotLevel; seed?: number }
  | { state: GameState; seat: Seat; kinds: ChoiceKind[] }
  | { state: GameState; seat: Seat; review: true }
  | { compare: ChoiceMove; seat: Seat }
  | { wish: PracticeWish; rules: RuleSet; seed: number }
);

function solve(d: Msg) {
  if ('skat' in d) return runSkatBotJob(d.skat);
  if ('schafkopf' in d) return runSchafkopfJob(d.schafkopf);
  if ('computer' in d) return runComputerMove(d.computer, d.table);
  if ('bidding' in d) return bidAdvice(d.bidding, d.seat);
  if ('compare' in d) return compareWithMaster(d.compare, d.seat);
  if ('wish' in d) return searchDeal(d.wish, d.rules, d.seed);
  if ('review' in d) return gameReview(d.state, d.seat);
  if ('kinds' in d) return soloChances(d.state, d.seat, d.kinds);
  return botAction(d.state, d.seat, d.level, d.seed === undefined ? undefined : createRng(d.seed));
}

/** Rechnet Computerzüge, Gewinnchancen und Spielberichte abseits der Oberfläche, damit sie auch auf langsamen Handys flüssig bleibt. */
self.onmessage = (e: MessageEvent<Msg>) => {
  let result = null;
  try {
    result = solve(e.data);
  } catch {
    // null: kein Ergebnis
  }
  (self as unknown as Worker).postMessage({ id: e.data.id, result });
};
