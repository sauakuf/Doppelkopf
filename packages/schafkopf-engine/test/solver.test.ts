import { createRng, shuffle } from '@doppelkopf/core';
import { describe, expect, it } from 'vitest';
import { type World, bits, legalMask, playIn, playOut, policy, solve } from '../src/sim.js';
import { newSearch, solveFast } from '../src/solver.js';

const MODES = ['herz', 'kreuz', 'wenz', 'geier'] as const;

/** Zufällige Welt, bis auf `left` Karten je Hand heruntergespielt, dazu `extra` Karten des nächsten Stichs. */
function world(seed: number, left: number, extra: number): World {
  const rng = createRng(seed);
  const deck = shuffle(Array.from({ length: 32 }, (_, i) => i), rng);
  const hands = [0, 1, 2, 3].map((s) => deck.slice(s * 8, s * 8 + 8).reduce((m, c) => m | (1 << c), 0));
  const mode = MODES[seed % 4]!;
  const ruf = mode === 'herz' && seed % 8 < 4;
  // Gerufen wird das Ass in Kreuz (Karte 0), Spieler ist der Sitz nach dem Halter.
  const holder = hands.findIndex((h) => h & 1);
  const declarer = (holder + 1) & 3;
  const w: World = { mode, hands, turn: seed & 3, cards: [], seats: [], party: (1 << declarer) | (ruf ? 1 << holder : 0), declarer, ramsch: false, ace: ruf ? 0 : -1, called: false, eyes: [0, 0, 0, 0], tricks: [0, 0, 0, 0] };
  for (let i = 0; i < (8 - left) * 4 + extra; i++) {
    const legal = bits(legalMask(w, w.turn));
    playIn(w, rng() < 0.5 ? policy(w) : legal[Math.floor(rng() * legal.length)]!);
  }
  return w;
}

describe('Löser für offene Karten', () => {
  it('rechnet dasselbe wie das vollständige Durchprobieren', () => {
    for (let seed = 1; seed <= 240; seed++) {
      const w = world(seed, 4, seed % 4);
      const v = solve(w);
      newSearch();
      expect(solveFast(w)).toBe(v);
      newSearch();
      for (const x of [31, 61, 91]) expect(solveFast(w, 1e9, x - 1, x) >= x).toBe(v >= x);
    }
  });

  it('hört beim Limit auf und verändert die Welt nicht', () => {
    const w = world(5, 8, 0);
    const before = JSON.stringify(w);
    newSearch();
    expect(solveFast(w, 50)).toBe(-1);
    expect(JSON.stringify(w)).toBe(before);
    expect(playOut(w).eyes.reduce((a, b) => a + b)).toBe(120);
  });
});
