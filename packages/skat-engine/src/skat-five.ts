/**
 * Der stärkste Computer bei Skat zu fünft (`profi`, in der App „Großmeister“). Reizen, Drücken, Ruf und Ansage nach
 * der gelernten Gewinnchance aus `skat-five-eval.ts`, das Kartenspiel rechnet wie zu dritt viele mögliche
 * Verteilungen durch (`proCard`). Fremde Karten schaut er nie an. Gemessen wird mit `bench/five-duplicate.ts`.
 */
import { createRng } from '@doppelkopf/core';
import { cardId } from './cards.js';
import { formatOf } from './format.js';
import { checkDeclaration, legalDeclarations, legalPlays } from './game.js';
import { partnerRule } from './partner.js';
import { matadors } from './rules.js';
import { type FiveForecast, type FiveStakes, fiveForecast, fiveOutcome, fivePlans, fiveValue } from './skat-five-eval.js';
import { bidAtStake, proCard, swing } from './skat-pro.js';
import { cardKey } from './skat-solver.js';
import type { Declaration, GameAction, GameState, Seat } from './types.js';

/** Stellschrauben, abgestimmt in Vergleichsspielen gegen `schwer`. */
export const FIVE = {
  /** Mögliche Skats, über die beim Reizen gemittelt wird. */
  skats: 24,
  /** So viele Punkte muss ein Spiel erwarten lassen, damit er mitreizt. Passen kostet auch: Dann punktet ein anderer. */
  pass: 0,
  /** So viel besser muss ein Handspiel sein als das Spiel mit Skat. */
  handMargin: 5,
};

/**
 * Vorsicht des Meisters (`schwer`) beim Reizen: So viel muss ein Spiel erwarten lassen, als Anteil des Abstands
 * zwischen gewonnen und verloren (`swing`). Ohne diese Vorsicht wäre er zu fünft fast so stark wie der Großmeister.
 */
const CAUTION = { geber: 0.067, alle: 0.2 };
export const carefulPass = (state: GameState): number =>
  (state.config.variant === 'fuenf-geber-setzt-aus' ? CAUTION.geber : CAUTION.alle) * swing({ scoring: state.config.rules.scoring, bockFactor: state.config.bockFactor });

/** Aussichten des zuletzt betrachteten Blatts: Beim Reizen fragt dasselbe Blatt mehrmals. */
let last: { key: string; forecast: FiveForecast } | null = null;

function outlook(state: GameState, seat: Seat, pos: number, stakes: Omit<FiveStakes, 'bid'>): FiveForecast {
  const hand = state.hands[seat]!;
  const key = JSON.stringify([state.config.variant, pos, stakes, hand.map(cardId)]);
  if (last?.key !== key) {
    // Fester Zufall je Blatt, damit dieselben Karten immer gleich weit reizen.
    const rng = createRng(hand.reduce((n, c) => (n * 31 + cardKey(c)) >>> 0, 7));
    last = { key, forecast: fiveForecast(formatOf(state), hand, pos, stakes, partnerRule(state.config), rng, FIVE.skats) };
  }
  return last.forecast;
}

/** Reizen (ab mehr als `pass` erwarteten Punkten), Hand oder Skat, Drücken, Ruf und Ansage zu fünft. Null überlässt die Lage den Faustregeln (Ramsch, Kartenspiel). */
export function fiveSetup(state: GameState, seat: Seat, pass = FIVE.pass): GameAction | null {
  if (state.turn !== seat || state.kind === 'ramsch') return null;
  const f = formatOf(state);
  const hand = state.hands[seat]!;
  const pos = (seat - state.config.dealer - 1 + f.players) % f.players;
  const table = { rules: state.config.rules, bockFactor: state.config.bockFactor, tableSize: state.config.tableSize };
  const stakes: FiveStakes = { ...table, bid: state.bid };
  switch (state.phase) {
    case 'bidding': {
      const value = bidAtStake(state);
      if (value === undefined) return { type: 'pass', seat };
      const o = outlook(state, seat, pos, table);
      if (Math.max(o.withSkat(value).ev, o.handGame(value).ev) <= pass) return { type: 'pass', seat };
      return state.bidding.awaitingAnswer ? { type: 'hold', seat } : { type: 'bid', seat, value };
    }
    case 'skat': {
      const o = outlook(state, seat, pos, table);
      const own = o.handGame(state.bid);
      const declaration: Declaration = { kind: own.kind, hand: true, schneider: false, schwarz: false, ouvert: false };
      if (own.ev > o.withSkat(state.bid).ev + FIVE.handMargin && checkDeclaration(state, seat, declaration) === null) return { type: 'declare', seat, declaration };
      return { type: 'pickup', seat };
    }
    case 'discard':
      return { type: 'discard', seat, cards: fivePlans(f, hand, pos, stakes, partnerRule(state.config))[0]!.discard.map(cardId) };
    case 'declare': {
      const all = [...hand, ...state.discarded];
      const options = legalDeclarations(state)
        .filter((d) => !d.schneider && !d.schwarz && !d.ouvert)
        .map((declaration) => {
          const { kind } = declaration;
          const ruf = declaration.ruf ?? null;
          const spitzen = kind === 'null' ? 0 : Math.abs(matadors(all, kind, f.suits));
          return { declaration, ev: fiveValue(f, kind, fiveOutcome(f, kind, hand, state.discarded, pos, ruf), spitzen, false, ruf !== null, stakes).ev };
        });
      return { type: 'declare', seat, declaration: options.reduce((a, b) => (b.ev > a.ev ? b : a)).declaration };
    }
    default:
      return null;
  }
}

/** Nächste Aktion zu fünft. Null überlässt die Lage den Faustregeln (Ramsch, Kontra). */
export function fiveAction(state: GameState, seat: Seat, rng: () => number): GameAction | null {
  if (state.phase !== 'playing') return fiveSetup(state, seat);
  if (state.turn !== seat || state.kind === 'ramsch') return null;
  const legal = legalPlays(state);
  return { type: 'play', seat, card: cardId(legal.length === 1 ? legal[0]! : proCard(state, seat, rng)) };
}
