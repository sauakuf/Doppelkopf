/** Tipp bei Rommé: der Zug des stärksten Computers. Er kennt dabei nur die eigene Hand und was offen liegt. */
import { createRng } from '@doppelkopf/core';
import type { Tip } from '../TipBar';
import { rommeBotAction } from './bot';
import { type RommeAction, type RommeState, meldChoice, topCard } from './engine';
import { bestPlan, label, parseCard } from './melds';

export function rommeTip(g: RommeState, me: number): Tip<RommeAction> | null {
  const action = rommeBotAction(g, me, 'schwer', createRng(1000 + g.moves));
  if (!action) return null;
  const tip = (text: string, cards: string[] = []) => ({ action, text, cards });
  switch (action.type) {
    case 'draw':
      return tip(action.from === 'stock' ? 'vom Stapel ziehen' : `${label(topCard(g)!)} von der Ablage nehmen`);
    case 'meld':
      return tip('die hervorgehobenen Karten auslegen', action.melds.flat());
    case 'add':
      return tip(`${label(parseCard(action.card))} anlegen`, [action.card]);
    case 'swap':
      return tip(`${label(parseCard(action.card))} gegen den Joker tauschen`, [action.card]);
    case 'discard': {
      // Könnte man schon auslegen, wartet der Computer mit Absicht.
      const plan = bestPlan(g.hands[me]!, 1).melds.flatMap((m) => m.cards);
      const waits = !g.out[me] && plan.length > 0 && meldChoice(g, me, plan)?.problem === null;
      return tip(`${label(parseCard(action.card))} abwerfen${waits ? ' und mit dem Auslegen noch warten: Alles in einem Zug zählt doppelt' : ''}`, [action.card]);
    }
  }
}
