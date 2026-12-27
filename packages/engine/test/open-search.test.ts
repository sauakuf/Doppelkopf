import { describe, expect, it } from 'vitest';
import { type OpenSearch, openSearch } from '../src/open-search.js';
import { DEFAULT_RULES, SEATS, type GameState, type Seat, applyAction, cardId, createGame, createRng, dealHands, defaultConfig, legalPlays, legalReservations } from '../src/index.js';

const isHochzeit = (s: GameState) => s.contract?.type === 'hochzeit';

/** Spiel mit zufälligen Karten; `hochzeit` meldet, wer beide Kreuz Damen hat. */
function dealt(seed: number, hochzeit: boolean): GameState {
  let s = createGame(defaultConfig((seed % 4) as Seat), dealHands(seed, DEFAULT_RULES));
  while (s.phase === 'reservations') {
    const options = legalReservations(s, s.turn!);
    s = applyAction(s, { type: 'declare', seat: s.turn!, reservation: (hochzeit && options.find((r) => r.type === 'hochzeit')) || options.find((r) => r.type === 'gesund')! });
  }
  return s;
}

function randomPlay(s: GameState, rng: () => number, stop: (g: GameState) => boolean = () => false): GameState {
  while (s.phase === 'playing' && !stop(s)) {
    const legal = legalPlays(s);
    s = applyAction(s, { type: 'play', seat: s.turn!, card: cardId(legal[Math.floor(rng() * legal.length)]!) });
  }
  return s;
}

/** Sucht nur mit zufälligen Karten und wertet reine Augen; Re bekommt 1000 dazu, damit auch die Parteien geprüft sind. */
function search(s: GameState, iters: number, rng: () => number): number {
  const c = s.contract;
  const won = [0, 0, 0, 0];
  for (const t of s.tricks) won[t.winner]! += t.eyes;
  const g: OpenSearch = {
    scheme: 'normal', promoted: s.schweine, hands: s.hands, plays: s.currentTrick!.plays, seat: s.turn!, trickNo: s.tricks.length + 1, totalTricks: 12, won,
    re: SEATS.map((x) => (c?.type === 'hochzeit' && c.clarifiedAtTrick === null ? x === c.hochzeiter : s.parties[x] === 're')),
    pending: c?.type === 'hochzeit' && c.clarifiedAtTrick === null ? { hochzeiter: c.hochzeiter, finding: c.finding ?? 'erster' } : undefined,
    secondDulle: !!s.config.rules.secondDulleBeatsFirst, dulleExceptLast: !!s.config.rules.dulleExceptLastTrick,
    sp: { doppelkopf: true, fuchs: true, karlchen: true, karlchenGefangen: true, fuchsAmSchwanz: true },
    value: (eyes, _, re) => eyes + (re ? 1000 : 0), chance: 1, strong: 0, iters, depth: 0, rng,
  };
  return openSearch(g, [legalPlays(s)[0]!])[0]!;
}

const result = (s: GameState, seat: Seat) => {
  const party = s.result!.parties[seat];
  return s.result!.eyes[party] + (party === 're' ? 1000 : 0);
};

describe('openSearch', () => {
  it('rechnet den letzten Stich wie das richtige Spiel ab', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const rng = createRng(seed);
      const s = randomPlay(dealt(seed, false), rng, (g) => g.tricks.length === 11);
      expect(search(s, 1, rng)).toBeCloseTo(result(randomPlay(s, rng), s.turn!), 6);
    }
  });

  it('klärt die Hochzeit wie das richtige Spiel', () => {
    let seen = 0;
    for (let seed = 1; seen < 4; seed++) {
      const s = dealt(seed, true);
      if (!isHochzeit(s)) continue;
      seen++;
      const rng = createRng(seed);
      const n = 400;
      let sum = 0;
      for (let i = 0; i < n; i++) {
        const first = applyAction(s, { type: 'play', seat: s.turn!, card: cardId(legalPlays(s)[0]!) });
        sum += result(randomPlay(first, rng), s.turn!);
      }
      // Streuung je Spiel höchstens rund 500 (Re oder Kontra), im Mittel beider Seiten also rund 35.
      expect(Math.abs(search(s, n, rng) - sum / n)).toBeLessThan(150);
    }
  }, 30000);
});
