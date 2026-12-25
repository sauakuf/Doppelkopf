/**
 * Turniere: Anmeldung, Setzliste, Auslosung, Ergebnisse. Ein Turnier ist ein Dokument (`Turnier` in
 * packages/web/src/turnier.ts), gespeichert als JSON; daneben stehen Teilnehmer und Tischcodes zum Nachschlagen.
 * Jeder Tisch einer Runde ist ein normaler Server-Tisch (Durable Object `Room`), der sich beim Hineingehen von selbst
 * öffnet und am Ende seine Punkte meldet. Sind alle Tische fertig, wird sofort die nächste Runde ausgelost.
 */
import { RATING_START } from '@doppelkopf/engine';
import type { SecretTable } from '../packages/web/src/net/secret-table';
import { cleanSetup } from '../packages/web/src/net/stammtisch';
import { type TurnierTableInfo, TurnierTisch } from '../packages/web/src/net/turnier-table';
import { TABLE_SIZE, TURNIER_MODES, TURNIER_PLAYERS, TURNIER_ROUNDS, type Turnier, type TurnierEntry, type TurnierGame, type TurnierMode, type TurnierTable, drawRound, myTable, shuffle, turnierGame } from '../packages/web/src/turnier';
import { LeagueError, type SqlLike, randomCode } from './shared';

/** Was ein Turniertisch vom Server braucht: im Testserver direkt `Turniere`, im Worker über das Durable Object `RatingsStore`. */
export interface TurnierStore {
  info(code: string): Promise<TurnierTableInfo | null>;
  who(account: string): Promise<string | null>;
  result(code: string, points: Record<string, number>): Promise<void>;
}

/** So oft und mit diesen Pausen wird ein Ergebnis noch einmal gemeldet, wenn es nicht ankam. */
const RETRY_MS = [2_000, 15_000, 60_000];

/** Einen Server-Tisch zum Turniertisch machen. */
export function makeTurnierTable(table: SecretTable, code: string, info: TurnierTableInfo, store: TurnierStore, onError: (e: unknown) => void = () => undefined) {
  const send = (points: Record<string, number>, tries = 0): void =>
    void store.result(code, points).catch((e: unknown) => {
      if (tries < RETRY_MS.length) setTimeout(() => send(points, tries + 1), RETRY_MS[tries]);
      else onError(e);
    });
  table.onResult = (points) => send(points);
  table.setTurnier(new TurnierTisch(info, { who: (account) => store.who(account), now: () => Date.now() }));
}

