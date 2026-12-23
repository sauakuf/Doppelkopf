/**
 * Fehlerberichte der Mitspieler und des Servers: ein Durable Object (SQLite), höchstens 500 Einträge.
 * POST /errors nimmt einen Bericht an (JSON, siehe packages/web/src/error-report.ts),
 * GET /errors zeigt die letzten Berichte als Seite (nur für den Betreiber, siehe `adminGate` in worker.ts), ?format=json als JSON.
 */
import { adminPage, esc, shortTime } from './shared';

const KEEP = 500;

export interface StoredError {
  id: number;
  at: string;
  kind: string;
  message: string;
  stack: string;
  where: string;
  page: string;
  agent: string;
  context: string;
  count: number;
}

const str = (x: unknown, n: number) => (typeof x === 'string' ? x.slice(0, n) : '');

export class ErrorLog {
  private sql: SqlStorage;

  constructor(state: DurableObjectState) {
    this.sql = state.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS errors (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, kind TEXT, message TEXT, stack TEXT, at_where TEXT, page TEXT, agent TEXT, context TEXT, count INTEGER DEFAULT 1)`);
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === 'POST') {
      const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const e = { kind: str(b.kind, 20) || 'error', message: str(b.message, 500), stack: str(b.stack, 3000), where: str(b.where, 200), page: str(b.page, 200), agent: str(b.agent, 300), context: str(b.context, 120) };
      if (!e.message) return new Response('leer', { status: 400 });
      // Derselbe Fehler am selben Tag zählt nur hoch.
      const day = new Date().toISOString().slice(0, 10);
      const same = this.sql.exec<{ id: number }>(`SELECT id FROM errors WHERE message = ? AND kind = ? AND substr(at, 1, 10) = ? LIMIT 1`, e.message, e.kind, day).toArray()[0];
      if (same) this.sql.exec(`UPDATE errors SET count = count + 1, at = ?, context = ? WHERE id = ?`, new Date().toISOString(), e.context, same.id);
      else {
        this.sql.exec(`INSERT INTO errors (at, kind, message, stack, at_where, page, agent, context) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, new Date().toISOString(), e.kind, e.message, e.stack, e.where, e.page, e.agent, e.context);
        this.sql.exec(`DELETE FROM errors WHERE id <= (SELECT MAX(id) FROM errors) - ?`, KEEP);
      }
      return new Response('ok');
    }
    const rows = this.sql
      .exec(`SELECT id, at, kind, message, stack, at_where AS "where", page, agent, context, count FROM errors ORDER BY at DESC LIMIT 200`)
      .toArray() as unknown as StoredError[];
    if (url.searchParams.get('format') === 'json') return Response.json(rows, { headers: { 'cache-control': 'no-store' } });
    return errorsPage(rows);
  }
}

const KIND: Record<string, string> = { error: 'Fehler', promise: 'Fehler (async)', react: 'Absturz der Oberfläche', net: 'Verbindung', server: 'Server' };

function errorsPage(rows: StoredError[]): Response {
  const items = rows.length
    ? rows
        .map(
          (r) => `<article><header><b>${esc(KIND[r.kind] ?? r.kind)}</b> · ${esc(shortTime(r.at))}${r.count > 1 ? ` · ${r.count}×` : ''}${r.context ? ` · ${esc(r.context)}` : ''}</header>
<p class="msg">${esc(r.message)}</p>
<details><summary>Details</summary><pre>${esc([r.where && `Stelle: ${r.where}`, r.page && `Seite: ${r.page}`, r.agent && `Gerät: ${r.agent}`, r.stack].filter(Boolean).join('\n'))}</pre></details></article>`,
        )
        .join('\n')
    : '<p>Keine Fehler gemeldet. Gut so.</p>';
  const css = `article{background:#f6efdf;border-radius:12px;padding:12px 14px;margin:10px 0;box-shadow:0 2px 8px rgba(60,45,20,.12)}
header{color:#6a5f48;font-size:14px}.msg{margin:6px 0;font-weight:600;word-break:break-word}pre{white-space:pre-wrap;word-break:break-word;font-size:12px;background:#fff;padding:8px;border-radius:8px}`;
  return adminPage('Fehlerberichte', 860, css, `<h1>Fehlerberichte</h1><p><a href="/stats" style="color:#1d5537;font-weight:700">Zur Nutzungsübersicht</a> · <a href="/feedback" style="color:#1d5537;font-weight:700">Meldungen und Wünsche</a></p><p>Die letzten ${rows.length} Meldungen (gleiche Fehler am selben Tag zusammengefasst, Zeiten deutscher Zeit).</p>${items}`);
}

/** Bericht an das Fehlerprotokoll (vom Server selbst). */
export function logServerError(ns: DurableObjectNamespace | undefined, message: string, stack?: string, context?: string) {
  if (!ns) return;
  ns.get(ns.idFromName('errors'))
    .fetch('https://errors/add', { method: 'POST', body: JSON.stringify({ kind: 'server', message, stack, context }) })
    .catch(() => {});
}
