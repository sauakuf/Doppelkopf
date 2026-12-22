/**
 * Doppelspiele zum Messen der Computerstärke: Jede Kartenverteilung wird einmal nur mit der Vergleichsstufe
 * und dann mit der Teststufe auf jedem der drei Plätze gespielt. Ausgabe: Punkte (Seeger-Fabian) je Spiel,
 * die die Teststufe auf ihrem Platz mehr holt (`own`), und dasselbe im Vergleich zum Schnitt der beiden anderen
 * (`relative`): Danach entscheidet sich, wer die Liste gewinnt, denn auch die Gegner punkten.
 *
 *   npx esbuild bench/duplicate.ts --bundle --platform=node --format=esm --outfile=/tmp/dup.mjs
 *   node /tmp/dup.mjs profi schwer 0 300          (dazu `kneipe` für Kneipenregeln mit Kontra und Ramsch)
 */
import { ISKO_RULES, KNEIPE_RULES, applyAction, createGame, createRng, dealCards, defaultConfig, skatBotAction, type SkatBotLevel, type GameState } from '../src/index.js';

const RULES = process.argv[6] === 'kneipe' ? KNEIPE_RULES : ISKO_RULES;
function play(seed: number, levels: SkatBotLevel[]): GameState {
  const rng = createRng(seed * 7919 + 1);
  const { hands, skat } = dealCards(seed);
  let s = createGame(defaultConfig((seed % 3) as 0 | 1 | 2, RULES), hands, skat);
  for (let i = 0; s.phase !== 'finished'; i++) {
    if (i > 300) throw new Error('loop');
    let a = null;
    for (const seat of [0, 1, 2] as const) { if (s.turn !== seat && s.phase === 'playing') { const k = skatBotAction(s, seat, levels[seat]!, rng); if (k && k.type === 'kontra') { a = k; break; } } }
    a ??= skatBotAction(s, s.turn as 0 | 1 | 2, levels[s.turn!]!, rng);
    s = applyAction(s, a!);
  }
  return s;
}
const [test, base, n0, n1] = [process.argv[2] as SkatBotLevel, process.argv[3] as SkatBotLevel, +process.argv[4]!, +process.argv[5]!];
const relative = (scores: readonly number[], s: number) => scores[s]! - (scores[(s + 1) % 3]! + scores[(s + 2) % 3]!) / 2;
let rel = 0, relSq = 0;
let diff = 0, sq = 0, cnt = 0, soloT = 0, soloB = 0, wonT = 0, wonB = 0;
const t0 = Date.now();
for (let d = n0; d < n1; d++) {
  const B = play(d, [base, base, base]);
  for (const s of [0, 1, 2]) {
    const lv = [base, base, base]; lv[s] = test;
    const A = play(d, lv);
    const x = A.result!.scores[s]! - B.result!.scores[s]!;
    diff += x; sq += x * x; cnt++;
    const r = relative(A.result!.scores, s) - relative(B.result!.scores, s);
    rel += r; relSq += r * r;
    if (A.result!.soloist === s) { soloT++; if (A.result!.won) wonT++; }
    if (B.result!.soloist === s) { soloB++; if (B.result!.won) wonB++; }
  }
}
const stat = (sum: number, squares: number) => ({ mean: +(sum / cnt).toFixed(2), se: +Math.sqrt((squares / cnt - (sum / cnt) ** 2) / cnt).toFixed(2) });
console.log(JSON.stringify({ test, base, games: cnt, own: stat(diff, sq), relative: stat(rel, relSq), soloT, wonT, soloB, wonB, sec: (Date.now() - t0) / 1000 }));
