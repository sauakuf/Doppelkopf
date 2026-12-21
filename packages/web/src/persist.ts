import { BOT_LEVELS, type GameAction, type NextGame, type PlayerStats, type Ratings, type Seat, type StatMode, STAT_MODES, type SessionState, applyActions, cardId, createGame, mergeStats, parseCardId, migrateComputerKeys, rateSession, ratingKey, sessionStats, unbookedPart } from '@doppelkopf/engine';
import type { Table } from './useTable';
import { legacyLabel } from './legacy-report';

/**
 * Gespeicherter Spielstand. Das laufende Spiel steht als Ausgangsblatt plus Liste aller
 * Aktionen (Vorbehalte, Armut, Ansagen, Karten) darin und wird beim Laden mit der
 * Spiellogik nachgespielt; die Spielrunde enthält die Berichte aller beendeten Spiele.
 */
export interface SavedTable {
  version: 1;
  savedAt: string;
  session: SessionState;
  next: NextGame;
  human: Seat;
  initialHands: string[][];
  actions: GameAction[];
  pendingVote: boolean;
  /** Vorgemerkte Spielstärken für das nächste Geben. */
  pendingLevels?: Table['pendingLevels'];
}

/** Kurzfassung einer beendeten Spielrunde für die Liste früherer Runden. */
export interface ArchivedRound {
  endedAt: string;
  games: number;
  endedEarly: boolean;
  players: { name: string; total: number }[];
  /** Deine Spiele dieser Runde in Kurzform (fehlt bei älteren Einträgen). */
  me?: GameDigest[];
  /** Punkte je Spiel und Teilnehmer (Index wie in `players`, ohne Pflichtsolo-Strafen; fehlt bei älteren Einträgen). */
  scores?: number[][];
  /** Spielart je Spiel im Legacy-Format ('' = Gabe ohne Spiel), wie `scores` (fehlt bei älteren Einträgen). */
  kinds?: string[];
  /** Aus einem Legacy-Spielbericht eingelesen (nur Punkte, keine Karten). */
  imported?: boolean;
  /** Eingelesen: dein Name im Bericht (in `players` heißt du „Du“) und ob es eine Internet-Runde war. */
  myName?: string;
  online?: boolean;
}

/** Ein Spiel aus deiner Sicht: Spielart, Sieg, Punkte, ob du angesagt hast und ob die Ansage aufging. */
export interface GameDigest {
  mode: StatMode | null;
  won: boolean;
  points: number;
  announced: boolean;
}

/** Deine Spiele einer Runde (Spieler 0) in Kurzform. */
function gameDigests(s: SessionState): GameDigest[] {
  return s.games.map((g) => {
    const mine = sessionStats({ ...s, games: [g] })[0]!;
    const mode = STAT_MODES.find((m) => mine.modes[m].games > 0) ?? null;
    const st = mode ? mine.modes[mode] : null;
    return { mode, won: !!st?.wins, points: st?.points ?? 0, announced: !!st?.announced };
  });
}

const TABLE_KEY = 'doppelkopf.table.v1';
const ARCHIVE_KEY = 'doppelkopf.rounds.v1';
const ARCHIVE_MAX = 100;
const STATS_KEY = 'doppelkopf.stats.v1';
// v2: je ganzer Spielrunde gewertet (v1 zählte jede Gabe und wird nicht weitergeführt).
const RATING_KEY = 'doppelkopf.rating.v2';
const RATING_HISTORY_MAX = 2000;

/** Ein Punkt im Rangverlauf: Zeit (ISO) und Rangwert nach einem ganzen Spiel (beendete Spielrunde). */
export interface RatingPoint {
  t: string;
  r: number;
}

/** Rangliste auf diesem Gerät: aktuelle Werte und Verlauf je Spieler („Du“ und die Computer nach Stärke). */
export interface RatingBook {
  ratings: Ratings;
  history: Record<string, RatingPoint[]>;
}

/** Schlüssel eines Teilnehmers einer lokalen Runde (Teilnehmer 0 bist du). */
const localRatingKey = (s: SessionState, i: number) => (i === 0 ? 'Du' : ratingKey(s.players[i]!));

/** Rechnet eine beendete Spielrunde (ein ganzes Spiel) in die Rangliste ein (reine Funktion, für Tests). */
export function addRoundToBook(book: RatingBook, s: SessionState, now = new Date()): RatingBook {
  const { ratings, entries } = rateSession(book.ratings, s, (i) => localRatingKey(s, i));
  const history = { ...book.history };
  const t = now.toISOString();
  for (const e of entries) history[e.key] = [...(history[e.key] ?? []), { t, r: e.after }].slice(-RATING_HISTORY_MAX);
  return { ratings, history };
}

