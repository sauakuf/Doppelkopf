/**
 * Spiellogik Mau-Mau als reine Funktionen: 2 bis 6 Spieler, 32 Karten (ab 5 Spielern zwei Blätter).
 * 7: zwei ziehen, 8: aussetzen, Bube: Farbe wünschen; 9 und Ass nach Hausregel. Ohne React, läuft auch am Server.
 */
import { type Card, type Rank, type Suit, createRng, shuffle } from '@doppelkopf/skat-engine';
import { IllegalActionError } from '@doppelkopf/core';
import { passLeft } from '../rematch';

export type MauSuit = Extract<Suit, 'kreuz' | 'pik' | 'herz' | 'karo'>;
export const MAU_SUITS: readonly MauSuit[] = ['kreuz', 'pik', 'herz', 'karo'];
const MAU_RANKS: readonly Rank[] = ['7', '8', '9', '10', 'B', 'D', 'K', 'A'];

/** Eine Karte; `pack` unterscheidet gleiche Karten, wenn mit zwei Blättern gespielt wird. */
export interface MauCard extends Card {
  pack?: 1;
}
export const mauId = (c: MauCard): string => `${c.suit}-${c.rank}${c.pack ? '-b' : ''}`;

export const MAU_PLAYERS = { min: 2, max: 6 } as const;
export const MAU_HANDS = [5, 6, 7] as const;

export interface MauRules {
  /** Karten je Spieler beim Geben. */
  handSize: number;
  /** Auf eine 7 darf eine 7: Der Nächste zieht dann zwei mehr. */
  stackSevens: boolean;
  /** Wer wegen einer 7 gezogen hat, darf danach noch legen (sonst ist gleich der Nächste dran). */
  playAfterSeven: boolean;
  /** Bube auf Bube erlaubt. */
  jackOnJack: boolean;
  /** Wer zieht, darf im selben Zug noch legen. */
  playDrawn: boolean;
  /** Vor der letzten Karte „Mau“ sagen, sonst eine Strafkarte. */
  sayMau: boolean;
  /** Eine 9 dreht die Richtung um. */
  nineReverses: boolean;
  /** Nach einem Ass legt derselbe Spieler noch einmal. */
  aceAgain: boolean;
  /** Revanche: Nach dem Spiel darf man dieselben Karten noch einmal verlangen (fehlt: aus). */
  rematch?: boolean;
}
export const MAU_RULES: MauRules = { handSize: 5, stackSevens: true, playAfterSeven: false, jackOnJack: false, playDrawn: true, sayMau: true, nineReverses: false, aceAgain: false };

export type MauAction =
  | { type: 'play'; seat: number; card: string; wish?: MauSuit }
  /** Eine Karte ziehen, oder alle Karten, die sich durch Siebenen angesammelt haben. */
  | { type: 'draw'; seat: number }
  /** Nach dem Ziehen nichts legen. */
  | { type: 'pass'; seat: number }
  | { type: 'mau'; seat: number };

/** Was am Tisch zu sehen war. Verrät nie eine gezogene Karte. */
export type MauEvent =
  | { type: 'play'; seat: number; card: MauCard; wish?: MauSuit }
  | { type: 'draw'; seat: number; n: number; penalty: boolean }
  | { type: 'pass'; seat: number }
  | { type: 'skip'; seat: number }
  | { type: 'mau'; seat: number }
  /** „Mau“ vergessen: eine Strafkarte. */
  | { type: 'forgot'; seat: number };

/** Was gegeben wurde, zum Wiederholen und Nachspielen. */
export interface MauDeal {
  hands: MauCard[][];
  stock: MauCard[];
  /** Die erste offene Karte. */
  first: MauCard;
  dealer: number;
  /** Zufall fürs Neumischen der Ablage. */
  seed: number;
}

export interface MauState {
  rules: MauRules;
  hands: MauCard[][];
  /** Verdeckter Stapel, die letzte Karte wird zuerst gezogen. */
  stock: MauCard[];
  /** Ablage, die letzte Karte liegt oben. */
  discard: MauCard[];
  /** Vom Buben gewünschte Farbe. */
  wish: MauSuit | null;
  /** So viele Karten muss der Nächste wegen Siebenen ziehen. */
  penalty: number;
  dir: 1 | -1;
  /** Wer dran ist (null: Spiel zu Ende). */
  turn: number | null;
  /** Der Spieler am Zug hat schon gezogen und darf nur noch legen oder „weiter“ sagen. */
  drawn: boolean;
  /** Der Spieler am Zug hat vor seiner vorletzten Karte schon „Mau“ gesagt. */
  mauSaid: boolean;
  /** Dieser Spieler hat eine Karte und noch nicht „Mau“ gesagt. */
  mauOpen: number | null;
  winner: number | null;
  /** Die letzten Ereignisse, neueste zuletzt. */
  log: MauEvent[];
  /** Für die Statistik je Spieler: gezogene Karten und vergessene „Mau“ (fehlt bei Spielen aus älteren Versionen). */
  counts?: { drawn: number[]; forgot: number[] };
  /** Anzahl der Aktionen bisher. */
  moves: number;
  /** Zufall fürs Neumischen der Ablage; bleibt beim Gastgeber. */
  seed: number;
  /** Wie gegeben wurde und alle Züge (fehlt bei Spielen aus älteren Versionen und in Probespielen). */
  deal?: MauDeal;
  actions?: MauAction[];
}

