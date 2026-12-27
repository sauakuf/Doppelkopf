/**
 * Testserver für den eigenen Rechner, mit beiden Arten wie worker.ts: Weiterleiten (Gastgeber spielt, dieselbe
 * Logik wie im Worker: relay.ts) und Server-Tisch (role=secret).
 * Aufruf: npx vite-node server/dev-server.ts [Port]. In Tests: `startDevServer(0)`.
 */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { WebSocketServer, type WebSocket } from 'ws';
import { SecretTable } from '../packages/web/src/net/secret-table';
import { type CardGame, cardGame } from '../packages/web/src/net/protocol';
import { type StammtischInfo, toCardGame } from '../packages/web/src/net/stammtisch';
import { FeedbackStore, receiveFeedback } from './feedback';
import { League } from './league';
import { deleteAccountPage, privacyPage } from './legal';
import { Relay, type RelayIO, type RelayTag } from './relay';
import { CORS, preflight } from './shared';
import { openSqlite } from './sqlite-node';
import { makeStammtisch } from './stammtisch';
import { makeTurnierTable } from './turnier';

/** Die gebaute Web-App, die der Worker auch ausliefert (für Links zum Tisch). */
const DIST = fileURLToPath(new URL('../packages/web/dist/', import.meta.url));
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };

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
  // Meldungen der Spieler; die Übersicht ist hier ohne Anmeldung offen. BETA=1: ohne Grenze wie in der Beta.
  const feedback = new FeedbackStore(openSqlite());
  // Konten und Rangliste: SQLite im Speicher (oder Datei über DOPPELKOPF_DB).
  const accounts = openSqlite(process.env.DOPPELKOPF_DB);
  const league = new League(accounts, null, async (account) => feedback.forget(account));
  const http = createServer(async (req, res) => {
    const liga = /^\/liga\/([a-z-]+)$/.exec(new URL(req.url ?? '/', 'http://x').pathname);
    if (liga) {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const r = req.method === 'OPTIONS'
        ? preflight()
        : await league.respond(new Request('http://x' + req.url, { method: 'POST', body: Buffer.concat(chunks) }), liga[1]!);
      res.writeHead(r.status, Object.fromEntries(r.headers));
      return res.end(await r.text());
    }
    if (req.url === '/datenschutz' || req.url === '/konto-loeschen') {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const page = new Request('http://x' + req.url, { method: req.method, headers: { 'content-type': req.headers['content-type'] ?? 'text/plain' }, ...(req.method === 'POST' ? { body: Buffer.concat(chunks) } : {}) });
      const r = req.url === '/datenschutz'
        ? privacyPage(process.env, `http://${req.headers.host}`)
        : await deleteAccountPage(page, process.env, (secret) => league.respond(new Request('http://x/liga/konto-loeschen', { method: 'POST', body: JSON.stringify({ secret }) }), 'konto-loeschen'));
      res.writeHead(r.status, Object.fromEntries(r.headers));
      return res.end(await r.text());
    }
    if (new URL(req.url ?? '/', 'http://x').pathname === '/feedback') {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const accountOf = async (secret: string) => {
        const k = await league.respond(new Request('http://x/liga/konto', { method: 'POST', body: JSON.stringify({ secret }) }), 'konto');
        return k.ok ? ((await k.json()) as { id: string; name: string }) : null;
      };
      const r = req.method === 'POST'
        ? await receiveFeedback(new Request('http://x/feedback', { method: 'POST', body: Buffer.concat(chunks) }), process.env.BETA === '1', accountOf, (x) => feedback.respond(x))
        : await feedback.respond(new Request('http://x' + req.url));
      const origin = req.headers.origin;
      res.writeHead(r.status, { ...Object.fromEntries(r.headers), 'access-control-allow-origin': origin ?? '*', 'access-control-allow-credentials': 'true' });
      return res.end(await r.text());
    }
    // Nur für Browser-Tests: tut so, als wären in einer Gruppe schon Tage vergangen (Wartezeiten in neuer-code.ts).
    const older = /^\/test-tage\?code=([A-Z0-9]{6})&tage=(\d+)$/.exec(req.url ?? '');
    if (older) {
      const ms = Number(older[2]) * 86_400_000;
      for (const [table, col] of [['members', 'joined'], ['code_anfragen', 't']]) accounts.exec(`UPDATE ${table} SET ${col} = ${col} - ? WHERE gid = (SELECT id FROM groups WHERE code = ?)`, ms, older[1]);
      res.writeHead(200);
      return res.end('ok');
    }
    if (req.url === '/server-info') {
      res.writeHead(200, { 'content-type': 'application/json', ...CORS });
      return res.end('{"doppelkopf":1}');
    }
    const path = normalize(new URL(req.url ?? '/', 'http://x').pathname);
    const file = await readFile(join(DIST, path === '/' ? 'index.html' : path)).catch(() => null);
    if (file) {
      res.writeHead(200, { 'content-type': TYPES[path === '/' ? '.html' : extname(path)] ?? 'application/octet-stream' });
      return res.end(file);
    }
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', ...CORS });
    res.end('Doppelkopf-Server läuft.');
  });
  const wss = new WebSocketServer({ noServer: true });
  http.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const m = /^\/room\/([A-Z0-9]{6})$/.exec(url.pathname);
    if (!m) return socket.destroy();
    wss.handleUpgrade(req, socket, head, async (ws) => {
      const code = m[1]!;
      const room = rooms.get(code) ?? { relay: memoryRelay(), secret: null };
      rooms.set(code, room);
      const role = url.searchParams.get('role');
      const open = (game?: CardGame, info?: StammtischInfo) => {
        const table = new SecretTable(clock, (g) => void league.record(g), undefined, undefined, game);
        table.onClosed = () => {
          table.stop();
          room.secret = null;
        };
        if (info) makeStammtisch(table, info, league.tables);
        return table;
      };
      // Stammtisch: öffnet sich beim Hineingehen von selbst (wie `openFixed` in worker.ts), ein Turniertisch auch.
      if (role === 'client') {
        if (room.secret?.room.stammtisch && room.secret.empty && room.secret.finished) {
          room.secret.stop();
          room.secret = null;
        }
        if (!room.secret && !room.relay.hostSocket()) {
          const early: string[] = [];
          const keep = (d: unknown) => void early.push(String(d));
          ws.on('message', keep);
          const info = await league.tables.info(code);
          const turnier = info ? null : await league.turniere.info(code);
          ws.off('message', keep);
          if (info) room.secret ??= open(toCardGame(info.game), info);
          if (turnier && !room.secret) {
            room.secret = open(toCardGame(turnier.game));
            makeTurnierTable(room.secret, code, turnier, league.turniere);
          }
          if (early.length) setImmediate(() => early.forEach((d) => ws.emit('message', d)));
        }
      }
      if (role === 'secret' || room.secret) {
        if (role === 'secret' && (room.relay.hostSocket() || room.secret)) {
          ws.send(JSON.stringify({ type: 'error', text: 'Dieser Spielcode ist schon vergeben.' }));
          return ws.close();
        }
        room.secret ??= open(cardGame(url.searchParams.get('game')));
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
