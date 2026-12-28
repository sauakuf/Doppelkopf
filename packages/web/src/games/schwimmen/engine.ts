/**
 * Schwimmen (31, Schnauz) für 2 bis 9 Spieler: Regeln als reine Funktionen, ohne React.
 *
 * Jeder hat drei Karten, drei liegen offen in der Mitte. Am Zug tauscht man eine Karte oder alle drei, oder man schiebt.
 * Mit dem Zug darf man klopfen, dann kommt jeder andere noch einmal dran. Wer am Ende am wenigsten hat, verliert ein Leben.
 * Sitz = Platz in `players`; Ausgeschiedene behalten ihren Platz und werden übersprungen.
 */
import { passLeft } from '../rematch';
import { type Card, type Rank, cardId, createDeck, createRng, sameCard, shuffle } from '@doppelkopf/skat-engine';

export const PLAYER_RANGE = { min: 2, max: 9 } as const;
export const LIVES = [1, 2, 3, 4, 5] as const;
export const BOT_LEVELS = ['leicht', 'mittel', 'schwer', 'profi'] as const;
export type Level = (typeof BOT_LEVELS)[number];

export interface Rules {
  /** Leben zu Beginn. Wer keins mehr hat, schwimmt; das nächste verlorene Spiel wirft ihn raus. */
  lives: number;
  /** Der Geber darf sein Blatt gegen ein verdecktes zweites Päckchen tauschen; das andere kommt offen in die Mitte. */
  dealerChoice: boolean;
  /** Drei Asse („Feuer“) beenden das Spiel sofort, alle anderen verlieren ein Leben. Sonst zählen sie wie jeder Drilling 30,5. */
  fire: boolean;
  /** Auch bei 31 verlieren alle anderen ein Leben (sonst nur der Schlechteste). */
  allLoseAt31: boolean;
  /** Revanche: Nach dem Spiel darf man dieselben Karten noch einmal verlangen (fehlt: aus). */
  rematch?: boolean;
}
export const DEFAULT_RULES: Rules = { lives: 3, dealerChoice: true, fire: true, allLoseAt31: false };

export interface Player {
  name: string;
  computer: boolean;
  level: Level;
  /** Übrige Leben: 0 = schwimmt, -1 = ausgeschieden. */
  lives: number;
}

/** `hand` und `middle`: Karten-IDs beim Tausch einer Karte. `knock`: nach dem Tausch gleich klopfen. */
export type Action =
  | { type: 'keep'; seat: number }
  | { type: 'other'; seat: number }
  | { type: 'swap'; seat: number; hand: string; middle: string; knock?: boolean }
  | { type: 'all'; seat: number; knock?: boolean }
  | { type: 'pass'; seat: number }
  | { type: 'knock'; seat: number };

export interface Result {
  /** Womit das Spiel endete, und durch wen. */
  kind: 'klopfen' | '31' | 'feuer';
  by: number;
  /** Punkte je Sitz (Ausgeschiedene 0). */
  points: number[];
  losers: number[];
  /** Diesmal ausgeschieden. */
  out: number[];
  /** Alle Übrigen wären zugleich ausgeschieden: Niemand verliert ein Leben. */
  replay?: boolean;
}

/** Ein öffentliches Ereignis dieses Spiels (für die Anzeige). */
export type LogEntry = { seat: number; type: Action['type']; gave?: Card; took?: Card; knock?: boolean } | { seat: -1; type: 'renew' };

/** Was gegeben wurde, zum Wiederholen und Nachspielen. */
export interface Deal {
  /** Hände je Sitz (Ausgeschiedene leer). */
  hands: Card[][];
  /** Das zweite Päckchen, aus dem die Mitte wird. */
  second: Card[];
  stock: Card[];
  /** Zufall fürs Mischen der weggelegten Karten. */
  seed: number;
}

export interface Round {
  phase: 'choose' | 'playing' | 'finished';
  dealer: number;
  turn: number | null;
  hands: Card[][];
  middle: Card[];
  /** Verdecktes zweites Päckchen, solange der Geber wählt. */
  extra: Card[];
  stock: Card[];
  /** Aus der Mitte weggelegte Karten. */
  discard: Card[];
  /** Karten, die ein Spieler offen aus der Mitte genommen hat und noch hält. */
  known: Card[][];
  knockedBy: number | null;
  /** Wie viele nach dem Klopfen noch einen Zug haben. */
  left: number;
  /** Wie oft hintereinander geschoben wurde. */
  passes: number;
  log: LogEntry[];
  result: Result | null;
  /** Fehlt bei Spielen aus älteren Versionen. */
  deal?: Deal;
}

