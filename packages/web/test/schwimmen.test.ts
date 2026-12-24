import { describe, expect, it } from 'vitest';
import { type Card, cardId, createRng, parseCardId } from '@doppelkopf/skat-engine';
import { HostRoom } from '../src/net/room';
import { SecretTable, type SocketLike } from '../src/net/secret-table';
import type { ToClient } from '../src/net/protocol';
import { buffered } from '../src/net/transport';
import { botAction } from '../src/games/schwimmen/bot';
import { type Match, type Player, type Rules, BOT_LEVELS, DEFAULT_RULES, aliveSeats, applyAction, createMatch, isAlive, nextRound, points } from '../src/games/schwimmen/engine';
import { type OnlineMatch, SchwimmenHostCore, newOnlineMatch, viewFor } from '../src/games/schwimmen/online';
import { fastForward, newMatch, places, sanitizeRules, sanitizeSeats } from '../src/games/schwimmen/table';

const cards = (s: string): Card[] => s.split(' ').map((x) => parseCardId(x));
const players = (n: number): Omit<Player, 'lives'>[] => Array.from({ length: n }, (_, i) => ({ name: `S${i}`, computer: true, level: 'mittel' }));

/** Spiel mit festen Karten, Geber ist der letzte Platz, Platz 0 beginnt. */
function fixed(hands: string[], middle: string, o: { lives?: number[]; rules?: Partial<Rules>; stock?: string } = {}): Match {
  const m = createMatch(players(hands.length), { ...DEFAULT_RULES, dealerChoice: false, ...o.rules }, 1);
  return {
    ...m,
    players: m.players.map((p, i) => ({ ...p, lives: o.lives?.[i] ?? p.lives })),
    round: { ...m.round, phase: 'playing', dealer: hands.length - 1, turn: 0, result: null, hands: hands.map((h) => (h ? cards(h) : [])), middle: cards(middle), stock: cards(o.stock ?? 'kreuz-7 kreuz-8 pik-7 pik-8') },
  };
}
const A = 'herz-7 pik-9 karo-8';
const B = 'herz-A herz-9 karo-7';

describe('Schwimmen: Punkte', () => {
  it.each([
    ['herz-A herz-K pik-9', 21],
    ['herz-A pik-K karo-9', 11],
    ['herz-7 herz-8 pik-A', 15],
    ['kreuz-8 karo-8 pik-8', 30.5],
    ['kreuz-A kreuz-10 kreuz-D', 31],
    ['kreuz-K kreuz-10 kreuz-D', 30],
    ['kreuz-A karo-A pik-A', 32],
  ])('%s zählt %d', (h, p) => expect(points(cards(h))).toBe(p));
  it('ohne Feuer zählen drei Asse wie jeder Drilling', () => expect(points(cards('kreuz-A karo-A pik-A'), false)).toBe(30.5));
});

