/**
 * Bauernskat (auch Offiziersskat, Skat zu zweit): 2 Spieler, 32 Karten, keine Skat-Ablage, kein Reizen.
 * Jeder hat 8 Stapel aus einer verdeckten Karte mit einer offenen darauf. Gespielt wird nur mit offenen
 * Karten; ist die obere Karte eines Stapels gespielt, wird die untere nach dem Stich aufgedeckt.
 * Trumpf-, Stich- und Bedienregeln wie beim Skat.
 */
import { type Card, type CardId, type Suit, cardId, createDeck, parseCardId, sameCard, sumEyes } from './cards.js';
import { IllegalActionError, clone, createRng, pick, shuffle } from '@doppelkopf/core';
import { BASE_VALUE, legalCards, matadors, trickWinnerIndex } from './rules.js';

export type BauernSeat = 0 | 1;
export const BAUERN_SEATS: readonly BauernSeat[] = [0, 1];
export const otherBauernSeat = (s: BauernSeat): BauernSeat => (s === 0 ? 1 : 0);

export type BauernKind = Suit | 'grand' | 'null';

export interface BauernRules {
  /** Wertung: Spielwert wie beim Skat (Spitzen, Schneider ×2, Schwarz ×4, verloren doppelt) oder einfach (2/3/4 Punkte). */
  scoring: 'spielwert' | 'einfach';
  /** Vorhand darf passen; dann sagt der Geber an. */
  passen: boolean;
  /** Passen beide, wird Ramsch gespielt (sonst neu gegeben). Nur mit `passen`. */
  ramsch: boolean;
  /** Null als zusätzliche Ansage. */
  nullspiel: boolean;
  /** Der Gegenspieler darf vor der ersten Karte Kontra sagen, der Ansager Re. */
  kontra: boolean;
  /** Revanche: Nach dem Spiel darf man dieselben Karten mit vertauschten Seiten noch einmal verlangen (fehlt: aus). */
  rematch?: boolean;
}

/** Grundform: Vorhand sagt an, Kontra/Re erlaubt, Wertung nach Spielwert. */
export const BAUERN_RULES: BauernRules = { scoring: 'spielwert', passen: false, ramsch: false, nullspiel: false, kontra: true };

export interface BauernConfig {
  rules: BauernRules;
  dealer: BauernSeat;
}

/** Ein Stapel: verdeckte Karte unten, offene oben. */
export interface Stack {
  top: Card | null;
  bottom: Card | null;
  /** Die untere Karte ist aufgedeckt (nach dem Stich, in dem die obere gespielt wurde). */
  bottomOpen: boolean;
}

export interface BauernDeal {
  /** Je Sitz 8 verdeckte Karten (unten) und 8 offene Karten (oben), Stapel für Stapel. */
  hidden: Card[][];
  open: Card[][];
}

export type BauernAction =
  | { type: 'declare'; seat: BauernSeat; kind: BauernKind }
  | { type: 'pass'; seat: BauernSeat }
  | { type: 'kontra'; seat: BauernSeat; level: 'kontra' | 're' }
  | { type: 'play'; seat: BauernSeat; card: CardId };

export interface BauernPlay {
  seat: BauernSeat;
  card: Card;
}

export interface BauernTrick {
  leader: BauernSeat;
  plays: BauernPlay[];
  winner: BauernSeat;
  eyes: number;
}

export interface BauernResult {
  type: 'spiel' | 'ramsch' | 'eingepasst';
  declarer: BauernSeat | null;
  kind: BauernKind | 'ramsch' | null;
  won: boolean;
  eyes: [number, number];
  tricks: [number, number];
  matadors: number;
  schneider: boolean;
  schwarz: boolean;
  kontraFactor: number;
  /** Spielwert inklusive Kontra/Re (bei einfacher Wertung die Punkte des Gewinners). */
  value: number;
  /** Punkte je Sitz. */
  scores: [number, number];
}

export type BauernPhase = 'declare' | 'playing' | 'finished';

export interface BauernState {
  config: BauernConfig;
  initialDeal: BauernDeal;
  stacks: Stack[][];
  phase: BauernPhase;
  passed: BauernSeat[];
  declarer: BauernSeat | null;
  kind: BauernKind | 'ramsch' | null;
  kontra: ('kontra' | 're')[];
  tricks: BauernTrick[];
  currentTrick: { leader: BauernSeat; plays: BauernPlay[] } | null;
  turn: BauernSeat | null;
  result: BauernResult | null;
  actions: BauernAction[];
}

