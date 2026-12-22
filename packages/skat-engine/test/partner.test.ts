import { describe, expect, it } from 'vitest';
import {
  type GameState,
  type SkatBotLevel,
  type Suit,
  ISKO_RULES,
  KNEIPE_RULES,
  applyAction,
  cardId,
  createGame,
  createReport,
  createRng,
  dealCards,
  defaultConfig,
  knownPartner,
  legalCalls,
  legalDeclarations,
  legalKontra,
  partnerOf,
  randomBotAction,
  replayReport,
  skatBotAction,
} from '../src/index.js';

const V = 'fuenf-alle-spielen';
const RULES = { ...ISKO_RULES, partner: true };
const plain = { hand: false, schneider: false, schwarz: false, ouvert: false };

/** Sitz 1 reizt 16, nimmt auf und drückt die ersten drei Karten ohne Buben und Ass. */
function toDeclare(seed: number, rules = RULES): GameState {
  const { hands, skat } = dealCards(seed, V);
  let g = createGame(defaultConfig(4, rules, V), hands, skat);
  g = applyAction(g, { type: 'bid', seat: 1, value: 16 });
  for (const seat of [0, 2, 3, 4]) g = applyAction(g, { type: 'pass', seat });
  g = applyAction(g, { type: 'pickup', seat: 1 });
  const cards = g.hands[1]!.filter((c) => c.rank !== 'A' && c.rank !== 'B').slice(0, 3).map(cardId);
  return applyAction(g, { type: 'discard', seat: 1, cards });
}

function finish(g: GameState, seed: number, bot: SkatBotLevel | 'zufall' = 'zufall'): GameState {
  const rng = createRng(seed);
  for (let i = 0; g.phase !== 'finished'; i++) {
    if (i > 400) throw new Error('endet nicht');
    g = applyAction(g, (bot === 'zufall' ? randomBotAction(g, rng, { kontraRate: 0.1 }) : skatBotAction(g, g.turn!, bot, rng))!);
  }
  return g;
}

