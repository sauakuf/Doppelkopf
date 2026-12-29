/**
 * Lesezeichen am eigenen Namen: Vor der ersten Karte merkt man sein Blatt vor, gespeichert wird es nach dem Spiel.
 * Früher geht es nicht: Online kennt das Gerät die Karten der anderen erst am Ende, und zu einem gespeicherten Blatt
 * gehört, wie es damals ausging.
 */
import { useEffect, useRef, useState } from 'react';
import { cardId, replayReport } from '@doppelkopf/engine';
import { removeHand, saveHand, savedId } from './saved-hands-store';
import { type SharedGame, sharedFromLastGame, sharedFromTable } from './share';
import { readText, writeText } from './storage';
import { myPlayer } from './table-info';
import { laidCount } from './table-logic';
import { type Table, gameKeyOf } from './useTable';

const KEY = 'doppelkopf.blattmerken.v1';

/** Woran das vorgemerkte Blatt wiederzuerkennen ist, auch nach dem Neuladen: Nummer in der Runde und die eigenen Karten. */
const markOf = (no: number, own: readonly string[]) => `${no}|${[...own].sort().join()}`;

export function markKey(t: Table): string | null {
  const own = t.game.initialHands[t.human];
  return own ? markOf(gameKeyOf(t), own.map(cardId)) : null;
}

/** Das vorgemerkte Spiel, sobald es zu Ende ist; auch noch, wenn man das Ende verpasst hat und schon neu gegeben ist. */
export function markedGame(t: Table, mark: string): SharedGame | null {
  if (t.game.phase === 'finished' && markKey(t) === mark) return t.game.result?.scoring === 'kein-spiel' ? null : sharedFromTable(t);
  const n = t.session.games.length - 1;
  const last = t.session.games[n];
  const own = last?.report.initialHands[last.seatPlayers.indexOf(myPlayer(t))];
  if (!last || !own || markOf(n, own) !== mark || last.report.result.scoring === 'kein-spiel') return null;
  try {
    return sharedFromLastGame(t, replayReport(last.report), last.seatPlayers);
  } catch {
    return null;
  }
}

/** Was beim Speichern nach dem Spiel herauskam, für den Knopf in der Abrechnung. */
export type Kept = { id: string; where: 'server' | 'gerät'; error: string | null } | { failed: string };

export interface HandMark {
  /** Das Lesezeichen steht da, bis die erste Karte auf dem Tisch liegt. */
  open: boolean;
  marked: boolean;
  toggle: () => void;
  /** Ergebnis für das gerade beendete Spiel. */
  kept: Kept | null;
}

export function useHandMark(table: Table, on: boolean): HandMark {
  const [mark, setMark] = useState(() => readText(KEY));
  const [kept, setKept] = useState<{ key: string | null; game: SharedGame; result: Kept } | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);
  const g = table.game;
  const key = markKey(table);
  const change = (m: string | null) => {
    writeText(KEY, m);
    setMark(m);
  };

  const store = async (game: SharedGame, at: string | null) => {
    let result: Kept;
    try {
      result = await saveHand(game);
    } catch (e) {
      result = { failed: (e as Error).message };
    }
    if (alive.current) setKept({ key: at, game, result });
  };

  useEffect(() => {
    if (!on) return;
    const game = mark && markedGame(table, mark);
    if (game) {
      change(null);
      void store(game, mark);
      return;
    }
    // „Falsch bedient!“ nach dem letzten Stich gehört noch zum Spiel: Dann die neue Fassung statt der alten.
    if (g.phase !== 'finished' || !kept || kept.key !== key || 'failed' in kept.result || g.actions.length === kept.game.actions.length) return;
    const now = sharedFromTable(table);
    void (async () => {
      if (!(await savedId(kept.game))) return; // inzwischen am Knopf wieder entfernt
      await removeHand((kept.result as { id: string }).id);
      await store(now, key);
    })().catch(() => {}); // Server antwortet nicht: Die alte Fassung bleibt.
  }, [on, mark, kept, key, g.phase, g.actions.length, table.session.games.length]);

  const marked = key !== null && mark === key;
  return {
    open: on && key !== null && g.phase !== 'finished' && laidCount(g) === 0,
    marked,
    toggle: () => change(marked ? null : key),
    kept: kept && kept.key === key ? kept.result : null,
  };
}
