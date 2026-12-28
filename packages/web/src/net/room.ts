import { type BotLevel, BOT_LEVELS, type BotStyle, BOT_STYLES, type GameAction, PLAYER_COUNT_RANGE, type QuitChoice } from '@doppelkopf/engine';
import { type Figure, cleanFigure } from '../figure';
import type { OnlineSetup } from '../table-logic';
import type { TableView } from './redact';
import type { Link } from './transport';
import { type BotVote, EXTRA_SEAT, type CardGame, type ChatMsg, type JoinInfo, type JoinVote, type LevelVote, type Look, type TurnierTag, type WatchInfo, CARD_GAMES, QUICK_EMOJIS, type ToClient, type ToHost, cleanChat } from './protocol';
import type { PushKind } from './push-texts';
import type { SeatInfo } from './take-over';
import { NOT_HERE_TEXT, type TurnierTisch } from './turnier-table';
import type { TableLook } from './table-look';
import { CLOSED_TEXT, type Stammtisch, type StammtischInfo, startOf, startProblem, toCardGame } from './stammtisch';

export interface RoomPlayer {
  name: string;
  token: string;
  /** Nur am Server-Tisch: Anmeldecode des Spielerkontos (für die Rangliste). */
  account?: string;
  /** Nur am Stammtisch: Mitglied der Gruppe (vom Server geprüft). */
  member?: boolean;
  /** Nur am Turniertisch: Konto-Nummer des Gesetzten (vom Server geprüft). */
  entrant?: string;
  link: Link | null;
  /** Benachrichtigungen: Nummer des Push-Abos beim Server (Web Push). */
  push?: string;
  /** Benachrichtigungen: Die App zeigt selbst eine Meldung, solange die Verbindung steht. */
  nudge?: boolean;
  /** Seite/App liegt im Hintergrund. */
  away?: boolean;
  /** Schon benachrichtigt; erst wieder, wenn der Spieler zurück am Tisch war. */
  notified?: boolean;
  /** „Kurz weg“: Ein Computer spielt auf eigenen Wunsch für ihn, bis er „Ich bin zurück“ drückt. */
  brb?: boolean;
  /** Figur aus seinem Profil, für das Siegertreppchen. */
  figure?: Figure | null;
  /** Kürzel des Spielerkontos, wie das Gerät es meldet. */
  tag?: string;
}

/** Benachrichtigungen vom Tisch aus (alles freiwillig, ohne Angabe passiert nichts). */
export interface RoomNotify {
  /** Web Push an die Abo-Nummer schicken (über den eigenen Server). */
  push?: (pushId: string, kind: PushKind) => void;
  /** Gastgeber am eigenen Gerät ohne Web Push: Meldung der App selbst zeigen. */
  self?: (kind: PushKind) => void;
  /** So lange muss man im Hintergrund am Zug sein, bevor gemeldet wird (Standard 15 s). */
  delayMs?: number;
  timer?: { set(f: () => void, ms: number): unknown; clear(id: unknown): void };
}

const pushIdOf = (x: unknown): string | undefined => (typeof x === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(x) ? x : undefined);

const cleanName = (x: unknown): string => String(x ?? '').slice(0, 20).trim() || 'Gast';
/** Größter Tisch aller Spiele (Schwimmen: neun). */
const MAX_SEATS = Math.max(PLAYER_COUNT_RANGE.max, ...Object.values(CARD_GAMES).map((g) => g.maxPlayers));
const isLook = (x: unknown): x is Look => x === 'all' || (Number.isInteger(x) && (x as number) >= 0 && (x as number) < MAX_SEATS);

/** Was der Raum weitergibt. Alles freiwillig: Im Warteraum hört nur `lobby`, das Spiel meldet beim Start seine eigenen Handler an. */
export interface RoomHandlers {
  lobby?(names: string[]): void;
  act?(player: number, action: GameAction): void;
  ready?(player: number, game: number): void;
  /** Hausregel Revanche: dieselben Karten noch einmal (true) oder doch nicht. */
  rematch?(player: number, game: number, on: boolean): void;
  quit?(player: number, wanted: boolean): void;
  vote?(player: number, choice: QuitChoice): void;
  withdraw?(player: number): void;
  /** Nach dem Rundenende: Teilnehmer möchte noch so viele Runden weiterspielen (0 = doch nicht). */
  more?(player: number, rounds: number): void;
  /** Verbindung eines Mitspielers ist weg (false) oder wieder da (true). */
  presence?(player: number, online: boolean): void;
  /** Alle haben zugestimmt: Für diesen Spieler zieht ein Computer, bis er zurück ist. */
  replace?(player: number): void;
  /** Computer, deren Spielstärke man ändern kann (keine Vertretungen für Menschen). */
  computers?(): number[];
  /** Alle haben zugestimmt: Spielstärke ändern (`target` -1 = alle Computer aus `computers()`). */
  setLevel?(target: number, level: BotLevel): void;
  /** Alle Plätze am laufenden Tisch: vorn die Teilnehmer des Raums, dahinter die Computer. */
  seats?(): SeatInfo[];
  /** Ein neuer Mensch übernimmt den Platz dieses Computers (er steht schon in `players`). */
  take?(player: number, name: string): void;
  /** So viele Menschen können zusätzlich dazukommen, wenn kein Platz frei ist und alle zustimmen (fehlt: keiner). */
  extra?(): number;
  /** Ginge das jetzt? Sonst wartet er noch ein Spiel. */
  mayAdd?(): boolean;
  /** Ein neuer Mensch bekommt einen zusätzlichen Platz ganz hinten (er steht schon in `players`). */
  add?(name: string): void;
  /** Nur am Server-Tisch, im Warteraum: Wer eröffnet hat, ist gegangen; der Tisch ist zu. */
  closed?(): void;
  /** Stammtisch: Beschlossen ist ein anderes Spiel. */
  setGame?(game: CardGame | undefined): void;
  /** Nur am Server-Tisch: Teilnehmer 0 startet das Spiel. */
  start?(setup: StartSetup): void;
}

/** Einstellungen aus der Startnachricht an den Server-Tisch, soweit hier schon geprüft. Regeln und Stufe prüft das jeweilige Spiel. */
export interface StartSetup extends OnlineSetup {
  /** Nur Skat: Tischform (zu dritt, zu fünft). */
  variant?: unknown;
}

/** Teilnehmer-Nummern aus einer Nachricht, alles andere fällt weg. */
const playerList = (x: unknown): number[] => (Array.isArray(x) ? x.filter((p) => Number.isInteger(p) && p >= 0 && p < PLAYER_COUNT_RANGE.max) : []);

/** Ein Zuschauer: kein Teilnehmer, wird nie gebraucht und kann nichts am Tisch auslösen. */
export interface RoomWatcher {
  name: string;
  token: string;
  link: Link;
  look: Look;
}

const cleanTag = (x: unknown): string | undefined => (typeof x === 'string' && /^\w{1,20}$/.test(x) ? x : undefined);

/** Was beim Hinsetzen neben Name und Kennzeichen mitkommt. */
type SeatExtra = Pick<RoomPlayer, 'push' | 'nudge' | 'away' | 'entrant' | 'figure' | 'tag'>;

/** Möchte am laufenden Tisch einsteigen und wartet auf einen Computerplatz (vielleicht schaut er solange zu). */
interface RoomJoiner extends SeatExtra {
  name: string;
  token: string;
  link: Link;
  /** Die anderen haben den sofortigen Einstieg in diesem Spiel abgelehnt. */
  refused?: boolean;
  /** Zuletzt geschickter Stand (`waiting`), damit nicht jeder Zug am Tisch eine Nachricht auslöst. */
  sent?: string;
}

/** So viele können höchstens gleichzeitig zuschauen. */
export const MAX_WATCHERS = 10;

/**
 * Server-Tisch im Warteraum: So lange bleibt der Platz frei, wenn die Verbindung abbricht (Handy kurz in einer anderen
 * App, etwa um den Link zu verschicken, oder Update des Servers). Wer eröffnet hat, bekommt mehr Zeit; kommt er nicht
 * wieder, schließt der Tisch, denn nur er kann starten.
 */
