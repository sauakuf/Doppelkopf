import { describe, expect, it } from 'vitest';
import { type Endgame, solveEndgame } from '../src/endgame.js';
import { queenForDulle } from '../src/smart-bot.js';
import {
  type Card, type GameState, type Play, type Seat, DEFAULT_RULES, type TrumpScheme, applyAction, botAction, cardId, createDeck, createGame, createRng, eyes,
  isKaroAss, isKreuzBube, legalCards, nextSeat, parseCardId, sameCard, shuffle, trickWinnerIndex,
} from '../src/index.js';

/** Einfaches Minimax ohne Abkürzungen, zum Vergleich. */
function plain(g: Endgame, hands: Card[][], plays: Play[], turn: Seat, trickNo: number, mine: number, specials: number, first: Card | null): number {
  if (!hands[turn]!.length) return g.value(mine, specials);
  const last = trickNo === g.totalTricks;
  const values = (first ? [first] : legalCards(hands[turn]!, plays.map((p) => p.card), g.scheme)).map((card) => {
    const left = hands.map((h, s) => (s === turn ? h.filter((c) => !sameCard(c, card)) : h));
    const next = [...plays, { seat: turn, card }];
    if (next.length < 4) return plain(g, left, next, nextSeat(turn), trickNo, mine, specials, null);
    const win = next[trickWinnerIndex(next.map((p) => p.card), g.scheme, { secondDulleBeatsFirst: g.secondDulle && !(g.dulleExceptLast && last), promoted: g.promoted })]!;
    const own = g.mine[win.seat]!;
    const e = next.reduce((a, p) => a + eyes(p.card), 0);
    let s = e >= 40 ? 1 : 0;
    for (const p of next) {
      if (g.mine[p.seat] === own) continue;
      if (isKaroAss(p.card)) s += last ? 2 : 1;
      if (last && isKreuzBube(p.card)) s++;
    }
    if (last && isKreuzBube(win.card)) s++;
    return plain(g, left, [], win.seat, trickNo + 1, mine + (own ? e : 0), specials + (own ? s : -s), null);
  });
  return g.mine[turn] ? Math.max(...values) : Math.min(...values);
}

describe('Genaues Endspiel', () => {
  it('kommt auf denselben Wert wie einfaches Minimax', () => {
    const schemes: TrumpScheme[] = ['karo', 'karo', 'karo', 'fleischlos', 'damen', 'rein-herz'];
    for (let i = 0; i < 90; i++) {
      const rng = createRng(i + 1);
      const deck = shuffle(createDeck(), rng);
      const hands = [0, 1, 2, 3].map((s) => deck.slice(s * 3, s * 3 + 3));
      const base = Math.floor(rng() * 140);
      const g: Endgame = {
        scheme: schemes[i % schemes.length]!, promoted: i % 6 === 0 ? [{ suit: 'karo', rank: 'A', level: 'schwein', holder: 0 }] : [], hands, mine: i % 2 ? [true, false, true, false] : [true, false, false, true],
        plays: [], turn: (i % 4) as Seat, trickNo: 10, totalTricks: 12, secondDulle: i % 3 !== 0, dulleExceptLast: i % 4 !== 0,
        sp: { doppelkopf: true, fuchs: true, karlchen: true, karlchenGefangen: true, fuchsAmSchwanz: true }, base, first: i % 2 ? hands[i % 4]![0]! : null,
        value: (e, s) => e + 10 * s + (e >= 121 ? 40 : 0) + (e >= 151 ? 10 : 0), linear: { below: 121, from: 151 },
      };
      expect(solveEndgame(g), `Fall ${i}`).toBe(plain(g, hands, [], g.turn, 10, base, 0, g.first));
      // Mit Spielpunkten hinter dem Komma: Sprünge bei jeder Gewinnstufe, auch dann gelten gemerkte Stellungen nur dazwischen.
      const points = (e: number, x: number) => (e >= 121 ? 1 + +(e >= 151) + +(e >= 181) + +(e >= 211) : -1 - +(e < 90) - +(e < 60) - +(e < 30)) + x;
      const p: Endgame = { ...g, value: (e, x) => g.value(e, x) + (points(e, x) + 512 + e / 256) / 1024, jumps: [30, 60, 90, 121, 151, 181, 211] };
      expect(solveEndgame(p), `Fall ${i}, Spielpunkte`).toBe(plain(p, hands, [], g.turn, 10, base, 0, g.first));
    }
  });
});

