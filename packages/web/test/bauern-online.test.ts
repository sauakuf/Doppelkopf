import { describe, expect, it } from 'vitest';
import { BAUERN_RULES, type BauernSeat, bauernBotAction, cardId, createRng, legalBauernPlays } from '@doppelkopf/skat-engine';
import { HostRoom } from '../src/net/room';
import { SecretTable, type SocketLike } from '../src/net/secret-table';
import { buffered } from '../src/net/transport';
import type { ToClient } from '../src/net/protocol';
import { BauernHostCore, KONTRA_MS, type OnlineBauernTable, bauernView, newOnlineBauernTable, sanitizeBauernGames, sanitizeBauernRules } from '../src/games/skat/bauern-online';

const RULES = { ...BAUERN_RULES, kontra: false };
const last = (got: ToClient[]) => [...got].reverse().find((m) => m.t === 'state') as Extract<ToClient, { t: 'state' }> | undefined;
const tableOf = (got: ToClient[]) => last(got)!.table as unknown as OnlineBauernTable;

function guestLink(room: HostRoom, name = 'Anna', token = 'a') {
  const toHost: ((m: unknown) => void)[] = [];
  const toGuest: ((m: unknown) => void)[] = [];
  const closers: (() => void)[] = [];
  const close = () => closers.forEach((f) => f());
  const got: ToClient[] = [];
  room.attach(buffered({ send: (m) => toGuest.forEach((f) => f(m)), listen: (cb) => toHost.push(cb), onClose: (cb) => closers.push(cb), close }));
  toGuest.push((m) => got.push(m as ToClient));
  const send = (m: unknown) => toHost.forEach((f) => f(m));
  send({ t: 'hello', name, token });
  return { got, send, close };
}

function fakeClock() {
  let n = 0;
  const due = new Map<number, { f: () => void; ms: number }>();
  return {
    due,
    set: (f: () => void, ms: number) => {
      due.set(++n, { f, ms });
      return n;
    },
    clear: (id: unknown) => void due.delete(id as number),
    now: () => 0,
    /** Alle gerade wartenden Wecker einmal auslösen. */
    tick() {
      for (const [id, e] of [...due]) if (due.delete(id)) e.f();
    },
  };
}

function setup(rules = RULES, games = 6, seed = 1) {
  const room = new HostRoom('Till', { lobby() {}, act() {}, ready() {}, quit() {}, vote() {}, withdraw() {}, presence() {} }, { game: 'bauernskat', maxPlayers: 2 });
  const anna = guestLink(room);
  const clock = fakeClock();
  const core = new BauernHostCore(room, newOnlineBauernTable(room.names(), { rules, games }, seed), clock);
  return { room, anna, clock, core };
}

/** Beide Menschen spielen nach den Faustregeln bis zum Ende dieses Spiels, Anna über die Verbindung. */
function playGame({ core, anna, clock }: ReturnType<typeof setup>) {
  for (let i = 0; core.table.game.phase !== 'finished'; i++) {
    if (i > 200) throw new Error('hängt');
    const g = core.table.game;
    if (core.table.kontraWait) {
      clock.tick();
      continue;
    }
    const a = bauernBotAction(g, g.turn!, 'leicht', createRng(i))!;
    if (a.seat === 0) core.act(0, a);
    else anna.send({ t: 'act', action: a });
  }
}

