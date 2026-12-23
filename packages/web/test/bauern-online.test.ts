import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BAUERN_RULES, type BauernSeat, bauernBotAction, cardId, createRng, legalBauernPlays } from '@doppelkopf/skat-engine';
import { HostRoom } from '../src/net/room';
import { SecretTable, type SocketLike } from '../src/net/secret-table';
import { buffered } from '../src/net/transport';
import type { ToClient } from '../src/net/protocol';
import { BauernHostCore, KONTRA_MS, type OnlineBauernTable, bauernView, newOnlineBauernTable, sanitizeBauernGames, sanitizeBauernRules } from '../src/games/skat/bauern-online';
import { BauernBoard } from '../src/games/skat/BauernScreen';

const RULES = { ...BAUERN_RULES, kontra: false };
const last = (got: ToClient[]) => [...got].reverse().find((m) => m.t === 'state') as Extract<ToClient, { t: 'state' }> | undefined;
const tableOf = (got: ToClient[]) => last(got)!.table as unknown as OnlineBauernTable;

function guestLink(room: HostRoom, name = 'Anna', token = 'a', hello: object = {}) {
  const toHost: ((m: unknown) => void)[] = [];
  const toGuest: ((m: unknown) => void)[] = [];
  const closers: (() => void)[] = [];
  const close = () => closers.forEach((f) => f());
  const got: ToClient[] = [];
  room.attach(buffered({ send: (m) => toGuest.forEach((f) => f(m)), listen: (cb) => toHost.push(cb), onClose: (cb) => closers.push(cb), close }));
  toGuest.push((m) => got.push(m as ToClient));
  const send = (m: unknown) => toHost.forEach((f) => f(m));
  send({ t: 'hello', name, token, ...hello });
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
  const room = new HostRoom('Till', {}, { game: 'bauernskat', maxPlayers: 2 });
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
    const room = new HostRoom('Till', {}, { game: 'bauernskat', maxPlayers: 2 });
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

describe('Bauernskat online: Zuschauen', () => {
  const cardsIn = (x: unknown) => new Set([...JSON.stringify(x).matchAll(/"suit":"(\w+)","rank":"(\w+)"/g)].map((m) => `${m[1]}-${m[2]}`));

  it('Zuschauer sehen in jedem Moment genau dasselbe wie die Spieler, egal wessen Karten sie verlangen', () => {
    const s = setup();
    const ben = guestLink(s.room, 'Ben', 'b', { watch: true });
    expect(ben.got[0]).toEqual({ t: 'welcome', player: -1, game: 'bauernskat' });
    let states = 0;
    s.core.subscribe(() => {
      for (const look of ['all', 0, 1]) {
        ben.send({ t: 'look', look });
        expect(tableOf(ben.got)).toEqual(tableOf(s.anna.got));
      }
      const g = s.core.table.game;
      if (g.phase === 'finished') return;
      // Was noch verdeckt liegt, steht nirgends in der Nachricht (Karo 7 ist der Platzhalter).
      const sent = cardsIn(last(ben.got));
      for (const st of g.stacks.flat()) if (st.bottom && !st.bottomOpen && cardId(st.bottom) !== cardId({ suit: 'karo', rank: '7' })) expect(sent).not.toContain(`${st.bottom.suit}-${st.bottom.rank}`);
      states++;
    });
    playGame(s);
    expect(states).toBeGreaterThan(20);
    expect(last(s.anna.got)!.watchers).toEqual([{ name: 'Ben', look: 1 }]);
  });

  it('Zuschauer lösen nichts aus und gehen, wenn das Zuschauen ausgeschaltet wird', () => {
    const { core, room } = setup();
    const ben = guestLink(room, 'Ben', 'b', { watch: true });
    const before = core.table;
    const seat = before.game.turn!;
    ben.send({ t: 'act', action: { type: 'declare', seat, kind: 'herz' } });
    expect(core.table).toBe(before);
    room.setWatchAllowed(false);
    expect(ben.got.at(-1)).toMatchObject({ t: 'bye' });
  });

  it('die Anzeige spricht Zuschauer nie als Spieler an', () => {
    const s = setup();
    const show = () => {
      const t = bauernView(s.core.table);
      const html = renderToStaticMarkup(createElement(BauernBoard, { table: t, watched: 'Till', opponent: 'Anna', act: () => {}, onNext: () => {}, deck: 'franzoesisch', kontraWait: !!t.kontraWait }));
      expect(html).toContain('Stapel von Till');
      expect(html.replace('Du schaust zu', '')).not.toMatch(/\bDu\b|\bdich\b|Deine|<button|undefined|NaN/);
    };
    show();
    s.core.subscribe(show);
    for (let i = 0; i < 6; i++) {
      playGame(s);
      s.core.markReady(0, i);
      s.anna.send({ t: 'ready', game: i });
    }
    expect(s.core.table.history).toHaveLength(6);
  });
});

describe('Bauernskat online: für jemanden einsteigen', () => {
  /** Anna ist weg und wird vertreten, das erste Spiel ist zu Ende; Ben kam mitten im Spiel. */
  function away() {
    const s = setup();
    s.anna.close();
    const early = guestLink(s.room, 'Ben', 'b');
    expect(early.got[0]).toMatchObject({ t: 'bye', mayWatch: true });
    s.room.botVoteFrom(0, 1, true);
    const ben = guestLink(s.room, 'Ben', 'b');
    return { ...s, ben };
  }
  const tillPlays = ({ core, clock }: ReturnType<typeof setup>) => {
    for (let i = 0; i < 200 && core.table.game.phase !== 'finished'; i++) {
      const g = core.table.game;
      if (g.turn === 0) core.act(0, bauernBotAction(g, 0, 'leicht', createRng(i))!);
      else clock.tick();
    }
    expect(core.table.game.phase).toBe('finished');
  };

  it('beim nächsten Geben samt Punktestand; Anna kann danach nur noch zuschauen', () => {
    const s = away();
    expect(s.ben.got.at(-1)).toMatchObject({ t: 'waiting', replaces: 'Anna', vacant: true, now: 'frei' });
    expect(s.room.joinInfo()).toEqual({ next: [{ name: 'Ben', seat: 1 }], vote: null });
    tillPlays(s);
    s.core.markReady(0, 0);
    expect(s.core.table.players).toEqual([{ name: 'Till', computer: false }, { name: 'Ben', computer: false }]);
    expect(s.core.table.standIns).toEqual([]);
    expect(s.core.table.totals).toEqual(s.core.table.history[0]!.scores);
    expect(s.room.names()).toEqual(['Till', 'Ben']);
    expect(s.ben.got.filter((m) => m.t === 'welcome')).toEqual([{ t: 'welcome', player: 1, game: 'bauernskat' }]);
    playGame({ ...s, anna: s.ben });
    expect(guestLink(s.room).got[0]).toMatchObject({ t: 'bye', mayWatch: true });
    // Ben behält den Platz auch nach einem Abbruch.
    s.ben.close();
    expect(guestLink(s.room, 'Ben', 'b').got[0]).toMatchObject({ t: 'welcome', player: 1 });
  });

  it('sofort, wenn der Gegner zustimmt; das Spiel läuft vom jetzigen Stand weiter', () => {
    const s = away();
    for (let i = 0; i < 20 && s.core.table.game.tricks.length < 2; i++) {
      const g = s.core.table.game;
      if (g.turn === 0) s.core.act(0, bauernBotAction(g, 0, 'leicht', createRng(i))!);
      else s.clock.tick();
    }
    const { actions } = s.core.table.game;
    s.ben.send({ t: 'join', on: true, now: true });
    expect(s.room.joinInfo()!.vote).toMatchObject({ name: 'Ben', seat: 1, needed: [0], vacant: true });
    s.room.joinVoteFrom(0, true);
    expect(s.core.table.players[1]).toEqual({ name: 'Ben', computer: false });
    expect(s.core.table.game.actions).toEqual(actions);
    playGame({ ...s, anna: s.ben });
  });

  it('kommt Anna vorher zurück, behält sie ihren Platz und Ben darf zuschauen', () => {
    const s = away();
    s.ben.send({ t: 'join', on: true, now: true });
    const back = guestLink(s.room);
    expect(back.got[0]).toMatchObject({ t: 'welcome', player: 1 });
    expect(s.ben.got.at(-1)).toMatchObject({ t: 'bye', mayWatch: true, text: expect.stringContaining('Anna ist zurück') });
    expect(s.room.joinInfo()).toBeUndefined();
    s.room.joinVoteFrom(0, true);
    expect(s.core.table.players[1]).toEqual({ name: 'Anna', computer: false });
  });

  it('auch wer zuschaut, kann sich vormerken; kommt Anna zurück, schaut er weiter zu', () => {
    const s = setup();
    const ben = guestLink(s.room, 'Ben', 'b', { watch: true });
    expect(last(ben.got)!.joining).toBeUndefined();
    s.anna.close();
    s.room.botVoteFrom(0, 1, true);
    expect(last(ben.got)!.joining).toBe(false);
    ben.send({ t: 'join', on: true });
    expect(last(ben.got)!.joining).toBe(true);
    guestLink(s.room);
    expect(last(ben.got)!.joining).toBeUndefined();
    expect(s.room.watchers.map((w) => w.name)).toEqual(['Ben']);
    expect(ben.got.some((m) => m.t === 'bye')).toBe(false);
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
