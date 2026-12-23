/**
 * Computer für Schwimmen. Alle Stufen kennen nur, was am Tisch offen lag: die eigene Hand, die Mitte und Karten,
 * die jemand aus der Mitte genommen hat.
 * - leicht: nimmt meist den besten Tausch, übersieht aber auch mal einen, und klopft spät.
 * - mittel: tauscht nach Punkten und Aussicht und klopft je nach Spielerzahl.
 *   Die Klopfgrenze ist flach: Zwei Punkte mehr oder weniger ändern kaum etwas (gemessen mit je 20.000 Spielen).
 * - schwer: verteilt die unbekannten Karten viele Male und spielt jeden sinnvollen Zug nach den Regeln von „mittel“ zu Ende.
 *   Das hilft vor allem zu zweit und zu dritt; ab vier Spielern entscheiden fast nur noch die Karten.
 * - profi: wie schwer mit mehr Probespielen. Die fremden Blätter passen dabei zum letzten Zug ihres Spielers: Wer schiebt oder
 *   tauscht, hatte wohl nichts Besseres, und wer nicht klopft, meist noch kein gutes Blatt.
 */
import { type Card, cardId, createDeck, sameCard, shuffle } from '@doppelkopf/skat-engine';
import { type Action, type Level, type LogEntry, type Match, aliveSeats, applyAction, points } from './engine';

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

/** Der letzte Zug eines anderen und was dabei in der Mitte lag. */
interface Clue {
  entry: LogEntry & { seat: number };
  middle: Card[];
  /** Es war schon geklopft: Da zählten nur noch die Punkte. */
  last: boolean;
  /** Ab so vielen Punkten hätte „mittel“ da geklopft. */
  limit: number;
}

/** Je Sitz sein letzter Zug, soweit sich die Mitte von damals aus dem Verlauf zurückrechnen lässt. */
export function clues(m: Match, me: number): (Clue | null)[] {
  const { log, hands } = m.round;
  const n = aliveSeats(m).length;
  const out: (Clue | null)[] = hands.map(() => null);
  const done = new Set<number>([me]);
  let middle = m.round.middle;
  for (let i = log.length - 1; i >= 0; i--) {
    const e = log[i]!;
    if (e.type === 'swap') middle = middle.map((c) => (sameCard(c, e.gave!) ? e.took! : c));
    // Nach neuen Karten oder einem Tausch aller drei ist die Mitte von davor nicht mehr sicher bekannt.
    else if (e.type !== 'pass' && e.type !== 'knock') break;
    if (done.has(e.seat)) continue;
    done.add(e.seat);
    const last = log.slice(0, i).some((x) => x.type === 'knock' || ('knock' in x && !!x.knock));
    out[e.seat] = { entry: e, middle, last, limit: 28 - 0.6 * n - 1.5 * Math.floor(i / n) };
  }
  return out;
}

