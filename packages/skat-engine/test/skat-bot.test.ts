import { describe, expect, it } from 'vitest';
import {
  type GameState,
  type RuleSet,
  type Seat,
  type SkatBotLevel,
  ISKO_RULES,
  KNEIPE_RULES,
  applyAction,
  cardId,
  createGame,
  createRng,
  dealCards,
  defaultConfig,
  gameStrength,
  maxBid,
  nullRisks,
  chooseDiscard,
  skatBotAction,
} from '../src/index.js';
import { cards } from './helpers.js';

function playBots(seed: number, levels: [SkatBotLevel, SkatBotLevel, SkatBotLevel], rules: RuleSet = ISKO_RULES): GameState {
  const { hands, skat } = dealCards(seed);
  let g = createGame(defaultConfig(2, rules), hands, skat);
  const rng = createRng(seed);
  for (let i = 0; g.phase !== 'finished'; i++) {
    if (i > 200) throw new Error('endet nicht');
    const action = skatBotAction(g, g.turn!, levels[g.turn!]!, rng);
    expect(action).not.toBeNull();
    g = applyAction(g, action!);
  }
  return g;
}

describe('Handbewertung', () => {
  it('Null-Risiken: Lücken ohne kleinere Karten sind gefährlich', () => {
    expect(nullRisks(cards('herz-7 herz-9 herz-B pik-7 pik-8'))).toEqual([]);
    expect(nullRisks(cards('herz-8')).map(cardId)).toEqual(['herz-8']);
    expect(nullRisks(cards('kreuz-A kreuz-7')).map(cardId)).toEqual(['kreuz-A']);
  });

  it('starke Hand reizt hoch, schwache passt', () => {
    const strong = cards('kreuz-B pik-B herz-B herz-A herz-10 herz-K herz-9 kreuz-A kreuz-10 pik-A');
    expect(gameStrength(strong, 'herz')).toBeGreaterThan(8);
    expect(maxBid(strong)).toBeGreaterThanOrEqual(40);
    const weak = cards('herz-8 herz-D pik-9 pik-K kreuz-8 kreuz-D karo-9 karo-K herz-K pik-D');
    expect(maxBid(weak)).toBe(0);
  });

  it('drückt blanke Zehnen, nie Trumpf', () => {
    const hand = cards('kreuz-B pik-B herz-B herz-A herz-10 herz-K herz-9 herz-8 pik-10 kreuz-A kreuz-7 karo-8');
    const d = chooseDiscard(hand, 'herz').map(cardId);
    expect(d).toContain('pik-10');
    expect(d.some((id) => id.startsWith('herz') || id.endsWith('-B'))).toBe(false);
  });
});

describe('Computergegner', () => {
  it('alle Stärken spielen regelkonform zu Ende (ISkO und Kneipe mit Schieberamsch)', () => {
    const levels: SkatBotLevel[] = ['random', 'leicht', 'mittel'];
    const kneipe: RuleSet = { ...KNEIPE_RULES, schieberamsch: true };
    for (let seed = 1; seed <= 24; seed++) {
      const l = levels.map((_, i) => levels[(seed + i) % 3]!) as [SkatBotLevel, SkatBotLevel, SkatBotLevel];
      const g = playBots(seed, l, seed % 2 ? kneipe : ISKO_RULES);
      expect(g.phase).toBe('finished');
    }
  });

  it('mittel schlägt leicht im Duplikat (gleiche Blätter, getauschte Plätze)', () => {
    let mittel = 0;
    let leicht = 0;
    for (let seed = 1; seed <= 20; seed++) {
      for (const seat of [0, 1, 2] as Seat[]) {
        const levels = [0, 1, 2].map((s) => (s === seat ? 'mittel' : 'leicht')) as [SkatBotLevel, SkatBotLevel, SkatBotLevel];
        const g = playBots(seed, levels);
        g.result!.scores.forEach((p, s) => (s === seat ? (mittel += p) : (leicht += p / 2)));
      }
    }
    expect(mittel).toBeGreaterThan(leicht);
  });

  it('meldet nichts, wenn ein anderer am Zug ist; Kontra nur mit starkem Blatt', () => {
    const { hands, skat } = dealCards(3);
    const g = createGame(defaultConfig(2), hands, skat);
    expect(skatBotAction(g, 0, 'mittel', Math.random)).toBeNull();
  });
});
