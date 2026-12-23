/**
 * Übungsspiel Schafkopf: ein festes Blatt und zu jedem Zug eine Erklärung. Die Texte sagen nur, was man am Tisch
 * selbst wissen kann. Die Karte schlägt der Computer „Meister“ vor, hier steht die Begründung in Worten.
 */
import { type Card, cardId, createDeck, eyes, parseCardId, sameCard } from '@doppelkopf/skat-engine';
import {
  type GameAction, type GameState, type Trick,
  DEFAULT_RULES, PLAYERS, calledAce, createGame, createSession, dealCards, defaultConfig, followSuit, isTrump, knownPartner, legalPlays, modeOf, partnerOf, winningIndex,
} from '@doppelkopf/schafkopf-engine';
import type { SkatDeck } from '../skat/cards';
import { calledLabel, cardLabel, contractLabel, highNames, suitLabel } from './labels';
import type { SchafkopfTable } from './table';

/** Ausgesucht für den Unterricht: Du kommst raus, hast die zwei höchsten Trümpfe und kannst nur eine Farbe rufen. */
const PRACTICE_SEED = 3123;
const ME = 0;

export function practiceTable(): SchafkopfTable {
  const rules = { ...DEFAULT_RULES, kontra: false };
  const session = createSession(['Du'], rules, 1, PLAYERS - 1);
  const names = ['Du', 'Resi', 'Sepp', 'Vroni'];
  return {
    session: { ...session, players: session.players.map((p, i) => ({ ...p, name: names[i]! })) },
    game: createGame(defaultConfig(session.dealer, rules), dealCards(PRACTICE_SEED)),
    levels: ['leicht', 'leicht', 'leicht'],
    seed: PRACTICE_SEED,
  };
}

const nameOf = (t: SchafkopfTable, s: number) => (s === ME ? 'Du' : t.session.players[s]!.name);

/** Spielt `seat` mit mir? null: Das weiß ich noch nicht. */
function withMe(g: GameState, seat: number): boolean | null {
  if (seat === ME) return true;
  if (g.declarer === null) return false;
  if (g.contract?.type !== 'ruf') return g.declarer !== ME && seat !== g.declarer;
  const partner = knownPartner(g, ME);
  if (partner === null) return g.declarer !== ME && seat === g.declarer ? false : null;
  const party = [g.declarer, partner];
  return party.includes(seat) === party.includes(ME);
}

/** Kann eine Karte, die ich weder habe noch gesehen habe, die vorn liegende Karte noch schlagen? */
function canBeBeaten(g: GameState, cards: Card[]): boolean {
  if (cards.length === PLAYERS) return false;
  const mode = modeOf(g.contract);
  const seen = [...g.hands[ME]!, ...cards, ...g.tricks.flatMap((t) => t.plays.map((p) => p.card))];
  return createDeck().some((c) => !seen.some((x) => sameCard(x, c)) && winningIndex([...cards, c], mode) === cards.length);
}

/** Wer den Stich mit welcher Karte bekommen hat, warum, und was man daraus lernt. */
export function explainTrick(t: SchafkopfTable, trick: Trick, deck: SkatDeck): string {
  const g = t.game;
  const mode = modeOf(g.contract);
  const led = trick.plays[0]!.card;
  const win = trick.plays.find((p) => p.seat === trick.winner)!.card;
  const du = trick.winner === ME;
  const who = nameOf(t, trick.winner);
  const out: string[] = [];
  if (isTrump(win, mode) && !isTrump(led, mode)) out.push(`${who} ${du ? 'stichst' : 'sticht'} mit ${cardLabel(win, deck)}, denn Trumpf schlägt jede andere Farbe.`);
  else if (isTrump(win, mode)) out.push(`${who} ${du ? 'gewinnst' : 'gewinnt'} mit ${cardLabel(win, deck)}, dem höchsten Trumpf im Stich.`);
  else out.push(`${who} ${du ? 'gewinnst' : 'gewinnt'} mit ${cardLabel(win, deck)}, der höchsten Karte in ${suitLabel(followSuit(led, mode) as Parameters<typeof suitLabel>[0], deck)}.`);
  out.push(trick.eyes ? `Der Stich hat ${trick.eyes} Augen.` : 'Augen sind keine drin.');
  const ace = calledAce(g.contract);
  const holder = ace && trick.plays.find((p) => sameCard(p.card, ace))?.seat;
  if (ace && typeof holder === 'number' && holder !== ME)
    out.push(`${nameOf(t, holder)} hat ${cardLabel(ace, deck)} gelegt und spielt also mit ${g.declarer === ME ? 'dir' : nameOf(t, g.declarer!)}.`);
  if (g.declarer === ME) {
    const partner = knownPartner(g, ME);
    const sum = g.tricks.reduce((n, x) => n + (x.winner === ME || x.winner === partner ? x.eyes : 0), 0);
    out.push(partner === null ? `Du hast bisher ${sum} Augen.` : `Zusammen habt ihr ${sum} Augen, 61 braucht ihr.`);
  }
  return out.join(' ');
}

