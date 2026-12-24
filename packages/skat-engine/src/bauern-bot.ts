/**
 * Computergegner für Bauernskat. Beide Spieler sehen die offenen Karten des anderen, daher kommen die einfachen Stufen mit
 * Faustregeln aus: Stiche mit Augen billig gewinnen, sonst wenig abwerfen. Die starken rechnen in `bauern-pro.ts`.
 */
import { clone, shuffle } from '@doppelkopf/core';
import { type Card, cardId, eyes, isJack } from './cards.js';
import {
  type BauernAction,
  type BauernKind,
  type BauernSeat,
  type BauernState,
  cardsBeforeDeclaration,
  legalBauernDeclarations,
  legalBauernKontra,
  legalBauernPlays,
  applyBauernAction,
  openCards,
  otherBauernSeat,
} from './bauernskat.js';
import { BAUERN_TUNING, estimateBauernGame, estimateBauernKinds, proBauernPlay } from './bauern-pro.js';
import { isTrump, trickWinnerIndex } from './rules.js';

/** Wie gut eine Hand (die vor der Ansage sichtbaren Karten) zu einer Spielart passt. */
export function bauernStrength(cards: readonly Card[], kind: BauernKind): number {
  if (kind === 'null') return cards.reduce((s, c) => s + (['7', '8', '9'].includes(c.rank) ? 2 : c.rank === 'B' || c.rank === 'D' ? 0 : -2), 0);
  let s = 0;
  for (const c of cards) {
    if (isJack(c)) s += 3;
    else if (kind !== 'grand' && c.suit === kind) s += c.rank === 'A' || c.rank === '10' ? 2.5 : 1.5;
    else if (c.rank === 'A') s += kind === 'grand' ? 2 : 1;
    else if (c.rank === '10') s += kind === 'grand' ? 1 : 0.5;
  }
  // Grand braucht Buben, sonst ist er riskant.
  if (kind === 'grand' && cards.filter(isJack).length < 2) s -= 4;
  return s;
}

export function chooseBauernKind(state: BauernState, seat: BauernSeat): BauernKind {
  const seen = cardsBeforeDeclaration(state, seat);
  const kinds = legalBauernDeclarations(state);
  return kinds.reduce((best, k) => (bauernStrength(seen, k) > bauernStrength(seen, best) ? k : best), kinds[0]!);
}

const cheapest = (cards: readonly Card[], kind: BauernState['kind']) =>
  cards.slice().sort((a, b) => eyes(a) - eyes(b) || Number(isTrump(a, kind!)) - Number(isTrump(b, kind!)))[0]!;

export type BauernBotLevel = 'leicht' | 'mittel' | 'schwer' | 'profi';
export const BAUERN_BOT_LEVELS: readonly BauernBotLevel[] = ['leicht', 'mittel', 'schwer', 'profi'];

/**
 * Nächste Aktion des Computers. „leicht“ folgt nur Faustregeln; „mittel“ probiert jede erlaubte Karte
 * in mehreren möglichen Verteilungen der verdeckten Karten aus und spielt sie mit den Faustregeln zu Ende.
 * „schwer“ und „profi“ sagen nach erwarteten Punkten an und rechnen Spiele genau aus.
 */
export function bauernBotAction(state: BauernState, seat: BauernSeat, level: BauernBotLevel = 'mittel', rng: () => number = Math.random): BauernAction | null {
  if (level === 'schwer' || level === 'profi') return strongAction(state, seat, level, rng);
  if (level === 'mittel' && state.phase === 'playing' && state.turn === seat && !legalBauernKontra(state, seat).length) {
    const legal = legalBauernPlays(state);
    if (legal.length > 1) return { type: 'play', seat, card: cardId(bestBySimulation(state, seat, legal, 12, rng)) };
  }
  return heuristicAction(state, seat, true);
}

/** Passen, wenn die beste Ansage im Schnitt weniger bringt (beim einfachen Zählen bzw. nach Spielwert). */
const PASS_BELOW = { einfach: 0, spielwert: 0 };
/** Kontra und Re, wenn die eigene Seite im Schnitt mindestens so viele Punkte gewinnt. */
const KONTRA_FROM = { einfach: 0.3, spielwert: 3 };

function strongAction(state: BauernState, seat: BauernSeat, level: 'schwer' | 'profi', rng: () => number): BauernAction | null {
  const tune = BAUERN_TUNING[level];
  const { rules } = state.config;
  const [say] = legalBauernKontra(state, seat);
  if (say) {
    const value = estimateBauernGame(state, tune.bid, rng);
    if ((state.declarer === seat ? value : -value) >= KONTRA_FROM[rules.scoring]) return { type: 'kontra', seat, level: say };
  }
  if (state.turn !== seat) return null;
  if (state.phase === 'declare') {
    const best = estimateBauernKinds(state, seat, tune.bid, rng).reduce((a, b) => (b.value > a.value ? b : a));
    return rules.passen && best.value < PASS_BELOW[rules.scoring] ? { type: 'pass', seat } : { type: 'declare', seat, kind: best.kind };
  }
  return state.phase === 'playing' ? { type: 'play', seat, card: cardId(proBauernPlay(state, tune, rng)) } : null;
}

