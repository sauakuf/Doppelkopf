import { describe, expect, it } from 'vitest';
import { createRng } from '@doppelkopf/skat-engine';
import { again, sanitizeSetup } from '../src/games/dog/table';
import { botAction, mixUnknown } from '../src/games/dog/bot';
import { type Point, LEG, TILT, geometry } from '../src/games/dog/board';
import {
  type Action,
  type DogState,
  type Hop,
  type Level,
  type Rank,
  type Rules,
  GOALS,
  HOME,
  JOKERS,
  LEVELS,
  applyAction,
  boardAfter,
  canPlay,
  canPlayRank,
  cleanRules,
  createGame,
  hopsFor,
  isDone,
  legalActions,
  movesFor,
  reach,
  startOf,
  swapsFor,
  toStart,
  trackLength,
} from '../src/games/dog/engine';

const H = HOME;
const people = (n: number, level: Level = 'mittel') => Array.from({ length: n }, (_, i) => ({ name: `S${i}`, computer: true, level }));
/** Spielstand nach dem Weitergeben mit festem Brett und fester Hand für Platz 0. */
function table(pawns: number[][], hand: string[], o: { teams?: boolean; hands?: string[][] } = {}): DogState {
  const s = createGame(people(pawns.length), { teams: o.teams ?? pawns.length === 4 }, 1);
  return { ...s, phase: 'play', turn: 0, starter: 0, pawns, hands: o.hands ?? pawns.map((_, i) => (i === 0 ? hand : ['pik-2'])) };
}
const none = [H, H, H, H];
const L4 = 64;
const tos = (s: DogState, rank: Rank) => hopsFor(s, 0, rank).map((h) => h.to).sort((a, b) => a - b);
const play = (s: DogState, card: string, rank: Rank, hops: Hop[]) => applyAction(s, { type: 'play', seat: s.turn, card, rank, move: { hops } });
const hop = (pawn: number, to: number, by: number, seat = 0): Hop => ({ seat, pawn, to, by });

describe('Dog: Brett', () => {
  it.each([[2, 64, 32], [3, 48, 16], [4, 64, 16], [5, 80, 16], [6, 96, 16]])('%i Spieler: %i Felder, alle %i ein Start', (n, length, gap) => {
    expect(trackLength(n)).toBe(length);
    expect(startOf(1, n)).toBe(gap);
    expect(toStart(0, 0, n)).toBe(length);
    expect(toStart(length - 3, 0, n)).toBe(3);
  });

  it('beginnt mit Partner im Zwinger, ohne Partner mit einer von fünf Figuren auf dem Start', () => {
    expect(createGame(people(4), { teams: true }, 1).pawns).toEqual([none, none, none, none]);
    expect(createGame(people(4), { teams: false }, 1).pawns[1]).toEqual([16, H, H, H, H]);
    expect(createGame(people(3), { teams: true }, 1)).toMatchObject({ teams: false });
    expect(() => createGame(people(7), { teams: false }, 1)).toThrow();
  });
});

