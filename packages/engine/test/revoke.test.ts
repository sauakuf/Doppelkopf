import { describe, expect, it } from 'vitest';
import {
  type GameState,
  type Seat,
  DEFAULT_RULES,
  applyAction,
  botAccusation,
  canAccuse,
  cardId,
  createGame,
  defaultConfig,
  legalPlays,
  parseCardId,
  provableRevokes,
  revokeValue,
  createReport,
  roundFacts,
} from '../src/index.js';
import { knownVoids } from '../src/pimc.js';
import { handsWith } from './helpers.js';

const rules = { ...DEFAULT_RULES, revoke: true, bock: false, pflichtsolo: false };

/** Seat 0 spielt Pik Ass aus, Seat 1 hat Pik 9, legt aber Kreuz Ass. */
function revoked(over: Partial<typeof rules> = {}): GameState {
  let s = createGame({ ...defaultConfig(3, { ...rules, ...over }) }, handsWith({ 0: 'pik-A-1', 1: 'pik-9-1 kreuz-A-1' }));
  for (const seat of [0, 1, 2, 3] as Seat[]) s = applyAction(s, { type: 'declare', seat, reservation: { type: 'gesund' } });
  s = applyAction(s, { type: 'play', seat: 0, card: 'pik-A-1' });
  return applyAction(s, { type: 'play', seat: 1, card: 'kreuz-A-1' });
}

/** Spielt zu Ende, jeder legt seine erste erlaubte Karte. */
function playOut(s: GameState): GameState {
  while (s.phase === 'playing') s = applyAction(s, { type: 'play', seat: s.turn!, card: cardId(legalPlays(s)[0]!) });
  return s;
}

