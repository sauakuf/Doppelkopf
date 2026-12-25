/**
 * Karten und Meldungen bei Rommé: Sätze (gleicher Wert, verschiedene Farben) und Folgen (eine Farbe, lückenlos).
 * Ein Joker steht für eine bestimmte Karte; welche, ergibt sich aus der Meldung. Reine Funktionen ohne React.
 */
import { type Rank, type Suit, cardLabel } from '@doppelkopf/stiche-engine';

export type { Rank, Suit };
export const SUITS: readonly Suit[] = ['kreuz', 'pik', 'herz', 'karo'];
/** Von niedrig nach hoch; das Ass steht in Folgen vor der 2 oder hinter dem König. */
export const RANKS: readonly Rank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'B', 'D', 'K'];

/** `pack` unterscheidet gleiche Karten der beiden Blätter. */
export interface Natural {
  suit: Suit;
  rank: Rank;
  pack?: 1;
}
/** `rank` ist nur die Nummer des Jokers. */
export interface Joker {
  suit: 'joker';
  rank: string;
}
export type RCard = Natural | Joker;

export const isJoker = (c: RCard): c is Joker => c.suit === 'joker';
export const cardId = (c: RCard): string => `${c.suit}-${c.rank}${!isJoker(c) && c.pack ? '-b' : ''}`;
/** Umkehrung von `cardId`. */
export function parseCard(id: string): RCard {
  const [suit, rank, b] = id.split('-') as [string, string, string?];
  if (suit === 'joker' && /^[1-6]$/.test(rank)) return { suit, rank };
  if (!SUITS.includes(suit as Suit) || !RANKS.includes(rank as Rank)) throw new Error('Unbekannte Karte');
  return { suit: suit as Suit, rank: rank as Rank, ...(b ? { pack: 1 } : {}) };
}
export const label = (c: RCard): string => (isJoker(c) ? 'Joker' : cardLabel(c));

/** Zwei Blätter mit 52 Karten und die Joker. */
export function fullDeck(jokers: number): RCard[] {
  const one = SUITS.flatMap((suit) => RANKS.map((rank): Natural => ({ suit, rank })));
  return [...one, ...one.map((c): Natural => ({ ...c, pack: 1 })), ...Array.from({ length: jokers }, (_, i): Joker => ({ suit: 'joker', rank: String(i + 1) }))];
}

/** Platz in einer Folge: 1 bis 13; das hohe Ass (14) entscheidet die Folge selbst. */
const place = (r: Rank): number => RANKS.indexOf(r) + 1;
const rankAt = (at: number): Rank => RANKS[(at - 1) % 13]!;
/** Wert auf der Hand und in einer Meldung (nur das Ass vor der 2 zählt dort 1). */
export const JOKER_POINTS = 20;
const rankPoints = (r: Rank): number => (r === 'A' ? 11 : Math.min(10, place(r)));
const pointsAt = (at: number): number => (at === 1 ? 1 : rankPoints(rankAt(at)));
export const cardPoints = (c: RCard): number => (isJoker(c) ? JOKER_POINTS : rankPoints(c.rank));
export const handPoints = (cards: readonly RCard[]): number => cards.reduce((x, c) => x + cardPoints(c), 0);

/** Satz: Reihenfolge ohne Bedeutung. Folge: Karten von niedrig nach hoch, `low` ist der Platz der ersten. */
export type Meld = { type: 'set'; rank: Rank; cards: RCard[] } | { type: 'run'; suit: Suit; low: number; cards: RCard[] };

/** Höchstens so viele Joker wie echte Karten. */
const jokersOk = (cards: readonly RCard[]) => cards.filter(isJoker).length * 2 <= cards.length;

