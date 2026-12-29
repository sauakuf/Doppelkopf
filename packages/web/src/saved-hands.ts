/**
 * Gespeicherte Blätter: Nach dem Spiel merkt man sich das genaue Spiel, spielt es später mit denselben Karten noch
 * einmal und sieht im Vergleich, was anders lief. Ohne React und ohne Browser-Speicher (der steht in
 * saved-hands-store.ts), denn der Server prüft hiermit, was er speichert.
 */
import { type Card, type GameAction, type GameState, type Party, type Play, type Reservation, type Seat, SEATS, applyAction, applyActions, cardId, cardLabel, createGame, parseCardId } from '@doppelkopf/engine';
import { announcementLabel, contractLabelDu, itemLabel, partyLabel, reservationLabel } from './labels';
import type { SharedGame } from './share';
import { sha256Hex } from './sha256';

/** So viele Blätter je Spiel hebt ein Konto (oder ein Gerät ohne Konto) höchstens auf. */
export const HANDS_MAX = 50;
/** So viele Versuche bleiben je Blatt gespeichert, die neuesten zählen. */
export const TRIES_MAX = 10;
/** Ein Spiel braucht etwa 4 KB (Regeln, Karten, Züge); alles weit darüber ist kein Spiel. */
export const HAND_CHARS_MAX = 20_000;

export interface HandTry<A = GameAction> {
  /** Zeitpunkt (ms). */
  t: number;
  actions: A[];
}

/** Ohne Angabe ein Doppelkopfspiel; die anderen Spiele haben ihr eigenes Format (games/saved). */
export interface SavedHand<G extends { actions: unknown[] } = SharedGame> {
  id: string;
  /** Wann gespeichert (ms). */
  t: number;
  game: G;
  tries: HandTry<G['actions'][number]>[];
}

/** Eine Zeile der Liste. */
export interface HandSummary {
  id: string;
  t: number;
  kind: string;
  party: Party;
  eyes: number;
  points: number;
  /** Die anderen am Tisch, ab dem linken Nachbarn. */
  others: string[];
  /** Punkte der weiteren Versuche, der neueste zuletzt. */
  tries: number[];
}

/** Dasselbe Spiel bekommt immer dieselbe Kennung, also liegt es auch nach zweimal Drücken nur einmal da. */
export const handId = async (g: SharedGame): Promise<string> => (await sha256Hex(JSON.stringify([g.human, g.hands, g.actions]))).slice(0, 20);

/** Das Spiel nach diesen Zügen (ohne Angabe: wie damals gespielt). */
export const playedGame = (g: SharedGame, actions: GameAction[] = g.actions): GameState => applyActions(createGame(g.config, g.hands.map((h) => h.map(parseCardId))), actions);

export const nameIn = (g: SharedGame) => (seat: number) => (seat === g.human ? 'Du' : (g.names[seat] ?? `Platz ${seat + 1}`));

const kindOf = (g: SharedGame, s: GameState) => (s.contract?.type === 'stille-hochzeit' ? 'Stille Hochzeit' : contractLabelDu(s.contract, nameIn(g)));

function finished(g: SharedGame, actions?: GameAction[]) {
  const s = playedGame(g, actions);
  if (s.phase !== 'finished' || !s.result) throw new Error('Das Spiel ist nicht zu Ende gespielt');
  return { s, r: s.result };
}

/** Prüft ein gespeichertes Blatt, indem es alles nachspielt. Wirft, wenn etwas nicht passt. */
export function summarize(h: SavedHand): HandSummary {
  const g = h.game;
  const { s, r } = finished(g);
  const party = r.parties[g.human];
  return {
    id: h.id,
    t: h.t,
    kind: kindOf(g, s),
    party,
    eyes: r.eyes[party],
    points: r.scores[g.human],
    others: [1, 2, 3].map((i) => nameIn(g)((g.human + i) % 4)),
    tries: h.tries.map((x) => finished(g, x.actions).r.scores[g.human]),
  };
}

/** Von außen gekommenes Spiel auf das Nötige kürzen. Wirft, wenn es keins ist. */
export function cleanGame(raw: unknown): SharedGame {
  const g = raw as SharedGame;
  if (g?.v !== 1 || !SEATS.includes(g.human) || !Array.isArray(g.hands) || g.hands.length !== 4 || !Array.isArray(g.actions) || !Array.isArray(g.names) || !Array.isArray(g.levels)) throw new Error('Kein Spiel');
  if (JSON.stringify(g).length > HAND_CHARS_MAX) throw new Error('Das Spiel ist zu groß');
  return { v: 1, config: g.config, hands: g.hands, actions: g.actions, names: SEATS.map((s) => String(g.names[s] ?? '').slice(0, 30)), levels: SEATS.map((s) => g.levels[s] ?? null), human: g.human };
}

