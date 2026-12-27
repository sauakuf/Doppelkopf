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
import { type CardGame, cardGame } from '../packages/web/src/net/protocol';
import { type StammtischInfo, toCardGame } from '../packages/web/src/net/stammtisch';
import type { TurnierTableInfo } from '../packages/web/src/net/turnier-table';
import type { PushKind } from '../packages/web/src/net/push-texts';
import { sha256Hex } from '../packages/web/src/sha256';
import { logServerError } from './errors';
import { receiveFeedback } from './feedback';
import { League } from './league';
import { type Operator, deleteAccountPage, privacyPage } from './legal';
import { invitePush, serverPush } from './push-store';
import { Relay, type RelayTag } from './relay';
import { CORS, esc, preflight } from './shared';
import { makeStammtisch, remoteTables } from './stammtisch';
import { makeTurnierTable, remoteTurniere } from './turnier';
import { type ErrorSummary, type StatsDay, logStat, statsPage } from './stats';
import { RoomMeter, reportUsage } from './usage';

export { ErrorLog } from './errors';
export { Feedback } from './feedback';
export { PushStore } from './push-store';
export { Stats } from './stats';
export { Usage } from './usage';

export interface Env extends Operator {
  ROOMS: DurableObjectNamespace;
  RATINGS: DurableObjectNamespace;
  /** Ungefährer Tageszähler fürs Gratis-Kontingent (server/usage.ts). */
  USAGE?: DurableObjectNamespace;
  /** Fehlerberichte (server/errors.ts). */
  ERRORS?: DurableObjectNamespace;
  /** Fehlermeldungen und Wünsche der Spieler (server/feedback.ts). */
  FEEDBACK?: DurableObjectNamespace;
  /** Push-Benachrichtigungen (server/push.ts). */
  PUSH?: DurableObjectNamespace;
  /** Nutzungsstatistik ohne personenbezogene Daten (server/stats.ts). */
  STATS?: DurableObjectNamespace;
  ASSETS: Fetcher;
  /** Beta-Passwort (Worker-Secret). Ohne Secret ist der Server offen. */
  BETA_PASSWORD?: string;
  /** Schlüssel für die Übersichten /stats, /errors und /feedback (Worker-Secret). Ohne Secret sind sie gesperrt. */
  ADMIN_KEY?: string;
  /** Begrenzung je IP-Adresse (Cloudflare Rate Limiting, siehe wrangler.toml). Fehlt: keine Begrenzung. */
  LIMITER?: RateLimit;
  /** Knappe Grenze für Anmeldungen und neue Konten. */
  LOGIN_LIMITER?: RateLimit;
}

const COOKIE = 'dk_beta';

/** Prüfwert eines Passworts, wie ihn auch die App schickt (`betaToken` in packages/web/src/beta.ts). */
const passKey = (pw: string) => sha256Hex('doppelkopf-beta:' + pw);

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

/** Wohin nach der Anmeldung: nur die Startseite, samt Angaben wie `?tisch=CODE`, nie eine fremde Adresse. */
const safeNext = (s: string): string => (/^\/\?[\w=&.%-]{1,200}$/.test(s) ? s : '/');

const LEGAL_LINKS = '<p style="margin:16px 0 0"><a href="/datenschutz" style="color:#1d5537">Datenschutz</a> · <a href="/konto-loeschen" style="color:#1d5537">Spielerkonto löschen</a></p>';

