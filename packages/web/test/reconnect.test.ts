import { describe, expect, it } from 'vitest';
import { HostRoom, type RoomHandlers } from '../src/net/room';
import { reconnecting } from '../src/net/reconnect';
import { buffered, type Link } from '../src/net/transport';
import { type ToClient, mergeChat } from '../src/net/protocol';
import { reportError, resetErrorReporting } from '../src/error-report';

/** Zwei verbundene Enden im Speicher. */
function pair() {
  const subsA: ((m: unknown) => void)[] = [];
  const subsB: ((m: unknown) => void)[] = [];
  const closeA: (() => void)[] = [];
  const closeB: (() => void)[] = [];
  let shut = false;
  const close = () => {
    if (shut) return;
    shut = true;
    [...closeA, ...closeB].forEach((f) => f());
  };
  const host = buffered({ send: (m) => !shut && subsB.forEach((f) => f(m)), listen: (cb) => subsA.push(cb), onClose: (cb) => closeA.push(cb), close });
  const guest = buffered({ send: (m) => !shut && subsA.forEach((f) => f(m)), listen: (cb) => subsB.push(cb), onClose: (cb) => closeB.push(cb), close });
  return { host, guest };
}

/** Uhr zum Vorspulen. */
function fakeTimer() {
  let now = 0;
  let jobs: { at: number; f: () => void; id: number }[] = [];
  let next = 1;
  return {
    set: (f: () => void, ms: number) => {
      const id = next++;
      jobs.push({ at: now + ms, f, id });
      return id;
    },
    clear: (id: unknown) => (jobs = jobs.filter((j) => j.id !== id)),
    now: () => now,
    async advance(ms: number) {
      now += ms;
      const due = jobs.filter((j) => j.at <= now);
      jobs = jobs.filter((j) => j.at > now);
      for (const j of due) j.f();
      for (let i = 0; i < 5; i++) await Promise.resolve();
    },
  };
}

describe('Wiederverbinden', () => {
  it('nach einem Abbruch kommt der Spieler mit demselben Platz und seinem letzten Stand zurück', async () => {
    const room = new HostRoom('Till', {});
    const timer = fakeTimer();
    const first = pair();
    room.attach(first.host);
    let current = first;
    const link = reconnecting(
      first.guest,
      async () => {
        current = pair();
        room.attach(current.host);
        return current.guest;
      },
      { t: 'hello', name: 'Anna', token: 'anna-tab' },
      { timer },
    );
    const got: ToClient[] = [];
    const states: string[] = [];
    link.onMessage((m) => got.push(m as ToClient));
    link.onStatus((s) => states.push(s));
    expect(got[0]).toEqual({ t: 'welcome', player: 1 });
    room.started = true;
    room.sendState(() => ({ marker: 'stand-1' }) as never, [], []);
    first.host.close();
    expect(states).toEqual(['reconnecting']);
    await timer.advance(600);
    expect(states).toEqual(['reconnecting', 'online']);
    expect(room.names()).toEqual(['Till', 'Anna']);
    // Wieder aufgenommen auf Platz 1, mit dem letzten Stand.
    expect(got.filter((m) => m.t === 'welcome')).toEqual([{ t: 'welcome', player: 1 }, { t: 'welcome', player: 1 }]);
    expect(got.filter((m) => m.t === 'state')).toHaveLength(2);
    expect(room.players[1]!.link).not.toBeNull();
  });

  it('gibt nach der Frist auf und meldet das Ende; „bye“ beendet sofort', async () => {
    const timer = fakeTimer();
    const a = pair();
    let closed = 0;
    const link = reconnecting(a.guest, () => Promise.reject(new Error('weg')), { t: 'hello' }, { timer, giveUpMs: 5000 });
    link.onClose(() => closed++);
    a.host.close();
    for (let i = 0; i < 20; i++) await timer.advance(1000);
    expect(closed).toBe(1);

    const b = pair();
    let closedB = 0;
    const tries: number[] = [];
    const linkB = reconnecting(b.guest, async () => (tries.push(1), pair().guest), { t: 'hello' }, { timer });
    linkB.onClose(() => closedB++);
    b.host.send({ t: 'bye', text: 'Der Gastgeber hat den Tisch geschlossen.' });
    b.host.close();
    await timer.advance(5000);
    expect(closedB).toBe(1);
    expect(tries).toHaveLength(0);
  });

  it('selbst schließen verbindet nicht neu', async () => {
    const timer = fakeTimer();
    const a = pair();
    const tries: number[] = [];
    const link: Link = reconnecting(a.guest, async () => (tries.push(1), pair().guest), { t: 'hello' }, { timer });
    let closed = false;
    link.onClose(() => (closed = true));
    link.close();
    await timer.advance(5000);
    expect(closed).toBe(true);
    expect(tries).toHaveLength(0);
  });
});

