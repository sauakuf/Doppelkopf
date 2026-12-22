/**
 * Lohnt sich die Ansage? Aus Sicht des Ansagenden: Karten der anderen passend neu verteilen, dann mit
 * und ohne die Ansage mit „schwer“ zu Ende spielen. Aufruf: <Datei> <Index der Ansage in actions> [Verteilungen]
 */
import { BOT_TUNING, applyAction, applyActions, botAction, createRng, sampleDeals } from '../packages/engine/src/index.ts';
import { loadShared, resultFor, startOf } from './lib.ts';

const g = await loadShared(process.argv[2]!);
const idx = Number(process.argv[3]); const N = Number(process.argv[4] ?? 60);
const s = applyActions(startOf(g), g.actions.slice(0, idx));
const ann = g.actions[idx]!;
if (ann.type !== 'announce') throw new Error('keine Ansage an dieser Stelle: ' + JSON.stringify(ann));
const seat = ann.seat;
const deals = sampleDeals(s, seat, N, createRng(Number(process.env.SEED ?? 7)));
const n = deals.length;
const res = { mit: { pts: 0, win: 0 }, ohne: { pts: 0, win: 0 } };
deals.forEach((hands, i) => {
  const base = { ...s, hands };
  for (const k of ['mit', 'ohne'] as const) {
    let x = k === 'mit' ? applyAction(base, ann) : base;
    const r2 = createRng(500 + i);
    let first = true;
    while (x.phase === 'playing') {
      let a = botAction(x, x.turn!, 'schwer', r2)!;
      // Ohne: der Ansagende sagt an dieser Stelle nichts an.
      if (k === 'ohne' && first && x.turn === seat && a.type === 'announce') { BOT_TUNING.announce = false; a = botAction(x, seat, 'schwer', r2)!; BOT_TUNING.announce = true; }
      first = false;
      x = applyAction(x, a);
    }
    const r = resultFor(x, seat);
    res[k].pts += r.pts;
    if (r.won) res[k].win++;
  }
});
console.log(`${g.names[seat]} (${s.parties[seat]}), ${n} Verteilungen aus seiner Sicht`);
for (const [k, o] of Object.entries(res)) console.log(`  ${k} Ansage: Punkte ${(o.pts / n).toFixed(2)}, gewonnen ${((100 * o.win) / n).toFixed(0)} %`);
