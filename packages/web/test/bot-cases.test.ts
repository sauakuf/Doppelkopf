import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { type GameState, applyAction, botAction, createGame, createRng, legalPlays, parseCardId, tableRules } from '@doppelkopf/engine';
import { decodeShared } from '../src/share';

/** Spielt ein geteiltes Spiel bis vor den `n`-ten Kartenzug (0-basiert) nach. */
async function before(file: string, n: number): Promise<GameState> {
  const g = await decodeShared(readFileSync(new URL(`./fixtures/${file}`, import.meta.url), 'utf8'));
  let s = createGame(g.config, g.hands.map((h) => h.map(parseCardId)));
  let plays = 0;
  for (const a of g.actions) {
    if (a.type === 'play' && plays++ === n) break;
    s = applyAction(s, a);
  }
  return s;
}

describe('Fälle aus Tills Spielen', () => {
  it('Hochzeit, Stich 2: keine Dulle vorlegen, wenn der Gegner dahinter die zweite haben kann', async () => {
    const s = await before('till-hochzeit-dulle.txt', 5); // Computer 3 ist an der Reihe
    expect(s.turn).toBe(1);
    const faces = legalPlays(s);
    expect(faces.some((c) => c.suit === 'herz' && c.rank === '10')).toBe(true);
    expect(tableRules(s, 1, faces).some((c) => c.suit === 'herz' && c.rank === '10')).toBe(false);
    for (let r = 0; r < 3; r++) {
      const a = botAction(s, 1, 'schwer', createRng(10 + r));
      expect(a).toMatchObject({ type: 'play' });
      expect((a as { card: string }).card.startsWith('herz-10')).toBe(false);
    }
  });

  it('Stich 11: die Dulle jetzt legen, weil im letzten Stich die erste Dulle gewinnt', async () => {
    const s = await before('till-dulle-vorletzter.txt', 42); // Computer 2 ist an der Reihe
    expect(s.turn).toBe(3);
    for (let r = 0; r < 3; r++) {
      const a = botAction(s, 3, 'schwer', createRng(20 + r));
      expect((a as { card: string }).card.startsWith('herz-10')).toBe(true);
    }
  });
});
