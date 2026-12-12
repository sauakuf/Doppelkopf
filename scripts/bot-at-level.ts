/** Faustregel-Auswahl und Wahl einer Stufe an einer Stelle. Aufruf: <Datei> <Stich> <Position> [Stufe] [Läufe] */
import { readFileSync } from 'node:fs';
import { type BotLevel, type GameState, applyAction, botAction, cardId, createGame, createRng, legalPlays, parseCardId, tableRules } from '../packages/engine/src/index.ts';
import { decodeShared } from '../packages/web/src/share.ts';
const g = await decodeShared(readFileSync(process.argv[2]!, 'utf8'));
const trick = Number(process.argv[3]); const pos = Number(process.argv[4]);
const level = (process.argv[5] ?? 'mittel') as BotLevel; const n = Number(process.argv[6] ?? 10);
let s: GameState = createGame(g.config, g.hands.map((h) => h.map(parseCardId)));
for (const a of g.actions) {
  if (a.type === 'play' && s.tricks.length === trick - 1 && (s.currentTrick?.plays.length ?? 0) === pos) break;
  s = applyAction(s, a);
}
const legal = legalPlays(s);
const faces = legal.filter((c, i) => legal.findIndex((d) => d.suit === c.suit && d.rank === c.rank) === i);
const count: Record<string, number> = {};
for (let i = 0; i < n; i++) { const a = botAction(s, s.turn!, level, createRng(1000 + i)); const k = a?.type === 'play' ? a.card : JSON.stringify(a); count[k] = (count[k] ?? 0) + 1; }
console.log(g.names[s.turn!], 'Faustregeln:', tableRules(s, s.turn!, faces).map(cardId).join(' '), level, count);