/** Versuche von außen: nur Listen von Zügen, höchstens `TRIES_MAX`. Ob sie passen, zeigt `summarize`. */
export function cleanTries<A = GameAction>(raw: unknown): HandTry<A>[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((x) => Array.isArray(x?.actions) && JSON.stringify(x.actions).length <= HAND_CHARS_MAX).map((x) => ({ t: Number(x.t) || 0, actions: x.actions as A[] })).slice(-TRIES_MAX);
}

/** Zwei Listen von Versuchen zusammenlegen (derselbe Zeitpunkt ist derselbe Versuch). */
export function mergeTries<A>(a: readonly HandTry<A>[], b: readonly HandTry<A>[]): HandTry<A>[] {
  return [...a, ...b.filter((x) => !a.some((y) => y.t === x.t))].sort((x, y) => x.t - y.t).slice(-TRIES_MAX);
}

// ---------- Noch einmal spielen ----------

/** Beide Exemplare einer Karte sind gleich viel wert. */
const face = (id: string) => id.replace(/-[12]$/, '');
const reservationKey = (r: Reservation) => (r.type === 'solo' ? `solo ${r.kind}` : r.type === 'hochzeit' ? `hochzeit ${r.finding ?? 'erster'}` : r.type);

/** Hochzeit ohne gewählten Findungsstich: Sie wurde überstimmt (oder wird gerade gefragt). */
const openFinding = (r: Reservation) => r.type === 'hochzeit' && !!r.ask && !r.finding;

function sameReservation(a: Reservation, b: Reservation): boolean {
  return reservationKey(a) === reservationKey(b) || (a.type === b.type && (openFinding(a) || openFinding(b)));
}

function sameMove(a: GameAction, b: GameAction): boolean {
  if (a.type !== b.type || a.seat !== b.seat) return false;
  if (a.type === 'play' && b.type === 'play') return face(a.card) === face(b.card);
  if (a.type === 'declare' && b.type === 'declare') return sameReservation(a.reservation, b.reservation);
  if ((a.type === 'armut-give' || a.type === 'armut-return') && a.type === b.type) return a.cards.map(face).sort().join() === b.cards.map(face).sort().join();
  if (a.type === 'armut-answer' && b.type === 'armut-answer') return a.accept === b.accept;
  if (a.type === 'announce' && b.type === 'announce') return a.level === b.level;
  return true;
}

/** Der Findungsstich steht je nach Alter des Spiels in der Meldung oder in einem eigenen Zug: hier immer in der Meldung. */
function withFinding(actions: readonly GameAction[]): GameAction[] {
  const pick = actions.find((a) => a.type === 'hochzeit-finding');
  if (pick?.type !== 'hochzeit-finding') return [...actions];
  return actions
    .filter((a) => a !== pick)
    .map((a) => (a.type === 'declare' && a.seat === pick.seat ? { ...a, reservation: { type: 'hochzeit', finding: pick.finding } } : a));
}

/** Züge ohne die eigenen Ansagen: Ob man früher, später oder gar nicht ansagt, ändert nicht, was die anderen legen. */
const moves = (actions: readonly GameAction[], human: Seat) => withFinding(actions).filter((a) => a.type !== 'announce' || a.seat !== human);

/**
 * Solange man dieselben Karten legt wie damals, spielen auch die anderen wie damals: ihr nächster Zug, wenn jetzt einer
 * von ihnen dran war. Danach (null) entscheiden die Computer selbst.
 */
export function scriptedMove(g: GameState, script: readonly GameAction[], human: Seat): GameAction | null {
  const done = moves(g.actions, human);
  const was = moves(script, human);
  let next = was[done.length];
  if (!next || next.seat === human || !done.every((a, i) => sameMove(a, was[i]!))) return null;
  if (next.type === 'play') {
    // Nach einer Armut kann statt der damaligen Karte ihr Zwilling auf der Hand sein.
    const card = next.card;
    const inHand = (g.hands[next.seat] ?? []).map(cardId).filter((id) => face(id) === face(card));
    if (!inHand.length) return null;
    if (!inHand.includes(card)) next = { ...next, card: inHand[0]! };
  }
  try {
    applyAction(g, next);
    return next;
  } catch {
    return null;
  }
}

/** Fester Zufall für die Computer: gleiche Karten, gleiche Antworten. */
export const seedOf = (id: string): number => parseInt(id.slice(0, 8), 16) >>> 0;

// ---------- Vergleich ----------

export interface CompareRow {
  label: string;
  before: string;
  after: string;
}

