/**
 * Turnier: mehrere Runden an einem oder mehreren Tischen, mit Setzliste und Gesamtwertung. Reine Rechnung ohne Netz
 * und Oberfläche: Auslosung der Tische und Tabelle. Gespeichert und geführt wird das Turnier auf dem Server
 * (server/turnier.ts), jeder Tisch ist ein Server-Tisch (net/turnier-table.ts).
 */
import { roundPoints } from '@doppelkopf/engine';
import type { TableGame, TableSetup } from './net/protocol';

/** Spiele, die sich für ein Turnier eignen: feste Tischgröße, Punkte je Spiel, freie Plätze übernehmen Computer. */
export type TurnierGame = Extract<TableGame, 'doppelkopf' | 'skat' | 'schafkopf'>;
/** Spieler je Tisch. */
export const TABLE_SIZE: Record<TurnierGame, number> = { doppelkopf: 4, skat: 3, schafkopf: 4 };
export const TURNIER_GAMES = Object.keys(TABLE_SIZE) as TurnierGame[];
export const turnierGame = (x: unknown): TurnierGame | null => (TURNIER_GAMES.includes(x as TurnierGame) ? (x as TurnierGame) : null);

/** Wie ab der zweiten Runde gesetzt wird: möglichst neue Gegner, nach Zwischenstand, oder neue Gegner mit Finalrunde nach Stand. */
export type TurnierMode = 'neu' | 'stand' | 'finale';
export const TURNIER_MODES: Record<TurnierMode, { name: string; text: string }> = {
  finale: { name: 'Neue Gegner, dann Finale', text: 'Jede Runde möglichst neue Gegner. In der letzten Runde sitzen die Besten zusammen an Tisch 1.' },
  neu: { name: 'Immer neue Gegner', text: 'Jede Runde trifft jeder auf möglichst viele, mit denen er noch nicht am Tisch saß.' },
  stand: { name: 'Nach Zwischenstand', text: 'Ab der zweiten Runde sitzen die Besten zusammen an Tisch 1, die nächsten an Tisch 2 und so weiter.' },
};

export const TURNIER_ROUNDS = { min: 1, max: 10 };
export const TURNIER_PLAYERS = { min: 2, max: 64 };
/** So lange wartet ein Tisch ab Rundenbeginn auf alle; danach darf er ohne die Fehlenden anfangen. */
export const TURNIER_WAIT_MS = 3 * 60_000;

export interface TurnierPlayer {
  /** Konto (nach dessen Löschung `weg:…`). */
  id: string;
  name: string;
  /** Ausgestiegen: wird nicht mehr gesetzt, die Punkte bleiben stehen. */
  out?: boolean;
}

export interface TurnierTable {
  /** Tischcode, unter dem der Server-Tisch läuft. */
  code: string;
  players: string[];
  done: boolean;
  /** Punkte je Spieler, sobald der Tisch fertig ist. */
  points?: Record<string, number>;
  /** Nicht angetreten: Ein Computer hat gespielt. */
  absent?: string[];
  /** Von der Turnierleitung ohne Ergebnis beendet. */
  skipped?: boolean;
}

export interface Turnier {
  /** Zugleich der Code zum Beitreten. */
  id: string;
  name: string;
  /** Turnierleitung: wer es angelegt hat. */
  owner: string;
  game: TurnierGame;
  setup: TableSetup;
  rounds: number;
  mode: TurnierMode;
  state: 'offen' | 'laeuft' | 'ende';
  /** In der Reihenfolge der Setzliste. */
  players: TurnierPlayer[];
  /** Gespielte Runden, die letzte läuft vielleicht noch. */
  played: { since: number; tables: TurnierTable[] }[];
  created: number;
  ended?: number;
}

/** Turnier in der eigenen Übersicht. */
export interface TurnierEntry {
  id: string;
  name: string;
  game: TurnierGame;
  state: Turnier['state'];
  round: number;
  rounds: number;
  players: number;
  /** Am eigenen Tisch der laufenden Runde wird noch gespielt. */
  waiting: boolean;
}

export interface TurnierRow {
  id: string;
  name: string;
  out: boolean;
  /** Platz; bei völligem Gleichstand derselbe. */
  place: number;
  points: number;
  /** Punkte je Runde; null: nicht gespielt oder noch offen. */
  rounds: (number | null)[];
  /** Runden, in denen er am Tisch der Beste war. */
  wins: number;
}

/** Spiele je Runde am Tisch. */
export const dealsPerRound = (t: Pick<Turnier, 'game' | 'setup'>): number => t.setup.rounds * TABLE_SIZE[t.game];

/** Gesamtwertung: Punkte, dann gewonnene Tische, dann die beste einzelne Runde. */
export function standings(t: Pick<Turnier, 'players' | 'played'>): TurnierRow[] {
  const rows = t.players.map((p) => {
    const rounds: (number | null)[] = [];
    let wins = 0;
    for (const r of t.played) {
      const table = r.tables.find((x) => x.players.includes(p.id));
      const mine = table?.done ? (table.points?.[p.id] ?? 0) : null;
      rounds.push(mine);
      if (mine !== null && !table!.skipped && !table!.absent?.includes(p.id) && mine === Math.max(...Object.values(table!.points ?? {}))) wins++;
    }
    const got = rounds.filter((x) => x !== null);
    return { id: p.id, name: p.name, out: !!p.out, place: 0, points: roundPoints(got.reduce((a, b) => a + b, 0)), rounds, wins, best: Math.max(-Infinity, ...got) };
  });
  const order = (a: (typeof rows)[number], b: (typeof rows)[number]) => b.points - a.points || b.wins - a.wins || (a.best === b.best ? 0 : b.best - a.best);
  rows.sort(order); // stabil: sonst entscheidet die Setzliste über die Reihenfolge, nicht über den Platz
  return rows.map(({ best: _, ...row }, i) => {
    row.place = i > 0 && order(rows[i - 1]!, rows[i]!) === 0 ? rows[i - 1]!.place : i + 1;
    rows[i]!.place = row.place;
    return row;
  });
}

