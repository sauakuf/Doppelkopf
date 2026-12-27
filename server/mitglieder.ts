/**
 * Mitglieder einer Gruppe (Stammtisch): verlassen, übergeben und per Abstimmung entfernen.
 *
 * Besitz: `groups.owner` ist ein Konto oder leer; leer heißt, der Stammtisch gehört allen gemeinsam. Geht der Besitzer,
 * ohne ihn vorher zu übergeben, gehört er danach allen.
 *
 * Entfernen: Dafür müssen mehr als die Hälfte der übrigen Mitglieder stimmen, mindestens zwei. Gestimmt wird in der Übersicht,
 * es muss also niemand gleichzeitig am Tisch sein. Eine Stimme verfällt nach 14 Tagen. Wer entfernt wurde, kommt mit dem
 * Code nicht wieder in die Gruppe, bis ein Mitglied ihn wieder zulässt.
 */
import { type MemberList, removalVotes } from '../packages/web/src/stammtisch';
import type { League } from './league';
import { LeagueError, type SqlLike } from './shared';

const VOTE_MS = 14 * 24 * 60 * 60 * 1000;

export class Mitglieder {
  constructor(
    private sql: SqlLike,
    private league: League,
  ) {
    // `account` stimmt dafür, `member` zu entfernen.
    sql.exec(`CREATE TABLE IF NOT EXISTS rauswurf (gid TEXT NOT NULL, member TEXT NOT NULL, account TEXT NOT NULL, t INTEGER NOT NULL, PRIMARY KEY (gid, member, account))`);
    sql.exec(`CREATE TABLE IF NOT EXISTS gesperrt (gid TEXT NOT NULL, account TEXT NOT NULL, t INTEGER NOT NULL, PRIMARY KEY (gid, account))`);
  }

  private rows(q: string, ...b: unknown[]) {
    return this.sql.exec(q, ...b).toArray();
  }

  private votes(gid: string, now: number): { member: string; account: string }[] {
    return this.rows(`SELECT member, account FROM rauswurf WHERE gid = ? AND t > ? ORDER BY t, rowid`, gid, now - VOTE_MS).map((r) => ({ member: String(r.member), account: String(r.account) }));
  }

  list(me: string, gid: string, now = Date.now()): MemberList {
    const g = this.league.mustMember(me, gid);
    const votes = this.votes(gid, now);
    return {
      owner: g.owner,
      members: g.members.map(({ id, name }) => {
        const lost = this.league.neuerCode.lost(me, gid, id, now);
        return { id, name, against: votes.filter((v) => v.member === id).map((v) => v.account), ...(lost ? { lost } : {}) };
      }),
      removed: this.rows(`SELECT s.account AS id, a.name AS name FROM gesperrt s JOIN accounts a ON a.id = s.account WHERE s.gid = ? ORDER BY s.t`, gid).map((r) => ({ id: String(r.id), name: String(r.name) })),
    };
  }

  /** Läuft eine Abstimmung, bei der dieses Mitglied noch nicht dafür gestimmt hat und nicht selbst gemeint ist? */
  waiting(me: string, gid: string, now = Date.now()): boolean {
    const votes = this.votes(gid, now);
    return votes.some((v) => v.member !== me && !votes.some((o) => o.member === v.member && o.account === me));
  }

  vote(me: string, gid: string, member: string, yes: boolean, now = Date.now()): void {
    const g = this.league.mustMember(me, gid);
    if (member === me) throw new LeagueError(400, 'Dich selbst kannst du nicht entfernen. Du kannst den Stammtisch aber verlassen.');
    if (!g.members.some((m) => m.id === member)) throw new LeagueError(404, 'Dieses Mitglied gibt es hier nicht mehr.');
    if (removalVotes(g.members.length) === null) throw new LeagueError(409, 'Zu zweit könnt ihr niemanden entfernen, dafür braucht es mindestens zwei Stimmen.');
    this.sql.exec(`DELETE FROM rauswurf WHERE gid = ? AND member = ? AND (account = ? OR t <= ?)`, gid, member, me, now - VOTE_MS);
    if (!yes) return;
    this.sql.exec(`INSERT INTO rauswurf (gid, member, account, t) VALUES (?, ?, ?, ?)`, gid, member, me, now);
    this.settle(gid, now);
  }