export interface CompareTrick {
  plays: readonly Play[];
  winner: Seat;
  eyes: number;
}

export interface Comparison {
  points: { before: number; after: number };
  rows: CompareRow[];
  /** Wo es anders weiterging, als ganzer Satz; null, wenn alles gleich lief. */
  turn: string | null;
  /** Stich für Stich; `same`: dieselben Karten in derselben Reihenfolge. */
  tricks: { before: CompareTrick | null; after: CompareTrick | null; same: boolean }[];
}

const sameTrick = (a: CompareTrick | null, b: CompareTrick | null) =>
  !!a && !!b && a.plays.every((p, i) => p.seat === b.plays[i]?.seat && face(cardId(p.card)) === face(cardId(b.plays[i]!.card)));

export function compareGames(g: SharedGame, actions: GameAction[]): Comparison {
  const a = finished(g);
  const b = finished(g, actions);
  const name = nameIn(g);
  const me = g.human;
  const row = (label: string, of: (x: typeof a) => string): CompareRow => ({ label, before: of(a), after: of(b) });
  const said = (x: typeof a) => x.s.announcements.map((n) => `${name(n.seat)}: ${announcementLabel(n.level, n.party)}`).join(', ') || 'keine';
  const items = (x: typeof a) => {
    const mine = x.r.parties[me];
    return x.r.items.map((i) => `${itemLabel(i)} ${i.party === mine ? '+' : '−'}${i.points}`).join(', ') || 'keine';
  };
  const count = Math.max(a.s.tricks.length, b.s.tricks.length);
  return {
    points: { before: a.r.scores[me], after: b.r.scores[me] },
    rows: [
      row('Spiel', (x) => kindOf(g, x.s)),
      row('Deine Partei', (x) => {
        const party = x.r.parties[me];
        const mates = SEATS.filter((s) => s !== me && x.r.parties[s] === party).map(name);
        return `${partyLabel(party)} ${mates.length ? `mit ${mates.join(' und ')}` : 'allein'}`;
      }),
      row('Punkte deiner Partei', (x) => String(x.r.eyes[x.r.parties[me]])),
      row('Stiche deiner Partei', (x) => String(x.r.tricks[x.r.parties[me]])),
      row('Deine Stiche', (x) => String(x.s.tricks.filter((t) => t.winner === me).length)),
      row('Ansagen', said),
      row('Wertung', items),
    ],
    turn: turnOf(a.s, b.s, name, me),
    tricks: Array.from({ length: count }, (_, i) => {
      const before = a.s.tricks[i] ?? null;
      const after = b.s.tricks[i] ?? null;
      return { before, after, same: sameTrick(before, after) };
    }),
  };
}

/** Die erste Stelle, an der es anders weiterging. */
function turnOf(a: GameState, b: GameState, name: (seat: number) => string, me: Seat): string | null {
  const was = moves(a.actions, me);
  const now = moves(b.actions, me);
  // Ansagen anderer allein ändern den Weg der Karten nicht; gesucht ist der erste andere Zug.
  const only = (list: GameAction[]) => list.filter((x) => x.type !== 'announce' && x.type !== 'accuse');
  const [x, y] = [only(was), only(now)];
  const i = x.findIndex((m, k) => !y[k] || !sameMove(m, y[k]!));
  const p = x[i];
  const q = y[i];
  if (!p || !q) return null;
  const who = name(q.seat);
  const have = who === 'Du' ? 'hast du' : `hat ${who}`;
  const cards = (ids: string[]) => ids.map((id) => cardLabel(parseCardId(id) as Card)).join(', ') || 'nichts';
  if (p.type === 'play' && q.type === 'play') {
    const trick = Math.floor(x.slice(0, i).filter((m) => m.type === 'play').length / 4) + 1;
    return `Im ${trick}. Stich ${have} ${cards([q.card])} gelegt, damals ${cards([p.card])}.`;
  }
  if (p.type === 'declare' && q.type === 'declare') return `Schon bei der Meldung: Diesmal ${have} „${reservationLabel(q.reservation)}“ gemeldet, damals „${reservationLabel(p.reservation)}“.`;
  if (p.type === 'armut-answer' && q.type === 'armut-answer') return `Diesmal ${have} die Armut ${q.accept ? 'mitgenommen, damals abgelehnt' : 'abgelehnt, damals mitgenommen'}.`;
  if (p.type === 'armut-return' && q.type === 'armut-return') return `Bei der Armut ${have} ${cards(q.cards)} zurückgegeben, damals ${cards(p.cards)}.`;
  return 'Schon vor dem ersten Stich ging es anders weiter.';
}
