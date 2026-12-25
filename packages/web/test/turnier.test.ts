import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { League } from '../../../server/league';
import { openSqlite } from '../../../server/sqlite-node';
import { makeTurnierTable } from '../../../server/turnier';
import type { ToClient, ToHost } from '../src/net/protocol';
import { SecretTable } from '../src/net/secret-table';
import { toCardGame } from '../src/net/stammtisch';
import { parseTurnierLink } from '../src/table-link';
import { TURNIER_WAIT_MS, type Turnier, type TurnierGame, type TurnierMode, bySeeds, drawRound, standings, tableSizes } from '../src/turnier';
import { turnierText } from '../src/turnier-image';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `s${i + 1}`);
/** Feste Zufallsfolge, damit ein Fehlschlag wiederholbar ist. */
const seeded = (s: number) => () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
const plan = (n: number, mode: TurnierMode, rounds: number, game: TurnierGame = 'doppelkopf') => ({ players: ids(n).map((id) => ({ id, name: id, out: false })), mode, rounds, game, played: [] as Turnier['played'] });
/** Eine Runde auslosen und mit diesen Punkten beenden. */
function play(t: ReturnType<typeof plan>, points: (id: string) => number, random = seeded(7)) {
  const tables = drawRound(t, random);
  t.played.push({ since: 0, tables: tables.map((players, i) => ({ code: `T${t.played.length}${i}`, players, done: true, points: Object.fromEntries(players.map((p) => [p, points(p)])) })) });
  return tables;
}

describe('Turnier: Auslosung', () => {
  it('verteilt Computer gleichmäßig auf die Tische', () => {
    expect(tableSizes(8, 4)).toEqual([4, 4]);
    expect(tableSizes(9, 4)).toEqual([3, 3, 3]);
    expect(tableSizes(10, 4)).toEqual([4, 3, 3]);
    expect(tableSizes(5, 3)).toEqual([3, 2]);
    expect(tableSizes(2, 4)).toEqual([2]);
  });

  it('setzt in der ersten Runde die Obersten an verschiedene Tische', () => {
    expect(bySeeds(ids(8), [4, 4])).toEqual([
      ['s1', 's4', 's5', 's8'],
      ['s2', 's3', 's6', 's7'],
    ]);
    for (let n = 2; n <= 64; n++) {
      const sizes = tableSizes(n, 4);
      const tables = bySeeds(ids(n), sizes);
      expect(tables.map((t) => t.length)).toEqual(sizes);
      expect(tables.flat().sort()).toEqual(ids(n).sort());
      const top = ids(n).slice(0, sizes.length);
      expect(tables.every((t) => t.filter((p) => top.includes(p)).length === 1)).toBe(true);
    }
  });

  it('bringt jede Runde neue Gegner', () => {
    // 16 Spieler, 5 Runden: Ideal trifft jeder jeden genau einmal. Erlaubt sind wenige Wiedersehen.
    const t = plan(16, 'neu', 5);
    for (let r = 0; r < 4; r++) play(t, () => 0);
    const met = new Map<string, number>();
    for (const { tables } of t.played) for (const x of tables) for (const a of x.players) for (const b of x.players) if (a < b) met.set(a + b, (met.get(a + b) ?? 0) + 1);
    expect(Math.max(...met.values())).toBeLessThanOrEqual(2);
    expect([...met.values()].filter((n) => n > 1).length).toBeLessThanOrEqual(12);
  });

  it('setzt nicht immer dieselben an den Tisch mit Computern', () => {
    const t = plan(7, 'neu', 6);
    for (let r = 0; r < 6; r++) play(t, () => 0);
    const short = ids(7).map((p) => t.played.filter((x) => x.tables.some((y) => y.players.length < 4 && y.players.includes(p))).length);
    expect(Math.max(...short) - Math.min(...short)).toBeLessThanOrEqual(2);
  });

  it('setzt im Finale und nach Zwischenstand die Besten zusammen, ohne Ausgestiegene', () => {
    const score = (id: string) => Number(id.slice(1)); // s8 ist der Beste
    const t = plan(8, 'finale', 3);
    play(t, score);
    play(t, score);
    expect(drawRound(t)[0]).toEqual(['s8', 's7', 's6', 's5']);
    t.players[7]!.out = true;
    expect(drawRound(t)).toEqual([['s7', 's6', 's5', 's4'], ['s3', 's2', 's1']]);
    const u = plan(6, 'stand', 4, 'skat');
    play(u, score);
    expect(drawRound(u)[0]).toEqual(['s6', 's5', 's4']);
  });
});

