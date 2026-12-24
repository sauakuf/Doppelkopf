/**
 * Computer für Schwimmen messen: Stufe A gegen lauter Stufe B, ganze Partien, A reihum auf jedem Platz.
 * Aufruf: npx vite-node scripts/schwimmen-arena.ts schwer mittel 4 400 0   (A, B, Spieler, Partien, erste Partie)
 * TUNE='{"samples":300}' ändert die Stellschrauben von „profi“.
 * Bei gleicher Stärke gewinnt A 1/Spieler der Partien.
 * RUNDEN=1 misst genauer: einzelne Spiele, dieselben Karten mit A auf jedem Platz; wie viel seltener verliert A ein Leben?
 */
import { createRng } from '../packages/skat-engine/src/index';
import { SWIM_TUNING, botAction } from '../packages/web/src/games/schwimmen/bot';
import { DEFAULT_RULES, type Level, applyAction, createMatch, nextRound } from '../packages/web/src/games/schwimmen/engine';

const [a = 'schwer', b = 'mittel', n = '4', games = '400', from = '0'] = process.argv.slice(2);
const seats = Number(n);
const rng = createRng(4711 + Number(from));
if (process.env.TUNE) Object.assign(SWIM_TUNING.profi, JSON.parse(process.env.TUNE));
if (process.env.RUNDEN) {
  const diffs: number[] = [];
  const t = performance.now();
  for (let g = Number(from); g < Number(from) + Number(games); g++) {
    let sum = 0;
    for (let me = 0; me < seats; me++) {
      const level = (i: number) => (i === me ? a : b) as Level;
      let m = createMatch(Array.from({ length: seats }, (_, i) => ({ name: `S${i}`, computer: true, level: level(i) })), DEFAULT_RULES, g * 101 + 7);
      while (m.round.phase !== 'finished') m = applyAction(m, botAction(m, m.round.turn!, level(m.round.turn!), createRng(g * 1000 + m.round.log.length)));
      const { losers } = m.round.result!;
      const own = losers.includes(me) ? 1 : 0;
      sum += (losers.length - own) / (seats - 1) - own;
    }
    diffs.push((100 * sum) / seats);
  }
  const mean = diffs.reduce((x, y) => x + y, 0) / diffs.length;
  const err = Math.sqrt(diffs.reduce((x, y) => x + (y - mean) ** 2, 0)) / diffs.length;
  console.log(`${a} gegen ${b}, ${seats} Spieler: verliert je 100 Spiele ${mean.toFixed(1)} ± ${err.toFixed(1)} Leben weniger als die anderen, ${((performance.now() - t) / diffs.length / seats).toFixed(0)} ms je Spiel`);
  process.exit();
}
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
