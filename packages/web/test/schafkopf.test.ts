import { createRng, cardId } from '@doppelkopf/skat-engine';
import { type GameAction, DEFAULT_RULES, legalPlays, schafkopfBotAction } from '@doppelkopf/schafkopf-engine';
import { describe, expect, it } from 'vitest';
import { HostRoom } from '../src/net/room';
import { SecretTable, type SocketLike } from '../src/net/secret-table';
import { buffered } from '../src/net/transport';
import type { ToClient } from '../src/net/protocol';
import { newsSince } from '../src/games/schafkopf/news';
import { cardSrc, contractLabel, resultText } from '../src/games/schafkopf/labels';
import { type OnlineSchafkopfTable, SchafkopfHostCore, newOnlineTable, schafkopfView } from '../src/games/schafkopf/online';
import { type SchafkopfTable, act, botJob, lastCard, newTable, nextGame, playOn, queueLevel, runBotJob, sanitizeRounds, sanitizeRules } from '../src/games/schafkopf/table';

const OPTIONS = { rules: DEFAULT_RULES, rounds: 1, levels: ['leicht', 'mittel', 'leicht'] as const };
const options = () => ({ ...OPTIONS, levels: [...OPTIONS.levels] });
const human = (t: SchafkopfTable, seat: number, i = 0): GameAction => schafkopfBotAction(t.game, seat, 'leicht', createRng(i))!;

function finishGame(t: SchafkopfTable): SchafkopfTable {
  for (let i = 0; t.game.phase !== 'finished'; i++) {
    const job = botJob(t);
    t = act(t, job ? runBotJob(job)! : human(t, t.game.turn!, i));
  }
  return t;
}

const last = (got: ToClient[]) => [...got].reverse().find((m) => m.t === 'state') as Extract<ToClient, { t: 'state' }>;
const tableOf = (got: ToClient[]) => last(got).table as unknown as OnlineSchafkopfTable;

