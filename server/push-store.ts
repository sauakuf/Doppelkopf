/**
 * Durable Object für Push-Benachrichtigungen (Logik und Verschlüsselung in push.ts, hier nur die Hülle,
 * damit push.ts ohne Cloudflare-Typen testbar bleibt).
 */
import type { PushKind } from '../packages/web/src/net/push-texts';
import { PushService } from './push';
import type { SqlLike } from './shared';

/** Durable Object (eine Instanz „push“). */
export class PushStore {
  private svc: PushService;

  constructor(state: DurableObjectState) {
    this.svc = new PushService(state.storage.sql as SqlLike);
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const m = /^\/push\/([a-z]+)$/.exec(url.pathname);
    if (!m || req.method !== 'POST') return new Response('Nicht gefunden', { status: 404 });
    return this.svc.respond(req, m[1]!, req.headers.get('x-push-subject') ?? 'https://doppelkopf.dokotisch.workers.dev');
  }
}

/** Vom Server-Tisch aus: Meldung schicken (Fehler halten das Spiel nie auf). */
export function serverPush(ns: DurableObjectNamespace | undefined, subject: string, id: string, kind: PushKind, code: string): void {
  if (!ns) return;
  ns.get(ns.idFromName('push'))
    .fetch('https://push/push/notify', { method: 'POST', headers: { 'x-push-subject': subject }, body: JSON.stringify({ id, kind, code }) })
    .catch(() => {});
}
