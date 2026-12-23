/**
 * Computer für Mau-Mau messen: ein A unter lauter B, jedes Blatt mit A auf jedem Platz.
 * Aufruf: npx vite-node scripts/maumau-arena.ts profi schwer 100 0   (A, B, Blätter, erstes Blatt)
 * PLAYERS=2 ändert die Spielerzahl (sonst 3), TUNE='{"samples":200}' die Stellschrauben von „profi“.
 */
import { createRng } from '../packages/skat-engine/src/index';
import { MAU_PROFI, type MauLevel, mauBotAction } from '../packages/web/src/games/maumau/bot';
import { MAU_RULES, applyMau, createMauGame, handPoints } from '../packages/web/src/games/maumau/engine';

const [a = 'profi', b = 'schwer', deals = '100', from = '0'] = process.argv.slice(2) as [MauLevel, MauLevel, string, string];
const players = Number(process.env.PLAYERS ?? 3);
if (process.env.TUNE) Object.assign(MAU_PROFI, JSON.parse(process.env.TUNE));
/** Je Blatt: Anteil der Siege von A über alle Plätze. */
const wins: number[] = [];
let points = 0;
const time = { sum: 0, moves: 0, max: 0 };
for (let n = Number(from) + 1; n <= Number(from) + Number(deals); n++) {
  let won = 0;
  for (let me = 0; me < players; me++) {
    let g = createMauGame(MAU_RULES, players, n % players, n + 777);
    while (g.winner === null && g.moves < 1000) {
      const mine = g.turn === me;
      const t = performance.now();
      const move = mauBotAction(g, g.turn!, mine ? a : b, createRng(n * 1000 + g.moves))!;
      if (mine) {
        const ms = performance.now() - t;
        time.sum += ms;
        time.moves++;
        time.max = Math.max(time.max, ms);
      }
      g = applyMau(g, move);
    }
    won += g.winner === me ? 1 : 0;
    points += handPoints(g.hands[me]!);
  }
  wins.push((100 * won) / players);
}
const c = wins.length;
const mean = wins.reduce((x, y) => x + y, 0) / c;
const err = Math.sqrt(wins.reduce((x, y) => x + (y - mean) ** 2, 0)) / c;
console.log(`${a} gegen ${b}, ${players} Spieler: ${mean.toFixed(1)} ± ${err.toFixed(1)} % Siege (gleich stark: ${(100 / players).toFixed(1)}), ${(points / c / players).toFixed(1)} Minuspunkte je Spiel, ${(time.sum / time.moves).toFixed(0)} ms je Zug, höchstens ${time.max.toFixed(0)}`);
