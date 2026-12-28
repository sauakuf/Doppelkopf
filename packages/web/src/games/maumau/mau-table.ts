/**
 * Mau-Mau-Tisch: eine Partie aus mehreren Spielen, gleich für das Spiel gegen Computer und online.
 * Teilnehmer und Sitz sind dasselbe. Wer am Ende die wenigsten Minuspunkte hat, gewinnt. Ohne React.
 */
import type { Away } from '../away';
import type { MoreVote } from '../../more-rounds';
import { readJson, writeJson } from '../../storage';
import { randomSeed } from '../../table-logic';
import { type MauAction, type MauRules, type MauState, MAU_HANDS, MAU_PLAYERS, MAU_RULES, applyMau, createMauGame, handPoints, mauRematchDeal, startMau } from './engine';
import type { Computer } from '../computer-move';
import { newPartyId } from '../party-stats';
import { type RematchWishes, fresh } from '../rematch';
import type { TableExtras } from '../table-extras';
import { type MauLevel, MAU_LEVELS, mauBotMove } from './bot';

const TABLE_KEY = 'maumau.table.v1';

export interface MauTable extends TableExtras, RematchWishes, Away {
  /** Kennzeichen der Partie für die Statistik (fehlt bei Tischen aus älteren Versionen). */
  id?: string;
  players: { name: string; computer: boolean }[];
  /** Stärke je Teilnehmer (zählt nur, solange ein Computer für ihn zieht). */
  levels: MauLevel[];
  /** Vorgemerkte Stärken, gelten ab dem nächsten Geben. */
  pendingLevels?: Record<number, MauLevel>;
  rules: MauRules;
  /** Spiele je Partie (0 = ohne Ende). */
  games: number;
  /** Minuspunkte je Teilnehmer. */
  totals: number[];
  /** Gewonnene Spiele je Teilnehmer. */
  wins: number[];
  /** `drawn`, `forgot`: gezogene Karten und vergessene „Mau“ je Teilnehmer. */
  history: { winner: number; points: number[]; drawn?: number[]; forgot?: number[] }[];
  dealer: number;
  game: MauState;
  seed: number;
  /** Online: Menschen, für die gerade ein Computer zieht (bis sie zurück sind). */
  standIns: number[];
  /** Online, nach dem Ende: Vorschlag, noch so viele Spiele (`rounds`) weiterzuspielen. */
  more?: MoreVote;
}

export const MAU_GAMES = [5, 10, 20, 0] as const;
export const MAU_MORE_GAMES = [2, 5, 10, 20] as const;
export const MAU_BOT_NAMES = ['Herbert', 'Gisela', 'Manfred', 'Renate', 'Günter'] as const;

export interface MauOptions {
  rules: MauRules;
  games: number;
  level: MauLevel;
  /** Teilnehmer am Tisch, freie Plätze bekommen Computer. */
  seats: number;
}

/** `humans`: Namen der Menschen, sie sitzen auf den ersten Plätzen. */
export function newMauTable(humans: readonly string[], o: MauOptions, seed = randomSeed()): MauTable {
  const seats = Math.min(MAU_PLAYERS.max, Math.max(MAU_PLAYERS.min, humans.length, o.seats));
  // Heißt ein Mensch wie ein Computer, bekommt der Computer den nächsten freien Namen.
  const free = MAU_BOT_NAMES.filter((n) => !humans.includes(n));
  const players = Array.from({ length: seats }, (_, i) => (i < humans.length ? { name: humans[i]!, computer: false } : { name: free[i - humans.length] ?? `Computer ${i}`, computer: true }));
  const dealer = seed % seats;
  const zero = players.map(() => 0);
  return { id: newPartyId(), players, levels: players.map(() => o.level), rules: o.rules, games: o.games, totals: zero, wins: zero, history: [], dealer, game: createMauGame(o.rules, seats, dealer, seed), seed, standIns: [] };
}

export const mauFinished = (t: MauTable): boolean => t.games > 0 && t.history.length >= t.games;

export const mauAct = (t: MauTable, a: MauAction): MauTable => ({ ...t, game: applyMau(t.game, a) });

/** Minuspunkte des beendeten Spiels je Teilnehmer. */
export const gamePoints = (g: MauState): number[] => g.hands.map((h) => handPoints(h));

function deal(t: MauTable, rematch = false): MauTable {
  const seed = randomSeed();
  const dealer = (t.dealer + 1) % t.players.length;
  const { pendingLevels, ...rest } = fresh(t);
  const again = rematch && !!t.game.deal;
  const game = again ? startMau(t.rules, mauRematchDeal(t.game.deal!, dealer, seed)) : createMauGame(t.rules, t.players.length, dealer, seed);
  return { ...rest, levels: t.levels.map((l, i) => pendingLevels?.[i] ?? l), dealer, seed, game, ...(again ? { again } : {}) };
}

