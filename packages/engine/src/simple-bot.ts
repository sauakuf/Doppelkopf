import { type Card, cardId, eyes, sumEyes } from './cards.js';
import { bonnCard, currentWinningPlayIndex, legalAnnouncements, legalPlays, legalReservations, trumpScheme, vorhandOf } from './game.js';
import { cardPower, isKreuzDame, isTrump } from './rules.js';
import { type GameAction, type GameState, type Party, type Reservation, SEATS, type Seat, allPlays } from './types.js';

/**
 * Was `viewer` über die Partei von `seat` wissen kann, ohne fremde Karten zu sehen.
 * Öffentlich sind Solo, Armut und geklärte Hochzeit; sonst verraten Ansagen und
 * gespielte Kreuz Damen die Parteien. null = unbekannt.
 */
export function knownParty(state: GameState, viewer: Seat, seat: Seat): Party | null {
  const actual = state.parties[seat] ?? null;
  if (seat === viewer || actual === null) return actual;
  const c = state.contract;
  if (!c) return null;
  // „Bonn spezial“: Alle haben gesehen, wer mit der zweiten Pik Dame allein spielt.
  if (state.bonn) return actual;
  if (c.type === 'solo' || c.type === 'armut' || c.type === 'geschmissen') return actual;
  // Der Hochzeiter ist offen Re; die übrigen erst nach dem Klärungsstich.
  if (c.type === 'hochzeit') return c.clarifiedAtTrick !== null || seat === c.hochzeiter ? actual : null;
  if (state.phase === 'finished') return actual;

  // Normalspiel oder stille Hochzeit: aus Sicht des Betrachters schlussfolgern.
  const known: (Party | null)[] = SEATS.map(() => null);
  known[viewer] = state.parties[viewer] ?? null;
  for (const a of state.announcements) known[a.seat] = a.party;
  const played = allPlays(state);
  for (const p of played) if (isKreuzDame(p.card)) known[p.seat] = 're';
  // Wer aussetzt und zuschaut (kein Spielsitz), hat keine Hand.
  const ownDamen = (state.hands[viewer] ?? []).filter(isKreuzDame).length + played.filter((p) => p.seat === viewer && isKreuzDame(p.card)).length;
  if (ownDamen === 2) return 'kontra'; // stille Hochzeit des Betrachters
  const re = known.filter((p) => p === 're').length;
  const kontra = known.filter((p) => p === 'kontra').length;
  if (known[seat]) return known[seat]!;
  if (re === 2) return 'kontra';
  if (kontra === 2) return 're';
  // Beide Kreuz Damen gesehen, aber nur ein Re bekannt: Ein Spieler hatte beide (stille Hochzeit).
  if (played.filter((p) => isKreuzDame(p.card)).length === 2) return 'kontra';
  return null;
}

/** Spielstärke einer Karte für die Auswahl (höher ist stärker). */
const power = (state: GameState, card: Card): number => cardPower(card, trumpScheme(state), state.schweine);

const weakest = (state: GameState, cards: Card[]) =>
  cards.slice().sort((a, b) => eyes(a) - eyes(b) || power(state, a) - power(state, b))[0]!;

/** Würde `seat` den Stich mit `card` gerade gewinnen? */
export function takesTrick(state: GameState, seat: Seat, card: Card): boolean {
  const trick = state.currentTrick!;
  const probe = { ...state, currentTrick: { ...trick, plays: [...trick.plays, { seat, card }] } };
  return currentWinningPlayIndex(probe) === trick.plays.length;
}

/**
 * Gewinnt der Partner den Stich sicher? Ja, wenn nach `seat` nur noch Partner kommen,
 * oder wenn seine Karte ein hoher Trumpf ist (ab Kreuz Bube). Ein Fehl-Ass ist nur sicher,
 * wenn die Farbe zum ersten Mal läuft und es nicht Herz ist (Herz hat nur 6 Karten).
 */