function loginPage(wrong: boolean, admin = false, next = '/'): Response {
  const html = `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Doppelkopf · Beta</title><meta name="theme-color" content="#efe7d6"><link rel="stylesheet" href="/fonts/fonts.css"><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:radial-gradient(120% 90% at 50% 40%,#faf6ec 0%,#f1eadb 45%,#e2d7c0 100%) fixed;background-color:#f1eadb;font:17px/1.45 'Alegreya Sans','Segoe UI',system-ui,sans-serif;color:#2a2318}
form{background:#f6efdf;color:#221d14;padding:24px 24px 26px;border-radius:16px;width:min(340px,88vw);box-shadow:0 14px 44px rgba(60,45,20,.22)}
h1{margin:0 0 6px;font:700 34px/1.05 'Alegreya SC',Georgia,serif;color:#8a6420}p{margin:0 0 16px;color:#6a5f48;font-size:16px}
input,button{width:100%;box-sizing:border-box;font:inherit;padding:11px 12px;border-radius:10px;border:1px solid rgba(34,29,20,.3)}
input{background:#fff;color:#221d14;margin-bottom:12px}button{background:#1d5537;border-color:#1d5537;color:#f3ead7;font-weight:700;cursor:pointer}
.err{color:#a5321f;margin:-4px 0 12px;font-size:15px}</style></head><body>
<form method="post" action="${admin ? '/admin-login' : '/beta-login'}"><h1>Doppelkopf</h1><p>${admin ? 'Übersicht für Betreiber. Bitte den Admin-Schlüssel eingeben.' : 'Geschlossene Beta. Bitte das Passwort eingeben, das gilt dann auf diesem Gerät.'}</p>
${wrong ? `<div class="err">${admin ? 'Falscher Schlüssel.' : 'Falsches Passwort.'}</div>` : ''}<input type="hidden" name="next" value="${esc(safeNext(next))}"><input type="password" name="pw" autocomplete="current-password" autofocus required placeholder="Passwort">
<button>Weiter</button>${admin ? '' : LEGAL_LINKS}</form></body></html>`;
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
    // Wer über einen Tischlink kam, landet nach dem Passwort wieder dort.
    const next = safeNext(String(form?.get('next') ?? ''));
    if (!sameText(await passKey(given), want)) return loginPage(true, false, next);
    return new Response(null, {
      status: 303,
      headers: {
        location: next,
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
  const page = req.method === 'GET' && req.headers.get('Upgrade') !== 'websocket' && url.pathname !== '/server-info';
  if (page && (req.headers.get('accept') ?? '').includes('text/html')) return loginPage(false, false, url.pathname + url.search);
  // Mit CORS, damit die App (anderer Ursprung) „falsches Passwort“ von „nicht erreichbar“ unterscheiden kann.
  return new Response('Passwort fehlt', { status: 401, headers: CORS });
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const limited = await rateLimit(req, url, env);
    if (limited) return limited;
    // Öffentlich, auch ohne Beta-Passwort.
    if (url.pathname === '/datenschutz' && req.method === 'GET') return privacyPage(env, url.origin);
    if (url.pathname === '/konto-loeschen' && (req.method === 'GET' || req.method === 'POST'))
      return deleteAccountPage(req, env, (secret) => ratingsStub(env).fetch('https://ratings/liga/konto-loeschen', { method: 'POST', body: JSON.stringify({ secret }) }));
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
    if (url.pathname === '/server-info') return Response.json({ doppelkopf: 1 }, { headers: CORS });
    if (url.pathname === '/admin-login' && req.method === 'POST') return adminLogin(req, env);
    if (url.pathname === '/errors' && env.ERRORS && (req.method === 'GET' || req.method === 'POST')) {
      // Melden darf jede App (anderer Ursprung), lesen nur der Betreiber (ohne CORS).
      const errors = env.ERRORS.get(env.ERRORS.idFromName('errors'));
      if (req.method === 'GET') return (await adminGate(req, env)) ?? errors.fetch(req);
      const r = await errors.fetch(req);
      return new Response(r.body, { status: r.status, headers: { ...Object.fromEntries(r.headers), ...postCors(req) } });
    }
    if (env.FEEDBACK && (url.pathname === '/feedback' || url.pathname === '/feedback/status')) return feedbackRoute(req, url, env);
    if (url.pathname.startsWith('/push/')) {
      if (req.method === 'OPTIONS') return preflight();
      if (!env.PUSH || req.method !== 'POST') return new Response('Nicht verfügbar', { status: 404, headers: CORS });
      const fwd = new Request(new URL(url.pathname, 'https://push'), { method: 'POST', headers: { 'x-push-subject': url.origin }, body: await req.arrayBuffer() });
      return env.PUSH.get(env.PUSH.idFromName('push')).fetch(fwd);
    }
    if (url.pathname === '/stats' && env.STATS) return statsRoute(req, url, env);
    if (url.pathname.startsWith('/liga/')) {
      if (req.method === 'OPTIONS') return preflight();
      return ratingsStub(env).fetch(req);
    }
    const m = /^\/room\/([A-Z0-9]{6})$/.exec(url.pathname);
    if (!m && env.ASSETS) return env.ASSETS.fetch(req);
    if (!m) return new Response('Doppelkopf-Server läuft.', { headers: { 'content-type': 'text/plain; charset=utf-8', ...CORS } });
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
 * Übersichten (/stats, /errors, /feedback) nur für den Betreiber: Worker-Secret ADMIN_KEY, eingegeben einmal je Gerät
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
      location: ['/errors', '/feedback'].includes(back) ? back : '/stats',
      'set-cookie': `${ADMIN_COOKIE}=${want}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Strict`,
      'cache-control': 'no-store',
    },
  });
}

