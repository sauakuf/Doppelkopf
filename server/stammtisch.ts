/**
 * Stammtische: der feste Tisch jeder Gruppe. Der Tischcode ist der Gruppencode. Hier liegt, was über die Abende hinweg
 * bleibt: Spiel und Hausregeln, wer gerade am Tisch ist, und die Punkte aller dort gespielten Runden (auch mit
 * Computern und Gästen; die Rangliste der Gruppe in league.ts wertet strenger). Der Tisch selbst ist ein normaler
 * Server-Tisch (Durable Object `Room`), der sich beim Hineingehen von selbst öffnet.
 */
import type { SecretTable, StammtischRound } from '../packages/web/src/net/secret-table';
import type { TableGame, TableSetup, TableSwitch } from '../packages/web/src/net/protocol';
import { Stammtisch, type StammtischInfo, cleanSetup, tableGame, tableSwitch } from '../packages/web/src/net/stammtisch';
import { type TableLook, cleanTableLook } from '../packages/web/src/net/table-look';
import type { GameStats, MyTable } from '../packages/web/src/stammtisch';
import type { DayRound } from '../packages/web/src/stammtisch-day';
import { type GameRekorde, type RekordRound, rekordeFrom } from '../packages/web/src/stammtisch-rekorde';
import type { League } from './league';
import { LeagueError, type SqlLike, randomCode } from './shared';

/** Was ein Tisch von der Gruppe braucht: im Testserver direkt `Tables`, im Worker über das Durable Object `RatingsStore`. */
export interface TableStore {
  info(code: string): Promise<StammtischInfo | null>;
  isMember(gid: string, account: string): Promise<boolean>;
  save(gid: string, game: TableGame, setup: TableSetup | null, account: string): Promise<void>;
  round(r: StammtischRound): Promise<void>;
  close(gid: string, on: boolean, account: string): Promise<void>;
  switch(gid: string, what: TableSwitch, on: boolean, account: string): Promise<void>;
  look(gid: string, look: TableLook | null, account: string): Promise<void>;
  /** Wer da ist. Antwort: Name und Aussehen, denn beides ändert man auch, während der Tisch offen ist. */
  here(gid: string, names: string[], playing: boolean): Promise<Pick<StammtischInfo, 'name' | 'look'> | null>;
}

/** Einen Server-Tisch zum Stammtisch machen. */
export function makeStammtisch(table: SecretTable, info: StammtischInfo, store: TableStore, onError: (e: unknown) => void = () => undefined) {
  table.onRound = (r) => void store.round(r).catch(onError);
  // Eine Antwort von vor oder während einer Änderung am Tisch kennt das neue Aussehen noch nicht und darf es nicht zurückdrehen.
  let saving = 0;
  let edits = 0;
  table.onHere = (names, playing) => {
    const [quiet, before] = [saving === 0, edits];
    void store
      .here(info.id, names, playing)
      .then((now) => now && table.room.updateStammtisch(quiet && edits === before ? now : { name: now.name, look: table.room.stammtisch?.info.look }))
      .catch(onError);
  };
  table.setStammtisch(
    new Stammtisch(info, {
      isMember: (account) => store.isMember(info.id, account),
      save: (game, setup, account) => void store.save(info.id, game, setup, account).catch(onError),
      close: (on, account) => void store.close(info.id, on, account).catch(onError),
      look: (look, account) => {
        saving++;
        edits++;
        void store
          .look(info.id, look, account)
          .catch(onError)
          .finally(() => saving--);
      },
      switch: (what, on, account) => void store.switch(info.id, what, on, account).catch(onError),
    }),
  );
}

/** So viele letzte Runden zeigt die Statistik. */
const RECENT = 10;
/** So viele letzte Runden bekommt der Tagesrückblick. */
const DAY_ROUNDS = 200;