function guest(room: HostRoom, name = 'Anna', token = 'a') {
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

describe('Schafkopf gegen Computer', () => {
  it('spielt eine ganze Runde, der Geber wechselt, danach geht es auf Wunsch weiter', () => {
    let t = newTable(['Du'], options(), 2);
    expect(t.session.players.map((p) => p.computer)).toEqual([false, true, true, true]);
    for (let i = 0; i < 4; i++) {
      expect(t.game.config.dealer).toBe((2 + i) % 4);
      t = nextGame(finishGame(t));
    }
    expect(t.session).toMatchObject({ finished: true });
    expect(t.session.totals.reduce((a, b) => a + b)).toBe(0);
    expect(playOn(t, 3)).toBe(t);
    expect(playOn(t, 2)).toMatchObject({ session: { finished: false, rounds: 3 }, game: { phase: 'bidding' } });
  });

  it('eine neue Stärke gilt erst ab dem nächsten Geben, die alte nimmt sie zurück', () => {
    let t = queueLevel(newTable(['Du'], options()), 1, 'schwer');
    expect(t.levels[0]).toBe('leicht');
    expect(queueLevel(t, 1, 'leicht').pendingLevels).toEqual({});
    t = nextGame(finishGame(t));
    expect(t.levels[0]).toBe('schwer');
    expect(t.pendingLevels).toBeUndefined();
  });

  it('legt nur die letzte Karte eines Menschen von selbst', () => {
    let t = newTable(['A', 'B', 'C', 'D'], options());
    for (let i = 0; t.game.phase !== 'finished'; i++) {
      const auto = lastCard(t);
      expect(!!auto).toBe(t.game.phase === 'playing' && t.game.hands[t.game.turn!]!.length === 1);
      t = act(t, auto ?? human(t, t.game.turn!, i));
    }
  });

  it('übernimmt nur gültige Regeln', () => {
    expect(sanitizeRules({ geier: true, allPass: 'quatsch', soloValue: 20, kontra: 'ja', x: 1 })).toEqual({ ...DEFAULT_RULES, geier: true, soloValue: 20 });
    expect(sanitizeRules(null)).toEqual(DEFAULT_RULES);
    expect([sanitizeRounds(8), sanitizeRounds(999), sanitizeRounds('4')]).toEqual([8, 4, 4]);
  });
});

describe('Schafkopf: Texte', () => {
  it('nennt Karten und Spiele im deutschen Blatt bayerisch', () => {
    expect(contractLabel({ type: 'ruf', suit: 'kreuz' }, 'deutsch')).toBe('Rufspiel auf Eichel-Sau');
    expect(contractLabel({ type: 'solo', suit: 'pik', tout: true }, 'franzoesisch')).toBe('Pik-Solo Tout');
    expect(decodeURIComponent(cardSrc({ suit: 'pik', rank: 'A' }, 'deutsch'))).toContain('Sau');
  });
  it('Ergebnis in der richtigen Person', () => {
    const r = { type: 'spiel', contract: { type: 'ruf', suit: 'pik' }, declarer: 1, partner: 0, won: true, partyEyes: 70, eyes: [], schneider: false, schwarz: false } as const;
    const name = (s: number) => ['Du', 'Resi', 'Sepp', 'Vroni'][s]!;
    expect(resultText({ ...r, eyes: [] }, name, 'franzoesisch')).toBe('Du und Resi gewinnt Rufspiel auf Pik Ass mit 70 Augen.');
    expect(resultText({ ...r, eyes: [], partner: 2, won: false }, name, 'franzoesisch')).toBe('Resi und Sepp verlieren Rufspiel auf Pik Ass mit 70 Augen.');
  });
  it('Meldungen: jede Karte, jeder Stich und das Ergebnis genau einmal', () => {
    const t = finishGame(newTable(['Du'], { ...options(), rules: { ...DEFAULT_RULES, allPass: 'ramsch' } }));
    const text = newsSince(t.game, 0, 0, (s) => t.session.players[s]!.name, 'franzoesisch').map((l) => l.text);
    expect(text.filter((x) => / leg(t|st) /.test(x))).toHaveLength(32);
    expect(text.filter((x) => x.includes('den Stich'))).toHaveLength(8);
    expect(newsSince(t.game, t.game.actions.length, 0, String, 'franzoesisch')).toHaveLength(1);
  });
});

describe('Schafkopf online', () => {
  const setup = () => {
    const room = new HostRoom('Till', {}, { game: 'schafkopf', maxPlayers: 4 });
    const anna = guest(room);
    const clock = fakeClock();
    const core = new SchafkopfHostCore(room, newOnlineTable(room.names(), { rules: { ...DEFAULT_RULES, allPass: 'ramsch' }, rounds: 1, level: 'leicht' }, 3), clock);
    return { room, anna, clock, core };
  };
  const playOut = ({ core, anna, clock }: ReturnType<typeof setup>) => {
    for (let i = 0; core.table.game.phase !== 'finished'; i++) {
      if (i > 200) throw new Error('hängt');
      const s = core.table.game.turn!;
      if (core.table.session.players[s]!.computer) clock.tick();
      // Der Zug entsteht aus Annas eigener Sicht: Mehr braucht sie nicht.
      else if (s === 1) anna.send({ t: 'act', action: human(tableOf(anna.got), 1, i) });
      else core.act(0, human(core.table, 0, i));
    }
  };

  it('fremde Karten verlassen den Gastgeber nicht, nach dem Spiel liegt alles offen', () => {
    const s = setup();
    let checked = 0;
    s.core.subscribe(() => {
      const g = s.core.table.game;
      if (g.phase === 'finished') return;
      const v = schafkopfView(s.core.table, 1);
      expect(v.seed).toBe(0);
      expect(v.game.hands[1]).toEqual(g.hands[1]);
      expect(v.game.initialHands.map((h) => h.length)).toEqual([0, 8, 0, 0]);
      const shown = new Set([...g.initialHands[1]!, ...g.tricks.flatMap((t) => t.plays.map((p) => p.card)), ...(g.currentTrick?.plays.map((p) => p.card) ?? [])].map(cardId));
      const sent = new Set([...JSON.stringify(v.game).matchAll(/"suit":"(\w+)","rank":"(\w+)"/g)].map((m) => `${m[1]}-${m[2]}`));
      for (const id of sent) if (id !== 'karo-7') expect(shown.has(id)).toBe(true);
      checked++;
    });
    playOut(s);
    expect(checked).toBeGreaterThan(20);
    expect(tableOf(s.anna.got).game.initialHands).toEqual(s.core.table.game.initialHands);
  });

  it('nimmt nur eigene und erlaubte Züge an; weiter geht es, wenn beide bereit sind', () => {
    const s = setup();
    expect(s.core.act(0, { type: 'pass', seat: 1 })).toBe(false);
    expect(s.core.act(0, null as never)).toBe(false);
    expect(s.core.act(0, { type: 'play', seat: 0, card: 'karo-7' })).toBe(false);
    expect(s.core.act(0, { type: 'declare', seat: 0, contract: { type: 'quatsch' } as never })).toBe(false);
    s.anna.send({ t: 'act', action: { type: 'pass', seat: 1 } });
    expect(s.core.table.game.actions).toHaveLength(0);
    s.core.markReady(0, 0);
    expect(s.core.ready).toEqual([]);
    playOut(s);
    s.core.markReady(0, 0);
    expect(s.core.waitingFor()).toEqual([1]);
    s.anna.send({ t: 'ready', game: 0 });
    expect(s.core.table.session.games).toHaveLength(1);
    expect(s.core.table.game.phase).toBe('bidding');
  });

  it('wer die Verbindung verliert, wird nach Zustimmung vertreten und kommt an seinen Platz zurück', () => {
    const s = setup();
    s.anna.close();
    s.room.botVoteFrom(0, 1, true);
    expect(s.core.table.standIns).toEqual([1]);
    for (let i = 0; s.core.table.game.phase !== 'finished'; i++) if (s.core.table.game.turn === 0) s.core.act(0, human(s.core.table, 0, i)); else s.clock.tick();
    const back = guest(s.room);
    expect(back.got[0]).toMatchObject({ t: 'welcome', player: 1 });
    expect(s.core.table.standIns).toEqual([]);
  });

  it('Zuschauen gibt es nicht: Dafür fehlt eine eigene Ansicht', () => {
    const { room, core } = setup();
    const got: ToClient[] = [];
    room.attach(buffered({ send: (m) => got.push(m as ToClient), listen: (cb) => cb({ t: 'hello', name: 'Ben', token: 'b', watch: true }), onClose: () => {}, close: () => {} }));
    expect(got.map((m) => m.t)).toEqual(['bye']);
    expect(room.watchers).toEqual([]);
    core.stop();
  });

  it('Server-Tisch: startet mit geprüften Einstellungen, übersteht einen Neustart', () => {
    const clock = fakeClock();
    const table = new SecretTable(clock, undefined, undefined, undefined, 'schafkopf');
    const got: ToClient[] = [];
    const connect = (t: SecretTable) => {
      let say: (text: string) => void = () => {};
      const ws: SocketLike = { send: (x) => { const m = JSON.parse(x) as { data?: ToClient }; if (m.data) got.push(m.data); }, close: () => {}, onMessage: (cb) => (say = cb), onClose: () => {} };
      t.connect(ws);
      return (data: unknown) => say(JSON.stringify({ data }));
    };
    const send = connect(table);
    send({ t: 'hello', name: 'Till', token: 't' });
    send({ t: 'start', rounds: 8, level: 'schwer', rules: { soloValue: 20, geier: 7 }, tips: [0] });
    expect(tableOf(got)).toMatchObject({ seed: 0, tips: true, levels: ['schwer', 'schwer', 'schwer'], session: { rounds: 8, rules: { ...DEFAULT_RULES, soloValue: 20 } } });
    const saved = JSON.parse(JSON.stringify(table.snapshot()));
    table.stop();
    const again = SecretTable.restore(saved, clock);
    connect(again)({ t: 'hello', name: 'Till', token: 't' });
    expect(tableOf(got).game.hands[0]).toEqual(saved.schafkopf.table.game.hands[0]);
    again.stop();
  });
});

it('erlaubte Karten aus der eigenen Sicht sind dieselben wie am Tisch', () => {
  let t: OnlineSchafkopfTable = newOnlineTable(['A', 'B', 'C', 'D'], { rules: { ...DEFAULT_RULES, allPass: 'ramsch' }, rounds: 1, level: 'leicht' });
  for (let i = 0; t.game.phase !== 'finished'; i++) {
    const s = t.game.turn!;
    expect(legalPlays(schafkopfView(t, s).game)).toEqual(legalPlays(t.game));
    t = { ...t, ...act(t, human(t, s, i)) };
  }
});
