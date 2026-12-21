/**
 * Profi mit und ohne Fuchs-Regeln, mit festem Zufall je Entscheidung: Greift keine Fuchs-Regel,
 * verlaufen beide Spiele gleich und der Unterschied ist genau 0. So zählen nur die Blätter, in denen die Regel
 * wirklich etwas ändert. Aufruf: npx vite-node scripts/fuchs-rule-arena.ts [Blätter] [Start]
 */
import { DEFAULT_RULES, PROFI_TUNING, type GameState, type Seat, applyAction, botAction, createGame, createRng, dealHands, defaultConfig } from '../packages/engine/src/index.ts';

const [n = '50', start = '0'] = process.argv.slice(2);
const rules = { ...DEFAULT_RULES, pflichtsolo: false };
const FUCHS = (process.env.RULES ?? 'fuchsSafe,fuchsSmear,fuchsPenult,noFuchsLead').split(',');
// Vergleich: Profi mit Fuchs-Regeln (BASE_OFF) gegen Profi ohne (heute Standard).
const BASE_OFF = PROFI_TUNING.rulesOff.filter((r) => !FUCHS.includes(r));
const actor = (s: GameState) => (s.turn ?? (s.contract?.type === 'armut' ? (s.phase === 'armut-geben' ? s.contract.poor : s.contract.partner) : 0)) as Seat;

function play(seed: number, offSeat: (s: Seat) => boolean): GameState {
  let s = createGame({ ...defaultConfig((seed % 4) as Seat), rules }, dealHands(seed, rules));
  while (s.phase !== 'finished') {
    const seat = actor(s);
    PROFI_TUNING.rulesOff = offSeat(seat) ? [...BASE_OFF, ...FUCHS] : BASE_OFF;
    const a = botAction(s, seat, 'profi', createRng(seed * 1009 + s.actions.length * 7919 + seat));
    PROFI_TUNING.rulesOff = BASE_OFF;
    s = applyAction(s, a!);
  }
  return s;
}

// Ein Spieler ohne Fuchs-Regeln unter drei normalen (jeder Sitz mit Fuchs einmal), verglichen mit demselben
// Blatt nur mit normalen. Die Parteien wechseln mit den Karten, darum nicht im Duplikat 2 gegen 2: Dort heben
// sich Vorteile auf, sobald ein Spieler ohne Regeln mit einem normalen zusammenspielt.
const diffs: number[] = [];
for (let d = 0; d < Number(n); d++) {
  const seed = Number(start) + d + 1;
  const hands = dealHands(seed, rules);
  const base = play(seed, () => false).result!.scores;
  for (const k of [0, 1, 2, 3] as Seat[]) {
    if (!hands[k]!.some((c) => c.suit === 'karo' && c.rank === 'A')) {
      diffs.push(0);
      continue;
    }
    diffs.push(play(seed, (x) => x === k).result!.scores[k]! - base[k]!);
  }
}
console.log(JSON.stringify({ n: diffs.length, sum: diffs.reduce((a, b) => a + b, 0), sumsq: diffs.reduce((a, b) => a + b * b, 0), nonzero: diffs.filter((x) => x !== 0).length, nzSum: diffs.filter((x) => x !== 0).reduce((a, b) => a + b, 0), diffs }));
