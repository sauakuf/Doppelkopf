/**
 * Verlorener Anmeldecode: Die Mitglieder eines Stammtischs geben gemeinsam einen neuen frei (Teil des Durable Objects
 * `RatingsStore`, Anfragen über /liga/code-…). Der Weg darf keine Kontoübernahme sein, deshalb gilt:
 *
 * - Anfragen geht mit Kontoname und Code eines Stammtischs, in dem das Konto seit `MEMBER_MS` Mitglied ist.
 * - Mehr als die Hälfte der stimmberechtigten Mitglieder muss zustimmen, mindestens zwei (`codeVotes`). Stimmen darf, wer
 *   bei der Anfrage schon `MEMBER_MS` dabei war, damit niemand schnell eigene Zweitkonten beitreten lässt.
 * - Zustimmen geht nur mit der Kennzahl, die allein das anfragende Gerät zeigt. Die Mitglieder müssen die Person also fragen
 *   und stimmen nicht aus Versehen für die Anfrage eines Fremden.
 * - Den neuen Code gibt es frühestens `WAIT_MS` nach der Anfrage. So lange steht der Hinweis auf allen Geräten, auf denen das
 *   Konto noch angemeldet ist, und jedes davon kann ablehnen. Danach ist `BLOCK_MS` lang keine neue Anfrage möglich.
 * - Je Konto höchstens `MAX_REQUESTS` Anfragen in `LIFE_MS`. Mehrere dürfen gleichzeitig offen sein, sonst könnte ein Fremder
 *   den einzigen Platz besetzen; die Kennzahl sagt, welche gemeint ist.
 * - Den neuen Code bekommt nur, wer den Abholschein hat. Der liegt auf dem anfragenden Gerät, hier steht nur sein Hash.
 */
import type { CodeStatus, CodeTicket, CodeWarning, LostCode } from '../packages/web/src/net/new-code-rules';
import { CODE_WAIT_DAYS, CODE_MEMBER_DAYS, codeVotes } from '../packages/web/src/net/new-code-rules';
import { newCodeMessage } from '../packages/web/src/net/push-texts';
import { sha256Hex } from '../packages/web/src/sha256';
import type { InvitePush } from './friends';
import { LeagueError, type SqlLike, codeFrom, randomCode } from './shared';

const DAY_MS = 24 * 60 * 60_000;
export const WAIT_MS = CODE_WAIT_DAYS * DAY_MS;
const MEMBER_MS = CODE_MEMBER_DAYS * DAY_MS;
/** So lange gilt eine Anfrage. */
const LIFE_MS = 14 * DAY_MS;
const MAX_REQUESTS = 3;
/** Nach dem Ablehnen; so lange bleiben auch erledigte Anfragen gespeichert. */
const BLOCK_MS = 30 * DAY_MS;
/** So lange lässt sich der neue Code noch einmal abholen, falls die Antwort verloren ging. */
const AGAIN_MS = DAY_MS;

const OPEN = 0;
const DECLINED = 1;
const DONE = 2;
const CLOSED = 3;

interface Row {
  ticket: string;
  gid: string;
  account: string;
  number: string;
  state: number;
  t: number;
  /** Wann abgelehnt, abgeholt oder zurückgezogen (0: offen). */
  ended: number;
}

const ticketHash = (ticket: unknown) => sha256Hex('doppelkopf-abholschein:' + String(ticket ?? ''));

export class NeuerCode {
  constructor(
    private sql: SqlLike,
    /** Prüfwert eines Anmeldecodes, wie er bei den Konten steht. */
    private secretHash: (secret: string) => Promise<string>,
    /** Schreibweise in Vierergruppen. */
    private format: (secret: string) => string,
    private push: InvitePush | null = null,
  ) {
    for (const q of [
      // `account`: das Konto, das einen neuen Code braucht.
      `CREATE TABLE IF NOT EXISTS code_anfragen (ticket TEXT PRIMARY KEY, gid TEXT NOT NULL, account TEXT NOT NULL, number TEXT NOT NULL, state INTEGER NOT NULL, t INTEGER NOT NULL, ended INTEGER NOT NULL)`,
      `CREATE INDEX IF NOT EXISTS code_anfragen_account ON code_anfragen (account)`,
      // `account`: wer zustimmt.
      `CREATE TABLE IF NOT EXISTS code_stimmen (ticket TEXT NOT NULL, account TEXT NOT NULL, t INTEGER NOT NULL, PRIMARY KEY (ticket, account))`,
    ])
      sql.exec(q);
  }

