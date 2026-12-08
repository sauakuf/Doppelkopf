/**
 * Endspiel mit offenen Karten: Replay bis Stich N, dann für jede Karte des Spielers am Zug den
 * Minimax-Wert (Punkte für Re, dann Augen) bei bestem Spiel aller.
 * Aufruf: npx vite-node scripts/endgame.ts <Datei> <Stichnummer>
 */
import { readFileSync } from 'node:fs';
import { type GameState, applyAction, cardId, cardLabel, createGame, legalPlays, parseCardId, scoreGame } from '../packages/engine/src/index.ts';
import { decodeShared } from '../packages/web/src/share.ts';

const g = await decodeShared(readFileSync(process.argv[2]!, 'utf8'));
const at = Number(process.argv[3] ?? 10);
let s: GameState = createGame(g.config, g.hands.map((h) => h.map(parseCardId)));
for (const a of g.actions) {
  if (a.type === 'play' && s.tricks.length === at - 1 && (s.currentTrick?.plays.length ?? 0) === 0) break;
  s = applyAction(s, a);
}
const val = (x: GameState) => {
  const r = x.result ?? scoreGame(x);
  return r.reValue * 1000 + r.eyes.re;
};
function best(x: GameState): number {
  if (x.phase !== 'playing') return val(x);
  const re = x.parties[x.turn!] === 're';
  let v = re ? -Infinity : Infinity;
  const seen = new Set<string>();
  for (const c of legalPlays(x)) {
    const k = `${c.suit}-${c.rank}`;
    if (seen.has(k)) continue;
    seen.add(k);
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