/**
 * Begrenzung je IP-Adresse und Minute für alles, was schreibt oder einen Tisch öffnet. Anmeldungen, neue
 * Konten und die Löschseite haben eine eigene, knappe Grenze (LOGIN_LIMITER), der Rest eine großzügige (LIMITER).
 */
function limitBucket(req: Request, url: URL, env: Env): { limiter: RateLimit; bucket: string } | null {
  const p = url.pathname;
  if (req.method === 'OPTIONS' || (req.method === 'GET' && !p.startsWith('/room/'))) return null;
  if (p === '/liga/konto-neu' || p === '/liga/code-anfragen' || p === '/konto-loeschen' || p === '/admin-login' || p === '/beta-login') return env.LOGIN_LIMITER ? { limiter: env.LOGIN_LIMITER, bucket: 'login' } : null;
  if (p === '/feedback') return env.LOGIN_LIMITER ? { limiter: env.LOGIN_LIMITER, bucket: 'feedback' } : null;
  const bucket = p.startsWith('/room/') ? 'room' : p.startsWith('/liga/') ? 'liga' : p.startsWith('/push/') ? 'push' : p === '/errors' || p === '/stats' ? 'report' : null;
  return bucket && env.LIMITER ? { limiter: env.LIMITER, bucket } : null;
}

async function rateLimit(req: Request, url: URL, env: Env): Promise<Response | null> {
  const b = limitBucket(req, url, env);
  if (!b) return null;
  const ip = req.headers.get('cf-connecting-ip') ?? 'unbekannt';
  return (await b.limiter.limit({ key: `${b.bucket}:${ip}` })).success ? null : tooMany();
}

const tooMany = () => new Response('Zu viele Anfragen, bitte kurz warten.', { status: 429, headers: { 'retry-after': '60', ...CORS, 'content-type': 'text/plain; charset=utf-8' } });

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
  return statsPage(data.days, data.totals, errors);
}

/** POST /feedback: Meldung eines Spielers (jede App, mit CORS). Lesen und Abhaken nur für den Betreiber. */
async function feedbackRoute(req: Request, url: URL, env: Env): Promise<Response> {
  const stub = env.FEEDBACK!.get(env.FEEDBACK!.idFromName('feedback'));
  if (url.pathname === '/feedback' && req.method === 'POST') {
    const accountOf = async (secret: string) => {
      const r = await ratingsStub(env).fetch('https://ratings/liga/konto', { method: 'POST', body: JSON.stringify({ secret }) });
      return r.ok ? ((await r.json()) as { id: string; name: string }) : null;
    };
    // Beta heißt: Der Server verlangt das Beta-Passwort. Ohne das Secret gilt die Grenze je Spieler.
    const r = await receiveFeedback(req, !!env.BETA_PASSWORD, accountOf, (x) => stub.fetch(x));
    return new Response(r.body, { status: r.status, headers: { 'content-type': 'application/json', ...postCors(req) } });
  }
  const denied = await adminGate(req, env);
  if (denied) return denied;
  if (url.pathname === '/feedback' && req.method === 'GET') return stub.fetch('https://feedback/list' + url.search);
  if (url.pathname !== '/feedback/status' || req.method !== 'POST') return new Response('Nicht erlaubt', { status: 405 });
  const form = await req.formData().catch(() => null);
  const status = String(form?.get('status') ?? '');
  await stub.fetch('https://feedback/status', { method: 'POST', body: JSON.stringify({ id: Number(form?.get('id')), status }) });
  return new Response(null, { status: 303, headers: { location: status === 'offen' ? '/feedback?zeige=erledigt' : '/feedback', 'cache-control': 'no-store' } });
}

/** Rangliste aller Server-Tische (SQLite im Durable Object). */
export class RatingsStore {
  private league: League;

