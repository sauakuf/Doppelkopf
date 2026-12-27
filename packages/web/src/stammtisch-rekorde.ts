/**
 * Ewige Bestenliste eines Stammtischs: Rekorde über alle dort gespielten Partien, je Spiel und über alle Spiele zusammen.
 * Reine Funktionen; der Server (server/stammtisch.ts) rechnet damit bei jeder Anfrage neu, gespeichert werden nur die Partien.
 */
import type { TableGame } from './net/protocol';
import { hasPoints } from './net/stammtisch';

/** Eine Partie mit allem, was für Rekorde zählt. */
export interface RekordRound {
  t: string;
  game: TableGame;
  players: { id: string; name: string; guest: boolean; computer: boolean; points: number; won: boolean; soli: number; soliWon: number; best: number | null }[];
  duos: { a: string; b: string; games: number; wins: number }[];
  /** Soli, einzelne Spiele und Duos sind bekannt (bei älteren Partien nicht). */
  detailed: boolean;
}

export type RekordKind = 'sieg' | 'serie' | 'siege' | 'quote' | 'soli' | 'spiel' | 'duo' | 'partien';

export interface RekordPlace {
  /** Ab 1; bei Gleichstand gleich. */
  rank: number;
  who: { id: string; name: string; guest: boolean }[];
  /** Der Rekord; bei `quote` und `duo` der Anteil der Siege (0 bis 1). */
  value: number;
  /** Siege bei `siege`, `quote` und `duo`, gewonnene Soli bei `soli`, eigene Punkte bei `sieg`. */
  won?: number;
  /** Woraus: Partien bei `siege` und `quote`, gemeinsame Spiele bei `duo`. */
  of?: number;
  /** Wann aufgestellt; bei `serie` der letzte Sieg, `from` der erste. */
  t?: string;
  from?: string;
  /** Die Serie läuft noch. */
  running?: boolean;
}

export interface Rekord {
  kind: RekordKind;
  /** Die ersten Plätze (`placesFor`); leer: noch nicht vergeben. */
  places: RekordPlace[];
}

export interface GameRekorde {
  game: TableGame | 'alle';
  rounds: number;
  rekorde: Rekord[];
  /** Nur gesetzt, wenn ältere Partien ohne Soli, Duos und einzelne Spiele dabei sind: ab wann mitgezählt wird (null: ab der nächsten). */
  detailsFrom?: string | null;
}

/** So viele Partien braucht es für die Siegquote. */
export const QUOTE_MIN = 10;
/** So viele gemeinsame Spiele braucht ein Duo; beim Dog zählt jede Partie nur einmal. */
export const duoMin = (game: GameRekorde['game']): number => (game === 'dog' ? 3 : 10);

const SOLO_GAMES: readonly TableGame[] = ['doppelkopf', 'skat', 'schafkopf'];
const DUO_GAMES: readonly TableGame[] = ['doppelkopf', 'schafkopf', 'dog'];
/** So viele Plätze zeigt jeder Rekord; bei vier Mitgliedern alle vier. */
export const placesFor = (members: number): number => (members === 4 ? 4 : 3);
/** So viele Einträge höchstens, auch wenn sich viele einen Platz teilen. */
const SHOWN = 5;

type Entry = Omit<RekordPlace, 'rank'>;

/** Die Besten zuerst. `tie` entscheidet bei gleichem Wert; ist auch das gleich, teilt man sich den Platz. */
function best(shown: number, entries: readonly Entry[], tie: (e: Entry) => number = () => 0): RekordPlace[] {
  const sorted = [...entries].sort((a, b) => b.value - a.value || tie(b) - tie(a) || (a.t ?? '').localeCompare(b.t ?? ''));
  const out: RekordPlace[] = [];
  sorted.forEach((e, i) => {
    const prev = out.at(-1);
    out.push({ ...e, rank: prev && prev.value === e.value && tie(prev) === tie(e) ? prev.rank : i + 1 });
  });
  return out.filter((p) => p.rank <= shown).slice(0, SHOWN);
}

interface Person {
  who: RekordPlace['who'][number];
  rounds: number;
  wins: number;
  run: number;
  runFrom: string;
  serie: Entry | null;
  sieg: Entry | null;
  spiel: Entry | null;
  soli: number;
  soliWon: number;
}

