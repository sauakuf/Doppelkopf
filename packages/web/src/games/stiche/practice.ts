/**
 * Übungsspiel „Stiche ansagen“: ein festes Blatt, feste Mitspieler und zu jedem Zug eine Erklärung. Vorschläge und Mitspieler
 * folgen derselben einfachen Regel wie die Erklärungen, unabhängig von den Computergegnern des richtigen Spiels.
 * Die Texte sagen nur, was man am Tisch selbst wissen kann.
 */
import {
  type Action, type Card, type GameState, type Suit, type Trick,
  BOT_LEVELS, DEFAULT_RULES, bidSum, cardId, cardLabel, createDeck, createGame, forbiddenBid, legalPlays, sameCard, strength, suitLabel, trumpOf, winningIndex,
} from '@doppelkopf/stiche-engine';
import { tricksText } from './st-news';
import type { StTable } from './st-table';

/** Ausgesucht für den Unterricht: Wer den Vorschlägen folgt, sagt zwei Stiche an, sticht, wirft ab und trifft genau. */
const PRACTICE_SEED = 2118;
const CARDS = 5;
const ME = 0;

/** Du gibst: So hörst du erst die anderen Ansagen und lernst die verbotene Zahl kennen. */
export function stPracticeTable(seed = PRACTICE_SEED): StTable {
  const players = ['Du', 'Herbert', 'Gisela', 'Manfred'].map((name, i) => ({ name, computer: i !== ME, level: BOT_LEVELS[0]! }));
  return { players, rules: DEFAULT_RULES, plan: [CARDS], history: [], totals: players.map(() => 0), game: createGame({ players: players.length, cards: CARDS, dealer: ME, rules: DEFAULT_RULES, seed }), standIns: [], seed };
}

/** Karten, die wahrscheinlich einen Stich machen: hohe Trümpfe, Asse und ein König mit einer kleineren Karte daneben. */
function strongCards(hand: readonly Card[], trump: Suit | null): Card[] {
  return hand.filter((c) => (c.suit === trump ? strength(c) >= 8 : c.rank === 'A' || (c.rank === 'K' && hand.some((x) => x.suit === c.suit && x !== c))));
}

function simpleBid(g: GameState, seat: number): number {
  const n = strongCards(g.hands[seat]!, trumpOf(g)).length;
  if (n !== forbiddenBid(g)) return n;
  // Eins daneben: mehr nur, wenn ein kleiner Trumpf übrig ist, der auch noch stechen kann.
  const spare = g.hands[seat]!.some((c) => c.suit === trumpOf(g) && strength(c) < 8);
  return n < g.cards && (spare || n === 0) ? n + 1 : n - 1;
}

/** Schlägt `c`, später gelegt, die bisher beste Karte? */
const beats = (c: Card, best: Card, trump: Suit | null) => (c.suit === best.suit ? strength(c) > strength(best) : c.suit === trump);

/** Wer noch Stiche braucht, holt sie; wer genug hat, wirft hohe Karten ab, ohne zu gewinnen. */
function simpleCard(g: GameState, seat: number): Card {
  const trump = trumpOf(g);
  const legal = legalPlays(g);
  const value = (c: Card) => strength(c) + (c.suit === trump ? 13 : 0);
  const high = (cs: Card[]) => cs.reduce((a, b) => (value(b) > value(a) ? b : a));
  const low = (cs: Card[]) => cs.reduce((a, b) => (value(b) < value(a) ? b : a));
  const need = g.bids[seat]! > g.won[seat]!;
  if (!g.current.length) return need ? high(legal) : low(legal);
  const best = g.current[winningIndex(g.current, trump)!]!.card;
  const winners = legal.filter((c) => beats(c, best, trump));
  const losers = legal.filter((c) => !beats(c, best, trump));
  const last = g.current.length === g.hands.length - 1;
  if (need) return !winners.length ? low(losers) : last || winners[0]!.suit !== g.current[0]!.card.suit ? low(winners) : high(winners);
  return losers.length ? high(losers) : last ? high(winners) : low(winners);
}

