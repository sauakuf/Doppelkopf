import type { BotLevel, ChoiceMove, GameAction, GameState, MasterCompare, RuleSet, Seat } from '@doppelkopf/engine';
import type { GameAction as SchafkopfAction } from '@doppelkopf/schafkopf-engine';
import type { BidAdvice, GameAction as SkatAction, GameState as SkatState } from '@doppelkopf/skat-engine';
import type { BotJob } from './bot-jobs';
import type { Computer } from './games/computer-move';
import type { SchafkopfJob } from './games/schafkopf/table';
import type { SkatBotJob } from './games/skat/skat-table';
import type { PracticeDeal, PracticeWish } from './practice';
import type { GameReview } from './review';
import type { Chances, ChoiceKind } from './win-chance';

/** Ohne Worker auf der Seite selbst rechnen. Die Computergegner aller Spiele werden erst dann geladen. */
const direct = (job: BotJob): Promise<unknown> => import('./bot-jobs').then((m) => m.runJob(job));

/**
 * Computerzug berechnen: in einem Web Worker, wenn möglich, sonst direkt (Tests, alte Browser,
 * Umgebungen ohne Worker). Fällt der Worker aus, wird ab dann direkt gerechnet.
 */
function workerLine() {
  let worker: Worker | null | undefined;
  let nextId = 1;
  const waiting = new Map<number, (result: unknown) => void>();

  function getWorker(): Worker | null {
    if (worker !== undefined) return worker;
    try {
      if (typeof Worker === 'undefined') return (worker = null);
      worker = new Worker(new URL('./bot-worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<{ id: number; result: unknown }>) => {
        waiting.get(e.data.id)?.(e.data.result);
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
    for (const [, resolve] of waiting) resolve(undefined);
    waiting.clear();
  }

  /**
   * Auftrag an den Worker schicken; ohne Worker oder wenn er ausfällt, wird direkt gerechnet. null: kein Ergebnis.
   * `dropWorker`: Lässt sich der Auftrag nicht verschicken, den Worker ganz aufgeben.
   */
  return function viaWorker<T>(job: BotJob, dropWorker = false): Promise<T | null> {
    const w = getWorker();
    if (!w) return direct(job) as Promise<T | null>;
    const id = nextId++;
    return new Promise<unknown>((resolve) => {
      waiting.set(id, (r) => resolve(r === undefined ? direct(job) : r));
      try {
        w.postMessage({ id, job });
      } catch {
        waiting.delete(id);
        if (dropWorker) fail();
        resolve(direct(job));
      }
    }) as Promise<T | null>;
  };
}

const viaWorker = workerLine();
/** Eigener Worker für die Genauigkeit: Sie rechnet neben dem nächsten Spiel weiter, ohne dass Computerzüge warten. */
const viaQuietWorker = workerLine();
/** Eigener Worker für den Übungsmodus: Er sucht das nächste Blatt, während noch gespielt wird. */
const viaDealWorker = workerLine();

/** `seed`: fester Zufall, damit dieselbe Lage immer denselben Zug ergibt (Blatt des Tages). */
export const computeBotAction = (state: GameState, seat: Seat, level: BotLevel, seed?: number) => viaWorker<GameAction>({ state, seat, level, seed }, true);

/** Gewinnchancen für die Solowahl. */
export const computeChances = (state: GameState, seat: Seat, kinds: ChoiceKind[]) => viaWorker<Chances>({ state, seat, kinds });

/** Spielbericht: fehlende und zu mutige Ansagen, die Armut-Rückgabe und ob ein (oder kein) Solo besser war. */
export const computeReview = (state: GameState, seat: Seat) => viaWorker<Omit<GameReview, 'plays'>>({ state, seat, review: true });

/** Genauigkeit: eine gelegte Karte im Vergleich zum Computer „Meister“. */
export const computeCompare = (move: ChoiceMove, seat: Seat) => viaQuietWorker<MasterCompare>({ compare: move, seat });

/** Übungsmodus: kurz nach einem Blatt nach Wunsch suchen; null, wenn noch keins gefunden ist. */
export const computeDeal = (wish: PracticeWish, rules: RuleSet, seed: number) => viaDealWorker<PracticeDeal>({ wish, rules, seed });

/** Computerzug beim Skat. */
export const computeSkatMove = (job: SkatBotJob) => viaWorker<SkatAction>({ skat: job });

/** Computerzug beim Schafkopf. */
export const computeSchafkopfMove = (job: SchafkopfJob) => viaWorker<SchafkopfAction>({ schafkopf: job });

/** Empfehlung beim Reizen. */
export const computeBidAdvice = (game: SkatState, seat: number) => viaWorker<BidAdvice>({ bidding: game, seat });

/** Computerzug in Bauernskat, Mau-Mau, Schwimmen und „Stiche ansagen“: die stärkste Stufe im Worker, sonst gleich hier. */
export const computerMove = <T, A>(computer: Computer<T, A>, table: T): A | null | Promise<A | null> =>
  computer.slow(table) ? viaWorker<A>({ computer: computer.game, table }) : computer.move(table);
