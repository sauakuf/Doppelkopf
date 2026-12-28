/**
 * Spielerprofile (Teil der Datenbank von `League`, Anfragen über /liga/profil…): Jedes Gerät schickt die Summe seiner
 * Statistik, die seinen vorigen Stand ersetzt. Die Erfolge kommen aus `erfolge.ts`.
 *
 * Wer ein fremdes Profil sieht, entscheidet dessen Besitzer (`Audience`): niemand, Freunde und Gruppenmitglieder, oder auch
 * alle, die gerade am selben Online-Tisch sitzen. Nie heraus gehen der Verlauf der letzten Spiele, Zeitpunkte und Mitspieler.
 */
import { ERFOLGE, type ErfolgeData, reached } from '../packages/web/src/erfolge';
import { type OwnProfile, type ProfileList, type ProfileLook, type PublicProfile, type Ranks, type Stats, DEFAULT_LOOK, addStats, cleanLook, cleanStats } from '../packages/web/src/profile';
import type { Erfolge } from './erfolge';
import type { Friends } from './friends';
import { LeagueError, type SqlLike } from './shared';

/** So viele Geräte zählen für ein Konto; ein Gerät, das zwischen Konten wechselt, zählt mehrfach. */
const DEVICES_MAX = 60;
/** So lange gilt „sitzt am Tisch“ ohne neue Meldung; die App meldet sich alle vier Minuten. */
const HERE_MS = 10 * 60_000;
const NOT_VISIBLE = 'Dieses Profil kannst du nicht ansehen.';

export class Profiles {
  constructor(
    private sql: SqlLike,
    private friends: Friends,
    private erfolge: Erfolge,
    private ranks: (account: string) => Ranks,
  ) {
    for (const q of [
      `CREATE TABLE IF NOT EXISTS profiles (account TEXT PRIMARY KEY, look TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS profile_stats (account TEXT NOT NULL, dev TEXT NOT NULL, stats TEXT NOT NULL, PRIMARY KEY (account, dev))`,
      `CREATE TABLE IF NOT EXISTS profile_here (account TEXT PRIMARY KEY, code TEXT NOT NULL, t INTEGER NOT NULL)`,
      `CREATE INDEX IF NOT EXISTS profile_here_code ON profile_here (code)`,
    ])
      sql.exec(q);
  }

  private rows(q: string, ...b: unknown[]) {
    return this.sql.exec(q, ...b).toArray();
  }

  private look(account: string): ProfileLook | null {
    const r = this.rows(`SELECT look FROM profiles WHERE account = ?`, account)[0];
    return r ? cleanLook(JSON.parse(String(r.look))) : null;
  }

  private stats(account: string, without = ''): Stats {
    return addStats(...this.rows(`SELECT stats FROM profile_stats WHERE account = ? AND dev <> ?`, account, without).map((r) => cleanStats(JSON.parse(String(r.stats)))));
  }

  private since(account: string) {
    return Number(this.rows(`SELECT created FROM accounts WHERE id = ?`, account)[0]?.created ?? 0);
  }

  sync(me: string, dev: unknown, stats: unknown, look: unknown): OwnProfile {
    if (typeof dev !== 'string' || !/^\w{4,20}$/.test(dev)) throw new LeagueError(400, 'Das Profil passt nicht. Vielleicht ist die App veraltet.');
    const known = this.rows(`SELECT dev FROM profile_stats WHERE account = ?`, me).map((r) => r.dev);
    const text = JSON.stringify(cleanStats(stats));
    if (known.includes(dev)) this.sql.exec(`UPDATE profile_stats SET stats = ? WHERE account = ? AND dev = ? AND stats <> ?`, text, me, dev, text);
    else if (known.length >= DEVICES_MAX) throw new LeagueError(413, 'Für dieses Konto zählen schon zu viele Geräte.');
    else if (text !== '{}') this.sql.exec(`INSERT INTO profile_stats (account, dev, stats) VALUES (?, ?, ?)`, me, dev, text);
    const old = this.look(me);
    // Ältere Apps kennen die Figur noch nicht und sollen sie nicht löschen.
    const next = look === undefined ? (old ?? DEFAULT_LOOK) : cleanLook({ figure: old?.figure, ...(look as object) });
    if (!old || look !== undefined) this.sql.exec(`INSERT OR REPLACE INTO profiles (account, look) VALUES (?, ?)`, me, JSON.stringify(next));
    return { since: this.since(me), look: next, others: this.stats(me, dev), ranks: this.ranks(me) };
  }