  private rows(q: string, ...b: unknown[]) {
    return this.sql.exec(q, ...b).toArray();
  }

  private requests(where: string, ...b: unknown[]): Row[] {
    return this.rows(`SELECT ticket, gid, account, number, state, t, ended FROM code_anfragen WHERE ${where} ORDER BY t, rowid`, ...b).map((r) => ({
      ticket: String(r.ticket),
      gid: String(r.gid),
      account: String(r.account),
      number: String(r.number),
      state: Number(r.state),
      t: Number(r.t),
      ended: Number(r.ended),
    }));
  }

  private open(account: string, now: number): Row[] {
    return this.requests(`account = ? AND state = ${OPEN} AND t > ?`, account, now - LIFE_MS);
  }

  private end(r: Pick<Row, 'ticket'>, state: number, now: number) {
    this.sql.exec(`UPDATE code_anfragen SET state = ?, ended = ? WHERE ticket = ?`, state, now, r.ticket);
  }

  private purge(now: number) {
    this.sql.exec(`DELETE FROM code_anfragen WHERE MAX(t + ${LIFE_MS}, ended) < ?`, now - BLOCK_MS);
    this.dropLooseVotes();
  }

  private dropLooseVotes() {
    this.sql.exec(`DELETE FROM code_stimmen WHERE ticket NOT IN (SELECT ticket FROM code_anfragen)`);
  }

  /** Mitglieder, die über einen neuen Code für `account` abstimmen dürfen. */
  private voters(gid: string, account: string, asked: number): string[] {
    return this.rows(`SELECT account FROM members WHERE gid = ? AND account <> ? AND joined <= ?`, gid, account, asked - MEMBER_MS).map((r) => String(r.account));
  }

  /** Gültige Stimmen (nur von Mitgliedern, die noch dabei sind) und wie viele es braucht. */
  private count(r: Row): { votes: string[]; needed: number; voters: string[] } {
    const voters = this.voters(r.gid, r.account, r.t);
    const votes = this.rows(`SELECT account FROM code_stimmen WHERE ticket = ? ORDER BY t, rowid`, r.ticket)
      .map((v) => String(v.account))
      .filter((v) => voters.includes(v));
    return { votes, needed: codeVotes(voters.length), voters };
  }

  private isMember(gid: string, account: string) {
    return this.rows(`SELECT 1 FROM members WHERE gid = ? AND account = ?`, gid, account).length > 0;
  }

  // ---------- Das Gerät ohne Code ----------

