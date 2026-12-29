// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { DEFAULT_TABLE_SETTINGS, type Contract, type SeatFacts, type SessionState, createSession } from '@doppelkopf/engine';
import { DEFAULT_SKAT_TABLE_SETTINGS, createSession as createSkat, type SessionState as SkatSession } from '@doppelkopf/skat-engine';
import { League } from '../../../server/league';
import { openSqlite } from '../../../server/sqlite-node';
import { saveAccount } from '../src/account';
import { Erfolge } from '../src/components/Erfolge';
import { ErfolgDetail } from '../src/components/ErfolgDetail';
import { ErfolgToast } from '../src/components/ErfolgToast';
import { MOTIFS } from '../src/components/erfolg-motifs';
import { ERFOLGE, addTo, award, cleanData, emptyData, gotAt, longestStreak, merge, reached, total } from '../src/erfolge';
import { abandonRound, logErfolge, logPartyErfolge, logSkatErfolge, noteFoes, noteHelp, useWatchLog } from '../src/erfolge-log';
import { accountCreated, loadErfolge, onUnlock, syncErfolge } from '../src/erfolge-store';
import type { Tally } from '../src/games/party-stats';
import { stParty } from '../src/games/stiche/StStats';
import type { StTable } from '../src/games/stiche/st-table';
import type { Table } from '../src/table-logic';
import { putYearRounds, sessionId } from '../src/year';
import { daysBefore, dailyDay } from '../src/daily';

/** Was `roundFacts` für ein Spiel liefert, steht hier im Bericht selbst: So lassen sich seltene Fälle stellen. */
vi.mock('@doppelkopf/engine', async (load) => ({ ...(await load<object>()), roundFacts: (r: { facts?: unknown }) => r.facts ?? null }));

const SERVER = 'https://karten.example';
vi.mock('../src/error-report', async (load) => ({ ...(await load<object>()), serverBase: () => SERVER }));

beforeEach(() => localStorage.clear());

const got = () => Object.keys(loadErfolge().data.got).sort();
const n = (key: string) => total(loadErfolge().data, key);

interface Deal {
  scores?: number[];
  contract?: Contract;
  mine?: Partial<SeatFacts>;
  bonn?: number;
  schweine?: string[];
  rules?: object;
  rematch?: boolean;
  result?: object;
}
let deck = 0;
function table(level = 'gott', names = ['Du']): SessionState {
  return createSession(names, { ...DEFAULT_TABLE_SETTINGS, playerCount: names.length, rounds: 4 }, { levels: [level, level, level] as never });
}
/** Hängt ein Spiel an, in dem Teilnehmer 0 auf Sitz 0 sitzt. */
function add(s: SessionState, d: Deal = {}): SessionState {
  const scores = d.scores ?? [1, 1, -1, -1];
  const facts = { schweine: d.schweine ?? [], seats: [{ party: 're', won: scores[0]! > 0, eyes: 130, foxes: 0, doppelkopf: 0, karlchen: false, revoked: false, dullesCaught: 0, fourAces: 0, emptyTricks: 0, undercover: false, letGo: false, heldBack: false, dodged: false, brokeAway: false, partnerDulles: 0, planned: false, fraud: false, tricks: 3, closing: 0, schweine: [], announced: -1, replied: -1, ...d.mine }] };
  const report = { initialHands: [[`k${deck++}`]], contract: d.contract ?? { type: 'normal' }, actions: [], config: { rules: { schweineStacked: true, ...d.rules } }, result: { scoring: Math.abs(scores[0]!) === 3 * Math.abs(scores[1]!) ? 'solo' : 'normal', scores, items: [{ key: 'gewonnen', party: scores[0]! > 0 ? 're' : 'kontra', points: Math.abs(scores[1]!) }], winner: scores[0]! > 0 ? 're' : 'kontra', parties: Math.abs(scores[0]!) === 3 * Math.abs(scores[1]!) ? ['re', 'kontra', 'kontra', 'kontra'] : ['re', 're', 'kontra', 'kontra'], ...(d.bonn === undefined ? {} : { bonn: { seat: d.bonn, trick: 5 } }), ...d.result }, facts: d.result ? null : facts };
  return { ...s, games: [...s.games, { report: report as never, seatPlayers: [0, 1, 2, 3], ...(d.rematch ? { rematch: true } : {}) }], totals: s.totals.map((t, i) => t + scores[i]!) };
}
const end = (s: SessionState): SessionState => ({ ...s, finished: true });
const log = (s: SessionState, first = false, now?: Date) => logErfolge(s, 0, first, [], now);

describe('Karten', () => {
  it('haben eindeutige Namen und aufsteigende Stufen', () => {
    expect(new Set(ERFOLGE.map((e) => e.id)).size).toBe(ERFOLGE.length);
    expect(new Set(ERFOLGE.map((e) => e.name)).size).toBe(ERFOLGE.length);
    // Jede Karte hat ihr eigenes Wappen.
    expect(Object.keys(MOTIFS).sort()).toEqual(ERFOLGE.map((e) => e.id).sort());
    for (const e of ERFOLGE) {
      const ns = e.tiers.map(([x]) => x);
      expect(ns).toEqual([...ns].sort((a, b) => a - b));
      expect(e.tiers.every(([, r]) => r)).toBe(true);
    }
    // tills Vorgabe für Füchse in einem Spiel.
    expect(ERFOLGE.find((e) => e.id === 'treibjagd')!.tiers).toEqual([[1, 'common'], [2, 'uncommon'], [3, 'rare'], [5, 'epic'], [7, 'legendary']]);
  });

  it('vergibt jede Stufe einmal und meldet nur die höchste neue', () => {
    const d = { ...emptyData(), best: { fuechse: 3 } };
    const one = award(d, 5);
    expect(one.fresh).toEqual([{ id: 'treibjagd', tier: 2 }]);
    expect(award(one.data, 9)).toEqual({ data: one.data, fresh: [] });
    expect(reached(one.data, ERFOLGE.find((e) => e.id === 'treibjagd')!)).toBe(3);
  });

  it('„Gute Gesellschaft“: neue Stufe ab 3, die alten behalten ihre Nummern', () => {
    const e = ERFOLGE.find((x) => x.id === 'gesellschaft')!;
    const with_ = (k: number, had: Record<string, number> = {}) => award({ ...addTo(emptyData(), 'konten', Array.from({ length: k }, (_, i) => `k${i}`)), got: had }, 9);
    expect(with_(2).fresh).toEqual([]);
    expect(with_(3)).toMatchObject({ fresh: [{ id: 'gesellschaft', tier: 0 }], data: { got: { 'gesellschaft:-1': 9 } } });
    expect(Object.keys(with_(10).data.got).sort()).toEqual(['gesellschaft:-1', 'gesellschaft:0']);
    // Schon früher mit 10 Freunden erreicht: Stufe 10 bleibt, und die ab 3 gilt mit, ohne neue Einblendung.
    const old = with_(3, { 'gesellschaft:0': 5 });
    expect(old.fresh).toEqual([]);
    expect([reached(old.data, e), gotAt(old.data, e, 0), gotAt(old.data, e, 2)]).toEqual([2, 5, undefined]);
    expect(cleanData(with_(3).data).got).toEqual({ 'gesellschaft:-1': 9 });
  });

  it('Tage in Folge auch über Monatsgrenzen', () => {
    expect(longestStreak(['2026-12-30', '2027-01-01', '2026-12-31', '2027-01-03'])).toBe(3);
    expect(longestStreak([])).toBe(0);
  });
});

