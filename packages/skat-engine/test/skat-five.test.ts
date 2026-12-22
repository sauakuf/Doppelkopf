import { createRng } from '@doppelkopf/core';
import { describe, expect, it } from 'vitest';
import { FORMATS, type GameState, ISKO_RULES, KNEIPE_RULES, type RuleSet, type SkatVariant, applyAction, cardId, createGame, dealCards, defaultConfig, sameCard, skatBotAction } from '../src/index.js';
import { atLeast, fiveOutcome, fivePlans } from '../src/skat-five-eval.js';
import { cards } from './helpers.js';

const start = (seed: number, variant: SkatVariant, rules: RuleSet): GameState => {
  const { hands, skat } = dealCards(seed, variant);
  return createGame({ ...defaultConfig(0, rules), dealer: seed % hands.length, tableSize: 5, variant }, hands, skat);
};

describe('Meister zu fünft', () => {
  it.each([
    ['fuenf-geber-setzt-aus', KNEIPE_RULES],
    ['fuenf-alle-spielen', ISKO_RULES],
    ['fuenf-alle-spielen', { ...KNEIPE_RULES, partner: true, scoring: 'einfach' }],
  ] as const)('spielt ganze Spiele, reizt nach Gewinnchance, aber vorsichtiger als der Großmeister: %s', { timeout: 60_000 }, (variant, rules) => {
    const goes = { schwer: 0, profi: 0 };
    for (let seed = 1; seed <= 40; seed++) {
      const g = start(seed, variant, rules);
      const bids = (level: 'schwer' | 'profi') => skatBotAction(g, g.turn!, level, createRng(seed))!.type === 'bid';
      const careful = bids('schwer');
      const bold = bids('profi');
      if (careful) expect(bold).toBe(true);
      goes.schwer += Number(careful);
      goes.profi += Number(bold);
    }
    expect(goes.schwer).toBeGreaterThan(0);
    expect(goes.schwer).toBeLessThan(goes.profi);
    for (const seed of [1, 2, 3]) {
      const rng = createRng(seed);
      let g = start(seed, variant, rules);
      for (let i = 0; g.phase !== 'finished' && i < 200; i++) g = applyAction(g, skatBotAction(g, g.turn!, 'schwer', rng)!);
      expect(g.phase).toBe('finished');
    }
  });
});

describe('Großmeister zu fünft', () => {
  it.each([
    ['fuenf-geber-setzt-aus', ISKO_RULES],
    ['fuenf-geber-setzt-aus', KNEIPE_RULES],
    ['fuenf-alle-spielen', KNEIPE_RULES],
    ['fuenf-alle-spielen', { ...ISKO_RULES, partner: true }],
  ] as const)('spielt ganze Spiele nur mit erlaubten Zügen: %s', { timeout: 60_000 }, (variant, rules) => {
    for (const seed of [1, 2, 3]) {
      const rng = createRng(seed);
      let g = start(seed, variant, rules);
      for (let i = 0; g.phase !== 'finished' && i < 200; i++) g = applyAction(g, skatBotAction(g, g.turn!, 'profi', rng)!);
      expect(g.phase).toBe('finished');
    }
  });

  it('schaut fremde Karten nicht an: gleiche Entscheidung, wenn die anderen und der Skat vertauscht sind', { timeout: 60_000 }, () => {
    for (const seed of [4, 5, 6, 7]) {
      let g = start(seed, 'fuenf-alle-spielen', { ...ISKO_RULES, partner: true });
      const rng = createRng(seed);
      for (let i = 0; g.phase !== 'finished' && i < 24; i++) {
        const seat = g.turn!;
        const others = g.hands.map((_, s) => s).filter((s) => s !== seat);
        const pool = [...others.flatMap((s) => g.hands[s]!), ...g.skat].reverse();
        // Nur vor der ersten Karte: Danach verraten Fehlfarben etwas über die Blätter.
        if (g.phase !== 'playing') {
          const hands = g.hands.slice();
          let at = 0;
          for (const s of others) hands[s] = pool.slice(at, (at += g.hands[s]!.length));
          expect(skatBotAction({ ...g, hands, skat: pool.slice(at) }, seat, 'profi', createRng(1))).toEqual(skatBotAction(g, seat, 'profi', createRng(1)));
        }
        g = applyAction(g, skatBotAction(g, seat, 'leicht', rng)!);
      }
    }
  });

  it('starkes Blatt hat gute Chancen, schwaches schlechte', () => {
    const f = FORMATS['fuenf-alle-spielen'];
    const strong = cards('kreuz-B pik-B herz-B herz-A herz-10 herz-K herz-9 kreuz-A pik-A');
    const weak = cards('herz-7 herz-8 pik-9 pik-K kreuz-8 kreuz-D karo-9 karo-K herz-D');
    const away = cards('karo-10 karo-7 pik-7');
    const chance = (hand: typeof strong) => atLeast(fiveOutcome(f, 'herz', hand, away, 0, null), 61);
    expect(chance(strong)).toBeGreaterThan(0.85);
    expect(chance(weak)).toBeLessThan(0.4);
  });

  it('Pläne drücken genau die Skatkarten und rufen nur Asse, die fehlen', () => {
    const { hands, skat } = dealCards(11, 'fuenf-alle-spielen');
    const all = [...hands[0]!, ...skat];
    const plans = fivePlans(FORMATS['fuenf-alle-spielen'], all, 0, { bid: 16, rules: { ...ISKO_RULES, partner: true }, bockFactor: 1, tableSize: 5 }, true);
    for (const p of plans) {
      expect(new Set(p.discard.map(cardId)).size).toBe(3);
      expect(p.discard.every((c) => all.some((x) => sameCard(x, c)))).toBe(true);
      if (p.ruf) expect(all.some((c) => c.suit === p.ruf && c.rank === 'A')).toBe(false);
    }
  });
});
