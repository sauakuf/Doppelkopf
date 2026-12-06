import { type Card, createDeck, eyes, sameCard } from './cards.js';
import { tricksPerGame, trumpScheme } from './game.js';
import { isKreuzDame, isTrump, legalCards, playSuit, trickWinnerIndex, trumpIndex, type TrumpScheme } from './rules.js';
import { knownParty } from './simple-bot.js';
import type { GameState, Party, Seat } from './types.js';
import { SEATS, nextSeat } from './types.js';

/**
 * Stichspiel mit verdeckten Karten durch Stichproben („Perfect Information Monte Carlo“):
 * Die unbekannten Karten werden mehrfach zufällig, aber passend zum Tischwissen verteilt
 * (wer eine Farbe nicht bedient hat, bekommt keine; offen bekannte Parteien und Kreuz Damen
 * werden berücksichtigt). Für jede Verteilung wird jede eigene Karte schnell zu Ende gespielt.
 * Gewählt wird die Karte mit dem besten Durchschnitt. Fremde Karten werden nie angeschaut.
 */
export function pimcChoose(state: GameState, seat: Seat, candidates: Card[], samples: number, rng: () => number): Card {
  const ctx = context(state, seat);
  const totals = candidates.map(() => 0);
  let used = 0;
  for (let i = 0; i < samples * 3 && used < samples; i++) {
    const deal = sampleHands(state, seat, ctx, rng);
    if (!deal) continue;
    used++;
    const parties = partiesFor(state, deal);
    candidates.forEach((c, ci) => {
      totals[ci]! += playout(state, ctx, deal, parties, seat, c);
    });
  }
  if (used === 0) return candidates[0]!;
  let best = 0;
  for (let i = 1; i < candidates.length; i++) if (totals[i]! > totals[best]!) best = i;
  return candidates[best]!;
}

interface Ctx {
  scheme: TrumpScheme;
  unseen: Card[];
  voids: Set<string>[];
  /** Wer offen als Re (bzw. Kontra) bekannt ist – aus Sicht des Spielers. */
  known: (Party | null)[];
  /** Kreuz Damen, die schon gespielt sind (je Sitz). */
  kdPlayed: number[];
  secondDulle: boolean;
  dulleExceptLast: boolean;
  totalTricks: number;
}

function context(state: GameState, seat: Seat): Ctx {
  const scheme = trumpScheme(state);
  const played = [...state.tricks.flatMap((t) => t.plays), ...(state.currentTrick?.plays ?? [])];
  const mine = state.hands[seat]!;
  // Unbekannt: alle Karten des Blatts außer der eigenen Hand und den gespielten.
  const seen = [...mine, ...played.map((p) => p.card)];
  const unseen = createDeck(state.config.rules.withNines).filter((c) => !seen.some((s) => sameCard(s, c)));
  const voids = SEATS.map(() => new Set<string>());
  const tricks = [...state.tricks.map((t) => t.plays), ...(state.currentTrick ? [state.currentTrick.plays] : [])];
  for (const plays of tricks) {
    if (!plays.length) continue;
    const led = playSuit(plays[0]!.card, scheme);
    for (const p of plays.slice(1)) if (playSuit(p.card, scheme) !== led) voids[p.seat]!.add(led);
  }
  const kdPlayed = SEATS.map((s) => played.filter((p) => p.seat === s && isKreuzDame(p.card)).length);
  return {
    scheme,
    unseen,
    voids,
    known: SEATS.map((s) => knownParty(state, seat, s)),
    kdPlayed,
    secondDulle: state.config.rules.secondDulleBeatsFirst,
    dulleExceptLast: state.config.rules.dulleExceptLastTrick,
    totalTricks: tricksPerGame(state),
  };
}

function shuffle<T>(a: T[], rng: () => number): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Verteilt die unbekannten Karten passend zum Tischwissen; null, wenn es nicht aufgeht. */
function sampleHands(state: GameState, seat: Seat, ctx: Ctx, rng: () => number): Card[][] | null {
  const need = state.hands.map((h, s) => (s === seat ? 0 : h.length));
  const hands: Card[][] = SEATS.map((s) => (s === seat ? state.hands[seat]!.slice() : []));
  const normal = !state.contract || state.contract.type === 'normal';
  const allowed = (s: Seat, c: Card) => {
    if (ctx.voids[s]!.has(playSuit(c, ctx.scheme))) return false;
    if (normal && isKreuzDame(c) && ctx.known[s] === 'kontra') return false;
    return true;
  };
  const pool = shuffle(ctx.unseen.slice(), rng);
  // Wer offen Re ist, aber noch keine Kreuz Dame gespielt hat, bekommt zuerst eine.
  if (normal) {
    for (const s of SEATS) {
      if (s === seat || ctx.known[s] !== 're' || ctx.kdPlayed[s]! > 0) continue;
      const i = pool.findIndex(isKreuzDame);
      if (i < 0) return null;
      hands[s]!.push(pool.splice(i, 1)[0]!);
      need[s]!--;
    }
  }
  // Eingeschränkte Spieler zuerst bedienen.
  const order = SEATS.filter((s) => s !== seat).sort((a, b) => ctx.voids[b]!.size - ctx.voids[a]!.size);
  for (const s of order) {
    for (let i = 0; i < pool.length && need[s]! > 0; ) {
      if (allowed(s, pool[i]!)) {
        hands[s]!.push(pool.splice(i, 1)[0]!);
        need[s]!--;
      } else i++;
    }
    if (need[s]! > 0) return null;
  }
  return hands;
}

