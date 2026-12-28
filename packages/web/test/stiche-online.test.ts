import { describe, expect, it } from 'vitest';
import { type Action, cardId, createRng, botAction, legalPlays, matchFinished } from '@doppelkopf/stiche-engine';
import { HostRoom } from '../src/net/room';
import { SecretTable, type SocketLike } from '../src/net/secret-table';
import { buffered } from '../src/net/transport';
import type { ToClient } from '../src/net/protocol';
import { HIDDEN, StHostCore, stViewFor } from '../src/games/stiche/st-online';
import { type StTable, newStTable, queueLevel, sanitizeOptions, stAct, stBotMove, stLastCard, stNextGame, stPlayOn } from '../src/games/stiche/st-table';
import { awayGames } from '../src/games/away';
import { stNews } from '../src/games/stiche/st-news';

const OPTIONS = sanitizeOptions({ seats: 3, course: 'hoch', top: 5, level: 'leicht' });
const last = (got: ToClient[]) => [...got].reverse().find((m) => m.t === 'state') as Extract<ToClient, { t: 'state' }> | undefined;
const tableOf = (got: ToClient[]) => last(got)!.table as unknown as StTable;

function guestLink(room: HostRoom, name: string) {
  const toHost: ((m: unknown) => void)[] = [];
  const closers: (() => void)[] = [];
  const got: ToClient[] = [];
  const close = () => closers.forEach((f) => f());
  room.attach(buffered({ send: (m) => void got.push(m as ToClient), listen: (cb) => toHost.push(cb), onClose: (cb) => closers.push(cb), close }));
  const send = (m: unknown) => toHost.forEach((f) => f(m));
  send({ t: 'hello', name, token: name });
  return { got, send, close };
}

function fakeClock() {
  let n = 0;
  const due = new Map<number, () => void>();
  return {
    set: (f: () => void) => (due.set(++n, f), n),
    clear: (id: unknown) => void due.delete(id as number),
    now: () => 0,
    tick() {
      for (const [id, f] of [...due]) if (due.delete(id)) f();
    },
  };
}

function setup(o = OPTIONS) {
  const room = new HostRoom('Till', {}, { game: 'stiche', maxPlayers: 6 });
  const anna = guestLink(room, 'Anna');
  const clock = fakeClock();
  const core = new StHostCore(room, newStTable(room.names(), o, 1), clock);
  return { room, anna, clock, core };
}

/** Till und Anna spielen nach Faustregel, der Computer über den Wecker, bis zum Ende dieses Spiels. */
function playGame({ core, anna, clock }: ReturnType<typeof setup>) {
  for (let i = 0; core.table.game.turn !== null; i++) {
    if (i > 300) throw new Error('hängt');
    const g = core.table.game;
    const a = core.table.players[g.turn!]!.computer ? null : botAction(g, g.turn!, 'leicht', createRng(i));
    if (!a) clock.tick();
    else if (a.seat === 0) core.act(0, a);
    else anna.send({ t: 'act', action: a });
  }
}

