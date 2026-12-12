import { createRequire } from 'node:module';
import type { SqlLike } from './league';

interface Stmt {
  all(...b: unknown[]): unknown[];
  run(...b: unknown[]): unknown;
}

/**
 * SQLite von Node (`node:sqlite`) mit derselben Schnittstelle wie `ctx.storage.sql` der Durable Objects,
 * für Testserver und Tests. Per require geladen, weil Vite den Präfix „node:“ sonst verschluckt.
 */
export function openSqlite(file = ':memory:'): SqlLike {
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as { DatabaseSync: new (f: string) => { prepare(q: string): Stmt } };
  const db = new DatabaseSync(file);
  return {
    exec(query, ...bindings) {
      const stmt = db.prepare(query);
      const rows = /^\s*(SELECT|WITH)/i.test(query) ? (stmt.all(...bindings) as Record<string, unknown>[]) : (stmt.run(...bindings), []);
      return { toArray: () => rows };
    },
  };
}
