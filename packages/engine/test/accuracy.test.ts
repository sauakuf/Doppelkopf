import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, type BotLevel, type GameState, type Seat, applyAction, botAction, choiceMoves, createGame, createRng, dealHands, defaultConfig, distinctFaces, legalPlays, playsLikeMaster } from '../src/index.js';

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
  return moves.filter((m) => playsLikeMaster(m, 0)).length / moves.length;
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
    expect(playsLikeMaster(m, 0)).toBe(playsLikeMaster(m, 0));
  }, 60000);
});
