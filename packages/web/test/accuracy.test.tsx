import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { type MasterCompare, type SessionState, applyAction, createReport, simpleBotAction, type Seat, replayReport, cardId } from '@doppelkopf/engine';
import { type Accuracy, REFERENCES, combine, gameKey, ratedGames, summarize } from '../src/accuracy';
import { AccuracyLine, SessionAccuracyView } from '../src/components/Accuracy';
import { actorOf, newTable } from '../src/useTable';

const plain = (el: React.ReactElement) => renderToStaticMarkup(el).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const text = (score: Accuracy | null | undefined) => plain(<AccuracyLine score={score} onShow={() => {}} />);
const same: MasterCompare = { trick: 1, played: 'pik-9-1', best: null, loss: 0 };
const other = (trick: number, loss: number): MasterCompare => ({ trick, played: 'pik-A-1', best: 'herz-10-1', loss });

describe('Genauigkeit in der Abrechnung', () => {
  it('zeigt Prozent, Spielpunkte im Schnitt und die teuerste Karte', () => {
    const t = text(summarize([same, same, other(3, 0.3), other(5, 0.9)]));
    expect(t).toContain('Genauigkeit: 50 % (2 von 4 Karten wie der Meister)');
    expect(t).toContain('Im Schnitt 0,30 Spielpunkte je Karte schlechter als der Meister, zusammen etwa 1,2');
    expect(t).toContain('Teuerste Karte: Stich 5, Pik Ass statt Herz 10 (etwa 0,9 Spielpunkte)');
  });
  it('nennt keine teuerste Karte, wenn nichts klar gekostet hat', () => {
    const t = text(summarize([same, other(2, 0.1)]));
    expect(t).toContain('0,05 Spielpunkte');
    expect(t).not.toContain('Teuerste');
    expect(text(summarize([same]))).toContain('100 % (1 von 1 Karte wie der Meister)');
    expect(text(summarize([same]))).toContain('Im Schnitt so gut wie der Meister');
  });
  it('sagt, dass gerechnet wird, und zeigt ohne Ergebnis nichts', () => {
    expect(text(undefined)).toContain('Genauigkeit wird gerechnet …');
    expect(text(null).trim()).toBe('');
  });
});

describe('Genauigkeit am Rundenende', () => {
  const all = combine([
    { game: 1, accuracy: summarize([same, other(3, 0.3)]) },
    { game: 4, accuracy: summarize([same, same, other(5, 0.9), same, same, same]) },
  ]);
  it('fasst alle Spiele zusammen, jede Karte zählt gleich viel', () => {
    expect(all).toMatchObject({ total: 8, same: 6, worst: { game: 4, trick: 5 } });
    expect(all.lost).toBeCloseTo(1.2);
  });
  it('ordnet den Spieler zwischen den Computerstärken ein', () => {
    const t = plain(<SessionAccuracyView x={{ done: 2, games: 2, accuracy: all }} />);
    expect(t).toContain('Genauigkeit: 75 % (6 von 8 Karten wie der Meister)');
    expect(t).toContain('Teuerste Karte: Spiel 4, Stich 5,');
    expect(t).toContain('Du 75 % −0,15');
    const order = ['Meister', 'Könner', 'Geübt', 'Einsteiger'].map((l) => t.indexOf(` ${l} `, t.indexOf('Punkte je Karte')));
    expect(order.every((i) => i > 0)).toBe(true);
    expect(REFERENCES.every((r) => r.share > 0 && r.share <= 1)).toBe(true);
  });
  it('zeigt den Fortschritt, bis alle Spiele gerechnet sind', () => {
    expect(plain(<SessionAccuracyView x={{ done: 1, games: 3, accuracy: all }} />)).toContain('(1 von 3 Spielen)');
    expect(plain(<SessionAccuracyView x={{ done: 0, games: 0, accuracy: combine([]) }} />).trim()).toBe('');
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
