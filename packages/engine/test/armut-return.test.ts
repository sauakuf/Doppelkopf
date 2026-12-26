import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, type GameState, type Seat, applyAction, botAction, createGame, createRng, defaultConfig } from '../src/index.js';
import { handsWith } from './helpers.js';

const ARM = 'karo-K-1 karo-9-1 karo-B-1 kreuz-A-1 kreuz-10-1 kreuz-9-1 pik-A-1 pik-10-1 pik-9-2 herz-A-1 herz-K-1 herz-9-1';
const TRUMPF = 'herz-10-1 herz-10-2 kreuz-D-1 kreuz-D-2 pik-D-1 herz-D-1 kreuz-B-1';

/** Platz 1 ist arm, Platz 0 nimmt mit und steht vor der Rückgabe von drei Karten. */
function beforeReturn(dealer: Seat, fehl: string): GameState {
  let s = createGame(defaultConfig(dealer, { ...DEFAULT_RULES, pflichtsolo: false }), handsWith({ 0: `${TRUMPF} ${fehl}`, 1: ARM }));
  while (s.phase === 'reservations') s = applyAction(s, { type: 'declare', seat: s.turn!, reservation: { type: s.turn === 1 ? 'armut' : 'gesund' } });
  s = applyAction(s, { type: 'armut-give', seat: 1, cards: ['karo-K-1', 'karo-9-1', 'karo-B-1'] });
  while (s.phase === 'armut-angebot') s = applyAction(s, { type: 'armut-answer', seat: s.turn!, accept: s.turn === 0 });
  return s;
}

const returned = (s: GameState) => [...(botAction(s, 0, 'profi', createRng(1)) as { cards: string[] }).cards].sort();

describe('Rückgabe bei der Armut: Fehl-Ass und eigenes Aufspiel', () => {
  // Pik Ass blank, je zwei Kreuz und Herz: Mit dem Ass zurück bleibt eine Farbe auf der Hand, ohne es zwei.
  const FEHL = 'pik-A-2 kreuz-K-1 kreuz-9-2 herz-K-2 herz-9-2';

  it('mit eigenem Aufspiel: behält das Ass und spielt es auf', () => {
    let s = beforeReturn(3, FEHL);
    const back = returned(s);
    expect(back).toHaveLength(3);
    expect(back).not.toContain('pik-A-2');
    s = applyAction(s, botAction(s, 0, 'profi', createRng(1))!);
    expect(s.turn).toBe(0);
    while (s.currentTrick!.plays.length === 0) s = applyAction(s, botAction(s, 0, 'profi', createRng(1))!);
    expect(s.currentTrick!.plays[0]!.card).toMatchObject({ suit: 'pik', rank: 'A' });
  });

  it('ohne eigenes Aufspiel: Das Ass geht zurück, um in zwei Farben frei zu werden', () => {
    expect(returned(beforeReturn(2, FEHL))).toContain('pik-A-2');
  });

  it('nur drei Fehlkarten: Das Ass geht mit zurück, es wird kein Trumpf mehr abgegeben', () => {
    expect(returned(beforeReturn(3, 'pik-A-2 kreuz-A-2 herz-K-2 herz-B-1 pik-B-1'))).toEqual(['herz-K-2', 'kreuz-A-2', 'pik-A-2']);
  });
});
