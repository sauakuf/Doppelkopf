/** Würde „schwer“ an dieser Stelle (vor actions[idx]) ansagen? Aufruf: <Datei> <idx> <Sitz> [Läufe] */
import { readFileSync } from 'node:fs';
import { type GameState, applyAction, botAction, createGame, createRng, parseCardId } from '../packages/engine/src/index.ts';
import { decodeShared } from '../packages/web/src/share.ts';
const g = await decodeShared(readFileSync(process.argv[2]!, 'utf8'));
let s: GameState = createGame(g.config, g.hands.map((h) => h.map(parseCardId)));
for (const a of g.actions.slice(0, Number(process.argv[3]))) s = applyAction(s, a);
const seat = Number(process.argv[4]) as 0; const n = Number(process.argv[5] ?? 5); const out: string[] = [];
for (let i = 0; i < n; i++) { const a = botAction(s, seat, 'schwer', createRng(i + 1)); out.push(a?.type === 'announce' ? a.level : a?.type === 'play' ? 'spielt ' + a.card : String(a)); }
console.log(out);
