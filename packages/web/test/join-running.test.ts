import { describe, expect, it } from 'vitest';
import { type GameAction, type Seat, applyAction, botAction, cardId, ownShares, recordGame } from '@doppelkopf/engine';
import { ISKO_RULES } from '@doppelkopf/skat-engine';
import { type FinishedGame, SecretTable, type SocketLike } from '../src/net/secret-table';
import { HostRoom } from '../src/net/room';
import { rewindTo } from '../src/net/take-over';
import type { CardGame, ToClient } from '../src/net/protocol';
import { type Table, actorOf, newOnlineTable, seatInfos, takeOverSeat } from '../src/table-logic';
import { SkatHostCore, newOnlineSkatTable } from '../src/games/skat/skat-online';
import { sessionToYear } from '../src/year';

/** Uhr von Hand: `step` löst den nächsten Wecker aus. */
function fakeClock() {
  let now = 0;
  let n = 0;
  const timers = new Map<number, { fn: () => void; at: number }>();
  return {
    clock: { set: (fn: () => void, ms: number) => (timers.set(++n, { fn, at: now + ms }), n), clear: (id: unknown) => void timers.delete(id as number), now: () => now },
    step() {
      const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) return false;
      timers.delete(next[0]);
      now = Math.max(now, next[1].at);
      next[1].fn();
      return true;
    },
  };
}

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

function open(names: string[], start: object = {}, game?: CardGame, onGame?: (g: FinishedGame) => void) {
  const time = fakeClock();
  const table = new SecretTable(time.clock, onGame, undefined, undefined, game);
  const people = names.map((n) => connect(table, n));
  people[0]!.send({ t: 'start', rounds: 1, level: 'leicht', ...start });
  return { table, people, ...time };
}

/** Bis zum Ende des laufenden Spiels, alle Menschen ziehen wie ein Computer. */
function finishGame(table: SecretTable, step: () => boolean) {
  for (let i = 0; i < 600; i++) {
    const t = table.core!.table;
    if (t.game.phase === 'finished') return;
    const seat = actorOf(t.game)!;
    const p = t.next.seatPlayers[seat]!;
    if (t.session.players[p]!.computer) step();
    else table.room.players[p]!.link && humanMove(table, p);
  }
  throw new Error('Spielende nicht erreicht');
}
function humanMove(table: SecretTable, p: number) {
  const t = table.core!.table;
  // Über den Raum, wie ein echter Zug.
  (table.room as unknown as { handlers: { act(p: number, a: GameAction): void } }).handlers.act(p, botAction(t.game, t.next.seatPlayers.indexOf(p) as Seat, 'leicht')!);
}
const nextDeal = (table: SecretTable, people: { send(x: unknown): void }[]) => people.forEach((p) => p.send({ t: 'ready', game: table.core!.table.session.games.length }));