export const SEAT_HOLD_MS = 30_000;
export const OPENER_HOLD_MS = 10 * 60_000;

/** Gespeicherter Raum (ohne Verbindungen). */
export interface SavedRoom {
  players: Omit<RoomPlayer, 'link' | 'away' | 'notified' | 'member'>[];
  started: boolean;
  /** Zuschauer nicht erlaubt (fehlt: erlaubt). Die Zuschauer selbst melden sich nach einem Neustart neu. */
  noWatching?: boolean;
}

/**
 * Der Raum des Gastgebers: wer am Tisch sitzt (Index 0 ist der Gastgeber), wer verbunden ist, und
 * das Weiterreichen der Nachrichten. Nach dem Start kommt nur noch zurück, wer schon mitspielt
 * (erkannt an seinem Kennzeichen), etwa nach einem Verbindungsabbruch.
 */
export class HostRoom {
  players: RoomPlayer[];
  started = false;
  /** Letzter Stand je Teilnehmer, für Rückkehrer. */
  private last = new Map<number, ToClient>();

  /**
   * `remoteHost`: Der Tisch läuft auf dem Server; auch Teilnehmer 0 (wer den Tisch eröffnet hat) ist
   * nur verbunden und bekommt wie alle anderen nur seine eigene Sicht.
   */
  readonly remoteHost: boolean;
  /** Plätze am Tisch (Doppelkopf 7, ab 5 wird reihum ausgesetzt; Skat 5, Bauernskat 2, Mau-Mau 6). */
  maxPlayers: number;
  /** Welches Spiel hier läuft (ohne Angabe: Doppelkopf). Geht mit an die Mitspieler. */
  game?: CardGame;
  /** Fester Tisch einer Gruppe (nur am Server): öffnet sich von selbst, Spiel und Regeln per Abstimmung. */
  stammtisch: Stammtisch | null = null;
  /** Tisch in einem Turnier (nur am Server): Platz nehmen nur die Gesetzten, es geht von selbst los. */
  turnier: TurnierTisch | null = null;
  /** Stammtisch: Ist die Runde zu Ende, und zurück in den Warteraum (liefert, ob das ging). */
  isDone?: () => boolean;
  renew?: () => boolean;
  /** Jemand ist am laufenden Tisch eingestiegen (Server-Tisch: zählt ab jetzt als Mensch). */
  onSeated?: (name: string) => void;

  constructor(
    hostName: string,
    private handlers: RoomHandlers,
    opts: { remoteHost?: boolean; notify?: RoomNotify; maxPlayers?: number; game?: CardGame } = {},
  ) {
    this.remoteHost = !!opts.remoteHost;
    this.maxPlayers = opts.maxPlayers ?? PLAYER_COUNT_RANGE.max;
    this.game = opts.game;
    this.notify = opts.notify ?? {};
    this.players = this.remoteHost ? [] : [{ name: hostName, token: 'host', link: null }];
  }

  /** Erster Platz, der über eine Verbindung besetzt werden kann. */
  private get firstRemote() {
    return this.remoteHost ? 0 : 1;
  }

  /** Teilnehmer und Stand des Raums zum Speichern (Server-Tisch übersteht so ein Update des Servers). */
  snapshot(): SavedRoom {
    return {
      players: this.players.map(({ name, token, account, entrant, push, nudge, brb, figure, tag }) => ({ name, token, ...(tag ? { tag } : {}), ...(figure ? { figure } : {}), ...(account ? { account } : {}), ...(entrant ? { entrant } : {}), ...(push ? { push } : {}), ...(nudge ? { nudge } : {}), ...(brb ? { brb } : {}) })),
      started: this.started,
      ...(this.watchAllowed ? {} : { noWatching: true }),
    };
  }

  /**
   * Gespeicherten Raum übernehmen: alle Teilnehmer gelten als getrennt, bis sie sich mit ihrem Kennzeichen zurückmelden.
   * `goneMs`: so lange war beim Speichern schon niemand mehr verbunden.
   */
  restore(s: SavedRoom, goneMs = 0) {
    this.players = s.players.map((p) => ({ ...p, link: null }));
    this.started = s.started;
    this.watchAllowed = !s.noWatching;
    if (!this.started) for (const p of [...this.players]) this.holdSeat(p, goneMs);
  }

  setHandlers(h: RoomHandlers) {
    this.handlers = h;
  }

  names(): string[] {
    return this.players.map((p) => p.name);
  }

  /** Gewählte Figuren je Teilnehmer (die Computer dahinter fehlen); undefined, solange niemand eine hat. */
  figures(): (Figure | null)[] | undefined {
    return this.players.some((p) => p.figure) ? this.players.map((p) => p.figure ?? null) : undefined;
  }

  /** Kürzel der Spielerkonten je Teilnehmer; undefined, solange niemand eins hat. */
  tags(): (string | null)[] | undefined {
    return this.players.some((p) => p.tag) ? this.players.map((p) => p.tag ?? null) : undefined;
  }

  private setFigure(player: number, figure: Figure | null) {
    this.players[player]!.figure = figure;
    if (this.started) this.sendMeta();
  }

  /** Anmeldecodes je Teilnehmer (nur am Server-Tisch bekannt). */
  accounts(): (string | null)[] {
    return this.players.map((p) => p.account ?? null);
  }

