/**
 * Übungsspiel Mau-Mau: ein festes Blatt, feste Mitspieler und zu jedem Zug eine Erklärung. Vorschläge und Mitspieler folgen
 * derselben einfachen Regel wie die Erklärungen, unabhängig von den Computergegnern des richtigen Spiels.
 * Die Texte sagen nur, was man am Tisch selbst wissen kann.
 */
import { type SkatDeck, FRENCH_RANK, GERMAN_RANK, skatCardLabel, suitName } from '../skat/card-names';
import { MAU_LEVELS } from './bot';
import { type MauAction, type MauCard, type MauState, type MauSuit, MAU_RULES, MAU_SUITS, canSayMau, createMauGame, legalMauPlays, mauId, topCard } from './engine';
import { type MauTable, gamePoints } from './mau-table';

/** Ausgesucht für den Unterricht: Wer den Vorschlägen folgt, sieht 7, 8, Bube, Ziehen und „Mau“ und gewinnt. */
const PRACTICE_SEED = 2414;
const ME = 0;
/** Gisela vergisst immer ihr „Mau“, damit man die Strafkarte einmal sieht. */
const FORGETS = 2;

export function mauPracticeTable(seed = PRACTICE_SEED): MauTable {
  const players = ['Du', 'Herbert', 'Gisela'].map((name, i) => ({ name, computer: i !== ME }));
  const zero = players.map(() => 0);
  const dealer = players.length - 1;
  return { players, levels: players.map(() => MAU_LEVELS[0]!), rules: MAU_RULES, games: 1, totals: zero, wins: zero, history: [], dealer, game: createMauGame(MAU_RULES, players.length, dealer, seed), seed, standIns: [] };
}

const isJack = (c: MauCard) => c.rank === 'B';
const nextSeat = (g: MauState, seat: number) => (seat + g.dir + g.hands.length) % g.hands.length;
/** So viele Karten dieser Farbe bleiben auf der Hand, wenn `card` weg ist (Buben zählen nicht, sie passen fast immer). */
const rest = (hand: readonly MauCard[], card: MauCard, suit: string) => hand.filter((c) => c !== card && !isJack(c) && c.suit === suit).length;

/** Der Zug nach der einfachen Regel: Buben aufheben, 7 und 8 gegen jemanden mit wenig Karten, sonst die Farbe, von der man am meisten hat. */
function simpleMove(g: MauState, seat: number): MauAction {
  const legal = legalMauPlays(g, seat);
  if (!legal.length) return { type: g.drawn ? 'pass' : 'draw', seat };
  if (canSayMau(g, seat) && seat !== FORGETS) return { type: 'mau', seat };
  const hand = g.hands[seat]!;
  const few = g.hands[nextSeat(g, seat)]!.length <= 2;
  const value = (c: MauCard) => (isJack(c) ? -1 : rest(hand, c, c.suit) + (few && (c.rank === '7' || c.rank === '8') ? 10 : 0));
  const card = legal.reduce((a, b) => (value(b) > value(a) ? b : a));
  if (!isJack(card)) return { type: 'play', seat, card: mauId(card) };
  const wish = MAU_SUITS.reduce((a, b) => (rest(hand, card, b) > rest(hand, card, a) ? b : a));
  return { type: 'play', seat, card: mauId(card), wish };
}

/** Zug eines Mitspielers im Übungsspiel, sonst null. */
export const mauPracticeMove = (t: MauTable): MauAction | null => (t.game.turn === null || t.game.turn === ME ? null : simpleMove(t.game, t.game.turn));

/** Ich habe „Mau“ noch nicht gesagt: Im Übungsspiel warten die anderen. */
export const mauMustRead = (g: MauState): boolean => g.winner === null && g.mauOpen === ME;

/** Was seit meinem letzten Zug Besonderes passiert ist. Das Übrige steht neben der Ablage. */
function newsText(t: MauTable, deck: SkatDeck): string {
  const { log } = t.game;
  const mine = log.map((e) => e.seat === ME && (e.type === 'play' || e.type === 'draw' || e.type === 'pass')).lastIndexOf(true);
  const jack = deck === 'deutsch' ? 'einen Unter' : 'einen Buben';
  return log
    .slice(mine + 1)
    .map((e, i, all) => {
      const du = e.seat === ME;
      const who = du ? 'Du' : t.players[e.seat]!.name;
      switch (e.type) {
        case 'skip':
          return `Wegen der 8 ${du ? 'musstest du' : `musste ${who}`} aussetzen.`;
        case 'draw':
          return e.penalty ? du ? '' : `Wegen der 7 musste ${who} ${e.n} Karten ziehen und durfte nicht mehr legen.` : '';
        case 'forgot':
          return `${who} ${du ? 'hast' : 'hat'} „Mau“ vergessen und eine Strafkarte bekommen.`;
        case 'play':
          // Liegt der Bube noch oben, steht der Wunsch schon in der Erklärung zum eigenen Zug.
          return e.wish && i < all.length - 1 && all.slice(i + 1).some((x) => x.type === 'play') ? `${who} hat ${jack} gelegt und sich ${suitName(e.wish, deck)} gewünscht.` : '';
        default:
          return '';
      }
    })
    .filter(Boolean)
    .join(' ');
}

