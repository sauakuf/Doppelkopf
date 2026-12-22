/**
 * Skat zu fünft mit Partner (Hausregel `RuleSet.partner`): Der Alleinspieler ruft nach dem Drücken ein Ass,
 * das ihm fehlt. Wer es hat, spielt heimlich mit ihm zusammen, bis das Ass auf dem Tisch liegt.
 */
import { type Card, type Suit, sameCard } from './cards.js';
import { type SkatFormat, formatOf } from './format.js';
import type { Declaration, GameConfig, GameState, Seat } from './types.js';

/** Darf in diesem Spiel ein Partner gerufen werden? Nur, wenn alle fünf spielen. */
export const partnerRule = (config: Pick<GameConfig, 'rules' | 'variant'>): boolean => !!config.rules.partner && config.variant === 'fuenf-alle-spielen';

/**
 * Erlaubte Gewinngrenzen (Augen), wenn alle fünf spielen. Unten endet es über Schneider (45); oben dort, wo sich
 * ein Spiel für den Alleinspieler im Schnitt nicht mehr lohnt.
 */
export const WIN_AT_RANGE = { solo: { min: 46, max: 100 }, partner: { min: 46, max: 130 } } as const;

/** Augen, ab denen die Alleinspieler-Partei dieses Spiel gewinnt (Schneider und Schwarz angesagt kommen dazu). */
export function winAtOf(state: Pick<GameState, 'config' | 'declaration'>): number {
  const f: SkatFormat = formatOf(state);
  if (f.variant !== 'fuenf-alle-spielen') return f.winAt;
  const { soloWinAt, partnerWinAt } = state.config.rules;
  return (state.declaration?.ruf ? partnerWinAt : soloWinAt) ?? f.winAt;
}

/** Das gerufene Ass, oder null. */
export const calledAce = (state: Pick<GameState, 'declaration'>): Card | null => (state.declaration?.ruf ? { suit: state.declaration.ruf, rank: 'A' } : null);

/** Farben, deren Ass gerufen werden darf: nicht Trumpf, und weder auf der Hand noch gedrückt. Hand und Null spielt man allein. */
export function callableSuits(cards: readonly Card[], d: Pick<Declaration, 'kind' | 'hand'>, suits: readonly Suit[]): Suit[] {
  if (d.hand || d.kind === 'null') return [];
  return suits.filter((suit) => suit !== d.kind && !cards.some((c) => sameCard(c, { suit, rank: 'A' })));
}

/** Farben, die der Alleinspieler bei dieser Ansage jetzt rufen darf. */
export function legalCalls(state: GameState, seat: Seat, d: Pick<Declaration, 'kind' | 'hand'>): Suit[] {
  if (!partnerRule(state.config)) return [];
  return callableSuits([...state.hands[seat]!, ...state.discarded], d, formatOf(state).suits);
}

/** Der Partner laut Kartenverteilung, egal wer es schon wissen darf (Abrechnung, eigene Sicht). */
export function partnerOf(state: Pick<GameState, 'declaration' | 'initialHands'>): Seat | null {
  const ace = calledAce(state);
  if (!ace) return null;
  const seat = state.initialHands.findIndex((h) => h.some((c) => sameCard(c, ace)));
  return seat < 0 ? null : seat;
}

/** Der Partner, soweit `viewer` ihn kennt: er selbst, oder nachdem das gerufene Ass gefallen ist. Zuschauer: viewer < 0. */
export function knownPartner(state: GameState, viewer: Seat): Seat | null {
  const ace = calledAce(state);
  if (!ace) return null;
  const plays = [...state.tricks.flatMap((t) => t.plays), ...(state.currentTrick?.plays ?? [])];
  const shown = plays.find((p) => sameCard(p.card, ace));
  if (shown) return shown.seat;
  const partner = partnerOf(state);
  return partner !== null && (partner === viewer || state.phase === 'finished') ? partner : null;
}
