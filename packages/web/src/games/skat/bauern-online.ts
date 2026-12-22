/**
 * Bauernskat online für zwei Menschen. Wie bei Skat (`skat-online.ts`) spielt der Gastgeber oder der Server,
 * jeder bekommt nur seine Sicht: Verdeckte Karten der Stapel sind Platzhalter, auch die eigenen.
 * Teilnehmer 0 (eröffnet den Tisch) sitzt auf Sitz 0, der andere auf Sitz 1. Ein Computer zieht nur als
 * Vertretung, wenn jemand die Verbindung verliert. Ohne React (testbar mit eigener Uhr).
 */
import { type BauernAction, type BauernBotLevel, type BauernRules, type BauernSeat, type BauernState, type Card, BAUERN_RULES, bauernBotAction, createRng, legalBauernKontra, otherBauernSeat } from '@doppelkopf/skat-engine';
import type { HostRoom } from '../../net/room';
import type { PushKind } from '../../net/push-texts';
import { type MoreVote, moreAgreedIn, voteMoreIn } from '../../more-rounds';
import { LAST_CARD_MS } from '../../table-logic';
import type { SkatClock } from './skat-online';
import { type BauernTable, BAUERN_GAMES, BAUERN_MORE_GAMES, bauernAct, bauernDelay, bauernFinished, bauernLastCard, bauernNextGame, bauernPlayOn, newBauernTable } from './skat-table';

export const BAUERN_PLAYERS = 2;

/** So lange wartet die erste Karte nach der Ansage, damit der Gegner Kontra sagen kann. */
export const KONTRA_MS = 4000;

/** Stärke des Computers, der jemanden ohne Verbindung vertritt. */
const STAND_IN_LEVEL: BauernBotLevel = 'mittel';

export interface OnlineBauernTable extends BauernTable {
  players: { name: string; computer: boolean }[];
  /** Menschen, für die gerade ein Computer zieht (bis sie zurück sind). */
  standIns: number[];
  /** Nach der Ansage: Der Gegner darf noch kurz Kontra sagen, die erste Karte wartet. */
  kontraWait?: boolean;
  /** Nach dem Ende der Partie: Vorschlag, noch so viele Spiele (`rounds`) weiterzuspielen. */
  more?: MoreVote;
}

/** Gespeicherter Bauernskat-Tisch am Server. */
export interface SavedBauernCore {
  table: OnlineBauernTable;
  ready: number[];
}

/** Regeln aus einer Nachricht übernehmen (Server-Tisch): nur bekannte Schalter mit gültigen Werten. */
export function sanitizeBauernRules(raw: unknown): BauernRules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: BauernRules = { ...BAUERN_RULES };
  if (r.scoring === 'spielwert' || r.scoring === 'einfach') out.scoring = r.scoring;
  for (const k of ['passen', 'ramsch', 'nullspiel', 'kontra'] as const) if (typeof r[k] === 'boolean') out[k] = r[k] as boolean;
  if (!out.passen) out.ramsch = false;
  return out;
}

export const sanitizeBauernGames = (n: unknown): number => ((BAUERN_GAMES as readonly unknown[]).includes(n) ? (n as number) : 10);

export function newOnlineBauernTable(names: readonly string[], o: { rules: BauernRules; games: number }, seed?: number): OnlineBauernTable {
  if (names.length !== BAUERN_PLAYERS) throw new Error('Bauernskat braucht genau zwei Spieler');
  return { ...newBauernTable(o.rules, STAND_IN_LEVEL, o.games, seed), players: names.map((name) => ({ name, computer: false })), standIns: [] };
}

/** Platzhalter für eine verdeckte Karte (Rückseite). Sagt nichts über die echte Karte. */
const HIDDEN: Card = { suit: 'karo', rank: '7' };

/**
 * Was am Tisch offen liegt. Das ist für beide gleich, denn auch die eigenen unteren Karten kennt man nicht:
 * offene und gespielte Karten, vor der Ansage nur die ersten vier offenen je Spieler. Nach dem Spiel ist alles offen.
 */
