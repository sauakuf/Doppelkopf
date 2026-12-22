import { type BotLevel, BOT_LEVELS, type BotStyle, BOT_STYLES, type GameAction, PLAYER_COUNT_RANGE, type QuitChoice } from '@doppelkopf/engine';
import type { TableView } from './redact';
import type { Link } from './transport';
import { type BotVote, type CardGame, type ChatMsg, type LevelVote, QUICK_EMOJIS, type ToClient, type ToHost, cleanChat } from './protocol';
import type { PushKind } from './push-texts';

export interface RoomPlayer {
  name: string;
  token: string;
  /** Nur am Server-Tisch: Anmeldecode des Spielerkontos (für die Rangliste). */
  account?: string;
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

export interface RoomHandlers {
  lobby(names: string[]): void;
  act(player: number, action: GameAction): void;
  ready(player: number, game: number): void;
  quit(player: number, wanted: boolean): void;
  vote(player: number, choice: QuitChoice): void;
  withdraw(player: number): void;
  /** Nach dem Rundenende: Teilnehmer möchte noch so viele Runden weiterspielen (0 = doch nicht). */
  more?(player: number, rounds: number): void;
  /** Verbindung eines Mitspielers ist weg (false) oder wieder da (true). */
  presence(player: number, online: boolean): void;
  /** Alle haben zugestimmt: Für diesen Spieler zieht ein Computer, bis er zurück ist. */
  replace?(player: number): void;
  /** Computer, deren Spielstärke man ändern kann (keine Vertretungen für Menschen). */
  computers?(): number[];
  /** Alle haben zugestimmt: Spielstärke ändern (`target` -1 = alle Computer aus `computers()`). */
  setLevel?(target: number, level: BotLevel): void;

