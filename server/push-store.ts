/**
 * Durable Object für Push-Benachrichtigungen (Logik und Verschlüsselung in push.ts, hier nur die Hülle,
 * damit push.ts ohne Cloudflare-Typen testbar bleibt).
 */
import type { PushKind, PushNote } from '../packages/web/src/net/push-texts';
import type { InvitePush } from './friends';
import { PushService, validSubscription } from './push';
import type { SqlLike } from './shared';

/** Kontaktadresse für die Push-Dienste, wenn die eigene Webadresse nicht bekannt ist. */
const DEFAULT_SUBJECT = 'https://doppelkopf.dokotisch.workers.dev';

/** Durable Object (eine Instanz „push“). */
export class PushStore {
  private svc: PushService;

  constructor(state: DurableObjectState) {
    this.svc = new PushService(state.storage.sql as SqlLike);
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const subject = req.headers.get('x-push-subject') ?? DEFAULT_SUBJECT;
    // Nur vom Server selbst erreichbar: Der Worker reicht von außen allein /push/… weiter.
    if (url.pathname === '/intern/register') {
      const sub = validSubscription(await req.json().catch(() => null));
      return Response.json({ id: sub && this.svc.register(sub) });
    }
    if (url.pathname === '/intern/invite') {
      const { id, note, ttlSec } = (await req.json()) as { id: string; note: PushNote; ttlSec?: number };
      return Response.json({ result: await this.svc.invite(id, note, subject, ttlSec) });
    }
    const m = /^\/push\/([a-z]+)$/.exec(url.pathname);
    if (!m || req.method !== 'POST') return new Response('Nicht gefunden', { status: 404 });
    return this.svc.respond(req, m[1]!, subject);
  }
}

/** Vom Server-Tisch aus: Meldung schicken (Fehler halten das Spiel nie auf). */
export function serverPush(ns: DurableObjectNamespace | undefined, subject: string, id: string, kind: PushKind, code: string): void {
  if (!ns) return;
  ns.get(ns.idFromName('push'))
    .fetch('https://push/push/notify', { method: 'POST', headers: { 'x-push-subject': subject }, body: JSON.stringify({ id, kind, code }) })
    .catch(() => {});
}

/** Einladungen aus der Freundesliste (friends.ts) über denselben Speicher verschicken. */
export function invitePush(ns: DurableObjectNamespace | undefined): InvitePush | null {
  if (!ns) return null;
  const ask = async <T>(op: string, body: unknown) => (await (await ns.get(ns.idFromName('push')).fetch(`https://push/intern/${op}`, { method: 'POST', body: JSON.stringify(body ?? null) })).json()) as T;
  return {
    register: async (sub) => (await ask<{ id: string | null }>('register', sub)).id,
    send: async (id, note, ttlSec) => (await ask<{ result: 'sent' | 'gone' | 'failed' }>('invite', { id, note, ttlSec })).result,
  };
}
