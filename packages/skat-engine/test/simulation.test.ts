import { describe, expect, it } from 'vitest';
import {
  type GameState,
  type GameReport,
  type RuleSet,
  ISKO_RULES,
  KNEIPE_RULES,
  applyAction,
  createGame,
  createReport,
  createRng,
  dealCards,
  defaultConfig,
  randomBotAction,
  replayReport,
} from '../src/index.js';

function playRandom(seed: number, rules: RuleSet): GameState {
  const rng = createRng(seed * 7919 + 1);
  const { hands, skat } = dealCards(seed);
  let s = createGame({ ...defaultConfig((seed % 3) as 0 | 1 | 2, rules), bockFactor: 1 + (seed % 2) }, hands, skat);
  for (let i = 0; s.phase !== 'finished'; i++) {
    if (i > 200) throw new Error(`Spiel ${seed} endet nicht`);
    const action = randomBotAction(s, rng, { kontraRate: 0.2 });
    if (!action) throw new Error(`Keine Aktion in Phase ${s.phase}`);
    s = applyAction(s, action);
  }
  return s;
}

const SEEDS = Array.from({ length: 1500 }, (_, i) => i + 1);
const HIRSCH: RuleSet = { ...KNEIPE_RULES, schieberamsch: true, kontraMax: 'hirsch', kontraWho: 'alle', kontraUntil: 'eigene-karte' };

describe('Simulation vieler zufälliger Spiele', () => {
  const games = [...SEEDS.map((seed) => playRandom(seed, seed % 2 ? HIRSCH : ISKO_RULES))];

  it('jedes Spiel endet regulär mit 120 Augen', () => {
    for (const g of games) {
      const r = g.result!;
      if (r.type === 'eingepasst') continue;
      const total = r.eyes.reduce((a, b) => a + b, 0);
      if (r.declaration?.kind === 'null') expect(total).toBeLessThanOrEqual(120);
      else expect(total).toBe(120);
      if (r.type === 'spiel') expect(r.scores[r.soloist!]).toBe(r.listValue + (r.won ? 50 : -50));
    }
  });

  it('deckt alle Spielarten ab', () => {
    const kinds = new Set(games.map((g) => g.result!.type === 'spiel' ? g.result!.declaration!.kind : g.result!.type));
    for (const k of ['kreuz', 'pik', 'herz', 'karo', 'grand', 'null', 'ramsch', 'eingepasst']) expect(kinds).toContain(k);
    expect(games.some((g) => g.kontra.length === 4)).toBe(true);
    expect(games.some((g) => g.result!.ueberreizt)).toBe(true);
    expect(games.some((g) => g.result!.won)).toBe(true);
    expect(games.some((g) => (g.result!.ramsch?.geschoben ?? 0) > 0)).toBe(true);
  });

  it('Spielberichte lassen sich als JSON speichern und exakt nachspielen', () => {
    for (const g of games.slice(0, 300)) {
      const report = JSON.parse(JSON.stringify(createReport(g, { seed: 1 }))) as GameReport;
      expect(replayReport(report).result).toEqual(g.result);
    }
  });

  it('manipulierte Spielberichte werden erkannt', () => {
    const g = games.find((x) => x.result!.type === 'spiel')!;
    const report = createReport(g);
    expect(() => replayReport({ ...report, result: { ...report.result, listValue: report.result.listValue + 1 } })).toThrow('inkonsistent');
    expect(() => replayReport({ ...report, formatVersion: 2 as 1 })).toThrow('Berichtsversion');
    const { hands, skat } = dealCards(1);
    expect(() => createReport(createGame(defaultConfig(), hands, skat))).toThrow('beendetes Spiel');
  });
});
