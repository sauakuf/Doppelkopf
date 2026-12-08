// Derselbe Vermittler wie worker.ts, für Tests auf dem eigenen Rechner: node server/dev-relay.mjs [Port]
import { WebSocketServer } from 'ws';
import { createServer } from 'node:http';

const port = Number(process.argv[2] ?? 8787);
const rooms = new Map();
const http = createServer((req, res) => {
  if (req.url === '/server-info') {
    res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
    return res.end('{"doppelkopf":1}');
  }
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'access-control-allow-origin': '*' });
  res.end('Doppelkopf-Server läuft.');
});
const wss = new WebSocketServer({ noServer: true });
http.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'http://x');
  const m = /^\/room\/([A-Z0-9]{6})$/.exec(url.pathname);
  if (!m) return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => {
    const code = m[1];
    const room = rooms.get(code) ?? { host: null, clients: new Map(), next: 1 };
    rooms.set(code, room);
    if (url.searchParams.get('role') === 'host') {
      if (room.host) {
        ws.send(JSON.stringify({ type: 'error', text: 'Dieser Spielcode ist schon vergeben.' }));
        return ws.close();
      }
      room.host = ws;
      ws.on('message', (d) => {
        const msg = JSON.parse(String(d));
        if (msg.kick) return room.clients.get(msg.kick)?.close();
        room.clients.get(msg.to)?.send(JSON.stringify({ data: msg.data }));
      });
      ws.on('close', () => {
        room.host = null;
        for (const c of room.clients.values()) c.close();
        room.clients.clear();
        rooms.delete(code);
      });
    } else {
      if (!room.host) {
        ws.send(JSON.stringify({ type: 'error', text: 'Unter diesem Code ist kein Tisch offen.' }));
        return ws.close();
      }
      const id = String(room.next++);
      room.clients.set(id, ws);
      ws.send(JSON.stringify({ type: 'ok' }));
      room.host.send(JSON.stringify({ type: 'join', id }));
      ws.on('message', (d) => room.host?.send(JSON.stringify({ type: 'msg', id, data: JSON.parse(String(d)).data })));
      ws.on('close', () => {
        if (room.clients.delete(id)) room.host?.send(JSON.stringify({ type: 'leave', id }));
      });
    }
  });
});
http.listen(port, () => console.log(`Vermittler auf ws://localhost:${port}`));
