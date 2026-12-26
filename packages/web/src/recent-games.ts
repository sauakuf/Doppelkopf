/**
 * Die letzten Spiele dieses Geräts mit allen Karten und Zügen, für Replay und Bericht im Profil. Festgehalten wird jedes
 * selbst gespielte Spiel, gegen Computer und online. Wer eins länger behalten will, speichert das Blatt (saved-hands.ts).
 */
import { type AnyGame, isGameHand } from './games/saved/types';
import { readJson, writeJson } from './storage';

const KEY = 'doppelkopf.letzte.v1';
/** Ein Spiel braucht etwa 4 KB, bei Rommé etwas mehr. */
export const RECENT_MAX = 30;

export interface RecentGame {
  /** Wann es zu Ende war (ms). */
  t: number;
  game: AnyGame;
}

/** Die neuesten zuerst. */
export function loadRecent(): RecentGame[] {
  const raw = readJson<unknown>(KEY);
  return Array.isArray(raw) ? (raw as RecentGame[]).filter((r) => r && typeof r.t === 'number' && r.game?.v === 1 && Array.isArray(r.game.actions)) : [];
}

const startOf = (g: AnyGame) => JSON.stringify(isGameHand(g) ? [g.kind, g.start] : [g.human, g.config, g.hands]);

/** Dasselbe Spiel, `b` höchstens mit weiteren Zügen („Falsch bedient!“ nach dem Ende). */
const continues = (a: AnyGame, b: AnyGame) => startOf(a) === startOf(b) && JSON.stringify(b.actions.slice(0, a.actions.length)) === JSON.stringify(a.actions);

/** Beendetes Spiel festhalten. Nach dem Neuladen am selben Tisch kommt es noch einmal an und zählt nicht doppelt. */
export function keepRecent(game: AnyGame, now = Date.now()): void {
  const all = loadRecent();
  const old = all.find((r) => continues(r.game, game));
  if (old && old.game.actions.length === game.actions.length) return;
  writeJson(KEY, old ? all.map((r) => (r === old ? { t: r.t, game } : r)) : [{ t: now, game }, ...all].slice(0, RECENT_MAX));
}