describe('Zusammenführen', () => {
  it('zählt je Gerät einmal, egal wie oft und in welcher Reihenfolge', () => {
    const a = addTo({ ...emptyData(), counts: { a: { runden: 5 } }, best: { fuechse: 2 }, got: { 'hundert:0': 20 } }, 'tage', ['2026-12-01']);
    const b = addTo({ ...emptyData(), counts: { b: { runden: 3 }, a: { runden: 4 } }, best: { fuechse: 1 }, got: { 'hundert:0': 10 } }, 'tage', ['2026-12-02']);
    const ab = merge(a, b);
    expect(total(ab, 'runden')).toBe(8);
    expect(ab.best).toEqual({ fuechse: 2, serie: 2 });
    expect(ab.got).toEqual({ 'hundert:0': 10 });
    expect(merge(ab, a)).toEqual(ab);
    expect(merge(b, a)).toEqual(ab);
  });

  it('verwirft Unsinn', () => {
    expect(cleanData(null)).toEqual(emptyData());
    expect(cleanData({ counts: { a: { runden: 'x', ok: 2, minus: -1 }, 'böse <b>': {} }, sets: { soli: ['karo', 3, 'x'.repeat(99)] }, best: [1], got: { 'a:0': null } })).toEqual({ counts: { a: { ok: 2 } }, best: {}, sets: { soli: ['karo'] }, got: {} });
  });
});

