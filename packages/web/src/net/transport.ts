/**
 * Verbindungen für das Online-Spiel. Der Gastgeber spielt die Partie auf seinem Gerät (er hat das
 * Sagen), die Mitspieler schicken nur ihre Züge. Zwei Wege mit derselben Schnittstelle:
 * - `p2p`: direkt von Gerät zu Gerät (WebRTC). Zum Finden dient ein öffentlicher Vermittlungsdienst
 *   (PeerJS); danach laufen die Daten direkt. Klappt in manchen Netzen nicht.
 * - `server`: über einen kleinen eigenen Server, der Nachrichten nur weiterreicht (siehe server/).
 */
import { withKey } from '../beta';
import type { CardGame } from './protocol';

export interface Link {
  /** Nur am Server-Tisch: geheimer Kontoschlüssel, den der Server aus der Verbindungsadresse kennt. */
  account?: string;
  send(msg: unknown): void;
  onMessage(cb: (msg: unknown) => void): void;
  onClose(cb: () => void): void;
  close(): void;
}

export interface HostEndpoint {
  /** Neuer Mitspieler verbunden. */
  onLink(cb: (link: Link) => void): void;
  /** Fehlermeldung; ein leerer Text heißt: Problem behoben. */
  onError(cb: (text: string) => void): void;
  /** Nach einer Unterbrechung wieder verbunden (dann den letzten Stand neu schicken). */
  onResume?(cb: () => void): void;
  /** Verbindung zum Server vorsorglich erneuern („Karten neu laden“). Liefert, ob es geklappt hat (danach kommt `onResume`). */
  refresh?(): Promise<boolean>;
  close(): void;
}

export type Way = 'p2p' | 'server';

export interface NetConfig {
  way: Way;
  /** Adresse des eigenen Servers, z. B. wss://doppelkopf.example.workers.dev */
  serverUrl: string;
  /**
   * Anmeldecode des Spielerkontos. Geht nur in der Adresse an den eigenen Server, der ihn nur an
   * Server-Tischen verwendet (Rangliste) und nie an andere Mitspieler weiterreicht.
   */
  account?: string;
  /** Nur für Tests: eigener PeerJS-Vermittler statt des öffentlichen. */
  peerServer?: { host: string; port: number; path: string; secure: boolean };
}

const PEER_PREFIX = 'doppelkopf-spiel-';

/**
 * Nachrichten puffern, bis jemand zuhört: Die Antwort des Gastgebers kann eintreffen, bevor die
 * Oberfläche ihren Empfänger angemeldet hat.
 */
export function buffered(raw: { send(m: unknown): void; listen(cb: (m: unknown) => void): void; onClose(cb: () => void): void; close(): void }): Link {
  const queue: unknown[] = [];
  const subs: ((m: unknown) => void)[] = [];
  let closed = false;
  const closers: (() => void)[] = [];
  raw.listen((m) => (subs.length ? subs.forEach((f) => f(m)) : queue.push(m)));
  raw.onClose(() => {
    if (closed) return;
    closed = true;
    closers.forEach((f) => f());
  });
  return {
    send: (m) => raw.send(m),
    onMessage: (cb) => {
      subs.push(cb);
      while (queue.length) {
        const m = queue.shift();
        subs.forEach((f) => f(m));
      }
    },
    onClose: (cb) => {
      if (closed) cb();
      else closers.push(cb);
    },
    close: () => raw.close(),
  };
}

function peerOptions(cfg: NetConfig) {
  const base = { config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }] } };
  return cfg.peerServer ? { ...base, ...cfg.peerServer } : base;
}

function wrapPeer(conn: import('peerjs').DataConnection, extraClose?: () => void): Link {
  return buffered({
    send: (m) => conn.send(m),
    listen: (cb) => conn.on('data', (d) => cb(d)),
    onClose: (cb) => {
      conn.on('close', cb);
      conn.on('error', cb);
    },
    close: () => {
      conn.close();
      extraClose?.();
    },
  });
}

function translatePeerError(e: { type?: string; message?: string }): string {
  switch (e.type) {
    case 'unavailable-id':
      return 'Dieser Spielcode ist schon vergeben. Bitte noch einmal versuchen.';
    case 'peer-unavailable':
      return 'Unter diesem Code ist kein Tisch offen.';
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed':
      return 'Keine Verbindung zum Vermittlungsdienst. Ist das Gerät online?';
    case 'browser-incompatible':
      return 'Dieser Browser kann keine direkten Verbindungen.';
    default:
      return e.message || 'Verbindung fehlgeschlagen.';
  }
}

