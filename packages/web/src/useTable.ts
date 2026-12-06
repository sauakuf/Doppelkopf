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

function startGame(session: SessionState): Table | null {
  const next = nextGame(session);
  if (!next) return null;
  const game = createGame(next.config, dealHands(randomSeed(), next.config.rules));
  return { session, next, game, human: next.seatPlayers.indexOf(0) as Seat };
}

export function newTable(name: string, rounds: number): Table {
  // Pflichtsolo ist aus, solange die Computergegner keine Soli spielen.
  const settings = resolveTableSettings({ playerCount: 1, rounds, rules: { pflichtsolo: false } });
  const session = createSession([name || 'Du'], settings, { firstDealer: Math.floor(Math.random() * 4) });
  return startGame(session)!;
}

/** `blockMs`: wie lange nach einer An- oder Absage niemand eine Karte legen darf. */
export function useTable(initial: () => Table, blockMs = 0) {
  const [table, setTable] = useState<Table>(initial);
  const [error, setError] = useState<string | null>(null);
  const [speed, setSpeed] = useState<Speed>('normal');
  const timer = useRef<number | undefined>(undefined);
  const [blockUntil, setBlockUntil] = useState(0);
  const annCount = table.game.announcements.length;
  const lastAnnCount = useRef(annCount);
  useEffect(() => {
    if (annCount > lastAnnCount.current && blockMs > 0) setBlockUntil(Date.now() + blockMs);
    lastAnnCount.current = annCount;
  }, [annCount, blockMs]);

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

  // Computergegner ziehen lassen, mit kleiner Pause, damit man folgen kann.
  useEffect(() => {
    const g = table.game;
    const actor = actorOf(g);
    if (actor === null || actor === table.human) return;
    const trickJustDone = g.phase === 'playing' && g.currentTrick?.plays.length === 0 && g.tricks.length > 0;
    const d = DELAY[speed];
    let wait = trickJustDone ? d.trick : g.phase === 'reservations' ? d.card / 2 : d.card;
    // Nach einer Ansage ist das Legen gesperrt.
    if (g.phase === 'playing') wait = Math.max(wait, blockUntil - Date.now() + 150);
    timer.current = window.setTimeout(() => {
      const action = simpleBotAction(g, actor);
      if (action) act(action);
    }, wait);
    return () => window.clearTimeout(timer.current);
  }, [table, speed, act, blockUntil]);

  /** Beendetes Spiel übernehmen und das nächste geben. */
  const continueSession = useCallback(() => {
    setTable((t) => {
      if (t.game.phase !== 'finished') return t;
      const session = recordGame(t.session, t.game, t.next);
      return startGame(session) ?? { ...t, session };
    });
  }, []);

  const restart = useCallback((name: string, rounds: number) => setTable(newTable(name, rounds)), []);

  return { table, act, error, setError, speed, setSpeed, continueSession, restart, blockUntil };
}
