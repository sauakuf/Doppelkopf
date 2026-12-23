/**
 * Übungsspiel Schwimmen: ein festes Blatt, feste Mitspieler und zu jedem Zug eine Erklärung. Vorschläge und Mitspieler folgen
 * derselben einfachen Regel wie die Erklärungen, unabhängig von den Computergegnern des richtigen Spiels.
 * Die Texte sagen nur, was man am Tisch selbst wissen kann.
 */
import { type Card, cardId, parseCardId } from '@doppelkopf/skat-engine';
import { type SkatDeck, skatCardLabel, suitName } from '../skat/card-names';
import { type Action, type Match, BOT_LEVELS, DEFAULT_RULES, cardValue, createMatch, points } from './engine';

/** Ausgesucht für den Unterricht: Wer den Vorschlägen folgt, wählt als Geber, tauscht mehrmals, klopft und verliert kein Leben. Durch 3 teilbar, damit du gibst. */
const PRACTICE_SEED = 1683;
const ME = 0;
/** Ab so vielen Punkten rate ich zum Klopfen; die anderen klopfen später, damit du dazu kommst. */
const KNOCK = 25;
const KNOCK_OTHERS = 29;
/** Ab so vielen Punkten behält der Geber sein Blatt. */
const KEEP = 17;

export function schwimmenPracticeMatch(seed = PRACTICE_SEED): Match {
  return createMatch(
    ['Du', 'Herbert', 'Gisela'].map((name, i) => ({ name, computer: i !== ME, level: BOT_LEVELS[0]! })),
    DEFAULT_RULES,
    seed,
  );
}

const pts = (n: number) => `${String(n).replace('.', ',')} Punkte`;

/** Bester Zug nach Punkten; bringt kein Tausch etwas, wird geschoben. Ab der Grenze gleich mit Klopfen. */
function simpleMove(m: Match, seat: number, limit: number): { a: Action; hand: Card[] } {
  const r = m.round;
  const hand = r.hands[seat]!;
  if (r.phase === 'choose') return { a: { type: points(hand) >= KEEP ? 'keep' : 'other', seat }, hand };
  let best: { a: Action; hand: Card[] } = { a: { type: 'pass', seat }, hand };
  const better = (a: Action, h: Card[]) => {
    if (points(h) > points(best.hand)) best = { a, hand: h };
  };
  for (const g of hand) for (const t of r.middle) better({ type: 'swap', seat, hand: cardId(g), middle: cardId(t) }, hand.map((c) => (c === g ? t : c)));
  better({ type: 'all', seat }, r.middle);
  const p = points(best.hand);
  // Mit 31 oder Feuer ist das Spiel ohnehin vorbei.
  if (r.knockedBy !== null || p < limit || p >= 31) return best;
  return { a: best.a.type === 'pass' ? { type: 'knock', seat } : ({ ...best.a, knock: true } as Action), hand: best.hand };
}

/** Zug eines Mitspielers im Übungsspiel, sonst null. */
export const schwimmenPracticeMove = (m: Match): Action | null => (m.round.turn === null || m.round.turn === ME ? null : simpleMove(m, m.round.turn, KNOCK_OTHERS).a);

/** Was am Blatt zählt, z. B. „21 Punkte in Herz“. */
function handText(h: readonly Card[], deck: SkatDeck): string {
  const p = points(h);
  if (p === 32) return 'drei Asse, das ist Feuer';
  if (p === 30.5) return `drei gleiche, das sind ${pts(p)}`;
  const suit = h.map((c) => c.suit).find((s) => h.filter((c) => c.suit === s).reduce((n, c) => n + cardValue(c), 0) === p)!;
  return `${pts(p)} in ${suitName(suit, deck)}`;
}

/** Was seit meinem letzten Zug Besonderes passiert ist. */
function newsText(m: Match): string {
  const { log, knockedBy } = m.round;
  const mine = log.map((e) => e.seat).lastIndexOf(ME);
  const since = log.slice(mine + 1);
  const out: string[] = [];
  if (since.some((e) => e.type === 'renew')) out.push('Alle haben nacheinander geschoben, deshalb liegen drei neue Karten in der Mitte.');
  if (knockedBy !== null && knockedBy !== ME) out.push(`${m.players[knockedBy]!.name} hat geklopft. Jeder andere kommt noch genau einmal dran.`);
  return out.join(' ');
}

