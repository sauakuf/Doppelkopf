import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { type Seat, cardId, simpleBotAction } from '@doppelkopf/engine';
import { type Table, actorOf } from '../src/table-logic';
import { bottomSeat, isOpenSeat, myPlayer, sittersOf } from '../src/table-info';
import { trickSummary } from '../src/a11y';
import { MAX_WATCHERS } from '../src/net/room';
import { viewFor } from '../src/net/redact';
import { SecretTable, type SocketLike } from '../src/net/secret-table';
import type { Look, ToClient, ToHost } from '../src/net/protocol';
import { Final, Result } from '../src/components/Results';
import { Opponent, Watching } from '../src/components/Seats';
import { WatchersNote } from '../src/components/Watchers';
import { DEFAULT_PREFS } from '../src/prefs';
import { PrefsCtx } from '../src/prefs-context';
import { ISKO_RULES, applyAction, cardId as skatId, createRng, formatOf, legalBids, legalCalls, partnerOf, skatBotAction } from '@doppelkopf/skat-engine';
import { type OnlineSkatTable, newOnlineSkatTable, skatViewFor, skatViewForWatcher } from '../src/games/skat/skat-online';
import { skatCardLabel } from '../src/games/skat/cards';
import { SkatBoard } from '../src/games/skat/SkatScreen';

const html = (el: React.ReactElement) => renderToStaticMarkup(<PrefsCtx.Provider value={DEFAULT_PREFS}>{el}</PrefsCtx.Provider>);

function fakeClock() {
  let now = 0;
  const timers = new Map<number, { fn: () => void; at: number }>();
  let id = 0;
  return {
    clock: { set: (fn: () => void, ms: number) => (timers.set(++id, { fn, at: now + ms }), id), clear: (x: unknown) => void timers.delete(x as number), now: () => now },
    /** Nächsten Wecker auslösen. */
    step() {
      const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) return;
      timers.delete(next[0]);
      now = Math.max(now, next[1].at);
      next[1].fn();
    },
  };
}

type State = Extract<ToClient, { t: 'state' }>;

function connect(table: SecretTable, hello: Partial<Extract<ToHost, { t: 'hello' }>> & { name: string }) {
  const toServer: ((t: string) => void)[] = [];
  const closers: (() => void)[] = [];
  const got: ToClient[] = [];
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    closers.forEach((f) => f());
  };
  const ws: SocketLike = {
    send: (t) => {
      const m = JSON.parse(t) as { data?: ToClient };
      if (m.data) got.push(m.data);
    },
    close,
    onMessage: (cb) => toServer.push(cb),
    onClose: (cb) => closers.push(cb),
  };
  table.connect(ws);
  const send = (data: ToHost) => toServer.forEach((f) => f(JSON.stringify({ data })));
  send({ t: 'hello', token: hello.name, ...hello });
  return {
    got,
    send,
    close,
    isClosed: () => closed,
    state: () => got.filter((m) => m.t === 'state').at(-1) as State,
    bye: () => (got.find((m) => m.t === 'bye') as { text: string } | undefined)?.text,
    welcome: () => (got.filter((m) => m.t === 'welcome').at(-1) as { player: number } | undefined)?.player,
  };
}

function start(seats = 4) {
  const c = fakeClock();
  const table = new SecretTable(c.clock);
  const till = connect(table, { name: 'Till' });
  const anna = connect(table, { name: 'Anna' });
  till.send({ t: 'start', seats, rounds: 1, level: 'leicht' });
  return { ...c, table, till, anna };
}

/** Wie der Client: Sicht eines Zuschauers als Tisch. */
const asTable = (s: State): Table => ({ ...s.table, me: -1, human: -1 as Seat, look: s.look });
const ids = (hands: readonly (readonly Parameters<typeof cardId>[0][])[]) => hands.map((h) => h.map(cardId));

