import { betaFetchInit, loadBeta, normServer, withKey } from './beta';

/**
 * Fehlerberichte: Abstürze und unerwartete Fehler gehen (ohne Karten oder sonstige Spieldaten) an den
 * eigenen Server, der sie unter /errors sammelt. Gesendet wird nur, wenn ein eigener Server bekannt
 * ist: die Seite kommt von ihm, oder er ist unter „Online spielen“ eingetragen.
 */
export interface ErrorReport {
  kind: 'error' | 'promise' | 'react' | 'net';
  message: string;
  stack?: string;
  where?: string;
  page?: string;
  agent?: string;
  /** Wer gerade mit welchem Code online spielt, falls bekannt. */
  context?: string;
}

const MAX_PER_SESSION = 10;
let sent = 0;
const seen = new Set<string>();
let context = '';

/** Zusatzangabe für spätere Berichte, z. B. „Online-Tisch ABC123 (geheim)“. */
export function setErrorContext(c: string) {
  context = c.slice(0, 120);
}

export function serverBase(): string | null {
  const beta = loadBeta();
  if (beta?.server && /^https?:\/\//.test(beta.server)) return normServer(beta.server);
  try {
    const o = JSON.parse(localStorage.getItem('doppelkopf.online.v1') ?? '{}') as { serverUrl?: string };
    if (o.serverUrl && /^https?:\/\//.test(o.serverUrl)) return o.serverUrl.replace(/\/+$/, '');
  } catch {
    // ignorieren
  }
  if (typeof location !== 'undefined' && /^https?:$/.test(location.protocol) && !/^(localhost|127\.)/.test(location.hostname)) return location.origin;
  return null;
}

const clip = (s: string | undefined, n: number) => (s ? s.slice(0, n) : undefined);

const ERRORS_OFF_KEY = 'doppelkopf.errors.off';

/** Fehlerberichte senden? Standardmäßig an; der Spieler kann in den Einstellungen widersprechen. */
export function errorReportsEnabled(): boolean {
  try {
    return localStorage.getItem(ERRORS_OFF_KEY) !== '1';
  } catch {
    return true;
  }
}

export function setErrorReportsEnabled(on: boolean) {
  try {
    if (on) localStorage.removeItem(ERRORS_OFF_KEY);
    else localStorage.setItem(ERRORS_OFF_KEY, '1');
  } catch {
    // egal
  }
}

export function reportError(r: ErrorReport, send: (url: string, body: string) => void = beacon): boolean {
  if (!errorReportsEnabled()) return false;
  const key = `${r.kind}:${r.message}`;
  if (seen.has(key) || sent >= MAX_PER_SESSION) return false;
  const base = serverBase();
  if (!base) return false;
  seen.add(key);
  sent++;
  const body = JSON.stringify({
    kind: r.kind,
    message: clip(r.message, 500),
    stack: clip(r.stack, 3000),
    where: clip(r.where, 200),
    page: clip(r.page ?? (typeof location !== 'undefined' ? location.pathname + location.hash : ''), 200),
    agent: clip(r.agent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : ''), 300),
    context: clip(r.context ?? context, 120),
  });
  send(`${base}/errors`, body);
  return true;
}

function beacon(url: string, body: string) {
  try {
    void fetch(withKey(url), { method: 'POST', body, headers: { 'content-type': 'text/plain' }, keepalive: true, ...betaFetchInit() }).catch(() => {});
  } catch {
    // ignorieren
  }
}

/** Fängt alle nicht abgefangenen Fehler der Seite ab. */
export function installErrorReporting() {
  window.addEventListener('error', (e) => {
    // Ladefehler von Bildern o. Ä. haben keinen error-Wert und sind kein Absturz.
    if (!e.error && !e.message) return;
    reportError({ kind: 'error', message: e.message || String(e.error), stack: (e.error as Error | undefined)?.stack, where: e.filename ? `${e.filename}:${e.lineno}:${e.colno}` : undefined });
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason as Error | string | undefined;
    reportError({ kind: 'promise', message: r instanceof Error ? r.message : String(r), stack: r instanceof Error ? r.stack : undefined });
  });
}

/** Für Tests. */
export function resetErrorReporting() {
  sent = 0;
  seen.clear();
  context = '';
}