  attach(link: Link): void {
    let greeted = false;
    let gone = false;
    // Der Platz wird jedes Mal neu nachgeschlagen: In der Wartephase rücken die Plätze nach.
    const me = () => this.players.findIndex((p, i) => i >= this.firstRemote && p.link === link);
    link.onMessage((raw) => {
      const m = raw as ToHost;
      if (!m || typeof m !== 'object') return;
      if (!greeted) {
        if (m.t !== 'hello') return;
        greeted = true;
        const token = String(m.token ?? '');
        const extra = { push: pushIdOf(m.push), nudge: !!m.nudge, away: !!m.away, figure: cleanFigure(m.figure), tag: cleanTag(m.tag) };
        const enter = () => {
          if (m.watch && this.watch(link, cleanName(m.name), token, m.look)) return;
          this.join(link, cleanName(m.name), token, extra);
        };
        if (this.turnier && !(token && this.players.some((p) => p.token === token)))
          return void this.turnier.entrant(link.account).then(
            (who) => {
              if (gone) return;
              if (who) this.seatEntrant(link, who, token, extra);
              else if (m.watch) enter();
              else this.refuse(link, NOT_HERE_TEXT, this.watchAllowed);
            },
            () => gone || this.refuse(link, 'Der Server konnte dein Konto gerade nicht prüfen. Versuche es noch einmal.'),
          );
        // Geschlossener Stammtisch: Wer hier noch keinen Platz hat, muss Mitglied sein.
        if (!this.stammtisch?.info.closed || (token && this.players.some((p) => p.token === token))) return enter();
        void this.stammtisch.admits(link.account).then((yes) => {
          if (gone) return;
          if (yes) enter();
          else this.refuse(link, CLOSED_TEXT);
        });
        return;
      }
      const watcher = this.watchers.find((w) => w.link === link);
      if (watcher) return this.fromWatcher(watcher, m);
      const joiner = this.joiners.find((j) => j.link === link);
      if (joiner) return this.fromJoiner(joiner, m);
      const player = me();
      if (player < 0) return;
      switch (m.t) {
        case 'leave':
          if (this.remoteHost && !this.started) this.dropSeat(player);
          return;
        case 'propose':
          if (!this.started && this.stammtisch?.propose(this.players[player]!, m.game, m.setup)) {
            this.lobbyChanged();
            this.recheckMembers();
          }
          return;
        case 'proposevote':
          if (this.started || !this.stammtisch) return;
          this.stammtisch.vote(this.players[player]!, !!m.yes);
          this.recheckMembers();
          return this.lobbyChanged();
        case 'close':
          if (!this.started && this.stammtisch?.close(this.players[player]!, !!m.on)) this.sendLobby();
          return;
        case 'tablelook':
          if (!this.started && this.stammtisch?.setLook(this.players[player]!, m.look)) this.sendLobby();
          return;
        case 'switch':
          if (!this.started && this.stammtisch?.switch(this.players[player]!, m.what, !!m.on)) this.lobbyChanged();
          return;
        case 'again':
          this.renew?.();
          return;
        case 'watching':
          if (this.remoteHost && player === 0) this.setWatchAllowed(!!m.on);
          return;
        case 'sync':
          return this.sync(player);
        case 'act':
          return this.handlers.act?.(player, m.action);
        case 'ready':
          return this.handlers.ready?.(player, m.game);
        case 'rematch':
          return this.handlers.rematch?.(player, m.game, !!m.on);
        case 'quit':
          return this.handlers.quit?.(player, !!m.wanted);
        case 'vote':
          return this.handlers.vote?.(player, m.choice === 'sofort' ? 'sofort' : 'volle-runden');
        case 'withdraw':
          return this.handlers.withdraw?.(player);
        case 'more':
          // Im Turnier hat jeder Tisch gleich viele Spiele.
          return this.turnier ? undefined : this.handlers.more?.(player, Number(m.rounds) || 0);
        case 'emoji':
          return this.emoji(player, String(m.e ?? ''));
        case 'chat':
          return void this.chat(player, m.text, Date.now(), m.n);
        case 'botvote':
          return this.botVoteFrom(player, Number(m.target), !!m.yes);
        case 'joinvote':
          return this.joinVoteFrom(player, !!m.yes);
        case 'brb':
          return this.brbFrom(player, !!m.on);
        case 'levelvote':
          return this.levelVoteFrom(player, Number(m.target), m.level, !!m.yes);
        case 'away':
          return this.setAway(player, !!m.away);
        case 'push': {
          const p = this.players[player]!;
          p.push = pushIdOf(m.push);
          p.nudge = !!m.nudge;
          return this.recheck(player);
        }
        case 'figure':
          return this.setFigure(player, cleanFigure(m.figure));
        case 'start':
          if (this.stammtisch) return this.startStammtisch();
          if (this.turnier) return this.startTurnier();
          if (!this.remoteHost || player !== 0 || this.started) return;
          return this.handlers.start?.({
            // Bei Bauernskat, Mau-Mau und Rommé heißt 0 „ohne Ende“.
            rounds: (this.game === 'bauernskat' || this.game === 'maumau' || this.game === 'romme') && m.rounds === 0 ? 0 : Number(m.rounds) || 4,
            seats: Number(m.seats) || undefined,
            level: m.level,
            style: BOT_STYLES.includes(m.style as BotStyle) ? (m.style as BotStyle) : 'normal',
            winChance: playerList(m.winChance),
            tips: playerList(m.tips),
            moveTime: Number(m.moveTime) || 0,
            rules: m.rules,
            variant: m.variant,
          });
      }
    });
    link.onClose(() => {
      gone = true;
      this.dropJoiner(link);
      if (this.watchers.some((w) => w.link === link)) {
        this.watchers = this.watchers.filter((w) => w.link !== link);
        return this.watchersChanged();
      }
      const player = me();
      if (player < 0) return;
      if (!this.started) {
        const p = this.players[player]!;
        if (!this.remoteHost) return this.dropSeat(player);
        p.link = null;
        this.holdSeat(p);
      } else {
        this.players[player]!.link = null;
        // Wer geht, zählt bei einer laufenden Abstimmung nicht mehr mit.
        if (this.botVote) this.botVoteCheck();
        if (this.levelVote) this.levelVoteCheck();
        this.handlers.presence?.(player, false);
        this.recheck(player);
      }
    });
  }

  /** Wartephase: austragen, die anderen rücken nach. Geht am Server-Tisch, wer eröffnet hat, schließt der Tisch. */
  private dropSeat(player: number) {
    if (this.remoteHost && player === 0 && !this.hasOwnRules) return this.closeTable('Wer den Tisch eröffnet hat, ist gegangen. Der Tisch ist geschlossen.');
    this.players.splice(player, 1);
    this.players.forEach((p, i) => i >= this.firstRemote && p.link?.send({ t: 'welcome', player: i, ...this.gameTag() } satisfies ToClient));
    this.lobbyChanged();
  }

  /** Platz im Warteraum freihalten; danach zählt der Spieler als gegangen, wenn er nicht wieder verbunden ist. */
  private holdSeat(p: RoomPlayer, goneMs = 0) {
    const since = {};
    this.holds.set(p, since);
    this.timer.set(
      () => {
        // Inzwischen zurück (und vielleicht wieder weg, dann läuft eine neue Frist)?
        if (this.started || p.link || this.holds.get(p) !== since) return;
        const player = this.players.indexOf(p);
        if (player >= 0) this.dropSeat(player);
      },
      Math.max(0, (this.players[0] === p && !this.hasOwnRules ? OPENER_HOLD_MS : SEAT_HOLD_MS) - goneMs),
    );
  }
  private holds = new WeakMap<RoomPlayer, object>();

  // ---------- Stammtisch ----------

  /** Warteraum hat sich geändert: am Stammtisch erst auszählen (vielleicht gilt jetzt ein anderes Spiel), dann allen schicken. */
  private lobbyChanged() {
    if (this.stammtisch?.settle(this.players) && toCardGame(this.stammtisch.info.game) !== this.game) this.handlers.setGame?.(toCardGame(this.stammtisch.info.game));
    this.sendLobby();
    if (this.turnier?.complete(this.players)) this.startTurnier();
  }

  /** Wer inzwischen aus dem Stammtisch entfernt wurde, sitzt nur noch als Gast da und hält keine Abstimmung mehr auf. */
  private recheckMembers() {
    for (const p of this.players) if (p.member) this.stammtisch?.verify(p, () => !this.started && this.lobbyChanged());
  }

  /** Name oder Aussehen des Stammtischs ist jetzt anders. Mitten im Spiel steht das Neue im nächsten Spielstand. */
  updateStammtisch({ name, look }: Pick<StammtischInfo, 'name' | 'look'>) {
    const st = this.stammtisch;
    if (!st || (st.info.name === name && JSON.stringify(st.info.look) === JSON.stringify(look))) return;
    st.info = { ...st.info, name, look };
    if (!this.started) this.sendLobby();
  }

  /** Stammtisch oder Turnier: Spiel und Regeln stehen fest, und niemand hat den Tisch „eröffnet“. */
  private get hasOwnRules() {
    return !!(this.stammtisch || this.turnier);
  }

  /** Jeder darf starten, denn die Einstellungen stehen fest. Mit denen, die gerade verbunden sind. */
  private startStammtisch() {
    const st = this.stammtisch!;
    const here = this.players.filter((p) => p.link);
    if (this.started || startProblem(st.info.game, here.length, st.setup)) return;
    if (here.length < this.players.length) {
      this.players = here;
      this.sendWelcomes();
    }
    st.drop();
    this.handlers.start?.(startOf(st.setup, st.info.game, this.names()));
  }

  // ---------- Turnier ----------

  /** Sobald alle Gesetzten da sind, sonst nach der Wartezeit auf Wunsch; für die Fehlenden spielen Computer, bis sie kommen. */
  private startTurnier() {
    const t = this.turnier!;
    if (this.started || !t.mayStart(this.players)) return;
    this.players = this.players.filter((p) => p.link);
    this.sendWelcomes();
    this.handlers.start?.(startOf(t.info.setup, t.info.game, this.names()));
  }

  /** Ein Gesetzter kommt mit einem neuen Gerät oder zum ersten Mal: Einen Platz gibt es für jeden nur einmal. */
  private seatEntrant(link: Link, who: { id: string; name: string }, token: string, extra: SeatExtra) {
    const old = this.players.find((p) => p.entrant === who.id);
    if (old) old.token = token;
    for (const j of this.joiners.filter((x) => x.entrant === who.id)) {
      this.dropJoiner(j.link);
      j.link.close();
    }
    this.join(link, who.name, token, { ...extra, entrant: who.id });
  }

