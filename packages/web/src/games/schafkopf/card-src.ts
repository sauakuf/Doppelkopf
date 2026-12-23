import type { Card } from '@doppelkopf/skat-engine';
import { type SkatDeck, skatCardSrc } from '../skat/cards';

/** Kartenbild; im deutschen Blatt heißt das Ass hier Sau statt Daus. */
export const cardSrc = (c: Card, deck: SkatDeck): string => skatCardSrc(c, deck).replace('Daus', 'Sau');
