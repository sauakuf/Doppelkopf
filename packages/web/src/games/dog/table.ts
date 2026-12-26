/** Dog gegen den Computer an diesem Gerät: Partie anlegen, Computerzüge, Speichern. Der Mensch sitzt auf Platz 0. */
import { createRng } from '@doppelkopf/skat-engine';
import { randomBotNames } from '../../bot-names';
import { readJson, writeJson } from '../../storage';
import { randomSeed } from '../../table-logic';
import { newPartyId } from '../party-stats';
import { botAction } from './bot';
import { type Action, type DogState, type Level, LEVELS, PLAYER_RANGE, type Rules, cleanRules, createGame } from './engine';

/** Was ein eigenes Regelset enthält. */
export interface HouseRules extends Rules {
  /** Zu viert und zu sechst: Die Gegenübersitzenden spielen zusammen. */
  teams: boolean;
}
export interface Setup extends HouseRules {
  seats: number;
  level: Level;
}
const TABLE_KEY = 'dog.table.v1';
const SETUP_KEY = 'dog.setup.v1';

export function houseRules(raw: unknown): HouseRules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<HouseRules>;
  return { teams: r.teams !== false, ...cleanRules(r) };
}
export function sanitizeSetup(raw: unknown): Setup {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Setup>;
  const seats = Number.isInteger(r.seats) ? r.seats! : 4;
  return { seats: Math.min(PLAYER_RANGE.max, Math.max(PLAYER_RANGE.min, seats)), level: LEVELS.includes(r.level as Level) ? r.level! : 'mittel', ...houseRules(raw) };
}
export const loadSetup = (): Setup => sanitizeSetup(readJson(SETUP_KEY));
export const saveSetup = (o: Setup): void => writeJson(SETUP_KEY, o);

export function newGame(name: string, o: Setup, seed = randomSeed()): DogState {
  const bots = randomBotNames(o.seats - 1, [name], createRng(seed + 1));
  const players = [{ name, computer: false, level: o.level }, ...bots.map((bot) => ({ name: bot, computer: true, level: o.level }))];
  return { ...createGame(players, o, seed), id: newPartyId() };
}
/** Dieselben Spieler, neues Spiel. */
export const again = (s: DogState, seed = randomSeed()): DogState => ({ ...createGame(s.players, { teams: s.teams, ...s.rules }, seed), id: newPartyId() });

/** Computer, der jetzt etwas tun muss. Weitergegeben wird gleichzeitig, da wartet niemand auf den Menschen. */
export function botSeat(s: DogState): number | null {
  if (s.phase === 'finished') return null;
  const seat = s.phase === 'give' ? s.players.findIndex((p, i) => p.computer && s.gives[i] === null) : s.turn;
  return seat >= 0 && s.players[seat]!.computer ? seat : null;
}
export function botMove(s: DogState): Action | null {
  const seat = botSeat(s);
  return seat === null ? null : botAction(s, seat, s.players[seat]!.level, createRng(s.seed + s.step * 7919));
}
/** Pause vor dem Zug eines Computers (negativ: niemand muss ziehen). */
export function botDelay(s: DogState): number {
  if (botSeat(s) === null) return -1;
  return s.phase === 'give' ? 200 : 1500;
}

export const saveGame = (s: DogState | null): void => writeJson(TABLE_KEY, s);
export function loadGame(): DogState | null {
  const s = readJson<DogState>(TABLE_KEY);
  return s && Array.isArray(s.players) && Array.isArray(s.pawns) && s.pawns.length === s.players.length && Array.isArray(s.hands) && Array.isArray(s.log) && Array.isArray(s.gives) ? s : null;
}
