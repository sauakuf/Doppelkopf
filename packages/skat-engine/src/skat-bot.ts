/**
 * Computergegner für Skat. Die Stärken:
 * - `leicht`: Faustregeln zum Reizen, Drücken und Ausspielen.
 * - `geuebt`: wie mittel, aber mit nur einer Stichprobe je Karte. In Doppelspielen holt es etwa 3 Punkte je
 *   Spiel mehr als leicht, mittel wiederum etwa 4 mehr als geuebt (mittel gegen leicht: etwa 10).
 * - `mittel` / `schwer`: wie leicht beim Reizen und Drücken, beim Kartenspiel aber mit Stichproben
 *   („Perfect Information Monte Carlo“, wie `pimc.ts` bei Doppelkopf): Die unbekannten Karten werden
 *   mehrfach passend zum Tischwissen verteilt (wer eine Farbe nicht bedient hat, hat sie nicht), jede
 *   erlaubte Karte wird mit offenen Karten schnell zu Ende gespielt, gewählt wird der beste Durchschnitt.
 *   Mittel nimmt 16 Stichproben, schwer 48. Fremde Karten werden nie angeschaut.
 * - `schwer` zusätzlich: Ab sieben Stichen vor Schluss wird jede Stichprobe mit offenen Karten genau gelöst
 *   (`skat-dd.ts`), und Drücken und Ansage werden mit Probespielen über viele mögliche Gegnerblätter gewählt.
 *   Er reizt nach der gelernten Gewinnchance wie `profi`. In Doppelspielen (gleiche Karten, Plätze getauscht)
 *   holt schwer so etwa 10 Punkte je Spiel mehr als Mittel, vorher etwa 3; profi liegt noch etwa 9 darüber.
 * - Zu fünft (`SAMPLES_FIVE`, `skat-five.ts`): geuebt nimmt vier Stichproben, schwer reizt, drückt und sagt an nach der
 *   gelernten Gewinnchance, aber vorsichtiger als `profi`. Abstände der Stufen stehen im README.
 * - `profi`: eigenes Reizen, Drücken, Ansagen und Kartenspiel, siehe `skat-pro.ts`.
 * - `gott`: schummelt und kennt alle Karten, siehe `skat-god.ts`; im Ramsch und zu fünft `openScores`.
 * `random` steht nicht mehr zur Wahl, spielt aber in alten Spielständen weiter (und in Tests).
 */
import { pick, shuffle } from '@doppelkopf/core';
import { type Card, type Suit, SUITS, SUITS6, cardId, createDeck, eyes, isJack, sameCard } from './cards.js';
import { NORMAL_FORMAT, type SkatFormat, formatOf } from './format.js';
import { calledAce, callableSuits, knownPartner, partnerOf, partnerRule, legalCalls, winAtOf } from './partner.js';
import { canSchieben, legalBids, legalDeclarations, legalKontra, legalPlays } from './game.js';
import { BASE_VALUE, isTrump, legalCards, matadors, minBidOf, nullValue, playSuit, trickWinnerIndex } from './rules.js';
import type { Declaration, GameAction, GameKind, GameState, Seat } from './types.js';
import { allPlays, allTricks, seatsOf } from './types.js';
import { proAction, proSetup } from './skat-pro.js';
import { carefulPass, fiveAction, fiveSetup } from './skat-five.js';
import { godAction } from './skat-god.js';
import { ddAtLeast } from './skat-dd.js';

export type SkatBotLevel = 'random' | 'leicht' | 'geuebt' | 'mittel' | 'schwer' | 'profi' | 'gott';
/** Stufen zur Auswahl. `random` gibt es nur noch in alten Spielständen. */
export const SKAT_BOT_LEVELS: readonly SkatBotLevel[] = ['leicht', 'geuebt', 'mittel', 'schwer', 'profi', 'gott'];

const SAMPLES: Record<SkatBotLevel, number> = { random: 0, leicht: 0, geuebt: 1, mittel: 16, schwer: 48, profi: 48, gott: 48 };
/** Zu fünft abweichend, damit die Stufen gleichmäßiger auseinanderliegen: Mit einer Stichprobe spielt `geuebt` dort nur wie `leicht`. */
const SAMPLES_FIVE: Partial<Record<SkatBotLevel, number>> = { geuebt: 4, schwer: 16 };
/** Stellschrauben des starken Computers (gemessen mit Doppelspielen gegen Mittel). */
export const TUNING = {
  /** Zusätzliche Kosten eines verlorenen Spiels in den Probespielen (die Gegner bekommen ja Punkte). */
  lossPenalty: 40,
  /** Stichproben je Plan beim Drücken und bei der Ansage. */
  planSamples: 40,
  /** Drücken und Ansage per Probespiele (sonst Faustregel). */
  simPlan: true,
};
/** Stichproben, wenn jede genau gelöst wird (stark). */
const EXACT_SAMPLES = 32;
const EXACT_BUDGET = 500_000;
/** Ab so wenigen Stichen wird genau gelöst, vorher reichen die schnellen Probespiele. */
const EXACT_FROM = 7;

// ---------------------------------------------------------------------------
// Handbewertung
// ---------------------------------------------------------------------------

const NULL_POS: Record<Card['rank'], number> = { '7': 0, '8': 1, '9': 2, '10': 3, B: 4, D: 5, K: 6, A: 7 };

/**
 * Gefährliche Karten im Null: In jeder Farbe ist eine Karte sicher, wenn genug eigene kleinere Karten
 * darunter liegen (Lücken höchstens so groß wie die Zahl der kleineren eigenen Karten).
 */
export function nullRisks(hand: readonly Card[], f: SkatFormat = NORMAL_FORMAT): Card[] {
  const risky: Card[] = [];
  for (const suit of f.suits) {
    const cs = hand.filter((c) => c.suit === suit).sort((a, b) => NULL_POS[a.rank] - NULL_POS[b.rank]);
    cs.forEach((c, i) => {
      if (NULL_POS[c.rank] > 2 * i) risky.push(c);
    });
  }
  return risky;
}

