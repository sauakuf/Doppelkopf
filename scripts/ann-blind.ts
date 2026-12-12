/**
 * Lohnt sich die Ansage? Aus Sicht des Ansagenden: Karten der anderen passend neu verteilen, dann mit
 * und ohne die Ansage mit „schwer“ zu Ende spielen. Aufruf: <Datei> <Index der Ansage in actions> [Verteilungen]
 */
import { readFileSync } from 'node:fs';
import { type GameState, applyAction, botAction, createGame, createRng, parseCardId, scoreGame, sampleDeal, BOT_TUNING } from '../packages/engine/src/index.ts';
import { decodeShared } from '../packages/web/src/share.ts';
const g = await decodeShared(readFileSync(process.argv[2]!, 'utf8'));
const idx = Number(process.argv[3]); const N = Number(process.argv[4] ?? 60);
let s: GameState = createGame(g.config, g.hands.map((h) => h.map(parseCardId)));
for (const a of g.actions.slice(0, idx)) s = applyAction(s, a);
const ann = g.actions[idx]!;
if (ann.type !== 'announce') throw new Error('keine Ansage an dieser Stelle: ' + JSON.stringify(ann));
const seat = ann.seat;
const rng = createRng(Number(process.env.SEED ?? 7));
const res = { mit: { pts: 0, win: 0 }, ohne: { pts: 0, win: 0 } };
let n = 0;
for (let i = 0; i < N * 4 && n < N; i++) {
  const deal = sampleDeal(s, seat, rng);
  if (!deal) continue;
  n++;
  const base = { ...s, hands: deal };
  for (const k of ['mit', 'ohne'] as const) {
    let x = k === 'mit' ? applyAction(base, ann) : base;
    const r2 = createRng(500 + i);
    let first = true;
    while (x.phase === 'playing') {
      let a = botAction(x, x.turn!, 'schwer', r2)!;
      // Ohne: der Ansagende sagt an dieser Stelle nichts an.
      if (k === 'ohne' && first && x.turn === seat && a.type === 'announce') { BOT_TUNING.announce = false; a = botAction(x, seat, 'schwer', r2)!; BOT_TUNING.announce = true; }
      first = false;
      x = applyAction(x, a);
    }
    const sc = x.result ?? scoreGame(x);
    const p = x.parties[seat]!;
    res[k].pts += p === 're' ? sc.reValue : -sc.reValue;
    if (sc.winner === p) res[k].win++;
  }
}
console.log(`${g.names[seat]} (${s.parties[seat]}), ${n} Verteilungen aus seiner Sicht`);
for (const [k, o] of Object.entries(res)) console.log(`  ${k} Ansage: Punkte ${(o.pts / n).toFixed(2)}, gewonnen ${((100 * o.win) / n).toFixed(0)} %`);
