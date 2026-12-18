/**
 * Misst „profi“ gegen eine andere Stufe im Duplikat: Jedes Blatt wird zweimal gespielt, Sitz 0/2 und 1/3
 * tauschen die Stufen. Ausgabe als JSON-Zeile (für scripts/profi-run.sh, das mehrere Prozesse zusammenfasst).
 * Aufruf: npx vite-node scripts/profi-arena.ts [A] [B] [Blätter] [Start]
 * Umgebung: PROFI_A / PROFI_B (JSON, Stellschrauben von PROFI_TUNING je Seite).
 * ONE=1: A sitzt allein unter drei B (jeder Sitz einmal), verglichen mit demselben Blatt nur mit B.
 */
import { DEFAULT_RULES, GOTT_TUNING, PROFI_TUNING, type BotLevel, type GameState, type Seat, applyAction, botAction, createGame, createRng, dealHands, defaultConfig } from '../packages/engine/src/index.ts';

const [a = 'profi', b = 'schwer', n = '100', start = '0'] = process.argv.slice(2);
const rules = { ...DEFAULT_RULES, pflichtsolo: false };
const BASE = { ...PROFI_TUNING };
const SIDE = { A: JSON.parse(process.env.PROFI_A ?? '{}'), B: JSON.parse(process.env.PROFI_B ?? '{}') };
// Stellschrauben für „gott“ (nur Seite A): PROFI_A='{"gott":{"depth":1}}'.
if (SIDE.A.gott) Object.assign(GOTT_TUNING, SIDE.A.gott);

function play(seed: number, levels: BotLevel[], sideOf: (s: Seat) => 'A' | 'B'): GameState {
  const rng = createRng(seed * 7 + 1);
  const cfg = { ...defaultConfig((seed % 4) as Seat), rules };
  let s = createGame(cfg, dealHands(seed, rules));
  let guard = 0;
  while (s.phase !== 'finished' && guard++ < 500) {
    const actor = (s.turn ?? (s.contract?.type === 'armut' ? (s.phase === 'armut-geben' ? s.contract.poor : s.contract.partner) : 0)) as Seat;
    Object.assign(PROFI_TUNING, BASE, SIDE[sideOf(actor)]);
    const act = botAction(s, actor, levels[actor]!, rng);
    if (!act) throw new Error('keine Aktion ' + s.phase);
    s = applyAction(s, act);
  }
  return s;
}

const diffs: number[] = [];
const stats = { soliA: 0, soliB: 0, annA: 0, annB: 0, absA: 0, absB: 0, eyesA: 0 };
const t0 = Date.now();
for (let d = 0; d < Number(n); d++) {
  const seed = Number(start) + d + 1;
  let sumA = 0;
  if (process.env.ONE) {
    const base = play(seed, [b, b, b, b] as BotLevel[], () => 'B').result!.scores;
    for (const k of [0, 1, 2, 3] as Seat[]) {
      const s = play(seed, [0, 1, 2, 3].map((x) => (x === k ? a : b)) as BotLevel[], (x) => (x === k ? 'A' : 'B'));
      sumA += s.result!.scores[k]! - base[k]!;
    }
    diffs.push(sumA / 4);
    continue;
  }
  for (const swap of [false, true]) {
    const sideOf = (seat: Seat) => ((seat % 2 === 0) !== swap ? 'A' : 'B');
    const levels = [0, 1, 2, 3].map((x) => (sideOf(x as Seat) === 'A' ? a : b)) as BotLevel[];
    const s = play(seed, levels, sideOf);
    s.result!.scores.forEach((p, seat) => {
      if (sideOf(seat as Seat) === 'A') sumA += p;
    });
    const c = s.contract!;
    if (c.type === 'solo') stats[sideOf(c.soloist) === 'A' ? 'soliA' : 'soliB']++;
    for (const x of s.announcements) {
      const side = sideOf(x.seat);
      if (x.level === 're-kontra') stats[side === 'A' ? 'annA' : 'annB']++;
      else stats[side === 'A' ? 'absA' : 'absB']++;
    }
  }
  diffs.push(sumA / 4);
}
console.log(JSON.stringify({ a, b, n: diffs.length, sum: diffs.reduce((x, y) => x + y, 0), sumsq: diffs.reduce((x, y) => x + y * y, 0), stats, ms: Date.now() - t0 }));
