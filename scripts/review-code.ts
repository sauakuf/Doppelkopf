/** Spielanalyse („Was hätte ich besser spielen können?“) für einen geteilten Spielcode, alle Stellen mit Werten. Aufruf: npx vite-node scripts/review-code.ts <Datei> [Stichproben] */
import { readFileSync } from 'node:fs';
import { BOT_TUNING, type GameState, applyActions, cardId, cardLabel, createGame, createRng, legalPlays, parseCardId, reviewPlays, visibleSchweine } from '../packages/engine/src/index.ts';
import { pimcScores } from '../packages/engine/src/pimc.ts';
import { decodeShared } from '../packages/web/src/share.ts';
const g = await decodeShared(readFileSync(process.argv[2]!, 'utf8'));
const n = Number(process.argv[3] ?? 40);
const game = applyActions(createGame(g.config, g.hands.map((h) => h.map(parseCardId))), g.actions);
let s: GameState = createGame(g.config, g.hands.map((h) => h.map(parseCardId)));
const rng = createRng(4711);
for (const a of g.actions) {
  if (a.type === 'play' && a.seat === g.human && s.phase === 'playing') {
    const legal = legalPlays(s);
    const faces = legal.filter((c, i) => legal.findIndex((d) => d.suit === c.suit && d.rank === c.rank) === i);
    if (faces.length > 1) {
      const sc = pimcScores(visibleSchweine(s, g.human), g.human, faces, n, rng, { special: BOT_TUNING.special, careful: BOT_TUNING.careful, signals: BOT_TUNING.signals, exact: BOT_TUNING.endgame })!;
      console.log(`Stich ${s.tricks.length + 1}: gelegt ${cardLabel(parseCardId(a.card))} | ` + faces.map((c, i) => `${cardLabel(c)} ${sc[i]!.toFixed(0)}`).join(', '));
    }
  }
  s = (await import('../packages/engine/src/index.ts')).applyAction(s, a);
}

console.log(JSON.stringify(reviewPlays(game, g.human as 0, Number(process.argv[3] ?? 60))));
void cardId;
