import type { BotLevel, BotStyle, GameAction, QuitChoice } from '@doppelkopf/engine';
import type { TableView } from './redact';

/** Nachrichten vom Mitspieler an den Gastgeber. */
export type ToHost =
  | { t: 'hello'; name: string; token: string }
  | { t: 'act'; action: GameAction }
  | { t: 'ready'; game: number }
  | { t: 'quit'; wanted: boolean }
  | { t: 'vote'; choice: QuitChoice }
  | { t: 'withdraw' }
  /** Schnell-Emoji, erscheint kurz neben dem eigenen Namen. */
  | { t: 'emoji'; e: string }
  /** Nur am Server-Tisch, von Teilnehmer 0. */
  | { t: 'start'; rounds: number; level: BotLevel; winChance?: number[]; moveTime?: number; style?: BotStyle; rules?: unknown; tips?: number[] };

/** Nachrichten vom Gastgeber an einen Mitspieler. */
export type ToClient =
  | { t: 'welcome'; player: number }
  | { t: 'lobby'; names: string[] }
  | { t: 'state'; table: TableView; ready: number[]; votes: number[]; online: boolean[]; secret?: boolean }
  | { t: 'emoji'; player: number; e: string }
  | { t: 'error'; text: string }
  | { t: 'bye'; text: string };

/** Spielcode: 6 Zeichen ohne verwechselbare (0/O, 1/I/L). */
export function newRoomCode(rng = Math.random): string {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => abc[Math.floor(rng() * abc.length)]).join('');
}

export const normalizeCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

/** Erlaubte Schnell-Emojis (alles andere wird verworfen). */
export const QUICK_EMOJIS = ['👍', '👏', '😂', '😮', '🤔', '😬', '😡', '🙈', '🍀', '🔥', '😴', '☕'] as const;