  /** Ich sitze an diesem Online-Tisch (null: nicht mehr). */
  here(me: string, code: unknown, now = Date.now()): { ok: true } {
    this.sql.exec(`DELETE FROM profile_here WHERE account = ? OR t < ?`, me, now - HERE_MS);
    if (typeof code === 'string' && /^[A-Z0-9]{4,8}$/.test(code)) this.sql.exec(`INSERT INTO profile_here (account, code, t) VALUES (?, ?, ?)`, me, code, now);
    return { ok: true };
  }

  private sameTable(a: string, b: string, now: number) {
    return this.rows(`SELECT 1 FROM profile_here x JOIN profile_here y ON y.code = x.code WHERE x.account = ? AND y.account = ? AND x.t > ? AND y.t > ?`, a, b, now - HERE_MS, now - HERE_MS).length > 0;
  }

  private maySee(me: string, other: string, look: ProfileLook, now: number): boolean {
    if (me === other) return true;
    if (look.audience === 'ich') return false;
    return this.friends.mayInvite(me, other) || (look.audience === 'tisch' && this.sameTable(me, other, now));
  }

  /** Wessen Profil ich ansehen kann: Freunde und Gruppen, dazu, wer mit mir am Tisch sitzt. */
  list(me: string, now = Date.now()): ProfileList {
    const visible = (p: { id: string; name: string }) => {
      const look = this.look(p.id);
      return !!look && this.maySee(me, p.id, look, now);
    };
    const friends = this.friends.list(me).friends.map(({ id, name }) => ({ id, name })).filter(visible);
    const table = this.rows(
      `SELECT a.id AS id, a.name AS name FROM profile_here x JOIN profile_here y ON y.code = x.code JOIN accounts a ON a.id = y.account WHERE x.account = ?1 AND y.account <> ?1 AND x.t > ?2 AND y.t > ?2 ORDER BY a.name_lc LIMIT 20`,
      me,
      now - HERE_MS,
    )
      .map((r) => ({ id: String(r.id), name: String(r.name) }))
      .filter(visible);
    return { friends: friends.filter((f) => !table.some((t) => t.id === f.id)), table };
  }

  /** Fremdes Profil. Ob es das Konto nicht gibt oder es sich nicht zeigt, bleibt offen. */
  show(me: string, id: string, now = Date.now()): PublicProfile {
    const look = this.look(id);
    const name = this.rows(`SELECT name FROM accounts WHERE id = ?`, id)[0]?.name;
    if (!look || name === undefined || !this.maySee(me, id, look, now)) throw new LeagueError(403, NOT_VISIBLE);
    const mine = this.erfolge.read(me);
    const { cards, secret } = cardsFor(this.erfolge.read(id), mine);
    const known = (card: string) => cards.some((c) => c.id === card);
    return {
      id,
      name: String(name),
      since: this.since(id),
      look: { view: look.view, emblem: look.emblem && known(look.emblem) ? look.emblem : null, cards: look.cards.filter(known), figure: look.figure },
      stats: Object.fromEntries(Object.entries(this.stats(id)).map(([g, s]) => [g, { tally: s.tally }])),
      ranks: this.ranks(id),
      cards,
      secret,
    };
  }

  /** Anfragen unter /liga/; undefined, wenn die Anfrage nicht hierher gehört. */
  handle(op: string, me: { id: string }, body: Record<string, unknown>): unknown {
    switch (op) {
      case 'profil':
        return this.sync(me.id, body.dev, body.stats, body.look);
      case 'profil-liste':
        return this.list(me.id);
      case 'profil-von':
        return this.show(me.id, String(body.id ?? ''));
      case 'profil-tisch':
        return this.here(me.id, body.code);
      default:
        return undefined;
    }
  }
}

/** Erreichte Karten; versteckte, die der Betrachter selbst nicht hat, nur als Anzahl. */
function cardsFor(theirs: ErfolgeData, mine: ErfolgeData): Pick<PublicProfile, 'cards' | 'secret'> {
  const got = ERFOLGE.filter((e) => reached(theirs, e) > 0);
  const open = got.filter((e) => !e.hidden || reached(mine, e) > 0);
  return { cards: open.map((e) => ({ id: e.id, tier: reached(theirs, e) - 1 })), secret: got.length - open.length };
}
