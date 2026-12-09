import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RULES,
  type GameState,
  type SessionState,
  applyAction,
  createGame,
  createRng,
  createSession,
  dealHands,
  defaultConfig,
  nextGame,
  randomBotAction,
  recordGame,
  resolveTableSettings,
} from '../src/index.js';
import { autoPlay, declareAll } from './helpers.js';

describe('Bock', () => {
  it('verdoppelt im Bockspiel die Punkte', () => {
    for (const seed of [1, 2, 3]) {
      const plain = autoPlay(declareAll(createGame(defaultConfig(0, DEFAULT_RULES), dealHands(seed))));
      const bock = autoPlay(declareAll(createGame({ ...defaultConfig(0, DEFAULT_RULES), bock: true }, dealHands(seed))));
      expect(bock.result!.reValue).toBe(plain.result!.reValue * 2);
      expect(bock.result!.items.some((i) => i.key === 'bock')).toBe(plain.result!.reValue !== 0);
    }
  });

  it('Spielrunde: Auslöser bringen je Spieler ein Bockspiel, jedes Bockspiel verbraucht eins', () => {
    for (const bockRule of [true, false]) {
      let s: SessionState = createSession(['Till'], resolveTableSettings({ playerCount: 1, rounds: 8, rules: { ...DEFAULT_RULES, bock: bockRule } }));
      let seed = 1;
      let bockGames = 0;
      let triggers = 0;
      for (let next = nextGame(s); next; next = nextGame(s)) {
        const before = s.bockLeft ?? 0;
        expect(!!next.config.bock).toBe(bockRule && before > 0);
        const rng = createRng(seed);
        let g: GameState = createGame(next.config, dealHands(seed++, next.config.rules));
        while (g.phase !== 'finished') g = applyAction(g, randomBotAction(g, rng, { reservationRate: 0.2 })!);
        s = recordGame(s, g, next);
        const after = s.bockLeft ?? 0;
        if (g.contract!.type === 'geschmissen') {
          expect(after).toBe(before);
          continue;
        }
        const r = g.result!;
        const trigger = (g.contract!.type === 'solo' && r.winner !== 're') || r.eyes.re === 120 || new Set(g.announcements.map((a) => a.party)).size === 2;
        if (next.config.bock) bockGames++;
        if (bockRule && trigger) triggers++;
        expect(after).toBe(before - (next.config.bock ? 1 : 0) + (bockRule && trigger ? 4 : 0));
        expect(after).toBeGreaterThanOrEqual(0);
      }
      if (bockRule) {
        expect(triggers).toBeGreaterThan(0);
        expect(bockGames).toBeGreaterThan(0);
      } else expect(bockGames).toBe(0);
    }
  });
});
