import { describe, expect, it } from 'vitest';
import {
  DDV_RULES,
  DEFAULT_RULES,
  type GameConfig,
  type GameState,
  type RuleSet,
  type Seat,
  applyAction,
  createGame,
  createReport,
  createRng,
  dealHands,
  randomBotAction,
  replayReport,
} from '../src/index.js';

function randomGame(config: GameConfig, seed: number, opts = {}): GameState {
  const rng = createRng(seed * 7919 + 1);
  let s = createGame(config, dealHands(seed, config.rules));
  while (s.phase !== 'finished') s = applyAction(s, randomBotAction(s, rng, opts)!);
  return s;
}

const ALL_SOLI = { ...DEFAULT_RULES, soli: Object.fromEntries(Object.keys(DEFAULT_RULES.soli).map((k) => [k, true])) } as RuleSet;

describe('Simulation vieler zufälliger Spiele', () => {
  const ruleSets: RuleSet[] = [
    DEFAULT_RULES,
    DDV_RULES,
    { ...DEFAULT_RULES, withNines: false },
    { ...ALL_SOLI, schmeissenNichtsUeberHerzBube: true },
    { ...DEFAULT_RULES, bock: true, announcementsDouble: false, onePointPerAnnouncement: true },
  ];
  const games = Array.from({ length: 1000 }, (_, i) =>
    randomGame(
      {
        rules: ruleSets[i % ruleSets.length]!,
        dealer: (i % 4) as Seat,
        owesPflichtsolo: [i % 2 === 0, true, i % 3 === 0, false],
        forcedSoloist: null,
        ...(i % 5 === 4 ? { bock: true } : {}),
      },
      i + 1,
      { reservationRate: 0.25 },
    ),
  );
  const played = games.filter((g) => g.result!.scoring !== 'kein-spiel');

  it('jedes Spiel endet regulär mit 240 Augen und Nullsumme', () => {
    for (const g of played) {
      const r = g.result!;
      const n = g.config.rules.withNines ? 12 : 10;
      expect(g.tricks).toHaveLength(n);
      expect(g.hands.every((h) => h.length === 0)).toBe(true);
      expect(r.eyes.re + r.eyes.kontra).toBe(240);
      expect(r.tricks.re + r.tricks.kontra).toBe(n);
      expect(r.scores.reduce((a, b) => a + b, 0)).toBe(0);
      const reCount = r.parties.filter((p) => p === 're').length;
      expect(reCount).toBe(r.scoring === 'solo' ? 1 : 2);
      if (r.scoring === 'solo') expect(r.items.filter((i) => i.special && i.key !== 'doppelkopf')).toEqual([]);
    }
  });

  it('deckt alle Spielarten ab', () => {
    const types = new Set(games.map((g) => g.contract!.type));
    expect(types).toEqual(new Set(['normal', 'hochzeit', 'stille-hochzeit', 'solo', 'armut', 'geschmissen']));
    const soli = new Set(games.flatMap((g) => (g.contract!.type === 'solo' ? [g.contract!.kind] : [])));
    expect(soli.size).toBe(18);
    expect(games.some((g) => g.schweine.length > 0)).toBe(true);
    expect(games.some((g) => g.announcements.length > 0)).toBe(true);
    expect(games.some((g) => g.result!.winner === null && g.result!.scoring !== 'kein-spiel')).toBe(true);
  });

  it('Spielberichte lassen sich als JSON speichern und exakt nachspielen', () => {
    for (const g of games.slice(0, 200)) {
      const report = JSON.parse(JSON.stringify(createReport(g, { seed: 1 })));
      const replayed = replayReport(report);
      expect(replayed.result).toEqual(g.result);
      expect(replayed.tricks).toEqual(g.tricks);
    }
  });

  it('manipulierte Spielberichte werden erkannt', () => {
    const report = createReport(played[0]!);
    report.result.scores = [5, -5, 0, 0];
    expect(() => replayReport(report)).toThrow(/inkonsistent/);
  });
});
