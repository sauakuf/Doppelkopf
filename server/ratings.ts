/**
 * Rangliste auf dem Server: ein Rangwert je Spielername (Computer nach Name und Stärke) mit Verlauf.
 * Gezählt werden nur Spiele an Server-Tischen, denn nur dort rechnet der Server das Ergebnis selbst.
 * Die Formel steckt in der Spiellogik (`ratingChange` in packages/engine/src/rating.ts).
 *
 * Im Cloudflare-Worker liegt alles in einem Durable Object mit SQLite (`RatingsStore`, eine Instanz
 * „global“); der Testserver nimmt `MemoryRatingDb`.
 *
 * GET /ratings              → { start, players: [{ key, rating, games, computer }] } (beste 100)
 * GET /ratings?names=a,b    → dieselben Felder plus `history: [{ t, r }]` je Name (bis 500 Punkte)
 */
import { RATING_START, type Ratings, rateGame } from '@doppelkopf/engine';
import type { FinishedGame } from '../packages/web/src/net/secret-table';

export interface RatingRow {
  key: string;
  rating: number;
  games: number;
  computer: boolean;
}

export interface RatingDb {
  get(keys: readonly string[]): Map<string, RatingRow>;
  /** Neue Werte schreiben und je Spieler einen Verlaufspunkt anhängen. */
  put(rows: readonly RatingRow[], t: number): void;
  top(limit: number): RatingRow[];
  history(key: string, limit: number): { t: number; r: number }[];
}

const MAX_NAMES = 8;
const HISTORY_LIMIT = 500;

/** Rechnet ein beendetes Spiel ein. */
export function recordFinished(db: RatingDb, g: FinishedGame, now = Date.now()): void {
  const known = db.get(g.keys);
  const ratings: Ratings = {};
  for (const [k, row] of known) ratings[k] = row.rating;
  const entries = rateGame(ratings, g.keys, g.result);
  if (!entries.length) return;
  db.put(
    entries.map((e) => ({ key: e.key, rating: e.after, games: (known.get(e.key)?.games ?? 0) + 1, computer: !!g.computer[g.keys.indexOf(e.key)] })),
    now,
  );
}

/** Antwort auf GET /ratings. */
export function ratingsResponse(db: RatingDb, url: URL): Response {
  const headers = { 'access-control-allow-origin': '*', 'cache-control': 'no-store' };
  const names = (url.searchParams.get('names') ?? '')
    .split(',')
    .map((n) => n.trim())
    .filter(Boolean)
    .slice(0, MAX_NAMES);
  if (!names.length) return Response.json({ start: RATING_START, players: db.top(100) }, { headers });
  const rows = db.get(names);
  return Response.json(
    {
      start: RATING_START,
      players: names.map((key) => ({
        ...(rows.get(key) ?? { key, rating: RATING_START, games: 0, computer: false }),
        history: db.history(key, HISTORY_LIMIT).map((p) => ({ t: new Date(p.t).toISOString(), r: p.r })),
      })),
    },
    { headers },
  );
}

/** Für den Testserver: alles im Speicher. */
export class MemoryRatingDb implements RatingDb {
  private rows = new Map<string, RatingRow>();
  private hist = new Map<string, { t: number; r: number }[]>();
  get(keys: readonly string[]) {
    const m = new Map<string, RatingRow>();
    for (const k of keys) {
      const r = this.rows.get(k);
      if (r) m.set(k, r);
    }
    return m;
  }
  put(rows: readonly RatingRow[], t: number) {
    for (const r of rows) {
      this.rows.set(r.key, r);
      this.hist.set(r.key, [...(this.hist.get(r.key) ?? []), { t, r: r.rating }]);
    }
  }
  top(limit: number) {
    return [...this.rows.values()].sort((a, b) => b.rating - a.rating).slice(0, limit);
  }
  history(key: string, limit: number) {
    return (this.hist.get(key) ?? []).slice(-limit);
  }
}

/** Minimal-Typ für `ctx.storage.sql` der Durable Objects. */
export interface SqlLike {
  exec(query: string, ...bindings: unknown[]): { toArray(): Record<string, unknown>[] };
}

/** SQLite im Durable Object. */
export class SqlRatingDb implements RatingDb {
  constructor(private sql: SqlLike) {
    sql.exec(`CREATE TABLE IF NOT EXISTS rating (key TEXT PRIMARY KEY, rating REAL NOT NULL, games INTEGER NOT NULL, computer INTEGER NOT NULL DEFAULT 0)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL, t INTEGER NOT NULL, r REAL NOT NULL)`);
    sql.exec(`CREATE INDEX IF NOT EXISTS history_key ON history (key, id)`);
  }
  private row(x: Record<string, unknown>): RatingRow {
    return { key: String(x.key), rating: Number(x.rating), games: Number(x.games), computer: !!x.computer };
  }
  get(keys: readonly string[]) {
    const m = new Map<string, RatingRow>();
    if (!keys.length) return m;
    const rows = this.sql.exec(`SELECT key, rating, games, computer FROM rating WHERE key IN (${keys.map(() => '?').join(',')})`, ...keys).toArray();
    for (const r of rows) m.set(String(r.key), this.row(r));
    return m;
  }
  put(rows: readonly RatingRow[], t: number) {
    for (const r of rows) {
      this.sql.exec(
        `INSERT INTO rating (key, rating, games, computer) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET rating = excluded.rating, games = excluded.games`,
        r.key,
        r.rating,
        r.games,
        r.computer ? 1 : 0,
      );
      this.sql.exec(`INSERT INTO history (key, t, r) VALUES (?, ?, ?)`, r.key, t, r.rating);
    }
  }
  top(limit: number) {
    return this.sql.exec(`SELECT key, rating, games, computer FROM rating ORDER BY rating DESC LIMIT ?`, limit).toArray().map((r) => this.row(r));
  }
  history(key: string, limit: number) {
    return this.sql
      .exec(`SELECT t, r FROM (SELECT id, t, r FROM history WHERE key = ? ORDER BY id DESC LIMIT ?) ORDER BY id`, key, limit)
      .toArray()
      .map((x) => ({ t: Number(x.t), r: Number(x.r) }));
  }
}
