import { describe, expect, it } from 'vitest';
import {
  type SessionState,
  applyAction,
  createGame,
  createRng,
  createSession,
  dealHands,
  nextGame,
  quitVoteDue,
  quitVoteOutcome,
  randomBotAction,
  recordGame,
  resolveQuitVote,
  resolveTableSettings,
  setQuitRequest,
} from '../src/index.js';

const settings = (rules = {}) => resolveTableSettings({ playerCount: 4, rounds: 4, rules: { pflichtsolo: false, ...rules } });

/** Spielt `count` Gaben (Spiele ohne Schmeißen zählen) mit Zufallsspielern. */
function playDeals(s: SessionState, count: number, seed = 1): SessionState {
  const target = s.dealsDone + count;
  while (s.dealsDone < target) {
    const next = nextGame(s)!;
    const rng = createRng(seed);
    let g = createGame(next.config, dealHands(seed++, next.config.rules));
    while (g.phase !== 'finished') g = applyAction(g, randomBotAction(g, rng, { reservationRate: 0 })!);
    s = recordGame(s, g, next);
  }
  return s;
}

describe('Vorzeitig aufhören', () => {
  it('Abstimmung erst, wenn jemand aufhören möchte; Wunsch lässt sich zurücknehmen', () => {
    let s = createSession(['A', 'B', 'C', 'D'], settings());
    expect(quitVoteDue(s)).toBe(false);
    s = setQuitRequest(s, 2, true);
    expect(quitVoteDue(s)).toBe(true);
    s = setQuitRequest(s, 2, false);
    expect(quitVoteDue(s)).toBe(false);
  });

  it('Mehrheit entscheidet, Gleichstand heißt volle Runden', () => {
    expect(quitVoteOutcome(['sofort', 'sofort', 'sofort', 'volle-runden'])).toBe('sofort');
    expect(quitVoteOutcome(['sofort', 'sofort', 'volle-runden', 'volle-runden'])).toBe('volle-runden');
    expect(quitVoteOutcome(['volle-runden'])).toBe('volle-runden');
  });

  it('„sofort“ beendet die Runde vor dem nächsten Geben', () => {
    let s = playDeals(createSession(['A', 'B', 'C', 'D'], settings()), 5);
    s = resolveQuitVote(setQuitRequest(s, 0, true), ['sofort', 'sofort', 'sofort', 'sofort']);
    expect(s.finished).toBe(true);
    expect(s.endedEarly).toBe(true);
    expect(nextGame(s)).toBeNull();
    expect(s.totals.reduce((a, b) => a + b, 0)).toBeCloseTo(0);
  });

  it('„volle Runden“ spielt, bis jeder gleich oft gegeben hat', () => {
    let s = playDeals(createSession(['A', 'B', 'C', 'D'], settings()), 5);
    s = resolveQuitVote(setQuitRequest(s, 1, true), ['volle-runden', 'volle-runden', 'sofort', 'sofort']);
    expect(s.finished).toBe(false);
    expect(s.endAfterDeals).toBe(8);
    expect(s.quitRequested).toEqual([false, false, false, false]);
    expect(quitVoteDue(s)).toBe(false);
    s = playDeals(s, 3, 50);
    expect(s.dealsDone).toBe(8);
    expect(s.finished).toBe(true);
  });

  it('nach einer vollen Runde endet „volle Runden“ sofort', () => {
    let s = playDeals(createSession(['A', 'B', 'C', 'D'], settings()), 4);
    s = resolveQuitVote(setQuitRequest(s, 3, true), ['volle-runden']);
    expect(s.finished).toBe(true);
  });

  it('Strafpunkte für fehlende Pflichtsoli zählen nur die angefangenen Runden', () => {
    let s = playDeals(createSession(['A', 'B', 'C', 'D'], settings({ pflichtsolo: true })), 5, 3);
    const owing = s.owesPflichtsolo.filter(Boolean).length;
    s = resolveQuitVote(setQuitRequest(s, 0, true), ['sofort']);
    const missing = s.penalties.filter((p) => p.reason === 'pflichtsolo-fehlt');
    expect(missing).toHaveLength(owing);
    for (const p of missing) expect(p.points).toBe(-2); // 5 Gaben = 2 angefangene Runden
  });
});