/** Zähler je Sitz für die Statistik. `punkte`: Summe der Punkte am Spielende. */
export type Counts = Record<'spiele' | 'verloren' | 'punkte' | 'geklopft' | 'geklopftPlus' | 'einunddreissig' | 'feuer', number>;
const NO_COUNTS: Counts = { spiele: 0, verloren: 0, punkte: 0, geklopft: 0, geklopftPlus: 0, einunddreissig: 0, feuer: 0 };

export interface Match {
  /** Kennzeichen der Partie für die Statistik (fehlt bei Tischen aus älteren Versionen). */
  id?: string;
  /** Zähler der ganzen Partie (fehlt bei Partien aus älteren Versionen). */
  counts?: Counts[];
  players: Player[];
  rules: Rules;
  /** Laufende Nummer des Spiels, ab 1. */
  no: number;
  seed: number;
  round: Round;
  /** Ausgeschiedene in der Reihenfolge des Ausscheidens; wer im selben Spiel ausschied, steht zusammen. */
  outOrder: number[][];
  winner: number | null;
  /** Das laufende Spiel ist eine Revanche. */
  again?: boolean;
  /** In dieser Partie gab es schon eine Revanche. */
  rematched?: boolean;
}

const VALUE: Record<Rank, number> = { A: 11, '10': 10, K: 10, D: 10, B: 10, '9': 9, '8': 8, '7': 7 };
export const cardValue = (c: Card) => VALUE[c.rank];

/** Punkte eines Blatts: beste Farbe, Drilling 30,5, Feuer (drei Asse) 32. */
export function points(h: readonly Card[], fire = true): number {
  const [a, b, c] = h as [Card, Card, Card];
  if (!a || !b || !c) return 0;
  if (a.rank === b.rank && b.rank === c.rank) return fire && a.rank === 'A' ? 32 : 30.5;
  const x = VALUE[a.rank];
  const y = VALUE[b.rank];
  const z = VALUE[c.rank];
  if (a.suit === b.suit) return b.suit === c.suit ? x + y + z : Math.max(x + y, z);
  if (a.suit === c.suit) return Math.max(x + z, y);
  if (b.suit === c.suit) return Math.max(y + z, x);
  return Math.max(x, y, z);
}

export const isAlive = (p: Pick<Player, 'lives'>) => p.lives >= 0;
export const aliveSeats = (m: Pick<Match, 'players'>): number[] => m.players.flatMap((p, i) => (isAlive(p) ? [i] : []));

function nextAlive(players: readonly Player[], from: number): number {
  for (let k = 1; k <= players.length; k++) {
    const s = (from + k) % players.length;
    if (isAlive(players[s]!)) return s;
  }
  return from;
}

export function createMatch(players: readonly Omit<Player, 'lives'>[], rules: Rules, seed: number): Match {
  if (players.length < PLAYER_RANGE.min || players.length > PLAYER_RANGE.max) throw new Error('Schwimmen geht mit 2 bis 9 Spielern');
  const ps = players.map((p) => ({ ...p, lives: rules.lives }));
  return deal({ players: ps, rules, no: 1, seed, outOrder: [], winner: null, counts: ps.map(() => NO_COUNTS) }, seed % ps.length);
}

function deal(m: Omit<Match, 'round'>, dealer: number): Match {
  const deck = shuffle(createDeck(), createRng(m.seed));
  const take = () => deck.splice(0, 3);
  const hands = m.players.map((p) => (isAlive(p) ? take() : []));
  const second = take();
  return startRound(m, dealer, { hands, second, stock: deck, seed: m.seed });
}

/** Ein Spiel mit genau diesen Karten beginnen. */
export function startRound(o: Omit<Match, 'round'>, dealer: number, cards: Deal): Match {
  const m = { ...o, seed: cards.seed };
  const { hands, second, stock } = cards;
  const choice = m.rules.dealerChoice;
  const round: Round = {
    phase: choice ? 'choose' : 'playing',
    dealer,
    turn: choice ? dealer : nextAlive(m.players, dealer),
    hands,
    middle: choice ? [] : second,
    extra: choice ? second : [],
    stock,
    discard: [],
    known: hands.map(() => []),
    knockedBy: null,
    left: 0,
    passes: 0,
    log: [],
    result: null,
    deal: cards,
  };
  const next = { ...m, round };
  return choice ? next : checkDealt(next);
}

