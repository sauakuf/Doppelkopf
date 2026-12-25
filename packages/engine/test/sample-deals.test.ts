import { describe, expect, it } from 'vitest';
import { type Card, DEFAULT_RULES, type GameState, type Seat, allPlays, applyAction, createDeck, createGame, createRng, defaultConfig, isTrump, sameCard, sampleDeals, shuffle } from '../src/index.js';
import { handsWith } from './helpers.js';

const trumps = (h: readonly Card[]) => h.filter((c) => isTrump(c, 'damen')).length;

/** Damensolo von Spieler 0: Im ersten Stich spielt er eine Dame, Spieler 2 kann nicht bedienen. */
function damenSolo(): GameState {
  const hands = handsWith({
    0: 'kreuz-D-1 kreuz-D-2 pik-D-1 herz-D-1 kreuz-A-1 kreuz-A-2 pik-A-1 pik-A-2 herz-A-1 herz-A-2 karo-A-1 karo-A-2',
    1: 'karo-D-1 karo-10-1 kreuz-10-1 kreuz-K-1 pik-10-1 pik-K-1 herz-10-1 herz-K-1 karo-K-1 kreuz-9-1 pik-9-1 herz-9-1',
    2: 'karo-10-2 kreuz-10-2 kreuz-K-2 pik-10-2 pik-K-2 herz-10-2 herz-K-2 karo-K-2 kreuz-9-2 pik-9-2 herz-9-2 karo-9-2',
  });
  let s = createGame(defaultConfig(3, { ...DEFAULT_RULES, pflichtsolo: false }), hands);
  s = applyAction(s, { type: 'declare', seat: 0, reservation: { type: 'solo', kind: 'damen' } });
  for (const seat of [1, 2, 3] as Seat[]) s = applyAction(s, { type: 'declare', seat, reservation: { type: 'gesund' } });
  for (const card of ['kreuz-D-1', 'karo-D-1', 'karo-9-2', 'karo-D-2']) s = applyAction(s, { type: 'play', seat: s.turn!, card });
  return s;
}

describe('Probeverteilungen im Solo', () => {
  it('wer Trumpf nicht bedient hat, bekommt keinen; die übrigen Trümpfe verteilen sich gleichmäßig', () => {
    // Vorgeführt: Dann wird beim Solisten kein starkes Blatt angenommen und nur die Verteilung zählt.
    const solo = damenSolo();
    const s = { ...solo, contract: { ...solo.contract, vorgefuehrt: true } } as GameState;
    const mean = (deals: Card[][][], seat: Seat) => deals.reduce((a, d) => a + trumps(d[seat]!), 0) / deals.length;
    const deals = sampleDeals(s, 1, 3000, createRng(1));
    expect(deals).toHaveLength(3000);
    for (const d of deals) {
      expect(trumps(d[2]!)).toBe(0);
      expect(d.map((h) => h.length)).toEqual([11, 11, 11, 11]);
    }
    // Maßstab: blind mischen und nur Verteilungen behalten, in denen Spieler 2 keinen Trumpf hat.
    const seen = [...s.hands[1]!, ...allPlays(s).map((p) => p.card)];
    const unseen = createDeck(true).filter((c) => !seen.some((x) => sameCard(x, c)));
    const rng = createRng(2);
    const exact: Card[][][] = [];
    while (exact.length < 2000) {
      const p = shuffle(unseen, rng);
      const d = [p.slice(0, 11), [], p.slice(11, 22), p.slice(22)];
      if (trumps(d[2]!) === 0) exact.push(d);
    }
    expect(Math.abs(mean(deals, 0) - mean(exact, 0))).toBeLessThan(0.15);
    expect(Math.abs(mean(deals, 3) - mean(exact, 3))).toBeLessThan(0.15);
  });

  it('beim freiwilligen Solo hat der Solist meist mehr Trümpfe als ein zufälliger Mitspieler', () => {
    const deals = sampleDeals(damenSolo(), 1, 300, createRng(4));
    const sum = (seat: Seat) => deals.reduce((a, d) => a + trumps(d[seat]!), 0);
    expect(deals).toHaveLength(300);
    expect(sum(0)).toBeGreaterThan(sum(3) * 1.3);
  });

  it('jede Karte liegt genau einmal bei jemandem', () => {
    const s = damenSolo();
    for (const d of sampleDeals(s, 3, 50, createRng(3))) {
      const all = [...d.flat(), ...allPlays(s).map((p) => p.card)];
      expect(createDeck(true).every((c) => all.filter((x) => sameCard(x, c)).length === 1)).toBe(true);
    }
  });
});
