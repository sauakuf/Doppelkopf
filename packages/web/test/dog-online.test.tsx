import { describe, expect, it } from 'vitest';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRng } from '@doppelkopf/skat-engine';
import type { Look, ToClient, ToHost } from '../src/net/protocol';
import { type SavedSecret, SecretTable, type SocketLike, type StammtischRound } from '../src/net/secret-table';
import { Stammtisch } from '../src/net/stammtisch';
import { matchingSet } from '../src/rule-sets';
import { DEFAULT_PREFS } from '../src/prefs';
import { PrefsCtx } from '../src/prefs-context';
import { botAction } from '../src/games/dog/bot';
import { DogBoard } from '../src/games/dog/DogBoard';
import { type Action, DEFAULT_RULES, HIDDEN, type LogEntry, applyAction, partnerOf } from '../src/games/dog/engine';
import { BOT_MATE, type OnlineDog, newOnlineDog, onlineSetup, participants, placesFor, viewFor, watchView } from '../src/games/dog/online';
import { dogNews, dogTip } from '../src/games/dog/text';

const plain = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
type State = Extract<ToClient, { t: 'state' }>;

function fakeClock() {
  let n = 0;
  const due = new Map<number, { f: () => void; ms: number }>();
  return {
    seen: [] as number[],
    set(f: () => void, ms: number) {
      this.seen.push(ms);
      due.set(++n, { f, ms });
      return n;
    },
    clear: (id: unknown) => void due.delete(id as number),
    now: () => 0,
    /** Alles Fällige bis `max` Millisekunden Wartezeit. */
    tick: (max = Infinity) => [...due].forEach(([id, { f, ms }]) => ms <= max && due.delete(id) && f()),
  };
}
type Clock = ReturnType<typeof fakeClock>;

function connect(table: SecretTable, name: string, more: Partial<Extract<ToHost, { t: 'hello' }>> = {}) {
  const say: ((t: string) => void)[] = [];
  const closers: (() => void)[] = [];
  const got: ToClient[] = [];
  const ws: SocketLike = {
    send: (t) => {
      const m = JSON.parse(t) as { data?: ToClient };
      if (m.data) got.push(m.data);
    },
    close: () => closers.splice(0).forEach((f) => f()),
    onMessage: (cb) => say.push(cb),
    onClose: (cb) => closers.push(cb),
  };
  table.connect(ws);
  const send = (data: unknown) => say.forEach((f) => f(JSON.stringify({ data })));
  send({ t: 'hello', token: name, name, ...more });
  const state = () => got.filter((m) => m.t === 'state').at(-1) as State;
  return { got, send, state, view: () => state().table as unknown as OnlineDog, close: () => ws.close() };
}

function open(names: string[], start: object = {}, clock: Clock = fakeClock(), save?: (s: SavedSecret) => void) {
  const table = new SecretTable(clock, undefined, undefined, save, 'dog');
  const people = names.map((n) => connect(table, n));
  people[0]!.send({ t: 'start', rounds: 1, seats: 4, level: 'leicht', rules: { teams: true, mate: 1 }, ...start });
  return { clock, table, people, dog: () => table.dog!.table };
}
type Open = ReturnType<typeof open>;

/** Menschen, die gerade etwas tun müssen, machen es mit dem, was sie sehen. */
function humansMove(t: Open) {
  t.people.forEach((x) => {
    const v = x.view();
    const seat = v.place[x.got.find((m) => m.t === 'welcome')!.player]!;
    if (v.phase === 'finished' || v.players[seat]!.computer) return;
    if (v.phase === 'give' ? v.gives[seat] !== null : v.turn !== seat) return;
    x.send({ t: 'act', action: botAction(v, seat, 'mittel', createRng(v.step)) });
  });
}
function playOut(t: Open, each: () => void = () => {}, stop: () => boolean = () => t.dog().phase === 'finished') {
  for (let i = 0; !stop(); i++) {
    if (i > 5000) throw new Error('hängt');
    each();
    humansMove(t);
    t.clock.tick(10_000);
  }
}

