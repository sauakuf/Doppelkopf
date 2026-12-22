/** Texte zum Geschehen am Mau-Mau-Tisch. `name` liefert für den Spieler am Gerät „Du“. */
import { type SkatDeck, skatCardLabel, suitName } from '../skat/cards';
import type { MauEvent } from './engine';

const verb = (who: string, du: string, er: string) => `${who} ${who === 'Du' ? du : er}`;
export const cardCount = (n: number) => (n === 1 ? 'eine Karte' : `${n} Karten`);

export function eventText(e: MauEvent, name: (p: number) => string, deck: SkatDeck): string {
  const who = name(e.seat);
  switch (e.type) {
    case 'play':
      return `${verb(who, 'legst', 'legt')} ${skatCardLabel(e.card, deck)}${e.wish ? ` und ${who === 'Du' ? 'wünschst dir' : 'wünscht sich'} ${suitName(e.wish, deck)}` : ''}.`;
    case 'draw':
      return e.n === 0 ? `${verb(who, 'kannst', 'kann')} nichts ziehen, der Stapel ist leer.` : `${verb(who, 'ziehst', 'zieht')} ${cardCount(e.n)}.`;
    case 'pass':
      return `${verb(who, 'gibst', 'gibt')} weiter.`;
    case 'skip':
      return `${verb(who, 'setzt', 'setzt')} aus.`;
    case 'mau':
      return `${verb(who, 'sagst', 'sagt')} „Mau“.`;
    case 'forgot':
      return `${verb(who, 'hast', 'hat')} „Mau“ vergessen und ${who === 'Du' ? 'ziehst' : 'zieht'} eine Strafkarte.`;
  }
}
