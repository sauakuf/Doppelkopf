import { describe, expect, it } from 'vitest';
import { createRng } from '@doppelkopf/skat-engine';
import { HostRoom } from '../src/net/room';
import { SecretTable, type SocketLike } from '../src/net/secret-table';
import { buffered } from '../src/net/transport';
import type { ToClient } from '../src/net/protocol';
import { mauBotAction } from '../src/games/maumau/bot';
import { mauId } from '../src/games/maumau/engine';
import { MauHostCore, mauView } from '../src/games/maumau/mau-online';
import { type MauTable, newMauTable, sanitizeMauOptions } from '../src/games/maumau/mau-table';

const last = (got: ToClient[]) => [...got].reverse().find((m) => m.t === 'state') as Extract<ToClient, { t: 'state' }> | undefined;
const tableOf = (got: ToClient[]) => last(got)!.table as unknown as MauTable;

function guestLink(room: HostRoom, name = 'Anna', token = 'a') {
  const toHost: ((m: unknown) => void)[] = [];
  const closers: (() => void)[] = [];
  const got: ToClient[] = [];
  const close = () => closers.forEach((f) => f());
  room.attach(buffered({ send: (m) => got.push(m as ToClient), listen: (cb) => toHost.push(cb), onClose: (cb) => closers.push(cb), close }));
  const send = (m: unknown) => toHost.forEach((f) => f(m));
  send({ t: 'hello', name, token });
  return { got, send, close };
}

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

const OPTIONS = sanitizeMauOptions({ games: 5, seats: 4 });
function setup(o = OPTIONS, seed = 1) {
  const room = new HostRoom('Till', {}, { game: 'maumau', maxPlayers: 6 });
  const anna = guestLink(room);
  const clock = fakeClock();
  const core = new MauHostCore(room, newMauTable(room.names(), o, seed), clock);
  return { room, anna, clock, core };
}

/** Die Menschen spielen nach Faustregeln, die Computer zieht der Tisch selbst. */
function playGame({ core, anna, clock }: ReturnType<typeof setup>, each?: () => void) {
  const rng = createRng(7);
  for (let i = 0; core.table.game.winner === null; i++) {
    if (i > 3000) throw new Error('hängt');
    const g = core.table.game;
    if (core.table.players[g.turn!]!.computer) clock.tick();
    else {
      const a = mauBotAction(g, g.turn!, 'mittel', rng)!;
      if (a.seat === 0) expect(core.act(0, a)).toBe(true);
      else anna.send({ t: 'act', action: a });
    }
    each?.();
  }
}

