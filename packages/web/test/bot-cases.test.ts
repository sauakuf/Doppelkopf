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

  it('Armut-Rückgabe: frei werden, also möglichst wenige Fehlfarben behalten', async () => {
    const g = await decodeShared(readFileSync(new URL('./fixtures/till-armut4-rueckgabe.txt', import.meta.url), 'utf8'));
    let s = createGame(g.config, g.hands.map((h) => h.map(parseCardId)));
    for (const a of g.actions) {
      if (s.phase === 'armut-rueckgabe') break;
      s = applyAction(s, a);
    }
    const a = botAction(s, 2, 'schwer', createRng(1));
    expect(a).toMatchObject({ type: 'armut-return' });
    const back = (a as { cards: string[] }).cards;
    // Kreuz König und Kreuz 10 zurück: Kreuz ist danach frei; dazu Herz 9 und der kleinste Trumpf.
    expect(back.filter((c) => c.startsWith('kreuz')).length).toBe(2);
    expect(back.filter((c) => c.startsWith('karo-9')).length).toBe(1);
  });
});


describe('Spielanalyse in Tills Spielen', () => {
  it('Hochzeit, Stich 1: eigenen Stich mit Karo 10 holen ist kein Fehler (der Hochzeiter spielt danach den Partner frei)', async () => {
    const { reviewPlays, applyActions } = await import('@doppelkopf/engine');
    const g = await decodeShared(readFileSync(new URL('./fixtures/till-hochzeit-analyse.txt', import.meta.url), 'utf8'));
    const game = applyActions(createGame(g.config, g.hands.map((h) => h.map(parseCardId))), g.actions);
    const r = reviewPlays(game, g.human, 60);
    expect(r.find((x) => x.trick === 1)).toBeUndefined();
    for (const x of r) expect(x.loss).toBeLessThan(20);
  }, 60000);

  it('Bubensolo, Stich 3: erst das blanke Pik Ass, dann Karo König (kein Tipp gegen das Ass)', async () => {
    const { reviewPlays, applyActions } = await import('@doppelkopf/engine');
    const g = await decodeShared(readFileSync(new URL('./fixtures/till-bubensolo-pik-ass.txt', import.meta.url), 'utf8'));
    const game = applyActions(createGame(g.config, g.hands.map((h) => h.map(parseCardId))), g.actions);
    const r = reviewPlays(game, g.human, 150);
    // Auch die Reihenfolge Trumpf ziehen, Asse, König ist gleich gut: in den ersten vier Stichen kein Tipp.
    expect(r.filter((x) => x.trick <= 4)).toEqual([]);
    // Karo 9 in Stich 5 holt die Asse nicht heraus, der König schon.
    expect(r.find((x) => x.trick === 5)?.best).toMatch(/^karo-K/);
  }, 60000);

  it('Bubensolo, Stich 3: auch der Tipp-Knopf (schwer und profi) nennt nicht den Karo König', async () => {
    const s = await before('till-bubensolo-pik-ass.txt', 8);
    expect(s.turn).toBe(2);
    for (const level of ['schwer', 'profi'] as const) {
      for (let r = 0; r < 3; r++) {
        const a = botAction(s, 2, level, createRng(30 + r));
        // Pik Ass oder erst noch Trumpf ziehen (Kreuz Bube) liegen fast gleichauf.
        expect((a as { card: string }).card).toMatch(/^(pik-A|kreuz-B)/);
      }
    }
  });
});
