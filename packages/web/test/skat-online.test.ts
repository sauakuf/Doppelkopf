import { describe, expect, it, vi } from 'vitest';
import { ISKO_RULES, KNEIPE_RULES, type Card, type GameAction, applyAction, cardId, legalPlays, sameCard, skatBotAction, createRng } from '@doppelkopf/skat-engine';
import { HostRoom } from '../src/net/room';
import { buffered } from '../src/net/transport';
import type { ToClient } from '../src/net/protocol';
import { type OnlineSkatTable, HIDDEN, SkatHostCore, newOnlineSkatTable, skatViewFor } from '../src/games/skat/skat-online';
import { playerAt } from '../src/games/skat/skat-table';

/** Platzhalter statt einer Karte, die man nicht sehen darf? */
const isHiddenCard = (c: Card) => sameCard(c, HIDDEN);

function pair() {
  const subsA: ((m: unknown) => void)[] = [];
  const subsB: ((m: unknown) => void)[] = [];
  const closeA: (() => void)[] = [];
  const closeB: (() => void)[] = [];
  const shut = () => [...closeA, ...closeB].forEach((f) => f());
  const host = buffered({ send: (m) => subsB.forEach((f) => f(m)), listen: (cb) => subsA.push(cb), onClose: (cb) => closeA.push(cb), close: shut });
  const guest = buffered({ send: (m) => subsA.forEach((f) => f(m)), listen: (cb) => subsB.push(cb), onClose: (cb) => closeB.push(cb), close: shut });
  const got: ToClient[] = [];
  guest.onMessage((m) => got.push(m as ToClient));
  return { host, guest, got, close: shut };
}

/** Uhr zum Weiterdrehen von Hand. */
function fakeClock() {
  let n = 0;
  const due = new Map<number, () => void>();
  return {
    set: (f: () => void) => {
      due.set(++n, f);
      return n;
    },
    clear: (id: unknown) => void due.delete(id as number),
    /** Alle fälligen Computerzüge ausführen (auch die, die dabei neu entstehen), höchstens `max`. */
    run(max = 500) {
      let i = 0;
      while (due.size && i++ < max) {
        const [id, f] = due.entries().next().value as [number, () => void];
        due.delete(id);
        f();
      }
    },
    get pending() {
      return due.size;
    },
  };
}

const opts = { rules: ISKO_RULES, rounds: 1, level: 'leicht' as const };

function room3(names = ['Till', 'Anna']) {
  const room = new HostRoom('Till', {}, { game: 'skat', maxPlayers: 5 });
  const guests = names.slice(1).map((n, i) => {
    const p = pair();
    room.attach(p.host);
    p.guest.send({ t: 'hello', name: n, token: 't' + i });
    return p;
  });
  return { room, guests };
}

const lastState = (got: ToClient[]) => [...got].reverse().find((m) => m.t === 'state') as Extract<ToClient, { t: 'state' }> | undefined;

describe('Skat online: Sicht eines Mitspielers', () => {
  it('zeigt nur die eigenen Karten, Skat und fremde Hände sind Platzhalter, ohne Mischwert', () => {
    const t = newOnlineSkatTable(['Till', 'Anna', 'Ben'], opts, 42, 0);
    for (let p = 0; p < 3; p++) {
      const v = skatViewFor(t, p);
      const seat = t.next.seatPlayers.indexOf(p);
      expect(v.seed).toBe(0);
      expect(v.game.hands[seat]).toEqual(t.game.hands[seat]);
      for (let s = 0; s < 3; s++) if (s !== seat) expect(v.game.hands[s]!.every(isHiddenCard)).toBe(true);
      expect(v.game.skat.every(isHiddenCard)).toBe(true);
      expect(v.game.initialHands.filter((h) => h.length > 0)).toHaveLength(1);
      // Nichts Verdecktes im Text der Nachricht.
      const raw = JSON.stringify(v.game);
      for (const c of t.game.skat) if (!t.game.hands[seat]!.some((x) => cardId(x) === cardId(c))) expect(raw.includes(`"suit":"${c.suit}","rank":"${c.rank}"`) && !(c.suit === 'karo' && c.rank === '7')).toBe(false);
    }
  });

  it('gedrückte Karten sieht nur der Alleinspieler; nach dem Spiel ist alles offen', () => {
    let t: OnlineSkatTable = newOnlineSkatTable(['Till', 'Anna', 'Ben'], opts, 7, 0);
    const rng = createRng(1);
    let soloistSeen = false;
    while (t.game.phase !== 'finished') {
      const g = t.game;
      let a: GameAction | null = null;
      for (const s of [0, 1, 2] as const) a ??= skatBotAction(g, s, 'leicht', rng);
      t = { ...t, game: applyAction(g, a!) };
      if (t.game.phase === 'playing' && t.game.soloist !== null && !t.game.declaration?.hand && !soloistSeen) {
        soloistSeen = true;
        const sol = playerAt(t, t.game.soloist);
        const other = [0, 1, 2].find((p) => p !== sol)!;
        expect(skatViewFor(t, sol).game.discarded).toEqual(t.game.discarded);
        expect(skatViewFor(t, other).game.discarded.every(isHiddenCard)).toBe(true);
        const disc = skatViewFor(t, other).game.actions.find((x) => x.type === 'discard');
        if (disc && disc.type === 'discard') expect(disc.cards).toEqual(['?', '?']);
      }
    }
    expect(skatViewFor(t, 1).game.initialSkat).toEqual(t.game.initialSkat);
  });
});

