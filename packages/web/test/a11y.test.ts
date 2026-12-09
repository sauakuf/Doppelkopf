import { describe, expect, it } from 'vitest';
import { type GameState, applyAction, simpleBotAction } from '@doppelkopf/engine';
import { type Table, actorOf, newTable } from '../src/useTable';
import { type NewsSnapshot, spoken, tableNews, trickSummary } from '../src/a11y';
import { DEFAULT_PREFS, sanitizePrefs } from '../src/prefs';

describe('Barrierefreiheit: Meldungen für Bildschirmleser und Sprachausgabe', () => {
  it('meldet jede gelegte Karte, jeden Stich und wann du dran bist', () => {
    let t: Table = newTable('Du', 4, 11);
    let snap: NewsSnapshot | null = null;
    ({ snap } = tableNews(snap, t));
    const all: string[] = [];
    let g: GameState = t.game;
    for (let i = 0; i < 500 && g.phase !== 'finished'; i++) {
      g = applyAction(g, simpleBotAction(g, actorOf(g)!)!);
      t = { ...t, game: g };
      const r = tableNews(snap, t);
      snap = r.snap;
      all.push(...r.news.map((n) => n.text));
    }
    const plays = g.tricks.flatMap((x) => x.plays).length;
    expect(all.filter((x) => / (legt|legst) /.test(x))).toHaveLength(plays);
    expect(all.filter((x) => x.includes(' den Stich, '))).toHaveLength(g.tricks.length);
    expect(all.some((x) => x.startsWith('Du bist am Zug'))).toBe(true);
    expect(all.at(-1)).toBe('Spiel beendet.');
    expect(all).toContain('Du legst ' + all.find((x) => x.startsWith('Du legst '))!.slice(9));
    expect(trickSummary(t)).toMatch(/^Letzter Stich: /);
  });

  it('liest die eigenen Karten nicht laut vor, fremde nur auf Wunsch', () => {
    expect(spoken({ kind: 'own-card', text: '' }, { speechCards: true })).toBe(false);
    expect(spoken({ kind: 'card', text: '' }, { speechCards: false })).toBe(false);
    expect(spoken({ kind: 'card', text: '' }, { speechCards: true })).toBe(true);
    expect(spoken({ kind: 'announce', text: '' }, { speechCards: false })).toBe(true);
  });

  it('prüft die neuen Einstellungen', () => {
    expect(sanitizePrefs({ colorProfile: 'kontrast', textScale: 130, speechRate: 1.25 })).toMatchObject({ colorProfile: 'kontrast', textScale: 130, speechRate: 1.25 });
    expect(sanitizePrefs({ colorProfile: 'neon', textScale: 999, speechRate: 9 })).toMatchObject({
      colorProfile: DEFAULT_PREFS.colorProfile,
      textScale: DEFAULT_PREFS.textScale,
      speechRate: DEFAULT_PREFS.speechRate,
    });
  });
});