/** Diese Karten in dieser Reihenfolge als eine Meldung lesen, sonst null. */
export function readMeld(cards: readonly RCard[]): Meld | null {
  const real = cards.filter((c): c is Natural => !isJoker(c));
  if (cards.length < 3 || cards.length > 13 || real.length < 2 || !jokersOk(cards)) return null;
  const [a, b] = real as [Natural, Natural];
  if (a.rank === b.rank) {
    const suits = new Set(real.map((c) => c.suit));
    return cards.length <= 4 && real.every((c) => c.rank === a.rank) && suits.size === real.length ? { type: 'set', rank: a.rank, cards: [...cards] } : null;
  }
  // Der erste Platz folgt aus der ersten echten Karte. Mit dem Ass gibt es zwei Möglichkeiten.
  const at = cards.indexOf(a);
  const lows = (a.rank === 'A' ? [1, 14] : [place(a.rank)]).map((p) => p - at);
  for (const low of lows) {
    if (low < 1 || low + cards.length - 1 > 14) continue;
    if (cards.every((c, i) => (isJoker(c) ? !i || !isJoker(cards[i - 1]!) : c.suit === a.suit && c.rank === rankAt(low + i)))) return { type: 'run', suit: a.suit, low, cards: [...cards] };
  }
  return null;
}

export const meldPoints = (m: Meld): number => (m.type === 'set' ? m.cards.length * rankPoints(m.rank) : m.cards.reduce((x, _, i) => x + pointsAt(m.low + i), 0));

/** Wofür der Joker an Stelle `i` steht; im Satz sind es alle Farben, die noch fehlen. */
export function jokerFor(m: Meld, i: number): { suits: Suit[]; rank: Rank } {
  if (m.type === 'run') return { suits: [m.suit], rank: rankAt(m.low + i) };
  return { suits: SUITS.filter((s) => !m.cards.some((c) => c.suit === s)), rank: m.rank };
}

/** Die Meldung, nachdem `card` angelegt ist: im Satz egal wo, in der Folge vorn oder hinten. */
export function extendMeld(m: Meld, card: RCard, end: 'low' | 'high'): Meld | null {
  return readMeld(end === 'low' ? [card, ...m.cards] : [...m.cards, card]);
}

/** Tauscht `card` gegen den Joker, der für sie steht. */
export function swapJoker(m: Meld, card: RCard): { meld: Meld; joker: Joker } | null {
  if (isJoker(card)) return null;
  const i = m.cards.findIndex((c, k) => {
    if (!isJoker(c)) return false;
    const { suits, rank } = jokerFor(m, k);
    return rank === card.rank && suits.includes(card.suit);
  });
  return i < 0 ? null : { meld: { ...m, cards: m.cards.map((c, k) => (k === i ? card : c)) }, joker: m.cards[i] as Joker };
}

// ---------- Meldungen in einer Hand suchen ----------

/** Alle Meldungen aus `pool`, in denen `card` vorkommt; höchstens `maxRun` Karten je Folge. */
function meldsWith(card: Natural, pool: readonly Natural[], jokers: readonly Joker[], maxRun: number): Meld[] {
  const out: Meld[] = [];
  // Sätze: jede Auswahl der übrigen Farben.
  const mates = SUITS.filter((s) => s !== card.suit).flatMap((s) => pool.find((c) => c.suit === s && c.rank === card.rank) ?? []);
  for (let mask = 1; mask < 1 << mates.length; mask++) {
    const real = [card, ...mates.filter((_, i) => mask & (1 << i))];
    for (let j = Math.max(0, 3 - real.length); j <= Math.min(jokers.length, 4 - real.length, real.length); j++) out.push({ type: 'set', rank: card.rank, cards: [...real, ...jokers.slice(0, j)] });
  }
  // Folgen: von `card` aus erst nach oben, dann nach unten wachsen.
  const at = (p: number) => pool.find((c) => c.suit === card.suit && c.rank === rankAt(p));
  const grow = (low: number, cards: RCard[], used: number, down: boolean) => {
    if (cards.length >= 3 && jokersOk(cards)) out.push({ type: 'run', suit: card.suit, low, cards });
    if (cards.length >= maxRun) return;
    const step = (dir: 1 | -1) => {
      const p = dir === 1 ? low + cards.length : low - 1;
      // Ein Ass kann nicht an beiden Enden stehen: Die Folge hat höchstens 13 Karten.
      if (p < 1 || p > 14 || cards.length >= 13) return;
      const put = (c: RCard, n: number) => grow(dir === 1 ? low : p, dir === 1 ? [...cards, c] : [c, ...cards], n, dir === -1);
      const real = at(p);
      if (real) put(real, used);
      const beside = cards[dir === 1 ? cards.length - 1 : 0]!;
      if (used < jokers.length && !isJoker(beside)) put(jokers[used]!, used + 1);
    };
    if (!down) step(1);
    step(-1);
  };
  for (const p of card.rank === 'A' ? [1, 14] : [place(card.rank)]) grow(p, [card], 0, false);
  return out;
}

