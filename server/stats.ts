/**
 * Einfache Nutzungsstatistik ohne personenbezogene Daten (Durable Object `Stats`, SQLite).
 *
 * Gespeichert werden nur Tageszähler (Tag in UTC, Schlüssel, Anzahl), keine Geräte-Kennungen, keine
 * IP-Adressen, keine Namen. „Aktive Geräte“ zählt der Server, weil jedes Gerät selbst merkt, ob es sich
 * heute (diese Woche, diesen Monat) schon gemeldet hat, und das nur beim ersten Mal mitschickt.
 *
 * POST /stats nimmt ein Ereignis an (siehe packages/web/src/usage-stats.ts):
 *   {e:'start', p:'web'|'pwa'|'android'|'ios', d?:1, w?:1, m?:1, n?:1}
 *   {e:'game', mode:'computer'|'gastgeber'|'mitspieler'|'server'|'tutorial', c:'normal'|'solo'|…}
 *   {e:'runde', mode} (eine ganze Spielrunde zu Ende)
 * Der Server-Tisch meldet seine beendeten Spielrunden selbst (`server-runde`).
 * GET /stats zeigt die Übersicht (hinter dem Beta-Passwort), ?format=json liefert die Rohzahlen.
 */
import type { SqlLike } from './league';

/** So lange bleiben Tageszähler liegen. */
const KEEP_DAYS = 400;

export const PLATFORMS = ['web', 'pwa', 'android', 'ios'] as const;
export const MODES = ['computer', 'gastgeber', 'mitspieler', 'server', 'tutorial'] as const;
export const CONTRACTS = ['normal', 'hochzeit', 'stille-hochzeit', 'armut', 'solo', 'geschmissen'] as const;

const has = <T extends string>(list: readonly T[], x: unknown): x is T => typeof x === 'string' && (list as readonly string[]).includes(x);

/** Welche Zähler ein Ereignis erhöht. Unbekanntes wird verworfen (nur feste Schlüssel, kein freier Text). */
export function counterKeys(ev: unknown): string[] {
  if (!ev || typeof ev !== 'object') return [];
  const b = ev as Record<string, unknown>;
  if (b.e === 'start') {
    const p = has(PLATFORMS, b.p) ? b.p : 'web';
    const keys = ['start', `start:${p}`];
    if (b.d === 1) keys.push('aktiv:tag', `aktiv:tag:${p}`);
    if (b.w === 1) keys.push('aktiv:woche');
    if (b.m === 1) keys.push('aktiv:monat');
    if (b.n === 1) keys.push('neu', `neu:${p}`);
    return keys;
  }
  if (b.e === 'game' && has(MODES, b.mode)) {
    const keys = ['spiel', `spiel:${b.mode}`];
    if (has(CONTRACTS, b.c)) keys.push(`vertrag:${b.c}`);
    return keys;
  }
  if (b.e === 'runde' && has(MODES, b.mode)) return ['runde', `runde:${b.mode}`];
  if (b.e === 'server-runde') return ['server-runde'];
  return [];
}

export interface StatsDay {
  day: string;
  counts: Record<string, number>;
}

const dayOf = (d: Date) => d.toISOString().slice(0, 10);

export class StatsStore {
  constructor(private sql: SqlLike) {
    sql.exec(`CREATE TABLE IF NOT EXISTS counts (day TEXT NOT NULL, key TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, key))`);
  }

  add(ev: unknown, now = new Date()): number {
    const keys = counterKeys(ev);
    const day = dayOf(now);
    for (const k of keys) this.sql.exec(`INSERT INTO counts (day, key, n) VALUES (?, ?, 1) ON CONFLICT (day, key) DO UPDATE SET n = n + 1`, day, k);
    if (keys.length) this.sql.exec(`DELETE FROM counts WHERE day < ?`, dayOf(new Date(now.getTime() - KEEP_DAYS * 86_400_000)));
    return keys.length;
  }

