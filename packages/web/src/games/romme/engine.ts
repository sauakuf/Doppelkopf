/**
 * Spiellogik Rommé als reine Funktionen: 2 bis 6 Spieler, zwei Blätter mit 52 Karten und Jokern, jeder bekommt 13 Karten.
 * Grundlage sind die Richtlinien des Deutschen Skatverbands (pagat.com/docs/2012-01-07_Richtlinien_Romme.pdf), gezählt
 * werden aber wie zu Hause üblich nur die Karten auf der Hand. Ohne React, läuft auch am Server.
 */
import { IllegalActionError, createRng, shuffle } from '@doppelkopf/core';
import { passLeft } from '../rematch';
import { type Meld, type RCard, arrange, cardId, extendMeld, fullDeck, handPoints, meldPoints, readMeld, swapJoker } from './melds';

export const ROMME_PLAYERS = { min: 2, max: 6 } as const;
export const HAND_SIZE = 13;
export const FIRST_MELDS = [0, 30, 40, 50] as const;
export const JOKERS = [2, 4, 6] as const;

export interface RommeRules {
  /** So viele Punkte braucht das erste Auslegen (0: beliebig). */
  first: number;
  jokers: number;
  /** Die oberste Karte der Ablage darf man auch nehmen, bevor man ausgelegt hat. */
  takeEarly: boolean;
  /** Wer alles in einem Zug auslegt, lässt die Minuspunkte der anderen doppelt zählen. */
  handDouble: boolean;
  /** Revanche: Nach dem Spiel darf man dieselben Karten noch einmal verlangen (fehlt: aus). */
  rematch?: boolean;
}
export const ROMME_RULES: RommeRules = { first: 40, jokers: 6, takeEarly: true, handDouble: true };

export type RommeAction =
  | { type: 'draw'; seat: number; from: 'stock' | 'discard' }
  /** Eine oder mehrere Meldungen auslegen, Folgen von niedrig nach hoch. */
  | { type: 'meld'; seat: number; melds: string[][] }
  /** Eine Karte an Meldung Nummer `meld` anlegen (im Satz ist `end` egal). */
  | { type: 'add'; seat: number; meld: number; card: string; end: 'low' | 'high' }
  /** Eine Karte gegen den Joker tauschen, der für sie liegt. */
  | { type: 'swap'; seat: number; meld: number; card: string }
  | { type: 'discard'; seat: number; card: string };

/** Was am Tisch zu sehen war. Verrät nie eine vom Stapel gezogene Karte. */
export type RommeEvent =
  | { type: 'draw'; seat: number }
  | { type: 'take'; seat: number; card: RCard }
  | { type: 'meld'; seat: number; cards: RCard[][]; points: number }
  | { type: 'add'; seat: number; card: RCard }
  | { type: 'swap'; seat: number; card: RCard }
  | { type: 'discard'; seat: number; card: RCard };

export interface RommeDeal {
  hands: RCard[][];
  /** Die letzte Karte wird zuerst gezogen. */
  stock: RCard[];
  /** Die erste offene Karte. */
  first: RCard;
  dealer: number;
  /** Zufall fürs Neumischen der Ablage. */
  seed: number;
}

export interface RommeState {
  rules: RommeRules;
  hands: RCard[][];
  /** Verdeckter Stapel, die letzte Karte wird zuerst gezogen. */
  stock: RCard[];
  /** Ablage, die letzte Karte liegt oben. */
  discard: RCard[];
  /** Was ausliegt; jeder darf überall anlegen. */
  melds: (Meld & { by: number })[];
  /** Wer schon ausgelegt hat. */
  out: boolean[];
  /** Wer dran ist (null: Spiel zu Ende). */
  turn: number | null;
  /** Der Spieler am Zug hat schon gezogen. */
  drawn: boolean;
  /** Eben von der Ablage genommen: Diese Karte darf nicht gleich wieder dorthin. */
  taken: string | null;
  /** Hatte der Spieler am Zug schon vor diesem Zug ausgelegt? */
  wasOut: boolean;
  winner: number | null;
  /** Der Sieger hat alles in einem Zug ausgelegt. */
  hand: boolean;
  /** Die letzten Ereignisse, neueste zuletzt. */
  log: RommeEvent[];
  moves: number;
  seed: number;
  /** Wie gegeben wurde und alle Züge (fehlen in Gedankenspielen des Computers). */
  deal?: RommeDeal;
  actions?: RommeAction[];
}

