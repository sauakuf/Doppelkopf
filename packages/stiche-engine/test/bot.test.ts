import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type BotLevel, type GameState, BOT_LEVELS, BOT_TUNING, DEFAULT_RULES, applyAction, botAction, createGame, createRng, maxCards } from '../src/index';

function run(g: GameState, level: (seat: number) => BotLevel, seed: number): GameState {
  for (let i = 0; g.turn !== null; i++) g = applyAction(g, botAction(g, g.turn, level(g.turn), createRng(seed + i))!);
  return g;
}
const start = (players: number, cards: number, seed: number, rules = DEFAULT_RULES) => createGame({ players, cards, dealer: seed % players, rules, seed });

describe('Computergegner', () => {
  // Mit weniger Probespielen prüfen die Tests dasselbe schneller.
  const { samples } = BOT_TUNING.profi;
  beforeAll(() => void (BOT_TUNING.profi.samples = 60));
  afterAll(() => void (BOT_TUNING.profi.samples = samples));

  it.each(BOT_LEVELS)('%s spielt mit jeder Spieler- und Kartenzahl regelgerecht zu Ende', (level) => {
    for (const n of [3, 4, 5, 6])
      for (const cards of [1, 2, 5, Math.min(10, maxCards(n))])
        for (const trump of [true, false]) {
          const g = run(start(n, cards, n * 100 + cards, { ...DEFAULT_RULES, trump }), () => level, cards);
          expect(g.won.reduce((a, b) => a + b)).toBe(cards);
          expect(g.bids.reduce<number>((a, b) => a + b!, 0)).not.toBe(cards);
        }
  });

  it('sieht keine fremden Karten: Die Entscheidung hängt nicht von ihnen ab', () => {
    for (const level of BOT_LEVELS)
      for (let seed = 1; seed <= 6; seed++) {
        let g = start(4, 6, seed);
        for (let i = 0; g.turn !== null; i++) {
          const me = g.turn;
          const blind = { ...g, hands: g.hands.map((h, s) => (s === me ? h : h.map(() => ({ suit: 'karo', rank: '2' }) as const))) };
          const a = botAction(g, me, level, createRng(i))!;
          expect(botAction(blind, me, level, createRng(i))).toEqual(a);
          g = applyAction(g, a);
        }
      }
  });

  it('sagt mit dem Trumpf-Ass als einziger Karte einen Stich an', () => {
    const g = { ...start(4, 1, 3), hands: [['herz', 'A'], ['pik', '2'], ['karo', '9'], ['kreuz', '4']].map(([suit, rank]) => [{ suit, rank }]), trumpCard: { suit: 'herz', rank: '5' }, turn: 0, dealer: 3 } as GameState;
    for (const level of BOT_LEVELS) expect(botAction(g, 0, level, createRng(1))).toEqual({ type: 'bid', seat: 0, tricks: 1 });
    expect(botAction(g, 1, 'mittel', createRng(1))).toBeNull();
  });

  it('jede Stufe trifft ihre Ansage öfter als die schwächere', () => {
    const hits = (level: BotLevel) => {
      let n = 0;
      for (let seed = 1; seed <= 60; seed++) {
        const g = run(start(4, 1 + (seed % 8), seed), (s) => (s === seed % 4 ? level : 'leicht'), seed * 50);
        n += Number(g.won[seed % 4] === g.bids[seed % 4]);
      }
      return n;
    };
    const easy = hits('leicht');
    expect(hits('schwer')).toBeGreaterThan(easy + 5);
    expect(hits('profi')).toBeGreaterThan(easy + 5);
  });
});
