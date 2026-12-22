/**
 * Computer für Schwimmen. Alle drei Stufen kennen nur, was am Tisch offen lag: die eigene Hand, die Mitte und Karten,
 * die jemand aus der Mitte genommen hat.
 * - leicht: nimmt meist den besten Tausch, übersieht aber auch mal einen, und klopft spät.
 * - mittel: tauscht nach Punkten und Aussicht und klopft je nach Spielerzahl.
 *   Die Klopfgrenze ist flach: Zwei Punkte mehr oder weniger ändern kaum etwas (gemessen mit je 20.000 Spielen).
 * - schwer: verteilt die unbekannten Karten viele Male und spielt jeden sinnvollen Zug nach den Regeln von „mittel“ zu Ende.
 *   Das hilft vor allem zu zweit und zu dritt; ab vier Spielern entscheiden fast nur noch die Karten.
 */
import { type Card, cardId, createDeck, shuffle } from '@doppelkopf/skat-engine';
import { type Action, type Level, type Match, aliveSeats, applyAction, points } from './engine';

type Rng = () => number;

/** Punkte plus Aussicht: Ein Paar kann ein Drilling werden, zwei hohe Karten einer Farbe fast alles. */
function outlook(h: readonly Card[], fire: boolean): number {
  const p = points(h, fire);
  if (p >= 30) return p;
  const pair = h[0]!.rank === h[1]!.rank || h[1]!.rank === h[2]!.rank || h[0]!.rank === h[2]!.rank;
  return p + (pair ? 1.5 : 0) + (h[0]!.rank === 'A' || h[1]!.rank === 'A' || h[2]!.rank === 'A' ? 0.3 : 0);
}

interface Option {
  a: Action;
  /** Blatt nach dem Zug. */
  hand: Card[];
  score: number;
}

/** Alle Züge ohne Klopfen, die besten zuerst. In der letzten Runde zählen nur noch die Punkte. */
function options(m: Match, seat: number): Option[] {
  const r = m.round;
  const { fire } = m.rules;
  const hand = r.hands[seat]!;
  const rate = r.knockedBy === null ? outlook : points;
  const out: Option[] = [
    { a: { type: 'pass', seat }, hand, score: rate(hand, fire) },
    { a: { type: 'all', seat }, hand: r.middle, score: rate(r.middle, fire) },
  ];
  for (const g of hand)
    for (const t of r.middle) {
      const h = hand.map((c) => (c === g ? t : c));
      out.push({ a: { type: 'swap', seat, hand: cardId(g), middle: cardId(t) }, hand: h, score: rate(h, fire) });
    }
  return out.sort((x, y) => y.score - x.score);
}

/** Ab so vielen Punkten klopft „mittel“: Je mehr mitspielen und je länger es dauert, desto weniger reicht. */
function knockAt(m: Match): number {
  const n = aliveSeats(m).length;
  const laps = Math.floor(m.round.log.length / n);
  return 28 - 0.6 * n - 1.5 * laps;
}

/** Aus einem Zug den Zug mit Klopfen machen. */
const withKnock = (a: Action): Action => (a.type === 'pass' ? { type: 'knock', seat: a.seat } : a.type === 'swap' || a.type === 'all' ? { ...a, knock: true } : a);

function simpleMove(m: Match, seat: number, limit = knockAt(m)): Action {
  const r = m.round;
  if (r.phase === 'choose') return { type: points(r.hands[seat]!, m.rules.fire) >= 17 ? 'keep' : 'other', seat };
  const best = options(m, seat)[0]!;
  return r.knockedBy === null && points(best.hand, m.rules.fire) >= limit ? withKnock(best.a) : best.a;
}

function easyMove(m: Match, seat: number, rng: Rng): Action {
  if (m.round.phase === 'choose') return simpleMove(m, seat);
  if (rng() < 0.3) {
    const list = options(m, seat).slice(0, 5);
    return list[Math.floor(rng() * list.length)]!.a;
  }
  return simpleMove(m, seat, knockAt(m) + 3);
}

/** Eine zufällige Verteilung, die zu allem passt, was `seat` weiß. */
function sampleWorld(m: Match, seat: number, rng: Rng): Match {
  const r = m.round;
  const seen = new Set([...r.hands[seat]!, ...r.middle, ...r.discard, ...r.known.flatMap((k, i) => (i === seat ? [] : k))].map(cardId));
  const pool = shuffle(createDeck().filter((c) => !seen.has(cardId(c))), rng);
  const fill = (i: number) => [...r.known[i]!, ...pool.splice(0, 3 - r.known[i]!.length)];
  const hands = r.hands.map((h, i) => (i === seat || !h.length ? h : fill(i)));
  const extra = pool.splice(0, r.extra.length);
  return { ...m, seed: Math.floor(rng() * 1e9), round: { ...r, hands, extra, stock: pool } };
}

/** Nutzen am Ende: Das eigene Leben zählt, verlorene Leben der anderen sind ein kleiner Vorteil. */
function outcome(m: Match, seat: number, others: number): number {
  const { losers } = m.round.result!;
  const lost = losers.includes(seat);
  return (lost ? -1 : 0) + (0.4 * (losers.length - (lost ? 1 : 0))) / others;
}

function playOut(m: Match, seat: number, others: number): number {
  let s = m;
  for (let i = 0; s.round.phase !== 'finished' && i < 200; i++) s = applyAction(s, simpleMove(s, s.round.turn!));
  return s.round.phase === 'finished' ? outcome(s, seat, others) : 0;
}

const SAMPLES = 80;

function strongMove(m: Match, seat: number, rng: Rng): Action {
  const r = m.round;
  let moves: Action[];
  if (r.phase === 'choose') moves = [{ type: 'keep', seat }, { type: 'other', seat }];
  else {
    const all = options(m, seat);
    const top = all.slice(0, 4);
    const pass = all.find((o) => o.a.type === 'pass')!;
    if (!top.includes(pass)) top.push(pass);
    // 31 und Feuer sofort nehmen; in der letzten Runde vor dem Aufdecken zählen nur die Punkte.
    if (points(top[0]!.hand, m.rules.fire) >= 31 || r.left === 1) return top[0]!.a;
    moves = r.knockedBy === null ? top.flatMap((o) => (points(o.hand) >= 14 ? [o.a, withKnock(o.a)] : [o.a])) : top.map((o) => o.a);
  }
  const others = aliveSeats(m).length - 1;
  const sum = moves.map(() => 0);
  for (let i = 0; i < SAMPLES; i++) {
    const w = sampleWorld(m, seat, rng);
    moves.forEach((a, k) => (sum[k]! += playOut(applyAction(w, a), seat, others)));
  }
  return moves[sum.indexOf(Math.max(...sum))]!;
}

export function botAction(m: Match, seat: number, level: Level, rng: Rng): Action {
  return level === 'schwer' ? strongMove(m, seat, rng) : level === 'mittel' ? simpleMove(m, seat) : easyMove(m, seat, rng);
}
