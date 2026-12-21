import { type Card, cardId, createDeck, eyes, parseCardId } from './cards.js';
import { createRng } from './random.js';
import { applyAction, createGame, checkAnnouncement, currentWinningPlayIndex, legalAnnouncements, legalPlays, legalReservations, pigActivation, trumpScheme } from './game.js';
import { type SoloKind, type TrumpScheme, isKaroAss, isTrump, trumpIndex, trumpOrder } from './rules.js';
import { armutReturnVoids, beginnerAction, knownParty, simpleBotAction } from './simple-bot.js';
import { type PimcOptions, gameEstimate, openPlayoutEyes, partyEyesSamples, partyWinChance, pimcChoose, pimcScores, sampleDeal, soloEstimate } from './pimc.js';
import type { AnnouncementLevel, Contract, GameAction, GameState, Party, Reservation, Seat } from './types.js';
import { SEATS } from './types.js';

/** Spielstärke der Computergegner. */
export type BotLevel = 'random' | 'random+' | 'leicht' | 'mittel' | 'schwer' | 'profi' | 'gott';
export const BOT_LEVELS: readonly BotLevel[] = ['random', 'random+', 'leicht', 'mittel', 'schwer', 'profi', 'gott'];

/** Schwer und Profi teilen sich alles, was über Mittel hinausgeht. */
export const isStrongLevel = (level: BotLevel): boolean => level === 'schwer' || level === 'profi' || level === 'gott';

/**
 * Computergegner in fünf Stufen. Alle sehen nur, was ein Spieler am Tisch sieht:
 * die eigene Hand, gespielte Karten, Ansagen und offen bekannte Parteien.
 *
 * - random: zufällige erlaubte Karte; random+: irgendeine Karte, bedient auch falsch.
 * - leicht: Anfänger nach tills Regeln (`beginnerAction`): zählt nicht mit, geht drüber, wenn er kann.
 * - mittel: Faustregeln von schwer plus Vorausschau mit wenigen Stichproben (PIMC), Lustsolo nur mit sehr klarer Hand, Hochzeit
 *   statt stillem Solo, sagt bei starker Hand Re/Kontra an,
 *   spielt nur ein fälliges Pflichtsolo.
 * - schwer: mehr Stichproben, dazu Vorbehalte (Lustsolo, Hochzeit, Armut) und sichere Absagen.
 */
export function botAction(state: GameState, seat: Seat, level: BotLevel = 'mittel', rng: () => number = Math.random): GameAction | null {
  // Profi 2 gibt es nicht mehr (war gleich stark wie Profi); alte Spielstände spielen damit als Profi weiter.
  if ((level as string) === 'profi2') level = 'profi';
  // Profi darf Stellschrauben von schwer (BOT_TUNING) für sich ändern (`PROFI_TUNING.bot`).
  const over = level === 'profi' || level === 'gott' ? PROFI_TUNING.bot : null;
  if (over && Object.keys(over).length) {
    const saved = { ...BOT_TUNING };
    Object.assign(BOT_TUNING, over);
    try {
      return botActionInner(state, seat, level, rng);
    } finally {
      Object.assign(BOT_TUNING, saved);
    }
  }
  return botActionInner(state, seat, level, rng);
}

function botActionInner(state: GameState, seat: Seat, level: BotLevel, rng: () => number): GameAction | null {
  if (level === 'random' || level === 'random+') return randomAction(state, seat, level === 'random+', rng);
  // Höheres Schwein: Das darunterliegende Schwein liegt im Stich, und man hält noch beide Karten. Jetzt
  // abstechen, sonst ist die Stufe für den Rest des Spiels verloren.
  if (state.phase === 'playing' && state.turn === seat) {
    const pig = legalPlays(state).find((c) => pigActivation(state, seat, c) === 'activate' && state.hands[seat]!.filter((x) => x.suit === c.suit && x.rank === c.rank).length === 2);
    if (pig) return { type: 'play', seat, card: cardId(pig) };
  }
  if (level === 'leicht') return beginnerAction(state, seat);
  switch (state.phase) {
    case 'reservations':
      if (state.turn !== seat) return null;
      return { type: 'declare', seat, reservation: isStrongLevel(level) ? chooseReservation(state, seat, rng, level) : basicReservation(state, seat) };
    case 'armut-angebot': {
      if (state.turn !== seat) return null;
      const hand = state.hands[seat]!;
      const trumps = hand.filter((c) => isTrump(c, 'karo'));
      // Simulation über 200 Armut-Blätter (scripts/armut-stats.ts): mit 6 Trümpfen kostet Annehmen
      // im Schnitt fast einen Punkt mehr als Ablehnen, ab 7 lohnt es sich deutlich.
      return { type: 'armut-answer', seat, accept: trumps.length >= 7 };
    }
    case 'armut-rueckgabe': {
      const c = state.contract;
      if (!BOT_TUNING.armutVoids || c?.type !== 'armut' || c.partner !== seat) return simpleBotAction(state, seat);
      return { type: 'armut-return', seat, cards: armutReturnVoids(state, state.hands[seat]!, c.cardCount).map(cardId) };
    }
    case 'playing': {
      if (state.turn !== seat) return null;
      // Gott schummelt: kennt alle Hände (auch die Schweine).
      if (level === 'gott') return gottPlay(state, seat, rng);
      // Nur Tischwissen: fremde Schweine zählen erst, wenn sie gelegt wurden.
      const view = visibleSchweine(state, seat);
      const ann = chooseAnnouncement(view, seat, level, rng);
      if (ann) return ann;
      if (level === 'profi') return profiPlay(view, seat, rng);
      const samples = level === 'schwer' ? BOT_TUNING.samples : BOT_TUNING.mittelSamples;
      return { type: 'play', seat, card: cardId(lookahead(view, seat, rng, samples, { plan: level === 'schwer' && planSolo(view, seat) })) };
    }
    default:
      return simpleBotAction(state, seat);
  }
}

