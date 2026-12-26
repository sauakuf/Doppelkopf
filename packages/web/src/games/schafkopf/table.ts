/**
 * Schafkopf-Tisch: Spielrunde, laufendes Spiel, Computer und Speichern. Vier Plätze; Tischspieler und Sitz sind dasselbe,
 * gegen den Computer ist der Mensch immer Platz 0.
 */
import { cardId, createRng } from '@doppelkopf/skat-engine';
import {
  type GameAction, type GameState, type RuleSet, type SchafkopfLevel, type SessionState,
  DEFAULT_RULES, PLAYERS, SCHAFKOPF_LEVELS, applyAction, createGame, createSession, dealCards, defaultConfig, extendSession, recordGame, schafkopfBotAction, totalDeals,
} from '@doppelkopf/schafkopf-engine';
import { isMoreRounds } from '../../more-rounds';
import { readJson, writeJson } from '../../storage';
import { randomSeed } from '../../table-logic';
import { newPartyId } from '../party-stats';
import { type RematchWishes, fresh, passLeft } from '../rematch';

const TABLE_KEY = 'schafkopf.table.v1';
const SETUP_KEY = 'schafkopf.setup.v1';

const BOT_NAMES = ['Resi', 'Sepp', 'Vroni', 'Xaver', 'Zenzi', 'Korbinian', 'Burgi'] as const;
export const ROUND_CHOICES: readonly number[] = [1, 2, 4, 8, 12];

export interface SchafkopfTable extends RematchWishes {
  /** Kennzeichen der Partie für die Statistik (fehlt bei Tischen aus älteren Versionen). */
  id?: string;
  session: SessionState;
  game: GameState;
  /** Stärke der Computer auf den Plätzen 1, 2, 3. */
  levels: SchafkopfLevel[];
  /** Vorgemerkte Stärken (Platz → Stärke), gelten ab dem nächsten Geben. */
  pendingLevels?: Record<number, SchafkopfLevel>;
  seed: number;
}

export interface SchafkopfOptions {
  rules: RuleSet;
  rounds: number;
  levels: SchafkopfLevel[];
}

const oneOf = <T>(x: unknown, allowed: readonly T[], or: T): T => (allowed.includes(x as T) ? (x as T) : or);

/** Regeln aus gespeicherten oder fremden Angaben: nur bekannte Schalter mit gültigen Werten. */
export function sanitizeRules(raw: unknown): RuleSet {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    geier: oneOf(r.geier, [true, false], DEFAULT_RULES.geier),
    allPass: oneOf(r.allPass, ['neu', 'ramsch'] as const, DEFAULT_RULES.allPass),
    kontra: oneOf(r.kontra, [true, false], DEFAULT_RULES.kontra),
    soloValue: oneOf(r.soloValue, [20, 50] as const, DEFAULT_RULES.soloValue),
    ...(r.rematch === true ? { rematch: true } : {}),
  };
}
export const sanitizeLevel = (x: unknown): SchafkopfLevel => oneOf(x, SCHAFKOPF_LEVELS, 'mittel');
export const sanitizeRounds = (x: unknown): number => oneOf(x, ROUND_CHOICES, 4);

export function loadSetup(): SchafkopfOptions {
  const r = readJson<Partial<SchafkopfOptions>>(SETUP_KEY) ?? {};
  return { rules: sanitizeRules(r.rules), rounds: sanitizeRounds(r.rounds), levels: [0, 1, 2].map((i) => sanitizeLevel(Array.isArray(r.levels) ? r.levels[i] : undefined)) };
}
export const saveSetup = (o: SchafkopfOptions): void => writeJson(SETUP_KEY, o);
/** Am Tisch geänderte Stärke (Platz ab 1) auch für die nächste neue Runde merken. */
export function rememberLevel(seat: number, level: SchafkopfLevel): void {
  const o = loadSetup();
  saveSetup({ ...o, levels: o.levels.map((l, i) => (i === seat - 1 ? level : l)) });
}

function deal(session: SessionState, hands?: GameState['hands']): Pick<SchafkopfTable, 'session' | 'game' | 'seed'> {
  const seed = randomSeed();
  return { session, seed, game: createGame(defaultConfig(session.dealer, session.rules), hands ?? dealCards(seed)) };
}

