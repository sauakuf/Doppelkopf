import { BOT_NAMES, randomBotNames } from './bot-names';
import {
  type AnnouncementLevel,
  type Card,
  type GameAction,
  type GameState,
  type RuleSet,
  type Seat,
  type Trick,
  DEFAULT_RULES,
  cardId,
  cardLabel,
  createDeck,
  createGame,
  applyAction,
  createSession,
  currentWinningPlayIndex,
  dealHands,
  isTrump,
  knownParty,
  partnerIsSafe,
  legalPlays,
  nextGame,
  resolveTableSettings,
  sameCard,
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
 * Feste Blätter, ausgesucht für den Unterricht: Du sitzt auf Platz 0 und spielst auf.
 * Spiel 1: Du bist Re mit Computer 2 als Partner, die Computer sagen nichts an.
 * Spiel 2: Du hast Fuchs (Karo Ass) und Karlchen (Kreuz Bube), es fallen Sonderpunkte.
 */
export const TUTORIAL_GAMES = {
  1: { seed: 6, rules: TUTORIAL_RULES_1 },
  2: { seed: 36, rules: TUTORIAL_RULES_2 },
} as const;

/** Lustige Namen für die Computer im Tutorial (dieselben wie am normalen Tisch). */
export const FUNNY_NAMES = BOT_NAMES;

/** Drei verschiedene Namen aus FUNNY_NAMES. */
export function pickNames(rand: () => number = Math.random): string[] {
  return randomBotNames(3, [], rand);
}

/** Tisch für ein Übungsspiel: immer dasselbe Blatt, der Mensch auf Platz 0, Computer mit lustigen Namen. */
export function tutorialTable(stage: 1 | 2, names: string[] = pickNames()): Table {
  const { seed, rules } = TUTORIAL_GAMES[stage];
  const session = createSession(['Du'], resolveTableSettings({ playerCount: 1, rounds: 4, rules }), { firstDealer: 3, levels: ['leicht', 'leicht', 'leicht'] });
  session.players.forEach((p, i) => {
    if (i > 0 && names[i - 1]) p.name = names[i - 1]!;
  });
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
  const du = who === 'Du';
  const s = scheme(g);
  let why: string;
  if (isTrump(win, s) && !isTrump(led, s)) why = `${who} ${du ? 'stichst' : 'sticht'} mit ${cardLabel(win)}: Trumpf schlägt jede Fehlfarbe.`;
  else if (isTrump(win, s)) why = `${who} ${du ? 'gewinnst' : 'gewinnt'} mit ${cardLabel(win)}, dem höchsten Trumpf in diesem Stich.`;
  else why = `${who} ${du ? 'gewinnst' : 'gewinnt'} mit ${cardLabel(win)}, der höchsten ${SUIT_NAME[win.suit]}-Karte. Andere Fehlfarben zählen nicht.`;
  return `${why} Der Stich hat ${trick.eyes} Punkte.${trick.eyes >= 40 ? ' Mindestens 40 Punkte in einem Stich: ein Doppelkopf!' : ''}`;
}

const PARTY = { re: 'Re', kontra: 'Kontra' } as const;
const ABSAGE = { keine90: 'keine 90', keine60: 'keine 60', keine30: 'keine 30', schwarz: 'schwarz' } as const;

/** Erklärt Ansagen aus dem laufenden und dem letzten Stich. */
export function announceNotes(g: GameState, name: (s: number) => string): string[] {
  const now = g.tricks.length + 1;
  return g.announcements
    .filter((a) => a.trickNumber >= now - 1)
    .map((a) => {
      const who = name(a.seat);
      const du = who === 'Du';
      const party = PARTY[a.party];
      if (a.level === 're-kontra') {
        const has = a.party === 're' ? 'eine Kreuz Dame' : 'keine Kreuz Dame';
        return du
          ? `Du hast „${party}“ angesagt. Jetzt wissen alle, dass du ${party} spielst, und das Spiel zählt einen Spielpunkt mehr.`
          : `${who} hat „${party}“ angesagt. Das heißt: ${who} hat ${has}, spielt also ${party} und traut sich den Sieg zu. Das Spiel zählt dadurch einen Spielpunkt mehr, egal wer gewinnt.`;
      }
      const lvl = ABSAGE[a.level];
      const goal = a.level === 'schwarz' ? 'keinen einzigen Stich bekommen' : `weniger als ${lvl.slice(6)} Punkte bekommen`;
      return `${du ? 'Du hast' : `${who} hat`} „${lvl}“ abgesagt: Die Gegner sollen ${goal}. Klappt das, gibt es einen Spielpunkt mehr. Wenn nicht, verliert ${party}.`;
    });
}

/**
 * Warum sich eine Karte zum Aufspielen eignet. Die Karte selbst wählt der Computer „Meister“ (`profi`);
 * hier steht nur die passende Begründung in Worten.
 */
export function leadWhy(g: GameState, hand: readonly Card[], card: Card): string {
  const s = scheme(g);
  const ledSuits = new Set(g.tricks.map((t) => t.plays[0]!.card).filter((c) => !isTrump(c, s)).map((c) => c.suit));
  if (!isTrump(card, s)) {
    const suit = SUIT_NAME[card.suit];
    const mine = hand.filter((c) => !isTrump(c, s) && c.suit === card.suit).length;
    if (card.rank === 'A' && !ledSuits.has(card.suit))
      return `Ein Ass in einer Farbe, die noch nicht gespielt wurde, geht oft durch und holt sicher Punkte.${card.suit === 'herz' ? ' Bei Herz (nur sechs Karten) ist das Risiko etwas größer, aber im ersten Durchgang meist noch gut.' : ''}`;
    if (card.rank === 'A') return `${suit} ist schon gelaufen. Das Ass ist trotzdem noch die höchste ${suit}-Karte: Wer noch ${suit} hat, muss bedienen.`;
    if (mine === 1) return `Das ist deine letzte ${suit}-Karte. Danach bist du in ${suit} frei: Wird ${suit} noch einmal aufgespielt, darfst du mit Trumpf stechen.`;
    if (card.rank === '10') return `Damit spielst du ${suit} an. Wer noch ${suit} hat, muss bedienen, und hat dein Partner kein ${suit} mehr, kann er den Stich mit Trumpf holen.`;
    return `Eine kleine ${suit}-Karte kostet wenig Punkte. Wer in ${suit} schon frei ist, sticht, und hat dein Partner kein ${suit} mehr, kann er den Stich mit Trumpf holen.`;
  }
  const high = card.rank === 'D' || (card.suit === 'herz' && card.rank === '10');
  if (card.suit === 'herz' && card.rank === '10') return 'Die Dulle ist der höchste Trumpf. Damit holst du den Stich, und dein Partner kann Punkte dazugeben.';
  if (high) return `Mit einem hohen Trumpf ziehst du den Gegnern Trümpfe aus der Hand. Später gehen deine Fehlfarben dann leichter durch.`;
  if (card.rank === 'B') return 'Ein Bube als Trumpf kostet nur 2 Punkte. So kommen die Trümpfe der anderen heraus, ohne dass du einen hohen Trumpf opferst.';
  return `Ein kleiner Trumpf bringt wenig Punkte in Gefahr. Dein Partner kann den Stich übernehmen, und die Gegner müssen Trumpf bedienen.`;
}

/**
 * Steht der Stich schon fest? Nur aus Tischwissen von `viewer`: Keine Karte, die er nicht kennt
 * (nicht in seiner Hand, noch nicht gespielt), könnte die aktuell führende Karte noch schlagen.
 * Wer nach ihm sitzt und nur Partner ist, zählt nicht.
 */
function trickIsDecided(g: GameState, viewer: Seat, plays: { seat: Seat; card: Card }[]): boolean {
  const played = new Set(plays.map((p) => p.seat));
  const after = ([0, 1, 2, 3] as Seat[]).filter((s) => !played.has(s));
  const mine = g.parties[viewer];
  if (after.every((s) => mine !== null && knownParty(g, viewer, s) === mine)) return true;
  const seen = [...g.hands[viewer]!, ...g.tricks.flatMap((t) => t.plays.map((p) => p.card)), ...plays.map((p) => p.card)];
  const unseen = createDeck(g.config.rules.withNines).filter((c) => !seen.some((x) => sameCard(x, c)));
  const trick = g.currentTrick!;
  const lead = currentWinningPlayIndex({ ...g, currentTrick: { ...trick, plays } })!;
  return unseen.every((c) => {
    const probe = { ...g, currentTrick: { ...trick, plays: [...plays, { seat: after[0]!, card: c }] } };
    return currentWinningPlayIndex(probe) === lead;
  });
}

export interface Hint {
  text: string;
  /** Vorgeschlagene Karte (ID), wenn der Mensch am Zug ist. */
  suggest: string | null;
}

/** Was der Computer „Meister“ an dieser Stelle tun würde: eine Karte, vorher vielleicht eine Ansage. */
export interface ProTip {
  card: string;
  announce?: AnnouncementLevel;
}

/**
 * Vorschlag des Computers „Meister“ (`profi`) für den Menschen: Sagt er erst an, wird danach noch die Karte
 * erfragt. `ask` rechnet einen Zug (in der App im Hintergrund, in Tests direkt).
 */
export async function proTip(g: GameState, human: Seat, ask: (g: GameState, seat: Seat) => Promise<GameAction | null>): Promise<ProTip | null> {
  let a = await ask(g, human);
  let announce: AnnouncementLevel | undefined;
  if (a?.type === 'announce') {
    announce = a.level;
    a = await ask(applyAction(g, a), human);
  }
  return a?.type === 'play' ? { card: a.card, announce } : null;
}

/**
 * Tipp für den Menschen: was gerade passiert, was erlaubt ist und welche Karte sich anbietet. Die Karte schlägt
 * der Computer „Meister“ vor (`pro`); solange er noch rechnet (`undefined`), steht nur die Lage da. Kann er
 * nichts liefern (`null`), springt die einfache Spielregel ein.
 */
export function hintFor(g: GameState, human: Seat, name: (s: number) => string, stage: 1 | 2, pro?: ProTip | null): Hint {
  if (g.phase !== 'playing') return { text: '', suggest: null };
  const trick = g.currentTrick!;
  const last = g.tricks[g.tricks.length - 1];
  const notes = announceNotes(g, name);
  if (g.turn !== human) {
    if (trick.plays.length === 0 && last) return { text: [explainTrick(g, last, name), ...notes].join(' '), suggest: null };
    return { text: [`${name(g.turn!)} ist am Zug.`, ...notes].join(' '), suggest: null };
  }
  const hand = g.hands[human]!;
  const legal = legalPlays(g);
  const parts: string[] = [];
  if (last && trick.plays.length === 0) parts.push(explainTrick(g, last, name));
  parts.push(...notes);
  if (trick.plays.length === 0) {
    parts.push('Du spielst auf: Du darfst jede Karte legen.');
  } else {
    const ledColour = colourOf(g, trick.plays[0]!.card);
    if (hand.some((c) => colourOf(g, c) === ledColour))
      parts.push(`${ledColour} wurde aufgespielt, und du hast ${ledColour}: Du musst bedienen.${legal.length < hand.length ? ' Erlaubt sind nur die angehobenen Karten.' : ''}`);
    else if (ledColour === 'Trumpf') parts.push('Trumpf wurde aufgespielt, du hast aber keinen mehr. Du darfst jede Karte legen und wirfst eine ab.');
    else parts.push(`${ledColour} wurde aufgespielt, du hast aber keine. Du darfst jede Karte legen: Mit Trumpf stichst du, sonst wirfst du eine Karte ab.`);
  }
  if (pro === undefined) {
    parts.push('Der Meister überlegt noch, welche Karte am besten passt …');
    return { text: parts.join(' '), suggest: null };
  }
  const fallback = simpleBotAction(g, human);
  const pick = pro && legal.some((c) => cardId(c) === pro.card) ? pro.card : fallback?.type === 'play' ? fallback.card : null;
  let suggest: string | null = null;
  if (pro?.announce && stage === 2) {
    const party = g.parties[human];
    const label = pro.announce === 're-kontra' ? (party === 're' ? 'Re' : 'Kontra') : ABSAGE[pro.announce];
    parts.push(
      pro.announce === 're-kontra'
        ? `Der Meister würde jetzt „${label}“ ansagen: Deine Karten sind stark genug, und das Spiel zählt dann einen Punkt mehr. Das kannst du über die Ansage-Knöpfe selbst tun.`
        : `Der Meister würde jetzt „${label}“ absagen: Er rechnet fest damit, dass die Gegner das nicht mehr schaffen.`,
    );
  }
  if (pick) {
    suggest = pick;
    const card = legal.find((c) => cardId(c) === pick)!;
    const probe = { ...g, currentTrick: { ...trick, plays: [...trick.plays, { seat: human, card }] } };
    const wins = currentWinningPlayIndex(probe) === trick.plays.length;
    const leader = trick.plays.length ? trick.plays[currentWinningPlayIndex(g)!]!.seat : null;
    const partnerAhead = leader !== null && knownParty(g, human, leader) === g.parties[human] && g.parties[human] !== null;
    const safe = partnerAhead && partnerIsSafe(g, human, leader!);
    const withMine = [...trick.plays, { seat: human, card }];
    const decided = trickIsDecided(g, human, withMine);
    let why = '';
    if (trick.plays.length === 0) why = ` ${leadWhy(g, hand, card)}`;
    else if (safe && !wins)
      why = decided
        ? ' Dein Partner liegt sicher vorn: Gib ruhig viele Punkte dazu (das heißt „schmieren“).'
        : ' Dein Partner liegt vorn und gewinnt den Stich sehr wahrscheinlich: Gib ruhig Punkte dazu (das heißt „schmieren“).';
    else if (partnerAhead && wins)
      why = ` Dein Partner liegt zwar vorn, aber nach dir kann ${trick.plays.length === 2 ? 'noch ein Gegner' : 'noch jemand'} mit Trumpf stechen. ${decided ? `Mit ${cardLabel(card)} holst du den Stich sicher für euch.` : `Mit ${cardLabel(card)} gehst du selbst in Führung, das ist besser als nichts.`}`;
    else if (partnerAhead) why = ' Dein Partner liegt vorn, kann aber noch überstochen werden. Gib deshalb lieber wenige Punkte dazu.';
    else if (wins) why = decided ? ' Damit holst du den Stich.' : ' Damit gehst du in Führung. Ob es reicht, entscheiden die Spieler nach dir.';
    else why = ' Den Stich bekommst du nicht, also gib möglichst wenige Punkte ab.';
    parts.push(`Vorschlag vom Meister: ${cardLabel(card)}.${why}`);
  }
  const fuchsNow = !!suggest && suggest.startsWith('karo-A');
  if (stage === 2 && fuchsNow && trick.plays.length > 0) parts.push('Genau so bringst du den Fuchs in Sicherheit.');
  if (stage === 2 && hand.length <= 5) {
    if (!fuchsNow && hand.some((c) => c.suit === 'karo' && c.rank === 'A'))
      parts.push('Achtung, du hast noch den Fuchs (Karo Ass). Fangen ihn die Gegner, bekommen sie einen Sonderpunkt, im letzten Stich sogar zwei („Fuchs am Schwanz“). Leg ihn bald in einen Stich, den dein Partner sicher gewinnt.');
    if (hand.some((c) => c.suit === 'kreuz' && c.rank === 'B'))
      parts.push('Du hast noch einen Karlchen (Kreuz Bube). Nur wenn du damit den letzten Stich gewinnst, gibt es einen Punkt. Das klappt selten, verlierst du ihn dort, bekommen die Gegner den Punkt.');
  }
  return { text: parts.join(' '), suggest };
}