describe('Doppelkopf zählen', () => {
  it('jedes Spiel einmal, Füchse je Spiel und insgesamt', () => {
    let s = add(table(), { mine: { foxes: 2 } });
    log(s);
    log(s);
    s = add(s, { mine: { foxes: 1 } });
    log(s);
    log(add(table(), { mine: { foxes: 1 } }));
    expect(n('fuechse')).toBe(4);
    expect(n('beideFuechse')).toBe(1);
    expect(n('runden')).toBe(3);
    expect(loadErfolge().data.best.fuechse).toBe(3);
    expect(got()).toEqual(['jaeger:0', 'lauf:0', 'treibjagd:0', 'treibjagd:1', 'treibjagd:2']);
  });

  it('Dullenfänger, Volles Haus und Nullnummer auch verloren, Undercover nur gewonnen', () => {
    const mine = { dullesCaught: 1, fourAces: 1, emptyTricks: 2, undercover: true };
    const s = add(add(table(), { mine }), { mine, scores: [-1, -1, 1, 1] });
    log(s);
    log(s);
    expect([n('dullen'), n('vierAsse'), n('nullStiche'), n('undercover')]).toEqual([2, 2, 4, 1]);
    expect(got()).toEqual(['dullenfaenger:0', 'nullnummer:0', 'undercover:0', 'volles-haus:0']);
  });

  it('Bonn spezial nur, wenn man selbst dadurch allein spielt und gewinnt', () => {
    log([{ bonn: 0, scores: [3, -1, -1, -1] }, { bonn: 0, scores: [-3, 1, 1, 1] }, { bonn: 1, scores: [1, -3, 1, 1] }, {}, { bonn: 0, contract: { type: 'solo', soloist: 0, kind: 'karo', pflicht: false, vorgefuehrt: false } as Contract }, { bonn: 0, contract: { type: 'hochzeit', hochzeiter: 0, clarifiedAtTrick: 3, partner: null } as Contract }].reduce<SessionState>(add, table()));
    expect(n('bonn')).toBe(1);
    expect(got()).toContain('bonn:0');
  });

  it('den Partner mit der Pik Dame ziehen lassen zählt, egal wie es ausgeht', () => {
    log([{ mine: { letGo: true } }, { mine: { letGo: true, heldBack: true, dodged: true }, scores: [-1, -1, 1, 1] }, {}].reduce<SessionState>(add, table()));
    expect([n('ziehenLassen'), n('zurueckgehalten'), n('dodged')]).toEqual([2, 1, 1]);
    expect(got()).toEqual(expect.arrayContaining(['reisende:0', 'play-alone:0', 'dodged:0']));
  });

  it('Bonn spezial: Solo abgenommen, Koalition gebrochen, Armut geklaut', () => {
    const [won, lost] = [[3, -1, -1, -1], [-3, 1, 1, 1]];
    const solo = (kind: string, soloist = 1) => ({ type: 'solo', soloist, kind, pflicht: false, vorgefuehrt: false }) as Contract;
    const armut = (poor: number, partner: number) => ({ type: 'armut', poor, partner, cardCount: 3 }) as Contract;
    const keys = ['bonn', 'bonnVerloren', 'soloGekippt', 'damensoloGekippt', 'koalition', 'armutGeklaut', 'armutUmsonst', 'armutWeg', 'armutAufgedeckt', 'rosenkrieg', 'altar', 'damensoloUmsonst', 'trittbrett', 'kehraus', 'gerupft', 'geplant', 'betrug'];
    const counts = (d: Parameters<typeof add>[1]) => {
      const before = keys.map(n);
      log(add(table(), d));
      return keys.filter((k, i) => n(k) > before[i]!);
    };
    expect(counts({ bonn: 0, scores: won, contract: solo('karo') })).toEqual(['bonn', 'soloGekippt']);
    expect(counts({ bonn: 0, scores: won, contract: solo('damen') })).toEqual(['bonn', 'soloGekippt', 'damensoloGekippt']);
    expect(counts({ bonn: 0, scores: lost, contract: solo('damen') })).toEqual(['bonnVerloren', 'damensoloUmsonst']);
    expect(counts({ bonn: 0, scores: lost, contract: solo('damen', 0) })).toEqual([]);
    expect(counts({ bonn: 0, scores: won, mine: { brokeAway: true } })).toEqual(['bonn', 'koalition']);
    expect(counts({ bonn: 0, scores: lost, mine: { brokeAway: true } })).toEqual(['bonnVerloren']);
    expect(counts({ bonn: 0, scores: won, contract: armut(1, 0) })).toEqual(['bonn', 'armutGeklaut']);
    expect(counts({ bonn: 0, scores: lost, contract: armut(1, 0) })).toEqual(['bonnVerloren', 'armutUmsonst']);
    const hochzeit = (hochzeiter: number, partner: number | null, dissolved = false) => ({ type: 'hochzeit', hochzeiter, partner, clarifiedAtTrick: 2, ...(dissolved && { dissolved }) }) as Contract;
    expect(counts({ bonn: 1, scores: [1, -3, 1, 1], contract: hochzeit(0, 1) })).toEqual(['rosenkrieg']);
    expect(counts({ bonn: 1, scores: [1, -3, 1, 1], contract: hochzeit(1, 0) })).toEqual(['rosenkrieg']);
    expect(counts({ bonn: 1, scores: [1, -3, 1, 1], contract: hochzeit(1, 2) })).toEqual([]);
    expect(counts({ bonn: 1, scores: [-1, 3, -1, -1], contract: hochzeit(0, 1) })).toEqual(['rosenkrieg']);
    expect(counts({ bonn: 0, scores: won, contract: hochzeit(0, 1) })).toEqual(['bonn', 'rosenkrieg']);
    expect(counts({ bonn: 2, scores: [1, 1, -3, 1], contract: hochzeit(0, 1) })).toEqual([]);
    expect(counts({ bonn: 1, scores: [-1, 3, -1, -1], contract: hochzeit(0, null, true) })).toEqual(['altar']);
    expect(counts({ bonn: 0, scores: won, contract: hochzeit(1, null, true) })).toEqual(['bonn']);
    expect(counts({ mine: { tricks: 0 } })).toEqual(['trittbrett']);
    expect(counts({ mine: { tricks: 0 }, scores: [-1, -1, 1, 1] })).toEqual([]);
    expect(counts({ mine: { planned: true }, scores: [-1, -1, 1, 1] })).toEqual(['geplant']);
    expect(counts({ mine: { planned: true, fraud: true } })).toEqual(['geplant', 'betrug']);
    expect(counts({ mine: { closing: 5 } })).toEqual(['kehraus']);
    expect(counts({ mine: { closing: 4 } })).toEqual([]);
    // Als Armer: nur verloren und nur, wenn der eigene Partner sich abgesetzt hat.
    expect(counts({ bonn: 1, scores: [-1, 3, -1, -1], contract: armut(0, 1) })).toEqual(['armutWeg']);
    expect(counts({ bonn: 1, scores: [1, -3, 1, 1], contract: armut(0, 1) })).toEqual(['armutAufgedeckt']);
    expect(counts({ bonn: 1, scores: [1, -3, 1, 1], contract: armut(2, 1) })).toEqual(['armutAufgedeckt']);
    expect(counts({ bonn: 2, scores: [1, 1, -3, 1], contract: armut(0, 1) })).toEqual([]);
    expect(counts({ bonn: 2, scores: [-1, -1, 3, -1], contract: armut(0, 1) })).toEqual([]);
    expect(got()).toEqual(expect.arrayContaining(['misstrauensvotum:0', 'palastrevolution:0', 'koalitionsbruch:0', 'spendenaffaere:0', 'rosenkrieg:0', 'altar:0', 'koenigin:0', 'trittbrettfahrer:0', 'kehraus:0', 'geplant:0', 'betrug:0', 'ausschuss:0', 'spesen:0', 'danke-fuer-nichts:0', 'karma:0']));
  });

  it('Rache ist süß nur nach einer eigenen Niederlage im Spiel direkt davor', () => {
    const lost = [-1, -1, 1, 1];
    const after = (...ds: Parameters<typeof add>[1][]) => {
      const before = n('revanche');
      log(ds.reduce<SessionState>(add, table()));
      return n('revanche') - before;
    };
    expect(after({ scores: lost }, { rematch: true })).toBe(1);
    expect(after({}, { rematch: true })).toBe(0);
    expect(after({ scores: lost }, { rematch: true, scores: lost })).toBe(0);
    expect(after({ scores: lost }, {})).toBe(0);
    expect(after({ scores: lost }, { rematch: true, mine: { revoked: true } })).toBe(0);
    expect(after({ scores: lost }, { rematch: true, scores: lost }, { rematch: true })).toBe(1);
    expect(got()).toContain('rache:0');
  });

  it('Gerupft, wenn die Gegner beide Füchse der eigenen Partei haben', () => {
    const plucked = (...foes: Partial<SeatFacts>[]) => {
      const before = n('gerupft');
      const s = add(table(), { scores: [-1, -1, 1, 1] });
      (s.games[0]!.report as unknown as { facts: { seats: Partial<SeatFacts>[] } }).facts.seats.push(...foes.map((x) => ({ announced: -1, ...x })));
      log(s);
      return n('gerupft') - before;
    };
    expect(plucked({ party: 'kontra', foxes: 1 }, { party: 'kontra', foxes: 1 })).toBe(1);
    expect(plucked({ party: 'kontra', foxes: 2 })).toBe(1);
    expect(plucked({ party: 'kontra', foxes: 1 }, { party: 're', foxes: 1 })).toBe(0);
    expect(got()).toContain('gerupft:0');
  });

  it('Zu früh gefreut nur mit eigener Absage und verloren, Familienkrach immer', () => {
    const lost = [-1, -1, 1, 1];
    log([{ mine: { announced: 1 }, scores: lost }, { mine: { announced: 0 }, scores: lost }, { mine: { announced: 2, partnerDulles: 1 } }, { mine: { partnerDulles: 1 }, scores: lost }].reduce<SessionState>(add, table()));
    expect([n('absageVerloren'), n('partnerDullen')]).toEqual([1, 2]);
    expect(got()).toEqual(expect.arrayContaining(['zu-frueh-gefreut:0', 'familienkrach:0']));
  });

  it('Punktlandung mit 120 und 121, Knapp daneben nur verloren mit 120', () => {
    let s = table();
    for (const [scores, eyes] of [[[1, 1, -1, -1], 120], [[1, 1, -1, -1], 121], [[1, 1, -1, -1], 122], [[-1, -1, 1, 1], 120], [[-1, -1, 1, 1], 119]] as const) s = add(s, { scores: [...scores], mine: { eyes } });
    log(s);
    expect([n('punktlandung'), n('daneben')]).toEqual([2, 1]);
  });

  it('Punktlandung mit einer gerade so geschafften Absage, auch vom Partner', () => {
    const landed = (eyes: number, announced: number, partner?: number, foe?: number) => {
      const before = n('punktlandung');
      const s = add(table(), { mine: { eyes, announced } });
      const { seats } = (s.games[0]!.report as unknown as { facts: { seats: Partial<SeatFacts>[] } }).facts;
      if (partner !== undefined) seats.push({ party: 're', announced: partner });
      if (foe !== undefined) seats.push({ party: 'kontra', announced: foe });
      log(s);
      return n('punktlandung') - before;
    };
    expect([landed(151, 1), landed(181, 2), landed(211, 3), landed(151, -1, 1)]).toEqual([1, 1, 1, 1]);
    // Ohne Absage, nur Re, zu viele Augen, höhere Absage des Partners, Absage der Gegner, schwarz.
    expect([landed(151, -1), landed(151, 0), landed(152, 1), landed(181, 1), landed(211, 1, 2), landed(151, 0, -1, 1), landed(240, 4)]).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });

  it('Hochzeit, mitgenommene Armut, Karlchen, Erwidern und Zahltag', () => {
    const lost = [-1, -1, 1, 1];
    const wedding = { type: 'hochzeit', hochzeiter: 1, clarifiedAtTrick: 1, partner: 0 } as Contract;
    const armut = { type: 'armut', poor: 1, partner: 0, cardCount: 3 } as Contract;
    let s = table();
    for (const d of [
      ({ contract: wedding }), ({ contract: wedding, mine: { party: 'kontra' } }), ({ contract: wedding, scores: lost }),
      ({ contract: armut }), ({ contract: armut, scores: lost }), ({ mine: { karlchenCaught: true }, scores: lost }),
      ({ mine: { replied: 1 } }), ({ mine: { replied: 4 }, scores: lost }),
    ] as Deal[]) s = add(s, d);
    log(s);
    expect(['hochzeit', 'samariter', 'hausverbot'].map(n)).toEqual([1, 1, 1]);
    expect(loadErfolge().data.best.erwidert).toBe(2);
    // Allein gegen drei zählt ein Drittel: 18 im Solo sind so viel wie 6 zu zweit.
    const best = () => loadErfolge().data.best.zahltag;
    log(add(table(), { scores: [18, -6, -6, -6] }));
    expect(best()).toBe(6);
    const s2 = add(table(), { scores: [8, 8, -8, -8] });
    (s2.games[0]!.report as unknown as { facts: { seats: Partial<SeatFacts>[] } }).facts.seats.push({ party: 're', announced: -1 });
    log(s2);
    expect(best()).toBe(8);
  });

  it('Spielverderber nur mit Sieg gegen eine Absage der Gegner', () => {
    const against = (party: 're' | 'kontra', announced: number, scores = [1, 1, -1, -1]) => {
      const before = n('spielverderber');
      const s = add(table(), { scores });
      (s.games[0]!.report as unknown as { facts: { seats: Partial<SeatFacts>[] } }).facts.seats.push({ party, announced });
      log(s);
      return n('spielverderber') - before;
    };
    expect([against('kontra', 1), against('kontra', 4)]).toEqual([1, 1]);
    // Nur Kontra, Absage des Partners, verloren.
    expect([against('kontra', 0), against('re', 1), against('kontra', 1, [-1, -1, 1, 1])]).toEqual([0, 0, 0]);
  });

  it('Soli, stille Hochzeit, Ansagen, Schweine und Armut', () => {
    const lost = [-1, -1, 1, 1];
    const armut = (partner: number | null) => ({ type: 'armut', poor: 0, partner, cardCount: 3 }) as Contract;
    const solo = (kind: string, soloist = 0) => ({ type: 'solo', soloist, kind, pflicht: false, vorgefuehrt: false }) as Contract;
    let s = table();
    for (const d of [
      { contract: solo('koehler') }, { contract: solo('damen') }, { contract: solo('buben', 1) }, { contract: solo('asse'), scores: [-3, 1, 1, 1] },
      { contract: { type: 'stille-hochzeit', soloist: 0 } as Contract },
      { mine: { announced: 2 } }, { mine: { announced: 4 } }, { mine: { announced: 4 }, scores: lost },
      { mine: { schweine: ['schwein'] }, schweine: ['schwein', 'superschwein', 'hyperschwein', 'wildsau'] }, { mine: { schweine: ['schwein', 'superschwein'] }, scores: lost }, { mine: { schweine: ['hyperschwein', 'wildsau'], foxLast: true } }, { schweine: ['schwein'] },
      { contract: armut(1), scores: lost }, { contract: armut(1) }, { contract: armut(null), scores: lost },
    ] as Deal[]) s = add(s, d);
    log(s);
    expect(loadErfolge().data.sets.soli).toEqual(['damen', 'koehler']);
    expect(['koehler', 'stille', 'schwein', 'superschwein', 'hyperschwein', 'wildsau-gehabt', 'gans', 'wildsau', 'armut'].map(n)).toEqual([1, 1, 2, 1, 1, 1, 1, 1, 1]);
    // Das normale Schwein zählt erst ab fünf, die höheren sofort.
    expect(got()).toEqual(expect.arrayContaining(['superschwein:0', 'hyperschwein:0', 'wildsau-gehabt:0', 'gans:0']));
    expect(got()).not.toContain('schwein:0');
    expect(loadErfolge().data.best).toMatchObject({ klappe: 4, solist: 2 });
  });

  it('Lauf über mehrere Spiele, unterbrochen nur von einer nicht gewonnenen Runde', () => {
    const lost = { scores: [-1, -1, 1, 1] };
    log([{}, lost, {}, {}].reduce<SessionState>(add, table()));
    expect(loadErfolge().data.best.lauf).toBe(2);
    let s = table();
    for (const d of [{}, {}, lost, {}]) {
      s = add(s, d);
      log(s);
    }
    expect(loadErfolge().data.best.lauf).toBe(4);
    expect(loadErfolge().run).toBe(1);
  });

  it('Karlchen und Soli zählen je Spiel, „Schwarz“ im Solo ist die höchste Klappe, Eiskalt mit genau 121', () => {
    const solo = { type: 'solo', soloist: 0, kind: 'damen', pflicht: false, vorgefuehrt: false } as Contract;
    let s = add(table(), { mine: { karlchen: true }, contract: solo });
    log(s);
    s = add(add(s, { mine: { karlchen: true } }), { contract: solo, mine: { announced: 4, eyes: 121 } });
    log(s);
    log(add(table(), { mine: { karlchen: true, eyes: 121 }, contract: solo, scores: [-3, 1, 1, 1] }));
    expect(loadErfolge().data.best).toMatchObject({ karlchen: 2, solist: 2, klappe: 5 });
    expect(n('eiskalt')).toBe(1);
  });

  it('Phönix: größter Rückstand auf den Führenden, nur nach einem gewonnenen Spiel', () => {
    const even = [[1, 1, -1, -1], [-1, -1, 1, 1]];
    const run = (last: number, n = 7) => end([[-9, 3, 3, 3], [-6, 2, 2, 2], [last, -last / 3, -last / 3, -last / 3], ...Array.from({ length: n }, (_, i) => even[i % 2]!)].reduce((s, scores) => add(s, { scores }), table()));
    log(run(3));
    expect(loadErfolge().data.best.phoenix).toBeUndefined();
    // Zu kurz oder vorzeitig beendet.
    log(run(27, 6));
    log({ ...run(27), endedEarly: true });
    expect(loadErfolge().data.best.phoenix).toBeUndefined();
    log(run(27));
    expect(loadErfolge().data.best.phoenix).toBe(20);
    expect(got()).toEqual(expect.arrayContaining(['phoenix:0', 'phoenix:1', 'phoenix:2']));
  });

  it('Nachteule: ganzes Spiel zwischen 3 und 5 Uhr beendet, nicht erst beim Laden bemerkt', () => {
    const at = (h: number, m = 0) => new Date(2026, 11, 5, h, m);
    log(end(add(table())), false, at(2, 59));
    log(end(add(table())), false, at(5));
    log(end(add(table())), true, at(4));
    log({ ...end(add(table())), endedEarly: true }, false, at(4));
    expect(n('nachteule')).toBe(0);
    log(end(add(table())), false, at(4, 59));
    expect(n('nachteule')).toBe(1);
  });

  /** Bis zur Hälfte Letzter, am Ende Erster. */
  const comeback = (level = 'gott', n = 16, d: Deal = {}) =>
    Array.from({ length: n }, (_, i) => (i < n / 2 ? [-3, 1, 1, 1] : [9, -3, -3, -3])).reduce((s, scores, i) => add(s, { scores, ...(i === n - 1 ? d : {}) }), table(level));

  it('Von ganz unten und Gottgleich: nur ganze, gewonnene Spiele, einmal je Spiel', () => {
    log(comeback());
    expect([n('unten'), n('halbgott')]).toEqual([0, 0]);
    const s = end(comeback());
    log(s);
    log(s);
    log({ ...add(s), finished: true });
    expect([n('unten'), n('halbgott')]).toEqual([1, 1]);
    log(end(comeback('profi')));
    // Zu kurz: 10 Runden reichen für „Von ganz unten“, nicht gegen Halbgötter.
    log(end(comeback('gott', 10)));
    log(end(comeback('gott', 8)));
    expect([n('unten'), n('halbgott'), n('superhuman')]).toEqual([3, 1, 1]);
  });

  it('ganze Spiele zählen nicht: vorzeitig beendet, vertreten, später dazugekommen, falsch bedient, mit Revanche', () => {
    log({ ...end(comeback()), endedEarly: true });
    log({ ...end(comeback()), standInGames: [1, 0, 0, 0] });
    log({ ...end(comeback()), joined: [{ games: 3, stood: 0 }, null, null, null] });
    log(end(comeback('gott', 16, { mine: { revoked: true } })));
    log(end(comeback('gott', 16, { rematch: true })));
    expect([n('unten'), n('halbgott'), n('runden')]).toEqual([0, 0, 79]);
    expect(loadErfolge().data.best.phoenix).toBeUndefined();
  });

  it('gegen Halbgötter: Stärke ab dem ersten Spiel, ohne Tipp und ohne Zurücknehmen', () => {
    const play = (before: (id: string) => void) => {
      const s = comeback();
      before(sessionId(s));
      log(end(s));
      return n('halbgott');
    };
    // Im ersten Spiel saß noch ein Einsteiger da.
    expect(play((id) => (noteFoes(id, false, 0), noteFoes(id, true, 2)))).toBe(0);
    expect(play((id) => (noteFoes(id, false, 2), noteHelp(id)))).toBe(0);
    expect(play((id) => noteFoes(id, false, 2))).toBe(1);
    expect(n('unten')).toBe(3);
  });

  it('Falschbedienen und Revanche: Die Runde zählt als gespielt, sonst nichts', () => {
    const mine = { foxes: 2, karlchen: true, schweine: ['schwein'] as never, eyes: 121 };
    log(add(add(table(), { mine: { ...mine, revoked: true } }), { mine, rematch: true }));
    expect([n('runden'), n('fuechse'), n('schwein'), n('punktlandung')]).toEqual([2, 0, 0, 0]);
    expect(loadErfolge().data.best).toEqual({ serie: 1 });
  });

  it('Lauf: Abbrechen, Verlieren mit Falschbedienen und eine aufgedeckte eigene Karte beenden ihn', () => {
    const run = () => loadErfolge().run;
    const three = () => log([{}, {}, {}].reduce<SessionState>(add, table()));
    const lost = [-1, -1, 1, 1];
    const at = (more: object = {}, session = table()) => ({ session, human: 0, game: { phase: 'playing' }, ...more }) as unknown as Table;
    const done = (scores: number[]) => at({ game: { phase: 'finished', result: add(table(), { scores }).games[0]!.report.result } });
    three();
    for (const t of [done([1, 1, -1, -1]), at({}, end(table())), at({}, { ...table(), replay: true }), at({ human: -1 })]) abandonRound(t);
    log(add(table(), { mine: { revoked: true } }));
    log(add(table(), { rematch: true, scores: lost }));
    expect(run()).toBe(3);
    const breaks: (() => void)[] = [
      () => abandonRound(at()),
      () => abandonRound(done(lost)),
      () => log(add(table(), { mine: { revoked: true }, scores: lost })),
      () => log(add(table(), { result: { aborted: true, winner: null, accusations: [{ culprit: 0 }] } })),
    ];
    for (const stop of breaks) {
      three();
      stop();
      expect(run()).toBe(0);
    }
    three();
    log(add(table(), { result: { aborted: true, winner: null, accusations: [{ culprit: 2 }] } }));
    expect(run()).toBe(3);
  });

  it('Füchse, Karlchen und Soli: höchstens 16 Runden am Stück', () => {
    const foxes = [0, 5, 9, 15, 40, 45, 50];
    let s = table();
    for (let i = 0; i < 52; i++) {
      s = add(s, { mine: { foxes: foxes.includes(i) ? 1 : 0 } });
      if (i % 5 === 0) log(s);
    }
    log(s);
    expect(loadErfolge().data.best.fuechse).toBe(4);
    expect(n('fuechse')).toBe(7);
  });

  it('Höhere Schweine zählen nur, wenn sie aufeinander aufbauen', () => {
    const all = ['schwein', 'superschwein', 'hyperschwein', 'wildsau'];
    log(add(table(), { mine: { schweine: all as never }, schweine: all, rules: { schweineStacked: false } }));
    expect(['schwein', 'superschwein', 'hyperschwein', 'wildsau-gehabt', 'wildsau'].map(n)).toEqual([1, 0, 0, 0, 0]);
  });

  it('ein zeitweise schwächerer Computer zählt nicht als „Gott“', () => {
    const s = add(table('schwer'));
    log(s);
    log(end({ ...add(add(s)), players: table('gott').players }));
    expect(n('halbgott')).toBe(0);
  });

  it('zählt vom Computer vertretene Spiele nicht und online nur, was dieses Gerät miterlebt', () => {
    const s = add(add(table('mittel', ['Till', 'Anna']), { mine: { foxes: 1 } }));
    log(s, true);
    expect(n('runden')).toBe(0);
    const later = { ...add(add(s, { mine: { foxes: 1 } }), { mine: { foxes: 2 } }), standInGames: [1, 0, 0, 0] };
    logErfolge(later, 0, false, ['konto1']);
    expect([n('runden'), n('fuechse')]).toEqual([1, 1]);
    expect(loadErfolge().data.sets.konten).toEqual(['konto1']);
    expect(JSON.stringify(loadErfolge())).not.toMatch(/anna/i);
  });

  it('übernimmt beim ersten Mal den Jahresrückblick, ohne etwas doppelt zu zählen', () => {
    const s = add(add(table(), { contract: { type: 'solo', soloist: 0, kind: 'damen', pflicht: true, vorgefuehrt: false } }));
    const seen: boolean[] = [];
    const off = onUnlock((_, past) => seen.push(past));
    putYearRounds([
      { id: 'alt', t: '2026-12-01T18:00:00Z', names: ['Till', 'Anna', 'X', 'Y'], me: 0, bots: [null, null, 'gott', 'gott'], rounds: 1, games: Array.from({ length: 100 }, () => ({ s: 0, r: 1, k: 'solo' as const, solo: 'koehler' as const, by: 0, pts: [3, -1, -1, -1], re: [0], win: 're' as const })) },
      { id: 'bericht', t: '2025-12-01T18:00:00Z', names: ['Till', 'Anna', 'X', 'Y'], me: 0, bots: [null, null, null, null], rounds: 1, est: 'bericht', games: [{ s: 0, r: 1, k: 'stille', by: 0, pts: [3, -1, -1, -1], re: [0], win: 're' }] },
    ]);
    log(s);
    off();
    expect([n('runden'), n('koehler'), n('stille')]).toEqual([102, 100, 0]);
    expect(loadErfolge().data.sets.soli).toEqual(['damen', 'koehler']);
    expect(seen[0]).toBe(true);
  });

  it('sieben Tage in Folge', () => {
    for (let d = 1; d <= 7; d++) log(add(table()), false, new Date(2026, 11, d, 20));
    expect(got()).toContain('stammgast:0');
  });
});

