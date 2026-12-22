import { type Contract, type GameResult, type GameState, type RuleSet, PLAYERS, nextSeat } from './types.js';

export interface SessionPlayer {
  name: string;
  computer: boolean;
}

/** Ein gespieltes Spiel in der Spielliste. */
export interface SessionGame {
  dealer: number;
  type: GameResult['type'];
  contract: Contract | null;
  declarer: number | null;
  partner: number | null;
  won: boolean;
  partyEyes: number;
  scores: number[];
}

/** Spielrunde: Vier spielen, jeder gibt einmal je Runde. Tischspieler und Sitz sind dasselbe. */
export interface SessionState {
  rules: RuleSet;
  rounds: number;
  players: SessionPlayer[];
  dealer: number;
  totals: number[];
  games: SessionGame[];
  finished: boolean;
  /** Nach dem Ende: Vorschlag, noch so viele Runden zu spielen, und wer dafür ist. */
  more?: { rounds: number; yes: number[] };
}

export function createSession(names: readonly string[], rules: RuleSet, rounds: number, dealer = 0): SessionState {
  if (names.length < 1 || names.length > PLAYERS) throw new Error('Schafkopf wird mit 1–4 Menschen gespielt');
  const players = Array.from({ length: PLAYERS }, (_, i) => ({ name: names[i] ?? `Computer ${i}`, computer: i >= names.length }));
  return { rules, rounds, players, dealer, totals: players.map(() => 0), games: [], finished: false };
}

export const totalDeals = (s: Pick<SessionState, 'rounds'>): number => s.rounds * PLAYERS;

/** Übernimmt ein beendetes Spiel. Auch ein eingepasstes zählt als Spiel der Runde, und der nächste gibt. */
export function recordGame(s: SessionState, g: GameState): SessionState {
  const r = g.result;
  if (!r) throw new Error('Das Spiel ist noch nicht beendet');
  const { type, contract, declarer, partner, won, partyEyes, scores } = r;
  const games = [...s.games, { dealer: s.dealer, type, contract, declarer, partner, won, partyEyes, scores }];
  return { ...s, games, totals: s.totals.map((t, i) => t + scores[i]!), dealer: nextSeat(s.dealer), finished: games.length >= totalDeals(s) };
}

/** Doch weiterspielen: Der Stand läuft weiter. */
export function extendSession(s: SessionState, rounds: number): SessionState {
  if (!s.finished) throw new Error('Die Runde ist noch nicht beendet');
  if (!Number.isInteger(rounds) || rounds < 1) throw new Error('Ungültige Rundenzahl');
  const { more: _, ...rest } = s;
  return { ...rest, rounds: s.rounds + rounds, finished: false };
}
