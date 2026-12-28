/** Schwimmen gegen den Computer an diesem Gerät: Partie anlegen, Computerzüge, Speichern. Der Mensch sitzt auf Platz 0. */
import { createRng } from '@doppelkopf/skat-engine';
import { randomBotNames } from '../../bot-names';
import { readJson, writeJson } from '../../storage';
import { randomSeed } from '../../table-logic';
import type { Computer } from '../computer-move';
import { newPartyId } from '../party-stats';
import { botAction } from './bot';
import { type Action, type Level, type Match, type Rules, BOT_LEVELS, DEFAULT_RULES, LIVES, PLAYER_RANGE, applyAction, createMatch, nextRound } from './engine';

export interface Setup {
  /** Alle am Tisch, Menschen und Computer. */
  seats: number;
  level: Level;
  rules: Rules;
}

const TABLE_KEY = 'schwimmen.table.v1';
const SETUP_KEY = 'schwimmen.setup.v1';

/** Regeln aus einer Nachricht oder aus dem Speicher: nur bekannte Schalter mit gültigen Werten. */
export function sanitizeRules(raw: unknown): Rules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_RULES };
  if ((LIVES as readonly unknown[]).includes(r.lives)) out.lives = r.lives as number;
  for (const k of ['dealerChoice', 'fire', 'allLoseAt31'] as const) if (typeof r[k] === 'boolean') out[k] = r[k] as boolean;
  if (r.rematch === true) out.rematch = true;
  return out;
}

export const sanitizeLevel = (x: unknown): Level => (BOT_LEVELS.includes(x as Level) ? (x as Level) : 'mittel');

/** Plätze am Tisch: mindestens so viele wie Menschen, höchstens neun. */
export function sanitizeSeats(x: unknown, humans = 1): number {
  const n = Number.isInteger(x) ? (x as number) : 4;
  return Math.min(PLAYER_RANGE.max, Math.max(PLAYER_RANGE.min, humans, n));
}

export function loadSetup(): Setup {
  const r = readJson<Partial<Setup>>(SETUP_KEY);
  return { seats: sanitizeSeats(r?.seats), level: sanitizeLevel(r?.level), rules: sanitizeRules(r?.rules) };
}
export const saveSetup = (s: Setup): void => writeJson(SETUP_KEY, s);

/** Neue Partie: Menschen zuerst, freie Plätze bekommen Computer. */
export function newMatch(humans: readonly string[], o: Setup, seed = randomSeed()): Match {
  const bots = randomBotNames(sanitizeSeats(o.seats, humans.length) - humans.length, humans, createRng(seed + 1));
  const match = createMatch(
    [...humans.map((name) => ({ name, computer: false, level: 'mittel' as const })), ...bots.map((name) => ({ name, computer: true, level: o.level }))],
    o.rules,
    seed,
  );
  return { ...match, id: newPartyId() };
}

/** Zug des Computers, der gerade dran ist, sonst null. */
export function botMove(m: Match): Action | null {
  const s = m.round.turn;
  if (s === null || !m.players[s]!.computer) return null;
  return botAction(m, s, m.players[s]!.level, createRng(m.seed + m.round.log.length * 7919));
}

export const SCHWIMMEN_COMPUTER: Computer<Match, Action> = {
  game: 'schwimmen',
  move: botMove,
  slow: ({ players, round }) => round.turn !== null && players[round.turn]!.computer && players[round.turn]!.level === 'profi',
};

/** Pause, bevor ein Computer zieht (negativ: niemand muss ziehen). Bei vielen Spielern etwas kürzer. */
export function botDelay(m: Match): number {
  const s = m.round.turn;
  if (s === null || !m.players[s]!.computer) return -1;
  return m.players.length > 5 ? 1000 : 1300;
}

/** Die Partie ohne Menschen zu Ende spielen. Zugeschaut hat niemand, deshalb rechnen alle schnell wie „mittel“. */
export function fastForward(m: Match): Match {
  let s = m;
  while (s.winner === null) {
    if (s.round.phase === 'finished') s = nextRound(s, randomSeed());
    else s = applyAction(s, botAction(s, s.round.turn!, 'mittel', Math.random));
  }
  return s;
}

/** Platzierung (1 = Sieger) je Sitz, null solange noch im Spiel. Wer zugleich ausscheidet, teilt sich den Platz. */
export function places(m: Match): (number | null)[] {
  const place: (number | null)[] = m.players.map((_, i) => (m.winner === i ? 1 : null));
  let left = m.players.length;
  for (const group of m.outOrder) {
    left -= group.length;
    for (const s of group) place[s] = left + 1;
  }
  return place;
}

export const saveMatch = (m: Match | null): void => writeJson(TABLE_KEY, m);
export function loadMatch(): Match | null {
  const m = readJson<Match>(TABLE_KEY);
  return m?.round?.hands && Array.isArray(m.players) && m.rules ? { ...m, id: m.id ?? newPartyId() } : null;
}