  constructor(state: DurableObjectState, env: Env) {
    this.league = new League(state.storage.sql, invitePush(env.PUSH), async (account) => {
      if (!env.FEEDBACK) return;
      const r = await env.FEEDBACK.get(env.FEEDBACK.idFromName('feedback')).fetch('https://feedback/forget', { method: 'POST', body: JSON.stringify({ account }) });
      if (!r.ok) throw new Error(`Meldungen: ${r.status}`);
    });
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === 'POST' && url.pathname === '/game') {
      await this.league.record((await req.json()) as FinishedGame);
      return new Response('ok');
    }
    const table = /^\/stammtisch\/(\w+)$/.exec(url.pathname);
    if (req.method === 'POST' && table) return Response.json(await this.league.tables.call(table[1]!, (await req.json()) as unknown[]));
    const turnier = /^\/turnier\/(\w+)$/.exec(url.pathname);
    if (req.method === 'POST' && turnier) return Response.json(await this.league.turniere.call(turnier[1]!, (await req.json()) as unknown[]));
    const m = /^\/liga\/([a-z-]+)$/.exec(url.pathname);
    if (m && req.method === 'POST') return this.league.respond(req, m[1]!);
    return new Response('Nicht gefunden', { status: 404 });
  }
}

/** Verwaiste Server-Tische (niemand verbunden) werden danach geräumt. */
const SECRET_IDLE_MS = 30 * 60_000;

/**
 * Ein Tisch (je Spielcode ein Durable Object).
 *
 * Weiterleitung (Gastgeber spielt auf seinem Gerät): Die Verbindungen nutzen die Hibernation-API. Zwischen
 * zwei Nachrichten darf das Objekt ruhen und kostet dann nichts; was es sich merken muss (Rolle und
 * Kennung je Verbindung, Schlüssel des Gastgebers), steht an den Verbindungen und im Speicher.
 *
 * Server-Tisch: Der Tisch wird laufend gespeichert, auch schon im Warteraum (`secret` im Speicher des Objekts). Startet das Objekt
 * neu, etwa nach einem Update des Servers, geht das Spiel weiter; die Apps verbinden sich von selbst neu und
 * kommen mit ihrem Kennzeichen an ihren Platz zurück.
 */
export class Room {
  private secret: SecretTable | null = null;
  private meter: RoomMeter;
  private relay: Relay<WebSocket>;

