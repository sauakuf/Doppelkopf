/**
 * Misst, wie oft der Meister Soli mit geschätzter Chance `est` (`bestSolo` in packages/web/src/practice.ts) wirklich
 * gewinnt; danach ist `COUNTER_SHARE` in packages/engine/src/pimc.ts geeicht. Alle vier spielen als Meister, je Zehntel
 * der Schätzung gleich viele Spiele.
 * Aufruf: npx vite-node scripts/solo-chance.ts [Start] [Sekunden]; Ausgabe je Zeile (JSON): Gruppe, Schätzung, Sieg, Punkte.
 */
import { DEFAULT_RULES, type Seat, applyAction, botAction, createGame, createRng, dealHands, defaultConfig, soloGroup } from '../packages/engine/src/index.ts';
import { bestSolo, playOpening, practiceRules } from '../packages/web/src/practice.ts';
import { actorOf } from './lib.ts';

const [start = 1, seconds = 60] = process.argv.slice(2).map(Number);
const until = Date.now() + seconds * 1000;
const config = { ...defaultConfig(3, practiceRules(DEFAULT_RULES)), owesPflichtsolo: [false, false, false, false] as [boolean, boolean, boolean, boolean] };
const seen = Array<number>(10).fill(0);
for (let seed = start; Date.now() < until; seed++) {
  const rng = createRng(seed);
  const human = (seed % 4) as Seat;
  const g0 = createGame(config, dealHands(seed, config.rules));
  const best = bestSolo(g0, human, seed);
  if (!best) continue;
  const bin = Math.min(9, Math.floor(best.win * 10));
  if (seen[bin]! > Math.min(...seen) + 2) continue;
  let g = playOpening(g0, human, { type: 'solo', kind: best.kind }, 'profi', seed);
  if (g.contract?.type !== 'solo' || g.contract.soloist !== human) continue;
  while (g.phase !== 'finished') g = applyAction(g, botAction(g, actorOf(g), 'profi', rng)!);
  seen[bin]!++;
  console.log(JSON.stringify({ g: soloGroup(best.kind), k: best.kind, est: best.win, win: g.result!.scores[human]! > 0, pts: g.result!.scores[human] }));
}
