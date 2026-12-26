import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { type MasterCompare, type SessionState, applyAction, createReport, simpleBotAction, type Seat, replayReport, cardId } from '@doppelkopf/engine';
import { type GameAccuracy, REFERENCES, combine, gameKey, ratedGames, summarize } from '../src/accuracy';
import { AccuracyLine, SessionAccuracyView } from '../src/components/Accuracy';
import { actorOf, newTable } from '../src/useTable';

const plain = (el: React.ReactElement) => renderToStaticMarkup(el).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const text = (score: GameAccuracy | null | undefined) => plain(<AccuracyLine score={score} onShow={() => {}} />);
const same: MasterCompare = { trick: 1, played: 'pik-9-1', best: null, loss: 0 };
const other = (trick: number, loss: number | null): MasterCompare => ({ trick, played: 'pik-A-1', best: 'herz-10-1', loss });

describe('Genauigkeit in der Abrechnung', () => {
  it('zählt von allen Karten, Karten ohne Wahl und gleich gute zählen mit', () => {
    const a = summarize([same, same, other(3, 0.3), other(5, 0.9), other(8, 0)], 12);
    expect(a).toMatchObject({ cards: 12, choices: 5, same: 2, good: 10 });
    const t = text(a);
    expect(t).toContain('Genauigkeit: 83 % (10 von 12 Karten so gut wie der Meister)');
    expect(t).toContain('Etwa 1,2 Spielpunkte schlechter als der Meister, im Schnitt 0,10 je Karte');
    expect(t).toContain('Was der Meister anders gespielt hätte: 3 Karten, davon 1 gleich gut');
    expect(t).toContain('Stich 5: Herz 10 statt Pik Ass (kostet etwa 0,9)');
    expect(t).toContain('Stich 8: Herz 10 statt Pik Ass (gleich gut)');
  });
  it('nicht schätzbare Karten zählen nicht als gleich gut', () => {
    const a = summarize([other(2, null)], 12);
    expect(a.good).toBe(11);
    expect(text(a)).toContain('(nicht zu schätzen)');
  });
  it('ohne Abweichung keine Liste', () => {
    const t = text(summarize([same], 12));
    expect(t).toContain('100 % (12 von 12 Karten');
    expect(t).toContain('Kein Spielpunkt schlechter');
    expect(t).not.toContain('anders gespielt');
  });
  it('sagt, dass gerechnet wird, und zeigt ohne Ergebnis nichts', () => {
    expect(text(undefined)).toContain('Genauigkeit wird gerechnet …');
    expect(text(null).trim()).toBe('');
  });
});

describe('Genauigkeit am Rundenende', () => {
  const all = combine([summarize([same, other(3, 0.3)], 12), summarize([same, other(5, 0.9), other(6, 0.2)], 12)]);
  it('fasst alle Spiele zusammen, jede Karte zählt gleich viel', () => {
    expect(all).toMatchObject({ cards: 24, good: 21, same: 2, choices: 5 });
    expect(all.lost).toBeCloseTo(1.4);
  });
  it('ordnet den Spieler zwischen den Computerstärken ein', () => {
    const t = plain(<SessionAccuracyView x={{ done: 2, games: 2, rated: 2, accuracy: all }} />);
    expect(t).toContain('Genauigkeit: 88 % (21 von 24 Karten so gut wie der Meister)');
    expect(t).toContain('Du 88 % −0,7');
    for (const l of ['Meister', 'Könner', 'Geübt', 'Einsteiger']) expect(t).toMatch(new RegExp(` ${l} \\d+ %`));
    expect(REFERENCES.every((r) => r.share > 0 && r.share <= 1)).toBe(true);
  });
  it('zeigt den Fortschritt, bis alle Spiele gerechnet sind', () => {
    expect(plain(<SessionAccuracyView x={{ done: 1, games: 3, rated: 1, accuracy: all }} />)).toContain('(1 von 3 Spielen)');
    expect(plain(<SessionAccuracyView x={{ done: 0, games: 0, rated: 0, accuracy: combine([]) }} />).trim()).toBe('');
  });
  it('lässt ausgesetzte, abgebrochene und nicht gespielte Spiele weg', () => {
    const g = (result: object, seatPlayers = [0, 1, 2, 3]) => ({ seatPlayers, report: { result } });
    const s = { games: [g({ scoring: 'normal' }), g({ scoring: 'normal' }, [1, 2, 3, 4]), g({ scoring: 'normal', aborted: true }), g({ scoring: 'kein-spiel' }), g({ scoring: 'solo' }, [3, 0, 1, 2])] } as unknown as SessionState;
    expect(ratedGames(s, 0).map((x) => [x.game, x.seat])).toEqual([[1, 0], [5, 1]]);
  });
  it('erkennt dasselbe Spiel am Tisch und im Bericht', () => {
    let g = newTable('Du', 4, 3).game;
    while (g.phase !== 'finished') g = applyAction(g, simpleBotAction(g, actorOf(g) as Seat)!);
    const report = createReport(g);
    const key = gameKey(report.initialHands, report.actions, 0);
    for (const x of [g, replayReport(report)]) expect(gameKey(x.initialHands.map((h) => h.map(cardId)), x.actions, 0)).toBe(key);
    expect(gameKey(report.initialHands, report.actions, 1)).not.toBe(key);
  });
});
