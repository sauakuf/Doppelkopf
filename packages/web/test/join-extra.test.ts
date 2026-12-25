import { describe, expect, it } from 'vitest';
import { type GameAction, type Seat, botAction, dealsToFullRound, ownShares, totalDeals } from '@doppelkopf/engine';
import { type FinishedGame, SecretTable, type SocketLike } from '../src/net/secret-table';
import type { ToClient } from '../src/net/protocol';
import { actorOf, addSeat, newOnlineTable } from '../src/table-logic';
import { sessionId, sessionToYear } from '../src/year';

/** Am laufenden Tisch sitzen nur Menschen: Ein Weiterer kommt mit Zustimmung aller ab dem nächsten Geben dazu. */
const clock = { set: () => 0, clear: () => {}, now: () => 0 };
const FOUR = ['Till', 'Anna', 'Cleo', 'Dora'];

type Of<T extends ToClient['t']> = Extract<ToClient, { t: T }>;

function connect(table: SecretTable, name: string, extra: object = {}) {
  const toServer: ((t: string) => void)[] = [];
  const closers: (() => void)[] = [];
  const got: ToClient[] = [];
  const ws: SocketLike = {
    send: (t) => {
      const m = JSON.parse(t) as { data?: ToClient };
      if (m.data) got.push(m.data);
    },
    close: () => closers.forEach((f) => f()),
    onMessage: (cb) => toServer.push(cb),
    onClose: (cb) => closers.push(cb),
  };
  table.connect(ws);
  const send = (data: unknown) => toServer.forEach((f) => f(JSON.stringify({ data })));
  send({ t: 'hello', name, token: `token-${name}`, ...extra });
  const last = <T extends ToClient['t']>(t: T) => got.filter((m) => m.t === t).at(-1) as Of<T> | undefined;
  return { got, send, last, close: () => ws.close() };
}
type Person = ReturnType<typeof connect>;

function open(names = FOUR, start: object = {}, onGame?: (g: FinishedGame) => void) {
  const table = new SecretTable(clock, onGame);
  const people = names.map((n) => connect(table, n));
  people[0]!.send({ t: 'start', rounds: 1, level: 'leicht', ...start });
  return { table, people };
}

/** Das laufende Spiel zu Ende spielen (alle ziehen wie ein Computer) und, wenn gewünscht, das nächste geben. */
function finishGame(table: SecretTable) {
  const { act } = (table.room as unknown as { handlers: { act(p: number, a: GameAction): void } }).handlers;
  for (let i = 0; i < 600; i++) {
    const t = table.core!.table;
    if (t.game.phase === 'finished') return;
    const seat = actorOf(t.game)! as Seat;
    act(t.next.seatPlayers[seat]!, botAction(t.game, seat, 'leicht')!);
  }
  throw new Error('Spielende nicht erreicht');
}
const nextDeal = (table: SecretTable, people: Person[]) => people.forEach((p) => p.send({ t: 'ready', game: table.core!.table.session.games.length }));
const session = (table: SecretTable) => table.core!.table.session;
const yes = (people: Person[]) => people.forEach((p) => p.send({ t: 'joinvote', yes: true }));

