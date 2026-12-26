/// <reference types="@cloudflare/workers-types" />
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openSqlite } from '../../../server/sqlite-node';
import { type Env, RatingsStore, Room } from '../../../server/worker';

/** Server-Seite einer WebSocket, wie sie das Durable Object sieht. */
class FakeSocket {
  sent: Record<string, unknown>[] = [];
  closed = false;
  attachment: unknown = null;
  private listeners = new Map<string, ((e: { data?: string }) => void)[]>();
  accept() {}
  send(t: string) {
    if (!this.closed) this.sent.push(JSON.parse(t) as Record<string, unknown>);
  }
  close() {
    this.closed = true;
  }
  addEventListener(type: string, f: (e: { data?: string }) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), f]);
  }
  emit(type: string, data?: string) {
    for (const f of this.listeners.get(type) ?? []) f({ data });
  }
  serializeAttachment(a: unknown) {
    this.attachment = a;
  }
  deserializeAttachment() {
    return this.attachment;
  }
}

/** Speicher eines Durable Objects; bleibt über einen „Neustart“ (neues Room-Objekt) erhalten. */
function fakeStorage() {
  const data = new Map<string, unknown>();
  let alarm: number | null = null;
  return {
    data,
    get: async (k: string) => structuredClone(data.get(k)),
    put: async (k: string, v: unknown) => void data.set(k, structuredClone(v)),
    delete: async (k: string | string[]) => void (Array.isArray(k) ? k : [k]).forEach((x) => data.delete(x)),
    getAlarm: async () => alarm,
    setAlarm: async (t: number) => void (alarm = t),
  };
}

let last: FakeSocket;
function fakeState(storage: ReturnType<typeof fakeStorage>) {
  const sockets: { ws: FakeSocket; tags: string[] }[] = [];
  return {
    storage,
    acceptWebSocket: (ws: FakeSocket, tags: string[]) => void sockets.push({ ws, tags }),
    getWebSockets: (tag: string) => sockets.filter((s) => s.tags.includes(tag) && !s.ws.closed).map((s) => s.ws),
    blockConcurrencyWhile: (f: () => Promise<unknown>) => f(),
  };
}

async function boot(storage = fakeStorage(), env: Partial<Env> = {}) {
  const room = new Room(fakeState(storage) as unknown as DurableObjectState, env as Env);
  await Promise.resolve();
  await vi.advanceTimersByTimeAsync(0);
  return { room, storage };
}

