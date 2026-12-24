import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyBauernAction, bauernBotAction, BAUERN_TUNING, createBauernGame, dealBauern, defaultBauernConfig, BAUERN_RULES, randomBauernAction, createRng, type BauernState, type BauernBotLevel } from '../src/index.js';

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

describe('Starke Computer für Bauernskat', () => {
  const ALL = { ...BAUERN_RULES, passen: true, ramsch: true, nullspiel: true };
  const tune = { ...BAUERN_TUNING.profi };
  // Mit weniger Rechenzeit prüfen die Tests dasselbe schneller.
  beforeAll(() => void Object.assign(BAUERN_TUNING.profi, { worlds: 4, nodes: 2e5, rollouts: 20, bid: 40 }));
  afterAll(() => void Object.assign(BAUERN_TUNING.profi, tune));

  it('spielen mit allen Regeln nur erlaubte Züge bis zum Ende', () => {
    for (const level of ['schwer', 'profi'] as const)
      for (let seed = 1; seed <= 6; seed++) {
        expect(playOut(seed, [0, 1], ALL, level).phase).toBe('finished');
        expect(playOut(seed, [0, 1], { ...BAUERN_RULES, scoring: 'einfach' }, level).phase).toBe('finished');
      }
  });

  it('kennen verdeckte Karten nicht: Vertauschte verdeckte Karten ändern keinen Zug', () => {
    for (const level of ['schwer', 'profi'] as const)
      for (let seed = 1; seed <= 3; seed++) {
        let s = createBauernGame(defaultBauernConfig(1, ALL), dealBauern(seed));
        while (s.phase !== 'finished') {
          const seat = s.turn!;
          const hidden = s.stacks.flat().filter((st) => st.bottom && !st.bottomOpen).map((st) => st.bottom).reverse();
          const stacks = s.stacks.map((side) => side.map((st) => (st.bottom && !st.bottomOpen ? { ...st, bottom: hidden.pop()! } : st)));
          const a = bauernBotAction(s, seat, level, createRng(seed))!;
          expect(bauernBotAction({ ...s, stacks, initialDeal: { ...s.initialDeal, hidden: [] } }, seat, level, createRng(seed))).toEqual(a);
          s = applyBauernAction(s, a);
        }
      }
  });

  it('schwer gewinnt gegen leicht', () => {
    let sum = 0;
    for (let seed = 1; seed <= 12; seed++)
      for (const me of [0, 1] as const) {
        let s = createBauernGame(defaultBauernConfig((seed % 2) as 0 | 1), dealBauern(seed));
        const rng = createRng(seed);
        while (s.phase !== 'finished') s = applyBauernAction(s, bauernBotAction(s, s.turn!, s.turn === me ? 'schwer' : 'leicht', rng)!);
        sum += s.result!.scores[me] - s.result!.scores[me === 0 ? 1 : 0];
      }
    expect(sum).toBeGreaterThan(0);
  });
});
