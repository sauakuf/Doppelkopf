import { dealsPlayed, ownShares, ratedSession, ratingKey, unbookedPart } from '@doppelkopf/engine';
import { unbookedPart as unbookedSkat } from '@doppelkopf/skat-engine';
import { HostRoom, type RoomNotify, type SavedRoom } from './room';
import { type CoreClock, HostCore, type SavedCore } from './host-core';
import { type Link, buffered } from './transport';
import { CARD_GAMES, type CardGame } from './protocol';
import { BAUERN_PLAYERS, BauernHostCore, type SavedBauernCore, newOnlineBauernTable, sanitizeBauernGames, sanitizeBauernRules } from '../games/skat/bauern-online';
import { type SavedSkatCore, SkatHostCore, newOnlineSkatTable, sanitizeSkatLevel, sanitizeSkatRules, sanitizeSkatVariant } from '../games/skat/skat-online';
import { type SavedSchafkopfCore, SchafkopfHostCore, newOnlineTable as newOnlineSchafkopf } from '../games/schafkopf/online';
import { sanitizeLevel as schafkopfLevel, sanitizeRounds as schafkopfRounds, sanitizeRules as schafkopfRules } from '../games/schafkopf/table';
import { MauHostCore, type SavedMauCore } from '../games/maumau/mau-online';
import { newMauTable, sanitizeMauOptions } from '../games/maumau/mau-table';
import { type SavedStCore, StHostCore } from '../games/stiche/st-online';
import { newStTable, sanitizeOptions } from '../games/stiche/st-table';
import { type SavedSchwimmenCore, SchwimmenHostCore, newOnlineMatch } from '../games/schwimmen/online';
import { sanitizeLevel, sanitizeRules, sanitizeSeats } from '../games/schwimmen/table';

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

