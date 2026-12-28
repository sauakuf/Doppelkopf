// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { createRng } from '@doppelkopf/skat-engine';
import { renderToStaticMarkup } from 'react-dom/server';
import { botAction } from '../src/games/dog/bot';
import { DogStats, dogParty } from '../src/games/dog/DogStats';
import { type DogState, type Hop, type Level, type Rank, HOME as H, applyAction, createGame } from '../src/games/dog/engine';
import { newOnlineDog, seatOf } from '../src/games/dog/online';
import { newGame } from '../src/games/dog/table';
import { loadParties, recordParty } from '../src/games/party-stats';
import { total } from '../src/erfolge';
import { logPartyErfolge } from '../src/erfolge-log';
import { loadErfolge } from '../src/erfolge-store';
import { cleanStats } from '../src/profile';
import { deviceStats } from '../src/profile-store';

beforeEach(() => localStorage.clear());

const people = (n: number, level: Level = 'schwer') => Array.from({ length: n }, (_, i) => ({ name: i ? `S${i}` : 'Du', computer: i > 0, level }));
/** Festes Brett; Platz 0 ist dran. */
function table(pawns: number[][], hand: string[], teams = false): DogState {
  const s = createGame(people(pawns.length), { teams }, 1);
  return { ...s, id: 'p1', phase: 'play', turn: 0, starter: 0, pawns, hands: pawns.map((_, i) => (i ? ['pik-2'] : hand)) };
}
const hop = (pawn: number, to: number, by: number, seat = 0): Hop => ({ seat, pawn, to, by });
const play = (s: DogState, card: string, rank: Rank, ...hops: Hop[]) => applyAction(s, { type: 'play', seat: s.turn, card, rank, move: { hops } });
const none = [H, H, H, H];
const L = 64;

function finish(s: DogState): DogState {
  const rng = createRng(5);
  while (s.phase !== 'finished') {
    const seat = s.phase === 'give' ? s.gives.indexOf(null) : s.turn;
    s = applyAction(s, botAction(s, seat, 'leicht', rng)!);
  }
  return s;
}