  /** Entfernt alle, gegen die genug Stimmen vorliegen. Mit jedem, der geht, sinkt die nötige Zahl; deshalb auch nach dem Verlassen. */
  settle(gid: string, now = Date.now()): void {
    for (;;) {
      const g = this.league.group(gid);
      const needed = g && removalVotes(g.members.length);
      if (!g || !needed) return;
      const votes = this.votes(gid, now);
      const out = g.members.find((m) => votes.filter((v) => v.member === m.id).length >= needed);
      if (!out) return;
      this.take(gid, out.id);
      this.sql.exec(`INSERT OR REPLACE INTO gesperrt (gid, account, t) VALUES (?, ?, ?)`, gid, out.id, now);
    }
  }

  leave(me: string, gid: string, now = Date.now()): void {
    this.league.mustMember(me, gid);
    this.take(gid, me);
    this.settle(gid, now);
  }

  /** Mitglied austragen. War es der Besitzer, gehört der Stammtisch danach allen. */
  private take(gid: string, account: string) {
    for (const t of ['members', 'votes']) this.sql.exec(`DELETE FROM ${t} WHERE gid = ? AND account = ?`, gid, account);
    this.sql.exec(`DELETE FROM rauswurf WHERE gid = ?1 AND (account = ?2 OR member = ?2)`, gid, account);
    this.sql.exec(`UPDATE groups SET owner = '' WHERE id = ? AND owner = ?`, gid, account);
  }

  /** Übergeben (nur der Besitzer): an ein Mitglied, oder mit leerem `to` an alle. */
  handOver(me: string, gid: string, to: string): void {
    const g = this.league.mustMember(me, gid);
    if (g.owner !== me) throw new LeagueError(403, g.owner ? 'Übergeben kann nur, wem der Stammtisch gehört.' : 'Der Stammtisch gehört schon allen.');
    if (to && !g.members.some((m) => m.id === to)) throw new LeagueError(404, 'Dieses Mitglied gibt es hier nicht mehr.');
    this.sql.exec(`UPDATE groups SET owner = ? WHERE id = ?`, to, gid);
  }

  isBarred(gid: string, account: string): boolean {
    return this.rows(`SELECT 1 FROM gesperrt WHERE gid = ? AND account = ?`, gid, account).length > 0;
  }

  /** Entfernte wieder zulassen (jedes Mitglied): Sie können danach mit dem Code beitreten. */
  readmit(me: string, gid: string, account: string): void {
    this.league.mustMember(me, gid);
    this.sql.exec(`DELETE FROM gesperrt WHERE gid = ? AND account = ?`, gid, account);
  }

  /** Konto gelöscht: Stimmen gegen dieses Konto (alles andere hat eine Spalte `account` und leert sich von selbst). */
  forget(account: string): void {
    this.sql.exec(`DELETE FROM rauswurf WHERE member = ?`, account);
  }

  drop(gid: string): void {
    for (const t of ['rauswurf', 'gesperrt']) this.sql.exec(`DELETE FROM ${t} WHERE gid = ?`, gid);
  }

  /** Anfragen `mitglied…`; alle antworten mit dem neuen Stand. `undefined`: gehört nicht hierher. */
  handle(op: string, me: string, gid: string, body: Record<string, unknown>): MemberList | undefined {
    const member = String(body.member ?? '');
    if (op === 'mitglied-entfernen') this.vote(me, gid, member, body.vote !== false);
    else if (op === 'mitglied-code') {
      this.league.mustMember(me, gid);
      this.league.neuerCode.vote(me, gid, member, body.vote !== false, body.number);
    } else if (op === 'mitglied-code-ablehnen') this.league.neuerCode.decline(me);
    else if (op === 'mitglied-zulassen') this.readmit(me, gid, member);
    // Ohne `member` wäre unklar, ob „an alle“ gemeint ist; deshalb muss es ausdrücklich dastehen.
    else if (op === 'mitglied-besitz') {
      if (typeof body.member !== 'string') throw new LeagueError(400, 'An wen?');
      this.handOver(me, gid, member);
    } else if (op !== 'mitglieder') return undefined;
    return this.list(me, gid);
  }
}
