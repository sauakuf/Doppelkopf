/**
 * Blatt des Tages für „Stiche ansagen“: wie bei Doppelkopf (../../daily.ts) ergibt sich alles aus dem Datum. Ohne React und
 * ohne Browser-Speicher, denn der Server rechnet hiermit die Ergebnisse nach. Die Computerzüge stehen in daily-stiche-bot.ts.
 */
import { type Action, type Rules, DEFAULT_RULES, applyAction, createGame } from '@doppelkopf/stiche-engine';
import { dailySeed } from '../../daily';
import type { StTable } from './st-table';

const PLAYERS = 4;
/** Karten je Spieler: genug, dass sich die Ergebnisse unterscheiden. */
export const DAILY_CARDS = 10;
/** Mit Abzug je Stich daneben, sonst hätten alle, die nicht treffen, gleich viele Punkte. */
export const DAILY_ST_RULES: Rules = { ...DEFAULT_RULES, scoring: 'abzug' };
const NAMES = ['Du', 'Listiger Luchs', 'Emsiges Eichhörnchen', 'Brummiger Bär'];

/** Der Mensch sitzt immer auf Platz 0, der Geber wechselt von Tag zu Tag. */
export function dailyStTable(day: string): StTable {
  const seed = dailySeed(`stiche:${day}`);
  return {
    rules: DAILY_ST_RULES,
    plan: [DAILY_CARDS],
    history: [],
    totals: NAMES.map(() => 0),
    game: createGame({ players: PLAYERS, cards: DAILY_CARDS, dealer: seed % PLAYERS, rules: DAILY_ST_RULES, seed }),
    players: NAMES.map((name, i) => ({ name, computer: i > 0, level: 'schwer' })),
    standIns: [],
    seed,
  };
}

/** Ergebnis aus Sicht des Menschen. */
export interface DailyStScore {
  points: number;
  bid: number;
  won: number;
  /** Punkte der drei Computer zusammen. */
  others: number;
}

export function dailyStScore(t: Pick<StTable, 'game'>): DailyStScore | null {
  const g = t.game;
  if (g.phase !== 'finished' || !g.scores) return null;
  const [points, ...others] = g.scores;
  return { points: points!, bid: g.bids[0]!, won: g.won[0]!, others: others.reduce((a, b) => a + b, 0) };
}

/** Reihenfolge bei gleichen Punkten, höher ist besser: je weniger die Computer haben. */
export const dailyStTie = (s: DailyStScore): number => -s.others;

/** Ein Ergebnis in Worten. */
export const dailyStText = (s: DailyStScore): string => (s.bid === s.won ? `${s.bid} ${s.bid === 1 ? 'Stich' : 'Stiche'} angesagt und getroffen` : `${s.bid} angesagt, ${s.won} gemacht`);

/** Spielt die Züge am Tisch des Tages nach und rechnet ab. Wirft, wenn ein Zug nicht erlaubt oder das Spiel nicht zu Ende ist. */
export function replayDailySt(day: string, actions: Action[]): DailyStScore {
  const score = dailyStScore({ game: actions.reduce(applyAction, dailyStTable(day).game) });
  if (!score) throw new Error('Das Spiel ist nicht zu Ende gespielt');
  return score;
}
