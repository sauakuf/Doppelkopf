/**
 * Freunde und Einladungen an den Tisch (Teil des Durable Objects `RatingsStore`, Anfragen über /liga/<op>).
 *
 * Schutz vor Belästigung:
 * - Einladen darf nur, wer mit dem Empfänger befreundet ist (Anfrage und Zustimmung) oder in derselben Gruppe spielt.
 * - Eine Freundschaftsanfrage löst nie eine Benachrichtigung aus. Eine abgelehnte bleibt abgelehnt; der Absender erfährt
 *   das nicht und kann nicht noch einmal fragen. Wer jemanden entfernt, ist vor neuen Anfragen von dort sicher.
 * - Einladungen einer Person lassen sich stummschalten, auch bei Gruppenmitgliedern. Der Absender sieht dann nur, dass
 *   der andere keine Benachrichtigungen bekommt, genauso wie bei jemandem, der sie gar nicht eingeschaltet hat.
 * - Je Absender und Empfänger höchstens alle 3 Minuten eine Einladung und 10 am Tag, je Absender 40 am Tag.
 * - Der Absender schickt nur Tischcode, Weg und Spiel; Text und Link baut der Server.
 */
import { CARD_GAMES, type CardGame } from '../packages/web/src/net/protocol';
import { type PushNote, inviteMessage } from '../packages/web/src/net/push-texts';
import { LeagueError, type SqlLike, nameKey } from './shared';

/** So lange steht eine Einladung in der App. */
const INVITE_MS = 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
/** Mindestabstand zweier Einladungen an dieselbe Person. */
const PAIR_GAP_MS = 3 * 60_000;
const PAIR_PER_DAY = 10;
const SENDER_PER_DAY = 40;
/** Offene Anfragen je Absender und je Empfänger. */
const OPEN_REQUESTS = 30;
/** Geräte je Konto (das älteste fällt heraus). */
const DEVICES = 10;

/** Verbindung zu den Push-Benachrichtigungen (push.ts), damit dieser Teil ohne Cloudflare testbar bleibt. */
export interface InvitePush {
  /** Abo des Geräts anmelden und seine Nummer liefern (null: kein gültiges Abo). */
  register(sub: unknown): Promise<string | null>;
  /** Meldung an ein Gerät. `gone`: Das Abo gibt es nicht mehr. `ttlSec`: So lange stellt der Push-Dienst sie noch zu. */
  send(id: string, note: PushNote, ttlSec?: number): Promise<'sent' | 'gone' | 'failed'>;
}

export interface Friend {
  id: string;
  name: string;
  /** Befreundet, sonst nur aus einer gemeinsamen Gruppe. */
  friend: boolean;
  /** Bekommt Benachrichtigungen über meine Einladungen. */
  push: boolean;
  /** Ich möchte von dieser Person keine Einladungen. */
  muted: boolean;
}

export interface FriendsList {
  friends: Friend[];
  /** Anfragen an mich. */
  requests: { id: string; name: string }[];
  /** Meine Anfragen, noch ohne Zustimmung (abgelehnte sehen genauso aus). */
  waiting: { id: string; name: string }[];
}

export interface Invite {
  /** Wer einlädt. */
  from: string;
  name: string;
  code: string;
  way: 'server' | 'p2p';
  game: CardGame | null;
  t: number;
}

/** Zustand einer Anfrage: offen, abgelehnt, oder gesperrt (der Empfänger hat die Freundschaft beendet). */
const OPEN = 0;
const DECLINED = 1;
const BLOCKED = 2;