const fail = (msg: string): never => {
  throw new IllegalActionError(msg);
};

export const BAUERN_TRICKS = 16;
const KINDS: readonly BauernKind[] = ['kreuz', 'pik', 'herz', 'karo', 'grand', 'null'];

/** Mischt per Seed reproduzierbar und legt jedem Spieler 8 verdeckte und 8 offene Karten aus. */
export function dealBauern(seed: number): BauernDeal {
  const deck = shuffle(createDeck(), createRng(seed));
  return {
    hidden: [deck.slice(0, 8), deck.slice(8, 16)],
    open: [deck.slice(16, 24), deck.slice(24, 32)],
  };
}

export const defaultBauernConfig = (dealer: BauernSeat = 1, rules: BauernRules = BAUERN_RULES): BauernConfig => ({
  rules: clone(rules),
  dealer,
});

export const bauernVorhand = (s: Pick<BauernState, 'config'>): BauernSeat => otherBauernSeat(s.config.dealer);

export function createBauernGame(config: BauernConfig, deal: BauernDeal): BauernState {
  const ok = [deal.hidden, deal.open].every((side) => side.length === 2 && side.every((cs) => cs.length === 8));
  if (!ok) fail('Je Spieler werden 8 verdeckte und 8 offene Karten benötigt');
  if (new Set([...deal.hidden.flat(), ...deal.open.flat()].map(cardId)).size !== 32) fail('Die Karten müssen genau das Skatblatt ergeben');
  const stacks = BAUERN_SEATS.map((seat) =>
    deal.hidden[seat]!.map((bottom, i) => ({ top: deal.open[seat]![i]!, bottom, bottomOpen: false })),
  );
  return {
    config: clone(config),
    initialDeal: clone(deal),
    stacks: clone(stacks),
    phase: 'declare',
    passed: [],
    declarer: null,
    kind: null,
    kontra: [],
    tricks: [],
    currentTrick: null,
    turn: otherBauernSeat(config.dealer),
    result: null,
    actions: [],
  };
}

/** Karten, die der Spieler offen vor sich liegen hat. */
export function openCards(state: BauernState, seat: BauernSeat): Card[] {
  return state.stacks[seat]!.flatMap((st) => (st.top ? [st.top] : st.bottom && st.bottomOpen ? [st.bottom] : []));
}

/** Karten, die Vorhand vor der Ansage sieht: die ersten 4 offenen Karten (beim Austeilen zuerst gelegt). */
export const cardsBeforeDeclaration = (state: BauernState, seat: BauernSeat): Card[] =>
  state.initialDeal.open[seat]!.slice(0, 4);

const trickKind = (s: BauernState) => (s.kind === 'ramsch' ? 'ramsch' : s.kind!);

export function legalBauernPlays(state: BauernState): Card[] {
  if (state.phase !== 'playing' || state.turn === null || !state.currentTrick) return [];
  return legalCards(openCards(state, state.turn), state.currentTrick.plays.map((p) => p.card), trickKind(state));
}

export function legalBauernDeclarations(state: BauernState): BauernKind[] {
  if (state.phase !== 'declare') return [];
  return KINDS.filter((k) => k !== 'null' || state.config.rules.nullspiel);
}

export function legalBauernKontra(state: BauernState, seat: BauernSeat): ('kontra' | 're')[] {
  if (!state.config.rules.kontra || state.phase !== 'playing' || state.kind === 'ramsch') return [];
  if (state.tricks.length > 0 || (state.currentTrick?.plays.length ?? 0) > 0) return [];
  if (state.kontra.length === 0 && seat !== state.declarer) return ['kontra'];
  if (state.kontra.length === 1 && seat === state.declarer) return ['re'];
  return [];
}

export function applyBauernAction(state: BauernState, action: BauernAction): BauernState {
  const s = clone(state);
  switch (action.type) {
    case 'declare':
      declare(s, action.seat, action.kind);
      break;
    case 'pass':
      pass(s, action.seat);
      break;
    case 'kontra':
      if (!legalBauernKontra(s, action.seat).includes(action.level)) fail('Kontra/Re ist jetzt nicht möglich');
      s.kontra.push(action.level);
      break;
    case 'play':
      play(s, action.seat, parseCardId(action.card));
      break;
    default:
      fail('Unbekannte Aktion');
  }
  s.actions.push(clone(action));
  return s;
}

export const applyBauernActions = (state: BauernState, actions: readonly BauernAction[]): BauernState =>
  actions.reduce(applyBauernAction, state);