export class Tables implements TableStore {
  constructor(
    private sql: SqlLike,
    private league: League,
  ) {
    for (const q of [
      `CREATE TABLE IF NOT EXISTS stammtisch (gid TEXT PRIMARY KEY, game TEXT NOT NULL, setups TEXT NOT NULL, here TEXT NOT NULL, playing INTEGER NOT NULL, closed INTEGER NOT NULL DEFAULT 0)`,
      `CREATE TABLE IF NOT EXISTS stammtisch_aussehen (gid TEXT PRIMARY KEY, look TEXT NOT NULL)`,
      // Eine Zeile je Schalter, der an ist.
      `CREATE TABLE IF NOT EXISTS stammtisch_schalter (gid TEXT NOT NULL, what TEXT NOT NULL, PRIMARY KEY (gid, what))`,
      `CREATE TABLE IF NOT EXISTS stammtisch_runden (id INTEGER PRIMARY KEY AUTOINCREMENT, gid TEXT NOT NULL, t INTEGER NOT NULL, game TEXT NOT NULL, deals INTEGER NOT NULL)`,
      `CREATE INDEX IF NOT EXISTS stammtisch_runden_gid ON stammtisch_runden (gid, id)`,
      // `who`: Konto, sonst `gast:<Name>`, `weg:<Zufall>` (gelöschtes Konto) oder `computer`.
      `CREATE TABLE IF NOT EXISTS stammtisch_punkte (gid TEXT NOT NULL, runde INTEGER NOT NULL, who TEXT NOT NULL, name TEXT NOT NULL, points REAL NOT NULL, won INTEGER NOT NULL)`,
      `CREATE INDEX IF NOT EXISTS stammtisch_punkte_runde ON stammtisch_punkte (gid, runde)`,
      // Für die Bestenliste, nur bei Spielen mit Soli oder Partnern: je Mensch und Partie Soli und das beste einzelne Spiel, je Paar die gemeinsamen Spiele.
      `CREATE TABLE IF NOT EXISTS stammtisch_soli (gid TEXT NOT NULL, runde INTEGER NOT NULL, who TEXT NOT NULL, soli INTEGER NOT NULL, won INTEGER NOT NULL, best REAL)`,
      `CREATE INDEX IF NOT EXISTS stammtisch_soli_gid ON stammtisch_soli (gid)`,
      `CREATE TABLE IF NOT EXISTS stammtisch_duos (gid TEXT NOT NULL, runde INTEGER NOT NULL, a TEXT NOT NULL, b TEXT NOT NULL, games INTEGER NOT NULL, wins INTEGER NOT NULL)`,
      `CREATE INDEX IF NOT EXISTS stammtisch_duos_gid ON stammtisch_duos (gid)`,
    ])
      sql.exec(q);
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

  private lookOf(gid: string): { look?: TableLook } {
    const saved = this.rows(`SELECT look FROM stammtisch_aussehen WHERE gid = ?`, gid)[0]?.look;
    const look = saved === undefined ? null : cleanTableLook(JSON.parse(String(saved)));
    return look ? { look } : {};
  }

  private ensure(gid: string) {
    this.sql.exec(`INSERT OR IGNORE INTO stammtisch (gid, game, setups, here, playing) VALUES (?, 'doppelkopf', '{}', '[]', 0)`, gid);
  }

  async info(code: string): Promise<StammtischInfo | null> {
    const id = this.rows(`SELECT id FROM groups WHERE code = ?`, code)[0]?.id;
    const g = id === undefined ? null : this.league.group(String(id));
    if (!g) return null;
    const { game, setups, closed } = this.row(g.id);
    return { id: g.id, name: g.name, game, setups, members: g.members.length, closed, switches: this.switches(g.id), ...this.lookOf(g.id) };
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

  /** Schließen oder wieder öffnen (nur Mitglieder): Solange geschlossen ist, kommt niemand Neues dazu. */
  async close(gid: string, on: boolean, account: string): Promise<void> {
    if (!(await this.isMember(gid, account))) return;
    this.ensure(gid);
    this.sql.exec(`UPDATE stammtisch SET closed = ? WHERE gid = ?`, on ? 1 : 0, gid);
  }

  /** Wappen, Farbe und Hintergrund vom offenen Tisch aus (nur Mitglieder). */
  async look(gid: string, look: TableLook | null, account: string): Promise<void> {
    if (await this.isMember(gid, account)) this.setLook(gid, look);
  }

  /** Aussehen speichern; `null` nimmt es weg. Ob das Konto darf, ist schon geprüft. */
  setLook(gid: string, raw: unknown): { look: TableLook | null } {
    const look = cleanTableLook(raw);
    if (raw && !look) throw new LeagueError(400, 'Dieses Aussehen kennt der Server nicht. Vielleicht ist er älter als die App.');
    if (look) this.sql.exec(`INSERT INTO stammtisch_aussehen (gid, look) VALUES (?, ?) ON CONFLICT(gid) DO UPDATE SET look = excluded.look`, gid, JSON.stringify(look));
    else this.sql.exec(`DELETE FROM stammtisch_aussehen WHERE gid = ?`, gid);
    return { look };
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

  async here(gid: string, names: string[], playing: boolean): Promise<Pick<StammtischInfo, 'name' | 'look'> | null> {
    this.ensure(gid);
    this.sql.exec(`UPDATE stammtisch SET here = ?, playing = ? WHERE gid = ?`, JSON.stringify(names), playing ? 1 : 0, gid);
    const name = this.league.group(gid)?.name;
    return name === undefined ? null : { name, ...this.lookOf(gid) };
  }

  async round(r: StammtischRound, now = Date.now()): Promise<void> {
    const who = await Promise.all(r.players.map(async (p) => (p.computer ? 'computer' : ((await this.league.find(p.account))?.id ?? `gast:${p.name}`))));
    const best = Math.max(...r.players.map((p) => p.points));
    this.sql.exec(`INSERT INTO stammtisch_runden (gid, t, game, deals) VALUES (?, ?, ?, ?)`, r.id, now, r.game, r.deals);
    const id = Number(this.rows(`SELECT MAX(id) AS id FROM stammtisch_runden WHERE gid = ?`, r.id)[0]!.id);
    r.players.forEach((p, i) => this.sql.exec(`INSERT INTO stammtisch_punkte (gid, runde, who, name, points, won) VALUES (?, ?, ?, ?, ?, ?)`, r.id, id, who[i], p.name, p.points, p.points === best ? 1 : 0));
    r.details?.players.forEach((d, i) => who[i] !== 'computer' && this.sql.exec(`INSERT INTO stammtisch_soli (gid, runde, who, soli, won, best) VALUES (?, ?, ?, ?, ?, ?)`, r.id, id, who[i], d.soli, d.soliWon, d.best));
    for (const d of r.details?.duos ?? []) {
      const [a, b] = d.who.map((i) => who[i]);
      if (a !== 'computer' && b !== 'computer' && a !== b) this.sql.exec(`INSERT INTO stammtisch_duos (gid, runde, a, b, games, wins) VALUES (?, ?, ?, ?, ?, ?)`, r.id, id, a, b, d.games, d.wins);
    }
  }

  /** Konto gelöscht: Die Runden bleiben für die anderen stehen, aber ohne Namen und Konto-Nummer. */
  forget(account: string): void {
    const gone = `weg:${randomCode(10)}`;
    this.sql.exec(`UPDATE stammtisch_punkte SET who = ?, name = 'Gelöschtes Konto' WHERE who = ?`, gone, account);
    this.sql.exec(`UPDATE stammtisch_soli SET who = ? WHERE who = ?`, gone, account);
    for (const c of ['a', 'b']) this.sql.exec(`UPDATE stammtisch_duos SET ${c} = ? WHERE ${c} = ?`, gone, account);
  }

  /** Stammtisch mit allen Runden löschen (die Gruppe hat keine Mitglieder mehr). */
  drop(gid: string): void {
    for (const t of ['stammtisch', 'stammtisch_schalter', 'stammtisch_aussehen', 'stammtisch_runden', 'stammtisch_punkte', 'stammtisch_soli', 'stammtisch_duos']) this.sql.exec(`DELETE FROM ${t} WHERE gid = ?`, gid);
  }

  /** Die Stammtische eines Kontos mit denen, die gerade dort sind. */
  list(account: string): { tables: MyTable[] } {
    return {
      tables: this.league.groupsOf(account).map((g) => {
        const { game, here, playing, closed } = this.row(g.id);
        return { id: g.id, name: g.name, code: g.code, game, here, playing, closed, members: g.members.map((m) => m.name), voting: this.league.mitglieder.waiting(account, g.id) || this.league.neuerCode.waiting(account, g.id), ...this.lookOf(g.id) };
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

  /** Ewige Bestenliste über alle Partien. */
  rekorde(gid: string): { games: GameRekorde[] } {
    const rounds = new Map<number, RekordRound>(
      this.rows(`SELECT id, t, game FROM stammtisch_runden WHERE gid = ? ORDER BY id`, gid).map((r) => [Number(r.id), { t: new Date(Number(r.t)).toISOString(), game: tableGame(r.game) ?? 'doppelkopf', players: [], duos: [], detailed: false }]),
    );
    const extra = new Map(this.rows(`SELECT runde, who, soli, won, best FROM stammtisch_soli WHERE gid = ?`, gid).map((s) => [`${s.runde} ${s.who}`, s]));
    for (const p of this.rows(`SELECT p.runde AS runde, p.who AS who, COALESCE(a.name, p.name) AS name, p.points AS points, p.won AS won FROM stammtisch_punkte p LEFT JOIN accounts a ON a.id = p.who WHERE p.gid = ? ORDER BY p.rowid`, gid)) {
      const r = rounds.get(Number(p.runde));
      if (!r) continue;
      const who = String(p.who);
      const s = extra.get(`${p.runde} ${who}`);
      if (s) r.detailed = true;
      r.players.push({ id: who, name: String(p.name), guest: who.startsWith('gast:'), computer: who === 'computer', points: Number(p.points), won: !!p.won, soli: Number(s?.soli ?? 0), soliWon: Number(s?.won ?? 0), best: s?.best == null ? null : Number(s.best) });
    }
    for (const d of this.rows(`SELECT runde, a, b, games, wins FROM stammtisch_duos WHERE gid = ?`, gid)) rounds.get(Number(d.runde))?.duos.push({ a: String(d.a), b: String(d.b), games: Number(d.games), wins: Number(d.wins) });
    return { games: rekordeFrom([...rounds.values()], this.league.group(gid)?.members.length ?? 0) };
  }

  /** Anfrage eines Tisches im Worker (nur intern erreichbar): Name der Methode und ihre Argumente. */
  async call(op: string, args: unknown[]): Promise<unknown> {
    const ops: Record<string, (...a: never[]) => Promise<unknown>> = { info: this.info, isMember: this.isMember, save: this.save, round: (r: never) => this.round(r), here: this.here, close: this.close, switch: this.switch, look: this.look };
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
    round: (r) => call('round', r),
    close: (gid, on, account) => call('close', gid, on, account),
    look: (gid, look, account) => call('look', gid, look, account),
    switch: (gid, what, on, account) => call('switch', gid, what, on, account),
    here: (gid, names, playing) => call('here', gid, names, playing),
  };
}
