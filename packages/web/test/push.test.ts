import { describe, expect, it } from 'vitest';
import { createDecipheriv, createECDH, createHmac, randomBytes } from 'node:crypto';
import { type Seat, botAction } from '@doppelkopf/engine';
import { PushService, encryptPayload, validSubscription } from '../../../server/push';
import { toB64u } from '../src/base64url';
import { openSqlite } from '../../../server/sqlite-node';
import { SecretTable, type SocketLike } from '../src/net/secret-table';
import type { ToClient } from '../src/net/protocol';
import type { PushKind } from '../src/net/push-texts';
import { actorOf, attentionOf } from '../src/table-logic';

/** HKDF mit Node (unabhängig von WebCrypto), für die Gegenprobe. */
function hkdf(salt: Buffer, ikm: Buffer, info: Buffer, len: number): Buffer {
  const prk = createHmac('sha256', salt).update(ikm).digest();
  return createHmac('sha256', prk).update(Buffer.concat([info, Buffer.from([1])])).digest().subarray(0, len);
}

/** Entschlüsseln wie ein Browser (RFC 8291). */
function decrypt(body: Uint8Array, ua: ReturnType<typeof createECDH>, auth: Buffer): string {
  const b = Buffer.from(body);
  const salt = b.subarray(0, 16);
  const idlen = b[20]!;
  const asPublic = b.subarray(21, 21 + idlen);
  const cipher = b.subarray(21 + idlen);
  const ecdh = ua.computeSecret(asPublic);
  const ikm = hkdf(auth, ecdh, Buffer.concat([Buffer.from('WebPush: info\0'), ua.getPublicKey(), asPublic]), 32);
  const cek = hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
  const nonce = hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12);
  const d = createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(cipher.subarray(cipher.length - 16));
  const plain = Buffer.concat([d.update(cipher.subarray(0, cipher.length - 16)), d.final()]);
  expect(plain.at(-1)).toBe(2);
  return plain.subarray(0, plain.length - 1).toString('utf8');
}

function browserSub() {
  const ua = createECDH('prime256v1');
  ua.generateKeys();
  const auth = randomBytes(16);
  return { ua, auth, sub: { endpoint: 'https://push.example.org/send/xyz', keys: { p256dh: toB64u(ua.getPublicKey()), auth: toB64u(auth) } } };
}

describe('Web Push', () => {
  it('verschlüsselt so, dass der Browser es lesen kann (aes128gcm)', async () => {
    const { ua, auth, sub } = browserSub();
    const body = await encryptPayload(sub, '{"title":"Du bist dran – äöü"}');
    expect(decrypt(body, ua, auth)).toBe('{"title":"Du bist dran – äöü"}');
  });

  it('nimmt nur echte Abos an', () => {
    const { sub } = browserSub();
    expect(validSubscription(sub)).toEqual(sub);
    expect(validSubscription({ ...sub, endpoint: 'http://intern/' })).toBeNull();
    expect(validSubscription({ ...sub, keys: { p256dh: 'abc', auth: sub.keys.auth } })).toBeNull();
    expect(validSubscription(null)).toBeNull();
  });

  it('speichert Abos, schickt feste Texte, bremst und vergisst abgelaufene Abos', async () => {
    let now = 1_000_000;
    const sent: { url: string; init: RequestInit }[] = [];
    let status = 201;
    const svc = new PushService(openSqlite(), async (url, init) => (sent.push({ url, init }), { status }), () => now);
    const { ua, auth, sub } = browserSub();
    const id = svc.register(sub);
    expect(svc.register(sub)).toBe(id);
    expect(await svc.notify(id, 'turn', 'ABC234', 'https://doppelkopf.example')).toBe('sent');
    const h = sent[0]!.init.headers as Record<string, string>;
    expect(h.authorization).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]{87}$/);
    expect(h['content-encoding']).toBe('aes128gcm');
    const msg = JSON.parse(decrypt(sent[0]!.init.body as Uint8Array, ua, auth)) as { title: string; body: string };
    expect(msg.title).toBe('Doppelkopf: Du bist dran');
    expect(msg.body).toContain('ABC234');
    // Gleich danach noch eine: gebremst.
    expect(await svc.notify(id, 'turn', 'ABC234', 'x')).toBe('too-soon');
    now += 30_000;
    status = 410;
    expect(await svc.notify(id, 'ready', 'ABC234', 'https://doppelkopf.example')).toBe('failed');
    now += 30_000;
    expect(await svc.notify(id, 'turn', 'ABC234', 'x')).toBe('unknown');
    // Der Schlüssel bleibt derselbe.
    expect(await svc.publicKey()).toBe(await svc.publicKey());
  });

  it('beantwortet /push/notify nur mit gültigem Anlass und Code', async () => {
    const svc = new PushService(openSqlite(), async () => ({ status: 201 }));
    const r = await svc.respond(new Request('https://x/push/notify', { method: 'POST', body: JSON.stringify({ id: 'abc', kind: 'irgendwas', code: 'ABC234' }) }), 'notify', 'x');
    expect(r.status).toBe(400);
    const k = (await (await svc.respond(new Request('https://x/push/key', { method: 'POST', body: '{}' }), 'key', 'x')).json()) as { key: string };
    expect(k.key).toMatch(/^[\w-]{87}$/);
  });
});