describe('Mau-Mau online', () => {
  it('fremde Karten, Stapel und Zufall verlassen den Gastgeber nicht, bis das Spiel aus ist', () => {
    const s = setup();
    playGame(s, () => {
      const real = s.core.table.game;
      const v = tableOf(s.anna.got);
      expect(v.seed + v.game.seed).toBe(0);
      expect(v.game.hands[1]).toEqual(real.hands[1]);
      expect(v.game.hands.map((h) => h.length)).toEqual(real.hands.map((h) => h.length));
      const hidden = [...v.game.stock, ...(real.winner === null ? [0, 2, 3].flatMap((p) => v.game.hands[p]!) : [])];
      expect(new Set(hidden.map(mauId)).size).toBeLessThanOrEqual(1);
    });
    expect(tableOf(s.anna.got).game.hands).toEqual(s.core.table.game.hands);
    expect(mauView(s.core.table, 0).game.stock.length).toBe(s.core.table.game.stock.length);
  });

  it('zuschauen geht nicht', () => {
    const { room } = setup();
    const toHost: ((m: unknown) => void)[] = [];
    const got: ToClient[] = [];
    room.attach(buffered({ send: (m) => got.push(m as ToClient), listen: (cb) => toHost.push(cb), onClose() {}, close() {} }));
    toHost.forEach((f) => f({ t: 'hello', name: 'Ben', token: 'b', watch: true, look: 'all' }));
    expect(got).toEqual([{ t: 'bye', text: 'Bei diesem Spiel kann man nicht zuschauen.' }]);
  });

  it('nimmt nur eigene und erlaubte Züge an', () => {
    const { core, anna } = setup({ ...OPTIONS, seats: 2 });
    const turn = core.table.game.turn!;
    const moves = () => core.table.game.moves;
    anna.send({ t: 'act', action: { type: 'draw', seat: 0 } });
    anna.send({ t: 'act', action: null });
    anna.send({ t: 'act', action: { type: 'quatsch', seat: 1 } });
    core.act(1 - turn, { type: 'draw', seat: 1 - turn });
    core.act(turn, { type: 'play', seat: turn, card: 'unsinn' });
    expect(moves()).toBe(0);
    if (turn === 0) core.act(0, { type: 'draw', seat: 0 });
    else anna.send({ t: 'act', action: { type: 'draw', seat: 1 } });
    expect(moves()).toBe(1);
  });

  it('spielt eine Partie zu Ende, „weiter“ erst mit allen Menschen, danach weiterspielen mit Zustimmung', () => {
    const s = setup();
    const { core, anna } = s;
    for (let i = 0; i < 5; i++) {
      playGame(s);
      core.markReady(0, i);
      expect(core.waitingFor()).toEqual([1]);
      anna.send({ t: 'ready', game: i });
      expect(core.table.history).toHaveLength(i + 1);
    }
    anna.send({ t: 'more', rounds: 3 });
    expect(core.table.more).toBeUndefined();
    anna.send({ t: 'more', rounds: 10 });
    core.more(0, 10);
    expect(core.table.games).toBe(15);
    expect(core.table.game.winner).toBeNull();
  });

  it('wer die Verbindung verliert, wird auf Wunsch vertreten und bekommt den Platz zurück', () => {
    const s = setup();
    s.anna.close();
    s.room.botVoteFrom(0, 1, true);
    expect(s.core.table.standIns).toEqual([1]);
    playGame(s);
    s.core.markReady(0, 0);
    expect(s.core.table.history).toHaveLength(1);
    const back = guestLink(s.room);
    expect(s.core.table.standIns).toEqual([]);
    expect(s.core.table.players[1]!.computer).toBe(false);
    expect(tableOf(back.got).history).toHaveLength(1);
  });
});

describe('Mau-Mau am Server-Tisch (geheim)', () => {
  function sock() {
    const toServer: ((t: string) => void)[] = [];
    const got: ToClient[] = [];
    const ws: SocketLike = {
      send: (t) => {
        const m = JSON.parse(t) as { data?: ToClient };
        if (m.data) got.push(m.data);
      },
      close: () => {},
      onMessage: (cb) => toServer.push(cb),
      onClose: () => {},
    };
    return { ws, got, send: (data: unknown) => toServer.forEach((f) => f(JSON.stringify({ data }))) };
  }

  it('der Eröffner startet mit seinen Einstellungen, der Stand übersteht einen Neustart', () => {
    const clock = fakeClock();
    let saved: unknown = null;
    const table = new SecretTable(clock, undefined, undefined, (s) => (saved = JSON.parse(JSON.stringify(s))), 'maumau');
    const till = sock();
    const anna = sock();
    table.connect(till.ws);
    till.send({ t: 'hello', name: 'Till', token: 't' });
    table.connect(anna.ws);
    anna.send({ t: 'hello', name: 'Anna', token: 'a' });
    const start = { t: 'start', rounds: 0, seats: 5, level: 'schwer', rules: { ...OPTIONS.rules, aceAgain: true, handSize: 6 } };
    anna.send(start);
    expect(table.mau).toBeNull();
    till.send(start);
    const t = table.mau!.table;
    expect(t).toMatchObject({ games: 0, rules: { aceAgain: true, handSize: 6 } });
    expect(t.players.map((p) => p.computer)).toEqual([false, false, true, true, true]);
    expect(t.levels[4]).toBe('schwer');
    expect(tableOf(till.got).seed).toBe(0);
    clock.tick();
    expect(saved).toBeTruthy();
    table.stop();
    const again = SecretTable.restore(saved as never, clock);
    expect(again.mau!.table.players).toEqual(t.players);
    const back = sock();
    again.connect(back.ws);
    back.send({ t: 'hello', name: 'Anna', token: 'a' });
    expect(back.got[0]).toEqual({ t: 'welcome', player: 1, game: 'maumau' });
    expect(tableOf(back.got).game.hands[1]).toEqual(again.mau!.table.game.hands[1]);
    again.stop();
  });
});
