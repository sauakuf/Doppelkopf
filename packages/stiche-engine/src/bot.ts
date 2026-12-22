/**
 * Computergegner. Sie sehen nur, was ein Spieler am Tisch sieht: eigene Hand, Trumpfkarte, Ansagen und gespielte Karten.
 *
 * `leicht` schätzt seine Stiche nach Faustregel und spielt danach. `mittel` und `schwer` verteilen die unbekannten Karten
 * viele Male zufällig (passend zu dem, was man weiß), spielen jede Möglichkeit mit derselben Faustregel zu Ende und nehmen
 * die mit den meisten Punkten.
 */
import { type Card, RANKS, SUITS, cardId, strength } from './cards.js';
import { type Action, type GameState, legalBids, legalPlays, scoreOf, trumpOf } from './game.js';

export type BotLevel = 'leicht' | 'mittel' | 'schwer';
export const BOT_LEVELS: readonly BotLevel[] = ['leicht', 'mittel', 'schwer'];

export const BOT_TUNING = {
  mittel: { samples: 6, fit: 1, spite: 0 },
  /**
   * `fit`: So viele Verteilungen werden je Probespiel gezogen; genommen wird die, die am besten zu den Ansagen passt.
   * `spite`: So viel zählen die Punkte der anderen (Durchschnitt) gegen die eigenen.
   */
  schwer: { samples: 120, fit: 4, spite: 0.3 },
};

type Rng = () => number;

// Karten als Zahlen: Farbe × 13 + Stärke. Das macht die Probespiele schnell.
const toInt = (c: Card): number => SUITS.indexOf(c.suit) * 13 + strength(c);
const suitOf = (c: number): number => (c / 13) | 0;
const rankOf = (c: number): number => c % 13;
export const fromInt = (c: number): Card => ({ suit: SUITS[suitOf(c)]!, rank: RANKS[12 - rankOf(c)]! });

/** Chance einer Karte auf einen Stich mit vielen Karten auf der Hand (Stärke 0 bis 12). */
const LONG_SIDE = [0, 0, 0, 0, 0, 0.02, 0.04, 0.06, 0.1, 0.17, 0.33, 0.58, 0.85];
const LONG_TRUMP = [0.2, 0.22, 0.25, 0.28, 0.32, 0.37, 0.43, 0.5, 0.58, 0.68, 0.8, 0.92, 1];

/** Geschätzte Stiche einer Hand. */
export function estimateTricks(hand: readonly number[], trump: number, players: number): number {
  const w = Math.min(1, (hand.length - 1) / 5);
  let sum = 0;
  for (const c of hand) {
    const r = rankOf(c);
    const isTrump = suitOf(c) === trump;
    // Mit einer einzigen Karte zählt nur, wie viele der anderen Karten schwächer sind.
    const beaten = 51 - (12 - r) - (isTrump || trump < 0 ? 0 : 13);
    const short = (beaten / 51) ** (players - 1) * (isTrump ? 1 : 0.6);
    const long = (isTrump ? LONG_TRUMP : LONG_SIDE)[r]! * (4 / Math.max(4, players)) ** (isTrump ? 0.3 : 0.6);
    sum += short * (1 - w) + long * w;
  }
  return sum;
}

const beats = (c: number, best: number, trump: number): boolean => (suitOf(c) === suitOf(best) ? c > best : suitOf(c) === trump);