describe('Ein Fünfter kommt dazu', () => {
  it('stimmen alle zu, spielt er ab dem nächsten Geben mit und beginnt bei 0', () => {
    const finished: FinishedGame[] = [];
    const { table, people } = open(FOUR, {}, (g) => finished.push(g));
    const ben = connect(table, 'Ben');
    expect(ben.last('bye')).toBeUndefined();
    expect(ben.last('waiting')).toMatchObject({ extra: 'gefragt', now: 'nein', open: FOUR });
    expect(people[1]!.last('state')!.joins).toEqual({ next: [], vote: { name: 'Ben', seat: -1, yes: [], needed: [0, 1, 2, 3] } });

    yes(people.slice(0, 3));
    expect(ben.last('waiting')).toMatchObject({ extra: 'gefragt', open: ['Dora'] });
    // Die Abstimmung läuft über das Spielende hinaus weiter.
    finishGame(table);
    expect(ben.last('waiting')).toMatchObject({ extra: 'gefragt', over: true });
    yes(people.slice(3));
    expect(ben.last('waiting')).toMatchObject({ extra: 'ja' });
    expect(people[0]!.last('state')!.joins).toEqual({ next: [{ name: 'Ben', seat: -1 }], vote: null });
    expect(session(table).players).toHaveLength(4);

    const before = session(table);
    nextDeal(table, people);
    const s = session(table);
    expect(s.players.map((p) => p.name)).toEqual([...FOUR, 'Ben']);
    expect(s.totals[4]).toBe(0);
    expect(s.games).toHaveLength(before.games.length + 1);
    expect(ben.last('welcome')).toMatchObject({ player: 4 });
    expect(people[0]!.last('state')!.joins).toBeUndefined();
    const { seatPlayers } = table.core!.table.next;
    expect(new Set(seatPlayers).size).toBe(4);
    expect(ben.last('state')!.table.next.seatPlayers).toEqual(seatPlayers);

    for (let i = 0; i < 40 && !session(table).finished; i++) {
      finishGame(table);
      nextDeal(table, [...people, ben]);
    }
    const end = session(table);
    expect(end.finished).toBe(true);
    expect(end.totals.reduce((a, b) => a + b, 0)).toBeCloseTo(0);
    expect(end.penalties.some((p) => p.player === 4 && p.reason === 'pflichtsolo-fehlt')).toBe(false);
    expect(finished[0]!.keys[4]).toBe('Ben');
    expect(finished[0]!.computer).toEqual([false, false, false, false, false]);
    expect(finished[0]!.shares![4]).toBeLessThanOrEqual(1);
    ben.close();
    expect(connect(table, 'Ben').last('welcome')).toMatchObject({ player: 4 });
  });

  it('ein Nein genügt: abgewiesen, Zuschauen geht, und nach dem nächsten Geben darf er noch einmal fragen', () => {
    const { table, people } = open();
    const ben = connect(table, 'Ben');
    yes(people.slice(0, 2));
    people[2]!.send({ t: 'joinvote', yes: false });
    expect(ben.last('bye')).toMatchObject({ mayWatch: true });
    expect(ben.last('bye')!.text).toContain('nicht alle am Tisch einverstanden');
    expect(people[0]!.last('state')!.joins).toBeUndefined();
    expect(connect(table, 'Ben').last('waiting')).toBeUndefined();
    finishGame(table);
    nextDeal(table, people);
    expect(session(table).players).toHaveLength(4);
    expect(connect(table, 'Ben').last('waiting')).toMatchObject({ extra: 'gefragt' });
  });

  it('wer keine Verbindung hat, hält die Abstimmung nicht auf', () => {
    const { table, people } = open();
    const ben = connect(table, 'Ben');
    yes(people.slice(0, 3));
    people[3]!.close();
    expect(ben.last('waiting')).toMatchObject({ extra: 'ja' });
    // Kommt er zurück, bleibt es bei der Zustimmung.
    connect(table, 'Dora');
    expect(ben.last('waiting')).toMatchObject({ extra: 'ja' });
    expect(ben.last('bye')).toBeUndefined();
  });

  it('nach der Zustimmung kurz getrennt: Es braucht keine zweite Abstimmung', () => {
    const { table, people } = open();
    const ben = connect(table, 'Ben');
    yes(people);
    ben.close();
    expect(connect(table, 'Ben').last('waiting')).toMatchObject({ extra: 'ja' });
  });

  it('zwei auf einmal: nacheinander abgestimmt, dann zu sechst; ohne Zustimmung bleibt der Zweite draußen', () => {
    const { table, people } = open();
    const ben = connect(table, 'Ben');
    const eva = connect(table, 'Eva');
    expect(eva.last('waiting')).toMatchObject({ extra: 'wartet' });
    yes(people);
    expect(ben.last('waiting')).toMatchObject({ extra: 'ja' });
    expect(eva.last('waiting')).toMatchObject({ extra: 'gefragt' });
    finishGame(table);
    nextDeal(table, people);
    expect(session(table).players).toHaveLength(5);
    // Die Abstimmung über Eva läuft weiter, jetzt stimmt Ben mit ab.
    expect(eva.last('waiting')).toMatchObject({ extra: 'gefragt' });
    yes([...people, ben]);
    finishGame(table);
    nextDeal(table, [...people, ben]);
    expect(session(table).players.map((p) => p.name)).toEqual([...FOUR, 'Ben', 'Eva']);
  });

  it('höchstens sieben am Tisch', () => {
    const { table } = open([...FOUR, 'Emil', 'Finn', 'Gerd']);
    const ben = connect(table, 'Ben');
    expect(ben.last('bye')!.text).toContain('Das Spiel läuft schon');
  });

  it('sitzt noch ein Computer am Tisch, geht der an den Ersten, und erst der Nächste braucht die Zustimmung', () => {
    const { table, people } = open(FOUR.slice(0, 3));
    const ben = connect(table, 'Ben');
    const eva = connect(table, 'Eva');
    expect(ben.last('waiting')!.extra).toBeUndefined();
    expect(eva.last('waiting')).toMatchObject({ extra: 'gefragt' });
    // Geht Ben, bekommt Eva den Computerplatz ohne Abstimmung.
    ben.close();
    expect(eva.last('waiting')!.extra).toBeUndefined();
    expect(people[0]!.last('state')!.joins).toEqual({ next: [{ name: 'Eva', seat: 3 }], vote: null });
  });

  it('Zuschauer fragen vom Tisch aus; nach einem Nein schauen sie weiter zu', () => {
    const { table, people } = open();
    const ben = connect(table, 'Ben', { watch: true });
    expect(ben.last('state')).toMatchObject({ joining: false, joinExtra: 'fragen' });
    ben.send({ t: 'join', on: true });
    expect(ben.last('state')).toMatchObject({ joining: true, joinExtra: 'fragen' });
    people[1]!.send({ t: 'joinvote', yes: false });
    expect(ben.last('bye')).toBeUndefined();
    expect(ben.last('state')!.joinExtra).toBe('nein');
    expect(ben.last('state')!.joining).toBeUndefined();
    ben.send({ t: 'join', on: true });
    expect(people[0]!.last('state')!.joins).toBeUndefined();
    finishGame(table);
    nextDeal(table, people);
    ben.send({ t: 'join', on: true });
    yes(people);
    expect(ben.last('state')!.joining).toBe(true);
    expect(ben.last('state')!.joinExtra).toBeUndefined();
    finishGame(table);
    nextDeal(table, people);
    expect(ben.last('welcome')).toMatchObject({ player: 4 });
    expect(table.room.watchers).toHaveLength(0);
  });

  it('übersteht einen Neustart des Servers', () => {
    const { table, people } = open();
    connect(table, 'Ben');
    yes(people);
    finishGame(table);
    nextDeal(table, people);
    const again = SecretTable.restore(JSON.parse(JSON.stringify(table.snapshot())), clock);
    expect(session(again).players).toHaveLength(5);
    expect(connect(again, 'Ben').last('welcome')).toMatchObject({ player: 4 });
  });
});