const simpleMove = (g: GameState, seat: number): Action => (g.phase === 'bidding' ? { type: 'bid', seat, tricks: simpleBid(g, seat) } : { type: 'play', seat, card: cardId(simpleCard(g, seat)) });

/** Zug eines Mitspielers im Übungsspiel, sonst null. */
export const stPracticeMove = (t: StTable): Action | null => (t.game.turn === null || t.game.turn === ME ? null : simpleMove(t.game, t.game.turn));

/** Der Stich liegt ganz da, und ein Mitspieler kommt als Nächster raus: erst lesen, dann weiter. */
export const stMustRead = (g: GameState): boolean => g.phase === 'playing' && g.tricks.length > 0 && !g.current.length && g.turn !== ME;

/** Kann eine Karte, die ich weder habe noch gesehen habe, diese noch schlagen? */
function canBeBeaten(g: GameState, card: Card): boolean {
  const seen = [...g.hands[ME]!, ...g.current.map((p) => p.card), ...g.tricks.flatMap((t) => t.plays.map((p) => p.card)), ...(g.trumpCard ? [g.trumpCard] : [])];
  return createDeck().some((c) => !seen.some((x) => sameCard(x, c)) && beats(c, card, trumpOf(g)));
}

/** Wie weit ich mit meiner Ansage bin. */
function standText(g: GameState): string {
  const won = g.won[ME]!;
  const bid = g.bids[ME]!;
  if (won > bid) return `Du hast schon ${tricksText(won)}, angesagt waren ${bid}. Genau treffen geht nicht mehr.`;
  if (won === bid) return bid ? 'Du hast deine Ansage erreicht und darfst jetzt keinen Stich mehr machen.' : 'Du willst gar keinen Stich.';
  const open = bid - won;
  return open > g.hands[ME]!.length ? `Dir fehlen noch ${tricksText(open)}, das geht nicht mehr auf.` : `Du brauchst noch ${tricksText(open)}.`;
}

/** Wer den Stich mit welcher Karte bekommen hat und warum. */
export function stExplainTrick(t: StTable, trick: Trick): string {
  const trump = trumpOf(t.game);
  const led = trick.plays[0]!.card;
  const win = trick.plays.find((p) => p.seat === trick.winner)!.card;
  const du = trick.winner === ME;
  const who = du ? 'Du' : t.players[trick.winner]!.name;
  if (win.suit === trump && led.suit !== trump) return `${who} ${du ? 'stichst' : 'sticht'} mit ${cardLabel(win)}, denn Trumpf schlägt jede andere Farbe.`;
  return `${who} ${du ? 'gewinnst' : 'gewinnt'} mit ${cardLabel(win)}, ${win.suit === trump ? 'dem höchsten Trumpf im Stich' : `der höchsten Karte in ${suitLabel(led.suit)}`}.`;
}

function bidText(g: GameState): string {
  const trump = trumpOf(g)!;
  const strong = strongCards(g.hands[ME]!, trump);
  const no = forbiddenBid(g);
  const bid = simpleBid(g, ME);
  const names = strong.map(cardLabel);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} und ${names.at(-1)}` : names[0];
  return [
    `Zähl die Karten, die wahrscheinlich einen Stich machen: Asse und hohe Trümpfe. Trumpf ist ${suitLabel(trump)}.`,
    list ? `Bei dir ${names.length > 1 ? 'sind' : 'ist'} das ${list}.` : 'Davon hast du keine.',
    no === null ? '' : `Die anderen haben zusammen ${bidSum(g)} angesagt. ${no} darfst du nicht sagen, sonst könnten alle treffen.`,
    `Mein Vorschlag: ${bid === 0 ? 'null Stiche' : tricksText(bid)}.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** Was man gerade darf: ausspielen, bedienen, stechen oder abwerfen. */