describe('Karten neu laden und tote Verbindungen', () => {
  /** Mitspielerin am laufenden Tisch; `dead` schaltet die aktuelle Leitung stumm, ohne dass jemand einen Abbruch merkt. */
  function seated() {
    const acts: unknown[] = [];
    const room = new HostRoom('Till', { act: (_p, a) => void acts.push(a) });
    const timer = fakeTimer();
    const tries: number[] = [];
    let line = { dead: false };
    const open = () => {
      const p = pair();
      const mine = (line = { dead: false });
      room.attach({ ...p.host, send: (m) => !mine.dead && p.host.send(m) });
      return { ...p.guest, send: (m: unknown) => !mine.dead && p.guest.send(m) };
    };
    const link = reconnecting(open(), async () => (tries.push(1), open()), { t: 'hello', name: 'Anna', token: 'anna' }, { timer });
    const got: ToClient[] = [];
    link.onMessage((m) => got.push(m as ToClient));
    room.started = true;
    const stand = (marker: string) => room.sendState(() => ({ marker }) as never, [], []);
    const seen = () => got.flatMap((m) => (m.t === 'state' ? [(m.table as unknown as { marker: string }).marker] : []));
    stand('eins');
    return { room, timer, tries, link, stand, seen, acts, kill: () => void (line.dead = true) };
  }

  it('holt den letzten Stand über die bestehende Verbindung', async () => {
    const t = seated();
    expect(await t.link.refresh()).toBe(true);
    expect(t.seen()).toEqual(['eins', 'eins']);
    await t.timer.advance(20_000);
    expect(t.tries).toHaveLength(0);
  });

  it('antwortet der Tisch nicht, wird neu verbunden und der verpasste Stand kommt an', async () => {
    const t = seated();
    t.kill();
    t.stand('zwei');
    expect(t.seen()).toEqual(['eins']);
    const done = t.link.refresh();
    await t.timer.advance(4000);
    expect(await done).toBe(true);
    expect(t.tries).toHaveLength(1);
    expect(t.seen()).toEqual(['eins', 'zwei']);
    expect(t.room.isOnline(1)).toBe(true);
    // Die neue Verbindung funktioniert in beide Richtungen.
    t.link.send({ t: 'act', action: 'zug' });
    expect(t.acts).toEqual(['zug']);
  });

  it('bleibt nach einem eigenen Zug der neue Stand aus, repariert sich die Verbindung von selbst', async () => {
    const t = seated();
    t.kill();
    t.link.send({ t: 'act', action: 'verloren' });
    await t.timer.advance(4000);
    expect(t.tries).toHaveLength(0);
    await t.timer.advance(4000);
    expect(t.tries).toHaveLength(1);
    expect(t.seen()).toEqual(['eins', 'eins']);
  });

  it('meldet einen Fehlschlag, wenn der Tisch gar nicht erreichbar ist', async () => {
    const timer = fakeTimer();
    const a = pair();
    const link = reconnecting(a.guest, () => Promise.reject(new Error('weg')), { t: 'hello' }, { timer });
    const done = link.refresh();
    for (let i = 0; i < 16; i++) await timer.advance(1000);
    expect(await done).toBe(false);
  });

  it('im Warteraum kommen die Namen noch einmal', () => {
    const room = new HostRoom('Till', {});
    const a = pair();
    room.attach(a.host);
    a.guest.send({ t: 'hello', name: 'Anna', token: 'a' });
    const got: ToClient[] = [];
    a.guest.onMessage((m) => got.push(m as ToClient));
    got.length = 0;
    a.guest.send({ t: 'sync' });
    expect(got).toEqual([{ t: 'welcome', player: 1 }, { t: 'lobby', names: ['Till', 'Anna'], watchers: [], watchAllowed: true }]);
  });

  it('wer mit neuer Verbindung kommt, bevor die alte weg ist, behält seinen Platz', () => {
    const log: string[] = [];
    const room = new HostRoom('Till', { presence: (p, on) => log.push(`${p} ${on}`) });
    const join = () => {
      const x = pair();
      room.attach(x.host);
      x.guest.send({ t: 'hello', name: 'Anna', token: 'a' });
    };
    join();
    join();
    expect(room.names()).toEqual(['Till', 'Anna']);
    room.started = true;
    join();
    expect(log).toEqual(['1 true']);
    expect(room.isOnline(1)).toBe(true);
  });
});

