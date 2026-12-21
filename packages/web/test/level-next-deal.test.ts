import { describe, expect, it } from 'vitest';
import { type GameState, applyAction, simpleBotAction } from '@doppelkopf/engine';
import { BAUERN_RULES, ISKO_RULES, bauernBotAction, createRng, randomBotAction } from '@doppelkopf/skat-engine';
import { type Table, actorOf, advance, levelOf, newTable, nextLevelOf, queueBotLevel } from '../src/useTable';
import { restoreTable, serializeTable } from '../src/persist';
import { bauernAct, bauernBotMove, bauernNextGame, newBauernTable, newSkatTable, queueBauernLevel, queueSkatLevel, skatAct, skatBotMove, skatNextGame } from '../src/games/skat/skat-table';

function playOut(t: Table): Table {
  let g: GameState = t.game;
  for (let i = 0; i < 500 && g.phase !== 'finished'; i++) g = applyAction(g, simpleBotAction(g, actorOf(g)!)!);
  return { ...t, game: g };
}

describe('Allein gegen Computer: neue Spielstärke gilt ab dem nächsten Geben', () => {
  it('Doppelkopf: vormerken, im laufenden Spiel unverändert, danach übernommen', () => {
    let t = newTable('Du', 4, 3, { levels: ['mittel', 'mittel', 'mittel'] });
    t = queueBotLevel(t, 2, 'leicht');
    expect(t.session.players[2]!.level).toBe('mittel');
    expect(nextLevelOf(t, 2)).toBe('leicht');
    // Gleiche Stärke wie jetzt nimmt die Vormerkung zurück.
    expect(queueBotLevel(t, 2, 'mittel').pendingLevels).toBeUndefined();
    // Alle Computer auf einmal.
    t = queueBotLevel(t, -1, 'schwer');
    expect(t.pendingLevels).toEqual({ 1: 'schwer', 2: 'schwer', 3: 'schwer' });
    // Der Mensch hat keine Stärke.
    expect(queueBotLevel(t, 0, 'leicht')).toEqual(t);
    // Übersteht Speichern und Laden.
    expect(restoreTable(JSON.parse(JSON.stringify(serializeTable(t)))).pendingLevels).toEqual(t.pendingLevels);
    const seat = t.next.seatPlayers.indexOf(1) as 0 | 1 | 2 | 3;
    expect(levelOf(t, seat)).toBe('mittel');
    const before = t.session.games.length;
    t = advance(playOut(t));
    expect(t.session.games.length).toBe(before + 1);
    expect(t.pendingLevels).toBeUndefined();
    expect(t.session.players.map((p) => p.level)).toEqual([undefined, 'schwer', 'schwer', 'schwer']);
  });

  it('Skat: vormerken und beim nächsten Geben übernehmen', () => {
    let t = newSkatTable({ rules: ISKO_RULES, rounds: 2, levels: ['mittel', 'mittel'] }, 5);
    t = queueSkatLevel(t, 2, 'leicht');
    expect(t.levels).toEqual(['mittel', 'mittel']);
    expect(queueSkatLevel(t, 2, 'mittel').pendingLevels).toBeUndefined();
    expect(queueSkatLevel(t, 0, 'leicht')).toBe(t);
    const rng = createRng(5);
    while (t.game.phase !== 'finished') t = skatAct(t, skatBotMove(t) ?? randomBotAction(t.game, rng)!);
    expect(t.levels).toEqual(['mittel', 'mittel']);
    t = skatNextGame(t);
    expect(t.levels).toEqual(['mittel', 'leicht']);
    expect(t.pendingLevels).toBeUndefined();
  });

  it('Bauernskat: vormerken und beim nächsten Geben übernehmen', () => {
    let t = newBauernTable({ ...BAUERN_RULES }, 'mittel', 3, 11);
    t = queueBauernLevel(t, 'leicht');
    expect(t.level).toBe('mittel');
    expect(queueBauernLevel(t, 'mittel').pendingLevel).toBeUndefined();
    for (let i = 0; i < 200 && t.game.phase !== 'finished'; i++) t = bauernAct(t, bauernBotMove(t) ?? bauernBotAction(t.game, 0, 'leicht')!);
    expect(t.level).toBe('mittel');
    t = bauernNextGame(t);
    expect(t.level).toBe('leicht');
    expect(t.pendingLevel).toBeUndefined();
  });
});