describe('Schwimmen: Ablauf', () => {
  it('tauscht eine Karte oder alle drei', () => {
    let m = fixed([A, B], 'herz-K pik-D karo-9');
    m = applyAction(m, { type: 'swap', seat: 0, hand: 'pik-9', middle: 'herz-K' });
    expect(m.round.hands[0]!.map(cardId)).toEqual(['herz-7', 'herz-K', 'karo-8']);
    expect(m.round.middle.map(cardId)).toEqual(['pik-9', 'pik-D', 'karo-9']);
    m = applyAction(m, { type: 'all', seat: 1 });
    expect(m.round.hands[1]!.map(cardId)).toEqual(['pik-9', 'pik-D', 'karo-9']);
    expect(m.round.turn).toBe(0);
  });

  it('weist falsche Züge ab', () => {
    const m = fixed([A, B], 'herz-K pik-D karo-9');
    expect(() => applyAction(m, { type: 'pass', seat: 1 })).toThrow();
    expect(() => applyAction(m, { type: 'swap', seat: 0, hand: 'herz-A', middle: 'herz-K' })).toThrow();
    expect(() => applyAction(m, { type: 'keep', seat: 0 })).toThrow();
    const k = applyAction(m, { type: 'knock', seat: 0 });
    expect(() => applyAction(k, { type: 'knock', seat: 1 })).toThrow();
    expect(() => applyAction(k, { type: 'all', seat: 1, knock: true })).toThrow();
  });

  it('neue Karten in die Mitte, wenn alle schieben, aber nicht nach dem Klopfen', () => {
    let m = fixed([A, B], 'herz-K pik-D karo-9');
    m = applyAction(applyAction(m, { type: 'pass', seat: 0 }), { type: 'pass', seat: 1 });
    expect(m.round.middle.map(cardId)).toEqual(['kreuz-7', 'kreuz-8', 'pik-7']);
    expect(m.round.passes).toBe(0);
    // Der Stapel reicht nicht mehr: Die weggelegten Karten kommen dazu, keine geht verloren.
    m = applyAction(applyAction(m, { type: 'pass', seat: 0 }), { type: 'pass', seat: 1 });
    expect(m.round.middle).toHaveLength(3);
    expect(cardId(m.round.middle[0]!)).toBe('pik-8');
    expect(m.round.stock.length + m.round.discard.length).toBe(4);
  });

  it('nach dem Klopfen hat jeder andere genau einen Zug, der Schlechteste verliert ein Leben', () => {
    let m = fixed([A, B, 'kreuz-K kreuz-D pik-10'], 'herz-K pik-D karo-9');
    m = applyAction(m, { type: 'pass', seat: 0 });
    m = applyAction(m, { type: 'swap', seat: 1, hand: 'karo-7', middle: 'herz-K', knock: true });
    expect(m.round.knockedBy).toBe(1);
    m = applyAction(m, { type: 'pass', seat: 2 });
    m = applyAction(m, { type: 'pass', seat: 0 });
    expect(m.round.result).toMatchObject({ kind: 'klopfen', by: 1, losers: [0], out: [] });
    expect(m.players.map((p) => p.lives)).toEqual([2, 3, 3]);
  });

  it('bei Gleichstand verlieren alle mit dem niedrigsten Wert', () => {
    let m = fixed(['herz-9 pik-8 karo-7', 'karo-9 herz-8 kreuz-7', 'kreuz-K kreuz-D pik-10'], 'herz-K pik-D karo-10');
    m = applyAction(m, { type: 'knock', seat: 0 });
    m = applyAction(applyAction(m, { type: 'pass', seat: 1 }), { type: 'pass', seat: 2 });
    expect(m.round.result!.losers).toEqual([0, 1]);
  });

  it('31 beendet das Spiel sofort; mit Hausregel verlieren alle anderen', () => {
    const hands = ['herz-A herz-D pik-9', B.replace('herz-A', 'pik-A'), 'kreuz-K kreuz-D pik-10'];
    const swap = { type: 'swap', seat: 0, hand: 'pik-9', middle: 'herz-K' } as const;
    const a = applyAction(fixed(hands, 'herz-K pik-D karo-9'), swap);
    expect(a.round.result).toMatchObject({ kind: '31', by: 0, losers: [1] });
    expect(applyAction(fixed(hands, 'herz-K pik-D karo-9', { rules: { allLoseAt31: true } }), swap).round.result!.losers).toEqual([1, 2]);
  });

  it('Feuer kostet alle anderen ein Leben', () => {
    const m = applyAction(fixed(['herz-A pik-A karo-9', 'kreuz-K kreuz-D kreuz-10', A], 'karo-A pik-D karo-10'), { type: 'swap', seat: 0, hand: 'karo-9', middle: 'karo-A' });
    expect(m.round.result).toMatchObject({ kind: 'feuer', by: 0, losers: [1, 2] });
  });

  it('wer schwimmt und verliert, ist raus; der Letzte gewinnt', () => {
    let m = fixed([A, B], 'herz-K pik-D karo-9', { lives: [0, 0] });
    m = applyAction(applyAction(m, { type: 'knock', seat: 0 }), { type: 'pass', seat: 1 });
    expect(m.round.result!.out).toEqual([0]);
    expect(m.winner).toBe(1);
    expect(places(m)).toEqual([2, 1]);
    // Revanche: alle wieder mit vollen Leben.
    expect(nextRound(m, 5)).toMatchObject({ no: 1, winner: null, players: [{ lives: 3 }, { lives: 3 }] });
  });

  it('wären alle zugleich raus, verliert niemand', () => {
    let m = fixed(['herz-9 pik-8 karo-7', 'karo-9 herz-8 kreuz-7'], 'herz-K pik-D karo-10', { lives: [0, 0] });
    m = applyAction(applyAction(m, { type: 'knock', seat: 0 }), { type: 'pass', seat: 1 });
    expect(m.round.result).toMatchObject({ replay: true, losers: [], out: [] });
    expect(m.winner).toBeNull();
    expect(m.players.every((p) => p.lives === 0)).toBe(true);
  });

  it('Ausgeschiedene werden übersprungen und bekommen keine Karten', () => {
    let m = fixed([A, '', B], 'herz-K pik-D karo-9', { lives: [1, -1, 1] });
    m = applyAction(m, { type: 'knock', seat: 0 });
    expect(m.round.turn).toBe(2);
    m = applyAction(m, { type: 'pass', seat: 2 });
    const n = nextRound(m, 3);
    expect(n.round.hands[1]).toEqual([]);
    expect(n.round.dealer).toBe(0);
  });

  it('der Geber wählt: behalten oder das zweite Päckchen, das andere liegt offen', () => {
    // Ein Blatt ohne 31 nach dem Geben.
    const m = createMatch(players(3), DEFAULT_RULES, 3);
    const d = m.round.dealer;
    expect(m.round).toMatchObject({ phase: 'choose', turn: d, middle: [] });
    const keep = applyAction(m, { type: 'keep', seat: d });
    expect(keep.round.middle).toEqual(m.round.extra);
    const other = applyAction(m, { type: 'other', seat: d });
    expect(other.round.middle).toEqual(m.round.hands[d]);
    expect(other.round.hands[d]).toEqual(m.round.extra);
    expect(other.round.turn).toBe((d + 1) % 3);
  });
});

