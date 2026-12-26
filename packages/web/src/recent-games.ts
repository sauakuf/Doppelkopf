/**
 * Die letzten ganzen Spiele dieses Geräts (Partien aus z. B. 16 Runden), jede Runde mit allen Karten und Zügen für Replay
 * und Bericht im Profil. Festgehalten wird alles selbst Gespielte, gegen Computer und online. Wer eine Runde länger
 * behalten will, speichert das Blatt (saved-hands.ts).
 */
import { type AnyGame, handKindOf, isGameHand } from './games/saved/types';
import { readJson, readText, writeJson } from './storage';

const KEY = 'doppelkopf.letzte.v1';
/** So viele Runden bleiben gespeichert, alle Spiele zusammen. Eine braucht etwa 4 KB, bei Rommé etwas mehr. */
export const ROUNDS_MAX = 200;
/** So viele ganze Spiele stehen höchstens in der Liste. */
export const GAMES_MAX = 20;

/** Welche Runde (ab 1) welchen Spiels es war. */
export interface PlayedRound {
  /** Kennzeichen der Partie; fehlt bei Tischen und Einträgen aus älteren Versionen. */
  party?: string;
  no: number;
}

export interface RecentRound extends Partial<PlayedRound> {
  /** Wann sie zu Ende war (ms). */
  t: number;
  game: AnyGame;
}

/** Alle Runden, die neuesten zuerst. */
export function loadRounds(): RecentRound[] {
  const raw = readJson<unknown>(KEY);
  return Array.isArray(raw) ? (raw as RecentRound[]).filter((r) => r && typeof r.t === 'number' && r.game?.v === 1 && Array.isArray(r.game.actions) && Array.isArray(r.game.names)) : [];
}

/** Ohne Kennzeichen gehören Runden zusammen, wenn dieselben am Tisch saßen und nicht mehr Zeit dazwischen lag. */
const GAP_MS = 3 * 3600_000;
const tableOf = (g: AnyGame) => JSON.stringify([handKindOf(g), [...g.names].sort()]);

/** Zu ganzen Spielen zusammengefasst: das neueste Spiel zuerst, darin die Runden in der Reihenfolge, in der sie gespielt wurden. */
export function wholeGames(rounds: readonly RecentRound[]): RecentRound[][] {
  // Noch von neu nach alt.
  const games: { party?: string; table: string; rounds: RecentRound[] }[] = [];
  for (const r of rounds) {
    const table = tableOf(r.game);
    const near = (g: (typeof games)[number]) => g.table === table && g.rounds.at(-1)!.t - r.t <= GAP_MS;
    const game = games.find((g) => (r.party && g.party ? g.party === r.party : near(g)));
    if (game) {
      game.rounds.push(r);
      game.party ??= r.party;
    } else games.push({ party: r.party, table, rounds: [r] });
  }
  return games.map((g) => g.rounds.reverse());
}

const startOf = (g: AnyGame) => JSON.stringify(isGameHand(g) ? [g.kind, g.start] : [g.human, g.config, g.hands]);

/** Dieselbe Runde, `b` höchstens mit weiteren Zügen („Falsch bedient!“ nach dem Ende). */
const continues = (a: AnyGame, b: AnyGame) => startOf(a) === startOf(b) && JSON.stringify(b.actions.slice(0, a.actions.length)) === JSON.stringify(a.actions);

/** Ist es zu viel, fallen die ältesten Spiele ganz weg, damit keins nur halb dasteht. Das neueste bleibt immer. */
function trimmed(rounds: readonly RecentRound[], max: number): RecentRound[] {
  const keep = new Set<RecentRound>();
  for (const [i, game] of wholeGames(rounds).entries()) {
    if (i && (i >= GAMES_MAX || keep.size + game.length > max)) break;
    // Eine Partie ohne Ende kann allein schon zu lang sein.
    game.slice(-max).forEach((r) => keep.add(r));
  }
  return rounds.filter((r) => keep.has(r));
}

/** Beendete Runde festhalten. Nach dem Neuladen am selben Tisch kommt sie noch einmal an und zählt nicht doppelt. */
export function keepRecent(game: AnyGame, { party, no }: PlayedRound, now = Date.now()): void {
  const all = loadRounds();
  const old = all.find((r) => continues(r.game, game));
  if (old && old.game.actions.length === game.actions.length) return;
  const next = old ? all.map((r) => (r === old ? { ...r, game } : r)) : [{ t: now, party, no, game }, ...all];
  // Ist der Speicher des Browsers voll, müssen mehr alte weichen.
  for (let max = ROUNDS_MAX; max >= 1; max = Math.floor(max / 2)) {
    const kept = trimmed(next, max);
    writeJson(KEY, kept);
    if (readText(KEY) === JSON.stringify(kept)) return;
  }
}
