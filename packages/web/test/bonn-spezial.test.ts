import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, type GameState, SEATS, applyAction, createGame, createRng, dealHands, defaultConfig, randomBotAction } from '@doppelkopf/engine';
import { gameNews } from '../src/hooks';
import { bonnLabel, contractLabel } from '../src/labels';
import { redactGame } from '../src/net/redact';
import { PRESETS, presetOf, rulesSummary, sanitizeRules, withBonnSpezial } from '../src/rules';

const RULES = withBonnSpezial(DEFAULT_RULES, true);

/** Zufallsspiel, angehalten direkt nach dem Stich der zweiten Pik Dame. */
function afterQueen(): GameState {
  for (let seed = 1; seed < 2000; seed++) {
    const rng = createRng(seed);
    let s = createGame(defaultConfig(0, RULES), dealHands(seed, RULES));
    while (s.phase !== 'finished' && !s.bonn) s = applyAction(s, randomBotAction(s, rng, { reservationRate: 0.2 })!);
    if (s.phase === 'playing') return s;
  }
  throw new Error('Kein passendes Spiel gefunden');
}

describe('Hausregel Bonn spezial', () => {
  it('ist in den Vorlagen aus, wird gespeichert und steht in der Kurzfassung', () => {
    for (const p of PRESETS) expect(p.rules.bonnSpezial).toBeUndefined();
    expect(presetOf(RULES)).toBeNull();
    expect(presetOf(withBonnSpezial(RULES, false))).toBe('haus');
    expect(sanitizeRules(JSON.parse(JSON.stringify(RULES))).bonnSpezial).toBe(true);
    expect('bonnSpezial' in sanitizeRules({ ...RULES, bonnSpezial: 'ja' })).toBe(false);
    expect(rulesSummary(RULES).some((l) => l.startsWith('Bonn spezial'))).toBe(true);
    expect(rulesSummary(DEFAULT_RULES).some((l) => l.startsWith('Bonn spezial'))).toBe(false);
  });

  it('online sehen alle, auch wer aussetzt, die neuen Parteien', () => {
    const g = afterQueen();
    for (const viewer of [...SEATS, null]) {
      const v = redactGame(g, viewer);
      expect(v.parties).toEqual(g.parties);
      expect(v.bonn).toEqual(g.bonn);
    }
  });

  it('meldet am Tisch, wer jetzt allein spielt', () => {
    const g = afterQueen();
    const name = (s: number) => (s === g.bonn!.seat ? 'Anna' : `Platz ${s}`);
    expect(gameNews(g, name)).toBe('Zweite Pik Dame: Anna spielt jetzt allein!');
    expect(bonnLabel(g.bonn!, () => 'Du')).toContain('Du spielst');
  });

  it('nennt eine Hochzeit, die dadurch keinen Partner mehr findet, aufgelöst', () => {
    const c = { type: 'hochzeit', hochzeiter: 0, clarifiedAtTrick: 2, partner: null, dissolved: true } as const;
    expect(contractLabel(c, (s) => `Platz ${s}`)).toBe('Hochzeit von Platz 0 (aufgelöst)');
  });
});
