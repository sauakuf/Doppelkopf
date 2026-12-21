import { describe, expect, it } from 'vitest';
import {
  type BauernAction,
  type BauernRules,
  type BauernState,
  type Card,
  BAUERN_RULES,
  applyBauernAction,
  applyBauernActions,
  cardId,
  cardsBeforeDeclaration,
  createBauernGame,
  createBauernReport,
  createDeck,
  createRng,
  dealBauern,
  defaultBauernConfig,
  legalBauernDeclarations,
  legalBauernKontra,
  legalBauernPlays,
  openCards,
  randomBauernAction,
  replayBauernReport,
  scoreBauern,
} from '../src/index.js';
import { cards } from './helpers.js';

const run = (s: BauernState, ...a: BauernAction[]) => applyBauernActions(s, a);

/** Feste Auslage: angegebene Karten (je 8 verdeckt/offen) für Sitz 0, Rest in Deck-Reihenfolge. */
function game(fixed: { hidden0?: string; open0?: string; open1?: string } = {}, rules: Partial<BauernRules> = {}): BauernState {
  const used = new Set<string>();
  const take = (ids?: string) => {
    const cs = ids ? cards(ids) : [];
    cs.forEach((c) => used.add(cardId(c)));
    return cs;
  };
  const h0 = take(fixed.hidden0);
  const o0 = take(fixed.open0);
  const o1 = take(fixed.open1);
  const rest = createDeck().filter((c) => !used.has(cardId(c)));
  const fill = (cs: Card[]) => {
    while (cs.length < 8) cs.push(rest.shift()!);
    return cs;
  };
  const deal = { hidden: [fill(h0), [] as Card[]], open: [fill(o0), fill(o1)] };
  deal.hidden[1] = fill([]);
  return createBauernGame(defaultBauernConfig(1, { ...BAUERN_RULES, ...rules }), deal);
}

describe('Bauernskat: Auslage und Ansage', () => {
  it('8 Stapel je Spieler, Vorhand sieht vor der Ansage 4 offene Karten', () => {
    const s = createBauernGame(defaultBauernConfig(), dealBauern(5));
    expect(s.stacks.map((st) => st.length)).toEqual([8, 8]);
    expect(openCards(s, 0)).toHaveLength(8);
    expect(cardsBeforeDeclaration(s, 0)).toEqual(s.initialDeal.open[0]!.slice(0, 4));
    expect(s.turn).toBe(0);
    expect(legalBauernDeclarations(s)).toEqual(['kreuz', 'pik', 'herz', 'karo', 'grand']);
    expect(() => createBauernGame(defaultBauernConfig(), { hidden: [[], []], open: [[], []] })).toThrow();
  });

  it('Ansager spielt aus; Null nur mit Option', () => {
    const s = run(game(), { type: 'declare', seat: 0, kind: 'grand' });
    expect(s.phase).toBe('playing');
    expect(s.turn).toBe(0);
    expect(() => run(game(), { type: 'declare', seat: 0, kind: 'null' })).toThrow('nicht erlaubt');
    expect(legalBauernDeclarations(game({}, { nullspiel: true }))).toContain('null');
    expect(() => run(game(), { type: 'declare', seat: 1, kind: 'grand' })).toThrow('nicht an der Reihe');
  });

  it('Passen: dann sagt der Geber an; passen beide, Ramsch oder neu geben', () => {
    expect(() => run(game(), { type: 'pass', seat: 0 })).toThrow('nicht vereinbart');
    const g = run(game({}, { passen: true }), { type: 'pass', seat: 0 });
    expect(g.turn).toBe(1);
    const declared = run(g, { type: 'declare', seat: 1, kind: 'herz' });
    expect(declared.declarer).toBe(1);
    expect(declared.turn).toBe(1);
    const neu = run(g, { type: 'pass', seat: 1 });
    expect(neu.result?.type).toBe('eingepasst');
    const ramsch = run(game({}, { passen: true, ramsch: true }), { type: 'pass', seat: 0 }, { type: 'pass', seat: 1 });
    expect(ramsch.kind).toBe('ramsch');
    expect(ramsch.turn).toBe(0);
  });

  it('Kontra vom Gegenspieler, Re vom Ansager, nur vor der ersten Karte', () => {
    let s = run(game(), { type: 'declare', seat: 0, kind: 'grand' });
    expect(legalBauernKontra(s, 0)).toEqual([]);
    expect(legalBauernKontra(s, 1)).toEqual(['kontra']);
    s = run(s, { type: 'kontra', seat: 1, level: 'kontra' });
    expect(legalBauernKontra(s, 0)).toEqual(['re']);
    s = run(s, { type: 'kontra', seat: 0, level: 're' });
    expect(legalBauernKontra(s, 1)).toEqual([]);
    const t = run(game(), { type: 'declare', seat: 0, kind: 'grand' });
    const after = applyBauernAction(t, { type: 'play', seat: 0, card: cardId(legalBauernPlays(t)[0]!) });
    expect(legalBauernKontra(after, 1)).toEqual([]);
    expect(() => run(after, { type: 'kontra', seat: 1, level: 'kontra' })).toThrow();
    expect(legalBauernKontra(game({}, { kontra: false }), 1)).toEqual([]);
  });
});