/** Faustregel: Wer noch Stiche braucht, holt sie; wer genug hat, wirft hohe Karten ab, ohne zu gewinnen. */
function ruleCard(hand: readonly number[], table: readonly number[], players: number, trump: number, need: number): number {
  const value = (c: number) => rankOf(c) + (suitOf(c) === trump ? 13 : 0);
  const pick = (cs: readonly number[], high: boolean) => cs.reduce((a, b) => (value(b) > value(a) === high ? b : a));
  if (!table.length) return pick(hand, need > 0);
  const led = suitOf(table[0]!);
  const follow = hand.filter((c) => suitOf(c) === led);
  const legal = follow.length ? follow : hand;
  let best = table[0]!;
  for (const c of table) if (beats(c, best, trump)) best = c;
  const winners = legal.filter((c) => beats(c, best, trump));
  const losers = legal.filter((c) => !beats(c, best, trump));
  const last = table.length === players - 1;
  if (need > 0) {
    if (!winners.length) return pick(losers, false);
    // Als Letzter und beim Stechen reicht die kleinste Karte, die gewinnt.
    return pick(winners, !last && follow.length > 0);
  }
  return losers.length ? pick(losers, true) : pick(winners, last);
}

interface Sim {
  hands: number[][];
  table: number[];
  leader: number;
  won: number[];
  bids: readonly number[];
}

/** Spielt eine Verteilung nach der Faustregel zu Ende; `first`: vorgegebene erste Karte. Liefert die Stiche. */
function playOut(s: Sim, trump: number, first: number | null): number[] {
  const n = s.hands.length;
  const hands = s.hands.map((h) => h.slice());
  const won = s.won.slice();
  let table = s.table.slice();
  let leader = s.leader;
  let forced = first;
  while (table.length || hands[leader]!.length) {
    while (table.length < n) {
      const seat = (leader + table.length) % n;
      const hand = hands[seat]!;
      const c = forced ?? ruleCard(hand, table, n, trump, s.bids[seat]! - won[seat]!);
      forced = null;
      hand.splice(hand.indexOf(c), 1);
      table.push(c);
    }
    let best = 0;
    for (let i = 1; i < n; i++) if (beats(table[i]!, table[best]!, trump)) best = i;
    leader = (leader + best) % n;
    won[leader]!++;
    table = [];
  }
  return won;
}

/** Was Spieler `seat` weiß, als Zahlen. */
interface Knowledge {
  hand: number[];
  /** Karten, die irgendwo bei den anderen oder im Rest liegen. */
  unknown: number[];
  /** Je Spieler: Farben, die er nicht mehr hat (er hat dort nicht bedient). */
  voids: boolean[][];
  /** Je Spieler: schon gespielte Karten. */
  played: number[][];
}

function knowledge(g: GameState, seat: number): Knowledge {
  const n = g.hands.length;
  const hand = g.hands[seat]!.map(toInt);
  const seen = new Set(hand);
  if (g.trumpCard) seen.add(toInt(g.trumpCard));
  const voids = Array.from({ length: n }, () => [false, false, false, false]);
  const played: number[][] = Array.from({ length: n }, () => []);
  for (const plays of [...g.tricks.map((t) => t.plays), g.current])
    for (const p of plays) {
      const c = toInt(p.card);
      seen.add(c);
      played[p.seat]!.push(c);
      const led = plays[0]!.card.suit;
      if (p.card.suit !== led) voids[p.seat]![SUITS.indexOf(led)] = true;
    }
  return { hand, unknown: Array.from({ length: 52 }, (_, c) => c).filter((c) => !seen.has(c)), voids, played };
}

/** Unbekannte Karten zufällig verteilen, passend zu den bekannten Fehlfarben. */
function deal(k: Knowledge, sizes: readonly number[], seat: number, rng: Rng): number[][] {
  const n = sizes.length;
  for (let attempt = 0; ; attempt++) {
    const strict = attempt < 20;
    const hands: number[][] = Array.from({ length: n }, () => []);
    hands[seat] = k.hand;
    const room = sizes.map((s, i) => (i === seat ? 0 : s));
    // Der letzte „Spieler“ ist der Rest, der nicht im Spiel ist.
    room.push(k.unknown.length - room.reduce((a, b) => a + b, 0));
    const may = (c: number, i: number) => room[i]! > 0 && (i === n || !strict || !k.voids[i]![suitOf(c)]);
    const choices = (c: number) => k.voids.reduce((a, v, i) => a + (i !== seat && !v[suitOf(c)] ? 1 : 0), 0);
    // Karten, die nur wenige haben können, zuerst; sonst zufällige Reihenfolge.
    const cards = k.unknown.map((c) => ({ c, o: choices(c) + rng() })).sort((a, b) => a.o - b.o);
    let ok = true;
    for (const { c } of cards) {
      let total = 0;
      for (let i = 0; i <= n; i++) if (may(c, i)) total += room[i]!;
      if (!total) {
        ok = false;
        break;
      }
      let x = rng() * total;
      let to = -1;
      for (let i = 0; i <= n; i++)
        if (may(c, i)) {
          to = i;
          x -= room[i]!;
          if (x < 0) break;
        }
      room[to]!--;
      if (to < n) hands[to]!.push(c);
    }
    if (ok) return hands;
  }
}