describe('Runde mit einem später Dazugekommenen', () => {
  it('eine Revanche bekommt keine neuen Karten', () => {
    const t = newOnlineTable(FOUR, 1, 7);
    expect(addSeat({ ...t, next: { ...t.next, rematch: true } }, 'Ben').session.players).toHaveLength(4);
    expect(addSeat(t, 'Ben').session.players).toHaveLength(5);
  });

  it('Kennzeichen der Partie, Runden im Jahresrückblick und Anteil stimmen weiter', () => {
    const { table, people } = open(FOUR, { rounds: 2 });
    for (let i = 0; i < 6; i++) {
      finishGame(table);
      nextDeal(table, people);
    }
    finishGame(table);
    const early = sessionToYear(session(table), 0, null);
    const ben = connect(table, 'Ben');
    yes(people);
    const id = sessionId(session(table));
    nextDeal(table, people);
    finishGame(table);
    nextDeal(table, [...people, ben]);
    const s = session(table);
    expect(s.players).toHaveLength(5);
    expect(sessionId(s)).toBe(id);
    const y = sessionToYear(s, 0, early);
    expect(y.games.slice(0, early.games.length).map((g) => g.r)).toEqual(early.games.map((g) => g.r));
    expect(y.rounds).toBe(2);
    expect(totalDeals(s)).toBeGreaterThanOrEqual(s.dealsDone);
    expect(dealsToFullRound(s)).toBeLessThan(5);
    // Fast alles verpasst: Sein Anteil ist klein, der der anderen voll.
    expect(ownShares(s)[4]).toBeLessThan(0.5);
    expect(ownShares(s).slice(0, 4)).toEqual([1, 1, 1, 1]);
  });
});
