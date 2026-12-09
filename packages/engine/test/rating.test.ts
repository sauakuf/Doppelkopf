import { describe, expect, it } from 'vitest';
import {
  type GameResult,
  type GameState,
  RATING_START,
  applyAction,
  botAction,
  createGame,
  createRng,
  createSession,
  dealHands,
  nextGame,
  rateGame,
  rateSession,
  ratingChange,
  ratingKey,
  recordGame,
  resolveTableSettings,
} from '../src/index.js';

const base = { partners: [120], points: 1, solo: false };

function result(parties: GameResult['parties'], winner: 're' | 'kontra', scores: GameResult['scores'], scoring: GameResult['scoring'] = 'normal'): GameResult {
  return { scoring, parties, winner, scores, eyes: { re: 0, kontra: 0 }, tricks: { re: 0, kontra: 0 }, items: [], reValue: 0 };
}

describe('Rangliste', () => {
  it('stärkere Gegner schlagen bringt mehr als schwächere', () => {
    const strong = ratingChange({ ...base, own: 120, opponents: [160, 150], won: true });
    const weak = ratingChange({ ...base, own: 120, opponents: [90, 80], won: true });
    expect(strong).toBeGreaterThan(weak);
    expect(weak).toBeGreaterThan(0);
  });

  it('wer selbst wenig Rangpunkte hat, bekommt für einen Sieg mehr', () => {
    const low = ratingChange({ ...base, own: 90, opponents: [120, 120], won: true });
    const high = ratingChange({ ...base, own: 170, opponents: [120, 120], won: true });
    expect(low).toBeGreaterThan(high);
  });

  it('gleich starke Gegner: Gewinn und Verlust gleich groß', () => {
    const w = ratingChange({ ...base, own: 120, opponents: [120, 120], won: true });
    const l = ratingChange({ ...base, own: 120, opponents: [120, 120], won: false });
    expect(w).toBeCloseTo(-l);
    expect(w).toBeGreaterThan(0);
  });

  it('wertet ein Spiel aus, Start 120, kein Spiel zählt nicht', () => {
    const keys = ['A', 'B', 'C', 'D'];
    const r = result(['re', 'kontra', 're', 'kontra'], 're', [2, -2, 2, -2]);
    const e = rateGame({}, keys, r);
    expect(e.map((x) => x.before)).toEqual([RATING_START, RATING_START, RATING_START, RATING_START]);
    expect(e[0]!.delta).toBeGreaterThan(0);
    expect(e[1]!.delta).toBeLessThan(0);
    expect(e[0]!.after).toBe(RATING_START + e[0]!.delta);
    expect(rateGame({}, keys, result(['re', 'kontra', 're', 'kontra'], 're', [0, 0, 0, 0], 'kein-spiel'))).toEqual([]);
  });

  it('Solo: der Solist spielt gegen den Durchschnitt der drei und zählt dreifach', () => {
    const e = rateGame({ S: 120, X: 150, Y: 150, Z: 150 }, ['S', 'X', 'Y', 'Z'], result(['re', 'kontra', 'kontra', 'kontra'], 're', [9, -3, -3, -3], 'solo'));
    const plain = rateGame({ S: 120, X: 150, Y: 120, Z: 150 }, ['S', 'X', 'Y', 'Z'], result(['re', 'kontra', 're', 'kontra'], 're', [1, -1, 1, -1]));
    expect(e[0]!.delta).toBeCloseTo(3 * plain[0]!.delta, 0);
    expect(e[1]!.delta).toBeLessThan(0);
    const even = rateGame({}, ['S', 'X', 'Y', 'Z'], result(['re', 'kontra', 'kontra', 'kontra'], 'kontra', [-9, 3, 3, 3], 'solo'));
    expect(even.reduce((a, x) => a + x.delta, 0)).toBeCloseTo(0);
  });

  it('Computer werden nach Stärke getrennt geführt', () => {
    expect(ratingKey({ name: 'till' })).toBe('till');
    expect(ratingKey({ name: 'Computer 1', computer: true, level: 'schwer' })).toBe('Computer 1 (schwer)');
  });

  it('eine ganze Runde der Reihe nach', () => {
    let session = createSession(['Du'], resolveTableSettings({ playerCount: 1, rounds: 1, rules: { pflichtsolo: false } }));
    let seed = 7;
    for (let next = nextGame(session); next; next = nextGame(session)) {
      const rng = createRng(seed);
      let g: GameState = createGame(next.config, dealHands(seed++, next.config.rules));
      while (g.phase !== 'finished') {
        const c = g.contract;
        const actor = g.phase === 'armut-geben' && c?.type === 'armut' ? c.poor : g.phase === 'armut-rueckgabe' && c?.type === 'armut' ? c.partner! : g.turn!;
        g = applyAction(g, botAction(g, actor, 'leicht', rng)!);
      }
      session = recordGame(session, g, next);
    }
    const { ratings, games } = rateSession({}, session, (i) => (i === 0 ? 'Du' : ratingKey(session.players[i]!)));
    expect(games).toHaveLength(session.games.length);
    expect(Object.keys(ratings)).toContain('Du');
    expect(Object.values(ratings).some((r) => r !== RATING_START)).toBe(true);
    // Keine Rangpunkte aus dem Nichts: die Summe bleibt (bis auf Rundung) bei 4 · 120.
    const sum = Object.values(ratings).reduce((a, b) => a + b, 0);
    expect(Math.abs(sum - 4 * RATING_START)).toBeLessThan(1);
  });
});
