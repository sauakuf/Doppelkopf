import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BAUERN_RULES, KNEIPE_RULES, bauernBotAction, createRng } from '@doppelkopf/skat-engine';
import { DEFAULT_RULES as SCHAFKOPF_RULES } from '@doppelkopf/schafkopf-engine';
import { League } from '../../../server/league';
import { openSqlite } from '../../../server/sqlite-node';
import { MAU_RULES } from '../src/games/maumau/engine';
import { mauAct, mauComputerMove, newMauTable } from '../src/games/maumau/mau-table';
import { bauernHand, mauHand, rommeHand, schafkopfHand, schwimmenHand, skatHand, stHand } from '../src/games/saved/from-table';
import { KITS, checkHand, cleanHand, compareHands, scriptedMove, summarizeHand } from '../src/games/saved/hand';
import { nextStop, replayFrames } from '../src/games/saved/replay';
import { type GameHand, type HandKind, type Move, HAND_KINDS } from '../src/games/saved/types';
import { newRommeTable, rommeAct, rommeComputerMove, sanitizeRommeOptions } from '../src/games/romme/romme-table';
import { act as schafkopfAct, botJob, newTable as newSchafkopf, runBotJob } from '../src/games/schafkopf/table';
import { DEFAULT_RULES as SCHWIMMEN_RULES, applyAction as applySchwimmen } from '../src/games/schwimmen/engine';
import { botMove, newMatch } from '../src/games/schwimmen/table';
import { bauernAct, newBauernTable, newSkatTable, skatAct, skatBotMove } from '../src/games/skat/skat-table';
import { newStTable, sanitizeOptions, stAct, stBotMove } from '../src/games/stiche/st-table';
import { HANDS_MAX } from '../src/saved-hands';

const allBots = <P extends { computer: boolean }>(players: P[]): P[] => players.map((p) => ({ ...p, computer: true }));

/** Ein Spiel, das nur Computer spielen; danach das Blatt aus Sicht von `me`. null: eingepasst oder zu kurz. */
const PLAY: Record<HandKind, (seed: number, me: number) => GameHand | null> = {
  skat(seed, me) {
    const t0 = newSkatTable({ rules: { ...KNEIPE_RULES, ramsch: true }, rounds: 1, levels: ['leicht', 'leicht'] }, seed);
    let t = { ...t0, session: { ...t0.session, players: allBots(t0.session.players) } };
    while (t.game.phase !== 'finished') t = skatAct(t, skatBotMove(t)!);
    return skatHand(t, me, 'franzoesisch');
  },
  bauernskat(seed, me) {
    let t = newBauernTable(BAUERN_RULES, 'leicht', 6, seed);
    const rng = createRng(seed);
    while (t.game.phase !== 'finished') t = bauernAct(t, (bauernBotAction(t.game, 0, 'leicht', rng) ?? bauernBotAction(t.game, 1, 'leicht', rng))!);
    return bauernHand(t, me as 0 | 1, 'deutsch');
  },
  schafkopf(seed, me) {
    const t0 = newSchafkopf(['Du'], { rules: { ...SCHAFKOPF_RULES, allPass: 'ramsch' }, rounds: 1, levels: ['leicht', 'leicht', 'leicht'] }, seed % 4);
    let t = { ...t0, session: { ...t0.session, players: allBots(t0.session.players) } };
    while (t.game.phase !== 'finished') t = schafkopfAct(t, runBotJob(botJob(t)!)!);
    return schafkopfHand(t, me, 'deutsch');
  },
  stiche(seed, me) {
    const t0 = newStTable(['Du'], sanitizeOptions({ seats: 4, course: 'runter', top: 7 }), seed);
    let t = { ...t0, players: allBots(t0.players) };
    while (!t.game.scores) t = stAct(t, stBotMove(t)!);
    return stHand(t, me);
  },
  maumau(seed, me) {
    const t0 = newMauTable(['Du'], { rules: MAU_RULES, games: 5, level: 'mittel', seats: 5 }, seed);
    let t = { ...t0, players: allBots(t0.players) };
    while (t.game.winner === null) t = mauAct(t, mauComputerMove(t)!);
    return mauHand(t, me, 'franzoesisch');
  },
  schwimmen(seed, me) {
    const m0 = newMatch(['Du'], { seats: 4, level: 'mittel', rules: SCHWIMMEN_RULES }, seed);
    let m = { ...m0, players: allBots(m0.players) };
    while (m.round.phase !== 'finished') m = applySchwimmen(m, botMove(m)!);
    return schwimmenHand(m, me, 'franzoesisch');
  },
  romme(seed, me) {
    const t0 = newRommeTable(['Du'], sanitizeRommeOptions({ seats: 4 }), seed);
    let t = { ...t0, players: allBots(t0.players) };
    while (t.game.winner === null) t = rommeAct(t, rommeComputerMove(t)!);
    return rommeHand(t, me);
  },
};
const played = (kind: HandKind, from: number, me = 0): GameHand => {
  for (let seed = from; ; seed++) {
    const h = PLAY[kind](seed, me);
    if (h) return h;
  }
};
/** Noch einmal spielen: Der Mensch spielt `mine` (ohne Angabe wie damals), die anderen nach Drehbuch, danach `null`. */
function replay(h: GameHand, change?: { at: number; to: Move }): { actions: Move[]; scripted: boolean } {
  const kit = KITS[h.kind];
  let t = kit.table(h.start, h.names, h.names.map(() => 'mittel'), 1);
  const actions: Move[] = [];
  while (!kit.over(t)) {
    const own = h.actions[actions.length];
    const next = change && actions.length === change.at ? change.to : (scriptedMove(h, t, actions) ?? (own?.seat === 0 && !change ? own : null));
    if (!next) return { actions, scripted: false };
    t = kit.act(t, next);
    actions.push(next);
  }
  return { actions, scripted: true };
}