describe('Dog: Karten', () => {
  it('Ass und König bringen eine Figur heraus, andere Karten nicht', () => {
    const s = table([none, none, none, none], ['herz-A']);
    for (const r of ['A', 'K'] as const) expect(hopsFor(s, 0, r)).toEqual([hop(0, 0, 0)]);
    for (const r of ['2', '4', '7', 'B', 'D'] as const) expect(canPlayRank(s, 0, r)).toBe(false);
  });

  it('Ass zieht 1 oder 11, König 13, Dame 12, die 4 auch zurück', () => {
    const s = table([[20, H, H, H], none, none, none], ['herz-A']);
    expect(tos(s, 'A')).toEqual([0, 21, 31]);
    expect(tos(s, 'K')).toEqual([0, 33]);
    expect(tos(s, 'D')).toEqual([32]);
    expect(tos(s, '4')).toEqual([16, 24]);
  });

  it('schickt heim, wer auf dem Feld steht, auch eigene und den Partner', () => {
    const s = table([[20, 25, H, H], [22, H, H, H], [23, H, H, H], none], ['herz-2', 'herz-3', 'herz-5']);
    expect(play(s, 'herz-2', '2', [hop(0, 22, 2)]).pawns[1]![0]).toBe(H);
    expect(play(s, 'herz-3', '3', [hop(0, 23, 3)]).pawns[2]![0]).toBe(H);
    expect(play(s, 'herz-5', '5', [hop(0, 25, 5)]).pawns[0]).toEqual([25, H, H, H]);
    // Überholte bleiben stehen.
    expect(play(s, 'herz-5', '5', [hop(0, 25, 5)]).pawns[1]![0]).toBe(22);
  });

  it('eine Figur auf dem eigenen Start ist geschützt und sperrt alle, auch rückwärts und die eigenen', () => {
    const s = table([[14, 62, 0, H], [16, H, H, H], none, none], ['herz-A']);
    expect(reach(s.pawns, { seat: 0, pawn: 0 }, 2, 4)).toEqual([]);
    expect(reach(s.pawns, { seat: 0, pawn: 0 }, 5, 4)).toEqual([]);
    expect(reach(s.pawns, { seat: 0, pawn: 1 }, 3, 4)).toEqual([]);
    expect(hopsFor(s, 0, 'K').some((h) => h.by === 0)).toBe(false);
    expect(reach([[18, H, H, H], [16, H, H, H], none, none], { seat: 0, pawn: 0 }, -4, 4)).toEqual([]);
    // Ein fremdes Startfeld mit fremder Figur ist ein normales Feld.
    expect(reach([[14, H, H, H], none, [16, H, H, H], none], { seat: 0, pawn: 0 }, 5, 4)).toEqual([19]);
  });

  it('der Bube tauscht mit Gegnern und Partner, nicht mit Geschützten, Zwinger oder Ziel', () => {
    const s = table([[20, 0, L4 + 1, H], [16, 17, H, H], [40, H, H, H], [L4, H, H, H]], ['herz-B']);
    expect(swapsFor(s, 0)).toEqual([
      { own: { seat: 0, pawn: 0 }, other: { seat: 1, pawn: 1 } },
      { own: { seat: 0, pawn: 0 }, other: { seat: 2, pawn: 0 } },
    ]);
    const after = applyAction(s, { type: 'play', seat: 0, card: 'herz-B', rank: 'B', move: { swap: swapsFor(s, 0)[0]! } });
    expect([after.pawns[0]![0], after.pawns[1]![1]]).toEqual([17, 20]);
  });

  it('der Joker darf alles, aber eine echte Karte nur ihren Wert', () => {
    const s = table([[20, H, H, H], none, none, none], ['joker-1', 'herz-2']);
    expect(play(s, 'joker-1', 'D', [hop(0, 32, 12)]).pawns[0]![0]).toBe(32);
    expect(() => play(s, 'herz-2', '3', [hop(0, 23, 3)])).toThrow();
  });
});

describe('Dog: Ziel', () => {
  it('geht über den eigenen Start hinein, wahlweise daran vorbei', () => {
    expect(reach([[62, H, H, H], none, none, none], { seat: 0, pawn: 0 }, 3, 4)).toEqual([1, L4]);
    expect(reach([[62, H, H, H], none, none, none], { seat: 0, pawn: 0 }, 6, 4)).toEqual([4, L4 + 3]);
    expect(reach([[62, H, H, H], none, none, none], { seat: 0, pawn: 0 }, 8, 4)).toEqual([6]);
  });
  it('nicht vom Startfeld aus, aber nach einer 4 zurück', () => {
    expect(reach([[0, H, H, H], none, none, none], { seat: 0, pawn: 0 }, 3, 4)).toEqual([3]);
    expect(reach([[0, H, H, H], none, none, none], { seat: 0, pawn: 0 }, -4, 4)).toEqual([60]);
    expect(reach([[60, H, H, H], none, none, none], { seat: 0, pawn: 0 }, 5, 4)).toEqual([1, L4]);
    // Rückwärts nie ins Ziel.
    expect(reach([[2, H, H, H], none, none, none], { seat: 0, pawn: 0 }, -4, 4)).toEqual([62]);
  });
  it('im Ziel nur vorwärts und ohne Überspringen', () => {
    const p = [[62, L4 + 1, H, H], none, none, none];
    expect(reach(p, { seat: 0, pawn: 0 }, 3, 4)).toEqual([1, L4]);
    expect(reach(p, { seat: 0, pawn: 0 }, 5, 4)).toEqual([3]);
    expect(reach(p, { seat: 0, pawn: 1 }, 2, 4)).toEqual([L4 + 3]);
    expect(reach(p, { seat: 0, pawn: 1 }, 3, 4)).toEqual([]);
    expect(reach(p, { seat: 0, pawn: 1 }, -4, 4)).toEqual([]);
  });
});

