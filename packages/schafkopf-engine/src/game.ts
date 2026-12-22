import { IllegalActionError, createRng, shuffle } from '@doppelkopf/core';
import { type Card, cardId, createDeck, sameCard } from '@doppelkopf/skat-engine';
import { calledAce, followSuit, legalCards, legalContracts, modeOf, sameContract, sumEyes, winningIndex } from './rules.js';
import { scoreGame } from './scoring.js';
import { type Contract, type GameAction, type GameConfig, type GameState, type KontraLevel, type RuleSet, type Seat, DEFAULT_RULES, HAND_SIZE, PLAYERS, SEATS, nextSeat } from './types.js';

export const defaultConfig = (dealer: Seat, rules: RuleSet = DEFAULT_RULES): GameConfig => ({ rules, dealer });

/** Mischt und gibt jedem acht Karten. */
export function dealCards(seed: number): Card[][] {
  const deck = shuffle(createDeck(), createRng(seed));
  return SEATS.map((s) => deck.slice(s * HAND_SIZE, (s + 1) * HAND_SIZE));
}

export function createGame(config: GameConfig, hands: readonly (readonly Card[])[]): GameState {
  if (hands.length !== PLAYERS || hands.some((h) => h.length !== HAND_SIZE) || new Set(hands.flat().map(cardId)).size !== PLAYERS * HAND_SIZE)
    throw new Error('Schafkopf braucht vier Hände mit je acht verschiedenen Karten');
  return {
    config,
    initialHands: hands.map((h) => h.slice()),
    hands: hands.map((h) => h.slice()),
    phase: 'bidding',
    passed: [],
    contract: null,
    declarer: null,
    ramsch: false,
    called: false,
    kontra: [],
    tricks: [],
    currentTrick: null,
    turn: nextSeat(config.dealer),
    result: null,
    actions: [],
  };
}

export const forehandOf = (g: Pick<GameState, 'config'>): Seat => nextSeat(g.config.dealer);

export function legalPlays(g: GameState): Card[] {
  if (g.phase !== 'playing' || g.turn === null) return [];
  return legalCards(g.hands[g.turn]!, g.currentTrick?.plays[0]?.card ?? null, g.contract, g.called);
}

/** Ansagen des Spielers am Zug, die das bisher höchste Spiel überbieten. */
export function legalDeclarations(g: GameState): Contract[] {
  if (g.phase !== 'bidding' || g.turn === null) return [];
  return legalContracts(g.hands[g.turn]!, g.config.rules, g.contract);
}

/**
 * Kontra: ein Gegner der Spielerpartei, solange er noch alle Karten hat. Re: Spieler oder Partner, bis sie nach dem
 * Kontra selbst wieder eine Karte legen. Der Partner verrät sich damit.
 */
export function legalKontra(g: GameState, seat: Seat): KontraLevel[] {
  if (g.phase !== 'playing' || g.ramsch || !g.config.rules.kontra || !SEATS.includes(seat)) return [];
  const ace = calledAce(g.contract);
  const own = [...g.hands[seat]!, ...[...g.tricks, ...(g.currentTrick ? [g.currentTrick] : [])].flatMap((t) => t.plays.filter((p) => p.seat === seat).map((p) => p.card))];
  const party = seat === g.declarer || (!!ace && own.some((c) => sameCard(c, ace)));
  if (g.kontra.length === 0) return !party && g.hands[seat]!.length === HAND_SIZE ? ['kontra'] : [];
  if (g.kontra.length > 1 || !party) return [];
  const since = g.actions.slice(g.actions.findIndex((a) => a.type === 'kontra'));
  return since.some((a) => a.type === 'play' && a.seat === seat) ? [] : ['re'];
}

/** Stelle der Karte, die im laufenden Stich vorn liegt. */
export function currentWinningIndex(g: GameState): number | null {
  const plays = g.currentTrick?.plays ?? [];
  return plays.length ? winningIndex(plays.map((p) => p.card), modeOf(g.contract)) : null;
}

const finish = (g: GameState): GameState => ({ ...g, phase: 'finished', turn: null, currentTrick: null, result: scoreGame(g) });

function afterBid(g: GameState): GameState {
  const seat = g.turn!;
  if (seat !== g.config.dealer) return { ...g, turn: nextSeat(seat) };
  const lead = forehandOf(g);
  const play: GameState = { ...g, phase: 'playing', turn: lead, currentTrick: { leader: lead, plays: [] } };
  if (g.contract) return play;
  return g.config.rules.allPass === 'ramsch' ? { ...play, ramsch: true } : finish(g);
}

/** Führt eine Aktion aus und liefert den neuen Zustand; unerlaubte Aktionen werfen `IllegalActionError`. */
export function applyAction(g: GameState, a: GameAction): GameState {
  const base = { ...g, actions: [...g.actions, a] };
  if (a.type === 'kontra') {
    if (!legalKontra(g, a.seat).includes(a.level)) throw new IllegalActionError(`${a.level === 're' ? 'Re' : 'Kontra'} ist hier nicht erlaubt`);
    return { ...base, kontra: [...g.kontra, { seat: a.seat, level: a.level }] };
  }
  if (g.turn === null || a.seat !== g.turn) throw new IllegalActionError('Dieser Spieler ist nicht am Zug');
  switch (a.type) {
    case 'pass':
      if (g.phase !== 'bidding') throw new IllegalActionError('Jetzt wird nicht angesagt');
      return afterBid({ ...base, passed: [...g.passed, a.seat] });
    case 'declare': {
      const c = a.contract && legalDeclarations(g).find((x) => sameContract(x, a.contract));
      if (!c) throw new IllegalActionError('Diese Ansage ist nicht erlaubt');
      return afterBid({ ...base, contract: c, declarer: a.seat });
    }
    case 'play': {
      const card = legalPlays(g).find((c) => cardId(c) === a.card);
      if (!card) throw new IllegalActionError(`Karte ${String(a.card)} ist nicht erlaubt`);
      return playCard(base, a.seat, card);
    }
    default:
      throw new IllegalActionError('Unbekannte Aktion');
  }
}

function playCard(g: GameState, seat: Seat, card: Card): GameState {
  const mode = modeOf(g.contract);
  const hands = g.hands.map((h, s) => (s === seat ? h.filter((c) => !sameCard(c, card)) : h));
  const trick = { ...g.currentTrick!, plays: [...g.currentTrick!.plays, { seat, card }] };
  if (trick.plays.length < PLAYERS) return { ...g, hands, currentTrick: trick, turn: nextSeat(seat) };
  // Erst nach dem Stich ist das gerufene Ass frei: Im Stich selbst muss es noch fallen.
  const called = g.called || (g.contract?.type === 'ruf' && followSuit(trick.plays[0]!.card, mode) === g.contract.suit);
  const cards = trick.plays.map((p) => p.card);
  const winner = trick.plays[winningIndex(cards, mode)]!.seat;
  const next: GameState = { ...g, hands, called, tricks: [...g.tricks, { ...trick, winner, eyes: sumEyes(cards) }], currentTrick: { leader: winner, plays: [] }, turn: winner };
  return next.tricks.length === HAND_SIZE ? finish(next) : next;
}