const LOG_MAX = 12;

export const mauPacks = (players: number): number => (players > 4 ? 2 : 1);

export function fullDeck(players: number): MauCard[] {
  const one = MAU_SUITS.flatMap((suit) => MAU_RANKS.map((rank): MauCard => ({ suit, rank })));
  return mauPacks(players) === 1 ? one : [...one, ...one.map((c): MauCard => ({ ...c, pack: 1 }))];
}

/** Hat die Karte nach diesen Regeln eine Wirkung? */
export const isActionCard = (c: Card, r: MauRules): boolean => c.rank === '7' || c.rank === '8' || c.rank === 'B' || (c.rank === '9' && r.nineReverses) || (c.rank === 'A' && r.aceAgain);

/** Geben: Links vom Geber geht es los. Als erste Karte wird die oberste ohne Wirkung aufgedeckt. */
export function createMauGame(rules: MauRules, players: number, dealer: number, seed: number): MauState {
  const deck = shuffle(fullDeck(players), createRng(seed));
  const hands = Array.from({ length: players }, (_, p) => deck.slice(p * rules.handSize, (p + 1) * rules.handSize));
  const stock = deck.slice(players * rules.handSize);
  let at = stock.length - 1;
  while (at > 0 && isActionCard(stock[at]!, rules)) at--;
  const [first] = stock.splice(at, 1);
  return startMau(rules, { hands, stock, first: first!, dealer, seed });
}

/** Dieselben Karten noch einmal: Jeder bekommt das Blatt seines rechten Nachbarn. Der Stapel wird neu gemischt, sonst wüsste man, was man zieht. */
export const mauRematchDeal = (d: MauDeal, dealer: number, seed: number): MauDeal => ({ ...d, hands: passLeft(d.hands), stock: shuffle(d.stock, createRng(seed)), dealer, seed });

/** Ein Spiel mit genau diesen Karten beginnen. */
export function startMau(rules: MauRules, deal: MauDeal): MauState {
  const { hands, stock, first, dealer, seed } = deal;
  const players = hands.length;
  return { rules, deal, actions: [], hands, stock, discard: [first], wish: null, penalty: 0, dir: 1, turn: (dealer + 1) % players, drawn: false, mauSaid: false, mauOpen: null, winner: null, log: [], moves: 0, seed, counts: { drawn: hands.map(() => 0), forgot: hands.map(() => 0) } };
}

export const topCard = (g: MauState): MauCard => g.discard[g.discard.length - 1]!;

/** Darf diese Karte auf die Ablage, wie sie gerade liegt? */
export function fits(g: MauState, c: Card): boolean {
  const top = topCard(g);
  if (g.penalty > 0) return g.rules.stackSevens && c.rank === '7';
  if (c.rank === 'B') return top.rank !== 'B' || g.rules.jackOnJack;
  if (g.wish) return c.suit === g.wish;
  return c.suit === top.suit || c.rank === top.rank;
}

/** Karten, die der Spieler am Zug legen darf (`seat`: nur, wenn er selbst dran ist). */
export function legalMauPlays(g: MauState, seat: number): MauCard[] {
  return g.turn === seat ? g.hands[seat]!.filter((c) => fits(g, c)) : [];
}

export const canDraw = (g: MauState, seat: number): boolean => g.turn === seat && !g.drawn;
export const canPass = (g: MauState, seat: number): boolean => g.turn === seat && g.drawn;

/** Darf dieser Spieler jetzt „Mau“ sagen: vor seiner vorletzten Karte oder gleich danach. */
export function canSayMau(g: MauState, seat: number): boolean {
  if (!g.rules.sayMau || g.winner !== null) return false;
  return g.mauOpen === seat || (g.turn === seat && !g.mauSaid && g.hands[seat]!.length === 2 && legalMauPlays(g, seat).length > 0);
}

const illegal = (text: string): never => {
  throw new IllegalActionError(text);
};

