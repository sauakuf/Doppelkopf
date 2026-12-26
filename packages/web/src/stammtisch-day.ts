/**
 * Tagesrückblick eines Stammtischs: alle Runden eines Tages zusammen, egal welches Spiel und wer jeweils dabei war.
 * Reine Funktionen über die gespeicherten Runden (server/stammtisch.ts), für alle Mitglieder dasselbe Ergebnis.
 */
import type { ChartPoint } from './components/LineChart';
import { decimal } from './format';
import type { TableGame } from './net/protocol';
import { tableGameName } from './net/stammtisch';

/** Eine zu Ende gespielte Runde am Stammtisch. */
export interface DayRound {
  /** Ende der Runde (ISO). */
  t: string;
  game: TableGame;
  deals: number;
  players: { id: string; name: string; guest: boolean; computer: boolean; points: number; won: boolean }[];
}

/** Bis zu dieser Stunde (deutsche Zeit) gehört die Nacht noch zum Vortag. */
const DAY_STARTS = 5;
/** Folgt eine Runde so dicht auf die vorige, gehört sie auch nach dieser Stunde noch dazu. */
const GAP_MS = 3 * 3600_000;

const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });

/** Der Tag (JJJJ-MM-TT, deutsche Zeit), zu dem ein Zeitpunkt zählt. */
export function dayOf(t: string): string {
  const p = Object.fromEntries(dayFormat.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  const date = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day));
  return new Date(date - (Number(p.hour) < DAY_STARTS ? 86_400_000 : 0)).toISOString().slice(0, 10);
}

export interface Day {
  day: string;
  /** In der Reihenfolge des Tages. */
  rounds: DayRound[];
}

/** Fasst Runden zu Tagen zusammen, der jüngste zuerst. */
/** Wie einmal Geben heißt: beim Doppelkopf „Runde“, sonst „Spiel“. Das Ganze heißt hier in jedem Spiel „Partie“. */
export const dealUnit = (game: TableGame, n: number): string => (game === 'doppelkopf' ? (n === 1 ? 'Runde' : 'Runden') : n === 1 ? 'Spiel' : 'Spiele');

export function groupDays(rounds: readonly DayRound[]): Day[] {
  const days: Day[] = [];
  for (const r of [...rounds].sort((a, b) => Date.parse(a.t) - Date.parse(b.t))) {
    const cur = days.at(-1);
    const day = dayOf(r.t);
    if (cur && (cur.day === day || Date.parse(r.t) - Date.parse(cur.rounds.at(-1)!.t) <= GAP_MS)) cur.rounds.push(r);
    else days.push({ day, rounds: [r] });
  }
  return days.reverse();
}

/** „Mittwoch, 23.12.26“ */
export const dayLabel = (day: string): string => new Date(`${day}T12:00:00Z`).toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'UTC' });
export const clockLabel = (t: string): string => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });

export interface DayPlayer {
  id: string;
  name: string;
  guest: boolean;
  rounds: number;
  deals: number;
  wins: number;
  /** Tagespunkte: je Runde einer für jeden Menschen am Tisch, den man hinter sich lässt, bei Gleichstand ein halber. */
  points: number;
  title: { name: string; detail: string };
}

export interface DayReview {
  /** Rangfolge nach Tagespunkten, dann Siegen. Nur Menschen, die mitgespielt haben. */
  players: DayPlayer[];
  /** Tagespunkte nach jeder Runde, Reihenfolge wie `players`; x = 0 ist der Start. */
  lines: ChartPoint[][];
  /** Je Runde: wer damit allein in Führung geht (Index in `players`). */
  lead: (number | null)[];
}

/** Was die Titel brauchen: je Runde des Spielers sein Platz unter den Menschen. */
interface Entry {
  p: Omit<DayPlayer, 'title'>;
  played: { index: number; game: TableGame; won: boolean; place: number; last: boolean; humans: number }[];
}

interface TitleRule {
  name: string;
  /** Größter Wert bekommt den Titel; 0: kommt nicht in Frage. */
  value: (r: Entry, all: readonly Entry[], total: number) => number;
  detail: (r: Entry, total: number) => string;
  /** Notfalls auch für jemanden, der darin nicht der Beste ist. */
  soft?: boolean;
}

const times = (n: number) => (n === 1 ? 'Einmal' : `${n}-mal`);
const plural = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);
const wonGames = (r: Entry) => new Set(r.played.filter((x) => x.won).map((x) => x.game)).size;
const streak = (r: Entry) => r.played.reduce((a, x) => ({ run: x.won ? a.run + 1 : 0, max: Math.max(a.max, x.won ? a.run + 1 : 0) }), { run: 0, max: 0 }).max;
const seconds = (r: Entry) => r.played.filter((x) => x.place === 2 && x.humans > 2).length;
const comeback = (r: Entry) => {
  const low = r.played.findIndex((x) => x.last);
  return low >= 0 && r.played.slice(low + 1).some((x) => x.won);
};

