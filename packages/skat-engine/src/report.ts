import { cardId, parseCardId } from './cards.js';
import { applyActions, createGame } from './game.js';
import type { GameAction, GameConfig, GameResult, GameState } from './types.js';

export const REPORT_FORMAT_VERSION = 1;

/**
 * Spielbericht: alles, was nötig ist, um ein Spiel exakt nachzuspielen,
 * plus das Ergebnis für Statistiken. Reines JSON.
 */
export interface GameReport {
  formatVersion: typeof REPORT_FORMAT_VERSION;
  meta: Record<string, string | number | boolean | null>;
  config: GameConfig;
  initialHands: string[][];
  initialSkat: string[];
  actions: GameAction[];
  result: GameResult;
}

export function createReport(state: GameState, meta: GameReport['meta'] = {}): GameReport {
  if (state.phase !== 'finished' || !state.result) {
    throw new Error('Ein Spielbericht kann nur für ein beendetes Spiel erstellt werden');
  }
  return JSON.parse(
    JSON.stringify({
      formatVersion: REPORT_FORMAT_VERSION,
      meta,
      config: state.config,
      initialHands: state.initialHands.map((h) => h.map(cardId)),
      initialSkat: state.initialSkat.map(cardId),
      actions: state.actions,
      result: state.result,
    }),
  ) as GameReport;
}

/** Spielt einen Bericht nach und prüft, dass das gespeicherte Ergebnis stimmt. */
export function replayReport(report: GameReport): GameState {
  if (report.formatVersion !== REPORT_FORMAT_VERSION) {
    throw new Error(`Unbekannte Berichtsversion ${String(report.formatVersion)}`);
  }
  const start = createGame(
    report.config,
    report.initialHands.map((h) => h.map(parseCardId)),
    report.initialSkat.map(parseCardId),
  );
  const state = applyActions(start, report.actions);
  if (state.phase !== 'finished' || JSON.stringify(state.result) !== JSON.stringify(report.result)) {
    throw new Error('Der Spielbericht ist inkonsistent: Nachspielen ergibt ein anderes Ergebnis');
  }
  return state;
}
