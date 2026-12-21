/**
 * Prüft die Armut-Tipps im Spielbericht: Zufällige Armut-Spiele mit einer Rückgabe, die in einer Karte von der
 * Computer-Rückgabe abweicht („knapp“) oder ganz zufällig ist („zufall“). Beide Rückgaben werden mit den echten
 * Karten von „Mittel“ ausgespielt und nach geschätztem Vorsprung gruppiert.
 * Aufruf: <Armut-Spiele> [knapp|zufall] [Spiele je Rückgabe] [erster Seed]
 */
import { type GameState, type Seat, type Card, DEFAULT_RULES, applyAction, armutReturnVoids, botAction, cardId, createGame, createRng, dealHands, defaultConfig, isTrump, legalReservations, reviewArmutReturn, shuffle } from '../packages/engine/src/index.ts';

const want = Number(process.argv[2] ?? 50);
const random = process.argv[3] === 'zufall';
const runs = Number(process.argv[4] ?? 2);
const rules = { ...DEFAULT_RULES, pflichtsolo: false };

function finish(s: GameState, seed: number): GameState {
  const r = createRng(seed);
  while (s.phase !== 'finished') s = applyAction(s, botAction(s, (s.turn ?? 0) as Seat, 'mittel', r)!);
  return s;
}

/** Wert für Re im Maß der Auswertung: Augen plus Zuschläge für Sieg und Sonderpunkte. */
function value(s: GameState): number {
  const r = s.result!;
  const specials = r.items.filter((x) => x.special).reduce((a, x) => a + (x.party === 're' ? x.points : -x.points), 0);
  return r.eyes.re + (r.winner === 're' ? 40 : 0) + (r.eyes.re >= 151 ? 10 : 0) + 10 * specials;
}

const rows: { loss: number; value: number; points: number }[] = [];
for (let seed = Number(process.argv[5] ?? 1), n = 0; n < want; seed++) {
  const rng = createRng(seed);
  let s = createGame(defaultConfig((seed % 4) as Seat, rules), dealHands(seed, rules));
  // Wer kann, meldet Armut; alle anderen spielen gesund.
  while (s.phase === 'reservations') {
    const options = legalReservations(s, s.turn!);
    s = applyAction(s, { type: 'declare', seat: s.turn!, reservation: options.find((r) => r.type === 'armut') ?? options.find((r) => r.type === 'gesund')! });
  }
  while (s.phase === 'armut-geben' || s.phase === 'armut-angebot') {
    s = applyAction(s, botAction(s, s.phase === 'armut-geben' && s.contract?.type === 'armut' ? s.contract.poor : s.turn!, 'schwer', rng)!);
  }
  const c = s.contract;
  if (s.phase !== 'armut-rueckgabe' || c?.type !== 'armut') continue;
  n++;
  const seat = c.partner!;
  const hand = shuffle(s.hands[seat]!.slice(), rng);
  const trump = (x: Card) => isTrump(x, 'karo');
  let cards: Card[];
  if (random) {
    const low = hand.filter(trump).slice(0, c.cardCount === 4 ? 1 : 0);
    cards = [...low, ...hand.filter((x) => !trump(x)), ...hand.filter((x) => trump(x) && !low.includes(x))].slice(0, c.cardCount);
  } else {
    // Eine Fehlkarte der Computer-Rückgabe gegen eine andere Karte tauschen, bevorzugt wieder Fehl.
    cards = armutReturnVoids(s, hand, c.cardCount);
    const i = cards.findIndex((x) => !trump(x));
    const rest = hand.filter((x) => !cards.includes(x));
    if (i >= 0) cards[i] = rest.find((x) => !trump(x)) ?? rest[0]!;
  }
  const back = applyAction(s, { type: 'armut-return', seat, cards: cards.map(cardId) });
  const r = reviewArmutReturn(back, seat, undefined, 0)!;
  if (!r.best) continue;
  const better = applyAction(s, { type: 'armut-return', seat, cards: r.best });
  const row = { loss: r.loss, value: 0, points: 0 };
  for (let i = 0; i < runs; i++) {
    const [a, b] = [finish(better, 1000 + i), finish(back, 1000 + i)];
    row.value += (value(a) - value(b)) / runs;
    row.points += (a.result!.reValue - b.result!.reValue) / runs;
  }
  rows.push(row);
  if (process.env.VERBOSE) console.log(seed, r.returned.join(' '), '->', r.best.join(' '), row.loss.toFixed(1), row.value.toFixed(1), row.points.toFixed(2));
}

const stat = (xs: number[]) => {
  const m = xs.reduce((a, x) => a + x, 0) / xs.length;
  return `${m.toFixed(2)} ± ${Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / Math.max(1, xs.length - 1) / xs.length).toFixed(2)}`;
};
for (const [lo, hi] of [[0, 5], [5, 10], [10, 20], [20, Infinity]] as const) {
  const x = rows.filter((r) => r.loss >= lo && r.loss < hi);
  if (x.length) console.log(`Vorsprung ${lo}–${hi}: ${x.length} Spiele, geschätzt ${stat(x.map((r) => r.loss))}, ausgespielt ${stat(x.map((r) => r.value))} Augen-Wert, ${stat(x.map((r) => r.points))} Punkte`);
}
