/**
 * Stufe „Gott“ beim normalen Skat: schummelt, denn sie kennt alle Hände und den Skat.
 * - Reizen, Drücken, Ansage: Für die aussichtsreichsten Pläne wird genau gelöst, ob sie gegen die echten Blätter
 *   gewinnen. Ein Null, der so hält, hält auch offen.
 * - Kartenspiel: die genaue Lösung mit den echten Karten. Die anderen kennen die Karten aber nicht; was offen
 *   gleich gut (oder verloren) ist, entscheidet deshalb die Rechnung von `profi`.
 */
import { type Card, cardId, eyes, sameCard } from './cards.js';
import { checkDeclaration, legalKontra, legalPlays } from './game.js';
import { BASE_VALUE, matadors, nullValue } from './rules.js';
import { SOLO_KINDS, type SoloKind, type Stakes, expectedPoints, outcome, winChance } from './skat-eval.js';
import { type World, bidAtStake, posOf, proScores, scoreWorlds, soloChance, stakesOf, targetEyes } from './skat-pro.js';
import { Solver, cardKey, kindTables } from './skat-solver.js';
import type { Declaration, GameAction, GameState, Seat } from './types.js';

export const GOD = {
  /** Höchstens so viele Suchknoten je Frage an den Löser. */
  cap: 400_000,
  /** So viele Drückungen je Spielart werden genau gelöst. */
  discards: 8,
  /** Offen gewonnen: So oft klappt es auch am Tisch. */
  sure: 0.97,
  /** Offen verloren: Die Gegner sehen die Karten nicht, deshalb bleibt dieser Anteil der geschätzten Chance. */
  bluff: 0.4,
  /** Gewicht der offenen Rechnung gegenüber der von `profi`. */
  open: 3,
  /** Kontra nur, wenn das Spiel auch ohne Kenntnis der Karten höchstens so oft zu gewinnen wäre. */
  kontra: 0.6,
};

interface GodPlan {
  declaration: Declaration;
  discard: Card[];
  ev: number;
}

const solvers = new Map<SoloKind, Solver>();
const solverOf = (kind: SoloKind) => {
  let s = solvers.get(kind);
  if (!s) solvers.set(kind, (s = new Solver(kind)));
  return s;
};

/** Gelöste Fragen dieses Gebens: Beim Reizen kommen dieselben bei jedem Reizwert wieder. */
let solved = { deal: '', answers: new Map<string, boolean>() };
const ids = (cs: readonly Card[]) => cs.map(cardId).join();

/** Gewinnt `seat` dieses Spiel mit den Karten `kept` gegen die echten Blätter, wenn `skat` für ihn zählt? */
function wins(state: GameState, seat: Seat, kind: SoloKind, kept: readonly Card[], skat: readonly Card[], need: number): boolean {
  const deal = `${state.config.dealer}/${state.initialHands.map(ids).join('|')}`;
  if (solved.deal !== deal) solved = { deal, answers: new Map() };
  const key = `${seat}/${kind}/${need}/${ids(kept)}`;
  const known = solved.answers.get(key);
  if (known !== undefined) return known;
  const t = kindTables(kind);
  const S = solverOf(kind);
  S.load(state.hands.map((h, s) => (s === seat ? kept : h).map((c) => t.codeOf[cardKey(c)]!)), [seat]);
  const target = kind === 'null' ? 0 : need - skat.reduce((n, c) => n + eyes(c), 0);
  const won = S.atLeast(target, (state.config.dealer + 1) % 3, [], GOD.cap) === true;
  solved.answers.set(key, won);
  return won;
}

