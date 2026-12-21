/**
 * Skat-Statistik und Rangliste auf diesem Gerät. Nach jeder beendeten Liste (lokal oder online) kommt ein
 * kurzer Eintrag ins Archiv; daraus rechnet die Statistik. Die Rangliste nutzt dieselbe Formel wie Doppelkopf
 * (`@doppelkopf/core`), wird aber getrennt geführt. Die Spielberichte der letzten Listen bleiben für die
 * Wiederholung erhalten.
 */
import { type RatingEntry, type Ratings, applyRating, rateTable } from '@doppelkopf/engine';
import { type Declaration, type GameReport, type SessionState, type SkatBotLevel, unbookedPart } from '@doppelkopf/skat-engine';

const ARCHIVE_KEY = 'skat.archive.v1';
const RATING_KEY = 'skat.rating.v1';
const ARCHIVE_MAX = 300;
/** So viele Listen behalten ihre vollständigen Spielberichte (für die Wiederholung). */
const REPORTS_MAX = 20;
const HISTORY_MAX = 2000;

/** Eigener Schlüssel: Auf diesem Gerät bist du immer „Du“. */
export const ME = 'Du';

/** Ein Spiel der Liste, knapp. */
export interface ArchivedGame {
  type: 'spiel' | 'ramsch' | 'eingepasst';
  /** Spielart (Farbe, grand, null) oder null bei Ramsch/Eingepasst. */
  kind: Declaration['kind'] | null;
  /** Alleinspieler als Index in `keys` (null bei Ramsch/Eingepasst). */
  soloist: number | null;
  won: boolean;
  hand: boolean;
  ouvert: boolean;
  /** Punkte je Tischspieler (Index in `keys`, Sitzende 0). */
  scores: number[];
  /** Kontra/Re gesagt. */
  kontra: boolean;
  /** Spieler an den drei Sitzen (Index in `keys`). */
  seats: number[];
}

/** Eine beendete Liste. */
export interface ArchivedList {
  t: string;
  /** Schlüssel je Tischspieler: „Du“, Namen der Mitspieler, Computer nach Stärke. */
  keys: string[];
  computer: boolean[];
  totals: number[];
  online: boolean;
  games: ArchivedGame[];
  /** Vollständige Spielberichte (nur bei den jüngsten Listen). */
  reports?: GameReport[];
}

export interface RatingPoint {
  t: string;
  r: number;
}

export interface SkatRatingBook {
  ratings: Ratings;
  history: Record<string, RatingPoint[]>;
}

function read<T>(k: string): T | null {
  try {
    const raw = localStorage.getItem(k);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(k: string, v: unknown) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    // Speicher voll: dann eben nicht.
  }
}

/**
 * Schlüssel der Tischspieler: `me` ist der eigene Platz (lokal 0, online der eigene Teilnehmer), Computer
 * nach Stärke (`levels[i - 1]` wie am Tisch), alle anderen nach Namen.
 */
export function skatKeys(s: SessionState, me: number, levels: readonly SkatBotLevel[]): string[] {
  return s.players.map((p, i) => (i === me ? ME : p.computer ? `Computer (${levels[i - 1] ?? 'mittel'})` : p.name));
}

/** Kurzer Archiveintrag aus einer beendeten Liste. */
export function archiveEntry(s: SessionState, keys: readonly string[], online: boolean, now = new Date()): ArchivedList {
  return {
    t: now.toISOString(),
    keys: [...keys],
    computer: s.players.map((p) => p.computer),
    totals: [...s.totals],
    online,
    games: s.games.map((g) => {
      const r = g.report.result;
      const scores = s.players.map(() => 0);
      g.seatPlayers.forEach((p, seat) => (scores[p] = r.scores[seat] ?? 0));
      return {
        type: r.type,
        kind: r.declaration?.kind ?? null,
        soloist: r.soloist !== null ? g.seatPlayers[r.soloist]! : null,
        won: r.won,
        hand: !!r.declaration?.hand,
        ouvert: !!r.declaration?.ouvert,
        scores,
        kontra: r.kontraFactor > 1,
        seats: [...g.seatPlayers],
      };
    }),
    reports: s.games.map((g) => g.report),
  };
}

export function loadSkatArchive(): ArchivedList[] {
  const raw = read<unknown>(ARCHIVE_KEY);
  return Array.isArray(raw) ? (raw as ArchivedList[]).filter((l) => l && Array.isArray(l.keys) && Array.isArray(l.games)) : [];
}

export function loadSkatRatings(): SkatRatingBook {
  const raw = read<Partial<SkatRatingBook>>(RATING_KEY);
  return { ratings: raw?.ratings && typeof raw.ratings === 'object' ? raw.ratings : {}, history: raw?.history && typeof raw.history === 'object' ? raw.history : {} };
}

