import { describe, expect, it } from 'vitest';
import { type BauernWorld, bauernMoves, bitCount, bitOf, cloneBauernWorld, newBauernSearch, playBauern, playOutBauern, solveBauern } from '../src/bauern-sim.js';
import { bauernWorld } from '../src/bauern-pro.js';
import { type BauernKind, type BauernState, BAUERN_RULES, applyBauernAction, cardId, createBauernGame, createRng, dealBauern, defaultBauernConfig, legalBauernPlays } from '../src/index.js';

const KINDS: readonly (BauernKind | 'ramsch')[] = ['kreuz', 'karo', 'grand', 'null', 'ramsch'];

function start(kind: BauernKind | 'ramsch', seed: number): BauernState {
  let s = createBauernGame(defaultBauernConfig((seed % 2) as 0 | 1, { ...BAUERN_RULES, passen: true, ramsch: true, nullspiel: true }), dealBauern(seed));
  if (kind !== 'ramsch') return applyBauernAction(s, { type: 'declare', seat: s.turn!, kind });
  for (let i = 0; i < 2; i++) s = applyBauernAction(s, { type: 'pass', seat: s.turn! });
  return s;
}

/** Die Welt mit den echten verdeckten Karten: in der Reihenfolge, in der `bauernWorld` sie abholt. */
function trueWorld(s: BauernState): BauernWorld {
  const w = bauernWorld(s, s.stacks.flat().flatMap((st) => (st.bottom && !st.bottomOpen ? [st.bottom] : [])), () => 0);
  const at = (c: Parameters<typeof cardId>[0]) => w.t.index.get(cardId(c))!;
  for (const st of s.stacks.flat()) {
    if (st.top && st.bottom) w.under[at(st.top)] = at(st.bottom);
    else if (!st.top && st.bottom && !st.bottomOpen) w.freed = at(st.bottom);
  }
  return w;
}

const ids = (w: BauernWorld) => {
  const out: string[] = [];
  for (let m = bauernMoves(w); m; m &= m - 1) out.push(cardId(w.t.cards[bitOf(m)]!));
  return out.sort();
};

/** Alle Möglichkeiten durchspielen, ohne Abkürzungen. */
function brute(w: BauernWorld): number {
  const won = () => (w.nullSeat === 0) === (w.tricks[w.nullSeat!] === 0);
  if (!w.open[w.turn] && w.led < 0) return w.nullSeat === null ? w.eyes[0] : won() ? 1 : 0;
  const max = (w.turn === 0) !== (w.t.kind === 'ramsch');
  let best = max ? -1 : 121;
  for (let m = bauernMoves(w); m; m &= m - 1) {
    const n = cloneBauernWorld(w);
    playBauern(n, bitOf(m));
    const v = brute(n);
    best = max ? Math.max(best, v) : Math.min(best, v);
  }
  return best;
}

describe('Bauernskat-Probespiele', () => {
  it('kennen dieselben Regeln wie die Spiellogik', () => {
    for (const kind of KINDS)
      for (let seed = 1; seed <= 25; seed++) {
        const rng = createRng(seed);
        let s = start(kind, seed);
        const w = trueWorld(s);
        while (s.phase === 'playing') {
          const legal = legalBauernPlays(s);
          expect(w.turn).toBe(s.turn);
          expect(ids(w)).toEqual(legal.map(cardId).sort());
          const card = legal[Math.floor(rng() * legal.length)]!;
          playBauern(w, w.t.index.get(cardId(card))!);
          s = applyBauernAction(s, { type: 'play', seat: s.turn!, card: cardId(card) });
        }
        expect(w.open).toEqual([0, 0]);
        expect(w.eyes).toEqual(s.result!.eyes);
        expect(w.tricks).toEqual(s.result!.tricks);
      }
  });

  it('rechnen das Ende genau aus, auch mitten im Stich', () => {
    for (const kind of KINDS)
      for (let seed = 1; seed <= 25; seed++) {
        const rng = createRng(seed + 100);
        let s = start(kind, seed);
        while (s.phase === 'playing' && !(s.tricks.length === 12 && (s.currentTrick!.plays.length === seed % 2))) {
          const legal = legalBauernPlays(s);
          s = applyBauernAction(s, { type: 'play', seat: s.turn!, card: cardId(legal[Math.floor(rng() * legal.length)]!) });
        }
        if (s.phase !== 'playing') continue;
        const w = trueWorld(s);
        newBauernSearch();
        const v = solveBauern(w);
        expect(v).toBe(brute(w));
        if (kind !== 'null') {
          expect(solveBauern(w, 1e9, 60, 61) >= 61).toBe(v >= 61);
          newBauernSearch();
          expect(solveBauern(w, 1e9, 30, 31) >= 31).toBe(v >= 31);
        }
      }
  });

  it('spielen auch ganze Spiele nach Faustregeln zu Ende', () => {
    for (const kind of KINDS) {
      const w = playOutBauern(trueWorld(start(kind, 3)));
      expect(w.open).toEqual([0, 0]);
      if (kind !== 'null') expect(w.eyes[0] + w.eyes[1]).toBe(120);
      else expect(bitCount(w.open[0])).toBe(0);
    }
  });
});
