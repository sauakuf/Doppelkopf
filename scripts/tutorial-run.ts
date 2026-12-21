/** Übungsspiele des Tutorials durchspielen: Du folgst dem Meister, die Computer spielen ihre Stufe. Aufruf: <Spiel 1|2> [Seed] */
import { type GameState, applyAction, botAction, createRng, scoreGame } from '../packages/engine/src/index.ts';
import { hintFor, proTip, tutorialTable } from '../packages/web/src/tutorial.ts';
import { actorOf } from '../packages/web/src/useTable.ts';
const stage = Number(process.argv[2] ?? 1) as 1 | 2;
const t = tutorialTable(stage, ['A', 'B', 'C']);
const rng = createRng(Number(process.argv[3] ?? 1));
const name = (s: number) => (s === 0 ? 'Du' : ['A', 'B', 'C'][s - 1]!);
let g: GameState = t.game;
while (g.phase !== 'finished') {
  const seat = actorOf(g)!;
  if (seat === 0 && g.phase === 'playing') {
    const tip = await proTip(g, 0, async (s, x) => botAction(s, x, 'profi', rng));
    const h = hintFor(g, 0, name, stage, tip);
    console.log(`[${g.tricks.length + 1}] ${h.text}\n`);
    if (tip?.announce && stage === 2) g = applyAction(g, { type: 'announce', seat: 0, level: tip.announce });
    g = applyAction(g, { type: 'play', seat: 0, card: h.suggest! });
    continue;
  }
  if (g.phase === 'reservations' && seat === 0) { g = applyAction(g, { type: 'declare', seat: 0, reservation: { type: 'gesund' } }); continue; }
  g = applyAction(g, botAction(g, seat, 'leicht', rng)!);
}
const r = g.result ?? scoreGame(g);
console.log('Ergebnis', JSON.stringify({ eyes: r.eyes, reValue: r.reValue, ann: g.announcements }));