/** Erwartete Punkte und Ansage für eine Spielart mit diesen zehn Karten. */
function judge(state: GameState, seat: Seat, kind: SoloKind, kept: readonly Card[], skat: readonly Card[], hand: boolean, s: Stakes): { declaration: Declaration; ev: number } {
  const plain: Declaration = { kind, hand, schneider: false, schwarz: false, ouvert: false };
  const plus = s.scoring === 'einfach' ? 0 : 50;
  const minus = s.scoring === 'einfach' ? 0 : 90;
  const pay = (p: number, value: number) => p * (value * s.bockFactor + plus) - (1 - p) * (2 * value * s.bockFactor + minus);
  if (kind === 'null') {
    if (wins(state, seat, kind, kept, skat, 0)) return { declaration: { ...plain, ouvert: true }, ev: nullValue({ hand, ouvert: true }) < s.bid ? -999 : pay(GOD.sure, nullValue({ hand, ouvert: true })) };
  } else {
    const levels = Math.abs(matadors([...kept, ...skat], kind)) + 1 + Number(hand);
    const base = BASE_VALUE[kind];
    // Reicht das einfache Spiel nicht für den Reizwert, muss es Schneider werden.
    const simple = base * levels >= s.bid;
    if (wins(state, seat, kind, kept, skat, simple ? 61 : 90)) {
      const schneider = base * (levels + 1) >= s.bid && (!simple || wins(state, seat, kind, kept, skat, 90));
      if (simple || schneider) return { declaration: plain, ev: pay(GOD.sure, base * (levels + Number(schneider))) };
    }
  }
  const p = outcome(kind, kept, skat, posOf(state, seat));
  const win = winChance(p);
  const spitzen = kind === 'null' ? 0 : Math.abs(matadors([...kept, ...skat], kind));
  const lost = expectedPoints(kind, [1, 0, 0, 0].map((_, i) => (i < 2 ? p[i]! / Math.max(1e-6, p[0] + p[1]) : 0)) as typeof p, spitzen, hand, s);
  const est = expectedPoints(kind, p, spitzen, hand, s);
  // Nur ein Teil der geschätzten Gewinnchance bleibt, der Rest zählt als verloren.
  return { declaration: plain, ev: win > 0 ? GOD.bluff * est + (1 - GOD.bluff) * lost : lost };
}

/** Bester Plan mit aufgenommenem Skat (`hand12`) beim Reizwert `s.bid`. */
function planWithSkat(state: GameState, seat: Seat, hand12: readonly Card[], s: Stakes): GodPlan {
  const pos = posOf(state, seat);
  let best: GodPlan | null = null;
  for (const kind of SOLO_KINDS) {
    const spitzen = kind === 'null' ? 0 : Math.abs(matadors(hand12, kind));
    const options: { discard: Card[]; kept: Card[]; ev: number }[] = [];
    for (let i = 0; i < 12; i++) {
      for (let j = i + 1; j < 12; j++) {
        const discard = [hand12[i]!, hand12[j]!];
        const kept = hand12.filter((_, k) => k !== i && k !== j);
        options.push({ discard, kept, ev: expectedPoints(kind, outcome(kind, kept, discard, pos), spitzen, false, s) });
      }
    }
    options.sort((a, b) => b.ev - a.ev);
    for (const o of options.slice(0, GOD.discards)) {
      const r = judge(state, seat, kind, o.kept, o.discard, false, s);
      if (!best || r.ev > best.ev) best = { ...r, discard: o.discard };
      // Offen gewonnen: weitere Drückungen dieser Spielart bringen kaum mehr.
      if (r.ev > 0) break;
    }
  }
  return best!;
}

/** Bestes Handspiel beim Reizwert `s.bid`. */
function planByHand(state: GameState, seat: Seat, s: Stakes): GodPlan {
  const kept = state.hands[seat]!;
  return SOLO_KINDS.map((kind) => ({ ...judge(state, seat, kind, kept, state.skat, true, s), discard: [] })).reduce((a, b) => (b.ev > a.ev ? b : a));
}

/** Erwartete Punkte des besten Spiels, wenn man es beim Reizwert `bid` bekommt. */
function bestValue(state: GameState, seat: Seat, bid: number): number {
  const s: Stakes = { ...stakesOf(state), bid };
  return Math.max(planWithSkat(state, seat, [...state.hands[seat]!, ...state.skat], s).ev, planByHand(state, seat, s).ev);
}

