/** Meine Stammtische: Anfragen an den Server (server/stammtisch.ts) und was die Übersicht sich auf dem Gerät merkt. */
import type { TableGame } from './net/protocol';
import type { TableLook } from './net/table-look';
import type { LostCode } from './net/new-code-rules';
import { readJson, writeJson } from './storage';

/** Ein Stammtisch in der Übersicht. */
export interface MyTable {
  id: string;
  name: string;
  /** Tischcode, zugleich der Einladungscode der Gruppe. */
  code: string;
  game: TableGame;
  /** Wer gerade dort ist. */
  here: string[];
  playing: boolean;
  /** Geschlossen: Es kommt niemand Neues dazu. */
  closed: boolean;
  members: string[];
  /** Wappen, Farbe und Hintergrund, falls gewählt. */
  look?: TableLook;
  /** Es läuft eine Abstimmung über ein anderes Mitglied (entfernen oder neuer Anmeldecode), und die eigene Stimme fehlt noch. */
  voting?: boolean;
}

/** Mitglieder eines Stammtischs (server/mitglieder.ts). */
export interface MemberList {
  /** Konto, dem der Stammtisch gehört; leer: allen gemeinsam. */
  owner: string;
  /** `against`: Konten, die dafür gestimmt haben, dieses Mitglied zu entfernen. `lost`: Es hat seinen Anmeldecode verloren und bittet um einen neuen. */
  members: { id: string; name: string; against: string[]; lost?: LostCode }[];
  /** Per Abstimmung entfernt: Sie können nicht wieder beitreten, bis jemand sie zulässt. */
  removed: { id: string; name: string }[];
}

/** So viele Stimmen entfernen ein Mitglied: mehr als die Hälfte der übrigen, mindestens zwei (null: zu wenige Mitglieder). */
export const removalVotes = (members: number): number | null => (members < 3 ? null : Math.floor((members - 1) / 2) + 1);

/** Statistik eines Stammtischs für ein Spiel. */
export interface GameStats {
  game: TableGame;
  rounds: number;
  players: { id: string; name: string; guest: boolean; rounds: number; wins: number; points: number }[];
  recent: { t: string; deals: number; players: { name: string; points: number }[] }[];
}

const STATS_KEY = 'doppelkopf.stammtisch.stats.v1';

/** Stammtische, deren Statistik auf diesem Gerät eingeblendet ist. */
export function shownStats(): string[] {
  const x = readJson<unknown>(STATS_KEY);
  return Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : [];
}

export function setStatsShown(id: string, on: boolean): string[] {
  const next = [...shownStats().filter((x) => x !== id), ...(on ? [id] : [])];
  writeJson(STATS_KEY, next);
  return next;
}

export const hereText = (t: Pick<MyTable, 'here' | 'playing'>): string => (t.here.length ? `${t.here.length} ${t.here.length === 1 ? 'Person' : 'Personen'} da${t.playing ? ', Spiel läuft' : ''}` : 'gerade niemand da');
