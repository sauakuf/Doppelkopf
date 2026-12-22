import { describe, expect, it } from 'vitest';
import { cardId, sameCard } from '@doppelkopf/skat-engine';
import { DEFAULT_RULES, applyAction, callableSuits, createGame, currentWinningIndex, dealCards, defaultConfig, knownPartner, legalContracts, legalDeclarations, legalKontra, legalPlays, trumpsOf, winningIndex } from '../src/index.js';
import { HANDS, cards, id, play, start } from './helpers.js';

const ids = (cs: readonly { suit: string; rank: string }[]) => cs.map((c) => cardId(c as never)).sort();

describe('Trumpf und Stiche', () => {
  it('Rufspiel: 14 Trümpfe, Ober vor Unter vor Herz', () => {
    expect(trumpsOf('herz').map(cardId)).toEqual(['kD', 'pD', 'hD', 'cD', 'kB', 'pB', 'hB', 'cB', 'hA', 'h10', 'hK', 'h9', 'h8', 'h7'].map(id));
  });
  it('Wenz: nur vier Unter, der Ober liegt zwischen König und Neun', () => {
    expect(trumpsOf('wenz')).toHaveLength(4);
    expect(winningIndex(cards('p9 pD pK'), 'wenz')).toBe(2);
    expect(winningIndex(cards('p9 pD kA'), 'wenz')).toBe(1);
    expect(winningIndex(cards('pA cB hB'), 'wenz')).toBe(2);
  });
  it('Geier: nur Ober; Farbe sticht nicht ohne Trumpf', () => {
    expect(trumpsOf('geier')).toHaveLength(4);
    expect(winningIndex(cards('p7 kA cD kB'), 'geier')).toBe(2);
    expect(winningIndex(cards('p7 kA c10 kK'), 'geier')).toBe(0);
  });
});

describe('Ansagen', () => {
  it('ruft nur Asse, die fehlen, mit einer eigenen Karte der Farbe, die kein Trumpf ist', () => {
    expect(callableSuits(cards('kD pB hB hA hK p9 k7 cA'))).toEqual(['kreuz', 'pik']);
    expect(callableSuits(cards('kD kB hB hA hK pD h7 cA'))).toEqual([]);
  });
  it('spätere Spieler müssen überbieten: Rufspiel < Wenz < Solo < Tout', () => {
    const hand = cards('kD pB hB hA hK p9 k7 c7');
    expect(legalContracts(hand, DEFAULT_RULES, { type: 'ruf', suit: 'pik' }).some((c) => c.type === 'ruf')).toBe(false);
    expect(legalContracts(hand, DEFAULT_RULES, { type: 'wenz' }).filter((c) => !('tout' in c)).every((c) => c.type === 'solo')).toBe(true);
    expect(legalContracts(hand, DEFAULT_RULES, { type: 'solo', suit: 'herz', tout: true })).toEqual([]);
    expect(legalContracts(hand, DEFAULT_RULES, null).some((c) => c.type === 'geier')).toBe(false);
    expect(legalContracts(hand, { ...DEFAULT_RULES, geier: true }, null).some((c) => c.type === 'geier')).toBe(true);
  });
  it('das höchste Spiel gilt, ausgespielt wird links vom Geber', () => {
    let g = createGame(defaultConfig(3), HANDS.map(cards));
    g = applyAction(g, { type: 'declare', seat: 0, contract: { type: 'ruf', suit: 'pik' } });
    expect(() => applyAction(g, { type: 'declare', seat: 1, contract: { type: 'ruf', suit: 'karo' } })).toThrow();
    g = applyAction(g, { type: 'pass', seat: 1 });
    g = applyAction(g, { type: 'declare', seat: 2, contract: { type: 'solo', suit: 'herz' } });
    expect(legalDeclarations(g).every((c) => 'tout' in c && c.tout)).toBe(true);
    g = applyAction(g, { type: 'pass', seat: 3 });
    expect([g.phase, g.declarer, g.turn]).toEqual(['playing', 2, 0]);
  });
  it('passen alle, wird neu gegeben oder Ramsch gespielt', () => {
    expect(start(null).result).toMatchObject({ type: 'eingepasst', scores: [0, 0, 0, 0] });
    expect(start(null, HANDS, { allPass: 'ramsch' })).toMatchObject({ phase: 'playing', ramsch: true, turn: 0 });
  });
});

