/** Welche Spielwahl hätte sich gelohnt? Aufruf: <Datei> <Sitz> [Probespiele] */
import { readFileSync } from 'node:fs';
import { createGame, createRng, parseCardId, gameEstimate, SOLO_KINDS, legalReservations } from '../packages/engine/src/index.ts';
import { decodeShared } from '../packages/web/src/share.ts';
const g = await decodeShared(readFileSync(process.argv[2]!, 'utf8'));
const seat = Number(process.argv[3]) as 0; const n = Number(process.argv[4] ?? 40);
const s = createGame(g.config, g.hands.map((h) => h.map(parseCardId)));
const allowed = SOLO_KINDS.filter((k) => s.config.rules.soli[k]);
for (const k of ['gesund', ...allowed] as const) {
  const e = gameEstimate(s, seat, k as never, n, createRng(9));
  console.log(k.padEnd(16), `Gewinn ${(e.win * 100).toFixed(0)} %, Augen ${e.eyes.toFixed(0)}, Punkte ${e.pts.toFixed(2)}`);
}