/** Kennzeichen der Revanche: „abc“, „abc-2“, „abc-3“ … */
const rematchId = (id: string): string => {
  const [base, n] = id.split('-');
  return `${base}-${Number(n ?? 1) + 1}`;
};

/** Nächstes Spiel geben; nach dem Ende der Partie eine neue Partie mit denselben Spielern. */
export function nextRound(m: Match, seed: number): Match {
  if (m.round.phase !== 'finished') throw new Error('Das Spiel läuft noch');
  if (m.winner !== null) return { ...createMatch(m.players, m.rules, seed), ...(m.id ? { id: rematchId(m.id) } : {}) };
  const { round, again: _, ...rest } = m;
  return deal({ ...rest, no: m.no + 1, seed }, nextAlive(m.players, round.dealer));
}

/** Kann es nach diesem Spiel eine Revanche geben (Hausregel)? Nur, wenn noch dieselben mitspielen. */
export const canRematch = (m: Match): boolean => !!m.rules.rematch && !!m.round.deal && m.round.phase === 'finished' && m.winner === null && m.round.result!.out.length === 0;

/**
 * Revanche: dieselben Karten, jeder bekommt das Blatt seines rechten Nachbarn, das zweite Päckchen bleibt dasselbe.
 * Der Stapel wird neu gemischt, sonst wüsste man, was in die Mitte kommt.
 */
export function rematchRound(m: Match, seed: number): Match {
  if (!canRematch(m)) return nextRound(m, seed);
  const { round, ...others } = m;
  const rest = { ...others, again: true, rematched: true };
  const { hands, second, stock } = round.deal!;
  const alive = aliveSeats(m);
  const passed = passLeft(alive.map((s) => hands[s]!));
  return startRound({ ...rest, no: m.no + 1, seed }, nextAlive(m.players, round.dealer), { hands: hands.map((h, s) => (alive.includes(s) ? passed[alive.indexOf(s)]! : h)), second, stock: shuffle(stock, createRng(seed)), seed });
}

const special = (m: Match, h: readonly Card[]): Result['kind'] | null => {
  const p = points(h, m.rules.fire);
  return p === 32 ? 'feuer' : p === 31 ? '31' : null;
};

/** Hat jemand schon nach dem Geben 31 oder Feuer? Feuer geht vor, sonst der Erste ab Vorhand. */
function checkDealt(m: Match): Match {
  const found: { s: number; kind: Result['kind'] }[] = [];
  for (let s = nextAlive(m.players, m.round.dealer), i = 0; i < aliveSeats(m).length; s = nextAlive(m.players, s), i++) {
    const kind = special(m, m.round.hands[s]!);
    if (kind) found.push({ s, kind });
  }
  const best = found.find((f) => f.kind === 'feuer') ?? found[0];
  return best ? finish(m, best.kind, best.s) : m;
}

function finish(m: Match, kind: Result['kind'], by: number): Match {
  const alive = aliveSeats(m);
  const pts = m.round.hands.map((h) => points(h, m.rules.fire));
  const low = Math.min(...alive.map((s) => pts[s]!));
  const allOthers = kind === 'feuer' || (kind === '31' && m.rules.allLoseAt31);
  const safe = kind === 'feuer' ? 32 : 31;
  const losers = allOthers ? alive.filter((s) => pts[s]! < safe) : alive.filter((s) => pts[s] === low);
  const out = losers.filter((s) => m.players[s]!.lives === 0);
  const replay = out.length === alive.length;
  const result: Result = { kind, by, points: pts, losers: replay ? [] : losers, out: replay ? [] : out, ...(replay ? { replay } : {}) };
  const players = m.players.map((p, i) => (result.losers.includes(i) ? { ...p, lives: p.lives - 1 } : p));
  const left = players.flatMap((p, i) => (isAlive(p) ? [i] : []));
  const knocker = m.round.knockedBy;
  const counts = m.counts?.map((c, i): Counts => {
    if (!alive.includes(i)) return c;
    const lost = result.losers.includes(i);
    return {
      spiele: c.spiele + 1,
      verloren: c.verloren + (lost ? 1 : 0),
      punkte: c.punkte + pts[i]!,
      geklopft: c.geklopft + (knocker === i ? 1 : 0),
      geklopftPlus: c.geklopftPlus + (knocker === i && !lost ? 1 : 0),
      einunddreissig: c.einunddreissig + (kind === '31' && by === i ? 1 : 0),
      feuer: c.feuer + (kind === 'feuer' && by === i ? 1 : 0),
    };
  });
  return {
    ...m,
    ...(counts ? { counts } : {}),
    players,
    outOrder: result.out.length ? [...m.outOrder, result.out] : m.outOrder,
    winner: left.length === 1 ? left[0]! : null,
    round: { ...m.round, phase: 'finished', turn: null, result },
  };
}

