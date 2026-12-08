/** Armut annehmen oder ablehnen? Aus Sicht des Gefragten (nur eigene Karten) und mit den echten Karten. Aufruf: <Datei> [Läufe] */
import { readFileSync } from 'node:fs';
import { type GameState, type Seat, type Card, applyAction, botAction, createGame, createRng, parseCardId, scoreGame, isTrump, createDeck, sameCard, shuffle } from '../packages/engine/src/index.ts';
import { decodeShared } from '../packages/web/src/share.ts';
const g = await decodeShared(readFileSync(process.argv[2]!, 'utf8'));
const N = Number(process.argv[3] ?? 30);
const hands0 = g.hands.map((h) => h.map(parseCardId));
let s: GameState = createGame(g.config, hands0);
let pre = 0;
for (const a of g.actions) { if (s.phase === 'armut-angebot') break; s = applyAction(s, a); pre++; }
const me = s.turn as Seat; const poor = (s.contract as { poor: Seat }).poor;
const preActs = g.actions.slice(0, pre);
function run(start: GameState, accept: boolean, seed: number): number {
  const r = createRng(seed);
  let x = applyAction(start, { type: 'armut-answer', seat: me, accept });
  while (x.phase !== 'finished') x = applyAction(x, botAction(x, (x.turn ?? 0) as Seat, 'schwer', r)!);
  if (x.result?.scoring === 'kein-spiel' || !x.parties[me]) return 0;
  const sc = x.result ?? scoreGame(x);
  return x.parties[me] === 're' ? sc.reValue : -sc.reValue;
}
const cmp = (label: string, states: GameState[]) => {
  let a = 0, b = 0;
  states.forEach((st, i) => { a += run(st, true, 50 + i); b += run(st, false, 50 + i); });
  console.log(label, 'annehmen', (a / states.length).toFixed(2), '| ablehnen', (b / states.length).toFixed(2), `(${states.length} Spiele)`);
};
// Echte Karten
const t0 = Date.now();
if (!process.env.SKIP) cmp('echte Karten:', Array.from({ length: Math.min(N, 12) }, () => s));
console.error('ms', Date.now() - t0);
// Blind: übrige Karten neu verteilen, der Arme muss wieder genau diese Armut haben
const mine = hands0[me]!;
const unseen = createDeck(true).filter((c) => !mine.some((m) => sameCard(m, c)));
const rng = createRng(Number(process.env.SEED ?? 4242));
const states: GameState[] = [];
for (let tries = 0; states.length < N && tries < 20000; tries++) {
  const pool = shuffle(unseen.slice(), rng);
  const hands: Card[][] = [0, 1, 2, 3].map((p) => (p === me ? mine.slice() : pool.splice(0, 12)));
  if (hands[poor]!.filter((c) => isTrump(c, 'karo')).length !== hands0[poor]!.filter((c) => isTrump(c, 'karo')).length) continue;
  try {
    let x = createGame(g.config, hands);
    for (const a of preActs) {
      if (a.type === 'armut-give') { x = applyAction(x, botAction(x, a.seat as Seat, 'schwer', rng)!); continue; }
      x = applyAction(x, a);
    }
    if (x.phase === 'armut-angebot' && x.turn === me) states.push(x);
  } catch { /* passt nicht */ }
}
cmp('blind (nur eigene Karten):', states);
