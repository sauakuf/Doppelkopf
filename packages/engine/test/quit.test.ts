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

  /** Spielt ein Spiel; mit `solo` meldet dieser Teilnehmer (nicht der Geber) sein Pflichtsolo an. */
  function playOne(s: SessionState, seed: number, solo?: number): SessionState {
    const next = nextGame(s)!;
    const rng = createRng(seed);
    let g = createGame(next.config, dealHands(seed, next.config.rules));
    while (g.phase === 'reservations') {
      const mine = next.seatPlayers[g.turn!] === solo;
      g = applyAction(g, { type: 'declare', seat: g.turn!, reservation: mine ? { type: 'solo', kind: 'buben' } : { type: 'gesund' } });
    }
    while (g.phase !== 'finished') g = applyAction(g, randomBotAction(g, rng, { reservationRate: 0 })!);
    return recordGame(s, g, next);
  }

  // Gemeldeter Fall vom 21.12.2026: 12 Spiele, Pflichtsoli in Spiel 5, 10 und 11, ein Lustsolo in Spiel 12.
  const SOLI: Record<number, number> = { 5: 0, 10: 2, 11: 1, 12: 2 };
  const reported = (rules = {}) => {
    let s = createSession(['Ich', 'Meister', 'Gollum', 'obernudel'], settings({ pflichtsolo: true, ...rules }), { firstDealer: 3 });
    const dealers: number[] = [];
    for (let game = 1; game <= 12; game++) {
      dealers.push(s.dealer);
      s = playOne(s, game, SOLI[game]);
      expect(s.dealsDone).toBe(game); // jedes Spiel zählt, auch das Pflichtsolo
    }
    expect(s.owesPflichtsolo).toEqual([false, false, false, true]);
    return { s, dealers };
  };

  it('Pflichtsoli zählen als Spiel: nach 12 Spielen hat jeder dreimal gegeben, „volle Runden“ endet sofort', () => {
    const { s, dealers } = reported();
    expect(dealers).toEqual([3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2]);
    const end = resolveQuitVote(setQuitRequest(s, 0, true), ['volle-runden']);
    expect(end.finished).toBe(true);
    expect(end.games).toHaveLength(12);
  });

  it('mit Vorführung (Turnierregeln) zählt das Pflichtsolo auch, danach gibt aber derselbe noch einmal', () => {
    const { dealers } = reported({ pflichtsoloMode: 'vorfuehrung' });
    expect(dealers).toEqual([3, 0, 1, 2, 3, 3, 0, 1, 2, 3, 3, 3]);
  });

  it('Pflichtsolo-Ausgleich ergibt glatte Endstände (keine Gleitkommareste wie 3.0000000000000004)', () => {
    // Wie im gemeldeten Fall: nach 3 Spielen sofort beendet, alle vier schulden ihr Pflichtsolo.
    // Jeder bekommt -1 und dreimal +1/3 – das ergibt in Gleitkomma nicht genau 0.
    let s = playDeals(createSession(['A', 'B', 'C', 'D'], settings({ pflichtsolo: true })), 3, 1);
    s = { ...s, owesPflichtsolo: [true, true, true, true], totals: [3, 3, -3, -3] };
    s = resolveQuitVote(setQuitRequest(s, 0, true), ['sofort']);
    expect(s.finished).toBe(true);
    expect(s.totals).toEqual([3, 3, -3, -3]);
  });
});
