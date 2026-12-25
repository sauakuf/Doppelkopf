import { describe, expect, it } from 'vitest';
import { createRng } from '@doppelkopf/core';
import { ROMME_LEVELS, rommeBotAction } from '../src/games/romme/bot';
import { type RommeAction, type RommeState, HAND_SIZE, ROMME_RULES, applyRomme, canTake, createRomme, fitsAt, gamePoints, meldChoice } from '../src/games/romme/engine';
import { type RCard, arrange, bestPlan, cardId, extendMeld, fullDeck, handPoints, meldPoints, parseCard, readMeld, sortHand, swapJoker } from '../src/games/romme/melds';
import { newRommeTable, rommeAct, rommeFinished, rommeLeaders, rommeNextGame, rommePlayOn, sanitizeRommeOptions } from '../src/games/romme/romme-table';

/** „herz-5 herz-6 joker-1“ als Karten; `-b` ist die Karte aus dem zweiten Blatt. */
const cards = (text: string): RCard[] => text.split(' ').map(parseCard);
const meld = (text: string) => readMeld(cards(text));

describe('Meldungen', () => {
  it('Sätze: gleicher Wert, verschiedene Farben, drei oder vier Karten', () => {
    expect(meld('herz-5 pik-5 karo-5')).toMatchObject({ type: 'set', rank: '5' });
    expect(meld('herz-5 pik-5 karo-5 kreuz-5')).toMatchObject({ type: 'set' });
    expect(meld('herz-5 pik-5')).toBeNull();
    expect(meld('herz-5 herz-5-b karo-5')).toBeNull();
    expect(meld('herz-5 pik-5 karo-6')).toBeNull();
    expect(meld('herz-5 pik-5 karo-5 kreuz-5 joker-1')).toBeNull();
  });

  it('Folgen: eine Farbe ohne Lücke, das Ass ganz unten oder ganz oben, nie in der Mitte', () => {
    expect(meld('herz-5 herz-6 herz-7')).toMatchObject({ type: 'run', suit: 'herz', low: 5 });
    expect(meld('herz-A herz-2 herz-3')).toMatchObject({ low: 1 });
    expect(meld('herz-D herz-K herz-A')).toMatchObject({ low: 12 });
    for (const bad of ['herz-K herz-A herz-2', 'herz-5 herz-6 pik-7', 'herz-5 herz-7 herz-8', 'herz-7 herz-6 herz-5', 'herz-5 herz-6 herz-6-b']) expect(meld(bad)).toBeNull();
  });

  it('Joker: nie zwei nebeneinander in einer Folge und nie mehr als echte Karten', () => {
    expect(meld('herz-5 joker-1 herz-7')).toMatchObject({ low: 5 });
    expect(meld('joker-1 herz-6 herz-7 joker-2')).toMatchObject({ low: 5 });
    expect(meld('herz-5 joker-1 joker-2 herz-8')).toBeNull();
    expect(meld('herz-5 joker-1 joker-2')).toBeNull();
    expect(meld('joker-1 herz-A herz-2')).toBeNull();
    expect(meld('herz-5 pik-5 joker-1 joker-2')).toMatchObject({ type: 'set' });
  });

  it('Punkte: Bilder 10, Ass 11, vor der 2 nur 1, ein Joker so viel wie seine Karte und auf der Hand 20', () => {
    const points = (text: string) => meldPoints(meld(text)!);
    expect(points('herz-A herz-2 herz-3')).toBe(6);
    expect(points('herz-D herz-K herz-A')).toBe(31);
    expect(points('herz-A pik-A joker-1')).toBe(33);
    expect(points('herz-9 joker-1 herz-B')).toBe(29);
    expect(handPoints(cards('joker-1 herz-A pik-B karo-2'))).toBe(43);
  });

  it('anlegen und Joker tauschen', () => {
    const run = meld('herz-5 joker-1 herz-7')!;
    expect(extendMeld(run, parseCard('herz-8'), 'high')).toMatchObject({ low: 5 });
    expect(extendMeld(run, parseCard('herz-4'), 'low')).toMatchObject({ low: 4 });
    expect(extendMeld(run, parseCard('herz-8'), 'low')).toBeNull();
    expect(extendMeld(meld('herz-D herz-K herz-A')!, parseCard('herz-2'), 'high')).toBeNull();
    expect(swapJoker(run, parseCard('herz-6-b'))).toMatchObject({ joker: { rank: '1' } });
    expect(swapJoker(run, parseCard('pik-6'))).toBeNull();
    const set = meld('herz-5 pik-5 joker-1')!;
    expect(swapJoker(set, parseCard('karo-5'))!.meld.cards.map(cardId)).toEqual(['herz-5', 'pik-5', 'karo-5']);
    expect(swapJoker(set, parseCard('pik-5-b'))).toBeNull();
  });

  it('verteilt eine Auswahl restlos auf Meldungen und findet das Beste in einer Hand', () => {
    expect(arrange(cards('herz-7 pik-5 herz-5 karo-5 herz-6 herz-5-b'))!.map((m) => m.type).sort()).toEqual(['run', 'set']);
    expect(arrange(cards('herz-7 pik-5 herz-5 karo-5'))).toBeNull();
    // Der Joker steht dort, wo er am meisten zählt.
    expect(arrange(cards('herz-D joker-1 herz-K'))!.map(meldPoints)).toEqual([31]);
    const plan = bestPlan(cards('herz-7 herz-5 herz-6 pik-2 karo-K kreuz-K pik-K'));
    expect(plan.rest.map(cardId)).toEqual(['pik-2']);
    expect(plan.points).toBe(48);
  });

  it('jeder Zufallsplan besteht aus gültigen Meldungen ohne doppelte Karte und lässt sich genauso auslegen', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const hand = createRomme(ROMME_RULES, 2, 0, seed).hands[0]!;
      const { melds, rest, points } = bestPlan(hand);
      const used = melds.flatMap((m) => m.cards);
      expect([...used, ...rest].map(cardId).sort()).toEqual(hand.map(cardId).sort());
      for (const m of melds) expect(readMeld(m.cards)).toEqual(m);
      if (used.length) expect(arrange(used)!.reduce((x, m) => x + meldPoints(m), 0)).toBeGreaterThanOrEqual(points);
      expect(sortHand(hand, 'wert')).toHaveLength(hand.length);
    }
  });
});