  /** Nach dem Rundenende zurück in den Warteraum: Wer noch verbunden ist, sitzt schon wieder am Tisch. */
  reopen(handlers: RoomHandlers) {
    this.handlers = handlers;
    this.started = false;
    this.startAnnounced = false;
    this.last.clear();
    this.watchState = null;
    this.botVote = null;
    this.levelVote = null;
    this.joinAsk = null;
    this.granted.clear();
    this.denied.clear();
    this.over = undefined;
    this.chatLog = [];
    this.attention = new Map();
    for (const i of [...this.pending.keys()]) this.cancel(i);
    this.players = this.players.filter((p) => p.link);
    for (const p of this.players) p.brb = false;
    // Wer auf einen Platz gewartet hat, sitzt jetzt im Warteraum.
    const waiting = this.joiners;
    this.joiners = [];
    for (const j of waiting) {
      if (this.players.length < this.maxPlayers) this.admit(j);
      else if (!this.watchers.some((w) => w.link === j.link)) this.refuse(j.link, 'Der Tisch ist voll.');
    }
    this.sendWelcomes();
    this.sendLobby();
  }

  private sendWelcomes() {
    this.players.forEach((p, i) => p.link?.send({ t: 'welcome', player: i, ...this.gameTag() } satisfies ToClient));
  }

  private closeTable(text: string) {
    this.kickAll(text);
    this.players = [];
    this.watchers = [];
    this.handlers.closed?.();
  }

  // ---------- Zuschauer ----------

  /** Wer nur zuschaut. Das sehen alle am Tisch, auch wessen Karten jemand sieht. */
  watchers: RoomWatcher[] = [];
  /** Dürfen Freunde mit dem Code zuschauen? */
  watchAllowed = true;
  /** Letzter Spielstand für Zuschauer (deren Sicht entsteht erst beim Schicken). */
  private watchState: { viewOf: (look: Look) => TableView; ready: number[]; votes: number[] } | null = null;

  watchInfo(): Required<WatchInfo> {
    return { watchers: this.watchers.map(({ name, look }) => ({ name, look })), watchAllowed: this.watchAllowed };
  }

  /** Zuschauer erlauben oder nicht (dann gehen auch die, die gerade zuschauen). */
  setWatchAllowed(on: boolean) {
    if (on === this.watchAllowed) return;
    this.watchAllowed = on;
    const gone = on ? [] : this.watchers;
    if (!on) this.watchers = [];
    for (const w of gone) this.dropJoiner(w.link);
    for (const w of gone) this.refuse(w.link, 'An diesem Tisch sind keine Zuschauer mehr erlaubt.');
    this.watchersChanged();
  }

  private refuse(link: Link, text: string, mayWatch = false) {
    link.send({ t: 'bye', text, ...(mayWatch ? { mayWatch } : {}) } satisfies ToClient);
    link.close();
  }

  /** Als Zuschauer aufnehmen oder abweisen. Liefert false, wenn derjenige schon einen Platz am Tisch hat: Dann spielt er weiter. */
  private watch(link: Link, name: string, token: string, look: unknown): boolean {
    if (token && this.players.some((p, i) => i >= this.firstRemote && p.token === token)) return false;
    const known = token ? this.watchers.find((w) => w.token === token) : undefined;
    if (!this.watchAllowed) this.refuse(link, 'An diesem Tisch sind keine Zuschauer erlaubt.');
    else if (known) {
      const old = known.link;
      known.link = link;
      old.close();
      if (isLook(look)) known.look = look;
      this.welcomeWatcher(link);
    } else if (this.watchers.length >= MAX_WATCHERS) this.refuse(link, 'Es schauen schon genug Leute zu.');
    else {
      this.watchers.push({ name: this.freeName(name), token, link, look: isLook(look) ? look : 'all' });
      this.seen.add(token);
      this.welcomeWatcher(link);
    }
    return true;
  }

  private welcomeWatcher(link: Link) {
    link.send({ t: 'welcome', player: -1, ...this.gameTag() } satisfies ToClient);
    this.watchersChanged();
    if (this.chatLog.length) link.send({ t: 'chat', lines: this.chatLog } satisfies ToClient);
  }

  /** Zuschauer dürfen nur die Karten wechseln: kein Chat und keine Emojis, damit niemand etwas verrät. */
  private fromWatcher(w: RoomWatcher, m: ToHost) {
    if (m.t === 'look' && isLook(m.look) && m.look !== w.look) {
      w.look = m.look;
      this.watchersChanged();
    } else if (m.t === 'join') {
      if (!m.on) this.dropJoiner(w.link);
      else if (this.watcherSeats() > 0 && this.started && !this.isJoiner(w.link) && !(this.onlyExtra() && this.denied.has(w.token))) this.joiners.push({ name: w.name, token: w.token, link: w.link });
      this.watchersChanged();
    } else if (m.t === 'sync') this.sendWatcher(w); // „Karten neu laden“
  }

  /** Alle erfahren, wer zuschaut und wessen Karten er sieht. */
  private watchersChanged() {
    if (this.started && this.watchState) this.sendMeta();
    else this.sendLobby();
  }

  private sendWatcher(w: RoomWatcher) {
    const s = this.watchState;
    if (!s) return w.link.send(this.lobbyMsg());
    w.link.send({ t: 'state', table: s.viewOf(w.look), ready: s.ready, votes: s.votes, online: this.onlineList(), botVote: this.botVote, levelVote: this.levelVote, joins: this.joinInfo(), figures: this.figures(), tags: this.tags(), ...this.joiningOf(w), look: w.look, ...this.watchInfo(), ...(this.remoteHost ? { secret: true } : {}), ...this.tableTag() } satisfies ToClient);
  }

  private onlineList(): boolean[] {
    return this.players.map((_, i) => this.isOnline(i));
  }

  /** `except`: Platz des Computers, der gerade abgelöst wird; sein Name wird frei. */
  private freeName(name: string, except = -1): string {
    const taken = new Set([...this.players, ...this.watchers, ...this.joiners, ...this.seats().filter((_, i) => i !== except)].map((p) => p.name));
    let unique = name;
    for (let i = 2; taken.has(unique); i++) unique = `${name} ${i}`;
    return unique;
  }

  private join(link: Link, name: string, token: string, extra: SeatExtra = {}): void {
    const known = token ? this.players.findIndex((p, i) => i >= this.firstRemote && p.token === token) : -1;
    if (known >= 0) {
      const p = this.players[known]!;
      // Erst tauschen, dann schließen: Meldet sich die alte Verbindung dabei ab, gehört ihr der Platz schon nicht mehr.
      const old = p.link;
      p.link = link;
      old?.close();
      Object.assign(p, extra);
      if (!p.away) this.back(known);
      if (link.account) p.account = link.account;
      this.stammtisch?.verify(p, () => !this.started && this.lobbyChanged());
      link.send({ t: 'welcome', player: known, ...this.gameTag() } satisfies ToClient);
      if (this.started) {
        if (this.botVote?.target === known && !this.botVote.self) this.botVote = null;
        // Wer „kurz weg“ ist, bleibt vertreten, auch wenn die Verbindung zwischendurch neu aufgebaut wird.
        if (p.brb) this.sendMeta();
        else {
          this.trimJoiners(p.name);
          this.handlers.presence?.(known, true);
        }
        if (this.joinAsk) this.sendMeta();
        // Wer zurückkommt, stimmt bei einer laufenden Abstimmung über die Spielstärke mit.
        if (this.levelVote) this.levelVoteCheck();
        const last = this.last.get(known);
        if (last) link.send(last);
      } else this.lobbyChanged();
      if (this.chatLog.length) link.send({ t: 'chat', lines: this.chatLog } satisfies ToClient);
      return;
    }
    // Am Stammtisch ist die Runde vorbei: Wer jetzt kommt, setzt sich schon in den Warteraum.
    if (this.started && !this.renew?.()) {
      if (this.turnier && this.isDone?.()) return this.refuse(link, 'Die Runde ist an diesem Tisch schon zu Ende.');
      if (this.knock(link, name, token, extra)) return;
      const mayWatch = this.watchAllowed;
      return this.refuse(link, `Das Spiel läuft schon.${mayWatch ? ' Mit „Zuschauen“ kannst du trotzdem dabei sein.' : ''}`, mayWatch);
    }
    if (this.players.length >= this.maxPlayers) {
      return this.refuse(link, 'Der Tisch ist voll.');
    }
    const p: RoomPlayer = { name: this.freeName(name), token, link, ...extra, ...(link.account ? { account: link.account } : {}) };
    this.players.push(p);
    link.send({ t: 'welcome', player: this.players.length - 1, ...this.gameTag() } satisfies ToClient);
    this.lobbyChanged();
    this.stammtisch?.verify(p, () => !this.started && this.lobbyChanged());
  }

