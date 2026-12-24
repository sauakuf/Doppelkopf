import { describe, expect, it } from 'vitest';
import { BAUERN_RULES, KNEIPE_RULES, cardId, ratedSession } from '@doppelkopf/skat-engine';
import { DEFAULT_RULES as SCHAFKOPF_RULES } from '@doppelkopf/schafkopf-engine';
import { dealOf } from '@doppelkopf/stiche-engine';
import type { HostRoom } from '../src/net/room';
import { MAU_RULES, mauId } from '../src/games/maumau/engine';
import { MauHostCore, mauView } from '../src/games/maumau/mau-online';
import { mauComputerMove, mauAct, mauNextGame, newMauTable, sanitizeMauRules } from '../src/games/maumau/mau-table';
import { SchafkopfHostCore, newOnlineTable } from '../src/games/schafkopf/online';
import { sanitizeRules as sanitizeSchafkopf } from '../src/games/schafkopf/table';
import { ROMME_RULES } from '../src/games/romme/engine';
import { cardId as rommeId } from '../src/games/romme/melds';
import { RommeHostCore, rommeView } from '../src/games/romme/romme-online';
import { newRommeTable, sanitizeRommeRules } from '../src/games/romme/romme-table';
import { DEFAULT_RULES as SCHWIMMEN_RULES } from '../src/games/schwimmen/engine';
import { SchwimmenHostCore, newOnlineMatch, viewFor } from '../src/games/schwimmen/online';
import { sanitizeRules as sanitizeSchwimmen } from '../src/games/schwimmen/table';
import { BauernHostCore, newOnlineBauernTable, sanitizeBauernRules } from '../src/games/skat/bauern-online';
import { SkatHostCore, newOnlineSkatTable, sanitizeSkatRules } from '../src/games/skat/skat-online';
import { newSkatTable, skatAct, skatBotMove, skatCanRematch, skatNextGame, type SkatTable } from '../src/games/skat/skat-table';
import { StHostCore } from '../src/games/stiche/st-online';
import { newStTable, sanitizeOptions } from '../src/games/stiche/st-table';
import { withExtras } from '../src/games/table-extras';

/** Uhr, die alles gleich nacheinander ausführt. */
function clock() {
  const due: { fn: () => void }[] = [];
  return {
    set: (fn: () => void) => {
      const t = { fn };
      due.push(t);
      return t;
    },
    clear: (t: unknown) => void due.splice(due.indexOf(t as (typeof due)[number]) >>> 0, 1),
    run(max = 5000) {
      for (let i = 0; i < max && due.length; i++) due.shift()!.fn();
    },
  };
}
const room = () => ({ dealt: () => false, setHandlers: () => {}, sendState: () => {}, isOnline: () => true, started: true }) as unknown as HostRoom;
const X = { moveTime: 30 };
const on = { rematch: true };
const left = (hands: string[]) => hands.map((_, i) => hands[(i + hands.length - 1) % hands.length]!);
const ids = (hands: readonly (readonly { suit: string; rank: string }[])[]) => hands.map((h) => h.map((c) => cardId(c as never)).sort().join());

interface Core { markReady(p: number, no: number): void; wishRematch(p: number, no: number, on: boolean): void }
interface Open { core: Core; no: () => number; over: () => boolean; again: () => boolean; hands: () => string[]; wishes: () => number[] | undefined }

