/**
 * Stammtische: der feste Tisch jeder Gruppe. Der Tischcode ist der Gruppencode. Hier liegt, was über die Abende hinweg
 * bleibt: Spiel und Hausregeln, wer gerade am Tisch ist, und die Punkte aller dort gespielten Runden (auch mit
 * Computern und Gästen; die Rangliste der Gruppe in league.ts wertet strenger). Der Tisch selbst ist ein normaler
 * Server-Tisch (Durable Object `Room`), der sich beim Hineingehen von selbst öffnet.
 */
import type { SecretTable, StammtischRound } from '../packages/web/src/net/secret-table';
import type { TableGame, TableSetup, TableSwitch } from '../packages/web/src/net/protocol';
import { Stammtisch, type StammtischInfo, cleanSetup, tableGame, tableSwitch } from '../packages/web/src/net/stammtisch';
import type { GameStats, MyTable } from '../packages/web/src/stammtisch';
import type { KasseSetup } from '../packages/web/src/stammtisch-kasse';
import type { DayRound } from '../packages/web/src/stammtisch-day';
import { Kasse } from './kasse';
import type { League } from './league';
import { type SqlLike, randomCode } from './shared';

/** Was ein Tisch von der Gruppe braucht: im Testserver direkt `Tables`, im Worker über das Durable Object `RatingsStore`. */
export interface TableStore {
  info(code: string): Promise<StammtischInfo | null>;
  isMember(gid: string, account: string): Promise<boolean>;
  save(gid: string, game: TableGame, setup: TableSetup | null, account: string): Promise<void>;
  saveKasse(gid: string, kasse: KasseSetup, account: string): Promise<void>;
  round(r: StammtischRound): Promise<void>;
  close(gid: string, on: boolean, account: string): Promise<void>;
  switch(gid: string, what: TableSwitch, on: boolean, account: string): Promise<void>;
  /** Wer da ist. Antwort: der aktuelle Name, denn umbenannt wird auch, während der Tisch offen ist. */
  here(gid: string, names: string[], playing: boolean): Promise<string | null>;
}

/** Einen Server-Tisch zum Stammtisch machen. */
export function makeStammtisch(table: SecretTable, info: StammtischInfo, store: TableStore, onError: (e: unknown) => void = () => undefined) {
  table.onRound = (r) => void store.round(r).catch(onError);
  table.onHere = (names, playing) =>
    void store
      .here(info.id, names, playing)
      .then((name) => name && table.room.renameStammtisch(name))
      .catch(onError);
  table.setStammtisch(
    new Stammtisch(info, {
      isMember: (account) => store.isMember(info.id, account),
      save: (game, setup, account) => void store.save(info.id, game, setup, account).catch(onError),
      saveKasse: (kasse, account) => void store.saveKasse(info.id, kasse, account).catch(onError),
      close: (on, account) => void store.close(info.id, on, account).catch(onError),
      switch: (what, on, account) => void store.switch(info.id, what, on, account).catch(onError),
    }),
  );
}

/** So viele letzte Runden zeigt die Statistik. */
const RECENT = 10;
/** So viele letzte Runden bekommt der Tagesrückblick. */
const DAY_ROUNDS = 200;

export class Tables implements TableStore {
  readonly kasse: Kasse;