export class Friends {
  constructor(
    private sql: SqlLike,
    private push: InvitePush | null = null,
  ) {
    for (const q of [
      // Freundschaften stehen in beiden Richtungen drin.
      `CREATE TABLE IF NOT EXISTS friends (account TEXT NOT NULL, other TEXT NOT NULL, t INTEGER NOT NULL, PRIMARY KEY (account, other))`,
      `CREATE TABLE IF NOT EXISTS friend_requests (sender TEXT NOT NULL, target TEXT NOT NULL, state INTEGER NOT NULL, t INTEGER NOT NULL, PRIMARY KEY (sender, target))`,
      `CREATE INDEX IF NOT EXISTS friend_requests_target ON friend_requests (target, state)`,
      `CREATE TABLE IF NOT EXISTS invite_mutes (account TEXT NOT NULL, other TEXT NOT NULL, PRIMARY KEY (account, other))`,
      `CREATE TABLE IF NOT EXISTS invites (id INTEGER PRIMARY KEY AUTOINCREMENT, sender TEXT NOT NULL, target TEXT NOT NULL, code TEXT NOT NULL, way TEXT NOT NULL, game TEXT, t INTEGER NOT NULL, open INTEGER NOT NULL)`,
      `CREATE INDEX IF NOT EXISTS invites_target ON invites (target, open)`,
      `CREATE INDEX IF NOT EXISTS invites_sender ON invites (sender, t)`,
      // Ein Gerät gehört immer nur zu einem Konto.
      `CREATE TABLE IF NOT EXISTS invite_devices (push TEXT PRIMARY KEY, account TEXT NOT NULL, t INTEGER NOT NULL)`,
      `CREATE INDEX IF NOT EXISTS invite_devices_account ON invite_devices (account)`,
    ])
      sql.exec(q);
  }

  private rows(q: string, ...b: unknown[]) {
    return this.sql.exec(q, ...b).toArray();
  }
  private count(q: string, ...b: unknown[]) {
    return Number(this.rows(q, ...b)[0]?.n ?? 0);
  }

  // ---------- Freunde ----------

  list(me: string): FriendsList {
    const people = (q: string, ...b: unknown[]) => this.rows(q, ...b).map((r) => ({ id: String(r.id), name: String(r.name) }));
    const friends = this.rows(
      `SELECT a.id AS id, a.name AS name,
         EXISTS (SELECT 1 FROM friends f WHERE f.account = ?1 AND f.other = a.id) AS friend,
         EXISTS (SELECT 1 FROM invite_devices d WHERE d.account = a.id) AND NOT EXISTS (SELECT 1 FROM invite_mutes m WHERE m.account = a.id AND m.other = ?1) AS push,
         EXISTS (SELECT 1 FROM invite_mutes m WHERE m.account = ?1 AND m.other = a.id) AS muted
       FROM accounts a
       WHERE a.id <> ?1 AND a.id IN (SELECT other FROM friends WHERE account = ?1 UNION SELECT o.account FROM members m JOIN members o ON o.gid = m.gid WHERE m.account = ?1)
       ORDER BY a.name_lc`,
      me,
    ).map((r) => ({ id: String(r.id), name: String(r.name), friend: !!r.friend, push: !!r.push, muted: !!r.muted }));
    return {
      friends,
      requests: people(`SELECT a.id AS id, a.name AS name FROM friend_requests r JOIN accounts a ON a.id = r.sender WHERE r.target = ? AND r.state = ${OPEN} ORDER BY r.t`, me),
      waiting: people(`SELECT a.id AS id, a.name AS name FROM friend_requests r JOIN accounts a ON a.id = r.target WHERE r.sender = ? AND r.state <> ${BLOCKED} ORDER BY r.t`, me),
    };
  }

  private areFriends(a: string, b: string) {
    return this.rows(`SELECT 1 FROM friends WHERE account = ? AND other = ?`, a, b).length > 0;
  }

  /** Befreundet oder in derselben Gruppe. */
  mayInvite(from: string, to: string) {
    return this.areFriends(from, to) || this.rows(`SELECT 1 FROM members a JOIN members b ON b.gid = a.gid WHERE a.account = ? AND b.account = ? LIMIT 1`, from, to).length > 0;
  }