describe('Am laufenden Tisch einsteigen', () => {
  it('ab dem nächsten Geben: übernimmt den ersten Computer samt Punktestand und zählt nur für die eigenen Spiele', () => {
    const finished: FinishedGame[] = [];
    const { table, people, step } = open(['Till', 'Anna'], {}, undefined, (g) => finished.push(g));
    const bot = table.core!.table.session.players[2]!.name;
    const ben = connect(table, 'Ben');
    expect(ben.last('bye')).toBeUndefined();
    expect(ben.last('waiting')).toMatchObject({ replaces: bot, over: false, now: 'frei' });
    // Wer wartet, bekommt keine Karten zu sehen.
    expect(ben.last('state')).toBeUndefined();
    expect(people[0]!.last('state')!.joins).toEqual({ next: [{ name: 'Ben', seat: 2 }], vote: null });

    finishGame(table, step);
    expect(ben.last('waiting')).toMatchObject({ over: true, now: 'nein' });
    expect(table.core!.table.session.players[2]!.computer).toBe(true);
    nextDeal(table, people);
    const s = table.core!.table.session;
    expect(s.players[2]).toEqual({ name: 'Ben', computer: false });
    expect(s.totals[2]).toBe(s.games[0]!.report.result.scores[s.games[0]!.seatPlayers.indexOf(2)]);
    expect(ben.last('welcome')).toMatchObject({ player: 2 });
    expect(ben.last('state')!.joins).toBeUndefined();
    const t = table.core!.table;
    const seat = t.next.seatPlayers.indexOf(2);
    expect(ben.last('state')!.table.game.hands[seat]!.map(cardId)).toEqual(t.game.hands[seat]!.map(cardId));

    // Runde zu Ende spielen: Ben zählt mit seinem Namen und seinem Anteil.
    for (let i = 0; i < 40 && !table.core!.table.session.finished; i++) {
      finishGame(table, step);
      nextDeal(table, [...people, ben]);
    }
    expect(finished).toHaveLength(1);
    expect(finished[0]!.keys[2]).toBe('Ben');
    expect(finished[0]!.computer).toEqual([false, false, false, true]);
    const end = table.core!.table.session;
    const counted = end.games.filter((g) => g.report.result.scoring !== 'kein-spiel');
    const missed = end.games[0]!.report.result.scoring === 'kein-spiel' ? 0 : 1;
    expect(finished[0]!.shares![2]).toBeCloseTo((counted.length - missed) / counted.length);
    expect(end.penalties.some((p) => p.player === 2 && p.reason === 'pflichtsolo-fehlt')).toBe(false);
    // Neu verbinden führt an den Platz zurück.
    ben.close();
    expect(connect(table, 'Ben').last('welcome')).toMatchObject({ player: 2 });
  });

  it('sofort: erst wenn alle zustimmen; der Computer hat schon gemeldet, der Neue meldet selbst', () => {
    const { table, people, step } = open(['Till', 'Anna', 'Cleo']);
    // Festes Blatt, damit der Computer nicht zufällig schmeißt.
    table.core!.table = newOnlineTable(['Till', 'Anna', 'Cleo'], 1, 7);
    // Bis der Computer (Teilnehmer 3) gemeldet hat und danach möglichst noch jemand.
    for (let i = 0; i < 6; i++) {
      const t = table.core!.table;
      const seat = t.next.seatPlayers.indexOf(3);
      if (t.game.reservations[seat]) break;
      const p = t.next.seatPlayers[t.game.turn!]!;
      if (p === 3) step();
      else people[p]!.send({ t: 'act', action: { type: 'declare', seat: t.game.turn, reservation: { type: 'gesund' } } });
    }
    const before = table.core!.table;
    const seat = before.next.seatPlayers.indexOf(3) as Seat;
    expect(before.game.reservations[seat]).not.toBeNull();

    const ben = connect(table, 'Ben');
    ben.send({ t: 'join', on: true, now: true });
    expect(people[1]!.last('state')!.joins!.vote).toMatchObject({ name: 'Ben', seat: 3, yes: [], needed: [0, 1, 2], again: true });
    expect(ben.last('waiting')).toMatchObject({ now: 'gefragt', open: ['Till', 'Anna', 'Cleo'] });
    people[0]!.send({ t: 'joinvote', yes: true });
    people[1]!.send({ t: 'joinvote', yes: true });
    expect(table.core!.table.session.players[3]!.computer).toBe(true);
    people[2]!.send({ t: 'joinvote', yes: true });

    const t = table.core!.table;
    expect(t.session.players[3]).toEqual({ name: 'Ben', computer: false });
    expect(t.game.phase).toBe('reservations');
    expect(t.game.turn).toBe(seat);
    expect(t.game.reservations[seat]).toBeNull();
    expect(t.game.initialHands).toEqual(before.game.initialHands);
    // Kein Computerzug mehr für Ben, sein eigener zählt.
    ben.send({ t: 'act', action: { type: 'declare', seat, reservation: { type: 'gesund' } } });
    expect(table.core!.table.game.reservations[seat]).toEqual({ type: 'gesund' });
    // Das Spiel ist ganz seins.
    expect(t.session.standIn![3]).toBe(false);
  });

  it('ein Nein: Einstieg beim nächsten Geben, noch einmal fragen geht in diesem Spiel nicht', () => {
    const { table, people, step } = open(['Till', 'Anna']);
    const ben = connect(table, 'Ben');
    ben.send({ t: 'join', on: true, now: true });
    people[1]!.send({ t: 'joinvote', yes: false });
    expect(ben.last('waiting')).toMatchObject({ now: 'nein', refused: true });
    ben.send({ t: 'join', on: true, now: true });
    expect(people[0]!.last('state')!.joins!.vote).toBeNull();
    finishGame(table, step);
    nextDeal(table, people);
    expect(table.core!.table.session.players[2]!.name).toBe('Ben');
  });

  it('wer schon Karten gesehen hat, darf nicht sofort einsteigen, auch nicht nach neuem Verbinden', () => {
    const { table, people, step } = open(['Till', 'Anna']);
    const ben = connect(table, 'Ben', { watch: true });
    expect(ben.last('state')!.joining).toBe(false);
    ben.send({ t: 'join', on: true, now: true });
    expect(ben.last('state')!.joining).toBe(true);
    expect(people[0]!.last('state')!.joins).toEqual({ next: [{ name: 'Ben', seat: 2 }], vote: null });
    ben.close();
    const again = connect(table, 'Ben');
    expect(again.last('waiting')!.now).toBe('nein');
    again.send({ t: 'join', on: true, now: true });
    expect(people[0]!.last('state')!.joins!.vote).toBeNull();
    // Beim Warten zuschauen: Der Platz bleibt vorgemerkt.
    again.send({ t: 'look', look: 'all' });
    expect(again.last('state')!.joining).toBe(true);
    finishGame(table, step);
    nextDeal(table, people);
    expect(again.last('welcome')).toMatchObject({ player: 2 });
    expect(table.room.watchers).toEqual([]);
    // Vom neuen Blatt hat er nie fremde Karten gesehen.
    const games = table.core!.table.session.games.length;
    for (const m of again.got) if (m.t === 'state' && m.table.session.games.length === games) expect(m.look).toBeUndefined();
  });

  it('so viele Einsteiger wie Computer, danach nur noch zuschauen; wer geht, macht den Platz frei', () => {
    const { table, people } = open(['Till', 'Anna']);
    const ben = connect(table, 'Ben');
    connect(table, 'Cleo');
    const dora = connect(table, 'Dora');
    expect(dora.last('bye')).toMatchObject({ mayWatch: true });
    ben.send({ t: 'join', on: true, now: true });
    ben.close();
    expect(people[0]!.last('state')!.joins).toEqual({ next: [{ name: 'Cleo', seat: 2 }], vote: null });
    expect(connect(table, 'Dora').last('waiting')).toBeDefined();
  });

  it('wer kurz weg oder ohne Verbindung ist, hält die Abstimmung nicht auf; ist niemand da, wird gewartet', () => {
    const { table, people } = open(['Till', 'Anna']);
    const ben = connect(table, 'Ben');
    ben.send({ t: 'join', on: true, now: true });
    people[0]!.send({ t: 'joinvote', yes: true });
    expect(table.core!.table.session.players[2]!.computer).toBe(true);
    people[1]!.close();
    expect(table.core!.table.session.players[2]!.name).toBe('Ben');

    const empty = open(['Till']);
    const cleo = connect(empty.table, 'Cleo');
    empty.people[0]!.close();
    cleo.send({ t: 'join', on: true, now: true });
    expect(empty.table.core!.table.session.players[1]!.computer).toBe(true);
  });

  for (const game of ['skat', 'schafkopf', 'maumau', 'stiche', 'schwimmen', 'romme'] as const)
    it(`geht auch bei ${game}: sofort nach Zustimmung`, () => {
      const { table, people } = open(['Till', 'Anna'], { seats: 4, rounds: game === 'maumau' || game === 'romme' ? 5 : 4 }, game);
      const ben = connect(table, 'Ben');
      expect(ben.last('waiting')).toMatchObject({ game, now: 'frei' });
      ben.send({ t: 'join', on: true, now: true });
      people.forEach((p) => p.send({ t: 'joinvote', yes: true }));
      expect(ben.last('welcome')).toMatchObject({ player: 2, game });
      const view = ben.last('state')!.table as unknown as { players?: { name: string; computer: boolean }[]; session?: { players: { name: string; computer: boolean }[] } };
      expect((view.players ?? view.session!.players)[2]).toMatchObject({ name: 'Ben', computer: false });
      expect(table.snapshot()!.humans).toContain('Ben');
    });

  it('bei Bauernskat ist kein Platz frei, solange beide selbst spielen', () => {
    const { table } = open(['Till', 'Anna'], { rounds: 6 }, 'bauernskat');
    expect(connect(table, 'Ben').last('bye')!.text).toContain('Das Spiel läuft schon');
  });
});