const LOG_MAX = 16;

/** Geben: Links vom Geber geht es los, die nächste Karte beginnt die Ablage. */
export function createRomme(rules: RommeRules, players: number, dealer: number, seed: number): RommeState {
  const deck = shuffle(fullDeck(rules.jokers), createRng(seed));
  const hands = Array.from({ length: players }, (_, p) => deck.slice(p * HAND_SIZE, (p + 1) * HAND_SIZE));
  const stock = deck.slice(players * HAND_SIZE);
  return startRomme(rules, { hands, first: stock.pop()!, stock, dealer, seed });
}

/** Dieselben Karten noch einmal: Jeder bekommt das Blatt seines rechten Nachbarn, der Stapel wird neu gemischt. */
export const rommeRematchDeal = (d: RommeDeal, dealer: number, seed: number): RommeDeal => ({ ...d, hands: passLeft(d.hands), stock: shuffle(d.stock, createRng(seed)), dealer, seed });

export function startRomme(rules: RommeRules, deal: RommeDeal): RommeState {
  const { hands, stock, first, dealer, seed } = deal;
  return { rules, deal, actions: [], hands, stock, discard: [first], melds: [], out: hands.map(() => false), turn: (dealer + 1) % hands.length, drawn: false, taken: null, wasOut: false, winner: null, hand: false, log: [], moves: 0, seed };
}

export const topCard = (g: RommeState): RCard | undefined => g.discard[g.discard.length - 1];
export const canDraw = (g: RommeState, seat: number): boolean => g.turn === seat && !g.drawn;
export const canTake = (g: RommeState, seat: number): boolean => canDraw(g, seat) && g.discard.length > 0 && (g.rules.takeEarly || g.out[seat]!);
export const canPlay = (g: RommeState, seat: number): boolean => g.turn === seat && g.drawn;

/** Passen diese Karten gerade zum Auslegen? Mit der Begründung, wenn nicht. */
export function checkMelds(g: RommeState, seat: number, melds: readonly Meld[]): string | null {
  const points = melds.reduce((x, m) => x + meldPoints(m), 0);
  if (!g.out[seat] && points < g.rules.first) return `Das erste Auslegen braucht ${g.rules.first} Punkte, das sind ${points}.`;
  return g.hands[seat]!.length - melds.reduce((x, m) => x + m.cards.length, 0) < 1 ? 'Eine Karte musst du zum Ablegen behalten.' : null;
}

/** Die ausgewählten Karten als Meldungen, oder warum es nicht geht. */
export function meldChoice(g: RommeState, seat: number, cards: readonly RCard[]): { melds: Meld[]; points: number; problem: string | null } | null {
  const melds = arrange(cards);
  return melds && { melds, points: melds.reduce((x, m) => x + meldPoints(m), 0), problem: checkMelds(g, seat, melds) };
}

const illegal = (text: string): never => {
  throw new IllegalActionError(text);
};

