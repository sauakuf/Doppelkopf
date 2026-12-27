/**
 * Stammtischkasse: Buchführung je Gruppe. Jeder Beitrag wird beim Ende der Partie mit den Regeln gebucht, die dann gelten;
 * spätere Änderungen wirken nie zurück. Zahlungen trägt ein Mitglied von Hand ein. Geld fließt über die App nicht, und
 * es werden keine Zahlungsdaten gespeichert.
 */
import type { TableGame } from '../packages/web/src/net/protocol';
import { DEFAULT_KASSE, type KasseSetup, type KasseView, PAYMENT_MAX, cleanKasse, contributions, kasseGame } from '../packages/web/src/stammtisch-kasse';
import { LeagueError, type SqlLike, randomCode } from './shared';

/** So viele letzte Partien und Zahlungen zeigt die Kasse. */
const RECENT = 20;

export class Kasse {
  constructor(private sql: SqlLike) {
    for (const q of [
      `CREATE TABLE IF NOT EXISTS kasse_regeln (gid TEXT PRIMARY KEY, setup TEXT NOT NULL)`,
      // `who` wie in `stammtisch_punkte`: Konto, `gast:<Name>` oder `weg:<Zufall>`.
      `CREATE TABLE IF NOT EXISTS kasse_beitraege (gid TEXT NOT NULL, runde INTEGER NOT NULL, t INTEGER NOT NULL, game TEXT NOT NULL, who TEXT NOT NULL, name TEXT NOT NULL, cents INTEGER NOT NULL)`,
      `CREATE INDEX IF NOT EXISTS kasse_beitraege_gid ON kasse_beitraege (gid, runde)`,
      // `made`, `void`: Konto, das eingetragen bzw. gestrichen hat (leer: nicht gestrichen).
      `CREATE TABLE IF NOT EXISTS kasse_zahlungen (id INTEGER PRIMARY KEY AUTOINCREMENT, gid TEXT NOT NULL, t INTEGER NOT NULL, who TEXT NOT NULL, name TEXT NOT NULL, cents INTEGER NOT NULL, made TEXT NOT NULL, void TEXT NOT NULL DEFAULT '')`,
      `CREATE INDEX IF NOT EXISTS kasse_zahlungen_gid ON kasse_zahlungen (gid, id)`,
    ])
      sql.exec(q);
  }

  private rows(q: string, ...b: unknown[]) {
    return this.sql.exec(q, ...b).toArray();
  }

  setup(gid: string): KasseSetup {
    const r = this.rows(`SELECT setup FROM kasse_regeln WHERE gid = ?`, gid)[0];
    return (r && cleanKasse(JSON.parse(String(r.setup)))) || DEFAULT_KASSE;
  }

  save(gid: string, raw: unknown): void {
    const setup = cleanKasse(raw);
    if (setup) this.sql.exec(`INSERT INTO kasse_regeln (gid, setup) VALUES (?1, ?2) ON CONFLICT (gid) DO UPDATE SET setup = ?2`, gid, JSON.stringify(setup));
  }

  /** Eine gespeicherte Partie buchen. */
  book(gid: string, runde: number, t: number, game: TableGame, players: readonly { who: string; name: string; points: number }[]): void {
    const { on, rules } = this.setup(gid);
    if (!on) return;
    const cents = contributions(game, players.map((p) => ({ points: p.points, computer: p.who === 'computer', guest: p.who.startsWith('gast:') })), rules);
    players.forEach((p, i) => {
      if (cents[i]) this.sql.exec(`INSERT INTO kasse_beitraege (gid, runde, t, game, who, name, cents) VALUES (?, ?, ?, ?, ?, ?, ?)`, gid, runde, t, game, p.who, p.name, cents[i]);
    });
  }

