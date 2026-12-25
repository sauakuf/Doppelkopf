// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DEFAULT_RULES as SCHAFKOPF_RULES } from '@doppelkopf/schafkopf-engine';
import { type Party, loadParties, recordParty, sumParties } from '../src/games/party-stats';
import { type MauTable, mauAct, mauComputerMove, mauFinished, mauNextGame, mauPlayOn, newMauTable, sanitizeMauOptions } from '../src/games/maumau/mau-table';
import { mauBotMove } from '../src/games/maumau/bot';
import { MauStats, mauParty } from '../src/games/maumau/MauStats';
import { SchafkopfStats, schafkopfParty } from '../src/games/schafkopf/SchafkopfStats';
import { type SchafkopfTable, act, newTable, nextGame, runBotJob } from '../src/games/schafkopf/table';
import { StStats, stParty } from '../src/games/stiche/StStats';
import { newStTable, sanitizeOptions, stAct, stBotMove, stNextGame } from '../src/games/stiche/st-table';
import { RommeStats, rommeParty } from '../src/games/romme/RommeStats';
import { newRommeTable, rommeAct, rommeComputerMove, rommeFinished, rommeNextGame, sanitizeRommeOptions } from '../src/games/romme/romme-table';
import { SchwimmenStats, schwimmenParty } from '../src/games/schwimmen/SchwimmenStats';
import { DEFAULT_RULES, nextRound } from '../src/games/schwimmen/engine';
import { fastForward, newMatch } from '../src/games/schwimmen/table';

beforeEach(() => localStorage.clear());

const sum = (p: Party, f: string) => p.tally.reduce((a, t) => a + (t[f] ?? 0), 0);

function playMau(t: MauTable, games: number): MauTable {
  while (t.history.length < games) {
    if (t.game.winner !== null) t = mauNextGame(t);
    else t = mauAct(t, mauComputerMove(t) ?? mauBotMove(t.game, t.game.turn!, 'leicht', 5)!);
  }
  return t;
}