async function connect(room: Room, query: string): Promise<FakeSocket> {
  await room.fetch(new Request(`https://dk.test/room/ABCDEF?${query}`));
  return last;
}
const send = (room: Room, ws: FakeSocket, m: unknown) => room.webSocketMessage(ws as unknown as WebSocket, JSON.stringify(m));
const types = (ws: FakeSocket) => ws.sent.map((m) => m.type);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    'WebSocketPair',
    class {
      0: FakeSocket;
      1: FakeSocket;
      constructor() {
        this[0] = new FakeSocket();
        this[1] = last = new FakeSocket();
      }
    },
  );
  // Node kennt Status 101 nicht.
  const R = Response;
  vi.stubGlobal('Response', class extends R {
    constructor(body?: BodyInit | null, init?: ResponseInit & { webSocket?: unknown }) {
      super(body, init?.status === 101 ? { ...init, status: 200 } : init);
    }
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Tisch-Objekt: Weiterleitung mit Ruhezustand', () => {
  it('reicht Nachrichten weiter; der Gastgeber kommt mit Schlüssel zurück und erfährt, wer noch da ist', async () => {
    const { room } = await boot();
    const host = await connect(room, 'role=host&hk=K1');
    const guest = await connect(room, 'role=client');
    expect(types(guest)).toEqual(['ok']);
    const id = host.sent[0]!.id as string;
    expect(host.sent[0]).toEqual({ type: 'join', id });
    await send(room, guest, { data: { t: 'hello' } });
    expect(host.sent[1]).toEqual({ type: 'msg', id, data: { t: 'hello' } });
    // Ein Anmeldecode geht nie an den Gastgeber.
    await send(room, guest, { konto: 'GEHEIM' });
    expect(JSON.stringify(host.sent)).not.toContain('GEHEIM');
    await send(room, host, { to: id, data: { t: 'welcome' } });
    expect(guest.sent[1]).toEqual({ data: { t: 'welcome' } });

    host.closed = true;
    await room.webSocketClose(host as unknown as WebSocket, 1006);
    const late = await connect(room, 'role=client');
    expect(late.sent[0]).toEqual({ type: 'error', text: 'Der Gastgeber ist gerade kurz nicht verbunden.' });
    expect((await connect(room, 'role=host&hk=falsch')).sent[0]!.type).toBe('error');
    const back = await connect(room, 'role=host&hk=K1');
    expect(back.sent).toEqual([{ type: 'sync', ids: [id] }]);
  });

  it('derselbe Gastgeber ersetzt eine alte, noch offene Verbindung; ein Fremder nicht', async () => {
    const { room } = await boot();
    const host = await connect(room, 'role=host&hk=K1');
    const guest = await connect(room, 'role=client');
    const id = host.sent[0]!.id as string;
    expect((await connect(room, 'role=host&hk=falsch')).sent[0]!.type).toBe('error');
    expect((await connect(room, 'role=host')).sent[0]!.type).toBe('error');
    expect(host.closed).toBe(false);
    const fresh = await connect(room, 'role=host&hk=K1');
    expect(fresh.sent).toEqual([{ type: 'sync', ids: [id] }]);
    expect(host.closed).toBe(true);
    await room.webSocketClose(host as unknown as WebSocket, 1000);
    await send(room, guest, { data: 'x' });
    expect(fresh.sent[1]).toEqual({ type: 'msg', id, data: 'x' });
    expect(guest.closed).toBe(false);
  });

  it('nach einem Neustart (Update) wartet der Tisch auf den Gastgeber; alte Kennungen gelten nicht mehr', async () => {
    const storage = fakeStorage();
    const first = await boot(storage);
    await connect(first.room, 'role=host&hk=K2');
    const old = await connect(first.room, 'role=client');
    expect(old.sent[0]).toEqual({ type: 'ok' });
    // Neustart: Verbindungen weg, nur der Speicher bleibt.
    const { room } = await boot(storage);
    expect((await connect(room, 'role=client')).sent[0]).toEqual({ type: 'error', text: 'Der Gastgeber ist gerade kurz nicht verbunden.' });
    const host = await connect(room, 'role=host&hk=K2');
    expect(host.sent).toEqual([{ type: 'sync', ids: [] }]);
    const guest = await connect(room, 'role=client');
    expect(guest.sent[0]).toEqual({ type: 'ok' });
    // Nach Ablauf der Wartezeit ohne Gastgeber: alle getrennt.
    host.closed = true;
    await room.webSocketClose(host as unknown as WebSocket, 1000);
    await vi.advanceTimersByTimeAsync(121_000);
    await room.alarm();
    expect(guest.closed).toBe(true);
    expect(storage.data.has('hostKey')).toBe(false);
  });
});