describe('Bauernskat: Spiel', () => {
  it('nur offene Karten, Bedienpflicht, verdeckte Karte wird nach dem Stich aufgedeckt', () => {
    let s = run(
      game({ hidden0: 'herz-A', open0: 'herz-7 kreuz-7 kreuz-8 kreuz-9 kreuz-D kreuz-K kreuz-10 kreuz-A', open1: 'herz-K pik-7 pik-8 pik-9 pik-D pik-K pik-10 pik-A' }),
      { type: 'declare', seat: 0, kind: 'grand' },
    );
    expect(() => run(s, { type: 'play', seat: 0, card: 'herz-A' })).toThrow('nicht offen');
    s = run(s, { type: 'play', seat: 0, card: 'herz-7' });
    expect(legalBauernPlays(s).map(cardId)).toEqual(['herz-K']);
    expect(() => run(s, { type: 'play', seat: 1, card: 'pik-7' })).toThrow('Bedienpflicht');
    expect(openCards(s, 0).map(cardId)).not.toContain('herz-A');
    s = run(s, { type: 'play', seat: 1, card: 'herz-K' });
    expect(s.tricks[0]?.winner).toBe(1);
    expect(openCards(s, 0).map(cardId)).toContain('herz-A');
    expect(s.stacks[0]![0]!.bottomOpen).toBe(true);
    expect(s.turn).toBe(1);
  });

  it('Null endet beim ersten Stich des Ansagers', () => {
    let s = run(game({ open0: 'herz-A', open1: 'herz-7' }, { nullspiel: true }), { type: 'declare', seat: 0, kind: 'null' });
    s = run(s, { type: 'play', seat: 0, card: 'herz-A' }, { type: 'play', seat: 1, card: 'herz-7' });
    expect(s.phase).toBe('finished');
    expect(s.result?.won).toBe(false);
    expect(s.result?.scores).toEqual([-46, 0]);
  });
});

/** Ergebnis aus nachgebildeten Stichen. */
function scored(opts: { kind: BauernState['kind']; eyes0: number; tricks0: number; kontra?: number; rules?: Partial<BauernRules>; hidden0?: string; open0?: string }) {
  const base = game({ hidden0: opts.hidden0, open0: opts.open0 }, opts.rules);
  const t = (winner: 0 | 1, eyes: number) => ({ leader: 0 as const, plays: [], winner, eyes });
  const tricks = [
    ...Array.from({ length: opts.tricks0 }, (_, i) => t(0, i === 0 ? opts.eyes0 : 0)),
    ...Array.from({ length: 16 - opts.tricks0 }, (_, i) => t(1, i === 0 ? 120 - opts.eyes0 : 0)),
  ];
  return scoreBauern({
    ...base,
    phase: 'finished',
    declarer: opts.kind === 'ramsch' ? null : 0,
    kind: opts.kind,
    tricks,
    kontra: (['kontra', 're'] as const).slice(0, opts.kontra ?? 0),
  });
}