describe('Skat und die anderen Spiele', () => {
  const skat = (results: object[], done = true, variant = 'normal'): SkatSession => {
    const s = createSkat(['Du'], { ...DEFAULT_SKAT_TABLE_SETTINGS, playerCount: 1 });
    const games = results.map((r) => ({ seatPlayers: [0, 1, 2], report: { initialHands: [], initialSkat: [`s${deck++}`], config: { variant }, result: { type: 'spiel', soloist: 0, won: true, bid: 18, matadors: 1, eyes: [70, 25, 25], scores: [50, 0, 0], ...r } } }));
    return { ...s, games: games as never, finished: done, totals: [100, 0, 0] };
  };
  const decl = (kind: string, more = {}) => ({ declaration: { kind, hand: false, schneider: false, schwarz: false, ouvert: false, ...more } });

  it('zählt nur eigene, gewonnene Alleinspiele', () => {
    logSkatErfolge(
      skat([decl('null', { ouvert: true, hand: true }), { ...decl('grand'), matadors: 4, bid: 72 }, { ...decl('grand'), matadors: -4 }, decl('herz', { hand: true, schneider: true }), { ...decl('null', { ouvert: true }), won: false }, { ...decl('grand'), matadors: 4, soloist: 1 }]),
      0, ['gott', 'gott'], false, false,
    );
    expect(['ouvert', 'hand', 'grand4', 'schneider', 'skatGott', 'runden'].map(n)).toEqual([1, 2, 1, 1, 0, 6]);
    expect(loadErfolge().data.best.gereizt).toBe(72);
  });

  it('Superhuman gegen Großmeister, Blasphemie gegen Gott, jeweils getrennt', () => {
    const list = (n = 12) => skat(Array.from({ length: n }, () => decl('null')));
    logSkatErfolge(list(11), 0, ['profi', 'profi'], false, false);
    logSkatErfolge(list(), 0, ['profi', 'profi'], false, false, { away: [3] });
    logSkatErfolge(list(), 0, ['profi', 'profi'], false, false);
    logSkatErfolge(list(), 0, ['profi', 'schwer'], false, false);
    expect(got()).toEqual(['superhuman:0']);
    logSkatErfolge(list(), 0, ['gott', 'gott'], false, false);
    expect(['superhuman', 'skatGott', 'halbgott'].map(n)).toEqual([1, 1, 0]);
  });

  it('zu fünft zählen Handspiel, Grand und Reizwert nur mit den normalen Augen zum Sieg', () => {
    const grand = (eyes: number[], more = {}, rest = {}) => ({ ...decl('grand', { hand: !('ruf' in more), ...more }), matadors: 4, bid: 80, eyes, ...rest });
    const five = (g: object) => {
      logSkatErfolge(skat([g], true, 'fuenf-alle-spielen'), 0, ['leicht'], false, false);
      return [n('hand'), n('grand4'), loadErfolge().data.best.gereizt];
    };
    expect(five(grand([60, 120]))).toEqual([0, 0, undefined]);
    expect(five(grand([60, 30, 90], { ruf: 'herz' }, { partner: 1 }))).toEqual([0, 0, undefined]);
    expect(five(grand([60, 31, 89], { ruf: 'herz' }, { partner: 1 }))).toEqual([0, 1, 80]);
    expect(five(grand([61, 119]))).toEqual([1, 2, 80]);
  });

  it('Skat-Revanche und vertretene Spiele bringen keine Karten', () => {
    const s = skat([decl('herz', { hand: true }), decl('herz', { hand: true })]);
    logSkatErfolge({ ...s, games: s.games.map((g, i) => (i ? g : { ...g, rematch: true })) }, 0, ['gott', 'gott'], false, false, { away: [1] });
    expect([n('hand'), n('runden')]).toEqual([0, 1]);
  });

  it('Hellseher und Phönix bei „Stiche ansagen“', () => {
    const t = (hits: string) => {
      const history = [...hits].map((h) => ({ bids: [1, 0], won: [h === 'x' ? 1 : 0, 0], scores: [0, 0], cards: 1, dealer: 0 }));
      return { id: 'st', players: [{ name: 'Du', computer: false }, { name: 'C', computer: true, level: 'mittel' }], standIns: [], history, totals: [0, 0], plan: Array(20).fill(1) } as unknown as StTable;
    };
    const p = stParty(t('xx-xxxx-x'));
    expect(p.exact).toBe(4);
    // Vom Computer gespielt oder Revanche: zählt nicht mit, unterbricht aber auch nicht.
    const with_ = (more: object) => stParty({ ...(t('xx-xxxx-x')), ...more } as unknown as StTable);
    expect([with_({ away: [[0, 4], [1, 5]] }), with_({ rematches: [3, 4], rematched: true })].map((x) => [x.exact, x.partial])).toEqual([[3, true], [2, true]]);
    logPartyErfolge(p, false, false);
    logPartyErfolge({ ...p, id: 'zwei', games: 9, standing: [0, 80] }, false, false);
    logPartyErfolge({ ...p, id: 'zwei', games: 10, standing: [90, 80], done: true, tally: [{ spiele: 10, erster: 1 }, {}] as Tally[] }, false, false);
    expect(loadErfolge().data.best).toMatchObject({ hellseher: 4, phoenix: 16 });
  });

  it('Halbzeit in den anderen Spielen', () => {
    const at = (games: number, standing: number[], done = false, id = 'p', partial = false) => ({ id, partial, keys: ['Du', 'Anna', 'Computer (mittel)'], games, results: [], done, standing, tally: [{ spiele: games, erster: done ? 1 : 0 }, {}, {}] as Tally[] });
    const whole = (id: string, partial = false, games = 10) => {
      for (let i = 1; i <= games; i++) logPartyErfolge(at(i, i <= games / 2 ? [0, 1, 1] : [3, 1, 1], i === games, id, partial), false, true, ['konto1']);
      return n('unten');
    };
    expect([whole('p'), whole('p'), whole('vertreten', true), whole('kurz', false, 8)]).toEqual([1, 1, 1, 1]);
    expect(n('runden')).toBe(28);
    expect(loadErfolge().data.sets.konten).toEqual(['konto1']);
  });
});

