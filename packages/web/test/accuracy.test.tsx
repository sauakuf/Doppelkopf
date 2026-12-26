import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { type MasterCompare, type SessionState, applyAction, createReport, simpleBotAction, type Seat, replayReport, cardId } from '@doppelkopf/engine';
import { type GameAccuracy, REFERENCES, combine, gainText, gameKey, ratedGames, summarize } from '../src/accuracy';
import { AccuracyLine, SessionAccuracyView } from '../src/components/Accuracy';
import { actorOf, newTable } from '../src/useTable';

const plain = (el: React.ReactElement) => renderToStaticMarkup(el).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const text = (score: GameAccuracy | null | undefined) => plain(<AccuracyLine score={score} end={{ eyes: 140, goal: 121 }} open onOpen={() => {}} onShow={() => {}} />);
const same: MasterCompare = { trick: 1, played: 'pik-9-1', best: null, loss: 0, eyes: 0 };
const other = (trick: number, loss: number | null, eyes = loss === null ? null : loss * 20): MasterCompare => ({ trick, played: 'pik-A-1', best: 'herz-10-1', loss, eyes });

describe('Genauigkeit in der Abrechnung', () => {
  it('zählt nur Karten mit einer Wahl, gleich gute zählen mit', () => {
    const a = summarize([same, same, other(3, 0.3), other(5, 0.9), other(8, 0)], 12);
    expect(a).toMatchObject({ cards: 12, choices: 5, same: 2, good: 10 });
    const t = text(a);
    expect(t).toContain('Genauigkeit: 60 % (3 von 5 Karten so gut wie der Meister)');
    expect(t).toContain('Etwa 24 Punkte und 1,2 Spielpunkte weniger als mit den Karten des Meisters');
    expect(t).toContain('Was der Meister anders gespielt hätte: 3 Karten, davon 1 gleich gut');
    expect(t).toContain('Stich 5: Herz 10 statt Pik Ass im Schnitt 18 Punkte mehr, statt 140 also etwa 158, das wäre keine 90');
    expect(t).toContain('Stich 8: Herz 10 statt Pik Ass gleich gut');
  });
  it('nicht schätzbare Karten zählen nicht als gleich gut', () => {
    const a = summarize([other(2, null)], 12);
    expect(a.good).toBe(11);
    expect(text(a)).toContain('nicht zu schätzen');
  });
  it('ohne Abweichung keine Liste', () => {
    const t = text(summarize([same], 12));
    expect(t).toContain('100 % (1 von 1 Karten');
    expect(t).toContain('Kein Spielpunkt schlechter');
    expect(t).not.toContain('anders gespielt');
  });
  it('sagt, dass gerechnet wird, und zeigt ohne Ergebnis nichts', () => {
    expect(text(undefined)).toContain('Genauigkeit wird gerechnet …');
    expect(text(null).trim()).toBe('');
  });
});

describe('Was die andere Karte gebracht hätte', () => {
  const gain = (eyes: number, loss: number, end: number, goal = 121) => gainText(other(3, loss, eyes), { eyes: end, goal });
  it('rechnet auf das Endergebnis und nennt nur erreichte Stufen', () => {
    expect(gain(15, 1, 140)).toBe('im Schnitt 15 Punkte mehr, statt 140 also etwa 155, das wäre keine 90');
    expect(gain(10, 1, 140)).toBe('im Schnitt 10 Punkte mehr, statt 140 also etwa 150');
    expect(gain(12, 1, 112)).toBe('im Schnitt 12 Punkte mehr, statt 112 also etwa 124, das würde zum Sieg reichen');
    expect(gain(12, 1, 80)).toBe('im Schnitt 12 Punkte mehr, statt 80 also etwa 92, das wäre nicht mehr unter 90');
    // Eigene Absage „keine 90“: 151 ist zugleich die Gewinngrenze.
    expect(gain(12, 1, 145, 151)).toContain('das würde zum Sieg reichen');
    expect(gain(20, 1, 232)).toContain('im Schnitt 8 Punkte mehr, statt 232 also etwa 240');
  });
  it('erklärt Karten, die Spielpunkte kosten, aber kaum Augen', () => {
    expect(gain(-2, 0.5, 140)).toBe('im Schnitt 2 Punkte weniger, aber öfter Sonderpunkte oder eine Gewinnstufe (etwa 0,5 Spielpunkte)');
    expect(gain(-0.3, 0.5, 140)).toBe('kaum mehr Punkte, aber öfter Sonderpunkte oder eine Gewinnstufe (etwa 0,5 Spielpunkte)');
    expect(gain(1, 0.8, 140)).toBe('im Schnitt 1 Punkt mehr, statt 140 also etwa 141, dazu öfter Sonderpunkte oder eine Gewinnstufe (etwa 0,8 Spielpunkte)');
    expect(gain(3, 0.01, 140)).toBe('gleich gut, im Schnitt 3 Punkte mehr');
    expect(gain(0, 0, 140)).toBe('gleich gut');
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
    expect(t).toContain('Genauigkeit: 40 % (2 von 5 Karten so gut wie der Meister)');
    expect(t).toContain('Du 40 % −0,7');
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
