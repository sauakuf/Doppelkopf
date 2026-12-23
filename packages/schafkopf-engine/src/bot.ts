/**
 * Computergegner für Schafkopf. Sie wissen nur, was ein Spieler am Tisch weiß: die eigene Hand, die gelegten Karten und
 * die Ansagen. Die übrigen Karten werden mehrfach passend dazu verteilt und die Möglichkeiten durchgespielt.
 */
import { type Card, cardId, sameCard } from '@doppelkopf/skat-engine';
import { legalContracts, calledAce, contractRank, followSuit, modeOf } from './rules.js';
import { legalKontra, legalPlays } from './game.js';
import { type World, EYES, bits, cardAt, cardIndex, cloneWorld, partyEyes, partyTricks, playIn, playOut, policy, tableFor } from './sim.js';
import { newSearch, searchNodes, solveFast } from './solver.js';
import { type Contract, type GameAction, type GameState, type Seat, HAND_SIZE, PLAYERS, SEATS, SK_SUITS } from './types.js';

export type SchafkopfLevel = 'leicht' | 'mittel' | 'schwer' | 'profi';
export const SCHAFKOPF_LEVELS: readonly SchafkopfLevel[] = ['leicht', 'mittel', 'schwer', 'profi'];

interface Tuning {
  /** Probeverteilungen beim Ansagen und je Karte (0: eine Karte nach Faustregel). */
  bid: number;
  play: number;
  /** Ab so vielen Karten je Hand wird das Endspiel genau gerechnet. */
  exact: number;
  /** Statt dessen mit dem schnellen Löser: höchstens so viele Stellungen je Zug, ab `deep` Karten je Hand. */
  nodes?: number;
  deep?: number;
  /** Aus so vielen Verteilungen je Probespiel wird eine gezogen, die zu den gelegten Karten passt. */
  fit?: number;
  /** So wahrscheinlich ist eine Karte, die nicht der Faustregel entspricht (die Faustregel: 1). */
  odd?: number;
  /** Nötige Gewinnchance der eigenen Seite für Kontra und Re. */
  kontra: number;
}
export const SCHAFKOPF_TUNING: Record<SchafkopfLevel, Tuning> = {
  leicht: { bid: 10, play: 0, exact: 0, kontra: 2 },
  mittel: { bid: 24, play: 16, exact: 0, kontra: 0.92 },
  schwer: { bid: 80, play: 160, exact: 3, kontra: 0.9 },
  profi: { bid: 80, play: 80, exact: 0, kontra: 0.9, nodes: 1.5e6, deep: 8, fit: 4, odd: 0.4 },
};
/** Nötiger erwarteter Gewinn je Mitspieler (in Grundtarifen), um statt „weiter“ ein Spiel anzusagen. */
const BID_MARGIN = { ruf: 0.15, solo: 0.6 };

const toMask = (cards: readonly Card[]) => cards.reduce((m, c) => m | (1 << cardIndex(c)), 0);
const allTricks = (g: GameState) => [...g.tricks, ...(g.currentTrick ? [g.currentTrick] : [])];

/** Was Sitz `me` über die fremden Karten weiß: wer welche Farbe nicht hat und wer das gerufene Ass haben kann. */
function knowledge(g: GameState, me: Seat) {
  const mode = modeOf(g.contract);
  const t = tableFor(mode);
  const missing = SEATS.map(() => 0);
  const played = SEATS.map(() => 0);
  const ace = calledAce(g.contract);
  let aceSeats = ace ? SEATS.filter((s) => s !== me && s !== g.declarer) : [];
  for (const trick of allTricks(g)) {
    const led = trick.plays[0] && t.suit[cardIndex(trick.plays[0].card)]!;
    for (const p of trick.plays) {
      played[p.seat]! |= 1 << cardIndex(p.card);
      if (t.suit[cardIndex(p.card)] !== led) missing[p.seat]! |= t.mask[led!]!;
    }
    // Die Ruffarbe lag an und das Ass fiel nicht: Nur wer selbst damit ausgespielt hat („davongelaufen“), kann es haben.
    if (ace && trick.plays[0] && followSuit(trick.plays[0].card, mode) === ace.suit && !trick.plays.some((p) => sameCard(p.card, ace))) {
      const others = aceSeats.filter((s) => !trick.plays.some((p) => p.seat === s));
      aceSeats = trick.plays.length < PLAYERS && others.length ? others : aceSeats.filter((s) => s === trick.plays[0]!.seat);
    }
  }
  return { missing, played, ace: ace ? cardIndex(ace) : -1, aceSeats };
}