  constructor(
    private sql: SqlLike,
    private league: League,
  ) {
    for (const q of [
      `CREATE TABLE IF NOT EXISTS stammtisch (gid TEXT PRIMARY KEY, game TEXT NOT NULL, setups TEXT NOT NULL, here TEXT NOT NULL, playing INTEGER NOT NULL, closed INTEGER NOT NULL DEFAULT 0)`,
      // Eine Zeile je Schalter, der an ist.
      `CREATE TABLE IF NOT EXISTS stammtisch_schalter (gid TEXT NOT NULL, what TEXT NOT NULL, PRIMARY KEY (gid, what))`,
      `CREATE TABLE IF NOT EXISTS stammtisch_runden (id INTEGER PRIMARY KEY AUTOINCREMENT, gid TEXT NOT NULL, t INTEGER NOT NULL, game TEXT NOT NULL, deals INTEGER NOT NULL)`,
      `CREATE INDEX IF NOT EXISTS stammtisch_runden_gid ON stammtisch_runden (gid, id)`,
      // `who`: Konto, sonst `gast:<Name>`, `weg:<Zufall>` (gelöschtes Konto) oder `computer`.
      `CREATE TABLE IF NOT EXISTS stammtisch_punkte (gid TEXT NOT NULL, runde INTEGER NOT NULL, who TEXT NOT NULL, name TEXT NOT NULL, points REAL NOT NULL, won INTEGER NOT NULL)`,
      `CREATE INDEX IF NOT EXISTS stammtisch_punkte_runde ON stammtisch_punkte (gid, runde)`,
    ])
      sql.exec(q);
    this.kasse = new Kasse(sql);
  }

  private rows(q: string, ...b: unknown[]) {
    return this.sql.exec(q, ...b).toArray();
  }

  private row(gid: string) {
    const r = this.rows(`SELECT game, setups, here, playing, closed FROM stammtisch WHERE gid = ?`, gid)[0];
    return {
      game: tableGame(r?.game) ?? ('doppelkopf' as const),
      setups: JSON.parse(String(r?.setups ?? '{}')) as StammtischInfo['setups'],
      here: JSON.parse(String(r?.here ?? '[]')) as string[],
      playing: !!r?.playing,
      closed: !!r?.closed,
    };
  }

  private ensure(gid: string) {
    this.sql.exec(`INSERT OR IGNORE INTO stammtisch (gid, game, setups, here, playing) VALUES (?, 'doppelkopf', '{}', '[]', 0)`, gid);
  }

  async info(code: string): Promise<StammtischInfo | null> {
    const id = this.rows(`SELECT id FROM groups WHERE code = ?`, code)[0]?.id;
    const g = id === undefined ? null : this.league.group(String(id));
    if (!g) return null;
    const { game, setups, closed } = this.row(g.id);
    return { id: g.id, name: g.name, game, setups, members: g.members.length, closed, switches: this.switches(g.id) };
  }

  async isMember(gid: string, account: string): Promise<boolean> {
    const me = await this.league.find(account);
    return !!me && this.rows(`SELECT 1 FROM members WHERE gid = ? AND account = ?`, gid, me.id).length > 0;
  }

  /** Beschlossenes Spiel und dessen Hausregeln (null: die bisherigen bleiben). */
  async save(gid: string, game: TableGame, setup: TableSetup | null, account: string): Promise<void> {
    if (!tableGame(game) || !(await this.isMember(gid, account))) return;
    const { setups } = this.row(gid);
    const clean = setup && cleanSetup(setup);
    this.ensure(gid);
    this.sql.exec(`UPDATE stammtisch SET game = ?, setups = ? WHERE gid = ?`, game, JSON.stringify(clean ? { ...setups, [game]: clean } : setups), gid);
  }

  /** Beschlossene Regeln der Stammtischkasse. */
  async saveKasse(gid: string, kasse: KasseSetup, account: string): Promise<void> {
    if (await this.isMember(gid, account)) this.kasse.save(gid, kasse);
  }

  /** Schließen oder wieder öffnen (nur Mitglieder): Solange geschlossen ist, kommt niemand Neues dazu. */
  async close(gid: string, on: boolean, account: string): Promise<void> {
    if (!(await this.isMember(gid, account))) return;
    this.ensure(gid);
    this.sql.exec(`UPDATE stammtisch SET closed = ? WHERE gid = ?`, on ? 1 : 0, gid);
  }

  switches(gid: string): TableSwitch[] {
    return this.rows(`SELECT what FROM stammtisch_schalter WHERE gid = ?`, gid).flatMap((r) => tableSwitch(r.what) ?? []);
  }

  /** Schalter speichern (nur Mitglieder); abgestimmt hat vorher der Tisch. */
  async switch(gid: string, what: TableSwitch, on: boolean, account: string): Promise<void> {
    if (!tableSwitch(what) || !(await this.isMember(gid, account))) return;
    if (on) this.sql.exec(`INSERT OR IGNORE INTO stammtisch_schalter (gid, what) VALUES (?, ?)`, gid, what);
    else this.sql.exec(`DELETE FROM stammtisch_schalter WHERE gid = ? AND what = ?`, gid, what);
  }

