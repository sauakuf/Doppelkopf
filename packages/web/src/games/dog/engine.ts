/**
 * Spiellogik für Dog: wie Mensch ärgere Dich nicht, aber mit Handkarten statt Würfel. Reine Funktionen ohne React.
 * Gespielt wird mit zwei Blättern zu 52 Karten und sechs Jokern. Zu viert und zu sechst spielen die Gegenübersitzenden
 * zusammen (abschaltbar), sonst jeder für sich.
 *
 * Eine Figur steht auf einer Zahl: `HOME` im Zwinger, 0 bis L−1 auf der Laufbahn, L bis L+3 im eigenen Ziel.
 * Platz `s` startet auf Feld `s * spacing`; ins Ziel geht es im Vorwärtslauf über das eigene Startfeld.
 */
import { createRng, shuffle } from '@doppelkopf/skat-engine';
import { type Rank, RANKS, cardId, fullDeck, isJoker, parseCard } from '../romme/melds';
import { type Counts, countMove } from './counts';

export type { Rank };
export const LEVELS = ['leicht', 'mittel', 'schwer'] as const;
export type Level = (typeof LEVELS)[number];
export const PLAYER_RANGE = { min: 2, max: 6 } as const;
export const HOME = -1;
/** Steht online für eine Karte, die man nicht sehen darf. */
export const HIDDEN = '?';
/** Zielfelder je Spieler, wenn die Hausregeln nichts anderes sagen. */
export const GOALS = 4;
export const JOKERS = 6;
/** So viele Karten gibt es reihum: 6, 5, 4, 3, 2 und wieder 6. */
export const DEALS = [6, 5, 4, 3, 2] as const;

export interface Player {
  name: string;
  computer: boolean;
  level: Level;
}

/** Hausregeln neben dem Spiel mit Partner. */
export interface Rules {
  /** So viele Figuren müssen ins Ziel, und so viele Zielfelder gibt es: weniger macht die Partie kürzer. */
  goals: number;
  /** Mit Partner: Eine Figur steht schon zu Beginn auf dem Start (ohne Partner ist das immer so). */
  out: boolean;
  /** Vor dem ersten Zug gibt jeder eine Karte weiter. */
  pass: boolean;
}
export const DEFAULT_RULES: Rules = { goals: GOALS, out: false, pass: true };
export const GOAL_CHOICES: readonly number[] = [4, 3, 2];

/** Prüft Regeln aus einem Speicher oder einer Nachricht; was fehlt oder nicht passt, wird zum Standard. */
export const cleanRules = (r: { goals?: unknown; out?: unknown; pass?: unknown }): Rules => ({ goals: GOAL_CHOICES.includes(r.goals as number) ? (r.goals as number) : GOALS, out: r.out === true, pass: r.pass !== false });

export interface PawnRef {
  seat: number;
  pawn: number;
}
/** Ein Zug einer Figur: `by` Felder (negativ: zurück), 0 heißt aus dem Zwinger aufs Startfeld. */
export interface Hop extends PawnRef {
  to: number;
  by: number;
}
/** Was eine Karte bewirkt: ein Lauf (bei der 7 mehrere) oder ein Tausch mit dem Buben. */
export type Move = { hops: Hop[]; swap?: undefined } | { hops?: undefined; swap: { own: PawnRef; other: PawnRef } };

export type Action =
  /** Karte weitergeben: an den Partner, sonst an den linken Nachbarn. */
  | { type: 'give'; seat: number; card: string }
  /** `rank` ist der Wert der Karte, beim Joker frei gewählt. */
  | { type: 'play'; seat: number; card: string; rank: Rank; move: Move }
  /** Mit Partner: Nichts geht, alle Karten weg und bis zum nächsten Geben zuschauen. */
  | { type: 'fold'; seat: number }
  /** Ohne Partner: Nichts geht, eine Karte abwerfen. */
  | { type: 'discard'; seat: number; card: string };

export type LogEntry =
  | { type: 'deal'; cards: number; starter: number }
  | { type: 'swapCards' }
  | { type: 'play'; seat: number; card: string; rank: Rank; /** Mit den Feldern davor. */ hops: (Hop & { from: number })[]; swap?: { own: PawnRef; other: PawnRef }; /** Heimgeschickte Figuren. */ hit: PawnRef[] }
  | { type: 'fold'; seat: number; cards: string[] }
  | { type: 'discard'; seat: number; card: string; /** Dafür eine neue Karte gezogen. */ drew: boolean };

