import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RULES,
  type GameState,
  type Seat,
  applyAction,
  createGame,
  createRng,
  dealHands,
  defaultConfig,
  knownParty,
  randomBotAction,
  simpleBotAction,
} from '../src/index.js';
import { handsWith } from './helpers.js';

function botGame(seed: number, randomReservations = false): GameState {
  const rng = createRng(seed);
  let s = createGame(defaultConfig((seed % 4) as Seat), dealHands(seed, DEFAULT_RULES));
  while (s.phase !== 'finished') {
    const action =
      randomReservations && s.phase === 'reservations'
        ? randomBotAction(s, rng, { reservationRate: 0.5 })
        : simpleBotAction(s, s.turn ?? (s.contract?.type === 'armut' ? s.contract.poor : 0));
    expect(action).not.toBeNull();
    s = applyAction(s, action!);
  }
  return s;
}

describe('simpleBotAction', () => {
  it('spielt viele Spiele regelkonform zu Ende', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const s = botGame(seed, seed % 2 === 0);
      expect(s.result!.scores.reduce((a, b) => a + b, 0)).toBe(0);
    }
  });

  it('meldet gesund, wenn erlaubt', () => {
    const s = createGame(defaultConfig(3), dealHands(5));
    expect(simpleBotAction(s, 0)).toEqual({ type: 'declare', seat: 0, reservation: { type: 'gesund' } });
    expect(simpleBotAction(s, 1)).toBeNull();
  });

  it('bedient Fehlfarbe mit dem Ass als Letzter, wenn es den Stich gewinnt', () => {
    let s = createGame(
      defaultConfig(3),
      handsWith({ 0: 'pik-K-1 kreuz-D-1', 1: 'pik-9-1', 2: 'pik-9-2', 3: 'pik-A-1 pik-B-2 kreuz-D-2' }),
    );
    for (const seat of [0, 1, 2, 3] as Seat[]) s = applyAction(s, { type: 'declare', seat, reservation: { type: 'gesund' } });
    s = applyAction(s, { type: 'play', seat: 0, card: 'pik-K-1' });
    s = applyAction(s, { type: 'play', seat: 1, card: 'pik-9-1' });
    s = applyAction(s, { type: 'play', seat: 2, card: 'pik-9-2' });
    // Sitz 3 ist Re wie Sitz 0, weiß das aber noch nicht: also selbst billig stechen.
    let a = simpleBotAction(s, 3)!;
    if (a.type === 'announce') a = simpleBotAction(applyAction(s, a), 3)!;
    expect(a).toEqual({ type: 'play', seat: 3, card: 'pik-A-1' });
  });
});

describe('knownParty', () => {
  it('verrät Parteien erst durch gespielte Kreuz Damen', () => {
    let s = createGame(defaultConfig(3), handsWith({ 0: 'kreuz-D-1', 2: 'kreuz-D-2' }));
    for (const seat of [0, 1, 2, 3] as Seat[]) s = applyAction(s, { type: 'declare', seat, reservation: { type: 'gesund' } });
    expect(knownParty(s, 1, 0)).toBeNull();
    expect(knownParty(s, 0, 0)).toBe('re');
    s = applyAction(s, { type: 'play', seat: 0, card: 'kreuz-D-1' });
    expect(knownParty(s, 1, 0)).toBe('re');
    expect(knownParty(s, 1, 2)).toBeNull();
    // Re-Spieler 2 kennt jetzt beide Re und damit auch Kontra.
    expect(knownParty(s, 2, 3)).toBe('kontra');
  });
});

describe('knownParty bei öffentlichen Spielarten', () => {
  it('Solo: alle Parteien sind sofort bekannt', () => {
    let s = createGame(defaultConfig(3), handsWith({ 0: 'kreuz-D-1', 2: 'kreuz-D-2' }));
    s = applyAction(s, { type: 'declare', seat: 0, reservation: { type: 'solo', kind: 'damen' } });
    for (const seat of [1, 2, 3] as Seat[]) s = applyAction(s, { type: 'declare', seat, reservation: { type: 'gesund' } });
    expect(s.contract?.type).toBe('solo');
    expect(knownParty(s, 1, 0)).toBe('re');
    expect(knownParty(s, 1, 2)).toBe('kontra');
  });

  it('Hochzeit: der Hochzeiter ist Re, die anderen bis zum Klärungsstich unbekannt', () => {
    let s = createGame(defaultConfig(3), handsWith({ 0: 'kreuz-D-1 kreuz-D-2' }));
    s = applyAction(s, { type: 'declare', seat: 0, reservation: { type: 'hochzeit' } });
    for (const seat of [1, 2, 3] as Seat[]) s = applyAction(s, { type: 'declare', seat, reservation: { type: 'gesund' } });
    expect(s.contract?.type).toBe('hochzeit');
    expect(knownParty(s, 1, 0)).toBe('re');
    expect(knownParty(s, 0, 1)).toBeNull();
    expect(knownParty(s, 2, 1)).toBeNull();
  });

  it('stille Hochzeit: wer beide Kreuz Damen hat, weiß, dass alle anderen Kontra sind', () => {
    let s = createGame(defaultConfig(3), handsWith({ 0: 'kreuz-D-1 kreuz-D-2' }));
    for (const seat of [0, 1, 2, 3] as Seat[]) s = applyAction(s, { type: 'declare', seat, reservation: { type: 'gesund' } });
    expect(s.contract?.type).toBe('stille-hochzeit');
    expect(knownParty(s, 0, 1)).toBe('kontra');
    expect(knownParty(s, 1, 0)).toBeNull();
  });

  it('sticht selbst, wenn der Partner vorn liegt, aber nach ihm noch ein Gegner stechen kann', () => {
    let s = createGame(
      defaultConfig(3),
      handsWith({
        0: 'kreuz-D-1 herz-A-1',
        1: 'herz-9-1',
        2: 'herz-10-1 kreuz-D-2 pik-K-1 pik-K-2 pik-9-1 pik-9-2 pik-10-1 pik-10-2 karo-9-1 karo-9-2 karo-K-1 karo-K-2',
      }),
    );
    for (const seat of [0, 1, 2, 3] as Seat[]) s = applyAction(s, { type: 'declare', seat, reservation: { type: 'gesund' } });
    s = applyAction(s, { type: 'announce', seat: 0, level: 're-kontra' });
    s = applyAction(s, { type: 'play', seat: 0, card: 'herz-A-1' });
    s = applyAction(s, { type: 'play', seat: 1, card: 'herz-9-1' });
    // Sitz 2 weiß: Sitz 0 ist Partner (Re angesagt). Aber Sitz 3 kann noch stechen, und Herz läuft selten zweimal.
    expect(knownParty(s, 2, 0)).toBe('re');
    const a = simpleBotAction(s, 2);
    expect(a?.type).toBe('play');
    expect(['herz-10-1', 'kreuz-D-2']).toContain(a?.type === 'play' ? a.card : '');
  });
});