const armut = (hands: string[], poor: Seat, partner: Seat, given: string, back: string, bride: Seat | null = null): GameState => {
  let s = createGame({ rules: { ...DEFAULT_RULES, armut4: true }, dealer: 3, owesPflichtsolo: [false, false, false, false], forcedSoloist: null } as Parameters<typeof createGame>[0], hands.map((h) => h.split(' ').map(parseCardId)));
  for (const seat of [0, 1, 2, 3] as Seat[]) s = applyAction(s, { type: 'declare', seat, reservation: { type: seat === poor ? 'armut' : seat === bride ? 'hochzeit' : 'gesund' } });
  s = applyAction(s, { type: 'armut-give', seat: poor, cards: given.split(' ') });
  while (s.phase === 'armut-angebot') s = applyAction(s, { type: 'armut-answer', seat: s.turn!, accept: s.turn === partner });
  return applyAction(s, { type: 'armut-return', seat: partner, cards: back.split(' ') });
};
const play = (s: GameState, ids: string) => ids.split(' ').reduce((x, card) => applyAction(x, { type: 'play', seat: x.turn!, card }), s);

describe('Profi in tills Armut-Spielen', () => {
  it('holt den Fuchs des Partners heim, wenn dahinter nur noch der Arme ohne Trumpf sitzt (Stich 8)', () => {
    const start = armut(
      [
        'kreuz-A-2 herz-10-2 pik-9-2 herz-A-2 kreuz-B-1 kreuz-K-2 kreuz-9-2 karo-K-2 herz-9-2 pik-K-2 kreuz-B-2 pik-A-2',
        'kreuz-D-1 karo-D-1 herz-K-1 kreuz-D-2 karo-B-1 herz-9-1 pik-K-1 pik-B-1 karo-K-1 herz-D-2 herz-A-1 herz-B-2',
        'kreuz-10-1 kreuz-9-1 herz-K-2 karo-9-1 karo-D-2 kreuz-A-1 herz-B-1 pik-10-2 pik-D-1 karo-B-2 karo-A-2 pik-9-1',
        'pik-10-1 karo-9-2 kreuz-10-2 pik-B-2 karo-10-1 herz-D-1 karo-A-1 herz-10-1 pik-D-2 kreuz-K-1 karo-10-2 pik-A-1',
      ],
      0, 1, 'herz-10-2 kreuz-B-1 karo-K-2 kreuz-B-2', 'herz-K-1 herz-9-1 pik-K-1 karo-K-1', 1,
    );
    const s = play(start, 'kreuz-A-2 herz-A-1 kreuz-9-1 kreuz-K-1 pik-A-2 karo-D-1 pik-9-1 pik-10-1 pik-B-1 karo-D-2 karo-A-1 karo-K-1 pik-10-2 pik-A-1 pik-K-2 karo-K-2 herz-D-2 pik-D-1 karo-9-2 kreuz-9-2 herz-K-2 kreuz-10-2 herz-K-1 karo-B-1 herz-10-2 karo-9-1 pik-B-2 herz-A-2 herz-B-2 karo-A-2');
    expect(s.turn).toBe(3);
    for (let i = 0; i < 5; i++) expect(['herz-D-1', 'pik-D-2']).toContain((botAction(s, 3, 'profi', createRng(i)) as { card: string }).card);
  });

  it('spielt die Kreuz Dame statt der Herz 10 in die zweite Herz 10 hinein vor (Stich 4)', () => {
    const start = armut(
      [
        'karo-10-1 kreuz-10-1 herz-D-1 karo-K-2 herz-B-1 herz-A-2 pik-9-2 kreuz-9-2 karo-9-1 herz-10-2 pik-K-2 karo-D-2',
        'herz-D-2 pik-A-1 karo-A-2 herz-K-1 pik-A-2 herz-B-2 herz-K-2 karo-D-1 kreuz-D-1 pik-10-2 kreuz-B-1 herz-9-2',
        'karo-B-2 kreuz-A-2 pik-D-1 pik-10-1 herz-A-1 herz-9-1 karo-B-1 kreuz-A-1 kreuz-10-2 pik-9-1 kreuz-K-2 kreuz-K-1',
        'pik-K-1 karo-K-1 karo-9-2 pik-B-1 herz-10-1 karo-10-2 kreuz-B-2 kreuz-D-2 pik-B-2 kreuz-9-1 pik-D-2 karo-A-1',
      ],
      2, 3, 'karo-B-2 pik-D-1 karo-B-1', 'pik-K-1 kreuz-9-1 karo-9-2',
    );
    const s = play(start, 'herz-A-2 herz-9-2 herz-A-1 karo-B-2 karo-B-1 herz-B-1 kreuz-B-1 karo-9-2 pik-A-1 pik-9-1 karo-K-1 pik-9-2');
    expect(s.turn).toBe(3);
    expect(cardId(queenForDulle(s, 3, parseCardId('herz-10-1'))!)).toBe('kreuz-D-2');
    expect(queenForDulle(s, 3, parseCardId('pik-B-1'))).toBeNull();
    for (let i = 0; i < 12; i++) expect((botAction(s, 3, 'profi', createRng(i)) as { card: string }).card).not.toBe('herz-10-1');
    // Ist die zweite Herz 10 schon gefallen, gibt es nichts mehr herauszuholen.
    const gone = play(s, 'pik-B-1 herz-10-2 kreuz-D-1 pik-K-1');
    expect(queenForDulle({ ...gone, turn: 3 }, 3, parseCardId('herz-10-1'))).toBeNull();
  });

  it('übertrumpft die Pik Dame des Partners nicht, wenn nur noch der Arme kommt (Stich 2)', () => {
    const start = armut(
      [
'kreuz-A-2 karo-D-2 pik-9-2 kreuz-10-2 herz-B-2 herz-A-2 pik-D-1 karo-A-2 pik-D-2 pik-10-2 karo-10-1 herz-K-1',
        'karo-D-1 herz-A-1 kreuz-D-1 pik-B-1 kreuz-B-2 herz-9-2 pik-A-1 pik-K-1 pik-K-2 karo-K-1 kreuz-10-1 kreuz-B-1',
        'karo-10-2 kreuz-K-2 karo-B-2 kreuz-9-1 pik-10-1 pik-9-1 pik-A-2 herz-D-2 kreuz-K-1 kreuz-A-1 herz-K-2 karo-B-1',
        'herz-10-1 karo-9-1 herz-D-1 herz-9-1 karo-A-1 herz-B-1 karo-K-2 kreuz-D-2 karo-9-2 kreuz-9-2 herz-10-2 pik-B-2',
      ],
      2, 3, 'karo-10-2 karo-B-2 herz-D-2 karo-B-1', 'kreuz-9-2 herz-9-1 herz-D-2 herz-B-1',
    );
    const s = play(start, 'kreuz-A-2 kreuz-10-1 kreuz-A-1 karo-A-1 karo-K-2 pik-D-1');
    expect(s.turn).toBe(1);
    for (let i = 0; i < 8; i++) expect((botAction(s, 1, 'profi', createRng(i)) as { card: string }).card).not.toMatch(/^kreuz-D/);
  });
});

