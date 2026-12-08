import { readFileSync } from 'node:fs';
import { type GameState, applyAction, botAction, createGame, createRng, parseCardId, cardLabel } from '../packages/engine/src/index.ts';
import { decodeShared } from '../packages/web/src/share.ts';
const g = await decodeShared(readFileSync(process.argv[2]!, 'utf8'));
const trick = Number(process.argv[3]); const pos = Number(process.argv[4]);
let s: GameState = createGame(g.config, g.hands.map((h) => h.map(parseCardId)));
for (const a of g.actions) {
  if (a.type === 'play' && s.tricks.length === trick - 1 && (s.currentTrick?.plays.length ?? 0) === pos) break;
  s = applyAction(s, a);
}
console.log('am Zug', g.names[s.turn!], 'Hand', s.hands[s.turn!]!.map(cardLabel).join(', '), 'parties', JSON.stringify(s.parties));
process.env.PIMC_DEBUG = '1';
for (let r = 0; r < 3; r++) console.log(JSON.stringify(botAction(s, s.turn!, 'schwer', createRng(r))));