/** Beim Vermittlungsdienst anmelden: als Tisch mit `id` oder als Mitspieler ohne feste Nummer. */
async function openPeer(cfg: NetConfig, id?: string): Promise<import('peerjs').Peer> {
  const { Peer } = await import('peerjs');
  const peer = id ? new Peer(id, peerOptions(cfg)) : new Peer(peerOptions(cfg));
  try {
    await new Promise<void>((resolve, reject) => {
      peer.on('open', () => resolve());
      peer.on('error', (e) => reject(new Error(translatePeerError(e))));
    });
  } catch (e) {
    peer.destroy();
    throw e;
  }
  return peer;
}

/** Tisch öffnen. */
export async function openHost(cfg: NetConfig, code: string): Promise<HostEndpoint> {
  const links: ((l: Link) => void)[] = [];
  const errors: ((t: string) => void)[] = [];
  const emitLink = (l: Link) => links.forEach((f) => f(l));
  const emitError = (t: string) => errors.forEach((f) => f(t));
  if (cfg.way === 'p2p') {
    const peer = await openPeer(cfg, PEER_PREFIX + code);
    peer.on('connection', (conn) => conn.on('open', () => emitLink(wrapPeer(conn))));
    peer.on('error', (e) => emitError(translatePeerError(e)));
    return { onLink: (cb) => links.push(cb), onError: (cb) => errors.push(cb), close: () => peer.destroy() };
  }
  // Server: eine WebSocket für den Gastgeber, Nachrichten tragen die Kennung des Mitspielers.
  // Bricht sie ab, verbindet der Gastgeber sich mit seinem Schlüssel neu; der Server hält die
  // Mitspieler solange fest (2 Minuten) und meldet danach, wer noch da ist.
  const key = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  const connect = () => openSocket(withKey(`${serverBase(cfg)}/room/${code}?role=host&hk=${key}`));
  const clients = new Map<string, { msg: ((m: unknown) => void)[]; close: (() => void)[] }>();
  let ws: WebSocket = await connect();
  let closedByUser = false;
  let renewing = false;
  const dropClient = (id: string) => {
    clients.get(id)?.close.forEach((f) => f());
    clients.delete(id);
  };
  const wire = (sock: WebSocket) => {
    sock.onmessage = (e) => {
      const m = JSON.parse(String(e.data)) as { type: 'join' | 'leave' | 'msg' | 'error' | 'sync'; id?: string; ids?: string[]; data?: unknown; text?: string };
      if (m.type === 'error') return emitError(m.text ?? 'Serverfehler');
      if (m.type === 'sync') {
        const still = new Set(m.ids ?? []);
        for (const id of [...clients.keys()]) if (!still.has(id)) dropClient(id);
        resumed.forEach((f) => f());
        return;
      }
      const id = m.id!;
      if (m.type === 'join') {
        const c = { msg: [] as ((m: unknown) => void)[], close: [] as (() => void)[] };
        clients.set(id, c);
        emitLink(
          buffered({
            send: (data) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ to: id, data })),
            listen: (cb) => c.msg.push(cb),
            onClose: (cb) => c.close.push(cb),
            close: () => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ kick: id })),
          }),
        );
      } else if (m.type === 'leave') dropClient(id);
      else clients.get(id)?.msg.forEach((f) => f(m.data));
    };
    sock.onclose = () => {
      // Beim Erneuern schließt der Server die alte Verbindung selbst.
      if (closedByUser || renewing || sock !== ws) return;
      void resume();
    };
  };
  const resumed: (() => void)[] = [];
  const resume = async () => {
    emitError('Verbindung zum Server unterbrochen, verbinde neu …');
    const until = Date.now() + 100_000;
    for (let i = 0; Date.now() < until && !closedByUser; i++) {
      await new Promise((r) => setTimeout(r, Math.min(1000 * 2 ** i, 8000)));
      try {
        const next = await connect();
        ws = next;
        wire(next);
        emitError('');
        return;
      } catch {
        // weiter versuchen
      }
    }
    emitError('Die Verbindung zum Server ist abgebrochen.');
    for (const id of [...clients.keys()]) dropClient(id);
  };
  /** Neue Verbindung öffnen und erst wechseln, wenn der Server sie als Gastgeber angenommen hat. */
  const refresh = async (): Promise<boolean> => {
    if (closedByUser || renewing || ws.readyState !== WebSocket.OPEN) return false;
    renewing = true;
    const old = ws;
    let next: WebSocket | null = null;
    try {
      const sock = await connect();
      next = sock;
      await new Promise<void>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('Der Server antwortet nicht.')), 5000);
        sock.onclose = () => reject(new Error('Der Server hat abgelehnt.'));
        sock.onmessage = (e) => {
          clearTimeout(t);
          if ((JSON.parse(String(e.data)) as { type?: string }).type !== 'sync') return reject(new Error('Der Server hat abgelehnt.'));
          ws = sock;
          wire(sock);
          sock.onmessage?.(e);
          resolve();
        };
      });
      old.close();
      if (closedByUser) sock.close();
      return true;
    } catch {
      // Ein älterer Server nimmt keine zweite Verbindung an: dann bleibt die alte.
      next?.close();
      return false;
    } finally {
      renewing = false;
      if (!closedByUser && ws.readyState !== WebSocket.OPEN && ws.readyState !== WebSocket.CONNECTING) void resume();
    }
  };
  wire(ws);
  return {
    refresh,
    onLink: (cb) => links.push(cb),
    onError: (cb) => errors.push(cb),
    onResume: (cb) => resumed.push(cb),
    close: () => {
      closedByUser = true;
      ws.close();
    },
  };
}

