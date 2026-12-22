import { describe, expect, it } from 'vitest';
import { type GameState, type RuleSet, ISKO_RULES, KNEIPE_RULES, SKAT_BOT_LEVELS, applyAction, bidAdvice, cardId, createDeck, createGame, createRng, dealCards, defaultConfig, sameCard, skatBotAction } from '../src/index.js';
import { bidOutlook, forecast, outcome, plansFor, winChance } from '../src/skat-eval.js';
import { cards } from './helpers.js';

const STAKES = { scoring: 'seeger-fabian' as const, bockFactor: 1 };

describe('Gewinnchance', () => {
  const strong = cards('kreuz-B pik-B herz-B herz-A herz-10 herz-K herz-9 kreuz-A kreuz-10 pik-A');
  const weak = cards('herz-8 herz-D pik-9 pik-K kreuz-8 kreuz-D karo-9 karo-K herz-K pik-D');

  it('starkes Blatt gewinnt fast sicher, schwaches fast nie', () => {
    expect(winChance(outcome('herz', strong, cards('karo-8 karo-9'), 0))).toBeGreaterThan(0.95);
    expect(winChance(outcome('grand', weak, cards('karo-8 kreuz-7'), 0))).toBeLessThan(0.1);
    expect(winChance(outcome('null', cards('herz-7 herz-8 herz-9 pik-7 pik-8 pik-9 karo-7 karo-8 kreuz-7 kreuz-8'), cards('karo-A herz-A'), 1))).toBeGreaterThan(0.85);
  });

  it('das beste Drücken sind zwei eigene Karten, nie Trumpf', () => {
    const hand = cards('kreuz-B pik-B herz-B herz-A herz-10 herz-K herz-9 herz-8 pik-10 kreuz-A kreuz-7 karo-8');
    for (const p of plansFor(hand, 0, { ...STAKES, bid: 18 })) {
      expect(p.discard).toHaveLength(2);
      expect(p.discard.every((c) => hand.some((h) => sameCard(h, c)))).toBe(true);
      if (p.kind !== 'null') expect(p.discard.some((c) => c.rank === 'B' || c.suit === p.kind)).toBe(false);
    }
  });

  it('je höher gereizt, desto schlechter die Aussicht; das schnelle Netz sieht es ähnlich', () => {
    for (const hand of [strong, weak]) {
      const f = forecast(hand, 0, STAKES, createRng(1));
      const evs = [18, 24, 48, 96].map((b) => f.withSkat(b).ev);
      for (let i = 1; i < evs.length; i++) expect(evs[i]!).toBeLessThanOrEqual(evs[i - 1]!);
      expect(Math.sign(bidOutlook(hand, 0)[0])).toBe(Math.sign(evs[0]!));
    }
  });
});

describe('Reizempfehlung', () => {
  const at = (hand: string, value = 0): GameState => {
    const own = cards(hand);
    const rest = createDeck().filter((c) => !own.some((h) => sameCard(h, c)));
    // Sitz 1 ist Vorhand, Sitz 2 Mittelhand und sagt zuerst.
    const g = createGame(defaultConfig(0, ISKO_RULES), [rest.slice(0, 10), rest.slice(10, 20), own], rest.slice(20));
    return value ? { ...g, bidding: { ...g.bidding, value } } : g;
  };
  const strong = 'kreuz-B pik-B herz-B herz-A herz-10 herz-K herz-9 kreuz-A kreuz-10 pik-A';

  it('starkes Blatt: weiter, auch über 40; schwaches: passen', () => {
    const good = bidAdvice(at(strong), 2)!;
    expect(good).toMatchObject({ value: 18, play: true, close: false });
    expect(good.win).toBeGreaterThan(0.9);
    expect(good.upTo).toBeGreaterThanOrEqual(40);
    const bad = bidAdvice(at('herz-8 herz-D pik-9 pik-K kreuz-8 kreuz-D karo-9 karo-K herz-K pik-D'), 2)!;
    expect(bad).toMatchObject({ play: false, upTo: 0 });
  });

  it('zu hoch gereizt: passen, obwohl das Blatt stark ist', () => {
    expect(bidAdvice(at(strong, 240), 2)!.play).toBe(false);
  });

  it('nur für den, der gerade reizt', () => {
    expect(bidAdvice(at(strong), 1)).toBeNull();
  });
});