describe.each(HAND_KINDS)('Blatt speichern: %s', (kind) => {
  it('lässt sich nach dem Weg über JSON nachspielen, von jedem Platz aus mit demselben Ergebnis', async () => {
    for (const me of [0, 1]) {
      const h = played(kind, 20, me);
      expect(h.names[0]).toBe('Du');
      const clean = await checkHand(JSON.parse(JSON.stringify(h)));
      const s = summarizeHand({ id: 'x', t: 1, game: clean, tries: [{ t: 2, actions: clean.actions }] });
      expect(s).toMatchObject({ game: kind, tries: [s.score] });
      expect(s.title && s.text && s.score).toBeTruthy();
    }
  });

  it('spielt man wie damals, spielen auch die anderen wie damals', () => {
    const h = played(kind, 40);
    const r = replay(h);
    expect(r.scripted).toBe(true);
    expect(r.actions).toEqual(h.actions);
    const x = compareHands(h, r.actions);
    expect(x.gain).toBe(0);
    expect(x.turn).toBeNull();
    expect(x.rows.every((row) => row.before === row.after)).toBe(true);
    expect(x.tricks.every((t) => t.same)).toBe(true);
  });

  it('jeder Zug lässt sich in Worte fassen', () => {
    for (let seed = 1; seed <= 15; seed++) {
      const h = PLAY[kind](seed, 0);
      for (const a of h?.actions ?? []) expect(KITS[kind].tell(a, h!.deck)).toMatch(/^[^{}]+$/);
      for (const t of h ? compareHands(h, h.actions).tricks : []) for (const p of t.before!.plays) expect(KITS[kind].cardLabel(p.card as never, h!.deck)).not.toContain('undefined');
    }
  });

  it('verfälschte Blätter fallen auf', async () => {
    const h = played(kind, 60);
    const first = h.actions.findIndex((a) => a.seat === 0);
    const start = JSON.parse(JSON.stringify(h.start)) as Record<string, unknown>;
    for (const k of Object.keys(start)) if (Array.isArray(start[k]) && k !== 'lives') start[k] = (start[k] as unknown[]).slice(1);
    if (start.deal) start.deal = { ...(start.deal as object), stock: [] };
    for (const bad of [null, {}, { ...h, kind: 'poker' }, { ...h, names: h.names.slice(1) }, { ...h, actions: h.actions.slice(0, -1) }, { ...h, actions: h.actions.filter((_, i) => i !== first) }, { ...h, start }, { ...h, names: ['x'.repeat(30_000)] }])
      await expect((async () => checkHand(bad as GameHand))()).rejects.toThrow();
  });
});

