import { IllegalActionError } from '@doppelkopf/core';
import { type Card, type CardId, cardId, createDeck, parseCardId, sameCard, sumEyes } from './cards.js';
import { type SkatFormat, type SkatVariant, FORMATS, formatOf } from './format.js';
import { legalCalls, partnerOf } from './partner.js';
import { createRng, shuffle } from './random.js';
import { bidValuesOf, legalCards, nullValue, trickWinnerIndex } from './rules.js';
import { eingepasstResult, scoreGame } from './scoring.js';
import {
  type Declaration,
  type GameAction,
  type GameConfig,
  type GameState,
  type KontraLevel,
  type Seat,
  DEFAULT_RULES,
  KONTRA_LEVELS,
} from './types.js';

export { IllegalActionError };

const fail = (msg: string): never => {
  throw new IllegalActionError(msg);
};

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Karten je Spieler und Stiche je Spiel im normalen Skat. */
export const HAND_SIZE = 10;
export const TRICKS_PER_GAME = 10;

/**
 * Mischt per Seed reproduzierbar und gibt die Karten aus (normal je 10 an 3 Spieler); die letzten bilden den Skat.
 */
export function dealCards(seed: number, variant: SkatVariant = 'normal'): { hands: Card[][]; skat: Card[] } {
  const f = FORMATS[variant];
  const deck = shuffle(createDeck(f.suits), createRng(seed));
  const n = f.players * f.handSize;
  return { hands: Array.from({ length: f.players }, (_, s) => deck.slice(s * f.handSize, (s + 1) * f.handSize)), skat: deck.slice(n) };
}

export const defaultConfig = (dealer: Seat = 0, rules = DEFAULT_RULES, variant: SkatVariant = 'normal'): GameConfig => ({
  rules: clone(rules),
  dealer,
  tableSize: variant === 'normal' ? 3 : 5,
  bockFactor: 1,
  forceRamsch: false,
  ...(variant === 'normal' ? {} : { variant }),
});

/** Aktive Spieler eines Spiels. */
export const playersOf = (s: Pick<GameState, 'config'>): number => formatOf(s).players;
const next = (s: Pick<GameState, 'config'>, seat: Seat): Seat => (seat + 1) % playersOf(s);

export const vorhandOf = (s: Pick<GameState, 'config'>): Seat => next(s, s.config.dealer);
export const mittelhandOf = (s: Pick<GameState, 'config'>): Seat => next(s, vorhandOf(s));
export const hinterhandOf = (s: Pick<GameState, 'config'>): Seat => s.config.dealer;
/** Der k-te Spieler ab Vorhand (0 = Vorhand). */
export const seatFromVorhand = (s: Pick<GameState, 'config'>, k: number): Seat => (vorhandOf(s) + k) % playersOf(s);

/** Erstellt ein neues Spiel mit gegebenen Händen und Skat. */
export function createGame(config: GameConfig, hands: readonly (readonly Card[])[], skat: readonly Card[]): GameState {
  const f = formatOf(config);
  if (hands.length !== f.players || hands.some((h) => h.length !== f.handSize) || skat.length !== f.skatSize) {
    fail(`Es werden ${f.players} Hände zu je ${f.handSize} Karten und ${f.skatSize} Karten Skat benötigt`);
  }
  const all = new Set([...hands.flat(), ...skat].map(cardId));
  const deck = createDeck(f.suits).map(cardId);
  if (all.size !== deck.length || deck.some((id) => !all.has(id))) fail(`Hände und Skat müssen genau die ${deck.length} Karten des Blatts enthalten`);
  const vh = (config.dealer + 1) % f.players;
  const mh = (vh + 1) % f.players;
  const state: GameState = {
    config: clone(config),
    initialHands: clone(hands as Card[][]),
    initialSkat: clone(skat as Card[]),
    hands: clone(hands as Card[][]),
    skat: clone(skat as Card[]),
    phase: 'bidding',
    bidding: { sayer: mh, listener: vh, value: 0, stage: 1, sayerIndex: 1, awaitingAnswer: false, passed: [], reached: hands.map(() => 0) },
    soloist: null,
    bid: 0,
    pickedUp: false,
    discarded: [],
    declaration: null,
    kind: null,
    kontra: [],
    schieben: [],
    tricks: [],
    currentTrick: null,
    turn: mh,
    result: null,
    actions: [],
  };
  if (config.forceRamsch) startRamsch(state);
  return state;
}

