import { describe, expect, it } from 'vitest';
import { type GameState, type Seat, SEATS, applyAction, botAction } from '@doppelkopf/engine';
import { advance, newOnlineTable } from '../src/useTable';
import { roundReportCsv, roundReportText } from '../src/round-report';

describe('Rundenbericht', () => {
  it('listet jedes Spiel und den Endstand', () => {
    let t = newOnlineTable(['Till', 'Anna'], 1, 11);
    for (let n = 0; n < 2; n++) {
      let g: GameState = t.game;
      for (let i = 0; i < 300 && g.phase !== 'finished'; i++) {
        const a = SEATS.map((x) => botAction(g, x as Seat, 'leicht')).find(Boolean)!;
        g = applyAction(g, a);
      }
      t = advance({ ...t, game: g }, 5 + n);
    }
    const s = t.session;
    const text = roundReportText(s, 'Ich', 0);
    expect(text).toContain('Endstand:');
    expect(text.split('\n').filter((l) => /^\d+\. .*Stand:/.test(l))).toHaveLength(s.games.length);
    const csv = roundReportCsv(s, 'Ich', 0).split('\n');
    expect(csv[0]).toBe(`Spiel;Spielart;Gewinner;Augen Re;Augen Kontra;Ich;Anna;${s.players[2]!.name};${s.players[3]!.name}`);
    expect(csv).toHaveLength(s.games.length + 2);
  });
});