describe('Stiche ansagen: Tisch', () => {
  it('prüft Einstellungen aus Nachrichten', () => {
    expect(sanitizeOptions(null)).toEqual({ seats: 4, level: 'mittel', course: 'hoch-runter', top: 7, rules: { scoring: 'genau', mustMiss: true, trump: true } });
    expect(sanitizeOptions({ seats: 99, level: 'gott', course: 3, top: 50, rules: { scoring: 'x', mustMiss: 'ja', trump: false } })).toEqual({ seats: 6, level: 'mittel', course: 'hoch-runter', top: 7, rules: { scoring: 'genau', mustMiss: true, trump: false } });
  });
  it('füllt mit Computern auf, nie weniger Plätze als Menschen', () => {
    expect(newStTable(['Du'], OPTIONS).players.map((p) => p.computer)).toEqual([false, true, true]);
    const five = newStTable(['A', 'B', 'C', 'D', 'E'], OPTIONS);
    expect(five.players).toHaveLength(5);
    expect(new Set(newStTable(['Du'], { ...OPTIONS, seats: 6 }).players.map((p) => p.name)).size).toBe(6);
  });
  it('neue Stärke gilt erst ab dem nächsten Geben; eine Partie läuft bis zum Ende und weiter', () => {
    let t = queueLevel(newStTable(['Du'], OPTIONS, 4), 1, 'schwer');
    expect(t.players[1]).toMatchObject({ level: 'leicht', pending: 'schwer' });
    expect(queueLevel(t, 1, 'leicht').players[1]!.pending).toBeUndefined();
    for (let i = 0; !matchFinished(t); i++) {
      if (i > 400) throw new Error('hängt');
      const g = t.game;
      t = g.scores ? stNextGame(t) : stAct(t, stBotMove(t) ?? botAction(g, 0, 'leicht', createRng(i))!);
    }
    expect(t.players[1]).toEqual({ name: t.players[1]!.name, computer: true, level: 'schwer' });
    expect(t.history).toHaveLength(5);
    expect(stPlayOn(t, 4)).toBe(t);
    expect(stPlayOn(t, 3)).toMatchObject({ plan: [1, 2, 3, 4, 5, 1, 2, 3], game: { phase: 'bidding' } });
  });
  it('meldet Ansagen, Karten und Stiche zum Vorlesen', () => {
    let t = newStTable(['Du'], OPTIONS, 2); // Geber ist Platz 2, also sagt „Du“ zuerst an.
    const name = (s: number) => ['Du', 'Lotte', 'Erna'][s]!;
    const seen = { key: 0, actions: 0 };
    t = stAct(t, { type: 'bid', seat: 0, tricks: 1 });
    expect(stNews(seen, t.game, 0, 0, name).map((x) => x.text)).toEqual(['Du sagst einen Stich an.']);
    while (t.game.turn !== null) t = stAct(t, stBotMove(t) ?? stLastCard(t)!);
    const text = stNews(seen, t.game, 0, 0, name).map((x) => x.text).join(' ');
    expect(text).toMatch(/Lotte sagt .* an\. Erna sagt .* an\. Du legst .* Lotte legt .* Erna legt .* den Stich\. Spiel beendet\./);
    expect(stNews(null, t.game, 0, 0, name)).toEqual([]);
  });
});

