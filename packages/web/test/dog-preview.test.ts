import { describe, expect, it } from 'vitest';
import { type DogState, HOME as H, createGame, hopsFor } from '../src/games/dog/engine';
import { hitHint, previewOf } from '../src/games/dog/preview';
import { dogTip } from '../src/games/dog/text';

const base = createGame(['Du', 'Ingrid', 'Werner', 'Gisela'].map((name) => ({ name, computer: name !== 'Du', level: 'mittel' as const })), { teams: true }, 1);
const table = (pawns: number[][], hand: string[] = []): DogState => ({ ...base, phase: 'play', turn: 0, pawns, hands: [hand, ['?'], ['?'], ['?']] });
const none = [H, H, H, H];

describe('Dog: Zugvorschau', () => {
  it('zeigt für jede Figur, wo sie landet und wen sie heimschickt', () => {
    const s = table([[5, 20, H, H], [13, H, H, H], none, none]);
    const p = previewOf(s.pawns, hopsFor(s, 0, '8'), '8', false);
    expect(p.spots.map((h) => [h.pawn, h.from, h.to])).toEqual([[0, 5, 13], [1, 20, 28]]);
    expect(p.hits).toEqual([{ seat: 1, pawn: 0 }]);
    expect(hitHint(s, p, 0, 2)).toBe(' Treffer möglich: Ingrid.');
    expect(hitHint(s, p, 0, 1)).toBe(' Treffer: Ingrid.');
  });

  it('zieht den kürzeren Weg nicht doppelt und warnt vor eigenen Figuren', () => {
    const s = table([[5, 16 + 5, H, H], none, none, none]);
    const own = hopsFor(s, 0, 'A').filter((h) => h.pawn === 0 && h.by > 0);
    const p = previewOf(s.pawns, own, 'A', true);
    expect(p.paths.map((h) => h.by)).toEqual([11]);
    expect(p.spots).toEqual([]);
    const back = previewOf(s.pawns, hopsFor(s, 0, '4').filter((h) => h.pawn === 1), '4', true);
    expect(back.paths.map((h) => h.by)).toEqual([4, -4]);
    const hit = table([[5, 13, H, H], none, none, none]);
    expect(hitHint(hit, previewOf(hit.pawns, hopsFor(hit, 0, '8').slice(0, 1), '8', true), 0, 1)).toBe(' Treffer: eine eigene Figur.');
  });

  it('nennt bei der 7 auch Überholte und lässt die vielen Landefelder weg', () => {
    const s = table([[5, H, H, H], [8, H, H, H], none, [12, H, H, H]]);
    const p = previewOf(s.pawns, hopsFor(s, 0, '7'), '7', false);
    expect(p.spots).toEqual([]);
    expect(p.paths).toHaveLength(1);
    expect(p.hits.map((r) => r.seat).sort()).toEqual([1, 3]);
  });

  it('auch der Tipp sagt, wen der Zug heimschickt', () => {
    expect(dogTip(table([[5, H, H, H], [13, H, H, H], none, none], ['herz-8']), 0)!.text).toBe('mit der 8 ziehen: 8 vor, das schickt Ingrid heim');
  });
});
