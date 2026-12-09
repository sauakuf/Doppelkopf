import { beforeEach, describe, expect, it } from 'vitest';
import { addOwnRules, loadOwnRules, ownRulesOf, rulesName, saveOwnRules, withOwnTag } from '../src/own-rules';
import { PRESETS, genitive, sanitizeRules } from '../src/rules';

class Mem {
  data = new Map<string, string>();
  getItem = (k: string) => this.data.get(k) ?? null;
  setItem = (k: string, v: string) => void this.data.set(k, v);
  removeItem = (k: string) => void this.data.delete(k);
  clear = () => this.data.clear();
}

describe('Eigene Regelsets', () => {
  beforeEach(() => {
    (globalThis as { localStorage?: unknown }).localStorage = new Mem();
  });
  const haus = PRESETS[0]!.rules;
  const a = { ...haus, bock: true };
  const b = { ...haus, withNines: false };

  it('speichern, wiederfinden, Nummern bleiben nach dem Löschen fest', () => {
    let list = addOwnRules([], 'Freitagsrunde', a);
    list = addOwnRules(list, '', b);
    expect(list.map((x) => [x.n, x.name])).toEqual([[1, 'Freitagsrunde'], [2, 'Meine Hausregeln 2']]);
    saveOwnRules(list.filter((x) => x.n !== 1));
    list = addOwnRules(loadOwnRules(), 'Neu', { ...haus, hochzeit: false });
    expect(list.map((x) => x.n)).toEqual([2, 3]);
    expect(ownRulesOf({ ...b, winChancePlayers: [1], tipsPlayers: [0], moveTimeSec: 60 }, list)?.n).toBe(2);
    expect(ownRulesOf(haus, list)).toBeNull();
  });

  it('am Tisch: beim Besitzer mit Namen, bei den anderen „Peters Hausregeln 5“', () => {
    saveOwnRules(addOwnRules([], 'Freitagsrunde', a));
    const tagged = sanitizeRules(withOwnTag(a));
    expect(tagged.customSet).toBe(1);
    expect(rulesName(tagged, 'Peter', true)).toBe('Freitagsrunde');
    expect(rulesName(tagged, 'Peter', false)).toBe('Peters Hausregeln 1');
    expect(rulesName(withOwnTag(haus), 'Peter', false)).toBe('Hausregeln');
    expect(rulesName({ ...haus, hochzeit: false }, 'Peter', false)).toBe('eigene Regeln');
    expect(genitive('Klaus')).toBe('Klaus’');
  });
});