/** Passt die ganze Hand des Spielers zu seiner Ansage? */
function plausible(hand: number, c: Contract): boolean {
  const t = tableFor(modeOf(c));
  const trumps = bits(hand & t.mask[4]!).length;
  if (c.type === 'ruf') return trumps >= 4 && (hand & t.mask[SK_SUITS.indexOf(c.suit)]!) !== 0;
  return trumps >= (c.type === 'solo' ? 6 : 2);
}

/** Verteilt die unbekannten Karten zufällig, passend zum Wissen von Sitz `me`. */
export function sampleHands(g: GameState, me: Seat, rng: () => number): number[] {
  const k = knowledge(g, me);
  const own = toMask(g.hands[me]!);
  const gone = k.played.reduce((a, b) => a | b, own);
  const unknown = bits(~gone);
  const need = SEATS.map((s) => (s === me ? 0 : g.hands[s]!.length));
  let fallback: number[] | null = null;
  for (let attempt = 0; attempt < 40; attempt++) {
    // Zuletzt lieber irgendeine Verteilung als keine.
    const strict = attempt < 30;
    const left = need.slice();
    const hands = SEATS.map((s) => (s === me ? own : 0));
    const cards = unknown
      .map((c) => {
        const seats = SEATS.filter((s) => s !== me && (!strict || (!((k.missing[s]! >> c) & 1) && (c !== k.ace || k.aceSeats.includes(s)))));
        return { c, seats, r: seats.length + rng() };
      })
      .sort((a, b) => a.r - b.r);
    let ok = true;
    for (const { c, seats } of cards) {
      let sum = 0;
      for (const s of seats) sum += left[s]!;
      if (!sum) {
        ok = false;
        break;
      }
      let r = rng() * sum;
      const s = seats.find((x) => (r -= left[x]!) < 0) ?? seats.find((x) => left[x]! > 0)!;
      hands[s]! |= 1 << c;
      left[s]!--;
    }
    if (!ok) continue;
    if (g.declarer === null || g.declarer === me || plausible(hands[g.declarer]! | k.played[g.declarer]!, g.contract!)) return hands;
    if (strict) fallback ??= hands;
    if (attempt >= 12 && fallback) return fallback;
    fallback ??= hands;
  }
  return fallback!;
}

/** Probewelt aus einer Verteilung: Hier ist auch der Partner bekannt. */
function worldOf(g: GameState, hands: number[]): World {
  const ace = calledAce(g.contract);
  const a = ace ? cardIndex(ace) : -1;
  let party = g.declarer === null ? 0 : 1 << g.declarer;
  if (a >= 0) {
    const open = allTricks(g).flatMap((t) => t.plays).find((p) => sameCard(p.card, ace!));
    const s = open ? open.seat : hands.findIndex((h) => (h >> a) & 1);
    if (s >= 0) party |= 1 << s;
  }
  return {
    mode: modeOf(g.contract),
    hands: hands.slice(),
    turn: g.turn!,
    cards: (g.currentTrick?.plays ?? []).map((p) => cardIndex(p.card)),
    seats: (g.currentTrick?.plays ?? []).map((p) => p.seat),
    party,
    declarer: g.declarer ?? -1,
    ramsch: g.ramsch,
    ace: a,
    called: g.called,
    eyes: SEATS.map((s) => g.tricks.reduce((n, t) => n + (t.winner === s ? t.eyes : 0), 0)),
    tricks: SEATS.map((s) => g.tricks.filter((t) => t.winner === s).length),
  };
}

const isTout = (c: Contract) => c.type !== 'ruf' && !!c.tout;

/** Ergebnis für die Spielerpartei in Grundtarifen je Gegner, ohne Laufende; dazu ein kleiner Anteil für die Augen. */
function payoff(c: Contract, soloBase: number, eyes: number, tricks: number): number {
  const base = c.type === 'ruf' ? 1 : soloBase;
  if (isTout(c)) return (tricks === HAND_SIZE ? 2 : -2) * base + tricks / 10;
  const won = eyes >= 61;
  const steps = (eyes >= 91 || eyes <= 30 ? 1 : 0) + (tricks === HAND_SIZE || tricks === 0 ? 1 : 0);
  return (won ? 1 : -1) * (base + steps) + (eyes - 60) / 60;
}

/** Wert der Welt nach der letzten Karte, aus Sicht von `me`. */
function utility(g: GameState, w: World, me: Seat, eyes: number): number {
  if (w.ramsch) {
    const most = Math.max(...w.eyes);
    if (w.tricks[me] === HAND_SIZE) return 12;
    return (w.eyes[me] === most ? -3 : 1) - w.eyes[me]! / 60;
  }
  const v = payoff(g.contract!, g.config.rules.soloValue / 10, eyes, partyTricks(w));
  return (w.party >> me) & 1 ? v : -v;
}

