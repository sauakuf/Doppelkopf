/** Lohnt sich Armut annehmen? Zufällige Blätter mit Armut, Annehmen gegen Ablehnen für den ersten Gefragten, nach Trumpfzahl. Aufruf: [Blätter] */
import { type GameState, type Seat, applyAction, botAction, createGame, createRng, dealHands, defaultConfig, isTrump, legalReservations, scoreGame } from '../packages/engine/src/index.ts';
const N = Number(process.argv[2] ?? 100);
const rng = createRng(Number(process.env.SEED ?? 1));
const buckets: Record<string, { n: number; acc: number; ref: number; accWin: number }> = {};
let found = 0;
for (let seed = 1; found < N && seed < 200000; seed++) {
  let s: GameState = createGame(defaultConfig((seed % 4) as Seat), dealHands(seed));
  // Alle gesund außer einem Armen
  let poor: Seat | null = null;
  for (const seat of [0, 1, 2, 3] as Seat[]) if (poor === null && legalReservations(s, seat).some((r) => r.type === 'armut')) poor = seat;
  if (poor === null) continue;
  try {
    while (s.phase === 'reservations') {
      const t = s.turn!;
      s = applyAction(s, { type: 'declare', seat: t, reservation: t === poor ? { type: 'armut' } : { type: 'gesund' } });
    }
    while (s.phase === 'armut-geben') s = applyAction(s, botAction(s, s.turn!, 'schwer', rng)!);
  } catch { continue; }
  if (s.phase !== 'armut-angebot') continue;
  found++;
  const me = s.turn as Seat;
  const trumps = s.hands[me]!.filter((c) => isTrump(c, 'karo')).length;
  const run = (accept: boolean, sd: number) => {
    const r = createRng(sd);
    let x = applyAction(s, { type: 'armut-answer', seat: me, accept });
    while (x.phase !== 'finished') x = applyAction(x, botAction(x, (x.turn ?? 0) as Seat, 'schwer', r)!);
    if (x.result?.scoring === 'kein-spiel' || !x.parties[me]) return { pts: 0, won: false };
    const sc = x.result ?? scoreGame(x);
    return { pts: x.parties[me] === 're' ? sc.reValue : -sc.reValue, won: sc.winner === x.parties[me] };
  };
  const a = run(true, seed); const b = run(false, seed);
  const k = trumps <= 4 ? '≤4' : trumps >= 8 ? '≥8' : String(trumps);
  const o = (buckets[k] ??= { n: 0, acc: 0, ref: 0, accWin: 0 });
  o.n++; o.acc += a.pts; o.ref += b.pts; if (a.won) o.accWin++;
}
for (const k of ['≤4', '5', '6', '7', '≥8']) {
  const o = buckets[k]; if (!o) continue;
  console.log(`Trümpfe ${k}: ${o.n} Blätter · annehmen ${(o.acc / o.n).toFixed(2)} (Armut-Paar gewinnt ${Math.round((100 * o.accWin) / o.n)} %) · ablehnen ${(o.ref / o.n).toFixed(2)}`);
}
