import type { RuleSet } from '@doppelkopf/engine';
import { PRESETS, genitive, presetOf, rulesKey, sanitizeRules } from './rules';

/** Ein eigenes Regelset, auf diesem Gerät gespeichert. `n` bleibt fest, auch wenn andere gelöscht werden. */
export interface OwnRules {
  n: number;
  name: string;
  rules: RuleSet;
}

const KEY = 'doppelkopf.myrules.v1';

export function loadOwnRules(): OwnRules[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((x): x is OwnRules => !!x && Number.isInteger(x.n) && x.n > 0 && typeof x.name === 'string')
      .map((x) => ({ n: x.n, name: x.name.slice(0, 40), rules: sanitizeRules(x.rules) }));
  } catch {
    return [];
  }
}

export function saveOwnRules(list: OwnRules[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Speicher voll: nicht gespeichert
  }
}

/** Neues Set anlegen; Nummer = höchste bisher vergebene plus eins. */
export function addOwnRules(list: OwnRules[], name: string, rules: RuleSet): OwnRules[] {
  const n = Math.max(0, ...list.map((x) => x.n)) + 1;
  const clean = { ...sanitizeRules(rules), winChancePlayers: [], tipsPlayers: [] };
  delete clean.customSet;
  return [...list, { n, name: name.trim().slice(0, 40) || `Meine Hausregeln ${n}`, rules: clean }];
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