const split = (cards: readonly RCard[]) => ({ real: cards.filter((c): c is Natural => !isJoker(c)), jokers: cards.filter(isJoker) });
const without = <T extends RCard>(cards: readonly T[], used: readonly RCard[]): T[] => cards.filter((c) => !used.includes(c));

/**
 * Alle Karten restlos auf Meldungen verteilen: so viele Punkte wie möglich, bei gleichen Punkten so wenige Meldungen wie
 * möglich. Null, wenn es nicht aufgeht.
 */
export function arrange(cards: readonly RCard[]): Meld[] | null {
  let best: { melds: Meld[]; points: number } | null = null;
  const go = (real: readonly Natural[], jokers: readonly Joker[], melds: Meld[], points: number) => {
    const [card, ...pool] = real;
    if (!card) {
      if (!jokers.length && melds.length && (!best || points > best.points || (points === best.points && melds.length < best.melds.length))) best = { melds, points };
      return;
    }
    for (const m of meldsWith(card, pool, jokers, 13)) go(without(real, m.cards), without(jokers, m.cards), [...melds, m], points + meldPoints(m));
  };
  const { real, jokers } = split(cards);
  if (cards.length >= 3) go(sortByRun(real), jokers, [], 0);
  return (best as { melds: Meld[] } | null)?.melds ?? null;
}

const sortByRun = (cards: readonly Natural[]) => [...cards].sort((a, b) => SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || place(a.rank) - place(b.rank));

export interface Plan {
  melds: Meld[];
  /** Punkte der Meldungen auf dem Tisch. */
  points: number;
  /** Was auf der Hand bleibt. */
  rest: RCard[];
}

/**
 * Die besten Meldungen einer Hand: `worth` bewertet eine Auswahl (mehr ist besser), mindestens `keep` Karten bleiben übrig.
 * Folgen über fünf Karten sind zwei kürzere und müssen nicht eigens gesucht werden.
 */
export function bestPlan(hand: readonly RCard[], keep = 1, worth: (p: { rest: number; points: number; cards: number }) => number = (p) => -p.rest): Plan {
  const total = handPoints(hand);
  let best: Meld[] = [];
  let top = worth({ rest: total, points: 0, cards: 0 });
  const go = (real: readonly Natural[], jokers: readonly Joker[], melds: Meld[], gone: number, points: number, cards: number) => {
    const [card, ...pool] = real;
    if (!card) return;
    for (const m of meldsWith(card, pool, jokers, 5)) {
      const n = cards + m.cards.length;
      if (hand.length - n < keep) continue;
      const next = [...melds, m];
      const [g, p] = [gone + handPoints(m.cards), points + meldPoints(m)];
      const w = worth({ rest: total - g, points: p, cards: n });
      if (w > top) [best, top] = [next, w];
      go(without(pool, m.cards), without(jokers, m.cards), next, g, p, n);
    }
    // Die Karte bleibt auf der Hand.
    go(pool, jokers, melds, gone, points, cards);
  };
  const { real, jokers } = split(hand);
  go(sortByRun(real), jokers, [], 0, 0, 0);
  const used = best.flatMap((m) => m.cards);
  return { melds: best, points: best.reduce((x, m) => x + meldPoints(m), 0), rest: hand.filter((c) => !used.includes(c)) };
}

/** Hand ordnen: nach Farbe (für Folgen) oder nach Wert (für Sätze), Joker am Ende. */
export function sortHand(cards: readonly RCard[], by: 'farbe' | 'wert'): RCard[] {
  const order: readonly Suit[] = ['kreuz', 'herz', 'pik', 'karo'];
  const key = (c: RCard) => {
    if (isJoker(c)) return 10_000 + Number(c.rank);
    const [s, r] = [order.indexOf(c.suit), place(c.rank)];
    return (by === 'farbe' ? s * 100 + r : r * 100 + s) * 2 + (c.pack ? 1 : 0);
  };
  return [...cards].sort((a, b) => key(a) - key(b));
}