describe('Skat zu fünft mit Partner', () => {
  it('gerufen wird nur ein fremdes Ass einer Nebenfarbe, nie bei Null und nie ohne die Regel', () => {
    const g = toDeclare(3);
    const own = new Set([...g.hands[1]!, ...g.discarded].filter((c) => c.rank === 'A').map((c) => c.suit));
    const calls = legalCalls(g, 1, { kind: 'herz', hand: false });
    expect(calls).toEqual((['voll', 'kreuz', 'pik', 'herz', 'karo', 'leer'] as Suit[]).filter((s) => s !== 'herz' && !own.has(s)));
    expect(() => applyAction(g, { type: 'declare', seat: 1, declaration: { kind: 'herz', ...plain, ruf: 'herz' } })).toThrow();
    expect(legalDeclarations(g).some((d) => d.kind === 'null' && d.ruf)).toBe(false);
    expect(legalDeclarations(g).some((d) => d.kind === 'grand' && d.ruf)).toBe(true);
    const off = toDeclare(3, ISKO_RULES);
    expect(legalDeclarations(off).some((d) => d.ruf)).toBe(false);
    expect(() => applyAction(off, { type: 'declare', seat: 1, declaration: { kind: 'herz', ...plain, ruf: calls[0]! } })).toThrow();
  });

  it('der Partner bleibt geheim, bis das Ass fällt, und darf kein Kontra sagen', () => {
    let g = toDeclare(3, { ...RULES, kontra: true, kontraWho: 'alle' });
    const ruf = legalCalls(g, 1, { kind: 'herz', hand: false })[0]!;
    g = applyAction(g, { type: 'declare', seat: 1, declaration: { kind: 'herz', ...plain, ruf } });
    const p = partnerOf(g)!;
    expect(g.initialHands[p]!.map(cardId)).toContain(`${ruf}-A`);
    for (const s of [0, 1, 2, 3, 4]) {
      expect(knownPartner(g, s)).toBe(s === p ? p : null);
      expect(legalKontra(g, s)).toEqual(s === p || s === 1 ? [] : ['kontra']);
    }
    const rng = createRng(1);
    while (g.phase === 'playing') {
      const fallen = [...g.tricks.flatMap((t) => t.plays), ...(g.currentTrick?.plays ?? [])].some((x) => cardId(x.card) === `${ruf}-A`);
      expect(knownPartner(g, 1)).toBe(fallen ? p : null);
      g = applyAction(g, randomBotAction(g, rng, { kontraRate: 0 })!);
    }
  });

  it('Augen zählen zusammen; der Partner bekommt die Hälfte, die drei Gegner je 30', () => {
    const seen = { won: 0, lost: 0 };
    for (let seed = 1; seed <= 40; seed++) {
      let g = toDeclare(seed);
      const ruf = legalCalls(g, 1, { kind: 'grand', hand: false })[0];
      if (!ruf) continue;
      g = finish(applyAction(g, { type: 'declare', seat: 1, declaration: { kind: 'grand', ...plain, ruf } }), seed);
      const r = g.result!;
      const p = r.partner!;
      expect(r.eyes.reduce((a, b) => a + b, 0)).toBe(180);
      expect(r.won).toBe(r.eyes[1]! + r.eyes[p]! >= 91);
      seen[r.won ? 'won' : 'lost']++;
      expect(r.scores[1]).toBe(r.won ? r.value + 50 : -2 * r.value - 50);
      expect(r.scores[p]).toBe(r.won ? Math.floor(r.value / 2) + 25 : -r.value - 25);
      for (const s of [0, 2, 3, 4].filter((x) => x !== p)) expect(r.scores[s]).toBe(r.won ? 0 : 30);
      expect(replayReport(createReport(g)).result).toEqual(r);
    }
    expect(seen.won).toBeGreaterThan(0);
    expect(seen.lost).toBeGreaterThan(0);
  });

  it('Gewinngrenze: allein ab 61, einstellbar; ohne Angabe (alte Spielstände) 91', () => {
    const results = (rules: typeof RULES) =>
      Array.from({ length: 40 }, (_, i) => finish(applyAction(toDeclare(i + 1, rules), { type: 'declare', seat: 1, declaration: { kind: 'grand', ...plain } }), i + 1).result!);
    const { soloWinAt: _s, partnerWinAt: _p, ...old } = RULES;
    for (const [rules, limit] of [[RULES, 61], [{ ...RULES, soloWinAt: 80 }, 80], [old, 91]] as const) {
      const rs = results(rules).filter((r) => !r.ueberreizt);
      for (const r of rs) expect(r.won).toBe(r.eyes[1]! >= limit);
      expect(new Set(rs.map((r) => r.won)).size).toBe(2);
    }
  });

  it('allein bleibt möglich und zählt wie ohne Partner', () => {
    const g = finish(applyAction(toDeclare(3), { type: 'declare', seat: 1, declaration: { kind: 'grand', ...plain } }), 3);
    expect(g.result!.partner).toBeUndefined();
    if (!g.result!.won) expect(g.result!.scores[0]).toBe(20);
  });

  it.each(['zufall', 'random', 'leicht', 'mittel', 'schwer'] as const)('Computer (%s) spielen ganze Spiele', { timeout: 60_000 }, (bot) => {
    let called = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const { hands, skat } = dealCards(seed, V);
      const g = finish(createGame(defaultConfig(seed % 5, { ...KNEIPE_RULES, partner: true }, V), hands, skat), seed, bot);
      if (g.result!.partner !== undefined) called++;
    }
    expect(called).toBeGreaterThan(0);
  });

  it('zu dritt und mit aussetzendem Geber hat die Regel keine Wirkung', () => {
    for (const variant of ['normal', 'fuenf-geber-setzt-aus'] as const) {
      const { hands, skat } = dealCards(2, variant);
      const g = finish(createGame(defaultConfig(0, RULES, variant), hands, skat), 2);
      expect(g.result!.partner).toBeUndefined();
    }
  });
});
