import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, type Card, type GameState, type Seat, applyAction, botAction, createGame, createRng, isTrump, legalPlays, cardId, parseCardId, partyWinChance, sampleDeals, sameCard } from '../src/index.js';

const HANDS = [
  'karo-9-2 pik-9-1 pik-K-1 kreuz-D-2 karo-A-1 pik-A-1 kreuz-K-1 kreuz-9-1 pik-9-2 karo-D-2 pik-K-2 herz-K-1',
  'herz-B-1 karo-D-1 pik-10-1 karo-B-1 kreuz-K-2 herz-10-1 herz-D-1 pik-B-1 pik-10-2 herz-A-1 pik-A-2 kreuz-A-1',
  'herz-D-2 kreuz-A-2 karo-10-1 herz-10-2 herz-B-2 herz-9-1 karo-9-1 karo-A-2 kreuz-10-1 kreuz-D-1 karo-K-1 kreuz-B-1',
  'kreuz-10-2 kreuz-B-2 pik-B-2 karo-10-2 herz-K-2 kreuz-9-2 pik-D-1 herz-A-2 karo-B-2 karo-K-2 pik-D-2 herz-9-2',
].map((h) => h.split(' ').map(parseCardId));
const trumps = (h: readonly Card[]) => h.filter((c) => isTrump(c, 'karo')).length;

/** tills Spiel: Armut mit 4 bei Spieler 0, Spieler 2 nimmt mit und gibt die Karo Dame zurück. */
function start(back = ['kreuz-A-2', 'kreuz-10-1', 'herz-9-1', 'karo-D-2']): GameState {
  let s = createGame({ rules: { ...DEFAULT_RULES, armut4: true }, dealer: 3, owesPflichtsolo: [false, false, false, false], forcedSoloist: null } as Parameters<typeof createGame>[0], HANDS);
  s = applyAction(s, { type: 'declare', seat: 0, reservation: { type: 'armut' } });
  for (const seat of [1, 2, 3] as Seat[]) s = applyAction(s, { type: 'declare', seat, reservation: { type: 'gesund' } });
  s = applyAction(s, { type: 'armut-give', seat: 0, cards: ['karo-9-2', 'kreuz-D-2', 'karo-A-1', 'karo-D-2'] });
  s = applyAction(s, { type: 'armut-answer', seat: 1, accept: false });
  s = applyAction(s, { type: 'armut-answer', seat: 2, accept: true });
  return applyAction(s, { type: 'armut-return', seat: 2, cards: back });
}
const play = (s: GameState, ids: string) => ids.split(' ').reduce((x, card) => applyAction(x, { type: 'play', seat: x.turn!, card }), s);
const has = (h: readonly Card[], id: string) => h.some((c) => sameCard(c, parseCardId(id)));

describe('Armut in den Probeverteilungen', () => {
  it('Gegner: der Arme hat nur den zurückgegebenen Trumpf, der Mitnehmer ist stark', () => {
    const deals = sampleDeals(start(), 3, 100, createRng(1));
    expect(deals).toHaveLength(100);
    for (const d of deals) {
      expect(d.map((h) => h.length)).toEqual([12, 12, 12, 12]);
      expect(trumps(d[0]!)).toBe(1);
      expect(trumps(d[2]!)).toBeGreaterThanOrEqual(10);
    }
  });

  it('nach dem gespielten Trumpf hat der Arme keinen mehr', () => {
    const s = play(start(), 'kreuz-A-2 kreuz-K-2 karo-A-2 kreuz-9-2 karo-K-1 karo-10-2 karo-D-2 herz-D-1');
    for (const d of sampleDeals(s, 3, 50, createRng(2))) expect(trumps(d[0]!)).toBe(0);
  });

  it('Mitnehmer und Armer kennen die Karten, die sie selbst weitergegeben haben', () => {
    for (const d of sampleDeals(start(), 2, 50, createRng(3))) {
      for (const id of ['kreuz-A-2', 'kreuz-10-1', 'herz-9-1', 'karo-D-2']) expect(has(d[0]!, id)).toBe(true);
      expect(trumps(d[0]!)).toBe(1);
    }
    for (const d of sampleDeals(start(), 0, 50, createRng(4))) for (const id of ['karo-9-2', 'kreuz-D-2', 'karo-A-1']) expect(has(d[2]!, id)).toBe(true);
  });

  it('mehr zurückgegebene Trümpfe als angenommen: es gibt trotzdem immer Verteilungen', () => {
    let s = start(['herz-D-2', 'karo-10-1', 'karo-9-1', 'karo-D-2']);
    const rng = createRng(5);
    while (s.phase === 'playing') {
      expect(sampleDeals(s, 3, 5, rng).length).toBeGreaterThan(0);
      expect(sampleDeals(s, 1, 5, rng).length).toBeGreaterThan(0);
      s = applyAction(s, { type: 'play', seat: s.turn!, card: cardId(legalPlays(s)[0]!) });
    }
  });

  it('tills Spiel: gegen „keine 90“ des Mitnehmers kein Kontra mit sechs Trümpfen', () => {
    let s = play(start(), 'kreuz-A-2 kreuz-K-2 karo-A-2 kreuz-9-2');
    s = applyAction(s, { type: 'announce', seat: 2, level: 're-kontra' });
    s = applyAction(s, { type: 'announce', seat: 2, level: 'keine90' });
    s = play(s, 'karo-K-1 karo-10-2 karo-D-2 herz-D-1 herz-A-1 karo-10-1 herz-9-2 herz-K-1 karo-9-1');
    expect(s.turn).toBe(3);
    expect(partyWinChance(s, 3, 400, createRng(6))!).toBeLessThan(0.65);
    for (let seed = 1; seed <= 3; seed++) expect(botAction(s, 3, 'profi', createRng(seed))!.type).toBe('play');
  });
});
