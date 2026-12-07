import { describe, expect, it } from 'vitest';
import { legalCards, parseCardId } from '@doppelkopf/engine';
import { PUZZLES, face } from '../src/puzzles';

describe('Übungsaufgaben', () => {
  for (const p of PUZZLES) {
    it(`${p.title}: Antworten liegen auf der Hand und sind erlaubt`, () => {
      const hand = p.hand.map(parseCardId);
      const trick = p.trick.map(([, id]) => parseCardId(id));
      const legal = new Set(legalCards(hand, trick, 'karo').map((c) => `${c.suit}-${c.rank}`));
      expect(trick.length).toBeLessThan(4);
      for (const a of [...p.best, ...(p.ok ?? [])]) {
        expect(p.hand.map(face)).toContain(a);
        expect(legal.has(a)).toBe(true);
      }
      // Keine Karte doppelt auf dem Tisch.
      const all = [...p.hand, ...p.trick.map(([, id]) => id)];
      expect(new Set(all).size).toBe(all.length);
    });
  }
});
