import { type Card, cardId, eyes } from './cards.js';
import { legalAnnouncements, legalPlays, legalReservations, trumpScheme } from './game.js';
import { type SoloKind, type TrumpScheme, isTrump, trumpIndex, trumpOrder } from './rules.js';
import { simpleBotAction } from './simple-bot.js';
import { gameEstimate, pimcChoose, soloEstimate } from './pimc.js';
import type { AnnouncementLevel, GameAction, GameState, Party, Reservation, Seat } from './types.js';

/** Spielstärke der Computergegner. */
export type BotLevel = 'random' | 'random+' | 'leicht' | 'mittel' | 'schwer';
export const BOT_LEVELS: readonly BotLevel[] = ['random', 'random+', 'leicht', 'mittel', 'schwer'];

/**
 * Computergegner in fünf Stufen. Alle sehen nur, was ein Spieler am Tisch sieht:
 * die eigene Hand, gespielte Karten, Ansagen und offen bekannte Parteien.
 *
 * - random: zufällige erlaubte Karte; random+: irgendeine Karte, bedient auch falsch.
 * - leicht: einfache Faustregeln (`simpleBotAction`).
 * - mittel: Vorausschau mit wenigen Stichproben (PIMC), sagt bei starker Hand Re/Kontra an,
 *   spielt nur ein fälliges Pflichtsolo.
 * - schwer: mehr Stichproben, dazu Vorbehalte (Lustsolo, Hochzeit, Armut) und sichere Absagen.
 */
