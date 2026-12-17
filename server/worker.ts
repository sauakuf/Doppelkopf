/**
 * Kleiner Vermittlungsserver für Online-Doppelkopf (Cloudflare Worker mit Durable Objects).
 * Derselbe Worker liefert auch die Web-App aus (Ordner packages/web/dist), so dass eine Adresse reicht.
 * Er spielt nicht selbst: Je Tisch (Code) gibt es einen Raum, der Nachrichten zwischen dem
 * Gastgeber und den Mitspielern weiterreicht. Gespeichert wird dabei nur der Schlüssel des Gastgebers.
 *
 * WebSocket-Adresse: /room/<CODE>?role=host | client
 * - Gastgeber erhält {type:'join'|'leave', id} und {type:'msg', id, data}; schickt {to, data} oder {kick}.
 * - Mitspieler erhält zuerst {type:'ok'} (oder {type:'error', text}), dann {data}; schickt {data}.
 *
 * Server-Tisch (role=secret): Hier spielt der Server selbst. Er mischt, verteilt, rechnet die Computer
 * und schickt jedem nur seine eigene Sicht; auch wer den Tisch eröffnet, ist ein normaler Mitspieler.
 * Der Spielstand liegt im Speicher des Tisch-Objekts, so dass ein Update des Servers das Spiel nicht beendet.
 * Wer danach mit role=client kommt, sitzt am selben Tisch.
 *
 * Rangliste: Jedes beendete Spiel an einem Server-Tisch geht an das Durable Object `RatingsStore`
 * (SQLite, eine Instanz „global“) mit Spielerkonten, Gruppen und Saisons. Anfragen: POST /liga/<op>
 * (siehe league.ts). Den Anmeldecode eines Kontos schickt die App beim Verbinden als ?konto=…; er wird nur
 * an Server-Tischen verwendet und nie an den Gastgeber weitergereicht.
 */
import { type FinishedGame, type SavedSecret, SecretTable } from '../packages/web/src/net/secret-table';
import { League } from './league';
import { RoomMeter, reportUsage } from './usage';

export { Usage } from './usage';
export { ErrorLog } from './errors';
export { PushStore } from './push-store';
import { type PushKind, serverPush } from './push-store';
export { Stats } from './stats';
import { type ErrorSummary, type StatsDay, logStat, statsPage } from './stats';
import { logServerError } from './errors';

export interface Env {
  ROOMS: DurableObjectNamespace;
  RATINGS: DurableObjectNamespace;
  /** Ungefährer Tageszähler fürs Gratis-Kontingent (server/usage.ts). */
  USAGE?: DurableObjectNamespace;
  /** Fehlerberichte (server/errors.ts). */
  ERRORS?: DurableObjectNamespace;
  /** Push-Benachrichtigungen (server/push.ts). */
  PUSH?: DurableObjectNamespace;
  /** Nutzungsstatistik ohne personenbezogene Daten (server/stats.ts). */
  STATS?: DurableObjectNamespace;
  ASSETS: Fetcher;
  /** Beta-Passwort (Worker-Secret). Ohne Secret ist der Server offen. */
  BETA_PASSWORD?: string;
  /** Schlüssel für die Übersichten /stats und /errors (Worker-Secret). Ohne Secret sind sie gesperrt. */
  ADMIN_KEY?: string;
  /** Begrenzung je IP-Adresse (Cloudflare Rate Limiting, siehe wrangler.toml). Fehlt: keine Begrenzung. */
  LIMITER?: RateLimit;
  /** Knappe Grenze für Anmeldungen und neue Konten. */
  LOGIN_LIMITER?: RateLimit;
}

const COOKIE = 'dk_beta';

async function passKey(pw: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('doppelkopf-beta:' + pw));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}

function cookieValue(req: Request, name: string): string {
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return '';
}

