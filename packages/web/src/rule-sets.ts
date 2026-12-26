/**
 * Eigene Hausregel-Sets: Regeln eines Spiels unter einem Namen, zum Übernehmen mit einem Tipp (`components/RuleSetBar.tsx`).
 * Sie liegen auf dem Gerät und gehen mit Spielerkonto auf alle Geräte (`settings-sync.ts`). Die Regeln stehen hier ungeprüft;
 * jedes Spiel prüft sie beim Übernehmen selbst, damit nicht alle Spiele geladen sein müssen.
 */
import { useSyncExternalStore } from 'react';
import { CARD_GAMES, type CardGame, type TableGame } from './net/protocol';
import { rulesKey, sanitizeRules } from './rules';
import { type SavedStore, savedStore } from './storage';

export interface RuleSetEntry {
  /** Bleibt fest und ist über alle Geräte eindeutig. */
  id: string;
  /** Nummer, unter der andere am Online-Tisch das Set sehen („Peters Hausregeln 5“). */
  n: number;
  name: string;
  rules: unknown;
}

/** Längster Name eines Sets. */
export const SET_NAME_MAX = 40;
/** So viele Sets legt man je Spiel höchstens an. */
export const SETS_MAX = 20;

export const RULE_SET_GAMES: readonly TableGame[] = ['doppelkopf', ...(Object.keys(CARD_GAMES) as CardGame[])];

/** Kennung für Sets aus der Zeit vor den Kennungen: gleicher Inhalt, gleiche Kennung, damit sie bei jedem Lesen dieselbe ist. */
function contentId(x: { n: number; name: string; rules: unknown }): string {
  let h = 0x811c9dc5;
  for (const c of JSON.stringify([x.n, x.name, x.rules])) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193);
  return `alt${(h >>> 0).toString(36)}`;
}

const nextNumber = (list: readonly RuleSetEntry[]): number => Math.max(0, ...list.map((x) => x.n)) + 1;

/** Gespeichertes prüfen. Haben zwei Geräte dieselbe Nummer vergeben, bekommt ein Set eine neue, überall dasselbe. */
function cleanSets(raw: unknown): RuleSetEntry[] {
  if (!Array.isArray(raw)) return [];
  const ok = raw
    .filter((x) => x && Number.isInteger(x.n) && x.n > 0 && typeof x.name === 'string' && x.rules && typeof x.rules === 'object')
    .map((x): RuleSetEntry => ({ id: typeof x.id === 'string' && /^\w{1,20}$/.test(x.id) ? x.id : contentId(x), n: x.n, name: x.name.slice(0, SET_NAME_MAX), rules: x.rules }))
    .sort((a, b) => a.n - b.n || (a.id < b.id ? -1 : 1));
  const out: RuleSetEntry[] = [];
  const again: RuleSetEntry[] = [];
  for (const x of ok) {
    if (out.some((y) => y.id === x.id) || again.some((y) => y.id === x.id)) continue;
    (out.at(-1)?.n === x.n ? again : out).push(x);
  }
  for (const x of again) {
    // Die kleinste freie Nummer: Kommt derselbe Stand noch einmal vom Server, bleibt es bei ihr.
    let n = 1;
    while (out.some((y) => y.n === n)) n++;
    out.push({ ...x, n });
  }
  return out.sort((a, b) => a.n - b.n);
}

const stores = Object.fromEntries(RULE_SET_GAMES.map((g) => [g, savedStore(`${g}.myrules.v1`, cleanSets)])) as Record<TableGame, SavedStore<RuleSetEntry[]>>;
export const ruleSetStore = (game: TableGame): SavedStore<RuleSetEntry[]> => stores[game];

export function useRuleSets(game: TableGame): RuleSetEntry[] {
  const s = stores[game];
  return useSyncExternalStore(s.subscribe, s.get, s.get);
}

/** Name für das nächste Set, solange man keinen eigenen eingibt. */
export const suggestedName = (game: TableGame): string => `Meine Hausregeln ${nextNumber(stores[game].get())}`;

const cleanName = (name: string): string => name.trim().slice(0, SET_NAME_MAX);

/** Neues Set anlegen; Nummer = höchste vorhandene plus eins. */
export function addRuleSet(game: TableGame, name: string, rules: unknown): RuleSetEntry {
  const list = stores[game].get();
  const entry = { id: Math.random().toString(36).slice(2, 12), n: nextNumber(list), name: cleanName(name) || suggestedName(game), rules };
  stores[game].set([...list, entry]);
  return entry;
}

export function changeRuleSet(game: TableGame, id: string, p: { name?: string; rules?: unknown }): void {
  stores[game].set(stores[game].get().map((x) => (x.id === id ? { ...x, name: cleanName(p.name ?? '') || x.name, rules: p.rules ?? x.rules } : x)));
}

export const removeRuleSet = (game: TableGame, id: string): void => stores[game].set(stores[game].get().filter((x) => x.id !== id));

/** JSON mit fester Reihenfolge der Schlüssel. */
const stable = (x: unknown): string =>
  JSON.stringify(x, (_, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v)) ?? '';

/** Vergleichsschlüssel für die Regeln eines Spiels. */
export function ruleSetKey(game: TableGame, rules: unknown): string {
  if (game === 'doppelkopf') return rulesKey(sanitizeRules(rules));
  // Bei Dog steht auch der Partner des Gastgebers in den Regeln, zum Set gehört er nicht.
  if (game === 'dog') return stable({ ...(rules as object | undefined), mate: undefined });
  if (game !== 'stiche') return stable(rules);
  // „Stiche ansagen“ führt Plätze und Computerstärke in denselben Einstellungen; zum Set gehören nur Ablauf, Karten und Regeln.
  const { course, top, rules: own } = (rules ?? {}) as Record<string, unknown>;
  return stable({ course, top, rules: own });
}

/** Das Set mit genau diesen Regeln; passen mehrere, gilt `prefer`. */
export function matchingSet(game: TableGame, rules: unknown, list: readonly RuleSetEntry[] = stores[game].get(), prefer?: string | null): RuleSetEntry | null {
  const key = ruleSetKey(game, rules);
  const hits = list.filter((x) => ruleSetKey(game, x.rules) === key);
  return hits.find((x) => x.id === prefer) ?? hits[0] ?? null;
}
