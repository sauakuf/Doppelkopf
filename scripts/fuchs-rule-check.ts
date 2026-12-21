/**
 * Wirkung der Fuchs-Faustregeln dort, wo sie greifen: Profi spielt ganze Spiele (alle vier Sitze). An jeder
 * Stelle, an der eine Fuchs-Regel (fuchsSafe, fuchsSmear, fuchsPenult, noFuchsLead) die Karte von Profi ändert,
 * werden beide Karten je R-mal mit Profi zu Ende gespielt und die Spielpunkte der eigenen Partei verglichen.
 * Aufruf: npx vite-node scripts/fuchs-rule-check.ts [Blätter] [Start] [R]
 */
import { DEFAULT_RULES, PROFI_TUNING, type GameState, type Seat, applyAction, botAction, cardId, createGame, createRng, dealHands, defaultConfig } from '../packages/engine/src/index.ts';

const [n = '50', start = '0', reps = '3'] = process.argv.slice(2);
const rules = { ...DEFAULT_RULES, pflichtsolo: false };
const FUCHS = ['fuchsSafe', 'fuchsSmear', 'fuchsPenult', 'noFuchsLead'];
// Vergleich: Profi mit Fuchs-Regeln (BASE_OFF) gegen Profi ohne (heute Standard).
const BASE_OFF = PROFI_TUNING.rulesOff.filter((r) => !FUCHS.includes(r));

function act(s: GameState, seat: Seat, rng: () => number, noFuchs = false) {
  PROFI_TUNING.rulesOff = noFuchs ? [...BASE_OFF, ...FUCHS] : BASE_OFF;
  try {
    return botAction(s, seat, 'profi', rng)!;
  } finally {
    PROFI_TUNING.rulesOff = BASE_OFF;
  }
}
const actor = (s: GameState) => (s.turn ?? (s.contract?.type === 'armut' ? (s.phase === 'armut-geben' ? s.contract.poor : s.contract.partner) : 0)) as Seat;
function finish(s: GameState, rng: () => number): GameState {
  while (s.phase !== 'finished') s = applyAction(s, act(s, actor(s), rng));
  return s;
}

const out: { seed: number; trick: number; withRule: string; without: string; diff: number; eyesDiff: number }[] = [];
let decisions = 0;
for (let d = 0; d < Number(n); d++) {
  const seed = Number(start) + d + 1;
  const rng = createRng(seed * 13 + 5);
  let s = createGame({ ...defaultConfig((seed % 4) as Seat), rules }, dealHands(seed, rules));
  while (s.phase !== 'finished') {
    const seat = actor(s);
    const k = Math.floor(rng() * 1e9);
    const a = act(s, seat, createRng(k));
    if (s.phase === 'playing' && a.type === 'play' && s.contract?.type !== 'solo' && s.hands[seat]!.some((c) => c.suit === 'karo' && c.rank === 'A')) {
      decisions++;
      // Gleicher Zufall wie bei a: Unterschiede kommen nur von den Fuchs-Regeln.
      const b = act(s, seat, createRng(k), true);
      if (b.type === 'play' && b.card.slice(0, -2) !== a.card.slice(0, -2)) {
        let diff = 0;
        let eyesDiff = 0;
        for (let r = 0; r < Number(reps); r++) {
          const ga = finish(applyAction(s, a), createRng(seed * 1000 + r));
          const gb = finish(applyAction(s, b), createRng(seed * 1000 + r));
          diff += (gb.result!.scores[seat]! - ga.result!.scores[seat]!) / Number(reps);
          const pa = ga.parties[seat]!, pb = gb.parties[seat]!;
          eyesDiff += (gb.result!.eyes[pb] - ga.result!.eyes[pa]) / Number(reps);
        }
        out.push({ seed, trick: s.tricks.length + 1, withRule: a.card, without: b.card, diff, eyesDiff });
      }
    }
    s = applyAction(s, a);
  }
}
const m = out.reduce((x, o) => x + o.diff, 0) / (out.length || 1);
const sd = Math.sqrt(out.reduce((x, o) => x + (o.diff - m) ** 2, 0) / Math.max(1, out.length - 1));
console.log(JSON.stringify({ deals: Number(n), decisions, changed: out.length, sum: out.reduce((x, o) => x + o.diff, 0), sumsq: out.reduce((x, o) => x + o.diff ** 2, 0), mean: m, se: sd / Math.sqrt(out.length || 1), items: out }));
