import { describe, expect, it } from 'vitest';
import { BAUERN_RULES, applyBauernAction, bauernBotAction, createRng } from '@doppelkopf/skat-engine';
import { mauBotMove } from '../src/games/maumau/bot';
import { MAU_RULES } from '../src/games/maumau/engine';
import { mauView } from '../src/games/maumau/mau-online';
import { mauAct, newMauTable } from '../src/games/maumau/mau-table';
import { mauTip } from '../src/games/maumau/mau-tips';
import { DEFAULT_RULES, applyAction } from '../src/games/schwimmen/engine';
import { newOnlineMatch, viewFor } from '../src/games/schwimmen/online';
import { botMove } from '../src/games/schwimmen/table';
import { schwimmenTip } from '../src/games/schwimmen/tips';
import { bauernView, newOnlineBauernTable } from '../src/games/skat/bauern-online';
import { bauernTip } from '../src/games/skat/bauern-tips';

/** Der Tipp darf nur wissen, was man selbst sieht: Mit allen Karten und mit der eigenen Sicht kommt dasselbe heraus. */
describe('Tipps kennen nur, was man selbst sieht, und sind immer erlaubt', () => {
  it('Bauernskat', () => {
    for (const seed of [1, 2, 3]) {
      let t = newOnlineBauernTable(['A', 'B'], { rules: { ...BAUERN_RULES, passen: true, nullspiel: true }, games: 6 }, seed);
      while (t.game.phase !== 'finished') {
        const s = t.game.turn!;
        if (s === 1) {
          t = { ...t, game: applyBauernAction(t.game, bauernBotAction(t.game, 1, 'leicht', createRng(1))!) };
          continue;
        }
        const tip = bauernTip(t.game, 0, 'franzoesisch')!;
        expect(bauernTip(bauernView(t).game, 0, 'franzoesisch')).toEqual(tip);
        expect(tip.text).toMatch(/ansagen|passen|sagen|legen/);
        t = { ...t, game: applyBauernAction(t.game, tip.action) };
      }
      expect(bauernTip(t.game, 0, 'franzoesisch')).toBeNull();
    }
  });

  it('Mau-Mau, mit einem und mit zwei Blättern', () => {
    for (const seats of [3, 6]) {
      let t = newMauTable(['A'], { rules: { ...MAU_RULES, playAfterSeven: true }, games: 5, level: 'mittel', seats }, 7);
      for (let i = 0; i < 300 && t.game.winner === null; i++) {
        const s = t.game.turn!;
        const tip = s === 0 ? mauTip(t.game, 0, 'franzoesisch')! : null;
        if (tip) expect(mauTip(mauView(t, 0).game, 0, 'franzoesisch')).toEqual(tip);
        else expect(mauTip(t.game, 0, 'franzoesisch')).toBeNull();
        t = mauAct(t, tip?.action ?? mauBotMove(t.game, s, 'mittel', 7)!);
      }
      expect(t.game.winner).not.toBeNull();
    }
  });

  it('Schwimmen', () => {
    let m = newOnlineMatch(['A'], { rules: DEFAULT_RULES, level: 'mittel', seats: 4 }, 4);
    let asked = 0;
    for (let i = 0; i < 200 && m.round.phase !== 'finished'; i++) {
      const tip = schwimmenTip(m, 0, 'franzoesisch');
      if (m.round.turn === 0) {
        asked++;
        expect(schwimmenTip(viewFor(m, 0), 0, 'franzoesisch')).toEqual(tip);
        expect(tip!.text).not.toBe('');
      } else expect(tip).toBeNull();
      m = { ...m, ...applyAction(m, tip?.action ?? botMove(m)!) };
    }
    expect(m.round.phase).toBe('finished');
    expect(asked).toBeGreaterThan(0);
  });
});
