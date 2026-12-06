import { describe, expect, it } from 'vitest';
import { DDV_RULES, type GameState, type Seat, applyAction, botAction, handSizeFor } from '@doppelkopf/engine';
import { actorOf, newTable } from '../src/useTable';
import { PRESETS, presetOf, ruleErrors, rulesSummary, sanitizeRules } from '../src/rules';

function playOut(g: GameState): GameState {
  for (let i = 0; i < 2000 && g.phase !== 'finished'; i++) g = applyAction(g, botAction(g, actorOf(g) as Seat, 'leicht')!);
  return g;
}

describe('Regelwahl', () => {
  it('alle Vorlagen sind gültig und werden wiedererkannt', () => {
    for (const p of PRESETS) {
      expect(ruleErrors(p.rules)).toEqual([]);
      expect(presetOf(p.rules)).toBe(p.id);
    }
    expect(presetOf(DDV_RULES)).toBe('ddv');
    expect(presetOf({ ...PRESETS[0]!.rules, withNines: false })).toBeNull();
  });

  it('meldet ungültige Kombinationen', () => {
    const base = PRESETS[0]!.rules;
    expect(ruleErrors({ ...base, secondDulleBeatsFirst: false, dulleExceptLastTrick: true })).toHaveLength(1);
    expect(ruleErrors({ ...base, withNines: false })).toEqual(['Ohne Neunen gibt es kein Schwein aus Karo 9']);
    expect(ruleErrors({ ...base, withNines: false, maxSchwein: 'hyperschwein' })).toEqual([]);
  });

  it('repariert gespeicherte Regeln', () => {
    const r = sanitizeRules({ withNines: false, maxSchwein: 'quatsch', soli: { damen: false }, specials: { karlchen: 'alle' } });
    expect(r.withNines).toBe(false);
    expect(r.maxSchwein).toBe(PRESETS[0]!.rules.maxSchwein);
    expect(r.soli.damen).toBe(false);
    expect(r.soli.buben).toBe(true);
    expect(r.specials.karlchen).toBe('alle');
    expect(sanitizeRules(null)).toEqual(PRESETS[0]!.rules);
  });

  it('die gewählten Regeln gelten am Tisch', () => {
    const rules = { ...PRESETS[0]!.rules, withNines: false, maxSchwein: null, secondDulleBeatsFirst: false, dulleExceptLastTrick: false };
    const t = newTable('Du', 4, 7, { rules });
    expect(t.session.settings.rules).toEqual(rules);
    expect(t.game.hands[0]).toHaveLength(handSizeFor(rules));
    expect(t.game.hands[0]).toHaveLength(10);
    expect(playOut(t.game).phase).toBe('finished');
    expect(rulesSummary(rules)[0]).toContain('Ohne Neunen');
  });
});