describe('Bauernskat online: Sicht', () => {
  it('verdeckte Karten verlassen den Gastgeber nicht, vor der Ansage nur vier offene je Spieler', () => {
    const { core, anna } = setup();
    // Alles, was in der Nachricht an Karten steht (Platzhalter ist Karo 7).
    const cardsIn = (x: unknown) => new Set([...JSON.stringify(x).matchAll(/"suit":"(\w+)","rank":"(\w+)"/g)].map((m) => `${m[1]}-${m[2]}`));
    const allowed = (n: number) => new Set(['karo-7', ...core.table.game.initialDeal.open.flatMap((cs) => cs.slice(0, n)).map((c) => `${c.suit}-${c.rank}`)]);
    expect(cardsIn(last(anna.got))).toEqual(allowed(4));
    expect(tableOf(anna.got).seed).toBe(0);
    const seat = core.table.game.turn!;
    const act = { type: 'declare', seat, kind: 'herz' } as const;
    if (seat === 0) core.act(0, act);
    else anna.send({ t: 'act', action: act });
    expect(core.table.game.phase).toBe('playing');
    expect(cardsIn(last(anna.got))).toEqual(allowed(8));
  });

  it('aufgedeckte untere Karten sind sichtbar, nach dem Spiel liegt alles offen', () => {
    const s = setup();
    let checked = 0;
    s.core.subscribe(() => {
      const t = s.core.table;
      const v = bauernView(t);
      t.game.stacks.forEach((side, seat) =>
        side.forEach((st, i) => {
          if (st.bottom && st.bottomOpen) {
            expect(v.game.stacks[seat]![i]!.bottom).toEqual(st.bottom);
            checked++;
          }
        }),
      );
    });
    playGame(s);
    expect(checked).toBeGreaterThan(0);
    expect(tableOf(s.anna.got).game.initialDeal).toEqual(s.core.table.game.initialDeal);
  });
});

describe('Bauernskat online: Ablauf', () => {
  it('ein Dritter kommt nicht an den Tisch', () => {
    const room = new HostRoom('Till', { lobby() {}, act() {}, ready() {}, quit() {}, vote() {}, withdraw() {}, presence() {} }, { game: 'bauernskat', maxPlayers: 2 });
    expect(guestLink(room).got[0]).toEqual({ t: 'welcome', player: 1, game: 'bauernskat' });
    expect(guestLink(room, 'Ben', 'b').got[0]).toMatchObject({ t: 'bye', text: 'Der Tisch ist voll.' });
  });

  it('nimmt nur eigene und erlaubte Züge an', () => {
    const { core, anna } = setup();
    const turn = core.table.game.turn!;
    const other = (1 - turn) as BauernSeat;
    const n = () => core.table.game.actions.length;
    anna.send({ t: 'act', action: { type: 'declare', seat: 0, kind: 'herz' } });
    core.act(0, { type: 'declare', seat: 1, kind: 'herz' });
    core.act(other, { type: 'declare', seat: other, kind: 'herz' });
    core.act(turn, { type: 'declare', seat: turn, kind: 'quatsch' as never });
    anna.send({ t: 'act', action: null });
    expect(n()).toBe(0);
    expect(core.act(turn, { type: 'declare', seat: turn, kind: 'herz' })).toBe(true);
    expect(core.act(turn, { type: 'play', seat: turn, card: 'unsinn' })).toBe(false);
  });

  it('spielt eine Partie zu Ende, „weiter“ erst mit beiden, danach weiterspielen mit Zustimmung', () => {
    const s = setup();
    const { core, anna } = s;
    for (let i = 0; i < 6; i++) {
      playGame(s);
      expect(core.table.history).toHaveLength(i);
      core.markReady(0, i);
      expect(core.table.history).toHaveLength(i);
      expect(core.waitingFor()).toEqual([1]);
      anna.send({ t: 'ready', game: i });
      expect(core.table.history).toHaveLength(i + 1);
      expect(core.ready).toEqual([]);
    }
    const sum = (seat: 0 | 1) => core.table.history.reduce((x, h) => x + h.scores[seat], 0);
    expect(core.table.totals).toEqual([sum(0), sum(1)]);
    // Partie zu Ende: „weiter“ bewirkt nichts mehr.
    core.markReady(0, 6);
    expect(core.table.history).toHaveLength(6);
    anna.send({ t: 'more', rounds: 3 });
    expect(core.table.more).toBeUndefined();
    anna.send({ t: 'more', rounds: 10 });
    expect(core.table.more).toEqual({ rounds: 10, yes: [1] });
    core.more(0, 10);
    expect(core.table.more).toBeUndefined();
    expect(core.table.games).toBe(16);
    expect(core.table.game.phase).toBe('declare');
  });

  it('nach der Ansage wartet die erste Karte, bis der Gegner Kontra gesagt hat oder die Zeit um ist', () => {
    for (const say of [true, false]) {
      const { core, clock } = setup({ ...BAUERN_RULES, kontra: true });
      const d = core.table.game.turn!;
      const o = (1 - d) as BauernSeat;
      core.act(d, { type: 'declare', seat: d, kind: 'grand' });
      const play = () => core.act(d, { type: 'play', seat: d, card: cardId(legalBauernPlays(core.table.game)[0]!) });
      expect(core.table.kontraWait).toBe(true);
      expect(play()).toBe(false);
      expect([...clock.due.values()].map((x) => x.ms)).toContain(KONTRA_MS);
      if (say) expect(core.act(o, { type: 'kontra', seat: o, level: 'kontra' })).toBe(true);
      else clock.tick();
      expect(core.table.kontraWait).toBeUndefined();
      expect(core.table.game.kontra).toEqual(say ? ['kontra'] : []);
      expect(play()).toBe(true);
    }
  });

  it('wer die Verbindung verliert, wird auf Wunsch vertreten und bekommt den Platz zurück', () => {
    const { core, anna, room, clock } = setup();
    anna.close();
    expect(core.table.standIns).toEqual([]);
    room.botVoteFrom(0, 1, true);
    expect(core.table.standIns).toEqual([1]);
    // Der Computer zieht nur für Anna.
    for (let i = 0; i < 80 && core.table.game.phase !== 'finished'; i++) {
      const g = core.table.game;
      if (g.turn === 0) core.act(0, bauernBotAction(g, 0, 'leicht', createRng(i))!);
      else clock.tick();
    }
    expect(core.table.game.phase).toBe('finished');
    // Till allein bringt das Spiel weiter.
    core.markReady(0, 0);
    expect(core.table.history).toHaveLength(1);
    const back = guestLink(room);
    expect(core.table.standIns).toEqual([]);
    expect(core.table.players[1]!.computer).toBe(false);
    expect(tableOf(back.got).history).toHaveLength(1);
  });
});