export function serializeTable(t: Table, now = new Date()): SavedTable {
  return {
    version: 1,
    savedAt: now.toISOString(),
    session: t.session,
    next: t.next,
    human: t.human,
    initialHands: t.game.initialHands.map((h) => h.map(cardId)),
    actions: t.game.actions,
    pendingVote: !!t.pendingVote,
    ...(t.pendingLevels ? { pendingLevels: t.pendingLevels } : {}),
  };
}

/** Baut den Tisch aus einem Spielstand wieder auf. Wirft, wenn der Stand nicht passt. */
export function restoreTable(saved: SavedTable): Table {
  if (saved?.version !== 1) throw new Error('Unbekannte Version des Spielstands');
  const start = createGame(saved.next.config, saved.initialHands.map((h) => h.map(parseCardId)));
  const game = applyActions(start, saved.actions);
  const pendingLevels = saved.pendingLevels && typeof saved.pendingLevels === 'object' ? Object.fromEntries(Object.entries(saved.pendingLevels).filter(([, l]) => (BOT_LEVELS as readonly string[]).includes(l as string))) : {};
  return { session: saved.session, next: saved.next, human: saved.human, game, pendingVote: saved.pendingVote, ...(Object.keys(pendingLevels).length ? { pendingLevels } : {}) };
}

/** Kurzfassung einer Runde für das Archiv. */
export function archiveEntry(s: SessionState, now = new Date()): ArchivedRound {
  return {
    endedAt: now.toISOString(),
    games: s.games.length,
    endedEarly: !!s.endedEarly,
    players: s.players.map((p, i) => ({ name: i === 0 ? 'Du' : p.name, total: s.totals[i]! })),
    me: gameDigests(s),
    scores: s.games.map((g) => {
      const row = s.players.map(() => 0);
      g.seatPlayers.forEach((p, seat) => (row[p]! += g.report.result.scores[seat]!));
      return row;
    }),
    kinds: s.games.map((g) => legacyLabel(g.report.contract)),
  };
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Speicher voll oder nicht verfügbar: ohne Speichern weiterspielen.
  }
}

/** Gespeicherten Tisch laden; null, wenn keiner da ist oder er sich nicht nachspielen lässt. */
export function loadTable(): Table | null {
  const saved = read<SavedTable>(TABLE_KEY);
  if (!saved) return null;
  try {
    return restoreTable(saved);
  } catch {
    return null;
  }
}

export const saveTable = (t: Table) => write(TABLE_KEY, serializeTable(t));

export const loadArchive = (): ArchivedRound[] => read<ArchivedRound[]>(ARCHIVE_KEY) ?? [];

/** Statistik aller abgeschlossenen Runden (je Spielername zusammengefasst). */
export function loadStats(): PlayerStats[] {
  const raw = read<unknown>(STATS_KEY);
  return Array.isArray(raw) ? (raw as PlayerStats[]).filter((p) => p && typeof p.name === 'string' && p.modes && typeof p.modes === 'object') : [];
}

export function loadRatings(): RatingBook {
  const raw = read<Partial<RatingBook>>(RATING_KEY);
  return {
    ratings: raw?.ratings && typeof raw.ratings === 'object' ? migrateComputerKeys(raw.ratings) : {},
    history: raw?.history && typeof raw.history === 'object' ? migrateComputerKeys(raw.history) : {},
  };
}

/** Beendete Runde speichern. Nach „Doch weiterspielen“ kommen nur die neuen Spiele dazu, als eigene Runde. */
export function archiveRound(session: SessionState): void {
  const s = unbookedPart(session);
  if (!s.games.length) return;
  write(ARCHIVE_KEY, [archiveEntry(s), ...loadArchive()].slice(0, ARCHIVE_MAX));
  write(STATS_KEY, mergeStats(loadStats(), sessionStats(s)));
  write(RATING_KEY, addRoundToBook(loadRatings(), s));
}

/**
 * Eingelesene Runde ins Archiv legen (nach Rundenende einsortiert). Gibt false zurück, wenn
 * dieselbe Runde (gleicher Zeitpunkt, gleiche Namen und Stände) schon darin steht.
 */
export function importArchived(entry: ArchivedRound): boolean {
  const all = loadArchive();
  const same = (a: ArchivedRound) => a.endedAt === entry.endedAt && JSON.stringify(a.players) === JSON.stringify(entry.players);
  if (all.some(same)) return false;
  const next = [...all, entry].sort((a, b) => b.endedAt.localeCompare(a.endedAt)).slice(0, ARCHIVE_MAX);
  write(ARCHIVE_KEY, next);
  return true;
}
