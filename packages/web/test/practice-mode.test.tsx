import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DDV_RULES, DEFAULT_RULES, SEATS, type Seat, armutCardCount, cardId, createGame, createRng, handSizeFor, isTrump, parseCardId, soloAllowed } from '@doppelkopf/engine';
import { PracticeAfter, PracticeSetup } from '../src/components/Practice';
import { type Offset, type PracticeDeal, type PracticeWish, chanceFits, dealFromSaved, dealWithTrumps, impossible, leadOf, masterChance, playOpening, searchDeal, withLead, withSeat } from '../src/practice';
import { findDeal, loadWish, saveWish } from '../src/practice-store';
import { dailyTable } from '../src/daily';
import { sharedFromTable, tableFromShared } from '../src/share';

const wish = (w: Partial<PracticeWish>): PracticeWish => ({ kind: 'solo', from: null, chance: { mode: 'egal', pct: 60 }, level: 'mittel', ...w });
function find(w: PracticeWish, rules = DEFAULT_RULES, seed = 1): PracticeDeal {
  for (let i = 0; i < 100; i++) {
    const d = searchDeal(w, rules, seed * 1000 + i);
    if (d) return d;
  }
  throw new Error('kein Blatt gefunden');
}
const startOf = (d: PracticeDeal) => tableFromShared(d.game, 'start').game;
const text = (el: React.ReactElement) => renderToStaticMarkup(el).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('Übungsblatt suchen', () => {
  it('eigene Armut: Du hast eine, und jemand nimmt sie mit', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const d = find(wish({ kind: 'armut' }), DEFAULT_RULES, seed);
      const { human } = d.game;
      expect(armutCardCount(d.game.hands[human]!.map(parseCardId), DEFAULT_RULES)).not.toBeNull();
      const end = playOpening(startOf(d), human, { type: 'armut' }, 'mittel', d.seed);
      expect(end.contract).toMatchObject({ type: 'armut', poor: human });
      expect(end.phase).toBe('armut-rueckgabe');
    }
  });

  it.each([1, 2, 3] as Offset[])('angebotene Armut vom Platz %i: Du wirst gefragt, auch von Geübten', (from) => {
    const d = find(wish({ kind: 'angebot', from }));
    const { human } = d.game;
    const end = playOpening(startOf(d), human, { type: 'gesund' }, 'mittel', d.seed);
    expect(end).toMatchObject({ phase: 'armut-angebot', turn: human, contract: { type: 'armut', poor: (human + from) % 4 } });
  });

  it('Solo: Die Gewinnchance passt zum Wunsch, und kein Computer kommt mit einem Solo zuvor', () => {
    for (const chance of [{ mode: 'mindestens', pct: 50 }, { mode: 'bereich', pct: 20 }, { mode: 'egal', pct: 60 }] as const) {
      const d = find(wish({ chance, level: 'schwer' }));
      const { kind, win } = d.solo!;
      expect(soloAllowed(kind, DEFAULT_RULES)).toBe(true);
      expect(chanceFits(win, chance)).toBe(true);
      const end = playOpening(startOf(d), d.game.human, { type: 'solo', kind }, 'schwer', d.seed);
      expect(end.contract).toMatchObject({ type: 'solo', soloist: d.game.human, kind });
    }
  }, 60_000);

  it('Bereiche: untere Grenze gehört dazu, die obere nicht', () => {
    expect([0.6, 0.699, 0.7].map((x) => chanceFits(x, { mode: 'bereich', pct: 60 }))).toEqual([true, true, false]);
    expect(chanceFits(1, { mode: 'mindestens', pct: 60 })).toBe(true);
  });

  it('die Chance mit dem Meister steigt mit der Schätzung und bleibt zwischen 0 und 1', () => {
    const xs = Array.from({ length: 21 }, (_, i) => masterChance(i / 20));
    xs.forEach((x, i) => expect(x).toBeGreaterThan(i ? xs[i - 1]! : 0));
    expect(xs[20]).toBeLessThan(1);
    // Offene Probespiele sind zu optimistisch.
    expect(masterChance(0.7)).toBeLessThan(0.6);
  });

  it('gezieltes Geben: ganzes Kartenspiel und höchstens so viele Trümpfe wie erlaubt', () => {
    for (const rules of [DEFAULT_RULES, { ...DEFAULT_RULES, withNines: false }]) {
      const hands = dealWithTrumps(rules, [4, 6, 6, 12], createRng(5));
      expect(hands.map((h) => h.length)).toEqual(SEATS.map(() => handSizeFor(rules)));
      expect(new Set(hands.flat().map(cardId)).size).toBe(4 * handSizeFor(rules));
      const trumps = hands.map((h) => h.filter((c) => isTrump(c, 'karo')).length);
      trumps.forEach((n, i) => expect(n).toBeLessThanOrEqual([4, 6, 6, 12][i]!));
    }
  });

  it('sagt, wenn die Regeln das Blatt nicht hergeben', () => {
    expect(impossible('armut', DDV_RULES)).toContain('keine Armut');
    expect(impossible('solo', DDV_RULES)).toBeNull();
    expect(impossible('zufall', DDV_RULES)).toBeNull();
  });
});

