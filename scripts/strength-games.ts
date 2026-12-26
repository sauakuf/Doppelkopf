/**
 * Spiele zum Eichen der Einschätzung: Auf denselben Blättern sitzt jede Stufe einmal auf dem Prüfplatz, die drei
 * anderen spielen immer `Gegner`. Eine Zeile JSON je Spiel mit Punkten und Genauigkeit des Prüfplatzes.
 * Aufruf: npx vite-node scripts/strength-games.ts [Gegner] [erstes Blatt] [Schrittweite] [Blätter] > spiele.jsonl
 * Umgebung: LEVELS (Stufen, mit Komma), ACC=0 (nur Punkte)
 */
import { type BotLevel, DEFAULT_RULES, type GameState, type Seat, applyAction, botAction, choiceMoves, createGame, createRng, dealHands, defaultConfig, playsLikeMaster } from '../packages/engine/src/index.ts';
import { actorOf } from './lib.ts';

const [foe = 'mittel', from = '0', step = '1', n = '10'] = process.argv.slice(2);
const levels = (process.env.LEVELS ?? 'random,leicht,mittel,schwer,profi,gott').split(',') as BotLevel[];

function play(seed: number, seat: Seat, level: BotLevel): GameState {
  const rng = createRng(seed * 7 + 1);
  const rules = { ...DEFAULT_RULES, pflichtsolo: false };
  let s = createGame({ ...defaultConfig((seed % 4) as Seat), rules }, dealHands(seed, rules));
  while (s.phase !== 'finished') {
    const actor = actorOf(s);
    s = applyAction(s, botAction(s, actor, actor === seat ? level : (foe as BotLevel), rng)!);
  }
  return s;
}

for (let i = 0; i < Number(n); i++) {
  const seed = Number(from) + i * Number(step);
  const seat = (Math.floor(seed / 4) % 4) as Seat;
  for (const level of levels) {
    const g = play(seed, seat, level);
    if (g.result!.scoring === 'kein-spiel') continue;
    const moves = process.env.ACC === '0' ? [] : choiceMoves(g, seat);
    const own = g.actions.filter((a) => a.type === 'play' && a.seat === seat).length;
    console.log(JSON.stringify({ seed, level, foe, pts: g.result!.scores[seat], own, total: moves.length, same: moves.filter((m) => playsLikeMaster(m, seat)).length, solo: g.contract?.type === 'solo' }));
  }
}