  async request(rawName: unknown, rawCode: unknown, now = Date.now()): Promise<CodeTicket> {
    const name = String(rawName ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
    const code = String(rawCode ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!name || !code) throw new LeagueError(400, 'Bitte Kontoname und Code des Stammtischs eingeben.');
    // Vor den Prüfungen: Danach darf keine andere Anfrage mehr dazwischenkommen.
    const ticket = randomCode(24);
    const hashed = await ticketHash(ticket);
    this.purge(now);
    const found = this.rows(`SELECT g.id AS gid, a.id AS account, m.joined AS joined FROM groups g JOIN members m ON m.gid = g.id JOIN accounts a ON a.id = m.account WHERE g.code = ? AND a.name_lc = ?`, code, name)[0];
    if (!found) throw new LeagueError(404, 'Name und Stammtisch-Code passen nicht zusammen. Beides muss genau stimmen, frag im Zweifel ein Mitglied.');
    const [gid, account] = [String(found.gid), String(found.account)];
    if (this.voters(gid, account, now).length < 2 || Number(found.joined) > now - MEMBER_MS)
      throw new LeagueError(409, `Dieser Stammtisch kann noch keinen neuen Code freigeben. Dafür müssen du und mindestens zwei andere Mitglieder seit ${CODE_MEMBER_DAYS} Tagen dabei sein.`);
    const recent = this.requests(`account = ?`, account);
    if (recent.some((r) => r.state === DECLINED && r.ended > now - BLOCK_MS))
      throw new LeagueError(409, 'Für dieses Konto wurde ein neuer Code vor Kurzem abgelehnt, auf einem Gerät, das noch angemeldet ist. Eine neue Anfrage geht erst 30 Tage danach.');
    if (recent.filter((r) => r.t > now - LIFE_MS).length >= MAX_REQUESTS) throw new LeagueError(429, `Für dieses Konto gab es in den letzten 14 Tagen schon ${MAX_REQUESTS} Anfragen. Bitte versuch es später.`);
    const taken = recent.map((r) => r.number);
    let number = '';
    while (!number || taken.includes(number)) number = String(1000 + (crypto.getRandomValues(new Uint32Array(1))[0]! % 9000));
    this.sql.exec(`INSERT INTO code_anfragen (ticket, gid, account, number, state, t, ended) VALUES (?, ?, ?, ?, ${OPEN}, ?, 0)`, hashed, gid, account, number, now);
    await this.warn(account);
    return { ticket, number };
  }

  /** Benachrichtigung an die Geräte, auf denen das Konto noch angemeldet ist (soweit eingeschaltet). */
  private async warn(account: string) {
    const push = this.push;
    if (!push) return;
    const devices = this.rows(`SELECT push FROM invite_devices WHERE account = ?`, account).map((r) => String(r.push));
    await Promise.all(devices.map((id) => push.send(id, newCodeMessage(), WAIT_MS / 1000).catch(() => undefined)));
  }

  private async byTicket(ticket: unknown): Promise<Row | null> {
    return this.requests(`ticket = ?`, await ticketHash(ticket))[0] ?? null;
  }

  private statusOf(r: Row | null, now: number): CodeStatus {
    const none = { votes: 0, needed: 0, readyAt: 0, ready: false };
    if (!r) return { state: 'vorbei', ...none };
    if (r.state === DECLINED) return { state: 'abgelehnt', ...none };
    // Abgeholt, aber die Antwort kam vielleicht nie an: noch einmal anbieten.
    if (r.state === DONE && now - r.ended < AGAIN_MS) return { state: 'offen', ...none, ready: true };
    if (r.state !== OPEN || now - r.t >= LIFE_MS || !this.isMember(r.gid, r.account)) return { state: 'vorbei', ...none };
    const { votes, needed } = this.count(r);
    const readyAt = r.t + WAIT_MS;
    return { state: 'offen', votes: votes.length, needed, readyAt, ready: votes.length >= needed && now >= readyAt };
  }

  async status(ticket: unknown, now = Date.now()): Promise<CodeStatus> {
    return this.statusOf(await this.byTicket(ticket), now);
  }

  /**
   * Neuen Code abholen; der alte gilt ab dann nicht mehr. Der Code ergibt sich aus dem Abholschein, so liefert ein zweiter
   * Versuch nach einer verlorenen Antwort denselben, ohne dass er hier im Klartext steht.
   */
  async claim(ticket: unknown, now = Date.now()): Promise<{ id: string; name: string; secret: string }> {
    const secret = codeFrom(await sha256Hex('doppelkopf-neuer-code:' + String(ticket ?? '')), 16);
    const hashed = await this.secretHash(secret);
    const r = await this.byTicket(ticket);
    if (!r || !this.statusOf(r, now).ready) throw new LeagueError(409, 'Der neue Code ist noch nicht freigegeben.');
    if (r.state === OPEN) {
      this.sql.exec(`UPDATE accounts SET secret = ? WHERE id = ?`, hashed, r.account);
      for (const o of this.open(r.account, now)) this.end(o, o.ticket === r.ticket ? DONE : CLOSED, now);
      // Die alten Geräte sind damit abgemeldet und bekommen auch keine Einladungen mehr.
      this.sql.exec(`DELETE FROM invite_devices WHERE account = ?`, r.account);
    }
    const a = this.rows(`SELECT id, name FROM accounts WHERE id = ? AND secret = ?`, r.account, hashed)[0];
    if (!a) throw new LeagueError(409, 'Dieser Code gilt nicht mehr.');
    return { id: String(a.id), name: String(a.name), secret: this.format(secret) };
  }

  async withdraw(ticket: unknown, now = Date.now()): Promise<{ ok: true }> {
    const r = await this.byTicket(ticket);
    if (r?.state === OPEN) this.end(r, CLOSED, now);
    return { ok: true };
  }

  // ---------- Das Konto selbst ----------

  /** Offene Anfrage für das eigene Konto, für den Hinweis auf angemeldeten Geräten. */
  warning(account: string, now = Date.now()): CodeWarning | null {
    const r = this.open(account, now).at(-1);
    if (!r) return null;
    return { t: r.t, group: String(this.rows(`SELECT name FROM groups WHERE id = ?`, r.gid)[0]?.name ?? '') };
  }

  /** Von einem angemeldeten Gerät aus ablehnen: beendet alle offenen Anfragen. */
  decline(account: string, now = Date.now()): void {
    for (const r of this.open(account, now)) this.end(r, DECLINED, now);
  }

  // ---------- Die Mitglieder ----------

  /** Offene Anfrage für ein Mitglied, wie `me` sie sieht: die mit der eigenen Stimme, sonst die mit den meisten. */
  lost(me: string, gid: string, member: string, now = Date.now()): LostCode | null {
    const all = this.open(member, now)
      .filter((r) => r.gid === gid)
      .map((r) => this.count(r));
    if (!all.length) return null;
    const best = all.find((c) => c.votes.includes(me)) ?? all.reduce((a, b) => (b.votes.length > a.votes.length ? b : a));
    return { votes: best.votes, needed: best.needed, may: all.some((c) => c.voters.includes(me)) };
  }

  /** Fehlt bei einer Anfrage in dieser Gruppe noch die eigene Stimme? */
  waiting(me: string, gid: string, now = Date.now()): boolean {
    const members = new Set(this.requests(`gid = ? AND state = ${OPEN} AND t > ?`, gid, now - LIFE_MS).map((r) => r.account));
    return [...members].some((m) => {
      const l = this.lost(me, gid, m, now);
      return m !== me && !!l?.may && !l.votes.includes(me) && l.votes.length < l.needed;
    });
  }

  /** Zustimmen (mit Kennzahl) oder die Stimme zurücknehmen. Dass `me` Mitglied ist, prüft der Aufrufer. */
  vote(me: string, gid: string, member: string, yes: boolean, rawNumber: unknown, now = Date.now()): void {
    const open = this.open(member, now).filter((r) => r.gid === gid);
    if (!open.length) throw new LeagueError(404, 'Diese Anfrage gibt es nicht mehr.');
    const drop = () => open.forEach((r) => this.sql.exec(`DELETE FROM code_stimmen WHERE ticket = ? AND account = ?`, r.ticket, me));
    if (!yes) return drop();
    if (member === me) throw new LeagueError(400, 'Für dein eigenes Konto kannst du nicht zustimmen.');
    const r = open.find((x) => x.number === String(rawNumber ?? '').replace(/\D/g, ''));
    if (!r) throw new LeagueError(400, 'Diese Kennzahl stimmt nicht. Frag die Person selbst danach, am besten am Telefon.');
    if (!this.voters(gid, member, r.t).includes(me)) throw new LeagueError(403, `Zustimmen darf nur, wer bei der Anfrage schon ${CODE_MEMBER_DAYS} Tage dabei war.`);
    drop();
    this.sql.exec(`INSERT INTO code_stimmen (ticket, account, t) VALUES (?, ?, ?)`, r.ticket, me, now);
  }

  // ---------- Aufräumen ----------

  /** Konto gelöscht: Seine Anfragen und Stimmen sind schon weg (Spalte `account`), übrig sind die Stimmen anderer dafür. */
  forget(): void {
    this.dropLooseVotes();
  }

  drop(gid: string): void {
    this.sql.exec(`DELETE FROM code_anfragen WHERE gid = ?`, gid);
    this.dropLooseVotes();
  }

  /** Anfragen, für die man nicht angemeldet sein muss; `undefined`: gehört nicht hierher. */
  handle(op: string, body: Record<string, unknown>): Promise<unknown> | undefined {
    if (op === 'code-anfragen') return this.request(body.name, body.code);
    if (op === 'code-stand') return this.status(body.ticket);
    if (op === 'code-holen') return this.claim(body.ticket);
    if (op === 'code-zurueckziehen') return this.withdraw(body.ticket);
    return undefined;
  }
}