  // ---------- Einsteigen am laufenden Tisch ----------

  /** Wer auf einen Computerplatz wartet, in der Reihenfolge des Kommens. Beim nächsten Geben steigen alle ein. */
  private joiners: RoomJoiner[] = [];
  /** Wer davon gerade darum bittet, sofort mitzuspielen (`extra`: auf einem zusätzlichen Platz), und wer dafür ist. */
  private joinAsk: { who: RoomJoiner; yes: number[]; extra?: boolean } | null = null;
  /** Kennzeichen derer, die zusätzlich mitspielen dürfen, und derer, die der Tisch bis zum nächsten Geben abgelehnt hat. */
  private granted = new Set<string>();
  private denied = new Set<string>();
  /** War das Spiel beim letzten Stand zu Ende? */
  private over: boolean | undefined;
  /** Kennzeichen aller, die in diesem Spiel schon fremde Karten gesehen haben: Sie steigen erst beim nächsten Geben ein. */
  private seen = new Set<string>();

  private seats(): SeatInfo[] {
    return this.started ? (this.handlers.seats?.() ?? []) : [];
  }

  /**
   * Plätze, die ein Neuer übernehmen kann, in der Reihenfolge der Vergabe: Computer (sie sitzen immer hinter den Menschen)
   * und Menschen ohne Verbindung, die gerade vertreten werden und deren Platz das Spiel freigibt (`vacant`, nur Bauernskat).
   */
  private openSeats(): number[] {
    return this.seats().flatMap((s, i) => ((i < this.players.length ? s.vacant && !this.isOnline(i) : s.computer) ? [i] : []));
  }

  /** Wie viele davon noch niemandem versprochen sind. */
  private freeSeats(): number {
    return Math.max(0, this.openSeats().length + this.extraSeats() - this.joiners.length);
  }

  /** Zusätzliche Plätze, wenn alle am Tisch zustimmen; am Turniertisch keine. */
  private extraSeats(): number {
    return this.turnier || !this.started ? 0 : (this.handlers.extra?.() ?? 0);
  }

  /** Wer jetzt kommt, bekäme nur noch einen zusätzlichen Platz. */
  private onlyExtra(): boolean {
    return this.joiners.length >= this.openSeats().length;
  }

  /** Dieser Wartende bekommt keinen frei gewordenen Platz, sondern einen zusätzlichen. */
  private isExtra(j: RoomJoiner): boolean {
    return this.joiners.indexOf(j) >= this.openSeats().length;
  }

  /** Was ein Zuschauer fürs Mitspielen tun kann. */
  private joiningOf(w: RoomWatcher): { joining?: boolean; joinExtra?: 'fragen' | 'nein' } {
    const j = this.joiners.find((x) => x.link === w.link);
    if (j) return { joining: true, ...(this.isExtra(j) && !this.granted.has(j.token) ? { joinExtra: 'fragen' } : {}) };
    if (this.watcherSeats() <= 0) return {};
    if (!this.onlyExtra()) return { joining: false };
    return this.denied.has(w.token) ? { joinExtra: 'nein' } : { joining: false, joinExtra: 'fragen' };
  }

  /** Freie Plätze für Zuschauer; am Turniertisch keine, dort sitzen nur die Gesetzten. */
  private watcherSeats(): number {
    return this.turnier ? 0 : this.freeSeats();
  }

  /** `back` ist zurück und behält seinen Platz: Wer dafür vorgemerkt war, geht leer aus (zuschauen darf er weiter). */
  private trimJoiners(back: string) {
    for (const j of this.joiners.slice(this.openSeats().length + this.extraSeats())) {
      const watching = this.isWatching(j.link);
      this.dropJoiner(j.link);
      if (!watching) this.refuse(j.link, `${back} ist zurück und spielt selbst weiter.${this.mayWatchToo() ? ' Mit „Zuschauen“ kannst du trotzdem dabei sein.' : ''}`, this.mayWatchToo());
    }
  }

  private isJoiner(link: Link): boolean {
    return this.joiners.some((j) => j.link === link);
  }

  private isWatching(link: Link): boolean {
    return this.watchers.some((w) => w.link === link);
  }

  /**
   * Neu am laufenden Tisch: für den nächsten freien Computerplatz vormerken; ist keiner frei, die anderen fragen, ob er
   * zusätzlich mitspielen darf (`askExtra`). False, wenn beides nicht geht.
   */
  private knock(link: Link, name: string, token: string, extra: SeatExtra): boolean {
    // Dasselbe Gerät noch einmal (neu verbunden oder vom Zuschauen zurück): Die alte Verbindung fällt weg.
    const old = token ? [...this.joiners, ...this.watchers].filter((x) => x.token === token).map((x) => x.link) : [];
    for (const l of old) {
      this.dropJoiner(l);
      this.watchers = this.watchers.filter((w) => w.link !== l);
      l.close();
    }
    if (this.freeSeats() <= 0) return false;
    if (this.onlyExtra() && (!token || this.denied.has(token))) {
      this.refuseExtra(link);
      return true;
    }
    this.joiners.push({ name: this.freeName(name), token, link, ...extra });
    this.sendMeta();
    return true;
  }

  private refuseExtra(link: Link) {
    const mayWatch = this.mayWatchToo();
    this.refuse(link, `Diesmal waren nicht alle am Tisch einverstanden, dass du mitspielst. Nach dem nächsten Geben kannst du noch einmal fragen.${mayWatch ? ' Mit „Zuschauen“ kannst du trotzdem dabei sein.' : ''}`, mayWatch);
  }

  private fromJoiner(j: RoomJoiner, m: ToHost) {
    if (m.t === 'leave') return this.dropJoiner(j.link);
    if (m.t === 'away') j.away = !!m.away;
    else if (m.t === 'push') Object.assign(j, { push: pushIdOf(m.push), nudge: !!m.nudge });
    else if (m.t === 'figure') j.figure = cleanFigure(m.figure);
    else if (m.t === 'join') {
      if (!m.now) {
        if (this.joinAsk?.who === j && !this.joinAsk.extra) this.joinAsk = null;
      } else if (this.mayAsk(j)) this.joinAsk = { who: j, yes: [] };
      this.sendMeta();
    } else if (m.t === 'look' && isLook(m.look) && this.mayWatchToo()) {
      // Bis zum nächsten Geben zuschauen. Sofort einsteigen geht dann nicht mehr.
      if (this.joinAsk?.who === j && !this.joinAsk.extra) this.joinAsk = null;
      this.watchers.push({ name: j.name, token: j.token, link: j.link, look: m.look });
      this.seen.add(j.token);
      this.welcomeWatcher(j.link);
    } else if (m.t === 'sync') {
      j.sent = undefined;
      this.sendJoiners();
    }
  }

  private mayWatchToo(): boolean {
    return this.watchAllowed && this.watchers.length < MAX_WATCHERS;
  }

  /** Sofort einsteigen: nur im laufenden Spiel, ohne schon Karten gesehen zu haben, und immer nur einer zugleich. */
  private mayAsk(j: RoomJoiner): boolean {
    return this.over === false && !this.isExtra(j) && !j.refused && !this.joinAsk && !this.seen.has(j.token) && !this.isWatching(j.link);
  }

  private dropJoiner(link: Link) {
    if (!this.isJoiner(link)) return;
    if (this.joinAsk?.who.link === link) this.joinAsk = null;
    this.joiners = this.joiners.filter((j) => j.link !== link);
    this.sendMeta();
  }