  isClosed(gid: string): boolean {
    return this.row(gid).closed;
  }

  async here(gid: string, names: string[], playing: boolean): Promise<string | null> {
    this.ensure(gid);
    this.sql.exec(`UPDATE stammtisch SET here = ?, playing = ? WHERE gid = ?`, JSON.stringify(names), playing ? 1 : 0, gid);
    return this.league.group(gid)?.name ?? null;
  }

  async round(r: StammtischRound, now = Date.now()): Promise<void> {
    const who = await Promise.all(r.players.map(async (p) => (p.computer ? 'computer' : ((await this.league.find(p.account))?.id ?? `gast:${p.name}`))));
    const best = Math.max(...r.players.map((p) => p.points));
    this.sql.exec(`INSERT INTO stammtisch_runden (gid, t, game, deals) VALUES (?, ?, ?, ?)`, r.id, now, r.game, r.deals);
    const id = Number(this.rows(`SELECT MAX(id) AS id FROM stammtisch_runden WHERE gid = ?`, r.id)[0]!.id);
    r.players.forEach((p, i) => this.sql.exec(`INSERT INTO stammtisch_punkte (gid, runde, who, name, points, won) VALUES (?, ?, ?, ?, ?, ?)`, r.id, id, who[i], p.name, p.points, p.points === best ? 1 : 0));
    this.kasse.book(r.id, id, now, r.game, r.players.map((p, i) => ({ who: who[i]!, name: p.name, points: p.points })));
  }

  /** Konto gelöscht: Die Runden bleiben für die anderen stehen, aber ohne Namen und Konto-Nummer. */
  forget(account: string): void {
    this.sql.exec(`UPDATE stammtisch_punkte SET who = ?, name = 'Gelöschtes Konto' WHERE who = ?`, `weg:${randomCode(10)}`, account);
    this.kasse.forget(account);
  }

  /** Stammtisch mit allen Runden löschen (die Gruppe hat keine Mitglieder mehr). */
  drop(gid: string): void {
    for (const t of ['stammtisch', 'stammtisch_schalter', 'stammtisch_runden', 'stammtisch_punkte']) this.sql.exec(`DELETE FROM ${t} WHERE gid = ?`, gid);
    this.kasse.drop(gid);
  }

  /** Die Stammtische eines Kontos mit denen, die gerade dort sind. */
  list(account: string): { tables: MyTable[] } {
    return {
      tables: this.league.groupsOf(account).map((g) => {
        const { game, here, playing, closed } = this.row(g.id);
        return { id: g.id, name: g.name, code: g.code, game, here, playing, closed, members: g.members.map((m) => m.name) };
      }),
    };
  }

  /** Punkte je Spiel über alle Runden, dazu die letzten Runden. Computer zählen in den Summen nicht mit. */
  stats(gid: string): { games: GameStats[] } {
    const sums = this.rows(
      `SELECT r.game AS game, p.who AS who, COALESCE(a.name, p.name) AS name, COUNT(*) AS rounds, SUM(p.won) AS wins, SUM(p.points) AS points
       FROM stammtisch_punkte p JOIN stammtisch_runden r ON r.id = p.runde LEFT JOIN accounts a ON a.id = p.who
       WHERE p.gid = ? AND p.who <> 'computer' GROUP BY r.game, p.who ORDER BY points DESC, wins DESC`,
      gid,
    );
    const counts = this.rows(`SELECT game, COUNT(*) AS n, MAX(id) AS last FROM stammtisch_runden WHERE gid = ? GROUP BY game ORDER BY last DESC`, gid);
    return {
      games: counts.map((c) => ({
        game: tableGame(c.game) ?? 'doppelkopf',
        rounds: Number(c.n),
        players: sums.filter((s) => s.game === c.game).map((s) => ({ id: String(s.who), name: String(s.name), guest: String(s.who).startsWith('gast:'), rounds: Number(s.rounds), wins: Number(s.wins), points: Number(s.points) })),
        recent: this.rows(`SELECT id, t, deals FROM stammtisch_runden WHERE gid = ? AND game = ? ORDER BY id DESC LIMIT ${RECENT}`, gid, c.game).map((r) => ({
          t: new Date(Number(r.t)).toISOString(),
          deals: Number(r.deals),
          players: this.rows(`SELECT COALESCE(a.name, p.name) AS name, p.points AS points FROM stammtisch_punkte p LEFT JOIN accounts a ON a.id = p.who WHERE p.gid = ? AND p.runde = ? ORDER BY p.points DESC`, gid, r.id).map((p) => ({ name: String(p.name), points: Number(p.points) })),
        })),
      })),
    };
  }

