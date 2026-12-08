/**
 * Kleiner Vermittlungsserver für Online-Doppelkopf (Cloudflare Worker mit Durable Objects).
 * Derselbe Worker liefert auch die Web-App aus (Ordner packages/web/dist), so dass eine Adresse reicht.
 * Er spielt nicht selbst: Je Tisch (Code) gibt es einen Raum, der Nachrichten zwischen dem
 * Gastgeber und den Mitspielern weiterreicht. Gespeichert wird nichts.
 *
 * WebSocket-Adresse: /room/<CODE>?role=host | client
 * - Gastgeber erhält {type:'join'|'leave', id} und {type:'msg', id, data}; schickt {to, data} oder {kick}.
 * - Mitspieler erhält zuerst {type:'ok'} (oder {type:'error', text}), dann {data}; schickt {data}.
 *
 * Server-Tisch (role=secret): Hier spielt der Server selbst. Er mischt, verteilt, rechnet die Computer
 * und schickt jedem nur seine eigene Sicht; auch wer den Tisch eröffnet, ist ein normaler Mitspieler.
 * Wer danach mit role=client kommt, sitzt am selben Tisch.
 */
import { SecretTable } from '../packages/web/src/net/secret-table';

export interface Env {
  ROOMS: DurableObjectNamespace;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    // Die App erkennt daran, dass sie von diesem Server kommt, und trägt ihn als Serveradresse ein.
    if (url.pathname === '/server-info') return Response.json({ doppelkopf: 1 }, { headers: { 'access-control-allow-origin': '*' } });
    const m = /^\/room\/([A-Z0-9]{6})$/.exec(url.pathname);
    if (!m) return new Response('Doppelkopf-Server läuft.', { headers: { 'content-type': 'text/plain; charset=utf-8', 'access-control-allow-origin': '*' } });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket erwartet', { status: 426 });
    const stub = env.ROOMS.get(env.ROOMS.idFromName(m[1]!));
    return stub.fetch(req);
  },
};

export class Room {
  private host: WebSocket | null = null;
  private clients = new Map<string, WebSocket>();
  private next = 1;
  private secret: SecretTable | null = null;

  constructor(_state: DurableObjectState, _env: Env) {}

  async fetch(req: Request): Promise<Response> {
    const role = new URL(req.url).searchParams.get('role');
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    server.accept();
    if (role === 'secret') this.acceptSecret(server, true);
    else if (this.secret) this.acceptSecret(server, false);
    else if (role === 'host') this.acceptHost(server);
    else this.acceptClient(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  private acceptSecret(ws: WebSocket, create: boolean) {
    // Verwaiste Server-Tische (seit 30 Minuten niemand verbunden) räumen.
    if (this.secret?.empty && Date.now() - this.secret.lastSeen > 30 * 60_000) {
      this.secret.stop();
      this.secret = null;
    }
    if (create && (this.host || this.secret)) {
      ws.send(JSON.stringify({ type: 'error', text: 'Dieser Spielcode ist schon vergeben.' }));
      ws.close(1008, 'vergeben');
      return;
    }
    if (!this.secret) {
      if (!create) {
        ws.send(JSON.stringify({ type: 'error', text: 'Unter diesem Code ist kein Tisch offen.' }));
        ws.close(1008, 'kein Tisch');
        return;
      }
      this.secret = new SecretTable({ set: (f, ms) => setTimeout(f, ms), clear: (id) => clearTimeout(id as number), now: () => Date.now() });
    }
    this.secret.connect({
      send: (t) => ws.send(t),
      close: () => ws.close(1000, 'raus'),
      onMessage: (cb) => ws.addEventListener('message', (e) => cb(String(e.data))),
      onClose: (cb) => {
        ws.addEventListener('close', cb);
        ws.addEventListener('error', cb);
      },
    });
  }

  private acceptHost(ws: WebSocket) {
    if (this.host) {
      ws.send(JSON.stringify({ type: 'error', text: 'Dieser Spielcode ist schon vergeben.' }));
      ws.close(1008, 'vergeben');
      return;
    }
    this.host = ws;
    ws.addEventListener('message', (e) => {
      let m: { to?: string; data?: unknown; kick?: string };
      try {
        m = JSON.parse(String(e.data));
      } catch {
        return;
      }
      if (m.kick) {
        this.clients.get(m.kick)?.close(1000, 'raus');
        return;
      }
      if (m.to) this.clients.get(m.to)?.send(JSON.stringify({ data: m.data }));
    });
    const gone = () => {
      if (this.host !== ws) return;
      this.host = null;
      for (const c of this.clients.values()) c.close(1001, 'Gastgeber weg');
      this.clients.clear();
    };
    ws.addEventListener('close', gone);
    ws.addEventListener('error', gone);
  }

  private acceptClient(ws: WebSocket) {
    if (!this.host) {
      ws.send(JSON.stringify({ type: 'error', text: 'Unter diesem Code ist kein Tisch offen.' }));
      ws.close(1008, 'kein Tisch');
      return;
    }
    const id = String(this.next++);
    this.clients.set(id, ws);
    ws.send(JSON.stringify({ type: 'ok' }));
    this.host.send(JSON.stringify({ type: 'join', id }));
    ws.addEventListener('message', (e) => {
      let m: { data?: unknown };
      try {
        m = JSON.parse(String(e.data));
      } catch {
        return;
      }
      this.host?.send(JSON.stringify({ type: 'msg', id, data: m.data }));
    });
    const gone = () => {
      if (!this.clients.delete(id)) return;
      this.host?.send(JSON.stringify({ type: 'leave', id }));
    };
    ws.addEventListener('close', gone);
    ws.addEventListener('error', gone);
  }
}
