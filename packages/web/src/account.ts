import { betaFetchInit, normServer, withKey } from './beta';
import { readJson, writeJson } from './storage';

/**
 * Spielerkonto auf dem eigenen Server (ohne Passwort): Name und geheimer Anmeldecode, gespeichert auf
 * diesem Gerät. Auf einem anderen Gerät meldet man sich mit dem Code oder dem Anmeldelink an.
 */
export interface Account {
  server: string;
  id: string;
  name: string;
  secret: string;
}

const KEY = 'doppelkopf.account.v1';

export function loadAccount(server?: string): Account | null {
  const a = readJson<Account>(KEY);
  if (typeof a?.secret !== 'string' || typeof a.id !== 'string' || typeof a.server !== 'string') return null;
  return server === undefined || normServer(server) === normServer(a.server) ? a : null;
}

const listeners = new Set<(now: Account | null, before: Account | null) => void>();
/** Bei jeder An- und Abmeldung auf diesem Gerät. */
export const onAccountChange = (f: (now: Account | null, before: Account | null) => void): void => void listeners.add(f);

export function saveAccount(a: Account | null): void {
  const before = loadAccount();
  writeJson(KEY, a && { ...a, server: normServer(a.server) });
  listeners.forEach((f) => f(loadAccount(), before));
}

/** Anfrage an /liga/<op> des Servers. Wirft mit der Meldung des Servers; `status` fehlt am Fehler, wenn er nicht zu erreichen war. */
export async function liga<T>(server: string, op: string, body: Record<string, unknown> = {}, signal?: AbortSignal): Promise<T> {
  let r: Response;
  try {
    r = await fetch(withKey(`${normServer(server)}/liga/${op}`), {
      ...betaFetchInit(),
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new Error('Keine Verbindung zum Server.');
  }
  const j = (await r.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!r.ok || !j) throw Object.assign(new Error(j?.error ?? (r.status === 401 ? 'Der Server möchte das Beta-Passwort.' : r.status === 429 ? 'Zu viele Anfragen, bitte kurz warten.' : 'Der Server kennt noch keine Konten.')), { status: r.status });
  return j;
}

/** Link, der auf einem anderen Gerät anmeldet. */
export const loginLink = (a: Account) => `${normServer(a.server)}/?konto=${encodeURIComponent(a.secret)}`;

/** Mit Anmeldecode anmelden: prüft beim Server und speichert das Konto. */
export async function login(server: string, secret: string): Promise<Account> {
  const me = await liga<{ id: string; name: string }>(server, 'konto', { secret });
  const a = { server: normServer(server), id: me.id, name: me.name, secret: secret.trim().toUpperCase() };
  saveAccount(a);
  return a;
}

/** Konto auf dem Server endgültig löschen und hier abmelden. Was nur auf dem Gerät liegt, bleibt. */
export async function deleteAccount(a: Account): Promise<void> {
  await liga(a.server, 'konto-loeschen', { secret: a.secret });
  if (loadAccount()?.id === a.id) saveAccount(null);
}

/**
 * Öffnet jemand die App über einen Anmeldelink (…/?konto=CODE), wird das Konto für diesen Server
 * übernommen und der Code aus der Adresse entfernt.
 */
export async function consumeLoginLink(): Promise<Account | null> {
  const url = new URL(location.href);
  const code = url.searchParams.get('konto');
  if (!code) return null;
  url.searchParams.delete('konto');
  history.replaceState(null, '', url.toString());
  try {
    return await login(url.origin, code);
  } catch {
    return null;
  }
}