  /** Die letzten `days` Tage (neuester zuerst), auch Tage ohne Zähler. */
  days(days = 60, now = new Date()): StatsDay[] {
    const from = dayOf(new Date(now.getTime() - (days - 1) * 86_400_000));
    const rows = this.sql.exec(`SELECT day, key, n FROM counts WHERE day >= ? ORDER BY day DESC`, from).toArray() as { day: string; key: string; n: number }[];
    const out: StatsDay[] = [];
    for (let i = 0; i < days; i++) out.push({ day: dayOf(new Date(now.getTime() - i * 86_400_000)), counts: {} });
    const byDay = new Map(out.map((d) => [d.day, d]));
    for (const r of rows) {
      const d = byDay.get(r.day);
      if (d) d.counts[r.key] = Number(r.n);
    }
    return out;
  }

  /** Summen seit Beginn der Aufzeichnung. */
  totals(): Record<string, number> {
    const rows = this.sql.exec(`SELECT key, SUM(n) AS n FROM counts GROUP BY key`).toArray() as { key: string; n: number }[];
    return Object.fromEntries(rows.map((r) => [r.key, Number(r.n)]));
  }
}

/** Nur was hier gebraucht wird (die Worker-Typen sind in den Tests nicht geladen). */
interface StubNamespace {
  idFromName(name: string): unknown;
  get(id: never): { fetch(url: string, init?: RequestInit): Promise<Response> };
}

export class Stats {
  private store: StatsStore;

  constructor(state: { storage: { sql: unknown } }) {
    this.store = new StatsStore(state.storage.sql as SqlLike);
  }

  async fetch(req: Request): Promise<Response> {
    if (req.method === 'POST') {
      const n = this.store.add(await req.json().catch(() => null));
      return new Response(n ? 'ok' : 'unbekannt', { status: n ? 200 : 400 });
    }
    return Response.json({ days: this.store.days(60), totals: this.store.totals() }, { headers: { 'cache-control': 'no-store' } });
  }
}

/** Ereignis an die Statistik (vom Server selbst). */
export function logStat(ns: StubNamespace | undefined, ev: Record<string, unknown>) {
  if (!ns) return;
  ns.get(ns.idFromName('stats') as never)
    .fetch('https://stats/add', { method: 'POST', body: JSON.stringify(ev) })
    .catch(() => {});
}

// ---------- Übersichtsseite ----------