describe('Zaungast', () => {
  function Watch({ played, on }: { played: number; on: boolean }) {
    useWatchLog(played, on);
    return null;
  }
  it('zählt nur Runden, die man ganz gesehen hat', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const root = createRoot(document.createElement('div'));
    const show = (played: number, on = true) => act(async () => root.render(<Watch played={played} on={on} />));
    const counts: number[] = [];
    for (const [played, on] of [[3, true], [4, true], [5, true], [5, true], [6, true], [0, true], [1, true], [2, false], [3, false], [3, true], [4, true], [5, true]] as const) {
      await show(played, on);
      counts.push(n('zaungast'));
    }
    expect(counts).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 3, 3, 3, 4]);
    await act(async () => root.unmount());
  });

  it('auch wer mit am Tisch saß und nie dran war', () => {
    const s = add(add(table()));
    logErfolge(end({ ...s, players: [...s.players, { name: 'Till', computer: false }], totals: [...s.totals, 0] }), 4, false);
    expect([n('zaungast'), n('runden')]).toEqual([1, 0]);
  });
});

describe('Konto und Server', () => {
  it('jedes Konto hat auf dem Gerät seinen eigenen Stand; der bisherige gehört dem ersten', () => {
    const acc = (id: string) => ({ server: 'https://x.example', id, name: id, secret: 's' });
    log(add(table()));
    saveAccount(acc('A'));
    expect(n('runden')).toBe(1);
    log(add(table()));
    saveAccount(acc('B'));
    expect(n('runden')).toBe(0);
    saveAccount(acc('A'));
    expect(n('runden')).toBe(2);
  });

  it('der Server führt Geräte zusammen', async () => {
    const league = new League(openSqlite());
    const { secret } = await league.createAccount('Till');
    const sync = async (data: object) => ((await league.handle('erfolge', { secret, data })) as { data: ReturnType<typeof emptyData> }).data;
    await sync({ ...emptyData(), counts: { a: { runden: 60 } } });
    const d = await sync({ ...emptyData(), counts: { b: { runden: 50 } }, sets: { tagessiege: ['daily:2026-01-01'] } });
    expect(total(d, 'runden')).toBe(110);
    expect(d.sets.tagessiege).toBeUndefined();
    await expect(league.handle('erfolge', { secret: 'FALSCHFALSCH', data: {} })).rejects.toThrow();
  });

  it('„Gestatten!“ sofort beim Anlegen und nur einmal', () => {
    const seen: unknown[] = [];
    const off = onUnlock((u, past) => seen.push([u, past]));
    accountCreated();
    accountCreated();
    off();
    expect(seen).toEqual([[[{ id: 'gestatten', tier: 0 }], false]]);
  });

  it('„Gestatten!“ auch für Konten von vorher: beim Abgleich, und in ihrem Profil schon davor', async () => {
    const league = new League(openSqlite());
    const old = await league.createAccount('Alt');
    const show = async () => ((await league.handle('profil-von', { secret: old.secret, id: old.id })) as { cards: unknown[] }).cards;
    await league.handle('profil', { secret: old.secret, dev: 'geraet', stats: {} });
    expect(await show()).toEqual([{ id: 'gestatten', tier: 0 }]);

    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => Response.json(await league.handle(String(url).split('/liga/')[1]!.split('?')[0]!, JSON.parse(String(init.body)))));
    saveAccount({ server: SERVER, ...old });
    const seen: unknown[] = [];
    const off = onUnlock((u, past) => seen.push([u, past]));
    expect(await syncErfolge()).toBeNull();
    await syncErfolge();
    expect(seen).toEqual([[[{ id: 'gestatten', tier: 0 }], false]]);
    // Ein zweites Gerät bekommt die Karte still dazu.
    localStorage.clear();
    saveAccount({ server: SERVER, ...old });
    await syncErfolge();
    off();
    vi.unstubAllGlobals();
    expect(seen).toHaveLength(1);
    expect(got()).toEqual(['gestatten:0']);
  });

  it('Tagessieger erst nach Ende des Tages und ab drei Teilnehmern', async () => {
    const sql = openSqlite();
    const league = new League(sql);
    const [a, b, c] = await Promise.all(['A', 'B', 'C'].map((x) => league.createAccount(x)));
    const today = dailyDay();
    const put = (day: string, id: string, points: number) => sql.exec(`INSERT INTO daily (day, account, points, eyes, party, kind, t) VALUES (?, ?, ?, 1, 're', 'x', 1)`, day, id, points);
    for (const back of [1, 2]) [a!, b!, c!].forEach((x, i) => put(daysBefore(today, back), x.id, i ? 1 : 5));
    [a!, b!].forEach((x, i) => put(daysBefore(today, 3), x.id, i ? 1 : 5));
    const wins = async (x: { secret: string }) => ((await league.handle('erfolge', { secret: x.secret, data: {} })) as { data: { sets: Record<string, string[]> } }).data.sets.tagessiege;
    expect(await wins(a!)).toEqual([`daily:${daysBefore(today, 2)}`]);
    expect(await wins(b!)).toBeUndefined();
  });
});

