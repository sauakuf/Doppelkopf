import { describe, expect, it } from 'vitest';
import { WIN_AT_RANGE } from '@doppelkopf/skat-engine';
import { eyesBars, limitFor, pointsPerGame, winChance } from '../src/games/skat/win-limit';

describe('Regler der Gewinngrenze', () => {
  it('mit 61 Augen ist es allein gegen vier etwa so wie zu dritt', () => {
    expect(Math.abs(winChance('solo', 61) - winChance('normal', 61))).toBeLessThan(3);
    expect(Math.abs(pointsPerGame('solo', 61) - pointsPerGame('normal', 61))).toBeLessThan(3);
  });

  it('die Balken ergeben 100 % und teilen sich an der Grenze', () => {
    for (const kind of ['normal', 'solo', 'partner'] as const) {
      const bars = eyesBars(kind, 63);
      expect(bars.reduce((n, b) => n + b.lost + b.won, 0)).toBeCloseTo(100);
      expect(bars.reduce((n, b) => n + b.won, 0)).toBeCloseTo(winChance(kind, 63));
    }
  });

  it.each(['solo', 'partner'] as const)('%s: jeder Schritt an jedem Regler bewegt die Grenze, bis zum Anschlag', (kind) => {
    const { min, max } = WIN_AT_RANGE[kind];
    for (const measure of [(l: number) => winChance(kind, l), (l: number) => pointsPerGame(kind, l), (l: number) => pointsPerGame(kind, l, false)]) {
      for (let l = min; l <= max; l++) {
        const shown = Math.round(measure(l));
        if (l > min) expect(limitFor(kind, shown + 1, l, measure)).toBeLessThan(l);
        if (l < max) expect(limitFor(kind, shown - 1, l, measure)).toBeGreaterThan(l);
      }
    }
  });
});