function fakeClock() {
  let now = 0;
  const timers: { fn: () => void; at: number; id: number }[] = [];
  let n = 0;
  return {
    clock: {
      set: (fn: () => void, ms: number) => (timers.push({ fn, at: now + ms, id: ++n }), n),
      clear: (id: unknown) => {
        const i = timers.findIndex((t) => t.id === id);
        if (i >= 0) timers.splice(i, 1);
      },
      now: () => now,
    },
    /** Alle Wecker bis `until` (Spielzeit) auslösen. */
    run(until = Infinity) {
      for (;;) {
        timers.sort((a, b) => a.at - b.at);
        const t = timers[0];
        if (!t || t.at > until) break;
        timers.shift();
        now = Math.max(now, t.at);
        t.fn();
      }
      now = Math.max(now, until === Infinity ? now : until);
    },
    get now() {
      return now;
    },
  };
}

function socket() {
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
  return { ws, got, send: (data: unknown) => toServer.forEach((f) => f(JSON.stringify({ data }))), drop: () => closers.forEach((f) => f()) };
}

describe('Benachrichtigungen am Tisch', () => {
  function setup() {
    const c = fakeClock();
    const pushed: { id: string; kind: PushKind; at: number }[] = [];
    const table = new SecretTable(c.clock, undefined, (id, kind) => pushed.push({ id, kind, at: c.now }));
    const till = socket();
    const anna = socket();
    table.connect(till.ws);
    till.send({ t: 'hello', name: 'Till', token: 't' });
    table.connect(anna.ws);
    // Anna hat Benachrichtigungen eingeschaltet (Abo-Nummer), Till nicht.
    anna.send({ t: 'hello', name: 'Anna', token: 'a', push: 'anna-push-id-123' });
    till.send({ t: 'start', rounds: 1, level: 'leicht' });
    /** Spielt, bis Anna (Teilnehmer 1) am Zug ist; Till zieht sofort. */
    const untilAnna = () => {
      for (let i = 0; i < 400; i++) {
        const full = table.core!.table;
        const att = attentionOf(full, table.core!.ready, []);
        if (att.get(1) === 'turn') return full;
        const actor = actorOf(full.game);
        const p = actor === null ? -1 : full.next.seatPlayers[actor]!;
        // Till zieht sofort; die Computer brauchen ihre Bedenkzeit.
        if (p === 0) till.send({ t: 'act', action: botAction(full.game, actor as Seat, 'leicht') });
        else c.run(c.now + 3000);
      }
      throw new Error('Anna kam nicht dran');
    };
    return { c, pushed, table, till, anna, untilAnna };
  }

  it('meldet nichts, solange man hinschaut', () => {
    const { c, pushed, untilAnna } = setup();
    untilAnna();
    c.run(c.now + 60_000);
    expect(pushed).toEqual([]);
  });

  it('meldet nach 15 s im Hintergrund genau einmal, bis man zurück war', () => {
    const { c, pushed, anna, untilAnna } = setup();
    anna.send({ t: 'away', away: true });
    // Spielbeginn ist schon gemeldet worden (Anna lag da noch nicht im Hintergrund): nichts.
    untilAnna();
    const at = c.now;
    c.run(at + 14_000);
    expect(pushed).toEqual([]);
    c.run(at + 16_000);
    expect(pushed).toEqual([{ id: 'anna-push-id-123', kind: 'turn', at: expect.any(Number) }]);
    c.run(at + 120_000);
    expect(pushed).toHaveLength(1);
    // Zurück und wieder weg: wieder eine Meldung.
    anna.send({ t: 'away', away: false });
    anna.send({ t: 'away', away: true });
    c.run(c.now + 16_000);
    expect(pushed).toHaveLength(2);
  });

  it('meldet auch ohne Verbindung (Tab zu), und nicht mehr, wenn die Benachrichtigungen aus sind', () => {
    const { c, pushed, anna, untilAnna } = setup();
    anna.send({ t: 'push' });
    anna.drop();
    untilAnna();
    c.run(c.now + 30_000);
    expect(pushed).toEqual([]);
  });

  it('meldet ohne Verbindung, wenn eingeschaltet', () => {
    const { c, pushed, anna, untilAnna } = setup();
    anna.drop();
    untilAnna();
    c.run(c.now + 16_000);
    expect(pushed.map((p) => p.kind)).toEqual(['turn']);
  });

  it('schickt Geräten ohne Web Push eine Meldung über die Verbindung', () => {
    const { c, pushed, anna, untilAnna } = setup();
    anna.send({ t: 'push', nudge: true });
    anna.send({ t: 'away', away: true });
    untilAnna();
    c.run(c.now + 16_000);
    expect(pushed).toEqual([]);
    expect(anna.got.filter((m) => m.t === 'nudge')).toEqual([{ t: 'nudge', kind: 'turn' }]);
  });
});