describe('Gleichstand im genauen Endspiel', () => {
  // tills Normalspiel: Ziege (Sitz 2) hat noch Herz 10 und Herz Bube, ihr Partner Gecko das zweite Schwein.
  const vorletzter = (): GameState => {
    let s = createGame(
      { rules: { ...DEFAULT_RULES, maxSchwein: 'wildsau' }, dealer: 3, owesPflichtsolo: [false, false, false, false], forcedSoloist: null } as Parameters<typeof createGame>[0],
      [
        'kreuz-A-2 pik-K-2 pik-B-2 kreuz-K-2 karo-K-1 kreuz-B-2 karo-9-1 karo-10-1 kreuz-D-1 karo-D-2 karo-10-2 kreuz-A-1',
        'pik-9-2 herz-B-1 herz-K-1 kreuz-K-1 karo-D-1 kreuz-B-1 herz-K-2 kreuz-D-2 pik-B-1 kreuz-9-2 pik-9-1 herz-10-1',
        'karo-K-2 herz-10-2 herz-D-2 pik-D-1 karo-B-1 herz-B-2 karo-B-2 herz-A-1 pik-K-1 kreuz-9-1 herz-A-2 pik-A-1',
        'karo-A-1 pik-A-2 karo-9-2 pik-10-1 herz-9-2 karo-A-2 herz-9-1 pik-10-2 kreuz-10-1 kreuz-10-2 herz-D-1 pik-D-2',
      ].map((h) => h.split(' ').map(parseCardId)),
    );
    for (const seat of [0, 1, 2, 3] as Seat[]) s = applyAction(s, { type: 'declare', seat, reservation: { type: 'gesund' } });
    return play(s, 'kreuz-A-1 kreuz-K-1 kreuz-9-1 kreuz-10-1 pik-K-2 pik-9-2 pik-A-1 pik-A-2 herz-A-1 herz-9-2 karo-10-1 herz-K-1 kreuz-K-2 kreuz-9-2 pik-K-1 kreuz-10-2 pik-10-1 pik-B-2 pik-9-1 herz-D-2 karo-B-1 herz-D-1 kreuz-D-1 herz-10-1 pik-B-1 karo-K-2 pik-D-2 karo-K-1 pik-10-2 kreuz-B-2 herz-K-2 herz-A-2 kreuz-A-2 karo-D-1 pik-D-1 karo-A-1 herz-9-1 karo-D-2 kreuz-D-2 karo-B-2 kreuz-B-1');
  };

  it('nimmt den vorletzten Stich selbst, statt auf das Schwein des Partners zu hoffen', () => {
    const s = vorletzter();
    expect(s.turn).toBe(2);
    expect(s.hands[2]!.map(cardId).sort()).toEqual(['herz-10-2', 'herz-B-2']);
    for (const level of ['schwer', 'profi'] as const) {
      for (let i = 0; i < 5; i++) expect((botAction(s, 2, level, createRng(i)) as { card: string }).card).toBe('herz-10-2');
    }
  });

  it('rechnet mit einem Partner, der die Karten nicht kennt', () => {
    const s = vorletzter();
    const eyesWith = (first: string, random: boolean) =>
      solveEndgame({
        scheme: 'karo', promoted: s.schweine, hands: s.hands, mine: [false, false, true, true], random: random ? [false, false, false, true] : undefined,
        plays: s.currentTrick!.plays, turn: 2, trickNo: 11, totalTricks: 12, secondDulle: true, dulleExceptLast: true,
        sp: { doppelkopf: false, fuchs: false, karlchen: false, karlchenGefangen: false, fuchsAmSchwanz: false }, base: 0, first: parseCardId(first), value: (e) => e, linear: null,
      });
    // Mit offenen Karten gewinnen beide Karten beide Stiche, sonst nur die Herz 10.
    expect(eyesWith('herz-B-2', false)).toBe(eyesWith('herz-10-2', false));
    expect(eyesWith('herz-10-2', true)).toBe(eyesWith('herz-10-2', false));
    expect(eyesWith('herz-B-2', true)).toBeLessThan(eyesWith('herz-10-2', true));
  });
});