/** Grobe Stärke eines Farbspiels oder Grands mit dieser Hand (ungefähr: erwartete Stiche des Alleinspielers). */
export function gameStrength(hand: readonly Card[], kind: Suit | 'grand', f: SkatFormat = NORMAL_FORMAT): number {
  const jacks = hand.filter(isJack);
  const jackScore = jacks.reduce((n, j) => n + [1.7, 1.6, 1.4, 1.2, 1, 0.9][SUITS6.indexOf(j.suit)]!, 0);
  let score = jackScore;
  if (kind !== 'grand') {
    const trumps = hand.filter((c) => !isJack(c) && c.suit === kind);
    score += trumps.length * 0.75 + (trumps.some((c) => c.rank === 'A') ? 0.6 : 0) + (trumps.some((c) => c.rank === '10') ? 0.4 : 0);
  }
  for (const suit of f.suits) {
    if (suit === kind) continue;
    const side = hand.filter((c) => !isJack(c) && c.suit === suit);
    const ace = side.some((c) => c.rank === 'A');
    const ten = side.some((c) => c.rank === '10');
    if (ace) score += kind === 'grand' ? 1.1 : 1;
    if (ace && ten) score += kind === 'grand' ? 0.9 : 0.7;
    if (kind === 'grand' && side.length >= 4 && ace) score += 0.6;
    // Blanke Farben sind beim Farbspiel gut zum Stechen.
    if (kind !== 'grand' && side.length === 0) score += 0.5;
  }
  return score;
}

/** Ab dieser Stärke gilt das Spiel als gewinnbar (mit Skat, ohne Skat eine Stufe vorsichtiger). */
const PLAYABLE: Record<'suit' | 'grand', number> = { suit: 6.2, grand: 5.6 };
/** Schwellen je Format (Skat zu fünft per Probespiele abgestimmt). */
export const PLAYABLE_FIVE: Record<'fuenf-geber-setzt-aus' | 'fuenf-alle-spielen', Record<'suit' | 'grand', number>> = {
  'fuenf-geber-setzt-aus': { suit: 6.8, grand: 6.2 },
  'fuenf-alle-spielen': { suit: 6.5, grand: 7.0 },
};
/** Schwellen, wenn ein Partner gerufen werden darf (Probespiele: scripts/skat-fuenf-sim.ts). */
export const PLAYABLE_PARTNER: Record<'suit' | 'grand', number> = { suit: 6.0, grand: 7.0 };
const playableOf = (f: SkatFormat, partner = false) => (partner ? PLAYABLE_PARTNER : f.variant === 'normal' ? PLAYABLE : PLAYABLE_FIVE[f.variant]);

export interface GameOption {
  declaration: Declaration;
  /** Spielwert bei Gewinn ohne Schneider (mit den Spitzen dieser Hand). */
  value: number;
  strength: number;
}

/** Spielbare Spiele mit dieser Hand (10 oder 12 Karten), bestes zuerst. */
export function playableGames(hand: readonly Card[], hand10: boolean, f: SkatFormat = NORMAL_FORMAT, partner = false): GameOption[] {
  const out: GameOption[] = [];
  const handBonus = hand10 ? 1 : 0;
  // Hand spielt man immer allein.
  const p = playableOf(f, partner && !hand10);
  for (const kind of [...f.suits, 'grand'] as const) {
    const strength = gameStrength(hand, kind, f);
    const need = (kind === 'grand' ? p.grand : p.suit) + (hand10 ? 0.6 : 0);
    if (strength < need) continue;
    const m = matadors(hand, kind, f.suits);
    // Ohne-Spitzen nur zählen, wenn sie klein sind: Ein Bube im Skat würde sie zerstören.
    const spitzen = m > 0 ? m : Math.min(-m, 2);
    out.push({ declaration: { kind, hand: hand10, schneider: false, schwarz: false, ouvert: false }, value: BASE_VALUE[kind] * (spitzen + 1 + handBonus), strength });
  }
  const risks = nullRisks(hand, f).length;
  if (risks === 0 || (!hand10 && hand.length === f.handSize && risks === 1)) {
    const d = { kind: 'null' as const, hand: hand10, schneider: false, schwarz: false, ouvert: false };
    out.push({ declaration: d, value: nullValue(d), strength: 10 - risks });
  }
  return out.sort((a, b) => b.value - a.value);
}

/** Höchster Reizwert, bis zu dem der Bot mitgeht (0 = passen). */
export function maxBid(hand: readonly Card[], f: SkatFormat = NORMAL_FORMAT, partner = false): number {
  const games = [...playableGames(hand, false, f, partner), ...playableGames(hand, true, f)];
  return games.reduce((m, g) => Math.max(m, g.value), 0);
}

// ---------------------------------------------------------------------------
// Drücken und Ansage
// ---------------------------------------------------------------------------

/** Zwei Karten drücken, passend zum gewählten Spiel. */
export function chooseDiscard(hand: readonly Card[], kind: GameKind, f: SkatFormat = NORMAL_FORMAT): Card[] {
  return discardOrder(hand, kind, f).slice(0, f.skatSize);
}

/** Karten nach Eignung zum Drücken, beste zuerst. */
function discardOrder(hand: readonly Card[], kind: GameKind, f: SkatFormat = NORMAL_FORMAT): Card[] {
  if (kind === 'null') {
    const risks = nullRisks(hand, f).sort((a, b) => NULL_POS[b.rank] - NULL_POS[a.rank]);
    const rest = hand.filter((c) => !risks.some((r) => sameCard(r, c))).sort((a, b) => NULL_POS[b.rank] - NULL_POS[a.rank]);
    return [...risks, ...rest];
  }
  const side = hand.filter((c) => !isTrump(c, kind));
  const bySuit = (s: Suit) => side.filter((c) => c.suit === s);
  // Kosten einer Karte im Skat: niedrig ist gut. Blanke Zehnen und Könige zuerst (Augen sichern),
  // dann Karten aus kurzen Farben (Farbe frei machen), Asse zuletzt.
  const cost = (c: Card) => {
    const suitCards = bySuit(c.suit);
    const hasAce = suitCards.some((x) => x.rank === 'A');
    if (c.rank === 'A') return 100;
    if (c.rank === '10' && !hasAce) return suitCards.length <= 2 ? 0 : 5;
    if (c.rank === '10') return 60;
    return 10 + suitCards.length * 3 + (hasAce ? 20 : 0) - eyes(c) * 0.5;
  };
  return (side.length >= f.skatSize ? side : hand.slice()).slice().sort((a, b) => cost(a) - cost(b));
}