function think(g: GameState, seat: number, rng: Rng, tuning: { samples: number; fit: number; spite: number }): Action {
  const n = g.hands.length;
  const trump = g.trumpCard ? SUITS.indexOf(trumpOf(g)!) : -1;
  const k = knowledge(g, seat);
  const bidding = g.phase === 'bidding';
  const own = estimateTricks(k.hand, trump, n);
  // Beim Ansagen nur Zahlen in der Nähe der Schätzung prüfen.
  const options = bidding ? legalBids(g).filter((b) => Math.abs(b - own) <= 2.5) : legalPlays(g).map(toInt);
  if (!options.length) options.push(legalBids(g)[0]!);
  const value = options.map(() => 0);
  const sizes = g.hands.map((h) => h.length);
  const leader = g.current[0]?.seat ?? (bidding ? (g.dealer + 1) % n : seat);
  const table = g.current.map((p) => toInt(p.card));
  for (let s = 0; options.length > 1 && s < tuning.samples; s++) {
    let hands: number[][] = [];
    let bestFit = Infinity;
    for (let f = 0; f < tuning.fit; f++) {
      const h = deal(k, sizes, seat, rng);
      let miss = 0;
      if (tuning.fit > 1) g.bids.forEach((b, i) => i !== seat && b !== null && (miss += Math.abs(b - estimateTricks([...h[i]!, ...k.played[i]!], trump, n))));
      if (miss < bestFit) [bestFit, hands] = [miss, h];
    }
    const bids = g.bids.map((b, i) => b ?? Math.round(estimateTricks(hands[i]!, trump, n)));
    options.forEach((o, i) => {
      if (bidding) bids[seat] = o;
      const won = playOut({ hands, table, leader, won: g.won, bids }, trump, bidding ? null : o);
      let others = 0;
      won.forEach((w, p) => p !== seat && (others += scoreOf(g.rules, bids[p]!, w)));
      value[i]! += scoreOf(g.rules, bids[seat]!, won[seat]!) - (tuning.spite * others) / (n - 1);
    });
  }
  const best = options[value.indexOf(Math.max(...value))]!;
  return bidding ? { type: 'bid', seat, tricks: best } : { type: 'play', seat, card: cardId(fromInt(best)) };
}

/** Zug des Computers auf Platz `seat`, oder null, wenn er nicht dran ist. */
export function botAction(g: GameState, seat: number, level: BotLevel, rng: Rng): Action | null {
  if (g.turn !== seat || g.phase === 'finished') return null;
  if (level !== 'leicht') return think(g, seat, rng, BOT_TUNING[level]);
  const n = g.hands.length;
  const trump = g.trumpCard ? SUITS.indexOf(trumpOf(g)!) : -1;
  const hand = g.hands[seat]!.map(toInt);
  if (g.phase === 'bidding') {
    const want = estimateTricks(hand, trump, n) + (rng() - 0.5) * 0.8;
    const near = legalBids(g).reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a));
    return { type: 'bid', seat, tricks: near };
  }
  const card = ruleCard(hand, g.current.map((p) => toInt(p.card)), n, trump, g.bids[seat]! - g.won[seat]!);
  return { type: 'play', seat, card: cardId(fromInt(card)) };
}
