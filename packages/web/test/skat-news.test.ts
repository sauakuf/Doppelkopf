import { describe, expect, it } from 'vitest';
import { ISKO_RULES, createRng, randomBotAction } from '@doppelkopf/skat-engine';
import { newSkatTable, skatAct, skatBotMove, skatName, type SkatTable } from '../src/games/skat/skat-table';
import { skatNews, skatSpoken, type SkatNewsSnapshot } from '../src/games/skat/skat-news';

describe('Vorlesen bei Skat', () => {
  it('meldet Reizen, Ansage, Karten, Stiche, Ergebnis und „Du bist am Zug“', () => {
    let t: SkatTable = newSkatTable({ rules: ISKO_RULES, rounds: 1, levels: ['leicht', 'leicht'] }, 3);
    const rng = createRng(3);
    const name = (s: number) => (s === 0 ? 'Du' : skatName(t, s));
    let snap: SkatNewsSnapshot | null = null;
    const all: string[] = [];
    for (let i = 0; i < 400 && t.game.phase !== 'finished'; i++) {
      const r = skatNews(snap, t.game, t.session.dealsDone, 0, name, 'franzoesisch');
      snap = r.snap;
      all.push(...r.news.map((n) => `${n.kind}|${n.text}`));
      t = skatAct(t, (skatBotMove(t) ?? randomBotAction(t.game, rng, { kontraRate: 0 }))!);
    }
    all.push(...skatNews(snap, t.game, t.session.dealsDone, 0, name, 'franzoesisch').news.map((n) => `${n.kind}|${n.text}`));
    const text = all.join('\n');
    expect(text).toMatch(/bid\|.*(sagt|sagst|passt|hält|hältst)/);
    if (t.game.result?.type === 'spiel') {
      expect(text).toMatch(/(spielt|spielst) /);
      expect(text).toMatch(/card\|.* legt /);
      expect(text).toMatch(/trick\|.* den Stich, \d+ Augen\./);
    }
    expect(text).toMatch(/turn\|Du bist/);
    expect(all.at(-1)).toMatch(/^info\|/);
    expect(skatSpoken({ kind: 'own-card', text: '' }, { speechCards: true })).toBe(false);
    expect(skatSpoken({ kind: 'card', text: '' }, { speechCards: false })).toBe(false);
  });
});
