import { describe, expect, it } from 'vitest';
import { type GameAction, type GameState, applyActions, cardId, scoreGame } from '../src/index.js';
import { game } from './helpers.js';

const run = (s: GameState, ...a: GameAction[]) => applyActions(s, a);
const allPass: GameAction[] = [
  { type: 'pass', seat: 1 },
  { type: 'pass', seat: 2 },
  { type: 'pass', seat: 0 },
];
const rules = { ramsch: true, schieberamsch: true };

describe('Schieberamsch', () => {
  it('reihum ab Vorhand: aufnehmen und zwei Karten schieben oder ungesehen weitergeben', () => {
    let s = run(game({ 0: 'herz-A herz-10', skat: 'karo-7 karo-8' }, {}, rules), ...allPass);
    expect(s.phase).toBe('schieben');
    expect(s.turn).toBe(0);
    s = run(s, { type: 'pickup', seat: 0 });
    expect(s.hands[0]).toHaveLength(12);
    expect(s.phase).toBe('discard');
    s = run(s, { type: 'discard', seat: 0, cards: ['herz-A', 'herz-10'] });
    expect(s.skat.map(cardId)).toEqual(['herz-A', 'herz-10']);
    expect(s.hands[0]).toHaveLength(10);
    expect(s.turn).toBe(1);
    s = run(s, { type: 'schieben', seat: 1 }, { type: 'pickup', seat: 2 });
    expect(s.hands[2]!.map(cardId)).toContain('herz-A');
    s = run(s, { type: 'discard', seat: 2, cards: ['herz-A', 'herz-10'] });
    expect(s.phase).toBe('playing');
    expect(s.turn).toBe(0);
    expect(s.schieben).toEqual([
      { seat: 0, geschoben: true },
      { seat: 1, geschoben: false },
      { seat: 2, geschoben: true },
    ]);
  });

  it('Buben dürfen nur mit Hausregel geschoben werden', () => {
    const s = run(game({ 0: 'kreuz-B herz-10' }, {}, rules), ...allPass, { type: 'pickup', seat: 0 });
    expect(() => run(s, { type: 'discard', seat: 0, cards: ['kreuz-B', 'herz-10'] })).toThrow('Buben');
    const t = run(game({ 0: 'kreuz-B herz-10' }, {}, { ...rules, schiebenBuben: true }), ...allPass, { type: 'pickup', seat: 0 });
    expect(() => run(t, { type: 'discard', seat: 0, cards: ['kreuz-B', 'herz-10'] })).not.toThrow();
  });

  it('auch in einer Ramschrunde, und nur in Ramsch', () => {
    const forced = game({}, { forceRamsch: true }, rules);
    expect(forced.phase).toBe('schieben');
    expect(() => run(forced, { type: 'schieben', seat: 1 })).toThrow('nicht an der Reihe');
    expect(() => run(game({}, {}, rules), { type: 'schieben', seat: 1 })).toThrow('nicht geschoben');
  });

  it('jedes Schieben verdoppelt; der geschobene Skat zählt für den letzten Stich', () => {
    const s = run(game({ skat: 'karo-7 karo-8' }, {}, rules), ...allPass, { type: 'pickup', seat: 0 });
    const pushed = run(s, { type: 'discard', seat: 0, cards: [cardId(s.hands[0]!.find((c) => c.rank === 'A')!), cardId(s.hands[0]!.find((c) => c.rank === '7' && c.suit !== 'karo')!)] });
    const done = run(pushed, { type: 'schieben', seat: 1 }, { type: 'schieben', seat: 2 });
    const tricks: GameState['tricks'] = [
      ...Array.from({ length: 4 }, () => ({ leader: 0 as const, plays: [], winner: 0 as const, eyes: 10 })),
      ...Array.from({ length: 3 }, () => ({ leader: 0 as const, plays: [], winner: 1 as const, eyes: 10 })),
      ...Array.from({ length: 3 }, () => ({ leader: 0 as const, plays: [], winner: 2 as const, eyes: 9 })),
    ];
    const r = scoreGame({ ...done, phase: 'finished', tricks });
    // Sitz 2 macht den letzten Stich und bekommt den geschobenen Skat (Ass = 11): 27 + 11 = 38.
    expect(r.eyes).toEqual([40, 30, 38]);
    expect(r.ramsch?.geschoben).toBe(1);
    expect(r.scores).toEqual([-80, 0, 0]);
  });
});