/** Gespeicherter Server-Tisch. Im Warteraum fehlt der Spielstand noch (`room.started` false). */
export interface SavedSecret {
  v: 1;
  /** Ein anderes Spiel als Doppelkopf (dann steht der Stand im Feld dieses Spiels). */
  game?: CardGame;
  room: SavedRoom;
  core?: SavedCore;
  skat?: SavedSkatCore;
  bauern?: SavedBauernCore;
  schafkopf?: SavedSchafkopfCore;
  mau?: SavedMauCore;
  stiche?: SavedStCore;
  schwimmen?: SavedSchwimmenCore;
  /** Namen der Menschen (Schlüssel für die Rangliste), auch wenn gerade ein Computer für sie zieht. */
  humans: string[];
  /** Seit wann niemand mehr verbunden ist (fehlt: jemand war verbunden). */
  seen?: number;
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
  /** Mau-Mau-Tisch (wenn mit `game: 'maumau'` eröffnet). Zählt nicht für die Rangliste. */
  mau: MauHostCore | null = null;
  /** „Stiche ansagen“ (wenn mit `game: 'stiche'` eröffnet). Zählt nicht für die Rangliste. */
  stiche: StHostCore | null = null;
  /** Schwimmen-Tisch (wenn mit `game: 'schwimmen'` eröffnet). Zählt nicht für die Rangliste. */
  schwimmen: SchwimmenHostCore | null = null;
  private links = 0;
  lastSeen: number;
  private humans = new Set<string>();
  private saveTimer: unknown = null;
  /** Der wartende Tisch wurde geschlossen: Wer eröffnet hat, ist gegangen. */
  onClosed?: () => void;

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
        lobby: () => this.scheduleSave(),
        closed: () => this.onClosed?.(),
        start: (setup) => {
          if (this.core || this.skat || this.bauern || this.schafkopf || this.mau || this.stiche || this.schwimmen) return;
          if (this.game === 'schafkopf') {
            const names = this.room.names();
            this.humans = new Set(names);
            this.wireSchafkopf(new SchafkopfHostCore(this.room, newOnlineSchafkopf(names, { rules: schafkopfRules(setup.rules), rounds: schafkopfRounds(setup.rounds), level: schafkopfLevel(setup.level), tips: setup.tips.length > 0 }), this.clock));
            return;
          }
          if (this.game === 'maumau') {
            const names = this.room.names();
            this.humans = new Set(names);
            this.wireMau(new MauHostCore(this.room, newMauTable(names, sanitizeMauOptions({ ...setup, games: setup.rounds })), this.clock));
            return;
          }
          if (this.game === 'stiche') {
            const names = this.room.names();
            this.humans = new Set(names);
            this.wireStiche(new StHostCore(this.room, newStTable(names, sanitizeOptions(setup.rules)), this.clock));
            return;
          }
          if (this.game === 'schwimmen') {
            const names = this.room.names();
            if (names.length < 2) return;
            this.humans = new Set(names);
            const table = { seats: sanitizeSeats(setup.seats, names.length), level: sanitizeLevel(setup.level), rules: sanitizeRules(setup.rules) };
            this.wireSchwimmen(new SchwimmenHostCore(this.room, newOnlineMatch(names, table), this.clock));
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
      { remoteHost: true, ...(game ? { game, maxPlayers: CARD_GAMES[game].maxPlayers } : {}), notify: { push, timer: { set: (f, ms) => clock.set(f, ms), clear: (id) => clock.clear(id) } } },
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

  private wireMau(mau: MauHostCore) {
    mau.subscribe(() => this.scheduleSave());
    this.mau = mau;
    this.scheduleSave();
  }

  private wireStiche(stiche: StHostCore) {
    stiche.subscribe(() => this.scheduleSave());
    this.stiche = stiche;
    this.scheduleSave();
  }

  private wireSchwimmen(schwimmen: SchwimmenHostCore) {
    schwimmen.subscribe(() => this.scheduleSave());
    this.schwimmen = schwimmen;
    this.scheduleSave();
  }

  private wire(core: HostCore) {
    core.onSessionFinished = (t) => {
      const s = unbookedPart(t.session);
      if (ratedSession(s)) this.report(s.players, (i) => ratingKey(s.players[i]!), { totals: [...s.totals], deals: dealsPlayed(s), shares: ownShares(s) });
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

  /** Stand zum Speichern, auch im Warteraum; null, solange niemand am Tisch sitzt. */
  snapshot(): SavedSecret | null {
    const base = { v: 1 as const, room: this.room.snapshot(), humans: [...this.humans], ...(this.empty ? { seen: this.lastSeen } : {}) };
    if (this.skat) return { ...base, game: 'skat', skat: this.skat.snapshot() };
    if (this.bauern) return { ...base, game: 'bauernskat', bauern: this.bauern.snapshot() };
    if (this.schafkopf) return { ...base, game: 'schafkopf', schafkopf: this.schafkopf.snapshot() };
    if (this.mau) return { ...base, game: 'maumau', mau: this.mau.snapshot() };
    if (this.stiche) return { ...base, game: 'stiche', stiche: this.stiche.snapshot() };
    if (this.schwimmen) return { ...base, game: 'schwimmen', schwimmen: this.schwimmen.snapshot() };
    if (this.core) return { ...base, core: this.core.snapshot() };
    return this.room.players.length ? { ...base, ...(this.game ? { game: this.game } : {}) } : null;
  }

  /** Gespeicherten Tisch fortsetzen: Alle Teilnehmer kommen mit ihrem Kennzeichen an ihren Platz zurück. */
  static restore(saved: SavedSecret, clock: CoreClock, onGame?: (g: FinishedGame) => void, push?: RoomNotify['push'], save?: (s: SavedSecret) => void): SecretTable {
    if (saved?.v !== 1) throw new Error('Unbekannter Tischstand');
    const t = new SecretTable(clock, onGame, push, save, saved.game);
    // Die Zeit ohne Verbindung läuft über den Neustart weiter, sonst würde ein verlassener Tisch nie geräumt.
    t.lastSeen = saved.seen ?? clock.now();
    t.room.restore(saved.room, clock.now() - t.lastSeen);
    t.humans = new Set(saved.humans);
    if (!saved.room.started) t.scheduleSave();
    else if (saved.game === 'skat') t.wireSkat(SkatHostCore.restore(t.room, saved.skat!, clock));
    else if (saved.game === 'bauernskat') t.wireBauern(BauernHostCore.restore(t.room, saved.bauern!, clock));
    else if (saved.game === 'schafkopf') t.wireSchafkopf(SchafkopfHostCore.restore(t.room, saved.schafkopf!, clock));
    else if (saved.game === 'maumau') t.wireMau(MauHostCore.restore(t.room, saved.mau!, clock));
    else if (saved.game === 'stiche') t.wireStiche(StHostCore.restore(t.room, saved.stiche!, clock));
    else if (saved.game === 'schwimmen') t.wireSchwimmen(SchwimmenHostCore.restore(t.room, saved.schwimmen!, clock));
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
          if (this.empty) this.scheduleSave();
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
    this.mau?.stop();
    this.stiche?.stop();
    this.schwimmen?.stop();
    if (this.saveTimer !== null) this.clock.clear(this.saveTimer);
    this.saveTimer = null;
    this.save = undefined;
  }
}
