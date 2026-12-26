import { createRng, pick } from '@doppelkopf/core';
import { type Card, cardId, createDeck, distinctFaces, eyes, parseCardId, sameFace } from './cards.js';
import { applyAction, bonnCard, bonnOpen, createGame, checkAnnouncement, currentWinningPlayIndex, legalAnnouncements, legalPlays, legalReservations, pigActivation, trumpScheme } from './game.js';
import { EXACT_TRICKS, type PimcOptions, type Slips, gameEstimate, openHandsChoose, openPlayoutSamples, partyWinChance, pimcChoose, pimcScores, sampleDeals, soloEstimate, unseenCards } from './pimc.js';
import { type SoloKind, cardPower, isKaroAss, isKreuzDame, isTrump, trumpIndex } from './rules.js';
import { pflichtCost, realNormalPoints, realSoloPoints } from './solo-choice.js';
import { soloForced, soloValue } from './solo-value.js';
import { armutReturnVoids, beginnerAction, knownParty, simpleBotAction, takesTrick } from './simple-bot.js';
import { type AnnouncementLevel, type Contract, type GameAction, type GameState, type Party, type Reservation, SEATS, type Seat, allPlays, allTricks } from './types.js';

/** Spielstärke der Computergegner. */
export type BotLevel = 'random' | 'random+' | 'leicht' | 'mittel' | 'schwer' | 'profi' | 'gott';
export const BOT_LEVELS: readonly BotLevel[] = ['random', 'random+', 'leicht', 'mittel', 'schwer', 'profi', 'gott'];

/** Schwer, Profi und Gott teilen sich alles, was über Mittel hinausgeht. */
const isStrongLevel = (level: BotLevel): boolean => level === 'schwer' || level === 'profi' || level === 'gott';

/**
 * Computergegner in sieben Stufen. Alle außer Gott sehen nur, was ein Spieler am Tisch sieht:
 * die eigene Hand, gespielte Karten, Ansagen und offen bekannte Parteien.
 *
 * - random: zufällige erlaubte Karte; random+: irgendeine Karte, bedient auch falsch.
 * - leicht: Anfänger nach tills Regeln (`beginnerAction`): zählt nicht mit, geht drüber, wenn er kann.
 * - mittel: Faustregeln von schwer plus Vorausschau mit wenigen Stichproben (PIMC), Lustsolo nur mit sehr klarer Hand, Hochzeit
 *   statt stillem Solo, sagt bei starker Hand Re/Kontra an,
 *   spielt nur ein fälliges Pflichtsolo.
 * - schwer: mehr Stichproben, dazu Vorbehalte (Lustsolo, Hochzeit, Armut) und sichere Absagen.
 * - profi: wie schwer, dazu die Stellschrauben in `PROFI_TUNING`.
 * - gott: kennt alle Karten.
 */
export function botAction(state: GameState, seat: Seat, level: BotLevel = 'mittel', rng: () => number = Math.random): GameAction | null {
  // Profi 2 gibt es nicht mehr (war gleich stark wie Profi); alte Spielstände spielen damit als Profi weiter.
  if ((level as string) === 'profi2') level = 'profi';
  if (level === 'random' || level === 'random+') return randomAction(state, seat, level === 'random+', rng);
  // Höheres Schwein: Das darunterliegende Schwein liegt im Stich, und man hält noch beide Karten. Jetzt
  // abstechen, sonst ist die Stufe für den Rest des Spiels verloren.
  if (state.phase === 'playing' && state.turn === seat) {
    const pig = legalPlays(state).find((c) => pigActivation(state, seat, c) === 'activate' && state.hands[seat]!.filter((x) => sameFace(x, c)).length === 2);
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
      if (c?.type !== 'armut' || c.partner !== seat) return simpleBotAction(state, seat);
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
      const card =
        level === 'profi'
          ? profiCard(view, seat, rng)
          : lookahead(view, seat, rng, level === 'schwer' ? BOT_TUNING.samples : BOT_TUNING.mittelSamples, { plan: level === 'schwer' && planSolo(view, seat) });
      return { type: 'play', seat, card: cardId(card) };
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
  const plays = allPlays(state);
  const seen = state.schweine.filter((p) => p.holder === seat || plays.some((x) => x.seat === p.holder && sameFace(x.card, p)));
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
    return { type: 'declare', seat, reservation: options.find((r) => r.type === 'gesund') ?? pick(options, rng) };
  }
  if (state.phase !== 'playing') return simpleBotAction(state, seat);
  if (state.turn !== seat) return null;
  const pool = anyCard && state.config.revokeAllowed?.[seat] ? state.hands[seat]! : legalPlays(state);
  return { type: 'play', seat, card: cardId(pick(pool, rng)) };
}

// ---------------------------------------------------------------------------
// Kartenwahl

/** Der Solist plant beim Ausspielen seine nächsten Anspiele mit (`PimcOptions.plan`). */
const planSolo = (state: GameState, seat: Seat) => BOT_TUNING.soloPlan && state.contract?.type === 'solo' && state.contract.soloist === seat;

/** Gemeinsame Einstellungen der Vorausschau beim Kartenlegen (auch für den Spielbericht). */
export const lookaheadOptions = (): PimcOptions => ({ special: BOT_TUNING.special, signals: BOT_TUNING.signals, exactTricks: EXACT_TRICKS });

/** Jede eigene Karte in vielen möglichen Verteilungen der unbekannten Karten durchspielen (PIMC); `rulesOff`: siehe `tableRules`. */
function lookahead(state: GameState, seat: Seat, rng: () => number, samples: number, extra: Partial<PimcOptions>, rulesOff?: readonly string[]): Card {
  const pool = tableRules(state, seat, distinctFaces(legalPlays(state)), rulesOff);
  return pool.length === 1 ? pool[0]! : pimcChoose(state, seat, pool, samples, rng, { ...lookaheadOptions(), ...extra });
}

