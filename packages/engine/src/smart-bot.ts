import { type Card, cardId, createDeck, eyes, sameCard, sumEyes } from './cards.js';
import { currentWinningPlayIndex, legalAnnouncements, legalPlays, legalReservations, trumpScheme } from './game.js';
import { type SoloKind, type TrumpScheme, isKreuzBube, isTrump, playSuit, trumpIndex, trumpOrder } from './rules.js';
import { knownParty, simpleBotAction } from './simple-bot.js';
import { pimcChoose } from './pimc.js';
import type { GameAction, GameState, Party, Reservation, Seat } from './types.js';
import { SEATS, nextSeat } from './types.js';

/** Spielstärke der Computergegner. */
export type BotLevel = 'random' | 'random+' | 'leicht' | 'mittel' | 'schwer';
export const BOT_LEVELS: readonly BotLevel[] = ['random', 'random+', 'leicht', 'mittel', 'schwer'];

/**
 * Computergegner in drei Stufen. Alle sehen nur, was ein Spieler am Tisch sieht:
 * die eigene Hand, gespielte Karten, Ansagen und offen bekannte Parteien.
 *
 * - leicht: einfache Faustregeln (`simpleBotAction`).
 * - mittel: zählt Karten, merkt sich, wer welche Farbe nicht mehr hat, schmiert nur
 *   bei sicherem Partnerstich, sticht mit Karten, die nicht mehr überstochen werden können,
 *   und sagt bei starker Hand an.
 * - schwer: zusätzlich Vorbehalte (Solo, Hochzeit, Armut), Absagen und Pflichtsolo.
 */
export function botAction(state: GameState, seat: Seat, level: BotLevel = 'mittel', rng: () => number = Math.random): GameAction | null {
  if (level === 'random' || level === 'random+') return randomAction(state, seat, level === 'random+', rng);
  if (level === 'leicht') return simpleBotAction(state, seat);
  switch (state.phase) {
    case 'reservations':
      if (state.turn !== seat) return null;
      return { type: 'declare', seat, reservation: level === 'schwer' ? chooseReservation(state, seat) : basicReservation(state, seat) };
    case 'armut-angebot': {
      if (state.turn !== seat) return null;
      const hand = state.hands[seat]!;
      const trumps = hand.filter((c) => isTrump(c, 'karo'));
      const high = trumps.filter((c) => trumpIndex(c, 'karo') <= 4).length;
      return { type: 'armut-answer', seat, accept: trumps.length >= 7 || (trumps.length >= 6 && high >= 2) };
    }
    case 'playing': {
      if (state.turn !== seat) return null;
      const ann = chooseAnnouncement(state, seat, level);
      if (ann) return ann;
      return { type: 'play', seat, card: cardId(BOT_TUNING.mittelPimc || level === 'schwer' ? lookahead(state, seat, rng, level === 'schwer' ? BOT_TUNING.samples : BOT_TUNING.mittelSamples) : chooseCard(state, seat)) };
    }
    default:
      return simpleBotAction(state, seat);
  }
}

/**
 * Zufall: meldet gesund (oder einen erlaubten Vorbehalt, wenn es sein muss) und legt eine zufällige
 * erlaubte Karte. Mit `anyCard` („random+“) irgendeine Karte der Hand, auch ohne zu bedienen;
 * das klappt nur, wenn die Spielkonfiguration diesem Sitz `revokeAllowed` gibt.
 */
function randomAction(state: GameState, seat: Seat, anyCard: boolean, rng: () => number): GameAction | null {
  if (state.phase === 'reservations') {
    if (state.turn !== seat) return null;
    const options = legalReservations(state, seat);
    return { type: 'declare', seat, reservation: options.find((r) => r.type === 'gesund') ?? options[Math.floor(rng() * options.length)]! };
  }
  if (state.phase !== 'playing') return simpleBotAction(state, seat);
  if (state.turn !== seat) return null;
  const pool = anyCard && state.config.revokeAllowed?.[seat] ? state.hands[seat]! : legalPlays(state);
  return { type: 'play', seat, card: cardId(pool[Math.floor(rng() * pool.length)]!) };
}

