import { describe, expect, it } from 'vitest';
import { type GameState, type Seat, applyAction, botAction, createGame, createRng, defaultConfig, legalPlays, tableRules } from '../src/index.js';
import { cards } from './helpers.js';

// Seat 0 und 2 sind Re (je eine Kreuz Dame), 1 und 3 Kontra. Seat 0 hat kein Pik.
const HANDS = [
  'kreuz-D-1 karo-9-1 kreuz-A-1 kreuz-10-1 kreuz-K-1 kreuz-9-1 herz-D-1 pik-B-1 herz-A-1 herz-K-1 herz-9-1 karo-B-1',
  'herz-10-1 pik-A-1 pik-A-2 pik-10-1 pik-10-2 pik-K-1 kreuz-A-2 kreuz-10-2 herz-A-2 herz-K-2 herz-9-2 karo-K-1',
  'kreuz-D-2 karo-10-1 herz-10-2 pik-D-1 pik-D-2 herz-B-1 herz-B-2 karo-D-1 kreuz-K-2 kreuz-9-2 karo-A-1 karo-9-2',
  'pik-K-2 pik-9-1 pik-9-2 herz-D-2 karo-D-2 kreuz-B-1 kreuz-B-2 pik-B-2 karo-B-2 karo-A-2 karo-10-2 karo-K-2',
].map(cards);

function start(): GameState {
  let s = createGame(defaultConfig(3), HANDS.map((h) => h.slice()));
  for (const seat of [0, 1, 2, 3] as Seat[]) s = applyAction(s, { type: 'declare', seat, reservation: { type: 'gesund' } });
  return s;
}
const play = (s: GameState, seat: Seat, id: string) => applyAction(s, { type: 'play', seat, card: id });
const choices = (s: GameState, seat: Seat) => {
  const legal = legalPlays(s);
  const faces = legal.filter((c, i) => legal.findIndex((d) => d.suit === c.suit && d.rank === c.rank) === i);
  return tableRules(s, seat, faces).map((c) => `${c.suit}-${c.rank}`);
};

describe('Faustregeln vor dem Durchrechnen (schwer)', () => {
  it('sticht den sicheren Stich des bekannten Partners nicht ab, sondern schmiert', () => {
    let s = start();
    s = play(s, 0, 'karo-9-1');
    s = play(s, 1, 'herz-10-1');
    s = applyAction(s, { type: 'announce', seat: 2, level: 're-kontra' });
    s = play(s, 2, 'karo-9-2');
    s = play(s, 3, 'karo-K-2');
    // Stich 2: Kontra spielt Pik aus, der Partner sticht mit Pik Dame, Seat 0 sitzt hinten.
    s = play(s, 1, 'pik-A-1');
    s = play(s, 2, 'pik-D-1');
    s = play(s, 3, 'pik-9-1');
    const c = choices(s, 0);
    expect(c).toContain('kreuz-A');
    expect(c).not.toContain('kreuz-D');
    const a = botAction(s, 0, 'schwer', createRng(3));
    expect(a).toMatchObject({ type: 'play' });
    expect(['kreuz-A-1', 'kreuz-10-1', 'herz-A-1']).toContain((a as { card: string }).card);
  });

  it('sticht eine Fehlfarbe mindestens mit dem Karo Buben ab, solange der Fuchs unterwegs ist', () => {
    let s = start();
    s = play(s, 0, 'karo-9-1');
    s = play(s, 1, 'herz-10-1');
    s = play(s, 2, 'karo-9-2');
    s = play(s, 3, 'karo-K-2');
    s = play(s, 1, 'pik-A-1');
    // Seat 2 ist pikfrei und sticht ab; dahinter sitzt Seat 3, der den Fuchs durchbringen könnte.
    const c = choices(s, 2);
    expect(c).not.toContain('karo-10');
    expect(c).not.toContain('karo-A');
    expect(c.some((x) => /-(B|D)$/.test(x))).toBe(true);
  });

  it('legt den Fuchs nicht in einen Stich, den ein Gegner dahinter noch übernehmen kann', () => {
    let s = start();
    s = play(s, 0, 'karo-9-1');
    s = play(s, 1, 'herz-10-1');
    s = play(s, 2, 'karo-9-2');
    s = play(s, 3, 'karo-K-2');
    s = play(s, 1, 'karo-K-1');
    expect(choices(s, 2)).not.toContain('karo-A');
  });

  it('wirft den Fuchs im vorletzten Stich in den sicheren Partnerstich, statt ihn zu behalten', () => {
    const s = structuredClone(start());
    const C = (id: string) => cards(id);
    // Nachgestellt: zwei Karten je Hand, eine Dulle ist noch unterwegs.
    s.hands = [C('kreuz-K-1'), C('pik-K-1'), C('karo-A-1 pik-D-1'), C('pik-9-1')];
    s.tricks = [{ leader: 1, plays: [{ seat: 1, card: C('herz-10-1')[0]! }], winner: 1, eyes: 10 }] as GameState['tricks'];
    s.currentTrick = {
      leader: 3,
      plays: [
        { seat: 3, card: C('herz-9-1')[0]! },
        { seat: 0, card: C('kreuz-D-1')[0]! },
        { seat: 1, card: C('herz-9-2')[0]! },
      ],
    } as GameState['currentTrick'];
    s.turn = 2;
    expect(choices(s, 2)).toEqual(['karo-A']);
  });

  it('spielt ein Fehl-Ass aus, dessen Farbe noch nicht lief, statt Trumpf', () => {
    const s = start();
    expect(choices(s, 0).sort()).toEqual(['herz-A', 'kreuz-A']);
  });
});

describe('Partner aus dem Spiel erschließen', () => {
  it('Abwerfen einer Zehn in einen fremden Stich ist ein Hinweis, Bedienen erst mit späterer Wahl', async () => {
    const { partnerSignals } = await import('../src/index.js');
    let s = start();
    // Stich 1: Seat 0 spielt Kreuz Ass, alle bedienen bis auf Seat 2 (wirft Kreuz König? nein: bedient)
    s = play(s, 0, 'kreuz-A-1');
    s = play(s, 1, 'kreuz-10-2'); // bedient mit der Zehn: noch kein Hinweis
    s = play(s, 2, 'kreuz-K-2');
    s = play(s, 3, 'karo-K-2'); // sticht
    expect(partnerSignals(s)).toEqual([]);
    // Stich 2 (Seat 3 kommt raus): Pik, Seat 0 ist pikfrei und wirft die Kreuz Zehn ab.
    s = play(s, 3, 'pik-K-2');
    s = play(s, 0, 'kreuz-10-1');
    expect(partnerSignals(s)).toEqual([{ a: 0, b: 3 }]);
  });
});
