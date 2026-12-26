// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { actionCard } from '../src/games/dog/action-cards';
import { createGame } from '../src/games/dog/engine';
import { houndCard } from '../src/games/dog/hound-cards';
import { cardText, dogTip } from '../src/games/dog/text';
import { cardId, fullDeck, parseCard } from '../src/games/romme/melds';
import { readSkatPrefs } from '../src/games/skat/skat-prefs';

const svg = (src: string) => new DOMParser().parseFromString(decodeURIComponent(src.split(',').slice(1).join(',')), 'image/svg+xml');

describe('Dog: Kartensets', () => {
  it.each([['Aktionskarten', actionCard], ['Hunde', houndCard]] as const)('%s: gültige Bilder, je Wert eines, ohne Kreuz, Pik, Herz und Karo', (_, set) => {
    const deck = fullDeck(6);
    for (const c of deck) {
      const doc = svg(set(c));
      expect(doc.querySelector('parsererror'), cardId(c)).toBeNull();
      expect(doc.documentElement.outerHTML, cardId(c)).not.toMatch(/NaN|undefined/);
    }
    // 13 Werte und der Joker: Die Farbe ändert das Bild nicht.
    expect(new Set(deck.map(set)).size).toBe(14);
  });

  it('Aktionskarten zeigen so viele Felder, Hunde so viele Pfoten, wie die Karte zieht', () => {
    for (const n of [2, 3, 5, 6, 8, 9, 10]) expect(svg(actionCard(parseCard(`pik-${n}`))).querySelectorAll('circle').length, `${n}`).toBe(n);
    expect(svg(actionCard(parseCard('pik-D'))).querySelectorAll('circle')).toHaveLength(12);
    // Eine Pfote besteht aus vier Zehen (und dem Ballen).
    for (const n of [2, 3, 5, 6, 7, 8, 9, 10]) expect(svg(houndCard(parseCard(`pik-${n}`))).querySelectorAll('ellipse').length / 4, `${n}`).toBe(n);
  });

  it('Aktionskarten sind der Standard; unbekannte Werte fallen darauf zurück', () => {
    expect(readSkatPrefs(null).dogCards).toBe('aktion');
    expect(readSkatPrefs({ dogCards: 'eigene' }).dogCards).toBe('aktion');
    for (const id of ['hunde', 'franzoesisch']) expect(readSkatPrefs({ dogCards: id }).dogCards).toBe(id);
  });

  it('Brett und Spielsteine: Holz und Figuren sind der Standard, Unbekanntes fällt darauf zurück', () => {
    expect(readSkatPrefs(null)).toMatchObject({ dogBoard: 'holz', dogPieces: 'figuren' });
    expect(readSkatPrefs({ dogBoard: 'x', dogPieces: 1 })).toMatchObject({ dogBoard: 'holz', dogPieces: 'figuren' });
    expect(readSkatPrefs({ dogBoard: 'mondnacht', dogPieces: 'murmeln' })).toMatchObject({ dogBoard: 'mondnacht', dogPieces: 'murmeln' });
  });

  it('Texte nennen die Karten ohne Farbe, im Tipp mit Artikel', () => {
    expect(cardText('herz-7')).toBe('7');
    expect(cardText('pik-B')).toBe('Tauschkarte');
    expect(cardText('joker-1', '4')).toBe('Joker als 4');
    const s = createGame(['Du', 'A', 'B', 'C'].map((name) => ({ name, computer: name !== 'Du', level: 'mittel' as const })), { teams: true }, 1);
    const tip = (hand: string[], pawns = s.pawns) => dogTip({ ...s, phase: 'play', turn: 0, hands: [hand, ...s.hands.slice(1)], pawns }, 0)!.text;
    expect(tip(['herz-K'])).toBe('mit der 13 eine Figur herausbringen');
    expect(tip(['herz-8'], [[5, -1, -1, -1], ...s.pawns.slice(1)])).toBe('mit der 8 ziehen: 8 vor');
  });
});
