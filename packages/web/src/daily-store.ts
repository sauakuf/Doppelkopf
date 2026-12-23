/** Blatt des Tages auf diesem Gerät: angefangenes Spiel, eigene Ergebnisse und das Senden an den Server. */
import { type Account, liga } from './account';
import { type DailyScore, dailyScore, daysBefore } from './daily';
import { type SavedTable, restoreTable, serializeTable } from './persist';
import { readJson, writeJson } from './storage';
import type { Table } from './table-logic';

/** Spiele mit einem Blatt des Tages, in der Reihenfolge, in der sie einander folgen. */
export const DAILY_GAMES = [
  { id: 'doppelkopf', name: 'Doppelkopf' },
  { id: 'skat', name: 'Skat' },
  { id: 'schafkopf', name: 'Schafkopf' },
  { id: 'stiche', name: 'Stiche ansagen' },
] as const;
export type DailyGameId = (typeof DAILY_GAMES)[number]['id'];

/** So viele eigene Ergebnisse bleiben gespeichert. */
const RESULTS_MAX = 60;

export type DailyResult<S> = S & {
  day: string;
  /** Alle Züge, damit der Server nachrechnen kann; entfällt nach dem Senden. */
  actions?: unknown[];
  /** Konto, für das der Server das Ergebnis schon hat. */
  sentTo?: string;
};

interface DailyGame<T, Saved, S, G> {
  game: G;
  save: (t: T) => Saved;
  restore: (saved: Saved) => T | null;
  /** Ergebnis eines beendeten Spiels, sonst null. */
  score: (t: T) => S | null;
}

/** Was die Ergebnisliste vom Speicher braucht. */
export interface DailyStore<S> {
  game: DailyGameId;
  result: (day: string) => DailyResult<S> | null;
  send: (account: Account, today: string) => Promise<void>;
}

const tableKeyOf = (game: DailyGameId) => `${game}.daily.table.v1`;
const resultsKeyOf = (game: DailyGameId) => `${game}.daily.results.v1`;

function readResults<S extends { points: number }>(game: DailyGameId): DailyResult<S>[] {
  const raw = readJson<unknown>(resultsKeyOf(game));
  return Array.isArray(raw) ? (raw as DailyResult<S>[]).filter((r) => r && typeof r.day === 'string' && typeof r.points === 'number') : [];
}

/** Stand eines Spiels an einem Tag: eigene Punkte (null: noch nicht zu Ende gespielt) und ob es angefangen ist. */
export interface DailyState {
  id: DailyGameId;
  name: string;
  points: number | null;
  begun: boolean;
}

/** Stand aller Blätter eines Tages auf diesem Gerät. Liest nur den Speicher, lädt also keines der Spiele. */
export const dailyStates = (day: string): DailyState[] =>
  DAILY_GAMES.map((g) => ({
    ...g,
    points: readResults<{ points: number }>(g.id).find((r) => r.day === day)?.points ?? null,
    begun: readJson<{ day?: unknown }>(tableKeyOf(g.id))?.day === day,
  }));

/** Das nächste noch nicht gespielte Blatt nach `game`, reihum; null, wenn alle gespielt sind. */
export function nextDaily(game: DailyGameId, states: readonly DailyState[]): DailyState | null {
  const at = states.findIndex((s) => s.id === game);
  return [...states.slice(at + 1), ...states.slice(0, at)].find((s) => s.points === null) ?? null;
}

/** Speicher für das Blatt des Tages eines Spiels; jedes Spiel hat seinen eigenen. */
export function dailyStore<T extends { game: { actions: unknown[] } }, Saved, S extends { points: number }, G extends DailyGameId = DailyGameId>(o: DailyGame<T, Saved, S, G>) {
  const tableKey = tableKeyOf(o.game);
  const resultsKey = resultsKeyOf(o.game);
  const results = () => readResults<S>(o.game);
  const result = (day: string): DailyResult<S> | null => results().find((r) => r.day === day) ?? null;
  return {
    game: o.game,
    save: (day: string, t: T) => writeJson(tableKey, { day, table: o.save(t) }),
    /** Das angefangene oder beendete Spiel dieses Tages; null, wenn es noch nicht begonnen wurde. */
    load(day: string): T | null {
      const saved = readJson<{ day: string; table: Saved }>(tableKey);
      if (saved?.day !== day) return null;
      try {
        return o.restore(saved.table);
      } catch {
        return null;
      }
    },
    result,
    /** Ergebnis eines beendeten Spiels merken. Je Tag zählt nur das erste. */
    keep(day: string, t: T): void {
      const score = o.score(t);
      if (!score || result(day)) return;
      writeJson(resultsKey, [{ day, ...score, actions: t.game.actions }, ...results()].slice(0, RESULTS_MAX));
    },
    /** Noch nicht gesendete Ergebnisse (heute und, falls spät oder ohne Internet gespielt, gestern) an den Server schicken. */
    async send(account: Account, today: string): Promise<void> {
      for (const r of results()) {
        if (r.sentTo || !r.actions || r.day < daysBefore(today, 1)) continue;
        await liga(account.server, 'tages-ergebnis', { secret: account.secret, day: r.day, actions: r.actions, game: o.game });
        writeJson(
          resultsKey,
          results().map((x) => (x.day === r.day ? { ...x, actions: undefined, sentTo: account.id } : x)),
        );
      }
    },
  };
}

export const doppelkopfDailyStore = dailyStore<Table, SavedTable, DailyScore>({ game: 'doppelkopf', save: serializeTable, restore: restoreTable, score: dailyScore });