describe('Schnell-Emojis', () => {
  it('gehen an alle, nur aus der Liste und höchstens eins pro Sekunde', () => {
    const room = new HostRoom('Till', {});
    const a = pair();
    room.attach(a.host);
    const got: ToClient[] = [];
    a.guest.onMessage((m) => got.push(m as ToClient));
    a.guest.send({ t: 'hello', name: 'Anna', token: 'a' });
    const seen: string[] = [];
    room.onEmoji((p, e) => seen.push(`${p}${e}`));
    a.guest.send({ t: 'emoji', e: '👍' });
    a.guest.send({ t: 'emoji', e: '👍' });
    a.guest.send({ t: 'emoji', e: '<script>' });
    room.emoji(0, '🍀');
    expect(got.filter((m) => m.t === 'emoji')).toEqual([
      { t: 'emoji', player: 1, e: '👍' },
      { t: 'emoji', player: 0, e: '🍀' },
    ]);
    expect(seen).toEqual(['1👍', '0🍀']);
  });
});

describe('Tischchat', () => {
  it('geht an alle, bereinigt, gebremst, und Rückkehrer bekommen die letzten Zeilen', () => {
    const room = new HostRoom('Till', {});
    const a = pair();
    room.attach(a.host);
    const got: ToClient[] = [];
    a.guest.onMessage((m) => got.push(m as ToClient));
    a.guest.send({ t: 'hello', name: 'Anna', token: 'a' });
    const seen: string[] = [];
    room.onChat((l) => seen.push(`${l.player}:${l.text}`));
    a.guest.send({ t: 'chat', text: '  Hallo\u0007  Till  ' });
    a.guest.send({ t: 'chat', text: '   ' });
    a.guest.send({ t: 'chat', text: 42 });
    room.chat(0, 'Servus');
    expect(seen).toEqual(['1:Hallo Till', '0:Servus']);
    expect(got.filter((m) => m.t === 'chat')).toEqual([
      { t: 'chat', lines: [{ id: expect.any(Number), player: 1, text: 'Hallo Till' }] },
      { t: 'chat', lines: [{ id: expect.any(Number), player: 0, text: 'Servus' }] },
    ]);
    for (let i = 0; i < 10; i++) room.chat(0, `x${i}`, Date.now() + 60_000);
    expect(seen.filter((x) => x.startsWith('0:x'))).toHaveLength(5);
    // Zurückkommen: die bisherigen Zeilen auf einmal.
    const b = pair();
    room.attach(b.host);
    const again: ToClient[] = [];
    b.guest.onMessage((m) => again.push(m as ToClient));
    b.guest.send({ t: 'hello', name: 'Anna', token: 'a' });
    const hist = again.find((m) => m.t === 'chat');
    expect(hist && hist.t === 'chat' && hist.lines.map((l) => l.text).slice(0, 2)).toEqual(['Hallo Till', 'Servus']);
  });

  it('mergeChat verwirft doppelte Zeilen', () => {
    const one = mergeChat([], [{ id: 1, player: 0, text: 'a' }]);
    expect(mergeChat(one, [{ id: 1, player: 0, text: 'a' }, { id: 2, player: 1, text: 'b' }]).map((l) => l.id)).toEqual([1, 2]);
  });
});

