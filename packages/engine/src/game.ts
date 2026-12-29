import { IllegalActionError, clone, createRng, shuffle } from '@doppelkopf/core';
import { type Card, type CardId, type Rank, cardId, createDeck, parseCardId, sameCard, sumEyes, sameFace } from './cards.js';
import { type SoloKind, type TrumpScheme, SOLO_KINDS, isKreuzDame, isPikDame, isTrump, legalCards, trickWinnerIndex, trumpIndex, isKaroAss } from './rules.js';
import { abortedResult, noGameResult, partyLevel, revokeValue, scoreGame, withAccusations } from './scoring.js';
import {
  type AccuseSuit,
  ACCUSE_SUITS,
  type AnnouncementLevel,
  type Contract,
  type GameAction,
  type GameConfig,
  type GameState,
  type Party,
  type Play,
  type Reservation,
  type RuleSet,
  type Schwein,
  type Seat,
  SCHWEIN_LEVELS,
  HOCHZEIT_FINDINGS,
  type HochzeitFinding,
  DEFAULT_RULES,
  ANNOUNCEMENT_LEVELS,
  SEATS,
  levelIndex,
  nextSeat,
  otherParty,
} from './types.js';

export { IllegalActionError };

const fail = (msg: string): never => {
  throw new IllegalActionError(msg);
};

/** Karten je Spieler und damit Anzahl der Stiche: 12 mit Neunen, 10 ohne. */
export const handSizeFor = (rules: RuleSet): number => (rules.withNines ? 12 : 10);

/** Anzahl der Stiche dieses Spiels. */
export const tricksPerGame = (state: GameState): number => handSizeFor(state.config.rules);

/** Mischt zufällig, aber per Seed reproduzierbar, und gibt jedem der 4 Spieler gleich viele Karten. */
export function dealHands(seed: number, rules: RuleSet = DEFAULT_RULES): Card[][] {
  const n = handSizeFor(rules);
  const deck = shuffle(createDeck(rules.withNines), createRng(seed));
  return SEATS.map((s) => deck.slice(s * n, s * n + n));
}

export const defaultConfig = (dealer: Seat = 0, rules: RuleSet = DEFAULT_RULES): GameConfig => ({
  rules: { ...rules },
  dealer,
  owesPflichtsolo: [true, true, true, true],
  forcedSoloist: null,
});

/** Erstellt ein neues Spiel mit gegebenen Händen. */
export function createGame(config: GameConfig, hands: readonly (readonly Card[])[]): GameState {
  const n = handSizeFor(config.rules);
  if (hands.length !== 4 || hands.some((h) => h.length !== n)) fail(`Es werden 4 Hände zu je ${n} Karten benötigt`);
  const all = new Set(hands.flat().map(cardId));
  const deck = createDeck(config.rules.withNines).map(cardId);
  if (all.size !== deck.length || deck.some((id) => !all.has(id))) {
    fail(`Die Hände müssen genau die ${deck.length} Karten des Blatts enthalten`);
  }
  const vorhand = nextSeat(config.dealer);
  return {
    config: clone(config),
    initialHands: clone(hands as Card[][]),
    hands: clone(hands as Card[][]),
    phase: 'reservations',
    reservations: [null, null, null, null],
    contract: null,
    armutCards: null,
    schweine: [],
    parties: [null, null, null, null],
    tricks: [],
    currentTrick: null,
    turn: config.forcedSoloist ?? vorhand,
    announcements: [],
    result: null,
    actions: [],
  };
}

export const vorhandOf = (state: GameState): Seat => nextSeat(state.config.dealer);

export function trumpScheme(state: GameState): TrumpScheme {
  const c = state.contract;
  return c?.type === 'solo' ? c.kind : 'karo';
}

/** Kopie zum Weiterspielen: Neu sind nur die Teile, die `applyAction` verändert, der Rest (Regeln, Stiche, Karten) wird geteilt. */
const copyState = (s: GameState): GameState => ({
  ...s,
  hands: s.hands.map((h) => h.slice()),
  reservations: s.reservations.slice(),
  contract: s.contract && { ...s.contract },
  tricks: s.tricks.slice(),
  currentTrick: s.currentTrick && { ...s.currentTrick, plays: s.currentTrick.plays.slice() },
  announcements: s.announcements.slice(),
  ...(s.revokes ? { revokes: s.revokes.slice() } : {}),
  ...(s.accusations ? { accusations: s.accusations.slice() } : {}),
  actions: s.actions.slice(),
});

