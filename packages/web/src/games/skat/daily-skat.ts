/**
 * Blatt des Tages für Skat: wie bei Doppelkopf (../../daily.ts) ergibt sich alles aus dem Datum. Ohne React und ohne
 * Browser-Speicher, denn der Server rechnet hiermit die Ergebnisse nach. Die Computerzüge stehen in daily-skat-bot.ts.
 */
import { type GameAction, type GameKind, ISKO_RULES, type RuleSet, applyActions, createSession } from '@doppelkopf/skat-engine';
import { dailySeed } from '../../daily';
import { type SkatTable, BOT_NAMES, humanSeat, startGame } from './skat-table';

/** Turnierregeln, aber mit Ramsch, wenn alle passen: Sonst gäbe es an manchen Tagen gar kein Ergebnis. */
const DAILY_SKAT_RULES: RuleSet = { ...ISKO_RULES, ramsch: true };

export function dailySkatTable(day: string): SkatTable {
  const seed = dailySeed(`skat:${day}`);
  const session = createSession(['Du'], { playerCount: 1, rounds: 1, rules: DAILY_SKAT_RULES }, { firstDealer: seed % 3 });
  session.players.slice(1).forEach((p, i) => (p.name = BOT_NAMES[i]!));
  return { session, ...startGame(session, seed), levels: ['mittel', 'mittel'], seed };
}

/** Ergebnis aus Sicht des Menschen. */
export interface DailySkatScore {
  points: number;
  /** Allein gespielt, gegen den Alleinspieler oder Ramsch. */
  role: 'allein' | 'gegen' | 'ramsch';
  kind: GameKind;
  hand: boolean;
  ouvert: boolean;
  /** Hat die eigene Seite gewonnen (Ramsch: nicht verloren)? */
  won: boolean;
  /** Augen der eigenen Seite, mit Skat 120 für beide zusammen (Ramsch: nur die eigenen Stiche). */
  eyes: number;
}

export function dailySkatScore(t: Pick<SkatTable, 'game' | 'next'>): DailySkatScore | null {
  const r = t.game.result;
  if (t.game.phase !== 'finished' || !r || r.type === 'eingepasst') return null;
  const me = humanSeat(t);
  const points = r.scores[me]!;
  if (r.type === 'ramsch') return { points, role: 'ramsch', kind: 'ramsch', hand: false, ouvert: false, won: !r.ramsch!.losers.includes(me), eyes: r.eyes[me]! };
  const solo = r.soloist === me;
  const { kind, hand, ouvert } = r.declaration!;
  const soloEyes = r.eyes[r.soloist!]!;
  return { points, role: solo ? 'allein' : 'gegen', kind, hand, ouvert, won: r.won === solo, eyes: solo ? soloEyes : 120 - soloEyes };
}

/** Reihenfolge bei gleichen Punkten, höher ist besser: mehr Augen, im Ramsch weniger; im Null zählen sie nicht. */
export const dailySkatTie = (s: DailySkatScore): number => (s.kind === 'null' ? 0 : s.role === 'ramsch' ? -s.eyes : s.eyes);

/** Spielt die Züge am Tisch des Tages nach und rechnet ab. Wirft, wenn ein Zug nicht erlaubt oder das Spiel nicht zu Ende ist. */
export function replayDailySkat(day: string, actions: GameAction[]): DailySkatScore {
  const t = dailySkatTable(day);
  const score = dailySkatScore({ ...t, game: applyActions(t.game, actions) });
  if (!score) throw new Error('Das Spiel ist nicht zu Ende gespielt');
  return score;
}