function finishWorld(g: GameState, w: World, me: Seat, exact: boolean): number {
  if (!w.ramsch && !isTout(g.contract!) && exact) {
    newSearch();
    const eyes = solveFast(w);
    // Alle bzw. keine Augen heißt so gut wie immer schwarz.
    const v = payoff(g.contract!, g.config.rules.soloValue / 10, eyes, eyes === 120 ? HAND_SIZE : eyes === 0 ? 0 : 1);
    return (w.party >> me) & 1 ? v : -v;
  }
  playOut(w);
  return utility(g, w, me, partyEyes(w));
}

/** Augen, mit denen die Zwischenergebnisse zählen, wenn nur gefragt wird, zwischen welchen Grenzen das Spiel endet. */
const TYPICAL = [18, 46, 74, 102];

/** Wert der Welt bei bestem Spiel aller, aus Sicht von `me`; null, wenn es zu lange dauert. */
function deepValue(g: GameState, w: World, me: Seat, nodes: number, spent: { nodes: number }): number | null {
  const ask = (alpha?: number, beta?: number): number => {
    const v = solveFast(w, Math.max(1, nodes - spent.nodes), alpha, beta);
    spent.nodes += searchNodes();
    return v;
  };
  const c = g.contract!;
  const worth = (eyes: number) => {
    const v = payoff(c, g.config.rules.soloValue / 10, eyes, eyes === 120 ? HAND_SIZE : eyes === 0 ? 0 : 1);
    return (w.party >> me) & 1 ? v : -v;
  };
  if (isTout(c)) {
    const v = ask(119, 120);
    return v < 0 ? null : worth(v >= 120 ? 120 : 90);
  }
  if (Math.max(...w.hands.map((h) => bits(h).length)) <= 5) {
    const v = ask();
    return v < 0 ? null : worth(v);
  }
  const main = ask(60, 61);
  if (main < 0) return null;
  const won = main >= 61;
  const side = won ? ask(90, 91) : ask(30, 31);
  return side < 0 ? null : worth(TYPICAL[won ? (side >= 91 ? 3 : 2) : side >= 31 ? 1 : 0]!);
}

/** Wie gut passt eine Verteilung zu den Karten, die die anderen bisher gelegt haben? */
function likelihood(g: GameState, me: Seat, hands: readonly number[], odd: number): number {
  const all = allTricks(g);
  const full = hands.slice();
  for (const p of all.flatMap((t) => t.plays)) full[p.seat]! |= 1 << cardIndex(p.card);
  const w: World = { ...worldOf({ ...g, tricks: [], currentTrick: null, called: false, turn: all[0]!.leader }, full), eyes: [0, 0, 0, 0], tricks: [0, 0, 0, 0] };
  let l = 1;
  for (const p of all.flatMap((t) => t.plays)) {
    const c = cardIndex(p.card);
    if (p.seat !== me && policy(w) !== c) l *= odd;
    playIn(w, c);
  }
  return l;
}

/** Eine Verteilung aus `tune.fit` Versuchen, bevorzugt eine, die zu den gelegten Karten passt. */
function likelyHands(g: GameState, me: Seat, tune: Tuning, rng: () => number): number[] {
  const n = tune.fit ?? 1;
  let pick = sampleHands(g, me, rng);
  if (n < 2 || (!g.tricks.length && !g.currentTrick?.plays.length)) return pick;
  let sum = likelihood(g, me, pick, tune.odd!);
  for (let i = 1; i < n; i++) {
    const h = sampleHands(g, me, rng);
    const l = likelihood(g, me, h, tune.odd!);
    sum += l;
    if (rng() * sum < l) pick = h;
  }
  return pick;
}

function chooseCard(g: GameState, me: Seat, tune: Tuning, rng: () => number): Card {
  const legal = legalPlays(g);
  if (legal.length === 1) return legal[0]!;
  if (tune.play === 0) return cardAt(policy(worldOf(g, sampleHands(g, me, rng))));
  const moves = legal.map(cardIndex);
  const sums = moves.map(() => 0);
  const exact = g.hands[me]!.length <= tune.exact;
  const spent = { nodes: 0 };
  const deep = !!tune.nodes && !g.ramsch && g.hands[me]!.length <= tune.deep!;
  let worlds = 0;
  for (; worlds < tune.play; worlds++) {
    const w = worldOf(g, likelyHands(g, me, tune, rng));
    if (deep) {
      newSearch();
      const values: number[] = [];
      for (const c of moves) {
        const n = cloneWorld(w);
        playIn(n, c);
        const v = deepValue(g, n, me, tune.nodes!, spent);
        if (v === null) break;
        values.push(v);
      }
      if (values.length < moves.length) break;
      values.forEach((v, j) => (sums[j]! += v));
      continue;
    }
    moves.forEach((c, j) => {
      const n = cloneWorld(w);
      playIn(n, c);
      sums[j]! += finishWorld(g, n, me, exact);
    });
  }
  if (!worlds) return chooseCard(g, me, { ...tune, nodes: 0 }, rng);
  // Bei Gleichstand die kleinere Karte behalten bzw. die billigere legen.
  const t = tableFor(modeOf(g.contract));
  const score = (j: number) => sums[j]! / worlds - (EYES[moves[j]!]! + t.cost[moves[j]!]!) / 5000;
  let best = 0;
  for (let j = 1; j < moves.length; j++) if (score(j) > score(best)) best = j;
  return cardAt(moves[best]!);
}