describe('Bauernskat am Server-Tisch (geheim)', () => {
  function sock() {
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
    return { ws, got, send: (data: unknown) => toServer.forEach((f) => f(JSON.stringify({ data }))) };
  }

  it('startet erst zu zweit und nur durch den Eröffner, der Stand übersteht einen Neustart', () => {
    const clock = fakeClock();
    let saved: unknown = null;
    const table = new SecretTable(clock, undefined, undefined, (s) => (saved = JSON.parse(JSON.stringify(s))), 'bauernskat');
    const till = sock();
    const anna = sock();
    table.connect(till.ws);
    till.send({ t: 'hello', name: 'Till', token: 't' });
    till.send({ t: 'start', rounds: 0, level: 'mittel', rules: RULES });
    expect(table.bauern).toBeNull();
    table.connect(anna.ws);
    anna.send({ t: 'hello', name: 'Anna', token: 'a' });
    anna.send({ t: 'start', rounds: 0, level: 'mittel', rules: RULES });
    expect(table.bauern).toBeNull();
    till.send({ t: 'start', rounds: 0, level: 'mittel', rules: RULES });
    // 0 heißt „ohne Ende“ und darf unterwegs nicht zur Vorgabe werden.
    expect(table.bauern!.table.games).toBe(0);
    expect(last(till.got)!.secret).toBe(true);
    expect(tableOf(till.got).seed).toBe(0);
    clock.tick();
    expect(saved).toBeTruthy();
    const again = SecretTable.restore(saved as never, clock);
    expect(again.bauern!.table.game).toEqual(table.bauern!.table.game);
    const back = sock();
    again.connect(back.ws);
    back.send({ t: 'hello', name: 'Anna', token: 'a' });
    expect(back.got[0]).toEqual({ t: 'welcome', player: 1, game: 'bauernskat' });
    expect(tableOf(back.got).players.map((p) => p.name)).toEqual(['Till', 'Anna']);
    table.stop();
    again.stop();
  });

  it('übernimmt nur gültige Regeln', () => {
    expect(sanitizeBauernRules({ scoring: 'x', kontra: 'ja', ramsch: true, extra: 1 })).toEqual(BAUERN_RULES);
    expect(sanitizeBauernRules({ passen: true, ramsch: true, scoring: 'einfach' })).toEqual({ ...BAUERN_RULES, passen: true, ramsch: true, scoring: 'einfach' });
    expect(sanitizeBauernGames(7)).toBe(10);
  });
});