function rekordeOf(game: GameRekorde['game'], rounds: readonly RekordRound[], shown: number): GameRekorde {
  const people = new Map<string, Person>();
  const duos = new Map<string, { ids: [string, string]; games: number; wins: number }>();
  for (const r of rounds) {
    for (const p of r.players) {
      if (p.computer) continue;
      let x = people.get(p.id);
      if (!x) people.set(p.id, (x = { who: { id: p.id, name: p.name, guest: p.guest }, rounds: 0, wins: 0, run: 0, runFrom: '', serie: null, sieg: null, spiel: null, soli: 0, soliWon: 0 }));
      const who = [x.who];
      x.rounds++;
      x.soli += p.soli;
      x.soliWon += p.soliWon;
      if (p.best !== null && p.best > (x.spiel?.value ?? 0)) x.spiel = { who, value: p.best, t: r.t };
      if (!p.won) {
        x.run = 0;
        if (x.serie) x.serie.running = false;
        continue;
      }
      x.wins++;
      if (++x.run === 1) x.runFrom = r.t;
      if (x.run > (x.serie?.value ?? 1)) x.serie = { who, value: x.run, from: x.runFrom, t: r.t, running: true };
      const lead = p.points - Math.max(...r.players.filter((o) => o !== p).map((o) => o.points));
      if (Number.isFinite(lead) && lead > (x.sieg?.value ?? 0)) x.sieg = { who, value: lead, won: p.points, t: r.t };
    }
    for (const d of r.duos) {
      const ids = [d.a, d.b].sort() as [string, string];
      const x = duos.get(ids.join(' ')) ?? { ids, games: 0, wins: 0 };
      x.games += d.games;
      x.wins += d.wins;
      duos.set(ids.join(' '), x);
    }
  }
  const all = [...people.values()];
  const pick = (f: (p: Person) => Entry | null) => all.flatMap((p) => f(p) ?? []);
  const rekorde: Rekord[] = [];
  const add = (kind: RekordKind, places: RekordPlace[]) => void rekorde.push({ kind, places });
  if (game !== 'alle' && hasPoints(game)) add('sieg', best(shown, pick((p) => p.sieg)));
  add('serie', best(shown, pick((p) => p.serie)));
  add('siege', best(shown, pick((p) => (p.wins ? { who: [p.who], value: p.wins, won: p.wins, of: p.rounds } : null)), (e) => -e.of!));
  add('quote', best(shown, pick((p) => (p.rounds >= QUOTE_MIN && p.wins ? { who: [p.who], value: p.wins / p.rounds, won: p.wins, of: p.rounds } : null)), (e) => e.of!));
  if (game !== 'alle' && SOLO_GAMES.includes(game)) {
    add('soli', best(shown, pick((p) => (p.soli ? { who: [p.who], value: p.soli, won: p.soliWon } : null)), (e) => e.won!));
    add('spiel', best(shown, pick((p) => p.spiel)));
  }
  if (game !== 'alle' && DUO_GAMES.includes(game))
    add('duo', best(shown, [...duos.values()].filter((d) => d.games >= duoMin(game) && d.wins).map((d) => ({ who: d.ids.map((id) => people.get(id)!.who), value: d.wins / d.games, won: d.wins, of: d.games })), (e) => e.of!));
  add('partien', best(shown, pick((p) => ({ who: [p.who], value: p.rounds }))));
  const out: GameRekorde = { game, rounds: rounds.length, rekorde };
  if (game !== 'alle' && (SOLO_GAMES.includes(game) || DUO_GAMES.includes(game)) && rounds.some((r) => !r.detailed)) out.detailsFrom = rounds.find((r) => r.detailed)?.t ?? null;
  return out;
}

/**
 * Rekorde aus allen Partien (die älteste zuerst). Partien, in denen nur ein Mensch gegen Computer gespielt hat, zählen nicht.
 * Aufgeführt sind nur Spiele, die hier so gespielt wurden. Das zuletzt gespielte steht vorn, „alle“ am Ende und nur bei mehreren Spielen.
 */
export function rekordeFrom(rounds: readonly RekordRound[], members: number): GameRekorde[] {
  const shown = placesFor(members);
  const counted = rounds.filter((r) => r.players.filter((p) => !p.computer).length > 1);
  const games = [...new Set([...counted].reverse().map((r) => r.game))];
  return [...games.map((g) => rekordeOf(g, counted.filter((r) => r.game === g), shown)), ...(games.length > 1 ? [rekordeOf('alle', counted, shown)] : [])];
}
