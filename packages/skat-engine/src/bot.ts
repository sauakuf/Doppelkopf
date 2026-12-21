import { cardId } from './cards.js';
import { canSchieben, legalBids, legalDeclarations, legalKontra, legalPlays } from './game.js';
import type { GameAction, GameState } from './types.js';
import { seatsOf } from './types.js';
import { formatOf } from './format.js';
import { minBidOf } from './rules.js';

export interface RandomBotOptions {
  /** Wahrscheinlichkeit, beim Reizen weiterzugehen bzw. zu halten. */
  bidRate?: number;
  /** Wahrscheinlichkeit, den Skat aufzunehmen statt Hand zu spielen. */
  pickupRate?: number;
  /** Wahrscheinlichkeit je Gelegenheit, Kontra/Re zu sagen. */
  kontraRate?: number;
}

const pick = <T>(items: readonly T[], rng: () => number): T => items[Math.floor(rng() * items.length)]!;

/**
 * Zufallsspieler, der nur erlaubte Aktionen wählt. Für Tests und als Platzhalter-Computergegner.
 * Liefert die nächste Aktion des Spielers am Zug oder vorher ein Kontra/Re.
 */
export function randomBotAction(state: GameState, rng: () => number, opts: RandomBotOptions = {}): GameAction | null {
  const { bidRate = 0.6, pickupRate = 0.8, kontraRate = 0.05 } = opts;
  const seat = state.turn;
  if (seat === null) return null;
  switch (state.phase) {
    case 'bidding': {
      const b = state.bidding;
      if (b.awaitingAnswer) return rng() < bidRate ? { type: 'hold', seat } : { type: 'pass', seat };
      const bids = legalBids(state);
      if (b.stage === 3) return rng() < bidRate ? { type: 'bid', seat, value: minBidOf(formatOf(state)) } : { type: 'pass', seat };
      return bids.length > 0 && rng() < bidRate ? { type: 'bid', seat, value: bids[0]! } : { type: 'pass', seat };
    }
    case 'skat': {
      if (rng() < pickupRate) return { type: 'pickup', seat };
      const options = legalDeclarations(state);
      return options.length > 0 ? { type: 'declare', seat, declaration: pick(options, rng) } : { type: 'pickup', seat };
    }
    case 'schieben':
      return rng() < pickupRate ? { type: 'pickup', seat } : { type: 'schieben', seat };
    case 'discard': {
      const hand = state.hands[seat]!.filter((c) => state.kind !== 'ramsch' || canSchieben(state, c));
      const ids: string[] = [];
      for (let i = 0; i < formatOf(state).skatSize; i++) ids.push(cardId(hand.splice(Math.floor(rng() * hand.length), 1)[0]!));
      return { type: 'discard', seat, cards: ids };
    }
    case 'declare':
      return { type: 'declare', seat, declaration: pick(legalDeclarations(state), rng) };
    case 'playing': {
      for (const s of seatsOf(formatOf(state).players)) {
        const options = legalKontra(state, s);
        if (options.length > 0 && rng() < kontraRate) return { type: 'kontra', seat: s, level: options[0]! };
      }
      return { type: 'play', seat, card: cardId(pick(legalPlays(state), rng)) };
    }
    default:
      return null;
  }
}