// ---------------------------------------------------------------------------
// Tischwissen

/** Was `viewer` aus öffentlich sichtbaren Informationen weiß. */
interface Knowledge {
  scheme: TrumpScheme;
  /** Karten, die `viewer` weder selbst hat noch gespielt gesehen hat. */
  unseen: Card[];
  /** void[s] enthält die Spielfarben, die Sitz s nachweislich nicht mehr hat. */
  void: Set<string>[];
  /** Wie oft eine Fehlfarbe schon ausgespielt wurde. */
  ledRounds: Record<string, number>;
}

function knowledge(state: GameState, viewer: Seat): Knowledge {
  const scheme = trumpScheme(state);
  const hand = state.hands[viewer]!;
  const played = [...state.tricks.flatMap((t) => t.plays), ...(state.currentTrick?.plays ?? [])];
  const seen = [...hand, ...played.map((p) => p.card)];
  const unseen = createDeck(state.config.rules.withNines).filter((c) => !seen.some((s) => sameCard(s, c)));
  const voids = SEATS.map(() => new Set<string>());
  const ledRounds: Record<string, number> = {};
  const tricks = [...state.tricks.map((t) => t.plays), ...(state.currentTrick ? [state.currentTrick.plays] : [])];
  for (const plays of tricks) {
    if (plays.length === 0) continue;
    const led = playSuit(plays[0]!.card, scheme);
    ledRounds[led] = (ledRounds[led] ?? 0) + (plays === state.currentTrick?.plays ? 0 : 1);
    for (const p of plays.slice(1)) if (playSuit(p.card, scheme) !== led) voids[p.seat]!.add(led);
  }
  return { scheme, unseen, void: voids, ledRounds };
}

/** Stärke einer Karte (höher ist stärker): Schweine, dann Trümpfe, dann Fehl nach Augen. */
function power(state: GameState, card: Card, scheme: TrumpScheme): number {
  const promoted = state.schweine.findIndex((p) => p.suit === card.suit && p.rank === card.rank);
  if (promoted >= 0) return 2000 - promoted;
  const ti = trumpIndex(card, scheme);
  if (ti >= 0) return 1000 - ti;
  return eyes(card);
}

/** Gewinnt die Folge `plays` (an den laufenden Stich angehängt) – wer liegt dann vorn? */
function winnerWith(state: GameState, extra: { seat: Seat; card: Card }[]): number {
  const trick = state.currentTrick!;
  const probe = { ...state, currentTrick: { ...trick, plays: [...trick.plays, ...extra] } };
  return currentWinningPlayIndex(probe)!;
}

/** Sitze, die nach `seat` in diesem Stich noch spielen. */
function seatsAfter(state: GameState, seat: Seat): Seat[] {
  const n = 4 - state.currentTrick!.plays.length - 1;
  const out: Seat[] = [];
  let s = seat;
  for (let i = 0; i < n; i++) out.push((s = nextSeat(s)));
  return out;
}

/**
 * Kann ein noch nicht gesehener Spieler nach mir den Stich übernehmen, wenn ich `card` lege?
 * Gegner, die die ausgespielte Farbe noch haben könnten, müssen bedienen; wer frei ist, darf stechen.
 */
