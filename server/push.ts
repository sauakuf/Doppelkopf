/**
 * Push-Benachrichtigungen (Web Push, RFC 8030/8291/8292) ohne fremde Bibliothek, nur mit WebCrypto.
 * Ein Durable Object `PushStore` (SQLite) hält die Abos der Geräte und das VAPID-Schlüsselpaar des Servers;
 * das Schlüsselpaar entsteht beim ersten Aufruf von selbst, es muss nichts eingerichtet werden.
 *
 * Wege (alle POST, JSON):
 * - /push/key            → {key}: öffentlicher VAPID-Schlüssel für `pushManager.subscribe`
 * - /push/register {sub} → {id}: Abo speichern; die App gibt am Tisch nur diese Nummer weiter, nie das Abo
 * - /push/unregister {id}
 * - /push/notify {id, kind, code}: feste Texte („Du bist dran“), nie frei wählbarer Text, damit niemand
 *   über den Server beliebige Nachrichten verschicken kann. Höchstens eine Meldung je Gerät alle 20 s.
 * Einladungen von Freunden gehen nicht über diese Wege, sondern nur von `RatingsStore` aus (friends.ts, push-store.ts).
 */

import { fromB64u, toB64u } from '../packages/web/src/base64url';
import { type PushKind, type PushNote, PUSH_KINDS, pushMessage } from '../packages/web/src/net/push-texts';
import { CORS, type SqlLike } from './shared';

const MIN_GAP_MS = 20_000;

// ---------- Verschlüsselung ----------

const enc = new TextEncoder();

const concat = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', ikm as BufferSource, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: salt as BufferSource, info: info as BufferSource }, key, bytes * 8));
}

export interface PushSubscriptionData {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** Verschlüsselt eine Nachricht für ein Abo (RFC 8291, „aes128gcm“). `salt`/`local` nur für Tests. */
export async function encryptPayload(sub: PushSubscriptionData, payload: string, testing?: { salt: Uint8Array; local: CryptoKeyPair }): Promise<Uint8Array> {
  const uaPublic = fromB64u(sub.keys.p256dh);
  const authSecret = fromB64u(sub.keys.auth);
  const local = testing?.local ?? ((await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair);
  const asPublic = new Uint8Array((await crypto.subtle.exportKey('raw', local.publicKey)) as ArrayBuffer);
  const uaKey = await crypto.subtle.importKey('raw', uaPublic as BufferSource, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey } as unknown as AlgorithmIdentifier, local.privateKey, 256));
  const ikm = await hkdf(authSecret, ecdh, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = testing?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', cek as BufferSource, 'AES-GCM', false, ['encrypt']);
  // Ein einziger Datensatz: Nachricht, dann 0x02 als Kennzeichen „letzter Datensatz“.
  const plain = concat(enc.encode(payload), new Uint8Array([2]));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce as BufferSource }, aes, plain as BufferSource));
  const header = new Uint8Array(21);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = asPublic.length;
  return concat(header, asPublic, cipher);
}

interface VapidKeys {
  privateJwk: JsonWebKey;
  publicRaw: string;
}

