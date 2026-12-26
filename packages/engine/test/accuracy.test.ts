import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, type BotLevel, type GameState, type Seat, applyAction, botAction, asGoodAsMaster, choiceMoves, compareWithMaster, createGame, createRng, dealHands, defaultConfig, distinctFaces, legalPlays } from '../src/index.js';

import { pimcPoints, pimcScores } from '../src/pimc.js';

const rules = { ...DEFAULT_RULES, pflichtsolo: false };

/** Sitz 0 spielt mit `level`, die anderen „leicht“. */
function playGame(seed: number, level: BotLevel): GameState {
  const rng = createRng(seed);
  let g = createGame(defaultConfig(0, rules), dealHands(seed, rules));
  while (g.phase !== 'finished') {
    const actor = (g.turn ?? 0) as Seat;
    g = applyAction(g, botAction(g, actor, actor === 0 ? level : 'leicht', rng)!);
  }
  return g;
}

const share = (level: BotLevel) => {
  const g = playGame(1, level);
  const moves = choiceMoves(g, 0);
  return moves.filter((m) => !compareWithMaster(m, 0).best).length / moves.length;
};

describe('Genauigkeit im Vergleich zum Meister', () => {
  it('zählt nur eigene Karten, bei denen es eine Wahl gab', () => {
    const g = playGame(1, 'random');
    const moves = choiceMoves(g, 0);
    expect(moves.length).toBeGreaterThan(0);
    // Die letzte Karte ist nie eine Wahl.
    expect(moves.length).toBeLessThan(g.tricks.length);
    for (const m of moves) {
      expect(m.state.turn).toBe(0);
      expect(distinctFaces(legalPlays(m.state)).length).toBeGreaterThan(1);
    }
  });

  it('ist für den Meister selbst hoch und für Zufall klar niedriger', () => {
    const master = share('profi');
    expect(master).toBeGreaterThanOrEqual(0.75);
    expect(share('random')).toBeLessThan(master);
  }, 60000);

  it('ergibt für dieselbe Stelle immer dasselbe', () => {
    const m = choiceMoves(playGame(2, 'random'), 0).at(-1)!;
    expect(compareWithMaster(m, 0)).toEqual(compareWithMaster(m, 0));
  }, 60000);

  it('schätzt Spielpunkte nur für andere Karten als die des Meisters', () => {
    const all = choiceMoves(playGame(1, 'random'), 0).map((m) => ({ m, x: compareWithMaster(m, 0) }));
    for (const { m, x } of all) {
      expect(x.trick).toBe(m.state.tricks.length + 1);
      expect(x.played).toBe(m.card);
      expect(x.best).not.toBe(x.played);
      if (!x.best) expect(x.loss).toBe(0);
      expect(asGoodAsMaster(x)).toBe(x.loss! < 0.05);
      expect(x.loss).toBeGreaterThanOrEqual(0);
      expect(x.loss).toBeLessThan(15);
    }
    expect(Math.max(...all.map(({ x }) => x.loss!))).toBeGreaterThan(0.1);
  }, 60000);

  it('rechnet Spielpunkte mit, ohne den Augen-Wert zu ändern', () => {
    const { state } = choiceMoves(playGame(1, 'random'), 0)[0]!;
    const faces = distinctFaces(legalPlays(state));
    const opts = { special: 10, exactTricks: 3, plan: true };
    const both = pimcPoints(state, 0, faces, 20, createRng(5), opts)!;
    const plain = pimcScores(state, 0, faces, 20, createRng(5), opts)!;
    both.scores.forEach((v, i) => expect(v).toBeCloseTo(plain[i]!, 6));
    for (const p of both.points) expect(Math.abs(p)).toBeLessThan(15);
    // Ohne Zuschläge: höchstens der Augen-Wert, der Sieg (50) und Sonderpunkte darüber.
    both.eyes.forEach((e, i) => {
      expect(e).toBeGreaterThanOrEqual(0);
      expect(e).toBeLessThanOrEqual(240);
      expect(Math.abs(plain[i]! - e)).toBeLessThan(100);
    });
  }, 60000);
});