describe.each(HAND_KINDS.filter((k) => k !== 'skat'))('Spiel ansehen: %s', (kind) => {
  it('ein Bild je Zug, mit Satz und Ergebnis am Ende', () => {
    for (let seed = 1; seed <= 15; seed++) {
      const h = PLAY[kind](seed, seed % 2);
      if (!h) continue;
      const frames = replayFrames(h);
      expect(frames).toHaveLength(h.actions.length + 1);
      frames.forEach((f, i) => {
        expect(f.said).toMatch(i ? /^(Du hast|\S.* hat) .+\.$/ : /gegeben/);
        expect(f.said + f.head + f.end + f.seats.map((s) => s.note).join()).not.toMatch(/undefined|NaN|\[object/);
        expect(f.seats.filter((s) => s.active).length).toBeLessThanOrEqual(1);
        expect(!!f.end).toBe(i === frames.length - 1);
      });
      expect(frames.filter((f) => f.stop).length).toBeGreaterThan(0);
    }
  });
});

describe('Spiel ansehen', () => {
  it('Stichspiele: jeder Stich ist eine Sprungstelle mit genau einer gewinnenden Karte', () => {
    for (const [kind, size, tricks] of [['bauernskat', 2, 16], ['schafkopf', 4, 8], ['stiche', 4, 7]] as const) {
      const stops = replayFrames(played(kind, 3)).filter((f) => f.stop);
      expect(stops).toHaveLength(tricks);
      for (const f of stops) {
        const trick = f.mid.at(-1)!.cards;
        expect(trick).toHaveLength(size);
        expect(trick.filter((c) => c!.win)).toHaveLength(1);
        expect(f.said).toContain('Stich an ');
      }
    }
  });

  it('Mau-Mau: Gezogene Karten werden genannt und hervorgehoben, vergessenes „Mau“ und Aussetzen stehen dabei', () => {
    let drawn = 0;
    const said: string[] = [];
    for (let seed = 1; seed <= 25; seed++) {
      const h = played('maumau', seed);
      replayFrames(h).forEach((f, i) => {
        said.push(f.said);
        const a = h.actions[i - 1];
        if (a?.type !== 'draw') return;
        const fresh = f.seats[a.seat]!.rows[0]!.cards.filter((c) => c!.fresh).length;
        if (fresh) drawn++;
        expect(f.said.includes('nichts mehr')).toBe(fresh === 0);
      });
    }
    expect(drawn).toBeGreaterThan(20);
    expect(said.some((x) => /(musst|muss) aussetzen\.$/.test(x))).toBe(true);
  });

  it('springt zur nächsten Stelle, sonst an den Rand', () => {
    const stops = [false, false, true, false, true, false];
    expect([nextStop(stops, 0, 1), nextStop(stops, 2, 1), nextStop(stops, 4, 1), nextStop(stops, 4, -1), nextStop(stops, 2, -1)]).toEqual([2, 4, 5, 2, 0]);
  });
});

describe('Vergleich', () => {
  it('Stiche ansagen: Eine andere Ansage steht als Satz da, danach entscheiden die Computer selbst', () => {
    const h = played('stiche', 7);
    const at = h.actions.findIndex((a) => a.seat === 0);
    const was = (h.actions[at] as Move & { tricks: number }).tricks;
    const to = { type: 'bid', seat: 0, tricks: was === 2 ? 3 : 2 };
    const { actions, scripted } = replay(h, { at, to });
    expect(scripted).toBe(false);
    // Von selbst zu Ende spielen: alle legen die erste erlaubte Karte.
    const kit = KITS.stiche;
    let t = actions.reduce((s, a) => kit.act(s, a), kit.table(h.start, h.names, h.names.map(() => 'mittel'), 1));
    t = { ...t, players: allBots(t.players) };
    while (!kit.over(t)) {
      const a = stBotMove(t)!;
      actions.push(a);
      t = kit.act(t, a);
    }
    const x = compareHands(h, actions);
    expect(x.turn).toMatch(new RegExp(`^Diesmal hast du ${to.tricks} Stiche angesagt, damals ${was} Stiche?\\.$`));
    expect(x.rows.find((r) => r.label === 'Deine Ansage')).toEqual({ label: 'Deine Ansage', before: String(was), after: String(to.tricks) });
  });

  it('Mau-Mau: Ein vergessenes „Mau“ ändert das Drehbuch nicht von selbst', () => {
    for (let seed = 1; ; seed++) {
      const h = played('maumau', seed);
      const mau = h.actions.findIndex((a) => a.type === 'mau' && a.seat === 0);
      if (mau < 0) continue;
      const before = h.actions.slice(0, mau);
      const kit = KITS.maumau;
      const t = before.reduce((s, a) => kit.act(s, a), kit.table(h.start, h.names, h.names.map(() => 'mittel'), 1));
      const next = h.actions[mau + 1]!;
      if (next.seat === 0) break;
      expect(scriptedMove(h, t, before)).toEqual(next);
      break;
    }
  });
});

describe('Server und Gerät', () => {
  beforeEach(() => vi.resetModules());

  it('je Spiel eine eigene Liste; ältere Versionen sehen nur Doppelkopf', async () => {
    const l = new League(openSqlite());
    const { secret } = await l.createAccount('Till');
    const skat = played('skat', 1);
    const mau = played('maumau', 1);
    await l.handle('blatt-speichern', { secret, game: skat });
    await l.handle('blatt-speichern', { secret, game: mau });
    await l.handle('blatt-speichern', { secret, game: mau, tries: [{ t: 5, actions: mau.actions }] });
    const list = async (game?: string) => ((await l.handle('blatt-liste', { secret, game })) as { hands: { id: string; tries: string[] }[] }).hands;
    expect(await list()).toEqual([]);
    expect(await list('skat')).toHaveLength(1);
    const [m] = await list('maumau');
    expect(m!.tries).toHaveLength(1);
    expect(await l.handle('blatt-laden', { secret, id: m!.id })).toMatchObject({ game: cleanHand(mau) });
    await expect(l.handle('blatt-speichern', { secret, game: { ...mau, actions: mau.actions.slice(0, -1) } })).rejects.toMatchObject({ status: 400 });
    for (let i = 1; i < HANDS_MAX; i++) await l.handle('blatt-speichern', { secret, game: played('maumau', 100 + i * 7) });
    await expect(l.handle('blatt-speichern', { secret, game: played('maumau', 5000) })).rejects.toMatchObject({ status: 409 });
    await l.handle('blatt-speichern', { secret, game: played('skat', 5000) });
    expect(await list('skat')).toHaveLength(2);
  });

  it('ohne Konto auf dem Gerät', async () => {
    const mem = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
    const { addTry, listHands, loadHand, saveHand } = await import('../src/saved-hands-store');
    const h = played('schwimmen', 1);
    expect((await saveHand(h)).where).toBe('gerät');
    expect((await listHands('skat', summarizeHand)).hands).toEqual([]);
    const { hands } = await listHands<GameHand, ReturnType<typeof summarizeHand>>('schwimmen', summarizeHand);
    expect(hands).toHaveLength(1);
    await addTry(await loadHand<GameHand>(hands[0]!.id), h.actions, 9);
    expect((await listHands<GameHand, ReturnType<typeof summarizeHand>>('schwimmen', summarizeHand)).hands[0]!.tries).toHaveLength(1);
    vi.unstubAllGlobals();
  });
});
