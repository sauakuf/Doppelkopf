/** Tipp bei Schwimmen: der Zug des stärksten Computers, der nur die eigene Hand und alles Offene kennt. */
import { createRng, parseCardId } from '@doppelkopf/skat-engine';
import type { Tip } from '../TipBar';
import { type SkatDeck, skatCardLabel } from '../skat/cards';
import { botAction } from './bot';
import { type Action, type Match } from './engine';

export function schwimmenTip(m: Match, me: number, deck: SkatDeck): Tip<Action> | null {
  if (m.round.turn !== me) return null;
  const action = botAction(m, me, 'schwer', createRng(1000 + m.round.log.length));
  const label = (id: string) => skatCardLabel(parseCardId(id), deck);
  switch (action.type) {
    case 'keep':
      return { action, cards: [], text: 'das Blatt behalten' };
    case 'other':
      return { action, cards: [], text: 'das zweite Päckchen nehmen' };
    case 'swap':
      return { action, cards: [action.hand, action.middle], text: `${label(action.hand)} gegen ${label(action.middle)} tauschen${action.knock ? ' und klopfen' : ''}` };
    case 'all':
      return { action, cards: [], text: `alle drei tauschen${action.knock ? ' und klopfen' : ''}` };
    case 'pass':
      return { action, cards: [], text: 'schieben' };
    case 'knock':
      return { action, cards: [], text: 'klopfen' };
  }
}