export function bauernView(t: OnlineBauernTable): OnlineBauernTable {
  const g = t.game;
  if (g.phase === 'finished') return { ...t, seed: 0 };
  const open = (i: number) => g.phase !== 'declare' || i < 4;
  const game: BauernState = {
    ...g,
    initialDeal: {
      hidden: g.initialDeal.hidden.map((cs) => cs.map(() => HIDDEN)),
      open: g.initialDeal.open.map((cs) => cs.map((c, i) => (open(i) ? c : HIDDEN))),
    },
    stacks: g.stacks.map((side) => side.map((st, i) => ({ ...st, top: st.top && !open(i) ? HIDDEN : st.top, bottom: st.bottom && !st.bottomOpen ? HIDDEN : st.bottom }))),
  };
  return { ...t, seed: 0, game };
}

const REAL_CLOCK: SkatClock = { set: (f, ms) => setTimeout(f, ms), clear: (id) => clearTimeout(id as ReturnType<typeof setTimeout>) };

/** Der Tisch beim Gastgeber oder am Server: nimmt Züge an, vertritt Abwesende und verteilt den Stand. */
export class BauernHostCore {
  table: OnlineBauernTable;
  ready: number[] = [];
  /** Wartezeit des vertretenden Computers (Faktor auf die Standard-Pausen). */
  tempo = 1;
  private timer: unknown = null;
  private subs: (() => void)[] = [];

  constructor(
    private room: HostRoom,
    table: OnlineBauernTable,
    private clock: SkatClock = REAL_CLOCK,
    ready: number[] = [],
  ) {
    this.table = table;
    this.ready = ready;
    room.started = true;
    room.setHandlers({
      lobby: () => {},
      act: (p, action) => this.act(p, action as unknown as BauernAction),
      ready: (p, game) => this.markReady(p, game),
      quit: () => {},
      vote: () => {},
      withdraw: () => {},
      more: (p, games) => this.more(p, games),
      presence: (p, online) => {
        // Zurück: Der Computer gibt den Platz wieder ab.
        if (online && this.table.standIns.includes(p)) this.setStandIn(p, false);
        else this.changed();
      },
      replace: (p) => this.setStandIn(p, true),
      computers: () => [],
    });
    this.changed();
  }

  /** Stand zum Speichern (Server-Tisch). */
  snapshot(): SavedBauernCore {
    return { table: this.table, ready: [...this.ready] };
  }

  /** Gespeicherten Tisch fortsetzen (nach einem Neustart des Servers). */
  static restore(room: HostRoom, saved: SavedBauernCore, clock: SkatClock = REAL_CLOCK): BauernHostCore {
    if (!saved?.table?.game || !Array.isArray(saved.table.players)) throw new Error('Unbekannter Bauernskat-Stand');
    return new BauernHostCore(room, saved.table, clock, Array.isArray(saved.ready) ? saved.ready : []);
  }

  /** Für die Anzeige beim Gastgeber. Liefert eine Abmeldung. */
  subscribe(cb: () => void): () => void {
    this.subs.push(cb);
    return () => (this.subs = this.subs.filter((f) => f !== cb));
  }

  /** Zug eines Menschen: nur für den eigenen Sitz, ungültige Züge werden verworfen. */
  act(p: number, a: BauernAction): boolean {
    const t = this.table;
    if (!a || typeof a !== 'object' || a.seat !== p || !t.players[p] || t.players[p]!.computer) return false;
    if (a.type === 'play' && t.kontraWait) return false;
    try {
      this.apply(a);
      return true;
    } catch {
      return false;
    }
  }

  /** „Nächstes Spiel“ gedrückt (`game`: Nummer des Spiels, für das es gilt). */
  markReady(p: number, game: number) {
    if (this.table.game.phase !== 'finished' || bauernFinished(this.table) || game !== this.table.history.length || this.ready.includes(p)) return;
    this.ready = [...this.ready, p];
    this.changed();
  }

  /** Nach dem Ende der Partie: Teilnehmer `p` möchte noch `games` Spiele weiterspielen (0 = doch nicht). */
  more(p: number, games: number) {
    const { more } = voteMoreIn(this.moreSession(), p, games, BAUERN_MORE_GAMES);
    this.set({ ...this.table, more });
  }

  /** Wer noch „weiter“ drücken muss (verbunden und nicht vertreten). */
  waitingFor(): number[] {
    return this.present().filter((p) => !this.ready.includes(p));
  }

