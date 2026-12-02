import { describe, expect, it } from 'vitest';
import {
  cardImageName,
  createDeck,
  isTrump,
  legalCards,
  sortHand,
  sumEyes,
  trickWinnerIndex,
  trumpOrder,
  SOLO_KINDS,
  cardId,
  parseCardId,
} from '../src/index.js';
import { C, cards } from './helpers.js';

describe('Karten', () => {
  it('48 Karten mit 240 Augen', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(48);
    expect(new Set(deck.map(cardId)).size).toBe(48);
    expect(sumEyes(deck)).toBe(240);
  });

  it('Karten-IDs lassen sich parsen', () => {
    for (const c of createDeck()) expect(parseCardId(cardId(c))).toEqual(c);
    expect(() => parseCardId('herz-7-1')).toThrow();
  });

  it('Bildnamen passen zu den hochgeladenen Kartenbildern', () => {
    expect(cardImageName(C('karo-K-2'))).toBe('Karo Koenig 2.png');
    expect(cardImageName(C('kreuz-A-1'))).toBe('Kreuz Ass 1.png');
    expect(cardImageName(C('herz-10-1'))).toBe('Herz 10 1.png');
  });
});

describe('Trumpfreihenfolge', () => {
  const count = (scheme: Parameters<typeof isTrump>[1]) => createDeck().filter((c) => isTrump(c, scheme)).length;

  it('Normalspiel bzw. Karo-Solo: 26 Trümpfe in DDV-Reihenfolge', () => {
    expect(count('karo')).toBe(26);
    expect(trumpOrder('karo').map((t) => `${t.suit}-${t.rank}`)).toEqual([
      'herz-10', 'kreuz-D', 'pik-D', 'herz-D', 'karo-D', 'kreuz-B', 'pik-B', 'herz-B', 'karo-B',
      'karo-A', 'karo-10', 'karo-K', 'karo-9',
    ]);
  });

  it('Anzahl Trümpfe je Solo (TSR 2.3)', () => {
    expect(count('herz')).toBe(24);
    expect(count('pik')).toBe(26);
    expect(count('kreuz')).toBe(26);
    expect(count('damen')).toBe(8);
    expect(count('buben')).toBe(8);
    expect(count('fleischlos')).toBe(0);
    expect(SOLO_KINDS).toHaveLength(18);
  });

  it('Im Pik-Solo ist Karo Fehl und Pik Trumpf', () => {
    expect(isTrump(C('karo-A-1'), 'pik')).toBe(false);
    expect(isTrump(C('pik-9-1'), 'pik')).toBe(true);
    expect(isTrump(C('herz-10-1'), 'pik')).toBe(true);
  });

  it('Im Damensolo ist die Herz 10 eine normale Herzkarte', () => {
    expect(isTrump(C('herz-10-1'), 'damen')).toBe(false);
    expect(trickWinnerIndex(cards('herz-K-1 herz-10-1 herz-A-1 herz-B-1'), 'damen')).toBe(2);
  });

  it('Hand sortieren: Trümpfe zuerst', () => {
    const sorted = sortHand(cards('pik-A-1 karo-9-1 herz-10-2 kreuz-D-1'), 'karo').map(cardId);
    expect(sorted).toEqual(['herz-10-2', 'kreuz-D-1', 'karo-9-1', 'pik-A-1']);
  });
});

describe('Stichgewinner', () => {
  it('Bei zwei gleichen Karten gewinnt die erste, auch bei der Herz 10', () => {
    expect(trickWinnerIndex(cards('herz-10-1 kreuz-D-1 herz-10-2 karo-9-1'), 'karo')).toBe(0);
    expect(trickWinnerIndex(cards('pik-9-1 kreuz-D-2 kreuz-D-1 pik-A-1'), 'karo')).toBe(1);
  });

  it('Trumpf schlägt Fehl, abgeworfene Farbe gewinnt nie', () => {
    expect(trickWinnerIndex(cards('kreuz-A-1 kreuz-10-1 karo-9-1 kreuz-K-1'), 'karo')).toBe(2);
    expect(trickWinnerIndex(cards('kreuz-9-1 pik-A-1 herz-A-1 kreuz-K-1'), 'karo')).toBe(3);
  });

  it('Fleischloser: Ass vor 10 vor König vor Dame vor Bube vor 9', () => {
    expect(trickWinnerIndex(cards('kreuz-D-1 kreuz-B-1 kreuz-K-1 kreuz-9-1'), 'fleischlos')).toBe(2);
  });
});

describe('Bedienpflicht', () => {
  const hand = cards('herz-10-1 herz-A-1 kreuz-9-1 karo-9-1');

  it('Herz 10 ist Trumpf und bedient kein Herz', () => {
    const legal = legalCards(hand, cards('herz-K-1'), 'karo').map(cardId);
    expect(legal).toEqual(['herz-A-1']);
  });

  it('Trumpf muss mit Trumpf bedient werden', () => {
    const legal = legalCards(hand, cards('karo-A-1'), 'karo').map(cardId);
    expect(legal).toEqual(['herz-10-1', 'karo-9-1']);
  });

  it('Wer nicht bedienen kann, darf beliebig spielen', () => {
    expect(legalCards(hand, cards('pik-A-1'), 'karo')).toHaveLength(4);
  });

  it('Herz-Solo: Herz-Ass ist Trumpf', () => {
    expect(legalCards(hand, cards('karo-D-1'), 'herz').map(cardId)).toEqual(['herz-10-1', 'herz-A-1']);
  });
});
