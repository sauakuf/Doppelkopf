// Sucht Beispielhände nahe der Solo-Schwelle und misst, wie oft Schwer das Solo gewinnt.
import { DEFAULT_RULES, SOLO_KINDS, type Card, type Seat, type SoloKind, applyAction, botAction, cardId, createDeck, createGame, createRng, dealHands, defaultConfig, soloValue, sortHand, legalReservations } from '../packages/engine/src/index.ts';
const rules = { ...DEFAULT_RULES, pflichtsolo: false };
const want: SoloKind[] = (process.argv[2] ?? 'damen,kreuz,buben,herz,fleischlos').split(',') as SoloKind[];
const N = Number(process.argv[3] ?? 200);
const best = (h: Card[]) => SOLO_KINDS.filter((k) => rules.soli[k]).map((k) => ({ k, v: soloValue(h, k) })).sort((a, b) => b.v - a.v)[0]!;
function winRate(hand: Card[], kind: SoloKind, seat: Seat): number {
  let wins = 0;
  const rest = createDeck(true).filter((c) => !hand.some((h) => cardId(h) === cardId(c)));
  for (let i = 0; i < N; i++) {
    const rng = createRng(1000 + i);
    const r = rest.slice();
    for (let j = r.length - 1; j > 0; j--) { const k = Math.floor(rng() * (j + 1)); [r[j], r[k]] = [r[k]!, r[j]!]; }
    const hands: Card[][] = [];
    let p = 0;
    for (let s = 0; s < 4; s++) hands.push(s === seat ? hand : r.slice(p, (p += 12)));
    let g = createGame(defaultConfig(3, rules), hands);
    while (g.phase === 'reservations') { const t = g.turn!; g = applyAction(g, { type: 'declare', seat: t, reservation: t === seat ? { type: 'solo', kind } : legalReservations(g, t).find((x) => x.type === 'gesund') ?? { type: 'gesund' } }); }
    if (g.contract?.type !== 'solo' || g.contract.soloist !== seat) continue;
    while (g.phase !== 'finished') { const a = botAction(g, g.turn as Seat, 'schwer', rng); g = applyAction(g, a!); }
    if (g.result!.scores[seat]! > 0) wins++;
  }
  return wins / N;
}
const out: unknown[] = [];
for (const kind of want) {
  for (let seed = 1; seed < 5000; seed++) {
    const h = dealHands(seed, rules)[seed % 4]!;
    const b0 = best(h);
    const b = { k: kind, v: soloValue(h, kind) };
    if (b.v < b0.v - 0.5 || b.v < Number(process.env.LO ?? 8.6) || b.v > Number(process.env.HI ?? 10.4)) continue;
    const seat = 0 as Seat;
    const w = winRate(h, kind, seat);
    out.push({ kind, value: +b.v.toFixed(2), win: w, cards: sortHand(h, kind).map(cardId) });
    break;
  }
}
console.log(JSON.stringify(out));
