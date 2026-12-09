import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, createGame, dealHands, defaultConfig } from '../src/index.js';
import { autoPlay, declareAll } from './helpers.js';

describe('Bock', () => {
  it('verdoppelt im Bockspiel die Punkte', () => {
    for (const seed of [1, 2, 3]) {
      const plain = autoPlay(declareAll(createGame(defaultConfig(0, DEFAULT_RULES), dealHands(seed))));
      const bock = autoPlay(declareAll(createGame({ ...defaultConfig(0, DEFAULT_RULES), bock: true }, dealHands(seed))));
      expect(bock.result!.reValue).toBe(plain.result!.reValue * 2);
    }
  });
});
