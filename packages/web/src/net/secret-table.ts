import { PLAYER_COUNT_RANGE, dealsPlayed, ownShares, ratedSession, ratingKey, unbookedPart } from '@doppelkopf/engine';
import { ratedSession as ratedSkat, unbookedPart as unbookedSkat } from '@doppelkopf/skat-engine';
import { HostRoom, type RoomHandlers, type RoomNotify, type SavedRoom } from './room';
import { type CoreClock, HostCore, type SavedCore } from './host-core';
import type { Stammtisch } from './stammtisch';
import { type DealFacts, type RoundDetails, dokoDeals, roundDetails } from './round-details';
import type { TurnierTisch } from './turnier-table';
import { type Link, buffered } from './transport';
import { CARD_GAMES, type CardGame, type TableGame } from './protocol';
import { type CardTable, type HostField, type ServerHosts, type Standing, ofSession, restoreCardTable, startCardTable } from './server-games';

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

/** Eine beendete Runde am Stammtisch, für dessen Statistik: alle Spiele, auch mit Computern und Gästen. */
export interface StammtischRound {
  id: string;
  game: TableGame;
  /** Gespielte Spiele. */
  deals: number;
  /** Punkte: mehr ist besser (bei Mau-Mau und Rommé sind es Minuspunkte, bei Schwimmen und Dog 1 für die Sieger). */
  players: { name: string; account: string | null; computer: boolean; points: number }[];
  /** Soli, Duos und einzelne Spiele für die Bestenliste, soweit das Spiel sie kennt. Nummern wie in `players`. */
  details?: RoundDetails;
}

/** Gespeicherter Server-Tisch. Im Warteraum fehlt der Spielstand noch (`room.started` false). */
export interface SavedSecret extends Partial<{ [F in HostField]: ReturnType<ServerHosts[F]['snapshot']> }> {
  v: 1;
  /** Ein anderes Spiel als Doppelkopf (dann steht der Stand im Feld dieses Spiels). */
  game?: CardGame;
  room: SavedRoom;
  core?: SavedCore;
  /** Namen der Menschen (Schlüssel für die Rangliste), auch wenn gerade ein Computer für sie zieht. */
  humans: string[];
  /** Stammtisch: was für die Statistik schon gezählt ist (nach „Doch weiterspielen“ zählt nur das Neue). */
  counted?: Counted | null;
  /** Seit wann niemand mehr verbunden ist (fehlt: jemand war verbunden). */
  seen?: number;
}

interface Counted {
  points: number[];
  deals: number;
  /** Die Runde ist gerade zu Ende und gezählt. */
  done: boolean;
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
  /** Tisch eines anderen Spiels. Nur Skat zählt davon für die Rangliste. */
  private card: CardTable | null = null;
  private links = 0;
  lastSeen: number;
  private humans = new Set<string>();
  private saveTimer: unknown = null;
  /** Der wartende Tisch wurde geschlossen: Wer eröffnet hat, ist gegangen. */
  onClosed?: () => void;
  /** Stammtisch: eine Runde ist zu Ende. */
  onRound?: (r: StammtischRound) => void;
  /** Turnier: Die Runde an diesem Tisch ist zu Ende. Punkte je Gesetztem, der mitgespielt hat. */
  onResult?: (points: Record<string, number>) => void;
  /** Stammtisch: wer gerade verbunden ist und ob gespielt wird (nur bei Änderungen). */
  onHere?: (names: string[], playing: boolean) => void;
  private hereSent = '';
  private counted: Counted | null = null;
  private lobbyHandlers: RoomHandlers;

