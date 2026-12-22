/**
 * Blatt des Tages: Alle spielen am selben Tag dasselbe Spiel, mit denselben Karten, auf demselben Platz und gegen
 * dieselben Computer. Alles ergibt sich aus dem Datum, es geht also auch ohne Internet. Auch die Computer rechnen
 * mit festem Zufall (`dailySeed`): Wer dieselben Karten legt, bekommt dieselben Antworten.
 * Ohne React und ohne Browser-Speicher (der steht in daily-store.ts), denn der Server rechnet hiermit die Ergebnisse nach.
 */
import { type BotLevel, type GameAction, type GameState, type Party, type Reservation, type Seat, SEATS, applyActions, legalReservations } from '@doppelkopf/engine';
import { SOLO_LABEL } from './labels';
import { PRESETS } from './rules';
import { type Table, newTable } from './table-logic';

/** Stärke der drei Computer: „Könner“ spielt gut und rechnet auch auf dem Handy schnell. */
const DAILY_LEVEL: BotLevel = 'schwer';

/** Kalendertag in Deutschland (JJJJ-MM-TT), damit das Blatt für alle zur selben Zeit wechselt. */
export function dailyDay(now: Date | number = Date.now()): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Der Tag `n` Tage vor `day`. */
export function daysBefore(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/** „22. Dezember“ */
export const dailyDate = (day: string): string => new Date(`${day}T12:00:00Z`).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** Startwert des Zufalls für einen Tag (FNV-1a); `n` zählt übersprungene Blätter mit. */
export function dailySeed(day: string, n = 0): number {
  let h = 0x811c9dc5;
  for (const c of `blatt-des-tages:${day}:${n}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  return h >>> 0;
}

/** Könnte das Spiel mit diesem Blatt ausfallen (Schmeißen oder abgelehnte Armut)? */
function mayFallThrough(g: GameState): boolean {
  const risky = (r: Reservation) => r.type === 'armut' || r.type === 'schmeissen';
  return SEATS.some((seat) => legalReservations({ ...g, turn: seat }, seat).some(risky));
}

/**
 * Der Tisch des Tages: Hausregeln ohne Pflichtsolo und ohne Zurücknehmen, genau ein Spiel. Blätter, mit denen jemand
 * schmeißen könnte oder Armut hat, werden übersprungen, sonst gäbe es an manchen Tagen gar kein Ergebnis.
 */
export function dailyTable(day: string): Table {
  const rules = { ...PRESETS[0]!.rules, pflichtsolo: false, undoAllowed: false };
  for (let n = 0; ; n++) {
    const t = newTable('Du', 1, dailySeed(day, n), { levels: [DAILY_LEVEL, DAILY_LEVEL, DAILY_LEVEL], rules });
    // `replay`: zählt nicht in Archiv, Statistik und Rangliste der normalen Runden.
    if (!mayFallThrough(t.game)) return { ...t, session: { ...t.session, endAfterDeals: 1, replay: true } };
  }
}

/** Ergebnis aus Sicht des Menschen. */
export interface DailyScore {
  points: number;
  /** Augen der eigenen Partei. */
  eyes: number;
  party: Party;
  /** Spielart, z. B. „Normalspiel“ oder „Damensolo (selbst)“. */
  kind: string;
}

function kindOf(g: GameState, human: Seat): string {
  const c = g.contract!;
  if (c.type === 'solo') return `${SOLO_LABEL[c.kind]} (${c.soloist === human ? 'selbst' : 'Gegner'})`;
  if (c.type === 'hochzeit') return 'Hochzeit';
  if (c.type === 'stille-hochzeit') return 'Stille Hochzeit';
  return 'Normalspiel';
}

export function dailyScore(t: Pick<Table, 'game' | 'human'>): DailyScore | null {
  const r = t.game.result;
  if (t.game.phase !== 'finished' || !r || r.scoring === 'kein-spiel') return null;
  const party = r.parties[t.human]!;
  return { points: r.scores[t.human]!, eyes: r.eyes[party], party, kind: kindOf(t.game, t.human) };
}

/** Spielt die Züge am Tisch des Tages nach und rechnet ab. Wirft, wenn ein Zug nicht erlaubt oder das Spiel nicht zu Ende ist. */
export function replayDaily(day: string, actions: GameAction[]): DailyScore {
  const t = dailyTable(day);
  const score = dailyScore({ ...t, game: applyActions(t.game, actions) });
  if (!score) throw new Error('Das Spiel ist nicht zu Ende gespielt');
  return score;
}

/** Tagesliste: je Zeile ein Konto mit seinem Ergebnis (`S`), die besten zuerst. */
export interface RankedBoard<S> {
  day: string;
  players: (S & { id: string; name: string })[];
}

export type DailyBoard = RankedBoard<DailyScore>;

/** Platz je Zeile einer nach Punkten sortierten Liste; gleiche Punkte teilen sich den Platz. */
export const dailyRanks = (rows: readonly { points: number }[]): number[] => rows.map((r) => rows.findIndex((x) => x.points === r.points) + 1);
