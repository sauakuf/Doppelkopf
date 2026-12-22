/**
 * Computer für Schwimmen messen: Stufe A gegen lauter Stufe B, ganze Partien, A reihum auf jedem Platz.
 * Aufruf: npx vite-node scripts/schwimmen-arena.ts schwer mittel 4 400   (A, B, Spieler, Partien)
 * Bei gleicher Stärke gewinnt A 1/Spieler der Partien.
 */
import { createRng } from '../packages/skat-engine/src/index';
import { botAction } from '../packages/web/src/games/schwimmen/bot';
import { DEFAULT_RULES, type Level, applyAction, createMatch, nextRound } from '../packages/web/src/games/schwimmen/engine';

const [a = 'schwer', b = 'mittel', n = '4', games = '400'] = process.argv.slice(2);
const seats = Number(n);
const rng = createRng(4711);
let wins = 0;
let rounds = 0;
let moves = 0;
let slowest = 0;
for (let g = 0; g < Number(games); g++) {
  const level = (i: number) => (i === g % seats ? a : b) as Level;
  let m = createMatch(Array.from({ length: seats }, (_, i) => ({ name: `S${i}`, computer: true, level: level(i) })), DEFAULT_RULES, Math.floor(rng() * 1e9));
  while (m.winner === null) {
    if (m.round.phase === 'finished') {
      m = nextRound(m, Math.floor(rng() * 1e9));
      rounds++;
    }
    while (m.round.phase !== 'finished') {
      const s = m.round.turn!;
      const t = performance.now();
      m = applyAction(m, botAction(m, s, level(s), rng));
      slowest = Math.max(slowest, performance.now() - t);
      moves++;
    }
  }
  if (m.winner === g % seats) wins++;
}
const p = wins / Number(games);
console.log(`${a} gegen ${b}, ${seats} Spieler: ${(100 * p).toFixed(1)} % ± ${(100 * Math.sqrt((p * (1 - p)) / Number(games))).toFixed(1)} (gleich stark: ${(100 / seats).toFixed(1)} %), ${(rounds / Number(games) + 1).toFixed(1)} Spiele je Partie, ${(moves / (rounds + Number(games))).toFixed(1)} Züge je Spiel, langsamster Zug ${slowest.toFixed(0)} ms`);
