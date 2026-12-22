import { describe, expect, it } from 'vitest';
import { type Contract, type GameState, applyAction, countLaufende, createSession, extendSession, gameValue, legalPlays, recordGame, scoreGame, totalDeals } from '../src/index.js';
import { cardId } from '@doppelkopf/skat-engine';
import { HANDS, cards, start } from './helpers.js';

/** Beendetes Spiel mit vorgegebenen Augen und Stichen je Sitz. */
function done(contract: Contract, tricks: [seat: number, eyes: number][], kontra = 0, hands = HANDS): GameState {
  const g = start(contract, hands);
  return { ...g, tricks: tricks.map(([winner, eyes]) => ({ leader: 0, plays: [], winner, eyes })), kontra: g.kontra.concat(Array.from({ length: kontra }, (_, i) => ({ seat: i, level: i ? 're' : 'kontra' }) as const)) };
}
const none = { schneider: false, schwarz: false, laufende: 0, sie: false };

describe('Abrechnung', () => {
  it('Tarife: Rufspiel 10, Solo 50, je 10 für Schneider, Schwarz und Laufende', () => {
    expect(gameValue({ type: 'ruf', suit: 'pik' }, 50, none)).toBe(10);
    expect(gameValue({ type: 'ruf', suit: 'pik' }, 50, { ...none, schneider: true, schwarz: true, laufende: 3 })).toBe(60);
    expect(gameValue({ type: 'wenz' }, 50, { ...none, schneider: true })).toBe(60);
    expect(gameValue({ type: 'solo', suit: 'pik', tout: true }, 50, { ...none, schneider: true, schwarz: true, laufende: 4 })).toBe(180);
    expect(gameValue({ type: 'solo', suit: 'pik' }, 50, { ...none, laufende: 8, sie: true })).toBe(200);
  });
  it('Rufspiel: beide Partner bekommen oder zahlen einfach, 60 Augen reichen nicht', () => {
    const ruf: Contract = { type: 'ruf', suit: 'pik' };
    expect(scoreGame(done(ruf, [[0, 40], [1, 21], [2, 59]]))).toMatchObject({ won: true, partner: 1, partyEyes: 61, value: 10, scores: [10, 10, -10, -10] });
    expect(scoreGame(done(ruf, [[0, 40], [1, 20], [2, 60]]))).toMatchObject({ won: false, scores: [-10, -10, 10, 10] });
  });
  it('Schneider: Gegner ab 30 frei, Spieler erst ab 31', () => {
    const wenz: Contract = { type: 'wenz' };
    const of = (e: number) => scoreGame(done(wenz, [[0, e], [2, 120 - e]]));
    expect([of(90).schneider, of(91).schneider, of(31).schneider, of(30).schneider]).toEqual([false, true, false, true]);
    expect(of(70)).toMatchObject({ value: 50, scores: [150, -50, -50, -50] });
  });
  it('Kontra und Re verdoppeln, Tout braucht alle Stiche', () => {
    expect(scoreGame(done({ type: 'wenz' }, [[0, 70], [2, 50]], 2))).toMatchObject({ kontraFactor: 4, value: 200 });
    expect(scoreGame(done({ type: 'wenz', tout: true }, [...Array(7).fill([0, 17]), [2, 1]] as never))).toMatchObject({ won: false, value: 100, scores: [-300, 100, 100, 100] });
  });
  it('Laufende mit oder ohne, ab drei, im Wenz ab zwei', () => {
    const h = [cards('kD pD hD hA'), cards('cD kB'), cards('pB hB'), cards('cB')];
    expect(countLaufende(h, [0], { type: 'solo', suit: 'herz' })).toBe(3);
    expect(countLaufende(h, [0, 1], { type: 'ruf', suit: 'pik' })).toBe(5);
    expect(countLaufende(h, [2], { type: 'solo', suit: 'herz' })).toBe(5);
    expect(countLaufende(h, [1], { type: 'wenz' })).toBe(0);
    expect(countLaufende(h, [3], { type: 'wenz' })).toBe(3);
  });
  it('Sie: alle Ober und Unter im Solo zählen vierfach', () => {
    const hands = ['kD pD hD cD kB pB hB cB', 'kA k10 kK k9 k8 k7 pA p10', 'pK p9 p8 p7 hA h10 hK h9', 'h8 h7 cA c10 cK c9 c8 c7'];
    expect(scoreGame(done({ type: 'solo', suit: 'herz' }, Array(8).fill([0, 15]) as never, 0, hands))).toMatchObject({ sie: true, value: 200 });
  });
  it('Ramsch: die meisten Augen verlieren, Jungfrau verdoppelt, Durchmarsch gewinnt', () => {
    const ramsch = (tr: [number, number][]) => scoreGame({ ...start(null, HANDS, { allPass: 'ramsch' }), tricks: tr.map(([winner, eyes]) => ({ leader: 0, plays: [], winner, eyes })) });
    expect(ramsch([[0, 50], [1, 40], [2, 20], [3, 10]]).scores).toEqual([-30, 10, 10, 10]);
    expect(ramsch([[0, 60], [1, 40], [2, 20]])).toMatchObject({ value: 20, scores: [-60, 20, 20, 20], ramsch: { loser: 0, jungfrau: [3] } });
    expect(ramsch([[0, 45], [1, 45], [1, 0], [2, 20], [3, 10]]).ramsch!.loser).toBe(1);
    expect(ramsch(Array(8).fill([2, 15]) as never).scores).toEqual([-40, -40, 120, -40]);
  });
});

it('Spielrunde: Stand, Geberwechsel, Ende und Weiterspielen', () => {
  let s = createSession(['Till'], start(null).config.rules, 1, 3);
  expect(s.players.map((p) => p.computer)).toEqual([false, true, true, true]);
  let g = start({ type: 'ruf', suit: 'pik' });
  while (g.phase !== 'finished') g = applyAction(g, { type: 'play', seat: g.turn!, card: cardId(legalPlays(g)[0]!) });
  for (let i = 0; i < totalDeals(s); i++) s = recordGame(s, g);
  expect(s).toMatchObject({ finished: true, dealer: 3 });
  expect(s.totals).toEqual(g.result!.scores.map((x) => x * 4));
  expect(s.totals.reduce((a, b) => a + b)).toBe(0);
  expect(extendSession(s, 2)).toMatchObject({ finished: false, rounds: 3 });
});
