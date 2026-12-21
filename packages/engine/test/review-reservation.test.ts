import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, type GameConfig, type Reservation, type Seat, createGame, defaultConfig, reviewReservation } from '../src/index.js';
import { autoPlay, declareAll, handsWith } from './helpers.js';

const RULES = { ...DEFAULT_RULES, pflichtsolo: false };
const N = 60;
/** Alle Buben bis auf einen, dazu Asse: ein klares Bubensolo. */
const BUBEN = 'kreuz-B-1 kreuz-B-2 pik-B-1 pik-B-2 herz-B-1 herz-B-2 karo-B-1 kreuz-A-1 kreuz-A-2 pik-A-1 pik-A-2 herz-A-1';
/** Kein Solo möglich: kleine Karten in allen Farben. */
const SCHWACH = 'kreuz-9-1 kreuz-K-1 pik-9-1 pik-K-1 herz-9-1 herz-K-1 karo-9-1 karo-K-1 karo-10-1 karo-B-2 herz-B-2 karo-D-1';

function played(hand: string, own: Reservation, others: Partial<Record<Seat, Reservation>> = {}, config: Partial<GameConfig> = {}) {
  const g = createGame({ ...defaultConfig(3, RULES), ...config }, handsWith({ 0: hand }));
  return autoPlay(declareAll(g, { ...others, 0: own }));
}
const solo = (kind: 'buben' | 'fleischlos' | 'damen'): Reservation => ({ type: 'solo', kind });

describe('Spielanalyse: Solo oder kein Solo (reviewReservation)', () => {
  it('gesund mit klarer Solohand: rät zum Solo', () => {
    const r = reviewReservation(played(BUBEN, { type: 'gesund' }), 0, N)!;
    expect(r).toMatchObject({ played: 'gesund', best: 'buben' });
    expect(r.bestPts - r.playedPts).toBeGreaterThanOrEqual(2);
    expect(r.bestWin).toBeGreaterThan(0.9);
  });

  it('passendes Solo gespielt oder schwache Hand gesund: kein Hinweis', () => {
    expect(reviewReservation(played(BUBEN, solo('buben')), 0, N)).toBeNull();
    expect(reviewReservation(played(SCHWACH, { type: 'gesund' }), 0, N)).toBeNull();
  });

  it('schlechtes Solo gespielt: rät zu keinem Solo', () => {
    const r = reviewReservation(played(SCHWACH, solo('buben')), 0, N)!;
    expect(r).toMatchObject({ played: 'buben', best: 'gesund' });
    expect(r.playedPts).toBeLessThan(r.bestPts);
  });

  it('falsches Solo gespielt: nennt das bessere', () => {
    expect(reviewReservation(played(BUBEN, solo('damen')), 0, N)).toMatchObject({ played: 'damen', best: 'buben' });
  });

  it('Vorführung: „kein Solo“ steht nicht zur Wahl', () => {
    const r = reviewReservation(played(SCHWACH, solo('buben'), {}, { forcedSoloist: 0 }), 0, N);
    expect(r?.best).not.toBe('gesund');
  });

  it('kein Rat zum Solo, wenn das eines Mitspielers vorgeht', () => {
    const rules = { ...RULES, pflichtsolo: true };
    const g = played(BUBEN, { type: 'gesund' }, { 1: solo('fleischlos') }, { rules, owesPflichtsolo: [false, true, false, false] });
    expect(reviewReservation(g, 0, N)).toBeNull();
    // Gleicher Rang: Sitz 0 sitzt vorn, sein Solo hätte sich durchgesetzt.
    expect(reviewReservation(played(BUBEN, { type: 'gesund' }, { 1: solo('fleischlos') }), 0, N)?.best).toBe('buben');
  });

  it('vergleicht auch eine Hochzeit mit dem Solo', () => {
    const hand = BUBEN.replace('pik-A-2 herz-A-1', 'kreuz-D-1 kreuz-D-2');
    expect(reviewReservation(played(hand, { type: 'hochzeit' }), 0, N)).toMatchObject({ played: 'hochzeit', best: 'buben' });
  });
});