  /** Die letzten Runden aller Spiele mit allen Teilnehmern, die älteste zuerst. `more`: Es gibt noch ältere. */
  rounds(gid: string, limit = DAY_ROUNDS): { rounds: DayRound[]; more: boolean } {
    const last = this.rows(`SELECT id, t, game, deals FROM stammtisch_runden WHERE gid = ? ORDER BY id DESC LIMIT ?`, gid, limit + 1);
    const picked = last.slice(0, limit).reverse();
    const by = new Map<number, DayRound['players']>(picked.map((r) => [Number(r.id), []]));
    if (picked.length)
      for (const p of this.rows(
        `SELECT p.runde AS runde, p.who AS who, COALESCE(a.name, p.name) AS name, p.points AS points, p.won AS won
         FROM stammtisch_punkte p LEFT JOIN accounts a ON a.id = p.who WHERE p.gid = ? AND p.runde >= ? ORDER BY p.rowid`,
        gid,
        picked[0]!.id,
      ))
        by.get(Number(p.runde))?.push({ id: String(p.who), name: String(p.name), guest: String(p.who).startsWith('gast:'), computer: p.who === 'computer', points: Number(p.points), won: !!p.won });
    return {
      rounds: picked.map((r) => ({ t: new Date(Number(r.t)).toISOString(), game: tableGame(r.game) ?? 'doppelkopf', deals: Number(r.deals), players: by.get(Number(r.id))! })),
      more: last.length > limit,
    };
  }

  /** Anfrage eines Tisches im Worker (nur intern erreichbar): Name der Methode und ihre Argumente. */
  async call(op: string, args: unknown[]): Promise<unknown> {
    const ops: Record<string, (...a: never[]) => Promise<unknown>> = { info: this.info, isMember: this.isMember, save: this.save, saveKasse: this.saveKasse, round: (r: never) => this.round(r), here: this.here, close: this.close, switch: this.switch };
    const f = Object.hasOwn(ops, op) ? ops[op] : undefined;
    if (!f) throw new Error('Unbekannte Anfrage: ' + op);
    return (await f.apply(this, args as never[])) ?? null;
  }
}

/** Dieselben Anfragen über das Durable Object `RatingsStore`. */
export function remoteTables(stub: { fetch(url: string, init: RequestInit): Promise<{ ok: boolean; status: number; json(): Promise<unknown> }> }): TableStore {
  const call = async <T>(op: keyof TableStore, ...args: unknown[]): Promise<T> => {
    const r = await stub.fetch(`https://ratings/stammtisch/${op}`, { method: 'POST', body: JSON.stringify(args) });
    if (!r.ok) throw new Error(`Stammtisch ${op}: ${r.status}`);
    return (await r.json()) as T;
  };
  return {
    info: (code) => call('info', code),
    isMember: (gid, account) => call('isMember', gid, account),
    save: (gid, game, setup, account) => call('save', gid, game, setup, account),
    saveKasse: (gid, kasse, account) => call('saveKasse', gid, kasse, account),
    round: (r) => call('round', r),
    close: (gid, on, account) => call('close', gid, on, account),
    switch: (gid, what, on, account) => call('switch', gid, what, on, account),
    here: (gid, names, playing) => call('here', gid, names, playing),
  };
}
