/**
 * Tipps beim Skat: Was würde der starke Computer an dieser Stelle tun? Er sieht dabei nur, was man selbst
 * sieht (eigene Karten, gespielte Karten, eigener Skat), also auch am Online-Tisch mit verdeckten Karten.
 */
import { type CardId, type GameAction, type GameState, type Seat, createRng, parseCardId, skatBotAction } from '@doppelkopf/skat-engine';
import { type SkatDeck, skatCardLabel } from './cards';
import { declarationLabel } from './labels';

export interface SkatTip {
  action: GameAction;
  text: string;
  /** Karten, die der Tipp meint (zum Hervorheben). */
  cards: CardId[];
}

const label = (id: CardId, deck: SkatDeck) => skatCardLabel(parseCardId(id), deck);

export function skatTip(g: GameState, seat: Seat, deck: SkatDeck): SkatTip | null {
  if (g.phase === 'finished' || g.turn !== seat) return null;
  let a: GameAction | null = null;
  try {
    a = skatBotAction(g, seat, 'schwer', createRng(1000 + g.actions.length));
  } catch {
    return null;
  }
  if (!a) return null;
  switch (a.type) {
    case 'bid':
      return { action: a, cards: [], text: g.bidding.stage === 3 ? `Spielen (${a.value} sagen).` : `${a.value} sagen.` };
    case 'hold':
      return { action: a, cards: [], text: `Halten (${g.bidding.value}).` };
    case 'pass':
      return { action: a, cards: [], text: g.phase === 'bidding' ? 'Passen.' : 'Passen.' };
    case 'pickup':
      return { action: a, cards: [], text: g.phase === 'schieben' ? 'Skat aufnehmen und zwei Karten weiterschieben.' : 'Skat aufnehmen.' };
    case 'schieben':
      return { action: a, cards: [], text: 'Den Skat ungesehen weitergeben.' };
    case 'discard':
      return { action: a, cards: [...a.cards], text: `${g.kind === 'ramsch' ? 'Schieben' : 'Drücken'}: ${listCards(a.cards.map((c) => label(c, deck)))}.` };
    case 'declare':
      return { action: a, cards: [], text: `${declarationLabel(a.declaration, deck)} ansagen${a.declaration.hand ? ' (Hand, ohne Skat)' : ''}.` };
    case 'kontra':
      return { action: a, cards: [], text: 'Kontra sagen.' };
    case 'play':
      return { action: a, cards: [a.card], text: `${label(a.card, deck)} legen.` };
  }
}

/** „A, B und C“. */
const listCards = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} und ${xs[xs.length - 1]}`);
