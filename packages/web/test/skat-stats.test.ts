// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { ISKO_RULES, KNEIPE_RULES, createRng, randomBotAction } from '@doppelkopf/skat-engine';
import { newSkatTable, skatAct, skatBotMove, skatNextGame, skatPlayOn, type SkatTable } from '../src/games/skat/skat-table';
import { addListToBook, archiveEntry, listId, loadSkatArchive, loadSkatRatings, recordSkatList, skatKeys, skatStats } from '../src/games/skat/skat-stats';
import { League } from '../../../server/league';
import { openSqlite } from '../../../server/sqlite-node';

function playList(t: SkatTable, seed: number): SkatTable {
  const rng = createRng(seed);
  for (let i = 0; i < 3000 && !t.session.finished; i++) {
    if (t.game.phase === 'finished') {
      t = skatNextGame(t);
      continue;
    }
    t = skatAct(t, (skatBotMove(t) ?? randomBotAction(t.game, rng, { kontraRate: 0 }))!);
  }
  return t;
}

beforeEach(() => localStorage.clear());

describe('Skat-Statistik', () => {
  it('fasst eine Liste je Spieler zusammen: Spiele, Alleinspiele nach Art, Punkte', () => {
    const t = playList(newSkatTable({ rules: KNEIPE_RULES, rounds: 2, levels: ['leicht', 'mittel'] }, 4), 4);
    const keys = skatKeys(t.session, 0, t.levels);
    expect(keys).toEqual(['Du', 'Computer (leicht)', 'Computer (mittel)']);
    const entry = archiveEntry(t.session, keys, false);
    const stats = skatStats([entry]);
    expect(stats[0]!.key).toBe('Du');
    const played = t.session.games.filter((g) => g.report.result.type !== 'eingepasst').length;
    for (const s of stats) {
      expect(s.games).toBe(played);
      expect(s.lists).toBe(1);
      expect(s.solo).toBe(s.byKind.farbe.n + s.byKind.grand.n + s.byKind.null.n);
    }
    const solos = t.session.games.filter((g) => g.report.result.type === 'spiel').length;
    expect(stats.reduce((a, s) => a + s.solo, 0)).toBe(solos);
    expect(stats.map((s) => s.points).sort()).toEqual([...t.session.totals].sort());
  });

  it('Rangliste: Erster gewinnt Rangpunkte; dieselbe Liste zählt nur einmal', () => {
    // Zwei verschiedene Stufen: zwei gleiche Computer teilen sich sonst einen Ranglisten-Eintrag.
    const t = playList(newSkatTable({ rules: ISKO_RULES, rounds: 1, levels: ['random', 'leicht'] }, 9), 9);
    const id = listId(t.session);
    recordSkatList(t.session, 0, t.levels, false, id);
    recordSkatList(t.session, 0, t.levels, false, id);
    expect(loadSkatArchive()).toHaveLength(1);
    const book = loadSkatRatings();
    const best = t.session.totals.indexOf(Math.max(...t.session.totals));
    const key = skatKeys(t.session, 0, t.levels)[best]!;
    if (new Set(t.session.totals).size === 3) expect(book.ratings[key]!).toBeGreaterThan(120);
    expect(book.history.Du).toHaveLength(1);
    const again = addListToBook(book, archiveEntry(t.session, skatKeys(t.session, 0, t.levels), false));
    expect(again.book.history.Du).toHaveLength(2);
  });

  it('nach „Doch weiterspielen“ zählen nur die neuen Spiele, als eigene Liste', () => {
    const first = playList(newSkatTable({ rules: ISKO_RULES, rounds: 1, levels: ['random', 'leicht'] }, 9), 9);
    recordSkatList(first.session, 0, first.levels, false, listId(first.session));
    const end = playList(skatPlayOn(first, 1), 10);
    recordSkatList(end.session, 0, end.levels, false, listId(end.session));
    const archive = loadSkatArchive();
    expect(archive.map((l) => l.games.length)).toEqual([3, 3]);
    expect(archive[0]!.totals.map((x, i) => x + archive[1]!.totals[i]!)).toEqual(end.session.totals);
  });
});

describe('Skat auf dem Server: eigene Wertung', () => {
  it('Skat-Listen landen in skat:global und in Gruppen ab drei Mitgliedern, nicht in der Doppelkopf-Wertung', async () => {
    const l = new League(openSqlite());
    const acc = await Promise.all(['Till', 'Anna', 'Bert'].map((n) => l.createAccount(n)));
    const g = l.createGroup(acc[0]!.id, 'Skatrunde');
    for (const a of acc.slice(1)) l.joinGroup(a.id, g.code);
    await l.record({ game: 'skat', keys: ['Till', 'Anna', 'Bert'], computer: [false, false, false], accounts: acc.map((a) => a.secret), totals: [300, 100, -50], deals: 12 });
    const skat = l.globalBoard(acc[0]!.id, 'skat');
    expect(skat.scope).toBe('skat:global');
    expect(skat.players.find((p) => p.id === acc[0]!.id)!.rating).toBeGreaterThan(120);
    expect(l.globalBoard(acc[0]!.id).players).toHaveLength(0);
    const grp = l.groupBoard(acc[0]!.id, g.id, undefined, 'skat');
    expect(grp.players[0]!.name).toBe('Till');
    expect(grp.players[0]!.games).toBe(1);
    expect(l.groupBoard(acc[0]!.id, g.id).players.every((p) => p.games === 0)).toBe(true);
  });
});