describe('Statistik der neuen Spiele', () => {
  it('eine Partie zählt laufend und nur einmal; ein älterer Stand überschreibt nichts', () => {
    const start = newMauTable(['Du'], sanitizeMauOptions({ games: 5, seats: 3 }), 4);
    recordParty('maumau', mauParty(start), false);
    expect(loadParties('maumau')).toEqual([]);
    const two = playMau(start, 2);
    recordParty('maumau', mauParty(two), false);
    const all = playMau(two, 5);
    expect(mauFinished(all)).toBe(true);
    for (const t of [all, all, two]) recordParty('maumau', mauParty(t), false);
    const [entry, ...others] = loadParties('maumau');
    expect(others).toEqual([]);
    expect(entry).toMatchObject({ games: 5, done: true, online: false, keys: ['Du', 'Computer (mittel)', 'Computer (mittel)'] });
    expect(sum(entry!, 'siege')).toBe(5);
    expect(sum(entry!, 'minus')).toBe(all.totals.reduce((a, b) => a + b));
    expect(sum(entry!, 'gezogen')).toBeGreaterThan(0);
    // Weiterspielen verlängert dieselbe Partie.
    recordParty('maumau', mauParty(playMau(mauPlayOn(all, 2), 7)), false);
    expect(loadParties('maumau').map((e) => e.games)).toEqual([7]);
    recordParty('maumau', { ...mauParty(two), id: undefined }, true);
    expect(loadParties('maumau')).toHaveLength(1);
  });

  it('fasst Spieler zusammen: du zuerst, dann Menschen, dann Computer; Höchstwerte werden nicht addiert', () => {
    const e = (keys: string[], tally: Party['tally']) => ({ id: keys.join(), t: '', online: true, done: true, games: 1, results: [], keys, tally });
    expect(sumParties([e(['Computer (leicht)', 'Anna'], [{ spiele: 9 }, { spiele: 1 }]), e(['Anna', 'Du'], [{ spiele: 2, maxMinus: 4 }, { spiele: 2, maxMinus: 7 }]), e(['Du'], [{ spiele: 3, maxMinus: 5 }])])).toEqual([
      { key: 'Du', tally: { spiele: 5, maxMinus: 7 } },
      { key: 'Anna', tally: { spiele: 3, maxMinus: 4 } },
      { key: 'Computer (leicht)', tally: { spiele: 9 } },
    ]);
  });

  it('online: eigener Platz ist „Du“, vertretene Menschen behalten ihren Namen', () => {
    const t = newMauTable(['Till', 'Anna'], sanitizeMauOptions({ games: 5, seats: 3 }), 4);
    const away = { ...t, standIns: [0], players: t.players.map((p, i) => (i === 0 ? { ...p, computer: true } : p)) };
    expect(mauParty(away, 1).keys).toEqual(['Till', 'Du', 'Computer (mittel)']);
  });

  it('Schafkopf: jedes Spiel steckt bei jedem in genau einer Rolle', () => {
    let t: SchafkopfTable = newTable(['Du'], { rules: { ...SCHAFKOPF_RULES, allPass: 'ramsch' }, rounds: 4, levels: ['leicht', 'leicht', 'leicht'] }, 0);
    while (!t.session.finished) t = t.game.phase === 'finished' ? nextGame(t) : act(t, runBotJob({ game: t.game, seat: t.game.turn!, level: 'leicht', seed: t.game.actions.length })!);
    const p = schafkopfParty(t);
    expect(p).toMatchObject({ games: 16, done: true });
    for (const c of p.tally) {
      expect((c.spielt ?? 0) + (c.partner ?? 0) + (c.gegen ?? 0) + (c.ramsch ?? 0)).toBe(c.spiele);
      expect((c.ruf ?? 0) + (c.wenz ?? 0) + (c.geier ?? 0) + (c.solo ?? 0)).toBe(c.spielt ?? 0);
    }
    expect(sum(p, 'partner')).toBe(sum(p, 'ruf'));
    expect(sum(p, 'punkte')).toBe(0);
    recordParty('schafkopf', p, false);
    expect(renderToStaticMarkup(<SchafkopfStats onClose={() => {}} />)).toContain('Computer (Einsteiger)');
  });

  it('Stiche ansagen: genau, zu viele und zu wenige ergeben alle Spiele', () => {
    let t = newStTable(['Du'], sanitizeOptions({ seats: 4, top: 5, level: 'leicht' }), 3);
    t = { ...t, players: t.players.map((p) => ({ ...p, computer: true, level: 'leicht' as const })) };
    while (t.history.length < t.plan.length) t = t.game.phase === 'finished' ? stNextGame(t) : stAct(t, stBotMove(t)!);
    const p = stParty(t);
    for (const c of p.tally) expect(c.genau! + c.hoch! + c.tief!).toBe(9);
    expect(sum(p, 'gemacht')).toBe(t.plan.reduce((a, b) => a + b));
    expect(sum(p, 'erster')).toBeGreaterThan(0);
    recordParty('stiche', p, true);
    expect(renderToStaticMarkup(<StStats onClose={() => {}} />)).not.toMatch(/NaN|undefined/);
  });

  it('Rommé: Siege und Minuspunkte aller Spiele', () => {
    let t = newRommeTable(['Du'], sanitizeRommeOptions({ games: 3, seats: 3 }), 6);
    t = { ...t, players: t.players.map((p) => ({ ...p, computer: true })) };
    while (!rommeFinished(t)) t = t.game.winner === null ? rommeAct(t, rommeComputerMove(t)!) : rommeNextGame(t);
    const p = rommeParty(t);
    expect(p).toMatchObject({ games: 3, done: true });
    expect(sum(p, 'siege')).toBe(3);
    recordParty('romme', p, false);
    expect(loadParties('romme')).toHaveLength(1);
    expect(renderToStaticMarkup(<RommeStats onClose={() => {}} />)).not.toMatch(/NaN|undefined/);
  });

  it('Schwimmen: zählt auch vorgespulte Spiele, die Revanche ist eine eigene Partie', () => {
    const end = fastForward(newMatch(['Du'], { seats: 4, level: 'leicht', rules: DEFAULT_RULES }, 8));
    const p = schwimmenParty(end);
    expect(p).toMatchObject({ games: end.no, done: true });
    expect(Math.max(...p.tally.map((c) => c.spiele!))).toBe(end.no);
    // Drei scheiden aus: je drei Leben und das letzte verlorene Spiel.
    expect(sum(p, 'verloren')).toBe(end.players.reduce((a, x) => a + DEFAULT_RULES.lives - x.lives, 0));
    expect(sum(p, 'partien')).toBe(4);
    recordParty('schwimmen', p, false);
    const again = fastForward(nextRound(end, 5));
    expect(schwimmenParty(again).id).toBe(`${end.id}-2`);
    recordParty('schwimmen', schwimmenParty(again), false);
    expect(loadParties('schwimmen')).toHaveLength(2);
    expect(schwimmenParty(fastForward(nextRound(again, 6))).id).toBe(`${end.id}-3`);
    expect(renderToStaticMarkup(<SchwimmenStats onClose={() => {}} />)).not.toMatch(/NaN|undefined/);
  });

  it('ohne Spiele steht da ein Hinweis', () => expect(renderToStaticMarkup(<MauStats onClose={() => {}} />)).toContain('Noch kein Spiel beendet'));
});