/** Wendet eine Aktion an und liefert den neuen Zustand. Der alte Zustand bleibt unverändert. */
export function applyAction(state: GameState, action: GameAction): GameState {
  const s = clone(state);
  switch (action.type) {
    case 'bid':
      bid(s, action.seat, action.value);
      break;
    case 'hold':
      hold(s, action.seat);
      break;
    case 'pass':
      pass(s, action.seat);
      break;
    case 'pickup':
      pickup(s, action.seat);
      break;
    case 'schieben':
      schiebenUnseen(s, action.seat);
      break;
    case 'discard':
      discard(s, action.seat, action.cards);
      break;
    case 'declare':
      declare(s, action.seat, action.declaration);
      break;
    case 'kontra':
      kontra(s, action.seat, action.level);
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

export function applyActions(state: GameState, actions: readonly GameAction[]): GameState {
  return actions.reduce(applyAction, state);
}

const checkTurn = (s: GameState, seat: Seat) => {
  if (s.turn !== seat) fail(`Spieler ${seat} ist nicht an der Reihe`);
};

// ---------------------------------------------------------------------------
// Reizen
// ---------------------------------------------------------------------------

/** Reizwerte, die der Spieler am Zug jetzt sagen darf (leer, wenn er nicht sagen, sondern antworten muss). */
export function legalBids(state: GameState): number[] {
  const b = state.bidding;
  if (state.phase !== 'bidding' || b.awaitingAnswer) return [];
  const values = bidValuesOf(formatOf(state));
  if (b.stage === 3) return values.slice();
  return values.filter((v) => v > b.value);
}

function bid(s: GameState, seat: Seat, value: number): void {
  if (s.phase !== 'bidding') fail('Es wird nicht gereizt');
  checkTurn(s, seat);
  const b = s.bidding;
  if (b.awaitingAnswer) fail('Erst muss der Hörende antworten');
  if (!legalBids(s).includes(value)) fail(`Ungültiger Reizwert ${value}`);
  b.reached[seat] = Math.max(b.reached[seat]!, value);
  if (b.stage === 3) {
    // Vorhand spielt nach zweimal Passe selbst.
    b.value = value;
    win(s, seat);
    return;
  }
  b.value = value;
  b.awaitingAnswer = true;
  s.turn = b.listener;
}

function hold(s: GameState, seat: Seat): void {
  if (s.phase !== 'bidding' || !s.bidding.awaitingAnswer) fail('Gerade ist nichts zu halten');
  checkTurn(s, seat);
  const b = s.bidding;
  b.reached[seat] = Math.max(b.reached[seat]!, b.value);
  b.awaitingAnswer = false;
  s.turn = b.sayer;
}

function pass(s: GameState, seat: Seat): void {
  if (s.phase !== 'bidding') fail('Es wird nicht gereizt');
  checkTurn(s, seat);
  const b = s.bidding;
  b.passed.push(seat);
  if (b.stage === 3) {
    allPassed(s);
    return;
  }
  const winner = b.awaitingAnswer ? b.sayer! : b.listener;
  b.awaitingAnswer = false;
  // Der nächste Spieler ab Vorhand sagt dem bisherigen Gewinner (normal: Hinterhand nach Mittelhand).
  const k = (b.sayerIndex ?? b.stage) + 1;
  if (k < playersOf(s)) {
    b.stage = 2;
    b.sayerIndex = k;
    b.sayer = seatFromVorhand(s, k);
    b.listener = winner;
    s.turn = b.sayer;
    return;
  }
  if (b.value > 0) {
    win(s, winner);
    return;
  }
  // Niemand hat gereizt: Vorhand darf noch selbst spielen.
  b.stage = 3;
  b.sayer = vorhandOf(s);
  b.listener = vorhandOf(s);
  s.turn = vorhandOf(s);
}

function win(s: GameState, seat: Seat): void {
  s.soloist = seat;
  s.bid = s.bidding.value;
  s.bidding.sayer = null;
  s.phase = 'skat';
  s.turn = seat;
}

function allPassed(s: GameState): void {
  if (s.config.rules.ramsch) startRamsch(s);
  else {
    s.phase = 'finished';
    s.turn = null;
    s.result = eingepasstResult(s);
  }
}

function startRamsch(s: GameState): void {
  s.kind = 'ramsch';
  s.bidding.sayer = null;
  if (s.config.rules.schieberamsch) {
    s.phase = 'schieben';
    s.turn = vorhandOf(s);
  } else startPlay(s);
}

// ---------------------------------------------------------------------------
// Schieberamsch
// ---------------------------------------------------------------------------

/** Wenn jeder einmal dran war (Vorhand, Mittelhand, Hinterhand …), beginnt das Spiel. */
function nextSchieber(s: GameState): void {
  if (s.schieben.length === playersOf(s)) startPlay(s);
  else {
    s.phase = 'schieben';
    s.turn = next(s, s.turn!);
  }
}

function schiebenUnseen(s: GameState, seat: Seat): void {
  if (s.phase !== 'schieben') fail('Jetzt wird nicht geschoben');
  checkTurn(s, seat);
  s.schieben.push({ seat, geschoben: false });
  nextSchieber(s);
}

/** Karten, die beim Schieberamsch weitergeschoben werden dürfen. */
export function canSchieben(state: GameState, card: Card): boolean {
  return state.config.rules.schiebenBuben || card.rank !== 'B';
}

// ---------------------------------------------------------------------------
// Skat, Drücken, Ansage
// ---------------------------------------------------------------------------

function pickup(s: GameState, seat: Seat): void {
  if (s.phase !== 'skat' && s.phase !== 'schieben') fail('Der Skat kann jetzt nicht aufgenommen werden');
  checkTurn(s, seat);
  s.hands[seat]!.push(...s.skat);
  s.skat = [];
  if (s.phase === 'skat') s.pickedUp = true;
  s.phase = 'discard';
}

function discard(s: GameState, seat: Seat, ids: readonly CardId[]): void {
  if (s.phase !== 'discard') fail('Jetzt wird nicht gedrückt');
  checkTurn(s, seat);
  const size = formatOf(s).skatSize;
  if (ids.length !== size || new Set(ids).size !== size) fail(size === 2 ? 'Es müssen genau zwei verschiedene Karten gedrückt werden' : `Es müssen genau ${size} verschiedene Karten gedrückt werden`);
  const hand = s.hands[seat]!;
  const ramsch = s.kind === 'ramsch';
  const cards = ids.map((id) => {
    const card = parseCardId(id);
    if (!hand.some((c) => sameCard(c, card))) fail(`Spieler ${seat} hat die Karte ${id} nicht`);
    if (ramsch && !canSchieben(s, card)) fail('Buben dürfen nicht geschoben werden');
    return card;
  });
  for (const card of cards) hand.splice(hand.findIndex((c) => sameCard(c, card)), 1);
  if (ramsch) {
    s.skat = cards;
    s.schieben.push({ seat, geschoben: true });
    nextSchieber(s);
    return;
  }
  s.discarded.push(...cards);
  s.phase = 'declare';
}

/** Prüft eine Ansage. Liefert einen Fehlertext oder null. */
export function checkDeclaration(state: GameState, seat: Seat, d: Declaration): string | null {
  if (state.phase !== 'skat' && state.phase !== 'declare') return 'Jetzt wird nicht angesagt';
  if (state.turn !== seat) return `Spieler ${seat} ist nicht an der Reihe`;
  if (d.hand !== (state.phase === 'skat')) return d.hand ? 'Der Skat wurde schon aufgenommen' : 'Ohne Skat aufzunehmen ist es ein Handspiel';
  if (d.ruf !== undefined && !legalCalls(state, seat, d).includes(d.ruf)) return 'Dieses Ass kann nicht gerufen werden';
  if (d.kind === 'null') {
    if (d.schneider || d.schwarz) return 'Beim Null gibt es kein Schneider oder Schwarz';
    if (nullValue(d) < state.bid) return `Überreizt: dieses Nullspiel ist nur ${nullValue(d)} wert`;
    return null;
  }
  if (d.kind !== 'grand' && !formatOf(state).suits.includes(d.kind)) return 'Unbekannte Spielart';
  if ((d.schneider || d.schwarz || d.ouvert) && !d.hand) return 'Schneider, Schwarz und Ouvert nur beim Handspiel';
  if (d.schwarz && !d.schneider) return 'Schwarz angesagt schließt Schneider angesagt ein';
  if (d.ouvert && !d.schwarz) return 'Ouvert schließt Schwarz angesagt ein';
  return null;
}

function declare(s: GameState, seat: Seat, d: Declaration): void {
  const err = checkDeclaration(s, seat, d);
  if (err) fail(err);
  if (d.hand) {
    s.discarded = s.skat;
    s.skat = [];
  }
  s.declaration = { kind: d.kind, hand: d.hand, schneider: d.schneider, schwarz: d.schwarz, ouvert: d.ouvert, ...(d.ruf ? { ruf: d.ruf } : {}) };
  s.kind = d.kind;
  startPlay(s);
}

function startPlay(s: GameState): void {
  s.phase = 'playing';
  const leader = vorhandOf(s);
  s.turn = leader;
  s.currentTrick = { leader, plays: [] };
}

// ---------------------------------------------------------------------------
// Kontra/Re
// ---------------------------------------------------------------------------

const cardsPlayed = (s: GameState) => s.tricks.length * playersOf(s) + (s.currentTrick?.plays.length ?? 0);
const hasPlayed = (s: GameState, seat: Seat) =>
  s.tricks.some((t) => t.plays.some((p) => p.seat === seat)) || (s.currentTrick?.plays.some((p) => p.seat === seat) ?? false);

/** Prüft Kontra/Re. Liefert einen Fehlertext oder null. */
export function checkKontra(state: GameState, seat: Seat, level: KontraLevel): string | null {
  const rules = state.config.rules;
  if (!rules.kontra) return 'Kontra ist nicht vereinbart';
  if (state.phase !== 'playing' || state.kind === 'ramsch') return 'Kontra nur während eines Spiels mit Alleinspieler';
  const i = state.kontra.length;
  if (KONTRA_LEVELS[i] !== level) return 'Diese Stufe ist jetzt nicht möglich';
  if (i >= (rules.kontraMax === 're' ? 2 : 4)) return 'Höher wird nicht gesteigert';
  const defenderTurn = i % 2 === 0;
  // Der Partner gehört nicht zu den Gegenspielern; Re sagt nur der Alleinspieler selbst.
  if (defenderTurn && seat === partnerOf(state)) return 'Nur Gegenspieler steigern hier';
  if ((seat !== state.soloist) !== defenderTurn) return defenderTurn ? 'Nur Gegenspieler steigern hier' : 'Nur der Alleinspieler steigert hier';
  const min = bidValuesOf(formatOf(state))[0]!;
  if (level === 'kontra' && rules.kontraWho === 'gereizt' && state.bidding.reached[seat]! < min) {
    return `Kontra nur, wer mindestens ${min} gereizt hat`;
  }
  const late = rules.kontraUntil === 'erste-karte' ? cardsPlayed(state) > 0 : hasPlayed(state, seat);
  if (late) return 'Die Frist für Kontra/Re ist abgelaufen';
  return null;
}

export function legalKontra(state: GameState, seat: Seat): KontraLevel[] {
  return KONTRA_LEVELS.filter((l) => checkKontra(state, seat, l) === null);
}

function kontra(s: GameState, seat: Seat, level: KontraLevel): void {
  const err = checkKontra(s, seat, level);
  if (err) fail(err);
  s.kontra.push({ seat, level });
}

export const kontraFactor = (s: Pick<GameState, 'kontra'>): number => 2 ** s.kontra.length;

// ---------------------------------------------------------------------------
// Kartenspiel
// ---------------------------------------------------------------------------

/** Karten, die der Spieler am Zug jetzt legen darf. */
export function legalPlays(state: GameState): Card[] {
  if (state.phase !== 'playing' || state.turn === null || !state.currentTrick || !state.kind) return [];
  return legalCards(state.hands[state.turn]!, state.currentTrick.plays.map((p) => p.card), state.kind);
}

/** Index der Karte, die den laufenden Stich gerade gewinnen würde, oder null bei leerem Stich. */
export function currentWinningPlayIndex(state: GameState): number | null {
  const plays = state.currentTrick?.plays ?? [];
  if (plays.length === 0 || !state.kind) return null;
  return trickWinnerIndex(plays.map((p) => p.card), state.kind);
}

function play(s: GameState, seat: Seat, card: Card): void {
  if (s.phase !== 'playing') fail('Es werden gerade keine Karten gespielt');
  checkTurn(s, seat);
  const hand = s.hands[seat]!;
  const idx = hand.findIndex((c) => sameCard(c, card));
  if (idx < 0) fail(`Spieler ${seat} hat die Karte ${cardId(card)} nicht`);
  if (!legalPlays(s).some((c) => sameCard(c, card))) fail('Bedienpflicht verletzt');
  hand.splice(idx, 1);
  const trick = s.currentTrick!;
  trick.plays.push({ seat, card });
  if (trick.plays.length < playersOf(s)) {
    s.turn = next(s, seat);
    return;
  }
  const winner = trick.plays[currentWinningPlayIndex(s)!]!.seat;
  s.tricks.push({ leader: trick.leader, plays: trick.plays, winner, eyes: sumEyes(trick.plays.map((p) => p.card)) });
  // Null ist verloren, sobald der Alleinspieler einen Stich bekommt.
  const nullLost = s.kind === 'null' && winner === s.soloist;
  if (nullLost || s.tricks.length === formatOf(s).handSize) {
    s.currentTrick = null;
    s.turn = null;
    s.phase = 'finished';
    s.result = scoreGame(s);
  } else {
    s.currentTrick = { leader: winner, plays: [] };
    s.turn = winner;
  }
}

export function cardsOf(state: GameState, seat: Seat): CardId[] {
  return state.hands[seat]!.map(cardId);
}

/** Spielarten eines Formats in Reizfolge: Farben, Grand, Null. */
export const kindsOf = (f: SkatFormat): Declaration['kind'][] => [...f.suits, 'grand', 'null'];

/** Alle Ansagen, die der Alleinspieler jetzt machen darf. */
export function legalDeclarations(state: GameState): Declaration[] {
  if (state.turn === null) return [];
  const hand = state.phase === 'skat';
  const out: Declaration[] = [];
  for (const kind of kindsOf(formatOf(state))) {
    for (const [schneider, schwarz, ouvert] of [
      [false, false, false],
      [true, false, false],
      [true, true, false],
      [true, true, true],
      [false, false, true],
    ] as const) {
      const d: Declaration = { kind, hand, schneider, schwarz, ouvert };
      if (checkDeclaration(state, state.turn, d) !== null) continue;
      out.push(d);
      for (const ruf of legalCalls(state, state.turn, d)) out.push({ ...d, ruf });
    }
  }
  return out;
}
