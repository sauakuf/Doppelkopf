import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type GameAction, cardId, createGame, dealHands, defaultConfig } from '@doppelkopf/engine';
import { RECENT_MAX, keepRecent, loadRecent } from '../src/recent-games';
import type { SharedGame } from '../src/share';

const play = (seat: number, card: string) => ({ type: 'play', seat, card }) as GameAction;
function game(seed: number, actions: GameAction[] = [play(0, 'a'), play(1, 'b')], human: 0 | 1 = 0): SharedGame {
  const config = defaultConfig();
  return { v: 1, config, hands: createGame(config, dealHands(seed, config.rules)).initialHands.map((h) => h.map(cardId)), actions, names: ['Till', 'A', 'B', 'C'], levels: [null, 'mittel', 'mittel', 'mittel'], human };
}

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) });
});

describe('Letzte Spiele', () => {
  it('hält Spiele fest, die neuesten zuerst und höchstens so viele wie vorgesehen', () => {
    for (let i = 1; i <= RECENT_MAX + 2; i++) keepRecent(game(i), i);
    const all = loadRecent();
    expect(all).toHaveLength(RECENT_MAX);
    expect(all[0]!.t).toBe(RECENT_MAX + 2);
    expect(all.at(-1)!.t).toBe(3);
  });

  it('zählt dasselbe Spiel nach dem Neuladen nicht doppelt', () => {
    keepRecent(game(1), 1);
    keepRecent(game(2), 2);
    keepRecent(game(1), 3);
    expect(loadRecent().map((r) => r.t)).toEqual([2, 1]);
  });

  it('übernimmt „Falsch bedient!“ nach dem Ende in dasselbe Spiel', () => {
    keepRecent(game(1), 1);
    const more = game(1, [play(0, 'a'), play(1, 'b'), { type: 'accuse', seat: 0, accused: 1, suit: 'karo' } as unknown as GameAction]);
    keepRecent(more, 2);
    expect(loadRecent()).toEqual([{ t: 1, game: more }]);
  });

  it('gleiche Karten, anders gespielt oder auf anderem Platz, sind ein eigenes Spiel', () => {
    keepRecent(game(1), 1);
    keepRecent(game(1, [play(0, 'b'), play(1, 'a')]), 2);
    keepRecent(game(1, undefined, 1), 3);
    expect(loadRecent()).toHaveLength(3);
  });

  it('übergeht Kaputtes im Speicher', () => {
    localStorage.setItem('doppelkopf.letzte.v1', JSON.stringify([null, { t: 1 }, { t: 2, game: { v: 9, actions: [] } }]));
    expect(loadRecent()).toEqual([]);
    localStorage.setItem('doppelkopf.letzte.v1', '{');
    expect(loadRecent()).toEqual([]);
  });
});