/** So viele Stiche rechnet der Profi in den Probespielen genau: kurz vor Schluss alle, die noch kommen. */
export function profiExactTricks(state: GameState): number {
  const left = Math.max(...state.hands.map((h) => h.length));
  return left <= PROFI_TUNING.deepTricks && !bonnOpen(state) ? Math.max(left, EXACT_TRICKS) : EXACT_TRICKS;
}

/**
 * Karte des Profis. Kurz vor Schluss rechnet er die Probespiele genau durch, dafür mit weniger Verteilungen: Die
 * schnelle Spielregel gibt dort hohe Trümpfe falsch aus und ließ den Fuchs des Partners liegen (till, Armut, Stich 8).
 */
function profiCard(state: GameState, seat: Seat, rng: () => number): Card {
  const { samples, search, rulesOff, deepSamples, deepWork } = PROFI_TUNING;
  const left = profiExactTricks(state);
  if (left > EXACT_TRICKS) return lookahead(state, seat, rng, deepSamples, { ...search, refine: 0, exactTricks: left, maxWork: deepWork }, rulesOff);
  const card = lookahead(state, seat, rng, samples, { ...search, plan: planSolo(state, seat) }, rulesOff);
  return PROFI_TUNING.queenForDulle ? (queenForDulle(state, seat, card) ?? card) : card;
}

/**
 * Fiele die Wahl beim Ausspielen auf die eigene Dulle, obwohl ein Gegner die zweite noch haben kann: die Kreuz Dame
 * statt ihrer (till, Armut, Stich 4). Sie holt die zweite genauso heraus, kostet aber 3 statt 10 Augen, und die eigene
 * Dulle ist danach die höchste. Nur, wenn alle schon wissen, zu wem man gehört, sonst verriete die Dame das.
 */
export function queenForDulle(state: GameState, seat: Seat, card: Card): Card | null {
  const scheme = trumpScheme(state);
  const isDulle = (x: Card) => x.suit === 'herz' && x.rank === '10' && trumpIndex(x, scheme) === 0;
  if (state.contract?.type === 'solo' || state.bonn || state.currentTrick?.plays.length || !isDulle(card)) return null;
  if (!state.config.rules.secondDulleBeatsFirst || !unseenCards(state, seat).some(isDulle)) return null;
  const mine = state.parties[seat] ?? null;
  const open = mine !== null && SEATS.every((s) => s === seat || knownParty(state, s, seat) === mine);
  return open ? (state.hands[seat]!.find(isKreuzDame) ?? null) : null;
}

/** Erlaubtes Risiko, den Fuchs zu verlieren, nach Zahl der eigenen Handkarten (till: am Ende mehr Mut). */
export function fuchsRiskLimit(cards: number): number {
  const t = BOT_TUNING.fuchsRiskBy;
  return cards >= 9 ? t[0]! : cards >= 6 ? t[1]! : cards >= 4 ? t[2]! : t[3]!;
}