/** Kann es nach diesem Spiel eine Revanche mit denselben Karten geben (Hausregel)? */
export const mauCanRematch = (t: MauTable): boolean => !!t.rules.rematch && !!t.game.deal && t.game.winner !== null && !mauFinished(t) && (t.games === 0 || t.history.length + 1 < t.games);

/** Beendetes Spiel eintragen und, wenn die Partie nicht vorbei ist, neu geben (`rematch`: mit denselben Karten). */
export function mauNextGame(t: MauTable, rematch = false): MauTable {
  const again = rematch && mauCanRematch(t);
  const winner = t.game.winner;
  if (winner === null || mauFinished(t)) return t;
  const points = gamePoints(t.game);
  const done = { ...t, history: [...t.history, { winner, points, ...t.game.counts }], totals: t.totals.map((x, i) => x + points[i]!), wins: t.wins.map((x, i) => x + (i === winner ? 1 : 0)) };
  return mauFinished(done) ? done : deal(done, again);
}

/** Nach dem Ende der Partie doch weiterspielen, der Stand läuft weiter. */
export function mauPlayOn(t: MauTable, games: number): MauTable {
  if (!mauFinished(t) || !(MAU_MORE_GAMES as readonly number[]).includes(games)) return t;
  return deal({ ...t, games: t.history.length + games });
}

/** Stärke eines Computers für das nächste Geben vormerken; dieselbe wie jetzt nimmt sie zurück. */
export function queueMauLevel(t: MauTable, p: number, level: MauLevel): MauTable {
  const { [p]: _, ...rest } = t.pendingLevels ?? {};
  return { ...t, pendingLevels: level === t.levels[p] ? rest : { ...rest, [p]: level } };
}

/** Wer vorn liegt: wenigste Minuspunkte, bei Gleichstand mehr gewonnene Spiele. Mehrere bei echtem Gleichstand. */
export function mauLeaders(t: MauTable): number[] {
  const better = (a: number, b: number) => t.totals[a]! - t.totals[b]! || t.wins[b]! - t.wins[a]!;
  const order = t.players.map((_, i) => i).sort(better);
  return order.filter((i) => better(i, order[0]!) === 0);
}

/** Zug des Computers, der gerade dran ist. */
export function mauComputerMove(t: MauTable): MauAction | null {
  const turn = t.game.turn;
  return turn !== null && t.players[turn]!.computer ? mauBotMove(t.game, turn, t.levels[turn] ?? 'mittel', t.seed) : null;
}

export const MAU_COMPUTER: Computer<MauTable, MauAction> = {
  game: 'maumau',
  move: mauComputerMove,
  slow: (t) => t.game.turn !== null && t.players[t.game.turn]!.computer && t.levels[t.game.turn] === 'profi',
};

/** Pause vor dem Zug eines Computers (negativ: es zieht keiner). */
export function mauDelay(t: MauTable): number {
  const g = t.game;
  if (g.turn === null || !t.players[g.turn]!.computer) return -1;
  // Hat ein Mensch sein „Mau“ noch offen, bekommt er etwas Zeit dafür.
  if (g.mauOpen !== null && !t.players[g.mauOpen]!.computer) return 3000;
  return g.mauSaid || g.drawn ? 700 : 1100;
}

const isObject = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object';

/** Regeln aus einer Nachricht oder aus dem Speicher: nur bekannte Schalter mit gültigen Werten. */
export function sanitizeMauRules(raw: unknown): MauRules {
  const r = isObject(raw) ? raw : {};
  const out: MauRules = { ...MAU_RULES };
  if ((MAU_HANDS as readonly unknown[]).includes(r.handSize)) out.handSize = r.handSize as number;
  for (const k of ['stackSevens', 'playAfterSeven', 'jackOnJack', 'playDrawn', 'sayMau', 'nineReverses', 'aceAgain'] as const) if (typeof r[k] === 'boolean') out[k] = r[k] as boolean;
  if (r.rematch === true) out.rematch = true;
  return out;
}

export function sanitizeMauOptions(raw: unknown): MauOptions {
  const r = isObject(raw) ? raw : {};
  return {
    rules: sanitizeMauRules(r.rules),
    games: (MAU_GAMES as readonly unknown[]).includes(r.games) ? (r.games as number) : 10,
    level: MAU_LEVELS.includes(r.level as MauLevel) ? (r.level as MauLevel) : 'mittel',
    seats: Number.isInteger(r.seats) && (r.seats as number) >= MAU_PLAYERS.min && (r.seats as number) <= MAU_PLAYERS.max ? (r.seats as number) : 4,
  };
}

export const saveMauTable = (t: MauTable | null): void => writeJson(TABLE_KEY, t);

export function loadMauTable(): MauTable | null {
  const t = readJson<MauTable>(TABLE_KEY);
  return t?.game?.hands && Array.isArray(t.players) && Array.isArray(t.totals) ? { ...t, id: t.id ?? newPartyId() } : null;
}
