/** Übungsmodus: Auswahl merken und Blätter suchen, ohne die Oberfläche aufzuhalten. */
import { BOT_LEVELS, type BotLevel, type RuleSet } from '@doppelkopf/engine';
import { computeDeal } from './bot-client';
import { OFFSETS, PRACTICE_KINDS, type PracticeDeal, type PracticeWish, dealFromSaved } from './practice';
import { type HandSummary, summarize } from './saved-hands';
import { listHands, loadHand } from './saved-hands-store';
import type { SharedGame } from './share';
import { readJson, writeJson } from './storage';
import { randomSeed } from './table-logic';

const KEY = 'doppelkopf.uebung.v1';

/** Zuletzt gewählte Übung; `level` gilt, solange noch keine gewählt wurde. */
export function loadWish(level: BotLevel): PracticeWish {
  const r = readJson<Partial<PracticeWish>>(KEY) ?? {};
  const { mode, pct } = r.chance ?? {};
  return {
    kind: PRACTICE_KINDS.includes(r.kind!) ? r.kind! : 'solo',
    from: OFFSETS.includes(r.from!) ? r.from! : null,
    chance: { mode: mode === 'bereich' || mode === 'mindestens' ? mode : 'egal', pct: Number.isInteger(pct) && pct! % 10 === 0 && pct! >= 0 && pct! <= 90 ? pct! : 60 },
    level: BOT_LEVELS.includes(r.level!) ? r.level! : level,
  };
}

export const saveWish = (wish: PracticeWish): void => writeJson(KEY, wish);

/** Sucht in kurzen Stücken, bis ein Blatt passt. null: abgebrochen, oder nach `limitMs` noch keins gefunden. */
export async function findDeal(wish: PracticeWish, rules: RuleSet, signal: AbortSignal, limitMs = Infinity): Promise<PracticeDeal | null> {
  const start = Date.now();
  while (!signal.aborted && Date.now() - start < limitMs) {
    const deal = await computeDeal(wish, rules, randomSeed());
    if (deal) return signal.aborted ? null : deal;
    // Ohne Worker bleibt so zwischen zwei Stücken Zeit für die Oberfläche.
    await new Promise((r) => setTimeout(r));
  }
  return null;
}

/** Ein zufälliges gespeichertes Blatt, möglichst nicht wieder `last`. Wirft, wenn keins da ist. */
export async function savedDeal(level: BotLevel, last: string | null): Promise<{ id: string; deal: PracticeDeal }> {
  const { hands, error } = await listHands<SharedGame, HandSummary>('doppelkopf', summarize);
  if (!hands.length) throw new Error(error ?? 'Noch kein Blatt gespeichert. Den Knopf „Blatt speichern“ findest du in der Abrechnung nach dem Spiel.');
  const others = hands.filter((h) => h.id !== last);
  const pool = others.length ? others : hands;
  const { id } = pool[randomSeed() % pool.length]!;
  return { id, deal: dealFromSaved((await loadHand<SharedGame>(id)).game, level, randomSeed()) };
}