/** Wendet eine Aktion an und liefert den neuen Zustand. Der alte Zustand bleibt unverändert. */
export function applyAction(state: GameState, action: GameAction): GameState {
  const s = copyState(state);
  switch (action.type) {
    case 'declare':
      declare(s, action.seat, action.reservation);
      break;
    case 'announce':
      announce(s, action.seat, action.level);
      break;
    case 'play':
      play(s, action.seat, parseCardId(action.card));
      break;
    case 'hochzeit-finding':
      chooseFinding(s, action.seat, action.finding);
      break;
    case 'armut-give':
      armutGive(s, action.seat, action.cards);
      break;
    case 'armut-answer':
      armutAnswer(s, action.seat, action.accept);
      break;
    case 'armut-return':
      armutReturn(s, action.seat, action.cards);
      break;
    case 'accuse':
      accuse(s, action.seat, action.accused, action.suit);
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

// ---------------------------------------------------------------------------
// Vorbehaltsabfrage
// ---------------------------------------------------------------------------

function hasBothKreuzDamen(hand: readonly Card[]): boolean {
  return hand.filter(isKreuzDame).length === 2;
}

const KARO_ASS_INDEX = 9; // Position des Karo Ass in der Normalspiel-Trumpffolge
const HERZ_BUBE_INDEX = 7;

/** Anzahl abzugebender Karten, wenn der Spieler Armut anmelden darf, sonst null. */
export function armutCardCount(hand: readonly Card[], rules: RuleSet): number | null {
  const trumps = hand.filter((c) => isTrump(c, 'karo'));
  if (rules.armut3 && trumps.length <= 3) return rules.armutFill ? 3 : trumps.length;
  // Armut mit 4 (till): mindestens ein Trumpf ist Karo Ass oder niedriger. Schweine (beide Karo Asse)
  // zählen dabei nicht als Karo, dann muss noch ein Karo König, Karo 10 oder Karo 9 dabei sein.
  const pigs = rules.maxSchwein !== null && hand.filter(isKaroAss).length === 2;
  const low = trumps.filter((c) => trumpIndex(c, 'karo') >= KARO_ASS_INDEX && !(pigs && isKaroAss(c)));
  if (rules.armut4 && trumps.length === 4 && low.length > 0) return 4;
  return null;
}

/** Was nach den Regeln zum Schmeißen berechtigt: Anzahl der Neunen und Vollen, 0 wenn sie nicht reichen. */
export function schmeissGruende(hand: readonly Card[], rules: RuleSet): { neunen: number; volle: number; nichtsUeberHerzBube: boolean } {
  const volle = hand.filter((c) => c.rank === 'A' || c.rank === '10').length;
  const neunen = hand.filter((c) => c.rank === '9').length;
  const highest = Math.min(...hand.map((c) => trumpIndex(c, 'karo')).filter((i) => i >= 0), Infinity);
  return {
    neunen: rules.schmeissenNeunen && rules.withNines && neunen >= 5 ? neunen : 0,
    volle: rules.schmeissenVolle && volle >= 7 ? volle : 0,
    nichtsUeberHerzBube: rules.schmeissenNichtsUeberHerzBube && highest >= HERZ_BUBE_INDEX,
  };
}

/** Darf der Spieler mit dieser Hand schmeißen? */
export function canSchmeissen(hand: readonly Card[], rules: RuleSet): boolean {
  const g = schmeissGruende(hand, rules);
  return g.neunen > 0 || g.volle > 0 || g.nichtsUeberHerzBube;
}

export const soloAllowed = (kind: SoloKind, rules: RuleSet): boolean =>
  rules.soli[kind] === true && (kind !== 'neunen' || rules.withNines);

/** Prüft eine Meldung. Liefert einen Fehlertext oder null. */
export function checkReservation(state: GameState, seat: Seat, r: Reservation): string | null {
  if (state.phase !== 'reservations') return 'Die Vorbehaltsabfrage ist beendet';
  if (state.turn !== seat) return `Spieler ${seat} ist nicht an der Reihe`;
  const rules = state.config.rules;
  const hand = state.hands[seat]!;
  if (state.config.forcedSoloist !== null && r.type !== 'solo') return 'Bei einer Vorführung muss ein Solo gewählt werden';
  switch (r.type) {
    case 'gesund':
      return null;
    case 'hochzeit':
      if (!rules.hochzeit) return 'Hochzeit ist nicht erlaubt';
      if (r.finding !== undefined && !HOCHZEIT_FINDINGS.includes(r.finding)) return 'Unbekannte Findungsvariante';
      return hasBothKreuzDamen(hand) ? null : 'Hochzeit nur mit beiden Kreuz Damen';
    case 'armut':
      return armutCardCount(hand, rules) !== null ? null : 'Mit dieser Hand ist keine Armut möglich';
    case 'schmeissen':
      return canSchmeissen(hand, rules) ? null : 'Mit dieser Hand darf nicht geschmissen werden';
    case 'solo':
      return soloAllowed(r.kind, rules) ? null : 'Dieses Solo ist nicht erlaubt';
    default:
      return 'Unbekannte Meldung';
  }
}

/** Alle Meldungen, die der Spieler am Zug abgeben darf. */
export function legalReservations(state: GameState, seat: Seat): Reservation[] {
  const all: Reservation[] = [
    { type: 'gesund' },
    { type: 'hochzeit' },
    { type: 'armut' },
    { type: 'schmeissen' },
    ...SOLO_KINDS.map((kind) => ({ type: 'solo', kind }) as Reservation),
  ];
  return all.filter((r) => checkReservation(state, seat, r) === null);
}

function declare(s: GameState, seat: Seat, r: Reservation): void {
  const err = checkReservation(s, seat, r);
  if (err) fail(err);
  s.reservations[seat] = r;

  if (s.config.forcedSoloist !== null && r.type === 'solo') {
    startPlay(s, { type: 'solo', soloist: seat, kind: r.kind, pflicht: true, vorgefuehrt: true });
    return;
  }
  const next = nextSeat(seat);
  if (s.reservations[next] === null) {
    s.turn = next;
    return;
  }
  const contract = resolveContract(s);
  if (contract.type === 'geschmissen') finishWithoutGame(s, contract);
  else if (contract.type === 'armut') {
    s.contract = contract;
    s.phase = 'armut-geben';
    s.turn = contract.poor;
  } else if (contract.type === 'hochzeit' && contract.finding === null) {
    s.contract = contract;
    s.phase = 'hochzeit-stich';
    s.turn = contract.hochzeiter;
  } else startPlay(s, contract);
}

const ownsPflichtsolo = (s: GameState, seat: Seat) => s.config.rules.pflichtsolo && s.config.owesPflichtsolo[seat];

/**
 * Rangfolge: Pflichtsolo, Lustsolo, Schmeißen, Armut, Hochzeit (TSR 4.1.5 plus Sonderregeln).
 * Bei gleichem Rang setzt sich der weiter vorn Sitzende durch.
 */
function resolveContract(s: GameState): Contract {
  const order: Seat[] = [];
  for (let p = vorhandOf(s), i = 0; i < 4; i++, p = nextSeat(p)) order.push(p);
  const res = (seat: Seat) => s.reservations[seat]!;

  for (const wantPflicht of [true, false]) {
    for (const seat of order) {
      const r = res(seat);
      if (r.type === 'solo' && ownsPflichtsolo(s, seat) === wantPflicht) {
        return { type: 'solo', soloist: seat, kind: r.kind, pflicht: wantPflicht, vorgefuehrt: false };
      }
    }
  }
  const first = (type: Reservation['type']) => order.find((seat) => res(seat).type === type);
  const schmeisser = first('schmeissen');
  if (schmeisser !== undefined) return { type: 'geschmissen', seat: schmeisser, reason: 'schmeissen' };
  const poor = first('armut');
  if (poor !== undefined) {
    return { type: 'armut', poor, partner: null, cardCount: armutCardCount(s.hands[poor]!, s.config.rules)! };
  }
  const hochzeiter = first('hochzeit');
  if (hochzeiter !== undefined) {
    const r = res(hochzeiter);
    const finding = r.type !== 'hochzeit' ? 'erster' : (r.finding ?? (r.ask ? null : 'erster'));
    return { type: 'hochzeit', hochzeiter, clarifiedAtTrick: null, partner: null, finding };
  }
  const silent = order.find((seat) => hasBothKreuzDamen(s.hands[seat]!));
  if (silent !== undefined) return { type: 'stille-hochzeit', soloist: silent };
  return { type: 'normal' };
}

/** Der Hochzeiter wählt den Findungsstich, sobald feststeht, dass die Hochzeit gespielt wird. */
function chooseFinding(s: GameState, seat: Seat, finding: HochzeitFinding): void {
  const c = s.contract;
  if (s.phase !== 'hochzeit-stich' || c?.type !== 'hochzeit' || seat !== c.hochzeiter) return fail('Jetzt wird kein Findungsstich gewählt');
  if (!HOCHZEIT_FINDINGS.includes(finding)) fail('Unbekannte Findungsvariante');
  startPlay(s, { ...c, finding });
}

function finishWithoutGame(s: GameState, contract: Contract): void {
  s.contract = contract;
  s.phase = 'finished';
  s.turn = null;
  s.parties = s.parties.map((p) => p ?? 'kontra');
  s.result = noGameResult();
}

// ---------------------------------------------------------------------------
// Armut
// ---------------------------------------------------------------------------

function takeCards(s: GameState, seat: Seat, ids: readonly CardId[], count: number): Card[] {
  if (ids.length !== count) fail(`Es müssen genau ${count} Karten sein`);
  if (new Set(ids).size !== ids.length) fail('Karten doppelt angegeben');
  const hand = s.hands[seat]!;
  const taken = ids.map((id) => {
    const card = parseCardId(id);
    const i = hand.findIndex((c) => sameCard(c, card));
    if (i < 0) fail(`Spieler ${seat} hat die Karte ${id} nicht`);
    return hand.splice(i, 1)[0]!;
  });
  return taken;
}

function armutGive(s: GameState, seat: Seat, ids: readonly CardId[]): void {
  const c = s.contract;
  if (s.phase !== 'armut-geben' || c?.type !== 'armut' || seat !== c.poor) return fail('Jetzt wird keine Armut abgegeben');
  const trumps = s.hands[seat]!.filter((x) => isTrump(x, 'karo')).map(cardId);
  if (!trumps.every((id) => ids.includes(id))) fail('Bei Armut müssen alle Trümpfe abgegeben werden');
  s.armutCards = takeCards(s, seat, ids, c.cardCount);
  s.phase = 'armut-angebot';
  s.turn = nextSeat(seat);
}

function armutAnswer(s: GameState, seat: Seat, accept: boolean): void {
  const c = s.contract;
  if (s.phase !== 'armut-angebot' || c?.type !== 'armut') return fail('Es wird gerade keine Armut angeboten');
  if (s.turn !== seat) fail(`Spieler ${seat} ist nicht an der Reihe`);
  if (accept) {
    c.partner = seat;
    s.hands[seat]!.push(...s.armutCards!);
    s.armutCards = null;
    s.phase = 'armut-rueckgabe';
    return;
  }
  const next = nextSeat(seat);
  if (next === c.poor) {
    // Niemand nimmt mit: neu geben. Der Arme bekommt seine Karten zurück, damit der Bericht stimmig bleibt.
    s.hands[c.poor]!.push(...s.armutCards!);
    s.armutCards = null;
    finishWithoutGame(s, { type: 'geschmissen', seat: c.poor, reason: 'armut-abgelehnt' });
  } else s.turn = next;
}

function armutReturn(s: GameState, seat: Seat, ids: readonly CardId[]): void {
  const c = s.contract;
  if (s.phase !== 'armut-rueckgabe' || c?.type !== 'armut' || seat !== c.partner) return fail('Jetzt wird nichts zurückgegeben');
  // Bei Armut mit 4 muss mindestens ein Trumpf zurück.
  if (c.cardCount === 4 && !ids.some((id) => isTrump(parseCardId(id), 'karo'))) {
    fail('Bei Armut mit 4 muss mindestens ein Trumpf zurückgegeben werden');
  }
  const back = takeCards(s, seat, ids, c.cardCount);
  c.returnedTrumps = back.filter((x) => isTrump(x, 'karo')).length;
  s.hands[c.poor]!.push(...back);
  startPlay(s, c);
}

// ---------------------------------------------------------------------------
// Spielbeginn
// ---------------------------------------------------------------------------

/**
 * Schweine: wer beide Exemplare der Karo-Karte hat, deren Karten werden höchste Trümpfe.
 * Zusammengesetzte Schweine gibt es auf keiner Stufe (till): Der Halter muss beide Karten schon beim Geben
 * gehabt haben. Was erst durch die Armut (hin oder zurück) zusammenkommt oder als Paar den Besitzer wechselt,
 * bleibt normales Karo.
 */
function findSchweine(s: GameState): Schwein[] {
  const rules = s.config.rules;
  if (rules.maxSchwein === null) return [];
  const levels = SCHWEIN_LEVELS.slice(0, SCHWEIN_LEVELS.indexOf(rules.maxSchwein) + 1);
  const hasBoth = (hand: readonly Card[], rank: Rank) => hand.filter((c) => c.suit === 'karo' && c.rank === rank).length === 2;
  const out: Schwein[] = [];
  // Von unten nach oben; bei aufeinander aufbauenden Stufen endet die Kette an der ersten fehlenden.
  for (const level of levels) {
    const rank = rules.schweinRanks[level];
    if (out.some((x) => x.rank === rank)) continue;
    const holder =
      rank === '9' && !rules.withNines
        ? undefined
        : SEATS.find((seat) => hasBoth(s.hands[seat]!, rank) && hasBoth(s.initialHands[seat]!, rank));
    if (holder !== undefined) out.push({ suit: 'karo', rank, level, holder });
    else if (rules.schweineStacked) break;
  }
  return out.reverse();
}

function startPlay(s: GameState, contract: Contract): void {
  s.contract = contract;
  s.phase = 'playing';
  switch (contract.type) {
    case 'normal':
      s.parties = s.hands.map((h) => (h.some(isKreuzDame) ? 're' : 'kontra'));
      break;
    case 'hochzeit':
      s.parties = SEATS.map((seat) => (seat === contract.hochzeiter ? 're' : null));
      break;
    case 'armut':
      s.parties = SEATS.map((seat) => (seat === contract.poor || seat === contract.partner ? 're' : 'kontra'));
      break;
    case 'stille-hochzeit':
    case 'solo':
      s.parties = SEATS.map((seat) => (seat === contract.soloist ? 're' : 'kontra'));
      break;
  }
  // Schweine gelten in allen Spielen mit Normalspiel-Trümpfen außer Soli – mit Ausnahme des "normalen" Solos.
  const pigs = contract.type === 'solo' && contract.kind !== 'normal' ? [] : findSchweine(s);
  // Eine Stufe, unter der eine andere im Spiel ist, wartet darauf, diese abzustechen.
  const below = (p: Schwein) => pigs.some((q) => SCHWEIN_LEVELS.indexOf(q.level) === SCHWEIN_LEVELS.indexOf(p.level) - 1);
  s.schweine = pigs.filter((p) => !below(p));
  s.pendingSchweine = pigs.filter(below);
  // TSR 4.2.2: Beim Pflichtsolo spielt der Solist aus, sonst der linke Nachbar des Gebers (TSR 4.3.2).
  const leader = contract.type === 'solo' && contract.pflicht ? contract.soloist : vorhandOf(s);
  s.turn = leader;
  s.currentTrick = { leader, plays: [] };
}

// ---------------------------------------------------------------------------
// Kartenspiel
// ---------------------------------------------------------------------------

/**
 * Index der Karte im laufenden Stich, die ihn gerade gewinnen würde
 * (z. B. um sie im Frontend einzurahmen), oder null bei leerem Stich.
 */
export function currentWinningPlayIndex(state: GameState): number | null {
  const plays = state.currentTrick?.plays ?? [];
  if (plays.length === 0) return null;
  const rules = state.config.rules;
  const lastTrick = state.tricks.length + 1 === tricksPerGame(state);
  const secondDulleBeatsFirst = rules.secondDulleBeatsFirst && !(rules.dulleExceptLastTrick && lastTrick);
  return trickWinnerIndex(plays.map((p) => p.card), trumpScheme(state), { secondDulleBeatsFirst, promoted: state.schweine });
}

/** Karten, die der Spieler am Zug jetzt legen darf. */
export function legalPlays(state: GameState): Card[] {
  if (state.phase !== 'playing' || state.turn === null || !state.currentTrick) return [];
  return legalCards(
    state.hands[state.turn]!,
    state.currentTrick.plays.map((p) => p.card),
    trumpScheme(state),
  );
}

function play(s: GameState, seat: Seat, card: Card): void {
  if (s.phase !== 'playing') fail('Es werden gerade keine Karten gespielt');
  if (s.turn !== seat) fail(`Spieler ${seat} ist nicht an der Reihe`);
  const hand = s.hands[seat]!;
  const idx = hand.findIndex((c) => sameCard(c, card));
  if (idx < 0) fail(`Spieler ${seat} hat die Karte ${cardId(card)} nicht`);
  if (!legalPlays(s).some((c) => sameCard(c, card))) {
    if (!revokeAllowedFor(s, seat)) fail('Bedienpflicht verletzt');
    (s.revokes ??= []).push({ seat, trick: s.tricks.length + 1 });
  }

  const trick = s.currentTrick!;
  updatePendingSchweine(s, seat, card, hand);
  hand.splice(idx, 1);
  trick.plays.push({ seat, card });
  if (trick.plays.length < 4) {
    s.turn = nextSeat(seat);
    return;
  }

  const lastTrick = s.tricks.length + 1 === tricksPerGame(s);
  const winner = trick.plays[currentWinningPlayIndex(s)!]!.seat;
  s.tricks.push({ leader: trick.leader, plays: trick.plays, winner, eyes: sumEyes(trick.plays.map((p) => p.card)) });
  applyBonnSpezial(s, winner);
  clarifyHochzeit(s, winner);

  if (lastTrick) {
    s.currentTrick = null;
    s.turn = null;
    s.phase = 'finished';
    s.result = withAccusations(scoreGame(s), s.accusations);
  } else {
    s.currentTrick = { leader: winner, plays: [] };
    s.turn = winner;
  }
}

/** Darf dieser Sitz falsch bedienen (Tischregel „Falsch bedienen erlaubt“ oder Computerstufe „random+“)? */
export function revokeAllowedFor(state: GameState, seat: Seat): boolean {
  return !!state.config.rules.revoke || !!state.config.revokeAllowed?.[seat];
}

/** Kann an diesem Tisch überhaupt jemand falsch bedienen (und damit „Falsch bedient!“ gerufen werden)? */
export const revokePossible = (state: GameState): boolean => !!state.config.rules.revoke || !!state.config.revokeAllowed?.some(Boolean);

/** Darf `seat` gerade „Falsch bedient!“ rufen (bis zum ersten falschen Ruf, auch noch in der Abrechnung)? */
export function canAccuse(state: GameState, seat: Seat): boolean {
  if (!revokePossible(state)) return false;
  if (state.phase === 'finished') {
    if (!state.result || state.result.aborted || state.result.scoring === 'kein-spiel') return false;
  } else if (state.phase !== 'playing') return false;
  if (state.tricks.length === 0 && !state.currentTrick?.plays.length) return false;
  return !state.accusations?.some((a) => a.seat === seat && !a.correct);
}

/** Falschbedienen, das noch niemand aufgedeckt hat. */
export function openRevokes(state: GameState): { seat: Seat; trick: number }[] {
  return (state.revokes ?? []).filter((r) => !state.accusations?.some((a) => a.correct && a.accused === r.seat && a.trick === r.trick));
}

/** Stich Nummer `trick` (ab 1), auch der laufende. */
function trickPlays(state: GameState, trick: number) {
  return (trick === state.tricks.length + 1 ? state.currentTrick : state.tricks[trick - 1])?.plays ?? [];
}

/** Passt die gerufene Farbe zu diesem Falschbedienen (zur gelegten Karte oder zur ausgespielten Farbe)? */
export function revokeMatches(state: GameState, revoke: { seat: Seat; trick: number }, suit: AccuseSuit): boolean {
  const plays = trickPlays(state, revoke.trick);
  const scheme = trumpScheme(state);
  const card = plays.find((p) => p.seat === revoke.seat)?.card;
  const led = plays[0]?.card;
  if (!card || !led) return false;
  const fits = (c: Card) => (suit === 'trumpf' ? isTrump(c, scheme) : c.suit === suit);
  // Ausgespielte Farbe: Trumpf-Stich heißt „Trumpf“, sonst die Farbe der ersten Karte.
  const ledFits = suit === 'trumpf' ? isTrump(led, scheme) : !isTrump(led, scheme) && led.suit === suit;
  return fits(card) || ledFits;
}

/** Fehlermeldung für einen Ruf „Falsch bedient!“, oder null, wenn er zulässig ist. */
export function checkAccusation(state: GameState, seat: Seat, accused: Seat, suit: AccuseSuit): string | null {
  if (!revokePossible(state)) return 'An diesem Tisch darf nicht falsch bedient werden';
  if (state.accusations?.some((a) => a.seat === seat && !a.correct)) return 'Du hast in diesem Spiel schon falsch gerufen';
  if (!canAccuse(state, seat)) return 'Jetzt kann niemand „Falsch bedient!“ rufen';
  if (seat === accused || !SEATS.includes(accused)) return 'Du kannst dich nicht selbst beschuldigen';
  if (!ACCUSE_SUITS.includes(suit)) return 'Unbekannte Farbe';
  return null;
}

function accuse(s: GameState, seat: Seat, accused: Seat, suit: AccuseSuit): void {
  const err = checkAccusation(s, seat, accused, suit);
  if (err) fail(err);
  const hit = openRevokes(s).find((r) => r.seat === accused && revokeMatches(s, r, suit));
  if (hit) {
    (s.accusations ??= []).push({ seat, accused, suit, correct: true, trick: hit.trick, culprit: accused, value: revokeValue(s, accused) });
    if (s.config.rules.revokePenalty === 'fest-weiter') {
      // Geringfügig: Strafe obendrauf, das Spiel geht weiter.
      if (s.phase === 'finished') s.result = withAccusations(scoreGame(s), s.accusations);
      return;
    }
    // Erwischt: Das Spiel endet sofort und zählt nicht, nur die Strafen zählen.
    s.phase = 'finished';
    s.turn = null;
    s.currentTrick = null;
    s.result = abortedResult(s);
    return;
  }
  // Falscher Ruf: −3 für den Rufer, je +1 für die anderen. Danach ruft er in diesem Spiel nicht mehr.
  (s.accusations ??= []).push({ seat, accused, suit, correct: false, culprit: seat, value: 1 });
  if (s.phase === 'finished') s.result = withAccusations(scoreGame(s), s.accusations);
}

/**
 * Höhere Schweine (till): Legt der Besitzer die erste seiner beiden Karten in einen Stich, in dem schon das
 * erste Schwein der Stufe darunter liegt (nicht das zweite), sticht er es ab und die Stufe gilt ab sofort. So
 * liegen alle niedrigeren Stufen der Reihe nach im selben Stich. Legt er sie anders, bleiben beide Karten
 * normale Karo-Karten, und Stufen darüber entfallen auch.
 */
export function pigActivation(s: GameState, seat: Seat, card: Card): 'activate' | 'drop' | null {
  const p = s.pendingSchweine?.find((x) => x.holder === seat && sameFace(x, card));
  if (!p) return null;
  const lower = SCHWEIN_LEVELS[SCHWEIN_LEVELS.indexOf(p.level) - 1];
  const plays = s.currentTrick?.plays ?? [];
  const q = s.schweine.find((x) => x.level === lower);
  const isLower = (x: { card: Card }) => q !== undefined && x.card.suit === q.suit && x.card.rank === q.rank;
  const beats = plays.some(isLower) && !s.tricks.some((t) => t.plays.some(isLower));
  return beats ? 'activate' : 'drop';
}

function updatePendingSchweine(s: GameState, seat: Seat, card: Card, hand: Card[]): void {
  const what = pigActivation(s, seat, card);
  if (!what) return;
  // Nur die erste der beiden Karten entscheidet (wer sie hält, hat dann noch beide).
  if (hand.filter((c) => sameFace(c, card)).length < 2) return;
  const p = s.pendingSchweine!.find((x) => x.holder === seat && sameFace(x, card))!;
  s.pendingSchweine = s.pendingSchweine!.filter((x) => x !== p);
  if (what === 'activate') {
    s.schweine = [...s.schweine, p].sort((a, b) => SCHWEIN_LEVELS.indexOf(b.level) - SCHWEIN_LEVELS.indexOf(a.level));
  } else {
    // Entfallene Stufe: Was darauf aufbaut, kann nicht mehr kommen.
    const lv = SCHWEIN_LEVELS.indexOf(p.level);
    s.pendingSchweine = s.pendingSchweine.filter((x) => SCHWEIN_LEVELS.indexOf(x.level) < lv);
  }
}

/** Wie viele Pik Damen in den fertigen Stichen liegen. */
const pikDamenGone = (s: Pick<GameState, 'tricks'>): number => s.tricks.reduce((n, t) => n + t.plays.filter((p) => isPikDame(p.card)).length, 0);

/** „Bonn spezial“: Kann die zweite Pik Dame noch die Parteien ändern? */
export const bonnOpen = (s: GameState): boolean => !!s.config.rules.bonnSpezial && !s.bonn && pikDamenGone(s) < 2;

/**
 * Macht in diesem fertigen Stich die zweite gespielte Pik Dame den Stich? `gone`: Pik Damen in den Stichen davor.
 * Liegen beide im selben Stich, ist die zweite die später gelegte; sie sticht die erste nie.
 */
export function secondPikDameWins(gone: number, plays: readonly Play[], winner: Seat): boolean {
  const here = plays.filter((p) => isPikDame(p.card));
  return here.length > 0 && gone + here.length === 2 && here[here.length - 1]!.seat === winner;
}

/** Parteien, wenn `seat` allein gegen die anderen drei spielt. */
export const aloneParties = (seat: Seat): Party[] => SEATS.map((s) => (s === seat ? 're' : 'kontra'));

/**
 * „Bonn spezial“: Würde `seat` mit dieser Karte jetzt (falls sie den Stich macht) zum Alleinspieler? Nur aus Tischwissen.
 * Die erste Pik Dame muss in einem früheren Stich gefallen sein: Liegt sie im laufenden, kann die zweite ihn nicht machen.
 */
export const bonnCard = (s: GameState, seat: Seat, card: Card): boolean =>
  bonnOpen(s) && isPikDame(card) && pikDamenGone(s) === 1 && !((s.contract?.type === 'solo' || s.contract?.type === 'stille-hochzeit') && s.contract.soloist === seat);

/** „Bonn spezial“: Macht die zweite Pik Dame ihren Stich, spielt ihr Spieler ab jetzt allein als Re, und die Ansagen wandern mit. */
function applyBonnSpezial(s: GameState, winner: Seat): void {
  if (!s.config.rules.bonnSpezial || s.bonn) return;
  const trick = s.tricks[s.tricks.length - 1]!;
  if (!secondPikDameWins(pikDamenGone({ tricks: s.tricks.slice(0, -1) }), trick.plays, winner)) return;
  s.bonn = { seat: winner, trick: s.tricks.length };
  s.parties = aloneParties(winner);
  for (const a of s.announcements) {
    const party = s.parties[a.seat]!;
    if (party === a.party) continue;
    a.saidAs = a.party;
    a.party = party;
  }
  const c = s.contract;
  if (c?.type === 'hochzeit' && c.clarifiedAtTrick === null) {
    c.clarifiedAtTrick = s.tricks.length;
    if (winner !== c.hochzeiter) c.dissolved = true;
  }
}

/** TSR 4.4.3: Klärung der Hochzeit in den ersten drei Stichen. */
function clarifyHochzeit(s: GameState, winner: Seat): void {
  const c = s.contract;
  if (c?.type !== 'hochzeit' || c.clarifiedAtTrick !== null) return;
  const n = s.tricks.length;
  // Zählt dieser Stich für die gewählte Findung? (Fehlstich: Fehlfarbe ausgespielt; Trumpfstich: Trumpf ausgespielt)
  const led = s.tricks[n - 1]!.plays[0]!.card;
  const trumpLed = isTrump(led, trumpScheme(s));
  const counts = c.finding === 'fehl' ? !trumpLed : c.finding === 'trumpf' ? trumpLed : true;
  if (winner !== c.hochzeiter && counts) {
    c.partner = winner;
    c.clarifiedAtTrick = n;
    s.parties = SEATS.map((seat) => (seat === c.hochzeiter || seat === winner ? 're' : 'kontra'));
  } else if (n === 3) {
    c.clarifiedAtTrick = 3;
    s.parties = SEATS.map((seat) => (seat === c.hochzeiter ? 're' : 'kontra'));
  }
}

// ---------------------------------------------------------------------------
// An- und Absagen (TSR 6)
// ---------------------------------------------------------------------------

/** Verschiebung der Fristen bei einer Hochzeit (TSR 6.4.2); als Hausregel zählt auch ein Klärungsstich im ersten Stich. */
function deadlineShift(state: GameState): number {
  const c = state.contract;
  if (c?.type !== 'hochzeit' || c.clarifiedAtTrick === null) return 0;
  return state.config.rules.hochzeitShiftsFromFirst ? c.clarifiedAtTrick : c.clarifiedAtTrick - 1;
}

/**
 * Mindestanzahl Karten auf der Hand, um die Stufe regulär anzusagen.
 * Mit Neunen: Re/Kontra bis 11, keine 90 bis 10 usw. Ohne Neunen jeweils 2 Karten weniger.
 */
const minCards = (state: GameState, level: number, shift: number) => tricksPerGame(state) - 1 - level - shift;

/** Prüft eine An- oder Absage. Liefert einen Fehlertext oder null, wenn sie zulässig ist. */
export function checkAnnouncement(state: GameState, seat: Seat, level: AnnouncementLevel): string | null {
  if (state.phase !== 'playing') return 'Ansagen sind nur während des Spiels möglich';
  const c = state.contract!;
  if (c.type === 'hochzeit' && c.clarifiedAtTrick === null) return 'Ansagen erst nach dem Klärungsstich';
  const party = state.parties[seat];
  if (!party) return 'Partei noch unklar';

  const target = levelIndex(level);
  if (target < 0) return 'Unbekannte Ansage';
  const own = partyLevel(state, party);
  if (target <= own) return 'Diese Ansage wurde bereits gemacht';

  const shift = deadlineShift(state);
  const hand = state.hands[seat]!.length;
  // Übersprungene Stufen sind mitangesagt (TSR 6.4.3); maßgeblich ist daher die Frist
  // der niedrigsten noch offenen Stufe. Eine Absage setzt eine Erstansage voraus (6.3.2).
  if (hand >= minCards(state, own + 1, shift)) {
    // Eine Absage nach verspäteter Erwiderung ist nicht zulässig (TSR 6.4.4).
    if (target > 0 && ownReplyWasLate(state, party)) return 'Nach einer verspäteten Erwiderung sind keine Absagen möglich';
    return null;
  }
  if (target === 0) {
    const opp = partyLevel(state, otherParty(party));
    if (opp >= 0 && hand >= minCards(state, opp, shift) - 1) return null;
  }
  return 'Die Frist für diese Ansage ist abgelaufen';
}

function ownReplyWasLate(state: GameState, party: Party): boolean {
  return state.announcements.some((a) => a.party === party && a.reply);
}

/** Alle An- und Absagen, die der Spieler jetzt machen darf. */
export function legalAnnouncements(state: GameState, seat: Seat): AnnouncementLevel[] {
  return ANNOUNCEMENT_LEVELS.filter((l) => checkAnnouncement(state, seat, l) === null);
}

function announce(s: GameState, seat: Seat, level: AnnouncementLevel): void {
  const err = checkAnnouncement(s, seat, level);
  if (err) fail(err);
  const party = s.parties[seat]!;
  const shift = deadlineShift(s);
  const hand = s.hands[seat]!.length;
  const own = partyLevel(s, party);
  s.announcements.push({
    seat,
    party,
    level,
    handSize: hand,
    trickNumber: s.tricks.length + 1,
    cardsInTrick: s.currentTrick?.plays.length ?? 0,
    reply: own < 0 && hand < minCards(s, 0, shift),
  });
}
