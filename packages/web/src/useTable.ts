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
  type QuitChoice,
  endEarly,
  quitVoteDue,
  resolveQuitVote,
  resolveTableSettings,
  setQuitRequest,
  type BotLevel,
  type RuleSet,
} from '@doppelkopf/engine';
import { archiveRound, saveTable } from './persist';
import { computeBotAction } from './bot-client';
import { PRESETS } from './rules';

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
  /** Vor dem nächsten Geben wird abgestimmt, ob und wie die Runde vorzeitig endet. */
  pendingVote?: boolean;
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
  // Computer der Stufe „random+“ dürfen falsch bedienen.
  const revoke = next.seatPlayers.map((p) => session.players[p]!.level === 'random+');
  if (revoke.some(Boolean)) next.config = { ...next.config, revokeAllowed: revoke as [boolean, boolean, boolean, boolean] };
  const game = createGame(next.config, dealHands(seed, next.config.rules));
  return { session, next, game, human: next.seatPlayers.indexOf(0) as Seat };
}

/** Neuer Tisch: der Mensch (Index 0) gegen drei Computergegner. */
/** Einstellungen beim Anlegen einer Runde. */
export interface RoundOptions {
  /** Stärke von Computer 1–3. */
  levels?: BotLevel[];
  /** Spielregeln der Runde (Standard: Hausregeln ohne Pflichtsolo). */
  rules?: RuleSet;
}

/** Sitzt auf diesem Spielsitz ein Computer? (Online: Menschen auf anderen Geräten ziehen selbst.) */
export function isComputerSeat(t: Table, seat: Seat): boolean {
  return t.session.players[t.next.seatPlayers[seat]!]?.computer ?? true;
}

/** Stärke des Computers auf Spielsitz `seat` (alte Spielstände ohne Angabe: leicht). */
export function levelOf(t: Table, seat: Seat): BotLevel {
  return t.session.players[t.next.seatPlayers[seat]!]?.level ?? 'leicht';
}

export function newTable(name: string, rounds: number, seed = randomSeed(), opts: RoundOptions = {}): Table {
  const rules = opts.rules ?? PRESETS[0]!.rules;
  const settings = resolveTableSettings({ playerCount: 1, rounds, rules });
  const session = createSession([name || 'Du'], settings, { firstDealer: seed % 4, levels: opts.levels });
  return startGame(session, seed)!;
}

/** Online-Tisch: Gastgeber (Index 0) und Mitspieler, freie Plätze bekommen Computer. */
export function newOnlineTable(names: string[], rounds: number, seed = randomSeed(), opts: RoundOptions = {}): Table {
  const rules = opts.rules ?? PRESETS[0]!.rules;
  const settings = resolveTableSettings({ playerCount: names.length, rounds, rules });
  const session = createSession(names, settings, { firstDealer: seed % 4, levels: opts.levels });
  return startGame(session, seed)!;
}

/**
 * Beendetes Spiel in die Spielrunde übernehmen und das nächste geben (oder die Runde beenden).
 * Möchte jemand aufhören, wird vorher abgestimmt (`pendingVote`).
 */
export function advance(t: Table, seed = randomSeed()): Table {
  if (t.game.phase !== 'finished' || t.pendingVote) return t;
  const session = recordGame(t.session, t.game, t.next);
  if (quitVoteDue(session)) return { ...t, session, pendingVote: true };
  return startGame(session, seed) ?? { ...t, session };
}

/** Abstimmung auswerten und danach geben oder die Runde beenden. */
export function resolveVote(t: Table, votes: readonly QuitChoice[], seed = randomSeed()): Table {
  if (!t.pendingVote) return t;
  const session = resolveQuitVote(t.session, votes);
  return startGame(session, seed) ?? { ...t, session, pendingVote: false };
}

/** Alle Aufhören-Wünsche zurückgenommen: ohne Abstimmung weitergeben. */
export function withdrawVote(t: Table, seed = randomSeed()): Table {
  if (!t.pendingVote) return t;
  const session = { ...t.session, quitRequested: t.session.players.map(() => false) };
  return startGame(session, seed) ?? { ...t, session, pendingVote: false };
}

/**
 * Der Mensch sitzt allein mit Computern am Tisch und entscheidet selbst, wie die Runde endet.
 * Das laufende Spiel wird noch zu Ende gespielt. Ist es schon beendet und soll sofort Schluss
 * sein, wird es verbucht und die Runde abgeschlossen.
 */
export function quitAlone(t: Table, choice: QuitChoice): Table {
  if (t.session.finished || t.pendingVote) return t;
  const session = endEarly(t.session, choice, true);
  const out = { ...t, session };
  return t.game.phase === 'finished' && nextGame(recordGame(session, t.game, t.next)) === null ? advance(out) : out;
}

