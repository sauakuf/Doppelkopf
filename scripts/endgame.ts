/**
 * Endspiel mit offenen Karten: Replay bis Stich N, dann für jede Karte des Spielers am Zug den
 * Minimax-Wert (Punkte für Re, dann Augen) bei bestem Spiel aller.
 * Aufruf: npx vite-node scripts/endgame.ts <Datei> <Stichnummer>
 */
import { type GameState, applyAction, cardId, cardLabel, distinctFaces, legalPlays, scoreGame } from '../packages/engine/src/index.ts';
import { loadShared, stateAt } from './lib.ts';

const g = await loadShared(process.argv[2]!);
const at = Number(process.argv[3] ?? 10);
const s = stateAt(g, at, 0);
const val = (x: GameState) => {
  const r = x.result ?? scoreGame(x);
  return r.reValue * 1000 + r.eyes.re;
};
function best(x: GameState): number {
  if (x.phase !== 'playing') return val(x);
  const re = x.parties[x.turn!] === 're';
  let v = re ? -Infinity : Infinity;
  for (const c of distinctFaces(legalPlays(x))) {
    const w = best(applyAction(x, { type: 'play', seat: x.turn!, card: cardId(c) }));
    v = re ? Math.max(v, w) : Math.min(v, w);
  }
  return v;
}
console.log(`Stich ${at}, am Zug: ${g.names[s.turn!]}`);
for (const c of legalPlays(s)) {
  const w = best(applyAction(s, { type: 'play', seat: s.turn!, card: cardId(c) }));
  console.log(`  ${cardLabel(c)}: Re-Punkte ${Math.round(w / 1000)}, Re-Augen ${((w % 1000) + 1000) % 1000}`);
}
