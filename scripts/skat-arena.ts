// Bot-Arena für Skat: npx vite-node scripts/skat-arena.ts mittel leicht 100 (Duplikat, Punkte je Spieler und Spiel)
import { ISKO_RULES, applyAction, createGame, createRng, dealCards, defaultConfig, skatBotAction, type SkatBotLevel, type Seat } from '../packages/skat-engine/src/index.js';
const [A, B, N] = [process.argv[2] as SkatBotLevel, process.argv[3] as SkatBotLevel, Number(process.argv[4] ?? 200)];
let ptsA = 0, ptsB = 0, games = 0, soloWins = 0, solos = 0, passed = 0; const kinds: Record<string, number> = {};
const t0 = Date.now();
for (let seed = 1; seed <= N; seed++) {
  // Duplikat: Sitz 0 = A, Rest B; und umgekehrt
  for (const aSeat of [0, 1, 2] as Seat[]) {
    const lv = (s: Seat) => (s === aSeat ? A : B);
    const { hands, skat } = dealCards(seed);
    let g = createGame(defaultConfig(2, ISKO_RULES), hands, skat);
    const rng = createRng(seed * 13 + aSeat);
    while (g.phase !== 'finished') g = applyAction(g, skatBotAction(g, g.turn!, lv(g.turn!), rng)!);
    const r = g.result!;
    if (r.type === 'eingepasst') { passed++; continue; }
    games++; solos++; if (r.won) soloWins++;
    kinds[r.declaration!.kind] = (kinds[r.declaration!.kind] ?? 0) + 1;
    r.scores.forEach((p, s) => { if (s === aSeat) ptsA += p; else ptsB += p / 2; });
  }
}
console.log({ A, B, games, passed, soloWinRate: (soloWins / solos).toFixed(2), perGameA: (ptsA / (N*3)).toFixed(1), perGameB: (ptsB / (N*3)).toFixed(1), kinds, ms: Date.now() - t0 });
