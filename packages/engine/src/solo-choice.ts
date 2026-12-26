import type { SoloKind } from './rules.js';
import type { GameConfig } from './types.js';

/**
 * Spielwahl des Profis. `gameEstimate` lässt mit offenen Karten zu Ende spielen und ist für den Solisten viel zu
 * optimistisch: Am Tisch weiß er nicht, wer was hat, und drei Gegner spielen gegen ihn. Geeicht an 626 Soli, die
 * ein Profi gegen drei Profis wirklich gespielt hat, und an denselben Blättern ohne Solo (`scripts/solo-truth.ts`).
 */

/** Abzug je Solo-Art; dazu zählt jeder geschätzte Punkt `SOLO_SLOPE`-fach. */
const soloOffset = (kind: SoloKind): number => (kind === 'buben' ? -1.1 : kind === 'damen' ? -2.3 : kind === 'fleischlos' ? -3.8 : kind.startsWith('rein-') ? -2.1 : -3.1);
const SOLO_SLOPE = 1.3;

/** Spielpunkte, die ein Solo mit dieser Schätzung (`gameEstimate`) im Schnitt wirklich bringt. */
export const realSoloPoints = (kind: SoloKind, estimate: number): number => soloOffset(kind) + SOLO_SLOPE * estimate;

/** Dasselbe ohne Solo (gesund oder Hochzeit). Eine Armut bringt etwas mehr, als das gesunde Spiel erwarten lässt. */
export const realNormalPoints = (estimate: number, armut: boolean): number => 1.08 * estimate - 0.33 + (armut ? 0.9 : 0);

/**
 * Wie viele Punkte das beste Solo einer zufälligen Hand mehr bringt als das Spiel ohne Solo, wirklich gerechnet:
 * 40 gleich häufige Klassen aus 1.207 Händen. Etwa jede 20. Hand gibt ein lohnendes Solo her.
 */
const EDGES = [
  -14.8, -13.5, -12.8, -12.4, -12.1, -11.7, -11.4, -11.2, -11.0, -10.7, -10.5, -10.3, -10.1, -9.9, -9.6, -9.4, -9.2, -9.0, -8.9, -8.7,
  -8.5, -8.2, -7.9, -7.6, -7.3, -7.1, -6.9, -6.7, -6.3, -5.9, -5.6, -5.3, -4.9, -4.3, -3.7, -3.1, -2.3, -1.1, 0.5, 3.7,
];
const mean = (f: (x: number) => number) => EDGES.reduce((sum, x) => sum + f(x), 0) / EDGES.length;

/** Anteil der Spiele, in denen man selbst kein Solo spielen kann, weil ein anderer seines spielt. */
const BLOCKED = 0.15;
/** Ohne Angabe zur Runde (`dealsLeft`) wird mit so vielen weiteren Spielen gerechnet. */
const DEALS_UNKNOWN = 16;

/**
 * Was das offene Pflichtsolo noch kostet, wenn man es in diesem Spiel nicht spielt (negativ, in Spielpunkten). Mit
 * jedem Spiel, das noch kommt, wächst die Aussicht auf ein besseres Blatt; am Ende stehen die Strafpunkte oder das
 * Solo, das man dann mit jedem Blatt spielen muss.
 */
export function pflichtCost(config: GameConfig): number {
  const { rules, dealsLeft = DEALS_UNKNOWN, totalDeals } = config;
  const rounds = Math.max(1, Math.round((totalDeals ?? DEALS_UNKNOWN) / 4));
  let cost = rules.pflichtsoloMode === 'strafpunkte' ? -rules.pflichtsoloPenaltyPerRound * rounds : mean((x) => x);
  // Ein gutes Blatt spielt man auch ohne Pflicht als Solo: Das zählt nicht als Ersparnis.
  const lust = mean((x) => Math.max(x, 0));
  for (let i = 0; i < dealsLeft; i++) {
    const wait = cost;
    cost = (1 - BLOCKED) * (mean((x) => Math.max(x, wait)) - lust) + BLOCKED * wait;
  }
  return cost;
}
