// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { dogCardSrc } from '../src/games/dog/card-art';
import { cardId, fullDeck, parseCard } from '../src/games/romme/melds';
import { readSkatPrefs } from '../src/games/skat/skat-prefs';

const svg = (id: string) => new DOMParser().parseFromString(decodeURIComponent(dogCardSrc(parseCard(id)).split(',').slice(1).join(',')), 'image/svg+xml');

describe('Dog: eigene Karten', () => {
  it('jede Karte des Spiels hat ein gültiges Bild, die zweite im Blatt und alle Joker dasselbe', () => {
    const ids = fullDeck(6).map(cardId);
    for (const id of ids) {
      expect(svg(id).querySelector('parsererror'), id).toBeNull();
      expect(svg(id).documentElement.outerHTML, id).not.toMatch(/NaN|undefined/);
    }
    expect(new Set(ids.map((id) => dogCardSrc(parseCard(id)))).size).toBe(53);
  });

  it('Karten ohne Sonderregel und die 7 zeigen so viele Pfoten, wie sie Felder ziehen', () => {
    // Eine Pfote besteht aus vier Zehen (und dem Ballen).
    for (const n of [2, 3, 5, 6, 7, 8, 9, 10]) expect(svg(`pik-${n}`).querySelectorAll('ellipse').length / 4, `${n}`).toBe(n);
  });

  it('sind der Standard; unbekannte Werte fallen darauf zurück', () => {
    expect(readSkatPrefs(null).dogCards).toBe('eigene');
    expect(readSkatPrefs({ dogCards: 'x' }).dogCards).toBe('eigene');
    expect(readSkatPrefs({ dogCards: 'franzoesisch' }).dogCards).toBe('franzoesisch');
  });
});
