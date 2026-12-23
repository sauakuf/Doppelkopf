/**
 * Computer für Schafkopf messen: zwei A gegen zwei B, jedes Blatt in allen sechs Sitzverteilungen.
 * Aufruf: npx vite-node scripts/schafkopf-arena.ts profi schwer 40 0   (A, B, Blätter, erstes Blatt)
 * RUF=1 gibt ein Rufspiel vor: Es spielt, wer die meisten Trümpfe hat (weniger Streuung als mit Soli).
 * BID=mittel lässt alle gleich ansagen (misst nur das Ausspielen), RAMSCH=1 spielt nach viermal „weiter“ Ramsch,
 * TUNE='{"play":80}' ändert die Stellschrauben von A.
 */
import { createRng } from '../packages/core/src/index.js';
import { type SchafkopfLevel, DEFAULT_RULES, SCHAFKOPF_TUNING, SEATS, type GameAction, type GameState, applyAction, createGame, dealCards, defaultConfig, isTrump, legalDeclarations, schafkopfBotAction } from '../packages/schafkopf-engine/src/index.js';

const [a = 'profi', b = 'schwer', deals = '40', from = '0'] = process.argv.slice(2) as [SchafkopfLevel, SchafkopfLevel, string, string];
if (process.env.TUNE) Object.assign(SCHAFKOPF_TUNING[a], JSON.parse(process.env.TUNE));
const bid = process.env.BID as SchafkopfLevel | undefined;
const rules = { ...DEFAULT_RULES, allPass: process.env.RAMSCH ? ('ramsch' as const) : ('neu' as const) };
/** Wer die meisten Trümpfe hat und rufen kann, ruft. */
function ruf(g: GameState): GameAction {
  const seat = g.turn!;
  const calls = (s: number) => legalDeclarations({ ...g, turn: s, contract: null, declarer: null }).filter((c) => c.type === 'ruf');
  const count = (s: number) => (calls(s).length ? g.hands[s]!.filter((c) => isTrump(c, 'herz')).length + s / 10 : 0);
  const best = Math.max(...SEATS.map(count));
  return best && count(seat) === best ? { type: 'declare', seat, contract: calls(seat)[0]! } : { type: 'pass', seat };
}

const diffs: number[] = [];
const time = { sum: 0, moves: 0, max: 0 };
for (let n = Number(from) + 1; n <= Number(from) + Number(deals); n++) {
  let sum = 0;
  for (const team of [[0, 1], [0, 2], [0, 3], [2, 3], [1, 3], [1, 2]]) {
    let g = createGame(defaultConfig(n % 4, rules), dealCards(n + 9000));
    for (let i = 0; g.phase !== 'finished'; i++) {
      const mine = team.includes(g.turn!);
      const level = g.phase === 'bidding' && bid ? bid : mine ? a : b;
      const t = performance.now();
      const move = g.phase === 'bidding' && process.env.RUF ? ruf(g) : schafkopfBotAction(g, g.turn!, level, createRng(n * 1000 + i))!;
      if (mine && level === a) {
        const ms = performance.now() - t;
        time.sum += ms;
        time.moves++;
        time.max = Math.max(time.max, ms);
      }
      g = applyAction(g, move);
    }
    // Die Summe aller Punkte ist 0: Die zwei A haben zusammen das, was den zwei B fehlt.
    sum += SEATS.reduce((x, s) => x + (team.includes(s) ? g.result!.scores[s]! / 2 : 0), 0);
  }
  diffs.push(sum / 6);
}
const c = diffs.length;
const mean = diffs.reduce((x, y) => x + y, 0) / c;
const err = Math.sqrt(diffs.reduce((x, y) => x + (y - mean) ** 2, 0)) / c;
console.log(`${a} gegen ${b}: ${mean.toFixed(2)} ± ${err.toFixed(2)} Punkte je Spieler und Spiel, ${(time.sum / Math.max(1, time.moves)).toFixed(0)} ms je Zug, höchstens ${time.max.toFixed(0)}`);
