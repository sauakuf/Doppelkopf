/** Welche Figur wer am Tisch hat. */
import { createContext } from 'react';
import { type Figure, botFigure } from './figure';
import { ownFigure } from './profile-store';
import { myPlayer } from './table-info';
import type { Table } from './useTable';

/** Am Online-Tisch: gewählte Figuren je Teilnehmer, wie der Tisch sie meldet. */
export const FiguresContext = createContext<readonly (Figure | null)[] | undefined>(undefined);

/** Computergegner stehen als das Tier aus ihrem Namen da. Null: Standard in der Farbe des Platzes. */
export function figureOf(t: Table, player: number, chosen?: readonly (Figure | null)[]): Figure | null {
  const p = t.session.players[player]!;
  // Wer gerade vertreten wird, behält seinen Namen und damit auch seine Figur.
  const bot = p.computer ? botFigure(p.name) : null;
  return bot ?? (player === myPlayer(t) ? ownFigure() : (chosen?.[player] ?? null));
}
