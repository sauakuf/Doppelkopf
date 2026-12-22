/** Spielanalyse („Was hätte ich besser spielen können?“) für einen geteilten Spielcode, alle Stellen mit Werten. Aufruf: npx vite-node scripts/review-code.ts <Datei> [Stichproben] */
import { BOT_TUNING, applyAction, applyActions, cardLabel, createRng, distinctFaces, legalPlays, parseCardId, reviewPlays, visibleSchweine } from '../packages/engine/src/index.ts';
import { EXACT_TRICKS, pimcScores } from '../packages/engine/src/pimc.ts';
import { loadShared, startOf } from './lib.ts';

const g = await loadShared(process.argv[2]!);
const n = Number(process.argv[3] ?? 40);
const game = applyActions(startOf(g), g.actions);
let s = startOf(g);
const rng = createRng(4711);
for (const a of g.actions) {
  if (a.type === 'play' && a.seat === g.human && s.phase === 'playing') {
    const faces = distinctFaces(legalPlays(s));
    if (faces.length > 1) {
      const sc = pimcScores(visibleSchweine(s, g.human), g.human, faces, n, rng, { special: BOT_TUNING.special, signals: BOT_TUNING.signals, exactTricks: EXACT_TRICKS })!;
      console.log(`Stich ${s.tricks.length + 1}: gelegt ${cardLabel(parseCardId(a.card))} | ` + faces.map((c, i) => `${cardLabel(c)} ${sc[i]!.toFixed(0)}`).join(', '));
    }
  }
  s = applyAction(s, a);
}
console.log(JSON.stringify(reviewPlays(game, g.human, Number(process.argv[3] ?? 60))));