/** Bestes Spiel für 12 Karten, das den Reizwert erreicht (sonst das wertvollste, auch wenn überreizt). */
export function chooseDeclaration(state: GameState, hand12: readonly Card[], discard: readonly Card[]): Declaration {
  const kept = hand12.filter((c) => !discard.some((d) => sameCard(c, d)));
  const f = formatOf(state);
  const p = playableOf(f, partnerRule(state.config) && state.pickedUp);
  const options = legalDeclarations(state);
  const scored = options
    .filter((d) => !d.schneider && !d.ouvert && !d.ruf)
    .map((d) => {
      if (d.kind === 'null') return { d, value: nullValue(d), ok: nullRisks(kept, f).length === 0 };
      const m = matadors(hand12, d.kind, f.suits);
      return { d, value: BASE_VALUE[d.kind] * (Math.abs(m) + 1 + Number(d.hand)), ok: gameStrength(kept, d.kind, f) >= (d.kind === 'grand' ? p.grand : p.suit) - 0.8 };
    });
  const reach = scored.filter((x) => x.value >= state.bid);
  const pool = reach.filter((x) => x.ok).length ? reach.filter((x) => x.ok) : reach.length ? reach : scored;
  // Unter den spielbaren das stärkste (nicht unbedingt das teuerste).
  pool.sort((a, b) => Number(b.ok) - Number(a.ok) || strengthOf(kept, b.d, f) - strengthOf(kept, a.d, f) || b.value - a.value);
  const d = pool[0]!.d;
  const ruf = chooseCall(state, kept, d);
  return ruf ? { ...d, ruf } : d;
}

/**
 * Welches Ass rufen? Das der längsten eigenen Nebenfarbe, am liebsten mit eigener Zehn. Der Computer ruft immer,
 * wenn er darf: In Probespielen brachte Alleinspielen auch mit starkem Blatt weniger.
 */
function chooseCall(state: GameState, kept: readonly Card[], d: Declaration): Suit | null {
  const score = (suit: Suit) => {
    const side = kept.filter((c) => c.suit === suit && !isJack(c));
    return side.length + (side.some((c) => c.rank === '10') ? 3 : 0);
  };
  const suits = legalCalls(state, state.turn!, d);
  return suits.length ? suits.reduce((a, b) => (score(b) > score(a) ? b : a)) : null;
}

const strengthOf = (hand: readonly Card[], d: Declaration, f: SkatFormat) => (d.kind === 'null' ? 8 - nullRisks(hand, f).length : gameStrength(hand, d.kind, f));

/** Welches Spiel passt am besten zu 12 Karten, und was wird dafür gedrückt? */
function planAfterPickup(state: GameState, seat: Seat): { discard: Card[]; declaration: Declaration } {
  const hand = state.hands[seat]!;
  const f = formatOf(state);
  let best: { discard: Card[]; declaration: Declaration; score: number } | null = null;
  for (const kind of [...f.suits, 'grand', 'null'] as const) {
    const discard = chooseDiscard(hand, kind, f);
    const kept = hand.filter((c) => !discard.some((d) => sameCard(c, d)));
    const value = kind === 'null' ? 23 : BASE_VALUE[kind] * (Math.abs(matadors(hand, kind, f.suits)) + 1);
    if (value < state.bid) continue;
    const s = kind === 'null' ? (nullRisks(kept, f).length === 0 ? 7 : 0) : gameStrength(kept, kind, f) + discard.reduce((n, c) => n + eyes(c) / 20, 0);
    if (!best || s > best.score) best = { discard, declaration: { kind, hand: false, schneider: false, schwarz: false, ouvert: false }, score: s };
  }
  if (!best) {
    // Überreizt: Die Ansage folgt erst nach dem Drücken (chooseDeclaration in der Ansage-Phase).
    const discard = chooseDiscard(hand, 'grand', f);
    return { discard, declaration: { kind: 'grand', hand: false, schneider: false, schwarz: false, ouvert: false } };
  }
  return best;
}

// ---------------------------------------------------------------------------
// Kartenspiel: Faustregeln (auch Politik in den Probespielen)
// ---------------------------------------------------------------------------

interface World {
  /** Aktive Spieler. */
  n: number;
  f: SkatFormat;
  /** Augen zum Gewinnen. */
  winAt: number;
  kind: GameKind;
  soloist: Seat | null;
  /** Partner des Alleinspielers (null: keiner, oder dem Spieler noch nicht bekannt). */
  partner?: Seat | null;
  hands: Card[][];
  trick: { seat: Seat; card: Card }[];
  leader: Seat;
  eyes: number[];
  tricks: number[];
  tricksLeft: number;
  /** Haben die Gegner noch Trumpf? Nur gesetzt, wenn ihre Karten unbekannt sind (Faustregel ohne Stichproben). */
  oppTrumps?: boolean;
}

const soloSide = (w: Pick<World, 'soloist' | 'partner'>, s: Seat) => s === w.soloist || (w.partner != null && s === w.partner);
const sameSide = (w: Pick<World, 'soloist' | 'partner' | 'kind'>, a: Seat, b: Seat) =>
  a === b || (w.kind !== 'ramsch' && w.soloist !== null && soloSide(w, a) === soloSide(w, b));
/** Augen der Alleinspieler-Partei. */
const soloSideEyes = (w: World) => w.eyes[w.soloist!]! + (w.partner != null ? w.eyes[w.partner]! : 0);