/** Das Besondere zuerst: Jeder Titel geht an den Besten, der noch keinen hat. */
const TITLES: readonly TitleRule[] = [
  { name: 'Tagessieger', value: (r, all) => (all.every((x) => x === r || x.p.points < r.p.points) ? r.p.points : 0), detail: (r) => `${decimal(r.p.points)} ${r.p.points === 1 ? 'Tagespunkt' : 'Tagespunkte'}, mehr als alle anderen` },
  { name: 'Alleskönner', value: (r) => (wonGames(r) > 1 ? wonGames(r) : 0), detail: (r) => `In ${wonGames(r)} verschiedenen Spielen gewonnen` },
  { name: 'Serientäter', value: (r) => (streak(r) > 1 ? streak(r) : 0), detail: (r) => `${streak(r)} Partien in Folge gewonnen` },
  { name: 'Comeback des Tages', value: (r) => Number(comeback(r)), detail: () => 'Nach einem letzten Platz noch gewonnen' },
  { name: 'Knapp dran', value: seconds, detail: (r) => `${times(seconds(r))} auf Platz zwei` },
  { name: 'Nachtschwärmer', value: (r) => r.played[0]!.index, detail: (r) => `Erst ab Partie ${r.played[0]!.index + 1} dabei` },
  { name: 'Sitzfleisch', value: (r, all, total) => (r.p.rounds === total && all.some((x) => x.p.rounds < total) ? 1 : 0), detail: (_, total) => `Alle ${total} Partien mitgespielt` },
  { name: 'Früh im Bett', value: (r, _, total) => total - 1 - r.played.at(-1)!.index, detail: (r) => `Nach Partie ${r.played.at(-1)!.index + 1} war Schluss` },
  { name: 'Fels in der Brandung', value: (r) => (r.played.length > 1 && r.played.every((x) => !x.last) ? r.played.length : 0), detail: () => 'In keiner Partie Letzter' },
  { name: 'Stehaufmännchen', value: (r) => (r.p.wins === 0 && r.p.rounds > 1 ? r.p.rounds : 0), detail: (r) => `${r.p.rounds} Partien ohne Sieg und immer wieder angetreten` },
  { name: 'Siegertyp', value: (r) => r.p.wins, detail: (r) => `${plural(r.p.wins, 'Eine Partie', 'Partien')} gewonnen`, soft: true },
  { name: 'Ehrengast', value: (r) => Number(r.p.guest), detail: () => 'Als Gast am Stammtisch', soft: true },
  { name: 'Dauerbrenner', value: (r) => r.p.deals, detail: (r) => `${plural(r.p.deals, 'Ein Spiel', 'Spiele')} gespielt`, soft: true },
];

function giveTitles(all: readonly Entry[], total: number): Map<Entry, DayPlayer['title']> {
  const out = new Map<Entry, DayPlayer['title']>();
  const used = new Set<TitleRule>();
  for (const soft of [false, true])
    for (const rule of TITLES) {
      if (used.has(rule) || (soft && !rule.soft)) continue;
      const free = all.filter((r) => !out.has(r)).map((r) => ({ r, v: rule.value(r, all, total) }));
      const top = Math.max(0, ...(soft ? free.map((x) => x.v) : all.map((r) => rule.value(r, all, total))));
      const got = top > 0 ? free.find((x) => x.v === top) : undefined;
      if (!got) continue;
      used.add(rule);
      out.set(got.r, { name: rule.name, detail: rule.detail(got.r, total) });
    }
  for (const r of all) if (!out.has(r)) out.set(r, { name: 'Gute Gesellschaft', detail: `${plural(r.p.rounds, 'Eine Partie', 'Partien')} mitgespielt` });
  return out;
}

/** Wertet einen Tag aus. Computer zählen nicht: nicht als Teilnehmer und nicht als Gegner für die Tagespunkte. */
export function reviewDay(rounds: readonly DayRound[]): DayReview {
  const by = new Map<string, Entry>();
  const gained = rounds.map((r, index) => {
    const humans = r.players.filter((p) => !p.computer);
    const got = new Map<string, number>();
    for (const p of humans) {
      const others = humans.filter((x) => x !== p);
      const points = others.reduce((a, x) => a + (x.points < p.points ? 1 : x.points === p.points ? 0.5 : 0), 0);
      const ahead = others.filter((x) => x.points > p.points).length;
      got.set(p.id, points);
      const rec = by.get(p.id) ?? { p: { id: p.id, name: p.name, guest: p.guest, rounds: 0, deals: 0, wins: 0, points: 0 }, played: [] };
      rec.p.rounds++;
      rec.p.deals += r.deals;
      rec.p.points += points;
      if (p.won) rec.p.wins++;
      // Letzter ist nur, wer allein hinten liegt.
      rec.played.push({ index, game: r.game, won: p.won, place: ahead + 1, last: others.length > 0 && ahead === others.length, humans: humans.length });
      by.set(p.id, rec);
    }
    return got;
  });
  const all = [...by.values()].sort((a, b) => b.p.points - a.p.points || b.p.wins - a.p.wins || a.p.name.localeCompare(b.p.name, 'de'));
  const titles = giveTitles(all, rounds.length);
  const lines = all.map(({ p }) => {
    let y = 0;
    return [{ x: 0, y }, ...gained.map((g, i): ChartPoint => ({ x: i + 1, y: (y += g.get(p.id) ?? 0), note: g.has(p.id) ? `+${decimal(g.get(p.id)!)}` : 'nicht dabei' }))];
  });
  // Bei Gleichstand gilt die alte Führung weiter, bis jemand allein vorbeizieht.
  let holder: number | null = null;
  const lead = rounds.map((_, i) => {
    const now = lines.map((l) => l[i + 1]!.y);
    const top = Math.max(...now);
    const first = now.indexOf(top);
    if (top <= 0 || now.lastIndexOf(top) !== first || first === holder) return null;
    return (holder = first);
  });
  return { players: all.map((r) => ({ ...r.p, title: titles.get(r)! })), lines, lead };
}

/** „2× Doppelkopf, Skat“ in der Reihenfolge des Tages. */
export function gamesText(rounds: readonly DayRound[]): string {
  const n = new Map<TableGame, number>();
  for (const r of rounds) n.set(r.game, (n.get(r.game) ?? 0) + 1);
  return [...n].map(([g, k]) => (k > 1 ? `${k}× ` : '') + tableGameName(g)).join(', ');
}