export interface DogState {
  id?: string;
  players: Player[];
  /** Spielen die Gegenübersitzenden zusammen? */
  teams: boolean;
  /** Fehlt bei Partien aus der Zeit vor den Hausregeln: Dann gilt der Standard. */
  rules?: Rules;
  seed: number;
  /** Je Platz die Felder seiner Figuren. */
  pawns: number[][];
  hands: string[][];
  stock: string[];
  discard: string[];
  /** Nummer des Gebens, ab 1. */
  round: number;
  /** Wer in diesem Geben anfängt. */
  starter: number;
  turn: number;
  phase: 'give' | 'play' | 'finished';
  /** Schon weitergegebene Karten (nur in der Phase `give`). */
  gives: (string | null)[];
  /** Ohne Partner: Hat, wer dran ist, schon getauscht? */
  drew: boolean;
  /** Zählt jede Aktion. */
  step: number;
  /** Die letzten Einträge, der jüngste zuletzt; höchstens `LOG_MAX`. */
  log: LogEntry[];
  winners: number[] | null;
  /** Für die Statistik, je Platz (fehlt bei Partien, die vor ihr begonnen wurden). */
  counts?: Counts[];
}
const LOG_MAX = 40;

// --- Brett -------------------------------------------------------------------

/** Felder von einem Start zum nächsten. Zu zweit sitzt man sich am Brett für vier gegenüber. */
export const spacing = (players: number): number => (players === 2 ? 32 : 16);
/** Länge der Laufbahn. */
export const trackLength = (players: number): number => players * spacing(players);
export const startOf = (seat: number, players: number): number => seat * spacing(players);
export const isTeamGame = (players: number): boolean => players === 4 || players === 6;

export const partnerOf = (s: Pick<DogState, 'players' | 'teams'>, seat: number): number | null => (s.teams ? (seat + s.players.length / 2) % s.players.length : null);
/** An wen die Karte zu Beginn geht. */
export const receiverOf = (s: Pick<DogState, 'players' | 'teams'>, seat: number): number => partnerOf(s, seat) ?? (seat + 1) % s.players.length;

/** Felder bis zum eigenen Start; wer darauf steht, hat eine ganze Runde vor sich. */
export function toStart(pos: number, seat: number, players: number): number {
  const L = trackLength(players);
  return (startOf(seat, players) - pos + L) % L || L;
}

/** Zielfelder je Spieler in dieser Partie. */
export const goalsOf = (s: Pick<DogState, 'rules'>): number => s.rules?.goals ?? GOALS;
export const inGoal = (pos: number, players: number): boolean => pos >= trackLength(players);
const goalsFilled = (pawns: readonly number[], L: number): number => pawns.reduce((n, p) => n + (p >= L ? 1 : 0), 0);
export const isDone = (pawns: readonly number[][], seat: number, goals: number): boolean => goalsFilled(pawns[seat]!, trackLength(pawns.length)) === goals;

/** Wessen Figuren dieser Spieler zieht: die eigenen, oder die des Partners, wenn alle eigenen im Ziel sind. */
export function moverOf(s: Pick<DogState, 'players' | 'teams' | 'rules'>, pawns: readonly number[][], seat: number): number {
  const partner = partnerOf(s, seat);
  return partner !== null && isDone(pawns, seat, goalsOf(s)) ? partner : seat;
}

/** Steht auf diesem Feld eine Figur auf ihrem eigenen Start? Sie ist geschützt und sperrt das Feld für alle. */
function blocked(pawns: readonly number[][], cell: number): boolean {
  const gap = spacing(pawns.length);
  return cell % gap === 0 && pawns[cell / gap]!.includes(cell);
}

/** Alle Felder, die eine Figur mit genau `by` Feldern erreicht (höchstens zwei: weiter auf der Bahn oder ins Ziel). */
export function reach(pawns: readonly number[][], ref: PawnRef, by: number, goals: number): number[] {
  const n = pawns.length;
  const L = trackLength(n);
  const own = pawns[ref.seat]!;
  const from = own[ref.pawn]!;
  if (from === HOME || by === 0) return [];
  if (from >= L) {
    // Im Ziel geht es nur vorwärts, und niemand wird übersprungen.
    if (by < 0 || from + by >= L + goals) return [];
    for (let c = from + 1; c <= from + by; c++) if (own.includes(c)) return [];
    return [from + by];
  }
  const dir = by > 0 ? 1 : -1;
  const steps = Math.abs(by);
  const home = by > 0 ? toStart(from, ref.seat, n) : Infinity;
  const out: number[] = [];
  let goal = steps > home && steps - home <= goals;
  let track = true;
  for (let i = 1; i <= steps; i++) {
    const c = (from + dir * i + L) % L;
    if (blocked(pawns, c)) {
      track = false;
      if (i <= home) goal = false;
      break;
    }
  }
  if (track) out.push((from + by + L) % L);
  if (goal) {
    for (let c = 0; c < steps - home; c++) if (own.includes(L + c)) goal = false;
    if (goal) out.push(L + steps - home - 1);
  }
  return out;
}