  /**
   * Stimme über den sofortigen Einstieg. Stimmen alle verbundenen Menschen zu, übernimmt der Neue den Computer mitten
   * im Spiel; bei einem Nein steigt er beim nächsten Geben ein. Geht es um einen zusätzlichen Platz, spielt er mit
   * Zustimmung aller ab dem nächsten Geben mit, sonst gar nicht.
   */
  joinVoteFrom(player: number, yes: boolean) {
    const ask = this.joinAsk;
    if (!this.started || !ask || !this.isVoter(player)) return;
    if (!yes && ask.extra) {
      const { link, token } = ask.who;
      this.denied.add(token);
      const watching = this.isWatching(link);
      this.dropJoiner(link);
      if (!watching) this.refuseExtra(link);
      return;
    }
    if (!yes) {
      ask.who.refused = true;
      this.joinAsk = null;
    } else if (!ask.yes.includes(player)) ask.yes.push(player);
    this.sendMeta();
  }

  private voters(): number[] {
    return this.players.map((_, i) => i).filter((i) => this.isVoter(i));
  }

  /** Auszählen; true, wenn dabei jemand eingestiegen ist (dann ist der neue Stand schon verteilt). */
  private settleJoin(): boolean {
    for (this.askExtra(); this.joinAsk; this.askExtra()) {
      const ask = this.joinAsk;
      const needed = this.voters();
      if (!needed.length || !needed.every((i) => ask.yes.includes(i))) return false;
      this.joinAsk = null;
      if (!ask.extra) return this.sit(ask.who);
      this.granted.add(ask.who.token);
    }
    return false;
  }

  /** Läuft keine Abstimmung, den Nächsten zur Wahl stellen, der auf einen zusätzlichen Platz wartet. */
  private askExtra() {
    // Inzwischen ist ein anderer Platz für ihn frei geworden: Dann braucht es keine Abstimmung.
    if (this.joinAsk?.extra && !this.isExtra(this.joinAsk.who)) this.joinAsk = null;
    if (this.joinAsk) return;
    const who = this.joiners.find((j) => this.isExtra(j) && !this.granted.has(j.token));
    if (who) this.joinAsk = { who, yes: [], extra: true };
  }

  /**
   * Jede Runde ruft das nach jeder Änderung auf (`over`: Das Spiel ist zu Ende). Ist frisch gegeben, steigen alle
   * Wartenden ein. Liefert true, wenn jemand eingestiegen ist: Dann ist der neue Stand schon verteilt.
   */
  dealt(over: boolean): boolean {
    const fresh = this.over === true && !over;
    this.over = over;
    if ((over || fresh) && this.joinAsk && !this.joinAsk.extra) {
      this.joinAsk = null;
      this.metaSubs.forEach((f) => f());
    }
    if (!fresh) return false;
    const waiting = this.joiners;
    this.seen = new Set(this.watchers.filter((w) => !this.isJoiner(w.link)).map((w) => w.token));
    for (const j of waiting) j.refused = false;
    this.denied.clear();
    for (const t of this.granted) if (!waiting.some((j) => j.token === t)) this.granted.delete(t);
    return waiting.map((j) => this.sit(j)).some(Boolean);
  }

  /** Auf den ersten freien Platz setzen, sonst mit Zustimmung aller auf einen zusätzlichen. */
  private sit(j: RoomJoiner): boolean {
    const open = this.openSeats()[0];
    const extra = open === undefined && this.extraSeats() > 0;
    // Noch nicht abgestimmt, oder in diesem Spiel geht es nicht: weiter warten.
    if (extra && !(this.granted.has(j.token) && this.handlers.mayAdd?.())) return false;
    this.joiners = this.joiners.filter((x) => x !== j);
    this.granted.delete(j.token);
    const seat = extra ? this.players.length : open;
    if (seat === undefined) {
      if (!this.isWatching(j.link)) this.refuse(j.link, 'Der Tisch ist voll.');
      return false;
    }
    const p = this.admit(j, seat);
    if (this.botVote?.target === seat) this.botVote = null;
    j.link.send({ t: 'welcome', player: seat, ...this.gameTag() } satisfies ToClient);
    if (this.chatLog.length) j.link.send({ t: 'chat', lines: this.chatLog } satisfies ToClient);
    this.onSeated?.(p.name);
    if (extra) this.handlers.add?.(p.name);
    else this.handlers.take?.(seat, p.name);
    return true;
  }

  /** Vom Wartenden (oder Zuschauer) zum Teilnehmer. */
  private admit({ name, token, link, push, nudge, away, entrant, figure, tag }: RoomJoiner, seat = -1): RoomPlayer {
    this.watchers = this.watchers.filter((w) => w.link !== link);
    const p: RoomPlayer = { name: this.freeName(name, seat), token, link, push, nudge, away, figure, tag, ...(entrant ? { entrant } : {}), ...(link.account ? { account: link.account } : {}) };
    // Der Platz eines Menschen, der nicht zurückkam, geht ganz an den Neuen; sonst kommt einer dazu.
    if (seat >= 0 && seat < this.players.length) {
      this.cancel(seat);
      this.players[seat] = p;
    } else this.players.push(p);
    this.stammtisch?.verify(p, () => !this.started && this.lobbyChanged());
    return p;
  }

  /** Wer einsteigen möchte, für alle am Tisch. */
  joinInfo(): JoinInfo | undefined {
    if (!this.joiners.length) return undefined;
    const ask = this.joinAsk;
    const open = this.openSeats();
    const first = this.seats()[open[0]!];
    const vote: JoinVote | null = ask && { name: ask.who.name, seat: ask.extra ? EXTRA_SEAT : open[0]!, yes: [...ask.yes], needed: this.voters(), ...(ask.extra ? {} : first?.again ? { again: true } : {}), ...(!ask.extra && first?.vacant ? { vacant: true } : {}) };
    // Wer auf die Zustimmung für einen zusätzlichen Platz noch wartet, steigt vielleicht gar nicht ein.
    const sure = (j: RoomJoiner, i: number) => j !== ask?.who && (i < open.length || this.granted.has(j.token));
    return { next: this.joiners.flatMap((j, i) => (sure(j, i) ? [{ name: j.name, seat: open[i] ?? EXTRA_SEAT }] : [])), vote };
  }

  /** Den Wartenden ihren Stand schicken, wenn sich etwas geändert hat. */
  private sendJoiners() {
    if (!this.joiners.length) return;
    const seats = this.seats();
    const names = seats.map((s) => s.name);
    const open = this.openSeats();
    this.joiners.forEach((j, i) => {
      if (this.isWatching(j.link)) return;
      const asked = this.joinAsk?.who === j;
      const msg: ToClient = {
        t: 'waiting',
        ...this.gameTag(),
        names,
        replaces: names[open[i]!] ?? '',
        ...(seats[open[i]!]?.vacant ? { vacant: true } : {}),
        over: this.over !== false,
        now: asked ? 'gefragt' : this.mayAsk(j) ? 'frei' : 'nein',
        open: asked ? this.voters().flatMap((p) => (this.joinAsk!.yes.includes(p) ? [] : [this.players[p]!.name])) : [],
        mayWatch: this.mayWatchToo(),
        ...(j.refused ? { refused: true } : {}),
        ...(this.isExtra(j) ? { now: 'nein', extra: this.granted.has(j.token) ? 'ja' : asked ? 'gefragt' : 'wartet' } : {}),
      };
      const text = JSON.stringify(msg);
      if (text === j.sent) return;
      j.sent = text;
      j.link.send(msg);
    });
  }

  private gameTag(): { game?: CardGame } {
    return this.game ? { game: this.game } : {};
  }

  private tableTag(): { stammtisch?: { name: string; done: boolean; look?: TableLook }; turnier?: TurnierTag } {
    if (this.turnier) {
      const { id, name, round, rounds } = this.turnier.info;
      return { turnier: { id, name, round, rounds, done: !!this.isDone?.() } };
    }
    if (!this.stammtisch) return {};
    const { name, look } = this.stammtisch.info;
    return { stammtisch: { name, done: !!this.isDone?.(), ...(look ? { look } : {}) } };
  }

  private lobbyMsg(): ToClient {
    return { t: 'lobby', names: this.names(), ...this.gameTag(), ...this.watchInfo(), ...(this.remoteHost ? { secret: true } : {}), ...(this.stammtisch ? { stammtisch: this.stammtisch.view(this.players) } : {}), ...(this.turnier ? { turnier: this.turnier.view(this.players) } : {}) };
  }

  private sendLobby() {
    this.broadcast(this.lobbyMsg());
    this.handlers.lobby?.(this.names());
  }

