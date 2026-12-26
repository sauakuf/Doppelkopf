/**
 * Computer für Dog messen: ganze Partien, Seite A (bei Paaren beide Partner) gegen lauter B, A reihum auf jedem Platz.
 * Aufruf: npx vite-node scripts/dog-arena.ts schwer mittel 4 100 paare 0   (A, B, Spieler, Partien, paare|allein, erste Partie)
 */
import { createRng } from '../packages/skat-engine/src/index';
import { DOG_TUNING, botAction } from '../packages/web/src/games/dog/bot';
import { type Level, applyAction, createGame } from '../packages/web/src/games/dog/engine';

const [a = 'schwer', b = 'mittel', n = '4', games = '100', mode = 'paare', from = '0'] = process.argv.slice(2);
if (process.env.TUNE) Object.assign(DOG_TUNING, JSON.parse(process.env.TUNE));
const seats = Number(n);
const teams = mode === 'paare' && (seats === 4 || seats === 6);
const sides = teams ? seats / 2 : seats;
let wins = 0;
let steps = 0;
let rounds = 0;
let slowest = 0;
let spent = 0;
let thought = 0;
for (let g = Number(from); g < Number(from) + Number(games); g++) {
  const level = (i: number) => (i % sides === g % sides ? a : b) as Level;
  let s = createGame(Array.from({ length: seats }, (_, i) => ({ name: `S${i}`, computer: true, level: level(i) })), { teams }, g * 101 + 7);
  const rng = createRng(g * 1009 + 3);
  while (s.phase !== 'finished') {
    const seat = s.phase === 'give' ? s.gives.indexOf(null) : s.turn;
    const t = performance.now();
    const action = botAction(s, seat, level(seat), rng)!;
    if (level(seat) === a) {
      const ms = performance.now() - t;
      slowest = Math.max(slowest, ms);
      spent += ms;
      thought++;
    }
    s = applyAction(s, action);
  }
  steps += s.step;
  rounds += s.round;
  if (s.winners!.some((w) => w % sides === g % sides)) wins++;
}
const N = Number(games);
const p = wins / N;
console.log(`${a} gegen ${b}, ${seats} Spieler ${teams ? 'in Paaren' : 'allein'}: ${wins}/${N} = ${(100 * p).toFixed(1)} % ± ${(100 * Math.sqrt((p * (1 - p)) / N)).toFixed(1)} (gleich stark: ${(100 / sides).toFixed(1)} %), ${(rounds / N).toFixed(1)}-mal gegeben, ${(steps / N).toFixed(0)} Aktionen je Partie, ${a}: ${(spent / thought).toFixed(1)} ms im Schnitt, langsamster Zug ${slowest.toFixed(0)} ms`);
