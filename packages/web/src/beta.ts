import { Capacitor } from '@capacitor/core';

/**
 * Beta-Passwort für die Apps. Im Browser hält der Server ein Cookie, die Android-/iOS-App kommt aber von
 * ihrem eigenen Ursprung und schickt deshalb einen Prüfwert des Passworts als `?k=` mit (Worker: `betaGate`).
 * Das Passwort selbst steht so in keiner Adresse und keinem Server-Protokoll. Ältere Speicherstände mit
 * Klartext (`?key=`) stellt `upgradeBeta` beim Start um.
 */
const KEY = 'doppelkopf.beta.v1';

export interface BetaAccess {
  server: string;
  key: string;
  /** key ist der Prüfwert (`betaToken`), nicht das Passwort. */
  hashed?: boolean;
}

/** Prüfwert des Passworts, wie ihn der Server als Cookie setzt (SHA-256, hex). null ohne Web Crypto. */
export async function betaToken(pw: string): Promise<string | null> {
  try {
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('doppelkopf-beta:' + pw));
    return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

/** Gespeichertes Klartext-Passwort durch den Prüfwert ersetzen (einmal beim Start). */
export async function upgradeBeta(): Promise<void> {
  const a = loadBeta();
  if (!a || a.hashed || !a.key) return;
  const t = await betaToken(a.key);
  if (t) saveBeta({ server: a.server, key: t, hashed: true });
}

/** Vorschlag für die Serveradresse in der App (beim Bauen über VITE_SERVER_URL). */
export const DEFAULT_SERVER: string = (import.meta.env.VITE_SERVER_URL as string | undefined) || 'https://doppelkopf.dokotisch.workers.dev';

export const isNativeApp = (): boolean => {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
};

export function loadBeta(): BetaAccess | null {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<BetaAccess> | null;
    if (!r || typeof r.server !== 'string' || typeof r.key !== 'string') return null;
    return r.hashed ? { server: r.server, key: r.key, hashed: true } : { server: r.server, key: r.key };
  } catch {
    return null;
  }
}

export function saveBeta(a: BetaAccess | null): void {
  try {
    if (a) localStorage.setItem(KEY, JSON.stringify(a));
    else localStorage.removeItem(KEY);
  } catch {
    // egal
  }
}

export const normServer = (u: string) => u.trim().replace(/\/+$/, '');

/** Hängt den gespeicherten Zugang an eine Server-Adresse (http/https/ws/wss), wenn es einen gibt. */
export function withKey(url: string, access: BetaAccess | null = loadBeta()): string {
  if (!access?.key) return url;
  return `${url}${url.includes('?') ? '&' : '?'}${access.hashed ? 'k' : 'key'}=${encodeURIComponent(access.key)}`;
}

/** fetch-Optionen: mit Passwort in der Adresse ohne Cookie (sonst lässt der Browser `*`-CORS nicht zu). */
export const betaFetchInit = (): RequestInit => (loadBeta()?.key ? { credentials: 'omit' } : { credentials: 'include' });

export type CheckResult = 'ok' | 'wrong' | 'unreachable';

/** Prüft Adresse und Passwort am Server (`/server-info`). `hashed`: key ist schon der Prüfwert. */
export async function checkBeta(server: string, key: string, fetcher: typeof fetch = fetch, hashed = false): Promise<CheckResult> {
  const base = normServer(server);
  if (!/^https?:\/\//.test(base)) return 'unreachable';
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetcher(withKey(`${base}/server-info`, { server: base, key, hashed }), { signal: ctrl.signal, credentials: 'omit', cache: 'no-store' });
    if (r.status === 401) return 'wrong';
    if (!r.ok) return 'unreachable';
    const j = (await r.json().catch(() => null)) as { doppelkopf?: number } | null;
    return j?.doppelkopf ? 'ok' : 'unreachable';
  } catch {
    return 'unreachable';
  } finally {
    clearTimeout(t);
  }
}
