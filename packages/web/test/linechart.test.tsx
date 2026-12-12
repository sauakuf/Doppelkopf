import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { RATING_START, applyAction, simpleBotAction } from '@doppelkopf/engine';
import { SERIES_STYLES, LineChart, markerPath, valueAt } from '../src/components/LineChart';
import { historySeries, HistoryView } from '../src/components/HistoryView';
import { ratingSeries, RatingChart } from '../src/components/RatingView';
import { type ArchivedRound, archiveEntry } from '../src/persist';
import { actorOf, advance, newTable, toggleQuit, resolveVote, type Table } from '../src/useTable';

const lastY = (pts: readonly { y: number }[]) => pts[pts.length - 1]!.y;

describe('Linien-Diagramm', () => {
  it('jede Linie hat eigene Farbe, Strichart und Markerform', () => {
    expect(new Set(SERIES_STYLES.map((s) => s.color)).size).toBe(SERIES_STYLES.length);
    expect(new Set(SERIES_STYLES.map((s) => s.dash)).size).toBe(SERIES_STYLES.length);
    expect(new Set(SERIES_STYLES.map((s) => s.marker)).size).toBe(SERIES_STYLES.length);
    for (const s of SERIES_STYLES) expect(markerPath(s.marker, 10, 10, 3)).toMatch(/^M.*Z$/);
  });

  it('valueAt: letzter Punkt an oder vor x', () => {
    const pts = [{ x: 1, y: 5 }, { x: 3, y: 7 }];
    expect(valueAt(pts, 0)).toBeNull();
    expect(valueAt(pts, 2)!.y).toBe(5);
    expect(valueAt(pts, 3)!.y).toBe(7);
  });

  it('zeichnet je Linie einen Pfad und eine Legende mit Ausblende-Knöpfen', () => {
    const html = renderToStaticMarkup(
      <LineChart
        series={[
          { id: 'a', name: 'Du', mine: true, points: [{ x: 0, y: 0 }, { x: 1, y: 3 }] },
          { id: 'b', name: 'Anna', points: [{ x: 0, y: 0 }, { x: 1, y: -3 }] },
        ]}
        xCount={2}
        baseline={0}
        label="Test"
        xLabel={String}
        fmt={String}
      />,
    );
    expect(html.match(/class="line"/g)).toHaveLength(2);
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain(`stroke-dasharray="${SERIES_STYLES[1].dash}"`);
    expect(html).toContain('Zuletzt: Du 3, Anna -3');
  });
});