/** Wie gut passt das Blatt `h` zu diesem letzten Zug? Wer etwas Besseres hätte tun können, hatte es wohl nicht. */
function fitting(h: readonly Card[], c: Clue, fire: boolean): number {
  const { entry: e, middle } = c;
  const rate = c.last ? points : outlook;
  const before = e.type === 'swap' ? h.map((x) => (sameCard(x, e.took!) ? e.gave! : x)) : h;
  const own = rate(h, fire);
  let best = Math.max(rate(before, fire), rate(middle, fire));
  for (let i = 0; i < 3; i++) for (const t of middle) best = Math.max(best, rate([i === 0 ? t : before[0]!, i === 1 ? t : before[1]!, i === 2 ? t : before[2]!], fire));
  const p = points(h, fire);
  // 31 und Feuer hätten das Spiel beendet; mit einem guten Blatt klopft man meist.
  if (p >= 31) return 1e-6;
  const knocked = e.type === 'knock' || ('knock' in e && !!e.knock);
  const nerve = c.last ? 1 : knocked ? 1 / (1 + Math.exp((c.limit - p) / 1.5)) : 1 / (1 + Math.exp((p - c.limit) / 1.5));
  return Math.exp((own - best) / 1.5) * nerve + 1e-6;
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
function sampleWorld(m: Match, seat: number, rng: Rng, hints?: { clues: (Clue | null)[]; tries: number }): Match {
  const r = m.round;
  const seen = new Set([...r.hands[seat]!, ...r.middle, ...r.discard, ...r.known.flatMap((k, i) => (i === seat ? [] : k))].map(cardId));
  const pool = shuffle(createDeck().filter((c) => !seen.has(cardId(c))), rng);
  const fill = (i: number) => {
    const known = r.known[i]!;
    const need = 3 - known.length;
    const clue = hints?.clues[i];
    if (!clue || !need) return [...known, ...pool.splice(0, need)];
    // Aus mehreren Versuchen einen ziehen, eher einen, der zum letzten Zug passt.
    let pick: Card[] = [];
    let sum = 0;
    for (let k = 0; k < hints!.tries; k++) {
      const start = Math.floor(rng() * pool.length);
      const cards = Array.from({ length: need }, (_, j) => pool[(start + j * (1 + (k % 7))) % pool.length]!);
      if (new Set(cards).size < need) continue;
      const w = fitting([...known, ...cards], clue, m.rules.fire);
      sum += w;
      if (rng() * sum < w) pick = cards;
    }
    if (!pick.length) pick = pool.slice(0, need);
    for (const c of pick) pool.splice(pool.indexOf(c), 1);
    return [...known, ...pick];
  };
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

/** `samples`: Probespiele je Zug, `top`: so viele Tausche kommen in die engere Wahl, `tries`: Versuche je fremdem Blatt, bis es zum letzten Zug passt (0: egal). */
export const SWIM_TUNING = { schwer: { samples: 80, top: 4, tries: 0 }, profi: { samples: 300, top: 6, tries: 16 } };

const MAX_LAPS = 8;

function strongMove(m: Match, seat: number, rng: Rng, tune: { samples: number; top: number; tries: number }): Action {
  const r = m.round;
  const others = aliveSeats(m).length - 1;
  // Wartet jeder nur auf den anderen, käme das Spiel nie zu Ende: Nach vielen Runden entscheidet die Klopfgrenze.
  if (r.log.length > MAX_LAPS * (others + 1)) return simpleMove(m, seat);
  let moves: Action[];
  if (r.phase === 'choose') moves = [{ type: 'keep', seat }, { type: 'other', seat }];
  else {
    const all = options(m, seat);
    const top = all.slice(0, tune.top);
    const pass = all.find((o) => o.a.type === 'pass')!;
    if (!top.includes(pass)) top.push(pass);
    // 31 und Feuer sofort nehmen; in der letzten Runde vor dem Aufdecken zählen nur die Punkte.
    if (points(top[0]!.hand, m.rules.fire) >= 31 || r.left === 1) return top[0]!.a;
    moves = r.knockedBy === null ? top.flatMap((o) => (points(o.hand) >= 14 ? [o.a, withKnock(o.a)] : [o.a])) : top.map((o) => o.a);
  }
  const sum = moves.map(() => 0);
  const hints = tune.tries ? { clues: clues(m, seat), tries: tune.tries } : undefined;
  for (let i = 0; i < tune.samples; i++) {
    const w = sampleWorld(m, seat, rng, hints);
    moves.forEach((a, k) => (sum[k]! += playOut(applyAction(w, a), seat, others)));
  }
  return moves[sum.indexOf(Math.max(...sum))]!;
}

export function botAction(m: Match, seat: number, level: Level, rng: Rng): Action {
  return level === 'schwer' || level === 'profi' ? strongMove(m, seat, rng, SWIM_TUNING[level]) : level === 'mittel' ? simpleMove(m, seat) : easyMove(m, seat, rng);
}