export function botAction(state: GameState, seat: Seat, level: BotLevel = 'mittel', rng: () => number = Math.random): GameAction | null {
  if (level === 'random' || level === 'random+') return randomAction(state, seat, level === 'random+', rng);
  if (level === 'leicht') return simpleBotAction(state, seat);
  switch (state.phase) {
    case 'reservations':
      if (state.turn !== seat) return null;
      return { type: 'declare', seat, reservation: level === 'schwer' ? chooseReservation(state, seat, rng) : basicReservation(state, seat) };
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
      const samples = level === 'schwer' ? BOT_TUNING.samples : BOT_TUNING.mittelSamples;
      return { type: 'play', seat, card: cardId(lookahead(state, seat, rng, samples)) };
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
// Kartenwahl

/** Stärke einer Karte (höher ist stärker): Schweine, dann Trümpfe, dann Fehl nach Augen. */
function power(state: GameState, card: Card, scheme: TrumpScheme): number {
  const promoted = state.schweine.findIndex((p) => p.suit === card.suit && p.rank === card.rank);
  if (promoted >= 0) return 2000 - promoted;
  const ti = trumpIndex(card, scheme);
  if (ti >= 0) return 1000 - ti;
  return eyes(card);
}

/** Jede eigene Karte in vielen möglichen Verteilungen der unbekannten Karten durchspielen (PIMC). */
function lookahead(state: GameState, seat: Seat, rng: () => number, samples: number): Card {
  const legal = legalPlays(state);
  // Gleiche Karten (zwei Exemplare) nur einmal bewerten.
  const faces = legal.filter((c, i) => legal.findIndex((d) => d.suit === c.suit && d.rank === c.rank) === i);
  if (faces.length === 1) return faces[0]!;
  return pimcChoose(state, seat, faces, samples, rng, { special: BOT_TUNING.special, careful: BOT_TUNING.careful });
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
  if (defenders) {
    // Gegen ein Solo: Kontra vor dem ersten Stich nur, wer selbst sehr gute Trümpfe hat (drei der vier
    // höchsten und mindestens fünf Trümpfe; hat der Solist schon Re gesagt, mindestens sechs).
    // Lockerer war schlecht: Soli mit vielen Trümpfen gewannen trotz Kontra in 80 % der Fälle.
    if (!BOT_TUNING.soloKontra || own.length > 0 || !legal.includes('re-kontra') || state.tricks.length > 0) return null;
    const scheme = trumpScheme(state);
    const hand = state.hands[seat]!;
    const tr = hand.filter((c) => isTrump(c, scheme));
    const top = tr.filter((c) => trumpIndex(c, scheme) < 4).length;
    const reAnnounced = state.announcements.some((a) => a.party !== party);
    return top >= 3 && tr.length >= (reAnnounced ? 6 : 5) ? { type: 'announce', seat, level: 're-kontra' } : null;
  }
  const { trumps, high, aces } = handStrength(state, seat);
  const opponentsAnnounced = state.announcements.some((a) => a.party !== party);

  if (own.length === 0 && legal.includes('re-kontra') && state.tricks.length === 0) {
    // Faustregel (till): mindestens 7 Trümpfe, Dulle oder eine weitere hohe Dame (Pik Dame,
    // zweite Kreuz Dame) bzw. ein Schwein, und Asse in zwei Fehlfarben. Gilt für Re wie Kontra.
    const hand = state.hands[seat]!;
    const scheme = trumpScheme(state);
    const has = (suit: string, rank: string) => hand.filter((c) => c.suit === suit && c.rank === rank && isTrump(c, scheme)).length;
    const extraHigh = has('herz', '10') > 0 || has('pik', 'D') > 0 || has('kreuz', 'D') >= (party === 're' ? 2 : 1) || state.schweine.some((x) => x.holder === seat);
    const aceSuits = new Set(hand.filter((c) => c.rank === 'A' && !isTrump(c, scheme)).map((c) => c.suit)).size;
    const strong = soloist ? trumps >= 8 && high >= 3 : BOT_TUNING.annRule === 'till' ? trumps >= 7 && extraHigh && aceSuits >= 2 : party === 're' ? trumps >= 7 && high >= 2 && trumps + aces >= 8 : trumps >= 7 && high >= 3;
    const reply = opponentsAnnounced && trumps >= 6 && high >= 2;
    if (strong || reply) return { type: 'announce', seat, level: 're-kontra' };
  }
  if (level !== 'schwer') return null;
  // Absage nur, wenn sie schon sicher ist: die Gegner können rechnerisch nicht mehr genug bekommen.
  const ours = partyEyes(state, party);
  const theirsMax = 240 - ours;
  const steps: [AnnouncementLevel, number][] = [
    ['keine90', 90],
    ['keine60', 60],
    ['keine30', 30],
  ];
  for (const [l, limit] of steps) {
    if (legal.includes(l) && theirsMax < limit) return { type: 'announce', seat, level: l };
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

/**
 * Stellschrauben, per Simulation (scripts/bot-arena.ts, scripts/solo-study.ts) abgestimmt:
 * Stichproben je Zug, Schwellen (Wert von `soloValue`) für Lust- und Pflichtsolo, Ansagen an/aus.
 */
export const BOT_TUNING = { samples: 40, mittelSamples: 12, pflichtSolo: 8.5, announce: true, soloKontra: true, special: 10, careful: true, annRule: 'till' as 'till' | 'alt',
  /** Solo (schwer): ab diesem Faustwert (minus 2) schätzen, grob mit so vielen Verteilungen, die zwei besten genauer. */
  soloPrefilter: 6, soloRough: 8, soloSamples: 30,
  /** Nötiger Vorsprung in erwarteten Spielpunkten (Solo minus gesund): Lustsolo, Pflichtsolo, Pflichtsolo in den letzten `pflichtSoon` Spielen. */
  soloMargin: 1, pflichtMargin: -1.5, pflichtMarginLate: -4, pflichtSoon: 8,
};

/**
 * Schwer: Solo nur, wenn es mehr Spielpunkte erwarten lässt als ein gesundes Spiel mit derselben
 * Hand (`gameEstimate`: übrige Karten vielfach verteilen und durchspielen). Wie till abwägt: Eine Hand,
 * die auch im Normalspiel klar gewinnt, spielt man lieber gesund; ein offenes Pflichtsolo eher, je
 * weniger Spiele noch kommen.
 */
function chooseReservation(state: GameState, seat: Seat, rng: () => number): Reservation {
  const options = legalReservations(state, seat);
  const has = (t: Reservation['type']) => options.find((r) => r.type === t);
  const hand = state.hands[seat]!;
  const soli = options.filter((r): r is Extract<Reservation, { type: 'solo' }> => r.type === 'solo');
  const owes = state.config.rules.pflichtsolo && state.config.owesPflichtsolo[seat];
  if (!has('gesund')) return bestSolo(state, seat, options)?.r ?? options[0]!; // Vorführung: ein Solo muss her.
  // Alle erlaubten Soli grob schätzen (wenige Verteilungen), die besten zwei genauer. Ein Faustwert
  // allein übersieht zu viel (z. B. Kreuz-Solo mit zehn Trümpfen, starke Bubensoli).
  // Entschieden wird nach erwarteten Spielpunkten: Solo gegen gesundes Spiel mit derselben Hand.
  let best: { r: Reservation; pts: number } | null = null;
  if (soli.length && Math.max(...soli.map((r) => soloValue(hand, r.kind))) >= BOT_TUNING.soloPrefilter - 2) {
    const rough = soli.map((r) => ({ r, win: soloEstimate(state, seat, r.kind, BOT_TUNING.soloRough, rng).win })).sort((x, y) => y.win - x.win);
    for (const { r, win } of rough.slice(0, 2)) {
      if (win < 0.3) continue;
      const fine = gameEstimate(state, seat, r.kind, BOT_TUNING.soloSamples, rng).pts;
      if (!best || fine > best.pts) best = { r, pts: fine };
    }
  }
  if (best) {
    const normal = gameEstimate(state, seat, 'gesund', BOT_TUNING.soloSamples, rng).pts;
    // Vorsprung, den ein Lustsolo mindestens bringen muss (deckt Kontra-Risiko und Streuung ab).
    // Ein offenes Pflichtsolo darf etwas schlechter sein: später muss es ohnehin gespielt werden.
    const left = state.config.dealsLeft;
    const margin = !owes ? BOT_TUNING.soloMargin : left !== undefined && left < BOT_TUNING.pflichtSoon ? BOT_TUNING.pflichtMarginLate : BOT_TUNING.pflichtMargin;
    if (best.pts - normal >= margin) return best.r;
  }
  if (has('hochzeit')) return has('hochzeit')!;
  if (has('armut')) return has('armut')!;
  return has('gesund')!;
}

