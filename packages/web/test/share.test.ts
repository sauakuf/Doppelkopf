import { describe, expect, it } from 'vitest';
import { type GameState, type Seat, applyAction, simpleBotAction } from '@doppelkopf/engine';
import { type Table, actorOf, advance, newTable } from '../src/useTable';
import { decodeShared, encodeShared, sharedFromTable, tableFromShared } from '../src/share';

const step = (g: GameState) => applyAction(g, simpleBotAction(g, actorOf(g) as Seat)!);
function playSteps(t: Table, n: number): Table {
  let g = t.game;
  for (let i = 0; i < n && g.phase !== 'finished'; i++) g = step(g);
  return { ...t, game: g };
}

describe('Spiel teilen', () => {
  it('Code hin und zurück: ab der Stelle weiter oder von vorn', async () => {
    const t = playSteps(newTable('Du', 4, 77, { levels: ['schwer', 'leicht', 'mittel'] }), 20);
    const code = await encodeShared(sharedFromTable(t));
    expect(code.startsWith('DOKO1:')).toBe(true);
    expect(code.length).toBeLessThan(1300);
    const g = await decodeShared(`Schau mal: ${code} !`);
    const here = tableFromShared(g, 'here');
    expect(here.game.actions).toEqual(t.game.actions);
    expect(here.game.hands).toEqual(t.game.hands);
    expect(here.human).toBe(t.human);
    expect(here.session.replay).toBe(true);
    const start = tableFromShared(g, 'start');
    expect(start.game.actions).toHaveLength(0);
    expect(start.game.initialHands).toEqual(t.game.initialHands);
    // Computer behalten Name und Stufe auf ihrem Platz.
    for (const seat of [0, 1, 2, 3] as Seat[]) {
      if (seat === t.human) continue;
      const a = t.session.players[t.next.seatPlayers[seat]!]!;
      const b = here.session.players[here.next.seatPlayers[seat]!]!;
      expect([b.name, b.level]).toEqual([a.name, a.level]);
    }
  });

  it('ein nachgespieltes Spiel endet nach diesem einen Spiel', async () => {
    const t = playSteps(newTable('Du', 4, 78), 1000);
    const g = await decodeShared(await encodeShared(sharedFromTable(t)));
    const done = advance(tableFromShared(g, 'here'), 1);
    expect(done.session.finished).toBe(true);
  });

  it('lehnt kaputte Codes verständlich ab', async () => {
    await expect(decodeShared('hallo')).rejects.toThrow('Kein Spielcode');
    await expect(decodeShared('DOKO1:abc')).rejects.toThrow();
  });
});

describe('Teilen: Text für Menschen', () => {
  it('beschreibt Spielart, Ergebnis und Computer, der Code bleibt einfügbar', async () => {
    const { describeShared } = await import('../src/share');
    const t = playSteps(newTable('Du', 4, 79, { levels: ['schwer', 'mittel', 'leicht'] }), 1000);
    const g = sharedFromTable(t);
    const text = describeShared(g);
    expect(text).toMatch(/^Doppelkopf: /);
    expect(text).toMatch(/Punkte/);
    expect(text).toContain(`${t.session.players[1]!.name} (schwer)`);
    const back = await decodeShared(`${text}\n\n${await encodeShared(g)}`);
    expect(back.actions).toEqual(g.actions);
    // Ältere Nachrichten sprechen noch von Augen, gelesen wird nur der Code.
    const old = await decodeShared(`${text.replaceAll('Punkte', 'Augen')}\n\n${await encodeShared(g)}`);
    expect(old.actions).toEqual(g.actions);
  });
});