describe('Turnier: Gesamtwertung', () => {
  const table = (points: Record<string, number>, more = {}) => ({ code: '', players: Object.keys(points), done: true, points, ...more });
  const rows = (...rounds: ReturnType<typeof table>[][]) => standings({ players: ids(4).map((id) => ({ id, name: id })), played: rounds.map((tables) => ({ since: 0, tables })) });

  it('zählt Punkte, dann gewonnene Tische, dann die beste Runde; sonst teilen sich zwei den Platz', () => {
    const r = rows([table({ s1: 0.1, s2: 5, s3: -5, s4: 0 })], [table({ s1: 0.2, s2: -4.7, s3: 5.3, s4: 0.3 })]);
    // Alle bei 0,3: s2 und s3 haben je einen Tisch gewonnen, s3 hat die bessere Runde.
    expect(r.map((x) => [x.id, x.place, x.points, x.wins])).toEqual([
      ['s3', 1, 0.3, 1],
      ['s2', 2, 0.3, 1],
      ['s4', 3, 0.3, 0],
      ['s1', 4, 0.3, 0],
    ]);
    const tie = rows([table({ s1: 2, s2: 2, s3: -2, s4: -2 })]);
    expect(tie.map((x) => x.place)).toEqual([1, 1, 3, 3]);
  });

  it('gibt für Abwesende und ohne Ergebnis beendete Tische keinen Tischsieg', () => {
    expect(rows([table({ s1: 0, s2: 0 }, { skipped: true })], [table({ s1: 0, s2: -3 }, { absent: ['s1'] })]).map((x) => x.wins)).toEqual([0, 0, 0, 0]);
    // Noch nicht gespielt ist etwas anderes als 0 Punkte.
    expect(rows([table({ s1: 0 })])[0]!.rounds).toEqual([0]);
    expect(rows([table({ s1: 0 })]).find((x) => x.id === 's2')!.rounds).toEqual([null]);
  });

  it('liest den Link', () => {
    expect(parseTurnierLink('Spiel mit! https://dk.test/?turnier=abcdef\nOder …')).toBe('ABCDEF');
    expect(parseTurnierLink('https://dk.test/?tisch=ABCDEF')).toBeNull();
  });
});

const clock = { set: (f: () => void, ms: number) => setTimeout(f, ms), clear: (id: unknown) => clearTimeout(id as never), now: () => Date.now() };
/** Der Server prüft Konten mit echter Verschlüsselung im Hintergrund, dafür hilft keine falsche Uhr. */
const realTimeout = setTimeout;
const flush = () => new Promise<void>((r) => void realTimeout(r, 30));

class Guest {
  got: ToClient[] = [];
  private msg: (t: string) => void = () => {};
  private gone: () => void = () => {};
  constructor(table: SecretTable, secret: string | null, token: string, watch = false) {
    table.connect({ send: (t) => void this.got.push((JSON.parse(t) as { data: ToClient }).data), close: () => this.gone(), onMessage: (cb) => (this.msg = cb), onClose: (cb) => (this.gone = cb) });
    if (secret) this.msg(JSON.stringify({ konto: secret }));
    this.send({ t: 'hello', name: 'egal', token, ...(watch ? { watch } : {}) });
  }
  send(data: ToHost) {
    this.msg(JSON.stringify({ data }));
  }
  drop() {
    this.gone();
  }
  last<T extends ToClient['t']>(t: T) {
    return this.got.filter((m) => m?.t === t).at(-1) as Extract<ToClient, { t: T }> | undefined;
  }
}

/**
 * Kommt an den Tisch und wartet, bis er dort sitzt. Plätze gibt es in der Reihenfolge der Ankunft, und die Kontoprüfung
 * dauert verschieden lang: Wer gleichzeitig kommt, sitzt mal so, mal so.
 */
async function arrive(table: SecretTable, secret: string, token: string) {
  const g = new Guest(table, secret, token);
  // Nicht mit vi.waitFor: Das stellt die falsche Uhr weiter, und an ihr hängt die Wartezeit des Tisches.
  for (let i = 0; i < 50 && !g.last('welcome'); i++) await flush();
  expect(g.last('welcome')).toBeDefined();
  return g;
}

