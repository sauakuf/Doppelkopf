import { type Card, parseCardId } from '@doppelkopf/skat-engine';
import { type Contract, type GameState, type RuleSet, DEFAULT_RULES, applyAction, createGame, defaultConfig } from '../src/index.js';

/** Kurzschreibweise: "kD hB pA" = Kreuz Dame, Herz Bube, Pik Ass (c = Karo, weil k schon Kreuz ist). */
const SUIT = { k: 'kreuz', p: 'pik', h: 'herz', c: 'karo' } as const;
export const cards = (s: string): Card[] => s.trim().split(/\s+/).map((x) => parseCardId(`${SUIT[x[0] as keyof typeof SUIT]}-${x.slice(1)}`));
export const id = (s: string): string => `${SUIT[s[0] as keyof typeof SUIT]}-${s.slice(1)}`;

/** Vier Hände, bei denen Sitz 0 ausspielt (Geber 3). Sitz 0 ruft Pik, Sitz 1 hat Pik Ass. */
export const HANDS = [
  'kD pB hB hA hK p9 k7 c7',
  'pA p10 pK p7 hD h9 kA c9',
  'pD cD kB h10 p8 k10 cA c10',
  'cB h8 h7 kK k9 k8 cK c8',
];

export function start(contract: Contract | null, hands = HANDS, rules: Partial<RuleSet> = {}): GameState {
  let g = createGame(defaultConfig(3, { ...DEFAULT_RULES, ...rules }), hands.map(cards));
  g = applyAction(g, contract ? { type: 'declare', seat: 0, contract } : { type: 'pass', seat: 0 });
  for (const seat of [1, 2, 3]) g = applyAction(g, { type: 'pass', seat });
  return g;
}

export const play = (g: GameState, ...cs: string[]): GameState => cs.reduce((s, c) => applyAction(s, { type: 'play', seat: s.turn!, card: id(c) }), g);
