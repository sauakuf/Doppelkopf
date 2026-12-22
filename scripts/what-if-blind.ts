/**
 * Was wäre wenn, nur mit dem Wissen des Spielers am Zug: Die unbekannten Karten werden passend zum
 * Tischwissen neu verteilt, dann jede Option gelegt und mit „schwer“ zu Ende gespielt.
 * Aufruf: npx vite-node scripts/what-if-blind.ts <Datei> <Stich> <Position> <Karte,...> [Verteilungen]
 * Umgebung: SEED (andere Verteilungen).
 */
import { applyAction, cardId, createRng, legalPlays, sampleDeals } from '../packages/engine/src/index.ts';
import { loadShared, playOut, resultFor, stateAt } from './lib.ts';

const [file, trick, pos, options, count = '30'] = process.argv.slice(2);
const g = await loadShared(file!);
const s = stateAt(g, Number(trick), Number(pos));
const seat = s.turn!;
const deals = sampleDeals(s, seat, Number(count), createRng(Number(process.env.SEED ?? 4242)));
const res: Record<string, { pts: number; eyes: number; win: number }> = {};
deals.forEach((hands, i) => {
  const base = { ...s, hands };
  for (const opt of options!.split(',')) {
    const card = legalPlays(base).find((c) => cardId(c).startsWith(opt));
    if (!card) continue;
    const r = resultFor(playOut(applyAction(base, { type: 'play', seat, card: cardId(card) }), createRng(77 + i)), seat);
    const o = (res[opt] ??= { pts: 0, eyes: 0, win: 0 });
    o.pts += r.pts;
    o.eyes += r.eyes;
    if (r.won) o.win++;
  }
});
const n = deals.length;
console.log(`${g.names[seat]} (${s.parties[seat]}), ${n} Verteilungen aus seiner Sicht`);
for (const [k, o] of Object.entries(res)) console.log(`  ${k}: Punkte ${(o.pts / n).toFixed(2)}, Augen ${(o.eyes / n).toFixed(1)}, gewonnen ${((100 * o.win) / n).toFixed(0)} %`);
