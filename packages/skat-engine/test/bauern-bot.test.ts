import { describe, expect, it } from 'vitest';
import { applyBauernAction, bauernBotAction, createBauernGame, dealBauern, defaultBauernConfig, BAUERN_RULES, randomBauernAction, createRng, type BauernState, type BauernBotLevel } from '../src/index.js';

function playOut(seed: number, botSeats: (0 | 1)[], rules = BAUERN_RULES, level: BauernBotLevel = 'leicht'): BauernState {
  let s = createBauernGame(defaultBauernConfig((seed % 2) as 0 | 1, rules), dealBauern(seed));
  const rng = createRng(seed);
  for (let i = 0; i < 200 && s.phase !== 'finished'; i++) {
    let a = null;
    for (const seat of botSeats) a ??= bauernBotAction(s, seat, level, rng);
    a ??= randomBauernAction(s, rng, { kontraRate: 0 });
    if (!a) break;
    s = applyBauernAction(s, a);
  }
  return s;
}

describe('Bauernskat-Computer', () => {
  it('spielt nur erlaubte Züge bis zum Ende, auch mit Passen, Ramsch und Null', () => {
    for (let seed = 1; seed <= 40; seed++) {
      expect(playOut(seed, [0, 1]).phase).toBe('finished');
      expect(playOut(seed, [0, 1], { ...BAUERN_RULES, passen: true, ramsch: true, nullspiel: true }).phase).toBe('finished');
    }
  });

  it('mittel spielt Probepartien durch und schlägt den Zufallsspieler', () => {
    let bot = 0;
    for (let seed = 1; seed <= 12; seed++) {
      if (seed <= 4) expect(playOut(seed, [0, 1], { ...BAUERN_RULES, passen: true, ramsch: true, nullspiel: true }, "mittel").phase).toBe("finished");
      const s = playOut(seed, [0], BAUERN_RULES, 'mittel');
      bot += s.result!.scores[0] - s.result!.scores[1];
    }
    expect(bot).toBeGreaterThan(0);
  }, 30_000);
});
