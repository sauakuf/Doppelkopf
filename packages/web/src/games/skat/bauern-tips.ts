/** Tipp beim Bauernskat: der Zug des stärkeren Computers. Er kennt dabei nur, was offen liegt. */
import { type BauernAction, type BauernSeat, type BauernState, bauernBotAction, createDeck, createRng, parseCardId } from '@doppelkopf/skat-engine';
import type { Tip } from '../TipBar';
import { type SkatDeck, skatCardLabel } from './cards';
import { kindName } from './labels';

/**
 * Welche Karten verdeckt liegen, rechnet der Computer aus der Verteilung aus. Sie wird hier durch das ganze Blatt ersetzt:
 * online stehen dort Platzhalter, und am eigenen Gerät darf der Tipp nichts verraten.
 */
function openOnly(g: BauernState): BauernState {
  if (g.phase !== 'playing') return g;
  const deck = createDeck();
  return { ...g, initialDeal: { hidden: [deck.slice(0, 8), deck.slice(8, 16)], open: [deck.slice(16, 24), deck.slice(24, 32)] } };
}

export function bauernTip(g: BauernState, me: BauernSeat, deck: SkatDeck): Tip<BauernAction> | null {
  if (g.turn !== me) return null;
  const action = bauernBotAction(openOnly(g), me, 'schwer', createRng(1000 + g.actions.length));
  if (!action) return null;
  switch (action.type) {
    case 'declare':
      return { action, cards: [], text: `${kindName(action.kind, deck)} ansagen` };
    case 'pass':
      return { action, cards: [], text: 'passen' };
    case 'kontra':
      return { action, cards: [], text: `${action.level === 'kontra' ? 'Kontra' : 'Re'} sagen` };
    case 'play':
      return { action, cards: [action.card], text: `${skatCardLabel(parseCardId(action.card), deck)} legen` };
  }
}