/** Ein Zug. Ungültige Züge werfen `IllegalActionError`, der alte Stand bleibt unverändert. */
export function applyMau(old: MauState, a: MauAction): MauState {
  if (old.winner !== null) illegal('Das Spiel ist zu Ende');
  if (!Number.isInteger(a.seat) || !old.hands[a.seat]) illegal('Unbekannter Spieler');
  const g: MauState = { ...old, hands: [...old.hands], stock: old.stock, discard: old.discard, log: [...old.log], moves: old.moves + 1, ...(old.actions ? { actions: [...old.actions, a] } : {}) };
  const n = g.hands.length;
  const seat = a.seat;
  const note = (e: MauEvent) => {
    g.log.push(e);
    if (g.log.length > LOG_MAX) g.log.shift();
  };
  /** Zieht bis zu `count` Karten; ist der Stapel leer, wird die Ablage (ohne die oberste Karte) neu gemischt. */
  const take = (p: number, count: number): number => {
    const got: MauCard[] = [];
    while (got.length < count) {
      if (!g.stock.length) {
        if (g.discard.length < 2) break;
        g.stock = shuffle(g.discard.slice(0, -1), createRng(g.seed + g.moves * 7919 + got.length));
        g.discard = g.discard.slice(-1);
      }
      got.push(g.stock[g.stock.length - 1]!);
      g.stock = g.stock.slice(0, -1);
    }
    g.hands[p] = [...g.hands[p]!, ...got];
    if (g.counts) g.counts = { ...g.counts, drawn: g.counts.drawn.map((x, i) => (i === p ? x + got.length : x)) };
    return got.length;
  };
  const after = (p: number) => (p + g.dir + n) % n;
  const pass = (to: number) => {
    g.turn = to;
    g.drawn = false;
    g.mauSaid = false;
  };

  if (a.type === 'mau') {
    if (!canSayMau(old, seat)) illegal('Mau passt gerade nicht');
    if (g.mauOpen === seat) g.mauOpen = null;
    else g.mauSaid = true;
    note({ type: 'mau', seat });
    return g;
  }
  if (g.turn !== seat) illegal('Nicht am Zug');
  // Erst prüfen, dann die Strafe fürs vergessene „Mau“: Ein ungültiger Zug darf nichts auslösen.
  const card = a.type === 'play' ? g.hands[seat]!.find((c) => mauId(c) === a.card) : undefined;
  if (a.type === 'play') {
    if (!card || !fits(g, card)) illegal('Diese Karte passt nicht');
    if (card!.rank === 'B' && !MAU_SUITS.includes(a.wish as MauSuit)) illegal('Zum Buben gehört eine Wunschfarbe');
  } else if (a.type === 'draw') {
    if (g.drawn) illegal('Du hast schon gezogen');
  } else if (a.type === 'pass') {
    if (!g.drawn) illegal('Erst ziehen, dann weitergeben');
  } else illegal('Unbekannter Zug');

  if (g.mauOpen !== null) {
    const late = g.mauOpen;
    g.mauOpen = null;
    take(late, 1);
    if (g.counts) g.counts = { ...g.counts, forgot: g.counts.forgot.map((x, i) => (i === late ? x + 1 : x)) };
    note({ type: 'forgot', seat: late });
  }

  if (a.type === 'pass') {
    note({ type: 'pass', seat });
    pass(after(seat));
    return g;
  }
  if (a.type === 'draw') {
    const penalty = g.penalty > 0;
    const count = take(seat, penalty ? g.penalty : 1);
    note({ type: 'draw', seat, n: count, penalty });
    g.penalty = 0;
    g.drawn = true;
    g.mauSaid = false;
    // Darf oder kann er nichts legen, ist gleich der Nächste dran.
    if (!(penalty ? g.rules.playAfterSeven : g.rules.playDrawn) || !legalMauPlays(g, seat).length) pass(after(seat));
    return g;
  }

  const played = card!;
  const wish = played.rank === 'B' ? (a as { wish: MauSuit }).wish : null;
  g.hands[seat] = g.hands[seat]!.filter((c) => c !== played);
  g.discard = [...g.discard, played];
  g.wish = wish;
  note({ type: 'play', seat, card: played, ...(wish ? { wish } : {}) });
  const left = g.hands[seat]!.length;
  if (left === 0) {
    g.winner = seat;
    g.turn = null;
    g.penalty = 0;
    return g;
  }
  if (left === 1 && g.rules.sayMau && !g.mauSaid) g.mauOpen = seat;
  if (played.rank === '7') g.penalty += 2;
  // Zu zweit wirkt eine Drehung nicht: Der andere ist ohnehin der Nächste.
  if (played.rank === '9' && g.rules.nineReverses) g.dir = g.dir === 1 ? -1 : 1;
  let next = after(seat);
  if (played.rank === '8') {
    note({ type: 'skip', seat: next });
    next = after(next);
  }
  if (played.rank === 'A' && g.rules.aceAgain) next = seat;
  pass(next);
  return g;
}

/** Minuspunkte einer übrig gebliebenen Karte. */
export const MAU_POINTS: Record<string, number> = { '7': 7, '8': 8, '9': 9, '10': 10, B: 20, D: 3, K: 4, A: 11 };
export const handPoints = (cards: readonly Card[]): number => cards.reduce((x, c) => x + (MAU_POINTS[c.rank] ?? 0), 0);

/** Hand zum Anzeigen ordnen: nach Farbe und Wert, Buben zuerst. */
export function sortMauHand(cards: readonly MauCard[]): MauCard[] {
  const key = (c: MauCard) => (c.rank === 'B' ? 0 : 100 * (1 + MAU_SUITS.indexOf(c.suit as MauSuit)) + MAU_RANKS.indexOf(c.rank)) * 10 + (c.rank === 'B' ? MAU_SUITS.indexOf(c.suit as MauSuit) * 2 : 0) + (c.pack ? 1 : 0);
  return [...cards].sort((a, b) => key(a) - key(b));
}
