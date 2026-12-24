import { createRng } from '@doppelkopf/core';
import { cardId } from '@doppelkopf/skat-engine';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type GameState, type RuleSet, DEFAULT_RULES, SCHAFKOPF_LEVELS, SCHAFKOPF_TUNING, applyAction, calledAce, createGame, dealCards, defaultConfig, legalDeclarations, legalKontra, legalPlays, modeOf, sampleHands, schafkopfBotAction, trumpsOf } from '../src/index.js';
import { type World, bits, cardAt, cardIndex, legalMask, playIn } from '../src/sim.js';

const RULES: RuleSet = { ...DEFAULT_RULES, geier: true, allPass: 'ramsch' };

/** Zufälliges Spiel mit allen Spielarten; `each` sieht jeden Stand vor einer Karte. */
function randomGame(seed: number, each: (g: GameState) => void): GameState {
  const rng = createRng(seed);
  let g = createGame(defaultConfig(seed % 4, RULES), dealCards(seed));
  while (g.phase !== 'finished') {
    const seat = g.turn!;
    if (g.phase === 'bidding') {
      const c = legalDeclarations(g).filter((x) => x.type === 'ruf' || rng() < 0.1);
      g = applyAction(g, c.length && rng() < 0.6 ? { type: 'declare', seat, contract: c[Math.floor(rng() * c.length)]! } : { type: 'pass', seat });
      continue;
    }
    each(g);
    const [k] = legalKontra(g, seat);
    if (k && rng() < 0.2) g = applyAction(g, { type: 'kontra', seat, level: k });
    const legal = legalPlays(g);
    g = applyAction(g, { type: 'play', seat, card: cardId(legal[Math.floor(rng() * legal.length)]!) });
  }
  return g;
}

const mask = (cs: readonly Parameters<typeof cardIndex>[0][]) => cs.reduce((m, c) => m | (1 << cardIndex(c)), 0);

describe('Probespiele', () => {
  it('kennen dieselben Regeln wie die Spiellogik', () => {
    for (let seed = 1; seed <= 300; seed++) {
      let w: World | null = null;
      const end = randomGame(seed, (g) => {
        const ace = calledAce(g.contract);
        w ??= { mode: modeOf(g.contract), hands: g.hands.map(mask), turn: g.turn!, cards: [], seats: [], party: 0, declarer: -1, ramsch: g.ramsch, ace: ace ? cardIndex(ace) : -1, called: false, eyes: [0, 0, 0, 0], tricks: [0, 0, 0, 0] };
        const plays = g.currentTrick!.plays;
        const last = plays.length ? plays[plays.length - 1] : g.tricks.at(-1)?.plays[3];
        if (last) playIn(w, cardIndex(last.card));
        expect(w.turn).toBe(g.turn);
        expect(bits(legalMask(w, g.turn!)).map((i) => cardId(cardAt(i))).sort()).toEqual(legalPlays(g).map(cardId).sort());
      });
      expect(end.result!.scores.reduce((a, b) => a + b)).toBe(0);
      expect(end.result!.eyes.reduce((a, b) => a + b)).toBe(120);
    }
  });

  it('verteilen nur, was zum Tischwissen passt', () => {
    for (let seed = 1; seed <= 60; seed++)
      randomGame(seed, (g) => {
        const me = g.turn!;
        const hands = sampleHands(g, me, createRng(seed));
        expect(hands[me]).toBe(mask(g.hands[me]!));
        expect(hands.map((h) => bits(h).length)).toEqual(g.hands.map((h) => h.length));
        expect(hands.reduce((a, b) => a | b)).toBe(mask(g.hands.flat()));
      });
  });
});

describe('Computer', () => {
  // Mit weniger Probespielen prüfen die Tests dasselbe schneller.
  const { bid, play } = SCHAFKOPF_TUNING.profi;
  beforeAll(() => void Object.assign(SCHAFKOPF_TUNING.profi, { bid: 20, play: 20 }));
  afterAll(() => void Object.assign(SCHAFKOPF_TUNING.profi, { bid, play }));

  for (const level of SCHAFKOPF_LEVELS)
    it(`${level}: spielt ganze Spiele nur mit erlaubten Zügen`, () => {
      for (let seed = 1; seed <= 12; seed++) {
        const rng = createRng(seed);
        let g = createGame(defaultConfig(seed % 4, RULES), dealCards(seed));
        while (g.phase !== 'finished') g = applyAction(g, schafkopfBotAction(g, g.turn!, level, rng)!);
        expect(g.result).not.toBeNull();
      }
    });

  it('sehen fremde Karten nicht: Vertauschte Gegnerhände ändern keinen Zug', () => {
    for (let seed = 1; seed <= 15; seed++)
      randomGame(seed, (g) => {
        const me = g.turn!;
        const hidden = { suit: 'karo', rank: '7' } as const;
        const view: GameState = { ...g, initialHands: [], hands: g.hands.map((h, s) => (s === me ? h : h.map(() => hidden))) };
        for (const level of ['leicht', 'mittel', 'profi'] as const) expect(schafkopfBotAction(view, me, level, createRng(seed))).toEqual(schafkopfBotAction(g, me, level, createRng(seed)));
      });
  });

  it('sagt mit acht hohen Trümpfen ein Solo an, mit schwachem Blatt nichts', () => {
    const top = trumpsOf('herz').slice(0, 8);
    const rest = dealCards(1).flat().filter((c) => !top.some((t) => cardId(t) === cardId(c)));
    const plain = rest.filter((c) => c.suit !== 'herz');
    const low = [...plain.filter((c) => ['7', '8', '9'].includes(c.rank)).slice(0, 8)];
    const others = rest.filter((c) => !low.includes(c));
    const g = createGame(defaultConfig(3), [top, low, others.slice(0, 8), others.slice(8)]);
    const a = schafkopfBotAction(g, 0, 'mittel', createRng(1))!;
    expect(a).toMatchObject({ type: 'declare', contract: { type: 'solo' } });
    const weak = createGame(defaultConfig(0), [top, low, others.slice(0, 8), others.slice(8)]);
    expect(schafkopfBotAction(weak, 1, 'mittel', createRng(1))).toEqual({ type: 'pass', seat: 1 });
  });

  it('Großmeister sagt gegen Solo und Wenz seltener Kontra als Schwer', () => {
    const count = { schwer: 0, profi: 0 };
    for (let seed = 1; seed <= 60; seed++) {
      let g = createGame(defaultConfig(seed % 4, DEFAULT_RULES), dealCards(seed));
      for (let i = 0; g.phase === 'bidding'; i++) g = applyAction(g, schafkopfBotAction(g, g.turn!, 'mittel', createRng(i))!);
      if (!g.contract || g.contract.type === 'ruf') continue;
      for (; g.tricks.length === 0; g = applyAction(g, { type: 'play', seat: g.turn!, card: cardId(legalPlays(g)[0]!) }))
        for (const level of ['schwer', 'profi'] as const) if (legalKontra(g, g.turn!).length && schafkopfBotAction(g, g.turn!, level, createRng(seed))?.type === 'kontra') count[level]++;
    }
    expect(count.schwer).toBeGreaterThan(0);
    expect(count.profi).toBeLessThan(count.schwer);
  });
});