function dutyText(g: GameState): string {
  const led = g.current[0]?.card.suit;
  const hand = g.hands[ME]!;
  const trump = trumpOf(g);
  if (!led) return 'Du spielst aus und darfst jede Karte legen.';
  if (hand.some((c) => c.suit === led)) return `${suitLabel(led)} liegt, und du hast ${suitLabel(led)}: Du musst bedienen.`;
  return `${suitLabel(led)} liegt, und du hast keins. Du darfst alles legen${led !== trump && hand.some((c) => c.suit === trump) ? ', mit Trumpf kannst du stechen' : ''}.`;
}

function whyCard(g: GameState, card: Card): string {
  const trump = trumpOf(g);
  const need = g.bids[ME]! > g.won[ME]!;
  if (!g.current.length) {
    if (!need) return 'Mit einer niedrigen Karte bekommt den Stich eher jemand anders.';
    return canBeBeaten(g, card) ? 'Das ist deine stärkste Karte, sie kann aber noch geschlagen werden.' : 'Die kann niemand schlagen, der Stich gehört dir.';
  }
  const wins = beats(card, g.current[winningIndex(g.current, trump)!]!.card, trump);
  const last = g.current.length === g.hands.length - 1;
  if (need) return !wins ? 'Gewinnen kannst du hier nicht, also gibst du deine schwächste Karte her.' : last || !canBeBeaten(g, card) ? 'Damit gehört der Stich dir.' : 'Damit liegst du vorn. Es kann aber noch jemand höher gehen.';
  if (wins) return last ? 'Drunter bleiben geht nicht. Dann gib gleich deine höchste Karte weg.' : 'Drunter bleiben geht nicht. Vielleicht geht noch jemand höher.';
  return 'Diese Karte gewinnt nicht. So wirst du eine hohe Karte los, die dir später einen Stich zu viel bringen könnte.';
}

export interface StPracticeHint {
  text: string;
  /** Vorgeschlagener Zug. */
  move: Action | null;
}

export function stPracticeHint(t: StTable): StPracticeHint {
  const g = t.game;
  const say = (...parts: string[]) => parts.filter(Boolean).join(' ');
  if (g.phase === 'finished') return { text: '', move: null };
  if (g.phase === 'bidding') return g.turn === ME ? { text: bidText(g), move: simpleMove(g, ME) } : { text: 'Ziel ist, die eigene Ansage genau zu treffen. Reihum sagt jeder seine Stiche an. Du gibst, deshalb bist du zuletzt dran.', move: null };
  const last = g.tricks.at(-1);
  const before = g.current.length ? '' : last ? stExplainTrick(t, last) : '';
  if (g.turn !== ME) return { text: say(before, before && standText(g)) || (g.current.length || last ? 'Jetzt legen die anderen.' : 'Alle haben angesagt. Links vom Geber geht es los.'), move: null };
  const legal = legalPlays(g);
  const card = simpleCard(g, ME);
  const move = simpleMove(g, ME);
  if (g.hands[ME]!.length === 1) return { text: say(before, 'Jetzt noch deine letzte Karte.'), move };
  if (legal.length === 1) return { text: say(before, standText(g), dutyText(g), `Dir bleibt nur ${cardLabel(card)}.`), move };
  return { text: say(before, standText(g), dutyText(g), `Mein Vorschlag: ${cardLabel(card)}.`, whyCard(g, card)), move };
}

/** Rückblick nach dem Spiel. */
export function stPracticeEnd(t: StTable): string[] {
  const g = t.game;
  const hit = g.bids[ME] === g.won[ME];
  return [
    `Letzter Stich: ${stExplainTrick(t, g.tricks.at(-1)!)}`,
    `${hit ? `Genau getroffen gibt 10 Punkte und 1 je Stich, hier also ${g.scores![ME]}.` : 'Daneben gibt es in dieser Wertung nichts, egal ob zu viele oder zu wenige Stiche.'} In einer Partie ändert sich die Kartenzahl von Spiel zu Spiel. Wertung und Trumpf stellst du vorher ein.`,
  ];
}