/** Je Spiel: Tisch mit zwei Menschen, deren Züge das Zeitlimit übernimmt. `hands`: gegebene Karten je Teilnehmer. */
const games: [string, (rules: object, seed: number, c: ReturnType<typeof clock>) => Open][] = [
  ['Skat', (r, seed, c) => {
    const core = new SkatHostCore(room(), newOnlineSkatTable(['A', 'B'], { rules: { ...KNEIPE_RULES, ...r }, rounds: 2, level: 'leicht', ...X }, seed, 0), c as never);
    return { core, no: () => core.table.session.games.length, over: () => core.table.game.phase === 'finished' && core.table.game.result!.type !== 'eingepasst', again: () => !!core.table.next.rematch, hands: () => [0, 1, 2].map((p) => ids(core.table.game.initialHands)[core.table.next.seatPlayers.indexOf(p)]!), wishes: () => core.table.rematch };
  }],
  ['Bauernskat', (r, seed, c) => {
    const core = new BauernHostCore(room(), newOnlineBauernTable(['A', 'B'], { rules: { ...BAUERN_RULES, ...r }, games: 6, ...X }, seed), c as never);
    return { core, no: () => core.table.history.length, over: () => core.table.game.phase === 'finished', again: () => !!core.table.again, hands: () => ids(core.table.game.initialDeal.hidden), wishes: () => core.table.rematch };
  }],
  ['Schafkopf', (r, seed, c) => {
    const core = new SchafkopfHostCore(room(), newOnlineTable(['A', 'B'], { rules: { ...SCHAFKOPF_RULES, allPass: 'ramsch', ...r }, rounds: 2, level: 'leicht', ...X }, 0), c as never);
    return { core, no: () => core.table.session.games.length, over: () => core.table.game.phase === 'finished', again: () => !!core.table.again, hands: () => ids(core.table.game.initialHands), wishes: () => core.table.rematch };
  }],
  ['Stiche ansagen', (r, seed, c) => {
    const o = sanitizeOptions({ seats: 3, course: 'runter', top: 5, rules: r });
    const core = new StHostCore(room(), withExtras(newStTable(['A', 'B'], o, seed), X), c as never);
    return { core, no: () => core.table.history.length, over: () => !!core.table.game.scores, again: () => !!core.table.again, hands: () => ids(dealOf(core.table.game).hands), wishes: () => core.table.rematch };
  }],
  ['Mau-Mau', (r, seed, c) => {
    const core = new MauHostCore(room(), withExtras(newMauTable(['A', 'B'], { rules: { ...MAU_RULES, ...r }, games: 5, level: 'leicht', seats: 3 }, seed), X), c as never);
    return { core, no: () => core.table.history.length, over: () => core.table.game.winner !== null, again: () => !!core.table.again, hands: () => ids(core.table.game.deal!.hands), wishes: () => core.table.rematch };
  }],
  ['Schwimmen', (r, seed, c) => {
    const core = new SchwimmenHostCore(room(), newOnlineMatch(['A', 'B'], { rules: { ...SCHWIMMEN_RULES, ...r }, level: 'leicht', seats: 3, ...X }, seed), c as never);
    return { core, no: () => core.table.no, over: () => core.table.round.phase === 'finished', again: () => !!core.table.again, hands: () => ids(core.table.round.deal!.hands), wishes: () => core.table.rematch };
  }],
  ['Rommé', (r, seed, c) => {
    const core = new RommeHostCore(room(), withExtras(newRommeTable(['A', 'B'], { rules: { ...ROMME_RULES, ...r }, games: 5, level: 'leicht', seats: 3 }, seed), X), c as never);
    return { core, no: () => core.table.history.length, over: () => core.table.game.winner !== null, again: () => !!core.table.again, hands: () => core.table.game.deal!.hands.map((h) => h.map(rommeId).sort().join()), wishes: () => core.table.rematch };
  }],
];

describe.each(games)('Revanche online: %s', (_, open) => {
  const played = (rules: object) => {
    for (let seed = 5; ; seed++) {
      const c = clock();
      const t = open(rules, seed, c);
      c.run();
      if (t.over()) return { ...t, c };
    }
  };

  it('erst wenn alle Menschen wollen, gibt es dieselben Karten, jeder bekommt das Blatt seines rechten Nachbarn', () => {
    const t = played(on);
    const before = t.hands();
    const no = t.no();
    t.core.markReady(1, no);
    // B hatte schon weitergedrückt und wird noch einmal gefragt.
    t.core.wishRematch(0, no, true);
    expect(t.wishes()).toEqual([0]);
    expect(t.no()).toBe(no);
    t.core.wishRematch(1, no, true);
    expect(t.no()).toBe(no + 1);
    expect(t.again()).toBe(true);
    // Beim Skat sitzt nach dem Geben jeder einen Platz weiter; die Blätter bleiben liegen.
    expect(t.hands()).toEqual(left(before));
    expect(t.wishes()).toBeUndefined();
    t.c.run();
    if (!t.over()) return;
    t.core.markReady(0, no + 1);
    t.core.markReady(1, no + 1);
    expect(t.again()).toBe(false);
  });

  it('möchte einer nicht, geht es mit neuen Karten weiter', () => {
    const t = played(on);
    const before = t.hands();
    const no = t.no();
    t.core.wishRematch(0, no, true);
    t.core.markReady(1, no);
    expect(t.no()).toBe(no + 1);
    expect(t.again()).toBe(false);
    expect([...t.hands()].sort()).not.toEqual([...before].sort());
  });

  it('ohne die Regel gibt es keine', () => {
    const t = played({});
    t.core.wishRematch(0, t.no(), true);
    expect(t.wishes() ?? []).toEqual([]);
  });
});