/** Zug einer Figur ausführen. Mit `burn` (Karte 7) müssen auch alle Überholten heim. Liefert ein neues Brett. */
export function applyHop(pawns: readonly number[][], hop: Hop, burn = false): { pawns: number[][]; hit: PawnRef[] } {
  const n = pawns.length;
  const L = trackLength(n);
  const next = pawns.map((p) => [...p]);
  const from = next[hop.seat]![hop.pawn]!;
  const hit: PawnRef[] = [];
  const clear = (cell: number) =>
    next.forEach((ps, seat) =>
      ps.forEach((p, pawn) => {
        if (p !== cell || (seat === hop.seat && pawn === hop.pawn)) return;
        ps[pawn] = HOME;
        hit.push({ seat, pawn });
      }),
    );
  if (burn && from !== HOME && from < L) {
    const onTrack = hop.to >= L ? toStart(from, hop.seat, n) : hop.by - 1;
    for (let i = 1; i <= onTrack; i++) clear((from + i) % L);
  }
  if (hop.to < L) clear(hop.to);
  next[hop.seat]![hop.pawn] = hop.to;
  return { pawns: next, hit };
}

// --- Was eine Karte darf ------------------------------------------------------

const STEPS: Record<Rank, readonly number[]> = { A: [1, 11], '2': [2], '3': [3], '4': [4, -4], '5': [5], '6': [6], '7': [], '8': [8], '9': [9], '10': [10], B: [], D: [12], K: [13] };
export const isStarter = (rank: Rank): boolean => rank === 'A' || rank === 'K';
export const rankOf = (card: string): Rank | null => {
  const c = parseCard(card);
  return isJoker(c) ? null : c.rank;
};
/** Werte, für die diese Karte stehen darf. */
export const ranksOf = (card: string): readonly Rank[] => {
  const r = rankOf(card);
  return r ? [r] : RANKS;
};

type Seating = Pick<DogState, 'players' | 'teams' | 'rules' | 'pawns'>;

const sevenDone = (hops: readonly Hop[]): number => hops.reduce((n, h) => n + h.by, 0);

/** Alle Teilzüge einer 7 mit `left` übrigen Feldern; jede Figur zieht höchstens einmal. */
function sevenHops(s: Seating, seat: number, pawns: readonly number[][], left: number, moved: readonly Hop[]): Hop[] {
  const mover = moverOf(s, pawns, seat);
  return pawns[mover]!.flatMap((pos, pawn) => {
    if (pos === HOME || moved.some((h) => h.seat === mover && h.pawn === pawn)) return [];
    const ref = { seat: mover, pawn };
    return Array.from({ length: left }, (_, i) => i + 1).flatMap((by) => reach(pawns, ref, by, goalsOf(s)).map((to) => ({ ...ref, to, by })));
  });
}

const boardKey = (pawns: readonly number[][], moved: readonly Hop[]): string => `${pawns.map((p) => p.join(',')).join('|')}/${moved.map((h) => h.seat * 10 + h.pawn).sort((a, b) => a - b).join(',')}`;

/** Lassen sich die übrigen Felder der 7 noch ganz ausspielen? */
function canFinishSeven(s: Seating, seat: number, pawns: readonly number[][], left: number, moved: readonly Hop[], seen: Map<string, boolean>): boolean {
  if (left === 0) return true;
  const key = `${left}:${boardKey(pawns, moved)}`;
  const known = seen.get(key);
  if (known !== undefined) return known;
  // Große Schritte zuerst: Meist geht der Rest mit einer Figur auf.
  const ok = sevenHops(s, seat, pawns, left, moved)
    .sort((a, b) => b.by - a.by)
    .some((h) => canFinishSeven(s, seat, applyHop(pawns, h, true).pawns, left - h.by, [...moved, h], seen));
  seen.set(key, ok);
  return ok;
}

