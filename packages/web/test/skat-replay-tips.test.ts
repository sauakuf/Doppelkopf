import { describe, expect, it } from 'vitest';
import { KNEIPE_RULES, applyAction, createRng, randomBotAction } from '@doppelkopf/skat-engine';
import { humanSeat, newSkatTable, skatAct, skatBotMove, skatNextGame, type SkatTable } from '../src/games/skat/skat-table';
import { replayStates, actionText } from '../src/games/skat/SkatReplay';
import { skatTip } from '../src/games/skat/skat-tips';
import { newOnlineSkatTable, skatViewFor } from '../src/games/skat/skat-online';

describe('Skat: Wiederholung', () => {
  it('spielt jedes Spiel einer Liste aus dem Bericht nach, mit Text zu jedem Zug', () => {
    let t: SkatTable = newSkatTable({ rules: { ...KNEIPE_RULES, schieberamsch: true }, rounds: 1, levels: ['leicht', 'leicht'] }, 3);
    const rng = createRng(3);
    for (let i = 0; i < 2000 && !t.session.finished; i++) {
      if (t.game.phase === 'finished') t = skatNextGame(t);
      else t = skatAct(t, (skatBotMove(t) ?? randomBotAction(t.game, rng, { kontraRate: 0.2 }))!);
    }
    for (const g of t.session.games) {
      const states = replayStates(g.report);
      expect(states).toHaveLength(g.report.actions.length + 1);
      expect(states.at(-1)!.result).toEqual(g.report.result);
      g.report.actions.forEach((a, i) => expect(actionText(a, states[i]!, (s) => `S${s}`, 'franzoesisch')).toMatch(/^S[012] /));
    }
  });
});

describe('Skat: Tipps', () => {
  it('der Tipp ist immer ein erlaubter Zug, auch mit verdeckten Karten (Online-Sicht)', async () => {
    let t = newOnlineSkatTable(['Till', 'Anna', 'Ben'], { rules: KNEIPE_RULES, rounds: 1, level: 'leicht' }, 17, 0);
    let tips = 0;
    for (let i = 0; i < 400 && t.game.phase !== 'finished'; i++) {
      const seat = t.game.turn!;
      const p = t.next.seatPlayers[seat]!;
      const view = skatViewFor(t, p);
      const tip = await skatTip(view.game, seat, 'franzoesisch');
      expect(tip).not.toBeNull();
      expect(tip!.text.length).toBeGreaterThan(3);
      tips++;
      t = { ...t, game: applyAction(t.game, tip!.action) };
    }
    expect(t.game.phase).toBe('finished');
    expect(tips).toBeGreaterThan(10);
    void humanSeat;
  });
});