describe('Skat online: Ablauf beim Gastgeber', () => {
  it('nimmt Züge nur für den eigenen Sitz an, Computer ziehen, Mitspieler bekommen ihre Sicht', () => {
    const { room, guests } = room3(['Till', 'Anna']);
    expect(guests[0]!.got[0]).toEqual({ t: 'welcome', player: 1, game: 'skat' });
    const clock = fakeClock();
    const core = new SkatHostCore(room, newOnlineSkatTable(room.names(), opts, 5, 0), clock);
    expect(core.table.session.players.map((p) => p.computer)).toEqual([false, false, true]);
    const st = lastState(guests[0]!.got)!;
    expect(st.table).toBeTruthy();
    // Zug für einen fremden Sitz wird verworfen.
    const t = core.table;
    const annaSeat = t.next.seatPlayers.indexOf(1);
    const wrong = { type: 'pass', seat: ((annaSeat + 1) % 3) as 0 | 1 | 2 } as GameAction;
    const before = core.table.game.actions.length;
    guests[0]!.guest.send({ t: 'act', action: wrong });
    expect(core.table.game.actions.length).toBe(before);
  });

  it('spielt eine ganze Liste mit zwei Menschen und einem Computer; „weiter“ erst, wenn alle bereit sind', () => {
    const { room, guests } = room3(['Till', 'Anna']);
    const clock = fakeClock();
    const core = new SkatHostCore(room, newOnlineSkatTable(room.names(), { ...opts, rules: KNEIPE_RULES }, 11, 0), clock);
    core.tempo = 0;
    const rng = createRng(3);
    const humanMove = () => {
      const t = core.table;
      const g = t.game;
      for (const p of [0, 1]) {
        const seat = t.next.seatPlayers.indexOf(p) as 0 | 1 | 2;
        const a = skatBotAction(g, seat, 'leicht', rng);
        if (!a) continue;
        if (p === 0) core.act(0, a);
        else guests[0]!.guest.send({ t: 'act', action: a });
        return true;
      }
      return false;
    };
    let guard = 0;
    while (!core.table.session.finished && guard++ < 5000) {
      if (core.table.game.phase === 'finished') {
        const n = core.table.session.games.length;
        core.markReady(0, n);
        expect(core.table.session.games.length).toBe(n);
        guests[0]!.guest.send({ t: 'ready', game: n });
        continue;
      }
      if (!humanMove()) clock.run(1);
    }
    expect(core.table.session.finished).toBe(true);
    expect(core.table.session.games).toHaveLength(3);
    const st = lastState(guests[0]!.got)!;
    expect((st.table as unknown as OnlineSkatTable).session.finished).toBe(true);

    // Doch weiterspielen: erst, wenn beide derselben Anzahl zustimmen.
    const anna = guests[0]!.guest;
    anna.send({ t: 'more', rounds: 2 });
    expect(core.table.session.more).toEqual({ rounds: 2, yes: [1] });
    core.more(0, 1);
    expect(core.table.session.finished).toBe(true);
    core.more(0, 0);
    expect(core.table.session.more).toBeUndefined();
    anna.send({ t: 'more', rounds: 1 });
    core.more(0, 1);
    expect(core.table.session.finished).toBe(false);
    expect(core.table.bookedStandInGames).toEqual(core.table.standInGames);
    expect(core.ready).toEqual([]);
    const view = lastState(guests[0]!.got)!.table as unknown as OnlineSkatTable;
    expect(view.session.finished).toBe(false);
    expect(view.game.hands[view.next.seatPlayers.indexOf(0)]!.every(isHiddenCard)).toBe(true);
  });

  it('zu viert setzt der Geber aus und sieht keine Karten', () => {
    const { room } = room3(['Till', 'Anna', 'Ben', 'Cleo']);
    const core = new SkatHostCore(room, newOnlineSkatTable(room.names(), opts, 9, 0), fakeClock());
    const t = core.table;
    expect(t.session.players).toHaveLength(4);
    expect(t.game.config.tableSize).toBe(4);
    const dealer = t.session.dealer;
    expect(t.next.seatPlayers).not.toContain(dealer);
    const v = skatViewFor(t, dealer);
    expect(v.game.hands.every((h) => h.every(isHiddenCard))).toBe(true);
  });

  it.each(['fuenf-geber-setzt-aus', 'fuenf-alle-spielen'] as const)('Skat zu fünft (%s): drei Menschen, zwei Computer, eine ganze Runde', (variant) => {
    const { room, guests } = room3(['Till', 'Anna', 'Ben']);
    const clock = fakeClock();
    const core = new SkatHostCore(room, newOnlineSkatTable(room.names(), { ...opts, rules: KNEIPE_RULES, variant }, 5, 0), clock);
    core.tempo = 0;
    expect(core.table.session.players).toHaveLength(5);
    expect(core.table.levels).toHaveLength(4);
    expect(core.table.game.hands).toHaveLength(variant === 'fuenf-alle-spielen' ? 5 : 4);
    // Mitspieler sehen nur die eigenen Karten.
    const v = skatViewFor(core.table, 1);
    const mine = v.next.seatPlayers.indexOf(1);
    v.game.hands.forEach((h, s) => {
      if (s !== mine) expect(h.every(isHiddenCard)).toBe(true);
    });
    const rng = createRng(4);
    const humanMove = () => {
      const t = core.table;
      for (const p of [0, 1, 2]) {
        const seat = t.next.seatPlayers.indexOf(p);
        if (seat < 0) continue;
        const a = skatBotAction(t.game, seat, 'leicht', rng);
        if (!a) continue;
        if (p === 0) core.act(0, a);
        else guests[p - 1]!.guest.send({ t: 'act', action: a });
        return true;
      }
      return false;
    };
    let guard = 0;
    while (!core.table.session.finished && guard++ < 20000) {
      if (core.table.game.phase === 'finished') {
        const n = core.table.session.games.length;
        core.markReady(0, n);
        guests.forEach((g) => g.guest.send({ t: 'ready', game: n }));
        continue;
      }
      if (!humanMove()) clock.run(1);
    }
    expect(core.table.session.finished).toBe(true);
    expect(core.table.session.games).toHaveLength(5);
  });

  it('wer die Verbindung verliert, wird nach Abstimmung vertreten und bekommt den Platz zurück', () => {
    const { room, guests } = room3(['Till', 'Anna', 'Ben']);
    const clock = fakeClock();
    const core = new SkatHostCore(room, newOnlineSkatTable(room.names(), opts, 13, 0), clock);
    guests[0]!.close();
    expect(room.isOnline(1)).toBe(false);
    room.botVoteFrom(0, 1, true);
    guests[1]!.guest.send({ t: 'botvote', target: 1, yes: true });
    expect(core.table.standIns).toEqual([1]);
    expect(core.table.session.players[1]!.computer).toBe(true);
    const back = pair();
    room.attach(back.host);
    back.guest.send({ t: 'hello', name: 'Anna', token: 't0' });
    expect(core.table.standIns).toEqual([]);
    expect(core.table.session.players[1]!.computer).toBe(false);
    expect(lastState(back.got)).toBeTruthy();
  });

  it('eine Karte spielen geht nur, wenn sie erlaubt ist', () => {
    const { room } = room3(['Till', 'Anna', 'Ben']);
    const core = new SkatHostCore(room, newOnlineSkatTable(room.names(), opts, 21, 0), fakeClock());
    const rng = createRng(9);
    while (core.table.game.phase !== 'playing') {
      const t = core.table;
      for (const p of [0, 1, 2]) {
        const seat = t.next.seatPlayers.indexOf(p) as 0 | 1 | 2;
        const a = skatBotAction(t.game, seat, 'leicht', rng);
        if (a) {
          // Gäste gehen über den Raum, hier direkt in den Kern.
          core.act(p, a);
          break;
        }
      }
    }
    const g = core.table.game;
    const p = playerAt(core.table, g.turn!);
    const ok = legalPlays(g)[0]!;
    expect(core.act(p, { type: 'play', seat: g.turn!, card: 'kreuz-X' } as GameAction)).toBe(false);
    expect(core.act(p, { type: 'play', seat: g.turn!, card: cardId(ok) })).toBe(true);
  });
});

