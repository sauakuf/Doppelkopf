/**
 * Computer für Bauernskat messen: Stufe A gegen Stufe B, jedes Blatt zweimal mit vertauschten Seiten.
 * Aufruf: npx vite-node scripts/bauern-arena.ts profi mittel 200 0   (A, B, Blätter, erstes Blatt)
 * TUNE='{"nodes":1e6}' ändert die Stellschrauben von A (nur „schwer“ und „profi“).
 * RULES='{"passen":true,"ramsch":true,"nullspiel":true}' ändert die Regeln, KIND=herz gibt die Ansage vor (misst nur das Ausspielen).
 */
import { type BauernBotLevel, type BauernKind, type BauernSeat, BAUERN_RULES, BAUERN_TUNING, applyBauernAction, bauernBotAction, createBauernGame, createRng, dealBauern, defaultBauernConfig } from '../packages/skat-engine/src/index.js';

const [a = 'profi', b = 'mittel', deals = '100', from = '0'] = process.argv.slice(2);
const rules = { ...BAUERN_RULES, ...JSON.parse(process.env.RULES ?? '{}') };
if (process.env.TUNE) Object.assign(BAUERN_TUNING[a as 'profi'], JSON.parse(process.env.TUNE));
const diffs: number[] = [];
const time = { sum: 0, moves: 0, max: 0 };
let won = 0;
for (let n = Number(from) + 1; n <= Number(from) + Number(deals); n++) {
  let sum = 0;
  for (const seatA of [0, 1] as BauernSeat[]) {
    let g = createBauernGame(defaultBauernConfig((n % 2) as BauernSeat, rules), dealBauern(n + 5000));
    for (let i = 0; g.phase !== 'finished'; i++) {
      const rng = createRng(n * 1000 + i);
      let move = g.phase === 'declare' && process.env.KIND ? ({ type: 'declare', seat: g.turn!, kind: process.env.KIND as BauernKind } as const) : null;
      for (const s of g.turn === 0 ? ([1, 0] as const) : ([0, 1] as const)) {
        if (move) break;
        const t = performance.now();
        move = bauernBotAction(g, s, (s === seatA ? a : b) as BauernBotLevel, rng) as typeof move;
        if (s === seatA && move) {
          const ms = performance.now() - t;
          time.sum += ms;
          time.moves++;
          time.max = Math.max(time.max, ms);
        }
      }
      g = applyBauernAction(g, move!);
    }
    const [x, y] = g.result!.scores;
    const d = seatA === 0 ? x - y : y - x;
    sum += d;
    won += d > 0 ? 1 : d === 0 ? 0.5 : 0;
  }
  diffs.push(sum / 2);
}
const c = diffs.length;
const mean = diffs.reduce((x, y) => x + y, 0) / c;
const err = Math.sqrt(diffs.reduce((x, y) => x + (y - mean) ** 2, 0)) / c;
console.log(`${a} gegen ${b}: ${mean.toFixed(1)} ± ${err.toFixed(1)} Punkte je Spiel, ${((50 * won) / c).toFixed(0)} % gewonnen, ${(time.sum / time.moves).toFixed(0)} ms je Zug, höchstens ${time.max.toFixed(0)}`);
