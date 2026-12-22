/**
 * Doppelspiele zu fünft: Jede Verteilung einmal nur mit der Vergleichsstufe, dann mit der Teststufe auf jedem Platz.
 * Ausgabe: Punkte je Spiel, die die Teststufe im Vergleich zum Schnitt der anderen mehr holt.
 *   npx esbuild bench/five-duplicate.ts --bundle --platform=node --format=esm --outfile=/tmp/five.mjs
 *   node /tmp/five.mjs geber|alle|partner profi schwer 0 300
 */
import { ISKO_RULES, type SkatBotLevel, applyAction, createGame, createRng, dealCards, defaultConfig, skatBotAction } from '../src/index.js';

const [mode, test, base, from, to] = process.argv.slice(2) as [string, SkatBotLevel, SkatBotLevel, string, string];
const variant = mode === 'geber' ? 'fuenf-geber-setzt-aus' : 'fuenf-alle-spielen';
const rules = { ...ISKO_RULES, partner: mode === 'partner' };
const diffs: number[] = [];

function play(deal: number, tested: number): number[] {
  const { hands, skat } = dealCards(deal, variant);
  const n = hands.length;
  let s = createGame({ ...defaultConfig(0, rules), dealer: deal % n, tableSize: 5, variant }, hands, skat);
  const rng = createRng(deal * 31);
  while (s.phase !== 'finished') s = applyAction(s, skatBotAction(s, s.turn!, s.turn === tested ? test : base, rng)!);
  return s.result!.scores;
}
const relative = (xs: readonly number[], s: number) => xs[s]! - (xs.reduce((a, b) => a + b, 0) - xs[s]!) / (xs.length - 1);
for (let deal = Number(from); deal < Number(to); deal++) {
  const b = play(deal, -1);
  b.forEach((_, s) => diffs.push(relative(play(deal, s), s) - relative(b, s)));
}
const mean = diffs.reduce((a, b) => a + b, 0) / diffs.length;
const se = Math.sqrt(diffs.reduce((a, b) => a + (b - mean) ** 2, 0)) / diffs.length;
console.log(`${mode}: ${test} gegen ${base}, ${diffs.length} Spiele, ${mean.toFixed(1)} ± ${se.toFixed(1)}`);