/** Rechnet eine beendete Liste in die Rangliste ein (reine Funktion). Eingepasste Spiele zählen nicht als Spiel. */
export function addListToBook(book: SkatRatingBook, list: ArchivedList): { book: SkatRatingBook; entries: RatingEntry[] } {
  const deals = list.games.filter((g) => g.type !== 'eingepasst').length;
  const entries = rateTable(book.ratings, list.keys, list.totals, deals);
  const history = { ...book.history };
  for (const e of entries) history[e.key] = [...(history[e.key] ?? []), { t: list.t, r: e.after }].slice(-HISTORY_MAX);
  return { book: { ratings: applyRating(book.ratings, entries), history }, entries };
}

/**
 * Beendete Liste speichern: Archiv (die ältesten Berichte fallen weg) und Rangliste. `id` verhindert, dass
 * dieselbe Liste zweimal zählt (z. B. nach dem Neuladen der Seite). Nach „Doch weiterspielen“ kommen nur
 * die neuen Spiele dazu, als eigene Liste.
 */
export function recordSkatList(s: SessionState, me: number, levels: readonly SkatBotLevel[], online: boolean, id: string, now = new Date()): void {
  if (!s.finished) return;
  const done = read<string[]>('skat.recorded.v1') ?? [];
  if (done.includes(id)) return;
  write('skat.recorded.v1', [id, ...done].slice(0, 50));
  const entry = archiveEntry(unbookedPart(s), skatKeys(s, me, levels), online, now);
  const archive = [entry, ...loadSkatArchive()].slice(0, ARCHIVE_MAX).map((l, i) => (i < REPORTS_MAX ? l : { ...l, reports: undefined }));
  write(ARCHIVE_KEY, archive);
  write(RATING_KEY, addListToBook(loadSkatRatings(), entry).book);
}

/** Kennzeichen einer Liste: Zeitpunkt des ersten Spiels und Namen (reicht, um Doppelzählungen zu vermeiden). */
export const listId = (s: SessionState) => `${s.players.map((p) => p.name).join('|')}#${s.games.length}#${JSON.stringify(s.games[0]?.report.initialSkat ?? '')}`;

// ---------------------------------------------------------------------------
// Auswertung
// ---------------------------------------------------------------------------

export interface SkatPlayerStats {
  key: string;
  lists: number;
  /** Listen als Erster (bei Gleichstand alle Ersten). */
  listWins: number;
  games: number;
  solo: number;
  soloWon: number;
  /** Alleinspiele je Spielart: gespielt und gewonnen. */
  byKind: Record<'farbe' | 'grand' | 'null', { n: number; won: number }>;
  hand: number;
  ramsch: number;
  /** Ramsch verloren (am meisten Augen). */
  ramschLost: number;
  points: number;
}

const kindGroup = (k: Declaration['kind'] | null): 'farbe' | 'grand' | 'null' => (k === 'grand' ? 'grand' : k === 'null' ? 'null' : 'farbe');

export function skatStats(archive: readonly ArchivedList[]): SkatPlayerStats[] {
  const m = new Map<string, SkatPlayerStats>();
  const get = (key: string) => {
    let s = m.get(key);
    if (!s) {
      s = { key, lists: 0, listWins: 0, games: 0, solo: 0, soloWon: 0, byKind: { farbe: { n: 0, won: 0 }, grand: { n: 0, won: 0 }, null: { n: 0, won: 0 } }, hand: 0, ramsch: 0, ramschLost: 0, points: 0 };
      m.set(key, s);
    }
    return s;
  };
  for (const l of archive) {
    const best = Math.max(...l.totals);
    l.keys.forEach((k, i) => {
      const s = get(k);
      s.lists++;
      if (l.totals[i] === best) s.listWins++;
      s.points += l.totals[i] ?? 0;
    });
    for (const g of l.games) {
      if (g.type === 'eingepasst') continue;
      for (const p of g.seats) get(l.keys[p]!).games++;
      if (g.type === 'ramsch') {
        for (const p of g.seats) {
          const s = get(l.keys[p]!);
          s.ramsch++;
          if ((g.scores[p] ?? 0) < 0) s.ramschLost++;
        }
        continue;
      }
      if (g.soloist === null) continue;
      const s = get(l.keys[g.soloist]!);
      s.solo++;
      if (g.won) s.soloWon++;
      if (g.hand) s.hand++;
      const b = s.byKind[kindGroup(g.kind)];
      b.n++;
      if (g.won) b.won++;
    }
  }
  // Du zuerst, dann Menschen nach Listen, dann Computer.
  return [...m.values()].sort((a, b) => Number(b.key === ME) - Number(a.key === ME) || Number(a.key.startsWith('Computer')) - Number(b.key.startsWith('Computer')) || b.lists - a.lists);
}

