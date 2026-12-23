/** Tipp bei Mau-Mau: der Zug des stärksten Computers. Er kennt dabei nur die eigene Hand und die Ablage. */
import { createRng } from '@doppelkopf/skat-engine';
import type { Tip } from '../TipBar';
import { type SkatDeck, skatCardLabel, suitName } from '../skat/cards';
import { mauBotAction } from './bot';
import { type MauAction, type MauState, fullDeck, mauId } from './engine';

/**
 * Der Computer verteilt die unbekannten Karten neu. Hier kommen sie aus dem ganzen Blatt: online stehen im Stapel und in
 * den fremden Händen nur Platzhalter, und am eigenen Gerät darf der Tipp nichts verraten.
 */
function ownKnowledge(g: MauState, me: number): MauState {
  const seen = new Set([...g.hands[me]!, ...g.discard].map(mauId));
  const unseen = fullDeck(g.hands.length).filter((c) => !seen.has(mauId(c)));
  const hands = g.hands.map((h, p) => (p === me ? h : unseen.splice(0, h.length)));
  return { ...g, hands, stock: unseen };
}

export function mauTip(g: MauState, me: number, deck: SkatDeck): Tip<MauAction> | null {
  const action = mauBotAction(ownKnowledge(g, me), me, 'schwer', createRng(1000 + g.moves));
  if (!action) return null;
  switch (action.type) {
    case 'play': {
      const card = g.hands[me]!.find((c) => mauId(c) === action.card)!;
      return { action, cards: [action.card], text: `${skatCardLabel(card, deck)} legen${action.wish ? ` und ${suitName(action.wish, deck)} wünschen` : ''}` };
    }
    case 'draw':
      return { action, cards: [], text: g.penalty > 0 ? `${g.penalty} Karten ziehen` : 'eine Karte ziehen' };
    case 'pass':
      return { action, cards: [], text: 'weitergeben' };
    case 'mau':
      return { action, cards: [], text: 'zuerst „Mau“ sagen' };
  }
}