/** Spielstand aus Sicht von `seat`: Schweine anderer erst, wenn ihr Halter eine solche Karte gelegt hat. */
export function visibleSchweine(state: GameState, seat: Seat): GameState {
  const pending = state.pendingSchweine?.filter((p) => p.holder === seat);
  const pendingChanged = (pending?.length ?? 0) !== (state.pendingSchweine?.length ?? 0);
  if (state.schweine.length === 0 && !pendingChanged) return state;
  const plays = [...state.tricks.flatMap((t) => t.plays), ...(state.currentTrick?.plays ?? [])];
  const seen = state.schweine.filter((p) => p.holder === seat || plays.some((x) => x.seat === p.holder && x.card.suit === p.suit && x.card.rank === p.rank));
  if (seen.length === state.schweine.length && !pendingChanged) return state;
  return { ...state, schweine: seen, ...(pendingChanged ? { pendingSchweine: pending } : {}) };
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

/** Der Solist plant beim Ausspielen seine nächsten Anspiele mit (`PimcOptions.plan`). */
const planSolo = (state: GameState, seat: Seat) => BOT_TUNING.soloPlan && state.contract?.type === 'solo' && state.contract.soloist === seat;

/** Jede eigene Karte in vielen möglichen Verteilungen der unbekannten Karten durchspielen (PIMC). */
function lookahead(state: GameState, seat: Seat, rng: () => number, samples: number, extra: ProfiOptions = {}): Card {
  const legal = legalPlays(state);
  // Gleiche Karten (zwei Exemplare) nur einmal bewerten.
  const faces = legal.filter((c, i) => legal.findIndex((d) => d.suit === c.suit && d.rank === c.rank) === i);
  if (faces.length === 1) return faces[0]!;
  let pool = BOT_TUNING.tableRules && !extra.noRules ? tableRules(state, seat, faces, extra.rulesOff) : faces;
  // Profi, Risiko nach Lage (till): Steht das Spiel schlecht, fallen die vorsichtigen Faustregeln weg (etwa
  // „Fuchs nur in sichere Stiche“), und die Bewertung zählt den Sieg stärker. Dann darf er auf eine günstige
  // Verteilung hoffen, statt sicher, aber knapp zu verlieren.
  // Schadensbegrenzung (till): Ist das Spiel praktisch verloren (Chance unter `saveBelow`), zählt vor allem,
  // nicht unter 90 bzw. 60 zu bleiben: Bewertung nach Spielpunkten mit `savePointValue`.
  const riskCheck = extra.riskBelow && pool.length < faces.length && state.tricks.length >= (extra.riskFrom ?? 0);
  if (riskCheck || extra.saveBelow) {
    const chance = partyWinChance(state, seat, 24, rng, undefined, 72, extra.inference ?? 1);
    if (chance !== null && extra.saveBelow && chance < extra.saveBelow) extra = { ...extra, pointValue: extra.savePointValue ?? 30 };
    else if (chance !== null && riskCheck && chance < extra.riskBelow!) {
      pool = faces;
      extra = { ...extra, pointValue: extra.riskPointValue ?? extra.pointValue };
    }
  }
  if (pool.length === 1) return pool[0]!;
  const { noRules: _n, rulesOff: _o, riskBelow: _r, riskFrom: _f, riskPointValue: _p, saveBelow: _s, savePointValue: _v, ...pimcExtra } = extra;
  return pimcChoose(state, seat, pool, samples, rng, { special: BOT_TUNING.special, careful: BOT_TUNING.careful, signals: BOT_TUNING.signals, exact: BOT_TUNING.endgame, ...pimcExtra });
}

/** Gewinnt `seat` mit `card` den laufenden Stich (Stand jetzt)? */
/** Karten, die der Spieler weder in der Hand hat noch gespielt gesehen hat. */
function unseenCards(state: GameState, seat: Seat): Card[] {
  const seen = new Map<string, number>();
  for (const c of [...state.hands[seat]!, ...state.tricks.flatMap((t) => t.plays.map((p) => p.card)), ...(state.currentTrick?.plays.map((p) => p.card) ?? [])]) {
    const k = `${c.suit}-${c.rank}`;
    seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  return createDeck(state.config.rules.withNines).filter((c) => {
    const k = `${c.suit}-${c.rank}`;
    const n = seen.get(k) ?? 0;
    if (n > 0) {
      seen.set(k, n - 1);
      return false;
    }
    return true;
  });
}

/** Erlaubtes Risiko, den Fuchs zu verlieren, nach Zahl der eigenen Handkarten (till: am Ende mehr Mut). */
export function fuchsRiskLimit(cards: number): number {
  const t = BOT_TUNING.fuchsRiskBy;
  return cards >= 9 ? t[0]! : cards >= 6 ? t[1]! : cards >= 4 ? t[2]! : t[3]!;
}

/** Wie oft schlägt ein Gegner hinter mir den laufenden Stich? Geschätzt über passende Verteilungen. */
function fuchsCatchChance(state: GameState, seat: Seat, opponents: Seat[], samples = 40): number {
  const rng = createRng(state.tricks.length * 131 + seat * 17 + (state.currentTrick?.plays.length ?? 0));
  let n = 0;
  let caught = 0;
  for (let i = 0; i < samples * 3 && n < samples; i++) {
    const deal = sampleDeal(state, seat, rng);
    if (!deal) continue;
    n++;
    if (opponents.some((o) => legalPlays({ ...state, hands: deal, turn: o }).some((c) => takesTrick(state, o, c)))) caught++;
  }
  return n ? caught / n : 1;
}

function takesTrick(state: GameState, seat: Seat, card: Card): boolean {
  const trick = state.currentTrick!;
  const probe = { ...state, currentTrick: { ...trick, plays: [...trick.plays, { seat, card }] } };
  return currentWinningPlayIndex(probe) === trick.plays.length;
}

/**
 * Faustregeln vom echten Tisch, bevor die Karten durchgerechnet werden. Sie nehmen nur Karten aus
 * der Auswahl, nie alle, und stützen sich nur auf Tischwissen:
 * - Hat der bekannte Partner den Stich und kommt kein Gegner (oder Unbekannter) mehr, wird nicht
 *   übernommen, sondern geschmiert.
 * - Der Fuchs wird nur gelegt, wo er sicher bei uns landet.
 * - Wer eine Fehlfarbe absticht, während hinter ihm noch ein Gegner sitzt, nimmt mindestens den
 *   Karo Buben, solange der Fuchs noch unterwegs ist, damit der Hintermann ihn nicht durchbringt.
 * - Ausspielen im Normalspiel: ein Fehl-Ass, dessen Farbe noch nicht lief, kommt vor Trumpf.
 * - Die Dulle bleibt auf der Hand, solange die zweite (die sie schlägt) noch unterwegs ist und ein
 *   Gegner dahinter sitzt.
 */
/** Faustregeln, die gerade ausgeschaltet sind (Namen wie in `tableRules`; Profi nutzt `PROFI_TUNING.rulesOff`). */
let RULES_OFF: ReadonlySet<string> = new Set();

export function tableRules(state: GameState, seat: Seat, faces: Card[], off: readonly string[] = []): Card[] {
  RULES_OFF = new Set(off);
  const c = state.contract;
  if (!c || state.phase !== 'playing') return faces;
  const scheme = trumpScheme(state);
  const solo = c.type === 'solo';
  const mine = state.parties[seat] ?? null;
  const promoted = (x: Card) => state.schweine.some((p) => p.suit === x.suit && p.rank === x.rank);
  const trumpLike = (x: Card) => isTrump(x, scheme) || promoted(x);
  const fuchsCounts = !solo && (state.config.rules.specials.fuchsGefangen !== 'aus' || state.config.rules.specials.fuchsAmSchwanz !== 'aus');
  const isFuchs = (x: Card) => fuchsCounts && isKaroAss(x) && isTrump(x, scheme) && !promoted(x);
  const plays = state.currentTrick?.plays ?? [];
  const played = new Set(plays.map((p) => p.seat));
  const after = SEATS.filter((s) => s !== seat && !played.has(s));
  const friend = (s: Seat) => mine !== null && knownParty(state, seat, s) === mine;
  const allFriendsAfter = after.every(friend);
  let pool = faces;
  const playSuitOf = (x: Card) => (trumpLike(x) ? 'trumpf' : x.suit);
  const keep = (name: string, f: (x: Card) => boolean) => {
    if (RULES_OFF.has(name)) return;
    const next = pool.filter(f);
    if (next.length) pool = next;
  };

  // 0. Die Dulle nicht vorlegen, solange die zweite noch unterwegs ist und dahinter ein Gegner (oder
  //    Unbekannter) sitzt: Mit „zweite Dulle sticht die erste“ fängt er sie samt Stich.
  const isDulle = (x: Card) => x.suit === 'herz' && x.rank === '10' && isTrump(x, scheme) && !promoted(x);
  const lastTrick = state.hands[seat]!.length === 1;
  const secondBeats = state.config.rules.secondDulleBeatsFirst && !(lastTrick && state.config.rules.dulleExceptLastTrick);
  const dullenSeen = state.hands[seat]!.filter(isDulle).length + [...state.tricks.flatMap((t) => t.plays), ...plays].filter((p) => isDulle(p.card)).length;
  // Ausnahme im vorletzten Stich, wenn im letzten die erste Dulle gewinnt: Wer sie bis zum Schluss hält,
  // verliert sie dort an jede früher gelegte. Dann entscheiden die Probespiele (till).
  const penultimateRisk = BOT_TUNING.dulleLate && state.hands[seat]!.length === 2 && state.config.rules.dulleExceptLastTrick;
  if (secondBeats && dullenSeen < 2 && !allFriendsAfter && !penultimateRisk) keep('dulle', (x) => !isDulle(x));

  if (plays.length > 0) {
    const w = plays[currentWinningPlayIndex(state)!]!.seat;
    const partnerHas = w !== seat && friend(w);
    // 1. Sicherer Partnerstich: nicht übernehmen.
    //    Ausnahme: Als Letzter mit einer Fehlkarte (etwa einem Ass) drüber ist kein Verlust, nur Augen mehr.
    if (partnerHas && allFriendsAfter) keep('partner', (x) => !takesTrick(state, seat, x) || (BOT_TUNING.soloSmear && solo && after.length === 0 && !trumpLike(x)));
    // 2. Fuchs nur in sichere Stiche.
    //    Sicher heißt: nur noch Freunde dahinter, oder der Partner liegt mit einer Karte vorn, die keine
    //    noch unbekannte Karte mehr schlagen kann (etwa die letzte Kreuz Dame nach beiden Dullen).
    const partnerUnbeatable = BOT_TUNING.partnerSafe && partnerHas && !allFriendsAfter && unseenCards(state, seat).every((x) => after.every((s) => friend(s) || !takesTrick(state, s, x)));
    // 2a. Mit Restrisiko (till): Liegt der Partner vorn und wird sein Stich in den Probeverteilungen
    //     selten geschlagen, darf der Fuchs mit, und die Probespiele entscheiden. Je weniger Karten auf
    //     der Hand, desto mehr Risiko: Später muss der Fuchs ohnehin irgendwo hinein.
    const riskOk = BOT_TUNING.fuchsRisk && partnerHas && !allFriendsAfter && !partnerUnbeatable && pool.some(isFuchs) &&
      fuchsCatchChance(state, seat, after.filter((s) => !friend(s))) <= fuchsRiskLimit(state.hands[seat]!.length);
    const fuchsSafe = (allFriendsAfter || partnerUnbeatable || riskOk) && (partnerHas || pool.some((x) => isFuchs(x) && takesTrick(state, seat, x)));
    // In den letzten zwei Stichen rechnen die Probespiele genau: Dort darf der Fuchs auch in einen
    // unsicheren Stich, wenn er sonst im letzten ohnehin verloren geht.
    const fuchsEndgame = BOT_TUNING.fuchsSmear && BOT_TUNING.endgame && state.hands[seat]!.length <= 2;
    if (!fuchsSafe && !fuchsEndgame) keep('fuchsSafe', (x) => !isFuchs(x));
    // 2j. Fuchs schmieren (till: „warum heben beide ihren Fuchs bis zur letzten Runde auf?“): Liegt der
    //     Stich (fast) sicher beim Partner, kommt der Fuchs hinein und nicht eine andere Karte. Die
    //     Probespiele sehen in ihren Verteilungen alle Karten und finden darin später immer einen sicheren
    //     Stich für ihn; am echten Tisch kommt der oft nicht mehr, und der Fuchs fällt am Ende den Gegnern zu.
    if (BOT_TUNING.fuchsSmear && fuchsSafe && partnerHas) keep('fuchsSmear', (x) => isFuchs(x) && !takesTrick(state, seat, x));
    // 2b. Im vorletzten Stich den Fuchs lieber jetzt in den sicheren Stich als ihn im letzten zu
    //     verlieren. Behalten nur, wenn beide Dullen weg sind und der Re-Partner die zweite Kreuz Dame
    //     noch hat (dann gehört der höchste Trumpf sicher uns).
    if (BOT_TUNING.endgame && fuchsSafe && state.hands[seat]!.length === 2 && pool.some(isFuchs)) {
      const isKreuzDame = (x: Card) => x.suit === 'kreuz' && x.rank === 'D';
      const allPlays = [...state.tricks.flatMap((t) => t.plays), ...plays];
      const partnerHoldsTop =
        mine === 're' &&
        allPlays.filter((p) => isDulle(p.card)).length >= 2 &&
        state.hands[seat]!.filter(isKreuzDame).length === 1 &&
        !allPlays.some((p) => isKreuzDame(p.card));
      if (!partnerHoldsTop) keep('fuchsPenult', isFuchs);
    }
    // 2c. Als Letzter in einen Stich, der an die Gegner geht: nichts Wertvolles abwerfen (lieber
    //     selbst stechen oder eine kleine Karte geben).
    if (BOT_TUNING.endgame && after.length === 0 && !partnerHas) keep('lastNoValue', (x) => takesTrick(state, seat, x) || eyes(x) < 10);
    // 2d. Als Letzter den Stich mit der kleinsten Karte nehmen, die reicht (eine hohe bleibt für später).
    //     Ausnahme: Karten mit 10 oder mehr Augen (Fuchs, Karo 10), die so sicher heimkommen.
    if (BOT_TUNING.endgame && after.length === 0) {
      const winners = pool.filter((x) => takesTrick(state, seat, x));
      if (winners.length > 1) {
        const low = winners.reduce((a, b) => (power(state, b, scheme) < power(state, a, scheme) ? b : a));
        keep('lastLow', (x) => !winners.includes(x) || x === low || eyes(x) >= 10);
        // Die eigene Dulle heimholen, solange die zweite noch unterwegs ist (till, Stich 10): Sie gewinnt
        // hier sicher, später schlägt sie die zweite, sobald die danach fällt.
        if (BOT_TUNING.dulleHome && dullenSeen < 2 && state.hands[seat]!.length > 1) keep('dulleHome', (x) => isDulle(x) && winners.includes(x));
      }
    }
    // 2h. Als Letzter einen wertvollen Stich, der nicht sicher beim Partner liegt, mit einer billigen
    //     Karte selbst nehmen statt abzuwerfen (till: „warum sticht 2 nicht ab?“).
    // Sitzen dahinter nur noch Partner, lohnt es auch bei wenigen Augen: Sie schmieren dann (till, Stich 8).
    const trickEyes = plays.reduce((a, p) => a + eyes(p.card), 0);
    if (BOT_TUNING.ruffLast && !partnerHas && ((after.length === 0 && trickEyes >= 15) || (after.length > 0 && allFriendsAfter))) {
      const cheap = pool.filter((x) => takesTrick(state, seat, x) && eyes(x) < 10 && !isFuchs(x));
      if (cheap.length) keep('ruffLast', (x) => takesTrick(state, seat, x));
    }
    // 2i. Gegen ein Solo als Letzter, der Stich gehört sicher einem Mitspieler: so viele Augen wie
    //     möglich dazugeben (till: Karo Ass schmieren, solange keine Volle im Stich liegt).
    if (BOT_TUNING.soloSmear && solo && c.soloist !== seat && after.length === 0 && w !== c.soloist) {
      const best = Math.max(...pool.map(eyes));
      keep('soloSmear', (x) => eyes(x) === best);
    }
    // 2g. Nicht bedienen können und der Stich geht an einen Gegner: keine Zehn oder kein Ass abwerfen,
    //     solange dahinter kein bekannter Partner sitzt, der ihn noch holen kann (lieber Kleines abwerfen).
    {
      const led = plays[0]!.card;
      const following = pool.some((x) => playSuitOf(x) === playSuitOf(led));
      const friendAfter = after.some(friend);
      if (BOT_TUNING.noSmear && !following && !partnerHas && !friendAfter) keep('noSmear', (x) => takesTrick(state, seat, x) || eyes(x) < 10);
    }
    // 2f. Läuft eine Fehlfarbe mit dem Ass, das eigene zweite Ass nicht dazulegen, wenn man noch eine
    //     andere Karte der Farbe hat (till): Es ist danach die höchste Karte und holt den nächsten Stich.
    {
      const led = plays[0]!.card;
      const isLedAce = (x: Card) => !trumpLike(x) && x.suit === led.suit && x.rank === 'A';
      // Nur, wenn die Farbe beim nächsten Mal voraussichtlich noch läuft: Kein Gegner hat schon gezeigt,
      // dass er sie nicht mehr hat, und es sind noch genug Karten der Farbe unterwegs. Sonst wird das Ass
      // später abgestochen und ist jetzt besser aufgehoben (till).
      const suitOf = (x: Card) => !trumpLike(x) && x.suit === led.suit;
      const allTricks = [...state.tricks.map((t) => t.plays), plays];
      const voidIn = (s: Seat) => allTricks.some((ps) => ps.length > 0 && suitOf(ps[0]!.card) && ps.slice(1).some((p) => p.seat === s && !suitOf(p.card)));
      const opponents = SEATS.filter((s) => s !== seat && !friend(s));
      const seenSuit = state.hands[seat]!.filter(suitOf).length + allTricks.flat().filter((p) => suitOf(p.card)).length;
      const totalSuit = createDeck(state.config.rules.withNines).filter(suitOf).length;
      const stands = opponents.every((s) => !voidIn(s)) && totalSuit - seenSuit >= opponents.length;
      if (BOT_TUNING.aceKeep && stands && !trumpLike(led) && plays.some((p) => isLedAce(p.card)) && pool.some(isLedAce) && pool.some((x) => !trumpLike(x) && x.suit === led.suit && x.rank !== 'A')) keep('aceKeep', (x) => !isLedAce(x));
    }
    // 2e. Eine Fehlfarbe mit einem kleinen Karo abstechen: dann mit der Karo 10 statt Karo 9 oder König.
    //     Die Zehn ist nicht leichter zu überstechen, bringt aber 10 Augen mehr (till; Probespiele: deutlich besser).
    if (BOT_TUNING.endgame && !solo && !trumpLike(plays[0]!.card)) {
      const jackIdx = trumpIndex({ suit: 'karo', rank: 'B', copy: 1 }, scheme);
      const lowKaro = (x: Card) => x.suit === 'karo' && isTrump(x, scheme) && !promoted(x) && !isFuchs(x) && trumpIndex(x, scheme) > jackIdx && takesTrick(state, seat, x);
      const lows = pool.filter(lowKaro);
      if (lows.some((x) => x.rank === '10') && lows.some((x) => x.rank !== '10')) keep('karo10', (x) => !lowKaro(x) || x.rank === '10');
    }
    // 3. Abstechen hoch genug, solange der Fuchs noch unterwegs ist.
    const led = plays[0]!.card;
    const fuchsOut =
      fuchsCounts &&
      state.hands[seat]!.filter(isKaroAss).length + [...state.tricks.flatMap((t) => t.plays), ...plays].filter((p) => isKaroAss(p.card)).length < 2;
    if (!trumpLike(led) && !partnerHas && !allFriendsAfter && fuchsOut) {
      const jack = trumpIndex({ suit: 'karo', rank: 'B', copy: 1 }, scheme);
      const low = (x: Card) => trumpLike(x) && !promoted(x) && takesTrick(state, seat, x) && jack >= 0 && trumpIndex(x, scheme) > jack;
      if (pool.some(low) && pool.some((x) => trumpLike(x) && !low(x) && !isFuchs(x) && takesTrick(state, seat, x))) keep('ruffHigh', (x) => !low(x));
    }
  } else {
    // Fuchs nicht ausspielen. In den letzten zwei Stichen rechnen die Probespiele genau (Karlchen!),
    // da darf es sein.
    if (pool.some(isFuchs) && state.hands[seat]!.length > (BOT_TUNING.endgame ? 2 : 1)) keep('noFuchsLead', (x) => !isFuchs(x));
    // 3d. Gegen ein Solo keinen Trumpf ausspielen (till): Das zieht den Mitspielern die Trümpfe und
    //     gibt dem Solisten das Aufspiel zurück.
    if (BOT_TUNING.soloNoTrumpLead && solo && c.soloist !== seat) keep('soloNoTrumpLead', (x) => !trumpLike(x));
    // 3b. Keine Trumpf-Zehn (Karo 10 im Normalspiel) ausspielen: Sie gewinnt selten und verschenkt Augen.
    if (BOT_TUNING.endgame && !solo && state.hands[seat]!.length > 2) keep('noTrump10Lead', (x) => !(trumpLike(x) && !isDulle(x) && !isFuchs(x) && eyes(x) >= 10));
    // 3c. Trumpf nicht von oben ziehen (till): Solange eine Dulle unterwegs ist, keine hohe Dame
    //     (Kreuz, Pik) ausspielen. Sie fällt sonst unter die Dulle oder fehlt später, um den Fuchs
    //     heimzuholen oder einen wertvollen Stich zu nehmen.
    //     In den letzten zwei Stichen nicht: Dann bliebe oft nur, die Dulle in die zweite hinein auszuspielen;
    //     dort rechnen die Probespiele genau.
    if (BOT_TUNING.topLead && !solo && dullenSeen < 2 && !(BOT_TUNING.endgame && state.hands[seat]!.length <= 2)) keep('topLead', (x) => !(x.rank === 'D' && (x.suit === 'kreuz' || x.suit === 'pik') && isTrump(x, scheme) && !promoted(x)));
    // 4. Erst die Fehl-Asse, deren Farbe noch nicht lief (Herz nur, wenn keiner Herz-frei ist).
    if (!solo) {
      const ran = (suit: string) => state.tricks.some((t) => !trumpLike(t.plays[0]!.card) && t.plays[0]!.card.suit === suit);
      keep('aces', (x) => !trumpLike(x) && x.rank === 'A' && !ran(x.suit));
    }
  }
  return pool;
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

/**
 * Gewinnchance der Gegenpartei gegen ein Solo aus Sicht von `seat`. Probeverteilungen zählen nur, wenn
 * die Hand des Solisten (samt schon gespielter Karten) das angesagte Solo auch hergibt: Wer ein Solo
 * spielt, hat meist ein starkes Blatt, und das weiß der Tisch.
 */
export function soloDefenseChance(state: GameState, seat: Seat, rng: () => number): number | null {
  const c = state.contract;
  if (c?.type !== 'solo') return null;
  const played = [...state.tricks.flatMap((t) => t.plays), ...(state.currentTrick?.plays ?? [])].filter((p) => p.seat === c.soloist).map((p) => p.card);
  // Ein Pflichtsolo im letzten Viertel der Runde (oder eine Vorführung) wird oft mit mäßigem Blatt
  // gespielt: dann gibt es keinen Grund, ein starkes Blatt anzunehmen.
  const { dealsLeft, totalDeals } = state.config;
  const forced = c.vorgefuehrt || (c.pflicht && dealsLeft !== undefined && totalDeals !== undefined && dealsLeft < totalDeals * BOT_TUNING.pflichtLateShare);
  if (forced) return partyWinChance(state, seat, BOT_TUNING.soloKontraSamples, rng);
  // Bedingung: Die Hand des Solisten gibt das Solo her. Passt kaum eine Verteilung dazu (etwa weil man
  // selbst die höchsten Trümpfe hält), wird die Bedingung schrittweise gelockert.
  const full = (deal: readonly (readonly Card[])[]) => [...deal[c.soloist]!, ...played];
  for (const min of [BOT_TUNING.soloKontraMinValue, BOT_TUNING.soloKontraMinValue - 1.5, BOT_TUNING.soloKontraMinValue - 3]) {
    const chance = partyWinChance(state, seat, BOT_TUNING.soloKontraSamples, rng, (deal) => soloValue(full(deal), c.kind) >= min, BOT_TUNING.soloKontraSamples * 40);
    if (chance !== null) return chance;
  }
  return partyWinChance(state, seat, BOT_TUNING.soloKontraSamples, rng);
}

/** Darf der Spieler Re/Kontra auch noch geben, nachdem er seine nächste Karte gelegt hat? */
function kontraLegalAfterNextCard(state: GameState, seat: Seat): boolean {
  const probe: GameState = { ...state, hands: state.hands.map((h, i) => (i === seat ? h.slice(1) : h)) };
  return checkAnnouncement(probe, seat, 're-kontra') === null;
}

/** Sitzt der Spieler im laufenden Stich hinten und kann ihn sicher für sich holen? */
function winsCurrentTrick(state: GameState, seat: Seat): boolean {
  const trick = state.currentTrick;
  if (!trick || trick.plays.length !== 3) return false;
  return legalPlays(state).some((card) => {
    const after = applyAction(state, { type: 'play', seat, card: cardId(card) });
    return after.tricks[after.tricks.length - 1]?.winner === seat;
  });
}

function chooseAnnouncement(state: GameState, seat: Seat, level: BotLevel, rng: () => number, leadAce = false): GameAction | null {
  // Persönlichkeit: Der Ansager tut so, als hätte er einen Trumpf mehr, der Vorsichtige einen weniger.
  const style = state.config.botStyles?.[seat] ?? 'normal';
  const adj = style === 'ansager' ? 1 : style === 'vorsichtig' ? -1 : 0;
  const party = state.parties[seat];
  if (!party) return null;
  const legal = legalAnnouncements(state, seat);
  if (legal.length === 0 || !BOT_TUNING.announce) return null;
  const own = state.announcements.filter((a) => a.party === party);
  const soloist = state.contract?.type === 'solo' && state.contract.soloist === seat;
  const defenders = state.contract?.type === 'solo' && !soloist;
  if (defenders) {
    // Gegen ein Solo (till): so lange wie möglich warten und Kontra erst im letzten erlaubten Moment
    // geben, wenn man dann schon mehr über die Verteilung weiß. Früher nur als Zeichen, dass man den
    // ersten Stich bekommt. Ob es sich lohnt, entscheiden Probespiele aus der eigenen Hand heraus
    // (übrige Karten passend verteilt). Das passt sich der Solo-Art an: gegen ein reines Farbsolo
    // reichen andere Karten als gegen ein Buben- oder Damensolo.
    if (!BOT_TUNING.soloKontra || own.length > 0 || !legal.includes('re-kontra') || !isStrongLevel(level)) return null;
    const last = !kontraLegalAfterNextCard(state, seat);
    const signal = state.tricks.length === 0 && winsCurrentTrick(state, seat);
    if (!last && !signal) return null;
    const chance = soloDefenseChance(state, seat, rng);
    return chance !== null && chance >= BOT_TUNING.soloKontraWin - adj * 0.1 ? { type: 'announce', seat, level: 're-kontra' } : null;
  }
  // Gegen eine Armut sitzt beim Mitnehmer ein Haufen Trümpfe: Kontra nur, wenn Probespiele aus der
  // eigenen Hand heraus sehr oft gewinnen (wie gegen ein Solo).
  if (state.contract?.type === 'armut' && party === 'kontra') {
    if (own.length > 0 || !legal.includes('re-kontra') || !isStrongLevel(level)) return null;
    if (state.tricks.length > 0 && kontraLegalAfterNextCard(state, seat)) return null;
    const chance = partyWinChance(state, seat, BOT_TUNING.soloKontraSamples, rng);
    return chance !== null && chance >= BOT_TUNING.soloKontraWin - adj * 0.1 ? { type: 'announce', seat, level: 're-kontra' } : null;
  }
  const { trumps: realTrumps, high, aces } = handStrength(state, seat);
  const trumps = realTrumps + adj;
  const opponentsAnnounced = state.announcements.some((a) => a.party !== party);

  // Profi mit annTiming 'late': erst im letzten erlaubten Moment entscheiden (Kleine Dokoschule: „Ansage zum
  // letztmöglichen Zeitpunkt“), dann ist mehr über die Verteilung bekannt.
  // Variante 'ace' (till): ebenfalls spät, aber auch vor dem Ausspielen eines Asses einer noch nicht gelaufenen Farbe.
  const lateOnly = level === 'profi' && PROFI_TUNING.annMode !== 'till' && PROFI_TUNING.annTiming !== 'first';
  const annNow = lateOnly ? !kontraLegalAfterNextCard(state, seat) || (leadAce && PROFI_TUNING.annTiming === 'ace') : state.tricks.length === 0;
  if (own.length === 0 && legal.includes('re-kontra') && annNow) {
    // Faustregel (till): mindestens 7 Trümpfe, Dulle oder eine weitere hohe Dame (Pik Dame,
    // zweite Kreuz Dame) bzw. ein Schwein, und Asse in zwei Fehlfarben. Mit 8 Trümpfen reicht die hohe
    // Karte auch ohne Asse (Simulation von tills Spiel: mit Ansage im Schnitt +0,6 bis +0,8 Punkte). Gilt für Re wie Kontra.
    const hand = state.hands[seat]!;
    const scheme = trumpScheme(state);
    const has = (suit: string, rank: string) => hand.filter((c) => c.suit === suit && c.rank === rank && isTrump(c, scheme)).length;
    const extraHigh = has('herz', '10') > 0 || has('pik', 'D') > 0 || has('kreuz', 'D') >= (party === 're' ? 2 : 1) || state.schweine.some((x) => x.holder === seat);
    const aceSuits = new Set(hand.filter((c) => c.rank === 'A' && !isTrump(c, scheme)).map((c) => c.suit)).size;
    const strong = soloist ? trumps >= 8 && high >= 3 : BOT_TUNING.annRule === 'till' ? extraHigh && ((trumps >= 7 && aceSuits >= 2) || trumps >= 8) : party === 're' ? trumps >= 7 && high >= 2 && trumps + aces >= 8 : trumps >= 7 && high >= 3;
    if (level === 'profi' && PROFI_TUNING.annMode !== 'till' && !soloist) {
      // Profi: Re/Kontra nach Gewinnchance aus Probespielen statt (nur) nach Faustregel.
      const chance = partyWinChance(state, seat, PROFI_TUNING.annSamples, rng, undefined, PROFI_TUNING.annSamples * 3, PROFI_TUNING.inference);
      const byChance = chance !== null && chance >= PROFI_TUNING.annWin - adj * 0.1;
      const go = PROFI_TUNING.annMode === 'chance' ? byChance : PROFI_TUNING.annMode === 'or' ? strong || byChance : strong && byChance;
      if (go) return { type: 'announce', seat, level: 're-kontra' };
    } else if (strong) return { type: 'announce', seat, level: 're-kontra' };
    // Erwiderung auf eine Ansage der Gegner: verdoppelt den Einsatz, lohnt also nur mit guten Aussichten.
    // „Schwer“ rechnet die Gewinnchance aus Probespielen aus (till: 6 Trümpfe mit Dulle und Kreuz Dame,
    // aber ohne Aufspiel und ohne Fehl-Lücke waren zu wenig; Simulation: −0,9 Punkte durch die Erwiderung).
    if (opponentsAnnounced && trumps >= 6 && high >= 2) {
      // Auch „mittel“ rechnet nach (till: „warum wird auf Ansagen so oft erwidert?“): Die bloße
      // Faustregel erwiderte fast jede Ansage, bei der man selbst ordentlich Trumpf hatte.
      if (!BOT_TUNING.replyChance || (!isStrongLevel(level) && !BOT_TUNING.replyMittel)) return { type: 'announce', seat, level: 're-kontra' };
      const chance = partyWinChance(state, seat, BOT_TUNING.soloKontraSamples, rng);
      if (chance !== null && chance >= BOT_TUNING.replyWin - adj * 0.1) return { type: 'announce', seat, level: 're-kontra' };
    }
  }
  if (!isStrongLevel(level)) return null;
  if (level === 'profi' && PROFI_TUNING.absage) {
    const a = profiAbsage(state, seat, party, legal, rng, leadAce ? PROFI_TUNING.absageWinLead : PROFI_TUNING.absageWin);
    if (a) return a;
  }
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
  // Mittel: Pflichtsolo mit brauchbarer Hand, Lustsolo nur mit sehr klarer.
  const owes = state.config.rules.pflichtsolo && state.config.owesPflichtsolo[seat];
  const solo = bestSolo(state, seat, options);
  if (gesund && solo && owes && solo.v >= BOT_TUNING.pflichtSolo) return solo.r;
  // Lustsolo nur mit sehr klarer Hand.
  if (gesund && solo && solo.v >= BOT_TUNING.mittelLust) return solo.r;
  // Beide Kreuz Damen: Hochzeit (till: „kann der Bot keine Hochzeit ansagen?“). Still allein spielen
  // nur mit einer Hand, die als Karo-Solo sehr klar wäre.
  const hochzeit = options.find((r) => r.type === 'hochzeit');
  if (gesund && hochzeit && BOT_TUNING.mittelHochzeit && soloValue(state.hands[seat]!, 'karo') < BOT_TUNING.mittelLust) return hochzeit;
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
export const BOT_TUNING = { samples: 80, mittelSamples: 30, mittelLust: 10, pflichtSolo: 8.5, announce: true, soloKontra: true, soloKontraSamples: 30, soloKontraWin: 0.75, soloKontraMinValue: 8, pflichtLateShare: 0.25, tableRules: true, endgame: true, topLead: true, aceKeep: true, noSmear: true, dulleLate: true, partnerSafe: true, fuchsRisk: true, fuchsSmear: true, dulleHome: true, mittelHochzeit: true, replyMittel: true, fuchsRiskBy: [0.15, 0.25, 0.35, 0.5] as number[], ruffLast: true, soloSmear: false, soloNoTrumpLead: true, replyChance: true, armutVoids: true, replyWin: 0.6, signals: 0.75, special: 10, careful: true, annRule: 'till' as 'till' | 'alt',
  /** Solo (schwer): ab diesem Faustwert (minus 2) schätzen, grob mit so vielen Verteilungen, die zwei besten genauer. */
  soloPrefilter: 6, soloRough: 8, soloSamples: 30,
  /** Solist (schwer, profi) plant beim Ausspielen seine nächsten Anspiele mit (`PimcOptions.plan`). */
  soloPlan: true,
  /** Nötiger Vorsprung in erwarteten Spielpunkten (Solo minus gesund): Lustsolo, Pflichtsolo, Pflichtsolo in den letzten `pflichtSoon` Spielen. */
  soloMargin: 1, pflichtMargin: -1.5, pflichtMarginLate: -4, pflichtSoon: 8,
};

/**
 * Profi („noch stärker als schwer“): dieselben Faustregeln, dazu Stellschrauben, die per Simulation gegen
 * schwer gemessen wurden (scripts/profi-arena.ts). Jede lässt sich einzeln abschalten, um sie zu messen.
 */
export const PROFI_TUNING = {
  /** Stichproben je Zug. */
  samples: 160,
  /** Stichproben nach Spielphase verteilen (Stich 1–4: 1,5×, 5–8: 1×, danach 0,5×). */
  sampleCurve: false,
  /** Klügeres Bedienen in den Probespielen (0 = aus, 1 = sicher übernehmen, 2 = dazu billige Stiche lassen). */
  smartFollow: 0,
  /** Rechenzeit auf knappe Karten: Anteil der Stichproben für die erste Runde über alle Karten (0 = aus). */
  halving: 0,
  /** Absage erst, wenn so viele frische Stichproben sie bestätigen (0 = ohne Nachprüfung). */
  absageConfirm: 0,
  /** Gelernter Rückschluss (infer-model.ts): Exponent des Gewichts je Verteilung (0 = aus). */
  learned: 0,
  learnedModel: 1,
  /** Baumsuche über Informationsmengen: Durchläufe je Stichprobe und Kandidat (0 = aus), Tiefe, Erkundung. */
  ismcts: 0,
  ismctsDepth: 8,
  ismctsC: 0.7,
  ismctsLeaf: false,
  /** So viele letzte Stiche je Stichprobe genau rechnen. */
  exactTricks: 3,
  /** Bewertung nach Spielpunkten (Wert eines Punkts in Augen; 0 = wie schwer). */
  pointValue: 0,
  /** Rückschluss aus dem Spielverlauf (1 = aus). */
  inference: 0.65,
  /** Faustregeln vor den Probespielen: alle aus (`noRules`) oder einzelne aus (Namen wie in `tableRules`). */
  noRules: false,
  // Fuchs-Regeln aus (till): Ein Profi ohne sie unter drei normalen holt +0,068 ± 0,020 Punkte je Spiel
  // (scripts/fuchs-rule-arena.ts, 600 Blätter); er legt den Fuchs dann öfter, statt ihn festzuhalten.
  rulesOff: ['lastNoValue', 'lastLow', 'ruffLast', 'dulleHome', 'soloSmear', 'dulle', 'partner', 'noSmear', 'aceKeep', 'karo10', 'ruffHigh', 'fuchsSafe', 'fuchsSmear', 'fuchsPenult', 'noFuchsLead'] as string[],
  /** Knappe Entscheidungen zwischen den zwei besten Karten mit so vielen weiteren Stichproben nachrechnen (0 = aus). */
  refine: 120,
  refineDelta: 3,
  /** Abweichende Stellschrauben von schwer (BOT_TUNING), nur während Profi entscheidet. */
  bot: {} as Partial<Record<string, unknown>>,
  /** Rückschluss aus fremden Re/Kontra-Ansagen: Ansager mit unter 6 Trümpfen zählen mit diesem Faktor (1 = aus). */
  annInfer: 1,
  /** Re/Kontra: 'till' (Faustregel wie schwer), 'chance' (Gewinnchance), 'or' / 'and' (beides kombiniert). */
  annMode: 'chance' as 'till' | 'chance' | 'or' | 'and',
  annWin: 0.7,
  annSamples: 60,
  /** Wann Re/Kontra geprüft wird: im ersten Stich ('first', wie schwer) oder im letzten erlaubten Moment ('late'). */
  annTiming: 'late' as 'first' | 'late' | 'ace',
  /** Absagen (keine 90/60/30) nach Wahrscheinlichkeit statt nur, wenn sie schon sicher sind. */
  absage: false,
  absageWin: 0.85,
  /** Schwelle, wenn er gleich ein Ass einer noch nicht gelaufenen Farbe ausspielt (till: dann reicht weniger). */
  absageWinLead: 0.85,
  /** Solo-Entscheidung: Verteilungen für die genaue Schätzung, nötiger Vorsprung für ein Lustsolo. */
  soloSamples: 30,
  soloMargin: 1,
  /**
   * Risiko nach Lage (tills Idee): Liegt die geschätzte Gewinnchance unter `riskBelow`, entscheiden allein die
   * Probespiele (ohne vorsichtige Faustregeln), ab Stich `riskFrom`; `riskPointValue` > 0 gewichtet dann den Sieg.
   */
  riskBelow: 0,
  riskFrom: 2,
  riskPointValue: 0,
  /** Schadensbegrenzung (tills Idee): Unter dieser Gewinnchance zählen unter 90/60/30 mit `savePointValue` Augen je Punkt. */
  saveBelow: 0,
  savePointValue: 30,
};

type ProfiOptions = Partial<PimcOptions> & { noRules?: boolean; rulesOff?: string[]; riskBelow?: number; riskFrom?: number; riskPointValue?: number; saveBelow?: number; savePointValue?: number };

/** Zuletzt gewählte Karte, wenn Profi vor dem Ausspielen noch ansagt (dann wird sie danach gelegt). */
let pendingLead: { key: string; card: Card } | null = null;

function profiPlay(state: GameState, seat: Seat, rng: () => number): GameAction {
  const key = `${seat}|${state.tricks.length}|${state.hands[seat]!.map(cardId).join(',')}`;
  if (pendingLead?.key === key) {
    const card = pendingLead.card;
    pendingLead = null;
    return { type: 'play', seat, card: cardId(card) };
  }
  // Stichproben nach Spielphase (`sampleCurve`): früh mehr (da entscheidet sich viel), spät weniger (dort rechnet
  // das exakte Endspiel ohnehin genau). Im Mittel etwa gleich viel Rechenzeit.
  const t = state.tricks.length;
  const factor = PROFI_TUNING.sampleCurve ? (t < 4 ? 1.5 : t < 8 ? 1 : 0.5) : 1;
  const card = lookahead(state, seat, rng, Math.round(PROFI_TUNING.samples * factor), { ...profiOptions(), plan: planSolo(state, seat) });
  // Till: Wer ein Ass einer noch nicht gelaufenen Farbe ausspielt, sagt vorher an, wenn es sich lohnt.
  if ((PROFI_TUNING.annTiming === 'ace' || PROFI_TUNING.absage) && !state.currentTrick?.plays.length) {
    const scheme = trumpScheme(state);
    const trumpLike = (x: Card) => isTrump(x, scheme) || state.schweine.some((p) => p.suit === x.suit && p.rank === x.rank);
    const ran = state.tricks.some((t) => !trumpLike(t.plays[0]!.card) && t.plays[0]!.card.suit === card.suit);
    if (!trumpLike(card) && card.rank === 'A' && !ran) {
      const ann = chooseAnnouncement(state, seat, 'profi', rng, true);
      if (ann) {
        pendingLead = { key, card };
        return ann;
      }
    }
  }
  return { type: 'play', seat, card: cardId(card) };
}

// ---------------------------------------------------------------------------
// Gott: kennt alle Karten

/** Stellschrauben der Stufe „gott“ (schummelt: sieht alle Hände). */
export const GOTT_TUNING = {
  /** Durchläufe der Baumsuche je erlaubter Karte (mit offenen Karten). */
  iters: 100,
  /** Tiefe der Baumsuche in Karten (danach Probespiel mit offenen Karten und exaktem Endspiel). */
  depth: 4,
  /** Die letzten Stiche genau rechnen. */
  exactTricks: 5,
  /** Re/Kontra bzw. Absage, wenn offene Probespiele so viele Augen über der Grenze ergeben. */
  annMargin: 20,
  /** 'tree': Baumsuche mit offenen Karten von Anfang an; 'profi': bis zum Endspiel wie Profi. */
  mode: 'tree' as 'tree' | 'profi',
};

function gottPlay(state: GameState, seat: Seat, rng: () => number): GameAction {
  const ann = gottAnnouncement(state, seat);
  if (ann) return ann;
  const legal = legalPlays(state);
  const faces = legal.filter((c, i) => legal.findIndex((d) => d.suit === c.suit && d.rank === c.rank) === i);
  if (faces.length === 1) return { type: 'play', seat, card: cardId(faces[0]!) };
  const t = GOTT_TUNING;
  // Variante 'profi': bis zum Endspiel spielt Gott wie Profi (die Gegner kennen die Karten ja nicht),
  // die letzten Stiche rechnet er mit den echten Händen exakt.
  if (t.mode === 'profi' && Math.max(...state.hands.map((h) => h.length)) > t.exactTricks) {
    return profiPlay(visibleSchweine(state, seat), seat, rng);
  }
  const card = pimcChoose(state, seat, faces, t.iters, rng, { special: BOT_TUNING.special, careful: true, exact: true, exactTricks: t.exactTricks, omniscient: true, ismcts: 1, ismctsLeaf: true, ismctsDepth: t.depth });
  return { type: 'play', seat, card: cardId(card) };
}

/** Gott sagt an, wenn das Spiel mit offenen Karten klar ausgeht: Re/Kontra im letzten Moment, Absagen sofort. */
function gottAnnouncement(state: GameState, seat: Seat): GameAction | null {
  const party = state.parties[seat];
  if (!party || !BOT_TUNING.announce) return null;
  const legal = legalAnnouncements(state, seat);
  if (!legal.length) return null;
  const eyesNow = openPlayoutEyes(state, seat);
  const m = GOTT_TUNING.annMargin;
  const goal = party === 're' ? 121 : 120;
  if (legal.includes('re-kontra') && eyesNow >= goal + m && !kontraLegalAfterNextCard(state, seat)) return { type: 'announce', seat, level: 're-kontra' };
  const steps: [AnnouncementLevel, number][] = [
    ['keine90', 151],
    ['keine60', 181],
    ['keine30', 211],
  ];
  for (const [l, need] of steps) if (legal.includes(l) && eyesNow >= need + m) return { type: 'announce', seat, level: l };
  return null;
}

function profiOptions(): ProfiOptions {
  const t = PROFI_TUNING;
  return { refine: t.refine, refineDelta: t.refineDelta, noRules: t.noRules, rulesOff: t.rulesOff, exactTricks: t.exactTricks, pointValue: t.pointValue, inference: t.inference, annInfer: t.annInfer, riskBelow: t.riskBelow, riskFrom: t.riskFrom, riskPointValue: t.riskPointValue || undefined, saveBelow: t.saveBelow, savePointValue: t.savePointValue, smartFollow: t.smartFollow || undefined, halving: t.halving || undefined, ismcts: t.ismcts || undefined, ismctsDepth: t.ismctsDepth, ismctsC: t.ismctsC, ismctsLeaf: t.ismctsLeaf || undefined, learned: t.learned || undefined, learnedModel: t.learnedModel };
}

/** Profi: Absage, wenn die Probespiele sie oft genug schaffen (eigene Partei mit 151/181/211 Augen). */
function profiAbsage(state: GameState, seat: Seat, party: Party, legal: AnnouncementLevel[], rng: () => number, need: number): GameAction | null {
  const steps: [AnnouncementLevel, number][] = [
    ['keine90', 151],
    ['keine60', 181],
    ['keine30', 211],
  ];
  const next = steps.find(([l]) => legal.includes(l));
  if (!next) return null;
  const eyesList = partyEyesSamples(state, seat, PROFI_TUNING.annSamples, rng);
  if (!eyesList || eyesList.length < 8) return null;
  const p = eyesList.filter((e) => e >= next[1]).length / eyesList.length;
  if (p < need) return null;
  // Nachprüfen mit frischen Stichproben: Wer jeden Stich neu schätzt, sagt sonst beim ersten zufällig zu
  // hohen Wert ab (Eichung: geschätzte 95 % treffen im Schnitt nur zu 94 % ein, an der Schwelle seltener).
  if (PROFI_TUNING.absageConfirm > 0) {
    const more = partyEyesSamples(state, seat, PROFI_TUNING.absageConfirm, rng);
    if (!more || more.filter((e) => e >= next[1]).length / more.length < need) return null;
  }
  return { type: 'announce', seat, level: next[0] };
}

/**
 * Schwer: Solo nur, wenn es mehr Spielpunkte erwarten lässt als ein gesundes Spiel mit derselben
 * Hand (`gameEstimate`: übrige Karten vielfach verteilen und durchspielen). Wie till abwägt: Eine Hand,
 * die auch im Normalspiel klar gewinnt, spielt man lieber gesund; ein offenes Pflichtsolo eher, je
 * weniger Spiele noch kommen.
 */
function chooseReservation(state: GameState, seat: Seat, rng: () => number, level: BotLevel = 'schwer'): Reservation {
  const fineSamples = level === 'profi' || level === 'gott' ? PROFI_TUNING.soloSamples : BOT_TUNING.soloSamples;
  const margin0 = level === 'profi' || level === 'gott' ? PROFI_TUNING.soloMargin : BOT_TUNING.soloMargin;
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
      const fine = gameEstimate(state, seat, r.kind, fineSamples, rng).pts;
      if (!best || fine > best.pts) best = { r, pts: fine };
    }
  }
  if (best) {
    const normal = gameEstimate(state, seat, 'gesund', fineSamples, rng).pts;
    // Vorsprung, den ein Lustsolo mindestens bringen muss (deckt Kontra-Risiko und Streuung ab).
    // Ein offenes Pflichtsolo darf etwas schlechter sein: später muss es ohnehin gespielt werden.
    const left = state.config.dealsLeft;
    const margin = !owes ? margin0 : left !== undefined && left < BOT_TUNING.pflichtSoon ? BOT_TUNING.pflichtMarginLate : BOT_TUNING.pflichtMargin;
    // Gott: ein Solo nur, wenn es auch mit den echten Händen aufgeht (offene Probespiele sind sonst zu optimistisch).
    if (best.pts - normal >= margin && (level !== 'gott' || gameEstimate(state, seat, (best.r as Extract<Reservation, { type: 'solo' }>).kind, 1, rng, state.hands).pts > 0)) return best.r;
  }
  if (has('hochzeit')) return has('hochzeit')!;
  if (has('armut')) return has('armut')!;
  return has('gesund')!;
}


export interface PlayReview {
  /** Stichnummer (ab 1). */
  trick: number;
  played: string;
  best: string;
  /** Wie viel die beste Karte im Schnitt mehr wert war (Augen plus Zuschläge für Gewinn und Sonderpunkte). */
  loss: number;
}

/**
 * Spielbericht: An welchen Stellen hätte eine andere Karte im Schnitt deutlich mehr gebracht? Blind
 * gerechnet, nur mit dem Wissen des Spielers in dem Moment (übrige Karten vielfach passend verteilt).
 */
export function reviewPlays(game: GameState, seat: Seat, samples = 40, minLoss = 4): PlayReview[] {
  let s = createGame(game.config, game.initialHands);
  const out: PlayReview[] = [];
  const rng = createRng(4711);
  for (const a of game.actions) {
    if (a.type === 'play' && a.seat === seat && s.phase === 'playing') {
      const legal = legalPlays(s);
      const faces = legal.filter((c, i) => legal.findIndex((d) => d.suit === c.suit && d.rank === c.rank) === i);
      // Abstechen mit einem höheren Schwein kann die Vorausschau nicht bewerten: solche Stellen auslassen.
      const pigChoice = faces.some((c) => pigActivation(s, seat, c) === 'activate');
      if (faces.length > 1 && !pigChoice) {
        const view = visibleSchweine(s, seat);
        const opts = { special: BOT_TUNING.special, careful: BOT_TUNING.careful, signals: BOT_TUNING.signals, exact: BOT_TUNING.endgame, plan: true };
        let scores = pimcScores(view, seat, faces, samples, rng, opts);
        // Knappe Stellen genauer nachrechnen: Mit wenigen Stichproben schwanken die Werte um einige Augen.
        if (scores) {
          const pc = parseCardId(a.card);
          const p0 = faces.findIndex((c) => c.suit === pc.suit && c.rank === pc.rank);
          if (p0 >= 0 && Math.max(...scores) - scores[p0]! >= minLoss / 2) scores = pimcScores(view, seat, faces, samples * 4, rng, opts) ?? scores;
        }
        if (scores) {
          const playedCard = parseCardId(a.card);
          const pi = faces.findIndex((c) => c.suit === playedCard.suit && c.rank === playedCard.rank);
          let bi = 0;
          scores.forEach((v, i) => {
            if (v > scores[bi]!) bi = i;
          });
          const loss = pi >= 0 ? scores[bi]! - scores[pi]! : 0;
          if (loss >= minLoss) out.push({ trick: s.tricks.length + 1, played: a.card, best: cardId(faces[bi]!), loss });
        }
      }
    }
    s = applyAction(s, a);
  }
  return out.sort((x, y) => y.loss - x.loss).slice(0, 3).sort((x, y) => x.trick - y.trick);
}

/** Spielwahl, die `reviewReservation` vergleicht. */
export type ReviewChoice = SoloKind | 'gesund' | 'hochzeit';

export interface ReservationReview {
  /** Was gemeldet wurde und was im Schnitt mehr gebracht hätte; mindestens eines von beiden ist ein Solo. */
  played: ReviewChoice;
  best: ReviewChoice;
  /** Geschätzte Spielpunkte je Spiel (ohne Ansagen und Sonderpunkte; im Bockspiel doppelt). */
  playedPts: number;
  bestPts: number;
  /** Geschätzte Gewinnchance (0–1). */
  playedWin: number;
  bestWin: number;
}

/** Vertrag, der mit den tatsächlichen Meldungen der anderen herauskommt, wenn `seat` stattdessen `own` meldet. */
function contractWith(game: GameState, seat: Seat, own: Reservation): Contract | null {
  let s = createGame(game.config, game.initialHands);
  for (const a of game.actions) {
    if (a.type !== 'declare' || s.phase !== 'reservations') break;
    s = applyAction(s, a.seat === seat ? { ...a, reservation: own } : a);
  }
  return s.contract;
}

/**
 * Spielbericht: Wäre ein Solo (oder ein anderes, oder keins) im Schnitt klar besser gewesen? Blind geschätzt
 * wie bei den Computern (`gameEstimate`): nur mit der eigenen Hand vor dem ersten Stich. null: kein klarer
 * Unterschied, oder der Spieler hatte keine Wahl (Vorführung eines anderen, höheres Solo eines Mitspielers).
 * Armut und Schmeißen lassen sich so nicht schätzen und werden nicht bewertet.
 */
export function reviewReservation(game: GameState, seat: Seat, samples = 200): ReservationReview | null {
  let s = createGame(game.config, game.initialHands);
  let own: Reservation | null = null;
  for (const a of game.actions) {
    if (a.type !== 'declare') break;
    if (a.seat === seat) {
      own = a.reservation;
      break;
    }
    s = applyAction(s, a);
  }
  if (!own || own.type === 'armut' || own.type === 'schmeissen') return null;
  const choiceOf = (r: Reservation) => (r.type === 'solo' ? r.kind : (r.type as 'gesund' | 'hochzeit'));
  const played = choiceOf(own);
  const isSolo = own.type === 'solo';
  const mySolo = (c: Contract | null) => c?.type === 'solo' && c.soloist === seat;
  if (isSolo && !mySolo(game.contract)) return null;

  const legal = legalReservations(s, seat);
  const soli = legal.filter((r): r is Extract<Reservation, { type: 'solo' }> => r.type === 'solo');
  // Gleicher Startwert für jede Wahl: dieselben Verteilungen, der Vergleich schwankt dadurch weniger.
  const estimate = (c: ReviewChoice, n: number, seed: number) => gameEstimate(s, seat, c, n, createRng(seed));
  const candidates: ReviewChoice[] = [];
  // Alle Soli haben denselben Rang: Setzt sich eines gegen die Meldungen der anderen durch, dann jedes.
  if (soli.length && mySolo(contractWith(game, seat, soli[0]!))) {
    const rough = soli.filter((r) => r.kind !== played).map((r) => ({ kind: r.kind, pts: estimate(r.kind, REVIEW_ROUGH, 4711).pts }));
    candidates.push(...rough.sort((x, y) => y.pts - x.pts).slice(0, 3).map((r) => r.kind));
  }
  // Ohne das eigene Solo hätte ein anderer seines gespielt: Dann gibt es kein Normalspiel zum Vergleich.
  const otherSolo = game.reservations.some((r, i) => i !== seat && r?.type === 'solo');
  if (isSolo && !otherSolo) candidates.push(...legal.filter((r) => r.type === 'gesund' || r.type === 'hochzeit').map(choiceOf));
  if (!candidates.length) return null;

  const mine = estimate(played, samples, 815);
  // Ein offenes Pflichtsolo muss ohnehin gespielt werden, deshalb darf es wie bei den Computern etwas schlechter sein.
  const owes = game.config.rules.pflichtsolo && game.config.owesPflichtsolo[seat];
  const left = game.config.dealsLeft;
  const noSoloMargin = !owes ? BOT_TUNING.soloMargin : -(left !== undefined && left < BOT_TUNING.pflichtSoon ? BOT_TUNING.pflichtMarginLate : BOT_TUNING.pflichtMargin);
  let best: { choice: ReviewChoice; pts: number; win: number } | null = null;
  for (const choice of candidates) {
    const e = estimate(choice, samples, 815);
    const margin = choice === 'gesund' || choice === 'hochzeit' ? noSoloMargin : isSolo ? BOT_TUNING.soloMargin : REVIEW_SOLO_MARGIN;
    if (e.pts - mine.pts >= margin && (!best || e.pts > best.pts)) best = { choice, pts: e.pts, win: e.win };
  }
  if (!best) return null;
  const f = game.config.bock ? 2 : 1;
  return { played, best: best.choice, playedPts: mine.pts * f, bestPts: best.pts * f, playedWin: mine.win, bestWin: best.win };
}

/** Verteilungen für die grobe Vorauswahl der Soli in `reviewReservation`. */
const REVIEW_ROUGH = 30;
/**
 * Nötiger Vorsprung für den Rat „besser ein Solo“. Die Schätzung ist für Soli zu optimistisch: An 25 Händen,
 * je 16-mal von „Mittel“ ausgespielt, brachten Hinweise ab 2 Punkten im Schnitt +3,0, die zwischen 1 und 2 nur +0,4.
 */
const REVIEW_SOLO_MARGIN = 2;
