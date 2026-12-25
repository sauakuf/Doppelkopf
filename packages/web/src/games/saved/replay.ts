/**
 * Beendetes Spiel Zug für Zug ansehen, alle Karten offen: macht aus einem `GameHand` die einzelnen Bilder, ohne React.
 * Skat fehlt hier, es hat seine eigene, ältere Wiederholung (../skat/SkatReplay.tsx).
 */
import type { BauernKind, Card } from '@doppelkopf/skat-engine';
import { calledAce, modeOf, sortHand as sortSchafkopfHand } from '@doppelkopf/schafkopf-engine';
import { sortHand as sortStHand, suitLabel as stSuitLabel, trumpOf } from '@doppelkopf/stiche-engine';
import { decimal } from '../../format';
import { type MauAction, mauId, sortMauHand, topCard } from '../maumau/engine';
import type { MauTable } from '../maumau/mau-table';
import type { RommeAction } from '../romme/engine';
import { type RCard, cardId as rommeId, sortHand as sortRommeHand } from '../romme/melds';
import type { RommeTable } from '../romme/romme-table';
import { contractLabel } from '../schafkopf/labels';
import type { SchafkopfTable } from '../schafkopf/table';
import { type Action as SchwimmenAction, type Match, points } from '../schwimmen/engine';
import { type SkatDeck, suitName } from '../skat/card-names';
import { KONTRA_LABEL, kindName } from '../skat/labels';
import type { BauernTable } from '../skat/skat-table';
import type { StTable } from '../stiche/st-table';
import { KITS, nameIn } from './hand';
import type { GameHand, HandKind, Move } from './types';

/** Eine Karte im Bild. */
export interface ReplayCard {
  card: { suit: string; rank: string };
  /** Wer sie gelegt hat (nur im Stich). */
  who?: string;
  /** Gewinnt den Stich. */
  win?: boolean;
  /** Gerade gezogen oder getauscht. */
  fresh?: boolean;
}
/** null: Hier lag eine Karte, der Platz bleibt frei. */
export interface ReplayRow {
  label?: string;
  cards: (ReplayCard | null)[];
}
export interface ReplayFrame {
  /** Was gespielt wird. */
  head: string;
  /** Der Zug, der hierher führte. */
  said: string;
  seats: { seat: number; name: string; note: string; active: boolean; rows: ReplayRow[] }[];
  /** Was in der Mitte liegt. */
  mid: ReplayRow[];
  /** Ergebnis, nur im letzten Bild. */
  end: string | null;
  /** Ziel beim Springen: ein Stich ist fertig, oder (ohne Stiche) man ist selbst am Zug. */
  stop: boolean;
}

interface Step<T, A> {
  t: T;
  /** Der Zug davor; fehlt im ersten Bild. */
  last?: { a: A; before: T };
  name: (seat: number) => string;
  deck: SkatDeck;
}
type Frame = Omit<ReplayFrame, 'said' | 'end'> & {
  /** Ersetzt den Satz aus dem Zug. */
  said?: string;
  /** Was der Zug ausgelöst hat, als eigene Sätze dahinter. */
  then?: string;
};

const list = (cards: readonly ReplayCard['card'][], fresh: (c: never) => boolean = () => false): ReplayCard[] => cards.map((card) => (fresh(card as never) ? { card, fresh: true } : { card }));
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const say = (name: string, du: string, er: string) => `${name} ${name === 'Du' ? du : er}`;
const sentence = (parts: readonly (string | false)[]) => parts.filter(Boolean).join('. ');

interface Trick {
  plays: readonly { seat: number; card: ReplayCard['card'] }[];
  winner: number;
  eyes?: number;
}
/** Der Stich in der Mitte. Ein fertiger bleibt liegen, bis die nächste Karte kommt. */
function trickPart(tricks: readonly Trick[], current: Trick['plays'], played: boolean, name: (seat: number) => string): { row: ReplayRow; done: boolean; then: string } {
  const last = tricks.at(-1);
  const done = !current.length && !!last;
  const plays = done ? last.plays : current;
  return {
    row: { label: `${tricks.length + (done ? 0 : 1)}. Stich`, cards: plays.map((p) => ({ card: p.card, who: name(p.seat), win: done && p.seat === last.winner })) },
    done: done && played,
    then: done && played ? `Stich an ${last.winner === 0 ? 'dich' : name(last.winner)}${last.eyes === undefined ? '' : `, ${last.eyes} Augen`}.` : '',
  };
}
const trickNote = (tricks: readonly Trick[], seat: number) => {
  const own = tricks.filter((t) => t.winner === seat);
  return `${count(own.length, 'Stich', 'Stiche')}, ${own.reduce((s, t) => s + (t.eyes ?? 0), 0)} Augen`;
};
const isPlay = (last?: { a: { type: string } }) => last?.a.type === 'play';

