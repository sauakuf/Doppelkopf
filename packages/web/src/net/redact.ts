import { type Card, type GameAction, type GameState, type Reservation, type Seat, SEATS, knownParty } from '@doppelkopf/engine';
import type { Table } from '../useTable';
import type { Look } from './protocol';

/** Was ein Mitspieler vom Tisch bekommt: wie `Table`, aber ohne die eigene Sitznummer. */
export type TableView = Omit<Table, 'human'>;

/** Platzhalter für eine verdeckte Karte. Nur die Anzahl zählt. */
const HIDDEN: Card = { suit: 'karo', rank: '9', copy: 1 };
const hide = (cards: readonly Card[]) => cards.map(() => HIDDEN);
/** Ein verdeckter Vorbehalt: wird nur als „Vorbehalt“ angezeigt. */
const HIDDEN_RESERVATION: Reservation = { type: 'schmeissen' };

/**
 * Der Spielstand aus Sicht von `viewer` (Spielsitz, oder null für einen aussetzenden Teilnehmer):
 * fremde Karten, Vorbehalte, Armut-Karten, Parteien und Schweine nur so weit, wie sie am Tisch zu sehen sind.
 * Nach Spielende ist alles offen.
 */
export function redactGame(g: GameState, viewer: Seat | null): GameState {
  if (g.phase === 'finished') return g;
  const mine = (s: Seat) => s === viewer;
  const c = g.contract;
  const armutSeats: Seat[] = c?.type === 'armut' ? [c.poor, ...(c.partner !== null ? [c.partner] : [])] : [];
  const seesArmut = viewer !== null && armutSeats.includes(viewer);
  // Ausgespielte Schweine sind bekannt, die eigenen auch.
  const plays = [...g.tricks.flatMap((t) => t.plays), ...(g.currentTrick?.plays ?? [])];
  const schweine = g.schweine.filter((p) => mine(p.holder) || plays.some((x) => x.seat === p.holder && x.card.suit === p.suit && x.card.rank === p.rank));
  // Vorbehalte: während der Abfrage nur „gesund“ oder „Vorbehalt“; danach bleibt eine Hochzeit bekannt
  // (die Kreuz Damen gelten dann als gezeigt), der Rest nur, soweit ihn der Vertrag verrät.
  const reservation = (s: Seat, r: Reservation | null): Reservation | null => {
    if (!r || mine(s) || r.type === 'gesund') return r;
    if (g.phase !== 'reservations' && r.type === 'hochzeit') return r;
    if (g.phase !== 'reservations' && c && winnerOf(c) === s) return r;
    return HIDDEN_RESERVATION;
  };
  const action = (a: GameAction): GameAction => {
    if (a.type === 'declare') return { ...a, reservation: reservation(a.seat, a.reservation)! };
    if ((a.type === 'armut-give' || a.type === 'armut-return') && !seesArmut) return { ...a, cards: [] };
    return a;
  };
  // Stille Hochzeit: Für die anderen sieht es wie ein Normalspiel aus.
  const contract = c?.type === 'stille-hochzeit' && !mine(c.soloist) ? { type: 'normal' as const } : c;
  return {
    ...g,
    initialHands: g.initialHands.map((h, s) => (mine(s as Seat) ? h : hide(h))),
    hands: g.hands.map((h, s) => (mine(s as Seat) ? h : hide(h))),
    armutCards: g.armutCards && (viewer !== null && c?.type === 'armut' && c.poor === viewer ? g.armutCards : hide(g.armutCards)),
    reservations: g.reservations.map((r, s) => reservation(s as Seat, r)),
    contract,
    schweine,
    ...(g.pendingSchweine ? { pendingSchweine: g.pendingSchweine.filter((p) => mine(p.holder)) } : {}),
    parties: SEATS.map((s) => (viewer === null ? publicParty(g, s) : knownParty(g, viewer, s))),
    actions: g.actions.map(action),
    // Wer wo falsch bedient hat, bleibt geheim, bis es jemand aufdeckt.
    ...(g.revokes ? { revokes: [] } : {}),
  };
}

/** Partei, wie sie ein Zuschauer ohne eigene Karten kennt. */
function publicParty(g: GameState, seat: Seat): GameState['parties'][number] {
  const actual = g.parties[seat] ?? null;
  const c = g.contract;
  if (!c || actual === null) return null;
  if (c.type === 'solo' || c.type === 'armut' || c.type === 'geschmissen') return actual;
  if (c.type === 'hochzeit') return c.clarifiedAtTrick !== null || seat === c.hochzeiter ? actual : null;
  const said = g.announcements.find((a) => a.seat === seat);
  if (said) return said.party;
  const plays = [...g.tricks.flatMap((t) => t.plays), ...(g.currentTrick?.plays ?? [])];
  return plays.some((p) => p.seat === seat && p.card.suit === 'kreuz' && p.card.rank === 'D') ? 're' : null;
}

/** Wer den Vertrag gemeldet hat, soweit er einen Sitz nennt. */
function winnerOf(c: NonNullable<GameState['contract']>): Seat | null {
  if (c.type === 'solo') return c.soloist;
  if (c.type === 'armut') return c.poor;
  if (c.type === 'hochzeit') return c.hochzeiter;
  if (c.type === 'geschmissen') return c.seat;
  return null;
}

/** Tischstand für den Teilnehmer `player` (Index in `session.players`). */
export function viewFor(t: Table, player: number): TableView {
  const seat = t.next.seatPlayers.indexOf(player);
  return { session: t.session, next: t.next, game: redactGame(t.game, seat < 0 ? null : (seat as Seat)), pendingVote: t.pendingVote };
}

/**
 * Tischstand für einen Zuschauer: alle Karten offen, oder genau die Sicht eines Teilnehmers. Setzt der gerade
 * aus, ist nur zu sehen, was am Tisch offen liegt.
 */
export function viewForWatcher(t: Table, look: Look): TableView {
  if (look !== 'all') return viewFor(t, look);
  // Wer falsch bedient hat, verrät der Tisch auch Zuschauern nicht.
  const game = t.game.revokes && t.game.phase !== 'finished' ? { ...t.game, revokes: [] } : t.game;
  return { session: t.session, next: t.next, game, pendingVote: t.pendingVote };
}
