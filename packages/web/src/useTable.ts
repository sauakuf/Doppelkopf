import { useCallback, useEffect, useRef, useState } from 'react';
import { type BotLevel, type GameAction, type GameState, type QuitChoice, type Seat, applyAction, isStandingIn } from '@doppelkopf/engine';
import { archiveRound, saveTable } from './persist';
import { computeBotAction } from './bot-client';
import { botMoveSeed } from './bot-seed';
import type { LevelVote } from './net/protocol';
import { scriptedMove } from './saved-hands';
import {
  ACCUSE_MS,
  type Speed,
  type Table,
  type RoundOptions,
  actorOf,
  advance,
  botAccusationOf,
  announcementTracker,
  REVEAL_MS,
  allDeclared,
  botDelay,
  canAddCircle,
  declaredTracker,
  gameKeyOf,
  LAST_CARD_MS,
  isComputerSeat,
  isWatching,
  lastCardPlay,
  levelOf,
  moveLimitSec,
  newTable,
  moreAgreed,
  playOn,
  quitAlone,
  resolveVote,
  queueBotLevel,
  toggleQuit,
  voteMore,
  withdrawVote,
  undoLastPlay,
  wishRematch,
} from './table-logic';
export * from './table-logic';

export interface TableOptions {
  /** Wie lange nach einer An- oder Absage niemand eine Karte legen darf (ms). */
  blockMs: number;
  /** Nach der Vorbehaltsabfrage warten Computer `REVEAL_MS` mit der ersten Karte, solange die Übersicht steht. */
  reveal?: boolean;
  /** Computergegner warten, z. B. solange ein Dialog offen ist. */
  paused: boolean;
  /** Spielstand speichern und beendete Runden archivieren (aus für das Tutorial). */
  persist?: boolean;
  /** Die letzte Handkarte eines Menschen nach `LAST_CARD_MS` von selbst legen (aus für das Tutorial). */
  autoLastCard?: boolean;
  /** Computer mit festem Zufall rechnen lassen: gleiche Züge, gleiche Antworten (Blatt des Tages). */
  botSeed?: number;
  /** Gespeichertes Blatt: Züge von damals. Die anderen spielen sie nach, solange man selbst dieselben Karten legt. */
  script?: readonly GameAction[];
  /** Übungsmodus: Zug, den ein Computer hier unabhängig von seiner Stärke macht; null: Er entscheidet selbst. */
  fixedMove?: (game: GameState, seat: Seat) => GameAction | null;
}