/**
 * Einem Tisch beitreten. Mit `secret` eröffnet man einen Server-Tisch: Der Server spielt, und man
 * sitzt selbst als Mitspieler daran (sieht also auch nur die eigenen Karten).
 */
export async function joinHost(cfg: NetConfig, code: string, secret = false, game?: CardGame): Promise<Link> {
  if (cfg.way === 'p2p') {
    const peer = await openPeer(cfg);
    const conn = peer.connect(PEER_PREFIX + code, { reliable: true, serialization: 'json' });
    let t: ReturnType<typeof setTimeout> | undefined;
    try {
      await new Promise<void>((resolve, reject) => {
        t = setTimeout(() => reject(new Error('Keine Antwort vom Tisch. Stimmt der Code, und ist der Gastgeber online?')), 15000);
        conn.on('open', () => resolve());
        peer.on('error', (e) => reject(new Error(translatePeerError(e))));
      });
    } catch (e) {
      // Sonst bliebe jeder vergebliche Versuch beim Vermittlungsdienst angemeldet.
      peer.destroy();
      throw e;
    } finally {
      clearTimeout(t);
    }
    return wrapPeer(conn, () => peer.destroy());
  }
  const ws = await openSocket(withKey(`${serverBase(cfg)}/room/${code}?role=${secret ? 'secret' : 'client'}${secret && game ? `&game=${game}` : ''}`));
  // Anmeldecode als erste Nachricht statt in der Adresse: So steht er in keinem Server-Protokoll. Ein
  // Weiterleitungs-Tisch reicht ihn nicht an den Gastgeber weiter, nur ein Server-Tisch verwendet ihn.
  if (cfg.account) ws.send(JSON.stringify({ konto: cfg.account }));
  const msg: ((m: unknown) => void)[] = [];
  const close: (() => void)[] = [];
  // Erst die Antwort des Servers abwarten: Gibt es den Tisch?
  await new Promise<void>((resolve, reject) => {
    const fail = (text: string) => {
      ws.onclose = null;
      ws.close();
      reject(new Error(text));
    };
    const t = setTimeout(() => fail('Der Server antwortet nicht.'), 10000);
    ws.onclose = () => {
      clearTimeout(t);
      fail('Die Verbindung zum Server ist abgebrochen.');
    };
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data)) as { type?: string; text?: string; data?: unknown };
      clearTimeout(t);
      if (m.type === 'ok') {
        ws.onmessage = (ev) => {
          const x = JSON.parse(String(ev.data)) as { data?: unknown };
          msg.forEach((f) => f(x.data));
        };
        resolve();
      } else fail(m.text ?? 'Unter diesem Code ist kein Tisch offen.');
    };
  });
  ws.onclose = () => close.forEach((f) => f());
  return buffered({
    send: (data) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ data })),
    listen: (cb) => msg.push(cb),
    onClose: (cb) => close.push(cb),
    close: () => ws.close(),
  });
}

function serverBase(cfg: NetConfig): string {
  const u = cfg.serverUrl.trim().replace(/\/+$/, '');
  if (!u) throw new Error('Keine Serveradresse eingetragen (Einstellungen → Online).');
  return u.replace(/^http/, 'ws');
}

function openSocket(url: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      reject(new Error('Die Serveradresse ist ungültig.'));
      return;
    }
    const t = setTimeout(() => {
      ws.close();
      reject(new Error('Der Server antwortet nicht.'));
    }, 10000);
    ws.onopen = () => {
      clearTimeout(t);
      resolve(ws);
    };
    ws.onerror = () => {
      clearTimeout(t);
      reject(new Error('Keine Verbindung zum Server.'));
    };
  });
}
