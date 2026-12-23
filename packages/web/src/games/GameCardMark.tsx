import { type SkatDeck, suitIcon } from './skat/cards';

const FRENCH: Record<string, string> = { kreuz: '♣', pik: '♠', herz: '♥', karo: '♦', voll: '●', leer: '○' };
const GERMAN_RANK: Record<string, string> = { D: 'O', B: 'U' };

/** Farbzeichen in der Kartenecke wie bei Doppelkopf (`CardMark`), für alle Ränge, für Voll und Leer und fürs deutsche Blatt. */
export function GameCardMark({ card, deck = 'franzoesisch' }: { card: { suit: string; rank: string }; deck?: SkatDeck }) {
  const german = deck === 'deutsch';
  return (
    <i className={`mark ${card.suit}`} aria-hidden="true">
      {german ? <b className="suit-pic" style={{ backgroundImage: `url("${suitIcon(card.suit as never, deck)}")` }} /> : <b>{FRENCH[card.suit]}</b>}
      {(german && GERMAN_RANK[card.rank]) || card.rank}
    </i>
  );
}
