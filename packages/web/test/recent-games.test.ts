import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type GameAction, type Seat, applyAction, cardId, createGame, createSession, dealHands, defaultConfig, recordGame, resolveTableSettings, simpleBotAction } from '@doppelkopf/engine';
import { KNEIPE_RULES } from '@doppelkopf/skat-engine';
import { skatRound } from '../src/games/saved/from-table';
import { newSkatTable, skatAct, skatBotMove, skatNextGame } from '../src/games/skat/skat-table';
import { GAMES_MAX, ROUNDS_MAX, type RecentRound, keepRecent as keep, loadRounds, wholeGames } from '../src/recent-games';
import type { SharedGame } from '../src/share';
import { partyIdOf } from '../src/year';

/** Runde `no` der Partie `party`. */
const keepRecent = (g: SharedGame, t: number, party = 'p', no = 1) => keep(g, { party, no }, t);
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
  it('fasst Runden zu ganzen Spielen zusammen, auch wenn dazwischen etwas anderes gespielt wurde', () => {
    keepRecent(game(1), 1, 'a', 1);
    keepRecent(game(2), 2, 'b', 1);
    keepRecent(game(3), 3, 'a', 2);
    expect(wholeGames(loadRounds()).map((g) => g.map((r) => r.t))).toEqual([[1, 3], [2]]);
  });

  it('ordnet Runden ohne Kennzeichen nach Mitspielern und Zeit zu', () => {
    const h = 3600_000;
    const r = (t: number, names: string[], party?: string): RecentRound => ({ t, game: { ...game(1), names }, party });
    // Neueste zuerst; die Sitze wechseln von Runde zu Runde.
    const rounds = [r(20 * h, ['Du', 'A', 'B', 'C'], 'p'), r(19 * h, ['C', 'Du', 'A', 'B']), r(18 * h, ['Du', 'X', 'Y', 'Z']), r(18 * h, ['Du', 'A', 'B', 'C']), r(2 * h, ['Du', 'A', 'B', 'C'])];
    expect(wholeGames(rounds).map((g) => g.length)).toEqual([3, 1, 1]);
  });

  it('lässt die ältesten Spiele ganz weg, wenn es zu viele Runden werden', () => {
    const per = 45;
    let seed = 0;
    for (let g = 0; g < 5; g++) for (let no = 1; no <= per; no++) keepRecent(game(++seed), seed, `p${g}`, no);
    const games = wholeGames(loadRounds());
    expect(games.map((g) => g.length)).toEqual([per, per, per, per]);
    expect(games.length * per).toBeLessThanOrEqual(ROUNDS_MAX);
    for (let g = 0; g < GAMES_MAX + 3; g++) keepRecent(game(++seed), seed, `q${g}`);
    expect(wholeGames(loadRounds())).toHaveLength(GAMES_MAX);
  });

  it('macht bei vollem Speicher Platz, statt das neueste Spiel zu verlieren', () => {
    for (let i = 1; i <= 10; i++) keepRecent(game(i), i, `p${i}`);
    const store = localStorage;
    const limit = store.getItem('doppelkopf.letzte.v1')!.length;
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.getItem(k), setItem: (k: string, v: string) => { if (v.length > limit) throw new Error('voll'); store.setItem(k, v); } });
    keepRecent(game(11), 11, 'neu');
    expect(loadRounds()[0]!.t).toBe(11);
  });

  it('kennt dieselbe Partie schon nach der ersten Runde, bei Doppelkopf und Skat', () => {
    const config = defaultConfig();
    let g = createGame(config, dealHands(1, config.rules));
    while (g.phase !== 'finished') g = applyAction(g, simpleBotAction(g, g.turn as Seat)!);
    const s = createSession(['Du'], resolveTableSettings({ playerCount: 1, rounds: 1, rules: config.rules }), { firstDealer: config.dealer });
    const first = partyIdOf(s, g);
    const later = recordGame(s, g, { config, seatPlayers: [0, 1, 2, 3] });
    expect(later.games).toHaveLength(1);
    expect(partyIdOf(later, createGame(config, dealHands(2, config.rules)))).toBe(first);

    const finish = (t: ReturnType<typeof newSkatTable>) => {
      while (t.game.phase !== 'finished') t = skatAct(t, skatBotMove(t)!);
      return t;
    };
    const bots = (t: ReturnType<typeof newSkatTable>) => ({ ...t, session: { ...t.session, players: t.session.players.map((p) => ({ ...p, computer: true })) } });
    const one = finish(bots(newSkatTable({ rules: KNEIPE_RULES, rounds: 2, levels: ['leicht', 'leicht'] }, 5)));
    const two = finish(skatNextGame(one));
    expect(skatRound(two)).toEqual({ party: skatRound(one).party, no: 2 });
  });

  it('zählt dasselbe Spiel nach dem Neuladen nicht doppelt', () => {
    keepRecent(game(1), 1);
    keepRecent(game(2), 2);
    keepRecent(game(1), 3);
    expect(loadRounds().map((r) => r.t)).toEqual([2, 1]);
  });

  it('übernimmt „Falsch bedient!“ nach dem Ende in dasselbe Spiel', () => {
    keepRecent(game(1), 1);
    const more = game(1, [play(0, 'a'), play(1, 'b'), { type: 'accuse', seat: 0, accused: 1, suit: 'karo' } as unknown as GameAction]);
    keepRecent(more, 2);
    expect(loadRounds()).toEqual([{ t: 1, party: 'p', no: 1, game: more }]);
  });

  it('gleiche Karten, anders gespielt oder auf anderem Platz, sind ein eigenes Spiel', () => {
    keepRecent(game(1), 1);
    keepRecent(game(1, [play(0, 'b'), play(1, 'a')]), 2);
    keepRecent(game(1, undefined, 1), 3);
    expect(loadRounds()).toHaveLength(3);
  });

  it('übergeht Kaputtes im Speicher', () => {
    localStorage.setItem('doppelkopf.letzte.v1', JSON.stringify([null, { t: 1 }, { t: 2, game: { v: 9, actions: [] } }]));
    expect(loadRounds()).toEqual([]);
    localStorage.setItem('doppelkopf.letzte.v1', '{');
    expect(loadRounds()).toEqual([]);
  });
});
