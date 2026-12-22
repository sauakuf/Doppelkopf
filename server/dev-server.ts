/**
 * Testserver für den eigenen Rechner, mit beiden Arten wie worker.ts: Weiterleiten (Gastgeber spielt, dieselbe
 * Logik wie im Worker: relay.ts) und Server-Tisch (role=secret).
 * Aufruf: npx vite-node server/dev-server.ts [Port]. In Tests: `startDevServer(0)`.
 */
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { WebSocketServer, type WebSocket } from 'ws';
import { SecretTable } from '../packages/web/src/net/secret-table';
import { cardGame } from '../packages/web/src/net/protocol';
import { League } from './league';
import { Relay, type RelayIO, type RelayTag } from './relay';
import { openSqlite } from './sqlite-node';

interface DevRoom {
  relay: Relay<WebSocket>;
  secret: SecretTable | null;
}

/** Weiterleitungs-Raum im Speicher (statt Durable Object): Verbindungen mit Rolle, Speicher, Wecker. */
function memoryRelay(): Relay<WebSocket> {
  const tags = new Map<WebSocket, RelayTag>();
  const store = new Map<string, unknown>();
  let alarm: ReturnType<typeof setTimeout> | null = null;
  const io: RelayIO<WebSocket> = {
    sockets: () => [...tags].map(([ws, tag]) => ({ ws, tag })),
    accept: (ws, tag) => {
      tags.set(ws, tag);
      ws.on('message', (d) => relay.message(ws, tag, String(d)));
      ws.on('close', () => tags.has(ws) && void relay.gone(ws, tag));
    },
    reject: (ws, text) => {
      ws.send(JSON.stringify({ type: 'error', text }));
      ws.close(1008, 'abgelehnt');
    },
    forget: (ws) => void tags.delete(ws),
    get: async <T>(k: string) => store.get(k) as T | undefined,
    put: async (k, v) => void store.set(k, v),
    delete: async (ks) => ks.forEach((k) => store.delete(k)),
    setAlarm: async (at) => {
      if (alarm) clearTimeout(alarm);
      alarm = setTimeout(() => void relay.alarm(), Math.max(0, at - Date.now()));
      alarm.unref?.();
    },
    now: () => Date.now(),
    newId: () => randomUUID().slice(0, 8),
  };
  const relay = new Relay(io);
  return relay;
}

export function startDevServer(port = 8787): Promise<{ port: number; close: () => Promise<void> }> {
  const rooms = new Map<string, DevRoom>();
  const clock = { set: (f: () => void, ms: number) => setTimeout(f, ms), clear: (id: unknown) => clearTimeout(id as NodeJS.Timeout), now: () => Date.now() };
  // Konten und Rangliste: SQLite im Speicher (oder Datei über DOPPELKOPF_DB).
  const league = new League(openSqlite(process.env.DOPPELKOPF_DB));
  const http = createServer(async (req, res) => {
    const liga = /^\/liga\/([a-z-]+)$/.exec(new URL(req.url ?? '/', 'http://x').pathname);
    if (liga) {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const r = req.method === 'OPTIONS'
        ? new Response(null, { headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type' } })
        : await league.respond(new Request('http://x' + req.url, { method: 'POST', body: Buffer.concat(chunks) }), liga[1]!);
      res.writeHead(r.status, Object.fromEntries(r.headers));
      return res.end(await r.text());
    }
    if (req.url === '/server-info') {
      res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
      return res.end('{"doppelkopf":1}');
    }
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'access-control-allow-origin': '*' });
    res.end('Doppelkopf-Server läuft.');
  });
  const wss = new WebSocketServer({ noServer: true });
  http.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const m = /^\/room\/([A-Z0-9]{6})$/.exec(url.pathname);
    if (!m) return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => {
      const code = m[1]!;
      const room = rooms.get(code) ?? { relay: memoryRelay(), secret: null };
      rooms.set(code, room);
      const role = url.searchParams.get('role');
      if (role === 'secret' || room.secret) {
        if (role === 'secret' && (room.relay.hostSocket() || room.secret)) {
          ws.send(JSON.stringify({ type: 'error', text: 'Dieser Spielcode ist schon vergeben.' }));
          return ws.close();
        }
        room.secret ??= new SecretTable(clock, (g) => void league.record(g), undefined, undefined, cardGame(url.searchParams.get('game')));
        room.secret.connect(
          {
            send: (t) => ws.send(t),
            close: () => ws.close(),
            onMessage: (cb) => ws.on('message', (d) => cb(String(d))),
            onClose: (cb) => ws.on('close', cb),
          },
          url.searchParams.get('konto'),
        );
        return;
      }
      if (role === 'host') void room.relay.acceptHost(ws, url.searchParams.get('hk') ?? '');
      else void room.relay.acceptClient(ws);
    });
  });
  return new Promise((resolve) =>
    http.listen(port, () => {
      const addr = http.address();
      resolve({
        port: typeof addr === 'object' && addr ? addr.port : port,
        close: () =>
          new Promise<void>((done) => {
            for (const r of rooms.values()) r.secret?.stop();
            for (const c of wss.clients) c.terminate();
            wss.close();
            http.close(() => done());
          }),
      });
    }),
  );
}

// Direkt gestartet (nicht aus einem Test importiert): Server laufen lassen.
if (process.argv[1] && /dev-server\.ts$/.test(process.argv[1])) {
  void startDevServer(Number(process.argv[2] ?? 8787)).then((s) => console.log(`Doppelkopf-Testserver auf Port ${s.port}`));
}
