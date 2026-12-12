/**
 * Was wäre wenn: Replay bis zu einer Stelle, dann eine andere Karte, dann alle mit „schwer“ zu Ende.
 * Aufruf: npx vite-node scripts/what-if.ts <Datei> <Stich> <Position im Stich> <Karte,Karte,...> [Läufe]
 */
import { readFileSync } from 'node:fs';
import { type GameState, applyAction, botAction, createGame, createRng, parseCardId, scoreGame, legalPlays, cardId } from '../packages/engine/src/index.ts';
import { decodeShared } from '../packages/web/src/share.ts';
const g = await decodeShared(readFileSync(process.argv[2]!, 'utf8'));
const trick = Number(process.argv[3]); const pos = Number(process.argv[4]);
const options = process.argv[5]!.split(',');
const runs = Number(process.argv[6] ?? 20);
let s: GameState = createGame(g.config, g.hands.map((h) => h.map(parseCardId)));
for (const a of g.actions) {
  if (a.type === 'play' && s.tricks.length === trick - 1 && (s.currentTrick?.plays.length ?? 0) === pos) break;
  s = applyAction(s, a);
}
const seat = s.turn!;
const party = s.parties[seat]!;
for (const opt of options) {
  const card = legalPlays(s).find((c) => cardId(c).startsWith(opt));
  if (!card) { console.log(opt, 'nicht spielbar'); continue; }
  let pts = 0, eyes = 0;
  for (let r = 0; r < runs; r++) {
    let x = applyAction(s, { type: 'play', seat, card: cardId(card) });
    const rng = createRng(900 + r);
    while (x.phase === 'playing') x = applyAction(x, botAction(x, x.turn!, 'schwer', rng)!);
    const res = x.result ?? scoreGame(x);
    pts += party === 're' ? res.reValue : -res.reValue;
    eyes += res.eyes[party];
  }
  console.log(`${g.names[seat]} legt ${opt}: Augen ${party} ${(eyes / runs).toFixed(1)}, Punkte ${(pts / runs).toFixed(2)}`);
}
