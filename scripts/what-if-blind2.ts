/**
 * Was wäre wenn, nur mit dem Wissen des Spielers am Zug: Die unbekannten Karten werden passend zum
 * Tischwissen neu verteilt, dann jede Option gelegt und mit „schwer“ zu Ende gespielt.
 * Aufruf: npx vite-node scripts/what-if-blind.ts <Datei> <Stich> <Position> <Karte,...> [Verteilungen]
 */
import { readFileSync } from 'node:fs';
import { type GameState, applyAction, botAction, createGame, createRng, parseCardId, scoreGame, legalPlays, cardId, sampleDeal } from '../packages/engine/src/index.ts';
import { decodeShared } from '../packages/web/src/share.ts';
const g = await decodeShared(readFileSync(process.argv[2]!, 'utf8'));
const trick = Number(process.argv[3]); const pos = Number(process.argv[4]);
const options = process.argv[5]!.split(',');
const N = Number(process.argv[6] ?? 30);
let s: GameState = createGame(g.config, g.hands.map((h) => h.map(parseCardId)));
for (const a of g.actions) {
  if (a.type === 'play' && s.tricks.length === trick - 1 && (s.currentTrick?.plays.length ?? 0) === pos) break;
  s = applyAction(s, a);
}
const seat = s.turn!;
const party = s.parties[seat]!;
const res: Record<string, { pts: number; eyes: number; win: number }> = {};
const rng = createRng(Number(process.env.SEED ?? 4242));
let n = 0;
for (let i = 0; i < N * 4 && n < N; i++) {
  const deal = sampleDeal(s, seat, rng);
  if (!deal) continue;
  n++;
  const base = { ...s, hands: deal };
  for (const opt of options) {
    const card = legalPlays(base).find((c) => cardId(c).startsWith(opt));
    if (!card) continue;
    let x = applyAction(base, { type: 'play', seat, card: cardId(card) });
    const r2 = createRng(77 + i);
    while (x.phase === 'playing') x = applyAction(x, botAction(x, x.turn!, 'schwer', r2)!);
    const sc = x.result ?? scoreGame(x);
    const p = x.parties[seat]!;
    const o = (res[opt] ??= { pts: 0, eyes: 0, win: 0 });
    o.pts += p === 're' ? sc.reValue : -sc.reValue;
    o.eyes += sc.eyes[p];
    if (sc.winner === p) o.win++;
  }
}
console.log(`${g.names[seat]} (${party}), ${n} Verteilungen aus seiner Sicht`);
for (const [k, o] of Object.entries(res)) console.log(`  ${k}: Punkte ${(o.pts / n).toFixed(2)}, Augen ${(o.eyes / n).toFixed(1)}, gewonnen ${((100 * o.win) / n).toFixed(0)} %`);