it('die Sammlung zeigt alle Karten', () => {
  log(add(table(), { mine: { foxes: 1 } }));
  const html = renderToStaticMarkup(<Erfolge onClose={() => {}} />);
  // Versteckte Karten verraten weder Namen noch Bedingung.
  for (const e of ERFOLGE) expect(html.includes(`>${e.name}<`), e.name).toBe(!e.hidden);
  expect(html.match(/\?\?\?/g)).toHaveLength(ERFOLGE.filter((e) => e.hidden).length);
  expect(html).toContain(`1 von ${ERFOLGE.length} Karten`);
});

describe('Einblendung antippen', () => {
  const mount = (el: React.ReactElement) => {
    const div = document.body.appendChild(document.createElement('div'));
    const root = createRoot(div);
    act(() => root.render(el));
    return { div, button: (name: string) => [...div.querySelectorAll('button')].find((b) => b.textContent!.includes(name))!, close: () => act(() => root.unmount()) };
  };
  beforeEach(() => void vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));

  it('öffnet alle eben erreichten Karten, auch die noch wartenden', () => {
    log(table(), true);
    const onOpen = vi.fn();
    const { button, close } = mount(<ErfolgToast viewing={false} onOpen={onOpen} />);
    act(() => log(add(table(), { mine: { foxes: 2, karlchen: true } })));
    act(() => button('Erfolg freigeschaltet').click());
    const ids = onOpen.mock.calls[0]![0] as string[];
    expect(ids).toEqual(expect.arrayContaining(['treibjagd', 'karlchen', 'jaeger']));
    expect(new Set(ids).size).toBe(ids.length);
    close();
  });

  it('blättert durch mehrere Karten; nur gezeigte gelten als angesehen', () => {
    log(add(table(), { mine: { foxes: 2, karlchen: true } }));
    const { div, button, close } = mount(<ErfolgDetail ids={['jaeger', 'karlchen', 'treibjagd']} onAll={() => {}} onClose={() => {}} />);
    expect(div.querySelector('h2')!.textContent).toBe('Jäger');
    expect(button('Vorige').disabled).toBe(true);
    act(() => button('Nächste').click());
    expect(div.querySelector('h2')!.textContent).toBe('Karlchens Liebling');
    expect(div.textContent).toContain('2 von 3');
    expect(loadErfolge().unseen).toContain('treibjagd');
    expect(loadErfolge().unseen).not.toContain('jaeger');
    expect(loadErfolge().unseen).not.toContain('karlchen');
    close();
  });
});
