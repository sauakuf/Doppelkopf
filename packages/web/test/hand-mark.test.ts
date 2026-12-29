import { describe, expect, it } from 'vitest';
import { type GameState, type Seat, applyAction, cardId, simpleBotAction } from '@doppelkopf/engine';
import { markKey, markedGame } from '../src/hand-mark';
import { handId } from '../src/saved-hands';
import { sharedFromTable } from '../src/share';
import { type Table, actorOf, advance, newTable } from '../src/table-logic';

const finish = (g0: GameState): GameState => {
  let g = g0;
  while (g.phase !== 'finished') g = applyAction(g, simpleBotAction(g, actorOf(g) as Seat)!);
  return g;
};
/** Erster Tisch, dessen Spiel wirklich gespielt wird, vor und nach dem Spiel. */
const sample = (): [Table, Table] => {
  for (let seed = 1; seed < 50; seed++) {
    const start = newTable('Du', 4, seed);
    const end = { ...start, game: finish(start.game) };
    if (end.game.result!.scoring !== 'kein-spiel') return [start, end];
  }
  throw new Error('Kein gespieltes Spiel gefunden');
};

describe('Lesezeichen: Blatt vormerken', () => {
  it('liefert das Spiel erst, wenn es zu Ende ist, mit allen Karten', async () => {
    const [start, end] = sample();
    const mark = markKey(start)!;
    expect(markedGame(start, mark)).toBeNull();
    expect(markKey(end)).toBe(mark);
    const game = markedGame(end, mark)!;
    expect(game.hands.flat()).toHaveLength(48);
    expect(await handId(game)).toBe(await handId(sharedFromTable(end)));
  });

  it('findet es auch noch, wenn schon das nächste Spiel gegeben ist, aber nicht länger', async () => {
    const [start, end] = sample();
    const mark = markKey(start)!;
    const next = advance(end, 5);
    expect(next.session.games).toHaveLength(1);
    expect(markKey(next)).not.toBe(mark);
    const game = markedGame(next, mark)!;
    expect(game.hands).toEqual(end.game.initialHands.map((h) => h.map(cardId)));
    expect(game.human).toBe(end.human);
    expect(await handId(game)).toBe(await handId(sharedFromTable(end)));
    expect(markedGame(advance({ ...next, game: finish(next.game) }, 6), mark)).toBeNull();
  });

  it('lässt fremde und geschmissene Spiele aus', () => {
    const [start, end] = sample();
    expect(markedGame(end, '0|andere Karten')).toBeNull();
    const thrown = { ...end, game: { ...end.game, result: { ...end.game.result!, scoring: 'kein-spiel' as const } } };
    expect(markedGame(thrown, markKey(start)!)).toBeNull();
  });
});
