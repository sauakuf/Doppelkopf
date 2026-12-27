import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES } from '@doppelkopf/engine';
import { RulesEditor } from '../src/components/RulesEditor';
import { PRESETS, presetOf, rulesSummary, sanitizeRules, withHochzeitShift } from '../src/rules';

const RULES = withHochzeitShift(DEFAULT_RULES, true);
const inSummary = (r: typeof RULES) => rulesSummary(r).some((l) => l.includes('Findungsstich'));

describe('Hausregel: Findungsstich verschiebt die Ansagen ab dem ersten Stich', () => {
  it('ist in den Vorlagen aus und wird gespeichert', () => {
    for (const p of PRESETS) expect(p.rules.hochzeitShiftsFromFirst).toBeUndefined();
    expect(presetOf(RULES)).toBeNull();
    expect(presetOf(withHochzeitShift(RULES, false))).toBe('haus');
    expect(sanitizeRules(JSON.parse(JSON.stringify(RULES))).hochzeitShiftsFromFirst).toBe(true);
    expect('hochzeitShiftsFromFirst' in sanitizeRules({ ...RULES, hochzeitShiftsFromFirst: 'ja' })).toBe(false);
  });

  it('steht in der Kurzfassung, aber nur wenn Hochzeit erlaubt ist', () => {
    expect(inSummary(RULES)).toBe(true);
    expect(inSummary(DEFAULT_RULES)).toBe(false);
    expect(inSummary({ ...RULES, hochzeit: false })).toBe(false);
  });

  it('nennt im Editor die Kartenzahl passend zu den Neunen', () => {
    const html = (withNines: boolean) => renderToStaticMarkup(<RulesEditor rules={{ ...RULES, withNines }} onChange={() => {}} />);
    expect(html(true)).toContain('noch mit 10, 9 oder 8 Karten');
    expect(html(false)).toContain('noch mit 8, 7 oder 6 Karten');
  });
});