describe('Fehlerberichte', () => {
  it('schickt jeden Fehler einmal, höchstens zehn je Sitzung, nur mit bekanntem Server', () => {
    const g = globalThis as { localStorage?: unknown; location?: unknown; navigator?: unknown };
    const store = new Map<string, string>([['doppelkopf.online.v1', JSON.stringify({ serverUrl: 'https://x.workers.dev/' })]]);
    g.localStorage = { getItem: (k: string) => store.get(k) ?? null };
    resetErrorReporting();
    const sent: [string, string][] = [];
    const send = (u: string, b: string) => void sent.push([u, b]);
    expect(reportError({ kind: 'error', message: 'kaputt', page: '/', agent: 'test' }, send)).toBe(true);
    expect(reportError({ kind: 'error', message: 'kaputt', page: '/', agent: 'test' }, send)).toBe(false);
    for (let i = 0; i < 20; i++) reportError({ kind: 'error', message: `f${i}`, page: '/', agent: 'test' }, send);
    expect(sent).toHaveLength(10);
    expect(sent[0]![0]).toBe('https://x.workers.dev/errors');
    expect(JSON.parse(sent[0]![1])).toMatchObject({ kind: 'error', message: 'kaputt' });
    store.clear();
    resetErrorReporting();
    expect(reportError({ kind: 'error', message: 'ohne Server', page: '/', agent: 't' }, send)).toBe(false);
  });
});

describe('Verbindung verloren: warten oder per Abstimmung Computer einsetzen', () => {
  function table4() {
    const log: string[] = [];
    const h: RoomHandlers = { presence: (p, o) => log.push(`presence ${p} ${o}`), replace: (p) => log.push(`replace ${p}`) };
    const room = new HostRoom('Till', h);
    const guests = ['Anna', 'Ben', 'Cem'].map((name) => {
      const c = pair();
      room.attach(c.host);
      const got: ToClient[] = [];
      c.guest.onMessage((m) => got.push(m as ToClient));
      c.guest.send({ t: 'hello', name, token: name });
      return { ...c, got, name };
    });
    room.started = true;
    room.sendState(() => ({}) as never, [], []);
    return { room, guests, log };
  }

  it('wer geht, wird nicht sofort ersetzt; erst wenn alle anderen zustimmen', () => {
    const { room, guests, log } = table4();
    guests[2]!.host.close();
    expect(log).toEqual(['presence 3 false']);
    guests[0]!.guest.send({ t: 'botvote', target: 3, yes: true });
    expect(room.botVote).toEqual({ target: 3, yes: [1], needed: [0, 1, 2] });
    const last = guests[1]!.got.at(-1) as Extract<ToClient, { t: 'state' }>;
    expect(last.botVote?.yes).toEqual([1]);
    room.botVoteFrom(0, 3, true);
    expect(log).not.toContain('replace 3');
    guests[1]!.guest.send({ t: 'botvote', target: 3, yes: true });
    expect(log).toContain('replace 3');
    expect(room.botVote).toBeNull();
  });

  it('ein Nein beendet die Abstimmung, die Rückkehr ebenso', () => {
    const { room, guests, log } = table4();
    guests[2]!.host.close();
    room.botVoteFrom(0, 3, true);
    guests[0]!.guest.send({ t: 'botvote', target: 3, yes: false });
    expect(room.botVote).toBeNull();
    room.botVoteFrom(0, 3, true);
    const back = pair();
    room.attach(back.host);
    back.guest.send({ t: 'hello', name: 'Cem', token: 'Cem' });
    expect(room.botVote).toBeNull();
    expect(log).toContain('presence 3 true');
    expect(log).not.toContain('replace 3');
  });

  it('über verbundene Spieler kann nicht abgestimmt werden', () => {
    const { room } = table4();
    room.botVoteFrom(0, 2, true);
    expect(room.botVote).toBeNull();
  });
});

