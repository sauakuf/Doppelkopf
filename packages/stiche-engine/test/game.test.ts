import { describe, expect, it } from 'vitest';
import { type Card, type GameState, DEFAULT_RULES, applyAction, cardId, coursePlan, createDeck, createGame, extendMatch, forbiddenBid, legalBids, legalPlays, matchFinished, maxCards, newMatch, nextGame, placesOf, scoreOf, sortHand, topCards, winningIndex } from '../src/index';

const c = (id: string): Card => {
  const [suit, rank] = id.split('-');
  return { suit, rank } as Card;
};
const plays = (...ids: string[]) => ids.map((id, seat) => ({ seat, card: c(id) }));

/** Spiel mit festen Händen, der Geber sitzt auf dem letzten Platz. */
function fixed(hands: string[][], trump: string | null, rules = DEFAULT_RULES): GameState {
  const g = createGame({ players: hands.length, cards: hands[0]!.length, dealer: hands.length - 1, rules, seed: 1 });
  return { ...g, hands: hands.map((h) => h.map(c)), trumpCard: trump ? c(trump) : null };
}
const bid = (g: GameState, ...bids: number[]) => bids.reduce((s, tricks) => applyAction(s, { type: 'bid', seat: s.turn!, tricks }), g);
const play = (g: GameState, ...ids: string[]) => ids.reduce((s, card) => applyAction(s, { type: 'play', seat: s.turn!, card }), g);

describe('Geben', () => {
  it('52 verschiedene Karten, jeder bekommt gleich viele, die Trumpfkarte ist keine davon', () => {
    expect(new Set(createDeck().map(cardId)).size).toBe(52);
    for (const n of [3, 4, 5, 6]) {
      const g = createGame({ players: n, cards: maxCards(n), dealer: 0, rules: DEFAULT_RULES, seed: 5 });
      const all = [...g.hands.flat(), g.trumpCard!].map(cardId);
      expect(new Set(all).size).toBe(n * maxCards(n) + 1);
      expect(g.turn).toBe(1);
    }
  });
  it('gleicher Startwert gibt gleiche Karten; ohne Trumpf wird nichts aufgedeckt', () => {
    const o = { players: 4, cards: 5, dealer: 0, rules: DEFAULT_RULES, seed: 9 };
    expect(createGame(o)).toEqual(createGame(o));
    expect(createGame({ ...o, rules: { ...DEFAULT_RULES, trump: false } }).trumpCard).toBeNull();
  });
  it('lehnt falsche Spieler- und Kartenzahlen ab', () => {
    const o = { players: 4, cards: 5, dealer: 0, rules: DEFAULT_RULES, seed: 9 };
    expect(() => createGame({ ...o, players: 2 })).toThrow();
    expect(() => createGame({ ...o, players: 7 })).toThrow();
    expect(() => createGame({ ...o, cards: 13 })).toThrow();
    expect(() => createGame({ ...o, cards: 0 })).toThrow();
  });
});

describe('Ansagen', () => {
  const g = fixed([['herz-A', 'pik-2'], ['herz-K', 'pik-3'], ['herz-D', 'pik-4']], 'karo-2');
  it('der Geber sagt zuletzt an und darf die Summe nicht aufgehen lassen', () => {
    expect(forbiddenBid(g)).toBeNull();
    expect(legalBids(g)).toEqual([0, 1, 2]);
    const last = bid(g, 1, 0);
    expect(last.turn).toBe(2);
    expect(legalBids(last)).toEqual([0, 2]);
    expect(() => bid(last, 1)).toThrow();
    expect(bid(last, 0)).toMatchObject({ phase: 'playing', turn: 0 });
  });
  it('sind schon zu viele Stiche angesagt, ist alles erlaubt; ohne die Regel auch', () => {
    expect(legalBids(bid(g, 2, 1))).toEqual([0, 1, 2]);
    expect(legalBids(bid({ ...g, rules: { ...DEFAULT_RULES, mustMiss: false } }, 1, 0))).toEqual([0, 1, 2]);
  });
  it('nur der Spieler am Zug, nur ganze Zahlen', () => {
    expect(() => applyAction(g, { type: 'bid', seat: 1, tricks: 0 })).toThrow();
    expect(() => applyAction(g, { type: 'bid', seat: 0, tricks: 0.5 })).toThrow();
    expect(() => applyAction(g, { type: 'bid', seat: 0, tricks: 3 })).toThrow();
    expect(() => applyAction(g, { type: 'play', seat: 0, card: 'herz-A' })).toThrow();
  });
});

