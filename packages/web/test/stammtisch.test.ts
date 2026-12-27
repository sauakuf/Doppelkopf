import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { League } from '../../../server/league';
import { openSqlite } from '../../../server/sqlite-node';
import { makeStammtisch } from '../../../server/stammtisch';
import type { ToClient, ToHost } from '../src/net/protocol';
import { SecretTable } from '../src/net/secret-table';
import { cleanSetup, startProblem, toCardGame } from '../src/net/stammtisch';

type Lobby = Extract<ToClient, { t: 'lobby' }>;
type State = Extract<ToClient, { t: 'state' }>;

const clock = { set: (f: () => void, ms: number) => setTimeout(f, ms), clear: (id: unknown) => clearTimeout(id as never), now: () => Date.now() };
/** Der Server prüft Konten mit echter Verschlüsselung im Hintergrund, dafür hilft keine falsche Uhr. */
const realTimeout = setTimeout;
const flush = () => new Promise<void>((r) => void realTimeout(r, 30));

class Guest {
  got: ToClient[] = [];
  private msg: (t: string) => void = () => {};
  private gone: () => void = () => {};
  constructor(table: SecretTable, name: string, secret: string | null, watch = false) {
    table.connect({ send: (t) => void this.got.push((JSON.parse(t) as { data: ToClient }).data), close: () => this.gone(), onMessage: (cb) => (this.msg = cb), onClose: (cb) => (this.gone = cb) });
    if (secret) this.msg(JSON.stringify({ konto: secret }));
    this.send({ t: 'hello', name, token: 'tok-' + name, ...(watch ? { watch } : {}) });
  }
  send(data: ToHost) {
    this.msg(JSON.stringify({ data }));
  }
  drop() {
    this.gone();
  }
  leave() {
    this.send({ t: 'leave' });
    this.gone();
  }
  private last<T extends ToClient['t']>(t: T) {
    return this.got.filter((m) => m?.t === t).at(-1) as Extract<ToClient, { t: T }> | undefined;
  }
  get lobby() {
    return this.last('lobby') as Lobby;
  }
  get state() {
    return this.last('state') as State | undefined;
  }
  get me() {
    return this.last('welcome')!.player;
  }
}