describe('Bauernskat: Wertung', () => {
  it('(Spitzen + 1) × Grundwert; Schneider ×2, Schwarz ×4; verloren doppelt', () => {
    const mit2 = { hidden0: 'kreuz-B', open0: 'pik-B' };
    expect(scored({ kind: 'herz', eyes0: 70, tricks0: 8, ...mit2 }).scores).toEqual([30, 0]);
    expect(scored({ kind: 'herz', eyes0: 95, tricks0: 12, ...mit2 }).scores).toEqual([60, 0]);
    expect(scored({ kind: 'herz', eyes0: 120, tricks0: 16, ...mit2 }).scores).toEqual([120, 0]);
    expect(scored({ kind: 'herz', eyes0: 60, tricks0: 8, ...mit2 }).scores).toEqual([-60, 0]);
    expect(scored({ kind: 'herz', eyes0: 70, tricks0: 8, kontra: 2, ...mit2 }).scores).toEqual([120, 0]);
    const ohne = scored({ kind: 'grand', eyes0: 61, tricks0: 8, hidden0: 'herz-7 herz-8 herz-9 herz-D herz-K herz-10 herz-A pik-7', open0: 'pik-8 pik-9 pik-D pik-K pik-10 pik-A karo-7 karo-8' });
    expect(ohne.matadors).toBe(-4);
    expect(ohne.value).toBe(120);
  });

  it('einfache Wertung: 2, Schneider 3, Schwarz 4, 60:60 je 1', () => {
    const r = { scoring: 'einfach' as const };
    expect(scored({ kind: 'herz', eyes0: 70, tricks0: 8, rules: r }).scores).toEqual([2, 0]);
    expect(scored({ kind: 'herz', eyes0: 20, tricks0: 3, rules: r }).scores).toEqual([0, 3]);
    expect(scored({ kind: 'herz', eyes0: 120, tricks0: 16, rules: r }).scores).toEqual([4, 0]);
    expect(scored({ kind: 'herz', eyes0: 60, tricks0: 8, rules: r }).scores).toEqual([1, 1]);
    expect(scored({ kind: 'null', eyes0: 0, tricks0: 0, rules: r }).scores).toEqual([2, 0]);
  });

  it('Ramsch: wer mehr Augen hat, verliert sie', () => {
    expect(scored({ kind: 'ramsch', eyes0: 70, tricks0: 8 }).scores).toEqual([-70, 0]);
    expect(scored({ kind: 'ramsch', eyes0: 60, tricks0: 8 }).scores).toEqual([0, 0]);
  });
});

describe('Bauernskat: Simulation', () => {
  const variants: BauernRules[] = [
    BAUERN_RULES,
    { scoring: 'einfach', passen: true, ramsch: true, nullspiel: true, kontra: true },
    { ...BAUERN_RULES, passen: true, nullspiel: true },
  ];
  const games = Array.from({ length: 900 }, (_, i) => {
    const rng = createRng(i * 31 + 7);
    let s = createBauernGame(defaultBauernConfig((i % 2) as 0 | 1, variants[i % 3]), dealBauern(i));
    for (let n = 0; s.phase !== 'finished'; n++) {
      if (n > 100) throw new Error('endet nicht');
      s = applyBauernAction(s, randomBauernAction(s, rng)!);
    }
    return s;
  });

  it('jedes Spiel endet regulär; Augen summieren sich zu 120', () => {
    for (const g of games) {
      const r = g.result!;
      if (r.type === 'eingepasst' || r.kind === 'null') continue;
      expect(r.eyes[0] + r.eyes[1]).toBe(120);
      expect(g.stacks.flat().every((st) => !st.top && !st.bottom)).toBe(true);
    }
    const kinds = new Set(games.map((g) => g.result!.kind ?? 'eingepasst'));
    for (const k of ['kreuz', 'pik', 'herz', 'karo', 'grand', 'null', 'ramsch', 'eingepasst']) expect(kinds).toContain(k);
  });

  it('Spielberichte lassen sich nachspielen, Manipulation wird erkannt', () => {
    for (const g of games.slice(0, 200)) {
      const rep = JSON.parse(JSON.stringify(createBauernReport(g))) as ReturnType<typeof createBauernReport>;
      expect(replayBauernReport(rep).result).toEqual(g.result);
    }
    const rep = createBauernReport(games[0]!);
    expect(() => replayBauernReport({ ...rep, result: { ...rep.result, value: rep.result.value + 1 } })).toThrow('inkonsistent');
    expect(() => replayBauernReport({ ...rep, game: 'skat' as 'bauernskat' })).toThrow('Unbekannt');
    expect(() => createBauernReport(createBauernGame(defaultBauernConfig(), dealBauern(1)))).toThrow();
    expect(randomBauernAction(games[0]!, Math.random)).toBeNull();
  });
});
