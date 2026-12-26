import { createRng } from '@doppelkopf/core';
import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, type Seat, SOLO_KINDS, createGame, dealHands, defaultConfig, gameEstimate, soloAllowed, soloValue } from '../src/index.js';

const RULES = { ...DEFAULT_RULES, pflichtsolo: false };
const deal = (seed: number) => createGame(defaultConfig(3, RULES), dealHands(seed, RULES));
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe('Gewinnchance einer Spielwahl (gameEstimate)', () => {
  it('Normalspiel: im Schnitt über alle Plätze gewinnt die Hälfte', () => {
    const chance = (realistic: boolean) =>
      mean(
        Array.from({ length: 25 }, (_, i) => deal(i + 1)).flatMap((g) =>
          ([0, 1, 2, 3] as Seat[])
            .filter((s) => g.hands[s]!.filter((c) => c.suit === 'kreuz' && c.rank === 'D').length < 2)
            .map((s) => gameEstimate(g, s, 'gesund', 60, createRng(3), undefined, realistic).win),
        ),
      );
    expect(Math.abs(chance(true) - 0.5)).toBeLessThan(0.05);
    expect(chance(true)).toBeLessThan(chance(false));
  });

  it('Solo: starke Gegner senken die Chance ordentlicher Hände, ein sicheres Solo bleibt sicher', () => {
    const kinds = SOLO_KINDS.filter((k) => soloAllowed(k, RULES));
    const hands = Array.from({ length: 150 }, (_, i) => deal(i + 1)).flatMap((g) => {
      const kind = kinds.reduce((a, b) => (soloValue(g.hands[0]!, b) > soloValue(g.hands[0]!, a) ? b : a));
      return soloValue(g.hands[0]!, kind) >= 7 ? [{ g, kind }] : [];
    });
    const chance = (realistic: boolean) => hands.map(({ g, kind }) => gameEstimate(g, 0, kind, 60, createRng(3), undefined, realistic).win);
    expect(hands.length).toBeGreaterThan(15);
    expect(mean(chance(true))).toBeLessThan(mean(chance(false)) - 0.03);
    expect(Math.max(...chance(true))).toBeGreaterThan(0.85);
  });

  it('gleiche Zufallszahlen, gleiches Ergebnis', () => {
    const run = () => gameEstimate(deal(7), 1, 'damen', 40, createRng(3), undefined, true);
    expect(run()).toEqual(run());
  });
});
