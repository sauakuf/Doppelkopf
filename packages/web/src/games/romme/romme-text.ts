/** Texte zum Geschehen am Rommé-Tisch. `name` liefert für den Spieler am Gerät „Du“. */
import type { RommeEvent } from './engine';
import { label } from './melds';

const verb = (who: string, du: string, er: string) => `${who} ${who === 'Du' ? du : er}`;
export const cardCount = (n: number) => (n === 1 ? 'eine Karte' : `${n} Karten`);

export function eventText(e: RommeEvent, name: (p: number) => string): string {
  const who = name(e.seat);
  switch (e.type) {
    case 'draw':
      return `${verb(who, 'ziehst', 'zieht')} vom Stapel.`;
    case 'take':
      return `${verb(who, 'nimmst', 'nimmt')} ${label(e.card)} von der Ablage.`;
    case 'meld':
      return `${verb(who, 'legst', 'legt')} ${cardCount(e.cards.flat().length)} aus (${e.points} Punkte).`;
    case 'add':
      return `${verb(who, 'legst', 'legt')} ${label(e.card)} an.`;
    case 'swap':
      return `${verb(who, 'tauschst', 'tauscht')} ${label(e.card)} gegen einen Joker.`;
    case 'discard':
      return `${verb(who, 'wirfst', 'wirft')} ${label(e.card)} ab.`;
  }
}
