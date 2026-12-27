/**
 * Spielerkonten, Spielgruppen, Saisons und Ranglisten auf dem Server (Durable Object `RatingsStore`,
 * eine Instanz „global“, SQLite). Gewertet werden nur beendete Spiele an Server-Tischen, denn nur dort
 * rechnet der Server das Ergebnis selbst. Die Formel steckt in `ratingChange` (packages/engine/src/rating.ts).
 *
 * Konten: ohne Passwort. Wer ein Konto anlegt, bekommt einen geheimen Anmeldecode (16 Zeichen). Er liegt auf
 * dem Gerät und meldet auf weiteren Geräten an (Code eintippen oder Link mit ?konto=…). Der Server speichert
 * nur seinen SHA-256-Wert. Ist der Code verloren, gibt der Stammtisch einen neuen frei (neuer-code.ts).
 *
 * Wertungen („scope“):
 * - `global`: jedes Konto, dazu die Computer je Stärke; wird nie zurückgesetzt.
 * - `g:<Gruppe>`: Dauerwertung einer Gruppe; wird nie zurückgesetzt.
 * - `s:<Gruppe>:<Saison>`: Saisonwertung einer Gruppe; jede Saison startet bei 120.
 * Eine Gruppe wertet ein Spiel, wenn mindestens 4 Menschen am Tisch saßen und alle davon Mitglieder sind
 * (keine Gäste, keine Computer). Startwerte legt, wem die Gruppe gehört (mitglieder.ts), je Mitglied fest, solange das
 * Mitglied in der laufenden Saison noch nicht gespielt hat; sie gelten für Saison und Dauerwertung, wo das
 * Mitglied noch keinen Wert hat. Eine Saison endet, wenn 4 Mitglieder dafür stimmen; danach starten alle bei 120.
 *
 * Blatt des Tages (`daily`): je Konto und Tag ein Ergebnis, das erste zählt. Der Server spielt die Züge mit den
 * Karten des Tages nach und rechnet selbst ab. Ob die Computer wirklich so gespielt hätten, prüft er nicht (zu teuer).
 * Jedes andere Spiel hat eine eigene Liste (`daily_skat`, `daily_schafkopf`, `daily_stiche`), siehe `DAILY_OTHERS`.
 */
import { RATING_START, type Ratings, rateTable } from '@doppelkopf/engine';
import { type DailyBoard, type RankedBoard, dailyDay, daysBefore, replayDaily } from '../packages/web/src/daily';
import { dailySchafkopfTie, replayDailySchafkopf } from '../packages/web/src/games/schafkopf/daily-schafkopf';
import { dailySkatTie, replayDailySkat } from '../packages/web/src/games/skat/daily-skat';
import { dailyStTie, replayDailySt } from '../packages/web/src/games/stiche/daily-stiche';
import type { FinishedGame } from '../packages/web/src/net/secret-table';
import { sha256Hex } from '../packages/web/src/sha256';
import { Erfolge } from './erfolge';
import { Friends, type InvitePush } from './friends';
import { Mitglieder } from './mitglieder';
import { NeuerCode } from './neuer-code';
import { SavedHands } from './saved-hands';
import { Profiles } from './profiles';
import { Settings } from './settings';
import { CORS, LeagueError, type SqlLike, randomCode } from './shared';
import { Tables } from './stammtisch';
import { Turniere } from './turnier';
import { CLOSED_TEXT } from '../packages/web/src/net/stammtisch';

export { LeagueError };

/** So viele Stimmen beenden eine Saison. */
const SEASON_VOTES = 4;
/** So viele Mitglieder müssen mindestens am Tisch sitzen, damit eine Gruppe wertet. */
const GROUP_MIN_PLAYERS = 4;
/** Beim Skat genügen drei Mitglieder (es sitzen nur drei am Tisch). */
const GROUP_MIN_PLAYERS_SKAT = 3;
/** Skat wird getrennt gewertet: eigene Wertungen mit diesem Vorsatz (z. B. `skat:global`). */
const prefixOf = (game: unknown) => (game === 'skat' ? 'skat:' : '');
const HISTORY_LIMIT = 500;
/** So viele Züge hat ein Spiel höchstens (48 Karten, Vorbehalte, Ansagen; großzügig). */
const DAILY_ACTIONS_MAX = 120;