/** Karte nach Faustregeln für den Spieler am Zug in einer Welt mit bekannten Karten. */
function heuristicCard(w: World, seat: Seat, legal: readonly Card[]): Card {
  const kind = w.kind;
  const plays = w.trick;
  const lowest = (cs: readonly Card[]) => cs.slice().sort((a, b) => power(a, kind) - power(b, kind))[0]!;
  const highest = (cs: readonly Card[]) => cs.slice().sort((a, b) => power(b, kind) - power(a, kind))[0]!;
  const cheap = (cs: readonly Card[]) => cs.slice().sort((a, b) => eyes(a) - eyes(b) || power(a, kind) - power(b, kind))[0]!;
  const rich = (cs: readonly Card[]) => cs.slice().sort((a, b) => eyes(b) - eyes(a) || power(a, kind) - power(b, kind))[0]!;

  if (kind === 'ramsch' || (kind === 'null' && seat === w.soloist)) {
    // Stiche vermeiden: die höchste Karte, die nicht sticht, sonst die niedrigste.
    if (plays.length === 0) return lowest(legal);
    const losing = legal.filter((c) => trickWinnerIndex([...plays.map((p) => p.card), c], kind) !== plays.length);
    if (losing.length) return kind === 'ramsch' ? rich(losing) : highest(losing);
    return lowest(legal);
  }
  if (kind === 'null') {
    // Gegenspieler: den Alleinspieler zum Stechen zwingen; kleine Karten ausspielen.
    return plays.length === 0 ? lowest(legal) : highest(legal);
  }

  if (plays.length === 0) {
    const trumps = legal.filter((c) => isTrump(c, kind));
    if (seat === w.soloist && trumps.length > 0) {
      // Alleinspieler zieht Trumpf, solange die Gegner noch welche haben.
      const oppTrumps = w.oppTrumps ?? w.hands.some((h, s) => !sameSide(w, seat, s) && h.some((c) => isTrump(c, kind)));
      if (oppTrumps) return highest(trumps);
    }
    const aces = legal.filter((c) => !isTrump(c, kind) && c.rank === 'A');
    if (aces.length) return aces[0]!;
    const side = legal.filter((c) => !isTrump(c, kind));
    return cheap(side.length ? side : legal);
  }
  const cards = plays.map((p) => p.card);
  const winSeat = plays[trickWinnerIndex(cards, kind)]!.seat;
  const partnerWins = sameSide(w, seat, winSeat);
  const last = plays.length === w.n - 1;
  if (partnerWins && (last || seat !== w.soloist)) return rich(legal);
  const winners = legal.filter((c) => trickWinnerIndex([...cards, c], kind) === cards.length);
  if (winners.length && (last || eyes(cards[0]!) + eyes(cards[1] ?? cards[0]!) >= 10 || isTrump(cards[0]!, kind))) {
    return lowest(winners);
  }
  return cheap(legal);
}

/** Rangwert einer Karte im Spiel (höher = stärker), Trümpfe über allem. */
function power(c: Card, kind: GameKind): number {
  if (kind === 'null') return NULL_POS[c.rank];
  if (isJack(c)) return 100 - SUITS6.indexOf(c.suit);
  const plain = ['7', '8', '9', 'D', 'K', '10', 'A'].indexOf(c.rank);
  return isTrump(c, kind) ? 50 + plain : plain;
}

function playCard(w: World, seat: Seat, card: Card): Seat {
  const hand = w.hands[seat]!;
  hand.splice(hand.findIndex((c) => sameCard(c, card)), 1);
  w.trick.push({ seat, card });
  if (w.trick.length < w.n) return (seat + 1) % w.n;
  const winner = w.trick[trickWinnerIndex(w.trick.map((p) => p.card), w.kind)]!.seat;
  w.eyes[winner]! += w.trick.reduce((n, p) => n + eyes(p.card), 0);
  w.tricks[winner]!++;
  w.trick = [];
  w.leader = winner;
  w.tricksLeft--;
  return winner;
}

/** Spielt eine Welt mit offenen Karten nach Faustregeln zu Ende, mit `stray` ab und zu eine beliebige Karte. */
function rollout(w: World, turn: Seat, stray?: () => boolean, rng?: () => number): void {
  let t = turn;
  while (w.tricksLeft > 0) {
    if (w.kind === 'null' && w.soloist !== null && w.tricks[w.soloist]! > 0) return;
    const legal = legalCards(w.hands[t]!, w.trick.map((p) => p.card), w.kind);
    t = playCard(w, t, stray?.() ? pick(legal, rng!) : heuristicCard(w, t, legal));
  }
}

/** Wert eines Ausgangs aus Sicht von `seat` (höher = besser). */
function evaluate(w: World, seat: Seat, skatEyes: number): number {
  if (w.kind === 'ramsch') return -w.eyes[seat]! - (w.tricks[seat] === 0 ? -15 : 0);
  const solo = w.soloist!;
  const mine = soloSide(w, seat);
  if (w.kind === 'null') return (w.tricks[solo] === 0) === mine ? 100 : 0;
  const soloEyes = soloSideEyes(w) + skatEyes;
  const f = w.f;
  const won = soloEyes >= w.winAt;
  const own = mine ? soloEyes : f.totalEyes - soloEyes;
  // Augen zählen, Gewinnen zählt viel, Schneider etwas.
  return own + ((mine ? won : !won) ? 60 : 0) + (mine ? (soloEyes >= f.totalEyes - f.schneiderAt ? 15 : 0) : soloEyes <= f.schneiderAt ? 15 : 0);
}

// ---------------------------------------------------------------------------
// Stichproben
// ---------------------------------------------------------------------------

/** Farben (bzw. Trumpf), die ein Spieler nachweislich nicht mehr hat. */
function voids(state: GameState): Map<Seat, Set<string>> {
  const out = new Map<Seat, Set<string>>(seatsOf(formatOf(state).players).map((s) => [s, new Set<string>()]));
  const kind = state.kind!;
  for (const plays of allTricks(state)) {
    const lead = plays[0];
    if (!lead) continue;
    const suit = playSuit(lead.card, kind);
    for (const p of plays.slice(1)) if (playSuit(p.card, kind) !== suit) out.get(p.seat)!.add(suit);
  }
  return out;
}