describe('Kurz weg: Spieler bittet selbst um Vertretung durch den Computer', () => {
  function table4() {
    const log: string[] = [];
    const h: RoomHandlers = { presence: (p, o) => log.push(`presence ${p} ${o}`), replace: (p) => log.push(`replace ${p}`) };
    const room = new HostRoom('Till', h);
    const guests = ['Anna', 'Ben', 'Cem'].map((name) => {
      const c = pair();
      room.attach(c.host);
      const got: ToClient[] = [];
      c.guest.onMessage((m) => got.push(m as ToClient));
      c.guest.send({ t: 'hello', name, token: name });
      return { ...c, got, name };
    });
    room.started = true;
    room.sendState(() => ({}) as never, [], []);
    return { room, guests, log };
  }

  it('die anderen stimmen zu, dann spielt ein Computer; „Ich bin zurück“ gibt den Platz ohne Abstimmung zurück', () => {
    const { room, guests, log } = table4();
    guests[0]!.guest.send({ t: 'brb', on: true });
    expect(room.botVote).toEqual({ target: 1, self: true, yes: [], needed: [0, 2, 3] });
    const last = guests[1]!.got.at(-1) as Extract<ToClient, { t: 'state' }>;
    expect(last.botVote?.self).toBe(true);
    room.botVoteFrom(0, 1, true);
    guests[1]!.guest.send({ t: 'botvote', target: 1, yes: true });
    expect(log).not.toContain('replace 1');
    guests[2]!.guest.send({ t: 'botvote', target: 1, yes: true });
    expect(log).toContain('replace 1');
    expect(room.botVote).toBeNull();
    expect(room.players[1]!.brb).toBe(true);
    // Neu verbinden ändert nichts: Der Computer spielt weiter, bis der Spieler sich zurückmeldet.
    guests[0]!.host.close();
    const again = pair();
    room.attach(again.host);
    again.guest.send({ t: 'hello', name: 'Anna', token: 'Anna' });
    expect(log).not.toContain('presence 1 true');
    expect(room.snapshot().players[1]).toMatchObject({ brb: true });
    again.guest.send({ t: 'brb', on: false });
    expect(log).toContain('presence 1 true');
    expect(room.players[1]!.brb).toBe(false);
  });

  it('ein Nein oder das Zurückziehen beendet die Bitte; allein mit Computern gilt sie sofort', () => {
    const { room, guests, log } = table4();
    guests[0]!.guest.send({ t: 'brb', on: true });
    guests[1]!.guest.send({ t: 'botvote', target: 1, yes: false });
    expect(room.botVote).toBeNull();
    guests[0]!.guest.send({ t: 'brb', on: true });
    guests[0]!.guest.send({ t: 'brb', on: false });
    expect(room.botVote).toBeNull();
    expect(log).not.toContain('replace 1');

    const solo: string[] = [];
    const r = new HostRoom('Till', { replace: (p) => solo.push(`replace ${p}`) });
    r.started = true;
    r.brbFrom(0, true);
    expect(solo).toEqual(['replace 0']);
    expect(r.players[0]!.brb).toBe(true);
  });

  it('wer kurz weg ist, stimmt nicht mit und hält keine Abstimmung auf', () => {
    const { room, guests, log } = table4();
    room.brbFrom(0, true);
    for (const g of guests) g.guest.send({ t: 'botvote', target: 0, yes: true });
    expect(log).toContain('replace 0');
    guests[2]!.host.close();
    guests[0]!.guest.send({ t: 'botvote', target: 3, yes: true });
    expect(room.botVote?.needed).toEqual([1, 2]);
    room.botVoteFrom(0, 3, true);
    expect(room.botVote?.yes).toEqual([1]);
    guests[1]!.guest.send({ t: 'botvote', target: 3, yes: true });
    expect(log).toContain('replace 3');
  });
});