interface DailyOther {
  table: string;
  /** So viele Züge hat ein Spiel höchstens (großzügig). */
  max: number;
  /** Züge nachspielen und abrechnen. `tie` ordnet gleiche Punkte, höher ist besser. */
  score: (day: string, actions: never[]) => { points: number; tie: number; score: { points: number } };
}
const daily = <S extends { points: number }, A>(table: string, max: number, replay: (day: string, actions: A[]) => S, tie: (s: S) => number): DailyOther => ({
  table,
  max,
  score: (day, actions) => {
    const score = replay(day, actions);
    return { points: score.points, tie: tie(score), score };
  },
});
/** Blatt des Tages der Spiele neben Doppelkopf, nach dem Spiel in der Anfrage. */
const DAILY_OTHERS = new Map<unknown, DailyOther>([
  // 30 Karten, dazu das Reizen durch alle Werte mit Ja und Passe.
  ['skat', daily('daily_skat', 250, replayDailySkat, dailySkatTie)],
  ['schafkopf', daily('daily_schafkopf', 60, replayDailySchafkopf, dailySchafkopfTie)],
  ['stiche', daily('daily_stiche', 60, replayDailySt, dailyStTie)],
]);
/** Alle Tabellen mit Ergebnissen vom Blatt des Tages. */
const DAILY_TABLES = ['daily', ...[...DAILY_OTHERS.values()].map((d) => d.table)];
/** So viele Zeilen zeigt die Tagesliste höchstens. */
const DAILY_ROWS = 500;
/** Anmeldecode in Vierergruppen; Eingaben werden großgeschrieben und von Leerzeichen/Strichen befreit. */
const normalizeSecret = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
const formatSecret = (s: string) => normalizeSecret(s).replace(/(.{4})(?=.)/g, '$1-');

const hash = (secret: string) => sha256Hex('doppelkopf-konto:' + normalizeSecret(secret));

function cleanName(raw: unknown, what = 'Name'): string {
  const name = String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20);
  if (!name) throw new LeagueError(400, `Bitte einen ${what} eingeben.`);
  return name;
}

const BOT = 'bot:';
const botName = (who: string) => `Computer (${who.slice(BOT.length)})`;

export interface Member {
  id: string;
  name: string;
  /** Startwert für Saison und Dauerwertung, solange noch nicht gespielt (null = 120). */
  start: number | null;
  /** Spiele in der laufenden Saison. */
  games: number;
}

export interface GroupInfo {
  id: string;
  name: string;
  code: string;
  season: number;
  /** Wem sie gehört; leer: allen Mitgliedern gemeinsam. */
  owner: string;
  members: Member[];
  /** Wer für das Ende der laufenden Saison gestimmt hat (Konto-IDs). */
  votes: string[];
}

export interface Standing {
  id: string;
  name: string;
  rating: number;
  games: number;
  computer?: boolean;
}

export interface Leaderboard {
  scope: string;
  players: Standing[];
  /** Verlauf je Konto (global nur der eigene). */
  history: Record<string, { t: string; r: number }[]>;
  /** Bei Gruppen: laufende Saison. */
  season?: number;
}

export class League {
  /** Feste Tische der Gruppen (Stammtische). */
  readonly tables: Tables;
  readonly mitglieder: Mitglieder;
  readonly turniere: Turniere;
  readonly friends: Friends;
  readonly neuerCode: NeuerCode;
  private hands: SavedHands;
  private erfolge: Erfolge;
  private settings: Settings;
  private profiles: Profiles;