describe('Dog online: Sitzordnung', () => {
  const partners = (names: string[], mate: number, seats = 4) => {
    const t = newOnlineDog(names, { seats, level: 'mittel', teams: true, ...DEFAULT_RULES, mate }, 3);
    expect([...t.place].sort()).toEqual(t.players.map((_, i) => i));
    expect(participants(t).slice(0, names.length).map((p) => p.name)).toEqual(names);
    return names.map((_, p) => t.players[partnerOf(t, t.place[p]!)!]!).map((p) => (p.computer ? 'Computer' : p.name));
  };

  it('zwei Menschen spielen zusammen oder gegeneinander', () => {
    expect(partners(['Till', 'Anna'], 1)).toEqual(['Anna', 'Till']);
    expect(partners(['Till', 'Anna'], BOT_MATE)).toEqual(['Computer', 'Computer']);
    // Ein Partner, der inzwischen gegangen ist.
    expect(partners(['Till', 'Anna'], 3)).toEqual(['Anna', 'Till']);
  });

  it('zu viert und zu sechst sitzt der gewählte Partner gegenüber, die übrigen bilden Paare', () => {
    expect(partners(['A', 'B', 'C', 'D'], 1)).toEqual(['B', 'A', 'D', 'C']);
    expect(partners(['A', 'B', 'C', 'D'], 2)).toEqual(['C', 'D', 'A', 'B']);
    expect(partners(['A', 'B', 'C', 'D'], BOT_MATE)).toEqual(['B', 'A', 'D', 'C']);
    expect(partners(['A', 'B', 'C', 'D', 'E', 'F'], 3, 6)).toEqual(['D', 'C', 'B', 'A', 'F', 'E']);
    expect(partners(['A', 'B', 'C'], BOT_MATE, 6)).toEqual(['Computer', 'C', 'B']);
  });

  it('ohne Partner sitzt man in der Reihenfolge des Beitritts', () => {
    expect(placesFor(5, 3, true, 2)).toEqual([0, 1, 2, 3, 4]);
    expect(placesFor(4, 3, false, 2)).toEqual([0, 1, 2, 3]);
    expect(newOnlineDog(['A', 'B', 'C', 'D', 'E'], { seats: 4, level: 'mittel', teams: true, ...DEFAULT_RULES, mate: 1 }).teams).toBe(false);
  });

  it('liest auch Unsinn aus der Startnachricht', () => {
    expect(onlineSetup({})).toEqual({ seats: 4, level: 'mittel', teams: true, ...DEFAULT_RULES, mate: 1 });
    expect(onlineSetup({ seats: 99, level: 'x', rules: { teams: false, mate: -7 } })).toEqual({ seats: 6, level: 'mittel', teams: false, ...DEFAULT_RULES, mate: BOT_MATE });
  });
});