export function partnerIsSafe(state: GameState, seat: Seat, partner: Seat): boolean {
  const trick = state.currentTrick!;
  const played = new Set(trick.plays.map((p) => p.seat));
  const after = SEATS.filter((s) => s !== seat && !played.has(s));
  const mine = state.parties[seat];
  if (after.every((s) => knownParty(state, seat, s) === mine)) return true;
  const card = trick.plays.find((p) => p.seat === partner)!.card;
  const sch = trumpScheme(state);
  if (isTrump(card, sch)) return power(state, card) >= 1000 - 4;
  const led = trick.plays[0]!.card;
  if (isTrump(led, sch) || led.suit !== card.suit) return false;
  const roundsBefore = state.tricks.filter((t) => !isTrump(t.plays[0]!.card, sch) && t.plays[0]!.card.suit === card.suit).length;
  return card.rank === 'A' && card.suit !== 'herz' && roundsBefore === 0;
}

/**
 * Erlaubte Karten. Mit „Bonn spezial“ ohne die zweite Pik Dame, wenn sie den Stich machen könnte: Die einfachen
 * Computer wollen nicht aus Versehen allein spielen. Haben sie nur sie, müssen sie.
 */
function playable(state: GameState, seat: Seat): Card[] {
  const legal = legalPlays(state);
  const safe = legal.filter((c) => !(bonnCard(state, seat, c) && takesTrick(state, seat, c)));
  return safe.length ? safe : legal;
}

function chooseCard(state: GameState, seat: Seat): Card {
  const legal = playable(state, seat);
  const trick = state.currentTrick!;
  const sch = trumpScheme(state);
  if (legal.length === 1) return legal[0]!;

  if (trick.plays.length === 0) {
    // Ausspielen: ein Fehl-Ass in einer Farbe, die noch nicht gelaufen ist, sonst die schwächste Karte.
    const ledSuits = new Set(state.tricks.map((t) => (isTrump(t.plays[0]!.card, sch) ? 'trumpf' : t.plays[0]!.card.suit)));
    const ace = legal.find((c) => c.rank === 'A' && !isTrump(c, sch) && !ledSuits.has(c.suit));
    return ace ?? weakest(state, legal);
  }

  const winnerSeat = trick.plays[currentWinningPlayIndex(state)!]!.seat;
  const mine = state.parties[seat] ?? null;
  const partnerWins = mine !== null && knownParty(state, seat, winnerSeat) === mine;
  const last = trick.plays.length === 3;
  const trickEyes = sumEyes(trick.plays.map((p) => p.card));
  const winners = legal.filter((c) => takesTrick(state, seat, c));
  const safe = partnerWins && partnerIsSafe(state, seat, winnerSeat);

  if (safe) {
    // Partner liegt sicher vorn: Augen schmieren, aber keine hohen Trümpfe verschenken.
    const fat = legal.filter((c) => power(state, c) < 1000 - 4);
    const pool = fat.length > 0 ? fat : legal;
    return pool.slice().sort((a, b) => eyes(b) - eyes(a) || power(state, a) - power(state, b))[0]!;
  }
  // Gegner vorn, oder der Partner kann nach mir noch überstochen werden: selbst holen, wenn es sich lohnt.
  if (winners.length > 0 && (last || trickEyes >= 10)) {
    const sorted = winners.slice().sort((a, b) => power(state, a) - power(state, b));
    if (last) return sorted[0]!;
    // Nach mir kommt noch jemand: lieber eine hohe Karte (ab Dame), sonst die zweitkleinste.
    return sorted.find((c) => power(state, c) >= 1000 - 8) ?? sorted[Math.min(sorted.length - 1, 1)]!;
  }
  return weakest(state, legal);
}

/** Re/Kontra (falls noch erlaubt und niemand der Partei angesagt hat) mit starker Hand: viele Trümpfe und mehrere sehr hohe. */
function wantsToAnnounce(state: GameState, seat: Seat): boolean {
  if (state.announcements.some((a) => a.party === state.parties[seat]) || !legalAnnouncements(state, seat).includes('re-kontra')) return false;
  const sch = trumpScheme(state);
  const hand = state.hands[seat]!;
  const trumps = hand.filter((c) => isTrump(c, sch));
  const high = trumps.filter((c) => power(state, c) >= 1000 - 2).length;
  return trumps.length >= 7 && high >= 3;
}