describe('Stiche', () => {
  it('höchste Karte der ausgespielten Farbe gewinnt, Trumpf sticht', () => {
    expect(winningIndex(plays('herz-10', 'herz-B', 'pik-A'), 'karo')).toBe(1);
    expect(winningIndex(plays('herz-A', 'karo-2', 'karo-3'), 'karo')).toBe(2);
    expect(winningIndex(plays('herz-A', 'karo-A', 'pik-A'), null)).toBe(0);
    expect(winningIndex([], null)).toBeNull();
  });
  it('bedienen ist Pflicht, sonst ist jede Karte erlaubt; abgerechnet wird nach dem letzten Stich', () => {
    let g = bid(fixed([['herz-A', 'pik-2'], ['herz-K', 'pik-3'], ['karo-3', 'pik-4']], 'karo-2'), 1, 0, 0);
    g = play(g, 'herz-A');
    expect(legalPlays(g).map(cardId)).toEqual(['herz-K']);
    expect(() => play(g, 'pik-3')).toThrow();
    g = play(g, 'herz-K');
    expect(legalPlays(g)).toHaveLength(2);
    g = play(g, 'karo-3');
    expect(g).toMatchObject({ turn: 2, won: [0, 0, 1], phase: 'playing' });
    g = play(g, 'pik-4', 'pik-2', 'pik-3');
    expect(g).toMatchObject({ phase: 'finished', turn: null, won: [0, 0, 2], scores: [0, 10, 0] });
  });
});

it('Wertungen', () => {
  expect(scoreOf({ scoring: 'genau' }, 3, 3)).toBe(13);
  expect(scoreOf({ scoring: 'genau' }, 0, 0)).toBe(10);
  expect(scoreOf({ scoring: 'genau' }, 3, 2)).toBe(0);
  expect(scoreOf({ scoring: 'stiche' }, 3, 2)).toBe(2);
  expect(scoreOf({ scoring: 'stiche' }, 2, 2)).toBe(12);
  expect(scoreOf({ scoring: 'abzug' }, 1, 4)).toBe(-6);
});

it('Hand sortiert: Trumpf zuerst', () => {
  expect(sortHand(['kreuz-2', 'karo-3', 'karo-A', 'herz-K'].map(c), 'karo').map(cardId)).toEqual(['karo-A', 'karo-3', 'kreuz-2', 'herz-K']);
});

describe('Partie', () => {
  it('Kartenzahl je Spiel, begrenzt durch das Blatt', () => {
    expect(coursePlan('hoch-runter', 3)).toEqual([1, 2, 3, 2, 1]);
    expect(coursePlan('hoch', 3)).toEqual([1, 2, 3]);
    expect(coursePlan('runter', 3)).toEqual([3, 2, 1]);
    expect(topCards(10, 6)).toBe(8);
    expect(topCards(10, 5)).toBe(10);
  });
  it('trägt ein, gibt weiter, endet nach Plan und lässt sich verlängern', () => {
    let m = newMatch({ players: 3, rules: DEFAULT_RULES, course: 'hoch', top: 5, dealer: 2, seed: 1 });
    expect(nextGame(m, 1)).toBe(m);
    const finish = () => {
      while (m.game.turn !== null) {
        const g = m.game;
        m = { ...m, game: g.phase === 'bidding' ? bid(g, legalBids(g)[0]!) : play(g, cardId(legalPlays(g)[0]!)) };
      }
      m = nextGame(m, m.history.length + 2);
    };
    for (let i = 0; i < 5; i++) {
      expect(m.game).toMatchObject({ cards: i + 1, dealer: (2 + i) % 3 });
      finish();
    }
    expect(matchFinished(m)).toBe(true);
    expect(m.totals).toEqual([0, 1, 2].map((p) => m.history.reduce((s, h) => s + h.scores[p]!, 0)));
    expect(nextGame(m, 3)).toBe(m);
    m = extendMatch(m, 2, 7);
    expect(m.plan).toEqual([1, 2, 3, 4, 5, 1, 2]);
    expect(m.game).toMatchObject({ phase: 'bidding', cards: 1, dealer: 1 });
    expect(extendMatch(m, 2, 7)).toBe(m);
  });
  it('Plätze mit Gleichstand', () => expect(placesOf([5, 9, 9, 1])).toEqual([3, 1, 1, 4]));
});
