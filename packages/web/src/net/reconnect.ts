import type { Link } from './transport';

export type LinkState = 'online' | 'reconnecting';

/** Eine Verbindung, die sich nach einem Abbruch selbst wieder aufbaut. */
export interface LiveLink extends Link {
  /** Verbindung weg (reconnecting) oder wieder da (online). */
  onStatus(cb: (s: LinkState) => void): void;
  /** Sofort neu verbinden versuchen (z. B. wenn das Gerät wieder online ist). */
  retryNow(): void;
}

export interface ReconnectOptions {
  /** So lange wird es nach einem Abbruch versucht, danach gilt die Verbindung als beendet. */
  giveUpMs?: number;
  /** Wartezeiten zwischen den Versuchen. */
  delaysMs?: number[];
  timer?: { set(f: () => void, ms: number): unknown; clear(id: unknown): void; now(): number };
}

const DEFAULT_TIMER = { set: (f: () => void, ms: number) => setTimeout(f, ms), clear: (id: unknown) => clearTimeout(id as number), now: () => Date.now() };

/**
 * Hält einen Mitspieler am Tisch: Bricht die Verbindung ab, wird sie neu aufgebaut und `hello` (mit
 * demselben Erkennungszeichen) erneut geschickt. Der Tisch erkennt den Spieler daran und gibt ihm
 * seinen Platz und seinen letzten Stand zurück. Beendet ist die Verbindung erst, wenn man selbst
 * schließt, der Tisch „bye“ schickt oder es zu lange nicht klappt.
 */
export function reconnecting(first: Link, reopen: () => Promise<Link>, hello: unknown, opts: ReconnectOptions = {}): LiveLink {
  // `hello` darf eine Funktion sein: Dann wird es bei jedem Verbinden neu gebildet (z. B. „liegt im Hintergrund“).
  const greet = () => (typeof hello === 'function' ? (hello as () => unknown)() : hello);
  const timer = opts.timer ?? DEFAULT_TIMER;
  const giveUpMs = opts.giveUpMs ?? 5 * 60_000;
  const delays = opts.delaysMs ?? [500, 1000, 2000, 3000, 5000, 8000, 10000];
  const subs: ((m: unknown) => void)[] = [];
  const queue: unknown[] = [];
  const closers: (() => void)[] = [];
  const status: ((s: LinkState) => void)[] = [];
  let cur: Link | null = null;
  let done = false;
  let byUser = false;
  let final = false;
  let lostAt = 0;
  let attempt = 0;
  let pending: unknown = null;
  let trying = false;

  const deliver = (m: unknown) => {
    if (m && typeof m === 'object' && (m as { t?: string }).t === 'bye') final = true;
    if (subs.length) subs.forEach((f) => f(m));
    else queue.push(m);
  };
  const finish = () => {
    if (done) return;
    done = true;
    if (pending != null) timer.clear(pending);
    closers.forEach((f) => f());
  };
  const use = (l: Link) => {
    cur = l;
    l.onMessage((m) => cur === l && deliver(m));
    l.onClose(() => {
      if (cur !== l) return;
      cur = null;
      if (byUser || final || done) return finish();
      lostAt = timer.now();
      attempt = 0;
      status.forEach((f) => f('reconnecting'));
      schedule();
    });
  };
  const schedule = () => {
    if (done || cur || pending != null) return;
    if (timer.now() - lostAt > giveUpMs) return finish();
    const ms = delays[Math.min(attempt, delays.length - 1)]!;
    attempt++;
    pending = timer.set(() => {
      pending = null;
      void tryOnce();
    }, ms);
  };
  const tryOnce = async () => {
    if (done || cur || trying) return;
    trying = true;
    try {
      const l = await reopen();
      trying = false;
      if (done || byUser) return l.close();
      use(l);
      l.send(greet());
      status.forEach((f) => f('online'));
    } catch {
      trying = false;
      schedule();
    }
  };

  use(first);
  first.send(greet());
  return {
    send: (m) => cur?.send(m),
    onMessage: (cb) => {
      subs.push(cb);
      while (queue.length) cb(queue.shift());
    },
    onClose: (cb) => (done ? cb() : closers.push(cb)),
    onStatus: (cb) => status.push(cb),
    close: () => {
      byUser = true;
      if (cur) cur.close();
      else finish();
    },
    retryNow: () => {
      if (done || cur) return;
      if (pending != null) timer.clear(pending);
      pending = null;
      void tryOnce();
    },
  };
}