/** Brett nach den Teilzügen einer 7. */
export const afterHops = (pawns: readonly number[][], hops: readonly Hop[], burn: boolean): { pawns: number[][]; hit: PawnRef[] } =>
  hops.reduce(
    (acc, h) => {
      const r = applyHop(acc.pawns, h, burn);
      return { pawns: r.pawns, hit: [...acc.hit, ...r.hit] };
    },
    { pawns: pawns.map((p) => [...p]), hit: [] as PawnRef[] },
  );

/**
 * Züge einzelner Figuren mit dem Wert `rank`. Bei der 7 der nächste Teilzug nach `done`, und nur solche, nach denen
 * der Rest noch aufgeht. Der Bube tauscht (`swapsFor`).
 */
export function hopsFor(s: Seating, seat: number, rank: Rank, done: readonly Hop[] = []): Hop[] {
  if (rank === 'B') return [];
  if (rank === '7') {
    const left = 7 - sevenDone(done);
    if (left <= 0) return [];
    const { pawns } = afterHops(s.pawns, done, true);
    const seen = new Map<string, boolean>();
    return sevenHops(s, seat, pawns, left, done).filter((h) => canFinishSeven(s, seat, applyHop(pawns, h, true).pawns, left - h.by, [...done, h], seen));
  }
  if (done.length) return [];
  const mover = moverOf(s, s.pawns, seat);
  const own = s.pawns[mover]!;
  const out: Hop[] = [];
  if (isStarter(rank)) {
    const start = startOf(mover, s.players.length);
    const pawn = own.indexOf(HOME);
    if (pawn >= 0 && !own.includes(start)) out.push({ seat: mover, pawn, to: start, by: 0 });
  }
  own.forEach((_, pawn) => {
    for (const by of STEPS[rank]) for (const to of reach(s.pawns, { seat: mover, pawn }, by, goalsOf(s))) out.push({ seat: mover, pawn, to, by });
  });
  return out;
}

/** Tauschzüge des Buben: eigene Figur gegen eine fremde, beide auf der Bahn und nicht auf ihrem eigenen Start. */
export function swapsFor(s: Seating, seat: number): { own: PawnRef; other: PawnRef }[] {
  const n = s.players.length;
  const L = trackLength(n);
  const mover = moverOf(s, s.pawns, seat);
  const free = (of: number): PawnRef[] => s.pawns[of]!.flatMap((p, pawn) => (p >= 0 && p < L && p !== startOf(of, n) ? [{ seat: of, pawn }] : []));
  const own = free(mover);
  const others = s.players.flatMap((_, i) => (i === mover ? [] : free(i)));
  return own.flatMap((o) => others.map((other) => ({ own: o, other })));
}

/** Alle ganzen Züge mit einem Wert. Führen mehrere Wege der 7 zum selben Brett, zählt nur einer. */
export function movesFor(s: Seating, seat: number, rank: Rank): Move[] {
  if (rank === 'B') return swapsFor(s, seat).map((swap) => ({ swap }));
  if (rank !== '7') return hopsFor(s, seat, rank).map((h) => ({ hops: [h] }));
  const out: Move[] = [];
  const seen = new Set<string>();
  const ends = new Set<string>();
  const walk = (pawns: readonly number[][], left: number, moved: Hop[]) => {
    if (left === 0) {
      const end = boardKey(pawns, []);
      if (!ends.has(end)) out.push({ hops: moved });
      ends.add(end);
      return;
    }
    const key = `${left}:${boardKey(pawns, moved)}`;
    if (seen.has(key)) return;
    seen.add(key);
    for (const h of sevenHops(s, seat, pawns, left, moved)) walk(applyHop(pawns, h, true).pawns, left - h.by, [...moved, h]);
  };
  walk(s.pawns, 7, []);
  return out;
}

/** Geht mit diesem Wert überhaupt etwas? */
export function canPlayRank(s: Seating, seat: number, rank: Rank): boolean {
  if (rank === 'B') return swapsFor(s, seat).length > 0;
  if (rank === '7') return canFinishSeven(s, seat, s.pawns, 7, [], new Map());
  return hopsFor(s, seat, rank).length > 0;
}
export const canPlayCard = (s: Seating, seat: number, card: string): boolean => ranksOf(card).some((r) => canPlayRank(s, seat, r));
export const canPlay = (s: DogState, seat: number): boolean => s.hands[seat]!.some((c) => canPlayCard(s, seat, c));

