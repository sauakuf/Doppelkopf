import { BAUERN_RULES, BAUERN_TUNING } from '@doppelkopf/skat-engine';
import { BOT_TUNING } from '@doppelkopf/stiche-engine';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { computerMove } from '../src/bot-client';
import { isSlowTable, runComputerMove } from '../src/games/computer-move';
import { MAU_PROFI } from '../src/games/maumau/bot';
import { MauHostCore } from '../src/games/maumau/mau-online';
import { mauAct, newMauTable, sanitizeMauOptions } from '../src/games/maumau/mau-table';
import { SWIM_TUNING } from '../src/games/schwimmen/bot';
import { DEFAULT_RULES, applyAction } from '../src/games/schwimmen/engine';
import { newMatch } from '../src/games/schwimmen/table';
import { bauernAct, newBauernTable } from '../src/games/skat/skat-table';
import { loadOptions, newStTable, stAct } from '../src/games/stiche/st-table';
import { HostRoom } from '../src/net/room';

const saved = [{ ...MAU_PROFI }, { ...SWIM_TUNING.profi }, { ...BOT_TUNING.profi }, { ...BAUERN_TUNING.profi }];
beforeAll(() => {
  // Weniger Probespiele: Hier geht es um den Weg des Zuges, nicht um seine Güte.
  MAU_PROFI.samples = 10;
  SWIM_TUNING.profi.samples = 10;
  BOT_TUNING.profi.samples = 20;
  Object.assign(BAUERN_TUNING.profi, { nodes: 1e4, bid: 20 });
});
afterAll(() => [MAU_PROFI, SWIM_TUNING.profi, BOT_TUNING.profi, BAUERN_TUNING.profi].forEach((t, i) => Object.assign(t, saved[i])));

describe('Züge der stärksten Computer', () => {
  it('kommen in jedem Spiel als Versprechen und sind dieselben wie direkt gerechnet', async () => {
    const mau = { ...newMauTable(['Du'], { ...sanitizeMauOptions({ seats: 3 }), level: 'profi' }, 5) };
    mau.game = { ...mau.game, turn: 1 };
    const swim = newMatch(['Du'], { seats: 3, level: 'profi', rules: { ...DEFAULT_RULES, dealerChoice: false } }, 4);
    const st = newStTable(['Du'], { ...loadOptions(), seats: 4, level: 'profi' }, 3);
    const bauer = newBauernTable(BAUERN_RULES, 'profi', 6, 2);
    const cases = [
      ['maumau', mau, (a: never) => mauAct(mau, a)],
      ['schwimmen', { ...swim, round: { ...swim.round, turn: 1 } }, (a: never) => applyAction({ ...swim, round: { ...swim.round, turn: 1 } }, a)],
      ['stiche', { ...st, game: { ...st.game, turn: 1 } }, (a: never) => stAct({ ...st, game: { ...st.game, turn: 1 } }, a)],
      ['bauernskat', { ...bauer, game: { ...bauer.game, turn: 1 as const } }, (a: never) => bauernAct({ ...bauer, game: { ...bauer.game, turn: 1 as const } }, a)],
    ] as const;
    for (const [game, table, act] of cases) {
      expect(isSlowTable(game, table as never)).toBe(true);
      const move = computerMove(game, table as never);
      expect(move).toBeInstanceOf(Promise);
      const a = await move;
      expect(a).not.toBeNull();
      expect(a).toEqual(runComputerMove(game, table as never));
      expect(() => act(a as never)).not.toThrow();
    }
  });

  it('gelten online nur für den Stand, für den sie gerechnet wurden', async () => {
    const due = new Map<number, () => void>();
    let n = 0;
    const clock = { set: (f: () => void) => (due.set(++n, f), n), clear: (id: unknown) => void due.delete(id as number) };
    const table = newMauTable(['Till'], { ...sanitizeMauOptions({ seats: 3 }), level: 'profi' }, 5);
    const core = new MauHostCore(new HostRoom('Till', {}, { game: 'maumau', maxPlayers: 6 }), { ...table, game: { ...table.game, turn: 1 } }, clock);
    // Zweimal neu geplant, bevor der erste Zug fertig ist: Es bleibt genau ein Wecker.
    core.changed();
    core.changed();
    expect(due.size).toBe(0);
    await new Promise((r) => setTimeout(r));
    expect(due.size).toBe(1);
    const { moves } = core.table.game;
    for (const [id, f] of [...due]) if (due.delete(id)) f();
    expect(core.table.game.moves).toBe(moves + 1);
  });
});
