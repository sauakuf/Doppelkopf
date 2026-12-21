import { describe, expect, it } from 'vitest';
import { BAUERN_RULES, ISKO_RULES, KNEIPE_RULES, bauernBotAction, createRng, randomBotAction, type Card } from '@doppelkopf/skat-engine';
import { bauernBotMove, bauernAct, bauernNextGame, bauernFinished, humanSeat, newBauernTable, newSkatTable, skatAct, skatBotMove, skatNextGame, type SkatTable } from '../src/games/skat/skat-table';
import { sheetRows, wonLost } from '../src/games/skat/ScoreSheet';
import { minimumValue } from '../src/games/skat/labels';

/** Spielt eine Liste zu Ende: Computer nach ihrer Stärke, der Mensch zufällig. */
function playList(t: SkatTable, seed: number): SkatTable {
  const rng = createRng(seed);
  for (let i = 0; i < 2000 && !t.session.finished; i++) {
    if (t.game.phase === 'finished') {
      t = skatNextGame(t);
      continue;
    }
    const a = skatBotMove(t) ?? randomBotAction(t.game, rng, { kontraRate: 0 });
    t = skatAct(t, a!);
  }
  return t;
}

describe('Skat-Tisch', () => {
  it('spielt eine ganze Liste; die Spielliste ergibt die Seeger-Fabian-Wertung', () => {
    for (const [seed, rules] of [[1, ISKO_RULES], [2, KNEIPE_RULES], [3, { ...KNEIPE_RULES, schieberamsch: true }]] as const) {
      const t = playList(newSkatTable({ rules, rounds: 2, levels: ['leicht', 'random'] }, seed), seed);
      expect(t.session.finished).toBe(true);
      expect(t.session.games).toHaveLength(6);
      const sums = t.session.players.map(() => 0);
      for (const r of sheetRows(t.session, 'franzoesisch')) r.entries.forEach((e, i) => (sums[i]! += e ?? 0));
      const wl = wonLost(t.session);
      const expected = sums.map((s, i) => s + (wl[i]!.won - wl[i]!.lost) * 50 + wl.reduce((acc, x, j) => acc + (j === i ? 0 : x.lost * 40), 0));
      expect(t.session.totals).toEqual(expected);
    }
  });

  it('der Mensch sitzt jedes Spiel woanders, die Computer heißen Lotte und Herbert', () => {
    let t = newSkatTable({ rules: ISKO_RULES, rounds: 1, levels: ['random', 'random'] }, 5);
    expect(t.session.players.map((p) => p.name)).toEqual(['Du', 'Lotte', 'Herbert']);
    const seats = new Set<number>();
    for (let n = 0; n < 3 && !t.session.finished; n++) {
      seats.add(humanSeat(t));
      const rng = createRng(n);
      while (t.game.phase !== 'finished') t = skatAct(t, skatBotMove(t) ?? randomBotAction(t.game, rng)!);
      t = skatNextGame(t);
    }
    expect(seats.size).toBe(3);
  });

  it('Mindestwert einer Ansage: mit 2, Herz = 30; Grand Hand ohne 4 = 144', () => {
    const c = (s: string): Card => ({ suit: s.split('-')[0] as Card['suit'], rank: s.split('-')[1] as Card['rank'] });
    const herz = ['kreuz-B', 'pik-B', 'herz-A', 'herz-7'].map(c);
    expect(minimumValue({ kind: 'herz', hand: false, schneider: false, schwarz: false, ouvert: false }, herz)).toBe(30);
    expect(minimumValue({ kind: 'grand', hand: true, schneider: false, schwarz: false, ouvert: false }, ['herz-A'].map(c))).toBe(144);
    expect(minimumValue({ kind: 'null', hand: true, schneider: false, schwarz: false, ouvert: true }, [])).toBe(59);
  });
});

describe('Bauernskat-Tisch', () => {
  it('spielt eine Partie über 2 Spiele zu Ende und zählt die Punkte', () => {
    let t = newBauernTable({ ...BAUERN_RULES }, 'leicht', 2, 11);
    for (let i = 0; i < 500 && !bauernFinished(t); i++) {
      if (t.game.phase === 'finished') {
        t = bauernNextGame(t);
        continue;
      }
      // Der Mensch (Sitz 0) spielt hier wie der leichte Computer.
      t = bauernAct(t, bauernBotMove(t) ?? bauernBotAction(t.game, 0, 'leicht')!);
    }
    expect(bauernFinished(t)).toBe(true);
    expect(t.history).toHaveLength(2);
    expect(t.totals).toEqual([0, 1].map((s) => t.history.reduce((a, h) => a + h.scores[s]!, 0)));
  });
});