/** Wie oft schlägt ein Gegner hinter mir den laufenden Stich? Geschätzt über passende Verteilungen. */
function fuchsCatchChance(state: GameState, seat: Seat, opponents: Seat[], samples = 40): number {
  const rng = createRng(state.tricks.length * 131 + seat * 17 + (state.currentTrick?.plays.length ?? 0));
  const deals = sampleDeals(state, seat, samples, rng);
  const caught = deals.filter((deal) => opponents.some((o) => legalPlays({ ...state, hands: deal, turn: o }).some((c) => takesTrick(state, o, c))));
  return deals.length ? caught.length / deals.length : 1;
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
 * `off`: ausgeschaltete Regeln (Namen wie bei `keep`).
 */
export function tableRules(state: GameState, seat: Seat, faces: Card[], off: readonly string[] = []): Card[] {
  const c = state.contract;
  if (!c || state.phase !== 'playing') return faces;
  const scheme = trumpScheme(state);
  const solo = c.type === 'solo';
  // Wer offen allein gegen alle spielt: der Solist oder mit „Bonn spezial“ die zweite Pik Dame.
  const lone = state.bonn?.seat ?? (solo ? c.soloist : null);
  const mine = state.parties[seat] ?? null;
  const promoted = (x: Card) => state.schweine.some((p) => sameFace(p, x));
  const power = (x: Card) => cardPower(x, scheme, state.schweine);
  const trumpLike = (x: Card) => isTrump(x, scheme) || promoted(x);
  const fuchsCounts = lone === null && (state.config.rules.specials.fuchsGefangen !== 'aus' || state.config.rules.specials.fuchsAmSchwanz !== 'aus');
  const isFuchs = (x: Card) => fuchsCounts && isKaroAss(x) && isTrump(x, scheme) && !promoted(x);
  const plays = state.currentTrick?.plays ?? [];
  const gone = allPlays(state);
  const cards = state.hands[seat]!.length;
  const played = new Set(plays.map((p) => p.seat));
  const after = SEATS.filter((s) => s !== seat && !played.has(s));
  const friend = (s: Seat) => mine !== null && knownParty(state, seat, s) === mine;
  const allFriendsAfter = after.every(friend);
  let pool = faces;
  const wild = (x: Card) => bonnCard(state, seat, x);
  const playSuitOf = (x: Card) => (trumpLike(x) ? 'trumpf' : x.suit);
  const keep = (name: string, f: (x: Card) => boolean) => {
    if (off.includes(name)) return;
    // „Bonn spezial“: Ob es sich lohnt, mit der zweiten Pik Dame allein zu spielen, entscheiden immer die
    // Probespiele. Die Faustregeln werfen sie nicht heraus und lassen sie auch nicht als einzige übrig.
    const next = pool.filter((x) => !wild(x) && f(x));
    if (next.length) pool = pool.filter((x) => wild(x) || next.includes(x));
  };

  // 0. Die Dulle nicht vorlegen, solange die zweite noch unterwegs ist und dahinter ein Gegner (oder
  //    Unbekannter) sitzt: Mit „zweite Dulle sticht die erste“ fängt er sie samt Stich.
  const isDulle = (x: Card) => x.suit === 'herz' && x.rank === '10' && isTrump(x, scheme) && !promoted(x);
  const secondBeats = state.config.rules.secondDulleBeatsFirst && !(cards === 1 && state.config.rules.dulleExceptLastTrick);
  const dullenSeen = state.hands[seat]!.filter(isDulle).length + gone.filter((p) => isDulle(p.card)).length;
  // Ausnahme im vorletzten Stich, wenn im letzten die erste Dulle gewinnt: Wer sie bis zum Schluss hält,
  // verliert sie dort an jede früher gelegte. Dann entscheiden die Probespiele (till).
  const penultimateRisk = cards === 2 && state.config.rules.dulleExceptLastTrick;
  if (secondBeats && dullenSeen < 2 && !allFriendsAfter && !penultimateRisk) keep('dulle', (x) => !isDulle(x));

  if (plays.length > 0) {
    const w = plays[currentWinningPlayIndex(state)!]!.seat;
    const partnerHas = w !== seat && friend(w);
    // 1. Sicherer Partnerstich: nicht übernehmen.
    if (partnerHas && allFriendsAfter) keep('partner', (x) => !takesTrick(state, seat, x));
    // 1b. Armut, Trumpfstich (till: „die Meister übertrumpfen sich gegenseitig“): Liegt der Kontra-Partner mit einer
    //     Dame ab Herz oder der Dulle vorn und kommt nur noch der Arme, nicht übernehmen. Der Arme hat höchstens
    //     einzelne Trümpfe, und eine zweite hohe Karte fehlt später gegen den Mitnehmer. In den letzten fünf
    //     Stichen nicht: Dort rechnet Profi genau.
    if (c.type === 'armut' && partnerHas && mine === 'kontra' && cards > 5 && after.length === 1 && after[0] === c.poor && trumpLike(plays[0]!.card)) {
      const top = plays[currentWinningPlayIndex(state)!]!.card;
      if (power(top) >= power({ suit: 'herz', rank: 'D', copy: 1 })) keep('armutPartner', (x) => !takesTrick(state, seat, x));
    }
    // 2. Fuchs nur in sichere Stiche.
    //    Sicher heißt: nur noch Freunde dahinter, oder der Partner liegt mit einer Karte vorn, die keine
    //    noch unbekannte Karte mehr schlagen kann (etwa die letzte Kreuz Dame nach beiden Dullen).
    const partnerUnbeatable = partnerHas && !allFriendsAfter && unseenCards(state, seat).every((x) => after.every((s) => friend(s) || !takesTrick(state, s, x)));
    // 2a. Mit Restrisiko (till): Liegt der Partner vorn und wird sein Stich in den Probeverteilungen
    //     selten geschlagen, darf der Fuchs mit, und die Probespiele entscheiden. Je weniger Karten auf
    //     der Hand, desto mehr Risiko: Später muss der Fuchs ohnehin irgendwo hinein.
    const riskOk = partnerHas && !allFriendsAfter && !partnerUnbeatable && pool.some(isFuchs) &&
      fuchsCatchChance(state, seat, after.filter((s) => !friend(s))) <= fuchsRiskLimit(cards);
    const fuchsSafe = (allFriendsAfter || partnerUnbeatable || riskOk) && (partnerHas || pool.some((x) => isFuchs(x) && takesTrick(state, seat, x)));
    // In den letzten zwei Stichen rechnen die Probespiele genau: Dort darf der Fuchs auch in einen
    // unsicheren Stich, wenn er sonst im letzten ohnehin verloren geht.
    if (!fuchsSafe && cards > 2) keep('fuchsSafe', (x) => !isFuchs(x));
    // 2j. Fuchs schmieren (till: „warum heben beide ihren Fuchs bis zur letzten Runde auf?“): Liegt der
    //     Stich (fast) sicher beim Partner, kommt der Fuchs hinein und nicht eine andere Karte. Die
    //     Probespiele sehen in ihren Verteilungen alle Karten und finden darin später immer einen sicheren
    //     Stich für ihn; am echten Tisch kommt der oft nicht mehr, und der Fuchs fällt am Ende den Gegnern zu.
    if (fuchsSafe && partnerHas) keep('fuchsSmear', (x) => isFuchs(x) && !takesTrick(state, seat, x));
    // 2b. Im vorletzten Stich den Fuchs lieber jetzt in den sicheren Stich als ihn im letzten zu
    //     verlieren. Behalten nur, wenn beide Dullen weg sind und der Re-Partner die zweite Kreuz Dame
    //     noch hat (dann gehört der höchste Trumpf sicher uns).
    if (fuchsSafe && cards === 2 && pool.some(isFuchs)) {
      const partnerHoldsTop =
        mine === 're' &&
        gone.filter((p) => isDulle(p.card)).length >= 2 &&
        state.hands[seat]!.filter(isKreuzDame).length === 1 &&
        !gone.some((p) => isKreuzDame(p.card));
      if (!partnerHoldsTop) keep('fuchsPenult', isFuchs);
    }
    // 2c. Als Letzter in einen Stich, der an die Gegner geht: nichts Wertvolles abwerfen (lieber
    //     selbst stechen oder eine kleine Karte geben).
    if (after.length === 0 && !partnerHas) keep('lastNoValue', (x) => takesTrick(state, seat, x) || eyes(x) < 10);
    // 2d. Als Letzter den Stich mit der kleinsten Karte nehmen, die reicht (eine hohe bleibt für später).
    //     Ausnahme: Karten mit 10 oder mehr Augen (Fuchs, Karo 10), die so sicher heimkommen.
    if (after.length === 0) {
      const winners = pool.filter((x) => !wild(x) && takesTrick(state, seat, x));
      if (winners.length > 1) {
        const low = winners.reduce((a, b) => (power(b) < power(a) ? b : a));
        keep('lastLow', (x) => !winners.includes(x) || x === low || eyes(x) >= 10);
        // Die eigene Dulle heimholen, solange die zweite noch unterwegs ist (till, Stich 10): Sie gewinnt
        // hier sicher, später schlägt sie die zweite, sobald die danach fällt.
        if (dullenSeen < 2 && cards > 1) keep('dulleHome', (x) => isDulle(x) && winners.includes(x));
      }
    }
    // 2h. Als Letzter einen wertvollen Stich, der nicht sicher beim Partner liegt, mit einer billigen
    //     Karte selbst nehmen statt abzuwerfen (till: „warum sticht 2 nicht ab?“).
    // Sitzen dahinter nur noch Partner, lohnt es auch bei wenigen Augen: Sie schmieren dann (till, Stich 8).
    const trickEyes = plays.reduce((a, p) => a + eyes(p.card), 0);
    if (!partnerHas && ((after.length === 0 && trickEyes >= 15) || (after.length > 0 && allFriendsAfter))) {
      const cheap = pool.filter((x) => takesTrick(state, seat, x) && eyes(x) < 10 && !isFuchs(x));
      if (cheap.length) keep('ruffLast', (x) => takesTrick(state, seat, x));
    }
    // 2g. Nicht bedienen können und der Stich geht an einen Gegner: keine Zehn oder kein Ass abwerfen,
    //     solange dahinter kein bekannter Partner sitzt, der ihn noch holen kann (lieber Kleines abwerfen).
    {
      const led = plays[0]!.card;
      const following = pool.some((x) => playSuitOf(x) === playSuitOf(led));
      const friendAfter = after.some(friend);
      if (!following && !partnerHas && !friendAfter) keep('noSmear', (x) => takesTrick(state, seat, x) || eyes(x) < 10);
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
      const voidIn = (s: Seat) => allTricks(state).some((ps) => ps.length > 0 && suitOf(ps[0]!.card) && ps.slice(1).some((p) => p.seat === s && !suitOf(p.card)));
      const opponents = SEATS.filter((s) => s !== seat && !friend(s));
      const seenSuit = state.hands[seat]!.filter(suitOf).length + gone.filter((p) => suitOf(p.card)).length;
      const totalSuit = createDeck(state.config.rules.withNines).filter(suitOf).length;
      const stands = opponents.every((s) => !voidIn(s)) && totalSuit - seenSuit >= opponents.length;
      if (stands && !trumpLike(led) && plays.some((p) => isLedAce(p.card)) && pool.some(isLedAce) && pool.some((x) => !trumpLike(x) && x.suit === led.suit && x.rank !== 'A')) keep('aceKeep', (x) => !isLedAce(x));
    }
    // 2e. Eine Fehlfarbe mit einem kleinen Karo abstechen: dann mit der Karo 10 statt Karo 9 oder König.
    //     Die Zehn ist nicht leichter zu überstechen, bringt aber 10 Augen mehr (till; Probespiele: deutlich besser).
    if (!solo && !trumpLike(plays[0]!.card)) {
      const jackIdx = trumpIndex({ suit: 'karo', rank: 'B', copy: 1 }, scheme);
      const lowKaro = (x: Card) => x.suit === 'karo' && isTrump(x, scheme) && !promoted(x) && !isFuchs(x) && trumpIndex(x, scheme) > jackIdx && takesTrick(state, seat, x);
      const lows = pool.filter(lowKaro);
      if (lows.some((x) => x.rank === '10') && lows.some((x) => x.rank !== '10')) keep('karo10', (x) => !lowKaro(x) || x.rank === '10');
    }
    // 3. Abstechen hoch genug, solange der Fuchs noch unterwegs ist.
    const led = plays[0]!.card;
    const fuchsOut =
      fuchsCounts &&
      state.hands[seat]!.filter(isKaroAss).length + gone.filter((p) => isKaroAss(p.card)).length < 2;
    if (!trumpLike(led) && !partnerHas && !allFriendsAfter && fuchsOut) {
      const jack = trumpIndex({ suit: 'karo', rank: 'B', copy: 1 }, scheme);
      const low = (x: Card) => trumpLike(x) && !promoted(x) && takesTrick(state, seat, x) && jack >= 0 && trumpIndex(x, scheme) > jack;
      if (pool.some(low) && pool.some((x) => trumpLike(x) && !low(x) && !isFuchs(x) && takesTrick(state, seat, x))) keep('ruffHigh', (x) => !low(x));
    }
  } else {
    // Fuchs nicht ausspielen. In den letzten zwei Stichen rechnen die Probespiele genau (Karlchen!),
    // da darf es sein.
    if (pool.some(isFuchs) && cards > 2) keep('noFuchsLead', (x) => !isFuchs(x));
    // 3d. Gegen ein Solo keinen Trumpf ausspielen (till): Das zieht den Mitspielern die Trümpfe und
    //     gibt dem Solisten das Aufspiel zurück.
    if (lone !== null && lone !== seat) keep('soloNoTrumpLead', (x) => !trumpLike(x));
    // 3b. Keine Trumpf-Zehn (Karo 10 im Normalspiel) ausspielen: Sie gewinnt selten und verschenkt Augen.
    if (!solo && cards > 2) keep('noTrump10Lead', (x) => !(trumpLike(x) && !isDulle(x) && !isFuchs(x) && eyes(x) >= 10));
    // 3c. Trumpf nicht von oben ziehen (till): Solange eine Dulle unterwegs ist, keine hohe Dame
    //     (Kreuz, Pik) ausspielen. Sie fällt sonst unter die Dulle oder fehlt später, um den Fuchs
    //     heimzuholen oder einen wertvollen Stich zu nehmen.
    //     In den letzten zwei Stichen nicht: Dann bliebe oft nur, die Dulle in die zweite hinein auszuspielen;
    //     dort rechnen die Probespiele genau.
    if (!solo && dullenSeen < 2 && cards > 2) keep('topLead', (x) => !(x.rank === 'D' && (x.suit === 'kreuz' || x.suit === 'pik') && isTrump(x, scheme) && !promoted(x)));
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
  const trumps = hand.filter((c) => isTrump(c, scheme) || state.schweine.some((s) => sameFace(s, c)));
  const high = trumps.filter((c) => cardPower(c, scheme, state.schweine) >= 1000 - 2).length;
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
  const played = allPlays(state).filter((p) => p.seat === c.soloist).map((p) => p.card);
  if (soloForced(state)) return partyWinChance(state, seat, BOT_TUNING.soloKontraSamples, rng);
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

/** An- oder Absage, die ein Computer dieser Stufe vor seiner nächsten Karte macht (null: keine). */
export function chooseAnnouncement(state: GameState, seat: Seat, level: BotLevel, rng: () => number): GameAction | null {
  // Persönlichkeit: Der Ansager tut so, als hätte er einen Trumpf mehr, der Vorsichtige einen weniger.
  const style = state.config.botStyles?.[seat] ?? 'normal';
  const adj = style === 'ansager' ? 1 : style === 'vorsichtig' ? -1 : 0;
  const party = state.parties[seat];
  if (!party) return null;
  const legal = legalAnnouncements(state, seat);
  if (legal.length === 0 || !BOT_TUNING.announce) return null;
  const own = state.announcements.filter((a) => a.party === party);
  if (state.bonn) {
    // „Bonn spezial“: Einer spielt seit der zweiten Pik Dame allein. Re oder Kontra gibt es dann nur noch mit sehr
    // guten Aussichten, Absagen wie sonst nur, wenn sie sicher sind.
    if (!isStrongLevel(level)) return null;
    if (own.length === 0 && legal.includes('re-kontra') && !kontraLegalAfterNextCard(state, seat)) {
      const chance = partyWinChance(state, seat, BOT_TUNING.soloKontraSamples, rng);
      if (chance !== null && chance >= BOT_TUNING.soloKontraWin - adj * 0.1) return { type: 'announce', seat, level: 're-kontra' };
    }
    return absage(legal, seat, partyEyes(state, party));
  }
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
  const { trumps: realTrumps, high } = handStrength(state, seat);
  const trumps = realTrumps + adj;
  const opponentsAnnounced = state.announcements.some((a) => a.party !== party);

  // Profi entscheidet erst im letzten erlaubten Moment (Kleine Dokoschule: „Ansage zum letztmöglichen
  // Zeitpunkt“), dann ist mehr über die Verteilung bekannt.
  const annNow = level === 'profi' ? !kontraLegalAfterNextCard(state, seat) : state.tricks.length === 0;
  if (own.length === 0 && legal.includes('re-kontra') && annNow) {
    // Faustregel (till): mindestens 7 Trümpfe, Dulle oder eine weitere hohe Dame (Pik Dame,
    // zweite Kreuz Dame) bzw. ein Schwein, und Asse in zwei Fehlfarben. Mit 8 Trümpfen reicht die hohe
    // Karte auch ohne Asse (Simulation von tills Spiel: mit Ansage im Schnitt +0,6 bis +0,8 Punkte). Gilt für Re wie Kontra.
    const hand = state.hands[seat]!;
    const scheme = trumpScheme(state);
    const has = (suit: string, rank: string) => hand.filter((c) => c.suit === suit && c.rank === rank && isTrump(c, scheme)).length;
    const extraHigh = has('herz', '10') > 0 || has('pik', 'D') > 0 || has('kreuz', 'D') >= (party === 're' ? 2 : 1) || state.schweine.some((x) => x.holder === seat);
    const aceSuits = new Set(hand.filter((c) => c.rank === 'A' && !isTrump(c, scheme)).map((c) => c.suit)).size;
    const strong = soloist ? trumps >= 8 && high >= 3 : extraHigh && ((trumps >= 7 && aceSuits >= 2) || trumps >= 8);
    // Profi nimmt statt der Faustregel die Gewinnchance aus Probespielen, als Solist mit eigener Schwelle.
    const win = soloist ? PROFI_TUNING.soloReWin : PROFI_TUNING.annWin;
    const chance = level === 'profi' ? partyWinChance(state, seat, PROFI_TUNING.annSamples, rng, undefined, PROFI_TUNING.annSamples * 3, PROFI_TUNING.search.inference) : null;
    const go = level === 'profi' ? chance !== null && chance >= win - adj * 0.1 : strong;
    if (go) return { type: 'announce', seat, level: 're-kontra' };
    // Als Solist ist damit auch über eine Erwiderung entschieden (gleiche Schwelle).
    if (soloist && level === 'profi') return null;
    // Erwiderung auf eine Ansage der Gegner: verdoppelt den Einsatz, lohnt also nur mit guten Aussichten.
    // „Schwer“ rechnet die Gewinnchance aus Probespielen aus (till: 6 Trümpfe mit Dulle und Kreuz Dame,
    // aber ohne Aufspiel und ohne Fehl-Lücke waren zu wenig; Simulation: −0,9 Punkte durch die Erwiderung).
    if (opponentsAnnounced && trumps >= 6 && high >= 2) {
      // Auch „mittel“ rechnet nach (till: „warum wird auf Ansagen so oft erwidert?“): Die bloße
      // Faustregel erwiderte fast jede Ansage, bei der man selbst ordentlich Trumpf hatte.
      const chance = partyWinChance(state, seat, BOT_TUNING.soloKontraSamples, rng);
      if (chance !== null && chance >= BOT_TUNING.replyWin - adj * 0.1) return { type: 'announce', seat, level: 're-kontra' };
    }
  }
  // Solange die zweite Pik Dame die Parteien noch ändern kann („Bonn spezial“), ist keine Absage sicher.
  if (!isStrongLevel(level) || bonnOpen(state)) return null;
  // Absage nur, wenn sie schon sicher ist: die Gegner können rechnerisch nicht mehr genug bekommen.
  return absage(legal, seat, partyEyes(state, party));
}

/** Absagen und wie viele Augen die Gegner dabei nicht erreichen dürfen. */
const ABSAGEN: readonly [AnnouncementLevel, number][] = [
  ['keine90', 90],
  ['keine60', 60],
  ['keine30', 30],
];

/** Nächste erlaubte Absage, die mit `eyes` eigenen Augen aufgeht. */
function absage(legal: readonly AnnouncementLevel[], seat: Seat, eyes: number): GameAction | null {
  const step = ABSAGEN.find(([l, limit]) => legal.includes(l) && 240 - eyes < limit);
  return step ? { type: 'announce', seat, level: step[0] } : null;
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
  if (gesund && hochzeit && soloValue(state.hands[seat]!, 'karo') < BOT_TUNING.mittelLust) return hochzeit;
  if (gesund) return gesund;
  // Pflicht (Vorführung): das beste Solo.
  return bestSolo(state, seat, options)?.r ?? options[0]!;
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

/** Stellschrauben, per Simulation (scripts/bot-arena.ts) abgestimmt. */
export const BOT_TUNING = {
  /** Stichproben je Zug (schwer, mittel). */
  samples: 80,
  mittelSamples: 30,
  /** Wert eines Sonderpunkts in Augen und Gewicht der Hinweise auf Partner (`PimcOptions`). */
  special: 10,
  signals: 0.75,
  /** Mittel: Schwellen (Wert von `soloValue`) für Lust- und Pflichtsolo. */
  mittelLust: 10,
  pflichtSolo: 8.5,
  /** An- und Absagen überhaupt, Kontra gegen ein Solo. */
  announce: true,
  soloKontra: true,
  /** Kontra gegen ein Solo: Probespiele, nötige Gewinnchance, Mindestwert der Solohand. */
  soloKontraSamples: 30,
  soloKontraWin: 0.75,
  soloKontraMinValue: 8,
  /** Nötige Gewinnchance, um eine gegnerische Ansage zu erwidern. */
  replyWin: 0.6,
  /** Erlaubtes Risiko für den Fuchs bei ab 9, ab 6, ab 4 und weniger Handkarten. */
  fuchsRiskBy: [0.15, 0.25, 0.35, 0.5] as number[],
  /** Solo (schwer): ab diesem Faustwert (minus 2) schätzen, grob mit so vielen Verteilungen, die zwei besten genauer. */
  soloPrefilter: 6,
  soloRough: 8,
  soloSamples: 30,
  /** Solist (schwer, profi) plant beim Ausspielen seine nächsten Anspiele mit (`PimcOptions.plan`). */
  soloPlan: true,
  /** Nötiger Vorsprung in erwarteten Spielpunkten (Solo minus gesund): Lustsolo, Pflichtsolo, Pflichtsolo in den letzten `pflichtSoon` Spielen. */
  soloMargin: 1,
  pflichtMargin: -1.5,
  pflichtMarginLate: -4,
  pflichtSoon: 8,
};

/** Profi („noch stärker als schwer“): was er anders macht, per Simulation gegen schwer gemessen (scripts/profi-arena.ts). */
export const PROFI_TUNING = {
  /** Stichproben je Zug. */
  samples: 160,
  /** Rückschluss aus dem Spielverlauf und Nachrechnen knapper Entscheidungen (`PimcOptions`). */
  search: { inference: 0.65, refine: 120, refineDelta: 3 } as Partial<PimcOptions>,
  // Fuchs-Regeln aus (till): Ein Profi ohne sie unter drei normalen holt +0,068 ± 0,020 Punkte je Spiel
  // (scripts/fuchs-rule-arena.ts, 600 Blätter); er legt den Fuchs dann öfter, statt ihn festzuhalten.
  /** Mit höchstens so vielen Handkarten die Probespiele genau zu Ende rechnen, dann mit so vielen Stichproben. */
  deepTricks: 5,
  deepSamples: 40,
  /** Höchstens so viele gemerkte Stellungen je Zug (`PimcOptions.maxWork`). */
  deepWork: 40000,
  /** Statt der eigenen Dulle in die zweite hinein lieber die Kreuz Dame vorspielen (`queenForDulle`). */
  queenForDulle: true,
  /** Ausgeschaltete Faustregeln (Namen wie in `tableRules`). */
  rulesOff: ['lastNoValue', 'lastLow', 'ruffLast', 'dulleHome', 'dulle', 'partner', 'noSmear', 'aceKeep', 'karo10', 'ruffHigh', 'fuchsSafe', 'fuchsSmear', 'fuchsPenult', 'noFuchsLead'] as string[],
  /** Re/Kontra ab dieser Gewinnchance, geschätzt mit so vielen Probespielen. */
  annWin: 0.7,
  annSamples: 60,
  /**
   * Re als Solist ab dieser geschätzten Gewinnchance. Die Schätzung ist zu optimistisch: Ab 0,75 gewannen in 760
   * Soli rund 75 %. Die Faustregel („schwer“) sagte in 179 davon an und gewann nur 57 %.
   */
  soloReWin: 0.75,
  /** Solo: Verteilungen für den ersten Blick auf alle Soli, so viele davon genauer, und mit wie vielen Verteilungen. */
  soloRough: 12,
  soloFine: 4,
  soloSamples: 100,
  /** Nötiger Vorsprung eines Lustsolos in wirklich erwarteten Spielpunkten. */
  soloMargin: 0.3,
};

// ---------------------------------------------------------------------------
// Gott: kennt alle Karten

/** Stellschrauben der Stufe „gott“ (schummelt: sieht alle Hände). */
const GOTT_TUNING = {
  /** Solo ab dieser Gewinnchance und so vielen Punkten Vorsprung vor dem Spiel ohne Solo (an 991 Händen gemessen). */
  soloWin: 0.7,
  soloMargin: 0.5,
  /** Durchläufe je erlaubter Karte in der schnellen Suche (`openSearch`). */
  fastIters: 5000,
  /** Nur mit „Bonn spezial“: Durchläufe je Karte und Tiefe der langsamen Baumsuche. */
  iters: 300,
  depth: 4,
  /** Die letzten Stiche genau rechnen. */
  exactTricks: 3,
  /**
   * Fehler in allen Probespielen, bei Karten wie bei Ansagen. Ohne sie verlief jedes Probespiel gleich und perfekt nach
   * der Faustregel: Gott spielte den Fuchs vor und sagte „keine 60“ ohne jede Chance an (till). An 479 Spielen geeicht.
   */
  slips: { chance: 0.2, strong: 0.5 } as Slips,
  /** So viele Probespiele je Ansage, und in welchem Anteil davon Re/Kontra bzw. eine Absage aufgehen muss. */
  annSamples: 100,
  annWin: 0.7,
  absageWin: 0.9,
};

function gottPlay(state: GameState, seat: Seat, rng: () => number): GameAction {
  const ann = gottAnnouncement(state, seat, rng);
  if (ann) return ann;
  const faces = distinctFaces(legalPlays(state));
  const { iters, fastIters, depth, exactTricks, slips } = GOTT_TUNING;
  const card = faces.length === 1 ? faces[0]! : openHandsChoose(state, seat, faces, iters, depth, { special: BOT_TUNING.special, exactTricks, fastIters }, { ...slips, rng });
  return { type: 'play', seat, card: cardId(card) };
}

/** Gott sagt an, wenn es in fast allen offenen Probespielen aufgeht: Re/Kontra im letzten Moment, Absagen sofort. */
function gottAnnouncement(state: GameState, seat: Seat, rng: () => number): GameAction | null {
  const party = state.parties[seat];
  if (!party || !BOT_TUNING.announce) return null;
  const legal = legalAnnouncements(state, seat);
  const basic = legal.includes('re-kontra') && !kontraLegalAfterNextCard(state, seat);
  // Solange die zweite Pik Dame die Parteien noch ändern kann („Bonn spezial“), ist keine Absage sicher.
  const further = !bonnOpen(state) && legal.some((l) => l !== 're-kontra');
  if (!basic && !further) return null;
  const { annSamples, annWin, absageWin, slips } = GOTT_TUNING;
  const ends = openPlayoutSamples(state, seat, annSamples, slips, rng).sort((a, b) => b - a);
  // So viele Augen hat die Partei in diesem Anteil der Probespiele mindestens.
  const sureEyes = (share: number) => ends[Math.ceil(share * ends.length) - 1]!;
  if (basic && sureEyes(annWin) >= (party === 're' ? 121 : 120)) return { type: 'announce', seat, level: 're-kontra' };
  return further ? absage(legal, seat, sureEyes(absageWin)) : null;
}

/**
 * Schwer: Solo nur, wenn es mehr Spielpunkte erwarten lässt als ein gesundes Spiel mit derselben
 * Hand (`gameEstimate`: übrige Karten vielfach verteilen und durchspielen). Wie till abwägt: Eine Hand,
 * die auch im Normalspiel klar gewinnt, spielt man lieber gesund; ein offenes Pflichtsolo eher, je
 * weniger Spiele noch kommen.
 */
function chooseReservation(state: GameState, seat: Seat, rng: () => number, level: BotLevel): Reservation {
  const options = legalReservations(state, seat);
  const has = (t: Reservation['type']) => options.find((r) => r.type === t);
  const hand = state.hands[seat]!;
  const soli = options.filter((r): r is Extract<Reservation, { type: 'solo' }> => r.type === 'solo');
  const owes = state.config.rules.pflichtsolo && state.config.owesPflichtsolo[seat];
  if (level === 'profi') return profiReservation(state, seat, rng, options);
  if (level === 'gott') return gottReservation(state, seat, rng, options);
  if (!has('gesund')) return bestSolo(state, seat, options)?.r ?? options[0]!; // Vorführung: ein Solo muss her.
  // Alle erlaubten Soli grob schätzen (wenige Verteilungen), die besten zwei genauer. Ein Faustwert
  // allein übersieht zu viel (z. B. Kreuz-Solo mit zehn Trümpfen, starke Bubensoli).
  // Entschieden wird nach erwarteten Spielpunkten: Solo gegen gesundes Spiel mit derselben Hand.
  let best: { r: Extract<Reservation, { type: 'solo' }>; pts: number } | null = null;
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

/** Liegt das beste Solo beim ersten Blick so viele Punkte unter dem Nötigen, wird nicht weiter gerechnet. */
const SOLO_HOPELESS = 6;

/**
 * Profi: wie `chooseReservation`, aber mit Schätzungen, die an wirklich gespielten Soli geeicht sind
 * (solo-choice.ts). Ein offenes Pflichtsolo spielt er mit schwachem Blatt nur, wenn Warten noch mehr kostet
 * (till: Herz-Solo mit 25 % Gewinnchance, obwohl noch vier Spiele kamen).
 */
function profiReservation(state: GameState, seat: Seat, rng: () => number, options: Reservation[]): Reservation {
  const { soloRough, soloFine, soloSamples, soloMargin } = PROFI_TUNING;
  const without = options.find((r) => r.type === 'hochzeit') ?? options.find((r) => r.type === 'armut') ?? options.find((r) => r.type === 'gesund');
  const owes = state.config.rules.pflichtsolo && state.config.owesPflichtsolo[seat];
  // Bei der Vorführung gibt es nichts anderes als ein Solo.
  const need = !without ? -Infinity : owes ? pflichtCost(state.config) : soloMargin;
  type Solo = Extract<Reservation, { type: 'solo' }>;
  const rate = (soli: Solo[], samples: number) =>
    soli.map((r) => ({ r, pts: realSoloPoints(r.kind, gameEstimate(state, seat, r.kind, samples, rng).pts) })).sort((x, y) => y.pts - x.pts);
  const rough = rate(options.filter((r): r is Solo => r.type === 'solo'), soloRough);
  // Weit unter dem Nötigen: Das genaue Nachrechnen ändert daran nichts mehr.
  if (without && (!rough.length || rough[0]!.pts < need - SOLO_HOPELESS)) return without;
  const solo = rate(rough.slice(0, soloFine).map(({ r }) => r), soloSamples)[0]!;
  if (!without) return solo.r;
  // Mit beiden Kreuz Damen hieße „gesund“ still allein zu spielen: Verglichen wird mit der Hochzeit.
  const normal = realNormalPoints(gameEstimate(state, seat, without.type === 'hochzeit' ? 'hochzeit' : 'gesund', soloSamples, rng).pts, without.type === 'armut');
  const edge = (solo.pts - normal) * (state.config.bock ? 2 : 1);
  return edge >= need ? solo.r : without;
}

/** Gott: jedes Solo mit den echten Händen durchspielen, die besten genauer (`Slips`). Geeicht an 130 gespielten Soli. */
function gottReservation(state: GameState, seat: Seat, rng: () => number, options: Reservation[]): Reservation {
  const { slips, soloWin, soloMargin } = GOTT_TUNING;
  type Solo = Extract<Reservation, { type: 'solo' }>;
  const without = options.find((r) => r.type === 'hochzeit') ?? options.find((r) => r.type === 'armut') ?? options.find((r) => r.type === 'gesund');
  const owes = state.config.rules.pflichtsolo && state.config.owesPflichtsolo[seat];
  const estimate = (choice: SoloKind | 'gesund' | 'hochzeit', samples: number) => gameEstimate(state, seat, choice, samples, rng, state.hands, false, slips);
  const rate = (soli: Solo[], samples: number) => soli.map((r) => ({ r, ...estimate(r.kind, samples) })).sort((x, y) => y.pts - x.pts);
  const rough = rate(options.filter((r): r is Solo => r.type === 'solo'), 12);
  if (without && (!rough.length || (!owes && rough[0]!.win < 0.5))) return without;
  const solo = rate(rough.slice(0, 3).map(({ r }) => r), 60)[0]!;
  if (!without) return solo.r;
  if (!owes && solo.win < soloWin) return without;
  const normal = estimate(without.type === 'hochzeit' ? 'hochzeit' : 'gesund', 60).pts;
  return solo.pts - normal >= soloMargin ? solo.r : without;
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
      const faces = distinctFaces(legalPlays(s));
      const played = faces.findIndex((c) => sameFace(c, parseCardId(a.card)));
      // Abstechen mit einem höheren Schwein kann die Vorausschau nicht bewerten: solche Stellen auslassen.
      const pigChoice = faces.some((c) => pigActivation(s, seat, c) === 'activate');
      if (faces.length > 1 && played >= 0 && !pigChoice) {
        const scoresOf = (n: number) => pimcScores(visibleSchweine(s, seat), seat, faces, n, rng, { ...lookaheadOptions(), plan: true });
        const lossOf = (scores: number[]) => Math.max(...scores) - scores[played]!;
        let scores = scoresOf(samples);
        // Knappe Stellen genauer nachrechnen: Mit wenigen Stichproben schwanken die Werte um einige Augen.
        if (scores && lossOf(scores) >= minLoss / 2) scores = scoresOf(samples * 4) ?? scores;
        if (scores && lossOf(scores) >= minLoss) out.push({ trick: s.tricks.length + 1, played: a.card, best: cardId(faces[scores.indexOf(Math.max(...scores))]!), loss: lossOf(scores) });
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
 * (`gameEstimate`, `realistic` wie die angezeigte Gewinnchance): nur mit der eigenen Hand vor dem ersten Stich. null: kein klarer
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
  const estimate = (c: ReviewChoice, n: number, seed: number) => gameEstimate(s, seat, c, n, createRng(seed), undefined, true);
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