describe('Schwimmen: Computer', () => {
  it.each([2, 3, 5, 9])('zu %d spielen alle Stufen ganze Partien, keine Karte geht verloren', (n) => {
    const rng = createRng(n);
    let m = createMatch(players(n).map((p, i) => ({ ...p, level: BOT_LEVELS[(i + 3) % 4]! })), { ...DEFAULT_RULES, lives: 1 }, n);
    for (let i = 0; m.winner === null; i++) {
      if (i > 5000) throw new Error('hängt');
      const r = m.round;
      const all = [...r.hands.flat(), ...r.middle, ...r.extra, ...r.stock, ...r.discard].map(cardId);
      expect(new Set(all).size).toBe(32);
      expect(all).toHaveLength(32);
      if (r.phase === 'finished') m = nextRound(m, Math.floor(rng() * 1e9));
      else m = applyAction(m, botAction(m, r.turn!, m.players[r.turn!]!.level, rng));
    }
    expect(aliveSeats(m)).toEqual([m.winner]);
    expect(places(m).filter((p) => p === 1)).toHaveLength(1);
  });

  it('entscheidet nur mit dem, was am Tisch offen lag', () => {
    const m = fixed([A, B, 'kreuz-K kreuz-D pik-10'], 'herz-K pik-D karo-9');
    const hidden = { ...m, round: { ...m.round, hands: [m.round.hands[0]!, ...m.round.hands.slice(1).map(() => cards('kreuz-9 kreuz-9 kreuz-9'))], stock: [] } };
    for (const level of BOT_LEVELS) expect(botAction(hidden, 0, level, createRng(4))).toEqual(botAction(m, 0, level, createRng(4)));
  });

  it('vorspulen endet mit einem Sieger', () => expect(fastForward(newMatch(['Du'], { seats: 5, level: 'schwer', rules: DEFAULT_RULES }, 8)).winner).not.toBeNull());
});