describe('stärkster Computer', () => {
  const start = (seed: number, rules: RuleSet) => {
    const { hands, skat } = dealCards(seed);
    return createGame(defaultConfig(seed % 3, rules), hands, skat);
  };

  it('spielt regelkonform zu Ende, auch mit Kontra, Ramsch und Schieben', () => {
    const kneipe: RuleSet = { ...KNEIPE_RULES, schieberamsch: true, kontraWho: 'alle' };
    for (let seed = 1; seed <= 6; seed++) {
      let g = start(seed, seed % 2 ? kneipe : ISKO_RULES);
      const rng = createRng(seed);
      for (let i = 0; g.phase !== 'finished' && i < 200; i++) {
        const order = [g.turn!, ...[0, 1, 2].filter((s) => s !== g.turn)];
        g = applyAction(g, order.map((s) => skatBotAction(g, s, 'profi', rng)).find((a) => a !== null)!);
      }
      expect(g.phase).toBe('finished');
    }
  }, 60_000);

  it('schaut fremde Karten nicht an: Vertauschte verdeckte Karten ändern keinen Zug', () => {
    let g = start(4, ISKO_RULES);
    const rng = createRng(4);
    let checked = 0;
    for (let i = 0; g.phase !== 'finished' && i < 60; i++) {
      const seat = g.turn!;
      const a = skatBotAction(g, seat, 'profi', createRng(i));
      const [x, y] = [0, 1, 2].filter((s) => s !== seat) as [number, number];
      const other: GameState = { ...g, hands: g.hands.slice() };
      // Karten der beiden anderen zusammenwerfen und neu verteilen (gleich viele je Spieler).
      const pool = [...g.hands[x]!, ...g.hands[y]!].sort((p, q) => cardId(p).localeCompare(cardId(q)));
      other.hands[x] = pool.slice(0, g.hands[x]!.length);
      other.hands[y] = pool.slice(g.hands[x]!.length);
      expect(skatBotAction(other, seat, 'profi', createRng(i))).toEqual(a);
      checked++;
      g = applyAction(g, a ?? skatBotAction(g, seat, 'leicht', rng)!);
    }
    expect(checked).toBeGreaterThan(20);
  }, 60_000);
});

describe('Gott', () => {
  const start = (seed: number, rules: RuleSet) => {
    const { hands, skat } = dealCards(seed);
    return createGame(defaultConfig((seed % 3) as 0 | 1 | 2, rules), hands, skat);
  };

  it('spielt ganze Spiele nur mit erlaubten Zügen, auch mit Ramsch und Kontra', { timeout: 60_000 }, () => {
    for (const [seed, rules] of [[1, ISKO_RULES], [2, KNEIPE_RULES], [3, KNEIPE_RULES]] as const) {
      const rng = createRng(seed);
      let g = start(seed, rules);
      for (let i = 0; g.phase !== 'finished' && i < 200; i++) g = applyAction(g, skatBotAction(g, g.turn!, 'gott', rng)!);
      expect(g.phase).toBe('finished');
    }
  });

  it('reizt nach dem echten Skat: mit gutem Skat mehr als mit schlechtem', () => {
    const own = cards('herz-B karo-B kreuz-A kreuz-10 kreuz-K kreuz-9 pik-A pik-7 herz-8 karo-7');
    const jacks = cards('kreuz-B pik-B');
    const poor = cards('herz-7 karo-8');
    const rest = createDeck().filter((c) => ![...own, ...jacks, ...poor].some((x) => sameCard(x, c)));
    const upTo = (skat: typeof own, away: typeof own) => {
      let g = createGame(defaultConfig(0, ISKO_RULES), [[...rest.slice(0, 8), ...away], rest.slice(8, 18), own], skat);
      const rng = createRng(1);
      let said = 0;
      while (g.phase === 'bidding' && g.turn !== null) {
        const a = g.turn === 2 ? skatBotAction(g, 2, 'gott', rng)! : { type: 'hold' as const, seat: g.turn };
        if (a.type === 'pass' || (g.turn !== 2 && !g.bidding.awaitingAnswer)) break;
        if (a.type === 'bid') said = a.value;
        g = applyAction(g, a);
      }
      return said;
    };
    expect(upTo(jacks, poor)).toBeGreaterThan(Math.max(18, upTo(poor, jacks)));
  });

  it('steht zur Wahl, der Zufallsspieler nicht mehr (alte Spielstände spielen mit ihm weiter)', () => {
    expect(SKAT_BOT_LEVELS).toContain('gott');
    expect(SKAT_BOT_LEVELS).not.toContain('random');
    const g = start(4, ISKO_RULES);
    expect(skatBotAction(g, g.turn!, 'random', createRng(1))).not.toBeNull();
  });
});