  constructor(
    private clock: CoreClock,
    private onGame?: (g: FinishedGame) => void,
    /** Benachrichtigungen (Web Push über den Server), siehe server/push.ts. */
    push?: RoomNotify['push'],
    /** Stand speichern (gebündelt, höchstens alle 1,5 s), damit ein Update des Servers das Spiel nicht beendet. */
    private save?: (s: SavedSecret) => void,
    /** Welches Spiel (ohne Angabe Doppelkopf). */
    public game?: CardGame,
  ) {
    this.lastSeen = clock.now();
    this.lobbyHandlers = {
        lobby: () => this.scheduleSave(),
        closed: () => this.onClosed?.(),
        start: (setup) => {
          if (this.core || this.card) return;
          if (this.game) {
            const names = this.room.names();
            const card = startCardTable(this.game, this.room, names, setup, this.clock);
            if (!card) return;
            this.humans = new Set(names);
            return this.wireCard(card);
          }
          const core = HostCore.start(this.room, setup, this.clock);
          // Menschen behalten ihren Namen als Schlüssel, auch wenn kurz ein Computer für sie zieht.
          this.humans = new Set(core.table.session.players.filter((p) => !p.computer).map((p) => p.name));
          this.wire(core);
        },
        setGame: (g) => {
          this.game = g;
          this.room.game = g;
          this.room.maxPlayers = g ? CARD_GAMES[g].maxPlayers : PLAYER_COUNT_RANGE.max;
        },
      };
    this.room = new HostRoom(
      '',
      this.lobbyHandlers,
      { remoteHost: true, ...(game ? { game, maxPlayers: CARD_GAMES[game].maxPlayers } : {}), notify: { push, timer: { set: (f, ms) => clock.set(f, ms), clear: (id) => clock.clear(id) } } },
    );
    this.room.onSeated = (name) => void this.humans.add(name);
  }

  private host<F extends HostField>(field: F): ServerHosts[F] | null {
    return this.card?.field === field ? (this.card.host as ServerHosts[F]) : null;
  }
  get skat() {
    return this.host('skat');
  }
  get bauern() {
    return this.host('bauern');
  }
  get schafkopf() {
    return this.host('schafkopf');
  }
  get mau() {
    return this.host('mau');
  }
  get stiche() {
    return this.host('stiche');
  }
  get schwimmen() {
    return this.host('schwimmen');
  }
  get romme() {
    return this.host('romme');
  }
  get dog() {
    return this.host('dog');
  }

  // ---------- Stammtisch ----------

  /** Diesen Tisch zum Stammtisch machen (gleich nach dem Anlegen oder Wiederherstellen). */
  setStammtisch(s: Stammtisch) {
    this.room.stammtisch = s;
    this.room.isDone = () => this.finished;
    this.room.renew = () => this.renew();
    this.reportHere();
  }

  /** Diesen Tisch zum Turniertisch machen (gleich nach dem Anlegen oder Wiederherstellen). */
  setTurnier(t: TurnierTisch) {
    this.room.turnier = t;
    this.room.isDone = () => this.finished;
  }

  /** Stand der laufenden Partie, gleich für alle Spiele. */
  private standing(): Standing | null {
    if (this.core) return ofSession(this.core.table.session, dealsPlayed(this.core.table.session));
    return this.card?.standing() ?? null;
  }

  /** Die einzelnen Spiele der Partie für die Bestenliste, gezählt wie `deals` in `standing`. */
  private dealFacts(): DealFacts[] | null {
    return this.core ? dokoDeals(this.core.table.session) : (this.card?.facts() ?? null);
  }

  get finished(): boolean {
    return !!this.standing()?.finished;
  }

