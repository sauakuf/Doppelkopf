import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, PROFI_TUNING, type GameState, type Seat, applyAction, botAction, createGame, createRng, dealHands, defaultConfig, gamePoints } from '../src/index.js';

function actorOf(s: GameState): Seat {
  const c = s.contract;
  if (s.phase === 'armut-geben' && c?.type === 'armut') return c.poor;
  if (s.phase === 'armut-rueckgabe' && c?.type === 'armut') return c.partner!;
  return s.turn!;
}

function playUntil(seed: number, stop: (s: GameState) => boolean, level: 'profi' | 'gott' = 'profi'): GameState {
  const rng = createRng(seed);
  let s = createGame(defaultConfig((seed % 4) as Seat), dealHands(seed, DEFAULT_RULES));
  while (s.phase !== 'finished' && !stop(s)) s = applyAction(s, botAction(s, actorOf(s), level, rng)!);
  return s;
}

describe('Gott', () => {
  it('spielt mit offenen Karten regelkonform zu Ende', () => {
    for (let seed = 1; seed <= 2; seed++) {
      const s = playUntil(seed, () => false, 'gott');
      expect(s.phase).toBe('finished');
      expect(s.result!.scores.reduce((a, b) => a + b, 0)).toBe(0);
    }
  });
});

describe('Profi', () => {
  it('spielt mit allen Zusatzregeln regelkonform zu Ende', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const s = playUntil(seed, () => false);
      expect(s.phase).toBe('finished');
      expect(s.result!.scores.reduce((a, b) => a + b, 0)).toBe(0);
    }
  }, 60000); // Als Solist rechnet Profi beim Ausspielen länger (`soloPlan`).

  it('ohne Zusatzregeln spielt er genau wie Schwer', () => {
    const saved = { ...PROFI_TUNING };
    Object.assign(PROFI_TUNING, { samples: 80, sampleCurve: false, exactTricks: 3, pointValue: 0, inference: 1, annInfer: 1, noRules: false, rulesOff: [], refine: 0, bot: {}, annMode: 'till', annTiming: 'first', absage: false, soloSamples: 30, soloMargin: 1, riskBelow: 0, saveBelow: 0 });
    try {
      for (let seed = 1; seed <= 2; seed++) {
        const a = createRng(seed);
        const b = createRng(seed);
        let s = createGame(defaultConfig(0), dealHands(seed, DEFAULT_RULES));
        while (s.phase !== 'finished') {
          const x = botAction(s, actorOf(s), 'profi', a);
          const y = botAction(s, actorOf(s), 'schwer', b);
          expect(x).toEqual(y);
          s = applyAction(s, x!);
        }
      }
    } finally {
      Object.assign(PROFI_TUNING, saved);
    }
  });

  it('gamePoints zählt Sieg, unter 90 und Ansagen', () => {
    const s = playUntil(3, (g) => g.phase === 'playing');
    const parties = ['re', 'kontra', 're', 'kontra'] as const;
    const normal = { ...s, contract: { type: 'normal' as const }, announcements: [] };
    expect(gamePoints(normal, 're', 130, parties)).toBe(1);
    expect(gamePoints(normal, 're', 160, parties)).toBe(2);
    expect(gamePoints(normal, 'kontra', 130, parties)).toBe(2); // gewonnen gegen die Alten
    expect(gamePoints(normal, 're', 100, parties)).toBe(-2);
    const ann = { ...normal, announcements: [{ seat: 0 as Seat, party: 're' as const, level: 're-kontra' as const, handSize: 12, trickNumber: 1, reply: false }] };
    expect(gamePoints(ann, 're', 130, parties)).toBe(2);
  });
});
