/**
 * Computer für Rommé messen: ein A unter lauter B, jedes Blatt mit A auf jedem Platz.
 * Aufruf: npx vite-node scripts/romme-arena.ts schwer mittel 100 0   (A, B, Blätter, erstes Blatt)
 * PLAYERS=2 ändert die Spielerzahl (sonst 3), TUNE='{"wait":4}' die Stellschrauben von „schwer“.
 */
import { createRng } from '../packages/core/src/index';
import { ROMME_TUNING, type RommeLevel, rommeBotAction } from '../packages/web/src/games/romme/bot';
import { ROMME_RULES, applyRomme, createRomme, gamePoints } from '../packages/web/src/games/romme/engine';

const [a = 'schwer', b = 'mittel', deals = '100', from = '0'] = process.argv.slice(2) as [RommeLevel, RommeLevel, string, string];
const players = Number(process.env.PLAYERS ?? 3);
if (process.env.TUNE) Object.assign(ROMME_TUNING, JSON.parse(process.env.TUNE));
/** Je Blatt: Anteil der Siege von A über alle Plätze, und Minuspunkte weniger als der Schnitt der anderen. */
const wins: number[] = [];
const gains: number[] = [];
const time = { sum: 0, moves: 0, max: 0 };
const moves = { sum: 0, max: 0 };
let stuck = 0;
for (let n = Number(from) + 1; n <= Number(from) + Number(deals); n++) {
  let [won, gain] = [0, 0];
  for (let me = 0; me < players; me++) {
    let g = createRomme(ROMME_RULES, players, n % players, n + 777);
    while (g.winner === null && g.moves < 5000) {
      const mine = g.turn === me;
      const t = performance.now();
      const move = rommeBotAction(g, g.turn!, mine ? a : b, createRng(n * 1000 + g.moves))!;
      if (mine) {
        const ms = performance.now() - t;
        time.sum += ms;
        time.moves++;
        time.max = Math.max(time.max, ms);
      }
      g = applyRomme(g, move);
    }
    moves.sum += g.moves;
    moves.max = Math.max(moves.max, g.moves);
    if (g.winner === null) stuck++;
    const points = gamePoints(g);
    won += g.winner === me ? 1 : 0;
    gain += (points.reduce((x, y) => x + y, 0) - points[me]!) / (players - 1) - points[me]!;
  }
  wins.push((100 * won) / players);
  gains.push(gain / players);
}
const stat = (l: number[]) => {
  const mean = l.reduce((x, y) => x + y, 0) / l.length;
  return `${mean.toFixed(1)} ± ${(Math.sqrt(l.reduce((x, y) => x + (y - mean) ** 2, 0)) / l.length).toFixed(1)}`;
};
console.log(`${a} gegen ${b}, ${players} Spieler: ${stat(wins)} % Siege (gleich stark: ${(100 / players).toFixed(1)}), ${stat(gains)} Minuspunkte weniger als die anderen`);
console.log(`${(time.sum / time.moves).toFixed(1)} ms je Zug, höchstens ${time.max.toFixed(0)}; ${(moves.sum / wins.length / players).toFixed(0)} Züge je Spiel, höchstens ${moves.max}, ${stuck} ohne Ende`);