/** Alles, was dieser Spieler jetzt tun darf. Gleiche Werte zählen nur einmal. */
export function legalActions(s: DogState, seat: number): Action[] {
  const hand = s.hands[seat]!;
  if (s.phase === 'give') return s.gives[seat] === null ? hand.map((card) => ({ type: 'give', seat, card })) : [];
  if (s.phase !== 'play' || s.turn !== seat) return [];
  const plays: Action[] = [];
  const seen = new Set<string>();
  for (const card of hand) {
    const own = rankOf(card) ?? 'joker';
    if (seen.has(own)) continue;
    seen.add(own);
    for (const rank of ranksOf(card)) for (const move of movesFor(s, seat, rank)) plays.push({ type: 'play', seat, card, rank, move });
  }
  if (plays.length) return plays;
  return s.teams ? [{ type: 'fold', seat }] : hand.map((card) => ({ type: 'discard', seat, card }));
}

// --- Ablauf ------------------------------------------------------------------

export class DogError extends Error {}

export function createGame(players: readonly Player[], o: { teams: boolean } & Partial<Rules>, seed: number): DogState {
  const n = players.length;
  if (n < PLAYER_RANGE.min || n > PLAYER_RANGE.max) throw new DogError('Dog geht zu zweit bis zu sechst.');
  const teams = o.teams && isTeamGame(n);
  const rules = cleanRules(o);
  // Ohne Partner hat jeder eine Figur mehr, als ins Ziel müssen, und eine steht schon auf dem Start.
  const pawns = players.map((_, s) => Array.from({ length: rules.goals + (teams ? 0 : 1) }, (_, i) => (i === 0 && (rules.out || !teams) ? startOf(s, n) : HOME)));
  const rng = createRng(seed);
  const starter = Math.floor(rng() * n);
  return deal({
    players: [...players],
    teams,
    rules,
    seed,
    pawns,
    hands: players.map(() => []),
    stock: shuffle(fullDeck(JOKERS).map(cardId), rng),
    discard: [],
    round: 0,
    starter: (starter + n - 1) % n,
    turn: starter,
    phase: 'give',
    gives: players.map(() => null),
    drew: false,
    step: 0,
    log: [],
    winners: null,
    counts: players.map(() => ({})),
  });
}

/** `k` Karten vom Stapel. Reicht er nicht, wird die Ablage neu gemischt. */
function draw(s: DogState, k: number): string[] {
  if (s.stock.length < k) {
    s.stock = [...s.stock, ...shuffle(s.discard, createRng(s.seed + s.step * 7919 + 1))];
    s.discard = [];
  }
  return s.stock.splice(0, k);
}

const note = (s: DogState, e: LogEntry): void => {
  s.log = [...s.log, e].slice(-LOG_MAX);
};

/** Neu geben; `s` gehört dem Aufrufer und wird verändert. */
function deal(s: DogState): DogState {
  const n = s.players.length;
  const cards = DEALS[s.round % DEALS.length]!;
  s.round++;
  s.starter = (s.starter + 1) % n;
  s.turn = s.starter;
  s.drew = false;
  const all = draw(s, cards * n);
  s.hands = s.players.map((_, i) => all.slice(i * cards, (i + 1) * cards));
  s.gives = s.players.map(() => null);
  s.phase = s.rules?.pass === false ? 'play' : 'give';
  note(s, { type: 'deal', cards, starter: s.starter });
  return s;
}

function advance(s: DogState): DogState {
  const n = s.players.length;
  s.drew = false;
  for (let i = 1; i <= n; i++) {
    const next = (s.turn + i) % n;
    if (s.hands[next]!.length) {
      s.turn = next;
      return s;
    }
  }
  return deal(s);
}

function winnersOf(s: DogState): number[] | null {
  for (let i = 0; i < s.players.length; i++) {
    const p = partnerOf(s, i);
    if (isDone(s.pawns, i, goalsOf(s)) && (p === null || isDone(s.pawns, p, goalsOf(s)))) return p === null ? [i] : [i, p].sort((a, b) => a - b);
  }
  return null;
}

const sameRef = (a: PawnRef, b: PawnRef) => a.seat === b.seat && a.pawn === b.pawn;

function checkMove(s: DogState, seat: number, rank: Rank, move: Move): void {
  const bad = () => new DogError('Dieser Zug geht nicht.');
  if (move.swap) {
    const { own, other } = move.swap;
    if (rank !== 'B' || !swapsFor(s, seat).some((x) => sameRef(x.own, own) && sameRef(x.other, other))) throw bad();
    return;
  }
  const { hops } = move;
  if (!hops.length || (rank === '7' ? sevenDone(hops) !== 7 : hops.length !== 1)) throw bad();
  hops.forEach((h, i) => {
    if (!hopsFor(s, seat, rank, hops.slice(0, i)).some((x) => sameRef(x, h) && x.to === h.to && x.by === h.by)) throw bad();
  });
}

