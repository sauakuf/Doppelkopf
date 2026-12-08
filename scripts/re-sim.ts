/**
 * Lohnt sich eine Re-Ansage mit dieser Hand? Aus einem geteilten Spiel (DOKO1-Code):
 * 1. Zufallsverteilungen der übrigen Karten (nur die eigene Hand ist bekannt), je einmal ohne und einmal
 *    mit Re-Ansage vor dem ersten Stich durchgespielt (Computer „mittel“, sonst keine Ansagen).
 * 2. Die echte Verteilung, mehrfach mit „schwer“ durchgespielt.
 * Aufruf: npx vite-node scripts/re-sim.ts <Datei> <Sitz,...> [Verteilungen] [echte Läufe]
 */
import { readFileSync } from 'node:fs';
import {
  type Card, type GameState, type Seat, type BotLevel, BOT_TUNING, applyAction, botAction, cardId, createDeck, createGame,
  createRng, legalAnnouncements, parseCardId, scoreGame,
} from '../packages/engine/src/index.ts';
import { decodeShared } from '../packages/web/src/share.ts';

const g = await decodeShared(readFileSync(process.argv[2]!, 'utf8'));
const seats = (process.argv[3] ?? '').split(',').map(Number) as Seat[];
const N = Number(process.argv[4] ?? 300);
const REAL = Number(process.argv[5] ?? 20);
BOT_TUNING.announce = false;

function play(hands: Card[][], announcer: Seat | null, level: BotLevel, rng: () => number): { re: number; eyesRe: number; party: string } {
  let s: GameState = createGame(g.config, hands.map((h) => h.slice()));
  while (s.phase === 'reservations') s = applyAction(s, { type: 'declare', seat: s.turn!, reservation: { type: 'gesund' } });
  if (s.contract?.type !== 'normal') return { re: NaN, eyesRe: NaN, party: '' };
  if (announcer !== null && legalAnnouncements(s, announcer).includes('re-kontra')) s = applyAction(s, { type: 'announce', seat: announcer, level: 're-kontra' });
  while (s.phase === 'playing') s = applyAction(s, botAction(s, s.turn!, level, rng)!);
  const r = s.result ?? scoreGame(s);
  return { re: r.reValue, eyesRe: r.eyes.re, party: s.parties[announcer ?? 0] ?? '' };
}

const real = g.hands.map((h) => h.map(parseCardId));
const shuffle = <T>(a: T[], rng: () => number) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
};
const fmt = (x: number) => (x >= 0 ? '+' : '') + x.toFixed(2);

for (const seat of seats) {
  const mine = real[seat]!;
  const own = new Set(mine.map(cardId));
  const rng = createRng(7 + seat);
  let n = 0, without = 0, withAnn = 0, winsWithout = 0, winsWith = 0;
  for (let i = 0; i < N * 3 && n < N; i++) {
    const rest = shuffle(createDeck().filter((c) => !own.has(cardId(c))), rng);
    const hands: Card[][] = [0, 1, 2, 3].map(() => []);
    hands[seat] = mine.slice();
    let k = 0;
    for (const s of [0, 1, 2, 3]) if (s !== seat) hands[s] = rest.slice(k, (k += 12));
    // Nur Verteilungen mit stillem Partner (keine Hochzeit): die zweite Kreuz Dame liegt woanders.
    const a = play(hands, null, 'mittel', createRng(i));
    if (Number.isNaN(a.re)) continue;
    const b = play(hands, seat, 'mittel', createRng(i));
    n++;
    without += a.re;
    withAnn += b.re;
    if (a.re > 0) winsWithout++;
    if (b.re > 0) winsWith++;
  }
  console.log(`${g.names[seat]}: ${n} Zufallsverteilungen. Re gewinnt ohne Ansage ${((100 * winsWithout) / n).toFixed(0)} %, mit ${((100 * winsWith) / n).toFixed(0)} %. Punkte für Re im Schnitt: ohne ${fmt(without / n)}, mit Re ${fmt(withAnn / n)}`);
}

for (const ann of [null, ...seats] as (Seat | null)[]) {
  let sum = 0, wins = 0, eyes = 0;
  for (let r = 0; r < REAL; r++) {
    const x = play(real, ann, 'schwer', createRng(500 + r));
    sum += x.re;
    eyes += x.eyesRe;
    if (x.re > 0) wins++;
  }
  console.log(`Echte Karten, ${ann === null ? 'ohne Ansage' : `Re von ${g.names[ann]}`}: Re gewinnt ${wins}/${REAL}, Augen Re ${(eyes / REAL).toFixed(0)}, Punkte Re ${fmt(sum / REAL)}`);
}