describe('Dog online: Sichten', () => {
  it('zeigt über eine ganze Partie nie fremde Karten, den Stapel oder den Zufall', () => {
    for (const start of [{}, { seats: 3 }, { seats: 6, rules: { teams: true, mate: -1 } }]) {
      const t = open(['Till', 'Anna'], start);
      playOut(t, () => {
        const real = t.dog();
        t.people.forEach((x, p) => {
          const v = x.view();
          const seat = real.place[p]!;
          expect(v.seed).toBe(0);
          expect(v.hands[seat]).toEqual(real.hands[seat]);
          expect(new Set([...v.hands.filter((_, i) => i !== seat).flat(), ...v.stock, ...v.gives.filter((c, i) => i !== seat && c !== null)])).toEqual(new Set([HIDDEN]));
          expect(v.hands.map((h) => h.length)).toEqual(real.hands.map((h) => h.length));
        });
      });
      expect(t.dog().winners).not.toBeNull();
      t.table.stop();
    }
  });

  it('der Tipp kommt mit den Platzhaltern aus und schlägt nur Erlaubtes vor', () => {
    const t = open(['Till', 'Anna']);
    let tips = 0;
    playOut(t, () => {
      const real = t.dog();
      const seat = real.place[0]!;
      const v = t.people[0]!.view();
      if (tips > 15 || (real.phase === 'give' ? real.gives[seat] !== null : real.turn !== seat)) return;
      const tip = dogTip(v, seat);
      if (tip) expect(() => applyAction(real, tip.action)).not.toThrow();
      if (tip) tips++;
    });
    expect(tips).toBeGreaterThan(5);
    t.table.stop();
  });

  it('die Neuigkeiten stimmen auch, wenn jeder Stand als Kopie ankommt', () => {
    const t = open(['Till', 'Anna']);
    let before: OnlineDog | null = null;
    playOut(t, () => {
      const v = plain(viewFor(t.dog(), 0));
      const news = dogNews(v, before, 0).filter((n) => /\d+ Karten\./.test(n.text));
      if (before && before.round === v.round) expect(news).toEqual([]);
      before = v;
    });
    const log = t.dog().log as LogEntry[];
    expect(dogNews(plain(t.dog()), { ...t.dog(), log: plain(log.slice(0, -1)) }, 0)).toHaveLength(2);
    t.table.stop();
  });

  it('Zuschauer sehen alle Hände oder die Sicht einer Person, auch in der Anzeige', () => {
    const t = open(['Till', 'Anna']);
    const ben = connect(t.table, 'Ben', { watch: true });
    const html = (el: ReactElement) => renderToStaticMarkup(<PrefsCtx.Provider value={DEFAULT_PREFS}>{el}</PrefsCtx.Provider>);
    const board = (v: OnlineDog, look: Look) => html(<DogBoard s={v} me={-1} look={look === 'all' ? look : v.place[look]!} lookPicker="Wahl" no={v.no} tips={false} paused={false} act={() => {}} end={null} />);
    let i = 0;
    playOut(t, () => {
      if (i++ % 7) return;
      ben.send({ t: 'look', look: 'all' });
      expect(ben.view().hands).toEqual(t.dog().hands);
      expect(new Set(ben.view().stock)).toEqual(new Set([HIDDEN]));
      expect(ben.view().seed).toBe(0);
      const all = board(ben.view(), 'all');
      expect(all.match(/aria-label="Karten von /g)).toHaveLength(4);
      ben.send({ t: 'look', look: 1 });
      expect(ben.view()).toEqual(t.people[1]!.view());
      const one = board(ben.view(), 1);
      expect(one.match(/aria-label="Karten von /g)).toHaveLength(1);
      expect(one).toContain('aria-label="Karten von Anna"');
      for (const x of [all, one]) {
        expect(x).toContain('Wahl');
        expect(x).not.toMatch(/\bDu\b|\bdeine|Deine Karten|Dein Zug|undefined|NaN/);
      }
    });
    expect(board(watchView(t.dog(), 'all'), 'all')).toMatch(/gewinnen\./);
    t.table.stop();
  });
});

describe('Dog online: am Tisch', () => {
  it('niemand zieht für andere, und Unsinn ändert nichts', () => {
    const t = open(['Till', 'Anna']);
    const before = t.dog();
    const [me, other] = [before.place[0]!, before.place[1]!];
    const till = t.people[0]!;
    const card = before.hands[other]![0]!;
    for (const action of [null, 5, {}, { type: 'give', seat: other, card }, { type: 'give', seat: me, card: 'x' }, { type: 'give', seat: 1, card: before.hands[1]![0] }, { type: 'play', seat: me, card: before.hands[me]![0], rank: '2' }]) till.send({ t: 'act', action });
    expect(t.dog()).toBe(before);
    till.send({ t: 'act', action: { type: 'give', seat: me, card: before.hands[me]![0]! } satisfies Action });
    expect(t.dog().gives[me]).toBe(before.hands[me]![0]);
    t.table.stop();
  });

  it('nach dem Zeitlimit gibt der Computer für alle weiter, die noch fehlen', () => {
    const t = open(['Till', 'Anna'], { moveTime: 30 });
    for (let i = 0; i < 20 && t.dog().phase === 'give'; i++) t.clock.tick();
    expect(t.dog().phase).toBe('play');
    expect(t.clock.seen).toContain(30_000);
    t.table.stop();
  });

  it('mit „weiter“ von allen beginnt die nächste Partie mit denselben Plätzen', () => {
    const t = open(['Till', 'Anna'], { rules: { teams: true, mate: -1 }, moveTime: 60, tips: [0] });
    playOut(t);
    const old = t.dog();
    t.people[0]!.send({ t: 'ready', game: old.no });
    expect(t.dog()).toBe(old);
    t.people[1]!.send({ t: 'ready', game: old.no });
    expect(t.dog()).toMatchObject({ no: 2, phase: 'give', winners: null, place: old.place, teams: true, moveTime: 60, tips: true });
    expect(t.dog().players).toEqual(old.players);
    expect(t.dog().id).not.toBe(old.id);
    t.table.stop();
  });

  it('spielt mit den Hausregeln des Gastgebers, auch in der nächsten Partie', () => {
    const rules = { goals: 2, out: true, pass: false };
    const t = open(['Till', 'Anna'], { rules: { teams: true, mate: 1, ...rules } });
    expect(t.people[1]!.view()).toMatchObject({ rules, phase: 'play' });
    expect(t.people[1]!.view().pawns).toEqual([[0, -1], [16, -1], [32, -1], [48, -1]]);
    playOut(t);
    t.people.forEach((p) => p.send({ t: 'ready', game: 1 }));
    expect(t.dog()).toMatchObject({ no: 2, rules, phase: 'play' });
    t.table.stop();
  });

  it('ein eigenes Regelset wird auch mit gewähltem Partner erkannt', () => {
    const set = { id: 'a', n: 1, name: 'Kurz', rules: { teams: true, goals: 2, out: true, pass: false } };
    expect(matchingSet('dog', { ...set.rules, mate: -1 }, [set])).toBe(set);
    expect(matchingSet('dog', { ...set.rules, goals: 3 }, [set])).toBeNull();
  });

  it('übersteht einen Neustart des Servers', () => {
    const saves: SavedSecret[] = [];
    const t = open(['Till', 'Anna'], {}, fakeClock(), (s) => saves.push(plain(s)));
    playOut(t, undefined, () => t.dog().round > 1);
    t.clock.tick();
    const now = plain(t.table.snapshot()!);
    t.table.stop();
    const back = SecretTable.restore(now, fakeClock());
    expect(plain(back.dog!.table)).toEqual(now.dog!.table);
    expect(saves.length).toBeGreaterThan(0);
    const anna = connect(back, 'Anna');
    expect(anna.view().hands[anna.view().place[1]!]).toEqual(back.dog!.table.hands[back.dog!.table.place[1]!]);
    back.stop();
  });

  it('wer später kommt, löst einen Computer ab und bekommt dessen Karten', () => {
    const t = open(['Till', 'Anna']);
    const ben = connect(t.table, 'Ben');
    ben.send({ t: 'join', on: true, now: true });
    t.people.forEach((p) => p.send({ t: 'joinvote', yes: true }));
    expect(ben.got.filter((m) => m.t === 'welcome').at(-1)).toMatchObject({ player: 2, game: 'dog' });
    const seat = t.dog().place[2]!;
    expect(t.dog().players[seat]).toMatchObject({ name: 'Ben', computer: false });
    expect(ben.view().hands[seat]).toEqual(t.dog().hands[seat]);
    t.table.stop();
  });

  it('wer zuschaut und warten will, steigt schon beim nächsten Geben ein, nicht erst nach der Partie', () => {
    const t = open(['Till', 'Anna']);
    const ben = connect(t.table, 'Ben', { watch: true });
    ben.send({ t: 'join', on: true });
    playOut(t, undefined, () => t.dog().round === 2);
    const seat = t.dog().place[2]!;
    expect(t.dog()).toMatchObject({ no: 1, phase: 'give' });
    expect(t.dog().players[seat]).toMatchObject({ name: 'Ben', computer: false });
    expect(ben.got.filter((m) => m.t === 'welcome').at(-1)).toMatchObject({ player: 2 });
    expect(ben.view().hands.filter((h) => !h.includes(HIDDEN))).toEqual([t.dog().hands[seat]]);
    expect(ben.view().players).toHaveLength(4);
    t.table.stop();
  });

  it('ist jemand weg, zieht auf Wunsch ein Computer auf dem richtigen Platz', () => {
    const t = open(['Till', 'Anna']);
    t.people[1]!.close();
    t.people[0]!.send({ t: 'botvote', target: 1, yes: true });
    const seat = t.dog().place[1]!;
    expect(t.dog().standIns).toEqual([1]);
    expect(t.dog().players[seat]).toMatchObject({ name: 'Anna', computer: true });
    connect(t.table, 'Anna');
    expect(t.dog().standIns).toEqual([]);
    expect(t.dog().players[seat]!.computer).toBe(false);
    t.table.stop();
  });

  it('am Stammtisch zählt jede Partie einzeln, bei Partnern gewinnen beide', () => {
    const rounds: StammtischRound[] = [];
    const clock = fakeClock();
    const table = new SecretTable(clock, undefined, undefined, undefined, 'dog');
    table.setStammtisch(new Stammtisch({ id: 'g1', name: 'Runde', game: 'dog', setups: { dog: { rounds: 1, level: 'leicht', seats: 4, rules: { teams: true, mate: 1 }, tips: [], winChance: [] } }, members: 2 }, { save: () => {}, isMember: async () => true, joinGroup: async () => {} } as never));
    table.onRound = (r) => rounds.push(r);
    const people = ['Till', 'Anna'].map((n) => connect(table, n));
    people[0]!.send({ t: 'start', rounds: 1, level: 'mittel' });
    const t = { clock, table, people, dog: () => table.dog!.table };
    for (let k = 1; k <= 2; k++) {
      playOut(t);
      expect(rounds).toHaveLength(k);
      const won = Object.fromEntries(rounds[k - 1]!.players.map((p) => [p.name, p.points]));
      expect(won.Till).toBe(won.Anna);
      expect(rounds[k - 1]!.players.reduce((x, p) => x + p.points, 0)).toBe(2);
      expect(rounds[k - 1]!.players.map((p) => p.computer)).toEqual([false, false, true, true]);
      people.forEach((p) => p.send({ t: 'ready', game: t.dog().no }));
    }
    table.stop();
  });
});