function heuristicAction(state: BauernState, seat: BauernSeat, allowKontra: boolean): BauernAction | null {
  // Kontra/Re nur mit klar starker Auslage.
  if (allowKontra && state.phase === 'playing' && state.kind !== 'ramsch' && state.kind !== 'null') {
    const k = legalBauernKontra(state, seat);
    if (k.length > 0) {
      const mine = openCards(state, seat).filter((c) => isTrump(c, state.kind!)).length;
      const theirs = openCards(state, otherBauernSeat(seat)).filter((c) => isTrump(c, state.kind!)).length;
      if (mine >= theirs + 3) return { type: 'kontra', seat, level: k[0]! };
    }
  }
  if (state.turn !== seat) return null;
  if (state.phase === 'declare') {
    const kind = chooseBauernKind(state, seat);
    if (state.config.rules.passen && state.passed.length === 0 && bauernStrength(cardsBeforeDeclaration(state, seat), kind) < 4) return { type: 'pass', seat };
    return { type: 'declare', seat, kind };
  }
  if (state.phase !== 'playing') return null;
  const legal = legalBauernPlays(state);
  if (legal.length === 1) return { type: 'play', seat, card: cardId(legal[0]!) };
  const kind = state.kind!;
  const trick = state.currentTrick!.plays.map((p) => p.card);
  const declarer = state.declarer === seat;
  const avoidTricks = kind === 'ramsch' || (kind === 'null' && declarer);
  let card: Card;
  if (trick.length === 1) {
    const winning = legal.filter((c) => trickWinnerIndex([trick[0]!, c], kind) === 1);
    const losing = legal.filter((c) => !winning.includes(c));
    if (avoidTricks) card = losing.length ? highest(losing) : cheapest(winning, kind);
    else if (kind === 'null') card = winning.length ? cheapest(winning, kind) : cheapest(losing, kind);
    else {
      const loot = eyes(trick[0]!);
      // Lohnt der Stich, mit der billigsten gewinnenden Karte nehmen; sonst schmieren oder klein abwerfen.
      const take = winning.filter((c) => !isJack(c) || loot >= 10).sort((a, b) => eyes(a) - eyes(b));
      if (take.length && (loot > 0 || eyes(take[0]!) >= 10)) card = take[0]!;
      else card = cheapest(losing.length ? losing : legal, kind);
    }
  } else {
    // Ausspielen: Alleinspieler zieht Trumpf, sonst kleine Fehlfarben; beim Null/Ramsch die niedrigste Karte.
    if (avoidTricks || kind === 'null') card = lowestRank(legal, kind);
    else {
      const trumps = legal.filter((c) => isTrump(c, kind));
      const theirTrumps = openCards(state, otherBauernSeat(seat)).filter((c) => isTrump(c, kind)).length;
      if (declarer && trumps.length && theirTrumps > 0) card = highest(trumps);
      else {
        const aces = legal.filter((c) => !isTrump(c, kind) && c.rank === 'A');
        card = aces.length ? aces[0]! : cheapest(legal, kind);
      }
    }
  }
  return { type: 'play', seat, card: cardId(card) };
}

/** Verdeckte Karten zufällig neu verteilen (aus Sicht von `seat` unbekannt). */
function sampleHidden(state: BauernState, rng: () => number): BauernState {
  const s = clone(state);
  const known = new Set<string>();
  for (const t of s.tricks) for (const p of t.plays) known.add(cardId(p.card));
  for (const p of s.currentTrick?.plays ?? []) known.add(cardId(p.card));
  for (const st of s.stacks.flat()) {
    if (st.top) known.add(cardId(st.top));
    if (st.bottom && st.bottomOpen) known.add(cardId(st.bottom));
  }
  const unknown = shuffle([...s.initialDeal.hidden.flat(), ...s.initialDeal.open.flat()].filter((c) => !known.has(cardId(c))), rng);
  for (const st of s.stacks.flat()) if (st.bottom && !st.bottomOpen) st.bottom = unknown.pop()!;
  s.actions = [];
  return s;
}

function outcome(s: BauernState, seat: BauernSeat): number {
  const r = s.result!;
  if (s.kind === 'ramsch') return -r.eyes[seat];
  const won = r.won === (s.declarer === seat);
  return s.kind === 'null' ? (won ? 100 : 0) : r.eyes[seat] + (won ? 60 : 0);
}

function bestBySimulation(state: BauernState, seat: BauernSeat, legal: readonly Card[], samples: number, rng: () => number): Card {
  const totals = legal.map(() => 0);
  for (let n = 0; n < samples; n++) {
    const world = sampleHidden(state, rng);
    legal.forEach((card, i) => {
      let s = applyBauernAction(world, { type: 'play', seat, card: cardId(card) });
      while (s.phase === 'playing') s = applyBauernAction(s, heuristicAction(s, s.turn!, false)!);
      totals[i]! += outcome(s, seat);
    });
  }
  return legal[totals.reduce((best, t, i) => (t > totals[best]! + 1e-9 ? i : best), 0)]!;
}

const ORDER = ['7', '8', '9', 'D', 'K', '10', 'A', 'B'];
const highest = (cards: readonly Card[]) => cards.slice().sort((a, b) => eyes(b) - eyes(a) || ORDER.indexOf(b.rank) - ORDER.indexOf(a.rank))[0]!;
const lowestRank = (cards: readonly Card[], kind: BauernState['kind']) =>
  cards.slice().sort((a, b) => (kind === 'null' ? NULL_ORDER.indexOf(a.rank) - NULL_ORDER.indexOf(b.rank) : eyes(a) - eyes(b)))[0]!;
const NULL_ORDER = ['7', '8', '9', '10', 'B', 'D', 'K', 'A'];