  stop() {
    if (this.timer !== null) this.clock.clear(this.timer);
    this.timer = null;
  }

  private present(): number[] {
    return this.table.players.flatMap((pl, i) => (!pl.computer && this.room.isOnline(i) ? [i] : []));
  }

  private moreSession() {
    return { finished: bauernFinished(this.table), players: this.table.players, more: this.table.more };
  }

  private apply(a: BauernAction) {
    const { kontraWait: _, ...t } = { ...this.table, ...bauernAct(this.table, a) };
    // Nur ein Mensch braucht Bedenkzeit; ein vertretender Computer sagt sein Kontra beim nächsten Zug.
    const other = otherBauernSeat(a.seat);
    const wait = a.type === 'declare' && !t.players[other]!.computer && legalBauernKontra(t.game, other).length > 0;
    this.set(wait ? { ...t, kontraWait: true } : t);
  }

  private setStandIn(p: number, on: boolean) {
    const t = this.table;
    const players = t.players.map((pl, i) => (i === p ? { ...pl, computer: on } : pl));
    this.set({ ...t, players, standIns: on ? [...new Set([...t.standIns, p])] : t.standIns.filter((x) => x !== p) });
  }

  private set(t: OnlineBauernTable) {
    this.table = t;
    this.changed();
  }

  private changed() {
    const t = this.table;
    // Weiter erst, wenn ein Anwesender gedrückt hat: Sind beide kurz weg, bleibt die Abrechnung stehen.
    if (t.game.phase === 'finished' && !bauernFinished(t) && this.ready.some((p) => this.room.isOnline(p)) && this.waitingFor().length === 0) {
      this.ready = [];
      return this.set({ ...t, ...bauernNextGame(t) });
    }
    if (t.more && moreAgreedIn(this.moreSession(), this.present())) {
      const { more, ...rest } = t;
      return this.set({ ...rest, ...bauernPlayOn(rest, more.rounds) });
    }
    const view = bauernView(t);
    this.room.sendState(() => view as never, this.ready, [], this.attention());
    this.schedule();
    this.subs.forEach((f) => f());
  }

  /** Wer gerade gebraucht wird: am Zug, oder nach dem Spiel noch ohne „weiter“. */
  private attention(): Map<number, PushKind> {
    const t = this.table;
    const m = new Map<number, PushKind>();
    if (t.game.phase === 'finished') {
      if (!bauernFinished(t)) t.players.forEach((_, p) => !this.ready.includes(p) && m.set(p, 'ready'));
    } else if (t.game.turn !== null && !t.players[t.game.turn]!.computer) m.set(t.game.turn, 'turn');
    return m;
  }

  /** Zug eines vertretenden Computers (auch Kontra/Re außer der Reihe). */
  private botMove(): BauernAction | null {
    const t = this.table;
    const g = t.game;
    const bots = t.players.flatMap((pl, i) => (pl.computer ? [i as BauernSeat] : [])).sort((a, b) => Number(b === g.turn) - Number(a === g.turn));
    for (const s of bots) {
      const a = bauernBotAction(g, s, t.level, createRng(t.seed + g.actions.length * 7919));
      if (a) return a;
    }
    return null;
  }

  private schedule() {
    this.stop();
    const t = this.table;
    const g = t.game;
    if (g.phase === 'finished') return;
    if (t.kontraWait) {
      this.later(KONTRA_MS, () => {
        const { kontraWait: _, ...rest } = this.table;
        this.set(rest);
      });
      return;
    }
    const bot = this.botMove();
    // Zieht kein Computer, wird nach kurzer Wartezeit die letzte Karte eines Menschen von selbst gelegt.
    const move = bot ?? (g.turn !== null && !t.players[g.turn]!.computer ? bauernLastCard(t, g.turn) : null);
    if (move) this.later(bot ? bauernDelay(g) * this.tempo : LAST_CARD_MS, () => this.apply(move));
  }

  /** Jede Änderung am Tisch plant neu, der Wecker gilt also immer für den aktuellen Stand. */
  private later(ms: number, f: () => void) {
    this.timer = this.clock.set(() => {
      this.timer = null;
      f();
    }, ms);
  }
}