/** Laufende, die man mit der eigenen Hand sicher hat (in Grundtarifen). */
function ownRun(hand: number, c: Contract): number {
  const t = tableFor(modeOf(c));
  const order = bits(t.mask[4]!).sort((a, b) => t.power[b]! - t.power[a]!);
  const n = order.findIndex((x) => !((hand >> x) & 1));
  return n >= (c.type === 'wenz' || c.type === 'geier' ? 2 : 3) ? n : 0;
}

/** Erwartung in Grundtarifen je Gegner, Gewinnchance und Anteil „alle Stiche“, wenn `me` dieses Spiel ansagt. */
export function estimateContract(g: GameState, me: Seat, contract: Contract, deals: readonly number[][]): { value: number; win: number; all: number } {
  const lead = (g.config.dealer + 1) % PLAYERS;
  const trial: GameState = { ...g, contract, declarer: me, turn: lead, currentTrick: null };
  const run = ownRun(deals[0]![me]!, contract);
  let value = 0;
  let win = 0;
  let all = 0;
  for (const hands of deals) {
    const w = playOut(worldOf(trial, hands));
    const eyes = partyEyes(w);
    value += payoff(contract, g.config.rules.soloValue / 10, eyes, partyTricks(w)) + (eyes >= 61 ? run : -run);
    if (eyes >= 61) win++;
    if (partyTricks(w) === HAND_SIZE) all++;
  }
  return { value: value / deals.length, win: win / deals.length, all: all / deals.length };
}

function chooseBid(g: GameState, me: Seat, tune: Tuning, rng: () => number): GameAction {
  const free: GameState = { ...g, contract: null, declarer: null };
  const deals = Array.from({ length: tune.bid }, () => sampleHands(free, me, rng));
  let best: { contract: Contract; gain: number } | null = null;
  for (const contract of legalContracts(g.hands[me]!, g.config.rules, null)) {
    if (isTout(contract)) continue;
    const e = estimateContract(g, me, contract, deals);
    // Ein Solo bringt oder kostet dreifach, dafür muss es deutlicher sein.
    const alone = contract.type !== 'ruf';
    if (e.value < (alone ? BID_MARGIN.solo : BID_MARGIN.ruf)) continue;
    const gain = e.value * (alone ? 3 : 1);
    const pickIt: Contract = alone && e.all >= 0.95 ? ({ ...contract, tout: true } as Contract) : contract;
    if (g.contract && contractRank(pickIt) <= contractRank(g.contract)) continue;
    if (!best || gain > best.gain) best = { contract: pickIt, gain };
  }
  return best ? { type: 'declare', seat: me, contract: best.contract } : { type: 'pass', seat: me };
}

/** Gewinnchance der eigenen Seite, für Kontra und Re. */
function winChance(g: GameState, me: Seat, n: number, rng: () => number): number {
  let won = 0;
  for (let i = 0; i < n; i++) {
    const w = playOut(worldOf(g, sampleHands(g, me, rng)));
    const party = isTout(g.contract!) ? partyTricks(w) === HAND_SIZE : partyEyes(w) >= 61;
    if (party === !!((w.party >> me) & 1)) won++;
  }
  return won / n;
}

/** Nächste Aktion von Sitz `seat`, oder null, wenn er nicht am Zug ist. */
export function schafkopfBotAction(g: GameState, seat: Seat, level: SchafkopfLevel, rng: () => number): GameAction | null {
  if (g.turn !== seat) return null;
  const tune = SCHAFKOPF_TUNING[level];
  if (g.phase === 'bidding') return chooseBid(g, seat, tune, rng);
  if (g.phase !== 'playing') return null;
  const [say] = legalKontra(g, seat);
  if (say && tune.kontra <= 1 && winChance(g, seat, tune.bid, rng) >= tune.kontra) return { type: 'kontra', seat, level: say };
  return { type: 'play', seat, card: cardId(chooseCard(g, seat, tune, rng)) };
}