function loginPage(wrong: boolean, admin = false): Response {
  const html = `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Doppelkopf · Beta</title><meta name="theme-color" content="#efe7d6"><link rel="stylesheet" href="/fonts/fonts.css"><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:radial-gradient(120% 90% at 50% 40%,#faf6ec 0%,#f1eadb 45%,#e2d7c0 100%) fixed;background-color:#f1eadb;font:17px/1.45 'Alegreya Sans','Segoe UI',system-ui,sans-serif;color:#2a2318}
form{background:#f6efdf;color:#221d14;padding:24px 24px 26px;border-radius:16px;width:min(340px,88vw);box-shadow:0 14px 44px rgba(60,45,20,.22)}
h1{margin:0 0 6px;font:700 34px/1.05 'Alegreya SC',Georgia,serif;color:#8a6420}p{margin:0 0 16px;color:#6a5f48;font-size:16px}
input,button{width:100%;box-sizing:border-box;font:inherit;padding:11px 12px;border-radius:10px;border:1px solid rgba(34,29,20,.3)}
input{background:#fff;color:#221d14;margin-bottom:12px}button{background:#1d5537;border-color:#1d5537;color:#f3ead7;font-weight:700;cursor:pointer}
.err{color:#a5321f;margin:-4px 0 12px;font-size:15px}</style></head><body>
<form method="post" action="${admin ? '/admin-login' : '/beta-login'}"><h1>Doppelkopf</h1><p>${admin ? 'Übersicht für Betreiber. Bitte den Admin-Schlüssel eingeben.' : 'Geschlossene Beta. Bitte das Passwort eingeben, das gilt dann auf diesem Gerät.'}</p>
${wrong ? `<div class="err">${admin ? 'Falscher Schlüssel.' : 'Falsches Passwort.'}</div>` : ''}<input type="password" name="pw" autocomplete="current-password" autofocus required placeholder="Passwort">
<button>Weiter</button></form></body></html>`;
  return new Response(html, { status: wrong ? 401 : 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

/** Prüft das Beta-Passwort. Liefert eine Antwort, wenn die Anfrage nicht durch darf, sonst null. */
async function betaGate(req: Request, url: URL, env: Env): Promise<Response | null> {
  const pw = env.BETA_PASSWORD;
  if (!pw) return null;
  // Manifest und Symbole lädt der Browser ohne Cookie; sie verraten nichts.
  if (url.pathname === '/manifest.webmanifest' || url.pathname.startsWith('/icons/')) return null;
  const want = await passKey(pw);
  if (url.pathname === '/beta-login' && req.method === 'POST') {
    const form = await req.formData().catch(() => null);
    const given = String(form?.get('pw') ?? '');
    if (!sameText(await passKey(given), want)) return loginPage(true);
    return new Response(null, {
      status: 303,
      headers: {
        location: '/',
        'set-cookie': `${COOKIE}=${want}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`,
        'cache-control': 'no-store',
      },
    });
  }
  // Browser: Cookie (wird auch beim WebSocket mitgeschickt). Apps: ?k=<Prüfwert des Passworts>, so steht das
  // Passwort selbst in keiner Adresse. Ältere Apps schicken noch ?key=<Passwort>.
  const token = url.searchParams.get('k');
  const key = url.searchParams.get('key');
  if (sameText(cookieValue(req, COOKIE), want) || (token !== null && sameText(token, want)) || (key !== null && sameText(await passKey(key), want))) return null;
  // Vorabanfragen (CORS) tragen nie Zugangsdaten; sie verraten nichts.
  if (req.method === 'OPTIONS') return null;
  if (req.headers.get('Upgrade') === 'websocket' || url.pathname === '/server-info') {
    return new Response('Passwort fehlt', { status: 401, headers: { 'access-control-allow-origin': '*' } });
  }
  if (req.method === 'GET' && (req.headers.get('accept') ?? '').includes('text/html')) return loginPage(false);
  // Mit CORS, damit die App (anderer Ursprung) „falsches Passwort“ von „nicht erreichbar“ unterscheiden kann.
  return new Response('Passwort fehlt', { status: 401, headers: { 'access-control-allow-origin': '*' } });
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const limited = await rateLimit(req, url, env);
    if (limited) return limited;
    const denied = await betaGate(req, url, env);
    if (denied) return denied;
    const isRoom = url.pathname.startsWith('/room/');
    // Tisch-Verbindungen meldet der Tisch selbst (RoomMeter), alles andere hier.
    if (env.USAGE && url.pathname === '/usage') {
      const r = await reportUsage(env.USAGE, { w: 1 });
      return new Response(r.body, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
    }
    if (env.USAGE && !isRoom) ctx.waitUntil(reportUsage(env.USAGE, { w: 1 }).catch(() => undefined));
    // Die App erkennt daran, dass sie von diesem Server kommt, und trägt ihn als Serveradresse ein.
    if (url.pathname === '/server-info') return Response.json({ doppelkopf: 1 }, { headers: { 'access-control-allow-origin': '*' } });
    if (url.pathname === '/admin-login' && req.method === 'POST') return adminLogin(req, env);
    if (url.pathname === '/errors' && env.ERRORS && req.method === 'GET') {
      const denied = await adminGate(req, env);
      if (denied) return denied;
      return env.ERRORS.get(env.ERRORS.idFromName('errors')).fetch(req);
    }
    if (url.pathname === '/errors' && env.ERRORS && req.method === 'POST') {
      // Melden darf jede App (anderer Ursprung), lesen nur der Betreiber (oben, ohne CORS).
      const r = await env.ERRORS.get(env.ERRORS.idFromName('errors')).fetch(req);
      return new Response(r.body, { status: r.status, headers: { ...Object.fromEntries(r.headers), ...postCors(req) } });
    }
    if (url.pathname.startsWith('/push/')) {
      if (req.method === 'OPTIONS') return new Response(null, { headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type' } });
      if (!env.PUSH || req.method !== 'POST') return new Response('Nicht verfügbar', { status: 404, headers: { 'access-control-allow-origin': '*' } });
      const fwd = new Request(new URL(url.pathname, 'https://push'), { method: 'POST', headers: { 'x-push-subject': url.origin }, body: await req.arrayBuffer() });
      return env.PUSH.get(env.PUSH.idFromName('push')).fetch(fwd);
    }
    if (url.pathname === '/stats' && env.STATS) return statsRoute(req, url, env);
    if (url.pathname.startsWith('/liga/')) {
      if (req.method === 'OPTIONS') return new Response(null, { headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type' } });
      return ratingsStub(env).fetch(req);
    }
    const m = /^\/room\/([A-Z0-9]{6})$/.exec(url.pathname);
    if (!m && env.ASSETS) return env.ASSETS.fetch(req);
    if (!m) return new Response('Doppelkopf-Server läuft.', { headers: { 'content-type': 'text/plain; charset=utf-8', 'access-control-allow-origin': '*' } });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket erwartet', { status: 426 });
    const stub = env.ROOMS.get(env.ROOMS.idFromName(m[1]!));
    return stub.fetch(req);
  },
};

/** CORS für Meldungen der App (POST ohne Antwort von Belang). */
const postCors = (req: Request) => ({ 'access-control-allow-origin': req.headers.get('origin') ?? '*', 'access-control-allow-credentials': 'true' });

const ADMIN_COOKIE = 'dk_admin';
const adminToken = (key: string) => passKey('admin:' + key);

/**
 * Übersichten (/stats, /errors) nur für den Betreiber: Worker-Secret ADMIN_KEY, eingegeben einmal je Gerät
 * (Cookie). Ohne Secret bleiben sie gesperrt.
 */
async function adminGate(req: Request, env: Env): Promise<Response | null> {
  if (!env.ADMIN_KEY) return new Response('Gesperrt: Worker-Secret ADMIN_KEY fehlt (npx wrangler secret put ADMIN_KEY).', { status: 403, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
  if (sameText(cookieValue(req, ADMIN_COOKIE), await adminToken(env.ADMIN_KEY))) return null;
  return loginPage(false, true);
}

async function adminLogin(req: Request, env: Env): Promise<Response> {
  if (!env.ADMIN_KEY) return adminGate(req, env) as Promise<Response>;
  const form = await req.formData().catch(() => null);
  const want = await adminToken(env.ADMIN_KEY);
  if (!sameText(await adminToken(String(form?.get('pw') ?? '')), want)) return loginPage(true, true);
  const back = new URL(req.headers.get('referer') ?? '/stats', req.url).pathname;
  return new Response(null, {
    status: 303,
    headers: {
      location: back === '/errors' ? '/errors' : '/stats',
      'set-cookie': `${ADMIN_COOKIE}=${want}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Strict`,
      'cache-control': 'no-store',
    },
  });
}

/**
 * Begrenzung je IP-Adresse und Minute für alles, was schreibt oder einen Tisch öffnet. Anmeldungen und neue
 * Konten haben eine eigene, knappe Grenze (LOGIN_LIMITER), der Rest eine großzügige (LIMITER).
 */
function limitBucket(req: Request, url: URL, env: Env): { limiter: RateLimit; bucket: string } | null {
  const p = url.pathname;
  if (req.method === 'OPTIONS' || (req.method === 'GET' && !p.startsWith('/room/'))) return null;
  if (p === '/liga/konto-neu' || p === '/admin-login' || p === '/beta-login') return env.LOGIN_LIMITER ? { limiter: env.LOGIN_LIMITER, bucket: 'login' } : null;
  const bucket = p.startsWith('/room/') ? 'room' : p.startsWith('/liga/') ? 'liga' : p.startsWith('/push/') ? 'push' : p === '/errors' || p === '/stats' ? 'report' : null;
  return bucket && env.LIMITER ? { limiter: env.LIMITER, bucket } : null;
}

async function rateLimit(req: Request, url: URL, env: Env): Promise<Response | null> {
  const b = limitBucket(req, url, env);
  if (!b) return null;
  const ip = req.headers.get('cf-connecting-ip') ?? 'unbekannt';
  return (await b.limiter.limit({ key: `${b.bucket}:${ip}` })).success ? null : tooMany();
}

const tooMany = () => new Response('Zu viele Anfragen, bitte kurz warten.', { status: 429, headers: { 'retry-after': '60', 'access-control-allow-origin': '*', 'content-type': 'text/plain; charset=utf-8' } });

const ratingsStub = (env: Env) => env.RATINGS.get(env.RATINGS.idFromName('global'));

/** POST: Ereignis zählen (von der App, mit CORS). GET: Übersicht mit Fehlern der letzten Tage. */
async function statsRoute(req: Request, url: URL, env: Env): Promise<Response> {
  const stub = env.STATS!.get(env.STATS!.idFromName('stats'));
  if (req.method === 'POST') {
    const r = await stub.fetch('https://stats/add', { method: 'POST', body: await req.text() });
    return new Response(r.body, { status: r.status, headers: postCors(req) });
  }
  if (req.method !== 'GET') return new Response('Nicht erlaubt', { status: 405 });
  const denied = await adminGate(req, env);
  if (denied) return denied;
  const data = (await (await stub.fetch('https://stats/days')).json()) as { days: StatsDay[]; totals: Record<string, number> };
  if (url.searchParams.get('format') === 'json') return Response.json(data, { headers: { 'cache-control': 'no-store' } });
  let errors: ErrorSummary[] | null = null;
  if (env.ERRORS) {
    const r = await env.ERRORS.get(env.ERRORS.idFromName('errors')).fetch('https://errors/list?format=json').catch(() => null);
    errors = r?.ok ? ((await r.json()) as ErrorSummary[]) : null;
  }
  return new Response(statsPage(data.days, data.totals, errors), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

/** Rangliste aller Server-Tische (SQLite im Durable Object). */
export class RatingsStore {
  private league: League;

  constructor(state: DurableObjectState, _env: Env) {
    this.league = new League(state.storage.sql);
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === 'POST' && url.pathname === '/game') {
      await this.league.record((await req.json()) as FinishedGame);
      return new Response('ok');
    }
    const m = /^\/liga\/([a-z-]+)$/.exec(url.pathname);
    if (m && req.method === 'POST') return this.league.respond(req, m[1]!);
    return new Response('Nicht gefunden', { status: 404 });
  }
}

/** Was an einer Verbindung des Weiterleitungs-Raums hängt (übersteht den Ruhezustand des Objekts). */
type RelayTag = { role: 'host' } | { role: 'client'; id: string };

/** So lange warten die Mitspieler, wenn der Gastgeber (mit Schlüssel) kurz weg ist. */
const HOST_AWAY_MS = 120_000;
/** Verwaiste Server-Tische (niemand verbunden) werden danach geräumt. */
const SECRET_IDLE_MS = 30 * 60_000;

/**
 * Ein Tisch (je Spielcode ein Durable Object).
 *
 * Weiterleitung (Gastgeber spielt auf seinem Gerät): Die Verbindungen nutzen die Hibernation-API. Zwischen
 * zwei Nachrichten darf das Objekt ruhen und kostet dann nichts; was es sich merken muss (Rolle und
 * Kennung je Verbindung, Schlüssel des Gastgebers), steht an den Verbindungen und im Speicher.
 *
 * Server-Tisch: Der Spielstand wird laufend gespeichert (`secret` im Speicher des Objekts). Startet das Objekt
 * neu, etwa nach einem Update des Servers, geht das Spiel weiter; die Apps verbinden sich von selbst neu und
 * kommen mit ihrem Kennzeichen an ihren Platz zurück.
 */
export class Room {
  private secret: SecretTable | null = null;
  private meter: RoomMeter;
  /** Eingehende Nachrichten der Weiterleitung seit der letzten Meldung an den Zähler (ungefähr). */
  private relayMsgs = 0;

  constructor(
    private state: DurableObjectState,
    private env: Env,
  ) {
    this.meter = new RoomMeter(env.USAGE);
    void state.blockConcurrencyWhile(async () => {
      const saved = await state.storage.get<{ code: string; origin: string; table: SavedSecret }>('secret');
      if (!saved) return;
      try {
        this.secret = this.newSecret(saved.code, saved.origin, saved.table);
        await this.cleanupLater();
      } catch (e) {
        const err = e instanceof Error ? e : new Error(String(e));
        logServerError(env.ERRORS, 'Server-Tisch nicht wiederhergestellt: ' + err.message, err.stack, 'Server-Tisch');
        await state.storage.delete('secret');
      }
    });
  }

  /** Fehler am Server-Tisch abfangen und melden, statt den Tisch abstürzen zu lassen. */
  private guard(f: () => void) {
    try {
      f();
    } catch (e) {
      const err = e instanceof Error ? e : new Error(String(e));
      logServerError(this.env.ERRORS, err.message, err.stack, 'Server-Tisch');
    }
  }

  /** Beendetes Spiel an die Rangliste melden (Fehler dort halten das Spiel nicht auf). */
  private reportGame = (g: FinishedGame) => {
    logStat(this.env.STATS, { e: 'server-runde' });
    if (!this.env.RATINGS) return;
    ratingsStub(this.env)
      .fetch('https://ratings/game', { method: 'POST', body: JSON.stringify(g) })
      .catch(() => {});
  };

  private newSecret(code: string, origin: string, saved?: SavedSecret): SecretTable {
    const clock = { set: (f: () => void, ms: number) => setTimeout(() => this.guard(f), ms), clear: (id: unknown) => clearTimeout(id as number), now: () => Date.now() };
    const push = (id: string, kind: PushKind) => serverPush(this.env.PUSH, origin, id, kind, code);
    const save = (table: SavedSecret) => {
      this.state.storage.put('secret', { code, origin, table }).catch((e: unknown) => logServerError(this.env.ERRORS, 'Tisch nicht gespeichert: ' + String(e), undefined, 'Server-Tisch'));
    };
    return saved ? SecretTable.restore(saved, clock, this.reportGame, push, save) : new SecretTable(clock, this.reportGame, push, save);
  }

  /** Wecker zum Aufräumen, falls niemand zurückkommt. */
  private async cleanupLater() {
    const at = Date.now() + SECRET_IDLE_MS;
    const cur = await this.state.storage.getAlarm();
    if (cur === null || cur > at) await this.state.storage.setAlarm(at);
  }

  private async dropSecret() {
    this.secret?.stop();
    this.secret = null;
    await this.state.storage.delete('secret');
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const role = url.searchParams.get('role');
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    const account = url.searchParams.get('konto');
    if (role === 'secret' || this.secret) {
      server.accept();
      this.meter.watch(server);
      await this.acceptSecret(server, role === 'secret', account, url);
    } else if (role === 'host') await this.acceptHost(server, url.searchParams.get('hk') ?? '');
    else await this.acceptClient(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  private async acceptSecret(ws: WebSocket, create: boolean, account: string | null, url: URL) {
    // Verwaiste Server-Tische (seit 30 Minuten niemand verbunden) räumen.
    if (this.secret?.empty && Date.now() - this.secret.lastSeen > SECRET_IDLE_MS) await this.dropSecret();
    if (create && (this.hostSocket() || this.secret)) {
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
      const code = /^\/room\/([A-Z0-9]{6})$/.exec(url.pathname)?.[1] ?? '';
      this.secret = this.newSecret(code, url.origin);
    }
    const table = this.secret;
    table.connect(
      {
        send: (t) => ws.send(t),
        close: () => ws.close(1000, 'raus'),
        onMessage: (cb) => ws.addEventListener('message', (e) => this.guard(() => cb(String(e.data)))),
        onClose: (cb) => {
          const gone = () => {
            cb();
            if (table === this.secret && table.empty) void this.cleanupLater();
          };
          ws.addEventListener('close', gone);
          ws.addEventListener('error', gone);
        },
      },
      account,
    );
  }

  // ---------- Weiterleitung (Hibernation) ----------

  private sockets(role: 'host' | 'client'): WebSocket[] {
    return this.state.getWebSockets(role);
  }

  private hostSocket(except?: WebSocket): WebSocket | null {
    return this.sockets('host').find((w) => w !== except && (w.deserializeAttachment() as RelayTag | null)?.role === 'host') ?? null;
  }

  private clientSocket(id: string): WebSocket | null {
    return (
      this.sockets('client').find((w) => {
        const t = w.deserializeAttachment() as RelayTag | null;
        return t?.role === 'client' && t.id === id;
      }) ?? null
    );
  }

  /**
   * Ist der Gastgeber kurz weg (Schlüssel gespeichert, keine Verbindung)? Nach einem Neustart des Objekts
   * (Update des Servers) steht nur der Schlüssel im Speicher: Dann beginnt die Wartezeit jetzt.
   */
  private async hostAway(): Promise<boolean> {
    if (this.hostSocket()) return false;
    const key = await this.state.storage.get<string>('hostKey');
    if (!key) return false;
    let until = await this.state.storage.get<number>('awayUntil');
    if (until === undefined) {
      until = Date.now() + HOST_AWAY_MS;
      await this.state.storage.put('awayUntil', until);
      await this.state.storage.setAlarm(until);
    }
    if (until > Date.now()) return true;
    await this.closeRelay();
    return false;
  }

  private async acceptHost(ws: WebSocket, key: string) {
    const away = await this.hostAway();
    const stored = await this.state.storage.get<string>('hostKey');
    if (this.hostSocket() || (away && (!key || key !== stored))) {
      ws.accept();
      ws.send(JSON.stringify({ type: 'error', text: 'Dieser Spielcode ist schon vergeben.' }));
      ws.close(1008, 'vergeben');
      return;
    }
    this.state.acceptWebSocket(ws, ['host']);
    ws.serializeAttachment({ role: 'host' } satisfies RelayTag);
    await this.state.storage.delete('awayUntil');
    if (key) await this.state.storage.put('hostKey', key);
    else await this.state.storage.delete('hostKey');
    // Wer in der Zwischenzeit gegangen ist (oder nach einem Neustart neue Kennungen hat), fehlt in der Liste.
    if (away) ws.send(JSON.stringify({ type: 'sync', ids: this.clientIds() }));
    this.meterRelay(1);
  }

  private clientIds(): string[] {
    return this.sockets('client').flatMap((w) => {
      const t = w.deserializeAttachment() as RelayTag | null;
      return t?.role === 'client' ? [t.id] : [];
    });
  }

  private async acceptClient(ws: WebSocket) {
    const host = this.hostSocket();
    if (!host) {
      const text = (await this.hostAway()) ? 'Der Gastgeber ist gerade kurz nicht verbunden.' : 'Unter diesem Code ist kein Tisch offen.';
      ws.accept();
      ws.send(JSON.stringify({ type: 'error', text }));
      ws.close(1008, 'kein Tisch');
      return;
    }
    // Zufällige Kennung: Auch nach einem Neustart bekommt kein Neuer die Kennung eines früheren Mitspielers.
    const id = crypto.randomUUID().slice(0, 8);
    this.state.acceptWebSocket(ws, ['client']);
    ws.serializeAttachment({ role: 'client', id } satisfies RelayTag);
    ws.send(JSON.stringify({ type: 'ok' }));
    host.send(JSON.stringify({ type: 'join', id }));
    this.meterRelay(1);
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const tag = ws.deserializeAttachment() as RelayTag | null;
    if (!tag) return;
    this.relayMsgs++;
    let m: { to?: string; data?: unknown; kick?: string };
    try {
      m = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw));
    } catch {
      return;
    }
    if (tag.role === 'host') {
      if (m.kick) this.clientSocket(m.kick)?.close(1000, 'raus');
      else if (m.to) this.clientSocket(m.to)?.send(JSON.stringify({ data: m.data }));
      return;
    }
    this.hostSocket()?.send(JSON.stringify({ type: 'msg', id: tag.id, data: m.data }));
  }

  async webSocketClose(ws: WebSocket, code: number) {
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, 'zu');
    } catch {
      // schon zu
    }
    await this.relayGone(ws);
  }

  async webSocketError(ws: WebSocket) {
    await this.relayGone(ws);
  }

  private async relayGone(ws: WebSocket) {
    const tag = ws.deserializeAttachment() as RelayTag | null;
    if (!tag) return;
    ws.serializeAttachment(null);
    this.meterRelay(0);
    if (tag.role === 'client') {
      this.hostSocket()?.send(JSON.stringify({ type: 'leave', id: tag.id }));
      return;
    }
    if (this.hostSocket(ws)) return;
    // Mit Schlüssel darf der Gastgeber binnen 2 Minuten zurückkommen; die Mitspieler warten solange.
    if (await this.state.storage.get<string>('hostKey')) {
      const until = Date.now() + HOST_AWAY_MS;
      await this.state.storage.put('awayUntil', until);
      await this.state.storage.setAlarm(until);
    } else await this.closeRelay(ws);
  }

  /** Gastgeber endgültig weg: alle Mitspieler trennen. */
  private async closeRelay(except?: WebSocket) {
    for (const c of this.sockets('client')) {
      if (c === except) continue;
      c.serializeAttachment(null);
      try {
        c.close(1001, 'Gastgeber weg');
      } catch {
        // schon zu
      }
    }
    await this.state.storage.delete(['hostKey', 'awayUntil']);
  }

  async alarm() {
    const until = await this.state.storage.get<number>('awayUntil');
    if (until !== undefined && until <= Date.now() && !this.hostSocket()) await this.closeRelay();
    if (this.secret) {
      if (this.secret.empty && Date.now() - this.secret.lastSeen >= SECRET_IDLE_MS - 1000) await this.dropSecret();
      else await this.cleanupLater();
    } else if (!this.secret && (await this.state.storage.get('secret'))) await this.state.storage.delete('secret');
  }

  /** Zähler fürs Gratis-Kontingent (ohne Wecker, damit das Objekt ruhen kann). */
  private meterRelay(conns: number) {
    if (!this.env.USAGE) return;
    const msgs = this.relayMsgs;
    this.relayMsgs = 0;
    if (!conns && !msgs) return;
    reportUsage(this.env.USAGE, { w: conns, d: conns + msgs / 20 }).catch(() => {});
  }
}