function canBeBeaten(state: GameState, seat: Seat, card: Card | null, k: Knowledge, onlyOpponents: boolean): boolean {
  const trick = state.currentTrick!;
  const mine = state.parties[seat] ?? null;
  const after = seatsAfter(state, seat).filter((s) => !onlyOpponents || mine === null || knownParty(state, seat, s) !== mine);
  if (after.length === 0) return false;
  const base = card ? [{ seat, card }] : [];
  const leadIdx = trick.plays.length + base.length;
  const current = winnerWith(state, base);
  const led = trick.plays.length > 0 ? playSuit(trick.plays[0]!.card, k.scheme) : card ? playSuit(card, k.scheme) : null;
  for (const s of after) {
    for (const c of k.unseen) {
      const cs = playSuit(c, k.scheme);
      // Bedienpflicht: eine andere Farbe nur, wenn der Spieler die ausgespielte nicht hat (oder haben könnte).
      if (led && cs !== led) {
        const ledLeft = k.unseen.some((u) => playSuit(u, k.scheme) === led);
        if (!k.void[s]!.has(led) && ledLeft) {
          // Er könnte noch bedienen müssen. Bei Fehlfarbe schätzen: ab der zweiten Runde (oder Herz) ist Abstechen wahrscheinlich.
          if (led === 'trumpf') continue;
          const rounds = k.ledRounds[led] ?? 0;
          const leftInSuit = k.unseen.filter((u) => playSuit(u, k.scheme) === led).length;
          const likelyVoid = rounds >= 1 || led === 'herz' || leftInSuit <= after.length;
          if (!likelyVoid) continue;
        }
      }
      if (k.void[s]!.has(cs)) continue;
      if (winnerWith(state, [...base, { seat: s, card: c }]) === leadIdx) return true;
    }
  }
  return current < 0;
}

// ---------------------------------------------------------------------------
// Kartenwahl

/** Schwer: jede eigene Karte in vielen möglichen Verteilungen der unbekannten Karten durchspielen. */
function lookahead(state: GameState, seat: Seat, rng: () => number, samples: number): Card {
  const legal = legalPlays(state);
  if (legal.length === 1) return legal[0]!;
  const faces = legal.filter((c, i) => legal.findIndex((d) => d.suit === c.suit && d.rank === c.rank) === i);
  if (faces.length === 1) return faces[0]!;
  return pimcChoose(state, seat, faces, samples, rng);
}

function chooseCard(state: GameState, seat: Seat): Card {
  const legal = legalPlays(state);
  if (legal.length === 1) return legal[0]!;
  const k = knowledge(state, seat);
  const trick = state.currentTrick!;
  return trick.plays.length === 0 ? chooseLead(state, seat, legal, k) : chooseFollow(state, seat, legal, k);
}

const byEyesAsc = (state: GameState, k: Knowledge) => (a: Card, b: Card) => eyes(a) - eyes(b) || power(state, a, k.scheme) - power(state, b, k.scheme);

/** Höchster noch nicht gespielter Trumpf in meiner Hand, den niemand mehr überbieten kann? */
function masterTrumps(state: GameState, seat: Seat, hand: Card[], k: Knowledge): Card[] {
  const unseenTrumps = k.unseen.filter((c) => isTrump(c, k.scheme));
  return hand.filter((c) => isTrump(c, k.scheme) && unseenTrumps.every((u) => power(state, u, k.scheme) < power(state, c, k.scheme) || (sameFace(u, c) && !dulleBeats(state, c))));
}

const sameFace = (a: Card, b: Card) => a.suit === b.suit && a.rank === b.rank;
/** Sticht die zweite Dulle die erste? Dann ist meine Dulle nicht sicher, solange die andere fehlt. */
const dulleBeats = (state: GameState, c: Card) => c.suit === 'herz' && c.rank === '10' && state.config.rules.secondDulleBeatsFirst && trumpIndex(c, trumpScheme(state)) === 0;