describe('Revanche: Besonderheiten', () => {
  it('bleibt beim Prüfen der Regeln erhalten, ist sonst aus', () => {
    for (const f of [sanitizeSkatRules, sanitizeBauernRules, sanitizeSchafkopf, sanitizeMauRules, sanitizeRommeRules, sanitizeSchwimmen, (r: unknown) => sanitizeOptions({ rules: r }).rules]) {
      expect(f(on).rematch).toBe(true);
      expect(f({ rematch: 'ja' }).rematch).toBeUndefined();
    }
  });

  it('Mau-Mau, Rommé und Schwimmen: Wie gegeben wurde, erfährt niemand vor dem Ende', () => {
    const mau = newMauTable(['A', 'B'], { rules: MAU_RULES, games: 5, level: 'leicht', seats: 2 }, 5);
    expect(mau.game.deal).toBeDefined();
    expect(mauView(mau, 1).game.deal).toBeUndefined();
    const romme = newRommeTable(['A', 'B'], { rules: ROMME_RULES, games: 5, level: 'leicht', seats: 2 }, 5);
    expect(romme.game.deal).toBeDefined();
    expect(rommeView(romme, 1).game.deal).toBeUndefined();
    const m = newOnlineMatch(['A', 'B'], { rules: SCHWIMMEN_RULES, level: 'leicht', seats: 2 }, 5);
    expect(viewFor(m, 1).round.deal).toBeUndefined();
  });

  it('Mau-Mau: Der Stapel ist neu gemischt, die erste Karte dieselbe', () => {
    let t = newMauTable(['Du'], { rules: { ...MAU_RULES, ...on }, games: 5, level: 'leicht', seats: 3 }, 5);
    t = { ...t, players: t.players.map((p) => ({ ...p, computer: true })) };
    while (t.game.winner === null) t = mauAct(t, mauComputerMove(t)!);
    const u = mauNextGame(t, true);
    expect(u.game.deal!.first).toEqual(t.game.deal!.first);
    expect(u.game.stock.map(mauId).sort()).toEqual(t.game.deal!.stock.map(mauId).sort());
    expect(u.game.stock.map(mauId)).not.toEqual(t.game.deal!.stock.map(mauId));
  });

  it('Skat gegen Computer: eine Liste mit Revanche zählt nicht für die Rangliste', () => {
    const finish = (t: SkatTable): SkatTable => {
      const auto = { ...t, session: { ...t.session, players: t.session.players.map((p) => ({ ...p, computer: true })) } };
      let s = auto;
      while (s.game.phase !== 'finished') s = skatAct(s, skatBotMove(s)!);
      return { ...t, game: s.game };
    };
    let t = finish(newSkatTable({ rules: { ...KNEIPE_RULES, ramsch: true, ...on }, rounds: 1, levels: ['leicht', 'leicht'] }, 5));
    expect(skatCanRematch(t)).toBe(true);
    t = finish(skatNextGame(t, true));
    expect(t.next.rematch).toBe(true);
    expect(ratedSession(t.session)).toBe(true);
    // Eine Revanche nach dem letzten Spiel der Liste gibt es nicht.
    t = finish(skatNextGame(t));
    expect(skatCanRematch(t)).toBe(false);
    t = skatNextGame(t, true);
    expect(t.session.finished).toBe(true);
    expect(ratedSession(t.session)).toBe(false);
    expect(ratedSession({ ...t.session, players: t.session.players.map((p) => ({ ...p, computer: false })) })).toBe(true);
  });
});

describe('Einsteigen während einer Revanche', () => {
  it('Stiche ansagen: Geht das Ansagen zurück, bleiben die Karten der Revanche', () => {
    let handlers: { take?: (p: number, name: string) => void } = {};
    const r = { ...room(), dealt: () => false, setHandlers: (h: typeof handlers) => (handlers = h) } as unknown as HostRoom;
    const o = sanitizeOptions({ seats: 3, course: 'runter', top: 5, rules: on });
    const c = clock();
    const core = new StHostCore(r, withExtras(newStTable(['A', 'B'], o, 5), X), c as never);
    c.run();
    const no = core.table.history.length;
    core.wishRematch(0, no, true);
    core.wishRematch(1, no, true);
    expect(core.table.again).toBe(true);
    const given = ids(core.table.game.hands);
    // Bis der Computer auf Platz 2 angesagt hat; für die Menschen sagt nach dem Zeitlimit der Computer an.
    while (core.table.game.bids[2] === null) c.run(1);
    // Menschen dürfen nur angesagt haben, sonst geht der Platz über, wie er steht.
    expect(core.table.game.actions.every((a) => a.type === 'bid')).toBe(true);
    handlers.take!(2, 'C');
    expect(core.table.game.bids[2]).toBeNull();
    expect(core.table.players[2]).toMatchObject({ name: 'C', computer: false });
    expect(ids(dealOf(core.table.game).hands)).toEqual(given);
  });
});
