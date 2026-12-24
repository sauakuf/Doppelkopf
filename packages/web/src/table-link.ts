/** Link zu einem Online-Tisch (…/?tisch=CODE): öffnet die App und setzt einen gleich an den Tisch, ohne Code einzugeben. */
import { isNativeApp, loadBeta, normServer } from './beta';
import type { NetConfig, Way } from './net/transport';

export interface TableLink {
  code: string;
  way: Way;
  /** Server des Tisches, wenn es nicht der ist, der diese Seite ausliefert (Einladung in der Android-/iOS-App). */
  server?: string;
}

/**
 * Adresse der Web-App für den Link. Über den eigenen Server ist es dessen Adresse, denn er liefert die App mit aus.
 * Bei „direkt“ die offene Seite, in der Android-/iOS-App (eigener Ursprung) der Server, mit dem sie freigeschaltet ist.
 */
function appUrl(cfg: NetConfig): string | null {
  const base = cfg.way === 'server' ? cfg.serverUrl.trim().replace(/^ws/, 'http') : isNativeApp() ? (loadBeta()?.server ?? '') : typeof window !== 'undefined' && window.self === window.top ? location.origin + location.pathname : '';
  return /^https?:\/\//.test(base) ? `${normServer(base)}/` : null;
}

/** Link zum Tisch, oder null, wenn die App unter keiner Webadresse läuft (dann bleibt der Code). */
export function tableLink(code: string, cfg: NetConfig): string | null {
  const url = appUrl(cfg);
  return url && `${url}?tisch=${code}${cfg.way === 'p2p' ? '&weg=direkt' : ''}`;
}

/** Link zu einem Turnier (…/?turnier=CODE), oder null, wenn die App unter keiner Webadresse läuft. */
export function turnierLink(id: string, cfg: NetConfig): string | null {
  const url = appUrl(cfg);
  return url && `${url}?turnier=${id}`;
}

/** Turnier aus der Adresse oder aus eingefügtem Text. */
export const parseTurnierLink = (text: string): string | null => /[?&]turnier=([A-Za-z0-9]{6})(?![A-Za-z0-9])/.exec(text)?.[1]?.toUpperCase() ?? null;

/** Tisch aus der Adresse oder aus eingefügtem Text (etwa der ganzen Einladung) lesen. */
export function parseTableLink(text: string): TableLink | null {
  const m = /[?&]tisch=([A-Za-z0-9]{6})(?![A-Za-z0-9])(\S*)/.exec(text);
  return m && { code: m[1]!.toUpperCase(), way: /&weg=direkt\b/.test(m[2]!) ? 'p2p' : 'server' };
}

/** Den Tisch aus der Adresse nehmen, sobald man ihn verlassen hat. Bis dahin bleibt er stehen: Neu laden führt zurück an den Tisch. */
export function clearTableLink(): void {
  if (!parseTableLink(location.search) && !parseTurnierLink(location.search)) return;
  const url = new URL(location.href);
  for (const k of ['tisch', 'weg', 'turnier']) url.searchParams.delete(k);
  history.replaceState(null, '', url.toString());
}