  broadcast(msg: ToClient) {
    for (const p of this.players) p.link?.send(msg);
    for (const w of this.watchers) w.link.send(msg);
  }

  /**
   * Spielstand an alle, jeder sieht nur, was er am Tisch sehen darf (eigene Karten, gespielte Karten).
   * Wird auch für spätere Rückkehrer gemerkt.
   */
  sendState(viewOf: (player: number) => TableView, ready: number[], votes: number[], attention?: Map<number, PushKind>, watchView?: (look: Look) => TableView) {
    if (this.settleJoin()) return;
    const joins = this.joinInfo();
    const online = this.onlineList();
    this.players.forEach((p, i) => {
      if (i < this.firstRemote) return;
      const msg: ToClient = { t: 'state', table: viewOf(i), ready, votes, online, botVote: this.botVote, levelVote: this.levelVote, joins, figures: this.figures(), tags: this.tags(), ...this.watchInfo(), ...(this.remoteHost ? { secret: true } : {}), ...this.tableTag() };
      this.last.set(i, msg);
      p.link?.send(msg);
    });
    if (watchView) this.watchState = { viewOf: watchView, ready, votes };
    this.watchers.forEach((w) => this.sendWatcher(w));
    this.sendJoiners();
    if (attention) this.need(attention);
  }

  // ---------- Benachrichtigungen ----------

  private notify: RoomNotify;
  private attention = new Map<number, PushKind>();
  private pending = new Map<number, { id: unknown }>();
  private startAnnounced = false;

  private get timer() {
    return this.notify.timer ?? { set: (f: () => void, ms: number) => setTimeout(f, ms), clear: (id: unknown) => clearTimeout(id as ReturnType<typeof setTimeout>) };
  }

  /** Gastgeber am eigenen Gerät: eigene Einstellungen und ob die Seite im Hintergrund liegt. */
  setSelf(x: Pick<RoomPlayer, 'push' | 'nudge' | 'away'>) {
    if (this.remoteHost || !this.players[0]) return;
    Object.assign(this.players[0], x);
    if (x.away === false) this.back(0);
    this.recheck(0);
  }

  /** Gastgeber am eigenen Gerät: eigene Figur. */
  setOwnFigure(figure: Figure | null) {
    if (!this.remoteHost && this.players[0]) this.setFigure(0, figure);
  }

  /** Gastgeber am eigenen Gerät: eigenes Spielerkonto. */
  setOwnTag(tag: string | undefined) {
    if (this.remoteHost || !this.players[0]) return;
    this.players[0].tag = tag;
    if (this.started) this.sendMeta();
  }

  private setAway(player: number, away: boolean) {
    this.players[player]!.away = away;
    if (!away) this.back(player);
    this.recheck(player);
  }

  /** Spieler ist wieder vorn: Meldungen zurücksetzen. */
  private back(player: number) {
    const p = this.players[player];
    if (p) p.notified = false;
    this.cancel(player);
  }

  private cancel(player: number) {
    const e = this.pending.get(player);
    if (e) this.timer.clear(e.id);
    this.pending.delete(player);
  }

  /** Nicht am Bildschirm: Seite/App im Hintergrund oder Verbindung weg. */
  private isAway(player: number): boolean {
    const p = this.players[player];
    if (!p) return false;
    if (player === 0 && !this.remoteHost) return !!p.away;
    return !p.link || !!p.away;
  }

  private wantsPing(player: number): boolean {
    const p = this.players[player];
    return !!p && !!(p.push || p.nudge) && !p.notified && this.isAway(player);
  }

  /** Wer gerade gebraucht wird (nach jedem neuen Stand). */
  need(attention: Map<number, PushKind>) {
    this.attention = attention;
    if (!this.startAnnounced && this.started) {
      this.startAnnounced = true;
      this.players.forEach((_, i) => this.wantsPing(i) && !attention.has(i) && this.fire(i, 'start'));
    }
    for (const i of [...this.pending.keys()]) if (!attention.has(i)) this.cancel(i);
    for (const i of attention.keys()) this.recheck(i);
  }

  private recheck(player: number) {
    if (!this.attention.has(player) || !this.wantsPing(player)) return this.cancel(player);
    if (this.pending.has(player)) return;
    const entry: { id: unknown } = { id: null };
    this.pending.set(player, entry);
    entry.id = this.timer.set(() => {
      // Ein abgebrochener Wecker, der trotzdem auslöst, zählt nicht.
      if (this.pending.get(player) !== entry) return;
      this.pending.delete(player);
      const kind = this.attention.get(player);
      if (kind && this.wantsPing(player)) this.fire(player, kind);
    }, this.notify.delayMs ?? 15_000);
  }

  private fire(player: number, kind: PushKind) {
    const p = this.players[player]!;
    p.notified = true;
    try {
      if (p.push && this.notify.push) this.notify.push(p.push, kind);
      else if (p.nudge && player === 0 && !this.remoteHost) this.notify.self?.(kind);
      else if (p.nudge && p.link) p.link.send({ t: 'nudge', kind } satisfies ToClient);
    } catch {
      // Eine Meldung darf das Spiel nie aufhalten.
    }
  }

  /** Ist der Teilnehmer gerade verbunden? (Der Gastgeber am eigenen Gerät immer.) */
  isOnline(player: number): boolean {
    return (player === 0 && !this.remoteHost) || !!this.players[player]?.link;
  }

  /** Laufende Abstimmung „durch Computer ersetzen“. */
  botVote: BotVote | null = null;
  private metaSubs: (() => void)[] = [];
  /** Für die Anzeige beim Gastgeber: Abstimmung geändert. */
  onMeta(cb: () => void): () => void {
    this.metaSubs.push(cb);
    return () => (this.metaSubs = this.metaSubs.filter((f) => f !== cb));
  }

  /** Darf mitstimmen: verbunden und nicht gerade „kurz weg“. */
  private isVoter(player: number): boolean {
    return this.isOnline(player) && !this.players[player]?.brb;
  }

  /**
   * Stimme für oder gegen das Ersetzen eines Spielers durch einen Computer: eines Spielers ohne Verbindung,
   * oder eines, der selbst darum gebeten hat („Kurz weg“, `brbFrom`). Die erste Ja-Stimme startet die
   * Abstimmung über einen Spieler ohne Verbindung; ein Nein beendet sie. Stimmen alle verbundenen Menschen
   * (außer dem Betroffenen) zu, übernimmt ein Computer, bis der Spieler zurück ist.
   */
  botVoteFrom(player: number, target: number, yes: boolean) {
    if (!this.started || !Number.isInteger(target) || !this.players[target] || target === player || !this.isVoter(player)) return;
    const self = !!this.botVote?.self && this.botVote.target === target;
    if (!self && this.isOnline(target)) return;
    if (!yes) {
      if (this.botVote?.target === target) this.botVote = null;
    } else if (this.botVote?.target === target) {
      if (!this.botVote.yes.includes(player)) this.botVote = { ...this.botVote, yes: [...this.botVote.yes, player] };
    } else if (!this.botVote?.self) this.botVote = { target, yes: [player], needed: [] };
    this.botVoteCheck();
  }

  /**
   * „Kurz weg“: Ein verbundener Spieler bittet darum, dass ein Computer für ihn spielt (on), zieht die Bitte
   * zurück oder meldet sich zurück (off). Die anderen verbundenen Menschen müssen zustimmen; sitzt sonst
   * niemand am Tisch, übernimmt der Computer sofort. Zurück geht es jederzeit ohne Abstimmung.
   */
  brbFrom(player: number, on: boolean) {
    const p = this.players[player];
    if (!this.started || !p || !this.isOnline(player)) return;
    if (!on) {
      if (this.botVote?.self && this.botVote.target === player) this.botVote = null;
      else if (p.brb) {
        p.brb = false;
        this.handlers.presence?.(player, true);
        if (this.botVote) return this.botVoteCheck();
        if (this.levelVote) return this.levelVoteCheck();
      } else return;
      return this.sendMeta();
    }
    if (p.brb || this.botVote) return;
    this.botVote = { target: player, self: true, yes: [], needed: [] };
    this.botVoteCheck();
  }

