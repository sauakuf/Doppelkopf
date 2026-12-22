/** Blatt des Tages auf diesem Gerät: angefangenes Spiel, eigene Ergebnisse und das Senden an den Server. */
import type { GameAction } from '@doppelkopf/engine';
import { type Account, liga } from './account';
import { type DailyScore, dailyScore, daysBefore } from './daily';
import { type SavedTable, restoreTable, serializeTable } from './persist';
import type { Table } from './table-logic';

const TABLE_KEY = 'doppelkopf.daily.table.v1';
const RESULTS_KEY = 'doppelkopf.daily.results.v1';
/** So viele eigene Ergebnisse bleiben gespeichert. */
const RESULTS_MAX = 60;

export interface DailyResult extends DailyScore {
  day: string;
  /** Alle Züge, damit der Server nachrechnen kann; entfällt nach dem Senden. */
  actions?: GameAction[];
  /** Konto, für das der Server das Ergebnis schon hat. */
  sentTo?: string;
}

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Speicher voll oder nicht verfügbar: ohne Speichern weiterspielen.
  }
}

export const saveDaily = (day: string, t: Table) => write(TABLE_KEY, { day, table: serializeTable(t) });

/** Das angefangene oder beendete Spiel dieses Tages; null, wenn es noch nicht begonnen wurde. */
export function loadDaily(day: string): Table | null {
  const saved = read<{ day: string; table: SavedTable }>(TABLE_KEY);
  if (saved?.day !== day) return null;
  try {
    return restoreTable(saved.table);
  } catch {
    return null;
  }
}

export function loadDailyResults(): DailyResult[] {
  const raw = read<unknown>(RESULTS_KEY);
  return Array.isArray(raw) ? (raw as DailyResult[]).filter((r) => r && typeof r.day === 'string' && typeof r.points === 'number') : [];
}

export const dailyResult = (day: string): DailyResult | null => loadDailyResults().find((r) => r.day === day) ?? null;

/** Ergebnis eines beendeten Spiels merken. Je Tag zählt nur das erste. */
export function keepDailyResult(day: string, t: Table): void {
  const score = dailyScore(t);
  if (!score || dailyResult(day)) return;
  write(RESULTS_KEY, [{ day, ...score, actions: t.game.actions }, ...loadDailyResults()].slice(0, RESULTS_MAX));
}

/** Noch nicht gesendete Ergebnisse (heute und, falls spät oder ohne Internet gespielt, gestern) an den Server schicken. */
export async function sendDailyResults(account: Account, today: string): Promise<void> {
  for (const r of loadDailyResults()) {
    if (r.sentTo || !r.actions || r.day < daysBefore(today, 1)) continue;
    await liga(account.server, 'tages-ergebnis', { secret: account.secret, day: r.day, actions: r.actions });
    write(
      RESULTS_KEY,
      loadDailyResults().map((x) => (x.day === r.day ? { ...x, actions: undefined, sentTo: account.id } : x)),
    );
  }
}
