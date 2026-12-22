import { describe, expect, it } from 'vitest';
import { ISKO_RULES, createRng, knownPartner, partnerOf, randomBotAction } from '@doppelkopf/skat-engine';
import { newOnlineSkatTable, sanitizeSkatRules, skatViewFor } from '../src/games/skat/skat-online';
import { newSkatTable, playerAt, skatAct, skatBotMove, skatName, skatNextGame } from '../src/games/skat/skat-table';
import { sheetRows, wonLost } from '../src/games/skat/ScoreSheet';
import { declarationLabel, resultText } from '../src/games/skat/labels';

const rules = { ...ISKO_RULES, partner: true };
const variant = 'fuenf-alle-spielen' as const;

describe('Skat zu fünft mit Partner am Tisch', () => {
  it('Spielliste, Gewonnen/Verloren und Prämien ergeben zusammen die Wertung', () => {
    let t = newSkatTable({ rules, rounds: 2, levels: ['leicht'], variant }, 4);
    const rng = createRng(4);
    let partners = 0;
    while (!t.session.finished) {
      if (t.game.phase === 'finished') {
        const r = t.game.result!;
        if (r.partner !== undefined) {
          partners++;
          expect(resultText(r, (s) => skatName(t, s), 'franzoesisch')).toMatch(/ als Partner | mit Partner /);
        }
        t = skatNextGame(t);
      } else t = skatAct(t, (skatBotMove(t) ?? randomBotAction(t.game, rng, { kontraRate: 0 }))!);
    }
    expect(partners).toBeGreaterThan(0);
    const sums = t.session.players.map(() => 0);
    for (const row of sheetRows(t.session, 'franzoesisch')) row.entries.forEach((e, i) => (sums[i]! += e ?? 0));
    const solo = wonLost(t.session);
    const partner = wonLost(t.session, 'partner');
    const bonus = t.session.players.map(() => 0);
    for (const g of t.session.games) {
      const r = g.report.result;
      if (r.type === 'spiel' && !r.won) g.seatPlayers.forEach((p, s) => (bonus[p]! += s === r.soloist || s === r.partner ? 0 : r.scores[s]!));
    }
    expect(t.session.totals).toEqual(sums.map((x, i) => x + (solo[i]!.won - solo[i]!.lost) * 50 + (partner[i]!.won - partner[i]!.lost) * 25 + bonus[i]!));
  });

  it('online: niemand außer dem Partner selbst kann ihn vor dem Ass erkennen', () => {
    let checked = 0;
    for (let seed = 1; seed <= 15; seed++) {
      let t = newOnlineSkatTable(['A', 'B', 'C', 'D', 'E'], { rules, rounds: 2, level: 'leicht', variant }, seed, 0);
      const bots = { ...t, session: { ...t.session, players: t.session.players.map((p) => ({ ...p, computer: true })) }, levels: t.levels.map(() => 'leicht' as const) };
      t = bots;
      while (t.game.phase !== 'finished' && t.game.phase !== 'playing') t = { ...t, ...skatAct(t, skatBotMove(t)!) };
      const p = partnerOf(t.game);
      if (t.game.phase !== 'playing' || p === null) continue;
      checked++;
      for (const seat of [0, 1, 2, 3, 4]) {
        const view = skatViewFor(t, playerAt(t, seat)).game;
        expect(partnerOf(view)).toBe(seat === p ? p : null);
        expect(knownPartner(view, seat)).toBe(seat === p ? p : null);
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('Gewinngrenze kommt über das Netz an, ungültige Werte fallen auf den Standard', () => {
    expect(sanitizeSkatRules({ soloWinAt: 75, partnerWinAt: 100 })).toMatchObject({ soloWinAt: 75, partnerWinAt: 100 });
    for (const bad of [10, 181, 61.5, '70', null]) expect(sanitizeSkatRules({ soloWinAt: bad })).toMatchObject({ soloWinAt: 61, partnerWinAt: 91 });
  });

  it('Regel kommt über das Netz an, der Ruf steht in der Ansage', () => {
    expect(sanitizeSkatRules({ partner: true }).partner).toBe(true);
    expect(sanitizeSkatRules({ partner: 'ja' }).partner).toBe(false);
    expect(declarationLabel({ kind: 'herz', hand: false, schneider: false, schwarz: false, ouvert: false, ruf: 'pik' }, 'franzoesisch')).toBe('Herz (Ruf: Pik Ass)');
  });
});