function setup(state: GameState, seat: Seat): GameAction | null {
  const hand = state.hands[seat]!;
  const s: Stakes = { ...stakesOf(state), bid: state.bid };
  switch (state.phase) {
    case 'bidding': {
      const value = bidAtStake(state);
      if (value === undefined || bestValue(state, seat, value) <= 0) return { type: 'pass', seat };
      return state.bidding.awaitingAnswer ? { type: 'hold', seat } : { type: 'bid', seat, value };
    }
    case 'skat': {
      const own = planByHand(state, seat, s);
      if (own.ev > planWithSkat(state, seat, [...hand, ...state.skat], s).ev) return { type: 'declare', seat, declaration: own.declaration };
      return { type: 'pickup', seat };
    }
    case 'discard':
      return { type: 'discard', seat, cards: planWithSkat(state, seat, hand, s).discard.map(cardId) };
    case 'declare': {
      const options = SOLO_KINDS.map((kind) => judge(state, seat, kind, hand, state.discarded, false, s)).filter((o) => checkDeclaration(state, seat, o.declaration) === null);
      return { type: 'declare', seat, declaration: options.reduce((a, b) => (b.ev > a.ev ? b : a)).declaration };
    }
    default:
      return null;
  }
}

/** Die echten Karten als Verteilung für den Löser. */
function realWorld(state: GameState): World {
  const t = kindTables(state.kind!);
  const codes = (cs: readonly Card[]) => cs.map((c) => t.codeOf[cardKey(c)]!);
  return { hands: state.hands.map(codes), skat: codes(state.discarded) };
}

function card(state: GameState, seat: Seat, rng: () => number): Card {
  const open = scoreWorlds(state, seat, [realWorld(state)], targetEyes(state, seat, true), 4 * GOD.cap, GOD.cap);
  const closed = proScores(state, seat, rng);
  const sc = open.map((o) => ({ card: o.card, score: GOD.open * o.score + closed.find((c) => sameCard(c.card, o.card))!.score }));
  return sc.reduce((a, b) => (b.score > a.score + 1e-9 || (Math.abs(b.score - a.score) <= 1e-9 && eyes(b.card) < eyes(a.card)) ? b : a)).card;
}

/** Kontra, wenn das Spiel mit offenen Karten verloren ist; Re, wenn es gewonnen ist. */
function kontra(state: GameState, seat: Seat, rng: () => number): boolean {
  const kind = state.kind as SoloKind;
  const solo = state.soloist!;
  const t = kindTables(kind);
  const w = realWorld(state);
  const S = solverOf(kind);
  S.load(w.hands, [solo]);
  const have = state.tricks.filter((x) => x.winner === solo).reduce((n, x) => n + x.eyes, 0) + w.skat.reduce((n, c) => n + t.eyeOf[c]!, 0);
  const won = S.atLeast(kind === 'null' ? 0 : targetEyes(state, seat, true) - have, state.turn!, state.currentTrick!.plays.map((p) => t.codeOf[cardKey(p.card)]!), GOD.cap);
  return seat === solo ? won === true : won === false && soloChance(state, seat, rng) < GOD.kontra;
}

/** Nächste Aktion im normalen Skat. Null, wenn nichts zu tun ist oder bei Ramsch. */
export function godAction(state: GameState, seat: Seat, rng: () => number): GameAction | null {
  if (state.kind === 'ramsch') return null;
  if (state.phase !== 'playing') return state.turn === seat ? setup(state, seat) : null;
  const k = legalKontra(state, seat);
  if (k.length > 0 && kontra(state, seat, rng)) return { type: 'kontra', seat, level: k[0]! };
  if (state.turn !== seat) return null;
  const legal = legalPlays(state);
  return { type: 'play', seat, card: cardId(legal.length === 1 ? legal[0]! : card(state, seat, rng)) };
}