const FRAMES: { [K in Exclude<HandKind, 'skat'>]: (s: Step<never, never>) => Frame } = {
  bauernskat({ t: { game: g }, last, name, deck }: Step<BauernTable, Move>) {
    const trick = trickPart(g.tricks, g.currentTrick?.plays ?? [], isPlay(last), name);
    const slot = (card: Card | null) => (card ? { card } : null);
    return {
      head: sentence([g.kind === 'ramsch' ? 'Ramsch' : !!g.kind && say(name(g.declarer!), 'spielst', 'spielt') + ` ${kindName(g.kind as BauernKind, deck)}`, g.kontra.map((k) => KONTRA_LABEL[k]).join(', ')]),
      seats: g.stacks.map((stacks, seat) => ({
        seat,
        name: name(seat),
        note: trickNote(g.tricks, seat),
        active: g.turn === seat,
        rows: [
          { label: 'Offen', cards: stacks.map((s) => slot(s.top ?? (s.bottomOpen ? s.bottom : null))) },
          { label: 'Darunter', cards: stacks.map((s) => slot(s.bottomOpen ? null : s.bottom)) },
        ],
      })),
      mid: [trick.row],
      then: trick.then,
      stop: trick.done,
    };
  },
  schafkopf({ t: { game: g }, last, name, deck }: Step<SchafkopfTable, Move>) {
    const trick = trickPart(g.tricks, g.currentTrick?.plays ?? [], isPlay(last), name);
    // Die Karten liegen offen, also ist auch der Partner von Anfang an bekannt.
    const ace = calledAce(g.contract);
    const partner = ace ? g.initialHands.findIndex((h) => h.some((c) => c.suit === ace.suit && c.rank === ace.rank)) : -1;
    return {
      head: sentence([
        g.ramsch ? 'Ramsch' : !!g.contract && `${say(name(g.declarer!), 'spielst', 'spielt')} ${contractLabel(g.contract, deck)}`,
        g.kontra.map((k) => `${name(k.seat)}: ${KONTRA_LABEL[k.level]}`).join(', '),
      ]),
      seats: g.hands.map((h, seat) => ({
        seat,
        name: name(seat),
        note: `${g.declarer === seat ? 'Spieler, ' : partner === seat ? 'Partner, ' : ''}${trickNote(g.tricks, seat)}`,
        active: g.turn === seat,
        rows: [{ cards: list(sortSchafkopfHand(h, modeOf(g.contract))) }],
      })),
      mid: [trick.row],
      then: trick.then,
      stop: trick.done,
    };
  },
  stiche({ t: { game: g }, last, name }: Step<StTable, Move>) {
    const trick = trickPart(g.tricks, g.current, isPlay(last), name);
    const trump = trumpOf(g);
    return {
      head: trump ? `Trumpf ist ${stSuitLabel(trump)}` : 'Ohne Trumpf',
      seats: g.hands.map((h, seat) => ({
        seat,
        name: name(seat),
        note: g.bids[seat] === null ? 'noch keine Ansage' : `${g.won[seat]} von ${g.bids[seat]} angesagten Stichen`,
        active: g.turn === seat,
        rows: [{ cards: list(sortStHand(h, trump)) }],
      })),
      mid: [...(g.trumpCard ? [{ label: 'Trumpfkarte', cards: list([g.trumpCard]) }] : []), trick.row],
      then: trick.then,
      stop: trick.done,
    };
  },
  maumau({ t: { game: g }, last, name, deck }: Step<MauTable, MauAction>) {
    const old = last?.before.game;
    const had = new Set(old?.hands.flat().map(mauId));
    const isNew = (c: Card) => !!old && !had.has(mauId(c));
    const forgot = old ? (g.counts?.forgot ?? []).findIndex((n, i) => n > (old.counts?.forgot[i] ?? 0)) : -1;
    const drawn = last?.a.type === 'draw' ? g.hands[last.a.seat]!.filter(isNew) : null;
    const event = last?.a.type === 'play' ? g.log.at(-1) : undefined;
    return {
      head: sentence([!!g.wish && `Gewünscht ist ${suitName(g.wish, deck)}`, g.penalty > 0 && `Der Nächste muss ${g.penalty} Karten ziehen`]),
      ...(drawn ? { said: `${say(name(last!.a.seat), 'hast', 'hat')} ${drawn.map((c) => KITS.maumau.cardLabel(c as never, deck)).join(' und ') || 'nichts mehr'} gezogen.` } : {}),
      then: [forgot >= 0 && `${say(name(forgot), 'hast', 'hat')} „Mau“ vergessen, eine Strafkarte.`, event?.type === 'skip' && `${say(name(event.seat), 'musst', 'muss')} aussetzen.`].filter(Boolean).join(' '),
      seats: g.hands.map((h, seat) => ({ seat, name: name(seat), note: count(h.length, 'Karte', 'Karten'), active: g.turn === seat, rows: [{ cards: list(sortMauHand(h), isNew) }] })),
      mid: [{ label: `Ablage (im Stapel: ${g.stock.length})`, cards: list([topCard(g)]) }],
      stop: g.turn === 0,
    };
  },
  romme({ t: { game: g }, last, name }: Step<RommeTable, RommeAction>) {
    const old = last?.before.game;
    const a = last?.a;
    const had = new Set(old?.hands.flat().map(rommeId));
    // Neu auf der Hand: gezogen, genommen oder getauscht.
    const isNew = (c: RCard) => !!old && !had.has(rommeId(c));
    const drawn = a?.type === 'draw' ? g.hands[a.seat]!.find(isNew) : null;
    const laid = new Set(old?.melds.flatMap((m) => m.cards).map(rommeId));
    const top = g.discard.at(-1);
    return {
      head: '',
      ...(drawn ? { said: `${say(name(a!.seat), 'hast', 'hat')} ${KITS.romme.cardLabel(drawn as never, 'franzoesisch')} ${(a as { from: string }).from === 'stock' ? 'vom Stapel gezogen' : 'von der Ablage genommen'}.` } : {}),
      seats: g.hands.map((h, seat) => ({ seat, name: name(seat), note: count(h.length, 'Karte', 'Karten') + (g.out[seat] ? ', hat ausgelegt' : ''), active: g.turn === seat, rows: [{ cards: list(sortRommeHand(h, 'farbe'), isNew) }] })),
      mid: [{ label: `Ablage (im Stapel: ${g.stock.length})`, cards: top ? list([top]) : [] }, ...g.melds.map((m, i) => ({ ...(i ? {} : { label: 'Ausgelegt' }), cards: list(m.cards, (c: RCard) => !!old && !laid.has(rommeId(c))) }))],
      stop: g.turn === 0 && !g.drawn,
    };
  },
  schwimmen({ t: m, last, name }: Step<Match, SchwimmenAction>) {
    const r = m.round;
    const a = last?.a;
    const moved = a?.type === 'swap' ? [a.hand, a.middle] : [];
    const cards = (h: readonly Card[]) => list(h, (c: Card) => moved.includes(`${c.suit}-${c.rank}`));
    const lives = (n: number) => (n < 0 ? 'raus' : n === 0 ? 'schwimmt' : `${n} Leben`);
    return {
      head: r.knockedBy === null ? '' : `${say(name(r.knockedBy), 'hast', 'hat')} geklopft`,
      then: r.log.at(-1)?.type === 'renew' ? 'Alle haben geschoben, neue Karten in der Mitte.' : '',
      // Wer schon vorher ausgeschieden war, hat keine Karten.
      seats: r.hands.flatMap((h, seat) => (h.length ? [{ seat, name: name(seat), note: `${decimal(points(h, m.rules.fire))} Punkte, ${lives(m.players[seat]!.lives)}`, active: r.turn === seat, rows: [{ cards: cards(h) }] }] : [])),
      mid: [...(r.middle.length ? [{ label: 'Mitte', cards: cards(r.middle) }] : []), ...(r.extra.length ? [{ label: 'Zweites Päckchen', cards: cards(r.extra) }] : [])],
      stop: r.turn === 0,
    };
  },
};

