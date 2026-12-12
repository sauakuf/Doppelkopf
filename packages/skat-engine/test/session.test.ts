import { describe, expect, it } from 'vitest';
import {
  type GameAction,
  type SessionState,
  ISKO_RULES,
  KNEIPE_RULES,
  applyActions,
  createGame,
  createSession,
  dealCards,
  nextGame,
  recordGame,
  totalDeals,
} from '../src/index.js';
import { decl } from './helpers.js';

const eingepasst: GameAction[] = [
  { type: 'pass', seat: 1 },
  { type: 'pass', seat: 2 },
  { type: 'pass', seat: 0 },
];

/** Spielt ein Spiel, bei dem alle passen (eingepasst bzw. Ramsch mit erster erlaubter Karte). */
function playPassGame(s: SessionState, seed: number): SessionState {
  const next = nextGame(s)!;
  const { hands, skat } = dealCards(seed);
  let g = createGame(next.config, hands, skat);
  if (!next.config.forceRamsch) g = applyActions(g, eingepasst);
  while (g.phase === 'playing') {
    const seat = g.turn!;
    const card = g.hands[seat]!.find((c) => {
      try {
        applyActions(g, [{ type: 'play', seat, card: `${c.suit}-${c.rank}` }]);
        return true;
      } catch {
        return false;
      }
    })!;
    g = applyActions(g, [{ type: 'play', seat, card: `${card.suit}-${card.rank}` }]);
  }
  return recordGame(s, g, next);
}

describe('Spielrunde', () => {
  it('3 Spieler: Geber wechselt, Geber sitzt in Hinterhand', () => {
    let s = createSession(['A', 'B', 'C'], { playerCount: 3, rounds: 1, rules: ISKO_RULES });
    expect(totalDeals(s)).toBe(3);
    expect(nextGame(s)!.seatPlayers).toEqual([1, 2, 0]);
    s = playPassGame(s, 1);
    expect(nextGame(s)!.seatPlayers).toEqual([2, 0, 1]);
    s = playPassGame(s, 2);
    s = playPassGame(s, 3);
    expect(s.finished).toBe(true);
    expect(nextGame(s)).toBeNull();
    expect(s.games).toHaveLength(3);
  });

  it('4 Spieler: der Geber setzt aus, Prämie 30', () => {
    const s = createSession(['A', 'B', 'C', 'D'], { playerCount: 4, rounds: 1, rules: ISKO_RULES });
    const next = nextGame(s)!;
    expect(next.seatPlayers).toEqual([1, 2, 3]);
    expect(next.config.tableSize).toBe(4);
  });

  it('weniger als 3 Menschen: Computer füllen auf', () => {
    const s = createSession(['A'], { playerCount: 1, rounds: 1, rules: ISKO_RULES });
    expect(s.players.map((p) => p.computer)).toEqual([false, true, true]);
    expect(() => createSession(['A', 'B'], { playerCount: 3, rounds: 1, rules: ISKO_RULES })).toThrow();
  });

  it('übernimmt Punkte je Tischspieler', () => {
    const s = createSession(['A', 'B', 'C'], { playerCount: 3, rounds: 1, rules: ISKO_RULES });
    const next = nextGame(s)!;
    const { hands, skat } = dealCards(7);
    let g = applyActions(createGame(next.config, hands, skat), [
      { type: 'bid', seat: 1, value: 18 },
      { type: 'pass', seat: 0 },
      { type: 'pass', seat: 2 },
      { type: 'declare', seat: 1, declaration: decl('null', { hand: true }) },
    ]);
    // Alle spielen die erste erlaubte Karte.
    while (g.phase === 'playing') {
      const seat = g.turn!;
      const legal = g.hands[seat]!.filter((c) => {
        try {
          applyActions(g, [{ type: 'play', seat, card: `${c.suit}-${c.rank}` }]);
          return true;
        } catch {
          return false;
        }
      });
      g = applyActions(g, [{ type: 'play', seat, card: `${legal[0]!.suit}-${legal[0]!.rank}` }]);
    }
    const after = recordGame(s, g, next);
    expect(after.totals[2]).toBe(g.result!.scores[1]);
    expect(after.totals[1]).toBe(g.result!.scores[0]);
    expect(() => recordGame(s, createGame(next.config, hands, skat), next)).toThrow('nicht beendet');
  });
});

describe('Bock- und Ramschrunden', () => {
  const withBock = (over = {}) => ({ ...KNEIPE_RULES, ramsch: false, bockTriggers: { ...KNEIPE_RULES.bockTriggers }, ...over });

  it('nacheinander: eine Bockrunde je Ereignis, Faktor 2', () => {
    let s = createSession(['A', 'B', 'C'], { playerCount: 3, rounds: 4, rules: withBock() });
    s = { ...s, bockRounds: [3, 3] };
    expect(nextGame(s)!.config.bockFactor).toBe(2);
    s = playPassGame(s, 1);
    expect(s.bockRounds).toEqual([2, 3]);
    s = playPassGame(s, 2);
    s = playPassGame(s, 3);
    expect(s.bockRounds).toEqual([3]);
  });

  it('gleichzeitig: Faktor 2 je laufender Bockrunde', () => {
    let s = createSession(['A', 'B', 'C'], { playerCount: 3, rounds: 4, rules: withBock({ bockStacking: 'gleichzeitig' }) });
    s = { ...s, bockRounds: [3, 1] };
    expect(nextGame(s)!.config.bockFactor).toBe(4);
    s = playPassGame(s, 1);
    expect(s.bockRounds).toEqual([2]);
    expect(nextGame(s)!.config.bockFactor).toBe(2);
  });

  it('Ramschrunde nach einer Bockrunde', () => {
    let s = createSession(['A', 'B', 'C'], { playerCount: 3, rounds: 4, rules: { ...KNEIPE_RULES, ramschAfterBock: true } });
    s = { ...s, bockRounds: [1] };
    s = playPassGame(s, 5); // Ramsch, weil alle passen
    expect(s.bockRounds).toEqual([]);
    expect(s.ramschDeals).toBe(3);
    const next = nextGame(s)!;
    expect(next.config.forceRamsch).toBe(true);
    expect(next.config.bockFactor).toBe(1);
    s = playPassGame(s, 6);
    expect(s.ramschDeals).toBe(2);
  });

  it('Ereignisse lösen neue Bockrunden aus', () => {
    let s = createSession(['A', 'B', 'C'], { playerCount: 3, rounds: 2, rules: withBock() });
    const next = nextGame(s)!;
    const { hands, skat } = dealCards(3);
    let g = createGame(next.config, hands, skat);
    g = applyActions(g, [{ type: 'bid', seat: 1, value: 18 }, { type: 'pass', seat: 0 }, { type: 'pass', seat: 2 }]);
    g = applyActions(g, [{ type: 'declare', seat: 1, declaration: decl('grand', { hand: true }) }]);
    g = { ...g, phase: 'finished', result: { ...(g.result ?? ({} as never)), scores: [0, 0, 0], bockEvents: ['grand-hand', 'sechzig'] } as never };
    s = recordGame(s, g, next);
    expect(s.bockRounds).toEqual([3, 3]);
  });
});
