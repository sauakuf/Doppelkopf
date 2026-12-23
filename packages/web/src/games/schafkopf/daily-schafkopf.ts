/**
 * Blatt des Tages für Schafkopf: wie bei Doppelkopf (../../daily.ts) ergibt sich alles aus dem Datum. Ohne React und ohne
 * Browser-Speicher, denn der Server rechnet hiermit die Ergebnisse nach. Die Computerzüge stehen in daily-schafkopf-bot.ts.
 */
import { type Contract, type GameAction, type RuleSet, DEFAULT_RULES, PLAYERS, applyAction, createGame, createSession, dealCards, defaultConfig } from '@doppelkopf/schafkopf-engine';
import { dailySeed } from '../../daily';
import type { SchafkopfTable } from './table';

/** Normale Regeln, aber mit Ramsch, wenn alle passen: Sonst gäbe es an manchen Tagen gar kein Ergebnis. */
const DAILY_RULES: RuleSet = { ...DEFAULT_RULES, allPass: 'ramsch' };
const NAMES = ['Du', 'Resi', 'Sepp', 'Vroni'];

/** Der Mensch sitzt immer auf Platz 0, der Geber wechselt von Tag zu Tag. */
export function dailySchafkopfTable(day: string): SchafkopfTable {
  const seed = dailySeed(`schafkopf:${day}`);
  const session = createSession(['Du'], DAILY_RULES, 1, seed % PLAYERS);
  return {
    session: { ...session, players: session.players.map((p, i) => ({ ...p, name: NAMES[i]! })) },
    game: createGame(defaultConfig(session.dealer, DAILY_RULES), dealCards(seed)),
    levels: ['mittel', 'mittel', 'mittel'],
    seed,
  };
}

/** Ergebnis aus Sicht des Menschen. */
export interface DailySchafkopfScore {
  points: number;
  /** Selbst angesagt, als gerufener Partner, gegen die Spieler oder Ramsch. */
  role: 'spieler' | 'partner' | 'gegen' | 'ramsch';
  /** Angesagtes Spiel (null: Ramsch). */
  contract: Contract | null;
  /** Hat die eigene Seite gewonnen (Ramsch: nicht verloren)? */
  won: boolean;
  /** Augen der eigenen Seite (Ramsch: nur die eigenen Stiche). */
  eyes: number;
}

export function dailySchafkopfScore(t: Pick<SchafkopfTable, 'game'>): DailySchafkopfScore | null {
  const r = t.game.result;
  if (t.game.phase !== 'finished' || !r || r.type === 'eingepasst') return null;
  const points = r.scores[0]!;
  if (r.type === 'ramsch') return { points, role: 'ramsch', contract: null, won: points > 0, eyes: r.eyes[0]! };
  const role = r.declarer === 0 ? 'spieler' : r.partner === 0 ? 'partner' : 'gegen';
  const against = role === 'gegen';
  return { points, role, contract: r.contract, won: r.won !== against, eyes: against ? 120 - r.partyEyes : r.partyEyes };
}

/** Reihenfolge bei gleichen Punkten, höher ist besser: mehr Augen, im Ramsch weniger. */
export const dailySchafkopfTie = (s: DailySchafkopfScore): number => (s.role === 'ramsch' ? -s.eyes : s.eyes);

/** Spielt die Züge am Tisch des Tages nach und rechnet ab. Wirft, wenn ein Zug nicht erlaubt oder das Spiel nicht zu Ende ist. */
export function replayDailySchafkopf(day: string, actions: GameAction[]): DailySchafkopfScore {
  const score = dailySchafkopfScore({ game: actions.reduce(applyAction, dailySchafkopfTable(day).game) });
  if (!score) throw new Error('Das Spiel ist nicht zu Ende gespielt');
  return score;
}