/** Neue Karten in die Mitte. Reicht der Stapel nicht, werden die weggelegten Karten untergemischt. */
function renew(m: Match): Match {
  const r = m.round;
  let stock = r.stock;
  let discard = [...r.discard, ...r.middle];
  if (stock.length < 3) {
    // Zu neunt liegen nur zwei Karten im Stapel: Sie kommen zuerst, der Rest wird gemischt.
    stock = [...stock, ...shuffle(discard, createRng(m.seed + r.log.length * 7919 + 1))];
    discard = [];
  }
  return { ...m, round: { ...r, middle: stock.slice(0, 3), stock: stock.slice(3), discard, passes: 0, log: [...r.log, { seat: -1, type: 'renew' }] } };
}

/** Führt einen Zug aus. Ungültige Züge werfen einen Fehler. */
export function applyAction(m: Match, a: Action): Match {
  const r = m.round;
  if (r.phase === 'finished' || a.seat !== r.turn) throw new Error('Nicht am Zug');
  const seat = a.seat;
  if (r.phase === 'choose') {
    if (a.type !== 'keep' && a.type !== 'other') throw new Error('Erst das Blatt wählen');
    const mine = r.hands[seat]!;
    const round: Round = {
      ...r,
      phase: 'playing',
      turn: nextAlive(m.players, seat),
      hands: a.type === 'keep' ? r.hands : r.hands.map((h, i) => (i === seat ? r.extra : h)),
      middle: a.type === 'keep' ? r.extra : mine,
      extra: [],
      log: [...r.log, { seat, type: a.type }],
    };
    return checkDealt({ ...m, round });
  }
  const hand = r.hands[seat]!;
  let next: Round;
  switch (a.type) {
    case 'pass':
    case 'knock':
      next = { ...r, passes: r.passes + 1, log: [...r.log, { seat, type: a.type }] };
      break;
    case 'all':
      next = { ...r, middle: hand, passes: 0, hands: r.hands.map((h, i) => (i === seat ? r.middle : h)), known: r.known.map((k, i) => (i === seat ? r.middle : k)), log: [...r.log, { seat, type: 'all', ...(a.knock ? { knock: true } : {}) }] };
      break;
    case 'swap': {
      const gave = hand.find((c) => cardId(c) === a.hand);
      const took = r.middle.find((c) => cardId(c) === a.middle);
      if (!gave || !took) throw new Error('Diese Karte liegt dort nicht');
      next = {
        ...r,
        passes: 0,
        middle: r.middle.map((c) => (c === took ? gave : c)),
        hands: r.hands.map((h, i) => (i === seat ? h.map((c) => (c === gave ? took : c)) : h)),
        known: r.known.map((k, i) => (i === seat ? [...k.filter((c) => !sameCard(c, gave)), took] : k)),
        log: [...r.log, { seat, type: 'swap', gave, took, ...(a.knock ? { knock: true } : {}) }],
      };
      break;
    }
    default:
      throw new Error('Dieser Zug geht jetzt nicht');
  }
  const knocks = a.type === 'knock' || ((a.type === 'swap' || a.type === 'all') && !!a.knock);
  if (knocks && r.knockedBy !== null) throw new Error('Es wurde schon geklopft');
  const alive = aliveSeats(m).length;
  const moved: Match = { ...m, round: next };
  const kind = special(m, next.hands[seat]!);
  if (kind) return finish(moved, kind, seat);
  if (r.knockedBy !== null) {
    if (r.left <= 1) return finish(moved, 'klopfen', r.knockedBy);
    next.left = r.left - 1;
  } else if (knocks) {
    next.knockedBy = seat;
    next.left = alive - 1;
  }
  next.turn = nextAlive(m.players, seat);
  return next.knockedBy === null && next.passes >= alive ? renew(moved) : moved;
}