import { SecretTable, type SocketLike } from '../src/net/secret-table';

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

describe('Skat am Server-Tisch (geheim)', () => {
  it('startet mit den Regeln von Teilnehmer 0, niemand sieht fremde Karten, Stand übersteht einen Neustart', () => {
    const clock = { ...fakeClock(), now: () => 0 };
    let saved: unknown = null;
    const table = new SecretTable(clock, undefined, undefined, (s) => (saved = s), 'skat');
    const till = sock();
    const anna = sock();
    table.connect(till.ws);
    till.send({ t: 'hello', name: 'Till', token: 't' });
    table.connect(anna.ws);
    anna.send({ t: 'hello', name: 'Anna', token: 'a' });
    expect(till.got).toContainEqual({ t: 'welcome', player: 0, game: 'skat' });
    anna.send({ t: 'start', rounds: 2, level: 'leicht', rules: KNEIPE_RULES });
    expect(table.skat).toBeNull();
    till.send({ t: 'start', rounds: 2, level: 'quatsch', rules: { ...KNEIPE_RULES, kontraMax: 'unsinn', extra: 1 } });
    const core = table.skat!;
    expect(core.table.session.settings.rules.kontra).toBe(true);
    expect(core.table.session.settings.rules.kontraMax).toBe('re');
    expect(core.table.levels).toEqual(['mittel', 'mittel']);
    const st = lastState(till.got)!;
    expect(st.secret).toBe(true);
    const view = st.table as unknown as OnlineSkatTable;
    const mine = core.table.next.seatPlayers.indexOf(0);
    expect(view.seed).toBe(0);
    view.game.hands.forEach((h, s) => s !== mine && expect(h.every(isHiddenCard)).toBe(true));
    // Speichern (gebündelt) und fortsetzen.
    clock.run(3);
    expect(saved).toBeTruthy();
    const again = SecretTable.restore(saved as never, clock);
    expect(again.game).toBe('skat');
    expect(again.skat!.table.game.initialHands).toEqual(core.table.game.initialHands);
    table.stop();
    again.stop();
  });
});