  constructor(
    private state: DurableObjectState,
    private env: Env,
  ) {
    this.meter = new RoomMeter(env.USAGE);
    const tagOf = (ws: WebSocket) => ws.deserializeAttachment() as RelayTag | null;
    this.relay = new Relay<WebSocket>({
      sockets: () =>
        [...state.getWebSockets('host'), ...state.getWebSockets('client')].flatMap((ws) => {
          const tag = tagOf(ws);
          return tag ? [{ ws, tag }] : [];
        }),
      accept: (ws, tag) => {
        state.acceptWebSocket(ws, [tag.role]);
        ws.serializeAttachment(tag);
      },
      reject: (ws, text) => {
        ws.accept();
        ws.send(JSON.stringify({ type: 'error', text }));
        ws.close(1008, 'abgelehnt');
      },
      forget: (ws) => ws.serializeAttachment(null),
      get: (k) => state.storage.get(k),
      put: (k, v) => state.storage.put(k, v),
      delete: async (k) => void (await state.storage.delete(k)),
      setAlarm: (at) => state.storage.setAlarm(at),
      now: () => Date.now(),
      // Zufällige Kennung: Auch nach einem Neustart bekommt kein Neuer die Kennung eines früheren Mitspielers.
      newId: () => crypto.randomUUID().slice(0, 8),
    });
    void state.blockConcurrencyWhile(async () => {
      const saved = await state.storage.get<{ code: string; origin: string; table: SavedSecret; stammtisch?: StammtischInfo; turnier?: TurnierTableInfo }>('secret');
      if (!saved) return;
      try {
        this.secret = this.newSecret(saved.code, saved.origin, saved.table, undefined, saved);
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

  private newSecret(code: string, origin: string, saved?: SavedSecret, game?: CardGame, fixed: { stammtisch?: StammtischInfo; turnier?: TurnierTableInfo } = {}): SecretTable {
    const { stammtisch, turnier } = fixed;
    const clock = { set: (f: () => void, ms: number) => setTimeout(() => this.guard(f), ms), clear: (id: unknown) => clearTimeout(id as number), now: () => Date.now() };
    const push = (id: string, kind: PushKind) => serverPush(this.env.PUSH, origin, id, kind, code);
    const save = (table: SavedSecret) => {
      this.state.storage.put('secret', { code, origin, table, ...(made.room.stammtisch ? { stammtisch: made.room.stammtisch.info } : {}), ...(turnier ? { turnier } : {}) }).catch((e: unknown) => logServerError(this.env.ERRORS, 'Tisch nicht gespeichert: ' + String(e), undefined, 'Server-Tisch'));
    };
    const made: SecretTable = saved ? SecretTable.restore(saved, clock, this.reportGame, push, save) : new SecretTable(clock, this.reportGame, push, save, game);
    made.onClosed = () => void (made === this.secret && this.dropSecret());
    if (stammtisch && this.env.RATINGS) makeStammtisch(made, stammtisch, remoteTables(ratingsStub(this.env)), (e) => logServerError(this.env.ERRORS, String(e), undefined, 'Stammtisch'));
    if (turnier && this.env.RATINGS) makeTurnierTable(made, code, turnier, remoteTurniere(ratingsStub(this.env)), (e) => logServerError(this.env.ERRORS, String(e), undefined, 'Turnier'));
    return made;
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
    if (role !== 'secret' && role !== 'host') await this.openFixed(url);
    if (role === 'secret' || this.secret) {
      server.accept();
      this.meter.watch(server);
      await this.acceptSecret(server, role === 'secret', account, url);
    } else if (role === 'host') {
      await this.relay.acceptHost(server, url.searchParams.get('hk') ?? '');
      this.meterRelay(1);
    } else {
      await this.relay.acceptClient(server);
      this.meterRelay(1);
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Gehört der Code zu einem Stammtisch oder Turnier, öffnet der Tisch sich von selbst. Ein verlassener Stammtisch mit beendeter Runde beginnt neu. */
  private async openFixed(url: URL) {
    if (this.secret?.room.stammtisch && this.secret.empty && (this.secret.finished || Date.now() - this.secret.lastSeen > SECRET_IDLE_MS)) await this.dropSecret();
    if (this.secret || !this.env.RATINGS || this.relay.hostSocket() || (await this.relay.hostAway())) return;
    const code = /^\/room\/([A-Z0-9]{6})$/.exec(url.pathname)?.[1] ?? '';
    const failed = (what: string) => (e: unknown) => {
      logServerError(this.env.ERRORS, String(e), undefined, what);
      return null;
    };
    const stammtisch = await remoteTables(ratingsStub(this.env)).info(code).catch(failed('Stammtisch'));
    const turnier = stammtisch ? null : await remoteTurniere(ratingsStub(this.env)).info(code).catch(failed('Turnier'));
    const info = stammtisch ?? turnier;
    // Während der Anfrage kann schon jemand anders den Tisch geöffnet haben.
    if (info && !this.secret) this.secret = this.newSecret(code, url.origin, undefined, toCardGame(info.game), { ...(stammtisch ? { stammtisch } : {}), ...(turnier ? { turnier } : {}) });
  }

  private async acceptSecret(ws: WebSocket, create: boolean, account: string | null, url: URL) {
    // Verwaiste Server-Tische (seit 30 Minuten niemand verbunden) räumen.
    if (this.secret?.empty && Date.now() - this.secret.lastSeen > SECRET_IDLE_MS) await this.dropSecret();
    if (create && (this.relay.hostSocket() || this.secret)) {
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
      this.secret = this.newSecret(code, url.origin, undefined, cardGame(url.searchParams.get('game')));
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

  // ---------- Weiterleitung (Hibernation, Logik in relay.ts) ----------

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const tag = ws.deserializeAttachment() as RelayTag | null;
    if (tag) this.relay.message(ws, tag, typeof raw === 'string' ? raw : new TextDecoder().decode(raw));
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
    this.meterRelay(0);
    await this.relay.gone(ws, tag);
  }

  async alarm() {
    await this.relay.alarm();
    if (this.secret) {
      if (this.secret.empty && Date.now() - this.secret.lastSeen >= SECRET_IDLE_MS - 1000) await this.dropSecret();
      else await this.cleanupLater();
    } else if (await this.state.storage.get('secret')) await this.state.storage.delete('secret');
  }

  /** Zähler fürs Gratis-Kontingent (ohne Wecker, damit das Objekt ruhen kann). */
  private meterRelay(conns: number) {
    if (!this.env.USAGE) return;
    const msgs = this.relay.messages;
    this.relay.messages = 0;
    if (!conns && !msgs) return;
    reportUsage(this.env.USAGE, { w: conns, d: conns + msgs / 20 }).catch(() => {});
  }
}
