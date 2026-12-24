/** Züge der Computer in Bauernskat, Mau-Mau, Schwimmen und „Stiche ansagen“, auch für den Hintergrund (`bot-worker.ts`). */
import type { BauernAction } from '@doppelkopf/skat-engine';
import type { Action as StAction } from '@doppelkopf/stiche-engine';
import type { MauAction } from './maumau/engine';
import { type MauTable, mauComputerMove } from './maumau/mau-table';
import type { Action as SwimAction, Match } from './schwimmen/engine';
import { botMove } from './schwimmen/table';
import { type BauernTable, bauernBotMove } from './skat/skat-table';
import { type StTable, stBotMove } from './stiche/st-table';

/** Tisch und Zug je Spiel. */
export interface ComputerGames {
  bauernskat: [BauernTable, BauernAction];
  maumau: [MauTable, MauAction];
  schwimmen: [Match, SwimAction];
  stiche: [StTable, StAction];
}
export type ComputerGame = keyof ComputerGames;

const MOVES: { [G in ComputerGame]: (t: ComputerGames[G][0]) => ComputerGames[G][1] | null } = {
  bauernskat: bauernBotMove,
  maumau: mauComputerMove,
  schwimmen: botMove,
  stiche: stBotMove,
};

/** Rechnet hier die stärkste Stufe? Dann gehört der Zug in den Hintergrund. */
const SLOW: { [G in ComputerGame]: (t: ComputerGames[G][0]) => boolean } = {
  bauernskat: (t) => t.level === 'profi' && t.game.phase !== 'finished',
  maumau: (t) => t.game.turn !== null && t.players[t.game.turn]!.computer && t.levels[t.game.turn] === 'profi',
  schwimmen: ({ players, round }) => round.turn !== null && players[round.turn]!.computer && players[round.turn]!.level === 'profi',
  stiche: (t) => t.game.turn !== null && t.players[t.game.turn]!.computer && t.players[t.game.turn]!.level === 'profi',
};

export const runComputerMove = <G extends ComputerGame>(game: G, table: ComputerGames[G][0]): ComputerGames[G][1] | null => MOVES[game](table);
export const isSlowTable = <G extends ComputerGame>(game: G, table: ComputerGames[G][0]): boolean => SLOW[game](table);