  private befriend(a: string, b: string, now: number) {
    for (const [x, y] of [[a, b], [b, a]] as const) {
      this.sql.exec(`INSERT OR IGNORE INTO friends (account, other, t) VALUES (?, ?, ?)`, x, y, now);
      this.sql.exec(`DELETE FROM friend_requests WHERE sender = ? AND target = ?`, x, y);
    }
  }

  /** Freundschaft anfragen, mit dem genauen Kontonamen. Hat der andere schon gefragt, seid ihr gleich befreundet. */
  request(me: string, rawName: unknown, now = Date.now()): FriendsList {
    const name = nameKey(rawName);
    if (!name) throw new LeagueError(400, 'Bitte einen Namen eingeben.');
    const other = this.rows(`SELECT id, name FROM accounts WHERE name_lc = ?`, name)[0];
    if (!other) throw new LeagueError(404, 'Ein Spielerkonto mit diesem Namen gibt es nicht. Vielleicht hat die Person noch keins, oder der Name ist anders geschrieben.');
    const id = String(other.id);
    if (id === me) throw new LeagueError(400, 'Das bist du selbst.');
    if (this.areFriends(me, id)) throw new LeagueError(409, `Du bist mit ${other.name} schon befreundet.`);
    if (this.rows(`SELECT 1 FROM friend_requests WHERE sender = ? AND target = ? AND state = ${OPEN}`, id, me).length) {
      this.befriend(me, id, now);
      return this.list(me);
    }
    const mine = this.rows(`SELECT state FROM friend_requests WHERE sender = ? AND target = ?`, me, id)[0];
    if (mine) {
      // Gesperrt sieht für den Absender aus wie „wartet noch“.
      if (Number(mine.state) === BLOCKED) this.sql.exec(`UPDATE friend_requests SET state = ${DECLINED} WHERE sender = ? AND target = ?`, me, id);
      return this.list(me);
    }
    if (this.count(`SELECT COUNT(*) AS n FROM friend_requests WHERE sender = ? AND state <> ${BLOCKED}`, me) >= OPEN_REQUESTS)
      throw new LeagueError(429, 'Du hast schon viele offene Anfragen. Nimm zuerst eine zurück.');
    if (this.count(`SELECT COUNT(*) AS n FROM friend_requests WHERE target = ? AND state = ${OPEN}`, id) >= OPEN_REQUESTS)
      throw new LeagueError(429, `${other.name} hat gerade zu viele offene Anfragen.`);
    // Wer selbst fragt, hebt die eigene frühere Ablehnung auf.
    this.sql.exec(`DELETE FROM friend_requests WHERE sender = ? AND target = ?`, id, me);
    this.sql.exec(`INSERT INTO friend_requests (sender, target, state, t) VALUES (?, ?, ${OPEN}, ?)`, me, id, now);
    return this.list(me);
  }

  /** Anfrage annehmen oder ablehnen. */
  answer(me: string, other: string, yes: boolean, now = Date.now()): FriendsList {
    if (!this.rows(`SELECT 1 FROM friend_requests WHERE sender = ? AND target = ? AND state = ${OPEN}`, other, me).length) throw new LeagueError(404, 'Diese Anfrage gibt es nicht mehr.');
    if (yes) this.befriend(me, other, now);
    else this.sql.exec(`UPDATE friend_requests SET state = ${DECLINED} WHERE sender = ? AND target = ?`, other, me);
    return this.list(me);
  }

  /** Freundschaft beenden oder eigene Anfrage zurücknehmen. */
  remove(me: string, other: string, now = Date.now()): FriendsList {
    if (this.areFriends(me, other)) {
      for (const [x, y] of [[me, other], [other, me]] as const) this.sql.exec(`DELETE FROM friends WHERE account = ? AND other = ?`, x, y);
      this.sql.exec(`INSERT OR REPLACE INTO friend_requests (sender, target, state, t) VALUES (?, ?, ${BLOCKED}, ?)`, other, me, now);
      this.sql.exec(`UPDATE invites SET open = 0 WHERE sender = ? AND target = ?`, other, me);
    } else {
      // Eine abgelehnte Anfrage bleibt gesperrt, sonst ließe sich durch Zurücknehmen beliebig oft fragen.
      this.sql.exec(`UPDATE friend_requests SET state = ${BLOCKED} WHERE sender = ? AND target = ? AND state = ${DECLINED}`, me, other);
      this.sql.exec(`DELETE FROM friend_requests WHERE sender = ? AND target = ? AND state = ${OPEN}`, me, other);
    }
    return this.list(me);
  }

