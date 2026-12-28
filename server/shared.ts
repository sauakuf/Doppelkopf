/** Kleine Helfer, die mehrere Teile des Servers brauchen. */

/** Minimal-Typ für `ctx.storage.sql` der Durable Objects (und den Adapter im Testserver). */
export interface SqlLike {
  exec(query: string, ...bindings: unknown[]): { toArray(): Record<string, unknown>[] };
}

/** Fehler mit Meldung für den Spieler und HTTP-Status (Anfragen unter /liga/). */
export class LeagueError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Name einheitlich: einfache Leerzeichen, und „ö“ ist immer ein Zeichen (manche Geräte schicken „o“ mit eigenem Umlautzeichen). */
export const tidyName = (raw: unknown): string =>
  String(raw ?? '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim();

/** So steht ein Kontoname zum Suchen in `accounts.name_lc`. */
export const nameKey = (raw: unknown): string => tidyName(raw).toLowerCase();

/** Zeichen für Codes und Nummern, ohne leicht verwechselbare. */
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function randomCode(n: number): string {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return [...b].map((x) => ABC[x % ABC.length]).join('');
}

/** Code aus einem SHA-256-Wert (Hex): derselbe Wert ergibt immer denselben Code. */
export const codeFrom = (hex: string, n: number): string => Array.from({ length: n }, (_, i) => ABC[parseInt(hex.slice(i * 3, i * 3 + 3), 16) % ABC.length]).join('');

/** Die Apps kommen von einem anderen Ursprung: Jeder darf die Antwort lesen. */
export const CORS = { 'access-control-allow-origin': '*' };

/** Antwort auf die Vorabanfrage (OPTIONS) vor einem POST mit JSON. */
export const preflight = () => new Response(null, { headers: { ...CORS, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type' } });

/** Text für HTML. */
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Datum und Uhrzeit in deutscher Zeit. */
export const shortTime = (iso: string) => new Date(iso).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' });

/** Eigene Seite des Servers im Aussehen der App (Übersichten für den Betreiber, Datenschutz, Kontolöschung). */
export function adminPage(title: string, width: number, css: string, body: string): Response {
  const html = `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Doppelkopf · ${title}</title>
<link rel="stylesheet" href="/fonts/fonts.css"><style>
body{margin:0;background:#f1eadb;color:#2a2318;font:16px/1.45 'Alegreya Sans',system-ui,sans-serif;padding:20px}
main{max-width:${width}px;margin:0 auto}h1{font:700 30px/1.1 'Alegreya SC',Georgia,serif;color:#8a6420;margin:0 0 4px}
${css}
</style></head><body><main>${body}</main></body></html>`;
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