  private botVoteCheck() {
    const v = this.botVote;
    if (v) {
      const needed = this.players.map((_, i) => i).filter((i) => i !== v.target && this.isVoter(i));
      const yes = v.yes.filter((i) => needed.includes(i));
      // Wer ohne Verbindung war, ist zurück; wer selbst gefragt hat, ist inzwischen ohne Verbindung (dann gilt die andere Abstimmung).
      if (this.isOnline(v.target) !== !!v.self) this.botVote = null;
      else if (needed.every((i) => yes.includes(i))) {
        this.botVote = null;
        if (v.self) this.players[v.target]!.brb = true;
        this.handlers.replace?.(v.target);
        // Wer jetzt vertreten wird, stimmt über die Spielstärke nicht mehr mit.
        if (v.self && this.levelVote) return this.levelVoteCheck();
      } else this.botVote = { ...v, yes, needed };
    }
    this.sendMeta();
  }

  /** Neuen Stand der Abstimmungen an alle (mit dem zuletzt geschickten Spielstand). */
  private sendMeta() {
    if (this.settleJoin()) return;
    const joins = this.joinInfo();
    this.players.forEach((p, i) => {
      const last = this.last.get(i);
      if (last?.t !== 'state') return;
      const msg: ToClient = { ...last, botVote: this.botVote, levelVote: this.levelVote, joins, figures: this.figures(), tags: this.tags(), ...this.watchInfo() };
      this.last.set(i, msg);
      p.link?.send(msg);
    });
    this.watchers.forEach((w) => this.sendWatcher(w));
    this.sendJoiners();
    this.metaSubs.forEach((f) => f());
  }

  /** Laufende Abstimmung über die Spielstärke eines Computers. */
  levelVote: LevelVote | null = null;

  /**
   * Spielstärke eines Computers (oder aller, `target` -1) per Abstimmung ändern. Ein Vorschlag (mit
   * `level`) zählt als erste Ja-Stimme; stimmen alle verbundenen Menschen zu, gilt die neue Stärke ab
   * dem nächsten Zug. Ein Nein beendet die Abstimmung. Es läuft immer nur ein Vorschlag; wer ihn
   * gemacht hat, kann ihn durch einen neuen ersetzen.
   */
  levelVoteFrom(player: number, target: number, level: BotLevel | undefined, yes: boolean) {
    if (!this.started || !this.isOnline(player)) return;
    const v = this.levelVote;
    if (!yes) {
      if (v) this.levelVote = null;
      return this.sendMeta();
    }
    const computers = this.handlers.computers?.() ?? [];
    if (target === -1 ? !computers.length : !computers.includes(target)) return;
    const proposal = level !== undefined && BOT_LEVELS.includes(level);
    if (v && v.target === target && (!proposal || v.level === level)) {
      if (!v.yes.includes(player)) this.levelVote = { ...v, yes: [...v.yes, player] };
    } else if (proposal && (!v || v.by === player)) this.levelVote = { target, level: level!, by: player, yes: [player], needed: [] };
    else return;
    this.levelVoteCheck();
  }

  private levelVoteCheck() {
    const v = this.levelVote;
    if (v) {
      const needed = this.players.map((_, i) => i).filter((i) => this.isVoter(i));
      const yes = v.yes.filter((i) => needed.includes(i));
      if (!yes.length) this.levelVote = null;
      else if (needed.every((i) => yes.includes(i))) {
        this.levelVote = null;
        this.handlers.setLevel?.(v.target, v.level);
      } else this.levelVote = { ...v, yes, needed };
    }
    this.sendMeta();
  }

  private lastEmoji = new Map<number, number>();

  /** Schnell-Emoji an alle (höchstens eins pro Sekunde und Teilnehmer, nur aus der festen Liste). */
  emoji(player: number, e: string, now = Date.now()) {
    if (!(QUICK_EMOJIS as readonly string[]).includes(e)) return;
    if (now - (this.lastEmoji.get(player) ?? 0) < 1000) return;
    this.lastEmoji.set(player, now);
    this.broadcast({ t: 'emoji', player, e });
    this.emojiSubs.forEach((f) => f(player, e));
  }

  private emojiSubs: ((player: number, e: string) => void)[] = [];
  /** Für die eigene Anzeige des Gastgebers. Liefert eine Abmeldung. */
  onEmoji(cb: (player: number, e: string) => void): () => void {
    this.emojiSubs.push(cb);
    return () => (this.emojiSubs = this.emojiSubs.filter((f) => f !== cb));
  }

  // ---------- Chat ----------

  /** Die letzten Chatzeilen, für Rückkehrer. */
  private chatLog: ChatMsg[] = [];
  private chatId = 0;
  private chatTimes = new Map<number, number[]>();
  private chatSubs: ((line: ChatMsg) => void)[] = [];

  /** Chatnachricht an alle (bereinigt; höchstens fünf in zehn Sekunden je Teilnehmer). Liefert, ob sie im Chat steht. */
  chat(player: number, raw: unknown, now = Date.now(), n?: unknown): boolean {
    const text = cleanChat(raw);
    if (!text || !this.players[player]) return false;
    const mark = typeof n === 'string' && n ? n.slice(0, 40) : undefined;
    // Nachgeschickt, obwohl sie schon da war: nur dem Absender noch einmal bestätigen.
    const known = mark && this.chatLog.find((l) => l.player === player && l.n === mark);
    if (known) {
      this.players[player]!.link?.send({ t: 'chat', lines: [known] } satisfies ToClient);
      return true;
    }
    const recent = (this.chatTimes.get(player) ?? []).filter((t) => now - t < 10_000);
    if (recent.length >= 5) return false;
    this.chatTimes.set(player, [...recent, now]);
    // Die Uhrzeit als Nummer: Nach einem Neustart des Servers ist der Chat hier leer, die Geräte kennen aber die alten
    // Zeilen noch. Finge die Zählung wieder bei 1 an, hielten sie neue Nachrichten für doppelte und zeigten sie nicht.
    this.chatId = Math.max(this.chatId + 1, now);
    const line: ChatMsg = { id: this.chatId, player, text, ...(mark ? { n: mark } : {}) };
    this.chatLog = [...this.chatLog, line].slice(-50);
    this.broadcast({ t: 'chat', lines: [line] });
    this.chatSubs.forEach((f) => f(line));
    return true;
  }

  /** Für die eigene Anzeige des Gastgebers. Liefert eine Abmeldung. */
  onChat(cb: (line: ChatMsg) => void): () => void {
    this.chatSubs.push(cb);
    return () => (this.chatSubs = this.chatSubs.filter((f) => f !== cb));
  }

  /** Bisherige Chatzeilen (für die Anzeige des Gastgebers beim Einstieg). */
  chatLines(): ChatMsg[] {
    return this.chatLog;
  }

  /** Ein Mitspieler möchte alles neu: Platz, letzter Stand (im Warteraum die Namen) und Chat. */
  private sync(player: number) {
    const link = this.players[player]!.link;
    if (!link) return;
    link.send({ t: 'welcome', player, ...this.gameTag() } satisfies ToClient);
    // Wer eben erst Mitglied der Gruppe geworden ist, stimmt ab jetzt mit ab.
    if (!this.started) this.stammtisch?.verify(this.players[player]!, () => !this.started && this.lobbyChanged());
    const last = this.last.get(player);
    link.send(last ?? this.lobbyMsg());
    if (this.chatLog.length) link.send({ t: 'chat', lines: this.chatLog } satisfies ToClient);
  }

  /** Letzten Stand noch einmal an alle Verbundenen (nach einer Unterbrechung des Gastgebers). */
  resend() {
    this.players.forEach((p, i) => {
      const last = this.last.get(i);
      if (last && p.link) p.link.send(last);
    });
    this.watchers.forEach((w) => this.sendWatcher(w));
  }

  kickAll(text: string) {
    for (const i of [...this.pending.keys()]) this.cancel(i);
    this.broadcast({ t: 'bye', text });
    const waiting = this.joiners.filter((j) => !this.isWatching(j.link));
    this.joiners = [];
    for (const j of waiting) this.refuse(j.link, text);
    for (const p of this.players) p.link?.close();
    for (const w of [...this.watchers]) w.link.close();
  }
}
