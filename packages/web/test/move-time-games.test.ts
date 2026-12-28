import { describe, expect, it } from 'vitest';
import { BAUERN_RULES, KNEIPE_RULES } from '@doppelkopf/skat-engine';
import { DEFAULT_RULES as SCHAFKOPF_RULES } from '@doppelkopf/schafkopf-engine';
import { matchFinished } from '@doppelkopf/stiche-engine';
import type { HostRoom } from '../src/net/room';
import { MAU_RULES } from '../src/games/maumau/engine';
import { MauHostCore } from '../src/games/maumau/mau-online';
import { newMauTable } from '../src/games/maumau/mau-table';
import { ROMME_RULES } from '../src/games/romme/engine';
import { RommeHostCore } from '../src/games/romme/romme-online';
import { newRommeTable } from '../src/games/romme/romme-table';
import { SchafkopfHostCore, newOnlineTable } from '../src/games/schafkopf/online';
import { DEFAULT_RULES as SCHWIMMEN_RULES } from '../src/games/schwimmen/engine';
import { DEFAULT_RULES as DOG_RULES } from '../src/games/dog/engine';
import { DogHostCore, newOnlineDog } from '../src/games/dog/online';
import { SchwimmenHostCore, newOnlineMatch } from '../src/games/schwimmen/online';
import { BauernHostCore, newOnlineBauernTable } from '../src/games/skat/bauern-online';
import { SkatHostCore, newOnlineSkatTable } from '../src/games/skat/skat-online';
import type { TableExtras } from '../src/games/table-extras';
import { extrasFrom, withExtras } from '../src/games/table-extras';
import { StHostCore } from '../src/games/stiche/st-online';
import { newStTable, sanitizeOptions } from '../src/games/stiche/st-table';

function fakeClock() {
  const due: { fn: () => void; ms: number }[] = [];
  const seen: number[] = [];
  return {
    seen,
    set: (fn: () => void, ms: number) => {
      const t = { fn, ms };
      seen.push(ms);
      due.push(t);
      return t;
    },
    clear: (t: unknown) => void due.splice(due.indexOf(t as (typeof due)[number]) >>> 0, 1),
    run(max = 3000) {
      for (let i = 0; i < max && due.length; i++) due.shift()!.fn();
    },
    get pending() {
      return due.length;
    },
  };
}
type Clock = ReturnType<typeof fakeClock>;

const room = () => ({ dealt: () => false, setHandlers: () => {}, sendState: () => {}, isOnline: () => true, started: true }) as unknown as HostRoom;

/** Je Spiel: Tisch mit zwei Menschen anlegen; liefert, ob das laufende Spiel zu Ende ist und wer dran ist. */
const games: [string, (names: string[], x: TableExtras, c: Clock) => { over: () => boolean; moveTime: () => number | undefined }][] = [
  ['Skat', (n, x, c) => {
    const core = new SkatHostCore(room(), newOnlineSkatTable(n, { rules: KNEIPE_RULES, rounds: 2, level: 'leicht', ...x }, 5, 0), c);
    return { over: () => core.table.game.phase === 'finished', moveTime: () => core.table.moveTime };
  }],
  ['Schafkopf', (n, x, c) => {
    const core = new SchafkopfHostCore(room(), newOnlineTable(n, { rules: { ...SCHAFKOPF_RULES, kontra: true }, rounds: 2, level: 'leicht', ...x }, 0), c);
    return { over: () => core.table.game.phase === 'finished', moveTime: () => core.table.moveTime };
  }],
  ['Mau-Mau', (n, x, c) => {
    const core = new MauHostCore(room(), withExtras(newMauTable(n, { rules: MAU_RULES, games: 5, level: 'leicht', seats: 3 }, 5), x), c);
    return { over: () => core.table.game.winner !== null, moveTime: () => core.table.moveTime };
  }],
  ['Rommé', (n, x, c) => {
    const core = new RommeHostCore(room(), withExtras(newRommeTable(n, { rules: ROMME_RULES, games: 5, level: 'leicht', seats: 3 }, 5), x), c);
    return { over: () => core.table.game.winner !== null, moveTime: () => core.table.moveTime };
  }],
  ['Stiche ansagen', (n, x, c) => {
    const core = new StHostCore(room(), withExtras(newStTable(n, sanitizeOptions({ seats: 3 }), 5), x), c);
    return { over: () => core.table.game.phase === 'finished' && !matchFinished(core.table), moveTime: () => core.table.moveTime };
  }],
  ['Schwimmen', (n, x, c) => {
    const core = new SchwimmenHostCore(room(), newOnlineMatch(n, { rules: SCHWIMMEN_RULES, level: 'leicht', seats: 3, ...x }, 5), c);
    return { over: () => core.table.round.phase === 'finished', moveTime: () => core.table.moveTime };
  }],
  ['Dog', (n, x, c) => {
    const core = new DogHostCore(room(), newOnlineDog(n, { seats: 4, level: 'leicht', teams: true, ...DOG_RULES, mate: 1, ...x }, 5), c);
    return { over: () => core.table.phase === 'finished', moveTime: () => core.table.moveTime };
  }],
];

