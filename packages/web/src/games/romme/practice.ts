/**
 * Übungsspiel Rommé: ein festes Blatt, feste Mitspieler und zu jedem Zug eine Erklärung. Vorschläge und Mitspieler folgen
 * derselben einfachen Regel wie die Erklärungen, unabhängig von den Computergegnern des richtigen Spiels.
 * Die Texte sagen nur, was man am Tisch selbst wissen kann.
 */
import { ROMME_LEVELS } from './bot';
import { type RommeAction, type RommeState, ROMME_RULES, canTake, createRomme, fitsAt, gamePoints, topCard } from './engine';
import { type RCard, bestPlan, cardId, cardPoints, handPoints, isJoker, label, meldPoints, parseCard, readMeld } from './melds';
import type { RommeTable } from './romme-table';

/** Ausgesucht für den Unterricht: Wer den Vorschlägen folgt, sieht Auslegen, Anlegen, Jokertausch und Ablage und gewinnt. */
const PRACTICE_SEED = 101;
const ME = 0;

export function rommePracticeTable(seed = PRACTICE_SEED): RommeTable {
  const players = ['Du', 'Ingrid', 'Werner'].map((name, i) => ({ name, computer: i !== ME }));
  const zero = players.map(() => 0);
  const dealer = players.length - 1;
  return { players, levels: players.map(() => ROMME_LEVELS[0]!), rules: ROMME_RULES, games: 1, totals: zero, wins: zero, history: [], dealer, game: createRomme(ROMME_RULES, players.length, dealer, seed), seed, standIns: [] };
}

/** Karten, die mit `c` in derselben Hand zu einer Meldung werden könnten. */
const mates = (c: RCard, hand: readonly RCard[]) =>
  hand.filter((x) => x !== c && !isJoker(x) && !isJoker(c) && ((x.rank === c.rank && x.suit !== c.suit) || (x.suit === c.suit && x.rank !== c.rank && Math.abs(order(x) - order(c)) <= 2)));
const order = (c: RCard) => ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'B', 'D', 'K'].indexOf(c.rank);

/** Hilft die oberste Karte der Ablage sofort bei einer Meldung? */
function helps(g: RommeState, seat: number): boolean {
  const top = topCard(g);
  if (!top || !canTake(g, seat)) return false;
  const hand = g.hands[seat]!;
  return isJoker(top) || handPoints(bestPlan([...hand, top]).rest) < handPoints(bestPlan(hand, 0).rest);
}

/** Der Zug nach der einfachen Regel: auslegen und anlegen, sobald es geht, sonst die teuerste Karte abwerfen, zu der nichts passt. */
function simpleMove(g: RommeState, seat: number): RommeAction {
  const hand = g.hands[seat]!;
  if (!g.drawn) return { type: 'draw', seat, from: helps(g, seat) ? 'discard' : 'stock' };
  const plan = bestPlan(hand);
  if (plan.melds.length && (g.out[seat] || plan.points >= g.rules.first)) return { type: 'meld', seat, melds: plan.melds.map((m) => m.cards.map(cardId)) };
  const rest = [...plan.rest].sort((a, b) => cardPoints(b) - cardPoints(a));
  for (const c of rest)
    for (let i = 0; i < g.melds.length; i++) {
      const [move] = fitsAt(g, seat, i, c);
      if (move) return move;
    }
  const free = rest.filter((c) => cardId(c) !== g.taken || hand.length === 1);
  const loose = free.filter((c) => !isJoker(c));
  const card = loose.find((c) => !mates(c, rest).length) ?? loose[0] ?? free[0] ?? hand.find((c) => cardId(c) !== g.taken)!;
  return { type: 'discard', seat, card: cardId(card) };
}

/** Zug eines Mitspielers im Übungsspiel, sonst null. */
export const rommePracticeMove = (t: RommeTable): RommeAction | null => (t.game.turn === null || t.game.turn === ME ? null : simpleMove(t.game, t.game.turn));

export interface RommePracticeHint {
  text: string;
  /** Vorgeschlagener Zug. */
  move: RommeAction | null;
}

const cardsText = (ids: readonly string[]) => ids.map((id) => label(parseCard(id))).join(', ');

