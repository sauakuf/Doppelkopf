/**
 * Statistik auf diesem Gerät für Schafkopf, Mau-Mau, „Stiche ansagen“, Schwimmen, Rommé und Dog. Je Partie steht ein Eintrag im
 * Archiv, der nach jedem Spiel neu geschrieben wird: So zählen auch Partien ohne Ende und abgebrochene, und nach dem
 * Neuladen zählt nichts doppelt. Jedes Spiel liefert nur Zähler je Teilnehmer, die sich über Partien addieren lassen.
 * Ohne React, denn die Tische am Server brauchen `newPartyId`.
 */
import { readJson, writeJson } from '../storage';
import { type Away, awayGames } from './away';
import type { RematchWishes } from './rematch';

export type StatGame = 'schafkopf' | 'maumau' | 'stiche' | 'schwimmen' | 'romme' | 'dog';
/** Zähler eines Teilnehmers. Alles wird addiert, nur was mit `max` beginnt, behält den höchsten Wert. */
export type Tally = Record<string, number>;

/** Auf diesem Gerät bist du immer „Du“. */
export const ME = 'Du';
const ARCHIVE_MAX = 500;
const keyOf = (game: StatGame) => `${game}.archive.v1`;

/** Eine Partie, wie sie ein Tisch liefert. */
export interface Party {
  /** Kennzeichen der Partie; fehlt bei Online-Tischen, die vor dieser Statistik begonnen wurden (zählen nicht). */
  id: string | undefined;
  /** „Du“, Namen der Mitspieler, Computer nach Stärke. */
  keys: string[];
  /** Eingetragene Spiele bisher. */
  games: number;
  /** Endstand oder Zwischenstand in Worten je Teilnehmer, für „Letzte Partien“. */
  results: string[];
  done: boolean;
  tally: Tally[];
  /** Zwischenstand je Teilnehmer, mehr ist besser (für die Erfolge, steht nicht im Archiv). */
  standing?: readonly number[];
  /** Für die Erfolge: So viele Punkte entsprechen einem Punkt bei Doppelkopf (fehlt: Rückstände zählen nicht). */
  unit?: number;
  /** Für die Erfolge, „Stiche ansagen“: meiste genaue Ansagen in Folge. */
  exact?: number;
  /** Für die Erfolge: Es ist Dog. */
  dog?: true;
  /** Für die Erfolge: nicht ganz selbst oder nicht nur mit neuen Karten gespielt (siehe `isPartial`). */
  partial?: boolean;
}

/** Hat an diesem Tisch in einem Spiel (auch) ein Computer für `me` gespielt, oder gab es eine Revanche? Dann zählt der Sieg nicht als Erfolg. */
export const isPartial = (t: Away & RematchWishes, me: number): boolean => !!t.again || !!t.rematched || awayGames(t, me).length > 0;

export interface PartyEntry extends Party {
  id: string;
  /** Zeitpunkt des letzten eingetragenen Spiels. */
  t: string;
  online: boolean;
}

/** Zufälliges Kennzeichen einer Partie. Nicht aus dem Zufall der Karten abgeleitet, denn es geht an alle am Tisch. */
export const newPartyId = (): string => Array.from({ length: 3 }, () => Math.random().toString(36).slice(2, 8)).join('');

/** Schlüssel je Teilnehmer: `levelOf` liefert die Stärke des Computers auf diesem Platz. */
export const partyKeys = (players: readonly { name: string; computer: boolean }[], me: number, standIns: readonly number[], levelOf: (i: number) => string): string[] =>
  players.map((p, i) => (i === me ? ME : p.computer && !standIns.includes(i) ? `Computer (${levelOf(i)})` : p.name));

export function loadParties(game: StatGame): PartyEntry[] {
  const raw = readJson<unknown>(keyOf(game));
  return Array.isArray(raw) ? (raw as PartyEntry[]).filter((e) => e && Array.isArray(e.keys) && Array.isArray(e.tally)) : [];
}

/** Partie eintragen oder ihren Eintrag erneuern. Ein älterer Stand derselben Partie überschreibt keinen neueren. */
export function recordParty(game: StatGame, p: Party, online: boolean, now = new Date()): void {
  if (!p.id || !p.games) return;
  const all = loadParties(game);
  const old = all.find((e) => e.id === p.id);
  if (old && (old.games > p.games || (old.games === p.games && old.done === p.done))) return;
  const { standing: _s, unit: _u, exact: _e, dog: _d, partial: _p, ...rest } = p;
  const entry: PartyEntry = { ...rest, id: p.id, online, t: now.toISOString() };
  writeJson(keyOf(game), [entry, ...all.filter((e) => e !== old)].slice(0, ARCHIVE_MAX));
}

export interface PlayerTally {
  key: string;
  tally: Tally;
}

/** Zwei Zähler addieren. */
export function addTally(a: Tally, b: Tally): Tally {
  const sum = { ...a };
  for (const [f, n] of Object.entries(b)) sum[f] = f in sum ? (f.startsWith('max') ? Math.max(sum[f]!, n) : sum[f]! + n) : n;
  return sum;
}

/** Zähler je Spieler über alle Partien: du zuerst, dann Menschen, dann Computer, jeweils nach Zahl der Spiele. */
export function sumParties(entries: readonly PartyEntry[]): PlayerTally[] {
  const m = new Map<string, Tally>();
  for (const e of entries) e.keys.forEach((k, i) => m.set(k, addTally(m.get(k) ?? {}, e.tally[i] ?? {})));
  const group = (k: string) => (k === ME ? 0 : k.startsWith('Computer (') ? 2 : 1);
  return [...m].map(([key, tally]) => ({ key, tally })).sort((a, b) => group(a.key) - group(b.key) || (b.tally.spiele ?? 0) - (a.tally.spiele ?? 0));
}