describe('Dog: die 7', () => {
  it('muss ganz aufgehen', () => {
    const s = table([[L4, H, H, H], none, none, none], ['herz-7']);
    expect(canPlayRank(s, 0, '7')).toBe(false);
    // 4 Felder ins Ziel, 3 weitere mit der anderen Figur.
    const t = table([[62, 20, H, H], none, none, none], ['herz-7']);
    expect(() => play(t, 'herz-7', '7', [hop(0, L4 + 1, 4)])).toThrow();
    expect(play(t, 'herz-7', '7', [hop(0, L4 + 1, 4), hop(1, 23, 3)]).pawns[0]).toEqual([L4 + 1, 23, H, H]);
  });

  it('bietet nur Teilzüge an, nach denen der Rest noch geht', () => {
    const s = table([[62, L4 + 2, H, H], none, none, none], ['herz-7']);
    // Mit der hinteren Zielfigur geht nur 1, dann müssen 6 auf der Bahn gehen.
    expect(hopsFor(s, 0, '7').filter((h) => h.pawn === 1)).toEqual([hop(1, L4 + 3, 1)]);
    expect(hopsFor(s, 0, '7').filter((h) => h.pawn === 0).map((h) => h.by).sort()).toEqual([6, 7]);
    expect(hopsFor(s, 0, '7', [hop(1, L4 + 3, 1)])).toEqual([hop(0, 4, 6)]);
  });

  it('schickt alle Überholten heim, auch eigene und den Partner', () => {
    const s = table([[20, 22, H, H], [23, H, H, H], [25, H, H, H], [27, H, H, H]], ['herz-7']);
    const t = play(s, 'herz-7', '7', [hop(0, 27, 7)]);
    expect(t.pawns).toEqual([[27, H, H, H], none, none, none]);
    expect(t.log.at(-1)).toMatchObject({ type: 'play', hit: [{ seat: 0, pawn: 1 }, { seat: 1, pawn: 0 }, { seat: 2, pawn: 0 }, { seat: 3, pawn: 0 }] });
  });

  it('verbrennt beim Weg ins Ziel nur auf der Bahn bis zum Start', () => {
    const s = table([[62, H, H, H], [1, H, H, H], [63, H, H, H], [0, H, H, H]], ['herz-7']);
    const t = boardAfter(s.pawns, '7', { hops: [hop(0, L4 + 3, 6)] });
    expect(t.pawns).toEqual([[L4 + 3, H, H, H], [1, H, H, H], none, none]);
  });

  it('der Rest geht an den Partner, sobald die eigenen im Ziel sind', () => {
    const s = table([[L4 + 3, L4 + 2, L4 + 1, 61], none, [40, H, H, H], none], ['herz-7']);
    expect(hopsFor(s, 0, '7', [hop(3, L4, 4)])).toEqual([hop(0, 43, 3, 2)]);
    const t = play(s, 'herz-7', '7', [hop(3, L4, 4), hop(0, 43, 3, 2)]);
    expect(isDone(t.pawns, 0, 4)).toBe(true);
    expect(t.pawns[2]![0]).toBe(43);
  });

  it('jede Aufteilung aus movesFor besteht auch die Prüfung', () => {
    const s = table([[62, 20, 30, L4 + 1], [21, H, H, H], [33, H, H, H], none], ['herz-7']);
    const moves = movesFor(s, 0, '7');
    expect(moves.length).toBeGreaterThan(20);
    for (const move of moves) expect(() => applyAction(s, { type: 'play', seat: 0, card: 'herz-7', rank: '7', move })).not.toThrow();
  });
});

