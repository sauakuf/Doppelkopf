/**
 * Doppelspiele zum Messen der Computerstärke: Jede Kartenverteilung wird einmal nur mit der Vergleichsstufe
 * und dann mit der Teststufe auf jedem der drei Plätze gespielt. Ausgabe: Punkte (Seeger-Fabian) je Spiel,
 * die die Teststufe auf ihrem Platz mehr holt.
 *
 *   npx esbuild bench/duplicate.ts --bundle --platform=node --format=esm --outfile=/tmp/dup.mjs
 *   node /tmp/dup.mjs schwer mittel 0 300
 */
import { ISKO_RULES, applyAction, createGame, createRng, dealCards, defaultConfig, skatBotAction, type SkatBotLevel, type GameState } from '../src/index.js';

function play(seed: number, levels: SkatBotLevel[]): GameState {
  const rng = createRng(seed * 7919 + 1);
  const { hands, skat } = dealCards(seed);
  let s = createGame(defaultConfig((seed % 3) as 0 | 1 | 2, ISKO_RULES), hands, skat);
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
let diff = 0, sq = 0, cnt = 0, soloT = 0, soloB = 0, wonT = 0, wonB = 0;
const t0 = Date.now();
for (let d = n0; d < n1; d++) {
  const B = play(d, [base, base, base]);
  for (const s of [0, 1, 2]) {
    const lv = [base, base, base]; lv[s] = test;
    const A = play(d, lv);
    const x = A.result!.scores[s]! - B.result!.scores[s]!;
    diff += x; sq += x * x; cnt++;
    if (A.result!.soloist === s) { soloT++; if (A.result!.won) wonT++; }
    if (B.result!.soloist === s) { soloB++; if (B.result!.won) wonB++; }
  }
}
const mean = diff / cnt, sd = Math.sqrt(sq / cnt - mean * mean);
console.log(JSON.stringify({ test, base, games: cnt, meanPerGame: +mean.toFixed(2), se: +(sd / Math.sqrt(cnt)).toFixed(2), soloT, wonT, soloB, wonB, sec: (Date.now() - t0) / 1000 }));