describe('Spielstärke eines Computers per Abstimmung ändern', () => {
  function table2(computers = [2, 3]) {
    const log: string[] = [];
    const h: RoomHandlers = { computers: () => computers, setLevel: (t, l) => log.push(`level ${t} ${l}`) };
    const room = new HostRoom('Till', h);
    const guest = pair();
    room.attach(guest.host);
    const got: ToClient[] = [];
    guest.guest.onMessage((m) => got.push(m as ToClient));
    guest.guest.send({ t: 'hello', name: 'Anna', token: 'Anna' });
    room.started = true;
    room.sendState(() => ({}) as never, [], []);
    return { room, guest, got, log };
  }

  it('gilt erst, wenn alle verbundenen Menschen zustimmen', () => {
    const { room, guest, got, log } = table2();
    guest.guest.send({ t: 'levelvote', target: 3, level: 'schwer', yes: true });
    expect(room.levelVote).toEqual({ target: 3, level: 'schwer', by: 1, yes: [1], needed: [0, 1] });
    expect((got.at(-1) as Extract<ToClient, { t: 'state' }>).levelVote?.level).toBe('schwer');
    expect(log).toEqual([]);
    room.levelVoteFrom(0, 3, 'schwer', true);
    expect(log).toEqual(['level 3 schwer']);
    expect(room.levelVote).toBeNull();
    expect((got.at(-1) as Extract<ToClient, { t: 'state' }>).levelVote).toBeNull();
  });

  it('ein Nein beendet die Abstimmung; „alle Computer“ geht mit -1', () => {
    const { room, guest, log } = table2();
    room.levelVoteFrom(0, -1, 'leicht', true);
    expect(room.levelVote?.target).toBe(-1);
    guest.guest.send({ t: 'levelvote', target: -1, level: 'leicht', yes: false });
    expect(room.levelVote).toBeNull();
    expect(log).toEqual([]);
  });

  it('nur ein Vorschlag zugleich; nur Computer und gültige Stärken', () => {
    const { room, guest } = table2();
    room.levelVoteFrom(0, 1, 'schwer', true); // Anna ist ein Mensch
    expect(room.levelVote).toBeNull();
    room.levelVoteFrom(0, 2, 'superschwer' as never, true);
    expect(room.levelVote).toBeNull();
    room.levelVoteFrom(0, 2, 'schwer', true);
    guest.guest.send({ t: 'levelvote', target: 3, level: 'leicht', yes: true });
    expect(room.levelVote).toMatchObject({ target: 2, level: 'schwer', yes: [0] });
    // Wer vorgeschlagen hat, kann den Vorschlag ersetzen.
    room.levelVoteFrom(0, 3, 'leicht', true);
    expect(room.levelVote).toMatchObject({ target: 3, level: 'leicht', yes: [0] });
  });

  it('wer die Verbindung verliert, hält die Abstimmung nicht auf', () => {
    const { room, guest, log } = table2();
    room.levelVoteFrom(0, 2, 'schwer', true);
    guest.host.close();
    expect(log).toEqual(['level 2 schwer']);
    expect(room.levelVote).toBeNull();
  });
});
