/**
 * Fehlermeldungen und Wünsche der Spieler: ein Durable Object (SQLite).
 * POST /feedback nimmt eine Meldung an (`FeedbackInput` in packages/web/src/feedback.ts), GET /feedback zeigt alle
 * als Seite (nur für den Betreiber, siehe `adminGate` in worker.ts; ?format=json als JSON), POST /feedback/status
 * hakt eine Meldung ab, öffnet sie wieder oder löscht sie.
 *
 * Grenze je Spieler, Meldungen und Wünsche zusammen: in der Beta (Secret BETA_PASSWORD gesetzt) keine, danach 5 am Tag
 * und 15 in der Woche. Gezählt wird nach Gerät und Spielerkonto; was in der Beta kam, zählt später nicht mit.
 */
import { dailyDay } from '../packages/web/src/daily';
import { FEEDBACK_MAX, FEEDBACK_MIN, FEEDBACK_PER_DAY, FEEDBACK_PER_WEEK, type FeedbackAnswer, type FeedbackInput } from '../packages/web/src/feedback';
import { isoWeek } from '../packages/web/src/iso-week';
import { LeagueError, type SqlLike, adminPage, esc, shortTime } from './shared';

/** Darüber fallen die ältesten heraus. */
const KEEP = 5000;
/** So lang darf eine Anfrage höchstens sein (Text und Spielcode). */
export const FEEDBACK_BODY_MAX = 30_000;
const GAME_MAX = 16_000;

export interface FeedbackAccount {
  id: string;
  name: string;
}

export interface StoredFeedback {
  id: number;
  at: string;
  kind: string;
  text: string;
  name: string;
  account: string;
  place: string;
  agent: string;
  screen: string;
  game: string;
  done: number;
}

const str = (x: unknown, n: number) => (typeof x === 'string' ? x.trim().slice(0, n) : '');

export class FeedbackStore {
  constructor(private sql: SqlLike) {
    sql.exec(`CREATE TABLE IF NOT EXISTS feedback (id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT UNIQUE, at TEXT, day TEXT, week TEXT, beta INTEGER, device TEXT, account TEXT, kind TEXT, text TEXT, name TEXT, place TEXT, agent TEXT, screen TEXT, game TEXT, done INTEGER DEFAULT 0)`);
  }

