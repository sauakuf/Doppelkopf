import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, type GameState, type Seat, applyAction, cardId, createGame, defaultConfig, reviewArmutReturn, simpleBotAction } from '../src/index.js';
import { handsWith } from './helpers.js';

const RULES = { ...DEFAULT_RULES, pflichtsolo: false };
/** Der Arme (Platz 1) gibt drei Trümpfe ab, Platz 0 nimmt mit und hat genau drei Fehlkarten in zwei Farben. */
const ARM = 'karo-K-1 karo-9-1 karo-B-1 kreuz-A-1 kreuz-10-1 kreuz-9-1 pik-A-1 pik-10-1 pik-9-2 herz-A-1 herz-K-1 herz-9-1';
const MITNEHMER = 'herz-10-1 herz-10-2 kreuz-D-1 kreuz-D-2 pik-D-1 herz-D-1 kreuz-B-1 pik-B-1 herz-B-1 pik-K-1 pik-9-1 kreuz-K-1';

/** Spielt die Armut bis zum Ende; Platz 0 gibt `back` zurück. */
function played(back: string[]): GameState {
  let s = createGame(defaultConfig(3, RULES), handsWith({ 0: MITNEHMER, 1: ARM }));
  for (const seat of [0, 1, 2, 3] as Seat[]) s = applyAction(s, { type: 'declare', seat, reservation: { type: seat === 1 ? 'armut' : 'gesund' } });
  s = applyAction(s, { type: 'armut-give', seat: 1, cards: ['karo-K-1', 'karo-9-1', 'karo-B-1'] });
  while (s.phase === 'armut-angebot') s = applyAction(s, { type: 'armut-answer', seat: s.turn!, accept: s.turn === 0 });
  s = applyAction(s, { type: 'armut-return', seat: 0, cards: back });
  while (s.phase === 'playing') s = applyAction(s, simpleBotAction(s, s.turn!)!);
  return s;
}

describe('Spielanalyse: Rückgabe bei der Armut (reviewArmutReturn)', () => {
  it('hohe Trümpfe zurückgegeben und Fehl behalten: schlägt vor, frei zu werden', () => {
    const back = ['herz-10-1', 'kreuz-D-1', 'pik-9-1'];
    const g = played(back);
    const r = reviewArmutReturn(g, 0, 60)!;
    expect(r.returned).toEqual(back);
    expect([...r.best!].sort()).toEqual(['kreuz-K-1', 'pik-9-1', 'pik-K-1']);
    expect(r.loss).toBeGreaterThanOrEqual(20);
    expect(r.frees).toEqual(['kreuz', 'pik']);
    // Der Vorschlag ist eine erlaubte Rückgabe: Das Spiel ließe sich damit genauso spielen.
    expect(() => played(r.best!)).not.toThrow();
  }, 60000);

  it('alle Fehlkarten zurückgegeben: kein besserer Vorschlag', () => {
    const back = ['pik-K-1', 'pik-9-1', 'kreuz-K-1'];
    expect(reviewArmutReturn(played(back), 0, 60)).toEqual({ returned: back, best: null, loss: 0, frees: [] });
  }, 60000);

  it('hängt nicht von den verdeckten Karten der Gegner ab', () => {
    const g = played(['herz-10-1', 'kreuz-D-1', 'pik-9-1']);
    const at = g.actions.findIndex((a) => a.type === 'armut-return');
    const [, , c, d] = g.initialHands;
    const swapped = { ...g, initialHands: [g.initialHands[0]!, g.initialHands[1]!, d!, c!], actions: g.actions.slice(0, at + 1) };
    expect(swapped.initialHands[2]!.map(cardId)).not.toEqual(c!.map(cardId));
    expect(reviewArmutReturn(swapped, 0, 30)).toEqual(reviewArmutReturn(g, 0, 30));
  }, 60000);

  it('nur für den Mitnehmer', () => {
    const g = played(['pik-K-1', 'pik-9-1', 'kreuz-K-1']);
    for (const seat of [1, 2, 3] as Seat[]) expect(reviewArmutReturn(g, seat, 10)).toBeNull();
  });
});
