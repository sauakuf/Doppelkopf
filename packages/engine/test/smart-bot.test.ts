import { describe, expect, it } from 'vitest';
import {
  BOT_LEVELS,
  DEFAULT_RULES,
  type BotLevel,
  type GameState,
  type Seat,
  applyAction,
  botAction,
  createGame,
  createRng,
  dealHands,
  defaultConfig,
  legalPlays,
} from '../src/index.js';
import { handsWith } from './helpers.js';

function actorOf(s: GameState): Seat {
  const c = s.contract;
  if (s.phase === 'armut-geben' && c?.type === 'armut') return c.poor;
  if (s.phase === 'armut-rueckgabe' && c?.type === 'armut') return c.partner!;
  return s.turn!;
}

function playGame(seed: number, levels: BotLevel[], rules = DEFAULT_RULES): GameState {
  const rng = createRng(seed);
  const cfg = { ...defaultConfig((seed % 4) as Seat), rules, revokeAllowed: levels.map((l) => l === 'random+') as [boolean, boolean, boolean, boolean] };
  let s = createGame(cfg, dealHands(seed, rules));
  while (s.phase !== 'finished') {
    const a = botAction(s, actorOf(s), levels[actorOf(s)]!, rng);
    expect(a).not.toBeNull();
    s = applyAction(s, a!);
  }
  return s;
}

describe('botAction (Stärkestufen)', () => {
  it('jede Stufe spielt Spiele regelkonform zu Ende', () => {
    for (const level of BOT_LEVELS) {
      for (let seed = 1; seed <= (level === 'schwer' || level === 'mittel' ? 6 : 30); seed++) {
        const s = playGame(seed, [level, 'leicht', level, 'leicht']);
        expect(s.result!.scores.reduce((a, b) => a + b, 0)).toBe(0);
      }
    }
  });

  it('random+ darf falsch bedienen, aber nur mit revokeAllowed', () => {
    let s = createGame(
      { ...defaultConfig(3), revokeAllowed: [false, true, false, false] },
      handsWith({ 0: 'pik-A-1', 1: 'pik-9-1 kreuz-A-1' }),
    );
    for (const seat of [0, 1, 2, 3] as Seat[]) s = applyAction(s, { type: 'declare', seat, reservation: { type: 'gesund' } });
    s = applyAction(s, { type: 'play', seat: 0, card: 'pik-A-1' });
    expect(() => applyAction(s, { type: 'play', seat: 1, card: 'kreuz-A-1' })).not.toThrow();
    const strict = { ...s, config: { ...s.config, revokeAllowed: undefined } };
    expect(() => applyAction(strict, { type: 'play', seat: 1, card: 'kreuz-A-1' })).toThrow('Bedienpflicht');
  });

  it('schwer meldet mit beiden Kreuz Damen eine Hochzeit, mittel bleibt gesund', () => {
    const s = createGame(defaultConfig(3), handsWith({ 0: 'kreuz-D-1 kreuz-D-2 pik-9-1 pik-9-2 herz-9-1 herz-9-2 kreuz-9-1 kreuz-9-2 pik-K-1 pik-K-2 herz-K-1 herz-K-2' }));
    expect(botAction(s, 0, 'schwer')).toEqual({ type: 'declare', seat: 0, reservation: { type: 'hochzeit' } });
    expect(botAction(s, 0, 'mittel')).toEqual({ type: 'declare', seat: 0, reservation: { type: 'gesund' } });
  });

  it('schwer spielt mit einer sehr starken Hand ein Solo', () => {
    const s = createGame(
      defaultConfig(3),
      handsWith({ 0: 'kreuz-D-1 kreuz-D-2 pik-D-1 pik-D-2 herz-D-1 herz-D-2 karo-D-1 karo-D-2 kreuz-A-1 pik-A-1 herz-A-1 karo-A-1' }),
    );
    const a = botAction(s, 0, 'schwer')!;
    expect(a.type === 'declare' && a.reservation.type).toBe('solo');
  });

  it('schwer und mittel legen nur erlaubte Karten und nutzen kein fremdes Wissen', () => {
    // Gleiche eigene Hand und gleicher Tisch, aber andere fremde Hände: die Wahl bleibt gleich.
    const mine = 'kreuz-D-1 herz-10-1 pik-A-1 pik-9-1 karo-9-1 karo-K-1 herz-K-1 herz-9-1 kreuz-A-1 kreuz-9-1 pik-K-1 karo-B-1';
    const pick = (other: string) => {
      let s = createGame(defaultConfig(3), handsWith({ 0: mine, 1: other }));
      for (const seat of [0, 1, 2, 3] as Seat[]) s = applyAction(s, { type: 'declare', seat, reservation: { type: 'gesund' } });
      const a = botAction(s, 0, 'schwer', createRng(42))!;
      expect(a.type).toBe('play');
      expect(legalPlays(s).map((c) => `${c.suit}-${c.rank}-${c.copy}`)).toContain(a.type === 'play' ? a.card : '');
      return a;
    };
    expect(pick('kreuz-D-2 pik-D-1 pik-D-2')).toEqual(pick('herz-A-1 herz-A-2 pik-A-2'));
  });
});