describe('Das gerufene Ass', () => {
  const g0 = start({ type: 'ruf', suit: 'pik' });
  it('muss fallen, wenn die Ruffarbe angespielt wird', () => {
    expect(ids(legalPlays(play(g0, 'p9')))).toEqual([id('pA')]);
  });
  it('darf vorher nicht abgeworfen werden, danach schon', () => {
    // Sitz 1 hat zu Karo die Neun; ohne Karo dürfte er alles außer Pik Ass abwerfen.
    const hands = ['kD pB hB hA hK p9 k7 c7', 'pA p10 pK p7 hD h9 kA k9', 'pD cD kB h10 p8 k10 cA c10', 'cB h8 h7 kK c9 k8 cK c8'];
    const g = play(start({ type: 'ruf', suit: 'pik' }, hands), 'c7');
    expect(ids(legalPlays(g))).not.toContain(id('pA'));
    expect(legalPlays(g)).toHaveLength(7);
  });
  it('Besitzer spielt die Ruffarbe nur mit dem Ass an, mit vier Karten darf er davonlaufen', () => {
    // Sitz 1 sticht mit der Herz-Dame und ist am Zug.
    const on = (hand: string, other: string) => play(start({ type: 'ruf', suit: 'pik' }, [HANDS[0]!, hand, HANDS[2]!, other]), 'pB', 'hD', 'h10', 'cB');
    const four = on(HANDS[1]!, HANDS[3]!);
    expect(four.turn).toBe(1);
    expect(ids(legalPlays(four))).toContain(id('p7'));
    const three = on('pA p10 pK k9 hD h9 kA c9', 'cB h8 h7 kK p7 k8 cK c8');
    expect(ids(legalPlays(three))).toContain(id('pA'));
    expect(ids(legalPlays(three))).not.toContain(id('p10'));
    // Davongelaufen: Das Ass ist frei und muss nicht mehr fallen.
    const ran = play(four, 'p7', 'p8', 'kK', 'p9');
    expect(ran.called).toBe(true);
    const later = play(ran, ...(ran.turn === 0 ? ['kD', 'h9'] : ['pD']));
    expect(later.hands.flat().some((c) => sameCard(c, cards('pA')[0]!))).toBe(true);
  });
  it('den Partner kennt nur er selbst, bis das Ass fällt', () => {
    expect([0, 1, 2, 3].map((s) => knownPartner(g0, s))).toEqual([null, 1, null, null]);
    const g = play(g0, 'p9', 'pA');
    expect(knownPartner(g, null)).toBe(1);
  });
});

describe('Kontra und Re', () => {
  it('nur Gegner vor ihrer ersten Karte; der Partner darf nicht, aber Re sagen', () => {
    const g = start({ type: 'ruf', suit: 'pik' });
    expect([0, 1, 2, 3].map((s) => legalKontra(g, s))).toEqual([[], [], ['kontra'], ['kontra']]);
    const k = applyAction(play(g, 'c7', 'c9'), { type: 'kontra', seat: 2, level: 'kontra' });
    expect([0, 1, 2, 3].map((s) => legalKontra(k, s))).toEqual([['re'], ['re'], [], []]);
    const after = play(k, 'cA', 'c8');
    expect(legalKontra(after, 0)).toEqual(['re']);
    expect(legalKontra(play(after, 'k10', 'kK', 'k7', 'kA'), 0)).toEqual([]);
    expect(applyAction(after, { type: 'kontra', seat: 0, level: 're' }).kontra).toHaveLength(2);
  });
  it('lässt sich ausschalten', () => {
    expect(legalKontra(start({ type: 'wenz' }, HANDS, { kontra: false }), 2)).toEqual([]);
  });
});

it('gibt jedem acht verschiedene Karten, vorn liegt die höchste', () => {
  expect(new Set(dealCards(5).flat().map(cardId)).size).toBe(32);
  expect(currentWinningIndex(play(start({ type: 'solo', suit: 'herz' }), 'hA', 'hD', 'cD'))).toBe(1);
});
