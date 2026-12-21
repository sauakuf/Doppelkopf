import { describe, expect, it } from 'vitest';
import {
  type GameState,
  type SkatVariant,
  FORMATS,
  ISKO_RULES,
  KNEIPE_RULES,
  applyAction,
  bidValuesOf,
  createDeck,
  createGame,
  createReport,
  createRng,
  dealCards,
  defaultConfig,
  legalDeclarations,
  matadors,
  parseCardId,
  randomBotAction,
  replayReport,
  skatBotAction,
  SUITS6,
} from '../src/index.js';

const VARIANTS: SkatVariant[] = ['fuenf-geber-setzt-aus', 'fuenf-alle-spielen'];

function playOut(seed: number, variant: SkatVariant, bot: 'random' | 'mittel' | 'leicht', rules = ISKO_RULES): GameState {
  const f = FORMATS[variant];
  const { hands, skat } = dealCards(seed, variant);
  let g = createGame(defaultConfig(seed % f.players, rules, variant), hands, skat);
  const rng = createRng(seed);
  for (let i = 0; g.phase !== 'finished'; i++) {
    if (i > 400) throw new Error('endet nicht');
    const a = bot === 'random' ? randomBotAction(g, rng, { kontraRate: 0.1 }) : skatBotAction(g, g.turn!, bot, rng);
    g = applyAction(g, a!);
  }
  return g;
}

describe('Skat zu fünft: Blatt und Format', () => {
  it('48 Karten mit Voll und Leer, 180 Augen', () => {
    const deck = createDeck(SUITS6);
    expect(deck).toHaveLength(48);
    expect(deck.reduce((n, c) => n + ({ A: 11, '10': 10, K: 4, D: 3, B: 2 } as Record<string, number>)[c.rank]! || n, 0)).toBeGreaterThan(0);
    expect(parseCardId('voll-B')).toEqual({ suit: 'voll', rank: 'B' });
    for (const v of VARIANTS) {
      const f = FORMATS[v];
      expect(f.players * f.handSize + f.skatSize).toBe(48);
      expect(f.totalEyes).toBe(180);
      expect(f.winAt).toBe(91);
      expect(f.schneiderAt).toBe(45);
    }
  });

  it('Reizwerte beginnen bei 16 (Leer mit oder ohne 1) und kennen Voll (13er-Reihe)', () => {
    const b = bidValuesOf(FORMATS['fuenf-alle-spielen']);
    expect(b[0]).toBe(16);
    expect(b).toContain(26);
    expect(b).toContain(39);
    expect(bidValuesOf(FORMATS.normal)[0]).toBe(18);
  });

  it('Voll-Bube ist der höchste Trumpf, sechs Buben zählen als Spitzen', () => {
    const cards = ['voll-B', 'kreuz-B', 'pik-B', 'herz-B', 'karo-B', 'leer-B'].map(parseCardId);
    expect(matadors(cards, 'grand', SUITS6)).toBe(6);
    expect(matadors(cards.slice(1), 'grand', SUITS6)).toBe(-1);
  });
});

describe.each(VARIANTS)('Skat zu fünft (%s)', (variant) => {
  const f = FORMATS[variant];

  it('Reizen geht reihum an alle Spieler', () => {
    const { hands, skat } = dealCards(3, variant);
    let g = createGame(defaultConfig(f.players - 1, ISKO_RULES, variant), hands, skat);
    // Vorhand ist Sitz 0, Mittelhand 1 sagt zuerst.
    expect(g.turn).toBe(1);
    g = applyAction(g, { type: 'pass', seat: 1 });
    expect(g.turn).toBe(2);
    g = applyAction(g, { type: 'bid', seat: 2, value: 16 });
    expect(g.turn).toBe(0);
    g = applyAction(g, { type: 'pass', seat: 0 });
    for (let s = 3; s < f.players; s++) {
      expect(g.turn).toBe(s);
      g = applyAction(g, { type: 'pass', seat: s });
    }
    expect(g.phase).toBe('skat');
    expect(g.soloist).toBe(2);
    g = applyAction(g, { type: 'pickup', seat: 2 });
    expect(g.hands[2]).toHaveLength(f.handSize + f.skatSize);
    const ids = g.hands[2]!.slice(0, f.skatSize).map((c) => `${c.suit}-${c.rank}`);
    expect(() => applyAction(g, { type: 'discard', seat: 2, cards: ids.slice(1) })).toThrow();
    g = applyAction(g, { type: 'discard', seat: 2, cards: ids });
    expect(legalDeclarations(g).map((d) => d.kind)).toContain('voll');
    expect(legalDeclarations(g).map((d) => d.kind)).toContain('leer');
  });

  it('zufällige Spiele enden regulär und lassen sich nachspielen', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const g = playOut(seed, variant, 'random', seed % 2 ? KNEIPE_RULES : ISKO_RULES);
      const r = g.result!;
      expect(r.scores).toHaveLength(f.players);
      if (r.type !== 'eingepasst' && r.declaration?.kind !== 'null') expect(r.eyes.reduce((a, b) => a + b, 0)).toBe(180);
      const report = JSON.parse(JSON.stringify(createReport(g))) as ReturnType<typeof createReport>;
      expect(replayReport(report).result).toEqual(r);
    }
  });

  it('Computer (leicht und mittel) spielen ganze Spiele', () => {
    let solo = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const g = playOut(seed, variant, seed % 2 ? 'leicht' : 'mittel');
      if (g.result!.type === 'spiel') solo++;
    }
    expect(solo).toBeGreaterThan(0);
  });
});
