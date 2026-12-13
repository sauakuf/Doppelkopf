import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, type GameState, createGame, createRng, defaultConfig, legalPlays, reviewPlays, sampleDeal, visibleSchweine } from '../src/index.js';
import { pimcScores } from '../src/pimc.js';
import { BOT_TUNING } from '../src/smart-bot.js';
import { act, autoPlay, cards, declareAll, playId } from './helpers.js';

/**
 * till: Der Spielbericht riet „Dame statt abwerfen“, obwohl ein Schwein den Stich hatte. Nachgestellt:
 * Sitz 3 hat das Schwein (beide Karo Asse), legt im 11. Stich das zweite, Sitz 0 (Kontra) hat nur noch
 * Karo Dame und Herz Ass. Beide restlichen Stiche gehen an Sitz 3 (Schwein, dann das letzte Karo Ass
 * als Schwein), also ist es gleich, welche Karte Sitz 0 jetzt legt.
 */
const HANDS = [
  'herz-9-2 pik-10-2 kreuz-9-1 herz-9-1 karo-9-1 kreuz-10-2 karo-B-2 pik-D-1 kreuz-A-1 kreuz-B-2 karo-D-1 herz-A-1',
  'herz-A-2 karo-9-2 kreuz-A-2 herz-K-1 karo-K-2 kreuz-10-1 herz-B-2 karo-K-1 karo-10-1 herz-10-1 pik-D-2 kreuz-B-1',
  'herz-K-2 pik-9-2 kreuz-K-2 karo-10-2 pik-K-2 herz-B-1 pik-A-2 pik-B-2 karo-D-2 herz-10-2 pik-10-1 kreuz-D-2',
  'karo-B-1 pik-A-1 kreuz-9-2 pik-B-1 pik-9-1 kreuz-K-1 pik-K-1 herz-D-2 herz-D-1 kreuz-D-1 karo-A-2 karo-A-1',
].map(cards);

const TRICKS = [
  'herz-A-2 herz-K-2 karo-B-1 herz-9-2',
  'pik-A-1 pik-10-2 karo-9-2 pik-9-2',
  'kreuz-A-2 kreuz-K-2 kreuz-9-2 kreuz-9-1',
  'herz-K-1 karo-10-2 pik-B-1 herz-9-1',
  'pik-9-1 karo-9-1 karo-K-2 pik-K-2',
  'kreuz-10-1 herz-B-1 kreuz-K-1 kreuz-10-2',
  'pik-A-2 pik-K-1 karo-B-2 herz-B-2',
  'karo-K-1 pik-B-2 herz-D-2 pik-D-1',
  'kreuz-A-1 karo-10-1 karo-D-2 herz-D-1',
  'kreuz-D-1 kreuz-B-2 herz-10-1 herz-10-2',
];

/** Bis Sitz 0 im 11. Stich am Zug ist (Pik 10 von Sitz 2, darauf das Schwein von Sitz 3). */
function position(): GameState {
  let s = declareAll(createGame(defaultConfig(0, { ...DEFAULT_RULES }), HANDS));
  TRICKS.forEach((t, i) => {
    t.split(' ').forEach((id, j) => {
      if (i === 0 && j === 2) s = act(s, { type: 'announce', seat: 3, level: 're-kontra' });
      s = playId(s, id);
    });
  });
  s = playId(s, 'pik-10-1');
  s = playId(s, 'karo-A-2');
  return s;
}

describe('Schwein im Stich: Vorausschau und Spielbericht', () => {
  it('Ausgangslage: Schwein bei Sitz 3 hat den Stich, Sitz 0 ist am Zug', () => {
    const s = position();
    expect(s.schweine).toEqual([{ suit: 'karo', rank: 'A', level: 'schwein', holder: 3 }]);
    expect(s.turn).toBe(0);
    expect(legalPlays(s).map((c) => `${c.suit}-${c.rank}`).sort()).toEqual(['herz-A', 'karo-D']);
  });

  it('das zweite Karo Ass bleibt in jeder Stichprobe beim Halter des Schweins', () => {
    const s = visibleSchweine(position(), 0);
    const rng = createRng(7);
    for (let i = 0; i < 50; i++) {
      const deal = sampleDeal(s, 0, rng);
      if (!deal) continue;
      expect(deal[3]!.some((c) => c.suit === 'karo' && c.rank === 'A')).toBe(true);
    }
  });

  it('Karo Dame und Herz Ass sind gleich viel wert', () => {
    const s = position();
    const faces = legalPlays(s);
    const opts = { special: BOT_TUNING.special, careful: BOT_TUNING.careful, signals: BOT_TUNING.signals, exact: BOT_TUNING.endgame };
    const [a, b] = pimcScores(visibleSchweine(s, 0), 0, faces, 100, createRng(1), opts)!;
    expect(Math.abs(a! - b!)).toBeLessThan(1);
  });

  it('der Spielbericht empfiehlt keine Dame statt Abwerfen', () => {
    let s = playId(position(), 'herz-A-1');
    s = autoPlay(s);
    expect(s.phase).toBe('finished');
    expect(reviewPlays(s, 0).filter((r) => r.trick === 11)).toEqual([]);
  });
});