/** Ein Zug. Ungültige Züge werfen `IllegalActionError`, der alte Stand bleibt unverändert. */
export function applyRomme(old: RommeState, a: RommeAction): RommeState {
  if (old.winner !== null) illegal('Das Spiel ist zu Ende');
  if (!Number.isInteger(a.seat) || old.turn !== a.seat) illegal('Nicht am Zug');
  const g: RommeState = { ...old, hands: [...old.hands], melds: [...old.melds], log: [...old.log], moves: old.moves + 1, ...(old.actions ? { actions: [...old.actions, a] } : {}) };
  const { seat } = a;
  const hand = g.hands[seat]!;
  const note = (e: RommeEvent) => {
    g.log.push(e);
    if (g.log.length > LOG_MAX) g.log.shift();
  };
  const find = (id: string): RCard => hand.find((c) => cardId(c) === id) ?? illegal('Diese Karte hast du nicht');

  if (a.type === 'draw') {
    if (g.drawn) illegal('Du hast schon gezogen');
    g.drawn = true;
    if (a.from === 'discard') {
      if (!canTake(old, seat)) illegal('Die Ablage darfst du erst nehmen, wenn du ausgelegt hast');
      const card = topCard(g)!;
      g.discard = g.discard.slice(0, -1);
      g.hands[seat] = [...hand, card];
      g.taken = cardId(card);
      note({ type: 'take', seat, card });
      return g;
    }
    if (a.from !== 'stock') illegal('Unbekannter Stapel');
    // Leerer Stapel: Die Ablage wird ohne die oberste Karte neu gemischt.
    if (!g.stock.length && g.discard.length > 1) {
      g.stock = shuffle(g.discard.slice(0, -1), createRng(g.seed + g.moves * 7919));
      g.discard = g.discard.slice(-1);
    }
    // Ist gar keine Karte mehr da, geht es ohne Ziehen weiter.
    g.hands[seat] = [...hand, ...g.stock.slice(-1)];
    g.stock = g.stock.slice(0, -1);
    note({ type: 'draw', seat });
    return g;
  }

  if (!g.drawn) illegal('Erst ziehen');
  switch (a.type) {
    case 'meld': {
      if (!Array.isArray(a.melds) || !a.melds.length || !a.melds.every(Array.isArray)) illegal('Nichts ausgewählt');
      const ids = a.melds.flat();
      if (new Set(ids).size !== ids.length) illegal('Jede Karte zählt nur einmal');
      const melds = a.melds.map((m) => readMeld(m.map(find)) ?? illegal('Das ist kein Satz und keine Folge'));
      const problem = checkMelds(old, seat, melds);
      if (problem) illegal(problem);
      g.hands[seat] = hand.filter((c) => !ids.includes(cardId(c)));
      g.melds.push(...melds.map((m) => ({ ...m, by: seat })));
      g.out = g.out.map((x, i) => x || i === seat);
      note({ type: 'meld', seat, cards: melds.map((m) => m.cards), points: melds.reduce((x, m) => x + meldPoints(m), 0) });
      return g;
    }
    case 'add':
    case 'swap': {
      if (!g.out[seat]) illegal('Anlegen darfst du erst, wenn du selbst ausgelegt hast');
      const card = find(a.card);
      const m = g.melds[a.meld] ?? illegal('Unbekannte Meldung');
      const put = (next: Meld) => (g.melds[a.meld] = { ...next, by: m.by });
      if (a.type === 'swap') {
        const { meld, joker } = swapJoker(m, card) ?? illegal('Hier liegt kein Joker für diese Karte');
        put(meld);
        g.hands[seat] = [...hand.filter((c) => c !== card), joker];
      } else {
        if (hand.length < 2) illegal('Eine Karte musst du zum Ablegen behalten');
        put(extendMeld(m, card, a.end === 'low' ? 'low' : 'high') ?? illegal('Diese Karte passt hier nicht'));
        g.hands[seat] = hand.filter((c) => c !== card);
      }
      note({ type: a.type, seat, card });
      return g;
    }
    case 'discard': {
      const card = find(a.card);
      if (a.card === g.taken && hand.length > 1) illegal('Die eben genommene Karte darfst du nicht gleich wieder ablegen');
      g.hands[seat] = hand.filter((c) => c !== card);
      g.discard = [...g.discard, card];
      note({ type: 'discard', seat, card });
      if (!g.hands[seat]!.length) {
        g.winner = seat;
        g.hand = !g.wasOut;
        g.turn = null;
      } else {
        g.turn = (seat + 1) % g.hands.length;
        g.wasOut = g.out[g.turn]!;
      }
      g.drawn = false;
      g.taken = null;
      return g;
    }
    default:
      return illegal('Unbekannter Zug');
  }
}

/** Minuspunkte des beendeten Spiels je Spieler. */
export const gamePoints = (g: RommeState): number[] => g.hands.map((h) => handPoints(h) * (g.hand && g.rules.handDouble ? 2 : 1));

/** Wie sich diese Karte an Meldung `i` anlegen (vorn oder hinten) oder gegen einen Joker tauschen lässt; leer, wenn gar nicht. */
export function fitsAt(g: RommeState, seat: number, i: number, card: RCard): RommeAction[] {
  const m = g.melds[i];
  if (!m || !canPlay(g, seat) || !g.out[seat]) return [];
  const move = { seat, meld: i, card: cardId(card) };
  if (swapJoker(m, card)) return [{ type: 'swap', ...move }];
  if (g.hands[seat]!.length < 2) return [];
  const ends = m.type === 'set' ? (['high'] as const) : (['low', 'high'] as const);
  return ends.filter((end) => extendMeld(m, card, end)).map((end) => ({ type: 'add', ...move, end }));
}