const checkTurn = (s: BauernState, seat: BauernSeat) => {
  if (s.turn !== seat) fail(`Spieler ${seat} ist nicht an der Reihe`);
};

function declare(s: BauernState, seat: BauernSeat, kind: BauernKind): void {
  if (s.phase !== 'declare') fail('Jetzt wird nicht angesagt');
  checkTurn(s, seat);
  if (!legalBauernDeclarations(s).includes(kind)) fail('Diese Ansage ist nicht erlaubt');
  s.declarer = seat;
  s.kind = kind;
  startPlay(s, seat);
}

function pass(s: BauernState, seat: BauernSeat): void {
  if (s.phase !== 'declare') fail('Jetzt wird nicht angesagt');
  checkTurn(s, seat);
  if (!s.config.rules.passen) fail('Passen ist nicht vereinbart');
  s.passed.push(seat);
  if (s.passed.length === 1) {
    s.turn = otherBauernSeat(seat);
    return;
  }
  if (s.config.rules.ramsch) {
    s.kind = 'ramsch';
    startPlay(s, bauernVorhand(s));
  } else {
    s.phase = 'finished';
    s.turn = null;
    s.result = {
      type: 'eingepasst',
      declarer: null,
      kind: null,
      won: false,
      eyes: [0, 0],
      tricks: [0, 0],
      matadors: 0,
      schneider: false,
      schwarz: false,
      kontraFactor: 1,
      value: 0,
      scores: [0, 0],
    };
  }
}

function startPlay(s: BauernState, leader: BauernSeat): void {
  s.phase = 'playing';
  s.turn = leader;
  s.currentTrick = { leader, plays: [] };
}

function play(s: BauernState, seat: BauernSeat, card: Card): void {
  if (s.phase !== 'playing') fail('Es werden gerade keine Karten gespielt');
  checkTurn(s, seat);
  const stack = s.stacks[seat]!.find((st) => (st.top ? sameCard(st.top, card) : st.bottomOpen && st.bottom && sameCard(st.bottom, card)));
  if (!stack) fail(`Spieler ${seat} hat die Karte ${cardId(card)} nicht offen liegen`);
  if (!legalBauernPlays(s).some((c) => sameCard(c, card))) fail('Bedienpflicht verletzt');
  if (stack!.top) stack!.top = null;
  else stack!.bottom = null;
  const trick = s.currentTrick!;
  trick.plays.push({ seat, card });
  if (trick.plays.length < 2) {
    s.turn = otherBauernSeat(seat);
    return;
  }
  const winner = trick.plays[trickWinnerIndex(trick.plays.map((p) => p.card), trickKind(s))]!.seat;
  s.tricks.push({ leader: trick.leader, plays: trick.plays, winner, eyes: sumEyes(trick.plays.map((p) => p.card)) });
  // Nach dem Stich werden freigespielte verdeckte Karten aufgedeckt.
  for (const st of s.stacks.flat()) if (!st.top && st.bottom) st.bottomOpen = true;
  const nullLost = s.kind === 'null' && winner === s.declarer;
  if (nullLost || s.tricks.length === BAUERN_TRICKS) {
    s.currentTrick = null;
    s.turn = null;
    s.phase = 'finished';
    s.result = scoreBauern(s);
  } else {
    s.currentTrick = { leader: winner, plays: [] };
    s.turn = winner;
  }
}

const NULL_VALUE = 23;