  view(gid: string): KasseView {
    const sums = (table: string, where = '') =>
      this.rows(`SELECT k.who AS who, COALESCE(a.name, MAX(k.name)) AS name, COUNT(*) AS n, SUM(k.cents) AS cents FROM ${table} k LEFT JOIN accounts a ON a.id = k.who WHERE k.gid = ? ${where} GROUP BY k.who`, gid);
    const paid = new Map(sums('kasse_zahlungen', `AND k.void = ''`).map((r) => [String(r.who), Number(r.cents)]));
    const last = this.rows(`SELECT DISTINCT runde, t, game FROM kasse_beitraege WHERE gid = ? ORDER BY runde DESC LIMIT ${RECENT}`, gid);
    return {
      setup: this.setup(gid),
      players: sums('kasse_beitraege')
        .map((r) => ({ id: String(r.who), name: String(r.name), guest: String(r.who).startsWith('gast:'), rounds: Number(r.n), owed: Number(r.cents), paid: paid.get(String(r.who)) ?? 0 }))
        .sort((a, b) => b.owed - b.paid - (a.owed - a.paid) || b.owed - a.owed || a.name.localeCompare(b.name, 'de')),
      recent: last.map((r) => ({
        t: new Date(Number(r.t)).toISOString(),
        game: kasseGame(r.game),
        players: this.rows(`SELECT COALESCE(a.name, k.name) AS name, k.cents AS cents FROM kasse_beitraege k LEFT JOIN accounts a ON a.id = k.who WHERE k.gid = ? AND k.runde = ? ORDER BY k.cents DESC`, gid, r.runde).map((p) => ({ name: String(p.name), cents: Number(p.cents) })),
      })),
      payments: this.rows(
        `SELECT z.id AS id, z.t AS t, COALESCE(a.name, z.name) AS name, z.cents AS cents, COALESCE(m.name, 'Gelöschtes Konto') AS made, z.void AS void, COALESCE(v.name, 'Gelöschtes Konto') AS voider
         FROM kasse_zahlungen z LEFT JOIN accounts a ON a.id = z.who LEFT JOIN accounts m ON m.id = z.made LEFT JOIN accounts v ON v.id = z.void WHERE z.gid = ? ORDER BY z.id DESC LIMIT ${RECENT}`,
        gid,
      ).map((r) => ({ id: Number(r.id), t: new Date(Number(r.t)).toISOString(), name: String(r.name), cents: Number(r.cents), by: String(r.made), void: r.void ? String(r.voider) : null })),
    };
  }

  /** Zahlung eintragen: jedes Mitglied, auch für andere; wer es war, sehen alle. */
  pay(gid: string, by: string, who: unknown, cents: unknown, now = Date.now()): KasseView {
    if (typeof cents !== 'number' || !Number.isInteger(cents) || cents < 1 || cents > PAYMENT_MAX) throw new LeagueError(400, 'Diesen Betrag kann man nicht eintragen.');
    const r = this.rows(`SELECT name FROM kasse_beitraege WHERE gid = ? AND who = ? ORDER BY runde DESC LIMIT 1`, gid, String(who))[0];
    if (!r) throw new LeagueError(404, 'Diese Person steht nicht in der Kasse.');
    this.sql.exec(`INSERT INTO kasse_zahlungen (gid, t, who, name, cents, made) VALUES (?, ?, ?, ?, ?, ?)`, gid, now, String(who), r.name, cents, by);
    return this.view(gid);
  }

  /** Falsch eingetragene Zahlung streichen. Sie bleibt durchgestrichen stehen. */
  cancel(gid: string, by: string, id: unknown): KasseView {
    this.sql.exec(`UPDATE kasse_zahlungen SET void = ? WHERE gid = ? AND id = ? AND void = ''`, by, gid, Number(id));
    return this.view(gid);
  }

  /** Konto gelöscht: Beträge bleiben ohne Namen und Konto-Nummer stehen. */
  forget(account: string): void {
    const gone = `weg:${randomCode(10)}`;
    for (const t of ['kasse_beitraege', 'kasse_zahlungen']) this.sql.exec(`UPDATE ${t} SET who = ?, name = 'Gelöschtes Konto' WHERE who = ?`, gone, account);
    for (const c of ['made', 'void']) this.sql.exec(`UPDATE kasse_zahlungen SET ${c} = ? WHERE ${c} = ?`, gone, account);
  }

  drop(gid: string): void {
    for (const t of ['kasse_regeln', 'kasse_beitraege', 'kasse_zahlungen']) this.sql.exec(`DELETE FROM ${t} WHERE gid = ?`, gid);
  }
}