/** Verteilt die unbekannten Karten zufällig passend zum Wissen von `seat`. Null, wenn es nicht gelingt. */
function sampleWorld(state: GameState, seat: Seat, rng: () => number): { hands: Card[][]; skatEyes: number } | null {
  const kind = state.kind!;
  const played = allPlays(state).map((p) => p.card);
  const known: Card[] = [...state.hands[seat]!, ...played];
  const soloKnowsSkat = seat === state.soloist && state.pickedUp;
  if (soloKnowsSkat) known.push(...state.discarded);
  const ouvert = state.declaration?.ouvert && state.soloist !== null && state.soloist !== seat;
  if (ouvert) known.push(...state.hands[state.soloist!]!);
  const f = formatOf(state);
  const seats = seatsOf(f.players);
  const unknown = createDeck(f.suits).filter((c) => !known.some((k) => sameCard(k, c)));
  const need = seats.map((s) => (s === seat || (ouvert && s === state.soloist) ? 0 : state.hands[s]!.length));
  const v = voids(state);
  // Das gerufene Ass hat ein Mitspieler: nicht der Alleinspieler, und es liegt nicht im Skat.
  const called = calledAce(state);
  const ace = called && unknown.some((c) => sameCard(c, called)) ? called : null;
  for (let attempt = 0; attempt < 20; attempt++) {
    const pool = unknown.slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j]!, pool[i]!];
    }
    const hands: Card[][] = seats.map((s) => (s === seat ? state.hands[s]!.slice() : ouvert && s === state.soloist ? state.hands[s]!.slice() : []));
    if (ace) {
      const holders = seats.filter((s) => s !== state.soloist && need[s]! > 0 && !v.get(s)!.has(playSuit(ace, kind)));
      if (!holders.length) return null;
      hands[holders[Math.floor(rng() * holders.length)]!]!.push(pool.splice(pool.findIndex((c) => sameCard(c, ace)), 1)[0]!);
    }
    // Erst die Spieler mit Fehlfarben bedienen, dann die anderen.
    const order = seats.filter((s) => need[s]! > 0).sort((a, b) => v.get(b)!.size - v.get(a)!.size);
    let ok = true;
    for (const s of order) {
      const fits = (c: Card) => !v.get(s)!.has(playSuit(c, kind));
      while (hands[s]!.length < need[s]!) {
        const i = pool.findIndex(fits);
        if (i < 0) {
          ok = false;
          break;
        }
        hands[s]!.push(pool.splice(i, 1)[0]!);
      }
      if (!ok) break;
    }
    if (!ok) continue;
    // Der Rest liegt im Skat bzw. wurde gedrückt.
    const skatEyes = soloKnowsSkat ? state.discarded.reduce((n, c) => n + eyes(c), 0) : pool.reduce((n, c) => n + eyes(c), 0);
    return { hands, skatEyes: kind === 'ramsch' ? 0 : skatEyes };
  }
  return null;
}

function worldFrom(state: GameState, hands: Card[][], partner: Seat | null): World {
  const f = formatOf(state);
  const eyesBy = hands.map(() => 0);
  const tricksBy = hands.map(() => 0);
  for (const t of state.tricks) {
    eyesBy[t.winner]! += t.eyes;
    tricksBy[t.winner]!++;
  }
  return {
    n: f.players,
    f,
    winAt: winAtOf(state),
    kind: state.kind!,
    soloist: state.soloist,
    partner,
    hands: hands.map((h) => h.slice()),
    trick: state.currentTrick!.plays.map((p) => ({ seat: p.seat, card: p.card })),
    leader: state.currentTrick!.leader,
    eyes: eyesBy,
    tricks: tricksBy,
    tricksLeft: f.handSize - state.tricks.length,
  };
}

/** Wert der Karte `card` in einer angenommenen Verteilung (mit Partner des Alleinspielers), wenn danach alle nach Faustregeln weiterspielen. */
export function rolloutValue(state: GameState, seat: Seat, hands: Card[][], skatEyes: number, card: Card, partner: Seat | null = null): number {
  const w = worldFrom(state, hands, partner);
  rollout(w, playCard(w, seat, card));
  return evaluate(w, seat, skatEyes);
}

/** Augen, die der Alleinspieler zum Gewinnen braucht (angesagter Schneider: 90, Schwarz: alle). */
function winTarget(state: GameState): number {
  const d = state.declaration;
  const f = formatOf(state);
  return d?.schwarz ? f.totalEyes : d?.schneider ? f.totalEyes - f.schneiderAt : winAtOf(state);
}

/** Probespiele mit den echten Karten je erlaubter Karte (Gott im Ramsch und zu fünft). */
const OPEN_ROLLS = 60;
/** So oft legt in diesen Probespielen jemand eine beliebige statt der naheliegenden Karte. */
const OPEN_NOISE = 0.15;

/** Wert je erlaubter Karte, wenn man alle Karten kennt: viele leicht verschiedene Probespiele mit den echten Blättern. */
function openScores(state: GameState, seat: Seat, rng: () => number): { card: Card; score: number }[] {
  const partner = partnerOf(state);
  const skatEyes = state.kind === 'ramsch' ? 0 : state.discarded.reduce((n, c) => n + eyes(c), 0);
  return legalPlays(state).map((card) => {
    let sum = 0;
    for (let i = 0; i < OPEN_ROLLS; i++) {
      const w = worldFrom(state, state.hands, partner);
      rollout(w, playCard(w, seat, card), () => rng() < OPEN_NOISE, rng);
      sum += evaluate(w, seat, skatEyes);
    }
    return { card, score: sum / OPEN_ROLLS };
  });
}

/**
 * Durchschnittlicher Wert je erlaubter Karte über Stichproben. Mit `exact` (stark) wird bei Farbspielen
 * und Grand jede Stichprobe mit offenen Karten genau gelöst: Gewinnt der Alleinspieler bei bestem Spiel?
 * Die schnelle Faustregel-Runde entscheidet dann nur noch zwischen gleich guten Karten.
 */
export function skatPimcScores(state: GameState, seat: Seat, samples: number, rng: () => number, exact = false): { card: Card; score: number }[] {
  const legal = legalPlays(state);
  const totals = legal.map(() => 0);
  const kind = state.kind!;
  const solve = exact && kind !== 'null' && kind !== 'ramsch' && state.soloist !== null && formatOf(state).variant === 'normal';
  const target = winTarget(state);
  // Rechenbudget je Entscheidung (Suchknoten), damit auch ein langsames Handy nicht hängt.
  const budget = { nodes: EXACT_BUDGET };
  let used = 0;
  for (let i = 0; i < samples * 2 && used < samples; i++) {
    if (solve && budget.nodes <= 0 && used >= 8) break;
    const deal = sampleWorld(state, seat, rng);
    if (!deal) continue;
    const values: number[] = [];
    // Partner in dieser Verteilung: wer das gerufene Ass gelegt hat oder hier bekommen hat.
    const called = calledAce(state);
    const holder = called ? deal.hands.findIndex((h) => h.some((c) => sameCard(c, called))) : -1;
    const partner = holder >= 0 ? holder : knownPartner(state, seat);
    for (const card of legal) {
      const w = worldFrom(state, deal.hands, partner);
      const next = playCard(w, seat, card);
      let win: boolean | null = null;
      const solo = state.soloist!;
      if (solve && budget.nodes > 0) {
        const have = w.eyes[solo]! + deal.skatEyes;
        win = ddAtLeast({ kind, soloist: solo, hands: w.hands, trick: w.trick, turn: next }, target - have, budget);
      }
      rollout(w, next);
      // Ohne genaue Lösung (Budget aufgebraucht) zählt der Ausgang des Probespiels.
      if (solve && win === null) win = w.eyes[solo]! + deal.skatEyes >= target;
      values.push(evaluate(w, seat, deal.skatEyes) + (solve && win === (seat === solo) ? 200 : 0));
    }
    if (values.length < legal.length) continue;
    used++;
    values.forEach((v, ci) => (totals[ci]! += v));
  }
  return legal.map((card, i) => ({ card, score: used ? totals[i]! / used : 0 }));
}