it('übernimmt nur gültige Angaben', () => {
  expect(sanitizeRules({ lives: 99, fire: 'nein', extra: 1 })).toEqual(DEFAULT_RULES);
  expect(sanitizeRules({ lives: 2, fire: false })).toEqual({ ...DEFAULT_RULES, lives: 2, fire: false });
  expect([sanitizeSeats(undefined), sanitizeSeats(20), sanitizeSeats(2, 5), sanitizeSeats(1)]).toEqual([4, 9, 5, 2]);
});

// ---------------------------------------------------------------------------

function fakeClock() {
  let n = 0;
  const due = new Map<number, () => void>();
  return {
    set: (f: () => void) => {
      due.set(++n, f);
      return n;
    },
    clear: (id: unknown) => void due.delete(id as number),
    now: () => 0,
    tick() {
      for (const [id, f] of [...due]) if (due.delete(id)) f();
    },
  };
}
const last = (got: ToClient[]) => [...got].reverse().find((x) => x.t === 'state') as Extract<ToClient, { t: 'state' }>;
const tableOf = (got: ToClient[]) => last(got).table as unknown as OnlineMatch;

function guest(room: HostRoom, name: string) {
  const toHost: ((x: unknown) => void)[] = [];
  const closers: (() => void)[] = [];
  const got: ToClient[] = [];
  const close = () => closers.forEach((f) => f());
  room.attach(buffered({ send: (x) => void got.push(x as ToClient), listen: (cb) => toHost.push(cb), onClose: (cb) => closers.push(cb), close }));
  const send = (x: unknown) => toHost.forEach((f) => f(x));
  send({ t: 'hello', name, token: name });
  return { got, send, close };
}

function online(seats = 3, rules: Partial<Rules> = {}) {
  const room = new HostRoom('Till', {}, { game: 'schwimmen', maxPlayers: 9 });
  const anna = guest(room, 'Anna');
  const clock = fakeClock();
  const core = new SchwimmenHostCore(room, newOnlineMatch(room.names(), { seats, level: 'mittel', rules: { ...DEFAULT_RULES, ...rules } }, 11), clock);
  /** Beide Menschen spielen wie „mittel“, bis das Spiel zu Ende ist. */
  const play = () => {
    for (let i = 0; core.table.round.phase !== 'finished'; i++) {
      if (i > 500) throw new Error('hängt');
      const m = core.table;
      const s = m.round.turn!;
      if (m.players[s]!.computer) clock.tick();
      else {
        const a = botAction(m, s, 'mittel', Math.random);
        if (s === 0) core.act(0, a);
        else anna.send({ t: 'act', action: a });
      }
    }
  };
  return { room, anna, clock, core, play };
}