  /** Einladungen dieser Person nicht mehr bekommen (oder wieder). */
  mute(me: string, other: string, on: boolean): FriendsList {
    if (on) {
      if (!this.mayInvite(me, other)) throw new LeagueError(404, 'Diese Person ist nicht in deiner Liste.');
      this.sql.exec(`INSERT OR IGNORE INTO invite_mutes (account, other) VALUES (?, ?)`, me, other);
      this.sql.exec(`UPDATE invites SET open = 0 WHERE sender = ? AND target = ?`, other, me);
    } else this.sql.exec(`DELETE FROM invite_mutes WHERE account = ? AND other = ?`, me, other);
    return this.list(me);
  }

  /** Konto gelöscht: auch bei den anderen austragen (die eigenen Einträge löscht `League.deleteAccount`). */
  forget(id: string): void {
    for (const t of ['friends', 'invite_mutes']) this.sql.exec(`DELETE FROM ${t} WHERE other = ?`, id);
    for (const t of ['friend_requests', 'invites']) this.sql.exec(`DELETE FROM ${t} WHERE sender = ?1 OR target = ?1`, id);
  }

  // ---------- Geräte ----------

  /**
   * Dieses Gerät bekommt Einladungen für das Konto. Verlangt das vollständige Push-Abo und nicht nur seine Nummer:
   * Die Nummer kennt auch der Gastgeber eines Tisches, das Abo nur das Gerät selbst.
   */
  async addDevice(me: string, sub: unknown, now = Date.now()): Promise<{ ok: boolean }> {
    const id = (await this.push?.register(sub)) ?? null;
    if (!id) return { ok: false };
    this.sql.exec(`INSERT OR REPLACE INTO invite_devices (push, account, t) VALUES (?, ?, ?)`, id, me, now);
    this.sql.exec(`DELETE FROM invite_devices WHERE account = ?1 AND push NOT IN (SELECT push FROM invite_devices WHERE account = ?1 ORDER BY t DESC LIMIT ${DEVICES})`, me);
    return { ok: true };
  }

  /** Gerät abmelden (Konto auf dem Gerät abgemeldet oder Benachrichtigungen ausgeschaltet). */
  async removeDevice(me: string, sub: unknown): Promise<{ ok: boolean }> {
    const id = (await this.push?.register(sub)) ?? null;
    if (id) this.sql.exec(`DELETE FROM invite_devices WHERE push = ? AND account = ?`, id, me);
    return { ok: true };
  }

  // ---------- Einladungen ----------

