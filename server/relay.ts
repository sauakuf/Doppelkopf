/**
 * Weiterleitungs-Raum (Gastgeber spielt auf seinem Gerät): die eine Logik für den Cloudflare-Worker
 * (worker.ts, mit Hibernation) und den Testserver auf dem eigenen Rechner (dev-server.ts).
 *
 * - Gastgeber erhält {type:'join'|'leave', id} und {type:'msg', id, data}; schickt {to, data} oder {kick}.
 * - Mitspieler erhält zuerst {type:'ok'} (oder {type:'error', text}), dann {data}; schickt {data}.
 * - Mit Schlüssel (?hk=) darf der Gastgeber binnen 2 Minuten zurückkommen; die Mitspieler warten solange,
 *   und er erfährt beim Zurückkommen ({type:'sync', ids}), wer noch da ist. Das gilt auch nach einem
 *   Neustart des Servers: Dann steht nur noch der Schlüssel im Speicher, und die Wartezeit beginnt.
 *   Mit demselben Schlüssel darf er auch eine noch offene Verbindung ersetzen („Karten neu laden“).
 * - Kennungen der Mitspieler sind zufällig, damit ein Neuer nie die Kennung eines früheren bekommt.
 */

/** Was an einer Verbindung hängt (übersteht den Ruhezustand des Objekts). */
export type RelayTag = { role: 'host' } | { role: 'client'; id: string };

/** Eine Verbindung, wie der Raum sie sieht. */
export interface RelaySocket {
  send(text: string): void;
  close(code: number, reason: string): void;
}

/** Was der Raum von seiner Umgebung braucht (Cloudflare oder Node). */
export interface RelayIO<S extends RelaySocket> {
  /** Offene Verbindungen mit ihrer Rolle. */
  sockets(): { ws: S; tag: RelayTag }[];
  /** Verbindung annehmen und ihre Rolle merken (oder vergessen: null). */
  accept(ws: S, tag: RelayTag): void;
  /** Verbindung ablehnen: Fehlermeldung schicken und schließen. */
  reject(ws: S, text: string): void;
  forget(ws: S): void;
  /** Dauerhafter Speicher (überlebt einen Neustart). */
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  delete(keys: string[]): Promise<void>;
  /** Wecker: ruft `alarm()` zur angegebenen Zeit. */
  setAlarm(at: number): Promise<void>;
  now(): number;
  newId(): string;
}

/** So lange warten die Mitspieler, wenn der Gastgeber (mit Schlüssel) kurz weg ist. */
const HOST_AWAY_MS = 120_000;

export class Relay<S extends RelaySocket> {
  /** Eingehende Nachrichten seit der letzten Abfrage (für den Zähler, ungefähr). */
  messages = 0;

  constructor(private io: RelayIO<S>) {}

  hostSocket(except?: S): S | null {
    return this.io.sockets().find((s) => s.tag.role === 'host' && s.ws !== except)?.ws ?? null;
  }

  private clientSocket(id: string): S | null {
    return this.io.sockets().find((s) => s.tag.role === 'client' && s.tag.id === id)?.ws ?? null;
  }

  clientIds(): string[] {
    return this.io.sockets().flatMap((s) => (s.tag.role === 'client' ? [s.tag.id] : []));
  }

  /**
   * Ist der Gastgeber kurz weg (Schlüssel gespeichert, keine Verbindung)? Nach einem Neustart steht nur
   * der Schlüssel im Speicher: Dann beginnt die Wartezeit jetzt.
   */
  async hostAway(): Promise<boolean> {
    if (this.hostSocket()) return false;
    const key = await this.io.get<string>('hostKey');
    if (!key) return false;
    let until = await this.io.get<number>('awayUntil');
    if (until === undefined) {
      until = this.io.now() + HOST_AWAY_MS;
      await this.io.put('awayUntil', until);
      await this.io.setAlarm(until);
    }
    if (until > this.io.now()) return true;
    await this.closeAll();
    return false;
  }

  async acceptHost(ws: S, key: string) {
    const away = await this.hostAway();
    const stored = await this.io.get<string>('hostKey');
    // Derselbe Gastgeber (gleicher Schlüssel) darf eine alte Verbindung ersetzen: Sie kann tot sein, ohne dass der Server es merkt.
    const old = this.hostSocket();
    const takeover = !!old && !!key && key === stored;
    if ((old && !takeover) || (away && (!key || key !== stored))) return this.io.reject(ws, 'Dieser Spielcode ist schon vergeben.');
    if (old) this.io.forget(old);
    this.io.accept(ws, { role: 'host' });
    await this.io.delete(['awayUntil']);
    if (key) await this.io.put('hostKey', key);
    else await this.io.delete(['hostKey']);
    // Wer in der Zwischenzeit gegangen ist (oder nach einem Neustart neu kam), fehlt in der Liste.
    if (away || takeover) ws.send(JSON.stringify({ type: 'sync', ids: this.clientIds() }));
    if (old) {
      try {
        old.close(1000, 'ersetzt');
      } catch {
        // schon zu
      }
    }
  }

  async acceptClient(ws: S) {
    const host = this.hostSocket();
    if (!host) return this.io.reject(ws, (await this.hostAway()) ? 'Der Gastgeber ist gerade kurz nicht verbunden.' : 'Unter diesem Code ist kein Tisch offen.');
    const id = this.io.newId();
    this.io.accept(ws, { role: 'client', id });
    ws.send(JSON.stringify({ type: 'ok' }));
    host.send(JSON.stringify({ type: 'join', id }));
  }

  message(ws: S, tag: RelayTag, raw: string) {
    this.messages++;
    let m: { to?: string; data?: unknown; kick?: string };
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    if (tag.role === 'host') {
      if (m.kick) this.clientSocket(m.kick)?.close(1000, 'raus');
      else if (m.to) this.clientSocket(m.to)?.send(JSON.stringify({ data: m.data }));
      return;
    }
    // Nur Spielnachrichten gehen an den Gastgeber (z. B. nie ein Anmeldecode {konto}).
    if (!('data' in m)) return;
    this.hostSocket()?.send(JSON.stringify({ type: 'msg', id: tag.id, data: m.data }));
  }

  /** Verbindung ist zu (oder abgebrochen). */
  async gone(ws: S, tag: RelayTag) {
    this.io.forget(ws);
    if (tag.role === 'client') {
      this.hostSocket()?.send(JSON.stringify({ type: 'leave', id: tag.id }));
      return;
    }
    if (this.hostSocket(ws)) return;
    // Mit Schlüssel darf der Gastgeber binnen 2 Minuten zurückkommen; die Mitspieler warten solange.
    if (await this.io.get<string>('hostKey')) {
      const until = this.io.now() + HOST_AWAY_MS;
      await this.io.put('awayUntil', until);
      await this.io.setAlarm(until);
    } else await this.closeAll();
  }

  /** Gastgeber endgültig weg: alle Mitspieler trennen. */
  private async closeAll() {
    for (const s of this.io.sockets()) {
      if (s.tag.role !== 'client') continue;
      this.io.forget(s.ws);
      try {
        s.ws.close(1001, 'Gastgeber weg');
      } catch {
        // schon zu
      }
    }
    await this.io.delete(['hostKey', 'awayUntil']);
  }

  async alarm() {
    const until = await this.io.get<number>('awayUntil');
    if (until !== undefined && until <= this.io.now() && !this.hostSocket()) await this.closeAll();
  }
}
