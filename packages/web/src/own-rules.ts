import type { RuleSet } from '@doppelkopf/engine';
import { PRESETS, genitive, presetOf, rulesKey, sanitizeRules } from './rules';
import { readJson, writeJson } from './storage';

/** Ein eigenes Regelset, auf diesem Gerät gespeichert. `n` bleibt fest, auch wenn andere gelöscht werden. */
export interface OwnRules {
  n: number;
  name: string;
  rules: RuleSet;
}

/** Längster Name eines eigenen Regelsets. */
export const OWN_NAME_MAX = 40;

const KEY = 'doppelkopf.myrules.v1';

export function loadOwnRules(): OwnRules[] {
  const raw = readJson<unknown>(KEY);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is OwnRules => !!x && Number.isInteger(x.n) && x.n > 0 && typeof x.name === 'string')
    .map((x) => ({ n: x.n, name: x.name.slice(0, OWN_NAME_MAX), rules: sanitizeRules(x.rules) }));
}

export const saveOwnRules = (list: OwnRules[]): void => writeJson(KEY, list);

/** Neues Set anlegen; Nummer = höchste bisher vergebene plus eins. */
export function addOwnRules(list: OwnRules[], name: string, rules: RuleSet): OwnRules[] {
  const n = Math.max(0, ...list.map((x) => x.n)) + 1;
  const clean = { ...sanitizeRules(rules), winChancePlayers: [], tipsPlayers: [] };
  delete clean.customSet;
  return [...list, { n, name: name.trim().slice(0, OWN_NAME_MAX) || `Meine Hausregeln ${n}`, rules: clean }];
}

/** Welches eigene Set passt genau zu diesen Regeln? */
export function ownRulesOf(rules: RuleSet, list: OwnRules[] = loadOwnRules()): OwnRules | null {
  const key = rulesKey(rules);
  return list.find((x) => rulesKey(x.rules) === key) ?? null;
}

/** Regeln für den Tisch: mit der Nummer des eigenen Sets, wenn sie genau einem entsprechen. */
export function withOwnTag(rules: RuleSet): RuleSet {
  const own = presetOf(rules) ? null : ownRulesOf(rules);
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
    if (mine) return loadOwnRules().find((x) => x.n === rules.customSet)?.name ?? `Meine Hausregeln ${rules.customSet}`;
    return `${genitive(owner)} Hausregeln ${rules.customSet}`;
  }
  return 'eigene Regeln';
}