/** Stand nach Wunsch: Platz 0 ist dran und hat schon gezogen. */
const state = (hands: string[], x: Partial<RommeState> = {}): RommeState => ({ ...createRomme(ROMME_RULES, hands.length, hands.length - 1, 1), hands: hands.map(cards), drawn: true, ...x });
const put = (text: string, by = 1) => ({ ...meld(text)!, by });

describe('Regeln', () => {
  it('gibt jedem 13 Karten, jede Karte gibt es genau einmal', () => {
    const g = createRomme(ROMME_RULES, 6, 2, 3);
    const all = [...g.hands.flat(), ...g.stock, ...g.discard].map(cardId);
    expect(g.hands.every((h) => h.length === HAND_SIZE)).toBe(true);
    expect(new Set(all).size).toBe(110);
    expect(all.length).toBe(fullDeck(6).length);
    expect(g.turn).toBe(3);
  });

  it('erst ziehen, dann spielen; ablegen beendet den Zug', () => {
    let g = createRomme(ROMME_RULES, 2, 1, 3);
    const id = cardId(g.hands[0]![0]!);
    expect(() => applyRomme(g, { type: 'discard', seat: 0, card: id })).toThrow('Erst ziehen');
    expect(() => applyRomme(g, { type: 'draw', seat: 1, from: 'stock' })).toThrow('Nicht am Zug');
    g = applyRomme(g, { type: 'draw', seat: 0, from: 'stock' });
    expect(() => applyRomme(g, { type: 'draw', seat: 0, from: 'stock' })).toThrow('schon gezogen');
    g = applyRomme(g, { type: 'discard', seat: 0, card: id });
    expect(g).toMatchObject({ turn: 1, drawn: false });
    expect(g.hands[0]).toHaveLength(13);
  });

  it('das erste Auslegen braucht 40 Punkte, auch aus mehreren Meldungen', () => {
    const g = state(['herz-5 pik-5 karo-5 herz-9 herz-10 herz-B pik-2 pik-3', 'pik-9']);
    expect(() => applyRomme(g, { type: 'meld', seat: 0, melds: [['herz-5', 'pik-5', 'karo-5']] })).toThrow('braucht 40 Punkte, das sind 15');
    expect(meldChoice(g, 0, cards('herz-5 pik-5 karo-5'))!.problem).toContain('40');
    const next = applyRomme(g, { type: 'meld', seat: 0, melds: [['herz-5', 'pik-5', 'karo-5'], ['herz-9', 'herz-10', 'herz-B']] });
    expect(next.out).toEqual([true, false]);
    expect(next.melds).toHaveLength(2);
    expect(next.hands[0]).toHaveLength(2);
    expect(g.hands[0]).toHaveLength(8);
    expect(applyRomme({ ...g, rules: { ...ROMME_RULES, first: 0 } }, { type: 'meld', seat: 0, melds: [['herz-5', 'pik-5', 'karo-5']] }).out[0]).toBe(true);
  });

  it('eine Karte bleibt zum Ablegen, doppelte und fremde Karten gelten nicht', () => {
    const g = state(['herz-D herz-K herz-A herz-B', 'pik-9'], { out: [true, false] });
    expect(() => applyRomme(g, { type: 'meld', seat: 0, melds: [['herz-B', 'herz-D', 'herz-K', 'herz-A']] })).toThrow('zum Ablegen');
    expect(() => applyRomme(g, { type: 'meld', seat: 0, melds: [['herz-D', 'herz-K', 'herz-K']] })).toThrow('nur einmal');
    expect(() => applyRomme(g, { type: 'meld', seat: 0, melds: [['herz-D', 'herz-K', 'pik-9']] })).toThrow('hast du nicht');
    expect(() => applyRomme(g, { type: 'meld', seat: 0, melds: [] })).toThrow();
  });

  it('anlegen und Joker tauschen erst nach dem eigenen Auslegen', () => {
    const melds = [put('herz-5 joker-1 herz-7')];
    const g = state(['herz-8 herz-6 pik-2', 'pik-9'], { melds });
    expect(fitsAt(g, 0, 0, parseCard('herz-8'))).toEqual([]);
    expect(() => applyRomme(g, { type: 'add', seat: 0, meld: 0, card: 'herz-8', end: 'high' })).toThrow('selbst ausgelegt');
    const out = { ...g, out: [true, true] };
    const swapped = applyRomme(out, { type: 'swap', seat: 0, meld: 0, card: 'herz-6' });
    expect(swapped.hands[0]!.map(cardId)).toEqual(['herz-8', 'pik-2', 'joker-1']);
    expect(swapped.melds[0]).toMatchObject({ by: 1, low: 5 });
    const [add] = fitsAt(out, 0, 0, parseCard('herz-8'));
    expect(applyRomme(out, add!).melds[0]!.cards).toHaveLength(4);
    expect(fitsAt({ ...out, melds: [put('herz-10 joker-1 herz-D joker-3')] }, 0, 0, parseCard('joker-2'))).toEqual([]);
  });

  it('die eben genommene Karte darf nicht gleich wieder weg, die Ablage je nach Regel erst nach dem Auslegen', () => {
    const g = state(['herz-8 pik-2', 'pik-9'], { drawn: false, discard: cards('karo-4') });
    const taken = applyRomme(g, { type: 'draw', seat: 0, from: 'discard' });
    expect(() => applyRomme(taken, { type: 'discard', seat: 0, card: 'karo-4' })).toThrow('nicht gleich wieder');
    expect(applyRomme(taken, { type: 'discard', seat: 0, card: 'pik-2' }).taken).toBeNull();
    const strict = { ...g, rules: { ...ROMME_RULES, takeEarly: false } };
    expect(canTake(strict, 0)).toBe(false);
    expect(() => applyRomme(strict, { type: 'draw', seat: 0, from: 'discard' })).toThrow();
    expect(canTake({ ...strict, out: [true, false] }, 0)).toBe(true);
  });

  it('leerer Stapel: Die Ablage wird bis auf die oberste Karte neu gemischt', () => {
    const g = state(['herz-8 pik-2', 'pik-9'], { drawn: false, stock: [], discard: cards('karo-4 karo-5 karo-6') });
    const next = applyRomme(g, { type: 'draw', seat: 0, from: 'stock' });
    expect(next.discard.map(cardId)).toEqual(['karo-6']);
    expect(next.stock).toHaveLength(1);
    // Ganz ohne Karten geht es ohne Ziehen weiter.
    expect(applyRomme({ ...g, discard: cards('karo-4') }, { type: 'draw', seat: 0, from: 'stock' })).toMatchObject({ drawn: true, hands: [{ length: 2 }, { length: 1 }] });
  });

  it('die letzte Karte beendet das Spiel; alles in einem Zug zählt doppelt', () => {
    const g = state(['herz-D herz-K herz-A herz-B pik-2', 'joker-1 pik-9']);
    const win = (s: RommeState) => applyRomme(applyRomme(s, { type: 'meld', seat: 0, melds: [['herz-B', 'herz-D', 'herz-K', 'herz-A']] }), { type: 'discard', seat: 0, card: 'pik-2' });
    expect(win(g)).toMatchObject({ winner: 0, hand: true, turn: null });
    expect(gamePoints(win(g))).toEqual([0, 58]);
    expect(gamePoints(win({ ...g, rules: { ...ROMME_RULES, handDouble: false } }))).toEqual([0, 29]);
    const later = win({ ...g, out: [true, false], wasOut: true });
    expect(later.hand).toBe(false);
    expect(gamePoints(later)).toEqual([0, 29]);
  });
});

