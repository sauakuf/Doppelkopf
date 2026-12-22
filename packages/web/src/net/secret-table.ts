import { dealsPlayed, ownShares, ratingKey, unbookedPart } from '@doppelkopf/engine';
import { unbookedPart as unbookedSkat } from '@doppelkopf/skat-engine';
import { HostRoom, type RoomNotify, type SavedRoom } from './room';
import { type CoreClock, HostCore, type SavedCore } from './host-core';
import { type Link, buffered } from './transport';
import type { CardGame } from './protocol';
import { BAUERN_PLAYERS, BauernHostCore, type SavedBauernCore, newOnlineBauernTable, sanitizeBauernGames, sanitizeBauernRules } from '../games/skat/bauern-online';
import { type SavedSkatCore, SKAT_MAX_PLAYERS, SkatHostCore, newOnlineSkatTable, sanitizeSkatLevel, sanitizeSkatRules, sanitizeSkatVariant } from '../games/skat/skat-online';
import { SCHAFKOPF_PLAYERS, type SavedSchafkopfCore, SchafkopfHostCore, newOnlineTable as newOnlineSchafkopf } from '../games/schafkopf/online';
import { sanitizeLevel as schafkopfLevel, sanitizeRounds as schafkopfRounds, sanitizeRules as schafkopfRules } from '../games/schafkopf/table';

/** Eine WebSocket-artige Verbindung des Servers. */
export interface SocketLike {
  send(text: string): void;
  close(): void;
  onMessage(cb: (text: string) => void): void;
  onClose(cb: () => void): void;
}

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
  schafkopf?: SavedSchafkopfCore;
  /** Namen der Menschen (Schlüssel für die Rangliste), auch wenn gerade ein Computer für sie zieht. */
  humans: string[];
}

/** So lange werden Änderungen gesammelt, bevor gespeichert wird. */
const SAVE_DELAY_MS = 1500;

/**
 * Server-Tisch („geheim“): Der Server mischt, verteilt und rechnet die Computer. Jeder Mensch, auch
 * wer den Tisch eröffnet hat, bekommt nur seine eigene Sicht. Dieselbe Klasse läuft im Cloudflare-
 * Worker und im Testserver auf dem eigenen Rechner.
 */