/** Was gerade passt und was man deshalb tun darf. */
function dutyText(g: MauState, deck: SkatDeck): string {
  const legal = legalMauPlays(g, ME);
  const top = topCard(g);
  const jack = deck === 'deutsch' ? 'Unter' : 'Bube';
  const ranks = deck === 'deutsch' ? GERMAN_RANK : FRENCH_RANK;
  if (g.penalty > 0) return `Eine 7 liegt: Du musst ${g.penalty} Karten ziehen${legal.length ? ', außer du legst selbst eine 7' : ', denn du hast keine 7 zum Weitergeben'}.`;
  if (g.drawn) return 'Du hast gezogen, und jetzt passt etwas. Du darfst es gleich legen.';
  const fits = g.wish ? `Gewünscht ist ${suitName(g.wish, deck)}. Es passt nur diese Farbe, auch kein ${jack}.` : `Oben liegt ${skatCardLabel(top, deck)}. Es passt alles in ${suitName(top.suit, deck)}, jede andere Karte mit dem Wert ${ranks[top.rank]} und jeder ${jack}.`;
  return legal.length ? fits : `${fits} Davon hast du nichts.`;
}

/** Warum diese Karte. */
function whyCard(t: MauTable, card: MauCard, wish: MauSuit | undefined, deck: SkatDeck): string {
  const g = t.game;
  const hand = g.hands[ME]!;
  if (hand.length === 1) return 'Das ist deine letzte, damit gewinnst du.';
  const next = t.players[nextSeat(g, ME)]!.name;
  if (isJack(card)) {
    const n = rest(hand, card, wish!);
    return `Sonst passt nichts. Wünsch dir ${suitName(wish!, deck)}${n ? `, davon hast du ${n === 1 ? 'noch eine Karte' : `${n} Karten`}` : ''}.`;
  }
  const out: string[] = [];
  if (card.rank === '7') out.push(g.penalty ? `Dann muss ${next} ${g.penalty + 2} Karten ziehen oder auch eine 7 legen.` : `Dann muss ${next} zwei Karten ziehen oder auch eine 7 legen.`);
  if (card.rank === '8') out.push(`Dann setzt ${next} aus.`);
  const n = rest(hand, card, card.suit);
  if (!out.length && n) out.push(`Davon hast du dann noch ${n === 1 ? 'eine Karte' : `${n} Karten`} in derselben Farbe und kannst eher wieder legen.`);
  if (legalMauPlays(g, ME).some(isJack)) out.push(deck === 'deutsch' ? 'Den Unter hebst du auf, er passt fast immer.' : 'Den Buben hebst du auf, er passt fast immer.');
  return out.join(' ');
}

export interface MauPracticeHint {
  text: string;
  /** Vorgeschlagener Zug. */
  move: MauAction | null;
}

export function mauPracticeHint(t: MauTable, deck: SkatDeck): MauPracticeHint {
  const g = t.game;
  const say = (...parts: string[]) => parts.filter(Boolean).join(' ');
  if (g.winner !== null) return { text: '', move: null };
  if (mauMustRead(g)) return { text: 'Du hast nur noch eine Karte: Tippe jetzt auf „Mau!“. Hier warten die anderen auf dich. Am richtigen Tisch bekommst du eine Strafkarte, sobald der Nächste gezogen oder gelegt hat.', move: { type: 'mau', seat: ME } };
  const news = newsText(t, deck);
  if (g.turn !== ME) return { text: news || 'Jetzt sind die anderen dran.', move: null };
  const intro = g.moves === 0 ? 'Wer zuerst keine Karten mehr hat, gewinnt.' : '';
  const duty = dutyText(g, deck);
  const move = simpleMove(g, ME);
  if (move.type === 'draw') return { text: say(news, intro, duty, `Tippe auf „${g.penalty ? `${g.penalty} Karten ziehen` : 'Karte ziehen'}“.${g.penalty ? '' : ' Passt sie, darfst du sie gleich legen.'}`), move };
  if (move.type === 'mau') return { text: say(news, 'Gleich legst du deine vorletzte Karte. Tippe vorher auf „Mau!“, sonst droht eine Strafkarte.'), move };
  if (move.type === 'pass') return { text: say(news, 'Es passt nichts. Gib weiter.'), move };
  const card = legalMauPlays(g, ME).find((c) => mauId(c) === move.card)!;
  return { text: say(news, intro, duty, `Mein Vorschlag: ${skatCardLabel(card, deck)}.`, whyCard(t, card, move.wish, deck)), move };
}

/** Rückblick nach dem Spiel. */
export function mauPracticeEnd(t: MauTable, deck: SkatDeck): string[] {
  const w = t.game.winner!;
  const points = gamePoints(t.game);
  const left = points.reduce((a, b) => a + b, 0);
  return [
    `${w === ME ? 'Du hast' : `${t.players[w]!.name} hat`} zuerst alle Karten abgelegt. Übrige Karten zählen als Minuspunkte, hier zusammen ${left}. Am teuersten ist ${deck === 'deutsch' ? 'der Unter' : 'der Bube'} mit 20.`,
    'Eine Partie hat mehrere Spiele. Wer am Ende die wenigsten Minuspunkte hat, gewinnt. Kartenzahl und Sonderkarten stellst du vor der Partie ein.',
  ];
}