describe('Computer', () => {
  it('spielen in jeder Stärke und Runde nur erlaubte Züge bis zum Ende, keine Karte geht verloren', () => {
    for (const level of ROMME_LEVELS)
      for (const seats of [2, 4, 6]) {
        const rng = createRng(seats);
        let g = createRomme({ ...ROMME_RULES, jokers: seats === 2 ? 2 : 6, takeEarly: seats !== 4 }, seats, 0, seats * 11);
        const count = fullDeck(g.rules.jokers).length;
        for (let i = 0; g.winner === null; i++) {
          if (i > 4000) throw new Error('hängt');
          g = applyRomme(g, rommeBotAction(g, g.turn!, level, rng)!);
          expect(g.hands.flat().length + g.stock.length + g.discard.length + g.melds.reduce((x, m) => x + m.cards.length, 0)).toBe(count);
        }
        expect(gamePoints(g)[g.winner!]).toBe(0);
      }
  });

  it('schwer wartet mit wenigen Restkarten auf alles in einem Zug, aber nicht, wenn jemand bald fertig ist', () => {
    const hand = 'herz-B herz-D herz-K herz-A pik-2 karo-6';
    const move = (other: string, rules = ROMME_RULES): RommeAction => rommeBotAction(state([hand, other], { rules }), 0, 'schwer', createRng(1))!;
    expect(move('pik-9 pik-10 karo-2 karo-3').type).toBe('discard');
    expect(move('pik-9 pik-10').type).toBe('meld');
    expect(move('pik-9 pik-10 karo-2 karo-3', { ...ROMME_RULES, handDouble: false }).type).toBe('meld');
  });
});