export class SecretTable {
  readonly room: HostRoom;
  core: HostCore | null = null;
  /** Skat-Tisch (wenn mit `game: 'skat'` eröffnet). */
  skat: SkatHostCore | null = null;
  /** Bauernskat-Tisch (wenn mit `game: 'bauernskat'` eröffnet). Zählt nicht für die Rangliste. */
  bauern: BauernHostCore | null = null;
  /** Schafkopf-Tisch (wenn mit `game: 'schafkopf'` eröffnet). Zählt nicht für die Rangliste. */
  schafkopf: SchafkopfHostCore | null = null;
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
        start: (setup) => {
          if (this.core || this.skat || this.bauern || this.schafkopf) return;
          if (this.game === 'schafkopf') {
            const names = this.room.names();
            this.humans = new Set(names);
            this.wireSchafkopf(new SchafkopfHostCore(this.room, newOnlineSchafkopf(names, { rules: schafkopfRules(setup.rules), rounds: schafkopfRounds(setup.rounds), level: schafkopfLevel(setup.level), tips: setup.tips.length > 0 }), this.clock));
            return;
          }
          if (this.game === 'bauernskat') {
            const names = this.room.names();
            if (names.length !== BAUERN_PLAYERS) return;
            this.humans = new Set(names);
            this.wireBauern(new BauernHostCore(this.room, newOnlineBauernTable(names, { rules: sanitizeBauernRules(setup.rules), games: sanitizeBauernGames(setup.rounds) }), this.clock));
            return;
          }
          if (this.game === 'skat') {
            const rounds = [2, 4, 8, 12].includes(setup.rounds) ? setup.rounds : 4;
            const skat = new SkatHostCore(this.room, newOnlineSkatTable(this.room.names(), { rules: sanitizeSkatRules(setup.rules), rounds, level: sanitizeSkatLevel(setup.level), tips: setup.tips.length > 0, variant: sanitizeSkatVariant(setup.variant) }), this.clock);
            this.humans = new Set(skat.table.session.players.filter((p) => !p.computer).map((p) => p.name));
            this.wireSkat(skat);
            return;
          }
          const core = HostCore.start(this.room, setup, this.clock);
          // Menschen behalten ihren Namen als Schlüssel, auch wenn kurz ein Computer für sie zieht.
          this.humans = new Set(core.table.session.players.filter((p) => !p.computer).map((p) => p.name));
          this.wire(core);
        },
      },
      { remoteHost: true, ...(game ? { game, maxPlayers: game === 'skat' ? SKAT_MAX_PLAYERS : game === 'schafkopf' ? SCHAFKOPF_PLAYERS : BAUERN_PLAYERS } : {}), notify: { push, timer: { set: (f, ms) => clock.set(f, ms), clear: (id) => clock.clear(id) } } },
    );
  }

  /** Beendete Runde für die Rangliste: Menschen zählen mit ihrem Namen, auch wenn kurz ein Computer für sie gezogen hat. */
  private report(players: readonly { name: string }[], botKey: (i: number) => string, rest: Pick<FinishedGame, 'totals' | 'deals' | 'shares' | 'game'>) {
    const accounts = this.room.accounts();
    const human = players.map((p) => this.humans.has(p.name));
    this.onGame?.({
      ...rest,
      keys: players.map((p, i) => (human[i] ? p.name : botKey(i))),
      computer: human.map((h) => !h),
      accounts: human.map((h, i) => (h ? (accounts[i] ?? null) : null)),
    });
  }

  private wireSkat(skat: SkatHostCore) {
    skat.subscribe(() => this.scheduleSave());
    skat.onSessionFinished = (t) => {
      // Nach „Doch weiterspielen“ nur die neuen Spiele werten.
      const s = unbookedSkat(t.session);
      const games = s.games.length;
      const stood = (t.standInGames ?? []).map((n, i) => n - (t.bookedStandInGames?.[i] ?? 0));
      this.report(s.players, (i) => `Computer (${t.levels[i - 1] ?? 'mittel'})`, {
        game: 'skat',
        totals: [...s.totals],
        deals: s.games.filter((g) => g.report.result.type !== 'eingepasst').length,
        shares: s.players.map((_, i) => (games ? Math.max(0, games - (stood[i] ?? 0)) / games : 1)),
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

  private wireSchafkopf(schafkopf: SchafkopfHostCore) {
    schafkopf.subscribe(() => this.scheduleSave());
    this.schafkopf = schafkopf;
    this.scheduleSave();
  }

  private wire(core: HostCore) {
    core.onSessionFinished = (t) => {
      const s = unbookedPart(t.session);
      this.report(s.players, (i) => ratingKey(s.players[i]!), { totals: [...s.totals], deals: dealsPlayed(s), shares: ownShares(s) });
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
    const base = { v: 1 as const, room: this.room.snapshot(), humans: [...this.humans] };
    if (this.skat) return { ...base, game: 'skat', skat: this.skat.snapshot() };
    if (this.bauern) return { ...base, game: 'bauernskat', bauern: this.bauern.snapshot() };
    if (this.schafkopf) return { ...base, game: 'schafkopf', schafkopf: this.schafkopf.snapshot() };
    return this.core && { ...base, core: this.core.snapshot() };
  }

  /** Gespeicherten Tisch fortsetzen: Alle Teilnehmer kommen mit ihrem Kennzeichen an ihren Platz zurück. */
  static restore(saved: SavedSecret, clock: CoreClock, onGame?: (g: FinishedGame) => void, push?: RoomNotify['push'], save?: (s: SavedSecret) => void): SecretTable {
    if (saved?.v !== 1) throw new Error('Unbekannter Tischstand');
    const t = new SecretTable(clock, onGame, push, save, saved.game);
    t.room.restore(saved.room);
    t.humans = new Set(saved.humans);
    if (saved.game === 'skat') t.wireSkat(SkatHostCore.restore(t.room, saved.skat!, clock));
    else if (saved.game === 'bauernskat') t.wireBauern(BauernHostCore.restore(t.room, saved.bauern!, clock));
    else if (saved.game === 'schafkopf') t.wireSchafkopf(SchafkopfHostCore.restore(t.room, saved.schafkopf!, clock));
    else t.wire(HostCore.restore(t.room, saved.core!, clock));
    return t;
  }

  /** Neue Verbindung: Nachrichten im Format {data} wie beim Weiterleitungs-Server. */
  connect(ws: SocketLike, account?: string | null) {
    ws.send(JSON.stringify({ type: 'ok' }));
    this.links++;
    let closed = false;
    const link: Link = buffered({
      send: (data) => {
        if (!closed) ws.send(JSON.stringify({ data }));
      },
      listen: (cb) =>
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
          } else if ('data' in m) cb(m.data);
        }),
      onClose: (cb) =>
        ws.onClose(() => {
          if (closed) return;
          closed = true;
          this.links--;
          this.lastSeen = this.clock.now();
          cb();
        }),
      close: () => ws.close(),
    });
    if (account) link.account = account;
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
    this.schafkopf?.stop();
    if (this.saveTimer !== null) this.clock.clear(this.saveTimer);
    this.saveTimer = null;
    this.save = undefined;
  }
}
