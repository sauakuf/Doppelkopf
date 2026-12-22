import { type BotLevel, type BotStyle, dealsPlayed, ownShares, ratingKey, unbookedPart } from '@doppelkopf/engine';
import { unbookedPart as unbookedSkat } from '@doppelkopf/skat-engine';
import { HostRoom, type RoomNotify, type SavedRoom } from './room';
import { type CoreClock, HostCore, type SavedCore } from './host-core';
import type { Link } from './transport';
import type { CardGame } from './protocol';
import { BAUERN_PLAYERS, BauernHostCore, type SavedBauernCore, newOnlineBauernTable, sanitizeBauernGames, sanitizeBauernRules } from '../games/skat/bauern-online';
import { type SavedSkatCore, SKAT_MAX_PLAYERS, SkatHostCore, newOnlineSkatTable, sanitizeSkatLevel, sanitizeSkatRules, sanitizeSkatVariant } from '../games/skat/skat-online';

/** Eine WebSocket-artige Verbindung des Servers. */
export interface SocketLike {
  send(text: string): void;
  close(): void;
  onMessage(cb: (text: string) => void): void;
  onClose(cb: () => void): void;
}

/**
 * Server-Tisch („geheim“): Der Server mischt, verteilt und rechnet die Computer. Jeder Mensch, auch
 * wer den Tisch eröffnet hat, bekommt nur seine eigene Sicht. Dieselbe Klasse läuft im Cloudflare-
 * Worker und im Testserver auf dem eigenen Rechner.
 */
/** Eine beendete Spielrunde (ein ganzes Spiel) am Server-Tisch: je Teilnehmer Ranglisten-Schlüssel und Endstand. */
export interface FinishedGame {
  /** Skat (eigene Wertung); ohne Angabe Doppelkopf. */
  game?: 'skat';
  keys: string[];
  /** War der Teilnehmer ein Computer (von Anfang an, nicht nur vertretungsweise)? */
  computer: boolean[];
  /** Anmeldecode des Spielerkontos je Teilnehmer (null: Gast oder Computer). */
  accounts?: (string | null)[];
  totals: number[];
  /** Gespielte Runden (ohne geschmissene). */
  deals: number;
  /** Je Teilnehmer der Anteil selbst gespielter Spiele (der Rest: vom Computer vertreten). Fehlt: alle 1. */
  shares?: number[];
}

/** Gespeicherter Server-Tisch (nur laufende Spiele; die Wartephase wird nicht gespeichert). */
export interface SavedSecret {
  v: 1;
  /** Skat oder Bauernskat statt Doppelkopf (dann steht der Stand in `skat` bzw. `bauern`). */
  game?: CardGame;
  room: SavedRoom;
  core?: SavedCore;
  skat?: SavedSkatCore;
  bauern?: SavedBauernCore;
  /** Namen der Menschen (Schlüssel für die Rangliste), auch wenn gerade ein Computer für sie zieht. */
  humans: string[];
}

/** So lange werden Änderungen gesammelt, bevor gespeichert wird. */
const SAVE_DELAY_MS = 1500;

export class SecretTable {
  readonly room: HostRoom;
  core: HostCore | null = null;
  /** Skat-Tisch (wenn mit `game: 'skat'` eröffnet). */
  skat: SkatHostCore | null = null;
  /** Bauernskat-Tisch (wenn mit `game: 'bauernskat'` eröffnet). Zählt nicht für die Rangliste. */
  bauern: BauernHostCore | null = null;
  private links = 0;
  lastSeen: number;
  private humans = new Set<string>();
  private saveTimer: unknown = null;

