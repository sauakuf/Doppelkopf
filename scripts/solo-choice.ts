/** Welche Spielwahl hätte sich gelohnt? Aufruf: <Datei> <Sitz> [Probespiele] */
import { SOLO_KINDS, createRng, gameEstimate } from '../packages/engine/src/index.ts';
import { loadShared, startOf } from './lib.ts';
const g = await loadShared(process.argv[2]!);
const seat = Number(process.argv[3]) as 0; const n = Number(process.argv[4] ?? 40);
const s = startOf(g);
const allowed = SOLO_KINDS.filter((k) => s.config.rules.soli[k]);
for (const k of ['gesund', ...allowed] as const) {
  const e = gameEstimate(s, seat, k as never, n, createRng(9));
  console.log(k.padEnd(16), `Gewinn ${(e.win * 100).toFixed(0)} %, Augen ${e.eyes.toFixed(0)}, Punkte ${e.pts.toFixed(2)}`);
}
