import { type BotLevel, type GameAction, type GameState, type Seat, botAction } from '@doppelkopf/engine';

/**
 * Computerzug berechnen: in einem Web Worker, wenn möglich, sonst direkt (Tests, alte Browser,
 * Umgebungen ohne Worker). Fällt der Worker aus, wird ab dann direkt gerechnet.
 */
let worker: Worker | null | undefined;
let nextId = 1;
const waiting = new Map<number, (a: GameAction | null) => void>();

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    if (typeof Worker === 'undefined') return (worker = null);
    worker = new Worker(new URL('./bot-worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; action: GameAction | null }>) => {
      waiting.get(e.data.id)?.(e.data.action);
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
  for (const [, resolve] of waiting) resolve(undefined as unknown as null);
  waiting.clear();
}

export function computeBotAction(state: GameState, seat: Seat, level: BotLevel): Promise<GameAction | null> {
  const w = getWorker();
  if (!w) return Promise.resolve(botAction(state, seat, level));
  const id = nextId++;
  return new Promise((resolve) => {
    waiting.set(id, (a) => resolve(a === undefined ? botAction(state, seat, level) : a));
    try {
      w.postMessage({ id, state, seat, level });
    } catch {
      waiting.delete(id);
      fail();
      resolve(botAction(state, seat, level));
    }
  });
}
