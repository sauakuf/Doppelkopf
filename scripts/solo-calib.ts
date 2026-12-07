// Kalibrierung: geschätzte Solo-Gewinnchance (soloEstimate) gegen tatsächliche Ergebnisse mit „schwer“.
import { DEFAULT_RULES, SOLO_KINDS, type Seat, applyAction, botAction, createGame, createRng, dealHands, defaultConfig, soloEstimate, soloValue, legalReservations } from '../packages/engine/src/index.ts';
const rules = { ...DEFAULT_RULES, pflichtsolo: false };
const N = Number(process.argv[2] ?? 400);
const buckets: Record<string, [number, number, number]> = {};
const t0 = Date.now();
let timeEst = 0;
for (let seed = 1; seed <= N; seed++) {
  const rng = createRng(seed);
  const hands = dealHands(seed, rules);
  const g0 = createGame(defaultConfig(3, rules), hands);
  for (const seat of [0, 1, 2, 3] as Seat[]) {
    const kinds = SOLO_KINDS.filter((k) => rules.soli[k]).map((k) => ({ k, v: soloValue(hands[seat]!, k) })).sort((a, b) => b.v - a.v);
    if (kinds[0]!.v < 6) continue;
    const s0 = performance.now();
    const est = kinds.slice(0, 3).map(({ k }) => ({ k, ...soloEstimate(g0, seat, k, 30, rng) })).sort((a, b) => b.win - a.win || b.eyes - a.eyes)[0]!;
    timeEst += performance.now() - s0;
    let g = g0;
    while (g.phase === 'reservations') { const t = g.turn!; g = applyAction(g, { type: 'declare', seat: t, reservation: t === seat ? { type: 'solo', kind: est.k } : legalReservations(g, t).find((x) => x.type === 'gesund')! }); }
    if (g.contract?.type !== 'solo') continue;
    while (g.phase !== 'finished') g = applyAction(g, botAction(g, g.turn as Seat, 'schwer', rng)!);
    const group = ['damen', 'buben', 'buben-damen', 'fleischlos', 'koehler', 'asse', 'zehnen', 'koenige', 'neunen'].includes(est.k) ? 'kurz' : 'farbe';
    const b = group + ' ' + (Math.floor(est.win * 10) / 10).toFixed(1);
    const e = (buckets[b] ??= [0, 0, 0]);
    e[0]++; if (g.result!.scores[seat]! > 0) e[1]++; e[2] += g.result!.scores[seat]!;
  }
}
for (const k of Object.keys(buckets).sort()) { const [n, w, p] = buckets[k]!; console.log(k, n, (w / n * 100).toFixed(0) + '%', (p / n).toFixed(2)); }
console.log('ms/Schätzung(3 Arten)', (timeEst / Object.values(buckets).reduce((a, b) => a + b[0], 0)).toFixed(1), 'gesamt s', (Date.now() - t0) / 1000);
