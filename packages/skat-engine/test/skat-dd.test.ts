import { describe, expect, it } from 'vitest';
import { type Card, type GameKind, type Seat, createDeck, createRng, eyes, legalCards, trickWinnerIndex } from '../src/index.js';
import { ddAtLeast, solveDD } from '../src/skat-dd.js';

/** Einfaches Minimax ohne Tricks zum Vergleich. */
function brute(kind: GameKind, solo: Seat, hands: Card[][], trick: { seat: Seat; card: Card }[], turn: Seat): number {
  if (hands.every((h) => h.length === 0) && trick.length === 0) return 0;
  const legal = legalCards(hands[turn]!, trick.map((t) => t.card), kind);
  const vals = legal.map((c) => {
    const nh = hands.map((h, s) => (s === turn ? h.filter((x) => x !== c) : h));
    const nt = [...trick, { seat: turn, card: c }];
    if (nt.length === 3) {
      const w = nt[trickWinnerIndex(nt.map((t) => t.card), kind)]!.seat;
      const pts = nt.reduce((n, t) => n + eyes(t.card), 0);
      return (w === solo ? pts : 0) + brute(kind, solo, nh, [], w);
    }
    return brute(kind, solo, nh, nt, ((turn + 1) % 3) as Seat);
  });
  return turn === solo ? Math.max(...vals) : Math.min(...vals);
}

describe('Löser mit offenen Karten', () => {
  it('stimmt mit einfachem Minimax überein', () => {
    const rng = createRng(5);
    for (let n = 0; n < 60; n++) {
      const deck = createDeck();
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [deck[i], deck[j]] = [deck[j]!, deck[i]!];
      }
      const kind = (['kreuz', 'pik', 'herz', 'karo', 'grand'] as const)[n % 5]!;
      const k = 3 + (n % 2);
      const hands = [deck.slice(0, k), deck.slice(k, 2 * k), deck.slice(2 * k, 3 * k)];
      const solo = (n % 3) as Seat;
      const turn = ((n + 1) % 3) as Seat;
      expect(solveDD({ kind, soloist: solo, hands, trick: [], turn })).toBe(brute(kind, solo, hands, [], turn));
      // Mit angefangenem Stich.
      const first = hands[turn]![0]!;
      const h2 = hands.map((h, s) => (s === turn ? h.slice(1) : h));
      const tr = [{ seat: turn, card: first }];
      const nx = ((turn + 1) % 3) as Seat;
      expect(solveDD({ kind, soloist: solo, hands: h2, trick: tr, turn: nx })).toBe(brute(kind, solo, h2, tr, nx));
    }
  });

  it('die schnelle Ja/Nein-Frage passt zur genauen Augenzahl', () => {
    const rng = createRng(11);
    for (let n = 0; n < 30; n++) {
      const deck = createDeck();
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [deck[i], deck[j]] = [deck[j]!, deck[i]!];
      }
      const hands = [deck.slice(0, 5), deck.slice(5, 10), deck.slice(10, 15)];
      const p = { kind: n % 2 ? ('grand' as const) : ('herz' as const), soloist: 0 as Seat, hands, trick: [], turn: (n % 3) as Seat };
      const exact = solveDD(p)!;
      for (const t of [exact - 1, exact, exact + 1, 31, 61]) expect(ddAtLeast(p, t)).toBe(exact >= t);
    }
  });
});
