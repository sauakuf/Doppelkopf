import { type BotLevel, type ChoiceMove, type GameAction, type GameState, type MasterCompare, type RuleSet, type Seat, botAction, compareWithMaster, createRng } from '@doppelkopf/engine';
import { type BidAdvice, type GameAction as SkatAction, type GameState as SkatState, bidAdvice } from '@doppelkopf/skat-engine';
import { type SkatBotJob, runSkatBotJob } from './games/skat/skat-table';
import type { GameAction as SchafkopfAction } from '@doppelkopf/schafkopf-engine';
import { type SchafkopfJob, runBotJob as runSchafkopfJob } from './games/schafkopf/table';
import { type ComputerGame, type ComputerGames, isSlowTable, runComputerMove } from './games/computer-move';
import { type GameReview, gameReview } from './review';
import { type PracticeDeal, type PracticeWish, searchDeal } from './practice';
import { type Chances, type ChoiceKind, soloChances } from './win-chance';

/**
 * Computerzug berechnen: in einem Web Worker, wenn möglich, sonst direkt (Tests, alte Browser,
 * Umgebungen ohne Worker). Fällt der Worker aus, wird ab dann direkt gerechnet.
 */
function workerLine() {
  let worker: Worker | null | undefined;
  let nextId = 1;
  const waiting = new Map<number, (a: never) => void>();

  function getWorker(): Worker | null {
    if (worker !== undefined) return worker;
    try {
      if (typeof Worker === 'undefined') return (worker = null);
      worker = new Worker(new URL('./bot-worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<{ id: number; result: unknown }>) => {
        waiting.get(e.data.id)?.(e.data.result as never);
        waiting.delete(e.data.id);
      };
      worker.onerror = () => fail();
    } catch {
      worker = null;
    }
    return worker;
  }

  function fail() {
    worker?.terminate();
    worker = null;
    for (const [, resolve] of waiting) resolve(undefined as never);
    waiting.clear();
  }

  /**
   * Auftrag an den Worker schicken; ohne Worker, wenn er ausfällt oder nichts liefert, wird `direct` gerechnet.
   * `dropWorker`: Lässt sich der Auftrag nicht verschicken, den Worker ganz aufgeben.
   */
  return function viaWorker<T>(message: Record<string, unknown>, direct: () => T, dropWorker = false): Promise<T> {
    const w = getWorker();
    if (!w) return Promise.resolve(direct());
    const id = nextId++;
    return new Promise((resolve) => {
      waiting.set(id, (r: T | undefined) => resolve(r === undefined ? direct() : r));
      try {
        w.postMessage({ id, ...message });
      } catch {
        waiting.delete(id);
        if (dropWorker) fail();
        resolve(direct());
      }
    });
  };
}

const viaWorker = workerLine();
/** Eigener Worker für die Genauigkeit: Sie rechnet neben dem nächsten Spiel weiter, ohne dass Computerzüge warten. */
const viaQuietWorker = workerLine();
/** Eigener Worker für den Übungsmodus: Er sucht das nächste Blatt, während noch gespielt wird. */
const viaDealWorker = workerLine();

/** Fehler beim Rechnen ergeben „kein Ergebnis“. */
function orNull<T>(f: () => T): () => T | null {
  return () => {
    try {
      return f();
    } catch {
      return null;
    }
  };
}

/** `seed`: fester Zufall, damit dieselbe Lage immer denselben Zug ergibt (Blatt des Tages). */
export function computeBotAction(state: GameState, seat: Seat, level: BotLevel, seed?: number): Promise<GameAction | null> {
  return viaWorker({ state, seat, level, seed }, () => botAction(state, seat, level, seed === undefined ? undefined : createRng(seed)), true);
}

/** Gewinnchancen für die Solowahl, im Worker gerechnet (sonst direkt). */
export function computeChances(state: GameState, seat: Seat, kinds: ChoiceKind[]): Promise<Chances | null> {
  return viaWorker({ state, seat, kinds }, orNull(() => soloChances(state, seat, kinds)));
}

/** Spielbericht: fehlende und zu mutige Ansagen, die Armut-Rückgabe und ob ein (oder kein) Solo besser war (im Worker). */
export function computeReview(state: GameState, seat: Seat): Promise<Omit<GameReview, 'plays'> | null> {
  return viaWorker({ state, seat, review: true }, orNull(() => gameReview(state, seat)));
}

/** Genauigkeit: eine gelegte Karte im Vergleich zum Computer „Meister“ (im eigenen Worker). */
export function computeCompare(move: ChoiceMove, seat: Seat): Promise<MasterCompare | null> {
  return viaQuietWorker({ compare: move, seat }, orNull(() => compareWithMaster(move, seat)));
}

/** Übungsmodus: kurz nach einem Blatt nach Wunsch suchen; null, wenn noch keins gefunden ist. */
export function computeDeal(wish: PracticeWish, rules: RuleSet, seed: number): Promise<PracticeDeal | null> {
  return viaDealWorker({ wish, rules, seed }, orNull(() => searchDeal(wish, rules, seed)));
}

/** Computerzug beim Skat (im Worker). */
export function computeSkatMove(job: SkatBotJob): Promise<SkatAction | null> {
  return viaWorker({ skat: job }, orNull(() => runSkatBotJob(job)));
}

/** Computerzug beim Schafkopf (im Worker). */
export function computeSchafkopfMove(job: SchafkopfJob): Promise<SchafkopfAction | null> {
  return viaWorker({ schafkopf: job }, orNull(() => runSchafkopfJob(job)));
}

/** Computerzug in Bauernskat, Mau-Mau, Schwimmen und „Stiche ansagen“: die stärkste Stufe im Worker, sonst direkt. */
export function computerMove<G extends ComputerGame>(game: G, table: ComputerGames[G][0]): ComputerGames[G][1] | null | Promise<ComputerGames[G][1] | null> {
  const direct = () => runComputerMove(game, table);
  return isSlowTable(game, table) ? viaWorker({ computer: game, table }, orNull(direct)) : direct();
}

/** Empfehlung beim Reizen (im Worker). */
export function computeBidAdvice(game: SkatState, seat: number): Promise<BidAdvice | null> {
  return viaWorker({ bidding: game, seat }, orNull(() => bidAdvice(game, seat)));
}