describe('Schwimmen online', () => {
  it('jeder sieht nur seine Hand, nach dem Aufdecken alle', () => {
    const { anna, core, play } = online();
    const seen = tableOf(anna.got);
    expect(seen.seed).toBe(0);
    expect(seen.round.hands[1]).toEqual(core.table.round.hands[1]);
    const hidden = [...seen.round.hands[0]!, ...seen.round.hands[2]!, ...seen.round.extra, ...seen.round.stock].map(cardId);
    expect(new Set(hidden).size).toBe(1);
    play();
    expect(tableOf(anna.got).round.hands).toEqual(core.table.round.hands);
  });

  it('nimmt keine Züge für andere an', () => {
    const { anna, core } = online();
    const before = core.table;
    const s = before.round.turn!;
    anna.send({ t: 'act', action: { type: 'keep', seat: s === 1 ? 0 : s } });
    anna.send({ t: 'act', action: null });
    expect(core.table).toBe(before);
  });

  it('weiter erst, wenn alle bereit sind, die noch spielen; am Ende Revanche', () => {
    const { anna, core, play } = online(3, { lives: 1 });
    for (let i = 0; core.table.winner === null; i++) {
      if (i > 100) throw new Error('hängt');
      play();
      const { no, winner, players } = core.table;
      if (winner !== null) break;
      const alive = [0, 1].filter((p) => isAlive(players[p]!));
      if (alive.length === 2) {
        core.markReady(0, no);
        expect(core.table.no).toBe(no);
        expect(core.waitingFor()).toEqual([1]);
      }
      // Wer raus ist, hält niemanden auf; sind beide raus, wird zu Ende gerechnet.
      if (alive.includes(1) || !alive.length) anna.send({ t: 'ready', game: no });
      if (!alive.length || alive[0] === 0) core.markReady(0, no);
      if (!alive.length) expect(core.table.winner).not.toBeNull();
    }
    core.markReady(0, core.table.no);
    anna.send({ t: 'ready', game: core.table.no });
    expect(core.table).toMatchObject({ winner: null, no: 1 });
  });

  it('wer weg ist, wird vertreten und bekommt seinen Platz zurück', () => {
    const { room, anna, core, play } = online();
    anna.close();
    room.botVoteFrom(0, 1, true);
    expect(core.table.standIns).toEqual([1]);
    play();
    const back = guest(room, 'Anna');
    expect(core.table.standIns).toEqual([]);
    expect(core.table.players[1]!.computer).toBe(false);
    expect(tableOf(back.got).no).toBe(1);
  });

  it('Server-Tisch: nur der Eröffner startet, neun Plätze, der Stand übersteht einen Neustart', () => {
    const sock = () => {
      const toServer: ((t: string) => void)[] = [];
      const got: ToClient[] = [];
      const ws: SocketLike = {
        send: (t) => {
          const x = JSON.parse(t) as { data?: ToClient };
          if (x.data) got.push(x.data);
        },
        close() {},
        onMessage: (cb) => toServer.push(cb),
        onClose() {},
      };
      return { ws, got, send: (data: unknown) => toServer.forEach((f) => f(JSON.stringify({ data }))) };
    };
    const clock = fakeClock();
    let saved: unknown = null;
    const table = new SecretTable(clock, undefined, undefined, (s) => (saved = JSON.parse(JSON.stringify(s))), 'schwimmen');
    const people = Array.from({ length: 10 }, sock);
    const start = { t: 'start', seats: 4, rounds: 1, level: 'schwer', rules: { lives: 2, dealerChoice: false } };
    people.forEach((p, i) => {
      table.connect(p.ws);
      p.send({ t: 'hello', name: `P${i}`, token: `t${i}` });
      if (i !== 1) p.send(start);
      if (i === 0) expect(table.schwimmen).toBeNull();
      expect(table.schwimmen).toBeNull();
    });
    expect(people[9]!.got.at(-1)).toMatchObject({ t: 'bye' });
    people[0]!.send(start);
    expect(table.schwimmen!.table).toMatchObject({ rules: { lives: 2, dealerChoice: false, fire: true } });
    expect(table.schwimmen!.table.players).toHaveLength(9);
    clock.tick();
    const again = SecretTable.restore(saved as never, clock);
    expect(again.schwimmen!.table.round).toEqual(table.schwimmen!.table.round);
    table.stop();
    again.stop();
  });

  it('die Sicht verrät auch das zweite Päckchen und den Stapel nicht', () => {
    const m = newOnlineMatch(['Till', 'Anna'], { seats: 2, level: 'mittel', rules: DEFAULT_RULES }, 4);
    const v = viewFor(m, 0);
    expect(new Set([...v.round.extra, ...v.round.stock].map(cardId)).size).toBe(1);
  });
});
