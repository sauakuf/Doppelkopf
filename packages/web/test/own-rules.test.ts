import { beforeEach, describe, expect, it } from 'vitest';
import { rulesForSet, rulesName, withOwnTag } from '../src/own-rules';
import { addRuleSet, changeRuleSet, matchingSet, removeRuleSet, ruleSetKey, ruleSetStore } from '../src/rule-sets';
import { withRuleSet } from '../src/components/StammtischLobby';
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
  const list = () => ruleSetStore('doppelkopf').get();

  it('speichern, wiederfinden, Nummern bleiben nach dem Löschen fest', () => {
    const first = addRuleSet('doppelkopf', ' Freitagsrunde ', rulesForSet(a));
    addRuleSet('doppelkopf', '', rulesForSet(b));
    expect(list().map((x) => [x.n, x.name])).toEqual([[1, 'Freitagsrunde'], [2, 'Meine Hausregeln 2']]);
    removeRuleSet('doppelkopf', first.id);
    addRuleSet('doppelkopf', 'Neu', rulesForSet({ ...haus, hochzeit: false }));
    expect(list().map((x) => x.n)).toEqual([2, 3]);
    expect(matchingSet('doppelkopf', { ...b, winChancePlayers: [1], tipsPlayers: [0], moveTimeSec: 60 })?.n).toBe(2);
    expect(matchingSet('doppelkopf', haus)).toBeNull();
    expect(ruleSetStore('skat').get()).toEqual([]);
  });

  it('ändern: neuer Name oder neue Regeln, ein leerer Name ändert nichts', () => {
    const { id } = addRuleSet('doppelkopf', 'Freitagsrunde', rulesForSet(a));
    changeRuleSet('doppelkopf', id, { name: ' ' });
    changeRuleSet('doppelkopf', id, { rules: rulesForSet(b) });
    expect(list()[0]).toMatchObject({ id, name: 'Freitagsrunde' });
    expect(matchingSet('doppelkopf', b)?.id).toBe(id);
  });

  it('Sets aus der alten Version bleiben erhalten und behalten ihre Kennung', () => {
    localStorage.setItem('doppelkopf.myrules.v1', JSON.stringify([{ n: 1, name: 'Alt', rules: a }, { n: 4, name: 'Auch alt', rules: b }, { n: 'x' }]));
    const ids = list().map((x) => x.id);
    expect(list().map((x) => [x.n, x.name])).toEqual([[1, 'Alt'], [4, 'Auch alt']]);
    addRuleSet('doppelkopf', 'Neu', rulesForSet({ ...haus, hochzeit: false }));
    expect(list().map((x) => x.id).slice(0, 2)).toEqual(ids);
    expect(new Set(list().map((x) => x.id)).size).toBe(3);
  });

  it('am Tisch: beim Besitzer mit Namen, bei den anderen „Peters Hausregeln 5“', () => {
    addRuleSet('doppelkopf', 'Freitagsrunde', rulesForSet(a));
    const tagged = sanitizeRules(withOwnTag(a));
    expect(tagged.customSet).toBe(1);
    expect(rulesName(tagged, 'Peter', true)).toBe('Freitagsrunde');
    expect(rulesName(tagged, 'Peter', false)).toBe('Peters Hausregeln 1');
    expect(rulesName(withOwnTag(haus), 'Peter', false)).toBe('Hausregeln');
    expect(rulesName({ ...haus, hochzeit: false }, 'Peter', false)).toBe('eigene Regeln');
    expect(genitive('Klaus')).toBe('Klaus’');
  });

  it('am Stammtisch: Das Set ersetzt nur die Regeln, alles andere bleibt', () => {
    const doko = addRuleSet('doppelkopf', 'Freitagsrunde', rulesForSet(a));
    const setup = { rounds: 8, level: 'schwer', seats: 5, moveTime: 60, tips: ['Anna'], winChance: [], rules: haus };
    expect(withRuleSet('doppelkopf', setup, doko)).toMatchObject({ rounds: 8, level: 'schwer', seats: 5, moveTime: 60, tips: ['Anna'], rulesName: 'Freitagsrunde', rules: { bock: true } });
    expect(withRuleSet('romme', undefined, { ...doko, rules: { first: 30 } })).toMatchObject({ rounds: 5, rules: { first: 30 } });
    expect(withRuleSet('maumau', undefined, { ...doko, rules: { handSize: 6 } })).toMatchObject({ rounds: 10, rules: { handSize: 6 } });
    const rules = { scoring: 'abzug' };
    const stiche = withRuleSet('stiche', { ...setup, rules: { seats: 6, level: 'schwer', top: 7, course: 'hoch', rules: {} } }, { ...doko, rules: { top: 5, course: 'runter', rules } });
    expect(stiche.rules).toEqual({ seats: 6, level: 'schwer', top: 5, course: 'runter', rules });
    expect(ruleSetKey('stiche', stiche.rules)).toBe(ruleSetKey('stiche', { rules, course: 'runter', top: 5 }));
  });
});
