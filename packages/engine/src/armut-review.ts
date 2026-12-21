import { type Card, type CardId, type Suit, SUITS, cardId, createDeck, parseCardId, sameCard, sameFace } from './cards.js';
import { applyAction, createGame } from './game.js';
import { openPlayoutValue } from './pimc.js';
import { createRng, shuffle } from './random.js';
import { isKreuzDame, isTrump } from './rules.js';
import { armutReturnVoids } from './simple-bot.js';
import { BOT_TUNING } from './smart-bot.js';
import { type GameState, type Seat, SEATS } from './types.js';

/** Bewertung der Karten, die der Mitnehmer einer Armut zurückgegeben hat. */
export interface ArmutReview {
  /** Tatsächlich zurückgegebene Karten. */
  returned: CardId[];
  /** Klar bessere Rückgabe; null, wenn die echte in Ordnung war. */
  best: CardId[] | null;
  /** Wie viel `best` im Schnitt mehr wert war (gleiches Maß wie `PlayReview.loss`), sonst 0. */
  loss: number;
  /** Fehlfarben, die man mit `best` nicht mehr auf der Hand hätte, mit der echten Rückgabe aber noch hatte. */
  frees: Suit[];
}

/** Nötiger Vorsprung für einen Vorschlag; gemessen mit `scripts/armut-review.ts`, siehe README. */
const ARMUT_MIN_LOSS = 20;

/**
 * Eine Verteilung, wie sie der Mitnehmer vor der Rückgabe für möglich halten muss: Der Arme hat nach dem
 * Abgeben keinen Trumpf mehr; wer eine Hochzeit gemeldet hatte, hält beide Kreuz Damen.
 */
function sampleWorld(s: GameState, seat: Seat, poor: Seat, given: readonly Card[], unseen: readonly Card[], rng: () => number): GameState | null {
  const pool = shuffle(unseen.slice(), rng);
  const take = (n: number, ok: (c: Card) => boolean) => {
    const got: Card[] = [];
    for (let i = 0; i < pool.length && got.length < n; ) {
      if (ok(pool[i]!)) got.push(pool.splice(i, 1)[0]!);
      else i++;
    }
    return got;
  };
  const hands: Card[][] = SEATS.map((x) => (x === seat ? s.hands[seat]!.slice() : []));
  hands[poor] = take(s.hands[poor]!.length, (c) => !isTrump(c, 'karo'));
  if (hands[poor]!.length < s.hands[poor]!.length) return null;
  const others = SEATS.filter((x) => x !== seat && x !== poor);
  const bride = others.find((x) => s.reservations[x]?.type === 'hochzeit');
  if (bride !== undefined) hands[bride] = take(2, isKreuzDame);
  for (const x of others) hands[x]!.push(...take(s.hands[x]!.length - hands[x]!.length, () => true));
  // Auch die Anfangshände passend zur Stichprobe: Regeln wie Schweine dürfen darauf schauen.
  const initialHands = SEATS.map((x) => (x === seat ? s.initialHands[seat]! : x === poor ? [...hands[poor]!, ...given] : hands[x]!.slice()));
  return { ...s, hands, initialHands };
}

/** Dieselben Karten, aber möglichst mit den Exemplaren aus `prefer` (die Anzeige vergleicht Kennungen). */
function preferCopies(cards: readonly Card[], hand: readonly Card[], prefer: readonly Card[]): Card[] {
  const free = [...prefer, ...hand.filter((h) => !prefer.some((p) => sameCard(p, h)))];
  return cards.map((c) => free.splice(free.findIndex((f) => sameFace(f, c)), 1)[0]!);
}

/**
 * Armut mitgenommen: Hätte die Rückgabe der starken Computer (`armutReturnVoids`: möglichst frei werden) im Schnitt
 * deutlich mehr gebracht? Blind gerechnet, nur mit dem Wissen des Mitnehmers in dem Moment; beide Rückgaben laufen
 * durch dieselben Verteilungen. Bewusst keine Suche über alle Rückgaben: Die Probespiele mit offenen Karten sind vor
 * dem ersten Stich zu ungenau und fanden auch zu guten Rückgaben Vorschläge, die ausgespielt nichts brachten.
 */
export function reviewArmutReturn(game: GameState, seat: Seat, samples = 400, minLoss = ARMUT_MIN_LOSS): ArmutReview | null {
  const at = game.actions.findIndex((a) => a.type === 'armut-return');
  const action = game.actions[at];
  if (action?.type !== 'armut-return' || action.seat !== seat) return null;
  let s = createGame(game.config, game.initialHands);
  for (const a of game.actions.slice(0, at)) s = applyAction(s, a);
  const c = s.contract;
  const give = game.actions.find((a) => a.type === 'armut-give');
  if (c?.type !== 'armut' || give?.type !== 'armut-give') return null;

  const hand = s.hands[seat]!;
  const given = give.cards.map(parseCardId);
  const returned = action.cards.map(parseCardId);
  const best = preferCopies(armutReturnVoids(s, hand, c.cardCount), hand, returned);
  const none: ArmutReview = { returned: action.cards.slice(), best: null, loss: 0, frees: [] };
  if (best.every((b) => returned.some((r) => sameCard(r, b)))) return none;

  const unseen = createDeck(s.config.rules.withNines).filter((x) => !hand.some((h) => sameCard(h, x)));
  const rng = createRng(4711);
  const opts = { special: BOT_TUNING.special, careful: BOT_TUNING.careful };
  const value = (world: GameState, cards: readonly Card[]) => openPlayoutValue(applyAction(world, { type: 'armut-return', seat, cards: cards.map(cardId) }), seat, opts);
  const diffs: number[] = [];
  for (let i = 0; i < samples * 3 && diffs.length < samples; i++) {
    const w = sampleWorld(s, seat, c.poor, given, unseen, rng);
    if (w) diffs.push(value(w, best) - value(w, returned));
  }
  if (diffs.length < 2) return none;
  const loss = diffs.reduce((a, d) => a + d, 0) / diffs.length;
  const error = Math.sqrt(diffs.reduce((a, d) => a + (d - loss) ** 2, 0) / (diffs.length - 1) / diffs.length);
  if (loss < minLoss || loss <= 2 * error) return none;
  const keeps = (suit: Suit, back: readonly Card[]) => hand.some((x) => x.suit === suit && !isTrump(x, 'karo') && !back.some((b) => sameCard(b, x)));
  return { returned: none.returned, best: best.map(cardId), loss, frees: SUITS.filter((x) => keeps(x, returned) && !keeps(x, best)) };
}