function chooseLead(state: GameState, seat: Seat, legal: Card[], k: Knowledge): Card {
  const mine = state.parties[seat] ?? null;
  const hand = state.hands[seat]!;
  const soloist = state.contract?.type === 'solo' && state.contract.soloist === seat;
  const trumps = legal.filter((c) => isTrump(c, k.scheme));
  const unseenTrumps = k.unseen.filter((c) => isTrump(c, k.scheme)).length;
  const masters = masterTrumps(state, seat, legal, k);
  const opponents = SEATS.filter((s) => s !== seat && (mine === null || knownParty(state, seat, s) !== mine));
  const partners = SEATS.filter((s) => s !== seat && mine !== null && knownParty(state, seat, s) === mine);

  // Solist oder trumpfstark: Trümpfe ziehen, solange die Gegner noch welche haben.
  if (masters.length > 0 && unseenTrumps > 0 && (soloist || BOT_TUNING.pullTrumps) && (soloist || trumps.length >= Math.max(4, unseenTrumps / 2))) {
    return masters.slice().sort((a, b) => power(state, a, k.scheme) - power(state, b, k.scheme))[0]!;
  }
  // Fehl-Ass einer Farbe, die noch keiner abstechen kann.
  const aces = legal.filter((c) => !isTrump(c, k.scheme) && c.rank === 'A');
  const safeAce = aces.find((c) => {
    const suit = c.suit;
    if (opponents.some((s) => k.void[s]!.has(suit))) return false;
    const rounds = k.ledRounds[suit] ?? 0;
    const left = k.unseen.filter((u) => playSuit(u, k.scheme) === suit).length;
    return rounds === 0 && left >= 3 && (suit !== 'herz' || left >= 4);
  });
  if (safeAce) return safeAce;
  // Partner ist frei in einer Farbe, die Gegner nicht: klein anspielen, er sticht.
  for (const p of BOT_TUNING.partnerVoid ? partners : []) {
    const c = legal
      .filter((x) => !isTrump(x, k.scheme) && k.void[p]!.has(x.suit) && !opponents.some((o) => k.void[o]!.has(x.suit)))
      .sort(byEyesAsc(state, k))[0];
    if (c) return c;
  }
  // Kurze Fehlfarbe loswerden, um später stechen zu können.
  const fehl = legal.filter((c) => !isTrump(c, k.scheme));
  const singles = fehl.filter((c) => c.rank !== 'A' && fehl.filter((d) => d.suit === c.suit).length === 1);
  if (BOT_TUNING.singles && singles.length && trumps.length >= 2) return singles.sort(byEyesAsc(state, k))[0]!;
  // Sonst: wenig wertvolle Karte; als Solist lieber Trumpf als blanke Fehl.
  if (soloist && trumps.length > 0) return trumps.sort((a, b) => power(state, a, k.scheme) - power(state, b, k.scheme))[0]!;
  void hand;
  return legal.slice().sort(byEyesAsc(state, k))[0]!;
}

function chooseFollow(state: GameState, seat: Seat, legal: Card[], k: Knowledge): Card {
  const trick = state.currentTrick!;
  const mine = state.parties[seat] ?? null;
  const winnerSeat = trick.plays[currentWinningPlayIndex(state)!]!.seat;
  const partnerWins = mine !== null && knownParty(state, seat, winnerSeat) === mine;
  const last = trick.plays.length === 3;
  const trickEyes = sumEyes(trick.plays.map((p) => p.card));
  const myIdx = trick.plays.length;
  const lastTrick = state.hands[seat]!.length === 1;

  // Karlchen im letzten Stich.
  if (lastTrick) return legal[0]!;
  if (state.hands[seat]!.length === 2) {
    const karl = legal.find((c) => isKreuzBube(c) && isTrump(c, k.scheme));
    if (karl && !partnerWins && winnerWith(state, [{ seat, card: karl }]) === myIdx && !canBeBeaten(state, seat, karl, k, true)) return karl;
  }

  const partnerSafe = partnerWins && !canBeBeaten(state, seat, null, k, true);
  if (partnerSafe) {
    // Schmieren: viele Augen, aber keine hohen Trümpfe verschenken.
    const pool = legal.filter((c) => !isTrump(c, k.scheme) || power(state, c, k.scheme) < 1000 - 4);
    return (pool.length ? pool : legal).slice().sort((a, b) => eyes(b) - eyes(a) || power(state, a, k.scheme) - power(state, b, k.scheme))[0]!;
  }

  const winners = legal.filter((c) => winnerWith(state, [{ seat, card: c }]) === myIdx);
  const sureWinners = winners.filter((c) => !canBeBeaten(state, seat, c, k, true));
  const cheapest = (cs: Card[]) => cs.slice().sort((a, b) => power(state, a, k.scheme) - power(state, b, k.scheme) || eyes(a) - eyes(b))[0]!;
  const worth = trickEyes + (last ? 0 : 6);

  if (sureWinners.length > 0 && (worth >= BOT_TUNING.sureMin || last)) {
    // Sicherer Stich: mit der billigsten sicheren Karte. Als Letzter darf sie auch Augen bringen.
    const sw = sureWinners.slice().sort((a, b) => power(state, a, k.scheme) - power(state, b, k.scheme));
    if (last) {
      // Fehl-Ass oder Zehn zum Bedienen ist Gold wert, sonst billigster Trumpf.
      const fat = sureWinners.filter((c) => !isTrump(c, k.scheme)).sort((a, b) => eyes(b) - eyes(a))[0];
      return fat ?? sw[0]!;
    }
    return sw[0]!;
  }
  if (winners.length > 0 && !partnerWins && trickEyes >= BOT_TUNING.bigTrick) {
    // Nicht sicher, aber viel drin: hoch einsteigen.
    const high = winners.filter((c) => power(state, c, k.scheme) >= 1000 - 8);
    return high.length ? cheapest(high) : cheapest(winners);
  }

  // Abwerfen: kein Fuchs und keine Zehn an die Gegner, möglichst aus kurzen Farben.
  const losing = legal.filter((c) => !winners.includes(c));
  const pool = losing.length ? losing : legal;
  const score = (c: Card) => {
    let v = eyes(c) * 2 + (isTrump(c, k.scheme) ? 6 + (power(state, c, k.scheme) - 980) / 3 : 0);
    if (!isTrump(c, k.scheme)) v -= 3 / pool.filter((d) => d.suit === c.suit && !isTrump(d, k.scheme)).length;
    if (partnerWins) v -= eyes(c); // Partner liegt (unsicher) vorn: etwas Augen sind ok.
    return v;
  };
  return pool.slice().sort((a, b) => score(a) - score(b))[0]!;
}

