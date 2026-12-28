/**
 * Tisch für „Stiche ansagen“: Partie, wer mitspielt, Speichern. Gegen den Computer sitzt der Mensch auf Platz 0;
 * online sitzen vorn die Menschen und dahinter die Computer (siehe st-online.ts).
 */
import type { Away } from '../away';
import {
  type Action,
  type BotLevel,
  type Course,
  type GameState,
  type Match,
  type Rules,
  BOT_LEVELS,
  COURSES,
  DEFAULT_RULES,
  MAX_PLAYERS,
  MIN_PLAYERS,
  SCORINGS,
  TOP_CARDS,
  applyAction,
  botAction,
  canRematch,
  cardId,
  createRng,
  extendMatch,
  matchFinished,
  newMatch,
  nextGame,
  rematchGame,
} from '@doppelkopf/stiche-engine';
import { randomBotNames } from '../../bot-names';
import type { MoreVote } from '../../more-rounds';
import { readJson, writeJson } from '../../storage';
import { randomSeed } from '../../table-logic';
import { commonLevel } from '../common-level';
import type { Computer } from '../computer-move';
import { newPartyId } from '../party-stats';
import { type RematchWishes, fresh } from '../rematch';
import type { TableExtras } from '../table-extras';

const TABLE_KEY = 'stiche.table.v1';
const SETUP_KEY = 'stiche.setup.v1';

/** Auswahl beim Weiterspielen nach dem Ende (Anzahl weiterer Spiele). */
export const MORE_GAMES = [3, 6, 10] as const;

/** Was man vor einer Partie einstellt. */
export interface StOptions {
  /** Spieler am Tisch, Computer eingeschlossen. */
  seats: number;
  level: BotLevel;
  course: Course;
  /** Höchste Kartenzahl je Spieler. */
  top: number;
  rules: Rules;
}

export interface StPlayer {
  name: string;
  computer: boolean;
  /** Stärke, wenn ein Computer für diesen Platz zieht. */
  level: BotLevel;
  /** Vorgemerkte Stärke, gilt ab dem nächsten Geben. */
  pending?: BotLevel;
}

export interface StTable extends Match, TableExtras, RematchWishes, Away {
  /** Kennzeichen der Partie für die Statistik (fehlt bei Tischen aus älteren Versionen). */
  id?: string;
  players: StPlayer[];
  /** Online: Menschen, für die gerade ein Computer zieht (bis sie zurück sind). */
  standIns: number[];
  /** Online, nach dem Ende: Vorschlag, noch so viele Spiele (`rounds`) weiterzuspielen. */
  more?: MoreVote;
  /** Nummern (ab 0) der Spiele, die eine Revanche waren. */
  rematches?: number[];
  /** Zufall des laufenden Spiels; bleibt beim Gastgeber. */
  seed: number;
}

/** Einstellungen aus dem Speicher oder einer Nachricht: nur bekannte, gültige Werte, sonst der Standard. */
export function sanitizeOptions(raw: unknown): StOptions {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rules = (r.rules && typeof r.rules === 'object' ? r.rules : {}) as Record<string, unknown>;
  const pick = <T,>(x: unknown, allowed: readonly T[], or: T): T => (allowed.includes(x as T) ? (x as T) : or);
  const flag = (x: unknown, or: boolean) => (typeof x === 'boolean' ? x : or);
  return {
    seats: Number.isInteger(r.seats) ? Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, r.seats as number)) : 4,
    level: pick(r.level, BOT_LEVELS, 'mittel'),
    course: pick(r.course, COURSES, 'hoch-runter'),
    top: pick<number>(r.top, TOP_CARDS, 7),
    rules: { scoring: pick(rules.scoring, SCORINGS, DEFAULT_RULES.scoring), mustMiss: flag(rules.mustMiss, DEFAULT_RULES.mustMiss), trump: flag(rules.trump, DEFAULT_RULES.trump), ...(rules.rematch === true ? { rematch: true } : {}) },
  };
}
export const loadOptions = (): StOptions => sanitizeOptions(readJson(SETUP_KEY));
export const saveOptions = (o: StOptions): void => writeJson(SETUP_KEY, o);
/** Am Tisch geänderte Stärken auch für die nächste neue Partie merken. Dort gibt es eine für alle: erst, wenn sich alle Computer einig sind. */
export function rememberLevel(t: StTable): void {
  const level = commonLevel(t.players.map((p) => (p.computer ? (p.pending ?? p.level) : undefined)));
  if (level) saveOptions({ ...loadOptions(), level });
}