/** So viele nicht beendete Turniere darf jemand gleichzeitig leiten. */
const OPEN_MAX = 10;
/** Spiele je Runde, solange nichts eingestellt ist: rund eine halbe Stunde am Tisch. */
const DEFAULT_ROUNDS: Record<TurnierGame, number> = { doppelkopf: 2, skat: 4, schafkopf: 2 };
const defaultSetup = (game: TurnierGame) => ({ rounds: DEFAULT_ROUNDS[game], level: 'mittel', tips: [], winChance: [] });
const codeOf = (x: unknown) =>
  String(x ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

interface Me {
  id: string;
  name: string;
}

export class Turniere implements TurnierStore {
  constructor(
    private sql: SqlLike,
    private io: {
      find(secret: string): Promise<Me | null>;
      /** Rangwerte der Konten im jeweiligen Spiel (für die Setzliste). */
      ratings(game: TurnierGame, ids: readonly string[]): Map<string, number>;
    },
    private random: () => number = Math.random,
  ) {
    for (const q of [
      `CREATE TABLE IF NOT EXISTS turniere (id TEXT PRIMARY KEY, state TEXT NOT NULL, t INTEGER NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS turnier_spieler (tid TEXT NOT NULL, who TEXT NOT NULL, PRIMARY KEY (tid, who))`,
      `CREATE INDEX IF NOT EXISTS turnier_spieler_who ON turnier_spieler (who)`,
      `CREATE TABLE IF NOT EXISTS turnier_tische (code TEXT PRIMARY KEY, tid TEXT NOT NULL)`,
    ])
      sql.exec(q);
  }

  private rows(q: string, ...b: unknown[]) {
    return this.sql.exec(q, ...b).toArray();
  }

  private find(id: string): Turnier | null {
    const r = this.rows(`SELECT state FROM turniere WHERE id = ?`, id)[0];
    if (!r) return null;
    const t = JSON.parse(String(r.state)) as Turnier;
    // Umbenannte Konten heißen auch hier neu.
    const names = new Map(this.rows(`SELECT a.id AS id, a.name AS name FROM turnier_spieler s JOIN accounts a ON a.id = s.who WHERE s.tid = ?`, id).map((x) => [String(x.id), String(x.name)]));
    return { ...t, players: t.players.map((p) => ({ ...p, name: names.get(p.id) ?? p.name })) };
  }

  private must(raw: unknown): Turnier {
    const t = this.find(codeOf(raw));
    if (!t) throw new LeagueError(404, 'Unter diesem Code gibt es kein Turnier.');
    return t;
  }

  private mustLead(raw: unknown, me: Me): Turnier {
    const t = this.must(raw);
    if (t.owner !== me.id) throw new LeagueError(403, 'Das kann nur die Turnierleitung.');
    return t;
  }

  private put(t: Turnier): Turnier {
    this.sql.exec(`INSERT INTO turniere (id, state, t) VALUES (?1, ?2, ?3) ON CONFLICT (id) DO UPDATE SET state = ?2, t = ?3`, t.id, JSON.stringify(t), Date.now());
    return t;
  }

  /** Ein Code, den weder eine Gruppe noch ein anderes Turnier oder dessen Tische benutzen. */
  private freeCode(): string {
    for (;;) {
      const c = randomCode(6);
      if (!this.rows(`SELECT 1 FROM groups WHERE code = ?1 UNION SELECT 1 FROM turniere WHERE id = ?1 UNION SELECT 1 FROM turnier_tische WHERE code = ?1`, c).length) return c;
    }
  }

  private drop(id: string) {
    this.sql.exec(`DELETE FROM turnier_tische WHERE tid = ?`, id);
    this.sql.exec(`DELETE FROM turnier_spieler WHERE tid = ?`, id);
    this.sql.exec(`DELETE FROM turniere WHERE id = ?`, id);
  }

  // ---------- Anlegen und anmelden ----------

  private create(me: Me, rawName: unknown, game: TurnierGame, now: number): Turnier {
    const name = String(rawName ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 30);
    if (!name) throw new LeagueError(400, 'Bitte einen Namen für das Turnier eingeben.');
    const open = this.list(me.id).filter((e) => e.state !== 'ende' && this.find(e.id)?.owner === me.id).length;
    if (open >= OPEN_MAX) throw new LeagueError(409, `Du leitest schon ${OPEN_MAX} offene Turniere. Beende oder lösche zuerst eines.`);
    const id = this.freeCode();
    this.sql.exec(`INSERT INTO turnier_spieler (tid, who) VALUES (?, ?)`, id, me.id);
    return this.put({ id, name, owner: me.id, game, setup: defaultSetup(game), rounds: 3, mode: 'finale', state: 'offen', players: [{ ...me }], played: [], created: now });
  }

  private join(me: Me, raw: unknown): Turnier {
    const t = this.must(raw);
    if (t.players.some((p) => p.id === me.id)) return t;
    if (t.state !== 'offen') throw new LeagueError(409, 'Das Turnier hat schon begonnen.');
    if (t.players.length >= TURNIER_PLAYERS.max) throw new LeagueError(409, `Mehr als ${TURNIER_PLAYERS.max} können nicht mitspielen.`);
    this.sql.exec(`INSERT INTO turnier_spieler (tid, who) VALUES (?, ?)`, t.id, me.id);
    return this.put({ ...t, players: [...t.players, { id: me.id, name: me.name }] });
  }

  /** Vor dem Start abmelden; danach aussteigen: Die Punkte bleiben, gesetzt wird man nicht mehr. */
  private leave(t: Turnier, who: string): Turnier | null {
    if (!t.players.some((p) => p.id === who)) throw new LeagueError(404, 'Wer das ist, weiß das Turnier nicht.');
    if (t.state === 'ende') return t;
    const players = t.state === 'offen' ? t.players.filter((p) => p.id !== who) : t.players.map((p) => (p.id === who ? { ...p, out: true } : p));
    if (t.state === 'offen') this.sql.exec(`DELETE FROM turnier_spieler WHERE tid = ? AND who = ?`, t.id, who);
    const left = players.filter((p) => !p.out);
    if (!left.length && t.state === 'offen') {
      this.drop(t.id);
      return null;
    }
    return this.put({ ...t, players, owner: t.owner === who && left.length ? left[0]!.id : t.owner });
  }

  // ---------- Einstellen und losen ----------

  private edit(t: Turnier, body: Record<string, unknown>): Turnier {
    if (t.state !== 'offen') throw new LeagueError(409, 'Nach dem Start lässt sich das nicht mehr ändern.');
    const next = { ...t };
    const game = turnierGame(body.game);
    if (game && game !== t.game) Object.assign(next, { game, setup: defaultSetup(game) });
    if (body.setup !== undefined) {
      const setup = cleanSetup(body.setup);
      if (!setup) throw new LeagueError(400, 'Diese Einstellungen gehen nicht.');
      // Für alle dasselbe: feste Tischgröße, und Hilfen einzelner Spieler gibt es im Turnier nicht.
      const { seats: _seats, variant: _variant, ...rest } = setup;
      next.setup = { ...rest, winChance: [], tips: next.game === 'doppelkopf' ? [] : setup.tips };
    }
    const rounds = Number(body.rounds);
    if (body.rounds !== undefined && Number.isInteger(rounds) && rounds >= TURNIER_ROUNDS.min && rounds <= TURNIER_ROUNDS.max) next.rounds = rounds;
    if (Object.hasOwn(TURNIER_MODES, String(body.mode))) next.mode = body.mode as TurnierMode;
    if (body.order === 'zufall') next.players = shuffle(t.players, this.random);
    else if (body.order === 'rangliste') {
      const known = this.io.ratings(next.game, t.players.map((p) => p.id));
      const rating = (p: Me) => known.get(p.id) ?? RATING_START;
      next.players = [...t.players].sort((a, b) => rating(b) - rating(a));
    } else if (Array.isArray(body.order)) {
      // Wer gerade erst dazukam und in der Liste noch fehlt, bleibt hinten.
      const at = (id: string) => ((i) => (i < 0 ? Infinity : i))((body.order as unknown[]).indexOf(id));
      next.players = [...t.players].sort((a, b) => (at(a.id) === at(b.id) ? 0 : at(a.id) - at(b.id)));
    }
    return this.put(next);
  }

  private nextRound(t: Turnier, now: number): Turnier {
    const tables = drawRound(t, this.random).map((players): TurnierTable => {
      const code = this.freeCode();
      this.sql.exec(`INSERT INTO turnier_tische (code, tid) VALUES (?, ?)`, code, t.id);
      return { code, players, done: false };
    });
    return { ...t, state: 'laeuft', played: [...t.played, { since: now, tables }] };
  }

  private start(t: Turnier, now: number): Turnier {
    if (t.state !== 'offen') return t;
    if (t.players.length < TURNIER_PLAYERS.min) throw new LeagueError(409, 'Es müssen mindestens zwei mitspielen.');
    return this.put(this.nextRound(t, now));
  }

  /** Einen Tisch der laufenden Runde abschließen; war es der letzte, folgt die nächste Runde oder die Siegerehrung. */
  private finish(t: Turnier, code: string, result: Partial<TurnierTable>, now: number): Turnier {
    const round = t.state === 'laeuft' ? t.played.at(-1)! : null;
    if (!round?.tables.some((x) => x.code === code && !x.done)) return t;
    const tables = round.tables.map((x) => (x.code === code ? { ...x, ...result, done: true } : x));
    const next: Turnier = { ...t, played: [...t.played.slice(0, -1), { ...round, tables }] };
    if (!tables.every((x) => x.done)) return this.put(next);
    // Sind fast alle ausgestiegen, ist das Turnier vorbei.
    const over = next.played.length >= next.rounds || next.players.filter((p) => !p.out).length < TURNIER_PLAYERS.min;
    return this.put(over ? { ...next, state: 'ende', ended: now } : this.nextRound(next, now));
  }

  /** Von der Turnierleitung: Tisch ohne Ergebnis beenden, damit es weitergehen kann. */
  private skip(t: Turnier, code: string, now: number): Turnier {
    const table = t.played.at(-1)?.tables.find((x) => x.code === code);
    return table ? this.finish(t, code, { skipped: true, points: Object.fromEntries(table.players.map((p) => [p, 0])) }, now) : t;
  }

  // ---------- Vom Tisch aus ----------

  private byTable(code: string): Turnier | null {
    const r = this.rows(`SELECT tid FROM turnier_tische WHERE code = ?`, code)[0];
    return r ? this.find(String(r.tid)) : null;
  }

  /** Der Tisch zu einem Code, solange dort noch gespielt werden soll. */
  async info(code: string): Promise<TurnierTableInfo | null> {
    const t = this.byTable(code);
    const round = t?.state === 'laeuft' ? t.played.at(-1)! : null;
    const i = round ? round.tables.findIndex((x) => x.code === code && !x.done) : -1;
    if (!t || !round || i < 0) return null;
    const name = new Map(t.players.map((p) => [p.id, p.name]));
    const players = round.tables[i]!.players.map((id) => ({ id, name: name.get(id) ?? '?' }));
    return { id: t.id, name: t.name, game: t.game, setup: { ...t.setup, seats: TABLE_SIZE[t.game] }, round: t.played.length, rounds: t.rounds, table: i + 1, since: round.since, players };
  }

  async who(account: string): Promise<string | null> {
    return (await this.io.find(account))?.id ?? null;
  }

  /** Ergebnis eines Tisches. Wer nicht kam, bekommt so viel wie der Schlechteste am Tisch, höchstens 0. */
  async result(code: string, points: Record<string, number>, now = Date.now()): Promise<void> {
    const t = this.byTable(code);
    const table = t?.played.at(-1)?.tables.find((x) => x.code === code);
    if (!t || !table) return;
    const played = table.players.filter((p) => typeof points[p] === 'number' && Number.isFinite(points[p]));
    const absent = table.players.filter((p) => !played.includes(p));
    const least = Math.min(0, ...played.map((p) => points[p]!));
    this.finish(t, code, { points: Object.fromEntries(table.players.map((p) => [p, played.includes(p) ? points[p]! : least])), ...(absent.length ? { absent } : {}) }, now);
  }

  /** Anfrage eines Tisches im Worker (nur intern erreichbar). */
  async call(op: string, args: unknown[]): Promise<unknown> {
    if (op === 'info') return this.info(String(args[0]));
    if (op === 'who') return this.who(String(args[0]));
    if (op !== 'result') throw new Error('Unbekannte Anfrage: ' + op);
    await this.result(String(args[0]), args[1] as Record<string, number>);
    return null;
  }

  // ---------- Anfragen der App ----------

  /** Die eigenen Turniere: laufende und offene zuerst, dann die neuesten. */
  private list(me: string): TurnierEntry[] {
    const all = this.rows(`SELECT tid FROM turnier_spieler WHERE who = ?`, me).flatMap((r) => this.find(String(r.tid)) ?? []);
    const live = (t: Turnier) => (t.state === 'ende' ? 0 : 1);
    return all
      .sort((a, b) => live(b) - live(a) || b.created - a.created)
      .map((t) => ({ id: t.id, name: t.name, game: t.game, state: t.state, round: t.played.length, rounds: t.rounds, players: t.players.length, waiting: myTable(t, me)?.table.done === false }));
  }

  /** `undefined`: keine Anfrage zu Turnieren. */
  handle(op: string, me: Me, body: Record<string, unknown>, now = Date.now()): unknown {
    switch (op) {
      case 'turniere':
        return { list: this.list(me.id) };
      case 'turnier':
        return this.must(body.id);
      case 'turnier-neu':
        return this.create(me, body.name, turnierGame(body.game) ?? 'doppelkopf', now);
      case 'turnier-beitreten':
        return this.join(me, body.id);
      case 'turnier-verlassen':
        return this.leave(this.must(body.id), me.id) ?? { gone: true };
      case 'turnier-entfernen':
        return this.leave(this.mustLead(body.id, me), String(body.player ?? '')) ?? { gone: true };
      case 'turnier-einstellen':
        return this.edit(this.mustLead(body.id, me), body);
      case 'turnier-start':
        return this.start(this.mustLead(body.id, me), now);
      case 'turnier-tisch-beenden':
        return this.skip(this.mustLead(body.id, me), codeOf(body.code), now);
      case 'turnier-loeschen':
        this.drop(this.mustLead(body.id, me).id);
        return { gone: true };
      default:
        return undefined;
    }
  }

  /** Konto gelöscht: Aus offenen Turnieren verschwindet es, in begonnenen bleiben die Punkte ohne Namen und Konto-Nummer. */
  forget(account: string): void {
    for (const r of this.rows(`SELECT tid FROM turnier_spieler WHERE who = ?`, account)) {
      const found = this.find(String(r.tid));
      const t = found && this.leave(found, account);
      if (!t || t.state === 'offen') continue;
      const ghost = `weg:${randomCode(10)}`;
      const swap = (id: string) => (id === account ? ghost : id);
      this.put({
        ...t,
        owner: swap(t.owner),
        players: t.players.map((p) => (p.id === account ? { id: ghost, name: 'Gelöschtes Konto', out: true } : p)),
        played: t.played.map((x) => ({
          ...x,
          tables: x.tables.map((y) => ({
            ...y,
            players: y.players.map(swap),
            ...(y.points ? { points: Object.fromEntries(Object.entries(y.points).map(([id, n]) => [swap(id), n])) } : {}),
            ...(y.absent ? { absent: y.absent.map(swap) } : {}),
          })),
        })),
      });
      this.sql.exec(`DELETE FROM turnier_spieler WHERE tid = ? AND who = ?`, t.id, account);
      // Ist niemand mehr mit Konto dabei, sieht das Turnier auch keiner mehr.
      if (!this.rows(`SELECT 1 FROM turnier_spieler WHERE tid = ? LIMIT 1`, t.id).length) this.drop(t.id);
    }
  }
}

/** Dieselben Anfragen über das Durable Object `RatingsStore`. */
export function remoteTurniere(stub: { fetch(url: string, init: RequestInit): Promise<{ ok: boolean; status: number; json(): Promise<unknown> }> }): TurnierStore {
  const call = async <T>(op: keyof TurnierStore, ...args: unknown[]): Promise<T> => {
    const r = await stub.fetch(`https://ratings/turnier/${op}`, { method: 'POST', body: JSON.stringify(args) });
    if (!r.ok) throw new Error(`Turnier ${op}: ${r.status}`);
    return (await r.json()) as T;
  };
  return { info: (code) => call('info', code), who: (account) => call('who', account), result: (code, points) => call('result', code, points) };
}