/** Neue Runde für 1–4 Menschen; freie Plätze bekommen Computer mit eigenen Namen. */
export function newTable(names: readonly string[], o: SchafkopfOptions, dealer = Math.floor(Math.random() * PLAYERS)): SchafkopfTable {
  const session = createSession(names, o.rules, o.rounds, dealer);
  const free = BOT_NAMES.filter((n) => !names.includes(n));
  const players = session.players.map((p, i) => (p.computer ? { ...p, name: free[i - names.length]! } : p));
  return { id: newPartyId(), ...deal({ ...session, players }), levels: [0, 1, 2].map((i) => o.levels[i] ?? o.levels[0] ?? 'mittel') };
}

export const act = (t: SchafkopfTable, a: GameAction): SchafkopfTable => ({ ...t, game: applyAction(t.game, a) });

/** Pause, bevor ein Computer zieht (negativ: niemand muss ziehen). */
export function botDelay(g: GameState): number {
  if (g.phase === 'finished') return -1;
  if (g.phase === 'bidding') return 800;
  if (g.currentTrick?.plays.length === 0) return g.tricks.length > 0 ? 1300 : 1100;
  return 750;
}

/** Auftrag an einen Computer: der Stand, sein Platz, seine Stärke und der Zufall. */
export interface SchafkopfJob {
  game: GameState;
  seat: number;
  level: SchafkopfLevel;
  seed: number;
}

export function botJob(t: SchafkopfTable): SchafkopfJob | null {
  const seat = t.game.turn;
  if (seat === null || !t.session.players[seat]!.computer) return null;
  return { game: t.game, seat, level: t.levels[seat - 1] ?? 'mittel', seed: t.seed + t.game.actions.length * 7919 };
}

export const runBotJob = (j: SchafkopfJob): GameAction | null => schafkopfBotAction(j.game, j.seat, j.level, createRng(j.seed));
/** Die stärksten Stufen rechnen im Hintergrund. */
export const isSlowJob = (j: SchafkopfJob): boolean => j.level === 'schwer' || j.level === 'profi';

/** Ein Mensch ist mit seiner letzten Karte am Zug: der einzig mögliche Zug. Sonst null. */
export function lastCard(t: SchafkopfTable): GameAction | null {
  const g = t.game;
  if (g.phase !== 'playing' || g.turn === null || t.session.players[g.turn]!.computer) return null;
  const hand = g.hands[g.turn]!;
  return hand.length === 1 ? { type: 'play', seat: g.turn, card: cardId(hand[0]!) } : null;
}

/** Kann es nach diesem Spiel eine Revanche mit denselben Karten geben (Hausregel)? */
export const canRematch = ({ session: s, game: g }: SchafkopfTable): boolean => !!s.rules.rematch && g.phase === 'finished' && g.result!.type !== 'eingepasst' && !s.finished && s.games.length + 1 < totalDeals(s);

/** Beendetes Spiel in die Liste übernehmen und das nächste geben (`rematch`: mit denselben Karten). */
export function nextGame(t: SchafkopfTable, rematch = false): SchafkopfTable {
  const { pendingLevels, ...rest } = fresh(t);
  const hands = rematch && canRematch(t) ? passLeft(t.game.initialHands) : undefined;
  const session = recordGame(t.session, t.game);
  const levels = t.levels.map((l, i) => pendingLevels?.[i + 1] ?? l);
  return { ...rest, levels, ...(session.finished ? { session } : { ...deal(session, hands), ...(hands ? { again: true } : {}) }) };
}

/** Nach dem Ende doch weiterspielen: noch `rounds` Runden, gleich das nächste Spiel geben. */
export function playOn<T extends SchafkopfTable>(t: T, rounds: number): T {
  return t.session.finished && isMoreRounds(rounds) ? { ...t, ...deal(extendSession(t.session, rounds)) } : t;
}

/** Stärke eines Computers für das nächste Geben vormerken; gleiche Stärke wie jetzt nimmt sie zurück. */
export function queueLevel(t: SchafkopfTable, seat: number, level: SchafkopfLevel): SchafkopfTable {
  if (seat < 1 || seat > t.levels.length) return t;
  const { [seat]: _, ...others } = t.pendingLevels ?? {};
  return { ...t, pendingLevels: t.levels[seat - 1] === level ? others : { ...others, [seat]: level } };
}

export const saveTable = (t: SchafkopfTable | null): void => writeJson(TABLE_KEY, t);
export function loadTable(): SchafkopfTable | null {
  const t = readJson<SchafkopfTable>(TABLE_KEY);
  return t?.session?.players && t.game?.hands && Array.isArray(t.levels) ? { ...t, id: t.id ?? newPartyId() } : null;
}