  constructor(
    private clock: CoreClock,
    private onGame?: (g: FinishedGame) => void,
    /** Benachrichtigungen (Web Push über den Server), siehe server/push.ts. */
    push?: RoomNotify['push'],
    /** Stand speichern (gebündelt, höchstens alle 1,5 s), damit ein Update des Servers das Spiel nicht beendet. */
    private save?: (s: SavedSecret) => void,
    /** Welches Spiel (ohne Angabe Doppelkopf). */
    readonly game?: CardGame,
  ) {
    this.lastSeen = clock.now();
    this.room = new HostRoom(
      '',
      {
        lobby() {},
        act() {},
        ready() {},
        quit() {},
        vote() {},
        withdraw() {},
        presence() {},
        start: (_p, rounds: number, level: BotLevel, winChance: number[], moveTime: number, style: BotStyle, rules: unknown, tips: number[], variant?: unknown, seats?: number) => {
          if (this.core || this.skat || this.bauern) return;
          if (this.game === 'bauernskat') {
            const names = this.room.names();
            if (names.length !== BAUERN_PLAYERS) return;
            this.humans = new Set(names);
            this.wireBauern(new BauernHostCore(this.room, newOnlineBauernTable(names, { rules: sanitizeBauernRules(rules), games: sanitizeBauernGames(rounds) }), this.clock));
            return;
          }
          if (this.game === 'skat') {
            const r = [2, 4, 8, 12].includes(rounds) ? rounds : 4;
            const skat = new SkatHostCore(this.room, newOnlineSkatTable(this.room.names(), { rules: sanitizeSkatRules(rules), rounds: r, level: sanitizeSkatLevel(level), tips: Array.isArray(tips) && tips.length > 0, variant: sanitizeSkatVariant(variant) }), this.clock);
            this.humans = new Set(skat.table.session.players.filter((p) => !p.computer).map((p) => p.name));
            this.wireSkat(skat);
            return;
          }
          const core = HostCore.start(this.room, rounds, level, this.clock, undefined, winChance, moveTime, style, rules, tips, seats);
          // Menschen behalten ihren Namen als Schlüssel, auch wenn kurz ein Computer für sie zieht.
          this.humans = new Set(core.table.session.players.filter((p) => !p.computer).map((p) => p.name));
          this.wire(core);
        },
      },
      { remoteHost: true, ...(game ? { game, maxPlayers: game === 'skat' ? SKAT_MAX_PLAYERS : BAUERN_PLAYERS } : {}), notify: { push, timer: { set: (f, ms) => clock.set(f, ms), clear: (id) => clock.clear(id) } } },
    );
  }

  private wireSkat(skat: SkatHostCore) {
    skat.subscribe(() => this.scheduleSave());
    skat.onSessionFinished = (t) => {
      if (!this.onGame) return;
      // Nach „Doch weiterspielen“ nur die neuen Spiele werten.
      const s = unbookedSkat(t.session);
      const humans = this.humans;
      const accounts = this.room.accounts();
      const deals = s.games.filter((g) => g.report.result.type !== 'eingepasst').length;
      const keys = s.players.map((p, i) => (humans.has(p.name) ? p.name : `Computer (${t.levels[i - 1] ?? 'mittel'})`));
      const stood = (t.standInGames ?? []).map((n, i) => n - (t.bookedStandInGames?.[i] ?? 0));
      this.onGame({
        game: 'skat',
        keys,
        computer: s.players.map((p) => !humans.has(p.name)),
        accounts: s.players.map((p, i) => (humans.has(p.name) ? (accounts[i] ?? null) : null)),
        totals: [...s.totals],
        deals,
        shares: s.players.map((_, i) => (s.games.length ? Math.max(0, s.games.length - (stood[i] ?? 0)) / s.games.length : 1)),
      });
    };
    this.skat = skat;
    this.scheduleSave();
  }

  private wireBauern(bauern: BauernHostCore) {
    bauern.subscribe(() => this.scheduleSave());
    this.bauern = bauern;
    this.scheduleSave();
  }

  private wire(core: HostCore) {
    core.onSessionFinished = (t) => {
      if (!this.onGame) return;
      // Nach „Doch weiterspielen“ nur die neuen Spiele werten.
      const s = unbookedPart(t.session);
      const humans = this.humans;
      const keys = s.players.map((p) => (humans.has(p.name) ? p.name : ratingKey(p)));
      const accounts = this.room.accounts();
      this.onGame({ keys, computer: s.players.map((p) => !humans.has(p.name)), accounts: s.players.map((p, i) => (humans.has(p.name) ? (accounts[i] ?? null) : null)), totals: [...s.totals], deals: dealsPlayed(s), shares: ownShares(s) });
    };
    core.onChanged = () => this.scheduleSave();
    this.core = core;
    this.scheduleSave();
  }