/** VAPID-Kopfzeile (RFC 8292): signiertes JWT für den Push-Dienst des Abos. */
async function vapidAuth(endpoint: string, keys: VapidKeys, subject: string, now = Date.now()): Promise<string> {
  const aud = new URL(endpoint).origin;
  const head = toB64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = toB64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })));
  const key = await crypto.subtle.importKey('jwk', keys.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${head}.${body}`));
  return `vapid t=${head}.${body}.${toB64u(new Uint8Array(sig))}, k=${keys.publicRaw}`;
}

async function newVapidKeys(): Promise<VapidKeys> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  return { privateJwk: (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey, publicRaw: toB64u(new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer)) };
}

/** Nur echte Push-Dienste der Browser (https), damit der Server nicht als Sprungbrett für beliebige Adressen dient. */
export function validSubscription(x: unknown): PushSubscriptionData | null {
  const s = x as Partial<PushSubscriptionData> | null;
  if (!s || typeof s.endpoint !== 'string' || s.endpoint.length > 1000 || typeof s.keys?.p256dh !== 'string' || typeof s.keys?.auth !== 'string') return null;
  let u: URL;
  try {
    u = new URL(s.endpoint);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:') return null;
  try {
    if (fromB64u(s.keys.p256dh).length !== 65 || fromB64u(s.keys.auth).length !== 16) return null;
  } catch {
    return null;
  }
  return { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } };
}

// ---------- Speicher ----------

const rows = <T>(r: { toArray(): Record<string, unknown>[] }) => r.toArray() as unknown as T[];

export type PushSender = (url: string, init: RequestInit) => Promise<{ status: number }>;

/** Abos und Versand, unabhängig vom Durable Object (auch für Tests und den Testserver). */
export class PushService {
  constructor(
    private sql: SqlLike,
    private send: PushSender = (u, i) => fetch(u, i),
    private now: () => number = () => Date.now(),
  ) {
    sql.exec(`CREATE TABLE IF NOT EXISTS push_subs (id TEXT PRIMARY KEY, endpoint TEXT UNIQUE, p256dh TEXT, auth TEXT, created INTEGER, last_sent INTEGER DEFAULT 0)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS push_meta (k TEXT PRIMARY KEY, v TEXT)`);
  }

  private async keys(): Promise<VapidKeys> {
    const saved = () => rows<{ v: string }>(this.sql.exec(`SELECT v FROM push_meta WHERE k = 'vapid'`))[0];
    if (!saved()) this.sql.exec(`INSERT OR IGNORE INTO push_meta (k, v) VALUES ('vapid', ?)`, JSON.stringify(await newVapidKeys()));
    return JSON.parse(saved()!.v) as VapidKeys;
  }

  async publicKey(): Promise<string> {
    return (await this.keys()).publicRaw;
  }

  register(sub: PushSubscriptionData): string {
    const known = rows<{ id: string }>(this.sql.exec(`SELECT id FROM push_subs WHERE endpoint = ?`, sub.endpoint))[0];
    if (known) {
      this.sql.exec(`UPDATE push_subs SET p256dh = ?, auth = ? WHERE id = ?`, sub.keys.p256dh, sub.keys.auth, known.id);
      return known.id;
    }
    const id = toB64u(crypto.getRandomValues(new Uint8Array(18)));
    this.sql.exec(`INSERT INTO push_subs (id, endpoint, p256dh, auth, created) VALUES (?, ?, ?, ?, ?)`, id, sub.endpoint, sub.keys.p256dh, sub.keys.auth, this.now());
    return id;
  }

  unregister(id: string): void {
    this.sql.exec(`DELETE FROM push_subs WHERE id = ?`, id);
  }

  /** Schickt die Meldung. Liefert, ob sie beim Push-Dienst angekommen ist. */
  async notify(id: string, kind: PushKind, code: string, subject: string): Promise<'sent' | 'unknown' | 'too-soon' | 'failed'> {
    const row = rows<{ last_sent: number }>(this.sql.exec(`SELECT last_sent FROM push_subs WHERE id = ?`, id))[0];
    if (!row) return 'unknown';
    if (this.now() - Number(row.last_sent) < MIN_GAP_MS) return 'too-soon';
    this.sql.exec(`UPDATE push_subs SET last_sent = ? WHERE id = ?`, this.now(), id);
    // Neuere Meldung zum selben Tisch ersetzt eine noch nicht zugestellte ältere.
    const r = await this.deliver(id, { ...pushMessage(kind, code), code }, subject, { ttl: 600, topic: `dk${code}` });
    return r === 'gone' ? 'failed' : r;
  }

  /** Einladung an einen Tisch oder Hinweis zum Konto. Nur für den Server selbst: Wer wen wie oft einladen darf, prüft friends.ts. */
  invite(id: string, note: PushNote, subject: string, ttl = 1800): Promise<'sent' | 'gone' | 'failed'> {
    return this.deliver(id, note, subject, { ttl, topic: `dke${note.code}` });
  }

  private async deliver(id: string, note: PushNote, subject: string, o: { ttl: number; topic: string }): Promise<'sent' | 'gone' | 'failed'> {
    const row = rows<{ endpoint: string; p256dh: string; auth: string }>(this.sql.exec(`SELECT endpoint, p256dh, auth FROM push_subs WHERE id = ?`, id))[0];
    if (!row) return 'gone';
    const body = await encryptPayload({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, JSON.stringify(note));
    const r = await this.send(row.endpoint, {
      method: 'POST',
      headers: {
        authorization: await vapidAuth(row.endpoint, await this.keys(), subject, this.now()),
        'content-encoding': 'aes128gcm',
        'content-type': 'application/octet-stream',
        ttl: String(o.ttl),
        urgency: 'high',
        topic: o.topic.slice(0, 32),
      },
      body: body as BodyInit,
    }).catch(() => ({ status: 0 }));
    // Abo abgelaufen oder vom Nutzer zurückgezogen: vergessen.
    if (r.status === 404 || r.status === 410) {
      this.unregister(id);
      return 'gone';
    }
    return r.status >= 200 && r.status < 300 ? 'sent' : 'failed';
  }

  /** Antwort auf /push/<op>. `subject`: Kontaktadresse für die Push-Dienste (die eigene Webadresse). */
  async respond(req: Request, op: string, subject: string): Promise<Response> {
    const cors = { ...CORS, 'cache-control': 'no-store' };
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    if (op === 'key') return Response.json({ key: await this.publicKey() }, { headers: cors });
    if (op === 'register') {
      const sub = validSubscription(b.sub);
      if (!sub) return new Response('Ungültiges Abo', { status: 400, headers: cors });
      return Response.json({ id: this.register(sub) }, { headers: cors });
    }
    if (op === 'unregister') {
      if (typeof b.id === 'string') this.unregister(b.id);
      return Response.json({ ok: true }, { headers: cors });
    }
    if (op === 'notify') {
      const kind = PUSH_KINDS.includes(b.kind as PushKind) ? (b.kind as PushKind) : null;
      const code = typeof b.code === 'string' && /^[A-Z0-9]{6}$/.test(b.code) ? b.code : null;
      if (typeof b.id !== 'string' || !kind || !code) return new Response('Ungültig', { status: 400, headers: cors });
      return Response.json({ result: await this.notify(b.id, kind, code, subject) }, { headers: cors });
    }
    return new Response('Nicht gefunden', { status: 404, headers: cors });
  }
}