/** Gott zu fünft beim Reizen: Nur wenn so viele Probespiele mit den echten Karten gewonnen werden, reizt er mit. */
const OPEN_SAFE = 0.75;

/** Bestes Spiel zu fünft mit den echten Karten. Ist schon gedrückt (`done`), wird nur noch die Ansage gewählt. */
function openPlan(state: GameState, seat: Seat, bid: number, rng: () => number, done = false): { discard: Card[]; declaration: Declaration; win: number } | null {
  const f = formatOf(state);
  const hand = done || state.pickedUp ? state.hands[seat]! : [...state.hands[seat]!, ...state.skat];
  const all = done ? [...hand, ...state.discarded] : hand;
  let best: { discard: Card[]; declaration: Declaration; win: number; ev: number } | null = null;
  for (const kind of [...f.suits, 'grand', 'null'] as const) {
    const value = kind === 'null' ? 23 : BASE_VALUE[kind] * (Math.abs(matadors(all, kind, f.suits)) + 1);
    if (value < bid) continue;
    const discard = done ? state.discarded : chooseDiscard(hand, kind, f);
    const kept = done ? hand : hand.filter((c) => !discard.some((d) => sameCard(c, d)));
    const plain: Declaration = { kind, hand: false, schneider: false, schwarz: false, ouvert: false };
    const calls = partnerRule(state.config) ? callableSuits(all, plain, f.suits) : [];
    for (const declaration of [plain, ...calls.map((ruf) => ({ ...plain, ruf }))]) {
      const hands = state.hands.map((h, s) => (s === seat ? kept : h));
      const leader = (state.config.dealer + 1) % f.players;
      const played: GameState = { ...state, declaration, kind, soloist: seat, tricks: [], currentTrick: { leader, plays: [] } };
      const ace = calledAce(played);
      const holder = ace ? hands.findIndex((h) => h.some((c) => sameCard(c, ace))) : -1;
      let won = 0;
      for (let i = 0; i < OPEN_ROLLS; i++) {
        const w = worldFrom(played, hands, holder >= 0 ? holder : null);
        rollout(w, leader, () => rng() < OPEN_NOISE, rng);
        if (kind === 'null' ? w.tricks[seat] === 0 : soloSideEyes(w) + discard.reduce((n, c) => n + eyes(c), 0) >= w.winAt) won++;
      }
      const win = won / OPEN_ROLLS;
      const ev = win * (value + 50) - (1 - win) * (2 * value + 90);
      if (!best || ev > best.ev) best = { discard, declaration, win, ev };
    }
  }
  return best;
}

