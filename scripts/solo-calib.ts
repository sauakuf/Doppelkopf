/**
 * Kalibrierung: geschätzte Solo-Gewinnchance (soloEstimate) gegen tatsächliche Ergebnisse mit „schwer“,
 * getrennt nach Solo-Gruppe. Aufruf: npx vite-node scripts/solo-calib.ts [Blätter] [Start]
 * Ausgabe je Zeile (JSON): Gruppe, Schätzung, Sieg.
 */
import { DEFAULT_RULES, SOLO_KINDS, type Seat, applyAction, botAction, createGame, createRng, dealHands, defaultConfig, soloEstimate, soloValue, legalReservations, soloGroup, type SoloKind } from '../packages/engine/src/index.ts';
const rules = { ...DEFAULT_RULES, pflichtsolo: false };
const N = Number(process.argv[2] ?? 400);
const start = Number(process.argv[3] ?? 1);
for (let seed = start; seed < start + N; seed++) {
  const rng = createRng(seed);
  const hands = dealHands(seed, rules);
  const g0 = createGame(defaultConfig(3, rules), hands);
  for (const seat of [0, 1, 2, 3] as Seat[]) {
    // KURZ=1: nur Buben- und Damensoli mit mindestens 4 Buben bzw. Damen.
    let kind: SoloKind;
    if (process.env.KURZ) {
      const nB = hands[seat]!.filter((c) => c.rank === 'B').length;
      const nD = hands[seat]!.filter((c) => c.rank === 'D').length;
      if (Math.max(nB, nD) < 4) continue;
      kind = nB >= nD ? 'buben' : 'damen';
    } else {
      const kinds = SOLO_KINDS.filter((k) => rules.soli[k]).map((k) => ({ k, v: soloValue(hands[seat]!, k) })).sort((a, b) => b.v - a.v).slice(0, 3);
      if (kinds[0]!.v < 6) continue;
      kind = kinds[Math.floor(rng() * kinds.length)]!.k;
    }
    const est = soloEstimate(g0, seat, kind, 30, rng);
    let g = g0;
    while (g.phase === 'reservations') { const t = g.turn!; g = applyAction(g, { type: 'declare', seat: t, reservation: t === seat ? { type: 'solo', kind } : legalReservations(g, t).find((x) => x.type === 'gesund')! }); }
    if (g.contract?.type !== 'solo') continue;
    while (g.phase !== 'finished') g = applyAction(g, botAction(g, g.turn as Seat, 'schwer', rng)!);
    console.log(JSON.stringify({ g: soloGroup(kind), k: kind, est: +est.win.toFixed(3), eyes: +est.eyes.toFixed(1), win: g.result!.scores[seat]! > 0, pts: g.result!.scores[seat] }));
  }
}