// ---------------------------------------------------------------------------
// Ansagen

/** Grobe Handstärke im Normalspiel: Trümpfe, hohe Trümpfe, Fehl-Asse. */
export function handStrength(state: GameState, seat: Seat): { trumps: number; high: number; aces: number } {
  const scheme = trumpScheme(state);
  const hand = state.hands[seat]!;
  const trumps = hand.filter((c) => isTrump(c, scheme) || state.schweine.some((s) => s.suit === c.suit && s.rank === c.rank));
  const high = trumps.filter((c) => power(state, c, scheme) >= 1000 - 2).length;
  const aces = hand.filter((c) => !isTrump(c, scheme) && c.rank === 'A').length;
  return { trumps: trumps.length, high, aces };
}

function partyEyes(state: GameState, party: Party): number {
  return state.tricks.filter((t) => state.parties[t.winner] === party).reduce((a, t) => a + t.eyes, 0);
}

function chooseAnnouncement(state: GameState, seat: Seat, level: BotLevel): GameAction | null {
  const party = state.parties[seat];
  if (!party) return null;
  const legal = legalAnnouncements(state, seat);
  if (legal.length === 0 || !BOT_TUNING.announce) return null;
  const own = state.announcements.filter((a) => a.party === party);
  const soloist = state.contract?.type === 'solo' && state.contract.soloist === seat;
  const defenders = state.contract?.type === 'solo' && !soloist;
  if (defenders) return null; // Gegen ein Solo sagen die Computer nicht an.
  const { trumps, high, aces } = handStrength(state, seat);
  const opponentsAnnounced = state.announcements.some((a) => a.party !== party);

  if (own.length === 0 && legal.includes('re-kontra') && state.tricks.length === 0) {
    const strong = soloist
      ? trumps >= 8 && high >= 3
      : party === 're'
        ? trumps >= 7 && high >= 2 && trumps + aces >= 8
        : trumps >= 7 && high >= 3;
    const reply = opponentsAnnounced && trumps >= 6 && high >= 2;
    if (strong || reply) return { type: 'announce', seat, level: 're-kontra' };
  }
  if (level !== 'schwer') return null;
  // Absage nur, wenn sie schon sicher ist: die Gegner können rechnerisch nicht mehr genug bekommen.
  const ours = partyEyes(state, party);
  const theirsMax = 240 - ours;
  const steps: [string, number][] = [
    ['keine90', 90],
    ['keine60', 60],
    ['keine30', 30],
  ];
  for (const [l, limit] of steps) {
    if (legal.includes(l as never) && theirsMax < limit) return { type: 'announce', seat, level: l as never };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Vorbehalte

function basicReservation(state: GameState, seat: Seat): Reservation {
  const options = legalReservations(state, seat);
  const gesund = options.find((r) => r.type === 'gesund');
  // Mittel spielt nur sein Pflichtsolo, und nur mit brauchbarer Hand.
  const owes = state.config.rules.pflichtsolo && state.config.owesPflichtsolo[seat];
  const solo = owes ? bestSolo(state, seat, options) : null;
  if (gesund && solo && solo.v >= BOT_TUNING.pflichtSolo) return solo.r;
  if (gesund) return gesund;
  // Pflicht (Vorführung): das beste Solo.
  return bestSolo(state, seat, options)?.r ?? options[0]!;
}

/** Bewertet ein Solo für diese Hand: grob die Zahl der erwarteten Stiche. */
export function soloValue(hand: readonly Card[], kind: SoloKind): number {
  const order = trumpOrder(kind);
  const trumps = hand.filter((c) => trumpIndex(c, kind) >= 0);
  let v = 0;
  // Trümpfe: hohe zählen voll, mittlere halb, Länge bringt zusätzlich Stiche.
  for (const c of trumps) {
    const i = trumpIndex(c, kind);
    v += i < Math.max(2, order.length * 0.25) ? 1 : i < order.length * 0.6 ? 0.6 : 0.35;
  }
  if (order.length > 0) v += Math.max(0, trumps.length - 5) * 0.4;
  // Fehlfarben: Asse sind Stiche, Zehn mit Ass auch; jede weitere Karte ohne Schutz ist ein Verlierer.
  for (const suit of ['kreuz', 'pik', 'herz', 'karo'] as const) {
    const side = hand.filter((c) => c.suit === suit && trumpIndex(c, kind) < 0);
    const aces = side.filter((c) => c.rank === 'A').length;
    const tens = side.filter((c) => c.rank === '10').length;
    v += aces * 0.9 + (aces > 0 ? Math.min(tens, aces) * 0.5 : 0);
    const losers = Math.max(0, side.length - aces - (aces > 0 ? Math.min(tens, aces) : 0));
    v -= losers * (order.length === 0 ? 0.8 : 0.45);
  }
  return v;
}

function bestSolo(state: GameState, seat: Seat, options: Reservation[]): { r: Reservation; v: number } | null {
  const hand = state.hands[seat]!;
  let best: { r: Reservation; v: number } | null = null;
  for (const r of options) {
    if (r.type !== 'solo') continue;
    const v = soloValue(hand, r.kind);
    if (!best || v > best.v) best = { r, v };
  }
  return best;
}

/** Schwelle für ein Lustsolo (Wert von `soloValue`); bei offenem Pflichtsolo niedriger. */
/** Stellschrauben, per Simulation (scripts/bot-arena.ts) abgestimmt. */
export const BOT_TUNING = { samples: 40, mittelSamples: 12, mittelPimc: true, solo: 9.6, pflichtSolo: 8.5, announce: true, pullTrumps: true, partnerVoid: true, singles: true, sureMin: 8, bigTrick: 14, schmierHigh: true };

function chooseReservation(state: GameState, seat: Seat): Reservation {
  const options = legalReservations(state, seat);
  const has = (t: Reservation['type']) => options.find((r) => r.type === t);
  const solo = bestSolo(state, seat, options);
  const owes = state.config.rules.pflichtsolo && state.config.owesPflichtsolo[seat];
  const threshold = owes ? BOT_TUNING.pflichtSolo : BOT_TUNING.solo;
  if (!has('gesund')) return solo?.r ?? options[0]!; // Vorführung: ein Solo muss her.
  if (solo && solo.v >= threshold) return solo.r;
  if (has('hochzeit')) return has('hochzeit')!;
  if (has('armut')) return has('armut')!;
  return has('gesund')!;
}
