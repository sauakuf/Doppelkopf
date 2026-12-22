import { describe, expect, it } from 'vitest';
import { type Card, type GameKind, FORMATS, createDeck, createRng, eyes, legalCards, shuffle, trickWinnerIndex } from '../src/index.js';
import { Solver, cardKey, kindTables } from '../src/skat-solver.js';

type Laid = { seat: number; card: Card };

/** Einfaches Minimax ohne Tricks: Augen (im Null: Stiche) des Alleinspielers. */
function brute(kind: GameKind, solo: number, hands: Card[][], trick: Laid[], turn: number): number {
  const n = hands.length;
  if (hands.every((h) => h.length === 0) && trick.length === 0) return 0;
  const vals = legalCards(hands[turn]!, trick.map((t) => t.card), kind).map((c) => {
    const rest = hands.map((h, s) => (s === turn ? h.filter((x) => x !== c) : h));
    const now = [...trick, { seat: turn, card: c }];
    if (now.length < n) return brute(kind, solo, rest, now, (turn + 1) % n);
    const w = now[trickWinnerIndex(now.map((t) => t.card), kind)]!.seat;
    const pts = kind === 'null' ? 1 : now.reduce((sum, t) => sum + eyes(t.card), 0);
    return (w === solo ? pts : 0) + brute(kind, solo, rest, [], w);
  });
  return (turn === solo) !== (kind === 'null') ? Math.max(...vals) : Math.min(...vals);
}

describe('schneller Löser', () => {
  it('stimmt mit einfachem Minimax überein: Farbe, Grand, Null, auch zu viert mit sechs Farben und mitten im Stich', () => {
    const rng = createRng(5);
    for (let n = 0; n < 150; n++) {
      const f = n % 3 === 2 ? FORMATS['fuenf-geber-setzt-aus'] : FORMATS.normal;
      const size = f.players === 4 ? 3 : 3 + (n % 2);
      const few = createDeck(f.suits).filter((c) => n % 2 === 0 || c.rank === 'B' || c.suit === 'herz' || c.suit === 'pik');
      const deck = shuffle(few, rng);
      if (deck.length < f.players * size) continue;
      const kinds: GameKind[] = [...f.suits, 'grand', 'null'];
      const kind = kinds[n % kinds.length]!;
      const hands = Array.from({ length: f.players }, (_, s) => deck.slice(s * size, (s + 1) * size));
      const solo = n % f.players;
      let turn = (n >> 2) % f.players;
      const trick: Laid[] = [];
      if (n % 5 < 3) {
        trick.push({ seat: turn, card: hands[turn]!.shift()! });
        turn = (turn + 1) % f.players;
      }
      const v = brute(kind, solo, hands, trick, turn);
      const code = (c: Card) => kindTables(kind, f).codeOf[cardKey(c)]!;
      const solver = new Solver(kind, f.players, f);
      solver.load(hands.map((h) => h.map(code)), [solo]);
      const laid = trick.map((x) => code(x.card));
      if (kind === 'null') expect(solver.atLeast(0, turn, laid)).toBe(v === 0);
      else for (const x of [v - 1, v, v + 1, 20, 30]) expect(solver.atLeast(x, turn, laid)).toBe(v >= x);
    }
  });

  it('gibt auf, wenn die erlaubten Suchknoten nicht reichen', () => {
    const deck = shuffle(createDeck(), createRng(1));
    const t = kindTables('herz');
    const solver = new Solver('herz');
    solver.load([0, 1, 2].map((s) => deck.slice(s * 10, s * 10 + 10).map((c) => t.codeOf[cardKey(c)]!)), [0]);
    expect(solver.atLeast(61, 0, [], 5)).toBeNull();
  });
});