describe('Tisch-Objekt: Server-Tisch übersteht einen Neustart', () => {
  it('speichert den Stand und setzt das Spiel nach dem Neustart fort', async () => {
    const storage = fakeStorage();
    const first = await boot(storage);
    const till = await connect(first.room, 'role=secret');
    till.emit('message', JSON.stringify({ data: { t: 'hello', name: 'Till', token: 'tok' } }));
    till.emit('message', JSON.stringify({ data: { t: 'start', rounds: 1, level: 'leicht' } }));
    await vi.advanceTimersByTimeAsync(5_000);
    const saved = storage.data.get('secret') as { table: { core: { table: { initialHands: string[][] } } } } | undefined;
    expect(saved).toBeDefined();
    const stateBefore = till.sent.filter((m) => (m.data as { t?: string })?.t === 'state').at(-1)!.data as { table: { game: { initialHands: unknown } } };

    const { room } = await boot(storage);
    const back = await connect(room, 'role=client');
    expect(back.sent[0]).toEqual({ type: 'ok' });
    back.emit('message', JSON.stringify({ data: { t: 'hello', name: 'Till', token: 'tok' } }));
    const msgs = back.sent.map((m) => m.data as { t: string; player?: number; table?: { game: { initialHands: unknown } } });
    expect(msgs).toContainEqual({ t: 'welcome', player: 0 });
    const state = msgs.find((m) => m?.t === 'state')!;
    expect(state.table!.game.initialHands).toEqual(stateBefore.table.game.initialHands);
    // Wer neu kommt, bekommt nicht Tills Platz und keine Karten, sondern wartet auf das nächste Geben.
    const other = await connect(room, 'role=client');
    other.emit('message', JSON.stringify({ data: { t: 'hello', name: 'Eve', token: 'x' } }));
    expect(other.sent.flatMap((m) => (m.data as { t?: string })?.t ?? [])).toEqual(['waiting']);
  });

  const say = (ws: FakeSocket, data: unknown) => ws.emit('message', JSON.stringify({ data }));
  const hello = async (room: Room, name: string, query = 'role=client') => {
    const ws = await connect(room, query);
    say(ws, { t: 'hello', name, token: name });
    return ws;
  };
  const drop = (ws: FakeSocket) => {
    ws.closed = true;
    ws.emit('close');
  };
  const got = (ws: FakeSocket) => ws.sent.map((m) => m.data as { t: string; player?: number; names?: string[]; text?: string } | undefined);
  const names = (ws: FakeSocket) => got(ws).filter((m) => m?.t === 'lobby').at(-1)?.names;

  it.each([undefined, 'skat', 'bauernskat', 'schafkopf', 'maumau', 'stiche', 'schwimmen', 'dog'])('ein wartender Tisch übersteht den Neustart, Plätze und Spiel bleiben: %s', async (game) => {
    const storage = fakeStorage();
    const first = await boot(storage);
    await hello(first.room, 'Till', `role=secret${game ? `&game=${game}` : ''}`);
    await hello(first.room, 'Anna');
    await vi.advanceTimersByTimeAsync(2_000);

    const { room } = await boot(storage);
    // Anna ist zuerst zurück und bleibt trotzdem Nummer 1; starten darf nur Till.
    const anna = await hello(room, 'Anna');
    expect(got(anna)).toContainEqual({ t: 'welcome', player: 1, ...(game ? { game } : {}) });
    say(anna, { t: 'start', rounds: 4, level: 'leicht' });
    expect(names(anna)).toEqual(['Till', 'Anna']);
    const till = await hello(room, 'Till');
    expect(got(till)).toContainEqual({ t: 'welcome', player: 0, ...(game ? { game } : {}) });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(names(till)).toEqual(['Till', 'Anna']);
    say(till, { t: 'start', rounds: 4, level: 'leicht' });
    for (const ws of [till, anna]) expect(got(ws).some((m) => m?.t === 'state')).toBe(true);
  });

  it('Warteraum: Wer nicht zurückkommt, macht den Platz frei; der Eröffnende darf länger weg sein', async () => {
    const storage = fakeStorage();
    const { room } = await boot(storage);
    const till = await hello(room, 'Till', 'role=secret');
    const anna = await hello(room, 'Anna');
    // Till verschickt den Link in einer anderen App, die Verbindung bricht ab.
    drop(till);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    const ben = await hello(room, 'Ben');
    expect(names(ben)).toEqual(['Till', 'Anna', 'Ben']);
    const back = await hello(room, 'Till');
    expect(got(back)).toContainEqual({ t: 'welcome', player: 0 });
    drop(anna);
    await vi.advanceTimersByTimeAsync(31_000);
    expect(names(back)).toEqual(['Till', 'Ben']);
    // Bewusst gehen macht den Platz sofort frei.
    say(ben, { t: 'leave' });
    expect(names(back)).toEqual(['Till']);
  });

  it.each(['geht', 'kommt nicht wieder'])('Warteraum: Wer eröffnet hat, %s: Der Tisch ist zu und der Code frei', async (how) => {
    const storage = fakeStorage();
    const { room } = await boot(storage);
    const till = await hello(room, 'Till', 'role=secret');
    const anna = await hello(room, 'Anna');
    if (how === 'geht') say(till, { t: 'leave' });
    else drop(till);
    await vi.advanceTimersByTimeAsync(10 * 60_000 + 2_000);
    expect(got(anna).at(-1)?.t).toBe('bye');
    expect(anna.closed).toBe(true);
    expect(storage.data.has('secret')).toBe(false);
    expect((await connect(room, 'role=client')).sent[0]).toEqual({ type: 'error', text: 'Unter diesem Code ist kein Tisch offen.' });
  });

  it('ein verlassener Tisch wird geräumt, auch wenn das Objekt zwischendurch schläft', async () => {
    const storage = fakeStorage();
    const first = await boot(storage);
    const till = await hello(first.room, 'Till', 'role=secret');
    say(till, { t: 'start', rounds: 1, level: 'leicht' });
    drop(till);
    await vi.advanceTimersByTimeAsync(2_000);
    vi.setSystemTime(Date.now() + 31 * 60_000);
    const { room } = await boot(storage);
    await room.alarm();
    expect(storage.data.has('secret')).toBe(false);
  });

  it('Stammtisch: öffnet sich beim Hineingehen von selbst, übersteht den Neustart und ist danach wieder frei', async () => {
    const store = new RatingsStore({ storage: { sql: openSqlite() } } as unknown as DurableObjectState, {} as Env);
    const env = { RATINGS: { idFromName: () => 'global', get: () => ({ fetch: (u: string, i?: RequestInit) => store.fetch(new Request(u, i)) }) } } as unknown as Partial<Env>;
    const post = async <T>(op: string, body: unknown) => (await (await store.fetch(new Request(`https://x/liga/${op}`, { method: 'POST', body: JSON.stringify(body) }))).json()) as T;
    const { secret } = await post<{ secret: string }>('konto-neu', { name: 'Till' });
    const { code } = await post<{ code: string }>('gruppe-neu', { secret, name: 'Donnerstag' });
    const here = async () => (await post<{ tables: { here: string[] }[] }>('stammtische', { secret })).tables[0]!.here;
    const enter = async (room: Room, name: string) => {
      await room.fetch(new Request(`https://dk.test/room/${code}?role=client`));
      say(last, { t: 'hello', name, token: name });
      return last;
    };
    const storage = fakeStorage();
    const first = await boot(storage, env);
    const till = await enter(first.room, 'Till');
    expect(till.sent[0]).toEqual({ type: 'ok' });
    await enter(first.room, 'Anna');
    say(till, { t: 'start', rounds: 1, level: 'leicht' });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await here()).toEqual(['Till', 'Anna']);

    // Neustart: Bis jemand zurück ist, steht niemand mehr in der Übersicht.
    const { room } = await boot(storage, env);
    await vi.advanceTimersByTimeAsync(0);
    expect(await here()).toEqual([]);
    const back = await enter(room, 'Till');
    expect(got(back).find((m) => m?.t === 'state')).toMatchObject({ stammtisch: { name: 'Donnerstag', done: false } });
    drop(back);
    // Angefangen und liegen gelassen: Nach einer halben Stunde ist der Tisch wieder frei.
    await vi.advanceTimersByTimeAsync(31 * 60_000);
    const ben = await enter(room, 'Ben');
    expect(names(ben)).toEqual(['Ben']);
    // Ein unbekannter Code bleibt zu.
    expect((await connect((await boot(fakeStorage(), env)).room, 'role=client')).sent[0]).toEqual({ type: 'error', text: 'Unter diesem Code ist kein Tisch offen.' });
  });

  it('Turnier: Der Tisch öffnet sich von selbst, erkennt die Gesetzten am Konto und übersteht den Neustart', async () => {
    const ratings = new RatingsStore({ storage: { sql: openSqlite() } } as unknown as DurableObjectState, {} as Env);
    const env = { RATINGS: { idFromName: () => 'global', get: () => ({ fetch: (u: string, init?: RequestInit) => ratings.fetch(new Request(u, init)) }) } } as unknown as Env;
    const post = async <T>(op: string, body: unknown) => (await (await ratings.fetch(new Request(`https://x/liga/${op}`, { method: 'POST', body: JSON.stringify(body) }))).json()) as T;
    const [till, anna, ben] = await Promise.all(['Till', 'Anna', 'Ben'].map((name) => post<{ secret: string }>('konto-neu', { name })));
    const { id } = await post<{ id: string }>('turnier-neu', { secret: till!.secret, name: 'Pokal' });
    await post('turnier-beitreten', { secret: anna!.secret, id });
    const { played } = await post<{ played: { tables: { code: string }[] }[] }>('turnier-start', { secret: till!.secret, id });
    const code = played[0]!.tables[0]!.code;
    const enter = async (room: Room, secret: string, token: string) => {
      await room.fetch(new Request(`https://dk.test/room/${code}?role=client&konto=${secret}`));
      const ws = last;
      ws.emit('message', JSON.stringify({ data: { t: 'hello', name: 'x', token } }));
      await vi.advanceTimersByTimeAsync(50);
      return ws;
    };
    const data = (ws: FakeSocket, t: string) => ws.sent.map((m) => m.data as Record<string, unknown> | undefined).filter((m) => m?.t === t).at(-1);
    const storage = fakeStorage();
    const first = await boot(storage, env);
    const a = await enter(first.room, till!.secret, 'a');
    await vi.waitFor(() => expect(data(a, 'lobby')).toMatchObject({ names: ['Till'], turnier: { name: 'Pokal', missing: ['Anna'] } }));
    const stranger = await enter(first.room, ben!.secret, 'c');
    await vi.waitFor(() => expect(data(stranger, 'bye')).toBeDefined());
    const b = await enter(first.room, anna!.secret, 'b');
    await vi.waitFor(() => expect(data(b, 'state')).toMatchObject({ turnier: { id, round: 1, done: false } }));
    await vi.advanceTimersByTimeAsync(3_000);
    const { room } = await boot(storage, env);
    const back = await enter(room, anna!.secret, 'neues Gerät');
    await vi.waitFor(() => expect(data(back, 'state')).toMatchObject({ turnier: { id, done: false } }));
    expect(data(back, 'welcome')).toMatchObject({ player: 1 });
  });
});