  /** Lädt an einen Tisch ein. `push`: Mindestens ein Gerät hat die Benachrichtigung bekommen. */
  async invite(me: { id: string; name: string }, to: string, table: Record<string, unknown>, now = Date.now()): Promise<{ push: boolean }> {
    const code = typeof table.code === 'string' && /^[A-Z0-9]{6}$/.test(table.code) ? table.code : null;
    const way = table.way === 'p2p' || table.way === 'server' ? table.way : null;
    const game = typeof table.game === 'string' && Object.hasOwn(CARD_GAMES, table.game) ? (table.game as CardGame) : null;
    if (!code || !way) throw new LeagueError(400, 'Zu diesem Tisch kann man nicht einladen.');
    if (!this.mayInvite(me.id, to)) throw new LeagueError(403, 'Einladen kannst du nur Freunde und Mitglieder deiner Gruppen.');
    this.sql.exec(`DELETE FROM invites WHERE t < ?`, now - DAY_MS);
    if (this.count(`SELECT COUNT(*) AS n FROM invites WHERE sender = ? AND target = ? AND t > ?`, me.id, to, now - PAIR_GAP_MS))
      throw new LeagueError(429, 'Gerade erst eingeladen. Noch einmal geht es nach drei Minuten.');
    if (this.count(`SELECT COUNT(*) AS n FROM invites WHERE sender = ? AND target = ?`, me.id, to) >= PAIR_PER_DAY || this.count(`SELECT COUNT(*) AS n FROM invites WHERE sender = ?`, me.id) >= SENDER_PER_DAY)
      throw new LeagueError(429, 'Für heute sind das genug Einladungen.');
    const muted = this.rows(`SELECT 1 FROM invite_mutes WHERE account = ? AND other = ?`, to, me.id).length > 0;
    // Nur die neueste Einladung einer Person ist offen.
    this.sql.exec(`UPDATE invites SET open = 0 WHERE sender = ? AND target = ?`, me.id, to);
    this.sql.exec(`INSERT INTO invites (sender, target, code, way, game, t, open) VALUES (?, ?, ?, ?, ?, ?, ?)`, me.id, to, code, way, game, now, muted ? 0 : 1);
    if (muted || !this.push) return { push: false };
    const push = this.push;
    const note = inviteMessage(me.name, { code, way, game });
    const devices = this.rows(`SELECT push FROM invite_devices WHERE account = ?`, to).map((r) => String(r.push));
    const results = await Promise.all(
      devices.map(async (id) => {
        const r = await push.send(id, note).catch(() => 'failed' as const);
        if (r === 'gone') this.sql.exec(`DELETE FROM invite_devices WHERE push = ?`, id);
        return r;
      }),
    );
    return { push: results.includes('sent') };
  }

  /** Offene Einladungen an mich und die Zahl der Freundschaftsanfragen. */
  invites(me: string, now = Date.now()): { invites: Invite[]; requests: number } {
    const invites = this.rows(
      `SELECT i.sender AS sender, a.name AS name, i.code AS code, i.way AS way, i.game AS game, i.t AS t FROM invites i JOIN accounts a ON a.id = i.sender WHERE i.target = ? AND i.open = 1 AND i.t > ? ORDER BY i.t DESC`,
      me,
      now - INVITE_MS,
    ).map((r) => ({ from: String(r.sender), name: String(r.name), code: String(r.code), way: r.way === 'p2p' ? ('p2p' as const) : ('server' as const), game: r.game ? (String(r.game) as CardGame) : null, t: Number(r.t) }));
    return { invites, requests: this.count(`SELECT COUNT(*) AS n FROM friend_requests WHERE target = ? AND state = ${OPEN}`, me) };
  }

  /** Einladungen zu diesem Tisch sind erledigt (angenommen oder weggetippt). */
  close(me: string, code: unknown) {
    this.sql.exec(`UPDATE invites SET open = 0 WHERE target = ? AND code = ?`, me, String(code ?? ''));
    return this.invites(me);
  }

  /** Anfragen unter /liga/; undefined, wenn die Anfrage nicht hierher gehört. */
  handle(op: string, me: { id: string; name: string }, body: Record<string, unknown>): unknown {
    const other = String(body.id ?? '');
    switch (op) {
      case 'freunde':
        return this.list(me.id);
      case 'freund-anfragen':
        return this.request(me.id, body.name);
      case 'freund-antwort':
        return this.answer(me.id, other, body.yes === true);
      case 'freund-entfernen':
        return this.remove(me.id, other);
      case 'freund-stumm':
        return this.mute(me.id, other, body.on === true);
      case 'geraet':
        return this.addDevice(me.id, body.sub);
      case 'geraet-weg':
        return this.removeDevice(me.id, body.sub);
      case 'einladen':
        return this.invite(me, other, body);
      case 'einladungen':
        return this.invites(me.id);
      case 'einladung-weg':
        return this.close(me.id, body.code);
      default:
        return undefined;
    }
  }
}
