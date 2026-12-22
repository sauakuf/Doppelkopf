/** Gemeinsame Helfer der Messwerkzeuge: geteilte Spiele laden, eine Stelle nachspielen, zu Ende spielen. */
import { readFileSync } from 'node:fs';
import { type BotLevel, type GameState, type Seat, applyAction, botAction, createGame, parseCardId, scoreGame } from '../packages/engine/src/index.ts';
import { type SharedGame, decodeShared } from '../packages/web/src/share.ts';

export const loadShared = (file: string): Promise<SharedGame> => decodeShared(readFileSync(file, 'utf8'));

export const startOf = (g: SharedGame): GameState => createGame(g.config, g.hands.map((h) => h.map(parseCardId)));

/** Spielstand, bevor im Stich `trick` (ab 1) die Karte an `pos` (ab 0) gelegt wird. */
export function stateAt(g: SharedGame, trick: number, pos: number): GameState {
  let s = startOf(g);
  for (const a of g.actions) {
    if (a.type === 'play' && s.tricks.length === trick - 1 && (s.currentTrick?.plays.length ?? 0) === pos) break;
    s = applyAction(s, a);
  }
  return s;
}

/** Wer gerade etwas tun muss (bei der Armut auch der Arme und sein Partner). */
export function actorOf(s: GameState): Seat {
  const c = s.contract;
  return (s.turn ?? (c?.type === 'armut' ? (s.phase === 'armut-geben' ? c.poor : c.partner) : 0)) as Seat;
}

/** Alle vier spielen mit dieser Stärke zu Ende. */
export function playOut(s: GameState, rng: () => number, level: BotLevel = 'schwer'): GameState {
  while (s.phase !== 'finished') s = applyAction(s, botAction(s, actorOf(s), level, rng)!);
  return s;
}

/** Spielpunkte, Augen und Sieg aus Sicht von `seat` (0 Punkte, wenn kein Spiel zustande kam). */
export function resultFor(s: GameState, seat: Seat): { pts: number; eyes: number; won: boolean } {
  const r = s.result ?? scoreGame(s);
  const party = s.parties[seat];
  if (r.scoring === 'kein-spiel' || !party) return { pts: 0, eyes: 0, won: false };
  return { pts: party === 're' ? r.reValue : -r.reValue, eyes: r.eyes[party], won: r.winner === party };
}