describe('Punkteverlauf aller Plätze', () => {
  const round = (day: number, names: string[], totals: number[], extra: Partial<ArchivedRound> = {}): ArchivedRound => ({
    endedAt: new Date(2026, 11, day).toISOString(),
    games: 2,
    endedEarly: false,
    players: names.map((name, i) => ({ name, total: totals[i]! })),
    ...extra,
  });

  it('Endstand jeder Linie = Summe der Rundenergebnisse, auch ohne Einzelspiele', () => {
    const rounds = [
      round(1, ['Du', 'Anna', 'Ben', 'Cem'], [4, -2, -2, 0]), // alt: nur Summen
      round(2, ['Du', 'Anna', 'Ben', 'Cem'], [1, 1, -1, -1], { me: [{ mode: 'normal', won: true, points: 2, announced: false }, { mode: 'normal', won: false, points: -1, announced: false }] }),
      round(3, ['Du', 'Anna', 'Ben', 'Cem'], [-3.5, 3, 1.5, -1], { scores: [[-2, 2, 2, -2], [-1, 1, -1, 1]] }), // Strafen nur in den Summen
    ];
    const { series, xCount, xLabels } = historySeries(rounds);
    expect(series.map((s) => s.name)).toEqual(['Du', 'Anna', 'Ben', 'Cem']);
    expect(series.map((s) => lastY(s.points))).toEqual([1.5, 2, -1.5, -2]);
    expect(xCount).toBe(1 + 1 + 2 + 2);
    expect(xLabels[3]).toContain('Spiel 2');
    // Runde 2: Du hat einen Zwischenpunkt, die anderen nur den Rundenschluss.
    expect(series[0]!.points.map((p) => p.x)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(series[1]!.points.map((p) => p.x)).toEqual([0, 1, 3, 4, 5]);
    expect(series[0]!.mine).toBe(true);
  });

  it('wechselnde Namen (Computer): „Mitspieler n“, der Name steht im Tooltip-Zusatz', () => {
    const { series } = historySeries([round(1, ['Du', 'Kluger Fuchs', 'Anna', 'X'], [1, 1, -1, -1]), round(2, ['Du', 'Flinker Dachs', 'Anna', 'X'], [0, 0, 0, 0])]);
    expect(series[1]!.name).toBe('Mitspieler 1');
    expect(series[1]!.points[1]!.note).toBe('Kluger Fuchs, +1');
    expect(series[2]!.name).toBe('Anna');
  });

  it('Tische mit fünf Teilnehmern bekommen eine Linie mehr', () => {
    const { series } = historySeries([round(1, ['Du', 'A', 'B', 'C'], [0, 0, 0, 0]), round(2, ['Du', 'A', 'B', 'C', 'D'], [2, -2, 0, 0, 0])]);
    expect(series).toHaveLength(5);
    expect(series[4]!.points.map((p) => p.x)).toEqual([0, 2]);
  });

  it('rendert alle Linien im Verlauf-Reiter', () => {
    const html = renderToStaticMarkup(<HistoryView archive={[round(1, ['Du', 'A', 'B', 'C'], [3, -1, -1, -1])]} />);
    expect(html.match(/class="line"/g)).toHaveLength(4);
    expect(html).toContain('chart-legend');
  });
});

describe('Archiv: Punkte je Spiel und Platz', () => {
  it('Zeilensummen ergeben die Endstände (ohne Strafen)', () => {
    let t: Table = newTable('Du', 4, 31);
    const play = (x: Table) => {
      let g = x.game;
      for (let i = 0; i < 1000 && g.phase !== 'finished'; i++) g = applyAction(g, simpleBotAction(g, actorOf(g)!)!);
      return { ...x, game: g };
    };
    t = advance(play(t), 1);
    t = resolveVote(advance(toggleQuit(play(t)), 2), ['sofort']);
    expect(t.session.finished).toBe(true);
    const a = archiveEntry(t.session);
    expect(a.scores).toHaveLength(t.session.games.length);
    const penalty = t.session.players.map((_, i) => t.session.penalties.filter((p) => p.player === i).reduce((s, p) => s + p.points, 0));
    a.players.forEach((p, i) => expect(a.scores!.reduce((s, row) => s + row[i]!, 0) + penalty[i]!).toBeCloseTo(p.total));
    for (const row of a.scores!) expect(row.reduce((s, v) => s + v, 0)).toBe(0);
  });
});

describe('Rangverlauf mehrerer Spieler', () => {
  const history = {
    Du: [{ t: '2026-12-01T10:00:00Z', r: 125 }, { t: '2026-12-03T10:00:00Z', r: 121 }],
    'Computer (stark)': [{ t: '2026-12-01T10:00:00Z', r: 118 }, { t: '2026-12-02T10:00:00Z', r: 122 }],
    Neu: [{ t: '2026-12-03T10:00:00Z', r: 117 }],
  };
  const players = [{ id: 'Du', name: 'Du', mine: true }, { id: 'Computer (stark)', name: 'Computer (stark)' }, { id: 'Neu', name: 'Neu' }];

  it('gemeinsame Zeitachse; jede Linie startet eine Stelle vor ihrer ersten Runde bei 120', () => {
    const { series, xCount, xLabels } = ratingSeries(history, players);
    expect(xCount).toBe(4);
    expect(xLabels[0]).toBe('Start');
    expect(series[0]!.points).toEqual([{ x: 0, y: RATING_START }, { x: 1, y: 125 }, { x: 3, y: 121 }]);
    expect(series[1]!.points.map((p) => p.x)).toEqual([0, 1, 2]);
    expect(series[2]!.points).toEqual([{ x: 2, y: RATING_START }, { x: 3, y: 117 }]);
  });

  it('zeigt alle Linien und den eigenen Rangwert', () => {
    const html = renderToStaticMarkup(<RatingChart history={history} players={players} label="Rangwerte" />);
    expect(html.match(/class="line"/g)).toHaveLength(3);
    expect(html).toContain('Dein Rangwert: <b>121,0</b>');
    expect(renderToStaticMarkup(<RatingChart history={{}} players={players} label="Rangwerte" />)).toContain('noch keine Runde');
  });
});
