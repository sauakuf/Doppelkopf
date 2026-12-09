import { describe, expect, it } from 'vitest';
import {
  migrateComputerKeys,
  type GameState,
  RATING_START,
  applyAction,
  botAction,
  createGame,
  createRng,
  createSession,
  dealHands,
  dealsPlayed,
  nextGame,
  rateSession,
  rateTable,
  ratingChange,
  ratingKey,
  recordGame,
  resolveTableSettings,
} from '../src/index.js';

const others = (ratings: number[], points: number[]) => ratings.map((rating, i) => ({ rating, points: points[i]! }));

describe('Rangliste (je ganzem Spiel)', () => {
  it('stärkere Gegner schlagen bringt mehr als schwächere', () => {
    const strong = ratingChange({ own: 120, points: 10, others: others([160, 150, 140], [0, -5, -5]), deals: 16 });
    const weak = ratingChange({ own: 120, points: 10, others: others([90, 80, 100], [0, -5, -5]), deals: 16 });
    expect(strong).toBeGreaterThan(weak);
    expect(weak).toBeGreaterThan(0);
  });

  it('wer selbst wenig Rangpunkte hat, bekommt für einen Sieg mehr', () => {
    const o = others([120, 120, 120], [0, -5, -5]);
    expect(ratingChange({ own: 90, points: 10, others: o, deals: 16 })).toBeGreaterThan(ratingChange({ own: 170, points: 10, others: o, deals: 16 }));
  });

  it('gleich starker Vierertisch: Erster und Letzter gleich weit von 0, Summe bleibt', () => {
    const e = rateTable({}, ['A', 'B', 'C', 'D'], [12, 4, -4, -12], 16);
    expect(e[0]!.delta).toBeGreaterThan(0);
    expect(e[0]!.delta).toBeCloseTo(-e[3]!.delta);
    expect(e[1]!.delta).toBeGreaterThan(0);
    expect(e.reduce((a, x) => a + x.delta, 0)).toBeCloseTo(0);
    expect(e[0]!.before).toBe(RATING_START);
  });

  it('die Zahl der Runden ändert nichts an der Größe der Änderung', () => {
    const a = rateTable({}, ['A', 'B', 'C', 'D'], [12, 4, -4, -12], 12);
    const b = rateTable({}, ['A', 'B', 'C', 'D'], [12, 4, -4, -12], 24);
    expect(a.map((x) => x.delta)).toEqual(b.map((x) => x.delta));
    expect(rateTable({}, ['A', 'B', 'C', 'D'], [0, 0, 0, 0], 0)).toEqual([]);
  });

  it('auch mit fünf Spielern am Tisch', () => {
    const e = rateTable({}, ['A', 'B', 'C', 'D', 'E'], [9, 3, 0, -3, -9], 20);
    expect(e).toHaveLength(5);
    expect(e[2]!.delta).toBeCloseTo(0);
  });

  it('Computer werden nach Stärke getrennt geführt', () => {
    expect(ratingKey({ name: 'till' })).toBe('till');
    expect(ratingKey({ name: 'Wildes Wiesel', computer: true, level: 'schwer' })).toBe('Computer (schwer)');
    expect(ratingKey({ name: 'Kesse Krähe', computer: true })).toBe('Computer (mittel)');
  });

  it('gleiche Schlüssel zählen als ein Teilnehmer mit dem Mittelwert', () => {
    const e = rateTable({}, ['Du', 'Computer (mittel)', 'Computer (mittel)', 'Computer (mittel)'], [30, -10, -10, -10], 8);
    expect(e.map((x) => x.key)).toEqual(['Du', 'Computer (mittel)']);
    expect(e[0]!.delta).toBeGreaterThan(0);
    expect(e[1]!.delta).toBeCloseTo(-e[0]!.delta);
  });

  it('alte Computer-Schlüssel werden übernommen', () => {
    expect(migrateComputerKeys({ Du: 1, 'Computer 2 (schwer)': 5, 'Computer 1 (schwer)': 7, 'Computer 1 (leicht)': 3, 'Computer (leicht)': 9 })).toEqual({ Du: 1, 'Computer (schwer)': 7, 'Computer (leicht)': 9 });
  });

  it('eine Spielrunde zählt erst, wenn sie beendet ist, und dann genau einmal', () => {
    let session = createSession(['Du'], resolveTableSettings({ playerCount: 1, rounds: 1, rules: { pflichtsolo: false } }));
    let seed = 7;
    for (let next = nextGame(session); next; next = nextGame(session)) {
      expect(rateSession({}, session).entries).toEqual([]);
      const rng = createRng(seed);
      let g: GameState = createGame(next.config, dealHands(seed++, next.config.rules));
      while (g.phase !== 'finished') {
        const c = g.contract;
        const actor = g.phase === 'armut-geben' && c?.type === 'armut' ? c.poor : g.phase === 'armut-rueckgabe' && c?.type === 'armut' ? c.partner! : g.turn!;
        g = applyAction(g, botAction(g, actor, 'leicht', rng)!);
      }
      session = recordGame(session, g, next);
    }
    expect(session.finished).toBe(true);
    expect(dealsPlayed(session)).toBeGreaterThan(0);
    const { ratings, entries } = rateSession({}, session, (i) => (i === 0 ? 'Du' : ratingKey(session.players[i]!)));
    expect(entries.map((e) => e.key)).toEqual(['Du', 'Computer (mittel)']);
    const bots = (session.totals[1]! + session.totals[2]! + session.totals[3]!) / 3;
    expect(Math.sign(entries[0]!.delta)).toBe(Math.sign(session.totals[0]! - bots));
    const sum = Object.values(ratings).reduce((a, b) => a + b, 0);
    expect(Math.abs(sum - 2 * RATING_START)).toBeLessThan(1);
  });
});
