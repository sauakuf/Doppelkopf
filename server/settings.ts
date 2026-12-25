/**
 * Einstellungen je Spielerkonto (liegt mit in der Datenbank von `League`): eine flache Liste aus Name und Wert. Die Geräte
 * schicken nur, was sich bei ihnen geändert hat; je Einstellung gilt die letzte Änderung. Was sie bedeuten, weiß nur die App
 * (`packages/web/src/settings-sync.ts`), sie prüft beim Übernehmen jeden Wert.
 */
import { LeagueError, type SqlLike } from './shared';

/** So viele Einstellungen und Zeichen hat ein Konto höchstens; die App braucht rund 90 und 4.000, dazu je eigenem Regelset eine mit bis zu 1.500. */
const KEYS_MAX = 400;
const SIZE_MAX = 100_000;
/** Eigene Regelsets: `null` löscht sie, die anderen Geräte merken es am Fehlen. */
const REMOVABLE = 'regeln.';
const KEY = /^[a-z]\w*(\.\w+){1,3}$/;

export class Settings {
  constructor(private sql: SqlLike) {
    sql.exec(`CREATE TABLE IF NOT EXISTS settings (account TEXT PRIMARY KEY, data TEXT NOT NULL, t INTEGER NOT NULL)`);
  }

  sync(account: string, raw: unknown, now = Date.now()): { data: Record<string, unknown> } {
    const changes = raw && typeof raw === 'object' && !Array.isArray(raw) ? Object.entries(raw) : [];
    if (changes.some(([k]) => !KEY.test(k))) throw new LeagueError(400, 'Diese Einstellungen kennt der Server nicht.');
    const row = this.sql.exec(`SELECT data FROM settings WHERE account = ?`, account).toArray()[0];
    const data = { ...(row ? (JSON.parse(String(row.data)) as Record<string, unknown>) : {}), ...Object.fromEntries(changes) };
    if (!changes.length) return { data };
    for (const [k, v] of changes) if (v === null && k.startsWith(REMOVABLE)) delete data[k];
    const text = JSON.stringify(data);
    if (text.length > SIZE_MAX || Object.keys(data).length > KEYS_MAX) throw new LeagueError(413, 'Das sind zu viele Einstellungen.');
    this.sql.exec(`INSERT INTO settings (account, data, t) VALUES (?, ?, ?) ON CONFLICT(account) DO UPDATE SET data = excluded.data, t = excluded.t`, account, text, now);
    return { data };
  }
}