describe('Tisch', () => {
  const finish = (t: ReturnType<typeof newRommeTable>) => {
    while (t.game.winner === null) t = rommeAct(t, rommeBotAction(t.game, t.game.turn!, 'mittel', createRng(t.game.moves))!);
    return t;
  };

  it('zählt Minuspunkte zusammen; nach der letzten Partie ist Schluss, bis man weiterspielt', () => {
    let t = newRommeTable(['Du'], sanitizeRommeOptions({ games: 3, seats: 4 }), 5);
    for (let i = 0; i < 3; i++) t = rommeNextGame(finish(t));
    expect(rommeFinished(t)).toBe(true);
    expect(t.totals).toEqual(t.players.map((_, p) => t.history.reduce((x, h) => x + h.points[p]!, 0)));
    expect(t.wins.reduce((a, b) => a + b)).toBe(3);
    expect(t.totals[rommeLeaders(t)[0]!]).toBe(Math.min(...t.totals));
    expect(rommeNextGame(t)).toBe(t);
    expect(rommePlayOn(t, 7)).toBe(t);
    expect(rommePlayOn(t, 3)).toMatchObject({ games: 6, game: { winner: null } });
  });

  it('nimmt nur bekannte Einstellungen an', () => {
    expect(sanitizeRommeOptions({ rules: { first: 41, jokers: 99, takeEarly: 'ja', unsinn: 1 }, games: 4, level: 'profi', seats: 7 })).toEqual({ rules: ROMME_RULES, games: 5, level: 'mittel', seats: 3 });
    expect(sanitizeRommeOptions({ rules: { first: 0, jokers: 2, takeEarly: false, handDouble: false }, games: 0, level: 'schwer', seats: 6 })).toEqual({ rules: { first: 0, jokers: 2, takeEarly: false, handDouble: false }, games: 0, level: 'schwer', seats: 6 });
  });
});
