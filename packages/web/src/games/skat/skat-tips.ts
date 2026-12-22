/**
 * Tipps beim Skat: Was würde der stärkste Computer an dieser Stelle tun? Er sieht dabei nur, was man selbst
 * sieht (eigene Karten, gespielte Karten, eigener Skat), also auch am Online-Tisch mit verdeckten Karten.
 */
import { type CardId, type GameAction, type GameState, type Seat, parseCardId } from '@doppelkopf/skat-engine';
import { computeBidAdvice, computeSkatMove } from '../../bot-client';
import { type SkatDeck, skatCardLabel } from './cards';
import { declarationLabel } from './labels';

export interface SkatTip {
  action: GameAction;
  text: string;
  /** Karten, die der Tipp meint (zum Hervorheben). */
  cards: CardId[];
}

const label = (id: CardId, deck: SkatDeck) => skatCardLabel(parseCardId(id), deck);

export async function skatTip(g: GameState, seat: Seat, deck: SkatDeck): Promise<SkatTip | null> {
  if (g.phase === 'finished' || g.turn !== seat) return null;
  // Beim Reizen dasselbe raten wie die Reizempfehlung (nicht zu fünft).
  const bid = await computeBidAdvice(g, seat);
  if (bid) return describeTip(g, bid.play ? (g.bidding.awaitingAnswer ? { type: 'hold', seat } : { type: 'bid', seat, value: bid.value }) : { type: 'pass', seat }, deck);
  const a = await computeSkatMove({ game: g, bots: [{ seat, level: 'profi' }], seed: 1000 + g.actions.length });
  return a && describeTip(g, a, deck);
}

/** Zug in Worten. */
function describeTip(g: GameState, a: GameAction, deck: SkatDeck): SkatTip | null {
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
