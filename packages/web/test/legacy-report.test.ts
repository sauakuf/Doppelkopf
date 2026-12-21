import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type GameState, type Seat, SEATS, applyAction, botAction } from '@doppelkopf/engine';
import { advance, newOnlineTable } from '../src/useTable';
import { archiveEntry } from '../src/persist';
import {
  archivedToLegacy,
  dateFromLegacyFilename,
  formatLegacy,
  legacyFilename,
  legacyScores,
  legacyToArchived,
  parseLegacy,
  sessionToLegacy,
} from '../src/legacy-report';

const sample = readFileSync(new URL('./fixtures/legacy-spielbericht.txt', import.meta.url), 'utf8');

function playedSession(games: number) {
  let t = newOnlineTable(['Till', 'Anna'], 1, 11);
  for (let n = 0; n < games; n++) {
    let g: GameState = t.game;
    for (let i = 0; i < 400 && g.phase !== 'finished'; i++) {
      const a = SEATS.map((x) => botAction(g, x as Seat, 'leicht')).find(Boolean)!;
      g = applyAction(g, a);
    }
    t = advance({ ...t, game: g }, 5 + n);
  }
  return t.session;
}

describe('Legacy-Spielbericht', () => {
  it('liest den Bericht des alten Programms und schreibt ihn gleich wieder', () => {
    const r = parseLegacy(sample);
    expect(r.players).toEqual(['Gollum', 'Meister', 'Obernudel', 'Toaster']);
    expect(r.rows).toHaveLength(16);
    expect(r.rows[1]).toEqual({ punkte: 2, spiel: 'Reines Farbsolo Pik', standing: [0, 8, -4, -4] });
    expect(r.totals).toEqual([14, 10, -40, 16]);
    expect(legacyScores(r)[1]).toEqual([-2, 6, -2, -2]);
    expect(formatLegacy(r)).toBe(sample);
  });

  it('bringt ihn in den Verlauf und von dort unverändert zurück', () => {
    const r = parseLegacy(sample);
    const a = legacyToArchived(r, 1, new Date(2024, 11, 12, 21, 46, 18));
    expect(a.players.map((p) => p.name)).toEqual(['Du', 'Gollum', 'Obernudel', 'Toaster']);
    expect(a.players[0]!.total).toBe(10);
    expect(a.games).toBe(16);
    expect(a.me![1]).toMatchObject({ mode: 'solo-solist', won: true, points: 6 });
    expect(a.me![0]).toMatchObject({ mode: null, won: true, points: 2 });
    // Zurück: dieselben Zahlen, nur steht der eigene Name vorn.
    const back = archivedToLegacy(a)!;
    expect(back.players).toEqual(['Meister', 'Gollum', 'Obernudel', 'Toaster']);
    expect(back.totals).toEqual([10, 14, -40, 16]);
    expect(back.rows.map((row) => row.spiel)).toEqual(r.rows.map((row) => row.spiel));
    expect(back.rows.map((row) => row.punkte)).toEqual(r.rows.map((row) => row.punkte));
    expect(back.rows[1]!.standing).toEqual([8, 0, -4, -4]);
  });

  it('meldet Texte, die kein Legacy-Bericht sind', () => {
    expect(() => parseLegacy('Spiel;Spielart;A;B;C;D\n1;Normalspiel;1;1;-1;-1')).toThrow(/kein Legacy-Spielbericht/);
    expect(() => parseLegacy('Punkte\tSolo\tA\tB\tC\tD\n2\tGesund\t2\t2\t-2\n')).toThrow(/Zeile 2/);
  });

  it('schreibt eine gespielte Runde mit laufendem Stand und Summenzeile', () => {
    const s = playedSession(4);
    const text = formatLegacy(sessionToLegacy(s, 'Till', 0));
    const lines = text.trimEnd().split('\n');
    expect(lines[0]).toBe(`Punkte\tSolo\tTill\tAnna\t${s.players[2]!.name}\t${s.players[3]!.name}`);
    const played = s.games.filter((g) => g.report.contract.type !== 'geschmissen');
    const last = lines[lines.length - 1]!.split('\t');
    expect(last[1]).toBe('');
    expect(last.slice(2).map(Number)).toEqual(s.totals);
    // Wieder eingelesen ergibt sich dieselbe Punkteverteilung je Spiel.
    const r = parseLegacy(text);
    expect(r.rows.filter((row) => row.punkte !== null)).toHaveLength(played.length);
    const per = played.map((g) => {
      const row = s.players.map(() => 0);
      g.seatPlayers.forEach((p, seat) => (row[p]! += g.report.result.scores[seat]!));
      return row;
    });
    expect(legacyScores(r).slice(0, played.length)).toEqual(per);
    // Und aus dem Archiv kommt derselbe Text (bis auf den eigenen Namen).
    expect(formatLegacy(archivedToLegacy(archiveEntry(s))!)).toBe(formatLegacy(sessionToLegacy(s, 'Du', 0)));
  });

  it('Dateiname wie beim alten Programm', () => {
    const d = new Date(2024, 11, 12, 21, 46, 18);
    expect(legacyFilename(d, true)).toBe('Spielbericht-2024_12_12-21_46_18-Internet.txt');
    expect(dateFromLegacyFilename('Spielbericht-2024_12_12-21_46_18-Internet.txt')?.getTime()).toBe(d.getTime());
  });
});
