/**
 * Misst `soloPlan` (Solist plant beim Ausspielen seine nächsten Anspiele mit): zufällige Blätter mit einem
 * umkämpften Solo auf Sitz 0, je einmal ohne und mit Planung gespielt, Gegner immer gleich.
 * Ergebnis (schwer, 422 Blätter): +0,13 ± 0,31 Punkte und +1,1 ± 1,2 Augen je Solo, also im Rahmen des Zufalls.
 * Aufruf: npx vite-node scripts/solo-plan-arena.ts [Stufe] [Sekunden] [erstes Blatt]
 */
import { BOT_TUNING, DEFAULT_RULES, type BotLevel, type GameState, type Seat, type SoloKind, applyAction, botAction, createGame, createRng, dealHands, defaultConfig, legalReservations, soloEstimate } from '../packages/engine/src/index.ts';

const [level = 'schwer', seconds = '50', start = '1'] = process.argv.slice(2);
const rules = { ...DEFAULT_RULES, pflichtsolo: false };
const KINDS: SoloKind[] = ['buben', 'damen', 'fleischlos', 'kreuz', 'pik', 'herz'];

function play(first: GameState, seed: number, plan: boolean): GameState {
  let s = first;
  const rng = createRng(seed);
  while (s.phase !== 'finished') {
    const seat = s.turn as Seat;
    BOT_TUNING.soloPlan = plan;
    s = applyAction(s, botAction(s, seat, (seat === 0 ? level : 'schwer') as BotLevel, rng)!);
  }
  return s;
}

const end = Date.now() + Number(seconds) * 1000;
const out: { kind: string; pts: number; eyes: number }[] = [];
for (let seed = Number(start); Date.now() < end; seed++) {
  const g = createGame({ ...defaultConfig((seed % 4) as Seat), rules }, dealHands(seed, rules));
  const rng = createRng(seed);
  const kind = KINDS.map((k) => ({ k, win: soloEstimate(g, 0, k, 12, rng).win })).sort((a, b) => b.win - a.win)[0]!;
  if (kind.win < 0.3 || kind.win > 0.95) continue;
  let s = g;
  while (s.phase === 'reservations') {
    const seat = s.turn as Seat;
    const r = seat === 0 ? ({ type: 'solo', kind: kind.k } as const) : legalReservations(s, seat).find((x) => x.type === 'gesund')!;
    s = applyAction(s, { type: 'declare', seat, reservation: r });
  }
  if (s.phase !== 'playing') continue;
  const eyes = (x: GameState) => x.tricks.filter((t) => t.winner === 0).reduce((n, t) => n + t.eyes, 0);
  const [a, b] = [play(s, seed, false), play(s, seed, true)];
  out.push({ kind: kind.k, pts: b.result!.scores[0]! - a.result!.scores[0]!, eyes: eyes(b) - eyes(a) });
}
console.log(JSON.stringify(out));
