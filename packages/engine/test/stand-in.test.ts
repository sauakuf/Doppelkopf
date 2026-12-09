import { describe, expect, it } from 'vitest';
import {
  type GameState,
  type SessionState,
  applyAction,
  createGame,
  createRng,
  createSession,
  dealHands,
  nextGame,
  ownShares,
  randomBotAction,
  rateTable,
  recordGame,
  resolveTableSettings,
  setStandIn,
} from '../src/index.js';

/** Spielt Gaben ohne Solo; `before(i, s)` darf vor Gabe i den Stand ändern (z. B. Vertretung). */
function play(rounds: number, mode: 'strafpunkte' | 'angehaengt' | 'vorfuehrung', before: (i: number, s: SessionState) => SessionState) {
  let s = createSession(['A', 'B', 'C', 'D'], resolveTableSettings({ playerCount: 4, rounds, rules: { pflichtsoloMode: mode } }));
  const forced: (number | null)[] = [];
  let seed = 1;
  for (let i = 0, next = nextGame(s); next; i++, next = nextGame(s)) {
    s = before(i, s);
    next = nextGame(s)!;
    forced.push(next.config.forcedSoloist === null ? null : next.seatPlayers[next.config.forcedSoloist]!);
    const rng = createRng(seed);
    let g: GameState = createGame(next.config, dealHands(seed++, next.config.rules));
    while (g.phase !== 'finished') g = applyAction(g, randomBotAction(g, rng, { reservationRate: 0 })!);
    s = recordGame(s, g, next);
    if (i > 200) throw new Error('Endlosschleife');
  }
  return { s, forced };
}

describe('Vertretung durch den Computer (online)', () => {
  it('zählt vertretene Spiele, auch wenn der Computer nur kurz übernommen hat', () => {
    // B fällt vor Gabe 2 aus und ist während Gabe 5 zurück: Gaben 2 bis 5 zählen als vertreten.
    const { s } = play(2, 'strafpunkte', (i, s) => (i === 2 ? setStandIn(s, 1, true) : i === 5 ? setStandIn(s, 1, false) : s));
    expect(s.standInGames).toEqual([0, 4, 0, 0]);
    expect(ownShares(s)).toEqual([1, 4 / 8, 1, 1]);
    expect(s.players[1]!.computer).toBe(false);
  });

  it('keine Strafpunkte für ein fehlendes Pflichtsolo, wer zeitweise vertreten wurde', () => {
    const { s } = play(1, 'strafpunkte', (i, s) => (i === 1 ? setStandIn(s, 1, true) : i === 2 ? setStandIn(s, 1, false) : s));
    expect(s.excused).toEqual([false, true, false, false]);
    expect(s.penalties.filter((p) => p.reason === 'pflichtsolo-fehlt').map((p) => p.player)).toEqual([0, 2, 3]);
  });

  it('der Computer spielt kein Pflichtsolo stellvertretend (auch nicht als Vorführung)', () => {
    const { s, forced } = play(1, 'vorfuehrung', (i, s) => (i === 0 ? setStandIn(s, 1, true) : s));
    expect(forced).not.toContain(1);
    expect(s.owesPflichtsolo[1]).toBe(true);
    // Beim Geben schuldet der Vertretene kein Pflichtsolo.
    const t = setStandIn(createSession(['A', 'B', 'C', 'D'], resolveTableSettings({ playerCount: 4 })), 1, true);
    const next = nextGame(t)!;
    expect(next.config.owesPflichtsolo[next.seatPlayers.indexOf(1)]).toBe(false);
  });

  it('Rangwert: Änderung anteilig, unter der Hälfte keine; die anderen rechnen mit seinem Rangwert', () => {
    const ratings = { A: 120, B: 150, C: 120, D: 120 };
    const keys = ['A', 'B', 'C', 'D'];
    const totals = [10, 10, -10, -10];
    const full = rateTable(ratings, keys, totals, 16);
    const part = rateTable(ratings, keys, totals, 16, [1, 10 / 16, 1, 1]);
    const b = (e: typeof full) => e.find((x) => x.key === 'B')!.delta;
    expect(b(part)).toBeCloseTo(Math.round(b(full) * (10 / 16) * 10) / 10, 1);
    // Für A ändert sich nichts: B zählt mit seinem eigenen Rangwert.
    expect(part.find((x) => x.key === 'A')).toEqual(full.find((x) => x.key === 'A'));
    const few = rateTable(ratings, keys, totals, 16, [1, 7 / 16, 1, 1]);
    expect(few.map((e) => e.key)).toEqual(['A', 'C', 'D']);
  });
});
