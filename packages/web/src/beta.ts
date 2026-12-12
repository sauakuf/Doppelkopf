import { Capacitor } from '@capacitor/core';

/**
 * Beta-Passwort für die Apps. Im Browser hält der Server ein Cookie, die Android-/iOS-App kommt aber von
 * ihrem eigenen Ursprung und schickt das Passwort deshalb als `?key=` mit (Worker: `betaGate`).
 */
const KEY = 'doppelkopf.beta.v1';

export interface BetaAccess {
  server: string;
  key: string;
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
    return r && typeof r.server === 'string' && typeof r.key === 'string' ? { server: r.server, key: r.key } : null;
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

/** Hängt das gespeicherte Passwort an eine Server-Adresse (http/https/ws/wss), wenn es eines gibt. */
export function withKey(url: string, access: BetaAccess | null = loadBeta()): string {
  if (!access?.key) return url;
  return `${url}${url.includes('?') ? '&' : '?'}key=${encodeURIComponent(access.key)}`;
}

/** fetch-Optionen: mit Passwort in der Adresse ohne Cookie (sonst lässt der Browser `*`-CORS nicht zu). */
export const betaFetchInit = (): RequestInit => (loadBeta()?.key ? { credentials: 'omit' } : { credentials: 'include' });

export type CheckResult = 'ok' | 'wrong' | 'unreachable';

/** Prüft Adresse und Passwort am Server (`/server-info`). */
export async function checkBeta(server: string, key: string, fetcher: typeof fetch = fetch): Promise<CheckResult> {
  const base = normServer(server);
  if (!/^https?:\/\//.test(base)) return 'unreachable';
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetcher(withKey(`${base}/server-info`, { server: base, key }), { signal: ctrl.signal, credentials: 'omit', cache: 'no-store' });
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
