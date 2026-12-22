/** Faustregel-Auswahl und Wahl einer Stufe an einer Stelle. Aufruf: <Datei> <Stich> <Position> [Stufe] [Läufe] */
import { type BotLevel, botAction, cardId, createRng, distinctFaces, legalPlays, tableRules } from '../packages/engine/src/index.ts';
import { loadShared, stateAt } from './lib.ts';

const [file, trick, pos, level = 'schwer', runs = '10'] = process.argv.slice(2);
const g = await loadShared(file!);
const s = stateAt(g, Number(trick), Number(pos));
const seat = s.turn!;
const count: Record<string, number> = {};
for (let i = 0; i < Number(runs); i++) {
  const a = botAction(s, seat, level as BotLevel, createRng(1000 + i));
  const k = a?.type === 'play' ? a.card : JSON.stringify(a);
  count[k] = (count[k] ?? 0) + 1;
}
console.log(g.names[seat], 'Faustregeln:', tableRules(s, seat, distinctFaces(legalPlays(s))).map(cardId).join(' '), level, count);