async function setup() {
  const league = new League(openSqlite());
  const [till, anna, ben] = await Promise.all(['Till', 'Anna', 'Ben'].map((n) => league.createAccount(n)));
  const g = league.createGroup(till!.id, 'Donnerstag');
  league.joinGroup(anna!.id, g.code);
  const open = async () => {
    const info = (await league.tables.info(g.code))!;
    const t = new SecretTable(clock, undefined, undefined, undefined, toCardGame(info.game));
    makeStammtisch(t, info, league.tables);
    return t;
  };
  return { league, till: till!, anna: anna!, ben: ben!, g, open };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('Stammtisch', () => {
  it('zeigt, wer da ist, und bleibt offen, wenn der Erste geht', async () => {
    const { league, till, anna, g, open } = await setup();
    const table = await open();
    const t = new Guest(table, 'Till', till.secret);
    const a = new Guest(table, 'Anna', anna.secret);
    await flush();
    expect(league.tables.list(anna.id).tables).toMatchObject([{ name: 'Donnerstag', code: g.code, here: ['Till', 'Anna'], playing: false }]);
    expect(league.tables.list(anna.id).tables[0]!.members.sort()).toEqual(['Anna', 'Till']);
    t.leave();
    await flush();
    expect(a.lobby.names).toEqual(['Anna']);
    expect(a.me).toBe(0);
    expect(a.got.some((m) => m?.t === 'bye')).toBe(false);
    a.drop();
    await flush();
    expect(league.tables.list(till.id).tables[0]!.here).toEqual([]);
  });

  it('ändert Spiel und Hausregeln nur, wenn alle anwesenden Mitglieder zustimmen, und merkt sie sich', async () => {
    const { league, till, anna, ben, g, open } = await setup();
    const table = await open();
    const t = new Guest(table, 'Till', till.secret);
    await flush();
    t.send({ t: 'propose', game: 'maumau', setup: { rounds: 5, level: 'schwer', rules: { sayMau: true }, tips: [], winChance: [] } });
    // Allein beschließt man nichts.
    expect(t.lobby.stammtisch).toMatchObject({ game: 'doppelkopf', proposal: { by: 'Till', yes: [0], needed: [0] } });
    // Gäste stimmen nicht mit und können nichts vorschlagen oder ablehnen.
    const b = new Guest(table, 'Ben', ben.secret);
    await flush();
    b.send({ t: 'proposevote', yes: false });
    expect(t.lobby.stammtisch!.proposal).not.toBeNull();
    const a = new Guest(table, 'Anna', anna.secret);
    await flush();
    expect(a.lobby.stammtisch!.proposal).toMatchObject({ yes: [0], needed: [0, 2] });
    a.send({ t: 'proposevote', yes: true });
    await flush();
    expect(a.lobby).toMatchObject({ game: 'maumau', stammtisch: { game: 'maumau', proposal: null, setups: { maumau: { rounds: 5, level: 'schwer' } } } });
    expect(await league.tables.info(g.code)).toMatchObject({ game: 'maumau', setups: { maumau: { rounds: 5, rules: { sayMau: true } } } });
    // Zurück zu Doppelkopf: Anna lehnt ab.
    t.send({ t: 'propose', game: 'doppelkopf' });
    expect(a.lobby.stammtisch!.proposal).not.toBeNull();
    a.send({ t: 'proposevote', yes: false });
    expect(a.lobby.stammtisch).toMatchObject({ game: 'maumau', proposal: null });
    // Starten darf jeder, auch der Gast; es gelten die gespeicherten Einstellungen, nicht die der Nachricht.
    b.send({ t: 'start', rounds: 1, level: 'leicht' });
    expect((a.state!.table as unknown as { games: number }).games).toBe(5);
    expect(a.state!.stammtisch).toEqual({ name: 'Donnerstag', done: false });
    await flush();
    expect(league.tables.list(till.id).tables[0]!.playing).toBe(true);
    table.stop();
  });

  it('kehrt nach der Runde in den Warteraum zurück und zählt jede Runde einmal', async () => {
    const { league, till, anna, open, g } = await setup();
    const table = await open();
    const t = new Guest(table, 'Till', till.secret);
    const a = new Guest(table, 'Anna', anna.secret);
    await flush();
    t.send({ t: 'start', rounds: 1, level: 'mittel' });
    t.send({ t: 'again' });
    expect(table.room.started).toBe(true); // mitten im Spiel geht das nicht
    // Runde als beendet hinstellen, ohne sie auszuspielen: zweimal Till und Anna zusammen (ein Sieg), ein Solo von Anna.
    const deal = (scores: number[], winner: string, solo = false) => ({ seatPlayers: [0, 1, 2, 3], report: { contract: solo ? { type: 'solo', soloist: 1 } : { type: 'normal' }, result: { scoring: solo ? 'solo' : 'normal', parties: solo ? ['kontra', 're', 'kontra', 'kontra'] : ['re', 're', 'kontra', 'kontra'], winner, scores } } });
    const core = table.core!;
    const s = core.table.session;
    const finished = { ...s, finished: true, dealsDone: 3, totals: s.players.map((p, i) => (p.name === 'Anna' ? 7 : i === 0 ? -7 : 0)), games: [deal([2, 2, -2, -2], 're'), deal([-1, -1, 1, 1], 'kontra'), deal([-3, 9, -3, -3], 're', true)] as never };
    vi.spyOn(core as never as { changed(): void }, 'changed').mockImplementation(() => core.onChanged?.());
    core.onSessionFinished = null;
    (core as never as { set(t: unknown): void }).set({ ...core.table, session: finished });
    core.onChanged?.();
    await flush();
    const mine = () => league.tables.stats(g.id).games[0]!;
    expect(mine()).toMatchObject({ game: 'doppelkopf', rounds: 1 });
    expect(mine().players).toMatchObject([
      { name: 'Anna', points: 7, wins: 1, rounds: 1 },
      { name: 'Till', points: -7, wins: 0, rounds: 1 },
    ]);
    // Computer stehen bei den letzten Runden, nicht in der Summe.
    expect(mine().recent[0]!.players).toHaveLength(4);
    const { rekorde } = league.tables.rekorde(g.id).games[0]!;
    const first = (kind: string) => rekorde.find((r) => r.kind === kind)!.places[0];
    expect(first('sieg')).toMatchObject({ who: [{ name: 'Anna' }], value: 7, won: 7 });
    expect(first('soli')).toMatchObject({ who: [{ name: 'Anna' }], value: 1, won: 1 });
    expect(first('spiel')).toMatchObject({ who: [{ name: 'Anna' }], value: 9 });
    expect(first('duo')).toBeUndefined(); // erst ab 10 gemeinsamen Spielen
    a.send({ t: 'again' });
    await flush();
    expect(table.room.started).toBe(false);
    expect(t.lobby.names).toEqual(['Till', 'Anna']);
    t.send({ t: 'start', rounds: 1, level: 'mittel' });
    expect(table.core).not.toBeNull();
    expect(table.core).not.toBe(core);
    table.stop();
  });

  it('lässt geschlossen nur Mitglieder herein, auch mit Code und als Zuschauer', async () => {
    const { league, till, anna, ben, g, open } = await setup();
    let table = await open();
    const t = new Guest(table, 'Till', till.secret);
    const gast = new Guest(table, 'Gast', null);
    await flush();
    gast.send({ t: 'close', on: true }); // Gäste dürfen das nicht
    expect(t.lobby.stammtisch!.closed).toBe(false);
    t.send({ t: 'close', on: true });
    await flush();
    expect(t.lobby.stammtisch!.closed).toBe(true);
    const bye = (x: Guest) => x.got.find((m) => m?.t === 'bye');
    const b = new Guest(table, 'Ben', ben.secret);
    const fremd = new Guest(table, 'Fremd', null);
    const zu = new Guest(table, 'Zu', null, true);
    await flush();
    for (const x of [b, fremd, zu]) expect(bye(x)).toMatchObject({ text: expect.stringMatching(/geschlossen/) });
    expect(t.lobby.names).toEqual(['Till', 'Gast']);
    expect(t.lobby.watchers).toEqual([]);
    const a = new Guest(table, 'Anna', anna.secret);
    // Wer während der Prüfung schon wieder weg ist, bekommt keinen Platz.
    new Guest(table, 'Anna2', anna.secret).drop();
    // Wer schon am Tisch sitzt, kommt nach einem Abbruch zurück.
    gast.drop();
    const zurueck = new Guest(table, 'Gast', null);
    await flush();
    expect(t.lobby.names).toEqual(['Till', 'Gast', 'Anna']);
    expect(bye(zurueck)).toBeUndefined();
    expect(bye(a)).toBeUndefined();
    // Der Gruppe tritt auch niemand bei; Mitglieder stört das nicht.
    expect(() => league.joinGroup(ben.id, g.code)).toThrow(/geschlossen/);
    expect(league.joinGroup(anna.id, g.code).id).toBe(g.id);
    expect(league.tables.list(till.id).tables[0]!.closed).toBe(true);
    // Gilt auch am nächsten Abend, bis jemand wieder öffnet.
    table.stop();
    table = await open();
    const a2 = new Guest(table, 'Anna', anna.secret);
    const b2 = new Guest(table, 'Ben', ben.secret);
    await flush();
    expect(bye(b2)).toBeDefined();
    a2.send({ t: 'close', on: false });
    await flush();
    const b3 = new Guest(table, 'Ben', ben.secret);
    await flush();
    expect(b3.lobby.names).toEqual(['Anna', 'Ben']);
    expect(league.joinGroup(ben.id, g.code).id).toBe(g.id);
    table.stop();
  });

  it('zählt Entfernte am offenen Tisch nur noch als Gäste, auch bei einer laufenden Abstimmung', async () => {
    const { league, till, anna, ben, g, open } = await setup();
    league.joinGroup(ben.id, g.code);
    const table = await open();
    const [t, a, b] = [new Guest(table, 'Till', till.secret), new Guest(table, 'Anna', anna.secret), new Guest(table, 'Ben', ben.secret)];
    await flush();
    t.send({ t: 'propose', game: 'maumau' });
    await flush();
    expect(t.lobby.stammtisch!.proposal!.needed).toEqual([0, 1, 2]);
    for (const x of [till, anna]) league.mitglieder.vote(x.id, g.id, ben.id, true);
    a.send({ t: 'proposevote', yes: true });
    await flush();
    expect(t.lobby.stammtisch).toMatchObject({ game: 'maumau', proposal: null, present: [0, 1] });
    expect(b.lobby.names).toEqual(['Till', 'Anna', 'Ben']);
    table.stop();
  });

  it('prüft Einstellungen und Spielerzahl', () => {
    expect(cleanSetup('x')).toBeNull();
    expect(cleanSetup({ rounds: 4, level: 'mittel', rules: { x: 'y'.repeat(7000) } })).toBeNull();
    expect(cleanSetup({ rounds: 'viele', tips: [1, 'Till'], fremd: 1 })).toEqual({ rounds: 4, level: 'mittel', tips: ['Till'], winChance: [] });
    expect(startProblem('bauernskat', 3)).toMatch(/zu zweit/);
    expect(startProblem('skat', 5)).toMatch(/höchstens 4/);
    expect(startProblem('skat', 5, { rounds: 4, level: 'mittel', variant: 'fuenf-alle-spielen', tips: [], winChance: [] })).toBeNull();
    expect(startProblem('doppelkopf', 1)).toBeNull();
    expect(startProblem('dog', 1)).toMatch(/mindestens zwei/);
    expect(startProblem('dog', 7)).toMatch(/höchstens 6/);
  });

  it('ändert nach einer Abstimmung darüber Spiel und Hausregeln ohne Abstimmung, bis ein Mitglied das ausschaltet', async () => {
    const { league, till, anna, ben, g, open } = await setup();
    let table = await open();
    const t = new Guest(table, 'Till', till.secret);
    const b = new Guest(table, 'Ben', ben.secret);
    await flush();
    b.send({ t: 'switch', what: 'free', on: true }); // Gäste dürfen das nicht
    expect(t.lobby.stammtisch!.proposal).toBeNull();
    t.send({ t: 'switch', what: 'free', on: true });
    expect(t.lobby.stammtisch).toMatchObject({ switches: [], proposal: { turnOn: 'free', needed: [0] } });
    const a = new Guest(table, 'Anna', anna.secret);
    await flush();
    a.send({ t: 'proposevote', yes: true });
    await flush();
    expect(a.lobby.stammtisch).toMatchObject({ switches: ['free'], proposal: null, game: 'doppelkopf' });
    a.send({ t: 'propose', game: 'maumau', setup: { rounds: 5, level: 'schwer', tips: [], winChance: [] } });
    expect(t.lobby).toMatchObject({ game: 'maumau', stammtisch: { game: 'maumau', proposal: null, setups: { maumau: { rounds: 5 } } } });
    b.send({ t: 'propose', game: 'skat' });
    b.send({ t: 'switch', what: 'free', on: false });
    expect(t.lobby.stammtisch).toMatchObject({ game: 'maumau', switches: ['free'] });
    await flush();
    // Auch am nächsten Abend und allein, bis jemand ausschaltet.
    table.stop();
    table = await open();
    const t2 = new Guest(table, 'Till', till.secret);
    await flush();
    t2.send({ t: 'propose', game: 'doppelkopf' });
    expect(t2.lobby.stammtisch).toMatchObject({ game: 'doppelkopf', proposal: null });
    t2.send({ t: 'switch', what: 'free', on: false });
    t2.send({ t: 'propose', game: 'maumau' });
    expect(t2.lobby.stammtisch).toMatchObject({ game: 'doppelkopf', switches: [], proposal: { game: 'maumau' } });
    await flush();
    expect((await league.tables.info(g.code))!.switches).toEqual([]);
    table.stop();
  });

  it('lässt sich von jedem Mitglied umbenennen; Code, Mitglieder und offener Tisch bleiben', async () => {
    const { league, till, anna, ben, g, open } = await setup();
    const table = await open();
    const t = new Guest(table, 'Till', till.secret);
    await flush();
    await expect(league.handle('gruppe-name', { secret: ben.secret, group: g.id, name: 'Fremd' })).rejects.toThrow(/nicht in dieser Gruppe/);
    await expect(league.handle('gruppe-name', { secret: anna.secret, group: g.id, name: '  ' })).rejects.toThrow(/Gruppennamen/);
    const before = league.group(g.id)!;
    expect(await league.handle('gruppe-name', { secret: anna.secret, group: g.id, name: ' Freitag ' })).toEqual({ ...before, name: 'Freitag' });
    // Kommt jemand dazu, sehen alle am offenen Tisch den neuen Namen.
    const a = new Guest(table, 'Anna', anna.secret);
    await flush();
    for (const x of [t, a]) expect(x.lobby.stammtisch!.name).toBe('Freitag');
    table.stop();
  });

  it('bekommt von jedem Mitglied ein Aussehen, das alle sehen, auch im Spiel und am nächsten Abend', async () => {
    const { league, till, anna, ben, g, open } = await setup();
    const look = { shape: 'raute', symbol: 'fuchs', color: 'petrol', theme: 'nuss' } as const;
    const table = await open();
    const [t, a, b] = [new Guest(table, 'Till', till.secret), new Guest(table, 'Anna', anna.secret), new Guest(table, 'Ben', ben.secret)];
    await flush();
    expect(b.lobby.stammtisch).not.toHaveProperty('look');
    // Gäste dürfen nicht, und Unbekanntes wird nicht übernommen.
    b.send({ t: 'tablelook', look });
    t.send({ t: 'tablelook', look: { ...look, theme: 'marmor' } });
    await flush();
    expect(t.lobby.stammtisch).not.toHaveProperty('look');
    a.send({ t: 'tablelook', look });
    // Geht gleichzeitig jemand, dreht die Antwort des Servers das neue Aussehen nicht zurück.
    t.leave();
    await flush();
    for (const x of [a, b]) expect(x.lobby.stammtisch!.look).toEqual(look);
    expect(league.tables.list(till.id).tables[0]!.look).toEqual(look);
    b.send({ t: 'start', rounds: 1, level: 'mittel' });
    expect(b.state!.stammtisch).toEqual({ name: 'Donnerstag', done: false, look });
    table.stop();
    expect((await league.tables.info(g.code))!.look).toEqual(look);

    // Aus der Übersicht: Der offene Tisch übernimmt es, sobald jemand kommt.
    const next = await open();
    const a2 = new Guest(next, 'Anna', anna.secret);
    await flush();
    const ask = (secret: string, x: unknown) => league.handle('stammtisch-aussehen', { secret, group: g.id, look: x });
    await expect(ask(ben.secret, look)).rejects.toThrow(/nicht in dieser Gruppe/);
    await expect(ask(till.secret, { ...look, symbol: 'drache' })).rejects.toThrow(/kennt der Server nicht/);
    await ask(till.secret, { ...look, theme: null });
    new Guest(next, 'Till', till.secret);
    await flush();
    expect(a2.lobby.stammtisch!.look).toEqual({ ...look, theme: null });
    a2.send({ t: 'tablelook', look: null });
    await flush();
    expect(a2.lobby.stammtisch).not.toHaveProperty('look');
    expect(league.tables.list(till.id).tables[0]).not.toHaveProperty('look');
    next.stop();
  });

  it('gibt Tische und Statistik nur Mitgliedern', async () => {
    const { league, ben, till, g } = await setup();
    expect(await league.handle('stammtische', { secret: ben.secret })).toEqual({ tables: [] });
    await expect(league.handle('stammtisch-statistik', { secret: ben.secret, group: g.id })).rejects.toThrow(/nicht in dieser Gruppe/);
    expect(await league.handle('stammtisch-statistik', { secret: till.secret, group: g.id })).toEqual({ games: [] });
    await expect(league.handle('stammtisch-rekorde', { secret: ben.secret, group: g.id })).rejects.toThrow(/nicht in dieser Gruppe/);
    expect(await league.handle('stammtisch-rekorde', { secret: till.secret, group: g.id })).toEqual({ games: [] });
    await league.tables.save(g.id, 'skat', null, ben.secret);
    expect((await league.tables.info(g.code))!.game).toBe('doppelkopf');
  });
});
