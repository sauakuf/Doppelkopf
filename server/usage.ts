/**
 * Ungefährer Tageszähler für das Gratis-Kontingent von Cloudflare (Workers Free).
 * Cloudflare selbst zählt genauer; hier zählt der Worker grob mit, ohne weiteren API-Token:
 * - Worker-Aufrufe (Seitenaufrufe, Server-Info, Tisch-Verbindungen; Bilder und Skripte kosten nichts)
 * - Durable-Object-Anfragen (je Verbindung 1, eingehende Nachrichten 20:1, dazu dieser Zähler selbst)
 * - Laufzeit der Tische in GB-s (je Sekunde mit offener Verbindung 128 MB = 0,128 GB-s)
 * Der Zähler beginnt jeden Tag um 0 Uhr UTC neu, wie das Kontingent.
 */
export const FREE_LIMITS = { workerRequests: 100_000, doRequests: 100_000, gbSeconds: 13_000 };

export interface UsageDelta {
  w?: number;
  d?: number;
  ms?: number;
}

export interface UsageDay {
  day: string;
  workerRequests: number;
  doRequests: number;
  gbSeconds: number;
}

const today = () => new Date().toISOString().slice(0, 10);

export class Usage {
  constructor(private state: DurableObjectState) {}

  async fetch(req: Request): Promise<Response> {
    const day = today();
    const cur = (await this.state.storage.get<UsageDay>('day')) ?? null;
    const u: UsageDay = cur && cur.day === day ? cur : { day, workerRequests: 0, doRequests: 0, gbSeconds: 0 };
    // Dieser Aufruf ist selbst eine Durable-Object-Anfrage.
    u.doRequests += 1;
    if (req.method === 'POST') {
      const d = (await req.json().catch(() => ({}))) as UsageDelta;
      u.workerRequests += Math.max(0, Number(d.w) || 0);
      u.doRequests += Math.max(0, Number(d.d) || 0);
      u.gbSeconds += (Math.max(0, Number(d.ms) || 0) / 1000) * 0.128;
    }
    await this.state.storage.put('day', u);
    return Response.json({ ...u, limits: FREE_LIMITS, resetsAt: `${day}T24:00:00Z` });
  }
}

/** Meldet einen Zuwachs an den Zähler (ein einziges Objekt je Konto). */
export function reportUsage(ns: DurableObjectNamespace, delta: UsageDelta): Promise<Response> {
  return ns.get(ns.idFromName('usage')).fetch('https://usage/add', { method: 'POST', body: JSON.stringify(delta) });
}

/**
 * Zählt die Verbindungen eines Tisches mit: offene Zeit, Verbindungen, eingehende Nachrichten.
 * Meldet alle 3 Minuten und sobald niemand mehr verbunden ist.
 */
export class RoomMeter {
  private open = 0;
  private since = 0;
  private conns = 0;
  private msgs = 0;
  private ms = 0;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private ns: DurableObjectNamespace | undefined) {}

  watch(ws: WebSocket) {
    if (!this.ns) return;
    this.conns++;
    if (this.open++ === 0) {
      this.since = Date.now();
      this.timer ??= setInterval(() => this.flush(), 3 * 60_000);
    }
    ws.addEventListener('message', () => this.msgs++);
    let done = false;
    const gone = () => {
      if (done) return;
      done = true;
      if (--this.open === 0) {
        // Das Objekt bleibt nach der letzten Verbindung noch einige Sekunden im Speicher.
        this.ms += Date.now() - this.since + 10_000;
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
        this.flush();
      }
    };
    ws.addEventListener('close', gone);
    ws.addEventListener('error', gone);
  }

  private flush() {
    if (!this.ns) return;
    const now = Date.now();
    if (this.open > 0) {
      this.ms += now - this.since;
      this.since = now;
    }
    // Jede Verbindung ging durch den Worker (1 Aufruf) und an diesen Tisch (1 Anfrage).
    const delta = { w: this.conns, d: this.conns + this.msgs / 20, ms: this.ms };
    if (!delta.w && !delta.d && !delta.ms) return;
    this.conns = this.msgs = this.ms = 0;
    reportUsage(this.ns, delta).catch(() => {});
  }
}
