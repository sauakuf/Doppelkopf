/**
 * Bot-Arena für „Stiche ansagen“: npx vite-node scripts/stiche-arena.ts schwer mittel 90 0   (A, B, Blätter, erstes Blatt)
 * Ein A sitzt auf jedem Platz desselben Blatts einmal unter lauter B; verglichen wird mit einem B auf diesem Platz.
 * PLAYERS=4 misst nur diese Spielerzahl, TUNE='{"samples":200}' ändert die Stellschrauben von A.
 */
import { type BotLevel, type GameState, BOT_TUNING, DEFAULT_RULES, applyAction, botAction, createGame, createRng } from '../packages/stiche-engine/src/index.js';

const [A, B, N] = [process.argv[2] as BotLevel, process.argv[3] as BotLevel, Number(process.argv[4] ?? 90)];
const FROM = Number(process.argv[5] ?? 0);
if (process.env.TUNE && A !== 'leicht') Object.assign(BOT_TUNING[A], JSON.parse(process.env.TUNE));

for (const n of process.env.PLAYERS ? [Number(process.env.PLAYERS)] : [3, 4, 6]) {
  const diffs: number[] = [];
  const sum = { a: 0, b: 0, hitA: 0, hitB: 0 };
  const time = { total: 0, moves: 0, max: 0 };
  for (let s = FROM; s < FROM + N; s++) {
    const play = (seatA: number): GameState => {
      let g = createGame({ players: n, cards: 1 + (s % 8), dealer: s % n, rules: DEFAULT_RULES, seed: s * 31 + 7 });
      for (let i = 0; g.turn !== null; i++) {
        const t = performance.now();
        const a = botAction(g, g.turn, g.turn === seatA ? A : B, createRng(s * 1000 + i))!;
        if (g.turn === seatA) {
          const ms = performance.now() - t;
          time.total += ms;
          time.moves++;
          time.max = Math.max(time.max, ms);
        }
        g = applyAction(g, a);
      }
      return g;
    };
    const base = play(-1);
    for (let q = 0; q < n; q++) {
      const g = play(q);
      sum.a += g.scores![q]!;
      sum.b += base.scores![q]!;
      sum.hitA += Number(g.bids[q] === g.won[q]);
      sum.hitB += Number(base.bids[q] === base.won[q]);
      diffs.push(g.scores![q]! - base.scores![q]!);
    }
  }
  const c = diffs.length;
  const mean = diffs.reduce((x, y) => x + y, 0) / c;
  const err = Math.sqrt(diffs.reduce((x, y) => x + (y - mean) ** 2, 0)) / c;
  const pct = (x: number) => `${Math.round((x / c) * 100)} %`;
  console.log(`${n} Spieler: ${A} ${(sum.a / c).toFixed(2)}, ${B} ${(sum.b / c).toFixed(2)}, Unterschied ${mean.toFixed(2)} ± ${err.toFixed(2)}, Ansage getroffen ${pct(sum.hitA)} / ${pct(sum.hitB)}, ${(time.total / time.moves).toFixed(1)} ms je Zug, höchstens ${time.max.toFixed(0)}`);
}