  /** Neue Meldung. `account`: vom Server geprüftes Spielerkonto. Wirft `LeagueError` mit Meldung für den Spieler. */
  add(raw: unknown, account: FeedbackAccount | null, beta: boolean, now = Date.now()): FeedbackAnswer {
    const b = (raw ?? {}) as Partial<Record<keyof FeedbackInput, unknown>>;
    const [ref, device, text] = [str(b.ref, 40), str(b.device, 40), str(b.text, FEEDBACK_MAX)];
    if (ref.length < 16 || device.length < 16 || (b.kind !== 'fehler' && b.kind !== 'wunsch')) throw new LeagueError(400, 'Die Meldung ist unvollständig.');
    if (text.length < FEEDBACK_MIN) throw new LeagueError(400, 'Bitte beschreibe es in ein paar Worten.');
    const day = dailyDay(now);
    const week = isoWeek(day);
    const who = account?.id ?? '';
    const count = (col: 'day' | 'week', value: string) =>
      Number(this.sql.exec(`SELECT COUNT(*) AS n FROM feedback WHERE beta = 0 AND ${col} = ? AND (device = ? OR (account <> '' AND account = ?))`, value, device, who).toArray()[0]!.n);
    const left = () => (beta ? null : Math.max(0, Math.min(FEEDBACK_PER_DAY - count('day', day), FEEDBACK_PER_WEEK - count('week', week))));
    // Schon angekommen, nur die Antwort ging verloren.
    if (this.sql.exec(`SELECT id FROM feedback WHERE ref = ?`, ref).toArray().length) return { left: left() };
    if (!beta) {
      if (count('week', week) >= FEEDBACK_PER_WEEK) throw new LeagueError(429, `Diese Woche hast du schon ${FEEDBACK_PER_WEEK} Meldungen geschickt. Ab Montag geht es weiter.`);
      if (count('day', day) >= FEEDBACK_PER_DAY) throw new LeagueError(429, `Heute hast du schon ${FEEDBACK_PER_DAY} Meldungen geschickt. Morgen geht es weiter.`);
    }
    // Ein abgeschnittener Spielcode wäre nutzlos, dann lieber keiner.
    const game = typeof b.game === 'string' && b.game.length <= GAME_MAX ? b.game : '';
    this.sql.exec(
      `INSERT INTO feedback (ref, at, day, week, beta, device, account, kind, text, name, place, agent, screen, game) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ref, new Date(now).toISOString(), day, week, beta ? 1 : 0, device, who, b.kind, text, account?.name ?? str(b.name, 20), str(b.place, 200), str(b.agent, 300), str(b.screen, 20), game,
    );
    this.sql.exec(`DELETE FROM feedback WHERE id <= (SELECT MAX(id) FROM feedback) - ?`, KEEP);
    return { left: left() };
  }

  list(done: boolean): StoredFeedback[] {
    return this.sql.exec(`SELECT id, at, kind, text, name, account, place, agent, screen, game, done FROM feedback WHERE done = ? ORDER BY id DESC LIMIT 300`, done ? 1 : 0).toArray() as unknown as StoredFeedback[];
  }

  counts(): { open: number; done: number } {
    const r = this.sql.exec(`SELECT COUNT(*) AS n, COALESCE(SUM(done), 0) AS d FROM feedback`).toArray()[0]!;
    return { open: Number(r.n) - Number(r.d), done: Number(r.d) };
  }

  /** Konto gelöscht: Der Text bleibt, alles, was zur Person führt (auch das beigelegte Spiel mit Namen), geht weg. */
  forget(account: string): void {
    if (account) this.sql.exec(`UPDATE feedback SET account = '', name = '', device = '', game = '' WHERE account = ?`, account);
  }

  setStatus(id: number, status: string): void {
    if (status === 'loeschen') this.sql.exec(`DELETE FROM feedback WHERE id = ?`, id);
    else if (status === 'erledigt' || status === 'offen') this.sql.exec(`UPDATE feedback SET done = ? WHERE id = ?`, status === 'erledigt' ? 1 : 0, id);
  }

  /** Anfragen des Workers (und des Testservers): /add, /status und die Übersicht. Zugang und Konto sind da schon geprüft. */
  async respond(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === 'POST' && url.pathname === '/add') {
      const m = (await req.json()) as { input: unknown; account: FeedbackAccount | null; beta: boolean };
      try {
        return Response.json(this.add(m.input, m.account, m.beta));
      } catch (e) {
        if (e instanceof LeagueError) return Response.json({ error: e.message }, { status: e.status });
        throw e;
      }
    }
    if (req.method === 'POST' && url.pathname === '/status') {
      const m = (await req.json()) as { id: number; status: string };
      this.setStatus(m.id, m.status);
      return new Response('ok');
    }
    if (req.method === 'POST' && url.pathname === '/forget') {
      this.forget(((await req.json()) as { account: string }).account);
      return new Response('ok');
    }
    const done = url.searchParams.get('zeige') === 'erledigt';
    const rows = this.list(done);
    if (url.searchParams.get('format') === 'json') return Response.json(rows, { headers: { 'cache-control': 'no-store' } });
    return feedbackPage(rows, done, this.counts());
  }
}

/** Durable Object. */
export class Feedback {
  private store: FeedbackStore;

  constructor(state: DurableObjectState) {
    this.store = new FeedbackStore(state.storage.sql as unknown as SqlLike);
  }

  fetch(req: Request): Promise<Response> {
    return this.store.respond(req);
  }
}

/** Eingang vom Spieler: Größe und JSON prüfen, Spielerkonto über `accountOf` auflösen, an den Speicher weitergeben. */
export async function receiveFeedback(req: Request, beta: boolean, accountOf: (secret: string) => Promise<FeedbackAccount | null>, store: (r: Request) => Promise<Response>): Promise<Response> {
  const raw = await req.text();
  if (raw.length > FEEDBACK_BODY_MAX) return Response.json({ error: 'Die Meldung ist zu lang.' }, { status: 413 });
  let input: Partial<FeedbackInput> | null = null;
  try {
    input = JSON.parse(raw) as Partial<FeedbackInput> | null;
  } catch {
    // unten als unvollständig abgelehnt
  }
  const account = typeof input?.konto === 'string' && input.konto ? await accountOf(input.konto).catch(() => null) : null;
  return store(new Request('https://feedback/add', { method: 'POST', body: JSON.stringify({ input, account, beta }) }));
}

const KIND: Record<string, string> = { fehler: 'Fehler', wunsch: 'Wunsch' };

function feedbackPage(rows: StoredFeedback[], done: boolean, n: { open: number; done: number }): Response {
  const button = (r: StoredFeedback, status: string, label: string, extra = '') =>
    `<form method="post" action="/feedback/status"${extra}><input type="hidden" name="id" value="${r.id}"><input type="hidden" name="status" value="${status}"><button>${label}</button></form>`;
  const items = rows
    .map(
      (r) => `<article class="${esc(r.kind)}"><header><b>${esc(KIND[r.kind] ?? r.kind)}</b> · ${esc(shortTime(r.at))}${r.name ? ` · ${esc(r.name)}${r.account ? ' (Konto)' : ''}` : ''}${r.place ? ` · ${esc(r.place)}` : ''}</header>
<p class="msg">${esc(r.text)}</p>
${r.game ? `<details><summary>Spielcode (zum Nachspielen: Zahnrad → „Spiel teilen oder einfügen“)</summary><pre>${esc(r.game)}</pre></details>` : ''}
<p class="dev">${esc([r.agent, r.screen].filter(Boolean).join(' · '))}</p>
<div class="acts">${done ? button(r, 'offen', 'Wieder öffnen') : button(r, 'erledigt', 'Erledigt')}${button(r, 'loeschen', 'Löschen', ` onsubmit="return confirm('Diese Meldung endgültig löschen?')"`)}</div></article>`,
    )
    .join('\n');
  const css = `a{color:#1d5537;font-weight:700}nav{display:flex;gap:16px;flex-wrap:wrap;margin:6px 0 14px}
article{background:#f6efdf;border-radius:12px;border-left:5px solid #1d5537;padding:12px 14px;margin:10px 0;box-shadow:0 2px 8px rgba(60,45,20,.12)}article.fehler{border-color:#a5321f}
header,.dev{color:#6a5f48;font-size:14px}.dev{margin:8px 0;word-break:break-word}.msg{margin:6px 0;white-space:pre-wrap;word-break:break-word}
pre{white-space:pre-wrap;word-break:break-all;font-size:12px;background:#fff;padding:8px;border-radius:8px}
.acts{display:flex;gap:8px}button{font:inherit;padding:6px 12px;border-radius:8px;border:1px solid rgba(34,29,20,.3);background:#fff;color:#221d14;cursor:pointer}`;
  return adminPage('Meldungen und Wünsche', 860, css, `<h1>Meldungen und Wünsche</h1>
<nav><a href="/stats">Nutzung</a><a href="/errors">Fehlerberichte</a></nav>
<nav>${done ? `<a href="/feedback">Offen (${n.open})</a><b>Erledigt (${n.done})</b>` : `<b>Offen (${n.open})</b><a href="/feedback?zeige=erledigt">Erledigt (${n.done})</a>`}</nav>
${items || `<p>${done ? 'Noch nichts abgehakt.' : 'Nichts offen.'}</p>`}`);
}