function chooseReservation(state: GameState, seat: Seat): Reservation {
  const options = legalReservations(state, seat);
  return options.find((r) => r.type === 'gesund') ?? options.find((r) => r.type === 'solo' && r.kind === 'normal') ?? options[0]!;
}

/**
 * Rückgabe bei der Armut (till): Fehl möglichst so zurückgeben, dass man selbst in möglichst wenigen
 * Farben Karten behält (frei werden, um abzustechen). Asse bleiben lieber, sonst die kleinsten Karten.
 * Wer selbst zum ersten Stich ausspielt, behält ein Ass sogar dann, wenn er dadurch eine Farbe weniger frei wird,
 * und spielt es auf (till): über 404 Armut-Spiele +0,42 ± 0,16 Punkte und +4,3 ± 1,1 Augen je Spiel. Ohne das
 * Aufspiel kostet dasselbe etwa 0,5 Punkte. Statt des Asses wird nie ein Trumpf mehr abgegeben (−0,36 ± 0,15).
 * Bei Armut mit 4 muss mindestens ein Trumpf zurück, dann der kleinste.
 */
export function armutReturnVoids(state: GameState, hand: Card[], count: number): Card[] {
  const trump = (x: Card) => isTrump(x, 'karo');
  const fehl = hand.filter((x) => !trump(x));
  const trumps = hand.filter(trump).sort((a, b) => power(state, a) - power(state, b));
  const needTrumps = Math.max(count === 4 ? 1 : 0, count - fehl.length);
  const k = count - needTrumps;
  const leads = state.contract?.type === 'armut' && state.contract.partner === vorhandOf(state);
  const aceCost = leads ? 10000 : 100;
  let best: Card[] = [];
  let bestScore = Infinity;
  const pick = (start: number, chosen: Card[]) => {
    if (chosen.length === k) {
      const kept = fehl.filter((x) => !chosen.includes(x));
      const suits = new Set(kept.map((x) => x.suit)).size;
      const aces = chosen.filter((x) => x.rank === 'A').length;
      const score = suits * 1000 + aces * aceCost + chosen.reduce((a, x) => a + eyes(x), 0);
      if (score < bestScore) {
        bestScore = score;
        best = chosen.slice();
      }
      return;
    }
    for (let i = start; i < fehl.length; i++) pick(i + 1, [...chosen, fehl[i]!]);
  };
  pick(0, []);
  return [...best, ...trumps.slice(0, needTrumps)];
}

/**
 * Einfacher Computergegner: meldet "gesund", spielt mit wenigen Faustregeln
 * (Fehl-Ass vorspielen, Partner schmieren, billig stechen, sonst abwerfen) und
 * sagt bei sehr starker Hand Re/Kontra an. Sieht nur, was ein Spieler am Tisch sieht.
 * Liefert die Aktion von `seat`, oder null, wenn dieser Spieler gerade nichts tun muss.
 */