export function rommePracticeHint(t: RommeTable): RommePracticeHint {
  const g = t.game;
  if (g.winner !== null) return { text: '', move: null };
  if (g.turn !== ME) return { text: 'Jetzt sind die anderen dran. Du kannst in Ruhe schauen, was zusammenpasst.', move: null };
  const move = simpleMove(g, ME);
  const first = !g.actions?.some((a) => a.seat === ME);
  // Beim ersten Mal ausführlich, danach kurz.
  const again = !!g.actions?.some((a) => a.seat === ME && a.type === move.type);
  const text = (): string => {
    switch (move.type) {
      case 'draw': {
        const top = topCard(g);
        const intro = first ? 'Du sammelst Sätze (gleicher Wert, verschiedene Farben) und Folgen (eine Farbe hintereinander). ' : '';
        if (move.from === 'discard') return `${intro}Auf der Ablage liegt ${label(top!)}. ${isJoker(top!) ? 'Ein Joker passt überall' : 'Das passt zu deinen Karten'}: Tippe auf die Ablage.`;
        return `${intro}${again ? '' : 'Jeder Zug beginnt mit Ziehen. '}${top ? `${label(top)} auf der Ablage hilft dir nicht sofort, also zieh` : 'Zieh'} vom Stapel.`;
      }
      case 'meld': {
        const melds = move.melds.map((m) => readMeld(m.map(parseCard))!);
        const points = melds.reduce((x, m) => x + meldPoints(m), 0);
        const what = `${melds.map((m) => `${m.type === 'set' ? 'einen Satz' : 'eine Folge'} (${cardsText(m.cards.map(cardId))})`).join(' und ')}`;
        const why = g.out[ME] ? 'Nach dem ersten Auslegen zählt die Punktzahl nicht mehr.' : `Das sind ${points} Punkte, und fürs erste Auslegen brauchst du ${g.rules.first}.`;
        return `Du hast ${what}. ${why} Tippe die markierten Karten an und dann auf „Auslegen“.`;
      }
      case 'add':
        if (again) return `Auch ${label(parseCard(move.card))} passt an eine Meldung auf dem Tisch. Leg sie an.`;
        return `${label(parseCard(move.card))} passt an eine Meldung auf dem Tisch. Weil du ausgelegt hast, darfst du überall anlegen, auch bei den anderen. Tippe die Karte an und dann die umrandete Meldung.`;
      case 'swap':
        return `Auf dem Tisch liegt ein Joker für ${label(parseCard(move.card))}, und die hast du. Tippe die Karte an und dann die umrandete Meldung: Du bekommst den Joker.`;
      case 'discard': {
        if (g.hands[ME]!.length === 1) return 'Das ist deine letzte Karte. Wirf sie ab, damit gewinnst du.';
        const c = parseCard(move.card);
        const { melds, points } = bestPlan(g.hands[ME]!);
        const wait = !g.out[ME] && melds.length ? `Deine fertigen Meldungen haben erst ${points} Punkte, zum Auslegen brauchst du ${g.rules.first}. ` : '';
        const loose = !mates(c, bestPlan(g.hands[ME]!).rest).length;
        return `${wait}${again ? '' : 'Zum Schluss wirfst du eine Karte ab: antippen, dann „Abwerfen“. '}Mein Vorschlag${again ? ' zum Abwerfen' : ''}: ${label(c)}. ${loose ? 'Dazu passt sonst nichts auf deiner Hand' : 'Auf etwas musst du verzichten'}${cardPoints(c) >= 10 ? ', und am Ende wäre sie teuer' : ''}.`;
      }
    }
  };
  return { text: text(), move };
}

/** Rückblick nach dem Spiel. */
export function rommePracticeEnd(t: RommeTable): string[] {
  const w = t.game.winner!;
  const left = gamePoints(t.game).reduce((a, b) => a + b, 0);
  return [
    `${w === ME ? 'Du hast' : `${t.players[w]!.name} hat`} zuerst alle Karten abgelegt. Übrige Karten zählen als Minuspunkte, hier zusammen ${left}. Ein Joker auf der Hand kostet 20.`,
    'Eine Partie hat mehrere Spiele. Wer am Ende die wenigsten Minuspunkte hat, gewinnt. Legst du alles in einem einzigen Zug aus, zählen die Minuspunkte der anderen doppelt.',
  ];
}