export interface ErrorSummary {
  at: string;
  kind: string;
  message: string;
  count: number;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const fmt = (n: number) => n.toLocaleString('de-DE');
const sum = (days: StatsDay[], key: string) => days.reduce((a, d) => a + (d.counts[key] ?? 0), 0);

const PLATFORM_LABEL: Record<string, string> = { web: 'Browser', pwa: 'Installierte Web-App', android: 'Android-App', ios: 'iOS-App' };
const MODE_LABEL: Record<string, string> = { computer: 'Gegen Computer', gastgeber: 'Online als Gastgeber', mitspieler: 'Online als Mitspieler', server: 'Online am Server-Tisch', tutorial: 'Tutorial und Übungen' };
const CONTRACT_LABEL: Record<string, string> = { normal: 'Normalspiel', hochzeit: 'Hochzeit', 'stille-hochzeit': 'Stille Hochzeit', armut: 'Armut', solo: 'Solo', geschmissen: 'Geschmissen' };

/** Säulen je Tag (ältester links), als kleines SVG ohne Bibliothek. */
function bars(days: StatsDay[], key: string, label: string): string {
  const list = [...days].reverse();
  const max = Math.max(1, ...list.map((d) => d.counts[key] ?? 0));
  const w = 12;
  const h = 90;
  const cols = list
    .map((d, i) => {
      const n = d.counts[key] ?? 0;
      const bh = Math.round((n / max) * (h - 4));
      return `<rect x="${i * w + 1}" y="${h - bh}" width="${w - 2}" height="${Math.max(bh, n ? 2 : 0)}" rx="2"><title>${d.day.slice(8, 10)}.${d.day.slice(5, 7)}.: ${fmt(n)}</title></rect>`;
    })
    .join('');
  return `<figure><figcaption>${esc(label)} <span>(höchstens ${fmt(max)} am Tag)</span></figcaption>
<svg viewBox="0 0 ${list.length * w} ${h}" preserveAspectRatio="none" role="img" aria-label="${esc(label)} je Tag">${cols}</svg>
<div class="axis"><span>${list[0]!.day.slice(8, 10)}.${list[0]!.day.slice(5, 7)}.</span><span>heute</span></div></figure>`;
}

function breakdown(title: string, days: StatsDay[], prefix: string, labels: Record<string, string>): string {
  const rows = Object.entries(labels)
    .map(([k, l]) => [l, sum(days, `${prefix}${k}`)] as const)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((a, [, n]) => a + n, 0);
  if (!total) return `<section><h2>${esc(title)}</h2><p class="muted">Noch nichts gezählt.</p></section>`;
  return `<section><h2>${esc(title)}</h2><table>${rows
    .map(([l, n]) => `<tr><td>${esc(l)}</td><td class="num">${fmt(n)}</td><td class="bar"><i style="width:${Math.round((100 * n) / total)}%"></i></td><td class="num muted">${Math.round((100 * n) / total)} %</td></tr>`)
    .join('')}</table></section>`;
}

export function statsPage(days: StatsDay[], totals: Record<string, number>, errors: ErrorSummary[] | null, now = new Date()): string {
  const d1 = days.slice(0, 1);
  const d7 = days.slice(0, 7);
  const d30 = days.slice(0, 30);
  const weekErrors = errors ? errors.filter((e) => now.getTime() - new Date(e.at).getTime() < 7 * 86_400_000) : [];
  const tile = (label: string, v: number | string, note = '') => `<div class="tile"><b>${typeof v === 'number' ? fmt(v) : v}</b><span>${esc(label)}</span>${note ? `<small>${esc(note)}</small>` : ''}</div>`;
  const time = (iso: string) => new Date(iso).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' });
  const errList = !errors
    ? '<p class="muted">Fehlerberichte sind nicht eingerichtet.</p>'
    : weekErrors.length
      ? `<ul class="errs">${weekErrors
          .slice(0, 8)
          .map((e) => `<li><span class="muted">${esc(time(e.at))}${e.count > 1 ? ` · ${e.count}×` : ''}</span> ${esc(e.message)}</li>`)
          .join('')}</ul>${weekErrors.length > 8 ? `<p class="muted">und ${weekErrors.length - 8} weitere</p>` : ''}`
      : '<p>In den letzten 7 Tagen keine Fehler gemeldet.</p>';
  const rows = d30
    .map(
      (d) =>
        `<tr><td>${d.day.slice(8, 10)}.${d.day.slice(5, 7)}.</td><td class="num">${fmt(d.counts['aktiv:tag'] ?? 0)}</td><td class="num">${fmt(d.counts['neu'] ?? 0)}</td><td class="num">${fmt(d.counts['start'] ?? 0)}</td><td class="num">${fmt(d.counts['spiel'] ?? 0)}</td><td class="num">${fmt((d.counts['runde'] ?? 0) + (d.counts['server-runde'] ?? 0))}</td></tr>`,
    )
    .join('');
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Doppelkopf · Nutzung</title>
<link rel="stylesheet" href="/fonts/fonts.css"><style>
body{margin:0;background:#f1eadb;color:#2a2318;font:16px/1.45 'Alegreya Sans',system-ui,sans-serif;padding:20px}
main{max-width:900px;margin:0 auto}h1{font:700 30px/1.1 'Alegreya SC',Georgia,serif;color:#8a6420;margin:0 0 4px}
h2{font:700 20px/1.2 'Alegreya SC',Georgia,serif;color:#5e4515;margin:0 0 8px}
nav a{color:#1d5537;font-weight:700;margin-right:14px}.muted,figcaption span,small{color:#6a5f48}
section,figure{background:#f6efdf;border-radius:12px;padding:12px 14px;margin:12px 0;box-shadow:0 2px 8px rgba(60,45,20,.12)}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:14px 0}
.tile{background:#f6efdf;border-radius:12px;padding:10px 12px;box-shadow:0 2px 8px rgba(60,45,20,.12);display:flex;flex-direction:column}
.tile b{font-size:28px;line-height:1.1;color:#1d5537}.tile span{font-weight:600}.tile small{font-size:13px}
.two{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px}.two>*{margin:0}
figure svg{width:100%;height:90px;display:block}figure rect{fill:#1d5537}.axis{display:flex;justify-content:space-between;font-size:12px;color:#6a5f48}
figcaption{font-weight:600;margin-bottom:6px}
table{border-collapse:collapse;width:100%}td,th{padding:3px 6px;border-bottom:1px solid rgba(34,29,20,.1);text-align:left}th{font-size:14px;color:#6a5f48}
.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}.bar{width:35%}.bar i{display:block;height:10px;border-radius:5px;background:#8a6420}
.errs{margin:0;padding-left:18px}.errs li{margin:4px 0;word-break:break-word}
</style></head><body><main>
<h1>Nutzung</h1>
<nav><a href="/stats">Nutzung</a><a href="/errors">Fehlerberichte</a></nav>
<p class="muted">Nur Zähler je Tag (UTC), ohne Geräte-Kennung, Namen oder IP-Adresse. Wer die Statistik in den Einstellungen abschaltet, fehlt hier.</p>
<div class="tiles">
${tile('Aktive Geräte heute', d1[0]?.counts['aktiv:tag'] ?? 0)}
${tile('Aktive Geräte diese Woche', sum(days.filter((d) => isoWeek(d.day) === isoWeek(dayOf(now))), 'aktiv:woche'), 'seit Montag')}
${tile('Aktive Geräte diesen Monat', sum(days.filter((d) => d.day.slice(0, 7) === dayOf(now).slice(0, 7)), 'aktiv:monat'), 'seit dem 1.')}
${tile('Spiele in 7 Tagen', sum(d7, 'spiel'), `${fmt(sum(d30, 'spiel'))} in 30 Tagen`)}
${tile('Neue Geräte in 30 Tagen', sum(d30, 'neu'))}
${tile('Fehler in 7 Tagen', errors ? weekErrors.reduce((a, e) => a + e.count, 0) : '–', errors ? `${weekErrors.length} verschiedene` : '')}
</div>
<div class="two">
${bars(d30, 'aktiv:tag', 'Aktive Geräte je Tag')}
${bars(d30, 'spiel', 'Gespielte Spiele je Tag')}
</div>
<section><h2>Fehler der letzten 7 Tage</h2>${errList}<p><a href="/errors">Alle Fehlerberichte mit Details</a></p></section>
<div class="two">
${breakdown('Spiele nach Art (30 Tage)', d30, 'spiel:', MODE_LABEL)}
${breakdown('Geräte nach Art (30 Tage)', d30, 'aktiv:tag:', PLATFORM_LABEL)}
</div>
<div class="two">
${breakdown('Spiele nach Spielart (30 Tage)', d30, 'vertrag:', CONTRACT_LABEL)}
<section><h2>Seit Beginn</h2><table>
<tr><td>Gespielte Spiele</td><td class="num">${fmt(totals['spiel'] ?? 0)}</td></tr>
<tr><td>Beendete Spielrunden</td><td class="num">${fmt(totals['runde'] ?? 0)}</td></tr>
<tr><td>davon am Server-Tisch (vom Server gezählt)</td><td class="num">${fmt(totals['server-runde'] ?? 0)}</td></tr>
<tr><td>App-Starts</td><td class="num">${fmt(totals['start'] ?? 0)}</td></tr>
<tr><td>Neue Geräte</td><td class="num">${fmt(totals['neu'] ?? 0)}</td></tr>
</table></section>
</div>
<section><h2>Die letzten 30 Tage</h2><table><tr><th>Tag</th><th class="num">Aktive Geräte</th><th class="num">Neu</th><th class="num">Starts</th><th class="num">Spiele</th><th class="num">Spielrunden</th></tr>${rows}</table>
<p class="muted">Ein Online-Spiel zählt auf jedem beteiligten Gerät, an einem Tisch mit vier Menschen also viermal (nach Art getrennt). „Spielrunde“ heißt die ganze Runde bis zur Abrechnung am Ende.</p></section>
</main></body></html>`;
}

/** ISO-Kalenderwoche eines Tages (JJJJ-MM-TT), z. B. „2026-W50“. */
export function isoWeek(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  const wd = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - wd + 3);
  const year = d.getUTCFullYear();
  const first = new Date(Date.UTC(year, 0, 4));
  const week = 1 + Math.round(((d.getTime() - first.getTime()) / 86_400_000 - 3 + ((first.getUTCDay() + 6) % 7)) / 7);
  return `${year}-W${String(week).padStart(2, '0')}`;
}
