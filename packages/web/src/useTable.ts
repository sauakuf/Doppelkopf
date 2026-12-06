import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type GameAction,
  type GameState,
  type NextGame,
  type Seat,
  type SessionState,
  applyAction,
  createGame,
  createSession,
  dealHands,
  nextGame,
  recordGame,
  resolveTableSettings,
  simpleBotAction,
} from '@doppelkopf/engine';

export type Speed = 'langsam' | 'normal' | 'schnell';
/** Wartezeiten der Computergegner je Tempo (ms). */
const DELAY: Record<Speed, { card: number; trick: number }> = {
  langsam: { card: 1100, trick: 2200 },
  normal: { card: 650, trick: 1500 },
  schnell: { card: 250, trick: 700 },
};

export interface Table {
  session: SessionState;
  next: NextGame;
  game: GameState;
  /** Spielsitz (0–3) des Menschen in diesem Spiel. */
  human: Seat;
}

/** Wer gerade handeln muss (auch in den Armut-Phasen), oder null. */
export function actorOf(g: GameState): Seat | null {
  const c = g.contract;
  if (g.phase === 'armut-geben' && c?.type === 'armut') return c.poor;
  if (g.phase === 'armut-rueckgabe' && c?.type === 'armut') return c.partner;
  if (g.phase === 'finished') return null;
  return g.turn;
}

function randomSeed(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0]!;
}

function startGame(session: SessionState, seed: number): Table | null {
  const next = nextGame(session);
  if (!next) return null;
  const game = createGame(next.config, dealHands(seed, next.config.rules));
  return { session, next, game, human: next.seatPlayers.indexOf(0) as Seat };
}

/** Neuer Tisch: der Mensch (Index 0) gegen drei Computergegner. */
export function newTable(name: string, rounds: number, seed = randomSeed()): Table {
  // Pflichtsolo ist aus, solange die Computergegner keine Soli spielen.
  const settings = resolveTableSettings({ playerCount: 1, rounds, rules: { pflichtsolo: false } });
  const session = createSession([name || 'Du'], settings, { firstDealer: seed % 4 });
  return startGame(session, seed)!;
}

/** Beendetes Spiel in die Spielrunde übernehmen und das nächste geben (oder die Runde beenden). */
export function advance(t: Table, seed = randomSeed()): Table {
  if (t.game.phase !== 'finished') return t;
  const session = recordGame(t.session, t.game, t.next);
  return startGame(session, seed) ?? { ...t, session };
}

/** Eindeutige Nummer des laufenden Spiels innerhalb der Spielrunde. */
export const gameKeyOf = (t: Table): number => t.session.games.length;

/** Pause, bevor ein Computergegner zieht: nach einem Stich länger, nach einer Ansage bis die Sperre endet. */
export function botDelay(g: GameState, speed: Speed, blockUntil: number, now: number): number {
  const d = DELAY[speed];
  const trickJustDone = g.phase === 'playing' && g.currentTrick?.plays.length === 0 && g.tricks.length > 0;
  let wait = trickJustDone ? d.trick : g.phase === 'reservations' ? d.card / 2 : d.card;
  if (g.phase === 'playing') wait = Math.max(wait, blockUntil - now + 150);
  return wait;
}

/** Zählt An- und Absagen je Spiel mit und meldet, ob seit dem letzten Aufruf eine neue dazukam. */
export function announcementTracker() {
  let seen = { key: -1, count: 0 };
  return (key: number, count: number): boolean => {
    const fresh = key === seen.key && count > seen.count;
    seen = { key, count };
    return fresh;
  };
}

export interface TableOptions {
  /** Wie lange nach einer An- oder Absage niemand eine Karte legen darf (ms). */
  blockMs: number;
  /** Computergegner warten, z. B. solange ein Dialog offen ist. */
  paused: boolean;
}

export function useTable(initial: () => Table, { blockMs, paused }: TableOptions) {
  const [table, setTable] = useState<Table>(initial);
  const [error, setError] = useState<string | null>(null);
  const [speed, setSpeed] = useState<Speed>('normal');
  const [blockUntil, setBlockUntil] = useState(0);
  const tracker = useRef(announcementTracker());
  const key = gameKeyOf(table);
  const annCount = table.game.announcements.length;
  useEffect(() => {
    if (tracker.current(key, annCount) && blockMs > 0) setBlockUntil(Date.now() + blockMs);
  }, [key, annCount, blockMs]);

  const act = useCallback((action: GameAction) => {
    setTable((t) => {
      try {
        const game = applyAction(t.game, action);
        setError(null);
        return { ...t, game };
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return t;
      }
    });
  }, []);

  // Fehlermeldungen nach ein paar Sekunden ausblenden.
  useEffect(() => {
    if (!error) return;
    const id = window.setTimeout(() => setError(null), 4000);
    return () => window.clearTimeout(id);
  }, [error]);

  // Computergegner ziehen lassen, mit kleiner Pause, damit man folgen kann.
  useEffect(() => {
    const g = table.game;
    const actor = actorOf(g);
    if (paused || actor === null || actor === table.human) return;
    const id = window.setTimeout(() => {
      const action = simpleBotAction(g, actor);
      if (action) act(action);
    }, botDelay(g, speed, blockUntil, Date.now()));
    return () => window.clearTimeout(id);
  }, [table, speed, act, blockUntil, paused]);

  const continueSession = useCallback(() => setTable((t) => advance(t)), []);
  const restart = useCallback((name: string, rounds: number) => setTable(newTable(name, rounds)), []);

  return { table, act, error, setError, speed, setSpeed, continueSession, restart, blockUntil };
}
