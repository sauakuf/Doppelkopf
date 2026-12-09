import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RULES,
  type BotStyle,
  type GameState,
  type Seat,
  applyAction,
  botAction,
  cardId,
  createGame,
  createRng,
  dealHands,
  defaultConfig,
  reviewPlays,
} from '../src/index.js';

const rules = { ...DEFAULT_RULES, pflichtsolo: false };

/** Bis zur ersten Karte (alle gesund) und dann je Sitz fragen, ob „Mittel“ in dieser Spielweise ansagt. */
function announcers(style: BotStyle, deals: number): number {
  let n = 0;
  for (let seed = 1; seed <= deals; seed++) {
    let g: GameState = createGame({ ...defaultConfig((seed % 4) as Seat, rules), botStyles: [style, style, style, style] }, dealHands(seed, rules));
    for (const s of [0, 1, 2, 3] as Seat[]) g = applyAction(g, { type: 'declare', seat: ((g.config.dealer + 1 + s) % 4) as Seat, reservation: { type: 'gesund' } });
    if (g.phase !== 'playing') continue;
    for (const seat of [0, 1, 2, 3] as Seat[]) if (botAction(g, seat, 'mittel', createRng(seed))?.type === 'announce') n++;
  }
  return n;
}

describe('Spielweisen der Computer', () => {
  it('Ansager sagt öfter an als Normal, Vorsichtig seltener', () => {
    const a = announcers('ansager', 40);
    const n = announcers('normal', 40);
    const v = announcers('vorsichtig', 40);
    expect(a).toBeGreaterThan(n);
    expect(n).toBeGreaterThan(v);
  }, 60000);
});

describe('Spielanalyse (reviewPlays)', () => {
  it('nennt höchstens drei Karten des Spielers, nach Stich sortiert, mit Verlust ≥ Schwelle', () => {
    let found = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const rng = createRng(seed);
      let g: GameState = createGame(defaultConfig(0, rules), dealHands(seed, rules));
      while (g.phase !== 'finished') {
        const actor = (g.turn ?? 0) as Seat;
        g = applyAction(g, botAction(g, actor, actor === 0 ? 'random' : 'leicht', rng)!);
      }
      const r = reviewPlays(g, 0, 12, 6);
      expect(r.length).toBeLessThanOrEqual(3);
      expect(r.map((x) => x.trick)).toEqual([...r.map((x) => x.trick)].sort((a, b) => a - b));
      for (const x of r) {
        expect(x.loss).toBeGreaterThanOrEqual(6);
        expect(x.played).not.toBe(x.best);
        expect(x.trick).toBeGreaterThanOrEqual(1);
        const played = g.tricks[x.trick - 1]!.plays.find((p) => p.seat === 0)!;
        expect(cardId(played.card)).toBe(x.played);
      }
      found += r.length;
    }
    expect(found).toBeGreaterThan(0);
  }, 120000);
});