describe.each(games)('Zeitlimit je Zug: %s', (_, open) => {
  it('mit zwei Menschen zieht nach Ablauf der Computer, das Spiel läuft durch', () => {
    const c = fakeClock();
    const t = open(['A', 'B'], { moveTime: 30 }, c);
    c.run();
    expect(t.over()).toBe(true);
    expect(c.seen).toContain(30_000);
    expect(t.moveTime()).toBe(30);
  });

  it('allein gegen Computer oder ohne Zeitlimit wartet der Tisch auf den Menschen', () => {
    for (const [names, x] of [[['A'], { moveTime: 30 }], [['A', 'B'], {}]] as [string[], TableExtras][]) {
      const c = fakeClock();
      const t = open(names, x, c);
      c.run();
      expect(c.seen.filter((ms) => ms >= 30_000)).toEqual([]);
      expect(c.pending).toBe(0);
      expect(t.over()).toBe(false);
    }
  });
});

describe('Zeitlimit je Zug: Besonderheiten', () => {
  it('Bauernskat: läuft durch, und der Computer sagt nie im Namen eines Menschen Kontra', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const c = fakeClock();
      const core = new BauernHostCore(room(), newOnlineBauernTable(['A', 'B'], { rules: BAUERN_RULES, games: 6, moveTime: 60 }, seed), c);
      c.run();
      expect(core.table.game.phase).toBe('finished');
      expect(core.table.game.actions.some((a) => a.type === 'kontra')).toBe(false);
    }
    // Zwölf ganze Spiele, bei denen der Computer jeden Zug ausrechnet: auf GitHub je nach Rechner 15 bis 30 Sekunden.
  }, 90_000);

  it('Skat: auch neben den stärksten Computern, die im Hintergrund rechnen', async () => {
    // Ohne Worker werden die Computergegner erst beim ersten Zug geladen.
    await import('../src/bot-jobs');
    const c = fakeClock();
    // Geber 2 (der Computer): Es reizen zuerst die Menschen.
    const core = new SkatHostCore(room(), newOnlineSkatTable(['A', 'B'], { rules: KNEIPE_RULES, rounds: 2, level: 'profi', moveTime: 30 }, 5, 2), c);
    for (let i = 0; i < 50 && !c.seen.includes(30_000); i++) {
      await new Promise((r) => setTimeout(r, 0));
      c.run(1);
    }
    expect(c.seen).toContain(30_000);
    core.stop();
  });

  it('Schwimmen: gilt auch in der nächsten Partie', () => {
    const c = fakeClock();
    const core = new SchwimmenHostCore(room(), newOnlineMatch(['A', 'B'], { rules: { ...SCHWIMMEN_RULES, lives: 1 }, level: 'leicht', seats: 2, moveTime: 120 }, 5), c);
    for (let i = 0; i < 40 && core.table.winner === null; i++) {
      c.run();
      if (core.table.winner === null) [0, 1].forEach((p) => core.markReady(p, core.table.no));
    }
    expect(core.table.winner).not.toBeNull();
    const { no } = core.table;
    [0, 1].forEach((p) => core.markReady(p, no));
    expect(core.table.winner).toBeNull();
    expect(core.table.moveTime).toBe(120);
  });

  it('nur die angebotenen Zeiten gelten', () => {
    expect(extrasFrom({ moveTime: 45, tips: [] })).toEqual({});
    expect(extrasFrom({ moveTime: 60, tips: [0] })).toEqual({ moveTime: 60, tips: true });
  });
});
