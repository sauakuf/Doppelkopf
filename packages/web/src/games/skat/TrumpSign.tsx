/** Zeichen in der Tischmitte: was gespielt wird und was Trumpf ist, während des ganzen Spiels. */
import type { GameKind } from '@doppelkopf/skat-engine';
import { type SkatDeck, jackName, suitIcon, suitName } from './cards';
import { kindName } from './labels';

export function TrumpSign({ kind, deck }: { kind: GameKind; deck: SkatDeck }) {
  const suit = kind === 'grand' || kind === 'null' || kind === 'ramsch' ? null : kind;
  return (
    <div className="trump-sign">
      {suit && <img src={suitIcon(suit, deck)} alt="" />}
      <span>
        <span className="small">{suit ? 'Trumpf' : kindName(kind, deck)}</span>{' '}
        <b>{suit ? suitName(suit, deck) : kind === 'null' ? 'Kein Trumpf' : `Nur ${jackName(deck)} Trumpf`}</b>
      </span>
    </div>
  );
}
