/**
 * Eichung der Solo-Wahl (packages/engine/src/solo-choice.ts): Für zufällige Hände das beste Solo und das Spiel ohne Solo schätzen
 * (`gameEstimate`), dann beides mit vier Profis (weniger Stichproben) wirklich ausspielen. Hände, deren Solo mehr als 5 Punkte
 * schlechter geschätzt ist, werden nur geschätzt. Ausgabe je Hand (JSON): Schätzungen, `aS`/`aE` Punkte und Augen
 * mit Solo, `aN` Punkte ohne.
 * Aufruf: npx vite-node scripts/solo-truth.ts [Sekunden] [Start]
 */
import { DEFAULT_RULES, PROFI_TUNING, type GameState, type Reservation, type Seat, applyAction, botAction, createGame, createRng, dealHands, defaultConfig, gameEstimate, legalReservations } from '../packages/engine/src/index.ts';
import { actorOf } from './lib.ts';

const [seconds = '60', start = '1'] = process.argv.slice(2);
Object.assign(PROFI_TUNING, { samples: 60, deepSamples: 20, search: { ...PROFI_TUNING.search, refine: 0 } });
const rules = { ...DEFAULT_RULES, pflichtsolo: false };
const gesund = (s: GameState) => legalReservations(s, s.turn!).find((r) => r.type === 'gesund')!;

function finish(s: GameState, seed: number): GameState {
  for (let k = 0; s.phase !== 'finished'; k++) s = applyAction(s, botAction(s, actorOf(s), 'profi', createRng(seed * 101 + k * 7919))!);
  return s;
}

const end = Date.now() + Number(seconds) * 1000;
for (let seed = Number(start); Date.now() < end; seed++) {
  const g = createGame(defaultConfig((seed % 4) as Seat, rules), dealHands(seed, rules));
  const seat = ((seed >> 2) % 4) as Seat;
  const rng = createRng(seed);
  let s = g;
  while (s.turn !== seat) s = applyAction(s, { type: 'declare', seat: s.turn!, reservation: gesund(s) });
  const options = legalReservations(s, seat);
  const without = options.find((r) => r.type === 'hochzeit') ?? options.find((r) => r.type === 'armut') ?? options.find((r) => r.type === 'gesund')!;
  const best = options
    .flatMap((r) => (r.type === 'solo' ? [{ r, e: gameEstimate(s, seat, r.kind, 12, rng) }] : []))
    .sort((a, b) => b.e.pts - a.e.pts)
    .slice(0, 4)
    .map(({ r }) => ({ r, e: gameEstimate(s, seat, r.kind, 100, rng) }))
    .sort((a, b) => b.e.pts - a.e.pts)[0]!;
  const normal = gameEstimate(s, seat, without.type === 'hochzeit' ? 'hochzeit' : 'gesund', 100, rng);
  const row: Record<string, unknown> = { seed, kind: best.r.kind, without: without.type, solo: best.e, normal };
  if (best.e.pts - normal.pts > -5) {
    /** Alle melden: `seat` das Vorgegebene, die anderen gesund oder (mit `free`) wie Profi. */
    const declare = (own: Reservation, free: boolean) => {
      let q = g;
      for (let k = 0; q.phase === 'reservations'; k++) {
        const t = q.turn!;
        q = applyAction(q, t === seat ? { type: 'declare', seat, reservation: own } : free ? botAction(q, t, 'profi', createRng(seed * 31 + k))! : { type: 'declare', seat: t, reservation: gesund(q) });
      }
      return finish(q, seed);
    };
    const a = declare(best.r, false).result!;
    Object.assign(row, { aS: a.scores[seat], aE: a.eyes.re, aN: declare(without, true).result?.scores[seat] ?? 0 });
  }
  console.log(JSON.stringify(row));
}
