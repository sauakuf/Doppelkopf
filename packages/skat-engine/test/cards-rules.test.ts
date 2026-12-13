import { describe, expect, it } from 'vitest';
import { BID_VALUES, createDeck, legalCards, matadors, nextBidValue, sortHand, sumEyes, trickWinnerIndex, cardId, parseCardId } from '../src/index.js';
import { C, cards } from './helpers.js';

describe('Karten', () => {
  it('32 Karten mit 120 Augen, IDs eindeutig und umkehrbar', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(32);
    expect(sumEyes(deck)).toBe(120);
    expect(new Set(deck.map(cardId)).size).toBe(32);
    for (const c of deck) expect(parseCardId(cardId(c))).toEqual(c);
    expect(() => parseCardId('kreuz-B-1')).toThrow();
    expect(() => parseCardId('kreuz-6')).toThrow();
  });
});

describe('Reizwerte', () => {
  it('beginnen mit 18, 20, 22, 23, 24, 27, 30 und enden bei 264', () => {
    expect(BID_VALUES.slice(0, 16)).toEqual([18, 20, 22, 23, 24, 27, 30, 33, 35, 36, 40, 44, 45, 46, 48, 50]);
    expect(BID_VALUES[BID_VALUES.length - 1]).toBe(264);
    expect(nextBidValue(0)).toBe(18);
    expect(nextBidValue(23)).toBe(24);
    expect(nextBidValue(264)).toBeNull();
  });
});

describe('Stichregeln', () => {
  it('Buben: Kreuz vor Pik vor Herz vor Karo, über allen Trümpfen', () => {
    expect(trickWinnerIndex(cards('karo-B kreuz-B pik-B'), 'grand')).toBe(1);
    expect(trickWinnerIndex(cards('herz-A karo-B herz-10'), 'herz')).toBe(1);
  });
  it('Farbspiel: Trumpf sticht Fehl, sonst gewinnt die höchste Karte der ausgespielten Farbe', () => {
    expect(trickWinnerIndex(cards('kreuz-A herz-7 kreuz-10'), 'herz')).toBe(1);
    expect(trickWinnerIndex(cards('kreuz-K kreuz-10 pik-A'), 'herz')).toBe(1);
    expect(trickWinnerIndex(cards('kreuz-9 kreuz-D kreuz-8'), 'grand')).toBe(1);
  });
  it('Null: keine Trümpfe, Reihenfolge A K D B 10 9 8 7', () => {
    expect(trickWinnerIndex(cards('herz-10 herz-B herz-7'), 'null')).toBe(1);
    expect(trickWinnerIndex(cards('herz-7 kreuz-B herz-8'), 'null')).toBe(2);
  });
  it('Bedienen: Buben gehören zum Trumpf, nicht zu ihrer Farbe', () => {
    const hand = cards('kreuz-B kreuz-7 pik-A');
    expect(legalCards(hand, cards('kreuz-A'), 'herz').map(cardId)).toEqual(['kreuz-7']);
    expect(legalCards(hand, cards('herz-7'), 'herz').map(cardId)).toEqual(['kreuz-B']);
    expect(legalCards(hand, cards('kreuz-A'), 'null').map(cardId)).toEqual(['kreuz-B', 'kreuz-7']);
    expect(legalCards(hand, cards('herz-A'), 'grand')).toHaveLength(3);
    expect(legalCards(hand, [], 'grand')).toHaveLength(3);
  });
});

describe('Spitzen', () => {
  it('mit und ohne', () => {
    expect(matadors(cards('kreuz-B pik-B karo-B herz-A'), 'herz')).toBe(2);
    expect(matadors(cards('karo-B herz-7'), 'grand')).toBe(-3);
    expect(matadors(cards('kreuz-B pik-B herz-B karo-B herz-A herz-10'), 'herz')).toBe(6);
    expect(matadors(cards('herz-7'), 'herz')).toBe(-10);
    expect(matadors([], 'grand')).toBe(-4);
  });
  it('Hand sortieren: Trümpfe zuerst', () => {
    const sorted = sortHand(cards('herz-7 kreuz-A karo-B herz-A kreuz-B'), 'herz').map(cardId);
    expect(sorted).toEqual(['kreuz-B', 'karo-B', 'herz-A', 'herz-7', 'kreuz-A']);
    expect(sortHand([C('kreuz-B')], null)).toHaveLength(1);
  });
});
