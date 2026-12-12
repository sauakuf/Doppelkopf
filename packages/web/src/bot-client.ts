import { type BotLevel, type GameAction, type GameState, type PlayReview, type Seat, botAction, reviewPlays } from '@doppelkopf/engine';
import { type Chances, type ChoiceKind, soloChances } from './win-chance';

/**
 * Computerzug berechnen: in einem Web Worker, wenn möglich, sonst direkt (Tests, alte Browser,
 * Umgebungen ohne Worker). Fällt der Worker aus, wird ab dann direkt gerechnet.
 */
let worker: Worker | null | undefined;
let nextId = 1;
const waiting = new Map<number, (a: never) => void>();

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    if (typeof Worker === 'undefined') return (worker = null);
    worker = new Worker(new URL('./bot-worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; action?: GameAction | null; chances?: Chances | null; review?: PlayReview[] | null }>) => {
      waiting.get(e.data.id)?.(('review' in e.data ? e.data.review : 'chances' in e.data ? e.data.chances : e.data.action) as never);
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

export function computeBotAction(state: GameState, seat: Seat, level: BotLevel): Promise<GameAction | null> {
  const w = getWorker();
  if (!w) return Promise.resolve(botAction(state, seat, level));
  const id = nextId++;
  return new Promise((resolve) => {
    waiting.set(id, (a: GameAction | null | undefined) => resolve(a === undefined ? botAction(state, seat, level) : a));
    try {
      w.postMessage({ id, state, seat, level });
    } catch {
      waiting.delete(id);
      fail();
      resolve(botAction(state, seat, level));
    }
  });
}

/** Gewinnchancen für die Solowahl, im Worker gerechnet (sonst direkt). */
export function computeChances(state: GameState, seat: Seat, kinds: ChoiceKind[]): Promise<Chances | null> {
  const direct = () => {
    try {
      return soloChances(state, seat, kinds);
    } catch {
      return null;
    }
  };
  const w = getWorker();
  if (!w) return Promise.resolve(direct());
  const id = nextId++;
  return new Promise((resolve) => {
    waiting.set(id, (c: Chances | null | undefined) => resolve(c === undefined ? direct() : c));
    try {
      w.postMessage({ id, state, seat, kinds });
    } catch {
      waiting.delete(id);
      resolve(direct());
    }
  });
}

/** Spielbericht: Stellen, an denen eine andere Karte im Schnitt mehr gebracht hätte (im Worker). */
export function computeReview(state: GameState, seat: Seat): Promise<PlayReview[] | null> {
  const direct = () => {
    try {
      return reviewPlays(state, seat, 150);
    } catch {
      return null;
    }
  };
  const w = getWorker();
  if (!w) return Promise.resolve(direct());
  const id = nextId++;
  return new Promise((resolve) => {
    waiting.set(id, (r: PlayReview[] | null | undefined) => resolve(r === undefined ? direct() : r));
    try {
      w.postMessage({ id, state, seat, review: true });
    } catch {
      waiting.delete(id);
      resolve(direct());
    }
  });
}