  private scheduleSave() {
    if (!this.save || this.saveTimer !== null) return;
    this.saveTimer = this.clock.set(() => {
      this.saveTimer = null;
      const snap = this.snapshot();
      if (snap) this.save?.(snap);
    }, SAVE_DELAY_MS);
  }

  /** Stand zum Speichern, oder null, solange das Spiel noch nicht begonnen hat. */
  snapshot(): SavedSecret | null {
    if (this.skat) return { v: 1, game: 'skat', room: this.room.snapshot(), skat: this.skat.snapshot(), humans: [...this.humans] };
    if (this.bauern) return { v: 1, game: 'bauernskat', room: this.room.snapshot(), bauern: this.bauern.snapshot(), humans: [...this.humans] };
    if (!this.core) return null;
    return { v: 1, room: this.room.snapshot(), core: this.core.snapshot(), humans: [...this.humans] };
  }

  /** Gespeicherten Tisch fortsetzen: Alle Teilnehmer kommen mit ihrem Kennzeichen an ihren Platz zurück. */
  static restore(saved: SavedSecret, clock: CoreClock, onGame?: (g: FinishedGame) => void, push?: RoomNotify['push'], save?: (s: SavedSecret) => void): SecretTable {
    if (saved?.v !== 1) throw new Error('Unbekannter Tischstand');
    const t = new SecretTable(clock, onGame, push, save, saved.game);
    t.room.restore(saved.room);
    t.humans = new Set(saved.humans);
    if (saved.game === 'skat') t.wireSkat(SkatHostCore.restore(t.room, saved.skat!, clock));
    else if (saved.game === 'bauernskat') t.wireBauern(BauernHostCore.restore(t.room, saved.bauern!, clock));
    else t.wire(HostCore.restore(t.room, saved.core!, clock));
    return t;
  }

  /** Neue Verbindung: Nachrichten im Format {data} wie beim Weiterleitungs-Server. */
  connect(ws: SocketLike, account?: string | null) {
    ws.send(JSON.stringify({ type: 'ok' }));
    this.links++;
    const msgs: ((m: unknown) => void)[] = [];
    const queue: unknown[] = [];
    const closers: (() => void)[] = [];
    let closed = false;
    ws.onMessage((text) => {
      let m: { data?: unknown; konto?: unknown };
      try {
        m = JSON.parse(text) as { data?: unknown; konto?: unknown };
      } catch {
        return;
      }
      // Anmeldecode des Spielerkontos kommt als erste Nachricht (nicht in der Adresse, damit er in keinem Protokoll steht).
      if (typeof m.konto === 'string') {
        if (!link.account && m.konto) link.account = m.konto.slice(0, 64);
        return;
      }
      if (!('data' in m)) return;
      if (msgs.length) msgs.forEach((f) => f(m.data));
      else queue.push(m.data);
    });
    ws.onClose(() => {
      if (closed) return;
      closed = true;
      this.links--;
      this.lastSeen = this.clock.now();
      closers.forEach((f) => f());
    });
    const link: Link = {
      ...(account ? { account } : {}),
      send: (data) => {
        if (!closed) ws.send(JSON.stringify({ data }));
      },
      onMessage: (cb) => {
        msgs.push(cb);
        while (queue.length) cb(queue.shift());
      },
      onClose: (cb) => (closed ? cb() : closers.push(cb)),
      close: () => ws.close(),
    };
    this.room.attach(link);
  }

  /** Niemand mehr verbunden (seit `lastSeen`). */
  get empty() {
    return this.links === 0;
  }

  stop() {
    this.core?.stop();
    this.skat?.stop();
    this.bauern?.stop();
    if (this.saveTimer !== null) this.clock.clear(this.saveTimer);
    this.saveTimer = null;
    this.save = undefined;
  }
}
