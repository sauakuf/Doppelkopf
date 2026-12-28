/**
 * Rommé-Tisch: eine Partie aus mehreren Spielen, gleich für das Spiel gegen Computer und online.
 * Teilnehmer und Sitz sind dasselbe. Wer am Ende die wenigsten Minuspunkte hat, gewinnt. Ohne React.
 */
import type { Away } from '../away';
import type { MoreVote } from '../../more-rounds';
import { readJson, writeJson } from '../../storage';
import { randomSeed } from '../../table-logic';
import { FIRST_MELDS, JOKERS, type RommeAction, type RommeRules, type RommeState, ROMME_PLAYERS, ROMME_RULES, applyRomme, createRomme, gamePoints, rommeRematchDeal, startRomme } from './engine';
import { newPartyId } from '../party-stats';
import { type RematchWishes, fresh } from '../rematch';
import type { TableExtras } from '../table-extras';
import { type RommeLevel, ROMME_LEVELS, rommeBotMove } from './bot';

const TABLE_KEY = 'romme.table.v1';

export interface RommeTable extends TableExtras, RematchWishes, Away {
  /** Kennzeichen der Partie für die Statistik (fehlt bei Tischen aus älteren Versionen). */
  id?: string;
  players: { name: string; computer: boolean }[];
  /** Stärke je Teilnehmer (zählt nur, solange ein Computer für ihn zieht). */
  levels: RommeLevel[];
  /** Vorgemerkte Stärken, gelten ab dem nächsten Geben. */
  pendingLevels?: Record<number, RommeLevel>;
  rules: RommeRules;
  /** Spiele je Partie (0 = ohne Ende). */
  games: number;
  /** Minuspunkte je Teilnehmer. */
  totals: number[];
  /** Gewonnene Spiele je Teilnehmer. */
  wins: number[];
  /** `hand`: Der Sieger hat alles in einem Zug ausgelegt. */
  history: { winner: number; points: number[]; hand?: boolean }[];
  dealer: number;
  game: RommeState;
  seed: number;
  /** Online: Menschen, für die gerade ein Computer zieht (bis sie zurück sind). */
  standIns: number[];
  /** Online, nach dem Ende: Vorschlag, noch so viele Spiele (`rounds`) weiterzuspielen. */
  more?: MoreVote;
}

export const ROMME_GAMES = [3, 5, 10, 0] as const;
export const ROMME_MORE_GAMES = [1, 3, 5, 10] as const;
export const ROMME_BOT_NAMES = ['Ingrid', 'Werner', 'Helga', 'Dieter', 'Ursula'] as const;

export interface RommeOptions {
  rules: RommeRules;
  games: number;
  level: RommeLevel;
  /** Teilnehmer am Tisch, freie Plätze bekommen Computer. */
  seats: number;
}

/** `humans`: Namen der Menschen, sie sitzen auf den ersten Plätzen. */
export function newRommeTable(humans: readonly string[], o: RommeOptions, seed = randomSeed()): RommeTable {
  const seats = Math.min(ROMME_PLAYERS.max, Math.max(ROMME_PLAYERS.min, humans.length, o.seats));
  // Heißt ein Mensch wie ein Computer, bekommt der Computer den nächsten freien Namen.
  const free = ROMME_BOT_NAMES.filter((n) => !humans.includes(n));
  const players = Array.from({ length: seats }, (_, i) => (i < humans.length ? { name: humans[i]!, computer: false } : { name: free[i - humans.length] ?? `Computer ${i}`, computer: true }));
  const dealer = seed % seats;
  const zero = players.map(() => 0);
  return { id: newPartyId(), players, levels: players.map(() => o.level), rules: o.rules, games: o.games, totals: zero, wins: zero, history: [], dealer, game: createRomme(o.rules, seats, dealer, seed), seed, standIns: [] };
}

export const rommeFinished = (t: RommeTable): boolean => t.games > 0 && t.history.length >= t.games;

export const rommeAct = (t: RommeTable, a: RommeAction): RommeTable => ({ ...t, game: applyRomme(t.game, a) });

function deal(t: RommeTable, rematch = false): RommeTable {
  const seed = randomSeed();
  const dealer = (t.dealer + 1) % t.players.length;
  const { pendingLevels, ...rest } = fresh(t);
  const again = rematch && !!t.game.deal;
  const game = again ? startRomme(t.rules, rommeRematchDeal(t.game.deal!, dealer, seed)) : createRomme(t.rules, t.players.length, dealer, seed);
  return { ...rest, levels: t.levels.map((l, i) => pendingLevels?.[i] ?? l), dealer, seed, game, ...(again ? { again } : {}) };
}