/** Spielstärke eines Computers in der laufenden Runde ändern; gilt ab dem nächsten Zug. */
export function setBotLevel(t: Table, player: number, level: BotLevel): Table {
  const p = t.session.players[player];
  if (!p?.computer || p.level === level) return t;
  const players = t.session.players.map((q, i) => (i === player ? { ...q, level } : q));
  return { ...t, session: { ...t.session, players } };
}

/** Der Mensch (Teilnehmer 0) möchte aufhören oder nimmt den Wunsch zurück. */
export const toggleQuit = (t: Table): Table => ({
  ...t,
  session: setQuitRequest(t.session, 0, !(t.session.quitRequested?.[0] ?? false)),
});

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
  /** Spielstand speichern und beendete Runden archivieren (aus für das Tutorial). */
  persist?: boolean;
}

export function useTable(initial: () => Table, { blockMs, paused, persist = true }: TableOptions) {
  const [table, setTable] = useState<Table>(initial);
  const [error, setError] = useState<string | null>(null);
  const [speed, setSpeed] = useState<Speed>('normal');
  const [blockUntil, setBlockUntil] = useState(0);
  // Kurz anhalten, z. B. solange der Mensch den letzten Stich ansieht.
  const [hold, setHold] = useState(false);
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

  /** Zug eines Mitspielers (online): ungültige Züge werden still verworfen. */
  const actRemote = useCallback((action: GameAction) => {
    setTable((t) => {
      try {
        return { ...t, game: applyAction(t.game, action) };
      } catch {
        return t;
      }
    });
  }, []);
  /** Tisch gezielt ändern (online: Wünsche, Stimmen, wer verbunden ist). */
  const update = useCallback((f: (t: Table) => Table) => setTable(f), []);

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
    if (paused || hold || actor === null || actor === table.human || !isComputerSeat(table, actor)) return;
    // Rechnen (im Hintergrund) und Wartezeit laufen gleichzeitig; gezogen wird, wenn beides fertig ist.
    let cancelled = false;
    const cleanups: (() => void)[] = [];
    const wait = new Promise<void>((resolve) => {
      const id = window.setTimeout(resolve, botDelay(g, speed, blockUntil, Date.now()));
      cleanups.push(() => window.clearTimeout(id));
    });
    void Promise.all([computeBotAction(g, actor, levelOf(table, actor)), wait]).then(([action]) => {
      if (!cancelled && action) act(action);
    });
    return () => {
      cancelled = true;
      cleanups.forEach((f) => f());
    };
  }, [table, speed, act, blockUntil, paused, hold]);

  // Spielstand nach jeder Änderung speichern; eine beendete Runde zusätzlich ins Archiv.
  useEffect(() => {
    if (persist) saveTable(table);
  }, [table, persist]);
  const finished = table.session.finished;
  const archived = useRef(finished);
  useEffect(() => {
    if (finished && !archived.current && persist && !table.session.replay) archiveRound(table.session);
    archived.current = finished;
  }, [finished, table.session, persist]);

  const continueSession = useCallback(() => setTable((t) => advance(t)), []);
  // Die Computergegner schließen sich der Wahl des Menschen an.
  const vote = useCallback((choice: QuitChoice) => setTable((t) => resolveVote(t, [choice])), []);
  const withdraw = useCallback(() => setTable((t) => withdrawVote(t)), []);
  const toggleQuitRequest = useCallback(() => setTable(toggleQuit), []);
  const changeLevel = useCallback((player: number, level: BotLevel) => setTable((t) => setBotLevel(t, player, level)), []);
  const quitNow = useCallback((choice: QuitChoice) => setTable((t) => quitAlone(t, choice)), []);
  const restart = useCallback((name: string, rounds: number, opts?: RoundOptions) => setTable(newTable(name, rounds, undefined, opts)), []);
  const replace = useCallback((t: Table) => setTable(t), []);

  return { table, act, error, setError, speed, setSpeed, setHold, continueSession, restart, blockUntil, vote, withdraw, toggleQuitRequest, quitNow, changeLevel, replace, actRemote, update };
}

export type TableControl = ReturnType<typeof useTable> & {
  /** Online: Text des Knopfs nach dem Spiel, solange auf andere gewartet wird. */
  nextLabel?: string;
  /** Online: Hinweis in der Abstimmung, wenn die eigene Stimme schon abgegeben ist. */
  voteWaiting?: string;
  /** Online als Mitspieler: Einstellungen des Tisches sind Sache des Gastgebers. */
  remote?: boolean;
};