describe('Dog: Ablauf', () => {
  it('gibt 6, 5, 4, 3, 2 und wieder 6 Karten, und es fängt reihum ein anderer an', () => {
    let s = createGame(people(6), { teams: true }, 5);
    const seen: number[] = [];
    const starters: number[] = [];
    while (s.round < 7 && s.phase !== 'finished') {
      if (s.phase === 'give' && seen.length < s.round) {
        seen.push(s.hands[0]!.length);
        starters.push(s.starter);
        const all = [...s.hands.flat(), ...s.stock, ...s.discard];
        expect(all).toHaveLength(104 + JOKERS);
        expect(new Set(all).size).toBe(110);
      }
      const seat = s.phase === 'give' ? s.gives.indexOf(null) : s.turn;
      s = applyAction(s, legalActions(s, seat)[0]!);
    }
    expect(seen).toEqual([6, 5, 4, 3, 2, 6]);
    expect(starters.map((x) => (x - starters[0]! + 6) % 6)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('tauscht mit dem Partner, sonst nach links', () => {
    for (const [teams, to] of [[true, 2], [false, 1]] as const) {
      let s = createGame(people(4), { teams }, 3);
      const card = s.hands[0]![0]!;
      for (const seat of [2, 0, 3, 1]) {
        expect(s.phase).toBe('give');
        s = applyAction(s, { type: 'give', seat, card: s.hands[seat]![0]! });
      }
      expect(s.phase).toBe('play');
      expect(s.hands[to]).toContain(card);
      expect(s.hands.map((h) => h.length)).toEqual([6, 6, 6, 6]);
    }
  });

  it('mit Partner: Wer nicht kann, gibt alles ab; wer kann, muss', () => {
    const s = table([none, none, none, none], ['herz-2', 'pik-5']);
    expect(legalActions(s, 0)).toEqual([{ type: 'fold', seat: 0 }]);
    expect(applyAction(s, { type: 'fold', seat: 0 })).toMatchObject({ turn: 1, hands: [[], ['pik-2'], ['pik-2'], ['pik-2']] });
    expect(() => applyAction({ ...s, hands: [['herz-A'], [], [], []] }, { type: 'fold', seat: 0 })).toThrow('noch ziehen');
  });

  it('ohne Partner: eine Karte tauschen, geht dann immer noch nichts, eine abwerfen', () => {
    const base = table([[...none, H], [...none, H], [...none, H]], ['herz-2', 'pik-5'], { teams: false });
    const s = { ...base, stock: ['karo-9', ...base.stock.filter((c) => c !== 'karo-9')] };
    const t = applyAction(s, { type: 'discard', seat: 0, card: 'herz-2' });
    expect(t).toMatchObject({ turn: 0, drew: true, hands: [['pik-5', 'karo-9'], ['pik-2'], ['pik-2']] });
    expect(applyAction(t, { type: 'discard', seat: 0, card: 'pik-5' })).toMatchObject({ turn: 1, drew: false, hands: [['karo-9'], ['pik-2'], ['pik-2']] });
    // Bringt die neue Karte etwas, muss man ziehen.
    const lucky = applyAction({ ...base, stock: ['karo-K'] }, { type: 'discard', seat: 0, card: 'herz-2' });
    expect(canPlay(lucky, 0)).toBe(true);
    expect(legalActions(lucky, 0).every((a) => a.type === 'play')).toBe(true);
  });

  it('gewonnen: ein Paar mit allen acht, allein mit vier von fünf Figuren', () => {
    const full = [L4, L4 + 1, L4 + 2, L4 + 3];
    const s = table([[L4 + 3, L4 + 2, L4 + 1, 62], none, full, none], ['herz-3']);
    expect(play(s, 'herz-3', '3', [hop(3, L4, 3)])).toMatchObject({ phase: 'finished', winners: [0, 2] });
    const half = play({ ...s, pawns: [s.pawns[0]!, none, none, none] }, 'herz-3', '3', [hop(3, L4, 3)]);
    expect(half.winners).toBeNull();
    const alone = table([[51, 50, 49, 46, H], [...none, H], [...none, H]], ['herz-3'], { teams: false });
    expect(play(alone, 'herz-3', '3', [hop(3, 48, 3)])).toMatchObject({ phase: 'finished', winners: [0] });
  });

  it('wer fertig ist, zieht für den Partner und bringt dessen Figuren heraus', () => {
    const s = table([[L4, L4 + 1, L4 + 2, L4 + 3], none, none, none], ['herz-A']);
    expect(hopsFor(s, 0, 'A')).toEqual([hop(0, 32, 0, 2)]);
  });

  it('lehnt Züge außer der Reihe und fremde Karten ab', () => {
    const s = table([[20, H, H, H], none, none, none], ['herz-2']);
    expect(() => applyAction(s, { type: 'fold', seat: 1 })).toThrow('nicht dran');
    expect(() => play(s, 'herz-3', '3', [hop(0, 23, 3)])).toThrow('nicht');
    expect(() => play(s, 'herz-2', '2', [hop(0, 23, 3)])).toThrow('geht nicht');
  });
});

describe('Dog: Computer', () => {
  it.each([[2, false], [3, false], [4, true], [4, false], [5, false], [6, true], [6, false]] as const)('%i Spieler (Paare: %s): Zufall spielt nur Erlaubtes, Mittel kommt ans Ende', (n, teams) => {
    for (const level of ['leicht', 'mittel'] as const) {
      const rng = createRng(n);
      let s = createGame(people(n, level), { teams }, 40 + n);
      for (let i = 0; i < 1200 && s.phase !== 'finished'; i++) {
        const seat = s.phase === 'give' ? s.gives.indexOf(null) : s.turn;
        s = applyAction(s, botAction(s, seat, level, rng)!);
        expect(s.hands.flat().length + s.stock.length + s.discard.length + s.gives.filter((c) => s.phase === 'give' && c !== null).length).toBe(110);
        // Nie zwei Figuren auf einem Feld.
        const cells = s.pawns.flatMap((ps, seat2) => ps.filter((p) => p !== H).map((p) => (p >= trackLength(n) ? `${seat2}:${p}` : `${p}`)));
        expect(new Set(cells).size).toBe(cells.length);
      }
      if (level === 'mittel') expect(s.phase).toBe('finished');
    }
  });

  it('entscheidet ohne die Karten der anderen', () => {
    let s = createGame(people(4), { teams: true }, 11);
    for (let i = 0; i < 24; i++) {
      const seat = s.phase === 'give' ? s.gives.indexOf(null) : s.turn;
      s = applyAction(s, botAction(s, seat, 'mittel', createRng(i))!);
    }
    while (s.phase !== 'play') s = applyAction(s, botAction(s, s.gives.indexOf(null), 'mittel', createRng(1))!);
    const other = mixUnknown(s, s.turn, createRng(99));
    expect(other.hands).not.toEqual(s.hands);
    // Leicht und Mittel hängen gar nicht davon ab; Schwer mischt die fremden Karten vor dem Probieren neu.
    for (const level of LEVELS.slice(0, 2)) expect(botAction(other, s.turn, level, createRng(5))).toEqual(botAction(s, s.turn, level, createRng(5)));
  });

  it('Schwer bringt die letzte Figur ins Ziel', () => {
    const s = table([[L4 + 3, L4 + 2, L4 + 1, 62], none, [L4, L4 + 1, L4 + 2, L4 + 3], none], ['herz-3', 'pik-9']);
    const a = botAction(s, 0, 'schwer', createRng(1)) as Extract<Action, { type: 'play' }>;
    expect(applyAction(s, a).winners).toEqual([0, 2]);
  });
});

describe('Dog: Zeichnung des Bretts', () => {
  // Zurück auf das flache Brett, ohne die Stauchung durch den schrägen Blick.
  const flat = (p: Point) => ({ x: p.x, y: p.y / TILT });
  const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

  it.each([2, 3, 4, 5, 6])('%i Spieler: gleiche Abstände, die Bahn knickt genau alle vier Felder, nichts überlappt', (n) => {
    const each = n === 4 || n === 6 ? 4 : 5;
    const g = geometry(n, each);
    const track = g.track.map(flat);
    const L = track.length;
    expect(L).toBe(trackLength(n));
    track.forEach((p, i) => {
      const [a, b] = [track[(i + L - 1) % L]!, track[(i + 1) % L]!];
      expect(dist(p, b)).toBeCloseTo(1, 5);
      const bend = Math.abs((p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x));
      if (i % LEG) expect(bend, `Feld ${i}`).toBeCloseTo(0, 5);
      else expect(bend, `Feld ${i}`).toBeGreaterThan(0.1);
    });
    const cells = [...track, ...g.goals.flat().map(flat)];
    cells.forEach((p, i) => cells.slice(0, i).forEach((q) => expect(dist(p, q)).toBeGreaterThan(0.9)));
    const homes = g.homes.map((h) => ({ c: flat(h.center), r: h.radius }));
    homes.forEach((h, i) => {
      for (const p of cells) expect(dist(p, h.c)).toBeGreaterThan(h.r + 0.45);
      homes.slice(0, i).forEach((o) => expect(dist(o.c, h.c)).toBeGreaterThan(o.r + h.r));
    });
  });
});

describe('Dog: Hausregeln', () => {
  const start = (n: number, o: Partial<Rules> & { teams: boolean }) => createGame(people(n), o, 7);

  it('weniger Figuren und Zielfelder, ohne Partner eine Figur mehr', () => {
    expect(start(4, { teams: true, goals: 2 }).pawns).toEqual(Array(4).fill([H, H]));
    expect(start(4, { teams: true, goals: 3, out: true }).pawns[1]).toEqual([16, H, H]);
    expect(start(3, { teams: true, goals: 2 }).pawns[2]).toEqual([32, H, H]);
    expect(geometry(4, 2, 0, 2).goals.map((g) => g.length)).toEqual([2, 2, 2, 2]);
    // Hinter dem zweiten Zielfeld ist Schluss.
    const near = [[62, H], [H, H], [H, H], [H, H]];
    expect(reach(near, { seat: 0, pawn: 0 }, 4, 2)).toEqual([2, L4 + 1]);
    expect(reach(near, { seat: 0, pawn: 0 }, 5, 2)).toEqual([3]);
  });

  it('mit zwei Figuren gewinnt, wer beide im Ziel hat, mit Partner erst zusammen', () => {
    const base = (teams: boolean, pawns: number[][]) => ({ ...start(4, { teams, goals: 2 }), phase: 'play' as const, turn: 0, pawns, hands: [['herz-3', 'pik-9'], ['pik-2'], ['pik-2'], ['pik-2']] });
    const alone = play(base(false, [[L4 + 1, 62, H], [H, H, H], [H, H, H], [H, H, H]]), 'herz-3', '3', [hop(1, L4, 3)]);
    expect(alone).toMatchObject({ phase: 'finished', winners: [0] });
    const pair = play(base(true, [[L4 + 1, 62], [H, H], [30, H], [H, H]]), 'herz-3', '3', [hop(1, L4, 3)]);
    expect(pair).toMatchObject({ phase: 'play', winners: null });
    // Danach zieht man für den Partner.
    expect(hopsFor(pair, 0, '9')).toEqual([{ seat: 2, pawn: 0, to: 39, by: 9 }]);
  });

  it('ohne Weitergeben wird nach jedem Geben gleich gespielt', () => {
    let s = start(4, { teams: true, pass: false });
    expect(s).toMatchObject({ phase: 'play', round: 1 });
    const rng = createRng(2);
    while (s.round < 3) {
      expect(s.phase).toBe('play');
      s = applyAction(s, botAction(s, s.turn, 'mittel', rng)!);
    }
    expect(s.log.some((e) => e.type === 'swapCards')).toBe(false);
  });

  it('Computer spielen alle Hausregeln bis zum Ende, und weniger Figuren machen die Partie kürzer', () => {
    const steps = (n: number, o: Partial<Rules> & { teams: boolean }) => {
      let sum = 0;
      for (let seed = 1; seed <= 8; seed++) {
        let s = createGame(people(n), o, seed);
        const rng = createRng(seed);
        while (s.phase !== 'finished' && s.step < 5000) s = applyAction(s, botAction(s, s.phase === 'give' ? s.gives.indexOf(null) : s.turn, 'mittel', rng)!);
        expect(s.phase).toBe('finished');
        sum += s.step;
      }
      return sum;
    };
    for (const [n, teams] of [[4, true], [3, false], [6, true]] as const) expect(steps(n, { teams, goals: 2, out: true, pass: false })).toBeLessThan(0.75 * steps(n, { teams }));
  });

  it('prüft gespeicherte und geschickte Regeln, alte Partien spielen mit den üblichen weiter', () => {
    expect(cleanRules({})).toEqual({ goals: GOALS, out: false, pass: true });
    expect(cleanRules({ goals: 7, out: 'ja', pass: 0 })).toEqual({ goals: GOALS, out: false, pass: true });
    expect(sanitizeSetup({ seats: 4, level: 'schwer', teams: false })).toEqual({ seats: 4, level: 'schwer', teams: false, goals: 4, out: false, pass: true });
    const old = table([[62, L4 + 1, L4 + 2, L4 + 3], [...none], [...none], [...none]], ['herz-3']);
    delete old.rules;
    const next = play(old, 'herz-3', '3', [hop(0, L4, 3)]);
    expect(isDone(next.pawns, 0, 4)).toBe(true);
  });

  it('die Revanche behält die Hausregeln', () => {
    const rules = { goals: 2, out: true, pass: false };
    expect(again(start(4, { teams: true, ...rules }), 9)).toMatchObject({ teams: true, rules });
  });
});
