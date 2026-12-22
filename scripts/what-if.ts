/**
 * Was wäre wenn: Replay bis zu einer Stelle, dann eine andere Karte, dann alle mit „schwer“ zu Ende.
 * Aufruf: npx vite-node scripts/what-if.ts <Datei> <Stich> <Position im Stich> <Karte,Karte,...> [Läufe]
 */
import { applyAction, cardId, createRng, legalPlays } from '../packages/engine/src/index.ts';
import { loadShared, playOut, resultFor, stateAt } from './lib.ts';

const [file, trick, pos, options, runs = '20'] = process.argv.slice(2);
const g = await loadShared(file!);
const s = stateAt(g, Number(trick), Number(pos));
const seat = s.turn!;
for (const opt of options!.split(',')) {
  const card = legalPlays(s).find((c) => cardId(c).startsWith(opt));
  if (!card) {
    console.log(opt, 'nicht spielbar');
    continue;
  }
  let pts = 0;
  let eyes = 0;
  for (let r = 0; r < Number(runs); r++) {
    const o = resultFor(playOut(applyAction(s, { type: 'play', seat, card: cardId(card) }), createRng(900 + r)), seat);
    pts += o.pts;
    eyes += o.eyes;
  }
  console.log(`${g.names[seat]} legt ${opt}: Augen ${s.parties[seat]} ${(eyes / Number(runs)).toFixed(1)}, Punkte ${(pts / Number(runs)).toFixed(2)}`);
}