async function setup(n: number, game: TurnierGame = 'doppelkopf') {
  const league = new League(openSqlite());
  const people: { id: string; name: string; secret: string }[] = [];
  for (let i = 0; i < n; i++) people.push(await league.createAccount(`P${i + 1}`));
  const ask = (i: number, op: string, body: Record<string, unknown> = {}) => league.handle(op, { secret: people[i]!.secret, ...body }) as Promise<Turnier>;
  const { id } = await ask(0, 'turnier-neu', { name: ' Weihnachts  turnier ', game });
  for (let i = 1; i < n; i++) await ask(i, 'turnier-beitreten', { id });
  const get = () => ask(0, 'turnier', { id });
  const open = async (code: string) => {
    const info = (await league.turniere.info(code))!;
    const t = new SecretTable(clock, undefined, undefined, undefined, toCardGame(info.game));
    makeTurnierTable(t, code, info, league.turniere);
    return t;
  };
  return { league, people, ask, id, get, open };
}

/** Die Runde am Tisch als beendet hinstellen, ohne sie auszuspielen. */
function finish(table: SecretTable, points: (name: string) => number) {
  const core = table.core!;
  const s = core.table.session;
  vi.spyOn(core as never as { changed(): void }, 'changed').mockImplementation(() => core.onChanged?.());
  core.onSessionFinished = null;
  (core as never as { set(t: unknown): void }).set({ ...core.table, session: { ...s, finished: true, totals: s.players.map((p) => points(p.name)) } });
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('Turnier auf dem Server', () => {
  it('Anmeldung, Einstellungen und Start: nur die Leitung ändert, danach kommt niemand mehr dazu', async () => {
    const { league, people, ask, id, get } = await setup(5);
    expect(await get()).toMatchObject({ name: 'Weihnachts turnier', state: 'offen', owner: people[0]!.id, players: ['P1', 'P2', 'P3', 'P4', 'P5'].map((name) => ({ name })) });
    await expect(ask(1, 'turnier-einstellen', { id, rounds: 2 })).rejects.toThrow(/Turnierleitung/);
    await expect(ask(1, 'turnier-start', { id })).rejects.toThrow(/Turnierleitung/);
    const order = [4, 2, 0, 1, 3].map((i) => people[i]!.id);
    await ask(0, 'turnier-einstellen', { id, rounds: 2, mode: 'stand', order: order.slice(0, 4), setup: { rounds: 1, level: 'schwer', seats: 7, tips: ['P1'], winChance: ['P1'], rules: { x: 1 } } });
    let t = await get();
    expect(t.players.map((p) => p.id)).toEqual(order);
    // Hilfen für Einzelne und eine andere Tischgröße gibt es im Turnier nicht.
    expect(t).toMatchObject({ rounds: 2, mode: 'stand', setup: { rounds: 1, level: 'schwer', tips: [], winChance: [], rules: { x: 1 } } });
    expect(t.setup.seats).toBeUndefined();
    await ask(0, 'turnier-einstellen', { id, rounds: 99, mode: 'constructor', game: 'maumau' });
    expect(await get()).toMatchObject({ rounds: 2, mode: 'stand', game: 'doppelkopf' });
    // Rangliste: P3 hat den besten Wert, wer noch nicht gespielt hat, zählt mit dem Startwert.
    (league as never as { sql: { exec(q: string, ...b: unknown[]): void } }).sql.exec(`INSERT INTO score VALUES ('global', ?, 150, 3), ('global', ?, 90, 3)`, people[2]!.id, people[4]!.id);
    await ask(0, 'turnier-einstellen', { id, order: 'rangliste' });
    t = await get();
    expect([t.players[0]!.name, t.players[4]!.name]).toEqual(['P3', 'P5']);
    await ask(4, 'turnier-verlassen', { id });
    await ask(0, 'turnier-start', { id });
    t = await get();
    expect(t.state).toBe('laeuft');
    expect(t.played[0]!.tables).toHaveLength(1);
    await expect(ask(4, 'turnier-beitreten', { id })).rejects.toThrow(/schon begonnen/);
    await expect(ask(0, 'turnier-einstellen', { id, rounds: 3 })).rejects.toThrow(/Nach dem Start/);
    expect(await league.handle('turniere', { secret: people[1]!.secret })).toMatchObject({ list: [{ id, state: 'laeuft', round: 1, players: 4, waiting: true }] });
  });

  it('Tisch: nur Gesetzte, beginnt von selbst, meldet Punkte; danach nächste Runde und Sieger', async () => {
    const { people, ask, id, get, open, league } = await setup(8);
    await ask(0, 'turnier-einstellen', { id, rounds: 2, mode: 'stand' });
    await ask(0, 'turnier-start', { id });
    let t = await get();
    const [one, two] = t.played[0]!.tables;
    expect(one!.players).toEqual([0, 3, 4, 7].map((i) => people[i]!.id));
    const table = await open(one!.code);
    const at: Guest[] = [];
    for (const i of [0, 3, 4]) at.push(await arrive(table, people[i]!.secret, `tok${i}`));
    const stranger = new Guest(table, people[1]!.secret, 'tok1');
    const nobody = new Guest(table, null, 'tokx');
    const watcher = new Guest(table, people[1]!.secret, 'tok1', true);
    await flush();
    for (const x of [stranger, nobody]) expect(x.last('bye')).toMatchObject({ text: expect.stringMatching(/andere/), mayWatch: true });
    expect(watcher.last('welcome')!.player).toBe(-1);
    // Es zählt der Name des Kontos, nicht der eingetippte.
    expect(at[0]!.last('lobby')).toMatchObject({ names: ['P1', 'P4', 'P5'], turnier: { round: 1, rounds: 2, table: 1, missing: ['P8'], waitMs: TURNIER_WAIT_MS } });
    at[0]!.send({ t: 'start', rounds: 1, level: 'mittel' });
    expect(table.room.started).toBe(false);
    // P4 kommt mit einem anderen Gerät: derselbe Platz.
    const other = new Guest(table, people[3]!.secret, 'neu');
    await flush();
    expect(at[0]!.last('lobby')!.names).toEqual(['P1', 'P4', 'P5']);
    expect(other.last('welcome')!.player).toBe(1);
    new Guest(table, people[7]!.secret, 'tok7');
    await flush();
    expect(table.room.started).toBe(true);
    expect(table.core!.table.session.players.map((p) => [p.name, !!p.computer])).toEqual([['P1', false], ['P4', false], ['P5', false], ['P8', false]]);
    expect(at[0]!.last('state')!.turnier).toMatchObject({ id, round: 1, done: false });
    // Weiterspielen gibt es im Turnier nicht, und wer zuschaut, bekommt keinen Platz angeboten.
    expect(watcher.last('state')!.joining).toBeUndefined();
    finish(table, (n) => ({ P1: -6, P4: 1, P5: 2, P8: 3 })[n]!);
    at[0]!.send({ t: 'more', rounds: 4 });
    expect(table.core!.table.session.more).toBeUndefined();
    await flush();
    t = await get();
    expect(t.played).toHaveLength(1);
    expect(t.played[0]!.tables[0]).toMatchObject({ done: true, points: { [people[7]!.id]: 3, [people[0]!.id]: -6 } });
    // Ein fertiger Tisch öffnet nicht noch einmal, und ein zweites Ergebnis zählt nicht.
    expect(await league.turniere.info(one!.code)).toBeNull();
    await league.turniere.result(one!.code, { [people[0]!.id]: 99 });
    expect((await get()).played[0]!.tables[0]!.points![people[0]!.id]).toBe(-6);
    await league.turniere.result(two!.code, Object.fromEntries(two!.players.map((p, i) => [p, [10, -10, 4, -4][i]!])));
    t = await get();
    expect(t.played).toHaveLength(2);
    // Nach Zwischenstand: P2 (10), P6 (4), P8 (3), P5 (2) an Tisch 1.
    expect(t.played[1]!.tables[0]!.players.map((p) => people.findIndex((x) => x.id === p))).toEqual([1, 5, 7, 4]);
    for (const x of t.played[1]!.tables) await league.turniere.result(x.code, Object.fromEntries(x.players.map((p) => [p, 0])));
    t = await get();
    expect(t.state).toBe('ende');
    expect(turnierText(t)).toMatch(/^Weihnachts turnier: P2 gewinnt das Turnier\. 1\. P2 \+10, 2\. P6 \+4/);
    table.stop();
  });

  it('fängt nach der Wartezeit ohne Fehlende an; wer später kommt, übernimmt einen Computer', async () => {
    const { people, ask, id, get, open } = await setup(3);
    await ask(0, 'turnier-einstellen', { id, rounds: 1 });
    await ask(0, 'turnier-start', { id });
    const { code } = (await get()).played[0]!.tables[0]!;
    const table = await open(code);
    const a = new Guest(table, people[0]!.secret, 'a');
    await flush();
    await vi.advanceTimersByTimeAsync(TURNIER_WAIT_MS);
    a.send({ t: 'start', rounds: 1, level: 'mittel' });
    expect(table.room.started).toBe(true);
    const b = new Guest(table, people[1]!.secret, 'b');
    await flush();
    expect(b.last('waiting')).toBeDefined();
    const w = new Guest(table, null, 'w', true);
    await flush();
    w.send({ t: 'join', on: true });
    expect(w.last('state')!.joining).toBeUndefined();
    // Beim nächsten Geben sitzt P2 am Tisch; P3 kommt gar nicht.
    table.room.dealt(true);
    table.room.dealt(false);
    expect(b.last('welcome')!.player).toBe(1);
    finish(table, (n) => ({ P1: 5, P2: -7 })[n] ?? 1);
    await flush();
    const t = await get();
    expect(t.state).toBe('ende');
    const [p1, p2, p3] = people.map((p) => p.id);
    expect(t.played[0]!.tables[0]).toMatchObject({ points: { [p1!]: 5, [p2!]: -7, [p3!]: -7 }, absent: [p3] });
    const late = new Guest(table, people[2]!.secret, 'c');
    await flush();
    expect(late.last('bye')!.text).toMatch(/schon zu Ende/);
    table.stop();
  });

  it('übersteht einen Neustart des Tisches und meldet ein Ergebnis noch einmal, wenn es nicht ankam', async () => {
    const { people, ask, id, get, open, league } = await setup(4);
    await ask(0, 'turnier-einstellen', { id, rounds: 1 });
    await ask(0, 'turnier-start', { id });
    const { code } = (await get()).played[0]!.tables[0]!;
    const info = (await league.turniere.info(code))!;
    const first = await open(code);
    // Nicht in der Reihenfolge der Setzliste: Platz und Punkte müssen trotzdem beim Richtigen landen.
    for (const i of [3, 0, 1, 2]) await arrive(first, people[i]!.secret, `t${i}`);
    expect(first.core!.table.session.players.map((p) => p.name)).toEqual(['P4', 'P1', 'P2', 'P3']);
    const saved = JSON.parse(JSON.stringify(first.snapshot())) as NonNullable<ReturnType<SecretTable['snapshot']>>;
    first.stop();
    const table = SecretTable.restore(saved, clock);
    let fail = true;
    const store = {
      info: (c: string) => league.turniere.info(c),
      who: (a: string) => league.turniere.who(a),
      result: (c: string, p: Record<string, number>) => (fail ? Promise.reject(new Error('weg')) : league.turniere.result(c, p)),
    };
    makeTurnierTable(table, code, info, store);
    const back = new Guest(table, people[2]!.secret, 't2');
    expect(back.last('welcome')!.player).toBe(3);
    finish(table, (n) => ({ P1: 1, P2: 2, P3: 3, P4: -6 })[n]!);
    await flush();
    expect((await get()).state).toBe('laeuft');
    fail = false;
    await vi.advanceTimersByTimeAsync(2_000);
    await flush();
    expect(await get()).toMatchObject({ state: 'ende', played: [{ tables: [{ points: Object.fromEntries(people.map((p, i) => [p.id, [1, 2, 3, -6][i]])) }] }] });
    table.stop();
  });

  it('Leitung beendet einen Tisch ohne Ergebnis, Aussteigen und Löschen des Kontos', async () => {
    const { people, ask, id, get, league } = await setup(5, 'skat');
    await ask(0, 'turnier-start', { id });
    let t = await get();
    expect(t.played[0]!.tables.map((x) => x.players.length)).toEqual([3, 2]);
    const [a, b] = t.played[0]!.tables;
    await expect(ask(1, 'turnier-tisch-beenden', { id, code: a!.code })).rejects.toThrow(/Turnierleitung/);
    await ask(0, 'turnier-tisch-beenden', { id, code: a!.code });
    expect((await get()).played[0]!.tables[0]).toMatchObject({ done: true, skipped: true });
    // Die Leitung steigt aus: Sie geht an den Nächsten über, die Punkte bleiben.
    await ask(0, 'turnier-verlassen', { id });
    t = await ask(1, 'turnier', { id });
    expect(t).toMatchObject({ owner: people[1]!.id, players: [{ out: true }, {}, {}, {}, {}] });
    await league.turniere.result(b!.code, Object.fromEntries(b!.players.map((p, i) => [p, i])));
    t = await get();
    expect(t.played[1]!.tables.flatMap((x) => x.players)).not.toContain(people[0]!.id);
    await league.handle('konto-loeschen', { secret: people[0]!.secret });
    t = await ask(1, 'turnier', { id });
    const text = JSON.stringify(t);
    expect(text).not.toContain(people[0]!.id);
    expect(text).not.toContain('"P1"');
    expect(t.players[0]).toMatchObject({ name: 'Gelöschtes Konto', out: true });
    // Name geändert: gilt auch hier.
    await league.handle('konto-name', { secret: people[2]!.secret, name: 'Paula' });
    expect((await ask(1, 'turnier', { id })).players[2]!.name).toBe('Paula');
    await ask(1, 'turnier-loeschen', { id });
    await expect(ask(1, 'turnier', { id })).rejects.toThrow(/kein Turnier/);
  });
});