/** Kann es nach diesem Spiel eine Revanche mit denselben Karten geben (Hausregel)? */
export const rommeCanRematch = (t: RommeTable): boolean => !!t.rules.rematch && !!t.game.deal && t.game.winner !== null && !rommeFinished(t) && (t.games === 0 || t.history.length + 1 < t.games);

/** Beendetes Spiel eintragen und, wenn die Partie nicht vorbei ist, neu geben (`rematch`: mit denselben Karten). */
export function rommeNextGame(t: RommeTable, rematch = false): RommeTable {
  const again = rematch && rommeCanRematch(t);
  const winner = t.game.winner;
  if (winner === null || rommeFinished(t)) return t;
  const points = gamePoints(t.game);
  const done = { ...t, history: [...t.history, { winner, points, ...(t.game.hand ? { hand: true } : {}) }], totals: t.totals.map((x, i) => x + points[i]!), wins: t.wins.map((x, i) => x + (i === winner ? 1 : 0)) };
  return rommeFinished(done) ? done : deal(done, again);
}

/** Nach dem Ende der Partie doch weiterspielen, der Stand läuft weiter. */
export function rommePlayOn(t: RommeTable, games: number): RommeTable {
  if (!rommeFinished(t) || !(ROMME_MORE_GAMES as readonly number[]).includes(games)) return t;
  return deal({ ...t, games: t.history.length + games });
}

/** Stärke eines Computers für das nächste Geben vormerken; dieselbe wie jetzt nimmt sie zurück. */
export function queueRommeLevel(t: RommeTable, p: number, level: RommeLevel): RommeTable {
  const { [p]: _, ...rest } = t.pendingLevels ?? {};
  return { ...t, pendingLevels: level === t.levels[p] ? rest : { ...rest, [p]: level } };
}

/** Wer vorn liegt: wenigste Minuspunkte, bei Gleichstand mehr gewonnene Spiele. Mehrere bei echtem Gleichstand. */
export function rommeLeaders(t: RommeTable): number[] {
  const better = (a: number, b: number) => t.totals[a]! - t.totals[b]! || t.wins[b]! - t.wins[a]!;
  const order = t.players.map((_, i) => i).sort(better);
  return order.filter((i) => better(i, order[0]!) === 0);
}

/** Zug des Computers, der gerade dran ist. */
export function rommeComputerMove(t: RommeTable): RommeAction | null {
  const turn = t.game.turn;
  return turn !== null && t.players[turn]!.computer ? rommeBotMove(t.game, turn, t.levels[turn] ?? 'mittel', t.seed) : null;
}

/** Pause vor dem Zug eines Computers (negativ: es zieht keiner). Nach dem Auslegen länger, damit man es lesen kann. */
export function rommeDelay(t: RommeTable): number {
  const g = t.game;
  if (g.turn === null || !t.players[g.turn]!.computer) return -1;
  const last = g.log.at(-1)?.type;
  return last === 'meld' ? 1800 : last === 'discard' || last === undefined ? 1000 : 900;
}

const isObject = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object';

/** Regeln aus einer Nachricht oder aus dem Speicher: nur bekannte Schalter mit gültigen Werten. */
export function sanitizeRommeRules(raw: unknown): RommeRules {
  const r = isObject(raw) ? raw : {};
  const out: RommeRules = { ...ROMME_RULES };
  if ((FIRST_MELDS as readonly unknown[]).includes(r.first)) out.first = r.first as number;
  if ((JOKERS as readonly unknown[]).includes(r.jokers)) out.jokers = r.jokers as number;
  for (const k of ['takeEarly', 'handDouble'] as const) if (typeof r[k] === 'boolean') out[k] = r[k] as boolean;
  if (r.rematch === true) out.rematch = true;
  return out;
}

export function sanitizeRommeOptions(raw: unknown): RommeOptions {
  const r = isObject(raw) ? raw : {};
  return {
    rules: sanitizeRommeRules(r.rules),
    games: (ROMME_GAMES as readonly unknown[]).includes(r.games) ? (r.games as number) : 5,
    level: ROMME_LEVELS.includes(r.level as RommeLevel) ? (r.level as RommeLevel) : 'mittel',
    seats: Number.isInteger(r.seats) && (r.seats as number) >= ROMME_PLAYERS.min && (r.seats as number) <= ROMME_PLAYERS.max ? (r.seats as number) : 3,
  };
}

export const saveRommeTable = (t: RommeTable | null): void => writeJson(TABLE_KEY, t);

export function loadRommeTable(): RommeTable | null {
  const t = readJson<RommeTable>(TABLE_KEY);
  return t?.game?.hands && Array.isArray(t.players) && Array.isArray(t.totals) ? { ...t, id: t.id ?? newPartyId() } : null;
}