/** Neue Partie: erst die Menschen, dann Computer bis `seats`. */
export function newStTable(humans: readonly string[], o: StOptions, seed = randomSeed()): StTable {
  const n = Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, o.seats, humans.length));
  const people = humans.slice(0, n);
  const names = [...people, ...randomBotNames(n - people.length, people, createRng(seed + 1))];
  const match = newMatch({ players: n, rules: o.rules, course: o.course, top: o.top, dealer: seed % n, seed });
  return { id: newPartyId(), ...match, players: names.map((name, i) => ({ name, computer: i >= people.length, level: i >= people.length ? o.level : 'mittel' })), standIns: [], seed };
}

export const stAct = <T extends StTable>(t: T, a: Action): T => ({ ...t, game: applyAction(t.game, a) });

/** Zug des Computers, der gerade dran ist, sonst null. */
export function stBotMove(t: StTable): Action | null {
  const { turn, actions } = t.game;
  const p = turn === null ? undefined : t.players[turn];
  return p?.computer ? botAction(t.game, turn!, p.level, createRng(t.seed + actions.length * 7919)) : null;
}

export const ST_COMPUTER: Computer<StTable, Action> = {
  game: 'stiche',
  move: stBotMove,
  slow: (t) => t.game.turn !== null && t.players[t.game.turn]!.computer && t.players[t.game.turn]!.level === 'profi',
};

/** Ein Mensch ist mit seiner letzten Karte am Zug: der einzig mögliche Zug. Sonst null. */
export function stLastCard(t: StTable): Action | null {
  const g = t.game;
  if (g.phase !== 'playing' || g.turn === null || t.players[g.turn]!.computer) return null;
  const hand = g.hands[g.turn]!;
  return hand.length === 1 ? { type: 'play', seat: g.turn, card: cardId(hand[0]!) } : null;
}

/** Pause, bevor ein Computer zieht (negativ: niemand muss ziehen). */
export function stDelay(g: GameState): number {
  if (g.phase === 'finished') return -1;
  if (g.phase === 'playing' && g.tricks.length > 0 && g.current.length === 0) return 1500;
  return g.phase === 'bidding' ? 650 : 750;
}

/** Beendetes Spiel eintragen und das nächste geben (`rematch`: dieselben Karten als zusätzliches Spiel); vorgemerkte Stärken gelten ab jetzt. */
export function stNextGame(t: StTable, rematch = false): StTable {
  const seed = randomSeed();
  const rest = { ...fresh(t), ...(t.again ? { rematches: [...(t.rematches ?? []), t.history.length] } : {}) };
  const next: StTable = rematch && canRematch(t) ? { ...rematchGame(rest, seed), again: true } : nextGame(rest, seed);
  if (next === rest) return t;
  return { ...next, seed, players: t.players.map(({ pending, ...p }) => ({ ...p, level: pending ?? p.level })) };
}

export function stPlayOn(t: StTable, games: number): StTable {
  if (!matchFinished(t) || !(MORE_GAMES as readonly number[]).includes(games)) return t;
  const seed = randomSeed();
  return { ...extendMatch(t, games, seed), seed };
}

/** Stärke eines Computers für das nächste Geben vormerken; gleiche Stärke wie jetzt nimmt sie zurück. */
export const queueLevel = (t: StTable, player: number, level: BotLevel): StTable => ({
  ...t,
  players: t.players.map(({ pending, ...p }, i) => (i !== player ? { ...p, ...(pending ? { pending } : {}) } : level === p.level ? p : { ...p, pending: level })),
});

export const saveStTable = (t: StTable | null): void => writeJson(TABLE_KEY, t);
export function loadStTable(): StTable | null {
  const t = readJson<StTable>(TABLE_KEY);
  return t?.game?.hands && Array.isArray(t.players) && Array.isArray(t.plan) ? { ...t, id: t.id ?? newPartyId() } : null;
}