export function useTable(initial: () => Table, { blockMs, reveal = false, paused, persist = true, autoLastCard = true, botSeed, script, fixedMove }: TableOptions) {
  const [table, setTable] = useState<Table>(initial);
  const [error, setError] = useState<string | null>(null);
  const [speed, setSpeed] = useState<Speed>('normal');
  const [blockUntil, setBlockUntil] = useState(0);
  // Kurz anhalten, z. B. solange der Mensch den letzten Stich ansieht.
  const [hold, setHold] = useState(false);
  // Wer aussetzt, kann das laufende Spiel (Nummer) vorspulen: Die Computer ziehen dann ohne Pause.
  const [skipKey, setSkipKey] = useState<number | null>(null);
  const tracker = useRef(announcementTracker());
  const key = gameKeyOf(table);
  const annCount = table.game.announcements.length;
  useEffect(() => {
    if (tracker.current(key, annCount) && blockMs > 0) setBlockUntil(Date.now() + blockMs);
  }, [key, annCount, blockMs]);
  const [revealUntil, setRevealUntil] = useState(0);
  const declared = useRef(declaredTracker());
  const done = allDeclared(table.game);
  useEffect(() => {
    if (declared.current(key, done) && reveal) setRevealUntil(Date.now() + REVEAL_MS);
  }, [key, done, reveal]);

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

  // Online-Zeitlimit je Zug (Hausregel, nur mit mehreren Menschen): danach zieht ein Computer (Mittel).
  useEffect(() => {
    const g = table.game;
    const actor = actorOf(g);
    const limit = moveLimitSec(table);
    if (limit <= 0 || paused || actor === null) return;
    let cancelled = false;
    const id = window.setTimeout(() => {
      void computeBotAction(g, actor, 'mittel').then((a) => {
        if (!cancelled && a) act(a);
      });
    }, limit * 1000);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table.game, paused]);

  // Letzte Karte: Es gibt nichts mehr zu entscheiden, also nach kurzer Wartezeit von selbst legen.
  useEffect(() => {
    const g = table.game;
    const action = autoLastCard && !paused && !hold ? lastCardPlay(g) : null;
    if (!action || isComputerSeat(table, action.seat)) return;
    const id = window.setTimeout(() => act(action), LAST_CARD_MS);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table.game, paused, hold, autoLastCard, act]);

  // Computergegner ziehen lassen, mit kleiner Pause, damit man folgen kann.
  useEffect(() => {
    const g = table.game;
    const actor = actorOf(g);
    const scripted = script && !paused && !hold ? scriptedMove(g, script, table.human) : null;
    if (scripted) {
      // Eine Ansage von damals, während man selbst dran ist, kommt sofort, damit man ihr nicht zuvorkommt.
      const id = window.setTimeout(() => act(scripted), actor === table.human ? 0 : botDelay(g, speed, blockUntil, Date.now(), revealUntil));
      return () => window.clearTimeout(id);
    }
    // Hat ein Computer ein Falschbedienen bemerkt, ruft er zuerst (kurz nachdem die Karte liegt).
    const accusation = paused || hold ? null : botAccusationOf(table);
    if (accusation) {
      const id = window.setTimeout(() => act(accusation), ACCUSE_MS);
      return () => window.clearTimeout(id);
    }
    // Der eigene Sitz zieht nur, wenn ein Computer vertretungsweise spielt (Online-Gastgeber „kurz weg“).
    if (paused || hold || actor === null || (actor === table.human && !isStandingIn(table.session, table.next.seatPlayers[actor]!)) || !isComputerSeat(table, actor)) return;
    // Rechnen (im Hintergrund) und Wartezeit laufen gleichzeitig; gezogen wird, wenn beides fertig ist.
    let cancelled = false;
    const cleanups: (() => void)[] = [];
    const wait = new Promise<void>((resolve) => {
      const id = window.setTimeout(resolve, skipKey === key && isWatching(table) ? 0 : botDelay(g, speed, blockUntil, Date.now(), revealUntil));
      cleanups.push(() => window.clearTimeout(id));
    });
    void Promise.all([fixedMove?.(g, actor) ?? computeBotAction(g, actor, levelOf(table, actor), botSeed === undefined ? undefined : botMoveSeed(botSeed, g)), wait]).then(([action]) => {
      if (!cancelled && action) act(action);
    });
    return () => {
      cancelled = true;
      cleanups.forEach((f) => f());
    };
  }, [table, speed, act, blockUntil, revealUntil, paused, hold, skipKey, key, botSeed, script, fixedMove]);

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
  /** Hausregel Revanche: gegen Computer geht es gleich mit denselben Karten weiter. */
  const rematch = useCallback((on: boolean) => setTable((t) => advance(wishRematch(t, 0, on))), []);
  // Die Computergegner schließen sich der Wahl des Menschen an.
  const vote = useCallback((choice: QuitChoice) => setTable((t) => resolveVote(t, [choice])), []);
  const withdraw = useCallback(() => setTable((t) => withdrawVote(t)), []);
  const toggleQuitRequest = useCallback(() => setTable(toggleQuit), []);
  // Gegen Computer gilt eine neue Spielstärke erst ab dem nächsten Geben (`player` -1 = alle).
  const changeLevel = useCallback((player: number, level: BotLevel) => setTable((t) => queueBotLevel(t, player, level)), []);
  const quitNow = useCallback((choice: QuitChoice) => setTable((t) => quitAlone(t, choice)), []);
  // Statt der Siegerehrung noch ein Umlauf: Die Partie endet trotzdem erst (Archiv, Rangliste, Erfolge), der Effekt unten spielt weiter.
  const more = useCallback((rounds: number) => setTable((t) => (t.session.finished ? playOn(t, rounds) : canAddCircle(t) ? advance(voteMore(t, 0, rounds)) : t)), []);
  const playingOn = persist && moreAgreed(table, [0]);
  useEffect(() => {
    if (playingOn) setTable((t) => (t.session.more ? playOn(t, t.session.more.rounds) : t));
  }, [playingOn]);
  const restart = useCallback((name: string, rounds: number, opts?: RoundOptions) => setTable(newTable(name, rounds, undefined, opts)), []);
  const replace = useCallback((t: Table) => setTable(t), []);
  /** Aussetzen gegen Computer: das laufende Spiel ohne Pausen zu Ende spielen lassen. */
  const skipGame = useCallback(() => setSkipKey(key), [key]);
  const undo = useCallback(() => setTable((t) => undoLastPlay(t) ?? t), []);

  return { table, act, error, setError, speed, setSpeed, setHold, continueSession, rematch, more, playingOn, restart, blockUntil, vote, withdraw, toggleQuitRequest, quitNow, changeLevel, replace, actRemote, update, undo, skipGame, skipping: skipKey === key };
}

export type TableControl = ReturnType<typeof useTable> & {
  /** Online: Text des Knopfs nach dem Spiel, solange auf andere gewartet wird. */
  nextLabel?: string;
  /** Online: Hinweis in der Abstimmung, wenn die eigene Stimme schon abgegeben ist. */
  voteWaiting?: string;
  /** Das Rundenende ist verbucht, und alle spielen gleich weiter: keine Siegerehrung, kein Endstand. */
  playingOn?: boolean;
  /** Online als Mitspieler: Einstellungen des Tisches sind Sache des Gastgebers. */
  remote?: boolean;
  /**
   * Online mit mehreren Menschen: Spielstärke eines Computers (`target` -1 = alle) nicht sofort ändern,
   * sondern zur Abstimmung stellen.
   */
  proposeLevel?: (target: number, level: BotLevel) => void;
  /** Online: laufende Abstimmung über die Spielstärke. */
  levelVote?: LevelVote | null;
};