/** Bis zum Spielende: Menschen über ihre Verbindung, Computer über die Uhr. */
function playGame(t: ReturnType<typeof start>, each: () => void = () => {}) {
  const core = t.table.core!;
  for (let i = 0; i < 400 && core.table.game.phase !== 'finished'; i++) {
    each();
    const seat = actorOf(core.table.game)!;
    const p = core.table.next.seatPlayers[seat]!;
    if (p > 1) t.step();
    else [t.till, t.anna][p]!.send({ t: 'act', action: simpleBotAction(core.table.game, seat)! });
  }
  expect(core.table.game.phase).toBe('finished');
}

describe('Zuschauen am Online-Tisch', () => {
  it('kommt ins laufende Spiel, sieht alle Karten oder genau die Sicht einer Person', () => {
    const t = start();
    const core = t.table.core!;
    const ben = connect(t.table, { name: 'Ben', watch: true });
    expect(ben.welcome()).toBe(-1);
    expect(core.table.session.players.map((p) => p.name)).not.toContain('Ben');
    playGame(t, () => {
      const real = core.table;
      ben.send({ t: 'look', look: 'all' });
      expect(ben.state().look).toBe('all');
      expect(ids(ben.state().table.game.hands)).toEqual(ids(real.game.hands));
      ben.send({ t: 'look', look: 1 });
      expect(ben.state().look).toBe(1);
      // Nicht mehr, als Anna selbst sieht.
      expect(ben.state().table).toEqual(JSON.parse(JSON.stringify(viewFor(real, 1))));
      expect(ben.state().table).toEqual(t.anna.state().table);
      // Mitspieler sehen weiterhin nur ihre eigenen Karten.
      expect(t.till.state().table).toEqual(JSON.parse(JSON.stringify(viewFor(real, 0))));
    });
    // Der Zuschauer hält das nächste Spiel nicht auf.
    const n = core.table.session.games.length;
    t.till.send({ t: 'ready', game: n });
    t.anna.send({ t: 'ready', game: n });
    expect(core.table.session.games.length).toBe(n + 1);
  });

  it('alle am Tisch erfahren, wer zuschaut und wessen Karten er sieht', () => {
    const t = start();
    const ben = connect(t.table, { name: 'Anna', token: 'ben', watch: true });
    expect(t.till.state().watchers).toEqual([{ name: 'Anna 2', look: 'all' }]);
    ben.send({ t: 'look', look: 0 });
    for (const p of [t.till, t.anna, ben]) expect(p.state().watchers).toEqual([{ name: 'Anna 2', look: 0 }]);
    const note = (me: number) => html(<WatchersNote info={t.till.state()} players={t.table.core!.table.session.players} me={me} />);
    expect(note(0)).toContain('Schaut zu: Anna 2 (deine Karten)');
    expect(note(1)).toContain('Schaut zu: Anna 2 (Karten von Till)');
    ben.close();
    expect(t.till.state().watchers).toEqual([]);
  });

  it('kann nichts auslösen: kein Zug, kein Chat, kein Emoji, keine Stimme, keine Einstellung', () => {
    const t = start();
    const core = t.table.core!;
    const ben = connect(t.table, { name: 'Ben', watch: true });
    const before = core.table;
    const seat = actorOf(before.game)!;
    const seen = t.till.got.length;
    ben.send({ t: 'act', action: simpleBotAction(before.game, seat)! });
    ben.send({ t: 'chat', text: 'Anna hat die Dulle' });
    ben.send({ t: 'emoji', e: '👍' });
    ben.send({ t: 'quit', wanted: true });
    ben.send({ t: 'brb', on: true });
    ben.send({ t: 'levelvote', target: -1, level: 'gott', yes: true });
    ben.send({ t: 'watching', on: false });
    for (const look of [99, -1, 1.5, 'x', null]) ben.send({ t: 'look', look: look as never });
    expect(core.table).toBe(before);
    expect(t.till.got.length).toBe(seen);
    expect(ben.isClosed()).toBe(false);
    // Mitlesen geht.
    t.till.send({ t: 'chat', text: 'Hallo' });
    expect(ben.got.at(-1)).toMatchObject({ t: 'chat', lines: [{ text: 'Hallo' }] });
  });

  it('nur wer den Tisch eröffnet hat, schaltet das Zuschauen aus; das übersteht einen Neustart', () => {
    const t = start();
    const ben = connect(t.table, { name: 'Ben', watch: true });
    t.anna.send({ t: 'watching', on: false });
    expect(ben.isClosed()).toBe(false);
    t.till.send({ t: 'watching', on: false });
    expect(ben.bye()).toContain('keine Zuschauer');
    expect(ben.isClosed()).toBe(true);
    expect(t.till.state()).toMatchObject({ watchers: [], watchAllowed: false });
    const again = SecretTable.restore(JSON.parse(JSON.stringify(t.table.snapshot())), t.clock);
    expect(connect(again, { name: 'Ben', watch: true }).bye()).toContain('keine Zuschauer');
    const back = connect(again, { name: 'Till' });
    back.send({ t: 'watching', on: true });
    expect(connect(again, { name: 'Ben', watch: true }).welcome()).toBe(-1);
  });

  it('im Warteraum: belegt keinen Platz und sieht das Spiel ab dem Start', () => {
    const c = fakeClock();
    const table = new SecretTable(c.clock);
    const till = connect(table, { name: 'Till' });
    const ben = connect(table, { name: 'Ben', watch: true, look: 0 });
    expect(till.got.at(-1)).toMatchObject({ t: 'lobby', names: ['Till'], watchers: [{ name: 'Ben', look: 0 }] });
    till.send({ t: 'start', rounds: 1, level: 'leicht' });
    expect(table.core!.table.session.players.filter((p) => !p.computer)).toHaveLength(1);
    expect(ben.state().table).toEqual(till.state().table);
  });

  it('Mitspieler bleiben Mitspieler; Rückkehr behält die Auswahl; es gibt eine Obergrenze; Bauernskat lehnt ab', () => {
    const t = start();
    // Wer schon einen Platz hat, bekommt mit „Zuschauen“ keine fremden Karten.
    const anna = connect(t.table, { name: 'Anna', watch: true });
    expect(anna.welcome()).toBe(1);
    expect(t.table.room.watchers).toHaveLength(0);
    const ben = connect(t.table, { name: 'Ben', watch: true, look: 1 });
    const ben2 = connect(t.table, { name: 'Ben', watch: true, look: 1 });
    expect(ben.isClosed()).toBe(true);
    expect(t.table.room.watchInfo().watchers).toEqual([{ name: 'Ben', look: 1 }]);
    const seen = ben2.got.length;
    ben2.send({ t: 'sync' });
    expect(ben2.got.length).toBe(seen + 1);
    for (let i = 1; i < MAX_WATCHERS; i++) expect(connect(t.table, { name: `Z${i}`, watch: true }).bye()).toBeUndefined();
    expect(connect(t.table, { name: 'Zuviel', watch: true }).bye()).toContain('genug');
    // Die freien Computerplätze sind vergeben: Danach bleibt nur das Zuschauen.
    for (const n of ['Frei 1', 'Frei 2']) connect(t.table, { name: n });
    expect(connect(t.table, { name: 'Cleo' }).bye()).toContain('„Zuschauen“');
    const bauern = new SecretTable(t.clock, undefined, undefined, undefined, 'bauernskat');
    expect(connect(bauern, { name: 'Ben', watch: true }).bye()).toContain('Bauernskat');
  });

  it('Anzeige: offene Karten nur, wo sie erlaubt sind, und nichts klingt nach „Du“', () => {
    const t = start(5);
    const ben = connect(t.table, { name: 'Ben', watch: true });
    const all = asTable(ben.state());
    expect(myPlayer(all)).toBe(-1);
    expect(html(<Opponent table={all} seat={0} active={false} />)).toContain('openhand');
    expect(html(<Watching table={all} active={false} look="Wahl" />)).toContain('openhand fan');
    expect(trickSummary(all)).toContain('Du schaust zu.');
    const seated = all.next.seatPlayers[1]!;
    ben.send({ t: 'look', look: seated });
    const one = asTable(ben.state());
    expect(bottomSeat(one)).toBe(1);
    expect([0, 1, 2, 3].filter((s) => isOpenSeat(one, s as Seat))).toEqual([1]);
    expect(html(<Opponent table={one} seat={0} active={false} />)).toContain('backs');
    // Setzt die Person aus, liegt keine Hand offen.
    ben.send({ t: 'look', look: sittersOf(all)[0]! });
    const out = asTable(ben.state());
    expect([0, 1, 2, 3].filter((s) => isOpenSeat(out, s as Seat))).toEqual([]);
    expect(new Set(ids(out.game.hands).flat()).size).toBe(1);
    playGame(t);
    const done = asTable(ben.state());
    const res = html(<Result table={done} onNext={() => {}} button="Schließen" />);
    expect(res).not.toContain('ausgesetzt');
    expect(res).not.toContain('Was hätte ich');
    const end = html(<Final table={done} onRestart={() => {}} />);
    expect(end).toContain('Till');
    expect(end).not.toContain('Legacy');
  });
});