export interface SchwimmenPracticeHint {
  text: string;
  /** Vorgeschlagener Zug. */
  move: Action | null;
}

export function schwimmenPracticeHint(m: Match, deck: SkatDeck): SchwimmenPracticeHint {
  const r = m.round;
  const say = (...parts: string[]) => parts.filter(Boolean).join(' ');
  if (r.phase === 'finished') return { text: '', move: null };
  const last = r.log.at(-1);
  if (r.turn !== ME) {
    if (r.knockedBy === ME) return { text: 'Du hast geklopft. Die anderen kommen jeder noch einmal dran, dann wird aufgedeckt.', move: null };
    if (last?.type === 'keep' || last?.type === 'other') return { text: `${last.type === 'keep' ? 'Das zweite Päckchen' : 'Dein altes Blatt'} liegt jetzt offen in der Mitte. Daraus tauschen alle, links von dir geht es los.`, move: null };
    return { text: newsText(m) || 'Jetzt sind die anderen dran. Achte darauf, was sie aus der Mitte nehmen: Diese Farbe sammeln sie.', move: null };
  }
  const { a: move, hand } = simpleMove(m, ME, KNOCK);
  const have = `Du hast ${handText(r.hands[ME]!, deck)}.`;
  if (r.phase === 'choose') {
    return {
      text: say(
        'Sammle drei Karten einer Farbe mit möglichst vielen Punkten, höchstens 31.',
        have,
        move.type === 'keep' ? `Ab etwa ${KEEP} Punkten behält man sein Blatt meist. Tippe auf „Behalten“.` : `Unter etwa ${KEEP} Punkten ist ein fremdes Päckchen meist besser. Tippe auf „Zweites Päckchen“.`,
      ),
      move,
    };
  }
  const news = newsText(m);
  const final = r.knockedBy !== null ? 'Das ist dein letzter Zug, jetzt zählen nur noch die Punkte.' : '';
  const knock = 'knock' in move && !!move.knock;
  const why = knock ? 'Das reicht meistens, um nicht am wenigsten zu haben. Klopf deshalb gleich mit, bevor die anderen besser werden.' : '';
  switch (move.type) {
    case 'swap': {
      const label = (id: string) => skatCardLabel(parseCardId(id), deck);
      return { text: say(news, final, have, `Mein Vorschlag: Tausche ${label(move.hand)} gegen ${label(move.middle)}, dann hast du ${handText(hand, deck)}.`, why, `Tippe beide Karten an und dann auf „Tauschen${knock ? ' und klopfen' : ''}“.`), move };
    }
    case 'all':
      return { text: say(news, final, have, `Mein Vorschlag: Nimm alle drei aus der Mitte, dann hast du ${handText(hand, deck)}.`, why, `Tippe auf „Alle drei“ und dann auf „Tauschen${knock ? ' und klopfen' : ''}“.`), move };
    case 'knock':
      return { text: say(news, have, 'Kein Tausch macht es besser, und es reicht meistens, um nicht am wenigsten zu haben. Tippe auf „Klopfen“, dann kommen die anderen nur noch einmal dran.'), move };
    default:
      return { text: say(news, final, have, 'Kein Tausch macht es besser. Tippe auf „Schieben“.', final ? '' : 'Schieben alle nacheinander, kommen drei neue Karten in die Mitte.'), move };
  }
}

/** Rückblick nach dem Spiel. */
export function schwimmenPracticeEnd(m: Match): string[] {
  const r = m.round.result!;
  const why = r.kind === 'feuer' ? 'Drei Asse beenden das Spiel sofort, und alle anderen verlieren ein Leben.' : r.kind === '31' ? 'Bei 31 ist das Spiel sofort zu Ende. Wer am wenigsten Punkte hat, verliert ein Leben.' : `Nach dem Klopfen wird aufgedeckt. Wer am wenigsten Punkte hat, verliert ein Leben. Du hast ${pts(r.points[ME]!)}.`;
  return [why, `Jeder hat am Anfang ${m.rules.lives} Leben. Sind alle weg, schwimmst du: Du spielst noch mit, aber beim nächsten verlorenen Spiel bist du raus. Wer übrig bleibt, gewinnt.`];
}