/** Zeilen aus der Übersicht am Ende, die im Ergebnissatz noch fehlen. */
const MORE_ROWS: Partial<Record<HandKind, readonly string[]>> = {
  bauernskat: ['Punkte'],
  schafkopf: ['Punkte'],
  stiche: ['Punkte'],
  maumau: ['Minuspunkte'],
  romme: ['Minuspunkte'],
  schwimmen: ['Beendet durch', 'Ein Leben verloren'],
};

/** Alle Bilder eines Spiels (Index = Zahl der gemachten Züge). Wirft, wenn es sich nicht nachspielen lässt. */
export function replayFrames(h: GameHand): ReplayFrame[] {
  if (h.kind === 'skat') throw new Error('Skat hat seine eigene Wiederholung');
  const kit = KITS[h.kind];
  const name = nameIn(h);
  const frame = FRAMES[h.kind] as (s: Step<unknown, Move>) => Frame;
  const show = (t: unknown, last?: { a: Move; before: unknown }): ReplayFrame => {
    const { said, then, ...f } = frame({ t, ...(last ? { last } : {}), name, deck: h.deck });
    const move = said ?? (last ? `${say(name(last.a.seat), 'hast', 'hat')} ${kit.tell(last.a, h.deck)}.` : 'Die Karten sind gegeben.');
    let end: string | null = null;
    if (kit.over(t)) {
      const { text, rows } = kit.view(t, name, h.deck);
      const more = rows.filter(([label]) => MORE_ROWS[h.kind]?.includes(label)).map(([label, value]) => `${label}: ${value}.`);
      end = [text, ...more].join(' ');
    }
    return { ...f, said: then ? `${move} ${then}` : move, end };
  };
  let t: unknown = kit.table(h.start, h.names, h.names.map(() => 'mittel'), 0);
  return [
    show(t),
    ...h.actions.map((a) => {
      const before = t;
      t = kit.act(t, a);
      return show(t, { a, before });
    }),
  ];
}

/** Nächste Sprungstelle in Richtung `d`, sonst das Ende bzw. der Anfang. */
export function nextStop(stops: readonly boolean[], from: number, d: 1 | -1): number {
  for (let k = from + d; k > 0 && k < stops.length; k += d) if (stops[k]) return k;
  return d > 0 ? stops.length - 1 : 0;
}