/** Steht dieser Stich schon ganz da, und ein Computer kommt als Nächster raus? Dann erst lesen, dann weiter. */
export const mustRead = (g: GameState): boolean => g.phase === 'playing' && g.tricks.length > 0 && g.currentTrick!.plays.length === 0 && g.turn !== ME;

function bidText(g: GameState, deck: SkatDeck): string {
  const { dasAss } = highNames(deck);
  if (g.contract) return `Jemand spielt schon ${contractLabel(g.contract, deck)}. Du müsstest höher gehen, sonst sagst du „Weiter“.`;
  const call = calledLabel('karo', deck);
  return (
    `Zähl zuerst deine Trümpfe: Du hast fünf, darunter die zwei höchsten. Das ist gut für ein Rufspiel, für ein Solo zu wenig. ` +
    `Rufen kannst du nur ${call}: Von ${suitLabel('karo', deck)} hast du eine Karte, aber nicht ${dasAss}. Wer diese Karte hat, spielt dann mit dir. Tippe auf „Ruf ${call}“ und sag an.`
  );
}

function startText(t: SchafkopfTable, deck: SkatDeck): string {
  const g = t.game;
  const c = g.contract!;
  const what = contractLabel(c, deck);
  if (g.declarer === ME) {
    return c.type === 'ruf'
      ? `Du spielst ${what}. Wer die Karte hat, ist dein Partner, sagt es aber nicht. Zusammen braucht ihr 61 der 120 Augen.`
      : `Du spielst ${what}, allein gegen alle drei. ${c.tout ? 'Du musst alle Stiche machen.' : 'Du brauchst 61 der 120 Augen.'}`;
  }
  const who = nameOf(t, g.declarer!);
  if (c.type !== 'ruf') return `${who} spielt ${what}, allein gegen euch drei.`;
  return knownPartner(g, ME) === ME ? `${who} spielt ${what}. Die Karte hast du: Du bist der Partner, und nur du weißt es.` : `${who} spielt ${what}. Du hast die Karte nicht, also spielst du dagegen.`;
}

/** Was man gerade darf: ausspielen, bedienen, stechen oder abwerfen. */
function dutyText(g: GameState, deck: SkatDeck): string {
  const mode = modeOf(g.contract);
  const hand = g.hands[ME]!;
  const legal = legalPlays(g);
  const first = g.currentTrick!.plays[0]?.card;
  const { dasAss } = highNames(deck);
  const ace = calledAce(g.contract);
  const holdAce = !!ace && !g.called && hand.some((c) => sameCard(c, ace));
  if (!first) return `Du kommst raus${legal.length === hand.length ? ' und darfst jede Karte legen' : `. Von der gerufenen Farbe darfst du nur ${dasAss} ausspielen`}.`;
  const suit = followSuit(first, mode);
  const label = suit === 'trumpf' ? 'Trumpf' : suitLabel(suit, deck);
  if (holdAce && suit === ace.suit) return `Die gerufene Farbe liegt: Jetzt musst du ${dasAss} legen.`;
  if (hand.some((c) => followSuit(c, mode) === suit)) return `${label} liegt, und du hast ${label}: Du musst bedienen.`;
  if (suit === 'trumpf') return 'Trumpf liegt, und du hast keinen mehr. Du wirfst eine beliebige Karte ab.';
  return hand.some((c) => isTrump(c, mode)) ? `${label} liegt, und du hast keine Karte davon. Du darfst mit Trumpf stechen oder etwas abwerfen.` : `${label} liegt, und du hast weder diese Farbe noch Trumpf. Du wirfst eine Karte ab.`;
}

function whyLead(g: GameState, card: Card, deck: SkatDeck): string {
  const mode = modeOf(g.contract);
  const declarer = g.declarer === ME;
  if (isTrump(card, mode)) {
    if (!canBeBeaten(g, [card])) return `Überbieten kann das niemand, der Stich gehört also sicher dir.${declarer ? ' Und die Gegner müssen Trümpfe hergeben.' : ''}`;
    return declarer ? 'Wer spielt, zieht den anderen gern die Trümpfe aus der Hand. Dann kommen später deine übrigen Karten leichter durch.' : '';
  }
  const ace = calledAce(g.contract);
  if (ace && !g.called && card.suit === ace.suit && !sameCard(card, ace)) return `Das ist die gerufene Farbe. Jetzt muss ${highNames(deck).dasAss} fallen, und du siehst, wer dein Partner ist.`;
  if (card.rank === 'A') return canBeBeaten(g, [card]) ? 'Das ist die höchste Karte der Farbe. Nur mit Trumpf kann man sie noch stechen.' : 'Die kann niemand mehr stechen, der Stich gehört dir.';
  return eyes(card) <= 4 ? 'Damit riskierst du nur wenige Augen.' : '';
}

