import {
  type Card,
  type GameState,
  type RuleSet,
  type Seat,
  type Trick,
  DEFAULT_RULES,
  cardId,
  cardLabel,
  createGame,
  createSession,
  currentWinningPlayIndex,
  dealHands,
  isTrump,
  knownParty,
  legalPlays,
  nextGame,
  resolveTableSettings,
  simpleBotAction,
} from '@doppelkopf/engine';
import type { Table } from './useTable';

/** Übungsspiel 1: nur das Grundspiel, ohne Schweine und Sonderpunkte. */
export const TUTORIAL_RULES_1: RuleSet = {
  ...DEFAULT_RULES,
  pflichtsolo: false,
  maxSchwein: null,
  specials: { doppelkopf: 'aus', karlchen: 'aus', karlchenGefangen: 'aus', fuchsGefangen: 'aus', fuchsAmSchwanz: 'aus' },
};

/** Übungsspiel 2: mit Sonderpunkten (Fuchs, Karlchen, Doppelkopf), weiter ohne Schweine. */
export const TUTORIAL_RULES_2: RuleSet = { ...DEFAULT_RULES, pflichtsolo: false, maxSchwein: null };

/**
 * Feste Blätter, ausgesucht für den Unterricht: Du sitzt auf Platz 0 und spielst aus.
 * Spiel 1: Du bist Re mit Computer 2 als Partner, die Computer sagen nichts an.
 * Spiel 2: Du hast Fuchs (Karo Ass) und Karlchen (Kreuz Bube), es fallen Sonderpunkte.
 */
export const TUTORIAL_GAMES = {
  1: { seed: 6, rules: TUTORIAL_RULES_1 },
  2: { seed: 36, rules: TUTORIAL_RULES_2 },
} as const;

/** Tisch für ein Übungsspiel: immer dasselbe Blatt, der Mensch auf Platz 0. */
export function tutorialTable(stage: 1 | 2): Table {
  const { seed, rules } = TUTORIAL_GAMES[stage];
  const session = createSession(['Du'], resolveTableSettings({ playerCount: 1, rounds: 4, rules }), { firstDealer: 3 });
  const next = nextGame(session)!;
  const game = createGame(next.config, dealHands(seed, next.config.rules));
  return { session, next, game, human: next.seatPlayers.indexOf(0) as Seat };
}

const SUIT_NAME = { kreuz: 'Kreuz', pik: 'Pik', herz: 'Herz', karo: 'Karo' } as const;
const scheme = (g: GameState) => (g.contract?.type === 'solo' ? g.contract.kind : 'karo');
const colourOf = (g: GameState, c: Card) => (isTrump(c, scheme(g)) ? 'Trumpf' : SUIT_NAME[c.suit]);

/** Erklärt in einem Satz, warum ein Stich an wen ging. */
export function explainTrick(g: GameState, trick: Trick, name: (s: number) => string): string {
  const led = trick.plays[0]!.card;
  const win = trick.plays.find((p) => p.seat === trick.winner)!.card;
  const who = name(trick.winner);
  const s = scheme(g);
  let why: string;
  if (isTrump(win, s) && !isTrump(led, s)) why = `${who} sticht mit ${cardLabel(win)}: Trumpf schlägt jede Fehlfarbe.`;
  else if (isTrump(win, s)) why = `${who} gewinnt mit ${cardLabel(win)}, dem höchsten Trumpf in diesem Stich.`;
  else why = `${who} gewinnt mit ${cardLabel(win)}, der höchsten ${SUIT_NAME[win.suit]}-Karte. Andere Fehlfarben zählen nicht.`;
  return `${why} Der Stich hat ${trick.eyes} Augen.${trick.eyes >= 40 ? ' Mindestens 40 Augen in einem Stich: ein Doppelkopf!' : ''}`;
}

export interface Hint {
  text: string;
  /** Vorgeschlagene Karte (ID), wenn der Mensch am Zug ist. */
  suggest: string | null;
}

/** Tipp für den Menschen: was gerade passiert, was erlaubt ist und welche Karte sich anbietet. */
export function hintFor(g: GameState, human: Seat, name: (s: number) => string, stage: 1 | 2): Hint {
  if (g.phase !== 'playing') return { text: '', suggest: null };
  const trick = g.currentTrick!;
  const last = g.tricks[g.tricks.length - 1];
  if (g.turn !== human) {
    if (trick.plays.length === 0 && last) return { text: explainTrick(g, last, name), suggest: null };
    return { text: `${name(g.turn!)} ist am Zug.`, suggest: null };
  }
  const hand = g.hands[human]!;
  const legal = legalPlays(g);
  const parts: string[] = [];
  if (last && trick.plays.length === 0) parts.push(explainTrick(g, last, name));
  if (trick.plays.length === 0) {
    parts.push('Du spielst aus: Du darfst jede Karte legen. Ein Fehl-Ass in einer Farbe, die noch nicht gespielt wurde, holt oft sicher Augen.');
  } else {
    const ledColour = colourOf(g, trick.plays[0]!.card);
    if (legal.length < hand.length) parts.push(`${ledColour} wurde ausgespielt, und du hast ${ledColour}: Du musst bedienen. Erlaubt sind nur die angehobenen Karten.`);
    else parts.push(`${ledColour} wurde ausgespielt, du hast aber keine. Du darfst jede Karte legen: Mit Trumpf stichst du, sonst wirfst du eine Karte ab.`);
  }
  const action = simpleBotAction(g, human);
  let suggest: string | null = null;
  if (action?.type === 'play') {
    suggest = action.card;
    const card = legal.find((c) => cardId(c) === action.card)!;
    const probe = { ...g, currentTrick: { ...trick, plays: [...trick.plays, { seat: human, card }] } };
    const wins = currentWinningPlayIndex(probe) === trick.plays.length;
    const leader = trick.plays.length ? trick.plays[currentWinningPlayIndex(g)!]!.seat : null;
    const partnerAhead = leader !== null && knownParty(g, human, leader) === g.parties[human] && g.parties[human] !== null;
    let why = '';
    if (trick.plays.length === 0) why = '';
    else if (partnerAhead && !wins) why = ' Dein Partner liegt vorn: Gib ihm ruhig Augen (das heißt „schmieren“).';
    else if (wins) why = ' Damit holst du den Stich.';
    else why = ' Den Stich bekommst du nicht, also gib möglichst wenige Augen ab.';
    parts.push(`Vorschlag: ${cardLabel(card)}.${why}`);
  }
  if (stage === 2 && hand.length <= 5) {
    if (hand.some((c) => c.suit === 'karo' && c.rank === 'A'))
      parts.push('Achtung, du hast noch den Fuchs (Karo Ass). Fangen ihn die Gegner, bekommen sie einen Sonderpunkt. Leg ihn bald in einen Stich, den dein Partner sicher gewinnt.');
    if (hand.some((c) => c.suit === 'kreuz' && c.rank === 'B'))
      parts.push('Du hast noch einen Karlchen (Kreuz Bube). Nur wenn du damit den letzten Stich gewinnst, gibt es einen Punkt. Das klappt selten, verlierst du ihn dort, bekommen die Gegner den Punkt.');
  }
  return { text: parts.join(' '), suggest };
}