  constructor(
    private sql: SqlLike,
    push: InvitePush | null = null,
    /** Löscht, was außerhalb dieser Datenbank an einem Konto hängt (Meldungen, feedback.ts). */
    private forgetElsewhere: (account: string) => Promise<void> = async () => undefined,
  ) {
    this.hands = new SavedHands(sql, (status, message) => new LeagueError(status, message));
    this.tables = new Tables(sql, this);
    this.mitglieder = new Mitglieder(sql, this);
    this.turniere = new Turniere(sql, {
      find: (secret) => this.find(secret),
      ratings: (game, ids) => new Map([...this.scores(`${prefixOf(game)}global`, ids)].map(([id, s]) => [id, s.rating])),
    });
    this.erfolge = new Erfolge(sql, DAILY_TABLES);
    this.settings = new Settings(sql);
    for (const q of [
      `CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, name TEXT NOT NULL, name_lc TEXT NOT NULL UNIQUE, secret TEXT NOT NULL UNIQUE, created INTEGER NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS groups (id TEXT PRIMARY KEY, name TEXT NOT NULL, code TEXT NOT NULL UNIQUE, owner TEXT NOT NULL, season INTEGER NOT NULL, created INTEGER NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS members (gid TEXT NOT NULL, account TEXT NOT NULL, start REAL, joined INTEGER NOT NULL, PRIMARY KEY (gid, account))`,
      `CREATE TABLE IF NOT EXISTS votes (gid TEXT NOT NULL, season INTEGER NOT NULL, account TEXT NOT NULL, PRIMARY KEY (gid, season, account))`,
      `CREATE TABLE IF NOT EXISTS seasons (gid TEXT NOT NULL, season INTEGER NOT NULL, started INTEGER NOT NULL, ended INTEGER, PRIMARY KEY (gid, season))`,
      `CREATE TABLE IF NOT EXISTS score (scope TEXT NOT NULL, who TEXT NOT NULL, rating REAL NOT NULL, games INTEGER NOT NULL, PRIMARY KEY (scope, who))`,
      `CREATE TABLE IF NOT EXISTS hist (id INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL, who TEXT NOT NULL, t INTEGER NOT NULL, r REAL NOT NULL)`,
      `CREATE INDEX IF NOT EXISTS hist_who ON hist (scope, who, id)`,
      `CREATE TABLE IF NOT EXISTS daily (day TEXT NOT NULL, account TEXT NOT NULL, points REAL NOT NULL, eyes INTEGER NOT NULL, party TEXT NOT NULL, kind TEXT NOT NULL, t INTEGER NOT NULL, PRIMARY KEY (day, account))`,
      // `tie` ordnet gleiche Punkte, `score` ist das ganze Ergebnis als JSON.
      ...[...DAILY_OTHERS.values()].map(({ table }) => `CREATE TABLE IF NOT EXISTS ${table} (day TEXT NOT NULL, account TEXT NOT NULL, points REAL NOT NULL, tie REAL NOT NULL, score TEXT NOT NULL, t INTEGER NOT NULL, PRIMARY KEY (day, account))`),
    ])
      sql.exec(q);
    this.friends = new Friends(sql, push);
    this.neuerCode = new NeuerCode(sql, hash, formatSecret, push);
    this.profiles = new Profiles(sql, this.friends, this.erfolge, (id) => {
      const rating = (game?: string) => this.scores(`${prefixOf(game)}global`, [id]).get(id)?.rating;
      return { doppelkopf: rating(), skat: rating('skat') };
    });
  }

  private rows(q: string, ...b: unknown[]) {
    return this.sql.exec(q, ...b).toArray();
  }

  // ---------- Konten ----------

  async createAccount(rawName: unknown, now = Date.now()): Promise<{ id: string; name: string; secret: string }> {
    const name = cleanName(rawName);
    if (this.rows(`SELECT 1 FROM accounts WHERE name_lc = ?`, name.toLowerCase()).length) throw new LeagueError(409, `Den Namen „${name}“ gibt es schon.`);
    const secret = randomCode(16);
    const id = randomCode(10);
    this.sql.exec(`INSERT INTO accounts (id, name, name_lc, secret, created) VALUES (?, ?, ?, ?, ?)`, id, name, name.toLowerCase(), await hash(secret), now);
    return { id, name, secret: formatSecret(secret) };
  }

  /** Konto zum Anmeldecode, sonst null. */
  async find(secret: unknown): Promise<{ id: string; name: string } | null> {
    if (typeof secret !== 'string' || normalizeSecret(secret).length < 8) return null;
    const r = this.rows(`SELECT id, name FROM accounts WHERE secret = ?`, await hash(secret))[0];
    return r ? { id: String(r.id), name: String(r.name) } : null;
  }

  async auth(secret: unknown): Promise<{ id: string; name: string }> {
    const a = await this.find(secret);
    if (!a) throw new LeagueError(401, 'Diesen Anmeldecode kennt der Server nicht. Vielleicht gilt inzwischen ein neuer.');
    return a;
  }

  rename(id: string, rawName: unknown) {
    const name = cleanName(rawName);
    const other = this.rows(`SELECT id FROM accounts WHERE name_lc = ?`, name.toLowerCase())[0];
    if (other && other.id !== id) throw new LeagueError(409, `Den Namen „${name}“ gibt es schon.`);
    this.sql.exec(`UPDATE accounts SET name = ?, name_lc = ? WHERE id = ?`, name, name.toLowerCase(), id);
    return { id, name };
  }