describe('Zuschauen am Skat-Tisch', () => {
  const plain = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
  const skatOf = (s: State) => s.table as unknown as OnlineSkatTable;

  function startSkat(names = ['Till', 'Anna'], extra: Partial<Extract<ToHost, { t: 'start' }>> = {}) {
    const c = fakeClock();
    const table = new SecretTable(c.clock, undefined, undefined, undefined, 'skat');
    const people = names.map((name) => connect(table, { name }));
    people[0]!.send({ t: 'start', rounds: 2, level: 'leicht', ...extra });
    return { ...c, table, people, core: table.skat! };
  }

  /** Bis zum Spielende: Menschen über ihre Verbindung (mit den Zügen eines Computers), Computer über die Uhr. */
  function playSkat(t: ReturnType<typeof startSkat>, each: () => void = () => {}) {
    const rng = createRng(3);
    for (let i = 0; i < 400 && t.core.table.game.phase !== 'finished'; i++) {
      each();
      const g = t.core.table.game;
      const p = t.core.table.next.seatPlayers[g.turn!]!;
      if (p >= t.people.length) t.step();
      else t.people[p]!.send({ t: 'act', action: skatBotAction(g, g.turn!, 'leicht', rng) as never });
    }
    expect(t.core.table.game.phase).toBe('finished');
  }

  const board = (s: State) => {
    const noop = () => {};
    return html(<SkatBoard table={skatOf(s)} me={-1} look={s.look} lookPicker="Wahl" act={noop} onNext={noop} onMore={noop} onSheet={noop} onHelp={noop} deck="franzoesisch" />);
  };

  it('kommt ins laufende Spiel, sieht alle Karten samt Skat oder genau die Sicht einer Person', () => {
    const t = startSkat();
    const ben = connect(t.table, { name: 'Ben', watch: true });
    expect(ben.got.find((m) => m.t === 'welcome')).toEqual({ t: 'welcome', player: -1, game: 'skat' });
    playSkat(t, () => {
      const real = t.core.table;
      ben.send({ t: 'look', look: 'all' });
      expect(ben.state().look).toBe('all');
      expect(skatOf(ben.state())).toEqual(plain({ ...real, seed: 0 }));
      ben.send({ t: 'look', look: 1 });
      expect(ben.state().look).toBe(1);
      // Nicht mehr, als Anna selbst sieht.
      expect(skatOf(ben.state())).toEqual(plain(skatViewFor(real, 1)));
      expect(ben.state().table).toEqual(t.people[1]!.state().table);
      expect(skatOf(t.people[0]!.state())).toEqual(plain(skatViewFor(real, 0)));
    });
    expect(t.people[0]!.state().watchers).toEqual([{ name: 'Ben', look: 1 }]);
    // Der Zuschauer entscheidet nichts und hält das nächste Spiel nicht auf.
    const end = board(ben.state());
    expect(end).toContain('Spielliste');
    expect(end).not.toContain('Nächstes Spiel');
    ben.send({ t: 'ready', game: 0 });
    expect(t.core.ready).toEqual([]);
    for (const p of t.people) p.send({ t: 'ready', game: 0 });
    expect(t.core.table.session.games.length).toBe(1);
  });

  it('kann nichts auslösen, und wer eröffnet hat, schaltet das Zuschauen aus', () => {
    const t = startSkat();
    const ben = connect(t.table, { name: 'Ben', watch: true });
    const before = t.core.table;
    const g = before.game;
    ben.send({ t: 'act', action: skatBotAction(g, g.turn!, 'leicht', createRng(1)) as never });
    ben.send({ t: 'more', rounds: 2 });
    ben.send({ t: 'watching', on: false });
    expect(t.core.table).toBe(before);
    expect(ben.isClosed()).toBe(false);
    t.people[0]!.send({ t: 'watching', on: false });
    expect(ben.bye()).toContain('keine Zuschauer');
    // Die freien Computerplätze sind vergeben: Danach bleibt nur das Zuschauen.
    for (const n of ['Frei 1', 'Frei 2']) connect(t.table, { name: n });
    expect(connect(t.table, { name: 'Cleo' }).bye()).not.toContain('„Zuschauen“');
    t.people[0]!.send({ t: 'watching', on: true });
    expect(connect(t.table, { name: 'Cleo' }).bye()).toContain('„Zuschauen“');
  });

  it('Anzeige: alle Hände und der Skat offen, sonst nur die gewählte Person unten; wer aussetzt, zeigt keine', () => {
    const t = startSkat(['Till', 'Anna', 'Cleo', 'Dora']);
    const ben = connect(t.table, { name: 'Ben', watch: true });
    const { game, next, session } = t.core.table;
    const all = board(ben.state());
    expect(all.match(/Karten von /g)).toHaveLength(3);
    for (const c of game.skat) expect(all).toContain(`aria-label="${skatCardLabel(c, 'franzoesisch')}"`);
    expect(all).toContain('Wahl');
    expect(all).toContain('gibt und setzt aus');
    expect(all).not.toContain('Du ');
    ben.send({ t: 'look', look: next.seatPlayers[1]! });
    const one = board(ben.state());
    expect(one.match(/Karten von /g)).toHaveLength(1);
    expect(one).toContain(`openhand fan" role="group" aria-label="Karten von ${session.players[next.seatPlayers[1]!]!.name}"`);
    for (const c of game.hands[1]!) expect(one).toContain(`aria-label="${skatCardLabel(c, 'franzoesisch')}"`);
    ben.send({ t: 'look', look: [0, 1, 2, 3].find((p) => !next.seatPlayers.includes(p))! });
    expect(board(ben.state())).not.toContain('Karten von ');
    expect(new Set(skatOf(ben.state()).game.hands.flat().map(skatId)).size).toBe(1);
  });

  it('zu fünft mit Partner: wer alle Karten sieht, sieht den Partner sofort, sonst nur beim Partner selbst', () => {
    const names = ['Till', 'Anna', 'Cleo', 'Dora', 'Emil'];
    let t = newOnlineSkatTable(names, { rules: { ...ISKO_RULES, partner: true }, rounds: 1, level: 'leicht', variant: 'fuenf-alle-spielen' }, 3, 0);
    const act = (a: Parameters<typeof applyAction>[1]) => (t = { ...t, game: applyAction(t.game, a) });
    while (t.game.phase === 'bidding') {
      const seat = t.game.turn!;
      act(t.game.bidding.awaitingAnswer || t.game.bidding.value ? { type: 'pass', seat } : { type: 'bid', seat, value: legalBids(t.game)[0]! });
    }
    const seat = t.game.soloist!;
    act({ type: 'pickup', seat });
    act({ type: 'discard', seat, cards: t.game.hands[seat]!.filter((c) => c.rank !== 'A').slice(0, formatOf(t.game).skatSize).map(skatId) });
    const ruf = legalCalls(t.game, seat, { kind: 'grand', hand: false })[0]!;
    act({ type: 'declare', seat, declaration: { kind: 'grand', hand: false, schneider: false, schwarz: false, ouvert: false, ruf } });
    const partner = partnerOf(t.game)!;
    const seen = (look: Look) => board({ table: skatViewForWatcher(t, look), look } as unknown as State);
    const shows = (look: Look) => seen(look).includes('>Partner<');
    expect(shows('all')).toBe(true);
    for (let s = 0; s < 5; s++) expect(shows(t.next.seatPlayers[s]!)).toBe(s === partner);
    expect(seen('all')).toContain('Gedrückt');
  });
});