/** Brett nach einem Zug, ohne ihn zu prüfen. */
export function boardAfter(pawns: readonly number[][], rank: Rank, move: Move): { pawns: number[][]; hit: PawnRef[] } {
  if (!move.swap) return afterHops(pawns, move.hops, rank === '7');
  const { own, other } = move.swap;
  const next = pawns.map((p) => [...p]);
  next[own.seat]![own.pawn] = pawns[other.seat]![other.pawn]!;
  next[other.seat]![other.pawn] = pawns[own.seat]![own.pawn]!;
  return { pawns: next, hit: [] };
}

/** Eine Aktion ausführen. `trusted` überspringt die Prüfung (Probespiele der Computer mit Zügen aus `legalActions`). */
export function applyAction(before: DogState, a: Action, trusted = false): DogState {
  const { seat } = a;
  if (before.phase === 'finished') throw new DogError('Die Partie ist zu Ende.');
  const hand = before.hands[seat];
  if (!hand) throw new DogError('Diesen Platz gibt es nicht.');
  if (a.type !== 'fold' && !hand.includes(a.card)) throw new DogError('Diese Karte hast du nicht.');
  const s: DogState = { ...before, hands: before.hands.map((h) => [...h]), stock: [...before.stock], discard: [...before.discard], gives: [...before.gives], step: before.step + 1 };
  // Probespiele zählen nicht mit.
  const count = () => trusted || (s.counts = countMove(before, s.log.at(-1)!));
  const drop = (card: string) => s.hands[seat]!.splice(s.hands[seat]!.indexOf(card), 1);

  if (a.type === 'give') {
    if (s.phase !== 'give' || s.gives[seat] !== null) throw new DogError('Jetzt wird keine Karte weitergegeben.');
    s.gives[seat] = a.card;
    drop(a.card);
    if (s.gives.every((c) => c !== null)) {
      s.gives.forEach((c, i) => s.hands[receiverOf(s, i)]!.push(c!));
      s.phase = 'play';
      note(s, { type: 'swapCards' });
    }
    return s;
  }
  if (s.phase !== 'play' || s.turn !== seat) throw new DogError('Du bist nicht dran.');

  if (a.type === 'play') {
    if (!trusted) {
      if (!ranksOf(a.card).includes(a.rank)) throw new DogError('Diese Karte hat einen anderen Wert.');
      checkMove(before, seat, a.rank, a.move);
    }
    const { pawns, hit } = boardAfter(before.pawns, a.rank, a.move);
    // Woher jede Figur kam: Bei der 7 zieht jede nur einmal, vorher kann sie höchstens heimgeschickt worden sein.
    const hops = (a.move.hops ?? []).map((h) => ({ ...h, from: before.pawns[h.seat]![h.pawn]! }));
    s.pawns = pawns;
    drop(a.card);
    s.discard.push(a.card);
    note(s, { type: 'play', seat, card: a.card, rank: a.rank, hops, ...(a.move.swap ? { swap: a.move.swap } : {}), hit });
    count();
    s.winners = winnersOf(s);
    if (s.winners) {
      s.phase = 'finished';
      return s;
    }
    return advance(s);
  }

  if (!trusted && canPlay(before, seat)) throw new DogError('Du kannst noch ziehen.');
  if (a.type === 'fold') {
    if (!s.teams) throw new DogError('Ohne Partner wirft man eine Karte ab.');
    note(s, { type: 'fold', seat, cards: s.hands[seat]! });
    count();
    s.discard.push(...s.hands[seat]!);
    s.hands[seat] = [];
    return advance(s);
  }
  if (s.teams) throw new DogError('Mit Partner gibt man alle Karten ab.');
  drop(a.card);
  s.discard.push(a.card);
  // Einmal darf man die abgeworfene Karte ersetzen. Geht danach immer noch nichts, kostet es eine Karte.
  const fresh = s.drew ? [] : draw(s, 1);
  note(s, { type: 'discard', seat, card: a.card, drew: fresh.length > 0 });
  count();
  if (!fresh.length) return advance(s);
  s.hands[seat]!.push(...fresh);
  s.drew = true;
  return s;
}

