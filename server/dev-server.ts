/**
 * Testserver für den eigenen Rechner, mit beiden Arten wie worker.ts: Weiterleiten (Gastgeber spielt)
 * und Server-Tisch (role=secret). Aufruf: npx vite-node server/dev-server.ts [Port]
 */
import { createServer } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { SecretTable } from '../packages/web/src/net/secret-table';
import { League } from './league';
import { openSqlite } from './sqlite-node';

const port = Number(process.argv[2] ?? 8787);
interface Relay { host: WebSocket | null; clients: Map<string, WebSocket>; next: number; secret: SecretTable | null }
const rooms = new Map<string, Relay>();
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
const send = (ws: WebSocket, m: unknown) => ws.send(JSON.stringify(m));
http.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url ?? '/', 'http://x');
  const m = /^\/room\/([A-Z0-9]{6})$/.exec(url.pathname);
  if (!m) return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => {
    const code = m[1]!;
    const room = rooms.get(code) ?? { host: null, clients: new Map(), next: 1, secret: null };
    rooms.set(code, room);
    const role = url.searchParams.get('role');
    if (role === 'secret' || room.secret) {
      if (role === 'secret' && (room.host || room.secret)) {
        send(ws, { type: 'error', text: 'Dieser Spielcode ist schon vergeben.' });
        return ws.close();
      }
      room.secret ??= new SecretTable(clock, (g) => void league.record(g));
      room.secret.connect({
        send: (t) => ws.send(t),
        close: () => ws.close(),
        onMessage: (cb) => ws.on('message', (d) => cb(String(d))),
        onClose: (cb) => ws.on('close', cb),
      }, url.searchParams.get('konto'));
      return;
    }
    if (role === 'host') {
      if (room.host) {
        send(ws, { type: 'error', text: 'Dieser Spielcode ist schon vergeben.' });
        return ws.close();
      }
      room.host = ws;
      ws.on('message', (d) => {
        const x = JSON.parse(String(d)) as { to?: string; data?: unknown; kick?: string };
        if (x.kick) return room.clients.get(x.kick)?.close();
        if (x.to) {
          const c = room.clients.get(x.to);
          if (c) send(c, { data: x.data });
        }
      });
      ws.on('close', () => {
        room.host = null;
        for (const c of room.clients.values()) c.close();
        room.clients.clear();
      });
      return;
    }
    if (!room.host) {
      send(ws, { type: 'error', text: 'Unter diesem Code ist kein Tisch offen.' });
      return ws.close();
    }
    const id = String(room.next++);
    room.clients.set(id, ws);
    send(ws, { type: 'ok' });
    send(room.host, { type: 'join', id });
    ws.on('message', (d) => room.host && send(room.host, { type: 'msg', id, data: (JSON.parse(String(d)) as { data?: unknown }).data }));
    ws.on('close', () => {
      if (room.clients.delete(id) && room.host) send(room.host, { type: 'leave', id });
    });
  });
});
http.listen(port, () => console.log(`Doppelkopf-Testserver auf Port ${port}`));
