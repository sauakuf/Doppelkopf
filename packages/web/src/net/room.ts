import { type BotLevel, type BotStyle, BOT_STYLES, type GameAction, type QuitChoice } from '@doppelkopf/engine';
import type { TableView } from './redact';
import type { Link } from './transport';
import { type BotVote, QUICK_EMOJIS, type ToClient, type ToHost } from './protocol';

export interface RoomPlayer {
  name: string;
  token: string;
  /** Nur am Server-Tisch: Anmeldecode des Spielerkontos (für die Rangliste). */
  account?: string;
  link: Link | null;
}

export interface RoomHandlers {
  lobby(names: string[]): void;
  act(player: number, action: GameAction): void;
  ready(player: number, game: number): void;
  quit(player: number, wanted: boolean): void;
  vote(player: number, choice: QuitChoice): void;
  withdraw(player: number): void;
  /** Verbindung eines Mitspielers ist weg (false) oder wieder da (true). */
  presence(player: number, online: boolean): void;
  /** Alle haben zugestimmt: Für diesen Spieler zieht ein Computer, bis er zurück ist. */
  replace?(player: number): void;

  /** Nur am Server-Tisch: Teilnehmer 0 startet das Spiel. */
  start?(player: number, rounds: number, level: BotLevel, winChance: number[], moveTime: number, style: BotStyle, rules: unknown, tips: number[]): void;
}

const MAX_GUESTS = 3;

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

  constructor(
    hostName: string,
    private handlers: RoomHandlers,
    opts: { remoteHost?: boolean } = {},
  ) {
    this.remoteHost = !!opts.remoteHost;
    this.players = this.remoteHost ? [] : [{ name: hostName, token: 'host', link: null }];
  }

  /** Erster Platz, der über eine Verbindung besetzt werden kann. */
  private get firstRemote() {
    return this.remoteHost ? 0 : 1;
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
        this.join(link, String(m.name ?? '').slice(0, 20).trim() || 'Gast', String(m.token ?? ''));
        return;
      }
      const player = me();
      if (player < 0) return;
      switch (m.t) {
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
        case 'emoji':
          return this.emoji(player, String(m.e ?? ''));
        case 'botvote':
          return this.botVoteFrom(player, Number(m.target), !!m.yes);
        case 'start':
          if (this.remoteHost && player === 0 && !this.started) this.handlers.start?.(player, Number(m.rounds) || 4, m.level, Array.isArray(m.winChance) ? m.winChance.filter((x) => Number.isInteger(x) && x >= 0 && x < 4) : [], Number(m.moveTime) || 0, BOT_STYLES.includes(m.style as BotStyle) ? (m.style as BotStyle) : 'normal', m.rules, Array.isArray(m.tips) ? m.tips.filter((x) => Number.isInteger(x) && x >= 0 && x < 4) : []);
          return;
      }
    });
    link.onClose(() => {
      const player = me();
      if (player < 0) return;
      if (!this.started) {
        // In der Wartephase einfach austragen; die anderen rücken nach.
        this.players.splice(player, 1);
        this.players.forEach((p, i) => i >= this.firstRemote && p.link?.send({ t: 'welcome', player: i } satisfies ToClient));
        this.sendLobby();
      } else {
        this.players[player]!.link = null;
        // Wer geht, zählt bei einer laufenden Abstimmung nicht mehr mit.
        if (this.botVote) this.botVoteCheck();
        this.handlers.presence(player, false);
      }
    });
  }

  private join(link: Link, name: string, token: string): void {
    const known = token ? this.players.findIndex((p, i) => i >= this.firstRemote && p.token === token) : -1;
    if (known >= 0) {
      const p = this.players[known]!;
      p.link?.close();
      p.link = link;
      if (link.account) p.account = link.account;
      link.send({ t: 'welcome', player: known } satisfies ToClient);
      if (this.started) {
        if (this.botVote?.target === known) this.botVote = null;
        this.handlers.presence(known, true);
        const last = this.last.get(known);
        if (last) link.send(last);
      } else this.sendLobby();
      return;
    }
    if (this.started) {
      link.send({ t: 'bye', text: 'Das Spiel läuft schon.' } satisfies ToClient);
      link.close();
      return;
    }
    if (this.players.length > MAX_GUESTS) {
      link.send({ t: 'bye', text: 'Der Tisch ist voll.' } satisfies ToClient);
      link.close();
      return;
    }
    const taken = new Set(this.players.map((p) => p.name));
    let unique = name;
    for (let i = 2; taken.has(unique); i++) unique = `${name} ${i}`;
    this.players.push({ name: unique, token, link, ...(link.account ? { account: link.account } : {}) });
    link.send({ t: 'welcome', player: this.players.length - 1 } satisfies ToClient);
    this.sendLobby();
  }

  private sendLobby() {
    const msg: ToClient = { t: 'lobby', names: this.names() };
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
  sendState(viewOf: (player: number) => TableView, ready: number[], votes: number[]) {
    const online = this.players.map((p, i) => (i === 0 && !this.remoteHost) || !!p.link);
    this.players.forEach((p, i) => {
      if (i < this.firstRemote) return;
      const msg: ToClient = { t: 'state', table: viewOf(i), ready, votes, online, botVote: this.botVote, ...(this.remoteHost ? { secret: true } : {}) };
      this.last.set(i, msg);
      p.link?.send(msg);
    });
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

  /**
   * Stimme für oder gegen das Ersetzen eines Spielers ohne Verbindung. Die erste Ja-Stimme startet die
   * Abstimmung; ein Nein beendet sie. Stimmen alle verbundenen Menschen (außer dem Betroffenen) zu,
   * übernimmt ein Computer, bis der Spieler zurück ist.
   */
  botVoteFrom(player: number, target: number, yes: boolean) {
    if (!this.started || !Number.isInteger(target) || !this.players[target] || target === player || this.isOnline(target) || !this.isOnline(player)) return;
    if (!yes) {
      if (this.botVote?.target === target) this.botVote = null;
    } else if (this.botVote?.target === target) {
      if (!this.botVote.yes.includes(player)) this.botVote = { ...this.botVote, yes: [...this.botVote.yes, player] };
    } else this.botVote = { target, yes: [player], needed: [] };
    this.botVoteCheck();
  }

  private botVoteCheck() {
    const v = this.botVote;
    if (v) {
      const needed = this.players.map((_, i) => i).filter((i) => i !== v.target && this.isOnline(i));
      const yes = v.yes.filter((i) => needed.includes(i));
      if (this.isOnline(v.target)) this.botVote = null;
      else if (needed.every((i) => yes.includes(i))) {
        this.botVote = null;
        this.handlers.replace?.(v.target);
      } else this.botVote = { ...v, yes, needed };
    }
    // Neuen Stand der Abstimmung an alle (mit dem zuletzt geschickten Spielstand).
    this.players.forEach((p, i) => {
      const last = this.last.get(i);
      if (last?.t !== 'state') return;
      const msg: ToClient = { ...last, botVote: this.botVote };
      this.last.set(i, msg);
      p.link?.send(msg);
    });
    this.metaSubs.forEach((f) => f());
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

  /** Letzten Stand noch einmal an alle Verbundenen (nach einer Unterbrechung des Gastgebers). */
  resend() {
    this.players.forEach((p, i) => {
      const last = this.last.get(i);
      if (last && p.link) p.link.send(last);
    });
  }

  kickAll(text: string) {
    this.broadcast({ t: 'bye', text });
    for (const p of this.players) p.link?.close();
  }
}
