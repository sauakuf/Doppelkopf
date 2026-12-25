/** Eigene Hausregel-Sets im Doppelkopf: wie sie am Online-Tisch heißen. Gespeichert werden sie in `rule-sets.ts`. */
import type { RuleSet } from '@doppelkopf/engine';
import { PRESETS, genitive, presetOf, sanitizeRules } from './rules';
import { matchingSet, ruleSetStore } from './rule-sets';

/** Was in ein Set gehört: ohne die Hilfen einzelner Spieler und ohne die Herkunft. */
export function rulesForSet(rules: RuleSet): RuleSet {
  const clean = { ...sanitizeRules(rules), winChancePlayers: [], tipsPlayers: [] };
  delete clean.customSet;
  return clean;
}

/** Regeln für den Tisch: mit der Nummer des eigenen Sets, wenn sie genau einem entsprechen. */
export function withOwnTag(rules: RuleSet): RuleSet {
  const own = presetOf(rules) ? null : matchingSet('doppelkopf', rules);
  const out = { ...rules };
  if (own) out.customSet = own.n;
  else delete out.customSet;
  return out;
}

/**
 * Name der Regeln am Tisch: Vorlage, sonst das eigene Set (beim Besitzer mit seinem Namen, bei den anderen
 * durchnummeriert, z. B. „Peters Hausregeln 5“), sonst „eigene Regeln“.
 */
export function rulesName(rules: RuleSet, owner: string, mine: boolean): string {
  const p = PRESETS.find((x) => x.id === presetOf(rules));
  if (p) return p.name;
  if (rules.customSet) {
    if (mine) return ruleSetStore('doppelkopf').get().find((x) => x.n === rules.customSet)?.name ?? `Meine Hausregeln ${rules.customSet}`;
    return `${genitive(owner)} Hausregeln ${rules.customSet}`;
  }
  return 'eigene Regeln';
}
