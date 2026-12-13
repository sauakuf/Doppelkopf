import type { SessionState } from './session.js';
import type { Contract, Seat } from './types.js';

/** In welcher Rolle ein Spieler ein Spiel bestritten hat. */
export type StatMode = 'normal' | 'hochzeit' | 'solo-solist' | 'solo-gegner' | 'armut-arm' | 'armut-partner' | 'armut-gegner';

export const STAT_MODES: readonly StatMode[] = ['normal', 'hochzeit', 'solo-solist', 'solo-gegner', 'armut-arm', 'armut-partner', 'armut-gegner'];

export interface ModeStats {
  games: number;
  wins: number;
  points: number;
  /** Spiele mit eigener Ansage (Re/Kontra oder Absage) und wie viele davon verloren gingen. */
  announced: number;
  announcedLost: number;
  /** Spiele mit eigener Absage (keine 90 oder mehr) und wie viele davon verloren gingen. */
  absagen: number;
  absagenLost: number;
  /**
   * Spiele, in denen der Spieler für seine Partei als Erster angesagt hat und mindestens einen Partner hatte.
   * `pulledUp`/`pulledDown`: Punkte, die seine Partner in diesen Spielen gewonnen bzw. verloren haben.
   */
  lead: number;
  leadWon: number;
  pulledUp: number;
  pulledDown: number;
}

export interface PlayerStats {
  name: string;
  modes: Record<StatMode, ModeStats>;
}

export const emptyModeStats = (): ModeStats => ({ games: 0, wins: 0, points: 0, announced: 0, announcedLost: 0, absagen: 0, absagenLost: 0, lead: 0, leadWon: 0, pulledUp: 0, pulledDown: 0 });

const emptyModes = (): Record<StatMode, ModeStats> => Object.fromEntries(STAT_MODES.map((m) => [m, emptyModeStats()])) as Record<StatMode, ModeStats>;

/** Rolle eines Sitzes in einem Spiel; null bei „kein Spiel“. */
export function statMode(c: Contract, seat: Seat): StatMode | null {
  switch (c.type) {
    case 'normal':
      return 'normal';
    case 'hochzeit':
      return 'hochzeit';
    case 'stille-hochzeit':
    case 'solo':
      return c.soloist === seat ? 'solo-solist' : 'solo-gegner';
    case 'armut':
      return c.poor === seat ? 'armut-arm' : c.partner === seat ? 'armut-partner' : 'armut-gegner';
    default:
      return null;
  }
}

/** Statistik je Teilnehmer einer Spielrunde (Reihenfolge wie `session.players`, Sitz 0 heißt „Du“). */
export function sessionStats(session: SessionState, humanName = 'Du', me = 0): PlayerStats[] {
  const out: PlayerStats[] = session.players.map((p, i) => ({ name: i === me ? humanName : p.name, modes: emptyModes() }));
  for (const sg of session.games) {
    const { contract, result, actions } = sg.report;
    const announces = actions.filter((a) => a.type === 'announce');
    for (let s = 0; s < 4; s++) {
      const seat = s as Seat;
      const mode = statMode(contract, seat);
      if (!mode || result.scoring === 'kein-spiel') continue;
      const st = out[sg.seatPlayers[seat]]!.modes[mode];
      const party = result.parties[seat];
      const won = result.winner === party;
      const pts = result.scores[seat];
      st.games++;
      if (won) st.wins++;
      st.points += pts;
      const own = announces.filter((a) => a.seat === seat);
      if (own.length) {
        st.announced++;
        if (!won) st.announcedLost++;
      }
      if (own.some((a) => a.level !== 're-kontra')) {
        st.absagen++;
        if (!won) st.absagenLost++;
      }
      const partners = ([0, 1, 2, 3] as Seat[]).filter((x) => x !== seat && result.parties[x] === party);
      const first = announces.find((a) => result.parties[a.seat] === party);
      if (first?.seat === seat && partners.length > 0) {
        st.lead++;
        if (won) st.leadWon++;
        const partnerPts = partners.reduce<number>((a, x) => a + result.scores[x], 0);
        if (partnerPts > 0) st.pulledUp += partnerPts;
        else st.pulledDown += -partnerPts;
      }
    }
  }
  return out;
}

/** Fasst Statistiken mehrerer Runden zusammen (gleicher Name = gleicher Spieler). */
export function mergeStats(...lists: readonly (readonly PlayerStats[])[]): PlayerStats[] {
  const by = new Map<string, PlayerStats>();
  for (const list of lists) {
    for (const p of list) {
      const cur = by.get(p.name) ?? { name: p.name, modes: emptyModes() };
      for (const m of STAT_MODES) {
        const a = cur.modes[m];
        const b = p.modes[m] ?? emptyModeStats();
        for (const k of Object.keys(a) as (keyof ModeStats)[]) a[k] += b[k] ?? 0;
      }
      by.set(p.name, cur);
    }
  }
  return [...by.values()];
}

/** Summe über ausgewählte Spielarten. */
export function totalOf(p: PlayerStats, modes: readonly StatMode[] = STAT_MODES): ModeStats {
  const t = emptyModeStats();
  for (const m of modes) for (const k of Object.keys(t) as (keyof ModeStats)[]) t[k] += p.modes[m][k];
  return t;
}