describe('Dog: Statistik', () => {
  it('eine 7 schlägt alle Überholten; Partner und eigene Figuren sind keine Gegner', () => {
    const board = [[20, H, H, H], [21, 22, H, H], [23, H, H, H], [25, H, H, H]];
    const allein = play(table(board, ['herz-7']), 'herz-7', '7', hop(0, 27, 7));
    expect(allein.counts![0]).toEqual({ zuege: 1, geschlagen: 4, maxSchlag: 4, maxSieben: 4 });
    expect(allein.counts![1]).toEqual({ heim: 2 });
    const paar = play(table(board, ['herz-7'], true), 'herz-7', '7', hop(0, 27, 7));
    expect(paar.counts![0]).toMatchObject({ geschlagen: 3, eigene: 1, maxSieben: 3 });
    expect(paar.counts![2]).toEqual({ heim: 1 });
  });

  it('kennt rückwärts über den Start, kurz vor dem Ziel heimgeschickt und Hilfe für den Partner', () => {
    expect(play(table([[2, H, H, H], none, none, none], ['herz-4']), 'herz-4', '4', hop(0, 62, -4)).counts![0]!.rueckwaerts).toBe(1);
    expect(play(table([[4, H, H, H], none, none, none], ['herz-4']), 'herz-4', '4', hop(0, 0, -4)).counts![0]!.rueckwaerts).toBeUndefined();
    // Platz 1 startet auf 16: Auf 14 fehlen ihm zwei Felder.
    expect(play(table([[12, H, H, H], [14, H, H, H], none, none], ['herz-2']), 'herz-2', '2', hop(0, 14, 2)).counts![1]).toEqual({ heim: 1, knappHeim: 1 });
    const done = [L, L + 1, L + 2, L + 3];
    const s = play(table([done, none, [30, H, H, H], none], ['herz-3'], true), 'herz-3', '3', hop(0, L, 3, 2));
    expect(s.counts![0]!.geholfen).toBe(1);
  });

  it('nichts geht: mit Partner sofort, ohne Partner erst nach dem Tausch der Karte', () => {
    expect(applyAction(table([none, none, none, none], ['herz-2'], true), { type: 'fold', seat: 0 }).counts![0]).toEqual({ blockiert: 1 });
    const s = { ...table([none, none, none], ['herz-2', 'herz-3']), stock: ['pik-5'] };
    const once = applyAction(s, { type: 'discard', seat: 0, card: 'herz-2' });
    expect(once.counts![0]).toEqual({});
    expect(applyAction(once, { type: 'discard', seat: 0, card: 'herz-3' }).counts![0]).toEqual({ blockiert: 1 });
  });

  it('Probespiele der Computer zählen nicht', () => {
    const s = table([[20, H, H, H], [21, H, H, H], none, none], ['herz-A']);
    expect(applyAction(s, { type: 'play', seat: 0, card: 'herz-A', rank: 'A', move: { hops: [hop(0, 21, 1)] } }, true).counts).toEqual([{}, {}, {}, {}]);
  });

  it('besondere Siege: gegen lauter Meister, nie heimgeschickt, haarscharf; verkürzte Partien zählen dafür nicht', () => {
    const near = [L - 1, L + 1, L + 2, L + 3];
    const end = play(table([near, [L + 1, L + 2, L + 3, 5], none, none], ['herz-2']), 'herz-2', '2', hop(0, L, 2));
    const p = dogParty(end);
    expect(p).toMatchObject({ games: 1, done: true, results: ['gewonnen', '3 im Ziel', '0 im Ziel', '0 im Ziel'] });
    expect(p.tally[0]).toMatchObject({ erster: 1, viert: 1, viertPlus: 1, alleinPlus: 1, unberuehrt: 1, haarscharf: 1, meister: 1 });
    expect(p.tally[1]).not.toHaveProperty('leer');
    expect(p.tally[2]).toMatchObject({ erster: 0, viertPlus: 0, leer: 1 });
    const short = dogParty({ ...end, rules: { goals: 2, out: false, pass: true }, pawns: [[L, L + 1, 1], none, none, none] }).tally[0]!;
    expect(short).toMatchObject({ erster: 1, kurz: 1 });
    for (const k of ['unberuehrt', 'haarscharf', 'meister']) expect(short).not.toHaveProperty(k);
  });

  it('trägt eine Partie erst am Ende und nur einmal ein, auch im Profil', () => {
    const start = newGame('Du', { seats: 4, level: 'leicht', teams: true, goals: 4, out: false, pass: true }, 3);
    recordParty('dog', dogParty(start), false);
    expect(loadParties('dog')).toEqual([]);
    const end = finish(start);
    for (let i = 0; i < 2; i++) recordParty('dog', dogParty(end), false);
    const [e, ...more] = loadParties('dog');
    expect(more).toEqual([]);
    expect(e!.tally.reduce((a, t) => a + t.erster!, 0)).toBe(2);
    expect(e!.tally[0]).toMatchObject({ spiele: 1, viertTeam: 1, team: 1, geben: end.round });
    const out = e!.tally.map((t) => (t.geschlagen ?? 0) + (t.eigene ?? 0)).reduce((a, b) => a + b);
    expect(e!.tally.reduce((a, t) => a + (t.heim ?? 0), 0)).toBe(out);
    // Das Profil lässt nur bestimmte Namen und höchstens 60 Zähler durch.
    expect(cleanStats(deviceStats()).dog!.tally).toEqual(e!.tally[0]);
    const html = renderToStaticMarkup(<DogStats onClose={() => {}} />);
    expect(html).toContain('Zu viert mit Partner');
    expect(html).not.toMatch(/NaN|undefined/);
    // Vor der Statistik begonnene Partien fehlen Zähler.
    expect(dogParty({ ...end, counts: undefined }).id).toBeUndefined();
  });

  it('besondere Siege nicht gegen Einsteiger, Alphatier erst ab zwei Meistern, vertretene Partien gar nicht', () => {
    const near = [L - 1, L + 1, L + 2, L + 3];
    const end = play(table([near, [L + 1, L + 2, L + 3, 5], none, none], ['herz-2']), 'herz-2', '2', hop(0, L, 2));
    const special = (s: DogState, more = {}) => {
      const t = dogParty({ ...s, ...more }).tally[0]!;
      return ['unberuehrt', 'haarscharf', 'meister'].map((k) => t[k] ?? 0);
    };
    const level = (l: Level, computer = true) => ({ ...end, players: end.players.map((p, i) => (i === 3 ? { ...p, level: l, computer } : p)) });
    expect([special(level('leicht')), special(level('mittel')), special(level('leicht', false)), special(end)]).toEqual([[0, 0, 0], [1, 1, 0], [1, 1, 0], [1, 1, 1]]);
    // Der Partner darf ein Einsteiger sein.
    expect(special({ ...level('schwer'), teams: true, winners: [0, 2], players: end.players.map((p, i) => (i === 2 ? { ...p, level: 'leicht' } : p)) })).toEqual([1, 1, 1]);
    const duel = { ...end, players: end.players.slice(0, 2), pawns: [[32, 33, 34, 35], none], counts: [{}, {}], winners: [0] };
    expect(special(duel)).toEqual([1, 0, 0]);
    logPartyErfolge(dogParty(level('leicht')), false, false);
    logPartyErfolge(dogParty({ ...end, id: 'p2', place: [0, 1, 2, 3], away: [[0, 0]] }), false, false);
    expect(['allein', 'meister'].map((k) => total(loadErfolge().data, `dog-${k}`))).toEqual([0, 0]);
  });

  it('Erfolge: zählen am Ende einmal, Siege in verkürzten Partien nicht', () => {
    const near = [L - 1, L + 1, L + 2, L + 3];
    const end = play(table([near, [L + 1, L + 2, L + 3, 5], none, none], ['herz-2']), 'herz-2', '2', hop(0, L, 2));
    const counts = end.counts!.map((c, i) => (i ? c : { ...c, geschlagen: 25, maxSieben: 2, eigene: 1, knappHeim: 1, rueckwaerts: 10, geholfen: 1 }));
    const n = (k: string) => total(loadErfolge().data, `dog-${k}`);
    const log = (s: DogState, id: string) => logPartyErfolge(dogParty({ ...s, id }), false, false);
    log({ ...end, counts, phase: 'play', winners: null }, 'a');
    expect(n('geschlagen')).toBe(0);
    for (let i = 0; i < 2; i++) log({ ...end, counts }, 'a');
    expect(['geschlagen', 'allein', 'team', 'meister', 'haarscharf', 'unberuehrt'].map(n)).toEqual([25, 1, 0, 1, 1, 1]);
    const cards = ['koerbchen:0', 'heisse-pfoten:0', 'heisse-pfoten:1', 'einsamer-wolf:0', 'alphatier:0', 'stubenrein:0', 'schnauzenlaenge:0', 'einparken:0', 'assistenzhund:0', 'begossener-pudel:0', 'schwanz-gebissen:0'];
    expect(Object.keys(loadErfolge().data.got).sort()).toEqual(cards.sort());
    // Mit Partner, gegen nur einen Gegner und verkürzt.
    log({ ...end, teams: true, winners: [0, 2] }, 'b');
    const duel = { ...end, players: end.players.slice(0, 2), pawns: [[32, 33, 34, 35], none], counts: [{}, {}], winners: [0] };
    log(duel, 'c');
    log({ ...end, rules: { goals: 2, out: false, pass: true } }, 'd');
    expect(['team', 'allein'].map(n)).toEqual([1, 1]);
    expect(loadErfolge().data.sets['dog-zahl']).toEqual(['2', '4']);
  });

  it('online sitzt man nicht auf dem Platz seiner Nummer, auch Vertretene nicht', () => {
    const t = newOnlineDog(['Till', 'Anna', 'Ben'], { seats: 4, level: 'mittel', teams: true, mate: 1, goals: 4, out: false, pass: true }, 2);
    const p = dogParty({ ...t, standIns: [1], players: t.players.map((x) => (x.name === 'Anna' ? { ...x, computer: true } : x)) }, seatOf(t, 2));
    expect(p.keys[seatOf(t, 2)]).toBe('Du');
    expect(p.keys[seatOf(t, 1)]).toBe('Anna');
    expect(p.keys.filter((k) => k === 'Computer (mittel)')).toHaveLength(1);
  });
});