function whyFollow(t: SchafkopfTable, card: Card): string {
  const g = t.game;
  const plays = g.currentTrick!.plays;
  const cards = plays.map((p) => p.card);
  const mode = modeOf(g.contract);
  const all = [...cards, card];
  if (winningIndex(all, mode) === cards.length) return canBeBeaten(g, all) ? 'Damit liegst du vorn. Es kann aber noch jemand höher gehen.' : 'Damit gehört der Stich sicher dir.';
  const ahead = plays[winningIndex(cards, mode)]!.seat;
  const mate = withMe(g, ahead);
  const least = legalPlays(g).every((c) => eyes(c) >= eyes(card));
  const who = nameOf(t, ahead);
  if (mate) return eyes(card) >= 10 ? `${who} spielt mit dir und liegt vorn. Also gibst du viele Augen dazu, das heißt „schmieren“.` : `${who} spielt mit dir und liegt vorn, da musst du nicht höher gehen.`;
  if (!least) return '';
  return mate === null ? `Ob ${who} mit dir spielt, weißt du noch nicht. Deshalb gibst du möglichst wenige Augen her.` : 'Den Stich bekommst du nicht, also gibst du möglichst wenige Augen her.';
}

export interface PracticeHint {
  text: string;
  /** Vorgeschlagene Karte. */
  card: string | null;
}

/** Tipp zum aktuellen Stand. `pro`: der Zug des Meisters, `undefined`, solange er noch rechnet. */
export function practiceHint(t: SchafkopfTable, deck: SkatDeck, pro: GameAction | null | undefined): PracticeHint {
  const g = t.game;
  const say = (...parts: string[]): string => parts.filter(Boolean).join(' ');
  if (g.phase === 'finished') return { text: '', card: null };
  if (g.phase === 'bidding') return { text: g.turn === ME ? bidText(g, deck) : 'Reihum sagt jetzt jeder „weiter“ oder ein höheres Spiel an.', card: null };
  const plays = g.currentTrick!.plays;
  const last = g.tricks.at(-1);
  const before = plays.length ? '' : last ? explainTrick(t, last, deck) : startText(t, deck);
  if (g.turn !== ME) return { text: before || 'Jetzt legen die anderen.', card: null };
  const legal = legalPlays(g);
  if (g.hands[ME]!.length === 1) return { text: say(before, 'Jetzt noch deine letzte Karte.'), card: cardId(legal[0]!) };
  const duty = dutyText(g, deck);
  if (legal.length === 1) return { text: say(before, duty, `Dir bleibt nur ${cardLabel(legal[0]!, deck)}.`), card: cardId(legal[0]!) };
  if (pro === undefined) return { text: say(before, duty, 'Ich überlege, was am besten passt …'), card: null };
  if (pro?.type !== 'play' || !legal.some((c) => cardId(c) === pro.card)) return { text: say(before, duty), card: null };
  const card = parseCardId(pro.card);
  return { text: say(before, duty, `Mein Vorschlag: ${cardLabel(card, deck)}.`, plays.length ? whyFollow(t, card) : whyLead(g, card, deck)), card: pro.card };
}

/** Rückblick nach dem Spiel: wer mit wem gespielt hat und was es zählt. */
export function practiceEnd(t: SchafkopfTable, deck: SkatDeck): string {
  const g = t.game;
  const r = g.result!;
  if (r.type !== 'spiel') return 'Ohne Ansage wird neu gegeben. Probier es noch einmal und ruf diesmal.';
  const mine = r.declarer === ME || r.partner === ME;
  const partner = partnerOf(g);
  const need = r.contract!.type !== 'ruf' && r.contract!.tout ? 'Bei Tout zählen nur alle acht Stiche.' : 'Gebraucht werden 61.';
  if (r.contract!.type !== 'ruf') return `${need} Wer allein spielt, bekommt oder zahlt an alle drei, hier je ${r.value} Punkte.`;
  const pair = mine ? `Dein Partner war ${nameOf(t, r.declarer === ME ? partner! : r.declarer!)}.` : `Zusammen gespielt haben ${nameOf(t, r.declarer!)} und ${nameOf(t, partner!)}.`;
  return `${pair} ${need} Jeder Verlierer zahlt ${r.value} Punkte an einen Gewinner. Bei Wenz und Solo spielst du allein gegen drei.`;
}