describe('Skat am Server-Tisch: niemand verbunden', () => {
  it('Abrechnung und „weiter“ bleiben stehen, bis jemand zurück ist, auch nach einem Neustart', () => {
    const clock = { ...fakeClock(), now: () => 0 };
    const start = new SecretTable(clock, undefined, undefined, undefined, 'skat');
    const hello = (t: SecretTable) => {
      const w = sock();
      t.connect(w.ws);
      w.send({ t: 'hello', name: 'Till', token: 't' });
      return w;
    };
    const till = hello(start);
    till.send({ t: 'start', rounds: 2, level: 'leicht', rules: ISKO_RULES });
    const core = start.skat!;
    const rng = createRng(2);
    for (let i = 0; core.table.game.phase !== 'finished' && i < 500; i++) {
      const seat = core.table.next.seatPlayers.indexOf(0);
      const a = skatBotAction(core.table.game, seat as 0, 'leicht', rng);
      if (a) till.send({ t: 'act', action: a });
      else clock.run(1);
    }
    const n = core.table.session.games.length;
    till.ws.close();
    expect(core.table.game.phase).toBe('finished');
    expect(core.table.session.games).toHaveLength(n);
    const again = SecretTable.restore(JSON.parse(JSON.stringify(start.snapshot())), clock);
    expect(again.skat!.table.session.games).toHaveLength(n);
    const back = hello(again);
    expect(again.skat!.table.game.phase).toBe('finished');
    back.send({ t: 'ready', game: n });
    expect(again.skat!.table.session.games).toHaveLength(n + 1);
    start.stop();
    again.stop();
  });
});

describe('Skat online: stärkste Computerstufe', () => {
  it('rechnet nebenher; ein neuer Zustand währenddessen löst keinen doppelten Zug aus', async () => {
    const { room } = room3();
    const clock = fakeClock();
    // Geber so, dass ein Computer zuerst reizt.
    let core: SkatHostCore | null = null;
    for (let dealer = 0; dealer < 3 && !core; dealer++) {
      const t = newOnlineSkatTable(['Till', 'Anna'], { ...opts, level: 'profi' }, 5, dealer);
      if (t.session.players[playerAt(t, t.game.turn!)]!.computer) core = new SkatHostCore(room, t, clock);
    }
    core!.changed();
    expect(clock.pending).toBe(0);
    // Ohne Worker werden die Computergegner beim ersten Zug geladen, das kann dauern. Danach darf kein zweiter Zug folgen.
    await vi.waitFor(() => expect(clock.pending).toBe(1));
    await new Promise((r) => setTimeout(r, 0));
    expect(clock.pending).toBe(1);
    clock.run(1);
    expect(core!.table.game.actions).toHaveLength(1);
    core!.stop();
  });
});