/** Parteien in der Stichprobe: im Normalspiel sind die Kreuz-Damen-Halter Re. */
function partiesFor(state: GameState, hands: Card[][]): Party[] {
  if (state.contract && state.contract.type !== 'normal') return state.parties.map((p) => p ?? 'kontra');
  const played = [...state.tricks.flatMap((t) => t.plays), ...(state.currentTrick?.plays ?? [])];
  return SEATS.map((s) => (hands[s]!.some(isKreuzDame) || played.some((p) => p.seat === s && isKreuzDame(p.card)) ? 're' : 'kontra'));
}

/** Schnelles Ausspielen bis zum Ende mit offenen Karten; Ergebnis aus Sicht von `seat`. */
function playout(state: GameState, ctx: Ctx, deal: Card[][], parties: Party[], seat: Seat, first: Card): number {
  const hands = deal.map((h) => h.slice());
  const promoted = state.schweine;
  const myParty = parties[seat]!;
  let mineEyes = 0;
  for (const t of state.tricks) if (parties[t.winner] === myParty) mineEyes += t.eyes;
  let plays: { seat: Seat; card: Card }[] = (state.currentTrick?.plays ?? []).map((p) => ({ seat: p.seat, card: p.card }));
  let turn: Seat = seat;
  let trickNo = state.tricks.length + 1;
  let forced: Card | null = first;
  const strengthOrder = (c: Card) => {
    const pi = promoted.findIndex((p) => p.suit === c.suit && p.rank === c.rank);
    if (pi >= 0) return 2000 - pi;
    const ti = trumpIndex(c, ctx.scheme);
    return ti >= 0 ? 1000 - ti : eyes(c);
  };
  while (true) {
    const hand = hands[turn]!;
    if (hand.length === 0) break;
    const opts = { secondDulleBeatsFirst: ctx.secondDulle && !(ctx.dulleExceptLast && trickNo === ctx.totalTricks), promoted };
    let card: Card;
    if (forced) {
      card = forced;
      forced = null;
    } else {
      const legal = legalCards(hand, plays.map((p) => p.card), ctx.scheme);
      card = policy(legal, plays, turn, parties, ctx, opts, strengthOrder);
    }
    hand.splice(hand.findIndex((c) => sameCard(c, card)), 1);
    plays.push({ seat: turn, card });
    if (plays.length === 4) {
      const w = plays[trickWinnerIndex(plays.map((p) => p.card), ctx.scheme, opts)]!.seat;
      const e = plays.reduce((a, p) => a + eyes(p.card), 0);
      if (parties[w] === myParty) mineEyes += e;
      plays = [];
      turn = w;
      trickNo++;
    } else turn = nextSeat(turn);
  }
  // Wert: Augen plus Bonus für das Erreichen der Gewinngrenze (Re 121, Kontra 120).
  const goal = myParty === 're' ? 121 : 120;
  return mineEyes + (mineEyes >= goal ? 40 : 0) + (mineEyes >= goal + 30 ? 10 : 0);
}

function policy(
  legal: Card[],
  plays: { seat: Seat; card: Card }[],
  me: Seat,
  parties: Party[],
  ctx: Ctx,
  opts: { secondDulleBeatsFirst: boolean; promoted: GameState['schweine'] },
  str: (c: Card) => number,
): Card {
  if (legal.length === 1) return legal[0]!;
  if (plays.length === 0) {
    const ace = legal.find((c) => !isTrump(c, ctx.scheme) && c.rank === 'A');
    if (ace) return ace;
    return legal.reduce((a, b) => (eyes(b) < eyes(a) || (eyes(b) === eyes(a) && str(b) < str(a)) ? b : a));
  }
  const cards = plays.map((p) => p.card);
  const wi = trickWinnerIndex(cards, ctx.scheme, opts);
  const partnerWins = parties[plays[wi]!.seat] === parties[me];
  if (partnerWins) {
    return legal.reduce((a, b) => {
      const va = eyes(a) - (str(a) >= 996 ? 20 : 0);
      const vb = eyes(b) - (str(b) >= 996 ? 20 : 0);
      return vb > va ? b : a;
    });
  }
  const winners = legal.filter((c) => trickWinnerIndex([...cards, c], ctx.scheme, opts) === cards.length);
  if (winners.length) return winners.reduce((a, b) => (str(b) < str(a) ? b : a));
  return legal.reduce((a, b) => (eyes(b) < eyes(a) || (eyes(b) === eyes(a) && str(b) < str(a)) ? b : a));
}
