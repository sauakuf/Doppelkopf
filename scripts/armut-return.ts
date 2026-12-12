/** Armut-Rückgabe vergleichen (echte Karten): alte Regel gegen „möglichst frei werden“. Aufruf: <Datei> [Läufe] */
import { readFileSync } from 'node:fs';
import { type GameState, applyAction, botAction, createGame, createRng, parseCardId, scoreGame, cardId, armutReturnVoids, simpleBotAction } from '../packages/engine/src/index.ts';
import { decodeShared } from '../packages/web/src/share.ts';
const g = await decodeShared(readFileSync(process.argv[2]!, 'utf8'));
const N = Number(process.argv[3] ?? 20);
let s: GameState = createGame(g.config, g.hands.map((h) => h.map(parseCardId)));
for (const a of g.actions) { if (s.phase === 'armut-rueckgabe') break; s = applyAction(s, a); }
const c = s.contract as { partner: 0; cardCount: number };
const old = simpleBotAction(s, c.partner)!;
const neu = { type: 'armut-return' as const, seat: c.partner, cards: armutReturnVoids(s, s.hands[c.partner]!, c.cardCount).map(cardId) };
for (const [k, a] of [['bisher', old], ['frei werden', neu]] as const) {
  let pts = 0;
  for (let i = 0; i < N; i++) {
    let x = applyAction(s, a);
    const r = createRng(100 + i);
    while (x.phase !== 'finished') x = applyAction(x, botAction(x, (x.turn ?? 0) as 0, 'schwer', r)!);
    const sc = x.result ?? scoreGame(x);
    pts += x.parties[c.partner] === 're' ? sc.reValue : -sc.reValue;
  }
  console.log(k, JSON.stringify((a as { cards: string[] }).cards), 'Punkte für Re', (pts / N).toFixed(2));
}