  /** Nach jeder Änderung: eine eben beendete Runde für die Statistik melden. */
  private countRound() {
    const s = this.standing();
    const table = this.room.stammtisch;
    if (!s || (!table && !this.room.turnier)) return;
    if (!s.finished) {
      // Schwimmen und Dog zählen jede Partie einzeln, bei den anderen läuft der Punktestand weiter.
      if (this.counted?.done) this.counted = this.card?.single ? null : { ...this.counted, done: false };
      return;
    }
    if (this.counted?.done) return;
    const before = this.counted;
    this.counted = { points: [...s.points], deals: s.deals, done: true };
    const deals = s.deals - (before?.deals ?? 0);
    if (!table) return this.onResult?.(Object.fromEntries(this.room.players.flatMap((p, i) => (p.entrant && s.points[i] !== undefined ? [[p.entrant, s.points[i]]] : []))));
    if (deals <= 0) return;
    const accounts = this.room.accounts();
    const facts = this.dealFacts();
    this.onRound?.({
      id: table.info.id,
      game: this.game ?? 'doppelkopf',
      deals,
      players: s.players.map((p, i) => ({ name: p.name, account: accounts[i] ?? null, computer: !this.humans.has(p.name), points: s.points[i]! - (before?.points[i] ?? 0) })),
      ...(facts ? { details: roundDetails(facts.slice(before?.deals ?? 0), s.players.length) } : {}),
    });
  }

  private reportHere() {
    if (!this.room.stammtisch) return;
    const names = this.room.players.filter((p) => p.link).map((p) => p.name);
    const playing = this.room.started && !this.finished;
    const now = JSON.stringify([names, playing]);
    if (now === this.hereSent) return;
    this.hereSent = now;
    this.onHere?.(names, playing);
  }

  /** Runde zu Ende: zurück in den Warteraum, damit gleich die nächste beginnen kann. */
  private renew(): boolean {
    if (!this.room.stammtisch || !this.finished) return false;
    this.stopCores();
    this.core = this.card = null;
    this.humans = new Set();
    this.counted = null;
    this.room.reopen(this.lobbyHandlers);
    return true;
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

  private wireCard(card: CardTable) {
    card.host.subscribe(() => this.scheduleSave());
    this.card = card;
    if (this.skat) this.rateSkat(this.skat);
    this.scheduleSave();
  }

  /** Skat zählt für die Rangliste. */
  private rateSkat(skat: ServerHosts['skat']) {
    skat.onSessionFinished = (t) => {
      // Nach „Doch weiterspielen“ nur die neuen Spiele werten.
      const s = unbookedSkat(t.session);
      if (!ratedSkat({ games: s.games, players: s.players.map((p) => ({ ...p, computer: !this.humans.has(p.name) })) })) return;
      const games = s.games.length;
      const stood = (t.standInGames ?? []).map((n, i) => n - (t.bookedStandInGames?.[i] ?? 0));
      this.report(s.players, (i) => `Computer (${t.levels[i - 1] ?? 'mittel'})`, {
        game: 'skat',
        totals: [...s.totals],
        deals: s.games.filter((g) => g.report.result.type !== 'eingepasst').length,
        shares: s.players.map((_, i) => (games ? Math.max(0, games - (stood[i] ?? 0)) / games : 1)),
      });
    };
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
    this.countRound();
    this.reportHere();
    if (!this.save || this.saveTimer !== null) return;
    this.saveTimer = this.clock.set(() => {
      this.saveTimer = null;
      const snap = this.snapshot();
      if (snap) this.save?.(snap);
    }, SAVE_DELAY_MS);
  }

  /** Stand zum Speichern, auch im Warteraum; null, solange niemand am Tisch sitzt. */
  snapshot(): SavedSecret | null {
    const base = { v: 1 as const, room: this.room.snapshot(), humans: [...this.humans], ...(this.counted ? { counted: this.counted } : {}), ...(this.empty ? { seen: this.lastSeen } : {}) };
    if (this.card) return { ...base, game: this.card.game, [this.card.field]: this.card.host.snapshot() };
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
    t.counted = saved.counted ?? null;
    if (!saved.room.started) t.scheduleSave();
    else if (saved.game) t.wireCard(restoreCardTable(saved.game, t.room, saved, clock));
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
          this.reportHere();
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

  private stopCores() {
    this.core?.stop();
    this.card?.host.stop();
  }

  stop() {
    this.stopCores();
    if (this.saveTimer !== null) this.clock.clear(this.saveTimer);
    this.saveTimer = null;
    this.save = undefined;
  }
}