describe('Falsch bedienen (Tischregel)', () => {
  it('ohne Tischregel bleibt die Bedienpflicht', () => {
    expect(() => revoked({ revoke: false })).toThrow('Bedienpflicht');
  });

  it('merkt sich geheim, wer wo falsch bedient hat', () => {
    const s = revoked();
    expect(s.revokes).toEqual([{ seat: 1, trick: 1 }]);
    expect(canAccuse(s, 2)).toBe(true);
  });

  it('steht in den Besonderheiten des Spiels, auch wenn es niemand gemerkt hat', () => {
    expect(roundFacts(createReport(playOut(revoked())))!.seats.map((x) => x.revoked)).toEqual([false, true, false, false]);
  });

  it('berechtigter Ruf: Spiel endet, nur der Schuldige zahlt 3×W, die anderen bekommen je W', () => {
    const s = applyAction(revoked(), { type: 'accuse', seat: 2, accused: 1, suit: 'pik' });
    expect(s.phase).toBe('finished');
    expect(s.result!.aborted).toBe(true);
    const w = s.accusations![0]!.value;
    expect(w).toBe(2); // verloren (1) + 1, noch keine Ansagen und Sonderpunkte
    expect(s.result!.scores).toEqual([w, -3 * w, w, w]);
    expect(canAccuse(s, 3)).toBe(false);
  });

  it('falscher Ruf: −3 für den Rufer, je +1 für die anderen, das Spiel geht weiter, danach ruft er nicht mehr', () => {
    let s = revoked();
    s = applyAction(s, { type: 'accuse', seat: 2, accused: 0, suit: 'pik' });
    expect(s.phase).toBe('playing');
    expect(s.accusations![0]).toMatchObject({ correct: false, culprit: 2, value: 1 });
    expect(() => applyAction(s, { type: 'accuse', seat: 2, accused: 1, suit: 'pik' })).toThrow('schon');
    // Falsche Farbe zählt auch als falscher Ruf.
    expect(applyAction(s, { type: 'accuse', seat: 3, accused: 1, suit: 'herz' }).accusations![1]!.correct).toBe(false);
    s = playOut(s);
    const base = s.result!.scores.map((x, i) => x - (i === 2 ? -3 : 1));
    expect(base.reduce((a, b) => a + b, 0)).toBe(0);
    expect(s.result!.scores.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('auch nach dem letzten Stich kann noch gerufen werden', () => {
    const s = playOut(revoked());
    expect(s.result!.aborted).toBeUndefined();
    const t = applyAction(s, { type: 'accuse', seat: 3, accused: 1, suit: 'kreuz' });
    expect(t.result!.aborted).toBe(true);
    expect(t.result!.scores[1]).toBeLessThan(0);
  });

  it('Ansagen erhöhen den Strafwert, DDV-Variante: 4 plus je Absage der Gegner', () => {
    let s = revoked();
    s = applyAction(s, { type: 'announce', seat: 2, level: 're-kontra' });
    expect(revokeValue(s, 1)).toBe(3); // verloren 1 + Ansage 1 + Strafe 1
    s = applyAction(s, { type: 'announce', seat: 2, level: 'keine90' });
    expect(revokeValue(s, 1)).toBe(4);
    const ddv = { ...s, config: { ...s.config, rules: { ...s.config.rules, revokePenalty: 'ddv' as const } } };
    expect(revokeValue(ddv, 1)).toBe(s.parties[1] === s.parties[2] ? 4 : 5);
  });

  it('Farbe der Karte oder Farbe des Stichs: beides stimmt', () => {
    expect(applyAction(revoked(), { type: 'accuse', seat: 2, accused: 1, suit: 'kreuz' }).result!.aborted).toBe(true);
    expect(applyAction(revoked(), { type: 'accuse', seat: 2, accused: 1, suit: 'pik' }).accusations![0]).toMatchObject({ correct: true, trick: 1 });
    expect(applyAction(revoked(), { type: 'accuse', seat: 2, accused: 1, suit: 'trumpf' }).accusations![0]!.correct).toBe(false);
    expect(() => applyAction(revoked(), { type: 'accuse', seat: 2, accused: 2, suit: 'pik' })).toThrow('selbst');
  });

  it('Strafe fest: −3 und je +1; fest-weiter: Spiel geht weiter, Strafe kommt dazu', () => {
    const fest = applyAction(revoked({ revokePenalty: 'fest' }), { type: 'accuse', seat: 2, accused: 1, suit: 'pik' });
    expect(fest.result!.scores).toEqual([1, -3, 1, 1]);
    let s = applyAction(revoked({ revokePenalty: 'fest-weiter' }), { type: 'accuse', seat: 2, accused: 1, suit: 'pik' });
    expect(s.phase).toBe('playing');
    // Dasselbe Falschbedienen kann niemand ein zweites Mal aufdecken.
    expect(applyAction(s, { type: 'accuse', seat: 3, accused: 1, suit: 'pik' }).accusations![1]!.correct).toBe(false);
    s = playOut(s);
    expect(s.result!.aborted).toBeUndefined();
    expect(s.result!.accusations).toHaveLength(1);
    expect(s.result!.scores.reduce((a, b) => a + b, 0)).toBe(0);
  });
});

describe('Computer und Falschbedienen', () => {
  it('erkennen es erst, wenn es beweisbar ist, und nur ab Mittel', () => {
    let s = revoked();
    expect(provableRevokes(s)).toEqual([]);
    expect(botAccusation(s, 2, 'schwer')).toBeNull();
    // Stich zu Ende, dann spielen, bis Seat 1 eine Pik legt.
    while (s.phase === 'playing' && !s.tricks.slice(1).some((t) => t.plays.some((p) => p.seat === 1 && p.card.suit === 'pik' && p.card.rank === '9'))) {
      s = applyAction(s, { type: 'play', seat: s.turn!, card: cardId(legalPlays(s)[0]!) });
    }
    expect(provableRevokes(s)).toContainEqual({ seat: 1, trick: 1 });
    expect(botAccusation(s, 2, 'schwer')).toEqual({ type: 'accuse', seat: 2, accused: 1, suit: 'pik' });
    expect(botAccusation(s, 2, 'leicht')).toBeNull();
    expect(botAccusation(s, 1, 'schwer')).toBeNull();
  });
});

describe('Computer und Falschbedienen', () => {
  it('hält jemanden nicht mehr für frei, sobald er die Farbe doch gelegt hat', () => {
    const trick = (...ids: string[]) => ids.map((id, i) => ({ seat: i as Seat, card: parseCardId(id) }));
    const first = trick('pik-A-1', 'kreuz-A-1', 'pik-9-2', 'karo-9-1');
    expect(knownVoids([first], 'karo').map((v) => [...v])).toEqual([[], ['pik'], [], ['pik']]);
    const later = trick('kreuz-9-1', 'pik-9-1', 'kreuz-10-1', 'herz-9-1');
    expect(knownVoids([first, later], 'karo').map((v) => [...v])).toEqual([[], ['kreuz'], [], ['pik', 'kreuz']]);
  });
});