describe('Stiche ansagen online', () => {
  it('fremde Karten und der Zufall verlassen den Gastgeber nicht', () => {
    const { core, anna } = setup({ ...OPTIONS, course: 'runter' });
    const g = core.table.game;
    const text = JSON.stringify(last(anna.got));
    const cardsIn = new Set([...text.matchAll(/"suit":"(\w+)","rank":"(\w+)"/g)].map((m) => `${m[1]}-${m[2]}`));
    expect(cardsIn).toEqual(new Set([HIDDEN, g.trumpCard!, ...g.hands[1]!].map(cardId)));
    expect(tableOf(anna.got).seed).toBe(0);
    expect(stViewFor(core.table, 0).game.hands[1]).toEqual(g.hands[1]!.map(() => HIDDEN));
  });

  it('nimmt nur eigene, erlaubte Züge an', () => {
    const { core, clock } = setup();
    while (core.table.game.turn !== 0) (core.table.players[core.table.game.turn!]!.computer ? clock.tick() : core.act(1, { type: 'bid', seat: 1, tricks: 0 }));
    const before = core.table;
    for (const a of [null, 5, { type: 'x', seat: 0 }, { type: 'bid', seat: 0, tricks: 7 }, { type: 'bid', seat: 0 }, { type: 'play', seat: 0, card: 'herz-A' }]) expect(core.act(0, a as Action)).toBe(false);
    expect(core.act(1, { type: 'bid', seat: 0, tricks: 0 })).toBe(false);
    expect(core.table).toBe(before);
  });

  it('ganze Partie: weiter erst, wenn beide bereit sind, danach gemeinsam weiterspielen', () => {
    const s = setup();
    for (let i = 0; i < 5; i++) {
      playGame(s);
      expect(s.core.table.game.cards).toBe(i + 1);
      s.core.markReady(0, i);
      expect(s.core.table.history).toHaveLength(i);
      s.anna.send({ t: 'ready', game: i });
      expect(s.core.table.history).toHaveLength(i + 1);
    }
    expect(matchFinished(s.core.table)).toBe(true);
    s.core.more(0, 3);
    expect(tableOf(s.anna.got).more).toEqual({ rounds: 3, yes: [0] });
    s.anna.send({ t: 'more', rounds: 3 });
    expect(s.core.table).toMatchObject({ plan: { length: 8 }, game: { phase: 'bidding' } });
    expect(s.core.table.more).toBeUndefined();
  });

  it('wer die Verbindung verliert, wird vertreten und bekommt seinen Platz zurück', () => {
    const { core, anna, room } = setup();
    anna.close();
    expect(core.table.players[1]!.computer).toBe(false);
    room.botVoteFrom(0, 1, true);
    expect(core.table).toMatchObject({ standIns: [1], players: { 1: { computer: true } } });
    guestLink(room, 'Anna');
    expect(core.table).toMatchObject({ standIns: [], players: { 1: { computer: false } } });
  });

  it('die letzte Karte legt sich nach der Wartezeit von selbst', () => {
    const { core, clock } = setup();
    for (let i = 0; core.table.game.phase === 'bidding'; i++) {
      const g = core.table.game;
      if (core.table.players[g.turn!]!.computer) clock.tick();
      else core.act(g.turn!, botAction(g, g.turn!, 'leicht', createRng(i))!);
    }
    expect(legalPlays(core.table.game)).toHaveLength(1);
    for (let i = 0; i < 3; i++) clock.tick();
    expect(core.table.game.phase).toBe('finished');
  });

  it('merkt sich je Teilnehmer, welche Spiele (auch) ein Computer für ihn gespielt hat', () => {
    const { room, core } = setup();
    const { handlers } = room as unknown as { handlers: { replace(p: number): void; presence(p: number, on: boolean): void; take(p: number, n: string): void } };
    expect(core.table.away).toBeUndefined();
    handlers.replace(1);
    handlers.presence(1, true);
    expect([core.table.standIns, core.table.away]).toEqual([[], [[1, 0]]]);
    // Wer einen Computer ablöst, bekommt dessen frühere Spiele nicht gutgeschrieben, das neu angesagte aber schon.
    core.table = { ...core.table, history: [{}, {}] as never };
    handlers.take(2, 'Ben');
    expect(awayGames(core.table, 2)).toEqual([0, 1]);
    // Am Ende eines Spiels einspringen ändert daran nichts mehr.
    core.table = { ...core.table, game: { ...core.table.game, phase: 'finished' } };
    handlers.replace(0);
    expect(awayGames(core.table, 0)).toEqual([]);
    core.stop();
  });

  it('Server-Tisch: startet mit Computern, speichert und setzt fort, zählt nicht für die Rangliste', () => {
    const clock = fakeClock();
    let games = 0;
    let saved: unknown = null;
    const t = new SecretTable(clock, () => games++, undefined, (s) => (saved = s), 'stiche');
    const out: string[] = [];
    const talk: ((text: string) => void)[] = [];
    const ws: SocketLike = { send: (x) => void out.push(x), close: () => {}, onMessage: (cb) => void talk.push(cb), onClose: () => {} };
    t.connect(ws);
    const say = (data: unknown) => talk.forEach((f) => f(JSON.stringify({ data })));
    say({ t: 'hello', name: 'Till', token: 'till' });
    say({ t: 'start', rounds: 0, level: 'schwer', rules: { ...OPTIONS, seats: 5 } });
    expect(t.stiche!.table.players.map((p) => p.computer)).toEqual([false, true, true, true, true]);
    clock.tick();
    expect(saved).toMatchObject({ v: 1, game: 'stiche', humans: ['Till'] });
    const again = SecretTable.restore(JSON.parse(JSON.stringify(t.snapshot())), clock);
    expect(again.stiche!.table).toEqual(t.stiche!.table);
    expect(games).toBe(0);
    t.stop();
    again.stop();
  });
});