describe('Platz des Computers mitten im Spiel', () => {
  const bots = (t: Table, n: number, stop: (t: Table) => boolean = () => false): Table => {
    for (let i = 0; i < n && !stop(t); i++) t = { ...t, game: applyAction(t.game, botAction(t.game, actorOf(t.game)!, 'leicht')!) };
    return t;
  };

  it('hat ein Mensch schon eine Karte gelegt, bleibt alles stehen und das Spiel zählt als vertreten', () => {
    const start = newOnlineTable(['Till', 'Anna', 'Cleo'], 1, 7);
    let t = start;
    const done = (x: Table) => x.game.phase === 'playing' && x.game.tricks.length >= 1;
    t = bots(t, 60, done);
    expect(done(t)).toBe(true);
    expect(seatInfos(t)[3]).toEqual({ name: t.session.players[3]!.name, computer: true });
    const n = takeOverSeat(t, 3, 'Ben');
    expect(n.game.actions).toEqual(t.game.actions);
    expect(n.session.standIn).toEqual([false, false, false, true]);
    const over = bots(n, 100, (x) => x.game.phase === 'finished');
    const s = recordGame(over.session, over.game, over.next);
    expect(ownShares(s)[3]).toBe(over.game.result!.scoring === 'kein-spiel' ? 1 : 0);
    // Im nächsten Spiel spielt er selbst.
    expect(s.standIn![3]).toBe(false);
    if (over.game.result!.scoring !== 'kein-spiel') expect(sessionToYear(s, 3, null).games[0]!.bot).toEqual([3]);
  });

  it('geht nur auf echte Computer, nicht auf Menschen oder Vertretungen', () => {
    const t = newOnlineTable(['Till', 'Anna'], 1, 7);
    expect(takeOverSeat(t, 1, 'Ben')).toBe(t);
  });

  it('rewindTo: nur, solange Menschen bloß angesagt haben', () => {
    const say = (seat: number) => ({ type: 'declare', seat });
    const play = (seat: number) => ({ type: 'play', seat });
    const human = (s: number) => s !== 1;
    expect(rewindTo([say(0), say(1), say(2)], 1, human, ['declare'])).toBe(1);
    expect(rewindTo([say(0)], 1, human, ['declare'])).toBeNull();
    expect(rewindTo([say(0), say(1), say(2), say(3), play(1)], 1, human, ['declare'])).toBe(1);
    expect(rewindTo([say(0), say(1), say(2), say(3), play(0)], 1, human, ['declare'])).toBeNull();
  });

  it('Skat: Reizen beginnt beim neuen Spieler neu, der Anteil für die Rangliste stimmt', () => {
    const room = new HostRoom('Till', {}, { game: 'skat', maxPlayers: 5 });
    const time = fakeClock();
    // Computer (Tischspieler 1) ist Mittelhand und sagt zuerst.
    const core = new SkatHostCore(room, newOnlineSkatTable(['Till'], { rules: ISKO_RULES, rounds: 1, level: 'leicht' }, 42, 2), time.clock);
    time.step();
    const said = core.table.game.actions;
    expect(said[0]!.seat).toBe(core.table.next.seatPlayers.indexOf(1));
    (room as unknown as { handlers: { take(p: number, n: string): void } }).handlers.take(1, 'Ben');
    expect(core.table.session.players[1]).toMatchObject({ name: 'Ben', computer: false });
    expect(core.table.game.actions).toEqual([]);
    expect(core.table.standInGames).toEqual([0, 0, 0]);
  });
});
