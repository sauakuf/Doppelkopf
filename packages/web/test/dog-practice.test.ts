import { describe, expect, it } from 'vitest';
import { legalActions, trackLength } from '../src/games/dog/engine';
import { type Lesson, LESSONS, lessonState, startLesson, tryLesson } from '../src/games/dog/practice';

const L = trackLength(4);
const outcomes = (l: Lesson) => {
  const at = startLesson(l);
  return legalActions(at.s, 0).map((a) => ({ a, ...tryLesson(l, at, a) }));
};
const lesson = (title: string) => LESSONS.find((l) => l.title === title)!;

describe('Tutorial Dog', () => {
  it.each(LESSONS.map((l) => [l.title, l] as const))('%s: lösbar, und zwar mit den hervorgehobenen Karten', (_, l) => {
    const all = outcomes(l);
    const right = all.filter((x) => x.result === 'right');
    expect(right.length).toBeGreaterThan(0);
    expect([...new Set(right.flatMap((x) => ('card' in x.a ? [x.a.card] : [])))].sort()).toEqual([...l.cards].sort());
    // Nach dem Zug bin ich nicht gleich wieder dran, und es wird nicht neu gegeben.
    for (const { s } of all) expect(s.phase === 'finished' || (s.phase === 'play' && s.turn !== 0 && s.round === 1)).toBe(true);
  });

  it('jede Stellung ist möglich: kein Feld doppelt, keine Karte doppelt auf der Hand', () => {
    for (const l of LESSONS) {
      const s = lessonState(l);
      const track = s.pawns.flat().filter((p) => p >= 0 && p < L);
      expect(new Set(track).size).toBe(track.length);
      for (const ps of s.pawns) expect(new Set(ps.filter((p) => p >= L)).size).toBe(ps.filter((p) => p >= L).length);
      expect(new Set(l.hand).size).toBe(l.hand.length);
    }
  });

  it('ein anderer erlaubter Zug löst die Aufgabe nicht, und danach geht kein zweiter', () => {
    const l = lesson('Laufen und schlagen');
    const wrong = outcomes(l).find((x) => x.result === 'wrong')!;
    expect(tryLesson(l, wrong, wrong.a)).toBe(wrong);
  });

  it('die Texte stimmen mit dem Brett überein', () => {
    const boards = (title: string) => outcomes(lesson(title)).filter((x) => x.result === 'right').map((x) => x.s.pawns);
    // Die 8 wäre im Ziel zu viel: Sie läuft nur vorbei.
    expect(outcomes(lesson('Ins Ziel')).filter((x) => 'card' in x.a && x.a.card === 'kreuz-8').every((x) => x.result === 'wrong')).toBe(true);
    // Mit der 7: genau die beschriebene Aufteilung gehört dazu.
    expect(boards('Die 7 aufteilen').some((p) => p[0]![0] === L + 1 && p[0]![1] === 10)).toBe(true);
    // Joker als 3 oder 4.
    expect(outcomes(lesson('Der Joker')).flatMap((x) => (x.result === 'right' && x.a.type === 'play' ? [x.a.rank] : [])).sort()).toEqual(['3', '4']);
    // Giselas Figur auf ihrem Start lässt sich nicht tauschen.
    expect(outcomes(lesson('Mit dem Buben tauschen')).every((x) => x.s.pawns[3]![0] === 48)).toBe(true);
    expect(outcomes(lesson('Für den Partner ziehen')).find((x) => x.result === 'right')!.s.winners).toEqual([0, 2]);
    // Von Werner kommt die Karo 4.
    expect(outcomes(lesson('Karte weitergeben'))[0]!.s.hands[0]).toContain('karo-4');
  });
});
