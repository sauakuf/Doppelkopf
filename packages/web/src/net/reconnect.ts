import type { Link } from './transport';

export type LinkState = 'online' | 'reconnecting';

/** Eine Verbindung, die sich nach einem Abbruch selbst wieder aufbaut. */
export interface LiveLink extends Link {
  /** Verbindung weg (reconnecting) oder wieder da (online). */
  onStatus(cb: (s: LinkState) => void): void;
  /** Gerät wieder online oder App wieder vorn: sofort neu verbinden, oder prüfen, ob die Verbindung noch lebt. */
  retryNow(): void;
  /**
   * Alles neu holen („Karten neu laden“): Der Tisch schickt den letzten Stand noch einmal. Kommt keine
   * Antwort, wird die Verbindung neu aufgebaut. Liefert, ob ein frischer Stand angekommen ist.
   */
  refresh(): Promise<boolean>;
  /**
   * Neue Verbindung statt der alten, z. B. weil man sich inzwischen angemeldet hat. Der Tisch erkennt uns, tauscht die
   * Verbindung und schließt die alte selbst; der Platz bleibt. Klappt es nicht, läuft die alte weiter.
   */
  renew(): Promise<void>;
}

export interface ReconnectOptions {
  /** So lange wird es nach einem Abbruch versucht, danach gilt die Verbindung als beendet. */
  giveUpMs?: number;
  /** Wartezeiten zwischen den Versuchen. */
  delaysMs?: number[];
  timer?: { set(f: () => void, ms: number): unknown; clear(id: unknown): void; now(): number };
}

/** So lange darf der Tisch für eine Antwort brauchen, bevor die Verbindung als tot gilt. */
const ANSWER_MS = 4000;
/** So lange wartet „Karten neu laden“ insgesamt (auch auf eine neue Verbindung). */
const REFRESH_MS = 15_000;

const DEFAULT_TIMER = { set: (f: () => void, ms: number) => setTimeout(f, ms), clear: (id: unknown) => clearTimeout(id as number), now: () => Date.now() };

/**
 * Hält einen Mitspieler am Tisch: Bricht die Verbindung ab, wird sie neu aufgebaut und `hello` (mit
 * demselben Erkennungszeichen) erneut geschickt. Der Tisch erkennt den Spieler daran und gibt ihm
 * seinen Platz und seinen letzten Stand zurück. Beendet ist die Verbindung erst, wenn man selbst
 * schließt, der Tisch „bye“ schickt oder es zu lange nicht klappt.
 *
 * Eine Verbindung kann auch tot sein, ohne dass das Gerät es merkt (Netzwechsel, Handy war gesperrt): Dann
 * kommt kein neuer Stand mehr, und eigene Züge gehen ins Leere. Deshalb wird nach jedem eigenen Zug und beim
 * Zurückkommen in die App geprüft, ob der Tisch noch antwortet; wenn nicht, wird neu verbunden.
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
  let check: unknown = null;
  /** Die laufende Prüfung gilt nur einer Chatnachricht: Dann genügt eine Chatzeile als Antwort. */
  let checkChat = false;
  /** Wer auf den nächsten Stand wartet (`refresh`). */
  let waiting: ((ok: boolean) => void)[] = [];

  const deliver = (m: unknown) => {
    const kind = m && typeof m === 'object' ? (m as { t?: string }).t : undefined;
    if (kind === 'bye') final = true;
    const fresh = kind === 'state' || kind === 'lobby' || kind === 'waiting';
    if (fresh || (kind === 'chat' && checkChat)) stopCheck();
    if (subs.length) subs.forEach((f) => f(m));
    else queue.push(m);
    if (fresh) settle(true);
  };
  const settle = (ok: boolean) => {
    const w = waiting;
    waiting = [];
    w.forEach((f) => f(ok));
  };
  const stopCheck = () => {
    if (check != null) timer.clear(check);
    check = null;
    checkChat = false;
  };
  /** Kommt in dieser Zeit kein Stand, `then` ausführen. */
  const expectAnswer = (then: () => void) => {
    stopCheck();
    check = timer.set(() => {
      check = null;
      checkChat = false;
      then();
    }, ANSWER_MS);
  };
  /** Den Tisch nach dem letzten Stand fragen; ohne Antwort ist die Verbindung tot und wird ersetzt. */
  const verify = () => {
    if (!cur || done) return;
    // Erst die Uhr stellen: Die Antwort kann sofort kommen.
    expectAnswer(replace);
    cur.send({ t: 'sync' });
  };
  const replace = () => {
    const old = cur;
    if (!old || done) return;
    cur = null;
    old.close();
    lostAt = timer.now();
    attempt = 0;
    status.forEach((f) => f('reconnecting'));
    void tryOnce();
  };
  const finish = () => {
    if (done) return;
    done = true;
    if (pending != null) timer.clear(pending);
    stopCheck();
    settle(false);
    closers.forEach((f) => f());
  };
  const use = (l: Link) => {
    cur = l;
    l.onMessage((m) => cur === l && deliver(m));
    l.onClose(() => {
      if (cur !== l) return;
      cur = null;
      stopCheck();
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

  const retryNow = () => {
    if (done) return;
    if (cur) return verify();
    if (pending != null) timer.clear(pending);
    pending = null;
    void tryOnce();
  };

  use(first);
  first.send(greet());
  return {
    send: (m) => {
      if (!cur) return;
      // Auf jeden Zug folgt ein neuer Stand, auf jede Chatnachricht eine Chatzeile. Bleibt das aus, nachfragen.
      const kind = m && typeof m === 'object' ? (m as { t?: string }).t : undefined;
      if (kind === 'act' && (check == null || checkChat)) expectAnswer(verify);
      else if (kind === 'chat' && check == null) {
        expectAnswer(verify);
        checkChat = true;
      }
      cur.send(m);
    },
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
    retryNow,
    renew: async () => {
      // Ohne Verbindung wird ohnehin gerade neu verbunden.
      const old = cur;
      if (!old || done) return;
      const l = await reopen().catch(() => null);
      if (!l) return;
      if (done || byUser || cur !== old) return l.close();
      stopCheck();
      use(l);
      l.send(greet());
    },
    refresh: () =>
      new Promise<boolean>((resolve) => {
        if (done) return resolve(false);
        const limit = timer.set(() => {
          waiting = waiting.filter((f) => f !== finished);
          resolve(false);
        }, REFRESH_MS);
        const finished = (ok: boolean) => {
          timer.clear(limit);
          resolve(ok);
        };
        waiting.push(finished);
        retryNow();
      }),
  };
}