  /** Nur am Server-Tisch: Teilnehmer 0 startet das Spiel. */
  start?(player: number, rounds: number, level: BotLevel, winChance: number[], moveTime: number, style: BotStyle, rules: unknown, tips: number[], variant?: unknown, seats?: number): void;
}


/** Gespeicherter Raum (ohne Verbindungen). */
export interface SavedRoom {
  players: Omit<RoomPlayer, 'link' | 'away' | 'notified'>[];
  started: boolean;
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
  /** Plätze am Tisch (Doppelkopf 7, ab 5 wird reihum ausgesetzt; Skat 5, Bauernskat 2). */
  readonly maxPlayers: number;
  /** Welches Spiel hier läuft (ohne Angabe: Doppelkopf). Geht mit an die Mitspieler. */
  readonly game?: CardGame;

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
      players: this.players.map(({ name, token, account, push, nudge, brb }) => ({ name, token, ...(account ? { account } : {}), ...(push ? { push } : {}), ...(nudge ? { nudge } : {}), ...(brb ? { brb } : {}) })),
      started: this.started,
    };
  }

  /** Gespeicherten Raum übernehmen: alle Teilnehmer gelten als getrennt, bis sie sich mit ihrem Kennzeichen zurückmelden. */
  restore(s: SavedRoom) {
    this.players = s.players.map((p) => ({ ...p, link: null }));
    this.started = s.started;
  }

  setHandlers(h: RoomHandlers) {
    this.handlers = h;
  }

  names(): string[] {
    return this.players.map((p) => p.name);
  }

  /** Anmeldecodes je Teilnehmer (nur am Server-Tisch bekannt). */
  accounts(): (string | null)[] {
    return this.players.map((p) => p.account ?? null);
  }

  attach(link: Link): void {
    let greeted = false;
    // Der Platz wird jedes Mal neu nachgeschlagen: In der Wartephase rücken die Plätze nach.
    const me = () => this.players.findIndex((p, i) => i >= this.firstRemote && p.link === link);
    link.onMessage((raw) => {
      const m = raw as ToHost;
      if (!m || typeof m !== 'object') return;
      if (!greeted) {
        if (m.t !== 'hello') return;
        greeted = true;
        this.join(link, String(m.name ?? '').slice(0, 20).trim() || 'Gast', String(m.token ?? ''), { push: pushIdOf(m.push), nudge: !!m.nudge, away: !!m.away });
        return;
      }
      const player = me();
      if (player < 0) return;
      switch (m.t) {
        case 'sync':
          return this.sync(player);
        case 'act':
          return this.handlers.act(player, m.action);
        case 'ready':
          return this.handlers.ready(player, m.game);
        case 'quit':
          return this.handlers.quit(player, !!m.wanted);
        case 'vote':
          return this.handlers.vote(player, m.choice === 'sofort' ? 'sofort' : 'volle-runden');
        case 'withdraw':
          return this.handlers.withdraw(player);
        case 'more':
          return this.handlers.more?.(player, Number(m.rounds) || 0);
        case 'emoji':
          return this.emoji(player, String(m.e ?? ''));
        case 'chat':
          return this.chat(player, m.text);
        case 'botvote':
          return this.botVoteFrom(player, Number(m.target), !!m.yes);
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
        case 'start':
          if (this.remoteHost && player === 0 && !this.started) this.handlers.start?.(player, this.game === 'bauernskat' && m.rounds === 0 ? 0 : Number(m.rounds) || 4, m.level, Array.isArray(m.winChance) ? m.winChance.filter((x) => Number.isInteger(x) && x >= 0 && x < PLAYER_COUNT_RANGE.max) : [], Number(m.moveTime) || 0, BOT_STYLES.includes(m.style as BotStyle) ? (m.style as BotStyle) : 'normal', m.rules, Array.isArray(m.tips) ? m.tips.filter((x) => Number.isInteger(x) && x >= 0 && x < PLAYER_COUNT_RANGE.max) : [], m.variant, Number(m.seats) || undefined);
          return;
      }
    });
    link.onClose(() => {
      const player = me();
      if (player < 0) return;
      if (!this.started) {
        // In der Wartephase einfach austragen; die anderen rücken nach.
        this.players.splice(player, 1);
        this.players.forEach((p, i) => i >= this.firstRemote && p.link?.send({ t: 'welcome', player: i, ...this.gameTag() } satisfies ToClient));
        this.sendLobby();
      } else {
        this.players[player]!.link = null;
        // Wer geht, zählt bei einer laufenden Abstimmung nicht mehr mit.
        if (this.botVote) this.botVoteCheck();
        if (this.levelVote) this.levelVoteCheck();
        this.handlers.presence(player, false);
        this.recheck(player);
      }
    });
  }

  private join(link: Link, name: string, token: string, extra: Pick<RoomPlayer, 'push' | 'nudge' | 'away'> = {}): void {
    const known = token ? this.players.findIndex((p, i) => i >= this.firstRemote && p.token === token) : -1;
    if (known >= 0) {
      const p = this.players[known]!;
      p.link?.close();
      p.link = link;
      Object.assign(p, extra);
      if (!p.away) this.back(known);
      if (link.account) p.account = link.account;
      link.send({ t: 'welcome', player: known, ...this.gameTag() } satisfies ToClient);
      if (this.started) {
        if (this.botVote?.target === known && !this.botVote.self) this.botVote = null;
        // Wer „kurz weg“ ist, bleibt vertreten, auch wenn die Verbindung zwischendurch neu aufgebaut wird.
        if (p.brb) this.sendMeta();
        else this.handlers.presence(known, true);
        // Wer zurückkommt, stimmt bei einer laufenden Abstimmung über die Spielstärke mit.
        if (this.levelVote) this.levelVoteCheck();
        const last = this.last.get(known);
        if (last) link.send(last);
      } else this.sendLobby();
      if (this.chatLog.length) link.send({ t: 'chat', lines: this.chatLog } satisfies ToClient);
      return;
    }
    if (this.started) {
      link.send({ t: 'bye', text: 'Das Spiel läuft schon.' } satisfies ToClient);
      link.close();
      return;
    }
    if (this.players.length >= this.maxPlayers) {
      link.send({ t: 'bye', text: 'Der Tisch ist voll.' } satisfies ToClient);
      link.close();
      return;
    }
    const taken = new Set(this.players.map((p) => p.name));
    let unique = name;
    for (let i = 2; taken.has(unique); i++) unique = `${name} ${i}`;
    this.players.push({ name: unique, token, link, ...extra, ...(link.account ? { account: link.account } : {}) });
    link.send({ t: 'welcome', player: this.players.length - 1, ...this.gameTag() } satisfies ToClient);
    this.sendLobby();
  }

  private gameTag(): { game?: CardGame } {
    return this.game ? { game: this.game } : {};
  }

  private sendLobby() {
    const msg: ToClient = { t: 'lobby', names: this.names(), ...this.gameTag() };
    this.broadcast(msg);
    this.handlers.lobby(this.names());
  }

  broadcast(msg: ToClient) {
    for (const p of this.players) p.link?.send(msg);
  }

  /**
   * Spielstand an alle, jeder sieht nur, was er am Tisch sehen darf (eigene Karten, gespielte Karten).
   * Wird auch für spätere Rückkehrer gemerkt.
   */
  sendState(viewOf: (player: number) => TableView, ready: number[], votes: number[], attention?: Map<number, PushKind>) {
    const online = this.players.map((p, i) => (i === 0 && !this.remoteHost) || !!p.link);
    this.players.forEach((p, i) => {
      if (i < this.firstRemote) return;
      const msg: ToClient = { t: 'state', table: viewOf(i), ready, votes, online, botVote: this.botVote, levelVote: this.levelVote, ...(this.remoteHost ? { secret: true } : {}) };
      this.last.set(i, msg);
      p.link?.send(msg);
    });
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
        this.handlers.presence(player, true);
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
    this.players.forEach((p, i) => {
      const last = this.last.get(i);
      if (last?.t !== 'state') return;
      const msg: ToClient = { ...last, botVote: this.botVote, levelVote: this.levelVote };
      this.last.set(i, msg);
      p.link?.send(msg);
    });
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
    const valid = (target === -1 || (Number.isInteger(target) && (this.handlers.computers?.() ?? []).includes(target))) && (this.handlers.computers?.() ?? []).length > 0;
    if (!valid) return;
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

  /** Chatnachricht an alle (bereinigt; höchstens fünf in zehn Sekunden je Teilnehmer). */
  chat(player: number, raw: unknown, now = Date.now()) {
    const text = cleanChat(raw);
    if (!text || !this.players[player]) return;
    const recent = (this.chatTimes.get(player) ?? []).filter((t) => now - t < 10_000);
    if (recent.length >= 5) return;
    this.chatTimes.set(player, [...recent, now]);
    const line: ChatMsg = { id: ++this.chatId, player, text };
    this.chatLog = [...this.chatLog, line].slice(-50);
    this.broadcast({ t: 'chat', lines: [line] });
    this.chatSubs.forEach((f) => f(line));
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
    const last = this.last.get(player);
    if (last) link.send(last);
    else link.send({ t: 'lobby', names: this.names(), ...this.gameTag() } satisfies ToClient);
    if (this.chatLog.length) link.send({ t: 'chat', lines: this.chatLog } satisfies ToClient);
  }

  /** Letzten Stand noch einmal an alle Verbundenen (nach einer Unterbrechung des Gastgebers). */
  resend() {
    this.players.forEach((p, i) => {
      const last = this.last.get(i);
      if (last && p.link) p.link.send(last);
    });
  }

  kickAll(text: string) {
    for (const i of [...this.pending.keys()]) this.cancel(i);
    this.broadcast({ t: 'bye', text });
    for (const p of this.players) p.link?.close();
  }
}