describe('dieselben Karten noch einmal', () => {
  const d = find(wish({ kind: 'zufall' }));

  it('andere Reihenfolge: nur wer herauskommt, ändert sich', () => {
    for (const lead of SEATS) {
      const x = withLead(d, lead);
      expect(leadOf(x)).toBe(lead);
      expect(startOf(x).turn).toBe(lead);
      expect([x.game.hands, x.game.names, x.game.human]).toEqual([d.game.hands, d.game.names, d.game.human]);
    }
  });

  it('Platz tauschen: Du bekommst Karten und Platz des Nachbarn, er deine', () => {
    const { human, names, hands } = d.game;
    const left = ((human + 1) % 4) as Seat;
    const x = withSeat({ ...d, solo: { kind: 'damen', win: 0.5 } }, 1);
    expect(x.game.human).toBe(left);
    expect(x.game.names[left]).toBe('Du');
    expect(x.game.names[human]).toBe(names[left]);
    expect(x.game.levels.map((l) => l === null)).toEqual(SEATS.map((s) => s === left));
    expect(x.game.hands).toEqual(hands);
    expect(leadOf(x)).toBe(leadOf(d));
    expect(x.solo).toBeUndefined();
    const t = tableFromShared(x.game, 'start');
    expect([t.human, t.next.seatPlayers[left]]).toEqual([left, 0]);
    // Zurück auf den alten Platz.
    expect(withSeat(x, 3).game).toEqual(d.game);
  });

  it('gespeichertes Blatt: dieselben Karten und derselbe Platz, ohne Pflichtsolo', () => {
    const saved = sharedFromTable(dailyTable('2026-12-24'));
    saved.config = { ...saved.config, dealer: 1, forcedSoloist: 2, owesPflichtsolo: [true, true, true, true], rules: { ...saved.config.rules, pflichtsolo: true } };
    const x = dealFromSaved(saved, 'schwer', 7);
    expect([x.game.hands, x.game.human, leadOf(x)]).toEqual([saved.hands, saved.human, 2]);
    expect(x.game.config).toMatchObject({ forcedSoloist: null, owesPflichtsolo: [false, false, false, false], rules: { pflichtsolo: false } });
    expect(() => createGame(x.game.config, x.game.hands.map((h) => h.map(parseCardId)))).not.toThrow();
  });
});

describe('Auswahl und Suche', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('merkt sich die Auswahl und ersetzt Ungültiges', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
    expect(loadWish('profi')).toEqual(wish({ level: 'profi' }));
    const w = wish({ kind: 'angebot', from: 2, chance: { mode: 'bereich', pct: 30 } });
    saveWish(w);
    expect(loadWish('profi')).toEqual(w);
    store.set('doppelkopf.uebung.v1', JSON.stringify({ kind: 'x', from: 9, chance: { mode: 'bereich', pct: 33 }, level: 'y' }));
    expect(loadWish('schwer')).toEqual(wish({ level: 'schwer', chance: { mode: 'bereich', pct: 60 } }));
  });

  it('hört auf, wenn man abbricht', async () => {
    const stop = new AbortController();
    stop.abort();
    expect(await findDeal(wish({ kind: 'zufall' }), DEFAULT_RULES, stop.signal)).toBeNull();
    expect(await findDeal(wish({ kind: 'zufall' }), DEFAULT_RULES, new AbortController().signal)).not.toBeNull();
  });

  it('Dialoge bauen sich auf', () => {
    const no = () => undefined;
    const setup = (w: PracticeWish, why: string | null = null) => text(<PracticeSetup wish={w} blocked={() => why} error="" onChange={no} onStart={no} onExit={no} />);
    expect(setup(wish({ chance: { mode: 'bereich', pct: 30 } }))).toContain('30 bis 40 %');
    expect(setup(wish({ kind: 'angebot', from: 1 }))).toContain('viele Trümpfe');
    expect(setup(wish({ kind: 'armut' }), 'In deinen Regeln gibt es keine Armut.')).toContain('keine Armut');
    const d = { ...find(wish({ kind: 'zufall' })), solo: { kind: 'damen' as const, win: 0.62 } };
    const after = text(<PracticeAfter deal={d} wish={wish({})} onNext={no} onPlay={no} onChoose={no} onExit={no} onClose={no} />);
    for (const part of ['Damensolo', '62 von 100', 'Nochmal spielen', 'kommt heraus', 'Links: ']) expect(after).toContain(part);
  });
});