/** Menschen je Tisch: so wenige Tische wie möglich, die Computer gleichmäßig verteilt, volle Tische zuerst. */
export function tableSizes(players: number, size: number): number[] {
  const n = Math.ceil(players / size);
  return Array.from({ length: n }, (_, i) => Math.floor(players / n) + (i < players % n ? 1 : 0));
}

/** Tische nach einer Reihenfolge füllen: die Ersten zusammen an Tisch 1, die Nächsten an Tisch 2. */
function byRank(ids: readonly string[], sizes: readonly number[]): string[][] {
  let from = 0;
  return sizes.map((n) => ids.slice(from, (from += n)));
}

/** Setzliste in Schlangenlinie: Die Stärksten sitzen an verschiedenen Tischen, und kein Tisch ist im Ganzen stärker. */
export function bySeeds(ids: readonly string[], sizes: readonly number[]): string[][] {
  const tables: string[][] = sizes.map(() => []);
  const line = sizes.map((_, i) => i);
  let left = [...ids];
  while (left.length) {
    // Volle Tische fallen heraus; so bleibt es bei den vorgesehenen Größen.
    const open = line.filter((i) => tables[i]!.length < sizes[i]!);
    if (tables[0]!.length % 2) open.reverse();
    open.forEach((i, k) => left[k] !== undefined && tables[i]!.push(left[k]!));
    left = left.slice(open.length);
  }
  return tables;
}

const TRIES = 20;

/**
 * Möglichst neue Gegner: Wer schon oft zusammensaß, soll getrennt werden, und niemand soll immer wieder an einem Tisch
 * mit Computern sitzen. Verbessert zufällige Verteilungen durch Tauschen, bis kein Tausch mehr hilft.
 */
function newOpponents(ids: readonly string[], sizes: readonly number[], size: number, played: Turnier['played'], random: () => number): string[][] {
  const at = new Map(ids.map((id, i) => [id, i]));
  const met = ids.map(() => ids.map(() => 0));
  const short = ids.map(() => 0);
  for (const { tables } of played)
    for (const t of tables) {
      const here = t.players.flatMap((p) => at.get(p) ?? []);
      for (const a of here) {
        if (t.players.length < size) short[a]!++;
        for (const b of here) if (a !== b) met[a]![b]!++;
      }
    }
  // Jedes weitere Wiedersehen wiegt schwerer als das vorige.
  const cost = (table: readonly number[]) => {
    let c = 0;
    table.forEach((a, i) => {
      if (table.length < size) c += short[a]! * (short[a]! + 1);
      for (let j = i + 1; j < table.length; j++) c += met[a]![table[j]!]! ** 2 * 2 + met[a]![table[j]!]!;
    });
    return c;
  };
  let best: number[][] = [];
  let bestCost = Infinity;
  for (let n = 0; n < TRIES && bestCost > 0; n++) {
    const tables = byRank(shuffle(ids, random), sizes).map((t) => t.map((id) => at.get(id)!));
    const costs = tables.map(cost);
    for (let better = true; better; ) {
      better = false;
      for (let a = 0; a < tables.length; a++)
        for (let b = a + 1; b < tables.length; b++)
          for (let i = 0; i < tables[a]!.length; i++)
            for (let j = 0; j < tables[b]!.length; j++) {
              const swap = () => ([tables[a]![i], tables[b]![j]] = [tables[b]![j]!, tables[a]![i]!]);
              swap();
              const [ca, cb] = [cost(tables[a]!), cost(tables[b]!)];
              if (ca + cb < costs[a]! + costs[b]!) {
                costs[a] = ca;
                costs[b] = cb;
                better = true;
              } else swap();
            }
    }
    const sum = costs.reduce((x, y) => x + y, 0);
    if (sum < bestCost) {
      bestCost = sum;
      best = tables;
    }
  }
  return best.map((t) => t.map((i) => ids[i]!));
}

export function shuffle<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Wer in der nächsten Runde an welchem Tisch sitzt. */
export function drawRound(t: Pick<Turnier, 'players' | 'played' | 'game' | 'rounds' | 'mode'>, random: () => number = Math.random): string[][] {
  const size = TABLE_SIZE[t.game];
  const ids = t.players.filter((p) => !p.out).map((p) => p.id);
  const sizes = tableSizes(ids.length, size);
  if (!t.played.length) return bySeeds(ids, sizes);
  const last = t.played.length === t.rounds - 1;
  if (t.mode === 'stand' || (t.mode === 'finale' && last)) return byRank(standings(t).filter((r) => !r.out).map((r) => r.id), sizes);
  return newOpponents(ids, sizes, size, t.played, random);
}

/** Der eigene Tisch der laufenden Runde. */
export function myTable(t: Turnier, me: string): { table: TurnierTable; no: number } | null {
  const tables = t.state === 'laeuft' ? (t.played.at(-1)?.tables ?? []) : [];
  const i = tables.findIndex((x) => x.players.includes(me));
  return i < 0 ? null : { table: tables[i]!, no: i + 1 };
}