/** Gott zu fünft: Reizen, Drücken und Ansage nach Probespielen mit den echten Karten. Sonst null. */
function openSetup(state: GameState, seat: Seat, rng: () => number): GameAction | null {
  switch (state.phase) {
    case 'bidding': {
      const b = state.bidding;
      const value = b.awaitingAnswer ? b.value : b.stage === 3 ? minBidOf(formatOf(state)) : legalBids(state)[0];
      if (value === undefined || (openPlan(state, seat, value, rng)?.win ?? 0) < OPEN_SAFE) return { type: 'pass', seat };
      return b.awaitingAnswer ? { type: 'hold', seat } : { type: 'bid', seat, value };
    }
    case 'skat':
      return { type: 'pickup', seat };
    case 'discard': {
      const plan = state.kind === 'ramsch' ? null : openPlan(state, seat, state.bid, rng);
      return plan && { type: 'discard', seat, cards: plan.discard.map(cardId) };
    }
    case 'declare': {
      const plan = openPlan(state, seat, state.bid, rng, true);
      return plan && { type: 'declare', seat, declaration: plan.declaration };
    }
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Stark: Reizen, Drücken und Ansage mit Probespielen
// ---------------------------------------------------------------------------

interface PlanContext {
  soloist: Seat;
  vorhand: Seat;
  bid: number;
  scoring: 'seeger-fabian' | 'einfach';
}

/** Listenwert für den Alleinspieler; ein verlorenes Spiel kostet zusätzlich die Punkte der Gegner. */
function listScore(won: boolean, value: number, ctx: PlanContext): number {
  if (ctx.scoring === 'einfach') return won ? value : -2 * value;
  return won ? value + 50 : -2 * value - 50 - TUNING.lossPenalty;
}

/** Spielt ein Spiel mit offenen Karten nach Faustregeln durch und gibt den Listenwert für den Alleinspieler. */
function simulate(kind: GameKind, kept: readonly Card[], discard: readonly Card[], opp: readonly Card[][], cards12: readonly Card[], ctx: PlanContext): number {
  const hands: Card[][] = [[], [], []];
  hands[ctx.soloist] = kept.slice();
  const others = [0, 1, 2].filter((x) => x !== ctx.soloist);
  hands[others[0]!] = opp[0]!.slice();
  hands[others[1]!] = opp[1]!.slice();
  const w: World = { n: 3, f: NORMAL_FORMAT, winAt: NORMAL_FORMAT.winAt, kind, soloist: ctx.soloist, hands, trick: [], leader: ctx.vorhand, eyes: [0, 0, 0], tricks: [0, 0, 0], tricksLeft: 10 };
  rollout(w, ctx.vorhand);
  if (kind === 'null') return listScore(w.tricks[ctx.soloist] === 0, 23, ctx);
  if (kind === 'ramsch') return 0;
  const soloEyes = w.eyes[ctx.soloist]! + eyes(discard[0]!) + eyes(discard[1]!);
  const schneider = soloEyes >= 90 || soloEyes <= 30;
  const schwarz = w.tricks[ctx.soloist] === 10 || w.tricks[ctx.soloist] === 0;
  let value = BASE_VALUE[kind] * (Math.abs(matadors(cards12, kind)) + 1 + Number(schneider) + Number(schwarz));
  let won = soloEyes >= 61;
  if (value < ctx.bid) {
    won = false;
    value = Math.ceil(ctx.bid / BASE_VALUE[kind]) * BASE_VALUE[kind];
  }
  return listScore(won, value, ctx);
}

/** Zufällige Verteilung von Karten auf die beiden Gegner (je 10). */
function splitOpponents(unknown: readonly Card[], rng: () => number): Card[][] {
  const pool = shuffle(unknown, rng);
  return [pool.slice(0, 10), pool.slice(10, 20)];
}

interface Candidate {
  kind: Suit | 'grand' | 'null';
  discard: Card[];
}

/** Sinnvolle Paare zum Drücken je Spielart (aus den besten Kandidaten der Faustregel). */
function candidates(hand12: readonly Card[], kinds: readonly (Suit | 'grand' | 'null')[]): Candidate[] {
  const out: Candidate[] = [];
  for (const kind of kinds) {
    const order = discardOrder(hand12, kind).slice(0, 5);
    for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length; j++) out.push({ kind, discard: [order[i]!, order[j]!] });
  }
  return out;
}

/** Bester Plan (Spielart und Drücken) für 12 Karten nach Probespielen, mit erwartetem Listenwert. */
function bestPlan(hand12: readonly Card[], ctx: PlanContext, kinds: readonly (Suit | 'grand' | 'null')[], samples: number, rng: () => number): { plan: Candidate; ev: number } {
  const unknown = createDeck().filter((c) => !hand12.some((h) => sameCard(h, c)));
  const deals = Array.from({ length: samples }, () => splitOpponents(unknown, rng));
  let best: { plan: Candidate; ev: number } | null = null;
  for (const cand of candidates(hand12, kinds)) {
    // Spiele, die den Reizwert sicher nicht erreichen, gar nicht erst probieren.
    if (cand.kind === 'null' ? 23 < ctx.bid : BASE_VALUE[cand.kind] * (Math.abs(matadors(hand12, cand.kind)) + 3) < ctx.bid) continue;
    const kept = hand12.filter((c) => !cand.discard.some((d) => sameCard(c, d)));
    let sum = 0;
    for (const opp of deals) sum += simulate(cand.kind, kept, cand.discard, opp, hand12, ctx);
    const ev = sum / samples;
    if (!best || ev > best.ev) best = { plan: cand, ev };
  }
  return best ?? { plan: { kind: 'grand', discard: chooseDiscard(hand12, 'grand') }, ev: -999 };
}

const ALL_KINDS = [...SUITS, 'grand', 'null'] as const;

const planContext = (state: GameState, seat: Seat): PlanContext => ({
  soloist: seat,
  vorhand: (state.config.dealer + 1) % 3,
  bid: state.bid,
  scoring: state.config.rules.scoring,
});

/** Ansage nach dem Drücken: die Spielart mit dem besten erwarteten Listenwert für genau diese zwei Karten. */
function simulatedDeclaration(state: GameState, seat: Seat, rng: () => number): Declaration | null {
  const kept = state.hands[seat]!;
  const discard = state.discarded;
  const hand12 = [...kept, ...discard];
  const ctx = planContext(state, seat);
  const legal = legalDeclarations(state).filter((d) => !d.schneider && !d.schwarz && !d.ouvert);
  if (!legal.length) return null;
  const unknown = createDeck().filter((c) => !hand12.some((h) => sameCard(h, c)));
  const deals = Array.from({ length: TUNING.planSamples }, () => splitOpponents(unknown, rng));
  let best: { d: Declaration; ev: number } | null = null;
  for (const d of legal) {
    let sum = 0;
    for (const opp of deals) sum += simulate(d.kind as Suit | 'grand' | 'null', kept, discard, opp, hand12, ctx);
    const ev = sum / deals.length;
    if (!best || ev > best.ev) best = { d, ev };
  }
  return best!.d;
}

// ---------------------------------------------------------------------------
// Aktionen
// ---------------------------------------------------------------------------

/** Spielt der Bot mit diesem Blatt Kontra? Nur bei klar starkem Gegenblatt. */
function wantsKontra(state: GameState, seat: Seat, level: SkatBotLevel): boolean {
  if (level === 'random' || level === 'leicht') return false;
  const kind = state.kind!;
  if (kind === 'null' || kind === 'ramsch') return false;
  const hand = state.hands[seat]!;
  const trumps = hand.filter((c) => isTrump(c, kind)).length;
  const aces = hand.filter((c) => c.rank === 'A' && !isTrump(c, kind)).length;
  if (seat === state.soloist) return trumps >= 7;
  return trumps >= 4 && aces >= 2;
}

/** Nächste Aktion des Computers für den Spieler am Zug (oder vorher ein Kontra/Re eines Computers auf `seats`). */
export function skatBotAction(state: GameState, seat: Seat, level: SkatBotLevel, rng: () => number): GameAction | null {
  // Ramsch spielt der Stärkste wie `schwer`, zu fünft auch Kontra.
  if (level === 'profi') return (formatOf(state).variant === 'normal' ? proAction(state, seat, rng) : fiveAction(state, seat, rng)) ?? skatBotAction(state, seat, 'schwer', rng);
  if (level === 'gott') {
    const a = formatOf(state).variant === 'normal' ? godAction(state, seat, rng) : state.turn === seat ? openSetup(state, seat, rng) : null;
    if (a) return a;
    const legal = state.phase === 'playing' && state.turn === seat ? legalPlays(state) : [];
    const b = skatBotAction(state, seat, 'schwer', rng);
    if (legal.length < 2 || b?.type === 'kontra') return b;
    const best = openScores(state, seat, rng).reduce((x, y) => (y.score > x.score ? y : x));
    return { type: 'play', seat, card: cardId(best.card) };
  }
  if (state.phase === 'playing') {
    const k = legalKontra(state, seat);
    if (k.length > 0 && wantsKontra(state, seat, level)) return { type: 'kontra', seat, level: k[0]! };
  }
  if (state.turn !== seat) return null;
  if (level === 'random') {
    return randomish(state, seat, rng);
  }
  if (level === 'schwer' && formatOf(state).variant !== 'normal') {
    // Zu fünft reizt, drückt und sagt der Meister nach der gelernten Gewinnchance an wie `profi`, aber vorsichtiger.
    const a = fiveSetup(state, seat, carefulPass(state));
    if (a) return a;
  }
  const hand = state.hands[seat]!;
  switch (state.phase) {
    case 'bidding': {
      // Der Meister reizt nach der gelernten Gewinnchance, wie `profi`.
      if (level === 'schwer' && formatOf(state).variant === 'normal') return proSetup(state, seat, rng);
      const b = state.bidding;
      const f = formatOf(state);
      const limit = maxBid(hand, f, partnerRule(state.config));
      if (b.awaitingAnswer) return b.value <= limit ? { type: 'hold', seat } : { type: 'pass', seat };
      const min = minBidOf(f);
      if (b.stage === 3) return limit >= min ? { type: 'bid', seat, value: min } : { type: 'pass', seat };
      const next = legalBids(state)[0];
      return next !== undefined && next <= limit ? { type: 'bid', seat, value: next } : { type: 'pass', seat };
    }
    case 'skat': {
      // Hand nur, wenn ein Handspiel nötig ist, um den Reizwert zu erreichen, oder ein sicheres Hand-Null.
      const f = formatOf(state);
      const withSkat = playableGames(hand, false, f, partnerRule(state.config)).filter((g) => g.value >= state.bid && g.declaration.kind !== 'null');
      const handGames = playableGames(hand, true, f).filter((g) => g.value >= state.bid);
      const sureNull = handGames.find((g) => g.declaration.kind === 'null');
      if (sureNull && nullRisks(hand, f).length === 0 && !withSkat.length) return { type: 'declare', seat, declaration: sureNull.declaration };
      if (!withSkat.length && handGames.length && handGames[0]!.strength >= 8) return { type: 'declare', seat, declaration: handGames[0]!.declaration };
      return { type: 'pickup', seat };
    }
    case 'discard': {
      if (state.kind === 'ramsch') {
        // Schieben: die augenreichsten Karten, die geschoben werden dürfen.
        const allowed = hand.filter((c) => canSchieben(state, c)).sort((a, b) => eyes(b) - eyes(a));
        return { type: 'discard', seat, cards: allowed.slice(0, formatOf(state).skatSize).map(cardId) };
      }
      const sim = level === 'schwer' && TUNING.simPlan && formatOf(state).variant === 'normal';
      const plan = sim ? bestPlan(hand, planContext(state, seat), ALL_KINDS, TUNING.planSamples, rng).plan : planAfterPickup(state, seat);
      return { type: 'discard', seat, cards: plan.discard.map(cardId) };
    }
    case 'declare': {
      if (level === 'schwer' && TUNING.simPlan && state.pickedUp && formatOf(state).variant === 'normal') {
        const d = simulatedDeclaration(state, seat, rng);
        if (d) return { type: 'declare', seat, declaration: d };
      }
      return { type: 'declare', seat, declaration: chooseDeclaration(state, [...hand, ...state.discarded], state.discarded) };
    }
    case 'schieben': {
      // Mit vielen Augen lohnt das Aufnehmen und Wegschieben, sonst ungesehen weiter.
      const rich = hand.filter((c) => eyes(c) >= 10 && c.rank !== 'B').length;
      return rich >= 3 ? { type: 'pickup', seat } : { type: 'schieben', seat };
    }
    case 'playing': {
      const legal = legalPlays(state);
      if (legal.length === 1) return { type: 'play', seat, card: cardId(legal[0]!) };
      const samples = (formatOf(state).variant !== 'normal' ? SAMPLES_FIVE[level] : undefined) ?? SAMPLES[level];
      if (samples > 0) {
        const exact = level === 'schwer' && state.kind !== 'null' && state.kind !== 'ramsch' && 10 - state.tricks.length <= EXACT_FROM;
        const scores = exact
          ? skatPimcScores(state, seat, EXACT_SAMPLES, rng, true)
          : skatPimcScores(state, seat, samples, rng);
        const best = scores.reduce((a, b) => (b.score > a.score + 1e-6 || (Math.abs(b.score - a.score) <= 1e-6 && eyes(b.card) < eyes(a.card)) ? b : a));
        return { type: 'play', seat, card: cardId(best.card) };
      }
      const w = worldFrom(state, state.hands.map((h, s) => (s === seat ? h : [])), knownPartner(state, seat));
      const kind = state.kind!;
      const playedTrumps = allPlays(state).filter((p) => isTrump(p.card, kind)).length;
      const allTrumps = createDeck(formatOf(state).suits).filter((c) => isTrump(c, kind)).length;
      w.oppTrumps = allTrumps - playedTrumps - hand.filter((c) => isTrump(c, kind)).length - (state.pickedUp && seat === state.soloist ? state.discarded.filter((c) => isTrump(c, kind)).length : 0) > 0;
      return { type: 'play', seat, card: cardId(heuristicCard(w, seat, legal)) };
    }
    default:
      return null;
  }
}

function randomish(state: GameState, seat: Seat, rng: () => number): GameAction | null {
  switch (state.phase) {
    case 'bidding': {
      const b = state.bidding;
      if (b.awaitingAnswer) return rng() < 0.5 ? { type: 'hold', seat } : { type: 'pass', seat };
      if (b.stage === 3) return rng() < 0.5 ? { type: 'bid', seat, value: minBidOf(formatOf(state)) } : { type: 'pass', seat };
      const next = legalBids(state)[0];
      return next !== undefined && rng() < 0.5 ? { type: 'bid', seat, value: next } : { type: 'pass', seat };
    }
    case 'skat':
      return { type: 'pickup', seat };
    case 'schieben':
      return { type: 'schieben', seat };
    case 'discard': {
      const allowed = state.hands[seat]!.filter((c) => state.kind !== 'ramsch' || canSchieben(state, c));
      const chosen: Card[] = [];
      while (chosen.length < formatOf(state).skatSize) chosen.push(pick(allowed.filter((c) => !chosen.some((x) => sameCard(x, c))), rng));
      return { type: 'discard', seat, cards: chosen.map(cardId) };
    }
    case 'declare':
      return { type: 'declare', seat, declaration: pick(legalDeclarations(state), rng) };
    case 'playing':
      return { type: 'play', seat, card: cardId(pick(legalPlays(state), rng)) };
    default:
      return null;
  }
}