  /**
   * Konto mit allem löschen, was daran hängt. Jede Tabelle mit einer Spalte `account` wird von selbst geleert, also auch
   * künftige; andere Spalten mit Konto-Nummern stehen einzeln hier oder in friends.ts, stammtisch.ts und turnier.ts.
   * Gruppen gehen an das Mitglied über, das am längsten dabei ist; ohne weitere Mitglieder verschwinden sie ganz.
   */
  deleteAccount(id: string): void {
    const groups = this.rows(`SELECT id, owner FROM groups WHERE owner = ?1 OR id IN (SELECT gid FROM members WHERE account = ?1)`, id);
    for (const r of this.rows(`SELECT name, sql FROM sqlite_master WHERE type = 'table'`)) if (/[(,]\s*account\s/i.test(String(r.sql))) this.sql.exec(`DELETE FROM "${String(r.name)}" WHERE account = ?`, id);
    this.friends.forget(id);
    this.tables.forget(id);
    this.mitglieder.forget(id);
    this.neuerCode.forget();
    this.turniere.forget(id);
    for (const g of groups) {
      const next = this.rows(`SELECT account FROM members WHERE gid = ? ORDER BY joined, rowid LIMIT 1`, g.id)[0];
      if (!next) this.deleteGroup(String(g.id));
      else if (g.owner === id) this.sql.exec(`UPDATE groups SET owner = ? WHERE id = ?`, next.account, g.id);
      if (next) this.mitglieder.settle(String(g.id));
    }
    for (const t of ['score', 'hist']) this.sql.exec(`DELETE FROM ${t} WHERE who = ?`, id);
    this.sql.exec(`DELETE FROM accounts WHERE id = ?`, id);
  }

  private deleteGroup(gid: string) {
    this.tables.drop(gid);
    this.mitglieder.drop(gid);
    this.neuerCode.drop(gid);
    for (const t of ['score', 'hist'])
      for (const pre of ['', prefixOf('skat')]) {
        this.sql.exec(`DELETE FROM ${t} WHERE scope = ?`, `${pre}g:${gid}`);
        this.sql.exec(`DELETE FROM ${t} WHERE scope LIKE ?`, `${pre}s:${gid}:%`);
      }
    for (const t of ['members', 'votes', 'seasons']) this.sql.exec(`DELETE FROM ${t} WHERE gid = ?`, gid);
    this.sql.exec(`DELETE FROM groups WHERE id = ?`, gid);
  }

  /** Name der Konten (für Anzeigen). */
  private names(ids: readonly string[]): Map<string, string> {
    const m = new Map<string, string>();
    if (!ids.length) return m;
    for (const r of this.rows(`SELECT id, name FROM accounts WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids)) m.set(String(r.id), String(r.name));
    return m;
  }

  // ---------- Gruppen und Saisons ----------

  createGroup(owner: string, rawName: unknown, now = Date.now()): GroupInfo {
    const name = cleanName(rawName, 'Gruppennamen');
    const id = randomCode(10);
    let code = randomCode(6);
    while (this.rows(`SELECT 1 FROM groups WHERE code = ?`, code).length) code = randomCode(6);
    this.sql.exec(`INSERT INTO groups (id, name, code, owner, season, created) VALUES (?, ?, ?, ?, 1, ?)`, id, name, code, owner, now);
    this.sql.exec(`INSERT INTO seasons (gid, season, started) VALUES (?, 1, ?)`, id, now);
    this.sql.exec(`INSERT INTO members (gid, account, start, joined) VALUES (?, ?, NULL, ?)`, id, owner, now);
    return this.group(id)!;
  }

  joinGroup(account: string, rawCode: unknown, now = Date.now()): GroupInfo {
    const code = String(rawCode ?? '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    const g = this.rows(`SELECT id FROM groups WHERE code = ?`, code)[0];
    if (!g) throw new LeagueError(404, 'Unter diesem Code gibt es keine Gruppe.');
    const member = this.rows(`SELECT 1 FROM members WHERE gid = ? AND account = ?`, g.id, account).length > 0;
    if (!member && this.mitglieder.isBarred(String(g.id), account)) throw new LeagueError(403, 'Du wurdest hier per Abstimmung entfernt. Beitreten kannst du erst wieder, wenn dich ein Mitglied zulässt.');
    if (!member && this.tables.isClosed(String(g.id))) throw new LeagueError(403, CLOSED_TEXT);
    this.sql.exec(`INSERT OR IGNORE INTO members (gid, account, start, joined) VALUES (?, ?, NULL, ?)`, g.id, account, now);
    return this.group(String(g.id))!;
  }

  /** Umbenennen darf jedes Mitglied: Der Stammtisch gehört allen. Code, Mitglieder und Wertungen bleiben. */
  renameGroup(account: string, gid: string, rawName: unknown): GroupInfo {
    this.mustMember(account, gid);
    this.sql.exec(`UPDATE groups SET name = ? WHERE id = ?`, cleanName(rawName, 'Gruppennamen'), gid);
    return this.group(gid)!;
  }

  leaveGroup(account: string, gid: string) {
    this.mitglieder.leave(account, gid);
  }

  group(gid: string): GroupInfo | null {
    const g = this.rows(`SELECT id, name, code, owner, season FROM groups WHERE id = ?`, gid)[0];
    if (!g) return null;
    const season = Number(g.season);
    const scope = `s:${gid}:${season}`;
    const members = this.rows(
      `SELECT m.account AS id, a.name AS name, m.start AS start, COALESCE(s.games, 0) AS games FROM members m JOIN accounts a ON a.id = m.account
       LEFT JOIN score s ON s.scope = ? AND s.who = m.account WHERE m.gid = ? ORDER BY m.joined`,
      scope,
      gid,
    ).map((r) => ({ id: String(r.id), name: String(r.name), start: r.start === null || r.start === undefined ? null : Number(r.start), games: Number(r.games) }));
    const votes = this.rows(`SELECT account FROM votes WHERE gid = ? AND season = ?`, gid, season).map((r) => String(r.account));
    return { id: String(g.id), name: String(g.name), code: String(g.code), owner: String(g.owner), season, members, votes };
  }

  groupsOf(account: string): GroupInfo[] {
    return this.rows(`SELECT gid FROM members WHERE account = ? ORDER BY joined`, account).map((r) => this.group(String(r.gid))!);
  }

  mustMember(account: string, gid: string): GroupInfo {
    const g = this.group(gid);
    if (!g || !g.members.some((m) => m.id === account)) throw new LeagueError(403, 'Du bist nicht in dieser Gruppe.');
    return g;
  }

  /** Startwert eines Mitglieds festlegen (nur wem die Gruppe gehört, sonst jedes Mitglied; null = 120). */
  setStart(account: string, gid: string, member: string, raw: unknown): GroupInfo {
    const g = this.mustMember(account, gid);
    if (g.owner && g.owner !== account) throw new LeagueError(403, 'Startwerte legt fest, wem die Gruppe gehört.');
    const m = g.members.find((x) => x.id === member);
    if (!m) throw new LeagueError(404, 'Dieses Mitglied gibt es in der Gruppe nicht.');
    if (m.games > 0) throw new LeagueError(409, `${m.name} hat in dieser Saison schon gespielt.`);
    const start = raw === null || raw === '' || raw === undefined ? null : Number(raw);
    if (start !== null && (!Number.isFinite(start) || start < 0 || start > 1000)) throw new LeagueError(400, 'Startwert zwischen 0 und 1000, bitte.');
    this.sql.exec(`UPDATE members SET start = ? WHERE gid = ? AND account = ?`, start === null ? null : Math.round(start * 10) / 10, gid, member);
    return this.group(gid)!;
  }

  /** Für oder gegen das Saisonende stimmen. Bei 4 Stimmen beginnt die nächste Saison (alle bei 120). */
  voteSeasonEnd(account: string, gid: string, yes: boolean, now = Date.now()): GroupInfo {
    const g = this.mustMember(account, gid);
    if (yes) this.sql.exec(`INSERT OR IGNORE INTO votes (gid, season, account) VALUES (?, ?, ?)`, gid, g.season, account);
    else this.sql.exec(`DELETE FROM votes WHERE gid = ? AND season = ? AND account = ?`, gid, g.season, account);
    const n = Number(this.rows(`SELECT COUNT(*) AS n FROM votes WHERE gid = ? AND season = ?`, gid, g.season)[0]?.n ?? 0);
    if (n >= SEASON_VOTES) {
      this.sql.exec(`UPDATE seasons SET ended = ? WHERE gid = ? AND season = ?`, now, gid, g.season);
      this.sql.exec(`UPDATE groups SET season = ? WHERE id = ?`, g.season + 1, gid);
      this.sql.exec(`INSERT INTO seasons (gid, season, started) VALUES (?, ?, ?)`, gid, g.season + 1, now);
      this.sql.exec(`UPDATE members SET start = NULL WHERE gid = ?`, gid);
    }
    return this.group(gid)!;
  }

  // ---------- Wertung ----------

  private scores(scope: string, who: readonly string[]): Map<string, { rating: number; games: number }> {
    const m = new Map<string, { rating: number; games: number }>();
    if (!who.length) return m;
    for (const r of this.rows(`SELECT who, rating, games FROM score WHERE scope = ? AND who IN (${who.map(() => '?').join(',')})`, scope, ...who))
      m.set(String(r.who), { rating: Number(r.rating), games: Number(r.games) });
    return m;
  }

  /**
   * Rechnet ein Spiel in eine Wertung ein. `start` liefert Startwerte für Teilnehmer ohne Eintrag; `keep` sagt, wer
   * gespeichert wird; `shares` je Teilnehmer der Anteil selbst gespielter Spiele (Vertretung durch den Computer).
   */
  private rate(scope: string, keys: readonly string[], g: FinishedGame, now: number, opts: { start?: (who: string) => number; keep?: (who: string) => boolean } = {}) {
    const { totals, deals, shares } = g;
    const start = opts.start ?? (() => RATING_START);
    const keep = opts.keep ?? (() => true);
    const known = this.scores(scope, keys);
    const ratings: Ratings = {};
    for (const k of new Set(keys)) ratings[k] = known.get(k)?.rating ?? start(k);
    for (const e of rateTable(ratings, keys, totals, deals, shares)) {
      if (!keep(e.key)) continue;
      this.sql.exec(
        `INSERT INTO score (scope, who, rating, games) VALUES (?, ?, ?, ?) ON CONFLICT(scope, who) DO UPDATE SET rating = excluded.rating, games = excluded.games`,
        scope,
        e.key,
        e.after,
        (known.get(e.key)?.games ?? 0) + 1,
      );
      this.sql.exec(`INSERT INTO hist (scope, who, t, r) VALUES (?, ?, ?, ?)`, scope, e.key, now, e.after);
    }
  }

  /** Beendetes Spiel an einem Server-Tisch: globale Wertung und alle passenden Gruppen. */
  async record(g: FinishedGame, now = Date.now()): Promise<void> {
    if (g.deals <= 0) return;
    const who: string[] = [];
    for (let i = 0; i < g.keys.length; i++) {
      if (g.computer[i]) who.push(BOT + (/\((\w+\+?)\)$/.exec(g.keys[i]!)?.[1] ?? 'mittel'));
      else who.push((await this.find(g.accounts?.[i]))?.id ?? `gast:${i}`);
    }
    // Ein Konto zweimal am Tisch zählt nicht.
    const humans = who.filter((w) => !w.startsWith(BOT));
    if (new Set(humans).size !== humans.length) return;
    const pre = prefixOf(g.game);
    this.rate(`${pre}global`, who, g, now, { keep: (w) => !w.startsWith('gast:') });

    const allAccounts = who.length >= (g.game === 'skat' ? GROUP_MIN_PLAYERS_SKAT : GROUP_MIN_PLAYERS) && who.every((w) => !w.startsWith(BOT) && !w.startsWith('gast:'));
    if (!allAccounts) return;
    const candidates = this.rows(`SELECT gid, COUNT(*) AS n FROM members WHERE account IN (${who.map(() => '?').join(',')}) GROUP BY gid`, ...who).filter((r) => Number(r.n) === who.length);
    for (const c of candidates) {
      const gid = String(c.gid);
      const group = this.group(gid)!;
      const startOf = (w: string) => group.members.find((m) => m.id === w)?.start ?? RATING_START;
      this.rate(`${pre}g:${gid}`, who, g, now, { start: startOf });
      this.rate(`${pre}s:${gid}:${group.season}`, who, g, now, { start: startOf });
    }
  }

  private history(scope: string, who: string) {
    return this.rows(`SELECT t, r FROM (SELECT id, t, r FROM hist WHERE scope = ? AND who = ? ORDER BY id DESC LIMIT ?) ORDER BY id`, scope, who, HISTORY_LIMIT).map((x) => ({
      t: new Date(Number(x.t)).toISOString(),
      r: Number(x.r),
    }));
  }

  /** Globale Rangliste (beste 100) mit dem eigenen Verlauf. */
  globalBoard(me: string | null, game?: unknown): Leaderboard {
    const scope = `${prefixOf(game)}global`;
    const rows = this.rows(`SELECT who, rating, games FROM score WHERE scope = ? ORDER BY rating DESC LIMIT 100`, scope);
    const ids = rows.map((r) => String(r.who)).filter((w) => !w.startsWith(BOT));
    if (me && !ids.includes(me)) {
      const mine = this.rows(`SELECT who, rating, games FROM score WHERE scope = ? AND who = ?`, scope, me)[0];
      if (mine) rows.push(mine);
      ids.push(me);
    }
    const names = this.names(ids);
    return {
      scope,
      players: rows.map((r) => {
        const id = String(r.who);
        const score = { id, rating: Number(r.rating), games: Number(r.games) };
        return id.startsWith(BOT) ? { ...score, name: botName(id), computer: true } : { ...score, name: names.get(id) ?? '?' };
      }),
      history: me ? { [me]: this.history(scope, me) } : {},
    };
  }

  /** Rangliste einer Gruppe: Saison (Nummer, Standard die laufende) oder Dauerwertung („dauer“). */
  groupBoard(account: string, gid: string, season?: number | 'dauer', game?: unknown): Leaderboard & { season: number } {
    const g = this.mustMember(account, gid);
    const s = season === 'dauer' ? null : Number.isInteger(season) && season! >= 1 && season! <= g.season ? season! : g.season;
    const scope = prefixOf(game) + (s === null ? `g:${gid}` : `s:${gid}:${s}`);
    const known = this.scores(
      scope,
      g.members.map((m) => m.id),
    );
    const startShown = (m: Member) => (s === g.season || s === null ? (m.start ?? RATING_START) : RATING_START);
    const players = g.members
      .map((m) => ({ id: m.id, name: m.name, rating: known.get(m.id)?.rating ?? startShown(m), games: known.get(m.id)?.games ?? 0 }))
      .sort((a, b) => b.rating - a.rating || b.games - a.games);
    const history: Record<string, { t: string; r: number }[]> = {};
    for (const m of g.members) history[m.id] = this.history(scope, m.id);
    return { scope, players, history, season: g.season };
  }

  // ---------- Blatt des Tages ----------

  /** Eigene Liste des Spiels in einer Anfrage; undefined: Doppelkopf (`game` fehlt in alten Fassungen der App). */
  private dailyOther(game: unknown): DailyOther | undefined {
    const other = DAILY_OTHERS.get(game);
    if (!other && game !== undefined && game !== 'doppelkopf') throw new LeagueError(400, 'Für dieses Spiel gibt es hier kein Blatt des Tages.');
    return other;
  }

  /** Ergebnis eintragen: heute oder gestern (kurz vor Mitternacht oder ohne Internet gespielt). */
  submitDaily(account: string, day: unknown, actions: unknown, now = Date.now(), game?: unknown): { ok: true } {
    const other = this.dailyOther(game);
    const today = dailyDay(now);
    if (typeof day !== 'string' || (day !== today && day !== daysBefore(today, 1))) throw new LeagueError(400, 'Dieser Tag ist schon abgeschlossen.');
    if (this.rows(`SELECT 1 FROM ${other?.table ?? 'daily'} WHERE day = ? AND account = ?`, day, account).length) return { ok: true };
    if (!Array.isArray(actions) || actions.length > (other?.max ?? DAILY_ACTIONS_MAX)) throw new LeagueError(400, 'Das Ergebnis passt nicht zum Blatt des Tages.');
    const replayed = <S>(replay: () => S): S => {
      try {
        return replay();
      } catch {
        throw new LeagueError(400, 'Das Ergebnis passt nicht zum Blatt des Tages. Vielleicht ist die App veraltet.');
      }
    };
    if (other) {
      const s = replayed(() => other.score(day, actions as never[]));
      this.sql.exec(`INSERT OR IGNORE INTO ${other.table} (day, account, points, tie, score, t) VALUES (?, ?, ?, ?, ?, ?)`, day, account, s.points, s.tie, JSON.stringify(s.score), now);
    } else {
      const s = replayed(() => replayDaily(day, actions));
      this.sql.exec(`INSERT OR IGNORE INTO daily (day, account, points, eyes, party, kind, t) VALUES (?, ?, ?, ?, ?, ?, ?)`, day, account, s.points, s.eyes, s.party, s.kind, now);
    }
    return { ok: true };
  }

  /** Ergebnisse eines Tages, die besten zuerst; mit `gid` nur die Mitglieder dieser Gruppe. */
  dailyBoard(day: unknown, gid?: string): DailyBoard {
    if (typeof day !== 'string') throw new LeagueError(400, 'Welcher Tag?');
    const only = gid === undefined ? '' : 'AND d.account IN (SELECT account FROM members WHERE gid = ?)';
    const players = this.rows(
      `SELECT d.account AS id, a.name AS name, d.points AS points, d.eyes AS eyes, d.party AS party, d.kind AS kind FROM daily d JOIN accounts a ON a.id = d.account
       WHERE d.day = ? ${only} ORDER BY d.points DESC, d.eyes DESC, d.t LIMIT ${DAILY_ROWS}`,
      day,
      ...(gid === undefined ? [] : [gid]),
    ).map((r) => ({ id: String(r.id), name: String(r.name), points: Number(r.points), eyes: Number(r.eyes), party: r.party === 're' ? ('re' as const) : ('kontra' as const), kind: String(r.kind) }));
    return { day, players };
  }

  /** Dasselbe für die anderen Spiele. */
  private otherDailyBoard({ table }: DailyOther, day: unknown, gid?: string): RankedBoard<{ points: number }> {
    if (typeof day !== 'string') throw new LeagueError(400, 'Welcher Tag?');
    const only = gid === undefined ? '' : 'AND d.account IN (SELECT account FROM members WHERE gid = ?)';
    const players = this.rows(
      `SELECT d.account AS id, a.name AS name, d.score AS score FROM ${table} d JOIN accounts a ON a.id = d.account
       WHERE d.day = ? ${only} ORDER BY d.points DESC, d.tie DESC, d.t LIMIT ${DAILY_ROWS}`,
      day,
      ...(gid === undefined ? [] : [gid]),
    ).map((r) => ({ ...(JSON.parse(String(r.score)) as { points: number }), id: String(r.id), name: String(r.name) }));
    return { day, players };
  }

  // ---------- Anfragen ----------

  /** POST /liga/<op> mit JSON. Antwortet mit JSON; Fehler als { error } mit passendem Status. */
  async handle(op: string, body: Record<string, unknown>): Promise<unknown> {
    if (op === 'konto-neu') return this.createAccount(body.name);
    const lost = await this.neuerCode.handle(op, body);
    if (lost !== undefined) return lost;
    if (op === 'rangliste' && body.scope !== 'gruppe') return this.globalBoard((await this.find(body.secret))?.id ?? null, body.game);
    const board = (group?: string) => {
      const other = this.dailyOther(body.game);
      return other ? this.otherDailyBoard(other, body.day, group) : this.dailyBoard(body.day, group);
    };
    if (op === 'tages-liste' && !body.group) return board();
    const me = await this.auth(body.secret);
    // Mit den Einladungen, die jede offene App regelmäßig abfragt, kommt der Hinweis auf eine Anfrage nach einem neuen Anmeldecode.
    if (op === 'einladungen') return { ...this.friends.invites(me.id), newCode: this.neuerCode.warning(me.id) };
    const social = this.friends.handle(op, me, body);
    if (social !== undefined) return social;
    const profile = this.profiles.handle(op, me, body);
    if (profile !== undefined) return profile;
    const turnier = this.turniere.handle(op, me, body);
    if (turnier !== undefined) return turnier;
    const saved = op.startsWith('blatt-') ? await this.hands.handle(op, me.id, body) : null;
    if (saved) return saved;
    const gid = String(body.group ?? '');
    const mitglieder = this.mitglieder.handle(op, me.id, gid, body);
    if (mitglieder !== undefined) return mitglieder;
    switch (op) {
      case 'konto':
        return { ...me, groups: this.groupsOf(me.id) };
      case 'tages-ergebnis':
        return this.submitDaily(me.id, body.day, body.actions, Date.now(), body.game);
      case 'tages-liste':
        this.mustMember(me.id, gid);
        return board(gid);
      case 'erfolge':
        return this.erfolge.sync(me.id, body.data);
      case 'einstellungen':
        return this.settings.sync(me.id, body.changes);
      case 'stammtische':
        return this.tables.list(me.id);
      case 'stammtisch-statistik':
        this.mustMember(me.id, gid);
        return this.tables.stats(gid);
      case 'stammtisch-aussehen':
        this.mustMember(me.id, gid);
        return this.tables.setLook(gid, body.look);
      case 'stammtisch-runden':
        this.mustMember(me.id, gid);
        return this.tables.rounds(gid);
      case 'stammtisch-rekorde':
        this.mustMember(me.id, gid);
        return this.tables.rekorde(gid);
      case 'konto-loeschen':
        // Zuerst außerhalb: Schlägt das fehl, bleibt das Konto, und man kann es noch einmal versuchen.
        await this.forgetElsewhere(me.id);
        this.deleteAccount(me.id);
        return { ok: true, name: me.name };
      case 'code-ablehnen':
        this.neuerCode.decline(me.id);
        return { ok: true };
      case 'konto-name':
        return this.rename(me.id, body.name);
      case 'gruppe-neu':
        return this.createGroup(me.id, body.name);
      case 'gruppe-name':
        return this.renameGroup(me.id, gid, body.name);
      case 'gruppe-beitreten':
        return this.joinGroup(me.id, body.code);
      case 'gruppe-verlassen':
        this.leaveGroup(me.id, gid);
        return { ok: true };
      case 'startwert':
        return this.setStart(me.id, gid, String(body.member ?? ''), body.start);
      case 'saison-ende':
        return this.voteSeasonEnd(me.id, gid, body.vote !== false);
      case 'rangliste':
        return this.groupBoard(me.id, gid, body.season === 'dauer' ? 'dauer' : typeof body.season === 'number' ? body.season : undefined, body.game);
      default:
        throw new LeagueError(404, 'Unbekannte Anfrage.');
    }
  }

  /** HTTP-Hülle um `handle` für Worker und Testserver. */
  async respond(req: Request, op: string): Promise<Response> {
    const headers = { ...CORS, 'cache-control': 'no-store' };
    try {
      const body = req.method === 'POST' ? ((await req.json().catch(() => ({}))) as Record<string, unknown>) : {};
      return Response.json(await this.handle(op, body ?? {}), { headers });
    } catch (e) {
      const status = e instanceof LeagueError ? e.status : 500;
      return Response.json({ error: e instanceof LeagueError ? e.message : 'Fehler auf dem Server.' }, { status, headers });
    }
  }
}