export function simpleBotAction(state: GameState, seat: Seat): GameAction | null {
  const c = state.contract;
  switch (state.phase) {
    case 'reservations':
      return state.turn === seat ? { type: 'declare', seat, reservation: chooseReservation(state, seat) } : null;
    case 'hochzeit-stich':
      // Zieht ein Computer für den Hochzeiter, gilt wie bei seiner eigenen Hochzeit der erste fremde Stich.
      return state.turn === seat ? { type: 'hochzeit-finding', seat, finding: 'erster' } : null;
    case 'armut-geben': {
      if (c?.type !== 'armut' || c.poor !== seat) return null;
      const hand = state.hands[seat]!;
      const trumps = hand.filter((x) => isTrump(x, 'karo'));
      const rest = hand.filter((x) => !isTrump(x, 'karo')).sort((a, b) => eyes(a) - eyes(b));
      return { type: 'armut-give', seat, cards: [...trumps, ...rest.slice(0, c.cardCount - trumps.length)].map(cardId) };
    }
    case 'armut-angebot': {
      if (state.turn !== seat) return null;
      const trumps = state.hands[seat]!.filter((x) => isTrump(x, 'karo')).length;
      return { type: 'armut-answer', seat, accept: trumps >= 7 };
    }
    case 'armut-rueckgabe': {
      if (c?.type !== 'armut' || c.partner !== seat) return null;
      const hand = state.hands[seat]!;
      const sorted = hand
        .slice()
        .sort((a, b) => Number(isTrump(a, 'karo')) - Number(isTrump(b, 'karo')) || eyes(a) - eyes(b) || power(state, a) - power(state, b));
      let back = sorted.slice(0, c.cardCount);
      // Bei Armut mit 4 muss mindestens ein Trumpf zurück: den kleinsten.
      if (c.cardCount === 4 && !back.some((x) => isTrump(x, 'karo'))) {
        const low = hand.filter((x) => isTrump(x, 'karo')).sort((a, b) => power(state, a) - power(state, b))[0]!;
        back = [...back.slice(0, 3), low];
      }
      return { type: 'armut-return', seat, cards: back.map(cardId) };
    }
    case 'playing': {
      if (state.turn !== seat) return null;
      if (wantsToAnnounce(state, seat)) return { type: 'announce', seat, level: 're-kontra' };
      return { type: 'play', seat, card: cardId(chooseCard(state, seat)) };
    }
    default:
      return null;
  }
}

/**
 * Leicht (till): ein Anfänger. Zählt keine Karten und merkt sich keine Fehlfarben, kennt Parteien nur,
 * wenn sie offen sind (Kreuz Dame gelegt, Re/Kontra angesagt). Liegt der bekannte Partner vorn, legt er
 * die kleinste Karte und als Letzter auch mal eine volle Fehlkarte drauf. Sonst geht er drüber, wenn er
 * kann: in Fehl mit dem Ass, sonst mit dem kleinsten Trumpf, der sticht. Geht das nicht, die kleinste.
 * Spielt Fehl-Asse aus, sonst die kleinste Fehlkarte. Kein Lustsolo, Armut erst ab 8 Trümpfen.
 */
export function beginnerAction(state: GameState, seat: Seat): GameAction | null {
  if (state.phase === 'armut-angebot') {
    if (state.turn !== seat) return null;
    return { type: 'armut-answer', seat, accept: state.hands[seat]!.filter((x) => isTrump(x, 'karo')).length >= 8 };
  }
  if (state.phase !== 'playing') return simpleBotAction(state, seat);
  if (state.turn !== seat) return null;
  if (wantsToAnnounce(state, seat)) return { type: 'announce', seat, level: 're-kontra' };
  return { type: 'play', seat, card: cardId(beginnerCard(state, seat)) };
}

function beginnerCard(state: GameState, seat: Seat): Card {
  const legal = playable(state, seat);
  if (legal.length === 1) return legal[0]!;
  const sch = trumpScheme(state);
  const trick = state.currentTrick!;
  const low = (cards: Card[]) => cards.slice().sort((a, b) => power(state, a) - power(state, b) || eyes(a) - eyes(b))[0]!;
  if (trick.plays.length === 0) {
    const fehl = legal.filter((c) => !isTrump(c, sch));
    const ace = fehl.find((c) => c.rank === 'A');
    if (ace) return ace;
    return low(fehl.length ? fehl : legal);
  }
  const winner = trick.plays[currentWinningPlayIndex(state)!]!.seat;
  const mine = state.parties[seat] ?? null;
  const partnerWins = mine !== null && knownParty(state, seat, winner) === mine;
  const last = trick.plays.length === 3;
  if (partnerWins) {
    if (last) {
      const full = legal.filter((c) => !isTrump(c, sch) && (c.rank === 'A' || c.rank === '10'));
      if (full.length) return full[0]!;
    }
    return low(legal);
  }
  const winners = legal.filter((c) => takesTrick(state, seat, c));
  if (winners.length === 0) return low(legal);
  const lead = trick.plays[0]!.card;
  if (!isTrump(lead, sch)) {
    const ace = winners.find((c) => !isTrump(c, sch) && c.rank === 'A');
    if (ace) return ace;
  }
  return low(winners);
}