export function scoreBauern(state: BauernState): BauernResult {
  const eyes: [number, number] = [0, 0];
  const tricks: [number, number] = [0, 0];
  for (const t of state.tricks) {
    eyes[t.winner] += t.eyes;
    tricks[t.winner]++;
  }
  const kontraFactor = 2 ** state.kontra.length;
  const base = { eyes, tricks, kontraFactor };

  if (state.kind === 'ramsch') {
    // Wer mehr Augen hat, verliert sie; bei 60:60 niemand.
    const loser = eyes[0] === eyes[1] ? null : eyes[0] > eyes[1] ? 0 : 1;
    const scores: [number, number] = [0, 0];
    if (loser !== null) scores[loser] = -eyes[loser];
    return { ...base, type: 'ramsch', declarer: null, kind: 'ramsch', won: false, matadors: 0, schneider: false, schwarz: false, value: loser === null ? 0 : eyes[loser], scores };
  }

  const d = state.declarer!;
  const kind = state.kind as BauernKind;
  const scores: [number, number] = [0, 0];
  if (kind === 'null') {
    const won = tricks[d] === 0;
    const value = NULL_VALUE * kontraFactor;
    if (state.config.rules.scoring === 'einfach') scores[won ? d : otherBauernSeat(d)] = 2 * kontraFactor;
    else scores[d] = won ? value : -2 * value;
    return { ...base, type: 'spiel', declarer: d, kind, won, matadors: 0, schneider: false, schwarz: false, value, scores };
  }

  const won = eyes[d] >= 61;
  const loser = won ? otherBauernSeat(d) : d;
  const schwarz = tricks[loser] === 0;
  const schneider = schwarz || eyes[loser] <= 30;
  const all16 = [...state.initialDeal.hidden[d]!, ...state.initialDeal.open[d]!];
  const m = matadors(all16, kind);
  if (state.config.rules.scoring === 'einfach') {
    if (eyes[0] === 60) {
      scores[0] = kontraFactor;
      scores[1] = kontraFactor;
    } else scores[won ? d : otherBauernSeat(d)] = (schwarz ? 4 : schneider ? 3 : 2) * kontraFactor;
    return { ...base, type: 'spiel', declarer: d, kind, won, matadors: m, schneider, schwarz, value: Math.max(...scores), scores };
  }
  const value = (Math.abs(m) + 1) * BASE_VALUE[kind] * (schwarz ? 4 : schneider ? 2 : 1) * kontraFactor;
  scores[d] = won ? value : -2 * value;
  return { ...base, type: 'spiel', declarer: d, kind, won, matadors: m, schneider, schwarz, value, scores };
}

// ---------------------------------------------------------------------------
// Spielbericht und Zufallsbot
// ---------------------------------------------------------------------------

export interface BauernReport {
  formatVersion: 1;
  game: 'bauernskat';
  meta: Record<string, string | number | boolean | null>;
  config: BauernConfig;
  hidden: string[][];
  open: string[][];
  actions: BauernAction[];
  result: BauernResult;
}

export function createBauernReport(state: BauernState, meta: BauernReport['meta'] = {}): BauernReport {
  if (state.phase !== 'finished' || !state.result) throw new Error('Ein Spielbericht kann nur für ein beendetes Spiel erstellt werden');
  return clone({
    formatVersion: 1 as const,
    game: 'bauernskat' as const,
    meta,
    config: state.config,
    hidden: state.initialDeal.hidden.map((cs) => cs.map(cardId)),
    open: state.initialDeal.open.map((cs) => cs.map(cardId)),
    actions: state.actions,
    result: state.result,
  });
}

export function replayBauernReport(report: BauernReport): BauernState {
  if (report.formatVersion !== 1 || report.game !== 'bauernskat') throw new Error('Unbekannter Spielbericht');
  const deal = { hidden: report.hidden.map((cs) => cs.map(parseCardId)), open: report.open.map((cs) => cs.map(parseCardId)) };
  const state = applyBauernActions(createBauernGame(report.config, deal), report.actions);
  if (state.phase !== 'finished' || JSON.stringify(state.result) !== JSON.stringify(report.result)) {
    throw new Error('Der Spielbericht ist inkonsistent: Nachspielen ergibt ein anderes Ergebnis');
  }
  return state;
}

/** Zufallsspieler für Bauernskat: wählt nur erlaubte Aktionen. */
export function randomBauernAction(state: BauernState, rng: () => number, opts: { passRate?: number; kontraRate?: number } = {}): BauernAction | null {
  const { passRate = 0.2, kontraRate = 0.1 } = opts;
  const seat = state.turn;
  if (seat === null) return null;
  if (state.phase === 'declare') {
    if (state.config.rules.passen && rng() < passRate) return { type: 'pass', seat };
    return { type: 'declare', seat, kind: pick(legalBauernDeclarations(state), rng) };
  }
  if (state.phase !== 'playing') return null;
  for (const s of BAUERN_SEATS) {
    const k = legalBauernKontra(state, s);
    if (k.length > 0 && rng() < kontraRate) return { type: 'kontra', seat: s, level: k[0]! };
  }
  return { type: 'play', seat, card: cardId(pick(legalBauernPlays(state), rng)) };
}

/** Stelle der Karte, die im laufenden Stich vorn liegt (null: noch keine Karte). */
export const bauernWinningIndex = (s: BauernState): number | null => (s.currentTrick?.plays.length ? trickWinnerIndex(s.currentTrick.plays.map((p) => p.card), trickKind(s)) : null);
