/** Namen der Skatkarten im französischen und deutschen Blatt. Ohne Bilder, denn auch der Server schreibt damit Texte. */
import type { Card, Rank, Suit } from '@doppelkopf/skat-engine';

export type SkatDeck = 'franzoesisch' | 'deutsch';
export const SKAT_DECKS: readonly { id: SkatDeck; name: string }[] = [
  { id: 'franzoesisch', name: 'Französisch' },
  { id: 'deutsch', name: 'Deutsch' },
];

const GERMAN_SUIT: Record<Suit, string> = { voll: 'Voll', kreuz: 'Eichel', pik: 'Grün', herz: 'Rot', karo: 'Schellen', leer: 'Leer' };
export const GERMAN_RANK: Record<Rank, string> = { A: 'Daus', '10': 'Zehn', K: 'König', D: 'Ober', B: 'Unter', '9': 'Neun', '8': 'Acht', '7': 'Sieben' };
const FRENCH_SUIT: Record<Suit, string> = { voll: 'Voll', kreuz: 'Kreuz', pik: 'Pik', herz: 'Herz', karo: 'Karo', leer: 'Leer' };
export const FRENCH_RANK: Record<Rank, string> = { A: 'Ass', '10': '10', K: 'König', D: 'Dame', B: 'Bube', '9': '9', '8': '8', '7': '7' };

export const suitName = (s: Suit, deck: SkatDeck) => (deck === 'deutsch' ? GERMAN_SUIT : FRENCH_SUIT)[s];
export const skatCardLabel = (c: Card, deck: SkatDeck) =>
  deck === 'deutsch' ? `${GERMAN_SUIT[c.suit]}-${GERMAN_RANK[c.rank]}` : `${FRENCH_SUIT[c.suit]} ${FRENCH_RANK[c.rank]}`;
/** Bube heißt im deutschen Blatt Unter. */
export const jackName = (deck: SkatDeck) => (deck === 'deutsch' ? 'Unter' : 'Buben');
